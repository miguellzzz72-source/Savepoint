/* Telas. Cada função devolve HTML; o roteador cuida da montagem. */

import {
  $, $$, esc, icon, media, state, avatar, get, send, toast, sheet, closeSheet,
  poster, reviewCard, stars, when, plural, hydrateImages, filmById,
} from './core.js';

const sectionHead = (title, link, label = 'Ver tudo') =>
  `<div class="section__head"><h2 class="section__title">${title}</h2>${link ? `<a class="section__link" href="${link}">${label}</a>` : ''}</div>`;

const rail = (items) => `<div class="rail">${items.join('')}</div>`;

const emptyState = (title, text, action = '') =>
  `<div class="empty"><div class="empty__icon">${icon('gamepad')}</div><h3>${title}</h3><p>${text}</p>${action}</div>`;

const listCard = (list) => `<a class="listcard" href="/lista/${list.id}">
  <div class="listcard__covers">${(list.covers || []).slice(0, 3).map((c) => `<img data-fade loading="lazy" src="${media(c.poster)}" alt="">`).join('') || '<span></span><span></span><span></span>'}</div>
  <div class="listcard__title">${esc(list.title)}</div>
  <div class="listcard__meta">${plural(list.count, 'jogo', 'jogos')} · ${esc(list.username === 'savepoint.editorial' ? 'Seleção editorial' : list.username)}</div>
</a>`;

/* -------------------------------------------------------------------------- */
/* Início                                                                     */
/* -------------------------------------------------------------------------- */

export async function home() {
  const [discover, reviews, lists, shelves] = await Promise.all([
    get('/discover', 60000),
    get('/reviews', 30000),
    get('/lists', 60000),
    get('/shelves', 120000).catch(() => []),
  ]);

  // Combina atividade real, destaques externos e catálogo por nota: o trilho nunca fica vazio.
  const seen = new Set();
  const popular = [];
  const ranked = [...state.films].sort((a, b) => (b.rating || 0) - (a.rating || 0));
  for (const film of [...(discover.trending || []), ...(discover.popular || []), ...ranked]) {
    if (!film || seen.has(film.id)) continue;
    seen.add(film.id);
    popular.push(film);
    if (popular.length === 10) break;
  }

  let feed = reviews;
  if (state.user) {
    try {
      const friends = await get('/feed', 30000);
      if (friends.length) feed = friends;
    } catch {
      /* feed é opcional */
    }
  }

  const topLists = [...lists].sort((a, b) => b.likes - a.likes || b.count - a.count).slice(0, 6);
  const name = state.user ? esc(state.user.username) : 'jogador(a)';

  return `
  <div class="home-top">
    <button class="icon-btn" data-act="open-drawer" aria-label="Abrir menu">${icon('menu')}</button>
    <a class="brand" href="/"><img class="brand__mark" src="/static/brand/mark-white.png" alt="" width="26" height="27"><span class="brand__word">savepoint<span class="brand__dot">.</span></span></a>
    ${state.user
      ? `<a href="/perfil/${state.user.id}" aria-label="Meu perfil">${avatar({ ...state.user, id: state.user.id })}</a>`
      : `<a class="btn btn--pink btn--sm" href="/login">Entrar</a>`}
  </div>

  <div class="greeting" style="margin-top:10px">
    <h1>Olá, ${name}!</h1>
    <p>Avalie ou registre os jogos que você jogou.</p>
  </div>

  <section class="section">
    ${sectionHead('Populares do mês', '/explorar')}
    ${rail(popular.slice(0, 12).map((f) => poster(f)))}
  </section>

  ${(shelves || []).map((shelf) => `
  <section class="section" data-shelf="${esc(shelf.slug)}">
    ${sectionHead(esc(shelf.title), shelf.link ? encodeURI(shelf.link) : null)}
    ${rail(shelf.items.map((f) => poster(f)))}
  </section>`).join('')}

  <section class="section">
    ${sectionHead('Listas populares', '/listas')}
    ${topLists.length
      ? rail(topLists.map(listCard))
      : emptyState('Nenhuma lista ainda', 'Reúna jogos em uma coleção e mostre seu gosto.', '<button class="btn btn--pink btn--sm" data-act="new-list">Criar lista</button>')}
  </section>

  <section class="section">
    ${sectionHead('Reviews da comunidade', '/comunidade')}
    ${feed.length
      ? feed.slice(0, 4).map(reviewCard).join('')
      : emptyState('Ninguém escreveu ainda', 'Seja a primeira pessoa a registrar o que sentiu jogando.', `<a class="btn btn--pink btn--sm" href="/explorar">Escolher um jogo</a>`)}
  </section>`;
}

/* -------------------------------------------------------------------------- */
/* Explorar                                                                   */
/* -------------------------------------------------------------------------- */

const FILM_PAGE = 48;
let filmOffset = 0;
let filmTerm = '';
let filmGenreFilter = '';

