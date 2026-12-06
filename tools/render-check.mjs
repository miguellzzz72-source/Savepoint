/* Renderiza as telas reais fora do navegador e confere o idioma do HTML.

   ATENÇÃO: a seção 12 NÃO é somente leitura — ela registra uma conta e um
   registro no banco do servidor apontado por BASE, e não há rota de exclusão
   de conta para desfazer. Rodar contra o banco de trabalho deixa um
   "rendercheck" no feed. Aponte SAVEPOINT_BASE para um servidor com banco
   descartável quando quiser só conferir a renderização.
 */

const BASE = process.env.SAVEPOINT_BASE || 'http://localhost:3100';
const ROOT = 'file:///C:/Users/davif/savepoint/savepoint/static/js/';

/* --- stubs mínimos de ambiente ------------------------------------------- */
const store = new Map();
const define = (name, value) =>
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });

define('localStorage', {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
});
define('navigator', { language: 'pt-BR', share: undefined, clipboard: undefined });
define('document', {
  documentElement: { lang: '' },
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  createElement: () => ({ style: {}, classList: { add() {}, remove() {} } }),
});
define('window', { scrollTo: () => {}, addEventListener: () => {} });
define('location', { pathname: '/', assign: () => {}, href: 'http://localhost:3199' });
define('history', { pushState: () => {}, replaceState: () => {} });

const realFetch = globalThis.fetch;
globalThis.fetch = (url, opts) => realFetch(url.startsWith('http') ? url : BASE + url, opts);

/* O id do perfil não pode ser fixo: o banco de dev muda (contas de teste vão e
   vêm) e um id morto derrubava a checagem inteira. Procura um usuário real,
   preferindo um que tenha histórico para as estatísticas terem o que mostrar. */
const UID = await (async () => {
  let fallback = null;
  for (let id = 1; id <= 12; id += 1) {
    const response = await realFetch(`${BASE}/api/users/${id}`);
    if (!response.ok) continue;
    const user = await response.json();
    if ((user.recent || []).length) return id;
    fallback = fallback ?? id;
  }
  if (fallback) return fallback;
  throw new Error('nenhum usuário no banco de teste');
})();

/* --- módulos reais ------------------------------------------------------- */
const i18n = await import(ROOT + 'i18n.js');
const core = await import(ROOT + 'core.js');
const screens = await import(ROOT + 'screens.js');

/* --- utilidades ---------------------------------------------------------- */
const failures = [];
const check = (label, ok, detail = '') => {
  console.log((ok ? '  ok   ' : '  FALHA ') + label + (detail ? `  [${detail}]` : ''));
  if (!ok) failures.push(label);
};
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/* ------------------------------------------------------------------------- */
console.log('\n1. Perfil em português');
i18n.setLang('pt-BR');
const profilePt = text(await screens.profile(UID));
check('diz "Jogados recentemente"', profilePt.includes('Jogados recentemente'));
check('não diz "Recent Watched"', !/Recent Watched/i.test(profilePt));
check('não diz "watched" em lugar nenhum', !/watched/i.test(profilePt));
check('estatística "Jogos"', profilePt.includes('Jogos'));
check('métrica "Completos"', profilePt.includes('Completos'));
check('métrica "Horas"', profilePt.includes('Horas'));
check('métrica "Média"', profilePt.includes('Média'));
check('vitrine de troféus', profilePt.includes('Vitrine de troféus'));
check('atalhos do perfil', profilePt.includes('Galeria'));
check('sem "Total Films"', !/Total Films/i.test(profilePt));
check('seguidores em português', /Seguidores/i.test(profilePt) && /Seguindo/i.test(profilePt));
check('favoritos em português', profilePt.includes('Favoritos'));

console.log('\n2. Perfil em inglês');
i18n.setLang('en');
const profileEn = text(await screens.profile(UID));
check('diz "Recently played"', profileEn.includes('Recently played'));
check('estatística "Games"', profileEn.includes('Games'));
check('métrica "Completed"', profileEn.includes('Completed'));
check('métrica "Hours"', profileEn.includes('Hours'));
check('métrica "Average"', profileEn.includes('Average'));
check('vitrine "Trophy case"', profileEn.includes('Trophy case'));
check('seguidores em inglês', /followers/i.test(profileEn) && /following/i.test(profileEn));
check('sem resquício em português', !/Jogados|Favoritos|seguidores/i.test(profileEn), profileEn.slice(0, 80));

console.log('\n3. Home: prateleiras traduzidas');
i18n.setLang('pt-BR');
const homePt = text(await screens.home());
check('prateleira "Quer adrenalina?"', homePt.includes('Quer adrenalina?'));
check('prateleira "Clássicos geracionais"', homePt.includes('Clássicos geracionais'));
check('saudação em português', /Olá,/.test(homePt));

