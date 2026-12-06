/* Telas. Cada função devolve HTML; o roteador cuida da montagem. */

import {
  $, $$, esc, icon, media, state, avatar, get, send, toast, sheet, closeSheet,
  poster, reviewCard, stars, when, plural, hydrateImages, filmById,
} from './core.js';
import { t, count, getLang, setLang, monthYear, monthShort, LANGS, normalizeLang } from './i18n.js';

const sectionHead = (title, link, label = null) =>
  `<div class="section__head"><h2 class="section__title">${title}</h2>${link ? `<a class="section__link" href="${link}">${label || t('common.seeAll')}</a>` : ''}</div>`;

const rail = (items) => `<div class="rail">${items.join('')}</div>`;

const emptyState = (title, text, action = '') =>
  `<div class="empty"><div class="empty__icon">${icon('gamepad')}</div><h3>${title}</h3><p>${text}</p>${action}</div>`;

const listCard = (list) => `<a class="listcard" href="/lista/${list.id}">
  <div class="listcard__covers">${(list.covers || []).slice(0, 3).map((c) => `<img data-fade loading="lazy" src="${media(c.poster)}" alt="">`).join('') || '<span></span><span></span><span></span>'}</div>
  <div class="listcard__title">${esc(list.title)}</div>
  <div class="listcard__meta">${count(list.count, 'common.games')} · ${esc(list.username === 'savepoint.editorial' ? t('lists.editorial') : list.username)}</div>
</a>`;

/* Seguir aparece no perfil, nas listas de conexões e nas sugestões. O estado
   vem sempre do servidor (`is_following`); o botão só reflete e avisa. */
const followButton = (person, extra = '') => {
  if (!person || state.user?.id === person.id) return '';
  const following = Boolean(person.is_following);
  const label = following
    ? t('profile.following')
    : (person.follows_you ? t('profile.followBack') : t('profile.follow'));
  return `<button class="btn ${following ? 'btn--ghost' : 'btn--pink'} btn--sm ${extra}"
    data-act="follow" data-id="${person.id}" data-following="${following ? 1 : 0}">${label}</button>`;
};

/* Linha de pessoa com botão de seguir: usada na aba de conexões e nas
   sugestões. O link e o botão são irmãos, nunca aninhados. */
const personRow = (person, meta = '', linkAttr = '') => `<div class="listrow personrow">
  <a class="personrow__link" href="/perfil/${person.id}" ${linkAttr}>
    ${avatar({ id: person.id, username: person.username, has_avatar: person.has_avatar }, 'avatar--sm')}
    <span class="personrow__text">
      <span class="listrow__title">${esc(person.username)}${person.is_pro ? `<span class="plan-pill plan-pill--pro">${t('profile.pro')}</span>` : ''}</span>
      ${meta ? `<span class="listrow__meta">${meta}</span>` : ''}
    </span>
  </a>
  ${followButton(person)}
</div>`;

/* "3 seguidores · 12 jogos" — o que dá motivo para clicar no perfil. */
const personMeta = (person) => [
  count(person.followers || 0, 'people.follower'),
  person.games ? count(person.games, 'common.games') : '',
].filter(Boolean).join(' · ');

/* Jornada: um rótulo por estado, na ordem em que a pessoa costuma viver. */
const STATUS_ORDER = ['playing', 'completed', 'mastered', 'on_hold', 'dropped', 'backlog'];
const statusLabel = (status) => (status ? t(`status.${status}`) : t('status.none'));

/* Nota Metacritic: faixas oficiais (75+ verde, 50–74 amarelo, abaixo disso
 * vermelho). O app é escuro e rosa, então as cores entram dessaturadas. */
