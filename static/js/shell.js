/* Casca da aplicação: sidebar, barra superior, abas e telas de entrada. */

import { $, $$, esc, icon, media, state, avatar, get, send, setUser, toast, filmById } from './core.js';
import { t, LANGS, getLang, setLang, normalizeLang } from './i18n.js';

const NAV = [
  { href: '/', key: 'nav.home', icon: 'home' },
  { href: '/explorar', key: 'nav.explore', icon: 'search' },
  { href: '/estatisticas', key: 'nav.stats', icon: 'grid' },
  { href: '/biblioteca', key: 'nav.library', icon: 'gamepad' },
  { href: '/diario', key: 'nav.diary', icon: 'calendar' },
  { href: '/quero-jogar', key: 'nav.watchlist', icon: 'bookmark' },
  { href: '/listas', key: 'nav.lists', icon: 'list' },
  { href: '/comunidade', key: 'nav.community', icon: 'eye' },
  { href: '/pessoas', key: 'nav.people', icon: 'user' },
  { href: '/notificacoes', key: 'nav.notifications', icon: 'bell' },
  { href: '/ajustes', key: 'nav.settings', icon: 'settings' },
];

const artCollage = () =>
  state.films
    .filter((f) => f.backdrop)
    .slice(0, 6)
    .map((f) => `<img src="${media(f.backdrop)}" alt="">`)
    .join('');

function sideNav(active) {
  return NAV.map((item) => {
    const on = active === item.href || (item.href !== '/' && active.startsWith(item.href));
    return `<a href="${item.href}" class="${on ? 'is-active' : ''}">${icon(item.icon)}<span>${t(item.key)}</span></a>`;
  }).join('');
}

export function shellMarkup() {
  return `<aside class="sidebar" id="sidebar" aria-label="${t('nav.mainMenu')}">
    <div class="sidebar__art" aria-hidden="true">${artCollage()}</div>
    <div class="sidebar__scrim" aria-hidden="true"></div>
    <div class="sidebar__body">
      <div class="side-user" id="side-user"></div>
      <div class="side-stats" id="side-stats"></div>
      <nav class="side-nav" id="side-nav"></nav>
      <div class="sidebar__foot" id="side-foot"></div>
    </div>
  </aside>
  <div class="shade" id="shade" data-act="close-drawer"></div>
  <div class="shell">
    <div class="topbar" id="topbar"></div>
    <main class="view" id="view" tabindex="-1"></main>
  </div>
  <nav class="tabbar" id="tabbar" aria-label="${t('nav.mainMenu')}"></nav>`;
}

/* Seletor de idioma compacto, usado nas telas de entrada (sem sessão). */
export function langSwitch() {
  const current = getLang();
  return `<div class="lang-switch" role="group" aria-label="${t('settings.language')}">
    ${LANGS.map((lang) => `<button type="button" class="lang-switch__btn ${lang.code === current ? 'is-active' : ''}"
      data-lang="${lang.code}" aria-pressed="${lang.code === current}">${lang.short}</button>`).join('')}
  </div>`;
}

export function bindLangSwitch(root = document) {
  $$('[data-lang]', root).forEach((button) => {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      if (button.dataset.lang === getLang()) return;
      setLang(button.dataset.lang);
      // Sem sessão não há o que persistir no servidor: recarrega e pronto.
      if (!state.user) { location.reload(); return; }
      send('/profile', 'POST', { lang: getLang() })
        .then(() => { state.user.lang = getLang(); location.reload(); })
        .catch((error) => toast(error.message));
    });
  });
}

