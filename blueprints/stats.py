"""Estatísticas do diário: o que o plano Pro abre o ano inteiro.

O grátis continua vendo os totais do perfil. As quebras por gênero, estúdio,
ano e o histórico do diário ficam fechadas até dezembro — a ideia é que a
retrospectiva seja um evento anual para quem não assina, e um painel permanente
para quem assina.
"""

from datetime import date

from flask import Blueprint, jsonify

import db
from common import current_user_id, err, favorite_limit, plan_of

bp = Blueprint('stats', __name__)

TOP = 8
TIMELINE_MONTHS = 12

# Arquétipo vem do gênero que a pessoa mais joga. É regra declarada, não
# adivinhação: a tela mostra a conta junto para o resultado fazer sentido.
ARCHETYPES = {
    'RPG': 'explorer',
    'Ação': 'impulsive',
    'Aventura': 'wanderer',
    'Estratégia': 'strategist',
    'Simulação': 'architect',
    'Indie': 'curious',
    'Corrida': 'speedster',
    'Esportes': 'competitor',
    'Esporte': 'competitor',
    'Quebra-cabeça': 'meticulous',
    'Plataforma': 'climber',
    'Terror': 'fearless',
}
DEFAULT_ARCHETYPE = 'wanderer'


def _archetype(genres, total):
    """Gênero dominante vira um rótulo legível, com a fatia que o sustenta."""
    if not genres or not total:
        return None
    top = genres[0]
    key = ARCHETYPES.get(top['label'], DEFAULT_ARCHETYPE)
    share = round((top['count'] / total) * 100)
    return {'key': key, 'genre': top['label'], 'share': share}


def _for_you(genre, user_id):
    """Jogo bem avaliado do gênero favorito que a pessoa ainda não registrou."""
    if not genre:
        return None
    return db.one(
        """SELECT f.id, f.title, f.poster, f.year, f.genre, f.rating
           FROM films f
           WHERE f.genre=? AND f.id NOT IN (SELECT film_id FROM entries WHERE user_id=?)
           ORDER BY f.rating DESC, f.year DESC
           LIMIT 1""",
        (genre, user_id),
    )


def _breakdown(column, user_id, limit=TOP):
    """Conta jogos por uma coluna de `films`, ignorando valores vazios."""
    return db.rows(
        f"""SELECT f.{column} label, count(*) count, round(avg(e.rating),1) avg_rating
            FROM entries e JOIN films f ON f.id=e.film_id
            WHERE e.user_id=? AND e.watched=1 AND f.{column} IS NOT NULL AND f.{column} <> ''
            GROUP BY f.{column}
            ORDER BY count DESC, label ASC
            LIMIT ?""",
        (user_id, limit),
    )


def _decades(user_id):
    rows = db.rows(
        """SELECT (f.year/10)*10 decade, count(*) count
           FROM entries e JOIN films f ON f.id=e.film_id
           WHERE e.user_id=? AND e.watched=1 AND f.year IS NOT NULL AND f.year > 0
           GROUP BY decade ORDER BY decade""",
        (user_id,),
    )
    for row in rows:
        row['decade'] = int(row['decade'])
    return rows


def _ratings(user_id):
    found = {
        row['rating']: row['count']
        for row in db.rows(
            """SELECT rating, count(*) count FROM entries
               WHERE user_id=? AND watched=1 AND rating IS NOT NULL
               GROUP BY rating""",
            (user_id,),
        )
    }
    return [{'rating': n, 'count': found.get(n, 0)} for n in (5, 4, 3, 2, 1)]


def _timeline(user_id):
    rows = db.rows(
        """SELECT substr(COALESCE(watched_date, updated),1,7) month, count(*) count
           FROM entries
           WHERE user_id=? AND watched=1 AND COALESCE(watched_date, updated) IS NOT NULL
           GROUP BY month ORDER BY month DESC LIMIT ?""",
        (user_id, TIMELINE_MONTHS),
    )
    return list(reversed(rows))


def _platforms(user_id):
    """`films.platforms` é uma string separada por ' · '; conta por token."""
    rows = db.rows(
        """SELECT f.platforms FROM entries e JOIN films f ON f.id=e.film_id
           WHERE e.user_id=? AND e.watched=1 AND f.platforms <> ''""",
        (user_id,),
    )
    tally = {}
    for row in rows:
        for name in str(row['platforms']).split(' · '):
            name = name.strip()
            if name:
                tally[name] = tally.get(name, 0) + 1
    ordered = sorted(tally.items(), key=lambda item: (-item[1], item[0]))[:TOP]
    return [{'label': name, 'count': count} for name, count in ordered]


@bp.route('/api/stats')
def stats():
    uid = current_user_id()
    if not uid:
        return err('Entre na sua conta para ver suas estatísticas.', 401)

    row, is_pro = plan_of(uid)
    # Quem não assina ganha a retrospectiva completa em dezembro.
    unlocked_by_season = date.today().month == 12
    unlocked = is_pro or unlocked_by_season

    totals = db.one(
        """SELECT count(CASE WHEN watched=1 THEN 1 END) games,
                  count(CASE WHEN watched=1 AND rating IS NOT NULL THEN 1 END) rated,
                  count(CASE WHEN review <> '' THEN 1 END) reviews,
                  count(CASE WHEN watchlist=1 THEN 1 END) wishlist,
                  round(avg(CASE WHEN watched=1 THEN rating END),1) avg_rating,
                  round(sum(CASE WHEN watched=1 THEN hours END),1) hours,
                  count(CASE WHEN watched=1 AND hours IS NOT NULL THEN 1 END) hours_count,
                  count(CASE WHEN status='mastered' THEN 1 END) mastered,
                  count(CASE WHEN status='dropped' THEN 1 END) dropped,
                  (SELECT count(*) FROM lists WHERE user_id=?) lists,
                  (SELECT count(*) FROM favorites WHERE user_id=?) favorites,
                  count(DISTINCT CASE WHEN watched=1
                        THEN substr(COALESCE(watched_date, updated),1,4) END) years_active
           FROM entries WHERE user_id=?""",
        (uid, uid, uid),
    ) or {}

    payload = {
        'is_pro': is_pro,
        'unlocked': unlocked,
        'unlocked_by_season': unlocked_by_season and not is_pro,
        'plan': row.get('plan') or 'free',
        'pro_until': row.get('pro_until'),
        'favorite_limit': favorite_limit(uid),
        'totals': totals,
        'genres': [],
        'studios': [],
        'decades': [],
        'ratings': [],
        'timeline': [],
        'platforms': [],
        'archetype': None,
        'for_you': None,
    }

    if not unlocked:
        return jsonify(payload)

    payload['genres'] = _breakdown('genre', uid)
    payload['studios'] = _breakdown('director', uid)
    payload['decades'] = _decades(uid)
    payload['ratings'] = _ratings(uid)
    payload['timeline'] = _timeline(uid)
    payload['platforms'] = _platforms(uid)

    archetype = _archetype(payload['genres'], totals.get('games') or 0)
    payload['archetype'] = archetype
    if archetype:
        payload['for_you'] = _for_you(archetype['genre'], uid)

    return jsonify(payload)