const metaClass = (score) => (score >= 75 ? 'mc--good' : score >= 50 ? 'mc--mixed' : 'mc--bad');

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

  // Anúncio: no máximo um por sessão, e some para quem assina.
  let ad = null;
  try {
    if (!sessionStorage.getItem('savepoint.adSeen')) {
      const payload = await get('/ad', 0);
      ad = payload?.ad || null;
      if (ad) sessionStorage.setItem('savepoint.adSeen', '1');
    }
  } catch { /* anúncio é opcional */ }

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
  let mine = [];
  if (state.user) {
    try {
      const friends = await get('/feed', 30000);
      if (friends.length) feed = friends;
    } catch {
      /* feed é opcional */
    }
    try {
      mine = (await get('/library', 30000)).groups || [];
    } catch {
      /* biblioteca é opcional na home */
    }
  }

  const topLists = [...lists].sort((a, b) => b.likes - a.likes || b.count - a.count).slice(0, 6);
  const name = state.user ? esc(state.user.username) : t('home.player');

  return `
  <div class="home-top">
    <button class="icon-btn" data-act="open-drawer" aria-label="${t('nav.openMenu')}">${icon('menu')}</button>
    <a class="brand" href="/"><img class="brand__mark" src="/static/brand/mark-white.png" alt="" width="26" height="27"><span class="brand__word">savepoint<span class="brand__dot">.</span></span></a>
    ${state.user
      ? `<a href="/perfil/${state.user.id}" aria-label="${t('nav.myProfile')}">${avatar({ ...state.user, id: state.user.id })}</a>`
      : `<a class="btn btn--pink btn--sm" href="/login">${t('nav.signIn')}</a>`}
  </div>

  <div class="greeting" style="margin-top:10px">
    <h1>${t('home.greeting', { name })}</h1>
    <p>${t('home.subtitle')}</p>
  </div>

  ${continuePlaying(mine)}

  <section class="section">
    ${sectionHead(t('home.popular'), '/explorar')}
    ${rail(popular.slice(0, 12).map((f) => poster(f)))}
  </section>

  ${(shelves || []).map((shelf) => `
  <section class="section" data-shelf="${esc(shelf.slug)}">
    ${sectionHead(esc(t(`shelf.${shelf.slug}`) === `shelf.${shelf.slug}` ? shelf.title : t(`shelf.${shelf.slug}`)), shelf.link ? encodeURI(shelf.link) : null)}
    ${rail(shelf.items.map((f) => poster(f)))}
  </section>`).join('')}

  ${ad ? `<aside class="adcard" id="adcard">
    <span class="adcard__label">${t('ad.label')}</span>
    <button class="adcard__close" data-act="close-ad" aria-label="${t('ad.close')}">${icon('close')}</button>
    <div class="adcard__body">
      <div>
        <div class="adcard__title">${t(ad.title)}</div>
        <p class="adcard__text">${t(ad.body)}</p>
      </div>
      <a class="btn btn--ghost btn--sm" href="${esc(ad.href)}">${t(ad.cta)}</a>
    </div>
  </aside>` : ''}

  <section class="section">
    ${sectionHead(t('home.popularLists'), '/listas')}
    ${topLists.length
      ? rail(topLists.map(listCard))
      : emptyState(t('home.noListsTitle'), t('home.noListsText'), `<button class="btn btn--pink btn--sm" data-act="new-list">${t('home.createList')}</button>`)}
  </section>

  <section class="section">
    ${sectionHead(t('home.communityReviews'), '/comunidade')}
    ${feed.length
      ? feed.slice(0, 4).map(reviewCard).join('')
      : emptyState(t('home.noReviewsTitle'), t('home.noReviewsText'), `<a class="btn btn--pink btn--sm" href="/explorar">${t('home.chooseGame')}</a>`)}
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

  // Com termo de busca a tela vira resultado agrupado; sem termo, catálogo.
  if (query) return searchScreen(query);

  const path = `/films?q=&genre=${encodeURIComponent(genre)}&limit=${FILM_PAGE}`;
  const [films, genreList] = await Promise.all([get(path, 15000), get('/genres', 60000)]);

  filmOffset = films.length;
  filmTerm = '';
  filmGenreFilter = genre;
  const featured = films[0];

  return `
  ${exploreHead(query)}
  ${genreChips(genreList, genre, '')}
  ${featured && !genre ? `<a class="spotlight" href="/jogo/${featured.id}">
      <img data-fade src="${media(featured.backdrop || featured.poster)}" alt="">
      <div class="spotlight__shade"></div>
      <div class="spotlight__body">
        <div><div class="eyebrow">${t('explore.featured')}</div><div class="spotlight__title">${esc(featured.title)}</div>
        <div class="spotlight__meta">${esc(featured.genre || '')}${featured.year ? ` · ${featured.year}` : ''}</div></div>
      </div>
    </a>` : ''}
  <section class="section">
    ${sectionHead(t('explore.catalog'), '')}
    ${films.length
      ? `<div class="grid-4" id="film-results">${films.map((f) => poster(f, { title: true })).join('')}</div>
         <div id="film-more" style="margin-top:16px">${films.length >= FILM_PAGE ? `<button class="btn btn--ghost btn--block" data-act="more-films">${t('common.loadMoreGames')}</button>` : ''}</div>`
      : emptyState(t('explore.nothingTitle'), t('explore.nothingText'))}
  </section>`;
}

const exploreHead = (query) => `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 class="greeting" style="font-size:22px">${t('explore.title')}</h1>
  </div>
  <form id="explore-form" role="search" style="margin-bottom:14px">
    <div class="input-group">
      ${icon('search')}
      <input class="input" name="q" value="${esc(query)}" placeholder="${t('explore.searchPlaceholder')}" autocomplete="off" aria-label="${t('explore.searchAria')}">
    </div>
  </form>`;

const genreChips = (genreList, active, query) => `
  <div class="rail" style="gap:7px;margin-bottom:18px">
    <a class="chip ${active ? '' : 'chip--pink'}" href="/explorar${query ? `?q=${encodeURIComponent(query)}` : ''}">${t('explore.all')}</a>
    ${genreList.map((g) => `<a class="chip ${active === g.genre ? 'chip--pink' : ''}" href="/explorar?g=${encodeURIComponent(g.genre)}${query ? `&q=${encodeURIComponent(query)}` : ''}">${esc(g.genre)} <span class="muted">${g.count}</span></a>`).join('')}
  </div>`;

/* Busca única: jogos, avaliações, listas e pessoas em blocos curtos. */
async function searchScreen(query) {
  const found = await get(`/search?q=${encodeURIComponent(query)}`, 5000);
  const films = found.films || [];
  const reviews = found.reviews || [];
  const lists = found.lists || [];
  const people = found.users || [];
  filmOffset = 0;
  filmTerm = query;
  filmGenreFilter = '';

  const vazio = !films.length && !reviews.length && !lists.length && !people.length;

  return `
  ${exploreHead(query)}
  ${vazio
    ? emptyState(t('search.emptyTitle'), t('search.emptyText', { term: esc(query) }))
    : `
  ${films.length ? `<section class="section">
    ${sectionHead(t('search.games'), '')}
    <div class="grid-4">${films.slice(0, 8).map((f) => poster(f, { title: true })).join('')}</div>
  </section>` : ''}

  ${reviews.length ? `<section class="section">
    ${sectionHead(t('search.reviews'), '')}
    ${reviews.slice(0, 3).map(reviewCard).join('')}
  </section>` : ''}

  ${lists.length ? `<section class="section">
    ${sectionHead(t('search.lists'), '')}
    ${lists.slice(0, 3).map((l) => `<a class="listrow" href="/lista/${l.id}">
      <div><div class="listrow__title">${esc(l.title)}</div>
      <div class="listrow__meta">${count(l.count, 'common.games')} · ${t('lists.by', { name: esc(l.username) })}</div></div>
    </a>`).join('')}
  </section>` : ''}

  ${people.length ? `<section class="section">
    ${sectionHead(t('search.people'), '')}
    ${people.slice(0, 3).map((p) => `<a class="listrow" href="/perfil/${p.id}">
      ${avatar({ id: p.id, username: p.username, has_avatar: p.has_avatar }, 'avatar--sm')}
      <div><div class="listrow__title">${esc(p.username)}</div>${p.bio ? `<div class="listrow__meta">${esc(p.bio)}</div>` : ''}</div>
    </a>`).join('')}
  </section>` : ''}`}`;
}

export async function moreFilms(button) {
  button.disabled = true;
  button.textContent = t('common.loading');
  try {
    const path = `/films?q=${encodeURIComponent(filmTerm)}&genre=${encodeURIComponent(filmGenreFilter)}`
      + `&limit=${FILM_PAGE}&offset=${filmOffset}`;
    const next = await get(path, 0);
    filmOffset += next.length;
    $('#film-results')?.insertAdjacentHTML('beforeend', next.map((f) => poster(f, { title: true })).join(''));
    if (next.length < FILM_PAGE) button.remove();
    else {
      button.disabled = false;
      button.textContent = t('common.loadMoreGames');
    }
  } catch (error) {
    toast(error.message);
    button.disabled = false;
    button.textContent = t('common.loadMoreGames');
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

/* Folha de status: seis estados com uma linha explicando cada um. Rótulo
   sozinho não basta — "Pausado" e "Abandonado" se confundem com facilidade. */
export async function statusSheet(id) {
  const film = await get(`/films/${id}`, 30000);
  const entry = film.entry || {};
  const option = (key) => `<button class="listrow statusopt ${entry.status === key ? 'is-active' : ''}"
      data-act="set-status" data-id="${id}" data-status="${key}">
      <span class="statusopt__dot statusopt__dot--${key}"></span>
      <span class="statusopt__text">
        <span class="listrow__title">${t(`status.${key}`)}</span>
        <span class="listrow__meta">${t(`status.${key}Hint`)}</span>
      </span>
      ${entry.status === key ? icon('check') : ''}
    </button>`;

  sheet(`<div class="sheet__head">
      <h2 class="sheet__title">${t('status.title')}</h2>
      <button class="icon-btn" data-sheet-close aria-label="${t('common.close')}">${icon('close')}</button>
    </div>
    <p class="muted" style="font-size:11px;margin:-6px 0 10px">${t('status.hint')}</p>
    ${STATUS_ORDER.map(option).join('')}
    ${entry.status ? `<button class="listrow statusopt" data-act="set-status" data-id="${id}" data-status="">
      <span class="statusopt__dot"></span>
      <span class="statusopt__text"><span class="listrow__title">${t('status.clear')}</span></span>
    </button>` : ''}`);
}

/* --------------------------------------------------------------------------
   Ficha técnica do jogo (aba "Detalhes")
   -------------------------------------------------------------------------- */

const longDate = (value) => {
  if (!value) return '';
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(getLang(), { day: '2-digit', month: 'short', year: 'numeric' });
};

const chipGroup = (label, items) => (items?.length
  ? `<div class="dgroup">
      <div class="dgroup__label">${label}</div>
      <div class="dgroup__chips">${items.map((item) => `<span class="chip">${esc(item)}</span>`).join('')}</div>
    </div>`
  : '');

/* Monta a ficha a partir do que existe. Jogo sem `details` (a maioria do
   catálogo importado) cai só em gênero e plataformas, e as abas que não têm
   conteúdo simplesmente não aparecem — nada de aba vazia. */
const gameDetails = (film) => {
  const d = film.details || {};
  const platforms = (film.platforms || '').split(' · ').filter(Boolean);
  const genres = d.genres?.length ? d.genres : (film.genre ? [film.genre] : []);

  const tabs = [];
  if (d.crew?.length) {
    tabs.push({
      id: 'crew',
      label: t('details.crew'),
      body: `<ul class="dlist">${d.crew.map((person) => `<li class="drow">
        <div><b>${esc(person.name)}</b><span>${esc(person.role || '')}</span></div>
        ${icon('chevron')}
      </li>`).join('')}</ul>`,
    });
  }
  if (genres.length || d.themes?.length || d.modes?.length || d.perspectives?.length || platforms.length) {
    tabs.push({
      id: 'info',
      label: t('details.info'),
      body: [
        chipGroup(t('details.genres'), genres),
        chipGroup(t('details.themes'), d.themes),
        chipGroup(t('details.modes'), d.modes),
        chipGroup(t('details.perspectives'), d.perspectives),
        chipGroup(t('details.platforms'), platforms),
      ].join(''),
    });
  }
  if (d.languages?.length) {
    tabs.push({
      id: 'languages',
      label: t('details.languages'),
      body: `<ul class="dlist">${d.languages.map((language) => {
        const marks = [
          language.audio && t('details.audio'),
          language.subs && t('details.subs'),
          language.ui && t('details.ui'),
        ].filter(Boolean);
        return `<li class="drow"><div><b>${esc(language.name)}</b><span>${marks.join(' · ')}</span></div></li>`;
      }).join('')}</ul>`,
    });
  }
  if (d.story || film.synopsis) {
    tabs.push({
      id: 'story',
      label: t('details.story'),
      body: `<p class="dtext">${esc(d.story || film.synopsis)}</p>`,
    });
  }
  if (d.releases?.length) {
    tabs.push({
      id: 'releases',
      label: t('details.releases'),
      body: `<ul class="dlist">${d.releases.map((release) => `<li class="drow">
        <div><b>${esc(release.platform)}</b><span>${esc(longDate(release.date))}</span></div>
      </li>`).join('')}</ul>`,
    });
  }

  if (!tabs.length) return '';

  return `<section class="section details" id="detalhes">
    <div class="section__head"><h2 class="section__title">${t('details.title')}</h2></div>
    <div class="dtabs" role="tablist">
      ${tabs.map((tab, index) => `<button class="dtab ${index === 0 ? 'is-active' : ''}" type="button"
        role="tab" aria-selected="${index === 0}" data-dtab="${tab.id}">${tab.label}</button>`).join('')}
    </div>
    ${tabs.map((tab, index) => `<div class="dpanel ${index === 0 ? 'is-active' : ''}"
      data-dpanel="${tab.id}" role="tabpanel"${index === 0 ? '' : ' hidden'}>${tab.body}</div>`).join('')}
  </section>`;
};

export function bindGame() {
  const tabs = $$('[data-dtab]');
  if (!tabs.length) return;
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const wanted = tab.dataset.dtab;
      tabs.forEach((other) => {
        const on = other === tab;
        other.classList.toggle('is-active', on);
        other.setAttribute('aria-selected', String(on));
      });
      $$('[data-dpanel]').forEach((panel) => {
        const on = panel.dataset.dpanel === wanted;
        panel.classList.toggle('is-active', on);
        panel.hidden = !on;
      });
    });
  });
}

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
    <button class="game-hero__back" data-act="back" aria-label="${t('common.back')}">${icon('back')}</button>
  </div>

  <div class="game-head">
    <div class="game-head__poster"><img data-fade src="${media(film.poster)}" alt="${esc(t('game.coverAlt', { title: film.title }))}"></div>
    <div class="game-head__info">
      <h1 class="game-head__title">${esc(film.title)} <span>${film.year || ''}</span>
        ${film.metacritic ? `<span class="mc ${metaClass(film.metacritic)}" title="${t('game.metacritic')}">${film.metacritic}</span>` : ''}
      </h1>
      ${studio ? `<div class="game-head__studio">${esc(studio)}</div>` : ''}
      <div class="rail" style="gap:6px;margin:9px 0 0;padding:0;overflow:visible;flex-wrap:wrap">
        ${film.genre ? `<span class="chip">${esc(film.genre)}</span>` : ''}
        ${platforms.slice(0, 2).map((p) => `<span class="chip">${esc(p)}</span>`).join('')}
      </div>
    </div>
  </div>

  <p class="game-synopsis is-clamped" id="synopsis">${esc(film.synopsis || t('game.noSynopsis'))}</p>
  <button class="link-more" data-act="expand-synopsis">${t('game.readMore')}</button>

  ${gameDetails(film)}

  <section class="section">
    <div class="section__head"><h2 class="section__title">${t('details.community')}</h2></div>
    <div class="dcom">
      <a class="dcom__btn" href="#reviews">${icon('edit')} ${t('game.reviews')}</a>
      <a class="dcom__btn" href="#listas">${icon('list')} ${t('nav.lists')}</a>
    </div>
  </section>

  ${film.trailer ? `<section class="section">
    <div class="section__head"><h2 class="section__title">${t('game.trailer')}</h2></div>
    <video class="trailer" controls preload="none" playsinline
      poster="${media(film.backdrop || film.poster)}" src="${esc(film.trailer)}"></video>
  </section>` : ''}

  ${film.hltb_main || film.hours_avg ? `<section class="section">
    <div class="section__head"><h2 class="section__title">${t('game.times')}</h2></div>
    <div class="times">
      ${film.hltb_main ? `<div class="time"><b>${film.hltb_main}h</b><span>${t('game.timeMain')}</span></div>` : ''}
      ${film.hltb_extra ? `<div class="time"><b>${film.hltb_extra}h</b><span>${t('game.timeExtra')}</span></div>` : ''}
      ${film.hltb_complete ? `<div class="time"><b>${film.hltb_complete}h</b><span>${t('game.timeComplete')}</span></div>` : ''}
      ${film.hours_avg ? `<div class="time time--real"><b>${film.hours_avg}h</b><span>${t('game.hoursAvg')}</span><i>${t('game.hoursCount', { n: film.hours_count })}</i></div>` : ''}
    </div>
  </section>` : ''}

  <div class="game-actions">
    <div class="game-actions__row">
      <button class="btn btn--pink" data-act="status-sheet" data-id="${film.id}">
        ${icon('gamepad')} ${statusLabel(entry.status)}
      </button>
      <button class="btn btn--ghost" data-act="favorite" data-id="${film.id}" ${film.favorite ? 'style="color:var(--pink);border-color:rgba(243,169,174,.45)"' : ''}>
        ${film.favorite ? `${icon('heart')} ${t('game.favorited')}` : `${icon('heart')} ${t('game.favorite')}`}
      </button>
    </div>
    <div class="game-actions__row">
      <button class="btn btn--ghost" data-act="add-to-list" data-id="${film.id}">${icon('plus')} ${t('game.list')}</button>
      <a class="btn btn--ghost" href="/review/${film.id}">${icon('edit')} ${t('game.writeReview')}</a>
      <button class="btn btn--ghost" data-act="share" aria-label="${t('profile.share')}">${icon('share')}</button>
    </div>
    ${entry.status ? `<p class="game-entryline">
      <b>${statusLabel(entry.status)}</b>
      ${entry.platform ? `<span>${t('game.playedOn', { platform: esc(entry.platform) })}</span>` : ''}
      ${entry.hours ? `<span>${t('game.loggedHours', { hours: entry.hours })}</span>` : ''}
    </p>` : ''}
  </div>

  <section class="ratings">
    ${total
      ? `<div class="ratings__head">
          <div>
            <div class="eyebrow">${t('game.communityRating')}</div>
            <div class="ratings__score">${esc(avg)}<span style="font-size:13px;color:var(--muted)">/5</span></div>
            <div class="ratings__count">${count(total, 'common.ratings')}</div>
            ${stars(avg, 'stars--lg')}
          </div>
          <div class="ratings__bars">
            ${[5, 4, 3, 2, 1].map((n) => {
              const c = (distribution.find((d) => d.rating === n) || {}).count || 0;
              return `<div class="ratings__bar"><span class="ratings__track"><b style="height:${Math.max(4, (c / maxCount) * 100)}%"></b></span><i>${n}</i></div>`;
            }).join('')}
          </div>
        </div>`
      : `<div class="ratings__empty">
          <div><div class="eyebrow">${t('game.communityRating')}</div><p style="font-size:12.5px;color:var(--ink-2);margin-top:6px">${t('game.noRating')}</p></div>
          <a class="btn btn--pink btn--sm" href="/review/${film.id}">${t('game.rate')}</a>
        </div>`}
  </section>

  <section class="section">
    ${sectionHead(t('game.whoPlayed'), '')}
    ${film.watched_by?.length
      ? `<div class="cast">${film.watched_by.map((u) => `<a class="cast__person" href="/perfil/${u.id}">${avatar({ id: u.id, username: u.username, has_avatar: u.has_avatar }, 'avatar--lg')}<div class="cast__name">${esc(u.username)}</div></a>`).join('')}</div>`
      : `<p class="muted" style="font-size:11.5px">${t('game.noOnePlayed')}</p>`}
  </section>

  <section class="section" id="reviews">
    ${sectionHead(t('game.reviews'), reviews.length ? `/comunidade` : '', t('common.seeAllF'))}
    ${reviews.length ? reviews.slice(0, 3).map(reviewCard).join('') : emptyState(t('game.noReviewsTitle'), t('game.noReviewsText'), `<a class="btn btn--pink btn--sm" href="/review/${film.id}">${t('game.writeReview')}</a>`)}
  </section>

  ${film.related?.length ? `<section class="section">${sectionHead(t('game.related'), '/explorar')}${rail(film.related.map((f) => poster(f)))}</section>` : ''}
  ${film.lists?.length ? `<section class="section" id="listas">${sectionHead(t('game.appearsIn'), '/listas')}<div class="rail">${film.lists.map((l) => `<a class="chip" href="/lista/${l.id}">${icon('list')} ${esc(l.title)}</a>`).join('')}</div></section>` : ''}`;
}

