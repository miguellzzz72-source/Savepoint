"""Perfil público, edição de perfil e busca unificada."""

from flask import Blueprint, jsonify, request, session

import db
from common import auth, current_user_id, data, err, normalize_language
from blueprints.social import REVIEW_SELECT

bp = Blueprint('profiles', __name__)


@bp.route('/api/users/<int:user_id>')
def profile(user_id):
    uid = current_user_id()
    user = db.one(
        'SELECT id, username, bio, location, created, avatar IS NOT NULL has_avatar, banner IS NOT NULL has_banner FROM users WHERE id=?',
        (user_id,),
    )
    if not user:
        return err('Usuário não encontrado.', 404)

    user['stats'] = db.one(
        """SELECT count(CASE WHEN watched=1 THEN 1 END) watched,
                  count(CASE WHEN review != '' THEN 1 END) reviews,
                  count(CASE WHEN watchlist=1 THEN 1 END) watchlist,
                  (SELECT count(*) FROM lists WHERE user_id=?) lists,
                  count(CASE WHEN watched=1
                             AND substr(COALESCE(watched_date, updated),1,4)=strftime('%Y','now')
                             THEN 1 END) this_year
           FROM entries WHERE user_id=? AND (public=1 OR user_id=?)""",
        (user_id, user_id, uid),
    )
    user['followers'] = db.scalar('SELECT count(*) FROM follows WHERE following=?', (user_id,), 0)
    user['following'] = db.scalar('SELECT count(*) FROM follows WHERE follower=?', (user_id,), 0)
    user['is_following'] = bool(
        db.one('SELECT 1 FROM follows WHERE follower=? AND following=?', (uid, user_id))
    )

    user['recent'] = db.rows(
        """SELECT f.*, e.rating user_rating, e.watched_date
           FROM films f JOIN entries e ON e.film_id=f.id
           WHERE e.user_id=? AND e.watched=1 AND (e.public=1 OR e.user_id=?)
           ORDER BY e.updated DESC LIMIT 8""",
        (user_id, uid),
    )
    user['public_diary'] = db.rows(
        """SELECT d.watched_date, d.rating, d.rewatch, f.id, f.title, f.poster
           FROM diary_sessions d JOIN films f ON f.id=d.film_id
           WHERE d.user_id=? AND (d.public=1 OR d.user_id=?)
           ORDER BY d.watched_date DESC, d.id DESC LIMIT 8""",
        (user_id, uid),
    )
    user['public_watchlist'] = db.rows(
        """SELECT f.* FROM entries e JOIN films f ON f.id=e.film_id
           WHERE e.user_id=? AND e.watchlist=1 AND (e.public=1 OR e.user_id=?)
           ORDER BY e.updated DESC LIMIT 8""",
        (user_id, uid),
    )
    user['favorites'] = db.rows(
        """SELECT f.* FROM films f JOIN favorites x ON x.film_id=f.id
           WHERE x.user_id=? ORDER BY x.position""",
        (user_id,),
    )
    user['lists'] = db.rows(
        'SELECT id, title, description, public FROM lists WHERE user_id=? AND (public=1 OR user_id=?) ORDER BY created DESC LIMIT 8',
        (user_id, uid),
    )
    user['reviews'] = db.rows(
        REVIEW_SELECT
        + """ WHERE e.user_id=? AND length(trim(e.review))>0 AND (e.public=1 OR e.user_id=?)
              ORDER BY e.updated DESC LIMIT 8""",
        (uid, user_id, uid),
    )
    return jsonify(user)


@bp.route('/api/profile', methods=['POST'])
@auth
def update_profile():
    """Atualiza só os campos enviados.

    A troca de idioma manda apenas `lang`, então um PATCH parcial evita que
    a biografia e a cidade sejam apagadas por omissão.
    """
    payload = data()
    fields = []
    values = []

    if 'bio' in payload:
        bio = str(payload.get('bio') or '').strip()
        if len(bio) > 500:
            return err('Texto muito longo.')
        fields.append('bio=?')
        values.append(bio)

    if 'location' in payload:
        location = str(payload.get('location') or '').strip()
        if len(location) > 100:
            return err('Texto muito longo.')
        fields.append('location=?')
        values.append(location)

    if 'lang' in payload:
        lang = normalize_language(payload.get('lang'))
        if not lang:
            return err('Idioma não suportado.')
        fields.append('lang=?')
        values.append(lang)

    if not fields:
        return jsonify(ok=True)

    values.append(session['uid'])
    db.execute(f'UPDATE users SET {", ".join(fields)} WHERE id=?', tuple(values))
    return jsonify(ok=True, lang=normalize_language(payload.get('lang')) if 'lang' in payload else None)


@bp.route('/api/search')
def search():
    term = request.args.get('q', '').strip()
    if not term:
        return jsonify(users=[], lists=[], films=[])
    like = f'%{term}%'
    return jsonify(
        users=db.rows(
            'SELECT id, username, avatar IS NOT NULL has_avatar FROM users WHERE username LIKE ? LIMIT 10',
            (like,),
        ),
        lists=db.rows(
            'SELECT id, title FROM lists WHERE public=1 AND title LIKE ? LIMIT 10', (like,)
        ),
        films=db.rows(
            'SELECT id, title, poster, year FROM films WHERE title LIKE ? OR original LIKE ? LIMIT 10',
            (like, like),
        ),
    )
