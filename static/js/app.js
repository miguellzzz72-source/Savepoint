/* Roteador e ações globais. */

import { $, $$, esc, get, send, state, setUser, setFilms, toast, hydrateImages, closeSheet } from './core.js';
import {
  shellMarkup, syncShell, openDrawer, closeDrawer, onboardingScreen, authScreen, bindAuth,
  recoveryScreen, bindRecovery, resetScreen, bindReset, bindLangSwitch,
} from './shell.js';
import { t, initLang } from './i18n.js';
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
  { path: /^\/jogo\/(\d+)$/, render: (id) => screens.game(id), after: () => screens.bindGame() },
  { path: /^\/review\/(\d+)$/, render: (id) => screens.review(id), after: (id) => screens.bindReview(Number(id)) },
  { path: /^\/critica\/(\d+)$/, render: (id) => screens.critique(id), after: (id) => screens.bindCritique(Number(id)) },
  { path: /^\/perfil\/(\d+)$/, render: (id) => screens.profile(id) },
  { path: /^\/listas$/, render: () => screens.lists() },
  { path: /^\/lista\/(\d+)$/, render: (id) => screens.listDetail(id) },
  { path: /^\/diario$/, render: () => screens.diary() },
  { path: /^\/biblioteca$/, render: () => screens.library() },
  { path: /^\/quero-jogar$/, render: () => screens.watchlist() },
  { path: /^\/comunidade$/, render: () => screens.community() },
  { path: /^\/pessoas$/, render: () => screens.people() },
  { path: /^\/estatisticas$/, render: () => screens.stats() },
  { path: /^\/pro$/, render: () => screens.pro() },
  { path: /^\/notificacoes$/, render: () => screens.notifications() },
  { path: /^\/ajustes$/, render: () => screens.settings(), after: () => screens.bindSettings() },
];