/* -------------------------------------------------------------------------- */
/* Perfil                                                                     */
/* -------------------------------------------------------------------------- */

/* Selo de plataforma: quadradinho com a sigla. O nome completo vai no title,
   porque no cabeçalho não cabe "Nintendo Switch". */
const platformTag = (name) => {
  const key = String(name).toLowerCase();
  const short = key.includes('play') ? 'PS'
    : key.includes('xbox') ? 'XB'
      : key.includes('switch') || key.includes('nintendo') ? 'NS'
        : key.includes('emul') ? 'EMU'
          : key.includes('pc') || key.includes('windows') || key.includes('steam') ? 'PC'
            : key.slice(0, 3).toUpperCase();
  const tone = short === 'PS' ? 'ps'
    : short === 'XB' ? 'xb'
      : short === 'NS' ? 'ns'
        : short === 'EMU' ? 'emu'
          : 'pc';
  return `<span class="plat plat--${tone}" title="${esc(name)}">${esc(short)}</span>`;
};

/* Anel de progresso: arco proporcional com o número no centro. */
const progressRing = (percent, size = 46) => {
  const stroke = 3;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  const filled = (value / 100) * length;
  return `<div class="ring" style="width:${size}px;height:${size}px"
    title="${t('profile.completion')} ${value}%" aria-label="${t('profile.completion')} ${value}%" role="img">
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
      <circle class="ring__track" cx="${size / 2}" cy="${size / 2}" r="${radius}" stroke-width="${stroke}"/>
      <circle class="ring__bar" cx="${size / 2}" cy="${size / 2}" r="${radius}" stroke-width="${stroke}"
        stroke-dasharray="${filled} ${length - filled}"
        transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>
    <span class="ring__value">${value}</span>
  </div>`;
};

