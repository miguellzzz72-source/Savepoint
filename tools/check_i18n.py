"""Verificação ponta a ponta do idioma: migração, sessão e PATCH parcial."""
import os
import shutil
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import db

tmp = os.path.join(tempfile.gettempdir(), 'savepoint-i18n-check.db')
for suffix in ('', '-wal', '-shm'):
    if os.path.exists(tmp + suffix):
        os.remove(tmp + suffix)
shutil.copy(os.path.join(ROOT, 'savepoint.db'), tmp)

# app.py lê DATABASE_PATH por conta própria ao ser importado e reconfigura o
# banco; sem esta variável o script escreveria no banco real.
os.environ['DATABASE_PATH'] = tmp
db.configure(tmp)

import app as savepoint  # noqa: E402

savepoint.app.config.update(TESTING=True, SECRET_KEY='check')

assert db.database_path() == tmp, f'script apontando para {db.database_path()}'

failures = []


def check(label, condition, detail=''):
    print(('  ok   ' if condition else '  FALHA ') + label + (f'  [{detail}]' if detail else ''))
    if not condition:
        failures.append(label)


print('\n1. Esquema')
cols = [r['name'] for r in db.rows('PRAGMA table_info(users)')]
check('coluna users.lang existe', 'lang' in cols, ','.join(cols))
versions = [r['version'] for r in db.rows('SELECT version FROM schema_migrations ORDER BY version')]
check('migração 0008 registrada', '0008_user_language' in versions)

print('\n2. Cadastro grava o idioma escolhido')
c = savepoint.app.test_client()
r = c.post('/api/auth/register', json={
    'username': 'idioma.teste', 'email': 'idioma@teste.dev',
    'password': 'senha12345', 'lang': 'en-US',
})
check('cadastro aceito', r.status_code == 200, str(r.status_code))
r = c.get('/api/session')
user = r.get_json()['user']
check('sessão devolve lang', user.get('lang') == 'en', str(user.get('lang')))
check('variante en-US normalizada para en', user.get('lang') == 'en')

print('\n3. Troca de idioma isolada não apaga o perfil')
c.post('/api/profile', json={'bio': 'Jogo desde 1998', 'location': 'Recife'})
r = c.post('/api/profile', json={'lang': 'pt-BR'})
check('troca aceita', r.status_code == 200, str(r.status_code))
u = c.get('/api/session').get_json()['user']
check('lang virou pt-BR', u.get('lang') == 'pt-BR', str(u.get('lang')))
check('bio preservada', u.get('bio') == 'Jogo desde 1998', repr(u.get('bio')))
check('cidade preservada', u.get('location') == 'Recife', repr(u.get('location')))

print('\n4. Validação')
r = c.post('/api/profile', json={'lang': 'tlh-Klingon'})
check('idioma não suportado recusado', r.status_code == 400, str(r.status_code))
r = c.post('/api/profile', json={'bio': 'x' * 501})
check('bio longa recusada', r.status_code == 400, str(r.status_code))
u = c.get('/api/session').get_json()['user']
check('recusa não alterou o lang', u.get('lang') == 'pt-BR', str(u.get('lang')))

print('\n5. Padrão para quem não escolheu')
c2 = savepoint.app.test_client()
c2.post('/api/auth/register', json={
    'username': 'idioma.padrao', 'email': 'padrao@teste.dev', 'password': 'senha12345',
})
u2 = c2.get('/api/session').get_json()['user']
check('padrão é pt-BR', u2.get('lang') == 'pt-BR', str(u2.get('lang')))

print('\n6. Prateleiras continuam respondendo')
c3 = savepoint.app.test_client()
c3.post('/api/auth/login', json={'login': 'idioma.teste', 'password': 'senha12345'})
shelves = c3.get('/api/shelves').get_json()
check('11 prateleiras', len(shelves) == 11, str(len(shelves)))
slugs = [s['slug'] for s in shelves]
for slug in ('comunidade', 'dois-d', 'adrenalina', 'console', 'gta'):
    check(f'prateleira {slug} presente', slug in slugs)

print('\n7. Favoritos do perfil')
ids = [r['id'] for r in db.rows('SELECT id FROM films ORDER BY id LIMIT 6')]
c4 = savepoint.app.test_client()
c4.post('/api/auth/register', json={
    'username': 'favoritos.teste', 'email': 'fav@teste.dev', 'password': 'senha12345',
})
check('ficha devolve favorite=false', c4.get(f'/api/films/{ids[0]}').get_json().get('favorite') is False)
check('ficha devolve favorites_count', c4.get(f'/api/films/{ids[0]}').get_json().get('favorites_count') == 0)

for i in range(4):
    r = c4.post(f'/api/favorites/{ids[i]}', json={})
    check(f'favoritar jogo {i + 1}', r.status_code == 200, str(r.status_code))

check('ficha marca favorite=true', c4.get(f'/api/films/{ids[0]}').get_json().get('favorite') is True)
check('contador chegou a 4', c4.get(f'/api/films/{ids[0]}').get_json().get('favorites_count') == 4)

r = c4.post(f'/api/favorites/{ids[4]}', json={})
check('quinto favorito recusado', r.status_code == 400, str(r.status_code))

r = c4.post(f'/api/favorites/{ids[0]}', json={})
check('desfavoritar', r.status_code == 200, str(r.status_code))
check('contador voltou a 3', c4.get(f'/api/films/{ids[0]}').get_json().get('favorites_count') == 3)
check('favorite voltou a false', c4.get(f'/api/films/{ids[0]}').get_json().get('favorite') is False)

r = c4.post(f'/api/favorites/{ids[4]}', json={})
check('agora o quinto entra', r.status_code == 200, str(r.status_code))

me = c4.get('/api/session').get_json()['user']
profile = c4.get(f"/api/users/{me['id']}").get_json()
check('perfil lista 4 favoritos', len(profile.get('favorites') or []) == 4, str(len(profile.get('favorites') or [])))

for suffix in ('', '-wal', '-shm'):
    try:
        os.remove(tmp + suffix)
    except OSError:
        pass

print('\n' + ('TUDO CERTO' if not failures else f'{len(failures)} FALHA(S): {failures}'))
sys.exit(1 if failures else 0)
