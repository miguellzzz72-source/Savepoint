"""Peças compartilhadas pelas rotas: sessão, validação, limites e paginação."""

import hashlib
import secrets
import time
from contextlib import closing
from datetime import date
from functools import wraps

from flask import jsonify, request, session

import db


def auth(fn):
    """Exige sessão válida; devolve 401 em JSON."""
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not session.get('uid'):
            return jsonify(error='Entre na sua conta para continuar.'), 401
        return fn(*args, **kwargs)

    return wrapper


def data():
    payload = request.get_json(silent=True)
    return payload if isinstance(payload, dict) else {}


def err(message, code=400):
    return jsonify(error=message), code


def current_user_id():
    return session.get('uid', 0)


def create_login(user_id):
    """Cria sessão revogável no servidor e amarra o cookie a ela."""
    token = secrets.token_urlsafe(32)
    db.execute(
        'INSERT INTO login_sessions(token_hash, user_id, expires) VALUES (?,?,?)',
        (hashlib.sha256(token.encode()).hexdigest(), user_id, int(time.time()) + 30 * 86400),
    )
    session.clear()
    session['uid'] = user_id
    session['sid'] = token
    session.permanent = True


def throttle(action, limit, window):
    """Limite simples por IP para ações sensíveis."""
    ip = request.remote_addr or 'unknown'
    now = int(time.time())
    with closing(db.connect()) as conn:
        conn.execute('DELETE FROM auth_attempts WHERE created < ?', (now - 86400,))
        count = conn.execute(
            'SELECT count(*) FROM auth_attempts WHERE ip=? AND action=? AND created > ?',
            (ip, action, now - window),
        ).fetchone()[0]
        if count >= limit:
            conn.commit()
            return False
        conn.execute('INSERT INTO auth_attempts(ip, action, created) VALUES (?,?,?)', (ip, action, now))
        conn.commit()
    return True


def paginate(default=20, maximum=50):
    """Lê `limit`/`offset` da query string com teto."""
    try:
        limit = int(request.args.get('limit', default))
    except (TypeError, ValueError):
        limit = default
    try:
        offset = int(request.args.get('offset', 0))
    except (TypeError, ValueError):
        offset = 0
    return max(1, min(limit, maximum)), max(0, offset)


def page(items, total=None):
    """Resposta de lista com o total no cabeçalho, para o cliente paginar."""
    response = jsonify(items)
    if total is not None:
        response.headers['X-Total-Count'] = str(total)
    return response


# Idiomas que a interface sabe renderizar. Ver static/js/i18n.js.
LANGUAGES = ('pt-BR', 'en')
DEFAULT_LANGUAGE = 'pt-BR'


def normalize_language(value):
    """Aceita 'pt', 'pt-br', 'en-US' e devolve um código suportado ou None."""
    raw = str(value or '').strip().lower()
    if not raw:
        return None
    if raw.startswith('pt'):
        return 'pt-BR'
    if raw.startswith('en'):
        return 'en'
    return None


# --------------------------------------------------------------------------- #
# Plano Pro                                                                   #
# --------------------------------------------------------------------------- #

# Favoritos: 4 na grade do perfil. Pro dobra para duas fileiras cheias.
FAVORITES_FREE = 4
FAVORITES_PRO = 8


def pro_active(row):
    """Pro vale enquanto `pro_until` não vence. Sem data = sem prazo."""
    if not row or row.get('plan') != 'pro':
        return False
    until = row.get('pro_until')
    if not until:
        return True
    return str(until)[:10] >= date.today().isoformat()


def plan_of(user_id):
    """Devolve (linha do plano, se o Pro está valendo agora)."""
    row = db.one('SELECT plan, pro_until FROM users WHERE id=?', (user_id,)) or {}
    return row, pro_active(row)


def favorite_limit(user_id):
    return FAVORITES_PRO if plan_of(user_id)[1] else FAVORITES_FREE


# --------------------------------------------------------------------------- #
# Jornada do jogador                                                          #
# --------------------------------------------------------------------------- #

# O registro nasceu como dois booleanos. Estes seis estados são a leitura que
# falta: "abandonado" não é "não jogado", e "platinado" não é "zerado".
#
# A ordem é a da jornada e é a mesma usada pela interface (STATUS_ORDER em
# screens.js): pausar fica antes de abandonar porque está mais perto de jogar.
STATUSES = ('playing', 'completed', 'mastered', 'on_hold', 'dropped', 'backlog')

# `backlog` é o único que ainda não foi jogado; os outros cinco contam como
# jogados em prateleiras, estatísticas e feed.
PLAYED_STATUSES = tuple(s for s in STATUSES if s != 'backlog')

MAX_HOURS = 100000


def sync_status(changes):
    """Mantém `status` e os dois booleanos coerentes, nos dois sentidos.

    Prateleiras, estatísticas e feed já consultam `watched`/`watchlist`, então
    as colunas antigas continuam sendo escritas — só não são mais a verdade.
    """
    if 'status' in changes:
        if changes['status'] == 'backlog':
            changes['watchlist'], changes['watched'] = 1, 0
        else:
            changes['watched'], changes['watchlist'] = 1, 0
        return

    # Chamada antiga, só com os booleanos: deriva o status equivalente.
    if changes.get('watched') == 1:
        changes['status'] = 'completed'
    elif changes.get('watchlist') == 1:
        changes['status'] = 'backlog'
    elif changes.get('watched') == 0:
        changes['status'] = None