/* Horas em número curto: 8.3k cabe no cartão, 8321 não. */
const shortNumber = (value) => {
  const n = Number(value) || 0;
  if (n >= 10000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace('.0', '')}k`;
  return String(Math.round(n));
};

/* Troféus derivados do histórico — nada inventado: cada um é um limiar sobre
   um número que a API já devolve. */
const TROPHIES = [
  { id: 'first', icon: 'check', value: (s) => s.watched, target: 1 },
  { id: 'ten', icon: 'gamepad', value: (s) => s.watched, target: 10 },
  { id: 'fifty', icon: 'grid', value: (s) => s.watched, target: 50 },
  { id: 'critic', icon: 'edit', value: (s) => s.reviews, target: 10 },
  { id: 'marathon', icon: 'clock', value: (s) => Math.floor(s.hours || 0), target: 100 },
  { id: 'master', icon: 'trophy', value: (s) => s.mastered, target: 1 },
];

const trophyShelf = (stats) => {
  const earned = TROPHIES.filter((trophy) => trophy.value(stats) >= trophy.target).length;
  return `<section class="section" id="trofeus">
    <div class="section__head">
      <h2 class="section__title">${t('profile.trophies')}</h2>
      <span class="muted" style="font-size:10.5px">${earned}/${TROPHIES.length}</span>
    </div>
    <div class="trophies">
      ${TROPHIES.map((trophy) => {
    const value = trophy.value(stats);
    const done = value >= trophy.target;
    return `<div class="trophy ${done ? 'is-on' : ''}">
          <div class="trophy__icon">${icon(trophy.icon)}</div>
          <div class="trophy__name">${t(`trophy.${trophy.id}`)}</div>
          <div class="trophy__goal">${done ? t('trophy.earned') : `${Math.min(value, trophy.target)}/${trophy.target}`}</div>
        </div>`;
  }).join('')}
    </div>
  </section>`;
};

export async function profile(id) {
  const myId = state.user?.id;
  const isMine = myId != null && String(myId) === String(id);
  // O sino só mostra número no próprio perfil; o aviso alheio não é assunto
  // de quem está olhando.
  const [u, notifs] = await Promise.all([
    get(`/users/${id}`, 20000),
    isMine ? get('/notifications', 5000).catch(() => []) : Promise.resolve([]),
  ]);
  const isMe = myId != null && myId === u.id;
  const name = esc(u.username);
  const stats = u.stats || {};
  const favorites = u.favorites || [];
  const recent = u.recent || [];
  const reviews = u.reviews || [];
  const watched = Number(stats.watched) || 0;
  const completed = Number(stats.completed) || 0;
  const percent = watched ? (completed / watched) * 100 : 0;
  const banner = u.has_banner
    ? `/api/users/${u.id}/banner?v=${state.avatarVersion}`
    : '/static/brand/banner-default.png';

  const metrics = [
    { icon: 'gamepad', value: shortNumber(watched), label: t('profile.totalGames') },
    { icon: 'edit', value: shortNumber(stats.reviews), label: t('profile.reviews') },
    { icon: 'check', value: shortNumber(completed), label: t('profile.completed') },
    { icon: 'clock', value: shortNumber(stats.hours), label: t('profile.hours') },
    {
      icon: 'star',
      value: stats.avg_rating ? Number(stats.avg_rating).toFixed(1) : '—',
      label: t('profile.average'),
    },
  ];

  const shortcuts = [
    { icon: 'gamepad', label: t('profile.totalGames'), href: '/biblioteca' },
    { icon: 'edit', label: t('profile.reviews'), href: '/comunidade' },
    { icon: 'list', label: t('profile.lists'), href: '/listas' },
    { icon: 'grid', label: t('profile.gallery'), href: '#favoritos' },
    { icon: 'bookmark', label: t('nav.diary'), href: '/diario' },
  ];

  return `
  <div class="profile-hero" style="background-image:url('${banner}')">
    <button class="profile-hero__btn profile-hero__nav" ${isMe ? 'data-act="open-drawer"' : 'data-act="back"'}
      aria-label="${isMe ? t('nav.openMenu') : t('common.back')}">
      ${icon(isMe ? 'menu' : 'back')}
    </button>
    <div class="profile-hero__acts">
      <span class="profile-hero__likes" title="${t('profile.likes')}">
        ${icon('heart')}<b>${shortNumber(u.likes_received)}</b>
      </span>
      ${isMe
        ? `<a class="profile-hero__edit" href="/ajustes">${icon('edit')} ${t('profile.edit')}</a>`
        : followButton(u, 'btn--sm')}
      <button class="profile-hero__btn" data-act="share" aria-label="${t('profile.share')}">${icon('more')}</button>
      ${isMe
        ? `<a class="profile-hero__btn profile-hero__bell" href="/notificacoes" aria-label="${t('notifications.title')}">
             ${icon('bell')}${notifs.length ? `<i class="profile-hero__dot">${notifs.length > 9 ? '9+' : notifs.length}</i>` : ''}
           </a>`
        : ''}
    </div>
  </div>

  <div class="profile-id">
    <div class="profile-avatar">
      <div class="avatar-frame">${avatar({ id: u.id, username: u.username, has_avatar: u.has_avatar }, 'avatar--xl')}</div>
      <div class="profile-ring">${progressRing(percent)}</div>
    </div>
    <h1>${name}${u.is_pro ? `<span class="plan-pill plan-pill--pro">${t('profile.pro')}</span>` : ''}</h1>
    ${u.platforms?.length ? `<div class="profile-platforms">${u.platforms.map(platformTag).join('')}</div>` : ''}
    ${u.bio || u.location ? `<p class="profile-bio">${esc(u.bio || '')}${u.location ? `${u.bio ? ' · ' : ''}${esc(u.location)}` : ''}</p>` : ''}
    <div class="profile-tally">
      <span><b>${watched}</b> ${t('profile.totalGames').toLowerCase()}</span>
      <button data-act="connections" data-id="${u.id}" data-type="following"><b>${u.following}</b> ${t('connections.following').toLowerCase()}</button>
      <button data-act="connections" data-id="${u.id}" data-type="followers"><b>${u.followers}</b> ${t('connections.followers').toLowerCase()}</button>
    </div>
    ${isMe ? '' : (u.follows_you ? `<span class="profile-followsyou">${t('profile.followsYou')}</span>` : '')}
  </div>

  <div class="metricrow">
    ${metrics.map((m) => `<div class="metric">
      <div class="metric__top">${icon(m.icon)}<b>${m.value}</b></div>
      <div class="metric__label">${m.label}</div>
    </div>`).join('')}
  </div>

  <nav class="profile-shortcuts" aria-label="${t('profile.shortcuts')}">
    ${shortcuts.map((s, index) => `<a class="shortcut" href="${s.href}">
      ${icon(s.icon)}<span>${s.label}</span>
    </a>`).join('')}
  </nav>

  <section class="section profile-panel" id="favoritos">
    <div class="section__head section__head--center"><h2 class="section__title">${t('profile.favorites')}</h2></div>
    ${favorites.length
      ? `<div class="grid-4">${favorites.map((f) => poster(f)).join('')}</div>`
      : `<div class="favorite-slots">${[1, 2, 3, 4].map(() => '<span class="favorite-slot"></span>').join('')}<p>${t('profile.favoritesEmpty')}</p>${isMe ? `<a class="btn btn--ghost btn--sm" href="/explorar">${t('home.chooseGame')}</a>` : ''}</div>`}
  </section>

  ${trophyShelf(stats)}

  <section class="section">
    <div class="section__head"><h2 class="section__title">${t('profile.recentlyPlayed')}</h2>${isMe ? `<a class="section__link" href="/diario">${t('common.seeAll')}</a>` : ''}</div>
    ${recent.length
      ? rail(recent.map((f) => poster(f, { stars: true })))
      : `<p class="muted" style="font-size:11px">${t('profile.noGames')}</p>`}
  </section>

  <section class="section">
    <div class="section__head"><h2 class="section__title">${t('profile.recentReviews')}</h2>${isMe ? `<a class="section__link" href="/comunidade">${t('common.seeAll')}</a>` : ''}</div>
    ${reviews.length
      ? reviews.map(reviewCard).join('')
      : `<p class="muted" style="font-size:11px">${t('profile.noReviews')}</p>`}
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
      <button class="icon-btn" data-act="back" aria-label="${t('common.back')}">${icon('back')}</button>
      <h1 class="composer__title">${t('review.title')}</h1>
    </div>

    <div class="composer__game">
      <img data-fade src="${media(film.poster)}" alt="">
      <div>
        <h2>${esc(film.title)}</h2>
        <p>${film.year || ''}${film.director ? ` · ${esc(film.director)}` : ''}</p>
      </div>
    </div>

    <form id="review-form">
      <div class="composer__label">${t('review.status')}</div>
      <div class="statusrow" role="radiogroup" aria-label="${t('review.status')}">
        ${STATUS_ORDER.map((key) => `<button type="button" role="radio"
          aria-checked="${(entry.status || 'completed') === key}"
          class="chip ${(entry.status || 'completed') === key ? 'chip--pink' : ''}"
          data-pick-status="${key}">${t(`status.${key}`)}</button>`).join('')}
      </div>
      <input type="hidden" name="status" id="status-value" value="${entry.status || 'completed'}">

      <label class="composer__label" for="review-platform">${t('review.platform')}
        <span class="muted" style="font-weight:400">· ${t('review.optional')}</span></label>
      <input class="input" id="review-platform" name="platform" list="platform-options"
        maxlength="40" autocomplete="off" value="${esc(entry.platform || '')}" placeholder="PC">
      <datalist id="platform-options">
        ${(film.platforms || '').split(' · ').filter(Boolean).map((p) => `<option value="${esc(p)}"></option>`).join('')}
      </datalist>

      <label class="composer__label" for="review-hours">${t('review.hours')}
        <span class="muted" style="font-weight:400">· ${t('review.optional')}</span></label>
      <div class="input-group" style="max-width:170px">
        ${icon('clock')}
        <input class="input" id="review-hours" name="hours" type="number" inputmode="decimal"
          min="0" max="100000" step="0.5" value="${entry.hours ?? ''}"
          placeholder="${t('review.hoursPlaceholder')}">
      </div>

      <label class="composer__label" for="watched-date">${t('review.when')}</label>
      <div class="input-group" style="max-width:200px">
        ${icon('calendar')}
        <input class="input" id="watched-date" name="watched_date" type="date" value="${entry.watched_date || today}" max="${today}" required>
      </div>

      <div class="composer__label">${t('review.yourRating')}</div>
      <div class="composer__stars" id="rating-stars" role="radiogroup" aria-label="${t('review.ratingAria')}">
        ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="composer__star ${entry.rating >= n ? 'is-on' : ''}" data-star="${n}" role="radio" aria-checked="${entry.rating === n}" aria-label="${t(n > 1 ? 'review.stars' : 'review.star', { n })}">${icon('star')}</button>`).join('')}
      </div>
      <input type="hidden" name="rating" id="rating-value" value="${entry.rating || ''}">

      <label class="composer__label" for="review-text">${t('review.yourReview')}</label>
      <textarea class="textarea" id="review-text" name="review" maxlength="5000" placeholder="${t('review.placeholder')}">${esc(entry.review || '')}</textarea>

      <label class="chip" style="margin-top:12px;gap:8px;cursor:pointer">
        <input type="checkbox" name="public" checked style="accent-color:var(--pink)"> ${t('review.publishOnProfile')}
      </label>
      <label class="chip" style="margin-top:8px;gap:8px;cursor:pointer">
        <input type="checkbox" name="rewatch" ${entry.rewatch ? 'checked' : ''} style="accent-color:var(--pink)"> ${t('review.replayed')}
      </label>

      <p class="form-error" id="review-error" hidden></p>
      <button class="btn btn--pink btn--block" type="submit" style="margin-top:22px">${t('review.publish')}</button>
    </form>
  </div>`;
}

