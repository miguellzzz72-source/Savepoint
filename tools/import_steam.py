"""Importa jogos do catálogo público da Steam — não exige chave de API.

Fluxo:
  1. busca os jogos mais bem avaliados (search/results, 100 por página);
  2. extrai o appid da URL da capa de cada resultado;
  3. consulta appdetails em paralelo para nome, estúdio, gênero e sinopse;
  4. grava no catálogo local em um namespace próprio (2000000 + appid).

Uso:
    python tools/import_steam.py                 # 2.000 jogos
    python tools/import_steam.py --limit 500     # lote menor
    python tools/import_steam.py --ordering Released_Desc

A importação é idempotente: jogos já gravados são ignorados. Pode ser
interrompida com Ctrl+C sem perder o que já entrou.
"""

import argparse
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app as savepoint  # noqa: F401  (aplica as migrações antes de importar)
import db

UA = {'User-Agent': 'Mozilla/5.0 (compatible; SavepointCatalog/1.0)'}
SEARCH = (
    'https://store.steampowered.com/search/results/?query&start={start}&count=100'
    '&sort_by={ordering}&category1=998&json=1&l=english&cc=us'
)
DETAIL = 'https://store.steampowered.com/api/appdetails?appids={appid}&l=english'
CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}/{filename}'

GENRES = {
    'Action': 'Ação', 'Adventure': 'Aventura', 'RPG': 'RPG', 'Strategy': 'Estratégia',
    'Shooter': 'Tiro', 'Puzzle': 'Puzzle', 'Indie': 'Indie', 'Simulation': 'Simulação',
    'Sports': 'Esportes', 'Racing': 'Corrida', 'Platformer': 'Plataforma',
    'Horror': 'Terror', 'Massively Multiplayer': 'Multijogador', 'Family': 'Família',
    'Casual': 'Casual', 'Educational': 'Educacional', 'Anime': 'Anime',
}


def fetch_json(url, attempts=3):
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as response:
                return json.load(response)
        except (urllib.error.URLError, TimeoutError, ValueError):
            if attempt < attempts - 1:
                time.sleep(1 + attempt)
    return None


def search_appids(pages, ordering, start_page=0):
    found = []
    for page in range(start_page, start_page + pages):
        payload = fetch_json(SEARCH.format(start=page * 100, ordering=ordering))
        items = (payload or {}).get('items') or []
        if not items:
            print(f'Busca: página {page + 1} vazia, encerrando.')
            break
        for item in items:
            match = re.search(r'/apps/(\d+)/', item.get('logo', ''))
            if match:
                found.append(int(match.group(1)))
        print(f'Busca: página {page + 1} → {len(items)} resultados', flush=True)
    return list(dict.fromkeys(found))


def parse_year(value):
    value = value or ''
    for fmt in ('%d %b, %Y', '%b %d, %Y', '%d %B, %Y', '%B %d, %Y'):
        try:
            return datetime.strptime(value, fmt).year
        except ValueError:
            continue
    match = re.search(r'(\d{4})', value)
    return int(match.group(1)) if match else None


def convert(appid, detail):
    if not detail or detail.get('type') != 'game':
        return None
    title = detail.get('name') or f'Jogo {appid}'
    genres = detail.get('genres') or []
    genre = GENRES.get(genres[0].get('description'), genres[0].get('description')) if genres else 'Jogos'
    studio = ', '.join((detail.get('developers') or [])[:2])
    synopsis = re.sub(r'<[^>]+>', ' ', html.unescape(detail.get('short_description') or ''))
    synopsis = ' '.join(synopsis.split())[:1000] or 'Descrição indisponível.'
    metacritic = detail.get('metacritic') or {}
    rating = round((metacritic.get('score') or 0) / 20, 1)
    year = parse_year((detail.get('release_date') or {}).get('date'))

    return (
        2_000_000 + appid,
        title, title, year,
        CDN.format(appid=appid, filename='library_600x900.jpg'),
        CDN.format(appid=appid, filename='library_hero.jpg'),
        studio, genre, 0, synopsis, rating, 'PC',
    )


_CURATED_KEYS = None


def curated_keys():
    """Títulos já cobertos pelo catálogo curado, na forma normalizada.

    A importação não deve reintroduzir "Grand Theft Auto V Enhanced" ao lado
    do "Grand Theft Auto V" curado. Carregado uma vez por execução.
    """
    global _CURATED_KEYS
    if _CURATED_KEYS is None:
        _CURATED_KEYS = {
            db.normalize_title(row['title'])
            for row in db.rows('SELECT title FROM films WHERE id < 100')
        }
    return _CURATED_KEYS


def import_one(appid):
    detail = (fetch_json(DETAIL.format(appid=appid)) or {}).get(str(appid), {})
    if not detail.get('success'):
        return None, False
    row = convert(appid, detail.get('data'))
    if not row:
        return None, False
    existing = db.one('SELECT id FROM films WHERE id=?', (row[0],))
    if existing:
        return appid, False
    if db.normalize_title(row[1]) in curated_keys():
        return appid, False
    db.execute(
        """INSERT OR IGNORE INTO films(id, title, original, year, poster, backdrop,
                                       director, genre, runtime, synopsis, rating, platforms)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
        row,
    )
    return appid, True


def run(limit, pages, ordering, workers, start_page=0):
    before = db.scalar('SELECT count(*) FROM films', (), 0)
    appids = search_appids(pages, ordering, start_page)[:limit]
    print(f'{len(appids)} jogos na fila. Consultando detalhes com {workers} workers…', flush=True)

    new = 0
    failed = 0
    started = time.time()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(import_one, appid): appid for appid in appids}
        for number, future in enumerate(as_completed(futures), 1):
            try:
                _, added = future.result()
                if added:
                    new += 1
            except Exception as error:
                failed += 1
                if failed <= 5:
                    print(f'  falha em {futures[future]}: {str(error)[:80]}', flush=True)
            if number % 200 == 0:
                print(f'  {number}/{len(appids)} processados · {new} novos · '
                      f'{int(time.time() - started)}s', flush=True)

    after = db.scalar('SELECT count(*) FROM films', (), 0)
    print(f'Concluído em {int(time.time() - started)}s: {before} → {after} jogos '
          f'({new} novos, {failed} falhas).')
    return 0


def main():
    parser = argparse.ArgumentParser(description='Importa o catálogo público da Steam (sem chave).')
    parser.add_argument('--limit', type=int, default=2000, help='máximo de jogos a processar')
    parser.add_argument('--pages', type=int, default=20, help='páginas de 100 resultados da busca')
    parser.add_argument('--ordering', default='Reviews_Desc',
                        choices=['Reviews_Desc', 'Released_Desc', 'Name_Asc'])
    parser.add_argument('--workers', type=int, default=4, help='requisições paralelas')
    parser.add_argument('--start-page', type=int, default=0, help='primeira página da busca')
    args = parser.parse_args()
    return run(args.limit, args.pages, args.ordering, max(1, min(args.workers, 8)), max(0, args.start_page))


if __name__ == '__main__':
    raise SystemExit(main())
