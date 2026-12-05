import os, sqlite3, json, re, urllib.request, time, smtplib, base64, io, secrets, hashlib
from datetime import date
from PIL import Image, UnidentifiedImageError
from email.message import EmailMessage
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from urllib.parse import urlparse
from functools import wraps
from flask import Flask, request, jsonify, session, send_from_directory
from werkzeug.security import generate_password_hash, check_password_hash

app=Flask(__name__,static_folder='static',static_url_path='/static')
app.secret_key=os.environ.get('SECRET_KEY','development-only-change-me')
if os.environ.get('APP_ENV')=='production' and (app.secret_key=='development-only-change-me' or len(app.secret_key)<32):
 raise RuntimeError('Em produção defina SECRET_KEY com pelo menos 32 caracteres.')
app.config['MAX_CONTENT_LENGTH']=3*1024*1024
app.config['SESSION_COOKIE_NAME']='savepoint_session'
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE='Lax', SESSION_COOKIE_SECURE=os.environ.get('COOKIE_SECURE')=='1')
DB=os.environ.get('DATABASE_PATH',os.path.join(os.path.dirname(__file__),'savepoint.db'))
def db():
 c=sqlite3.connect(DB,timeout=10); c.row_factory=sqlite3.Row; c.execute('PRAGMA foreign_keys=ON'); c.execute('PRAGMA busy_timeout=10000'); return c

