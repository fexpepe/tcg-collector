// Binders: fichários visuais de cartas. Página única (binders.html) com:
//  - Galeria: criar binders e listá-los (grid/lista); clicar abre um binder.
//  - Detalhe (?id=): um binder aberto, com abas Cartas/Resumo/Editar/Imprimir.
// Cada binder tem um tipo: "collection" (cartas que você tem) ou "sale"
// (vitrine com foto/preço/condição). Sem inline handlers (CSP script-src 'self').
(function () {
  const shared = window.TCGShared;
  if (!shared) return;
  const root = document.getElementById("binderGallery");
  if (!root) return;

  const {
    t, tn, escapeHtml, escapeAttribute, localizedImg, cardImageSources, cardLabel,
    cardCode, matchesCardQuery, loadCatalog, defaultVariant, getLocale,
    CARD_CONDITIONS, DEFAULT_CONDITION, debounce
  } = shared;

  // Tipo do binder agora é por-binder ("collection" | "sale"). `isSale` é
  // ajustado conforme o binder em foco (detalhe/editor/exportar/imprimir).
  function isSaleBinder(binder) { return !!binder && binder.type === "sale"; }
  let isSale = false;
  // ?id= abre um binder específico (modo detalhe); sem id mostra a galeria.
  // ?s= abre um binder compartilhado (somente leitura, vindo da nuvem).
  const openId = new URLSearchParams(window.location.search).get("id");
  const shareId = new URLSearchParams(window.location.search).get("s");

  // Binders UNIFICADOS (uma página, todos os jogos): um binder pode ter cartas de
  // qualquer jogo. As stores de coleção/desejo/preços (resumo Tenho/Faltando,
  // "marcar tudo", busca) viram facades que despacham por jogo (cardGameMap,
  // populado quando o catálogo dos dois jogos carrega).
  const { cardGameMap, ownedByGame, wishlistByGame, owned: ownedStore, wishlist: wishlistStore, prices: pricesStore } = shared.createCrossGameStores();
  let editorGameFilter = "all"; // filtro do seletor de cartas (ALL/Pokémon/Lorcana)

  // Ícones em SVG de traço (currentColor), como no resto do site. Os da
  // galeria substituem os glifos ✎ ⧉ 🗑 que os botões usavam até 2026-09-26.
  const svg = (inner, extra) => `<svg${extra || ""} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const IC = {
    binder: svg('<rect x="6" y="3" width="14" height="18" rx="2"/><path d="M4 7.5h4M4 12h4M4 16.5h4"/>'),
    export: svg('<path d="M12 3v11"/><path d="m8 10.5 4 4 4-4"/><path d="M4.5 16.5v2a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2"/>'),
    // Impressora: o mesmo desenho do admin.js.
    print: svg('<path d="M6 9V3h12v6"/><rect x="6" y="14" width="12" height="7" rx="1"/><path d="M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2"/>'),
    // "Configurar": controles deslizantes (formato, páginas, cor, descrição).
    settings: svg('<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'),
    trash: svg('<path d="M4 7h16"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12"/><path d="M10 11v6M14 11v6"/>'),
    copy: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
    plus: svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
    minus: svg('<line x1="5" y1="12" x2="19" y2="12"/>'),
    close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
    prev: svg('<polyline points="15 18 9 12 15 6"/>', ' class="binder-flip-ic"'),
    next: svg('<polyline points="9 18 15 12 9 6"/>', ' class="binder-flip-ic"'),
    book: svg('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 3v18"/>'),
    check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
    eye: svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'),
    swap: svg('<path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5"/>'),
    chevL: svg('<polyline points="15 18 9 12 15 6"/>'),
    chevR: svg('<polyline points="9 18 15 12 9 6"/>'),
    money: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.2v9.6M14.4 9.6c0-1-1.1-1.6-2.4-1.6s-2.4.6-2.4 1.6 1 1.5 2.4 1.9 2.5 1 2.5 2-1.1 1.7-2.5 1.7-2.5-.7-2.5-1.7"/></svg>'
  };

  const GRIDS = {
    "2x2": { cols: 2, rows: 2 },
    "3x3": { cols: 3, rows: 3 },
    "4x4": { cols: 4, rows: 4 },
    "5x5": { cols: 5, rows: 5 }
  };
  const GRID_ORDER = ["2x2", "3x3", "4x4", "5x5"];
  const DEFAULT_GRID = "3x3";

  // Pokédex Nacional #1–151 (Kanto). Os nomes não são traduzidos em PT-BR, então
  // a mesma lista serve para os dois idiomas. Usados como "placeholders" no
  // template: cada slot mostra o Pokémon e, ao clicar, abre o catálogo já
  // filtrado por aquele nome.
  const POKEDEX_151 = [
    "Bulbasaur", "Ivysaur", "Venusaur", "Charmander", "Charmeleon", "Charizard",
    "Squirtle", "Wartortle", "Blastoise", "Caterpie", "Metapod", "Butterfree",
    "Weedle", "Kakuna", "Beedrill", "Pidgey", "Pidgeotto", "Pidgeot", "Rattata",
    "Raticate", "Spearow", "Fearow", "Ekans", "Arbok", "Pikachu", "Raichu",
    "Sandshrew", "Sandslash", "Nidoran♀", "Nidorina", "Nidoqueen", "Nidoran♂",
    "Nidorino", "Nidoking", "Clefairy", "Clefable", "Vulpix", "Ninetales",
    "Jigglypuff", "Wigglytuff", "Zubat", "Golbat", "Oddish", "Gloom", "Vileplume",
    "Paras", "Parasect", "Venonat", "Venomoth", "Diglett", "Dugtrio", "Meowth",
    "Persian", "Psyduck", "Golduck", "Mankey", "Primeape", "Growlithe", "Arcanine",
    "Poliwag", "Poliwhirl", "Poliwrath", "Abra", "Kadabra", "Alakazam", "Machop",
    "Machoke", "Machamp", "Bellsprout", "Weepinbell", "Victreebel", "Tentacool",
    "Tentacruel", "Geodude", "Graveler", "Golem", "Ponyta", "Rapidash", "Slowpoke",
    "Slowbro", "Magnemite", "Magneton", "Farfetch'd", "Doduo", "Dodrio", "Seel",
    "Dewgong", "Grimer", "Muk", "Shellder", "Cloyster", "Gastly", "Haunter",
    "Gengar", "Onix", "Drowzee", "Hypno", "Krabby", "Kingler", "Voltorb",
    "Electrode", "Exeggcute", "Exeggutor", "Cubone", "Marowak", "Hitmonlee",
    "Hitmonchan", "Lickitung", "Koffing", "Weezing", "Rhyhorn", "Rhydon",
    "Chansey", "Tangela", "Kangaskhan", "Horsea", "Seadra", "Goldeen", "Seaking",
    "Staryu", "Starmie", "Mr. Mime", "Scyther", "Jynx", "Electabuzz", "Magmar",
    "Pinsir", "Tauros", "Magikarp", "Gyarados", "Lapras", "Ditto", "Eevee",
    "Vaporeon", "Jolteon", "Flareon", "Porygon", "Omanyte", "Omastar", "Kabuto",
    "Kabutops", "Aerodactyl", "Snorlax", "Articuno", "Zapdos", "Moltres",
    "Dratini", "Dragonair", "Dragonite", "Mewtwo", "Mew"
  ];

  // Monta os slots-placeholder de um template a partir de uma lista de nomes.
  function templateSlotsFromNames(names, grid) {
    const per = slotCount(grid);
    const pages = Math.max(1, Math.ceil(names.length / per));
    const slots = new Array(pages * per).fill(null);
    names.forEach((name, i) => {
      const dex = i + 1;
      slots[i] = {
        template: true,
        name,
        // Símbolos de gênero não casam na busca do catálogo; usa o nome-base.
        query: name.replace(/[♀♂]/g, "").trim(),
        dexId: dex,
        image: shared.spriteUrl(dex),
        label: ""
      };
    });
    return { slots, pages };
  }

  // Info de template de um slot (nome do Pokémon, busca, dexId). Aceita tanto um
  // slot placeholder (template:true) quanto um slot já preenchido que carregou a
  // info em `tpl`. Usada pra restaurar o placeholder quando a carta é removida.
  function slotTemplateInfo(slot) {
    if (!slot) return null;
    if (slot.template) return { name: slot.name, query: slot.query, dexId: slot.dexId };
    return slot.tpl || null;
  }
  // Recria o slot-placeholder de template a partir da info carregada (ou null).
  function templatePlaceholder(tpl) {
    return tpl ? { template: true, name: tpl.name, query: tpl.query, dexId: tpl.dexId, image: shared.spriteUrl(tpl.dexId), label: "" } : null;
  }

  const TEMPLATES = {
    pokedex151: { labelKey: "binders.template.151", build: (grid) => templateSlotsFromNames(POKEDEX_151, grid) }
  };
  const MAX_PHOTOS = 150;       // teto de fotos no IndexedDB (limite pedido)
  const PHOTO_MAX_DIM = 900;    // redimensiona o lado maior antes de guardar
  const PHOTO_QUALITY = 0.82;   // WebP

  function slotCount(grid) {
    const g = GRIDS[grid] || GRIDS[DEFAULT_GRID];
    return g.cols * g.rows;
  }
  function uid(prefix) {
    const rnd = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    return `${prefix}${rnd}`;
  }
  function fmtPrice(value) {
    const n = Number(value);
    if (!n) return "";
    return n.toLocaleString(getLocale ? getLocale() : "pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // ---------------------------------------------------------------------------
  // Fotos: IndexedDB (Blob comprimido). 100% local — nunca sai do navegador.
  // ---------------------------------------------------------------------------
  const DB_NAME = "tcg-collector";
  const DB_VERSION = 1;
  const PHOTO_STORE = "binderPhotos";
  let dbPromise = null;
  const urlCache = new Map();
  // IndexedDB pode faltar (modo privado em alguns navegadores). Detecta cedo
  // para esconder os controles de foto em vez de falhar no upload.
  const PHOTOS_ENABLED = (() => {
    try { return typeof indexedDB !== "undefined" && !!indexedDB; } catch (error) { return false; }
  })();

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      let req;
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (error) {
        dbPromise = null; // não envenena: permite nova tentativa depois
        reject(error);
        return;
      }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PHOTO_STORE)) db.createObjectStore(PHOTO_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbPromise = null; reject(req.error); };
    });
    return dbPromise;
  }
  function idbDo(storeMode, fn) {
    return openDB().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(PHOTO_STORE, storeMode);
      const store = tx.objectStore(PHOTO_STORE);
      let result;
      const request = fn(store);
      if (request) request.onsuccess = () => { result = request.result; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }));
  }
  function putPhotoBlob(blob) {
    const id = uid("p_");
    return idbDo("readwrite", (store) => store.put(blob, id)).then(() => id);
  }
  function getPhotoBlob(id) {
    return idbDo("readonly", (store) => store.get(id));
  }
  function deletePhoto(id) {
    if (!id) return Promise.resolve();
    const cached = urlCache.get(id);
    if (cached) { URL.revokeObjectURL(cached); urlCache.delete(id); }
    return idbDo("readwrite", (store) => store.delete(id)).catch(() => {});
  }
  function countPhotos() {
    return idbDo("readonly", (store) => store.count()).catch(() => 0);
  }
  function photoURL(id) {
    if (!id) return Promise.resolve("");
    if (urlCache.has(id)) return Promise.resolve(urlCache.get(id));
    return getPhotoBlob(id).then((blob) => {
      if (!blob) return "";
      const url = URL.createObjectURL(blob);
      urlCache.set(id, url);
      return url;
    }).catch(() => "");
  }
  // Revoga todos os object URLs ao sair da página (evita acúmulo de Blobs em
  // memória em sessões longas com muitas fotos).
  window.addEventListener("pagehide", () => {
    urlCache.forEach((url) => URL.revokeObjectURL(url));
    urlCache.clear();
  });

  // Redimensiona/comprime a foto enviada para WebP antes de guardar.
  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("read"));
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, PHOTO_MAX_DIM / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("blob")), "image/webp", PHOTO_QUALITY);
        };
        img.onerror = () => reject(new Error("decode"));
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------------------------------------------------------------------------
  // Store dos binders (localStorage). { collection: [...], sale: [...] }
  // ---------------------------------------------------------------------------
  // Binders são GLOBAIS (cross-game) — uma lista só pra todos os jogos. Migra
  // one-time as listas per-game (e a legada sem prefixo) pra cá.
  const STORAGE_KEY = "tcg-collector-binders-all-v1";
  function readBinderList(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "null");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
      const out = [];
      if (Array.isArray(parsed.binders)) out.push(...parsed.binders);
      if (Array.isArray(parsed.collection)) parsed.collection.forEach((b) => { b.type = b.type || "collection"; out.push(b); });
      if (Array.isArray(parsed.sale)) parsed.sale.forEach((b) => { b.type = b.type || "sale"; out.push(b); });
      return out;
    } catch (error) { return []; }
  }
  function readData() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch (error) { /* ignora */ }
    // Primeira vez no formato global: junta o que houver dos namespaces antigos.
    const merged = [];
    const seen = new Set();
    ["tcg-collector-pokemon-binders-v1", "tcg-collector-lorcana-binders-v1", "tcg-collector-binders-v1"].forEach((k) => {
      readBinderList(k).forEach((b) => { if (b && b.id && !seen.has(b.id)) { seen.add(b.id); merged.push(b); } });
    });
    return { binders: merged };
  }
  const data = readData();
  // Migração: junta os antigos arrays collection/sale num único `binders`,
  // marcando o tipo de cada um.
  if (!Array.isArray(data.binders)) {
    data.binders = [];
    if (Array.isArray(data.collection)) data.collection.forEach((b) => { b.type = b.type || "collection"; data.binders.push(b); });
    if (Array.isArray(data.sale)) data.sale.forEach((b) => { b.type = b.type || "sale"; data.binders.push(b); });
  }
  delete data.collection;
  delete data.sale;
  data.binders.forEach((b) => { if (b.type !== "sale") b.type = "collection"; });
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      shared.marcaSuja(STORAGE_KEY); // escrita direta: acorda o laço de sync
    } catch (error) {
      // QuotaExceededError: avisa em vez de perder dados em silêncio.
      alert(t("binders.storageFull"));
    }
  }
  // Persiste a migração pro formato unificado, só quando ela mudou algo:
  // gravar em toda abertura punha a conta inteira na fila de envio.
  if (localStorage.getItem(STORAGE_KEY) !== JSON.stringify(data)) save();
  shared.acompanhaDisco(STORAGE_KEY, data);
  function list() { return data.binders; }
  function getBinder(id) { return list().find((b) => b.id === id); }
  // Acha o binder dono de um elemento de evento (delegação). Null-safe: devolve
  // null se não houver [data-binder-id] acima do elemento.
  function eventBinder(el) {
    const article = el && el.closest("[data-binder-id]");
    return article ? getBinder(article.dataset.binderId) : null;
  }
  // Apaga as fotos (IndexedDB) de um conjunto de slots — usado ao encolher
  // grade/páginas e ao remover binder/página (evita blobs órfãos).
  function deleteSlotsPhotos(slots) {
    (slots || []).forEach((slot) => { if (slot && slot.photoId) deletePhoto(slot.photoId); });
  }

  // Um binder tem N páginas, cada uma com slotCount(grid) slots. Os slots ficam
  // num único array achatado (length = pages × slotCount), indexado globalmente.
  function pageCount(binder) { return Math.max(1, binder.pages || 1); }
  function normalizeSlots(binder) {
    if (!GRIDS[binder.grid]) binder.grid = DEFAULT_GRID;
    const per = slotCount(binder.grid);
    if (!Number.isInteger(binder.pages) || binder.pages < 1) {
      // Migração de binders antigos (sem páginas): deriva das slots existentes.
      binder.pages = Math.max(1, Math.ceil((Array.isArray(binder.slots) ? binder.slots.length : 0) / per) || 1);
    }
    const n = per * binder.pages;
    if (!Array.isArray(binder.slots)) binder.slots = [];
    if (binder.slots.length < n) binder.slots = binder.slots.concat(Array(n - binder.slots.length).fill(null));
    else if (binder.slots.length > n) binder.slots = binder.slots.slice(0, n);
    return binder;
  }
  list().forEach(normalizeSlots);

  // Página atual de cada binder (em memória; não precisa persistir).
  const pageState = new Map();
  function currentPage(binder) { return Math.min(pageState.get(binder.id) || 0, pageCount(binder) - 1); }
  function setCurrentPage(binder, idx) { pageState.set(binder.id, Math.max(0, Math.min(idx, pageCount(binder) - 1))); }

  // Aba ativa de cada binder (Cartas | Resumo | Editar | Imprimir).
  const tabState = new Map();
  function currentTab(binder) { return tabState.get(binder.id) || "summary"; }
  function setTab(binder, tab) { tabState.set(binder.id, tab); }

  function createBinder(name, grid, type) {
    const binder = {
      id: uid("b_"),
      name: name || t("binders.new"),
      type: type === "sale" ? "sale" : "collection",
      subtitle: "",
      description: "",
      color: "",
      grid: GRIDS[grid] ? grid : DEFAULT_GRID,
      pages: 1,
      slots: Array(slotCount(grid)).fill(null),
      updatedAt: Date.now()
    };
    list().unshift(binder);
    save();
    return binder;
  }
  // Preenche um binder recém-criado com os placeholders de um template.
  function applyTemplate(binder, templateId) {
    const tpl = TEMPLATES[templateId];
    if (!tpl) return;
    const { slots, pages } = tpl.build(binder.grid);
    binder.slots = slots;
    binder.pages = pages;
    binder.updatedAt = Date.now();
    save();
  }
  function removeBinder(id) {
    const binder = getBinder(id);
    if (!binder) return;
    deleteSlotsPhotos(binder.slots);
    data.binders = list().filter((b) => b.id !== id);
    // Tombstone pra exclusão propagar na sincronização (senão volta de outro device).
    data.deleted = data.deleted || {};
    data.deleted[id] = Date.now();
    pageState.delete(id);
    save();
  }
  // Duplica um binder (copia as fotos no IndexedDB para não compartilhar blobs).
  async function duplicateBinder(id) {
    const src = getBinder(id);
    if (!src) return;
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = uid("b_");
    copy.name = `${src.name} ${t("binders.copySuffix")}`;
    copy.updatedAt = Date.now();
    for (const slot of copy.slots) {
      if (slot && slot.photoId) {
        try {
          const blob = await getPhotoBlob(slot.photoId);
          slot.photoId = blob ? await putPhotoBlob(blob) : null;
        } catch (error) { slot.photoId = null; }
      }
    }
    list().unshift(copy);
    save();
  }
  function setGrid(binder, grid) {
    if (!GRIDS[grid]) return;
    const newTotal = slotCount(grid) * pageCount(binder);
    // Ao encolher, apaga as fotos dos slots que serão descartados (sem órfãos).
    if (Array.isArray(binder.slots) && binder.slots.length > newTotal) {
      deleteSlotsPhotos(binder.slots.slice(newTotal));
    }
    binder.grid = grid;
    normalizeSlots(binder);
    setCurrentPage(binder, currentPage(binder));
    binder.updatedAt = Date.now();
    save();
  }

  // Adiciona uma página em branco no fim e pula para ela.
  function addPage(binder) {
    binder.pages = pageCount(binder) + 1;
    normalizeSlots(binder);
    setCurrentPage(binder, binder.pages - 1);
    binder.updatedAt = Date.now();
    save();
  }
  // Remove a página informada (e as fotos das cartas dela). Mantém ao menos uma.
  function removePage(binder, pageIdx) {
    if (pageCount(binder) <= 1) return;
    const per = slotCount(binder.grid);
    const start = pageIdx * per;
    deleteSlotsPhotos(binder.slots.slice(start, start + per));
    binder.slots.splice(start, per);
    binder.pages = pageCount(binder) - 1;
    setCurrentPage(binder, Math.min(pageIdx, pageCount(binder) - 1));
    binder.updatedAt = Date.now();
    save();
  }

  // Define o número de páginas direto (campo na configuração). Encolher apaga
  // as páginas finais e as fotos das cartas delas.
  function setPages(binder, n) {
    n = Math.max(1, Math.min(200, Math.floor(Number(n)) || 1));
    const per = slotCount(binder.grid);
    const newTotal = per * n;
    if (Array.isArray(binder.slots) && binder.slots.length > newTotal) {
      deleteSlotsPhotos(binder.slots.slice(newTotal));
    }
    binder.pages = n;
    normalizeSlots(binder);
    setCurrentPage(binder, currentPage(binder));
    binder.updatedAt = Date.now();
    save();
  }

  // Marca todas as cartas do binder (slots com cardId) como tendo/não tendo na
  // coleção. Slots de foto/rótulo livre são ignorados (não têm carta vinculada).
  function markAll(binder, owned) {
    (binder.slots || []).forEach((slot) => {
      if (!slot || !slot.cardId) return;
      const variant = slot.variant || "Normal";
      const has = ownedStore.variantTotal(slot.cardId, variant) > 0;
      if (owned && !has) ownedStore.toggleVariant(slot.cardId, variant);
      else if (!owned && has) ownedStore.toggleVariant(slot.cardId, variant);
    });
  }

  // Resumo do binder: páginas, cartas (slots com cartas do catálogo), quantas
  // você tem e quantas faltam, com o percentual de progresso.
  function binderStats(binder) {
    const cardSlots = (binder.slots || []).filter((slot) => slot && slot.cardId);
    const cards = cardSlots.length;
    const owned = cardSlots.filter((slot) => ownedStore.has(slot.cardId)).length;
    // Valor (na moeda escolhida): total, já gasto (cartas que tenho) e a comprar.
    let valueTotal = 0;
    let valueOwned = 0;
    cardSlots.forEach((slot) => {
      const v = shared.cardValue({ id: slot.cardId }, slot.variant || "Normal", pricesStore).value;
      if (!v) return;
      valueTotal += v;
      if (ownedStore.has(slot.cardId)) valueOwned += v;
    });
    return {
      pages: pageCount(binder),
      cards,
      owned,
      missing: cards - owned,
      pct: cards ? Math.round((owned / cards) * 100) : 0,
      valueTotal,
      valueOwned,
      valueToBuy: Math.max(0, valueTotal - valueOwned)
    };
  }

  // Arrastar e soltar: troca o conteúdo dos slots. Se o destino estiver vazio,
  // vira uma simples movimentação (a origem fica vazia).
  function moveSlot(binder, from, to) {
    if (from === to) return;
    const slots = binder.slots;
    if (from < 0 || to < 0 || from >= slots.length || to >= slots.length) return;
    const tmp = slots[to];
    slots[to] = slots[from];
    slots[from] = tmp;
    binder.updatedAt = Date.now();
    save();
  }

  // ---------------------------------------------------------------------------
  // Cartas: SÓ as que a tela mostra, pela borda (2026-10-08).
  // ---------------------------------------------------------------------------
  // Tocar num bolso vazio, em "Info" ou em imprimir chamava o
  // loadAllGamesCatalog: o catálogo dos 22 jogos (~6 mil arquivos, ~14 MB
  // comprimidos, centenas de MB de memória) — no celular, minutos de rede e
  // risco de a aba morrer. Agora cada uso pede o que mostra: as cartas do
  // binder, as da Coleção ou dos Desejos (a aba aberta do editor), e a aba
  // Catálogo busca pela borda (/api/search completa) o que for digitado. No
  // dev local, sem manifest nem borda, o catálogo de amostra segue respondendo.
  let cardsById = new Map();
  const comBorda = () => !!(window.SLEEVU && window.SLEEVU.manifest);
  let amostraPromise = null;
  function guardaCartas(lista) {
    (lista || []).forEach((card) => {
      if (!card || !card.id) return;
      cardsById.set(card.id, card);
      if (card.game) cardGameMap.set(card.id, card.game);
    });
  }
  function catalogoDeAmostra() {
    if (!amostraPromise) amostraPromise = shared.loadAllGamesCatalog().then((catalog) => { guardaCartas(catalog.cards); });
    return amostraPromise;
  }
  // As cartas destes ids em cardsById: pela borda, com os chunks dos sets de
  // reserva (loadOwnedFast). Espera a carga de preços do binder aberto, que
  // também mexe na tabela de preços.
  async function garanteCartas(ids) {
    if (!comBorda()) return catalogoDeAmostra();
    const faltam = [...new Set(ids)].filter((id) => id && !cardsById.has(id));
    if (!faltam.length) return;
    const porJogo = {};
    faltam.forEach((id) => jogosDoId(id).forEach((g) => { (porJogo[g] = porJogo[g] || []).push(id); }));
    try { await precoPromise; } catch (e) { /* segue sem esperar */ }
    const r = await shared.loadOwnedFast(porJogo);
    guardaCartas(r.cards);
  }
  // Aba Catálogo: a resposta da borda pro (jogo, termo) da vez.
  let buscaCatalogo = null; // { chave, cards } — cards null = a borda não respondeu
  let buscaSeq = 0;
  const chaveDoCatalogo = (term) => `${editorGameFilter}|${String(term || "").trim().toLowerCase()}`;
  async function buscaNaBorda(term) {
    const seq = ++buscaSeq;
    const chave = chaveDoCatalogo(term);
    const r = await shared.searchApiFull(editorGameFilter === "all" ? "all" : editorGameFilter, String(term).trim());
    if (seq !== buscaSeq || !editing) return;
    if (r) {
      Object.assign(window.TCG_PRICING = window.TCG_PRICING || {}, r.pricing);
      guardaCartas(r.cards);
      shared.enrichSetTotals(r.cards).then((mudou) => { if (mudou && seq === buscaSeq && editing) renderSearchResults(editing.query || ""); }).catch(() => { /* fica o número sozinho */ });
    }
    buscaCatalogo = { chave, cards: r ? r.cards : null };
    renderSearchResults(editing.query || "");
  }
  // O que a aba aberta do editor precisa ter em cardsById antes de listar.
  function preparaAba() {
    if (!editing) return Promise.resolve();
    const ids = editing.tab === "collection" ? [...collectionIds] : editing.tab === "wishlist" ? [...wishlistIds] : [];
    if (editing.draft && editing.draft.cardId) ids.push(editing.draft.cardId);
    return garanteCartas(ids).catch(() => { /* sem as cartas: a aba mostra o vazio */ });
  }

  // Preview da carta — o MESMO modal do Explorar, aberto pelo botão "info" do
  // slot, pra ver as infos da carta direto do binder.
  const cardPreview = shared.createCardPreview({
    getCard: (cardId) => cardsById.get(cardId),
    store: ownedStore,
    prices: pricesStore,
    wishlist: wishlistStore,
    onOwnedChange: () => render()
  });
  // ── Preço de mercado das cartas do binder aberto (2026-09-26) ─────────────
  // Desde o split-pricing (2026-09-19) a tabela de preços do site NASCE VAZIA
  // em produção e só enche com os sets que a tela carrega. Esta página não
  // carregava nenhum ao abrir — o catálogo vinha só no editor, sob demanda —,
  // então Valor total / Já gasto / Falta somavam apenas os preços digitados à
  // mão (o 151 do Fernando: 105 cartas e "R$ 4.900"). Agora, ao abrir, pede
  // as cartas do binder pelos ids: loadOwnedFast vai à borda (só esses ids,
  // com os preços) e cai nos chunks dos sets se ela falhar. De quebra o jogo
  // de cada carta entra no cardGameMap, e o "Tenho" e o preço manual de carta
  // que não é Pokémon passam a olhar a coleção certa.
  //
  // Bolso antigo sem jogo: prefixo, posse ou desejo. Os IDs sem prefixo
  // podem pertencer a Pokémon ou Lorcana.
  function jogosDoId(id) {
    const conhecido = cardGameMap.get(id);
    if (conhecido) return [conhecido];
    const porPrefixo = window.TCGGuardada?.jogoPorPrefixo?.(id);
    if (porPrefixo) return [porPrefixo];
    const dono = shared.GAME_SLUGS.find((g) => (ownedByGame[g] && ownedByGame[g].has(id)) || (wishlistByGame[g] && wishlistByGame[g].hasCard(id)));
    if (dono) return [dono];
    return ["pokemon", "lorcana"];
  }
  // Controle dos pais (src/escondidos.js): a carta de jogo escondido continua no
  // bolso, e quem aparece no lugar dela é um cadeado.
  const bolsoEscondido = (slot) => !!(window.TCGEscondidos && slot && slot.cardId)
    && (slot.game ? [slot.game] : jogosDoId(slot.cardId)).every((g) => window.TCGEscondidos.fora(g));
  const precoPedido = new Set(); // ids já pedidos nesta visita (render repinta sem repedir)
  let precoPromise = null;
  function carregaPrecosDoBinder(binder) {
    const ids = [...new Set((binder.slots || []).map((slot) => slot && slot.cardId).filter((id) => id && !precoPedido.has(id)))];
    if (!ids.length) return;
    ids.forEach((id) => precoPedido.add(id));
    const porJogo = {};
    const conhecidos = new Map();
    for (const slot of binder.slots || []) {
      if (shared.GAME_SLUGS.includes(slot?.game)) conhecidos.set(slot.cardId, slot.game);
    }
    for (const id of ids) {
      const jogos = conhecidos.has(id) ? [conhecidos.get(id)] : jogosDoId(id);
      for (const g of jogos) {
        (porJogo[g] = porJogo[g] || []).push(id);
        if (jogos.length > 1) shared.marcaBuscaSemJogo(porJogo, g, id);
      }
    }
    // Cópia guardada (2026-11-28, src/colecao-guardada.js). Os bolsos já
    // desenham do aparelho (o bolso guarda nome e imagem); o que esperava a
    // rede eram os PREÇOS, e o Valor total / Já gasto / Falta abriam só com o
    // preço digitado à mão e pulavam quando a borda respondia. Na primeira
    // carga de um fichário SEU nesta visita (o fichário inteiro) os preços da
    // última resposta entram na hora. Uma cópia só, a do último fichário
    // aberto: abrir outro não acha as cartas dele na cópia e segue pela rede.
    // As cargas seguintes (carta nova no bolso) pedem só os ids novos e não
    // mexem na cópia, que tem de ser a do fichário inteiro.
    const inteiro = !shareId && ids.length === new Set((binder.slots || []).map((slot) => slot && slot.cardId).filter(Boolean)).size;
    const anterior = precoPromise || Promise.resolve();
    precoPromise = anterior.then(() => {
      const antes = window.TCG_PRICING || {};
      const recebe = (r, repetido) => {
        // A borda TROCA a tabela pela da resposta; mescla de volta o que já havia.
        window.TCG_PRICING = Object.assign({}, antes, window.TCG_PRICING || {});
        if (repetido) return; // a rede confirmou os preços que a cópia já pôs na tela
        guardaCartas(r.cards); // as cartas do binder ficam: Info e imprimir não pedem de novo
        if (!elements.detail.hidden && !shareId) render();
      };
      return inteiro
        ? window.TCGGuardada.carrega(porJogo, "fichario", recebe)
        : shared.loadOwnedFast(porJogo).then((r) => recebe(r, false));
    }).catch(() => {
      ids.forEach((id) => precoPedido.delete(id)); // falhou: a próxima visita tenta de novo
    });
  }

  // Fontes do usuário ("Coleção" e "Desejo"): conjuntos de cardId lidos do
  // localStorage a cada abertura do editor, usados para filtrar o catálogo.
  let collectionIds = new Set();
  let wishlistIds = new Set();
  function refreshUserSources() {
    try {
      const coll = ownedStore.toObject();
      collectionIds = new Set(Object.keys(coll).filter((id) => {
        const variants = coll[id] || {};
        return Object.keys(variants).some((v) => Object.values(variants[v] || {}).some((q) => q > 0));
      }));
    } catch (error) { collectionIds = new Set(); }
    try {
      const wish = wishlistStore.toObject();
      wishlistIds = new Set(Object.keys(wish).filter((id) => Array.isArray(wish[id]) && wish[id].length));
    } catch (error) { wishlistIds = new Set(); }
  }
  // Lista-base de cartas para a aba de busca atual.
  function baseListForTab() {
    const byGame = (card) => (editorGameFilter === "all" || card.game === editorGameFilter)
      && !window.TCGEscondidos?.fora(card.game); // controle dos pais
    const deIds = (ids) => [...ids].map((id) => cardsById.get(id)).filter((card) => card && byGame(card));
    if (editing && editing.tab === "collection") return deIds(collectionIds);
    if (editing && editing.tab === "wishlist") return deIds(wishlistIds);
    if (!comBorda()) return [...cardsById.values()].filter(byGame); // dev: a amostra inteira
    const term = editing ? editing.query || "" : "";
    return buscaCatalogo && buscaCatalogo.cards && buscaCatalogo.chave === chaveDoCatalogo(term) ? buscaCatalogo.cards.filter(byGame) : [];
  }

  // ---------------------------------------------------------------------------
  // Render da lista de binders
  // ---------------------------------------------------------------------------
  const elements = {
    gallery: document.getElementById("binderGallery"),
    galleryGrid: document.getElementById("binderList"),
    detail: document.getElementById("binderDetail"),
    list: document.getElementById("binderDetailBody"), // container do binder aberto
    empty: document.getElementById("binderEmpty"),
    nameInput: document.getElementById("binderName"),
    typeSelect: document.getElementById("binderType"),
    templateSelect: document.getElementById("binderTemplate"),
    gridSelect: document.getElementById("binderGrid"),
    sortSelect: document.getElementById("binderSort"),
    createButton: document.getElementById("binderCreate"),
    createPanel: document.getElementById("binderCreatePanel"),
    createCancel: document.getElementById("binderCreateCancel"),
    viewToggle: document.querySelector(".binder-view-toggle")
  };

  // Visualização (grid/lista) e ordenação da galeria — preferência guardada.
  let galleryView = localStorage.getItem("tcg-collector-binder-view") === "list" ? "list" : "grid";
  let gallerySort = localStorage.getItem("tcg-collector-binder-sort") || "newest";

  // "3×3" etc. do binder (formato desconhecido cai no padrão, como no normalizeSlots).
  function gridLabel(binder) {
    return t(`binders.grid.${GRIDS[binder.grid] ? binder.grid : DEFAULT_GRID}`);
  }

  function gridOptionsHtml(selected) {
    return GRID_ORDER.map((key) =>
      `<option value="${key}"${key === selected ? " selected" : ""}>${escapeHtml(t(`binders.grid.${key}`))}</option>`
    ).join("");
  }

  // Dispatcher: com ?id válido mostra o binder aberto; senão, a galeria.
  function render() {
    const binder = openId ? getBinder(openId) : null;
    if (binder) renderDetail(binder);
    else renderGallery();
  }

  // --- Galeria de binders (criar + lista/grid) ---
  function sortedBinders() {
    const arr = list().slice();
    if (gallerySort === "name") arr.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    else if (gallerySort === "cards") arr.sort((a, b) => binderStats(b).cards - binderStats(a).cards);
    else arr.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)); // newest
    return arr;
  }

  // Capa do cartão da galeria = o binder ABERTO em miniatura: as duas primeiras
  // páginas lado a lado (no formato dele: 2×2 … 5×5), sobre a cor do binder.
  // Até 2026-09-26 era a primeira carta recortada em 16:10 — todo binder
  // começado por um Charizard tinha a mesma capa, e nada dizia que aquilo era
  // um fichário. De 2026-09-26 a 2026-12-09, uma página só, perdida no meio
  // de uma capa 4:3; o par aberto enche a capa 16:10 do cartão de Meus Decks.
  // Binder de uma página mostra só ela (a da direita vazia parecia defeito).
  function miniSpreadHtml(binder) {
    const pages = Math.min(2, pageCount(binder));
    let html = "";
    for (let p = 0; p < pages; p++) html += miniPageHtml(binder, p);
    return `<span class="binder-mini-spread" aria-hidden="true">${html}</span>`;
  }
  function miniPageHtml(binder, page) {
    const g = GRIDS[binder.grid] || GRIDS[DEFAULT_GRID];
    const per = g.cols * g.rows;
    const inicio = (page || 0) * per;
    const cells = (binder.slots || []).slice(inicio, inicio + per).map((slot) => {
      if (!slot) return `<span class="binder-mini-cell"></span>`;
      if (bolsoEscondido(slot)) return `<span class="binder-mini-cell is-free"></span>`;
      if (slot.template) return `<span class="binder-mini-cell is-tpl"><img src="${escapeAttribute(slot.image || "")}" alt="" loading="lazy"></span>`;
      if (slot.photoId) return `<span class="binder-mini-cell is-filled"><img data-photo-id="${escapeAttribute(slot.photoId)}" alt=""></span>`;
      if (slot.image) return `<span class="binder-mini-cell is-filled">${localizedImg(slot.image, { alt: "", fallback: slot.fallback || "", loading: "lazy", thumb: true })}</span>`;
      return `<span class="binder-mini-cell is-free"></span>`;
    }).join("");
    return `<span class="binder-mini-page" style="--cols:${g.cols};--rows:${g.rows}">${cells}</span>`;
  }

  // Cartão do binder (2026-12-09), no molde do cartão de Meus Decks (a
  // "Vitrine" dos decks): capa, etiqueta, nome, "Editado em", números e a
  // barra do quanto você tem — o cartão inteiro é o link. Duplicar e Excluir
  // viraram botões de texto no pé: antes eram ícones por cima da capa, e a
  // lixeira ficava a um toque errado de quem só queria abrir o binder.
  function galleryCardHtml(binder) {
    const stats = binderStats(binder);
    const colorStyle = binder.color ? ` style="--binder-color:${escapeAttribute(binder.color)}"` : "";
    const venda = isSaleBinder(binder);
    // Só o binder de VENDA leva etiqueta: "Coleção" em todo cartão era ruído.
    const tags = venda ? `<span class="binder-card-tags"><span class="binder-card-type">${escapeHtml(t("binders.type.sale"))}</span></span>` : "";
    const quando = binder.updatedAt ? new Date(binder.updatedAt).toLocaleDateString(shared.getLocale()) : "";
    const completo = stats.cards > 0 && stats.owned === stats.cards;
    // A barra é do binder de coleção (o quanto falta juntar); no de venda as
    // cartas já são suas e a barra diria sempre a mesma coisa.
    const prog = stats.cards && !venda
      ? `<span class="binder-card-prog${completo ? " is-ok" : ""}"><span class="binder-card-prog-bar"><i style="width:${stats.pct}%"></i></span><span class="binder-card-prog-txt">${escapeHtml(completo ? t("binders.complete") : t("binders.ownedOf", { o: stats.owned, t: stats.cards }))}</span></span>`
      : "";
    return `
      <article class="binder-card${binder.color ? " has-color" : ""}"${colorStyle}>
        <a class="binder-card-open" href="binders?id=${encodeURIComponent(binder.id)}">
          <span class="binder-card-cover">${miniSpreadHtml(binder)}</span>
          <span class="binder-card-body">
            ${tags}
            <span class="binder-card-name">${escapeHtml(binder.name)}</span>
            ${quando ? `<span class="binder-card-by">${escapeHtml(t("binders.updated", { d: quando }))}</span>` : ""}
            <span class="binder-card-stats"><span>${escapeHtml(tn("binders.cards", stats.cards))}</span><span>${escapeHtml(gridLabel(binder))} · ${escapeHtml(tn("binders.pages", stats.pages))}</span></span>
            ${prog}
          </span>
        </a>
        <div class="binder-card-acts">
          <button type="button" class="binder-card-act" data-duplicate-id="${escapeAttribute(binder.id)}">${escapeHtml(t("binders.duplicate"))}</button>
          <button type="button" class="binder-card-act danger" data-delete-id="${escapeAttribute(binder.id)}">${escapeHtml(t("binders.delete"))}</button>
        </div>
      </article>`;
  }

  // "Criar novo binder" = o 1º cartão da grade (como o "Criar novo deck"):
  // abre o formulário logo acima dela. Sem binder nenhum ele é a grade inteira
  // e leva o convite dentro (um tracejado só, em vez do aviso numa caixa e o
  // cartão noutra, um embaixo do outro).
  const IC_MAIS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  function novoCardHtml(vazio) {
    const convite = vazio ? `<small class="binder-novo-sub">${escapeHtml(t("binders.empty"))}</small>` : "";
    return `<button type="button" class="binder-novo" data-binder-new aria-controls="binderCreatePanel" aria-expanded="${elements.createPanel && !elements.createPanel.hidden}">${IC_MAIS}<span>${escapeHtml(t("binders.newCard"))}</span>${convite}</button>`;
  }

  function renderGallery() {
    elements.detail.hidden = true;
    elements.gallery.hidden = false;
    const binders = sortedBinders();
    elements.empty.hidden = true; // o convite mora no cartão de criar
    // O formulário nasce FECHADO mesmo sem binder nenhum (até 2026-12-09 ele
    // já abria): quem chega vê o convite e o cartão de criar, e os quatro
    // campos só aparecem quando a pessoa pede.
    elements.galleryGrid.className = `binder-gallery ${galleryView === "list" ? "is-list" : "is-grid"}${binders.length ? "" : " is-empty"}`;
    elements.galleryGrid.innerHTML = novoCardHtml(!binders.length) + binders.map(galleryCardHtml).join("");
    elements.galleryGrid.querySelectorAll("img[data-photo-id]").forEach((img) => {
      photoURL(img.dataset.photoId).then((url) => { if (url) img.src = url; });
    });
    if (elements.viewToggle) {
      elements.viewToggle.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === galleryView)));
    }
  }

  // --- Detalhe de um binder aberto ---
  // Refeito em 2026-09-26 no molde da pasta aberta (a direção atual do site):
  // cabeçalho com o NOME como título (editável ali mesmo, faixa na cor do
  // binder, "← Binders" embaixo, Compartilhar/Salvar na ponta direita), o
  // trilho de cápsulas da Coleção (herói com valor e ações · Visão geral com o
  // anel · Valores) e o FICHÁRIO ABERTO grande embaixo. As abas Resumo/Editar/
  // Imprimir saíram: o resumo é o trilho, e Configurar/Imprimir são painéis que
  // os botões do herói abrem e fecham (como o "Adicionar cartas" da pasta).
  const headActions = document.getElementById("binderHeadActions");

  // Celular e tablet (2026-09-26): o binder aberto é o MODO FICHÁRIO do resto
  // do site (src/binder-view.js — o mesmo da Coleção, do set e das Pastas):
  // uma página por tela numa trilha que rola de lado, a barra « ‹ Página › »
  // e as bolinhas, no formato do próprio binder. As duas folhas empilhadas de
  // antes davam duas páginas de rolagem por par, e os selos Tenho/Info/♥/‹ ›
  // cobriam cada carta de ~95px. Aqui o bolso mostra só a carta; tocar nela
  // abre a folha de ações (openSlotSheet). No desktop segue o par aberto.
  const FICHARIO_MQ = window.matchMedia("(max-width: 900px)");
  const fichario = window.TCGBinderView
    ? window.TCGBinderView.createBinderView({
      root: elements.list,
      grid: null,
      // A página que a pessoa passou com o dedo vira a "atual" do binder: é a
      // que o "Remover página" remove e a que o desktop abre se a janela crescer.
      onPage: (idx) => { const b = openId ? getBinder(openId) : null; if (b) setCurrentPage(b, idx); }
    })
    : null;
  const usaFichario = () => !!fichario && FICHARIO_MQ.matches;

  // Monta o fichário no [data-binder-fichario] recém-desenhado. Todo bolso vira
  // item (os vazios também: são o "+ Adicionar" do binder), e o binder-view
  // só preenche as páginas vizinhas da atual — um binder de 200 páginas não
  // paga o DOM inteiro.
  function mountFichario(binder, cellHtml, start) {
    const el = elements.list.querySelector("[data-binder-fichario]");
    if (!el || !fichario) return;
    const g = GRIDS[binder.grid] || GRIDS[DEFAULT_GRID];
    const total = pageCount(binder) * g.cols * g.rows;
    const items = Array.from({ length: total }, (_, i) => ({ slot: (binder.slots || [])[i] || null, i }));
    fichario.render(items, ({ slot, i }) => {
      const w = document.createElement("div");
      w.innerHTML = cellHtml(slot, i);
      const node = w.firstElementChild;
      node.querySelectorAll("img[data-photo-id]").forEach((img) => {
        photoURL(img.dataset.photoId).then((url) => { if (url) img.src = url; });
      });
      return node;
    }, { grid: el, layout: { cols: g.cols, rows: g.rows }, start });
  }

  function renderDetail(binder) {
    isSale = isSaleBinder(binder);
    elements.gallery.hidden = true;
    elements.detail.hidden = false;
    elements.list.innerHTML = binderHtml(binder);
    // Compartilhar/Salvar: os MESMOS nós do HTML (listeners ligados no load),
    // movidos pro lugar reservado no cabeçalho recém-desenhado.
    const vaga = elements.list.querySelector("[data-binder-head-actions]");
    if (vaga && headActions) vaga.replaceWith(headActions);
    if (usaFichario()) mountFichario(binder, slotHtml, currentPage(binder));
    carregaPrecosDoBinder(binder);
    elements.list.querySelectorAll("img[data-photo-id]").forEach((img) => {
      photoURL(img.dataset.photoId).then((url) => { if (url) img.src = url; });
    });
  }

  // Uma folha do fichário (página): a grade de bolsos + o número no pé, como
  // num livro. `.binder-leaf` e não `.binder-page`: esse nome é do fichário
  // das grades (src/binder-view.js) e as regras dele — página de 3 colunas
  // com scroll-snap — pegavam aqui também, espremendo cada página na coluna do
  // meio (as cartas saíam com ~60px; era o "pequeno" do pedido de 2026-09-26).
  function leafHtml(binder, p, cellHtml) {
    const g = GRIDS[binder.grid] || GRIDS[DEFAULT_GRID];
    const per = slotCount(binder.grid);
    const s = p * per;
    const cells = (binder.slots || []).slice(s, s + per).map((slot, i) => cellHtml(slot, s + i)).join("");
    return `<div class="binder-leaf" aria-label="${escapeAttribute(t("binders.page.indicator", { n: p + 1, total: pageCount(binder) }))}">
      <div class="binder-grid" style="--cols:${g.cols}">${cells}</div>
      <div class="binder-leaf-num">${escapeHtml(t("binder.page", { n: p + 1 }))}</div>
    </div>`;
  }
  // O par aberto: folha da esquerda (índice par) · lombada com argolas ·
  // folha da direita. Sem a da direita (nº ímpar de páginas, no fim), o verso
  // fica em branco com o "+ Nova página" — é onde a próxima página nasceria.
  function spreadHtml(binder, start, cellHtml, { editable } = {}) {
    const g = GRIDS[binder.grid] || GRIDS[DEFAULT_GRID];
    const pages = pageCount(binder);
    const right = start + 1 < pages
      ? leafHtml(binder, start + 1, cellHtml)
      : `<div class="binder-leaf is-blank">${editable
        ? `<button type="button" class="binder-leaf-add" data-page-add>${IC.plus}<span>${escapeHtml(t("binders.page.add"))}</span></button>`
        : ""}</div>`;
    // safeColor (só #hex): no link compartilhado o binder é o jsonb de OUTRA
    // pessoa, e o escapeAttribute sozinho deixava passar declaração de CSS
    // ("x;position:fixed;inset:0;background:url(…)"). A cor de quem monta o
    // binder vem de <input type="color">, sempre #rrggbb.
    const cor = shared.safeColor(binder.color);
    const colorStyle = cor ? `--binder-color:${cor};` : "";
    return `<div class="binder-spread${start + 1 < pages ? "" : " is-single"}" style="${colorStyle}--cols:${g.cols};--rows:${g.rows}">
      ${leafHtml(binder, start, cellHtml)}
      <div class="binder-spine" aria-hidden="true"><span></span><span></span><span></span></div>
      ${right}
    </div>`;
  }

  function binderHtml(binder) {
    const pages = pageCount(binder);
    const page = currentPage(binder);
    const spreadStart = page - (page % 2);
    const spreads = Math.ceil(pages / 2);
    const spreadIdx = spreadStart / 2;
    // "filled" = cartas reais; placeholders de template não contam.
    const filled = (binder.slots || []).filter((s) => s && !s.template);
    const saleTotal = isSale ? filled.reduce((sum, slot) => sum + (Number(slot.price) || 0), 0) : 0;
    const stats = binderStats(binder);
    const tab = currentTab(binder);
    const cor = binder.color || "";
    const lc = cor ? ` style="--lc:${escapeAttribute(cor)}"` : "";
    const money = (v) => (v > 0 ? shared.formatMoney(shared.getCurrency(), v) : "—");
    const esc = escapeHtml, escA = escapeAttribute;

    // Cabeçalho: nome (campo que salva no blur), "← Binders" e, no binder de
    // venda, o contato. A vaga da direita recebe Compartilhar/Salvar.
    const head = `
      <div class="page-head dash-head lst-head binder-headbar"${lc}>
        <div class="lst-head-text">
          <h1><input class="lst-title binder-name-input" type="text" maxlength="60" value="${escA(binder.name)}"
            data-binder-rename aria-label="${escA(t("binders.rename"))}"></h1>
          ${isSale ? `<input class="binder-subtitle-input" type="text" value="${escA(binder.subtitle || "")}"
            data-binder-subtitle placeholder="${escA(t("binders.contactPlaceholder"))}" aria-label="${escA(t("binders.contactPlaceholder"))}">` : ""}
          <a href="binders" class="serie-back">${esc(t("binders.backToList"))}</a>
        </div>
        <div data-binder-head-actions></div>
      </div>`;

    // Cartão principal: identidade (cor + tipo + formato + páginas + descrição),
    // valor e ações. Configurar/Imprimir abrem o painel logo abaixo do trilho.
    const toggle = (k, icon, key) =>
      `<button type="button" class="secondary icon-btn" data-binder-tab-btn="${k}" aria-expanded="${tab === k}" aria-controls="binderPanel" title="${escA(t(key))}">${icon}<span>${esc(t(key))}</span></button>`;
    const hero = `
      <article class="insight-card insight-hero binder-hero">
        <div class="dash-profile binder-identity">
          <div class="dash-profile-who">
            <span class="dash-avatar binder-avatar" aria-hidden="true"><span class="dash-avatar-in">${IC.binder}</span></span>
            <div class="dash-profile-id">
              <span class="binder-hero-meta">
                <span class="binder-card-type">${esc(t(isSale ? "binders.type.sale" : "binders.type.collection"))}</span>
                <span>${esc(gridLabel(binder))}</span>
                <span aria-hidden="true">·</span>
                <span>${esc(tn("binders.pages", pages))}</span>
              </span>
              ${binder.description ? `<span class="binder-hero-desc">${esc(binder.description)}</span>` : ""}
            </div>
          </div>
        </div>
        <div class="dash-stat-money"><span class="dash-stat-ic" aria-hidden="true">${IC.money}</span><span class="dash-stat-txt"><span class="dash-stat-val">${esc(isSale ? (saleTotal > 0 ? `R$ ${fmtPrice(saleTotal)}` : "—") : money(stats.valueTotal))}</span><span class="dash-stat-label">${esc(isSale ? t("binders.saleTotal") : t("dash.value"))}</span></span></div>
        <div class="collection-toolbar-actions binder-actions" role="group" aria-label="${escA(binder.name)}">
          <button type="button" class="secondary binder-export-img" data-binder-export>${IC.export}<span>${esc(t("binders.exportImage"))}</span></button>
          ${toggle("print", IC.print, "binders.tab.print")}
          ${toggle("edit", IC.settings, "binders.configure")}
          <button type="button" class="secondary icon-btn binder-del-btn" data-binder-delete title="${escA(t("binders.delete"))}">${IC.trash}<span>${esc(t("binders.delete"))}</span></button>
        </div>
      </article>`;

    // Visão geral: as contagens + o anel de progresso (o mesmo do set). No
    // binder de venda "tenho/faltando" não quer dizer nada: fica páginas e
    // cartas, sem anel.
    const ring = `<svg class="insight-ring${stats.cards > 0 && stats.owned >= stats.cards ? " complete" : ""}" viewBox="0 0 120 120" role="img" aria-label="${stats.pct}%">
        <circle class="insight-ring-track" cx="60" cy="60" r="50"/>
        <circle class="insight-ring-fill" cx="60" cy="60" r="50" pathLength="100" stroke-dasharray="${stats.pct} 100"/>
        <text x="60" y="60" text-anchor="middle" dominant-baseline="central">${stats.pct}%</text>
      </svg>`;
    const linha = (dt, dd) => `<div><dt>${esc(dt)}</dt><dd>${esc(String(dd))}</dd></div>`;
    const overview = isSale
      ? `<article class="insight-card insight-summary binder-overview is-sale">
          <h2>${esc(t("insights.overview"))}</h2>
          <dl>${linha(t("binders.stat.cards"), stats.cards)}${linha(t("binders.stat.pages"), pages)}${linha(t("binders.grid"), gridLabel(binder))}</dl>
        </article>`
      : `<article class="insight-card insight-summary binder-overview">
          <h2>${esc(t("insights.overview"))}</h2>
          <dl>${linha(t("binders.stat.cards"), stats.cards)}${linha(t("binders.stat.owned"), stats.owned)}${linha(t("binders.stat.missing"), stats.missing)}</dl>
          ${ring}
        </article>`;
    // Valores (só no de coleção): total, o que já é seu e o que falta comprar.
    const values = isSale ? "" : `
      <article class="insight-card insight-summary binder-values">
        <h2>${esc(t("binders.values"))}</h2>
        <dl>${linha(t("value.total"), money(stats.valueTotal))}${linha(t("value.owned"), money(stats.valueOwned))}${linha(t("value.toBuy"), money(stats.valueToBuy))}</dl>
      </article>`;
    const rail = `
      <section class="collection-dashboard collection-dashboard-hero set-insights binder-insights"${lc} aria-label="${escA(t("binders.tab.summary"))}">
        <div class="set-insights-rail">${hero}${overview}${values}</div>
      </section>`;

    // Painel aberto (Configurar ou Imprimir), entre o trilho e o fichário.
    const panelInner = tab === "edit" ? binderEditPanelHtml(binder) : tab === "print" ? binderPrintPanelHtml(binder) : "";
    const panel = panelInner ? `
      <section class="binder-panel" id="binderPanel" data-binder-tab="${tab}">
        <header class="binder-panel-head">
          <h2>${esc(t(tab === "edit" ? "binders.configure" : "binders.print.title"))}</h2>
          <button type="button" class="secondary icon-btn" data-binder-tab-btn="${tab}" aria-expanded="true" title="${escA(t("binders.panelClose"))}">${IC.close}<span>${esc(t("binders.panelClose"))}</span></button>
        </header>
        ${panelInner}
      </section>` : "";

    // Página nova / remover (na barra do par aberto, ou embaixo do fichário).
    const tools = `
          <div class="binder-book-tools">
            <button type="button" class="secondary binder-page-add" data-page-add>${IC.plus}<span>${esc(t("binders.page.add"))}</span></button>
            ${pages > 1 ? `<button type="button" class="secondary binder-page-remove" data-page-remove title="${escA(t("binders.page.removeHint", { n: page + 1 }))}">${IC.minus}<span>${esc(t("binders.page.remove"))}</span></button>` : ""}
          </div>`;
    // Barra do fichário: onde estou (e pular pra outro par) à esquerda; página
    // nova / remover à direita. As setas grandes ficam nas laterais do par.
    // Rótulo de um par ("Páginas 3–4"; o último, se sozinho, "Página 5").
    const rotuloPar = (i) => {
      const a = i * 2 + 1, b = Math.min(pages, i * 2 + 2);
      return a === b ? t("binder.page", { n: a }) : t("binders.page.pair", { a, b });
    };
    const opcoes = Array.from({ length: spreads }, (_, i) =>
      `<option value="${i * 2}"${i === spreadIdx ? " selected" : ""}>${esc(rotuloPar(i))}</option>`).join("");
    const bar = `
      <div class="binder-book-bar">
        <label class="binder-page-pick">${IC.book}<span class="sr-only">${esc(t("binder.pickPage"))}</span><select data-page-select>${opcoes}</select><span class="binder-page-total">/ ${pages}</span></label>
        ${tools}
      </div>`;
    const dots = spreads > 1 && spreads <= 24
      ? `<div class="binder-dots">${Array.from({ length: spreads }, (_, i) =>
        `<button type="button" class="binder-dot" data-page-go="${i * 2}" aria-label="${escA(rotuloPar(i))}" aria-current="${i === spreadIdx ? "page" : "false"}"></button>`).join("")}</div>`
      : `<div class="binder-dots"></div>`;
    // Celular/tablet: o modo fichário (o binder-view monta a navegação, a
    // trilha e as bolinhas dentro do [data-binder-fichario]); página nova e
    // remover ficam embaixo, fora do caminho do polegar que passa página.
    if (usaFichario()) {
      return `
      <article class="binder${cor ? " has-color" : ""}" data-binder-id="${escA(binder.id)}"${cor ? ` style="--binder-color:${escA(cor)}"` : ""}>
        ${head}
        ${rail}
        ${panel}
        <section class="binder-book is-fichario" aria-label="${escA(t("binders.book"))}">
          <div class="card-grid is-binder binder-fichario" data-binder-fichario></div>
          ${tools}
        </section>
      </article>`;
    }
    const stage = `
      <section class="binder-book" aria-label="${escA(t("binders.book"))}">
        ${bar}
        <div class="binder-stage">
          <button type="button" class="binder-btn binder-flip is-prev" data-page-prev aria-label="${escA(t("binders.page.prev"))}" title="${escA(t("binders.page.prev"))}"${spreadStart <= 0 ? " disabled" : ""}>${IC.prev}</button>
          ${spreadHtml(binder, spreadStart, slotHtml, { editable: true })}
          <button type="button" class="binder-btn binder-flip is-next" data-page-next aria-label="${escA(t("binders.page.next"))}" title="${escA(t("binders.page.next"))}"${spreadStart + 2 >= pages ? " disabled" : ""}>${IC.next}</button>
          ${dots}
        </div>
      </section>`;

    return `
      <article class="binder${cor ? " has-color" : ""}" data-binder-id="${escA(binder.id)}"${cor ? ` style="--binder-color:${escA(cor)}"` : ""}>
        ${head}
        ${rail}
        ${panel}
        ${stage}
      </article>`;
  }

  // Painel "Configurar": formato, detalhes e marcar tudo. (Excluir mora no
  // cartão principal, com os outros botões do binder.)
  function binderEditPanelHtml(binder) {
    return `
      <div class="binder-settings">
        <div class="binder-settings-section">
          <h4>${escapeHtml(t("binders.settings.details"))}</h4>
          <label class="binder-field">${escapeHtml(t("binders.grid"))}
            <select data-binder-grid>${gridOptionsHtml(binder.grid)}</select>
          </label>
          <label class="binder-field">${escapeHtml(t("binders.settings.description"))}
            <input type="text" data-set-description value="${escapeAttribute(binder.description || "")}" placeholder="${escapeAttribute(t("binders.settings.descriptionPlaceholder"))}">
          </label>
          <div class="binder-field-row">
            <label class="binder-field binder-field-narrow">${escapeHtml(t("binders.settings.pages"))}
              <input type="number" min="1" max="200" data-set-pages value="${pageCount(binder)}">
            </label>
            <label class="binder-field binder-field-narrow">${escapeHtml(t("binders.settings.color"))}
              <input type="color" data-set-color value="${escapeAttribute(binder.color || "#39c79b")}">
            </label>
            <button type="button" class="secondary" data-settings-save>${escapeHtml(t("binders.settings.save"))}</button>
          </div>
        </div>
        <div class="binder-settings-section">
          <h4>${escapeHtml(t("binders.settings.whole"))}</h4>
          <div class="binder-field-row">
            <button type="button" class="secondary" data-mark-all="owned">${escapeHtml(t("binders.settings.markOwned"))}</button>
            <button type="button" class="secondary" data-mark-all="missing">${escapeHtml(t("binders.settings.markMissing"))}</button>
          </div>
        </div>
      </div>`;
  }

  // Painel "Imprimir": layout + opções + botão imprimir (o título é o do
  // cabeçalho do painel).
  function binderPrintPanelHtml(binder) {
    const printOpts = [
      ["realSize", "binders.print.optRealSize"], ["images", "binders.print.optImages"],
      ["price", "binders.print.optPrice"], ["set", "binders.print.optSet"],
      ["variant", "binders.print.optVariant"], ["owned", "binders.print.optOwned"]
    ].map(([key, k]) =>
      `<label class="binder-print-opt"><input type="checkbox" data-print-opt="${key}" checked> ${escapeHtml(t(k))}</label>`
    ).join("");
    return `
      <div class="binder-settings binder-print-settings">
        <div class="binder-settings-section binder-print">
          <div class="binder-print-row">
            <span class="binder-print-label">${escapeHtml(t("binders.print.formatLabel"))}</span>
            <div class="binder-print-layouts">
              <label class="binder-print-opt"><input type="radio" name="print-layout-${escapeAttribute(binder.id)}" data-print-layout value="grid" checked> ${escapeHtml(t("binders.print.grid"))}</label>
              <label class="binder-print-opt"><input type="radio" name="print-layout-${escapeAttribute(binder.id)}" data-print-layout value="pictures"> ${escapeHtml(t("binders.print.pictures"))}</label>
              <label class="binder-print-opt"><input type="radio" name="print-layout-${escapeAttribute(binder.id)}" data-print-layout value="checklist"> ${escapeHtml(t("binders.print.checklist"))}</label>
            </div>
          </div>
          <div class="binder-print-row">
            <span class="binder-print-label">${escapeHtml(t("binders.print.includeLabel"))}</span>
            <div class="binder-print-opts">${printOpts}</div>
          </div>
          <button type="button" class="primary binder-print-go" data-binder-print>${escapeHtml(t("binders.print.go"))}</button>
        </div>
      </div>`;
  }

  function slotHtml(slot, index) {
    if (bolsoEscondido(slot)) return window.TCGEscondidos.bolso();
    if (!slot) {
      return `<button type="button" class="binder-slot binder-slot-empty" data-slot-index="${index}">
        <span class="binder-slot-plus" aria-hidden="true">${IC.plus}</span>
        <span>${escapeHtml(t("binders.slotEmpty"))}</span>
      </button>`;
    }
    // Placeholder de template: mostra o Pokémon (sprite + nome). Clicar abre o
    // editor já no catálogo, filtrado por esse nome, para escolher a carta.
    if (slot.template) {
      const num = slot.dexId ? String(slot.dexId).padStart(3, "0") : "";
      return `<button type="button" class="binder-slot binder-slot-template" data-slot-index="${index}" title="${escapeAttribute(slot.name)}">
        ${num ? `<span class="binder-slot-tplnum">Nº ${escapeHtml(num)}</span>` : ""}
        <img class="binder-slot-sprite" src="${escapeAttribute(slot.image)}" alt="" loading="lazy">
        <span class="binder-slot-tplname">${escapeHtml(slot.name)}</span>
      </button>`;
    }
    const title = slot.cardId ? cardLabelFromSlot(slot) : (slot.label || "");
    let media;
    if (slot.photoId) {
      media = `<img class="binder-slot-img" data-photo-id="${escapeAttribute(slot.photoId)}" alt="${escapeAttribute(title)}">`;
    } else if (slot.image) {
      media = localizedImg(slot.image, { className: "binder-slot-img", alt: title, fallback: slot.fallback || "", loading: "lazy", thumb: true, sizes: shared.SIZES_BINDER_SLOT });
    } else {
      media = `<span class="binder-slot-free">${escapeHtml(title || "—")}</span>`;
    }
    const priceTag = isSale && Number(slot.price)
      ? `<span class="binder-slot-price">R$ ${escapeHtml(fmtPrice(slot.price))}${slot.condition ? ` · ${escapeHtml(slot.condition)}` : ""}</span>`
      : "";

    // Posse (só binder de coleção, só cartas do catálogo): colorida se você tem,
    // preto e branco se não tem. No hover, botão para marcar tenho/não tenho.
    const ownable = !isSale && !!slot.cardId;
    const owned = ownable ? ownedStore.has(slot.cardId) : true;
    const ownBtn = ownable
      ? `<span class="binder-slot-own${owned ? " owned" : ""}" role="button" tabindex="0" data-slot-own="${index}" aria-pressed="${owned}" aria-label="${escapeAttribute(owned ? t("binders.slot.markMissing") : t("binders.slot.markOwned"))}">${owned ? IC.check : IC.plus}<span class="binder-own-txt">${escapeHtml(t(owned ? "binders.slot.ownedShort" : "binders.slot.markOwned"))}</span></span>`
      : "";

    // Coração na carta que você não tem: adiciona/remove da lista de desejo
    // direto do binder (igual aos tiles normais).
    const variant = slot.variant || "Normal";
    const wanted = ownable ? wishlistStore.has(slot.cardId, variant) : false;
    const wantBtn = (ownable && !owned)
      ? `<span class="binder-slot-want${wanted ? " wanted" : ""}" role="button" tabindex="0" data-slot-want="${index}" aria-pressed="${wanted}" aria-label="${escapeAttribute(wanted ? t("tile.unwantAria", { variant }) : t("tile.wantAria", { variant }))}" title="${escapeAttribute(wanted ? t("tile.wanted") : t("tile.want"))}">${heartSvg(wanted)}</span>`
      : "";

    // Bandeira do idioma da carta (canto) e botão "info" (abre o preview da
    // carta, igual ao Explorar) — só para slots com carta do catálogo.
    const flagHtml = slot.cardId
      ? `<span class="binder-slot-flag">${shared.cardFlag(shared.cardLanguageFromId(slot.cardId))}</span>`
      : "";
    const infoBtn = slot.cardId
      ? `<span class="binder-slot-info" role="button" tabindex="0" data-slot-info="${index}" aria-label="${escapeAttribute(t("binders.slot.info"))}">${escapeHtml(t("binders.slot.info"))}</span>`
      : "";

    // Setas ‹ › de reordenação — alternativa de TOQUE ao arrastar (HTML5 drag
    // não dispara em touch; ver o comentário do dragstart). Só aparecem em
    // @media (hover: none), via CSS. Reusa as chaves de i18n das setas da
    // Coleção (folders.moveBack/moveFwd), que já existem nos 3 idiomas.
    const moveBtns = `<span class="binder-slot-move">
        <span role="button" tabindex="0" data-slot-move="-1" aria-label="${escapeAttribute(t("folders.moveBack"))}">${IC.chevL}</span>
        <span role="button" tabindex="0" data-slot-move="1" aria-label="${escapeAttribute(t("folders.moveFwd"))}">${IC.chevR}</span>
      </span>`;
    return `<button type="button" class="binder-slot binder-slot-filled${ownable && !owned ? " not-owned" : ""}" data-slot-index="${index}" draggable="true" title="${escapeAttribute(title)}">
      <span class="binder-slot-media">${media}</span>
      ${flagHtml}
      <span class="binder-slot-actions">${ownBtn}${infoBtn}</span>
      ${wantBtn}
      ${moveBtns}
      ${priceTag}
    </button>`;
  }

  function heartSvg(filled) {
    return `<svg viewBox="0 0 24 24" width="15" height="15" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 1 0-7.8 7.8l1 1L12 21l7.8-7.8 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg>`;
  }

  function cardLabelFromSlot(slot) {
    return slot.code ? `${slot.name} (${slot.code})` : slot.name || "";
  }

  // ---------------------------------------------------------------------------
  // Folha de ações do bolso (modo fichário, celular/tablet)
  // ---------------------------------------------------------------------------
  // No par aberto do desktop as ações moram no próprio bolso (aparecem no
  // hover). No fichário do celular o bolso mostra só a carta, como no resto do
  // site, e o toque abre esta folha presa ao rodapé: a carta grande, onde ela
  // está e as ações com rótulo e alvo de 44px — Tenho, Desejo, Ver carta,
  // Trocar e Mover. Bolso vazio e de template continuam indo direto pro editor.
  let sheetState = null; // { binderId, index }
  let sheetEl = null;
  function closeSlotSheet() {
    sheetState = null;
    if (sheetEl) { sheetEl.remove(); sheetEl = null; }
    document.body.classList.remove("preview-open");
  }
  function openSlotSheet(binderId, index) {
    sheetState = { binderId, index };
    paintSlotSheet();
  }
  function paintSlotSheet() {
    const binder = sheetState && getBinder(sheetState.binderId);
    const index = sheetState ? sheetState.index : -1;
    const slot = binder && binder.slots[index];
    if (!slot || slot.template) { closeSlotSheet(); return; }
    isSale = isSaleBinder(binder);
    const per = slotCount(binder.grid);
    const title = slot.cardId ? (slot.name || "") : (slot.label || "");
    const ownable = !isSale && !!slot.cardId;
    const owned = ownable && ownedStore.has(slot.cardId);
    const variant = slot.variant || "Normal";
    const wanted = ownable && wishlistStore.has(slot.cardId, variant);
    let media = "";
    if (slot.photoId) media = `<img data-photo-id="${escapeAttribute(slot.photoId)}" alt="">`;
    else if (slot.image) media = localizedImg(slot.image, { alt: "", fallback: slot.fallback || "", thumb: true });
    const linhas = [
      slot.cardId ? `${shared.cardFlag(shared.cardLanguageFromId(slot.cardId))}<span>${escapeHtml([slot.code, slot.variant].filter(Boolean).join(" · "))}</span>` : "",
      isSale && Number(slot.price) ? `<span class="binder-sheet-price">R$ ${escapeHtml(fmtPrice(slot.price))}${slot.condition ? ` · ${escapeHtml(slot.condition)}` : ""}</span>` : "",
      isSale && slot.note ? `<span>${escapeHtml(slot.note)}</span>` : "",
      `<span>${escapeHtml(t("binders.sheet.where", { p: Math.floor(index / per) + 1, n: (index % per) + 1 }))}</span>`
    ].filter(Boolean).map((l) => `<span class="binder-sheet-line">${l}</span>`).join("");
    const btn = (act, icon, label, off) =>
      `<button type="button" class="secondary binder-sheet-btn" data-sheet-act="${act}"${off ? " disabled" : ""}>${icon}<span>${escapeHtml(label)}</span></button>`;
    const acoes = [
      ownable ? `<button type="button" class="secondary binder-sheet-btn binder-sheet-own${owned ? " is-on" : ""}" data-sheet-act="own" aria-pressed="${owned}">${owned ? IC.check : IC.plus}<span>${escapeHtml(owned ? t("binders.slot.ownedShort") : t("binders.sheet.markOwned"))}</span></button>` : "",
      ownable && !owned ? `<button type="button" class="secondary binder-sheet-btn binder-sheet-want${wanted ? " is-on" : ""}" data-sheet-act="want" aria-pressed="${wanted}">${heartSvg(wanted)}<span>${escapeHtml(wanted ? t("binders.sheet.wanted") : t("binders.sheet.want"))}</span></button>` : "",
      slot.cardId ? btn("info", IC.eye, t("binders.sheet.view")) : "",
      btn("edit", IC.swap, slot.cardId ? t("binders.sheet.change") : t("binders.editor.title")),
      btn("back", IC.chevL, t("folders.moveBack"), index <= 0),
      btn("fwd", IC.chevR, t("folders.moveFwd"), index >= binder.slots.length - 1)
    ].join("");
    if (!sheetEl) {
      sheetEl = document.createElement("div");
      sheetEl.className = "binder-sheet-wrap";
      document.body.appendChild(sheetEl);
      document.body.classList.add("preview-open"); // trava a rolagem do fundo
    }
    sheetEl.innerHTML = `
      <div class="binder-sheet-backdrop" data-sheet-close></div>
      <section class="binder-sheet" role="dialog" aria-modal="true" tabindex="-1" aria-label="${escapeAttribute(title || t("binders.editor.title"))}">
        <div class="binder-sheet-head">
          <span class="binder-sheet-thumb${ownable && !owned ? " not-owned" : ""}">${media || `<span class="binder-slot-free">${escapeHtml(title || "—")}</span>`}</span>
          <div class="binder-sheet-id"><strong>${escapeHtml(title || "—")}</strong>${linhas}</div>
          <button type="button" class="binder-sheet-x" data-sheet-close aria-label="${escapeAttribute(t("binders.panelClose"))}">${IC.close}</button>
        </div>
        <div class="binder-sheet-acts">${acoes}</div>
      </section>`;
    sheetEl.querySelectorAll("img[data-photo-id]").forEach((img) => {
      photoURL(img.dataset.photoId).then((url) => { if (url) img.src = url; });
    });
    // Foco no diálogo (não no X: o anel de foco nele parecia um botão ativo).
    const dlg = sheetEl.querySelector(".binder-sheet");
    if (dlg && !sheetEl.contains(document.activeElement)) dlg.focus({ preventScroll: true });
  }
  document.addEventListener("click", (event) => {
    if (!sheetEl || !sheetEl.contains(event.target)) return;
    if (event.target.closest("[data-sheet-close]")) { closeSlotSheet(); return; }
    const acao = event.target.closest("[data-sheet-act]");
    if (!acao || !sheetState) return;
    const binder = getBinder(sheetState.binderId);
    const index = sheetState.index;
    const slot = binder && binder.slots[index];
    if (!slot) { closeSlotSheet(); return; }
    const variant = slot.variant || "Normal";
    const act = acao.dataset.sheetAct;
    if (act === "own" && slot.cardId) {
      // Mesma regra do "Tenho" do bolso: deixou de ter = vai pra lista de
      // desejo; passou a ter = sai dela.
      const had = ownedStore.variantTotal(slot.cardId, variant) > 0;
      ownedStore.toggleVariant(slot.cardId, variant);
      if (had) { if (!wishlistStore.has(slot.cardId, variant)) wishlistStore.toggle(slot.cardId, variant); }
      else wishlistStore.remove(slot.cardId, variant);
      render(); paintSlotSheet();
    } else if (act === "want" && slot.cardId) {
      wishlistStore.toggle(slot.cardId, variant);
      render(); paintSlotSheet();
    } else if (act === "info" && slot.cardId) {
      closeSlotSheet();
      garanteCartas([slot.cardId]).catch(() => {}).then(() => cardPreview.open(slot.cardId, variant));
    } else if (act === "edit") {
      closeSlotSheet();
      openEditor(binder.id, index);
    } else if (act === "back" || act === "fwd") {
      // A folha acompanha a carta: dá pra tocar em "Mover" várias vezes
      // seguidas, e o fichário vira a página se ela cruzar a borda.
      const to = index + (act === "back" ? -1 : 1);
      if (to < 0 || to >= binder.slots.length) return;
      moveSlot(binder, index, to);
      sheetState.index = to;
      setCurrentPage(binder, Math.floor(to / slotCount(binder.grid)));
      render(); paintSlotSheet();
    }
  });

  // ---------------------------------------------------------------------------
  // Editor de slot (modal)
  // ---------------------------------------------------------------------------
  let editing = null; // { binderId, index, draft, originalPhotoId, tab }
  // Ordenar do editor de bolso: padrão = valor, da mais cara pra mais barata
  // (2026-09-26, pedido do Fernando) — quem monta binder procura a versão que
  // vale mais de um Pokémon, e por lançamento a carta cara ficava no meio de
  // dezenas de reimpressões. Critérios e rótulos: o Ordenar de toda grade
  // (src/ordenar.js).
  const EDITOR_SORT_PADRAO = "value-desc";
  const EDITOR_SORTS = "value set num name rarity release";

  function openEditor(binderId, index) {
    const binder = getBinder(binderId);
    if (!binder) return;
    const existing = binder.slots[index];
    const draft = existing ? Object.assign({}, existing) : {
      cardId: null, variant: "", name: "", code: "", image: "", fallback: "",
      photoId: null, price: 0, condition: DEFAULT_CONDITION, note: ""
    };
    const isTemplate = !!(existing && existing.template);
    // Slot já preenchido (tem carta, não é template): também abre no catálogo já
    // buscando — pelo nome da carta, refinado pro nome do Pokémon quando o
    // catálogo carrega (ver abaixo) — pra trocar/editar sem redigitar.
    const isFilled = !!(existing && existing.cardId && !existing.template);
    editing = {
      binderId,
      index,
      draft,
      picks: [], // cartas selecionadas (em ordem de clique) para preencher slots
      originalPhotoId: existing ? existing.photoId || null : null,
      tab: (isTemplate || isFilled) ? "catalog" : "collection",
      query: isTemplate ? (existing.query || existing.name || "") : (isFilled ? (existing.name || "") : ""),
      sort: EDITOR_SORT_PADRAO
    };
    refreshUserSources();
    renderEditor();
    preparaAba().then(() => {
      if (!editing) return;
      // Slot preenchido: busca pelo NOME DO POKÉMON da carta (mais amplo que o
      // nome da carta, ex.: "Charizard" em vez de "Mega Charizard X ex").
      if (isFilled && existing.cardId) {
        const card = cardsById.get(existing.cardId);
        if (card && card.pokemonName && card.pokemonName !== editing.query) {
          editing.query = card.pokemonName;
          const input = document.querySelector("#binderEditor [data-edit-search]");
          if (input) input.value = editing.query;
        }
      }
      renderSearchResults(editing.query || "");
    });
  }

  function editorModal() {
    let modal = document.getElementById("binderEditor");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "binderEditor";
      modal.className = "card-preview-modal binder-editor";
      document.body.appendChild(modal);
    }
    return modal;
  }

  function renderEditor() {
    if (!editing) return;
    const { draft, tab } = editing;
    const searchTab = tab === "catalog" || tab === "collection" || tab === "wishlist";
    const modal = editorModal();
    const conditionOptions = CARD_CONDITIONS.map((c) =>
      `<option value="${c}"${c === (draft.condition || DEFAULT_CONDITION) ? " selected" : ""}>${escapeHtml(c)} — ${escapeHtml(t(`condition.${c}`))}</option>`
    ).join("");

    const saleFields = isSale ? `
      <div class="binder-editor-sale">
        <label>${escapeHtml(t("binders.editor.price"))}
          <input type="text" inputmode="decimal" data-edit-price value="${escapeAttribute(shared.moneyInput(draft.price))}">
        </label>
        <label>${escapeHtml(t("binders.editor.condition"))}
          <select data-edit-condition>${conditionOptions}</select>
        </label>
        <label class="binder-editor-note">${escapeHtml(t("binders.editor.note"))}
          <input type="text" data-edit-note value="${escapeAttribute(draft.note || "")}" placeholder="${escapeAttribute(t("binders.editor.notePlaceholder"))}">
        </label>
      </div>` : "";

    const sortOptions = window.TCGOrdenar.opcoes(EDITOR_SORTS, window.TCGOrdenar.valida(editing.sort, EDITOR_SORTS, EDITOR_SORT_PADRAO));
    // Jogo num menu suspenso, ao lado do Ordenar (2026-09-26): eram 14 chips
    // (Todos + 13 jogos) em três linhas empurrando a busca e os resultados pra
    // baixo do modal — no celular, quase a tela inteira.
    const gameOptions = ["all", ...shared.GAME_SLUGS].map((g) =>
      `<option value="${g}"${g === editorGameFilter ? " selected" : ""}>${escapeHtml(g === "all" ? t("filter.gameAll") : shared.gameLabel(g))}</option>`
    ).join("");

    modal.innerHTML = `
      <div class="card-preview-backdrop" data-edit-close></div>
      <div class="card-preview-panel binder-editor-panel" role="dialog" aria-modal="true" aria-label="${escapeAttribute(t("binders.editor.title"))}">
        <button type="button" class="preview-close" data-edit-close aria-label="${escapeAttribute(t("binders.cancel"))}">${shared.CLOSE_ICON}</button>
        <div class="binder-editor-body">
          <h2>${escapeHtml(t("binders.editor.title"))}</h2>
          <div class="binder-editor-tabs" role="tablist">
            <button type="button" class="chip${tab === "collection" ? " active" : ""}" data-edit-tab="collection" aria-pressed="${tab === "collection"}">${escapeHtml(t("binders.editor.tabCollection"))}</button>
            <button type="button" class="chip${tab === "wishlist" ? " active" : ""}" data-edit-tab="wishlist" aria-pressed="${tab === "wishlist"}">${escapeHtml(t("binders.editor.tabWishlist"))}</button>
            <button type="button" class="chip${tab === "catalog" ? " active" : ""}" data-edit-tab="catalog" aria-pressed="${tab === "catalog"}">${escapeHtml(t("binders.editor.tabCatalog"))}</button>
          </div>

          <div class="binder-editor-tabpanel"${searchTab ? "" : " hidden"}>
            <div class="binder-editor-searchbar">
              <input type="search" class="binder-editor-search" data-edit-search placeholder="${escapeAttribute(t("binders.editor.search"))}" value="${escapeAttribute(editing.query || "")}">
              <label class="binder-editor-sort binder-editor-game"><span>${escapeHtml(t("binders.editor.game"))}</span>
                <select data-edit-game>${gameOptions}</select>
              </label>
              <label class="binder-editor-sort srt-host"><span>${escapeHtml(t("sort.label"))}</span>
                <select data-edit-sort data-ordenar>${sortOptions}</select>
              </label>
            </div>
            <p class="binder-editor-count" data-edit-count aria-live="polite"></p>
            <div class="binder-editor-results" data-edit-results>
              <p class="binder-editor-hint">${escapeHtml(t("binders.editor.loadingCatalog"))}</p>
            </div>
          </div>

          ${draft.cardId ? `<p class="binder-editor-selected">${escapeHtml(cardLabelFromSlot(draft))}</p>` : ""}

          ${saleFields}

          <div class="binder-editor-footer">
            <button type="button" class="primary" data-edit-save>${escapeHtml(t("binders.editor.save"))}</button>
            <button type="button" class="secondary" data-edit-clear>${escapeHtml(t("binders.editor.clear"))}</button>
            <button type="button" class="secondary" data-edit-close>${escapeHtml(t("binders.cancel"))}</button>
            <span class="binder-pick-info" data-pick-info></span>
          </div>
        </div>
      </div>`;

    document.body.classList.add("preview-open");
    modal.querySelectorAll("img[data-photo-id]").forEach((img) => {
      photoURL(img.dataset.photoId).then((url) => { if (url) img.src = url; });
    });
    const search = modal.querySelector("[data-edit-search]");
    if (search && searchTab) search.focus();
  }

  // Ordena os resultados da busca com o Ordenar de toda grade (src/ordenar.js):
  // cartas sem preço vão para o fim nos dois sentidos de preço.
  function sortEditorMatches(matches) {
    const s = window.TCGOrdenar.valida(editing && editing.sort, EDITOR_SORTS, EDITOR_SORT_PADRAO);
    return matches.sort(window.TCGOrdenar.compara(s, {
      preco: (card) => shared.cardValue(card, defaultVariant(card), pricesStore).value || 0
    }));
  }

  // Resultados PAGINADOS (2026-09-26): eram cortados em 48 depois de ordenar —
  // dava pra trocar a ordem, mas nunca ver a 49ª carta de uma busca como
  // "Pikachu" (centenas de impressões). Agora a ordenação vale pra TODOS os
  // resultados e a grade usa o paginador das grades do site (shared.
  // createPager): 48 por vez, carrega mais ao rolar até o fim da caixa e o
  // "Mostrar mais (N restantes)" como caminho explícito. A grade é um filho
  // da caixa que rola, e o marcador/botão entram DENTRO dela — fora, o
  // marcador ficaria sempre à vista e o paginador despejaria tudo de uma vez.
  let resultsGrid = null;
  let resultsPager = null;
  function resultsGridIn(container) {
    if (!resultsGrid || !container.contains(resultsGrid)) {
      container.innerHTML = `<div class="binder-editor-grid" data-edit-grid></div>`;
      resultsGrid = container.firstElementChild;
      resultsPager = shared.createPager({ grid: resultsGrid, pageSize: 48 });
    }
    return resultsGrid;
  }
  function resultNode(card) {
    const sources = cardImageSources(card);
    const thumb = localizedImg(sources.url, { className: "binder-result-thumb", alt: "", fallback: sources.fallback, loading: "lazy", thumb: true });
    const pickIdx = editing.picks ? editing.picks.indexOf(card.id) : -1;
    const sel = pickIdx >= 0;
    // Bandeira (nacionalidade) + valor de referência da carta, na moeda atual.
    const flagHtml = shared.cardFlag(card.language);
    const val = shared.cardValue(card, defaultVariant(card), pricesStore);
    const priceHtml = val && val.value
      ? `<span class="binder-result-price">${escapeHtml((val.estimated ? "≈ " : "") + shared.formatMoney(val.currency, val.value))}</span>`
      : `<span class="binder-result-price binder-result-price-none">—</span>`;
    const w = document.createElement("div");
    w.innerHTML = `<button type="button" class="binder-result${sel ? " selected" : ""}" data-result-id="${escapeAttribute(card.id)}" aria-pressed="${sel}">
        <span class="binder-result-media">${thumb}${sel ? `<span class="binder-result-badge">${pickIdx + 1}</span>` : ""}<span class="binder-result-flag">${flagHtml}</span></span>
        <span class="binder-result-label">${escapeHtml(cardLabel(card))}</span>
        <span class="binder-result-meta">${priceHtml}</span>
      </button>`;
    return w.firstElementChild;
  }

  function renderSearchResults(query) {
    if (!editing) return;
    const modal = document.getElementById("binderEditor");
    if (!modal) return;
    const container = modal.querySelector("[data-edit-results]");
    if (!container) return;
    const countEl = modal.querySelector("[data-edit-count]");
    const hint = (text) => {
      container.innerHTML = `<p class="binder-editor-hint">${escapeHtml(text)}</p>`;
      resultsGrid = null; // a próxima busca recria grade + paginador
      if (countEl) countEl.textContent = "";
    };
    const term = String(query || "").trim();
    // Aba Catálogo: a borda responde o termo (mínimo de 2 letras, o mesmo
    // portão dela). Enquanto não respondeu, avisa que está carregando; se não
    // respondeu (rede, 429/5xx), diz que não deu em vez de baixar os 22 jogos.
    if (editing.tab === "catalog" && comBorda()) {
      if (term.length < 2) { hint(t("binders.editor.search")); return; }
      if (!buscaCatalogo || buscaCatalogo.chave !== chaveDoCatalogo(term)) { hint(t("binders.editor.loadingCatalog")); buscaNaBorda(term); return; }
      if (!buscaCatalogo.cards) { hint(t("error.catalogSoft")); return; }
    }
    const pool = baseListForTab();
    let matches;
    if (term) {
      // O que a borda devolveu JÁ casou o termo — inclusive pelo nome em
      // inglês das cartas japonesas, que a carta da resposta não traz (sem
      // nameEn). Refiltrar aqui derrubava a MリザードンEX numa busca por
      // "charizard" (medido: 12 das 400).
      matches = editing.tab === "catalog" && comBorda() ? pool.slice() : pool.filter((card) => matchesCardQuery(card, term));
    } else if (editing.tab === "catalog") {
      // Catálogo tem ~48k cartas: só busca sob demanda (não lista tudo).
      hint(t("binders.editor.search"));
      return;
    } else {
      // Coleção/Desejo: já mostra as cartas do usuário sem precisar digitar.
      matches = pool.slice();
    }
    if (!matches.length) {
      const emptyKey = !term && editing.tab === "collection" ? "binders.editor.emptyCollection"
        : !term && editing.tab === "wishlist" ? "binders.editor.emptyWishlist"
        : "binders.editor.noResults";
      hint(t(emptyKey));
      return;
    }
    // Ordena TUDO conforme o seletor (igual à página de set) e pagina depois.
    sortEditorMatches(matches);
    resultsGridIn(container);
    container.scrollTop = 0; // busca/ordem nova recomeça do topo
    if (countEl) countEl.textContent = shared.tn("binders.editor.count", matches.length);
    resultsPager.render(matches, resultNode, { resetCount: true });
  }

  // Seleção múltipla: clicar liga/desliga a carta na lista de escolhidas (na
  // ordem dos cliques). "Adicionar" preenche os slots a partir do clicado.
  function selectCard(cardId) {
    if (!editing || !cardsById.get(cardId)) return;
    const i = editing.picks.indexOf(cardId);
    if (i >= 0) editing.picks.splice(i, 1);
    else editing.picks.push(cardId);
    refreshResultBadges(); // atualiza no lugar (sem recriar/recarregar imagens)
    updatePickCount();
  }

  // Atualiza marca de seleção e numeração dos resultados sem reconstruir o DOM.
  function refreshResultBadges() {
    const modal = document.getElementById("binderEditor");
    if (!modal || !editing) return;
    modal.querySelectorAll(".binder-result").forEach((el) => {
      const pickIdx = editing.picks.indexOf(el.dataset.resultId);
      const sel = pickIdx >= 0;
      el.classList.toggle("selected", sel);
      el.setAttribute("aria-pressed", String(sel));
      const media = el.querySelector(".binder-result-media");
      let badge = el.querySelector(".binder-result-badge");
      if (sel) {
        if (!badge && media) { badge = document.createElement("span"); badge.className = "binder-result-badge"; media.appendChild(badge); }
        if (badge) badge.textContent = String(pickIdx + 1);
      } else if (badge) {
        badge.remove();
      }
    });
  }

  function updatePickCount() {
    const modal = document.getElementById("binderEditor");
    if (!modal || !editing) return;
    const n = editing.picks.length;
    const btn = modal.querySelector("[data-edit-save]");
    if (btn) btn.textContent = n > 1 ? `${t("binders.editor.save")} (${n})` : t("binders.editor.save");
    const info = modal.querySelector("[data-pick-info]");
    if (info) info.textContent = n ? t("binders.editor.selectedCount", { n }) : "";
  }

  // Preenche os slots a partir de startIndex com as cartas (cria páginas se
  // passar do fim). Mostra a página do primeiro slot ao terminar.
  function placeCardsFromIndex(binder, startIndex, cardIds) {
    let idx = startIndex;
    cardIds.forEach((cardId) => {
      const card = cardsById.get(cardId);
      if (!card) return;
      while (idx >= binder.slots.length) addPage(binder);
      const old = binder.slots[idx];
      if (old && old.photoId) deletePhoto(old.photoId);
      const tpl = slotTemplateInfo(old); // preserva o Pokémon do slot de template
      const sources = cardImageSources(card);
      binder.slots[idx] = Object.assign({
        cardId: card.id, game: card.game, variant: defaultVariant(card), name: card.name,
        code: cardCode(card), image: sources.url, fallback: sources.fallback || "", label: ""
      }, tpl ? { tpl } : {});
      idx++;
    });
    setCurrentPage(binder, Math.floor(startIndex / slotCount(binder.grid)));
    binder.updatedAt = Date.now();
    save();
  }

  function closeEditor() {
    const modal = document.getElementById("binderEditor");
    // Descarta foto enviada nesta sessão se o usuário cancelou sem salvar.
    if (editing && editing.draft.photoId && editing.draft.photoId !== editing.originalPhotoId) {
      deletePhoto(editing.draft.photoId);
    }
    editing = null;
    if (modal) modal.remove();
    document.body.classList.remove("preview-open");
  }

  function saveEditor() {
    if (!editing) return;
    const binder = getBinder(editing.binderId);
    if (!binder) { closeEditor(); return; }
    const draft = editing.draft;
    const modal = document.getElementById("binderEditor");

    // Seleção múltipla (abas de carta): preenche os slots a partir do clicado.
    if (editing.tab !== "free" && editing.picks && editing.picks.length) {
      // Descarta foto pendente desta sessão (as cartas escolhidas a substituem).
      if (editing.draft.photoId && editing.draft.photoId !== editing.originalPhotoId) {
        deletePhoto(editing.draft.photoId);
      }
      placeCardsFromIndex(binder, editing.index, editing.picks);
      editing = null;
      if (modal) modal.remove();
      document.body.classList.remove("preview-open");
      render();
      return;
    }

    if (editing.tab === "free") {
      const labelInput = modal && modal.querySelector("[data-edit-label]");
      draft.label = labelInput ? labelInput.value.trim() : (draft.label || "");
      draft.cardId = null;
      draft.image = "";
      draft.fallback = "";
      draft.name = "";
      draft.code = "";
    }
    if (isSale && modal) {
      const priceInput = modal.querySelector("[data-edit-price]");
      const condSelect = modal.querySelector("[data-edit-condition]");
      const noteInput = modal.querySelector("[data-edit-note]");
      if (priceInput) {
        const text = priceInput.value.trim();
        const amount = shared.parseMoney(text);
        draft.price = amount > 0 ? Math.round(amount * 100) / 100 : 0;
      }
      if (condSelect) draft.condition = condSelect.value;
      if (noteInput) draft.note = noteInput.value.trim();
    }

    const hasContent = draft.cardId || draft.label || draft.photoId || (isSale && draft.price);
    // Apaga a foto antiga que foi substituída.
    if (editing.originalPhotoId && editing.originalPhotoId !== draft.photoId) {
      deletePhoto(editing.originalPhotoId);
    }
    // Sem conteúdo: se era slot de template, volta pro placeholder do Pokémon.
    binder.slots[editing.index] = hasContent ? draft : templatePlaceholder(slotTemplateInfo(draft));
    binder.updatedAt = Date.now();
    save();
    editing = null;
    if (modal) modal.remove();
    document.body.classList.remove("preview-open");
    render();
  }

  function clearSlot() {
    if (!editing) return;
    const binder = getBinder(editing.binderId);
    if (binder) {
      const existing = binder.slots[editing.index];
      if (existing && existing.photoId) deletePhoto(existing.photoId);
      // Slot de template volta a ser o placeholder do Pokémon (não some).
      binder.slots[editing.index] = templatePlaceholder(slotTemplateInfo(existing));
      binder.updatedAt = Date.now();
      save();
    }
    // Também descarta foto nova não salva.
    if (editing.draft.photoId && editing.draft.photoId !== editing.originalPhotoId) {
      deletePhoto(editing.draft.photoId);
    }
    editing = null;
    const modal = document.getElementById("binderEditor");
    if (modal) modal.remove();
    document.body.classList.remove("preview-open");
    render();
  }

  async function handlePhotoUpload(file) {
    if (!editing || !file) return;
    const count = await countPhotos();
    const replacing = Boolean(editing.draft.photoId);
    if (!replacing && count >= MAX_PHOTOS) {
      alert(t("binders.photoLimit", { n: MAX_PHOTOS }));
      return;
    }
    let blob;
    try {
      blob = await compressImage(file);
    } catch (error) {
      alert(t("binders.photoError"));
      return;
    }
    let newId;
    try {
      newId = await putPhotoBlob(blob);
    } catch (error) {
      alert(t("binders.photoError"));
      return;
    }
    // Descarta foto anterior desta sessão (não a original — essa só sai ao salvar).
    if (editing.draft.photoId && editing.draft.photoId !== editing.originalPhotoId) {
      deletePhoto(editing.draft.photoId);
    }
    editing.draft.photoId = newId;
    renderEditor();
  }

  // ---------------------------------------------------------------------------
  // Exportar binder como imagem (canvas) — o "produto" da página de venda.
  // ---------------------------------------------------------------------------
  function loadImage(src, cross) {
    // O 404 da pokemontcg.io vem com o verso do Pokémon no corpo, e ele saía
    // desenhado na página. Pelo wsrv.nl vira erro de verdade e o bolso fica com
    // o nome da carta (ver ptcgSemFigura no shared.js). O bolso guarda a
    // reserva, então isso vale também pros fichários de antes de 27/12/2026,
    // em que carta de qualquer jogo a tinha. "sx=1": sem ele o cache devolve a
    // cópia que a tela já pediu sem crossOrigin, e ela suja o canvas.
    src = String(src || "").replace(/^https:..(?=images\.poke)/, "https://wsrv.nl/?sx=1&output=webp&url=");
    return new Promise((resolve) => {
      if (!src) { resolve(null); return; }
      const img = new Image();
      if (cross) img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }
  function drawCover(ctx, img, x, y, w, h) {
    const ratio = Math.max(w / img.width, h / img.height);
    const dw = img.width * ratio;
    const dh = img.height * ratio;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function exportBinder(binderId, button) {
    const binder = getBinder(binderId);
    if (!binder) return;
    isSale = isSaleBinder(binder);
    const g = GRIDS[binder.grid] || GRIDS[DEFAULT_GRID];
    // innerHTML e não textContent: o botão tem ícone + rótulo, e voltar só o
    // texto apagava o ícone depois do primeiro export.
    const label = button ? button.innerHTML : "";
    if (button) { button.disabled = true; button.textContent = "…"; }

    // A4 retrato, fundo branco (economiza tinta), cartas em tamanho real
    // (63×88mm) — reduzidas só se a grade não couber no A4. Preto e branco das
    // cartas que você não tem é preservado no export.
    const PPM = 8; // px por mm (~203 dpi)
    const A4W = 210, A4H = 297, MARGIN = 6, CWmm = 63, CHmm = 88, GAPmm = 3;
    const fnt = (mm, w) => `${w || 400} ${Math.round(mm * PPM)}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
    const headerMM = binder.name ? 11 : 0;
    const availW = A4W - MARGIN * 2;
    const availH = A4H - MARGIN * 2 - headerMM;
    const gridWmm = g.cols * CWmm + (g.cols - 1) * GAPmm;
    const gridHmm = g.rows * CHmm + (g.rows - 1) * GAPmm;
    const fit = Math.min(1, availW / gridWmm, availH / gridHmm);
    const CARD_W = CWmm * fit * PPM, CARD_H = CHmm * fit * PPM, GAP = GAPmm * fit * PPM;
    const radius = 3 * fit * PPM;

    const width = Math.round(A4W * PPM);
    const height = Math.round(A4H * PPM);
    const gridW = g.cols * CARD_W + (g.cols - 1) * GAP;
    const gridH = g.rows * CARD_H + (g.rows - 1) * GAP;
    const startX = (width - gridW) / 2;
    const topArea = (MARGIN + headerMM) * PPM;
    const startY = topArea + ((height - topArea - MARGIN * PPM) - gridH) / 2;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");

    // Fundo branco
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    // Título (texto escuro, pouca tinta)
    if (binder.name) {
      ctx.fillStyle = "#111111";
      ctx.font = fnt(6.5, 700);
      ctx.textBaseline = "top";
      ctx.fillText(binder.name, MARGIN * PPM, MARGIN * PPM, width - MARGIN * 2 * PPM);
    }

    // Exporta a página atual do binder.
    const exportOffset = currentPage(binder) * slotCount(binder.grid);
    const lineW = Math.max(1, 0.3 * PPM);
    for (let i = 0; i < g.cols * g.rows; i++) {
      const col = i % g.cols;
      const row = Math.floor(i / g.cols);
      const x = startX + col * (CARD_W + GAP);
      const y = startY + row * (CARD_H + GAP);
      const slot = binder.slots[exportOffset + i];

      if (slot && !bolsoEscondido(slot)) {
        ctx.save();
        roundRect(ctx, x, y, CARD_W, CARD_H, radius);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.clip();

        // Preto e branco para cartas (de coleção) que você não tem.
        const grayscale = !isSale && !!slot.cardId && !ownedStore.has(slot.cardId);
        let img = null;
        if (slot.photoId) {
          img = await loadImage(await photoURL(slot.photoId), false);
        } else if (slot.image) {
          img = await loadImage(slot.image, true);
          if (!img && slot.fallback) img = await loadImage(slot.fallback, true);
        }
        if (img) {
          if (grayscale) ctx.filter = "grayscale(1)";
          drawCover(ctx, img, x, y, CARD_W, CARD_H);
          ctx.filter = "none";
        } else {
          ctx.fillStyle = "#555555";
          ctx.font = fnt(3.2, 600);
          ctx.textBaseline = "middle";
          ctx.textAlign = "center";
          const text = slot.cardId ? cardLabelFromSlot(slot) : (slot.label || "");
          ctx.fillText(text.slice(0, 22), x + CARD_W / 2, y + CARD_H / 2, CARD_W - 20);
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
        }
        // Faixa de preço (venda) — fundo claro, texto escuro.
        if (isSale && Number(slot.price)) {
          const barH = 5 * PPM * fit;
          ctx.fillStyle = "rgba(255,255,255,0.92)";
          ctx.fillRect(x, y + CARD_H - barH, CARD_W, barH);
          ctx.fillStyle = "#111111";
          ctx.font = fnt(3, 700);
          ctx.textBaseline = "middle";
          ctx.fillText(`R$ ${fmtPrice(slot.price)}${slot.condition ? `  ${slot.condition}` : ""}`, x + 8, y + CARD_H - barH / 2, CARD_W - 16);
          ctx.textBaseline = "top";
        }
        ctx.restore();
        // Contorno leve da carta.
        ctx.save();
        roundRect(ctx, x, y, CARD_W, CARD_H, radius);
        ctx.strokeStyle = "#cccccc";
        ctx.lineWidth = lineW;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        roundRect(ctx, x + 1, y + 1, CARD_W - 2, CARD_H - 2, radius);
        ctx.strokeStyle = "#dddddd";
        ctx.lineWidth = lineW;
        ctx.setLineDash([8, 8]);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Rodapé / marca (cinza claro). Com o endereço desde 2026-10-06: a imagem
    // do binder vai pros grupos sem link nenhum junto, e era a única exportação
    // do site que dizia só "Sleevu" — quem gostava não tinha como achar o site.
    ctx.fillStyle = "#999999";
    ctx.font = fnt(2.6, 400);
    ctx.textBaseline = "alphabetic";
    ctx.fillText("Sleevu · sleevu.app", MARGIN * PPM, height - MARGIN * PPM);

    const finish = () => { if (button) { button.disabled = false; button.innerHTML = label; } };
    try {
      canvas.toBlob((blob) => {
        if (!blob) { alert(t("binders.exportTainted")); finish(); return; }
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        const pageSuffix = pageCount(binder) > 1 ? `_p${currentPage(binder) + 1}` : "";
        link.download = `${(binder.name || "binder").replace(/[^\w-]+/g, "_").slice(0, 40)}${pageSuffix}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        finish();
      }, "image/png");
    } catch (error) {
      // Canvas "tainted" por imagem cross-origin sem CORS: toBlob lança SecurityError.
      alert(t("binders.exportTainted"));
      finish();
    }
  }

  // ---------------------------------------------------------------------------
  // Imprimir binder: abre uma janela pronta para impressão (3 layouts).
  // ---------------------------------------------------------------------------
  function slotPhotoDataUrl(photoId) {
    return getPhotoBlob(photoId).then((blob) => {
      if (!blob) return "";
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve("");
        reader.readAsDataURL(blob);
      });
    }).catch(() => "");
  }

  async function resolveSlotForPrint(slot) {
    if (!slot || bolsoEscondido(slot)) return null;
    const item = { name: "", code: "", set: "", variant: "", owned: false, price: 0, img: "" };
    if (slot.cardId) {
      const card = cardsById.get(slot.cardId);
      item.name = slot.name || (card ? card.name : "");
      item.code = slot.code || (card ? cardCode(card) : "");
      item.set = card ? card.set : "";
      item.variant = slot.variant || "";
      item.owned = ownedStore.has(slot.cardId);
      const pv = pricesStore.valueFor(slot.cardId, slot.variant || "Normal", DEFAULT_CONDITION);
      item.price = pv && pv.value ? pv.value : 0;
      item.img = slot.image || (card ? cardImageSources(card).url : "");
    } else if (slot.label) {
      item.name = slot.label;
    }
    if (slot.photoId) item.img = await slotPhotoDataUrl(slot.photoId);
    return item;
  }

  async function printBinder(binder, layout, opts, button) {
    isSale = isSaleBinder(binder);
    const label = button ? button.textContent : "";
    if (button) { button.disabled = true; button.textContent = "…"; }
    const esc = escapeHtml;
    try {
      await garanteCartas(binder.slots.map((slot) => slot && slot.cardId)).catch(() => { /* imprime com o que o bolso guarda */ });
      const g = GRIDS[binder.grid] || GRIDS[DEFAULT_GRID];
      const per = slotCount(binder.grid);
      let body = "";
      let extraStyles = "";
      let showHeader = true;
      // Grade em "tamanho real": A4 retrato com cartas a 63×88mm (tamanho real
      // de carta), uma página de binder por folha. Salvar como PDF no diálogo
      // de impressão dá o tamanho exato. Grades grandes (4×4/5×5) que não cabem
      // no A4 são reduzidas proporcionalmente para caber.
      const realGrid = layout === "grid" && opts.realSize !== false;

      if (realGrid) {
        showHeader = false;
        const CW = 63, CH = 88, GAP = 2, PW = 198, PH = 285; // mm (A4 menos margem 6mm)
        const gw = g.cols * CW + (g.cols - 1) * GAP;
        const gh = g.rows * CH + (g.rows - 1) * GAP;
        const s = Math.min(1, PW / gw, PH / gh);
        const cw = (CW * s).toFixed(2), ch = (CH * s).toFixed(2), gp = (GAP * s).toFixed(2);
        for (let p = 0; p < pageCount(binder); p++) {
          const resolved = await Promise.all(binder.slots.slice(p * per, p * per + per).map(resolveSlotForPrint));
          const cells = resolved.map((item) => {
            if (!item) return `<div class="card empty"></div>`;
            if (item.img) return `<div class="card"><img src="${escapeAttribute(item.img)}" alt=""></div>`;
            return `<div class="card"><span class="freelbl">${esc(item.name)}</span></div>`;
          }).join("");
          body += `<section class="sheet"><div class="rgrid">${cells}</div></section>`;
        }
        // Papel na paleta do tema claro do DESIGN.md (2026-12-09): texto day-text,
        // apoio day-muted, fio day-line; a carta com o canto real (card-art).
        extraStyles = `
          @page { size: A4 portrait; margin: 6mm; }
          html, body { margin: 0; }
          .sheet { display: flex; align-items: center; justify-content: center; break-after: page; }
          .sheet:last-child { break-after: auto; }
          .rgrid { display: grid; grid-template-columns: repeat(${g.cols}, ${cw}mm); grid-auto-rows: ${ch}mm; gap: ${gp}mm; }
          .rgrid .card { width: ${cw}mm; height: ${ch}mm; overflow: hidden; border-radius: 4.8% / 3.4%; }
          .rgrid .card img { width: 100%; height: 100%; object-fit: cover; display: block; }
          .rgrid .card.empty { border: 0.3mm dashed #bbb; }
          .rgrid .freelbl { display: flex; align-items: center; justify-content: center; height: 100%; font-size: 9pt; text-align: center; padding: 2mm; color: #1b1f27; }
        `;
      } else if (layout === "grid") {
        for (let p = 0; p < pageCount(binder); p++) {
          const resolved = await Promise.all(binder.slots.slice(p * per, p * per + per).map(resolveSlotForPrint));
          const cells = resolved.map((item) => {
            if (!item) return `<div class="cell empty"></div>`;
            const img = opts.images && item.img ? `<img src="${escapeAttribute(item.img)}" alt="">` : "";
            const lines = [`<div class="nm">${esc(item.name)}${item.code ? ` <span class="cd">${esc(item.code)}</span>` : ""}</div>`];
            if (opts.set && item.set) lines.push(`<div class="sm">${esc(item.set)}</div>`);
            if (opts.variant && item.variant) lines.push(`<div class="sm">${esc(item.variant)}</div>`);
            if (opts.price && item.price) lines.push(`<div class="sm">R$ ${esc(fmtPrice(item.price))}</div>`);
            if (opts.owned) lines.push(`<div class="ow ${item.owned ? "y" : "n"}">${item.owned ? "✓" : "✗"}</div>`);
            return `<div class="cell">${img}<div class="meta">${lines.join("")}</div></div>`;
          }).join("");
          body += `<section class="page" style="--cols:${g.cols}">${cells}</section>`;
        }
      } else {
        const all = (await Promise.all(binder.slots.map(resolveSlotForPrint))).filter(Boolean);
        if (layout === "pictures") {
          body = `<div class="plist">${all.map((item) => {
            const img = opts.images && item.img ? `<img src="${escapeAttribute(item.img)}" alt="">` : "";
            const sub = [];
            if (opts.set && item.set) sub.push(esc(item.set));
            if (opts.variant && item.variant) sub.push(esc(item.variant));
            if (opts.price && item.price) sub.push("R$ " + esc(fmtPrice(item.price)));
            if (opts.owned) sub.push(item.owned ? t("binders.print.ownedYes") : t("binders.print.ownedNo"));
            return `<div class="prow">${img}<div><strong>${esc(item.name)}</strong>${item.code ? ` <span class="cd">${esc(item.code)}</span>` : ""}<div class="sm">${sub.join(" · ")}</div></div></div>`;
          }).join("")}</div>`;
        } else { // checklist
          const cols = [];
          if (opts.owned) cols.push({ h: "✓", get: (i) => i.owned ? "✓" : "" });
          cols.push({ h: t("binders.print.colName"), get: (i) => esc(i.name) });
          cols.push({ h: t("binders.print.colCode"), get: (i) => esc(i.code) });
          if (opts.set) cols.push({ h: t("binders.print.colSet"), get: (i) => esc(i.set) });
          if (opts.variant) cols.push({ h: t("binders.print.colVariant"), get: (i) => esc(i.variant) });
          if (opts.price) cols.push({ h: t("binders.print.colPrice"), get: (i) => i.price ? "R$ " + esc(fmtPrice(i.price)) : "" });
          const head = `<tr>${cols.map((c) => `<th>${esc(c.h)}</th>`).join("")}</tr>`;
          const rows = all.map((item) => `<tr>${cols.map((c) => `<td>${c.get(item)}</td>`).join("")}</tr>`).join("");
          body = `<table class="checklist">${head}${rows}</table>`;
        }
      }

      const styles = `
        * { box-sizing: border-box; }
        body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #1b1f27; margin: 16px; }
        h1 { font-size: 20px; margin: 0 0 4px; }
        .desc { color: #525b68; margin: 0 0 16px; }
        .page { display: grid; grid-template-columns: repeat(var(--cols,3), 1fr); gap: 8px; margin-bottom: 16px; ${opts.images ? "" : ""} }
        .cell { border: 1px solid #e2e6ed; border-radius: 12px; padding: 6px; text-align: center; min-height: 60px; }
        .cell.empty { border-style: dashed; }
        .cell img { width: 100%; height: auto; border-radius: 4.8% / 3.4%; }
        .meta { font-size: 11px; }
        .nm { font-weight: 700; } .cd { color: #57606d; font-weight: 400; }
        .sm { color: #525b68; font-size: 11px; }
        .ow.y { color: #0a6633; font-weight: 700; } .ow.n { color: #a51d1d; }
        .plist .prow { display: flex; gap: 10px; align-items: center; border-bottom: 1px solid #e2e6ed; padding: 6px 0; }
        .plist img { width: 48px; height: auto; border-radius: 4.8% / 3.4%; }
        .checklist { width: 100%; border-collapse: collapse; font-size: 12px; }
        .checklist th, .checklist td { border: 1px solid #e2e6ed; padding: 4px 8px; text-align: left; }
        .checklist th { background: #eef1f6; }
        @media print { ${layout === "grid" && !realGrid ? ".page { break-after: page; }" : ""} }
        ${extraStyles}
      `;
      const header = showHeader
        ? `<h1>${esc(binder.name || "")}</h1>${binder.description ? `<p class="desc">${esc(binder.description)}</p>` : ""}`
        : "";
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(binder.name || "Binder")}</title><style>${styles}</style></head><body>${header}${body}</body></html>`;

      const win = window.open("", "_blank");
      if (!win) { alert(t("binders.print.blocked")); return; }
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.onload = () => setTimeout(() => { win.focus(); win.print(); }, 300);
    } catch (error) {
      alert(t("binders.print.error"));
    } finally {
      if (button) { button.disabled = false; button.textContent = label; }
    }
  }

  // ---------------------------------------------------------------------------
  // Eventos
  // ---------------------------------------------------------------------------
  if (elements.gridSelect) elements.gridSelect.innerHTML = gridOptionsHtml(DEFAULT_GRID);
  if (elements.typeSelect) {
    elements.typeSelect.innerHTML = `<option value="collection">${escapeHtml(t("binders.type.collection"))}</option><option value="sale">${escapeHtml(t("binders.type.sale"))}</option>`;
  }
  if (elements.templateSelect) {
    elements.templateSelect.innerHTML =
      `<option value="">${escapeHtml(t("binders.template.none"))}</option>` +
      Object.entries(TEMPLATES).map(([k, v]) => `<option value="${k}">${escapeHtml(t(v.labelKey))}</option>`).join("");
  }
  if (elements.sortSelect) {
    elements.sortSelect.innerHTML = [["newest", "binders.sort.newest"], ["name", "binders.sort.name"], ["cards", "binders.sort.cards"]]
      .map(([v, k]) => `<option value="${v}"${v === gallerySort ? " selected" : ""}>${escapeHtml(t(k))}</option>`).join("");
  }

  if (elements.createButton) {
    elements.createButton.addEventListener("click", () => {
      const name = (elements.nameInput.value || "").trim() || t("binders.new");
      const grid = elements.gridSelect.value || DEFAULT_GRID;
      const type = elements.typeSelect ? elements.typeSelect.value : "collection";
      const binder = createBinder(name, grid, type);
      const template = elements.templateSelect ? elements.templateSelect.value : "";
      if (template) applyTemplate(binder, template);
      elements.nameInput.value = "";
      // Abre o binder recém-criado direto.
      window.location.href = `binders?id=${encodeURIComponent(binder.id)}`;
    });
  }
  if (elements.nameInput) {
    elements.nameInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") elements.createButton.click();
    });
  }
  // Cartão "Criar novo binder" (o 1º da grade): abre/fecha o formulário logo
  // acima da grade e já põe o cursor no nome. "Cancelar" fecha.
  function setCreateOpen(open) {
    if (!elements.createPanel) return;
    elements.createPanel.hidden = !open;
    const novo = elements.galleryGrid && elements.galleryGrid.querySelector("[data-binder-new]");
    if (novo) novo.setAttribute("aria-expanded", String(open));
  }
  if (elements.createCancel) {
    elements.createCancel.addEventListener("click", () => {
      setCreateOpen(false);
      const novo = elements.galleryGrid && elements.galleryGrid.querySelector("[data-binder-new]");
      if (novo) novo.focus();
    });
  }

  // Galeria: abrir / duplicar / excluir + alternar visualização e ordenação.
  if (elements.galleryGrid) {
    elements.galleryGrid.addEventListener("click", (event) => {
      const dup = event.target.closest("[data-duplicate-id]");
      if (dup) { event.stopPropagation(); duplicateBinder(dup.dataset.duplicateId).then(render); return; }
      const del = event.target.closest("[data-delete-id]");
      if (del) { event.stopPropagation(); if (confirm(t("binders.deleteConfirm"))) { removeBinder(del.dataset.deleteId); render(); } return; }
      if (event.target.closest("[data-binder-new]")) {
        const abrir = elements.createPanel.hidden;
        setCreateOpen(abrir);
        if (abrir) {
          elements.createPanel.scrollIntoView({ block: "nearest", behavior: "smooth" });
          if (elements.nameInput) elements.nameInput.focus({ preventScroll: true });
        }
      }
      // O cartão do binder é um link (.binder-card-open): ele mesmo navega.
    });
  }
  if (elements.viewToggle) {
    elements.viewToggle.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-view]");
      if (!btn) return;
      galleryView = btn.dataset.view === "list" ? "list" : "grid";
      localStorage.setItem("tcg-collector-binder-view", galleryView);
      renderGallery();
    });
  }
  if (elements.sortSelect) {
    elements.sortSelect.addEventListener("change", () => {
      gallerySort = elements.sortSelect.value;
      localStorage.setItem("tcg-collector-binder-sort", gallerySort);
      renderGallery();
    });
  }

  // Delegação na lista de binders
  elements.list.addEventListener("click", (event) => {
    // Marcar tenho/não tenho (no hover do slot): tem precedência sobre abrir o
    // editor. Marcar como não tenho coloca a carta na lista de desejo.
    const ownToggle = event.target.closest("[data-slot-own]");
    if (ownToggle) {
      event.stopPropagation();
      const binder = eventBinder(ownToggle);
      const slot = binder && binder.slots[Number(ownToggle.dataset.slotOwn)];
      if (slot && slot.cardId) {
        const variant = slot.variant || "Normal";
        const had = ownedStore.variantTotal(slot.cardId, variant) > 0;
        ownedStore.toggleVariant(slot.cardId, variant);
        if (had) {
          // passou a NÃO ter → entra na lista de desejo (se ainda não estiver).
          if (!wishlistStore.has(slot.cardId, variant)) wishlistStore.toggle(slot.cardId, variant);
        } else {
          // passou a ter → sai da lista de desejo.
          wishlistStore.remove(slot.cardId, variant);
        }
        render();
      }
      return;
    }
    // Coração: adiciona/remove da lista de desejo, sem mexer na posse.
    const wantToggle = event.target.closest("[data-slot-want]");
    if (wantToggle) {
      event.stopPropagation();
      const binder = eventBinder(wantToggle);
      const slot = binder && binder.slots[Number(wantToggle.dataset.slotWant)];
      if (slot && slot.cardId) {
        wishlistStore.toggle(slot.cardId, slot.variant || "Normal");
        render();
      }
      return;
    }
    // "Info": abre o preview da carta (mesmo modal do Explorar). Precede o
    // editor; garante o catálogo carregado antes de abrir.
    const infoBtn = event.target.closest("[data-slot-info]");
    if (infoBtn) {
      event.stopPropagation();
      const binder = eventBinder(infoBtn);
      const slot = binder && binder.slots[Number(infoBtn.dataset.slotInfo)];
      if (slot && slot.cardId) {
        garanteCartas([slot.cardId]).catch(() => {}).then(() => cardPreview.open(slot.cardId, slot.variant || "Normal"));
      }
      return;
    }
    // Setas ‹ ›: troca com o vizinho (mesma conta do drop do arrastar). Precisa
    // vir ANTES do branch do slot — o toque na seta não pode abrir o editor.
    const mv = event.target.closest("[data-slot-move]");
    if (mv) {
      event.stopPropagation();
      const slotEl = mv.closest("[data-slot-index]");
      const binder = eventBinder(mv);
      const from = slotEl ? Number(slotEl.dataset.slotIndex) : -1;
      if (binder && from >= 0) { moveSlot(binder, from, from + Number(mv.dataset.slotMove)); render(); }
      return;
    }
    const slotBtn = event.target.closest("[data-slot-index]");
    if (slotBtn) {
      const article = slotBtn.closest("[data-binder-id]");
      const index = Number(slotBtn.dataset.slotIndex);
      // Modo fichário: bolso com carta abre a folha de ações; vazio e
      // template vão direto pro editor, como no desktop.
      if (slotBtn.closest(".binder-pocket")) {
        const binder = getBinder(article.dataset.binderId);
        const slot = binder && binder.slots[index];
        if (slot && !slot.template) { openSlotSheet(binder.id, index); return; }
      }
      openEditor(article.dataset.binderId, index);
      return;
    }
    // Navegação de páginas
    const pagePrev = event.target.closest("[data-page-prev]");
    if (pagePrev) {
      const binder = eventBinder(pagePrev);
      // Navega por pares de páginas (o par começa sempre num índice par).
      if (binder) { const p = currentPage(binder); viraPara(binder, (p - (p % 2)) - 2); }
      return;
    }
    const pageNext = event.target.closest("[data-page-next]");
    if (pageNext) {
      const binder = eventBinder(pageNext);
      if (binder) { const p = currentPage(binder); viraPara(binder, (p - (p % 2)) + 2); }
      return;
    }
    const pageAdd = event.target.closest("[data-page-add]");
    if (pageAdd) {
      const binder = eventBinder(pageAdd);
      if (binder) { addPage(binder); render(); }
      return;
    }
    const pageRemove = event.target.closest("[data-page-remove]");
    if (pageRemove) {
      const binder = eventBinder(pageRemove);
      if (binder && confirm(t("binders.page.removeConfirm"))) { removePage(binder, currentPage(binder)); render(); }
      return;
    }
    // Pular direto pra um par (bolinhas embaixo do fichário).
    const pageGo = event.target.closest("[data-page-go]");
    if (pageGo) {
      const binder = eventBinder(pageGo);
      if (binder) viraPara(binder, Number(pageGo.dataset.pageGo));
      return;
    }
    // Configurar / Imprimir: o botão abre o painel dele e, aberto, fecha
    // (o "X" do cabeçalho do painel é o mesmo botão). "summary" = nenhum.
    const tabBtn = event.target.closest("[data-binder-tab-btn]");
    if (tabBtn) {
      const binder = eventBinder(tabBtn);
      const k = tabBtn.dataset.binderTabBtn;
      if (binder) { setTab(binder, currentTab(binder) === k ? "summary" : k); render(); }
      return;
    }
    // Salva detalhes (descrição, nº de páginas, cor).
    const saveBtn = event.target.closest("[data-settings-save]");
    if (saveBtn) {
      const article = saveBtn.closest("[data-binder-id]");
      const binder = getBinder(article.dataset.binderId);
      if (binder) {
        const desc = article.querySelector("[data-set-description]");
        const pagesInput = article.querySelector("[data-set-pages]");
        const colorInput = article.querySelector("[data-set-color]");
        if (desc) binder.description = desc.value.trim();
        if (colorInput) binder.color = colorInput.value;
        if (pagesInput) setPages(binder, pagesInput.value);
        binder.updatedAt = Date.now();
        save();
        render();
      }
      return;
    }
    // Marcar todas / nenhuma como tenho.
    const markBtn = event.target.closest("[data-mark-all]");
    if (markBtn) {
      const binder = eventBinder(markBtn);
      if (binder) { markAll(binder, markBtn.dataset.markAll === "owned"); render(); }
      return;
    }
    // Imprimir binder.
    const printBtn = event.target.closest("[data-binder-print]");
    if (printBtn) {
      const article = printBtn.closest("[data-binder-id]");
      const binder = getBinder(article.dataset.binderId);
      if (binder) {
        const layoutEl = article.querySelector("[data-print-layout]:checked");
        const opts = {};
        article.querySelectorAll("[data-print-opt]").forEach((cb) => { opts[cb.dataset.printOpt] = cb.checked; });
        printBinder(binder, layoutEl ? layoutEl.value : "grid", opts, printBtn);
      }
      return;
    }
    const exportBtn = event.target.closest("[data-binder-export]");
    if (exportBtn) {
      exportBinder(exportBtn.closest("[data-binder-id]").dataset.binderId, exportBtn);
      return;
    }
    const deleteBtn = event.target.closest("[data-binder-delete]");
    if (deleteBtn) {
      if (confirm(t("binders.deleteConfirm"))) {
        removeBinder(deleteBtn.closest("[data-binder-id]").dataset.binderId);
        window.location.href = "binders"; // volta para a galeria
      }
    }
  });

  // Troca de par com a folha virando (2026-11-16, só no fichário aberto do
  // desktop; o modo fichário do celular já desliza na trilha dele). Barato de
  // propósito: o par ANTIGO não é clonado — o render() troca o innerHTML e o
  // nó velho sobra solto, com as imagens já decodificadas; ele volta por cima
  // do par novo como camada (.binder-turn) e o CSS faz o resto só com
  // transform, em duas metades: a folha velha sobe até ficar de perfil e o
  // verso dela (a folha nova do outro lado) desce. Nada de layout por quadro,
  // nada de sombra animada. Com "reduzir movimento" a troca segue seca.
  const semMovimento = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function viraPara(binder, idx) {
    const antes = currentPage(binder);
    setCurrentPage(binder, idx);
    const depois = currentPage(binder);
    const dir = Math.sign((depois - (depois % 2)) - (antes - (antes % 2)));
    // Clique no meio de uma virada: a camada da anterior some com o render().
    const velho = dir && !(semMovimento && semMovimento.matches)
      ? elements.list.querySelector(".binder-stage > .binder-spread:not(.binder-turn)") : null;
    render();
    const novo = velho && elements.list.querySelector(".binder-stage > .binder-spread");
    if (!novo) return;
    velho.classList.add("binder-turn");
    velho.inert = true; // botões do par velho fora do foco e do leitor de tela
    velho.setAttribute("aria-hidden", "true");
    velho.style.left = `${novo.offsetLeft}px`;
    velho.style.top = `${novo.offsetTop}px`;
    velho.style.width = `${novo.offsetWidth}px`;
    velho.style.height = `${novo.offsetHeight}px`;
    const lado = dir > 0 ? "is-turn-next" : "is-turn-prev";
    novo.classList.add(lado);
    velho.classList.add(lado);
    novo.parentNode.appendChild(velho);
    // A folha que pousa é a última a acabar; o timeout cobre a aba em segundo
    // plano (animationend não dispara) pra camada nunca ficar por cima.
    const pousa = novo.querySelector(dir > 0 ? ".binder-leaf:first-child" : ".binder-leaf:last-child");
    let feito = false;
    const fim = () => {
      if (feito) return;
      feito = true;
      velho.remove();
      novo.classList.remove(lado);
    };
    if (pousa) pousa.addEventListener("animationend", fim, { once: true });
    setTimeout(fim, 700);
  }

  // Virar folha como num fichário de verdade: SWIPE no celular (sobre o spread)
  // e setas ← → no teclado. Reusa os botões ‹ › (respeita o disabled das pontas).
  function flipPage(dir) {
    const btn = elements.list.querySelector(dir < 0 ? "[data-page-prev]" : "[data-page-next]");
    if (btn && !btn.disabled) btn.click();
  }
  let swipeX = null, swipeY = null;
  elements.list.addEventListener("touchstart", (event) => {
    if (!event.target.closest(".binder-spread")) { swipeX = null; return; }
    swipeX = event.touches[0].clientX;
    swipeY = event.touches[0].clientY;
  }, { passive: true });
  elements.list.addEventListener("touchend", (event) => {
    if (swipeX == null) return;
    const dx = event.changedTouches[0].clientX - swipeX;
    const dy = event.changedTouches[0].clientY - swipeY;
    swipeX = null;
    // Gesto horizontal dominante (não rouba o scroll vertical).
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) flipPage(dx > 0 ? -1 : 1);
  }, { passive: true });
  document.addEventListener("keydown", (event) => {
    if (elements.detail.hidden) return; // só com um binder aberto
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (event.key === "ArrowLeft") flipPage(-1);
    else if (event.key === "ArrowRight") flipPage(1);
  });

  elements.list.addEventListener("change", (event) => {
    const pageSelect = event.target.closest("[data-page-select]");
    if (pageSelect) {
      const binder = eventBinder(pageSelect);
      if (binder) viraPara(binder, Number(pageSelect.value));
      return;
    }
    const gridSelect = event.target.closest("[data-binder-grid]");
    if (gridSelect) {
      const binder = eventBinder(gridSelect);
      if (binder) { setGrid(binder, gridSelect.value); render(); }
    }
  });

  // Arrastar e soltar entre slots do MESMO binder (desktop). Mover para um slot
  // vazio reposiciona; soltar sobre um slot cheio troca os dois.
  let dragSrc = null;
  function slotAt(event) {
    const slot = event.target.closest(".binder-slot[data-slot-index]");
    if (!slot) return null;
    const article = slot.closest("[data-binder-id]");
    if (!article) return null;
    return { slot, binderId: article.dataset.binderId, index: Number(slot.dataset.slotIndex) };
  }
  function clearDragOver() {
    elements.list.querySelectorAll(".binder-slot-dragover").forEach((el) => el.classList.remove("binder-slot-dragover"));
  }

  elements.list.addEventListener("dragstart", (event) => {
    const filled = event.target.closest(".binder-slot-filled[data-slot-index]");
    if (!filled) return;
    const article = filled.closest("[data-binder-id]");
    dragSrc = { binderId: article.dataset.binderId, index: Number(filled.dataset.slotIndex) };
    event.dataTransfer.effectAllowed = "move";
    try { event.dataTransfer.setData("text/plain", String(dragSrc.index)); } catch (error) { /* ignora */ }
    filled.classList.add("binder-slot-dragging");
  });

  elements.list.addEventListener("dragend", () => {
    elements.list.querySelectorAll(".binder-slot-dragging").forEach((el) => el.classList.remove("binder-slot-dragging"));
    clearDragOver();
    dragSrc = null;
  });

  elements.list.addEventListener("dragover", (event) => {
    if (!dragSrc) return;
    const target = slotAt(event);
    if (!target || target.binderId !== dragSrc.binderId) return;
    event.preventDefault(); // habilita o drop
    event.dataTransfer.dropEffect = "move";
    if (!target.slot.classList.contains("binder-slot-dragover")) {
      clearDragOver();
      if (target.index !== dragSrc.index) target.slot.classList.add("binder-slot-dragover");
    }
  });

  elements.list.addEventListener("drop", (event) => {
    if (!dragSrc) return;
    const target = slotAt(event);
    if (!target || target.binderId !== dragSrc.binderId) return;
    event.preventDefault();
    const binder = getBinder(dragSrc.binderId);
    const from = dragSrc.index;
    dragSrc = null;
    clearDragOver();
    if (binder && from !== target.index) { moveSlot(binder, from, target.index); render(); }
  });

  // Renomear / subtítulo: salva ao sair do campo (sem re-render, pra não perder foco).
  elements.list.addEventListener("blur", (event) => {
    const renameInput = event.target.closest("[data-binder-rename]");
    if (renameInput) {
      const binder = eventBinder(renameInput);
      if (binder) { binder.name = renameInput.value.trim() || t("binders.new"); binder.updatedAt = Date.now(); save(); }
      return;
    }
    const subtitleInput = event.target.closest("[data-binder-subtitle]");
    if (subtitleInput) {
      const binder = eventBinder(subtitleInput);
      if (binder) { binder.subtitle = subtitleInput.value.trim(); binder.updatedAt = Date.now(); save(); }
    }
  }, true);

  // Delegação no modal do editor (criado/dinâmico em document)
  document.addEventListener("click", (event) => {
    if (!editing) return;
    if (event.target.closest("[data-edit-close]")) { closeEditor(); return; }
    if (event.target.closest("[data-edit-save]")) { saveEditor(); return; }
    if (event.target.closest("[data-edit-clear]")) { clearSlot(); return; }
    if (event.target.closest("[data-edit-photo-remove]")) {
      if (editing.draft.photoId && editing.draft.photoId !== editing.originalPhotoId) deletePhoto(editing.draft.photoId);
      editing.draft.photoId = null;
      renderEditor();
      return;
    }
    const tabBtn = event.target.closest("[data-edit-tab]");
    if (tabBtn) { editing.tab = tabBtn.dataset.editTab; renderEditor(); if (editing.tab !== "free") preparaAba().then(() => renderSearchResults(editing ? editing.query || "" : "")); return; }
    const result = event.target.closest("[data-result-id]");
    if (result) { selectCard(result.dataset.resultId); return; }
  });

  const onSearchInput = debounce((value) => renderSearchResults(value), 180);
  document.addEventListener("input", (event) => {
    if (!editing) return;
    const search = event.target.closest("[data-edit-search]");
    if (search) { editing.query = search.value; onSearchInput(search.value); }
  });

  document.addEventListener("change", (event) => {
    if (!editing) return;
    const sortSel = event.target.closest("[data-edit-sort]");
    if (sortSel) { editing.sort = sortSel.value; renderSearchResults(editing.query || ""); return; }
    const gameSel = event.target.closest("[data-edit-game]");
    if (gameSel) { editorGameFilter = gameSel.value; renderSearchResults(editing.query || ""); return; }
    const photoInput = event.target.closest("[data-edit-photo]");
    if (photoInput && photoInput.files && photoInput.files[0]) {
      handlePhotoUpload(photoInput.files[0]);
      photoInput.value = "";
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && editing) closeEditor();
    else if (event.key === "Escape" && sheetEl) closeSlotSheet();
  });

  // Botão "Salvar binder": os dados já são salvos automaticamente, mas isto dá
  // a confirmação explícita de que está tudo registrado.
  const saveBtn = document.getElementById("binderSaveBtn");
  if (saveBtn) {
    saveBtn.addEventListener("click", () => {
      save();
      const original = t("binders.save");
      saveBtn.textContent = t("binders.saved");
      saveBtn.disabled = true;
      setTimeout(() => { saveBtn.textContent = original; saveBtn.disabled = false; }, 1500);
    });
  }

  // Botão "Compartilhar": publica o binder aberto na nuvem e copia o link.
  const shareBtn = document.getElementById("binderShareBtn");
  if (shareBtn) {
    shareBtn.addEventListener("click", async () => {
      const binder = openId ? getBinder(openId) : null;
      if (!binder) return;
      const original = t("binders.share");
      shareBtn.disabled = true; shareBtn.textContent = t("binders.share.creating");
      const res = await shared.createShare("binder", binder.name, binder);
      shareBtn.disabled = false;
      if (res && res.id) {
        const link = `${window.SLEEVU.origem}${window.location.pathname.replace(/[^/]*$/, "")}binders?s=${res.id}`;
        if (shared.compartilharLink(t("binders.share.copied"), link)) {
          shareBtn.textContent = t("binders.share.copied");
        } else {
          try { await navigator.clipboard.writeText(link); shareBtn.textContent = t("binders.share.copied"); }
          catch (e) { shared.caixaDeTexto({ titulo: t("binders.share.copyManual"), valor: link, leitura: true }); shareBtn.textContent = original; }
        }
      } else {
        alert(res && res.error === "auth" ? t("binders.share.needLogin") : t("binders.share.error"));
        shareBtn.textContent = original;
      }
      setTimeout(() => { shareBtn.textContent = original; }, 2500);
    });
  }

  // Cruzou o corte do fichário (girou o tablet, redimensionou a janela):
  // redesenha no outro modo, na mesma página.
  FICHARIO_MQ.addEventListener("change", () => {
    if (elements.detail.hidden) return;
    if (shareId) { if (sharedCache) paintSharedView(sharedCache); }
    else render();
  });

  if (shareId) {
    renderSharedView(shareId);
  } else {
    if (shareBtn) shareBtn.hidden = !openId; // só faz sentido com um binder aberto
    render();
    shared.aoMudarPorFora(render); // outra aba ou outro aparelho mexeu nos fichários
    // Com o câmbio carregado, re-renderiza para preencher os valores em moeda.
    shared.loadFxRates().then(() => render());
  }

  // --- Binder compartilhado (somente leitura, vindo da nuvem) ---
  function sharedSlotHtml(slot) {
    if (bolsoEscondido(slot)) return window.TCGEscondidos.bolso();
    if (!slot) return `<div class="binder-slot binder-slot-empty" aria-hidden="true"></div>`;
    if (slot.template) {
      return `<div class="binder-slot binder-slot-template">
        <img class="binder-slot-sprite" src="${escapeAttribute(slot.image || "")}" alt="" loading="lazy">
        <span class="binder-slot-tplname">${escapeHtml(slot.name || "")}</span>
      </div>`;
    }
    const title = slot.cardId ? cardLabelFromSlot(slot) : (slot.label || "");
    const media = slot.image
      ? localizedImg(slot.image, { className: "binder-slot-img", alt: title, fallback: slot.fallback || "", loading: "lazy", thumb: true, sizes: shared.SIZES_BINDER_SLOT })
      : `<span class="binder-slot-free">${escapeHtml(title || "—")}</span>`;
    return `<div class="binder-slot binder-slot-filled" title="${escapeAttribute(title)}">${media}</div>`;
  }
  // Mesmo fichário aberto do binder editável (folhas + lombada), um par
  // embaixo do outro — quem recebe o link rola o binder inteiro.
  // Páginas do binder do LINK, com teto: o número vem do jsonb de outra pessoa,
  // e `pages: 1e8` travava a aba de quem abrisse (um par de folhas por volta
  // do laço). 400 é muito acima de qualquer binder de verdade.
  function sharedPages(binder) {
    const per = slotCount(binder.grid);
    return Math.max(1, Math.min(Number(binder.pages) || Math.ceil((binder.slots || []).length / per) || 1, 400));
  }
  function sharedSpreadsHtml(binder) {
    const pages = sharedPages(binder);
    const b = Object.assign({}, binder, { pages });
    let out = "";
    for (let p = 0; p < pages; p += 2) out += spreadHtml(b, p, (slot) => sharedSlotHtml(slot));
    return `<div class="binder-book is-shared">${out}</div>`;
  }
  let sharedCache = null; // o share já baixado: girar o celular repinta sem rede
  async function renderSharedView(id) {
    elements.gallery.hidden = true;
    elements.detail.hidden = false;
    if (shareBtn) shareBtn.hidden = true;
    const saveBtn = document.getElementById("binderSaveBtn");
    if (saveBtn) saveBtn.hidden = true;
    elements.list.innerHTML = `<p class="empty-state">${escapeHtml(t("binders.shared.loading"))}</p>`;
    // Binder de quem a pessoa bloqueou: o aviso no lugar do fichário.
    const pedido = shared.fetchShare(id);
    if (window.TCGDenuncia && await window.TCGDenuncia.barra(elements.list, { tipo: "link", alvo: id, nome: "" })) return;
    const share = await pedido;
    if (!share || share.kind !== "binder" || !share.data || !Array.isArray(share.data.slots)) {
      elements.list.innerHTML = `<p class="empty-state">${escapeHtml(t("binders.shared.notFound"))}</p>`;
      return;
    }
    sharedCache = share;
    paintSharedView(share);
  }
  function paintSharedView(share) {
    const binder = share.data;
    const filled = binder.slots.filter((s) => s && !s.template).length;
    // Cabeçalho no molde do binder aberto (nome como título, faixa na cor) e o
    // convite pra criar o seu na ponta direita.
    const corDaFaixa = shared.safeColor(binder.color); // jsonb de outra pessoa: só #hex (ver spreadHtml)
    const lc = corDaFaixa ? ` style="--lc:${corDaFaixa}"` : "";
    elements.list.innerHTML = `
      <div class="page-head dash-head lst-head binder-headbar binder-shared-head"${lc}>
        <div class="lst-head-text">
          <h1>${escapeHtml(binder.name || share.title || "Binder")}</h1>
          <p class="page-head-sub">${escapeHtml(t("binders.shared.banner", { n: filled }))}</p>
        </div>
        <a class="primary binder-shared-cta" href="binders">${escapeHtml(t("binders.shared.cta"))}</a>
        ${window.TCGDenuncia ? window.TCGDenuncia.botao({ tipo: "link", alvo: shareId, nome: "" }) : ""}
      </div>
      ${usaFichario() ? `<div class="card-grid is-binder binder-fichario" data-binder-fichario></div>` : sharedSpreadsHtml(binder)}`;
    if (usaFichario()) {
      mountFichario(Object.assign({}, binder, { pages: sharedPages(binder) }), (slot) => sharedSlotHtml(slot), 0);
    }
  }
})();
