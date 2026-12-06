"""Relações entre pessoas: reviews, curtidas, comentários, seguidores e avisos."""

from flask import Blueprint, jsonify, request, session

import db
from common import auth, current_user_id, data, err, page, paginate, pro_active

bp = Blueprint('social', __name__)

REVIEW_SELECT = """SELECT e.id, e.film_id, e.rating, e.review, e.updated,
       u.id user_id, u.username, u.avatar IS NOT NULL has_avatar,
       f.title, f.poster, f.year,
       (SELECT count(*) FROM likes WHERE entry_id=e.id) likes,
       (SELECT count(*) FROM comments WHERE entry_id=e.id) comments,
       EXISTS(SELECT 1 FROM likes WHERE entry_id=e.id AND user_id=?) liked
FROM entries e JOIN users u ON u.id=e.user_id JOIN films f ON f.id=e.film_id"""


def _visible_review(entry_id, uid):
    return db.one(
        """SELECT id FROM entries WHERE id=? AND length(trim(review))>0
           AND (public=1 OR user_id=?)""",
        (entry_id, uid),
    )


@bp.route('/api/reviews')
def reviews():
    uid = current_user_id()
    film_id = request.args.get('film_id')
    limit, offset = paginate(default=30, maximum=100)

    where = 'WHERE length(trim(e.review))>0 AND (e.public=1 OR e.user_id=?)'
    where_args = [uid]
    if film_id:
        where += ' AND e.film_id=?'
        where_args.append(film_id)

    items = db.rows(
        REVIEW_SELECT + ' ' + where + ' ORDER BY e.updated DESC LIMIT ? OFFSET ?',
        [uid] + where_args + [limit, offset],
    )
    total = db.scalar('SELECT count(*) FROM entries e ' + where, where_args, 0)
    return page(items, total=total)


@bp.route('/api/reviews/<int:entry_id>')
def review_detail(entry_id):
    """Uma review só, para a página da crítica.

    Reaproveita a visibilidade do resto do módulo: review privada de outra
    pessoa responde 404 como se não existisse, em vez de 403 — assim ninguém
    descobre pelo erro que ela existe.
    """
    uid = current_user_id()
    if not _visible_review(entry_id, uid):
        return err('Review não encontrada.', 404)
    item = db.one(REVIEW_SELECT + ' WHERE e.id=?', (uid, entry_id))
    if not item:
        return err('Review não encontrada.', 404)
    return jsonify(item)


@bp.route('/api/likes/<int:entry_id>', methods=['POST'])
@auth
def like(entry_id):
    uid = session['uid']
    if not _visible_review(entry_id, uid):
        return err('Review não encontrada.', 404)

    with db.transaction() as conn:
        found = conn.execute(
            'SELECT 1 FROM likes WHERE user_id=? AND entry_id=?', (uid, entry_id)
        ).fetchone()
        if found:
            conn.execute('DELETE FROM likes WHERE user_id=? AND entry_id=?', (uid, entry_id))
        else:
            conn.execute(
                'INSERT INTO likes(user_id, entry_id, created) VALUES (?,?,CURRENT_TIMESTAMP)',
                (uid, entry_id),
            )
    return jsonify(ok=True)


@bp.route('/api/reviews/<int:entry_id>/comments', methods=['GET', 'POST'])
def review_comments(entry_id):
    uid = current_user_id()
    if not _visible_review(entry_id, uid):
        return err('Review não encontrada.', 404)

    if request.method == 'GET':
        items = db.rows(
            """SELECT c.id, c.body, c.created, u.id user_id, u.username,
                      u.avatar IS NOT NULL has_avatar
               FROM comments c JOIN users u ON u.id=c.user_id
               WHERE c.entry_id=? ORDER BY c.created, c.id""",
            (entry_id,),
        )
        return jsonify(items)

    if not session.get('uid'):
        return err('Entre na sua conta para continuar.', 401)
    body = str(data().get('body', '')).strip()
    if not body or len(body) > 1000:
        return err('Escreva um comentário de até 1000 caracteres.')
    with db.transaction() as conn:
        new_id = conn.execute(
            'INSERT INTO comments(entry_id, user_id, body) VALUES (?,?,?)',
            (entry_id, session['uid'], body),
        ).lastrowid
    # Devolve o comentário criado: o cliente insere na lista sem recarregar e
    # precisa do id real para poder apagá-lo em seguida.
    created = db.one(
        """SELECT c.id, c.body, c.created, u.id user_id, u.username,
                  u.avatar IS NOT NULL has_avatar
           FROM comments c JOIN users u ON u.id=c.user_id WHERE c.id=?""",
        (new_id,),
    )
    return jsonify(ok=True, comment=created)


@bp.route('/api/comments/<int:comment_id>', methods=['DELETE'])
@auth
def delete_comment(comment_id):
    cursor = db.execute('DELETE FROM comments WHERE id=? AND user_id=?', (comment_id, session['uid']))
    if not cursor.rowcount:
        return err('Comentário não encontrado.', 404)
    return jsonify(ok=True)