export function bindReview(filmId) {
  const form = $('#review-form');
  if (!form) return;
  const value = $('#rating-value');

  // Status: uma escolha por vez, refletida nos chips e no campo escondido.
  const statusValue = $('#status-value');
  $$('[data-pick-status]').forEach((chip) => {
    chip.addEventListener('click', () => {
      statusValue.value = chip.dataset.pickStatus;
      $$('[data-pick-status]').forEach((other) => {
        const on = other === chip;
        other.classList.toggle('chip--pink', on);
        other.setAttribute('aria-checked', String(on));
      });
    });
  });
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
        status: data.status || 'completed',
        // Vazio vira null: o servidor entende como "não informado" e preserva
        // o que já estava gravado.
        platform: (data.platform || '').trim() || null,
        hours: data.hours === '' || data.hours === undefined ? null : Number(data.hours),
      });
      toast(t('review.published'));
      location.assign(`/jogo/${filmId}`);
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      button.disabled = false;
      button.textContent = t('review.publish');
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Crítica (review aberta com os comentários)                                 */
/* -------------------------------------------------------------------------- */

/* Cada comentário é montado aqui e reaproveitado: a lista inicial vem do
   servidor, e um comentário novo entra por esta mesma função sem recarregar. */
const commentRow = (item) => {
  const mine = state.user?.id === item.user_id;
  return `<li class="comment" data-comment="${item.id}">
    <a href="/perfil/${item.user_id}">
      ${avatar({ id: item.user_id, username: item.username, has_avatar: item.has_avatar }, 'avatar--sm')}
    </a>
    <div class="comment__body">
      <div class="comment__top">
        <a class="comment__name" href="/perfil/${item.user_id}">${esc(item.username)}</a>
        <span class="comment__time">${when(item.created)}</span>
        ${mine ? `<button class="comment__del" type="button" data-act="delete-comment"
          data-id="${item.id}" aria-label="${t('comments.delete')}">${icon('trash')}</button>` : ''}
      </div>
      <p class="comment__text">${esc(item.body)}</p>
    </div>
  </li>`;
};

export async function critique(entryId) {
  // As duas chamadas são independentes: em paralelo a página abre mais rápido.
  const [item, comments] = await Promise.all([
    get(`/reviews/${entryId}`, 15000),
    get(`/reviews/${entryId}/comments`, 15000),
  ]);
  const liked = Boolean(item.liked);
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <button class="icon-btn" data-act="back" aria-label="${t('common.back')}">${icon('back')}</button>
    <h1 class="composer__title">${t('comments.title')}</h1>
  </div>

  <article class="critique">
    <a class="critique__film" href="/jogo/${item.film_id}">
      <img data-fade src="${media(item.poster)}" alt="">
      <div>
        <h2>${esc(item.title)}</h2>
        <p>${item.year || ''}</p>
      </div>
    </a>

    <div class="critique__by">
      <a href="/perfil/${item.user_id}">
        ${avatar({ id: item.user_id, username: item.username, has_avatar: item.has_avatar }, 'avatar--sm')}
      </a>
      <a class="comment__name" href="/perfil/${item.user_id}">${esc(item.username)}</a>
      ${stars(item.rating)}
      <span class="comment__time">${when(item.updated)}</span>
    </div>

    <p class="critique__text">${esc(item.review)}</p>

    <div class="critique__actions">
      <button class="reviewcard__like ${liked ? 'is-on' : ''}" type="button"
        data-act="like" data-id="${item.id}" data-liked="${liked ? 1 : 0}"
        aria-pressed="${liked}" aria-label="${t('review.like')}">
        ${icon('heart')}<span>${item.likes || 0}</span>
      </button>
      <span class="muted" style="font-size:11px">${count(comments.length, 'comments.count')}</span>
    </div>
  </article>

  <section class="section">
    <div class="section__head"><h2 class="section__title">${t('comments.title')}</h2></div>
    <ul class="comments" id="comments-list">
      ${comments.length ? comments.map(commentRow).join('') : ''}
    </ul>
    ${comments.length
      ? ''
      : `<p class="muted" id="comments-empty" style="font-size:12px;padding:4px 0 8px">${t('comments.empty')}</p>`}

    ${state.user
      ? `<form id="comment-form" class="comment-form">
          <textarea class="textarea" name="body" id="comment-body" maxlength="1000" rows="3"
            placeholder="${t('comments.placeholder')}" required></textarea>
          <div class="comment-form__foot">
            <span class="muted" style="font-size:10.5px">${t('comments.limit')}</span>
            <button class="btn btn--pink btn--sm" type="submit">${t('comments.send')}</button>
          </div>
          <p class="form-error" id="comment-error" hidden></p>
        </form>`
      : `<a class="btn btn--ghost btn--block" href="/login">${t('comments.loginToComment')}</a>`}
  </section>`;
}

export function bindCritique(entryId) {
  const form = $('#comment-form');
  const list = $('#comments-list');
  if (!form || !list) return;
  const error = $('#comment-error');
  const field = $('#comment-body');
  const button = form.querySelector('button[type=submit]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = field.value.trim();
    error.hidden = true;
    if (!body) return;
    button.disabled = true;
    try {
      const { comment } = await send(`/reviews/${entryId}/comments`, 'POST', { body });
      // Insere sem render(): o foco e o texto digitado ficariam perdidos no
      // meio da conversa. O comentário vem do servidor com o id de verdade,
      // senão o botão de apagar apontaria para um id que não existe.
      list.insertAdjacentHTML('beforeend', commentRow(comment));
      $('#comments-empty')?.remove();
      field.value = '';
      field.focus();
      toast(t('comments.sent'));
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    } finally {
      button.disabled = false;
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
    <h1 style="font-size:22px;font-weight:700">${t('lists.title')}</h1>
    <button class="btn btn--pink btn--sm" data-act="new-list" style="margin-left:auto">${icon('plus')} ${t('lists.create')}</button>
  </div>
  ${items.length
    ? `<div class="grid-2">${items.map(listCard).join('')}</div>`
    : emptyState(t('lists.emptyTitle'), t('lists.emptyText'), `<button class="btn btn--pink btn--sm" data-act="new-list">${t('lists.createFirst')}</button>`)}`;
}