def init():
 c=db(); c.execute('PRAGMA journal_mode=WAL'); c.executescript('''
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE, email TEXT UNIQUE NOT NULL COLLATE NOCASE, password TEXT NOT NULL, bio TEXT DEFAULT '', location TEXT DEFAULT '', created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS films(id INTEGER PRIMARY KEY, title TEXT NOT NULL, original TEXT, year INTEGER, poster TEXT, backdrop TEXT, director TEXT, genre TEXT, runtime INTEGER, synopsis TEXT, rating REAL);
 CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, film_id INTEGER NOT NULL REFERENCES films(id), watched INTEGER DEFAULT 0, watchlist INTEGER DEFAULT 0, rating INTEGER CHECK(rating BETWEEN 1 AND 5), review TEXT DEFAULT '', watched_date TEXT, rewatch INTEGER DEFAULT 0, updated TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id,film_id));
 CREATE TABLE IF NOT EXISTS lists(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, description TEXT DEFAULT '', public INTEGER DEFAULT 1, created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS list_films(list_id INTEGER REFERENCES lists(id) ON DELETE CASCADE, film_id INTEGER REFERENCES films(id), position INTEGER DEFAULT 0, PRIMARY KEY(list_id,film_id));
 CREATE TABLE IF NOT EXISTS follows(follower INTEGER REFERENCES users(id), following INTEGER REFERENCES users(id), PRIMARY KEY(follower,following), CHECK(follower != following));
 CREATE TABLE IF NOT EXISTS likes(user_id INTEGER REFERENCES users(id), entry_id INTEGER REFERENCES entries(id) ON DELETE CASCADE, PRIMARY KEY(user_id,entry_id));
 CREATE TABLE IF NOT EXISTS login_sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS auth_attempts(ip TEXT NOT NULL, action TEXT NOT NULL, created INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS idx_attempts ON auth_attempts(ip,action,created);
 CREATE TABLE IF NOT EXISTS favorites(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,film_id INTEGER NOT NULL REFERENCES films(id),position INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(user_id,film_id));
 CREATE TABLE IF NOT EXISTS list_likes(user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,list_id INTEGER REFERENCES lists(id) ON DELETE CASCADE,PRIMARY KEY(user_id,list_id));
 CREATE TABLE IF NOT EXISTS diary_sessions(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, film_id INTEGER NOT NULL REFERENCES films(id), watched_date TEXT NOT NULL, rating INTEGER CHECK(rating BETWEEN 1 AND 5), review TEXT DEFAULT '', rewatch INTEGER NOT NULL DEFAULT 0, public INTEGER NOT NULL DEFAULT 1, created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS idx_diary_user_date ON diary_sessions(user_id,watched_date DESC);
 CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY, entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS idx_comments_entry ON comments(entry_id);
 CREATE INDEX IF NOT EXISTS idx_entries_user ON entries(user_id); CREATE INDEX IF NOT EXISTS idx_entries_film ON entries(film_id); CREATE INDEX IF NOT EXISTS idx_list_user ON lists(user_id);
 ''')
 # Additive migrations preserve existing user data.
 columns={r['name'] for r in c.execute('PRAGMA table_info(users)')}
 if 'avatar' not in columns:c.execute('ALTER TABLE users ADD COLUMN avatar BLOB')
 columns={r['name'] for r in c.execute('PRAGMA table_info(entries)')}
 if 'public' not in columns:c.execute('ALTER TABLE entries ADD COLUMN public INTEGER NOT NULL DEFAULT 1')
 # Timestamps de interação alimentam a tela de notificações.
 columns={r['name'] for r in c.execute('PRAGMA table_info(follows)')}
 if 'created' not in columns:
  c.execute('ALTER TABLE follows ADD COLUMN created TEXT')
  c.execute('UPDATE follows SET created=CURRENT_TIMESTAMP WHERE created IS NULL')
 columns={r['name'] for r in c.execute('PRAGMA table_info(likes)')}
 if 'created' not in columns:
  c.execute('ALTER TABLE likes ADD COLUMN created TEXT')
  c.execute('UPDATE likes SET created=CURRENT_TIMESTAMP WHERE created IS NULL')
 if not c.execute("SELECT 1 FROM migrations WHERE name='diary_v1'").fetchone():
  c.execute("INSERT INTO diary_sessions(user_id,film_id,watched_date,rating,review,rewatch) SELECT user_id,film_id,COALESCE(watched_date,date(updated)),rating,review,rewatch FROM entries WHERE watched=1 AND (watched_date IS NOT NULL OR review!='')")
  c.execute("INSERT INTO migrations(name) VALUES ('diary_v1')")
 films=[(1, 'Elden Ring', 'Elden Ring', 2022, '/steam/1245620/library_600x900.jpg', '/steam/1245620/library_hero.jpg', 'FromSoftware', 'RPG', 0, 'Explore as Terras Intermédias, enfrente semideuses e descubra os mistérios do Círculo Prístino.', 0.0), (2, 'Stardew Valley', 'Stardew Valley', 2016, '/steam/413150/library_600x900.jpg', '/steam/413150/library_hero.jpg', 'ConcernedApe', 'Simulação', 0, 'Herde uma antiga fazenda, cultive a terra e construa uma nova vida em Pelican Town.', 0.0), (3, 'The Witcher 3: Wild Hunt', 'The Witcher 3: Wild Hunt', 2015, '/steam/292030/library_600x900.jpg', '/steam/292030/library_hero.jpg', 'CD Projekt Red', 'RPG', 0, 'Acompanhe Geralt de Rívia em uma jornada por um mundo aberto repleto de histórias e monstros.', 0.0), (4, 'Hades', 'Hades', 2020, '/steam/1145360/library_600x900.jpg', '/steam/1145360/library_hero.jpg', 'Supergiant Games', 'Ação', 0, 'Desafie o deus dos mortos enquanto luta para escapar do Submundo em uma aventura roguelike.', 0.0), (5, 'Hollow Knight', 'Hollow Knight', 2017, '/steam/367520/library_600x900.jpg', '/steam/367520/library_hero.jpg', 'Team Cherry', 'Aventura', 0, 'Explore as profundezas de Hallownest, um reino subterrâneo cheio de segredos e desafios.', 0.0), (6, 'Baldur’s Gate 3', "Baldur's Gate 3", 2023, '/steam/1086940/library_600x900.jpg', '/steam/1086940/library_hero.jpg', 'Larian Studios', 'RPG', 0, 'Reúna seu grupo e volte aos Reinos Esquecidos em uma aventura de escolhas e consequências.', 0.0), (7, 'Red Dead Redemption 2', 'Red Dead Redemption 2', 2019, '/steam/1174180/library_600x900.jpg', '/steam/1174180/library_hero.jpg', 'Rockstar Games', 'Aventura', 0, 'Viva a história de Arthur Morgan e da gangue Van der Linde no fim da era do Velho Oeste.', 0.0), (8, 'Celeste', 'Celeste', 2018, '/steam/504230/library_600x900.jpg', '/steam/504230/library_hero.jpg', 'Maddy Makes Games', 'Plataforma', 0, 'Ajude Madeline a enfrentar seus medos enquanto escala a montanha Celeste.', 0.0), (9, 'Portal 2', 'Portal 2', 2011, '/steam/620/library_600x900.jpg', '/steam/620/library_hero.jpg', 'Valve', 'Quebra-cabeça', 0, 'Resolva desafios usando portais em uma aventura pelo laboratório Aperture Science.', 0.0), (10, 'Cyberpunk 2077', 'Cyberpunk 2077', 2020, '/steam/1091500/library_600x900.jpg', '/steam/1091500/library_hero.jpg', 'CD Projekt Red', 'RPG', 0, 'Torne-se um mercenário em Night City, uma metrópole obcecada por poder e tecnologia.', 0.0), (11, 'Undertale', 'Undertale', 2015, '/steam/391540/library_600x900.jpg', '/steam/391540/library_hero.jpg', 'Toby Fox', 'RPG', 0, 'Explore o subterrâneo e descubra um mundo onde ninguém precisa morrer.', 0.0), (12, 'Sekiro: Shadows Die Twice', 'Sekiro: Shadows Die Twice', 2019, '/steam/814380/library_600x900.jpg', '/steam/814380/library_hero.jpg', 'FromSoftware', 'Ação', 0, 'Trace seu caminho de vingança em uma versão fantástica do Japão do período Sengoku.', 0.0), (13, 'The Sims 4', 'The Sims 4', 2014, '/steam/1222670/library_600x900.jpg', '/steam/1222670/library_hero.jpg', 'Maxis', 'Simulação', 0, 'Crie Sims únicos, construa casas e conte as histórias que imaginar.', 0.0), (14, 'Horizon Zero Dawn', 'Horizon Zero Dawn', 2020, '/steam/1151640/library_600x900.jpg', '/steam/1151640/library_hero.jpg', 'Guerrilla Games', 'Aventura', 0, 'Acompanhe Aloy em um mundo selvagem dominado por máquinas misteriosas.', 0.0), (15, 'Grand Theft Auto V', 'Grand Theft Auto V', 2015, '/steam/271590/library_600x900.jpg', '/steam/271590/library_hero.jpg', 'Rockstar Games', 'Ação', 0, 'Explore Los Santos e acompanhe três protagonistas em uma história de crimes e ambição.', 0.0), (16, 'Factorio', 'Factorio', 2020, '/steam/427520/library_600x900.jpg', '/steam/427520/library_hero.jpg', 'Wube Software', 'Estratégia', 0, 'Construa, automatize e defenda fábricas em um planeta alienígena.', 0.0)]
 c.executemany('INSERT OR IGNORE INTO films VALUES (?,?,?,?,?,?,?,?,?,?,?)',films)
 if not c.execute("SELECT 1 FROM migrations WHERE name='editorial_games_v1'").fetchone():
  c.execute("INSERT OR IGNORE INTO users(username,email,password,bio) VALUES ('savepoint.editorial','editorial@savepoint.invalid','!','Seleções editoriais do Savepoint.')")
  editor=c.execute("SELECT id FROM users WHERE username='savepoint.editorial'").fetchone()['id']
  for title,description,ids in [('Mundos para se perder','Grandes aventuras e mundos para explorar.',[1,3,6,7]),('Indies para amar','Jogos independentes que deixam sua marca.',[4,5,8,11]),('Para jogar sem pressa','Jogos para voltar sempre que quiser.',[2,13,16,9])]:
   lid=c.execute('INSERT INTO lists(user_id,title,description,public) VALUES (?,?,?,1)',(editor,title,description)).lastrowid
   c.executemany('INSERT INTO list_films(list_id,film_id,position) VALUES (?,?,?)',[(lid,f,i) for i,f in enumerate(ids)])
  c.execute("INSERT INTO migrations(name) VALUES ('editorial_games_v1')")
 c.commit(); c.close()
init()
def rows(q,args=()):
 c=db(); r=[dict(x) for x in c.execute(q,args).fetchall()]; c.close(); return r
def one(q,args=()):
 r=rows(q,args); return r[0] if r else None
def auth(fn):
 @wraps(fn)
 def wrapper(*a,**kw):
  if not session.get('uid'): return jsonify(error='Entre na sua conta para continuar.'),401
  return fn(*a,**kw)
 return wrapper
def data():
 value=request.get_json(silent=True)
 return value if isinstance(value,dict) else {}
