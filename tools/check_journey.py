"""Confere a jornada do jogador: status, plataforma, horas e metadados do jogo.

Roda contra um banco temporário: nada aqui toca o savepoint.db de verdade.
"""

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


def login(name='ana'):
    c = app.test_client()
    c.post('/api/auth/register', json={
        'username': name, 'email': f'{name}@teste.dev', 'password': 'senha12345',
    })
    return c, c.get('/api/session').json['user']['id']


def set_entry(c, film_id, **fields):
    return c.post('/api/entries', json={'film_id': film_id, **fields})


def entry_of(c, film_id):
    return c.get(f'/api/films/{film_id}').json.get('entry') or {}


print('\n1. Metadados do jogo existem no catálogo')
ana, ana_id = login('ana')
film = ana.get('/api/films/1').json
for field in ('trailer', 'metacritic', 'hltb_main', 'hltb_extra', 'hltb_complete'):
    check(f'campo {field} na resposta', field in film, film.get(field))
check('metacritic entre 0 e 100', isinstance(film['metacritic'], int) and 0 <= film['metacritic'] <= 100,
      film['metacritic'])
# O trailer vem da busca na Steam (tools/fetch_media.py) e pode faltar num
# banco recém-criado; o que importa é que, quando existe, seja um mp4 servível.
check('trailer é URL de vídeo quando existe',
      film['trailer'] is None or str(film['trailer']).startswith('https://') and str(film['trailer']).endswith('.mp4'),
      film['trailer'])
check('tempos em ordem crescente',
      film['hltb_main'] < film['hltb_extra'] < film['hltb_complete'],
      (film['hltb_main'], film['hltb_extra'], film['hltb_complete']))

print('\n2. Status grava e sincroniza os booleanos antigos')
casos = {
    'playing': (1, 0),
    'completed': (1, 0),
    'mastered': (1, 0),
    'on_hold': (1, 0),
    'dropped': (1, 0),
    'backlog': (0, 1),
}
for status, (watched, watchlist) in casos.items():
    set_entry(ana, 1, status=status)
    e = entry_of(ana, 1)
    check(f'{status}: status gravado', e.get('status') == status, e.get('status'))
    check(f'{status}: watched={watched} watchlist={watchlist}',
          (e.get('watched'), e.get('watchlist')) == (watched, watchlist),
          (e.get('watched'), e.get('watchlist')))

print('\n3. Chamada antiga, só com os booleanos, deriva o status')
set_entry(ana, 2, watched=True)
check('watched=True vira completed', entry_of(ana, 2).get('status') == 'completed',
      entry_of(ana, 2).get('status'))
set_entry(ana, 3, watchlist=True)
check('watchlist=True vira backlog', entry_of(ana, 3).get('status') == 'backlog',
      entry_of(ana, 3).get('status'))
set_entry(ana, 2, watched=False)
check('watched=False limpa o status', entry_of(ana, 2).get('status') is None,
      entry_of(ana, 2).get('status'))

print('\n4. Status inválido é recusado')
r = set_entry(ana, 1, status='terminado')
check('status desconhecido dá 400', r.status_code == 400, r.status_code)
check('status válido continua aceito', set_entry(ana, 1, status='completed').status_code == 200)

print('\n5. Plataforma')
set_entry(ana, 1, platform='  PlayStation 5  ')
check('guarda a plataforma sem espaços nas pontas',
      entry_of(ana, 1).get('platform') == 'PlayStation 5', entry_of(ana, 1).get('platform'))
set_entry(ana, 1, platform='Emulador (RPCS3)')
check('aceita plataforma fora da lista', entry_of(ana, 1).get('platform') == 'Emulador (RPCS3)')
r = set_entry(ana, 1, platform='x' * 41)
check('plataforma longa demais dá 400', r.status_code == 400, r.status_code)
set_entry(ana, 1, platform='   ')
check('plataforma vazia vira nulo', entry_of(ana, 1).get('platform') is None,
      entry_of(ana, 1).get('platform'))