export async function listDetail(id) {
  const list = await get(`/lists/${id}`, 15000);
  const mine = state.user?.id === list.user_id;
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <button class="icon-btn" data-act="back" aria-label="${t('common.back')}">${icon('back')}</button>
    <h1 class="composer__title">${t('lists.detailTitle')}</h1>
  </div>
  <h1 style="font-size:22px;font-weight:700;line-height:1.2">${esc(list.title)}</h1>
  <p class="muted" style="font-size:12px;margin-top:6px">${esc(list.description || '')}</p>
  <div class="muted" style="font-size:11px;margin-top:8px">${t('lists.by', { name: esc(list.username) })} · ${count(list.films.length, 'common.games')} · ♡ ${list.likes}</div>

  <div class="profile-actions" style="margin-top:14px">
    <button class="btn ${list.liked ? 'btn--ghost' : 'btn--pink'} btn--sm" data-act="like-list" data-id="${list.id}">${list.liked ? t('lists.liked') : t('lists.like')}</button>
    ${mine
      ? `<button class="btn btn--ghost btn--sm" data-act="add-film-list" data-id="${list.id}">${icon('plus')} ${t('lists.addGame')}</button>
         <button class="btn btn--ghost btn--sm" data-act="delete-list" data-id="${list.id}">${icon('trash')}</button>`
      : `<button class="btn btn--ghost btn--sm" data-act="clone-list" data-id="${list.id}">${icon('list')} ${t('lists.clone')}</button>`}
  </div>

  <section class="section">
    ${list.films.length
      ? `<div class="grid-4">${list.films.map((f) => `<div>${poster(f, { title: true })}${mine ? `<button class="link-more" data-act="remove-from-list" data-list="${list.id}" data-id="${f.id}" style="color:var(--muted);font-size:10px">${t('common.remove')}</button>` : ''}</div>`).join('')}</div>`
      : emptyState(t('lists.emptyListTitle'), t('lists.emptyListText'), mine ? `<button class="btn btn--pink btn--sm" data-act="add-film-list" data-id="${list.id}">${t('lists.addGameBtn')}</button>` : '')}
  </section>`;
}

export function newListSheet() {
  if (!state.user) { location.assign('/login'); return; }
  sheet(`<div class="sheet__head"><h2 class="sheet__title">${t('lists.newTitle')}</h2><button class="icon-btn" data-sheet-close aria-label="${t('common.close')}">${icon('close')}</button></div>
    <form id="new-list-form">
      <label class="field"><span class="field__label">${t('lists.name')}</span><input class="input" name="title" maxlength="100" required placeholder="${t('lists.namePlaceholder')}"></label>
      <label class="field"><span class="field__label">${t('lists.description')}</span><textarea class="textarea" name="description" maxlength="1000" style="min-height:90px" placeholder="${t('lists.descriptionPlaceholder')}"></textarea></label>
      <label class="chip" style="cursor:pointer"><input type="checkbox" name="public" checked style="accent-color:var(--pink)"> ${t('lists.public')}</label>
      <button class="btn btn--pink btn--block" type="submit" style="margin-top:16px">${t('lists.createBtn')}</button>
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
  sheet(`<div class="sheet__head"><h2 class="sheet__title">${t('lists.addToTitle')}</h2><button class="icon-btn" data-sheet-close aria-label="${t('common.close')}">${icon('close')}</button></div>
    <div>${mine.map((l) => `<button class="listrow" style="width:100%;text-align:left;background:none;border:0;border-bottom:1px solid rgba(255,255,255,.05);color:inherit;cursor:pointer" data-list="${l.id}">
      <div class="listrow__covers">${(l.covers || []).slice(0, 3).map((c) => `<img src="${media(c.poster)}" alt="">`).join('')}</div>
      <div><div class="listrow__title">${esc(l.title)}</div><div class="listrow__meta">${count(l.count, 'common.games')}</div></div>
    </button>`).join('')}</div>`, {
    onMount: (panel, close) => {
      panel.querySelectorAll('[data-list]').forEach((button) => {
        button.addEventListener('click', async () => {
          try {
            await send(`/lists/${button.dataset.list}`, 'POST', { film_id: filmId });
            toast(t('lists.added'));
            close();
          } catch (err) { toast(err.message); }
        });
      });
    },
  });
}

