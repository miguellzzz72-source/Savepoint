/* Roteador e ações globais. */

import { $, $$, esc, get, send, state, setUser, setFilms, toast, hydrateImages, closeSheet } from './core.js';
import {
  shellMarkup, syncShell, openDrawer, closeDrawer, onboardingScreen, authScreen, bindAuth,
  recoveryScreen, bindRecovery, resetScreen, bindReset,
} from './shell.js';
import * as screens from './screens.js';

const view = () => $('#view');

/* -------------------------------------------------------------------------- */
/* Rotas                                                                      */
/* -------------------------------------------------------------------------- */

const ROUTES = [
  { path: /^\/$/, render: () => (state.user ? screens.home() : null), bare: () => !state.user, onboard: () => !state.user },
  { path: /^\/login$/, render: async () => authScreen('login'), bare: true, after: () => bindAuth('login') },
  { path: /^\/cadastro$/, render: async () => authScreen('register'), bare: true, after: () => bindAuth('register') },
  { path: /^\/recuperar$/, render: async () => recoveryScreen(), bare: true, after: () => bindRecovery() },
  {
    path: /^\/redefinir$/,
    render: async () => resetScreen(new URLSearchParams(location.search).get('token') || ''),
    bare: true,
    after: () => bindReset(),
  },
  { path: /^\/explorar$/, render: () => screens.explore(new URLSearchParams(location.search)), after: () => screens.bindExplore() },
  { path: /^\/jogo\/(\d+)$/, render: (id) => screens.game(id) },
  { path: /^\/review\/(\d+)$/, render: (id) => screens.review(id), after: (id) => screens.bindReview(Number(id)) },
  { path: /^\/perfil\/(\d+)$/, render: (id) => screens.profile(id) },
  { path: /^\/listas$/, render: () => screens.lists() },
  { path: /^\/lista\/(\d+)$/, render: (id) => screens.listDetail(id) },
  { path: /^\/diario$/, render: () => screens.diary() },
  { path: /^\/quero-jogar$/, render: () => screens.watchlist() },
  { path: /^\/comunidade$/, render: () => screens.community() },
  { path: /^\/notificacoes$/, render: () => screens.notifications() },
  { path: /^\/ajustes$/, render: () => screens.settings(), after: () => screens.bindSettings() },
];

const notFound = () => `<div class="composer__head" style="padding-top:40px"><h1 style="font-size:22px;font-weight:700">Página não encontrada</h1></div>
  <p class="muted" style="font-size:12.5px">O endereço que você abriu não existe.</p>
  <a class="btn btn--pink" href="/" style="margin-top:16px">Voltar ao início</a>`;

let renderToken = 0;

export async function render() {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const token = ++renderToken;
  const route = ROUTES.find((r) => r.path.test(path));
  const bare = typeof route?.bare === 'function' ? route.bare() : Boolean(route?.bare);

  document.body.dataset.shell = bare ? 'off' : 'on';
  syncShell(path);
  closeDrawer();

  if (route?.onboard?.()) {
    view().innerHTML = onboardingScreen();
    hydrateImages(view());
    window.scrollTo(0, 0);
    return;
  }

  if (!route) {
    view().innerHTML = notFound();
    return;
  }

  if (!bare && path !== '/') {
    view().innerHTML = `<div class="skeleton sk-line" style="width:40%;margin:26px 0 18px"></div>
      <div class="skeleton sk-line" style="width:70%"></div>
      <div class="rail" style="margin-top:24px">${'<div class="skeleton sk-poster" style="width:76px;flex:0 0 auto"></div>'.repeat(5)}</div>`;
  }

  try {
    const match = path.match(route.path);
    const html = await route.render(...match.slice(1));
    if (token !== renderToken) return;
    if (html === null || html === undefined || html === '') return;
    view().innerHTML = html;
    hydrateImages(view());
    route.after?.(...match.slice(1));
    window.scrollTo(0, 0);
    view().focus({ preventScroll: true });
  } catch (error) {
    if (token !== renderToken) return;
    view().innerHTML = `<div class="empty" style="margin-top:30px">
      <div class="empty__icon">!</div><h3>Não foi possível carregar</h3>
      <p>${esc(error.message)}</p><button class="btn btn--ghost btn--sm" data-act="reload">Tentar de novo</button></div>`;
  }
}

export function navigate(path, { replace = false } = {}) {
  if (path === location.pathname + location.search) return;
  history[replace ? 'replaceState' : 'pushState']({}, '', path);
  render();
}

/* -------------------------------------------------------------------------- */
/* Ações                                                                      */
/* -------------------------------------------------------------------------- */

async function requireUser() {
  if (state.user) return true;
  navigate('/login');
  return false;
}

