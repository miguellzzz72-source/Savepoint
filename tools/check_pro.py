"""Verifica o plano Pro: expiração, limite de favoritos, estatísticas e clonagem."""
import os
import shutil
import sys
import tempfile
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

tmp = os.path.join(tempfile.gettempdir(), 'savepoint-pro-check.db')
for suffix in ('', '-wal', '-shm'):
    if os.path.exists(tmp + suffix):
        os.remove(tmp + suffix)
shutil.copy(os.path.join(ROOT, 'savepoint.db'), tmp)
os.environ['DATABASE_PATH'] = tmp

import db  # noqa: E402
import app as savepoint  # noqa: E402
import blueprints.stats as stats_module  # noqa: E402

savepoint.app.config.update(TESTING=True, SECRET_KEY='check')

failures = []


def check(label, ok, detail=''):
    print(('  ok   ' if ok else '  FALHA ') + label + (f'  [{detail}]' if detail else ''))
    if not ok:
        failures.append(label)


class FakeDate(date):
    """Controla o mês para testar o desbloqueio sazonal."""

    fixed_month = 6

    @classmethod
    def today(cls):
        return date(2026, cls.fixed_month, 15)


def register(client, name):
    client.post('/api/auth/register', json={
        'username': name, 'email': f'{name}@teste.dev', 'password': 'senha12345',
    })
    return client.get('/api/session').get_json()['user']


print('\n1. Esquema e migração')
cols = [r['name'] for r in db.rows('PRAGMA table_info(users)')]
check('coluna plan', 'plan' in cols)
check('coluna pro_until', 'pro_until' in cols)
versions = [r['version'] for r in db.rows('SELECT version FROM schema_migrations ORDER BY version')]
check('migração 0010', '0010_pro_plan' in versions)

print('\n2. Usuário novo nasce grátis')
free = savepoint.app.test_client()
me = register(free, 'pro.gratis')
check('plan=free', me.get('plan') == 'free', str(me.get('plan')))
check('is_pro=false', me.get('is_pro') is False)

print('\n3. Limite de favoritos: 4 no grátis, 8 no Pro')
ids = [r['id'] for r in db.rows('SELECT id FROM films ORDER BY id LIMIT 10')]
for i in range(4):
    free.post(f'/api/favorites/{ids[i]}', json={})
r = free.post(f'/api/favorites/{ids[4]}', json={})
check('5º favorito recusado no grátis', r.status_code == 400, str(r.status_code))
check('mensagem cita 4', '4 favoritos' in (r.get_json() or {}).get('error', ''), (r.get_json() or {}).get('error'))

db.execute("UPDATE users SET plan='pro', pro_until=NULL WHERE username=?", ('pro.gratis',))
check('vira Pro na sessão', free.get('/api/session').get_json()['user']['is_pro'] is True)
for i in range(4, 8):
    r = free.post(f'/api/favorites/{ids[i]}', json={})
    check(f'Pro aceita favorito {i + 1}', r.status_code == 200, str(r.status_code))
r = free.post(f'/api/favorites/{ids[8]}', json={})
check('9º recusado no Pro', r.status_code == 400, str(r.status_code))
check('mensagem cita 8', '8 favoritos' in (r.get_json() or {}).get('error', ''))

print('\n4. Expiração do Pro')
db.execute("UPDATE users SET pro_until='2020-01-01' WHERE username=?", ('pro.gratis',))
check('data no passado desativa', free.get('/api/session').get_json()['user']['is_pro'] is False)
db.execute("UPDATE users SET pro_until='2099-01-01' WHERE username=?", ('pro.gratis',))
check('data no futuro mantém', free.get('/api/session').get_json()['user']['is_pro'] is True)

print('\n5. Estatísticas: bloqueio fora de dezembro')
stats_module.date = FakeDate          # junho
FakeDate.fixed_month = 6
db.execute("UPDATE users SET plan='free', pro_until=NULL WHERE username=?", ('pro.gratis',))
free.post('/api/entries', json={'film_id': ids[0], 'watched': True, 'rating': 5})
data = free.get('/api/stats').get_json()
check('grátis em junho fica bloqueado', data['unlocked'] is False, str(data['unlocked']))
check('não vaza gêneros', data['genres'] == [])
check('totais continuam visíveis', data['totals'].get('games') == 1, str(data['totals'].get('games')))
check('oferece o Pro', data['is_pro'] is False)

