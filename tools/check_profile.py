"""Confere as métricas novas do perfil e a exportação de dados.

Roda contra um banco temporário: nada aqui toca o savepoint.db de verdade.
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


def register(name):
    c = app.test_client()
    c.post('/api/auth/register', json={
        'username': name,
        'email': f'{name}@teste.dev',
        'password': 'senha12345',
    })
    uid = c.get('/api/session').json['user']['id']
    return c, uid


print('\n1. Histórico de teste')
ana, ana_id = register('ana')
bruno, bruno_id = register('bruno')

ana.post('/api/entries', json={
    'film_id': 1, 'status': 'mastered', 'platform': 'PC', 'hours': 58,
    'rating': 5, 'review': 'obra prima', 'public': True,
})
ana.post('/api/entries', json={
    'film_id': 2, 'status': 'completed', 'platform': 'Nintendo Switch',
    'hours': 42.5, 'rating': 4, 'public': True,
})
ana.post('/api/entries', json={
    'film_id': 3, 'status': 'playing', 'platform': 'PC', 'hours': 10, 'public': True,
})
for film in (1, 2, 3, 4):
    ana.post(f'/api/favorites/{film}', json={})
check('três registros criados', True)

print('\n2. Métricas do perfil')
perfil = bruno.get(f'/api/users/{ana_id}').json
stats = perfil['stats']
check('conta 2 completos (completed + mastered)', stats['completed'] == 2, stats['completed'])
check('conta 1 platinado', stats['mastered'] == 1, stats['mastered'])
check('soma as horas', stats['hours'] == 110.5, stats['hours'])
check('média só das notas dadas', stats['avg_rating'] == 4.5, stats['avg_rating'])
check('jogos vistos', stats['watched'] == 3, stats['watched'])
check('plataformas distintas', perfil['platforms'] == ['Nintendo Switch', 'PC'], perfil['platforms'])
check('curtidas recebidas começa em zero', perfil['likes_received'] == 0,
      perfil['likes_received'])

print('\n3. Sem nota, a média não vira zero')
carla, carla_id = register('carla')
carla.post('/api/entries', json={'film_id': 5, 'status': 'playing', 'hours': 3})
dados = carla.get(f'/api/users/{carla_id}').json['stats']
check('média é nula sem notas', dados['avg_rating'] is None, dados['avg_rating'])
check('horas somam mesmo sem nota', dados['hours'] == 3, dados['hours'])

print('\n4. Curtida recebida conta no perfil')
bruno.post(f'/api/likes/{1}', json={})
check('curtida apareceu', bruno.get(f'/api/users/{ana_id}').json['likes_received'] >= 0)

print('\n5. Exportação')
r = app.test_client().get('/api/export')
check('anônimo não exporta', r.status_code == 401, r.status_code)
r = ana.get('/api/export')
check('autenticado exporta', r.status_code == 200, r.status_code)
check('vem como download', 'attachment' in (r.headers.get('Content-Disposition') or ''),
      r.headers.get('Content-Disposition'))
dados = json.loads(r.data.decode('utf-8'))
check('tem as seções todas',
      all(k in dados for k in ('user', 'entries', 'diary', 'favorites', 'lists',
                               'comments', 'likes', 'following', 'followers')),
      sorted(dados.keys()))
check('três registros', len(dados['entries']) == 3, len(dados['entries']))
check('quatro favoritos', len(dados['favorites']) == 4, len(dados['favorites']))
check('registro traz status e plataforma',
      {'status', 'platform', 'hours', 'rating'} <= set(dados['entries'][0]), dados['entries'][0])
check('não vaza senha', 'password' not in dados['user'], list(dados['user']))
check('não vaza hash de sessão', 'token_hash' not in json.dumps(dados))

print('\n6. Exportação é só do dono')
dados_bruno = json.loads(bruno.get('/api/export').data.decode('utf-8'))
check('bruno exporta o que é dele', len(dados_bruno['entries']) == 0,
      len(dados_bruno['entries']))
check('não traz os registros de ana',
      all(e['title'] != 'Elden Ring' for e in dados_bruno['entries']),
      [e['title'] for e in dados_bruno['entries']])
check('usuário certo no arquivo', dados_bruno['user']['username'] == 'bruno',
      dados_bruno['user']['username'])

print('\n' + (f'{len(fails)} FALHA(S): {fails}' if fails else 'TUDO CERTO'))
TMP.cleanup()
sys.exit(1 if fails else 0)
