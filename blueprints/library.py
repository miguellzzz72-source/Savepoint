"""Biblioteca do usuário: coleção, diário, favoritos e foto de perfil."""

import base64
import io
from datetime import date

from flask import Blueprint, Response, jsonify, request, session
from PIL import Image, UnidentifiedImageError

import db
from common import (
    MAX_HOURS, STATUSES, auth, data, err, favorite_limit, page, paginate, sync_status,
)

bp = Blueprint('library', __name__)

ENTRY_FIELDS = [
    'watched', 'watchlist', 'rating', 'review', 'watched_date', 'rewatch', 'public',
    'status', 'platform', 'hours',
]
FLAGS = ['watched', 'watchlist', 'rewatch', 'public']


def _film_exists(film_id):
    return bool(db.one('SELECT id FROM films WHERE id=?', (film_id,)))


# --- validação dos campos da jornada ---------------------------------------- #
# Devolvem (valor_limpo, erro). `None` é sempre um valor aceito: significa
# "não informado" ou "apagar", e não deve virar erro.

def _check_status(value):
    if value is None or value in STATUSES:
        return value, None
    return None, 'Status inválido.'


def _check_platform(value):
    if value is None:
        return None, None
    if not isinstance(value, str) or len(value.strip()) > 40:
        return None, 'Plataforma inválida.'
    return (value.strip() or None), None


def _check_hours(value):
    if value is None:
        return None, None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None, 'Horas inválidas.'
    if not 0 <= value <= MAX_HOURS:
        return None, 'Horas inválidas.'
    return round(float(value), 1), None


@bp.route('/api/entries', methods=['GET', 'POST'])
@auth
def entries():
    uid = session['uid']

    if request.method == 'GET':
        limit, offset = paginate(default=200, maximum=200)
        items = db.rows(
            """SELECT e.*, f.title, f.original, f.poster, f.year, f.genre, f.director
               FROM entries e JOIN films f ON f.id=e.film_id
               WHERE e.user_id=? ORDER BY e.updated DESC LIMIT ? OFFSET ?""",
            (uid, limit, offset),
        )
        return page(items, total=db.scalar('SELECT count(*) FROM entries WHERE user_id=?', (uid,)))

    payload = data()
    film_id = payload.get('film_id')
    if type(film_id) is not int or not _film_exists(film_id):
        return err('Jogo não encontrado.', 404)

    changes = {key: payload[key] for key in ENTRY_FIELDS if key in payload}
    if not changes:
        return err('Nenhuma alteração informada.')
    if 'rating' in changes and changes['rating'] is not None:
        if type(changes['rating']) is not int or not 1 <= changes['rating'] <= 5:
            return err('Nota inválida.')
    if 'review' in changes:
        if not isinstance(changes['review'], str) or len(changes['review']) > 5000:
            return err('Review inválida.')
    for flag in FLAGS:
        if flag in changes:
            changes[flag] = int(bool(changes[flag]))

    if 'status' in changes:
        value, error = _check_status(changes['status'])
        if error:
            return err(error)
        changes['status'] = value
        # Zerar e platinar ganham data de conclusão — mas só na primeira vez:
        # remarcar o status não pode reescrever quando você terminou.
        if value in ('completed', 'mastered') and not changes.get('watched_date'):
            existing = db.one(
                'SELECT watched_date FROM entries WHERE user_id=? AND film_id=?',
                (uid, film_id),
            )
            if not existing or not existing['watched_date']:
                changes['watched_date'] = date.today().isoformat()

    if 'platform' in changes:
        value, error = _check_platform(changes['platform'])
        if error:
            return err(error)
        changes['platform'] = value

    if 'hours' in changes:
        value, error = _check_hours(changes['hours'])
        if error:
            return err(error)
        changes['hours'] = value

    sync_status(changes)

    db.execute('INSERT OR IGNORE INTO entries(user_id, film_id) VALUES (?,?)', (uid, film_id))
    db.execute(
        'UPDATE entries SET ' + ','.join(f'{key}=?' for key in changes) + ', updated=CURRENT_TIMESTAMP '
        'WHERE user_id=? AND film_id=?',
        list(changes.values()) + [uid, film_id],
    )
    return jsonify(ok=True)


