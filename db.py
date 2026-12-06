"""Conexão SQLite, consultas e migrações versionadas.

Cada migração é aplicada uma única vez e registrada em `schema_migrations`.
Bancos criados antes deste módulo (com a tabela legada `migrations`) são
reconhecidos e não recebem o mesmo passo duas vezes.
"""

import json
import os
import re
import sqlite3
from contextlib import closing, contextmanager

import seed

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_PATH = os.path.join(BASE_DIR, 'savepoint.db')

_path = os.environ.get('DATABASE_PATH', DEFAULT_PATH)


def configure(path):
    """Define o arquivo do banco (usado pelos testes e pelo entrypoint)."""
    global _path
    _path = path


def database_path():
    return _path


def connect():
    conn = sqlite3.connect(_path, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys=ON')
    conn.execute('PRAGMA busy_timeout=10000')
    return conn


@contextmanager
def transaction():
    """Conexão com commit no sucesso, rollback no erro e fechamento garantido."""
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def rows(sql, args=()):
    with closing(connect()) as conn:
        return [dict(row) for row in conn.execute(sql, args).fetchall()]


def one(sql, args=()):
    result = rows(sql, args)
    return result[0] if result else None


def scalar(sql, args=(), default=None):
    with closing(connect()) as conn:
        row = conn.execute(sql, args).fetchone()
        return row[0] if row and row[0] is not None else default


def execute(sql, args=()):
    with closing(connect()) as conn:
        cur = conn.execute(sql, args)
        conn.commit()
        return cur


# --------------------------------------------------------------------------- #
# Esquema                                                                     #
# --------------------------------------------------------------------------- #

BASELINE = """
CREATE TABLE IF NOT EXISTS users(
    id INTEGER PRIMARY KEY,
    username TEXT UNIQUE NOT NULL COLLATE NOCASE,
    email TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password TEXT NOT NULL,
    bio TEXT DEFAULT '',
    location TEXT DEFAULT '',
    created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS films(
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    original TEXT,
    year INTEGER,
    poster TEXT,
    backdrop TEXT,
    director TEXT,
    genre TEXT,
    runtime INTEGER,
    synopsis TEXT,
    rating REAL
);
CREATE TABLE IF NOT EXISTS entries(
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    film_id INTEGER NOT NULL REFERENCES films(id),
    watched INTEGER DEFAULT 0,
    watchlist INTEGER DEFAULT 0,
    rating INTEGER CHECK(rating BETWEEN 1 AND 5),
    review TEXT DEFAULT '',
    watched_date TEXT,
    rewatch INTEGER DEFAULT 0,
    updated TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, film_id)
);
CREATE TABLE IF NOT EXISTS lists(
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    public INTEGER DEFAULT 1,
    created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS list_films(
    list_id INTEGER REFERENCES lists(id) ON DELETE CASCADE,
    film_id INTEGER REFERENCES films(id),
    position INTEGER DEFAULT 0,
    PRIMARY KEY(list_id, film_id)
);
CREATE TABLE IF NOT EXISTS follows(
    follower INTEGER REFERENCES users(id),
    following INTEGER REFERENCES users(id),
    PRIMARY KEY(follower, following),
    CHECK(follower != following)
);
CREATE TABLE IF NOT EXISTS likes(
    user_id INTEGER REFERENCES users(id),
    entry_id INTEGER REFERENCES entries(id) ON DELETE CASCADE,
    PRIMARY KEY(user_id, entry_id)
);
CREATE TABLE IF NOT EXISTS login_sessions(
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_attempts(ip TEXT NOT NULL, action TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS favorites(
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    film_id INTEGER NOT NULL REFERENCES films(id),
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(user_id, film_id)
);
CREATE TABLE IF NOT EXISTS list_likes(
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    list_id INTEGER REFERENCES lists(id) ON DELETE CASCADE,
    PRIMARY KEY(user_id, list_id)
);
CREATE TABLE IF NOT EXISTS diary_sessions(
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    film_id INTEGER NOT NULL REFERENCES films(id),
    watched_date TEXT NOT NULL,
    rating INTEGER CHECK(rating BETWEEN 1 AND 5),
    review TEXT DEFAULT '',
    rewatch INTEGER NOT NULL DEFAULT 0,
    public INTEGER NOT NULL DEFAULT 1,
    created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS comments(
    id INTEGER PRIMARY KEY,
    entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY);

CREATE INDEX IF NOT EXISTS idx_attempts ON auth_attempts(ip, action, created);
CREATE INDEX IF NOT EXISTS idx_diary_user_date ON diary_sessions(user_id, watched_date DESC);
CREATE INDEX IF NOT EXISTS idx_comments_entry ON comments(entry_id);
CREATE INDEX IF NOT EXISTS idx_entries_user ON entries(user_id);
CREATE INDEX IF NOT EXISTS idx_entries_film ON entries(film_id);
CREATE INDEX IF NOT EXISTS idx_entries_updated ON entries(updated DESC);
CREATE INDEX IF NOT EXISTS idx_list_user ON lists(user_id);
CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following);
CREATE INDEX IF NOT EXISTS idx_likes_entry ON likes(entry_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON login_sessions(user_id);
"""


def _has_column(conn, table, column):
    return any(row['name'] == column for row in conn.execute(f'PRAGMA table_info({table})'))


# Ruído de edição que faz o mesmo jogo aparecer duas vezes ("Remastered", "GOTY").
_EDITION = re.compile(
    r"\b(goty|game of the year|definitive|complete|deluxe|ultimate|remastered|"
    r"enhanced|special|director'?s cut|edition|collection|remake|trilogy|"
    r"bundle|pack|classic|vr)\b"
)


def normalize_title(title):
    """Chave de comparação: sem marca registrada, sem sufixo de edição.

    Mora aqui porque prateleiras, importação e migração precisam da mesma
    regra; `common` importa `db`, então não pode ser o contrário.
    """
    text = (title or '').lower()
    text = re.sub(r'[™®©]', '', text)
    text = _EDITION.sub(' ', text)
    return re.sub(r'[^a-z0-9]+', '', text)


def _legacy_done(conn, name):
    try:
        return bool(conn.execute('SELECT 1 FROM migrations WHERE name=?', (name,)).fetchone())
    except sqlite3.OperationalError:
        return False


def _baseline(conn):
    conn.executescript(BASELINE)
    for table, column, ddl in (
        ('users', 'avatar', 'ALTER TABLE users ADD COLUMN avatar BLOB'),
        ('entries', 'public', 'ALTER TABLE entries ADD COLUMN public INTEGER NOT NULL DEFAULT 1'),
    ):
        if not _has_column(conn, table, column):
            conn.execute(ddl)


def _diary_history(conn):
    """Move as jogatinas antigas de `entries` para o histórico do diário."""
    if _legacy_done(conn, 'diary_v1'):
        return
    conn.execute(
        """INSERT INTO diary_sessions(user_id, film_id, watched_date, rating, review, rewatch)
           SELECT user_id, film_id, COALESCE(watched_date, date(updated)), rating, review, rewatch
           FROM entries WHERE watched=1 AND (watched_date IS NOT NULL OR review != '')"""
    )
    conn.execute("INSERT OR IGNORE INTO migrations(name) VALUES ('diary_v1')")


def _editorial_seed(conn):
    """Catálogo inicial e as três listas da seleção editorial."""
    if _legacy_done(conn, 'editorial_games_v1'):
        return
    conn.executemany(
        """INSERT OR IGNORE INTO films(id, title, original, year, poster, backdrop,
                                       director, genre, runtime, synopsis, rating)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
        seed.FILMS,
    )
    user = seed.EDITORIAL_USER
    conn.execute(
        'INSERT OR IGNORE INTO users(username, email, password, bio) VALUES (?,?,?,?)',
        (user['username'], user['email'], user['password'], user['bio']),
    )
    editor = conn.execute('SELECT id FROM users WHERE username=?', (user['username'],)).fetchone()['id']
    for title, description, ids in seed.EDITORIAL_LISTS:
        list_id = conn.execute(
            'INSERT INTO lists(user_id, title, description, public) VALUES (?,?,?,1)',
            (editor, title, description),
        ).lastrowid
        conn.executemany(
            'INSERT INTO list_films(list_id, film_id, position) VALUES (?,?,?)',
            [(list_id, film_id, index) for index, film_id in enumerate(ids)],
        )
    conn.execute("INSERT OR IGNORE INTO migrations(name) VALUES ('editorial_games_v1')")


def _interaction_timestamps(conn):
    """Seguidores e curtidas passam a registrar quando aconteceram."""
    for table in ('follows', 'likes'):
        if not _has_column(conn, table, 'created'):
            conn.execute(f'ALTER TABLE {table} ADD COLUMN created TEXT')
        conn.execute(f'UPDATE {table} SET created=CURRENT_TIMESTAMP WHERE created IS NULL')


def _search_index(conn):
    """Índice de busca textual sobre título, estúdio e gênero."""
    try:
        conn.executescript(
            """
            CREATE VIRTUAL TABLE IF NOT EXISTS films_fts USING fts5(
                title, original, director, genre,
                content='films', content_rowid='id'
            );
            CREATE TRIGGER IF NOT EXISTS films_fts_ai AFTER INSERT ON films BEGIN
                INSERT INTO films_fts(rowid, title, original, director, genre)
                VALUES (new.id, new.title, new.original, new.director, new.genre);
            END;
            CREATE TRIGGER IF NOT EXISTS films_fts_ad AFTER DELETE ON films BEGIN
                INSERT INTO films_fts(films_fts, rowid, title, original, director, genre)
                VALUES ('delete', old.id, old.title, old.original, old.director, old.genre);
            END;
            CREATE TRIGGER IF NOT EXISTS films_fts_au AFTER UPDATE ON films BEGIN
                INSERT INTO films_fts(films_fts, rowid, title, original, director, genre)
                VALUES ('delete', old.id, old.title, old.original, old.director, old.genre);
                INSERT INTO films_fts(rowid, title, original, director, genre)
                VALUES (new.id, new.title, new.original, new.director, new.genre);
            END;
            """
        )
        conn.execute("INSERT INTO films_fts(films_fts) VALUES ('rebuild')")
    except sqlite3.OperationalError:
        # SQLite sem FTS5: a busca cai no LIKE.
        pass


def _profile_banner(conn):
    """Cada perfil pode ter uma imagem de capa própria."""
    if not _has_column(conn, 'users', 'banner'):
        conn.execute('ALTER TABLE users ADD COLUMN banner BLOB')


def _game_platforms(conn):
    """Plataformas deixam de ser um mapa fixo no código."""
    if not _has_column(conn, 'films', 'platforms'):
        conn.execute('ALTER TABLE films ADD COLUMN platforms TEXT')
    for film_id, platforms in seed.PLATFORMS.items():
        conn.execute(
            'UPDATE films SET platforms=? WHERE id=? AND (platforms IS NULL OR platforms="")',
            (platforms, film_id),
        )


def _user_language(conn):
    """Idioma da interface acompanha a conta, não só o navegador."""
    if not _has_column(conn, 'users', 'lang'):
        conn.execute("ALTER TABLE users ADD COLUMN lang TEXT NOT NULL DEFAULT 'pt-BR'")


def _gta_classics(conn):
    """Trilogia clássica do GTA, que saiu da Steam e o import não alcança."""
    rows = [film for film in seed.FILMS if film[0] >= 17]
    conn.executemany(
        """INSERT OR IGNORE INTO films(id, title, original, year, poster, backdrop,
                                       director, genre, runtime, synopsis, rating)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
        rows,
    )
    for film_id, platforms in seed.PLATFORMS.items():
        if film_id < 17:
            continue
        conn.execute(
            'UPDATE films SET platforms=? WHERE id=? AND (platforms IS NULL OR platforms="")',
            (platforms, film_id),
        )


def _pro_plan(conn):
    """Plano do usuário. `pro_until` vazio significa Pro sem prazo."""
    if not _has_column(conn, 'users', 'plan'):
        conn.execute("ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'")
    if not _has_column(conn, 'users', 'pro_until'):
        conn.execute('ALTER TABLE users ADD COLUMN pro_until TEXT')


def _player_journey(conn):
    """Status, plataforma e horas no registro; trailer e tempos no jogo.

    O registro nasceu como dois booleanos (`watched`/`watchlist`), que não dão
    conta de "jogando", "abandonado" ou "platinado". A coluna `status` passa a
    ser a verdade; `watched` e `watchlist` continuam existindo porque
    prateleiras, estatísticas e feed já consultam os dois, e são reescritos a
    cada gravação para não haver divergência.
    """
    for table, column, ddl in (
        ('entries', 'status', 'ALTER TABLE entries ADD COLUMN status TEXT'),
        ('entries', 'platform', 'ALTER TABLE entries ADD COLUMN platform TEXT'),
        ('entries', 'hours', 'ALTER TABLE entries ADD COLUMN hours REAL'),
        ('films', 'trailer', 'ALTER TABLE films ADD COLUMN trailer TEXT'),
        ('films', 'metacritic', 'ALTER TABLE films ADD COLUMN metacritic INTEGER'),
        ('films', 'hltb_main', 'ALTER TABLE films ADD COLUMN hltb_main REAL'),
        ('films', 'hltb_extra', 'ALTER TABLE films ADD COLUMN hltb_extra REAL'),
        ('films', 'hltb_complete', 'ALTER TABLE films ADD COLUMN hltb_complete REAL'),
    ):
        if not _has_column(conn, table, column):
            conn.execute(ddl)

    # Quem já tinha registro entra como "zerado" ou "quero jogar": são as duas
    # leituras que o modelo antigo permitia, e inventar outra seria mentira.
    conn.execute("UPDATE entries SET status='completed' WHERE status IS NULL AND watched=1")
    conn.execute("UPDATE entries SET status='backlog' WHERE status IS NULL AND watched=0 AND watchlist=1")


def _game_times(conn):
    """Tempo médio para zerar nos jogos curados (valores editoriais)."""
    for film_id, (main, extra, complete) in seed.HLTB.items():
        conn.execute(
            'UPDATE films SET hltb_main=?, hltb_extra=?, hltb_complete=? WHERE id=?',
            (main, extra, complete, film_id),
        )


def _game_scores(conn):
    """Nota Metacritic dos jogos curados, para o catálogo não depender da rede."""
    for film_id, score in seed.METACRITIC.items():
        conn.execute('UPDATE films SET metacritic=? WHERE id=?', (score, film_id))


def _dedupe_imports(conn):
    """Apaga do catálogo importado o que duplica um jogo curado.

    A Steam lista "Grand Theft Auto V Enhanced" ao lado do "Grand Theft Auto V"
    curado, e os dois apareciam como jogos diferentes na busca. A regra é
    estreita de propósito: só cai linha importada (id alto) que colide com uma
    curada, e só quando ninguém registrou nada nela.
    """
    curated = conn.execute('SELECT id, title FROM films WHERE id < 100').fetchall()
    known = {normalize_title(row['title']): row['id'] for row in curated}

    for row in conn.execute('SELECT id, title FROM films WHERE id >= 2000000').fetchall():
        if normalize_title(row['title']) not in known:
            continue
        used = any(
            conn.execute(f'SELECT 1 FROM {table} WHERE film_id=? LIMIT 1', (row['id'],)).fetchone()
            for table in ('entries', 'favorites', 'list_films', 'diary_sessions')
        )
        if not used:
            conn.execute('DELETE FROM films WHERE id=?', (row['id'],))


def _game_details(conn):
    """Coluna `details` (JSON) e o Grand Theft Auto VI no catálogo.

    A ficha da aba "Detalhes" é conteúdo de exibição — temas, modos,
    perspectiva, idiomas, lançamentos — e não entra em nenhuma consulta, então
    fica num JSON só em vez de virar oito colunas.
    """
    colunas = {row[1] for row in conn.execute('PRAGMA table_info(films)')}
    if 'details' not in colunas:
        conn.execute('ALTER TABLE films ADD COLUMN details TEXT')

    jogo = seed.GTA6
    existente = conn.execute(
        'SELECT id FROM films WHERE original=?', (jogo['original'],)
    ).fetchone()
    if existente:
        film_id = existente[0]
    else:
        film_id = conn.execute(
            """INSERT INTO films(title, original, year, poster, backdrop, director,
                                 genre, runtime, synopsis, rating)
               VALUES (?,?,?,?,?,?,?,0,?,0.0)""",
            (
                jogo['title'], jogo['original'], jogo['year'], jogo['poster'],
                jogo['backdrop'], jogo['studio'], jogo['genre'], jogo['synopsis'],
            ),
        ).lastrowid
    conn.execute('UPDATE films SET platforms=? WHERE id=?', (seed.GTA6_PLATFORMS, film_id))
    conn.execute(
        'UPDATE films SET details=? WHERE id=?',
        (json.dumps(seed.GTA6_DETAILS, ensure_ascii=False), film_id),
    )


MIGRATIONS = [
    ('0001_baseline', _baseline),
    ('0002_diary_history', _diary_history),
    ('0003_editorial_seed', _editorial_seed),
    ('0004_interaction_timestamps', _interaction_timestamps),
    ('0005_search_index', _search_index),
    ('0006_game_platforms', _game_platforms),
    ('0007_profile_banner', _profile_banner),
    ('0008_user_language', _user_language),
    ('0009_gta_classics', _gta_classics),
    ('0010_pro_plan', _pro_plan),
    ('0011_player_journey', _player_journey),
    ('0012_game_times', _game_times),
    ('0013_game_scores', _game_scores),
    ('0014_dedupe_imports', _dedupe_imports),
    ('0015_game_details', _game_details),
]


def init_db():
    """Cria o banco se preciso e aplica as migrações pendentes."""
    with closing(connect()) as conn:
        conn.execute('PRAGMA journal_mode=WAL')
        conn.execute(
            """CREATE TABLE IF NOT EXISTS schema_migrations(
                   version TEXT PRIMARY KEY,
                   applied_at TEXT DEFAULT CURRENT_TIMESTAMP
               )"""
        )
        applied = {row[0] for row in conn.execute('SELECT version FROM schema_migrations')}
        for version, step in MIGRATIONS:
            if version in applied:
                continue
            step(conn)
            conn.execute('INSERT INTO schema_migrations(version) VALUES (?)', (version,))
            conn.commit()
        conn.commit()
    return [version for version, _ in MIGRATIONS]
