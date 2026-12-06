"""Catálogo: descoberta, busca e ficha do jogo."""

import json
import re
import sqlite3

from flask import Blueprint, jsonify, request

import db
from common import current_user_id, err, page, paginate
from integrations import rawg

bp = Blueprint('catalog', __name__)


def _fts_query(term):
    """Converte texto livre em consulta FTS com prefixo por palavra."""
    words = re.findall(r'\w+', term)
    return ' '.join(f'{word}*' for word in words)


@bp.route('/api/discover')
def discover():
    uid = current_user_id()
    genres = []
    if uid:
        genres = db.rows(
            """SELECT f.genre, count(*) score FROM films f JOIN entries e ON e.film_id=f.id
               WHERE e.user_id=? AND (e.watched=1 OR e.rating>=4)
               GROUP BY f.genre ORDER BY score DESC LIMIT 3""",
            (uid,),
        )

    recommendations = []
    if genres:
        placeholders = ','.join('?' for _ in genres)
        recommendations = db.rows(
            f"""SELECT f.* FROM films f WHERE f.genre IN ({placeholders})
                AND f.id NOT IN (SELECT film_id FROM entries WHERE user_id=? AND watched=1)
                ORDER BY f.rating DESC LIMIT 5""",
            [item['genre'] for item in genres] + [uid],
        )

    trending = db.rows(
        """SELECT f.*, count(e.id) activity FROM films f JOIN entries e ON e.film_id=f.id
           WHERE e.public=1 AND e.watched=1 GROUP BY f.id ORDER BY activity DESC, f.id LIMIT 5"""
    )

    popular, recent = [], []
    if rawg.enabled():
        for target, response in ((popular, rawg.popular(5)), (recent, rawg.recent(5))):
            for game in (response or {}).get('results', [])[:5]:
                film = rawg.upsert(game)
                if film:
                    target.append(film)

    return jsonify(recommendations=recommendations, trending=trending, popular=popular, recent=recent)


@bp.route('/api/genres')
def genres():
    """Gêneros presentes no catálogo, com contagem, para os filtros da interface."""
    return jsonify(db.rows(
        """SELECT genre, count(*) count FROM films
           WHERE genre IS NOT NULL AND genre != ''
           GROUP BY genre ORDER BY count DESC, genre LIMIT 100"""
    ))


@bp.route('/api/films')
def films():
    term = request.args.get('q', '').strip()
    genre = request.args.get('genre', '')
    limit, offset = paginate(default=200, maximum=200)

    sql = 'SELECT f.* FROM films f'
    args = []
    where = []

    if term:
        match = _fts_query(term)
        if match:
            sql += ' WHERE f.id IN (SELECT rowid FROM films_fts WHERE films_fts MATCH ?)'
            args.append(match)
        else:
            sql += ' WHERE (f.title LIKE ? OR f.original LIKE ? OR f.director LIKE ?)'
            args += [f'%{term}%'] * 3
    else:
        sql += ' WHERE 1=1'

    if genre:
        sql += ' AND f.genre=?'
        args.append(genre)

    try:
        local = db.rows(sql + ' ORDER BY f.id LIMIT ? OFFSET ?', args + [limit, offset])
    except sqlite3.OperationalError:
        # Sem FTS5 (ou consulta inválida): busca simples por LIKE.
        local = db.rows(
            'SELECT * FROM films WHERE (title LIKE ? OR original LIKE ? OR director LIKE ?)'
            + (' AND genre=?' if genre else '') + ' ORDER BY id LIMIT ? OFFSET ?',
            [f'%{term}%'] * 3 + ([genre] if genre else []) + [limit, offset],
        )

    if term and rawg.enabled():
        response = rawg.search(term)
        if response:
            known = {film['original'].lower() for film in local if film['original']}
            for game in response.get('results', [])[:8]:
                if (game.get('original_title') or '').lower() in known:
                    continue
                film = rawg.upsert(game)
                if film and (not genre or film['genre'] == genre):
                    local.append(film)

    # O cartão não usa a ficha técnica, e ela viajaria como string crua em cada
    # item da lista. Quem quer a ficha pede a ficha do jogo, que faz o parse.
    for item in local:
        item.pop('details', None)

    return page(local)


@bp.route('/api/films/<int:film_id>')
def film(film_id):
    found = db.one('SELECT * FROM films WHERE id=?', (film_id,))
    if not found:
        return err('Jogo não encontrado.', 404)

    uid = current_user_id()
    found['platforms'] = found.get('platforms') or ''
    # A ficha da aba "Detalhes" viaja como JSON; o cliente quer objeto, não
    # string. JSON quebrado não pode derrubar a página inteira.
    try:
        found['details'] = json.loads(found.get('details') or '{}')
    except (TypeError, ValueError):
        found['details'] = {}
    found['entry'] = db.one('SELECT * FROM entries WHERE film_id=? AND user_id=?', (film_id, uid))
    found['favorite'] = bool(db.one('SELECT 1 FROM favorites WHERE film_id=? AND user_id=?', (film_id, uid)))
    # O perfil mostra no máximo quatro; o cliente avisa antes de esbarrar no limite.
    found['favorites_count'] = db.scalar('SELECT count(*) FROM favorites WHERE user_id=?', (uid,), 0)
    found['community'] = db.one(
        'SELECT count(rating) n, round(avg(rating),1) avg FROM entries WHERE film_id=? AND public=1',
        (film_id,),
    )
    found['distribution'] = db.rows(
        """SELECT rating, count(*) count FROM entries
           WHERE film_id=? AND public=1 AND rating IS NOT NULL GROUP BY rating ORDER BY rating""",
        (film_id,),
    )
    # Média das horas que as pessoas realmente registraram — essa é medida,
    # não estimada, e fica ao lado do tempo de referência.
    hours_row = db.one(
        """SELECT count(*) n, round(avg(hours),1) avg FROM entries
           WHERE film_id=? AND public=1 AND hours IS NOT NULL""",
        (film_id,),
    ) or {}
    found['hours_avg'] = hours_row.get('avg')
    found['hours_count'] = hours_row.get('n') or 0
    found['watched_by'] = db.rows(
        """SELECT u.id, u.username, u.avatar IS NOT NULL has_avatar
           FROM entries e JOIN users u ON u.id=e.user_id
           WHERE e.film_id=? AND e.watched=1 AND e.public=1
           ORDER BY e.updated DESC LIMIT 8""",
        (film_id,),
    )
    found['related'] = db.rows(
        'SELECT * FROM films WHERE genre=? AND id!=? ORDER BY id LIMIT 5', (found['genre'], film_id)
    )
    found['lists'] = db.rows(
        """SELECT l.id, l.title, u.username FROM lists l
           JOIN list_films lf ON lf.list_id=l.id JOIN users u ON u.id=l.user_id
           WHERE lf.film_id=? AND l.public=1 ORDER BY l.created DESC LIMIT 6""",
        (film_id,),
    )

    found['genres'] = [found['genre']] if found['genre'] else []
    found['cast'] = []
    found['countries'] = []
    found['languages'] = []

    # Jogos importados completam estúdio, plataformas e descrição quando faltam.
    if film_id >= 1000000:
        detail = rawg.detail(film_id - 1000000)
        if detail:
            found['genres'] = [item['name'] for item in detail.get('genres', [])] or found['genres']
            found['platforms'] = ' · '.join(detail.get('platforms', [])[:6]) or found['platforms']
            found['director'] = ', '.join(detail.get('studios', [])[:2]) or found['director']
            found['synopsis'] = detail.get('overview') or found['synopsis']

    return jsonify(found)
