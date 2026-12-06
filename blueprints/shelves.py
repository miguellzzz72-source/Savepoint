"""Prateleiras da home: fileiras curadas por regra, estúdio, plataforma ou lista fixa.

Cada prateleira é declarada uma vez aqui e resolvida em SQL a cada requisição.
Prateleira que não junta jogos suficientes desaparece sozinha: o catálogo manda,
não a vontade de preencher a tela.
"""

import re
import sqlite3

from flask import Blueprint, jsonify

import db

bp = Blueprint('shelves', __name__)

MIN_ITEMS = 4
LIMIT = 12

# Ruído de edição que faz o mesmo jogo aparecer duas vezes ("Remastered", "GOTY"...).
_EDITION = re.compile(
    r"\b(goty|game of the year|definitive|complete|deluxe|ultimate|remastered|"
    r"enhanced|special|director'?s cut|edition|collection|remake|trilogy|"
    r"bundle|pack|classic|vr)\b"
)

FIELDS = ('id', 'title', 'year', 'poster', 'backdrop', 'rating', 'genre', 'director', 'platforms')

TWO_D = [
    'Hollow Knight', 'Celeste', 'Dead Cells', 'Undertale', 'Sonic Mania',
    'Blasphemous', 'Ori and the Blind Forest', 'Cuphead', 'Shovel Knight',
    'Katana ZERO', 'Hyper Light Drifter', 'Terraria', 'Stardew Valley',
    'Brotato', 'Vampire Survivors', 'The Binding of Isaac', 'Enter the Gungeon',
    'INSIDE', 'Castle Crashers',
]

SPORTS = [
    'EA SPORTS FC', 'NBA 2K', 'Madden', 'Forza Horizon', 'WWE 2K',
    'eFootball', 'F1 Manager', 'PGA TOUR 2K', 'Forza Motorsport',
]

FREE_TO_PLAY = [
    'Limbus Company', 'Warframe', 'Path of Exile', 'Destiny 2',
    'Counter-Strike', 'Apex Legends', 'Dota 2', 'Team Fortress 2',
    'Marvel Rivals', 'The First Descendant', 'Transformice',
]

GTA = [
    'Grand Theft Auto: San Andreas', 'Grand Theft Auto: Vice City',
    'Grand Theft Auto III', 'Grand Theft Auto IV', 'Grand Theft Auto V',
]


def normalize(title):
    """Chave de comparação: sem marca registrada, sem sufixo de edição."""
    text = (title or '').lower()
    text = re.sub(r'[™®©]', '', text)
    text = _EDITION.sub(' ', text)
    return re.sub(r'[^a-z0-9]+', '', text)


def _dedupe(rows, limit=LIMIT):
    seen = set()
    unique = []
    for row in rows:
        key = normalize(row['title'])
        if not key or key in seen:
            continue
        seen.add(key)
        unique.append(row)
        if len(unique) >= limit:
            break
    return unique


def _query(where, args=(), order='rating DESC, title ASC', limit=60):
    return db.rows(
        f'SELECT * FROM films WHERE {where} ORDER BY {order} LIMIT ?',
        tuple(args) + (limit,),
    )


def _curated(titles):
    """Resolve títulos conhecidos para linhas reais. O que não existe é ignorado."""
    found = []
    for title in titles:
        key = normalize(title)
        if not key:
            continue
        candidates = db.rows('SELECT * FROM films WHERE lower(title) LIKE ?', (f'%{title.lower()}%',))
        ranked = sorted(
            candidates,
            # Casa exato primeiro, depois o título mais curto: "GTA V" ganha de
            # "GTA V Enhanced", que normaliza para a mesma chave.
            key=lambda row: (
                normalize(row['title']) != key,
                len(normalize(row['title'])),
                len(row['title']),
            ),
        )
        for row in ranked:
            candidate = normalize(row['title'])
            if candidate == key or candidate.startswith(key):
                found.append(row)
                break
    return found


