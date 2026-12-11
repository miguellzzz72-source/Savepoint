# Savepoint

Rede social para registrar, avaliar e descobrir jogos. Aplicação web instalável
(PWA), mobile-first, com casca de aplicativo no celular e sidebar no desktop.

Backend em Flask + SQLite, front-end em módulos ES nativos — **sem framework e
sem etapa de build**.

---

## Sumário

- [Como executar](#como-executar)
- [Configuração](#configuração)
- [Arquitetura](#arquitetura)
- [Migrações](#migrações)
- [Rotas de tela](#rotas-de-tela)
- [API](#api)
- [Funcionalidades](#funcionalidades)
- [Plano Pro](#plano-pro)
- [Catálogo](#catálogo)
- [Ferramentas](#ferramentas)
- [Testes](#testes)
- [Implantação](#implantação)
- [Limitações conhecidas](#limitações-conhecidas)
- [Próximas fases](#próximas-fases)

---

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
execução, já com o catálogo editorial e as migrações aplicadas.

No Windows há o atalho `iniciar.bat`, que usa a `.venv` do projeto, define uma
`SECRET_KEY` de desenvolvimento e sobe na porta `3100`.

Para outra porta: `PORT=3001 python app.py`.

## Configuração

As variáveis estão documentadas em `.env.example`. O `app.py` carrega um `.env`
simples (`CHAVE=valor`) do diretório do projeto, sem dependências externas.

| Variável | Para que serve |
| --- | --- |
| `SECRET_KEY` | Assinatura do cookie de sessão. Obrigatória em produção (32+ caracteres). |
| `APP_ENV` | `production` ativa as checagens de segurança obrigatórias. |
| `DATABASE_PATH` | Caminho do SQLite. Padrão: `savepoint.db`. |
| `PORT` | Porta do servidor embutido. Padrão: `3000`. |
| `COOKIE_SECURE` | `1` marca o cookie como `Secure` e liga HSTS. |
| `PUBLIC_HOST` | Domínio(s) público(s) aceitos como origem, separados por vírgula. |
| `RAWG_API_KEY` | Opcional; amplia a busca com a API da RAWG. |
| `PUBLIC_BASE_URL` | Base dos links enviados por e-mail (recuperação de senha). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Envio de e-mail. Sem eles a recuperação de senha fica desligada. |

## Arquitetura

```
app.py                 fábrica da aplicação, hooks, CSP e ponto de entrada
db.py                  conexão, consultas, normalização e migrações versionadas
common.py              sessão, validação, limite por IP, paginação e plano Pro
seed.py                catálogo editorial inicial e metadados
blueprints/pages.py    casco do SPA, manifesto e service worker
blueprints/auth.py     sessão, cadastro, entrada, recuperação de senha
blueprints/catalog.py  descoberta, busca e ficha do jogo
blueprints/library.py  registros, diário, biblioteca por status, favoritos, avatar
blueprints/shelves.py  prateleiras da home resolvidas em SQL
blueprints/social.py   reviews, curtidas, comentários em thread, feed e avisos
blueprints/lists.py    listas, curtidas e clonagem de listas
blueprints/profiles.py perfil público, edição, busca de pessoas e exportação
blueprints/stats.py    estatísticas do diário (retrospectiva)
blueprints/ads.py      anúncio da casa, nunca para assinantes
integrations/rawg.py   cliente da RAWG e importação para o catálogo
static/index.html      casco único (meta tags, fontes, módulo de entrada)
static/app.css         design system (tokens, primitivos, telas, desktop)
static/js/core.js      estado, cliente da API com cache, ícones, primitivos
static/js/i18n.js      dicionários PT-BR/EN, idioma atual e formatação por locale
static/js/shell.js     sidebar, barra superior, abas, entrada e cadastro
static/js/screens.js   telas e folhas modais
static/js/app.js       roteador (History API), ações globais, boot
tests/test_api.py      suíte de integração da API
tools/                 scripts de importação, auditoria e captura de tela
```

Decisões que explicam o resto do código:

- **Roteamento real** (`/jogo/1`, `/perfil/3`), não hash: o Flask devolve o
  casco em qualquer rota não-API e o roteador do cliente assume.
- **Estado único** em `core.js`; requisições `GET` têm cache curto e são
  invalidadas em qualquer mutação.
- **Sem framework e sem build**: módulos ES nativos, ~3.500 linhas de JS
  organizadas por responsabilidade.
- **Ações por delegação** (`data-act`), não `onclick` inline.
- **Backend em blueprints** por domínio, com um módulo único de acesso ao banco.
- **Interface bilíngue** (PT-BR e EN). O idioma segue a conta; sem escolha
  salva, vale o navegador e, por último, o sistema.
- **Segurança por padrão**: CSP restritiva, `X-Frame-Options: DENY`, cookie
  `HttpOnly`/`SameSite=Lax`, checagem de `Origin` nas mutações e sessão
  revogável no servidor (`login_sessions`).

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
| `0007_profile_banner` | imagem de capa própria por perfil |
| `0008_user_language` | idioma da interface acompanha a conta |
| `0009_gta_classics` | trilogia clássica do GTA, fora da Steam |
| `0010_pro_plan` | plano do usuário e validade do Pro |
| `0011_player_journey` | status, plataforma e horas no registro; trailer e tempos no jogo |
| `0012_game_times` | tempo médio para zerar nos jogos curados |
| `0013_game_scores` | nota Metacritic gravada no catálogo |
| `0014_dedupe_imports` | remove do catálogo importado o que duplica um jogo curado |
| `0015_game_details` | coluna `details` (JSON) e o Grand Theft Auto VI |

Bancos criados antes deste módulo são reconhecidos e não recebem o mesmo passo
duas vezes; rodar `init()` de novo é seguro.

### Paginação

Listas aceitam `limit` e `offset` e devolvem o total em `X-Total-Count`
(`/api/reviews`, `/api/feed`, `/api/diary`, `/api/entries`, `/api/lists`).

## Rotas de tela

| Rota | Tela |
| --- | --- |
| `/` | Início (visitante vê a apresentação) |
| `/login`, `/cadastro`, `/recuperar`, `/redefinir` | Entrada e recuperação de senha |
| `/explorar` | Busca e catálogo com filtro por gênero |
| `/jogo/:id` | Ficha do jogo, notas, reviews, detalhes, relacionados |
| `/review/:id` | Compositor de review (data, nota, texto) |
| `/critica/:id` | Crítica aberta com thread de comentários |
| `/perfil/:id` | Perfil, métricas, favoritos, histórico |
| `/biblioteca` | Biblioteca agrupada pelos seis status da jornada |
| `/diario`, `/quero-jogar` | Registros e fila do usuário |
| `/listas`, `/lista/:id` | Listas públicas e privadas |
| `/comunidade`, `/pessoas` | Reviews da comunidade e descoberta de gente |
| `/estatisticas` | Retrospectiva do diário |
| `/pro` | Plano Pro |
| `/notificacoes` | Atividade derivada |
| `/ajustes` | Edição de perfil, idioma e exportação de dados |

## API

Sessão e conta:

`/api/session`, `/api/auth/{register,login,logout}`, `/api/profile`,
`/api/profile/{avatar,banner}`, `/api/password/{forgot,reset}`, `/api/export`.

Catálogo:

`/api/discover`, `/api/shelves`, `/api/genres`, `/api/films`,
`/api/films/<id>`, `/api/search`.

Biblioteca e diário:

`/api/entries`, `/api/library`, `/api/diary`, `/api/diary/<id>`,
`/api/favorites/<id>`.

Social:

`/api/reviews`, `/api/reviews/<id>`, `/api/likes/<id>`,
`/api/reviews/<id>/comments`, `/api/comments/<id>`, `/api/follow/<id>`,
`/api/feed`, `/api/notifications`.

Pessoas e listas:

`/api/users/<id>`, `/api/users/<id>/{avatar,banner,connections}`,
`/api/people`, `/api/lists`, `/api/lists/<id>`, `/api/lists/<id>/{like,clone}`.

Extras:

`/api/stats`, `/api/ad`.

Toda mutação exige `Content-Type: application/json` e `Origin` igual ao host
público; caso contrário responde `403` ou `415`.

## Funcionalidades

- Cadastro, login, sessão revogável no servidor, recuperação de senha por SMTP.
- Catálogo com busca por título/estúdio, gênero e plataformas; ficha com
  distribuição de notas, quem já jogou, listas, detalhes e jogos relacionados.
- **Biblioteca por status**: `playing`, `completed`, `mastered`, `on_hold`,
  `dropped` e `backlog` — "abandonado" não é "não jogado" e "platinado" não é
  "zerado".
- Registro com plataforma, horas jogadas, data, nota, review, rejogada e
  visibilidade pública ou privada; diário com múltiplas jogatinas por jogo.
- Fila “Quero jogar”, favoritos no perfil (4 no grátis, 8 no Pro) e listas com
  ordenação, curtida e clonagem.
- Seguir pessoas, feed de atividade, curtidas, comentários em thread com
  curtir/apagar e notificações derivadas (novos seguidores, curtidas,
  comentários e reviews de quem você segue).
- Perfil com métricas, capa própria, estatísticas e exportação completa em JSON.
- Interface PT-BR/EN, PWA instalável com casco em cache — a API nunca é
  cacheada.

## Plano Pro

O grátis já tem o essencial. O Pro (`users.plan = 'pro'`, com `pro_until`
opcional) abre:

- retrospectiva do diário o ano inteiro (`/estatisticas`), com quebras por
  gênero, estúdio e ano, linha do tempo e arquétipo de jogador;
- oito favoritos no perfil, em vez de quatro;
- nenhum anúncio — nem o da casa.

O arquétipo é regra declarada, não adivinhação: o gênero dominante vira um
rótulo e a tela mostra a conta junto (`share`) para o resultado fazer sentido.

## Catálogo

O catálogo inicial tem 19 jogos reais, incluindo a trilogia clássica do GTA, e
três listas de **Seleção editorial**. As capas vêm dos servidores públicos da
Steam e dependem de rede; marcas e imagens pertencem aos titulares.

Com `RAWG_API_KEY` configurada, a busca é ampliada pela API da RAWG (cache de 30
minutos no servidor, com fallback local). Para trazer catálogo em lote
(idempotente, ignora o que já existe):

```sh
RAWG_API_KEY=... python tools/import_rawg.py --pages 5 --ordering -added
RAWG_API_KEY=... python tools/import_rawg.py --query "metroidvania" --pages 2
```

## Ferramentas

Scripts de manutenção em `tools/`. Todos rodam contra o banco apontado por
`DATABASE_PATH` — os que escrevem avisam antes.

| Script | Função |
| --- | --- |
| `import_rawg.py` | Importação em lote pela API da RAWG. |
| `import_steam.py` | Importação de metadados pela Steam. |
| `fetch_media.py` | Busca capas e trailers, respeitando o `429` da Steam. |
| `export_db.py` | Exporta o banco inteiro em JSON. |
| `grant_pro.py` | Concede (ou remove) o plano Pro de um usuário. |
| `audit_wiring.py` | Confere se rotas, telas e ações estão ligadas. |
| `check_*.py`, `check_*.mjs` | Verificações pontuais de comentários, detalhes, i18n, jornada, pessoas, Pro, perfil e prateleiras. |
| `render-check.mjs` | Renderiza telas e valida o arquétipo do perfil. |
| `shot_details.mjs` | Captura de tela da ficha do jogo. |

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

Atrás de proxy reverso, ajuste `PUBLIC_HOST` (ou garanta que o proxy repasse
`X-Forwarded-Host`) para que a checagem de `Origin` e o limite por IP usem o
domínio e o IP corretos. SQLite atende instalações pequenas; para escala, avalie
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
- Anúncio é da casa (sem rede externa) e aparece no máximo uma vez por sessão.
- Capas em hotlink da CDN da Steam; não há cópia local nem CDN própria.
- O plano Pro é concedido por ferramenta (`tools/grant_pro.py`), não há
  cobrança integrada.

## Próximas fases

1. Busca paginada por cursor e cache de consultas mais quentes.
2. Catálogo em lote (IGDB/RAWG) com cache local de imagens.
3. SEO por jogo (meta tags dinâmicas e renderização no servidor das fichas).
4. Moderação, denúncia, verificação de e-mail e exclusão de conta.
5. Cobrança real do Pro e migração para PostgreSQL quando o SQLite apertar.