export async function addFilmToListSheet(listId) {
  sheet(`<div class="sheet__head"><h2 class="sheet__title">${t('lists.addGameBtn')}</h2><button class="icon-btn" data-sheet-close aria-label="${t('common.close')}">${icon('close')}</button></div>
    <div class="input-group">${icon('search')}<input class="input" id="film-query" placeholder="${t('lists.searchPlaceholder')}" autocomplete="off"></div>
    <div id="film-results" style="margin-top:12px"></div>`, {
    onMount: (panel, close) => {
      const input = panel.querySelector('#film-query');
      const results = panel.querySelector('#film-results');
      let timer;
      input.addEventListener('input', () => {
        clearTimeout(timer);
        const query = input.value.trim();
        if (!query) { results.innerHTML = `<p class="muted" style="font-size:11.5px">${t('lists.typeToSearch')}</p>`; return; }
        timer = setTimeout(async () => {
          try {
            const found = await get(`/films?q=${encodeURIComponent(query)}`, 5000);
            results.innerHTML = found.length
              ? found.map((f) => `<button class="listrow" style="width:100%;text-align:left;background:none;border:0;color:inherit;cursor:pointer" data-film="${f.id}">
                  <img src="${media(f.poster)}" alt="" style="width:34px;height:50px;border-radius:5px;object-fit:cover">
                  <div><div class="listrow__title">${esc(f.title)}</div><div class="listrow__meta">${f.year || ''}</div></div>
                  <span style="margin-left:auto">${icon('plus')}</span>
                </button>`).join('')
              : `<p class="muted" style="font-size:11.5px">${t('lists.notFound')}</p>`;
            results.querySelectorAll('[data-film]').forEach((button) => {
              button.addEventListener('click', async () => {
                try {
                  await send(`/lists/${listId}`, 'POST', { film_id: Number(button.dataset.film) });
                  toast(t('lists.addedShort'));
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

/* Biblioteca: o acervo agrupado por status, na ordem da jornada. */
export async function library() {
  if (!state.user) { location.assign('/login'); return ''; }
  const data = await get('/library', 10000);
  const groups = data.groups || [];

  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 style="font-size:22px;font-weight:700">${t('library.title')}</h1>
    <span class="muted" style="margin-left:auto;font-size:11.5px">${count(data.total || 0, 'common.games')}</span>
  </div>
  ${groups.length
    ? groups.map((group) => `<section class="section">
        <div class="section__head">
          <h2 class="section__title">
            <span class="statusopt__dot statusopt__dot--${group.status}"></span>
            ${t(`status.${group.status}`)}
          </h2>
          <span class="muted" style="font-size:11px">${group.games.length}</span>
        </div>
        <div class="grid-4">${group.games.map((f) => poster(f, { title: true })).join('')}</div>
      </section>`).join('')
    : emptyState(t('library.title'), t('library.empty'), `<a class="btn btn--pink btn--sm" href="/explorar">${t('home.chooseGame')}</a>`)}`;
}

/* Bloco da home: o que está em andamento, direto na primeira tela. */
export const continuePlaying = (groups) => {
  const ativos = groups.filter((group) => group.status === 'playing' || group.status === 'on_hold');
  const games = ativos.flatMap((group) => group.games.map((f) => ({ ...f, status: group.status })));
  if (!games.length) return '';
  return `<section class="section">
    <div class="section__head">
      <h2 class="section__title">${t('home.continue')}</h2>
      <a class="section__link" href="/biblioteca">${t('common.seeAll')}</a>
    </div>
    ${rail(games.slice(0, 10).map((f) => poster(f, { title: true, badge: t(`status.${f.status}`) })))}
  </section>`;
};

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
    <h1 style="font-size:22px;font-weight:700">${t('diary.title')}</h1>
    <span class="muted" style="margin-left:auto;font-size:11.5px">${count(items.length, 'common.entries')}</span>
  </div>
  ${items.length
    ? [...groups.entries()].map(([month, entries]) => `
      <section class="section" style="margin-top:20px">
        <div class="eyebrow" style="margin-bottom:10px">${monthYear(month) || t('diary.noDate')}</div>
        ${entries.map((entry) => `<div class="listrow">
          <a href="/jogo/${entry.film_id}" style="display:flex;gap:12px;align-items:flex-start;flex:1;min-width:0">
            <img data-fade src="${media(entry.poster)}" alt="" style="width:46px;height:66px;border-radius:7px;object-fit:cover;flex:0 0 auto">
            <div style="min-width:0">
              <div class="listrow__title">${esc(entry.title)}</div>
              <div class="listrow__meta">${esc(entry.watched_date || '')}${entry.rewatch ? ` · ${t('common.replayed')}` : ''}${entry.public ? '' : ` · ${t('common.private')}`}</div>
              ${entry.rating ? stars(entry.rating) : ''}
              ${entry.review ? `<p class="reviewcard__text" style="margin-top:5px">${esc(entry.review)}</p>` : ''}
            </div>
          </a>
          <button class="icon-btn" data-act="delete-diary" data-id="${entry.id}" aria-label="${t('diary.deleteAria')}" style="margin-left:auto;flex:0 0 auto">${icon('trash')}</button>
        </div>`).join('')}
      </section>`).join('')
    : emptyState(t('diary.emptyTitle'), t('diary.emptyText'), `<a class="btn btn--pink btn--sm" href="/explorar">${t('home.chooseGame')}</a>`)}`;
}

export async function watchlist() {
  if (!state.user) { location.assign('/login'); return ''; }
  const entries = await get('/entries', 10000);
  const items = entries.filter((e) => e.watchlist);
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 style="font-size:22px;font-weight:700">${t('watchlist.title')}</h1>
    <span class="muted" style="margin-left:auto;font-size:11.5px">${count(items.length, 'common.games')}</span>
  </div>
  ${items.length
    ? `<div class="grid-4" style="margin-top:8px">${items.map((e) => poster({ ...e, id: e.film_id }, { title: true })).join('')}</div>`
    : emptyState(t('watchlist.emptyTitle'), t('watchlist.emptyText'), `<a class="btn btn--pink btn--sm" href="/explorar">${t('watchlist.explore')}</a>`)}`;
}

/* -------------------------------------------------------------------------- */
/* Comunidade e notificações                                                  */
/* -------------------------------------------------------------------------- */

const PAGE = 30;
let reviewOffset = 0;

export async function community() {
  const [reviews, people] = await Promise.all([
    get(`/reviews?limit=${PAGE}`, 15000),
    state.user ? get('/people?limit=4', 15000).catch(() => []) : Promise.resolve([]),
  ]);
  reviewOffset = reviews.length;
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 style="font-size:22px;font-weight:700">${t('community.title')}</h1>
    ${state.user ? `<a class="btn btn--ghost btn--sm" href="/notificacoes" style="margin-left:auto">${icon('bell')}</a>` : ''}
  </div>
  ${people.length ? `<section class="section">
    <div class="section__head">
      <h2 class="section__title">${t('people.title')}</h2>
      <a class="section__link" href="/pessoas">${t('common.seeAll')}</a>
    </div>
    ${people.map((person) => personRow(person, personMeta(person))).join('')}
  </section>` : ''}
  ${reviews.length
    ? `<div id="review-feed">${reviews.map(reviewCard).join('')}</div>
       <div id="review-more" style="margin-top:14px">${reviews.length >= PAGE ? `<button class="btn btn--ghost btn--block" data-act="more-reviews">${t('common.loadMore')}</button>` : ''}</div>`
    : emptyState(t('community.emptyTitle'), t('community.emptyText'), `<a class="btn btn--pink btn--sm" href="/explorar">${t('community.seeGames')}</a>`)}`;
}

/* Descoberta de perfis. A busca já acha por nome; esta tela serve para quem
   ainda não sabe o nome de ninguém. */
export async function people() {
  const list = await get('/people?limit=30', 10000);
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <button class="icon-btn" data-act="back" aria-label="${t('common.back')}">${icon('back')}</button>
    <h1 style="font-size:22px;font-weight:700">${t('people.title')}</h1>
  </div>
  <p class="muted" style="font-size:12px;margin:-4px 0 16px">${t('people.subtitle')}</p>
  ${list.length
    ? list.map((person) => personRow(person, personMeta(person))).join('')
    : emptyState(t('people.title'), t('people.empty'))}`;
}

export async function moreReviews(button) {
  button.disabled = true;
  button.textContent = t('common.loading');
  try {
    const next = await get(`/reviews?limit=${PAGE}&offset=${reviewOffset}`, 0);
    reviewOffset += next.length;
    $('#review-feed')?.insertAdjacentHTML('beforeend', next.map(reviewCard).join(''));
    if (next.length < PAGE) button.remove();
    else {
      button.disabled = false;
      button.textContent = t('common.loadMore');
    }
  } catch (error) {
    toast(error.message);
    button.disabled = false;
    button.textContent = t('common.loadMore');
  }
}

export async function notifications() {
  if (!state.user) { location.assign('/login'); return ''; }
  const items = await get('/notifications', 5000);
  const line = (n) => {
    const who = `<b>${esc(n.username)}</b>`;
    const title = `<b>${esc(n.film_title)}</b>`;
    if (n.type === 'follow') return t('notifications.follow', { who });
    if (n.type === 'like') return t('notifications.like', { who, title });
    if (n.type === 'comment') return t('notifications.comment', { who, title });
    return t('notifications.logged', { who, title });
  };
  // Curtida, comentário e review novo levam à crítica; só seguir vai ao perfil.
  const href = (n) => (n.type === 'follow'
    ? `/perfil/${n.user_id}`
    : (n.entry_id ? `/critica/${n.entry_id}` : `/jogo/${n.film_id}`));
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 style="font-size:22px;font-weight:700">${t('notifications.title')}</h1>
  </div>
  ${items.length
    ? items.map((n) => `<a class="notif" href="${href(n)}">
        ${avatar({ id: n.user_id, username: n.username, has_avatar: n.has_avatar }, 'avatar--sm')}
        <div class="notif__body">${line(n)}<div class="notif__time">${when(n.at)}</div></div>
      </a>`).join('')
    : emptyState(t('notifications.emptyTitle'), t('notifications.emptyText'))}`;
}

/* -------------------------------------------------------------------------- */
/* Estatísticas                                                               */
/* -------------------------------------------------------------------------- */

/* Barras horizontais em CSS: sem biblioteca de gráfico, e o tema acompanha. */
const barChart = (title, rows, format = (row) => row.label) => {
  if (!rows.length) return '';
  const max = Math.max(1, ...rows.map((row) => row.count));
  return `<section class="section stats-block">
    <div class="section__head"><h2 class="section__title">${title}</h2></div>
    <div class="bars">
      ${rows.map((row) => `<div class="bar">
        <span class="bar__label">${esc(format(row))}</span>
        <span class="bar__track"><b style="width:${Math.round((row.count / max) * 100)}%"></b></span>
        <span class="bar__value">${row.count}</span>
      </div>`).join('')}
    </div>
  </section>`;
};

/* Arquétipo e sugestão: as duas leituras "divertidas" do histórico. */
const archetypeCard = (archetype, forYou) => {
  if (!archetype) return '';
  const name = t(`archetype.${archetype.key}`);
  return `<section class="section stats-block">
    <div class="section__head"><h2 class="section__title">${t('stats.archetype')}</h2></div>
    <div class="archetype">
      <div class="archetype__name">${esc(name)}</div>
      <p class="archetype__line">${t('stats.archetypeLine', {
        share: archetype.share,
        genre: esc(archetype.genre),
        name: esc(name),
      })}</p>
    </div>
    ${forYou ? `<div class="section__head" style="margin-top:18px"><h2 class="section__title">${t('stats.forYou')}</h2></div>
      <a class="listrow" href="/jogo/${forYou.id}">
        <img data-fade src="${media(forYou.poster)}" alt="" style="width:38px;height:56px;border-radius:6px;object-fit:cover;flex:0 0 auto">
        <div>
          <div class="listrow__title">${esc(forYou.title)}</div>
          <div class="listrow__meta">${esc(forYou.genre || '')}${forYou.year ? ` · ${forYou.year}` : ''}</div>
          <div class="listrow__meta">${t('stats.forYouLine')}</div>
        </div>
      </a>` : ''}
  </section>`;
};

const statsLocked = () => `<div class="lockcard">
  <div class="lockcard__icon">${icon('lock')}</div>
  <h3>${t('stats.lockedTitle')}</h3>
  <p>${t('stats.lockedText')}</p>
  <a class="btn btn--pink btn--sm" href="/pro">${t('stats.lockedCta')}</a>
</div>`;

export async function stats() {
  if (!state.user) { location.assign('/login'); return ''; }
  const data = await get('/stats', 10000);
  const totals = data.totals || {};
  const pro = Boolean(data.is_pro);

  const planLine = pro
    ? (data.pro_until ? t('stats.proUntil', { date: data.pro_until.slice(0, 10) }) : t('stats.proForever'))
    : t('stats.freeBadge');

  const stat = (value, label) =>
    `<div class="stat"><div class="stat__num">${value ?? 0}</div><div class="stat__label">${label}</div></div>`;

  const empty = !totals.games;

  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 style="font-size:22px;font-weight:700">${t('stats.title')}</h1>
    ${pro
      ? `<span class="plan-pill plan-pill--pro" style="margin-left:auto">${icon('star')} ${t('stats.proBadge')}</span>`
      : `<a class="plan-pill" href="/pro" style="margin-left:auto">${t('stats.freeBadge')}</a>`}
  </div>
  <p class="muted" style="font-size:12px;margin:-4px 0 18px">${esc(planLine)}</p>

  ${empty
    ? emptyState(t('stats.title'), t('stats.empty'), `<a class="btn btn--pink btn--sm" href="/explorar">${t('home.chooseGame')}</a>`)
    : `<div class="profile-stats" style="margin-bottom:6px">
        ${stat(totals.games, t('stats.totalGames'))}
        ${stat(totals.rated, t('stats.rated'))}
        ${stat(totals.reviews, t('stats.reviews'))}
        ${stat(totals.avg_rating ?? '—', t('stats.avgRating'))}
        ${totals.hours ? stat(`${totals.hours}h`, t('stats.hours')) : ''}
        ${totals.mastered ? stat(totals.mastered, t('stats.mastered')) : ''}
      </div>
      ${data.unlocked ? '' : statsLocked()}
      ${data.unlocked_by_season ? `<p class="muted" style="font-size:11px;margin-bottom:14px">${t('stats.seasonOpen')}</p>` : ''}
      ${archetypeCard(data.archetype, data.for_you)}
      ${barChart(t('stats.genres'), data.genres || [])}
      ${barChart(t('stats.studios'), data.studios || [])}
      ${barChart(t('stats.decades'), data.decades || [], (row) => `${row.decade}s`)}
      ${barChart(t('stats.ratings'), data.ratings || [], (row) => `${row.rating} ★`)}
      ${barChart(t('stats.timeline'), data.timeline || [], (row) => monthShort(row.month))}
      ${barChart(t('stats.platforms'), data.platforms || [])}`}
  `;
}

/* -------------------------------------------------------------------------- */
/* Plano Pro                                                                  */
/* -------------------------------------------------------------------------- */

export async function pro() {
  const data = state.user ? await get('/stats', 10000).catch(() => null) : null;
  const isPro = Boolean(data?.is_pro);
  const feature = (name) => `<div class="procard">
    <div class="procard__body">
      <h3>${t(`pro.feature.${name}.title`)}</h3>
      <p>${t(`pro.feature.${name}.text`)}</p>
    </div>
  </div>`;

  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <button class="icon-btn" data-act="back" aria-label="${t('common.back')}">${icon('back')}</button>
    <h1 style="font-size:22px;font-weight:700">${t('pro.title')}</h1>
  </div>
  <p class="muted" style="font-size:12.5px;margin:-4px 0 20px">${t('pro.tagline')}</p>

  ${isPro
    ? `<div class="lockcard" style="border-color:rgba(243,169,174,.4)">
        <div class="lockcard__icon" style="color:var(--pink)">${icon('star')}</div>
        <h3>${t('pro.current')}</h3>
        <p>${data?.pro_until ? esc(t('stats.proUntil', { date: data.pro_until.slice(0, 10) })) : t('stats.proForever')}</p>
        <a class="btn btn--ghost btn--sm" href="/estatisticas">${t('stats.view')}</a>
      </div>`
    : ''}

  ${['stats', 'favorites', 'clone', 'badge', 'ads'].map(feature).join('')}

  ${isPro ? '' : `<button class="btn btn--pink btn--block" type="button" disabled style="margin-top:20px;opacity:.6">${t('pro.cta')}</button>
  <p class="muted" style="font-size:10.5px;text-align:center;margin-top:10px">${t('pro.soon')}</p>`}`;
}

/* -------------------------------------------------------------------------- */
/* Ajustes                                                                    */
/* -------------------------------------------------------------------------- */

export async function settings() {
  if (!state.user) { location.assign('/login'); return ''; }
  const u = state.user;
  const active = normalizeLang(u.lang) || getLang();
  return `
  <div class="composer__head" style="padding-top:calc(8px + var(--safe-t))">
    <h1 style="font-size:22px;font-weight:700">${t('settings.title')}</h1>
  </div>
  <div style="display:flex;align-items:center;gap:14px;margin-bottom:22px">
    ${avatar({ ...u, id: u.id }, 'avatar--lg')}
    <div><div style="font-weight:700">${esc(u.username)}</div><div class="muted" style="font-size:11.5px">${esc(u.email || '')}</div></div>
  </div>

  <div class="field">
    <span class="field__label">${t('settings.language')}</span>
    <div class="lang-options" id="lang-options" role="radiogroup" aria-label="${t('settings.language')}">
      ${LANGS.map((lang) => `<button type="button" class="lang-option ${lang.code === active ? 'is-active' : ''}"
        data-lang="${lang.code}" role="radio" aria-checked="${lang.code === active}">
        <span class="lang-option__code">${lang.short}</span>
        <span>${esc(lang.label)}</span>
        ${lang.code === active ? `<span class="lang-option__check">${icon('check')}</span>` : ''}
      </button>`).join('')}
    </div>
    <span class="muted" style="font-size:10.5px">${t('settings.languageHint')}</span>
  </div>

  <form id="settings-form">
    <div class="field">
      <span class="field__label">${t('settings.avatar')}</span>
      <label class="file-pick">
        <input class="sr-only" type="file" name="avatar" accept="image/png,image/jpeg,image/webp" id="avatar-input">
        <span class="btn btn--ghost btn--sm">${icon('plus')} ${t('settings.chooseImage')}</span>
        <span class="file-pick__name" id="avatar-name">${t('common.noFile')}</span>
      </label>
    </div>
    <div class="field">
      <span class="field__label">${t('settings.banner')}</span>
      <label class="file-pick">
        <input class="sr-only" type="file" name="banner" accept="image/png,image/jpeg,image/webp" id="banner-input">
        <span class="btn btn--ghost btn--sm">${icon('plus')} ${t('settings.chooseBanner')}</span>
        <span class="file-pick__name" id="banner-name">${t('common.noFile')}</span>
      </label>
      <span class="muted" style="font-size:10.5px">${t('settings.bannerHint')}</span>
    </div>
    <div class="profile-actions" style="margin:0 0 16px">
      ${state.user.has_avatar ? `<button type="button" class="btn btn--ghost btn--sm" data-act="remove-avatar">${t('settings.removeAvatar')}</button>` : ''}
      ${state.user.has_banner ? `<button type="button" class="btn btn--ghost btn--sm" data-act="remove-banner">${t('settings.removeBanner')}</button>` : ''}
    </div>
    <label class="field"><span class="field__label">${t('settings.bio')}</span>
      <textarea class="textarea" name="bio" maxlength="500" style="min-height:90px" placeholder="${t('settings.bioPlaceholder')}">${esc(u.bio || '')}</textarea>
    </label>
    <label class="field"><span class="field__label">${t('settings.city')}</span>
      <input class="input" name="location" maxlength="100" value="${esc(u.location || '')}" placeholder="${t('settings.cityPlaceholder')}">
    </label>
    <p class="form-error" id="settings-error" hidden></p>
    <button class="btn btn--pink btn--block" type="submit">${t('common.save')}</button>
  </form>
  <a class="btn btn--ghost btn--block" href="/api/export" download style="margin-top:12px">${icon('share')} ${t('settings.exportData')}</a>
  <p class="muted" style="font-size:10px;margin-top:6px;text-align:center">${t('settings.exportHint')}</p>
  <button class="btn btn--ghost btn--block" data-act="logout" style="margin-top:12px">${icon('logout')} ${t('settings.logout')}</button>`;
}

export function bindSettings() {
  const form = $('#settings-form');
  if (!form) return;

  // Troca de idioma: aplica na hora, salva na conta e redesenha a tela.
  $$('#lang-options [data-lang]').forEach((button) => {
    button.addEventListener('click', async () => {
      const code = button.dataset.lang;
      if (code === getLang()) return;
      setLang(code);
      state.user.lang = code;
      try {
        await send('/profile', 'POST', { lang: code });
      } catch (error) {
        toast(error.message);
      }
      // Redesenha só esta tela: o roteador recarregaria a rota inteira.
      const view = $('#view');
      view.innerHTML = await settings();
      hydrateImages(view);
      bindSettings();
    });
  });

  const input = $('#avatar-input');
  input?.addEventListener('change', () => {
    const file = input.files?.[0];
    $('#avatar-name').textContent = file ? file.name : t('common.noFile');
  });
  const bannerInput = $('#banner-input');
  bannerInput?.addEventListener('change', () => {
    const file = bannerInput.files?.[0];
    $('#banner-name').textContent = file ? file.name : t('common.noFile');
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    button.textContent = t('common.saving');
    try {
      for (const [field, endpoint] of [['avatar', '/profile/avatar'], ['banner', '/profile/banner']]) {
        const file = data.get(field);
        if (!file || !file.size) continue;
        if (file.size > 2 * 1024 * 1024) throw new Error(t('error.imageTooBig'));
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
      toast(t('settings.updated'));
      location.assign(`/perfil/${user.id}`);
    } catch (err) {
      const box = $('#settings-error');
      box.textContent = err.message;
      box.hidden = false;
      button.disabled = false;
      button.textContent = t('common.save');
    }
  });
}


export async function connectionsSheet(id, type) {
  const people = await get(`/users/${id}/connections?type=${type}`, 5000);
  const title = type === 'following' ? t('connections.following') : t('connections.followers');
  sheet(`<div class="sheet__head"><h2 class="sheet__title">${title}</h2><button class="icon-btn" data-sheet-close aria-label="${t('common.close')}">${icon('close')}</button></div>
    ${people.length
      ? people.map((person) => personRow(
        person,
        count(person.followers || 0, 'people.follower'),
        'data-sheet-close',
      )).join('')
      : `<p class="muted" style="font-size:12px">${t('connections.empty')}</p>`}`);
}
