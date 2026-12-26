(function () {
  const shared = window.TCGShared;
  const { addOptions, unique, normalize, speciesName, debounce, t, tn } = shared;
  const gameLabelOf = (g) => shared.gameLabel(g);

  const DROP_PCT = -5; // mesmo corte do robô de push (send-wishlist-push.mjs)
  let revisaoAviso = 0;
  let cards = [];
  let cardsById = new Map();
  let gameFilter = "all"; // all | pokemon | lorcana

  // Ordenação + grade/lista (paridade com a Coleção), persistidas em chaves
  // próprias da wishlist. Critérios no src/ordenar.js; as famílias oferecidas
  // são o data-ordenar do wishlist.html.
  const ordenar = window.TCGOrdenar;
  const CARDS_SORTS = (document.getElementById("cardsSortSelect") || document.body).getAttribute("data-ordenar");
  let cardsSort = ordenar.valida(localStorage.getItem("tcg-wishlist-sort"), CARDS_SORTS);
  let cardsView = shared.gridViewValue(localStorage.getItem("tcg-wishlist-view"));

  // Wishlist UNIFICADA: stores por jogo + facades que despacham por jogo (cardGameMap).
  const { ownedByGame, wishlistByGame, cardGameMap, owned, wishlist, prices } = shared.createCrossGameStores();
  // Preço-alvo por carta ("me avisa quando chegar a R$X") — global, sincronizado.
  const targets = shared.createWishTargetsStore();

  const elements = {
    gameFilter: document.getElementById("gameFilter"),
    grid: document.getElementById("cardGrid"),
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
    filtersBtn: document.getElementById("wishlistFiltersBtn"),
    dashProfile: document.getElementById("dashProfile"),
    exportBtn: document.getElementById("wishlistExportBtn"),
    shareBtn: document.getElementById("wishlistShareBtn"),
    distinctCount: document.getElementById("distinctCount"),
    setsCount: document.getElementById("setsCount"),
    wishlistValue: document.getElementById("wishlistValue"),
    resultCount: document.getElementById("resultCount")
  };

  const pager = shared.createPager({ grid: elements.grid, pageSize: 60 });

  const preview = shared.createCardPreview({
    getCard: (cardId) => cardsById.get(cardId),
    store: owned,
    prices,
    wishlist,
    onOwnedChange: () => refresh()
  });

  // Wishlist unificada: carrega as desejadas (+ as possuídas, pra migração e pro
  // indicador "tenho") dos DOIS jogos, marcando card.game.
  const idsFor = (g) => [...new Set([...wishlistByGame[g].knownCardIds(), ...ownedByGame[g].knownCardIds()])];
  // Liga os controles JÁ (filtro/busca) — não dependem do catálogo; assim os
  // botões nunca ficam "mortos" se o carregamento demorar/falhar.
  bindEvents();
  // Skeletons enquanto os chunks baixam (se já há cartas conhecidas).
  if (elements.grid && shared.GAME_SLUGS.some((g) => idsFor(g).length)) {
    shared.showSkeletons(elements.grid, "card", 8);
  }
  // Filtro de jogo só com os jogos que têm carta na lista de desejos.
  shared.setGameFilterScope(shared.GAME_SLUGS.filter((g) => idsFor(g).length > 0));
  // Pela BORDA (/api/collection): só as cartas desejadas/possuídas, em vez de
  // baixar o chunk inteiro de cada set em que há uma delas. A borda não manda
  // setTotal (fica pro enrichSetTotals, abaixo) nem pokemonName (o filtro de
  // espécie já tem o speciesName de reserva, igual à Coleção). Borda fora do
  // ar: os chunks, dentro do loadOwnedFast.
  //
  // Cópia guardada (2026-11-28, src/colecao-guardada.js): `recebe` roda duas
  // vezes. Primeiro com a última resposta da borda, que está no aparelho, e a
  // grade sai do esqueleto sem esperar a rede. Depois com a resposta de agora;
  // se ela veio igual à cópia (`repetido`), nada é redesenhado.
  let primeiraPassada = true;
  let abriuDaUrl = false;
  const recebe = (catalog, repetido) => {
    if (repetido) return;
    cards = catalog.cards;
    cards.forEach((card) => cardGameMap.set(card.id, card.game));
    cardsById = new Map(cards.map((card) => [card.id, card]));
    Object.keys(ownedByGame).forEach((g) =>
      ownedByGame[g].migrateLegacy((cardId) => shared.defaultVariant(cardsById.get(cardId))));
    // Na segunda passada só as opções dos filtros: o hydrateFilters reporia o
    // idioma padrão por cima do que a pessoa já escolheu.
    if (primeiraPassada) hydrateFilters(); else refreshFilters();
    render();
    // Sem o setTotal da borda o código sai "063" em vez de "063/197": completa
    // pelo manifest do jogo e redesenha (mesmo padrão de Explorar e Cartas).
    // `cards` pode ter sido trocado pela passada seguinte: só redesenha se
    // estas ainda são as cartas da tela.
    const destas = cards;
    shared.enrichSetTotals(destas).then((mudou) => { if (mudou && cards === destas) render(); }).catch(() => { /* fica o número sozinho */ });
    renderDropNotice(); // quedas de preço da semana (histórico do build; async)
    renderTargetNotice(); // cartas que atingiram o preço-alvo do usuário
    // Trade matching (quem tem suas desejadas à venda; async) consulta o
    // Supabase pelos ids da lista, que não mudam entre as duas passadas.
    if (primeiraPassada) renderSellers();
    primeiraPassada = false;
    // ?card=<id>: reabre o popup (ver collection.js). Uma vez só: a carta que
    // a cópia não tinha abre na passada da rede.
    if (!abriuDaUrl) abriuDaUrl = preview.openFromUrl();
  };
  // O MESMO pedido do Portfólio (possuídas + desejadas + as que estão em slab;
  // antes iam só as duas primeiras): com ele as duas telas dividem a cópia
  // "desejos", em vez de cada uma guardar a sua. A carta que só existe em slab
  // vem a mais e não aparece: a grade daqui só mostra o que está na lista.
  const pedido = shared.collectionLoadIds(
    ownedByGame,
    Object.fromEntries(shared.GAME_SLUGS.map((g) => [g, wishlistByGame[g].knownCardIds()]))
  );
  window.TCGGuardada.carrega(pedido, "desejos", recebe, shared.loadFxRates())
    .catch((error) => {
      shared.mostraErroDeCatalogo(elements.empty, error);
      elements.empty.hidden = false;
    });

  // Trade matching: cruza a wishlist com as LISTAS DE VENDA dos perfis públicos
  // (RPC find_sellers, que varre public_profiles — dados já públicos). Agrupa por
  // vendedor e linka a aba de vendas do perfil. O próprio usuário fica de fora.
  async function renderSellers() {
    const el = document.getElementById("wishSellers");
    if (!el || !shared.findSellers) return;
    try {
      const wishIds = [...new Set(shared.GAME_SLUGS.flatMap((g) => wishlistByGame[g].knownCardIds()))];
      if (!wishIds.length) { el.hidden = true; return; }
      const rows = await shared.findSellers(wishIds);
      const myHandle = (shared.getProfile && shared.getProfile().handle) || "";
      const bySeller = new Map();
      rows.forEach((r) => {
        if (!r || !r.handle || r.handle === myHandle) return;
        let s = bySeller.get(r.handle);
        if (!s) { s = { handle: r.handle, name: r.display_name || ("@" + r.handle), items: new Map() }; bySeller.set(r.handle, s); }
        const prev = s.items.get(r.card_id);
        if (!prev || r.price < prev.price) s.items.set(r.card_id, { price: r.price, cur: r.cur, cond: r.cond });
      });
      const sellers = [...bySeller.values()].filter((s) => s.items.size).sort((a, b) => b.items.size - a.items.size).slice(0, 5);
      if (!sellers.length) { el.hidden = true; return; }
      const blocks = sellers.map((s) => {
        const chips = [...s.items.entries()].slice(0, 6).map(([id, it]) => {
          const card = cardsById.get(id);
          const label = card ? card.name : id;
          const price = it.price > 0 ? ` · ${shared.formatMoney(it.cur || "BRL", it.price)}` : "";
          return `<span class="wish-seller-chip">${shared.escapeHtml(label)}<span class="cm-val">${shared.escapeHtml(price)}</span></span>`;
        }).join("");
        return `<a class="wish-seller" href="collection?u=${shared.escapeAttribute(s.handle)}&t=sales">
          <strong>${shared.escapeHtml(s.name)}</strong>
          <span class="wish-seller-n">${shared.escapeHtml(tn("wish.sellers.count", s.items.size))}</span>
          <span class="wish-seller-chips">${chips}</span>
        </a>`;
      }).join("");
      el.innerHTML = `<h2>${shared.escapeHtml(t("wish.sellers.title"))}</h2><div class="wish-seller-list">${blocks}</div>
        <p class="wish-sellers-note">${shared.escapeHtml(t("wish.sellers.note"))}</p>`;
      el.hidden = false;
    } catch (e) { el.hidden = true; /* seção é opcional */ }
  }

  // "Notificação" serverless: cruza a wishlist com os deltas de preço do build e
  // avisa das QUEDAS (>= 5%) — hora boa de comprar. Sem histórico ainda
  // (primeira semana) ou sem quedas, fica invisível.
  //
  // Usa a janela de 7 DIAS, a mesma do robô de push (send-wishlist-push.mjs), e
  // pelos dois mesmos motivos: o texto promete "esta semana", e o arquivo de 24h
  // (que era o usado aqui, apesar do comentário dizer "semanais") só enxerga o
  // movimento de ontem. O corte também é o mesmo -5% do robô — com dois cortes
  // diferentes, a página e a notificação discordavam sobre o que é queda.
  function enderecoDoSet(card) {
    return shared.detailUrl("set", card.set, "", card.game, {
      setId: card.setId, region: shared.cardLanguageRegion(card.language)
    });
  }
  async function renderDropNotice() {
    const el = document.getElementById("wishDrops");
    if (!el) return;
    const revisao = ++revisaoAviso;
    const jogos = shared.GAME_SLUGS.filter((g) => wishlistByGame[g].knownCardIds().length);
    if (!jogos.length) { el.hidden = true; el.innerHTML = ""; return; }
    try {
      const porJogo = new Map(await Promise.all(jogos.map(async (g) => [g, await shared.loadPriceDeltas7d(g)])));
      if (revisao !== revisaoAviso) return;
      const drops = [];
      cards.forEach((card) => {
        if (!wishlist.hasCard(card.id)) return;
        const deltas = porJogo.get(card.game)?.c || {};
        const pct = deltas[card.id] != null ? deltas[card.id] : deltas[shared.basePricingId(card.id)];
        if (pct != null && pct <= DROP_PCT) drops.push({ card, pct });
      });
      if (!drops.length) { el.hidden = true; return; }
      drops.sort((a, b) => a.pct - b.pct);
      const loc = shared.getLocale();
      const chips = drops.slice(0, 6).map(({ card, pct }) =>
        `<a class="wish-drop-chip" href="${shared.escapeAttribute(enderecoDoSet(card))}">${shared.escapeHtml(card.name)} <span class="wish-drop-pct">▼ ${Math.abs(pct).toLocaleString(loc, { maximumFractionDigits: 1 })}%</span></a>`).join("");
      el.innerHTML = `<strong>${shared.escapeHtml(tn("wish.drops.title", drops.length))}</strong><span class="wish-drop-chips">${chips}</span>`;
      el.hidden = false;
    } catch (e) { if (revisao === revisaoAviso) el.hidden = true; /* aviso é opcional */ }
  }

  // --- Preço-alvo: banner das atingidas + sino por tile ---
  // Valor atual da carta (menor entre as variantes desejadas), na moeda do topo.
  function currentWishValue(card) {
    const vals = wishlist.variants(card.id)
      .map((v) => shared.cardValue(card, v, prices).value || 0)
      .filter((v) => v > 0);
    return vals.length ? Math.min(...vals) : 0;
  }
  function renderTargetNotice() {
    const el = document.getElementById("wishTargets");
    if (!el) return;
    const hits = [];
    targets.entries().forEach(({ cardId, v, cur }) => {
      const card = cardsById.get(cardId);
      if (!card || !wishlist.hasCard(cardId)) return;
      const now = currentWishValue(card);
      const targetNow = shared.moneyToCurrent(v, cur);
      if (now > 0 && targetNow > 0 && now <= targetNow) hits.push({ card, now, targetNow });
    });
    if (!hits.length) { el.hidden = true; el.innerHTML = ""; return; }
    hits.sort((a, b) => (a.now / a.targetNow) - (b.now / b.targetNow));
    const curSym = shared.getCurrency();
    const chips = hits.slice(0, 6).map(({ card, now }) =>
      `<a class="wish-drop-chip" href="${shared.escapeAttribute(enderecoDoSet(card))}">${shared.escapeHtml(card.name)} <span class="wish-target-now">🎯 ${shared.escapeHtml(shared.formatMoney(curSym, now))}</span></a>`).join("");
    el.innerHTML = `<strong>${shared.escapeHtml(tn("wish.target.hit", hits.length))}</strong><span class="wish-drop-chips">${chips}</span>`;
    el.hidden = false;
  }
  // Sino no tile: define/edita o alvo via prompt (vazio remove). Estado no botão.
  function targetBellHtml(card) {
    const cur = targets.get(card.id);
    const label = cur
      ? t("wish.target.editAria", { v: shared.formatMoney(cur.cur, cur.v) })
      : t("wish.target.setAria");
    // Mesmo desenho dos outros botões do rodapé (.tile-btn: círculo de 34px,
    // ícone em traço) — antes era um 🔔 emoji solto sobre a imagem.
    return `<button type="button" class="tile-btn wish-target-btn${cur ? " has-target" : ""}" data-wish-target="${shared.escapeAttribute(card.id)}" title="${shared.escapeAttribute(label)}" aria-label="${shared.escapeAttribute(label)}">${BELL_ICON}</button>`;
  }
  const BELL_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';
  function decorateTile(node, card) {
    // O sino entra no RODAPÉ do tile, no canto oposto ao de Lista/♡/+ (o
    // .tile-actions tem margin-left:auto, então ele fica na ponta esquerda).
    // Modo compacto (sem .tile-foot): SEM sino — é o modo de cadastro rápido;
    // o alvo de preço continua na visão normal.
    const foot = node.querySelector(".tile-foot");
    if (!foot) return node;
    foot.insertAdjacentHTML("afterbegin", targetBellHtml(card));
    return node;
  }
  function handleTargetClick(btn) {
    const cardId = btn.dataset.wishTarget;
    const card = cardsById.get(cardId);
    const cur = targets.get(cardId);
    // Caixa inline, e não window.prompt: em webview de Instagram/Facebook o
    // prompt é suprimido, e o sino de alvo de preço falhava MUDO — justamente
    // pro público que mais chega por link de rede social (ver caixaDeTexto).
    shared.caixaDeTexto({
      titulo: t("wish.target.prompt", { name: card ? card.name : cardId, cur: shared.getCurrency() }),
      valor: shared.moneyInput(cur && cur.v)
    }).then((raw) => {
      if (raw === null) return; // cancelou
      // Lê na régua do idioma (shared.parseMoney), como os outros campos de
      // dinheiro. Aqui a vírgula era SEMPRE a decimal, com uma conta própria:
      // em inglês, o alvo "1,250" gravava 1.25 (2026-11-22).
      const v = shared.parseMoney(raw);
      targets.set(cardId, v > 0 ? v : 0, shared.getCurrency());
      const fresh = targets.get(cardId);
      btn.classList.toggle("has-target", !!fresh);
      const label = fresh ? t("wish.target.editAria", { v: shared.formatMoney(fresh.cur, fresh.v) }) : t("wish.target.setAria");
      btn.title = label; btn.setAttribute("aria-label", label);
      renderTargetNotice();
    });
  }

  function inGameFilter(card) {
    return shared.cardMatchesGameFilter(card, gameFilter); // a mesma régua da Coleção
  }

  // Cartas com pelo menos uma variante na lista de desejos.
  function wantedCards() {
    return cards.filter((card) => inGameFilter(card) && wishlist.hasCard(card.id));
  }

  // Reconstrói um <select> de filtro mantendo a 1ª opção ("Todos") e preservando
  // a seleção atual se ela ainda existir no novo conjunto (igual à Coleção).
  function fillFilter(select, values, formatLabel) {
    if (!select) return;
    const prev = select.value;
    while (select.options.length > 1) select.remove(1);
    addOptions(select, values, formatLabel);
    select.value = values.includes(prev) ? prev : "";
  }

  // Os filtros seguem o filtro de jogo: só as opções das cartas desejadas
  // daquele jogo (wantedCards() já respeita o gameFilter). Mesmos campos da
  // Coleção — Raridade e a faixa de Valor entraram em 2026-09-14, quando a
  // barra passou a ser a mesma das duas telas.
  function refreshFilters() {
    const myCards = wantedCards();
    fillFilter(elements.pokemonFilter, unique(myCards.map((card) => card.pokemonName || speciesName(card.name))));
    fillFilter(elements.setFilter, unique(myCards.map((card) => card.set)));
    fillFilter(elements.languageFilter, unique(myCards.map((card) => shared.normalizeCardLanguage(card.language))), (value) => {
      const emoji = shared.cardFlagEmoji(value);
      return (emoji ? emoji + " " : "") + shared.cardLanguageLabel(value);
    });
    // Raridade pelo nome do jogo e acabamento só das versões desejadas — a
    // régua do capsula.js, a mesma da Coleção. A raridade ia em ordem
    // alfabética; agora vai na escada, como nas outras grades.
    const cap = window.TCGCapsula;
    fillFilter(elements.rarityFilter, cap.opcoesRaridade(myCards), cap.rotuloRaridade);
    const pares = shared.cardVariantPairs(myCards).filter(({ card, variant }) => wishlist.has(card.id, variant));
    fillFilter(elements.finishFilter, cap.opcoesAcabamento(pares, gameFilter));
  }

  function hydrateFilters() {
    refreshFilters();
    const pref = shared.getCardLang();
    if (pref !== "all" && Array.from(elements.languageFilter.options).some((option) => option.value === pref)) {
      elements.languageFilter.value = pref;
    }
    // Rótulos da faixa de valor com o símbolo da moeda atual (R$/$/€…).
    if (elements.valueFilter) {
      const sym = shared.currencySymbol();
      const labels = { "0-10": `≤ ${sym} 10`, "10-50": `${sym} 10–50`, "50-200": `${sym} 50–200`, "200-": `${sym} 200+` };
      Array.from(elements.valueFilter.options).forEach((o) => { if (labels[o.value]) o.textContent = labels[o.value]; });
    }
  }

  // 1º filtro: Pokémon (espécie) / Personagens (Lorcana), conforme o jogo.
  function updatePokemonFilterLabel() {
    const label = document.querySelector('label[for="pokemonFilter"]');
    if (label) label.textContent = gameFilter !== "pokemon" && gameFilter !== "all" ? t("toolbar.characters") : t("toolbar.pokemon");
  }

  function bindEvents() {
    if (elements.cardsSortSelect) {
      elements.cardsSortSelect.value = cardsSort;
      elements.cardsSortSelect.addEventListener("change", () => {
        cardsSort = elements.cardsSortSelect.value;
        localStorage.setItem("tcg-wishlist-sort", cardsSort);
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
        const eraCompacto = cardsView === "compact";
        cardsView = shared.gridViewValue(button.dataset.gridView);
        localStorage.setItem("tcg-wishlist-view", cardsView);
        const virouCompacto = cardsView === "compact";
        applyCardsView();
        if (eraCompacto !== virouCompacto) render();
      });
    }

    // Barra de filtros recolhível em QUALQUER largura, aberta pelo "Filtros"
    // da linha do título — o mesmo desenho (e a MESMA chave de preferência)
    // da Coleção: quem deixa a barra aberta lá quer ela aberta aqui também.
    if (elements.filtersBtn) {
      const bar = document.getElementById("wishlistFilters");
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
      refreshFilters();
      render({ resetCount: true });
    });

    const applyFilters = () => render({ resetCount: true });
    elements.search.addEventListener("input", debounce(applyFilters, 200));
    [elements.pokemonFilter, elements.setFilter, elements.languageFilter, elements.rarityFilter, elements.finishFilter, elements.valueFilter].forEach((element) => {
      if (element) element.addEventListener("input", applyFilters);
    });

    if (elements.exportBtn) elements.exportBtn.addEventListener("click", openExportModal);
    if (elements.shareBtn) elements.shareBtn.addEventListener("click", shareWishlist);

    elements.grid.addEventListener("click", (event) => {
      // Sino do preço-alvo: antes de tudo (não abre preview nem remove desejo).
      const targetBtn = event.target.closest("[data-wish-target]");
      if (targetBtn) { handleTargetClick(targetBtn); return; }

      const imageButton = event.target.closest("[data-preview-card-id]");
      if (imageButton) {
        preview.open(imageButton.dataset.previewCardId, imageButton.dataset.previewVariant);
        return;
      }

      // Remover do desejo (♥) ou marcar como tenho ("comprei!") — ambos tiram
      // a variante da lista, então o tile sai da grade. O − desfaz o "comprei!".
      if (shared.handleWantTileClick(event, wishlist)
        || shared.handleRemoveOneTileClick(event, owned)
        || shared.handleOwnedTileClick(event, owned, wishlist)) {
        refresh();
      }
    });
  }

  // Pares carta×variante que estão na lista de desejos e batem nos filtros.
  // Critério primário: carta com imagem antes; secundário: a ordenação escolhida.
  function wantedPairs() {
    const cmp = sortComparator();
    const acab = elements.finishFilter ? elements.finishFilter.value : "";
    return shared.cardVariantPairs(filterCards())
      .filter(({ card, variant }) => wishlist.has(card.id, variant) && window.TCGCapsula.casaAcabamento(card, variant, acab))
      .sort((a, b) =>
        (Number(shared.cardHasImage(b.card)) - Number(shared.cardHasImage(a.card))) || cmp(a, b));
  }

  // Comparador do Ordenar (src/ordenar.js, o mesmo de toda grade). "Data de
  // adição" = ordem em que a carta entrou na lista (a ordem das chaves do
  // store, como na Coleção).
  function sortComparator() {
    let posDe = null;
    return ordenar.compara(cardsSort, {
      preco: (p) => shared.cardValue(p.card, p.variant, prices, shared.DEFAULT_CONDITION).value || 0,
      adicao: (p) => {
        if (!posDe) posDe = new Map(Object.keys(wishlist.toObject()).map((id, i) => [id, i]));
        return posDe.get(p.card.id);
      },
      depois: () => render()
    });
  }

  // Alterna grade/lista (mesma classe .is-list) e reflete nos botões.
  function applyCardsView() {
    shared.applyGridViewClasses(elements.grid, cardsView);
    if (elements.cardsViewToggle) {
      elements.cardsViewToggle.querySelectorAll("[data-grid-view]").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.gridView === cardsView));
      });
    }
  }

  function render({ resetCount = false } = {}) {
    updatePokemonFilterLabel();
    const tiles = wantedPairs();
    // Etiqueta do jogo no tile (2026-09-29) quando a lista MISTURA jogos
    // ("Todos"/"Vintage"): desejo de Pokémon, One Piece e Lorcana na mesma
    // grade, e "Base Set · 4/102" não diz de qual jogo é. Pela lista inteira,
    // não pela página: a etiqueta não pode surgir no meio da rolagem.
    const gameTag = tiles.some((p) => p.card.game !== tiles[0].card.game);
    pager.render(tiles, ({ card, variant }) => decorateTile(shared.variantTile(card, variant, owned, wishlist, prices, { lists: true, compact: cardsView === "compact", gameTag }), card), { resetCount });
    updateStats(tiles.length);
  }

  // Remove do DOM os tiles cuja variante saiu do desejo, sem reconstruir a
  // grade inteira (evita o "piscar" das imagens). Se a lista esvaziar com os
  // filtros atuais, mostra o estado vazio adequado.
  function refresh() {
    renderDropNotice();
    renderTargetNotice();
    elements.grid.querySelectorAll(".card-tile").forEach((tile) => {
      if (wishlist.has(tile.dataset.tileCardId, tile.dataset.tileVariant)) {
        shared.refreshTileOwnership(tile, owned, wishlist);
      } else {
        tile.remove();
      }
    });
    updateStats(wantedPairs().length);
  }

  function updateStats(tileCount) {
    const myCards = wantedCards();
    // Identidade (nome + @) no cartão-herói, como na Coleção.
    shared.renderDashProfile(elements.dashProfile);
    // Exportar/Compartilhar só fazem sentido com carta na lista (a Coleção
    // esconde os dela do mesmo jeito). Vale a lista TODA, não o filtro: com
    // "Lorcana" ativo e nada de Lorcana, a lista continua existindo.
    const temLista = shared.GAME_SLUGS.some((g) => wishlistByGame[g].knownCardIds().length > 0);
    if (elements.exportBtn) elements.exportBtn.hidden = !temLista;
    if (elements.shareBtn) elements.shareBtn.hidden = !temLista;
    elements.empty.hidden = tileCount > 0;
    if (!tileCount) {
      elements.empty.dataset.i18nHtml = wishlist.size ? "empty.wishlistFiltered" : "empty.wishlist";
      elements.empty.innerHTML = t(elements.empty.dataset.i18nHtml);
    }
    // O "N resultados" saiu da tela (2026-09-17); a conta fica, o elemento é
    // opcional — repor o <p> traz o número de volta.
    if (elements.resultCount) elements.resultCount.textContent = tn("results.count", tileCount);
    elements.distinctCount.textContent = myCards.length;
    elements.setsCount.textContent = unique(myCards.map((card) => card.set)).length;
    if (elements.wishlistValue) {
      let total = 0;
      myCards.forEach((card) => {
        wishlist.variants(card.id).forEach((variant) => {
          total += shared.cardValue(card, variant, prices).value;
        });
      });
      elements.wishlistValue.textContent = total > 0 ? shared.formatMoney(shared.getCurrency(), total) : "—";
    }
  }

  function filterCards() {
    const pokemonValue = elements.pokemonFilter.value;
    const setValue = elements.setFilter.value;
    const languageValue = elements.languageFilter.value;
    const rarityValue = elements.rarityFilter ? elements.rarityFilter.value : "";
    // Faixa de valor ("min-max" na moeda atual; max vazio = sem teto) — a
    // mesma régua da Coleção, medida na variante padrão da carta.
    const range = (elements.valueFilter && elements.valueFilter.value) || "";
    const [vMin, vMax] = range ? range.split("-").map((x) => (x === "" ? null : Number(x))) : [null, null];
    const valueOf = shared.memoValue((card) => shared.cardValue(card, shared.defaultVariant(card), prices, shared.DEFAULT_CONDITION).value || 0);

    return wantedCards().filter((card) => {
      const matchesQuery = shared.matchesCardQuery(card, elements.search.value);
      const matchesPokemon = !pokemonValue || (card.pokemonName || speciesName(card.name)) === pokemonValue;
      const matchesSet = !setValue || card.set === setValue;
      const matchesLanguage = !languageValue || shared.normalizeCardLanguage(card.language) === languageValue;
      const matchesRarity = !rarityValue || window.TCGCapsula.nomeRaridade(card) === rarityValue;
      const matchesValue = !range || (function () { const v = valueOf(card); return (vMin == null || v >= vMin) && (vMax == null || v <= vMax); })();

      return matchesQuery && matchesPokemon && matchesSet && matchesLanguage && matchesRarity && matchesValue;
    });
  }

  // ===========================================================================
  // Exportar a lista de desejo (Liga / texto / CSV) — 2026-09-14
  //
  // O caso de uso nº 1 é o mesmo da Coleção, só que ao contrário: a wishlist é
  // a lista de COMPRAS, então colar na "Compra por Lista" da Liga é o destino
  // natural. Gerador (export-liga.js) e modal (export-ui.js) são os da Coleção;
  // aqui só entra a origem: cada par carta×variante desejado vira UMA linha
  // (a lista não guarda quantidade nem condição — a Liga assume NM).
  // ESCOPO = o que está na tela (filtros e busca valem), como na Coleção.
  // ===========================================================================
  function exportEntradas(pares, jogo) {
    return pares
      .filter(({ card }) => !jogo || card.game === jogo)
      .map(({ card, variant }) => ({ id: card.id, q: 1, v: variant }));
  }
  function exportJogosDisponiveis(pares) {
    return shared.GAME_SLUGS.filter((g) => pares.some(({ card }) => card.game === g));
  }
  function openExportModal() {
    const ex = window.TCGExportLiga;
    if (!ex || !window.TCGExportUI) return;
    const pares = wantedPairs();
    const jogos = exportJogosDisponiveis(pares);
    const byId = {};
    cardsById.forEach((card, id) => { byId[id] = card; });
    window.TCGExportUI.abrir({
      titulo: t("wishlist.export.title"),
      jogos,
      rotuloJogo: gameLabelOf,
      // `jogo` vazio = todos (texto/CSV); no formato Liga o modal manda o jogo.
      texto: (formato, jogo) => ex.exportar(formato, exportEntradas(pares, jogo), byId, jogo || (jogos.length === 1 ? jogos[0] : "")),
      escopo: (n) => t("export.scope", { n }),
      arquivo: "lista-de-desejo-sleevu"
    });
  }

  // Compartilhar por link público: o MESMO share da Coleção (kind "collection",
  // lido pela view ?s= do collection.js), marcado com scope "wishlist" pra o
  // banner dizer o que é. Sempre snapshot — o perfil público não mostra a lista
  // de desejo, então não há "link vivo" pra copiar como na Coleção.
  function buildShareData() {
    const items = [];
    shared.cardVariantPairs(wantedCards()).forEach(({ card, variant }) => {
      if (!wishlist.has(card.id, variant)) return;
      const src = shared.cardImageSources(card);
      const unit = shared.cardValue(card, variant, prices).value || 0;
      const vbrl = shared.convertMoney(unit, shared.getCurrency(), "BRL");
      items.push({
        id: card.id, n: card.name, s: card.set, num: card.number, lang: card.language,
        g: card.game, v: variant, q: 1, vbrl: vbrl == null ? 0 : Math.round(vbrl * 100) / 100,
        img: src.url, fb: src.fallback || ""
      });
    });
    items.sort((a, b) => b.vbrl - a.vbrl);
    return { items, scope: "wishlist" };
  }
  async function shareWishlist() {
    const btn = elements.shareBtn;
    const original = t("wishlist.share");
    // Botão SÓ-ÍCONE: o rótulo vive num <span> escondido (leitor de tela +
    // aria-live); o feedback VISUAL de sucesso é o ✓ no lugar do ícone.
    const setLabel = (txt) => { (btn.querySelector("span") || btn).textContent = txt; };
    const setOk = (on) => btn.classList.toggle("is-ok", !!on);
    const data = buildShareData();
    if (!data.items.length) { shared.toastSimples(t("export.empty")); return; }
    btn.disabled = true; setLabel(t("collection.share.creating"));
    const res = await shared.createShare("collection", t("wishlist.shared.label"), data);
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
  }
})();
