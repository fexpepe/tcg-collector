(function () {
  const shared = window.TCGShared;
  const { addOptions, detailUrl, unique, normalize, escapeHtml, escapeAttribute, speciesName, debounce, t, tn, localizedImg, toRoman } = shared;

  // (veio do shared.js em 2026-09-14: só as páginas de explorar usam o logo
  // do jogo como stand-in do logo de set.)
  // Logo do jogo (assets/games/game_<slug>.webp): usado como stand-in do logo de
  // set quando o set não tem um próprio, e como último fallback quando o logo do
  // set quebra. Jogo sem arquivo de logo leva "" ou fica fora do mapa (é o
  // caso do jump, que ainda não tem catálogo) — aí cai no texto. Entrou o
  // arquivo em assets/games/? Basta preencher aqui e pôr o <img> no tile do
  // hub.html (o hub revela o logo sozinho quando ele carrega).
  // Os -v2 são os mesmos logos sem o véu de alfa e sem padding interno (ver
  // assets/games/README.md) — nome novo porque /assets/* é immutable.
  const GAME_LOGO = {
    pokemon: "game_pokemon.webp", lorcana: "game_lorcana-v2.webp", onepiece: "game_onepiece.webp",
    magic: "game_magic-v2.webp", fab: "game_fab.webp", gundam: "game_gundam-v2.webp", swu: "game_swu-v2.webp", cyberpunk: "game_cyberpunk.webp", sorcery: "game_sorcery-v2.webp", dbfw: "game_dbfw-v2.webp", dbs: "game_dbs.webp",
    ygo: "game_ygo-v2.webp", digimon: "game_digimon-v2.webp", riftbound: "game_riftbound-v2.webp",
    unionarena: "game_unionarena-v2.webp", narutocg: "game_naruto_2027.webp", naruto: "game_naruto-v2.webp", hxh: "game_hxh-v2.webp",
    dbc: "game_dbc-v3.webp", dbsb: "game_dbsb.webp", dbva: "game_dbva.webp", dbbw: "game_dbbw.webp", wow: "game_wow.webp", lotr: "game_lotr-v2.webp", dbz: "game_dbz-v2.webp", weiss: "game_weiss.webp", godzilla: "game_godzilla.webp", palworld: "game_palworld.webp", herorush: "game_herorush.webp", ikorr: "game_ikorr.webp", fftcg: "game_fftcg.webp", grandarchive: "game_grandarchive-v2.webp", hololive: "game_hololive.webp", shadowverse: "game_shadowverse-v2.webp", vanguard: "game_vanguard.webp", duelmasters: "game_duelmasters-v2.webp", narutomythos: "game_narutomythos.webp", narutokayou: "game_narutokayou.webp", harrypotter: "game_harrypotter.webp",
    mbc: "game_mbc-v2.webp", seiya: "game_seiya-v2.webp", seiyatc: "game_seiyatc.webp", seiyacr: "game_seiyacr.webp", fma: "game_fma.webp", pcd: "game_pcd.webp", pcda: "game_pcda.webp", cdm: "game_cdm-v2.webp", gcd: "game_gcd-v2.webp", gw: "game_gw-v2.webp", narutoboruto: "game_naruto_boruto.webp", narutotc: "game_naruto-v2.webp"
  };
  function gameLogoUrl(game) {
    const f = GAME_LOGO[game];
    return f ? "assets/games/" + f : "";
  }

  let cards = [];
  let cardsById = new Map();
  let indexes = null;
  let manifest = null;
  let totalCatalogCount = 0;
  const owned = shared.createCollectionStore();
  const wishlist = shared.createWishlistStore();
  const prices = shared.createPriceStore();
  // Pokédex "já tenho": checklist por espécie (dexId), independente de carta.
  // Sincroniza na conta e entra no backup como os favoritos (ver shared.js).
  const dexOwned = shared.createDexOwnedStore();

  const elements = {
    grid: document.getElementById("cardGrid"),
    empty: document.getElementById("emptyState"),
    search: document.getElementById("searchInput"),
    generationChips: document.getElementById("generationChips"),
    setRegionChips: document.getElementById("setRegionChips"),
    typeFilter: document.getElementById("typeFilter"),
    favFilter: document.getElementById("favFilter"),
    dexFilter: document.getElementById("dexFilter"),
    dexProgressFill: document.getElementById("dexProgressFill"),
    setFilter: document.getElementById("setFilter"),
    languageFilter: document.getElementById("languageFilter"),
    ownedFilter: document.getElementById("ownedFilter"),
    ownedCount: document.getElementById("ownedCount"),
    totalCount: document.getElementById("totalCount"),
    completionRate: document.getElementById("completionRate"),
    resultCount: document.getElementById("resultCount"),
    setsViewToggle: document.getElementById("setsViewToggle"),
    setsSort: document.getElementById("setsSort"),
    setsTopo: document.getElementById("setsTopo")
  };
  const view = elements.grid.dataset.view || "pokedex";
  // Artistas e Treinadores (2026-10-17): o desenho, a ordem e o resumo moram no
  // src/entidades.js, que só essas duas páginas carregam. Aqui ficam os dados.
  const ent = (view === "artists" || view === "trainers") ? window.SleevuEntidades || null : null;
  // Pokédex (2026-10-17): o desenho da grade mora no src/dex.js, que só o
  // pokedex.html carrega. Os dados (espécies, captura, filtros) ficam aqui.
  const dex = view === "pokedex" ? window.SleevuDex || null : null;
  // Visão grade/lista dos Sets (só na página de Sets). Mesma UI e persistência
  // da página de Cartas; a classe .is-list na grade faz o CSS virar linhas.
  let setsView = localStorage.getItem("tcg-sets-view") === "list" ? "list" : "grid";
  // Ordenar dos Sets (2026-11-14), ao lado da Visualização e guardado do
  // mesmo jeito (vale em todo jogo). "padrao" é a lista nas seções do jogo; as
  // outras ordens estão em ordenaSets.
  const ORDENS_DOS_SETS = ["padrao", "progresso", "recentes", "antigos", "nome", "valor"];
  let ordemSets = (() => {
    try { const v = localStorage.getItem("tcg-sets-ordem"); return ORDENS_DOS_SETS.includes(v) ? v : "padrao"; } catch (e) { return "padrao"; }
  })();
  // Página de Sets filtrada por uma série específica (?serie=id).
  const serieParam = new URLSearchParams(window.location.search).get("serie") || "";
  // ?line=opcd|op2002 (atalho vintage do hub): mostra SÓ os sets daquela linha do
  // jogo-pai (One Piece), pelos prefixos de setId dela. Lido pelo shared, que
  // resolve os apelidos (o ?line=nrt-nf antigo abre a linha nrt-dc).
  const lineParam = shared.lineParamOf();
  // Escopo por linha de jogo (registro no shared): ?line= conhecida = página da
  // linha; sem line = jogo principal (as linhas vintage têm páginas próprias).
  const lineScope = shared.lineScope((window.SLEEVU && window.SLEEVU.game) || "pokemon", lineParam);
  const lineDef = lineScope.def;
  // Endereço da tela de Sets deste jogo (/games/<jogo>, desde 2026-09-30) e o
  // do jogo sem a linha: os links de série e de "voltar" saem daqui.
  const urlDoJogo = (window.SLEEVU && window.SLEEVU.urlDoJogo) || (() => "");
  const jogoAtual = (window.SLEEVU && window.SLEEVU.game) || "pokemon";
  const telaDoJogo = urlDoJogo(jogoAtual, lineDef ? lineParam : "") || "sets";
  const telaSemLinha = urlDoJogo(jogoAtual, "") || `sets?game=${jogoAtual}`;
  // Índice de sets que a borda põe na tela de um jogo (functions/games/). O
  // service worker guarda cada /games/<jogo> na entrada dele, mas é barato
  // garantir: se uma cópia chegar com o índice de OUTRO jogo, ele sai.
  if (view === "sets") {
    document.querySelectorAll("[data-indice-jogo]").forEach((el) => {
      if (`/games/${el.getAttribute("data-indice-jogo")}` !== telaDoJogo) el.remove();
    });
    // Título da aba no idioma de quem lê (2026-11-22). A borda escreve o <title>
    // em português (é o que o robô lê) e põe o inglês e o espanhol em
    // data-titulo-en/-es; o título não leva data-i18n (o Google rodaria o JS em
    // português e indexaria o genérico "Sets - Sleevu"), então ninguém o trocava.
    const tituloDaAba = document.querySelector("title");
    const tituloNoIdioma = tituloDaAba && tituloDaAba.getAttribute(`data-titulo-${shared.getLanguage()}`);
    if (tituloNoIdioma) document.title = tituloNoIdioma;
    // Cópia GENÉRICA do sets.html num /games/<jogo> (2026-12-04): a reserva que
    // o service worker abre pra um jogo ainda não visitado (reservaDaNavegacao,
    // sw.js) e o app nativo. O <title> dela ainda tem o data-i18n de "Sets -
    // Sleevu", e a aba ficava assim até a próxima visita. Aqui ele ganha o
    // nome do jogo (ou da linha), no molde do título da borda. O data-i18n
    // sai, senão a tradução o devolveria pro genérico. A página que a borda
    // montou não tem data-i18n no <title> (decora-app.js) e não entra aqui;
    // o robô não tem service worker e lê o da borda.
    else if (tituloDaAba && tituloDaAba.hasAttribute("data-i18n") && /^\/games\/[a-z0-9-]+$/.test(location.pathname)) {
      const nome = (lineDef && lineDef.label) || (window.SLEEVU && window.SLEEVU.name) || "";
      if (nome) {
        tituloDaAba.removeAttribute("data-i18n");
        document.title = shared.t("title.gameSets", { nome });
      }
    }
  }
  // "Sobre" do jogo vintage (src/sobre-jogo.js, 2026-11-12): o bloco com a
  // história no topo da tela, no lugar do destaque do "Último set". A borda já
  // manda o bloco em pt no HTML (robô e primeiro paint); aqui ele é redesenhado
  // no idioma da pessoa e, com os sets em mãos, com os links da linha do tempo.
  // Fora da borda (app nativo, /sets?game=dbc, a reserva do service worker) é
  // daqui que ele nasce. A página de uma série (?serie=) não tem o bloco.
  const sobreApi = window.SleevuSobre || null;
  const urlDaTela = String(telaDoJogo).replace(/^\/games\//, "");
  const comSobre = view === "sets" && !serieParam && !!sobreApi && sobreApi.tem(urlDaTela);
  if (view === "sets") {
    document.querySelectorAll(".sx-sobre").forEach((el) => {
      if (!comSobre || serieParam || el.getAttribute("data-sobre-jogo") !== urlDaTela) el.remove();
    });
  }
  // Sets do jogo por id, pros links da linha do tempo (preenchido na lista sem
  // busca, em getViewItems).
  let setsPorId = null;
  // "Saber mais" aberto (o corpo nasce fechado): o redesenho do bloco — no
  // idioma da pessoa, ou com os links quando os sets chegam — não o fecha.
  let sobreAberto = false;
  const sobrePromise = comSobre
    ? fetch(`data/sobre/${urlDaTela}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    : Promise.resolve(null);
  function desenhaSobre(dados) {
    const antes = document.querySelector(".sx-sobre");
    // Sem o JSON (offline sem cópia): o bloco da borda, mesmo em pt, aparece —
    // sem o data-idioma o CSS deixa de guardá-lo escondido.
    if (!dados) { if (antes) antes.removeAttribute("data-idioma"); return; }
    const lang = shared.getLanguage();
    // Bloco da borda já no idioma e sem os sets ainda: fica como está.
    if (antes && !setsPorId && antes.getAttribute("data-idioma") === sobreApi.idioma(lang)) return;
    const caixa = document.createElement("div");
    caixa.innerHTML = sobreApi.html(dados, lang, {
      hrefDoSet: (id) => (setsPorId && setsPorId.has(id) ? setDetailUrl(setsPorId.get(id)) : ""),
      aberto: sobreAberto
    });
    const novo = caixa.firstElementChild;
    if (!novo) return;
    novo.hidden = !!normalize(elements.search.value);
    if (antes) antes.replaceWith(novo);
    else {
      const ancora = document.querySelector(".results-header");
      if (ancora) ancora.before(novo);
    }
  }
  if (comSobre) {
    sobrePromise.then(desenhaSobre);
    // "Saber mais": abre e fecha a história e a linha do tempo. Delegado,
    // porque o bloco é trocado inteiro no redesenho.
    document.addEventListener("click", (event) => {
      const botao = event.target.closest && event.target.closest(".sx-sobre-abre");
      if (!botao) return;
      const corpo = document.getElementById(botao.getAttribute("aria-controls"));
      if (!corpo) return;
      sobreAberto = corpo.hidden;
      corpo.hidden = !sobreAberto;
      botao.setAttribute("aria-expanded", String(sobreAberto));
      const rotulo = botao.querySelector("span");
      if (rotulo) rotulo.textContent = botao.getAttribute(sobreAberto ? "data-menos" : "data-mais");
    });
  }
  // Topo da tela de um jogo moderno: o destaque do lançamento (pintaTopo) mora
  // ACIMA da linha do contador desde 2026-11-14. Enquanto o catálogo chega, o
  // lugar fica guardado — sem isto a linha do contador e a grade desceriam
  // inteiras quando o destaque aparecesse.
  if (view === "sets" && elements.setsTopo && !comSobre && !serieParam) {
    elements.setsTopo.innerHTML = '<div class="skel sx-topo-skel" aria-hidden="true"></div>';
  }
  const pager = shared.createPager({
    grid: elements.grid,
    pageSize: 60,
    // Scroll infinito: reaplica o estado recolhido aos cards recém-inseridos.
    onAppend: () => {
      if (view === "sets") { applyCollapsed(); refineVisibleSets(); }
      if (ent) ent.pintou(elements.grid); // capas dos cartões que acabaram de entrar
    }
  });
  let selectedGeneration = "";
  // Região padrão segue a preferência de idioma de carta; sem preferência ("all")
  // mantém o comportamento antigo (Inglês). Com preferência, os chips de região
  // somem (o seletor global de idioma passa a governar) — ver init().
  const isPokemonGame = () => ((window.SLEEVU && window.SLEEVU.game) || "pokemon") === "pokemon";
  let selectedLangRegion = shared.getCardLang() !== "all"
    ? shared.cardLanguageRegion(shared.getCardLang())
    : "english";

  // Valor total por set memoizado (a busca da página de Sets recalculava o
  // catálogo INTEIRO a cada tecla). Invalidado quando algo muda no preview
  // (posse/preço manual) — o único caminho de edição nesta página.
  const setValueMemo = new Map();

  const preview = shared.createCardPreview({
    getCard: (cardId) => cardsById.get(cardId),
    store: owned,
    prices,
    wishlist,
    onOwnedChange: () => {
      setValueMemo.clear();
      limpaContagens();
      refinedSets.clear();
      refining.clear();
      // Se a grade tem tiles de carta, atualiza posse in-place (re-renderizar
      // tudo fazia as imagens piscarem/recarregarem a cada +/− no preview).
      const tiles = elements.grid.querySelectorAll(".card-tile");
      if (tiles.length) {
        tiles.forEach((tile) => shared.refreshTileOwnership(tile, owned, wishlist));
        if (elements.ownedCount) elements.ownedCount.textContent = owned.size;
      } else {
        render();
      }
    }
  });

  const cardLang = shared.getCardLang();
  const langMatch = (value) => cardLang === "all" || shared.normalizeCardLanguage(value) === cardLang;

  // Pokédex e SETS rodam só com índices + manifest: nenhuma das duas telas
  // mostra dado de carta, e baixar o catálogo pra elas era o gargalo da tela de
  // sets (43 MB no Magic). As demais visões (artistas/treinadores/cartas) ainda
  // precisam das cartas e baixam só os chunks do idioma escolhido.
  // Artistas e Treinadores entram na mesma lista: a cápsula deles mostra só
  // nome, total e quantas você tem (createGroupCard nem imagem usa), e as três
  // coisas saem do índice `{ name, cardIds }` — mas a página baixava o catálogo
  // INTEIRO pra depois jogar as cartas fora. No Magic isso eram 238 requisições
  // e 2,4 MB comprimidos (8 MB depois de descomprimir) pra desenhar 60 cápsulas.
  //
  // O catálogo não some: a busca daqui casa contra as CARTAS de propósito
  // ("Artista, carta, set, número…"), então ele é carregado no primeiro caractere
  // digitado — ver garanteCartas(). Quem só abre a página e clica num artista
  // não paga nada disso; quem busca paga o mesmo de antes, uma vez.
  const soIndices = view === "pokedex" || view === "sets" || view === "artists" || view === "trainers";
  const catalogPromise = soIndices
    ? Promise.resolve(shared.loadIndexesOnly())
    : shared.loadCatalog(cardLang);
  // Skeletons enquanto os chunks baixam (a Pokédex é instantânea: só índices).
  if (view !== "pokedex" && elements.grid) shared.showSkeletons(elements.grid, view === "sets" ? "set" : "card", 12);

  // Na página de Sets, carrega o câmbio junto (pro valor total do set já sair
  // convertido na moeda escolhida).
  Promise.all([catalogPromise, view === "sets" ? shared.loadFxRates() : Promise.resolve()])
    .then(([catalog]) => {
      cards = catalog.cards;
      cardsById = new Map(cards.map((card) => [card.id, card]));
      indexes = catalog.indexes || buildIndexes(cards);
      manifest = catalog.manifest || null;
      totalCatalogCount = cards.length
        ? cards.filter((card) => langMatch(card.language)).length
        : (catalog.manifest ? catalog.manifest.sets.filter((set) => langMatch(set.language) && !set.retired).reduce((sum, set) => sum + (set.count || 0), 0) : 0);
      // Só com as cartas em mãos a migração acerta a variante padrão; sem elas
      // (sets/pokedex, que rodam por índice) fica pra outra página do jogo.
      if (cards.length) owned.migrateLegacy((cardId) => shared.defaultVariant(cardsById.get(cardId)));
      if (view === "sets") indexAmbiguousSetNames();
      init();
      preview.openFromUrl(); // ?card=<id> compartilhado: reabre o popup
    })
    .catch((error) => {
      if (elements.setsTopo) elements.setsTopo.replaceChildren(); // a reserva do destaque não fica pulsando em cima do erro
      shared.mostraErroDeCatalogo(elements.empty, error);
      elements.empty.hidden = false;
    });

  // Traz as CARTAS pra uma tela que abriu só com índices (artistas/treinadores).
  // Chamada no primeiro caractere digitado na busca — é ali que os campos de
  // carta (nome, set, número) passam a ser necessários. Uma vez só por sessão de
  // página; enquanto baixa, a tela segue mostrando o resultado por índice.
  let cartasPromise = null;
  function garanteCartas() {
    if (cards.length) return Promise.resolve(true);
    if (!cartasPromise) {
      cartasPromise = shared.loadCatalog(cardLang).then((catalog) => {
        cards = catalog.cards || [];
        cardsById = new Map(cards.map((card) => [card.id, card]));
        if (catalog.indexes) indexes = catalog.indexes;
        if (cards.length) owned.migrateLegacy((cardId) => shared.defaultVariant(cardsById.get(cardId)));
        return true;
      }).catch(() => false);
    }
    return cartasPromise;
  }

  function init() {
    // Com preferência de idioma de carta, o filtro de região vira redundante
    // (só aquele idioma é carregado) — esconde pra não conflitar. Também some
    // fora do Pokémon: região (EN/JP/CN/PT do MESMO set) é conceito de Pokémon;
    // no One Piece/Lorcana cada carta tem sua região (ex.: vintage Carddass = JP),
    // e filtrar por região esconderia o vintage por baixo do padrão "english".
    if (elements.setRegionChips && (shared.getCardLang() !== "all" || !isPokemonGame())) {
      elements.setRegionChips.hidden = true;
    }
    // Índice nome→cardIds: só serve pra contar quantas cartas SUAS estão em cada
    // set, então é buscado DEPOIS do primeiro paint e só se houver coleção neste
    // jogo. Quem chega sem coleção não paga o download (1,3 MB no Magic).
    if (manifestMode() && owned.size > 0) {
      shared.loadIndexSlice("sets").then((slice) => {
        if (!slice) return;
        indexes = indexes || {};
        indexes.sets = slice;
        indexCardIdsByEntry();
        limpaContagens();
        render();
      });
    }
    if (ent) {
      ent.liga({
        view,
        game: jogoAtual,
        manifest: () => manifest,
        // O recorte de idioma/região muda as cartas de cada um (e a capa).
        recorte: () => `${cardLang}|${elements.setRegionChips && !elements.setRegionChips.hidden ? selectedLangRegion : ""}`,
        busca: () => elements.search.value.trim(),
        onChange: () => render({ resetCount: true })
      });
    }
    if (dex) {
      dex.liga({
        progresso: dexProgress,
        busca: () => elements.search.value.trim(),
        // "Já tenho" pelo Modo marcar: grava, atualiza resumo e chips, e
        // devolve se a espécie ficou marcada (a célula se acerta no lugar).
        marca: (dexId) => {
          dexOwned.toggle(String(dexId));
          updatePokedexStats();
          return dexOwned.has(String(dexId));
        }
      });
    }
    if (view === "sets" && serieParam) applySerieTitle();
    if (view === "sets" && lineDef) applyLineTitle();
    hydrateFilters();
    // ?dex=have|missing (Hub, medalhas): abre a Pokédex já filtrada.
    if (view === "pokedex" && elements.dexFilter) {
      const dexParam = new URLSearchParams(window.location.search).get("dex") || "";
      if (dexParam === "have" || dexParam === "missing") elements.dexFilter.value = dexParam;
    }
    bindEvents();
    render();
    // Outra aba mexeu na coleção (ou uma gravação falhou e o store voltou ao
    // disco): recalcula contagens e progresso dos sets.
    document.addEventListener("sleevu:data-rehydrated", () => { limpaContagens(); render(); });
    // Pokédex automática marcou um Pokémon (carta adicionada pelo preview).
    if (view === "pokedex") document.addEventListener("sleevu:dex-marked", () => render());
  }

  // Na página de uma série, troca o título "Sets" pelo nome da série e põe um
  // link de volta pra lista completa.
  function applySerieTitle() {
    const head = document.querySelector(".page-head");
    const h1 = head && head.querySelector("h1");
    if (!h1) return;
    // Só o título: o nome do jogo (.h1-jogo) fica na frente, como na lista.
    const titulo = h1.querySelector(".h1-titulo") || h1;
    titulo.removeAttribute("data-i18n");
    titulo.textContent = serieDisplayName(serieParam);
    // Desktop: "Jogos › Pokémon › Scarlet & Violet" no lugar do "← Sets", que
    // fica só pro celular (o CSS esconde um ou outro).
    trilhaDoJogo(titulo.textContent);
    if (!head.querySelector(".serie-back")) {
      const back = document.createElement("a");
      back.className = "serie-back";
      back.href = telaDoJogo;
      back.textContent = t("nav.sets");
      // No PAI DO H1, não no .page-head: desde que o título dividiu a faixa com
      // a busca, o h1 vive dentro de .page-head-bar-text e não é mais filho
      // direto do .page-head. insertBefore com um nó que não é filho LANÇA, e a
      // exceção subia até o .catch() do boot — a página da série (e a da linha
      // vintage) ficava em branco com "não foi possível carregar o catálogo".
      h1.parentElement.insertBefore(back, h1);
    }
  }

  // Tela de uma linha (/games/naruto-data-carddass): trilha e link de volta ao
  // jogo da marca. Desde 2026-12-03 o h1 e a trilha da linha são os de um
  // jogo qualquer: a
  // linha é jogo próprio no endereço (/games/naruto-data-carddass), a borda
  // serve o h1 "Naruto Data Carddass Sets" e o JSON-LD das páginas de set diz
  // "Jogos › Naruto Data Carddass › <set>". Até ali o JS trocava o h1 por
  // "Data Carddass (arcade) Vintage · Data Carddass — arcade (2005–2010)" e a
  // trilha passava pelo jogo da marca: o Google, que roda o JS, lia um h1 sem
  // o "Naruto", e uma trilha que não batia com a do JSON-LD (docs/seo/AUDIT.md).
  // O período e o "Vintage" seguem no "Sobre", logo abaixo do título; o "←
  // <jogo da marca>" do celular fica.
  function applyLineTitle() {
    const head = document.querySelector(".page-head");
    const h1 = head && head.querySelector("h1");
    if (!h1) return;
    shared.setCrumbs([{ label: lineDef.label }], shared.jogoVintage(jogoAtual, lineParam));
    if (!head.querySelector(".serie-back")) {
      const back = document.createElement("a");
      back.className = "serie-back";
      back.href = telaSemLinha;
      back.textContent = (window.SLEEVU && window.SLEEVU.name) || "";
      // No PAI DO H1, não no .page-head: desde que o título dividiu a faixa com
      // a busca, o h1 vive dentro de .page-head-bar-text e não é mais filho
      // direto do .page-head. insertBefore com um nó que não é filho LANÇA, e a
      // exceção subia até o .catch() do boot — a página da série (e a da linha
      // vintage) ficava em branco com "não foi possível carregar o catálogo".
      h1.parentElement.insertBefore(back, h1);
    }
  }

  // Trilha de 3 níveis das vistas de série e de linha: Jogos › <jogo> › <aqui>.
  // O <jogo> leva pra lista completa de sets (/games/<jogo>, sem a linha), o
  // mesmo destino do "← <jogo>" que o celular continua vendo. Jogo vintage
  // começa em "Vintage" (o 1º nível acompanha o <jogo>, por isso sem a linha).
  function trilhaDoJogo(aqui) {
    const nome = (window.SLEEVU && window.SLEEVU.name) || "";
    if (nome) shared.setCrumbs([{ label: nome, href: telaSemLinha }, { label: aqui }], shared.jogoVintage(jogoAtual, ""));
  }

  function hydrateFilters() {
    if (elements.setFilter) addOptions(elements.setFilter, unique(cards.map((card) => card.set)));
    if (elements.languageFilter) addOptions(elements.languageFilter, unique(cards.map((card) => shared.normalizeCardLanguage(card.language))), (value) => shared.cardLanguageLabel(value));
    hydrateTypeFilter();
    buildGenerationChips();
  }

  function hydrateTypeFilter() {
    if (!elements.typeFilter) return;
    const present = view === "pokedex" && window.TCG_POKEMON_NAMES
      ? new Set(Object.values(window.TCG_POKEMON_TYPES || {}).flat())
      : new Set(cards.flatMap((card) => shared.typesForDex(card.dexId)));
    shared.POKEMON_TYPES.filter((type) => present.has(type)).forEach((type) => {
      const option = document.createElement("option");
      option.value = type;
      option.textContent = shared.typeLabel(type);
      elements.typeFilter.appendChild(option);
    });
  }

  function buildGenerationChips() {
    if (!elements.generationChips) return;

    // Na Pokédex completa as 9 gerações sempre existem, com ou sem carta.
    const generations = view === "pokedex" && window.TCG_POKEMON_NAMES
      ? [1, 2, 3, 4, 5, 6, 7, 8, 9]
      : unique(cards.map((card) => card.generation).filter(Boolean)).sort((a, b) => Number(a) - Number(b));
    const options = [{ value: "", label: t("chip.allGenerations") }]
      .concat(generations.map((value) => {
        const region = shared.regionForGeneration(value);
        return { value: String(value), label: region ? `Gen ${toRoman(value)} · ${region}` : `Gen ${toRoman(value)}` };
      }));

    elements.generationChips.innerHTML = "";
    options.forEach((option) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      chip.dataset.generation = option.value;
      chip.textContent = option.label;
      chip.setAttribute("aria-pressed", option.value === selectedGeneration ? "true" : "false");
      // Pokédex: contagem capturados/total por geração ao lado do rótulo
      // (preenchida por refreshGenerationCounts, junto com o resumo).
      if (view === "pokedex") {
        const count = document.createElement("span");
        count.className = "chip-count";
        chip.appendChild(count);
      }
      elements.generationChips.appendChild(chip);
    });
  }

  function refreshGenerationCounts(progress) {
    if (!elements.generationChips || !progress) return;
    elements.generationChips.querySelectorAll(".chip").forEach((chip) => {
      const count = chip.querySelector(".chip-count");
      if (!count) return;
      const g = chip.dataset.generation;
      const p = g ? progress.gen[g] : progress;
      count.textContent = p ? `${p.c}/${p.t}` : "";
    });
  }

  // Grade ↔ lista dos Sets: só alterna a classe .is-list na grade (CSS faz o
  // resto), reflete nos botões e persiste. Sem re-render — é layout puro.
  function applySetsView() {
    if (elements.grid) elements.grid.classList.toggle("is-list", setsView === "list");
    if (elements.setsViewToggle) {
      elements.setsViewToggle.querySelectorAll("[data-grid-view]").forEach((b) => {
        b.setAttribute("aria-pressed", b.dataset.gridView === setsView ? "true" : "false");
      });
    }
  }

  function bindEvents() {
    const applyFilters = () => render({ resetCount: true });
    elements.search.addEventListener("input", debounce(() => {
      // Artistas/Treinadores abrem sem as cartas (ver soIndices). A busca aqui
      // procura também por nome de carta, set e número, então o primeiro texto
      // digitado é o gatilho pra buscá-las. Desenha o que já dá pra desenhar e
      // repinta quando elas chegam — sem isto, a primeira busca ficaria muda.
      if (soIndices && view !== "sets" && view !== "pokedex" && elements.search.value.trim() && !cards.length) {
        garanteCartas().then(() => render({ resetCount: true }));
      }
      applyFilters();
    }, 200));
    [elements.typeFilter, elements.favFilter, elements.dexFilter, elements.setFilter, elements.languageFilter, elements.ownedFilter].filter(Boolean).forEach((element) => {
      element.addEventListener("input", applyFilters);
    });
    // "Já tenho" no card da Pokédex: o botão fica FORA do <a> (botão dentro de
    // link é HTML inválido e o clique navegaria). Atualiza o card no lugar —
    // re-renderizar a grade inteira faria os sprites piscarem — e o resumo.
    if (view === "pokedex") {
      elements.grid.addEventListener("click", (event) => {
        const button = event.target.closest("[data-dex-toggle]");
        if (!button) return;
        event.preventDefault();
        const article = button.closest(".pokedex-card");
        const dexId = article ? article.dataset.dexId : "";
        if (!dexId) return;
        dexOwned.toggle(dexId);
        const marked = dexOwned.has(dexId);
        button.setAttribute("aria-pressed", String(marked));
        button.textContent = dexHaveLabel(marked);
        article.classList.toggle("owned", marked || Number(article.dataset.ownedCount) > 0);
        updatePokedexStats();
      });
      // O botão "Marcar N como já tenho" (marcar em massa os Pokémon filtrados)
      // saiu em 2026-09-14: aparecia ao tocar num chip de geração e, no
      // celular, roubava a linha do título sem ninguém pedir por ele. O "já
      // tenho" continua carta a carta, no botão de cada card.
    }

    if (elements.setsViewToggle) {
      applySetsView(); // estado inicial (antes do primeiro render) a partir da pref salva
      elements.setsViewToggle.addEventListener("click", (event) => {
        const button = event.target.closest("[data-grid-view]");
        if (!button) return;
        setsView = button.dataset.gridView === "list" ? "list" : "grid";
        try { localStorage.setItem("tcg-sets-view", setsView); } catch (e) { /* storage cheio ou bloqueado: a troca vale só nesta visita */ }
        applySetsView();
        refineVisibleSets(); // na lista do celular o valor aparece: agora vale refinar
      });
    }
    if (elements.setsSort) {
      elements.setsSort.addEventListener("change", () => {
        ordemSets = ORDENS_DOS_SETS.includes(elements.setsSort.value) ? elements.setsSort.value : "padrao";
        try { localStorage.setItem("tcg-sets-ordem", ordemSets); } catch (e) { /* storage cheio ou bloqueado: a ordem vale só nesta visita */ }
        render({ resetCount: true });
      });
    }

    if (elements.generationChips) {
      elements.generationChips.addEventListener("click", (event) => {
        const chip = event.target.closest("[data-generation]");
        if (!chip) return;
        selectedGeneration = chip.dataset.generation;
        Array.from(elements.generationChips.children).forEach((node) => {
          node.setAttribute("aria-pressed", node === chip ? "true" : "false");
        });
        applyFilters();
      });
    }

    if (elements.setRegionChips) {
      // Na tela de Sets a origem tem DUAS caras (chips no desktop, <select> no
      // celular — sets.html); nos Treinadores só os chips. Os dois escrevem no
      // mesmo estado e um espelha o outro, senão trocar de largura mostraria
      // um controle desatualizado.
      const regionSelect = elements.setRegionChips.querySelector("[data-lang-region-select]");
      const setLangRegion = (region) => {
        selectedLangRegion = region;
        elements.setRegionChips.querySelectorAll("[data-lang-region]").forEach((node) => {
          node.setAttribute("aria-pressed", node.dataset.langRegion === region ? "true" : "false");
        });
        if (regionSelect && regionSelect.value !== region) regionSelect.value = region;
        applyFilters();
      };
      elements.setRegionChips.addEventListener("click", (event) => {
        const chip = event.target.closest("[data-lang-region]");
        if (chip) setLangRegion(chip.dataset.langRegion);
      });
      if (regionSelect) regionSelect.addEventListener("change", () => setLangRegion(regionSelect.value));
    }

    // O chunk do set é o maior item do caminho até a primeira carta, e hoje ele
    // só começa a baixar DEPOIS de: navegação -> HTML -> game.js -> manifest ->
    // shared/detail. O toque antecede a navegação em ~100-300ms; começar por
    // aqui adianta o chunk (e o irmão de preços) nesse intervalo. O SW guarda
    // no DATA_CACHE, então a página seguinte já encontra tudo pronto.
    const prefetchados = new Set();
    function prefetchChunk(card) {
      const file = card && card.dataset.chunk;
      if (!file || prefetchados.has(file)) return;
      prefetchados.add(file);
      // O irmão de preço só existe com `pc` no manifest: jogo sem preço não
      // grava chunk de preço desde 2026-11-14 (split-pricing.mjs).
      const comPreco = window.TCG_MANIFEST && window.TCG_MANIFEST.pc;
      [file, comPreco && file.includes("/sets/") ? file.replace("/sets/", "/pricing-chunks/") : ""].forEach((url) => {
        if (!url) return;
        const l = document.createElement("link");
        l.rel = "prefetch";
        l.as = "fetch";
        l.href = url;
        document.head.appendChild(l);
      });
    }
    elements.grid.addEventListener("pointerdown", (event) => {
      const card = event.target.closest(".set-card");
      if (card) prefetchChunk(card);
    }, { passive: true });

    elements.grid.addEventListener("click", (event) => {
      const imageButton = event.target.closest("[data-preview-card-id]");
      if (imageButton) {
        preview.open(imageButton.dataset.previewCardId, imageButton.dataset.previewVariant);
        return;
      }
      // Recolher/expandir uma seção de sets (série do Pokémon ou categoria do
      // Lorcana/One Piece). O "X sets →" da série continua sendo um link normal.
      const toggle = event.target.closest(".cat-toggle, .set-category-head");
      if (toggle) {
        const head = toggle.closest(".set-series-head");
        if (head && head.dataset.cat) { toggleCategory(head.dataset.cat); return; }
      }
      // "+N" dos produtos do lançamento: abre os chips que estavam guardados.
      const maisKids = event.target.closest("[data-kids-more]");
      if (maisKids) { maisKids.parentElement.classList.add("is-open"); return; }
      // Card de set compacto: clicar em qualquer lugar (menos num link) navega.
      const setCard = event.target.closest(".set-card");
      if (setCard && setCard.dataset.href && !event.target.closest("a")) {
        window.location.href = setCard.dataset.href;
      }
    });
  }

  // Categorias de sets recolhíveis (Lorcana/One Piece: Principais/Promos/Vintage…).
  // Estado por (jogo + categoria) no localStorage — persiste entre visitas.
  const COLLAPSE_KEY = "tcg-sets-collapsed";
  function collapsedSet() {
    try { return new Set(JSON.parse(localStorage.getItem(COLLAPSE_KEY) || "[]")); } catch (e) { return new Set(); }
  }
  function catKey(name) { return `${(window.SLEEVU && window.SLEEVU.game) || "pokemon"}:${name}`; }
  function isCategoryCollapsed(name) { return collapsedSet().has(catKey(name)); }
  function toggleCategory(name) {
    const set = collapsedSet();
    const k = catKey(name);
    if (set.has(k)) set.delete(k); else set.add(k);
    try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...set])); } catch (e) { /* ignora */ }
    applyCollapsed();
  }
  // Percorre a grade em ordem, marca cada card com a categoria vigente e esconde
  // os das categorias recolhidas (+ atualiza a seta e o estado do cabeçalho).
  function applyCollapsed() {
    const collapsed = collapsedSet();
    let cur = null, hidden = false;
    for (const node of elements.grid.children) {
      if (node.classList.contains("set-series-head")) {
        cur = node.dataset.cat || "";
        hidden = collapsed.has(catKey(cur));
        node.classList.toggle("is-collapsed", hidden);
        const btn = node.querySelector(".cat-toggle") || node;
        btn.setAttribute("aria-expanded", String(!hidden));
        const caret = node.querySelector(".cat-caret");
        if (caret) caret.textContent = hidden ? "▸" : "▾";
      } else if (node.classList.contains("set-card")) {
        if (cur != null) node.dataset.cat = cur;
        node.hidden = hidden;
      }
    }
  }

  // Quantas cartas a coleção tem, UMA conta por render: o owned.size percorre a
  // coleção inteira e aloca dois arrays por carta, e a Vitrine (2026-10-08) o
  // lia em cada cartão de set — medido em Node, 12, 76 e 338 ms por página de
  // 60 cartões com 1, 5 e 20 mil cartas no jogo, e o boot faz ao menos três
  // renders. O pager desenha cartões depois do render (rolagem): vale o mesmo.
  let tamanhoDaColecao = null;
  function colecaoTem() {
    if (tamanhoDaColecao == null) tamanhoDaColecao = owned.size;
    return tamanhoDaColecao;
  }

  function render({ resetCount = false } = {}) {
    tamanhoDaColecao = null;
    // Pokédex não filtra cartas (roda por espécie via índices); as outras
    // visões partem das cartas visíveis após os filtros.
    // filterCards() varre o catálogo; sets e pokedex não têm catálogo carregado
    // (e não precisam) — passam direto.
    const items = view === "pokedex" ? (dex ? dex.itens(pokedexViewItems()) : pokedexViewItems())
      : getViewItems(manifestMode() ? [] : filterCards());
    pager.render(items, createViewItem, { resetCount }); // onAppend reaplica o recolhido
    if (view === "sets") { applyCollapsed(); refineVisibleSets(); }
    // Buscando, o "Sobre" sai da frente: a pessoa quer o set, e a resposta
    // ficaria abaixo de uma dobra inteira de história.
    if (comSobre) {
      const sobreEl = document.querySelector(".sx-sobre");
      if (sobreEl) sobreEl.hidden = !!normalize(elements.search.value);
    }
    if (ent) ent.pintou(elements.grid);

    // Cabeçalhos de série não contam como resultado: o Yu-Gi-Oh! dizia "595
    // resultados" com 594 sets. (O destaque do topo nem passa por aqui: mora
    // fora da grade desde 2026-11-14, ver pintaTopo.)
    const realCount = items.filter((item) => !item.cabecalho && !/^(series-head|category-head)$/.test(item.type)).length;
    elements.empty.hidden = realCount > 0;
    elements.resultCount.textContent = tn("results.count", realCount);
    if (view === "pokedex") { updatePokedexStats(); return; }
    if (elements.ownedCount) elements.ownedCount.textContent = colecaoTem();
    if (elements.totalCount) elements.totalCount.textContent = totalCatalogCount;
    if (elements.completionRate) {
      elements.completionRate.textContent = totalCatalogCount ? `${Math.round((colecaoTem() / totalCatalogCount) * 100)}%` : "0%";
    }
  }

  // Resumo da Pokédex conta ESPÉCIES, não cartas: um Pokémon está "capturado"
  // se foi marcado como "já tenho" OU se há ao menos uma carta dele na coleção
  // (no idioma escolhido). É a progressão que a pessoa vê e coleciona.
  function pokemonCaptured(entry) {
    if (dexOwned.has(String(entry.dexId))) return true;
    return entry.cardIds.some((id) => owned.has(id) && langMatch(shared.cardLanguageFromId(id)));
  }
  // Capturados/total, no geral e por geração — o resumo, os chips e (desde
  // 2026-10-17) os cabeçalhos de região do src/dex.js contam com a mesma régua.
  function dexProgress() {
    const entries = pokedexEntries();
    const progress = { c: 0, t: entries.length, gen: {} };
    entries.forEach((entry) => {
      const g = String(generationFromDexId(entry.dexId));
      const p = progress.gen[g] || (progress.gen[g] = { c: 0, t: 0 });
      p.t += 1;
      if (pokemonCaptured(entry)) { p.c += 1; progress.c += 1; }
    });
    return progress;
  }
  function updatePokedexStats() {
    const entries = pokedexEntries();
    const progress = dexProgress();
    const captured = progress.c;
    const pct = entries.length ? Math.round((captured / entries.length) * 100) : 0;
    // "1.025", não "1025" (o contador da Pokédex ficou grande em 2026-10-17).
    if (elements.ownedCount) elements.ownedCount.textContent = captured.toLocaleString(shared.getLocale());
    if (elements.totalCount) elements.totalCount.textContent = entries.length.toLocaleString(shared.getLocale());
    if (elements.completionRate) elements.completionRate.textContent = `${pct}%`;
    if (elements.dexProgressFill) {
      elements.dexProgressFill.style.width = `${pct}%`;
      const bar = elements.dexProgressFill.parentElement;
      if (bar) bar.setAttribute("aria-valuenow", String(pct));
    }
    refreshGenerationCounts(progress);
    // Hub, medalhas e perfil público leem daqui (ver readDexProgress).
    if (entries.length) shared.writeDexProgress(progress);
  }

  function getViewItems(visibleCards) {
    const visibleIds = new Set(visibleCards.map((card) => card.id));

    if (view === "sets") {
      // Escopo da linha: página de linha mostra SÓ os sets dela; o jogo
      // principal exclui as linhas (cada uma tem página própria via hub).
      // Com manifest, os tiles saem dele (sem baixar carta) — ver manifestSetItems.
      const setItems = manifestMode()
        ? manifestSetItems()
        : indexedGroupsToItems(indexes.sets, visibleIds, toSetItem, null, splitGroupsBySetId).filter((set) => lineScope.includes(set.setId));
      const ordem = ordemDosSets();
      // Página de uma série (?serie=id): só os sets dela, sem cabeçalhos — e
      // sem os decks/caixas, que a lista mostra na seção deles (o "X sets →"
      // do cabeçalho da série não os conta).
      if (serieParam) return ordenaSets(setItems.filter((set) => set.serieId === serieParam && set.kind !== "deck").sort(sortByReleaseDesc), ordem);
      // PADRÃO da página de Sets (2026-10-09), o mesmo em todo jogo e linha —
      // até aqui só o Pokémon e o Magic tinham: os produtos de um lançamento
      // (pré-release, promos, Commander, Trainer Gallery…) moram DENTRO do
      // cartão do set (aninhaPorNome); as seções são as do jogo
      // (agrupaSetsDoJogo); e a lista inteira — sem busca — ganha no topo o
      // lançamento em destaque (vitrineDoTopo), que mora FORA da grade, acima
      // da linha do contador (pintaTopo). O Ordenar troca as seções por uma
      // lista só (ordenaSets). Regra escrita em docs/CATALOGO.md, 3.4.
      const grupos = agrupaSetsDoJogo(aninhaPorNome(setItems));
      const buscando = !!normalize(elements.search.value);
      pintaTopo(buscando ? [] : vitrineDoTopo(grupos));
      const lista = ordenaSets(grupos, ordem);
      if (buscando) return lista;
      // Lista inteira em mãos: é dela que a linha do tempo do "Sobre" tira os
      // links (a 1ª vez redesenha o bloco com eles).
      if (comSobre) {
        const primeira = !setsPorId;
        setsPorId = new Map(setItems.map((set) => [set.setId, set]));
        if (primeira) sobrePromise.then(desenhaSobre);
      }
      return lista;
    }

    // Sem as cartas em mãos (abertura da página — ver soIndices), as cápsulas
    // saem direto dos ids do índice. Assim que a busca traz o catálogo, o
    // caminho volta a ser o de sempre, com os filtros todos valendo.
    // A ordem e o recorte final (sem o "Artista desconhecido") são do
    // src/entidades.js — ver o `ent` no topo.
    if (view === "artists") {
      const lista = cards.length
        ? indexedGroupsToItems(indexes.artists, visibleIds, toGroupItem)
        : groupItemsFromIds(indexes.artists);
      return ent ? ent.itens(lista) : lista;
    }

    if (view === "trainers") {
      const lista = cards.length
        ? indexedGroupsToItems(indexes.trainers, visibleIds, toGroupItem)
        : groupItemsFromIds(indexes.trainers);
      return ent ? ent.itens(lista) : lista;
    }

    return pokedexViewItems();
  }

  // Pokédex nacional completa: uma entrada por espécie em ordem de número.
  // TCG_POKEMON_NAMES garante as 1025 espécies e o nome canônico; os cardIds
  // por espécie vêm do índice (sem precisar das cartas em si).
  // Invariante após o init (depende só de indexes.pokedex + TCG_POKEMON_NAMES):
  // memoiza para não reconstruir o Map+sort de ~1000 espécies a cada tecla.
  let pokedexEntriesCache = null;
  function pokedexEntries() {
    if (pokedexEntriesCache) return pokedexEntriesCache;
    const byDex = new Map();

    (indexes.pokedex || []).forEach((group) => {
      const dexId = Math.trunc(Number(group.dexId)) || 0;
      if (!dexId) return;
      const entry = byDex.get(dexId) || { dexId, name: group.name, cardIds: [] };
      entry.cardIds = entry.cardIds.concat(group.cardIds || []);
      byDex.set(dexId, entry);
    });

    Object.entries(window.TCG_POKEMON_NAMES || {}).forEach(([id, name]) => {
      const dexId = Number(id);
      const entry = byDex.get(dexId);
      if (entry) entry.name = name;
      else byDex.set(dexId, { dexId, name, cardIds: [] });
    });

    pokedexEntriesCache = Array.from(byDex.values()).sort((a, b) => a.dexId - b.dexId);
    return pokedexEntriesCache;
  }

  // Espécie aparece se os filtros (geração/tipo) batem e, havendo busca, se o
  // nome ou o número da Pokédex bate. Tudo derivado do dexId + índice — não
  // depende de ter as cartas carregadas.
  function pokedexViewItems() {
    const query = normalize(elements.search.value);
    const typeValue = elements.typeFilter ? elements.typeFilter.value : "";
    // O coração da Pokédex sincroniza entre aparelhos desde sempre — e nada
    // lia o store: os cliques não voltavam em forma de nada. Aqui eles viram
    // filtro. O store é de dexIds (o herói da espécie, não a carta).
    const soFavoritos = elements.favFilter && elements.favFilter.value === "fav";
    const favoritos = soFavoritos ? shared.createFavoritesStore() : null;
    // "Já tenho" / "Ainda faltam": pela captura (marcado OU com carta) — é o
    // mesmo critério do resumo e do contorno dourado do card.
    const dexValue = elements.dexFilter ? elements.dexFilter.value : "";

    return pokedexEntries()
      .filter((entry) => {
        if (favoritos && !favoritos.has(String(entry.dexId))) return false;
        if (dexValue && (dexValue === "have") !== pokemonCaptured(entry)) return false;
        if (selectedGeneration && String(generationFromDexId(entry.dexId)) !== selectedGeneration) return false;
        if (typeValue && !shared.typesForDex(entry.dexId).includes(typeValue)) return false;
        return !query || normalize(`${entry.name} ${entry.dexId}`).includes(query);
      })
      .map(toPokedexItem);
  }

  // ── LISTA de sets a partir do MANIFEST ─────────────────────────────────────
  // Um tile de set mostra logo, símbolo, nome, data, série, quantas cartas o set
  // tem, quantas são suas e quanto ele vale. Nada disso é dado de CARTA: ou é
  // metadado do set (igual em todas) ou é uma soma. Mesmo assim a lista baixava
  // o catálogo inteiro do jogo pra montar os tiles — 647 chunks e 43 MB no
  // Magic, 452 e 29 MB no Pokémon, ANTES do primeiro tile aparecer. Era o motivo
  // de "a tela de sets demora demais".
  //
  // Agora o metadado e a soma de preço viajam no próprio manifest (~100 KB, que
  // a página já baixa) — ver setManifestMeta em scripts/lib/sync-common.mjs. O
  // que sobra de específico seu:
  //   · quantas cartas você tem no set — interseção do índice nome→cardIds com
  //     a sua coleção, memoizada;
  //   · o custo pra completar, que precisa saber QUAIS faltam. É o único número
  //     que ainda pede o chunk, e ele é buscado depois do primeiro paint, só
  //     pros sets em que você já tem alguma carta (o tile nem mostra o custo nos
  //     outros) e só pros que estão na tela.
  //
  // Sem manifest (modo local, window.TCG_CARDS de amostra) nada disso vale: o
  // caminho antigo, por cartas, continua inteiro logo abaixo.
  const manifestMode = () => Boolean(view === "sets" && manifest && Array.isArray(manifest.sets) && manifest.sets.length);
  const entryKey = (entry) => `${entry.id}|${entry.language}`;
  // Idioma EXATO do id (zh-cn e zh-tw são entradas distintas do manifest, então
  // aqui não pode normalizar pra "zh" como o cardLanguageFromId faz).
  const langFromId = (id) => (String(id).match(/-(pt|ja|zh-cn|zh-tw)$/) || [null, "en"])[1];

  // cardIds do índice (que agrupa por NOME) distribuídos entre as entradas do
  // manifest com aquele nome. Um nome = uma entrada é o caso de quase todo set:
  // atalho direto. Quando o nome tem várias entradas, decide pelo idioma do id;
  // e só quando duas edições do MESMO idioma dividem o nome (レイジングサーフ =
  // SV3a e SV4a) é que o setId embutido no id entra pra desempatar — jogos cujo
  // id não carrega o setId ("mtg-msc-1") nunca chegam nesse ramo.
  let cardIdsByEntry = new Map();
  function indexCardIdsByEntry() {
    cardIdsByEntry = new Map();
    const byName = new Map();
    manifest.sets.forEach((entry) => {
      if (!byName.has(entry.name)) byName.set(entry.name, []);
      byName.get(entry.name).push(entry);
    });
    const setIds = manifest.sets.map((entry) => entry.id);
    const push = (entry, id) => {
      const key = entryKey(entry);
      if (!cardIdsByEntry.has(key)) cardIdsByEntry.set(key, []);
      cardIdsByEntry.get(key).push(id);
    };
    (indexes && indexes.sets ? indexes.sets : []).forEach((group) => {
      const entries = byName.get(group.name);
      if (!entries || !entries.length) return;
      if (entries.length === 1) { cardIdsByEntry.set(entryKey(entries[0]), group.cardIds || []); return; }
      (group.cardIds || []).forEach((id) => {
        const lang = langFromId(id);
        const sameLang = entries.filter((entry) => entry.language === lang);
        if (!sameLang.length) return;
        if (sameLang.length === 1) { push(sameLang[0], id); return; }
        const setId = shared.setIdForCard(id, setIds);
        push(sameLang.find((entry) => entry.id === setId) || sameLang[0], id);
      });
    });
  }

  // Quantas cartas do set você tem. Memoizado: a busca re-renderiza a cada
  // tecla e isso varre os cardIds de TODOS os sets do jogo.
  const ownedCountMemo = new Map();
  function entryOwnedCount(entry) {
    const key = entryKey(entry);
    if (!ownedCountMemo.has(key)) {
      const ids = cardIdsByEntry.get(key) || [];
      let n = 0;
      // Carta bônus (shared.isBonusCard) não conta pro progresso do set.
      ids.forEach((id) => { if (owned.has(id) && !shared.isBonusCard(id)) n++; });
      ownedCountMemo.set(key, n);
    }
    return ownedCountMemo.get(key);
  }

  // Quantas cartas do set FALTAM nesta língua mas você tem em outra (EN↔PT,
  // JA↔chinês — shared.sameCardKey), com as línguas. Só com o "contar
  // qualquer idioma" (preferência global, a mesma do checkbox da página do
  // set; vem ligada). Soma no progresso do card e vira a parte âmbar da barra.
  const altCountMemo = new Map();
  let sameCardIdx = null;
  function entryAltOwned(entry) {
    if (!shared.getAnyLangProgress()) return { n: 0, langs: [] };
    const key = entryKey(entry);
    if (!altCountMemo.has(key)) altCountMemo.set(key, altOwnedOfIds(cardIdsByEntry.get(key) || []));
    return altCountMemo.get(key);
  }
  function altOwnedOfIds(ids) {
    if (!shared.getAnyLangProgress()) return { n: 0, langs: [] };
    if (!sameCardIdx) sameCardIdx = shared.ownedSameCardIndex(owned);
    const langs = new Set();
    let n = 0;
    ids.forEach((id) => {
      if (owned.has(id) || shared.isBonusCard(id)) return;
      const lingua = shared.otherLanguageOwned(sameCardIdx, owned, id, null);
      if (lingua) { n++; langs.add(lingua); }
    });
    return { n, langs: [...langs] };
  }
  // A coleção mudou: as duas contagens e o índice de línguas refazem.
  function limpaContagens() {
    ownedCountMemo.clear();
    altCountMemo.clear();
    sameCardIdx = null;
  }

  // Soma de preço do manifest (por moeda de ORIGEM) convertida pra moeda atual.
  // Sem câmbio, convertMoney devolve null e a parcela fica de fora — mesmo
  // comportamento do cardValue carta a carta.
  // Em dólar e euro a ordem das fontes é outra (USD > EUR > MYP, ver cardValue):
  // o build grava essa segunda soma em `vx`, só no set em que ela difere. Sem
  // `vx` (manifest de antes dele, ou set igual nas duas réguas) vale vb/vu/ve.
  function entryRefValue(entry) {
    const cur = shared.getCurrency();
    const src = (cur !== "BRL" && entry.vx) || entry;
    let total = 0;
    [["vb", "BRL"], ["vu", "USD"], ["ve", "EUR"]].forEach(([field, from]) => {
      if (!src[field]) return;
      const value = shared.convertMoney(src[field], from, cur);
      if (value != null) total += value;
    });
    return total;
  }

  // Valor EXATO de um set já refinado (chunk baixado): entra no lugar do
  // número do manifest, que não conhece preço manual seu.
  const refinedSets = new Map();

  function toManifestSetItem(entry) {
    const key = entryKey(entry);
    const refined = refinedSets.get(key);
    const serieId = entry.serieId || deriveSerieId(entry.id);
    return {
      type: "set",
      name: entry.name,
      setId: entry.id,
      entryKey: key,
      cards: [],
      // Sem as cartas bônus: o `bonus` vem do build (setManifestMeta); manifest
      // de antes dele cai na contagem pelos ids do índice.
      totalCount: entry.count - (entry.bonus != null ? entry.bonus : (cardIdsByEntry.get(key) || []).filter((id) => shared.isBonusCard(id)).length),
      ownedCount: entryOwnedCount(entry),
      alt: entryAltOwned(entry),
      officialTotal: entry.total || entry.count,
      value: refined ? refined.value : entryRefValue(entry),
      logo: entry.logo || "",
      displayName: shared.setDisplayName(entry.id, entry.name, entry.language),
      symbol: entry.symbol || "",
      releaseDate: entry.release || "",
      // Código oficial do set (OP17, GD05, MEW…), na grafia da PSA. Vem pronto
      // do build (scripts/lib/codigo-do-set.mjs); vazio no set que não tem
      // código de verdade (promo, vintage).
      code: entry.code || "",
      // Tendência agregada do set (scripts/build-set-trends.mjs). Ausente
      // quando o set tem poucas cartas com cotação ou a variação é ruído.
      dv7: entry.dv7, dv30: entry.dv30, dvn: entry.dvn,
      serieId,
      serieName: shared.setSerieDisplayName(entry.serieName, entry.language) || serieDisplayName(serieId),
      // "deck" = deck/kit/caixa (hoje só os do chinês simplificado): vai pra
      // seção própria no fim da lista, fora das séries (ver groupSetsBySeries).
      kind: entry.kind || "",
      // Set PAI declarado pela fonte (Magic: parent_set_code do Scryfall). O
      // aninhaPorNome põe este set como chip no cartão dele.
      parentId: entry.parent || "",
      languageLabel: shared.cardLangSigla(entry.language),
      // Região de idioma DESTA edição (não a do chip): é ela que vai no link
      // quando o link precisa dizer qual edição abrir — ver setDetailUrl.
      langRegion: shared.cardLanguageRegion(entry.language),
      // Caminho do chunk deste set: usado pra prefetch no toque (ver createSetCard).
      chunkFile: entry.file || ""
    };
  }

  // Busca da tela de Sets filtra SETS (nome, sigla do id e série) — procurar
  // CARTA é papel do Buscar/Explorar. Antes ela varria as cartas do jogo
  // inteiro, o que só era possível porque a página baixava tudo.
  // O CÓDIGO do set (2026-11-12, o pedido veio de gente que sabe o OP17 mas
  // não o nome do set) casa sem pontuação dos dois lados: "op17", "op-17" e
  // "op 17" acham o OP17 (a caixa da Bandai escreve OP-17), "uma w119" acha o
  // UMA/W119.
  const semPontuacao = (s) => s.replace(/[^a-z0-9]/g, "");
  function entryMatchesQuery(entry, query) {
    if (!query) return true;
    if (normalize(`${entry.name} ${shared.setDisplayName(entry.id, entry.name, entry.language)} ${entry.id} ${entry.serieName || ""}`).includes(query)) return true;
    const q = semPontuacao(query);
    return q.length >= 2 && semPontuacao(normalize(entry.code)).includes(q);
  }

  function manifestSetItems() {
    const query = normalize(elements.search.value);
    // O eixo de idioma vale SEMPRE que a página tem os chips de região — mesmo
    // quando eles estão escondidos. Escondidos é o caso de quem tem preferência
    // de idioma de carta: aí quem governa é a preferência (o selectedLangRegion
    // já nasce dela), e não o chip. Testar `.hidden` aqui desligava o filtro
    // justamente nesse caso, e a tela de Sets do Pokémon virava 453 entradas em
    // quatro idiomas — cada set repetido em EN e PT, mais as séries japonesas e
    // chinesas. Enquanto a lista saía das CARTAS isso não aparecia: o catálogo
    // já vinha só no idioma escolhido. Do manifest vêm todos, então o corte tem
    // de ser explícito.
    const porRegiao = isPokemonGame() && elements.setRegionChips;
    // `retired`: chunk CONGELADO de set aposentado (sobra sem par, ver
    // retire-imported-sets) — o id resolve, o set não é listado.
    return manifest.sets
      .filter((entry) => !entry.retired
        && (!porRegiao || shared.cardLanguageRegion(entry.language) === selectedLangRegion)
        && lineScope.includes(entry.id)
        && entryMatchesQuery(entry, query))
      .map(toManifestSetItem)
      .sort(sortByName);
  }

  // Valor exato dos sets VISÍVEIS que têm carta com PREÇO MANUAL seu — o único
  // número que ainda precisa das cartas (o do manifest é o de mercado; o preço
  // manual seu ele não conhece). Roda depois do paint, um chunk por set, e troca
  // só o texto do valor no cartão (pintaValor). Até 2026-10-08 refinava TODO set
  // com carta sua — chunk e preço de cada um, em série — e redesenhava a grade
  // inteira a cada leva, inclusive no celular, onde o valor nem aparece.
  const refining = new Set();
  function idsComPrecoManual() {
    const ids = new Set();
    Object.entries(prices.toObject()).forEach(([id, porVariante]) => {
      if (Object.values(porVariante || {}).some((e) => e && e.prices && Object.values(e.prices).some((v) => v > 0))) ids.add(id);
    });
    return ids;
  }
  // O valor some no modo colecionador e na GRADE do celular (ver .set-value no
  // @media ≤720px do styles.css); a lista mostra.
  function valorAparece() {
    if (document.documentElement.hasAttribute("data-collector-mode")) return false;
    return !(window.matchMedia && window.matchMedia("(max-width: 720px)").matches && !elements.grid.classList.contains("is-list"));
  }
  function pintaValor(key, value) {
    elements.grid.querySelectorAll(".set-card").forEach((node) => {
      if (node.dataset.entryKey !== key) return;
      let span = node.querySelector(".set-value");
      const pe = node.querySelector(".set-footer");
      if (!(value > 0) || !pe) { if (span) span.remove(); return; }
      if (!span) {
        span = document.createElement("span");
        span.className = "set-value";
        pe.insertBefore(span, pe.querySelector(".set-date-list")); // o mesmo lugar do createSetCard
      }
      span.textContent = shared.formatMoney(shared.getCurrency(), value);
    });
  }
  async function refineVisibleSets() {
    if (!manifestMode() || !valorAparece()) return;
    const manuais = idsComPrecoManual();
    if (!manuais.size) return;
    const visiveis = new Set(Array.from(elements.grid.querySelectorAll(".set-card"))
      .map((node) => node.dataset.entryKey).filter(Boolean));
    const pendentes = manifest.sets.filter((entry) => {
      const key = entryKey(entry);
      return visiveis.has(key) && !refinedSets.has(key) && !refining.has(key)
        && (cardIdsByEntry.get(key) || []).some((id) => manuais.has(id));
    });
    pendentes.forEach((entry) => refining.add(entryKey(entry)));
    for (const entry of pendentes) {
      const key = entryKey(entry);
      try {
        const chunk = await shared.fetchSetChunks([entry]);
        const value = shared.sumCardsValue(chunk.filter((card) => !shared.isBonusCard(card)), prices).value;
        refinedSets.set(key, { value });
        pintaValor(key, value);
      } catch (error) {
        refining.delete(key); // rede caiu: tenta de novo no próximo render
      }
    }
  }

  // Cápsulas de artista/treinador a partir SÓ do índice `{ name, cardIds }`.
  // Tudo que createGroupCard desenha (nome, total, quantas você tem, barra de
  // progresso) sai daqui — nenhum campo de carta é lido.
  // O idioma vem do SUFIXO do id (cardLanguageFromId: -pt/-ja/-zh; en não tem),
  // que é a mesma verdade que o card.language traria. O filtro de busca não é
  // aplicado neste caminho de propósito: digitar carrega as cartas e a próxima
  // renderização já usa o caminho completo (ver bindEvents).
  function groupItemsFromIds(indexGroups) {
    const filtraLingua = cardLang !== "all";
    // Chips de região (Treinadores no Pokémon): o mesmo recorte que o
    // matchesLangRegion do filterCards faz, só que a partir do id.
    const porRegiao = isPokemonGame() && elements.setRegionChips && !elements.setRegionChips.hidden;
    const passa = (id) => {
      const lingua = shared.cardLanguageFromId(id);
      if (filtraLingua && lingua !== cardLang) return false;
      if (porRegiao && shared.cardLanguageRegion(lingua) !== selectedLangRegion) return false;
      return true;
    };
    return (indexGroups || [])
      .map((group) => {
        const ids = (filtraLingua || porRegiao)
          ? (group.cardIds || []).filter(passa)
          : (group.cardIds || []);
        return {
          type: "group",
          name: group.name,
          cards: [],
          cardIds: ids, // capa e anos do cartão (src/entidades.js)
          totalCount: ids.length,
          ownedCount: ids.reduce((n, id) => n + (owned.has(id) ? 1 : 0), 0)
        };
      })
      .filter((item) => item.totalCount > 0)
      .sort(sortByName);
  }

  function indexedGroupsToItems(indexGroups, visibleIds, mapper, sortFn, splitFn) {
    const groups = (indexGroups || [])
      .map((group) => ({
        name: group.name,
        cards: group.cardIds.map((id) => cardsById.get(id)).filter((card) => card && visibleIds.has(card.id))
      }))
      .filter((group) => group.cards.length > 0);
    return (splitFn ? splitFn(groups) : groups)
      .map(mapper)
      .sort(sortFn || sortByName);
  }

  // O índice agrupa sets por NOME, e nome não é chave única: レイジングサーフ é
  // SV3a E SV4a, "Pokémon GO" é swsh10.5 e S10b. Fundidos, viravam um tile só
  // com a soma das duas edições (452 cartas) e um valor total somando as duas.
  // O eixo de língua já é resolvido antes, pelo filtro de REGIÃO; aqui sobra
  // separar por setId. Set de nome único devolve um grupo só — nada muda.
  function splitGroupsBySetId(groups) {
    const out = [];
    groups.forEach((group) => {
      const bySetId = new Map();
      group.cards.forEach((card) => {
        const key = card.setId || "";
        if (!bySetId.has(key)) bySetId.set(key, []);
        bySetId.get(key).push(card);
      });
      bySetId.forEach((list) => out.push({ name: group.name, cards: list }));
    });
    return out;
  }

  // Nomes — e IDS — de set que casam com mais de uma edição (setId × região) no
  // catálogo carregado. Só nesses o link precisa carregar ?region=; o resto
  // continua com a URL limpa de sempre. Calculado uma vez, depois da carga.
  let ambiguousSetNames = new Set();
  let ambiguousSetIds = new Set();
  function indexAmbiguousSetNames() {
    const byName = new Map();
    const byId = new Map();
    const add = (mapa, chave, key) => {
      if (!chave) return;
      if (!mapa.has(chave)) mapa.set(chave, new Set());
      mapa.get(chave).add(key);
    };
    const conta = (name, setId, language) => {
      const regiao = shared.cardLanguageRegion(language);
      add(byName, name, `${setId || ""}|${regiao}`);
      add(byId, setId, regiao);
    };
    if (manifestMode()) manifest.sets.forEach((entry) => conta(entry.name, entry.id, entry.language));
    else cards.forEach((card) => conta(card.set, card.setId, card.language));
    const ambiguos = (mapa) => new Set(Array.from(mapa).filter(([, keys]) => keys.size > 1).map(([chave]) => chave));
    ambiguousSetNames = ambiguos(byName);
    ambiguousSetIds = ambiguos(byId);
  }

  // Endereço próprio de cada set (/games/<jogo>/<set>), lido do índice que a
  // borda põe na tela do jogo (functions/games/, .jogo-indice): nome do set ->
  // endereço. É o mapa do build, já na página, sem pedido a mais. Sem índice
  // (a casca crua do /sets, o app, a cópia de reserva offline) fica vazio, e o
  // link segue pelo /detail?type=set&… de sempre.
  let enderecosDoIndice = null;
  function enderecoDoSet(nome) {
    if (window.SLEEVU_APP) return "";
    if (!enderecosDoIndice) {
      enderecosDoIndice = new Map();
      document.querySelectorAll(".jogo-indice a[href]").forEach((a) => enderecosDoIndice.set(a.textContent, a.getAttribute("href")));
    }
    return enderecosDoIndice.get(nome) || "";
  }

  function setDetailUrl(item) {
    // O endereço do set, direto (2026-11-10). O /detail?type=set&… abaixo
    // responde 301 pra ele desde 12/10, mas o link continuava saindo assim: no
    // relatório de Páginas de 10/11 cada tile era uma "página com
    // redirecionamento" a mais, e o robô gastava dois pedidos por set.
    // A página é o NOME do set: quando duas edições dividem o nome ("Pokémon
    // GO" é swsh10.5 e S10b), o endereço junta as duas e quem separa é o
    // setId/região do link antigo, que fica.
    const proprio = !ambiguousSetNames.has(item.name) && enderecoDoSet(item.name);
    if (proprio) return proprio;
    // O setId vai SEMPRE que existe: é o que deixa o detailUrl trocar o nome
    // não-ASCII pelo id na URL. Set de nome único não muda de comportamento
    // (uma edição só, o id não filtra nada); só o ambíguo carrega a região.
    //
    // E o que identifica o set na URL NEM SEMPRE é o nome: o de nome acentuado
    // ou japonês é descartado pelo detailUrl (setLinkDropsName) e sobra o id —
    // que a edição PT divide com a EN e a chinesa com a japonesa. Sem a região
    // aqui, "Coleção Clássica de 30 Anos" virava `?setId=30th-c` puro e o
    // detail abria a edição INGLESA, porque o en vem antes do pt no manifest
    // (20/09/2026). Vale pros 38 sets PT de nome acentuado e pros chineses.
    const peloId = shared.setLinkDropsName(item.name, item.setId);
    const ambiguo = peloId ? ambiguousSetIds.has(item.setId) : ambiguousSetNames.has(item.name);
    if (!ambiguo) return detailUrl("set", item.name, "", "", { setId: item.setId });
    // A região é a DO TILE, não a do chip: nos jogos sem chips (o chip só
    // existe no Pokémon) o selectedLangRegion fica parado em "english" e
    // carimbaria a região errada num set japonês.
    const region = item.langRegion || selectedLangRegion;
    return detailUrl("set", item.name, "", "", { setId: item.setId, region });
  }

  function createViewItem(item) {
    if (item.type === "series-head") {
      return createSeriesHead(item);
    }

    if (item.type === "category-head") {
      return createCategoryHead(item);
    }

    // Espécie e o que o src/dex.js intercala (cabeçalho de região).
    if (dex && (item.type === "pokedex" || item.doDex)) return dex.desenha(item);

    if (item.type === "pokedex") {
      return createPokedexCard(item);
    }

    if (item.type === "set") {
      return createSetCard(item);
    }

    return createGroupCard(item);
  }

  // Cabeçalho de série na grade de Sets (ocupa a linha toda); clicável → abre a
  // página daquela série (sets.html?serie=id).
  function createSeriesHead(item) {
    // O nome (com seta) recolhe/expande a série; o "X sets →" navega pra sub-página.
    const head = document.createElement("div");
    head.className = "set-series-head";
    head.dataset.cat = item.name;
    head.innerHTML = `<button type="button" class="cat-toggle" aria-expanded="${!isCategoryCollapsed(item.name)}"><span class="cat-caret" aria-hidden="true">▾</span><span class="set-series-name">${escapeHtml(item.name)}</span></button><a class="set-series-count" href="${escapeAttribute(telaDoJogo)}?serie=${escapeAttribute(item.serieId)}">${item.count} sets →</a>`;
    return head;
  }

  // Cabeçalho de categoria (Lorcana: Principais/Promos). Igual ao de série, mas
  // sem link/seta — é só um rótulo de seção, não navega pra lugar nenhum.
  function createCategoryHead(item) {
    const head = document.createElement("button");
    head.type = "button";
    head.className = "set-series-head set-category-head";
    head.dataset.cat = item.name;
    head.setAttribute("aria-expanded", String(!isCategoryCollapsed(item.name)));
    head.innerHTML = `<span class="set-series-name"><span class="cat-caret" aria-hidden="true">▾</span>${escapeHtml(item.name)}</span><span class="set-series-count">${item.count} ${item.count === 1 ? "set" : "sets"}</span>`;
    return head;
  }

  function filterCards() {
    const generationValue = selectedGeneration;
    const typeValue = elements.typeFilter ? elements.typeFilter.value : "";
    const setValue = elements.setFilter ? elements.setFilter.value : "";
    const languageValue = elements.languageFilter ? elements.languageFilter.value : "";
    const ownedValue = elements.ownedFilter ? elements.ownedFilter.value : "all";

    return cards.filter((card) => {
      const matchesQuery = shared.matchesCardQuery(card, elements.search.value);
      const matchesGeneration = !generationValue || String(card.generation) === generationValue;
      const matchesType = !typeValue || shared.typesForDex(card.dexId).includes(typeValue);
      const matchesLangRegion = !isPokemonGame() || !elements.setRegionChips || shared.cardLanguageRegion(card.language) === selectedLangRegion;
      const matchesSet = !setValue || card.set === setValue;
      const matchesLanguage = !languageValue || shared.normalizeCardLanguage(card.language) === languageValue;
      const isOwned = owned.has(card.id);
      const matchesOwned = ownedValue === "all" || (ownedValue === "owned" && isOwned) || (ownedValue === "missing" && !isOwned);

      return matchesQuery && matchesGeneration && matchesType && matchesLangRegion && matchesSet && matchesLanguage && matchesOwned;
    });
  }

  function createPokedexCard(item) {
    const article = document.createElement("article");
    // Contorno dourado quando o Pokémon está capturado: marcado como "já tenho"
    // ou com ao menos uma carta dele na coleção (feedback rápido pra quem está
    // completando a Pokédex).
    article.className = `pokedex-card${item.ownedCount > 0 || item.dexMarked ? " owned" : ""}`;
    article.dataset.dexId = String(item.dexId || "");
    article.dataset.ownedCount = String(item.ownedCount || 0);
    const image = item.image
      ? `<img loading="lazy" src="${escapeAttribute(item.image)}" alt="${escapeAttribute(item.name)}">`
      : `<span class="image-placeholder">${escapeHtml(t("card.noImage"))}</span>`;

    // Rodapé só com "1/106 cartas" (2026-09-14): a barra de progresso e a
    // porcentagem saíram — na Pokédex ninguém completa as 106 cartas de um
    // Pokémon, então a barra vivia quase vazia e o "0%" só desanimava. O
    // número tenho/total é o que a pessoa lê de verdade.
    article.innerHTML = `
      <a class="pokedex-link" href="${escapeAttribute(detailUrl("pokemon", item.name))}" rel="nofollow">
        <div class="pokedex-number">#${String(item.dexId || "?").padStart(4, "0")}</div>
        <div class="pokedex-image">${image}</div>
        <div class="pokedex-info">
          <h3 title="${escapeAttribute(item.name)}">${escapeHtml(item.name)}</h3>
          <p>${escapeHtml(t("card.generation", { g: item.generation || "-" }))}</p>
        </div>
        <div class="set-footer">
          <span class="set-count">${escapeHtml(t("count.ofCards", { o: item.ownedCount, t: item.totalCount }))}</span>
        </div>
      </a>
      <button type="button" class="dex-have-button" data-dex-toggle aria-pressed="${item.dexMarked ? "true" : "false"}" aria-label="${escapeAttribute(t("dex.haveAria", { name: item.name }))}">${escapeHtml(dexHaveLabel(item.dexMarked))}</button>
    `;

    return article;
  }

  function dexHaveLabel(marked) {
    return marked ? t("dex.haveActive") : t("dex.have");
  }

  // Cápsula compacta e clicável (estilo Pokédex): abre a página do grupo com
  // as cartas filtradas — sem listar todas as cartas aqui dentro.
  function createGroupCard(item) {
    if (ent) return ent.desenha(item);
    const link = document.createElement("a");
    // 100%: o mesmo dourado da Pokédex, agora pro grupo COMPLETO — por
    // contagem exata, não pelo % arredondado (149/150 mostra 99→100%).
    link.className = `group-card${item.totalCount > 0 && item.ownedCount >= item.totalCount ? " complete" : ""}`;
    const type = view === "artists" ? "artist" : view === "trainers" ? "trainer" : view;
    link.href = detailUrl(type, item.name);
    // Artista, treinador e Pokémon não têm endereço próprio: a tela é a casca
    // /detail?…, noindex. rel="nofollow" (2026-11-10) tira o link do caminho
    // do buscador, que rastreava milhares delas só pra ler o noindex (5.707
    // no relatório de Páginas de 10/11), com 270 mil cartas na fila. Não é o
    // robots.txt de propósito: o Twitterbot o respeita, e a tela do Pikachu
    // compartilhada no X perderia a prévia (functions/detail.js).
    if (type === "artist" || type === "trainer" || type === "pokemon") link.rel = "nofollow";
    const progress = item.totalCount ? Math.round((item.ownedCount / item.totalCount) * 100) : 0;

    // Sem imagem de carta na cápsula (deixaria a lista pesada): só a inicial.
    // As cartas aparecem ao abrir a página do grupo.
    link.innerHTML = `
      <div class="group-card-body">
        <div class="group-card-head">
          <span class="group-card-initial">${escapeHtml(item.name.charAt(0).toUpperCase())}</span>
          <h3>${escapeHtml(item.name)}</h3>
        </div>
        <p>${escapeHtml(`${tn("count.cards", item.totalCount)} · ${tn("count.marked", item.ownedCount)}`)}</p>
        <div class="progress-bar" role="progressbar" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100" aria-label="${escapeAttribute(t("progress.aria", { name: item.name }))}">
          <span style="width: ${progress}%"></span>
        </div>
        <div class="set-footer">
          <strong>${progress}%</strong>
          <span>${item.ownedCount}/${item.totalCount}</span>
        </div>
      </div>
    `;

    return link;
  }

  function createSetCard(item) {
    const article = document.createElement("article");
    // 100%: contorno + barra dourados (o realce que a Pokédex já tinha).
    // Cartas que faltam nesta língua mas você tem em outra (item.alt, ver
    // entryAltOwned) SOMAM no progresso — é o set de quem mistura EN e PT — e
    // aparecem como a parte hachurada âmbar da barra, com o "+N EN" do lado.
    const altN = item.alt ? item.alt.n : 0;
    const tenho = item.ownedCount + altN;
    article.className = `set-card${item.totalCount > 0 && tenho >= item.totalCount ? " complete" : ""}`;
    article.dataset.href = setDetailUrl(item);
    if (item.entryKey) article.dataset.entryKey = item.entryKey;
    if (item.chunkFile) article.dataset.chunk = item.chunkFile;
    const progress = item.totalCount ? Math.round((tenho / item.totalCount) * 100) : 0;
    const progressAqui = item.totalCount ? Math.round((item.ownedCount / item.totalCount) * 100) : 0;
    const siglasAlt = altN ? item.alt.langs.map((code) => shared.cardLangSigla(code)).join("/") : "";
    const altHtml = altN
      ? `<span class="set-alt-lang" title="${escapeAttribute(t("set.altLangHint", { n: altN, lang: item.alt.langs.map((code) => shared.cardLanguageLabel(code)).join(" / ") }))}">+${altN} ${escapeHtml(siglasAlt)}</span>`
      : "";
    // Set sem logo próprio: usa o logo do JOGO no lugar do texto (e, quando o
    // set tem logo, o do jogo vira o último fallback se ele quebrar). Jogo sem
    // arquivo de logo (entrada vazia ou ausente no GAME_LOGO) cai no
    // placeholder de texto, como antes.
    // Sem logo próprio -> NOME DO SET como título preto sobre o chip claro.
    // Antes caía no logo do JOGO, e aí todo set de Gundam/YGO/Digimon ficava
    // com a mesma figura: a tela virava uma parede de tiles idênticos, sem nada
    // que diferenciasse um set do outro. O nome identifica de verdade.
    // (O logo do jogo continua como fallback de ERRO do <img>: se o arquivo do
    // logo existir mas quebrar no carregamento, é melhor que um ícone quebrado.)
    const gameLogo = gameLogoUrl((window.SLEEVU && window.SLEEVU.game) || "pokemon");
    const logo = item.logo
      ? localizedImg(item.logo, { alt: item.displayName, className: "set-logo", loading: "lazy", fallback: gameLogo })
      : `<span class="set-logo-placeholder">${escapeHtml(item.displayName)}</span>`;
    const symbol = item.symbol
      ? localizedImg(item.symbol, { className: "set-symbol", loading: "lazy" })
      : "";
    const releaseBadge = item.releaseDate
      ? `<span class="set-release" title="${escapeAttribute(formatReleaseDate(item.releaseDate, "long"))}">${escapeHtml(formatReleaseDate(item.releaseDate))}</span>`
      : "";
    // Código do set (OP17, GD05, MEW…) na mesma linha do selo da data, num
    // tom diferente (pedido de 2026-11-12): é o que vem no booster, e muita
    // gente conhece o set pelo código e não pelo nome. Código no canto
    // esquerdo, data no direito (o .sx-badges separa; ver styles.css).
    const codeBadge = item.code ? codigoDoSetHtml(item.code) : "";
    const badges = codeBadge || releaseBadge ? `<span class="sx-badges">${codeBadge}${releaseBadge}</span>` : "";

    // Tendência do set: prefere a semana (é a leitura que interessa a quem
    // acompanha) e cai pro mês quando o histórico ainda não tem 7 dias. Some
    // quando não há chip — set pequeno ou variação abaixo do ruído.
    const dv = item.dv7 != null ? item.dv7 : item.dv30;
    const dvDias = item.dv7 != null ? 7 : 30;
    const trendChip = dv != null
      ? `<span class="set-trend ${dv >= 0 ? "is-up" : "is-down"}" title="${escapeAttribute(t("trend.title", { d: dvDias, n: item.dvn || 0 }))}">${escapeHtml(`${dv >= 0 ? "▲" : "▼"} ${Math.abs(dv).toLocaleString(shared.getLocale(), { maximumFractionDigits: 1 })}%`)}</span>`
      : "";

    // Layout COMPACTO (estilo Collectr): logo, nome, uma linha de progresso
    // (possuídas/total + %) e o valor só quando houver. O "%" fica num <span>
    // próprio porque no CELULAR ele some junto com a barra, a tendência e o
    // valor (pedido de 2026-09-14: só a contagem, centralizada — ver
    // .set-card no @media ≤700px do styles.css). O card inteiro navega
    // (handler na grade); a arte segue como <a> pra middle-click/acessibilidade.
    // O custo pra completar ("Faltam N · completar V") NÃO aparece no tile —
    // aqui a barra de progresso já conta a história; o detalhe fica na página
    // do set (detail.js), pra quem clicar.
    const valueHtml = item.value > 0
      ? `<span class="set-value">${escapeHtml(shared.formatMoney(shared.getCurrency(), item.value))}</span>`
      : "";
    // Vitrine (2026-10-08): quem não tem carta NENHUMA no jogo via "0/158 ·
    // 0%" em todo cartão — ruído, não progresso. Aí vale o tamanho do set.
    const semColecao = !colecaoTem();
    // Produtos do mesmo lançamento (Commander, Promos, Trainer Gallery…), que
    // agora moram dentro do cartão do set: um chip por produto. À vista vão 4
    // no desktop e 2 no celular (CSS); o "+N" abre o resto — o N de cada
    // largura vem pronto em dois <span>, e o CSS mostra o certo.
    // Um chip por NOME: o catálogo tinha Trainer Gallery em dobro (swsh10tg e
    // swsh10.5tg, mesmo nome, data e 30 cartas; idem 9, 11 e 12 — visto em
    // 08/10/2026), e "Trainer Gallery | Trainer Gallery" no cartão só confundia.
    // Os .5tg foram aposentados em 2026-11-11 (data/card-id-merges.json); a
    // guarda fica pra próxima duplicata de nome.
    const vistos = new Set();
    const filhos = (item.filhos || []).filter((f) => !vistos.has(f.displayName) && vistos.add(f.displayName));
    const maisKids =filhos.length > 2
      ? `<button type="button" class="sx-kid sx-kid-more${filhos.length <= 4 ? " sx-so-cel" : ""}" data-kids-more aria-label="${escapeAttribute(t("sets.sx.moreProducts"))}"><span class="sx-n-cel">+${filhos.length - 2}</span><span class="sx-n-desk">+${filhos.length - 4}</span></button>`
      : "";
    const kidsHtml = filhos.length
      ? `<div class="sx-kids">${filhos.map((f) => `<a class="sx-kid" href="${escapeAttribute(setDetailUrl(f))}" title="${escapeAttribute(`${f.displayName} · ${tn("count.cards", f.totalCount)}`)}">${escapeHtml(f.rotulo || f.displayName)}</a>`).join("")}${maisKids}</div>`
      : "";
    // Nos vintages japoneses o título em inglês SUBSTITUI o japonês na lista
    // (antes vinha numa linha extra acima da arte, e o japonês continuava sendo
    // o título — duas linhas dizendo a mesma coisa, uma delas ilegível pra
    // maioria). O nome original aparece ao abrir o set.
    article.innerHTML = `
      <a class="set-art-link" href="${escapeAttribute(setDetailUrl(item))}" aria-label="${escapeAttribute(item.displayName)}">
        <div class="set-art">
          ${badges}
          ${logo}
          ${symbol}
        </div>
      </a>
      <div class="set-body">
        <div class="set-title-row">
          <h3>${escapeHtml(item.displayName)}</h3>
          ${item.languageLabel ? `<span class="tag">${escapeHtml(item.languageLabel)}</span>` : ""}
        </div>
        ${semColecao ? "" : `<div class="progress-bar${altN ? " has-alt" : ""}" role="progressbar" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100" aria-label="${escapeAttribute(t("progress.aria", { name: item.name }))}">
          <span style="width: ${progressAqui}%"></span>${altN ? `<span class="progress-alt" style="width: ${progress - progressAqui}%"></span>` : ""}
        </div>`}
        <div class="set-footer">
          ${semColecao
            ? `<span class="set-count">${escapeHtml(tn("count.cards", item.totalCount))}</span>`
            : `<span class="set-count">${tenho}/${item.totalCount}<span class="set-pct"> · ${progress}%</span></span>`}
          ${altHtml}
          ${trendChip}
          ${valueHtml}
          ${item.code ? `<span class="sx-code-list">${escapeHtml(item.code)}</span>` : ""}
          ${item.releaseDate ? `<span class="set-date-list" title="${escapeAttribute(formatReleaseDate(item.releaseDate, "long"))}">${escapeHtml(formatReleaseDate(item.releaseDate))}</span>` : ""}
        </div>
        ${kidsHtml}
      </div>
    `;

    return article;
  }

  function buildIndexes(sourceCards) {
    return {
      pokedex: pokedexIndexFromCards(sourceCards),
      trainers: groupToIndex(sourceCards.filter((card) => card.category === "Trainer"), (card) => card.name),
      sets: groupToIndex(sourceCards, (card) => card.set),
      artists: groupToIndex(sourceCards, (card) => card.artist || "Artista desconhecido")
    };
  }

  // Espécies agrupadas por dexId (não por nome): nomes de carta variam
  // ("M Absol", "Pikachu VMAX"), o número nacional não.
  function pokedexIndexFromCards(sourceCards) {
    const byDex = new Map();
    sourceCards.forEach((card) => {
      const dexId = Math.trunc(Number(card.dexId));
      if (!dexId) return;
      const entry = byDex.get(dexId) || { dexId, name: card.pokemonName || speciesName(card.name), cardIds: [] };
      entry.cardIds.push(card.id);
      byDex.set(dexId, entry);
    });
    return Array.from(byDex.values()).sort((a, b) => a.dexId - b.dexId);
  }

  function groupToIndex(sourceCards, getKey) {
    const groups = new Map();
    sourceCards.forEach((card) => {
      const key = getKey(card) || "Sem grupo";
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key).push(card.id);
    });
    return Array.from(groups, ([name, cardIds]) => ({ name, cardIds: cardIds.sort() }))
      .sort(sortByName);
  }

  function toGroupItem(group) {
    const sortedCards = group.cards.slice().sort((a, b) => a.name.localeCompare(b.name));
    return {
      type: "group",
      name: group.name,
      cards: sortedCards,
      cardIds: sortedCards.map((card) => card.id),
      totalCount: sortedCards.length,
      ownedCount: sortedCards.filter((card) => owned.has(card.id)).length
    };
  }

  function memoSetValue(name, sortedCards) {
    if (!setValueMemo.has(name)) setValueMemo.set(name, shared.sumCardsValue(sortedCards, prices).value);
    return setValueMemo.get(name);
  }

  function toSetItem(group) {
    const sortedCards = group.cards.slice().sort(shared.compareCardOrder);
    const sample = sortedCards[0] || {};
    const serieId = sample.setSerieId || deriveSerieId(sample.setId);
    // Chave do memo = EDIÇÃO (setId + região), não o nome: com sets homônimos o
    // nome fazia o segundo devolver o valor já calculado do primeiro.
    const memoKey = `${sample.setId || group.name}|${selectedLangRegion}`;
    // Progresso e valor do "set completo" sem as cartas bônus.
    const contaveis = sortedCards.filter((card) => !shared.isBonusCard(card));
    return {
      type: "set",
      name: group.name,
      setId: sample.setId || "",
      cards: sortedCards,
      totalCount: contaveis.length,
      ownedCount: contaveis.filter((card) => owned.has(card.id)).length,
      alt: altOwnedOfIds(contaveis.map((card) => card.id)),
      officialTotal: sample.setTotal || contaveis.length,
      value: memoSetValue(memoKey, contaveis),
      logo: sample.setLogo || "",
      // Nome de EXIBIÇÃO: tradução em inglês nos vintages japoneses, original no
      // resto. `name` (acima) continua sendo o original — é a chave de link,
      // busca e agrupamento; só o que aparece na tela muda.
      displayName: shared.setDisplayName(sample.setId, group.name, sample.language),
      symbol: sample.setSymbol || "",
      releaseDate: sample.setReleaseDate || "",
      serieId,
      serieName: shared.setSerieDisplayName(sample.setSerieName, sample.language) || serieDisplayName(serieId),
      kind: sample.setKind || "",
      parentId: sample.setParent || "",
      languageLabel: unique(sortedCards.map((card) => shared.cardLangSigla(card.language))).join("/"),
      langRegion: shared.cardLanguageRegion(sample.language)
    };
  }

  // Séries (coleções) da TCGdex. Usado para agrupar a página de Sets e como
  // fallback quando a carta ainda não traz a série (catálogo antigo/amostra):
  // deriva pelo prefixo do setId.
  const SERIES_DEFS = [
    ["base", "Base"], ["gym", "Gym"], ["neo", "Neo"], ["lc", "Legendary Collection"],
    ["ecard", "E-Card"], ["ex", "EX"], ["pop", "POP"], ["tk", "Trainer Kits"],
    ["dp", "Diamond & Pearl"], ["pl", "Platinum"], ["hgss", "HeartGold & SoulSilver"],
    ["col", "Call of Legends"], ["bw", "Black & White"], ["xy", "XY"], ["sm", "Sun & Moon"],
    ["swsh", "Sword & Shield"], ["sv", "Scarlet & Violet"], ["me", "Mega Evolution"],
    ["mc", "McDonald's Collection"], ["tcgp", "Pokémon TCG Pocket"]
  ];
  const SERIES_BY_PREFIX = SERIES_DEFS.slice().sort((a, b) => b[0].length - a[0].length);

  function deriveSerieId(setId) {
    // As séries são as do POKÉMON. Nos outros jogos o prefixo casava por acaso
    // e inventava série (medido em 08/10/2026): 19 "Duelist Pack" do Yu-Gi-Oh
    // viravam "Diamond & Pearl", "neo" do Magic virava "Neo", 13 sets do
    // Digimon viravam "EX".
    if (!isPokemonGame()) return "misc";
    const id = String(setId || "").toLowerCase();
    const hit = SERIES_BY_PREFIX.find(([prefix]) => id.startsWith(prefix));
    return hit ? hit[0] : "misc";
  }

  function serieDisplayName(id) {
    const hit = SERIES_DEFS.find(([prefix]) => prefix === id);
    return hit ? hit[1] : (id === "misc" ? "Outros" : String(id).toUpperCase());
  }

  // Agrupa os sets por série, em itens achatados [cabeçalho, ...sets, ...] para
  // o pager. Séries em ordem do set mais recente; sets por lançamento desc.
  // Decks, kits e caixas (`kind: "deck"`) saem das séries e vão pra uma seção
  // única no FIM: no chinês simplificado são 55 deles contra 27 expansões, e
  // as expansões sumiam no meio (pedido do Fernando, 28/09/2026).
  function groupSetsBySeries(setItems) {
    const decks = setItems.filter((set) => set.kind === "deck").sort(sortByReleaseDesc);
    const bySerie = new Map();
    // Trainer Gallery, Galarian Gallery, Shiny Vault e Energy já chegam DENTRO
    // do set de que fazem parte (chips no cartão) — ver aninhaPorNome.
    setItems.filter((set) => set.kind !== "deck").forEach((set) => {
      const key = set.serieId || "misc";
      if (!bySerie.has(key)) bySerie.set(key, { serieId: key, serieName: set.serieName, sets: [] });
      bySerie.get(key).sets.push(set);
    });
    const groups = Array.from(bySerie.values()).map((group) => {
      group.sets.sort(sortByReleaseDesc);
      group.newest = group.sets[0] ? group.sets[0].releaseDate || "" : "";
      return group;
    }).sort((a, b) => (b.newest || "").localeCompare(a.newest || ""));

    const items = [];
    groups.forEach((group) => {
      items.push({ type: "series-head", name: group.serieName || serieDisplayName(group.serieId), serieId: group.serieId, count: group.sets.length });
      group.sets.forEach((set) => items.push(set));
    });
    if (decks.length) {
      items.push(cabecalhoDeSecao("sets.category.decksBoxes", decks.length));
      decks.forEach((set) => items.push(set));
    }
    return items;
  }

  // As seções de cada jogo (2026-10-09: um lugar só, antes eram 15 `return`
  // no getViewItems). Recebe as RAÍZES do aninhaPorNome. Jogo sem agrupamento
  // próprio vai por ano (Yu-Gi-Oh!, FAB, Riftbound…); os modernos da Bandai
  // (e o Godzilla, da Bushiroad, que tem a mesma forma), pelas seções do One
  // Piece (SECOES_BANDAI).
  function agrupaSetsDoJogo(raizes) {
    // Linha vintage (?line=): do mais antigo pro mais novo, como checklist. O
    // Data Carddass do Naruto junta os quatro títulos do arcade, um por seção.
    if (lineScope.line === "nrt-dc") return groupNarutoDataCarddass(raizes);
    if (lineDef) return raizes.sort(sortByReleaseAsc);
    if (isPokemonGame()) return groupSetsBySeries(raizes);
    if (SECOES_BANDAI[jogoAtual]) return groupBandaiSets(raizes, SECOES_BANDAI[jogoAtual]);
    const porJogo = {
      magic: groupMagicSets,
      // Lorcana não tem séries: Principais + Promos.
      lorcana: groupLorcanaSets,
      naruto: groupNarutoSets,
      hxh: groupHxhSets,
      dbc: groupDbcSets,
      dbsb: groupSerieCarddassDb,
      dbva: groupSerieCarddassDb,
      dbbw: groupSerieCarddassDb,
      swu: groupSwuSets,
      cyberpunk: groupCyberpunkSets,
      sorcery: groupSorcerySets,
      wow: groupWowSets,
      lotr: groupLotrSets,
      dbz: groupDbzSets,
      weiss: groupWeissSets,
      mbc: groupMbcSets,
      cdm: groupCdmSets,
      gcd: groupGundamCarddassSets,
      gw: groupGwSets,
      seiya: groupSeiyaSets,
      seiyatc: (raizes) => groupSetsByYear(raizes, true),
      seiyacr: (raizes) => groupSetsByYear(raizes, true),
      fma: groupFmaSets,
      // Pokémon Carddass: por ano, do mais antigo pro mais novo (1996: Partes
      // 1 e 2; 1997: Partes 3 e 4), como checklist.
      pcd: (raizes) => groupSetsByYear(raizes, true),
      // Pokémon Carddass Anime Collection: idem (1998: Partes 1–4; 1999: 5–8).
      pcda: (raizes) => groupSetsByYear(raizes, true),
      narutotc: groupNarutoTradingSets,
      harrypotter: groupHarryPotterSets
    };
    return (porJogo[jogoAtual] || groupSetsByYear)(raizes);
  }

  // Cabeçalho de seção da página de Sets. Promo, deck, raid e coleção avulsa
  // ficam FORA do destaque do topo (vitrineDoTopo): o lançamento em destaque
  // é sempre um set principal — sem isto, o starter deck ou a caixa de promo
  // mais nova do One Piece/Cyberpunk/WoW roubava o lugar do booster.
  const SECOES_FORA_DO_DESTAQUE = ["sets.category.promos", "sets.category.events", "sets.category.decks", "sets.category.decksBoxes", "sets.category.wowRaids", "sets.category.mtgSpecial"];
  function cabecalhoDeSecao(key, count) {
    return { type: "category-head", name: t(key), count, foraDoDestaque: SECOES_FORA_DO_DESTAQUE.includes(key) };
  }

  // ── Topo da Vitrine (2026-10-08) ─────────────────────────────────────────
  // O padrão que a pesquisa de concorrentes achou (TCGplayer, Pokellector,
  // pkmn.gg, TCG Collector): o set mais novo em destaque e o que vem por aí.
  // Destaque = o set principal mais novo já lançado (sem promo, deck, energia
  // ou coleção do McDonald's; fora das seções de promo/deck/raid/eventos — ver
  // cabecalhoDeSecao). Ao lado, até dois "Em breve" (lançamento no futuro) e,
  // se faltar, os outros lançamentos recentes.
  // O "Continue completando" (os sets começados, do mais perto do fim pro mais
  // longe) saiu em 2026-11-14, a pedido: era informação a mais no topo. Quem
  // quer os sets que mais tem pede no Ordenar ("Progresso: mais completos
  // primeiro", ordenaSets).
  // Jogo que parou (vintage, ou sem set novo há mais de um ano): o destaque
  // é o "Último set", e os do lado são "Anteriores" — "Lançamento" e
  // "Também recentes" num set de 2002 seriam mentira.
  // Nome que não é lançamento: promo, energia, kit — e, desde que o destaque
  // vale em todo jogo (2026-10-09), os produtos de evento que ficam sem o set
  // pai no catálogo (o Digimon destacava "Revision Pack Cards" e punha um
  // "Release Event Cards" ao lado; o Yu-Gi-Oh!, "World Championship JPP Cards")
  // e o deck inicial e a caixa dos jogos sem seção de decks ("Worlds Champion
  // Bundles" do Riftbound; o Union Arena, o Digimon e o "Deck Build Box" do
  // Gundam também, até ganharem as seções da Bandai em 11/11/2026).
  const NAO_DESTAQUE = /promo|mcdonald|energy|trainer kit|black star|pre-?release|event cards|tournament|championship|revision pack|starter deck|deck build box|bundle/i;
  // Set mostrado FORA da seção dele (o destaque do topo, a lista do Ordenar):
  // o que perdeu o título da série dentro dela (groupNarutoDataCarddass,
  // groupDbcSets, groupMbcSets) volta com o nome cheio, senão o "Último set"
  // seria só "Ch. 7".
  function foraDaSecao(set) {
    return set.nomeForaDaSecao ? Object.assign({}, set, { displayName: set.nomeForaDaSecao }) : set;
  }
  function vitrineDoTopo(grupos) {
    const hoje = new Date().toISOString().slice(0, 10);
    const sets = [];
    let foraDoDestaque = false;
    grupos.forEach((item) => {
      if (item.type === "category-head" || item.type === "series-head") foraDoDestaque = !!item.foraDoDestaque;
      else if (item.type === "set" && !foraDoDestaque && item.kind !== "deck" && !NAO_DESTAQUE.test(item.name) && item.releaseDate) sets.push(foraDaSecao(item));
    });
    const lancados = sets.filter((set) => set.releaseDate <= hoje).sort(sortByReleaseDesc);
    const futuros = sets.filter((set) => set.releaseDate > hoje).sort(sortByReleaseAsc);
    const items = [];
    // Jogo com "Sobre" (vintage): o topo é a história do jogo, não o último
    // set — num jogo que acabou em 1997, o "Último set" só repetia o fim da
    // lista logo abaixo.
    if (lancados.length && !comSobre) {
      const lado = futuros.slice(0, 2);
      const emBreve = lado.length > 0;
      lancados.slice(1).forEach((set) => { if (lado.length < 2) lado.push(set); });
      const parado = !emBreve && Date.parse(hoje) - Date.parse(lancados[0].releaseDate) > 365 * 86400000;
      items.push({ type: "sx-hero", set: lancados[0], lado, emBreve, parado, hoje });
    }
    return items;
  }

  // O destaque na caixa #setsTopo, ACIMA da linha do contador, do Ordenar e da
  // Visualização (2026-11-14) — o mesmo lugar do "Sobre" nos vintage, que a
  // borda põe antes do .results-header. Até aqui ele era o 1º item da grade, e
  // a linha de filtros ficava em cima do destaque nos modernos e embaixo do
  // "Sobre" nos vintage. O HTML igual não é trocado: o render roda várias
  // vezes na abertura, e trocar o <img> do logo fazia ele piscar.
  function pintaTopo(itens) {
    const caixa = elements.setsTopo;
    if (!caixa) return;
    const heroi = itens.find((item) => item.type === "sx-hero");
    if (!heroi) { caixa.replaceChildren(); return; }
    const novo = createHero(heroi);
    if (caixa.firstElementChild && caixa.firstElementChild.outerHTML === novo.outerHTML) return;
    caixa.replaceChildren(novo);
  }

  // ── Ordenar dos Sets (2026-11-14) ───────────────────────────────────────
  // "Padrão" é a lista de sempre, nas seções do jogo (agrupaSetsDoJogo). As
  // outras ordens tiram as seções e põem os sets numa lista só, sem
  // cabeçalho: "mais completos primeiro" dividido em séries não juntaria os
  // sets que a pessoa mais tem. O cartão é o mesmo (os produtos do lançamento
  // seguem dentro dele) e o set que a seção encurtou volta com o nome cheio.
  // Progresso = o do cartão (as cartas em outra língua somam, item.alt);
  // empate vai pelo lançamento, e sets sem carta sua ficam no fim.
  function ordenaSets(lista, ordem) {
    if (ordem === "padrao") return lista;
    const pct = (s) => (s.totalCount > 0 ? (s.ownedCount + (s.alt ? s.alt.n : 0)) / s.totalCount : 0);
    const nome = (a, b) => String(a.displayName || a.name).localeCompare(String(b.displayName || b.name), shared.getLocale(), { numeric: true, sensitivity: "base" });
    const comparador = {
      progresso: (a, b) => pct(b) - pct(a) || b.ownedCount - a.ownedCount || sortByReleaseDesc(a, b),
      recentes: sortByReleaseDesc,
      antigos: sortByReleaseAsc,
      nome: (a, b) => nome(a, b) || sortByReleaseDesc(a, b),
      valor: (a, b) => (b.value || 0) - (a.value || 0) || sortByReleaseDesc(a, b)
    }[ordem];
    if (!comparador) return lista;
    return lista.filter((item) => item.type === "set").map(foraDaSecao).sort(comparador);
  }
  // A ordem escolhida, quando ela vale aqui: "Progresso" sem carta no jogo e
  // "Valor" no modo colecionador (que esconde preço) não teriam o que ordenar
  // — a lista volta ao padrão e a opção some do menu, sem apagar a escolha
  // guardada (vale de novo no jogo em que a pessoa tem carta).
  function ordemDosSets() {
    const semColecao = !colecaoTem();
    const colecionador = document.documentElement.hasAttribute("data-collector-mode");
    const sel = elements.setsSort;
    if (sel) {
      const opcao = (v) => sel.querySelector(`option[value="${v}"]`);
      if (opcao("progresso")) opcao("progresso").hidden = semColecao;
      if (opcao("valor")) opcao("valor").hidden = colecionador;
    }
    const ordem = (ordemSets === "progresso" && semColecao) || (ordemSets === "valor" && colecionador) ? "padrao" : ordemSets;
    if (sel && sel.value !== ordem) sel.value = ordem;
    return ordem;
  }

  // Arte do set no tamanho pedido: logo, ou o nome em título quando o set não
  // tem logo (a regra de todos os jogos).
  function arteDoSet(set, className) {
    return set.logo
      ? localizedImg(set.logo, { alt: set.displayName, className, loading: "lazy", fallback: gameLogoUrl(jogoAtual) })
      : `<span class="sx-nologo">${escapeHtml(set.displayName)}</span>`;
  }
  // Selo do código do set: o mesmo na grade (na linha da data) e no destaque.
  function codigoDoSetHtml(code) {
    return `<span class="sx-code" title="${escapeAttribute(t("set.codeHint", { code }))}">${escapeHtml(code)}</span>`;
  }
  // Barra + "n/total" do set (com as cartas em outra língua somando, como no
  // cartão da grade).
  function progressoDoSet(set) {
    const tenho = set.ownedCount + (set.alt ? set.alt.n : 0);
    const pct = set.totalCount ? Math.min(100, Math.round((tenho / set.totalCount) * 100)) : 0;
    return `<span class="sx-prog"><span class="sx-bar"><span style="width:${pct}%"></span></span><span class="sx-prog-n"><b>${tenho}/${set.totalCount}</b> · ${pct}%</span></span>`;
  }
  function createHero(item) {
    const set = item.set;
    const node = document.createElement("section");
    node.className = "sx-hero";
    const dv = set.dv7 != null ? set.dv7 : set.dv30;
    const meta = [tn("count.cards", set.totalCount)];
    if (set.value > 0) meta.push(`<span class="sx-money">${escapeHtml(shared.formatMoney(shared.getCurrency(), set.value))}</span>`);
    const trend = dv != null
      ? `<span class="sx-trend ${dv >= 0 ? "is-up" : "is-down"}">${dv >= 0 ? "▲" : "▼"} ${escapeHtml(Math.abs(dv).toLocaleString(shared.getLocale(), { maximumFractionDigits: 1 }))}% <small>${escapeHtml(t("sets.sx.inDays", { d: set.dv7 != null ? 7 : 30 }))}</small></span>`
      : "";
    const mini = (s) => `<a class="sx-mini" href="${escapeAttribute(setDetailUrl(s))}">
        <span class="sx-mini-art">${arteDoSet(s, "sx-mini-logo")}</span>
        <span class="sx-mini-info"><strong>${escapeHtml(s.displayName)}</strong><span>${s.code ? `<b class="sx-mini-code">${escapeHtml(s.code)}</b> · ` : ""}${escapeHtml(s.releaseDate > item.hoje ? t("sets.sx.releases", { date: formatReleaseDate(s.releaseDate, "long") }) : formatReleaseDate(s.releaseDate, "long"))}</span></span></a>`;
    node.innerHTML = `
      <a class="sx-hero-main" href="${escapeAttribute(setDetailUrl(set))}">
        <span class="sx-hero-art">${set.code ? `<span class="sx-badges">${codigoDoSetHtml(set.code)}</span>` : ""}${arteDoSet(set, "sx-hero-logo")}</span>
        <span class="sx-hero-info">
          <span class="sx-eyebrow">${escapeHtml(t(item.parado ? "sets.sx.last" : "sets.sx.latest"))} · ${escapeHtml(formatReleaseDate(set.releaseDate, "long"))}</span>
          <strong class="sx-hero-name">${escapeHtml(set.displayName)}</strong>
          <span class="sx-hero-meta">${meta.join(" · ")}${trend ? ` · ${trend}` : ""}</span>
          ${colecaoTem() ? progressoDoSet(set) : ""}
          <span class="sx-hero-cta">${escapeHtml(t("sets.sx.open"))}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg></span>
        </span>
      </a>
      ${item.lado.length ? `<div class="sx-hero-side${item.emBreve ? "" : " sx-so-desk"}">
        <p class="sx-eyebrow">${escapeHtml(t(item.emBreve ? "sets.sx.soon" : item.parado ? "sets.sx.earlier" : "sets.sx.recent"))}</p>
        ${item.lado.map(mini).join("")}
      </div>` : ""}`;
    return node;
  }

  // Lorcana: 2 categorias, com cabeçalho simples (sem página de série). "Promos"
  // = sets de código não-numérico (P1/P2/P3 promo, cp/C2 challenge, D23/DIS
  // coleções de evento); os sets principais têm código numérico (1..12).
  function groupLorcanaSets(setItems) {
    const isPromo = (set) => !/^\d+$/.test(String(set.setId || "").trim());
    const main = setItems.filter((set) => !isPromo(set)).sort(sortByReleaseDesc);
    const promos = setItems.filter(isPromo).sort(sortByReleaseDesc);
    const items = [];
    if (main.length) {
      items.push(cabecalhoDeSecao("sets.category.main", main.length));
      main.forEach((set) => items.push(set));
    }
    if (promos.length) {
      items.push(cabecalhoDeSecao("sets.category.promos", promos.length));
      promos.forEach((set) => items.push(set));
    }
    return items;
  }

  // Star Wars: Unlimited: expansões (Spark of Rebellion, Homeworlds, Twin
  // Suns…) e o resto — Weekly Play, Judge, convenção, campeonato, Gift Box,
  // Gamegenic. A TCGCSV não marca o tipo do grupo e os códigos não seguem
  // padrão (SOR, TS26, P26…), então quem decide é o NOME: todo grupo de promo
  // tem uma destas palavras (conferido nos 33 grupos em 30/09/2026). Sem isto
  // as 19 promos ficavam misturadas às 11 expansões num "Outros" só.
  function groupSwuSets(setItems) {
    const isPromo = (set) => /promo|exclusive|championship|gift box|weekly play/i.test(String(set.name || ""));
    const main = setItems.filter((set) => !isPromo(set)).sort(sortByReleaseDesc);
    const promos = setItems.filter(isPromo).sort(sortByReleaseDesc);
    const items = [];
    if (main.length) {
      items.push(cabecalhoDeSecao("sets.category.main", main.length));
      main.forEach((set) => items.push(set));
    }
    if (promos.length) {
      items.push(cabecalhoDeSecao("sets.category.promos", promos.length));
      promos.forEach((set) => items.push(set));
    }
    return items;
  }

  // Sorcery: Contested Realm: as edições (Alpha, Beta, Arthurian Legends,
  // Gothic e o mini set Dragonlord) e os promos. Pelo NOME: os três grupos de
  // promo da TCGCSV têm "Promo" no nome (Dust Reward, Arthurian Legends Promo,
  // Welcome Kit; conferido nos 8 grupos em 01/10/2026), e assim a próxima
  // edição já cai em "Principais".
  function groupSorcerySets(setItems) {
    const isPromo = (set) => /promo/i.test(String(set.name || ""));
    const grupos = [
      ["sets.category.main", setItems.filter((set) => !isPromo(set))],
      ["sets.category.promos", setItems.filter(isPromo)]
    ];
    const items = [];
    for (const [key, sets] of grupos) {
      if (!sets.length) continue;
      items.push(cabecalhoDeSecao(key, sets.length));
      sets.sort(sortByReleaseDesc).forEach((set) => items.push(set));
    }
    return items;
  }

  // Cyberpunk TCG: coleção (Welcome to Night City, nas edições Beta e Retail),
  // Starter Decks e o resto — box toppers, promos, pré-release e os prêmios
  // de torneio por temporada. Pelo NOME, como no Star Wars: a TCGCSV não marca
  // o tipo do grupo (conferido nos 13 grupos em 30/09/2026), e assim a
  // coleção seguinte já cai em "Principais" sem mexer aqui.
  function groupCyberpunkSets(setItems) {
    const nome = (set) => String(set.name || "");
    const isDeck = (set) => /starter deck/i.test(nome(set));
    const isPromo = (set) => !isDeck(set) && /promo|topper|pre-release|season|kit/i.test(nome(set));
    const grupos = [
      ["sets.category.main", setItems.filter((set) => !isDeck(set) && !isPromo(set))],
      ["sets.category.decks", setItems.filter(isDeck)],
      ["sets.category.promos", setItems.filter(isPromo)]
    ];
    const items = [];
    for (const [key, sets] of grupos) {
      if (!sets.length) continue;
      items.push(cabecalhoDeSecao(key, sets.length));
      sets.sort(sortByReleaseDesc).forEach((set) => items.push(set));
    }
    return items;
  }

  // World of Warcraft TCG: expansões (boosters), raids e dungeons (o deck do
  // raid e o baú de tesouro, setId "-T"), decks e o resto (loot, crafting,
  // promos de evento e de Collector's Edition). Pelo setId, que o sync-wow.mjs
  // FIXA por grupo da TCGCSV; grupo novo sem pin ("G<groupId>") cai no fim.
  // Do mais antigo pro mais novo, como as linhas vintage.
  function groupWowSets(setItems) {
    const idOf = (set) => String(set.setId || "").toUpperCase();
    const MAIN = /^(HOA|TDP|FOO|MOL|SOB|HFI|DOW|BOG|FOH|SCW|WG|ICE|WB|WOE|TOD|TOT|TWK)$/;
    const RAID = /^(ONY|MC|MAG|BT|NAX|ICC|DT)(-T)?$/;
    const DECK = /^(CSD|DKS|DOWS)$/;
    const isMain = (set) => MAIN.test(idOf(set));
    const isRaid = (set) => RAID.test(idOf(set));
    const isDeck = (set) => DECK.test(idOf(set));
    const grupos = [
      ["sets.category.main", setItems.filter(isMain)],
      ["sets.category.wowRaids", setItems.filter(isRaid)],
      ["sets.category.decks", setItems.filter(isDeck)],
      ["sets.category.promos", setItems.filter((set) => !isMain(set) && !isRaid(set) && !isDeck(set))]
    ];
    const items = [];
    for (const [key, sets] of grupos) {
      if (!sets.length) continue;
      items.push(cabecalhoDeSecao(key, sets.length));
      sets.sort(sortByReleaseAsc).forEach((set) => items.push(set));
    }
    return items;
  }

  // Weiß Schwarz: um set por anime, então a divisão é pelo TIPO de produto,
  // que o código impresso diz (o setId que o sync-weiss.mjs fixa): Extra
  // Booster (WE/SE/WXE), Power Up Set (SP/WP), Chronicle Set (SC, ou o "-RE" do
  // Fairy Tail, que reimprime com o código antigo) e os dois grupos que
  // misturam séries (PR e EVENT). O resto são os boosters. Do mais novo pro
  // mais antigo: o jogo está ativo, com set novo todo mês.
  function groupWeissSets(setItems) {
    const idOf = (set) => String(set.setId || "").toUpperCase();
    const isPromo = (set) => /^(PR|EVENT)$/.test(idOf(set));
    const isExtra = (set) => /-(WE|SE|WXE|SP|WP|SC)\d+$|-RE$/.test(idOf(set));
    const grupos = [
      ["sets.category.main", setItems.filter((set) => !isPromo(set) && !isExtra(set))],
      ["sets.category.wsExtra", setItems.filter(isExtra)],
      ["sets.category.promos", setItems.filter(isPromo)]
    ];
    const items = [];
    for (const [key, sets] of grupos) {
      if (!sets.length) continue;
      items.push(cabecalhoDeSecao(key, sets.length));
      sets.sort(sortByReleaseDesc).forEach((set) => items.push(set));
    }
    return items;
  }

  // Bandai moderno (One Piece, Gundam, Dragon Ball Fusion World, Digimon,
  // Union Arena e o NARUTO CARD GAME de 2027, o narutocg): o mesmo formato em
  // todos, o do One Piece — a coleção numerada primeiro, depois os boosters
  // fora da numeração, os decks e por fim promos e eventos (pedido do Fernando,
  // 11/11/2026: até aqui só o One Piece tinha seções, e os outros quatro iam
  // por ano, com starter deck, booster e caixa de promo misturados).
  // A seção sai do CÓDIGO do set (o setId que a TCGCSV dá), não do nome: o
  // Story Booster do Fusion World tem setId "ST01", que no Gundam e no One
  // Piece é starter. O que não casa com nenhuma regra (promo, demo, revision
  // pack, token) vai pra "Promos e eventos", como no One Piece de antes —
  // formato de código inédito cai lá até entrar aqui (CATALOGO 3.2).
  // Cartão SEM chip (pedido de 2026-11-12): o pre-release, o release event e
  // o torneio de aniversário de cada booster eram um chip "Release Event
  // Cards" em quase todo cartão de set principal. Agora são set próprio, na
  // seção "Cartas de evento" (pelo NOME, EVENTO_BANDAI: o setId deles não
  // segue padrão — "OP16 RE", "FB11_PR", "UE24BT_RE", e o do Digimon BT-26 é
  // o mesmo "BT-26" do booster). O que mais estava no cartão (os Alternate
  // Art Reprints do Fusion World) vai pela regra do código, como qualquer set.
  //   main  — a coleção numerada: OP01…, GD01…, FB01…, BT-01…, UE01BT…;
  //           o "OP15-EB04" é o OP-15 (153 das 203 cartas são OP15-), que
  //           antes caía em promos; no Digimon, os Release Special Booster
  //           (BT01-03A/B, BT18-19, BT19-20) são como o inglês lançou os
  //           BT-01 a 03 e 18 a 20 (as cartas são BT1-…, BT18-…);
  //   extra — boosters fora da numeração: Extra/Premium Booster (One Piece),
  //           EB e a Edition Beta (Gundam), Manga e Story Booster (Fusion
  //           World), EX, Resurgence, Advanced e Limited Card Pack (Digimon),
  //           os volumes UEX, o Precious Booster UP e o New Card Selection NC
  //           (Union Arena);
  //   deck  — starter e os outros decks e caixas de montar: ST (no Fusion
  //           World é FS), Learn Together e Set Sail (One Piece, LT/SD), Deck
  //           Build Box (Gundam, SC), Starter Deck 26 do Digimon (BD02),
  //           Advanced Deck do Union Arena (DC).
  const SECOES_BANDAI = {
    onepiece: { main: /^OP\d+(-EB\d+)?$/, extra: /^(EB|PRB)-\d+$/, deck: /^(ST|LT|SD)-?\d+/ },
    gundam: { main: /^GD\d+$/, extra: /^(EB\d+|GD\d+_B)$/, deck: /^(ST|SC)\d+$/ },
    dbfw: { main: /^FB\d+$/, extra: /^(SB|ST)\d+$/, deck: /^FS\d+$/ },
    // Dragon Ball Super Card Game Masters (14/11/2026): o setId é a abreviação
    // do TCGplayer. Principais = os boosters numerados (DBS-B01…B24, BT25 em
    // diante, e a 2nd Edition do B10/B11). Extras = Themed Booster (TB), Draft
    // Box (DB), Battle Evolution (EB), Mythic Booster (MB), Collector's e Theme
    // Selection (CSV, TS) e o Revision Pack (RP). Decks = as Expansion Deck Box
    // e os Anniversary Sets (BE/EB). Pre-Release, Release Event, promos e as
    // Oversized caem no resto.
    dbs: {
      main: /^(DBS-B\d+(-RE)?|BT\d+)$/,
      extra: /^(DBS-TB\d+|DB\d+|EB-\d+|MB-\d+|CSV\d+|TS\d+|RP\d+)$/,
      deck: /^(DBS-(BE|EB)\d+|BE\d+)$/
    },
    digimon: { main: /^BT(-?\d+|\d+-\d+[AB]?)$/, extra: /^(EX|RB|AD|LM)-\d+/, deck: /^(ST|BD)-?\d+/ },
    unionarena: { main: /^UE\d+BT$/, extra: /^(UEX\d+BT|UP\d+BT|UE\d+NC)$/, deck: /^UE\d+(ST|DC)/ },
    // NARUTO CARD GAME de 2027 (até 11/11/2026, a linha nrt-ncg do naruto):
    // hoje só as promos de evento. O sync dá "nrt-ncg-<abreviação>"; booster e
    // starter seguem o padrão da Bandai (BT, ST) até o primeiro set confirmar.
    narutocg: { main: /^NRT-NCG-BT\d+$/, extra: /^NRT-NCG-(EB|EX)\d+$/, deck: /^NRT-NCG-ST\d+$/ },
    // Godzilla Card Game (Bushiroad, 11/11/2026): não é Bandai, mas tem a
    // mesma forma — boosters numerados (EBP), starters (ESD) e promos (EPR).
    // O Sleeve & Card Set (ESC01) vai pras promos: é produto de coleção, e
    // como booster extra roubava o destaque do Booster Set mais novo. Booster
    // extra ainda não existe; o EB é aposta no código do One Piece/Gundam.
    godzilla: { main: /^EBP\d+$/, extra: /^EEB\d+$/, deck: /^E?SDS?\d+$/ },
    // Palworld OFFICIAL CARD GAME (Bushiroad, 11/11/2026): o mesmo formato do
    // Godzilla, setId do código impresso — EBP é o booster numerado (e o
    // EBP01-2E, a 2ª edição do BP01, que normalmente vira chip no cartão
    // dele), ETD o trial deck. O Sleeve and Card Set (ESS) vai pras promos,
    // pelo mesmo motivo do ESC do Godzilla; protótipos (PC) idem. Booster
    // extra ainda não existe.
    palworld: { main: /^EBP\d+(-2E)?$/, extra: /^$/, deck: /^ETD\d+$/ },
    // Final Fantasy TCG (Square Enix, 11/11/2026): também cabe na forma — os
    // Opus numerados (OP1…OP30), o Legacy Collection (RE, reimpressão em
    // booster) como extra, Starter Sets e Boss Decks como decks, e o resto
    // (promos, World Champion Decks, cartas de deck) nas promos.
    fftcg: { main: /^OP\d+$/, extra: /^RE$/, deck: /^(ST\d+|BD[A-Z0-9]+|CS\d+)$/ },
    // Cardfight!! Vanguard (Bushiroad, 13/11/2026): cinco eras, e o prefixo
    // diz qual (nenhum = a série original; G-, V-, D-, DZ-). Principais = os
    // Booster Sets numerados (BT) de todas elas. Extras = Extra Booster (EB),
    // Lyrical (LBT), Title Booster das colaborações (TB, TBP), Special Series
    // (SS), Clan/Character/Technical Booster (CB, CMB, CHB, TCB), Mini
    // Booster (MB), V Clan Collection (VS), History/Revival Collection (PV,
    // RC) e Fighter's Collection (FC). Decks = Trial/Start/Legend Deck (TD,
    // MT, SD, LD, LTD, TTD), Premium Deckset (PS) e Collector's Set (CS).
    vanguard: {
      main: /^((DZ|D|V|G)-)?BT\d+$/,
      extra: /^((DZ|D|V|G)-)?(EB|LBT|TBP?|SS|CB|CMB|CHB|TCB|MB|VS|PV|RC|FC)\d+$/,
      deck: /^((DZ|D|V|G)-)?(TD|MT|SD|LD|LTD|TTD|PS|CS)\d+$/
    },
    // Duel Masters (Takara Tomy, 13/11/2026): o setId é o código do produto.
    // Principais = as expansões numeradas de cada fase (DM-01…39, DMR, DMRP e,
    // desde 2022, DMnn-RPn; o sufixo é a 2ª edição: "DM23-RP2X",
    // "DMR-16KIWAMI"). Extras = DMX/DMEX/DMnn-EX e os 神アート (DMART). Decks =
    // DMC, DMD, DMSD, DMBD, DMSP, DMPCD, os DMnn-SD/BD/SP e os da CoroCoro. O
    // resto (as temporadas de promo, 特別商品限定) cai nas promos.
    duelmasters: {
      main: /^(DM-\d+|DMR-\d+[A-Z]*|DMRP-\d+|DM\d{2}-RP\d+X?)(-|$)/,
      extra: /^((DMX|DMEX|DMART|DMARTKIWAMI)-\d+|DM\d{2}-EX\d+)(-|$)/,
      deck: /^((DMC|DMD|DMSD|DMBD|DMSP|DMPCD)-\d+|DM\d{2}-(SD|BD|SP)\d+|(SPDECK|GUM|COROCOROY)\d+)(-|$)/
    },
    // Grand Archive TCG (Weebs of the Shore, 13/11/2026): cabe na mesma forma.
    // O setId é a abreviação do TCGplayer (sync-grandarchive.mjs):
    //   main  — o set de booster: três letras, com "1E" ou "-1ST" quando o
    //           TCGplayer marca a 1ª edição (DOA-1ST, FTC, ALC, AMB1E, PRD…).
    //           Seis siglas de três letras NÃO são booster e ficam de fora:
    //           EVP, KSP, GSC e SLC (promos) e SLM e SHD (Re:Collection);
    //   extra — a Alter Edition (reimpressão com arte alternativa), o Draft
    //           Pack, o Pantheon, o Grimoire e o Prelude do Kickstarter;
    //   deck  — Starter Decks (…SD), Re:Collection (as siglas próprias, as
    //           Lite e o "REC-" que o TCGplayer passou a usar) e Demo Decks.
    // Event Pack, Supporter Pack e promos caem em "Promos e eventos".
    // hololive OFFICIAL CARD GAME (13/11/2026): o setId é o código oficial
    // (sync-hololive.mjs) — hBP = Booster Pack, hEB = Extra Booster, hSD =
    // Start Deck e hYS = Start Cheer Set. As promos (HPR) caem no resto.
    hololive: {
      main: /^HBP\d+$/,
      extra: /^HEB\d+$/,
      deck: /^H(SD|YS)\d+$/
    },
    // Shadowverse: Evolve (13/11/2026): o setId é a abreviação do TCGplayer
    // (sync-shadowverse.mjs), que é o código impresso. Principais = os
    // Booster Sets numerados (BP). Extras = as colaborações (CP e a Extra
    // Collaboration Pack ECP), o Special Pack (SP), a Premium Card Set (PCS) e
    // o Gloryfinder Booster (GFB). Decks = Starter Deck (SD), o de colaboração
    // (CSD), Showdown Deck (SDD), Gloryfinder Deck (GFD) e Starter Set (SS).
    // Promos (SVPR) e Gloryfinder Events (GFE) caem no resto.
    shadowverse: {
      main: /^BP\d+$/,
      extra: /^(E?CP|SP|PCS|GFB)\d+$/,
      deck: /^(C?SD|SDD|GFD|SS)\d+$/
    },
    // Marvel Hero Rush (19/11/2026): cabe na mesma forma. O setId é
    // "mhr-<código do produto>": BP é o booster numerado; SP (Special Pack,
    // "Era of Spiders") e LP (Lite Pack), os boosters extras; SD, os Starter
    // Decks. O Event Pack (EB) vai pra "Cartas de evento" pelo CÓDIGO
    // (`event`): o nome dele não tem as palavras do EVENTO_BANDAI. Promotion
    // Pack (PB) e Treasure Booster (TB) caem nas promos.
    herorush: { main: /^MHR-BP\d+$/, extra: /^MHR-(SP|LP)\d+$/, deck: /^MHR-SD\d+$/, event: /^MHR-EB\d+$/ },
    // Rush of Ikorr (22/11/2026): o setId é o código que a carta imprime, de
    // três letras (ROI, RMB, RLS, REJ), e cada um é um "Act/Part" do booster.
    // Os starters não são set à parte (as cartas deles moram no ROI); as
    // promos (RIPC) caem no resto.
    ikorr: { main: /^R[A-Z]{2}$/, extra: /^$/, deck: /^$/ },
    grandarchive: {
      main: /^(?!EVP|KSP|GSC|SLC|SLM|SHD)[A-Z]{3}(1E|-1ST)?$/,
      extra: /-ALTER$|^[A-Z]{3}(AE|DP|PD|P|G)$/,
      deck: /SD$|LTE$|^REC-|^(SLM|SHD|IDLCRS|HVNFV|BRLVST|AURR)$|^DEMO\d+$/
    }
  };
  // Produto de evento: pré-release (inclusive o starter vendido nele, o
  // "Super Pre-Release Edition/Starter Deck"), release event, celebration
  // event e torneio de aniversário. "Tournament and Championship Promos"
  // (Fusion World) é caixa de promo: fica nas promos.
  const EVENTO_BANDAI = /pre-?release|release event|event cards|tournament cards/i;
  // Recebe as raízes do aninhaPorNome. As edições (2nd Edition do Palworld)
  // seguem no `edicoes` do set: moram no seletor da página dele.
  function groupBandaiSets(raizes, regras) {
    const setItems = [];
    raizes.forEach((set) => {
      setItems.push(set);
      (set.filhos || []).forEach((filho) => { delete filho.rotulo; setItems.push(Object.assign(filho, { filhos: [], edicoes: [] })); });
      set.filhos = [];
    });
    const secaoDe = (set) => {
      if (EVENTO_BANDAI.test(set.name)) return "event";
      const id = String(set.setId || "").trim().toUpperCase();
      // `event`: jogo cujo produto de evento se reconhece pelo código, não pelo nome.
      if (regras.event && regras.event.test(id)) return "event";
      return regras.main.test(id) ? "main" : regras.extra.test(id) ? "extra" : regras.deck.test(id) ? "deck" : "promo";
    };
    const grupos = [
      ["sets.category.main", "main"],
      ["sets.category.extraBoosters", "extra"],
      ["sets.category.decks", "deck"],
      ["sets.category.events", "event"],
      ["sets.category.promos", "promo"]
    ];
    const items = [];
    for (const [key, secao] of grupos) {
      const sets = setItems.filter((set) => secaoDe(set) === secao);
      if (!sets.length) continue;
      items.push(cabecalhoDeSecao(key, sets.length));
      sets.sort(sortByReleaseDesc).forEach((set) => items.push(set));
    }
    return items;
  }

  // Naruto (jogo principal = Card Game 2002-2006): volumes, depois promos e
  // extras. As linhas Data Carddass/Miracle Battle têm páginas próprias.
  // Na seção de promos, as cartas de torneio vêm primeiro e o 巻ノ零 (a
  // promoção da Jump de 2003) logo depois, a pedido do Fernando (02/12/2026);
  // o resto segue pela data (sem data, pelo setId). O 巻ノ零 fica aqui, não
  // antes do 巻ノ壱: não tem data exata e não é volume de booster.
  // Os produtos especiais (starters, folhas, moedas, a caixa 忍兵法札大全, a
  // チョコ: setId nrt-sp-*, 09/12/2026) têm seção própria entre os volumes e as
  // promos, em ordem de lançamento; a チョコ, sem mês, fica no fim dela.
  const NARUTO_PROMOS_NA_FRENTE = ["nrt-tournament", "nrt-vol0"];
  function groupNarutoSets(setItems) {
    const isMain = (set) => /^nrt-s\d+$/i.test(String(set.setId || "").trim());
    const isProduto = (set) => /^nrt-sp-/i.test(String(set.setId || "").trim());
    const main = setItems.filter(isMain).sort(sortByReleaseAsc);
    const produtos = setItems.filter(isProduto).sort(sortByReleaseAsc);
    const naFrente = (set) => { const i = NARUTO_PROMOS_NA_FRENTE.indexOf(set.setId); return i < 0 ? NARUTO_PROMOS_NA_FRENTE.length : i; };
    const extras = setItems.filter((s) => !isMain(s) && !isProduto(s)).sort((a, b) => (naFrente(a) - naFrente(b)) || sortByReleaseAsc(a, b));
    const items = [];
    if (main.length) {
      items.push(cabecalhoDeSecao("sets.category.main", main.length));
      main.forEach((set) => items.push(set));
    }
    if (produtos.length) {
      items.push(cabecalhoDeSecao("sets.category.extraBoosters", produtos.length));
      produtos.forEach((set) => items.push(set));
    }
    if (extras.length) {
      items.push(cabecalhoDeSecao("sets.category.promos", extras.length));
      extras.forEach((set) => items.push(set));
    }
    return items;
  }

  // Naruto Data Carddass (?line=nrt-dc): o arcade teve quatro títulos em
  // sequência, cada um com máquina, regras e numeração próprias — uma seção por
  // título, do mais antigo pro mais novo, como as séries do Dragon Ball
  // Carddass. O título sai do setId: Formation é nrt-nf-*, Cross é nrt-nx-*, e
  // Card Battle e Mission dividem o nrt-dc- (mesma fonte). A checklist desses
  // dois é fechada e a Mission começa no set 11 (PAGES em
  // scripts/lib/naruto-datacarddass.mjs); depois do 特別任務の章 (s15) vêm os
  // sets fora da checklist, e o único do Card Battle é o s17, das promos DNP/NA
  // (PROMO_CARD_BATTLE, 04/11/2026). O s16 e o s18 são da Mission. Sem as seções, a ordem por data jogava
  // Formation e Cross (com data) na frente de Card Battle e Mission, que até
  // 02/11/2026 não tinham data (hoje têm a do cardcheckbox, no PAGES).
  // O nome em inglês leva o título ("Narutimate Card Battle — Vol. 1", pra
  // Coleção e o popup saberem de qual dos quatro é); dentro da seção ele
  // repete o cabeçalho e o tile cortava justo o volume, então aqui ele sai,
  // como a franquia no groupMbcSets (contrato 7 do docs/CATALOGO.md).
  function groupNarutoDataCarddass(setItems) {
    const idOf = (set) => String(set.setId || "").trim().toLowerCase();
    const TITLES = [
      ["sets.category.dcnrCardBattle", (id) => /^nrt-dc-s(0[1-9]|10|17)$/.test(id), "Narutimate Card Battle — "],
      ["sets.category.dcnrMission", (id) => id.startsWith("nrt-dc-"), "Narutimate Mission — "],
      ["sets.category.dcnrFormation", (id) => id.startsWith("nrt-nf-"), "Narutimate Formation — "],
      ["sets.category.dcnrCross", (id) => id.startsWith("nrt-nx-"), "Narutimate Cross — "]
    ];
    // A PRIMEIRA que casa leva o set (Card Battle antes da Mission).
    const titleOf = (set) => TITLES.findIndex(([, match]) => match(idOf(set)));
    const semTitulo = (set, i) => {
      const nome = String(set.displayName || ""), titulo = TITLES[i][2];
      return nome.indexOf(titulo) === 0 ? Object.assign({}, set, { displayName: nome.slice(titulo.length), nomeForaDaSecao: nome }) : set;
    };
    const items = [];
    const section = (list, key) => {
      if (!list.length) return;
      items.push(cabecalhoDeSecao(key, list.length));
      list.sort(sortByReleaseAsc).forEach((set) => items.push(set));
    };
    TITLES.forEach(([key], i) => section(setItems.filter((s) => titleOf(s) === i).map((s) => semTitulo(s, i)), key));
    // Rede de segurança: prefixo novo na linha (GAME_LINES) sem título aqui
    // ainda aparece, em vez de sumir da página.
    section(setItems.filter((s) => titleOf(s) < 0), "sets.category.promos");
    return items;
  }

  // Naruto Trading Cards (jogo narutotc, 2026-11-13): não é jogo de mesa, são
  // os produtos de pacote da Amada e da Ensky (a mesma empresa, que trocou de
  // nome em 2005). Uma seção por PRODUTO, na ordem do primeiro lançamento, e
  // dentro dela os volumes em ordem. O produto sai do setId (ntc-ecc1 é o
  // Etching Card Collection, ntc-ntz1 a 忍術大全), fixado pelo
  // sync-naruto-trading-cards.mjs. O nome em inglês da 忍術大全 leva o produto
  // ("Trading Collection — Ninjutsu Taizen"); dentro da seção ele repete o
  // cabeçalho e o tile cortava justo o "Ninjutsu Taizen", então aqui ele sai,
  // como no groupNarutoDataCarddass.
  function groupNarutoTradingSets(setItems) {
    const PRODUTOS = [["sets.category.ntcEtching", /^ntc-ecc\d/, ""], ["sets.category.ntcTrading", /^ntc-ntz\d/, "Trading Collection — "]];
    const produtoDe = (set) => PRODUTOS.findIndex(([, re]) => re.test(String(set.setId || "").trim().toLowerCase()));
    const semProduto = (set, i) => {
      const nome = String(set.displayName || ""), produto = PRODUTOS[i][2];
      return produto && nome.indexOf(produto) === 0 ? Object.assign({}, set, { displayName: nome.slice(produto.length), nomeForaDaSecao: nome }) : set;
    };
    const items = [];
    const section = (list, key) => {
      if (!list.length) return;
      items.push(cabecalhoDeSecao(key, list.length));
      list.sort(sortByReleaseAsc).forEach((set) => items.push(set));
    };
    PRODUTOS.forEach(([key], i) => section(setItems.filter((s) => produtoDe(s) === i).map((s) => semProduto(s, i)), key));
    // Rede de segurança: produto novo no sync sem seção aqui ainda aparece.
    section(setItems.filter((s) => produtoDe(s) < 0), "sets.category.promos");
    return items;
  }

  // Gundam Carddass (jogo gcd, 1988–1997): uma seção por SÉRIE,
  // na ordem do SERIES do sync (o 本弾 primeiro, depois as séries de história
  // na ordem em que começaram), e as partes em ordem dentro dela. A série sai
  // do código do set (gcd-wd01 = World 第1弾). As datas só têm o ano, e vários
  // 弾 dividem o mesmo: a ordem é a do código, não a da data. O nome em inglês
  // leva a série ("SD Gundam Gaiden Part 1 — …", pra Coleção e o popup saberem
  // de qual das séries é o "Part 1"); dentro da seção ela repete o cabeçalho e
  // o tile cortava justo o subtítulo, então aqui ela sai (contrato 7 do
  // docs/CATALOGO.md, como no groupDbcSets).
  function groupGundamCarddassSets(setItems) {
    const idOf = (set) => String(set.setId || "").trim().toLowerCase();
    const SERIES = [
      ["wd", "sets.category.gcdWorld", "SD Gundam World "], ["gd", "sets.category.gcdGaiden", "SD Gundam Gaiden "],
      ["sg", "sets.category.gcdSengoku", "SD Sengokuden "], ["ns", "sets.category.gcdShinSengoku", "Shin SD Sengokuden "],
      ["sd", "sets.category.gcdSeiden", "SD Gundam Seiden "], ["gg", "sets.category.gcdGGundam", ""]
    ];
    const serieOf = (set) => (idOf(set).match(/^gcd-([a-z]+)\d+$/) || [])[1] || "";
    const semSerie = (set, serie) => {
      const nome = String(set.displayName || "");
      return serie && nome.indexOf(serie) === 0 ? Object.assign({}, set, { displayName: nome.slice(serie.length), nomeForaDaSecao: nome }) : set;
    };
    const items = [];
    for (const [code, key, serie] of SERIES) {
      const list = setItems.filter((s) => serieOf(s) === code).map((s) => semSerie(s, serie)).sort((a, b) => idOf(a).localeCompare(idOf(b), "en", { numeric: true }));
      if (!list.length) continue;
      items.push(cabecalhoDeSecao(key, list.length));
      list.forEach((set) => items.push(set));
    }
    // Rede de segurança: série nova no sync sem seção aqui ainda aparece.
    const rest = setItems.filter((s) => !SERIES.some(([code]) => serieOf(s) === code)).sort(sortByReleaseAsc);
    if (rest.length) {
      items.push(cabecalhoDeSecao("sets.category.promos", rest.length));
      rest.forEach((set) => items.push(set));
    }
    return items;
  }

  // Hunter × Hunter (principal = Carddass Hyper Battle): as 6 partes numeradas
  // primeiro, em ordem CRESCENTE — é uma série linear, lê-se como checklist —,
  // e depois as promos (Jump Festa, Game Boy). O Miracle Battle, que foi linha
  // daqui até 2026-10-01, é o jogo mbc (groupMbcSets).
  function groupHxhSets(setItems) {
    const idOf = (set) => String(set.setId || "").trim().toLowerCase();
    const isPart = (set) => /-p\d+$/.test(idOf(set));
    const parts = setItems.filter(isPart).sort((a, b) => idOf(a).localeCompare(idOf(b), "en", { numeric: true }));
    const promos = setItems.filter((s) => !isPart(s)).sort(sortByReleaseAsc);
    const items = [];
    const section = (list, key) => {
      if (!list.length) return;
      items.push(cabecalhoDeSecao(key, list.length));
      list.forEach((set) => items.push(set));
    };
    section(parts, "sets.category.main");
    section(promos, "sets.category.promos");
    return items;
  }

  // Dragon Ball Carddass: a seção do Hondan (本弾, com o 特別弾), em ordem
  // crescente de parte — série linear, lida como checklist. A série vem do
  // setId (dbc-h06), que o sync-dbc-carddass.mjs fixa. Dentro da seção o nome
  // em inglês perde a série ("Hondan Part 1 — …" vira "Part 1 — …"), como no
  // groupNarutoDataCarddass (contrato 7 do docs/CATALOGO.md). Super Battle,
  // Visual Adventure e Super Barcode Wars foram seções daqui até 2026-11-13,
  // quando viraram jogos (groupSerieCarddassDb).
  // LOTR TCG da Decipher: os 19 sets em ordem de lançamento (vintage se lê do
  // mais antigo pro mais novo) e os promos no fim — o set 0 e os quatro que o
  // sync-lotr.mjs separou por numeração — os impressos primeiro (0P e as
  // Megasized), os que nunca foram impressos depois.
  function groupLotrSets(setItems) {
    const idOf = (set) => String(set.setId || "").trim().toLowerCase();
    const isPromo = (set) => /^lotr-00/.test(idOf(set));
    const PROMOS = ["lotr-00", "lotr-00m", "lotr-00d", "lotr-00w", "lotr-00j"];
    const porId = (a, b) => (PROMOS.indexOf(idOf(a)) - PROMOS.indexOf(idOf(b))) || idOf(a).localeCompare(idOf(b), "en", { numeric: true });
    const items = [];
    for (const [key, list] of [["sets.category.main", setItems.filter((s) => !isPromo(s))], ["sets.category.promos", setItems.filter(isPromo)]]) {
      if (!list.length) continue;
      items.push(cabecalhoDeSecao(key, list.length));
      list.sort(porId).forEach((set) => items.push(set));
    }
    return items;
  }

  // Dragon Ball Z CCG da Score: uma seção por fase do jogo (o CCG das 11
  // sagas, o GT TCG e o relançamento de 2005), e os subsets e promos avulsos do
  // CCG numa seção própria. Os sets não têm data (sync-dbz.mjs), então a ordem
  // dentro da seção é a da lista: sagas na ordem do anime, e os promos de cada
  // saga ("<Saga> Promos") viram chip no cartão dela pelo aninhaPorNome.
  function groupDbzSets(setItems) {
    const ORDEM = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11",
      "lv", "m7", "m8", "ca", "bu", "b2", "tf", "cc", "pr", "lg",
      "g1", "g2", "g3", "g4", "gbc", "gvi", "gpr", "t1", "t2", "t3"];
    const codigo = (set) => String(set.setId || "").toLowerCase().replace(/^dbz-/, "");
    const SECOES = [["sets.category.dbzCcg", /^[sp]\d+$/], ["sets.category.dbzExtras", /^(lv|m7|m8|ca|bu|b2|tf|cc|pr|lg)$/],
      ["sets.category.dbzGt", /^g/], ["sets.category.dbzTcg", /^t\d$/]];
    const pos = (set) => { const i = ORDEM.indexOf(codigo(set)); return i < 0 ? ORDEM.length : i; };
    const items = [];
    const usados = new Set();
    const secao = (key, list) => {
      if (!list.length) return;
      items.push(cabecalhoDeSecao(key, list.length));
      list.sort((a, b) => pos(a) - pos(b) || codigo(a).localeCompare(codigo(b), "en", { numeric: true })).forEach((set) => { usados.add(set); items.push(set); });
    };
    SECOES.forEach(([key, re]) => secao(key, setItems.filter((s) => re.test(codigo(s)))));
    // Rede de segurança: set novo no sync sem seção aqui ainda aparece.
    secao("sets.category.promos", setItems.filter((s) => !usados.has(s)));
    return items;
  }

  // Gundam War (jogo gw, 1999–2011): como os outros vintages, do mais antigo
  // pro mais novo (o jogo acabou em 2011; a ordem de checklist é a que o
  // colecionador segue). Seções pelo TIPO de produto, que o código do set
  // (sync-gundam-war.mjs) diz: os 弾 numerados (gw-s01…), os boosters à parte
  // (Dramatic, Based, Extension, Collaboration, 戦場の女神, Winners e os
  // 拡張シート), os starters (setKind "deck") e as promos.
  function groupGwSets(setItems) {
    const codigo = (set) => String(set.setId || "").toLowerCase().replace(/^gw-/, "");
    const isMain = (set) => /^s\d+$/.test(codigo(set));
    const isDeck = (set) => set.kind === "deck";
    const isPromo = (set) => /^(promo|prize)$/.test(codigo(set));
    const grupos = [
      ["sets.category.main", setItems.filter(isMain)],
      ["sets.category.gwBoosters", setItems.filter((s) => !isMain(s) && !isDeck(s) && !isPromo(s))],
      ["sets.category.decks", setItems.filter(isDeck)],
      ["sets.category.promos", setItems.filter(isPromo)]
    ];
    const items = [];
    for (const [key, sets] of grupos) {
      if (!sets.length) continue;
      items.push(cabecalhoDeSecao(key, sets.length));
      sets.sort(sortByReleaseAsc).forEach((set) => items.push(set));
    }
    return items;
  }

  // Super Battle, Visual Adventure e Super Barcode Wars: jogos dbsb, dbva e
  // dbbw desde 2026-11-13 (séries do dbc até ali). Uma série cada, lida como
  // checklist, da 1ª parte à última — o setId (dbc-sb01…) já diz a ordem.
  function groupSerieCarddassDb(setItems) {
    const idOf = (set) => String(set.setId || "").trim().toLowerCase();
    const list = setItems.slice().sort((a, b) => idOf(a).localeCompare(idOf(b), "en", { numeric: true }));
    return list.length ? [cabecalhoDeSecao("sets.category.main", list.length)].concat(list) : [];
  }

  // Saint Seiya Carddass (jogo seiya, desde 2026-11-12): uma seção por SÉRIE
  // do Carddass, na ordem em que cada uma estreou (as partes de 1988–89, a
  // Saint Paradise de 1991 e o Reborn de 2022), e dentro dela as partes em
  // ordem de lançamento (data e, no empate do ano, o setId). A série sai do
  // setId (ss-sp01 = Saint Paradise ACT.1; o código é fixado pelo
  // sync-saint-seiya.mjs). O nome em inglês leva a série ("Saint Paradise Act
  // 1", pra Coleção e o popup não confundirem os "Act 1"); dentro da seção ela
  // sai, como no groupCdmSets. Set de promo da série (a jumbo) vai pro fim
  // dela. O Trading Collection e o Crusade, jogos à parte desde 2026-11-13,
  // vão pelo padrão (por ano).
  function groupSeiyaSets(setItems) {
    const FAMILIAS = [
      ["cd", "sets.category.seiyaCarddass", ""], ["sp", "sets.category.seiyaSaintParadise", "Saint Paradise "],
      ["rb", "sets.category.seiyaReborn", "Reborn Saint Paradise "]
    ];
    const familiaDe = (set) => (String(set.setId || "").toLowerCase().match(/^ss-([a-z]{2})/) || [])[1] || "";
    const semFamilia = (set, prefixo) => {
      const nome = String(set.displayName || "");
      return nome.indexOf(prefixo) === 0 ? Object.assign({}, set, { displayName: nome.slice(prefixo.length).replace(/^— /, ""), nomeForaDaSecao: nome }) : set;
    };
    const promo = (set) => (/\bPromo|\bJumbo/i.test(String(set.displayName || set.name || "")) ? 1 : 0);
    const porData = (a, b) => promo(a) - promo(b) || String(a.releaseDate || "9999").localeCompare(String(b.releaseDate || "9999")) || String(a.setId).localeCompare(String(b.setId), "en", { numeric: true });
    const items = [];
    for (const [code, key, prefixo] of FAMILIAS) {
      const list = setItems.filter((s) => familiaDe(s) === code).map((s) => semFamilia(s, prefixo)).sort(porData);
      if (!list.length) continue;
      items.push(cabecalhoDeSecao(key, list.length));
      list.forEach((set) => items.push(set));
    }
    // Rede de segurança: família nova no sync sem seção aqui ainda aparece.
    const rest = setItems.filter((s) => !FAMILIAS.some(([code]) => familiaDe(s) === code)).sort(porData);
    if (rest.length) {
      items.push(cabecalhoDeSecao("sets.category.promos", rest.length));
      rest.forEach((set) => items.push(set));
    }
    return items;
  }

  // Fullmetal Alchemist Carddass (22/11/2026): uma seção por produto, o card
  // game (ALCHEMIC CARD BATTLE, fma-f1…f4) e as placas da Jumbo Carddass
  // (fma-pl1…pl3), cada uma em ordem de lançamento. O produto sai do setId
  // (fixado pelo sync-fma.mjs). Dentro da seção do card game o "Alchemic Card
  // Battle " da frente do nome em inglês sai, como no groupSeiyaSets.
  function groupFmaSets(setItems) {
    const PRODUTOS = [["f", "sets.category.fmaAcb", "Alchemic Card Battle "], ["pl", "sets.category.fmaJumbo", ""]];
    const produtoDe = (set) => (String(set.setId || "").toLowerCase().match(/^fma-([a-z]+)\d+$/) || [])[1] || "";
    const porData = (a, b) => String(a.releaseDate || "9999").localeCompare(String(b.releaseDate || "9999")) || String(a.setId).localeCompare(String(b.setId), "en", { numeric: true });
    const items = [];
    for (const [code, key, prefixo] of PRODUTOS) {
      const list = setItems.filter((s) => produtoDe(s) === code).sort(porData).map((s) => {
        const nome = String(s.displayName || "");
        return prefixo && nome.indexOf(prefixo) === 0 ? Object.assign({}, s, { displayName: nome.slice(prefixo.length), nomeForaDaSecao: nome }) : s;
      });
      if (!list.length) continue;
      items.push(cabecalhoDeSecao(key, list.length));
      list.forEach((set) => items.push(set));
    }
    // Rede de segurança: produto novo no sync sem seção aqui ainda aparece.
    const rest = setItems.filter((s) => !PRODUTOS.some(([code]) => produtoDe(s) === code)).sort(porData);
    if (rest.length) {
      items.push(cabecalhoDeSecao("sets.category.promos", rest.length));
      rest.forEach((set) => items.push(set));
    }
    return items;
  }

  function groupDbcSets(setItems) {
    const idOf = (set) => String(set.setId || "").trim().toLowerCase();
    const SERIES = [["h", "sets.category.dbcHondan", "Hondan "]];
    const serieOf = (set) => (idOf(set).match(/^dbc-([a-z]+)\d+$/) || [])[1] || "";
    const semSerie = (set, serie) => {
      const nome = String(set.displayName || "");
      return nome.indexOf(serie) === 0 ? Object.assign({}, set, { displayName: nome.slice(serie.length), nomeForaDaSecao: nome }) : set;
    };
    const items = [];
    for (const [code, key, serie] of SERIES) {
      const list = setItems.filter((s) => serieOf(s) === code).map((s) => semSerie(s, serie)).sort((a, b) => idOf(a).localeCompare(idOf(b), "en", { numeric: true }));
      if (!list.length) continue;
      items.push(cabecalhoDeSecao(key, list.length));
      list.forEach((set) => items.push(set));
    }
    const rest = setItems.filter((s) => !SERIES.some(([code]) => serieOf(s) === code)).sort(sortByReleaseAsc);
    if (rest.length) {
      items.push(cabecalhoDeSecao("sets.category.promos", rest.length));
      rest.forEach((set) => items.push(set));
    }
    return items;
  }

  // Harry Potter TCG: as cinco coleções da Wizards em ordem de lançamento
  // (checklist, como nas outras vintage), depois os decks iniciais (setKind
  // "deck", gravado pelo sync-harrypotter.mjs) e as promos.
  // Miracle Battle Carddass (jogo mbc, desde 2026-10-01): o crossover da Jump
  // tem uma seção por SÉRIE (franquia), como as eras do Pokémon, na ordem em que
  // a fonte (tcg-db) lista as séries. A série sai do prefixo do setId: as três
  // que eram linha de uma marca até essa data mantêm o prefixo dela (op-mb-,
  // nrt-mb-, hxh-mb-), e as que entraram com o jogo são mb-<código>. Os sets não
  // têm data, então a ordem dentro da série vem do código impresso: boosters
  // (OP01, NR05…), decks (OPS, DBS, DAS…), os pacotes especiais (Gigant Pack,
  // Phantom Booster, os decks da revista) e as promos, que não têm número.
  // O nome em inglês leva a franquia ("One Piece Booster Pack 1", pra Coleção e
  // o popup não confundirem os três "Promotional Cards"); dentro da seção ela
  // repete o título e cortava no tile justo a parte que diferencia os sets
  // ("Dragon Ball Kai Booster P…"), então aqui ela sai.
  function groupMbcSets(setItems) {
    const idOf = (set) => String(set.setId || "").toLowerCase();
    const SERIES = [
      ["sets.category.mbDb", /^mb-dbs?\d*$/, "Dragon Ball Kai "],
      ["sets.category.mbOp", /^op-mb-/, "One Piece "],
      ["sets.category.mbTr", /^mb-tr\d*$/, "Toriko "],
      ["sets.category.mbHh", /^hxh-mb-/, "Hunter × Hunter "],
      ["sets.category.mbNr", /^nrt-mb-/, "Naruto Shippuden "],
      ["sets.category.mbKb", /^mb-kb\d*$/, "Kuroko's Basketball "],
      ["sets.category.mbJh", /^mb-(das|as|js)\d*$/, "J-Heroes "]
    ];
    const semFranquia = (set, i) => {
      const nome = String(set.displayName || ""), franquia = i >= 0 ? SERIES[i][2] : "";
      return franquia && nome.indexOf(franquia) === 0 ? Object.assign({}, set, { displayName: nome.slice(franquia.length), nomeForaDaSecao: nome }) : set;
    };
    const codigo = (set) => idOf(set).replace(/^(op|nrt|hxh)-mb-|^mb-/, "");
    const tipo = (c) => (!/\d/.test(c) ? 3 : /^(dbs|ops|hhs|nrs|das)\d/.test(c) ? 1 : /^(opc|hhex|js)\d/.test(c) ? 2 : 0);
    const ordem = (a, b) => tipo(codigo(a)) - tipo(codigo(b)) || codigo(a).localeCompare(codigo(b), "en", { numeric: true });
    const serieDe = (set) => SERIES.findIndex(([, re]) => re.test(idOf(set)));
    const items = [];
    const section = (list, key) => {
      if (!list.length) return;
      items.push(cabecalhoDeSecao(key, list.length));
      list.sort(ordem).forEach((set) => items.push(set));
    };
    SERIES.forEach(([key], i) => section(setItems.filter((s) => serieDe(s) === i).map((s) => semFranquia(s, i)), key));
    // Rede de segurança: série nova no sync sem seção aqui ainda aparece.
    section(setItems.filter((s) => serieDe(s) < 0), "sets.category.promos");
    return items;
  }

  // Carddass Masters (jogo cdm, desde 2026-11-09): a linha de cartas de coleção
  // da Bandai teve dezenas de IPs, e cada edição de uma IP é um set. Uma seção
  // por IP, as IPs na ordem do primeiro lançamento e, dentro, os sets em ordem
  // de lançamento (data e, no empate de ano, o setId: p1 < pe < p2). A IP sai
  // do setId (cdm-<ip>-<set>, fixado pelo sync-carddass-masters.mjs). O nome em
  // inglês leva a IP ("Hunter × Hunter Part 2", pra Coleção e o popup não
  // confundirem as "Part 2" de várias séries); dentro da seção ela sai, como
  // no groupMbcSets.
  function groupCdmSets(setItems) {
    // Naruto sem prefixo a tirar: a coleção é a do filme, e "Naruto the Movie
    // 2: …" é o título dele, não a IP na frente do nome do set.
    const IPS = { eva: ["sets.category.cdmEva", "Neon Genesis Evangelion "], hxh: ["sets.category.cdmHxh", "Hunter × Hunter "], naruto: ["sets.category.cdmNaruto", ""], fma: ["sets.category.cdmFma", "Fullmetal Alchemist "] };
    const ipDe = (set) => (String(set.setId || "").toLowerCase().match(/^cdm-([a-z0-9]+)-/) || [])[1] || "";
    const semIp = (set) => {
      const nome = String(set.displayName || ""), ip = (IPS[ipDe(set)] || [])[1] || "";
      return ip && nome.indexOf(ip) === 0 ? Object.assign({}, set, { displayName: nome.slice(ip.length), nomeForaDaSecao: nome }) : set;
    };
    const porData = (a, b) => String(a.releaseDate || "9999").localeCompare(String(b.releaseDate || "9999")) || String(a.setId).localeCompare(String(b.setId), "en", { numeric: true });
    const grupos = new Map();
    setItems.slice().sort(porData).forEach((set) => {
      const ip = IPS[ipDe(set)] ? ipDe(set) : "";
      if (!grupos.has(ip)) grupos.set(ip, []);
      grupos.get(ip).push(semIp(set));
    });
    const items = [];
    grupos.forEach((list, ip) => {
      // Rede de segurança: IP nova no sync sem seção aqui ainda aparece.
      items.push(cabecalhoDeSecao(ip ? IPS[ip][0] : "sets.category.promos", list.length));
      list.forEach((set) => items.push(set));
    });
    return items;
  }

  function groupHarryPotterSets(setItems) {
    const principal = (set) => /^hp-(bs|qc|da|aah|cos)$/.test(String(set.setId || ""));
    const grupos = [
      ["sets.category.main", setItems.filter(principal)],
      ["sets.category.decks", setItems.filter((set) => !principal(set) && set.kind === "deck")],
      ["sets.category.promos", setItems.filter((set) => !principal(set) && set.kind !== "deck")]
    ];
    const items = [];
    for (const [key, sets] of grupos) {
      if (!sets.length) continue;
      items.push(cabecalhoDeSecao(key, sets.length));
      sets.sort(sortByReleaseAsc).forEach((set) => items.push(set));
    }
    return items;
  }

  // Magic: The Gathering (2026-10-08). O Magic caía no groupSetsBySeries, que
  // deduz a série do Pokémon pelo COMEÇO do setId — e as siglas de três letras
  // do Magic casavam: "neo" (Kamigawa: Neon Dynasty) virava a série "Neo",
  // "pls" virava "Platinum", "exo" virava "EX". O resto (623 sets) ia todo
  // pra um "Outros" único: expansão, Commander, Promos e evento misturados.
  //
  // O manifest do Magic não traz o tipo do set (o sync usa o set_type do
  // Scryfall só pra filtrar), mas os produtos de um lançamento levam o NOME do
  // set principal: "Final Fantasy Commander", "Final Fantasy Promos", "Edge of
  // Eternities: Stellar Sights". Então o pai de um set é o set de nome mais
  // longo que é prefixo do nome dele (seguido de espaço ou dois-pontos),
  // lançado a até 400 dias — no manifest de 08/10/2026 são 175 produtos
  // aninhados em 650. Filho de filho sobe pro avô.
  // A mesma regra vale no Pokémon: "Silver Tempest Trainer Gallery", "Crown
  // Zenith Galarian Gallery", "Scarlet & Violet Energy".
  // Desde 2026-10-09 vale em TODO jogo (padrão da página de Sets): o
  // pré-release e o release event do One Piece, Digimon, DBFW e Union Arena,
  // os Weekly Play Promos do Star Wars, o Treasure dos raids do WoW. Medido
  // com os catálogos de 09/10/2026: Union Arena 77 → 48 cartões, Digimon
  // 99 → 69, One Piece 85 → 65, DBFW 49 → 29, Yu-Gi-Oh! 594 → 571.
  // Desde 2026-11-12 os jogos da Bandai tiram esses chips de volta pra fora
  // (groupBandaiSets): o evento virou seção própria, "Cartas de evento".
  // Das raízes do Magic, as de evento/premiação/coleção avulsa (MagicFest,
  // Wizards Play Network, Secret Lair, The List…) vão pra seção de especiais,
  // pelo nome.
  const MAGIC_ESPECIAL =/magicfest|wizards play network|judge|secret lair|the list|mystery booster|arena league|friday night|player rewards|game day|prerelease|championship|showdown|heroes of the realm|love your lgs|pro tour|celebration|league|box topper|duel deck|from the vault|signature spellbook|premium deck|promo|gift|anniversary|launch party|release event|open house|summer magic|unique and miscellaneous|planechase|archenemy|starter|welcome deck|intro pack|spotlight|playtest|unknown event|commander collection|game night|challenger deck|global series|guild kit|clash pack|holiday/i;
  // O que sobra do nome é um NÚMERO de volume, não um produto: "Vol. 2",
  // "2", "II", "Volume II", "2019", "Round 2", e o "第1章" (capítulo) do
  // Data Carddass. É o set SEGUINTE da série, com cartão próprio — sem isto, o
  // Extra Booster Vol. 2 (EB-05) do One Piece sumia dentro do EB-03, o Hidden
  // Arsenal 2 e 3 dentro do 1, e os capítulos do Narutimate Formation dentro de
  // um cartão só.
  const VOLUME_SEGUINTE = /^(?:(?:vol(?:ume)?\.?|round)\s*)?(?:\d+|[ivx]+)$|^第.+章/i;
  // A régua de edição é do src/nomes-sets.js (a página do set usa a mesma);
  // sem o arquivo, nenhum set é edição e o cartão fica como era.
  const edicaoDoSet = (nome) => (window.SLEEVU_NOMES_SETS && window.SLEEVU_NOMES_SETS.edicaoDoSet ? window.SLEEVU_NOMES_SETS.edicaoDoSet(nome) : null);
  // Devolve as RAÍZES (cada uma com `filhos` e `edicoes`); os filhos ganham
  // `rotulo`. Deck/caixa (`kind: "deck"`) fica de fora dos dois lados: tem
  // seção própria (Pokémon chinês, Harry Potter).
  // EDIÇÃO do set (2nd Edition, Worldwide English, Gold Edition — a regra
  // mora no src/nomes-sets.js, edicaoDoSet) não vira chip nem cartão: vai pra
  // `edicoes` do set original, sem a janela de 400 dias (a Worldwide English
  // do Yu-Gi-Oh! saiu dois anos depois da americana), e aparece no seletor
  // "Edição" da página do set (detail.js). Pedido de 2026-11-12, regra do site.
  // PAI DECLARADO (2026-12-08): quando a fonte diz o pai (`parentId`; hoje só
  // o Magic, pelo parent_set_code do Scryfall), ele vale antes do nome. Pelo
  // nome, 42 produtos do Magic ficavam em cartão solto: "Tales of Middle-earth
  // Commander" não começa com "The Lord of the Rings: Tales of Middle-earth",
  // nem "Neon Dynasty Commander" com "Kamigawa: Neon Dynasty". O pai declarado
  // vale quando o set saiu perto dele (a mesma janela de 400 dias) OU quando o
  // nome confirma (restoDoNome): o "Prismatic Pride" (2026), que o Scryfall
  // pendura no "Unknown Event" de 2023 (um guarda-chuva de eventos), segue com
  // cartão próprio; o "Deluxe Commander Kit" do Senhor dos Anéis, 16 meses
  // depois do set, entra no cartão dele.
  function aninhaPorNome(setItems) {
    const DIA = 86400000;
    const dias = (a, b) => Math.abs(Date.parse(a.releaseDate || "1970-01-01") - Date.parse(b.releaseDate || "1970-01-01")) / DIA;
    // O que sobra do nome do filho tirando o do pai, sem o separador
    // ("Compendium of Rathe - Antiquity Pack") nem os parênteses ("ST-01 …
    // (Super Pre-Release Edition)"); null quando o nome não traz o pai. Nesta
    // ordem: o nome INTEIRO do pai na frente ("The Hobbit Eternal"); o FIM do
    // nome do pai na frente ("Tales of Middle-earth Commander" ← "The Lord of
    // the Rings: Tales of Middle-earth"); o COMEÇO em comum ("Strixhaven
    // Mystical Archive" ← "Strixhaven: School of Mages", "Secret Lair:
    // Ultimate Edition" ← "Secret Lair Drop"), desde que o resto não abra com
    // número — o "Modern Horizons 1 Timeshifts" do MH2 fica com o nome inteiro.
    // Só o primeiro jeito ANINHA pelo nome; os outros servem ao pai declarado.
    const limpa = (resto) => resto.replace(/^[\s:]+(?:[-–—]\s+)?/, "").replace(/^\((.+)\)$/, "$1");
    function restoDoNome(nome, nomePai) {
      const segue = (s) => nome.startsWith(s) && /^[\s:]/.test(nome.slice(s.length));
      if (segue(nomePai)) return limpa(nome.slice(nomePai.length));
      const palavras = nomePai.split(/\s+/);
      for (let i = 1; i < palavras.length; i++) {
        const fim = palavras.slice(i).join(" ");
        if (fim.length >= 6 && segue(fim)) return limpa(nome.slice(fim.length));
      }
      const minhas = nome.split(/\s+/);
      const sem2p = (w) => w.replace(/:$/, "");
      let n = 0;
      while (n < minhas.length - 1 && n < palavras.length && sem2p(minhas[n]) === sem2p(palavras[n])) n++;
      const resto = minhas.slice(n).join(" ");
      if (n && sem2p(minhas.slice(0, n).join(" ")).length >= 6 && !/^\d/.test(resto)) return limpa(resto);
      return null;
    }
    const porNome = new Map(setItems.map((set) => [set.name, set]));
    const edicaoDe = new Map();
    setItems.forEach((set) => {
      const ed = edicaoDoSet(set.name);
      const original = ed && porNome.get(ed.base);
      if (original && original !== set) edicaoDe.set(set, { original, rotulo: ed.rotulo });
    });
    const candidatos = setItems.filter((set) => set.kind !== "deck" && !edicaoDe.has(set));
    const porTamanho = candidatos.slice().sort((a, b) => a.name.length - b.name.length);
    const pai = new Map();
    // Pai declarado: mesmo setId na mesma região de idioma (o setId do Pokémon
    // se repete entre EN e PT).
    const chaveDoId = (setId, set) => `${setId}|${set.langRegion || ""}`;
    const porId = new Map(candidatos.map((set) => [chaveDoId(set.setId, set), set]));
    candidatos.forEach((set) => {
      const declarado = set.parentId && porId.get(chaveDoId(set.parentId, set));
      if (declarado && declarado !== set && (dias(declarado, set) <= 400 || restoDoNome(set.name, declarado.name) !== null)) {
        pai.set(set, declarado);
        return;
      }
      let melhor = null;
      for (const p of porTamanho) {
        if (p === set || p.name.length >= set.name.length) continue;
        const resto = set.name.slice(p.name.length);
        if (!set.name.startsWith(p.name) || !/^[\s:]/.test(resto)) continue;
        if (VOLUME_SEGUINTE.test(resto.replace(/^[\s:]+/, ""))) continue;
        if (dias(p, set) > 400) continue;
        if (!melhor || p.name.length > melhor.name.length) melhor = p;
      }
      if (melhor) pai.set(set, melhor);
    });
    // Pai declarado e pai pelo nome juntos podem, em tese, fechar um ciclo (A
    // declara B; B tem o nome de A na frente). Quem fecha o ciclo perde o pai e
    // fica com cartão — sem isto o raizDe abaixo não terminaria.
    pai.forEach((_, set) => {
      for (let p = pai.get(set), i = 0; p && i < 64; p = pai.get(p), i++) {
        if (p === set) { pai.delete(set); break; }
      }
    });
    const raizDe = (set) => { let r = set; while (pai.has(r)) r = pai.get(r); return r; };
    const raizes = setItems.filter((set) => !pai.has(set) && !edicaoDe.has(set)).map((set) => Object.assign(set, { filhos: [], edicoes: [] }));
    edicaoDe.forEach(({ original, rotulo }, set) => {
      set.rotulo = rotulo;
      // Edição de edição sobe pro original (o nome encurta a cada passo: não há ciclo).
      let o = original;
      while (edicaoDe.has(o)) o = edicaoDe.get(o).original;
      raizDe(o).edicoes.push(set);
    });
    pai.forEach((_, set) => {
      const r = raizDe(set);
      // O rótulo do produto é o que sobra do nome ("Commander", "Stellar
      // Sights" — ver restoDoNome), ou o nome inteiro quando o nome não traz o
      // set do CARTÃO ("The Big Score" no Outlaws of Thunder Junction). Sempre
      // contra a raiz, nunca contra o pai imediato: o "The Big Score Promos"
      // (neto do OTJ pelo The Big Score) virava um segundo chip "Promos" ao
      // lado do "Promos" do próprio OTJ. Sai do nome de EXIBIÇÃO quando ele
      // também tem o do pai na frente: nos vintages japoneses o cartão diz
      // "Narutimate Formation", e o chip "極秘任務" destoava do título em inglês.
      const exibe = set.displayName && r.displayName && set.displayName.startsWith(r.displayName);
      const resto = exibe ? limpa(set.displayName.slice(r.displayName.length)) : restoDoNome(set.name, r.name);
      set.rotulo = resto || set.displayName;
      r.filhos.push(set);
    });
    raizes.forEach((r) => r.filhos.sort(sortByReleaseDesc));
    return raizes;
  }

  // Seções por ANO de lançamento, do mais novo pro mais antigo: o Magic e os
  // jogos sem série nem agrupamento próprio (Yu-Gi-Oh, FAB, Riftbound…),
  // que antes caíam num "Outros" único. Set sem data vai pro fim.
  // `crescente`: do mais antigo pro mais novo, a ordem de checklist dos vintage
  // sem seção própria (Saint Seiya Trading Collection e Crusade), com o set de
  // promo no fim do ano dele (a data dele costuma ser só o ano).
  function groupSetsByYear(setItems, crescente) {
    const promo = (set) => (crescente && /\bPromo/i.test(String(set.displayName || set.name || "")) ? 1 : 0);
    const porAno = new Map();
    setItems.slice().sort(crescente ? (a, b) => promo(a) - promo(b) || sortByReleaseAsc(a, b) : sortByReleaseDesc).forEach((set) => {
      const ano = (set.releaseDate || "").slice(0, 4) || t("sets.category.noDate");
      if (!porAno.has(ano)) porAno.set(ano, []);
      porAno.get(ano).push(set);
    });
    const items = [];
    porAno.forEach((sets, ano) => {
      items.push({ type: "category-head", name: ano, count: sets.length });
      sets.forEach((set) => items.push(set));
    });
    return items;
  }

  // Recebe as raízes do aninhaPorNome, como todo agrupador (agrupaSetsDoJogo).
  function groupMagicSets(raizes) {
    const especiais = raizes.filter((set) => MAGIC_ESPECIAL.test(set.name)).sort(sortByReleaseDesc);
    const items = groupSetsByYear(raizes.filter((set) => !MAGIC_ESPECIAL.test(set.name)));
    if (especiais.length) {
      items.push(cabecalhoDeSecao("sets.category.mtgSpecial", especiais.length));
      especiais.forEach((set) => items.push(set));
    }
    return items;
  }

  function toPokedexItem(entry) {
    // Conta só as cartas do idioma escolhido (idioma vem do sufixo do id).
    const ids = entry.cardIds.filter((id) => langMatch(shared.cardLanguageFromId(id)));
    return {
      type: "pokedex",
      name: entry.name,
      dexId: entry.dexId,
      totalCount: ids.length,
      ownedCount: ids.filter((id) => owned.has(id)).length,
      dexMarked: dexOwned.has(String(entry.dexId)),
      generation: generationFromDexId(entry.dexId),
      image: pokemonImageUrl(entry.dexId)
    };
  }

  // Sprite pequeno (~1KB) para o grid da Pokédex — a arte grande (~145KB) só é
  // usada no hero da página do Pokémon. Renderizado com image-rendering crisp.
  function pokemonImageUrl(dexId) {
    return shared.spriteUrl(dexId);
  }

  function generationFromDexId(dexId) {
    const id = Number(dexId);
    if (!id) return "";
    if (id <= 151) return 1;
    if (id <= 251) return 2;
    if (id <= 386) return 3;
    if (id <= 493) return 4;
    if (id <= 649) return 5;
    if (id <= 721) return 6;
    if (id <= 809) return 7;
    if (id <= 905) return 8;
    return 9;
  }

  function sortByName(a, b) {
    return a.name.localeCompare(b.name);
  }

  // Sets do mais recente para o mais antigo (releaseDate em ISO ordena
  // cronologicamente como string); sets sem data vão para o fim.
  function sortByReleaseDesc(a, b) {
    if (a.releaseDate && b.releaseDate) {
      return b.releaseDate.localeCompare(a.releaseDate) || a.name.localeCompare(b.name);
    }
    if (a.releaseDate) return -1;
    if (b.releaseDate) return 1;
    // Ambos sem data (linhas vintage sem data oficial): o setId sequencial do
    // sync (ex.: nrt-s01..s22) preserva a ordem cronológica da checklist.
    return String(a.setId || "").localeCompare(String(b.setId || "")) || a.name.localeCompare(b.name);
  }

  // Sets do mais ANTIGO para o mais novo — usado só nas linhas VINTAGE, que se
  // leem como checklist cronológica (parte 1, 2, 3…) em vez de "novidades
  // primeiro". Nos jogos modernos o padrão continua sendo o mais novo no topo.
  function sortByReleaseAsc(a, b) {
    if (a.releaseDate && b.releaseDate) {
      return a.releaseDate.localeCompare(b.releaseDate) || a.name.localeCompare(b.name);
    }
    if (a.releaseDate) return -1;
    if (b.releaseDate) return 1;
    return String(a.setId || "").localeCompare(String(b.setId || ""), "en", { numeric: true }) || a.name.localeCompare(b.name);
  }


  // Data de lançamento do set: badge compacto (mês/ano) e tooltip completo.
  // UM formatador por estilo e idioma (2026-10-08): o toLocaleDateString com
  // opções monta o formatador a cada chamada, e cada cartão de set chama duas
  // ou três vezes (selo, lista e o title).
  // Data só com ano e mês (as vintage: "2002-10") sai sem dia — o estilo
  // longo, o do destaque do topo, inventava um "1 de outubro de 2002".
  const formatosDeData = new Map();
  function formatReleaseDate(value, style) {
    // Só o ano ("2000": vintage sem mês conhecido, como o Carddass Masters)
    // sai só o ano; o Date leria 1º de janeiro e o cartão diria "jan. de 2000".
    if (/^\d{4}$/.test(String(value))) return String(value);
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    const longo = style === "long" ? (/^\d{4}-\d{2}$/.test(String(value)) ? "m" : "l") : "c";
    const chave = `${longo}|${shared.getLocale()}`;
    let f = formatosDeData.get(chave);
    if (!f) {
      f = new Intl.DateTimeFormat(shared.getLocale(), longo === "l"
        ? { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }
        : { month: longo === "m" ? "long" : "short", year: "numeric", timeZone: "UTC" });
      formatosDeData.set(chave, f);
    }
    return f.format(date);
  }
})();
