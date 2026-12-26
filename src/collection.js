(function () {
  const shared = window.TCGShared;
  const { addOptions, detailUrl, unique, normalize, speciesName, debounce, t, tn, escapeHtml, escapeAttribute } = shared;
  // Ícones da Visualização (grade, lista, compacta) dos toggles montados aqui —
  // os mesmos do collection.html e dos Fichários. Eram os glifos de texto
  // ▦ ≣ ☰ até 2026-10-27 (a regra do site é ícone em SVG).
  const VISTA_IC = {
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5"/><rect x="13.5" y="4" width="6.5" height="6.5"/><rect x="4" y="13.5" width="6.5" height="6.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h1M4 12h1M4 18h1"/></svg>',
    compact: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 4.5h16M4 9.5h16M4 14.5h16M4 19.5h16"/></svg>'
  };

  // (vieram do shared.js em 2026-09-14: só a Coleção aquece imagens e monta o
  // indexesByGame a partir das fatias.)
  // Pre-aquece no OCIOSO as miniaturas que a pagina JA declarou mas o
  // loading="lazy" so vai buscar quando a pessoa rolar ate elas. Serve a tese
  // local-first do site: a colecao abre inteira no busao, e sobrevive a um
  // outage de CDN sem depender de "ja ter visto aquela carta".
  //
  // Aquece pelo <img> que ja esta no DOM, e nao por uma lista de URLs montada a
  // parte, de proposito: assim o navegador escolhe a MESMA candidata do srcset
  // que a grade escolheria (mesmo sizes, mesmo DPR) — aquecer a low num celular
  // 3x seria baixar um arquivo que a tela nunca vai pedir.
  //
  // Guardas, nesta ordem: sem service worker no comando nao ha cache offline pra
  // encher (seria gastar dado da pessoa por nada); com economia de dados ligada
  // ou em 2G, nao. Vai em lotes pequenos e para quando a aba sai de vista.
  //
  // Orcamento por CARREGAMENTO de pagina, nao por chamada: a Colecao pagina de
  // 60 em 60, entao aquecer "uma vez" so cobriria a primeira pagina. Cada
  // render aquece o que entrou de novo, o Set evita repetir a mesma URL, e o
  // teto impede que uma colecao de 5.000 cartas puxe tudo de uma sentada.
  const PREWARM_ORCAMENTO = 800;
  const prewarmJaVistas = new Set();
  // Depois da primeira rolagem, a imagem que espera a vez guarda o endereço em
  // data-fila-* (src/fila-imagens.js).
  const enderecoDe = (img, nome) => img.getAttribute(nome) || img.getAttribute("data-fila-" + nome) || "";
  function prewarmLazyImages(escopo, limite) {
    if (prewarmJaVistas.size >= PREWARM_ORCAMENTO) return;
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller) return;
    const conexao = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conexao && (conexao.saveData || /^(slow-)?2g$/.test(conexao.effectiveType || ""))) return;
    const raiz = escopo || document;
    const espaco = Math.min(limite || PREWARM_ORCAMENTO, PREWARM_ORCAMENTO - prewarmJaVistas.size);
    const alvos = [];
    Array.from(raiz.querySelectorAll('img[data-card-img][loading="lazy"]')).some((img) => {
      const chave = enderecoDe(img, "src");
      if (!chave || prewarmJaVistas.has(chave)) return false;
      prewarmJaVistas.add(chave);
      alvos.push(img);
      return alvos.length >= espaco;
    });
    if (!alvos.length) return;
    let i = 0;
    const lote = () => {
      if (document.hidden) return; // aba escondida: para, e nao reagenda
      for (let n = 0; n < 6 && i < alvos.length; n++, i++) {
        const alvo = alvos[i];
        const aquecedor = new Image();
        aquecedor.decoding = "async";
        // srcset/sizes ANTES do src: e o par que decide a candidata.
        const ss = enderecoDe(alvo, "srcset");
        if (ss) { aquecedor.srcset = ss; aquecedor.sizes = alvo.getAttribute("sizes") || ""; }
        aquecedor.src = enderecoDe(alvo, "src");
      }
      if (i < alvos.length) agenda();
    };
    const agenda = () => {
      if (typeof requestIdleCallback === "function") requestIdleCallback(lote, { timeout: 2000 });
      else setTimeout(lote, 300);
    };
    agenda();
  }

  // Totais de progresso (X/Y por set, artista e espécie): moram no publicacao.js
  // desde 2026-12-22, porque Vendas também republica o perfil e precisa deles.
  // Logo do set, número e espécie também: a linha da borda não os traz, e quem
  // completa é o completaAba (ver renderGroups).
  const { loadCollectionIndexes, mergeIndexes, completaAba, arteDoSet, especieDa } = window.TCGPublicacao;

  let cards = [];
  let cardsById = new Map();
  let indexes = null;
  let gameFilter = "all"; // all | pokemon | lorcana

  // Coleção UNIFICADA: stores por jogo + facades que despacham por jogo (resolvido
  // pelo cardGameMap, populado quando o catálogo carrega). Assim variantTile/
  // preview/handlers funcionam sem saber que há vários jogos.
  const { ownedByGame, cardGameMap, gameOf, owned, wishlist, prices } = shared.createCrossGameStores();
  const gameLabelOf = (g) => shared.gameLabel(g);

  // Pastas: organização leve (seções colapsáveis) DENTRO da coleção. GLOBAL
  // cross-game (uma pasta pode misturar Pokémon e Lorcana). Exclusivo: cada carta
  // fica em no máximo 1 pasta; o resto cai em "Sem pasta". SINCRONIZA entre
  // aparelhos (SYNC_KEYS.folders, LWW de bloco — o save carimba updatedAt e
  // marcaSuja). Escreve direto no localStorage — são ações pontuais do
  // usuário, sem necessidade de coalescer.
  const folders = createFolderStore();
  function createFolderStore() {
    const KEY = "tcg-collector-collection-folders-v1";
    let data = { folders: [], assign: {}, order: {} };
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "null");
      if (raw && Array.isArray(raw.folders) && raw.assign && typeof raw.assign === "object") data = raw;
    } catch (e) { /* corrompido: começa vazio */ }
    if (!data.order || typeof data.order !== "object") data.order = {}; // ordem manual por bucket (folderId|"__none__")
    shared.acompanhaDisco(KEY, data);
    // Carimbo pra sincronização (LWW do bloco todo): toda mudança atualiza o ts.
    const save = () => { data.updatedAt = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(data)); shared.marcaSuja(KEY); } catch (e) { shared.notifyStorageFull(); } };
    const uid = () => "f_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const byId = (id) => data.folders.find((f) => f.id === id) || null;
    return {
      list: () => data.folders.slice(),
      any: () => data.folders.length > 0,
      get: byId,
      create(name) { const f = { id: uid(), name: name || "", collapsed: false, cover: null, stars: 0 }; data.folders.push(f); save(); return f; },
      rename(id, name) { const f = byId(id); if (f) { f.name = name; save(); } },
      setCover(id, cardId) { const f = byId(id); if (f) { f.cover = cardId || null; save(); } },
      setStars(id, n) { const f = byId(id); if (f) { f.stars = Math.max(0, Math.min(3, n | 0)); save(); } },
      remove(id) {
        data.folders = data.folders.filter((f) => f.id !== id);
        Object.keys(data.assign).forEach((cid) => { if (data.assign[cid] === id) delete data.assign[cid]; });
        delete data.order[id];
        save();
      },
      toggleCollapse(id) { const f = byId(id); if (f) { f.collapsed = !f.collapsed; save(); } },
      move(id, dir) { // -1 sobe, +1 desce
        const i = data.folders.findIndex((f) => f.id === id), j = i + dir;
        if (i < 0 || j < 0 || j >= data.folders.length) return;
        const [f] = data.folders.splice(i, 1); data.folders.splice(j, 0, f); save();
      },
      reorderTo(dragId, targetId) { // arrasta: insere dragId na posição de targetId
        const from = data.folders.findIndex((f) => f.id === dragId);
        if (from < 0 || dragId === targetId) return;
        const [f] = data.folders.splice(from, 1);
        const to = data.folders.findIndex((x) => x.id === targetId);
        if (to < 0) data.folders.push(f); else data.folders.splice(to, 0, f);
        save();
      },
      assign(cardId, folderId) {
        if (folderId && byId(folderId)) data.assign[cardId] = folderId; else delete data.assign[cardId];
        // Tira da ordem manual de qualquer bucket (vai ser anexada no novo).
        Object.keys(data.order).forEach((b) => { data.order[b] = (data.order[b] || []).filter((id) => id !== cardId); });
        save();
      },
      folderOf(cardId) { const id = data.assign[cardId]; return id && byId(id) ? id : null; },
      // Ordem manual por bucket (folderId ou "__none__"): lista de cardIds.
      orderOf(bucket) { return (data.order[bucket] || []).slice(); },
      setOrder(bucket, ids) { data.order[bucket] = ids.slice(); save(); }
    };
  }

  // Cartas graded (slabs): a aba Graded agora GERENCIA na própria tela —
  // store completa + tiles editáveis + picker vêm do módulo compartilhado
  // src/graded-ui.js (a página graded.html usa o MESMO módulo; zero cópia).
  const gradedStore = window.TCGGradedUI ? window.TCGGradedUI.createGradedStore() : null;
  const gradedReader = { list: () => (gradedStore ? gradedStore.list() : []) };
  const gradedUiCtx = () => ({ shared, graded: gradedStore, owned, prices, cards: () => cards, cardsById: () => cardsById, gameFilter: () => gameFilter, onChange: () => renderCards() });
  // Cores da tarja por graduadora (fundo, texto) — espelha as GRADERS de graded.js.
  const GRADED_COLORS = { psa: ["#c8102e", "#ffffff"], bgs: ["#15171d", "#e8c46a"], cgc: ["#0a3d91", "#ffffff"], sgc: ["#101216", "#ffffff"], tag: ["#0b0b0d", "#ffffff"] };

  // Tags viraram LISTAS (migrateTagsToLists, no shared.js). Do store antigo
  // sobrou só a CONTAGEM, que a aba Tags mostra junto do aviso de migração —
  // ler é seguro, escrever não: o blob legado ainda sincroniza (device antigo
  // pode estar gravando nele), mas nada nesta página o edita.
  const tags = { count: contaTagsLegadas };
  function contaTagsLegadas() {
    try {
      const raw = JSON.parse(localStorage.getItem("tcg-collector-collection-tags-v1") || "null");
      return raw && Array.isArray(raw.tags) ? raw.tags.length : 0;
    } catch (e) { return 0; }
  }

  let activeTab = "cards";
  let sortMode = "dex";

  // Aba "Cartas": ordenação + grade/lista (preferências guardadas). Critérios
  // no src/ordenar.js; as famílias oferecidas são o data-ordenar do
  // collection.html (a Nota só aparece na aba Graded — ver render()).
  const ordenar = window.TCGOrdenar;
  // A ficha de toda cápsula (etiquetas, "Nome (código)", bandeira · set · jogo).
  const capsula = window.TCGCapsula;
  const CARDS_SORTS = (document.getElementById("cardsSortSelect") || document.body).getAttribute("data-ordenar");
  // Nota do slab como número ("9.5", "10", "8,5"); carta solta = 0 (vai pro fim).
  const gradeNum = (g) => { const n = parseFloat(String(g || "").replace(",", ".")); return isFinite(n) ? n : 0; };
  let cardsSort = ordenar.valida(localStorage.getItem("tcg-collection-sort"), CARDS_SORTS);
  let cardsView = shared.gridViewValue(localStorage.getItem("tcg-collection-view"));

  // --- Seleção em massa (aba Cartas): toque marca/desmarca; barra fixa aplica
  // showcase/tag/venda a tudo de uma vez. Seleção por carta×variante (tiles). ---
  let bulkMode = false;
  const bulkSel = new Set(); // "cardId|variant"
  const bulkPairs = () => Array.from(bulkSel).map((k) => { const i = k.lastIndexOf("|"); return { cardId: k.slice(0, i), variant: k.slice(i + 1) }; });
  const bulkCardIds = () => unique(bulkPairs().map((p) => p.cardId));
  function setBulkMode(on) {
    bulkMode = on;
    if (!on) bulkSel.clear();
    if (elements.bulkBtn) {
      elements.bulkBtn.setAttribute("aria-pressed", String(on));
      // No span, não no botão: escrever no textContent do botão apagaria o ícone.
      (elements.bulkBtn.querySelector("span") || elements.bulkBtn).textContent = t(on ? "bulk.exit" : "bulk.enter");
      // No cartão-herói o botão é só ícone: a dica do hover acompanha o estado.
      elements.bulkBtn.title = t(on ? "bulk.exit" : "bulk.enter");
    }
    if (elements.grid) elements.grid.classList.toggle("bulk-mode", on);
    updateBulkBar();
  }
  function updateBulkBar() {
    let bar = document.getElementById("bulkBar");
    if (!bulkMode) { if (bar) bar.remove(); return; }
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "bulkBar";
      bar.className = "bulk-bar";
      document.body.appendChild(bar);
      // Delegação no próprio bar (sobrevive aos rebuilds do innerHTML).
      bar.addEventListener("change", (event) => {
        const f = event.target.closest("[data-bulk-folder]");
        if (f && f.value) {
          const fid = f.value === "__none__" ? null : f.value;
          bulkCardIds().forEach((id) => folders.assign(id, fid));
          f.value = "";
          render();
          return;
        }
      });
      bar.addEventListener("click", (event) => {
        if (event.target.closest("[data-bulk-done]")) { setBulkMode(false); render(); return; }
        if (event.target.closest("[data-bulk-sale]")) {
          const n = bulkAddToSale(bulkPairs());
          alert(t("bulk.saleDone", { n }));
        }
      });
    }
    const n = bulkSel.size;
    const dis = n ? "" : " disabled";
    const folderOpts = `<option value="">${escapeHtml(t("bulk.toFolder"))}</option><option value="__none__">${escapeHtml(t("folders.none"))}</option>`
      + folders.list().map((f) => `<option value="${escapeAttribute(f.id)}">${escapeHtml(f.name || t("folders.untitled"))}</option>`).join("");
    // O select de tag saiu da barra: tags viraram Listas e o assign pós-migração
    // era um buraco negro (ver comentário na caixa de tags do preview, acima).
    bar.innerHTML = `<strong class="bulk-count">${escapeHtml(tn("bulk.count", n))}</strong>
      <select data-bulk-folder${dis}>${folderOpts}</select>
      <button type="button" class="bulk-bar-btn" data-bulk-sale${dis}>${escapeHtml(t("bulk.sale"))}</button>
      <button type="button" class="bulk-bar-btn is-primary" data-bulk-done>${escapeHtml(t("bulk.done"))}</button>`;
  }
  // Escreve DIRETO na store de vendas (mesmo formato do createSalesStore da página
  // de Vendas: sales["cardId|variant|idx"], order, updatedAt). Todas as cópias da
  // variante entram, com condição real + preço de mercado (auto).
  function bulkAddToSale(pairs) {
    const KEY = "tcg-collector-collection-sales-v1";
    let data;
    try { data = JSON.parse(localStorage.getItem(KEY) || "null") || {}; } catch (e) { data = {}; }
    if (!data.sales || typeof data.sales !== "object") data.sales = {};
    if (!Array.isArray(data.order)) data.order = [];
    // Pastas de venda (2026-09-27): entra na 1ª pasta, a mesma regra que a
    // página de Vendas aplica a item sem pasta. Sem pasta nenhuma fica sem `g`
    // e a página cria "Minhas vendas" quando abrir.
    const pasta = Array.isArray(data.groups) && data.groups[0] ? data.groups[0].id : undefined;
    let added = 0;
    pairs.forEach(({ cardId, variant }) => {
      const card = cardsById.get(cardId);
      if (!card) return;
      const conds = [];
      owned.conditionBreakdown(cardId, variant).forEach(({ condition, quantity }) => { for (let i = 0; i < quantity; i++) conds.push(condition); });
      if (!conds.length) return;
      const mkt = shared.cardValue(card, variant, prices, shared.DEFAULT_CONDITION).value || 0;
      for (let i = 0; i < conds.length; i++) {
        const k = `${cardId}|${variant}|${i}`;
        if (data.sales[k]) continue;
        data.sales[k] = { cardId, variant, idx: i, price: mkt > 0 ? Math.round(mkt * 100) / 100 : 0, cond: conds[i], auto: true, g: pasta };
        data.order.push(k);
        added++;
      }
    });
    data.updatedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(data)); shared.marcaSuja(KEY); } catch (e) { shared.notifyStorageFull(); }
    return added;
  }

  // "release" (2026-09-21) = lançamento: o set pela data dele; artista e
  // personagem pela carta MAIS RECENTE que você tem deles (quem saiu carta
  // nova sobe). Mais novo primeiro.
  const GROUP_TABS = {
    pokemon: {
      getKey: (card) => especieDa(card).name || speciesName(card.name),
      detailType: "pokemon",
      defaultSort: "dex",
      sorts: ["dex", "name", "progress", "release"]
    },
    artists: {
      getKey: (card) => card.artist || "Artista desconhecido",
      detailType: "artist",
      defaultSort: "name",
      sorts: ["name", "progress", "release"]
    },
    sets: {
      getKey: (card) => card.set,
      detailType: "set",
      defaultSort: "name",
      sorts: ["name", "progress", "release"]
    }
  };
  // Visualização das abas de progresso: grade (padrão — 2026-09-22, o site
  // inteiro nasce em grade, desktop e celular; a pessoa troca se quiser),
  // lista (a linha de sempre) ou compacta. Chave própria: a das cartas tem
  // fichário, que aqui não existe.
  const GROUP_VIEWS = ["grid", "list", "compact"];
  let groupsView = "grid";
  try { const v = localStorage.getItem("tcg-collection-groups-view"); if (GROUP_VIEWS.includes(v)) groupsView = v; } catch (e) { /* ignora */ }

  const elements = {
    gameFilter: document.getElementById("gameFilter"),
    tabs: document.getElementById("collectionTabs"),
    groupsView: document.getElementById("groupsView"),
    groupsHeading: document.getElementById("groupsHeading"),
    sortChips: document.getElementById("sortChips"),
    groupList: document.getElementById("groupList"),
    groupsViewToggle: document.getElementById("groupsViewToggle"),
    groupsEmpty: document.getElementById("groupsEmpty"),
    cardsView: document.getElementById("cardsView"),
    grid: document.getElementById("cardGrid"),
    folderSections: document.getElementById("folderSections"),
    newFolderBtn: document.getElementById("newFolderBtn"),
    gradedAddBtn: document.getElementById("gradedAddBtn"),
    bulkBtn: document.getElementById("bulkSelectBtn"),
    tagsNewBtn: document.getElementById("tagsNewBtn"),
    heading: document.querySelector(".results-header h2"),
    dashProfile: document.getElementById("dashProfile"),
    empty: document.getElementById("emptyState"),
    search: document.getElementById("searchInput"),
    pokemonFilter: document.getElementById("pokemonFilter"),
    setFilter: document.getElementById("setFilter"),
    languageFilter: document.getElementById("languageFilter"),
    rarityFilter: document.getElementById("rarityFilter"),
    finishFilter: document.getElementById("finishFilter"),
    valueFilter: document.getElementById("valueFilter"),
    cardsSortSelect: document.getElementById("cardsSortSelect"),
    cardsViewToggle: document.getElementById("cardsViewToggle"),
    filtersBtn: document.getElementById("collectionFiltersBtn"),
    resultCount: document.getElementById("resultCount"),
    dashboard: document.getElementById("collectionDashboard"),
    dashCopies: document.getElementById("dashCopies"),
    dashDistinct: document.getElementById("dashDistinct"),
    dashSets: document.getElementById("dashSets"),
    dashValue: document.getElementById("dashValue"),
    dashRarity: document.getElementById("dashRarity"),
    dashType: document.getElementById("dashType"),
    dashTopList: document.getElementById("dashTopList"),
    dashDist: document.getElementById("dashDist"),
    dashRegion: document.getElementById("dashRegion"),
    dashFoldersCard: document.getElementById("dashFoldersCard"),
    dashFolders: document.getElementById("dashFolders"),
    dashCarouselTrack: document.getElementById("dashCarouselTrack"),
    dashCarouselPrev: document.getElementById("dashCarouselPrev"),
    dashCarouselNext: document.getElementById("dashCarouselNext")
  };

  // Atualiza as setas do carrossel da dashboard (definido em initCarousel).
  let updateCarousel = function () {};

  const pager = shared.createPager({ grid: elements.grid, pageSize: 60 });
  // Fichário (2026-09-16, pedido do Fernando): o mesmo modo da página de set
  // (src/binder-view.js), na grade plana (Toda Coleção, Graded) e na grade de
  // um showcase aberto / do "Sem coleção". `root` é a área toda das cartas
  // porque a grade do showcase vive em folderSections, não em `grid`.
  const binderView = window.TCGBinderView.createBinderView({ root: elements.cardsView, grid: elements.grid, storageKey: "tcg-collection-binder-pockets" });

  const preview = shared.createCardPreview({
    getCard: (cardId) => cardsById.get(cardId),
    store: owned,
    prices,
    wishlist,
    // Mover cópia pra outro idioma (painel de idioma do popup) cria um tile que
    // a grade não tinha: aí redesenha inteira, em vez do refresh in-place.
    onOwnedChange: (o) => (o && o.reflow ? render() : refreshOwnershipCards()),
    // Carta do outro idioma que o popup buscou (ver ensureSibling no shared):
    // entra no catálogo da página pra o tile dela existir depois do "mover".
    onSiblingCards: (lista) => lista.forEach((card) => {
      if (cardsById.has(card.id)) return;
      card.game = "pokemon";
      cards.push(card);
      cardsById.set(card.id, card);
      cardGameMap.set(card.id, "pokemon");
    }),
    // "+ Graded" dentro do card. Passa o MESMO store da página (gradedStore) —
    // criar outro no preview sobrescreveria o blob, porque cada instância grava
    // a cópia que tem em memória. Sem store (graded-ui não carregado), nada é
    // passado e o botão não aparece.
    graded: gradedStore ? {
      add: (cardId, variant, company, grade) => gradedStore.add(cardId, variant, company, grade, cardGameMap.get(cardId)),
      countOf: (cardId, variant) => gradedStore.countOf(cardId, variant),
      onChange: () => { renderCards(); renderDashboard(); }
    } : null,
    // Seletor de pasta dentro do preview (atribui a carta a uma pasta).
    folders: {
      list: () => folders.list(),
      currentOf: (cardId) => folders.folderOf(cardId),
      onChange: (cardId, folderId) => { folders.assign(cardId, folderId); renderDashboard(); renderCards(); }
    }
    // A caixa de tags do preview FOI REMOVIDA de propósito: tags viraram Listas
    // (migrateTagsToLists) e a migração é one-shot por tag — marcar uma tag já
    // migrada aqui gravava no blob legado e não aparecia em lugar NENHUM (nem na
    // Lista, nem no perfil público, nem na aba Tags, que hoje é só um aviso).
    // Organização de carta no preview agora é pasta (acima) e "+ Lista" no tile.
  });

  // ?s=<id>: visualização pública (somente leitura) de uma coleção compartilhada.
  // Os dados vêm desnormalizados no share, então não precisa carregar o catálogo.
  const collParams = new URLSearchParams(window.location.search);
  const shareId = collParams.get("s");
  // Perfil público: o handle vem do caminho /users/<handle> (servido aqui via
  // _redirects 200) ou, como fallback, de ?u=<handle> (links diretos).
  const profileHandle = (location.pathname.match(/\/users\/([a-z0-9_]{1,24})/i) || [])[1] || collParams.get("u");

  if (shareId) {
    shared.loadFxRates().then(() => renderSharedCollection(shareId));
  } else if (profileHandle) {
    shared.loadFxRates().then(() => renderPublicProfile(profileHandle));
  } else {
    // Coleção unificada: carrega as cartas que você tem dos DOIS jogos (cada uma
    // marcada com card.game) e mescla. Cada jogo lê só os seus ids.
    // Liga os controles JÁ (filtro de jogo, abas, busca) — independem do catálogo.
    // Assim os botões nunca ficam "mortos" se o carregamento demorar/falhar.
    bindEvents();
    // Barra de stats fixa: o CSS gruda o #collectionDashboard logo abaixo do
    // header via --header-h (a altura real varia por breakpoint/idioma).
    const appHeader = document.querySelector(".app-header");
    if (appHeader) {
      const syncHeaderH = () =>
        document.documentElement.style.setProperty("--header-h", `${appHeader.offsetHeight}px`);
      syncHeaderH();
      window.addEventListener("load", syncHeaderH);
      window.addEventListener("resize", shared.debounce(syncHeaderH, 150));
    }
    // Skeletons na grade de cartas enquanto os chunks dos jogos baixam (só se
    // há algo pra carregar — coleção vazia mostra o onboarding direto).
    if (elements.grid && shared.GAME_SLUGS.some((g) => ownedByGame[g].knownCardIds().length)) {
      shared.showSkeletons(elements.grid, "card", 8);
    }
    // Filtro de jogo só com os jogos em que há carta marcada — quem coleciona
    // só Pokémon não precisa ver 12 chips (e o filtro some de vez com 1 jogo).
    // Roda aqui, antes dos catálogos: a posse vem do localStorage, não da rede.
    shared.setGameFilterScope(shared.GAME_SLUGS.filter((g) => ownedByGame[g].size > 0));
    // ?filter=<jogo>: o chip do Hub abre a Coleção já no jogo clicado, e o
    // refresh não perde o filtro. Aplicado ANTES do primeiro render.
    // ?filter=vintage (o tile do Hub): o chip só nasce quando o catálogo chega
    // e confirma que há carta vintage — até lá o filtro já vale na grade.
    const filtroPedido = shared.gameFilterFromUrl();
    if (filtroPedido && (filtroPedido === shared.VINTAGE_FILTER
      || (ownedByGame[filtroPedido] && ownedByGame[filtroPedido].size > 0))) {
      gameFilter = filtroPedido;
      shared.markGameFilterChip(filtroPedido);
    }
    // loadOwnedFast: pede à BORDA (/api/collection) só as cartas que você tem —
    // sem baixar os chunks INTEIROS dos sets nem o índice inteiro do jogo (2,86 MB
    // no Magic), que era o que fazia a Coleção demorar e esquentar o celular. As
    // cartas já vêm com setId, então nem o setIdForCard O(n²) roda. É o mesmo
    // caminho que o Portfólio e o Dashboard já usam. Se a borda estiver fora, cai
    // sozinho no caminho de chunks de sempre (viaApi=false), sem o usuário notar.
    const gamesComCarta = shared.GAME_SLUGS.filter((g) => ownedByGame[g].size > 0);
    // Cópia guardada (2026-11-27, src/colecao-guardada.js): `recebe` roda duas
    // vezes. Primeiro com a ÚLTIMA resposta da borda, que está no aparelho
    // (`result.guardado`): as cartas vão pra tela sem esperar a rede. Depois
    // com a resposta de agora; se ela veio igual à cópia (`repetido`), nada é
    // redesenhado. Só a resposta da rede grava o ponto do dia e republica o
    // perfil: a cópia pode ter o preço de ontem.
    let primeira = true;      // botões e filtros ligam uma vez só
    let confirmado = false;   // só com a carga completa desta abertura
    let indicesPedidos = false;
    let abriuDaUrl = false;
    const recebe = (result, repetido) => {
      if (!repetido) {
        cards = result.cards;
        cards.forEach((card) => cardGameMap.set(card.id, card.game));
        cardsById = new Map(cards.map((card) => [card.id, card]));
        Object.keys(ownedByGame).forEach((g) =>
          ownedByGame[g].migrateLegacy((cardId) => shared.defaultVariant(cardsById.get(cardId))));
        // Chip "Vintage": só com o catálogo na mão dá pra saber se alguma carta
        // sua é vintage (flag/prefixo/ano). Reconstrói a fileira com o chip no
        // fim e remarca o ativo (que pode ser o próprio vintage, vindo da URL).
        // cardMatchesGameFilter e não isVintageCard: com o controle dos pais
        // ligado, o vintage de um jogo escondido não acende o chip.
        if (cards.some((card) => owned.has(card.id) && shared.cardMatchesGameFilter(card, shared.VINTAGE_FILTER))) {
          shared.setGameFilterScope(gamesComCarta, { vintage: true });
          shared.markGameFilterChip(gameFilter);
        }
        if (primeira) {
          hydrateFilters();
          bindShareButton();
          bindExportButton();
        } else {
          // Segunda passada com carta nova: só as opções dos filtros, sem
          // repor o idioma padrão por cima do que a pessoa já escolheu.
          refreshFilters();
        }
        primeira = false;
      }
      confirmado = !result.guardado && !result.parcial;
      if (confirmado && result.viaApi) gradedStore?.confirmaJogos(result.cards);
      // Ponto do dia no histórico do Portfólio (mesmo motivo do Hub: quem vive
      // na Coleção não deixa mais buraco no gráfico). Sobre `cards` — a lista
      // INTEIRA, não o ownedCards() da tela: aquele já vem filtrado pelo chip
      // de jogo, e gravar por ele zeraria os outros jogos no dia. `wish` fica
      // de fora aqui: a tela não carrega as cartas desejadas.
      // `parcial`: a carga veio incompleta (borda devolveu menos carta que o
      // pedido, ou — no caminho de chunks — um jogo/chunk falhou), então este
      // total está subestimado — gravá-lo marcaria uma queda que não houve.
      // priced/copies: cobertura de preços, pra guarda de queda falsa do
      // recordValueSnapshot (o furo que o `parcial` não vê: carta que veio
      // sem cotação).
      if (!result.parcial) {
        const valores = window.TCGGuardada.valoresPorJogo(cards, owned, prices, gameOf);
        shared.recordValueSnapshot(Object.fromEntries(valores.map(({ g, ...valor }) => [g, valor])));
      }
      if (result.viaApi) {
        // Cartas na tela JÁ; os denominadores de progresso (X/Y por set/artista)
        // vêm das FATIAS de índice em 2º plano — sem esse índice, totalsForTab
        // cai no total das cartas carregadas (número válido, só sem o "de Y").
        if (!repetido) render();
        if (confirmado) shared.publishProfile(cards, owned, prices);
        if (!indicesPedidos) {
          indicesPedidos = true;
          loadCollectionIndexes(gamesComCarta).then((byGame) => {
            indexes = mergeIndexes(byGame);
            render();
            // Agora com os totais no payload. Se a rede ainda não respondeu,
            // quem publica é a passada dela (o índice já vai estar aqui).
            if (confirmado) shared.publishProfile(cards, owned, prices);
          });
        }
      } else {
        // Fallback (borda fora): o caminho de chunks já trouxe o índice inteiro.
        indexes = mergeIndexes(result.indexesByGame);
        render();
        if (confirmado) shared.publishProfile(cards, owned, prices);
      }
      // ?card=<id>: reabre o popup da carta. A Coleção ESTAMPAVA o param (todo
      // popup faz) e nunca o lia — então nem o próprio dono reabria a carta
      // dando F5. Carta que não é sua não chega aqui: o rescueSharedCard do
      // shared.js já a mandou pra página canônica antes desta página montar.
      // Uma vez só: a carta que a cópia não tinha abre na passada da rede.
      if (!abriuDaUrl) abriuDaUrl = preview.openFromUrl();
    };
    window.TCGGuardada.carrega(shared.collectionLoadIds(ownedByGame), "colecao", recebe, shared.loadFxRates())
      .then((resultado) => {
        if (!resultado || resultado.parcial) document.getElementById("collectionPartial").hidden = false;
      })
      .catch((error) => {
        shared.mostraErroDeCatalogo(elements.groupsEmpty, error);
        elements.groupsEmpty.hidden = false;
      });
  }

  function inGameFilter(card) {
    return shared.cardMatchesGameFilter(card, gameFilter); // "all" | jogo | "vintage"
  }

  function ownedCards() {
    return cards.filter((card) => inGameFilter(card) && owned.has(card.id));
  }

  function hydrateFilters() {
    refreshFilters();
    applyCardLangDefault(elements.languageFilter);
    // Rótulos da faixa de valor com o símbolo da moeda atual (R$/$/€…).
    if (elements.valueFilter) {
      const sym = shared.currencySymbol();
      const labels = { "0-10": `≤ ${sym} 10`, "10-50": `${sym} 10–50`, "50-200": `${sym} 50–200`, "200-": `${sym} 200+` };
      Array.from(elements.valueFilter.options).forEach((o) => { if (labels[o.value]) o.textContent = labels[o.value]; });
    }
  }

  // Reconstrói um <select> de filtro mantendo a 1ª opção ("Todos") e preservando
  // a seleção atual se ela ainda existir no novo conjunto.
  function fillFilter(select, values, formatLabel) {
    if (!select) return;
    const prev = select.value;
    while (select.options.length > 1) select.remove(1); // tira tudo menos "Todos/Todas"
    addOptions(select, values, formatLabel);
    select.value = values.includes(prev) ? prev : "";
  }

  // Os filtros (Pokémon, Set, Idioma, Raridade) seguem o filtro de jogo: só
  // Pokémon, só Lorcana, ou os dois no "Todos". ownedCards() já respeita o
  // gameFilter, então é só reconstruir a partir dele ao trocar de jogo.
  function refreshFilters() {
    const myCards = ownedCards();
    fillFilter(elements.pokemonFilter, unique(myCards.map((card) => card.pokemonName || speciesName(card.name))));
    fillFilter(elements.setFilter, unique(myCards.map((card) => card.set)));
    fillFilter(elements.languageFilter, unique(myCards.map((card) => shared.normalizeCardLanguage(card.language))), (value) => langOptionLabel(value));
    // Raridade pelo nome do jogo (o N do Naruto é "Normal") e acabamento só das
    // versões que você TEM — a régua do capsula.js, a mesma das outras grades.
    fillFilter(elements.rarityFilter, capsula.opcoesRaridade(myCards), capsula.rotuloRaridade);
    const meusPares = shared.cardVariantPairs(myCards).filter(({ card, variant }) => owned.variantTotal(card.id, variant) > 0);
    fillFilter(elements.finishFilter, capsula.opcoesAcabamento(meusPares, gameFilter));
    aplicaSetDaUrl();
  }

  // ?set=<nome> na URL: o detalhamento "Por set" do Portfólio manda pra cá com
  // o set já escolhido — antes a linha era um número morto e a pessoa tinha que
  // reencontrar o set no <select>. Roda depois de preencher o filtro (a opção
  // precisa existir) e uma vez só, pra não reimpor o set a cada troca de aba.
  let setDaUrlAplicado = false;
  function aplicaSetDaUrl() {
    if (setDaUrlAplicado || !elements.setFilter) return;
    const alvo = collParams.get("set");
    if (!alvo) { setDaUrlAplicado = true; return; }
    const existe = Array.from(elements.setFilter.options).some((o) => o.value === alvo);
    if (!existe) return; // o catálogo ainda não trouxe esse set: tenta no próximo refresh
    setDaUrlAplicado = true;
    elements.setFilter.value = alvo;
  }

  // Rótulo do filtro de idioma com a bandeirinha (emoji) antes do nome.
  function langOptionLabel(value) {
    const emoji = shared.cardFlagEmoji(value);
    return (emoji ? emoji + " " : "") + shared.cardLanguageLabel(value);
  }

  // O 1º filtro agrupa por espécie (Pokémon) / personagem (Lorcana): o rótulo
  // acompanha o jogo selecionado.
  function updatePokemonFilterLabel() {
    const label = document.querySelector('label[for="pokemonFilter"]');
    if (label) label.textContent = gameFilter !== "pokemon" && gameFilter !== "all" ? t("toolbar.characters") : t("toolbar.pokemon");
  }

  // Aplica o idioma de carta preferido como valor inicial do filtro de idioma,
  // se esse idioma estiver entre as opções (senão fica em "Todos").
  function applyCardLangDefault(select) {
    const pref = shared.getCardLang();
    if (pref !== "all" && Array.from(select.options).some((option) => option.value === pref)) {
      select.value = pref;
    }
  }

  // Celular: o "Selecionar" sai do cartão-herói e vai pra linha do título
  // "Minhas Cartas", ao lado do Filtros (2026-09-10) — no cartão ele ocupava
  // uma faixa inteira só pra ele, e a linha da identidade ganhou o valor de
  // mercado no lugar. MOVE o botão (não clona): o listener e o elements.bulkBtn
  // continuam valendo, e o render() segue escondendo-o fora da aba Cartas.
  // Mesmo corte (720px) do bloco mobile do cartão-herói no CSS.
  function initBulkBtnPlacement() {
    const btn = elements.bulkBtn;
    const row = document.querySelector("#cardsView .results-actions");
    if (!btn || !row) return;
    const casa = btn.parentElement;
    const irmao = btn.nextElementSibling;
    const mq = window.matchMedia("(max-width: 720px)");
    const aplicar = () => {
      if (mq.matches && btn.parentElement !== row) row.insertBefore(btn, row.firstChild);
      else if (!mq.matches && btn.parentElement === row) casa.insertBefore(btn, irmao);
    };
    aplicar();
    mq.addEventListener("change", aplicar);
  }

  // Desktop (2026-11-24, pedido do Fernando): a faixa de chips de jogo acima do
  // resumo saiu — com 10+ jogos ela era uma linha inteira só de filtro. O
  // filtro vira o MESMO dropdown do celular (o select espelho do shared.js) e
  // mora no rodapé do cartão-herói, no lugar onde ficava o "Selecionar" (que
  // virou ícone ao lado do Exportar/Compartilhar). Move o embrulho .chip-scroll
  // INTEIRO: dentro dele estão os chips (escondidos, seguem sendo a fonte da
  // verdade e recebem o clique) e o select irmão, que o syncGameFilterSelect
  // reencontra por nextElementSibling. No celular (≤600px, o corte do bloco
  // mobile que troca chips por select) ele volta pra faixa do topo, ao lado do
  // select das abas. A faixa sem o filtro fica só com o select das abas, que
  // é coisa do celular: a classe coll-toolbar-vazia a esconde no desktop.
  function initGamePickPlacement() {
    const box = elements.gameFilter;
    const acoes = document.querySelector("#collectionDashboard .collection-toolbar-actions");
    const peca = box && box.closest(".chip-scroll");
    const faixa = peca && peca.parentElement;
    if (!acoes || !peca || !faixa) return;
    const mq = window.matchMedia("(max-width: 600px)");
    const aplicar = () => {
      const noCartao = !mq.matches;
      if (noCartao && peca.parentElement !== acoes) acoes.insertBefore(peca, acoes.firstChild);
      else if (!noCartao && peca.parentElement !== faixa) faixa.insertBefore(peca, faixa.firstChild);
      faixa.classList.toggle("coll-toolbar-vazia", noCartao);
    };
    aplicar();
    mq.addEventListener("change", aplicar);
  }

  function bindEvents() {
    initBulkBtnPlacement();
    initGamePickPlacement();
    if (elements.cardsSortSelect) {
      elements.cardsSortSelect.value = cardsSort;
      elements.cardsSortSelect.addEventListener("change", () => {
        cardsSort = elements.cardsSortSelect.value;
        localStorage.setItem("tcg-collection-sort", cardsSort);
        render({ resetCount: true });
      });
    }
    if (elements.cardsViewToggle) {
      applyCardsView();
      elements.cardsViewToggle.addEventListener("click", (event) => {
        const button = event.target.closest("[data-grid-view]");
        if (!button) return;
        // Compacto muda o HTML do tile (sem <img>), não só a classe da grade:
        // entrar ou sair dele exige reconstruir a grade. grid<->lista é só CSS.
        // O fichário monta a grade do seu jeito (páginas), então entrar, sair
        // e trocar o nº de bolsos (clique com o modo já ativo) também reconstroem.
        const eraCompacto = cardsView === "compact";
        const eraBinder = cardsView === "binder";
        const querBinder = button.dataset.gridView === "binder";
        if (querBinder && eraBinder) binderView.cycle();
        cardsView = shared.gridViewValue(button.dataset.gridView);
        localStorage.setItem("tcg-collection-view", cardsView);
        const virouCompacto = cardsView === "compact";
        applyCardsView();
        if (eraCompacto !== virouCompacto || eraBinder || querBinder) renderCards();
      });
    }
    // Barra de filtros recolhível: o botão vive no cartão-herói e vale em
    // QUALQUER largura (no resto do site o colapso é só mobile, via
    // initFilterToggle do shared.js — aqui a barra tem data-own-toggle).
    // Mesma chave de preferência: quem abre costuma querer manter aberto.
    if (elements.filtersBtn) {
      const bar = document.getElementById("collectionFilters");
      let filtersOpen = false;
      try { filtersOpen = localStorage.getItem("tcg-collector-filters-open") === "1"; } catch (e) { /* ignora */ }
      const paintFilters = () => {
        if (bar) bar.classList.toggle("is-collapsed", !filtersOpen);
        elements.filtersBtn.setAttribute("aria-expanded", String(filtersOpen));
      };
      elements.filtersBtn.addEventListener("click", () => {
        filtersOpen = !filtersOpen;
        try { localStorage.setItem("tcg-collector-filters-open", filtersOpen ? "1" : "0"); } catch (e) { /* ignora */ }
        paintFilters();
      });
      paintFilters();
    }

    elements.gameFilter.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-game-filter]");
      if (!chip || chip.dataset.gameFilter === gameFilter) return;
      gameFilter = chip.dataset.gameFilter;
      Array.from(elements.gameFilter.children).forEach((node) => {
        node.setAttribute("aria-pressed", node === chip ? "true" : "false");
      });
      shared.stampGameFilter(gameFilter); // sobrevive ao refresh e ao compartilhamento
      refreshFilters(); // Pokémon/Set/Idioma/Raridade do jogo escolhido (todos no "Todos")
      render({ resetCount: true });
    });

    // No celular a fileira de abas rola: o hint marca em qual ponta ela está e
    // o CSS desbota o lado que ainda tem aba (.collection-tabs[data-scroll]) —
    // o mesmo aviso da subnav do Explorar, senão "Cartas Graded" parecia a última.
    shared.initSubnavScrollHint(elements.tabs);
    initTabsSelect();

    elements.tabs.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-tab]");
      if (!chip || chip.dataset.tab === activeTab) return;
      activeTab = chip.dataset.tab;
      if (GROUP_TABS[activeTab]) {
        sortMode = GROUP_TABS[activeTab].defaultSort;
      }
      Array.from(elements.tabs.children).forEach((node) => {
        if (node.dataset && node.dataset.tab) node.setAttribute("aria-pressed", node === chip ? "true" : "false");
      });
      render();
    });

    // Abrir uma aba específica via ?tab= (ex.: voltar da página Graded p/ "Coleções").
    const wantTab = collParams.get("tab");
    const VALID_TABS = ["cards", "folders", "tags", "graded", "pokemon", "artists", "sets"];
    if (wantTab && VALID_TABS.includes(wantTab) && wantTab !== activeTab) {
      activeTab = wantTab;
      if (GROUP_TABS[activeTab]) sortMode = GROUP_TABS[activeTab].defaultSort;
      Array.from(elements.tabs.children).forEach((node) => {
        if (node.dataset && node.dataset.tab) node.setAttribute("aria-pressed", String(node.dataset.tab === activeTab));
      });
    }

    elements.sortChips.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-sort]");
      if (!chip) return;
      sortMode = chip.dataset.sort;
      render();
    });
    if (elements.groupsViewToggle) {
      elements.groupsViewToggle.addEventListener("click", (event) => {
        const btn = event.target.closest("[data-groups-view]");
        if (!btn || !GROUP_VIEWS.includes(btn.dataset.groupsView)) return;
        groupsView = btn.dataset.groupsView;
        try { localStorage.setItem("tcg-collection-groups-view", groupsView); } catch (e) { /* ignora */ }
        render(); // a arte muda com o modo (logo do set na grade), então refaz as linhas
      });
    }

    const applyFilters = () => render({ resetCount: true });
    elements.search.addEventListener("input", debounce(applyFilters, 200));
    [elements.pokemonFilter, elements.setFilter, elements.languageFilter, elements.rarityFilter, elements.finishFilter, elements.valueFilter].forEach((element) => {
      if (element) element.addEventListener("input", applyFilters);
    });

    // Cliques nos tiles: vale pra grade plana (#cardGrid) E pras seções de pasta.
    const handleTileClick = (event) => {
      // Modo SELEÇÃO: o toque marca/desmarca o tile (nada de preview/ações).
      if (bulkMode && activeTab === "cards") {
        const tile = event.target.closest(".card-tile");
        if (tile && !tile.classList.contains("graded-tile") && tile.dataset.tileCardId) {
          event.preventDefault();
          const k = `${tile.dataset.tileCardId}|${tile.dataset.tileVariant || ""}`;
          if (bulkSel.has(k)) bulkSel.delete(k); else bulkSel.add(k);
          tile.classList.toggle("bulk-selected", bulkSel.has(k));
          updateBulkBar();
        }
        return;
      }
      // Modo "trocar capa": clicar numa carta da coleção a define como capa.
      if (coverPickId) {
        const sec = event.target.closest("[data-folder-id]");
        const tile = event.target.closest(".card-tile");
        if (sec && tile && sec.dataset.folderId === coverPickId) {
          // O nome do set na cápsula é link: escolhendo capa, o toque nele
          // escolhe a carta, não sai da página.
          event.preventDefault();
          folders.setCover(coverPickId, tile.dataset.tileCardId);
          coverPickId = null;
          renderCards();
          return;
        }
      }
      // Botão "Coleções" do tile: abre o menu pra atribuir a carta a uma coleção.
      const folderBtn = event.target.closest("[data-folder-card-id]");
      if (folderBtn) { openTileFolderMenu(folderBtn, folderBtn.dataset.folderCardId); return; }
      const imageButton = event.target.closest("[data-preview-card-id]");
      if (imageButton) {
        const co = imageButton.dataset.gradedCompany;
        preview.open(imageButton.dataset.previewCardId, imageButton.dataset.previewVariant, co ? { graded: { company: co, grade: imageButton.dataset.gradedGrade, pristine: imageButton.dataset.gradedPristine === "1" } } : undefined);
        return;
      }
      if (shared.handleWantTileClick(event, wishlist)) {
        refreshOwnershipCards();
        return;
      }
      // O − tira uma cópia (antes do +, senão o clique cairia no quick-add).
      if (shared.handleRemoveOneTileClick(event, owned)) {
        refreshOwnershipCards();
        renderDashboard();
        return;
      }
      // Quick-add: o "+" soma +1 a cada clique e pisca "✓ Adicionada!" por 2s,
      // pra cadastrar várias cópias sem abrir o card (igual ao Explorar).
      const addButton = shared.handleAddTileClick(event, owned, wishlist);
      if (addButton) {
        refreshOwnershipCards();
        renderDashboard();
        shared.flashTileAdded(addButton, owned);
      }
    };
    elements.grid.addEventListener("click", handleTileClick);
    elements.folderSections.addEventListener("click", handleTileClick);

    // --- Pastas: criar / colapsar / renomear / mover / excluir / compartilhar ---
    if (elements.newFolderBtn) elements.newFolderBtn.addEventListener("click", () => {
      const f = folders.create("");
      render();
      const input = elements.folderSections.querySelector(`[data-folder-id="${f.id}"] [data-folder-rename]`);
      if (input) input.focus();
    });

    elements.folderSections.addEventListener("click", (event) => {
      const section = event.target.closest("[data-folder-id]");
      const fid = section && section.dataset.folderId;
      const moveTile = event.target.closest("[data-tile-move]");
      if (moveTile) {
        const tile = moveTile.closest(".card-tile");
        if (tile && section) moveCardInFolder(section, tile.dataset.tileCardId, Number(moveTile.dataset.tileMove));
        return;
      }
      const starBtn = event.target.closest("[data-folder-star]");
      if (starBtn) {
        if (fid) {
          const n = Number(starBtn.dataset.folderStar);
          const cur = (folders.get(fid) || {}).stars || 0;
          folders.setStars(fid, n === cur ? n - 1 : n); // clicar a estrela atual zera (toggle)
          renderCards();
        }
        return;
      }
      const menuBtn = event.target.closest("[data-folder-menu]");
      if (menuBtn) {
        const open = !section.classList.contains("is-menu-open");
        closeFolderMenus();
        if (open) { section.classList.add("is-menu-open"); menuBtn.setAttribute("aria-expanded", "true"); }
        return;
      }
      if (event.target.closest("[data-folder-cover]")) {
        if (fid) {
          // Do card fechado (menu "⋯"): abre o showcase JÁ no modo de escolher capa.
          if (section.classList.contains("is-collapsed")) { openFolderId = fid; coverPickId = fid; }
          else coverPickId = coverPickId === fid ? null : fid;
          renderCards();
        }
        return;
      }
      if (event.target.closest("[data-folder-collapse]")) { if (fid) { openFolderId = fid; coverPickId = null; renderCards(); } return; }
      if (event.target.closest("[data-folder-back]")) { openFolderId = null; coverPickId = null; renderCards(); return; }
      const moveBtn = event.target.closest("[data-folder-move]");
      if (moveBtn) { if (fid) { folders.move(fid, Number(moveBtn.dataset.folderMove)); renderCards(); } return; }
      if (event.target.closest("[data-folder-delete]")) { if (fid) { const restore = shared.snapshotKeys(["tcg-collector-collection-folders-v1"]); folders.remove(fid); render(); shared.toastUndo(t("undo.folderDeleted"), restore); } return; }
      if (event.target.closest("[data-folder-share]")) { if (fid) shareFolder(fid, event.target.closest("[data-folder-share]")); return; }
    });

    // Renomear: salva ao sair do campo (blur) ou Enter; atualiza o dashboard.
    elements.folderSections.addEventListener("change", (event) => {
      const input = event.target.closest("[data-folder-rename]");
      if (!input) return;
      const section = input.closest("[data-folder-id]");
      if (section) { folders.rename(section.dataset.folderId, input.value.trim()); renderDashboard(); }
    });
    elements.folderSections.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target.closest("[data-folder-rename]")) event.target.blur();
    });

    // O "Nova tag" NÃO ganha listener: a aba Tags é só o aviso da migração e
    // criar tag nova aqui alimentaria o blob legado (buraco negro pós-migração).
    // Graded na própria aba: "+ Adicionar graded" abre o MESMO picker da página
    // dedicada, e os tiles editáveis usam os eventos do módulo compartilhado.
    if (elements.gradedAddBtn) elements.gradedAddBtn.addEventListener("click", () => { if (window.TCGGradedUI) window.TCGGradedUI.openPicker(gradedUiCtx()); });
    if (window.TCGGradedUI) window.TCGGradedUI.bindGridEvents(gradedUiCtx(), elements.grid);

    // Fecha menus/popovers ao clicar fora ou apertar Esc.
    document.addEventListener("click", (event) => {
      if (tileFolderMenu && !event.target.closest(".tile-folder-menu") && !event.target.closest("[data-folder-card-id]")) closeTileFolderMenu();
      if (!event.target.closest("[data-folder-menu]")) closeFolderMenus();
    });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape") { closeTileFolderMenu(); closeFolderMenus(); } });
    // Outra aba mexeu na coleção (ou uma gravação falhou e o store voltou ao
    // disco): atualiza posse in-place (carta nova de outra aba entra no reload —
    // o catálogo desta página só tem o que você já tinha marcado).
    document.addEventListener("sleevu:data-rehydrated", () => refreshOwnershipCards());

    if (elements.bulkBtn) elements.bulkBtn.addEventListener("click", () => { setBulkMode(!bulkMode); if (!bulkMode) render(); });

    bindFolderDrag();
    bindCollectionDrag();
    setupDragAutoScroll();
    initCarousel();
  }

  // Ao arrastar uma carta/coleção, rolar a página sozinha quando o cursor chega
  // perto do topo/base da janela — assim dá pra pegar uma carta lá embaixo e levar
  // pra um showcase lá em cima. A roda do mouse também rola durante o arraste.
  function setupDragAutoScroll() {
    const EDGE = 100;      // zona (px) junto à borda que dispara o scroll
    const MAX_SPEED = 17;  // px por tick (~16ms) na borda extrema
    let pointerY = 0, timer = 0, dragging = false;
    const tick = () => {
      const h = window.innerHeight;
      let dy = 0;
      if (pointerY < EDGE) dy = -MAX_SPEED * (1 - Math.max(0, pointerY) / EDGE);
      else if (pointerY > h - EDGE) dy = MAX_SPEED * (1 - Math.max(0, h - pointerY) / EDGE);
      if (dy) window.scrollBy(0, dy);
    };
    // setInterval (não rAF): roda mesmo se o rAF estiver throttled; o arraste só
    // acontece com a aba visível, então não há desperdício em background.
    const start = () => { if (!dragging) { dragging = true; if (!timer) timer = setInterval(tick, 16); } };
    const stop = () => { dragging = false; if (timer) { clearInterval(timer); timer = 0; } };
    document.addEventListener("dragstart", (e) => { if (e.target.closest && e.target.closest(".card-tile, .coll-card")) start(); });
    document.addEventListener("dragover", (e) => { pointerY = e.clientY; }, { passive: true });
    document.addEventListener("dragend", stop);
    document.addEventListener("drop", stop);
    // Durante o DnD nativo a roda às vezes não rola; rola na mão enquanto arrasta.
    window.addEventListener("wheel", (e) => { if (dragging) window.scrollBy(0, e.deltaY); }, { passive: true });
  }

  // Carrossel das distribuições: setas rolam o track por ~1 card; as setas
  // somem nas pontas (e quando não há overflow, ex.: sem pasta = 2 cards = sem
  // rolagem). updateCarousel é chamado também ao fim de cada renderDashboard.
  function initCarousel() {
    const track = elements.dashCarouselTrack;
    if (!track) return;
    const step = () => { const card = track.querySelector(".dash-card:not([hidden])"); return card ? card.offsetWidth + 14 : 220; };
    // Rola por ~1 card (scrollLeft direto, salto instantâneo). Evita
    // scroll-behavior:smooth/scrollBy({behavior:"smooth"}) de propósito: o
    // headless do preview os ignora (vira no-op) e o salto direto funciona igual
    // em todo lugar.
    const scrollCards = (delta) => {
      track.scrollLeft = Math.max(0, Math.min(track.scrollLeft + delta, track.scrollWidth - track.clientWidth));
      updateCarousel();
    };
    if (elements.dashCarouselNext) elements.dashCarouselNext.addEventListener("click", () => scrollCards(step()));
    if (elements.dashCarouselPrev) elements.dashCarouselPrev.addEventListener("click", () => scrollCards(-step()));
    updateCarousel = function () {
      const maxScroll = track.scrollWidth - track.clientWidth - 2;
      if (elements.dashCarouselPrev) elements.dashCarouselPrev.hidden = track.scrollLeft <= 2;
      if (elements.dashCarouselNext) elements.dashCarouselNext.hidden = maxScroll <= 0 || track.scrollLeft >= maxScroll;
    };
    track.addEventListener("scroll", updateCarousel);
    window.addEventListener("resize", updateCarousel);
    updateCarousel();
  }

  // CELULAR (2026-09-20): as abas (Coleção/Showcase/Graded/…) viram um <select>
  // ao lado do select de jogo, na MESMA linha, acima dos cartões do resumo —
  // a fileira de abas rolando no meio da página custava uma faixa e as cartas
  // chegavam tarde. Mesmo molde do syncGameFilterSelect (shared.js): o select
  // não guarda estado; ao mudar, clica na aba equivalente e as abas seguem
  // sendo a única fonte da verdade (o CSS ≤600px só as esconde). O observer
  // mantém as opções em dia: troca de idioma, rótulo Pokémon/Personagens
  // (syncGameTabs), aba ativa e o `hidden` do modo compartilhado. Mora dentro
  // da .collection-toolbar, que é quem some na tela compartilhada.
  function initTabsSelect() {
    const toolbar = document.querySelector(".collection-toolbar");
    if (!toolbar || toolbar.querySelector(".collection-tabs-select")) return;
    const sel = document.createElement("select");
    sel.className = "collection-tabs-select";
    sel.setAttribute("aria-label", t("aria.collectionViews"));
    sel.addEventListener("change", () => {
      const alvo = [...elements.tabs.querySelectorAll("[data-tab]")].find((b) => b.dataset.tab === sel.value);
      if (alvo) alvo.click();
    });
    toolbar.appendChild(sel);
    toolbar.classList.add("has-tabs-select");
    const sync = () => {
      const tabs = [...elements.tabs.querySelectorAll("[data-tab]")].filter((b) => !b.hidden);
      sel.hidden = elements.tabs.hidden || tabs.length < 2;
      sel.innerHTML = tabs.map((b) =>
        `<option value="${escapeAttribute(b.dataset.tab)}">${escapeHtml(b.textContent.trim())}</option>`).join("");
      const ativa = tabs.find((b) => b.getAttribute("aria-pressed") === "true");
      sel.value = ativa ? ativa.dataset.tab : activeTab;
    };
    sync();
    new MutationObserver(sync).observe(elements.tabs, {
      childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["aria-pressed", "hidden"]
    });
  }

  // Aba "Pokémon"/"Personagens" (agrupa por espécie/personagem) segue o filtro
  // de jogo: "Pokémon" só no filtro Pokémon; "Personagens" nos demais E no
  // "Todos" — antes ela SUMIA no Todos, e o menu mudava de proporção em relação
  // ao do perfil público (Fernando preferiu a fileira estável; o agrupamento
  // funciona por carta, então misturar jogos só muda o rótulo).
  function syncGameTabs() {
    const tab = elements.tabs.querySelector('[data-tab="pokemon"]');
    if (!tab) return;
    tab.hidden = false;
    tab.textContent = gameFilter === "pokemon" ? t("toolbar.pokemon") : t("toolbar.characters");
  }

  function render(options) {
    shared.applyGameAccent(gameFilter); // accent vermelho/roxo/neutro conforme o jogo
    syncGameTabs();
    // Onboarding de primeira visita: coleção 100% vazia (nem slabs) mostra o guia.
    const onb = document.getElementById("collectionOnboarding");
    if (onb) onb.hidden = !(owned.size === 0 && !gradedReader.list().length);
    // "Cartas", "Graded" (grade plana) e "Pastas" (seções) usam a MESMA toolbar.
    const isFolders = activeTab === "folders";
    const isGraded = activeTab === "graded";
    const isTags = activeTab === "tags";
    const isCardsLike = activeTab === "cards" || isFolders || isGraded || isTags;
    if (!isFolders) openFolderId = null; // sair das Coleções volta pra vitrine
    elements.groupsView.hidden = isCardsLike;
    elements.cardsView.hidden = !isCardsLike;
    // Título muda conforme a aba; botões contextuais (Nova coleção / gerenciar / Nova tag).
    if (elements.heading) elements.heading.textContent = t(isFolders ? "collection.heading.folders" : isGraded ? "nav.graded" : isTags ? "tags.heading" : "collection.heading.cards");
    // Abas de progresso: o título repete o rótulo da aba (a de Pokémon vira
    // "Personagens" fora do filtro Pokémon, como em syncGameTabs).
    if (elements.groupsHeading && !isCardsLike) {
      elements.groupsHeading.textContent = activeTab === "pokemon"
        ? t(gameFilter === "pokemon" ? "toolbar.pokemon" : "toolbar.characters")
        : t(activeTab === "artists" ? "collection.tab.artists" : "collection.tab.sets");
    }
    if (elements.newFolderBtn) elements.newFolderBtn.hidden = !isFolders;
    if (elements.gradedAddBtn) elements.gradedAddBtn.hidden = !isGraded || !window.TCGGradedUI;
    // "Nota" só na aba Graded (veio da página /graded, removida em 2026-09-14):
    // carta solta não tem nota. E a variação de preço (R$ e %) é do mercado da
    // carta crua — num slab ela mentiria, então some da aba Graded. Se a pessoa
    // troca de aba com uma opção que ficou escondida, o seletor volta pro
    // padrão — senão mostraria uma opção que não está no menu.
    if (elements.cardsSortSelect) {
      Array.from(elements.cardsSortSelect.options).forEach((opt) => {
        opt.hidden = /^grade-/.test(opt.value) ? !isGraded : (isGraded && /^(change|pct)-/.test(opt.value));
      });
      const escolhida = elements.cardsSortSelect.querySelector(`option[value="${cardsSort}"]`);
      if (escolhida && escolhida.hidden) { cardsSort = ordenar.PADRAO; elements.cardsSortSelect.value = cardsSort; }
    }
    // Seleção em massa só na aba Cartas; trocar de aba encerra o modo.
    if (elements.bulkBtn) {
      const wrap = elements.bulkBtn.closest(".view-toggle-field") || elements.bulkBtn;
      wrap.hidden = activeTab !== "cards";
      if (activeTab !== "cards" && bulkMode) setBulkMode(false);
    }
    if (elements.tagsNewBtn) elements.tagsNewBtn.hidden = true; // tags viraram Listas; criar aqui era buraco negro
    // Visualização (grade/lista) e Filtros, na linha do título "Minhas Cartas",
    // comandam a toolbar do cardsView: somem nas abas de progresso
    // (Pokémon/Artistas/Sets).
    if (elements.cardsViewToggle) elements.cardsViewToggle.hidden = !isCardsLike;
    if (elements.filtersBtn) elements.filtersBtn.hidden = !isCardsLike;

    renderDashboard();
    updatePokemonFilterLabel();
    if (isCardsLike) {
      renderCards(options || {});
    } else {
      renderGroups();
    }
  }

  // O valor de mercado mora numa caixa de largura FIXA na linha da identidade
  // do cartão-herói (ver .dash-stats-head > .dash-stat-money no CSS). Número
  // maior que a caixa não pode vazar por cima das ações nem virar "R$ 188.8…":
  // a fonte cai de 1 em 1px até caber (piso de 11px). Reaplica ao redimensionar
  // e ao trocar moeda/filtro (quem escreve o número chama de novo).
  function ajustaValorHero(el) {
    if (!el) return;
    el.style.fontSize = "";
    if (!el.clientWidth) return; // escondido (modo colecionador) ou cartão ainda oculto
    let size = parseFloat(getComputedStyle(el).fontSize) || 22;
    let guard = 14;
    while (el.scrollWidth > el.clientWidth && size > 11 && guard--) {
      size -= 1;
      el.style.fontSize = size + "px";
    }
  }
  function ajustaValoresHero() {
    document.querySelectorAll(".dash-stats-head .dash-stat-money .dash-stat-val, .coll-hero .dash-stat-money .dash-stat-val").forEach(ajustaValorHero);
  }
  // Troca o cartão de distribuição pelo <article> novo (o insights.js devolve o
  // cartão inteiro) ou o esconde quando a distribuição não tem o que mostrar.
  // Devolve o elemento que ficou no lugar, pra próxima rodada trocar de novo.
  function swapInsightCard(el, html) {
    if (!el) return el;
    if (!html) { el.hidden = true; el.innerHTML = ""; return el; }
    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    const novo = tmp.firstElementChild;
    novo.id = el.id;
    el.replaceWith(novo);
    return novo;
  }
  window.addEventListener("resize", shared.debounce(ajustaValoresHero, 120));

  // Dashboard de resumo no topo (estilo "perfil"): stats + mais valiosas +
  // distribuição por jogo. Reflete o filtro de jogo atual.
  function renderDashboard() {
    if (!elements.dashboard) return;
    elements.dashboard.hidden = false;
    // Na aba "Minhas Coleções", o dashboard mostra a identidade (nome + @) no topo
    // — espelha o perfil público (é a sua vitrine pessoal).
    // Identidade (nome + @) em TODA a coleção (qualquer filtro de jogo), não só
    // no perfil público — a função é a mesma da Lista de Desejo (shared.js).
    shared.renderDashProfile(elements.dashProfile);
    const myCards = ownedCards();

    // Stats
    let copies = 0;
    myCards.forEach((card) => { copies += owned.totalForCard(card.id); });
    elements.dashCopies.textContent = copies;
    elements.dashDistinct.textContent = myCards.length;
    elements.dashSets.textContent = unique(myCards.map((card) => card.set)).length;
    // Valor de mercado = cartas soltas + slabs graded, respeitando o filtro de
    // jogo. A conta vive no shared (collectionNetWorth) e é a MESMA do Portfólio
    // e do Hub — antes cada tela tinha a sua e elas discordavam.
    const value = shared.collectionNetWorth(myCards, owned, prices, { gameOf, gameFilter, cardOf: (id) => cardsById.get(id) }).total;
    elements.dashValue.textContent = value > 0 ? shared.formatMoney(shared.getCurrency(), value) : "—";
    ajustaValorHero(elements.dashValue);
    // Distribuições por raridade e por tipo de carta das cartas DISTINTAS da
    // coleção (no filtro de jogo atual) — os mesmos cartões da página do set
    // (src/insights.js). Cada um some quando não há o que distribuir.
    if (window.TCGInsights) {
      elements.dashRarity = swapInsightCard(elements.dashRarity, window.TCGInsights.rarityCard(myCards));
      elements.dashType = swapInsightCard(elements.dashType, window.TCGInsights.typeCard(myCards, (card) => card.game || gameOf(card.id)));
    }

    // Mais valiosas (top 3 por valor unitário)
    // A variante MAIS VALIOSA entre as suas (não a primeira da lista): quem tem
    // Normal + Foil era rankeado pela Normal e este top discordava do Portfólio.
    const top = myCards.map((card) => {
      const minhas = shared.cardVariants(card).filter((v) => owned.variantTotal(card.id, v) > 0);
      const melhor = minhas.reduce((best, v) => {
        const val = shared.cardValue(card, v, prices).value || 0;
        return val > best.val ? { variant: v, val } : best;
      }, { variant: shared.defaultVariant(card), val: 0 });
      return { card, variant: melhor.variant, val: melhor.val };
    }).filter((x) => x.val > 0).sort((a, b) => b.val - a.val).slice(0, 3);
    if (elements.dashTopList) elements.dashTopList.innerHTML = top.length
      ? top.map(({ card, val }) => {
          const src = shared.cardImageSources(card);
          const thumb = shared.localizedImg(src.url, { alt: "", fallback: src.fallback, loading: "lazy", thumb: true });
          return `<li><a href="${escapeAttribute(detailUrl("set", card.set, "", card.game, { card: card.id, setId: card.setId }))}"><span class="dash-top-thumb">${thumb}</span>
            <span class="dash-top-info"><strong>${escapeHtml(card.name)}</strong><span class="dash-top-set">${escapeHtml(card.set)}</span></span>
            <span class="dash-top-val">${escapeHtml(shared.formatMoney(shared.getCurrency(), val))}</span></a></li>`;
        }).join("")
      : `<li class="dash-empty">${escapeHtml(t("dash.empty"))}</li>`;

    // Distribuição por jogo (Pokémon × Lorcana), entre as cartas filtradas.
    const byGame = {};
    myCards.forEach((card) => { byGame[card.game] = (byGame[card.game] || 0) + 1; });
    if (elements.dashDist) elements.dashDist.innerHTML = distBarsHtml(shared.GAME_SLUGS.map((g) => ({ label: gameLabelOf(g), n: byGame[g] || 0, color: shared.GAME_COLOR[g] })));

    // Distribuição por região/idioma das cartas (com bandeirinha).
    const byRegion = {};
    myCards.forEach((card) => { const r = shared.cardLanguageRegion(card.language); byRegion[r] = (byRegion[r] || 0) + 1; });
    const regions = [
      { region: "english", lang: "en", color: "#2aa3df" },
      { region: "japanese", lang: "ja", color: "#d23b4e" },
      { region: "portuguese", lang: "pt", color: "#1f9d77" },
      { region: "chinese", lang: "zh", color: "#e0992f" }
    ];
    if (elements.dashRegion) {
      // Flag SVG (renderiza em qualquer SO; emoji de bandeira falha no Windows) +
      // nome curto da região.
      elements.dashRegion.innerHTML = distBarsHtml(regions.map((r) => ({
        label: `${shared.cardFlag(r.lang)}<span>${escapeHtml(t("setRegion." + r.region).replace(/\s*\(.*/, ""))}</span>`,
        n: byRegion[r.region] || 0, color: r.color
      })));
    }

    // Distribuição por pasta (só quando há pastas): cartas distintas por pasta +
    // "Sem pasta". Nome da pasta é do usuário → ESCAPAR (distBarsHtml não escapa).
    if (elements.dashFoldersCard && elements.dashFolders) {
      if (folders.any()) {
        const byFolder = {};
        myCards.forEach((card) => { const k = folders.folderOf(card.id) || "__none__"; byFolder[k] = (byFolder[k] || 0) + 1; });
        const palette = ["#d9a300", "#3f3d96", "#2aa3df", "#d23b4e", "#1f9d77", "#e0992f", "#9b59b6", "#16a085"];
        const rows = folders.list().map((f, i) => ({ label: `<span>${escapeHtml(f.name || t("folders.untitled"))}</span>`, n: byFolder[f.id] || 0, color: palette[i % palette.length] }));
        if (byFolder.__none__) rows.push({ label: `<span>${escapeHtml(t("folders.none"))}</span>`, n: byFolder.__none__, color: "#8a93a3" });
        elements.dashFolders.innerHTML = distBarsHtml(rows);
        elements.dashFoldersCard.hidden = false;
      } else {
        elements.dashFoldersCard.hidden = true;
      }
    }

    // Recalcula as setas do carrossel (o card "Por pasta" pode ter entrado/saído).
    updateCarousel();
  }

  // Barras horizontais de distribuição: [{label, n, color}]. `label` pode ter HTML
  // confiável (flag SVG); textos vêm do i18n (sem HTML do usuário). Zeradas saem.
  const distBarsHtml = shared.distBarsHtml;

  // Valor de mercado das cartas que você tem (na moeda atual): soma cada cópia
  // pela condição que ela tem.
  // --- Aba de cartas (grade com filtros) ---

  // Mesmo ícone de compartilhar dos tiles (shared.TILE_ICONS.share).
  const SHARE_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.6" y1="13.5" x2="15.4" y2="17.5"/><line x1="15.4" y1="6.5" x2="8.6" y2="10.5"/></svg>';
  const COVER_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15l5-4 4 3 3-2 6 5"/><circle cx="9" cy="9" r="1.4"/></svg>';
  const TRASH_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>';
  // Card de showcase (pilha): "⋯" abre o menu de ações; ↑ ↓ moram dentro dele.
  const MORE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
  const UP_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  const DOWN_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12l7 7 7-7"/></svg>';
  const CARDS_ICON = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="3" width="12" height="16" rx="2"/><path d="M4 7v12a2 2 0 0 0 2 2h9"/></svg>';
  // Coleção em "modo trocar capa": clicar numa carta da seção a define como capa.
  let coverPickId = null;
  // Coleção ABERTA (foco): mostra só ela; null = vitrine (todas como cards).
  let openFolderId = null;

  // variantTile devolve um NÓ do DOM (não string) — usado tanto no pager (flat)
  // quanto via appendChild nas seções de pasta.
  // Sem `tags`: o rodapé do tile agora é só lista/pasta/coração/−/+ (as tags
  // saíram da grade em 2026-08-03 — etiquetar é dentro do card, que já tem a
  // seção; o "+ Lista" entrou no canto oposto ao +, ver docs/LISTAS.md).
  // No modo COMPACTO a linha é a MESMA da página de set/busca (2026-09-12):
  // lista · ♥ · − · +, sem o botão de pasta. Com ele a Coleção tinha 5 botões
  // onde as outras grades têm 4, e a linha "igual" deixava de ser igual — no
  // PC a coluna de ações saía mais larga, e no celular o CSS já o escondia.
  // A pasta continua na grade/lista e dentro do card (preview).
  // gameTag (2026-09-29): etiqueta do jogo no tile, quando a GRADE mistura
  // jogos ("Todos", "Vintage", um showcase com cartas de dois jogos) — quem
  // decide é quem pinta a grade inteira (misturaJogos), não o tile.
  function makeTile({ card, variant }, gameTag) {
    const compact = cardsView === "compact";
    return shared.variantTile(card, variant, owned, wishlist, prices, {
      addMode: true, lists: true, compact,
      folders: !compact, inFolder: !compact && !!folders.folderOf(card.id),
      gameTag
    });
  }
  // A lista inteira (não a página do pager): a etiqueta não pode aparecer no
  // meio da rolagem porque a 61ª carta é de outro jogo.
  function misturaJogos(pairs) {
    return pairs.some((p) => p.card && pairs[0].card && p.card.game !== pairs[0].card.game);
  }

  // Menu "Coleções" do tile (botão da pasta na grade): lista as coleções pra
  // atribuir a carta direto, sem abrir o preview. "Sem coleção" tira; "+ Nova
  // coleção" cria e já atribui. Fecha ao clicar fora, rolar ou Esc.
  let tileFolderMenu = null;
  function closeTileFolderMenu() {
    if (tileFolderMenu) { tileFolderMenu.remove(); tileFolderMenu = null; }
    document.removeEventListener("scroll", closeTileFolderMenu, true);
  }
  function openTileFolderMenu(anchor, cardId) {
    if (tileFolderMenu && tileFolderMenu.dataset.card === cardId) { closeTileFolderMenu(); return; }
    closeTileFolderMenu();
    const current = folders.folderOf(cardId);
    const menu = document.createElement("div");
    menu.className = "tile-folder-menu";
    menu.dataset.card = cardId;
    const item = (id, label, on) => `<button type="button" class="tile-folder-item${on ? " on" : ""}" data-assign="${escapeAttribute(id)}">${escapeHtml(label)}</button>`;
    menu.innerHTML = item("", t("folders.none"), !current)
      + folders.list().map((f) => item(f.id, f.name || t("folders.untitled"), current === f.id)).join("")
      + `<button type="button" class="tile-folder-item tile-folder-new" data-assign-new>+ ${escapeHtml(t("folders.new"))}</button>`;
    document.body.appendChild(menu);
    // Posiciona perto do botão (fixed), sem sair da viewport.
    const r = anchor.getBoundingClientRect();
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    const top = r.bottom + 6 + mh > window.innerHeight ? Math.max(8, r.top - 6 - mh) : r.bottom + 6;
    menu.style.top = `${top}px`;
    menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - mw - 8))}px`;
    tileFolderMenu = menu;
    menu.addEventListener("click", (event) => {
      const newBtn = event.target.closest("[data-assign-new]");
      if (newBtn) {
        closeTileFolderMenu();
        // Caixa inline, e não window.prompt: em webview de Instagram/Facebook o
        // prompt é suprimido e este clique não fazia NADA (ver caixaDeTexto).
        shared.caixaDeTexto({ titulo: t("folders.new") }).then((bruto) => {
          const name = (bruto || "").trim().slice(0, 24);
          if (!name) return;
          const f = folders.create(name);
          folders.assign(cardId, f.id);
          afterFolderAssign(anchor, cardId);
        });
        return;
      }
      const pick = event.target.closest("[data-assign]");
      if (!pick) return;
      folders.assign(cardId, pick.dataset.assign || null);
      closeTileFolderMenu();
      afterFolderAssign(anchor, cardId);
    });
    document.addEventListener("scroll", closeTileFolderMenu, true);
  }
  // Pós-atribuição: na aba Coleções a carta muda de seção (re-render); na aba
  // Cartas só atualiza o estado do botão + o dashboard (sem piscar a grade).
  function afterFolderAssign(anchor, cardId) {
    if (activeTab === "folders") { render(); return; }
    const tile = anchor.closest(".card-tile");
    const btn = tile && tile.querySelector(".tile-folder");
    if (btn) btn.classList.toggle("active", !!folders.folderOf(cardId));
    renderDashboard();
  }

  // A aba Tags virou um AVISO: as tags são migradas pra Listas na primeira vez
  // que o store de listas é lido (migrateTagsToLists, no shared.js), e manter
  // aqui uma segunda UI editando o blob antigo faria as duas telas discordarem —
  // editar a tag aqui não apareceria na lista, e vice-versa. O caminho antigo
  // (?tab=tags, links guardados) continua respondendo, só que apontando pra lá.
  function renderTags() {
    updateCardsStats(tags.count());
    elements.folderSections.innerHTML = `
      <p class="empty-state">
        ${escapeHtml(t("tags.movedToLists"))}<br>
        <a class="cta" href="pastas">${escapeHtml(t("nav.lists"))}</a>
      </p>`;
  }

  // Slabs (cartas graduadas) como "pares" pro pager — filtrados por jogo + busca,
  // pra aparecerem na grade de "Toda Coleção" e na aba "Graded".
  function gradedPairs() {
    const q = ((elements.search && elements.search.value) || "").trim();
    return gradedReader.list()
      .map((it) => ({ graded: true, it, card: cardsById.get(it.cardId) }))
      .filter((p) => p.card && inGameFilter(p.card) && (!q || shared.matchesCardQuery(p.card, q)));
  }

  // A mesma etiqueta de jogo do variantTile (opts.gameTag) na linha COMPACTA
  // do slab, que monta o próprio HTML: na "Toda Coleção" misturada, slab e
  // carta comum lado a lado precisam dizer o jogo do mesmo jeito. Na grade
  // quem põe a etiqueta é a ficha (capsula.ficha, o.jogo).
  function etiquetaJogo(card, gameTag) {
    return gameTag && card.game ? shared.gameTagHtml(card.game, "tile-game") : "";
  }

  // Nó do slab (somente leitura) pra grade: a MESMA ficha da carta normal
  // (capsula.js), com o selo da graduadora — "PSA 9", na cor dela — como
  // primeira etiqueta. É o que diferencia das cartas comuns.
  function makeGradedNode(p, editable, gameTag) {
    const { it, card } = p;
    // MODO COMPACTO: o slab vira uma LINHA como as cartas comuns (mesmas
    // colunas do .tile-compact: nome · nº · set · badge da graduadora no lugar
    // da variante · preço · ações), sem imagem — antes o slab ignorava o modo
    // e entrava na lista como uma carta inteira (o único item "gordo" no meio
    // das linhas). Na aba Graded a edição inline fica só na grade/lista; a
    // linha compacta traz o ✕ de remover.
    if (cardsView === "compact") return makeGradedCompactRow(p, editable, gameTag);
    // Aba Graded: tile EDITÁVEL do módulo compartilhado (mesma UI da página
    // dedicada). Na "Toda Coleção" o slab segue somente leitura.
    if (editable && window.TCGGradedUI) {
      const w = document.createElement("div");
      w.innerHTML = window.TCGGradedUI.editableTileHtml(gradedUiCtx(), card, it, shared.currencySymbol());
      return w.firstElementChild;
    }
    const src = shared.cardImageSources(card);
    const img = shared.localizedImg(src.url, { alt: card.name, fallback: src.fallback, loading: "lazy", thumb: true, sizes: shared.SIZES_CARD_TILE }) || shared.cardBackPlaceholder();
    const val = it.value > 0 ? it.value : (shared.gradedValue(card, it.company, it.grade).value || 0);
    const priceHtml = val > 0 ? `<p class="tile-price sale-price-tag">${escapeHtml(shared.formatMoney(shared.getCurrency(), val))}</p>` : "";
    const wrap = document.createElement("div");
    wrap.innerHTML = `<article class="card-tile graded-tile graded-grid-tile" data-graded-gid="${escapeAttribute(it.gid)}">
      <div class="card-image"><button type="button" class="image-open" data-preview-card-id="${escapeAttribute(card.id)}" data-preview-variant="${escapeAttribute(it.variant)}" data-graded-company="${escapeAttribute(it.company)}" data-graded-grade="${escapeAttribute(it.grade)}" data-graded-pristine="${it.pristine ? "1" : ""}" aria-label="${escapeAttribute(t("card.zoom", { name: card.name }))}">${img}</button></div>
      <div class="tile-info">
        ${capsula.ficha(card, { variant: it.variant, graded: it, jogo: gameTag })}
        ${capsula.base(priceHtml)}
      </div>
    </article>`;
    return wrap.firstElementChild;
  }

  function makeGradedCompactRow(p, editable, gameTag) {
    const { it, card } = p;
    const [bg, fg] = GRADED_COLORS[it.company] || GRADED_COLORS.psa;
    const src = shared.cardImageSources(card);
    const val = it.value > 0 ? it.value : (shared.gradedValue(card, it.company, it.grade).value || 0);
    const priceHtml = val > 0 ? `<p class="tile-price sale-price-tag">${escapeHtml(shared.formatMoney(shared.getCurrency(), val))}</p>` : "";
    const badge = `<span class="graded-badge" style="--slab-bg:${bg};--slab-fg:${fg}">${escapeHtml((it.company || "").toUpperCase())} ${escapeHtml(shared.gradedGradeText(it.grade, it.pristine))}</span>`;
    const removeBtn = editable
      ? `<button type="button" class="tile-btn sale-remove" data-graded-remove title="${escapeAttribute(t("graded.remove"))}" aria-label="${escapeAttribute(t("graded.remove"))}">${shared.CLOSE_ICON}</button>`
      : "";
    const wrap = document.createElement("div");
    wrap.innerHTML = `<article class="card-tile graded-tile graded-grid-tile tile-compact" data-graded-gid="${escapeAttribute(it.gid)}">
      <button type="button" class="tile-name" data-preview-card-id="${escapeAttribute(card.id)}" data-preview-variant="${escapeAttribute(it.variant)}" data-graded-company="${escapeAttribute(it.company)}" data-graded-grade="${escapeAttribute(it.grade)}" data-graded-pristine="${it.pristine ? "1" : ""}" data-hover-thumb="${escapeAttribute(src.url || "")}">
        ${shared.cardFlag(card.language)}<span>${escapeHtml(capsula.nomeLimpo(card, it.variant).nome)}</span>
      </button>
      <span class="tile-c-num">${escapeHtml(card.number || "")}</span>
      <span class="tile-c-set">${etiquetaJogo(card, gameTag)}${escapeHtml(card.set || "")}</span>
      <span class="tile-c-rar">${capsula.colunaRaridade(card)}</span>
      <span class="tile-c-var">${badge}</span>
      <span class="tile-c-price">${priceHtml}</span>
      <div class="tile-actions">${removeBtn}</div>
    </article>`;
    return wrap.firstElementChild;
  }

  // Dispatcher do pager: slab (graded) ou carta normal (variantTile).
  function makeAnyTile(pair, gameTag) {
    const el = pair.graded ? makeGradedNode(pair, activeTab === "graded", gameTag) : makeTile(pair, gameTag);
    // Seleção em massa sobrevive ao re-render/paginação (o pager cria tiles aos poucos).
    if (bulkMode && !pair.graded && bulkSel.has(`${pair.card.id}|${pair.variant}`)) el.classList.add("bulk-selected");
    return el;
  }

  function renderCards({ resetCount = false } = {}) {
    // Tags: vitrine de tags / foco numa tag, na mesma área das Coleções.
    if (activeTab === "tags") {
      elements.grid.hidden = true;
      elements.folderSections.hidden = false;
      renderTags();
      return;
    }
    const isGradedTab = activeTab === "graded";
    const useFolders = activeTab === "folders";
    const ownedPairs = isGradedTab ? [] : ownedTilePairs();
    // "Graded" = só os slabs; "Toda Coleção" (cards) = slabs no topo + cartas
    // normais (os slabs aparecem junto da coleção). "Pastas" não mistura graded.
    const slabs = (isGradedTab || activeTab === "cards") ? gradedPairs() : [];
    // Aba "Toda Coleção": slabs + cartas normais ordenados JUNTOS (pelo seletor),
    // não os slabs grudados no topo. ownedPairs já vem ordenado (serve pras pastas);
    // pra grade do "cards" reordena a lista combinada. Graded tab também ordena.
    const tiles = isGradedTab ? sortTiles(slabs)
      : (activeTab === "cards" ? sortTiles(slabs.concat(ownedPairs)) : ownedPairs);
    updateCardsStats(tiles.length);
    elements.grid.hidden = useFolders;
    elements.folderSections.hidden = !useFolders;
    if (elements.newFolderBtn) elements.newFolderBtn.hidden = !useFolders || !!openFolderId;
    if (!useFolders) {
      elements.folderSections.innerHTML = "";
      const gameTag = misturaJogos(tiles);
      const tileOf = (pair) => makeAnyTile(pair, gameTag);
      if (cardsView === "binder") { pager.render([], tileOf); binderView.render(tiles, tileOf); }
      else pager.render(tiles, tileOf, { resetCount });
      prewarmColecao();
      return;
    }
    renderFolderSections(ownedPairs);
    prewarmColecao();
  }

  // Esta pagina E a colecao da pessoa: o lugar certo pra encher o cache de
  // imagens no ocioso, pra ela abrir inteira offline depois. Os tiles ja estao
  // no DOM com loading="lazy" — sem isto, so entra no cache o que ela rolou.
  // Todas as guardas (service worker no comando, economia de dados, orcamento)
  // moram no helper; aqui e so o gatilho.
  function prewarmColecao() {
    prewarmLazyImages(document);
  }

  // Agrupa os pares carta×variante por pasta (folderOf por cardId) e renderiza
  // uma seção por pasta (na ordem do usuário) + "Sem pasta" (só se tiver cartas).
  // A estrutura (headers + grades vazias) vai por innerHTML; os tiles (que são
  // NÓS) entram por appendChild em cada grade.
  function renderFolderSections(tiles) {
    const groups = new Map();
    tiles.forEach((pair) => {
      const key = folders.folderOf(pair.card.id) || "__none__";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(pair);
    });
    // Jogos de cada pasta (de TODAS as cartas, ignorando o filtro) = a TAG.
    // Pastas que não contêm o jogo filtrado somem (pokemon → some lorcana-only;
    // vazias mostram sempre, pra você poder enchê-las).
    const folderGames = computeFolderGames();
    const open = openFolderId ? folders.get(openFolderId) : null;
    let sections;
    if (open) {
      // Coleção ABERTA: só ela (foco), pra não confundir com as outras.
      sections = [{ folder: open, games: folderGames.get(open.id), pairs: applyFolderOrder(open.id, groups.get(open.id) || []) }];
    } else {
      // Vitrine: todas as coleções (cards) + "Sem coleção".
      const visible = folders.list().filter((f) => {
        if (gameFilter === "all" || gameFilter === shared.VINTAGE_FILTER) return true;
        const gs = folderGames.get(f.id);
        return !gs || gs.size === 0 || gs.has(gameFilter);
      });
      sections = visible.map((f) => ({ folder: f, games: folderGames.get(f.id), pairs: applyFolderOrder(f.id, groups.get(f.id) || []) }));
      // "Sem coleção" OBEDECE o seletor Ordenar (os tiles já chegam ordenados):
      // é o bucket não-curado por definição. Ordem manual (arraste/‹›) fica só
      // nas coleções de verdade — antes, uma ordem manual antiga salva aqui
      // atropelava o Ordenar pra sempre e o usuário achava que ele quebrou.
      const noneTiles = groups.get("__none__") || [];
      if (noneTiles.length) sections.push({ folder: null, games: null, pairs: noneTiles });
    }
    elements.folderSections.innerHTML = sections.map(({ folder, pairs, games }) => folderSectionHtml(folder, pairs, games)).join("");
    sections.forEach(({ folder, pairs }) => {
      const sel = folder ? `[data-folder-id="${folder.id}"]` : ".folder-none";
      const grid = elements.folderSections.querySelector(`${sel} .card-grid`);
      if (!grid) return;
      // Cada showcase decide por si: um de Pokémon só não ganha etiqueta
      // porque o vizinho mistura jogos.
      const gameTag = misturaJogos(pairs);
      const tileOf = (pair) => {
        const node = makeTile(pair, gameTag);
        node.draggable = true; // arrastável mesmo no "Sem coleção" (pra soltar numa coleção)
        // Setas ‹ › só nas coleções (o "Sem coleção" segue o Ordenar, não tem ordem manual).
        if (folder) (node.querySelector(".card-image") || node).appendChild(reorderControl());
        return node;
      };
      // Fichário também aqui: a grade do showcase aberto (ou do "Sem coleção")
      // vira páginas; as setas ‹ › somem por CSS (o arraste segue valendo).
      if (cardsView === "binder") binderView.render(pairs, tileOf, { grid });
      else pairs.forEach((pair) => grid.appendChild(tileOf(pair)));
    });
  }

  // Controle ‹ › por carta pra reordenar no TOUCH (o arraste é só desktop). Move
  // a carta uma posição pra trás/frente dentro da pasta. Nas pontas, no-op.
  function reorderControl() {
    const c = document.createElement("div");
    c.className = "tile-reorder";
    c.innerHTML = `<button type="button" class="tile-reorder-btn" data-tile-move="-1" aria-label="${escapeAttribute(t("folders.moveBack"))}" title="${escapeAttribute(t("folders.moveBack"))}">‹</button>`
      + `<button type="button" class="tile-reorder-btn" data-tile-move="1" aria-label="${escapeAttribute(t("folders.moveFwd"))}" title="${escapeAttribute(t("folders.moveFwd"))}">›</button>`;
    return c;
  }

  function moveCardInFolder(section, cardId, dir) {
    if (!section.dataset.folderId) return; // "Sem coleção": sem ordem manual
    const ids = sectionCardIds(section);
    const i = ids.indexOf(cardId), j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    const tmp = ids[i]; ids[i] = ids[j]; ids[j] = tmp;
    folders.setOrder(section.dataset.folderId || "__none__", ids);
    render();
  }

  // Jogos de cada pasta (de TODAS as cartas que você tem, sem o filtro de jogo):
  // folderId -> Set<game>. Define a tag (1 jogo = aquele jogo; 2 = misto).
  function computeFolderGames() {
    const map = new Map();
    cards.forEach((card) => {
      if (!owned.has(card.id)) return;
      const fid = folders.folderOf(card.id);
      if (!fid) return;
      if (!map.has(fid)) map.set(fid, new Set());
      map.get(fid).add(card.game);
    });
    return map;
  }

  // Chip da tag da pasta: Pokémon / Lorcana / Misto (vazia = sem chip). Cor no
  // pontinho (gold/indigo/cinza). Nome é texto fixo do i18n.
  // Cor que representa o jogo (Pokémon = vermelho da marca, Lorcana = roxo; misto =
  // neutro). Usada no badge e no fundo do título dos cards de showcase.
  function gameColor(games) {
    if (!games || games.size === 0) return "";
    if (games.size > 1) return "#5a6473";
    return shared.GAME_COLOR[games.values().next().value] || shared.GAME_COLOR.pokemon;
  }
  function folderTagHtml(games) {
    if (!games || games.size === 0) return "";
    let label;
    if (games.size > 1) label = t("folders.tag.mixed");
    else label = gameLabelOf(games.values().next().value);
    return `<span class="folder-tag" style="--tag:${gameColor(games)}">${escapeHtml(label)}</span>`;
  }
  // Reordena os pares de um bucket pela ordem manual (se houver). Cards fora da
  // ordem vão pro fim, preservando a ordenação do seletor (cardsSort). Estável.
  function applyFolderOrder(bucket, pairs) {
    const ord = folders.orderOf(bucket);
    if (!ord.length) return pairs;
    const idx = new Map(ord.map((id, i) => [id, i]));
    const rank = (id) => (idx.has(id) ? idx.get(id) : ord.length + 1);
    return pairs.map((p, i) => [p, i])
      .sort((a, b) => (rank(a[0].card.id) - rank(b[0].card.id)) || (a[1] - b[1]))
      .map((x) => x[0]);
  }

  // cardIds únicos de uma seção, na ordem visual atual (multi-variante dedupado).
  function sectionCardIds(section) {
    const seen = new Set(); const ids = [];
    section.querySelectorAll(".card-tile").forEach((tile) => {
      const id = tile.dataset.tileCardId;
      if (id && !seen.has(id)) { seen.add(id); ids.push(id); }
    });
    return ids;
  }

  function folderValue(pairs) {
    let total = 0;
    pairs.forEach((p) => {
      const v = shared.cardValue(p.card, p.variant, prices, shared.DEFAULT_CONDITION).value || 0;
      total += v * owned.variantTotal(p.card.id, p.variant);
    });
    return total;
  }

  // Carta da CAPA da coleção: a escolhida (folder.cover) se ainda existir na pasta;
  // senão a mais valiosa (capa automática). null se a pasta está vazia.
  function folderCoverCard(folder, pairs) {
    if (folder.cover) { const p = pairs.find((x) => x.card.id === folder.cover); if (p) return p.card; }
    let best = null, bestV = -1;
    pairs.forEach((p) => {
      const v = shared.cardValue(p.card, p.variant, prices, shared.DEFAULT_CONDITION).value || 0;
      if (v > bestV) { bestV = v; best = p.card; }
    });
    return best;
  }

  // Fecha o menu "⋯" de todo card de showcase (clique fora, Esc, ou abrir outro).
  function closeFolderMenus() {
    elements.folderSections.querySelectorAll(".coll-card.is-menu-open").forEach((card) => {
      card.classList.remove("is-menu-open");
      const btn = card.querySelector("[data-folder-menu]");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
  }

  // Estrelas de preferência (0–3), clicáveis. data-stars no container, data-star no botão.
  function starsHtml(n) {
    let h = "";
    for (let i = 1; i <= 3; i++) h += `<button type="button" class="coll-star${i <= n ? " on" : ""}" data-folder-star="${i}" aria-label="${i}">★</button>`;
    return `<span class="coll-stars" data-folder-stars title="${escapeAttribute(t("folders.starsHint"))}">${h}</span>`;
  }

  function folderSectionHtml(folder, pairs, games) {
    const isNone = !folder;
    const isOpen = !isNone && folder.id === openFolderId; // aberta (foco) vs card
    const value = folderValue(pairs);
    // Valor embrulhado em .cm-val: o Modo Colecionador esconde só o "· R$ X"
    // e a contagem fica (é dado de coleção, não de preço).
    const meta = `${pairs.length}${value > 0 ? `<span class="cm-val"> · ${escapeHtml(shared.formatMoney(shared.getCurrency(), value))}</span>` : ""}`;
    // A classe da vista já nasce na grade: applyCardsView só roda no clique do
    // seletor, e sem isto o compacto recarregado deixava as linhas compactas
    // espremidas em células de 220px (flag em cima do número, nome sumido).
    const listCls = cardsView === "list" ? " is-list" : cardsView === "compact" ? " is-compact" : cardsView === "binder" ? " is-binder" : "";

    // CARD de coleção (vitrine) em PILHA: até 3 cartas em leque na capa (lê como
    // "um conjunto", não como uma carta só), tag do jogo + contagem sobre a capa,
    // nome + estrelas e valor embaixo. As ações viram Compartilhar + "⋯" (menu com
    // mover / trocar capa / excluir) — o ✕ de excluir deixa de ficar sempre à vista.
    if (!isNone && !isOpen) {
      const cover = folderCoverCard(folder, pairs);
      // Leque: a capa na frente + as 2 primeiras cartas (ordem do showcase) atrás.
      const seen = new Set();
      const fanCards = [];
      [cover, ...pairs.map((p) => p.card)].forEach((c) => {
        if (!c || seen.has(c.id) || fanCards.length >= 3) return;
        seen.add(c.id);
        fanCards.push(c);
      });
      const fanImg = (c) => { const src = shared.cardImageSources(c); return shared.localizedImg(src.url, { alt: "", fallback: src.fallback, loading: "lazy", thumb: true }); };
      // Ordem no DOM = ordem de empilhamento: as de trás primeiro, a capa por último.
      const pileHtml = fanCards.length
        ? `${fanCards[1] ? `<span class="coll-pile-card coll-pile-l">${fanImg(fanCards[1])}</span>` : ""}${fanCards[2] ? `<span class="coll-pile-card coll-pile-r">${fanImg(fanCards[2])}</span>` : ""}<span class="coll-pile-card coll-pile-front">${fanImg(fanCards[0])}</span>`
        : `<span class="coll-card-empty">${escapeHtml(t("folders.empty"))}</span>`;
      const valueHtml = value > 0 ? `<span class="cm-val">${escapeHtml(shared.formatMoney(shared.getCurrency(), value))}</span>` : "";
      const menuItem = (attr, icon, label, extra) => `<button type="button" class="folder-act${extra || ""}" ${attr} role="menuitem">${icon}<span>${escapeHtml(label)}</span></button>`;
      return `<section class="folder-section is-collapsed coll-card coll-card-pile" data-folder-id="${escapeAttribute(folder.id)}" draggable="true">
        <button type="button" class="coll-card-cover coll-pile" data-folder-collapse aria-label="${escapeAttribute(t("folders.toggle"))}">
          ${pileHtml}
          ${games && games.size ? `<span class="coll-pile-tag">${folderTagHtml(games)}</span>` : ""}
          <span class="coll-pile-count">${CARDS_ICON}${pairs.length}</span>
        </button>
        <div class="coll-card-body">
          <div class="coll-card-title-row">
            <strong class="coll-card-name" title="${escapeAttribute(folder.name || t("folders.untitled"))}">${escapeHtml(folder.name || t("folders.untitled"))}</strong>
            ${starsHtml(folder.stars || 0)}
          </div>
          <div class="coll-card-foot">
            <span class="coll-card-meta">${valueHtml}</span>
            <span class="coll-card-acts">
              ${pairs.length ? `<button type="button" class="folder-act" data-folder-share title="${escapeAttribute(t("folders.share"))}" aria-label="${escapeAttribute(t("folders.share"))}">${SHARE_ICON}</button>` : ""}
              <button type="button" class="folder-act" data-folder-menu aria-haspopup="menu" aria-expanded="false" title="${escapeAttribute(t("folders.more"))}" aria-label="${escapeAttribute(t("folders.more"))}">${MORE_ICON}</button>
            </span>
          </div>
          <div class="coll-card-menu" role="menu">
            ${menuItem('data-folder-move="-1"', UP_ICON, t("folders.moveUp"))}
            ${menuItem('data-folder-move="1"', DOWN_ICON, t("folders.moveDown"))}
            ${pairs.length ? menuItem("data-folder-cover", COVER_ICON, t("folders.cover")) : ""}
            ${pairs.length ? menuItem("data-folder-share", SHARE_ICON, t("folders.shareBtn")) : ""}
            <span class="coll-card-menu-sep" role="separator"></span>
            ${menuItem("data-folder-delete", TRASH_ICON, t("folders.delete"), " folder-act-danger")}
          </div>
        </div>
      </section>`;
    }

    // ABERTA → como antes (cabeçalho + grade), agora com estrelas + "trocar capa".
    const tilesHtml = pairs.length ? "" : `<p class="folder-empty">${escapeHtml(t("folders.empty"))}</p>`;
    const nameHtml = isNone
      ? `<span class="folder-name">${escapeHtml(t("folders.none"))}</span>`
      : `<input class="folder-name-input" data-folder-rename type="text" maxlength="24" value="${escapeAttribute(folder.name)}" placeholder="${escapeAttribute(t("folders.untitled"))}" aria-label="${escapeAttribute(t("folders.rename"))}">`;
    const actions = isNone ? "" : `<span class="folder-actions">
        ${starsHtml(folder.stars || 0)}
        ${pairs.length ? `<button type="button" class="folder-act folder-cover-btn" data-folder-cover title="${escapeAttribute(t("folders.cover"))}" aria-label="${escapeAttribute(t("folders.cover"))}">${COVER_ICON}<span>${escapeHtml(t("folders.cover"))}</span></button>` : ""}
        ${pairs.length ? `<button type="button" class="folder-act folder-share-btn" data-folder-share title="${escapeAttribute(t("folders.share"))}" aria-label="${escapeAttribute(t("folders.share"))}">${SHARE_ICON}<span>${escapeHtml(t("folders.shareBtn"))}</span></button>` : ""}
        <button type="button" class="folder-act folder-act-danger folder-del-btn" data-folder-delete title="${escapeAttribute(t("folders.deleteBtn"))}" aria-label="${escapeAttribute(t("folders.deleteBtn"))}">${TRASH_ICON}<span>${escapeHtml(t("folders.deleteBtn"))}</span></button>
      </span>`;
    const pickHint = (!isNone && coverPickId === folder.id) ? `<p class="coll-cover-hint">${escapeHtml(t("folders.coverPick"))}</p>` : "";
    const backBtn = isOpen ? `<button type="button" class="secondary coll-back-btn" data-folder-back>${escapeHtml(t("folders.back"))}</button>` : "";
    return `<section class="folder-section${isNone ? " folder-none" : ""}${(!isNone && coverPickId === folder.id) ? " is-cover-pick" : ""}" data-folder-id="${escapeAttribute(isNone ? "" : folder.id)}">
      <header class="folder-head">
        ${backBtn}
        ${nameHtml}
        ${isNone ? "" : folderTagHtml(games)}
        <span class="folder-meta">${meta}</span>
        ${actions}
      </header>
      ${pickHint}
      <div class="card-grid${listCls}">${tilesHtml}</div>
    </section>`;
  }

  // Arrastar uma carta (desktop, HTML5 DnD):
  //  - soltar numa seção DIFERENTE → muda de pasta (reatribui);
  //  - soltar dentro da MESMA seção, em cima de outra carta → REORDENA (ordem
  //    manual da pasta; metade direita do alvo = solta depois dele).
  // Touch usa o seletor de pasta no preview (reordenar é desktop).
  function bindFolderDrag() {
    const sections = elements.folderSections;
    let draggingId = null;
    sections.addEventListener("dragstart", (event) => {
      const tile = event.target.closest(".card-tile");
      if (!tile) return;
      draggingId = tile.dataset.tileCardId;
      event.dataTransfer.effectAllowed = "move";
      try { event.dataTransfer.setData("text/plain", draggingId); } catch (e) { /* alguns browsers exigem o try */ }
      sections.classList.add("folder-dragging");
    });
    sections.addEventListener("dragend", () => {
      draggingId = null;
      sections.classList.remove("folder-dragging");
      sections.querySelectorAll(".folder-section.dragover").forEach((s) => s.classList.remove("dragover"));
    });
    sections.addEventListener("dragover", (event) => {
      const section = event.target.closest(".folder-section");
      if (!section || draggingId == null) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      sections.querySelectorAll(".folder-section.dragover").forEach((s) => { if (s !== section) s.classList.remove("dragover"); });
      section.classList.add("dragover");
    });
    sections.addEventListener("drop", (event) => {
      const section = event.target.closest(".folder-section");
      const cardId = draggingId || (event.dataTransfer && event.dataTransfer.getData("text/plain"));
      if (!section || !cardId) return;
      event.preventDefault();
      const targetBucket = section.dataset.folderId || "__none__";
      const sourceBucket = folders.folderOf(cardId) || "__none__";
      if (targetBucket === sourceBucket) {
        // "Sem coleção" não tem ordem manual (segue o Ordenar): soltar dentro
        // dela mesma é no-op — salvar uma ordem ignorada só confundiria.
        if (targetBucket === "__none__") { draggingId = null; return; }
        // Mesma pasta → reordenar. Posição = antes do tile-alvo (ou depois, se
        // soltar na metade direita); fora de um tile = vai pro fim.
        const targetTile = event.target.closest(".card-tile");
        if (!targetTile || targetTile.dataset.tileCardId !== cardId) {
          const ids = sectionCardIds(section);
          let beforeId = targetTile ? targetTile.dataset.tileCardId : null;
          if (beforeId) {
            const rect = targetTile.getBoundingClientRect();
            if (event.clientX > rect.left + rect.width / 2) beforeId = ids[ids.indexOf(beforeId) + 1] || null;
          }
          const arr = ids.filter((id) => id !== cardId);
          const at = beforeId ? arr.indexOf(beforeId) : arr.length;
          arr.splice(at < 0 ? arr.length : at, 0, cardId);
          folders.setOrder(targetBucket, arr);
          render();
        }
      } else {
        // Pasta diferente → reatribui ("" = Sem pasta → remove da pasta).
        folders.assign(cardId, section.dataset.folderId || null);
        render();
      }
      draggingId = null;
    });
  }

  // Arrastar uma COLEÇÃO minimizada (card) pra reordenar a vitrine (desktop; o
  // touch usa as setas ↑↓). Usa um mime PRÓPRIO (não text/plain) pra não colidir
  // com o arraste de cartas do bindFolderDrag (que reatribuiria folder-id como carta).
  function bindCollectionDrag() {
    const sections = elements.folderSections;
    let dragId = null;
    const clearHints = () => sections.querySelectorAll(".coll-card.dropbefore").forEach((c) => c.classList.remove("dropbefore"));
    sections.addEventListener("dragstart", (event) => {
      if (event.target.closest(".card-tile")) return; // arraste de carta: outro handler
      const card = event.target.closest(".coll-card");
      if (!card) return;
      dragId = card.dataset.folderId;
      event.dataTransfer.effectAllowed = "move";
      try { event.dataTransfer.setData("application/x-coll", dragId); } catch (e) { /* Firefox exige algum setData */ }
      card.classList.add("coll-dragging");
    });
    sections.addEventListener("dragend", () => {
      sections.querySelectorAll(".coll-card.coll-dragging").forEach((c) => c.classList.remove("coll-dragging"));
      clearHints();
      dragId = null;
    });
    sections.addEventListener("dragover", (event) => {
      if (!dragId) return;
      const card = event.target.closest(".coll-card");
      if (!card || card.dataset.folderId === dragId) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      clearHints();
      card.classList.add("dropbefore");
    });
    sections.addEventListener("drop", (event) => {
      if (!dragId) return;
      const card = event.target.closest(".coll-card");
      if (card && card.dataset.folderId !== dragId) {
        event.preventDefault();
        folders.reorderTo(dragId, card.dataset.folderId);
        dragId = null;
        renderCards();
        return;
      }
      dragId = null; clearHints();
    });
  }

  function ownedTilePairs() {
    const acab = elements.finishFilter ? elements.finishFilter.value : "";
    const pairs = shared.cardVariantPairs(filterCards())
      .filter(({ card, variant }) => owned.variantTotal(card.id, variant) > 0 && capsula.casaAcabamento(card, variant, acab));
    return sortTiles(pairs);
  }

  // Ordena os pares carta×variante conforme o Ordenar (src/ordenar.js, o
  // mesmo de toda grade).
  function sortTiles(pairs) {
    // O preço precisa casar com o VALOR EXIBIDO no tile: slab graded usa o
    // valor manual ou o gradedValue (mesma expressão do makeGradedNode); carta
    // normal usa o valor de mercado. "Data de adição" = ordem de inserção das
    // chaves no objeto da coleção (preservada em JS/JSON).
    let posDe = null;
    return pairs.sort(ordenar.compara(cardsSort, {
      preco: (p) => p.graded
        ? (p.it.value > 0 ? p.it.value : (shared.gradedValue(p.card, p.it.company, p.it.grade).value || 0))
        : (shared.cardValue(p.card, p.variant, prices, shared.DEFAULT_CONDITION).value || 0),
      adicao: (p) => {
        if (!posDe) posDe = new Map(Object.keys(owned.toObject()).map((id, i) => [id, i]));
        return posDe.get(p.card.id);
      },
      nota: (p) => gradeNum(p.graded && p.it.grade),
      mercado: (p) => !p.graded,
      depois: () => render()
    }));
  }

  // Alterna grade/lista (mesma classe .is-list do detalhe) e reflete nos botões.
  function applyCardsView() {
    shared.applyGridViewClasses(elements.grid, cardsView);
    // Em modo pastas, cada seção tem sua própria grade.
    if (elements.folderSections) elements.folderSections.querySelectorAll(".card-grid").forEach((g) => shared.applyGridViewClasses(g, cardsView));
    if (elements.cardsViewToggle) {
      elements.cardsViewToggle.querySelectorAll("[data-grid-view]").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.gridView === cardsView));
      });
      binderView.paintToggle(elements.cardsViewToggle.querySelector('[data-grid-view="binder"]'));
    }
  }

  // Atualiza tiles e contadores no DOM existente, sem reconstruir a grade
  // (reconstruir faria todas as imagens piscarem). Tiles zerados saem da vista.
  function refreshOwnershipCards() {
    if (activeTab !== "cards") {
      render();
      return;
    }
    // Atualiza in-place os tiles visíveis (grade plana OU seções de pasta), sem
    // reconstruir — preserva o flash do quick-add e não pisca as imagens.
    elements.cardsView.querySelectorAll(".card-tile").forEach((tile) => {
      if (tile.classList.contains("graded-tile")) return; // slab não é da store owned
      const quantity = owned.variantTotal(tile.dataset.tileCardId, tile.dataset.tileVariant);
      if (quantity > 0) {
        shared.refreshTileOwnership(tile, owned, wishlist, { addMode: true });
      } else {
        tile.remove();
      }
    });
    updateCardsStats(ownedTilePairs().length);
  }

  function updateCardsStats(tileCount) {
    elements.empty.hidden = tileCount > 0;
    // O "N resultados" saiu da tela (2026-09-17); a conta continua aqui, só não
    // tem onde aparecer — quem quiser o número de volta só repõe o <p>.
    if (elements.resultCount) elements.resultCount.textContent = tn("results.count", tileCount);
  }

  function filterCards() {
    const pokemonValue = elements.pokemonFilter.value;
    const setValue = elements.setFilter.value;
    const languageValue = elements.languageFilter.value;
    const rarityValue = elements.rarityFilter.value;
    // Faixa de valor ("min-max" na moeda atual; max vazio = sem teto).
    const range = (elements.valueFilter && elements.valueFilter.value) || "";
    const [vMin, vMax] = range ? range.split("-").map((x) => (x === "" ? null : Number(x))) : [null, null];
    const valueOf = shared.memoValue((card) => shared.cardValue(card, shared.defaultVariant(card), prices, shared.DEFAULT_CONDITION).value || 0);

    return ownedCards().filter((card) => {
      const matchesQuery = shared.matchesCardQuery(card, elements.search.value);
      const matchesPokemon = !pokemonValue || (card.pokemonName || speciesName(card.name)) === pokemonValue;
      const matchesSet = !setValue || card.set === setValue;
      const matchesLanguage = !languageValue || shared.normalizeCardLanguage(card.language) === languageValue;
      const matchesRarity = !rarityValue || capsula.nomeRaridade(card) === rarityValue;
      const matchesValue = !range || (function () { const v = valueOf(card); return (vMin == null || v >= vMin) && (vMax == null || v <= vMax); })();

      return matchesQuery && matchesPokemon && matchesSet && matchesLanguage && matchesRarity && matchesValue;
    });
  }

  // --- Abas de grupos (Pokémon / Artistas / Sets / Idiomas) ---

  function renderGroups() {
    const tab = GROUP_TABS[activeTab];
    const groups = buildGroups(tab);

    renderSortChips(tab);
    // (O bloco-resumo "X / Y cartas marcadas em N sets" que ficava aqui saiu
    // em 2026-09-21: a soma de todos os grupos não diz nada — o que interessa
    // é o progresso de CADA set/artista/personagem, que já está em cada linha.)
    sortGroups(groups);

    applyGroupsView();
    elements.groupList.innerHTML = groups.map((group) => groupRow(group, tab)).join("");
    elements.groupsEmpty.hidden = groups.length > 0;

    // Depois de desenhar, pra tela não esperar o arquivo. Redesenha só se
    // chegou algo novo e a pessoa continua na mesma aba.
    const aba = activeTab;
    completaAba(aba, ownedCards()).then((chegou) => { if (chegou && activeTab === aba) renderGroups(); });
  }

  // Classe do modo na lista (lista = sem classe) + estado dos botões do toggle.
  function applyGroupsView() {
    elements.groupList.classList.toggle("is-grid", groupsView === "grid");
    elements.groupList.classList.toggle("is-compact", groupsView === "compact");
    if (elements.groupsViewToggle) {
      elements.groupsViewToggle.querySelectorAll("[data-groups-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.groupsView === groupsView)));
    }
  }

  // Totais por grupo (denominador do progresso), no catálogo inteiro. Saem dos
  // índices mesclados (cada entrada marcada com .game, respeitando o filtro de
  // jogo). Sem índices, conta as cartas carregadas. Chaves = tab.getKey.
  function totalsForTab() {
    const map = new Map();
    const matchGame = (g) => gameFilter === "all" || gameFilter === shared.VINTAGE_FILTER || g === gameFilter;
    const hasIndex = indexes && ((indexes.sets && indexes.sets.length) || Object.keys(indexes.pokemonTotals || {}).length || (indexes.artists && indexes.artists.length));
    if (hasIndex) {
      if (activeTab === "sets") {
        // Carta bônus (shared.isBonusCard) fica fora do denominador do set.
        (indexes.sets || []).forEach((g) => { if (matchGame(g.game)) map.set(g.name, (map.get(g.name) || 0) + (g.total ?? g.cardIds.filter((id) => !shared.isBonusCard(id)).length)); });
      } else if (activeTab === "artists") {
        (indexes.artists || []).forEach((g) => { if (matchGame(g.game)) map.set(g.name, (map.get(g.name) || 0) + (g.total ?? g.cardIds.length)); });
      } else if (activeTab === "pokemon") {
        if (matchGame("pokemon")) Object.entries(indexes.pokemonTotals || {}).forEach(([name, n]) => map.set(name, n));
      }
      return map;
    }
    cards.filter(inGameFilter).forEach((card) => {
      if (activeTab === "sets" && shared.isBonusCard(card)) return;
      const key = GROUP_TABS[activeTab].getKey(card) || "—";
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }

  function buildGroups(tab) {
    const totals = totalsForTab();
    // Agrupa as cartas que você tem (já são só dos sets carregados em modo
    // manifest); o total vem de `totals` (catálogo inteiro).
    const map = new Map();
    ownedCards().forEach((card) => {
      const key = tab.getKey(card) || "—";
      let group = map.get(key);
      if (!group) {
        group = { name: key, totalCount: totals.get(key) || 0, ownedCount: 0, sample: card, release: "", dexId: 0 };
        map.set(key, group);
      }
      if (activeTab === "pokemon" && !group.dexId) group.dexId = especieDa(card).dexId;
      // Na aba Sets a bônus não soma no progresso (o grupo aparece mesmo assim).
      if (!(tab === GROUP_TABS.sets && shared.isBonusCard(card))) group.ownedCount++;
      // Lançamento do grupo = a data de set mais recente entre as suas cartas.
      const rd = String(card.setReleaseDate || "");
      if (rd > group.release) group.release = rd;
    });
    // Defensivo: nunca deixa o total abaixo do que você tem.
    map.forEach((group) => { if (group.totalCount < group.ownedCount) group.totalCount = group.ownedCount; });
    return Array.from(map.values());
  }

  function sortGroups(groups) {
    if (sortMode === "progress") {
      groups.sort((a, b) => (b.ownedCount / b.totalCount) - (a.ownedCount / a.totalCount) || a.name.localeCompare(b.name));
    } else if (sortMode === "dex") {
      groups.sort((a, b) => (a.dexId || 9999) - (b.dexId || 9999) || a.name.localeCompare(b.name));
    } else if (sortMode === "release") {
      groups.sort((a, b) => b.release.localeCompare(a.release) || a.name.localeCompare(b.name));
    } else {
      groups.sort((a, b) => a.name.localeCompare(b.name));
    }
  }

  function renderSortChips(tab) {
    elements.sortChips.innerHTML = "";
    tab.sorts.forEach((sort) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      chip.dataset.sort = sort;
      chip.textContent = t(sort === "release" ? "sort.releaseDate" : `sort.${sort}`);
      chip.setAttribute("aria-pressed", sort === sortMode ? "true" : "false");
      elements.sortChips.appendChild(chip);
    });
  }

  function groupRow(group, tab) {
    const pct = formatPct((group.ownedCount / group.totalCount) * 100);
    const art = groupArt(group, tab);
    const dexTag = activeTab === "pokemon" && group.dexId
      ? `<span class="dex-tag">#${group.dexId}</span>`
      : "";
    // Aba de sets: mesma regra da tela de Sets — japonês aparece traduzido. Só o
    // RÓTULO muda; group.name segue sendo a chave do link (detailUrl abaixo).
    const nome = activeTab === "sets" && group.sample
      ? shared.setDisplayName(group.sample.setId, group.name, group.sample.language)
      : group.name;
    const body = `
      <div class="progress-row-art">${art}</div>
      <div class="progress-row-body">
        <div class="progress-row-title">
          <strong>${escapeHtml(nome)}</strong>
          ${dexTag}
          <span class="row-count">${group.ownedCount}/${group.totalCount}</span>
        </div>
        <div class="progress-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${escapeAttribute(t("progress.aria", { name: nome }))}">
          <span style="width: ${Math.min(100, (group.ownedCount / group.totalCount) * 100)}%"></span>
        </div>
        <p class="progress-row-meta">${escapeHtml(`${tn("count.cards", group.totalCount)} · ${pct}%`)}</p>
      </div>
    `;

    if (tab.detailType) {
      return `<a class="progress-row" href="${escapeAttribute(detailUrl(tab.detailType, group.name, "collection", group.sample && group.sample.game))}">${body}</a>`;
    }
    return `<div class="progress-row">${body}</div>`;
  }

  function groupArt(group, tab) {
    const sample = group.sample;
    // Tile de 48px: o SPRITE (~1,3 KB, 96x96 — exatamente 2x o tile) e nao a
    // official-artwork, que e um PNG de 475px e 100-300 KB. A arte grande fica
    // onde ela e vista grande: o hero do detalhe. E a mesma escolha que a
    // Pokedex (app.js) e o showcase (groupCard, aqui embaixo) ja faziam — esta
    // linha era a unica sobrando. Sem dexId, segue a arte, como antes. As medidas
    // sao as do arquivo: na lista o CSS reduz ao tile, e na grade o quadro e
    // maior (92px, igual ao perfil publico); com 48 fixo ele saia pela metade.
    if (activeTab === "pokemon") {
      const art = (group.dexId ? shared.spriteUrl(group.dexId) : "") || sample.pokemonImage;
      if (art) return `<img loading="lazy" width="96" height="96" src="${escapeAttribute(art)}" alt="">`;
    }
    if (activeTab === "sets") {
      // Grade: o LOGO (largo, é a arte grande do cartão); lista: o símbolo.
      const { logo, symbol } = arteDoSet(sample);
      const arte = groupsView === "grid" ? (logo || symbol) : (symbol || logo);
      if (arte) return shared.localizedImg(arte, { loading: "lazy" });
    }
    return `<span class="progress-row-initial">${escapeHtml(group.name.charAt(0).toUpperCase())}</span>`;
  }

  function formatPct(value) {
    if (!value) return 0;
    return value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  }

  // ---------------------------------------------------------------------------
  // Compartilhar coleção por link público (mesma tabela `shares`).
  // ---------------------------------------------------------------------------
  const fromBRL = (v) => { const r = shared.convertMoney(v, "BRL", shared.getCurrency()); return r == null ? v : r; };

  // Desnormaliza as cartas que você tem num snapshot leve (nome, set, imagem,
  // valor em BRL) — o viewer renderiza sem precisar do catálogo.
  // `accept(card)` opcional: filtra as cartas (ex.: só as de uma pasta). Sem ele,
  // monta a coleção inteira (respeitando o filtro de jogo, como sempre).
  function buildShareData(accept) {
    const items = [];
    const src0 = accept ? ownedCards().filter(accept) : ownedCards();
    shared.cardVariantPairs(src0).forEach(({ card, variant }) => {
      const qty = owned.variantTotal(card.id, variant);
      if (qty <= 0) return;
      const src = shared.cardImageSources(card);
      const unit = shared.cardValue(card, variant, prices).value || 0;
      const vbrl = shared.convertMoney(unit, shared.getCurrency(), "BRL");
      items.push({
        id: card.id, n: card.name, s: card.set, num: card.number, lang: card.language,
        g: card.game, v: variant, q: qty, vbrl: vbrl == null ? 0 : Math.round(vbrl * 100) / 100,
        img: src.url, fb: src.fallback || ""
      });
    });
    items.sort((a, b) => (b.vbrl * b.q) - (a.vbrl * a.q));
    return { items };
  }

  // Compartilha SÓ as cartas de uma pasta (nome da pasta vira o título do share).
  // Reaproveita o mesmo fluxo do botão da coleção inteira (createShare + copiar).
  async function shareFolder(folderId, btn) {
    const folder = folders.get(folderId);
    if (!folder) return;
    const data = buildShareData((card) => folders.folderOf(card.id) === folderId);
    // Rede de segurança: o botão nem existe num showcase vazio (ver o
    // ${pairs.length ? …} no cabeçalho), então chegar aqui só é possível por
    // corrida — a carta saiu da pasta entre o render e o clique. Toast em vez
    // de alert: o alert bloqueava a página por um caso que a pessoa não causou.
    if (!data.items.length) { shared.toastSimples(t("folders.shareEmpty")); return; }
    data.scope = "folder"; // marca como pasta (a view ?s= mostra rótulo + "salvar")
    if (btn) btn.disabled = true;
    const res = await shared.createShare("collection", folder.name || t("folders.untitled"), data);
    if (btn) btn.disabled = false;
    if (res && res.id) {
      const link = `${window.SLEEVU.origem}${window.location.pathname.replace(/[^/]*$/, "")}collection?s=${res.id}`;
      try { await navigator.clipboard.writeText(link); alert(t("collection.share.copied")); }
      catch (e) { shared.caixaDeTexto({ titulo: t("collection.share.copyManual"), valor: link, leitura: true }); }
    } else {
      alert(res && res.error === "auth" ? t("collection.share.needLogin") : t("collection.share.error"));
    }
  }


  // --- Imagem social da coleção (canvas, CSP-safe) ---
  // Gera um PNG "vitrine" pra postar em grupo/rede: top 9 cartas por valor +
  // stats + @handle + marca. Mesmo motor do export de Vendas: Lorcana/One Piece
  // não mandam CORS -> roteia pela wsrv.nl senão o canvas fica tainted.
  // SEM GATILHO NA UI hoje: o botão "Gerar imagem" saiu do cartão-herói
  // (2026-08-03, a pedido). A função fica pronta pra um re-homing futuro
  // (ex.: dentro de um menu de compartilhar).
  async function exportCollectionImage(button) {
    const pairs = [];
    ownedCards().forEach((card) => {
      (card.variants && card.variants.length ? card.variants : [shared.defaultVariant(card)]).forEach((variant) => {
        const q = owned.variantTotal(card.id, variant);
        if (q <= 0) return;
        const v = shared.cardValue(card, variant, prices, shared.DEFAULT_CONDITION).value || 0;
        pairs.push({ card, variant, value: v * q });
      });
    });
    if (!pairs.length) { alert(t("collection.noResults")); return; }
    pairs.sort((a, b) => b.value - a.value);
    // Uma entrada por CARTA (não repetir variantes da mesma na vitrine).
    const seen = new Set();
    const top = [];
    for (const p of pairs) { if (!seen.has(p.card.id)) { seen.add(p.card.id); top.push(p); if (top.length === 9) break; } }

    // O rótulo vive num <span> ao lado do ícone (ver collection.html).
    const labelEl = button ? (button.querySelector("span") || button) : null;
    const label = labelEl ? labelEl.textContent : "";
    if (button) { button.disabled = true; labelEl.textContent = "…"; }
    const cols = 3, rows = Math.ceil(top.length / cols);
    const CARD_W = 300, CARD_H = Math.round(CARD_W * 1.396), GAP = 20, MARGIN = 40, HEADER_H = 120, FOOTER_H = 52, RADIUS = 14;
    const width = MARGIN * 2 + cols * CARD_W + (cols - 1) * GAP;
    const height = MARGIN + HEADER_H + rows * CARD_H + (rows - 1) * GAP + FOOTER_H + MARGIN;
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    const FONT = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    // Fundo escuro (vitrine): cartas saltam mais que no branco.
    ctx.fillStyle = "#12141a"; ctx.fillRect(0, 0, width, height);

    const p = shared.getProfile();
    const who = (p.displayName || "").trim() || (p.handle ? "@" + p.handle : t("collection.shareImage.mine"));
    const copies = owned.totalQuantity();
    const totalValue = pairs.reduce((s, x) => s + x.value, 0);
    ctx.fillStyle = "#f3f5f7"; ctx.font = `800 40px ${FONT}`; ctx.textBaseline = "top";
    ctx.fillText(who, MARGIN, MARGIN);
    ctx.fillStyle = "#9ba4b3"; ctx.font = `600 22px ${FONT}`;
    ctx.fillText(`${tn("count.cards", copies)} · ${shared.formatMoney(shared.getCurrency(), totalValue)}`, MARGIN, MARGIN + 52);

    const { drawCover, roundRect, imagemDaCarta } = shared.canvasCardHelpers(ctx);

    for (let i = 0; i < top.length; i++) {
      const { card } = top[i];
      const x = MARGIN + (i % cols) * (CARD_W + GAP);
      const y = MARGIN + HEADER_H + Math.floor(i / cols) * (CARD_H + GAP);
      ctx.save();
      roundRect(x, y, CARD_W, CARD_H, RADIUS); ctx.fillStyle = "#1d2028"; ctx.fill(); ctx.clip();
      const img = await imagemDaCarta(card);
      if (img) drawCover(img, x, y, CARD_W, CARD_H);
      ctx.restore();
      ctx.save(); roundRect(x, y, CARD_W, CARD_H, RADIUS); ctx.strokeStyle = "#2d333f"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
    }
    ctx.fillStyle = "#747d8d"; ctx.font = `700 22px ${FONT}`; ctx.textBaseline = "alphabetic";
    ctx.fillText("Sleevu · sleevu.app", MARGIN, height - MARGIN + 6);

    // share: no celular manda direto pro WhatsApp/rede em vez de baixar.
    shared.baixarCanvasPng(canvas, "colecao-sleevu.png", {
      share: true,
      onFinish: () => { if (button) { button.disabled = false; labelEl.textContent = label; } },
      onTainted: () => alert(t("sales.exportTainted"))
    });
  }

  // ===========================================================================
  // Exportar a coleção (Liga / texto / CSV)
  //
  // O gerador é o MESMO das listas (src/export-liga.js, lógica pura com testes
  // dourados) — aqui só entra a origem dos dados. Até hoje o "Compra por Lista"
  // da Liga só saía de uma lista montada à mão; quem já tem a coleção
  // cadastrada não tinha como levá-la pra lá.
  //
  // ESCOPO = o que está na tela. Os filtros (jogo, set, idioma, raridade,
  // busca) e o showcase aberto valem pro export: exportar algo diferente do que
  // a pessoa está vendo seria surpresa. A escala de condição do site é a MESMA
  // da Liga (M/NM/SP/MP/HP/D), então não há de-para a fazer.
  // ===========================================================================

  function exportPares() {
    const pares = ownedTilePairs();
    // Showcase aberto: só as cartas dele (é o "exportar esta pasta").
    if (openFolderId) return pares.filter(({ card }) => folders.folderOf(card.id) === openFolderId);
    return pares;
  }

  // Um par carta×variante pode ter cópias em condições diferentes; cada condição
  // vira uma entrada própria, porque a linha da Liga carrega [QUALIDADE=..].
  function exportEntradas(pares, jogo) {
    const out = [];
    pares.forEach(({ card, variant }) => {
      if (jogo && card.game !== jogo) return;
      const porCond = owned.conditionBreakdown(card.id, variant);
      if (!porCond.length) return;
      porCond.forEach(({ condition, quantity }) => {
        out.push({ id: card.id, q: quantity, c: condition, v: variant });
      });
    });
    return out;
  }

  function exportJogosDisponiveis(pares) {
    return shared.GAME_SLUGS.filter((g) => pares.some(({ card }) => card.game === g));
  }

  // `jogo` vazio = todos os jogos da tela (texto/CSV); no formato Liga o modal
  // manda o jogo escolhido, porque a Liga é por jogo.
  function exportTexto(pares, formato, jogo) {
    const ex = window.TCGExportLiga;
    if (!ex) return "";
    const byId = {};
    cardsById.forEach((card, id) => { byId[id] = card; });
    const jogos = exportJogosDisponiveis(pares);
    return ex.exportar(formato, exportEntradas(pares, jogo), byId, jogo || (jogos.length === 1 ? jogos[0] : ""));
  }

  // O modal em si (abas de formato, copiar/baixar) mora no src/export-ui.js,
  // dividido com a Lista de Desejo (2026-09-14). Aqui só entra a ORIGEM das
  // linhas e o escopo (showcase aberto ou os filtros de agora).
  function openExportModal() {
    const pares = exportPares();
    const jogos = exportJogosDisponiveis(pares);
    if (!window.TCGExportUI) return;
    window.TCGExportUI.abrir({
      titulo: t("export.title"),
      jogos,
      rotuloJogo: gameLabelOf,
      texto: (formato, jogo) => exportTexto(pares, formato, jogo),
      escopo: (n) => (openFolderId ? t("export.scopeFolder", { n }) : t("export.scope", { n })),
      arquivo: "colecao-sleevu"
    });
  }

  function bindExportButton() {
    const btn = document.getElementById("collectionExportBtn");
    if (!btn) return;
    btn.hidden = ownedCards().length === 0;
    btn.addEventListener("click", openExportModal);
  }

  function bindShareButton() {
    const btn = document.getElementById("collectionShareBtn");
    if (!btn) return;
    btn.hidden = ownedCards().length === 0;
    btn.addEventListener("click", async () => {
      const original = t("collection.share");
      // Botão SÓ-ÍCONE: o rótulo vive num <span> escondido (leitor de tela +
      // aria-live); o feedback VISUAL de sucesso é o ✓ no lugar do ícone.
      const setLabel = (txt) => { (btn.querySelector("span") || btn).textContent = txt; };
      const setOk = (on) => btn.classList.toggle("is-ok", !!on);
      // Perfil público: compartilha o link VIVO (sempre atualizado) em vez de um
      // snapshot. Sem perfil público, cai no snapshot de sempre.
      const live = shared.publicProfileUrl();
      if (live) {
        try { await navigator.clipboard.writeText(live); setLabel(t("collection.share.copiedLive")); setOk(true); }
        catch (e) { shared.caixaDeTexto({ titulo: t("collection.share.copyManual"), valor: live, leitura: true }); }
        setTimeout(() => { setLabel(original); setOk(false); }, 2500);
        return;
      }
      btn.disabled = true; setLabel(t("collection.share.creating"));
      const res = await shared.createShare("collection", null, buildShareData());
      btn.disabled = false;
      if (res && res.id) {
        const link = `${window.SLEEVU.origem}${window.location.pathname.replace(/[^/]*$/, "")}collection?s=${res.id}`;
        try { await navigator.clipboard.writeText(link); setLabel(t("collection.share.copied")); setOk(true); }
        catch (e) { shared.caixaDeTexto({ titulo: t("collection.share.copyManual"), valor: link, leitura: true }); setLabel(original); }
      } else {
        alert(res && res.error === "auth" ? t("collection.share.needLogin") : t("collection.share.error"));
        setLabel(original);
      }
      setTimeout(() => { setLabel(original); setOk(false); }, 2500);
    });
  }

  // O item do payload (perfil público, link compartilhado) no formato que a
  // ficha lê. Raridade e total do set vêm do catálogo quando a carta está
  // carregada: payload antigo não trazia a raridade, e nenhum traz o total.
  function cartaDoItem(it) {
    const c = cardsById.get(it.id) || {};
    // `tournament`: o payload não leva o campo; a carta do catálogo, quando
    // já chegou, sim — sem ele a PR作-19 perdia a etiqueta no perfil público.
    return { name: it.n, number: it.num, set: it.s, setId: c.setId, setTotal: c.setTotal, rarity: it.r || c.rarity, language: it.lang, game: it.g, tournament: c.tournament };
  }
  // Preço do item: graded mostra o valor graded (gv); venda, o PREÇO DE VENDA
  // (sp); senão, mercado. A CONDIÇÃO da carta à venda vem aqui, colada no
  // preço: ela é parte da oferta, não do tipo — até 2026-11-23 ia na linha da
  // versão ("Normal NM"), como se fosse um acabamento.
  function precoDoItem(it) {
    if (it.gv != null && it.gv > 0) return `<p class="tile-price sale-price-tag">${escapeHtml(shared.formatMoney(it.cur || "BRL", it.gv))}</p>`;
    if (it.sp != null && it.sp > 0) {
      return `<p class="tile-price sale-price-tag">${escapeHtml(shared.formatMoney(it.cur || "BRL", it.sp))}${it.cond ? `<span class="cond-badge">${escapeHtml(it.cond)}</span>` : ""}</p>`;
    }
    const val = fromBRL(it.vbrl || 0);
    return val > 0 ? `<p class="tile-price">${escapeHtml(shared.formatMoney(shared.getCurrency(), val))}</p>` : "";
  }
  // Versão do item com a quantidade ("Foil ×2"), pro tipo da ficha.
  const versaoDoItem = (it) => `${escapeHtml(it.v)}${it.q > 1 ? ` ×${it.q}` : ""}`;

  function atributosGraduada(it) {
    if (!it.co) return "";
    return ` data-graded-company="${escapeAttribute(it.co)}" data-graded-grade="${escapeAttribute(it.gr || "")}" data-graded-pristine="${it.pr ? 1 : 0}"`;
  }

  function sharedTile(it) {
    // sizes: é a mesma .card-grid da página do set. Sem ele o <img> não ganha
    // srcset e fica preso na variante de 300 px — num celular DPR 3 o tile
    // pede ~420 px e a carta aparecia esticada 1,4x (medido em 13/10/2026).
    const img = shared.localizedImg(it.img, { alt: it.n, fallback: it.fb, loading: "lazy", thumb: true, sizes: shared.SIZES_CARD_TILE }) || shared.cardBackPlaceholder();
    // A MESMA ficha da coleção do dono (capsula.js). Slab graduado: o selo da
    // graduadora é a primeira etiqueta; carta comum: a versão leva a
    // quantidade ("Foil ×2").
    const ficha = capsula.ficha(cartaDoItem(it), it.co
      ? { variant: it.v, graded: { company: it.co, grade: it.gr, pristine: it.pr } }
      : { variant: it.v, tipo: versaoDoItem(it) });
    return `<article class="card-tile shared-tile${it.co ? " graded-tile graded-grid-tile" : ""}">
      <div class="card-image"><button type="button" class="image-open" data-preview-card-id="${escapeAttribute(it.id)}" data-preview-variant="${escapeAttribute(it.v)}"${atributosGraduada(it)} aria-label="${escapeAttribute(t("card.zoom", { name: it.n }))}">${img}</button></div>
      <div class="tile-info">
        ${ficha}
        ${capsula.base(precoDoItem(it))}
      </div>
    </article>`;
  }

  // Linha COMPACTA do tile do share/perfil: o mesmo molde do tile-compact do
  // shared.js (nome com bandeira · nº · set · raridade · variante/badge ·
  // preço), SEM imagem no DOM (o nome carrega a miniatura em data-hover-thumb).
  function sharedTileCompact(it) {
    const carta = cartaDoItem(it);
    const variante = it.co ? shared.gradedBadgeHtml({ company: it.co, grade: it.gr, pristine: it.pr }) : versaoDoItem(it);
    return `<article class="card-tile shared-tile tile-compact${it.co ? " graded-tile graded-grid-tile" : ""}">
      <button type="button" class="tile-name" data-preview-card-id="${escapeAttribute(it.id)}" data-preview-variant="${escapeAttribute(it.v)}"${atributosGraduada(it)} data-hover-thumb="${escapeAttribute(it.img || "")}">${shared.cardFlag(it.lang)}<span>${escapeHtml(capsula.nomeLimpo(carta, it.v).nome)}</span></button>
      <span class="tile-c-num">${escapeHtml(it.num || "")}</span>
      <span class="tile-c-set">${escapeHtml(it.s || "")}</span>
      <span class="tile-c-rar">${capsula.colunaRaridade(carta)}</span>
      <span class="tile-c-var">${variante}</span>
      <span class="tile-c-price">${precoDoItem(it)}</span>
    </article>`;
  }

  // Prepara o container de leitura (esconde a UI normal da coleção).
  // `opts.search`: mantém a BUSCA da página (o #searchInput — no celular ela já
  // mora no header, movida pelo initHeaderSearch) pro perfil público filtrar
  // as cartas do dono, como na tela logada. Sem ela (share ?s=), some junto.
  function prepareSharedView(opts) {
    const comBusca = !!(opts && opts.search);
    // .coll-head é a faixa "Coleção / ← Hub" do desktop (no celular o CSS já
    // a esconde): num perfil público ou share ela não faz sentido — o título é
    // o do dono, e o "← Hub" mandava o visitante pro hub pessoal de quem olha.
    // Com busca, some só o texto (.page-head-bar-text) e a busca fica no meio
    // da faixa, como na tela do dono.
    ["collection-subtitle", "collection-toolbar", "collection-dashboard"].forEach((c) => { const el = document.querySelector("." + c); if (el) el.hidden = true; });
    const head = document.querySelector(".coll-head");
    if (head) {
      head.hidden = !comBusca;
      const texto = head.querySelector(".page-head-bar-text");
      if (texto) texto.hidden = true;
    }
    if (!comBusca) { const busca = document.querySelector(".page-search"); if (busca) busca.hidden = true; }
    [elements.tabs, elements.groupsView, elements.cardsView, elements.dashboard, document.getElementById("collectionShareBtn"), document.getElementById("collectionExportBtn"), document.getElementById("collectionOnboarding")].forEach((el) => { if (el) el.hidden = true; });
    const sv = document.getElementById("sharedCollection");
    if (sv) { sv.hidden = false; sv.innerHTML = `<p class="empty-state">${escapeHtml(t("collection.shared.loading"))}</p>`; }
    return sv;
  }

  // `id` pode ser o id do share (?s=) OU um objeto share já montado (perfil
  // público). `profileNav` injeta o cabeçalho @handle + o link Coleção↔Vendas.
  async function renderSharedCollection(id, profileNav) {
    const sv = prepareSharedView();
    if (!sv) return;
    // Link de quem a pessoa bloqueou: o aviso no lugar do conteúdo.
    const alvoLink = typeof id === "string" ? { tipo: "link", alvo: id, nome: "" } : null;
    const den = window.TCGDenuncia;
    const pedido = alvoLink ? shared.fetchShare(id) : id;
    if (alvoLink && den && await den.barra(sv, alvoLink)) return;
    const share = await pedido;
    if (!share || share.kind !== "collection" || !share.data || !Array.isArray(share.data.items)) {
      sv.innerHTML = `<p class="empty-state">${escapeHtml(t("collection.shared.notFound"))}</p>`;
      return;
    }
    const allItems = share.data.items;
    const isFolder = share.data.scope === "folder"; // compartilhamento de UMA pasta
    const isTag = share.data.scope === "tag";        // lista/showcase de uma tag
    const isPasta = share.data.scope === "pasta";    // uma PASTA (pastas.html) — a coleção fatiada
    const isSale = share.data.scope === "sale";      // lista de vendas
    const isGraded = share.data.scope === "graded";  // cartas graduadas (slabs)
    const isWish = share.data.scope === "wishlist";  // lista de desejo (q=1 por variante)
    const saleCur = share.data.cur || "BRL";
    // Total: venda/graded somam o valor (sp/gv) na moeda do dono; senão valor de mercado.
    const bannerTotal = isGraded
      ? allItems.reduce((s, it) => s + (Number(it.gv) || 0), 0)
      : isSale
        ? allItems.reduce((s, it) => s + (Number(it.sp) || 0) * (it.q || 1), 0)
        : allItems.reduce((s, it) => s + fromBRL(it.vbrl || 0) * (it.q || 1), 0);
    const bannerMoney = (isSale || isGraded) ? shared.formatMoney(saleCur, bannerTotal) : shared.formatMoney(shared.getCurrency(), bannerTotal);
    const kindLabel = isWish ? t("wishlist.shared.label") : isGraded ? t("graded.shared.label") : isSale ? t("sales.shared.label") : isPasta ? t("pastas.shared.label") : isTag ? t("tags.shared.label") : (isFolder ? t("folders.shared.label") : "");
    // Convite pra criar a sua (2026-10-06): o lugar do botão no banner ficava
    // vazio em vendas/graded/desejos/coleção — justamente os links que mais vão
    // pros grupos de WhatsApp. Só pra quem chega sem conta; pasta/tag/lista
    // seguem com o "Salvar", que já é o próximo passo de quem abriu.
    const convite = (shared.getSession && shared.getSession()) ? ""
      : `<a class="primary binder-shared-cta" href="login">${escapeHtml(t("collection.shared.cta"))}</a>`;

    // Filtro de jogo (Todos + os jogos do link) — igual à página da coleção. Só
    // aparece quando o share tem MAIS DE UM jogo, pra quem está vendo conseguir
    // separar as coleções. O dashboard e a grade reagem ao filtro.
    // Os chips são SÓ os jogos que estão no link, na ordem de GAME_SLUGS (o
    // mesmo conserto que o perfil público já tinha): antes saía o GAME_SLUGS
    // inteiro, ~50 chips quase todos sem carta, empurrando a grade pra baixo.
    // Pasta, showcase e tag não ganham filtro nenhum (pedido do Fernando,
    // 2026-11-24): são um recorte que o dono já montou, e o painel
    // "Distribuição por jogo" logo abaixo já mostra a divisão.
    const gamesPresent = [...new Set(allItems.map((it) => it.g || "pokemon"))];
    const semFiltroDeJogo = isPasta || isFolder || isTag;
    let sharedFilter = "all";
    const filterHtml = !semFiltroDeJogo && gamesPresent.length > 1
      ? `<div class="collection-toolbar"><div id="sharedGameFilter" class="chip-filter game-filter" role="group" aria-label="Jogo">
          <button type="button" class="chip" data-game-filter="all" aria-pressed="true">${escapeHtml(t("filter.gameAll"))}</button>
          ${shared.GAME_SLUGS.filter((g) => gamesPresent.indexOf(g) >= 0).map((g) => `<button type="button" class="chip" data-game-filter="${g}" aria-pressed="false">${escapeHtml(gameLabelOf(g))}</button>`).join("")}
        </div></div>`
      : "";

    // Perfil (aba Coleção): SEM banner — o cabeçalho (nome/@/botão Vendas) vai pro
    // card de stats. Demais casos (vendas do perfil, pasta, share normal) usam banner.
    const banner = (profileNav && profileNav.identityInDash) ? "" : `
      <div class="binder-shared-banner">
        <div class="binder-shared-info">
          ${kindLabel ? `<span class="shared-kind">${escapeHtml(kindLabel)}</span>` : ""}
          ${profileNav ? `<a class="shared-kind" href="/users/${escapeAttribute(profileNav.handle)}">@${escapeHtml(profileNav.handle)}</a>` : ""}
          ${profileNav ? "" : `<strong>${(isTag || isPasta) && share.data.color ? `<span class="tag-dot" style="--tag:${shared.safeColor(share.data.color)}"></span> ` : ""}${escapeHtml(share.title || t("collection.shared.title"))}</strong>`}
          <span>${escapeHtml(tn("collection.shared.banner", allItems.length))} · ${escapeHtml(bannerMoney)}</span>
        </div>
        ${profileNav && profileNav.label
          ? `<button type="button" class="secondary" data-profile-nav>${escapeHtml(profileNav.label)}</button>`
          : (isFolder || isTag || isPasta ? `<button type="button" class="primary" id="sharedSaveBtn">${escapeHtml(t(isPasta ? "pastas.shared.save" : isTag ? "tags.shared.save" : "folders.shared.save"))}</button>` : (profileNav ? "" : convite))}
        ${alvoLink && den ? den.botao(alvoLink) : ""}
      </div>`;
    sv.innerHTML = `${(profileNav && profileNav.tabsHtml) || ""}${banner}${filterHtml}<div id="sharedBody"></div>`;

    // "Salvar na minha coleção": importa a pasta — cria uma pasta com o mesmo
    // nome, marca as cartas como suas e atribui a ela. Local (sem login).
    if (isFolder) {
      const saveBtn = document.getElementById("sharedSaveBtn");
      if (saveBtn) saveBtn.addEventListener("click", () => {
        const name = share.title || t("folders.untitled");
        if (!window.confirm(t("folders.shared.saveConfirm", { n: allItems.length, name }))) return;
        const f = folders.create(name);
        allItems.forEach((it) => {
          const store = ownedByGame[it.g] || ownedByGame.pokemon;
          if (store) store.add(it.id, it.v, shared.DEFAULT_CONDITION, it.q || 1);
          folders.assign(it.id, f.id);
        });
        alert(t("folders.shared.saved"));
        window.location.href = "collection"; // abre a coleção da pessoa
      });
    }

    // "Salvar na minha coleção" de uma TAG compartilhada (links antigos: quem
    // compartilhou ainda estava na versão com tags): vira uma LISTA, não uma
    // tag. Gravar no blob legado hoje seria escrever num formato que a UI não
    // mostra mais — a migração até resgataria depois, mas por um caminho torto.
    if (isTag) {
      const saveBtn = document.getElementById("sharedSaveBtn");
      if (saveBtn) saveBtn.addEventListener("click", () => {
        const name = share.title || t("tags.untitled");
        const listas = shared.createListStore();
        if (listas.atLimit()) { alert(t("lists.limit", { n: listas.LIST_LIMIT })); return; }
        if (!window.confirm(t("tags.shared.saveConfirm", { n: allItems.length, name }))) return;
        // Vinculada: a lista compartilhada afirma posse, e as cartas entram na
        // coleção logo abaixo — é a mesma semântica da tag que ela substitui.
        const lista = listas.create({ name, color: share.data.color, linked: true });
        if (!lista) { alert(t("lists.limit", { n: listas.LIST_LIMIT })); return; }
        allItems.forEach((it) => {
          const store = ownedByGame[it.g] || ownedByGame.pokemon;
          if (store) store.add(it.id, it.v, shared.DEFAULT_CONDITION, it.q || 1);
          listas.addEntry(lista.id, it.id, { v: it.v, q: it.q || 1 });
        });
        alert(t("tags.shared.saved"));
        window.location.href = `pastas?id=${encodeURIComponent(lista.id)}`;
      });
    }

    // "Salvar como pasta" de uma PASTA compartilhada (pastas.html): recria a
    // pasta com as mesmas cartas, versões, quantidades e condições — AVULSA,
    // sem tocar na coleção de quem salva (diferente da tag, que afirmava
    // posse): a pasta de alguém é uma lista, não uma declaração do que eu
    // tenho. O jogo só é fixado quando todas as cartas são do mesmo (senão
    // fica mista, como as migradas de tag).
    if (isPasta) {
      const saveBtn = document.getElementById("sharedSaveBtn");
      if (saveBtn) saveBtn.addEventListener("click", () => {
        const name = share.title || t("lists.untitled");
        const listas = shared.createListStore();
        if (listas.atLimit()) { alert(t("lists.limit", { n: listas.LIST_LIMIT })); return; }
        if (!window.confirm(t("pastas.shared.saveConfirm", { n: allItems.length, name }))) return;
        const jogos = [...new Set(allItems.map((it) => it.g).filter(Boolean))];
        const lista = listas.create({ name, color: share.data.color, linked: false, game: jogos.length === 1 ? jogos[0] : null });
        if (!lista) { alert(t("lists.limit", { n: listas.LIST_LIMIT })); return; }
        allItems.forEach((it) => listas.addEntry(lista.id, it.id, { v: it.v, q: it.q || 1, c: it.c }));
        alert(t("pastas.shared.saved"));
        window.location.href = `pastas?id=${encodeURIComponent(lista.id)}`;
      });
    }

    // (Re)desenha dashboard + grade conforme o filtro de jogo ativo. Venda não
    // tem dashboard (é só a lista de cartas + preços).
    function paintShared() {
      const items = sharedFilter === "all" ? allItems : allItems.filter((it) => (it.g || "pokemon") === sharedFilter);
      const total = items.reduce((s, it) => s + fromBRL(it.vbrl || 0) * (it.q || 1), 0);
      const dash = (isSale || isGraded) ? "" : sharedDashboardHtml(items, total, profileNav);
      document.getElementById("sharedBody").innerHTML =
        `${dash}<div class="card-grid">${items.map(sharedTile).join("")}</div>`;
      ajustaValoresHero();
    }
    paintShared();

    const filterEl = document.getElementById("sharedGameFilter");
    if (filterEl) filterEl.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-game-filter]");
      if (!chip || chip.dataset.gameFilter === sharedFilter) return;
      sharedFilter = chip.dataset.gameFilter;
      Array.from(filterEl.children).forEach((node) => node.setAttribute("aria-pressed", node === chip ? "true" : "false"));
      paintShared();
    });

    // Clicar na carta abre o preview (mesmo modal da coleção). O share é
    // desnormalizado, então carregamos as cartas DESSE share (por id, por jogo)
    // pra o preview ter o detalhe completo (raridade, artista, mercado…). Os
    // controles de posse/desejo agem na coleção de QUEM está vendo. (Delegado em
    // sv, então segue funcionando após o paintShared recriar a grade.)
    // Delegação ligada UMA vez no container (sobrevive aos re-renders do corpo).
    if (!sv.dataset.previewBound) {
      sv.dataset.previewBound = "1";
      sv.addEventListener("click", (event) => {
        const nav = event.target.closest("[data-profile-nav]");
        if (nav && sv._profileNav) { sv._profileNav(); return; }
        const btn = event.target.closest("[data-preview-card-id]");
        if (btn) preview.open(btn.dataset.previewCardId, btn.dataset.previewVariant);
      });
    }
    sv._profileNav = profileNav && profileNav.onNav ? profileNav.onNav : null;
    // null-proto: `it.g` vem do share de OUTRO usuário. Com {} um g="constructor"
    // fazia idsByGame[g] cair no Object.prototype.constructor (função), o `.push`
    // dava TypeError FORA do try abaixo e o preview parava de abrir. Aqui não há proto.
    const idsByGame = Object.create(null);
    allItems.forEach((it) => { const g = it.g || "pokemon"; (idsByGame[g] = idsByGame[g] || []).push(it.id); });
    try {
      const catalog = await shared.loadOwnedAcrossGames(idsByGame);
      (catalog.cards || []).forEach((card) => { cardsById.set(card.id, card); cardGameMap.set(card.id, card.game); });
    } catch (e) { /* sem catálogo: tiles seguem, só o preview não abre */ }
  }

  // Perfil público (/users/<handle> → ?u=). Layout espelha a coleção do dono:
  // DASHBOARD fixo no topo (identidade + stats, persistente) → ABAS (Toda Coleção /
  // Coleções / Vendas) → conteúdo. Auto-contido (payload curado, tiles em string).
  async function renderPublicProfile(handle) {
    const sv = prepareSharedView({ search: true });
    if (!sv) return;
    const alvoPerfil = { tipo: "perfil", alvo: handle, nome: "@" + String(handle).toLowerCase() };
    const den = window.TCGDenuncia;
    const pedido = shared.fetchPublicProfile(handle);
    if (den && await den.barra(sv, alvoPerfil)) return;
    const prof = await pedido;
    if (!prof || !prof.data) {
      sv.innerHTML = `<p class="empty-state">${escapeHtml(t("profile.notFound"))}</p>`;
      return;
    }
    const name = prof.display_name || ("@" + prof.handle);
    document.title = name + " · Sleevu";
    const col = (prof.data.collection && Array.isArray(prof.data.collection.items)) ? prof.data.collection : { items: [] };
    const sale = (prof.data.sales && Array.isArray(prof.data.sales.items)) ? prof.data.sales : { items: [], cur: "BRL" };
    const hasSales = sale.items.length > 0;
    // Pastas de venda (2026-09-27): cada item traz o slug da pasta (sg) e a
    // lista vem em sale.groups ({ id: slug, name }) — o slug é o que vai na URL
    // (/users/<h>/vendas/<slug>). Perfil publicado antes disso não tem pastas:
    // a aba Vendas segue a grade plana de sempre.
    const saleGroups = (Array.isArray(sale.groups) ? sale.groups : [])
      .filter((g) => g && g.id && sale.items.some((it) => it.sg === g.id));
    const collFolders = (Array.isArray(prof.data.folders) ? prof.data.folders : [])
      .filter((f) => col.items.some((it) => it.f === f.id))
      .sort((a, b) => (b.stars || 0) - (a.stars || 0));
    const hasFolders = collFolders.length > 0;
    const gradedList = (prof.data.graded && Array.isArray(prof.data.graded.items)) ? prof.data.graded.items : [];
    const setsMeta = (prof.data.setsMeta && typeof prof.data.setsMeta === "object") ? prof.data.setsMeta : {};
    const speciesTotals = (prof.data.speciesTotals && typeof prof.data.speciesTotals === "object") ? prof.data.speciesTotals : {};
    const artistTotals = (prof.data.artistTotals && typeof prof.data.artistTotals === "object") ? prof.data.artistTotals : {};
    const tagDefs = Array.isArray(prof.data.tags) ? prof.data.tags : [];
    const hasGraded = gradedList.length > 0;
    const hasTags = tagDefs.length > 0 && col.items.some((it) => (it.tg || []).length);
    const hasArtists = col.items.some((it) => it.a);
    // A aba de espécie fica SEMPRE na fileira (como na Minha Coleção): o
    // agrupamento é por personagem e funciona em qualquer jogo — o que muda é o
    // rótulo ("Pokémon" no filtro Pokémon, "Personagens" nos demais). Antes ela
    // só existia com carta de Pokémon, e a fileira mudava de proporção entre as duas telas.
    const hasPokemon = col.items.length > 0;
    const hasSets = col.items.length > 0;
    let abrirQuandoPronto;
    const itensDoPerfil = col.items.concat(sale.items, gradedList);
    const gamesPresent = [...new Set(itensDoPerfil.map((it) => it.g || "pokemon"))];
    const GROUPED = ["vitrine", "tags", "pokemon", "artists", "sets"]; // abas de grupos
    if (saleGroups.length) GROUPED.push("sale"); // Vendas em pastas: cards em pilha, como o Showcase
    const PROGRESS_MODES = ["pokemon", "artists", "sets"]; // grupos em linha de progresso
    // Abas "de cartas" (as mesmas isCardsLike da Minha Coleção: Coleção,
    // Showcase, Graded, Listas — e Vendas, que é grade plana): são as que
    // ganham a barra de filtros e a Visualização (grade/lista/compacta/fichário).
    const CARDS_LIKE = ["collection", "vitrine", "graded", "tags", "sale"];
    // ?t= abre direto numa aba (links "ver no perfil" de Vendas/Graded).
    const tParam = collParams.get("t");
    let mode = (hasSales && tParam === "sales") ? "sale"
      : (hasGraded && tParam === "graded") ? "graded"
      : "collection";
    let openId = null; // grupo aberto (coleção/tag/artista/set)
    let gFilter = "all";
    let cardSort = "value-desc"; // ordenação (em memória)
    // Filtros da aba "Toda Coleção" (os MESMOS da tela de Coleção): espécie,
    // set, idioma, raridade e faixa de valor. Em memória.
    let fPokemon = "", fSet = "", fLang = "", fRarity = "", fValue = "";
    // Visualização (grade/lista/compacta/fichário): a MESMA chave de preferência
    // da Minha Coleção — quem vê a sua em lista vê o perfil dos outros em lista.
    let cardView = "grid";
    try { cardView = shared.gridViewValue(localStorage.getItem("tcg-collection-view")); } catch (e) { /* ignora */ }
    // Busca do topo (o #searchInput da página, o mesmo da tela do dono): filtra
    // as cartas em TODAS as abas, como lá. O item do payload vira uma pseudo-
    // carta (cacheada nele) pra usar a MESMA régua do site (matchesCardQuery).
    const searchEl = document.getElementById("searchInput");
    let query = "";
    const pseudoCard = (it) => it._pc || (it._pc = { id: it.id, name: it.n, pokemonName: it.pk || "", dexId: it.dx || 0, number: it.num, set: it.s, artist: it.a || "", rarity: it.r || "", language: it.lang || "", variants: it.v ? [it.v] : [] });
    const matchesQ = (it) => !query || shared.matchesCardQuery(pseudoCard(it), query);
    // Fichário: o MESMO motor da Minha Coleção (binder-view.js) e a mesma chave
    // de nº de bolsos. Os tiles aqui são strings; o tileOf embrulha em nó.
    const binderView = window.TCGBinderView
      ? window.TCGBinderView.createBinderView({ root: sv, grid: null, storageKey: "tcg-collection-binder-pockets" })
      : null;
    let binderQueue = []; // grades de fichário a montar depois do innerHTML ([{ key, items }])
    // Barra de filtros RECOLHÍVEL atrás do botão "Filtros" do cartão-herói —
    // mesmo desenho da Minha Coleção, e a MESMA chave de preferência (quem
    // gosta de ver os filtros abertos vê nas duas telas).
    let filtersOpen = false;
    try { filtersOpen = localStorage.getItem("tcg-collector-filters-open") === "1"; } catch (e) { /* ignora */ }
    let groupSort = "name"; // abas de progresso (Sets/Pokémon/Artistas): "name" | "progress" | "release" | "dex"
    // Visualização das abas de progresso (grade por padrão, lista ou compacta),
    // a MESMA chave de preferência da Minha Coleção (o toggle é o mesmo, sem
    // fichário) — e o mesmo padrão: grade, como o resto do site.
    let groupsView = "grid";
    try { const v = localStorage.getItem("tcg-collection-groups-view"); if (["grid", "list", "compact"].indexOf(v) >= 0) groupsView = v; } catch (e) { /* ignora */ }
    // ── URL do perfil (2026-09-21): /users/<handle>[/<aba>[/<jogo>]/<grupo>] ──
    // Cada aba e cada grupo aberto têm link próprio (showcase, vendas, um set,
    // um artista…), com pushState/popstate — o "voltar" do navegador funciona
    // e o link copiado da barra abre no mesmo lugar. O _redirects já serve
    // qualquer profundidade de /users/* com a collection.html. Só vale com a
    // URL bonita: no fallback collection?u= a URL não é mexida.
    // Sets levam o jogo no caminho (/sets/pokemon/Base%20Set): o nome de set
    // não é único entre jogos, e o jogo também vira o filtro ao abrir o link.
    const TAB_SLUG = { collection: "", vitrine: "showcase", graded: "graded", tags: "listas", pokemon: "personagens", artists: "artistas", sets: "sets", sale: "vendas" };
    const SLUG_TAB = { sales: "sale" }; // alias do ?t=sales antigo
    Object.keys(TAB_SLUG).forEach((m) => { if (TAB_SLUG[m]) SLUG_TAB[TAB_SLUG[m]] = m; });
    const pathMode = /^\/users\//.test(location.pathname);
    function profilePath() {
      let p = "/users/" + encodeURIComponent(prof.handle);
      if (mode !== "collection") p += "/" + TAB_SLUG[mode];
      if (openId && GROUPED.indexOf(mode) >= 0) {
        if (mode === "sets") {
          const gp = groupsFor("sets").find((x) => x.id === openId);
          p += "/" + ((gp && gp.items[0] && gp.items[0].g) || "pokemon");
        }
        p += "/" + encodeURIComponent(openId);
      }
      return p;
    }
    function parseProfilePath() {
      const m = location.pathname.match(/^\/users\/[^/]+(?:\/(.*))?$/);
      const segs = (m && m[1] ? m[1].split("/") : []).filter(Boolean).map((sg) => { try { return decodeURIComponent(sg); } catch (e) { return sg; } });
      const out = { mode: null, openId: null, game: null };
      if (!segs.length || !SLUG_TAB[segs[0]]) return out;
      out.mode = SLUG_TAB[segs[0]];
      if (out.mode === "sets" && segs.length >= 3) { out.game = segs[1]; out.openId = segs.slice(2).join("/"); }
      else if (segs.length >= 2) out.openId = segs.slice(1).join("/");
      return out;
    }
    function syncUrl(push) {
      if (!pathMode) return;
      const p = profilePath();
      try {
        if (push && p !== location.pathname) history.pushState({ mode, openId, gFilter }, "", p);
        else history.replaceState({ mode, openId, gFilter }, "", p);
      } catch (e) { /* ignora */ }
    }
    // Aplica o que a URL pede (aba, jogo e grupo aberto), validando contra o
    // que o perfil TEM — aba sem conteúdo ou grupo que não existe cai na aba.
    function applyProfilePath() {
      const fp = parseProfilePath();
      if (!fp.mode) { mode = "collection"; openId = null; return; }
      const temAba = { collection: true, vitrine: hasFolders, graded: hasGraded, tags: hasTags, pokemon: hasPokemon, artists: hasArtists, sets: hasSets, sale: hasSales };
      mode = temAba[fp.mode] ? fp.mode : "collection";
      openId = null;
      if (fp.game && gamesPresent.indexOf(fp.game) >= 0) gFilter = fp.game;
      if (fp.openId && GROUPED.indexOf(mode) >= 0 && groupsFor(mode).some((x) => x.id === fp.openId)) openId = fp.openId;
    }
    // Título da aba do navegador acompanha (nome do dono · grupo aberto).
    function syncTitle() {
      const aberto = openId && GROUPED.indexOf(mode) >= 0 ? (groupsFor(mode).find((x) => x.id === openId) || {}).name : "";
      document.title = (aberto ? aberto + " · " : "") + name + " · Sleevu";
    }
    // Set ABERTO na aba Sets: chips Todas / Tenho / Faltando (os mesmos da
    // página do set), em memória e zerados ao trocar de set.
    let setOwnedFilter = "all";
    // Valores de mercado das cartas que FALTAM só se o dono mostra valores —
    // é a mesma chave que zera o vbrl das que ele tem.
    const showValues = !!prof.data.showValues;
    // Valor por item (na moeda atual): coleção em BRL (vbrl), graded/venda já na
    // moeda do dono (gv/sp). Dentro de cada modo os itens são homogêneos.
    const itemVal = (it) => it.vbrl != null ? fromBRL(it.vbrl) : (it.gv != null ? it.gv : (it.sp || 0));
    // Raridade/lançamento saem do payload (it.r) ou do catálogo do perfil
    // quando ele já baixou (cardsById) — graded/venda não trazem raridade.
    const rarityOf = (it) => it.r || ((cardsById.get(it.id) || {}).rarity || "");
    const releaseOf = (it) => String((cardsById.get(it.id) || {}).setReleaseDate || "");
    const gradeNumOf = (g) => { const n = parseFloat(String(g || "").replace(",", ".")); return isFinite(n) ? n : 0; };
    // Ordenar (src/ordenar.js, o mesmo da tela do dono). Famílias por aba: a
    // variação de preço só na coleção (no slab e na venda o valor do item não
    // é o de mercado da carta crua) e a Nota só no Graded. Escolha que não
    // existe na aba atual vale como o padrão, e o seletor mostra isso.
    const famsPerfil = () => "value set num name views rarity release"
      + (mode === "collection" ? " change pct" : "") + (mode === "graded" ? " grade" : "");
    const sortPerfil = () => ordenar.valida(cardSort, famsPerfil());
    function sortItems(arr) {
      return arr.slice().sort(ordenar.compara(sortPerfil(), {
        carta: (it) => ({ id: it.id, name: it.n, number: it.num, set: it.s, rarity: rarityOf(it), setReleaseDate: releaseOf(it), game: it.g || "pokemon" }),
        preco: itemVal, // 1 conversão de moeda por item (o compara memoiza)
        nota: (it) => gradeNumOf(it.gr),
        depois: () => renderContent()
      }));
    }
    // Espécie/personagem do item (igual à Coleção): pokemonName ou derivado do nome.
    const speciesOf = (it) => it.pk || speciesName(it.n);
    // Faixa de valor ("min-max" na moeda atual; max vazio = sem teto), igual à
    // da Minha Coleção — só que sobre o valor do item do payload, não do catálogo.
    function matchesValueRange(it) {
      if (!fValue) return true;
      const [min, max] = fValue.split("-").map((x) => (x === "" ? null : Number(x)));
      const v = itemVal(it);
      return (min == null || v >= min) && (max == null || v <= max);
    }
    // Aplica a busca e os filtros da barra. Em TODAS as abas, como na Minha
    // Coleção (lá os grupos nascem das cartas já filtradas).
    function applyColFilters(items) {
      return items.filter((it) =>
        matchesQ(it) &&
        (!fPokemon || speciesOf(it) === fPokemon) &&
        (!fSet || it.s === fSet) &&
        (!fLang || (it.lang || "") === fLang) &&
        (!fRarity || rarityOf(it) === fRarity) &&
        matchesValueRange(it));
    }
    function sortGroupsByValue(groups) {
      // Soma do grupo pré-computada 1x (o reduce por comparação era O(n·g log g)).
      const gv = shared.memoValue((gp) => gp.items.reduce((s, it) => s + itemVal(it) * (it.q || 1), 0));
      return groups.slice().sort((a, b) => cardSort === "value-asc" ? gv(a) - gv(b) : gv(b) - gv(a));
    }

    // Rótulos IGUAIS aos da Minha Coleção: as tags viraram "Listas"
    // (docs/LISTAS.md) e a aba de espécie segue o filtro de jogo — "Pokémon"
    // só no filtro Pokémon, "Personagens" nos demais e no Todos (a mesma regra
    // do syncGameTabs()). Uma função só: a fileira de abas e o título das abas
    // de progresso leem daqui, como na tela do dono.
    const TAB_LABEL = {
      collection: "nav.collection", vitrine: "collection.tab.folders", graded: "nav.graded",
      tags: "nav.lists", artists: "collection.tab.artists", sets: "collection.tab.sets", sale: "nav.sales"
    };
    function tabLabel(m) {
      if (m === "pokemon") return gFilter === "pokemon" ? t("toolbar.pokemon") : t("toolbar.characters");
      return TAB_LABEL[m] ? t(TAB_LABEL[m]) : "";
    }
    function tabsHtml() {
      const tab = (m, on) => on ? `<button type="button" class="prof-tab${mode === m ? " is-active" : ""}" data-profile-tab="${m}">${escapeHtml(tabLabel(m))}</button>` : "";
      // A classe .collection-tabs entra junto: é ela que dá às abas a rolagem
      // horizontal do celular.
      return `<div class="prof-tabs collection-tabs">
        ${tab("collection", true)}
        ${tab("vitrine", hasFolders)}
        ${tab("graded", hasGraded)}
        ${tab("tags", hasTags)}
        ${tab("pokemon", hasPokemon)}
        ${tab("artists", hasArtists)}
        ${tab("sets", hasSets)}
        ${tab("sale", hasSales)}
      </div>`;
    }

    // Barra de filtros da aba "Toda Coleção" — MESMOS campos, MESMA ordem e
    // MESMA moldura da tela de Coleção (Pokémon/Personagem, Set, Idioma,
    // Raridade, Valor, Ordenar), recolhida atrás do botão "Filtros" do cartão-
    // herói. A Visualização (grade/lista) saiu daqui e foi pro canto do cartão, como lá.
    function filterBarHtml() {
      if (!cardsLike()) return "";
      const pool = col.items.filter((it) => gFilter === "all" || (it.g || "pokemon") === gFilter);
      const uniq = (arr) => Array.from(new Set(arr.filter(Boolean)));
      const opts = (values, sel, fmt) => `<option value="">${escapeHtml(t("filter.all.m"))}</option>` +
        values.map((v) => `<option value="${escapeAttribute(v)}"${v === sel ? " selected" : ""}>${escapeHtml(fmt ? fmt(v) : v)}</option>`).join("");
      const pkLabel = gFilter !== "pokemon" && gFilter !== "all" ? t("toolbar.characters") : t("toolbar.pokemon");
      const species = uniq(pool.map(speciesOf)).sort((a, b) => a.localeCompare(b));
      const sets = uniq(pool.map((it) => it.s)).sort((a, b) => a.localeCompare(b));
      const langs = uniq(pool.map((it) => it.lang));
      const rarities = shared.sortRarities(uniq(pool.map((it) => it.r)));
      // Faixas de valor com o símbolo da moeda atual, como no hydrateFilters().
      const sym = shared.currencySymbol();
      const faixas = [["0-10", `≤ ${sym} 10`], ["10-50", `${sym} 10–50`], ["50-200", `${sym} 50–200`], ["200-", `${sym} 200+`]];
      return `<section id="profileFilters" class="toolbar collection-filters${filtersOpen ? "" : " is-collapsed"}" aria-label="${escapeAttribute(t("filters.show"))}" data-own-toggle>
        <div><label>${escapeHtml(pkLabel)}</label><select data-pf-filter="pokemon">${opts(species, fPokemon)}</select></div>
        <div><label>${escapeHtml(t("toolbar.set"))}</label><select data-pf-filter="set">${opts(sets, fSet)}</select></div>
        <div><label>${escapeHtml(t("toolbar.language"))}</label><select data-pf-filter="lang">${opts(langs, fLang, langOptionLabel)}</select></div>
        <div><label>${escapeHtml(t("toolbar.rarity"))}</label><select data-pf-filter="rarity">${(`<option value="">${escapeHtml(t("filter.all.f"))}</option>` + rarities.map((v) => `<option value="${escapeAttribute(v)}"${v === fRarity ? " selected" : ""}>${escapeHtml(v)}</option>`).join(""))}</select></div>
        <div><label>${escapeHtml(t("toolbar.value"))}</label><select data-pf-filter="value">${`<option value="">${escapeHtml(t("filter.all.m"))}</option>` + faixas.map(([v, l]) => `<option value="${v}"${v === fValue ? " selected" : ""}>${escapeHtml(l)}</option>`).join("")}</select></div>
        <div class="sort-select srt-host"><label>${escapeHtml(t("sort.label"))}</label><select data-profile-sort data-ordenar>${ordenar.opcoes(famsPerfil(), sortPerfil())}</select></div>
      </section>`;
    }

    // Ações acima da grade — o MESMO lugar da Minha Coleção (a linha
    // .results-header-cards, na ponta direita), e não mais o canto do cartão do
    // topo: no trilho de cartões (2026-09-20) o cartão é estreito demais pra
    // elas. São as da Coleção menos as que só o dono pode fazer (Selecionar,
    // Exportar, Compartilhar): Ordenar (nas abas sem barra de filtros),
    // "Filtros" (só onde há barra pra abrir) e Visualização (grade/lista) nas abas de
    // grade plana. Ícones idênticos aos do collection.html — é o mesmo botão.
    function actionsRowHtml() {
      if (!cardsLike()) return "";
      // O Ordenar mora na barra de filtros (como na tela do dono); aqui ficam o
      // "Filtros" e a Visualização com os MESMOS 4 modos do collection.html:
      // grade, lista, compacta e fichário (o número no canto é o nº de bolsos).
      const filtros = `<button type="button" class="secondary" data-pf-filters aria-expanded="${filtersOpen}" aria-controls="profileFilters"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M7.5 12h9M10.5 18h3"/></svg><span>${escapeHtml(t("filters.show"))}</span></button>`;
      const btn = (v, label, inner, extra) => `<button type="button" class="view-toggle-btn${extra || ""}" data-pf-view="${v}" aria-pressed="${cardView === v}" aria-label="${escapeAttribute(label)}" title="${escapeAttribute(label)}">${inner}</button>`;
      const visual = `<div class="view-toggle" role="group" aria-label="${escapeAttribute(t("toolbar.view"))}">
            ${btn("grid", t("aria.viewGrid"), VISTA_IC.grid)}
            ${btn("list", t("aria.viewList"), VISTA_IC.list)}
            ${btn("compact", t("view.compact"), VISTA_IC.compact)}
            ${binderView ? btn("binder", t("view.binder"), `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="3" width="14" height="18" rx="2"/><path d="M4 7.5h4M4 12h4M4 16.5h4"/></svg><span class="view-toggle-badge" data-binder-badge aria-hidden="true">9</span>`, " view-toggle-binder") : ""}
          </div>`;
      return `<section class="results-header results-header-cards"><div class="results-actions">${filtros}${visual}</div></section>`;
    }
    // Abas de CARTAS (ver CARDS_LIKE): barra de filtros + Visualização. As de
    // progresso (Personagens/Artistas/Sets) têm layout próprio.
    function cardsLike() { return CARDS_LIKE.indexOf(mode) >= 0; }
    // Grade de tiles na visualização atual. Grade/lista/compacta são a mesma
    // grade com classe (applyGridViewClasses); o fichário monta páginas depois
    // que o HTML entra no DOM (mountBinders) — aqui só fica a grade vazia.
    function gridHtml(items, extraClass) {
      const cls = cardView === "list" ? " is-list" : cardView === "compact" ? " is-compact" : cardView === "binder" && binderView ? " is-binder" : "";
      if (cls === " is-binder") {
        const key = String(binderQueue.length);
        binderQueue.push({ key, items });
        return `<div class="card-grid is-binder${extraClass || ""}" data-pf-binder="${key}"></div>`;
      }
      return `<div class="card-grid${cls}${extraClass || ""}">${items.map(tileHtml).join("")}</div>`;
    }
    function tileHtml(it) { return cardView === "compact" ? sharedTileCompact(it) : sharedTile(it); }
    function mountBinders(root) {
      const fila = binderQueue; binderQueue = [];
      if (!binderView || !fila.length) return;
      fila.forEach(({ key, items }) => {
        const grid = root.querySelector(`[data-pf-binder="${key}"]`);
        if (!grid) return;
        binderView.render(items, (it) => { const w = document.createElement("div"); w.innerHTML = sharedTile(it); return w.firstElementChild; }, { grid });
      });
    }
    function paintViewToggle() {
      if (binderView) binderView.paintToggle(sv.querySelector('[data-pf-view="binder"]'));
    }
    // Itens da coleção no filtro de jogo atual — a base do dashboard e das
    // distribuições do trilho.
    function dashItems() {
      return gFilter === "all" ? col.items : col.items.filter((it) => (it.g || "pokemon") === gFilter);
    }
    // Uma entrada por CARTA (o payload é um item por carta+VARIANTE: quem tem a
    // Normal e a Holo da mesma carta contaria a raridade dela duas vezes).
    function distinctItems(items) {
      const vistos = new Set();
      return items.filter((it) => {
        if (vistos.has(it.id)) return false;
        vistos.add(it.id);
        return true;
      });
    }
    // Distribuições do trilho — os MESMOS cartões da Minha Coleção e da página
    // do set (src/insights.js), sobre as cartas DISTINTAS do perfil.
    // A raridade sai do próprio payload (it.r). O TIPO de carta não: o payload
    // não carrega categoria/tipo, então ele só entra depois que o catálogo do
    // perfil termina de baixar (ver o fim de renderPublicProfile) — e só se o
    // catálogo trouxe TODAS as cartas, senão o gráfico mostraria uma
    // distribuição de meia coleção como se fosse a inteira.
    // O data-pf-insight marca os cartões que o renderInsights() troca sozinho.
    function insightsHtml(items) {
      if (!window.TCGInsights) return "";
      const marca = (html) => (html ? html.replace("<article ", "<article data-pf-insight ") : "");
      const unicas = distinctItems(items);
      const doCatalogo = unicas.map((it) => cardsById.get(it.id)).filter(Boolean);
      const tipo = doCatalogo.length === unicas.length
        ? window.TCGInsights.typeCard(doCatalogo, (card) => card.game || gameOf(card.id))
        : "";
      return marca(window.TCGInsights.rarityCard(unicas.map((it) => ({ rarity: it.r || "" })))) + marca(tipo);
    }
    // Catálogo chegou: só as distribuições são refeitas (o trilho inteiro não —
    // redesenhá-lo zeraria a rolagem horizontal dele no celular).
    function renderInsights() {
      const rail = sv.querySelector(".set-insights-rail");
      if (!rail) return;
      rail.querySelectorAll("[data-pf-insight]").forEach((el) => el.remove());
      rail.insertAdjacentHTML("beforeend", insightsHtml(dashItems()));
    }
    // Dashboard SEMPRE da coleção (visão geral do perfil); reage ao filtro de jogo.
    function dashHtml() {
      const items = dashItems();
      // Total = cartas raw + slabs graded (igual à Minha Coleção). gv vem na moeda
      // do dono; converte pra moeda atual. Antes o graded ficava de fora (link < coleção).
      const cur = shared.getCurrency();
      const rawTotal = items.reduce((s, it) => s + fromBRL(it.vbrl || 0) * (it.q || 1), 0);
      const gradedTotal = gradedList
        .filter((it) => gFilter === "all" || (it.g || "pokemon") === gFilter)
        .reduce((s, it) => { const v = shared.convertMoney(it.gv || 0, it.cur || "BRL", cur); return s + (v == null ? (it.gv || 0) : v); }, 0);
      return sharedDashboardHtml(items, rawTotal + gradedTotal, { name, handle: prof.handle, acao: den ? den.botao(alvoPerfil) : "" }, { hero: true, insights: insightsHtml(items) });
    }
    // Abas do perfil, na ordem da fileira (só as que têm conteúdo).
    function tabList() {
      return [["collection", true], ["vitrine", hasFolders], ["graded", hasGraded], ["tags", hasTags], ["pokemon", hasPokemon], ["artists", hasArtists], ["sets", hasSets], ["sale", hasSales]]
        .filter(([, on]) => on).map(([m]) => m);
    }
    function gameFilterHtml() {
      const chip = (g, label) => `<button type="button" class="chip" data-game-filter="${g}" aria-pressed="${gFilter === g}">${escapeHtml(label)}</button>`;
      // Só os jogos que ESTÃO no perfil (era GAME_SLUGS inteiro — 13 chips, a
      // maioria sem uma carta sequer), na ordem de GAME_SLUGS, e dentro da
      // MESMA moldura da Coleção (.game-filter-panel), CENTRADA como lá
      // (.collection-toolbar-centered). É o setGameFilterScope da tela do dono,
      // escrito à mão: aqui os chips não vêm do HTML.
      const lista = shared.GAME_SLUGS.filter((g) => gamesPresent.indexOf(g) >= 0);
      const jogos = gamesPresent.length > 1
        ? `<div id="sharedGameFilter" class="chip-filter game-filter game-filter-panel" role="group" aria-label="Jogo">
        ${chip("all", t("filter.gameAll"))}${lista.map((g) => chip(g, gameLabelOf(g))).join("")}
      </div>`
        : "";
      // CELULAR: as abas viram um <select> ao lado do de jogo, na MESMA linha
      // acima dos cartões do resumo — o desenho da Minha Coleção
      // (initTabsSelect): a fileira .prof-tabs some por CSS (≤600px) e este
      // select a espelha. Com um jogo só, o select fica com a linha inteira e
      // no desktop a faixa some (.prof-toolbar-solo), como lá.
      const abas = `<select class="collection-tabs-select" data-profile-tabs-select aria-label="${escapeAttribute(t("aria.collectionViews"))}">${tabList().map((m) => `<option value="${m}"${mode === m ? " selected" : ""}>${escapeHtml(tabLabel(m))}</option>`).join("")}</select>`;
      return `<div class="collection-toolbar collection-toolbar-centered has-tabs-select${jogos ? "" : " prof-toolbar-solo"}">${jogos}${abas}</div>`;
    }
    function syncTabsSelect() {
      const sel = sv.querySelector("[data-profile-tabs-select]");
      if (sel && sel.value !== mode) sel.value = mode;
    }
    // Grupos das abas-vitrine (Coleções/Tags/Artistas/Sets): {id,name,color?,stars?,cover?,items}.
    function groupsFor(m) {
      const inG = (it) => gFilter === "all" || (it.g || "pokemon") === gFilter;
      // Busca e filtros da barra valem aqui também (na Minha Coleção os grupos
      // saem de ownedCards(), que já vem filtrado). Uma pasta que fica vazia
      // com o filtro some da vitrine, como lá.
      const base = applyColFilters(col.items);
      if (m === "vitrine") return collFolders.map((f) => ({ id: f.id, name: f.name || t("folders.untitled"), stars: f.stars || 0, cover: f.cover, items: base.filter((it) => it.f === f.id && inG(it)) })).filter((gp) => gp.items.length);
      if (m === "tags") return tagDefs.map((tg) => ({ id: tg.id, name: tg.name || t("tags.untitled"), color: tg.color, items: base.filter((it) => (it.tg || []).indexOf(tg.id) >= 0 && inG(it)) })).filter((gp) => gp.items.length);
      if (m === "pokemon" || m === "artists" || m === "sets") {
        const grupos = new Map();
        for (const it of base) {
          const nome = m === "pokemon" ? speciesOf(it) : m === "artists" ? it.a : it.s;
          if (!nome) continue;
          if (!grupos.has(nome)) grupos.set(nome, { id: nome, name: nome, items: [] });
          if (inG(it)) grupos.get(nome).items.push(it);
        }
        const nomes = [...grupos.keys()];
        if (m !== "pokemon") nomes.sort();
        return nomes.map((n) => grupos.get(n)).filter((gp) => gp.items.length);
      }
      if (m === "sale") {
        const itens = applyColFilters(sale.items);
        return saleGroups.map((g) => ({ id: g.id, name: g.name || g.id, sale: true, items: itens.filter((it) => it.sg === g.id && inG(it)) })).filter((gp) => gp.items.length);
      }
      return [];
    }
    // Abas Sets/Pokémon/Artistas: MESMO visual da Coleção (linhas de progresso com
    // arte + possuídas/total + barra + %). Totais vêm do payload (setsMeta / species
    // Totals / artistTotals). Denominador = total do catálogo; se faltar, = possuídas.
    function groupsProgressHtml(mode) {
      const fmtPct = (p) => (p >= 10 ? Math.round(p) : Math.round(p * 10) / 10);
      // Sets: o total vem do payload (setsMeta, do índice); quando o catálogo
      // do perfil já baixou (chunks inteiros), a contagem real dele vale mais —
      // cobre payload antigo, publicado quando o total saía zerado da borda.
      // Carta bônus (shared.isBonusCard) fica fora do X/Y do set, dos dois lados.
      const totalOf = (name, gp) => mode === "sets" ? ((gp && cartasDaEdicao(gp).filter((card) => !shared.isBonusCard(card)).length) || (setsMeta[name] && setsMeta[name].t) || 0)
        : mode === "pokemon" ? (speciesTotals[name] || 0) : (artistTotals[name] || 0);
      const artOf = (gp) => {
        const initial = `<span class="progress-row-initial">${escapeHtml((gp.name || "?").charAt(0).toUpperCase())}</span>`;
        if (mode === "sets") {
          // Grade: o LOGO (largo, é a arte grande do cartão); lista: o símbolo.
          // Payload antigo (sem lg): o logo sai do catálogo, quando ele baixou.
          const sm = setsMeta[gp.name] || {};
          const logo = sm.lg || setFieldFromCatalog(gp.name, "setLogo");
          const simbolo = sm.sy || setFieldFromCatalog(gp.name, "setSymbol");
          const arte = groupsView === "grid" ? (logo || simbolo) : (simbolo || logo);
          return arte ? shared.localizedImg(arte, { loading: "lazy" }) : initial;
        }
        if (mode === "pokemon") { const it = gp.items.find((x) => x.dx); return it ? `<img loading="lazy" src="${escapeAttribute(shared.spriteUrl(it.dx))}" alt="">` : initial; }
        return initial; // artistas
      };
      // Lançamento: o set pela data dele; artista/personagem pela carta MAIS
      // RECENTE que o dono tem (a mesma régua da Minha Coleção). Mais novo primeiro.
      const setDate = (s) => ((setsMeta[s] && setsMeta[s].rd) || setFieldFromCatalog(s, "setReleaseDate") || "");
      const releaseOf = (gp) => mode === "sets" ? setDate(gp.name) : gp.items.reduce((m, it) => { const d = setDate(it.s); return d > m ? d : m; }, "");
      const dexOf = (gp) => gp.items.reduce((m, it) => (it.dx && it.dx < m ? it.dx : m), 9999);
      const groups = groupsFor(mode).map((gp) => {
        const ownedN = new Set(gp.items.map((it) => it.id).filter((id) => mode !== "sets" || !shared.isBonusCard(id))).size;
        const total = Math.max(ownedN, totalOf(gp.name, gp));
        return { gp, ownedN, total, pct: total ? (ownedN / total) * 100 : 0,
          release: groupSort === "release" ? releaseOf(gp) : "",
          dex: groupSort === "dex" ? dexOf(gp) : 0 };
      });
      const sortNow = (groupSort === "dex" && mode !== "pokemon") ? "name" : groupSort;
      if (sortNow === "progress") groups.sort((a, b) => b.pct - a.pct || a.gp.name.localeCompare(b.gp.name));
      else if (sortNow === "release") groups.sort((a, b) => b.release.localeCompare(a.release) || a.gp.name.localeCompare(b.gp.name));
      else if (sortNow === "dex") groups.sort((a, b) => a.dex - b.dex || a.gp.name.localeCompare(b.gp.name));
      else groups.sort((a, b) => a.gp.name.localeCompare(b.gp.name));
      const chip = (v, k) => `<button type="button" class="chip" data-group-sort="${v}" aria-pressed="${sortNow === v}">${escapeHtml(t(k))}</button>`;
      // Visualização: o MESMO toggle das grades de cartas, sem o fichário.
      const vbtn = (v, label, inner) => `<button type="button" class="view-toggle-btn" data-pg-view="${v}" aria-pressed="${groupsView === v}" aria-label="${escapeAttribute(label)}" title="${escapeAttribute(label)}">${inner}</button>`;
      const viewToggle = `<div class="view-toggle" role="group" aria-label="${escapeAttribute(t("toolbar.view"))}">${vbtn("grid", t("aria.viewGrid"), VISTA_IC.grid)}${vbtn("list", t("aria.viewList"), VISTA_IC.list)}${vbtn("compact", t("view.compact"), VISTA_IC.compact)}</div>`;
      const listCls = groupsView === "grid" ? " is-grid" : groupsView === "compact" ? " is-compact" : "";
      const rows = groups.map((g) => `<button type="button" class="progress-row" data-vitrine-open="${escapeAttribute(g.gp.id)}">
          <div class="progress-row-art">${artOf(g.gp)}</div>
          <div class="progress-row-body">
            <div class="progress-row-title"><strong>${escapeHtml(g.gp.name)}</strong><span class="row-count">${g.ownedN}/${g.total}</span></div>
            <div class="progress-bar"><span style="width:${Math.min(100, g.pct).toFixed(1)}%"></span></div>
            <p class="progress-row-meta">${escapeHtml(tn("count.cards", g.total) + " · " + fmtPct(g.pct) + "%")}</p>
          </div>
        </button>`).join("");
      // MESMA linha de título da Minha Coleção: o nome da aba à esquerda e o
      // "Ordenar:" com os chips na ponta direita. Sem o bloco-resumo geral
      // (saiu das duas telas em 2026-09-21): o progresso é por linha.
      return `<section class="results-header">
          <h2>${escapeHtml(tabLabel(mode))}</h2>
          <div class="results-actions results-sort"><span>${escapeHtml(t("sort.label"))}</span><div class="chip-filter">${mode === "pokemon" ? chip("dex", "sort.dex") : ""}${chip("name", "sort.name")}${chip("progress", "sort.progress")}${chip("release", "sort.releaseDate")}</div>${viewToggle}</div>
        </section>
        <div class="progress-row-list${listCls}">${rows}</div>`;
    }
    // Estrelas SÓ de leitura (as da tela do dono são botões que gravam).
    const starsRo = (n) => { let h = ""; for (let i = 1; i <= 3; i++) h += `<span class="coll-star${i <= n ? " on" : ""}">★</span>`; return `<span class="coll-stars">${h}</span>`; };
    // Card de SHOWCASE (vitrine): o MESMO card em PILHA da Minha Coleção
    // (folderSectionHtml, is-collapsed): até 3 cartas em leque na capa, tag do
    // jogo + contagem sobre a capa, nome + estrelas e valor embaixo — só sem as
    // ações do dono (compartilhar / ⋯). Antes o perfil tinha um card próprio
    // (barra de título + capa única), e as duas telas não batiam (2026-09-21).
    // O card inteiro é um botão (abre o showcase), por isso só spans dentro.
    // Pasta de VENDA (gp.sale, 2026-09-27) usa o MESMO card: o valor é a soma
    // dos preços de venda (sp, na moeda do dono), a capa é a carta mais cara e
    // não há estrelas.
    const saleVal = (it) => it.sp || 0;
    const groupVal = (gp, items) => (items || gp.items).reduce((s, it) => s + (gp && gp.sale ? saleVal(it) : fromBRL(it.vbrl || 0) * (it.q || 1)), 0);
    const groupMoney = (gp, v) => shared.formatMoney(gp && gp.sale ? (sale.cur || "BRL") : shared.getCurrency(), v);
    function pileCard(gp) {
      const val = groupVal(gp);
      let cover = gp.cover ? gp.items.find((it) => it.id === gp.cover) : null;
      if (!cover) cover = gp.items.slice().sort((a, b) => gp.sale ? saleVal(b) - saleVal(a) : (b.vbrl * b.q) - (a.vbrl * a.q))[0];
      const seen = new Set();
      const fan = [];
      [cover, ...gp.items].forEach((it) => {
        if (!it || seen.has(it.id) || fan.length >= 3) return;
        seen.add(it.id);
        fan.push(it);
      });
      const fanImg = (it) => shared.localizedImg(it.img, { alt: "", fallback: it.fb, loading: "lazy", thumb: true });
      const pileHtml = fan.length
        ? `${fan[1] ? `<span class="coll-pile-card coll-pile-l">${fanImg(fan[1])}</span>` : ""}${fan[2] ? `<span class="coll-pile-card coll-pile-r">${fanImg(fan[2])}</span>` : ""}<span class="coll-pile-card coll-pile-front">${fanImg(fan[0])}</span>`
        : `<span class="coll-card-empty">${escapeHtml(t("folders.empty"))}</span>`;
      const gset = new Set(gp.items.map((it) => it.g).filter(Boolean));
      const valueHtml = val > 0 ? `<span class="cm-val">${escapeHtml(groupMoney(gp, val))}</span>` : "";
      return `<button type="button" class="coll-card coll-card-ro coll-card-pile" data-vitrine-open="${escapeAttribute(gp.id)}">
        <span class="coll-card-cover coll-pile">
          ${pileHtml}
          ${gset.size ? `<span class="coll-pile-tag">${folderTagHtml(gset)}</span>` : ""}
          <span class="coll-pile-count">${CARDS_ICON}${gp.items.length}</span>
        </span>
        <span class="coll-card-body">
          <span class="coll-card-title-row"><strong class="coll-card-name" title="${escapeAttribute(gp.name)}">${escapeHtml(gp.name)}</strong>${gp.sale ? "" : starsRo(gp.stars || 0)}</span>
          <span class="coll-card-foot"><span class="coll-card-meta">${valueHtml}</span></span>
        </span>
      </button>`;
    }
    // Seção de showcase (ou pasta de venda) ABERTA: o MESMO .folder-section com
    // cabeçalho (voltar, nome, tag do jogo, contagem · valor, estrelas) e a
    // grade, como na tela do dono — sem renomear/capa/excluir. (Até 2026-09-22
    // também desenhava o "Sem showcase" com as cartas soltas; a vitrine pública
    // agora mostra só os showcases, então `gp` é sempre uma pasta.)
    function folderSectionRo(gp, items, opts) {
      const val = groupVal(gp, items);
      const meta = `${items.length}${val > 0 ? `<span class="cm-val"> · ${escapeHtml(groupMoney(gp, val))}</span>` : ""}`;
      const gset = new Set(items.map((it) => it.g).filter(Boolean));
      const back = (opts && opts.back) ? `<button type="button" class="secondary coll-back-btn" data-vitrine-back>${escapeHtml(t("folders.back"))}</button>` : "";
      return `<section class="folder-section">
        <header class="folder-head">
          ${back}
          <span class="folder-name">${escapeHtml(gp.name)}</span>
          ${folderTagHtml(gset)}
          <span class="folder-meta">${meta}</span>
          ${gp.sale ? "" : `<span class="folder-actions">${starsRo(gp.stars || 0)}</span>`}
        </header>
        ${gridHtml(sortItems(items))}
      </section>`;
    }
    // Card de grupo (somente leitura): capa + nome + meta (+ estrelas/cor quando houver).
    function groupCard(gp, mode) {
      // Number(): o item vem do perfil de OUTRA pessoa (ver sharedDashboardHtml).
      const copies = gp.items.reduce((s, it) => s + (Number(it.q) || 1), 0);
      const val = gp.items.reduce((s, it) => s + fromBRL(it.vbrl || 0) * (Number(it.q) || 1), 0);
      const metaTxt = `${escapeHtml(String(copies))}${val > 0 ? `<span class="cm-val"> · ${escapeHtml(shared.formatMoney(shared.getCurrency(), val))}</span>` : ""}`;
      let cover = gp.cover ? gp.items.find((it) => it.id === gp.cover) : null;
      if (!cover) cover = gp.items.slice().sort((a, b) => (b.vbrl * b.q) - (a.vbrl * a.q))[0];
      const coverImg = cover ? shared.localizedImg(cover.img, { alt: "", fallback: cover.fb, loading: "lazy", thumb: true, sizes: shared.SIZES_CARD_TILE }) : `<span class="coll-card-empty">—</span>`;
      let stars = ""; if (gp.stars != null) for (let i = 1; i <= 3; i++) stars += `<span class="coll-star${i <= (gp.stars || 0) ? " on" : ""}">★</span>`;
      const gset = new Set(gp.items.map((it) => it.g).filter(Boolean));
      const dot = gp.color ? `<span class="tag-dot" style="background:${shared.safeColor(gp.color)}"></span>` : "";
      const gc = (mode === "vitrine" && !gp.color) ? gameColor(gset) : ""; // cor do jogo SÓ no showcase
      return `<button type="button" class="coll-card coll-card-ro${gp.color ? " tag-card" : ""}"${gp.color ? ` style="--tag:${shared.safeColor(gp.color)}"` : ""} data-vitrine-open="${escapeAttribute(gp.id)}">
        <span class="coll-card-title${gc ? " coll-card-title-game" : ""}"${gc ? ` style="background:${gc}"` : ""}>${dot}<strong class="coll-card-name">${escapeHtml(gp.name)}</strong></span>
        <span class="coll-card-cover">${coverImg}</span>
        <span class="coll-card-body">
          <span class="coll-card-meta-row"><span class="coll-card-meta">${metaTxt}</span>${folderTagHtml(gset)}</span>
          ${gp.stars != null ? `<span class="coll-stars">${stars}</span>` : ""}
        </span>
      </button>`;
    }
    // Set aberto na aba Sets: o SET INTEIRO, como o dono vê na página do set
    // com ?scope=collection — todas as cartas do catálogo em ordem de número,
    // as que o dono tem coloridas (.owned) e as que faltam em preto e branco
    // (regra .card-grid.scope-collection do styles.css). Antes o perfil
    // mostrava só as cartas tidas, e não dava pra ver o que faltava.
    // O catálogo já está aqui: a carga do fim do renderPublicProfile baixa o
    // CHUNK INTEIRO de cada set em que o dono tem carta (loadCatalogForCardIds),
    // então cardsById guarda o set completo, não só as cartas do payload.
    // Enquanto o catálogo não chega (ou se falhar), cai na grade só do que ele
    // tem — e o fim da carga chama renderContent() pra completar.
    // Um campo do set (logo, data) lido do catálogo do perfil quando o payload
    // não o traz (perfis publicados antes de 2026-09-21). Mapa refeito quando
    // o catálogo cresce (ele chega no fim do renderPublicProfile).
    let catalogoPorSet;
    function porSet() {
      if (catalogoPorSet?.size !== cardsById.size) {
        const campos = new Map(), cartas = new Map();
        for (const card of cardsById.values()) {
          if (card.set && !campos.has(card.set)) campos.set(card.set, card);
          const nome = String(card.set).trim();
          if (!cartas.has(nome)) cartas.set(nome, []);
          cartas.get(nome).push(card);
        }
        catalogoPorSet = { size: cardsById.size, campos, cartas };
      }
      return catalogoPorSet;
    }
    function setFieldFromCatalog(setName, field) {
      const { campos } = porSet();
      const card = campos.get(setName) || campos.get(String(setName).trim());
      return card ? (card[field] || "") : "";
    }
    function cartasDaEdicao(gp) {
      const games = new Set(gp.items.map((it) => it.g || "pokemon"));
      // O nome do set não é chave única (edição EN e PT com o mesmo nome — ver
      // pickSetEdition): fica com as edições nos IDIOMAS em que o dono tem
      // carta, senão a grade dobraria o set.
      const langs = new Set(gp.items.map((it) => it.lang || ""));
      const cartas = porSet().cartas.get(String(gp.name).trim()) || [];
      return cartas.filter((card) => games.has(card.game || gameOf(card.id) || "pokemon") && langs.has(card.language || ""));
    }
    function setCatalogCards(gp) {
      return cartasDaEdicao(gp).sort(shared.compareCardOrder);
    }
    // Tile de UMA carta do set (não de um item do payload): a carta tida lista
    // as variantes que o dono tem; a que falta só nome, número e (se o dono
    // mostra valores) quanto custa no mercado, como o "Faltam N · completar"
    // da página do set.
    function setSlotTile(card, ownedItems) {
      const owned = ownedItems.length > 0;
      const src = shared.cardImageSources(card);
      const img = shared.localizedImg(src.url, { alt: card.name, fallback: src.fallback || "", loading: "lazy", thumb: true, sizes: shared.SIZES_CARD_TILE }) || shared.cardBackPlaceholder();
      const variant = owned ? ownedItems[0].v : shared.defaultVariant(card);
      let priceHtml = "";
      if (owned) {
        const val = Math.max(...ownedItems.map((it) => fromBRL(it.vbrl || 0)));
        if (val > 0) priceHtml = `<p class="tile-price">${escapeHtml(shared.formatMoney(shared.getCurrency(), val))}</p>`;
      } else if (showValues) {
        const v = shared.cardValue(card, variant, null).value || 0;
        if (v > 0) priceHtml = `<p class="tile-price">${escapeHtml(shared.formatMoney(shared.getCurrency(), v))}</p>`;
      }
      const variantTxt = owned
        ? ownedItems.map((it) => it.v + (it.q > 1 ? ` ×${it.q}` : "")).join(" · ")
        : t("filter.missing");
      return `<article class="card-tile shared-tile${owned ? " owned" : ""}">
        <div class="card-image"><button type="button" class="image-open" data-preview-card-id="${escapeAttribute(card.id)}" data-preview-variant="${escapeAttribute(variant)}" aria-label="${escapeAttribute(t("card.zoom", { name: card.name }))}">${img}</button></div>
        <div class="tile-info">
          ${capsula.ficha(card, { variant, tipo: escapeHtml(variantTxt), grupo: owned && ownedItems.length === 1 ? "" : variantTxt, setAtual: card.set })}
          ${capsula.base(priceHtml)}
        </div>
      </article>`;
    }
    function openSetHtml(gp) {
      const fmtPct = (p) => (p >= 10 ? Math.round(p) : Math.round(p * 10) / 10);
      const byId = new Map();
      gp.items.forEach((it) => { if (!byId.has(it.id)) byId.set(it.id, []); byId.get(it.id).push(it); });
      const setCards = setCatalogCards(gp);
      // Progresso e "faltam" sem as cartas bônus; a grade continua mostrando todas.
      const contaveis = setCards.filter((card) => !shared.isBonusCard(card));
      const ownedN = Array.from(byId.keys()).filter((id) => !shared.isBonusCard(id)).length;
      const total = Math.max(ownedN, contaveis.length || ((setsMeta[gp.name] && setsMeta[gp.name].t) || 0));
      const pct = total ? (ownedN / total) * 100 : 0;
      const missing = contaveis.filter((card) => !byId.has(card.id));
      // "Faltam N · completar R$ X": só com valores visíveis e algo pra somar.
      let missingHtml = "";
      if (showValues && missing.length && ownedN > 0) {
        const sum = shared.sumCardsValue(missing, null);
        if (sum.value > 0) missingHtml = `<p class="progress-row-meta">${escapeHtml(t("set.missingCost", { n: missing.length, v: shared.formatMoney(shared.getCurrency(), sum.value) }))}</p>`;
      }
      const chip = (v, k) => `<button type="button" class="chip" data-set-owned="${v}" aria-pressed="${setOwnedFilter === v}">${escapeHtml(t(k))}</button>`;
      const chips = setCards.length
        ? `<section class="results-header results-header-cards"><div class="results-actions"><div class="chip-filter">${chip("all", "filter.all.f")}${chip("owned", "filter.owned")}${chip("missing", "filter.missing")}</div></div></section>`
        : "";
      let tiles;
      if (setCards.length) {
        tiles = setCards
          .filter((card) => setOwnedFilter === "all" || (setOwnedFilter === "owned") === byId.has(card.id))
          .map((card) => setSlotTile(card, byId.get(card.id) || [])).join("");
      } else {
        tiles = sortItems(gp.items).map(sharedTile).join(""); // sem catálogo: só o que ele tem
      }
      return `<div class="group-summary">
          <div class="group-summary-row"><strong>${ownedN} / ${escapeHtml(tn("count.cards", total))}</strong><span class="summary-pct">${fmtPct(pct)}%</span></div>
          <div class="progress-bar"><span style="width:${Math.min(100, pct).toFixed(1)}%"></span></div>
          ${missingHtml}
        </div>
        ${chips}
        <div class="card-grid scope-collection">${tiles || `<p class="empty-state">${escapeHtml(t("collection.noResults"))}</p>`}</div>`;
    }
    function contentHtml() {
      binderQueue = [];
      const vazio = `<p class="empty-state">${escapeHtml(t("collection.noResults"))}</p>`;
      if (mode === "graded" || (mode === "sale" && !saleGroups.length)) {
        const src = mode === "graded" ? gradedList : sale.items;
        const items = applyColFilters(src.filter((it) => gFilter === "all" || (it.g || "pokemon") === gFilter));
        return items.length ? gridHtml(sortItems(items)) : vazio;
      }
      if (GROUPED.indexOf(mode) >= 0) {
        const groups = groupsFor(mode);
        if (openId) {
          const gp = groups.find((x) => x.id === openId);
          if (mode === "sets" && gp) return openSetHtml(gp);
          // Showcase (ou pasta de venda) aberto: a seção com cabeçalho da tela
          // do dono (o "voltar" mora nela — o backHtml não entra aqui).
          if (mode === "vitrine" || mode === "sale") return gp ? folderSectionRo(gp, gp.items, { back: true }) : vazio;
          return gridHtml(sortItems(gp ? gp.items : []));
        }
        if (PROGRESS_MODES.indexOf(mode) >= 0) return groupsProgressHtml(mode);
        if (mode === "vitrine") {
          // Vitrine pública: SÓ os showcases, em pilha, na ordem da Minha
          // Coleção. O "Sem showcase" (cartas soltas do dono) não aparece aqui
          // (pedido de 2026-09-22): a vitrine é o que o dono escolheu mostrar;
          // o resto da coleção continua na aba Coleção. Desktop e celular iguais.
          const cards = groups.map(pileCard).join("");
          return cards ? `<div class="coll-vitrine">${cards}</div>` : vazio;
        }
        // Vendas em pastas: os cards em pilha, na ordem que o dono deu a elas.
        if (mode === "sale") return groups.length ? `<div class="coll-vitrine">${groups.map(pileCard).join("")}</div>` : vazio;
        return `<div class="coll-vitrine">${sortGroupsByValue(groups).map((gp) => groupCard(gp, mode)).join("")}</div>`;
      }
      const base = gFilter === "all" ? col.items : col.items.filter((it) => (it.g || "pokemon") === gFilter);
      const items = applyColFilters(base);
      return items.length ? gridHtml(sortItems(items)) : vazio;
    }

    // "Voltar" (dentro de um grupo aberto: coleção/tag/artista/set).
    function backHtml() {
      const grouped = GROUPED.indexOf(mode) >= 0 && openId && mode !== "vitrine" && mode !== "sale";
      if (!grouped) return "";
      const openName = (groupsFor(mode).find((x) => x.id === openId) || {}).name || "";
      return `<div class="coll-open-head"><button type="button" class="secondary coll-back-btn" data-vitrine-back>${escapeHtml(t("profile.viewCollections"))}</button><strong class="coll-open-name">${escapeHtml(openName)}</strong></div>`;
    }
    // Tudo ABAIXO do dashboard (abas + ações + barra de filtros + voltar +
    // conteúdo), na MESMA ordem da Minha Coleção. Trocar de aba re-renderiza SÓ
    // isto — o dashboard fica intacto no DOM (não "pula") — e as ações, que
    // agora moram aqui, se ajustam sozinhas à aba (era o antigo syncActions).
    function swapHtml() {
      return `${tabsHtml()}${actionsRowHtml()}${filterBarHtml()}${backHtml()}<div class="prof-content">${contentHtml()}</div>`;
    }
    // Convite pra quem chega SEM conta (2026-10-06, auditoria de aquisição): o
    // perfil é o link que mais circula — a prévia no WhatsApp já mostra a carta
    // mais valiosa e o R$ total —, mas o visitante não tinha caminho nenhum pra
    // criar a dele. Logado não vê (já tem conta; o dono olhando o próprio
    // perfil também não). Fica entre o cartão do dono e as abas: no celular,
    // ainda na primeira tela, sem disputar com a identidade de quem compartilhou.
    const conviteHtml = (shared.getSession && shared.getSession()) ? "" : `
      <aside class="prof-convite">
        <p>${escapeHtml(t("profile.invite"))}</p>
        <a class="primary prof-convite-cta" href="login">${escapeHtml(t("collection.shared.cta"))}</a>
      </aside>`;
    function render() {
      shared.applyGameAccent(gFilter); // o filtro de jogo muda as cores (accent), por isso fica no topo
      // Topo PERSISTENTE (filtro de jogo + cartão-herói) + bloco trocável
      // (.prof-swap). Sem wrapper em volta do cartão: ele traz a própria margem
      // (inclusive o full-bleed do celular), exatamente como na Minha Coleção.
      sv.innerHTML = `${gameFilterHtml()}${dashHtml()}${conviteHtml}<div class="prof-swap">${swapHtml()}</div>`;
      // Espelho <select> do filtro de jogo pro celular: abaixo de 600px o CSS
      // esconde os chips, e o boot do shared.js só alcança as caixas que já
      // existiam no HTML — esta nasce aqui, a cada render.
      if (shared.initGameFilterSelects) shared.initGameFilterSelects(sv);
      mountBinders(sv);
      paintViewToggle();
      syncTitle();
      ajustaValoresHero(); // o valor tem caixa fixa no cabeçalho (mesma regra do dono)
    }
    // Troca de aba / abrir grupo / voltar: reconstrói só o bloco abaixo do dashboard
    // (abas+conteúdo), mantendo o dashboard e o filtro de jogo fixos no lugar.
    function renderSwap() {
      const el = sv.querySelector(".prof-swap");
      if (el) { el.innerHTML = swapHtml(); mountBinders(el); paintViewToggle(); syncTabsSelect(); syncTitle(); } else render();
    }
    // Re-render PARCIAL: filtro/ordenação/visualização só trocam as cartas — não
    // reconstrói dashboard/abas/barra (mais rápido e preserva o foco nos selects).
    function renderContent() {
      const el = sv.querySelector(".prof-content");
      if (el) { el.innerHTML = contentHtml(); mountBinders(el); } else render();
    }

    // Delegação no container (sobrevive aos re-renders): abas, vitrine, filtro, preview.
    sv.addEventListener("click", (event) => {
      const tab = event.target.closest("[data-profile-tab]");
      if (tab) { mode = tab.dataset.profileTab; openId = null; renderSwap(); syncUrl(true); return; }
      const open = event.target.closest("[data-vitrine-open]");
      if (open) { openId = open.dataset.vitrineOpen; setOwnedFilter = "all"; renderSwap(); syncUrl(true); return; }
      if (event.target.closest("[data-vitrine-back]")) { openId = null; setOwnedFilter = "all"; renderSwap(); syncUrl(true); return; }
      const so = event.target.closest("[data-set-owned]");
      if (so) { setOwnedFilter = so.dataset.setOwned; renderContent(); return; }
      const chip = event.target.closest("[data-game-filter]");
      if (chip) { gFilter = chip.dataset.gameFilter; fPokemon = fSet = fLang = fRarity = fValue = ""; render(); syncUrl(false); return; }
      const pgv = event.target.closest("[data-pg-view]");
      if (pgv) {
        groupsView = pgv.dataset.pgView;
        try { localStorage.setItem("tcg-collection-groups-view", groupsView); } catch (err) { /* ignora */ }
        renderContent(); return;
      }
      // "Filtros": abre/fecha a barra sem redesenhar nada (o estado visual é
      // uma classe). Mesma chave de preferência da Minha Coleção.
      const ft = event.target.closest("[data-pf-filters]");
      if (ft) {
        filtersOpen = !filtersOpen;
        try { localStorage.setItem("tcg-collector-filters-open", filtersOpen ? "1" : "0"); } catch (err) { /* ignora */ }
        ft.setAttribute("aria-expanded", String(filtersOpen));
        const bar = sv.querySelector("#profileFilters");
        if (bar) bar.classList.toggle("is-collapsed", !filtersOpen);
        return;
      }
      const vw = event.target.closest("[data-pf-view]");
      if (vw) {
        // Fichário já ativo + clique de novo = troca o nº de bolsos (como lá).
        if (vw.dataset.pfView === "binder" && cardView === "binder" && binderView) binderView.cycle();
        cardView = shared.gridViewValue(vw.dataset.pfView);
        try { localStorage.setItem("tcg-collection-view", cardView); } catch (err) { /* ignora */ }
        sv.querySelectorAll("[data-pf-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pfView === cardView)));
        paintViewToggle();
        renderContent(); return;
      }
      const ss = event.target.closest("[data-group-sort]");
      if (ss) { groupSort = ss.dataset.groupSort; renderContent(); return; }
      const card = event.target.closest("[data-preview-card-id]");
      if (card) {
        const d = card.dataset;
        const abrir = () => preview.open(d.previewCardId, d.previewVariant, d.gradedCompany ? {
          graded: { company: d.gradedCompany, grade: d.gradedGrade, pristine: d.gradedPristine === "1" }
        } : undefined);
        if (cardsById.has(d.previewCardId)) abrir();
        else abrirQuandoPronto = () => { if (card.isConnected) abrir(); };
      }
    });
    sv.addEventListener("change", (event) => {
      const tabSel = event.target.closest("[data-profile-tabs-select]");
      if (tabSel) { mode = tabSel.value; openId = null; renderSwap(); syncUrl(true); return; }
      const sortSel = event.target.closest("[data-profile-sort]");
      if (sortSel) { cardSort = sortSel.value; renderContent(); return; }
      const ff = event.target.closest("[data-pf-filter]");
      if (ff) {
        const k = ff.dataset.pfFilter;
        if (k === "pokemon") fPokemon = ff.value; else if (k === "set") fSet = ff.value;
        else if (k === "lang") fLang = ff.value; else if (k === "rarity") fRarity = ff.value;
        else if (k === "value") fValue = ff.value;
        renderContent(); // as opções da barra não dependem dos filtros escolhidos
      }
    });
    // Busca do topo: refaz só as cartas (as opções da barra não dependem dela).
    if (searchEl) {
      searchEl.value = "";
      searchEl.addEventListener("input", debounce(() => { query = searchEl.value.trim(); renderContent(); }, 200));
    }
    // Estado inicial: o caminho da URL manda; sem caminho, vale o ?t= antigo
    // (já aplicado em `mode`). Depois o "voltar"/"avançar" do navegador refaz
    // a tela a partir do caminho — o estado é a própria URL.
    if (pathMode) {
      if (parseProfilePath().mode) applyProfilePath();
      window.addEventListener("popstate", () => { applyProfilePath(); render(); });
    }
    render();
    syncUrl(false);

    // Catálogo das cartas do perfil, p/ o preview abrir com o detalhe completo.
    const porJogo = new Map();
    for (const it of itensDoPerfil) {
      const g = it.g || "pokemon";
      if (!porJogo.has(g)) porJogo.set(g, new Set());
      porJogo.get(g).add(it.id);
    }
    const idsByGame = Object.fromEntries(Array.from(porJogo, ([g, ids]) => [g, [...ids]]));
    try {
      const catalog = await shared.loadOwnedAcrossGames(idsByGame);
      (catalog.cards || []).forEach((card) => { cardsById.set(card.id, card); cardGameMap.set(card.id, card.game); });
      catalogoPorSet = null;
      abrirQuandoPronto?.();
      renderInsights(); // agora dá pra montar a distribuição por tipo de carta
      // Perfil publicado antes de 2026-12-22 saiu sem o número da Pokédex.
      let ganhouDex = false;
      col.items.forEach((it) => {
        if (!it.dx && (it.dx = Number((cardsById.get(it.id) || {}).dexId) || 0)) ganhouDex = true;
      });
      // Aba Sets já na tela enquanto o catálogo baixava: agora os totais saem
      // do catálogo, e um set aberto passa a mostrar o set inteiro.
      if (mode === "sets" || (mode === "pokemon" && ganhouDex)) renderContent();
    } catch (e) { /* sem catálogo: só o preview não abre */ }
  }

  // Mesmo dashboard da coleção, porém a partir dos itens desnormalizados do share
  // (sem catálogo). Distribuição por jogo só aparece se o share trouxe `g`
  // (shares antigos não têm — degrada sem quebrar).
  // `opts.hero`: o TRILHO de cartões da Minha Coleção (cartão de identidade +
  // "Visão geral" + as distribuições em `opts.insights`) — é o que o PERFIL
  // PÚBLICO usa. O share anônimo (?s=) segue com os três cards antigos: lá não
  // há abas nem filtros, o resumo é a tela.
  function sharedDashboardHtml(items, total, profileNav, opts) {
    // Number() na quantidade (2026-11-10): estes itens são o jsonb livre que
    // OUTRA pessoa gravou (shares.data / public_profiles.data, escritos direto
    // pela API por qualquer conta). Com `q` texto, o `s + q` vira concatenação e
    // o "total de cópias" saía como HTML dela no <dd> e nos cartões do resumo de
    // quem abrisse o link ou o perfil. A CSP barra script, mas não a marcação
    // (página falsa por cima, link pra fora). O valor também é escapado na saída.
    const copies = items.reduce((s, it) => s + (Number(it.q) || 1), 0);
    const distinct = new Set(items.map((it) => it.id)).size;
    const sets = new Set(items.map((it) => it.s)).size;

    const top = items.slice()
      .map((it) => ({ it, unit: fromBRL(it.vbrl || 0) }))
      .filter((x) => x.unit > 0)
      .sort((a, b) => b.unit - a.unit)
      .slice(0, 3)
      .map(({ it, unit }) => {
        const thumb = shared.localizedImg(it.img, { alt: "", fallback: it.fb, loading: "lazy", thumb: true });
        return `<li><div class="dash-top-row"><span class="dash-top-thumb">${thumb}</span>
          <span class="dash-top-info"><strong>${escapeHtml(it.n)}</strong><span class="dash-top-set">${escapeHtml(it.s)}</span></span>
          <span class="dash-top-val">${escapeHtml(shared.formatMoney(shared.getCurrency(), unit))}</span></div></li>`;
      }).join("");

    const seen = new Set();
    const byGame = {};
    items.forEach((it) => { if (it.g && !seen.has(it.id)) { seen.add(it.id); byGame[it.g] = (byGame[it.g] || 0) + 1; } });
    const distOrder = shared.GAME_SLUGS.map((g) => ({ game: g, label: gameLabelOf(g), color: shared.GAME_COLOR[g] })).filter((g) => byGame[g.game]);
    const max = Math.max(1, ...distOrder.map((g) => byGame[g.game]));
    const distHtml = distOrder.length
      ? distOrder.map((g) => `<div class="dash-dist-row">
          <span class="dash-dist-label">${escapeHtml(g.label)}</span>
          <span class="dash-dist-track"><span class="dash-dist-fill" style="width:${Math.round((byGame[g.game] / max) * 100)}%;background:${g.color}"></span></span>
          <span class="dash-dist-n">${byGame[g.game]}</span>
        </div>`).join("")
      : "";

    // Ícones da barra: SVG inline com currentColor. Inline e não sprite/arquivo
    // porque a CSP é 'self' e porque são 4 ícones — um request a mais no boot da
    // Coleção custaria mais do que os ~600 bytes que eles ocupam aqui.
    // O ícone não é enfeite: é o que deixa o olho achar "valor de mercado" sem
    // ler o rótulo de 11px, que é o problema da barra achatada de hoje.
    const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const IC = {
      // cópias = cartas empilhadas; distintas = uma carta; sets = grade de sets
      copies: svg('<rect x="8" y="3" width="12" height="16" rx="2"/><path d="M4 7v12a2 2 0 0 0 2 2h9"/>'),
      distinct: svg('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8.5h6M9 12h6M9 15.5h3"/>'),
      sets: svg('<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>'),
      money: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7.2v9.6M14.4 9.6c0-1-1.1-1.6-2.4-1.6s-2.4.6-2.4 1.6 1 1.5 2.4 1.9 2.5 1 2.5 2-1.1 1.7-2.5 1.7-2.5-.7-2.5-1.7"/>')
    };
    const stat = (icone, valor, rotulo, extra = "") =>
      `<div${extra}><span class="dash-stat-ic">${icone}</span><span class="dash-stat-txt"><span class="dash-stat-val">${escapeHtml(String(valor))}</span><span class="dash-stat-label">${escapeHtml(rotulo)}</span></span></div>`;
    // Monograma como avatar — mesmo padrão do .auth-avatar do header. Sem upload
    // de foto: não existe essa infraestrutura, e a inicial já identifica.
    const inicial = (profileNav && profileNav.name || "").trim().charAt(0).toUpperCase();
    const profHead = (profileNav && profileNav.name)
      // Avatar e nome vão num grupo. O .dash-profile é space-between (identidade
      // à esquerda, botão de navegação à direita); soltar o avatar como irmão
      // fazia o space-between separar avatar e nome pras pontas opostas — era o
      // buraco no meio do cabeçalho do perfil compartilhado.
      ? `<div class="dash-profile">
          <div class="dash-profile-who">
            ${inicial ? `<span class="dash-avatar" aria-hidden="true"><span class="dash-avatar-in">${escapeHtml(inicial)}</span></span>` : ""}
            <div class="dash-profile-id">
              <strong class="dash-profile-name">${escapeHtml(profileNav.name)}</strong>
              <a class="dash-profile-handle" href="/users/${escapeAttribute(profileNav.handle)}">@${escapeHtml(profileNav.handle)}</a>
            </div>
          </div>
          ${profileNav.label ? `<button type="button" class="secondary dash-profile-nav" data-profile-nav>${escapeHtml(profileNav.label)}</button>` : ""}
          ${profileNav.acao || ""}
        </div>`
      : "";
    const o = opts || {};
    const money = stat(IC.money, total > 0 ? shared.formatMoney(shared.getCurrency(), total) : "—", t("dash.value"), ' class="dash-stat-money"'); // o stat() escapa
    // PERFIL PÚBLICO: o MESMO trilho de cartões do topo da Minha Coleção
    // (2026-09-20). Era um cartão-herói só, de ponta a ponta — o desenho que a
    // Coleção tinha ANTES de 2026-09-16, quando ela passou pro trilho
    // (.set-insights-rail) e as duas telas deixaram de combinar. Mesmo DOM do
    // collection.html: identidade (avatar + nome + @) e valor de mercado no
    // primeiro cartão, "Visão geral" com as 3 contagens no segundo, e as
    // distribuições (raridade / tipo de carta) que o chamador monta em
    // `opts.insights` com o src/insights.js. As ações (Visualização/Filtros)
    // NÃO entram aqui: no trilho o cartão é estreito, e na Minha Coleção elas
    // moram na linha logo acima da grade — o perfil faz igual (ver swapHtml).
    if (o.hero) {
      const conta = (rotulo, valor) => `<div><dt>${escapeHtml(rotulo)}</dt><dd>${escapeHtml(String(valor))}</dd></div>`;
      return `<section class="collection-dashboard set-insights coll-insights" aria-label="${escapeAttribute(t("aria.sumCollection"))}">
        <div class="set-insights-rail">
          <article class="insight-card insight-hero coll-hero">
            ${profHead}
            ${money}
          </article>
          <article class="insight-card insight-summary coll-overview">
            <h2>${escapeHtml(t("insights.overview"))}</h2>
            <dl>
              ${conta(t("stats.copies"), copies)}
              ${conta(t("stats.distinct"), distinct)}
              ${conta(t("stats.setsCovered"), sets)}
            </dl>
          </article>
          ${o.insights || ""}
        </div>
      </section>`;
    }
    // Share anônimo (?s=): os três cards de sempre — cartão-herói (identidade +
    // valor + 3 contagens), "Mais valiosas" e a distribuição por jogo. Aqui não
    // há ações: o share é só leitura e não tem abas nem filtros pra comandar.
    return `<section class="collection-dashboard">
      <article class="dash-card dash-stats dash-stats-hero">
        <div class="dash-stats-head">${profHead}${money}</div>
        <div class="dash-stats-counts">
          ${stat(IC.copies, copies, t("stats.copies"))}
          ${stat(IC.distinct, distinct, t("stats.distinct"))}
          ${stat(IC.sets, sets, t("stats.setsCovered"))}
        </div>
      </article>
      <article class="dash-card dash-top">
        <h3>${escapeHtml(t("dash.topTitle"))}</h3>
        <ol class="dash-top-list">${top || `<li class="dash-empty">—</li>`}</ol>
      </article>
      ${distHtml ? `<article class="dash-card dash-dist"><h3>${escapeHtml(t("dash.distTitle"))}</h3><div class="dash-dist-bars">${distHtml}</div></article>` : ""}
    </section>`;
  }
})();