def _console():
    return _query(
        "(platforms LIKE '%PlayStation%' OR platforms LIKE '%Xbox%' OR platforms LIKE '%Nintendo%')",
        order='rating DESC, year DESC',
        limit=40,
    )


# (slug, título, construtor, link do "Ver tudo", prioridade de escolha)
# A prioridade decide quem escolhe primeiro, não a ordem na tela: as prateleiras
# mais específicas (estúdio, lista fixa, plataforma) ficam com seus jogos antes
# que as genéricas (nota alta) consumam o catálogo.
SHELVES = [
    (
        'comunidade',
        'Favoritos da comunidade',
        lambda: _query('rating >= ?', (4.5,), 'rating DESC, title ASC', 90),
        '/explorar',
        90,
    ),
    (
        'gta',
        'A saga GTA',
        lambda: _curated(GTA),
        '/explorar?q=Grand Theft Auto',
        5,
    ),
    (
        'fromsoftware',
        'Da FromSoftware',
        lambda: _query("director LIKE ?", ('%FromSoftware%',), 'year DESC, rating DESC', 40),
        '/explorar?q=FromSoftware',
        10,
    ),
    (
        'adrenalina',
        'Quer adrenalina?',
        lambda: _query(
            "(genre = 'Corrida' OR (genre = 'Ação' AND ("
            "lower(synopsis) LIKE '%shooter%' OR lower(synopsis) LIKE '%first-person%' "
            "OR lower(synopsis) LIKE '%fps%' OR lower(synopsis) LIKE '%fast-paced%'))) "
            "AND rating >= ?",
            (4.2,),
            'rating DESC, year DESC',
            90,
        ),
        '/explorar?g=Ação',
        60,
    ),
    (
        'viciar',
        'Quer se viciar?',
        lambda: _query(
            "genre IN ('RPG', 'Simulação', 'Estratégia') AND rating >= ?",
            (4.2,),
            'rating DESC, year DESC',
            90,
        ),
        '/explorar?g=RPG',
        70,
    ),
    (
        'classicos',
        'Clássicos geracionais',
        lambda: _query('year <= ? AND rating >= ?', (2015, 4.4), 'rating DESC, year ASC', 90),
        '/explorar',
        40,
    ),
    (
        'indies',
        'Indies para descobrir',
        lambda: _query("genre = 'Indie' AND rating >= ?", (4.0,), 'rating DESC, year DESC', 60),
        '/explorar?g=Indie',
        50,
    ),
    (
        'dois-d',
        '2D que viraram arte',
        lambda: _curated(TWO_D),
        None,
        20,
    ),
    (
        'esportes',
        'Esportes',
        lambda: _curated(SPORTS) + _query("genre = 'Esportes'", (), 'rating DESC', 20),
        None,
        25,
    ),
    (
        'gratuitos',
        'Grátis pra jogar',
        lambda: _curated(FREE_TO_PLAY),
        None,
        30,
    ),
    (
        'console',
        'Jogos de console',
        _console,
        None,
        35,
    ),
]


@bp.route('/api/shelves')
def shelves():
    # Um jogo escolhido não volta em outra fileira: a home não repete título.
    used = set()
    built = {}
    for slug, title, build, link, _ in sorted(SHELVES, key=lambda item: item[4]):
        try:
            # Busca folgada: parte dos candidatos será descartada por já ter
            # aparecido em outra prateleira.
            rows = _dedupe(build(), limit=LIMIT * 5)
        except sqlite3.Error:
            # Uma prateleira com problema de dados não derruba a home inteira.
            continue
        picked = [row for row in rows if normalize(row['title']) not in used][:LIMIT]
        if len(picked) < MIN_ITEMS:
            continue
        used.update(normalize(row['title']) for row in picked)
        built[slug] = {
            'slug': slug,
            'title': title,
            'link': link,
            'items': [{field: row[field] for field in FIELDS} for row in picked],
        }
    # A ordem na tela é a declarada em SHELVES, não a ordem de escolha.
    return jsonify([built[slug] for slug, *_ in SHELVES if slug in built])
