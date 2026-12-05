"""Importa jogos da RAWG para o catálogo local.

Uso:
    RAWG_API_KEY=... python tools/import_rawg.py --pages 5 --ordering -added
    RAWG_API_KEY=... python tools/import_rawg.py --query "hollow" --pages 1

A importação é idempotente: jogos já presentes (mesmo id remoto) são ignorados.
"""

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app as savepoint  # noqa: F401  (aplicar migrações antes de importar)
import db
from integrations import rawg


def run(pages, page_size, ordering, query):
    if not rawg.enabled():
        print('RAWG_API_KEY não configurada. Defina a variável e tente de novo.')
        return 2

    before = db.scalar('SELECT count(*) FROM films', (), 0)
    for page in range(1, pages + 1):
        params = {'page': page, 'page_size': page_size}
        if query:
            params['search'] = query
        else:
            params['ordering'] = ordering

        response = rawg.request('games', params)
        if not response or not response.get('results'):
            print(f'Página {page}: nada recebido, encerrando.')
            break

        for game in response['results']:
            rawg.upsert(game)
        print(f'Página {page}: {len(response["results"])} jogos processados')

    after = db.scalar('SELECT count(*) FROM films', (), 0)
    print(f'Catálogo: {before} → {after} jogos ({after - before} novos)')
    return 0


def main():
    parser = argparse.ArgumentParser(description='Importa jogos da RAWG para o SQLite local.')
    parser.add_argument('--pages', type=int, default=3, help='quantidade de páginas (padrão 3)')
    parser.add_argument('--page-size', type=int, default=40, help='jogos por página (padrão 40)')
    parser.add_argument('--ordering', default='-added', choices=['-added', '-rating', '-released', '-metacritic'])
    parser.add_argument('--query', help='busca específica em vez de listagem')
    args = parser.parse_args()
    return run(args.pages, args.page_size, args.ordering, args.query)


if __name__ == '__main__':
    raise SystemExit(main())