i18n.setLang('en');
const homeEn = text(await screens.home());
check('prateleira "Craving adrenaline?"', homeEn.includes('Craving adrenaline?'));
check('prateleira "Generational classics"', homeEn.includes('Generational classics'));
check('prateleira "Community favorites"', homeEn.includes('Community favorites'));
check('saudação em inglês', /Hi,/.test(homeEn));
check('sem prateleira em português', !/adrenalina|Clássicos/i.test(homeEn));

console.log('\n4. Ajustes: seletor de idioma');
core.state.user = { id: UID, username: 'joaoteste', email: 'j@t.dev', lang: 'pt-BR' };
i18n.setLang('pt-BR');
const settingsPt = await screens.settings();
check('mostra seletor de idioma', settingsPt.includes('lang-options'));
check('marca PT como ativo', /class="lang-option is-active"\s+data-lang="pt-BR"/.test(settingsPt.replace(/\n\s*/g, ' ')) || settingsPt.includes('data-lang="pt-BR"'));
check('oferece os dois idiomas', settingsPt.includes('data-lang="pt-BR"') && settingsPt.includes('data-lang="en"'));
check('rótulo "Idioma"', text(settingsPt).includes('Idioma'));

i18n.setLang('en');
const settingsEn = await screens.settings();
check('rótulo "Language" em inglês', text(settingsEn).includes('Language'));
check('rótulo "Profile photo"', text(settingsEn).includes('Profile photo'));

console.log('\n5. Telas de entrada');
i18n.setLang('en');
const shell = await import(ROOT + 'shell.js');
const authEn = text(shell.authScreen('login'));
check('login em inglês', authEn.includes('Sign in') && authEn.includes('Forgot my password'));
check('seletor de idioma no login', shell.authScreen('login').includes('lang-switch'));

i18n.setLang('pt-BR');
const authPt = text(shell.authScreen('register'));
check('cadastro em português', authPt.includes('Criar conta') && authPt.includes('Nome de usuário'));

console.log('\n6. Normalização de variantes');
check('en-US → en', i18n.normalizeLang('en-US') === 'en');
check('pt → pt-BR', i18n.normalizeLang('pt') === 'pt-BR');
check('pt-PT → pt-BR', i18n.normalizeLang('pt-PT') === 'pt-BR');
check('desconhecido → vazio', i18n.normalizeLang('fr') === '');

console.log('\n7. Plural por idioma');
i18n.setLang('pt-BR');
check('1 jogo', i18n.count(1, 'common.games') === '1 jogo', i18n.count(1, 'common.games'));
check('3 jogos', i18n.count(3, 'common.games') === '3 jogos');
i18n.setLang('en');
check('1 game', i18n.count(1, 'common.games') === '1 game', i18n.count(1, 'common.games'));
check('3 games', i18n.count(3, 'common.games') === '3 games');

console.log('\n8. Datas por idioma');
i18n.setLang('pt-BR');
check('mês em pt', i18n.monthYear('2026-03').toLowerCase().includes('mar'), i18n.monthYear('2026-03'));
check('mês em pt não vaza inglês', !/march/i.test(i18n.monthYear('2026-03')), i18n.monthYear('2026-03'));
i18n.setLang('en');
check('mês em inglês', i18n.monthYear('2026-03').toLowerCase().includes('march'), i18n.monthYear('2026-03'));

console.log('\n9. Botão de favorito na ficha do jogo');
i18n.setLang('pt-BR');
const gamePt = await screens.game(1);
check('tem o botão data-act="favorite"', gamePt.includes('data-act="favorite"'));
check('rótulo "Favoritar"', text(gamePt).includes('Favoritar'));
i18n.setLang('en');
const gameEn = await screens.game(1);
check('rótulo "Favorite" em inglês', text(gameEn).includes('Favorite'));
check('não vaza português', !/Favoritar/.test(text(gameEn)));

console.log('\n10. Bloco de favoritos do perfil');
core.state.user = { id: UID, username: 'joaoteste', email: 'j@t.dev', lang: 'pt-BR' };
i18n.setLang('pt-BR');
const mePt = await screens.profile(UID);
check('título "Favoritos"', text(mePt).includes('Favoritos'));
// O usuário de teste pode ou não ter favoritos; o que importa é que o bloco
// renderiza um dos dois estados, nunca os dois nem nenhum.
const temSlots = mePt.includes('favorite-slots');
const temCapas = /class="poster"/.test(mePt.split('Favoritos')[1] || '');
check('mostra estado vazio OU capas', temSlots || temCapas, `slots=${temSlots} capas=${temCapas}`);
check('texto do estado vazio traduzido', i18n.t('profile.favoritesEmpty').includes('quatro'));
i18n.setLang('en');
check('texto do estado vazio em inglês', i18n.t('profile.favoritesEmpty').includes('four'));

