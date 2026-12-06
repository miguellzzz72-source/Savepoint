"""Confere a trilogia clássica do GTA e a ausência de repetição entre prateleiras."""
import os
import shutil
import sys
import tempfile
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

tmp = os.path.join(tempfile.gettempdir(), 'savepoint-gta-check.db')
for suffix in ('', '-wal', '-shm'):
    if os.path.exists(tmp + suffix):
        os.remove(tmp + suffix)
shutil.copy(os.path.join(ROOT, 'savepoint.db'), tmp)
os.environ['DATABASE_PATH'] = tmp

import db  # noqa: E402
import app as savepoint  # noqa: E402

savepoint.app.config.update(TESTING=True, SECRET_KEY='check')

failures = []


def check(label, ok, detail=''):
    print(('  ok   ' if ok else '  FALHA ') + label + (f'  [{detail}]' if detail else ''))
    if not ok:
        failures.append(label)


print('\n1. Migração')
versions = [r['version'] for r in db.rows('SELECT version FROM schema_migrations ORDER BY version')]
check('0009_gta_classics registrada', '0009_gta_classics' in versions)
check('banco aponta para a cópia', db.database_path() == tmp)

print('\n2. Trilogia no catálogo')
for title in ('Grand Theft Auto III', 'Grand Theft Auto: Vice City', 'Grand Theft Auto: San Andreas'):
    row = db.one('SELECT id, year, poster, platforms FROM films WHERE title=?', (title,))
    check(f'{title}', bool(row), str(row['year']) if row else 'ausente')
    if row:
        check(f'  capa de {title}', (row['poster'] or '').startswith('/steam/'), row['poster'])
        check(f'  plataformas de {title}', bool(row['platforms']), row['platforms'])

print('\n3. GTA VI entra pela mão, não pelo importador')
# O importador da Steam não pode inventar um jogo que não está lá; o GTA VI
# existe porque foi semeado à mão (migração 0015), com capa local e ficha.
gta = db.rows("SELECT * FROM films WHERE title LIKE '%Grand Theft Auto VI%'")
check('existe exatamente um GTA VI', len(gta) == 1, len(gta))
if gta:
    check('capa local, não da Steam', (gta[0]['poster'] or '').startswith('/static/'), gta[0]['poster'])
    check('tem ficha técnica', bool(gta[0]['details']))

print('\n4. Prateleiras')
c = savepoint.app.test_client()
data = c.get('/api/shelves').get_json()
print('   ' + ' | '.join(f"{s['slug']}({len(s['items'])})" for s in data))

check('prateleira gta existe', any(s['slug'] == 'gta' for s in data))
gta = next((s for s in data if s['slug'] == 'gta'), None)
if gta:
    titles = [i['title'] for i in gta['items']]
    print('   gta:', titles)
    check('gta tem 5 jogos', len(titles) == 5, str(len(titles)))
    check('San Andreas na saga', 'Grand Theft Auto: San Andreas' in titles)
    check('Vice City na saga', 'Grand Theft Auto: Vice City' in titles)
    check('GTA III na saga', 'Grand Theft Auto III' in titles)
    check('GTA V (não o Enhanced)', 'Grand Theft Auto V' in titles)
    check('sem Enhanced duplicado', not any('Enhanced' in t for t in titles))

print('\n5. Repetição entre prateleiras')
todas = [i['title'] for s in data for i in s['items']]
rep = {t: n for t, n in Counter(todas).items() if n > 1}
check('nenhum jogo em duas prateleiras', not rep, str(rep))
print(f'   posições={len(todas)} únicas={len(set(todas))}')

print('\n6. Nenhuma prateleira mirrada')
for s in data:
    check(f"{s['slug']} tem >= 4 itens", len(s['items']) >= 4, str(len(s['items'])))

for suffix in ('', '-wal', '-shm'):
    try:
        os.remove(tmp + suffix)
    except OSError:
        pass

print('\n' + ('TUDO CERTO' if not failures else f'{len(failures)} FALHA(S): {failures}'))
sys.exit(1 if failures else 0)