const notFound = () => `<div class="composer__head" style="padding-top:40px"><h1 style="font-size:22px;font-weight:700">${t('error.notFoundTitle')}</h1></div>
  <p class="muted" style="font-size:12.5px">${t('error.notFoundText')}</p>
  <a class="btn btn--pink" href="/" style="margin-top:16px">${t('error.goHome')}</a>`;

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
    bindLangSwitch(view());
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
      <div class="empty__icon">!</div><h3>${t('error.loadTitle')}</h3>
      <p>${esc(error.message)}</p><button class="btn btn--ghost btn--sm" data-act="reload">${t('error.retry')}</button></div>`;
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
      toast(t('toast.linkCopied'));
    } catch {
      toast(t('toast.copyManually'));
    }
  },
  logout: async () => {
    try { await send('/auth/logout', 'POST', {}); } catch { /* sessão já encerrada */ }
    setUser(null);
    toast(t('toast.loggedOut'));
    navigate('/');
  },
  'new-list': () => screens.newListSheet(),
  'more-reviews': (el) => screens.moreReviews(el),
  'more-films': (el) => screens.moreFilms(el),
  'edit-profile': () => navigate('/ajustes'),
  like: async (el) => {
    if (!(await requireUser())) return;
    const was = el.dataset.liked === '1';
    try {
      await send(`/likes/${el.dataset.id}`);
      // Atualiza no lugar em vez de render(): o card aparece em várias telas
      // e um re-render jogaria a página para o topo no meio da leitura.
      const now = !was;
      el.dataset.liked = now ? '1' : '0';
      el.setAttribute('aria-pressed', String(now));
      el.classList.toggle('is-on', now);
      const counter = el.querySelector('span');
      if (counter) counter.textContent = String(Math.max(0, Number(counter.textContent) + (now ? 1 : -1)));
    } catch (error) { toast(error.message); }
  },
  connections: (el) => screens.connectionsSheet(Number(el.dataset.id), el.dataset.type),
  'delete-comment': async (el) => {
    if (!(await requireUser())) return;
    if (!confirm(t('comments.confirmDelete'))) return;
    try {
      await send(`/comments/${el.dataset.id}`, 'DELETE');
      // Some sem render(): o comentário é um item de uma lista que o usuário
      // está lendo, e recarregar a página jogaria tudo para o topo.
      el.closest('.comment')?.remove();
      toast(t('comments.deleted'));
    } catch (error) { toast(error.message); }
  },
  'remove-avatar': () => removeImage('avatar'),
  'remove-banner': () => removeImage('banner'),
  'add-to-list': (el) => requireUser() && screens.addToListsSheet(Number(el.dataset.id)),
  'add-film-list': (el) => screens.addFilmToListSheet(Number(el.dataset.id)),
  'expand-synopsis': (el) => {
    $('#synopsis')?.classList.remove('is-clamped');
    el.remove();
  },
  'status-sheet': (el) => screens.statusSheet(Number(el.dataset.id)),
  'set-status': async (el) => {
    if (!(await requireUser())) return;
    const status = el.dataset.status || null;
    try {
      await send('/entries', 'POST', { film_id: Number(el.dataset.id), status });
      closeSheet();
      toast(t('status.saved'));
      render();
    } catch (error) { toast(error.message); }
  },
  favorite: async (el) => {
    if (!(await requireUser())) return;
    const id = Number(el.dataset.id);
    const film = await get(`/films/${id}`, 0).catch(() => null);
    const current = Boolean(film?.favorite);
    // Avisa antes de chamar a API: o limite é de quatro e a mensagem do
    // servidor é sempre em português.
    if (!current && (film?.favorites_count || 0) >= 4) {
      toast(t('game.favoriteLimit'));
      return;
    }
    try {
      await send(`/favorites/${id}`, 'POST', {});
      toast(current ? t('toast.unfavorited') : t('toast.favorited'));
      render();
    } catch (error) {
      toast(error.message);
    }
  },
  follow: async (el) => {
    if (!(await requireUser())) return;
    const was = el.dataset.following === '1';
    try {
      await send(`/follow/${el.dataset.id}`);
      toast(was ? t('toast.unfollowed') : t('toast.followed'));
      // Dentro de uma folha o render não alcança o botão: a folha fica por
      // cima e o rótulo velho continuaria à vista. Atualiza no lugar.
      if (el.closest('#sheet-root')) {
        const now = !was;
        el.dataset.following = now ? '1' : '0';
        el.textContent = now ? t('profile.following') : t('profile.follow');
        el.classList.toggle('btn--pink', !now);
        el.classList.toggle('btn--ghost', now);
      }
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
    if (!confirm(t('lists.confirmDelete'))) return;
    try {
      await send(`/lists/${el.dataset.id}`, 'DELETE');
      toast(t('lists.deleted'));
      navigate('/listas');
    } catch (error) { toast(error.message); }
  },
  'remove-from-list': async (el) => {
    try {
      await send(`/lists/${el.dataset.list}`, 'POST', { film_id: Number(el.dataset.id), remove: true });
      render();
    } catch (error) { toast(error.message); }
  },
  'clone-list': async (el) => {
    if (!(await requireUser())) return;
    try {
      const { id } = await send(`/lists/${el.dataset.id}/clone`, 'POST', {});
      toast(t('lists.cloned'));
      navigate(`/lista/${id}`);
    } catch (error) {
      toast(error.message);
    }
  },
  'close-ad': (el) => {
    el.closest('.adcard')?.remove();
  },
  'delete-diary': async (el) => {
    if (!confirm(t('diary.confirmDelete'))) return;
    try {
      await send(`/diary/${el.dataset.id}`, 'DELETE');
      toast(t('diary.deleted'));
      render();
    } catch (error) { toast(error.message); }
  },
};

async function removeImage(field) {
  const question = field === 'avatar' ? t('settings.confirmRemoveAvatar') : t('settings.confirmRemoveBanner');
  if (!confirm(question)) return;
  try {
    await send(`/profile/${field}`, 'DELETE');
    state.user = (await get('/session', 0)).user;
    toast(t('settings.imageRemoved'));
    render();
  } catch (error) {
    toast(error.message);
  }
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
  let films = [];
  let user = null;
  try {
    const [catalog, session] = await Promise.all([get('/films', 0), get('/session', 0)]);
    films = catalog;
    user = session.user || null;
  } catch {
    // Sem catálogo a casca ainda serve; a tela de erro aparece no lugar da rota.
    $('#app').innerHTML = shellMarkup();
    view().innerHTML = `<div class="empty" style="margin-top:60px"><h3>${t('error.loadTitle')}</h3><p>${t('error.offline')}</p><button class="btn btn--ghost btn--sm" data-act="reload">${t('error.retry')}</button></div>`;
    return;
  }

  // O idioma precisa estar definido antes de montar a casca: os rótulos da
  // navegação são gerados junto com ela.
  initLang(user?.lang);
  setFilms(films);
  setUser(user);
  $('#app').innerHTML = shellMarkup();

  await render();
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/service-worker.js').catch(() => {}));
}

boot();
