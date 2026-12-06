/* Abre a ficha do GTA VI, confere as abas e salva capturas.

   Uso: node tools/shot_details.mjs [base] [saida]
   Requer playwright global (NODE_PATH) e o servidor rodando. */

import { createRequire } from 'node:module';

/* O playwright está instalado globalmente; ESM não lê NODE_PATH. */
const require = createRequire('C:/Users/davif/.npm-global/node_modules/');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:3100';
const OUT = process.argv[3] || 'C:/Users/davif/AppData/Local/Temp';
const FILM = 7575421;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 2 });

const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(`${BASE}/jogo/${FILM}`, { waitUntil: 'networkidle' });
await page.waitForSelector('.details', { timeout: 15000 });

const info = await page.evaluate(() => {
  const tabs = [...document.querySelectorAll('[data-dtab]')].map((t) => ({
    id: t.dataset.dtab,
    label: t.textContent.trim(),
    active: t.classList.contains('is-active'),
  }));
  const panels = [...document.querySelectorAll('[data-dpanel]')].map((p) => ({
    id: p.dataset.dpanel,
    visible: !p.hidden && p.offsetParent !== null,
    rows: p.querySelectorAll('.drow').length,
    chips: p.querySelectorAll('.chip').length,
  }));
  const cover = document.querySelector('.game-head__poster img');
  return {
    tabs,
    panels,
    cover: cover ? { src: cover.getAttribute('src'), w: cover.naturalWidth, h: cover.naturalHeight } : null,
    title: document.querySelector('.game-head__title')?.textContent.trim(),
    community: [...document.querySelectorAll('.dcom__btn')].map((b) => b.textContent.trim()),
    tabOverflow: (() => {
      const el = document.querySelector('.dtabs');
      return el ? { scroll: el.scrollWidth, client: el.clientWidth } : null;
    })(),
  };
});

console.log(JSON.stringify(info, null, 2));

// captura do bloco de detalhes
const block = await page.$('.details');
await block.scrollIntoViewIfNeeded();
await page.waitForTimeout(350);
await block.screenshot({ path: `${OUT}/gta-details-crew.png` });

// troca para cada aba e confere que só um painel fica visível
for (const tab of info.tabs) {
  await page.click(`[data-dtab="${tab.id}"]`);
  await page.waitForTimeout(120);
  const state = await page.evaluate(() => {
    const vis = [...document.querySelectorAll('[data-dpanel]')].filter((p) => !p.hidden);
    return { visible: vis.map((p) => p.dataset.dpanel), active: document.querySelector('.dtab.is-active')?.dataset.dtab };
  });
  const ok = state.visible.length === 1 && state.visible[0] === tab.id && state.active === tab.id;
  console.log(`${ok ? 'ok  ' : 'FAIL'} aba ${tab.id} -> visivel ${state.visible.join(',') || 'nenhum'}`);
  if (!ok) process.exitCode = 1;
  if (tab.id === 'languages' || tab.id === 'info') {
    await page.waitForTimeout(150);
    await (await page.$('.details')).screenshot({ path: `${OUT}/gta-details-${tab.id}.png` });
  }
}

// página inteira para olhar o conjunto
await page.click('[data-dtab="crew"]');
await page.waitForTimeout(200);
await page.screenshot({ path: `${OUT}/gta-full.png`, fullPage: true });

if (errors.length) {
  console.log('\nerros de console:');
  errors.forEach((e) => console.log('  ' + e));
  process.exitCode = 1;
} else {
  console.log('\nsem erros de console');
}

await browser.close();