print('\n6. Estatísticas: dezembro abre para todos')
FakeDate.fixed_month = 12
data = free.get('/api/stats').get_json()
check('grátis em dezembro desbloqueia', data['unlocked'] is True)
check('sinaliza desbloqueio sazonal', data['unlocked_by_season'] is True)
check('gêneros aparecem', len(data['genres']) >= 1, str(data['genres'][:1]))
check('histórico do diário', isinstance(data['timeline'], list))

print('\n7. Estatísticas: Pro abre sempre')
db.execute("UPDATE users SET plan='pro', pro_until=NULL WHERE username=?", ('pro.gratis',))
FakeDate.fixed_month = 6
data = free.get('/api/stats').get_json()
check('Pro em junho desbloqueado', data['unlocked'] is True)
check('sem marca sazonal', data['unlocked_by_season'] is False)

print('\n7b. Arquétipo e sugestão')
arch = data.get('archetype')
check('arquétipo presente', bool(arch), str(arch))
if arch:
    check('tem chave de arquétipo', bool(arch.get('key')), arch.get('key'))
    check('aponta o gênero dominante', bool(arch.get('genre')), arch.get('genre'))
    check('fatia entre 1 e 100', 1 <= arch.get('share', 0) <= 100, str(arch.get('share')))
    check('chave tem tradução',
          arch.get('key') in ('explorer', 'impulsive', 'wanderer', 'strategist', 'architect',
                              'curious', 'speedster', 'competitor', 'meticulous', 'climber',
                              'fearless'), arch.get('key'))

for_you = data.get('for_you')
check('sugestão presente', bool(for_you), str(for_you and for_you.get('title')))
if for_you:
    check('sugestão tem capa', bool(for_you.get('poster')), str(for_you.get('poster')))
    check('sugestão é do gênero dominante',
          for_you.get('genre') == arch.get('genre'), str(for_you.get('genre')))
    # O ponto do recurso: sugerir algo que a pessoa ainda não registrou.
    jogados = {r['film_id'] for r in db.rows(
        'SELECT film_id FROM entries WHERE user_id=(SELECT id FROM users WHERE username=?)',
        ('pro.gratis',))}
    check('sugestão não está na biblioteca', for_you.get('id') not in jogados, str(for_you.get('id')))

print('\n8. Clonagem de listas')
owner = savepoint.app.test_client()
o = register(owner, 'pro.dono')
owner.post('/api/lists', json={'title': 'Clássicos do dono', 'description': 'lista original', 'public': True})
list_id = owner.get('/api/lists').get_json()[0]['id']
owner.post(f'/api/lists/{list_id}', json={'film_id': ids[0]})
owner.post(f'/api/lists/{list_id}', json={'film_id': ids[1]})

db.execute("UPDATE users SET plan='free', pro_until=NULL WHERE username=?", ('pro.gratis',))
r = free.post(f'/api/lists/{list_id}/clone', json={})
check('grátis não clona', r.status_code == 403, str(r.status_code))

db.execute("UPDATE users SET plan='pro', pro_until=NULL WHERE username=?", ('pro.gratis',))
r = free.post(f'/api/lists/{list_id}/clone', json={})
check('Pro clona', r.status_code == 200, str(r.status_code))
new_id = r.get_json().get('id')
clone = free.get(f'/api/lists/{new_id}').get_json()
check('cópia tem o mesmo número de jogos', len(clone['films']) == 2, str(len(clone['films'])))
check('título marcado como cópia', clone['title'].startswith('Cópia de'), clone['title'])
check('dono é quem clonou', clone['user_id'] == me['id'], f"{clone['user_id']} vs {me['id']}")
r = owner.post(f'/api/lists/{list_id}/clone', json={})
check('dono não clona a própria lista', r.status_code == 400, str(r.status_code))

print('\n9. Anúncio')
anon = savepoint.app.test_client()
check('anônimo recebe anúncio', (anon.get('/api/ad').get_json() or {}).get('ad') is not None)
db.execute("UPDATE users SET plan='free' WHERE username=?", ('pro.gratis',))
check('grátis recebe anúncio', (free.get('/api/ad').get_json() or {}).get('ad') is not None)
db.execute("UPDATE users SET plan='pro', pro_until=NULL WHERE username=?", ('pro.gratis',))
check('Pro não recebe anúncio', (free.get('/api/ad').get_json() or {}).get('ad') is None)

for suffix in ('', '-wal', '-shm'):
    try:
        os.remove(tmp + suffix)
    except OSError:
        pass

print('\n' + ('TUDO CERTO' if not failures else f'{len(failures)} FALHA(S): {failures}'))
sys.exit(1 if failures else 0)
