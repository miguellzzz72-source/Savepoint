"""Preenche nota Metacritic e trailer dos jogos a partir da Steam.

A API `appdetails` devolve `metacritic.score` e a lista de vídeos. O Steam não
serve mais mp4 no campo `movies`, mas o endereço antigo
`cdn.cloudflare.steamstatic.com/steam/apps/<movie_id>/movie480.mp4` continua
respondendo — é ele que gravamos em `films.trailer`, para a ficha usar <video>
direto, sem iframe de terceiros.

Jogos fora da Steam (ou delistados, como os GTA clássicos) ficam sem trailer e
a ficha simplesmente não mostra o bloco.

Uso:
    python tools/fetch_media.py                  # tudo que estiver faltando
    python tools/fetch_media.py --limit 200      # lote menor
    python tools/fetch_media.py --only 1,2,3     # ids específicos
    python tools/fetch_media.py --force          # reescreve o que já existe

É idempotente: só grava onde falta, salvo --force.
"""

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app as savepoint  # noqa: F401  (aplica as migrações antes de importar)
import db

UA = {'User-Agent': 'Mozilla/5.0 (compatible; SavepointCatalog/1.0)'}
DETAIL = 'https://store.steampowered.com/api/appdetails?appids={appid}&l=english'
TRAILER = 'https://cdn.cloudflare.steamstatic.com/steam/apps/{movie}/movie480.mp4'
IMPORT_NS = 2000000

# A Steam limita por IP e devolve 429 quando o ritmo aperta. Insistir piora:
# a espera cresce e o lote inteiro fica preso em retentativa.
LIMITED = 'steam limitou (429)'


def appid_of(row):
    """O appid vem do namespace de import ou da URL da capa dos jogos curados."""
    if row['id'] >= IMPORT_NS:
        return row['id'] - IMPORT_NS
    found = re.search(r'/steam/(\d+)/', row['poster'] or '')
    return int(found.group(1)) if found else None


def fetch(appid, attempts=3, delay=0.0):
    """Devolve (dados, motivo). `dados` é None quando não veio nada útil."""
    for attempt in range(attempts):
        if delay:
            time.sleep(delay)
        try:
            request = urllib.request.Request(DETAIL.format(appid=appid), headers=UA)
            with urllib.request.urlopen(request, timeout=20) as response:
                payload = json.load(response)
            node = payload.get(str(appid)) or {}
            return (node.get('data') if node.get('success') else None), None
        except urllib.error.HTTPError as error:
            if error.code == 429:
                # Uma espera longa e uma nova tentativa; se insistir, desiste
                # e o resumo mostra quantos ficaram para a próxima rodada.
                if attempt == 0:
                    time.sleep(20)
                    continue
                return None, LIMITED
            if attempt < attempts - 1:
                time.sleep(1 + attempt)
        except (urllib.error.URLError, TimeoutError, ValueError):
            if attempt < attempts - 1:
                time.sleep(1 + attempt)
    return None, 'steam não respondeu'


def extract(data):
    """Devolve (metacritic, trailer). Qualquer um pode vir nulo."""
    score = (data.get('metacritic') or {}).get('score')
    score = int(score) if isinstance(score, int) and 0 <= score <= 100 else None

    trailer = None
    movies = data.get('movies') or []
    if movies and isinstance(movies[0].get('id'), int):
        trailer = TRAILER.format(movie=movies[0]['id'])
    return score, trailer


def work(row, force, delay=0.0):
    """Só busca. A gravação fica no thread principal: em WAL, várias conexões
    escrevendo ao mesmo tempo perdem a disputa pelo -shm e voltam como banco
    somente-leitura."""
    appid = appid_of(row)
    if not appid:
        return row, None, 'sem appid'

    data, reason = fetch(appid, delay=delay)
    if not data:
        return row, None, reason or 'steam não respondeu'

    score, trailer = extract(data)
    if not score and not trailer:
        return row, None, 'sem nota nem vídeo'

    sets, values = [], []
    if score is not None and (force or not row['metacritic']):
        sets.append('metacritic=?')
        values.append(score)
    if trailer and (force or not row['trailer']):
        sets.append('trailer=?')
        values.append(trailer)

    if not sets:
        return row, None, 'já preenchido'
    return row, (sets, values), 'ok'


def save(row, changes):
    sets, values = changes
    db.execute(f'UPDATE films SET {", ".join(sets)} WHERE id=?', values + [row['id']])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--limit', type=int, default=0)
    parser.add_argument('--only', type=str, default='')
    parser.add_argument('--force', action='store_true')
    parser.add_argument('--workers', type=int, default=4)
    # A Steam limita por IP: com 4 workers e 0,4s de intervalo o ritmo fica
    # perto de 10 req/s, que já é agressivo. Diminua se aparecer 429.
    parser.add_argument('--delay', type=float, default=0.4,
                        help='segundos de espera antes de cada requisição, por worker')
    args = parser.parse_args()

    if args.only:
        ids = [int(part) for part in args.only.split(',') if part.strip()]
        marks = ','.join('?' * len(ids))
        rows = db.rows(f'SELECT * FROM films WHERE id IN ({marks})', ids)
    else:
        rows = db.rows(
            """SELECT * FROM films
               WHERE trailer IS NULL OR metacritic IS NULL
               ORDER BY id"""
        )

    if args.limit:
        rows = rows[: args.limit]

    if not rows:
        print('Nada a fazer: tudo já preenchido.')
        return

    print(f'{len(rows)} jogo(s) na fila...\n')
    counts = {}
    done = 0
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(work, row, args.force, args.delay): row for row in rows}
        for future in as_completed(futures):
            row, changes, reason = future.result()
            counts[reason] = counts.get(reason, 0) + 1
            done += 1
            if changes:
                save(row, changes)
                print(f"  {row['id']:>8}  {row['title'][:34]:<34} atualizado")
            if done % 25 == 0:
                print(f'  ... {done}/{len(rows)}')
                # Ritmo muito alto faz a Steam cortar o lote inteiro; parar
                # cedo é melhor do que terminar com metade em 429.
                if counts.get(LIMITED, 0) > max(10, len(rows) * 0.2):
                    print(f'\nA Steam está limitando ({counts[LIMITED]} recusas). '
                          'Rodando de novo mais tarde, ou com --delay maior, o resto entra.')
                    break

    print('\nResumo:')
    for reason, count in sorted(counts.items(), key=lambda item: -item[1]):
        print(f'  {reason:<20} {count}')


if __name__ == '__main__':
    main()