print('\n6. Horas')
set_entry(ana, 1, hours=42.55)
check('arredonda para uma casa', entry_of(ana, 1).get('hours') == 42.5, entry_of(ana, 1).get('hours'))
set_entry(ana, 1, hours=0)
check('zero é aceito', entry_of(ana, 1).get('hours') == 0.0, entry_of(ana, 1).get('hours'))
r = set_entry(ana, 1, hours=-1)
check('hora negativa dá 400', r.status_code == 400, r.status_code)
r = set_entry(ana, 1, hours='muitas')
check('hora não numérica dá 400', r.status_code == 400, r.status_code)
r = set_entry(ana, 1, hours=True)
check('booleano não passa por número', r.status_code == 400, r.status_code)
r = set_entry(ana, 1, hours=200000)
check('hora absurda dá 400', r.status_code == 400, r.status_code)

print('\n7. Data de conclusão só é marcada uma vez')
set_entry(ana, 5, status='completed', watched_date='2020-03-04')
check('data informada é respeitada', entry_of(ana, 5).get('watched_date') == '2020-03-04',
      entry_of(ana, 5).get('watched_date'))
set_entry(ana, 5, status='completed')
check('remarcar não reescreve a data', entry_of(ana, 5).get('watched_date') == '2020-03-04',
      entry_of(ana, 5).get('watched_date'))
set_entry(ana, 6, status='mastered')
hoje = __import__('datetime').date.today().isoformat()
check('platinar sem data usa hoje', entry_of(ana, 6).get('watched_date') == hoje,
      entry_of(ana, 6).get('watched_date'))

print('\n8. Registro pelo diário aceita a jornada')
r = ana.post('/api/diary', json={
    'film_id': 7, 'watched_date': '2026-01-10', 'rating': 5, 'review': 'obra prima',
    'status': 'mastered', 'platform': 'Xbox Series X', 'hours': 88,
})
check('diário aceita os três campos', r.status_code == 200, r.status_code)
e = entry_of(ana, 7)
check('status do diário gravado', e.get('status') == 'mastered', e.get('status'))
check('plataforma do diário gravada', e.get('platform') == 'Xbox Series X', e.get('platform'))
check('horas do diário gravadas', e.get('hours') == 88.0, e.get('hours'))
check('diário continua marcando watched', e.get('watched') == 1)

r = ana.post('/api/diary', json={
    'film_id': 7, 'watched_date': '2026-02-11', 'rating': 5, 'review': 'de novo',
})
check('segundo registro sem plataforma/horas', r.status_code == 200, r.status_code)
e = entry_of(ana, 7)
check('plataforma anterior preservada', e.get('platform') == 'Xbox Series X', e.get('platform'))
check('horas anteriores preservadas', e.get('hours') == 88.0, e.get('hours'))
check('data nova é aplicada', e.get('watched_date') == '2026-02-11', e.get('watched_date'))

r = ana.post('/api/diary', json={
    'film_id': 8, 'watched_date': '2026-02-11', 'status': 'invalido',
})
check('diário recusa status inválido', r.status_code == 400, r.status_code)

print('\n9. Média de horas da comunidade')
bruno, _ = login('bruno')
set_entry(ana, 9, hours=10, status='completed', public=True)
set_entry(bruno, 9, hours=20, status='completed', public=True)
f9 = ana.get('/api/films/9').json
check('média de horas calculada', f9.get('hours_avg') == 15.0, f9.get('hours_avg'))
check('conta os registros', f9.get('hours_count') == 2, f9.get('hours_count'))
set_entry(bruno, 9, hours=20, public=False)
f9 = ana.get('/api/films/9').json
check('registro privado não entra na média', f9.get('hours_avg') == 10.0, f9.get('hours_avg'))

print('\n10. Backlog não conta como jogado')
set_entry(ana, 10, status='backlog')
e = entry_of(ana, 10)
check('backlog fica em quero-jogar', (e.get('watched'), e.get('watchlist')) == (0, 1),
      (e.get('watched'), e.get('watchlist')))
quero = ana.get('/api/entries').json
items = quero.get('items') if isinstance(quero, dict) else quero
ids = [item['film_id'] for item in items]
check('entra na lista do usuário', 10 in ids, ids)

print('\n' + (f'{len(fails)} FALHA(S): {fails}' if fails else 'TUDO CERTO'))
TMP.cleanup()
sys.exit(1 if fails else 0)
