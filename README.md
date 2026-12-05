# Savepoint

Rede social para registrar, avaliar e descobrir jogos. Aplicação web instalável
(PWA), mobile-first, com casca de aplicativo no celular e sidebar no desktop.

## Como executar

Requisitos: Python 3.10+ e conexão à internet para as capas (CDN da Steam).

```sh
cd savepoint
python -m venv .venv
. .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
export SECRET_KEY="$(python -c 'import secrets; print(secrets.token_hex(32))')"
python app.py
```

Acesse `http://localhost:3000`. O SQLite `savepoint.db` é criado na primeira
execução. Variáveis disponíveis em `.env.example` (o app não carrega `.env`
automaticamente). Para outra porta: `PORT=3001 python app.py`.

## Arquitetura

```
app.py                 fábrica da aplicação, hooks e ponto de entrada
db.py                  conexão, consultas e migrações versionadas
common.py              sessão, validação, limite por IP e paginação
seed.py                catálogo editorial inicial e metadados
blueprints/pages.py    casco do SPA, manifesto e service worker
blueprints/auth.py     sessão, cadastro, entrada, recuperação de senha
blueprints/catalog.py  descoberta, busca e ficha do jogo
blueprints/library.py  coleção, diário, favoritos e avatar
blueprints/social.py   reviews, curtidas, comentários, feed e avisos
blueprints/lists.py    listas e curtidas de listas
blueprints/profiles.py perfil público, edição e busca unificada
integrations/rawg.py   cliente da RAWG e importação para o catálogo
tools/import_rawg.py   importação em lote pela linha de comando
static/index.html      casco único (meta tags, fontes, módulo de entrada)
static/app.css         design system (tokens, primitivos, telas, desktop)
static/js/core.js      estado, cliente da API com cache, ícones, primitivos
static/js/shell.js     sidebar, barra superior, abas, entrada e cadastro
static/js/screens.js   telas e folhas modais
static/js/app.js       roteador (History API), ações globais, boot
tests/test_api.py      suíte de integração da API
```

- **Roteamento real** (`/jogo/1`, `/perfil/3`), não hash: o Flask devolve o
  casco em qualquer rota não-API e o roteador do cliente assume.
- **Estado único** em `core.js`; requisições `GET` têm cache curto e são
  invalidadas em qualquer mutação.
- **Sem framework e sem build**: módulos ES nativos, ~1.500 linhas de JS
  organizadas por responsabilidade.
- **Ações por delegação** (`data-act`), não `onclick` inline.
- **Backend em blueprints** por domínio, com um módulo único de acesso ao banco.

### Migrações

O esquema evolui por passos numerados em `db.py`, registrados em
`schema_migrations` e aplicados uma única vez:

| Versão | O que faz |
| --- | --- |
| `0001_baseline` | tabelas, colunas de avatar/visibilidade e índices |
| `0002_diary_history` | move as jogatinas antigas para o histórico |
| `0003_editorial_seed` | catálogo inicial e listas editoriais |
| `0004_interaction_timestamps` | data em seguidores e curtidas |
| `0005_search_index` | índice FTS5 de título, estúdio e gênero |
| `0006_game_platforms` | plataformas deixam de ser mapa fixo no código |

Bancos criados antes deste módulo são reconhecidos e não recebem o mesmo passo
duas vezes; rodar `init()` de novo é seguro.

### Paginação

Listas aceitam `limit` e `offset` e devolvem o total em `X-Total-Count`
(`/api/reviews`, `/api/feed`, `/api/diary`, `/api/entries`, `/api/lists`).

### Rotas de tela

| Rota | Tela |
| --- | --- |
| `/` | Início (visitante vê a apresentação) |
| `/login`, `/cadastro`, `/recuperar` | Entrada e recuperação de senha |
| `/explorar` | Busca e catálogo com filtro por gênero |
| `/jogo/:id` | Ficha do jogo, notas, reviews, relacionados |
| `/review/:id` | Compositor de review (data, nota, texto) |
| `/perfil/:id` | Perfil, estatísticas, favoritos, histórico |
| `/diario`, `/quero-jogar` | Registros e fila do usuário |
| `/listas`, `/lista/:id` | Listas públicas e privadas |
| `/comunidade`, `/notificacoes` | Reviews da comunidade e atividade |
| `/ajustes` | Edição de perfil |