def err(s,code=400): return jsonify(error=s),code
def create_login(uid):
 token=secrets.token_urlsafe(32);c=db();c.execute('INSERT INTO login_sessions VALUES (?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),uid,int(time.time())+30*86400));c.commit();c.close();session.clear();session['uid']=uid;session['sid']=token;session.permanent=True

def throttle(action,limit,window):
 ip=request.remote_addr or 'unknown';now=int(time.time());c=db();c.execute('DELETE FROM auth_attempts WHERE created<?',(now-86400,))
 count=c.execute('SELECT count(*) FROM auth_attempts WHERE ip=? AND action=? AND created>?',(ip,action,now-window)).fetchone()[0]
 if count>=limit:c.commit();c.close();return False
 c.execute('INSERT INTO auth_attempts VALUES (?,?,?)',(ip,action,now));c.commit();c.close();return True

@app.before_request
def protect_mutations():
 if session.get('uid'):
  token=session.get('sid',''); valid=one('SELECT 1 FROM login_sessions WHERE token_hash=? AND user_id=? AND expires>?',(hashlib.sha256(token.encode()).hexdigest(),session['uid'],int(time.time())))
  if not valid:session.clear()
 if request.path.startswith('/api/') and request.method in ('POST','PUT','PATCH','DELETE'):
  origin=request.headers.get('Origin')
  # Browser cross-origin form submissions are rejected; JSON cannot be sent cross-origin without preflight.
  if origin and urlparse(origin).netloc != request.host: return err('Origem não autorizada.',403)
  if request.method!='DELETE' and not request.is_json: return err('Requisição inválida.',415)

@app.after_request
def security_headers(response):
 response.headers['X-Content-Type-Options']='nosniff'
 response.headers['Referrer-Policy']='strict-origin-when-cross-origin'
 response.headers['Permissions-Policy']='camera=(), microphone=(), geolocation=()'
 return response

@app.errorhandler(500)
def internal_error(error):return err('Erro interno. Tente novamente mais tarde.',500)

@app.errorhandler(413)
def too_large(error):return err('O arquivo enviado é grande demais.',413)

@app.route('/')
def index(): return send_from_directory(app.static_folder,'index.html')
@app.route('/manifest.webmanifest')
def manifest(): return send_from_directory(app.static_folder,'manifest.webmanifest',mimetype='application/manifest+json')
@app.route('/service-worker.js')
def service_worker(): return send_from_directory(app.static_folder,'service-worker.js',mimetype='application/javascript')
@app.route('/api/session')
def current():
 u=one('SELECT id,username,email,bio,location,avatar IS NOT NULL has_avatar FROM users WHERE id=?',(session.get('uid',0),)); return jsonify(user=u)
@app.route('/api/auth/<action>',methods=['POST'])
def authentication(action):
 d=data(); c=db()
 if action in ('register','login') and not throttle(action,20,900):c.close();return err('Muitas tentativas. Aguarde e tente novamente.',429)
 if action=='register':
  name=str(d.get('username','')).strip(); email=str(d.get('email','')).strip().lower(); password=str(d.get('password',''))
  if not re.fullmatch(r'[\w.]{3,24}',name) or not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',email) or not 8<=len(password)<=256: c.close();return err('Use um nome de 3 a 24 caracteres, e-mail válido e senha de pelo menos 8 caracteres.')
  try: cur=c.execute('INSERT INTO users(username,email,password) VALUES (?,?,?)',(name,email,generate_password_hash(password))); c.commit(); create_login(cur.lastrowid)
  except sqlite3.IntegrityError: c.close();return err('Nome de usuário ou e-mail já cadastrado.')
 elif action=='login':
  u=c.execute('SELECT * FROM users WHERE lower(email)=lower(?) OR lower(username)=lower(?)',(d.get('login',''),d.get('login',''))).fetchone()
  if not u or not check_password_hash(u['password'],d.get('password','')): c.close();return err('Credenciais inválidas.',401)
  create_login(u['id'])
 elif action=='logout':
  if session.get('sid'): c.execute('DELETE FROM login_sessions WHERE token_hash=?',(hashlib.sha256(session['sid'].encode()).hexdigest(),));c.commit()
  session.clear()
 else: return err('Operação indisponível.',404)
 c.close(); return jsonify(ok=True)
EDITORIAL_RAWG={}
GAME_PLATFORMS={1:'PC · PlayStation · Xbox',2:'PC · PlayStation · Xbox · Nintendo Switch · Mobile',3:'PC · PlayStation · Xbox · Nintendo Switch',4:'PC · PlayStation · Xbox · Nintendo Switch · Mobile',5:'PC · PlayStation · Xbox · Nintendo Switch',6:'PC · PlayStation · Xbox · macOS',7:'PC · PlayStation · Xbox',8:'PC · PlayStation · Xbox · Nintendo Switch',9:'PC · PlayStation · Xbox · Nintendo Switch',10:'PC · PlayStation · Xbox',11:'PC · PlayStation · Xbox · Nintendo Switch',12:'PC · PlayStation · Xbox',13:'PC · PlayStation · Xbox',14:'PC · PlayStation',15:'PC · PlayStation · Xbox',16:'PC · Nintendo Switch'}
# RAWG adapter uses a server-side key, TTL cache and local fallback.
_rawg_cache={}
def rawg(path, params=None):
 key=os.environ.get('RAWG_API_KEY')
 if not key:return None
 from urllib.parse import urlencode
 params=params or {};query={'key':key,'page_size':8};endpoint='games'
 if path=='search/movie':query['search']=params.get('query','');query['search_precise']='true'
 elif path=='movie/popular':query['ordering']='-added'
 elif path=='movie/now_playing':
  from datetime import timedelta
  query['dates']=(date.today()-timedelta(days=365)).isoformat()+','+date.today().isoformat();query['ordering']='-released'
 elif path.startswith('movie/'):
  endpoint='games/'+path.split('/')[1];query.pop('page_size',None)
 else:return None
 url='https://api.rawg.io/api/'+endpoint+'?'+urlencode(query);cached=_rawg_cache.get(url)
 if cached and time.time()-cached[0]<1800:return cached[1]
 try:
  with urllib.request.urlopen(url,timeout=5) as response:raw=json.load(response)
  def normalize(g):
   result={'id':g['id'],'title':g.get('name',''), 'original_title':g.get('name_original') or g.get('name',''), 'release_date':g.get('released') or '', 'poster_path':g.get('background_image'), 'backdrop_path':g.get('background_image'), 'overview':g.get('description_raw') or '', 'vote_average':g.get('rating',0)*2, 'runtime':0, 'genres':g.get('genres',[])}
   result['credits']={'cast':[],'crew':[{'name':x['name'],'job':'Director'} for x in g.get('developers',[])]}
   result['platform_names']=[x.get('platform',{}).get('name','') for x in g.get('platforms',[])]
   return result
  result={'results':[normalize(x) for x in raw.get('results',[])]} if 'results' in raw else normalize(raw)
  _rawg_cache[url]=(time.time(),result);return result
 except Exception:return None

def import_rawg(m):
 # Separate namespace avoids collisions with the small editorial catalog.
 fid=1000000+m['id']; date=m.get('release_date') or ''; year=int(date[:4]) if date[:4].isdigit() else None
 existing=one('SELECT * FROM films WHERE id=?',(fid,))
 if existing:return existing
 detail=m
 crew=detail.get('credits',{}).get('crew',[]); director=next((x['name'] for x in crew if x.get('job')=='Director'),'')
 genres=detail.get('genres',[]); genre=genres[0]['name'] if genres else 'Jogos'
 c=db();c.execute('INSERT OR IGNORE INTO films VALUES (?,?,?,?,?,?,?,?,?,?,?)',(fid,detail.get('title') or m.get('title') or 'Sem título',detail.get('original_title',''),year,detail.get('poster_path'),detail.get('backdrop_path'),director,genre,detail.get('runtime') or 0,detail.get('overview') or 'Descrição indisponível.',detail.get('vote_average') or 0));c.commit();c.close()
 return one('SELECT * FROM films WHERE id=?',(fid,))

@app.route('/api/password/forgot',methods=['POST'])
def forgot_password():
 if not throttle('forgot',5,900):return err('Muitas tentativas. Aguarde e tente novamente.',429)
 host=os.environ.get('SMTP_HOST'); base=os.environ.get('PUBLIC_BASE_URL')
 if not host or not base: return err('Recuperação de senha não configurada. Contate o administrador.',503)
 email=str(data().get('email','')).strip().lower(); u=one('SELECT id,email FROM users WHERE email=?',(email,))
 if u:
  token=URLSafeTimedSerializer(app.secret_key,salt='password-reset').dumps({'id':u['id'],'password':one('SELECT password FROM users WHERE id=?',(u['id'],))['password']})
  message=EmailMessage();message['Subject']='Redefinição de senha — Savepoint';message['From']=os.environ.get('SMTP_FROM','no-reply@localhost');message['To']=u['email'];message.set_content('Para redefinir sua senha, acesse o link abaixo em até uma hora:\n\n'+base.rstrip('/')+'/#/redefinir?token='+token+'\n\nSe você não solicitou, ignore esta mensagem.')
  try:
   with smtplib.SMTP(host,int(os.environ.get('SMTP_PORT','587')),timeout=10) as smtp:
    if os.environ.get('SMTP_TLS','1')=='1':smtp.starttls()
    if os.environ.get('SMTP_USER'):smtp.login(os.environ['SMTP_USER'],os.environ.get('SMTP_PASSWORD',''))
    smtp.send_message(message)
  except (OSError,smtplib.SMTPException): app.logger.exception('Email de recuperação não enviado')
 return jsonify(ok=True)

@app.route('/api/password/reset',methods=['POST'])
def reset_password():
 d=data(); password=str(d.get('password',''))
 if len(password)<8 or len(password)>256:return err('A senha deve ter entre 8 e 256 caracteres.')
 try: payload=URLSafeTimedSerializer(app.secret_key,salt='password-reset').loads(str(d.get('token','')),max_age=3600)
 except (BadSignature,SignatureExpired):return err('Link inválido ou expirado.')
 u=one('SELECT password FROM users WHERE id=?',(payload.get('id'),))
 if not u or u['password']!=payload.get('password'):return err('Link inválido ou já utilizado.')
 c=db();c.execute('UPDATE users SET password=? WHERE id=?',(generate_password_hash(password),payload['id']));c.execute('DELETE FROM login_sessions WHERE user_id=?',(payload['id'],));c.commit();c.close();return jsonify(ok=True)


@app.route('/api/discover')
def discover():
 uid=session.get('uid',0)
 genres=rows('SELECT f.genre, count(*) score FROM films f JOIN entries e ON e.film_id=f.id WHERE e.user_id=? AND (e.watched=1 OR e.rating>=4) GROUP BY f.genre ORDER BY score DESC LIMIT 3',(uid,)) if uid else []
 recommendations=[]
 if genres:
  recommendations=rows('SELECT f.* FROM films f WHERE f.genre IN ('+','.join('?' for _ in genres)+') AND f.id NOT IN (SELECT film_id FROM entries WHERE user_id=? AND watched=1) ORDER BY f.rating DESC LIMIT 5',[x['genre'] for x in genres]+[uid])
 trending=rows('SELECT f.*,count(e.id) activity FROM films f JOIN entries e ON e.film_id=f.id WHERE e.public=1 AND e.watched=1 GROUP BY f.id ORDER BY activity DESC,f.id LIMIT 5')
 popular=[];recent=[]
 if os.environ.get('RAWG_API_KEY'):
  for target,path in ((popular,'movie/popular'),(recent,'movie/now_playing')):
   response=rawg(path) or {}
   for movie in response.get('results',[])[:5]:
    local=next((k for k,v in EDITORIAL_RAWG.items() if v==movie.get('id')),None)
    f=one('SELECT * FROM films WHERE id=?',(local,)) if local else import_rawg(movie)
    if f:target.append(f)
 return jsonify(recommendations=recommendations,trending=trending,popular=popular,recent=recent)

@app.route('/api/films')
def films():
 q=request.args.get('q','').strip(); genre=request.args.get('genre',''); args=[]; sql='SELECT * FROM films WHERE 1=1'
 if q: sql+=' AND (title LIKE ? OR original LIKE ? OR director LIKE ?)'; args += ['%'+q+'%']*3
 if genre: sql+=' AND genre=?'; args.append(genre)
 local=rows(sql+' ORDER BY id',args)
 if q and os.environ.get('RAWG_API_KEY'):
  result=rawg('search/movie',{'query':q,'include_adult':'false'})
  if result:
   # Limit detail requests and preserve local results when the service is down.
   known={f['original'].lower() for f in local if f['original']}
   for m in result.get('results',[])[:8]:
    if m.get('original_title','').lower() not in known:
     f=import_rawg(m)
     if f and (not genre or f['genre']==genre):local.append(f)
 return jsonify(local)
@app.route('/api/films/<int:fid>')
def film(fid):
 f=one('SELECT * FROM films WHERE id=?',(fid,))
 if not f:return err('Jogo não encontrado.',404)
 f['platforms']=GAME_PLATFORMS.get(fid,'');f['entry']=one('SELECT * FROM entries WHERE film_id=? AND user_id=?',(fid,session.get('uid',0))); f['favorite']=bool(one('SELECT 1 FROM favorites WHERE film_id=? AND user_id=?',(fid,session.get('uid',0))))
 f['community']=one('SELECT count(rating) n, round(avg(rating),1) avg FROM entries WHERE film_id=? AND public=1',(fid,))
 f['distribution']=rows('SELECT rating,count(*) count FROM entries WHERE film_id=? AND public=1 AND rating IS NOT NULL GROUP BY rating ORDER BY rating',(fid,))
 f['watched_by']=rows('SELECT u.id,u.username,u.avatar IS NOT NULL has_avatar FROM entries e JOIN users u ON u.id=e.user_id WHERE e.film_id=? AND e.watched=1 AND e.public=1 ORDER BY e.updated DESC LIMIT 8',(fid,))
 f['related']=rows('SELECT * FROM films WHERE genre=? AND id!=? ORDER BY id LIMIT 5',(f['genre'],fid))
 f['lists']=rows('SELECT l.id,l.title,u.username FROM lists l JOIN list_films lf ON lf.list_id=l.id JOIN users u ON u.id=l.user_id WHERE lf.film_id=? AND l.public=1 ORDER BY l.created DESC LIMIT 6',(fid,))
 rawg_id=EDITORIAL_RAWG.get(fid, fid-1000000 if fid>=1000000 else None)
 detail=rawg('movie/'+str(rawg_id),{'append_to_response':'credits'}) if rawg_id else None
 if detail:
  crew=detail.get('credits',{}).get('crew',[])
  f['director']=next((x['name'] for x in crew if x.get('job')=='Director'),f['director'])
  f['runtime']=detail.get('runtime') or f['runtime'];f['synopsis']=detail.get('overview') or f['synopsis']
  f['cast']=[{'id':x['id'],'name':x['name'],'character':x.get('character',''),'profile':x.get('profile_path')} for x in detail.get('credits',{}).get('cast',[])[:10]]
  f['platforms']=' · '.join(detail.get('platform_names',[])) or f['platforms'];f['countries']=[x['name'] for x in detail.get('production_countries',[])]
  f['languages']=[x['name'] for x in detail.get('spoken_languages',[])]
  f['genres']=[x['name'] for x in detail.get('genres',[])]
  f['backdrop']=detail.get('backdrop_path') or f['backdrop']
 else: f['cast']=[];f['countries']=[];f['languages']=[];f['genres']=[f['genre']]
 return jsonify(f)
@app.route('/api/entries',methods=['GET','POST'])
@auth
def entries():
 uid=session['uid']
 if request.method=='GET': return jsonify(rows('SELECT e.*,f.title,f.original,f.poster,f.year,f.genre,f.director FROM entries e JOIN films f ON f.id=e.film_id WHERE e.user_id=? ORDER BY e.updated DESC',(uid,)))
 d=data(); fid=d.get('film_id');
 if type(fid)!=int or not one('SELECT id FROM films WHERE id=?',(fid,)): return err('Jogo não encontrado.',404)
 valid=['watched','watchlist','rating','review','watched_date','rewatch','public']; changes={k:d[k] for k in valid if k in d}
 if not changes:return err('Nenhuma alteração informada.')
 if 'rating' in changes and changes['rating'] is not None and (type(changes['rating'])!=int or not 1<=changes['rating']<=5):return err('Nota inválida.')
 if 'review' in changes and (not isinstance(changes['review'],str) or len(changes['review'])>5000):return err('Review inválida.')
 for k in ['watched','watchlist','rewatch','public']:
  if k in changes: changes[k]=int(bool(changes[k]))
 c=db();c.execute('INSERT OR IGNORE INTO entries(user_id,film_id) VALUES (?,?)',(uid,fid)); c.execute('UPDATE entries SET '+','.join(k+'=?' for k in changes)+',updated=CURRENT_TIMESTAMP WHERE user_id=? AND film_id=?',list(changes.values())+[uid,fid]); c.commit(); c.close(); return jsonify(ok=True)

@app.route('/api/diary',methods=['GET','POST'])
@auth
def diary():
 uid=session['uid']
 if request.method=='GET':
  return jsonify(rows('SELECT d.*,f.title,f.original,f.poster,f.year,f.genre,f.director FROM diary_sessions d JOIN films f ON f.id=d.film_id WHERE d.user_id=? ORDER BY d.watched_date DESC,d.id DESC',(uid,)))
 d=data();fid=d.get('film_id');watched_date=d.get('watched_date');rating=d.get('rating');review=d.get('review','')
 if type(fid)!=int or not one('SELECT id FROM films WHERE id=?',(fid,)):return err('Jogo não encontrado.',404)
 try: date.fromisoformat(watched_date)
 except (ValueError,TypeError):return err('Informe uma data válida.')
 if rating is not None and (type(rating)!=int or not 1<=rating<=5):return err('Nota inválida.')
 if not isinstance(review,str) or len(review)>5000:return err('Review inválida.')
 public=int(bool(d.get('public',True)));rewatch=int(bool(d.get('rewatch',False)))
 c=db();c.execute('INSERT INTO diary_sessions(user_id,film_id,watched_date,rating,review,rewatch,public) VALUES (?,?,?,?,?,?,?)',(uid,fid,watched_date,rating,review,rewatch,public))
 c.execute('INSERT OR IGNORE INTO entries(user_id,film_id) VALUES (?,?)',(uid,fid))
 c.execute('UPDATE entries SET watched=1,watched_date=?,rating=?,review=?,rewatch=?,public=?,updated=CURRENT_TIMESTAMP WHERE user_id=? AND film_id=?',(watched_date,rating,review,rewatch,public,uid,fid));c.commit();c.close();return jsonify(ok=True)

@app.route('/api/diary/<int:did>',methods=['DELETE','PATCH'])
@auth
def remove_diary(did):
 uid=session['uid'];existing=one('SELECT * FROM diary_sessions WHERE id=? AND user_id=?',(did,uid))
 if not existing:return err('Registro não encontrado.',404)
 c=db()
 if request.method=='DELETE':c.execute('DELETE FROM diary_sessions WHERE id=? AND user_id=?',(did,uid))
 else:
  d=data();watched_date=d.get('watched_date');rating=d.get('rating');review=d.get('review','')
  try:date.fromisoformat(watched_date)
  except (TypeError,ValueError):c.close();return err('Informe uma data válida.')
  if rating is not None and (type(rating)!=int or not 1<=rating<=5):c.close();return err('Nota inválida.')
  if not isinstance(review,str) or len(review)>5000:c.close();return err('Review inválida.')
  c.execute('UPDATE diary_sessions SET watched_date=?,rating=?,review=?,rewatch=?,public=? WHERE id=? AND user_id=?',(watched_date,rating,review,int(bool(d.get('rewatch'))),int(bool(d.get('public',True))),did,uid))
  # Update the film summary when this is the most recently added session.
  newest=c.execute('SELECT id FROM diary_sessions WHERE user_id=? AND film_id=? ORDER BY id DESC LIMIT 1',(uid,existing['film_id'])).fetchone()
  if newest and newest['id']==did:c.execute('UPDATE entries SET watched_date=?,rating=?,review=?,rewatch=?,public=?,updated=CURRENT_TIMESTAMP WHERE user_id=? AND film_id=?',(watched_date,rating,review,int(bool(d.get('rewatch'))),int(bool(d.get('public',True))),uid,existing['film_id']))
 c.commit();c.close();return jsonify(ok=True)

@app.route('/api/users/<int:uid>/avatar')
def avatar(uid):
 from flask import Response
 c=db();r=c.execute('SELECT avatar FROM users WHERE id=?',(uid,)).fetchone();c.close()
 if not r or not r['avatar']:return err('Imagem não encontrada.',404)
 return Response(r['avatar'],mimetype='image/jpeg',headers={'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'})

@app.route('/api/profile/avatar',methods=['POST','DELETE'])
@auth
def update_avatar():
 raw=None
 if request.method=='POST':
  try:
   raw=base64.b64decode(str(data().get('image','')).split(',')[-1],validate=True)
   if len(raw)>2*1024*1024: return err('A imagem deve ter até 2 MB.')
   with Image.open(io.BytesIO(raw)) as im:
    if im.width*im.height>25000000: return err('Imagem muito grande.')
    im=im.convert('RGB');im.thumbnail((512,512));out=io.BytesIO();im.save(out,format='JPEG',quality=85,optimize=True);raw=out.getvalue()
  except (ValueError,UnidentifiedImageError,OSError,Image.DecompressionBombError):return err('Escolha uma imagem válida em JPEG, PNG ou WebP.')
 c=db();c.execute('UPDATE users SET avatar=? WHERE id=?',(raw,session['uid']));c.commit();c.close();return jsonify(ok=True)

@app.route('/api/reviews')
def reviews():
 fid=request.args.get('film_id'); sql='''SELECT e.id,e.film_id,e.rating,e.review,e.updated,u.id user_id,u.username,u.avatar IS NOT NULL has_avatar,f.title,f.poster,f.year,(SELECT count(*) FROM likes WHERE entry_id=e.id) likes,EXISTS(SELECT 1 FROM likes WHERE entry_id=e.id AND user_id=?) liked FROM entries e JOIN users u ON u.id=e.user_id JOIN films f ON f.id=e.film_id WHERE length(trim(e.review))>0 AND (e.public=1 OR e.user_id=?)'''; args=[session.get('uid',0),session.get('uid',0)]
 if fid:sql+=' AND e.film_id=?';args.append(fid)
 return jsonify(rows(sql+' ORDER BY e.updated DESC LIMIT 100',args))
@app.route('/api/likes/<int:eid>',methods=['POST'])
@auth
def like(eid):
 c=db(); exists=c.execute('SELECT 1 FROM likes WHERE user_id=? AND entry_id=?',(session['uid'],eid)).fetchone()
 if not c.execute('SELECT 1 FROM entries WHERE id=? AND length(review)>0 AND (public=1 OR user_id=?)',(eid,session['uid'])).fetchone():c.close();return err('Review não encontrada.',404)
 if exists:c.execute('DELETE FROM likes WHERE user_id=? AND entry_id=?',(session['uid'],eid))
 else:c.execute('INSERT INTO likes(user_id,entry_id,created) VALUES (?,?,CURRENT_TIMESTAMP)',(session['uid'],eid))
 c.commit(); c.close();return jsonify(ok=True)
@app.route('/api/lists',methods=['GET','POST'])
def lists():
 if request.method=='GET':
  uid=session.get('uid',0); result=rows('SELECT l.*,u.username,(SELECT count(*) FROM list_films WHERE list_id=l.id) count,(SELECT count(*) FROM list_likes WHERE list_id=l.id) likes FROM lists l JOIN users u ON u.id=l.user_id WHERE l.public=1 OR l.user_id=? ORDER BY l.created DESC',(uid,))
  for item in result:item['covers']=rows('SELECT f.poster FROM films f JOIN list_films lf ON lf.film_id=f.id WHERE lf.list_id=? ORDER BY lf.position LIMIT 4',(item['id'],))
  return jsonify(result)
 if not session.get('uid'):return err('Entre na sua conta para continuar.',401)
 d=data(); title=str(d.get('title','')).strip(); desc=str(d.get('description','')).strip()
 if not title or len(title)>100 or len(desc)>1000:return err('Informe um título válido.')
 c=db(); cur=c.execute('INSERT INTO lists(user_id,title,description,public) VALUES (?,?,?,?)',(session['uid'],title,desc,int(bool(d.get('public',True))))); c.commit();lid=cur.lastrowid;c.close();return jsonify(id=lid)
@app.route('/api/lists/<int:lid>',methods=['GET','POST','PATCH','DELETE'])
def list_detail(lid):
 l=one('SELECT l.*,u.username FROM lists l JOIN users u ON u.id=l.user_id WHERE l.id=?',(lid,))
 if not l or (not l['public'] and l['user_id']!=session.get('uid')):return err('Lista não encontrada.',404)
 if request.method=='GET':
  l['films']=rows('SELECT f.* FROM films f JOIN list_films lf ON lf.film_id=f.id WHERE lf.list_id=? ORDER BY lf.position',(lid,));l['likes']=one('SELECT count(*) n FROM list_likes WHERE list_id=?',(lid,))['n'];l['liked']=bool(one('SELECT 1 FROM list_likes WHERE list_id=? AND user_id=?',(lid,session.get('uid',0))));return jsonify(l)
 if l['user_id']!=session.get('uid'):return err('Sem permissão.',403)
 c=db()
 if request.method=='DELETE':c.execute('DELETE FROM lists WHERE id=?',(lid,))
 elif request.method=='PATCH':
  d=data();title=str(d.get('title','')).strip();description=str(d.get('description','')).strip()
  if not title or len(title)>100 or len(description)>1000:c.close();return err('Informe um título válido.')
  c.execute('UPDATE lists SET title=?,description=?,public=? WHERE id=?',(title,description,int(bool(d.get('public'))),lid))
 else:
  d=data(); fid=d.get('film_id')
  if d.get('order') is not None:
   order=d['order']; current=[r['film_id'] for r in rows('SELECT film_id FROM list_films WHERE list_id=?',(lid,))]
   if not isinstance(order,list) or any(type(x)!=int for x in order) or len(order)!=len(current) or set(order)!=set(current):c.close();return err('Ordem inválida.')
   c.executemany('UPDATE list_films SET position=? WHERE list_id=? AND film_id=?',[(i,lid,f) for i,f in enumerate(order)]);c.commit();c.close();return jsonify(ok=True)
  if type(fid)!=int or not one('SELECT id FROM films WHERE id=?',(fid,)):c.close();return err('Jogo não encontrado.',404)
  if d.get('remove'):c.execute('DELETE FROM list_films WHERE list_id=? AND film_id=?',(lid,fid))
  else:c.execute('INSERT OR IGNORE INTO list_films VALUES (?,?,(SELECT COALESCE(MAX(position),0)+1 FROM list_films WHERE list_id=?))',(lid,fid,lid))
 c.commit(); c.close();return jsonify(ok=True)
@app.route('/api/lists/<int:lid>/like',methods=['POST'])
@auth
def like_list(lid):
 if not one('SELECT id FROM lists WHERE id=? AND (public=1 OR user_id=?)',(lid,session['uid'])):return err('Lista não encontrada.',404)
 c=db();found=c.execute('SELECT 1 FROM list_likes WHERE user_id=? AND list_id=?',(session['uid'],lid)).fetchone()
 if found:c.execute('DELETE FROM list_likes WHERE user_id=? AND list_id=?',(session['uid'],lid))
 else:c.execute('INSERT INTO list_likes VALUES (?,?)',(session['uid'],lid))
 c.commit();c.close();return jsonify(ok=True)

@app.route('/api/favorites/<int:fid>',methods=['POST'])
@auth
def favorite(fid):
 if not one('SELECT id FROM films WHERE id=?',(fid,)):return err('Jogo não encontrado.',404)
 c=db();found=c.execute('SELECT 1 FROM favorites WHERE user_id=? AND film_id=?',(session['uid'],fid)).fetchone()
 if found:c.execute('DELETE FROM favorites WHERE user_id=? AND film_id=?',(session['uid'],fid))
 else:
  n=c.execute('SELECT count(*) FROM favorites WHERE user_id=?',(session['uid'],)).fetchone()[0]
  if n>=4:c.close();return err('Você pode escolher até quatro favoritos.')
  c.execute('INSERT INTO favorites VALUES (?,?,?)',(session['uid'],fid,n))
 c.commit();c.close();return jsonify(ok=True)

@app.route('/api/reviews/<int:eid>/comments',methods=['GET','POST'])
def review_comments(eid):
 if not one('SELECT id FROM entries WHERE id=? AND length(trim(review))>0 AND (public=1 OR user_id=?)',(eid,session.get('uid',0))):return err('Review não encontrada.',404)
 if request.method=='GET':return jsonify(rows('SELECT c.id,c.body,c.created,u.id user_id,u.username FROM comments c JOIN users u ON u.id=c.user_id WHERE c.entry_id=? ORDER BY c.created,c.id',(eid,)))
 if not session.get('uid'):return err('Entre na sua conta para continuar.',401)
 text=str(data().get('body','')).strip()
 if not text or len(text)>1000:return err('Escreva um comentário de até 1000 caracteres.')
 c=db();c.execute('INSERT INTO comments(entry_id,user_id,body) VALUES (?,?,?)',(eid,session['uid'],text));c.commit();c.close();return jsonify(ok=True)

@app.route('/api/comments/<int:cid>',methods=['DELETE'])
@auth
def delete_comment(cid):
 c=db();result=c.execute('DELETE FROM comments WHERE id=? AND user_id=?',(cid,session['uid']));c.commit();c.close()
 if not result.rowcount:return err('Comentário não encontrado.',404)
 return jsonify(ok=True)

@app.route('/api/feed')
@auth
def feed():
 return jsonify(rows('''SELECT e.id,e.film_id,e.rating,e.review,e.updated,e.watched,e.watched_date,u.id user_id,u.username,u.avatar IS NOT NULL has_avatar,f.title,f.poster FROM entries e JOIN follows fo ON fo.following=e.user_id JOIN users u ON u.id=e.user_id JOIN films f ON f.id=e.film_id WHERE fo.follower=? AND e.public=1 AND (e.watched=1 OR length(trim(e.review))>0) ORDER BY e.updated DESC LIMIT 100''',(session['uid'],)))

@app.route('/api/users/<int:uid>')
def profile(uid):
 u=one('SELECT id,username,bio,location,created,avatar IS NOT NULL has_avatar FROM users WHERE id=?',(uid,))
 if not u:return err('Usuário não encontrado.',404)
 u['stats']=one('SELECT count(CASE WHEN watched=1 THEN 1 END) watched,count(CASE WHEN review!="" THEN 1 END) reviews,count(CASE WHEN watchlist=1 THEN 1 END) watchlist,count(CASE WHEN watched=1 AND substr(COALESCE(watched_date,updated),1,4)=strftime("%Y","now") THEN 1 END) this_year FROM entries WHERE user_id=? AND (public=1 OR user_id=?)',(uid,session.get('uid',0)));u['followers']=one('SELECT count(*) n FROM follows WHERE following=?',(uid,))['n'];u['following']=one('SELECT count(*) n FROM follows WHERE follower=?',(uid,))['n'];u['is_following']=bool(one('SELECT 1 FROM follows WHERE follower=? AND following=?',(session.get('uid',0),uid)));u['recent']=rows('SELECT f.*,e.rating user_rating,e.watched_date FROM films f JOIN entries e ON e.film_id=f.id WHERE e.user_id=? AND e.watched=1 AND (e.public=1 OR e.user_id=?) ORDER BY e.updated DESC LIMIT 8',(uid,session.get('uid',0)));u['public_diary']=rows('SELECT d.watched_date,d.rating,d.rewatch,f.id,f.title,f.poster FROM diary_sessions d JOIN films f ON f.id=d.film_id WHERE d.user_id=? AND (d.public=1 OR d.user_id=?) ORDER BY d.watched_date DESC,d.id DESC LIMIT 8',(uid,session.get('uid',0)))
 u['public_watchlist']=rows('SELECT f.* FROM entries e JOIN films f ON f.id=e.film_id WHERE e.user_id=? AND e.watchlist=1 AND (e.public=1 OR e.user_id=?) ORDER BY e.updated DESC LIMIT 8',(uid,session.get('uid',0)))
 u['favorites']=rows('SELECT f.* FROM films f JOIN favorites x ON x.film_id=f.id WHERE x.user_id=? ORDER BY x.position',(uid,))
 u['lists']=rows('SELECT id,title,description,public FROM lists WHERE user_id=? AND (public=1 OR user_id=?) ORDER BY created DESC LIMIT 8',(uid,session.get('uid',0)))
 u['reviews']=rows('SELECT e.id,e.film_id,e.rating,e.review,e.updated,u.id user_id,u.username,u.avatar IS NOT NULL has_avatar,f.title,f.poster,f.year,(SELECT count(*) FROM likes WHERE entry_id=e.id) likes,EXISTS(SELECT 1 FROM likes WHERE entry_id=e.id AND user_id=?) liked FROM entries e JOIN users u ON u.id=e.user_id JOIN films f ON f.id=e.film_id WHERE e.user_id=? AND length(trim(e.review))>0 AND (e.public=1 OR e.user_id=?) ORDER BY e.updated DESC LIMIT 8',(session.get('uid',0),uid,session.get('uid',0)))
 return jsonify(u)

@app.route('/api/users/<int:uid>/connections')
def connections(uid):
 if not one('SELECT id FROM users WHERE id=?',(uid,)):return err('Usuário não encontrado.',404)
 if request.args.get('type')=='following':
  return jsonify(rows('SELECT u.id,u.username,u.avatar IS NOT NULL has_avatar FROM follows f JOIN users u ON u.id=f.following WHERE f.follower=? ORDER BY u.username LIMIT 100',(uid,)))
 return jsonify(rows('SELECT u.id,u.username,u.avatar IS NOT NULL has_avatar FROM follows f JOIN users u ON u.id=f.follower WHERE f.following=? ORDER BY u.username LIMIT 100',(uid,)))

@app.route('/api/profile',methods=['POST'])
@auth
def update_profile():
 d=data();bio=str(d.get('bio','')).strip();location=str(d.get('location','')).strip()
 if len(bio)>500 or len(location)>100:return err('Texto muito longo.')
 c=db();c.execute('UPDATE users SET bio=?,location=? WHERE id=?',(bio,location,session['uid']));c.commit();c.close();return jsonify(ok=True)
@app.route('/api/follow/<int:uid>',methods=['POST'])
@auth
def follow(uid):
 if uid==session['uid'] or not one('SELECT id FROM users WHERE id=?',(uid,)):return err('Usuário inválido.')
 c=db();existing=c.execute('SELECT 1 FROM follows WHERE follower=? AND following=?',(session['uid'],uid)).fetchone()
 if existing:c.execute('DELETE FROM follows WHERE follower=? AND following=?',(session['uid'],uid))
 else:c.execute('INSERT INTO follows(follower,following,created) VALUES (?,?,CURRENT_TIMESTAMP)',(session['uid'],uid))
 c.commit();c.close();return jsonify(ok=True)
@app.route('/api/search')
def search():
 q='%'+request.args.get('q','').strip()+'%'
 return jsonify(users=rows('SELECT id,username,avatar IS NOT NULL has_avatar FROM users WHERE username LIKE ? LIMIT 10',(q,)),lists=rows('SELECT id,title FROM lists WHERE public=1 AND title LIKE ? LIMIT 10',(q,)),people=[])

@app.route('/api/notifications')
@auth
def notifications():
 uid=session['uid'];items=[]
 for r in rows('SELECT u.id user_id,u.username,u.avatar IS NOT NULL has_avatar,f.created at FROM follows f JOIN users u ON u.id=f.follower WHERE f.following=? ORDER BY f.created DESC LIMIT 20',(uid,)):
  items.append(dict(type='follow',**r))
 for r in rows('SELECT u.id user_id,u.username,u.avatar IS NOT NULL has_avatar,l.created at,f.id film_id,f.title film_title FROM likes l JOIN entries e ON e.id=l.entry_id JOIN users u ON u.id=l.user_id JOIN films f ON f.id=e.film_id WHERE e.user_id=? AND l.user_id!=? ORDER BY l.created DESC LIMIT 20',(uid,uid)):
  items.append(dict(type='like',**r))
 for r in rows('SELECT u.id user_id,u.username,u.avatar IS NOT NULL has_avatar,c.created at,f.id film_id,f.title film_title FROM comments c JOIN entries e ON e.id=c.entry_id JOIN users u ON u.id=c.user_id JOIN films f ON f.id=e.film_id WHERE e.user_id=? AND c.user_id!=? ORDER BY c.created DESC LIMIT 20',(uid,uid)):
  items.append(dict(type='comment',**r))
 for r in rows('SELECT u.id user_id,u.username,u.avatar IS NOT NULL has_avatar,e.updated at,f.id film_id,f.title film_title FROM entries e JOIN follows fo ON fo.following=e.user_id JOIN users u ON u.id=e.user_id JOIN films f ON f.id=e.film_id WHERE fo.follower=? AND e.public=1 AND e.watched=1 ORDER BY e.updated DESC LIMIT 15',(uid,)):
  items.append(dict(type='review',**r))
 items.sort(key=lambda x:x.get('at') or '',reverse=True)
 return jsonify(items[:40])

@app.route('/<path:path>')
def spa(path):
 if path.startswith('api/'): return err('Rota não encontrada.',404)
 return send_from_directory(app.static_folder,'index.html')

if __name__=='__main__': app.run(host='0.0.0.0',port=int(os.environ.get('PORT',3000)),debug=False)