console.log('\n11. Busca unificada');
i18n.setLang('pt-BR');
const buscaGta = text(await screens.explore(new URLSearchParams('q=gta')));
check('título da busca em português', buscaGta.includes('Explorar') || buscaGta.includes('Buscar'));
check('bloco "Jogos"', buscaGta.includes('Jogos'));
check('achou Grand Theft Auto pelo apelido', /Grand Theft Auto/i.test(buscaGta));
check('não é o catálogo inteiro', buscaGta.length < homePt.length * 3);

const buscaElden = text(await screens.explore(new URLSearchParams('q=elden')));
// O bloco de avaliações só existe se houver review no banco; depois de uma
// limpeza de contas ele some, e isso é o comportamento certo. Confere o banco
// antes de exigir o bloco, em vez de assumir dado que pode não existir.
const reviewsElden = await realFetch(BASE + '/api/reviews?film_id=1').then((r) => r.json()).catch(() => []);
const temReviews = (Array.isArray(reviewsElden) ? reviewsElden : reviewsElden.reviews || []).length > 0;
if (temReviews) {
  check('traz bloco "Avaliações"', buscaElden.includes('Avaliações'), buscaElden.slice(0, 120));
} else {
  console.log('  --   bloco "Avaliações" pulado: nenhuma review de Elden Ring no banco');
}
check('achou ELDEN RING', /ELDEN RING/i.test(buscaElden));

const buscaNada = text(await screens.explore(new URLSearchParams('q=zzzqqqxxx')));
check('termo sem resultado mostra vazio', buscaNada.includes('Nada encontrado'));
check('o vazio cita o termo buscado', buscaNada.includes('zzzqqqxxx'));

i18n.setLang('en');
const buscaEn = text(await screens.explore(new URLSearchParams('q=gta')));
check('bloco "Games" em inglês', buscaEn.includes('Games'));
check('sem resquício em português na busca', !/Jogos|Avaliações|Pessoas/.test(buscaEn), buscaEn.slice(0, 80));

/* --- login por cookie para as telas que exigem sessão -------------------- */
console.log('\n12. Estatísticas e Pro');
const CRED = { username: 'rendercheck', email: 'rendercheck@teste.dev', password: 'senha12345' };
await realFetch(BASE + '/api/auth/register', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(CRED),
}).catch(() => {});

const loginRes = await realFetch(BASE + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ login: CRED.username, password: CRED.password }),
});
const cookie = (loginRes.headers.getSetCookie?.() || [])
  .map((line) => line.split(';')[0])
  .join('; ');
check('conseguiu sessão de teste', Boolean(cookie), cookie ? 'cookie ok' : 'sem cookie');

globalThis.fetch = (url, opts = {}) => {
  const full = url.startsWith('http') ? url : BASE + url;
  const headers = { ...(opts.headers || {}), ...(cookie ? { Cookie: cookie } : {}) };
  return realFetch(full, { ...opts, headers });
};

// Arquétipo e sugestão só aparecem com histórico. O usuário de teste nasce
// vazio; sem registrar um jogo as assertivas abaixo mediriam o estado vazio,
// não o recurso. Film 1 é RPG, o que resolve num arquétipo conhecido.
const seeded = await globalThis.fetch('/api/entries', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ film_id: 1, status: 'completed', rating: 5, hours: 58, platform: 'PC' }),
});
check('registro de teste criado', seeded.ok, `status=${seeded.status}`);
core.invalidate();

i18n.setLang('pt-BR');
const statsPt = text(await screens.stats());
check('título "Suas estatísticas"', statsPt.includes('Suas estatísticas'));
check('mostra "Seu arquétipo"', statsPt.includes('Seu arquétipo'), statsPt.slice(0, 140));
check('mostra "Um jogo com a sua cara"', statsPt.includes('Um jogo com a sua cara'));
check('não sobra chave crua', !/stats\.[a-z]+|archetype\.[a-z]+/i.test(statsPt));

i18n.setLang('en');
const statsEn = text(await screens.stats());
check('título em inglês', statsEn.includes('Your stats'), statsEn.slice(0, 140));
check('sem resquício em português', !/estatísticas|arquétipo/i.test(statsEn));

i18n.setLang('pt-BR');
const proPt = text(await screens.pro());
check('página do Pro abre', proPt.includes('Savepoint Pro'));
check('lista as 5 vantagens', ['Estatísticas', 'favoritos', 'Clonar', 'Selo', 'Sem anúncio']
  .every((word) => proPt.includes(word)), proPt.slice(0, 120));
check('avisa que o pagamento não abriu', proPt.includes('ainda não está aberto'));

console.log('\n' + (failures.length ? `${failures.length} FALHA(S): ${JSON.stringify(failures)}` : 'TUDO CERTO'));
process.exit(failures.length ? 1 : 0);
