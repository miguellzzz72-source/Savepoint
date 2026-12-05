"""Entrega do casco do SPA e arquivos de instalação."""

from flask import Blueprint, current_app, send_from_directory

from common import err

bp = Blueprint('pages', __name__)


def _send(filename, **kwargs):
    return send_from_directory(current_app.static_folder, filename, **kwargs)


@bp.route('/')
def index():
    return _send('index.html')


@bp.route('/manifest.webmanifest')
def manifest():
    return _send('manifest.webmanifest', mimetype='application/manifest+json')


@bp.route('/service-worker.js')
def service_worker():
    return _send('service-worker.js', mimetype='application/javascript')


@bp.route('/<path:path>')
def spa(path):
    """Qualquer rota de tela devolve o casco; rotas de API continuam 404."""
    if path.startswith('api/'):
        return err('Rota não encontrada.', 404)
    return _send('index.html')