@bp.route('/api/feed')
@auth
def feed():
    uid = session['uid']
    limit, offset = paginate(default=30, maximum=100)
    items = db.rows(
        """SELECT e.id, e.film_id, e.rating, e.review, e.updated, e.watched, e.watched_date,
                  u.id user_id, u.username, u.avatar IS NOT NULL has_avatar, f.title, f.poster
           FROM entries e JOIN follows fo ON fo.following=e.user_id
           JOIN users u ON u.id=e.user_id JOIN films f ON f.id=e.film_id
           WHERE fo.follower=? AND e.public=1 AND (e.watched=1 OR length(trim(e.review))>0)
           ORDER BY e.updated DESC LIMIT ? OFFSET ?""",
        (uid, limit, offset),
    )
    return page(items)


@bp.route('/api/follow/<int:user_id>', methods=['POST'])
@auth
def follow(user_id):
    uid = session['uid']
    if user_id == uid or not db.one('SELECT id FROM users WHERE id=?', (user_id,)):
        return err('Usuário inválido.')

    with db.transaction() as conn:
        found = conn.execute(
            'SELECT 1 FROM follows WHERE follower=? AND following=?', (uid, user_id)
        ).fetchone()
        if found:
            conn.execute('DELETE FROM follows WHERE follower=? AND following=?', (uid, user_id))
        else:
            conn.execute(
                'INSERT INTO follows(follower, following, created) VALUES (?,?,CURRENT_TIMESTAMP)',
                (uid, user_id),
            )
    return jsonify(ok=True)


@bp.route('/api/users/<int:user_id>/connections')
def connections(user_id):
    if not db.one('SELECT id FROM users WHERE id=?', (user_id,)):
        return err('Usuário não encontrado.', 404)

    # `is_following` por linha é o que permite seguir de dentro da lista, sem
    # abrir cada perfil. Sem sessão, tudo aparece como não seguido.
    uid = current_user_id() or 0
    columns = """u.id, u.username, u.avatar IS NOT NULL has_avatar, u.bio,
                 u.plan, u.pro_until,
                 (SELECT count(*) FROM follows f3 WHERE f3.following=u.id) followers,
                 EXISTS (SELECT 1 FROM follows f2
                         WHERE f2.follower=? AND f2.following=u.id) is_following"""

    if request.args.get('type') == 'following':
        rows = db.rows(
            f"""SELECT {columns} FROM follows f
                JOIN users u ON u.id=f.following
                WHERE f.follower=? ORDER BY u.username LIMIT 100""",
            (uid, user_id),
        )
    else:
        rows = db.rows(
            f"""SELECT {columns} FROM follows f
                JOIN users u ON u.id=f.follower
                WHERE f.following=? ORDER BY u.username LIMIT 100""",
            (uid, user_id),
        )

    for row in rows:
        row['is_following'] = bool(row['is_following'])
        row['is_pro'] = pro_active(row)
        row.pop('plan', None)
        row.pop('pro_until', None)
    return jsonify(rows)


@bp.route('/api/notifications')
@auth
def notifications():
    uid = session['uid']
    items = []

    for row in db.rows(
        """SELECT u.id user_id, u.username, u.avatar IS NOT NULL has_avatar, f.created at
           FROM follows f JOIN users u ON u.id=f.follower
           WHERE f.following=? ORDER BY f.created DESC LIMIT 20""",
        (uid,),
    ):
        items.append(dict(type='follow', **row))

    for row in db.rows(
        """SELECT u.id user_id, u.username, u.avatar IS NOT NULL has_avatar, l.created at,
                  f.id film_id, f.title film_title, e.id entry_id
           FROM likes l JOIN entries e ON e.id=l.entry_id JOIN users u ON u.id=l.user_id
           JOIN films f ON f.id=e.film_id
           WHERE e.user_id=? AND l.user_id!=? ORDER BY l.created DESC LIMIT 20""",
        (uid, uid),
    ):
        items.append(dict(type='like', **row))

    for row in db.rows(
        """SELECT u.id user_id, u.username, u.avatar IS NOT NULL has_avatar, c.created at,
                  f.id film_id, f.title film_title, e.id entry_id
           FROM comments c JOIN entries e ON e.id=c.entry_id JOIN users u ON u.id=c.user_id
           JOIN films f ON f.id=e.film_id
           WHERE e.user_id=? AND c.user_id!=? ORDER BY c.created DESC LIMIT 20""",
        (uid, uid),
    ):
        items.append(dict(type='comment', **row))

    for row in db.rows(
        """SELECT u.id user_id, u.username, u.avatar IS NOT NULL has_avatar, e.updated at,
                  f.id film_id, f.title film_title, e.id entry_id
           FROM entries e JOIN follows fo ON fo.following=e.user_id JOIN users u ON u.id=e.user_id
           JOIN films f ON f.id=e.film_id
           WHERE fo.follower=? AND e.public=1 AND e.watched=1
           ORDER BY e.updated DESC LIMIT 15""",
        (uid,),
    ):
        items.append(dict(type='review', **row))

    items.sort(key=lambda item: item.get('at') or '', reverse=True)
    return jsonify(items[:40])
