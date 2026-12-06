"""Catálogo editorial inicial e metadados de plataforma.

Cada jogo é uma tupla de 11 campos, na ordem da tabela `films`:
id, title, original, year, poster, backdrop, studio, genre, runtime, synopsis, rating.
"""

FILMS = [
    (1, 'Elden Ring', 'Elden Ring', 2022, '/steam/1245620/library_600x900.jpg', '/steam/1245620/library_hero.jpg', 'FromSoftware', 'RPG', 0, 'Explore as Terras Intermédias, enfrente semideuses e descubra os mistérios do Círculo Prístino.', 0.0),
    (2, 'Stardew Valley', 'Stardew Valley', 2016, '/steam/413150/library_600x900.jpg', '/steam/413150/library_hero.jpg', 'ConcernedApe', 'Simulação', 0, 'Herde uma antiga fazenda, cultive a terra e construa uma nova vida em Pelican Town.', 0.0),
    (3, 'The Witcher 3: Wild Hunt', 'The Witcher 3: Wild Hunt', 2015, '/steam/292030/library_600x900.jpg', '/steam/292030/library_hero.jpg', 'CD Projekt Red', 'RPG', 0, 'Acompanhe Geralt de Rívia em uma jornada por um mundo aberto repleto de histórias e monstros.', 0.0),
    (4, 'Hades', 'Hades', 2020, '/steam/1145360/library_600x900.jpg', '/steam/1145360/library_hero.jpg', 'Supergiant Games', 'Ação', 0, 'Desafie o deus dos mortos enquanto luta para escapar do Submundo em uma aventura roguelike.', 0.0),
    (5, 'Hollow Knight', 'Hollow Knight', 2017, '/steam/367520/library_600x900.jpg', '/steam/367520/library_hero.jpg', 'Team Cherry', 'Aventura', 0, 'Explore as profundezas de Hallownest, um reino subterrâneo cheio de segredos e desafios.', 0.0),
    (6, 'Baldur’s Gate 3', "Baldur's Gate 3", 2023, '/steam/1086940/library_600x900.jpg', '/steam/1086940/library_hero.jpg', 'Larian Studios', 'RPG', 0, 'Reúna seu grupo e volte aos Reinos Esquecidos em uma aventura de escolhas e consequências.', 0.0),
    (7, 'Red Dead Redemption 2', 'Red Dead Redemption 2', 2019, '/steam/1174180/library_600x900.jpg', '/steam/1174180/library_hero.jpg', 'Rockstar Games', 'Aventura', 0, 'Viva a história de Arthur Morgan e da gangue Van der Linde no fim da era do Velho Oeste.', 0.0),
    (8, 'Celeste', 'Celeste', 2018, '/steam/504230/library_600x900.jpg', '/steam/504230/library_hero.jpg', 'Maddy Makes Games', 'Plataforma', 0, 'Ajude Madeline a enfrentar seus medos enquanto escala a montanha Celeste.', 0.0),
    (9, 'Portal 2', 'Portal 2', 2011, '/steam/620/library_600x900.jpg', '/steam/620/library_hero.jpg', 'Valve', 'Quebra-cabeça', 0, 'Resolva desafios usando portais em uma aventura pelo laboratório Aperture Science.', 0.0),
    (10, 'Cyberpunk 2077', 'Cyberpunk 2077', 2020, '/steam/1091500/library_600x900.jpg', '/steam/1091500/library_hero.jpg', 'CD Projekt Red', 'RPG', 0, 'Torne-se um mercenário em Night City, uma metrópole obcecada por poder e tecnologia.', 0.0),
    (11, 'Undertale', 'Undertale', 2015, '/steam/391540/library_600x900.jpg', '/steam/391540/library_hero.jpg', 'Toby Fox', 'RPG', 0, 'Explore o subterrâneo e descubra um mundo onde ninguém precisa morrer.', 0.0),
    (12, 'Sekiro: Shadows Die Twice', 'Sekiro: Shadows Die Twice', 2019, '/steam/814380/library_600x900.jpg', '/steam/814380/library_hero.jpg', 'FromSoftware', 'Ação', 0, 'Trace seu caminho de vingança em uma versão fantástica do Japão do período Sengoku.', 0.0),
    (13, 'The Sims 4', 'The Sims 4', 2014, '/steam/1222670/library_600x900.jpg', '/steam/1222670/library_hero.jpg', 'Maxis', 'Simulação', 0, 'Crie Sims únicos, construa casas e conte as histórias que imaginar.', 0.0),
    (14, 'Horizon Zero Dawn', 'Horizon Zero Dawn', 2020, '/steam/1151640/library_600x900.jpg', '/steam/1151640/library_hero.jpg', 'Guerrilla Games', 'Aventura', 0, 'Acompanhe Aloy em um mundo selvagem dominado por máquinas misteriosas.', 0.0),
    (15, 'Grand Theft Auto V', 'Grand Theft Auto V', 2015, '/steam/271590/library_600x900.jpg', '/steam/271590/library_hero.jpg', 'Rockstar Games', 'Ação', 0, 'Explore Los Santos e acompanhe três protagonistas em uma história de crimes e ambição.', 0.0),
    (16, 'Factorio', 'Factorio', 2020, '/steam/427520/library_600x900.jpg', '/steam/427520/library_hero.jpg', 'Wube Software', 'Estratégia', 0, 'Construa, automatize e defenda fábricas em um planeta alienígena.', 0.0),
    # A trilogia clássica saiu da Steam e o import não a alcança; entra à mão.
    # Capas seguem no CDN da Steam e foram conferidas.
    (17, 'Grand Theft Auto III', 'Grand Theft Auto III', 2001, '/steam/12100/library_600x900.jpg', '/steam/12100/library_hero.jpg', 'Rockstar Games', 'Ação', 0, 'Chegue a Liberty City e suba na máfia em um dos jogos que definiram o mundo aberto.', 0.0),
    (18, 'Grand Theft Auto: Vice City', 'Grand Theft Auto: Vice City', 2002, '/steam/12110/library_600x900.jpg', '/steam/12110/library_hero.jpg', 'Rockstar Games', 'Ação', 0, 'Miami dos anos 80: neon, trilha synthwave e uma escalada criminosa ao som das rádios.', 0.0),
    (19, 'Grand Theft Auto: San Andreas', 'Grand Theft Auto: San Andreas', 2004, '/steam/12120/library_600x900.jpg', '/steam/12120/library_hero.jpg', 'Rockstar Games', 'Ação', 0, 'CJ volta a Los Santos para reconstruir a família e cruzar três cidades inteiras.', 0.0),
]

