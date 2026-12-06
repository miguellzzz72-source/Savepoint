"""Confere a ficha técnica: GTA VI no catálogo e o contrato de `details`.

Roda contra um banco temporário (semeado do zero, então o GTA VI vem da
migração 0015) — nada aqui toca o savepoint.db de verdade.
"""

import json
import os
import sys
import tempfile

TMP = tempfile.TemporaryDirectory()
os.environ['DATABASE_PATH'] = os.path.join(TMP.name, 'test.db')

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app as savepoint  # noqa: E402

savepoint.DB = os.environ['DATABASE_PATH']
savepoint.init()
app = savepoint.app

fails = []


def check(label, ok, detail=''):
    print(('  ok   ' if ok else '  FALHA ') + label + (f'  [{detail}]' if detail else ''))
    if not ok:
        fails.append(label)


print('\n1. GTA VI no catálogo')
c = app.test_client()
# O id do GTA VI depende da ordem de inserção (lastrowid), então procura pelo
# título em vez de fixar o id do banco de trabalho.
busca = c.get('/api/films?q=Grand Theft Auto VI').json
achados = busca.get('films', busca) if isinstance(busca, dict) else busca
gta_id = next((f['id'] for f in achados if f.get('title') == 'Grand Theft Auto VI'), None)
check('aparece na busca', gta_id is not None, gta_id)
gta = c.get(f'/api/films/{gta_id}')
check('ficha responde 200', gta.status_code == 200, gta.status_code)
film = gta.json['film'] if 'film' in gta.json else gta.json
check('título', film.get('title') == 'Grand Theft Auto VI', film.get('title'))
check('ano 2026', film.get('year') == 2026, film.get('year'))
check('capa local', film.get('poster') == '/static/posters/gta6.jpg', film.get('poster'))
check('estúdio', film.get('director') == 'Rockstar Games', film.get('director'))
check('plataformas', film.get('platforms') == 'PlayStation 5 · Xbox Series X|S', film.get('platforms'))
check('sinopse em pt-BR', bool(film.get('synopsis')))

print('\n2. Contrato de details')
d = film.get('details') or {}
esperadas = {'genres', 'themes', 'modes', 'perspectives', 'crew', 'releases', 'languages', 'story'}
check('details é objeto', isinstance(d, dict))
check('todas as chaves', esperadas <= set(d), sorted(set(d)))
check('crew tem nome e função', all(p.get('name') and p.get('role') for p in d.get('crew', [])))
check('releases datadas', all(r.get('platform') and r.get('date') for r in d.get('releases', [])))
check('lançamento em 2026-11-19',
      any(r.get('date') == '2026-11-19' for r in d.get('releases', [])),
      [r.get('date') for r in d.get('releases', [])])
idiomas = d.get('languages', [])
check('9 idiomas', len(idiomas) == 9, len(idiomas))
check('inglês dublado', any(l.get('name') == 'Inglês' and l.get('audio') for l in idiomas))
check('todo idioma tem ao menos uma marca',
      all(l.get('audio') or l.get('subs') or l.get('ui') for l in idiomas))
check('história preenchida', len(d.get('story') or '') > 80, len(d.get('story') or ''))

print('\n3. Jogo sem ficha não quebra')
# Um filme do catálogo importado: tem gênero e plataformas, mas nenhum details.
lista = c.get('/api/films?limit=5').json
lista = lista.get('films', lista) if isinstance(lista, dict) else lista
check('lista devolveu filmes', bool(lista), len(lista or []))
if lista:
    check('lista não carrega a ficha', all('details' not in f for f in lista))
    simples = next((f for f in lista if f.get('id') != gta_id), None)
    if simples:
        ficha = c.get(f"/api/films/{simples['id']}").json
        ficha = ficha.get('film', ficha)
        check('details ausente vira objeto vazio', ficha.get('details') == {}, ficha.get('details'))
        check('gênero continua no topo', 'genre' in ficha)
    else:
        check('achou filme sem ficha', False)

print('\n4. JSON serializável')
try:
    json.dumps(film)
    check('ficha serializa', True)
except (TypeError, ValueError) as exc:
    check('ficha serializa', False, exc)

print()
if fails:
    print(f'FALHAS: {len(fails)}')
    for f in fails:
        print('  -', f)
    sys.exit(1)
print('TUDO CERTO')
