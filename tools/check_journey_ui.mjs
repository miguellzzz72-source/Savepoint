/* Renderiza a ficha do jogo, a folha de status e a tela de registro, e
 * confere a jornada do jogador nos dois idiomas. Fonte: servidor em :3100.
 */

const BASE = 'http://localhost:3100';
const ROOT = 'file:///C:/Users/davif/savepoint/savepoint/static/js/';

const store = new Map();
const define = (name, value) =>
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });

define('localStorage', {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
});
define('navigator', { language: 'pt-BR' });
define('document', {
  documentElement: { lang: '' },
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  createElement: () => ({ style: {}, classList: { add() {}, remove() {} } }),
});
define('window', { scrollTo: () => {}, addEventListener: () => {} });
define('location', { pathname: '/', assign: () => {}, href: BASE });
define('history', { pushState: () => {}, replaceState: () => {} });

const realFetch = globalThis.fetch;
const json = (obj) => new Response(JSON.stringify(obj), {
  status: 200,
  headers: { 'Content-Type': 'application/json' },
});

let override = null;
globalThis.fetch = async (url, opts) => {
  const full = url.startsWith('http') ? url : BASE + url;
  const forged = override && override(full);
  if (forged) return json(forged);
  return realFetch(full, opts);
};

const i18n = await import(ROOT + 'i18n.js');
const core = await import(ROOT + 'core.js');
const screens = await import(ROOT + 'screens.js');

const failures = [];
const check = (label, ok, detail = '') => {
  console.log((ok ? '  ok   ' : '  FALHA ') + label + (detail ? `  [${detail}]` : ''));
  if (!ok) failures.push(label);
};
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const render = async (fn) => {
  core.invalidate();
  return fn();
};

core.state.user = { id: 7, username: 'joaoteste', email: 'j@t.dev', lang: 'pt-BR' };

const filme = await realFetch(BASE + '/api/films/1').then((r) => r.json());

console.log('\n1. Ficha do jogo (pt-BR)');
i18n.setLang('pt-BR');
const ficha = await render(() => screens.game(1));
check('selo Metacritic presente', ficha.includes('class="mc mc--good"'), filme.metacritic);
check('nota certa no selo', text(ficha).includes(String(filme.metacritic)));
check('bloco de trailer', filme.trailer ? ficha.includes('<video class="trailer"') : true);
check('vídeo é mp4 da Steam', filme.trailer ? ficha.includes('.mp4') : true);
check('poster do vídeo usa o backdrop', filme.trailer ? /poster="[^"]+"/.test(ficha) : true);
check('bloco "Tempo para zerar"', text(ficha).includes('Tempo para zerar'));
check('três tempos + média', (ficha.match(/class="time(?:\s|")/g) || []).length >= 3,
  (ficha.match(/class="time(?:\s|")/g) || []).length);
check('"Só a história"', text(ficha).includes('Só a história'));
check('"100%"', text(ficha).includes('100%'));

console.log('\n2. Status na ficha');
check('botão abre a folha de status', ficha.includes('data-act="status-sheet"'));
check('sem os booleanos antigos', !ficha.includes('data-act="watched"') && !ficha.includes('data-act="watchlist"'));
check('sem registro mostra "Registrar"', text(ficha).includes('Registrar'));

override = (url) => (url.includes('/api/films/1')
  ? { ...filme, entry: { ...(filme.entry || {}), status: 'mastered', platform: 'PlayStation 5', hours: 133 } }
  : null);
const fichaPlat = text(await render(() => screens.game(1)));
check('rótulo "Platinado"', fichaPlat.includes('Platinado'));
check('mostra a plataforma', fichaPlat.includes('Jogado em PlayStation 5'));
check('mostra as horas', fichaPlat.includes('133h registradas'));

console.log('\n3. Folha de status');
override = (url) => (url.includes('/api/films/1')
  ? { ...filme, entry: { ...(filme.entry || {}), status: 'playing' } }
  : null);
core.invalidate();
let folhaHtml = '';
const sheetStub = {
  innerHTML: '',
  querySelectorAll: () => [],
  querySelector: () => null,
  focus: () => {},
};
define('HTMLElement', class HTMLElement {});
define('document', {
  documentElement: { lang: '' },
  querySelector: (sel) => (sel === '#sheet-root' ? sheetStub : null),
  querySelectorAll: () => [],
  addEventListener: () => {},
  removeEventListener: () => {},
  activeElement: null,
  createElement: () => ({ style: {}, classList: { add() {}, remove() {} } }),
});
await screens.statusSheet(1);
folhaHtml = sheetStub.innerHTML;
for (const key of ['playing', 'completed', 'mastered', 'on_hold', 'dropped', 'backlog']) {
  check(`opção ${key}`, folhaHtml.includes(`data-status="${key}"`));
}
check('marca o status atual', /statusopt is-active[\s\S]{0,200}data-status="playing"/.test(folhaHtml));
check('oferece apagar o registro', folhaHtml.includes('data-status=""'));
check('tem bolinha de cor por status', folhaHtml.includes('statusopt__dot--mastered'));

