"""Concede ou remove o plano Pro de um usuário.

Enquanto o checkout não existe, é assim que o Pro é liberado — inclusive para
testar as telas. Não há rota HTTP para isso de propósito.

Uso:
    python tools/grant_pro.py joaoteste            # Pro sem prazo
    python tools/grant_pro.py joaoteste --days 30  # Pro por 30 dias
    python tools/grant_pro.py joaoteste --revoke   # volta para o grátis
"""

import argparse
import os
import sys
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import db  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description='Concede plano Pro a um usuário.')
    parser.add_argument('username')
    parser.add_argument('--days', type=int, default=0, help='duração em dias (0 = sem prazo)')
    parser.add_argument('--revoke', action='store_true', help='volta para o plano grátis')
    args = parser.parse_args()

    user = db.one('SELECT id, username, plan, pro_until FROM users WHERE username=?', (args.username,))
    if not user:
        print(f'Usuário não encontrado: {args.username}')
        return 1

    if args.revoke:
        db.execute("UPDATE users SET plan='free', pro_until=NULL WHERE id=?", (user['id'],))
        print(f'{user["username"]}: voltou para o plano grátis.')
        return 0

    until = (date.today() + timedelta(days=args.days)).isoformat() if args.days else None
    db.execute("UPDATE users SET plan='pro', pro_until=? WHERE id=?", (until, user['id']))
    print(f'{user["username"]}: Pro ativo até {until or "sempre"}.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
