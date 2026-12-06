"""Confere seguir, sugestões de pessoas e as listas de conexões.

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


def client():
    return app.test_client()


def register(name, bio=''):
    c = client()
    c.post('/api/auth/register', json={
        'username': name,
        'email': f'{name}@teste.dev',
        'password': 'senha12345',
    })
    uid = c.get('/api/session').json['user']['id']
    if bio:
        c.post('/api/profile', json={'bio': bio})
    return c, uid


print('\n1. Contas de teste')
ana, ana_id = register('ana', 'jogo RPG o dia inteiro')
bruno, bruno_id = register('bruno', 'só corrida')
carla, carla_id = register('carla', '')
check('três contas criadas', all([ana_id, bruno_id, carla_id]), f'{ana_id} {bruno_id} {carla_id}')

# Carla fica sem bio e sem jogo: não deve aparecer nas sugestões.
check('carla tem id', bool(carla_id))

print('\n2. Perfil alheio informa a relação')
perfil = ana.get(f'/api/users/{bruno_id}').json
check('perfil traz is_following', perfil.get('is_following') is False, perfil.get('is_following'))
check('perfil traz follows_you', perfil.get('follows_you') is False, perfil.get('follows_you'))
check('perfil traz contadores', 'followers' in perfil and 'following' in perfil,
      f"{perfil.get('followers')}/{perfil.get('following')}")

print('\n3. Seguir e deixar de seguir')
ana.post(f'/api/follow/{bruno_id}', json={})
perfil = ana.get(f'/api/users/{bruno_id}').json
check('ana passou a seguir bruno', perfil['is_following'] is True)
check('contador de seguidores subiu', perfil['followers'] == 1, perfil['followers'])
check('bruno vê que é seguido', bruno.get(f'/api/users/{bruno_id}').json['followers'] == 1)
check('bruno vê follows_you', bruno.get(f'/api/users/{ana_id}').json['follows_you'] is True)

ana.post(f'/api/follow/{bruno_id}', json={})
perfil = ana.get(f'/api/users/{bruno_id}').json
check('segundo toque desfaz', perfil['is_following'] is False)
check('contador voltou a zero', perfil['followers'] == 0, perfil['followers'])

print('\n4. Não dá para seguir a si mesmo nem id inexistente')
r = ana.post(f'/api/follow/{ana_id}', json={})
check('seguir a si mesmo é recusado', r.status_code == 400, r.status_code)
r = ana.post('/api/follow/99999', json={})
check('id inexistente é recusado', r.status_code == 400, r.status_code)
r = client().post(f'/api/follow/{bruno_id}', json={})
check('sem sessão é recusado', r.status_code in (401, 403), r.status_code)

print('\n5. Lista de conexões com estado por linha')
ana.post(f'/api/follow/{bruno_id}', json={})
bruno.post(f'/api/follow/{ana_id}', json={})
seguidores = ana.get(f'/api/users/{ana_id}/connections?type=followers').json
check('ana tem 1 seguidor', len(seguidores) == 1, len(seguidores))
check('linha diz que ana já segue de volta', seguidores[0].get('is_following') is True,
      seguidores[0])
check('linha traz contador de seguidores', 'followers' in seguidores[0], seguidores[0].get('followers'))
check('linha traz bio', 'bio' in seguidores[0])

seguindo = ana.get(f'/api/users/{ana_id}/connections?type=following').json
check('ana segue 1 pessoa', len(seguindo) == 1, len(seguindo))
check('quem ana segue é bruno', seguindo[0]['username'] == 'bruno', seguindo[0]['username'])

anon = client().get(f'/api/users/{ana_id}/connections?type=followers').json
check('anônimo vê a lista', len(anon) == 1, len(anon))
check('anônimo não aparece como seguidor', anon[0]['is_following'] is False, anon[0].get('is_following'))

print('\n6. Sugestões de pessoas')
sug = ana.get('/api/people').json
nomes = [p['username'] for p in sug]
check('sugestões não incluem a própria ana', 'ana' not in nomes, nomes)
check('sugere bruno (tem bio)', 'bruno' in nomes, nomes)
check('não sugere perfil vazio', 'carla' not in nomes, nomes)
check('sugestão traz is_following', all('is_following' in p for p in sug), sug[:1])
check('bruno aparece como já seguido', next(p for p in sug if p['username'] == 'bruno')['is_following'] is True)
check('quem já sigo vai para o fim', nomes.index('bruno') == len(nomes) - 1, nomes)
check('não vaza plan/pro_until', all('plan' not in p and 'pro_until' not in p for p in sug), sug[:1])
check('traz is_pro', all('is_pro' in p for p in sug), sug[:1])

r = client().get('/api/people')
check('anônimo também recebe sugestões', r.status_code == 200 and len(r.json) >= 1, r.status_code)

print('\n7. Busca acha perfil por nome e por bio')
por_nome = ana.get('/api/search?q=bruno').json['users']
check('acha bruno pelo nome', any(u['username'] == 'bruno' for u in por_nome), por_nome)
por_bio = ana.get('/api/search?q=corrida').json['users']
check('acha bruno pela bio', any(u['username'] == 'bruno' for u in por_bio), por_bio)

print('\n8. Notificação de novo seguidor')
notifs = bruno.get('/api/notifications').json
tipos = [(n['type'], n['username']) for n in notifs]
check('bruno foi notificado por ana', ('follow', 'ana') in tipos, tipos)

print('\n9. Feed usa quem você segue')
ana.post('/api/entries', json={
    'film_id': 1, 'watched': True, 'rating': 5,
    'review': 'obra prima', 'public': True,
})
feed = bruno.get('/api/feed').json
ids = [item.get('user_id') for item in feed] if isinstance(feed, list) else []
check('bruno recebe a review de ana no feed', ana_id in ids, ids)

print('\n' + (f'{len(fails)} FALHA(S): {fails}' if fails else 'TUDO CERTO'))
TMP.cleanup()
sys.exit(1 if fails else 0)
