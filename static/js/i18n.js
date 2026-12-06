/* Idioma da interface: dicionários, idioma atual e formatação por locale.
 *
 * Módulo sem dependências para poder ser importado por core.js sem ciclo.
 * A escolha do usuário manda; sem ela, vale o que está salvo no navegador e,
 * por último, o idioma do sistema.
 */

export const LANGS = [
  { code: 'pt-BR', label: 'Português (Brasil)', short: 'PT' },
  { code: 'en', label: 'English', short: 'EN' },
];

export const SUPPORTED = LANGS.map((l) => l.code);

const STORAGE_KEY = 'savepoint.lang';
const FALLBACK = 'pt-BR';

/* -------------------------------------------------------------------------- */
/* Dicionários                                                                */
/* -------------------------------------------------------------------------- */

const PT = {
  /* Navegação */
  'nav.home': 'Início',
  'nav.explore': 'Explorar',
  'nav.diary': 'Meu diário',
  'nav.watchlist': 'Quero jogar',
  'nav.lists': 'Listas',
  'nav.community': 'Comunidade',
  'nav.people': 'Pessoas',
  'nav.notifications': 'Notificações',
  'nav.settings': 'Ajustes',
  'nav.stats': 'Estatísticas',
  'nav.profile': 'Perfil',
  'nav.openMenu': 'Abrir menu',
  'nav.mainMenu': 'Navegação principal',
  'nav.myProfile': 'Meu perfil',
  'nav.signIn': 'Entrar',
  'nav.createAccount': 'Crie sua conta',
  'nav.signOut': 'Sair',

  /* Comuns */
  'common.seeAll': 'Ver tudo',
  'common.seeAllF': 'Ver todas',
  'common.loading': 'Carregando…',
  'common.loadMore': 'Carregar mais',
  'common.loadMoreGames': 'Carregar mais jogos',
  'common.back': 'Voltar',
  'common.close': 'Fechar',
  'common.save': 'Salvar alterações',
  'common.saving': 'Salvando…',
  'common.remove': 'Remover',
  'common.noFile': 'Nenhum arquivo',
  'common.now': 'agora',
  'common.private': 'privado',
  'common.replayed': 'rejogado',
  'common.games.one': 'jogo',
  'common.games.many': 'jogos',
  'common.ratings.one': 'avaliação',
  'common.ratings.many': 'avaliações',
  'common.entries.one': 'registro',
  'common.entries.many': 'registros',
  'common.followers.one': 'seguidor',
  'common.followers.many': 'seguidores',
  'common.following': 'seguindo',

  /* Prateleiras da home */
  'shelf.comunidade': 'Favoritos da comunidade',
  'shelf.gta': 'A saga GTA',
  'shelf.fromsoftware': 'Da FromSoftware',
  'shelf.adrenalina': 'Quer adrenalina?',
  'shelf.viciar': 'Quer se viciar?',
  'shelf.classicos': 'Clássicos geracionais',
  'shelf.indies': 'Indies para descobrir',
  'shelf.dois-d': '2D que viraram arte',
  'shelf.esportes': 'Esportes',
  'shelf.gratuitos': 'Grátis pra jogar',
  'shelf.console': 'Jogos de console',

  /* Início */
  'home.greeting': 'Olá, {name}!',
  'home.subtitle': 'Avalie ou registre os jogos que você jogou.',
  'home.player': 'jogador(a)',
  'home.popular': 'Populares do mês',
  'home.popularLists': 'Listas populares',
  'home.communityReviews': 'Reviews da comunidade',
  'home.noListsTitle': 'Nenhuma lista ainda',
  'home.noListsText': 'Reúna jogos em uma coleção e mostre seu gosto.',
  'home.createList': 'Criar lista',
  'home.noReviewsTitle': 'Ninguém escreveu ainda',
  'home.noReviewsText': 'Seja a primeira pessoa a registrar o que sentiu jogando.',
  'home.chooseGame': 'Escolher um jogo',

  /* Explorar */
  'explore.title': 'Explorar',
  'explore.searchPlaceholder': 'Buscar jogo ou estúdio',
  'explore.searchAria': 'Buscar jogos',
  'explore.all': 'Todos',
  'explore.featured': 'Em destaque',
  'explore.results': 'Resultados',
  'explore.catalog': 'Catálogo completo',
  'explore.nothingTitle': 'Nada encontrado',
  'explore.nothingText': 'Tente outro título, estúdio ou gênero.',
  'search.games': 'Jogos',
  'search.reviews': 'Avaliações',
  'search.lists': 'Listas',
  'search.people': 'Pessoas',
  'search.emptyTitle': 'Nada encontrado',
  'search.emptyText': 'Nenhum resultado para “{term}”. Tente outro termo.',
  'stats.archetype': 'Seu arquétipo',
  'stats.archetypeLine': 'Você joga {share}% de {genre} — por isso o seu perfil é {name}.',
  'stats.forYou': 'Um jogo com a sua cara',
  'stats.forYouLine': 'Você ainda não jogou, mas combina com o que você curte.',
  'archetype.explorer': 'o Explorador',
  'archetype.impulsive': 'o Impulsivo',
  'archetype.wanderer': 'o Andarilho',
  'archetype.strategist': 'o Estrategista',
  'archetype.architect': 'o Arquiteto',
  'archetype.curious': 'o Curioso',
  'archetype.speedster': 'o Velocista',
  'archetype.competitor': 'o Competidor',
  'archetype.meticulous': 'o Meticuloso',
  'archetype.climber': 'o Escalador',
  'archetype.fearless': 'o Destemido',

  /* Jogo */
  'game.noSynopsis': 'Sem descrição cadastrada.',
  'game.readMore': 'Ler mais',
  'game.wantToPlay': 'Quero jogar',
  'game.inList': 'Na lista',
  'game.markPlayed': 'Já joguei',
  'game.played': 'Jogado',
  'game.list': 'Lista',
  'game.favorite': 'Favoritar',
  'game.favorited': 'Favorito',
  'game.favoriteLimit': 'Você já tem quatro favoritos. Remova um antes de adicionar outro.',
  'game.writeReview': 'Escrever review',
  'game.communityRating': 'Notas da comunidade',
  'game.noRating': 'Nenhuma nota ainda. Seja o primeiro a avaliar.',
  'game.rate': 'Avaliar',
  'game.whoPlayed': 'Quem já jogou',
  'game.noOnePlayed': 'Ninguém registrou este jogo ainda. Seja o primeiro.',
  'game.reviews': 'Reviews',
  'game.noReviewsTitle': 'Sem reviews',
  'game.noReviewsText': 'Conte o que esse jogo significou para você.',
  'game.related': 'Parecidos com este',
  'game.appearsIn': 'Aparece nestas listas',
  'game.coverAlt': 'Capa de {title}',

  /* Composer de review */
  'review.title': 'Escrever review',
  'review.when': 'Quando você jogou?',
  'review.yourRating': 'Sua nota',
  'review.ratingAria': 'Nota de 1 a 5',
  'review.star': '{n} estrela',
  'review.stars': '{n} estrelas',
  'review.yourReview': 'Sua review',
  'review.placeholder': 'O que você sentiu jogando? O que funcionou, o que não funcionou...',
  'review.publishOnProfile': 'Publicar no meu perfil',
  'review.replayed': 'Rejoguei',
  'review.publish': 'Publicar',
  'review.publishing': 'Publicando…',
  'review.published': 'Review publicada.',

  /* Perfil */
  'profile.favorites': 'Favoritos',
  'profile.favoritesEmpty': 'Escolha até quatro favoritos na página de cada jogo.',
  'profile.totalGames': 'Jogos',
  'profile.thisYear': 'Jogados no ano',
  'profile.lists': 'Listas',
  'profile.reviews': 'Reviews',
  'profile.recentlyPlayed': 'Jogados recentemente',
  'profile.noGames': 'Nenhum jogo registrado ainda.',
  'profile.recentReviews': 'Reviews recentes',
  'profile.noReviews': 'Nenhuma review publicada ainda.',
  'profile.member': 'Membro Savepoint',
  'profile.pro': 'Pro',
  'profile.follow': 'Seguir',
  'profile.following': 'Seguindo',
  'profile.followBack': 'Seguir de volta',
  'profile.followsYou': 'Segue você',
  'people.title': 'Pessoas para seguir',
  'people.subtitle': 'Quem anda jogando por aqui.',
  'people.empty': 'Ninguém para sugerir ainda. Volte quando mais gente entrar.',
  'people.follower.one': 'seguidor',
  'people.follower.many': 'seguidores',
  'toast.followed': 'Agora você segue essa pessoa.',
  'toast.unfollowed': 'Você deixou de seguir.',
  'profile.edit': 'Editar perfil',
  'profile.share': 'Compartilhar',

  /* Listas */
  'lists.title': 'Listas',
  'lists.create': 'Criar',
  'lists.emptyTitle': 'Nenhuma lista ainda',
  'lists.emptyText': 'Uma lista é a melhor forma de recomendar jogos.',
  'lists.createFirst': 'Criar minha primeira lista',
  'lists.editorial': 'Seleção editorial',
  'lists.detailTitle': 'Lista',
  'lists.by': 'por {name}',
  'lists.liked': '♥ Curtida',
  'lists.like': '♡ Curtir',
  'lists.addGame': 'Jogo',
  'lists.emptyListTitle': 'Lista vazia',
  'lists.emptyListText': 'Adicione jogos para montar a coleção.',
  'lists.addGameBtn': 'Adicionar jogo',
  'lists.newTitle': 'Nova lista',
  'lists.name': 'Nome',
  'lists.namePlaceholder': 'Ex.: Para maratonar no fim de semana',
  'lists.description': 'Descrição',
  'lists.descriptionPlaceholder': 'Qual é a ideia da lista?',
  'lists.public': 'Lista pública',
  'lists.createBtn': 'Criar lista',
  'lists.addToTitle': 'Adicionar à lista',
  'lists.searchPlaceholder': 'Buscar no catálogo',
  'lists.typeToSearch': 'Digite para buscar.',
  'lists.notFound': 'Nenhum jogo encontrado.',
  'lists.added': 'Jogo adicionado à lista.',
  'lists.addedShort': 'Jogo adicionado.',
  'lists.deleted': 'Lista excluída.',
  'lists.confirmDelete': 'Excluir esta lista?',
  'lists.clone': 'Clonar lista',
  'lists.cloned': 'Lista clonada para o seu perfil.',
  'lists.clonePro': 'Clonar listas é um recurso do Pro.',

  /* Diário */
  'diary.title': 'Meu diário',
  'diary.noDate': 'Sem data',
  'diary.emptyTitle': 'Diário vazio',
  'diary.emptyText': 'Cada jogo que você registra aparece aqui, em ordem.',
  'diary.deleteAria': 'Excluir registro',
  'diary.confirmDelete': 'Excluir este registro do diário?',
  'diary.deleted': 'Registro excluído.',

  /* Quero jogar */
  'watchlist.title': 'Quero jogar',
  'watchlist.emptyTitle': 'Sua fila está vazia',
  'watchlist.emptyText': 'Toque em “Quero jogar” na página de um jogo para salvar aqui.',
  'watchlist.explore': 'Explorar catálogo',
  'watchlist.added': 'Adicionado a “Quero jogar”.',
  'watchlist.markedPlayed': 'Marcado como jogado.',
  'watchlist.removed': 'Removido.',

  /* Comunidade e notificações */
  'community.title': 'Comunidade',
  'community.emptyTitle': 'Nada por aqui ainda',
  'community.emptyText': 'As reviews da comunidade aparecem neste espaço.',
  'community.seeGames': 'Ver jogos',
  'notifications.title': 'Notificações',
  'notifications.follow': '{who} começou a seguir você.',
  'notifications.like': '{who} curtiu sua review de {title}.',
  'notifications.comment': '{who} comentou sua review de {title}.',
  'notifications.logged': '{who} registrou {title}.',
  'notifications.emptyTitle': 'Tudo em dia',
  'notifications.emptyText': 'Curtidas, comentários e novos seguidores aparecem aqui.',
  'connections.followers': 'Seguidores',
  'connections.following': 'Seguindo',
  'connections.empty': 'Ninguém por aqui ainda.',

  /* Ajustes */
  'settings.title': 'Ajustes',
  'settings.avatar': 'Foto de perfil',
  'settings.chooseImage': 'Escolher imagem',
  'settings.banner': 'Banner do perfil',
  'settings.chooseBanner': 'Escolher banner',
  'settings.bannerHint': 'Imagem ampla, até 2 MB. Aparece no topo do perfil.',
  'settings.removeAvatar': 'Remover foto',
  'settings.removeBanner': 'Remover banner',
  'settings.bio': 'Biografia',
  'settings.bioPlaceholder': 'Conte o que você costuma jogar',
  'settings.city': 'Cidade',
  'settings.cityPlaceholder': 'Onde você joga',
  'settings.language': 'Idioma',
  'settings.languageHint': 'Vale para toda a interface do aplicativo.',
  'settings.logout': 'Sair da conta',
  'settings.updated': 'Perfil atualizado.',
  'settings.imageRemoved': 'Imagem removida.',
  'settings.confirmRemoveAvatar': 'Remover a foto de perfil?',
  'settings.confirmRemoveBanner': 'Remover o banner do perfil?',

  /* Entrada */
  'auth.login': 'Entrar',
  'auth.register': 'Criar conta',
  'auth.subLogin': 'Entre para continuar de onde parou.',
  'auth.subRegister': 'Comece a registrar o que você joga.',
  'auth.username': 'Nome de usuário',
  'auth.usernamePlaceholder': 'seunome',
  'auth.email': 'E-mail',
  'auth.loginField': 'E-mail ou usuário',
  'auth.password': 'Senha',
  'auth.passwordHint': 'mínimo 8 caracteres',
  'auth.forgot': 'Esqueci minha senha',
  'auth.haveAccount': 'Já tem conta?',
  'auth.noAccount': 'Ainda não tem conta?',
  'auth.creating': 'Criando…',
  'auth.signingIn': 'Entrando…',
  'auth.welcome': 'Bem-vindo(a), {name}',
  'auth.sessionError': 'Não foi possível manter a sessão. Verifique os cookies do navegador.',
  'auth.recoveryTitle': 'Recuperar senha',
  'auth.recoverySub': 'Enviaremos um link de redefinição para o seu e-mail.',
  'auth.sendLink': 'Enviar link',
  'auth.backToLogin': 'Voltar para o login',
  'auth.resetTitle': 'Nova senha',
  'auth.resetSub': 'Escolha uma senha nova para entrar na sua conta.',
  'auth.newPassword': 'Nova senha',
  'auth.savePassword': 'Salvar senha',
  'auth.linkSent': 'Se a conta existir, o e-mail chegará em instantes.',
  'auth.passwordUpdated': 'Senha atualizada.',

  /* Onboarding */
  'onboard.quote': '“Registre os jogos que você jogou.<br>Guarde aqueles que quer jogar.<br>Mostre aos amigos o que vale a pena.”',
  'onboard.start': 'Começar',
  'onboard.haveAccount': 'Já tenho uma conta',

  /* Estatísticas */
  'stats.title': 'Suas estatísticas',
  'stats.subtitle': 'O que seus jogos dizem sobre você.',
  'stats.totalGames': 'Jogos jogados',
  'stats.rated': 'Com nota',
  'stats.reviews': 'Reviews',
  'stats.avgRating': 'Nota média',
  'stats.yearsActive': 'Anos ativos',
  'stats.genres': 'Gêneros',
  'stats.studios': 'Estúdios',
  'stats.decades': 'Décadas',
  'stats.platforms': 'Plataformas',
  'stats.ratings': 'Suas notas',
  'stats.timeline': 'Últimos 12 meses',
  'stats.empty': 'Ainda não há dados suficientes. Registre alguns jogos e volte aqui.',
  'stats.lockedTitle': 'As estatísticas completas são do Pro',
  'stats.lockedText': 'Quem assina vê gêneros, estúdios, décadas e o histórico do diário o ano inteiro. No plano grátis, isso abre em dezembro.',
  'stats.lockedCta': 'Conhecer o Pro',
  'stats.seasonOpen': 'A retrospectiva de dezembro está aberta para todo mundo.',
  'stats.proBadge': 'Pro',
  'stats.freeBadge': 'Plano grátis',
  'stats.proUntil': 'Pro até {date}',
  'stats.proForever': 'Pro sem prazo',
  'stats.view': 'Ver estatísticas',

  /* Plano Pro */
  'pro.title': 'Savepoint Pro',
  'pro.tagline': 'Para quem leva a lista a sério.',
  'pro.current': 'Você já é Pro',
  'pro.free': 'Plano grátis',
  'pro.cta': 'Assinar o Pro',
  'pro.soon': 'O pagamento ainda não está aberto. Por enquanto, o Pro é concedido manualmente.',
  'pro.feature.stats.title': 'Estatísticas o ano todo',
  'pro.feature.stats.text': 'Gêneros, estúdios, décadas e o histórico completo do diário, sempre abertos.',
  'pro.feature.favorites.title': 'Até 8 favoritos',
  'pro.feature.favorites.text': 'O dobro de espaço para mostrar o que você mais gosta no perfil.',
  'pro.feature.clone.title': 'Clonar listas',
  'pro.feature.clone.text': 'Copie a lista de alguém para a sua conta e ajuste como quiser.',
  'pro.feature.badge.title': 'Selo Pro',
  'pro.feature.badge.text': 'Um distintivo no seu perfil, ao lado do nome.',
  'pro.feature.ads.title': 'Sem anúncio',
  'pro.feature.ads.text': 'Some o único espaço publicitário do app.',

  /* Anúncio */
  'ad.label': 'Patrocinado',
  'ad.close': 'Fechar anúncio',
  'ad.pro.title': 'Savepoint Pro',
  'ad.pro.body': 'Estatísticas o ano todo, mais favoritos e sem anúncio.',
  'ad.pro.cta': 'Ver o Pro',
  'ad.stats.title': 'Suas estatísticas',
  'ad.stats.body': 'Descubra seus gêneros, estúdios e décadas mais jogados.',
  'ad.stats.cta': 'Abrir',
  'ad.invite.title': 'A comunidade está jogando',
  'ad.invite.body': 'Veja o que os outros estão registrando e achando.',
  'ad.invite.cta': 'Espiar',

  /* Erros */
  'error.offline': 'Sem conexão com o servidor. Verifique sua internet.',
  'error.badResponse': 'Resposta inesperada do servidor.',
  'error.generic': 'Não foi possível concluir a ação.',
  'error.loadTitle': 'Não foi possível carregar',
  'error.retry': 'Tentar de novo',
  'error.notFoundTitle': 'Página não encontrada',
  'error.notFoundText': 'O endereço que você abriu não existe.',
  'error.goHome': 'Voltar ao início',
  'error.imageTooBig': 'A imagem deve ter até 2 MB.',

  /* Avisos rápidos */
  'toast.linkCopied': 'Link copiado.',
  'toast.copyManually': 'Copie o endereço do navegador para compartilhar.',
  'toast.loggedOut': 'Você saiu da conta.',
  'toast.favorited': 'Adicionado aos favoritos.',
  'toast.unfavorited': 'Removido dos favoritos.',
};

