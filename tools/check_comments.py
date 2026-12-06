"""Confere a crítica aberta e os comentários.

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


def register(name):
    c = client()
    c.post('/api/auth/register', json={
        'username': name,
        'email': f'{name}@teste.dev',
        'password': 'senha12345',
    })
    uid = c.get('/api/session').json['user']['id']
    return c, uid


print('\n1. Contas e uma review pública')
ana, ana_id = register('ana')
bruno, bruno_id = register('bruno')
carla, carla_id = register('carla')

ana.post('/api/entries', json={
    'film_id': 1, 'watched': True, 'rating': 5,
    'review': 'obra prima absoluta', 'public': True,
})
# A lista de reviews é pública; o feed só traria quem bruno segue.
publicas = bruno.get('/api/reviews?film_id=1').json
entry = next((i for i in publicas if i.get('user_id') == ana_id), None)
check('a review de ana aparece entre as públicas', entry is not None)
check('a lista já traz a contagem de comentários', entry and entry.get('comments') == 0,
      entry and entry.get('comments'))
entry_id = entry['id']

print('\n2. Review individual')
r = bruno.get(f'/api/reviews/{entry_id}')
check('bruno abre a review de ana', r.status_code == 200, r.status_code)
item = r.json
check('traz o texto inteiro', item.get('review') == 'obra prima absoluta', item.get('review'))
check('traz o filme', bool(item.get('film_id')), item.get('film_id'))
check('traz a nota', item.get('rating') == 5, item.get('rating'))
check('traz a contagem de comentários', item.get('comments') == 0, item.get('comments'))
check('anônimo também abre', client().get(f'/api/reviews/{entry_id}').status_code == 200)
check('id inexistente dá 404', client().get('/api/reviews/99999').status_code == 404)

print('\n3. Comentar')
r = bruno.post(f'/api/reviews/{entry_id}/comments', json={'body': 'concordo demais'})
check('bruno comenta', r.status_code == 200, r.status_code)
criado = r.json.get('comment') or {}
check('a resposta traz o comentário criado', bool(criado.get('id')), criado)
check('com o autor certo', criado.get('username') == 'bruno', criado.get('username'))
check('com o texto certo', criado.get('body') == 'concordo demais', criado.get('body'))

lista = bruno.get(f'/api/reviews/{entry_id}/comments').json
check('a lista traz 1 comentário', len(lista) == 1, len(lista))
check('a lista traz o nome do autor', lista[0].get('username') == 'bruno', lista[0])
check('a lista traz has_avatar', 'has_avatar' in lista[0], lista[0])
check('a contagem subiu na review', bruno.get(f'/api/reviews/{entry_id}').json['comments'] == 1)

print('\n4. Vários comentários em ordem')
carla.post(f'/api/reviews/{entry_id}/comments', json={'body': 'discordo'})
lista = bruno.get(f'/api/reviews/{entry_id}/comments').json
check('agora são 2', len(lista) == 2, len(lista))
check('ordem é da conversa', [c['username'] for c in lista] == ['bruno', 'carla'],
      [c['username'] for c in lista])
check('a contagem acompanha', bruno.get(f'/api/reviews/{entry_id}').json['comments'] == 2)

print('\n5. Recusas')
r = client().post(f'/api/reviews/{entry_id}/comments', json={'body': 'oi'})
check('anônimo não comenta', r.status_code in (401, 403), r.status_code)
r = bruno.post(f'/api/reviews/{entry_id}/comments', json={'body': '   '})
check('comentário vazio é recusado', r.status_code == 400, r.status_code)
r = bruno.post(f'/api/reviews/{entry_id}/comments', json={'body': 'x' * 1001})
check('acima de 1000 é recusado', r.status_code == 400, r.status_code)
r = bruno.post(f'/api/reviews/{entry_id}/comments', json={'body': 'x' * 1000})
check('exatamente 1000 passa', r.status_code == 200, r.status_code)

print('\n6. Apagar só o próprio')
lista = bruno.get(f'/api/reviews/{entry_id}/comments').json
do_bruno = next(c for c in lista if c['username'] == 'bruno')
da_carla = next(c for c in lista if c['username'] == 'carla')
r = bruno.delete(f'/api/comments/{da_carla["id"]}')
check('bruno não apaga o de carla', r.status_code == 404, r.status_code)
r = bruno.delete(f'/api/comments/{do_bruno["id"]}')
check('bruno apaga o próprio', r.status_code == 200, r.status_code)
lista = bruno.get(f'/api/reviews/{entry_id}/comments').json
# Bruno tem dois comentários (o do limite de 1000 também é dele), então a
# conferência é pelo id apagado, não pelo nome.
check('o comentário apagado sumiu', all(c['id'] != do_bruno['id'] for c in lista),
      [c['id'] for c in lista])
check('o de carla ficou', any(c['username'] == 'carla' for c in lista))
r = client().delete(f'/api/comments/{da_carla["id"]}')
check('anônimo não apaga', r.status_code in (401, 403), r.status_code)

print('\n7. Review privada não vaza')
ana.post('/api/entries', json={
    'film_id': 2, 'watched': True, 'rating': 3,
    'review': 'segredo meu', 'public': False,
})
meu = ana.get('/api/reviews?film_id=2').json
check('ana vê a própria review privada', len(meu) >= 1, meu)
privada_id = meu[0]['id']
check('ana abre a própria privada', ana.get(f'/api/reviews/{privada_id}').status_code == 200)
r = bruno.get(f'/api/reviews/{privada_id}')
check('bruno não abre a privada de ana', r.status_code == 404, r.status_code)
r = bruno.post(f'/api/reviews/{privada_id}/comments', json={'body': 'oi'})
check('bruno não comenta na privada', r.status_code == 404, r.status_code)
r = bruno.get(f'/api/reviews/{privada_id}/comments')
check('bruno não lê os comentários da privada', r.status_code == 404, r.status_code)

print('\n8. Aviso de comentário aponta para a crítica')
notifs = ana.get('/api/notifications').json
comentarios = [n for n in notifs if n['type'] == 'comment']
check('ana foi avisada do comentário', len(comentarios) >= 1, len(comentarios))
check('o aviso traz o entry_id', comentarios[0].get('entry_id') == entry_id,
      comentarios[0].get('entry_id'))

print('\n' + (f'{len(fails)} FALHA(S): {fails}' if fails else 'TUDO CERTO'))
TMP.cleanup()
sys.exit(1 if fails else 0)