export async function explore(params) {
  const query = params.get('q') || '';
  const genre = params.get('g') || '';
  const path = `/films?q=${encodeURIComponent(query)}&genre=${encodeURIComponent(genre)}&limit=${FILM_PAGE}`;
  const [films, genreList] = await Promise.all([get(path, 15000), get('/genres', 60000)]);

  filmOffset = films.length;
  filmTerm = query;
  filmGenreFilter = genre;
  const featured = films[0];

  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 class="greeting" style="font-size:22px">Explorar</h1>
  </div>
  <form id="explore-form" role="search" style="margin-bottom:14px">
    <div class="input-group">
      ${icon('search')}
      <input class="input" name="q" value="${esc(query)}" placeholder="Buscar jogo ou estúdio" autocomplete="off" aria-label="Buscar jogos">
    </div>
  </form>
  <div class="rail" style="gap:7px;margin-bottom:18px">
    <a class="chip ${genre ? '' : 'chip--pink'}" href="/explorar${query ? `?q=${encodeURIComponent(query)}` : ''}">Todos</a>
    ${genreList.map((g) => `<a class="chip ${genre === g.genre ? 'chip--pink' : ''}" href="/explorar?g=${encodeURIComponent(g.genre)}${query ? `&q=${encodeURIComponent(query)}` : ''}">${esc(g.genre)} <span class="muted">${g.count}</span></a>`).join('')}
  </div>
  ${featured && !query && !genre ? `<a class="spotlight" href="/jogo/${featured.id}">
      <img data-fade src="${media(featured.backdrop || featured.poster)}" alt="">
      <div class="spotlight__shade"></div>
      <div class="spotlight__body">
        <div><div class="eyebrow">Em destaque</div><div class="spotlight__title">${esc(featured.title)}</div>
        <div class="spotlight__meta">${esc(featured.genre || '')}${featured.year ? ` · ${featured.year}` : ''}</div></div>
      </div>
    </a>` : ''}
  <section class="section">
    ${sectionHead(query || genre ? 'Resultados' : 'Catálogo completo', '')}
    ${films.length
      ? `<div class="grid-4" id="film-results">${films.map((f) => poster(f, { title: true })).join('')}</div>
         <div id="film-more" style="margin-top:16px">${films.length >= FILM_PAGE ? '<button class="btn btn--ghost btn--block" data-act="more-films">Carregar mais jogos</button>' : ''}</div>`
      : emptyState('Nada encontrado', 'Tente outro título, estúdio ou gênero.')}
  </section>`;
}

export async function moreFilms(button) {
  button.disabled = true;
  button.textContent = 'Carregando…';
  try {
    const path = `/films?q=${encodeURIComponent(filmTerm)}&genre=${encodeURIComponent(filmGenreFilter)}`
      + `&limit=${FILM_PAGE}&offset=${filmOffset}`;
    const next = await get(path, 0);
    filmOffset += next.length;
    $('#film-results')?.insertAdjacentHTML('beforeend', next.map((f) => poster(f, { title: true })).join(''));
    if (next.length < FILM_PAGE) button.remove();
    else {
      button.disabled = false;
      button.textContent = 'Carregar mais jogos';
    }
  } catch (error) {
    toast(error.message);
    button.disabled = false;
    button.textContent = 'Carregar mais jogos';
  }
}

export function bindExplore() {
  const form = $('#explore-form');
  if (!form) return;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = new FormData(form).get('q')?.toString().trim();
    location.assign(value ? `/explorar?q=${encodeURIComponent(value)}` : '/explorar');
  });
}

/* -------------------------------------------------------------------------- */
/* Jogo                                                                       */
/* -------------------------------------------------------------------------- */

export async function game(id) {
  const [film, reviews] = await Promise.all([get(`/films/${id}`, 30000), get(`/reviews?film_id=${id}`, 15000)]);
  const entry = film.entry || {};
  const total = film.community?.n || 0;
  const avg = film.community?.avg || 0;
  const distribution = film.distribution || [];
  const maxCount = Math.max(1, ...distribution.map((d) => d.count));
  const platforms = (film.platforms || '').split(' · ').filter(Boolean);
  const studio = film.director || '';

  return `
  <div class="game-hero" style="background-image:url('${media(film.backdrop || film.poster)}')">
    <div class="game-hero__shade"></div>
    <button class="game-hero__back" data-act="back" aria-label="Voltar">${icon('back')}</button>
  </div>

  <div class="game-head">
    <div class="game-head__poster"><img data-fade src="${media(film.poster)}" alt="Capa de ${esc(film.title)}"></div>
    <div class="game-head__info">
      <h1 class="game-head__title">${esc(film.title)} <span>${film.year || ''}</span></h1>
      ${studio ? `<div class="game-head__studio">${esc(studio)}</div>` : ''}
      <div class="rail" style="gap:6px;margin:9px 0 0;padding:0;overflow:visible;flex-wrap:wrap">
        ${film.genre ? `<span class="chip">${esc(film.genre)}</span>` : ''}
        ${platforms.slice(0, 2).map((p) => `<span class="chip">${esc(p)}</span>`).join('')}
      </div>
    </div>
  </div>

  <p class="game-synopsis is-clamped" id="synopsis">${esc(film.synopsis || 'Sem descrição cadastrada.')}</p>
  <button class="link-more" data-act="expand-synopsis">Ler mais</button>

  <div class="game-actions">
    <div class="game-actions__row">
      <button class="btn ${entry.watchlist ? 'btn--ghost' : 'btn--pink'}" data-act="watchlist" data-id="${film.id}">
        ${entry.watchlist ? `${icon('check')} Na lista` : `${icon('bookmark')} Quero jogar`}
      </button>
      <button class="btn btn--ghost" data-act="watched" data-id="${film.id}" ${entry.watched ? 'style="color:var(--pink);border-color:rgba(243,169,174,.45)"' : ''}>
        ${entry.watched ? `${icon('check')} Jogado` : `${icon('gamepad')} Já joguei`}
      </button>
    </div>
    <div class="game-actions__row">
      <button class="btn btn--ghost" data-act="add-to-list" data-id="${film.id}">${icon('plus')} Lista</button>
      <a class="btn btn--ghost" href="/review/${film.id}">${icon('edit')} Escrever review</a>
      <button class="btn btn--ghost" data-act="share" aria-label="Compartilhar">${icon('share')}</button>
    </div>
  </div>

  <section class="ratings">
    ${total
      ? `<div class="ratings__head">
          <div>
            <div class="eyebrow">Notas da comunidade</div>
            <div class="ratings__score">${esc(avg)}<span style="font-size:13px;color:var(--muted)">/5</span></div>
            <div class="ratings__count">${plural(total, 'avaliação', 'avaliações')}</div>
            ${stars(avg, 'stars--lg')}
          </div>
          <div class="ratings__bars">
            ${[5, 4, 3, 2, 1].map((n) => {
              const count = (distribution.find((d) => d.rating === n) || {}).count || 0;
              return `<div class="ratings__bar"><span class="ratings__track"><b style="height:${Math.max(4, (count / maxCount) * 100)}%"></b></span><i>${n}</i></div>`;
            }).join('')}
          </div>
        </div>`
      : `<div class="ratings__empty">
          <div><div class="eyebrow">Notas da comunidade</div><p style="font-size:12.5px;color:var(--ink-2);margin-top:6px">Nenhuma nota ainda. Seja o primeiro a avaliar.</p></div>
          <a class="btn btn--pink btn--sm" href="/review/${film.id}">Avaliar</a>
        </div>`}
  </section>

  <section class="section">
    ${sectionHead('Quem já jogou', '')}
    ${film.watched_by?.length
      ? `<div class="cast">${film.watched_by.map((u) => `<a class="cast__person" href="/perfil/${u.id}">${avatar({ id: u.id, username: u.username, has_avatar: u.has_avatar }, 'avatar--lg')}<div class="cast__name">${esc(u.username)}</div></a>`).join('')}</div>`
      : `<p class="muted" style="font-size:11.5px">Ninguém registrou este jogo ainda. Seja o primeiro.</p>`}
  </section>

  <section class="section">
    ${sectionHead('Reviews', reviews.length ? `/comunidade` : '', 'Ver todas')}
    ${reviews.length ? reviews.slice(0, 3).map(reviewCard).join('') : emptyState('Sem reviews', 'Conte o que esse jogo significou para você.', `<a class="btn btn--pink btn--sm" href="/review/${film.id}">Escrever review</a>`)}
  </section>

  ${film.related?.length ? `<section class="section">${sectionHead('Parecidos com este', '/explorar')}${rail(film.related.map((f) => poster(f)))}</section>` : ''}
  ${film.lists?.length ? `<section class="section">${sectionHead('Aparece nestas listas', '/listas')}<div class="rail">${film.lists.map((l) => `<a class="chip" href="/lista/${l.id}">${icon('list')} ${esc(l.title)}</a>`).join('')}</div></section>` : ''}`;
}

/* -------------------------------------------------------------------------- */
/* Perfil                                                                     */
/* -------------------------------------------------------------------------- */

export async function profile(id) {
  const u = await get(`/users/${id}`, 20000);
  const isMe = state.user?.id === u.id;
  const name = esc(u.username);
  const stats = u.stats || {};
  const favorites = u.favorites || [];
  const recent = u.recent || [];
  const reviews = u.reviews || [];
  const banner = u.has_banner
    ? `/api/users/${u.id}/banner?v=${state.avatarVersion}`
    : '/static/brand/banner-default.png';

  return `
  <div class="profile-banner" style="background-image:url('${banner}')">
    <button class="profile-banner__back" data-act="back" aria-label="Voltar">${icon('back')}</button>
    ${isMe
      ? `<div class="profile-banner__tools">
           <button class="icon-btn" data-act="edit-profile" aria-label="Editar perfil">${icon('edit')}</button>
           <button class="icon-btn" data-act="share" aria-label="Compartilhar">${icon('share')}</button>
         </div>`
      : `<button class="profile-banner__back profile-banner__share" data-act="share" aria-label="Compartilhar">${icon('share')}</button>`}
  </div>

  <div class="profile-id">
    <div class="avatar-frame">${avatar({ id: u.id, username: u.username, has_avatar: u.has_avatar }, 'avatar--xl')}</div>
    <h1>${name} <span class="profile-badge" title="Membro Savepoint">✦</span></h1>
    <div class="profile-links">
      <button data-act="connections" data-id="${u.id}" data-type="followers">${u.followers} <span>Followers</span></button>
      <button data-act="connections" data-id="${u.id}" data-type="following">${u.following} <span>Followings</span></button>
    </div>
    ${u.bio ? `<p class="profile-bio">${esc(u.bio)}${u.location ? ` · ${esc(u.location)}` : ''}</p>` : ''}
  </div>

  <div class="profile-stats">
    <div class="stat"><div class="stat__num">${stats.watched || 0}</div><div class="stat__label">Total Films</div></div>
    <div class="stat"><div class="stat__num">${stats.this_year || 0}</div><div class="stat__label">Film This Year</div></div>
    <div class="stat"><div class="stat__num">${stats.lists || 0}</div><div class="stat__label">Lists</div></div>
    <div class="stat"><div class="stat__num">${stats.reviews || 0}</div><div class="stat__label">Review</div></div>
  </div>

  <section class="section profile-panel">
    <div class="section__head section__head--center"><h2 class="section__title">${name}'s Favorite Films</h2></div>
    ${favorites.length
      ? `<div class="grid-4">${favorites.map((f) => poster(f)).join('')}</div>`
      : `<div class="favorite-slots">${[1, 2, 3, 4].map(() => '<span class="favorite-slot"></span>').join('')}<p>Escolha até quatro favoritos na página de cada jogo.</p></div>`}
  </section>

  <section class="section">
    <div class="section__head"><h2 class="section__title">${name}'s Recent Watched</h2>${isMe ? '<a class="section__link" href="/diario">See All</a>' : ''}</div>
    ${recent.length
      ? rail(recent.map((f) => poster(f, { stars: true })))
      : `<p class="muted" style="font-size:11px">Nenhum jogo registrado ainda.</p>`}
  </section>

  <section class="section">
    <div class="section__head"><h2 class="section__title">${name}'s Recent Reviewed</h2>${isMe ? '<a class="section__link" href="/comunidade">See All</a>' : ''}</div>
    ${reviews.length
      ? reviews.map(reviewCard).join('')
      : `<p class="muted" style="font-size:11px">Nenhuma review publicada ainda.</p>`}
  </section>`;
}

/* -------------------------------------------------------------------------- */
/* Composer de review                                                         */
/* -------------------------------------------------------------------------- */

export async function review(id) {
  const film = await get(`/films/${id}`, 30000);
  const today = new Date().toLocaleDateString('sv-SE');
  const entry = film.entry || {};
  return `
  <div class="composer">
    <div class="composer__head">
      <button class="icon-btn" data-act="back" aria-label="Voltar">${icon('back')}</button>
      <h1 class="composer__title">Escrever review</h1>
    </div>

    <div class="composer__game">
      <img data-fade src="${media(film.poster)}" alt="">
      <div>
        <h2>${esc(film.title)}</h2>
        <p>${film.year || ''}${film.director ? ` · ${esc(film.director)}` : ''}</p>
      </div>
    </div>

    <form id="review-form">
      <label class="composer__label" for="watched-date">Quando você jogou?</label>
      <div class="input-group" style="max-width:200px">
        ${icon('calendar')}
        <input class="input" id="watched-date" name="watched_date" type="date" value="${entry.watched_date || today}" max="${today}" required>
      </div>

      <div class="composer__label">Sua nota</div>
      <div class="composer__stars" id="rating-stars" role="radiogroup" aria-label="Nota de 1 a 5">
        ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="composer__star ${entry.rating >= n ? 'is-on' : ''}" data-star="${n}" role="radio" aria-checked="${entry.rating === n}" aria-label="${n} estrela${n > 1 ? 's' : ''}">${icon('star')}</button>`).join('')}
      </div>
      <input type="hidden" name="rating" id="rating-value" value="${entry.rating || ''}">

      <label class="composer__label" for="review-text">Sua review</label>
      <textarea class="textarea" id="review-text" name="review" maxlength="5000" placeholder="O que você sentiu jogando? O que funcionou, o que não funcionou...">${esc(entry.review || '')}</textarea>

      <label class="chip" style="margin-top:12px;gap:8px;cursor:pointer">
        <input type="checkbox" name="public" checked style="accent-color:var(--pink)"> Publicar no meu perfil
      </label>
      <label class="chip" style="margin-top:8px;gap:8px;cursor:pointer">
        <input type="checkbox" name="rewatch" ${entry.rewatch ? 'checked' : ''} style="accent-color:var(--pink)"> Rejoguei
      </label>

      <p class="form-error" id="review-error" hidden></p>
      <button class="btn btn--pink btn--block" type="submit" style="margin-top:22px">Publicar</button>
    </form>
  </div>`;
}