const EN = {
  /* Navigation */
  'nav.home': 'Home',
  'nav.explore': 'Explore',
  'nav.diary': 'My diary',
  'nav.watchlist': 'Want to play',
  'nav.lists': 'Lists',
  'nav.community': 'Community',
  'nav.people': 'People',
  'nav.notifications': 'Notifications',
  'nav.settings': 'Settings',
  'nav.stats': 'Stats',
  'nav.profile': 'Profile',
  'nav.openMenu': 'Open menu',
  'nav.mainMenu': 'Main navigation',
  'nav.myProfile': 'My profile',
  'nav.signIn': 'Sign in',
  'nav.createAccount': 'Create your account',
  'nav.signOut': 'Sign out',

  /* Common */
  'common.seeAll': 'See all',
  'common.seeAllF': 'See all',
  'common.loading': 'Loading…',
  'common.loadMore': 'Load more',
  'common.loadMoreGames': 'Load more games',
  'common.back': 'Back',
  'common.close': 'Close',
  'common.save': 'Save changes',
  'common.saving': 'Saving…',
  'common.remove': 'Remove',
  'common.noFile': 'No file',
  'common.now': 'now',
  'common.private': 'private',
  'common.replayed': 'replayed',
  'common.games.one': 'game',
  'common.games.many': 'games',
  'common.ratings.one': 'rating',
  'common.ratings.many': 'ratings',
  'common.entries.one': 'entry',
  'common.entries.many': 'entries',
  'common.followers.one': 'follower',
  'common.followers.many': 'followers',
  'common.following': 'following',

  /* Home shelves */
  'shelf.comunidade': 'Community favorites',
  'shelf.gta': 'The GTA saga',
  'shelf.fromsoftware': 'From FromSoftware',
  'shelf.adrenalina': 'Craving adrenaline?',
  'shelf.viciar': 'Want to get hooked?',
  'shelf.classicos': 'Generational classics',
  'shelf.indies': 'Indies worth finding',
  'shelf.dois-d': '2D turned into art',
  'shelf.esportes': 'Sports',
  'shelf.gratuitos': 'Free to play',
  'shelf.console': 'Console games',

  /* Home */
  'home.greeting': 'Hi, {name}!',
  'home.subtitle': "Rate or log the games you've played.",
  'home.player': 'player',
  'home.popular': 'Popular this month',
  'home.popularLists': 'Popular lists',
  'home.communityReviews': 'Community reviews',
  'home.noListsTitle': 'No lists yet',
  'home.noListsText': 'Gather games into a collection and show off your taste.',
  'home.createList': 'Create list',
  'home.noReviewsTitle': 'No one has written yet',
  'home.noReviewsText': 'Be the first to log how a game felt.',
  'home.chooseGame': 'Pick a game',

  /* Explore */
  'explore.title': 'Explore',
  'explore.searchPlaceholder': 'Search a game or studio',
  'explore.searchAria': 'Search games',
  'explore.all': 'All',
  'explore.featured': 'Featured',
  'explore.results': 'Results',
  'explore.catalog': 'Full catalog',
  'explore.nothingTitle': 'Nothing found',
  'explore.nothingText': 'Try another title, studio or genre.',
  'search.games': 'Games',
  'search.reviews': 'Reviews',
  'search.lists': 'Lists',
  'search.people': 'People',
  'search.emptyTitle': 'Nothing found',
  'search.emptyText': 'No results for “{term}”. Try another term.',
  'stats.archetype': 'Your archetype',
  'stats.archetypeLine': 'You play {share}% {genre} — that is why your profile is {name}.',
  'stats.forYou': 'A game that fits you',
  'stats.forYouLine': "You haven't played it yet, but it matches what you like.",
  'archetype.explorer': 'the Explorer',
  'archetype.impulsive': 'the Impulsive',
  'archetype.wanderer': 'the Wanderer',
  'archetype.strategist': 'the Strategist',
  'archetype.architect': 'the Architect',
  'archetype.curious': 'the Curious',
  'archetype.speedster': 'the Speedster',
  'archetype.competitor': 'the Competitor',
  'archetype.meticulous': 'the Meticulous',
  'archetype.climber': 'the Climber',
  'archetype.fearless': 'the Fearless',

  /* Game */
  'game.noSynopsis': 'No description available.',
  'game.readMore': 'Read more',
  'game.wantToPlay': 'Want to play',
  'game.inList': 'On list',
  'game.markPlayed': "I've played it",
  'game.played': 'Played',
  'game.list': 'List',
  'game.favorite': 'Favorite',
  'game.favorited': 'Favorited',
  'game.favoriteLimit': 'You already have four favorites. Remove one before adding another.',
  'game.writeReview': 'Write a review',
  'game.communityRating': 'Community rating',
  'game.noRating': 'No ratings yet. Be the first to rate it.',
  'game.rate': 'Rate',
  'game.whoPlayed': "Who's played it",
  'game.noOnePlayed': 'No one has logged this game yet. Be the first.',
  'game.reviews': 'Reviews',
  'game.noReviewsTitle': 'No reviews',
  'game.noReviewsText': 'Tell us what this game meant to you.',
  'game.related': 'Similar to this',
  'game.appearsIn': 'Appears in these lists',
  'game.coverAlt': 'Cover of {title}',

  /* Review composer */
  'review.title': 'Write a review',
  'review.when': 'When did you play it?',
  'review.yourRating': 'Your rating',
  'review.ratingAria': 'Rating from 1 to 5',
  'review.star': '{n} star',
  'review.stars': '{n} stars',
  'review.yourReview': 'Your review',
  'review.placeholder': "What did it feel like to play? What worked, what didn't...",
  'review.publishOnProfile': 'Publish on my profile',
  'review.replayed': 'Played it again',
  'review.publish': 'Publish',
  'review.publishing': 'Publishing…',
  'review.published': 'Review published.',

  /* Profile */
  'profile.favorites': 'Favorites',
  'profile.favoritesEmpty': 'Pick up to four favorites on each game page.',
  'profile.totalGames': 'Games',
  'profile.thisYear': 'Played this year',
  'profile.lists': 'Lists',
  'profile.reviews': 'Reviews',
  'profile.recentlyPlayed': 'Recently played',
  'profile.noGames': 'No games logged yet.',
  'profile.recentReviews': 'Recent reviews',
  'profile.noReviews': 'No reviews published yet.',
  'profile.member': 'Savepoint member',
  'profile.pro': 'Pro',
  'profile.follow': 'Follow',
  'profile.following': 'Following',
  'profile.followBack': 'Follow back',
  'profile.followsYou': 'Follows you',
  'people.title': 'People to follow',
  'people.subtitle': 'Who has been playing around here.',
  'people.empty': 'Nobody to suggest yet. Check back when more people join.',
  'people.follower.one': 'follower',
  'people.follower.many': 'followers',
  'toast.followed': 'You now follow this person.',
  'toast.unfollowed': 'You unfollowed this person.',
  'profile.edit': 'Edit profile',
  'profile.share': 'Share',

  /* Lists */
  'lists.title': 'Lists',
  'lists.create': 'Create',
  'lists.emptyTitle': 'No lists yet',
  'lists.emptyText': 'A list is the best way to recommend games.',
  'lists.createFirst': 'Create my first list',
  'lists.editorial': 'Editorial pick',
  'lists.detailTitle': 'List',
  'lists.by': 'by {name}',
  'lists.liked': '♥ Liked',
  'lists.like': '♡ Like',
  'lists.addGame': 'Game',
  'lists.emptyListTitle': 'Empty list',
  'lists.emptyListText': 'Add games to build the collection.',
  'lists.addGameBtn': 'Add game',
  'lists.newTitle': 'New list',
  'lists.name': 'Name',
  'lists.namePlaceholder': 'e.g. Weekend marathon',
  'lists.description': 'Description',
  'lists.descriptionPlaceholder': "What's the idea behind this list?",
  'lists.public': 'Public list',
  'lists.createBtn': 'Create list',
  'lists.addToTitle': 'Add to list',
  'lists.searchPlaceholder': 'Search the catalog',
  'lists.typeToSearch': 'Type to search.',
  'lists.notFound': 'No games found.',
  'lists.added': 'Game added to the list.',
  'lists.addedShort': 'Game added.',
  'lists.deleted': 'List deleted.',
  'lists.confirmDelete': 'Delete this list?',
  'lists.clone': 'Clone list',
  'lists.cloned': 'List cloned to your profile.',
  'lists.clonePro': 'Cloning lists is a Pro feature.',

  /* Diary */
  'diary.title': 'My diary',
  'diary.noDate': 'No date',
  'diary.emptyTitle': 'Your diary is empty',
  'diary.emptyText': 'Every game you log shows up here, in order.',
  'diary.deleteAria': 'Delete entry',
  'diary.confirmDelete': 'Delete this diary entry?',
  'diary.deleted': 'Entry deleted.',

  /* Want to play */
  'watchlist.title': 'Want to play',
  'watchlist.emptyTitle': 'Your queue is empty',
  'watchlist.emptyText': 'Tap “Want to play” on a game page to save it here.',
  'watchlist.explore': 'Browse the catalog',
  'watchlist.added': 'Added to “Want to play”.',
  'watchlist.markedPlayed': 'Marked as played.',
  'watchlist.removed': 'Removed.',

  /* Community and notifications */
  'community.title': 'Community',
  'community.emptyTitle': 'Nothing here yet',
  'community.emptyText': 'Community reviews show up in this space.',
  'community.seeGames': 'See games',
  'notifications.title': 'Notifications',
  'notifications.follow': '{who} started following you.',
  'notifications.like': '{who} liked your review of {title}.',
  'notifications.comment': '{who} commented on your review of {title}.',
  'notifications.logged': '{who} logged {title}.',
  'notifications.emptyTitle': 'All caught up',
  'notifications.emptyText': 'Likes, comments and new followers show up here.',
  'connections.followers': 'Followers',
  'connections.following': 'Following',
  'connections.empty': 'Nobody here yet.',

  /* Settings */
  'settings.title': 'Settings',
  'settings.avatar': 'Profile photo',
  'settings.chooseImage': 'Choose image',
  'settings.banner': 'Profile banner',
  'settings.chooseBanner': 'Choose banner',
  'settings.bannerHint': 'Wide image, up to 2 MB. Shown at the top of your profile.',
  'settings.removeAvatar': 'Remove photo',
  'settings.removeBanner': 'Remove banner',
  'settings.bio': 'Bio',
  'settings.bioPlaceholder': 'Tell people what you usually play',
  'settings.city': 'City',
  'settings.cityPlaceholder': 'Where you play',
  'settings.language': 'Language',
  'settings.languageHint': 'Applies to the whole interface.',
  'settings.logout': 'Sign out',
  'settings.updated': 'Profile updated.',
  'settings.imageRemoved': 'Image removed.',
  'settings.confirmRemoveAvatar': 'Remove your profile photo?',
  'settings.confirmRemoveBanner': 'Remove your profile banner?',

  /* Entry */
  'auth.login': 'Sign in',
  'auth.register': 'Create account',
  'auth.subLogin': 'Sign in to pick up where you left off.',
  'auth.subRegister': 'Start logging what you play.',
  'auth.username': 'Username',
  'auth.usernamePlaceholder': 'yourname',
  'auth.email': 'Email',
  'auth.loginField': 'Email or username',
  'auth.password': 'Password',
  'auth.passwordHint': 'at least 8 characters',
  'auth.forgot': 'Forgot my password',
  'auth.haveAccount': 'Already have an account?',
  'auth.noAccount': "Don't have an account yet?",
  'auth.creating': 'Creating…',
  'auth.signingIn': 'Signing in…',
  'auth.welcome': 'Welcome, {name}',
  'auth.sessionError': "Couldn't keep the session. Check your browser cookies.",
  'auth.recoveryTitle': 'Reset password',
  'auth.recoverySub': "We'll send a reset link to your email.",
  'auth.sendLink': 'Send link',
  'auth.backToLogin': 'Back to sign in',
  'auth.resetTitle': 'New password',
  'auth.resetSub': 'Choose a new password for your account.',
  'auth.newPassword': 'New password',
  'auth.savePassword': 'Save password',
  'auth.linkSent': 'If the account exists, the email will arrive shortly.',
  'auth.passwordUpdated': 'Password updated.',

  /* Onboarding */
  'onboard.quote': '“Log the games you played.<br>Keep the ones you want to play.<br>Show your friends what’s worth it.”',
  'onboard.start': 'Get started',
  'onboard.haveAccount': 'I already have an account',

  /* Stats */
  'stats.title': 'Your stats',
  'stats.subtitle': 'What your games say about you.',
  'stats.totalGames': 'Games played',
  'stats.rated': 'Rated',
  'stats.reviews': 'Reviews',
  'stats.avgRating': 'Average rating',
  'stats.yearsActive': 'Active years',
  'stats.genres': 'Genres',
  'stats.studios': 'Studios',
  'stats.decades': 'Decades',
  'stats.platforms': 'Platforms',
  'stats.ratings': 'Your ratings',
  'stats.timeline': 'Last 12 months',
  'stats.empty': 'Not enough data yet. Log a few games and come back.',
  'stats.lockedTitle': 'Full stats are a Pro feature',
  'stats.lockedText': 'Subscribers see genres, studios, decades and the whole diary history all year. On the free plan, this opens in December.',
  'stats.lockedCta': 'See Pro',
  'stats.seasonOpen': 'The December recap is open to everyone.',
  'stats.proBadge': 'Pro',
  'stats.freeBadge': 'Free plan',
  'stats.proUntil': 'Pro until {date}',
  'stats.proForever': 'Pro with no expiry',
  'stats.view': 'View stats',

  /* Pro plan */
  'pro.title': 'Savepoint Pro',
  'pro.tagline': 'For people who take the list seriously.',
  'pro.current': "You're already Pro",
  'pro.free': 'Free plan',
  'pro.cta': 'Subscribe to Pro',
  'pro.soon': "Checkout isn't open yet. For now, Pro is granted manually.",
  'pro.feature.stats.title': 'Stats all year',
  'pro.feature.stats.text': 'Genres, studios, decades and the full diary history, always open.',
  'pro.feature.favorites.title': 'Up to 8 favorites',
  'pro.feature.favorites.text': 'Twice the room to show what you love on your profile.',
  'pro.feature.clone.title': 'Clone lists',
  'pro.feature.clone.text': "Copy someone's list into your account and make it yours.",
  'pro.feature.badge.title': 'Pro badge',
  'pro.feature.badge.text': 'A mark on your profile, right next to your name.',
  'pro.feature.ads.title': 'No ads',
  'pro.feature.ads.text': "Removes the app's only ad slot.",

  /* Ad */
  'ad.label': 'Sponsored',
  'ad.close': 'Close ad',
  'ad.pro.title': 'Savepoint Pro',
  'ad.pro.body': 'Stats all year, more favorites and no ads.',
  'ad.pro.cta': 'See Pro',
  'ad.stats.title': 'Your stats',
  'ad.stats.body': 'Find your most played genres, studios and decades.',
  'ad.stats.cta': 'Open',
  'ad.invite.title': 'The community is playing',
  'ad.invite.body': 'See what everyone else is logging and rating.',
  'ad.invite.cta': 'Take a look',

  /* Errors */
  'error.offline': 'No connection to the server. Check your internet.',
  'error.badResponse': 'Unexpected response from the server.',
  'error.generic': "Couldn't complete that action.",
  'error.loadTitle': "Couldn't load",
  'error.retry': 'Try again',
  'error.notFoundTitle': 'Page not found',
  'error.notFoundText': "That address doesn't exist.",
  'error.goHome': 'Back to home',
  'error.imageTooBig': 'The image must be up to 2 MB.',

  /* Quick toasts */
  'toast.linkCopied': 'Link copied.',
  'toast.copyManually': 'Copy the browser address to share it.',
  'toast.loggedOut': 'You signed out.',
  'toast.favorited': 'Added to favorites.',
  'toast.unfavorited': 'Removed from favorites.',
};

