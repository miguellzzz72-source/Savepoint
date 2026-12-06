"""Listas: criação, edição, ordenação e curtidas."""

from flask import Blueprint, jsonify, request, session

import db
from common import auth, current_user_id, data, err, page, paginate, plan_of

bp = Blueprint('lists', __name__)


def _covers(list_id, limit=4):
    return db.rows(
        """SELECT f.poster FROM films f JOIN list_films lf ON lf.film_id=f.id
           WHERE lf.list_id=? ORDER BY lf.position LIMIT ?""",
        (list_id, limit),
    )


@bp.route('/api/lists', methods=['GET', 'POST'])
def lists():
    if request.method == 'GET':
        uid = current_user_id()
        limit, offset = paginate(default=60, maximum=200)
        items = db.rows(
            """SELECT l.*, u.username,
                      (SELECT count(*) FROM list_films WHERE list_id=l.id) count,
                      (SELECT count(*) FROM list_likes WHERE list_id=l.id) likes
               FROM lists l JOIN users u ON u.id=l.user_id
               WHERE l.public=1 OR l.user_id=?
               ORDER BY l.created DESC LIMIT ? OFFSET ?""",
            (uid, limit, offset),
        )
        for item in items:
            item['covers'] = _covers(item['id'])
        return page(items)

    if not session.get('uid'):
        return err('Entre na sua conta para continuar.', 401)
    payload = data()
    title = str(payload.get('title', '')).strip()
    description = str(payload.get('description', '')).strip()
    if not title or len(title) > 100 or len(description) > 1000:
        return err('Informe um título válido.')
    cursor = db.execute(
        'INSERT INTO lists(user_id, title, description, public) VALUES (?,?,?,?)',
        (session['uid'], title, description, int(bool(payload.get('public', True)))),
    )
    return jsonify(id=cursor.lastrowid)


@bp.route('/api/lists/<int:list_id>', methods=['GET', 'POST', 'PATCH', 'DELETE'])
def list_detail(list_id):
    found = db.one(
        'SELECT l.*, u.username FROM lists l JOIN users u ON u.id=l.user_id WHERE l.id=?', (list_id,)
    )
    uid = current_user_id()
    if not found or (not found['public'] and found['user_id'] != uid):
        return err('Lista não encontrada.', 404)

    if request.method == 'GET':
        found['films'] = db.rows(
            """SELECT f.* FROM films f JOIN list_films lf ON lf.film_id=f.id
               WHERE lf.list_id=? ORDER BY lf.position""",
            (list_id,),
        )
        found['likes'] = db.scalar('SELECT count(*) FROM list_likes WHERE list_id=?', (list_id,), 0)
        found['liked'] = bool(
            db.one('SELECT 1 FROM list_likes WHERE list_id=? AND user_id=?', (list_id, uid))
        )
        return jsonify(found)

    if found['user_id'] != uid:
        return err('Sem permissão.', 403)

    if request.method == 'DELETE':
        db.execute('DELETE FROM lists WHERE id=?', (list_id,))
        return jsonify(ok=True)

    if request.method == 'PATCH':
        payload = data()
        title = str(payload.get('title', '')).strip()
        description = str(payload.get('description', '')).strip()
        if not title or len(title) > 100 or len(description) > 1000:
            return err('Informe um título válido.')
        db.execute(
            'UPDATE lists SET title=?, description=?, public=? WHERE id=?',
            (title, description, int(bool(payload.get('public'))), list_id),
        )
        return jsonify(ok=True)

    payload = data()
    if payload.get('order') is not None:
        order = payload['order']
        current = [row['film_id'] for row in db.rows('SELECT film_id FROM list_films WHERE list_id=?', (list_id,))]
        if not isinstance(order, list) or any(type(item) is not int for item in order):
            return err('Ordem inválida.')
        if len(order) != len(current) or set(order) != set(current):
            return err('Ordem inválida.')
        with db.transaction() as conn:
            conn.executemany(
                'UPDATE list_films SET position=? WHERE list_id=? AND film_id=?',
                [(index, list_id, film_id) for index, film_id in enumerate(order)],
            )
        return jsonify(ok=True)

    film_id = payload.get('film_id')
    if type(film_id) is not int or not db.one('SELECT id FROM films WHERE id=?', (film_id,)):
        return err('Jogo não encontrado.', 404)
    if payload.get('remove'):
        db.execute('DELETE FROM list_films WHERE list_id=? AND film_id=?', (list_id, film_id))
    else:
        db.execute(
            """INSERT OR IGNORE INTO list_films(list_id, film_id, position)
               VALUES (?,?, (SELECT COALESCE(MAX(position),0)+1 FROM list_films WHERE list_id=?))""",
            (list_id, film_id, list_id),
        )
    return jsonify(ok=True)


@bp.route('/api/lists/<int:list_id>/like', methods=['POST'])
@auth
def like_list(list_id):
    uid = session['uid']
    if not db.one('SELECT id FROM lists WHERE id=? AND (public=1 OR user_id=?)', (list_id, uid)):
        return err('Lista não encontrada.', 404)

    with db.transaction() as conn:
        found = conn.execute(
            'SELECT 1 FROM list_likes WHERE user_id=? AND list_id=?', (uid, list_id)
        ).fetchone()
        if found:
            conn.execute('DELETE FROM list_likes WHERE user_id=? AND list_id=?', (uid, list_id))
        else:
            conn.execute('INSERT INTO list_likes(user_id, list_id) VALUES (?,?)', (uid, list_id))
    return jsonify(ok=True)


@bp.route('/api/lists/<int:list_id>/clone', methods=['POST'])
@auth
def clone_list(list_id):
    """Copia uma lista pública para a conta de quem clona. Recurso do Pro."""
    uid = session['uid']
    found = db.one('SELECT * FROM lists WHERE id=?', (list_id,))
    if not found or (not found['public'] and found['user_id'] != uid):
        return err('Lista não encontrada.', 404)
    if found['user_id'] == uid:
        return err('Essa lista já é sua.')
    if not plan_of(uid)[1]:
        return err('Clonar listas é um recurso do plano Pro.', 403)

    title = f"Cópia de {found['title']}"[:100]
    with db.transaction() as conn:
        new_id = conn.execute(
            'INSERT INTO lists(user_id, title, description, public) VALUES (?,?,?,1)',
            (uid, title, found['description']),
        ).lastrowid
        conn.execute(
            """INSERT INTO list_films(list_id, film_id, position)
               SELECT ?, film_id, position FROM list_films WHERE list_id=? ORDER BY position""",
            (new_id, list_id),
        )
    return jsonify(id=new_id)