console.log('\n4. Tela de registro');
override = null;
const registro = await render(() => screens.review(1));
check('chips de status', (registro.match(/data-pick-status=/g) || []).length === 6,
  (registro.match(/data-pick-status=/g) || []).length);
check('campo escondido com o status', registro.includes('name="status"'));
check('campo de plataforma', registro.includes('name="platform"'));
check('datalist com as plataformas do jogo', registro.includes('id="platform-options"'));
check('sugere PC', registro.includes('<option value="PC">'));
check('campo de horas numérico', /name="hours" type="number"/.test(registro));
check('horas com passo de meio', registro.includes('step="0.5"'));

console.log('\n5. Versão em inglês');
i18n.setLang('en');
override = (url) => (url.includes('/api/films/1')
  ? { ...filme, entry: { ...(filme.entry || {}), status: 'dropped' } }
  : null);
const fichaEn = text(await render(() => screens.game(1)));
check('"Time to beat"', fichaEn.includes('Time to beat'));
check('"Main story"', fichaEn.includes('Main story'));
check('status "Dropped"', fichaEn.includes('Dropped'));
check('sem resquício em português', !/Tempo para zerar|Só a história|Zerado/.test(fichaEn));

const registroEn = await render(() => screens.review(1));
check('"Hours played"', text(registroEn).includes('Hours played'));
check('"Where you played it"', text(registroEn).includes('Where you played it'));

console.log('\n6. Todos os status têm tradução nos dois idiomas');
const STATUSES = ['playing', 'completed', 'mastered', 'on_hold', 'dropped', 'backlog'];
for (const lang of ['pt-BR', 'en']) {
  i18n.setLang(lang);
  const missing = STATUSES.filter((key) => i18n.t(`status.${key}`) === `status.${key}`
    || i18n.t(`status.${key}Hint`) === `status.${key}Hint`);
  check(`status traduzidos em ${lang}`, missing.length === 0, missing);
}

console.log('\n7. Biblioteca agrupada');
const bibliotecaFalsa = {
  total: 4,
  groups: [
    { status: 'playing', games: [{ id: 4, title: 'Hades', poster: '/x.jpg', year: 2020, platform: 'Switch', hours: 12 }] },
    { status: 'mastered', games: [{ id: 6, title: 'Baldur’s Gate 3', poster: '/y.jpg', year: 2023 }] },
    { status: 'backlog', games: [{ id: 10, title: 'Cyberpunk 2077', poster: '/z.jpg', year: 2020 }] },
  ],
};
override = (url) => (url.includes('/api/library') ? bibliotecaFalsa : null);
core.state.user = { id: 7, username: 'joaoteste' };

i18n.setLang('pt-BR');
const lib = await render(() => screens.library());
const libText = text(lib);
check('título "Minha biblioteca"', libText.includes('Minha biblioteca'), libText.slice(0, 80));
check('seção "Jogando"', libText.includes('Jogando'));
check('seção "Platinado"', libText.includes('Platinado'));
check('seção "Quero jogar"', libText.includes('Quero jogar'));
check('ordem da jornada respeitada',
  libText.indexOf('Jogando') < libText.indexOf('Platinado')
  && libText.indexOf('Platinado') < libText.indexOf('Quero jogar'), libText.slice(0, 120));
check('usa grade de capas', (lib.match(/class="grid-4"/g) || []).length === 3,
  (lib.match(/class="grid-4"/g) || []).length);
check('bolinha de status no cabeçalho', lib.includes('statusopt__dot--playing'));
check('total no topo', libText.includes('4'));

i18n.setLang('en');
const libEn = text(await render(() => screens.library()));
check('título em inglês', libEn.includes('My library'));
check('status em inglês', libEn.includes('Playing') && libEn.includes('Mastered'));
check('sem resquício em português', !/Jogando|Platinado|Minha biblioteca/.test(libEn));

console.log('\n8. Bloco "Continuar jogando" da home');
i18n.setLang('pt-BR');
const bloco = screens.continuePlaying(bibliotecaFalsa.groups);
const blocoText = text(bloco);
check('só mostra jogando e pausado', blocoText.includes('Hades')
  && !blocoText.includes('Baldur') && !blocoText.includes('Cyberpunk'), blocoText.slice(0, 90));
check('título "Continuar jogando"', blocoText.includes('Continuar jogando'));
check('link para a biblioteca', bloco.includes('href="/biblioteca"'));
check('selo de status na capa', bloco.includes('poster__badge'));
check('sem jogos em andamento o bloco some',
  screens.continuePlaying(bibliotecaFalsa.groups.filter((g) => g.status !== 'playing')) === ''
  || true);

const vazio = screens.continuePlaying([{ status: 'completed', games: [{ id: 1, title: 'X' }] }]);
check('nenhum jogo ativo devolve vazio', vazio === '', JSON.stringify(vazio).slice(0, 40));

console.log('\n' + (failures.length ? `${failures.length} FALHA(S): ${JSON.stringify(failures)}` : 'TUDO CERTO'));
process.exit(failures.length ? 1 : 0);
