"""Integração com a RAWG: busca, detalhe e importação para o catálogo local."""

import json
import os
import time
import urllib.error
import urllib.request
from urllib.parse import urlencode

import db

API = 'https://api.rawg.io/api/'
CACHE_TTL = 1800
_cache = {}


def enabled():
    return bool(os.environ.get('RAWG_API_KEY'))


def _normalize(game):
    """Converte um jogo da RAWG para o formato interno do catálogo."""
    return {
        'id': game.get('id'),
        'title': game.get('name', ''),
        'original_title': game.get('name_original') or game.get('name', ''),
        'release_date': game.get('released') or '',
        'poster_path': game.get('background_image'),
        'backdrop_path': game.get('background_image'),
        'overview': game.get('description_raw') or '',
        'vote_average': (game.get('rating') or 0) * 2,
        'genres': game.get('genres') or [],
        'studios': [item['name'] for item in game.get('developers') or []],
        'platforms': [item.get('platform', {}).get('name', '') for item in game.get('platforms') or []],
    }


def search(query, page_size=8):
    return request('games', {'search': query, 'search_precise': 'true', 'page_size': page_size})


def popular(page_size=8, page=1):
    return request('games', {'ordering': '-added', 'page_size': page_size, 'page': page})


def recent(page_size=8):
    from datetime import date, timedelta

    start = (date.today() - timedelta(days=365)).isoformat()
    return request('games', {'dates': f'{start},{date.today().isoformat()}', 'ordering': '-released', 'page_size': page_size})


def detail(game_id):
    return request(f'games/{game_id}', {})


def request(endpoint, params, timeout=6):
    """GET com cache em memória. Devolve None quando não há chave ou falha."""
    key = os.environ.get('RAWG_API_KEY')
    if not key:
        return None
    query = {'key': key}
    query.update({k: v for k, v in params.items() if v not in (None, '')})
    url = f'{API}{endpoint}?{urlencode(query)}'
    cached = _cache.get(url)
    if cached and time.time() - cached[0] < CACHE_TTL:
        return cached[1]
    try:
        with urllib.request.urlopen(url, timeout=timeout) as response:
            payload = json.load(response)
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None
    result = (
        {'results': [_normalize(item) for item in payload.get('results', [])]}
        if 'results' in payload
        else _normalize(payload)
    )
    _cache[url] = (time.time(), result)
    return result


def upsert(game, remote_id=None):
    """Grava um jogo importado. Ids remotos ficam em um namespace próprio."""
    if not game:
        return None
    game_id = 1000000 + int(remote_id or game['id'])
    existing = db.one('SELECT * FROM films WHERE id=?', (game_id,))
    if existing:
        return existing

    released = game.get('release_date') or ''
    year = int(released[:4]) if released[:4].isdigit() else None
    genres = game.get('genres') or []
    genre = genres[0].get('name') if genres and isinstance(genres[0], dict) else (genres[0] if genres else 'Jogos')
    studios = game.get('studios') or []
    platforms = game.get('platforms') or []

    db.execute(
        """INSERT OR IGNORE INTO films(id, title, original, year, poster, backdrop,
                                       director, genre, runtime, synopsis, rating, platforms)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
        (
            game_id,
            game.get('title') or 'Sem título',
            game.get('original_title') or '',
            year,
            game.get('poster_path'),
            game.get('backdrop_path'),
            ', '.join(studios[:2]),
            genre,
            0,
            game.get('overview') or 'Descrição indisponível.',
            game.get('vote_average') or 0,
            ' · '.join(platforms[:6]),
        ),
    )
    return db.one('SELECT * FROM films WHERE id=?', (game_id,))