export function syncShell(path) {
  const user = state.user;
  $('#side-user').innerHTML = user
    ? `<a href="/perfil/${user.id}" class="side-user" style="gap:12px">${avatar({ ...user, id: user.id }, 'avatar--lg')}
        <div><div class="side-user__name">${esc(user.username)}</div><div class="side-user__handle">@${esc(user.username)}</div></div></a>`
    : `<a href="/login" class="side-user" style="gap:12px">${avatar({ username: '?', id: 0 })}
        <div><div class="side-user__name">${t('nav.signIn')}</div><div class="side-user__handle">${t('nav.createAccount')}</div></div></a>`;

  $('#side-stats').innerHTML = '';
  if (user) fillSideStats(user.id);

  $('#side-nav').innerHTML = sideNav(path);

  $('#side-foot').innerHTML = user
    ? `<button class="btn btn--ghost btn--block" data-act="logout">${icon('logout')} ${t('nav.signOut')}</button>`
    : `<a href="/login" class="btn btn--pink btn--block">${t('nav.signIn')}</a>`;

  $('#topbar').innerHTML = `
    <button class="icon-btn" data-act="open-drawer" aria-label="${t('nav.openMenu')}">${icon('menu')}</button>
    <a class="brand" href="/"><img class="brand__mark" src="/static/brand/mark-white.png" alt="" width="26" height="27"><span class="brand__word">savepoint<span class="brand__dot">.</span></span></a>
    ${user
      ? `<a href="/perfil/${user.id}" aria-label="${t('nav.myProfile')}">${avatar({ ...user, id: user.id })}</a>`
      : `<a class="btn btn--pink btn--sm" href="/login">${t('nav.signIn')}</a>`}`;

  const tabs = [
    { href: '/', icon: 'home', label: t('nav.home') },
    { href: '/explorar', icon: 'search', label: t('nav.explore') },
    { href: '/notificacoes', icon: 'bell', label: t('nav.notifications') },
    { href: user ? `/perfil/${user.id}` : '/login', icon: 'user', label: t('nav.profile') },
  ];
  $('#tabbar').innerHTML = tabs
    .map((tab) => {
      const on = path === tab.href || (tab.href !== '/' && path.startsWith(tab.href));
      return `<a class="tabbar__tab ${on ? 'is-active' : ''}" href="${tab.href}" aria-label="${tab.label}"${on ? ' aria-current="page"' : ''}>
        <span class="tabbar__icon">${icon(tab.icon)}</span>
        <span class="tabbar__label">${tab.label}</span>
      </a>`;
    })
    .join('');

  const immersive = /^\/(jogo|review|perfil)\//.test(path);
  document.body.dataset.view = path === '/' ? 'home' : immersive ? 'immersive' : 'app';
}

async function fillSideStats(id) {
  try {
    const profile = await get(`/users/${id}`, 60000);
    const box = $('#side-stats');
    if (!box) return;
    const followers = t(`common.followers.${profile.followers === 1 ? 'one' : 'many'}`);
    box.innerHTML = `<span>${profile.followers} ${followers}</span><span>${t('common.following')}</span>`;
  } catch {
    /* métricas são opcionais na casca */
  }
}

export function openDrawer() {  $('#sidebar').classList.add('is-open');
  $('#shade').classList.add('is-open');
  document.body.style.overflow = 'hidden';
  $('#sidebar').querySelector('a, button')?.focus({ preventScroll: true });
}

export function closeDrawer() {
  $('#sidebar').classList.remove('is-open');
  $('#shade').classList.remove('is-open');
  document.body.style.overflow = '';
}

/* -------------------------------------------------------------------------- */
/* Entrada                                                                    */
/* -------------------------------------------------------------------------- */

const logo = (size = '') => `<span class="brand ${size}"><img class="brand__mark" src="/static/brand/mark-white.png" alt="" width="26" height="27"><span class="brand__word">savepoint<span class="brand__dot">.</span></span></span>`;

function authBackdrop() {
  const picks = state.films.filter((f) => f.poster).slice(0, 9);
  const list = picks.length ? picks : [{}, {}, {}, {}, {}, {}, {}, {}, {}];
  return `<div class="auth__bg" aria-hidden="true">${list.map((f) => (f.poster ? `<img src="${media(f.poster)}" alt="">` : '<span></span>')).join('')}</div>`;
}

export function onboardingScreen() {
  const hero = state.films.find((f) => f.backdrop);
  return `<div class="onboard">
    <div class="onboard__hero" style="background-image:url('${media(hero?.backdrop)}')"></div>
    <div class="onboard__body">
      <div class="onboard__brand">${logo()}</div>
      <p class="onboard__quote">${t('onboard.quote')}</p>
      <div class="onboard__cta">
        <a class="btn btn--pink" href="/cadastro">${t('onboard.start')}</a>
        <a class="onboard__login" href="/login">${t('onboard.haveAccount')}</a>
      </div>
      ${langSwitch()}
    </div>
  </div>`;
}