const DICTS = { 'pt-BR': PT, en: EN };

/* -------------------------------------------------------------------------- */
/* Idioma atual                                                               */
/* -------------------------------------------------------------------------- */

let current = FALLBACK;

/** Reduz variantes ("pt", "pt-br", "en-US") para um código suportado. */
export function normalizeLang(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return '';
  if (raw.startsWith('pt')) return 'pt-BR';
  if (raw.startsWith('en')) return 'en';
  return '';
}

/** Prioridade: conta do usuário → navegador → padrão. */
export function initLang(userLang) {
  let stored = '';
  try { stored = localStorage.getItem(STORAGE_KEY) || ''; } catch { /* modo privado */ }
  current = normalizeLang(userLang)
    || normalizeLang(stored)
    || normalizeLang(navigator.language)
    || FALLBACK;
  document.documentElement.lang = current;
  return current;
}

export function setLang(code) {
  current = normalizeLang(code) || FALLBACK;
  try { localStorage.setItem(STORAGE_KEY, current); } catch { /* modo privado */ }
  document.documentElement.lang = current;
  return current;
}

export const getLang = () => current;

/* -------------------------------------------------------------------------- */
/* Tradução                                                                   */
/* -------------------------------------------------------------------------- */

/** Traduz uma chave. Sem tradução, cai no português e depois na própria chave. */
export function t(key, vars) {
  const table = DICTS[current] || PT;
  let text = table[key];
  if (text === undefined) text = PT[key];
  if (text === undefined) return key;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name) => (vars[name] ?? match));
}

/** "3 jogos" / "3 games", com plural correto por idioma. */
export const count = (n, base) => `${n} ${t(`${base}.${n === 1 ? 'one' : 'many'}`)}`;

/* -------------------------------------------------------------------------- */
/* Datas por locale                                                           */
/* -------------------------------------------------------------------------- */

export const dateLocale = () => current;

export function monthYear(month) {
  if (!month) return '';
  const date = new Date(`${month}-02T12:00:00`);
  if (Number.isNaN(date.getTime())) return month;
  return date.toLocaleDateString(current, { month: 'long', year: 'numeric' });
}

/** Rótulo curto para eixo de gráfico: "mar" / "Mar". */
export function monthShort(month) {
  if (!month) return '';
  const date = new Date(`${month}-02T12:00:00`);
  if (Number.isNaN(date.getTime())) return month;
  return date.toLocaleDateString(current, { month: 'short' }).replace('.', '');
}
