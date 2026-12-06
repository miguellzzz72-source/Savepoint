"""Despeja o banco inteiro em JSON legível.

O app guarda tudo num arquivo SQLite só. Se a hospedagem reciclar a instância,
o arquivo volta ao estado publicado — este dump é a rede de segurança: dá para
reler contas, registros e comentários mesmo sem o .db.

    python tools/export_db.py                # grava export/savepoint-<data>.json
    python tools/export_db.py --out backup.json
"""

import argparse
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import db  # noqa: E402

# Ordem que respeita as chaves estrangeiras na hora de reler.
TABELAS = [
    'users',
    'films',
    'entries',
    'diary_sessions',
    'favorites',
    'lists',
    'list_films',
    'list_likes',
    'comments',
    'likes',
    'follows',
    'login_sessions',
    'schema_migrations',
]

# Sem senha, sem hash de sessão: o dump serve para restaurar conteúdo, não
# para vazar credencial.
SEGREDOS = {'password', 'token_hash', 'avatar', 'banner'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db', default=os.environ.get('DATABASE_PATH', 'savepoint.db'))
    parser.add_argument('--out', default=None)
    args = parser.parse_args()

    if not os.path.isfile(args.db):
        print(f'banco não encontrado: {args.db}')
        return 1
    db.configure(args.db)

    dados = {
        'exported_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
        'source': os.path.abspath(args.db),
        'tables': {},
    }
    for tabela in TABELAS:
        try:
            linhas = db.rows(f'SELECT * FROM {tabela}')
        except Exception:
            continue
        limpas = []
        for linha in linhas:
            limpas.append({
                chave: ('(omitido)' if chave in SEGREDOS else valor)
                for chave, valor in linha.items()
            })
        dados['tables'][tabela] = limpas

    destino = args.out
    if not destino:
        os.makedirs('export', exist_ok=True)
        destino = os.path.join('export', f"savepoint-{time.strftime('%Y-%m-%d-%H%M')}.json")

    with open(destino, 'w', encoding='utf-8') as handle:
        json.dump(dados, handle, ensure_ascii=False, indent=2)

    total = sum(len(v) for v in dados['tables'].values())
    print(f'{destino}  ({total} linhas)')
    for tabela, linhas in dados['tables'].items():
        print(f'  {tabela:<20} {len(linhas)}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