### Endpoints principais

`/api/session`, `/api/auth/{register,login,logout}`, `/api/discover`,
`/api/films`, `/api/films/<id>`, `/api/entries`, `/api/diary`,
`/api/diary/<id>`, `/api/reviews`, `/api/likes/<id>`, `/api/comments/<id>`,
`/api/lists`, `/api/lists/<id>`, `/api/lists/<id>/like`, `/api/favorites/<id>`,
`/api/follow/<id>`, `/api/feed`, `/api/users/<id>`, `/api/users/<id>/connections`,
`/api/notifications`, `/api/profile`, `/api/profile/avatar`,
`/api/password/{forgot,reset}`, `/api/search`.

## Funcionalidades

- Cadastro, login, sessão revogável no servidor, recuperação de senha por SMTP.
- Catálogo com busca por título/estúdio, gênero e plataformas; detalhe com
  distribuição de notas, quem já jogou, listas e jogos relacionados.
- Diário com múltiplas jogatinas por jogo, data, nota, review, rejogada e
  visibilidade pública ou privada.
- Fila “Quero jogar”, até quatro favoritos no perfil, listas com ordenação.
- Seguir pessoas, feed de atividade, curtidas, comentários e notificações
  derivadas (novos seguidores, curtidas, comentários e reviews de quem você segue).
- Perfil com estatísticas (jogos, jogos no ano, reviews, seguidores).
- PWA instalável com casco em cache; a API nunca é cacheada.

## Catálogo

O catálogo inicial tem 16 jogos reais e três listas de **Seleção editorial**.
As capas vêm dos servidores públicos da Steam e dependem de rede; marcas e
imagens pertencem aos titulares. Com `RAWG_API_KEY` configurada, a busca é
ampliada pela API da RAWG (cache de 30 minutos no servidor, com fallback local).

Para trazer catálogo em lote (idempotente, ignora o que já existe):

```sh
RAWG_API_KEY=... python tools/import_rawg.py --pages 5 --ordering -added
RAWG_API_KEY=... python tools/import_rawg.py --query "metroidvania" --pages 2
```

## Testes

```sh
python -m unittest discover -s tests -v
```

Cobrem catálogo, busca, listas editoriais, autenticação, diário, privacidade,
reviews, curtidas, comentários, seguidores, feed, listas, notificações,
estatísticas de perfil, rotas do SPA e fallback da API externa.

## Implantação

O servidor embutido não é produção. Configure `APP_ENV=production`, uma
`SECRET_KEY` aleatória com 32+ caracteres, `COOKIE_SECURE=1`, HTTPS, banco
persistente e backups, e rode atrás de um WSGI:

```sh
gunicorn --bind 0.0.0.0:3000 app:app
```

Se estiver atrás de proxy reverso, ajuste `ProxyFix` para que o limite por IP
use o cabeçalho correto. SQLite atende instalações pequenas; para escala, avalie
PostgreSQL.

### Instalar no celular

Com o site em HTTPS, no Android use **Adicionar à tela inicial** / **Instalar
app** no Chrome. No iPhone, Safari → **Compartilhar → Adicionar à Tela de
Início**. É um aplicativo web instalável, não um app de loja.

## Limitações conhecidas

- Tabelas e colunas internas ainda usam `films` / `film_id` (herança da base
  anterior); a interface e os dados são de jogos.
- `entries` guarda o resumo da última jogatina e `diary_sessions` guarda o
  histórico; remover uma entrada do diário não recalcula o resumo.
- Sem autenticação por terceiros, verificação de e-mail, moderação de conteúdo
  ou exclusão de conta.
- Notificações são calculadas na leitura, não há marcação de “lida”.
- Capas em hotlink da CDN da Steam; não há cópia local nem CDN própria.

## Próximas fases

1. Backend em blueprints, migrações versionadas e paginação por cursor.
2. Catálogo em lote (importação IGDB/RAWG) e cache de imagens.
3. SEO por jogo (meta tags dinâmicas e renderização no servidor das fichas).
4. Moderação, denúncia, verificação de e-mail e exclusão de conta.
