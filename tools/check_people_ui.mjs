/* Renderiza as telas de perfil e de pessoas fora do navegador e confere o
 * botão de seguir. Usa o servidor de teste em :3100 como fonte de dados.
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

/* `override` permite forjar a resposta de um endpoint para testar estados que
 * o banco de teste não tem (ex.: já seguir a pessoa). */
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

/* `get()` guarda resposta por caminho: sem limpar, a segunda renderização do
 * mesmo perfil devolveria o payload da primeira e o override não valeria. */
const render = async (fn) => {
  core.invalidate();
  return fn();
};

core.state.user = { id: 7, username: 'joaoteste', email: 'j@t.dev', lang: 'pt-BR' };

/* Um perfil alheio real do banco de teste — nunca o do próprio usuário, que
 * por definição não tem botão de seguir. */
const candidatos = await realFetch(BASE + '/api/people?limit=10').then((r) => r.json());
const outro = candidatos.find((p) => p.id !== core.state.user.id);
if (!outro) {
  console.log('  FALHA  o banco de teste não tem outro perfil além do usuário 7');
  process.exit(1);
}
const outroId = outro.id;

console.log('\n1. Botão de seguir no perfil (pt-BR)');
i18n.setLang('pt-BR');
const perfil = await render(() => screens.profile(outroId));
check('tem o botão data-act="follow"', perfil.includes('data-act="follow"'), perfil.slice(0, 60));
check('rótulo "Seguir"', text(perfil).includes('Seguir'), text(perfil).slice(0, 120));
check('marca o estado atual no atributo', /data-following="0"/.test(perfil));
check('botão fica na barra do banner', perfil.includes('profile-hero__acts'));

console.log('\n2. Perfil já seguido + segue você');
override = (url) => (url.includes(`/api/users/${outroId}`) ? {
  ...outro, is_following: true, follows_you: true, followers: 3, following: 1,
} : null);
i18n.setLang('pt-BR');
const seguindo = text(await render(() => screens.profile(outroId)));
check('rótulo vira "Seguindo"', seguindo.includes('Seguindo'), seguindo.slice(0, 140));
check('mostra "Segue você"', seguindo.includes('Segue você'));
check('não mostra "Seguir de volta" quando já segue', !seguindo.includes('Seguir de volta'));

console.log('\n3. Segue você, mas você ainda não segue');
override = (url) => (url.includes(`/api/users/${outroId}`) ? {
  ...outro, is_following: false, follows_you: true, followers: 3, following: 1,
} : null);
const naoSegue = text(await render(() => screens.profile(outroId)));
check('rótulo vira "Seguir de volta"', naoSegue.includes('Seguir de volta'), naoSegue.slice(0, 140));

console.log('\n4. Meu próprio perfil não tem botão de seguir');
override = (url) => (url.includes('/api/users/7') ? { ...outro, id: 7, username: 'joaoteste' } : null);
const meu = await render(() => screens.profile(7));
check('sem botão de seguir', !meu.includes('data-act="follow"'));
check('mostra o atalho de editar no lugar do seguir', meu.includes('profile-hero__edit'));
check('editar leva aos ajustes', meu.includes('href="/ajustes"'));

console.log('\n5. Tela de pessoas');
override = null;
i18n.setLang('pt-BR');
const pessoas = await render(() => screens.people());
check('título "Pessoas para seguir"', text(pessoas).includes('Pessoas para seguir'));
check('usa personrow', pessoas.includes('personrow__link'));
check('tem botão de seguir', pessoas.includes('data-act="follow"'));
check('não aninha botão dentro do link',
  !/<a[^>]*personrow__link[^>]*>(?:(?!<\/a>)[\s\S])*<button/.test(pessoas), 'estrutura');
check('link aponta para o perfil', /href="\/perfil\/\d+"/.test(pessoas));
check('mostra seguidores no metadado', /seguidor/.test(text(pessoas)));

console.log('\n6. Versão em inglês');
i18n.setLang('en');
override = (url) => (url.includes(`/api/users/${outroId}`) ? {
  ...outro, is_following: true, follows_you: true, followers: 3, following: 1,
} : null);
const perfilEn = text(await render(() => screens.profile(outroId)));
check('rótulo "Following"', perfilEn.includes('Following'), perfilEn.slice(0, 140));
check('mostra "Follows you"', perfilEn.includes('Follows you'));
check('sem resquício em português', !/Segue você|Seguindo/.test(perfilEn));

override = null;
const pessoasEn = text(await render(() => screens.people()));
check('título "People to follow"', pessoasEn.includes('People to follow'), pessoasEn.slice(0, 100));
check('metadado em inglês', /follower/.test(pessoasEn) && !/seguidor/.test(pessoasEn));

console.log('\n7. Comunidade traz o bloco de pessoas');
i18n.setLang('pt-BR');
const comunidade = text(await render(() => screens.community()));
check('seção "Pessoas para seguir"', comunidade.includes('Pessoas para seguir'));
check('link para /pessoas', (await render(() => screens.community())).includes('href="/pessoas"'));

console.log('\n' + (failures.length ? `${failures.length} FALHA(S): ${JSON.stringify(failures)}` : 'TUDO CERTO'));
process.exit(failures.length ? 1 : 0);