const ACTIONS = {
  'open-drawer': openDrawer,
  'close-drawer': closeDrawer,
  reload: () => render(),
  back: () => (history.length > 1 ? history.back() : navigate('/')),
  share: async () => {
    const data = { title: document.title, url: location.href };
    if (navigator.share) {
      try { await navigator.share(data); } catch { /* usuário cancelou */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(location.href);
      toast('Link copiado.');
    } catch {
      toast('Copie o endereço do navegador para compartilhar.');
    }
  },
  logout: async () => {
    try { await send('/auth/logout', 'POST', {}); } catch { /* sessão já encerrada */ }
    setUser(null);
    toast('Você saiu da conta.');
    navigate('/');
  },
  'new-list': () => screens.newListSheet(),
  'more-reviews': (el) => screens.moreReviews(el),
  'more-films': (el) => screens.moreFilms(el),
  'edit-profile': () => navigate('/ajustes'),
  'edit-banner': () => navigate('/ajustes'),
  connections: (el) => screens.connectionsSheet(Number(el.dataset.id), el.dataset.type),
  'remove-avatar': () => removeImage('avatar'),
  'remove-banner': () => removeImage('banner'),
  'add-to-list': (el) => requireUser() && screens.addToListsSheet(Number(el.dataset.id)),
  'add-film-list': (el) => screens.addFilmToListSheet(Number(el.dataset.id)),
  'expand-synopsis': (el) => {
    $('#synopsis')?.classList.remove('is-clamped');
    el.remove();
  },
  watchlist: (el) => toggleEntry(el, 'watchlist'),
  watched: (el) => toggleEntry(el, 'watched'),
  follow: async (el) => {
    if (!(await requireUser())) return;
    try {
      await send(`/follow/${el.dataset.id}`);
      render();
    } catch (error) { toast(error.message); }
  },
  'like-list': async (el) => {
    if (!(await requireUser())) return;
    try {
      await send(`/lists/${el.dataset.id}/like`);
      render();
    } catch (error) { toast(error.message); }
  },
  'delete-list': async (el) => {
    if (!confirm('Excluir esta lista?')) return;
    try {
      await send(`/lists/${el.dataset.id}`, 'DELETE');
      toast('Lista excluída.');
      navigate('/listas');
    } catch (error) { toast(error.message); }
  },
  'remove-from-list': async (el) => {
    try {
      await send(`/lists/${el.dataset.list}`, 'POST', { film_id: Number(el.dataset.id), remove: true });
      render();
    } catch (error) { toast(error.message); }
  },
  'delete-diary': async (el) => {
    if (!confirm('Excluir este registro do diário?')) return;
    try {
      await send(`/diary/${el.dataset.id}`, 'DELETE');
      toast('Registro excluído.');
      render();
    } catch (error) { toast(error.message); }
  },
};

async function removeImage(field) {
  if (!confirm(field === 'avatar' ? 'Remover a foto de perfil?' : 'Remover o banner do perfil?')) return;
  try {
    await send(`/profile/${field}`, 'DELETE');
    state.user = (await get('/session', 0)).user;
    toast('Imagem removida.');
    render();
  } catch (error) {
    toast(error.message);
  }
}

async function toggleEntry(el, key) {
  if (!(await requireUser())) return;
  const id = Number(el.dataset.id);
  const film = await get(`/films/${id}`, 0).catch(() => null);
  const current = Boolean(film?.entry?.[key]);
  try {
    await send('/entries', 'POST', { film_id: id, [key]: !current });
    toast(current ? 'Removido.' : key === 'watchlist' ? 'Adicionado a “Quero jogar”.' : 'Marcado como jogado.');
    render();
  } catch (error) { toast(error.message); }
}

document.addEventListener('click', (event) => {
  const actionEl = event.target.closest('[data-act]');
  if (actionEl) {
    const action = ACTIONS[actionEl.dataset.act];
    if (action) {
      event.preventDefault();
      action(actionEl);
      return;
    }
  }

  const link = event.target.closest('a[href]');
  if (!link) return;
  const href = link.getAttribute('href');
  if (!href.startsWith('/') || link.target === '_blank' || link.hasAttribute('download')) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  navigate(href);
});

window.addEventListener('popstate', () => render());

/* -------------------------------------------------------------------------- */
/* Inicialização                                                              */
/* -------------------------------------------------------------------------- */

async function boot() {
  $('#app').innerHTML = shellMarkup();

  try {
    const [films, session] = await Promise.all([get('/films', 0), get('/session', 0)]);
    setFilms(films);
    setUser(session.user || null);
  } catch {
    view().innerHTML = `<div class="empty" style="margin-top:60px"><h3>Servidor indisponível</h3><p>Não foi possível falar com o Savepoint agora.</p><button class="btn btn--ghost btn--sm" data-act="reload">Tentar de novo</button></div>`;
    return;
  }

  await render();
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/service-worker.js').catch(() => {}));
}

boot();