# Plataformas por id, para os registros anteriores à coluna `films.platforms`.
PLATFORMS = {
    1: 'PC · PlayStation · Xbox',
    2: 'PC · PlayStation · Xbox · Nintendo Switch · Mobile',
    3: 'PC · PlayStation · Xbox · Nintendo Switch',
    4: 'PC · PlayStation · Xbox · Nintendo Switch · Mobile',
    5: 'PC · PlayStation · Xbox · Nintendo Switch',
    6: 'PC · PlayStation · Xbox · macOS',
    7: 'PC · PlayStation · Xbox',
    8: 'PC · PlayStation · Xbox · Nintendo Switch',
    9: 'PC · PlayStation · Xbox · Nintendo Switch',
    10: 'PC · PlayStation · Xbox',
    11: 'PC · PlayStation · Xbox · Nintendo Switch',
    12: 'PC · PlayStation · Xbox',
    13: 'PC · PlayStation · Xbox',
    14: 'PC · PlayStation',
    15: 'PC · PlayStation · Xbox',
    16: 'PC · Nintendo Switch',
    17: 'PC · PlayStation · Xbox · Mobile',
    18: 'PC · PlayStation · Xbox · Mobile',
    19: 'PC · PlayStation · Xbox · Mobile',
}

EDITORIAL_USER = {
    "username": "savepoint.editorial",
    "email": "editorial@savepoint.invalid",
    "password": "!",
    "bio": "Seleções editoriais do Savepoint.",
}

EDITORIAL_LISTS = [
    ('Mundos para se perder', 'Grandes aventuras e mundos para explorar.', [1, 3, 6, 7]),
    ('Indies para amar', 'Jogos independentes que deixam sua marca.', [4, 5, 8, 11]),
    ('Para jogar sem pressa', 'Jogos para voltar sempre que quiser.', [2, 13, 16, 9]),
]

# Nota Metacritic dos jogos curados, conferida na API da Steam.
# The Sims 4 e Horizon Zero Dawn ficam de fora: a Steam não devolve nota para
# eles e chutar valor seria pior do que não mostrar selo nenhum.
METACRITIC = {
    1: 94,   # Elden Ring
    2: 89,   # Stardew Valley
    3: 93,   # The Witcher 3
    4: 93,   # Hades
    5: 87,   # Hollow Knight
    6: 96,   # Baldur's Gate 3
    7: 93,   # Red Dead Redemption 2
    8: 88,   # Celeste
    9: 95,   # Portal 2
    10: 86,  # Cyberpunk 2077
    11: 92,  # Undertale
    12: 88,  # Sekiro
    15: 96,  # Grand Theft Auto V
    16: 90,  # Factorio
    17: 93,  # GTA III
    18: 94,  # GTA Vice City
    19: 93,  # GTA San Andreas
}

