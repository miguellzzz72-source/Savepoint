"""Importa jogos da RAWG para o catálogo local, em lotes.

Uso:
    python tools/import_rawg.py --pages 50 --page-size 40
    python tools/import_rawg.py --query "hollow" --pages 2
    python tools/import_rawg.py --pages 10 --ordering -rating --delay 0.5

A importação é idempotente: jogos já presentes (mesmo id remoto) são ignorados.
O progresso é impresso a cada página e o processo pode ser interrompido com
Ctrl+C sem perder o que já foi gravado.
"""

import argparse
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app as savepoint  # noqa: F401  (garante as migrações antes de importar)
import db
from integrations import rawg


def fetch_page(params, attempts=3):
    """Tenta uma página algumas vezes; a RAWG devolve None em falha de rede/cota."""
    for attempt in range(1, attempts + 1):
        response = rawg.request('games', params)
        if response and response.get('results'):
            return response
        if attempt < attempts:
            print(f'  tentativa {attempt} falhou, repetindo…', flush=True)
            time.sleep(2 * attempt)
    return None


def run(pages, page_size, ordering, query, delay, max_games):
    if not rawg.enabled():
        print('RAWG_API_KEY não configurada. Coloque a chave no arquivo .env e tente de novo.')
        return 2

    before = db.scalar('SELECT count(*) FROM films', (), 0)
    imported = 0

    for page in range(1, pages + 1):
        params = {'page': page, 'page_size': page_size}
        if query:
            params['search'] = query
        else:
            params['ordering'] = ordering

        response = fetch_page(params)
        if not response:
            print(f'Página {page}: sem resposta após as tentativas. Encerrando.')
            break

        results = response['results']
        for game in results:
            previous = db.scalar('SELECT count(*) FROM films', (), 0)
            rawg.upsert(game)
            now = db.scalar('SELECT count(*) FROM films', (), 0)
            if now > previous:
                imported += 1

        total = db.scalar('SELECT count(*) FROM films', (), 0)
        print(f'Página {page:>3}/{pages}: {len(results):>2} processados · catálogo {total} '
              f'(+{total - before})', flush=True)

        if max_games and imported >= max_games:
            print(f'Meta de {max_games} jogos novos atingida.')
            break
        time.sleep(delay)

    print(f'Concluído: {before} → {db.scalar("SELECT count(*) FROM films", (), 0)} jogos.')
    return 0


def main():
    parser = argparse.ArgumentParser(description='Importa jogos da RAWG para o SQLite local.')
    parser.add_argument('--pages', type=int, default=50, help='quantidade de páginas (padrão 50 ≈ 2.000 jogos)')
    parser.add_argument('--page-size', type=int, default=40, help='jogos por página (máx. 40)')
    parser.add_argument('--ordering', default='-added', choices=['-added', '-rating', '-released', '-metacritic'])
    parser.add_argument('--query', help='busca específica em vez de listagem')
    parser.add_argument('--delay', type=float, default=0.4, help='pausa entre páginas, em segundos')
    parser.add_argument('--max-games', type=int, default=0, help='parar após N jogos novos (0 = sem limite)')
    args = parser.parse_args()
    return run(
        min(args.pages, 500),
        min(args.page_size, 40),
        args.ordering,
        args.query,
        max(args.delay, 0),
        args.max_games,
    )


if __name__ == '__main__':
    raise SystemExit(main())