export function bindReview(filmId) {
  const form = $('#review-form');
  if (!form) return;
  const value = $('#rating-value');
  $$('.composer__star').forEach((button) => {
    button.addEventListener('click', () => {
      const n = Number(button.dataset.star);
      const current = Number(value.value) || 0;
      const next = current === n ? '' : String(n);
      value.value = next;
      $$('.composer__star').forEach((star) => {
        star.classList.toggle('is-on', Number(star.dataset.star) <= (Number(next) || 0));
        star.setAttribute('aria-checked', String(star.dataset.star === next));
      });
    });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    const error = $('#review-error');
    const data = Object.fromEntries(new FormData(form));
    error.hidden = true;
    button.disabled = true;
    button.textContent = 'Publicando…';
    try {
      await send('/diary', 'POST', {
        film_id: filmId,
        watched_date: data.watched_date,
        rating: data.rating ? Number(data.rating) : null,
        review: data.review || '',
        rewatch: Boolean(data.rewatch),
        public: Boolean(data.public),
      });
      toast('Review publicada.');
      location.assign(`/jogo/${filmId}`);
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      button.disabled = false;
      button.textContent = 'Publicar';
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Listas                                                                     */
/* -------------------------------------------------------------------------- */

export async function lists() {
  const items = await get('/lists', 20000);
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 style="font-size:22px;font-weight:700">Listas</h1>
    <button class="btn btn--pink btn--sm" data-act="new-list" style="margin-left:auto">${icon('plus')} Criar</button>
  </div>
  ${items.length
    ? `<div class="grid-2">${items.map(listCard).join('')}</div>`
    : emptyState('Nenhuma lista ainda', 'Uma lista é a melhor forma de recomendar jogos.', '<button class="btn btn--pink btn--sm" data-act="new-list">Criar minha primeira lista</button>')}`;
}

export async function listDetail(id) {
  const list = await get(`/lists/${id}`, 15000);
  const mine = state.user?.id === list.user_id;
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <button class="icon-btn" data-act="back" aria-label="Voltar">${icon('back')}</button>
    <h1 class="composer__title">Lista</h1>
  </div>
  <h1 style="font-size:22px;font-weight:700;line-height:1.2">${esc(list.title)}</h1>
  <p class="muted" style="font-size:12px;margin-top:6px">${esc(list.description || '')}</p>
  <div class="muted" style="font-size:11px;margin-top:8px">por ${esc(list.username)} · ${plural(list.films.length, 'jogo', 'jogos')} · ♡ ${list.likes}</div>

  <div class="profile-actions" style="margin-top:14px">
    <button class="btn ${list.liked ? 'btn--ghost' : 'btn--pink'} btn--sm" data-act="like-list" data-id="${list.id}">${list.liked ? '♥ Curtida' : '♡ Curtir'}</button>
    ${mine ? `<button class="btn btn--ghost btn--sm" data-act="add-film-list" data-id="${list.id}">${icon('plus')} Jogo</button>
              <button class="btn btn--ghost btn--sm" data-act="delete-list" data-id="${list.id}">${icon('trash')}</button>` : ''}
  </div>

  <section class="section">
    ${list.films.length
      ? `<div class="grid-4">${list.films.map((f) => `<div>${poster(f, { title: true })}${mine ? `<button class="link-more" data-act="remove-from-list" data-list="${list.id}" data-id="${f.id}" style="color:var(--muted);font-size:10px">Remover</button>` : ''}</div>`).join('')}</div>`
      : emptyState('Lista vazia', 'Adicione jogos para montar a coleção.', mine ? `<button class="btn btn--pink btn--sm" data-act="add-film-list" data-id="${list.id}">Adicionar jogo</button>` : '')}
  </section>`;
}

export function newListSheet() {
  if (!state.user) { location.assign('/login'); return; }
  sheet(`<div class="sheet__head"><h2 class="sheet__title">Nova lista</h2><button class="icon-btn" data-sheet-close aria-label="Fechar">${icon('close')}</button></div>
    <form id="new-list-form">
      <label class="field"><span class="field__label">Nome</span><input class="input" name="title" maxlength="100" required placeholder="Ex.: Para maratonar no fim de semana"></label>
      <label class="field"><span class="field__label">Descrição</span><textarea class="textarea" name="description" maxlength="1000" style="min-height:90px" placeholder="Qual é a ideia da lista?"></textarea></label>
      <label class="chip" style="cursor:pointer"><input type="checkbox" name="public" checked style="accent-color:var(--pink)"> Lista pública</label>
      <button class="btn btn--pink btn--block" type="submit" style="margin-top:16px">Criar lista</button>
    </form>`, {
    onMount: (panel, close) => {
      panel.querySelector('#new-list-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.target));
        try {
          const { id } = await send('/lists', 'POST', { ...data, public: Boolean(data.public) });
          close();
          location.assign(`/lista/${id}`);
        } catch (err) {
          toast(err.message);
        }
      });
    },
  });
}

export async function addToListsSheet(filmId) {
  const items = await get('/lists', 10000);
  const mine = items.filter((l) => l.user_id === state.user?.id);
  if (!mine.length) { newListSheet(); return; }
  sheet(`<div class="sheet__head"><h2 class="sheet__title">Adicionar à lista</h2><button class="icon-btn" data-sheet-close aria-label="Fechar">${icon('close')}</button></div>
    <div>${mine.map((l) => `<button class="listrow" style="width:100%;text-align:left;background:none;border:0;border-bottom:1px solid rgba(255,255,255,.05);color:inherit;cursor:pointer" data-list="${l.id}">
      <div class="listrow__covers">${(l.covers || []).slice(0, 3).map((c) => `<img src="${media(c.poster)}" alt="">`).join('')}</div>
      <div><div class="listrow__title">${esc(l.title)}</div><div class="listrow__meta">${plural(l.count, 'jogo', 'jogos')}</div></div>
    </button>`).join('')}</div>`, {
    onMount: (panel, close) => {
      panel.querySelectorAll('[data-list]').forEach((button) => {
        button.addEventListener('click', async () => {
          try {
            await send(`/lists/${button.dataset.list}`, 'POST', { film_id: filmId });
            toast('Jogo adicionado à lista.');
            close();
          } catch (err) { toast(err.message); }
        });
      });
    },
  });
}

export async function addFilmToListSheet(listId) {
  sheet(`<div class="sheet__head"><h2 class="sheet__title">Adicionar jogo</h2><button class="icon-btn" data-sheet-close aria-label="Fechar">${icon('close')}</button></div>
    <div class="input-group">${icon('search')}<input class="input" id="film-query" placeholder="Buscar no catálogo" autocomplete="off"></div>
    <div id="film-results" style="margin-top:12px"></div>`, {
    onMount: (panel, close) => {
      const input = panel.querySelector('#film-query');
      const results = panel.querySelector('#film-results');
      let timer;
      input.addEventListener('input', () => {
        clearTimeout(timer);
        const query = input.value.trim();
        if (!query) { results.innerHTML = '<p class="muted" style="font-size:11.5px">Digite para buscar.</p>'; return; }
        timer = setTimeout(async () => {
          try {
            const found = await get(`/films?q=${encodeURIComponent(query)}`, 5000);
            results.innerHTML = found.length
              ? found.map((f) => `<button class="listrow" style="width:100%;text-align:left;background:none;border:0;color:inherit;cursor:pointer" data-film="${f.id}">
                  <img src="${media(f.poster)}" alt="" style="width:34px;height:50px;border-radius:5px;object-fit:cover">
                  <div><div class="listrow__title">${esc(f.title)}</div><div class="listrow__meta">${f.year || ''}</div></div>
                  <span style="margin-left:auto">${icon('plus')}</span>
                </button>`).join('')
              : '<p class="muted" style="font-size:11.5px">Nenhum jogo encontrado.</p>';
            results.querySelectorAll('[data-film]').forEach((button) => {
              button.addEventListener('click', async () => {
                try {
                  await send(`/lists/${listId}`, 'POST', { film_id: Number(button.dataset.film) });
                  toast('Jogo adicionado.');
                  close();
                  location.reload();
                } catch (err) { toast(err.message); }
              });
            });
          } catch (err) { toast(err.message); }
        }, 260);
      });
    },
  });
}

/* -------------------------------------------------------------------------- */
/* Diário e quero jogar                                                       */
/* -------------------------------------------------------------------------- */

export async function diary() {
  if (!state.user) { location.assign('/login'); return ''; }
  const items = await get('/diary', 10000);
  const groups = new Map();
  items.forEach((entry) => {
    const key = (entry.watched_date || '').slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  });

  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 style="font-size:22px;font-weight:700">Meu diário</h1>
    <span class="muted" style="margin-left:auto;font-size:11.5px">${plural(items.length, 'registro', 'registros')}</span>
  </div>
  ${items.length
    ? [...groups.entries()].map(([month, entries]) => `
      <section class="section" style="margin-top:20px">
        <div class="eyebrow" style="margin-bottom:10px">${month ? new Date(`${month}-02`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) : 'Sem data'}</div>
        ${entries.map((entry) => `<div class="listrow">
          <a href="/jogo/${entry.film_id}" style="display:flex;gap:12px;align-items:flex-start;flex:1;min-width:0">
            <img data-fade src="${media(entry.poster)}" alt="" style="width:46px;height:66px;border-radius:7px;object-fit:cover;flex:0 0 auto">
            <div style="min-width:0">
              <div class="listrow__title">${esc(entry.title)}</div>
              <div class="listrow__meta">${esc(entry.watched_date || '')}${entry.rewatch ? ' · rejogado' : ''}${entry.public ? '' : ' · privado'}</div>
              ${entry.rating ? stars(entry.rating) : ''}
              ${entry.review ? `<p class="reviewcard__text" style="margin-top:5px">${esc(entry.review)}</p>` : ''}
            </div>
          </a>
          <button class="icon-btn" data-act="delete-diary" data-id="${entry.id}" aria-label="Excluir registro" style="margin-left:auto;flex:0 0 auto">${icon('trash')}</button>
        </div>`).join('')}
      </section>`).join('')
    : emptyState('Diário vazio', 'Cada jogo que você registra aparece aqui, em ordem.', `<a class="btn btn--pink btn--sm" href="/explorar">Escolher um jogo</a>`)}`;
}

export async function watchlist() {
  if (!state.user) { location.assign('/login'); return ''; }
  const entries = await get('/entries', 10000);
  const items = entries.filter((e) => e.watchlist);
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 style="font-size:22px;font-weight:700">Quero jogar</h1>
    <span class="muted" style="margin-left:auto;font-size:11.5px">${plural(items.length, 'jogo', 'jogos')}</span>
  </div>
  ${items.length
    ? `<div class="grid-4" style="margin-top:8px">${items.map((e) => poster({ ...e, id: e.film_id }, { title: true })).join('')}</div>`
    : emptyState('Sua fila está vazia', 'Toque em “Quero jogar” na página de um jogo para salvar aqui.', `<a class="btn btn--pink btn--sm" href="/explorar">Explorar catálogo</a>`)}`;
}

/* -------------------------------------------------------------------------- */
/* Comunidade e notificações                                                  */
/* -------------------------------------------------------------------------- */

const PAGE = 30;
let reviewOffset = 0;

export async function community() {
  const reviews = await get(`/reviews?limit=${PAGE}`, 15000);
  reviewOffset = reviews.length;
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 style="font-size:22px;font-weight:700">Comunidade</h1>
    ${state.user ? `<a class="btn btn--ghost btn--sm" href="/notificacoes" style="margin-left:auto">${icon('bell')}</a>` : ''}
  </div>
  ${reviews.length
    ? `<div id="review-feed">${reviews.map(reviewCard).join('')}</div>
       <div id="review-more" style="margin-top:14px">${reviews.length >= PAGE ? '<button class="btn btn--ghost btn--block" data-act="more-reviews">Carregar mais</button>' : ''}</div>`
    : emptyState('Nada por aqui ainda', 'As reviews da comunidade aparecem neste espaço.', `<a class="btn btn--pink btn--sm" href="/explorar">Ver jogos</a>`)}`;
}

export async function moreReviews(button) {
  button.disabled = true;
  button.textContent = 'Carregando…';
  try {
    const next = await get(`/reviews?limit=${PAGE}&offset=${reviewOffset}`, 0);
    reviewOffset += next.length;
    $('#review-feed')?.insertAdjacentHTML('beforeend', next.map(reviewCard).join(''));
    if (next.length < PAGE) button.remove();
    else {
      button.disabled = false;
      button.textContent = 'Carregar mais';
    }
  } catch (error) {
    toast(error.message);
    button.disabled = false;
    button.textContent = 'Carregar mais';
  }
}

export async function notifications() {
  if (!state.user) { location.assign('/login'); return ''; }
  const items = await get('/notifications', 5000);
  const line = (n) => {
    const who = `<b>${esc(n.username)}</b>`;
    if (n.type === 'follow') return `${who} começou a seguir você.`;
    if (n.type === 'like') return `${who} curtiu sua review de <b>${esc(n.film_title)}</b>.`;
    if (n.type === 'comment') return `${who} comentou sua review de <b>${esc(n.film_title)}</b>.`;
    return `${who} registrou <b>${esc(n.film_title)}</b>.`;
  };
  const href = (n) => (n.type === 'follow' ? `/perfil/${n.user_id}` : `/jogo/${n.film_id}`);
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 style="font-size:22px;font-weight:700">Notificações</h1>
  </div>
  ${items.length
    ? items.map((n) => `<a class="notif" href="${href(n)}">
        ${avatar({ id: n.user_id, username: n.username, has_avatar: n.has_avatar }, 'avatar--sm')}
        <div class="notif__body">${line(n)}<div class="notif__time">${when(n.at)}</div></div>
      </a>`).join('')
    : emptyState('Tudo em dia', 'Curtidas, comentários e novos seguidores aparecem aqui.')}`;
}

/* -------------------------------------------------------------------------- */
/* Ajustes                                                                    */
/* -------------------------------------------------------------------------- */

export async function settings() {
  if (!state.user) { location.assign('/login'); return ''; }
  const u = state.user;
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 style="font-size:22px;font-weight:700">Ajustes</h1>
  </div>
  <div style="display:flex;align-items:center;gap:14px;margin-bottom:22px">
    ${avatar({ ...u, id: u.id }, 'avatar--lg')}
    <div><div style="font-weight:700">${esc(u.username)}</div><div class="muted" style="font-size:11.5px">${esc(u.email || '')}</div></div>
  </div>
  <form id="settings-form">
    <div class="field">
      <span class="field__label">Foto de perfil</span>
      <label class="file-pick">
        <input class="sr-only" type="file" name="avatar" accept="image/png,image/jpeg,image/webp" id="avatar-input">
        <span class="btn btn--ghost btn--sm">${icon('plus')} Escolher imagem</span>
        <span class="file-pick__name" id="avatar-name">Nenhum arquivo</span>
      </label>
    </div>
    <div class="field">
      <span class="field__label">Banner do perfil</span>
      <label class="file-pick">
        <input class="sr-only" type="file" name="banner" accept="image/png,image/jpeg,image/webp" id="banner-input">
        <span class="btn btn--ghost btn--sm">${icon('plus')} Escolher banner</span>
        <span class="file-pick__name" id="banner-name">Nenhum arquivo</span>
      </label>
      <span class="muted" style="font-size:10.5px">Imagem ampla, até 2 MB. Aparece no topo do perfil.</span>
    </div>
    <div class="profile-actions" style="margin:0 0 16px">
      ${state.user.has_avatar ? '<button type="button" class="btn btn--ghost btn--sm" data-act="remove-avatar">Remover foto</button>' : ''}
      ${state.user.has_banner ? '<button type="button" class="btn btn--ghost btn--sm" data-act="remove-banner">Remover banner</button>' : ''}
    </div>
    <label class="field"><span class="field__label">Biografia</span>
      <textarea class="textarea" name="bio" maxlength="500" style="min-height:90px" placeholder="Conte o que você costuma jogar">${esc(u.bio || '')}</textarea>
    </label>
    <label class="field"><span class="field__label">Cidade</span>
      <input class="input" name="location" maxlength="100" value="${esc(u.location || '')}" placeholder="Onde você joga">
    </label>
    <p class="form-error" id="settings-error" hidden></p>
    <button class="btn btn--pink btn--block" type="submit">Salvar alterações</button>
  </form>
  <button class="btn btn--ghost btn--block" data-act="logout" style="margin-top:12px">${icon('logout')} Sair da conta</button>`;
}

export function bindSettings() {
  const form = $('#settings-form');
  if (!form) return;
  const input = $('#avatar-input');
  input?.addEventListener('change', () => {
    const file = input.files?.[0];
    $('#avatar-name').textContent = file ? file.name : 'Nenhum arquivo';
  });
  const bannerInput = $('#banner-input');
  bannerInput?.addEventListener('change', () => {
    const file = bannerInput.files?.[0];
    $('#banner-name').textContent = file ? file.name : 'Nenhum arquivo';
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    button.textContent = 'Salvando…';
    try {
      for (const [field, endpoint] of [['avatar', '/profile/avatar'], ['banner', '/profile/banner']]) {
        const file = data.get(field);
        if (!file || !file.size) continue;
        if (file.size > 2 * 1024 * 1024) throw new Error('A imagem deve ter até 2 MB.');
        const image = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        await send(endpoint, 'POST', { image });
      }
      await send('/profile', 'POST', { bio: data.get('bio'), location: data.get('location') });
      const { user } = await get('/session', 0);
      state.user = user;
      toast('Perfil atualizado.');
      location.assign(`/perfil/${user.id}`);
    } catch (err) {
      const box = $('#settings-error');
      box.textContent = err.message;
      box.hidden = false;
      button.disabled = false;
      button.textContent = 'Salvar alterações';
    }
  });
}


export async function connectionsSheet(id, type) {
  const people = await get(`/users/${id}/connections?type=${type}`, 5000);
  const title = type === 'following' ? 'Seguindo' : 'Seguidores';
  sheet(`<div class="sheet__head"><h2 class="sheet__title">${title}</h2><button class="icon-btn" data-sheet-close aria-label="Fechar">${icon('close')}</button></div>
    ${people.length
      ? people.map((person) => `<a class="listrow" href="/perfil/${person.id}" data-sheet-close>
          ${avatar({ id: person.id, username: person.username, has_avatar: person.has_avatar }, 'avatar--sm')}
          <div><div class="listrow__title">${esc(person.username)}</div></div>
        </a>`).join('')
      : '<p class="muted" style="font-size:12px">Ninguém por aqui ainda.</p>'}`, {
    onMount: (panel, close) => {
      panel.querySelectorAll('a[data-sheet-close]').forEach((link) => {
        link.addEventListener('click', (event) => {
          event.preventDefault();
          const href = link.getAttribute('href');
          close();
          location.assign(href);
        });
      });
    },
  });
}