# Tempo médio para zerar, em horas: (só a história, história + extras, 100%).
#
# How Long to Beat não tem API pública, então estes valores são editoriais —
# referência arredondada das médias publicadas, não leitura ao vivo. Jogos
# importados da Steam ficam sem eles, e a ficha esconde o bloco quando falta.
# A média das horas que os usuários registram aparece ao lado, essa sim real.
HLTB = {
    1: (58, 100, 133),    # Elden Ring
    2: (52, 95, 159),     # Stardew Valley
    3: (51, 103, 174),    # The Witcher 3
    4: (21, 47, 93),      # Hades
    5: (27, 41, 63),      # Hollow Knight
    6: (68, 108, 179),    # Baldur's Gate 3
    7: (50, 82, 175),     # Red Dead Redemption 2
    8: (8, 15, 34),       # Celeste
    9: (8, 11, 16),       # Portal 2
    10: (25, 60, 104),    # Cyberpunk 2077
    11: (7, 11, 20),      # Undertale
    12: (30, 45, 71),     # Sekiro
    13: (18, 45, 130),    # The Sims 4
    14: (23, 39, 61),     # Horizon Zero Dawn
    15: (32, 49, 84),     # Grand Theft Auto V
    16: (42, 90, 200),    # Factorio
    17: (12, 17, 27),     # GTA III
    18: (12, 18, 29),     # GTA Vice City
    19: (18, 26, 45),     # GTA San Andreas
}


# --------------------------------------------------------------------------- #
# Grand Theft Auto VI
# --------------------------------------------------------------------------- #

# Fora da Steam, então a capa mora no próprio app (static/posters/gta6.jpg) em
# vez do CDN. O id vem do banco na inserção; aqui só os campos de conteúdo.
GTA6 = {
    'title': 'Grand Theft Auto VI',
    'original': 'Grand Theft Auto VI',
    'year': 2026,
    'poster': '/static/posters/gta6.jpg',
    'backdrop': '/static/posters/gta6.jpg',
    'studio': 'Rockstar Games',
    'genre': 'Ação',
    'synopsis': (
        'Vice City, estado da Flórida. Lucia e Jason se veem no centro de uma '
        'trama criminal que atravessa o estado mais perigoso dos Estados Unidos '
        '— e a única saída é fazer o golpe certo.'
    ),
}

# Ficha técnica da aba "Detalhes". Guardado como JSON numa coluna só: é
# conteúdo de exibição, não entra em consulta.
GTA6_DETAILS = {
    'genres': ['Tiro', 'Corrida', 'Aventura'],
    'themes': ['Ação', 'Comédia', 'Sandbox', 'Mundo aberto'],
    'modes': ['Um jogador', 'Multijogador', 'Cooperativo'],
    'perspectives': ['Primeira pessoa', 'Terceira pessoa'],
    'crew': [{'name': 'Sam Houser', 'role': 'Produtor'}],
    'releases': [
        {'platform': 'PlayStation 5', 'date': '2026-11-19'},
        {'platform': 'Xbox Series X|S', 'date': '2026-11-19'},
    ],
    'languages': [
        {'name': 'Chinês (simplificado)', 'subs': True, 'ui': True, 'audio': False},
        {'name': 'Chinês (tradicional)', 'subs': True, 'ui': True, 'audio': False},
        {'name': 'Inglês', 'subs': True, 'ui': True, 'audio': True},
        {'name': 'Francês', 'subs': True, 'ui': True, 'audio': False},
        {'name': 'Alemão', 'subs': True, 'ui': True, 'audio': False},
        {'name': 'Italiano', 'subs': True, 'ui': True, 'audio': False},
        {'name': 'Japonês', 'subs': True, 'ui': True, 'audio': False},
        {'name': 'Coreano', 'subs': True, 'ui': True, 'audio': False},
        {'name': 'Polonês', 'subs': True, 'ui': True, 'audio': False},
    ],
    'story': (
        'Lucia foi solta da penitenciária de Leonida e quer reconstruir a vida '
        'ao lado de Jason. O que começa como um plano pequeno cresce até virar '
        'a maior caçada do estado.'
    ),
}

GTA6_PLATFORMS = 'PlayStation 5 · Xbox Series X|S'