@bp.route('/api/library')
@auth
def library():
    """A biblioteca agrupada por status, na ordem da jornada.

    `entries.status` já era gravado, mas nada lia de volta: a pessoa marcava
    "Jogando" e o jogo continuava indistinguível de um zerado. Aqui cada grupo
    vira uma prateleira.
    """
    uid = session['uid']
    rows = db.rows(
        """SELECT e.status, e.platform, e.hours, e.rating, e.updated,
                  f.id, f.title, f.poster, f.year, f.genre
           FROM entries e JOIN films f ON f.id=e.film_id
           WHERE e.user_id=? AND e.status IS NOT NULL
           ORDER BY e.updated DESC""",
        (uid,),
    )

    groups = {}
    for row in rows:
        groups.setdefault(row.pop('status'), []).append(row)

    return jsonify(
        groups=[{'status': status, 'games': groups[status]} for status in STATUSES if status in groups],
        total=len(rows),
    )


@bp.route('/api/diary', methods=['GET', 'POST'])
@auth
def diary():
    uid = session['uid']

    if request.method == 'GET':
        limit, offset = paginate(default=100, maximum=200)
        items = db.rows(
            """SELECT d.*, f.title, f.original, f.poster, f.year, f.genre, f.director
               FROM diary_sessions d JOIN films f ON f.id=d.film_id
               WHERE d.user_id=? ORDER BY d.watched_date DESC, d.id DESC LIMIT ? OFFSET ?""",
            (uid, limit, offset),
        )
        return page(items, total=db.scalar('SELECT count(*) FROM diary_sessions WHERE user_id=?', (uid,)))

    payload = data()
    film_id = payload.get('film_id')
    watched_date = payload.get('watched_date')
    rating = payload.get('rating')
    review = payload.get('review', '')

    if type(film_id) is not int or not _film_exists(film_id):
        return err('Jogo não encontrado.', 404)
    try:
        date.fromisoformat(watched_date)
    except (ValueError, TypeError):
        return err('Informe uma data válida.')
    if rating is not None and (type(rating) is not int or not 1 <= rating <= 5):
        return err('Nota inválida.')
    if not isinstance(review, str) or len(review) > 5000:
        return err('Review inválida.')

    public = int(bool(payload.get('public', True)))
    rewatch = int(bool(payload.get('rewatch', False)))

    # Quem registra pelo diário está, por definição, jogando ou já jogou; sem
    # status explícito o registro entra como "zerado", que é o caso comum.
    status, error = _check_status(payload.get('status', 'completed'))
    if error:
        return err(error)
    platform, error = _check_platform(payload.get('platform'))
    if error:
        return err(error)
    hours, error = _check_hours(payload.get('hours'))
    if error:
        return err(error)

    flags = {'status': status}
    sync_status(flags)

    with db.transaction() as conn:
        conn.execute(
            """INSERT INTO diary_sessions(user_id, film_id, watched_date, rating, review, rewatch, public)
               VALUES (?,?,?,?,?,?,?)""",
            (uid, film_id, watched_date, rating, review, rewatch, public),
        )
        conn.execute('INSERT OR IGNORE INTO entries(user_id, film_id) VALUES (?,?)', (uid, film_id))
        # COALESCE preserva plataforma e horas já registradas quando o novo
        # registro não as informa — registrar de novo não apaga o histórico.
        conn.execute(
            """UPDATE entries SET watched=?, watchlist=?, status=?, watched_date=?,
               rating=?, review=?, rewatch=?, public=?,
               platform=COALESCE(?, platform), hours=COALESCE(?, hours),
               updated=CURRENT_TIMESTAMP WHERE user_id=? AND film_id=?""",
            (flags['watched'], flags['watchlist'], status, watched_date,
             rating, review, rewatch, public, platform, hours, uid, film_id),
        )
    return jsonify(ok=True)


