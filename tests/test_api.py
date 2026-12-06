import os, sys, tempfile, unittest
from unittest.mock import patch
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import app as savepoint
from integrations import rawg as rawg_module

class SavepointTest(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory(); savepoint.DB=os.path.join(self.tmp.name,'test.db');savepoint.init()
  self.a=savepoint.app.test_client();self.b=savepoint.app.test_client()
  self.uid1=self.post(self.a,'/api/auth/register',{'username':'alice','email':'alice@example.com','password':'password123'})
  self.user1=self.a.get('/api/session').json['user']['id']
  self.post(self.b,'/api/auth/register',{'username':'bruno','email':'bruno@example.com','password':'password123'})
  self.user2=self.b.get('/api/session').json['user']['id']
 def tearDown(self): self.tmp.cleanup()
 def post(self,client,path,body):
  r=client.post(path,json=body);self.assertLess(r.status_code,300,(path,r.data));return r.json
 def test_catalog_and_editorial_lists(self):
  films=self.a.get('/api/films').json;self.assertEqual(films[0]['title'],'Elden Ring');self.assertEqual(len(films),20)  # 19 do seed + GTA VI (migração 0015)
  self.assertEqual(self.a.get('/api/films?q=Hades').json[0]['title'],'Hades')
  lists=self.a.get('/api/lists').json;self.assertEqual(len(lists),3);self.assertTrue(all(x['username']=='savepoint.editorial' for x in lists))
  self.assertIn('PC',self.a.get('/api/films/1').json['platforms'])
 def test_diary_review_watchlist_and_privacy(self):
  self.post(self.a,'/api/entries',{'film_id':1,'watchlist':True,'rating':4})
  # "Quero jogar" marcado antes de registrar.
  self.assertTrue(self.a.get('/api/entries').json[0]['watchlist'])
  self.assertEqual(self.a.get('/api/entries').json[0]['status'],'backlog')
  self.post(self.a,'/api/diary',{'film_id':1,'watched_date':'2026-01-01','review':'Muito bom','rating':5,'public':True})
  self.post(self.a,'/api/diary',{'film_id':1,'watched_date':'2026-02-01','review':'Privado','rating':4,'public':False,'rewatch':True})
  self.assertEqual(len(self.a.get('/api/diary').json),2);self.assertEqual(self.b.get('/api/reviews').json,[])
  self.assertEqual(len(self.b.get('/api/users/'+str(self.user1)).json['public_diary']),1)
  self.post(self.a,'/api/auth/logout',{});self.post(self.a,'/api/auth/login',{'login':'alice','password':'password123'})
  # Registrar tira o jogo da fila: não dá para estar no "quero jogar" e
  # zerado ao mesmo tempo — é o que o status resolve.
  entry=self.a.get('/api/entries').json[0]
  self.assertFalse(entry['watchlist'])
  self.assertEqual(entry['status'],'completed')
 def test_lists_and_social(self):
  self.post(self.a,'/api/follow/'+str(self.user2),{})
  self.post(self.b,'/api/diary',{'film_id':1,'watched_date':'2026-03-01','review':'Jogo incrível','rating':5,'public':True})
  self.assertEqual(len(self.a.get('/api/feed').json),1);review=self.a.get('/api/reviews').json[0]
  self.post(self.a,'/api/likes/'+str(review['id']),{});self.post(self.a,'/api/reviews/'+str(review['id'])+'/comments',{'body':'Concordo!'})
  lid=self.post(self.a,'/api/lists',{'title':'Favoritos','public':False})['id']
  self.post(self.a,f'/api/lists/{lid}',{'film_id':1});self.post(self.a,f'/api/lists/{lid}',{'film_id':2});self.post(self.a,f'/api/lists/{lid}',{'order':[2,1]})
  self.assertEqual([x['id'] for x in self.a.get(f'/api/lists/{lid}').json['films']],[2,1]);self.assertEqual(self.b.get(f'/api/lists/{lid}').status_code,404)
 def test_rawg_search_and_fallback(self):
  game={'id':12345,'title':'Jogo Remoto','original_title':'Remote Game','release_date':'2025-02-10','poster_path':'https://media.rawg.io/test.jpg','overview':'Descrição','vote_average':7.0}
  with patch.dict(os.environ,{'RAWG_API_KEY':'test'}),patch.object(rawg_module,'request',return_value={'results':[game]}):
   self.assertEqual(self.a.get('/api/films?q=Remoto').json[0]['id'],1012345)
  with patch.dict(os.environ,{'RAWG_API_KEY':'test'}),patch.object(rawg_module,'request',return_value=None):self.assertEqual(self.a.get('/api/films?q=Hades').json[0]['title'],'Hades')
 def test_notifications_and_stats(self):
  from datetime import date
  self.post(self.b,'/api/follow/'+str(self.user1),{})
  self.post(self.a,'/api/diary',{'film_id':1,'watched_date':date.today().isoformat(),'review':'Bom demais','rating':5,'public':True})
  review=self.b.get('/api/reviews').json[0]
  self.post(self.b,'/api/likes/'+str(review['id']),{})
  self.post(self.b,'/api/reviews/'+str(review['id'])+'/comments',{'body':'Concordo'})
  notes=self.a.get('/api/notifications').json
  self.assertEqual({n['type'] for n in notes},{'follow','like','comment'})
  self.assertTrue(all(n['at'] for n in notes))
  stats=self.a.get('/api/users/'+str(self.user1)).json['stats']
  self.assertEqual(stats['this_year'],1);self.assertEqual(stats['reviews'],1)
 def test_spa_shell_and_api_404(self):
  shell=self.a.get('/jogo/1');self.assertEqual(shell.status_code,200);self.assertIn(b'id="app"',shell.data)
  self.assertEqual(self.a.get('/api/nao-existe').status_code,404)
  self.assertEqual(self.a.get('/static/app.css').status_code,200)
 def test_search_index_and_pagination(self):
  self.assertEqual(self.a.get('/api/films?q=supergiant').json[0]['title'],'Hades')
  self.assertEqual(self.a.get('/api/films?q=elden').json[0]['id'],1)
  self.post(self.a,'/api/diary',{'film_id':1,'watched_date':'2026-01-01','review':'um','rating':4,'public':True})
  self.post(self.a,'/api/diary',{'film_id':2,'watched_date':'2026-01-02','review':'dois','rating':5,'public':True})
  page=self.a.get('/api/reviews?limit=1&offset=1')
  self.assertEqual(len(page.json),1);self.assertEqual(page.headers['X-Total-Count'],'2')
  self.assertEqual(len(self.a.get('/api/reviews?limit=1').json),1)
 def test_migrations_are_idempotent(self):
  savepoint.init();savepoint.init()
  # 20 e não 21: a segunda passada não pode inserir o GTA VI de novo.
  self.assertEqual(len(self.a.get('/api/films').json),20)
  self.assertEqual(len(self.a.get('/api/lists').json),3)
 def test_login_normalizes_accents(self):
  import unicodedata
  self.post(self.a,'/api/auth/register',{'username':'João.Teste','email':'joaoteste@savepoint.local','password':'senha12345'})
  decomposed=unicodedata.normalize('NFD','João.Teste')
  r=self.a.post('/api/auth/login',json={'login':decomposed,'password':'senha12345'})
  self.assertEqual(r.status_code,200,r.data)
 def test_profile_banner_upload(self):
  import base64
  from io import BytesIO
  from PIL import Image
  buf=BytesIO(); Image.new('RGB',(120,40),(30,20,50)).save(buf,format='PNG')
  image='data:image/png;base64,'+base64.b64encode(buf.getvalue()).decode()
  self.assertEqual(self.post(self.a,'/api/profile/banner',{'image':image})['ok'],True)
  self.assertTrue(self.a.get('/api/session').json['user']['has_banner'])
  self.assertTrue(self.a.get(f'/api/users/{self.user1}').json['has_banner'])
  self.assertEqual(self.a.get(f'/api/users/{self.user1}/banner').status_code,200)
  r=self.a.delete('/api/profile/banner'); self.assertLess(r.status_code,300,r.data)
  self.assertFalse(self.a.get('/api/session').json['user']['has_banner'])
 def test_genres_endpoint(self):
  genres=self.a.get('/api/genres').json
  self.assertTrue(any(g['genre']=='RPG' for g in genres))
  self.assertTrue(all(g['count']>0 for g in genres))
 def test_security(self):
  self.assertEqual(self.a.post('/api/profile',json={'bio':'x'},headers={'Origin':'https://evil.example'}).status_code,403)
  cookie=self.a.get_cookie('savepoint_session').value;self.post(self.a,'/api/auth/logout',{});self.a.set_cookie('savepoint_session',cookie)
  self.assertIsNone(self.a.get('/api/session').json['user'])
 def test_origin_behind_proxy(self):
  # Atrás do proxy o Host chega interno e o domínio público vem no
  # X-Forwarded-Host. Comparar só com request.host reprovava o navegador.
  r=self.a.post('/api/profile',json={'bio':'x'},
                headers={'Origin':'https://savepoint.example','X-Forwarded-Host':'savepoint.example'})
  self.assertLess(r.status_code,300,r.data)
  # Origem de outro site continua barrada, mesmo com o encaminhamento presente.
  r=self.a.post('/api/profile',json={'bio':'x'},
                headers={'Origin':'https://outro.example','X-Forwarded-Host':'savepoint.example'})
  self.assertEqual(r.status_code,403)
  # PUBLIC_HOST cobre o proxy que não repassa X-Forwarded-Host.
  with patch.dict(os.environ,{'PUBLIC_HOST':'savepoint.example'}):
   r=self.a.post('/api/profile',json={'bio':'x'},headers={'Origin':'https://savepoint.example'})
   self.assertLess(r.status_code,300,r.data)
  # O gateway publicado parou de mandar X-Forwarded-Host: o host conhecido
  # precisa bastar, senão cadastro e login morrem com 403 no ar.
  publico=savepoint.PUBLIC_FALLBACK_HOSTS[0]
  r=self.a.post('/api/profile',json={'bio':'x'},headers={'Origin':f'https://{publico}'})
  self.assertLess(r.status_code,300,r.data)
  # Continua restrito: outro app no mesmo domínio da plataforma não entra.
  r=self.a.post('/api/profile',json={'bio':'x'},
                headers={'Origin':'https://outro.apps.workbuddy.host'})
  self.assertEqual(r.status_code,403)
if __name__=='__main__': unittest.main()
