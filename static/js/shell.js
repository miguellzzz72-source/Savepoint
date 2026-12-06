/* Casca da aplicação: sidebar, barra superior, abas e telas de entrada. */

import { $, $$, esc, icon, media, state, avatar, get, send, setUser, toast, filmById } from './core.js';

const NAV = [
  { href: '/', label: 'Início', icon: 'home' },
  { href: '/explorar', label: 'Explorar', icon: 'search' },
  { href: '/diario', label: 'Meu diário', icon: 'calendar' },
  { href: '/quero-jogar', label: 'Quero jogar', icon: 'bookmark' },
  { href: '/listas', label: 'Listas', icon: 'list' },
  { href: '/comunidade', label: 'Comunidade', icon: 'eye' },
  { href: '/notificacoes', label: 'Notificações', icon: 'bell' },
  { href: '/ajustes', label: 'Ajustes', icon: 'settings' },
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
    return `<a href="${item.href}" class="${on ? 'is-active' : ''}">${icon(item.icon)}<span>${item.label}</span></a>`;
  }).join('');
}

export function shellMarkup() {
  return `<aside class="sidebar" id="sidebar" aria-label="Navegação principal">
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
  <nav class="tabbar" id="tabbar" aria-label="Abas"></nav>`;
}

export function syncShell(path) {
  const user = state.user;
  $('#side-user').innerHTML = user
    ? `<a href="/perfil/${user.id}" class="side-user" style="gap:12px">${avatar({ ...user, id: user.id }, 'avatar--lg')}
        <div><div class="side-user__name">${esc(user.username)}</div><div class="side-user__handle">@${esc(user.username)}</div></div></a>`
    : `<a href="/login" class="side-user" style="gap:12px">${avatar({ username: '?', id: 0 })}
        <div><div class="side-user__name">Entrar</div><div class="side-user__handle">Crie sua conta</div></div></a>`;

  $('#side-stats').innerHTML = '';
  if (user) fillSideStats(user.id);

  $('#side-nav').innerHTML = sideNav(path);

  $('#side-foot').innerHTML = user
    ? `<button class="btn btn--ghost btn--block" data-act="logout">${icon('logout')} Sair</button>`
    : `<a href="/login" class="btn btn--pink btn--block">Entrar</a>`;

  $('#topbar').innerHTML = `
    <button class="icon-btn" data-act="open-drawer" aria-label="Abrir menu">${icon('menu')}</button>
    <a class="brand" href="/"><img class="brand__mark" src="/static/brand/mark-white.png" alt="" width="26" height="27"><span class="brand__word">savepoint<span class="brand__dot">.</span></span></a>
    ${user
      ? `<a href="/perfil/${user.id}" aria-label="Meu perfil">${avatar({ ...user, id: user.id })}</a>`
      : `<a class="btn btn--pink btn--sm" href="/login">Entrar</a>`}`;

  const tabs = [
    { href: '/', icon: 'home', label: 'Início' },
    { href: '/explorar', icon: 'search', label: 'Explorar' },
    { href: '/notificacoes', icon: 'bell', label: 'Notificações' },
    { href: user ? `/perfil/${user.id}` : '/login', icon: 'user', label: 'Perfil' },
  ];
  $('#tabbar').innerHTML = tabs
    .map((tab) => {
      const on = path === tab.href || (tab.href !== '/' && path.startsWith(tab.href));
      return `<a class="tabbar__tab ${on ? 'is-active' : ''}" href="${tab.href}" aria-label="${tab.label}">${icon(tab.icon)}</a>`;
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
    box.innerHTML = `<span>${profile.followers} seguidores</span><span>${profile.following} seguindo</span>`;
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
      <p class="onboard__quote">“Registre os jogos que você jogou.<br>Guarde aqueles que quer jogar.<br>Mostre aos amigos o que vale a pena.”</p>
      <div class="onboard__cta">
        <a class="btn btn--pink" href="/cadastro">Começar</a>
        <a class="onboard__login" href="/login">Já tenho uma conta</a>
      </div>
    </div>
  </div>`;
}

export function authScreen(mode = 'login') {
  const register = mode === 'register';
  return `<div class="auth">
    ${authBackdrop()}
    <div class="auth__inner">
      <div class="auth__logo">${logo()}</div>
      <h1 class="auth__title">${register ? 'Criar conta' : 'Entrar'}</h1>
      <p class="auth__sub">${register ? 'Comece a registrar o que você joga.' : 'Entre para continuar de onde parou.'}</p>
      <form id="auth-form" novalidate>
        ${register
          ? `<label class="field"><span class="field__label">Nome de usuário</span>
               <div class="input-group">${icon('user')}<input class="input" name="username" autocomplete="username" autocapitalize="none" required minlength="3" maxlength="24" placeholder="seunome"></div></label>
             <label class="field"><span class="field__label">E-mail</span>
               <div class="input-group">${icon('share')}<input class="input" name="email" type="email" autocomplete="email" required placeholder="voce@email.com"></div></label>`
          : `<label class="field"><span class="field__label">E-mail ou usuário</span>
               <div class="input-group">${icon('user')}<input class="input" name="login" autocomplete="off" autocapitalize="none" spellcheck="false" required placeholder="voce@email.com"></div></label>`}
        <label class="field"><span class="field__label">Senha</span>
          <div class="input-group">${icon('lock')}<input class="input" name="password" type="password" autocomplete="${register ? 'new-password' : 'off'}" required minlength="8" placeholder="mínimo 8 caracteres"></div></label>
        ${register ? '' : '<div class="auth__aux"><a href="/recuperar">Esqueci minha senha</a></div>'}
        <p class="form-error" id="auth-error" hidden></p>
        <button class="btn btn--pink btn--block" type="submit">${register ? 'Criar conta' : 'Entrar'}</button>
      </form>
      <p class="auth__switch">${register ? 'Já tem conta?' : 'Ainda não tem conta?'} <a href="${register ? '/login' : '/cadastro'}">${register ? 'Entrar' : 'Criar conta'}</a></p>
    </div>
  </div>`;
}

export function bindAuth(mode) {
  const form = $('#auth-form');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    const error = $('#auth-error');
    const data = Object.fromEntries(new FormData(form));
    error.hidden = true;
    button.disabled = true;
    const label = button.textContent;
    button.textContent = mode === 'register' ? 'Criando…' : 'Entrando…';
    try {
      await send(`/auth/${mode === 'register' ? 'register' : 'login'}`, 'POST', data);
      const { user } = await get('/session', 0);
      if (!user) throw new Error('Não foi possível manter a sessão. Verifique os cookies do navegador.');
      setUser(user);
      toast(`Bem-vindo(a), ${user.username}`);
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
      <h1 class="auth__title">Recuperar senha</h1>
      <p class="auth__sub">Enviaremos um link de redefinição para o seu e-mail.</p>
      <form id="recovery-form">
        <label class="field"><span class="field__label">E-mail</span>
          <div class="input-group">${icon('share')}<input class="input" name="email" type="email" required placeholder="voce@email.com"></div></label>
        <p class="form-error" id="auth-error" hidden></p>
        <button class="btn btn--pink btn--block" type="submit">Enviar link</button>
      </form>
      <p class="auth__switch"><a href="/login">Voltar para o login</a></p>
    </div>
  </div>`;
}

export function bindRecovery() {
  const form = $('#recovery-form');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await send('/password/forgot', 'POST', Object.fromEntries(new FormData(form)));
      toast('Se a conta existir, o e-mail chegará em instantes.');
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
      <h1 class="auth__title">Nova senha</h1>
      <p class="auth__sub">Escolha uma senha nova para entrar na sua conta.</p>
      <form id="reset-form">
        <input type="hidden" name="token" value="${esc(token)}">
        <label class="field"><span class="field__label">Nova senha</span>
          <div class="input-group">${icon('lock')}<input class="input" name="password" type="password" minlength="8" required placeholder="mínimo 8 caracteres" autocomplete="new-password"></div></label>
        <p class="form-error" id="auth-error" hidden></p>
        <button class="btn btn--pink btn--block" type="submit">Salvar senha</button>
      </form>
      <p class="auth__switch"><a href="/login">Voltar para o login</a></p>
    </div>
  </div>`;
}

export function bindReset() {
  const form = $('#reset-form');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    try {
      await send('/password/reset', 'POST', Object.fromEntries(new FormData(form)));
      toast('Senha atualizada.');
      location.assign('/login');
    } catch (error) {
      const box = $('#auth-error');
      box.textContent = error.message;
      box.hidden = false;
      button.disabled = false;
    }
  });
}
