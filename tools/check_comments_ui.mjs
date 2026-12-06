/* Renderiza a página da crítica e confere a thread de comentários nos dois
 * idiomas. Fonte: servidor em :3100.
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

const REVIEW = {
  id: 42, film_id: 1, rating: 5, review: 'obra prima absoluta',
  updated: '2026-12-01 10:00:00', user_id: 2, username: 'ana',
  has_avatar: 0, title: 'Elden Ring', poster: '/steam/1245620/library_600x900.jpg',
  year: 2022, likes: 3, liked: 1, comments: 2,
};

const COMMENT = (id, username, body, user_id = 9) => ({
  id, body, created: '2026-12-01 12:00:00', user_id, username, has_avatar: 0,
});

/* A ordem importa: /reviews/42 é prefixo de /reviews/42/comments. */
const serve = (comments) => (url) => {
  if (url.includes('/api/reviews/42/comments')) return comments;
  if (url.includes('/api/reviews/42')) return REVIEW;
  return null;
};

console.log('\n1. Página da crítica (pt-BR)');
i18n.setLang('pt-BR');
core.state.user = { id: 2, username: 'ana' };
override = serve([COMMENT(1, 'bruno', 'concordo demais'), COMMENT(2, 'carla', 'discordo')]);
const pagina = await render(() => screens.critique(42));
const paginaTexto = text(pagina);

check('título "Comentários"', paginaTexto.includes('Comentários'));
check('mostra o filme', paginaTexto.includes('Elden Ring'));
check('mostra o ano', paginaTexto.includes('2022'));
check('mostra a autora', paginaTexto.includes('ana'));
check('mostra a review inteira', paginaTexto.includes('obra prima absoluta'));
check('mostra a nota em estrelas', pagina.includes('class="stars'));
check('link para a ficha do jogo', pagina.includes('href="/jogo/1"'));
check('link para o perfil da autora', pagina.includes('href="/perfil/2"'));
check('botão de curtir presente', pagina.includes('data-act="like"') && pagina.includes('data-id="42"'));
check('curtida já marcada', pagina.includes('data-liked="1"'));
check('contador de curtidas', /data-id="42"[\s\S]{0,400}<span>3<\/span>/.test(pagina));
check('contagem "2 comentários"', paginaTexto.includes('2 comentários'));

console.log('\n2. Thread');
check('os dois comentários aparecem', pagina.includes('concordo demais') && pagina.includes('discordo'));
check('cada um com seu autor', pagina.includes('bruno') && pagina.includes('carla'));
check('lista é <ul> de comentários', pagina.includes('id="comments-list"'));
check('formulário presente para quem entrou', pagina.includes('id="comment-form"'));
check('campo limitado a 1000', pagina.includes('maxlength="1000"'));
// O placeholder é atributo: não sobrevive ao text(), então confere no HTML.
check('placeholder do campo', pagina.includes('placeholder="O que você achou dessa review?"'));
check('sem aviso de vazio quando há comentários', !pagina.includes('id="comments-empty"'));

console.log('\n3. Sem comentários');
override = serve([]);
const vazia = await render(() => screens.critique(42));
check('mostra o aviso de vazio', text(vazia).includes('Ninguém comentou ainda'));
check('o aviso está no HTML', vazia.includes('id="comments-empty"'));
check('nenhum item na lista', !vazia.includes('class="comment"'));
check('ainda oferece o formulário', vazia.includes('id="comment-form"'));

console.log('\n4. Quem não entrou');
core.state.user = null;
override = serve([COMMENT(1, 'bruno', 'concordo demais')]);
const anonima = await render(() => screens.critique(42));
check('não mostra o formulário', !anonima.includes('id="comment-form"'));
check('convida a entrar', text(anonima).includes('Entre para comentar'));
check('link para o login', anonima.includes('href="/login"'));
check('ainda lê os comentários', anonima.includes('concordo demais'));

console.log('\n5. Apagar só aparece no próprio comentário');
core.state.user = { id: 9, username: 'bruno' };
override = serve([
  COMMENT(1, 'bruno', 'meu comentário', 9),
  COMMENT(2, 'carla', 'dela', 5),
]);
const comDono = await render(() => screens.critique(42));
check('botão de apagar no próprio',
  /data-act="delete-comment"\s+data-id="1"/.test(comDono), 'id 1');
check('sem botão no comentário alheio', !/data-act="delete-comment"\s+data-id="2"/.test(comDono));

console.log('\n6. Cartão de review aponta para a crítica');
const cartao = core.reviewCard(REVIEW);
check('link vai para /critica/42', cartao.includes('href="/critica/42"'));
check('não vai mais para o jogo', !cartao.includes('href="/jogo/1"'));
// O ícone é SVG: o atalho se reconhece pelo <a> para a crítica e pelo número.
check('mostra a contagem de comentários',
  /<a class="reviewcard__like" href="\/critica\/42"[\s\S]{0,400}<span>2<\/span>/.test(cartao));
check('ícone de comentário desenhado', cartao.includes('M20 12.5c0 3.6'));
check('ações agrupadas no canto', cartao.includes('class="reviewcard__acts"'));
const semComentarios = core.reviewCard({ ...REVIEW, comments: 0 });
check('sem comentários não mostra o atalho',
  !semComentarios.includes('<a class="reviewcard__like"'));
check('curtir continua no cartão', semComentarios.includes('data-act="like"'));

console.log('\n7. Versão em inglês');
i18n.setLang('en');
core.state.user = { id: 2, username: 'ana' };
override = serve([COMMENT(1, 'bruno', 'concordo demais')]);
const enHtml = await render(() => screens.critique(42));
const en = text(enHtml);
check('"Comments"', en.includes('Comments'));
check('contagem em inglês', en.includes('1 comment'), en.slice(0, 120));
check('placeholder em inglês', enHtml.includes('placeholder="What did you make of this review?"'));
check('sem resquício em português', !/Comentários|comentário|Ninguém comentou/.test(en), en.slice(0, 160));

console.log('\n8. Todas as chaves de comentário existem nos dois idiomas');
const CHAVES = [
  'comments.title', 'comments.count.one', 'comments.count.many', 'comments.open',
  'comments.empty', 'comments.placeholder', 'comments.send', 'comments.sent',
  'comments.limit', 'comments.delete', 'comments.confirmDelete', 'comments.deleted',
  'comments.loginToComment',
];
for (const lang of ['pt-BR', 'en']) {
  i18n.setLang(lang);
  const faltando = CHAVES.filter((k) => i18n.t(k) === k);
  check(`chaves traduzidas em ${lang}`, faltando.length === 0, faltando);
}

console.log('\n' + (failures.length ? `${failures.length} FALHA(S): ${JSON.stringify(failures)}` : 'TUDO CERTO'));
process.exit(failures.length ? 1 : 0);
