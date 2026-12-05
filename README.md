# Savepoint

Rede social para descobrir, avaliar, registrar e organizar jogos. A interface escura, o menu lateral, as capas, as listas e os cartões de atividade seguem a composição das referências fornecidas. O projeto anterior de cinema foi preservado separadamente.

## Como executar

Requisitos: Python 3.10+ e conexão à internet para carregar as imagens.

```sh
cd savepoint
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
export SECRET_KEY="$(python -c 'import secrets; print(secrets.token_hex(32))')"
python app.py
```

Acesse `http://localhost:3000`. O banco SQLite `savepoint.db` é criado automaticamente. `.env.example` documenta as variáveis; é necessário exportá-las, pois o aplicativo não carrega `.env` automaticamente. Para escolher outra porta, use `PORT=3001 python app.py`.

## Catálogo e dados

O catálogo inicial contém 16 jogos reais e três listas identificadas como **Seleção editorial**. Não há reviews, curtidas ou atividades fictícias. As capas e imagens desse catálogo vêm dos servidores públicos da Steam e dependem de rede; o ano informado para alguns títulos corresponde ao lançamento no PC. As marcas e imagens pertencem aos respectivos titulares.

Configure `RAWG_API_KEY` para ampliar a pesquisa e obter jogos populares e lançamentos pela API RAWG. A chave permanece no servidor; as respostas são normalizadas e guardadas em cache por 30 minutos. Se a API falhar ou não houver chave, o catálogo local continua disponível. O uso da RAWG requer conta, chave e conformidade com seus termos de uso. O teste automatizado usa respostas simuladas, não uma credencial real.

## Funcionalidades

- Cadastro, login, logout, sessão persistente revogável e edição de perfil com foto, biografia e localização.
- Busca por jogos, estúdios no catálogo local, usuários e listas; detalhes, gêneros e plataformas para os jogos locais. A busca externa usa RAWG quando configurada.
- Registrar jogo, avaliação, review, curtida e comentário; diário com múltiplas jogatinas, data, rejogada e visibilidade pública ou privada.
- Lista “Quero jogar” com busca, filtros, ordenação e visualizações; até quatro favoritos no perfil.
- Listas públicas ou privadas, criação, edição, curtidas, busca, adição, remoção e reordenação de jogos.
- Seguir pessoas, visualizar perfis, conexões, atividade de seguidos e avaliações públicas.
- Recuperação de senha mediante SMTP configurado, com token de uso único e expiração de uma hora.

## Configuração de recuperação de senha

Preencha `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` e `PUBLIC_BASE_URL`; quando necessário, configure `SMTP_USER` e `SMTP_PASSWORD`. `SMTP_TLS=1` habilita STARTTLS. Sem SMTP e URL pública, o aplicativo informa que a recuperação não está configurada. O envio real não foi testado sem credenciais de provedor.

## Testes

```sh
python -m unittest discover -s tests -v
```

Os testes automatizados cobrem catálogo, pesquisa, listas editoriais, autenticação, persistência, diário, privacidade, reviews, curtidas, comentários, seguidores, feed, listas, permissões e fallback para a API. Os fluxos de interface também foram exercitados em um navegador, incluindo viewport mobile.

## Limitações e implantação

O servidor de desenvolvimento não é uma implantação de produção. Configure `APP_ENV=production`, uma `SECRET_KEY` aleatória de pelo menos 32 caracteres, `COOKIE_SECURE=1`, HTTPS, banco persistente, backups e um servidor WSGI, por exemplo `gunicorn --bind 0.0.0.0:3000 app:app`. Há verificação básica de origem, cookies HttpOnly/SameSite e limite básico por IP, mas são necessárias auditoria de segurança, configuração adequada do proxy, monitoramento e testes de carga antes da publicação comercial. SQLite atende instalações pequenas; para escala, avalie PostgreSQL e migrações gerenciadas.

Não há autenticação por terceiros, moderação, notificações ou controles independentes de privacidade da lista “Quero jogar”. O resumo de avaliação/review de um jogo representa a última jogatina registrada; remover uma entrada do diário preserva esse resumo. Algumas tabelas e endpoints internos conservam os nomes `films` e `film_id` da base anterior como camada de compatibilidade; os dados e a interface desta aplicação são de jogos.

### Instalar no celular (PWA)

Com o site publicado em HTTPS, no Android use **Adicionar à tela inicial** ou **Instalar app** no menu do Chrome. No iPhone, abra no Safari e use **Compartilhar → Adicionar à Tela de Início**. A disponibilidade e o nome das opções dependem do navegador e sistema. O PWA é um aplicativo web instalável, não um aplicativo nativo publicado na App Store/Google Play. A aplicação precisa de conexão; o service worker não armazena dados de conta ou respostas da API para uso offline.

A tela inicial pode exibir reviews fictícias **identificadas como demonstração** quando não existem reviews reais. São apenas exemplos locais de apresentação; não são armazenados como contas nem entram nas notas ou estatísticas reais. Assim que houver reviews reais, elas aparecem em seu lugar.