export function authScreen(mode = 'login') {
  const register = mode === 'register';
  return `<div class="auth">
    ${authBackdrop()}
    <div class="auth__inner">
      <div class="auth__logo">${logo()}</div>
      <h1 class="auth__title">${register ? t('auth.register') : t('auth.login')}</h1>
      <p class="auth__sub">${register ? t('auth.subRegister') : t('auth.subLogin')}</p>
      <form id="auth-form" novalidate>
        ${register
          ? `<label class="field"><span class="field__label">${t('auth.username')}</span>
               <div class="input-group">${icon('user')}<input class="input" name="username" autocomplete="username" autocapitalize="none" required minlength="3" maxlength="24" placeholder="${t('auth.usernamePlaceholder')}"></div></label>
             <label class="field"><span class="field__label">${t('auth.email')}</span>
               <div class="input-group">${icon('share')}<input class="input" name="email" type="email" autocomplete="email" required placeholder="voce@email.com"></div></label>`
          : `<label class="field"><span class="field__label">${t('auth.loginField')}</span>
               <div class="input-group">${icon('user')}<input class="input" name="login" autocomplete="off" autocapitalize="none" spellcheck="false" required placeholder="voce@email.com"></div></label>`}
        <label class="field"><span class="field__label">${t('auth.password')}</span>
          <div class="input-group">${icon('lock')}<input class="input" name="password" type="password" autocomplete="${register ? 'new-password' : 'off'}" required minlength="8" placeholder="${t('auth.passwordHint')}"></div></label>
        ${register ? '' : `<div class="auth__aux"><a href="/recuperar">${t('auth.forgot')}</a></div>`}
        <p class="form-error" id="auth-error" hidden></p>
        <button class="btn btn--pink btn--block" type="submit">${register ? t('auth.register') : t('auth.login')}</button>
      </form>
      <p class="auth__switch">${register ? t('auth.haveAccount') : t('auth.noAccount')} <a href="${register ? '/login' : '/cadastro'}">${register ? t('auth.login') : t('auth.register')}</a></p>
      ${langSwitch()}
    </div>
  </div>`;
}

export function bindAuth(mode) {
  const form = $('#auth-form');
  if (!form) return;
  bindLangSwitch(form.closest('.auth') || document);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    const error = $('#auth-error');
    const data = Object.fromEntries(new FormData(form));
    // Quem se cadastra já leva o idioma escolhido na tela de entrada.
    if (mode === 'register') data.lang = getLang();
    error.hidden = true;
    button.disabled = true;
    const label = button.textContent;
    button.textContent = mode === 'register' ? t('auth.creating') : t('auth.signingIn');
    try {
      await send(`/auth/${mode === 'register' ? 'register' : 'login'}`, 'POST', data);
      const { user } = await get('/session', 0);
      if (!user) throw new Error(t('auth.sessionError'));
      setUser(user);
      if (user.lang) setLang(user.lang);
      toast(t('auth.welcome', { name: user.username }));
      location.assign('/');
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      button.disabled = false;
      button.textContent = label;
    }
  });
}

export function recoveryScreen() {
  return `<div class="auth">
    ${authBackdrop()}
    <div class="auth__inner">
      <div class="auth__logo">${logo()}</div>
      <h1 class="auth__title">${t('auth.recoveryTitle')}</h1>
      <p class="auth__sub">${t('auth.recoverySub')}</p>
      <form id="recovery-form">
        <label class="field"><span class="field__label">${t('auth.email')}</span>
          <div class="input-group">${icon('share')}<input class="input" name="email" type="email" required placeholder="voce@email.com"></div></label>
        <p class="form-error" id="auth-error" hidden></p>
        <button class="btn btn--pink btn--block" type="submit">${t('auth.sendLink')}</button>
      </form>
      <p class="auth__switch"><a href="/login">${t('auth.backToLogin')}</a></p>
      ${langSwitch()}
    </div>
  </div>`;
}

export function bindRecovery() {
  const form = $('#recovery-form');
  if (!form) return;
  bindLangSwitch(form.closest('.auth') || document);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await send('/password/forgot', 'POST', Object.fromEntries(new FormData(form)));
      toast(t('auth.linkSent'));
      location.assign('/login');
    } catch (err) {
      const box = $('#auth-error');
      box.textContent = err.message;
      box.hidden = false;
      button.disabled = false;
    }
  });
}

export function resetScreen(token) {
  return `<div class="auth">
    ${authBackdrop()}
    <div class="auth__inner">
      <div class="auth__logo">${logo()}</div>
      <h1 class="auth__title">${t('auth.resetTitle')}</h1>
      <p class="auth__sub">${t('auth.resetSub')}</p>
      <form id="reset-form">
        <input type="hidden" name="token" value="${esc(token)}">
        <label class="field"><span class="field__label">${t('auth.newPassword')}</span>
          <div class="input-group">${icon('lock')}<input class="input" name="password" type="password" minlength="8" required placeholder="${t('auth.passwordHint')}" autocomplete="new-password"></div></label>
        <p class="form-error" id="auth-error" hidden></p>
        <button class="btn btn--pink btn--block" type="submit">${t('auth.savePassword')}</button>
      </form>
      <p class="auth__switch"><a href="/login">${t('auth.backToLogin')}</a></p>
      ${langSwitch()}
    </div>
  </div>`;
}

export function bindReset() {
  const form = $('#reset-form');
  if (!form) return;
  bindLangSwitch(form.closest('.auth') || document);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    try {
      await send('/password/reset', 'POST', Object.fromEntries(new FormData(form)));
      toast(t('auth.passwordUpdated'));
      location.assign('/login');
    } catch (error) {
      const box = $('#auth-error');
      box.textContent = error.message;
      box.hidden = false;
      button.disabled = false;
    }
  });
}
