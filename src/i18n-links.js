// Textos de "Links compartilhados", nas Configurações (src/meus-links.js).
// Pacote separado do i18n.js: só essa página usa.
// Merge por IDIOMA (não na raiz), então a ordem de carga não importa.
(function () {
  const M = (window.TCG_MESSAGES = window.TCG_MESSAGES || {});

  M.pt = Object.assign(M.pt || {}, {
    "lnk.titulo": "Links compartilhados",
    "lnk.nota": "Quem tem um destes links vê o que você compartilhou naquele dia. Apagar tira do ar na hora e não mexe nas suas cartas. Decks ficam em <a href=\"my-decks\">Meus Decks</a>.",
    "lnk.vazio": "Você não tem links no ar.",
    "lnk.colecao": "Coleção",
    "lnk.pasta": "Pasta",
    "lnk.venda": "Vendas",
    "lnk.graduadas": "Cartas graduadas",
    "lnk.desejo": "Lista de desejo",
    "lnk.binder": "Binder",
    "lnk.apagar": "Apagar",
    "lnk.apagarNome": "Apagar o link de {nome}",
    "lnk.apagarTodos": "Apagar todos",
    "lnk.verTodos": "Ver todos ({n})",
    "lnk.confirma": "Apagar o link de “{nome}”? Quem tem o link deixa de ver. Suas cartas não mudam.",
    "lnk.confirmaTodos": "Apagar os {n} links desta lista? Quem tem algum deles deixa de ver. Suas cartas não mudam.",
    "lnk.erroLista": "Não deu para carregar seus links. Confira a internet e abra esta página de novo.",
    "lnk.erroApagar": "Não deu para apagar. O link continua no ar. Tente de novo em instantes."
  });

  M.en = Object.assign(M.en || {}, {
    "lnk.titulo": "Shared links",
    "lnk.nota": "Anyone with one of these links sees what you shared that day. Deleting takes it offline right away and doesn't touch your cards. Decks are in <a href=\"my-decks\">My Decks</a>.",
    "lnk.vazio": "You have no links online.",
    "lnk.colecao": "Collection",
    "lnk.pasta": "Folder",
    "lnk.venda": "Sales",
    "lnk.graduadas": "Graded cards",
    "lnk.desejo": "Wishlist",
    "lnk.binder": "Binder",
    "lnk.apagar": "Delete",
    "lnk.apagarNome": "Delete the link to {nome}",
    "lnk.apagarTodos": "Delete all",
    "lnk.verTodos": "See all ({n})",
    "lnk.confirma": "Delete the link to “{nome}”? People with the link will no longer see it. Your cards don't change.",
    "lnk.confirmaTodos": "Delete the {n} links in this list? People with any of them will no longer see it. Your cards don't change.",
    "lnk.erroLista": "Couldn't load your links. Check your connection and open this page again.",
    "lnk.erroApagar": "Couldn't delete it. The link is still online. Try again in a moment."
  });

  M.es = Object.assign(M.es || {}, {
    "lnk.titulo": "Enlaces compartidos",
    "lnk.nota": "Quien tiene uno de estos enlaces ve lo que compartiste ese día. Al borrarlo deja de estar disponible al momento y tus cartas no cambian. Los decks están en <a href=\"my-decks\">Mis Decks</a>.",
    "lnk.vazio": "No tienes enlaces publicados.",
    "lnk.colecao": "Colección",
    "lnk.pasta": "Carpeta",
    "lnk.venda": "Ventas",
    "lnk.graduadas": "Cartas graduadas",
    "lnk.desejo": "Lista de deseos",
    "lnk.binder": "Binder",
    "lnk.apagar": "Borrar",
    "lnk.apagarNome": "Borrar el enlace de {nome}",
    "lnk.apagarTodos": "Borrar todos",
    "lnk.verTodos": "Ver todos ({n})",
    "lnk.confirma": "¿Borrar el enlace de “{nome}”? Quien tenga el enlace dejará de verlo. Tus cartas no cambian.",
    "lnk.confirmaTodos": "¿Borrar los {n} enlaces de esta lista? Quien tenga alguno dejará de verlo. Tus cartas no cambian.",
    "lnk.erroLista": "No se pudieron cargar tus enlaces. Revisa la conexión y abre esta página de nuevo.",
    "lnk.erroApagar": "No se pudo borrar. El enlace sigue publicado. Inténtalo de nuevo en unos instantes."
  });
})();
