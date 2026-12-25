// Textos das Novidades (whats-new.html, redesenho de 2026-12-24). Pacote
// SEPARADO do i18n.js pelo mesmo motivo do Vintage e do perfil: só essa página
// usa. O nome da página ("news.heading") fica no i18n.js, que é o que o menu e
// o rodapé de todo o site carregam. O texto das notas vem do
// data/changelog.json, já nos três idiomas.
// Merge por IDIOMA (não na raiz), então a ordem de carga entre os pacotes não
// importa.
(function () {
  const M = (window.TCG_MESSAGES = window.TCG_MESSAGES || {});

  M.pt = Object.assign(M.pt || {}, {
    "news.title": "Novidades - Sleevu",
    "news.sub": "Jogos novos, telas novas e o que mudou no catálogo, do mais recente pro mais antigo.",
    "news.loading": "Carregando…",
    "news.empty": "Sem novidades por enquanto.",
    "nov.tabsAria": "Filtrar por tipo",
    "nov.tab.all": "Tudo",
    "nov.tab.game": "Jogos novos",
    "nov.tab.feature": "Recursos",
    "nov.tab.catalog": "Catálogo",
    "nov.tab.site": "Site",
    "nov.one.game": "Jogo novo",
    "nov.one.feature": "Recurso",
    "nov.one.catalog": "Catálogo",
    "nov.one.site": "Site",
    "nov.new": "Novo",
    "nov.count.one": "{n} novidade",
    "nov.count.other": "{n} novidades",
    "nov.also": "Também em {m}",
    "nov.showMore.one": "Mostrar mais {n}",
    "nov.showMore.other": "Mostrar mais {n}",
    "nov.goCards": "Ver as cartas",
    "nov.goTry": "Dar uma olhada",
    "nov.more": "Ler mais",
    "nov.less": "Mostrar menos"
  });

  M.en = Object.assign(M.en || {}, {
    "news.title": "What's new - Sleevu",
    "news.sub": "New games, new screens and catalog updates, newest first.",
    "news.loading": "Loading…",
    "news.empty": "Nothing new for now.",
    "nov.tabsAria": "Filter by type",
    "nov.tab.all": "All",
    "nov.tab.game": "New games",
    "nov.tab.feature": "Features",
    "nov.tab.catalog": "Catalog",
    "nov.tab.site": "Site",
    "nov.one.game": "New game",
    "nov.one.feature": "Feature",
    "nov.one.catalog": "Catalog",
    "nov.one.site": "Site",
    "nov.new": "New",
    "nov.count.one": "{n} update",
    "nov.count.other": "{n} updates",
    "nov.also": "Also in {m}",
    "nov.showMore.one": "Show {n} more",
    "nov.showMore.other": "Show {n} more",
    "nov.goCards": "See the cards",
    "nov.goTry": "Take a look",
    "nov.more": "Read more",
    "nov.less": "Show less"
  });

  M.es = Object.assign(M.es || {}, {
    "news.title": "Novedades - Sleevu",
    "news.sub": "Juegos nuevos, pantallas nuevas y cambios en el catálogo, de lo más reciente a lo más antiguo.",
    "news.loading": "Cargando…",
    "news.empty": "Sin novedades por ahora.",
    "nov.tabsAria": "Filtrar por tipo",
    "nov.tab.all": "Todo",
    "nov.tab.game": "Juegos nuevos",
    "nov.tab.feature": "Funciones",
    "nov.tab.catalog": "Catálogo",
    "nov.tab.site": "Sitio",
    "nov.one.game": "Juego nuevo",
    "nov.one.feature": "Función",
    "nov.one.catalog": "Catálogo",
    "nov.one.site": "Sitio",
    "nov.new": "Nuevo",
    "nov.count.one": "{n} novedad",
    "nov.count.other": "{n} novedades",
    "nov.also": "También en {m}",
    "nov.showMore.one": "Mostrar {n} más",
    "nov.showMore.other": "Mostrar {n} más",
    "nov.goCards": "Ver las cartas",
    "nov.goTry": "Echar un vistazo",
    "nov.more": "Leer más",
    "nov.less": "Mostrar menos"
  });
})();
