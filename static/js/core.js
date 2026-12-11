/* Núcleo: estado, acesso à API, ícones e primitivos de interface. */

import { t, count, getLang } from './i18n.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Estado global da aplicação. */
export const state = {
  user: null,
  films: [],
  filmsById: new Map(),
  avatarVersion: 0,
};

export function setUser(user) {
  state.user = user;
  state.avatarVersion = Date.now();
}

export function setFilms(list) {
  state.films = list;
  state.filmsById = new Map(list.map((f) => [f.id, f]));
}

export const filmById = (id) => state.filmsById.get(Number(id));

/* Capas: o catálogo guarda caminhos relativos da CDN da Steam. */
export function media(path) {
  if (!path) return '';
  if (path.startsWith('/steam/')) return `https://cdn.cloudflare.steamstatic.com/steam/apps/${path.slice(7)}`;
  // Arte que mora no próprio app (jogos fora da Steam).
  if (path.startsWith('/static/')) return path;
  if (/^https:\/\//.test(path)) return path;
  return '';
}

/* -------------------------------------------------------------------------- */
/* API                                                                        */
/* -------------------------------------------------------------------------- */

const cache = new Map();

async function request(path, method, body) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new Error(t('error.offline'));
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    throw new Error(t('error.badResponse'));
  }
  if (!response.ok) throw new Error(payload?.error || t('error.generic'));
  return payload;
}

export function invalidate(prefix = '') {
  for (const key of [...cache.keys()]) if (key.startsWith(prefix)) cache.delete(key);
}

export async function get(path, ttl = 20000) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  const value = await request(path, 'GET');
  cache.set(path, { at: Date.now(), value });
  return value;
}

export async function send(path, method = 'POST', body = {}) {
  const value = await request(path, method, body);
  invalidate();
  return value;
}

/* -------------------------------------------------------------------------- */
/* Ícones                                                                     */
/* -------------------------------------------------------------------------- */

const PATHS = {
  menu: '<path d="M4 7h16M4 12h11M4 17h16"/>',
  more: '<circle cx="5.5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18.5" cy="12" r="1.4"/>',
  home: '<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  bell: '<path d="M18 15V10a6 6 0 1 0-12 0v5l-1.5 2.5h15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5c1.4-3.8 4.1-5.6 7.5-5.6s6.1 1.8 7.5 5.6"/>',
  star: '<path d="m12 3.6 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.8l5.9-.8z"/>',
  heart: '<path d="M12 20s-7.5-4.4-7.5-9.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 3.2C19.5 15.6 12 20 12 20z"/>',
  bookmark: '<path d="M6.5 4h11v17l-5.5-4-5.5 4z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  list: '<path d="M4 7h10M4 12h10M4 17h7"/><path d="m17 13 3 3-3 3"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="15" rx="3"/><path d="M8 3.5v4M16 3.5v4M4 10h16"/>',
  back: '<path d="M14.5 5 8 12l6.5 7"/>',
  chevron: '<path d="m9.5 5 7 7-7 7"/>',
  logout: '<path d="M15 5h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-3"/><path d="M10 8.5 6 12l4 3.5M6 12h8"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  share: '<path d="M12 16V4"/><path d="m8 7.5 4-3.5 4 3.5"/><path d="M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/>',
  edit: '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z"/>',
  gamepad: '<rect x="3" y="8" width="18" height="9" rx="4.5"/><path d="M8 11v3M6.5 12.5h3M15.5 12h.01M17.5 13.5h.01"/>',
  eye: '<path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6"/>',
  trash: '<path d="M5 7h14M9 7V5h6v2M7 7l1 13h8l1-13"/>',
  chat: '<path d="M20 12.5c0 3.6-3.6 6.5-8 6.5a9.6 9.6 0 0 1-2.5-.3L5 21l1-3.3A6.1 6.1 0 0 1 4 12.5C4 8.9 7.6 6 12 6s8 2.9 8 6.5z"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4.5a2.5 2.5 0 0 0 2.5 2.5M17 6h2.5A2.5 2.5 0 0 1 17 8.5"/><path d="M12 14v3M9 20h6M10 20l.5-3M14 20l-.5-3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M18 6l-1.4 1.4M7.4 16.6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
};

