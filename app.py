"""Ponto de entrada do Savepoint.

Monta a aplicação, registra os blueprints e mantém os nomes usados por
ferramentas externas (`app`, `DB`, `init`).
"""

import hashlib
import os
import time
from urllib.parse import urlparse

from flask import Flask, jsonify, request, session

import db
from blueprints import auth as auth_routes
from blueprints import ads, catalog, library, lists, pages, profiles, shelves, social, stats

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def load_dotenv():
    """Carrega .env simples (CHAVE=valor) sem dependências externas."""
    path = os.path.join(BASE_DIR, '.env')
    if not os.path.isfile(path):
        return
    with open(path, encoding='utf-8') as handle:
        for line in handle:
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, value = line.split('=', 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"\''))


load_dotenv()

DB = os.environ.get('DATABASE_PATH', os.path.join(BASE_DIR, 'savepoint.db'))

# Domínio do app publicado. O gateway nem sempre repassa X-Forwarded-Host (foi
# o que derrubou cadastro/login depois de uma republicação), e não há .env no
# sandbox. Manter o host conhecido aqui evita depender do proxy para aceitar
# o próprio Origin do navegador. PUBLIC_HOST continua valendo para outros
# domínios, e a checagem continua restrita a estes hosts — nome sufixo
# compartilhado abriria CSRF entre apps no mesmo domínio da plataforma.
PUBLIC_FALLBACK_HOSTS = (
    'wbapp-mpkruhgcvb2r3eebe4lcgf.apps.workbuddy.host',
    'wbapp-t3jy5igp5kdy4cmkrbvsrk.apps.workbuddy.host',
)

DEV_SECRET = 'development-only-change-me'
CSP = (
    "default-src 'self'; "
    "img-src 'self' data: https://cdn.cloudflare.steamstatic.com https://media.rawg.io; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com; "
    "script-src 'self'; "
    # Trailer vem em mp4 direto do CDN da Steam: sem iframe de terceiros.
    "media-src 'self' https://cdn.cloudflare.steamstatic.com https://cdn.akamai.steamstatic.com; "
    "connect-src 'self'; "
    "frame-ancestors 'none'; "
    "base-uri 'self'; "
    "form-action 'self'"
)


def create_app():
    app = Flask(__name__, static_folder=os.path.join(BASE_DIR, 'static'), static_url_path='/static')

    app.secret_key = os.environ.get('SECRET_KEY', DEV_SECRET)
    if os.environ.get('APP_ENV') == 'production' and (
        app.secret_key == DEV_SECRET or len(app.secret_key) < 32
    ):
        raise RuntimeError('Em produção defina SECRET_KEY com pelo menos 32 caracteres.')

    app.config['MAX_CONTENT_LENGTH'] = 3 * 1024 * 1024
    app.config['SESSION_COOKIE_NAME'] = 'savepoint_session'
    app.config.update(
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE='Lax',
        SESSION_COOKIE_SECURE=os.environ.get('COOKIE_SECURE') == '1',
        PERMANENT_SESSION_LIFETIME=30 * 86400,
    )

    for module in (pages, auth_routes, catalog, library, lists, profiles, social, shelves, stats, ads):
        app.register_blueprint(module.bp)

    register_hooks(app)
    return app


def public_hosts(request):
    """Hosts que valem como origem legítima para as mutações.

    Atrás do proxy da hospedagem o `Host` que chega aqui é o interno, enquanto
    o navegador manda o domínio público no `Origin`. Comparar os dois direto
    reprovava todo POST do navegador com "Origem não autorizada". O proxy diz
    o domínio real no `X-Forwarded-Host`; `PUBLIC_HOST` cobre o caso de ele
    não repassar nada.
    """
    hosts = {request.host, *PUBLIC_FALLBACK_HOSTS}
    forwarded = request.headers.get('X-Forwarded-Host', '')
    if forwarded:
        hosts.add(forwarded.split(',')[0].strip())
    for host in os.environ.get('PUBLIC_HOST', '').split(','):
        if host.strip():
            hosts.add(host.strip())
    return {host.lower() for host in hosts if host}


def register_hooks(app):
    @app.before_request
    def protect_mutations():
        # Sessão revogada no servidor derruba o cookie na próxima requisição.
        if session.get('uid'):
            token = session.get('sid', '')
            valid = db.one(
                'SELECT 1 FROM login_sessions WHERE token_hash=? AND user_id=? AND expires>?',
                (hashlib.sha256(token.encode()).hexdigest(), session['uid'], int(time.time())),
            )
            if not valid:
                session.clear()

        if request.path.startswith('/api/') and request.method in ('POST', 'PUT', 'PATCH', 'DELETE'):
            origin = request.headers.get('Origin')
            # Formulário cross-origin é rejeitado; JSON exige preflight.
            if origin and urlparse(origin).netloc.lower() not in public_hosts(request):
                return jsonify(error='Origem não autorizada.'), 403
            if request.method != 'DELETE' and not request.is_json:
                return jsonify(error='Requisição inválida.'), 415

    @app.after_request
    def security_headers(response):
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
        response.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()'
        response.headers['X-Frame-Options'] = 'DENY'
        response.headers['Content-Security-Policy'] = CSP
        if os.environ.get('COOKIE_SECURE') == '1':
            response.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
        return response

    @app.errorhandler(404)
    def not_found(error):
        if request.path.startswith('/api/'):
            return jsonify(error='Rota não encontrada.'), 404
        return error

    @app.errorhandler(500)
    def internal_error(error):
        return jsonify(error='Erro interno. Tente novamente mais tarde.'), 500

    @app.errorhandler(413)
    def too_large(error):
        return jsonify(error='O arquivo enviado é grande demais.'), 413


def init():
    """Configura o banco e aplica as migrações pendentes."""
    db.configure(DB)
    return db.init_db()


app = create_app()
init()


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=int(os.environ.get('PORT', 3000)), debug=False)