@bp.route('/api/diary/<int:entry_id>', methods=['DELETE', 'PATCH'])
@auth
def remove_diary(entry_id):
    uid = session['uid']
    existing = db.one('SELECT * FROM diary_sessions WHERE id=? AND user_id=?', (entry_id, uid))
    if not existing:
        return err('Registro não encontrado.', 404)

    if request.method == 'DELETE':
        db.execute('DELETE FROM diary_sessions WHERE id=? AND user_id=?', (entry_id, uid))
        return jsonify(ok=True)

    payload = data()
    watched_date = payload.get('watched_date')
    rating = payload.get('rating')
    review = payload.get('review', '')
    try:
        date.fromisoformat(watched_date)
    except (TypeError, ValueError):
        return err('Informe uma data válida.')
    if rating is not None and (type(rating) is not int or not 1 <= rating <= 5):
        return err('Nota inválida.')
    if not isinstance(review, str) or len(review) > 5000:
        return err('Review inválida.')

    rewatch = int(bool(payload.get('rewatch')))
    public = int(bool(payload.get('public', True)))
    with db.transaction() as conn:
        conn.execute(
            """UPDATE diary_sessions SET watched_date=?, rating=?, review=?, rewatch=?, public=?
               WHERE id=? AND user_id=?""",
            (watched_date, rating, review, rewatch, public, entry_id, uid),
        )
        # O resumo do jogo acompanha a jogatina mais recente.
        newest = conn.execute(
            'SELECT id FROM diary_sessions WHERE user_id=? AND film_id=? ORDER BY id DESC LIMIT 1',
            (uid, existing['film_id']),
        ).fetchone()
        if newest and newest['id'] == entry_id:
            conn.execute(
                """UPDATE entries SET watched_date=?, rating=?, review=?, rewatch=?, public=?,
                   updated=CURRENT_TIMESTAMP WHERE user_id=? AND film_id=?""",
                (watched_date, rating, review, rewatch, public, uid, existing['film_id']),
            )
    return jsonify(ok=True)


@bp.route('/api/favorites/<int:film_id>', methods=['POST'])
@auth
def favorite(film_id):
    uid = session['uid']
    if not _film_exists(film_id):
        return err('Jogo não encontrado.', 404)

    with db.transaction() as conn:
        found = conn.execute(
            'SELECT 1 FROM favorites WHERE user_id=? AND film_id=?', (uid, film_id)
        ).fetchone()
        if found:
            conn.execute('DELETE FROM favorites WHERE user_id=? AND film_id=?', (uid, film_id))
        else:
            limit = favorite_limit(uid)
            count = conn.execute('SELECT count(*) FROM favorites WHERE user_id=?', (uid,)).fetchone()[0]
            if count >= limit:
                return err(f'Você pode escolher até {limit} favoritos.')
            conn.execute(
                'INSERT INTO favorites(user_id, film_id, position) VALUES (?,?,?)', (uid, film_id, count)
            )
    return jsonify(ok=True)


@bp.route('/api/users/<int:user_id>/avatar')
def avatar(user_id):
    with db.transaction() as conn:
        row = conn.execute('SELECT avatar FROM users WHERE id=?', (user_id,)).fetchone()
    if not row or not row['avatar']:
        return err('Imagem não encontrada.', 404)
    return Response(
        row['avatar'],
        mimetype='image/jpeg',
        headers={'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff'},
    )


def _decode_image():
    """Valida, redimensiona e devolve a imagem em JPEG."""
    try:
        raw = base64.b64decode(str(data().get('image', '')).split(',')[-1], validate=True)
        if len(raw) > 2 * 1024 * 1024:
            return None, err('A imagem deve ter até 2 MB.')
        with Image.open(io.BytesIO(raw)) as image:
            if image.width * image.height > 25_000_000:
                return None, err('Imagem muito grande.')
            image = image.convert('RGB')
            image.thumbnail((1600, 1600))
            output = io.BytesIO()
            image.save(output, format='JPEG', quality=85, optimize=True)
            return output.getvalue(), None
    except (ValueError, UnidentifiedImageError, OSError, Image.DecompressionBombError):
        return None, err('Escolha uma imagem válida em JPEG, PNG ou WebP.')


@bp.route('/api/users/<int:user_id>/banner')
def banner(user_id):
    row = db.one('SELECT banner FROM users WHERE id=?', (user_id,))
    if not row or not row['banner']:
        return err('Imagem não encontrada.', 404)
    return Response(
        row['banner'],
        mimetype='image/jpeg',
        headers={'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff'},
    )


@bp.route('/api/profile/avatar', methods=['POST', 'DELETE'])
@auth
def update_avatar():
    raw = None
    if request.method == 'POST':
        raw, error = _decode_image()
        if error:
            return error
    db.execute('UPDATE users SET avatar=? WHERE id=?', (raw, session['uid']))
    return jsonify(ok=True)


@bp.route('/api/profile/banner', methods=['POST', 'DELETE'])
@auth
def update_banner():
    raw = None
    if request.method == 'POST':
        raw, error = _decode_image()
        if error:
            return error
    db.execute('UPDATE users SET banner=? WHERE id=?', (raw, session['uid']))
    return jsonify(ok=True)