export function icon(name, cls = '') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`;
}

export function stars(value, cls = '') {
  const n = Math.round(Number(value) || 0);
  return `<span class="stars ${cls}" role="img" aria-label="${n}/5">${[1, 2, 3, 4, 5]
    .map((i) => icon('star', i <= n ? '' : 'is-empty'))
    .join('')}</span>`;
}

/* -------------------------------------------------------------------------- */
/* Utilidades                                                                 */
/* -------------------------------------------------------------------------- */

export function avatar(user, cls = '') {
  const id = user.user_id ?? user.id;
  const has = user.has_avatar;
  const name = user.username || '?';
  const inner = has
    ? `<img src="/api/users/${id}/avatar?v=${state.avatarVersion}" alt="">`
    : esc(name[0] || '?');
  return `<span class="avatar ${cls}">${inner}</span>`;
}

export function when(value) {
  if (!value) return '';
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return t('common.now');
  if (diff < 3600) return `${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h`;
  if (diff < 604800) return `${Math.floor(diff / 86400)} d`;
  return date.toLocaleDateString(getLang(), { day: '2-digit', month: 'short' });
}

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export { count };

let toastTimer;
export function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('is-visible'), 2800);
}

/* Folha modal. Devolve o elemento para quem precisar montar handlers. */
export function sheet(html, { onMount } = {}) {
  const root = $('#sheet-root');
  const previous = document.activeElement;
  root.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">
    <div class="sheet__shade" data-sheet-close></div>
    <div class="sheet__panel">${html}</div>
  </div>`;
  const close = () => {
    root.innerHTML = '';
    document.removeEventListener('keydown', onKey);
    if (previous instanceof HTMLElement) previous.focus();
  };
  const onKey = (event) => { if (event.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  root.querySelectorAll('[data-sheet-close]').forEach((el) => el.addEventListener('click', close));
  onMount?.(root.querySelector('.sheet__panel'), close);
  root.querySelector('input, textarea, button')?.focus({ preventScroll: true });
  return close;
}

export const closeSheet = () => { $('#sheet-root').innerHTML = ''; };

/* Imagens entram com fade quando carregam, evitando salto de layout. */
export function hydrateImages(root = document) {
  $$('img[data-fade]', root).forEach((img) => {
    const fallback = () => {
      const alt = img.dataset.fallback;
      if (!alt || img.dataset.fallbackUsed) return false;
      img.dataset.fallbackUsed = '1';
      img.src = alt;
      return true;
    };
    // Sem capa e sem backdrop, o cartão assume a inicial do jogo em vez de
    // ficar um retângulo vazio.
    const fail = () => img.classList.add('is-failed');
    if (img.complete && !img.naturalWidth) { if (!fallback()) fail(); }
    if (img.complete && img.naturalWidth) img.classList.add('is-loaded');
    else {
      img.addEventListener('load', () => img.classList.add('is-loaded'), { once: true });
      img.addEventListener('error', () => { if (!fallback()) fail(); });
    }
  });
}

export function poster(film, { stars: showStars = false, title = false, badge = '', wide = false } = {}) {
  const id = film.id ?? film.film_id;
  const initial = (film.title || '?').trim().charAt(0).toUpperCase();
  const src = wide ? (film.backdrop || film.poster) : film.poster;
  return `<a class="poster${wide ? ' poster--wide' : ''}" href="/jogo/${id}">
    <div class="poster__img"><img data-fade loading="lazy" src="${media(src)}" ${film.backdrop ? `data-fallback="${media(film.backdrop)}"` : ''} alt="${esc(t('game.coverAlt', { title: film.title }))}"><span class="poster__ph" aria-hidden="true"></span><span class="poster__fb" aria-hidden="true">${esc(initial)}</span>${badge ? `<span class="poster__badge">${esc(badge)}</span>` : ''}</div>
    ${title ? `<div class="poster__title">${esc(film.title)}</div>` : ''}
    ${showStars && (film.user_rating || film.rating) ? `<div class="poster__meta">${stars(film.user_rating || film.rating)}</div>` : ''}
  </a>`;
}

export function reviewCard(item) {
  // O botão de curtir não pode ficar dentro do <a>: clique em botão dentro de
  // link é HTML inválido e o navegador dispara os dois. São irmãos.
  const liked = Boolean(item.liked);
  const comments = Number(item.comments) || 0;
  // O cartão abre a crítica, não o jogo: é ali que a conversa acontece.
  return `<div class="reviewcard">
    <a class="reviewcard__link" href="/critica/${item.id}">
      ${avatar({ id: item.user_id, username: item.username, has_avatar: item.has_avatar }, 'avatar--sm')}
      <div class="reviewcard__body">
        <div class="reviewcard__top">
          <span class="reviewcard__name">${esc(item.username)}</span>
          ${stars(item.rating)}
        </div>
        <p class="reviewcard__text">${esc(item.review)}</p>
        <div class="reviewcard__foot">
          <span>${esc(item.title)}</span>
          <span>·</span>
          <span>${when(item.updated || item.created)}</span>
        </div>
      </div>
      <div class="reviewcard__poster"><img data-fade loading="lazy" src="${media(item.poster)}" ${item.backdrop ? `data-fallback="${media(item.backdrop)}"` : ''} alt=""></div>
    </a>
    <div class="reviewcard__acts">
      <button class="reviewcard__like ${liked ? 'is-on' : ''}" type="button"
        data-act="like" data-id="${item.id}" data-liked="${liked ? 1 : 0}"
        aria-pressed="${liked}" aria-label="${t('review.like')}">
        ${icon('heart')}<span>${item.likes || 0}</span>
      </button>
      ${comments
        ? `<a class="reviewcard__like" href="/critica/${item.id}" aria-label="${t('comments.open')}">
            ${icon('chat')}<span>${comments}</span></a>`
        : ''}
    </div>
  </div>`;
}
