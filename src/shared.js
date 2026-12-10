(function () {
  // Escrita coalescida no localStorage: várias mutações em sequência (ex.: vários
  // cliques no stepper +/−) viram UM único JSON.stringify + setItem, agendado para
  // o fim do task. Sempre faz flush no pagehide/aba oculta para não perder dado se
  // a página for fechada antes do timer disparar.
  const pendingWrites = new Map(); // storageKey -> () => string
  let writeScheduled = false;
  let dataWiped = false; // após "apagar dados": não regrava nada (nem no pagehide)
  function flushWrites() {
    writeScheduled = false;
    if (dataWiped) { pendingWrites.clear(); return; }
    const falhas = [];
    pendingWrites.forEach((getString, key) => {
      try { localStorage.setItem(key, getString()); } catch (error) { falhas.push(key); }
    });
    pendingWrites.clear();
    if (falhas.length) revertFailedWrites(falhas);
  }
  // Depois de uma importação/restauração que gravou direto no localStorage os
  // stores em memória ficaram PARA TRÁS do disco: qualquer flush (inclusive o
  // do pagehide que o reload dispara) regravaria o estado velho por cima do
  // que acabou de entrar. Congela as gravações até o reload.
  function freezeWritesUntilReload() {
    dataWiped = true;
    pendingWrites.clear();
  }
  // Chaves de dado tocadas desde o último push pro servidor. O laço de sync usa
  // isto pra saber que NÃO precisa refazer o snapshot de 13 jogos quando nada
  // foi editado — ver syncPush. É só um acelerador: quem decide o que sobe
  // continua sendo a comparação com o último JSON enviado, e uma varredura
  // completa periódica cobre qualquer escrita que não passe por aqui.
  const chavesSujas = new Set();
  function marcaSuja(key) { chavesSujas.add(key); }
  function scheduleWrite(key, getString) {
    pendingWrites.set(key, getString);
    marcaSuja(key);
    if (!writeScheduled) {
      writeScheduled = true;
      setTimeout(flushWrites, 250);
    }
  }
  window.addEventListener("pagehide", flushWrites);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushWrites(); });

  // ── A mesma coleção aberta em DUAS ABAS ────────────────────────────────────
  // Cada store guarda o blob em MEMÓRIA e save() grava a cópia inteira por cima
  // da chave. A aba aberta ANTES não sabia da carta que a outra tinha acabado
  // de adicionar e a apagava no primeiro clique — e o push seguinte levava esse
  // estado pra nuvem (o upsert substitui o `data` inteiro da linha), então nem
  // o pull do próximo boot recuperava: a carta sumia dos dois lados.
  //
  // Quem sabe se mesclar (coleção e wishlist têm merge por carta, puro, o mesmo
  // que o sync usa) se registra aqui. Remescla ao ver escrita de outra aba
  // (evento `storage`) e ao voltar do background — aba congelada no celular não
  // recebe o evento. NÃO grava nada: se gravasse, duas abas ficariam se
  // acordando em looping; a memória mesclada já é o que o próximo save leva.
  const crossTabStores = new Map(); // storageKey -> () => boolean (mudou?)
  // Gravação que FALHOU (cota cheia): a memória do store ficava à frente do
  // disco e a interface mostrava uma carta que não existia em lugar nenhum —
  // recarregar a "desmarcava", sem aviso além do toast genérico. Quem registra
  // um `revert` volta ao que está gravado, e a página é avisada pra redesenhar
  // (sleevu:data-rehydrated) — a interface só mostra o que foi salvo de fato.
  const crossTabReverts = new Map(); // storageKey -> () => void
  function registerCrossTabStore(key, rehydrate, revert) {
    crossTabStores.set(key, rehydrate);
    if (revert) crossTabReverts.set(key, revert);
  }
  function revertFailedWrites(keys) {
    let revertido = false;
    keys.forEach((key) => {
      const fn = crossTabReverts.get(key);
      if (!fn) return;
      try { fn(); revertido = true; } catch (e) { /* disco ilegível: mantém a memória */ }
    });
    notifyStorageFull(revertido);
    if (revertido) document.dispatchEvent(new CustomEvent("sleevu:data-rehydrated", { detail: { key: keys[0] || null, failed: true } }));
  }
  function rehydrateCrossTab(key) {
    let mudou = false;
    crossTabStores.forEach((fn, k) => {
      if (key && k !== key) return;
      try { if (fn()) mudou = true; } catch (e) { /* store corrompido: mantém a memória */ }
    });
    // Avisa a página pra ela se redesenhar (quem não escuta, ao menos não perde
    // o dado — que é o ponto principal deste bloco).
    if (mudou) document.dispatchEvent(new CustomEvent("sleevu:data-rehydrated", { detail: { key: key || null } }));
  }
  window.addEventListener("storage", (event) => {
    if (event.storageArea && event.storageArea !== localStorage) return;
    rehydrateCrossTab(event.key || null); // key null = clear() em outra aba
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") rehydrateCrossTab(null);
  });

  // ── Dados POR JOGO ─────────────────────────────────────────────────────────
  // Site único (sleevu.app): Pokémon e Lorcana dividem o MESMO localStorage, então
  // coleção/wishlist/preços/binders/histórico de cada jogo precisam de prefixo do
  // jogo. Prefs GLOBAIS (tema, idioma, moeda, câmbio, sessão de login) NÃO usam.
  function currentGameSlug() {
    const g = (window.SLEEVU && window.SLEEVU.game) || "pokemon";
    return g === "hub" ? "pokemon" : g; // hub não tem dados próprios
  }
  // `game` opcional: por padrão usa o jogo da sessão. As páginas unificadas
  // (Coleção/Wishlist/Binders) passam o jogo explícito pra ler os dois.
  function gameKey(base, game) {
    const g = game || currentGameSlug();
    return "tcg-collector-" + (g === "hub" ? "pokemon" : g) + "-" + base;
  }

  // Migração one-time: dados antigos (sem prefixo de jogo, de quando o app rodava
  // só Pokémon nesta origem) passam pro namespace do Pokémon, sem apagar o
  // original. Roda uma vez por navegador.
  (function migrateLegacyGameKeys() {
    try {
      if (localStorage.getItem("tcg-collector-ns-migrated-v1")) return;
      [
        ["tcg-collector-collection-v3",      "tcg-collector-pokemon-collection-v3"],
        ["tcg-collector-collection-meta-v1", "tcg-collector-pokemon-collection-meta-v1"],
        ["tcg-collector-collection-v2",      "tcg-collector-pokemon-collection-v2"],
        ["tcg-collector-owned-v1",           "tcg-collector-pokemon-owned-v1"],
        ["tcg-collector-wishlist-v1",        "tcg-collector-pokemon-wishlist-v1"],
        ["tcg-collector-wishlist-meta-v1",   "tcg-collector-pokemon-wishlist-meta-v1"],
        ["tcg-collector-prices-v1",          "tcg-collector-pokemon-prices-v1"],
        ["tcg-collector-binders-v1",         "tcg-collector-pokemon-binders-v1"],
        ["tcg-portfolio-history-v1",         "tcg-collector-pokemon-history-v1"]
      ].forEach((pair) => {
        const old = localStorage.getItem(pair[0]);
        if (old != null && localStorage.getItem(pair[1]) == null) localStorage.setItem(pair[1], old);
      });
      localStorage.setItem("tcg-collector-ns-migrated-v1", "1");
    } catch (e) { /* storage bloqueado: ignora */ }
  })();

  // ── De-para de cardId (set importado que a TCGdex publicou com outro id) ───
  // Um set que o Sleevu importou do TCGplayer antes da TCGdex publicar entra com
  // um setId ESCOLHIDO à mão. Quando a TCGdex chega e batiza o set de outro
  // jeito, o id dela vence (é o canônico: as edições PT/ZH nascem com ele) e o
  // nosso é aposentado pelo scripts/retire-imported-sets.mjs. Só que coleção,
  // wishlist, decks, binders, vendas, custos e preço-alvo são todos indexados
  // por cardId: sem este de-para, quem marcou "30th Celebration" nos dois dias
  // em que o set foi cel30 simplesmente perdia as cartas (18/09/2026).
  //
  // A tabela é CARIMBADA em todo build a partir do data/card-id-merges.json (o
  // marcador abaixo, mesmo padrão do apply-img-mirror) — a fonte da verdade é
  // aquele arquivo; o valor versionado aqui é a última carimbada, pra o site
  // servido do repo (dev) migrar igual. Tabela vazia = isto tudo é no-op.
  //   s: setId velho -> novo (link de set compartilhado com o id velho);
  //   p: troca só do prefixo do cardId (cel30-001 -> 30th-001), um set por linha;
  //   c: par a par, quando a numeração também mudou (Classic Collection).
  const ID_MERGES = {"s":{"cel30":"30th","cel30cc":"30th-c","nrt-nf-s09":"nrt-nf-s06","nrt-nf-s11":"nrt-nf-s07","nrt-nx-s20":"nrt-nx-s21","nrt-nf-s02":"nrt-dc-s16","delta-reign":"me06","swsh9.5tg":"swsh9tg","swsh10.5tg":"swsh10tg","swsh11.5tg":"swsh11tg","swsh12.5tg":"swsh12tg"},"p":{"cel30":"30th","swsh9.5tg":"swsh9tg","swsh10.5tg":"swsh10tg","swsh11.5tg":"swsh11tg","swsh12.5tg":"swsh12tg"},"c":{"cel30cc-99":"30th-c-019","cel30cc-100":"30th-c-020","cel30cc-101":"30th-c-021","cel30cc-106":"30th-c-024","cel30cc-106-106":"30th-c-022","cel30cc-106-160":"30th-c-023","cel30cc-108":"30th-c-025","cel30cc-11":"30th-c-004","cel30cc-11-113":"30th-c-003","cel30cc-114":"30th-c-026","cel30cc-123":"30th-c-027","cel30cc-138":"30th-c-028","cel30cc-149":"30th-c-029","cel30cc-18":"30th-c-005","cel30cc-19":"30th-c-006","cel30cc-203":"30th-c-030","cel30cc-25":"30th-c-007","cel30cc-33":"30th-c-008","cel30cc-4":"30th-c-001","cel30cc-41":"30th-c-009","cel30cc-43":"30th-c-010","cel30cc-47":"30th-c-011","cel30cc-5":"30th-c-002","cel30cc-050":"30th-c-012","cel30cc-57":"30th-c-013","cel30cc-58":"30th-c-014","cel30cc-69":"30th-c-015","cel30cc-85":"30th-c-016","cel30cc-89":"30th-c-017","cel30cc-94":"30th-c-018","nrt-nf-can-001":"nrt-dc-can-001","delta-reign-100":"me06-100","delta-reign-101":"me06-101","delta-reign-102":"me06-102","delta-reign-130":"me06-130","delta-reign-103":"me06-103","delta-reign-131":"me06-131","delta-reign-140":"me06-140","delta-reign-003":"me06-003","delta-reign-104":"me06-104","delta-reign-012":"me06-012","delta-reign-105":"me06-105","delta-reign-018":"me06-018","delta-reign-106":"me06-106","delta-reign-21":"me06-021","delta-reign-107":"me06-107","delta-reign-036":"me06-036","delta-reign-109":"me06-109","delta-reign-011":"me06-011","delta-reign-118":"me06-118","delta-reign-135":"me06-135","delta-reign-48":"me06-048","delta-reign-110":"me06-110","delta-reign-053":"me06-053","delta-reign-111":"me06-111","delta-reign-66":"me06-066","delta-reign-112":"me06-112","delta-reign-078":"me06-078","delta-reign-114":"me06-114","delta-reign-080":"me06-080","delta-reign-115":"me06-115","delta-reign-083":"me06-083","delta-reign-117":"me06-117","delta-reign-089":"me06-089","delta-reign-125":"me06-125","delta-reign-139":"me06-139","delta-reign-090":"me06-090","delta-reign-126":"me06-126","delta-reign-091":"me06-091","delta-reign-127":"me06-127","delta-reign-092":"me06-092","delta-reign-128":"me06-128","delta-reign-013":"me06-013","delta-reign-033":"me06-033","delta-reign-121":"me06-121","delta-reign-136":"me06-136","delta-reign-014":"me06-014","delta-reign-019":"me06-019","delta-reign-023":"me06-023","delta-reign-119":"me06-119","delta-reign-026":"me06-026","delta-reign-029":"me06-029","delta-reign-120":"me06-120","delta-reign-031":"me06-031","delta-reign-108":"me06-108","delta-reign-032":"me06-032","delta-reign-035":"me06-035","delta-reign-044":"me06-044","delta-reign-045":"me06-045","delta-reign-047":"me06-047","delta-reign-122":"me06-122","delta-reign-137":"me06-137","delta-reign-054":"me06-054","delta-reign-055":"me06-055","delta-reign-058":"me06-058","delta-reign-060":"me06-060","delta-reign-069":"me06-069","delta-reign-123":"me06-123","delta-reign-070":"me06-070","delta-reign-071":"me06-071","delta-reign-072":"me06-072","delta-reign-075":"me06-075","delta-reign-079":"me06-079","delta-reign-084":"me06-084","delta-reign-138":"me06-138","delta-reign-141":"me06-141","delta-reign-085":"me06-085","delta-reign-009":"me06-009","delta-reign-093":"me06-093","delta-reign-1":"me06-001","delta-reign-10":"me06-010","delta-reign-15":"me06-015","delta-reign-16":"me06-016","delta-reign-17":"me06-017","delta-reign-2":"me06-002","delta-reign-20":"me06-020","delta-reign-22":"me06-022","delta-reign-24":"me06-024","delta-reign-25":"me06-025","delta-reign-27":"me06-027","delta-reign-28":"me06-028","delta-reign-30":"me06-030","delta-reign-34":"me06-034","delta-reign-37":"me06-037","delta-reign-38":"me06-038","delta-reign-39":"me06-039","delta-reign-4":"me06-004","delta-reign-40":"me06-040","delta-reign-5":"me06-005","delta-reign-6":"me06-006","delta-reign-7":"me06-007","delta-reign-8":"me06-008","delta-reign-68":"me06-068","delta-reign-113":"me06-113","delta-reign-82":"me06-082","delta-reign-116":"me06-116","delta-reign-88":"me06-088","delta-reign-124":"me06-124","delta-reign-129":"me06-129","delta-reign-41":"me06-041","delta-reign-42":"me06-042","delta-reign-43":"me06-043","delta-reign-46":"me06-046","delta-reign-49":"me06-049","delta-reign-50":"me06-050","delta-reign-51":"me06-051","delta-reign-52":"me06-052","delta-reign-56":"me06-056","delta-reign-57":"me06-057","delta-reign-59":"me06-059","delta-reign-61":"me06-061","delta-reign-62":"me06-062","delta-reign-63":"me06-063","delta-reign-64":"me06-064","delta-reign-65":"me06-065","delta-reign-67":"me06-067","delta-reign-73":"me06-073","delta-reign-74":"me06-074","delta-reign-76":"me06-076","delta-reign-77":"me06-077","delta-reign-81":"me06-081","delta-reign-86":"me06-086","delta-reign-87":"me06-087","delta-reign-094":"me06-094","delta-reign-095":"me06-095","delta-reign-096":"me06-096","delta-reign-097":"me06-097","delta-reign-098":"me06-098","delta-reign-99":"me06-099","delta-reign-132":"me06-132","delta-reign-133":"me06-133","delta-reign-134":"me06-134","mtg-plst-mm2-48-2":"mtg-plst-mm2-48","mtg-plst-vis-79-2":"mtg-plst-vis-79","mtg-plst-soi-117-2":"mtg-plst-soi-117","mtg-plst-bro-136-2":"mtg-plst-bro-136","mtg-plst-fut-157-2":"mtg-plst-fut-157","mtg-plst-vow-180-2":"mtg-plst-vow-180","mtg-plst-cmm-944-2":"mtg-plst-cmm-944","mtg-sld-1935-2":"mtg-sld-1935","mtg-sld-2766-2":"mtg-sld-2766","mtg-sld-2767-2":"mtg-sld-2767","mtg-sld-2768-2":"mtg-sld-2768","mtg-sld-2769-2":"mtg-sld-2769","mtg-sld-2770-2":"mtg-sld-2770","mtg-trk-221-2":"mtg-trk-221","mtg-trk-224-2":"mtg-trk-224","mtg-trk-225-2":"mtg-trk-225","mtg-trk-226-2":"mtg-trk-226","mtg-trk-227-2":"mtg-trk-227","mtg-trk-228-2":"mtg-trk-228","mtg-trk-229-2":"mtg-trk-229","mtg-trk-230-2":"mtg-trk-230","opcd-H36-grand-box-dx":"opcd-H36","mep-89":"mep-089","mep-90":"mep-090","mep-91":"mep-091","mep-55":"mep-055","mep-56":"mep-056","mep-57":"mep-057","mep-58":"mep-058","mep-59":"mep-059","mep-60":"mep-060","mep-61":"mep-061","mep-62":"mep-062","mep-63":"mep-063","mep-93":"mep-093","mep-94":"mep-094","mep-95":"mep-095","mep-96":"mep-096","mep-97":"mep-097","mep-98":"mep-098","mep-99":"mep-099","mtg-plst-all-16":"mtg-plst-cst-16","mtg-plst-drk-21":"mtg-plst-2xm-40","mtg-plst-dmc-175":"mtg-plst-c20-18","mtg-pmei-2025-1":"mtg-pmei-2024-9","mtg-pmei-2025-4":"mtg-pmei-2024-11","mtg-pmei-2025-7":"mtg-pmei-2024-10","mtg-pmei-2026-08":"mtg-pmei-2026-8","mtg-pmei-2026-09":"mtg-pmei-2026-9","mtg-pwcs-2026-05":"mtg-pwcs-2026-5","mtg-sld-2343":"mtg-sld-2433","mtg-sld-2344":"mtg-sld-2434","gcd-wd13-500b":"gcd-wd13-500"}}; /* SLEEVU_ID_MERGES */
  const ID_MERGES_KEY = "tcg-collector-id-merges-v1";
  const ID_MERGES_PREFIXOS = Object.keys(ID_MERGES.p);
  const TEM_ID_MERGES = ID_MERGES_PREFIXOS.length > 0 || Object.keys(ID_MERGES.c).length > 0;
  // "cel30-", "cel30cc-": o prefixo de set de TODO id aposentado (das duas
  // tabelas). Serve de teste de texto antes de parsear um blob guardado — sem
  // ele a migração reescrevia blob grande à toa, e com pista incompleta deixava
  // store de fora (o par a par da Classic Collection não começa com "cel30-").
  const ID_MERGES_PISTAS = Array.from(new Set(ID_MERGES_PREFIXOS.concat(
    Object.keys(ID_MERGES.c).map((id) => (id.indexOf("-") > 0 ? id.slice(0, id.indexOf("-")) : id))
  ))).map((s) => s + "-");

  // ── Cartas BÔNUS de set ──────────────────────────────────────────────────
  // Fazem parte do set e aparecem na lista, mas NÃO entram no 100%: quem fecha
  // o set não precisa delas, e quem tem ganha o selo de bônus no perfil do set.
  // Nasceu com o Mew RGB da 30th Celebration (23/09/2026, pedido do Fernando):
  // três cartas "R/RGB", "G/RGB", "B/RGB" fora da numeração, de tiragem
  // desconhecida e ~US$ 20 mil cada — contar no denominador deixaria o set
  // praticamente impossível de fechar.
  //
  // A regra é pelo ID (setId + número impresso), porque é o único dado que
  // TODO contador tem: os índices de set só guardam cardIds, a borda
  // (/api/collection) não traz raridade confiável e o payload do perfil
  // público guarda id. O id vale pra qualquer idioma ("30th-R", "30th-R-pt",
  // "M6a-R-ja").
  const BONUS_CARDS = { "30th": ["R", "G", "B"], "M6a": ["R", "G", "B"] };
  const BONUS_LANG_RE = /-(pt|ja|zh-cn|zh-tw|zh)$/;
  // Número da carta bônus dentro do set ("R"); "" quando não é bônus.
  function bonusNumberOf(cardId) {
    const base = String(cardId || "").replace(BONUS_LANG_RE, "");
    const dash = base.lastIndexOf("-");
    if (dash <= 0) return "";
    const lista = BONUS_CARDS[base.slice(0, dash)];
    const num = base.slice(dash + 1);
    return lista && lista.indexOf(num) >= 0 ? num : "";
  }
  function isBonusCard(cardOrId) {
    return !!bonusNumberOf(cardOrId && typeof cardOrId === "object" ? cardOrId.id : cardOrId);
  }
  // Id novo de um SET aposentado; "" quando não mudou. O link de set que alguém
  // compartilhou nos dias em que o set tinha o id velho
  // (detail?type=set&setId=cel30) cairia numa página vazia sem isto.
  function mergedSetId(setId) {
    return (setId && (ID_MERGES.s || {})[String(setId)]) || "";
  }
  // Id novo de uma carta aposentada; "" quando o id não mudou.
  function mergedCardId(id) {
    const s = String(id || "");
    if (ID_MERGES.c[s]) return ID_MERGES.c[s];
    const corte = s.indexOf("-");
    if (corte > 0) {
      const novo = ID_MERGES.p[s.slice(0, corte)];
      if (novo) return novo + s.slice(corte);
    }
    return "";
  }
  // Reescreve EM PROFUNDIDADE todo id aposentado dentro de um valor guardado,
  // sem saber o formato de cada store: id aparece como CHAVE de objeto (coleção,
  // custos, timestamps do LWW, preço-alvo) e como STRING solta (lista de ids,
  // carta de deck, casa do binder). Um id de carta é específico demais pra
  // colidir com outro texto, então a varredura cega é segura — e é o que faz
  // isto cobrir os 20 stores sem ter que enumerar nenhum.
  // Devolve { v, mudou } pra quem chama só gravar o que mudou.
  //
  // `somar` (só a COLEÇÃO — cardId -> variante -> condição -> quantidade): id
  // velho e novo no mesmo blob SOMAM as cópias em vez de ficar só o do id novo.
  // Pedido de 24/09/2026: com o de-para automático de id provisório (carta que
  // a TCGdex publicou com outro id, ver scripts/lib/provisional-ids.mjs), quem
  // marcou as duas versões perderia as cópias do id velho. Nos outros stores
  // (custo, preço-alvo, timestamps do LWW, listas) somar daria número errado —
  // lá continua valendo o que já estava no id novo.
  function somaProfunda(a, b) {
    if (typeof a === "number" && typeof b === "number") return a + b;
    if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
      const out = Object.assign({}, a);
      Object.keys(b).forEach((k) => { out[k] = Object.prototype.hasOwnProperty.call(out, k) ? somaProfunda(out[k], b[k]) : b[k]; });
      return out;
    }
    return a;
  }
  function remapIdsDeep(valor, opts) {
    const somar = !!(opts && opts.somar);
    let mudou = false;
    const anda = (v) => {
      if (typeof v === "string") {
        const novo = mergedCardId(v);
        if (novo) { mudou = true; return novo; }
        return v;
      }
      if (!v || typeof v !== "object") return v;
      if (Array.isArray(v)) return v.map(anda);
      const out = {};
      for (const k of Object.keys(v)) {
        const novoK = mergedCardId(k);
        if (novoK) mudou = true;
        const alvo = novoK || k;
        const filho = anda(v[k]);
        // Id velho e novo no mesmo store (marcou nos dois): na coleção as
        // cópias somam (`somar`); nos outros fica o que já estava no id novo —
        // é o que a carta de verdade tem hoje. Só no NÍVEL das cartas: dentro
        // delas não há id pra colidir.
        const colide = Object.prototype.hasOwnProperty.call(out, alvo);
        out[alvo] = !colide ? filho : (somar ? somaProfunda(out[alvo], filho) : out[alvo]);
      }
      return out;
    };
    return { v: anda(valor), mudou };
  }
  // Migração one-shot por navegador, refeita quando o build carimba regra nova
  // (a assinatura guardada muda). Varre as chaves "tcg-" do localStorage porque
  // store novo não pode ficar de fora por esquecimento; o teste de texto (as
  // `pistas`) antes do JSON.parse evita reescrever blob grande à toa. Serve às
  // duas migrações: de id (aqui) e de versão (VARIANTES_RENOMEADAS, abaixo).
  function reescreveGuardado(marca, assinatura, pistas, reescreve) {
    try {
      if (localStorage.getItem(marca) === assinatura) return;
      const chaves = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf("tcg-") === 0 && k !== marca) chaves.push(k);
      }
      chaves.forEach((k) => {
        const cru = localStorage.getItem(k);
        if (!cru || !pistas.some((pista) => cru.indexOf(pista) >= 0)) return;
        let lido;
        try { lido = JSON.parse(cru); } catch (e) { return; }
        const r = reescreve(lido, k);
        if (r.mudou) localStorage.setItem(k, JSON.stringify(r.v));
      });
      localStorage.setItem(marca, assinatura);
    } catch (e) { /* storage bloqueado: ignora */ }
  }
  // A coleção de cada jogo soma as cópias na colisão (ver remapIdsDeep).
  if (TEM_ID_MERGES) {
    reescreveGuardado(ID_MERGES_KEY, ID_MERGES_PREFIXOS.join(",") + "|" + Object.keys(ID_MERGES.c).length,
      ID_MERGES_PISTAS, (lido, k) => remapIdsDeep(lido, { somar: /-collection-v3$/.test(k) }));
  }

  // ── Versão renomeada de carta já publicada ────────────────────────────────
  // Coleção, desejos, custos, vendas, preço-alvo, pastas e listas guardam a
  // cópia pelo NOME da versão. Quando a lista de versões de uma carta muda, o
  // que estava no nome antigo fica órfão: entra no "Tenho N" da carta (que soma
  // tudo o que está guardado), some do resto (Coleção, valor, grade) e nenhuma
  // tela alcança pra tirar. Foi a PR忍-1-R do Naruto 2002: "Normal" até
  // 23/11/2026, "Foil" depois (só existe em foil). O Fernando tinha 3 no
  // Normal, marcou 3 no Foil quando elas sumiram da Coleção, e a carta passou
  // a dizer "Tenho 6" enquanto o resto do site dizia 3 (24/11).
  //
  // Esta tabela leva a versão antiga pra nova em todo store, como o ID_MERGES
  // faz com o id, no aparelho (uma vez) e no blob que vem da nuvem (sempre).
  // Diferença deliberada na colisão: quem JÁ tem cópia na versão nova fica com
  // ela, e a antiga sai, em vez de somar. A nova foi marcada depois que a
  // antiga tinha sumido de todas as telas: são as mesmas cartas, e somar
  // dobraria. Sem cópia na nova, a antiga só muda de nome e nada se perde.
  //
  // Entrada nova quando a curadoria ou um sync trocar a versão de carta já
  // publicada; o tests/variantes-renomeadas.test.mjs confere cada uma contra o
  // catálogo. Fica de fora o import de backup antigo (o de-para de id também
  // não passa por lá): versão que a carta não tem é descartada na importação.
  // Sem protótipo (`__proto__: null`): id ou versão vindo do dado guardado
  // ("constructor", "__proto__") não acha nada herdado na tabela.
  const VARIANTES_RENOMEADAS = { __proto__: null, "nrt-PRN-001R": { __proto__: null, Normal: "Foil" } };
  const VARIANTES_RENOMEADAS_KEY = "tcg-collector-variantes-v1";
  // Versão nova de (carta, versão); "" quando não mudou.
  function varianteRenomeada(cardId, variant) {
    const t = VARIANTES_RENOMEADAS[cardId];
    return (t && t[variant]) || "";
  }
  // Reescreve em profundidade sem saber o formato de cada store (a ideia do
  // remapIdsDeep). A versão aparece de quatro jeitos:
  //   { "<id>": { Normal: … } }    coleção, preço manual (versão é CHAVE)
  //   { "<id>": ["Normal"] }       desejos (lista de versões da carta)
  //   "<id>|Normal", "<id>|Normal|0"   custos, preço-alvo; vendas (por cópia)
  //   { cardId|id: "<id>", variant|v: "Normal" }   casa de pasta, item de
  //                                    lista, venda, slab, histórico de vendas
  // Na colisão vale o que já estava na versão nova (ver acima), em qualquer
  // ordem de chave. Devolve { v, mudou }.
  function remapVariantesDeep(valor) {
    let mudou = false;
    const troca = (id, versao) => {
      const nova = varianteRenomeada(id, versao);
      if (nova) mudou = true;
      return nova;
    };
    const composta = (s) => {
      const p = s.split("|");
      const nova = p[1] && troca(p[0], p[1]);
      return nova ? (p[1] = nova, p.join("|")) : "";
    };
    // `carta`: o objeto/lista é o conteúdo de uma carta renomeada, então as
    // chaves (ou os itens) dele SÃO versões. Id ou versão que não é texto não
    // casa com a tabela, então não precisa de checagem de tipo.
    const anda = (v, carta) => {
      if (typeof v === "string") return (carta ? troca(carta, v) : composta(v)) || v;
      if (!v || typeof v !== "object") return v;
      if (Array.isArray(v)) {
        const lista = v.map((x) => anda(x, carta));
        return carta ? [...new Set(lista)] : lista;
      }
      const out = {};
      for (const k of Object.keys(v)) {
        const nova = carta ? troca(carta, k) : composta(k);
        // Nome antigo não passa por cima do novo que já estava lá.
        if (nova && nova in out) continue;
        out[nova || k] = (/^v(ariant)?$/.test(k) && troca(v.cardId || v.id, v[k]))
          || anda(v[k], !carta && VARIANTES_RENOMEADAS[k] ? k : "");
      }
      return out;
    };
    return { v: anda(valor, ""), mudou };
  }
  // Uma vez por navegador, refeita quando a tabela muda.
  reescreveGuardado(VARIANTES_RENOMEADAS_KEY, JSON.stringify(VARIANTES_RENOMEADAS), Object.keys(VARIANTES_RENOMEADAS), remapVariantesDeep);

  // ── PWA (instalar na tela inicial) ────────────────────────────────────────
  // Captura o prompt de instalação cedo (Android/desktop disparam beforeinstall-
  // prompt). Guardamos pra um botão próprio no menu de conta. iOS não tem o
  // evento — lá mostramos a dica de "Compartilhar → Adicionar à Tela de Início".
  let deferredInstallPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    document.dispatchEvent(new CustomEvent("sleevu:installable"));
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    // Instalar o app é o sinal mais forte de "vou voltar" que o navegador dá —
    // o /admin compara a retenção de quem instalou com a de quem não.
    logEvento("pwa_install");
    document.dispatchEvent(new CustomEvent("sleevu:installable"));
  });
  function isIOSDevice() { return /iphone|ipad|ipod/i.test(navigator.userAgent || ""); }
  function isStandalonePWA() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  }
  // App das lojas (Capacitor, Android e iOS — docs/PLANO-ANALYTICS-3.md): a
  // ponte nativa existe desde o início da página, antes de qualquer script.
  function appNativo() {
    const C = window.Capacitor;
    return !!(C && C.isNativePlatform && C.isNativePlatform());
  }
  // Onde a medição vale: o site de produção e o app. O app roda em
  // capacitor://localhost (iOS) e https://localhost (Android), e a trava
  // antiga, só por host, deixaria o app inteiro sem um evento.
  function emProducao() { return /(^|\.)sleevu\.app$/i.test(location.hostname) || appNativo(); }
  // Mostra o botão quando dá pra instalar: tem o prompt (Android/desktop) ou é
  // iOS (dica manual) — e o app ainda não está instalado/aberto em standalone.
  function canInstallPWA() { return !isStandalonePWA() && (!!deferredInstallPrompt || isIOSDevice()); }

  // ── Primeiros passos (E3) ───────────────────────────────────────────────────
  // O checklist MORA no Dashboard, mas os passos ACONTECEM aqui — importar CSV
  // é um fluxo do shared. Só a marcação fica neste arquivo; quem desenha a
  // lista é o src/primeiros-passos.js, carregado só naquela página.
  const PASSOS_KEY = "tcg-primeiros-passos-v1";
  function marcaPasso(nome) {
    try {
      const d = JSON.parse(localStorage.getItem(PASSOS_KEY) || "{}") || {};
      if (d[nome]) return;
      d[nome] = 1;
      localStorage.setItem(PASSOS_KEY, JSON.stringify(d));
    } catch (e) { /* cota ou modo restrito: o passo só não fica marcado */ }
  }

  function createIdStore(storageKey, metaKey) {
    let ids = load();

    function load() {
      try {
        return new Set(JSON.parse(localStorage.getItem(storageKey) || "[]"));
      } catch (error) {
        return new Set();
      }
    }

    function save() {
      scheduleWrite(storageKey, () => JSON.stringify(Array.from(ids)));
      // Carimba o updatedAt (meta) pra o sync resolver por LWW — assim
      // desfavoritar também propaga (e não só somar, como na união).
      if (metaKey) scheduleWrite(metaKey, () => JSON.stringify({ updatedAt: Date.now() }));
    }

    return {
      has(id) {
        return ids.has(id);
      },
      get size() {
        return ids.size;
      },
      toggle(id) {
        if (ids.has(id)) {
          ids.delete(id);
        } else {
          ids.add(id);
        }
        save();
      },
      replace(newIds) {
        ids = new Set(newIds);
        save();
      },
      toArray() {
        return Array.from(ids);
      }
    };
  }

  function defaultVariant(card) {
    return (card && card.variants && card.variants[0]) || "Normal";
  }

  // Variantes de uma carta, NUNCA vazio. Existe porque `card.variants || [...]`
  // parece seguro e não é: array vazio é truthy, e o catálogo tem cartas com
  // `variants: []` (pop2-9, pop6-1…). Quem escrevia assim iterava zero variantes
  // e a carta sumia da conta — foi o que fez a Coleção mostrar um valor MENOR
  // que o Portfólio. A carta está guardada sob defaultVariant(), então é ele que
  // tem de aparecer aqui.
  function cardVariants(card) {
    return (card && card.variants && card.variants.length) ? card.variants : [defaultVariant(card)];
  }

  // FOIL ESPECIAL (Magic): o finishes do Scryfall só sabe dizer "foil", mas o
  // acabamento de verdade (Surge, Galaxy, Halo…) vive nos promo_types, que o
  // sync guarda em `card.treat`. A variante ARMAZENADA continua "Foil" — mudar a
  // chave órfanaria toda coleção já marcada (o import descarta variante que a
  // carta não conhece) — então a distinção é SÓ de exibição: onde a UI mostraria
  // "Foil", mostra o nome comercial. Preço já está certo por construção (cada
  // impressão surge é uma carta própria no catálogo, com `uf` próprio).
  // Nomes próprios de produto da WotC, iguais nos três idiomas — por isso não
  // passam pelo i18n. Lista fechada, medida no catálogo real (2026-08-14);
  // token novo do Scryfall cai no "Foil" comum até entrar aqui.
  const SPECIAL_FOILS = {
    surgefoil: "Surge Foil", galaxyfoil: "Galaxy Foil", halofoil: "Halo Foil",
    texturedfoil: "Textured Foil", textured: "Textured Foil", oilslick: "Oil Slick Foil",
    stepandcompleat: "Step-and-Compleat Foil", ripplefoil: "Ripple Foil",
    raisedfoil: "Raised Foil", silverfoil: "Silver Foil", gilded: "Gilded Foil",
    neonink: "Neon Ink", doublerainbow: "Double Rainbow Foil", rainbowfoil: "Rainbow Foil",
    manafoil: "Mana Foil", dragonscalefoil: "Dragonscale Foil", singularityfoil: "Singularity Foil",
    fracturefoil: "Fracture Foil", confettifoil: "Confetti Foil", invisibleink: "Invisible Ink",
    firstplacefoil: "First Place Foil", chocobotrackfoil: "Chocobo Track Foil",
    dazzlefoil: "Dazzle Foil", facetfoil: "Facet Foil", cosmicfoil: "Cosmic Foil"
  };
  // Carddass que grava o brilho como raridade ("Prism"): a versão padrão
  // dela se chama pelo acabamento (tabela no capsula.js, 2026-11-24). Página
  // sem o capsula.js mostra a chave, como antes.
  function variantDisplayLabel(card, variant) {
    const cap = window.TCGCapsula, acab = cap && cap.acabamentoDaRaridade(card, variant);
    if (acab) return acab;
    if (variant !== "Foil" || !card || !card.treat) return variant;
    for (const tok of String(card.treat).split(";")) {
      if (SPECIAL_FOILS[tok]) return SPECIAL_FOILS[tok];
    }
    return variant;
  }

  // Condições no padrão LigaPokémon (melhor -> pior). NM é o default ao adicionar.
  const CARD_CONDITIONS = ["M", "NM", "SP", "MP", "HP", "D"];
  const DEFAULT_CONDITION = "NM";

  // Chaves perigosas num arquivo importado: bloqueia prototype pollution ao usar
  // o cardId/variante (vindos de fonte não confiável) como chave de objeto.
  // Fica AQUI no topo, e não junto do importador de backup, porque o próprio
  // store da coleção usa a guarda no add() — um `const` definido depois cairia
  // na zona morta (TDZ) se algum caminho de boot chegasse antes.
  const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"]);
  function isUnsafeKey(key) {
    return UNSAFE_KEYS.has(key);
  }

  // Desconto padrão sobre o preço NM quando a condição não tem preço próprio
  // (aproximação usual do mercado; o valor exato sempre pode ser digitado).
  const CONDITION_MULTIPLIERS = { M: 1, NM: 1, SP: 0.85, MP: 0.7, HP: 0.5, D: 0.3 };

  // Coleção v3: cardId -> variante -> condição -> quantidade. Cada cópia é
  // distinguida por condição (para o futuro cálculo de valor do portfólio).
  // Migra do v2 (cardId -> variante -> quantidade; cópias viram NM) e do v1.
  //
  // UMA instância por chave, compartilhada por todo caller do mesmo jogo. Cada
  // instância mantém a coleção em MEMÓRIA e save() serializa essa cópia inteira
  // por cima da chave — duas instâncias vivas do mesmo jogo (a da página + a do
  // popover "+ Lista", por ex.) sobrescreviam em silêncio a escrita uma da
  // outra: o clique seguinte no tile regravava o blob sem a carta que o popover
  // tinha acabado de adicionar.
  const collectionStoreCache = new Map();
  function createCollectionStore(game) {
    const cacheKey = gameKey("collection-v3", game);
    let st = collectionStoreCache.get(cacheKey);
    if (!st) { st = buildCollectionStore(game); collectionStoreCache.set(cacheKey, st); }
    return st;
  }
  function buildCollectionStore(game) {
    const storageKey = gameKey("collection-v3", game);
    const metaKey = gameKey("collection-meta-v1", game);
    const v2Key = gameKey("collection-v2", game);
    const v1Key = gameKey("owned-v1", game);
    // Carta que NÃO existia passou a existir: gancho da Pokédex automática
    // (só no Pokémon — é o único jogo com Pokédex).
    const dexGame = game || ((window.SLEEVU && window.SLEEVU.game) || "pokemon");
    function passouATer(cardId) {
      if (dexGame === "pokemon") autoMarkDex(cardId);
      // Funil: conta CARTA NOVA, não incremento de quantidade — pôr a 2ª cópia
      // não é cadastro. Aqui, e não no `add`, porque o toggle da variante no
      // tile é o outro caminho por onde carta entra, e os dois passam por aqui.
      marcarCadastro();
      marcarPrimeiraCarta();
    }
    let collection = load();
    let initialized = collection !== null;
    if (!initialized) collection = {};
    // Timestamps por carta para o sync resolver exclusões (LWW + tombstone):
    // mod[id] = última vez que a carta passou a existir/foi editada; del[id] =
    // última vez que foi removida. Sem isso, o merge "máximo" ressuscitava cartas
    // apagadas em outro dispositivo. Ver mergeCollection.
    let meta = normalizeMeta(readObject(metaKey));

    function load() {
      try {
        const parsed = JSON.parse(localStorage.getItem(storageKey) || "null");
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
      } catch (error) {
        return null;
      }
    }

    function persistMeta() {
      scheduleWrite(metaKey, () => JSON.stringify(meta));
    }

    // Outra aba gravou nesta chave: remescla disco + memória com o MESMO merge
    // por carta do sync (LWW + tombstone), pra o próximo save não apagar o que
    // ela adicionou. Ver registerCrossTabStore.
    registerCrossTabStore(storageKey, () => {
      const disco = load();
      if (!disco) return false;
      const antes = JSON.stringify(collection);
      const r = mergeCollection(collection, meta, disco, normalizeMeta(readObject(metaKey)));
      collection = r.collection;
      meta = r.meta;
      initialized = true;
      return JSON.stringify(collection) !== antes;
    }, () => {
      // Gravação falhou: volta ao que está no disco (ver revertFailedWrites).
      const disco = load();
      collection = disco || {};
      initialized = disco !== null;
      meta = normalizeMeta(readObject(metaKey));
    });

    // Carimba o estado atual da carta: presente -> mod=agora; ausente -> del=agora.
    function stamp(cardId) {
      const now = Date.now();
      if (totalForCard(cardId) > 0) { meta.mod[cardId] = now; delete meta.del[cardId]; }
      else { meta.del[cardId] = now; delete meta.mod[cardId]; }
      persistMeta();
    }

    function save() {
      initialized = true;
      scheduleWrite(storageKey, () => JSON.stringify(collection));
    }

    function variantTotal(cardId, variant) {
      const conditions = collection[cardId] && collection[cardId][variant];
      if (!conditions) return 0;
      return Object.values(conditions).reduce((sum, qty) => sum + qty, 0);
    }

    function totalForCard(cardId) {
      const entry = collection[cardId];
      if (!entry) return 0;
      return Object.keys(entry).reduce((sum, variant) => sum + variantTotal(cardId, variant), 0);
    }

    function cleanup(cardId, variant) {
      const entry = collection[cardId];
      if (!entry) return;
      if (entry[variant] && Object.keys(entry[variant]).length === 0) delete entry[variant];
      if (Object.keys(entry).length === 0) delete collection[cardId];
    }

    return {
      // Migra v2/v1 para v3 uma única vez (cópias antigas entram como NM).
      migrateLegacy(getDefaultVariant) {
        if (initialized) return;
        const v2 = readObject(v2Key);
        if (v2) {
          Object.entries(v2).forEach(([cardId, variants]) => {
            Object.entries(variants).forEach(([variant, qty]) => {
              const quantity = Math.floor(Number(qty));
              if (quantity > 0) {
                collection[cardId] = collection[cardId] || {};
                collection[cardId][variant] = { [DEFAULT_CONDITION]: quantity };
              }
            });
          });
        } else {
          let legacyIds = [];
          try {
            legacyIds = JSON.parse(localStorage.getItem(v1Key) || "[]");
          } catch (error) {
            legacyIds = [];
          }
          if (Array.isArray(legacyIds)) {
            legacyIds.forEach((cardId) => {
              collection[cardId] = { [getDefaultVariant(cardId)]: { [DEFAULT_CONDITION]: 1 } };
            });
          }
        }
        const now = Date.now();
        Object.keys(collection).forEach((id) => { meta.mod[id] = now; });
        persistMeta();
        save();
      },
      has(cardId) {
        return totalForCard(cardId) > 0;
      },
      get size() {
        return Object.keys(collection).filter((cardId) => totalForCard(cardId) > 0).length;
      },
      getQuantity(cardId, variant, condition) {
        return (collection[cardId] && collection[cardId][variant] && collection[cardId][variant][condition]) || 0;
      },
      variantTotal,
      totalForCard,
      totalQuantity() {
        return Object.keys(collection).reduce((sum, cardId) => sum + totalForCard(cardId), 0);
      },
      // Detalhamento por condição de uma variante: [{ condition, quantity }].
      conditionBreakdown(cardId, variant) {
        const conditions = (collection[cardId] && collection[cardId][variant]) || {};
        return CARD_CONDITIONS
          .filter((condition) => conditions[condition] > 0)
          .map((condition) => ({ condition, quantity: conditions[condition] }));
      },
      add(cardId, variant, condition, delta) {
        // Rede de segurança pra qualquer chamador (importadores leem id de
        // arquivo): sem isso, collection["__proto__"] resolveria pro
        // Object.prototype e a gravação vazaria pra toda a sessão.
        if (isUnsafeKey(cardId)) return;
        const tinha = totalForCard(cardId) > 0;
        const entry = collection[cardId] || (collection[cardId] = {});
        const conditions = entry[variant] || (entry[variant] = {});
        const quantity = Math.max(0, (conditions[condition] || 0) + delta);
        if (quantity > 0) {
          conditions[condition] = quantity;
        } else {
          delete conditions[condition];
        }
        cleanup(cardId, variant);
        stamp(cardId);
        save();
        if (!tinha && totalForCard(cardId) > 0) passouATer(cardId);
      },
      // Liga/desliga a variante inteira a partir do tile: adiciona 1 NM se vazia,
      // ou remove todas as condições daquela variante.
      toggleVariant(cardId, variant) {
        const tinha = totalForCard(cardId) > 0;
        if (variantTotal(cardId, variant) > 0) {
          if (collection[cardId]) delete collection[cardId][variant];
          cleanup(cardId, variant);
        } else {
          collection[cardId] = collection[cardId] || {};
          collection[cardId][variant] = { [DEFAULT_CONDITION]: 1 };
        }
        stamp(cardId);
        save();
        if (!tinha && totalForCard(cardId) > 0) passouATer(cardId);
      },
      toggle(card) {
        const tinha = this.has(card.id);
        if (tinha) {
          delete collection[card.id];
        } else {
          collection[card.id] = { [defaultVariant(card)]: { [DEFAULT_CONDITION]: 1 } };
        }
        stamp(card.id);
        save();
        if (!tinha) passouATer(card.id);
      },
      replace(newCollection) {
        collection = newCollection && typeof newCollection === "object" ? newCollection : {};
        // Importação/restauração: tudo que veio passa a existir "agora" (zera
        // tombstones antigos pra não reapagar o que o usuário acabou de importar).
        const now = Date.now();
        meta = { mod: {}, del: {} };
        Object.keys(collection).forEach((id) => { meta.mod[id] = now; });
        persistMeta();
        save();
      },
      toObject() {
        return collection;
      },
      // Ids referenciados (v3, ou legados v2/v1) sem disparar a migração. Usado
      // para a carga direcionada de catálogo antes de ter o catálogo em mãos.
      knownCardIds() {
        if (Object.keys(collection).length) return Object.keys(collection);
        const v2 = readObject(v2Key);
        if (v2) return Object.keys(v2);
        try {
          const v1 = JSON.parse(localStorage.getItem(v1Key) || "[]");
          return Array.isArray(v1) ? v1 : [];
        } catch (error) {
          return [];
        }
      }
    };
  }

  function readObject(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "null");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch (error) {
      return null;
    }
  }

  // Meta de sync ({ mod: {id: ts}, del: {id: ts} }): garante o formato.
  function normalizeMeta(raw) {
    const m = raw && typeof raw === "object" ? raw : {};
    return {
      mod: m.mod && typeof m.mod === "object" && !Array.isArray(m.mod) ? m.mod : {},
      del: m.del && typeof m.del === "object" && !Array.isArray(m.del) ? m.del : {}
    };
  }

  function createFavoritesStore() {
    return createIdStore("tcg-collector-favorites-v1", "tcg-collector-favorites-meta-v1");
  }

  // Pokédex "já tenho": dexIds (string) que a pessoa marcou como capturados
  // SEM registrar carta nenhuma — é a Pokédex como checklist, não como coleção.
  // Global (a Pokédex é só do Pokémon) e sincronizado como os favoritos: lista
  // de ids + updatedAt pra LWW (ver SYNC_KEYS.dexOwned e mergeData).
  // UMA instância (como a coleção/wishlist): o auto-marcar ao adicionar carta
  // roda no núcleo enquanto a página segura o store dela, e save() grava a
  // memória inteira por cima da chave — duas instâncias se apagariam.
  let dexOwnedStoreCache = null;
  function createDexOwnedStore() {
    if (!dexOwnedStoreCache) dexOwnedStoreCache = createIdStore("tcg-collector-dex-owned-v1", "tcg-collector-dex-owned-meta-v1");
    return dexOwnedStoreCache;
  }
  // Progressão da Pokédex (Pokémon capturados = marcados OU com carta), calculada
  // pela página da Pokédex — a única que tem o índice por espécie — e guardada
  // aqui pro Hub, pras medalhas e pro perfil público lerem sem catálogo. É
  // cache de primeiro paint, como o cookie do Portfólio: quem lê trata como
  // "última vez que a Pokédex foi aberta". { c, t, gen: { "1": { c, t } }, ts }
  const DEX_PROGRESS_KEY = "tcg-pokedex-progress-v1";
  function readDexProgress() {
    try {
      const p = JSON.parse(localStorage.getItem(DEX_PROGRESS_KEY) || "null");
      return p && Number.isFinite(p.c) && Number.isFinite(p.t) && p.t > 0 ? p : null;
    } catch (e) { return null; }
  }
  function writeDexProgress(p) {
    try { localStorage.setItem(DEX_PROGRESS_KEY, JSON.stringify(Object.assign({}, p, { ts: Date.now() }))); } catch (e) { /* cache: pode falhar */ }
  }
  // Pokédex "já tenho" AUTOMÁTICO (Configurações, desligado por padrão): quando
  // uma carta de Pokémon passa a existir na coleção, o dexId dela entra na
  // checklist — e fica lá mesmo se a carta sair depois. Sem a opção, a carta
  // já conta como captura no cálculo da Pokédex, só não grava o dexId. O dexId
  // sai da fatia indexes-pokedex (cardIds por espécie), que a página pode já
  // ter carregado; senão baixa uma vez por sessão.
  const DEX_AUTOMARK_KEY = "tcg-dex-automark";
  function dexAutoMarkEnabled() {
    try { return localStorage.getItem(DEX_AUTOMARK_KEY) === "on"; } catch (e) { return false; }
  }
  function setDexAutoMark(on) {
    try { localStorage.setItem(DEX_AUTOMARK_KEY, on ? "on" : "off"); } catch (e) { /* ignora */ }
  }
  let dexByCardId = null;
  function autoMarkDex(cardId) {
    if (!dexAutoMarkEnabled()) return;
    const map = dexByCardId
      ? Promise.resolve(dexByCardId)
      : loadIndexSlice("pokedex").then((groups) => {
        dexByCardId = new Map();
        (groups || []).forEach((g) => {
          const dexId = String(Math.trunc(Number(g.dexId)) || 0);
          (g.cardIds || []).forEach((id) => dexByCardId.set(id, dexId));
        });
        return dexByCardId;
      });
    map.then((m) => {
      const dexId = m.get(cardId);
      if (!dexId || dexId === "0") return;
      const store = createDexOwnedStore();
      if (store.has(dexId)) return;
      store.toggle(dexId);
      // A página redesenha o que mostra desse Pokémon (card, herói, resumo).
      try { document.dispatchEvent(new CustomEvent("sleevu:dex-marked", { detail: { dexId } })); } catch (e) { /* sem DOM */ }
    }).catch(() => { /* índice indisponível: fica sem marcar */ });
  }

  // Lista "Eu quero": cardId -> [variantes desejadas]. Sem condição nem
  // quantidade — é só uma lista de desejos por variante, guardada à parte da
  // coleção. Quando a carta passa a ser possuída, ela sai daqui ("comprei!").
  //
  // UMA instância por chave, pela mesma razão da coleção (ver
  // collectionStoreCache): a paleta Ctrl+K cria store próprio por jogo enquanto
  // a página mantém o dela, e save() serializa a memória inteira por cima da
  // chave — marcar "quero" pela paleta e tocar o coração de um tile em seguida
  // apagava a entrada recém-criada (aqui e, no push seguinte, na nuvem).
  const wishlistStoreCache = new Map();
  function createWishlistStore(game) {
    const cacheKey = gameKey("wishlist-v1", game);
    let st = wishlistStoreCache.get(cacheKey);
    if (!st) { st = buildWishlistStore(game); wishlistStoreCache.set(cacheKey, st); }
    return st;
  }
  function buildWishlistStore(game) {
    const storageKey = gameKey("wishlist-v1", game);
    const metaKey = gameKey("wishlist-meta-v1", game);
    let wishlist = readObject(storageKey) || {};
    // Mesma meta de sync da coleção (mod/del por carta) — ver mergeWishlist.
    let meta = normalizeMeta(readObject(metaKey));

    function save() {
      scheduleWrite(storageKey, () => JSON.stringify(wishlist));
    }
    function persistMeta() {
      scheduleWrite(metaKey, () => JSON.stringify(meta));
    }

    // Mesma proteção multi-aba da coleção (ver registerCrossTabStore).
    registerCrossTabStore(storageKey, () => {
      const disco = readObject(storageKey);
      if (!disco) return false;
      const antes = JSON.stringify(wishlist);
      const r = mergeWishlist(wishlist, meta, disco, normalizeMeta(readObject(metaKey)));
      wishlist = r.wishlist;
      meta = r.meta;
      return JSON.stringify(wishlist) !== antes;
    }, () => {
      wishlist = readObject(storageKey) || {};
      meta = normalizeMeta(readObject(metaKey));
    });

    function stamp(cardId) {
      const now = Date.now();
      if (variantsOf(cardId).length > 0) { meta.mod[cardId] = now; delete meta.del[cardId]; }
      else { meta.del[cardId] = now; delete meta.mod[cardId]; }
      persistMeta();
    }
    function variantsOf(cardId) {
      const list = wishlist[cardId];
      return Array.isArray(list) ? list : [];
    }
    function setVariants(cardId, list) {
      if (list.length) wishlist[cardId] = list;
      else delete wishlist[cardId];
    }

    return {
      has(cardId, variant) {
        return variantsOf(cardId).includes(variant);
      },
      hasCard(cardId) {
        return variantsOf(cardId).length > 0;
      },
      variants: variantsOf,
      get size() {
        return Object.keys(wishlist).filter((id) => variantsOf(id).length > 0).length;
      },
      toggle(cardId, variant) {
        const list = variantsOf(cardId).slice();
        const idx = list.indexOf(variant);
        if (idx >= 0) list.splice(idx, 1);
        else list.push(variant);
        setVariants(cardId, list);
        stamp(cardId);
        save();
        return list.includes(variant);
      },
      remove(cardId, variant) {
        setVariants(cardId, variantsOf(cardId).filter((entry) => entry !== variant));
        stamp(cardId);
        save();
      },
      replace(next) {
        wishlist = next && typeof next === "object" && !Array.isArray(next) ? next : {};
        const now = Date.now();
        meta = { mod: {}, del: {} };
        Object.keys(wishlist).forEach((id) => { meta.mod[id] = now; });
        persistMeta();
        save();
      },
      toObject() {
        return wishlist;
      },
      // Ids desejados (para a carga direcionada de catálogo).
      knownCardIds() {
        return Object.keys(wishlist);
      }
    };
  }

  // Preços BR por carta/variante: cardId -> variante -> { prices: { NM: 12.5 },
  // source: "manual", updatedAt: ISO }. Valores em R$. A fonte fica registrada
  // para o futuro preenchimento automático (worker LigaBRA/Liga) — que grava
  // nos mesmos campos e continua editável.
  function createPriceStore(game) {
    const storageKey = gameKey("prices-v1", game);
    let prices = readObject(storageKey) || {};

    function save() {
      scheduleWrite(storageKey, () => JSON.stringify(prices));
    }
    function entryOf(cardId, variant) {
      return (prices[cardId] && prices[cardId][variant]) || null;
    }

    return {
      entry: entryOf,
      getPrice(cardId, variant, condition) {
        const entry = entryOf(cardId, variant);
        return (entry && entry.prices && entry.prices[condition]) || 0;
      },
      // Valor de uma cópia: preço exato da condição se existir, senão estima a
      // partir do NM com o desconto padrão. { value, estimated }.
      valueFor(cardId, variant, condition) {
        const entry = entryOf(cardId, variant);
        if (!entry || !entry.prices) return { value: 0, estimated: false };
        const exact = entry.prices[condition];
        if (exact > 0) return { value: exact, estimated: false };
        const nm = entry.prices[DEFAULT_CONDITION];
        if (nm > 0) return { value: nm * (CONDITION_MULTIPLIERS[condition] || 1), estimated: true };
        return { value: 0, estimated: false };
      },
      setPrice(cardId, variant, condition, value, source) {
        const amount = Number(value);
        const card = prices[cardId] || (prices[cardId] = {});
        const entry = card[variant] || (card[variant] = { prices: {}, source: source || "manual", updatedAt: "" });
        // `at` = carimbo POR CONDIÇÃO, com hora (ISO completo). O `updatedAt` da
        // entrada é só a DATA (é o que a UI mostra em "atualizado em") e por isso
        // não desempata edições do mesmo dia em dois aparelhos: o sync ficava com
        // um lado e descartava o outro em silêncio. O merge (mergePrices) decide
        // condição a condição por este mapa; entrada antiga sem `at` cai no
        // updatedAt de sempre. Apagar um preço MANTÉM o carimbo (tombstone):
        // sem ele, a exclusão feita aqui ressuscitava do outro aparelho.
        const at = entry.at || (entry.at = {});
        if (amount > 0) {
          entry.prices[condition] = Math.round(amount * 100) / 100;
        } else {
          delete entry.prices[condition];
        }
        at[condition] = new Date().toISOString();
        entry.source = source || "manual";
        entry.updatedAt = new Date().toISOString().slice(0, 10);
        save();
        // Preço da Comunidade: só o que a PESSOA digitou (source manual) e só
        // valor positivo — apagar não é opinião de preço. Preço vindo de fonte
        // automática (ppt/auto) não entra: o agregado é da comunidade, e somar
        // o que já veio de fora seria contar a mesma fonte duas vezes.
        if ((source || "manual") === "manual" && amount > 0) {
          contributePrice({ game, cardId, variant, cond: condition, kind: "listed", valueBrl: amount });
        }
      },
      replace(next) {
        prices = next && typeof next === "object" && !Array.isArray(next) ? next : {};
        save();
      },
      toObject() {
        return prices;
      }
    };
  }

  // ---------------------------------------------------------------------------
  // LISTAS — coleções nomeadas de cartas (sucessoras das tags). Ver docs/LISTAS.md.
  //
  // GLOBAL (cross-game): uma lista só, cada lista carrega o próprio `game` — o
  // mesmo desenho dos decks e dos binders. O store vive AQUI (e não na página)
  // de propósito: o botão de lista do tile e o bloco do popup do card são de
  // shared.js, e foi justamente ter o store das tags dentro de collection.js que
  // obrigou a uma segunda leitura do mesmo blob (readTagsData) — duas
  // implementações que podiam divergir.
  //
  // Instância ÚNICA por página (ao contrário de collection/wishlist, que são por
  // jogo): o popover do tile e a página de listas precisam enxergar a mesma
  // memória, senão um sobrescreve o outro no próximo save.
  //
  // Entrada = { id, v, q, c, at }: variante, quantidade e condição. `v` nulo é
  // "marcador" — a carta está na lista sem dizer qual versão. É o que a migração
  // das tags produz (tag não tinha variante), e um marcador casa com qualquer
  // variante perguntada.
  // ---------------------------------------------------------------------------
  // Uma constante só pra chave (o SYNC_KEYS lá embaixo aponta pra ela): a das
  // tags acabou literal em quatro arquivos, e renomear virou caça ao tesouro.
  const LISTS_KEY = "tcg-collector-lists-all-v1";
  const TAGS_KEY = "tcg-collector-collection-tags-v1";  // legado, lido pela migração
  const LIST_LIMIT = 100;          // tetos de sanidade: o blob divide 5MB com o resto
  const LIST_ENTRIES_LIMIT = 5000;
  const LIST_NAME_MAX = 40;

  function entryKey(cardId, variant) {
    return String(cardId) + "|" + (variant == null ? "" : String(variant));
  }

  // Migração TAGS -> LISTAS (por navegador). Uma tag vira uma lista
  // VINCULADA (a tag marcava carta que a pessoa tem) com entradas MARCADORAS:
  // `v`/`q` nulos, porque tag não tinha versão nem quantidade — inventar "1
  // cópia Normal NM" seria fabricar dado de coleção que ninguém digitou.
  //
  // O blob de tags NÃO é apagado: um device que ainda não atualizou continua
  // lendo dele, e o merge do sync não pode ver a chave sumir. Ele simplesmente
  // congela; a limpeza fica pra quando a feature tiver rodado alguns ciclos.
  // Idempotente: `fromTag` marca o que já veio, então rodar de novo não duplica.
  //
  // INCREMENTAL: a UI nova não grava mais tags (os escritores foram removidos),
  // mas um device com app-shell antigo em CACHE continua gravando no blob
  // legado — e o assign sincroniza. Cada passada também puxa assigns NOVOS de
  // tags já migradas pra lista correspondente; sem isso a escrita do device
  // antigo não aparecia em lugar nenhum (nem na Lista, nem no perfil — o
  // readTagsData pula tags migradas de propósito). Remoção NÃO propaga: apagar
  // no device antigo vs. ter editado a lista aqui é ambíguo, e perder entrada
  // por engano é pior do que sobrar um marcador.
  // O fast-path por updatedAt (chave local, fora do sync) evita re-diffar em
  // toda leitura — o diff só roda quando o blob de tags realmente mudou.
  const TAGS_SEEN_KEY = "tcg-collector-tags-migrated-seen-v1";
  function migrateTagsToLists(data) {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(TAGS_KEY) || "null"); } catch (e) { return false; }
    const tags = raw && Array.isArray(raw.tags) ? raw.tags : [];
    if (!tags.length) return false;
    const stamp = String(Number(raw.updatedAt) || 0);
    let seen = null;
    try { seen = localStorage.getItem(TAGS_SEEN_KEY); } catch (e) { /* sem fast-path */ }
    if (seen === stamp) return false;
    const assign = (raw.assign && typeof raw.assign === "object") ? raw.assign : {};
    const porTag = new Map(data.lists.filter((l) => l.fromTag).map((l) => [l.fromTag, l]));
    // Uma lista apagada de propósito não volta: o tombstone é a memória disso.
    const apagadas = new Set(Object.keys(data.deleted || {}));
    // Jogo de uma carta SEM catálogo carregado: os blobs de coleção locais
    // sabem (tag marcava carta que a pessoa tem). Prefixo de id não serve —
    // Pokémon (base1-4) e Lorcana (1-1) são ambos sem prefixo. Falhou = null,
    // e o editor de listas trata null buscando via borda (game=all).
    const gameOfLocal = (cardId) => GAME_SLUGS.find((g) => createCollectionStore(g).has(cardId)) || null;
    const deriveGame = (entries) => {
      let game = null;
      for (const e of entries) {
        const g = gameOfLocal(e.id);
        if (!g) continue;
        if (game && game !== g) return null; // mista de verdade: fica sem jogo
        game = g;
      }
      return game;
    };
    let mudou = false;
    tags.forEach((tg) => {
      if (!tg || !tg.id) return;
      const querEntradas = Object.keys(assign)
        .filter((cardId) => (assign[cardId] || []).includes(tg.id))
        .map((cardId) => ({ id: cardId, v: null, q: null, c: null, at: 0 }));
      const lista = porTag.get(tg.id);
      if (lista) {
        // Já migrada: só entra o que a lista ainda não tem (por id — carta
        // presente com variante concreta não ganha marcador duplicado).
        const temIds = new Set(lista.entries.map((e) => e.id));
        const novos = querEntradas.filter((e) => !temIds.has(e.id));
        if (novos.length && lista.entries.length + novos.length <= LIST_ENTRIES_LIMIT) {
          lista.entries = lista.entries.concat(novos);
          lista.updatedAt = Date.now();
          mudou = true;
        }
        return;
      }
      const id = "ls_t_" + String(tg.id).replace(/^t_/, "");
      if (apagadas.has(id)) return;
      data.lists.push({
        id: id,
        name: String(tg.name || "").slice(0, LIST_NAME_MAX),
        color: safeColor(tg.color) || "#3b6fe0",
        game: deriveGame(querEntradas), // tag de um jogo só ganha o jogo; mista fica null
        set: null,
        linked: true,
        entries: querEntradas,
        fromTag: tg.id,
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
      mudou = true;
    });
    // Reparo das listas migradas ANTES do carimbo de jogo (nasciam com null e
    // o editor assumia jogo de verdade — chegou a gravar coleção do jogo da
    // sessão). Idempotente: quem ganhou jogo não volta aqui.
    data.lists.forEach((l) => {
      if (!l.fromTag || l.game || !l.entries.length) return;
      const g = deriveGame(l.entries);
      if (g) { l.game = g; l.updatedAt = Date.now(); mudou = true; }
    });
    try { localStorage.setItem(TAGS_SEEN_KEY, stamp); } catch (e) { /* sem fast-path, segue */ }
    return mudou;
  }

  let listsCache = null;
  function readLists() {
    if (listsCache) return listsCache;
    let parsed = null;
    try { parsed = JSON.parse(localStorage.getItem(LISTS_KEY) || "null"); } catch (e) { /* corrompido: começa limpo */ }
    if (parsed && typeof parsed === "object" && Array.isArray(parsed.lists)) {
      if (!parsed.deleted || typeof parsed.deleted !== "object") parsed.deleted = {};
      parsed.lists.forEach((l) => { if (!Array.isArray(l.entries)) l.entries = []; });
      listsCache = parsed;
    } else {
      listsCache = { lists: [], deleted: {} };
    }
    if (migrateTagsToLists(listsCache)) {
      try {
        localStorage.setItem(LISTS_KEY, JSON.stringify(listsCache));
        marcaSuja(LISTS_KEY); // escrita direta: o que a migração puxou precisa subir no sync
      } catch (e) { /* cota: fica só em memória */ }
    }
    return listsCache;
  }

  function createListStore() {
    const data = readLists();

    function save() {
      scheduleWrite(LISTS_KEY, () => JSON.stringify(data));
    }
    // Escrita SÍNCRONA, pras operações que o usuário pode desfazer. O toast de
    // desfazer restaura um snapshot do localStorage; com a escrita adiada, o
    // flush pendente disparava DEPOIS do restore e regravava o estado já
    // desfeito por cima — a lista "voltava" e sumia de novo no reload.
    function saveNow() {
      pendingWrites.delete(LISTS_KEY);
      marcaSuja(LISTS_KEY);
      try { localStorage.setItem(LISTS_KEY, JSON.stringify(data)); } catch (e) { notifyStorageFull(); }
    }
    function touch(list) {
      if (!list) return;
      list.updatedAt = Date.now();
      save();
    }
    function newId() {
      return "ls_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    }
    function get(id) {
      return data.lists.find((l) => l.id === id) || null;
    }
    function entriesOf(listId) {
      const l = get(listId);
      return l ? l.entries : [];
    }
    function findEntry(list, cardId, variant) {
      const k = entryKey(cardId, variant);
      return list.entries.find((e) => entryKey(e.id, e.v) === k) || null;
    }

    return {
      LIST_LIMIT,
      LIST_ENTRIES_LIMIT,
      STORAGE_KEY: LISTS_KEY,   // pro snapshot do desfazer, sem repetir a literal
      list() { return data.lists; },
      get,
      entriesOf,
      any() { return data.lists.length > 0; },
      atLimit() { return data.lists.length >= LIST_LIMIT; },

      // `linked`: cada carta adicionada entra TAMBÉM na coleção do jogo. Quem
      // orquestra isso é a UI (a coleção é por jogo, este store é global) — aqui
      // fica só a intenção registrada.
      create(opts) {
        if (data.lists.length >= LIST_LIMIT) return null;
        const o = opts || {};
        const list = {
          id: newId(),
          name: String(o.name || "").trim().slice(0, LIST_NAME_MAX),
          color: safeColor(o.color) || "#3b6fe0",
          game: o.game || null,
          // NOME do set (não id): é o que o índice indexes-sets.json traz, e o
          // que a página de set usa na URL (detail.html?type=set&name=).
          set: o.set || null,
          linked: !!o.linked,
          entries: [],
          createdAt: Date.now(),
          updatedAt: Date.now()
        };
        if (o.fromTag) list.fromTag = o.fromTag;
        data.lists.unshift(list);
        save();
        return list;
      },
      rename(id, name) {
        const l = get(id);
        if (!l) return;
        l.name = String(name || "").trim().slice(0, LIST_NAME_MAX);
        touch(l);
      },
      setColor(id, color) {
        const l = get(id);
        if (!l) return;
        l.color = safeColor(color) || l.color;
        touch(l);
      },
      setLinked(id, linked) {
        const l = get(id);
        if (!l) return;
        l.linked = !!linked;
        touch(l);
      },
      // Exclusão deixa tombstone: sem ele, a lista apagada no celular volta do PC
      // no próximo merge (a união por id não distingue "não existe" de "apagada").
      remove(id) {
        const i = data.lists.findIndex((l) => l.id === id);
        if (i < 0) return null;
        const [gone] = data.lists.splice(i, 1);
        data.deleted[id] = Date.now();
        saveNow();
        return gone;
      },

      // Soma `q` quando o par (carta, variante) já está na lista. Devolve a
      // entrada resultante, ou null se a lista não existe / estourou o teto.
      addEntry(listId, cardId, opts) {
        const l = get(listId);
        if (!l || !cardId) return null;
        const o = opts || {};
        const variant = o.v == null ? null : String(o.v);
        const qty = o.q == null ? 1 : Math.max(1, Math.round(Number(o.q) || 1));
        const found = findEntry(l, cardId, variant);
        if (found) {
          found.q = (found.q == null ? 1 : found.q) + qty;
          if (o.c) found.c = o.c;
          touch(l);
          return found;
        }
        if (l.entries.length >= LIST_ENTRIES_LIMIT) return null;
        const entry = {
          id: String(cardId),
          v: variant,
          q: qty,
          c: o.c || DEFAULT_CONDITION,
          at: Date.now()
        };
        l.entries.push(entry);
        touch(l);
        return entry;
      },
      setEntryQty(listId, cardId, variant, qty) {
        const l = get(listId);
        if (!l) return;
        const found = findEntry(l, cardId, variant);
        if (!found) return;
        const n = Math.round(Number(qty) || 0);
        if (n <= 0) l.entries.splice(l.entries.indexOf(found), 1);
        else found.q = n;
        touch(l);
      },
      setEntryCondition(listId, cardId, variant, condition) {
        const l = get(listId);
        if (!l) return;
        const found = findEntry(l, cardId, variant);
        if (!found || !CARD_CONDITIONS.includes(condition)) return;
        found.c = condition;
        touch(l);
      },
      removeEntry(listId, cardId, variant) {
        const l = get(listId);
        if (!l) return;
        const found = findEntry(l, cardId, variant);
        if (!found) return;
        l.entries.splice(l.entries.indexOf(found), 1);
        touch(l);
      },
      entry(listId, cardId, variant) {
        const l = get(listId);
        return l ? findEntry(l, cardId, variant) : null;
      },
      // Uma variante nula na LISTA (marcador vindo das tags) casa com qualquer
      // variante perguntada — senão a carta marcada por tag apareceria "fora" da
      // própria lista no popover do tile.
      has(listId, cardId, variant) {
        const l = get(listId);
        if (!l) return false;
        if (findEntry(l, cardId, variant)) return true;
        // Pergunta SEM variante (tile agrupado): "a carta está na lista?" —
        // QUALQUER entrada dela conta, não só o marcador de v nulo. Sem isso,
        // a carta guardada como Foil aparecia desmarcada no popover agrupado e
        // o clique criava um marcador duplicado (countOf passava a contar 2).
        if (variant == null) return l.entries.some((e) => e.id === String(cardId));
        return !!findEntry(l, cardId, null);
      },
      // Toggle do popover: liga/desliga o par na lista. Devolve true se ficou.
      toggleEntry(listId, cardId, opts) {
        const l = get(listId);
        if (!l) return false;
        const o = opts || {};
        const variant = o.v == null ? null : String(o.v);
        if (variant == null) {
          // Toggle SEM variante (tile agrupado) opera no nível da CARTA, o
          // mesmo nível da pergunta do has(): desmarcar remove TODAS as
          // entradas dela — é o que o checkbox afirma — e marcar cria o
          // marcador. Antes, só o marcador exato era visto: a carta guardada
          // como Foil ganhava um segundo registro em vez de ser desmarcada.
          const cid = String(cardId);
          if (l.entries.some((e) => e.id === cid)) {
            l.entries = l.entries.filter((e) => e.id !== cid);
            touch(l);
            return false;
          }
          return !!this.addEntry(listId, cardId, o);
        }
        if (findEntry(l, cardId, variant)) { this.removeEntry(listId, cardId, variant); return false; }
        // Desmarcar uma carta que entrou como marcador (v nulo) também precisa
        // funcionar quando o clique vem de um tile com variante.
        if (findEntry(l, cardId, null)) { this.removeEntry(listId, cardId, null); return false; }
        return !!this.addEntry(listId, cardId, o);
      },
      // Ids das listas que contêm a carta (para o popover marcar os checks).
      listsWith(cardId, variant) {
        // Uma passada só, sem get() por lista — has() re-acha a lista pelo id
        // e isto virava O(listas²) com alocação de string por entrada a CADA
        // abertura do popover "+ Lista". Mesma semântica do has(): sem
        // variante = nível da carta; com variante = par exato ou marcador.
        const cid = String(cardId);
        const v = variant == null ? null : String(variant);
        return data.lists
          .filter((l) => l.entries.some((e) => e.id === cid && (v == null || e.v == null || String(e.v) === v)))
          .map((l) => l.id);
      },
      // Total de CÓPIAS da lista (marcador conta 1). O nº de linhas é entries.length.
      countOf(listId) {
        return entriesOf(listId).reduce((s, e) => s + (e.q == null ? 1 : e.q), 0);
      },
      cardIdsOf(listId) {
        return [...new Set(entriesOf(listId).map((e) => e.id))];
      },
      // Import de backup / restore. Aceita o blob inteiro { lists, deleted }.
      replace(next) {
        const ok = next && typeof next === "object" && Array.isArray(next.lists);
        data.lists = ok ? next.lists : [];
        data.deleted = (ok && next.deleted && typeof next.deleted === "object") ? next.deleted : {};
        data.lists.forEach((l) => { if (!Array.isArray(l.entries)) l.entries = []; });
        save();
      },
      toObject() { return data; }
    };
  }

  // ---------------------------------------------------------------------------
  // Idioma do site: controla os textos da interface e o idioma das imagens das
  // cartas (assets da TCGdex levam o idioma na URL; se a imagem não existir no
  // idioma escolhido, um onerror volta para a URL original do catálogo).
  // ---------------------------------------------------------------------------
  // Idiomas do navegador na ordem de preferência: é a mesma lista que o
  // theme.js varre pra escolher o idioma da interface, e daqui sai a REGIÃO
  // (2026-11-28). O texto em espanhol serve a América Latina inteira (a
  // tradução evita regionalismos de propósito), mas número e data seguem o
  // costume de cada país: es-MX escreve 1,234.56 e es-AR/es-ES, 1.234,56.
  const navTags = [].concat(Array.from(navigator.languages || []), navigator.language || "");
  const navTag = (re) => navTags.find((c) => re.test(c)) || "";
  const UI_LANGUAGES = [
    { code: "pt", label: "Português (BR)", htmlLang: "pt-BR", locale: "pt-BR" },
    { code: "en", label: "English", htmlLang: "en", locale: "en-US" },
    // Locale de FORMATO (datas/números) = o 1º "es-XX" do navegador; "es" puro,
    // "es-ES" e quem não tem espanhol na lista (escolheu o idioma na mão) ficam
    // em es-ES. Tag que o Intl recusa também cai em es-ES, senão o shared.js
    // inteiro morreria no MONEY_DEC. Data e número saem do MESMO getLocale().
    { code: "es", label: "Español", htmlLang: "es", locale: (function () {
      try { return Intl.NumberFormat.supportedLocalesOf(navTag(/^es-/i))[0] || "es-ES"; } catch (e) { return "es-ES"; }
    })() }
  ];
  const languageStorageKey = "tcg-collector-ui-lang-v1";
  const currentLanguage = (function () {
    const saved = localStorage.getItem(languageStorageKey);
    if (UI_LANGUAGES.some((entry) => entry.code === saved)) return saved; // escolha explícita vence
    // Sem escolha: usa o idioma que o theme.js já resolveu do navegador (a
    // detecção mora lá porque precisa rodar antes da 1ª pintura, pro <html lang>
    // nascer certo). Aqui só se reaproveita — uma lógica só, um lugar só.
    // Sem nada, o português: só acontece se o theme.js não rodou (no site ele
    // sempre põe o SLEEVU_LANG antes, e é lá que mora o padrão do site, o
    // inglês desde 2026-12-04). Fica pt porque é o idioma em que a conta de
    // preço (BRL) e os testes dela rodam este arquivo sozinho.
    const detected = window.SLEEVU_LANG;
    return UI_LANGUAGES.some((entry) => entry.code === detected) ? detected : "pt";
  })();
  const currentLanguageMeta = UI_LANGUAGES.find((entry) => entry.code === currentLanguage);

  // Idioma das CARTAS (separado do idioma da interface). "all" = todas; ou um
  // código de idioma de carta (pt/en/ja/zh). É o eixo padrão das listas e do
  // progresso. "zh" é o CHINÊS ÚNICO do site: cobre zh-cn (simplificado, o
  // padrão/principal) e zh-tw (tradicional, fundido dentro dele) — decisão de
  // produto: um só Chinês, com o simplificado na frente.
  const CARD_LANGUAGES = ["pt", "en", "ja", "zh"];
  const cardLangStorageKey = "tcg-collector-card-lang-v1";
  const currentCardLang = (function () {
    const saved = localStorage.getItem(cardLangStorageKey);
    if (saved === "zh-tw" || saved === "zh-cn") return "zh"; // migração do pref antigo
    return saved === "all" || CARD_LANGUAGES.includes(saved) ? saved : "all";
  })();

  function getCardLang() {
    return currentCardLang;
  }
  // Muda o idioma das cartas e RECARREGA, como o idioma do site e a moeda: o
  // valor decide quais chunks o game.js injeta no <head>, então não dá pra
  // trocar ao vivo. (A chave existia desde o começo e era lida em seis
  // arquivos, mas nada a escrevia — o eixo Todas/PT/EN/JA/ZH não tinha
  // controle nenhum na interface até 2026-08-28.)
  function setCardLang(value) {
    const v = value === "all" || CARD_LANGUAGES.includes(value) ? value : "all";
    try { localStorage.setItem(cardLangStorageKey, v); } catch (e) { /* ignora */ }
    window.location.reload();
  }

  // Idioma de uma carta a partir do id (en não tem sufixo; demais terminam em
  // -pt / -ja / -zh-cn / -zh-tw / -zh). Devolve o código NORMALIZADO do eixo
  // (zh cobre simplificado e tradicional). Usado onde só há ids (Pokédex roda
  // só com índices, sem as cartas).
  function cardLanguageFromId(id) {
    const value = String(id || "");
    if (value.endsWith("-pt")) return "pt";
    if (value.endsWith("-ja")) return "ja";
    if (value.endsWith("-zh-cn") || value.endsWith("-zh-tw") || value.endsWith("-zh")) return "zh";
    return "en";
  }

  // Sprite pixel (~1KB) do Pokémon pela PokéAPI (liberado no CSP img-src). Usado
  // na Pokédex, nos placeholders de template e na navegação anterior/próximo.
  function spriteUrl(dexId) {
    return dexId ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${dexId}.png` : "";
  }

  // Moeda de exibição dos valores (global, ao lado da bandeira de idioma).
  const CURRENCIES = ["BRL", "USD", "EUR"];
  const currencyStorageKey = "tcg-collector-currency-v1";
  // Sem escolha salva, a moeda segue o idioma da interface: português = real,
  // o resto = dólar, que é a moeda internacional do hobby (2026-10-27). Antes
  // era BRL pra todo mundo, e quem abria o site em inglês via "R$" num site
  // em inglês. Só a exibição muda: todo valor guardado leva a própria moeda
  // (cur) e o histórico é gravado em BRL. Como no idioma, o padrão NÃO é
  // gravado: só a escolha explícita (setCurrency).
  // Exceção (2026-11-28): português de PORTUGAL (o 1º "pt" do navegador é
  // pt-PT) abre em euro. Era o único caso em que a moeda padrão não era a do
  // país nem a do hobby. O texto segue o português do site e o formato de
  // número segue pt-BR; só a moeda muda. Os outros pt seguem em real.
  const currentCurrency = (function () {
    const saved = localStorage.getItem(currencyStorageKey);
    if (CURRENCIES.includes(saved)) return saved;
    return currentLanguage === "pt" ? (/^pt-pt$/i.test(navTag(/^pt/i)) ? "EUR" : "BRL") : "USD";
  })();
  function getCurrency() {
    return currentCurrency;
  }

  // Câmbio USD/EUR -> BRL em memória (lido do cache; atualizado por loadFxRates).
  // O carimbo (quando essa cotação foi buscada) anda junto: é ele que separa
  // "cotação de hoje" de "cotação de três dias atrás servida enquanto atualiza".
  const FX_FRESCO_MS = 86400000;      // 24h: dentro disso, nem vale ir na rede
  const FX_SWR_MS = 2 * 86400000;     // até 48h: serve na hora e atualiza atrás
  let fxCarimbo = 0;
  let fxRates = (function () {
    try {
      const cached = JSON.parse(localStorage.getItem("tcg-fx-brl-v1") || "null");
      if (cached && cached.r) { fxCarimbo = Number(cached.t) || 0; return cached.r; }
      return null;
    } catch (error) { return null; }
  })();
  // "A cotação em uso é de hoje?" — usada pra decidir se o ponto do dia do
  // histórico pode ser gravado (ver recordValueSnapshot).
  function fxIdade() { return fxRates ? Date.now() - fxCarimbo : Infinity; }
  let fxAtualizando = false;
  function atualizaFxPorTras() {
    if (fxAtualizando) return;
    fxAtualizando = true;
    fetchFxRatesSemPrazo().then((tardias) => {
      fxAtualizando = false;
      if (!tardias) return;
      fxRates = tardias;
      fxCarimbo = Date.now();
      try { document.dispatchEvent(new CustomEvent("sleevu:fx-updated")); } catch (e) { /* sem DOM */ }
    }).catch(() => { fxAtualizando = false; });
  }
  let fxRetryFeito = false;
  function loadFxRates() {
    // STALE-WHILE-REVALIDATE. A cotação já era usada vencida quando o fetch
    // estourava o prazo — só que DEPOIS de segurar a tela por 2,5s. Aqui ela
    // responde na hora e a atualização corre por trás: uma vez por dia, o
    // primeiro render de valores deixa de esperar uma API de terceiro.
    // Acima de 48h a cotação é velha demais pra servir sem conferir; volta o
    // caminho de sempre (com prazo e retry).
    if (fxRates && fxIdade() < FX_SWR_MS) {
      if (fxIdade() >= FX_FRESCO_MS) atualizaFxPorTras();
      return Promise.resolve(fxRates);
    }
    return fetchFxRatesBRL().then((rates) => {
      if (rates) { fxRates = rates; fxCarimbo = Date.now(); return fxRates; }
      // Estourou o tempo (ou a API falhou) e a página vai renderizar sem
      // conversão. Tenta UMA vez fora do caminho crítico, sem prazo: quando
      // chega, grava o cache de 24h e avisa quem quiser redesenhar os valores.
      if (!fxRetryFeito) {
        fxRetryFeito = true;
        setTimeout(() => {
          fetchFxRatesSemPrazo().then((tardias) => {
            if (!tardias) return;
            fxRates = tardias;
            fxCarimbo = Date.now();
            try { document.dispatchEvent(new CustomEvent("sleevu:fx-updated")); } catch (e) { /* sem DOM */ }
          });
        }, 1500);
      }
      return fxRates;
    }).catch(() => fxRates);
  }
  // Converte um valor entre BRL/USD/EUR. Sem as taxas (1ª visita) devolve null
  // quando a conversão exige câmbio (BRL->BRL sempre funciona).
  function convertMoney(value, from, to) {
    const v = Number(value);
    if (!v) return 0;
    if (from === to) return v;
    const toBRL = from === "BRL" ? v : (fxRates && fxRates[from] ? v * fxRates[from] : null);
    if (toBRL == null) return null;
    if (to === "BRL") return toBRL;
    return (fxRates && fxRates[to]) ? toBRL / fxRates[to] : null;
  }

  // Valor de UMA cópia da carta/variante na moeda escolhida. Fonte: preço manual
  // (em R$) se houver; senão a referência de mercado da TCGdex (window.TCG_PRICING,
  // por id, em USD do TCGplayer / EUR do Cardmarket), convertida. `estimated` =
  // veio de referência ou de estimativa por condição. Retorna value 0 se nada.
  // ID base da carta sem o sufixo de idioma (-pt/-ja/-zh-tw/-zh), para buscar
  // o preço de referência internacional quando a versão localizada não tem.
  function basePricingId(cardId) {
    return String(cardId || "").replace(/-(pt|ja|zh-cn|zh-tw|zh)$/, "");
  }

  // ── A MESMA carta em outra língua (progresso de set, 2026-09-29) ─────────
  // Quem coleciona o 151 metade em PT e metade em EN quer ver o set fechar.
  // A ligação carta a carta já existe no id: `sv03.5-001` e `sv03.5-001-pt`
  // são a mesma carta (mesmo set, mesmo número). Só que o id base sozinho
  // junta demais: neo1..neo4 existem em EN e em JA com o MESMO setId e são
  // coleções diferentes (numeração japonesa própria). A chave separa as duas
  // famílias que de fato são traduções uma da outra: ocidental (EN/PT) e
  // asiática (JA e as edições chinesas, que seguem os sets japoneses — SV1S,
  // S12a… existem em JA, ZH-TW e ZH-CN com a mesma numeração).
  function sameCardKey(cardId) {
    const lang = cardLanguageFromId(cardId);
    return basePricingId(cardId) + (lang === "ja" || lang === "zh" ? "|asia" : "");
  }

  // Índice chave→ids POSSUÍDOS, todas as línguas. Percorre só a coleção (não
  // o catálogo), então é barato; quem chama guarda até a coleção mudar.
  function ownedSameCardIndex(store) {
    const map = new Map();
    store.knownCardIds().forEach((id) => {
      if (!store.has(id)) return;
      const key = sameCardKey(id);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(id);
    });
    return map;
  }

  // Língua (código normalizado: "en", "pt"…) em que você tem ESTA carta sob
  // OUTRO id, ou "" se não tem. Com `variants`, só conta cópia de uma dessas
  // versões (master set: a Reverse em EN não cobre a Normal em PT); sem, vale
  // qualquer versão.
  function otherLanguageOwned(index, store, cardId, variants) {
    const ids = index && index.get(sameCardKey(cardId));
    if (!ids) return "";
    for (const id of ids) {
      if (id === cardId) continue;
      if (variants ? variants.some((v) => store.variantTotal(id, v) > 0) : store.has(id)) return cardLanguageFromId(id);
    }
    return "";
  }

  // "Contar qualquer idioma" no progresso dos sets. Nasceu como checkbox
  // desligado na página do set; desde 2026-09-29 vem LIGADO (quem nunca mexeu
  // tem a chave vazia) e vale também pra lista de sets. Quem desligou
  // guardou "0" e continua desligado.
  const ANYLANG_PROGRESS_KEY = "tcg-progress-anylang-v1";
  function getAnyLangProgress() {
    try { return localStorage.getItem(ANYLANG_PROGRESS_KEY) !== "0"; } catch (e) { return true; }
  }
  function setAnyLangProgress(on) {
    try { localStorage.setItem(ANYLANG_PROGRESS_KEY, on ? "1" : "0"); } catch (e) { /* ignora */ }
  }

  // ESPELHO de scripts/lib/pricing.mjs (usdForVariant / pickPricingRef): o
  // shared.js não importa módulo, e o manifest (setValueBuckets, no build) tem
  // que somar com a MESMA régua que o tile mostra. tests/pricing-variants.test.mjs
  // roda os dois lado a lado; mudou um, muda o outro.
  function usdForVariant(ref, variant) {
    if (!ref) return 0;
    const v = ref.v && variant && ref.v[variant];
    if (v > 0) return v;
    if (/foil/i.test(variant || "") && ref.uf > 0) return ref.uf;
    return ref.u > 0 ? ref.u : 0;
  }
  // A ordem das fontes segue a moeda (2026-11-28): real = MYP > USD > EUR;
  // dólar e euro = USD > EUR > MYP (reserva). `brFirst` = a moeda é real.
  function pickPricingRef(own, base, brFirst = true) {
    if (!own) return base || null;
    if (!base || own === base) return own;
    const rank = (r) => {
      const b = r.b && r.b.md > 0, u = r.u > 0, e = r.e > 0;
      return brFirst ? (b ? 3 : u ? 2 : e ? 1 : 0) : (u ? 3 : e ? 2 : b ? 1 : 0);
    };
    return rank(base) > rank(own) ? base : own;
  }
  // Entrada de preço que vale pra esta carta (própria × base, pela melhor fonte).
  function pricingRefFor(cardId) {
    const table = window.TCG_PRICING;
    if (!table || !cardId) return null;
    return pickPricingRef(table[cardId], table[basePricingId(cardId)], currentCurrency === "BRL");
  }

  function cardValue(card, variant, prices, condition) {
    const cur = currentCurrency;
    const cardId = card && card.id;
    const cond = condition || DEFAULT_CONDITION;
    if (prices && cardId) {
      const manual = prices.valueFor(cardId, variant, cond);
      if (manual.value > 0) {
        const v = convertMoney(manual.value, "BRL", cur);
        if (v != null) return { value: v, currency: cur, source: "manual", estimated: manual.estimated };
      }
    }
    // Referência de mercado (USD/EUR → moeda atual). Cartas localizadas (-pt,
    // -ja, -zh-tw) reaproveitam o preço da carta base — é a mesma "conversão do
    // preço americano/europeu" que vale para as brasileiras — e entre a entrada
    // própria e a base vale a de MELHOR fonte (pickPricingRef): antes a PT do
    // Van Gogh Pikachu mostrava o EUR do Cardmarket e a EN o USD do TCGplayer,
    // dois valores pra mesma impressão conforme a bandeira.
    const ref = cardId && pricingRefFor(cardId);
    if (ref) {
      // A referência de mercado descreve uma cópia NM; condição pior vale uma
      // fração dela — a MESMA tabela que o preço manual já usava. Sem isso um
      // HP contava como NM e o patrimônio saía superestimado nas três páginas,
      // apesar de o Portfólio prometer "estimadas a partir do NM".
      const mult = CONDITION_MULTIPLIERS[cond] || 1;
      const byCondition = (raw, from, source) => {
        const v = convertMoney(raw * mult, from, cur);
        return v == null ? null : { value: v, currency: cur, source, estimated: true };
      };
      // Preço BR (MYP): em real vence a referência internacional; em dólar e
      // euro é a RESERVA (2026-11-28), pra o valor ser o do mercado que a
      // pessoa lê (o mesmo dólar do TCGplayer que a página da carta escreve).
      const myp = () => (ref.b && ref.b.md > 0 ? byCondition(ref.b.md, "BRL", "myp") : null);
      const brFirst = cur === "BRL";
      if (brFirst) { const r = myp(); if (r) return r; }
      // Impressão: a variante do tile tem cotação própria em `v` (Pokémon:
      // Normal/Holo/Reverse/1st Edition, ver scripts/lib/pricing.mjs); Foil tem
      // `uf` (Lorcana/One Piece/Magic); senão a principal `u`.
      const usd = usdForVariant(ref, variant);
      if (usd > 0) { const r = byCondition(usd, "USD", "ref"); if (r) return r; }
      if (ref.e > 0) { const r = byCondition(ref.e, "EUR", "ref"); if (r) return r; }
      if (!brFirst) { const r = myp(); if (r) return r; }
    }
    return { value: 0, currency: cur, source: null, estimated: false };
  }

  // Valor de mercado de uma carta GRADUADA (slab): preço graded da PPT, em USD (do
  // eBay sold) → convertido pra moeda atual. A PPT só fornece graded de **PSA**,
  // notas **9 e 10** (as que movem o mercado); por isso só PSA 9/10 têm valor
  // automático — BGS/CGC/SGC/TAG (e PSA <9) caem no valor manual. A tabela
  // TCG_PRICING traz, quando há dado, `g: { "10": { s, r, m, n, t }, "9": {…} }`
  // (por NOTA; `s` = smartMarket ponderado em USD; `n` = nº de vendas 90d; `t` =
  // tendência). company: "psa"|"bgs"|"cgc"|"sgc"|"tag"; grade: string. 0 se faltar.
  function gradedValue(card, company, grade) {
    const cur = currentCurrency;
    if (String(company || "").toLowerCase() !== "psa") return { value: 0, currency: cur, source: null };
    const cardId = card && card.id;
    const table = window.TCG_PRICING;
    // Graded (g) só existe na entrada da carta BASE (o join da PPT é no chunk EN/JP).
    // Cartas localizadas (-pt etc.) têm entrada própria de preço raw que SOMBREIA a
    // base no "||" — por isso o g cai pra base explicitamente.
    const own = cardId && table && table[cardId];
    const base = cardId && table && table[basePricingId(cardId)];
    const g = (own && own.g) || (base && base.g);
    const node = g && g[String(grade)];
    const usd = node && node.s;
    if (usd > 0) {
      const v = convertMoney(usd, "USD", cur);
      if (v != null) return { value: v, currency: cur, source: "ppt", n: node.n || 0, trend: node.t || 0 };
    }
    return { value: 0, currency: cur, source: null };
  }

  // --- Busca global (Ctrl+K / Cmd+K): paleta sobre qualquer página ---
  // Busca o SITE INTEIRO, independente do jogo da sessão: índice próprio dos DOIS
  // jogos (fetch lazy no 1º uso; ~2MB do Pokémon vem gzipado e o SW cacheia).
  // Resultados carregam &game= na URL — clicar num set de Lorcana TROCA a sessão.
  // Cartas por nome ficam a um Enter: "buscar no Explorar" de cada jogo (?q=).
  let cmdkIndex = null, cmdkIndexPromise = null;
  // A paleta precisa só de NOMES (espécie, set, artista) dos 13 jogos. O build
  // publica exatamente isso em cmdk-names.generated.json — 122 KB somando todos,
  // contra os 4,5 MB dos indexes.generated.js completos, cujo peso é o `cardIds`
  // de cada entrada (que a paleta nunca abre). E os 13 são buscados JUNTOS: o
  // laço com `await` dentro empilhava 13 idas ao servidor em fila indiana.
  // O caminho antigo continua aí como reserva, por jogo, pro arquivo de nomes
  // que ainda não existir (deploy antigo, ou dev sem o passo de build).
  async function fetchCmdkNames(dataDir) {
    try {
      const r = await fetch(dataDir + "cmdk-names.generated.json");
      if (r.ok) {
        const j = await r.json();
        if (j && (j.species || j.sets || j.artists)) return j;
      }
    } catch (err) { /* cai no índice completo abaixo */ }
    for (const f of ["indexes.generated.js", "indexes.js"]) {
      try {
        const r = await fetch(dataDir + f);
        if (!r.ok) continue;
        const text = await r.text();
        const s = text.indexOf("{"), e = text.lastIndexOf("}");
        if (s < 0 || e <= s) continue;
        const idx = JSON.parse(text.slice(s, e + 1));
        const species = (idx.pokedex || []).map((p) => p.name).filter(Boolean);
        return {
          species: species.length ? species : Object.keys(idx.pokemonTotals || {}),
          sets: unique((idx.sets || []).map((x) => x.name)),
          artists: unique((idx.artists || []).map((x) => x.name))
        };
      } catch (err) { /* tenta o próximo */ }
    }
    return null;
  }
  function loadCmdkIndex() {
    if (cmdkIndexPromise) return cmdkIndexPromise;
    cmdkIndexPromise = (async () => {
      const merged = { species: [], sets: [], artists: [] };
      const porJogo = await Promise.all(DATA_GAMES.map(({ dataDir }) => fetchCmdkNames(dataDir)));
      // A ordem do Promise.all espelha a de DATA_GAMES, então o jogo de cada
      // resultado é o do mesmo índice — a lista sai na mesma ordem de antes.
      DATA_GAMES.forEach(({ game }, i) => {
        const nomes = porJogo[i];
        if (!nomes) return;
        (nomes.species || []).forEach((n) => { if (n) merged.species.push({ name: n, game }); });
        (nomes.sets || []).forEach((n) => { if (n) merged.sets.push({ name: n, game }); });
        (nomes.artists || []).forEach((n) => { if (n) merged.artists.push({ name: n, game }); });
      });
      cmdkIndex = merged;
      return merged;
    })();
    return cmdkIndexPromise;
  }
  // --- Quick-add por CÓDIGO na paleta ("op05-119", "sv03.5 198", "1 216") ---
  // Resolve a carta baixando só o chunk do set certo (manifest leve por jogo,
  // cacheado). Em dev (sem manifest) busca no TCG_CARDS do jogo da sessão.
  const CMDK_CODE_RE = /^[a-z0-9.]{1,12}[\s\-\/·]+[a-z0-9]{1,6}$/i;
  const cmdkNormKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const cmdkGameMeta = {};
  const cmdkChunkCache = new Map();
  function cmdkLoadGameMeta(g) {
    if (!cmdkGameMeta[g]) cmdkGameMeta[g] = (async () => {
      if (currentGame() === g && (window.TCG_MANIFEST || (Array.isArray(window.TCG_CARDS) && window.TCG_CARDS.length))) {
        return { manifest: window.TCG_MANIFEST || null, cards: (Array.isArray(window.TCG_CARDS) && window.TCG_CARDS.length) ? window.TCG_CARDS : null };
      }
      try {
        const r = await fetch(gameDataDir(g) + "manifest.generated.js");
        if (!r.ok) return null;
        const tx = await r.text();
        const s = tx.indexOf("{"), e = tx.lastIndexOf("}");
        if (s < 0 || e <= s) return null;
        return { manifest: JSON.parse(tx.slice(s, e + 1)), cards: null };
      } catch (e) { return null; }
    })();
    return cmdkGameMeta[g];
  }
  function cmdkChunk(file) {
    if (!cmdkChunkCache.has(file)) {
      cmdkChunkCache.set(file, fetch(file).then((r) => (r.ok ? r.json() : [])).catch(() => []));
    }
    return cmdkChunkCache.get(file);
  }
  // "080" e "80" são o mesmo número (o Pokémon zero-preenche).
  const cmdkNumEq = (a, b) => a === b || (/^\d+$/.test(a) && /^\d+$/.test(b) && parseInt(a, 10) === parseInt(b, 10));

  // Fração "número/total" ("009/094", "4/102"): o total diz de QUAIS sets baixar
  // o chunk — o manifest traz o `total` (setTotal) de cada set, então "094"
  // filtra os sets de 94 cartas em vez do catálogo inteiro. Casa a carta pelo
  // número sem zeros (a guardada como "9" e a guardada como "009" são a mesma)
  // e pelo total quando a carta o tem. É o caminho que a paleta e o scanner
  // usam pra código impresso de Pokémon/Riftbound sem depender da borda.
  async function cmdkCardsByFraction(a, b) {
    const num = String(parseInt(a, 10)), total = String(parseInt(b, 10));
    if (!(parseInt(total, 10) > 0)) return [];
    const bate = (c) => {
      const st = splitNumberTotal(c);
      if (!/^\d+$/.test(st.num) || String(parseInt(st.num, 10)) !== num) return false;
      return !st.total || (/^\d+$/.test(st.total) && String(parseInt(st.total, 10)) === total);
    };
    const out = [];
    for (const g of GAME_SLUGS) {
      const meta = await cmdkLoadGameMeta(g);
      if (!meta) continue;
      let pool;
      if (meta.cards) {
        pool = meta.cards;
      } else {
        const sets = (meta.manifest.sets || [])
          .filter((s) => String(parseInt(s.total, 10)) === total || String(parseInt(s.count, 10)) === total)
          .slice(0, 8);
        if (!sets.length) continue;
        const chunks = await Promise.all(sets.map((s) => cmdkChunk(s.file)));
        pool = [].concat.apply([], chunks);
      }
      for (const c of pool) {
        if (bate(c)) {
          out.push({ card: c, game: g });
          if (out.length >= 12) return out;
        }
      }
    }
    return out;
  }

  async function cmdkCardsByCode(q) {
    const frac = String(q).trim().match(/^#?\s*(\d{1,4})\s*\/\s*(\d{1,4})$/);
    if (frac) return cmdkCardsByFraction(frac[1], frac[2]);
    const m = String(q).trim().match(/^([a-z0-9.]+)[\s\-\/·]+([a-z0-9]+)$/i);
    if (!m) return [];
    const full = cmdkNormKey(q), pref = cmdkNormKey(m[1]), num = cmdkNormKey(m[2]);
    const out = [];
    for (const g of GAME_SLUGS) {
      const meta = await cmdkLoadGameMeta(g);
      if (!meta) continue;
      let pool;
      if (meta.cards) {
        pool = meta.cards; // dev: catálogo inteiro em memória
      } else {
        const sets = (meta.manifest.sets || []).filter((s) => cmdkNormKey(s.id) === pref).slice(0, 3);
        if (!sets.length) continue;
        const chunks = await Promise.all(sets.map((s) => cmdkChunk(s.file)));
        pool = [].concat.apply([], chunks);
      }
      for (const c of pool) {
        // Pokémon numera como "4/102": o número da carta é a parte antes da barra.
        const nk = cmdkNormKey(String(c.number || "").split("/")[0]);
        // `nk === full` é pra quem guarda o código inteiro no número
        // ("OP05-119" -> "op05119"), e esse sempre tem letra. Sem essa trava,
        // "1 11" (Lorcana: set 1, carta 11) virava "111" e casava a carta 111
        // do set 1 — que o scanner ainda punha na frente, como "exata".
        const cheio = /[a-z]/.test(nk) && nk === full;
        const inSet = meta.cards ? (cmdkNormKey(c.setId) === pref || cheio) : true;
        if (inSet && (cmdkNumEq(nk, num) || cheio)) {
          out.push({ card: c, game: g });
          if (out.length >= 6) return out;
        }
      }
    }
    return out;
  }

  // ── Scanner de carta pela câmera (src/scan.js, injetado no 1º toque) ─────
  // O ícone vive aqui porque aparece em toda busca de página e na paleta; o
  // scanner em si (câmera + OCR em WASM, ~3,5 MB) só desce pra quem toca.
  const SCAN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.4-2.1c.2-.3.5-.4.8-.4h3.6c.3 0 .6.1.8.4L16 7h2.5A1.5 1.5 0 0 1 20 8.5V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  // Chevron das seções recolhíveis do popup da carta (Detalhes / Impressões):
  // um botão redondo com a seta, que gira quando a seção abre (CSS). Antes era
  // um "▾" de 11px em texto, que no celular ninguém via como algo que abre.
  const PREVIEW_CARET = '<span class="preview-caret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>';
  let scanCarregando = null;
  function openScanner() {
    if (!scanCarregando) scanCarregando = injectScript("/src/scan.js").then((ok) => { if (!ok) scanCarregando = null; return ok; });
    scanCarregando.then(() => { if (window.TCGScan) window.TCGScan.abrir(); });
  }
  // Câmera ao lado de TODA busca de página (.page-search): achar carta é o
  // trabalho da busca, então é onde o scanner tem que estar.
  function initPageSearchScan() {
    document.querySelectorAll(".page-search").forEach((sec) => {
      if (sec.querySelector(".scan-btn")) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "scan-btn";
      b.innerHTML = SCAN_ICON;
      b.setAttribute("aria-label", t("scan.open"));
      b.title = t("scan.open");
      b.addEventListener("click", openScanner);
      sec.appendChild(b);
    });
  }

  // Exemplos tocáveis da tela vazia: um por tipo de busca que a paleta resolve
  // (espécie, ilustrador e código de carta). Tocar preenche o campo.
  const CMDK_EXAMPLES = ["Charizard", "Mitsuhiro Arita", "op05-119"];
  function initCommandPalette() {
    let overlay = null, items = [], active = 0;
    let cardHits = [], cardHitsQuery = "";
    // Chip "jogo": "" = site inteiro (padrão de sempre); um slug restringe os
    // resultados àquele jogo. Vive só na memória — a paleta é um atalho, não
    // uma preferência.
    let cmdkGame = "";
    const cmdkStores = { col: {}, wl: {} };
    // Página de busca (search.html, 2026-09-13): a MESMA tela da paleta,
    // montada DENTRO da página em vez de num overlay. Nasceu pro celular: a
    // aba Busca da tabbar abria a paleta como popup em tela cheia, que cobria
    // a própria tabbar — a navegação sumia justamente na tela de buscar. Como
    // página, o menu de baixo fica fixo igual nas outras. Em modo página nada
    // fecha (Esc, toque fora, X): a pessoa sai pela navegação.
    const pagina = document.getElementById("searchPage");
    const close = () => { if (overlay && !pagina) { overlay.remove(); overlay = null; } };
    function results(q) {
      const out = [];
      const nq = normalize(q);
      const inScope = (x) => !cmdkGame || x.game === cmdkGame;
      // Cartas resolvidas por código (assíncrono; ver maybeFetchCards).
      if (String(q).trim() === cardHitsQuery && cardHits.length) {
        cardHits.filter(inScope).forEach((h) => out.push({
          group: t("cmdk.cards"), card: h.card, game: h.game,
          name: h.card.name, url: detailUrl("set", h.card.set, "", h.game)
        }));
      }
      if (nq && cmdkIndex) {
        const match = (x) => inScope(x) && normalize(x.name).includes(nq);
        const rank = (x) => (normalize(x.name).startsWith(nq) ? 0 : 1);
        const top = (arr) => arr.filter(match).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, 5);
        // O jogo vai pelo detailUrl: anexado depois, o ?game= saía duas vezes
        // (o da sessão primeiro, e é o primeiro que vale) e o resultado de
        // outro jogo abria vazio no jogo da página.
        const push = (group, type, x) => out.push({ group, name: x.name, game: x.game, url: detailUrl(type, x.name, "", x.game) });
        top(cmdkIndex.species).forEach((x) => push(t("toolbar.pokemon"), "pokemon", x));
        top(cmdkIndex.sets).forEach((x) => push(t("nav.sets"), "set", x));
        top(cmdkIndex.artists).forEach((x) => push(t("nav.artists"), "artist", x));
      }
      if (nq) {
        for (const g of GAME_SLUGS) {
          if (cmdkGame && g !== cmdkGame) continue;
          out.push({ group: "", name: `${t("cmdk.explore", { q })} · ${gameLabel(g)}`, url: `cards?game=${g}&q=${encodeURIComponent(q)}`, explore: true });
        }
      }
      return out;
    }
    // Busca por código roda assíncrona (baixa chunk); re-renderiza quando chega
    // e a query não mudou. cardHitsQuery marca o "em voo"/resolvido.
    function maybeFetchCards(q) {
      const qq = String(q).trim();
      if (!CMDK_CODE_RE.test(qq)) { cardHits = []; cardHitsQuery = ""; return; }
      if (qq === cardHitsQuery) return;
      cardHitsQuery = qq;
      cardHits = [];
      cmdkCardsByCode(qq).then((hits) => {
        if (!overlay || cardHitsQuery !== qq) return;
        cardHits = hits;
        const input = overlay.querySelector(".cmdk-input");
        if (input && input.value.trim() === qq) renderList(qq);
      });
    }
    // Adiciona à Coleção (+1 NM na variante padrão, clique repetido soma) ou
    // liga/desliga na Wishlist — sem sair da paleta (abrir booster = vários adds).
    function doCmdkAdd(btn) {
      const parts = String(btn.dataset.cmdkAdd).split(":");
      const it = items[Number(parts[1])];
      if (!it || !it.card) return;
      const g = it.game || currentGame();
      const v = defaultVariant(it.card);
      if (parts[0] === "wl") {
        const st = cmdkStores.wl[g] || (cmdkStores.wl[g] = createWishlistStore(g));
        const on = st.toggle(it.card.id, v);
        btn.textContent = on ? "✓ " + t("cmdk.wl") : t("cmdk.addWl");
        btn.classList.toggle("done", on);
      } else {
        const st = cmdkStores.col[g] || (cmdkStores.col[g] = createCollectionStore(g));
        st.add(it.card.id, v, DEFAULT_CONDITION, 1);
        btn.textContent = `✓ ×${st.variantTotal(it.card.id, v)}`;
        btn.classList.add("done");
      }
    }
    // BUSCA SEM RESULTADO (search_empty): nenhuma carta, set, Pokémon ou
    // ilustrador casou — só sobraram os atalhos "explorar em cada jogo". É o
    // buraco do catálogo visto de fora e, ao mesmo tempo, demanda: alguém
    // procurou aquilo. Só depois de 1,5s sem digitar (senão cada letra de
    // "chariz" viraria um termo), uma vez por termo por aba, e nada que pareça
    // e-mail ou telefone colado por engano. Busca por CÓDIGO fica de fora: ela
    // resolve assíncrona e "ainda não chegou" não é "não existe".
    let buscaVaziaTimer = null;
    // Desde a 2.1 a busca QUE ACHOU também é registrada (search_hit, com o
    // número de resultados): "o que mais se procura" é demanda tanto quanto
    // "o que não se achou". Mesmas travas: 1,5s parado, 1x por termo por aba.
    function talvezBuscaVazia(q) {
      clearTimeout(buscaVaziaTimer);
      const nq = normalize(q).trim();
      if (nq.length < 3 || CMDK_CODE_RE.test(String(q).trim())) return;
      const achados = items.filter((it) => !it.explore).length;
      if (/@|\d{5,}/.test(nq)) return;
      buscaVaziaTimer = setTimeout(() => {
        const input = overlay && overlay.querySelector(".cmdk-input");
        if (!input || normalize(input.value).trim() !== nq) return;
        const k = `sleevu-busca-${achados ? "hit" : "vazia"}:${nq}`;
        try {
          if (sessionStorage.getItem(k)) return;
          sessionStorage.setItem(k, "1");
        } catch (e) { return; }
        if (achados) logEvento("search_hit", { q: nq.slice(0, 40), g: cmdkGame || "", n: achados });
        else logEvento("search_empty", { q: nq.slice(0, 40), g: cmdkGame || "" });
      }, 1500);
    }
    function renderList(q) {
      maybeFetchCards(q);
      items = results(q);
      active = 0;
      const list = overlay.querySelector(".cmdk-results");
      // Campo vazio = tela de boas-vindas (dicas + scanner), não uma lista
      // vazia. A lista só aparece quando há algo digitado.
      const intro = overlay.querySelector(".cmdk-intro");
      intro.hidden = !!normalize(q);
      list.hidden = !normalize(q);
      if (!normalize(q)) { list.innerHTML = ""; return; }
      if (!cmdkIndex) { // índice dos jogos ainda baixando (1º uso)
        list.innerHTML = `<p class="cmdk-empty">${escapeHtml(t("cmdk.loading"))}</p>`;
        return;
      }
      talvezBuscaVazia(q);
      let lastGroup = null;
      list.innerHTML = items.map((it, i) => {
        const head = it.group && it.group !== lastGroup ? `<div class="cmdk-group">${escapeHtml(it.group)}</div>` : "";
        lastGroup = it.group;
        const badge = it.game ? `<span class="cmdk-game">${escapeHtml(gameLabel(it.game))}</span>` : "";
        if (it.card) {
          const src = cardImageSources(it.card);
          const img = localizedImg(src.url, { alt: "", fallback: src.fallback, loading: "lazy", thumb: true });
          return `${head}<div class="cmdk-item cmdk-carditem${i === active ? " is-active" : ""}" data-cmdk-i="${i}">
            <span class="cmdk-thumb">${img}</span>
            <span class="cmdk-item-name">${escapeHtml(it.card.name)} <small class="cmdk-card-sub">${escapeHtml(dotJoin(it.card.set, it.card.number))}</small></span>
            <span class="cmdk-actions">
              <button type="button" class="cmdk-add" data-cmdk-add="col:${i}">${escapeHtml(t("cmdk.addCol"))}</button>
              <button type="button" class="cmdk-add" data-cmdk-add="wl:${i}">${escapeHtml(t("cmdk.addWl"))}</button>
            </span>${badge}</div>`;
        }
        return `${head}<button type="button" class="cmdk-item${i === active ? " is-active" : ""}${it.explore ? " cmdk-explore" : ""}" data-cmdk-i="${i}"><span class="cmdk-item-name">${escapeHtml(it.name)}</span>${badge}</button>`;
      }).join("");
    }
    function setActive(i) {
      if (!items.length) return;
      active = (i + items.length) % items.length;
      overlay.querySelectorAll(".cmdk-item").forEach((el) => el.classList.toggle("is-active", Number(el.dataset.cmdkI) === active));
      const el = overlay.querySelector(".cmdk-item.is-active");
      if (el) el.scrollIntoView({ block: "nearest" });
    }
    function go(i) { const it = items[i]; if (it) { close(); window.location.href = it.url; } }
    // `opts.semFoco`: abre SEM levar o cursor pro campo. É o caso da aba Busca
    // da tabbar do celular (2026-09-12): focar o campo já subia o teclado na
    // hora, tapando metade da tela — inclusive o botão do scanner, que é um
    // dos dois jeitos de buscar. Quem quer digitar toca no campo; o Ctrl+K do
    // desktop continua focando (lá o teclado é o caminho).
    function open(opts) {
      close();
      overlay = pagina || document.createElement("div");
      overlay.className = pagina ? "cmdk-page" : "cmdk-overlay";
      // Tela de busca no molde dos apps de coleção (2026-09-12): título com
      // botão de fechar, campo em pílula com lupa, chips (jogo · agrupar
      // versões) e, com o campo vazio, um convite com exemplos tocáveis e o
      // botão grande do scanner. No celular vira tela cheia (CSS); no desktop
      // continua a paleta centralizada de sempre.
      const gameOpts = [`<option value="">${escapeHtml(t("cmdk.allGames"))}</option>`]
        .concat(GAME_SLUGS.map((g) => `<option value="${g}"${g === cmdkGame ? " selected" : ""}>${escapeHtml(gameLabel(g))}</option>`)).join("");
      const introParts = escapeHtml(t("cmdk.intro")).split("{ex}");
      const examples = CMDK_EXAMPLES.map((ex) => `<button type="button" class="cmdk-example" data-cmdk-example="${escapeAttribute(ex)}">${escapeHtml(ex)}</button>`);
      const sep = t("cmdk.introAnd");
      const exHtml = examples.slice(0, -1).join(", ") + (examples.length > 1 ? ` ${escapeHtml(sep)} ` : "") + examples[examples.length - 1];
      overlay.innerHTML = `<div class="cmdk-panel" role="dialog" aria-modal="true" aria-labelledby="cmdkTitle">
          <div class="cmdk-head">
            <h2 class="cmdk-title" id="cmdkTitle">${escapeHtml(t("cmdk.title"))}</h2>
            <button type="button" class="cmdk-close" data-cmdk-close aria-label="${escapeAttribute(t("modal.close"))}" title="${escapeAttribute(t("modal.close"))}">${CLOSE_ICON}</button>
          </div>
          <label class="cmdk-field">
            <svg class="cmdk-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
            <input type="text" class="cmdk-input" enterkeyhint="search" placeholder="${escapeAttribute(t("cmdk.placeholder"))}" autocomplete="off" spellcheck="false">
          </label>
          <div class="cmdk-chips">
            <label class="cmdk-chip-select">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/></svg>
              <span class="cmdk-chip-value" data-cmdk-game-label>${escapeHtml(cmdkGame ? gameLabel(cmdkGame) : t("cmdk.allGames"))}</span>
              <select data-cmdk-game aria-label="${escapeAttribute(t("scan.gameLabel"))}">${gameOpts}</select>
              <svg class="cmdk-chip-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
            </label>
            <button type="button" class="cmdk-chip" data-cmdk-group aria-pressed="${groupVariantsEnabled() ? "true" : "false"}" title="${escapeAttribute(t("settings.groupVariantsDesc"))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="3" width="12" height="15" rx="2"/><path d="M4 7v12a2 2 0 0 0 2 2h10"/></svg>${escapeHtml(t("cmdk.groupVariants"))}</button>
          </div>
          <div class="cmdk-results" hidden></div>
          <div class="cmdk-intro">
            <p class="cmdk-intro-text">${introParts[0]}${exHtml}${introParts[1] || ""}</p>
            <button type="button" class="cmdk-scan" data-cmdk-scan aria-describedby="cmdkScanBeta">${SCAN_ICON}<span>${escapeHtml(t("cmdk.scanCards"))}</span></button>
            <p class="cmdk-scan-beta" id="cmdkScanBeta">${escapeHtml(t("cmdk.scanBeta"))}</p>
          </div>
          <p class="cmdk-hint">${escapeHtml(t("cmdk.hint"))}</p>
        </div>`;
      if (!pagina) document.body.appendChild(overlay); // a página já mora dentro do <main>
      const input = overlay.querySelector(".cmdk-input");
      renderList("");
      // Baixa o índice dos jogos no 1º uso; quando chegar, re-renderiza a busca atual.
      loadCmdkIndex().then(() => { if (overlay && overlay.isConnected) renderList(input.value.trim()); });
      overlay.querySelector("[data-cmdk-game]").addEventListener("change", (e) => {
        cmdkGame = e.target.value;
        overlay.querySelector("[data-cmdk-game-label]").textContent = cmdkGame ? gameLabel(cmdkGame) : t("cmdk.allGames");
        renderList(input.value.trim());
      });
      overlay.addEventListener("click", (e) => {
        if (e.target.closest("[data-cmdk-close]")) { close(); return; }
        if (e.target.closest("[data-cmdk-scan]")) { close(); openScanner(); return; } // câmera: fecha a paleta e abre o scanner
        const groupBtn = e.target.closest("[data-cmdk-group]");
        if (groupBtn) { // mesmo liga-desliga de Configurações → "Agrupar versões da carta"
          setGroupVariants(!groupVariantsEnabled());
          groupBtn.setAttribute("aria-pressed", String(groupVariantsEnabled()));
          return;
        }
        const ex = e.target.closest("[data-cmdk-example]");
        if (ex) { input.value = ex.dataset.cmdkExample; renderList(input.value.trim()); input.focus(); return; }
        const add = e.target.closest("[data-cmdk-add]");
        if (add) { doCmdkAdd(add); return; } // add inline: NÃO navega nem fecha
        const item = e.target.closest("[data-cmdk-i]");
        if (item) { go(Number(item.dataset.cmdkI)); return; }
        if (!e.target.closest(".cmdk-panel")) close(); // clique fora fecha
      });
      input.addEventListener("input", () => renderList(input.value.trim()));
      input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); setActive(active + 1); }
        else if (e.key === "ArrowUp") { e.preventDefault(); setActive(active - 1); }
        else if (e.key === "Enter") { e.preventDefault(); go(active); }
      });
      // ?q= vem da barra global do header das outras páginas (2026-09-14).
      const q0 = pagina && new URLSearchParams(window.location.search).get("q");
      if (q0) { input.value = q0; renderList(q0.trim()); }
      if (!(opts && opts.semFoco)) input.focus();
    }
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === "k") {
        e.preventDefault();
        if (pagina) overlay.querySelector(".cmdk-input").focus(); // na página o atalho só leva o cursor pro campo
        else if (overlay) close();
        else open();
        return;
      }
      if (e.key === "Escape" && overlay) close();
    });
    // Sem foco no toque: focar = teclado aberto na hora, tapando metade da
    // tela (inclusive o botão do scanner). No desktop o teclado é o caminho.
    if (pagina) open({ semFoco: window.matchMedia("(pointer: coarse)").matches });
  }

  // Marca-d'água "Ctrl+K" nas buscas de página, pro atalho ser descoberto.
  // Só onde há teclado físico (em touch o atalho não existe).
  // Filtros colapsáveis no MOBILE. A .toolbar (Explorar/Sets/Artistas/Coleção…)
  // ocupa ~40% da tela do celular ANTES da primeira carta — o usuário chega
  // buscando carta e vê um formulário. No desktop nada muda (o botão fica
  // escondido por CSS e a toolbar segue sempre aberta).
  // Estado guardado: quem abre os filtros normalmente quer mantê-los abertos.
  const FILTERS_OPEN_KEY = "tcg-collector-filters-open";
  function initFilterToggle() {
    const bars = document.querySelectorAll("main .toolbar");
    if (!bars.length) return;
    let open = false;
    try { open = localStorage.getItem(FILTERS_OPEN_KEY) === "1"; } catch (e) { /* ignora */ }
    bars.forEach((bar) => {
      // Página com botão PRÓPRIO de filtros (ex.: Coleção, no cartão-herói):
      // não cria o automático — seriam dois toggles brigando pela mesma barra.
      if (bar.hasAttribute("data-own-toggle")) return;
      // Barra sem filtro nenhum (Sets/Artistas/Treinadores trazem a section
      // vazia no HTML): não cria o botão. Um "Filtros" que abre uma caixa vazia
      // é pior que não ter botão — some junto com a barra (ver .toolbar:empty).
      if (!bar.children.length) return;
      if (bar.previousElementSibling && bar.previousElementSibling.classList.contains("filters-toggle")) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "filters-toggle";
      btn.setAttribute("aria-controls", bar.id || (bar.id = "toolbarFilters"));
      const paint = () => {
        btn.setAttribute("aria-expanded", String(open));
        btn.textContent = t(open ? "filters.hide" : "filters.show");
        bar.classList.toggle("is-collapsed", !open);
      };
      btn.addEventListener("click", () => {
        open = !open;
        try { localStorage.setItem(FILTERS_OPEN_KEY, open ? "1" : "0"); } catch (e) { /* ignora */ }
        paint();
      });
      bar.parentNode.insertBefore(btn, bar);
      paint();
    });
  }

  // Chips de filtro por jogo (#gameFilter da Coleção/Graded/Vendas). O HTML
  // dessas páginas trazia CINCO jogos fixos, então Gundam, Magic, YGO, Digimon,
  // FAB, DBFW e Riftbound eram invisíveis mesmo com cartas na coleção. Aqui a
  // lista sai de GAME_SLUGS: jogo novo aparece nas três telas sozinho.
  // Mantém o markup (button.chip + data-game-filter + aria-pressed) porque a
  // delegação de clique de cada página depende dele.
  function initGameFilterChips(games, opts) {
    // `games` = jogos que o usuário REALMENTE tem nesta tela. Sem o argumento
    // (chamada do boot, antes de os dados carregarem) mostra todos — quem tem a
    // informação é cada página, e ela chama de novo via setGameFilterScope.
    const lista = Array.isArray(games) ? GAME_SLUGS.filter((g) => games.includes(g)) : GAME_SLUGS;
    // opts.vintage: a página viu carta vintage na tela (só dá pra saber com o
    // catálogo na mão) e pede o chip "Vintage" no fim da fileira. Não é jogo:
    // é o corte agnóstico de isVintageCard, com o title explicando o grupo.
    const comVintage = !!(opts && opts.vintage);
    // #exploreGameFilter entra aqui junto: o Explorar tinha SEIS jogos fixos no
    // HTML, então Magic, FAB, Gundam, DBFW, YGO, Digimon e Riftbound não tinham
    // como ser filtrados. Ele nunca recebe escopo (setGameFilterScope é coisa das
    // telas pessoais), então cai no ramo `games === undefined` = catálogo inteiro.
    document.querySelectorAll("#gameFilter, #exploreGameFilter").forEach((box) => {
      // Com 0 ou 1 jogo o filtro não filtra nada — "Todos" e o único jogo são o
      // mesmo conjunto. Esconde a barra inteira em vez de deixar um controle
      // decorativo ocupando espaço.
      if (Array.isArray(games) && lista.length + (comVintage ? 1 : 0) < 2) { box.hidden = true; initChipRowScroll(box); return; }
      box.hidden = false;
      const atual = (box.querySelector('[data-game-filter][aria-pressed="true"]') || {}).dataset;
      let ativo = (atual && atual.gameFilter) || "all";
      // O jogo ativo sumiu da lista (última carta dele removida): volta pra
      // "Todos" em vez de deixar um filtro sem chip correspondente.
      if (ativo !== "all" && !lista.includes(ativo) && !(ativo === VINTAGE_FILTER && comVintage)) ativo = "all";
      const chip = (g, label, title) =>
        `<button type="button" class="chip${g === VINTAGE_FILTER ? " chip-vintage" : ""}" data-game-filter="${escapeAttribute(g)}" aria-pressed="${g === ativo}"${title ? ` title="${escapeAttribute(title)}"` : ""}>${escapeHtml(label)}</button>`;
      box.innerHTML = chip("all", t("filter.gameAll")) + lista.map((g) => chip(g, gameLabel(g))).join("")
        + (comVintage ? chip(VINTAGE_FILTER, t("filter.gameVintage"), t("filter.vintageHint")) : "");
      initChipRowScroll(box);
    });
  }

  // Fileira de jogos em UMA linha com setas de rolagem (desktop). Com muitos
  // jogos os chips quebravam em várias linhas ou transbordavam sem aviso; agora
  // a linha rola e as setas ‹ › aparecem SÓ quando há conteúdo escondido
  // daquele lado (pedido de 2026-08-28). Só no ponteiro fino: no toque o dedo
  // já rola, e abaixo de 600px o filtro vira o select suspenso.
  // As setas entram ANTES do box no DOM de propósito: o select-espelho do
  // celular é criado com insertAdjacentElement("afterend") e reencontrado por
  // nextElementSibling (syncGameFilterSelect) — uma seta depois do box o faria
  // ser recriado a cada sync.
  function initChipRowScroll(box) {
    let wrap = box.parentElement;
    if (!wrap || !wrap.classList.contains("chip-scroll")) {
      wrap = document.createElement("div");
      wrap.className = "chip-scroll";
      box.parentNode.insertBefore(wrap, box);
      wrap.appendChild(box);
      const seta = (lado) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `chip-scroll-btn is-${lado}`;
        b.setAttribute("aria-label", t(lado === "left" ? "chips.scrollLeft" : "chips.scrollRight"));
        b.innerHTML = lado === "left" ? "&lsaquo;" : "&rsaquo;";
        b.hidden = true;
        b.addEventListener("click", () =>
          box.scrollBy({ left: (lado === "left" ? -1 : 1) * Math.max(120, box.clientWidth * 0.7), behavior: "smooth" }));
        wrap.insertBefore(b, box);
        return b;
      };
      wrap._setaEsq = seta("left");
      wrap._setaDir = seta("right");
      // Leituras de geometria em rAF, como no initSubnavScrollHint: medir logo
      // após o innerHTML força layout síncrono.
      box.addEventListener("scroll", () => requestAnimationFrame(() => atualizaChipSetas(box)), { passive: true });
      if (window.ResizeObserver) new ResizeObserver(() => atualizaChipSetas(box)).observe(box);
    }
    requestAnimationFrame(() => atualizaChipSetas(box));
  }
  function atualizaChipSetas(box) {
    const wrap = box.parentElement;
    if (!wrap || !wrap.classList.contains("chip-scroll") || !wrap._setaDir) return;
    const sobra = box.scrollWidth - box.clientWidth;
    wrap._setaEsq.hidden = !(sobra > 4 && box.scrollLeft > 4);
    wrap._setaDir.hidden = !(sobra > 4 && box.scrollLeft < sobra - 4);
  }
  // Reconstrói os chips com o escopo real da página. Cada tela chama depois de
  // carregar os dados dela (Coleção = cartas marcadas, Wishlist = desejadas,
  // Graded = slabs, Vendas = vendas) — o boot não tem como saber.
  function setGameFilterScope(games, opts) { initGameFilterChips(games || [], opts); }

  // ── Filtro de jogo que sobrevive à URL ─────────────────────────────────────
  // Parâmetro PRÓPRIO (?filter=), e não o ?game=: aquele é a SESSÃO de jogo do
  // site inteiro e o game.js já o carimba em toda URL — ler o mesmo parâmetro
  // faria a Coleção abrir sempre presa ao jogo da sessão, quando ela abre em
  // "Todos" de propósito. Com um parâmetro só do filtro, o Hub consegue mandar
  // "abre a Coleção já em Magic", o refresh não perde o filtro e a URL do
  // Portfólio filtrado pode ser compartilhada.
  function gameFilterFromUrl() {
    try {
      const v = new URLSearchParams(location.search).get("filter");
      return v && (GAME_SLUGS.includes(v) || v === VINTAGE_FILTER) ? v : "";
    } catch (e) { return ""; }
  }
  function stampGameFilter(slug) {
    try {
      const url = new URL(location.href);
      if (!slug || slug === "all") url.searchParams.delete("filter");
      else url.searchParams.set("filter", slug);
      history.replaceState(history.state, "", url);
    } catch (e) { /* history bloqueado: o filtro segue valendo na sessão */ }
  }
  // Marca o chip do jogo como ativo (e sincroniza o <select> da gaveta mobile),
  // pra a página poder ABRIR já filtrada em vez de só reagir a clique.
  function markGameFilterChip(slug) {
    document.querySelectorAll("#gameFilter").forEach((box) => {
      const chips = [...box.querySelectorAll("[data-game-filter]")];
      const alvo = chips.find((c) => c.dataset.gameFilter === slug);
      if (!alvo) return;
      chips.forEach((c) => c.setAttribute("aria-pressed", String(c === alvo)));
      syncGameFilterSelect(box);
    });
  }

  // Em tela estreita a fileira de chips vira uma gaveta: com 12 jogos cabem uns
  // 3 na largura e os outros ficam atrás de um scroll horizontal que ninguém
  // adivinha que existe. Aqui cada .game-filter ganha um <select> IRMÃO com as
  // mesmas opções, e o CSS mostra um OU outro pela largura da tela.
  //
  // O select não guarda estado nenhum: ao mudar, ele clica no chip equivalente.
  // Assim toda a delegação de clique que cada página já tem (explore, coleção,
  // wishlist, graded, vendas...) continua valendo sem precisar saber que existe
  // um segundo controle — e o chip segue sendo a única fonte da verdade.
  function syncGameFilterSelect(box) {
    const chips = [...box.querySelectorAll("[data-game-filter]")];
    let sel = box.nextElementSibling;
    if (!sel || !sel.classList.contains("game-filter-select")) {
      sel = document.createElement("select");
      sel.className = "game-filter-select";
      // Herda o rótulo da caixa de chips (todas trazem aria-label="Jogo" fixo no
      // HTML); o literal é só rede de segurança pra caixa montada por JS sem ele.
      sel.setAttribute("aria-label", box.getAttribute("aria-label") || "Jogo");
      box.insertAdjacentElement("afterend", sel);
      sel.addEventListener("change", () => {
        const alvo = chipsDe(box).find((c) => c.dataset.gameFilter === sel.value);
        if (alvo) alvo.click();
      });
    }
    // Um jogo só (ou nenhum) não filtra nada — some junto com a barra de chips.
    sel.hidden = box.hidden || chips.length < 2;
    const ativo = (chips.find((c) => c.getAttribute("aria-pressed") === "true") || chips[0] || { dataset: {} })
      .dataset.gameFilter || "all";
    // A caixa pode pedir outro rótulo pro "Todos" do select (data-select-all =
    // chave i18n). No chip ele se explica pela fileira de jogos ao lado; no
    // dropdown fechado aparece sozinho, e a Coleção pede "Todos os jogos".
    const rotulo = (c) => c.dataset.gameFilter === "all" && box.dataset.selectAll ? t(box.dataset.selectAll) : c.textContent.trim();
    sel.innerHTML = chips.map((c) =>
      `<option value="${escapeAttribute(c.dataset.gameFilter)}">${escapeHtml(rotulo(c))}</option>`).join("");
    sel.value = ativo;
  }
  const chipsDe = (box) => [...box.querySelectorAll("[data-game-filter]")];

  // Os chips são reconstruídos o tempo todo (troca de idioma, setGameFilterScope,
  // clique do usuário). Um observer POR CAIXA — pequena, nunca a grade de cartas —
  // mantém o select em dia sem cada página ter de avisar. Não há laço: o select é
  // irmão da caixa, então mexer nele não dispara o observer de novo.
  function initGameFilterSelects(raiz) {
    (raiz || document).querySelectorAll(".game-filter").forEach((box) => {
      if (box.dataset.gfSelect) return;
      box.dataset.gfSelect = "1";
      syncGameFilterSelect(box);
      new MutationObserver(() => syncGameFilterSelect(box)).observe(box, {
        childList: true, subtree: true, attributes: true, attributeFilter: ["aria-pressed", "hidden"]
      });
    });
  }

  // BUSCA NO HEADER — só no celular. As 10 telas de catálogo (cartas, sets,
  // Pokédex, artistas, coleção, wishlist...) trazem uma seção de busca no topo
  // do <main>: no celular ela custa uma faixa inteira da tela e some assim que
  // a pessoa rola. Movida pro header (que é sticky), fica sempre à mão e a tela
  // ganha o espaço de volta.
  //
  // MOVE o elemento, não clona: cada página guarda o input por getElementById e
  // pendura os próprios listeners nele. Um clone criaria um segundo campo, mudo
  // — e o id duplicado quebraria o <label for>. Movendo, nada nas telas precisa
  // saber que isto existe.
  //
  // Quem ESCONDE a seção original é o CSS, desde o primeiro paint (ver
  // .page-search no bloco mobile): se o JS a removesse, o conteúdo abaixo
  // subiria depois da página já pintada — CLS de graça.
  function initHeaderSearch() {
    const inner = document.querySelector(".app-header-inner");
    if (!inner) return;
    let busca = document.querySelector("main .page-search, .app-header-inner .page-search");
    // Busca GLOBAL do header (2026-09-14): página sem busca própria (Hub,
    // Decks, Dashboard, Portfólio, Perfil…) ganha no celular a MESMA barra
    // com câmera, que leva pra página de busca com o que foi digitado
    // (search?q=). Sem o hambúrguer, o header dessas páginas ficava só com
    // a marca e a busca "sumia" ao sair do catálogo. Fora só a própria
    // página de busca (o campo é o corpo da tela) e o login.
    const global = !busca && !document.getElementById("searchPage") && !document.body.classList.contains("login-body");
    if (global) {
      busca = document.createElement("form");
      busca.className = "page-search";
      busca.action = "search";
      busca.innerHTML = `<input type="search" name="q" enterkeyhint="search" autocomplete="off" placeholder="${escapeAttribute(t("cmdk.placeholder"))}" aria-label="${escapeAttribute(t("cmdk.title"))}">`;
    }
    if (!busca) return;
    const toggle = inner.querySelector(".menu-toggle");
    // Onde ela mora no desktop, pra devolver no lugar exato ao girar a tela.
    const casa = busca.parentElement;
    const irmao = busca.nextElementSibling;
    // 860px = o MESMO corte do bloco mobile do CSS, e tem que continuar sendo:
    // o CSS esconde a busca do corpo até 860, e este mq é quem a leva pro
    // header. Quando os dois divergiram (CSS foi a 860, aqui ficou 700), toda
    // largura entre 701 e 860 — iPad em RETRATO incluso — ficou sem busca
    // nenhuma: sumia do corpo e não chegava ao header.
    const mq = window.matchMedia("(max-width: 860px)");
    const aplicar = () => {
      const noHeader = busca.parentElement === inner;
      if (mq.matches && !noHeader) {
        inner.insertBefore(busca, toggle);
        busca.classList.add("page-search-inheader");
        if (global) initPageSearchScan(); // a câmera entra na barra recém-criada
      } else if (!mq.matches && noHeader) {
        if (global) busca.remove(); else casa.insertBefore(busca, irmao); // no desktop a global não existe
        busca.classList.remove("page-search-inheader");
      }
    };
    aplicar();
    mq.addEventListener("change", aplicar);
  }

  function initSearchShortcutHint() {
    try {
      if (window.matchMedia("(pointer: coarse)").matches) return;
      document.querySelectorAll(".page-search input").forEach((el) => {
        if (el.placeholder && el.placeholder.indexOf("Ctrl+K") < 0) el.placeholder += "   ·   Ctrl+K";
      });
    } catch (e) { /* decorativo */ }
  }

  // --- Toast com "Desfazer" (ações destrutivas sem confirm() bloqueante) ---
  // Padrão: tira um snapshot do localStorage ANTES de apagar, apaga na hora e dá
  // 6s pra voltar atrás. O undo restaura as chaves e RECARREGA a página (os stores
  // guardam estado em closure; recarregar é o jeito universal de re-hidratar).
  function snapshotKeys(keys) {
    const snap = keys.map((k) => [k, localStorage.getItem(k)]);
    return () => snap.forEach(([k, v]) => { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); });
  }
  let undoToastEl = null, undoToastTimer = 0;
  function toastUndo(message, restore) {
    try {
      if (undoToastEl) { undoToastEl.remove(); clearTimeout(undoToastTimer); undoToastEl = null; }
      const el = document.createElement("div");
      el.className = "undo-toast";
      el.setAttribute("role", "status");
      el.innerHTML = `<span>${escapeHtml(message)}</span><button type="button" class="undo-toast-btn">${escapeHtml(t("undo.action"))}</button>`;
      document.body.appendChild(el);
      undoToastEl = el;
      el.querySelector("button").addEventListener("click", () => {
        clearTimeout(undoToastTimer); el.remove(); undoToastEl = null;
        try { restore(); } catch (e) { /* snapshot inválido: nada a fazer */ }
        window.location.reload();
      });
      undoToastTimer = setTimeout(() => { el.remove(); if (undoToastEl === el) undoToastEl = null; }, 6000);
    } catch (e) { /* toast é açúcar: nunca quebra o fluxo de apagar */ }
  }

  // Compartilhar um LINK pelo sheet nativo do sistema. Devolve `true` só quando
  // de fato abriu o sheet — assim quem chama mantém o caminho antigo (copiar +
  // prompt) intacto pra desktop e pra navegador sem suporte, sem perder nada.
  //
  // Por que importa aqui: no Brasil o link de deck/binder vai pro grupo do
  // WhatsApp, e "copiei, agora abre o WhatsApp e cola" é atrito onde podia ser
  // um toque. O preview de carta já fazia isso (shareCard); deck e binder
  // tinham ficado só na área de transferência.
  function compartilharLink(titulo, url) {
    try {
      if (!navigator.share) return false;
      navigator.share({ title: titulo, url }).catch(() => { /* cancelou: nada a fazer */ });
      return true;
    } catch (e) { return false; }
  }

  // Toast de aviso, sem ação — a casca do undo-toast sem o botão.
  function toastSimples(mensagem) {
    try {
      const el = document.createElement("div");
      el.className = "undo-toast";
      el.setAttribute("role", "status");
      el.textContent = mensagem;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 5000);
    } catch (e) { /* toast é cortesia */ }
  }

  // --- Convite pra instalar (PWA) ---
  // O beforeinstallprompt já era capturado, mas o único caminho pra usá-lo era
  // um item escondido no menu de conta — ou seja, quem não fuça o menu nunca
  // soube que dá pra instalar. E instalado é onde as coisas que já existem
  // passam a valer: abre offline, os atalhos aparecem, o push chega e a
  // bolinha no ícone (setAppBadge) faz sentido.
  //
  // Aparece UMA vez, no toque, e só pra quem já tem o que proteger: coleção com
  // 10+ cartas. Convidar quem acabou de chegar a instalar um app é o anúncio
  // que todo mundo fecha sem ler — e queima a única chance de perguntar.
  const PWA_INVITE_KEY = "tcg-pwa-invite-v1";
  function conviteJaResolvido() {
    try { return !!localStorage.getItem(PWA_INVITE_KEY); } catch (e) { return true; }
  }
  function fechaConvite(elemento, motivo) {
    try { localStorage.setItem(PWA_INVITE_KEY, motivo); } catch (e) { /* segue */ }
    if (elemento) elemento.remove();
  }
  function initInstallInvite() {
    // O beforeinstallprompt do Chrome costuma chegar DEPOIS do boot (ele espera
    // um sinal de engajamento com a página). Tentar uma vez só no carregamento
    // fazia o convite nunca nascer no aparelho mais comum — por isso a mesma
    // função também escuta o evento que o captura.
    document.addEventListener("sleevu:installable", tentaConvite);
    tentaConvite();
  }
  function tentaConvite() {
    if (document.querySelector(".pwa-invite")) return;
    if (conviteJaResolvido() || !canInstallPWA()) return;
    try { if (!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches)) return; } catch (e) { return; }
    let cartas = 0;
    try { cartas = GAME_SLUGS.reduce((n, g) => n + createCollectionStore(g).totalQuantity(), 0); } catch (e) { return; }
    if (cartas < 10) return;

    const el = document.createElement("div");
    el.className = "pwa-invite";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", t("pwa.invite.title"));
    el.innerHTML = `<div class="pwa-invite-txt">
        <strong>${escapeHtml(t("pwa.invite.title"))}</strong>
        <span>${escapeHtml(t("pwa.invite.body"))}</span>
      </div>
      <div class="pwa-invite-acts">
        <button type="button" class="pwa-invite-no">${escapeHtml(t("pwa.invite.dismiss"))}</button>
        <button type="button" class="pwa-invite-yes">${escapeHtml(t("pwa.invite.cta"))}</button>
      </div>`;
    document.body.appendChild(el);
    el.querySelector(".pwa-invite-no").addEventListener("click", () => fechaConvite(el, "no"));
    el.querySelector(".pwa-invite-yes").addEventListener("click", () => {
      fechaConvite(el, "yes");
      pwaInstallFlow();
    });
  }

  // Instalar de verdade: prompt nativo no Android, folha de instruções no iOS
  // (que não tem prompt nenhum). Compartilhada pelo convite e pelo item do menu.
  async function pwaInstallFlow() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      try { await deferredInstallPrompt.userChoice; } catch (e) { /* ignora */ }
      deferredInstallPrompt = null;
      document.dispatchEvent(new CustomEvent("sleevu:installable"));
      return;
    }
    if (isIOSDevice()) mostraFolhaIOS();
  }

  // O iOS não expõe beforeinstallprompt: instalar lá é um fluxo de dois passos
  // dentro do Safari. Isso era um window.alert — texto corrido, sem o desenho
  // do botão, e suprimido em webview (Instagram/Facebook), onde simplesmente
  // não acontecia nada. Agora é uma folha com os dois passos numerados.
  function mostraFolhaIOS() {
    const existente = document.querySelector(".ios-sheet");
    if (existente) existente.remove();
    const el = document.createElement("div");
    el.className = "ios-sheet";
    el.innerHTML = `<div class="ios-sheet-backdrop" data-ios-close></div>
      <section class="ios-sheet-panel" role="dialog" aria-modal="true" aria-label="${escapeAttribute(t("pwa.ios.title"))}">
        <button type="button" class="ios-sheet-x" data-ios-close aria-label="${escapeAttribute(t("modal.close"))}">${CLOSE_ICON}</button>
        <h2>${escapeHtml(t("pwa.ios.title"))}</h2>
        <ol class="ios-sheet-steps">
          <li><span class="ios-sheet-n">1</span> ${escapeHtml(t("pwa.ios.step1"))} <span class="ios-sheet-icon" aria-hidden="true">&#x2934;</span></li>
          <li><span class="ios-sheet-n">2</span> ${escapeHtml(t("pwa.ios.step2"))}</li>
        </ol>
      </section>`;
    document.body.appendChild(el);
    el.addEventListener("click", (event) => {
      if (event.target.closest("[data-ios-close]")) el.remove();
    });
  }

  // --- Versão nova disponível ---
  // O site publica todo dia às 06:20. O service worker faz skipWaiting, então a
  // troca acontece sozinha — só que a PÁGINA aberta segue rodando o código
  // velho. Pior: o SW novo apaga o cache da leva anterior e o Pages só serve a
  // leva atual, então tudo que a página velha ainda fosse pedir (o editor de UI,
  // a folha de outra área, um idioma trocado) já não existe — era o Portfólio
  // "antigo e quebrado" antes do novo (2026-09-14). Um aviso de 12 s não
  // resolvia isso: quem não clicava seguia numa página que só ia piorar.
  //
  // Agora a página pergunta ao SW novo qual é o build dele e compara com o
  // dela (<meta name="sleevu-build">, carimbado no deploy pelo hash-assets):
  //   - mesmo build: nada a fazer (a página já é a nova — acontece quando a
  //     navegação foi à rede antes de o SW atualizar);
  //   - build diferente (ou sem resposta): recarrega sozinha assim que for
  //     seguro — ninguém digitando, nenhum modal aberto, nenhuma sincronização
  //     no meio. Enquanto não for, o aviso fica na tela (sem sumir) e a
  //     verificação repete até poder.
  // Em dev (sem hash, sem meta) o build dos dois lados é vazio: igual, nada
  // a fazer — lá a navegação já é rede-primeiro e os assets são revalidados.
  function buildDaPagina() {
    const meta = document.querySelector('meta[name="sleevu-build"]');
    return (meta && meta.getAttribute("content")) || "";
  }
  function buildDoServiceWorker() {
    return new Promise((resolve) => {
      const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
      if (!sw) { resolve(null); return; }
      const timer = setTimeout(() => resolve(null), 1500);
      try {
        const canal = new MessageChannel();
        canal.port1.onmessage = (event) => {
          clearTimeout(timer);
          resolve(event.data && typeof event.data.build === "string" ? event.data.build : null);
        };
        sw.postMessage({ type: "sleevu:build" }, [canal.port2]);
      } catch (e) { clearTimeout(timer); resolve(null); }
    });
  }
  // Recarregar agora atrapalharia alguém? Campo de texto com foco (nome de
  // deck, busca, nota), modal/diálogo aberto ou uma sincronização em curso
  // (pageLoading) — em qualquer desses, espera.
  function podeRecarregarSozinho() {
    try {
      const ativo = document.activeElement;
      if (ativo && (ativo.tagName === "TEXTAREA" || ativo.isContentEditable
        || (ativo.tagName === "INPUT" && !/^(button|submit|checkbox|radio|range|file|reset|hidden)$/i.test(ativo.type || "text")))) return false;
      // Só diálogo VISÍVEL conta; a paleta em modo página (/search) tem
      // role="dialog" por acessibilidade mas é a própria tela, não um modal.
      const modal = Array.from(document.querySelectorAll('dialog[open], [role="dialog"], [aria-modal="true"]'))
        .some((el) => !el.closest(".cmdk-page") && el.getClientRects().length > 0);
      if (modal) return false;
      // data-ocupado no <html>: a página guarda algo que só existe em memória
      // (o Centering Tool, com a foto carregada; docs/PLANO-CENTERING-V2.md
      // §5.3). Recarregar por versão nova jogaria a foto fora justamente na
      // volta do app da câmera, quando o visibilitychange chama o update().
      if (pageLoadingCount > 0 || document.documentElement.hasAttribute("data-ocupado")) return false;
      return true;
    } catch (e) { return true; }
  }
  function toastVersaoNova(persistente) {
    try {
      if (document.querySelector(".undo-toast[data-update]")) return;
      const el = document.createElement("div");
      el.className = "undo-toast";
      el.dataset.update = "1";
      el.setAttribute("role", "status");
      el.innerHTML = `<span>${escapeHtml(t("update.available"))}</span><button type="button" class="undo-toast-btn">${escapeHtml(t("update.action"))}</button>`;
      document.body.appendChild(el);
      el.querySelector("button").addEventListener("click", () => window.location.reload());
      if (!persistente) setTimeout(() => { el.remove(); }, 12000);
    } catch (e) { /* aviso é cortesia: nunca atrapalha a página */ }
  }
  let recarregandoVersaoNova = false;
  async function versaoNovaAssumiu() {
    if (recarregandoVersaoNova) return;
    const meu = buildDaPagina();
    const dele = await buildDoServiceWorker();
    if (dele !== null && dele === meu) return; // a página já é desta leva (ou dev)
    recarregandoVersaoNova = true;
    const tenta = () => {
      if (!podeRecarregarSozinho()) { toastVersaoNova(true); setTimeout(tenta, 3000); return; }
      window.location.reload();
    };
    tenta();
  }

  // --- Erro de catálogo com saída ---
  // Antes: "Não foi possível carregar o catálogo: Failed to fetch" — o texto do
  // NAVEGADOR, em inglês, colado numa frase em português, e sem nada a fazer
  // além de adivinhar que era pra dar F5. Quem está num 4G oscilante (a maior
  // parte do público) lê isso como defeito do site.
  //
  // Agora: uma frase que diz o que aconteceu, um botão que resolve, e o detalhe
  // técnico no title — continua acessível pra quem for investigar, sem ocupar a
  // tela de quem só quer as cartas de volta.
  function mostraErroDeCatalogo(elemento, erro) {
    if (!elemento) return;
    const semRede = typeof navigator !== "undefined" && navigator.onLine === false;
    elemento.textContent = "";
    const frase = document.createElement("span");
    frase.textContent = t(semRede ? "error.offline" : "error.catalogSoft");
    if (erro && erro.message) frase.setAttribute("title", String(erro.message));
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "secondary";
    botao.style.marginLeft = "10px";
    botao.textContent = t("action.retry");
    // Recarregar e não "rechamar o loader": as seis telas que caem aqui têm
    // caminhos de carga diferentes (algumas memoizam a promise, outras não), e
    // um reload é a única retentativa que funciona igual em todas.
    botao.addEventListener("click", () => window.location.reload());
    elemento.appendChild(frase);
    elemento.appendChild(botao);
    elemento.hidden = false;
  }

  // --- Aviso de armazenamento cheio ---
  // Quota do localStorage estourada = a escrita FALHOU e a mudança do usuário não
  // persistiu. Isso nunca pode ser silencioso: mostra um toast (1x por página,
  // com tempo maior — é um aviso sério, não açúcar) e registra como erro no
  // rastreio first-party pra aparecer no /admin.
  let storageFullNotified = false;
  // Retorno TÁTIL dos momentos em que algo entrou na coleção. É o detalhe que
  // separa app nativo de site no celular: o dedo sente que a ação pegou, sem
  // precisar procurar a confirmação na tela. É o ÚNICO ponto que toca o motor
  // de vibração — chamador nenhum usa navigator.vibrate direto, senão a regra
  // de movimento reduzido e o fallback do iOS abaixo ficam pela metade.
  //
  // Android (Chrome, Firefox, Samsung): Vibration API, aceita duração ou
  // padrão ([20, 50, 20]). Só dispara depois de uma interação do usuário na
  // página — todos os chamadores estão em handlers de toque/clique.
  //
  // iOS não expõe a Vibration API, nem em PWA instalada (todo navegador de
  // lá é WebKit). O que existe (set/2026) é um efeito colateral: desde o
  // iOS 18 o Safari dá um "tick" háptico nativo quando um
  // <input type="checkbox" switch> muda de estado por interação. Então, sem
  // navigator.vibrate e com tela de toque, alterna-se um switch escondido
  // dentro do mesmo gesto do usuário. É um toque fixo (sem duração nem
  // padrão) e comportamento não documentado como API: enfeite, nunca algo
  // de que a interface dependa. Se a Apple fechar a porta, só some o tátil.
  //
  // Não vibra com movimento reduzido ligado: quem pede menos estímulo está
  // pedindo menos estímulo, não só menos animação.
  let hapticSwitch = null;
  function tickIOS() {
    // Sem tela de toque não há motor pra bater (Mac, desktop) — e no iPadOS
    // o UA se diz Mac, então a pista é maxTouchPoints, não o user-agent.
    if (!(navigator.maxTouchPoints > 0) || !document.body) return;
    if (!hapticSwitch) {
      const label = document.createElement("label");
      label.setAttribute("aria-hidden", "true");
      label.hidden = true;
      const input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("switch", "");
      input.tabIndex = -1;
      label.appendChild(input);
      document.body.appendChild(label);
      hapticSwitch = label;
    }
    // Clicar no label (não no input) é o que o Safari trata como toggle por
    // interação; setar .checked direto não gera o tick.
    hapticSwitch.click();
  }
  function vibrar(ms) {
    try {
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      if (navigator.vibrate) navigator.vibrate(ms);
      else tickIOS();
    } catch (e) { /* sem suporte: segue sem tátil */ }
  }

  // `revertido`: a alteração foi DESFEITA na interface (store registrado voltou
  // ao disco) — a mensagem diz isso, em vez do "pode não ter sido salva". O
  // aviso repete a cada tentativa se o toast anterior já sumiu: quem continua
  // clicando precisa ver por que nada "pega". O erro só é logado uma vez.
  let storageFullToast = null;
  function notifyStorageFull(revertido) {
    if (!storageFullNotified) {
      storageFullNotified = true;
      try { logClientError("localStorage quota exceeded", "storage", "armazenamento"); } catch (e) { /* segue pro toast */ }
    } else if (storageFullToast && storageFullToast.isConnected) return;
    try {
      const el = document.createElement("div");
      el.className = "undo-toast";
      el.setAttribute("role", "alert");
      el.innerHTML = `<span>${escapeHtml(t(revertido ? "storage.writeFailed" : "storage.full"))}</span>`;
      document.body.appendChild(el);
      storageFullToast = el;
      setTimeout(() => el.remove(), 15000);
    } catch (e) { /* sem DOM (muito cedo): o flag evita loop e o erro já foi logado */ }
  }

  // --- "Modo investidor": vendas REALIZADAS (sold) + custo pago (costs) ---
  // Globais (cross-game), sincronizados via SYNC_KEYS (LWW do bloco, como graded)
  // e incluídos no backup JSON. PRIVADOS: nunca entram no perfil público.
  const SOLD_KEY = "tcg-collector-collection-sold-v1";
  const COSTS_KEY = "tcg-collector-collection-costs-v1";

  // Vendas realizadas: cada registro é um FATO histórico (carta, variante,
  // condição, valor, moeda em que foi digitado, custo pago na época e data).
  // Vender remove a cópia da coleção — o registro é o que resta dela.
  // UMA instância por store global (sold/costs/wishTargets), pela mesma razão do
  // collectionStoreCache lá em cima: cada instância guarda o blob em MEMÓRIA e
  // save() grava a cópia inteira por cima da chave. Dois stores vivos do mesmo
  // dado — o da página de Vendas e o que o popup da carta cria pra "Paguei" —
  // faziam a última escrita apagar a anterior em silêncio.
  let soldStoreInstance = null;
  function createSoldStore() {
    if (!soldStoreInstance) soldStoreInstance = buildSoldStore();
    return soldStoreInstance;
  }
  function buildSoldStore() {
    let data = { items: {}, order: [], updatedAt: 0 };
    try { const raw = JSON.parse(localStorage.getItem(SOLD_KEY) || "null"); if (raw && raw.items) data = raw; } catch (e) { /* começa vazio */ }
    if (!Array.isArray(data.order)) data.order = [];
    // Quota estourada aqui é grave: quem chama (sales.js) REMOVE a cópia da
    // coleção depois de add() retornar, então engolir o erro apagava a carta
    // sem deixar o registro da venda no lugar dela.
    const save = () => { data.updatedAt = Date.now(); try { localStorage.setItem(SOLD_KEY, JSON.stringify(data)); marcaSuja(SOLD_KEY); } catch (e) { notifyStorageFull(); } };
    const uid = () => "v_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    return {
      any: () => data.order.some((k) => data.items[k]),
      // Mais recente primeiro (ordem de registro).
      list: () => data.order.filter((k) => data.items[k]).map((k) => {
        const e = data.items[k];
        return {
          sid: k, cardId: e.cardId, variant: e.variant || "Normal", cond: e.cond || "NM",
          price: Number(e.price) || 0, paid: Number(e.paid) || 0, cur: e.cur || "BRL", date: e.date || "",
          // `fee` = taxa/frete que saiu do seu bolso na venda (mesma moeda do
          // preço). `brl` = o valor em reais NA DATA da venda; ver o add().
          fee: Number(e.fee) || 0, brl: Number(e.brl) || 0, paidBrl: Number(e.paidBrl) || 0, feeBrl: Number(e.feeBrl) || 0
        };
      }),
      add(rec) {
        const sid = uid();
        const cur = rec.cur || getCurrency();
        // CÂMBIO CONGELADO: guarda também o valor em BRL do dia da venda. Sem
        // isso, uma venda em dólar mudava de resultado toda vez que o câmbio
        // mexia — e resultado REALIZADO não flutua: o dinheiro já entrou. O
        // campo em moeda original fica pra exibir na moeda em que foi feita.
        const brl = toBrl(rec.price, cur);
        const paidBrl = toBrl(rec.paid, cur);
        const feeBrl = toBrl(rec.fee, cur);
        data.items[sid] = {
          cardId: rec.cardId, variant: rec.variant || "Normal", cond: rec.cond || "NM",
          price: Math.round((Number(rec.price) || 0) * 100) / 100,
          paid: Math.round((Number(rec.paid) || 0) * 100) / 100,
          fee: Math.round((Number(rec.fee) || 0) * 100) / 100,
          cur: cur, date: rec.date || new Date().toISOString().slice(0, 10)
        };
        // Só grava o congelado quando o câmbio estava carregado — número errado
        // é pior que número ausente (quem lê cai no valor em moeda original).
        if (brl != null) data.items[sid].brl = Math.round(brl * 100) / 100;
        if (paidBrl != null) data.items[sid].paidBrl = Math.round(paidBrl * 100) / 100;
        if (feeBrl != null) data.items[sid].feeBrl = Math.round(feeBrl * 100) / 100;
        data.order.unshift(sid);
        save();
        // Preço da Comunidade, série VENDAS: é o sinal mais valioso do agregado
        // (preço que alguém realmente pagou, não pedida). Convertido pra BRL —
        // sem câmbio carregado a gente DESISTE em vez de mandar número errado.
        // `rec.game` vem de quem registra (a venda é global, então a store não
        // sabe o jogo); sem ele cai no jogo da sessão. Vai o preço CHEIO: o que
        // interessa ao agregado é por quanto a carta saiu, não quanto sobrou pro
        // vendedor depois da comissão do site.
        if (brl != null) {
          contributePrice({
            game: rec.game, cardId: rec.cardId, variant: rec.variant || "Normal",
            cond: rec.cond || "NM", kind: "sold", valueBrl: brl
          });
        }
        return sid;
      },
      remove(sid) { if (data.items[sid]) { delete data.items[sid]; data.order = data.order.filter((x) => x !== sid); save(); } }
    };
  }
  function readSoldList() { return createSoldStore().list(); }

  // Taxa padrão de venda (%), lembrada entre vendas: quem vende pela Liga informa
  // a comissão uma vez e ela vem pré-preenchida nas próximas. Global (não por
  // jogo) — é uma característica de ONDE você vende, não do que você vende.
  const SALE_FEE_KEY = "tcg-collector-pref-sale-fee";
  function getSaleFeePct() {
    try { const v = Number(localStorage.getItem(SALE_FEE_KEY)); return v > 0 && v < 100 ? v : 0; } catch (e) { return 0; }
  }
  function setSaleFeePct(pct) {
    const v = Math.max(0, Math.min(99, Number(pct) || 0));
    try { if (v > 0) localStorage.setItem(SALE_FEE_KEY, String(v)); else localStorage.removeItem(SALE_FEE_KEY); } catch (e) { /* ignora */ }
  }

  // Os números de UMA venda na moeda atual. Uma fórmula só pras duas telas que
  // mostram vendas (Vendas e Portfólio) — foi ter duas contas do patrimônio que
  // já fez Coleção e Portfólio discordarem.
  //
  // Prefere o BRL CONGELADO na data da venda; cai na moeda original quando o
  // registro é anterior a esse campo (ou o câmbio não tinha carregado). Assim o
  // resultado de uma venda antiga em dólar não muda quando o dólar muda.
  //   liquido = preço − taxa      (o que de fato entrou no bolso)
  //   pnl     = líquido − pago    (o resultado realizado; só com custo)
  function soldValues(it) {
    const conv = (brl, orig) => (brl > 0 ? moneyToCurrent(brl, "BRL") : moneyToCurrent(orig, it.cur));
    const price = conv(it.brl, it.price);
    const paid = conv(it.paidBrl, it.paid);
    const fee = conv(it.feeBrl, it.fee);
    return { price, paid, fee, net: price - fee, pnl: price - fee - paid, hasCost: (Number(it.paid) || 0) > 0 };
  }

  // Custo pago por carta×variante (UNITÁRIO, na moeda em que foi digitado).
  // Simplificação deliberada (vs. lotes por cópia do Collectr): 1 custo médio
  // por variante é o 80/20 de "fácil de usar".
  let costsStoreInstance = null;
  function createCostsStore() {
    if (!costsStoreInstance) costsStoreInstance = buildCostsStore();
    return costsStoreInstance;
  }
  function buildCostsStore() {
    let data = { costs: {}, updatedAt: 0 };
    try { const raw = JSON.parse(localStorage.getItem(COSTS_KEY) || "null"); if (raw && raw.costs) data = raw; } catch (e) { /* começa vazio */ }
    const save = () => { data.updatedAt = Date.now(); try { localStorage.setItem(COSTS_KEY, JSON.stringify(data)); marcaSuja(COSTS_KEY); } catch (e) { notifyStorageFull(); } };
    const keyOf = (cardId, variant) => `${cardId}|${variant}`;
    return {
      get(cardId, variant) { const e = data.costs[keyOf(cardId, variant)]; return e ? { v: Number(e.v) || 0, cur: e.cur || "BRL" } : null; },
      set(cardId, variant, value, cur) {
        const k = keyOf(cardId, variant), v = Number(value) || 0;
        if (v > 0) data.costs[k] = { v: Math.round(v * 100) / 100, cur: cur || getCurrency() };
        else delete data.costs[k]; // limpar o campo apaga o custo
        save();
      },
      any: () => Object.keys(data.costs).length > 0,
      entries: () => Object.entries(data.costs).map(([k, e]) => {
        const i = k.indexOf("|");
        return { cardId: k.slice(0, i), variant: k.slice(i + 1), v: Number(e.v) || 0, cur: e.cur || "BRL" };
      })
    };
  }
  // ── Itens MANUAIS/SELADOS (booster box, ETB, lata, item fora do catálogo) ──
  // F4 do PLANO-UX: a reclamação nº 1 de catálogo no Collectr é item faltando
  // SEM opção de criar manual. Escopo fiel às decisões do projeto: preço
  // MANUAL (nada de backend de preço em runtime) e sem foto. Store GLOBAL,
  // SINCRONIZADO (SYNC_KEYS.manual, LWW de bloco como as pastas) e no backup
  // JSON. NÃO soma ao patrimônio: o invariante "Portfólio bate com a Coleção
  // no centavo" tem uma fórmula só, e mexer nela é decisão do Fernando (a
  // seção diz isso na tela).
  // Item: { n: nome, g: jogo|"" (geral), q, v: valor unit., cur, c: pago
  // unit. opcional, ccur, t: criado em }.
  const MANUAL_ITEMS_KEY = "tcg-collector-manual-items-v1";
  let manualItemsStoreInstance = null;
  function createManualItemsStore() {
    if (!manualItemsStoreInstance) manualItemsStoreInstance = buildManualItemsStore();
    return manualItemsStoreInstance;
  }
  function buildManualItemsStore() {
    let data = { order: [], items: {}, updatedAt: 0 };
    try { const raw = JSON.parse(localStorage.getItem(MANUAL_ITEMS_KEY) || "null"); if (raw && raw.items) data = raw; } catch (e) { /* começa vazio */ }
    // marcaSuja: sem ela o laço de push dorme sobre a escrita direta (mesmo
    // carimbo que o folder store da Coleção faz).
    const save = () => { data.updatedAt = Date.now(); try { localStorage.setItem(MANUAL_ITEMS_KEY, JSON.stringify(data)); marcaSuja(MANUAL_ITEMS_KEY); } catch (e) { notifyStorageFull(); } };
    return {
      // A chave, pra quem precisa tirar snapshot antes de apagar (toastUndo).
      // Mesmo padrão do store de listas, que expõe STORAGE_KEY.
      STORAGE_KEY: MANUAL_ITEMS_KEY,
      list: () => data.order.map((id) => Object.assign({ id }, data.items[id])).filter((x) => x && x.n),
      get: (id) => data.items[id] || null,
      add(item) {
        const id = "mi" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        data.items[id] = item;
        data.order.unshift(id);
        save();
        return id;
      },
      update(id, patch) { if (!data.items[id]) return; Object.assign(data.items[id], patch); save(); },
      remove(id) { delete data.items[id]; data.order = data.order.filter((x) => x !== id); save(); }
    };
  }

  // Preço-alvo da wishlist (por carta, global): "me avisa quando chegar a R$X".
  // v:0 fica gravado como tombstone (remoção que não ressuscita no merge).
  let wishTargetsStoreInstance = null;
  function createWishTargetsStore() {
    if (!wishTargetsStoreInstance) wishTargetsStoreInstance = buildWishTargetsStore();
    return wishTargetsStoreInstance;
  }
  function buildWishTargetsStore() {
    let data = { targets: {}, updatedAt: 0 };
    try { const raw = JSON.parse(localStorage.getItem(SYNC_KEYS.wishTargets) || "null"); if (raw && raw.targets) data = raw; } catch (e) { /* começa vazio */ }
    const save = () => { data.updatedAt = Date.now(); scheduleWrite(SYNC_KEYS.wishTargets, () => JSON.stringify(data)); };
    return {
      get(cardId) { const e = data.targets[cardId]; return e && Number(e.v) > 0 ? { v: Number(e.v), cur: e.cur || "BRL" } : null; },
      set(cardId, value, cur) {
        const v = Number(value) || 0;
        data.targets[cardId] = { v: v > 0 ? Math.round(v * 100) / 100 : 0, cur: cur || getCurrency() };
        save();
      },
      entries: () => Object.entries(data.targets)
        .filter(([, e]) => Number(e.v) > 0)
        .map(([cardId, e]) => ({ cardId, v: Number(e.v), cur: e.cur || "BRL" }))
    };
  }

  // Converte um {v, cur} histórico pra moeda atual (fallback: valor cru).
  function moneyToCurrent(v, cur) { const r = convertMoney(v, cur || "BRL", getCurrency()); return r == null ? (Number(v) || 0) : r; }

  // Slabs graded valorados (moeda atual): valor manual (se >0) ou o automático
  // (PSA 9/10 via PPT). `gameOf(cardId)` atribui o jogo (a store de graded é global
  // e não guarda o jogo). Usado pelo total da Coleção e pelo Portfólio — uma fonte
  // só, pra os dois baterem.
  function gradedSlabsValued(gameOf) {
    return readGradedList().map((it) => ({
      cardId: it.cardId, variant: it.variant, company: it.company, grade: it.grade, pristine: it.pristine,
      game: gameOf ? gameOf(it.cardId) : null,
      value: it.value > 0 ? it.value : (gradedValue({ id: it.cardId }, it.company, it.grade).value || 0)
    }));
  }
  function gradedTotalValue(gameOf, gameFilter, cardOf) {
    return gradedSlabsValued(gameOf).reduce((s, x) => {
      // "vintage" é corte por CARTA, não por jogo: precisa da carta do slab
      // (cardOf, o cardsById da página). Sem ela o slab fica fora da soma.
      const entra = gameFilter === VINTAGE_FILTER
        ? isVintageCard(cardOf ? cardOf(x.cardId) : null)
        : (!gameFilter || gameFilter === "all" || x.game === gameFilter);
      return entra ? s + (x.value || 0) : s;
    }, 0);
  }

  // Ids das cartas que estão em slab. Quem carrega o catálogo precisa somá-los
  // aos ids possuídos: graduar e TIRAR a cópia raw (o caminho certo, senão a
  // carta conta duas vezes) fazia o id sumir de knownCardIds — e aí nenhuma
  // página carregava a carta. O slab então desaparecia da Graded, o valor
  // automático PSA virava zero e o `gameOf` sem carta jogava o slab no jogo
  // errado (caía no padrão) na composição do Portfólio.
  //
  // A store de graded é GLOBAL e não guarda o jogo, então esses ids são pedidos
  // a todos os jogos — id de outro jogo é no-op no loader (mesmo padrão que o
  // portfolio.js já usa pros ids de lista sem jogo).
  function gradedCardIds() {
    return [...new Set(readGradedList().map((it) => it && it.cardId).filter(Boolean))];
  }

  // Mapa {jogo: [ids]} pra carga do catálogo nas páginas que mostram a coleção:
  // o que você TEM + o que está em slab + o que o chamador pedir a mais (a
  // wishlist, no Portfólio). UMA função pras quatro páginas (Hub, Coleção,
  // Portfólio, Graded) não voltarem a divergir sobre o que entra na carga.
  function collectionLoadIds(ownedByGame, extraByGame) {
    const graded = gradedCardIds();
    return Object.fromEntries(GAME_SLUGS.map((g) => {
      const owned = (ownedByGame && ownedByGame[g]) ? ownedByGame[g].knownCardIds() : [];
      const extra = (extraByGame && extraByGame[g]) || [];
      return [g, [...new Set(owned.concat(extra, graded))]];
    }));
  }

  // ── Quanto vale a sua coleção ──────────────────────────────────────────────
  // UMA conta, usada por toda tela que mostra esse número: Coleção, Portfólio e
  // Hub. Antes cada uma tinha a sua e elas discordavam:
  //
  //   · a Coleção fazia `card.variants || [defaultVariant(card)]`. Array VAZIO é
  //     truthy em JS, então carta que vem do catálogo com `variants: []` (existe:
  //     pop2-9, pop6-1…) não iterava variante nenhuma e entrava valendo ZERO. O
  //     Portfólio testava o `.length` e caía na variante padrão — que é onde a
  //     carta de fato está guardada, porque quem adiciona usa defaultVariant().
  //     Quem tinha uma dessas via a Coleção MENOR que o Portfólio.
  //   · o Hub não calculava nada: lia um retrato que só o Portfólio grava em
  //     cookie. Ou seja, mostrava o valor de quando você abriu o Portfólio pela
  //     última vez — e nada para o jogo cujo Portfólio você nunca abriu.
  //
  // `cards` pode conter repetido (a carga por chunk traz o set inteiro): a
  // dedupe por id é feita aqui, senão a mesma carta entraria duas vezes.
  function collectionValueLines(cards, owned, prices, options) {
    const { gameFilter } = options || {};
    const lines = [];
    let totalCopies = 0, pricedCopies = 0, total = 0;
    const vistos = new Set();
    (cards || []).forEach((card) => {
      if (!card || vistos.has(card.id)) return;
      vistos.add(card.id);
      if (!cardMatchesGameFilter(card, gameFilter)) return;
      const variants = cardVariants(card);
      variants.forEach((variant) => {
        owned.conditionBreakdown(card.id, variant).forEach(({ condition, quantity }) => {
          totalCopies += quantity;
          const val = cardValue(card, variant, prices, condition);
          if (val.value > 0) {
            pricedCopies += quantity;
            total += val.value * quantity;
            lines.push({ card, variant, condition, quantity, unit: val.value, total: val.value * quantity, estimated: val.estimated, source: val.source });
          }
        });
      });
    });
    return { lines, totalCopies, pricedCopies, total };
  }

  // Patrimônio = cartas soltas + slabs graded. É o número grande da Coleção, do
  // Portfólio e do Hub.
  function collectionNetWorth(cards, owned, prices, options) {
    const { gameOf, gameFilter, cardOf } = options || {};
    const raw = collectionValueLines(cards, owned, prices, { gameFilter }).total;
    const graded = gradedTotalValue(gameOf, gameFilter, cardOf);
    return { raw, graded, total: raw + graded };
  }

  // Soma o valor (variante padrão, NM) de uma lista de cartas, na moeda atual.
  // `unpriced` = quantas ficaram FORA da soma por não terem preço (a soma é um
  // piso "≥" quando unpriced > 0 — quem consome decide como sinalizar).
  function sumCardsValue(cards, prices) {
    let total = 0, unpriced = 0;
    (cards || []).forEach((card) => {
      const v = cardValue(card, defaultVariant(card), prices, DEFAULT_CONDITION);
      if (v && v.value) total += v.value; else unpriced++;
    });
    return { value: total, currency: currentCurrency, unpriced };
  }

  const MESSAGES = window.TCG_MESSAGES || {};

  // Chave que falta no idioma cai no INGLÊS, a versão internacional do site,
  // e só depois no português (2026-12-03; antes caía direto no pt). Hoje as
  // três tabelas estão completas (o check.mjs cobra), então isto vale pra um
  // idioma novo que entre aos poucos: quem lê em francês vê inglês no que
  // faltar, não português. Ver docs/IDIOMAS.md.
  function t(key, vars) {
    const table = MESSAGES[currentLanguage] || MESSAGES.en || MESSAGES.pt || {};
    let text = table[key];
    if (text == null && MESSAGES.en) text = MESSAGES.en[key];
    if (text == null && MESSAGES.pt) text = MESSAGES.pt[key];
    if (text == null) return key;
    // Multi-TCG: {game} vira o nome do jogo atual (Pokémon / Lorcana), pra uma
    // mesma chave servir todos os jogos (ex.: "Sua coleção de {game}").
    if (text.indexOf("{game}") >= 0) {
      text = text.split("{game}").join((window.SLEEVU && window.SLEEVU.name) || "Pokémon");
    }
    if (vars) {
      Object.entries(vars).forEach(([name, value]) => {
        text = text.split(`{${name}}`).join(value);
      });
    }
    return text;
  }

  function tn(key, n, vars) {
    return t(`${key}.${n === 1 ? "one" : "other"}`, Object.assign({ n }, vars));
  }

  function getLanguage() {
    return currentLanguage;
  }

  function getLocale() {
    return currentLanguageMeta.locale;
  }

  function applyTranslations(root) {
    const scope = root || document;
    document.documentElement.lang = currentLanguageMeta.htmlLang;
    scope.querySelectorAll("[data-i18n]").forEach((element) => {
      element.textContent = t(element.dataset.i18n);
    });
    // ATENÇÃO (segurança): data-i18n-html injeta HTML sem escape. Só use com
    // chaves cujo valor é HTML CONSTANTE e confiável (ex.: textos com <a>). Nunca
    // passe dado de usuário/catálogo por aqui — para texto dinâmico use data-i18n
    // (textContent) ou interpole via escapeHtml antes.
    scope.querySelectorAll("[data-i18n-html]").forEach((element) => {
      element.innerHTML = t(element.dataset.i18nHtml);
    });
    scope.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
      element.placeholder = t(element.dataset.i18nPlaceholder);
    });
    scope.querySelectorAll("[data-i18n-title]").forEach((element) => {
      element.setAttribute("title", t(element.dataset.i18nTitle));
    });
    // aria-label: o rótulo que o leitor de tela ANUNCIA. Os construídos por JS
    // já saíam traduzidos (passam por t()); os escritos direto no HTML ficavam
    // em português fixo — 148 deles — então quem usa o site em inglês ou
    // espanhol ouvia "Páginas" e "Resumo da coleção" no meio da navegação.
    scope.querySelectorAll("[data-i18n-aria]").forEach((element) => {
      element.setAttribute("aria-label", t(element.dataset.i18nAria));
    });
  }

  // Constrói a navegação das páginas: Início | Pokémon ▾ (Pokédex, Sets,
  // Artistas) | Coleção. O HTML só informa a página ativa via data-active-page.
  function initPageNav() {
    // Skip link (a11y): primeiro tabstop de toda página, pula header + nav direto
    // pro conteúdo. Injetado aqui em vez de repetido em 31 HTMLs. tabindex=-1 no
    // <main> deixa o foco pousar nele de fato (o :focus-visible não morde foco
    // programático, então não pinta outline no clique).
    const main = document.querySelector("main");
    if (main && !document.querySelector(".skip-link")) {
      if (!main.id) main.id = "main";
      if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
      const skip = document.createElement("a");
      skip.className = "skip-link";
      skip.href = "#" + main.id;
      // O clique é tratado aqui em vez de deixar o navegador seguir o "#main"
      // (2026-09-30): com <base href="/"> (collection.html, que também serve o
      // perfil em /users/<handle>, blog-post.html e 404.html) o href relativo
      // resolve em "/#main", e o Enter no "Pular para o conteúdo" levava pra
      // HOME. Montar o href com o caminho da página não bastaria: o perfil troca
      // o caminho por pushState a cada aba e grupo, e um href fixo no
      // carregamento recarregaria a página na aba velha. O focus() rola até o
      // <main> como o "#main" rolava; o href fica só pra ele continuar sendo
      // link (focável e anunciado assim), e de brinde a URL não ganha "#main"
      // nem entrada a mais no histórico.
      skip.addEventListener("click", (e) => { e.preventDefault(); main.focus(); });
      skip.textContent = t("a11y.skip");
      document.body.insertBefore(skip, document.body.firstChild);
    }

    const nav = document.querySelector(".page-nav[data-active-page]");
    if (!nav) return;

    let active = nav.dataset.activePage;
    if (active === "detail") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("scope") === "collection") {
        active = "collection";
      } else {
        // O endereço /games/<jogo>/<set> não tem ?type=: o game.js deduz pelo
        // caminho (sem isto a tela de set acendia a aba Pokédex).
        const type = (window.SLEEVU && window.SLEEVU.tipo) || sp.get("type");
        active = type === "set" ? "sets" : type === "artist" ? "artists" : type === "trainer" ? "trainers" : "pokedex";
      }
    }
    // Vintage (2026-11-12) tem item próprio: a página do acervo (vintage.html)
    // e as telas de um jogo que saiu de linha (/games/<vintage>…, que o
    // game.js marca em SLEEVU.vintage) acendem ele, e não "Jogos".
    const vintageActive = active === "vintage" || !!(window.SLEEVU && window.SLEEVU.vintage);
    const exploreActive = !vintageActive && ["pokedex", "lore", "trainers", "sets", "artists", "cards", "hub"].includes(active);
    // "Meus Decks" é página PESSOAL (entra pelo Dashboard), então acende a
    // Coleção — diferente de "Decks", que é a galeria PÚBLICA e tem item próprio.
    // O Portfólio também (2026-11-19): saiu do topo e mora no painel da Coleção.
    const collectionActive = ["dashboard", "collection", "wishlist", "binders", "sales", "mydecks", "pastas", "portfolio"].includes(active);
    // "Mais" (2026-10-01): as ferramentas. O Guia de condição e o
    // Sleeves moram nele (não na Coleção) desde que viraram ferramentas do
    // site; a Troca veio da Coleção em 2026-10-27, quando deixou de exigir
    // conta e virou página pública como as outras.
    // Endereços em inglês desde 2026-10-01 (pedido do Fernando): /tools,
    // /condition e /centering; os antigos têm 301 no _redirects.
    // O Blog acendia o "Mais" enquanto morou no painel dele; desde 2026-11-19
    // tem item próprio no topo e acende o seu.
    const moreActive = ["tools", "condition", "centering", "sleeves", "troca"].includes(active);

    // O selo "beta" que Decks e Portfólio levavam desde 2026-08-25 saiu: Decks
    // em 2026-10-08 (redesign da PR #163) e Portfólio em 2026-10-10 (Portfólio
    // 3.0, PR #179, já é a v1). Sem item em construção, o link perdeu o parâmetro.
    const link = (href, key, page) => `<a href="${escapeAttribute(href)}"${page === active ? ' class="active"' : ""}>${escapeHtml(t(key))}</a>`;
    // Site único (sleevu.app): tudo é relativo. Menu ÚNICO e idêntico em todas as
    // páginas (sem ramo hub-vs-jogo). O jogo é a sessão do site; os links de
    // Explorar carregam ?game= pra ENTRAR no jogo escolhido.
    const apexUrl = "/";
    const brand = document.querySelector(".brand");
    if (brand) brand.setAttribute("href", apexUrl);

    // "Jogos" = grade dos jogos em atividade (hub); "Vintage" = o acervo dos
    // que saíram de linha; "Explorar" = busca GLOBAL multi-jogo.
    const exploreMega = `<a href="hub"${exploreActive ? ' class="active"' : ""}>${escapeHtml(t("nav.games"))}</a><a href="vintage"${vintageActive ? ' class="active"' : ""}>${escapeHtml(t("hub.vintage"))}</a><a href="explore"${active === "explore" ? ' class="active"' : ""}>${escapeHtml(t("nav.explore"))}</a>`;

    // A Coleção é PESSOAL: só existe no menu com
    // login (deslogado, o "Entrar" do header é o caminho — sem atalhos mortos).
    const loggedIn = !!getSession();
    // Mega-menu da Coleção: o hover/foco no item abre os MESMOS atalhos do
    // "Ir para" do Hub (dashboard.js), com os mesmos rótulos e na mesma ordem,
    // agrupados em colunas — o clique continua indo pro Hub, como sempre.
    // Pastas (as antigas Listas) em 2º, entre Toda Coleção e Lista de Desejo
    // (pedido de 2026-09-16): é a coleção fatiada, mora com as cartas, não
    // com "Organizar".
    const megaCol = (headKey, links) => `<div class="nav-mega-col"><span class="nav-mega-head">${escapeHtml(t(headKey))}</span>${links}</div>`;
    // Grupo de hover com painel em colunas (Coleção e Mais): o clique no item
    // leva pra página-mãe, que também é a 1ª fileira do painel, com a dica.
    const mega = (href, key, isActive, hubKey, hintKey, cols) => `
      <div class="nav-group nav-group-hover">
        <a href="${href}"${isActive ? ' class="active"' : ""} aria-haspopup="true" aria-expanded="false">${escapeHtml(t(key))}<span class="nav-caret" aria-hidden="true">▾</span></a>
        <div class="nav-dropdown nav-mega" hidden>
          <a class="nav-mega-hub${active === href ? " active" : ""}" href="${href}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/></svg>${escapeHtml(t(hubKey))}<small>${escapeHtml(t(hintKey))}</small></a>
          ${cols}
        </div>
      </div>`;
    const collectionMega = mega("dashboard", "nav.collection", collectionActive, "nav.hubItem", "nav.hubHint",
      megaCol("nav.colCards", link("collection", "nav.collectionMine", "collection") + link("pastas", "nav.lists", "pastas") + link("wishlist", "nav.wishlist", "wishlist") + link("collection?tab=graded", "nav.graded", "graded")) +
      megaCol("nav.colOrganize", link("binders", "nav.binders", "binders") + link("my-decks", "nav.myDecks", "mydecks")) +
      megaCol("nav.colMore", link("portfolio", "nav.portfolio", "portfolio") + link("sales", "nav.sales", "sales") + link("troca", "trade.title", "troca") + link("badges", "dash.badges", "badges")));
    // Mais (2026-10-01, pedido do Fernando): o ÚLTIMO item do menu, logado ou
    // não. O clique leva à página Ferramentas; o painel lista as ferramentas.
    // O Centering Tool é página própria (/centering) desde a v2; o modal da
    // v1 saiu. O Blog morou aqui de 2026-10-01 a 2026-11-19 (ver abaixo).
    const moreMega = mega("tools", "nav.more", moreActive, "dash.tools", "nav.toolsHint",
      megaCol("nav.colCollect", link("condition", "nav.condicao", "condition") + link("centering", "ctr.title", "centering") + link("sleeves", "nav.sleeves", "sleeves")) +
      megaCol("nav.colTrade", link("troca", "trade.title", "troca")));
    // Decks fica FORA da Coleção e aparece deslogado de propósito: a galeria da
    // comunidade é conteúdo público (e indexável) — é a porta de entrada de quem
    // ainda não tem conta. Criar/salvar deck é que exige login, dentro da página.
    // O Blog é público pelo mesmo motivo. Morou ao lado de Decks (2026-09-30),
    // depois dentro do "Mais" (2026-10-01) e, em 2026-11-19 (pedido do
    // Fernando), voltou pro topo como item próprio: no computador, conteúdo
    // escondido atrás de um hover quase ninguém achava. Fica logo antes do
    // "Mais", que segue fechando o menu, depois da Coleção de quem entrou.
    // O Portfólio (2026-11-19, pedido do Fernando) saiu do topo: pouca gente
    // entrava por ali. Virou link do painel da Coleção (coluna "Mais", junto
    // de Vendas, que também é dinheiro), e o caminho principal passou a ser o
    // botão "Abrir o Portfólio" do cartão de patrimônio do Hub, que ganhou
    // destaque (.hb-cta) pra compensar.
    nav.innerHTML = `
      ${link(apexUrl, "nav.home", "home")}
      ${exploreMega}
      ${link("decks", "nav.decks", "decks")}
      ${loggedIn ? collectionMega : ""}
      ${link("blog", "nav.blog", "blog")}
      ${moreMega}
    `;

    const groups = Array.from(nav.querySelectorAll(".nav-group")).map((groupEl) => ({
      el: groupEl,
      // Toggle pode ser BOTÃO (grupo de clique) ou LINK com popup (grupo de
      // hover, ex.: Coleção — o clique nele navega).
      toggle: groupEl.querySelector(".nav-group-toggle, a[aria-haspopup]"),
      dropdown: groupEl.querySelector(".nav-dropdown")
    }));

    function closeAll(except) {
      groups.forEach(({ toggle, dropdown }) => {
        if (dropdown === except) return;
        dropdown.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
      });
    }

    groups.forEach(({ toggle, dropdown }) => {
      // Grupo-hover: o toggle é um LINK — clique navega, nunca abre/fecha.
      if (toggle.tagName !== "BUTTON") return;
      toggle.addEventListener("click", () => {
        const willOpen = dropdown.hidden;
        closeAll(dropdown);
        dropdown.hidden = !willOpen;
        toggle.setAttribute("aria-expanded", String(willOpen));
      });
    });

    // Grupos de HOVER (Coleção): abre ao pousar o mouse e ao focar por teclado
    // (tab entra nos itens — DOM em ordem); fecha ao sair, com uma tolerância
    // curta pro trajeto diagonal até o painel. Só em ponteiro fino: no toque o
    // tap navega direto (o drawer e a tabbar cobrem o resto do celular).
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    nav.querySelectorAll(".nav-group-hover").forEach((groupEl) => {
      const g = groups.find((x) => x.el === groupEl);
      if (!g || !g.toggle || !g.dropdown) return;
      let timer = 0;
      const open = () => { clearTimeout(timer); closeAll(g.dropdown); g.dropdown.hidden = false; g.toggle.setAttribute("aria-expanded", "true"); };
      const close = () => { clearTimeout(timer); g.dropdown.hidden = true; g.toggle.setAttribute("aria-expanded", "false"); };
      groupEl.addEventListener("mouseenter", () => { if (finePointer.matches) open(); });
      groupEl.addEventListener("mouseleave", () => { if (finePointer.matches) { clearTimeout(timer); timer = setTimeout(close, 160); } });
      groupEl.addEventListener("focusin", open);
      groupEl.addEventListener("focusout", (event) => { if (!groupEl.contains(event.relatedTarget)) close(); });
    });

    document.addEventListener("click", (event) => {
      if (!event.target.closest(".nav-group")) closeAll();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeAll();
    });

    // O Vintage não tem aba (a barra logada já tem seis): acende Jogos, que é
    // por onde se chega a ele no celular (a faixa no topo do hub).
    buildMobileTabbar(active, exploreActive || vintageActive, collectionActive);
    initHeaderProfileButton(active);
    buildExploreSubnav(active);
  }

  // Submenu FIXO do Explorar, logo abaixo do título das páginas de jogo
  // (Todas as cartas / Sets / Pokédex / Treinadores / Artistas — só o que o
  // jogo tem): navega entre as visões do catálogo sem abrir o menu de cima.
  // Mesmo registro de páginas do mega-menu; chips reaproveitados (ativa = accent).
  // Pokédex e Treinadores são EXCLUSIVOS do Pokémon (dependem do índice de
  // espécies/treinadores que só ele tem). Todo jogo tem no mínimo Cards+Sets;
  // Artistas só onde há dado de ilustrador (pokemon, lorcana, magic). O default
  // (jogo não listado) é o mínimo seguro — NUNCA o do Pokémon, senão jogos como
  // Gundam/DBFW ganhariam abas de Pokédex/Treinadores que não existem pra eles.
  const SUBNAV_MIN = [["cards", "nav.allCards", "cards"], ["sets", "nav.sets", "sets"]];
  const SUBNAV_ARTISTS = SUBNAV_MIN.concat([["artists", "nav.artists", "artists"]]);
  const EXPLORE_SUBNAV = {
    // "lore" (Árvore dos Lendários) entra entre a Pokédex e os Treinadores:
    // é conteúdo de UNIVERSO, vizinho natural da Pokédex (pedido de 2026-09-17).
    pokemon: [["cards", "nav.allCards", "cards"], ["sets", "nav.sets", "sets"], ["pokedex", "nav.pokedex", "pokedex"], ["lore", "nav.lore", "lore"], ["trainers", "nav.trainers", "trainers"], ["artists", "nav.artists", "artists"]],
    lorcana: SUBNAV_ARTISTS,
    magic: SUBNAV_ARTISTS,
    duelmasters: SUBNAV_ARTISTS, // o banco oficial publica o ilustrador
    onepiece: SUBNAV_MIN,
    fab: SUBNAV_MIN,
    gundam: SUBNAV_MIN,
    dbfw: SUBNAV_MIN,
    naruto: SUBNAV_MIN,
    narutocg: SUBNAV_MIN,
    hxh: SUBNAV_MIN,
    dbc: SUBNAV_MIN,
    dbz: SUBNAV_MIN,
    cdm: SUBNAV_MIN,
    gcd: SUBNAV_MIN,
    gw: SUBNAV_ARTISTS,
    seiya: SUBNAV_MIN,
    seiyatc: SUBNAV_MIN,
    seiyacr: SUBNAV_MIN,
    pcd: SUBNAV_MIN,
    pcda: SUBNAV_MIN,
    lotr: SUBNAV_MIN,
    harrypotter: SUBNAV_ARTISTS
  };
  // As páginas do Explorar trazem um <nav class="explore-subnav" data-placeholder>
  // VAZIO no HTML, dentro do .page-head-bar, com a altura de uma linha de chips
  // já reservada no CSS.
  // Antes esta função criava o elemento do zero depois do primeiro paint, e as
  // 38px que ele passava a ocupar empurravam a página inteira pra baixo (era a
  // 2ª maior fonte de CLS). Agora ela PREENCHE o que já está lá; o espaço nunca
  // muda de tamanho. Quando a página não tem subnav pro jogo atual (ex.: abrir
  // a Pokédex com ?game=lorcana), o placeholder é removido — aí o layout muda,
  // mas é uma combinação que só acontece mexendo na URL na mão.
  function buildExploreSubnav(active) {
    const game = currentGame();
    const existing = document.querySelector(".explore-subnav");
    // Já preenchido (ou criado por uma chamada anterior): nada a fazer.
    if (existing && !existing.hasAttribute("data-placeholder")) return;
    const pages = EXPLORE_SUBNAV[game] || SUBNAV_MIN;
    // Só nas telas do Explorar (o `active` do detail já resolve pro tipo certo).
    const semSubnav = game === "hub" || !pages.some(([, , page]) => page === active);
    if (semSubnav) { if (existing) existing.remove(); return; }
    const head = document.querySelector(".page-head");
    if (!head && !existing) return;
    const nav = existing || document.createElement("nav");
    nav.className = "explore-subnav chip-filter";
    nav.removeAttribute("data-placeholder");
    nav.setAttribute("aria-label", t("nav.explore"));
    // Dentro de uma linha vintage (?line=), as abas continuam na linha.
    const line = lineParamOf();
    const lineSuffix = lineDefOf(game, line) ? `&line=${line}` : "";
    // A aba Sets leva pra tela do jogo no endereço dele (/games/<jogo>, desde
    // 2026-09-30); as outras seguem no ?game=.
    const urlDoJogo = (window.SLEEVU || {}).urlDoJogo;
    const setsUrl = urlDoJogo && urlDoJogo(game, lineSuffix ? line : "");
    nav.innerHTML = pages.map(([href, key, page]) =>
      // aria-current (não aria-pressed): estes chips são LINKS. aria-pressed só
      // vale em role=button — o Lighthouse acusava "aria-* não corresponde ao
      // role" e o leitor de tela anunciava um botão que não existe.
      `<a class="chip" href="${page === "sets" && setsUrl ? setsUrl : `${href}?game=${game}${lineSuffix}`}"${page === active ? ' aria-current="page"' : ""}>${escapeHtml(t(key))}</a>`
    ).join("");
    // O placeholder já nasce na posição certa no HTML em todas as telas que
    // usam a subnav; este ramo é só a rede de segurança pra uma página nova que
    // esqueça de trazê-lo. DENTRO do .page-head e
    // ANTES da busca, que é onde ela aparece na tela: as abas são a 2ª coluna
    // da faixa do topo (ver .page-head-bar no styles.css), então o topo é uma
    // fileira só e o TAB anda na ordem que o olho lê.
    if (!existing) head.insertBefore(nav, head.querySelector(".page-search-label, .page-search"));
    initSubnavScrollHint(nav);
  }

  // A subnav é UMA linha que rola (ver o comentário longo no styles.css: quebrar
  // em duas tornaria a altura dependente do idioma, e ela precisa ser previsível
  // pro CLS). O preço disso é que no Pokémon — único jogo com 5 abas — as duas
  // últimas nascem fora da tela no celular. Aqui a gente conserta a DESCOBERTA:
  //   1. marca em qual ponta a rolagem está, e o CSS desbota o lado que ainda tem
  //      conteúdo (a máscara sai ao chegar no fim, então nunca promete o que não há);
  //   2. se a aba ATIVA nasceu fora da vista, rola até ela — senão a página abre
  //      parecendo que a seção em que você está nem consta na lista.
  // As LEITURAS de geometria (scrollWidth/offsetLeft/clientWidth) ficam num
  // requestAnimationFrame. Elas vinham logo depois do innerHTML que monta os
  // chips, e ler geometria com o estilo invalidado força o browser a fazer o
  // layout ali mesmo, na hora — um reflow síncrono medido em 127 ms com CPU 4x
  // no celular, em TODA página do Explorar (é o boot inteiro esperando o
  // navegador diagramar chips que ainda nem foram pintados). Dentro do rAF o
  // layout já aconteceu naturalmente, e a leitura sai de graça.
  function initSubnavScrollHint(nav) {
    if (!nav) return;
    const marca = () => {
      const sobra = nav.scrollWidth - nav.clientWidth;
      if (sobra < 4) { nav.removeAttribute("data-scroll"); return; }  // cabe inteira
      const x = nav.scrollLeft;
      nav.dataset.scroll = x < 4 ? "start" : (x >= sobra - 4 ? "end" : "middle");
    };
    nav.addEventListener("scroll", marca, { passive: true });
    window.addEventListener("resize", marca);
    requestAnimationFrame(() => {
      if (!nav.isConnected) return;
      // aria-current é a subnav (links); aria-pressed são as abas-botão da
      // Coleção, que reaproveitam este hint desde 2026-09-14.
      const ativo = nav.querySelector('[aria-current="page"], [aria-pressed="true"]');
      if (ativo && ativo.offsetLeft + ativo.offsetWidth > nav.clientWidth) {
        nav.scrollLeft = ativo.offsetLeft + ativo.offsetWidth - nav.clientWidth + 12;
      }
      marca();
    });
  }

  // Bottom-bar fixa no MOBILE (feel de app/PWA). A ESTRUTURA é a do app da
  // Collectr: uma cápsula FLUTUANTE, descolada das bordas e levantada do fundo
  // da tela. Colada embaixo (como era antes) o PWA do iOS punha a barrinha do
  // gesto de home por cima dos rótulos e o alvo de toque morria na quina da
  // tela — o polegar tinha que mirar no último milímetro. A pintura é a do
  // Sleevu (vidro do header, linha, accent), não a da Collectr.
  //
  // Seis destinos (lista de 2026-09-14; a de hoje está no comentário da
  // ordem, dentro da função): Coleção · Jogos (hub) · Decks · Busca
  // (search.html) · Portfólio · Perfil (account.html). Início saiu (2026-09-14): a marca no
  // header já leva pra lá, e a vaga virou o Perfil — que substitui o
  // hambúrguer no celular (preferências, conta, Sair).
  // Hub aponta pro dashboard (o hub PESSOAL), como no desktop; Coleção vai
  // direto pra collection.html (Toda Coleção), a visão mais usada de dentro dele.
  // Só aparece ≤700px (CSS); o body ganha padding-bottom pra nada ficar
  // escondido atrás dela.
  function buildMobileTabbar(active, exploreActive, collectionActive) {
    if (document.querySelector(".mobile-tabbar")) return;
    const ic = {
      home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>',
      search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
      games: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/></svg>',
      // Mesmo desenho de deck do Dashboard (dashboard.js), pro ícone significar
      // a mesma coisa nos dois lugares.
      decks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="3" width="12" height="16" rx="2"/><path d="M4.5 6.5v12a2 2 0 0 0 2 2h9"/></svg>',
      collection: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="6" width="12" height="16" rx="2" transform="rotate(-8 10 14)"/><rect x="9" y="4" width="12" height="16" rx="2" transform="rotate(6 15 12)"/></svg>',
      // Blog: a folha do post, com as linhas do texto.
      blog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9.5 12.5h6"/><path d="M9.5 16.5h6"/></svg>',
      // Jogos (catálogo): booster/caixinha com a carta saindo — não repete a
      // grade do Hub nem a pilha da Coleção.
      catalog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M3 11h18"/><path d="M8 7V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V7"/></svg>',
      profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>'
    };
    // aria-current="page" (e não aria-pressed, que só vale em role=button): é o
    // que o leitor de tela anuncia como "página atual" num <a> de navegação.
    const tab = (href, label, icon, isActive) =>
      `<a class="mtab${isActive ? " active" : ""}" href="${href}"${isActive ? ' aria-current="page"' : ""}><span class="mtab-ic" aria-hidden="true">${ic[icon]}</span><span class="mtab-label">${escapeHtml(label)}</span></a>`;
    const bar = document.createElement("nav");
    bar.className = "mobile-tabbar";
    bar.setAttribute("aria-label", t("nav.menu"));
    // Hub e Coleção são pessoais: as abas só existem com login (espelha o
    // menu do header).
    const logged = !!getSession();
    // Explorar não tem aba própria (a Busca ocupa esse papel no dedo), então
    // acende Jogos: as duas são o caminho do CATÁLOGO.
    const gamesActive = exploreActive || active === "explore";
    // Ordem (pedido de 2026-09-20), logado: Hub · Busca · Jogos · Decks ·
    // Coleção · Portfólio. "Hub" é o dashboard (o hub PESSOAL — a aba se
    // chamava "Coleção" e confundia com a página de cartas); "Coleção" agora
    // é um atalho DIRETO pra Toda Coleção (collection.html), ao lado do
    // Portfólio. A Busca subiu pra 2ª posição e Jogos ficou logo depois dela
    // (tinha saído da barra logada no mesmo dia; voltou a pedido — é o
    // caminho do catálogo). Perfil saiu da barra: virou o botão no canto
    // direito do header (ver initHeaderProfileButton).
    // Deslogado não há Hub/Coleção: fica Jogos · Busca · Decks · Blog, com
    // a Busca na MESMA 2ª posição, pra não mudar de lugar quando a pessoa entra.
    // 2026-11-19 (pedido do Fernando): o Portfólio saiu da barra, como saiu do
    // menu do computador (pouca gente entrava; o caminho é o botão do cartão
    // de patrimônio do Hub), e a vaga foi pro Blog, entre Decks e Coleção.
    // Logado: Hub · Busca · Jogos · Decks · Blog · Coleção. O Blog é público,
    // então aparece deslogado também, na mesma ordem (depois de Decks). Na
    // página do Portfólio acende o Hub, que é de onde se chega nela.
    // Busca é uma PÁGINA (search.html), não mais a paleta em popup: o popup
    // cobria a tabbar e a navegação sumia (2026-09-13).
    // Ícones: Hub usa o mesmo desenho de grade do item "Hub" do mega-menu da
    // Coleção (desktop); Jogos, o de cartas lado a lado — antes os dois
    // dividiam a grade e, na mesma barra, ficariam iguais.
    const hubActive = collectionActive && active !== "collection";
    bar.innerHTML =
      (logged ? tab("dashboard", t("tabbar.hub"), "games", hubActive) : tab("hub", t("nav.games"), "games", gamesActive))
      + tab("search", t("tabbar.search"), "search", active === "search")
      + (logged ? tab("hub", t("nav.games"), "catalog", gamesActive) : "")
      + tab("decks", t("nav.decks"), "decks", active === "decks")
      + tab("blog", t("nav.blog"), "blog", active === "blog")
      + (logged ? tab("collection", t("tabbar.collection"), "collection", active === "collection") : "");
    document.body.appendChild(bar);
  }

  // Botão de PERFIL no canto direito do header (celular, 2026-09-20): a aba
  // Perfil saiu da tabbar e o acesso à conta/preferências (account.html)
  // passa a ser este quadradinho no topo — onde os apps costumam pôr o
  // avatar/engrenagem. Só aparece ≤700px (CSS .header-profile-btn); no
  // desktop a conta continua no .header-actions. Vai no FIM do
  // .app-header-inner, depois do drawer, então no celular a fileira fica
  // busca (com câmera) | perfil — a marca some nessa largura (CSS).
  function initHeaderProfileButton(active) {
    const inner = document.querySelector(".app-header-inner");
    if (!inner || inner.querySelector(".header-profile-btn")) return;
    const a = document.createElement("a");
    a.className = "header-profile-btn" + (active === "account" ? " active" : "");
    a.href = "account";
    a.setAttribute("aria-label", t("tabbar.profile"));
    a.title = t("tabbar.profile");
    if (active === "account") a.setAttribute("aria-current", "page");
    a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>';
    inner.appendChild(a);
  }

  // Menu hambúrguer no mobile: agrupa a navegação e as ações num drawer
  // suspenso, aberto pelo botão de 3 tracinhos no canto direito do header.
  function initMobileMenu() {
    const inner = document.querySelector(".app-header-inner");
    if (!inner || inner.querySelector(".menu-toggle")) return;
    const nav = inner.querySelector(".page-nav");
    const actions = inner.querySelector(".header-actions");
    if (!nav && !actions) return;

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "menu-toggle";
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", t("nav.menu"));
    toggle.innerHTML = '<span class="menu-toggle-bars" aria-hidden="true"></span>';

    // display:contents no drawer mantém o grid do header intacto no desktop;
    // no mobile o CSS o transforma num painel suspenso.
    const drawer = document.createElement("div");
    drawer.className = "nav-drawer";
    if (nav) drawer.appendChild(nav);
    if (actions) drawer.appendChild(actions);

    const brand = inner.querySelector(".brand");
    if (brand && brand.nextSibling) inner.insertBefore(toggle, brand.nextSibling);
    else inner.appendChild(toggle);
    inner.appendChild(drawer);

    function close() {
      inner.classList.remove("menu-open");
      toggle.setAttribute("aria-expanded", "false");
    }

    toggle.addEventListener("click", () => {
      const open = !inner.classList.contains("menu-open");
      inner.classList.toggle("menu-open", open);
      toggle.setAttribute("aria-expanded", String(open));
    });

    // Fecha ao tocar num link de navegação ou ao clicar fora do header.
    drawer.addEventListener("click", (event) => {
      if (event.target.closest(".page-nav a")) close();
    });
    document.addEventListener("click", (event) => {
      if (inner.classList.contains("menu-open") && !event.target.closest(".app-header-inner")) close();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") close();
    });
  }

  // O banner de loja parceira que morava aqui (PARTNER_AD, sempre desligado,
  // em TODA página e no núcleo do CSS) virou o formato "parceiro" da vitrine
  // (2026-09-27): src/ads.js + data/ads.json, só nas páginas de catálogo, com
  // segmentação por jogo e idioma. Ver docs/PLANO-ADS.md.

  // Bolinha "novo" nos links de Novidades quando o changelog tem entrada mais
  // nova que a última vista (tcg-news-seen-v1, gravada ao visitar a página).
  // Busca preguiçosa e única por sessão; o SW cacheia o JSON como dado.
  function initNewsBadge() {
    const links = document.querySelectorAll("[data-news-link]");
    if (!links.length) return;
    fetch("data/changelog.json").then((r) => (r.ok ? r.json() : null)).then((items) => {
      if (!Array.isArray(items) || !items.length) return;
      const latest = items.map((i) => i && i.d).filter(Boolean).sort().pop() || "";
      let seen = "";
      try { seen = localStorage.getItem("tcg-news-seen-v1") || ""; } catch (e) { /* ignora */ }
      if (latest && latest > seen) {
        document.querySelectorAll("[data-news-link]").forEach((a) => a.classList.add("has-news"));
        // A bolinha vivia SÓ dentro do menu de conta e no rodapé — ou seja,
        // atrás de dois toques, e o rodapé nem existe nas telas de uso
        // contínuo. No celular ninguém via. O botão do menu recebe o mesmo
        // sinal: o deploy diário passa a ser visível a um toque de distância.
        const menu = document.querySelector(".menu-toggle");
        if (menu) menu.classList.add("has-news");
      }
    }).catch(() => { /* offline: sem bolinha */ });
  }

  // Redes oficiais do Sleevu. Uma só por enquanto — de propósito: ícone de rede
  // que não existe é link morto, e o rodapé de referência (Collectr) tem cinco
  // porque tem cinco contas. Quando abrir outra, é só somar aqui e no HTML.
  const SOCIAL_ICONS = {
    instagram: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"></rect><circle cx="12" cy="12" r="4"></circle><circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none"></circle></svg>'
  };

  function initSiteFooter() {
    // Rodapé institucional SÓ na Início e nas páginas de apoio (sobre, FAQ,
    // ajuda, configurações...). As telas de uso contínuo — Explorar, Coleção,
    // Portfólio — ficam limpas (decisão de produto, 2026-07-12).
    // O rodapé é UMA linha: o aviso de que o projeto é independente (que precisa
    // aparecer em toda página) + dois links. A lista completa de marcas e a de
    // fontes de dados saíram daqui em 2026-08-05 — as duas já viviam, mais
    // completas e nos três idiomas, em Termos § Marcas e Sobre § De onde vêm os
    // dados. Repetidas no rodapé viravam um paredão de texto no pé da Início.
    const FOOTER_PAGES = ["", "index", "about", "novidades", "blog", "tools", "condition", "centering", "troca", "lancamentos", "comparar", "faq", "help", "settings", "backup", "privacy", "terms", "login", "404"];
    const page = (window.location.pathname.split("/").pop() || "").replace(/\.html$/, "");
    if (!FOOTER_PAGES.includes(page)) return;
    if (document.querySelector(".site-footer")) return;
    // Bloco de marca (assinatura + frase + redes) SÓ na Início: é a página em que
    // alguém chega sem saber o que o site é. Nas de apoio (Configurações,
    // Backup, Termos) uma frase de divulgação no pé só faria ruído — mesma razão
    // que já mantém as telas de uso contínuo sem rodapé nenhum.
    const isHome = page === "" || page === "index";
    const footer = document.createElement("footer");
    footer.className = "site-footer";
    footer.innerHTML = `
      <div class="site-footer-inner">
        ${isHome ? `<div class="site-footer-brand">
          <!-- MESMA técnica do .brand do header: texto "Sleevu" (a11y) com o
               SVG via CSS mask pintado com currentColor, seguindo o tema. Era
               um <img> do SVG cru — que tem fill="currentColor" e dentro de
               <img> resolve pra PRETO: no tema escuro a marca sumia no fundo. -->
          <span class="site-footer-mark">Sleevu</span>
          <p class="site-footer-tagline">${escapeHtml(t("footer.tagline"))}</p>
          <nav class="site-footer-social" aria-label="${escapeAttribute(t("footer.socialLabel"))}">
            <a href="https://www.instagram.com/sleevu.app" target="_blank" rel="me noopener noreferrer" aria-label="Instagram" title="Instagram">${SOCIAL_ICONS.instagram}</a>
          </nav>
        </div>` : ""}
        <nav class="site-footer-links" aria-label="${escapeAttribute(t("footer.linksLabel"))}">
          <a href="about">${escapeHtml(t("footer.about"))}</a>
          <a href="blog">${escapeHtml(t("nav.blog"))}</a>
          <a href="tools">${escapeHtml(t("dash.tools"))}</a>
          <a href="novidades" data-news-link>${escapeHtml(t("news.heading"))}</a>
          <a href="lancamentos">${escapeHtml(t("footer.releases"))}</a>
          <a href="faq">${escapeHtml(t("footer.faq"))}</a>
          <a href="help">${escapeHtml(t("footer.help"))}</a>
          <a href="settings">${escapeHtml(t("footer.settings"))}</a>
          ${getSession() ? `<a href="backup">${escapeHtml(t("auth.transfer"))}</a>` : ""}
          <a href="privacy">${escapeHtml(t("footer.privacy"))}</a>
          <a href="terms">${escapeHtml(t("footer.terms"))}</a>
        </nav>
        <p>${escapeHtml(t("footer.rights", { year: new Date().getFullYear() }))}
          <a href="terms#marcas">${escapeHtml(t("footer.brands"))}</a> ·
          <a href="about#fontes">${escapeHtml(t("footer.sources"))}</a></p>
      </div>
    `;
    document.body.appendChild(footer);
  }


  // --- Tema (claro/escuro) ---
  const THEME_KEY = "tcg-collector-theme-v1";
  const THEME_SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg>';
  const THEME_MOON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  // Preferência CRUA: "light" | "dark" | "auto" (sem escolha salva = auto).
  function getThemePref() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch (e) { /* ignora */ }
    return "auto";
  }
  function systemTheme() {
    try { return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; }
    catch (e) { return "light"; }
  }
  // Tema EFETIVO em uso (auto resolve pro tema do sistema).
  function getTheme() {
    const pref = getThemePref();
    return pref === "auto" ? systemTheme() : pref;
  }
  // Em auto, mudar o tema do SISTEMA (dia/noite do aparelho) reflete na hora.
  try {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (getThemePref() === "auto") {
        applyTheme(systemTheme());
        document.dispatchEvent(new CustomEvent("sleevu:theme"));
      }
    });
  } catch (e) { /* matchMedia sem addEventListener (muito antigo): ignora */ }
  function applyTheme(theme) {
    const root = document.documentElement;
    if (theme === "light") root.setAttribute("data-theme", "light");
    else root.removeAttribute("data-theme");
    // O HTML traz DUAS tags theme-color com `media` (light/dark), pra barra do
    // navegador já nascer certa antes deste script rodar. Uma tag SEM media
    // vence as duas (o navegador usa a primeira cujo media casa, e "sem media"
    // casa sempre) — então ela só entra quando a pessoa ESCOLHEU um tema.
    // Em "auto" ela é removida de propósito: aí quem manda são as media
    // queries, e trocar o tema do sistema com a página aberta muda a barra
    // sozinho. (Mexer só na PRIMEIRA tag, como era antes, pintava a barra de
    // claro num tema escuro.)
    const fixa = document.querySelector('meta[name="theme-color"]:not([media])');
    if (getThemePref() === "auto") { if (fixa) fixa.remove(); return; }
    const meta = fixa || document.head.appendChild(Object.assign(document.createElement("meta"), { name: "theme-color" }));
    meta.setAttribute("content", theme === "light" ? "#e8ecf1" : "#101218");
  }
  // Botão de tema ao lado do perfil (mostra o ícone do tema PRA ONDE vai trocar).
  function initThemeToggle() {
    const actions = document.querySelector(".header-actions");
    if (!actions || document.getElementById("themeToggle")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "themeToggle";
    btn.className = "theme-toggle";
    const render = () => {
      const light = getTheme() === "light";
      btn.innerHTML = light ? THEME_MOON : THEME_SUN;
      btn.setAttribute("aria-label", t("theme.toggle"));
      btn.title = t("theme.toggle");
    };
    render();
    document.addEventListener("sleevu:theme", render); // sincroniza com a tela de Configurações
    btn.addEventListener("click", () => setTheme(getTheme() === "light" ? "dark" : "light"));
    actions.appendChild(btn);
  }

  // ── Modo Colecionador: "limpa preço" global (olhinho no header) ────────────
  // Esconde valores/preços do site inteiro via CSS (html[data-collector-mode]);
  // o preço DENTRO do preview da carta fica — quem quiser saber, abre a carta.
  // Padrão dos apps de banco: o olho liga/desliga na hora, sem recarregar.
  // theme.js carimba o atributo síncrono no <head> pra não piscar preço no boot.
  const COLLECTOR_KEY = "tcg-collector-pref-collector-mode";
  const EYE_OPEN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 4.5l15 15"/><path d="M9.9 5.9A10.4 10.4 0 0 1 12 5.5c6.5 0 10 6.5 10 6.5a17.3 17.3 0 0 1-3.2 3.9M6.1 6.7A16.6 16.6 0 0 0 2 12s3.5 6.5 10 6.5a10.7 10.7 0 0 0 4-.8"/><path d="M9.9 10.1a2.8 2.8 0 0 0 4 4"/></svg>';
  function collectorModeEnabled() {
    try { return localStorage.getItem(COLLECTOR_KEY) === "on"; } catch (e) { return false; }
  }
  function setCollectorMode(on) {
    try { localStorage.setItem(COLLECTOR_KEY, on ? "on" : "off"); } catch (e) { /* ignora */ }
    if (on) document.documentElement.setAttribute("data-collector-mode", "on");
    else document.documentElement.removeAttribute("data-collector-mode");
    document.dispatchEvent(new CustomEvent("sleevu:collector"));
  }
  // ── Agrupar versões (Normal/Foil/Reverse…) nas grades de catálogo ─────────
  // Metade do Magic (49k cartas) existe em Normal E Foil, e cada versão era um
  // tile: o set e a busca mostravam tudo em dobro. Com a preferência ligada, as
  // grades de CATÁLOGO (Todas as cartas, página de set, Explorar) mostram UMA
  // carta só; o + do tile abre o card, onde as versões sempre foram geridas uma
  // a uma. A Coleção/Wishlist/Binders continuam por versão SEMPRE — lá cada
  // tile é uma coisa que você tem (ou quer), e fundi-las mentiria a lista.
  // Global e não por jogo: quem liga pro Magic também se beneficia no Pokémon
  // (Normal+Reverse) e no Lorcana; jogo sem versão múltipla nem nota.
  const GROUP_VARIANTS_KEY = "tcg-collector-pref-group-variants";
  function groupVariantsEnabled() {
    try { return localStorage.getItem(GROUP_VARIANTS_KEY) === "on"; } catch (e) { return false; }
  }
  function setGroupVariants(on) {
    try { localStorage.setItem(GROUP_VARIANTS_KEY, on ? "on" : "off"); } catch (e) { /* ignora */ }
  }
  // Chip "Agrupar" na barra de filtros das grades de catálogo (cards/detail/
  // explore) — o mesmo liga-desliga das Configurações, só que onde o efeito
  // aparece. A página passa o onChange e religa a grade na hora, sem reload;
  // a chave é uma só, então o switch das Configurações reflete na próxima
  // visita a ela. Página sem o chip no HTML: no-op.
  function initGroupVariantsChip(onChange) {
    const chip = document.getElementById("groupVariantsChip");
    if (!chip) return;
    const sync = () => chip.setAttribute("aria-pressed", String(groupVariantsEnabled()));
    sync();
    chip.addEventListener("click", () => {
      setGroupVariants(!groupVariantsEnabled());
      sync();
      if (onChange) onChange(groupVariantsEnabled());
    });
  }

  function initCollectorToggle() {
    const actions = document.querySelector(".header-actions");
    if (!actions || document.getElementById("collectorToggle")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "collectorToggle";
    btn.className = "theme-toggle collector-toggle"; // mesmo tamanho/visual do botão de tema
    const render = () => {
      const on = collectorModeEnabled();
      btn.innerHTML = on ? EYE_OFF : EYE_OPEN;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", t("collector.toggle"));
      btn.title = t("collector.toggle");
    };
    render();
    document.addEventListener("sleevu:collector", render);
    btn.addEventListener("click", () => setCollectorMode(!collectorModeEnabled()));
    // Antes do botão de tema: preferências de CONTEÚDO à esquerda das de aparência.
    const themeBtn = document.getElementById("themeToggle");
    if (themeBtn) actions.insertBefore(btn, themeBtn);
    else actions.appendChild(btn);
  }
  // Troca o tema e avisa quem reflete o estado (botão do topo + Configurações).
  // "auto" LIMPA a escolha salva (volta a seguir o sistema); claro/escuro salvam.
  function setTheme(theme) {
    try {
      if (theme === "auto") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, theme === "light" ? "light" : "dark");
    } catch (e) { /* ignora */ }
    applyTheme(getTheme());
    document.dispatchEvent(new CustomEvent("sleevu:theme"));
  }
  // Idioma e moeda recarregam (re-renderizam tudo); os setters abaixo são usados
  // tanto pelos dropdowns do topo quanto pela tela de Configurações.
  function setLanguage(code) {
    try { localStorage.setItem(languageStorageKey, code); } catch (e) { /* ignora */ }
    window.location.reload();
  }
  function setCurrency(code) {
    try { localStorage.setItem(currencyStorageKey, code); } catch (e) { /* ignora */ }
    window.location.reload();
  }

  // --- Modo sensível: esconde (borra) valores de portfólio/coleção pra dar print
  // sem revelar quanto a coleção vale. Pref local; marca data-sensitive no <html>;
  // o CSS borra os totais. Ligado/desligado na tela de Configurações.
  const SENSITIVE_PREF = "tcg-collector-pref-sensitive";
  function sensitiveEnabled() {
    try { return localStorage.getItem(SENSITIVE_PREF) === "on"; } catch (e) { return false; }
  }
  function applySensitive() {
    if (sensitiveEnabled()) document.documentElement.setAttribute("data-sensitive", "on");
    else document.documentElement.removeAttribute("data-sensitive");
  }
  function setSensitive(on) {
    try { localStorage.setItem(SENSITIVE_PREF, on ? "on" : "off"); } catch (e) { /* ignora */ }
    applySensitive();
  }

  // --- Perfil (nome de exibição + @handle + visibilidade). Por ora LOCAL; o
  // backend (unicidade do @ + leitura pública da coleção) entra na etapa 2.
  // updatedAt já carimbado pra futuro sync LWW.
  const PROFILE_KEY = "tcg-collector-profile-v1";
  // isPublic nasce LIGADO (decisão de produto, 2026-08-02): quem cria conta já
  // sai com perfil público; desligar fica nas Configurações. Seguro pras contas
  // existentes: sem @ nada é publicado (publishProfile exige handle), e quem já
  // salvou o perfil alguma vez tem isPublic explícito no localStorage/nuvem —
  // o default só alcança perfil virgem.
  const PROFILE_DEFAULTS = { displayName: "", handle: "", isPublic: true, showValues: false };
  function getProfile() {
    try { return Object.assign({}, PROFILE_DEFAULTS, JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}")); }
    catch (e) { return Object.assign({}, PROFILE_DEFAULTS); }
  }
  // Identidade (avatar em monograma + nome + @) do cartão-herói. Era código da
  // Coleção; virou função dividida quando a Lista de Desejo ganhou o mesmo
  // cartão (2026-09-14) — uma cara só nas duas telas. O @ é link só quando o
  // perfil É público (link pra "não encontrado" confunde).
  function renderDashProfile(el) {
    if (!el) return;
    const p = getProfile();
    const nm = (p.displayName || "").trim();
    const showId = nm || p.handle;
    const inicial = (nm || p.handle || "").trim().charAt(0).toUpperCase();
    el.hidden = !showId;
    const handleHtml = p.handle
      ? (p.isPublic
        ? `<a class="dash-profile-handle" href="/users/${escapeAttribute(p.handle)}" title="${escapeAttribute(t("dash.publicProfile"))}">@${escapeHtml(p.handle)}</a>`
        : `<span class="dash-profile-handle">@${escapeHtml(p.handle)}</span>`)
      : "";
    el.innerHTML = showId
      ? `<div class="dash-profile-who">
          ${inicial ? `<span class="dash-avatar" aria-hidden="true"><span class="dash-avatar-in">${escapeHtml(inicial)}</span></span>` : ""}
          <div class="dash-profile-id"><strong class="dash-profile-name">${escapeHtml(nm || ("@" + p.handle))}</strong>${handleHtml}</div>
        </div>`
      : "";
  }
  function setProfile(patch) {
    const next = Object.assign(getProfile(), patch, { updatedAt: Date.now() });
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); } catch (e) { /* ignora */ }
    return next;
  }
  // @ válido: minúsculas, números e _ (vira slug de URL). Máx. 24.
  function normalizeHandle(raw) {
    return String(raw || "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 24);
  }
  // Link VIVO do perfil público (sempre atualizado) se o usuário é público + tem
  // @; senão null (cai no snapshot). tab="sales"|"graded" abre direto na aba —
  // pelo CAMINHO (/users/<h>/vendas, /users/<h>/graded), que é como o perfil
  // endereça as abas desde 2026-09-21 (o ?t= antigo segue sendo lido lá).
  // `sub` = slug de uma pasta de venda (/users/<h>/vendas/<slug>, 2026-09-27).
  function publicProfileUrl(tab, sub) {
    const p = getProfile();
    if (!(p.isPublic && p.handle && p.handle.length >= 3)) return null;
    const t = tab === "sales" ? "/vendas" + (sub ? "/" + sub : "") : tab === "graded" ? "/graded" : "";
    return "https://sleevu.app/users/" + p.handle + t;
  }
  // Pastas de venda: cada uma tem link público próprio, e o slug sai do NOME
  // ("Cartas Raras" → "cartas-raras"). Nome repetido ganha -2, -3 na ordem das
  // pastas. Um lugar só: o payload do perfil e o "Compartilhar" da página de
  // Vendas leem daqui, senão o link copiado apontaria pra uma pasta que o
  // perfil publicou com outro slug. Devolve Map(id da pasta → slug).
  function saleFolderSlugs(groups) {
    const out = new Map(), usados = new Set();
    (groups || []).forEach((g) => {
      const base = String(g.name || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-+|-+$/g, "") || "pasta";
      let s = base, n = 2;
      while (usados.has(s)) s = `${base}-${n++}`;
      usados.add(s);
      out.set(g.id, s);
    });
    return out;
  }

  // ── CONSENTIMENTO ──────────────────────────────────────────────────────────
  // Base pra decidir o que pode rodar no navegador do visitante. Hoje o site só
  // tem duas categorias de verdade; a terceira já existe porque a intenção é
  // colocar anúncios pra sustentar o projeto, e a regra legal muda com eles:
  //
  //   essential  sempre ligado. Login, preferências, o próprio app. Não é opção.
  //   analytics  ligado por padrão (OPT-OUT). É medição própria, anônima e
  //              agregada, sem cookie e sem terceiro — base de legítimo
  //              interesse na LGPD, com a saída aqui.
  //   ads        DESLIGADO por padrão (OPT-IN). Publicidade comportamental exige
  //              consentimento EXPLÍCITO e prévio — não pode herdar o default do
  //              analytics. Quando os anúncios entrarem, o banner só precisa
  //              chamar setConsent("ads", true) e o script do anunciante ficar
  //              atrás de hasConsent("ads"); nada mais neste arquivo muda.
  const CONSENT_KEY = "sleevu-consent-v1";
  const CONSENT_DEFAULT = { analytics: true, ads: false };
  function readConsent() {
    try {
      const raw = JSON.parse(localStorage.getItem(CONSENT_KEY) || "null");
      return raw && typeof raw === "object" ? Object.assign({}, CONSENT_DEFAULT, raw) : Object.assign({}, CONSENT_DEFAULT);
    } catch (e) { return Object.assign({}, CONSENT_DEFAULT); }
  }
  function hasConsent(cat) {
    if (cat === "essential") return true;
    return !!readConsent()[cat];
  }
  function setConsent(cat, valor) {
    if (cat === "essential") return;
    const c = readConsent();
    const antes = !!c[cat];
    c[cat] = !!valor;
    // Quantos DESLIGARAM a medição (Analytics 2.1): sem esse número não se
    // sabe quanto do público o painel enxerga. Vai só a decisão, no momento
    // dela, pra um contador por dia — sem id, sem página, sem nada que ligue a
    // você (o mesmo grão do contador de views de carta). Só em produção.
    if (cat === "analytics" && antes !== !!valor && AUTH_ENABLED && emProducao()) {
      try {
        fetch(`${SUPABASE_URL}/rest/v1/rpc/consent_tally`, {
          method: "POST", headers: authHeaders(), body: JSON.stringify({ p_on: !!valor }), keepalive: true
        }).catch(semErro);
      } catch (e) { /* contador é opcional */ }
    }
    try { localStorage.setItem(CONSENT_KEY, JSON.stringify(c)); } catch (e) { /* storage bloqueado */ }
    // Recusou a medição: apaga o identificador que existia só pra isso. Deixar
    // pra trás seria guardar um id sem propósito — e sem base legal.
    if (cat === "analytics" && !valor) {
      try { localStorage.removeItem("sleevu-anon-v1"); } catch (e) { /* ignora */ }
    }
  }

  // --- Analytics first-party: ANÔNIMO e agregado (sem cookie de rastreio, sem
  // terceiro). Loga 1 pageview por carregamento na tabela `events`; o id anônimo é
  // um uuid first-party no localStorage só p/ contar visitante único (DAU/MAU). ---
  // true quando o uuid anônimo nasceu NESTE carregamento: é visitante novo de
  // verdade. O share_open usa pra medir quanta gente NOVA um link
  // compartilhado traz (viralidade), sem guardar nada além do flag.
  let anonNovo = false;
  function anonId() {
    // Sem consentimento de medição, NÃO cria nem guarda id. Sem esta guarda o
    // opt-out vazava: o logClientError também chama aqui, então o primeiro erro
    // de JS depois de desligar recriaria o identificador recém-apagado.
    if (!hasConsent("analytics")) return null;
    try {
      let id = localStorage.getItem("sleevu-anon-v1");
      if (!id) {
        id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
          : (Date.now().toString(36) + Math.random().toString(36).slice(2));
        localStorage.setItem("sleevu-anon-v1", id);
        anonNovo = true;
      }
      return id;
    } catch (e) { return null; }
  }
  // Página normalizada (1º segmento, sem .html/query/handle) — sem PII.
  // Debaixo de /games só rodam telas do app com outro nome no /admin: a de
  // Sets em /games/<jogo> (desde 2026-09-30) segue contando como "sets", e a
  // do set em /games/<jogo>/<set>[/<carta>] (2026-10-01), como "detail".
  function analyticsPath() {
    const partes = location.pathname.replace(/^\/+|\/+$/g, "").split("/");
    const seg = partes[0].replace(/\.html$/, "");
    return seg === "games" ? (partes[2] ? "detail" : "sets") : seg || "home";
  }
  // Envio de evento — o mesmo cano do pageview e dos eventos de produto (E6).
  //
  // Só PRODUÇÃO. O logClientError já tinha esta guarda; ao pageview faltava,
  // então cada página aberta em localhost durante o desenvolvimento entrava
  // como visita real — inflando DAU/MAU e as páginas mais vistas com tráfego de
  // quem está construindo o site. Métrica que mistura dev com usuário não serve
  // pra decidir nada.
  //
  // `keepalive` porque vários destes eventos acontecem em cima de uma navegação
  // (o import recarrega a página logo depois): sem ele o navegador cancela a
  // requisição no unload e o evento some justamente nos fluxos que a gente mais
  // quer medir.
  //
  // Com sessão, o JWT vai junto (2026-09-14): o trigger `events_guard` grava
  // `uid = auth.uid()` — é o que separa, no /admin, usuário LOGADO ativo de
  // visitante anônimo (antes DAU/MAU misturavam os dois). O cliente não manda
  // uid no corpo; quem atribui é o banco, a partir do token. Token velho
  // (>50min) fica de fora: viraria 401 e o evento se perderia — sem token o
  // evento entra anônimo, que é o comportamento de sempre.
  function tokenParaEvento() {
    try {
      const s = getSession();
      if (!s || !s.access_token) return null;
      return (Date.now() - (s.ts || 0) < 50 * 60 * 1000) ? s.access_token : null;
    } catch (e) { return null; }
  }
  // Contexto do pageview, tudo agregável e nada identificável: classe do
  // aparelho (toque/ponteiro), idioma do navegador (2 letras), o HOST de
  // origem (só o domínio — nunca caminho nem query) quando veio de fora, e se
  // o navegador se declara automatizado (navigator.webdriver). O último é o que
  // deixa o /admin separar gente de robô que executa JS; o trigger cruza com o
  // user-agent do lado do servidor.
  function contextoPageview() {
    const p = {};
    try {
      p.d = (window.matchMedia && matchMedia("(pointer: coarse)").matches) ? "m" : "d";
      const l = String(navigator.language || "").slice(0, 2).toLowerCase();
      if (/^[a-z]{2}$/.test(l)) p.l = l;
      const ref = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : "";
      if (ref && !/(^|\.)sleevu\.app$/i.test(ref)) p.r = ref.slice(0, 60);
      if (navigator.webdriver) p.wd = 1;
      // Navegador embutido de app (carimbado pelo theme.js): é de onde vem o
      // anúncio, e onde o login com Google não funciona (S5).
      const iab = document.documentElement.getAttribute("data-iab");
      if (iab) p.iab = iab;
      // Aberto como app instalado: o /admin separa a retenção de app × navegador.
      if (isStandalonePWA()) p.s = 1;
      // App das lojas: android | ios (Web × app no /admin, admin_plataformas).
      if (appNativo()) p.pl = window.Capacitor.getPlatform();
      // Campanha (utm_source/utm_campaign) quando a URL traz. Só o rótulo, em
      // minúsculas e cortado — é o que o /admin usa como CANAL da 1ª visita,
      // pra medir quem cada campanha traz que FICA, não só quem chega.
      // Desde 2026-10-06 (auditoria de aquisição) também o anúncio (a =
      // utm_content), pra comparar criativo e não só campanha.
      // O utm_medium (m) entrou em 2026-12-08, com as campanhas pagas do
      // Meta: o utm_source que o Meta preenche (fb, ig, an, msg) não diz se
      // o clique foi PAGO, e um link de bio com utm_source=instagram também é
      // "campanha". É o medium (paid_social) que a admin_pago (20261208a)
      // usa pra separar o pago do orgânico.
      const qs = new URLSearchParams(location.search);
      const utm = (k) => String(qs.get(k) || "").toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 30);
      for (const x of ["usource", "mmedium", "ccampaign", "acontent"]) if (utm("utm_" + x.slice(1))) p[x[0]] = utm("utm_" + x.slice(1));
      // Clique de anúncio que chega SEM utm (o Google Ads só carimba o gclid):
      // o _canal do banco o contava como busca orgânica. Grava o NOME do
      // parâmetro (k), nunca o id; gclid/gbraid/wbraid só existem em anúncio
      // do Google e viram a origem "google-ads". O fbclid fica só no k: o
      // Instagram/Facebook o põe em QUALQUER link, até de post orgânico.
      // TikTok (ttclid) e Bing (msclkid) entram quando houver campanha lá.
      const k = (location.search.match(/[?&](gclid|gbraid|wbraid|fbclid)=/) || [])[1];
      if (k) p.k = k;
      if (k && k[0] != "f" && !p.u) p.u = "google-ads";
      // Lidos, saem da barra (2026-12-08): a etiqueta do anúncio ia junto em
      // todo link copiado ou compartilhado dali, e quem abrisse entrava no
      // /admin como clique pago. O resto da query fica; sem entrada nova no
      // histórico. Roda antes dos scripts da página, e com a medição
      // desligada também — limpar a barra não mede nada.
      const q = location.search.replace(/[?&](utm_\w+|gclid|gbraid|wbraid|fbclid)=[^&]*/gi, "").replace(/^&/, "?");
      if (q != location.search) history.replaceState(history.state, "", location.pathname + q + location.hash);
    } catch (e) { /* sem contexto, o pageview vale do mesmo jeito */ }
    return p;
  }
  // Envio "dispara e esquece": a promessa do fetch REJEITA quando a rede
  // pisca, a aba fecha no meio ou um bloqueador barra o Supabase — e sem
  // .catch() isso vira "Failed to fetch"/"Load failed" não tratado, que o
  // próprio rastreio mandava pro /admin como erro de JS (medido em
  // 2026-10-02: duas por página com o envio falhando; docs/PLANO-TECNICO.md,
  // S1). O try/catch em volta só pega erro SÍNCRONO.
  const semErro = () => {};
  function mandaEvento(nome, props) {
    if (!AUTH_ENABLED || !hasConsent("analytics")) return;
    if (!emProducao()) return;
    // Navegador da equipe (marcado no /admin): com ~15 visitantes por dia,
    // o dono navegando e testando era uma fatia visível do tráfego.
    try { if (localStorage.getItem("sleevu-equipe-v1") === "1") return; } catch (e) { /* sem storage, mede */ }
    try {
      const game = currentGame(), corpo = { name: nome, path: analyticsPath(), anon: anonId(), game };
      // LINHA da página (2026-11-12). O `game` junta as linhas de uma marca —
      // o naruto é o Card Game 2002~2006, o Data Carddass, o CCG e o
      // Shippuden — e o /admin dava tudo como "Naruto", sem dizer qual delas
      // a pessoa abriu. Vai em props.ln só onde o ENDEREÇO diz a linha
      // (/games/<url>, game.js): a chave dela, ou "" no jogo principal. Fora
      // dali (scanner, lançamentos) a página não é de linha nenhuma, e sem a
      // chave o admin_jogos (20261112b) a conta como "sem linha" — o mesmo
      // balde dos eventos de antes deste deploy, que não têm como ser
      // separados.
      if (GAME_LINES[game] && /^\/games\//.test(location.pathname)) (props = props || {}).ln = lineParamOf();
      // POST do blog (2026-11-21). O `path` de /blog e de /blog/<post> é o
      // mesmo "blog", e o /admin não sabia qual post foi lido, de onde veio
      // quem leu nem quanto tempo ficou. Em página de post, todo evento leva
      // em props.bp o que vem depois de /blog/: "<post>" ou "<idioma>/<post>"
      // (a tradução). Quem separa é a admin_blog (20261121a); aqui é só o
      // corte, porque este arquivo vive no teto do check-size (+20 B gz).
      if (/^\/blog\/./.test(location.pathname)) (props = props || {}).bp = location.pathname.slice(6);
      if (props) corpo.props = props;
      fetch(`${SUPABASE_URL}/rest/v1/events`, {
        method: "POST",
        headers: Object.assign(authHeaders(tokenParaEvento()), { Prefer: "return=minimal" }),
        body: JSON.stringify(corpo),
        keepalive: true
      }).catch(semErro);
    } catch (e) { /* analytics nunca quebra a página */ }
  }
  // No app, a versão do binário (Play/App Store) vai junto: é o que diz se
  // um JS novo do live update pode chamar um plugin que a versão instalada
  // não tem. Ela só sai assíncrona da ponte; 800 ms de teto, e sem ela o
  // pageview vai do mesmo jeito.
  function logPageview() {
    const p = contextoPageview(), app = p.pl && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (!app || !app.getInfo) return mandaEvento("pageview", p);
    Promise.race([app.getInfo(), new Promise((r) => setTimeout(r, 800))])
      .then((i) => { if (i && i.version) p.av = String(i.version).slice(0, 20); }, semErro)
      .then(() => mandaEvento("pageview", p));
  }
  // Eventos de PRODUTO (E6). Cada um é uma AÇÃO CONCLUÍDA que a pessoa escolheu
  // fazer — não um clique de caminho. É o que responde "quantos importaram de
  // fato", pergunta que hoje se responde no palpite. Os nomes têm que existir na
  // whitelist do trigger `events_guard` (migração 20260830a): nome fora dela é
  // descartado CALADO pelo banco, então inventar um aqui mede zero sem erro
  // nenhum aparecer.
  const EVENTOS = ["export_done", "import_done", "deck_created", "backup_done", "share_created",
    "scan_open", "scan_done", "card_added", "collection_first", "login_gate",
    // Analytics v2 (migração 20260923a).
    "store_click", "signup", "search_empty", "share_open", "pwa_install",
    // Vitrine (migração 20260927a): o espaço de anúncio, ver src/ads.js.
    "ad_view", "ad_click",
    // Analytics 2.1 (migração 20260928a).
    "page_time", "search_hit", "onboard_state", "exp_view"];
  function logEvento(nome, props) {
    if (EVENTOS.indexOf(nome) < 0) return;
    mandaEvento(nome, props);
  }

  // ── FUNIL DE ATIVAÇÃO ──────────────────────────────────────────────────────
  // Os cinco de cima respondem "quantos terminaram tal ação". Não respondem
  // nada sobre o CAMINHO: quanta gente abriu o scanner, quantas leituras deram
  // código, quantas acharam carta, quantas viraram coleção — e quão rápido se
  // cadastra. Sem isso, tráfego de UA chega e ninguém sabe ler o que ele fez;
  // medir depois não recupera a coorte que já passou.
  //
  // Por que os eventos são AGREGADOS e não um por carta: o `events_guard`
  // aceita 60 eventos por MINUTO por IP e descarta o resto CALADO. Um funil
  // ingênuo (abriu/leu/achou/adicionou, por carta) estoura isso com 15 cartas
  // por minuto — e apagaria justamente a medição de quem mais usa o produto,
  // que é quem o funil existe pra enxergar. Então o scanner manda UM resumo ao
  // fechar e o cadastro manda UM resumo por RAJADA, com os números em props:
  // dois eventos por sessão de scanner em vez de quatro por carta.
  const RAJADA_MS = 20000;  // silêncio que fecha uma rajada de cadastro
  const ORIGENS = ["ui", "scan", "csv", "lista"];
  let origemCadastro = "ui";
  // O `add` do store é o gargalo por onde TODA carta entra, mas ele não sabe de
  // onde veio o clique — então quem sabe avisa antes.
  function setOrigemCadastro(via) { origemCadastro = ORIGENS.indexOf(via) >= 0 ? via : "ui"; }

  let rajada = null;
  function fecharRajada() {
    const r = rajada;
    rajada = null;
    if (!r || !r.n) return;
    clearTimeout(r.timer);
    // n + ms = o RITMO de cadastro, que é a métrica de "100 cartas em quanto
    // tempo" sem depender de alguém fazer exatamente 100.
    logEvento("card_added", { via: r.via, n: r.n, ms: Math.max(0, Date.now() - r.t0) });
  }
  function marcarCadastro() {
    const via = origemCadastro;
    if (rajada && rajada.via !== via) fecharRajada();   // trocou de caminho: são duas rajadas
    if (!rajada) rajada = { via, n: 0, t0: Date.now(), timer: null };
    rajada.n += 1;
    clearTimeout(rajada.timer);
    rajada.timer = setTimeout(fecharRajada, RAJADA_MS);
  }
  // Fecha a rajada quando a aba some, senão o último lote — o mais interessante,
  // porque é o que a pessoa fez antes de sair — nunca vira evento. pagehide (e
  // não unload) porque é o que o iOS dispara; o keepalive do fetch entrega.
  try {
    window.addEventListener("pagehide", fecharRajada);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") fecharRajada(); });
  } catch (e) { /* analytics nunca quebra a página */ }

  // ATIVAÇÃO: a primeira carta da vida. É a primeira pergunta de qualquer funil
  // de UA ("dos que instalaram, quantos chegaram a usar") e não se responde com
  // pageview. Uma vez por navegador.
  const ATIVADO_KEY = "tcg-collector-ativado-v1";
  function marcarPrimeiraCarta() {
    try {
      if (localStorage.getItem(ATIVADO_KEY)) return;
      localStorage.setItem(ATIVADO_KEY, "1");
    } catch (e) { return; }  // sem localStorage não dá pra garantir "uma vez só"
    logEvento("collection_first");
  }

  // CLIQUE DE SAÍDA PRA LOJA (store_click). É o número que se leva pra uma
  // loja: "mandamos N pessoas pra vocês no mês, procurando estas cartas".
  // Delegado no document porque o preview da carta é re-renderizado a cada
  // troca de variante/condição — ouvinte no link se perderia. `auxclick` pega
  // o clique do meio (abrir em nova aba), que no desktop é o jeito comum de
  // comparar lojas; o botão direito (button 2) não conta.
  function initStoreClicks() {
    const registra = (e) => {
      if (e.type === "auxclick" && e.button !== 1) return;
      const a = e.target && e.target.closest ? e.target.closest("a[data-mkt]") : null;
      if (!a) return;
      const box = a.closest(".market-links");
      const props = { s: a.dataset.mkt };
      if (box) {
        if (box.dataset.mktGame) props.g = box.dataset.mktGame;
        if (box.dataset.mktCard) props.c = box.dataset.mktCard.slice(0, 80);
        if (box.dataset.mktGr) props.gr = 1;
        if (/^\d{1,7}$/.test(box.dataset.mktV || "")) props.v = Number(box.dataset.mktV);
      }
      try { props.d = (window.matchMedia && matchMedia("(pointer: coarse)").matches) ? "m" : "d"; } catch (err) { /* sem aparelho */ }
      logEvento("store_click", props);
    };
    document.addEventListener("click", registra, true);
    document.addEventListener("auxclick", registra, true);
  }

  // TEMPO DE USO (page_time, Analytics 2.1): quanto tempo a página ficou
  // VISÍVEL — aba em segundo plano não conta, e aba esquecida aberta é cortada
  // em 30 min no banco. Um evento por página, mandado ao sair dela (pagehide:
  // é o que o iOS dispara; o keepalive do fetch entrega). Menos de 2s não vai:
  // é redirecionamento ou clique errado, não uso.
  function initPageTime() {
    let visivelDesde = document.visibilityState === "visible" ? Date.now() : 0;
    let acumulado = 0, enviado = false;
    const pausa = () => { if (visivelDesde) { acumulado += Date.now() - visivelDesde; visivelDesde = 0; } };
    const envia = () => {
      pausa();
      if (enviado || acumulado < 2000) return;
      enviado = true;
      let d = "d";
      try { d = (window.matchMedia && matchMedia("(pointer: coarse)").matches) ? "m" : "d"; } catch (e) { /* sem aparelho */ }
      logEvento("page_time", { ms: Math.min(Math.round(acumulado), 1800000), d });
    };
    // No app das lojas, ir pro segundo plano NÃO dispara pagehide (é a mesma
    // página, só escondida) e o sistema pode fechar o app ali: a última tela
    // da visita sumiria e o tempo do app sairia menor que o da web. Lá, o
    // envio sai no 1º "escondeu" (o que voltar depois na mesma tela não
    // soma). Na web segue só o pagehide, pra série não mudar de régua.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") { if (!visivelDesde) visivelDesde = Date.now(); }
      else if (appNativo()) envia();
      else pausa();
    });
    window.addEventListener("pagehide", envia);
  }

  // EXPERIMENTOS A/B (Analytics 2.1). Uso:
  //   const v = experimento("home_cta", ["a", "b"]);   // "a" ou "b"
  //   if (v === "b") { …variante nova… }
  // A variante é sorteada UMA vez por navegador e fica guardada (a pessoa não
  // pula de uma versão pra outra entre visitas). exp_view sai uma vez por
  // sessão por experimento; o /admin (aba Experimentos) cruza quem viu cada
  // variante com ativação, conta, clique em loja e retorno. Sem consentimento
  // de medição a variante é sorteada igual, só não é registrada.
  const EXP_KEY = "sleevu-exp-v1";
  function experimento(nome, variantes) {
    const lista = Array.isArray(variantes) && variantes.length ? variantes.map(String) : ["a", "b"];
    if (!/^[a-z0-9_]{1,30}$/.test(String(nome || ""))) return lista[0];
    let mapa = {};
    try { mapa = JSON.parse(localStorage.getItem(EXP_KEY) || "{}") || {}; } catch (e) { mapa = {}; }
    let v = mapa[nome];
    if (lista.indexOf(v) < 0) {
      v = lista[Math.floor(Math.random() * lista.length)];
      mapa[nome] = v;
      try { localStorage.setItem(EXP_KEY, JSON.stringify(mapa)); } catch (e) { /* sem storage: sorteia de novo na próxima */ }
    }
    try {
      const k = `sleevu-exp-visto:${nome}`;
      if (!sessionStorage.getItem(k)) {
        sessionStorage.setItem(k, "1");
        logEvento("exp_view", { e: nome, v: String(v).slice(0, 20) });
      }
    } catch (e) { /* sem sessionStorage: não registra */ }
    return v;
  }

  // CONTA NOVA (signup). O Supabase não avisa "criou agora" — o link mágico e
  // o Google voltam iguais pra conta velha e nova. O que distingue é o
  // created_at do usuário: recente (24h, o link mágico pode ser clicado horas
  // depois de pedido) e ainda não marcado neste navegador = conta nova.
  function marcarSignup(user) {
    try {
      if (!user || !user.id || !user.created_at) return;
      if (Date.now() - new Date(user.created_at).getTime() > 24 * 3600 * 1000) return;
      const k = `sleevu-signup-${user.id}`;
      if (localStorage.getItem(k)) return;
      localStorage.setItem(k, "1");
      const prov = (user.app_metadata && user.app_metadata.provider) || "email";
      logEvento("signup", { m: String(prov).slice(0, 16) });
    } catch (e) { /* analytics nunca quebra o login */ }
  }

  // --- Error tracking first-party: erros de JS em produção viram eventos
  // anônimos (name="jserror") na MESMA tabela `events` do analytics — sem
  // serviço terceiro, sem PII. O /admin lê o agregado (admin_erros, migração
  // 20261003a; a error_summary antiga segue de reserva).
  //
  // v2 (2026-10-03, docs/PLANO-TECNICO.md): os ouvintes passaram pro
  // theme.js, que enfileira em window.__sleevuErros desde o 1º script da
  // página; aqui a fila só é ligada ao envio. O src/erros.js (contexto:
  // aparelho, navegador, app embutido, leva; filtro de ruído; teto por
  // sessão) desce sob demanda no primeiro erro — página sem erro não paga
  // nada. Se nem ele vier (página de uma leva que já saiu do ar, o 404 do
  // arquivo com hash), vai o mínimo direto daqui: é justamente o caso que
  // mais importa ver.
  function logClientError(message, source, k) {
    try { if (window.__sleevuErroPoe) window.__sleevuErroPoe({ k: k || "js", m: message, s: source }); } catch (e) { /* rastreio nunca quebra a página */ }
  }
  function initErros() {
    if (!AUTH_ENABLED || !emProducao()) return; // só produção
    let modulo = null, minimos = 3;
    // Com a medição desligada, o erro ainda sai (é o que deixa consertar o
    // site), mas SEM nada da pessoa: o anonId() já vem nulo, e sem o token o
    // banco não grava a conta (uid). A política de privacidade promete isso.
    const envio = () => ({
      url: `${SUPABASE_URL}/rest/v1/events`,
      headers: Object.assign(authHeaders(hasConsent("analytics") ? tokenParaEvento() : null), { Prefer: "return=minimal" }),
      anon: anonId(), game: currentGame(), path: analyticsPath(),
      lg: getSession() ? 1 : 0, pwa: isStandalonePWA() ? 1 : 0
    });
    window.__sleevuErroNovo = () => {
      modulo = modulo || injectScript("src/erros.js");
      modulo.then((ok) => {
        if (ok && window.TCGErros) { window.TCGErros.despeja(envio()); return; }
        const e = envio(), fila = window.__sleevuErros || [];
        const lote = fila.splice(0, fila.length).slice(0, minimos);
        minimos -= lote.length;
        lote.forEach((x) => fetch(e.url, {
          method: "POST", headers: e.headers, keepalive: true,
          body: JSON.stringify({ name: "jserror", path: e.path, anon: e.anon, game: e.game, props: { m: String(x.m).slice(0, 300), s: String(x.s || "").slice(0, 200), k: x.k, v: buildDaPagina() } })
        }).catch(semErro));
      });
    };
    if ((window.__sleevuErros || []).length) window.__sleevuErroNovo();
  }

  // --- Web push: aviso de quedas da wishlist (só logados; opt-in nas Config) ---
  // A assinatura do navegador vai pra push_subs (RLS por dono); o robô semanal do
  // CI cruza a wishlist sincronizada com os price-deltas e envia. A chave abaixo
  // é a VAPID PÚBLICA (por design); a privada vive só nos GitHub Secrets.
  const VAPID_PUBLIC_KEY = "BP-4UgJQ79n0nYxdddKDBMjIh5GHDNYQv9gGftS0wzdk9-6ei7WupeCbA-l_nZ52BL1G0TDBsRAjMNoAJhiWytg";
  function vapidKeyBytes() {
    const b64 = (VAPID_PUBLIC_KEY + "=".repeat((4 - (VAPID_PUBLIC_KEY.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(b64);
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }
  async function pushAuthedFetch(path, init) {
    let s = getSession();
    if (!s) return null;
    if (Date.now() - (s.ts || 0) > 50 * 60 * 1000) s = (await refreshSession()) || s;
    return fetch(`${SUPABASE_URL}${path}`, Object.assign({}, init, { headers: Object.assign(authHeaders(s.access_token), (init && init.headers) || {}) }));
  }
  const pushWishlist = {
    supported: () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
    async isOn() {
      try {
        if (!this.supported() || !getSession()) return false;
        const reg = await navigator.serviceWorker.ready;
        return !!(await reg.pushManager.getSubscription());
      } catch (e) { return false; }
    },
    // Liga: pede permissão, assina e grava no banco. Retorna "ok" | "denied" |
    // "auth" (precisa logar) | "error".
    async enable() {
      try {
        if (!this.supported()) return "error";
        if (!getSession()) return "auth";
        const perm = await Notification.requestPermission();
        if (perm !== "granted") return "denied";
        const reg = await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription())
          || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes() }));
        const j = sub.toJSON();
        const s = getSession();
        const r = await pushAuthedFetch("/rest/v1/push_subs?on_conflict=user_id,endpoint", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({ user_id: s.user.id, endpoint: sub.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, lang: ["pt", "en", "es"].includes(getLanguage()) ? getLanguage() : "en" })
        });
        return r && r.ok ? "ok" : "error";
      } catch (e) { return "error"; }
    },
    async disable() {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await pushAuthedFetch(`/rest/v1/push_subs?endpoint=eq.${encodeURIComponent(sub.endpoint)}`, { method: "DELETE" });
          await sub.unsubscribe();
        }
        return "ok";
      } catch (e) { return "error"; }
    }
  };

  // Views por CARTA (agregado e anônimo, tabela card_views): alimenta "mais
  // vistas". 1 view por carta por sessão (throttle no sessionStorage); a escrita
  // é via RPC validada no servidor. Nunca quebra a página.
  function logCardView(card) {
    if (!AUTH_ENABLED || !card || !card.id) return;
    // Só produção, mesma razão do logPageview: abrir cartas em localhost
    // testando empurrava elas pro ranking de "mais vistas" do site real.
    if (!emProducao()) return;
    try {
      const game = normalizeGame(card.game || currentGame());
      const k = `tcg-viewed:${game}:${card.id}`;
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, "1");
      fetch(`${SUPABASE_URL}/rest/v1/rpc/increment_card_view`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ p_game: game, p_card_id: card.id }),
        keepalive: true
      }).catch(semErro);
    } catch (e) { /* contador é opcional */ }
  }
  // ── Preço da Comunidade: contribuição (F2 de docs/COMMUNITY-PRICES.md) ──────
  // Pref LOCAL (não sincroniza: é escolha do APARELHO, como o tema). Padrão
  // LIGADO, no mesmo desenho do opt-out de analytics — decisão do Fernando.
  const COMMUNITY_PREF = "tcg-collector-pref-community-prices";
  function communityPricesEnabled() {
    try { return localStorage.getItem(COMMUNITY_PREF) !== "off"; } catch (e) { return true; }
  }
  function setCommunityPrices(on) {
    try { localStorage.setItem(COMMUNITY_PREF, on ? "on" : "off"); } catch (e) { /* ignora */ }
  }

  // Manda UM ponto pro agregado da comunidade. Fire-and-forget: contador é
  // acessório e nunca pode atrapalhar quem está anotando preço.
  //
  // As guardas, todas necessárias:
  //   pref off      — o usuário desligou nas Configurações;
  //   sem login     — a RPC exige auth.uid() (e desde a 20260807b nem executa);
  //   fora de prod  — anotar preço em localhost não pode sujar o agregado real,
  //                   mesma regra do logCardView/logDeckView;
  //   valor inválido— clamp igual ao do servidor, pra não gastar round-trip.
  //
  // `value` chega SEMPRE em BRL: o preço manual já é BRL por definição (a grade
  // se chama "Preço BR") e a venda é convertida por quem chama. O servidor
  // também normaliza o mês (date_trunc), então o cliente não manda data.
  function contributePrice(opts) {
    const o = opts || {};
    if (!AUTH_ENABLED || !communityPricesEnabled() || !getSession()) return;
    if (!emProducao()) return;
    const v = Number(o.valueBrl);
    if (!(v > 0) || v > 1000000) return;
    if (!o.cardId || !o.variant || !o.cond) return;
    try {
      fetch(`${SUPABASE_URL}/rest/v1/rpc/contribute_price`, {
        method: "POST",
        headers: authHeaders((getSession() || {}).access_token),
        body: JSON.stringify({
          p_game: normalizeGame(o.game || currentGame()),
          p_card_id: String(o.cardId),
          p_variant: String(o.variant),
          p_cond: String(o.cond),
          p_kind: o.kind === "sold" ? "sold" : "listed",
          p_company: o.company ? String(o.company).toLowerCase() : "",
          p_grade: o.grade ? String(o.grade) : "",
          p_value_brl: Math.round(v * 100) / 100
        }),
        keepalive: true
      }).catch(semErro);
    } catch (e) { /* contribuição é acessória */ }
  }
  // Converte pra BRL (moeda-base do agregado). Sem câmbio carregado devolve
  // null — e quem chama desiste em vez de mandar número errado pro agregado.
  function toBrl(value, currency) {
    const v = Number(value);
    if (!(v > 0)) return null;
    if (!currency || currency === "BRL") return v;
    const r = convertMoney(v, currency, "BRL");
    return r == null ? null : r;
  }

  // Views por DECK publicado (tabela deck_views, migration 20260804a) — é o
  // sinal que faz o "Em destaque" da galeria ser destaque de verdade, e não só
  // "o mais recente". Mesmo desenho do logCardView: 1 view por deck por sessão,
  // escrita via RPC validada, só em produção (abrir deck em localhost não pode
  // mexer no ranking do site real) e falha em silêncio.
  function logDeckView(shareId) {
    if (!AUTH_ENABLED || !shareId) return;
    if (!emProducao()) return;
    try {
      const k = `tcg-deckviewed:${shareId}`;
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, "1");
      fetch(`${SUPABASE_URL}/rest/v1/rpc/increment_deck_view`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ p_share_id: shareId }),
        keepalive: true
      }).catch(semErro);
    } catch (e) { /* contador é opcional */ }
  }
  // Contagem de views de VÁRIOS decks numa chamada (a galeria lista até 60).
  // Devolve { shareId: views }. Sem a migration aplicada a RPC não existe (404)
  // e isto devolve {} — a galeria então segue sem ordenar por popularidade.
  async function fetchDeckViews(ids) {
    if (!AUTH_ENABLED || !Array.isArray(ids) || !ids.length) return {};
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/deck_views_for`, {
        method: "POST", headers: authHeaders(), body: JSON.stringify({ p_ids: ids.slice(0, 200) })
      });
      if (!r.ok) return {};
      const rows = await r.json();
      const out = {};
      (rows || []).forEach((x) => { if (x && x.share_id) out[x.share_id] = Number(x.views) || 0; });
      return out;
    } catch (e) { return {}; }
  }
  // Top de views (leitura pública do agregado). Com `game`, o de um jogo. SEM
  // jogo (2026-11-22, Explorar), o de TODOS numa consulta só, cada linha com o
  // jogo dela: a abertura do Explorar fazia um pedido por jogo, 47 de uma vez.
  async function fetchTopViewed(game, limit) {
    if (!AUTH_ENABLED) return [];
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/card_views?${game ? "game=eq." + normalizeGame(game) : "views=gte.2"}&order=views.desc&limit=${limit}&select=card_id,views,game`, { headers: authHeaders() });
      return r.ok ? await r.json() : [];
    } catch (e) { return []; }
  }
  // Trade matching: vendedores (perfis públicos) que têm essas cartas à venda.
  async function findSellers(cardIds) {
    if (!AUTH_ENABLED || !cardIds || !cardIds.length) return [];
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/find_sellers`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ p_card_ids: cardIds.slice(0, 300) })
      });
      return r.ok ? await r.json() : [];
    } catch (e) { return []; }
  }

  // Cloudflare Web Analytics: agregado e cookieless (tráfego/origem/países/web vitals).
  // Pages não injeta sozinho, então plugamos o beacon aqui. SÓ em produção
  // (sleevu.app) pra não contar localhost/preview. CSP já libera o host.
  // Respeita a chave "Contar minhas visitas" (2026-10-09): a política diz que,
  // desligada, o site para de contar o uso, Cloudflare incluído. No app nativo
  // não entra: o beacon é do site (o host do app é localhost).
  function injectCfBeacon() {
    if (!/(^|\.)sleevu\.app$/i.test(location.hostname) || !hasConsent("analytics")) return;
    if (document.querySelector("script[data-cf-beacon]")) return;
    const s = document.createElement("script");
    s.defer = true;
    s.src = "https://static.cloudflareinsights.com/beacon.min.js";
    s.setAttribute("data-cf-beacon", '{"token":"bbd254728c214168ab583464d013e2a7"}');
    document.head.appendChild(s);
  }
  // RPC logada: as do /admin (admin_*, error_summary, analytics_summary); as
  // apoio_* saíram com o apoiador sem anúncio em 2026-11-09. Uma porta só
  // desde 2026-10-31. Antes eram cinco funções que repetiam sessão + refresh, NÃO
  // renovavam o token recusado (401) como o resto deste arquivo e devolviam
  // null pra QUALQUER falha — e o /admin lia esse null como "não é admin": o
  // tempo esgotado do banco (57014, a 1ª consulta do dia pega o cache frio)
  // virava "Acesso restrito" e o dono precisava de vários F5 pra ver o painel.
  // Devolve { st, v } (status HTTP + JSON); na falha, { st, code, msg } com o
  // code/message do PostgREST. st 0 = sem sessão ("sessao") ou sem rede ("rede").
  const RPC_LOGADA = /^admin_[a-z_]+$|^(error|analytics)_summary$/;
  async function adminChamada(nome, body) {
    if (!RPC_LOGADA.test(nome)) return { st: 0, code: "nome" };
    let s = getSession();
    if (s && Date.now() - (s.ts || 0) > 50 * 60 * 1000) s = (await refreshSession()) || getSession();
    if (!s) return { st: 0, code: "sessao" };
    const post = (tok) => fetch(`${SUPABASE_URL}/rest/v1/rpc/${nome}`, {
      method: "POST", headers: authHeaders(tok), body: JSON.stringify(body)
    });
    try {
      let r = await post(s.access_token);
      if (r.status === 401) { const ns = await refreshSession(); if (ns) r = await post(ns.access_token); }
      if (r.ok) return { st: r.status, v: r.status === 204 ? null : await r.json() };
      let b = {};
      try { b = await r.json(); } catch (e) { /* corpo não-JSON (gateway) */ }
      return { st: r.status, code: b.code || "", msg: b.message || "" };
    } catch (e) { return { st: 0, code: "rede", msg: String((e && e.message) || e) }; }
  }
  // Quem só quer o valor (ads.js, Configurações, as escritas do /admin):
  // undefined = a RPC não existe no banco (404, migração pendente), null = sem
  // acesso ou falha. `body` opcional: sem ele vai { days }.
  async function adminRpc(nome, days, body) {
    const r = await adminChamada(nome, body || { days: days || 30 });
    return r.st === 404 ? undefined : "v" in r ? r.v : null;
  }
  // Portal da loja (parceiro.html): leitura ANÔNIMA, a credencial é o token do
  // link. undefined = RPC ainda não existe; null = link inválido/revogado.
  async function partnerReport(token, days) {
    if (!AUTH_ENABLED || !/^[0-9a-f]{64}$/.test(String(token || ""))) return null;
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/partner_report`, {
        method: "POST", headers: authHeaders(), body: JSON.stringify({ p_token: token, p_days: days || 30 })
      });
      if (r.status === 404) return undefined;
      if (!r.ok) return null;
      return await r.json();
    } catch (e) { return null; }
  }
  // Usuário logado (enxuto) pra páginas que só precisam de email/id. null = deslogado.
  function currentUser() {
    const s = getSession();
    return s && s.user ? { email: s.user.email || "", id: s.user.id } : null;
  }
  // Contagem rápida da coleção (cópias + cartas distintas) SEM o catálogo: lê o
  // localStorage cru dos dois jogos. {cardId:{variant:qty}}. Usado no perfil/hub.
  function collectionCounts() {
    let copies = 0, distinct = 0;
    GAME_SLUGS.forEach((g) => {
      try {
        const raw = JSON.parse(localStorage.getItem(gameKey("collection-v3", g)) || "{}");
        Object.keys(raw).forEach((cardId) => {
          // v3: cardId -> variante -> condição -> qty (dois níveis até o número).
          const total = Object.values(raw[cardId] || {}).reduce((s, conds) =>
            s + Object.values(conds || {}).reduce((s2, q) => s2 + (Number(q) || 0), 0), 0);
          if (total > 0) { distinct += 1; copies += total; }
        });
      } catch (e) { /* ignora */ }
    });
    return { copies, distinct };
  }
  // ── Histórico de valor (history-v2), por jogo ──────────────────────────────
  // Ponto do dia: {d, c, b, w} = raw, graded, desejos — sempre em BRL, porque a
  // moeda do header muda e o histórico não pode mudar junto.
  //
  // Isto morava no portfolio.js, e por isso o ponto do dia só era gravado por
  // quem ABRIA o Portfólio: quem usa o site pelo Hub e pela Coleção — que
  // calculam o MESMO patrimônio — deixava buracos no histórico, e o gráfico
  // depois mostrava uma reta entre duas datas distantes. Aqui em cima, qualquer
  // tela que já tenha a conta na mão grava o ponto.
  const histKeyOf = (g) => gameKey("history-v2", g);
  // Vale ISOLADO no histórico = ponto gravado com a coleção carregada pela
  // metade (2026-09-12). Antes das guardas `parcial` e quedaSuspeita (abaixo),
  // uma carga manca no celular gravava o dia com R$ 1.680 numa coleção de
  // R$ 195 mil, e o ponto subia pra nuvem: o mergeHistory é UNIÃO por data,
  // então ele voltava pra todo aparelho e o gráfico mostrava um "V" pra
  // sempre. As guardas impedem pontos novos assim; esta função tira os que já
  // existem, em todo caminho por onde o histórico passa (leitura, gravação e
  // mesclagem do sync — senão o vale volta da nuvem na próxima união).
  //
  // Critério: patrimônio (c+b) abaixo de METADE do último ponto são, e o
  // valor volta (≥ metade daquele) em até 14 dias. "Vendi tudo" fica — não
  // recupera; "vendi e recomprei tudo em uma semana" cairia aqui, e é
  // improvável o bastante pra não pagar o preço de manter o buraco. O último
  // ponto nunca é julgado (não tem "depois") — quem cuida dele é a
  // quedaSuspeita na hora de gravar.
  const SANEIA_JANELA_DIAS = 14;
  function saneiaHistorico(hist) {
    if (!Array.isArray(hist) || hist.length < 3) return hist;
    const val = (p) => (Number(p.c) || 0) + (Number(p.b) || 0);
    const dias = (a, b) => (Date.parse(b.d) - Date.parse(a.d)) / 864e5;
    const out = [];
    let i = 0;
    while (i < hist.length) {
      const p = hist[i];
      const antes = out[out.length - 1];
      const piso = antes ? val(antes) * 0.5 : 0;
      if (antes && piso > 0 && val(p) < piso) {
        let j = i + 1;
        while (j < hist.length && dias(p, hist[j]) <= SANEIA_JANELA_DIAS && val(hist[j]) < piso) j++;
        if (j < hist.length && dias(p, hist[j]) <= SANEIA_JANELA_DIAS) { i = j; continue; } // descarta i..j-1
      }
      out.push(p);
      i++;
    }
    return out.length === hist.length ? hist : out;
  }
  function valueHistory(game) {
    try {
      const a = JSON.parse(localStorage.getItem(histKeyOf(game)) || "[]");
      return Array.isArray(a) ? saneiaHistorico(a) : [];
    } catch (e) { return []; }
  }
  // Migra o histórico antigo (v1: c=coleção, b=binders, w=wishlist) pro v2 do
  // mesmo jogo, mapeando c e w; graded (b) começa do zero (antes nem existia).
  function migrateHistoryV1(g) {
    if (valueHistory(g).length) return;
    try {
      const old = JSON.parse(localStorage.getItem(gameKey("history-v1", g)) || "[]");
      if (!Array.isArray(old) || !old.length) return;
      const v2 = old.map((p) => ({ d: p.d, c: p.c || 0, b: 0, w: p.w || 0 }));
      localStorage.setItem(histKeyOf(g), JSON.stringify(v2));
      marcaSuja(histKeyOf(g)); // escrita direta: acorda o laço de sync
    } catch (e) { /* ignora */ }
  }
  // O cookie sleevu_pf_<jogo> foi APOSENTADO. Ele existia pro Hub somar o
  // patrimônio de outro SUBDOMÍNIO sem iframe — plano abandonado: o site é
  // único. O que sobrou dele era custo puro: o payload carregava 50 pontos de
  // histórico que NENHUM leitor usava (o valueSnapshot lê só c/b/w) e ia
  // anexado a toda requisição do domínio, inclusive as centenas de chunks do
  // catálogo e as imagens locais. O history-v2 no localStorage tem o mesmo
  // alcance (mesmo navegador) e ainda sincroniza entre aparelhos.
  //
  // Esta função agora só APAGA o que já foi gravado nos navegadores — sem ela,
  // o cookie de 180 dias continuaria viajando em cada requisição de quem já
  // abriu o Portfólio alguma vez.
  function clearPortfolioCookie(g) {
    try {
      const expira = "=; Path=/; Max-Age=0; SameSite=Lax";
      document.cookie = "sleevu_pf_" + g + expira;
      if (/(^|\.)sleevu\.app$/i.test(location.hostname)) {
        document.cookie = "sleevu_pf_" + g + expira + "; Secure; Domain=.sleevu.app";
      }
    } catch (e) { /* ignora */ }
  }
  // Grava o ponto de hoje de um ou mais jogos e atualiza os cookies do hub.
  //   perGame = { pokemon: { raw, graded, wish, priced, copies }, lorcana: {…} }
  //   (raw/graded/wish na moeda ATUAL — a conversão pra BRL é feita aqui;
  //   priced/copies são CONTAGENS: cópias raw com preço e cópias raw totais, a
  //   COBERTURA da avaliação, que alimenta a guarda de queda falsa abaixo).
  //
  // Campo AUSENTE (undefined/null) preserva o que já está gravado, em vez de
  // zerar: o Hub e a Coleção sabem o patrimônio mas não calculam os desejos, e
  // gravar w:0 de lá apagaria o valor que o Portfólio tinha registrado no mesmo
  // dia. Zero EXPLÍCITO continua sendo gravado (vendeu tudo é um dado real).
  //
  // ── Guarda de QUEDA FALSA ──────────────────────────────────────────────────
  // O vale fantasma no gráfico (despenca num dia, volta no seguinte) nunca foi
  // o mercado: foi um dia em que a carga veio incompleta, o total saiu pela
  // metade e o ponto do dia — que SUBSTITUI o de hoje — registrou a queda. O
  // `parcial` das cargas pega carta que não veio; esta guarda, no próprio ato
  // de gravar, pega o furo que ele não vê: as cartas chegam (a contagem bate)
  // mas a tabela de PREÇOS vem manca — borda com o D1 de preços defasado,
  // chunk de preço que falhou — e cada cópia sem cotação vira R$ 0. Daí o
  // critério exigir as duas coisas JUNTAS: patrimônio caindo além da metade E
  // cobertura de preços desabando. Mercado muda preço; não faz preço sumir.
  // Queda real de preço mantém a cobertura e grava; correção de condição
  // (NM→HP) idem. Slabs ficam fora da cobertura de propósito: valor manual
  // mora no localStorage (imune à carga) e o automático PSA é minoria.
  //
  // O falso positivo (raro: vender só as cartas precificadas e ficar com o
  // resto sem cotação) não pode travar o histórico pra sempre: a observação
  // suprimida fica anotada (history-hold, local — não sincroniza) e, se o
  // MESMO valor reaparecer num dia seguinte, persistiu — então é real e grava.
  // Falha de carga é transitória; patrimônio de verdade se repete amanhã.
  const holdKeyOf = (g) => gameKey("history-hold", g);
  function quedaSuspeita(g, anterior, ponto) {
    const valAntes = (Number(anterior.c) || 0) + (Number(anterior.b) || 0);
    const valNovo = (ponto.c || 0) + (ponto.b || 0);
    // Cobertura só compara quando os DOIS lados a têm: histórico gravado antes
    // deste campo existir não ativa a guarda (ela se arma sozinha no dia
    // seguinte ao primeiro ponto com n/q).
    const cobAntes = anterior.q > 0 && anterior.n != null ? anterior.n / anterior.q : null;
    // q:0 INFORMADO (≠ ausente) é cobertura zero: o dia em que a carga não
    // trouxe carta nenhuma de um jogo pequeno passa batido pelo `parcial` da
    // borda (que só checa acima de 20 ids) e computaria um zero explícito.
    // "Vendi tudo" também cai aqui — e entra amanhã, pela confirmação.
    const cobNova = ponto.q == null ? null : (ponto.q > 0 ? (ponto.n || 0) / ponto.q : 0);
    const suspeita = valAntes > 0 && valNovo < valAntes * 0.5
      && cobAntes > 0 && cobNova != null && cobNova < cobAntes * 0.5;
    if (!suspeita) {
      try { localStorage.removeItem(holdKeyOf(g)); } catch (e) { /* ignora */ }
      return false;
    }
    let hold = null;
    try { hold = JSON.parse(localStorage.getItem(holdKeyOf(g)) || "null"); } catch (e) { /* ignora */ }
    // O mesmo valor (±15%) visto num dia ANTERIOR: persistiu, é real — grava.
    // Mesmo dia não confirma: duas cargas mancas na mesma sessão são o caso
    // comum de falha, não uma evidência independente.
    if (hold && hold.d < ponto.d && Math.abs(valNovo - hold.v) <= Math.max(1, hold.v * 0.15)) {
      try { localStorage.removeItem(holdKeyOf(g)); } catch (e) { /* ignora */ }
      return false;
    }
    try { localStorage.setItem(holdKeyOf(g), JSON.stringify({ d: ponto.d, v: Math.round(valNovo * 100) / 100 })); } catch (e) { /* ignora */ }
    return true;
  }

  function recordValueSnapshot(perGame) {
    const hoje = new Date().toISOString().slice(0, 10);
    // Sem a tabela de câmbio (1ª visita com a rede ruim), um valor em USD/EUR
    // não tem como virar BRL — o fallback antigo gravava o número CRU, e quem
    // usa o header em dólar registrava uma "queda" de 5x. Sem câmbio, sem
    // ponto: o de ontem segue valendo.
    if (currentCurrency !== "BRL" && convertMoney(1, currentCurrency, "BRL") == null) return;
    // Câmbio vencido = ponto contaminado. A maioria das cartas é cotada em
    // USD/EUR, então o valor da coleção passa pelo câmbio mesmo pra quem usa
    // BRL — gravar o ponto de hoje com a cotação de ontem registra no gráfico
    // uma "variação" que é só ruído de dólar, e o chip do Portfólio anuncia
    // isso como se fosse mercado. Melhor pular: a atualização por trás já está
    // a caminho (ver loadFxRates) e o ponto entra na carga seguinte; o
    // histórico tolera buraco por construção (o anterior segue valendo).
    //
    // O teto de 7 dias é a válvula: se a API de câmbio ficar fora do ar dias
    // seguidos, um ponto com cotação velha é melhor do que gráfico vazio.
    const idadeFx = fxIdade();
    if (idadeFx >= FX_FRESCO_MS && idadeFx < 7 * 86400000) return;
    const paraBRL = (v) => { const r = convertMoney(v, currentCurrency, "BRL"); return r == null ? v : Math.round(r * 100) / 100; };
    Object.keys(perGame || {}).forEach((g) => {
      const dados = perGame[g] || {};
      migrateHistoryV1(g);
      // Já SANEADO pelo valueHistory: a regravação abaixo é o que limpa o
      // localStorage de um vale antigo e o marcaSuja sobe a versão limpa.
      const hist = valueHistory(g);
      const doDia = hist.length && hist[hist.length - 1].d === hoje ? hist[hist.length - 1] : null;
      const anterior = doDia || hist[hist.length - 1] || {};
      const campo = (novo, antigo) => (novo == null ? (Number(antigo) || 0) : paraBRL(novo));
      const ponto = {
        d: hoje,
        c: campo(dados.raw, anterior.c),
        b: campo(dados.graded, anterior.b),
        w: campo(dados.wish, anterior.w)
      };
      // Cobertura no ponto (n = cópias precificadas, q = totais): é o que dá ao
      // snapshot SEGUINTE a régua de comparação. q:0 informado também entra —
      // "não tenho cópia raw" é dado, e é o que deixa a guarda ver o dia em que
      // a carga não trouxe carta nenhuma. (O ruído dos 12 jogos vazios de quem
      // coleciona um já morre no filtro de jogo-sem-nada logo abaixo.)
      if (dados.copies != null) {
        ponto.n = Math.max(0, Math.round(Number(dados.priced) || 0));
        ponto.q = Math.max(0, Math.round(Number(dados.copies) || 0));
      }
      // Jogo sem nada e sem histórico não entra: 13 jogos × um ponto de zeros
      // por dia poluiria o localStorage e o sync de quem coleciona um só.
      if (!hist.length && !ponto.c && !ponto.b && !ponto.w) return;
      if (quedaSuspeita(g, anterior, ponto)) return; // ver a guarda lá em cima
      if (doDia) hist[hist.length - 1] = ponto; else hist.push(ponto);
      if (hist.length > 800) hist.splice(0, hist.length - 800);
      try { localStorage.setItem(histKeyOf(g), JSON.stringify(hist)); marcaSuja(histKeyOf(g)); }
      catch (e) { notifyStorageFull(); }
      clearPortfolioCookie(g); // aposentado — ver clearPortfolioCookie
    });
  }

  // networthSeries/networthChange/sparklineSvg moravam aqui: alimentavam a
  // variação de 7 dias + sparkline do cartão de patrimônio do Hub, removidas a
  // pedido (2026-08-25) — a progressão vive no Portfólio, com gráfico de
  // verdade. Sem outro consumidor, saíram junto (export órfão é dívida).

  // Retrato instantâneo do patrimônio, SEM catálogo e SEM rede: soma por jogo
  // o último ponto do histórico do portfólio (history-v2 — que SINCRONIZA na
  // nuvem, então num aparelho recém-logado ele já chegou com o sync do boot) e
  // cai pro cookie sleevu_pf_<game> onde não houver histórico local. Valores
  // em BRL — quem pinta converte pra moeda do header. É o que deixa Hub,
  // Dashboard e Portfólio abrirem com número NA HORA (estilo Collectr): o
  // retrato pinta primeiro, o cálculo fresco troca quando os chunks chegam.
  function valueSnapshot() {
    let raw = 0, graded = 0, wish = 0, has = false;
    GAME_SLUGS.forEach((g) => {
      let p = null;
      try {
        const h = JSON.parse(localStorage.getItem(gameKey("history-v2", g)) || "null");
        if (Array.isArray(h) && h.length) p = h[h.length - 1];
      } catch (e) { /* histórico ilegível: tenta o cookie */ }
      // Cookie: só LEITURA, e transitória. Ninguém mais grava (ver
      // clearPortfolioCookie) — isto cobre quem ainda tem um gravado e perdeu o
      // localStorage, pra o Hub não voltar a "—" por causa da limpeza. Some
      // sozinho: o Max-Age=0 apaga no primeiro snapshot novo de cada jogo.
      if (!p) {
        const m = String(document.cookie || "").match(new RegExp("(?:^|; )sleevu_pf_" + g + "=([^;]*)"));
        if (m) { try { p = JSON.parse(decodeURIComponent(m[1])); } catch (e) { /* ignora */ } }
      }
      if (!p) return;
      raw += p.c || 0; graded += p.b || 0; wish += p.w || 0; has = true;
    });
    return has ? { raw, graded, wish, total: raw + graded } : null;
  }
  // Valor total do portfólio somando os jogos, na moeda atual — atalho antigo
  // (só cookies) agora em cima do valueSnapshot, que prefere o histórico
  // sincronizado: num aparelho novo o número aparece sem nunca ter aberto o
  // Portfólio nele.
  function portfolioValueTotal() {
    const snap = valueSnapshot();
    if (!snap) return null;
    const v = convertMoney(snap.total, "BRL", getCurrency());
    return v == null ? snap.total : v;
  }

  // Dropdown de bandeira reutilizável: colapsado mostra só a bandeira do item
  // atual; aberto, lista bandeira + sigla (o <select> nativo não estiliza bem
  // no dark e não mostra bandeira). `items`: [{ value, flag, sigla }].
  function createFlagDropdown({ id, current, items, ariaLabel, onSelect, siglaInToggle }) {
    const dd = document.createElement("div");
    dd.className = "lang-dd";
    dd.id = id;
    const currentItem = items.find((item) => item.value === current) || items[0];
    dd.innerHTML = `
      <button type="button" class="lang-dd-toggle" aria-haspopup="listbox" aria-expanded="false" aria-label="${escapeAttribute(ariaLabel)}" title="${escapeAttribute(ariaLabel)}">
        ${currentItem.flag}
        ${siglaInToggle ? `<span class="lang-dd-toggle-sigla">${escapeHtml(currentItem.sigla)}</span>` : ""}
        <span class="lang-dd-caret" aria-hidden="true">▾</span>
      </button>
      <ul class="lang-dd-menu" role="listbox" hidden>
        ${items.map((item) => `<li role="option" tabindex="0" data-value="${escapeAttribute(item.value)}" aria-selected="${item.value === current}" class="lang-dd-option${item.value === current ? " active" : ""}">${item.flag}<span>${escapeHtml(item.sigla)}</span></li>`).join("")}
      </ul>
    `;
    const toggle = dd.querySelector(".lang-dd-toggle");
    const menu = dd.querySelector(".lang-dd-menu");
    const close = () => { menu.hidden = true; toggle.setAttribute("aria-expanded", "false"); };
    toggle.addEventListener("click", () => {
      const willOpen = menu.hidden;
      menu.hidden = !willOpen;
      toggle.setAttribute("aria-expanded", String(willOpen));
    });
    menu.addEventListener("click", (event) => {
      const option = event.target.closest("[data-value]");
      if (option) onSelect(option.dataset.value);
    });
    document.addEventListener("click", (event) => {
      if (!menu.hidden && !event.target.closest(`#${id}`)) close();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !menu.hidden) close();
    });
    return dd;
  }

  // Idioma do SITE: dropdown de bandeira (só bandeira colapsado; bandeira+sigla
  // no menu) no lugar do <select> nativo.
  function initLanguageSwitcher() {
    const select = document.getElementById("languageSwitcher");
    if (!select) return;
    const SITE_SIGLA = { pt: "PT-BR", en: "EN", es: "ES" };
    const items = UI_LANGUAGES.map(({ code }) => ({ value: code, flag: cardFlag(code), sigla: SITE_SIGLA[code] || code.toUpperCase() }));
    const dd = createFlagDropdown({
      id: "siteLangDd",
      current: currentLanguage,
      items,
      ariaLabel: t("lang.aria"),
      onSelect: (value) => { localStorage.setItem(languageStorageKey, value); window.location.reload(); }
    });
    select.replaceWith(dd);
  }

  // Moeda dos valores: dropdown (R$/US$/€) ao lado da bandeira de idioma.
  function initCurrencySwitcher() {
    const actions = document.querySelector(".header-actions");
    if (!actions || document.getElementById("currencyDd")) return;
    const badge = (sym) => `<span class="lang-dd-cur" aria-hidden="true">${sym}</span>`;
    const items = [
      { value: "BRL", flag: badge("R$"), sigla: "BRL" },
      { value: "USD", flag: badge("US$"), sigla: "USD" },
      { value: "EUR", flag: badge("€"), sigla: "EUR" }
    ];
    const dd = createFlagDropdown({
      id: "currencyDd",
      current: currentCurrency,
      items,
      ariaLabel: t("currency.aria"),
      siglaInToggle: true, // mostra a sigla (BRL/USD/EUR) ao lado do símbolo na HUD
      onSelect: (value) => { localStorage.setItem(currencyStorageKey, value); window.location.reload(); }
    });
    actions.insertBefore(dd, actions.firstChild);
  }

  // Bandeiras SVG inline por idioma da carta (renderizam em qualquer SO, ao
  // contrário de emoji de bandeira no Windows).
  const CARD_FLAG_SVGS = {
    en: '<svg viewBox="0 0 20 14"><rect width="20" height="14" fill="#b22234"/><g fill="#fff"><rect y="2" width="20" height="2"/><rect y="6" width="20" height="2"/><rect y="10" width="20" height="2"/></g><rect width="9" height="8" fill="#3c3b6e"/><g fill="#fff"><circle cx="2" cy="2" r=".7"/><circle cx="4.5" cy="2" r=".7"/><circle cx="7" cy="2" r=".7"/><circle cx="3.2" cy="4" r=".7"/><circle cx="5.7" cy="4" r=".7"/><circle cx="2" cy="6" r=".7"/><circle cx="4.5" cy="6" r=".7"/><circle cx="7" cy="6" r=".7"/></g></svg>',
    ja: '<svg viewBox="0 0 20 14"><rect width="20" height="14" fill="#fff"/><circle cx="10" cy="7" r="4" fill="#bc002d"/></svg>',
    zh: '<svg viewBox="0 0 20 14"><rect width="20" height="14" fill="#de2910"/><polygon points="10,3 10.94,5.71 13.8,5.76 11.52,7.49 12.35,10.24 10,8.6 7.65,10.24 8.48,7.49 6.2,5.76 9.06,5.71" fill="#ffde00"/></svg>',
    pt: '<svg viewBox="0 0 20 14"><rect width="20" height="14" fill="#009b3a"/><polygon points="10,1.6 18.4,7 10,12.4 1.6,7" fill="#fedf00"/><circle cx="10" cy="7" r="2.6" fill="#002776"/></svg>',
    // Espanha (só idioma do SITE; não existe "es" como idioma de carta).
    es: '<svg viewBox="0 0 20 14"><rect width="20" height="14" fill="#aa151b"/><rect y="3.5" width="20" height="7" fill="#f1bf00"/></svg>'
  };

  // Emoji da bandeira (pra usar em <option>, que não aceita SVG/HTML). Casa com
  // os flags SVG: en=EUA, ja=Japão, zh=China, pt=Brasil.
  const CARD_FLAG_EMOJI = { en: "🇺🇸", ja: "🇯🇵", zh: "🇨🇳", pt: "🇧🇷" };
  function cardFlagEmoji(language) {
    return CARD_FLAG_EMOJI[normalizeCardLanguage(language)] || "";
  }

  function normalizeCardLanguage(language) {
    const code = String(language || "").toLowerCase();
    if (code.startsWith("pt")) return "pt";
    if (code.startsWith("ja") || code === "jp") return "ja";
    if (code.startsWith("zh")) return "zh";
    if (code.startsWith("en")) return "en";
    return code;
  }

  // Origem de lançamento da carta: japonês, chinês ou internacional (inglês e
  // demais idiomas ocidentais, que compartilham os mesmos sets).
  function cardLanguageRegion(language) {
    const code = normalizeCardLanguage(language);
    if (code === "ja") return "japanese";
    if (code === "zh") return "chinese";
    if (code === "pt") return "portuguese";
    return "english";
  }

  // Escolhe UMA edição de set dentro de uma lista de cartas que só foi filtrada
  // pelo NOME. O nome não é chave única no catálogo, em dois casos reais:
  //   · MESMA edição em línguas diferentes — "151" tem 207 cartas em EN e 207
  //     em PT, sob o mesmo setId (sv03.5); idem XY, Black & White, os Black
  //     Star Promos e os sets chineses (zh-cn + zh-tw);
  //   · edições DIFERENTES de nome igual — レイジングサーフ é SV3a E SV4a;
  //     "Pokémon GO" é swsh10.5 (EN/PT) e S10b (JA/ZH).
  // Sem isto a página do set juntava tudo: o "151" abria com 414 cartas, o
  // progresso corria sobre o dobro dos slots e — o sintoma que apareceu
  // primeiro — "Valor total" e "Falta comprar" saíam no DOBRO, porque a carta
  // PT não tem preço próprio e reaproveita a referência da EN (basePricingId).
  // A LISTA de sets nunca teve isso (ela filtra por região, Inglês por padrão),
  // então lista e detalhe do mesmo set discordavam.
  //
  // Edição = setId + região de idioma. `wantedSetId`/`wantedRegion` vêm do link
  // da lista, que sabe qual edição está mostrando; sem eles (link compartilhado,
  // favorito antigo) vale a preferência de idioma de carta, ou Inglês — e, se
  // não houver edição nessa região, a maior que houver. Set de nome único
  // devolve a lista intacta.
  function pickSetEdition(cardsOfName, wantedSetId, wantedRegion) {
    const all = cardsOfName || [];
    if (all.length < 2) return all;
    const editions = new Map();
    all.forEach((card) => {
      const key = `${card.setId || ""}|${cardLanguageRegion(card.language)}`;
      if (!editions.has(key)) editions.set(key, []);
      editions.get(key).push(card);
    });
    if (editions.size === 1) return all;
    const pref = getCardLang();
    const region = wantedRegion || (pref !== "all" ? cardLanguageRegion(pref) : "english");
    // setId pedido > região pedida > edição mais completa. A última parcela é
    // sempre < 1, então só desempata — nunca vence um critério pedido.
    const score = (entry) => {
      const parts = entry[0].split("|");
      return (wantedSetId && parts[0] === wantedSetId ? 4 : 0)
        + (parts[1] === region ? 2 : 0)
        + entry[1].length / (all.length + 1);
    };
    return Array.from(editions.entries()).sort((a, b) => score(b) - score(a))[0][1];
  }

  function cardLanguageLabel(language) {
    const code = normalizeCardLanguage(language);
    const translated = t(`cardLang.${code}`);
    return translated === `cardLang.${code}` ? cardLangSigla(language) : translated;
  }

  // Sigla curta de exibição do idioma. "ja" é o código interno (TCGdex/IDs),
  // mas mostramos "JP" para o usuário. Padroniza o rótulo curto em todo o site.
  const LANG_SIGLA = { ja: "JP", zh: "ZH", pt: "PT", en: "EN" };
  function cardLangSigla(language) {
    const code = normalizeCardLanguage(language);
    return LANG_SIGLA[code] || String(language || "").toUpperCase();
  }

  // A bandeira vai como UMA <img> de data: URI (2026-10-08): o SVG inline da
  // dos EUA são 17 nós em CADA tile (que tinha ~67) — numa grade de 60 cartas,
  // mil nós só de bandeira. Mesma figura, e o navegador decodifica cada URI uma vez.
  const flagUri = {};
  function cardFlag(language) {
    const code = normalizeCardLanguage(language);
    const label = cardLanguageLabel(language);
    const svg = CARD_FLAG_SVGS[code];
    if (!svg) {
      return `<span class="card-flag card-flag-text" title="${escapeAttribute(label)}">${escapeHtml(cardLangSigla(language))}</span>`;
    }
    const uri = flagUri[code] || (flagUri[code] = "data:image/svg+xml," + encodeURIComponent(svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')));
    return `<span class="card-flag" title="${escapeAttribute(label)}" role="img" aria-label="${escapeAttribute(label)}"><img src="${uri}" alt="" width="20" height="14"></span>`;
  }

  // Variante de qualidade/formato de um asset da TCGdex. Cartas aceitam
  // qualidade ("low" ≈17KB / "high" ≈68KB em webp; o high.png tem ~970KB) e
  // logos/símbolos aceitam só o formato. URLs de outros domínios passam direto.
  function tcgdexAssetUrl(url, quality) {
    if (!url || !url.includes("assets.tcgdex.net")) return url;
    return url.replace(/(?:\/(low|high))?\.(png|webp|jpg)$/, (match, currentQuality) => {
      const finalQuality = quality || currentQuality;
      return `${finalQuality ? `/${finalQuality}` : ""}.webp`;
    });
  }

  // Avança o <img> para a próxima URL da cadeia de fallback quando a atual
  // falha (webp → png do mesmo host → fonte alternativa de outro host). Quando a
  // cadeia esgota num host SÓ, tenta a URL original mais UMA vez depois de um
  // respiro (rate-limit/limite de conexões numa coleção grande). Cadeia que
  // falhou em hosts diferentes é falta de imagem, não soluço — até 2026-10-08
  // ela era refeita inteira 4 vezes: 15 pedidos por carta sem imagem, em toda
  // visita (set recém-lançado: 404 do espelho e 403 do TCGplayer, 150 pedidos
  // falhos em 10 cartas). Para no fim com o verso de carta (semImagem).
  const IMG_MAX_RETRIES = 1;
  // Desistiu de vez: na carta da grade (.image-open) e na miniatura das
  // impressões (.print-art), onde o verso já é o "sem imagem" de quem não tem
  // URL, a imagem que falhou vira o MESMO verso. Até 2026-11-12 ficava só a
  // caixa cinza do carregamento, sem aviso, igual a uma carta ainda chegando.
  // Fora desses dois lugares (hover, popup, listas) o elemento fica como está.
  function semImagem(img) {
    const pai = img.parentNode;
    if (pai && pai.classList && (pai.classList.contains("image-open") || pai.classList.contains("print-art"))) {
      img.outerHTML = cardBackPlaceholder();
    }
  }
  const TCGImg = {
    fallback(img) {
      // Guarda o estado original na 1ª falha, p/ reiniciar a cadeia no retry.
      if (!img.hasAttribute("data-img-orig")) {
        img.setAttribute("data-img-orig", img.getAttribute("src") || "");
        img.setAttribute("data-img-orig-fb", img.getAttribute("data-img-fallbacks") || "");
      }
      const list = (img.getAttribute("data-img-fallbacks") || "").split("|").filter(Boolean);
      const next = list.shift();
      if (next) {
        if (list.length) img.setAttribute("data-img-fallbacks", list.join("|"));
        else img.removeAttribute("data-img-fallbacks");
        // srcset VENCE o src: sem tirar os dois atributos o navegador reescolhe
        // uma candidata do srcset e a troca de URL nao acontece — a cadeia de
        // fallback inteira viraria enfeite. Nao volta no retry de proposito: o
        // retry existe pra recuperar a imagem, e a nitidez extra nao vale
        // arriscar o navegador cair de novo na candidata que acabou de falhar.
        img.removeAttribute("srcset");
        img.removeAttribute("sizes");
        img.src = next;
        return;
      }
      // Cadeia esgotada: só a URL original, uma vez, com jitter (p/ não
      // saturar todas as imagens ao mesmo tempo de novo) — e só se a cadeia
      // inteira era de um host (ver acima).
      img.removeAttribute("data-img-fallbacks");
      const tries = +img.getAttribute("data-img-retries") || 0;
      const orig = img.getAttribute("data-img-orig") || "";
      if (tries >= IMG_MAX_RETRIES || !orig) return semImagem(img);
      const host = (u) => { try { return new URL(u, location.href).host; } catch (e) { return u; } };
      if ((img.getAttribute("data-img-orig-fb") || "").split("|").some((u) => u && host(u) !== host(orig))) return semImagem(img);
      img.setAttribute("data-img-retries", String(tries + 1));
      setTimeout(() => {
        if (!img.isConnected || img.classList.contains("is-loaded")) return; // já apareceu/saiu da tela
        // Cache-buster força um fetch novo (a mesma URL não re-dispara load).
        img.src = orig + (orig.indexOf("?") >= 0 ? "&" : "?") + "_r=1";
      }, 1500 + Math.random() * 1500);
    }
  };
  window.TCGImg = TCGImg;

  // Delegação em fase de captura: eventos "error" de <img> não borbulham, mas
  // são capturáveis. Dispara a cadeia de fallback sem onerror inline (que a CSP
  // script-src 'self' bloquearia).
  document.addEventListener("error", (event) => {
    const img = event.target;
    // data-card-img: continua elegível mesmo depois da cadeia esgotar (p/ o retry).
    if (img && img.tagName === "IMG" && (img.hasAttribute("data-img-fallbacks") || img.hasAttribute("data-card-img"))) {
      TCGImg.fallback(img);
    }
  }, true);
  // Fade-in das imagens de carta: aparecem por cima do placeholder cinza conforme
  // carregam (em vez de tudo de uma vez / piscar). "load" não borbulha → captura.
  document.addEventListener("load", (event) => {
    const img = event.target;
    if (!img || img.tagName !== "IMG") return;
    img.classList.add("is-loaded");
    // Carta DEITADA no popup (Líder/Base do Star Wars, Battlefield do
    // Riftbound, Location do Lorcana): a moldura 63/88 com `cover` cortava a
    // carta pela metade. Marca o stack e o CSS troca a moldura pela proporção
    // da própria imagem (30/09/2026).
    const pai = img.parentNode;
    if (!pai || !pai.classList || !pai.classList.contains("preview-image-stack")) return;
    if (img.naturalWidth > img.naturalHeight) pai.classList.add("is-landscape");
    // A grande chegou: a miniatura de baixo sai (2026-10-10). Ela só serve de
    // placeholder, e qualquer diferença entre as duas — a grande caindo pra
    // outra fonte na cadeia, com outro recorte ou canto transparente — virava
    // "duas cartas uma em cima da outra" (teste do Fernando no app, no S10).
    if (!img.classList.contains("preview-image-thumb")) pai.classList.add("tem-grande");
  }, true);

  // setId da pokemontcg.io a partir do da TCGdex. Primeiro consulta o de-para
  // versionado (data/set-id-map.js, gerado por scripts/build-set-id-map.mjs),
  // que cobre os casos onde os ids divergem (promos, McDonald's, sets novos);
  // se não houver entrada, aplica a regra geral (minúsculo + sets duplos SV).
  function pokemontcgSetId(setId) {
    if (!setId) return "";
    const map = window.TCG_SET_ID_MAP || {};
    if (map[setId]) return map[setId];
    return String(setId).toLowerCase()
      .replace(/^sv0*(\d+)\.(\d+)$/, "sv$1pt$2")
      .replace(/^sv0+(\d+)$/, "sv$1");
  }

  // URL da carta na pokemontcg.io (fallback para cartas EN durante um outage
  // da TCGdex). Só vale para cartas EN com número puramente numérico; sets/
  // numerações que não batem simplesmente não geram fallback.
  function pokemontcgImageUrl(card, hires) {
    // EN e PT-BR: os sets PT espelham a numeração EN (151, Fogo Branco, Raio
    // Preto…), então a arte EN do pokemontcg.io serve de fallback quando a
    // TCGdex está fora. JA/ZH têm numeração própria — sem fallback (imagem
    // errada é pior que o verso).
    if (!card || (card.language !== "en" && card.language !== "pt")) return "";
    const setId = pokemontcgSetId(card.setId);
    // O número vai COMO ESTÁ pra pokemontcg.io — inclusive prefixos de letra:
    // H29 (Aquapolis holo), SM240/SVP196 (promos), TG12 (Trainer Gallery), GG05
    // (Galarian Gallery), RC22 (Radiant Collection). A TCGdex costuma não ter arte
    // dessas, e o filtro só-numérico de antes barrava TODAS — agora elas caem no
    // fallback e aparecem. Zeros à esquerda só somem de número puramente numérico
    // (pokemontcg.io usa "196", mas mantém "TG05"). URL errada é inócua: 404 →
    // onerror → placeholder, igual a hoje.
    let number = String(card.number || "").split("/")[0].trim();
    if (/^\d+$/.test(number)) number = number.replace(/^0+/, "");
    // Holos H dos sets e-card: a TCGdex zero-preenche (H07) e a pokemontcg.io
    // não (H7) — só nesses sets; TG05/GG05/SV001 mantêm o zero lá (testado).
    if (/^ecard\d$/.test(setId)) number = number.replace(/^([A-Za-z]+)0+(?=\d)/, "$1");
    if (!setId || !number || !/^[A-Za-z]*\d+[A-Za-z]?$/.test(number)) return "";
    return `https://images.pokemontcg.io/${setId}/${number}${hires ? "_hires" : ""}.png`;
  }

  // Tem alguma imagem exibível? (asset da TCGdex ou fallback EN do pokemontcg.io).
  // Usado para jogar as cartas sem imagem para o fim das grades.
  function cardHasImage(card) {
    return Boolean(card && (card.image || pokemontcgImageUrl(card, false)));
  }

  // Imagem primária de uma carta: o asset da TCGdex se existir, senão a da
  // pokemontcg.io (cartas EN). Retorna { url, fallback } para o localizedImg.
  function cardImageSources(card, hires) {
    const ptcg = pokemontcgImageUrl(card, hires);
    const url = card.image || ptcg;
    return { url, fallback: card.image ? ptcg : "" };
  }

  // Verso de carta para quando NENHUMA API tem imagem (ex.: promos, McDonald's,
  // sets novos). Mantém a estrutura/tamanho de uma carta e avisa "Sem imagem"
  // no topo. Essas cartas ficam por último na grade
  // (cardHasImage = false). Desde 2026-11-12 o verso é da Sleevu, igual em todo
  // jogo: fundo cinza e o wordmark no meio, pintado pelo CSS (mask, como o
  // .brand do header). Antes era azul com uma pokébola, que não fazia sentido
  // numa carta de One Piece ou de Magic.
  // O aviso mora SÓ no aria-label, e o CSS o desenha (`.card-back::before`,
  // content: attr(aria-label)). Até 2026-12-10 ele também era texto num <span>:
  // a página de uma carta chinesa sem imagem renderizava "Image Not Found" 62
  // vezes (a carta, as impressões e o "Mais do set"), e o Google passou a
  // marcar essas páginas como soft 404 logo depois de o site virar inglês
  // (04/12; em pt era "Imagem não Encontrada"). Conteúdo gerado pelo CSS não
  // entra no texto da página; leitor de tela segue lendo o aria-label.
  function cardBackPlaceholder() {
    return `<div class="card-back" role="img" aria-label="${escapeAttribute(t("card.noImageFound"))}">`
      + `<span class="card-back-art"></span>`
      + `</div>`;
  }

  // <img> dos assets do catálogo. Para URLs da TCGdex usa webp (muito menor
  // que o png), com cadeia de fallback no onerror: se a variante webp não
  // existir cai no png do mesmo host, e `fallback` permite uma fonte de outro
  // host (ex.: pokemontcg.io) caso a TCGdex inteira esteja fora do ar.
  // `thumb: true` baixa a qualidade "low" (para grades de cartas).
  // Cada carta/set já tem a imagem no seu próprio idioma (indicado pela
  // bandeira), então a imagem é renderizada como veio do catálogo — sem trocar
  // o idioma da URL pelo idioma da interface.
  // Variante MENOR pra grades nos hosts SEM o parâmetro de qualidade da TCGdex:
  // TCGplayer (One Piece/JP) serve _in_400x400 nativa (~70% menor que a
  // 1000x1000; 400px cobre tile em tela 2x) e o Lorcast serve /normal/ (~34%
  // menor que /large/). onerror volta pra original via cadeia de fallback.
  function gridThumbUrl(u) {
    if (u.indexOf("tcgplayer-cdn.tcgplayer.com") >= 0) return u.replace("_in_1000x1000.jpg", "_in_400x400.jpg");
    if (u.indexOf("cards.lorcast.io") >= 0) return u.replace("/card/digital/large/", "/card/digital/normal/");
    return u;
  }

  // Espelho das imagens no R2 (img.sleevu.app): o job gera WebP em três
  // larguras (300 grade, 600 grade em tela 2x/3x, 1000 popup) a partir da
  // melhor imagem de cada fonte, e a URL é
  // https://img.sleevu.app/<host><caminho da URL do catálogo>@<largura>.webp
  // — só pros hosts que o deploy declarou COMPLETOS (window.SLEEVU
  // .imgMirrorHosts). O host de origem fica no caminho de propósito: os
  // indexOf() acima seguem reconhecendo a fonte. No wsrv.nl (vintage) a URL é
  // toda query e a base sai do parâmetro url (mais o recorte cx/cy/cw/ch da
  // carta na grade, no pcda: 9 cartas por imagem). A origem continua na cadeia de
  // fallback logo atrás do espelho — carta nova de hoje, ainda não espelhada,
  // cai nela sem ninguém perceber. Mesma regra de scripts/lib/img-mirror.mjs
  // (o teste trava as duas). Geração > 1 (.imgMirrorGen) = chave com sufixo
  // .g<n>: imagem regerada não reaproveita a URL que o cache guarda por um ano.
  function mirrorImg(u, w) {
    const S = window.SLEEVU || {};
    const hosts = S.imgMirrorHosts || [];
    const m = /^https:\/\/([^/?#]+)(\/[^?#]*)/.exec(u || "");
    if (!m || hosts.indexOf(m[1]) < 0) return "";
    let base = m[1] + m[2];
    if (m[1] === "wsrv.nl") {
      const q = /[?&]url=([^&]+)/.exec(u);
      if (!q) return "";
      const c = /[?&]cx=(\d+)&cy=(\d+)&cw=(\d+)&ch=(\d+)/.exec(u);
      base = encodeURI("wsrv.nl/" + decodeURIComponent(q[1]).replace(/^https?:\/\//, "") + (c ? "/c" + c.slice(1).join() : ""));
    }
    const g = (S.imgMirrorGen || {})[m[1]];
    return "https://img.sleevu.app/" + base + "@" + w + (g > 1 ? ".g" + g : "") + ".webp";
  }

  // Mesma carta na OUTRA língua do par EN/PT. A TCGdex publica os scans por
  // língua, e não no mesmo dia: um set novo pode já ter as artes em pt e ainda
  // não em en — foi o caso do Pitch Black (me05, jul/2026), que abriu com as
  // cartas EN no verso cinza enquanto as PT apareciam normalmente. EN e PT
  // dividem o MESMO setId e a MESMA numeração, e a ilustração é a mesma (só o
  // texto da carta muda), então a URL da outra língua é esta trocando um
  // segmento. JA/ZH ficam de fora: numeração própria, a URL não casaria.
  // Só assets da TCGdex; qualquer outra URL passa batido.
  function tcgdexSiblingLangUrl(url) {
    if (!url || url.indexOf("assets.tcgdex.net") < 0) return "";
    const swapped = url.replace(
      /(\/\/assets\.tcgdex\.net)\/(en|pt)\//,
      (match, host, lang) => `${host}/${lang === "en" ? "pt" : "en"}/`
    );
    return swapped === url ? "" : swapped;
  }

  // srcset do thumb. A TCGdex publica DUAS variantes do MESMO scan no caminho —
  // low (245x337, ~14 KB) e high (600x825, ~48 KB) — e a grade sempre serviu a
  // low pra todo mundo: num celular DPR 3 uma coluna de ~170 px pede ~510 px
  // reais e recebia 245 esticados (a mesma medicao que o prerender-catalog.mjs
  // ja documenta: 3,8x de escala, borrado). Com srcset+sizes quem escolhe e o
  // navegador: tela 1x continua baixando exatamente os bytes de hoje, tela 2x/3x
  // passa a receber nitidez de fonte. So a TCGdex expoe esse esquema; as outras
  // fontes (TCGplayer, Scryfall, Lorcast) devolvem "" e o <img> sai igual a antes.
  const TCGDEX_QUALIDADE_RE = /(?:\/(?:low|high))?\.(?:png|webp|jpg)$/;
  function tcgdexThumbSrcset(url) {
    const s = String(url || "");
    if (s.indexOf("assets.tcgdex.net") < 0) return "";
    return `${s.replace(TCGDEX_QUALIDADE_RE, "/low.webp")} 245w, ${s.replace(TCGDEX_QUALIDADE_RE, "/high.webp")} 600w`;
  }

  // Largura que o tile de carta realmente ocupa, por faixa de tela. Sao valores
  // de `sizes`, nao de CSS: servem so pro navegador escolher a candidata do
  // srcset. Uma escada so precisa cobrir DUAS grades com ladders diferentes —
  // a .card-grid (2 colunas ate 720px, auto-fill minmax(220px,1fr) acima) e a
  // #salesGrid (2/3/4/6 colunas em 460/680/1000px) — entao ela e
  // aproximada de proposito, e o erro so aparece em tela 1x: pra mais custa
  // bytes, pra menos custa ate 1,2x de escala. Hoje o erro e 3,8x em DPR 3.
  //
  // Margem de nitidez (12/11/2026): os valores abaixo são a largura REAL da
  // imagem vezes 1,3, de propósito. O Fernando comparou com o Collectr e a
  // grade estava mais mole em todos os jogos; medido, a fonte era a mesma (o
  // Collectr serve o arquivo do TCGplayer byte a byte) e a diferença era a
  // escolha da candidata. No desktop a imagem ocupa 212–249 px CSS; com
  // "240px" uma tela a 125% (a do Fernando, e a da maioria dos notebooks com
  // Windows) pede 300 px reais e recebia a de 300 — WebP q80 desenhado 1:1,
  // sem folga, o texto da carta borrava. O Collectr manda 400 pra um quadro
  // de 236 (1,36x) e o navegador reduz. Com a margem, tela 1x segue na de 300
  // (1,2–1,4x) e qualquer tela acima de 1x pega a de 600. Celular não muda:
  // em DPR 2/3 ele já pegava a de 600. Custo: ~3x bytes na grade do desktop
  // com zoom/escala acima de 100%.
  //
  // Largura 450 (14/11/2026, scripts/lib/img-mirror.mjs): com ela no srcset,
  // o notebook a 125%/150% e o celular 2x pegam a 450 em vez da 600 (~33%
  // menos bytes, ainda 1,3–1,5x o que a tela desenha); 1x segue na 300 e 3x
  // na 600. Até 460 px o tile ocupa 39,6–41,3vw (medido em 390 e 460): com
  // a margem de 1,3x, 54vw. Era 60vw (1,5x), e com ele o celular 2x de 390
  // pedia 468 px e pulava a 450.
  const SIZES_CARD_TILE = "(max-width: 460px) 54vw, (max-width: 720px) 40vw, (max-width: 1000px) 34vw, 300px";
  // Binder: ate 700px a pagina empilha e ocupa a largura toda (3 colunas, o
  // padrao do --cols); no desktop a pagina para em cols*230px (slot de ~210).
  // Mesma margem de 1,3x da grade (ver acima).
  const SIZES_BINDER_SLOT = "(max-width: 700px) 40vw, 275px";


  // ── Entrada de texto e cópia manual, SEM window.prompt ────────────────────
  //
  // `window.prompt` é SUPRIMIDO em webview de Instagram e Facebook — e webview
  // de rede social é de onde vem boa parte do tráfego brasileiro. Lá o clique
  // simplesmente não fazia nada: nenhum diálogo, nenhum erro, nenhum jeito de a
  // pessoa saber que o site não estava quebrado. Batia em criar coleção nova,
  // marcar alvo de preço na wishlist, e no plano B de TODA cópia de link.
  //
  // Caixa inline nas classes .list-modal, que já são do núcleo do CSS (nenhum
  // byte novo de estilo). Devolve Promise: string no OK, null no cancelar.
  // `leitura` vira a caixa em "copie daqui" — o texto já vem selecionado.
  function caixaDeTexto(opts) {
    const { titulo = "", valor = "", placeholder = "", leitura = false, ok = null } = opts || {};
    return new Promise((resolve) => {
      const wrap = document.createElement("div");
      wrap.className = "list-modal";
      wrap.innerHTML = `
        <div class="list-modal-box" role="dialog" aria-modal="true" aria-label="${escapeAttribute(titulo)}">
          <h2>${escapeHtml(titulo)}</h2>
          <input class="txt-input" type="text" value="${escapeAttribute(valor)}"${placeholder ? ` placeholder="${escapeAttribute(placeholder)}"` : ""}${leitura ? " readonly" : ""}>
          <div class="list-modal-foot">
            ${leitura ? "" : `<button type="button" class="cta" data-txt-ok>${escapeHtml(ok || t("action.ok"))}</button>`}
            <button type="button" class="lst-mini" data-txt-cancel>${escapeHtml(leitura ? t("export.close") : t("action.cancel"))}</button>
          </div>
        </div>`;
      document.body.appendChild(wrap);
      document.body.classList.add("preview-open");
      const input = wrap.querySelector(".txt-input");
      // Sem foco a caixa é inútil no celular: o teclado não sobe. No modo
      // leitura o select() é o que permite "segurar e copiar" sem digitar.
      setTimeout(() => { input.focus(); input.select(); }, 30);

      let pronto = false;
      const fecha = (v) => {
        if (pronto) return;
        pronto = true;
        wrap.remove();
        document.body.classList.remove("preview-open");
        document.removeEventListener("keydown", tecla);
        resolve(v);
      };
      const confirma = () => fecha(leitura ? null : input.value);
      const tecla = (ev) => {
        if (ev.key === "Escape") fecha(null);
        else if (ev.key === "Enter" && !leitura) { ev.preventDefault(); confirma(); }
      };
      document.addEventListener("keydown", tecla);
      wrap.addEventListener("click", (ev) => {
        if (ev.target === wrap || ev.target.closest("[data-txt-cancel]")) fecha(null);
        else if (ev.target.closest("[data-txt-ok]")) confirma();
      });
    });
  }

  // Copia pro clipboard; se não der (contexto inseguro, permissão negada,
  // navegador antigo), mostra o texto pra copiar à mão — nunca um prompt.
  // Devolve Promise<boolean>: true = foi pro clipboard sozinho.
  function copiaTexto(texto, titulo) {
    const manual = () => caixaDeTexto({ titulo: titulo || t("collection.share.copyManual"), valor: texto, leitura: true }).then(() => false);
    if (!navigator.clipboard || !navigator.clipboard.writeText) return manual();
    return navigator.clipboard.writeText(texto).then(() => true, manual);
  }

  // src + cadeia de fallback de uma imagem de carta: webp da TCGdex (low se
  // `thumb`), depois o png original do mesmo host, depois `fallback` (outro
  // host, ex.: pokemontcg.io) e, por último, a mesma carta na outra língua do
  // par EN/PT (ver tcgdexSiblingLangUrl). É o miolo do localizedImg, separado
  // pra quem monta o <img> por DOM (hoverThumb) usar a MESMA cadeia — a
  // miniatura de hover das Impressões carregava a URL crua e, numa carta que
  // a TCGdex não tem (a pokemontcg.io tem), aparecia quebrada enquanto a
  // imagem grande do mesmo popup, que passa por aqui, aparecia normal.
  function cardImgChain(url, options) {
    const { thumb = false, fallback = "", sizes = "" } = options || {};
    let src = tcgdexAssetUrl(url, thumb ? "low" : "");
    const chain = [];
    if (thumb) {
      const small = gridThumbUrl(src);
      if (small !== src) { chain.push(src); src = small; } // thumb -> tamanho cheio
    }
    if (src !== url && chain.indexOf(url) < 0) chain.push(url); // webp -> png original (mesmo host)
    (Array.isArray(fallback) ? fallback : [fallback]).forEach((entry) => { if (entry) chain.push(entry); });
    // Última tentativa antes do verso cinza: a mesma carta na outra língua do
    // par EN/PT (ver tcgdexSiblingLangUrl). Fica no FIM da cadeia de propósito
    // — só entra quando a língua certa e o espelho da pokemontcg.io falharam —
    // e some sozinha quando a TCGdex publicar o scan que falta, porque a URL
    // original continua sendo a primeira tentativa a cada carregamento.
    const sibling = tcgdexSiblingLangUrl(url);
    if (sibling && chain.indexOf(sibling) < 0) chain.push(sibling);
    // srcset SO quando quem chama declara o espaco que a imagem ocupa (sizes).
    // Sem `sizes` o navegador assume 100vw e baixaria a variante de 600px ate
    // num thumb de 30px — por isso a opcao e opt-in por chamador, e nao um
    // padrao. O src continua sendo a low: quem nao entende srcset ve o de hoje.
    let srcset = thumb && sizes ? tcgdexThumbSrcset(url) : "";
    // Espelho na frente, origem logo atrás (ver mirrorImg): grade pede a de
    // 300 com srcset 300w/600w (tela 2x/3x recebe a 600 — em TODAS as fontes,
    // não só na TCGdex), popup pede a de 1000. A cadeia fica [src de origem,
    // cadeia de origem]: uma falha no espelho cai exatamente no que o site
    // mostrava antes dele. A 450 entra no meio só nos hosts em que toda carta
    // já a tem (window.SLEEVU.imgMirror450, ver SIZES_CARD_TILE).
    const m = mirrorImg(url, thumb ? 300 : 1000);
    if (m) {
      chain.unshift(src);
      src = m;
      const m450 = ((window.SLEEVU || {}).imgMirror450 || []).indexOf((/^https:\/\/([^/?#]+)/.exec(url) || [])[1]) >= 0 ? `, ${mirrorImg(url, 450)} 450w` : "";
      srcset = thumb && sizes ? `${m} 300w${m450}, ${mirrorImg(url, 600)} 600w` : "";
    }
    return { src, chain, srcset };
  }

  function localizedImg(url, options) {
    if (!url) return "";
    const { alt = "", className = "", loading = "", priority = "", sizes = "" } = options || {};
    const classAttr = className ? ` class="${escapeAttribute(className)}"` : "";
    const loadingAttr = loading ? ` loading="${loading}"` : "";
    // priority: "high" pra imagem que costuma ser o LCP da tela (o logo do set
    // no hero). Sem isso ela entra na fila com prioridade baixa, atrás das
    // dezenas de miniaturas da grade que nem estão na primeira dobra.
    const priorityAttr = priority ? ` fetchpriority="${escapeAttribute(priority)}"` : "";
    const { src, chain, srcset } = cardImgChain(url, options);
    const fallbackAttr = chain.length
      ? ` data-img-fallbacks="${escapeAttribute(chain.join("|"))}"`
      : "";
    const srcsetAttr = srcset ? ` srcset="${escapeAttribute(srcset)}" sizes="${escapeAttribute(sizes)}"` : "";
    return `<img${classAttr}${loadingAttr}${priorityAttr} decoding="async" data-card-img src="${escapeAttribute(src)}"${srcsetAttr} alt="${escapeAttribute(alt)}"${fallbackAttr}>`;
  }

  // Miniatura FLUTUANTE de hover (Impressões do popup, editor de listas):
  // aponta o <img> `current` pra `url` com a cadeia de fallback do
  // localizedImg e devolve o elemento que ficou no lugar. É sempre um <img>
  // NOVO por carta, e não um `src` trocado no mesmo nó: o TCGImg.fallback
  // guarda estado por elemento (data-img-orig, retries, um setTimeout de
  // retry) e reaproveitar o nó deixava o retry da carta anterior gravar a URL
  // dela por cima da carta que está sob o mouse. Trocar o nó mata o retry
  // (ele checa isConnected). Mesma URL = mesmo nó, sem refetch.
  function hoverThumb(current, url, options) {
    if (!current || !url) return current;
    if (current.getAttribute("data-thumb-src") === url) return current;
    const { src, chain } = cardImgChain(url, options);
    const next = document.createElement("img");
    // Classe e marcadores (data-print-thumb…) do nó antigo, pra quem o procura
    // continuar achando; o estado do TCGImg (data-img-*) fica pra trás.
    next.className = String(current.className || "").replace(/\bis-loaded\b/g, "").trim();
    Array.from(current.attributes || []).forEach((a) => {
      if (/^data-/.test(a.name) && !/^data-(img-|card-img$|thumb-src$)/.test(a.name)) next.setAttribute(a.name, a.value);
    });
    next.setAttribute("alt", "");
    next.setAttribute("decoding", "async");
    next.setAttribute("data-card-img", "");
    next.setAttribute("data-thumb-src", url);
    if (chain.length) next.setAttribute("data-img-fallbacks", chain.join("|"));
    next.setAttribute("src", src);
    if (typeof current.replaceWith === "function") current.replaceWith(next);
    return next;
  }


  // --- Cotação de mercado (preços internacionais da TCGdex, ao vivo) ----------
  // Referência da carta na API da TCGdex: id sem o sufixo de idioma + o idioma.
  function tcgdexCardRef(card) {
    return {
      lang: card.language || "en",
      id: String(card.id || "").replace(/-(pt|ja|zh-cn|zh-tw|zh)$/, "")
    };
  }

  // Cache de preço da TCGdex (fetchCardPricing, abaixo): uma chave por carta
  // aberta, e nada as apagava. ~0,5 KB cada, dividindo os 5 MB do
  // localStorage com a coleção (a fonte da verdade): cheio, a gravação da
  // coleção falha e a edição é desfeita. Uma vez por página, antes de gravar a
  // próxima, saem as vencidas (2026-10-13).
  let pricingPodado = false;
  function podaPricing() {
    if (pricingPodado) return;
    pricingPodado = true;
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k || k.indexOf("tcg-pricing-") !== 0) continue;
        let vencida = true;
        try { vencida = !(Date.now() - JSON.parse(localStorage.getItem(k)).t < 86400000); } catch (e) { /* inválida: sai */ }
        if (vencida) localStorage.removeItem(k);
      }
    } catch (e) { /* sem storage */ }
  }

  // Preço da carta direto da API da TCGdex (atualizado diariamente), com cache
  // de 24h no localStorage. Retorna o objeto `pricing` ou null.
  // Só Pokémon, e com prazo (2026-10-08): a TCGdex não tem carta de outro jogo,
  // e todo popup de Magic/One Piece/… pedia api.tcgdex.net/…/mtg-fra-459 e
  // levava 404 — a cotação, o gráfico e os vendedores esperavam esse pedido,
  // que não tinha prazo. 404 também fica guardado (a carta não está lá).
  async function fetchCardPricing(card) {
    if (normalizeGame(card.game || currentGame()) !== "pokemon") return null;
    const ref = tcgdexCardRef(card);
    const cacheKey = `tcg-pricing-${ref.lang}-${ref.id}`;
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
      if (cached && Date.now() - cached.t < 86400000) return cached.p;
    } catch (error) { /* cache inválido */ }
    try {
      const response = await fetch(`https://api.tcgdex.net/v2/${ref.lang}/cards/${encodeURIComponent(ref.id)}`,
        typeof AbortSignal !== "undefined" && AbortSignal.timeout ? { signal: AbortSignal.timeout(5000) } : undefined);
      const json = response.ok ? await response.json() : null;
      if (!response.ok && response.status !== 404) return null;
      const pricing = json && json.pricing ? json.pricing : null;
      podaPricing();
      try { localStorage.setItem(cacheKey, JSON.stringify({ t: Date.now(), p: pricing })); } catch (e) { /* cheio */ }
      return pricing;
    } catch (error) {
      return null;
    }
  }

  // Câmbio USD/EUR -> BRL (AwesomeAPI, sem chave), cache diário. { USD, EUR }.
  // Retentativa de fundo (ver loadFxRates): mesma busca, sem prazo, e grava o
  // cache de 24h — mesmo que ninguém escute o evento, a próxima página já abre
  // com o câmbio na mão.
  //
  // RESERVA (2026-10-03, docs/PLANO-TECNICO.md S2): em 02/10 a AwesomeAPI
  // respondeu 429 sem CORS, e o visitante novo (sem câmbio guardado) via a
  // carta sem a cotação de Cardmarket e TCGplayer — sem câmbio a seção some.
  // Quando a API falha, vale o data/fx.generated.json que o build grava
  // (scripts/build-fx.mjs: Banco Central, BCE): mesma origem, sem cota, sem
  // CORS. Sem o arquivo (dev local), segue sem câmbio como antes.
  //
  // O /admin só fica sabendo quando a RESERVA também falha, que é quando a
  // pessoa fica de fato sem cotação (2026-11-14). Até então toda falha da API
  // ia como `falha`, e a reserva cobria todas: 187 de 551 erros em 30 dias, um
  // terço do "erros a cada mil páginas" (429 sem CORS vira "Failed to fetch";
  // um robô de Chrome 145 no Mac sozinho fez 69 "HTTP 429").
  const FX_KEY = "tcg-fx-brl-v1";
  function gravaFx(t, rates) {
    try { localStorage.setItem(FX_KEY, JSON.stringify({ t, r: rates })); } catch (e) { /* ignora */ }
    return rates;
  }
  async function fxComReserva(signal) {
    try {
      const response = await fetch("https://economia.awesomeapi.com.br/last/USD-BRL,EUR-BRL", signal ? { signal } : undefined);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();
      const rates = { USD: Number(json.USDBRL && json.USDBRL.bid) || 0, EUR: Number(json.EURBRL && json.EURBRL.bid) || 0 };
      if (!rates.USD && !rates.EUR) throw new Error("vazio");
      return gravaFx(Date.now(), rates);
    } catch (error) {
      try {
        const r = await fetch("data/fx.generated.json");
        const j = r.ok ? await r.json() : null;
        if (j && j.r && Number(j.r.USD) > 0) return gravaFx(Number(j.t) || Date.now(), { USD: Number(j.r.USD), EUR: Number(j.r.EUR) || 0 });
      } catch (e) { /* sem reserva: segue sem câmbio */ }
      // "câmbio e reserva", não "câmbio:": o prefixo novo separa no banco o
      // que a pessoa sentiu do histórico de antes (que a 20261114a tira).
      logClientError(`câmbio e reserva falharam: ${error && error.name === "TimeoutError" ? "demorou" : (error && error.message) || "falhou"}`, "awesomeapi", "falha");
      return null;
    }
  }
  function fetchFxRatesSemPrazo() { return fxComReserva(); }

  async function fetchFxRatesBRL() {
    try {
      const cached = JSON.parse(localStorage.getItem(FX_KEY) || "null");
      if (cached && Date.now() - cached.t < 86400000) return cached.r;
    } catch (error) { /* ignora */ }
    // TIMEOUT obrigatório: as páginas de catálogo esperam este fetch junto com
    // o catálogo (Promise.all) antes do primeiro render. Sem limite, uma API
    // de terceiro LENTA (não caída — o catch já cobre a caída) segurava a
    // grade inteira, com as cartas já baixadas. Como o cache local vale 24h,
    // isso acontecia uma vez por dia, logo na primeira abertura.
    // typeof: navegador sem AbortSignal (e o sandbox dos testes) segue sem prazo.
    return fxComReserva(typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(2500) : undefined);
  }

  // Estrutura o `pricing` da TCGdex em não-foil/foil com {min, med, max} por
  // moeda. USD vem do TCGplayer (low/market/high); EUR do Cardmarket (low/avg;
  // Cardmarket não tem "máx", então fica vazio).
  function marketQuoteData(pricing, card) {
    const cm = pricing.cardmarket || {};
    const tp = pricing.tcgplayer || {};
    const num = (v) => (typeof v === "number" && v > 0 ? v : null);
    const tpVariant = (keys) => keys.map((k) => tp[k]).find(Boolean) || null;
    const usdFrom = (v) => (v ? { min: num(v.lowPrice), med: num(v.marketPrice) || num(v.midPrice), max: num(v.highPrice) } : null);
    const eurFrom = (low, avg) => (num(low) || num(avg) ? { min: num(low), med: num(avg), max: null } : null);
    const has = (q) => q && (q.min || q.med || q.max);

    // Só mostra os acabamentos que a carta REALMENTE tem (pelas variantes). O
    // Cardmarket reporta um preço único por carta: os campos -holo são o foil;
    // a "base" é o não-foil quando há os dois, mas numa carta só-foil a base é
    // o próprio preço do foil (e não deve virar uma seção "não-foil" fantasma).
    const variants = card && card.variants && card.variants.length ? card.variants : ["Normal"];
    const isFoil = (v) => /holo|revers/i.test(v);
    const hasFoil = variants.some(isFoil);
    const hasNonFoil = variants.some((v) => !isFoil(v));

    const cmBase = eurFrom(cm.low, cm.avg);
    const cmHolo = eurFrom(cm["low-holo"], cm["avg-holo"]);
    const nonfoil = hasNonFoil ? { usd: usdFrom(tpVariant(["normal"])), eur: cmBase } : null;
    const foil = hasFoil ? {
      usd: usdFrom(tpVariant(["holofoil", "reverse-holofoil", "reverseHolofoil", "1stEditionHolofoil"])),
      eur: cmHolo || (hasNonFoil ? null : cmBase)
    } : null;

    return {
      nonfoil: nonfoil && (has(nonfoil.usd) || has(nonfoil.eur)) ? nonfoil : null,
      foil: foil && (has(foil.usd) || has(foil.eur)) ? foil : null,
      updated: String(cm.updated || tp.updated || "").slice(0, 10)
    };
  }

  // Separador decimal do IDIOMA da interface ("," em pt e es, "." em en),
  // tirado do mesmo locale que o fmtMoney usa: o campo de dinheiro lê e
  // escreve como a pessoa vê os preços na tela.
  const MONEY_DEC = (1.5).toLocaleString(getLocale())[1];

  // Valor digitado -> número, na régua do idioma da interface. Até 2026-11-22
  // toda vírgula era decimal, em qualquer idioma: em inglês, "1,250" gravava
  // 1.25 e "$2,000" gravava 2 — preço de venda, pago, alvo da wishlist, slab
  // e preço manual saíam 1000× menores. A 1ª troca põe o texto na forma do pt
  // (o decimal do idioma vira ","; o outro separador, "."), e daí pra baixo a
  // conta é uma só nos três idiomas:
  //   - com os dois separadores, o ÚLTIMO é o decimal ("1.250,50" e
  //     "1,250.50" dão 1250.5 em qualquer idioma);
  //   - só o decimal do idioma: uma vez é decimal (pt "1,250" = 1.25, como
  //     sempre foi; en "1.500" = 1.5), várias é milhar (pt "1,234,567");
  //   - só o outro: milhar se fechar grupos de 3 (pt "1.500", en "1,250");
  //     senão é decimal, pra quem digita no costume do outro idioma (pt
  //     "1.5", en "1,25").
  // Símbolo e espaço saem antes; vazio ou lixo dá 0.
  function parseMoney(text) {
    let s = String(text).replace(/[^\d.,-]/g, "").replace(/[.,]/g, (c) => (c === MONEY_DEC ? "," : "."));
    // Vírgula com outro separador depois dela não é a decimal, é milhar: sai,
    // e o ponto que sobrar (o último separador) passa a ser a vírgula decimal.
    if (/,.*[.,]/.test(s)) s = s.replace(/,/g, "").replace(".", ",");
    return Number(/,|^-?\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s) || 0;
  }

  // Número -> texto de CAMPO de dinheiro: sem símbolo nem milhar, com o
  // decimal do idioma — exatamente o que o parseMoney lê de volta. Eram ~20
  // `.replace(".", ",")` espalhados (e oito placeholder="0,00"), que punham
  // vírgula no campo também em inglês; quem corrigia o valor por cima dela
  // caía no bug acima. Sem valor (0, vazio) devolve "", pro placeholder
  // aparecer. `fixo` pede duas casas; `zero` escreve até o zero — é como se
  // pede o próprio placeholder: moneyInput(0, 1, 1) dá "0,00" ou "0.00".
  // Sem `zero` só sai texto de número (o `> 0` barra o resto), então entra
  // em atributo sem escape.
  function moneyInput(value, fixo, zero) {
    return value > 0 || zero ? (fixo ? value.toFixed(2) : String(value)).replace(".", MONEY_DEC) : "";
  }

  // O separador segue o IDIOMA da interface, não o "pt-BR" fixo de antes: quem
  // usa o site em inglês via "US$ 1.234,56", com os separadores trocados. O
  // SÍMBOLO continua explícito (R$/US$/€) porque a moeda é escolha do usuário,
  // independente do idioma — em en-US, "BRL" sairia como "R$" mesmo, mas em
  // outras combinações o Intl escreveria códigos ("BRL 1,234.56").
  function fmtMoney(currency, value) {
    if (!value) return "—";
    const n = value.toLocaleString(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return currency === "BRL" ? `R$ ${n}` : currency === "USD" ? `US$ ${n}` : `€ ${n}`;
  }

  // Converte um valor (em USD/EUR/BRL) para a moeda escolhida no site, usando o
  // câmbio {USD, EUR} (BRL por unidade) buscado junto com a cotação.
  function toChosenCurrency(value, srcCur, fx) {
    if (!value) return null;
    const cur = currentCurrency;
    if (srcCur === cur) return value;
    if (!fx) return null;
    const brl = srcCur === "BRL" ? value : srcCur === "USD" ? value * (fx.USD || 0) : value * (fx.EUR || 0);
    if (!brl) return null;
    if (cur === "BRL") return brl;
    const rate = cur === "USD" ? fx.USD : fx.EUR;
    return rate ? brl / rate : null;
  }

  // Um "card" de fonte (EUA / Europa / Brasil) com MÍN/MEDIANA/MÁX já na moeda
  // escolhida no site. `source` é o rótulo (ex.: "EUA · TCGplayer").
  // Mínimo e MEDIANA (2026-10-13). O máximo saiu: é o anúncio mais caro do
  // mercado, quase sempre um ponto fora da curva (R$ 50 mil numa carta de
  // R$ 1.600), e nenhuma referência (TCGplayer, Cardmarket) o mostra.
  function marketSourceCard(source, q) {
    const cur = currentCurrency;
    const cell = (label, key) => `<div class="market-cell${key === "med" ? " med" : ""}"><span>${label}</span><strong>${fmtMoney(cur, q[key])}</strong></div>`;
    return `<div class="market-card"><span class="market-card-cur">${escapeHtml(source)}</span><div class="market-cells">${cell(t("market.min"), "min")}${cell(t("market.median"), "med")}</div></div>`;
  }

  // Linha de um acabamento (não-foil/foil): EUA (TCGplayer/USD) e Europa
  // (Cardmarket/EUR) são mercados distintos, então ficam em 2 cards — ambos
  // convertidos para a moeda escolhida. (BR vem do MYP, à parte.)
  // `jp`: o dólar do Duel Masters é o preço de UMA loja japonesa (Yuyu-tei)
  // convertido do iene — não é TCGplayer, e o rótulo tem de dizer isso.
  function marketFinishRow(label, finish, fx, jp) {
    if (!finish) return "";
    const has = (q) => q && (q.min || q.med || q.max);
    const conv = (q, src) => (q ? { min: toChosenCurrency(q.min, src, fx), med: toChosenCurrency(q.med, src, fx), max: toChosenCurrency(q.max, src, fx) } : null);
    const us = conv(finish.usd, "USD");
    const eu = conv(finish.eur, "EUR");
    const cards = [
      has(us) ? marketSourceCard(t(jp ? "market.jp" : "market.us"), us) : "",
      has(eu) ? marketSourceCard(t("market.eu"), eu) : ""
    ].join("");
    if (!cards) return "";
    return `<div class="market-finish"><span class="market-finish-label">${escapeHtml(label)}</span><div class="market-cards">${cards}</div></div>`;
  }

  // Bloco "Brasil (MYP)" a partir do preço BR salvo no catálogo (TCG_PRICING.b =
  // { mn, md, mx } em BRL, vindo do sync do MYP). Vazio se não houver.
  function marketBrRow(card, fx) {
    const table = window.TCG_PRICING;
    if (!table) return "";
    const ref = (card && card.id && (table[card.id] || table[basePricingId(card.id)])) || null;
    const b = ref && ref.b;
    if (!b || !(b.mn || b.md || b.mx)) return "";
    const q = { min: toChosenCurrency(b.mn, "BRL", fx), med: toChosenCurrency(b.md, "BRL", fx), max: toChosenCurrency(b.mx, "BRL", fx) };
    return `<div class="market-finish"><span class="market-finish-label">${escapeHtml(t("market.br"))}</span><div class="market-cards">${marketSourceCard(t("market.brSource"), q)}</div></div>`;
  }

  // Cotação do Lorcana: o preço vem da Lorcast (mercado TCGplayer) — só market
  // por acabamento (não tem MÍN/MEDIANA/MÁX nem Cardmarket). u = não-foil, uf =
  // foil; mostra só os acabamentos que a carta tem (Enchanted/Iconic = só foil).
  function lorcanaMarketHtml(card, fx) {
    const table = window.TCG_PRICING;
    const ref = (table && card && card.id && table[card.id]) || null;
    if (!ref) return "";
    const cur = currentCurrency;
    const vars = card.variants || [];
    const cell = (label, usd, med) => usd > 0 ? `<div class="market-cell${med ? " med" : ""}"><span>${escapeHtml(label)}</span><strong>${fmtMoney(cur, toChosenCurrency(usd, "USD", fx))}</strong></div>` : "";
    // Vintage com preço por VENDAS REAIS (`vd` = data da coleta, 2026-12-03;
    // ver scripts/lib/precos-vendas.mjs): a referência que vale na coleção é o
    // meio entre os dois países, e cada país aparece ao lado.
    const vendas = !!ref.vd;
    const cells = vendas
      ? cell(t("market.salesRef"), ref.u, 1) + cell(t("market.salesUs"), ref.vu) + cell(t("market.salesJp"), ref.vj)
      : (vars.indexOf("Normal") >= 0 ? cell(t("market.nonfoil"), ref.u) : "")
        + (vars.indexOf("Foil") >= 0 ? cell(t("market.foil"), ref.uf > 0 ? ref.uf : ref.u) : "");
    if (!cells) return "";
    return `<div class="market-finish"><span class="market-finish-label">${escapeHtml(t(vendas ? "market.sales" : "market.us"))}</span>`
      + `<div class="market-cards"><div class="market-card"><span class="market-card-cur">${vendas ? [ref.vu > 0 && "eBay", ref.vj > 0 && "Yahoo · Mercari"].filter(Boolean).join(" · ") : "TCGplayer"}</span><div class="market-cells">${cells}</div></div></div></div>`;
  }

  // Título de seção da tela da carta: h2 na PÁGINA da carta (o nome é o h1)
  // e h3 na camada por cima de outra tela (o nome é h2). Antes era sempre h3,
  // e a página pulava do h1 pro h3 (auditoria de design, 2026-12-08).
  function tituloSecao(txt) {
    const h = document.body.classList.contains("carta-pagina") ? "h2" : "h3";
    return `<${h}>${txt}</${h}>`;
  }
  function marketQuoteHtml(pricing, fx, card) {
    // Formato segue o jogo da CARTA, não a sessão: carta Lorcana mostra a cotação
    // Lorcana (LigaLorcana etc.) mesmo numa sessão Pokémon, e vice-versa.
    // Lorcana e One Piece têm a MESMA forma de preço (TCGplayer market u/uf por
    // acabamento) — só muda o texto da fonte.
    const cardGame = card.game || currentGame();
    const jp = cardGame === "duelmasters";
    // Preço por vendas reais (`vd`) usa o mesmo bloco em QUALQUER jogo
    // vintage (2026-12-08, Dragon Ball Carddass): os três preços (meio, EUA
    // e Japão) e a data da coleta, como no Hyper Battle do One Piece.
    const vd = ((window.TCG_PRICING || {})[card.id] || {}).vd;
    if (cardGame === "lorcana" || cardGame === "onepiece" || vd) {
      const lor = lorcanaMarketHtml(card, fx);
      if (!lor) return "";
      const srcKey = vd ? "market.salesSource" : cardGame === "lorcana" ? "market.lorcanaSource" : "market.onepieceSource";
      return `<div class="market-quote-head">${tituloSecao(escapeHtml(t("market.title")))}</div>`
        + lor + `<p class="market-source">${escapeHtml(t(srcKey, { date: vd && new Date(vd + "T12:00:00").toLocaleDateString(getLocale()) }))}</p>`;
    }
    const data = pricing ? marketQuoteData(pricing, card) : { nonfoil: null, foil: null, updated: "" };
    let tcgdex = marketFinishRow(t("market.nonfoil"), data.nonfoil, fx) + marketFinishRow(t("market.foil"), data.foil, fx);
    // Fallback do RAW: carta sem cotação na TCGdex (só-PPT/curada, ex.: Ancient
    // Mew — e TODO o Magic/FAB/etc., que só têm o preço baked) usa o TCG_PRICING
    // (u = não-foil TCGplayer USD, uf = foil, e = Cardmarket EUR).
    // Antes era UMA linha rotulada pelo teste /holo|revers/ (vocabulário
    // Pokémon): carta Magic só-foil saía como "Não-foil" e a dual (Normal+Foil)
    // nunca mostrava o preço do foil. Agora: uma linha por acabamento que a
    // carta tem, e o rótulo do foil usa o nome ESPECIAL quando houver (a
    // impressão Surge mostra "Surge Foil" — é onde o preço muda de verdade).
    if (!tcgdex) {
      const ref2 = card && card.id && pricingRefFor(card.id);
      if (ref2 && (ref2.u > 0 || ref2.e > 0)) {
        const med = (v) => (v > 0 ? { min: null, med: v, max: null } : null);
        const vars2 = cardVariants(card);
        const foilish = (v) => /holo|revers|foil/i.test(v);
        const soFoil = vars2.every(foilish);
        const especial = variantDisplayLabel(card, "Foil");
        const foilLabel = especial !== "Foil" ? especial : t("market.foil");
        if (ref2.v && vars2.some((v) => ref2.v[v] > 0)) {
          // Cotação POR IMPRESSÃO (pricing `v`, Pokémon via TCGplayer): uma
          // linha por variante que a carta tem, com o nome dela. O EUR único do
          // Cardmarket vai junto da primeira linha, como na TCGdex ao vivo.
          tcgdex = vars2.map((v, i) => marketFinishRow(variantDisplayLabel(card, v), { usd: med(usdForVariant(ref2, v)), eur: i === 0 ? med(ref2.e) : null }, fx, jp)).join("");
        } else if (soFoil) {
          tcgdex = marketFinishRow(foilLabel, { usd: med(ref2.u), eur: med(ref2.e) }, fx, jp);
        } else {
          // O `e` (Cardmarket) é um preço único por carta: fica na linha do
          // não-foil, como o marketQuoteData faz com a "base" da TCGdex.
          tcgdex = marketFinishRow(t("market.nonfoil"), { usd: med(ref2.u), eur: med(ref2.e) }, fx, jp)
            + (vars2.some(foilish) && ref2.uf > 0 ? marketFinishRow(foilLabel, { usd: med(ref2.uf), eur: null }, fx) : "");
        }
      }
    }
    const br = marketBrRow(card, fx);
    // As notas PSA moram só na seção de graduadas (fillGradedPrice) desde
    // 2026-10-13: aqui elas apareciam de novo, com os mesmos números.
    if (!tcgdex && !br) return "";
    const updated = data.updated ? `<span class="market-updated">${escapeHtml(t("market.updated", { date: data.updated }))}</span>` : "";
    const srcMarket = `<p class="market-source">${escapeHtml(t(jp ? "market.jpSource" : "market.source"))}</p>`;
    return `<div class="market-quote-head">${tituloSecao(escapeHtml(t("market.title")))}${updated}</div>`
      + tcgdex
      + br
      + srcMarket;
  }

  // --- Variação de preço (histórico semanal do build, sem servidor) ---
  // price-deltas.generated.json: { from, to, c: { cardId: pct } } — % desde o
  // snapshot anterior. Carregado 1x por jogo, sob demanda (só quando um preview
  // abre); ausência (primeira semana / dev) é silenciosa.
  const priceDeltasByGame = {};
  function loadPriceDeltas(game) {
    const g = normalizeGame(game);
    if (!priceDeltasByGame[g]) {
      const dataDir = gameDataDir(g);
      priceDeltasByGame[g] = fetch(dataDir + "price-deltas.generated.json")
        .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    }
    return priceDeltasByGame[g];
  }
  // Janela de 7 DIAS do mesmo acumulador (price-deltas-7d.generated.json).
  // O arquivo curto é a variação desde o snapshot anterior — e o build é
  // diário, então ele mostra o movimento de ONTEM. Pra "caiu de preço nesta
  // semana" isso perde a carta que caiu 20% em passos de 3% ao dia, que é
  // justamente o caso que o aviso existe pra pegar. Cai pro arquivo curto
  // enquanto o de 7d não estiver publicado (deploy mais velho que esta
  // mudança), assim a ordem entre deploy e visita não importa.
  const priceDeltas7dByGame = {};
  function loadPriceDeltas7d(game) {
    const g = normalizeGame(game);
    if (!priceDeltas7dByGame[g]) {
      const dataDir = gameDataDir(g);
      priceDeltas7dByGame[g] = fetch(dataDir + "price-deltas-7d.generated.json")
        .then((r) => (r.ok ? r.json() : null)).catch(() => null)
        .then((d) => (d && d.c ? d : loadPriceDeltas(g)));
    }
    return priceDeltas7dByGame[g];
  }
  function priceDeltaChipHtml(pct, from) {
    const up = pct > 0;
    const title = from ? t("market.deltaSince", { date: from }) : "";
    const n = Math.abs(pct).toLocaleString(getLocale(), { maximumFractionDigits: 1 });
    return `<span class="price-delta ${up ? "is-up" : "is-down"}" title="${escapeAttribute(title)}">${up ? "▲" : "▼"} ${up ? "+" : "−"}${n}%</span>`;
  }
  async function fillPriceDelta(section, card) {
    const f = await fragmentoDaCarta(card);
    const d = f === undefined ? await loadPriceDeltas(card.game || currentGame()) : f && { from: f.xf, c: f.x };
    if (!d || !d.c || !section.isConnected) return;
    const pct = d.c[card.id] != null ? d.c[card.id] : d.c[basePricingId(card.id)];
    if (pct == null) return;
    // Ao lado do VALOR em destaque da tela da carta; sem ele, no título da cotação.
    const alvo = document.querySelector("#cardPreviewModal [data-cs-delta]");
    if (alvo) { if (!alvo.firstChild) alvo.innerHTML = priceDeltaChipHtml(pct, d.from); return; }
    const head = section.querySelector(".market-quote-head :is(h2, h3)");
    if (head && !section.querySelector(".price-delta")) head.insertAdjacentHTML("afterend", priceDeltaChipHtml(pct, d.from));
  }

  // --- Histórico de preço (série DIÁRIA do build, sem servidor) ---
  // price-history.generated.json: { d: [datas], c: { id: { s: "u"|"e"|"b", p } } }.
  // O arquivo do jogo inteiro chegou a 1,5 MB brotli (17,8 MB de JSON) no
  // Pokémon, baixado e interpretado pra desenhar UMA carta. Desde 2026-10-08
  // o popup pede só o FRAGMENTO do set dela (history-shards/<k>.json, ~25 KB,
  // com a série, a variação de 24 h e o graded) quando o manifest anuncia
  // `hs` — ver scripts/lib/history-shards.mjs. `undefined` = deploy sem
  // fragmentos (ou dev): os arquivos inteiros, como antes.
  const fragmentoPorUrl = {};
  function fragmentoDoSet(setId, n) {
    let h = 2166136261;
    for (const ch of String(setId || "")) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return (h >>> 0) % n;
  }
  async function fragmentoDaCarta(card) {
    const g = normalizeGame(card.game || currentGame());
    const meta = await cmdkLoadGameMeta(g).catch(() => null);
    const n = meta && meta.manifest && meta.manifest.hs;
    if (!n) return undefined;
    const url = `${gameDataDir(g)}history-shards/${fragmentoDoSet(card.setId, n)}.json`;
    return fragmentoPorUrl[url] || (fragmentoPorUrl[url] = fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  // ── Eixo X por TEMPO dos gráficos de série do card ────────────────────────
  // Uma régua só, usada pelo gráfico de preço e pelo de graded — a conta vivia
  // duplicada nos dois, e duas cópias divergem (esse bug já custou caro no
  // total da Coleção; ver a decisão "a borda devolve dado, não total").
  //
  // Por que não é a posição na lista: até 19/09/2026 os pontos eram
  // equidistantes, o que só não mentia porque a série era uma janela diária de
  // 60 dias. Desde que o histórico passa a envelhecer por faixas (diário 60d,
  // semanal até 1 ano, mensal depois — scripts/lib/price-history-retention.mjs),
  // um salto de um MÊS ocuparia a mesma largura de um de um dia: a parte antiga
  // da linha, que é justamente o que o acervo longo existe pra mostrar, sairia
  // com a forma errada. O gráfico de patrimônio do Portfólio já fazia por tempo.
  //
  // Devolve { X, pontoEmX }: X(i) é o x no viewBox do ponto i, e pontoEmX(vx) é
  // a volta — com pontos não equidistantes o índice não sai de regra de três,
  // então o crosshair procura o ponto mais PRÓXIMO do dedo.
  function eixoTemporal(datas, W, P) {
    const ms = datas.map((d) => Date.parse(d + "T00:00:00Z"));
    const t0 = ms.length ? ms[0] : 0;
    const span = ms.length ? ms[ms.length - 1] - t0 : 0;
    const util = W - 2 * P;
    // span <= 0: série de um ponto só, ou todas as datas iguais — centraliza em
    // vez de dividir por zero.
    const X = (i) => P + (span <= 0 ? util / 2 : ((ms[i] - t0) / span) * util);
    const pontoEmX = (vx) => {
      let melhor = 0, dist = Infinity;
      for (let i = 0; i < ms.length; i++) { const d = Math.abs(X(i) - vx); if (d < dist) { dist = d; melhor = i; } }
      return melhor;
    };
    return { X, pontoEmX };
  }

  const priceHistoryByGame = {};
  function loadPriceHistory(game) {
    const g = normalizeGame(game);
    if (!priceHistoryByGame[g]) {
      priceHistoryByGame[g] = fetch(gameDataDir(g) + "price-history.generated.json")
        .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    }
    return priceHistoryByGame[g];
  }
  // Moeda da série pelo `s` da fonte (u=TCGplayer USD, e=Cardmarket EUR, b=MYP BRL).
  const HISTORY_CUR = { u: "USD", e: "EUR", b: "BRL" };
  async function fillPriceHistory(section, card, fx) {
    const f = await fragmentoDaCarta(card);
    const h = f === undefined ? await loadPriceHistory(card.game || currentGame()) : f;
    if (!h || !h.c || !section.isConnected) return;
    const entry = h.c[card.id] || h.c[basePricingId(card.id)];
    if (!entry || !Array.isArray(entry.p)) return;
    const cv = HISTORY_CUR[entry.s] || "USD";
    const pts = [];
    (h.d || []).forEach((date, i) => { const v = entry.p[i]; if (v != null && v > 0) pts.push([date, toChosenCurrency(v, cv, fx) || v]); });
    if (pts.length < 3) return; // série curta demais (o acumulador cresce 1 ponto/dia)
    // Onde o gráfico mora: embaixo do VALOR, na tela da carta (é o par que a
    // pessoa lê junto); sem ela, no fim da cotação, como antes.
    const alvo = document.querySelector("#cardPreviewModal [data-cs-chart]") || section;
    // O DESENHO (eixos, períodos, crosshair) mora em src/grafico-preco.js e
    // desce na primeira carta com série (2026-11-12): o núcleo não tinha
    // espaço pra revisão no molde do Collectr. Sem o arquivo, sem gráfico.
    if (!window.TCGGraficoPreco) await injectScript("/src/grafico-preco.js");
    if (!window.TCGGraficoPreco || !section.isConnected || alvo.querySelector(".price-history")) return;
    alvo.insertAdjacentHTML("beforeend", '<div class="price-history"></div>');
    window.TCGGraficoPreco(alvo.lastChild, pts, getCurrency());
  }

  // ── Preço da Comunidade no card (F3 de docs/COMMUNITY-PRICES.md) ───────────
  // Uma chamada por carta aberta, com cache por sessão: reabrir o mesmo card
  // (ou trocar de variante) não repete round-trip.
  const communityByCard = {};
  function loadCommunityPrice(game, cardId) {
    const g = normalizeGame(game);
    const k = `${g}:${cardId}`;
    if (!communityByCard[k]) {
      communityByCard[k] = (!AUTH_ENABLED ? Promise.resolve([]) : fetch(`${SUPABASE_URL}/rest/v1/rpc/community_price_for`, {
        method: "POST", headers: authHeaders(), body: JSON.stringify({ p_game: g, p_card_id: cardId })
      }).then((r) => (r.ok ? r.json() : [])).catch(() => []));
    }
    return communityByCard[k];
  }

  // Desenha as DUAS séries mensais (cadastrados × vendas) da variante aberta.
  // O número exibido é a MEDIANA (decisão do Fernando): resiste a troll e a
  // dedo gordo, diferente da média. Só entram linhas RAW (company vazio) —
  // graded tem bloco próprio, e misturar slab com carta solta no mesmo gráfico
  // seria comparar coisas diferentes.
  // Some inteiro sem dado: o servidor já corta bucket com menos de 3 pontos.
  async function fillCommunityPrice(card, variant) {
    const section = document.querySelector("#cardPreviewModal [data-community-price]");
    if (!section || !card) return;
    const rows = await loadCommunityPrice(card.game || currentGame(), card.id);
    if (!section.isConnected) return;
    const v = variant || defaultVariant(card);
    const mine = (rows || []).filter((r) => r && !r.company && r.variant === v);
    if (!mine.length) { section.hidden = true; return; }

    const cur = getCurrency();
    const conv = (brl) => { const r = convertMoney(brl, "BRL", cur); return r == null ? brl : r; };
    const serie = (kind) => {
      const byMonth = new Map();
      mine.filter((r) => r.kind === kind).forEach((r) => {
        // Mesma variante pode ter várias condições no mês; a série do card é a
        // NM quando existe, senão a de mais contribuições (mais representativa).
        const prev = byMonth.get(r.month);
        const melhor = !prev || r.cond === DEFAULT_CONDITION || (prev.cond !== DEFAULT_CONDITION && r.n > prev.n);
        if (melhor) byMonth.set(r.month, r);
      });
      return [...byMonth.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0])))
        .map(([month, r]) => ({ month, v: conv(Number(r.median) || 0), n: Number(r.n) || 0 }));
    };
    const listed = serie("listed");
    const sold = serie("sold");
    if (!listed.length && !sold.length) { section.hidden = true; return; }

    const meses = [...new Set([].concat(listed, sold).map((p) => p.month))].sort();
    const todos = [].concat(listed, sold).map((p) => p.v).filter((x) => x > 0);
    let mn = Math.min.apply(null, todos), mx = Math.max.apply(null, todos);
    if (!(mx > 0)) { section.hidden = true; return; }
    if (mn === mx) { mn *= 0.95; mx = mx * 1.05 || 1; }
    const W = 560, H = 120, P = 6;
    const X = (m) => P + (meses.length < 2 ? (W - 2 * P) / 2 : (meses.indexOf(m) / (meses.length - 1)) * (W - 2 * P));
    const Y = (val) => H - P - ((val - mn) / (mx - mn)) * (H - 2 * P);
    // Um ponto só não vira linha: marca com círculo pra não sumir do gráfico.
    const path = (pts, color) => {
      if (!pts.length) return "";
      if (pts.length === 1) return `<circle cx="${X(pts[0].month).toFixed(1)}" cy="${Y(pts[0].v).toFixed(1)}" r="4" fill="${color}"/>`;
      return `<polyline points="${pts.map((p) => `${X(p.month).toFixed(1)},${Y(p.v).toFixed(1)}`).join(" ")}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`;
    };
    const C_LISTED = "#7aa2ff", C_SOLD = "#34d399";
    const fmtMonth = (s) => { const m = /^(\d{4})-(\d{2})/.exec(s); return m ? `${m[2]}/${m[1].slice(2)}` : s; };
    const ultimo = (pts) => (pts.length ? pts[pts.length - 1] : null);
    const legenda = (rot, color, pts) => {
      const u = ultimo(pts);
      if (!u) return "";
      return `<span class="cp-leg"><span class="cp-dot" style="background:${color}"></span>${escapeHtml(rot)}`
        + `<strong>${escapeHtml(fmtMoney(cur, u.v))}</strong>`
        + `<span class="cp-n">${escapeHtml(t("community.fromN", { n: u.n }))}</span></span>`;
    };

    section.innerHTML = `<div class="market-quote-head">${tituloSecao(escapeHtml(t("community.title")))}
        <span class="cp-hint" title="${escapeAttribute(t("community.hint"))}">?</span></div>
      <div class="price-history-chart">
        <div class="price-history-plot">
          <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${escapeAttribute(t("community.title"))}">
            ${path(listed, C_LISTED)}${path(sold, C_SOLD)}
          </svg>
        </div>
        <div class="price-history-meta"><span>${escapeHtml(fmtMonth(meses[0]))}</span><span>${escapeHtml(fmtMonth(meses[meses.length - 1]))}</span></div>
      </div>
      <div class="cp-legend">${legenda(t("community.listed"), C_LISTED, listed)}${legenda(t("community.sold"), C_SOLD, sold)}</div>`;
    section.hidden = false;
  }

  // ── Valores GRADED no card (F4a de docs/COMMUNITY-PRICES.md) ───────────────
  // Tabela nota→valor a partir do TCG_PRICING.g, que o sync da PPT já traz
  // (3.132 cartas no Pokémon hoje). O nó é { "9": {s,m,n,t}, "10": {...} }:
  // s = último preço de venda em USD, n = quantas vendas, t = tendência.
  //
  // SÓ PSA, e isso é uma limitação da FONTE, não uma escolha de UI: a PPT só
  // publica PSA. Por isso o título diz "PSA" em vez de "Graded" — prometer
  // BGS/CGC e mostrar só PSA seria pior que dizer o que é. BGS/CGC/SGC/TAG
  // passam a existir por outro caminho: o Preço da Comunidade (F2 manda
  // company+grade quando alguém anota o valor do próprio slab).
  function fillGradedPrice(card) {
    const section = document.querySelector("#cardPreviewModal [data-graded-price]");
    if (!section || !card) return;
    const tbl = window.TCG_PRICING;
    const own = tbl && tbl[card.id];
    const base = tbl && tbl[basePricingId(card.id)];
    const g = (own && own.g) || (base && base.g);
    if (!g) { section.hidden = true; return; }
    const cur = getCurrency();
    // Nota DESC: PSA 10 primeiro, que é o que a pessoa procura.
    const notas = Object.keys(g)
      .filter((k) => g[k] && Number(g[k].s) > 0)
      .sort((a, b) => parseFloat(b) - parseFloat(a));
    if (!notas.length) { section.hidden = true; return; }
    const linhas = notas.map((nota) => {
      const node = g[nota];
      const v = convertMoney(Number(node.s), "USD", cur);
      if (v == null) return "";
      const n = Number(node.n) || 0;
      // Recente (7 dias) e mediana (90 dias) na linha de baixo: moravam num
      // segundo bloco "GRADED · PSA" dentro da cotação, com as MESMAS notas
      // repetidas (até 2026-10-13). eBay no texto: são vendas reais de um
      // marketplace, outra natureza que o preço de referência do TCGplayer.
      const extra = [["graded.recent", node.r], ["graded.median", node.m]]
        .map(([k, usd]) => { const x = usd > 0 && convertMoney(Number(usd), "USD", cur); return x ? `${t(k)} ${fmtMoney(cur, x)}` : ""; })
        .filter(Boolean).join(" · ");
      const seta = node.t === 1 ? ' <span class="graded-trend up" aria-hidden="true">▲</span>' : node.t === -1 ? ' <span class="graded-trend down" aria-hidden="true">▼</span>' : "";
      return `<div class="gp-row">
        <span class="gp-grade">PSA ${escapeHtml(nota)}${seta}</span>
        <strong class="gp-val">${escapeHtml(fmtMoney(cur, v))}</strong>
        ${n ? `<span class="gp-n">eBay · ${escapeHtml(tn("graded.sales", n))}</span>` : ""}
        ${extra ? `<span class="gp-sub">${escapeHtml(extra)}</span>` : ""}
      </div>`;
    }).filter(Boolean).join("");
    if (!linhas) { section.hidden = true; return; }
    // F3 do PLANO-UX — a conta que ninguém fazia de cabeça: quanto a MELHOR
    // nota vale sobre a carta crua. Mesma tabela e mesma moeda de origem
    // (u = raw TCGplayer USD, g[nota].s = eBay sold USD), então a razão é
    // honesta; a nota lembra que graduar tem custo (o PriceCharting cobra por
    // essa recomendação). Só aparece quando os DOIS lados existem e o prêmio
    // é positivo — slab valendo menos que a crua não é convite a graduar.
    const rawUsd = Number((own && own.u) || (base && base.u)) || 0;
    const topUsd = Number(g[notas[0]] && g[notas[0]].s) || 0;
    let premio = "";
    if (rawUsd > 0 && topUsd > rawUsd) {
      const mult = (topUsd / rawUsd).toLocaleString(getLocale(), { maximumFractionDigits: 1 });
      const diff = convertMoney(topUsd - rawUsd, "USD", cur);
      if (diff != null) {
        premio = `<p class="gp-premium">${escapeHtml(t("graded.premium", { grade: notas[0], x: mult, diff: fmtMoney(cur, diff) }))} <span class="gp-premium-note">${escapeHtml(t("graded.premiumNote"))}</span></p>`;
      }
    }
    section.innerHTML = `<div class="market-quote-head">${tituloSecao(escapeHtml(t("graded.priceTitle")))}</div>
      <div class="gp-rows">${linhas}</div>
      ${premio}
      <p class="market-source">${escapeHtml(t("graded.priceSource"))}</p>`;
    section.hidden = false;
    fillGradedHistory(section, card); // uma linha por nota, quando o acumulador já tem 2+ pontos
  }

  // ── Histórico GRADED no card (F6 de docs/COMMUNITY-PRICES.md) ──────────────
  // graded-history.generated.json: { d: [datas], c: { id: { "10": [usd], "9": [usd] } } }
  // — o sync-price-history fotografa o `s` de cada nota PSA a cada build. É um
  // arquivo à parte do price-history (que já é o maior JSON do site): só desce
  // quando a carta aberta TEM nó graded, 1x por jogo, e o SW o guarda como os
  // outros dados. Uma linha por nota, PSA 10 primeiro; o bloco só existe com
  // 2+ pontos em alguma nota — o acumulador cresce 1 ponto/dia, então nasce
  // invisível e enche com o tempo (mesma regra do gráfico de mercado).
  const gradedHistoryByGame = {};
  function loadGradedHistory(game) {
    const g = normalizeGame(game);
    if (!gradedHistoryByGame[g]) {
      gradedHistoryByGame[g] = fetch(gameDataDir(g) + "graded-history.generated.json")
        .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    }
    return gradedHistoryByGame[g];
  }
  async function fillGradedHistory(section, card) {
    const f = await fragmentoDaCarta(card); // o graded vem no mesmo fragmento (gd, g)
    const h = f === undefined ? await loadGradedHistory(card.game || currentGame()) : f && { d: f.gd, c: f.g };
    if (!h || !h.c || !section.isConnected || section.querySelector(".gp-history")) return;
    const entry = h.c[card.id] || h.c[basePricingId(card.id)];
    if (!entry) return;
    const cur = getCurrency();
    const conv = (usd) => { const r = convertMoney(usd, "USD", cur); return r == null ? usd : r; };
    const datas = h.d || [];
    const series = Object.keys(entry)
      .sort((a, b) => parseFloat(b) - parseFloat(a))
      .map((nota) => {
        const pts = [];
        (entry[nota] || []).forEach((v, i) => { if (v != null && v > 0 && datas[i]) pts.push({ i, v: conv(v) }); });
        return { nota, pts };
      })
      .filter((sr) => sr.pts.length >= 2);
    if (!series.length) return;
    const todos = [].concat.apply([], series.map((sr) => sr.pts.map((p) => p.v)));
    let mn = Math.min.apply(null, todos), mx = Math.max.apply(null, todos);
    if (mn === mx) { mn *= 0.95; mx = mx * 1.05 || 1; }
    const iMin = Math.min.apply(null, series.map((sr) => sr.pts[0].i));
    const iMax = Math.max.apply(null, series.map((sr) => sr.pts[sr.pts.length - 1].i));
    const W = 560, H = 120, P = 6;
    // Mesma régua do gráfico de preço. Aqui o índice é posição em `datas` e a
    // janela vai de iMin a iMax (as séries por nota começam em dias diferentes),
    // então a régua é montada sobre essa fatia e o índice é deslocado.
    const fatia = datas.slice(iMin, iMax + 1);
    const eixo = eixoTemporal(fatia, W, P);
    const X = (i) => eixo.X(i - iMin);
    const Y = (v) => H - P - ((v - mn) / (mx - mn)) * (H - 2 * P);
    // PSA 10 na cor dourada do site (é o que a pessoa procura); as demais
    // seguem a paleta das outras séries do card.
    const CORES = ["#f5c451", "#7aa2ff", "#34d399", "#f0883e"];
    const fmtDay = (d) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(d); return m ? `${m[2]}/${m[1]}` : d; };
    const linhas = series.map((sr, k) =>
      `<polyline points="${sr.pts.map((p) => `${X(p.i).toFixed(1)},${Y(p.v).toFixed(1)}`).join(" ")}" fill="none" stroke="${CORES[k % CORES.length]}" stroke-width="2" stroke-linejoin="round"/>`).join("");
    const legenda = series.map((sr, k) => {
      const u = sr.pts[sr.pts.length - 1];
      return `<span class="cp-leg"><span class="cp-dot" style="background:${CORES[k % CORES.length]}"></span>PSA ${escapeHtml(sr.nota)}<strong>${escapeHtml(fmtMoney(cur, u.v))}</strong></span>`;
    }).join("");
    const n = Math.max.apply(null, series.map((sr) => sr.pts.length));
    const rotulo = t("graded.history", { n });
    const html = `<div class="gp-history"><span class="market-finish-label">${escapeHtml(rotulo)}</span>
      <div class="price-history-chart">
        <div class="price-history-plot">
          <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${escapeAttribute(rotulo)}">${linhas}</svg>
        </div>
        <div class="price-history-meta"><span>${escapeHtml(fmtDay(datas[iMin]))}</span><span>${escapeHtml(fmtDay(datas[iMax]))}</span></div>
      </div>
      <div class="cp-legend">${legenda}</div></div>`;
    // Antes da nota de fonte: ela vale pra tabela E pro gráfico.
    const fonte = section.querySelector(".market-source");
    if (fonte) fonte.insertAdjacentHTML("beforebegin", html); else section.insertAdjacentHTML("beforeend", html);
  }

  // Busca cotação + câmbio e preenche a seção no modal (some se não houver).
  async function fillMarketQuote(card) {
    const section = document.querySelector("#cardPreviewModal [data-market-quote]");
    if (!section) return;
    const pricingP = fetchCardPricing(card);
    // O pricing da TCGdex traz o id do produto no Cardmarket: o chip da linha
    // EU troca a busca pela página da carta assim que ele chega — sem esperar
    // o câmbio, que pode levar 2,5 s. isConnected: o popup não trocou de carta.
    pricingP.then((p) => {
      const id = p && p.cardmarket && p.cardmarket.idProduct;
      const a = id && section.isConnected && document.querySelector('#cardPreviewModal [data-mkt="cardmarket"]');
      if (a) a.href = cardmarketUrl(card, id);
    });
    const [pricing, fx] = await Promise.all([pricingP, fetchFxRatesBRL()]);
    if (!section.isConnected) return;
    const html = marketQuoteHtml(pricing, fx, card);
    if (html) {
      section.innerHTML = html;
      section.hidden = false;
      fillPriceDelta(section, card); // ▲▼ % da semana, quando o histórico existir
      fillPriceHistory(section, card, fx); // gráfico da série diária, se houver
      fillSellers(section, card); // quem tem esta carta à venda (bloco some se ninguém tem)
    } else {
      section.hidden = true;
    }
  }

  // "À venda na comunidade": quem, entre as pessoas com perfil público, tem
  // ESTA carta à venda. A RPC find_sellers existia e era usada em UMA tela (a
  // wishlist, cruzando a lista inteira) — no card, que é exatamente onde a
  // pessoa está decidindo comprar, o dado não aparecia.
  //
  // Uma chamada por carta aberta, com cache por sessão (reabrir a mesma carta
  // não repete). Bloco some se ninguém tem — a mesma regra do resto do card.
  const sellersCache = new Map();
  async function fillSellers(section, card) {
    if (!findSellers || !card || !card.id) return;
    let linhas = sellersCache.get(card.id);
    if (linhas === undefined) {
      linhas = await findSellers([card.id]).catch(() => []);
      sellersCache.set(card.id, linhas);
    }
    if (!section.isConnected || !linhas || !linhas.length) return;
    const meu = (getProfile && getProfile().handle) || "";
    // Um vendedor por linha, o menor preço de cada um, os 3 mais baratos.
    const porVendedor = new Map();
    linhas.forEach((r) => {
      if (!r || !r.handle || r.handle === meu) return;
      const atual = porVendedor.get(r.handle);
      if (!atual || Number(r.price) < Number(atual.price)) porVendedor.set(r.handle, r);
    });
    const top = [...porVendedor.values()].sort((a, b) => Number(a.price) - Number(b.price)).slice(0, 3);
    if (!top.length || section.querySelector(".market-sellers")) return;
    const itens = top.map((r) => {
      const preco = fmtMoney(r.cur || "BRL", Number(r.price) || 0);
      const cond = r.cond ? ` · ${escapeHtml(String(r.cond))}` : "";
      return `<a class="market-seller" href="/users/${escapeAttribute(r.handle)}/vendas">
        <span class="market-seller-who">@${escapeHtml(r.handle)}${cond}</span>
        <span class="market-seller-price">${escapeHtml(preco)}</span>
      </a>`;
    }).join("");
    section.insertAdjacentHTML("beforeend",
      `<div class="market-sellers"><h4>${escapeHtml(t("market.sellers"))}</h4>${itens}</div>`);
  }

  // Outras IMPRESSÕES da mesma carta (painel "Prints" do Scryfall): em que
  // sets do jogo uma carta com ESTE nome foi impressa. A fonte é o /api/search
  // (D1, indexado por palavra; &img=1 acrescenta imagem e data de lançamento —
  // hover e ordenação) com filtro de nome EXATO aqui: a busca é por prefixo de
  // palavra e devolveria também "One Ring to Rule Them All" etc. Sem D1 (dev
  // estático, API fora), a seção simplesmente não aparece — mesmo contrato de
  // degradação da busca global. Nada de fallback pro catálogo da página: ele
  // só tem os sets já baixados, e uma lista "de outros sets" pela metade
  // informa errado.
  async function fillPrints(card) {
    const box = document.querySelector("#cardPreviewModal [data-preview-prints]");
    if (!box || !card || !card.name) return;
    // O jogo da CARTA: nas telas sem jogo (Explorar, Coleção, Decks…) o da
    // sessão é "hub", e a busca recusava (400) — o painel nunca aparecia.
    const game = card.game || currentGame();
    // A busca da borda é interseção por PREFIXO de palavra. Palavra
    // hiper-comum ("the%" casa com 42 mil linhas do Magic) não diz nada sobre
    // a carta — e, até o teto por palavra subir pra 50 mil (27/09/2026),
    // chegava a esconder a própria carta ("The One Ring" voltava VAZIO).
    // Artigos/preposições saem da CONSULTA — a precisão quem garante é o
    // filtro de nome EXATO logo abaixo, e a borda devolve primeiro as cartas
    // em que o termo é a palavra inteira. Sobrando nada (nome só de artigos),
    // vai o nome inteiro mesmo.
    const STOP = new Set(["the", "of", "a", "an", "and", "to", "de", "da", "do", "la", "el"]);
    const termos = String(card.name).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && !STOP.has(w));
    const consulta = termos.length ? termos.slice(0, 5).join(" ") : card.name;
    let rows = [];
    try {
      const r = await fetch(`/api/search?game=${encodeURIComponent(game)}&q=${encodeURIComponent(consulta)}&limit=100&img=1`);
      if (!r.ok) return;
      rows = ((await r.json()).c || []).filter((x) => x.n === card.name);
    } catch (e) { return; }
    if (!box.isConnected) return; // o usuário já abriu outra carta
    // Uma linha por IMPRESSÃO: a versão localizada (-pt/-ja…) compartilha o id
    // base com a EN — mostrar as duas duplicaria cada set do Pokémon. Fica a
    // base (referência) quando existe; a localizada só se for a única.
    const porBase = new Map();
    rows.forEach((x) => {
      const b = basePricingId(x.i);
      if (!porBase.has(b) || x.i === b) porBase.set(b, x);
    });
    rows = [...porBase.values()];
    if (rows.length < 2) return; // só a própria carta: seção viraria ruído
    // Mais recente primeiro (como o "all prints" do Scryfall); sem data (cache
    // de resposta antiga, sem &img=1), cai pra set e número.
    // Com imagem antes (2026-10-13): na fileira, a impressão sem scan vira o
    // verso genérico, e cinco versos seguidos na frente escondiam as cartas.
    rows.sort((a, b) => (!a.m - !b.m) || String(b.d || "").localeCompare(String(a.d || ""))
      || String(a.s || "").localeCompare(String(b.s || ""))
      || compareCardNumbers(a.u, b.u));
    // ?setId= no link quando dá pra derivar do manifest: desambigua sets
    // homônimos (edições EN/PT) — sem manifest o nome + ?card= já resolve.
    const setIds = (window.TCG_MANIFEST && Array.isArray(window.TCG_MANIFEST.sets))
      ? window.TCG_MANIFEST.sets.map((s) => s.id) : null;
    const list = box.querySelector("[data-preview-prints-list]");
    if (!list) return;
    // Espelho da pokemontcg.io pra miniatura do hover, como a imagem grande do
    // popup tem (cardImageSources): a TCGdex não tem scan de toda carta (as
    // illustration rares do 151, por exemplo), e só com a URL crua do banco a
    // miniatura saía quebrada. A linha da busca não é uma carta do catálogo —
    // language/setId saem do id (base sem -pt = EN).
    const printFallback = (x) => {
      if ((x.g || game) !== "pokemon") return "";
      const id = String(x.i || "");
      const base = basePricingId(id);
      const language = id === base ? "en" : (/-pt$/.test(id) ? "pt" : "");
      return pokemontcgImageUrl({ language, setId: setIdForCard(base, setIds || []), number: x.u }, false);
    };
    list.innerHTML = rows.map((x) => {
      const yr = /^\d{4}/.test(String(x.d || "")) ? String(x.d).slice(0, 4) : "";
      const meta = `#${x.u || "?"}${yr ? ` · ${yr}` : ""}`;
      const dentro = `<span class="print-set">${escapeHtml(x.s || "")}</span><span class="print-meta">${escapeHtml(meta)}</span>`;
      // A IMAGEM de cada impressão, numa fileira (2026-10-13): antes era uma
      // lista de texto com a imagem só no hover do desktop — no toque, nada.
      const capa = x.m ? localizedImg(x.m, { alt: "", loading: "lazy", thumb: true, fallback: printFallback(x) }) : cardBackPlaceholder();
      const inner = `<span class="print-art">${capa}</span>${dentro}`;
      // A impressão ABERTA entra na lista (situa a carta entre as irmãs), mas
      // como texto marcado, não link — navegar pra si mesma é um não-clique.
      // Comparação por id BASE: com a carta -pt aberta, a linha (deduplicada
      // pra base EN) é a MESMA impressão e tem que aparecer marcada, não como
      // link pra edição inglesa do próprio set.
      if (basePricingId(x.i) === basePricingId(card.id)) return `<span class="preview-print is-current">${inner}</span>`;
      const extra = { card: x.i };
      const sid = setIds ? setIdForCard(x.i, setIds) : "";
      if (sid) extra.setId = sid;
      const href = detailUrl("set", x.s || "", "", x.g || game, extra);
      return `<a class="preview-print" href="${escapeAttribute(href)}">${inner}</a>`;
    }).join("");
    box.hidden = false;
  }

  // Símbolo da moeda atual (R$/$/€…). Valor != 0 de propósito: fmtMoney(cur, 0)
  // devolve "—" e o símbolo sairia "—" (bug que existia no campo "Vender por").
  function saleCurrencySymbol() {
    return fmtMoney(getCurrency(), 1).replace(/[\d.,\s ]/g, "") || getCurrency();
  }
  // Preço MANUAL é sempre em BRL (a grade de condições se chama "Preço BR"), e
  // não na moeda do header: quem vê em dólar continua digitando reais aqui.
  function brCurrencySymbol() {
    return fmtMoney("BRL", 1).replace(/[\d.,\s ]/g, "") || "R$";
  }

  // Barras de distribuição dos dashboards (label + barra proporcional + n).
  // `label` pode trazer HTML — quem chama escapa o que for dinâmico. Antes vivia
  // copiado em coleção/vendas/graded; uma fonte só.
  function distBarsHtml(rows) {
    const shown = rows.filter((r) => r.n > 0);
    if (!shown.length) return `<p class="dash-empty">${escapeHtml(t("dash.empty"))}</p>`;
    const max = Math.max(1, ...shown.map((r) => r.n));
    return shown.map((r) => `<div class="dash-dist-row">
        <span class="dash-dist-label">${r.label}</span>
        <span class="dash-dist-track"><span class="dash-dist-fill" style="width:${Math.round((r.n / max) * 100)}%;background:${r.color}"></span></span>
        <span class="dash-dist-n">${r.n}</span>
      </div>`).join("");
  }

  // Memoiza uma função de valor por item (Map por identidade). Comparadores de
  // ordenação que chamam cardValue/gradedValue A CADA comparação fazem O(n log n)
  // lookups — com o cache, 1 lookup por item (perceptível no Explorar, ~8k cartas).
  function memoValue(valueOf) {
    const cache = new Map();
    return (p) => {
      let v = cache.get(p);
      if (v === undefined) { v = valueOf(p); cache.set(p, v); }
      return v;
    };
  }
  // `graded` é OPCIONAL: { add(cardId, variant, company, grade), onChange() }.
  // Quem passa é a página que JÁ tem um store de graded (a Coleção); as outras
  // não passam e o botão nem aparece. De propósito não criamos um store aqui:
  // ele guarda o blob inteiro em memória e grava tudo de uma vez, então uma
  // segunda instância sobrescreveria o que a instância da página tem.
  // listaDaTela (opcional): () => [{ id, v }] na ordem em que a página mostra
  // as cartas — é o que o ‹ › da tela da carta percorre no modo PÁGINA (a rota
  // da carta, em que a grade do set nem chega a aparecer). Sem ela, e na
  // camada por cima da grade, vale a ordem dos tiles no DOM. aoAbrir(carta,
  // pagina): a página acrescenta o que é dela (o "Mais de <set>" do detail.js).
  // abrePagina(id, variante): no desktop o clique leva à PÁGINA da carta; a
  // página que sabe mostrá-la sem recarregar (a tela do set) faz isso e
  // devolve true. Sem ela, ou devolvendo false, vai pelo endereço.
  function createCardPreview({ getCard, store, onOwnedChange, prices, wishlist, folders, sale, graded, onSiblingCards, cardPath, listaDaTela, aoAbrir, abrePagina }) {
    let activeCard = null;
    let activeVariant = null;
    let activeGraded = null; // { company, grade, pristine } quando aberto de uma carta GRADUADA
    let openerElement = null;
    let modoPagina = false; // a tela está no fluxo da página (rota da carta), não por cima dela
    let zoomAberto = false;
    let listaNav = [];      // a grade que abriu a carta, pro ‹ ›
    let navIdx = -1;
    const previewCosts = createCostsStore(); // custo "Paguei" (global, modo investidor)

    document.addEventListener("click", handleClick);
    window.addEventListener("popstate", () => {
      if (!activeCard || modoPagina) return; // não é nossa entrada (ou já fechamos)
      close({ viaVolta: true });
    });

    // Gestos no celular. Deslizar a CARTA pro lado passa pra anterior/próxima
    // da grade, como numa galeria de app. Arrastar o painel pra baixo com o
    // conteúdo no topo fecha (o gesto que já existia na folha antiga e que
    // quem usa app tenta primeiro) — só na camada: no modo página não há o que
    // fechar. Os dois exigem direção clara, pra não disparar em rolagem oblíqua.
    let toqueY = null;
    let toqueX = null;
    let toqueNaCarta = false;
    document.addEventListener("touchstart", (event) => {
      toqueY = null;
      // Alvo que não é elemento não tem closest() (ver initCompactHoverThumb).
      const quem = event.target && typeof event.target.closest === "function" ? event.target : null;
      const panel = quem && quem.closest("#cardPreviewModal .card-preview-panel");
      if (!panel || zoomAberto) return;
      toqueNaCarta = !!quem.closest(".cs-media");
      if (!toqueNaCarta && (modoPagina || panel.scrollTop > 0)) return;
      toqueY = event.touches[0].clientY;
      toqueX = event.touches[0].clientX;
    }, { passive: true });
    document.addEventListener("touchend", (event) => {
      if (toqueY == null) return;
      const dy = event.changedTouches[0].clientY - toqueY;
      const dx = event.changedTouches[0].clientX - toqueX;
      toqueY = null;
      if (toqueNaCarta && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) { navega(dx < 0 ? 1 : -1); return; }
      const panel = document.querySelector("#cardPreviewModal .card-preview-panel");
      if (!modoPagina && panel && panel.scrollTop <= 0 && dy > 80 && Math.abs(dy) > 2 * Math.abs(dx)) close();
    }, { passive: true });
    // Salva o preço BR digitado ao sair do campo (change = blur ou Enter).
    // Quem lê o texto é o parseMoney, na régua do idioma da interface (ele
    // mesmo tira espaço e símbolo: o campo vai cru).
    document.addEventListener("change", (event) => {
      const saleInput = event.target.closest("#cardPreviewModal [data-preview-sale]");
      if (saleInput && sale && activeCard) {
        sale.onChange(activeCard.id, activeVariant || defaultVariant(activeCard), parseMoney(saleInput.value));
        return;
      }
      // "Paguei": custo unitário da carta×variante (modo investidor). Vazio apaga.
      const costInput = event.target.closest("#cardPreviewModal [data-preview-cost]");
      if (costInput && activeCard) {
        const variant = activeVariant || defaultVariant(activeCard);
        previewCosts.set(activeCard.id, variant, parseMoney(costInput.value), getCurrency());
        // Reescreve com duas casas na hora, igual ao atalho "Preço NM": o valor
        // gravado JÁ era 0,00 (o render usa toFixed(2)), mas só aparecia assim
        // no próximo paint do painel — digitar "12" e ver "12" dava a impressão
        // de que o campo aceita formato diferente do outro.
        const salvo = previewCosts.get(activeCard.id, variant);
        costInput.value = moneyInput(salvo && salvo.v, 1);
        return;
      }
      const folderSelect = event.target.closest("#cardPreviewModal [data-preview-folder]");
      if (folderSelect && folders && activeCard) {
        folders.onChange(activeCard.id, folderSelect.value || null);
        return;
      }
      const input = event.target.closest("#cardPreviewModal input[data-price-card-id]");
      if (!input || !prices) return;
      prices.setPrice(input.dataset.priceCardId, input.dataset.priceVariant, input.dataset.priceCondition, parseMoney(input.value), "manual");
      const saved = prices.getPrice(input.dataset.priceCardId, input.dataset.priceVariant, input.dataset.priceCondition);
      // data-price-fmt="2": campo largo (o atalho "Preço NM") mostra duas casas
      // pra casar com o "Paguei" ao lado. Célula da grade fica compacta.
      input.value = moneyInput(saved, input.dataset.priceFmt);
    });
    document.addEventListener("keydown", (event) => {
      // ← → percorrem a grade de onde a carta veio (fora de campo de texto).
      if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && activeCard && !zoomAberto
        && !event.altKey && !event.metaKey && !event.ctrlKey
        && !/^(INPUT|SELECT|TEXTAREA)$/.test((event.target && event.target.tagName) || "")) {
        if (navega(event.key === "ArrowRight" ? 1 : -1)) event.preventDefault();
        return;
      }
      if (event.key === "Escape" && zoomAberto) { fechaZoom(); return; }
      if (event.key === "Escape") {
        // Menu de idioma aberto: o Esc fecha só ele (e devolve o foco ao botão),
        // não o popup inteiro.
        if (activeCard && langPanelOpen) {
          langPanelOpen = false;
          refreshLang();
          const btn = document.querySelector("#cardPreviewModal [data-preview-lang-toggle]");
          if (btn) btn.focus();
          return;
        }
        // Sem popup aberto, o Esc não é dele: fechar destravava a rolagem por
        // baixo de outro modal (vender, graded, importar deck) e tirava o
        // ?card= da URL antes de o catálogo abrir a carta.
        if (!activeCard && !document.getElementById("cardPreviewModal")) return;
        if (!modoPagina) close(); // a página não fecha
      }
    });

    // Caixa "+ Graded" no preview: registra um slab sem sair do card (antes só
    // pelo picker da aba Graded / página /graded). Mesmo desenho do "+ Tag":
    // chip que expande a escolha de graduadora × nota.
    // Notas: as do PSA/BGS/CGC, que é o que o mercado usa. Pristine e certificado
    // ficam pra edição na lista (o card é o caminho RÁPIDO: marca e segue).
    const GRADE_OPTS = ["10", "9.5", "9", "8.5", "8", "7", "6", "5"];
    function previewGradedCtlHtml(expanded) {
      if (!graded || !activeCard) return "";
      const gr = (window.TCGGradedUI && window.TCGGradedUI.GRADERS) || [{ code: "psa", label: "PSA" }];
      const jaTem = graded.countOf ? graded.countOf(activeCard.id, activeVariant || defaultVariant(activeCard)) : 0;
      const panel = expanded
        ? `<div class="preview-graded-panel">${gr.map((g) => `<div class="pg-line"><span class="pg-co">${escapeHtml(g.label)}</span>`
            + GRADE_OPTS.map((n) => `<button type="button" class="pg-grade" data-preview-graded-add="${escapeAttribute(g.code)}" data-grade="${escapeAttribute(n)}">${escapeHtml(n)}</button>`).join("")
            + `</div>`).join("")}</div>`
        : "";
      return `${jaTem ? `<span class="pg-have">${escapeHtml(t("graded.haveN", { n: jaTem }))}</span>` : ""}`
        + `<button type="button" class="preview-tags-add" data-preview-graded-open aria-expanded="${expanded ? "true" : "false"}">+ ${escapeHtml(t("graded.addShort"))}</button>${panel}`;
    }
    function refreshPreviewGraded(expanded) {
      const ctl = document.querySelector("#cardPreviewModal [data-preview-graded]");
      if (ctl) ctl.innerHTML = previewGradedCtlHtml(expanded);
    }

    // ── Idioma da carta: Inglês × Português ───────────────────────────────
    // (24/09/2026, pedido do Fernando, no desenho do Jornada Games) A mesma
    // carta do lançamento internacional existe em inglês (id base — é onde cai
    // quem adiciona sem escolher) e em português (id + "-pt"): são dois ids, e
    // cada cópia mora em um
    // deles. A bandeira do popup vira botão e abre este painel: ver a carta no
    // outro idioma (imagem PT quando o catálogo tem, senão a inglesa) e MOVER
    // cópias, uma por clique, pra quem tem 3 EN + 2 PT da mesma carta não
    // precisar de um "tudo pra PT". Só Pokémon: é o único jogo com edições por
    // idioma no catálogo, e o id PT = id EN + "-pt" vale pra ele inteiro
    // (conferido nas 14.339 cartas PT; o build completa as que a TCGdex ainda
    // não publicou — scripts/lib/provisional-ids.mjs). JA/ZH têm sets e ids
    // próprios: ficam fora.
    const INTL_LANGS = ["en", "pt"];
    const siblingCards = new Map();   // id -> carta buscada fora da página
    const siblingState = new Map();   // id -> "loading" | "ok" | "missing"
    let langPanelOpen = false;
    let keepLangPanel = false;        // a próxima open() veio do próprio painel
    function lookupCard(id) {
      return getCard(id) || siblingCards.get(id) || null;
    }
    function intlIdsOf(card) {
      if (!card || (card.game || currentGameSlug()) !== "pokemon") return null;
      if (!INTL_LANGS.includes(normalizeCardLanguage(card.language))) return null;
      const base = basePricingId(card.id);
      return { en: base, pt: `${base}-pt` };
    }
    // A carta irmã existe? A da página responde na hora; senão busca o set
    // (loadGameCatalog: por id, sem estragar os globais da página) — é o que
    // impede mover cópia pra um id que não existe (promo EN que nunca saiu aqui).
    function ensureSibling(id) {
      if (lookupCard(id)) { siblingState.set(id, "ok"); return Promise.resolve(true); }
      const st = siblingState.get(id);
      if (st === "ok" || st === "missing") return Promise.resolve(st === "ok");
      if (st === "loading") return siblingState.get(`${id}#p`);
      siblingState.set(id, "loading");
      const dataDir = (DATA_GAMES.find((g) => g.game === "pokemon") || {}).dataDir || "data/";
      const p = loadGameCatalog("pokemon", dataDir, [id])
        .then((r) => {
          const base = basePricingId(id);
          const irmas = (r.cards || []).filter((c) => basePricingId(c.id) === base);
          irmas.forEach((c) => { c.game = c.game || "pokemon"; if (!getCard(c.id)) siblingCards.set(c.id, c); });
          if (irmas.length && onSiblingCards) { try { onSiblingCards(irmas); } catch (e) { /* página sem gancho */ } }
          const ok = irmas.some((c) => c.id === id);
          siblingState.set(id, ok ? "ok" : "missing");
          return ok;
        })
        .catch(() => { siblingState.delete(id); return false; });
      siblingState.set(`${id}#p`, p);
      return p;
    }
    // Variante que a cópia movida leva: a aberta, senão a primeira que tem cópia.
    function moveVariantOf(card) {
      if (activeVariant) return activeVariant;
      const vs = card.variants && card.variants.length ? card.variants : [defaultVariant(card)];
      const def = defaultVariant(card);
      const ordem = [def].concat(vs.filter((v) => v !== def));
      return ordem.find((v) => store.variantTotal(card.id, v) > 0) || def;
    }
    function langButtonHtml() {
      const flag = cardFlag(activeCard.language);
      // Só a língua: o número da carta tem lugar próprio na linha (tela nova).
      const sigla = escapeHtml(cardLangSigla(activeCard.language));
      if (!intlIdsOf(activeCard)) return `${flag}<span>${sigla}</span>`;
      return `<button type="button" class="preview-lang-btn" data-preview-lang-toggle aria-expanded="${langPanelOpen ? "true" : "false"}" title="${escapeAttribute(t("langSwitch.open"))}">${flag}<span>${sigla}</span>${PREVIEW_CARET}</button>`;
    }
    function langPanelHtml() {
      const ids = intlIdsOf(activeCard);
      if (!ids || !langPanelOpen) return "";
      const atual = normalizeCardLanguage(activeCard.language);
      const outro = atual === "en" ? "pt" : "en";
      const alvoId = ids[outro];
      const estado = lookupCard(alvoId) ? "ok" : (siblingState.get(alvoId) || "loading");
      const nome = (l) => t(l === "en" ? "langSwitch.en" : "langSwitch.pt");
      const opts = INTL_LANGS.map((l) => {
        const n = store.totalForCard(ids[l]);
        const ativo = l === atual;
        const indisponivel = !ativo && estado === "missing";
        return `<button type="button" class="preview-lang-opt${ativo ? " is-active" : ""}" data-preview-lang-view="${l}" aria-pressed="${ativo}"${indisponivel ? " disabled" : ""}>`
          + `${cardFlag(l)}<span class="preview-lang-name">${escapeHtml(nome(l))}</span><span class="preview-lang-count">${n}</span></button>`;
      }).join("");
      const variante = moveVariantOf(activeCard);
      const tem = store.variantTotal(activeCard.id, variante);
      const podeMover = tem > 0 && estado === "ok";
      const dica = estado === "missing" ? t("langSwitch.missing")
        : estado === "loading" ? t("langSwitch.loading")
        : tem > 0 ? "" : t("langSwitch.noCopies");
      const seta = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>';
      return `<div class="preview-lang" data-preview-lang>
        <p class="preview-lang-title">${escapeHtml(t("langSwitch.title"))}</p>
        <div class="preview-lang-opts" role="group" aria-label="${escapeAttribute(t("langSwitch.title"))}">${opts}</div>
        <button type="button" class="secondary preview-lang-move" data-preview-lang-move="${outro}"${podeMover ? "" : " disabled"}>${seta}<span>${escapeHtml(t("langSwitch.moveOne", { lang: nome(outro), variant: variantDisplayLabel(activeCard, variante) }))}</span></button>
        ${dica ? `<p class="preview-lang-hint">${escapeHtml(dica)}</p>` : ""}
      </div>`;
    }
    function refreshLang() {
      const modal = document.getElementById("cardPreviewModal");
      if (!modal || !activeCard) return;
      const btn = modal.querySelector("[data-preview-lang-toggle]");
      if (btn) btn.setAttribute("aria-expanded", langPanelOpen ? "true" : "false");
      const slot = modal.querySelector("[data-preview-lang-slot]");
      if (slot) slot.innerHTML = langPanelHtml();
    }
    // Abre o painel e já confere se a irmã existe (redesenha quando souber).
    function openLangPanel() {
      const ids = intlIdsOf(activeCard);
      if (!ids) return;
      const atual = normalizeCardLanguage(activeCard.language);
      const alvoId = ids[atual === "en" ? "pt" : "en"];
      const cartaAntes = activeCard;
      ensureSibling(alvoId).then(() => { if (activeCard === cartaAntes) refreshLang(); });
    }

    // ── Deep-link do popup ─────────────────────────────────────────────────
    // A URL ganha ?card=<id> com o popup aberto (replaceState: nada de entrada
    // extra no histórico) e perde ao fechar. É o que torna a carta LINKÁVEL:
    // o botão de compartilhar do modal já mandava location.href — só que a URL
    // não dizia qual carta estava aberta, então o link chegava sem ela.
    // openFromUrl() faz o caminho de volta: cada página chama depois que o
    // catálogo dela carrega, e o popup reabre sozinho. É também onde as páginas
    // /card/<slug>.html do Google aterrissam (detail.html?...&card=<id>).
    //
    // NO TOQUE a abertura vira uma ENTRADA de histórico (pushState) em vez de
    // uma troca de URL. O motivo: com o popup aberto, o botão voltar do Android
    // — o gesto mais treinado que existe nesse aparelho — saía da página
    // inteira; no app instalado, saía do app. Agora ele fecha o popup, como em
    // qualquer app. No ponteiro fino nada muda (replaceState de sempre): lá o
    // voltar do navegador tem outro contrato, e Escape/× já resolvem.
    const gestoDeVolta = () => {
      try { return window.matchMedia && window.matchMedia("(pointer: coarse)").matches; } catch (e) { return false; }
    };
    let entradaNoHistorico = false; // empilhamos uma entrada por sessão de popup?

    // cardPath (a tela do set, desde 2026-10-01): a carta tem endereço próprio,
    // /games/<jogo>/<set>/<carta>, e fechar volta pro do set. A página diz o
    // caminho; sem ele (outra tela, ou carta sem endereço) vale o ?card=.
    function stampCardUrl(cardId, empilha) {
      try {
        const url = new URL(location.href);
        const caminho = cardPath && cardPath(cardId);
        if (caminho) url.pathname = caminho;
        if (cardId && !caminho) url.searchParams.set("card", cardId); else url.searchParams.delete("card");
        if (empilha) history.pushState({ sleevuPreview: 1 }, "", url);
        else history.replaceState(history.state, "", url);
      } catch (e) { /* history bloqueado: o popup funciona igual, só não linka */ }
    }
    function openFromUrl() {
      let cardId = null;
      try { cardId = new URLSearchParams(location.search).get("card"); } catch (e) { return false; }
      if (!cardId || !getCard(cardId)) return false;
      open(cardId, undefined, { semHistorico: true });
      return true;
    }

    // ── TELA DA CARTA (2026-10-13) ─────────────────────────────────────────
    // O popup virou a PÁGINA da carta, no molde do mercado (TCGplayer,
    // Scryfall, Cardmarket, Collectr): imagem grande de um lado, do outro o
    // nome, o VALOR em destaque, as versões, as ações e o gráfico, e depois os
    // mercados, as graduadas, as lojas, a ficha e as outras impressões. A
    // mesma tela tem dois jeitos de aparecer:
    // - CAMADA (clique numa grade, no CELULAR): por cima da lista, sem perder
    //   o lugar nela, em tela inteira, com voltar no topo e a barra de ação
    //   presa embaixo (o "empurrar tela" dos apps). No desktop o clique leva à
    //   página (irParaPaginaDaCarta, 2026-10-14); a folha larga com ‹ › só
    //   aparece se a carta não tiver endereço.
    // - PÁGINA (opts.pagina, a rota /games/<jogo>/<set>/<carta>): no fluxo da
    //   página, com trilha no lugar do fechar. É o que o Google e quem recebe
    //   o link veem — antes era a tela do set com o popup por cima (o AdSense
    //   leu "pouco conteúdo" ali, ver docs/SEO.md).
    // Antes: modal de 960 px com DUAS colunas rolando separadas (e a lista de
    // Impressões rolando dentro de uma delas), o preço de mercado escondido no
    // meio da cotação e a folha do celular abrindo só com a carta na tela.
    const CS_ICON = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const CS_PREV = CS_ICON('<path d="M15 18l-6-6 6-6"/>');
    const CS_NEXT = CS_ICON('<path d="M9 18l6-6-6-6"/>');
    const CS_ZOOM = CS_ICON('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/>');

    // A grade que abriu a carta, na ordem da tela: uma entrada por
    // carta×variante (o tile do Holo e o do Reverse são dois passos do ‹ ›).
    function montaListaNav() {
      listaNav = [];
      if (modoPagina && listaDaTela) {
        try { listaNav = listaDaTela() || []; } catch (e) { listaNav = []; }
        return;
      }
      const vistos = new Set();
      document.querySelectorAll(".image-open[data-preview-card-id], .tile-name[data-preview-card-id]").forEach((el) => {
        const k = `${el.dataset.previewCardId}|${el.dataset.previewVariant || ""}`;
        if (vistos.has(k) || el.closest("#cardPreviewModal")) return;
        vistos.add(k);
        listaNav.push({ id: el.dataset.previewCardId, v: el.dataset.previewVariant || "" });
      });
    }
    function navega(passo) {
      const alvo = navIdx >= 0 ? listaNav[navIdx + passo] : null;
      if (!alvo || !lookupCard(alvo.id)) return false;
      navIdx += passo;
      open(alvo.id, alvo.v || undefined, { semHistorico: true, pagina: modoPagina, nav: true });
      return true;
    }
    // Ampliar: a carta na tela inteira, sem nada em volta (tocar fecha).
    function abreZoom() {
      const modal = document.getElementById("cardPreviewModal");
      const img = modal && modal.querySelector(".preview-image-stack img:not(.preview-image-thumb)");
      if (!img) return;
      const caixa = document.createElement("div");
      caixa.className = "cs-lightbox";
      caixa.setAttribute("data-cs-zoom-close", "");
      caixa.innerHTML = `<img src="${escapeAttribute(img.currentSrc || img.src)}" alt="${escapeAttribute(img.alt || "")}">`
        + `<button type="button" class="preview-close" data-cs-zoom-close aria-label="${escapeAttribute(t("modal.close"))}">${CLOSE_ICON}</button>`;
      modal.appendChild(caixa);
      zoomAberto = true;
    }
    function fechaZoom() {
      const caixa = document.querySelector("#cardPreviewModal .cs-lightbox");
      if (caixa) caixa.remove();
      zoomAberto = false;
    }

    // VALOR em destaque, logo abaixo do nome: o número que a pessoa veio ver
    // (até aqui ele só existia lá embaixo, dentro da cotação por mercado). É o
    // MESMO cardValue do tile — o que a grade mostra é o que a tela mostra —,
    // com a fonte dita em uma linha.
    function precoHeroiHtml() {
      const v = activeVariant || defaultVariant(activeCard);
      const cv = cardValue(activeCard, v, prices);
      const multi = (activeCard.variants || []).length > 1;
      const rotulo = escapeHtml(t("cs.marketValue") + (multi ? ` · ${variantDisplayLabel(activeCard, v)}` : ""));
      if (!(cv.value > 0)) {
        return `<div class="cs-price is-empty"><span class="cs-price-label">${rotulo}</span><strong class="cs-price-val">${escapeHtml(t("cs.noPrice"))}</strong></div>`;
      }
      const ref = pricingRefFor(activeCard.id);
      // `vd`: referência por vendas reais (vintage), não é o TCGplayer. Diz
      // só o país que teve venda (2026-12-08: o Naruto Vol. 1 saiu só com o
      // Japão, e o rótulo fixo dizia "EUA e Japão").
      const fonte = cv.source === "manual" ? "cs.srcManual" : cv.source === "myp" ? "cs.srcMyp"
        : ref && ref.vd ? (!(ref.vu > 0) ? "cs.srcSalesJp" : !(ref.vj > 0) ? "cs.srcSalesUs" : "cs.srcSales")
        : (ref && usdForVariant(ref, v) > 0 ? ((activeCard.game || currentGame()) === "duelmasters" ? "cs.srcJp" : "cs.srcUs") : "cs.srcEu");
      return `<div class="cs-price"><span class="cs-price-label">${rotulo}</span>`
        + `<span class="cs-price-row"><strong class="cs-price-val">${escapeHtml(fmtMoney(cv.currency, cv.value))}</strong><span data-cs-delta></span></span>`
        + `<span class="cs-price-src">${escapeHtml(t(fonte))}</span></div>`;
    }
    // VERSÕES lado a lado (Normal / Holo / Reverse / 1ª edição…), cada uma com
    // o seu valor e quantas você tem. A escolhida é a que o −/+ e o desejo
    // marcam — antes era uma linha "Holo · tocar para gerenciar" por versão,
    // com o preço de cada uma só na cotação lá embaixo.
    function variantesHtml() {
      const vs = activeCard.variants || [];
      if (vs.length < 2) return "";
      return `<div class="cs-variants" role="group" aria-label="${escapeAttribute(t("cs.version"))}">` + vs.map((v) => {
        const cv = cardValue(activeCard, v, prices);
        const n = store.variantTotal(activeCard.id, v);
        const on = v === activeVariant;
        return `<button type="button" class="cs-variant${on ? " is-on" : ""}" data-cs-variant="${escapeAttribute(v)}" aria-pressed="${on}">`
          + `<span class="cs-variant-name variant-${escapeAttribute(variantSlug(v))}">${escapeHtml(variantDisplayLabel(activeCard, v))}</span>`
          + `<span class="cs-variant-price">${cv.value > 0 ? escapeHtml(fmtMoney(cv.currency, cv.value)) : "—"}</span>`
          + (n ? `<span class="cs-variant-n" title="${escapeAttribute(t("card.haveN", { n }))}">${n}</span>` : "")
          + `</button>`;
      }).join("") + `</div>`;
    }
    // "Na sua coleção": condição, quanto pagou, por quanto vende, pasta e
    // graded. Ficavam na frente de todo mundo (o campo "Preço NM" aparecia
    // antes do preço de mercado); agora moram numa gaveta, com o resumo
    // ("NM ×2") no título.
    function minhaColecaoResumo() {
      const v = activeVariant || defaultVariant(activeCard);
      const n = store.variantTotal(activeCard.id, v);
      return n > 0 ? conditionSummary(store, activeCard.id, v) : t("cs.mineEmpty");
    }

    // DESKTOP = PÁGINA (2026-10-14, pedido do Fernando: a folha por cima, com
    // a rolagem dela, ficou estranha no desktop). Acima do corte do celular o
    // clique numa carta vai pra página dela — o padrão de TCGplayer, Scryfall
    // e Collectr na web. A tela do set troca sem recarregar (abrePagina, no
    // detail.js) e o voltar devolve a grade no lugar; nas outras telas é o
    // link do compartilhar (/games/<jogo>/_id/<id>, a borda manda pro
    // endereço da carta). No celular segue a camada em tela cheia. Andar pelo
    // ‹ ›, trocar de versão ou de idioma e o próprio modo página não navegam.
    function irParaPaginaDaCarta(card, variant, opts) {
      try { if (window.matchMedia("(max-width: 720px)").matches) return false; } catch (e) { return false; }
      if (abrePagina && abrePagina(card.id, variant)) return true;
      const url = linkDaCarta(card);
      if (!url || url === location.href) return false;
      // Link que chegou com ?card= (openFromUrl): troca, pra o voltar não
      // cair de novo nele.
      if (opts && opts.semHistorico) location.replace(url); else location.assign(url);
      return true;
    }

    function open(cardId, variant, opts) {
      if (!(opts && (opts.pagina || opts.nav || opts.versao)) && lookupCard(cardId)
        && irParaPaginaDaCarta(lookupCard(cardId), variant, opts)) return;
      activeCard = lookupCard(cardId);
      if (!activeCard) return;
      const veioDoNav = !!(opts && opts.nav);
      const mesmaLista = veioDoNav || !!(opts && opts.versao);
      const paginaAntes = modoPagina;
      modoPagina = !!(opts && opts.pagina);
      // O painel de idioma só continua aberto quando a troca veio dele mesmo
      // (ver a carta no outro idioma); abrir outra carta pelo tile o fecha.
      if (!keepLangPanel) langPanelOpen = false;
      keepLangPanel = false;
      fechaZoom();
      // Empilha UMA vez por sessão de popup: trocar de carta com o popup aberto
      // (ou de variante) só reescreve o ?card=, senão um voltar por carta vista.
      // openFromUrl não empilha — a URL JÁ chegou com ?card= (link
      // compartilhado, página /card/<slug> do Google), e ali voltar tem que
      // sair da página, que é de onde a pessoa veio.
      const empilha = !modoPagina && gestoDeVolta() && !entradaNoHistorico && !(opts && opts.semHistorico);
      stampCardUrl(activeCard.id, empilha);
      if (empilha) entradaNoHistorico = true;
      logCardView(activeCard); // "mais vistas": 1 view por carta por sessão (anônimo)
      // Contexto graded (opcional): muda a busca das lojas (eBay/PriceCharting já
      // vão com a graduadora+nota) e mostra o selo da nota no topo do modal.
      activeGraded = (opts && opts.graded && opts.graded.company) ? { company: String(opts.graded.company), grade: String(opts.graded.grade || ""), pristine: !!opts.graded.pristine } : null;
      const variants = activeCard.variants && activeCard.variants.length ? activeCard.variants : [defaultVariant(activeCard)];
      activeVariant = variant && variants.includes(variant) ? variant : null;
      // Carta com mais de uma versão tem SEMPRE uma escolhida (a padrão, se o
      // tile não disse qual): é a que os botões marcam e cujo valor aparece.
      if (!activeVariant && variants.length > 1) activeVariant = defaultVariant(activeCard);
      // A grade do ‹ ›: montada quando a carta vem de fora (tile, link); ao
      // andar por ela (ou trocar de versão) a lista é a mesma e só o lugar muda.
      if (!mesmaLista) montaListaNav();
      const pedida = `${activeCard.id}|${variant || ""}`;
      navIdx = listaNav.findIndex((x) => `${x.id}|${x.v}` === pedida);
      if (navIdx < 0) navIdx = listaNav.findIndex((x) => x.id === activeCard.id);

      let modal = document.getElementById("cardPreviewModal");
      if (modal && paginaAntes !== modoPagina) { modal.remove(); modal = null; }
      if (!modal) {
        modal = document.createElement("div");
        modal.id = "cardPreviewModal";
        // is-entering: só na PRIMEIRA abertura. open() roda de novo ao trocar
        // de variante com o popup aberto e recria o painel — sem a marca, a
        // animação de entrada (celular, ver CSS) tocaria a cada troca.
        modal.className = modoPagina ? "card-preview-modal is-page" : "card-preview-modal is-entering";
        // No modo página a tela entra no lugar do conteúdo da página (o
        // <main>), antes de tudo; na camada, no fim do body, por cima.
        const host = modoPagina && document.querySelector("main");
        if (host) host.insertBefore(modal, host.firstChild); else document.body.appendChild(modal);
        if (!modoPagina) setTimeout(() => modal.classList.remove("is-entering"), 400);
      }

      const ownedCount = previewOwnedCount();
      const isOwned = ownedCount > 0;
      const wantVariant = activeVariant || defaultVariant(activeCard);
      const isWanted = wishlist ? wishlist.has(activeCard.id, wantVariant) : false;
      const jogo = activeCard.game || currentGame();
      // LINK DA PÁGINA DO SET: o nome do set aparece na trilha, na linha de cima
      // do nome e na ficha, e os três levam pra página do set. Mesmo detailUrl
      // das Impressões, com setId quando a carta traz (desambigua sets
      // homônimos EN/PT).
      const setHref = activeCard.set
        ? detailUrl("set", activeCard.set, "", jogo, { setId: activeCard.setId })
        : "";
      const setLink = (cls) => setHref
        ? `<a class="${cls}" href="${escapeAttribute(setHref)}">${escapeHtml(activeCard.set)}</a>`
        : escapeHtml(activeCard.set || "-");
      const urlJogo = (window.SLEEVU && window.SLEEVU.urlDoJogo && window.SLEEVU.urlDoJogo(jogo, "")) || "";
      const ano = String(activeCard.setReleaseDate || "").slice(0, 4);
      const codigo = cardCode(activeCard);
      const tratamentos = String(activeCard.treat || "").split(";").filter((tk) => tk && !TREAT_NOISE.has(tk)).map(treatLabel);
       // Raridade pelo nome do jogo (N do Naruto = Normal) — a régua do
       // capsula.js, onde ele existe. O brilho que o Carddass grava como
       // raridade ("Prism") aparece como Acabamento, no mesmo lugar.
       const cap = window.TCGCapsula, acab = cap ? cap.acabamentoDaRaridade(activeCard, defaultVariant(activeCard)) : "";
       const raridade = (cap ? cap.raridade(activeCard) : activeCard.rarity) || acab;
      // Os chips de cima são as etiquetas da ficha da grade (raridade, torneio
      // e, sem seletor de versões, o tipo): capsula.etiquetasDaPagina,
      // 2026-12-04. Sem a cápsula (tela sem grade), a raridade como antes.
      const etiquetas = cap
        ? cap.etiquetasDaPagina(activeCard, { tipo: (activeCard.variants || []).length < 2 ? defaultVariant(activeCard) : "" })
        : raridade ? `<span>${escapeHtml(raridade)}</span>` : "";
      const navOk = navIdx >= 0 && listaNav.length > 1;
      const navBtn = (passo) => `<button type="button" class="cs-nav" data-cs-nav="${passo}" aria-label="${escapeAttribute(t(passo < 0 ? "cs.prev" : "cs.next"))}"${listaNav[navIdx + passo] ? "" : " disabled"}>${passo < 0 ? CS_PREV : CS_NEXT}</button>`;
      const Titulo = modoPagina ? "h1" : "h2";
      const Sub = modoPagina ? "h2" : "h3"; // seções: um nível abaixo do nome

      modal.innerHTML = `
        ${modoPagina ? "" : '<div class="card-preview-backdrop" data-preview-close></div>'}
        <section class="card-preview-panel"${modoPagina ? "" : ` role="dialog" aria-modal="true" tabindex="-1"`} aria-label="${escapeAttribute(activeCard.name)}">
          <div class="cs-bar">
            ${modoPagina ? "" : `<button type="button" class="cs-back" data-preview-close aria-label="${escapeAttribute(t("cs.back"))}">${CS_PREV}</button>`}
            <nav class="cs-trail" aria-label="${escapeAttribute(t("cs.trail"))}">
              ${urlJogo ? `<a href="${escapeAttribute(urlJogo)}">${escapeHtml(gameLabel(jogo))}</a><span aria-hidden="true">/</span>` : ""}
              ${activeCard.set ? `${setLink("preview-set-link")}<span aria-hidden="true">/</span>` : ""}
              <span class="cs-trail-here">${escapeHtml(activeCard.name)}</span>
            </nav>
            <span class="cs-bar-acts">
              ${navOk ? `${navBtn(-1)}${navBtn(1)}` : ""}
              <!-- Compartilhar: só o ícone; o "Link copiado!" é um balão
                   embaixo do botão. -->
              <button type="button" class="preview-share" data-preview-share aria-label="${escapeAttribute(t("modal.share"))}" title="${escapeAttribute(t("modal.share"))}">${TILE_ICONS.share}<span class="sr-only">${escapeHtml(t("modal.share"))}</span></button>
              ${modoPagina ? "" : `<button class="preview-close" data-preview-close aria-label="${escapeAttribute(t("modal.close"))}">${CLOSE_ICON}</button>`}
            </span>
          </div>
          <div class="cs-media">
            ${(function () {
              const img = cardImageSources(activeCard, true);
              if (!img.url) return `<div class="cs-art">${cardBackPlaceholder()}</div>`;
              // A MINIATURA entra por baixo da imagem grande. Ela quase sempre
              // já está na tela (é o tile que a pessoa tocou) e no cache do
              // service worker, então aparece no mesmo quadro — antes o modal
              // abria cinza até o high-res chegar, que é ~10x maior. Quando o
              // grande carrega, o fade is-loaded que já existe o revela por
              // cima. A MESMA miniatura, borrada, vira o brilho atrás da carta.
              const grande = localizedImg(img.url, { alt: activeCard.name, fallback: img.fallback });
              const thumb = localizedImg(img.url, { alt: "", className: "preview-image-thumb", thumb: true });
              return `<div class="cs-glow" aria-hidden="true">${localizedImg(img.url, { alt: "", thumb: true })}</div>`
                + `<button type="button" class="cs-art" data-cs-zoom aria-label="${escapeAttribute(t("cs.zoom"))}">`
                + `<span class="preview-image-stack">${thumb}${grande}</span><span class="cs-zoom-ico">${CS_ZOOM}</span></button>`;
            })()}
          </div>
          <div class="preview-content">
            <div class="cs-head">
              <p class="cs-eyebrow">${activeCard.set ? setLink("preview-set-link") : ""}${codigo ? `<span>${escapeHtml(codigo)}</span>` : ""}${ano.length === 4 && +ano > 1900 ? `<span class="preview-year">${ano}</span>` : ""}${langButtonHtml()}${activeGraded ? `${gradedBadgeHtml(activeGraded)}${(function () {
                const gv = gradedValue(activeCard, activeGraded.company, activeGraded.grade);
                return gv.value > 0 ? `<span class="preview-graded-price">${escapeHtml(fmtMoney(getCurrency(), gv.value))}</span>` : "";
              })()}` : ""}</p>
              <${Titulo} class="cs-name">${escapeHtml(activeCard.name)}</${Titulo}>
              <div data-preview-lang-slot>${langPanelHtml()}</div>
              ${etiquetas || tratamentos.length || activeCard.artist ? `<p class="cs-chips">
                ${etiquetas}
                ${tratamentos.map((x) => `<span>${escapeHtml(x)}</span>`).join("")}
                ${activeCard.artist ? (jogo === "pokemon"
                  ? `<a href="${escapeAttribute(detailUrl("artist", activeCard.artist, "", jogo))}" rel="nofollow">${escapeHtml(t("cs.byArtist", { name: activeCard.artist }))}</a>`
                  : `<span>${escapeHtml(t("cs.byArtist", { name: activeCard.artist }))}</span>`) : ""}
              </p>` : ""}
            </div>
            <div data-cs-price-slot>${precoHeroiHtml()}</div>
            <div data-cs-variants-slot>${variantesHtml()}</div>
            <div class="preview-actions">
              <!-- AÇÃO PRINCIPAL: [−] [Não tenho / Tenho N] [+]. O botão do meio
                   segue sendo o liga/desliga de sempre (data-card-id); o − e o +
                   somam/tiram UMA cópia NM da versão escolhida. No celular a
                   fileira inteira fica PRESA no pé da tela (CSS), com Desejo e
                   Pastas como ícones ao lado. -->
              <div class="preview-own-row">
                <button type="button" class="preview-qty-btn" data-preview-qty="dec" aria-label="${escapeAttribute(t("modal.removeOne"))}"${ownedCount > 0 ? "" : " disabled"}>${TILE_ICONS.minus}</button>
                <button class="owned-toggle preview-owned" data-card-id="${escapeAttribute(activeCard.id)}"${activeVariant ? ` data-variant="${escapeAttribute(activeVariant)}"` : ""} aria-pressed="${isOwned}">
                  ${escapeHtml(ownedLabel(ownedCount))}
                </button>
                <button type="button" class="preview-qty-btn" data-preview-qty="inc" aria-label="${escapeAttribute(t("modal.addOne"))}">${TILE_ICONS.plus}</button>
              </div>
              <div class="preview-actions-row${wishlist ? "" : " no-want"}">
                ${wishlist ? `<button type="button" class="secondary preview-want${isWanted ? " active" : ""}" data-preview-want aria-pressed="${isWanted}">${isWanted ? TILE_ICONS.heartFilled : TILE_ICONS.heart}<span>${escapeHtml(isWanted ? t("modal.wanted") : t("modal.want"))}</span></button>` : ""}
                <button type="button" class="secondary preview-folders" data-list-card-id="${escapeAttribute(activeCard.id)}"${activeVariant ? ` data-list-variant="${escapeAttribute(activeVariant)}"` : ""} aria-haspopup="dialog">${TILE_ICONS.folder}<span>${escapeHtml(t("modal.folders"))}</span></button>
              </div>
            </div>
            <!-- Gráfico do histórico, logo abaixo do valor (fillPriceHistory
                 escreve aqui; nasce vazio e some se não houver série). -->
            <div class="cs-chart" data-cs-chart></div>
            <details class="cs-sec cs-mine">
              <summary><${Sub}>${escapeHtml(t("cs.mine"))}</${Sub}><span class="cs-mine-sum" data-cs-mine-sum>${escapeHtml(minhaColecaoResumo())}</span>${PREVIEW_CARET}</summary>
              ${((folders && folders.list().length) || (graded && isOwned)) ? `<div class="preview-org-row">
                ${(folders && folders.list().length) ? `<label class="preview-folder-row"><span>${escapeHtml(t("folders.assign"))}</span>
                  <select class="preview-folder" data-preview-folder>
                    <option value="">${escapeHtml(t("folders.none"))}</option>
                    ${folders.list().map((f) => `<option value="${escapeAttribute(f.id)}"${folders.currentOf(activeCard.id) === f.id ? " selected" : ""}>${escapeHtml(f.name || t("folders.untitled"))}</option>`).join("")}
                  </select></label>` : ""}
                ${graded && isOwned ? `<div class="preview-tags-row"><span>${escapeHtml(t("nav.graded"))}</span>
                  <div class="preview-graded-ctl" data-preview-graded>${previewGradedCtlHtml(false)}</div></div>` : ""}
              </div>` : ""}
              <!-- Os campos de dinheiro num container SÓ pra alinharem entre si
                   (subgrid): cada rótulo tem largura diferente. -->
              <div class="preview-money">
              ${sale ? `<label class="preview-sale-row"><span>${escapeHtml(t("sales.sell"))}</span><span class="preview-sale-cur">${escapeHtml(saleCurrencySymbol())}</span>
                <input type="text" inputmode="decimal" class="preview-sale-price" data-preview-sale value="${moneyInput(sale.priceOf(activeCard.id, activeVariant || defaultVariant(activeCard)))}" placeholder="${moneyInput(0, 1, 1)}"></label>` : ""}
              ${isOwned ? `<label class="preview-sale-row preview-cost-row" title="${escapeAttribute(t("cost.hint"))}"><span>${escapeHtml(t("cost.label"))}</span><span class="preview-sale-cur">${escapeHtml(saleCurrencySymbol())}</span>
                <input type="text" inputmode="decimal" class="preview-sale-price" data-preview-cost value="${((c) => moneyInput(c && moneyToCurrent(c.v, c.cur), 1))(previewCosts.get(activeCard.id, activeVariant || defaultVariant(activeCard)))}" placeholder="${moneyInput(0, 1, 1)}"></label>` : ""}
              ${prices ? (function () {
                // ATALHO do preço MANUAL na condição padrão (NM) da versão
                // escolhida, com os mesmos data-price-* da grade de condições
                // (o listener de preço já existente grava e reformata isto).
                const v = activeVariant || defaultVariant(activeCard);
                const atual = prices.getPrice(activeCard.id, v, DEFAULT_CONDITION);
                return `<label class="preview-sale-row preview-price-row" title="${escapeAttribute(t("price.nmHint"))}"><span>${escapeHtml(t("price.nmLabel"))}</span><span class="preview-sale-cur">${escapeHtml(brCurrencySymbol())}</span>
                  <input type="text" inputmode="decimal" class="preview-sale-price" placeholder="${moneyInput(0, 1, 1)}" value="${moneyInput(atual, 1)}" data-price-fmt="2"
                    data-price-card-id="${escapeAttribute(activeCard.id)}" data-price-variant="${escapeAttribute(v)}" data-price-condition="${DEFAULT_CONDITION}"
                    aria-label="${escapeAttribute(t("price.inputAria", { variant: v, condition: t(`condition.${DEFAULT_CONDITION}`) }))}"></label>`;
              })() : ""}
              </div>
              <div class="variant-quantities">${variantQuantityRows(activeCard, store, prices, activeVariant)}</div>
            </details>
            <section class="cs-sec market-quote" data-market-quote><p class="market-loading">${escapeHtml(t("market.loading"))}</p></section>
            <!-- Preço da Comunidade: container PRÓPRIO, não dentro do bloco de
                 mercado — aquele se esconde quando a carta não tem cotação, e
                 carta sem preço de mercado (vintage, por exemplo) é justamente
                 onde a comunidade mais importa. Nasce hidden. -->
            <section class="cs-sec community-price" data-community-price hidden></section>
            <!-- Graduadas (PSA): a tabela por nota, o prêmio e o histórico, num
                 lugar só (até aqui as notas apareciam duas vezes, na cotação e
                 aqui). Nasce hidden: carta sem nó graded não mostra nada. -->
            <section class="cs-sec graded-price" data-graded-price hidden></section>
            ${prices ? `<section class="cs-sec cs-shops"><${Sub}>${escapeHtml(t("cs.shops"))}</${Sub}>${brMarketplaceLinks(activeCard, gradedSearchTag(activeGraded), valorEmReais(activeCard, activeVariant || defaultVariant(activeCard), prices))}</section>` : ""}
            <!-- FICHA da carta: raridade, artista, set, id. Aberta nos dois
                 tamanhos (é curta, e é texto que a página precisa ter). -->
            <details class="cs-sec preview-details" data-preview-details open>
              <summary><${Sub}>${escapeHtml(t("modal.details"))}</${Sub}>${PREVIEW_CARET}</summary>
              <dl>
                <div><dt>${escapeHtml(t(acab ? "toolbar.finish" : "modal.rarity"))}</dt><dd>${escapeHtml(raridade || "-")}</dd></div>
                ${tratamentos.length ? `<div><dt>${escapeHtml(t("facet.treatment"))}</dt><dd>${escapeHtml(tratamentos.join(" · "))}</dd></div>` : ""}
                <div><dt>${escapeHtml(t("modal.artist"))}</dt><dd>${escapeHtml(activeCard.artist || t("card.unknownArtist"))}</dd></div>
                <div><dt>${escapeHtml(t("modal.set"))}</dt><dd>${setLink("preview-set-link")}</dd></div>
                ${activeCard.nameEn && activeCard.nameEn !== activeCard.name
                  ? `<div><dt>${escapeHtml(t("modal.nameEn"))}</dt><dd>${escapeHtml(activeCard.nameEn)}</dd></div>`
                  : ""}
                ${activeCard.nameJp && activeCard.nameJp !== activeCard.name
                  ? `<div><dt>${escapeHtml(t("modal.nameJp"))}</dt><dd lang="ja" class="modal-name-jp">${escapeHtml(activeCard.nameJp)}</dd></div>`
                  : ""}
                <div><dt>${escapeHtml(t("modal.cardId"))}</dt><dd>${escapeHtml(activeCard.id)}</dd></div>
              </dl>
              ${activeCard.prov === "en" && activeCard.language !== "en"
                // Carta PT completada pela edição inglesa no build (id provisório,
                // ver scripts/lib/provisional-ids.mjs): o nome e a arte em
                // inglês com a bandeira PT pareceriam erro sem esta linha.
                ? `<p class="preview-prov-note">${escapeHtml(t("modal.provEn"))}</p>`
                : ""}
            </details>
            <!-- IMPRESSÕES (estilo Scryfall), agora com a IMAGEM de cada uma
                 numa fileira: todos os sets do jogo em que uma carta com este
                 nome saiu. Nasce hidden: quem enche é o fillPrints, e SÓ quando
                 o /api/search responde 2+ impressões. -->
            <section class="cs-sec preview-prints" data-preview-prints hidden>
              <${Sub}>${escapeHtml(t("modal.prints"))}</${Sub}>
              <div class="preview-prints-list" data-preview-prints-list></div>
            </section>
          </div>
        </section>
      `;

      // Focus trap (só na camada): guarda quem abriu (só na primeira abertura,
      // não nos re-renders), foca o fechar e prende o Tab dentro do modal.
      if (!modoPagina) {
        if (!document.body.classList.contains("preview-open")) {
          openerElement = document.activeElement;
        }
        document.body.classList.add("preview-open");
        // O foco vai pro PAINEL (o diálogo), não pro X: focado por script, o X
        // abria com o anel vermelho de foco, com cara de erro. Andando pelo
        // ‹ ›, fica no botão que a pessoa está usando.
        const foco = veioDoNav && modal.querySelector(".cs-nav:not([disabled])") || modal.querySelector(".card-preview-panel");
        if (foco) foco.focus({ preventScroll: true });
        modal.onkeydown = (event) => {
          if (event.key !== "Tab") return;
          const focusables = Array.from(modal.querySelectorAll("button, a[href], input, select")).filter((el) => !el.disabled);
          if (!focusables.length) return;
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            last.focus();
            event.preventDefault();
          } else if (!event.shiftKey && document.activeElement === last) {
            first.focus();
            event.preventDefault();
          }
        };
        // Trocou de carta pelo ‹ ›: a folha volta pro topo, como página nova.
        const panel = modal.querySelector(".card-preview-panel");
        if (panel && veioDoNav) panel.scrollTop = 0;
      } else if (veioDoNav) {
        modal.scrollIntoView({ block: "start" });
      }

      // Cotação de mercado (TCGdex ao vivo + câmbio): carrega assíncrono.
      fillMarketQuote(activeCard);
      // Preço da Comunidade: independente do de mercado (container próprio), pra
      // carta sem cotação também mostrar o que a comunidade anotou.
      fillCommunityPrice(activeCard, activeVariant);
      fillGradedPrice(activeCard); // valores PSA, quando o catálogo tem
      fillPrints(activeCard); // outras impressões do mesmo nome (via /api/search)
      if (aoAbrir) aoAbrir(activeCard, modoPagina);
    }

    // Quantas cópias o botão principal representa: da VARIANTE aberta quando o
    // popup veio de um tile de variante, senão da carta inteira.
    function previewOwnedCount() {
      if (!activeCard) return 0;
      return activeVariant ? store.variantTotal(activeCard.id, activeVariant) : store.totalForCard(activeCard.id);
    }
    function ownedLabel(n) {
      return n > 0 ? t("card.haveN", { n }) : t("card.notOwned");
    }

    function close(opts) {
      // viaVolta = quem fechou foi o botão voltar (o navegador JÁ tirou a
      // entrada do histórico). Fechando pelo × / backdrop / Escape somos nós
      // que precisamos tirá-la — senão o voltar seguinte não faz nada visível,
      // que é a pior sensação possível ("o botão travou").
      const viaVolta = !!(opts && opts.viaVolta);
      const modal = document.getElementById("cardPreviewModal");
      if (modal) modal.remove();
      activeCard = null;
      modoPagina = zoomAberto = false;
      if (entradaNoHistorico) {
        entradaNoHistorico = false;
        // O history.back() dispara um popstate — mas activeCard já é null acima,
        // então o ouvinte sai na primeira linha e não fecha nada duas vezes.
        if (!viaVolta) { try { history.back(); } catch (e) { stampCardUrl(null); } }
      } else if (!viaVolta) {
        stampCardUrl(null); // a URL volta a ser a da página, sem o ?card=
      }
      document.body.classList.remove("preview-open");
      if (openerElement && document.contains(openerElement)) {
        openerElement.focus();
      }
      openerElement = null;
    }

    function handleClick(event) {
      // Menu suspenso de idioma (25/09/2026): clique fora dele o fecha — e o
      // clique segue pro que foi clicado, sem ser engolido.
      if (activeCard && langPanelOpen
        && !event.target.closest("#cardPreviewModal [data-preview-lang], #cardPreviewModal [data-preview-lang-toggle]")) {
        langPanelOpen = false;
        refreshLang();
      }
      // Tela da carta: ampliar a imagem, ‹ ›, e a troca de versão (re-render
      // com a mesma grade de navegação).
      if (event.target.closest("#cardPreviewModal [data-cs-zoom-close]")) { fechaZoom(); return; }
      if (event.target.closest("#cardPreviewModal [data-cs-zoom]")) { abreZoom(); return; }
      const nav = event.target.closest("#cardPreviewModal [data-cs-nav]");
      if (nav) { navega(Number(nav.dataset.csNav)); return; }
      const versao = activeCard && event.target.closest("#cardPreviewModal [data-cs-variant]");
      if (versao) {
        open(activeCard.id, versao.dataset.csVariant, { semHistorico: true, pagina: modoPagina, versao: true, graded: activeGraded });
        const on = document.querySelector("#cardPreviewModal .cs-variant.is-on");
        if (on) on.focus({ preventScroll: true });
        return;
      }
      if (event.target.closest("[data-preview-close]")) {
        close();
        return;
      }

      if (event.target.closest("[data-preview-share]")) {
        shareCard();
        return;
      }

      // Painel de idioma (Inglês × Português): abrir/fechar, ver a
      // carta no outro idioma e mover UMA cópia pra ele (menu suspenso: o
      // clique fora fecha, lá no topo do handleClick).
      if (activeCard && event.target.closest("#cardPreviewModal [data-preview-lang-toggle]")) {
        langPanelOpen = !langPanelOpen;
        refreshLang();
        if (langPanelOpen) openLangPanel();
        return;
      }
      const langView = activeCard && event.target.closest("#cardPreviewModal [data-preview-lang-view]");
      if (langView) {
        const ids = intlIdsOf(activeCard);
        const alvo = ids && ids[langView.dataset.previewLangView];
        if (!alvo || alvo === activeCard.id) return;
        const variante = activeVariant;
        ensureSibling(alvo).then((ok) => {
          if (!ok) { refreshLang(); return; }
          keepLangPanel = true;
          langPanelOpen = true;
          open(alvo, variante, { semHistorico: true, pagina: modoPagina, versao: true });
        });
        return;
      }
      const langMove = activeCard && event.target.closest("#cardPreviewModal [data-preview-lang-move]");
      if (langMove) {
        const ids = intlIdsOf(activeCard);
        const alvo = ids && ids[langMove.dataset.previewLangMove];
        if (!alvo || siblingState.get(alvo) !== "ok" && !lookupCard(alvo)) return;
        if (moveOneCopy(store, activeCard.id, alvo, moveVariantOf(activeCard))) {
          onOwnedChange({ reflow: true });
          refreshQuantities();
        }
        return;
      }

      // Caixa "+ Graded" do preview: expandir e registrar o slab.
      if (graded && activeCard && event.target.closest("#cardPreviewModal [data-preview-graded]")) {
        const open = event.target.closest("[data-preview-graded-open]");
        if (open) { refreshPreviewGraded(open.getAttribute("aria-expanded") !== "true"); return; }
        const add = event.target.closest("[data-preview-graded-add]");
        if (add) {
          graded.add(activeCard.id, activeVariant || defaultVariant(activeCard), add.dataset.previewGradedAdd, add.dataset.grade);
          if (graded.onChange) graded.onChange(activeCard.id);
          refreshPreviewGraded(false); // fecha e mostra o "tem N"
          return;
        }
      }

      if (event.target.closest("[data-preview-want]") && wishlist && activeCard) {
        const variant = activeVariant || defaultVariant(activeCard);
        wishlist.toggle(activeCard.id, variant);
        refreshWishlistButton();
        onOwnedChange();
        return;
      }

      // +/− da linha PRINCIPAL ([−] Tenho N [+]): uma cópia NM da variante
      // aberta (ou da padrão). Mesmas regras do +/− da linha de versão: somar
      // tira da wishlist ("comprei!"), tirar prefere a condição NM.
      const pq = event.target.closest("#cardPreviewModal [data-preview-qty]");
      if (pq && activeCard) {
        const variant = activeVariant || defaultVariant(activeCard);
        if (pq.dataset.previewQty === "inc") {
          store.add(activeCard.id, variant, DEFAULT_CONDITION, 1);
          if (wishlist) wishlist.remove(activeCard.id, variant);
        } else {
          removeOneCopy(store, activeCard.id, variant);
        }
        onOwnedChange();
        refreshQuantities();
        refreshWishlistButton();
        return;
      }

      // Stepper de condição: atualiza só a seção de quantidades (não recria a
      // imagem grande, evitando o flicker a cada clique).
      if (event.target.closest("#cardPreviewModal") && handleQuantityClick(event, store)) {
        onOwnedChange();
        refreshQuantities();
        return;
      }

      const modalToggle = event.target.closest("#cardPreviewModal [data-card-id]");
      if (modalToggle) {
        // Quando o preview foi aberto de um tile de variante específica, o
        // botão liga/desliga só aquela variante; senão a carta inteira.
        if (modalToggle.dataset.variant) {
          store.toggleVariant(modalToggle.dataset.cardId, modalToggle.dataset.variant);
        } else {
          store.toggle(getCard(modalToggle.dataset.cardId) || { id: modalToggle.dataset.cardId });
        }
        onOwnedChange();
        refreshQuantities();
      }
    }

    function refreshQuantities() {
      const modal = document.getElementById("cardPreviewModal");
      if (!modal || !activeCard) return;
      const wrap = modal.querySelector(".variant-quantities");
      if (wrap) {
        wrap.innerHTML = variantQuantityRows(activeCard, store, prices, activeVariant);
      }
      const ownedButton = modal.querySelector(".preview-owned");
      if (ownedButton) {
        const n = previewOwnedCount();
        ownedButton.setAttribute("aria-pressed", String(n > 0));
        ownedButton.textContent = ownedLabel(n);
        const dec = modal.querySelector('[data-preview-qty="dec"]');
        if (dec) dec.disabled = n <= 0;
      }
      // As contagens nas pílulas de versão e o resumo da gaveta acompanham.
      const pilulas = modal.querySelector("[data-cs-variants-slot]");
      if (pilulas) pilulas.innerHTML = variantesHtml();
      const resumo = modal.querySelector("[data-cs-mine-sum]");
      if (resumo) resumo.textContent = minhaColecaoResumo();
      // As contagens por idioma do painel acompanham qualquer +/− da carta.
      refreshLang();
    }

    function refreshWishlistButton() {
      const modal = document.getElementById("cardPreviewModal");
      if (!modal || !activeCard || !wishlist) return;
      const button = modal.querySelector(".preview-want");
      if (!button) return;
      const variant = activeVariant || defaultVariant(activeCard);
      const isWanted = wishlist.has(activeCard.id, variant);
      button.classList.toggle("active", isWanted);
      button.setAttribute("aria-pressed", String(isWanted));
      button.innerHTML = `${isWanted ? TILE_ICONS.heartFilled : TILE_ICONS.heart}<span>${escapeHtml(isWanted ? t("modal.wanted") : t("modal.want"))}</span>`;
    }

    // Compartilha a carta: usa o menu nativo (navigator.share) no celular e,
    // sem suporte, copia o link pra área de transferência com feedback rápido.
    function shareCard() {
      if (!activeCard) return;
      const label = cardLabel(activeCard);
      const text = `${label} · ${activeCard.set} ${activeCard.number}`;
      // NÃO é location.href: numa página pessoal aquilo compartilha a SUA
      // Coleção, não a carta. Vai a página PÚBLICA da carta (/games/…, desde
      // 2026-09-30): é ela que o Google indexa e que mostra imagem e preço na
      // prévia do WhatsApp. O app não sabe o nome da carta no endereço (ele sai
      // do set inteiro), então manda o id e a borda redireciona
      // (functions/games/, rota _id). Sem o endereço do set, o link do app.
      // ?setName= e não ?set=, que o robots.txt barra (sem prévia no X).
      // Público mesmo no app: o link sai pro sleevu.app (ver linkDaCarta).
      let url = linkDaCarta(activeCard, true);
      if (url[0] === "/") url = window.SLEEVU.origem + url;
      if (navigator.share) {
        navigator.share({ title: label, text, url }).catch(() => {});
        return;
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(`${text} — ${url}`).then(() => {
          // O botão é só o ícone (2026-09-21): o retorno "Link copiado!" é um
          // balão em cima dele (::after lê o data-copied) por 1,6s.
          const btn = document.querySelector("#cardPreviewModal .preview-share");
          if (!btn) return;
          btn.dataset.copied = t("modal.shareCopied");
          btn.classList.add("is-copied");
          setTimeout(() => { btn.classList.remove("is-copied"); delete btn.dataset.copied; }, 1600);
        }).catch(() => {});
      }
    }

    return { open, close, openFromUrl };
  }

  // Busca da carta nos marketplaces brasileiros (não têm API pública; o link
  // abre a busca pra conferir o preço e digitar no campo manual). Cada um tem
  // sua própria formatação de número (ver as helpers de query abaixo).
  const enc = (s) => encodeURIComponent(s);
  // ── Marketplaces por jogo ──────────────────────────────────────────────────
  // A rede "Liga" tem UM SITE POR TCG (mesma plataforma de busca, domínio
  // diferente): ligapokemon, ligamagic, ligayugioh… Mandar carta de Magic pra
  // LigaPokémon (o que acontecia com todo jogo fora da lista antiga) não acha
  // nada. Tabela declarativa pra não repetir esse bug ao entrar um jogo novo.
  //
  // Verificado em 24/07/2026 (todos responderam 200 e a busca casou o termo):
  //   liga     — domínio da rede Liga; busca `?view=cards/search&card=`.
  //              Dragon Ball é o único com SUBDOMÍNIO: ligadragonball serve um
  //              seletor (Fusion World × Masters) — o nosso é `fusion.`.
  //   myp      — mypcards.com/<caminho>. NÃO inclui Dragon Ball: /dragonball
  //              responde 200 mas com metadados de outro jogo (Gundam/Lorcana),
  //              então não é seção real. /fusionworld dá 404.
  //   ligabra  — a busca é presa ao contexto Pokémon do site ("Sol Ring" -> 0
  //              resultados), então fica SÓ no Pokémon.
  //   tcgLine  — productLineName do TCGplayer (confirmado pelo "in <Linha>" da
  //              página de resultado, não derivado do nome).
  //   usText   — prefixo da busca no eBay/PriceCharting.
  //   cm       — caminho do jogo no Cardmarket (cardmarket.com/en/<cm>/…),
  //              conferido em 28/09/2026; sem ele, a carta não tem a linha EU.
  //              O Fusion World mora dentro do DragonBallSuper de lá. Gundam
  //              fica de fora até a seção abrir (o Cardmarket anunciou pra fim
  //              de set/2026, sem endereço ainda) e Union Arena não é vendido.
  //   cmq      — o Cardmarket põe o CÓDIGO da carta no nome do produto: a
  //              busca vai por ele (ver cardmarketUrl).
  //   cmv      — o Cardmarket vende também a carta VINTAGE do jogo (o Pokémon
  //              antigo, o WoW TCG inteiro); sem ele a linha EU some da carta
  //              vintage (ver brMarketplaceLinks).
  // naruto/hxh/cdm: Carddass japonês, nenhuma loja BR lista e o TCGplayer não
  // tem (cdm em 09/11/2026: o MYP recusa acesso automatizado, não conferido).
  const MARKETS = {
    pokemon:   { liga: ["LigaPokémon", "https://www.ligapokemon.com.br"], myp: "pokemon", ligabra: true, padded: true, tcgLine: "pokemon", usText: "pokemon", cm: "Pokemon", cmv: 1 },
    lorcana:   { liga: ["LigaLorcana", "https://www.ligalorcana.com.br"], myp: "lorcana", tcgLine: "lorcana", usText: "lorcana", cm: "Lorcana" },
    onepiece:  { liga: ["LigaOnePiece", "https://www.ligaonepiece.com.br"], myp: "onepiece", tcgLine: "one-piece-card-game", usText: "one piece", cm: "OnePiece", cmq: 1 },
    magic:     { liga: ["LigaMagic", "https://www.ligamagic.com.br"], myp: "magic", tcgLine: "magic", usText: "mtg", cm: "Magic" },
    ygo:       { liga: ["LigaYugioh", "https://www.ligayugioh.com.br"], myp: "yugioh", tcgLine: "yugioh", usText: "yugioh", cm: "YuGiOh" },
    digimon:   { liga: ["LigaDigimon", "https://www.ligadigimon.com.br"], myp: "digimon", tcgLine: "digimon-card-game", usText: "digimon", cm: "Digimon", cmq: 1 },
    fab:       { liga: ["LigaFAB", "https://www.ligafab.com.br"], myp: "fab", tcgLine: "flesh-and-blood-tcg", usText: "flesh and blood", cm: "FleshAndBlood" },
    gundam:    { liga: ["LigaGundam", "https://www.ligagundam.com.br"], myp: "gundam", tcgLine: "gundam-card-game", usText: "gundam card game" },
    // Star Wars: Unlimited (conferido em 30/09/2026): a LigaStarWars existe e a
    // busca casa ("Luke Skywalker" -> as versões, Hyperspace inclusive); o MYP
    // mora em /swunlimited (/starwars dá 404). Cardmarket fica de fora: a
    // página respondeu com verificação anti-robô e não deu pra conferir o
    // caminho — entra quando for conferido, como o do Gundam.
    swu:       { liga: ["LigaStarWars", "https://www.ligastarwars.com.br"], myp: "swunlimited", tcgLine: "star-wars-unlimited", usText: "star wars unlimited" },
    // Cyberpunk TCG (conferido em 30/09/2026): sem Liga (ligacyberpunk.com.br
    // nem resolve); o MYP tem a seção /cyberpunk e a busca casa ("Adam
    // Smasher" -> as versões Beta e Epic). Cardmarket: o caminho /Cyberpunk
    // vem do anúncio do próprio Cardmarket (news.cardmarket.com, "Cyberpunk
    // TCG Has Arrived!", vendido desde 09/09) — a página em si respondeu com
    // verificação anti-robô.
    cyberpunk: { myp: "cyberpunk", tcgLine: "cyberpunk-tcg", usText: "cyberpunk tcg", cm: "Cyberpunk" },
    // Sorcery: Contested Realm (conferido em 01/10/2026): a LigaSorcery existe
    // e a busca casa ("Sea Serpent"); o MYP mora em /sorcery e acha as versões
    // (Alpha, Beta, deck pronto); o TCGplayer devolve "in Sorcery: Contested
    // Realm". Cardmarket fica de fora: abriu o jogo em 29/09/2026 (anúncio do
    // próprio Cardmarket), mas a página respondeu com verificação anti-robô e
    // o caminho não foi conferido.
    sorcery:   { liga: ["LigaSorcery", "https://www.ligasorcery.com.br"], myp: "sorcery", tcgLine: "sorcery-contested-realm", usText: "sorcery contested realm" },
    // Dragon Ball Super Card Game Masters (14/11/2026): TCGplayer na linha
    // "dragon-ball-super-ccg" (a busca filtrada abriu e devolveu cartas). A
    // LigaDragonBall (www.) respondeu 403 ao acesso automatizado e o
    // Cardmarket não foi conferido: entram quando forem conferidos à mão.
    dbs:       { tcgLine: "dragon-ball-super-ccg", usText: "dragon ball super card game" },
    dbfw:      { liga: ["LigaDragonBall", "https://fusion.ligadragonball.com.br"], tcgLine: "dragon-ball-super-fusion-world", usText: "dragon ball fusion world", cm: "DragonBallSuper", cmq: 1 },
    riftbound: { liga: ["LigaRiftbound", "https://www.ligariftbound.com.br"], myp: "riftbound", tcgLine: "riftbound-league-of-legends-trading-card-game", usText: "riftbound", cm: "Riftbound" },
    // Union Arena (conferido em 07/08/2026): SEM loja BR. ligaunionarena.com.br
    // não existe (o DNS nem resolve) e mypcards.com/unionarena dá 404 — então
    // nada de liga/myp aqui, só o mercado internacional.
    unionarena: { tcgLine: "union-arena", usText: "union arena" },
    naruto:    { usText: "naruto card game", noTcgplayer: true },
    // NARUTO CARD GAME de 2027 (conferido em 11/11/2026): o TCGplayer tem a
    // linha "naruto-card-game" (a busca filtrada devolve as três Chakra Card).
    // Sem loja BR: liganaruto.com.br não resolve e o MYP recusa acesso
    // automatizado; o Cardmarket idem (verificação anti-robô) — entram quando
    // forem conferidos à mão.
    narutocg:  { tcgLine: "naruto-card-game", usText: "naruto card game" },
    hxh:       { usText: "hunter x hunter carddass", noTcgplayer: true },
    dbc:       { usText: "dragon ball carddass", noTcgplayer: true },
    dbsb:      { usText: "dragon ball carddass super battle", noTcgplayer: true },
    dbva:      { usText: "dragon ball carddass visual adventure", noTcgplayer: true },
    dbbw:      { usText: "dragon ball super barcode wars", noTcgplayer: true },
    mbc:       { usText: "miracle battle carddass", noTcgplayer: true },
    cdm:       { usText: "carddass masters", noTcgplayer: true },
    gcd:       { usText: "gundam carddass", noTcgplayer: true },
    gw:        { usText: "gundam war", noTcgplayer: true },
    // Saint Seiya (conferido em 12/11/2026): sem loja BR (nem Liga nem MYP
    // têm seção) e sem TCGplayer; só a busca do eBay e do PriceCharting.
    seiya:     { usText: "saint seiya carddass", noTcgplayer: true },
    seiyatc:   { usText: "saint seiya amada", noTcgplayer: true },
    seiyacr:   { usText: "saint seiya crusade", noTcgplayer: true },
    // Fullmetal Alchemist Carddass (conferido em 22/11/2026): o TCGplayer não
    // tem o jogo, e não há loja BR; fica a busca do eBay, pelo nome da IP
    // junto do nome da carta.
    fma:       { usText: "fullmetal alchemist", noTcgplayer: true },
    // Pokémon Carddass (16/11/2026): sem TCGplayer e sem loja BR, como os outros
    // Carddass (a Liga e o eBay recusam acesso automatizado: não conferido daqui).
    pcd:       { usText: "pokemon carddass", noTcgplayer: true },
    pcda:      { usText: "pokemon carddass anime collection", noTcgplayer: true },
    // Naruto Boruto Card Game (conferido em 13/11/2026): no TCGplayer é a linha
    // "chrono-clash-system", que tem as Tournament Pack Cards. Sem loja BR.
    narutoboruto: { tcgLine: "chrono-clash-system", usText: "naruto boruto card game" },
    // Naruto Trading Cards (Amada/Ensky, 2004–2005): cartas de coleção japonesas,
    // fora do TCGplayer. Sem loja BR (conferido em 13/11/2026).
    narutotc: { usText: "naruto trading collection", noTcgplayer: true },
    // World of Warcraft TCG (conferido em 30/09/2026): TCGplayer na linha
    // "wow" (a busca devolve a carta "in WoW") e Cardmarket em /en/WoW. Sem
    // loja BR: o MYP não tem seção do jogo e não existe Liga.
    wow:       { tcgLine: "wow", usText: "world of warcraft tcg", cm: "WoW", cmv: 1 },
    // LOTR TCG da Decipher (conferido em 30/09/2026): sem Liga e sem TCGplayer
    // (a TCGCSV não tem a categoria); o MYP tem /lotr com os 19 sets e a busca
    // casa o "Título, Subtítulo" (Tengwar com "(T)"). No eBay vai SÓ o nome
    // (nameOnly): os anúncios escrevem o código "1R284", então o número puro
    // + ano dos outros vintages zerava a busca.
    lotr:      { myp: "lotr", usText: "lord of the rings tcg", noTcgplayer: true, nameOnly: true },
    // DBZ CCG da Score (conferido em 01/11/2026): sem loja BR (o MYP não tem
    // seção — /dbz, /dragonballz e /dragon-ball-z dão 404 — e a LigaDragonBall
    // é só Fusion World e Masters), sem TCGplayer (a linha "Dragon Ball Z TCG"
    // de lá é a da Panini) e sem Cardmarket. eBay só com o nome (nameOnly): o
    // catálogo não tem o ano do set.
    dbz:       { usText: "dragon ball z ccg", noTcgplayer: true, nameOnly: true },
    // Harry Potter TCG (conferido em 30/09/2026): o MYP tem a seção /hp com os
    // cinco sets; sem Liga, sem TCGplayer (a TCGCSV não tem a categoria) e sem
    // Cardmarket. O PriceCharting tem os sets ("2001 Wizards Harry Potter").
    harrypotter: { myp: "hp", usText: "harry potter tcg", noTcgplayer: true },
    // Weiß Schwarz (conferido em 30/09/2026): MYP em /weissschwarz (cartas da
    // edição inglesa), TCGplayer na linha "weiss-schwarz" e Cardmarket em
    // /en/WeissSchwarz (pela busca: a página dá anti-robô). Sem Liga
    // (ligaweiss.com.br nem resolve).
    weiss:     { myp: "weissschwarz", tcgLine: "weiss-schwarz", usText: "weiss schwarz", cm: "WeissSchwarz" },
    // Godzilla Card Game (conferido em 11/11/2026): TCGplayer na linha
    // "godzilla-card-game" (a busca abre). Sem Liga (ligagodzilla.com.br nem
    // resolve); MYP e Cardmarket recusam acesso automatizado e a busca na web
    // não achou o jogo em nenhum dos dois — entram quando alguém conferir à mão.
    godzilla:  { tcgLine: "godzilla-card-game", usText: "godzilla card game" },
    // Palworld OFFICIAL CARD GAME (conferido em 11/11/2026): o TCGplayer tem a
    // linha "palworld-official-card-game" (a busca filtrada respondeu). Sem
    // loja BR confirmada: ligapalworld.com.br e o MYP recusam acesso
    // automatizado (Cloudflare), e nenhuma busca pública mostra a Liga com o
    // jogo; o Cardmarket idem (verificação anti-robô). Entram quando forem
    // conferidos à mão, como no narutocg e no godzilla.
    palworld:  { tcgLine: "palworld-official-card-game", usText: "palworld" },
    // Final Fantasy TCG (conferido em 11/11/2026): TCGplayer na linha
    // "final-fantasy-tcg". Sem loja BR: nenhuma Liga resolve (ligafinalfantasy,
    // ligafftcg, ligaff) e o MYP não tem seção do jogo (a lista de seções da
    // página 404 dele não traz). Cardmarket fica de fora: a página respondeu
    // com verificação anti-robô e o caminho não foi conferido.
    fftcg:     { tcgLine: "final-fantasy-tcg", usText: "final fantasy tcg" },
    // Cardfight!! Vanguard (13/11/2026): TCGplayer na linha
    // "cardfight-vanguard" (o prefixo do slug do produto na TCGCSV). Loja BR
    // e Cardmarket ficam de fora: ligavanguard.com.br e a seção do MYP
    // responderam 403 (anti-robô) e nada foi conferido à mão.
    vanguard:  { tcgLine: "cardfight-vanguard", usText: "cardfight vanguard" },
    // Duel Masters (13/11/2026): o TCGplayer não vende o jogo (não há
    // categoria na TCGCSV) e nenhuma loja BR foi conferida. Fica a busca do
    // eBay pelo nome. Preço desligado desde 14/11 (sync-duelmasters.mjs).
    duelmasters: { usText: "duel masters", noTcgplayer: true },
    // Naruto Mythos TCG e Naruto Kayou (conferido em 12/11/2026): o TCGplayer
    // não tem nenhum dos dois (TCGCSV, 94 categorias). Sem loja BR conferida;
    // o Mythos é europeu e deve estar no Cardmarket, que recusa acesso
    // automatizado: entra quando alguém conferir o caminho à mão.
    narutomythos: { usText: "naruto mythos tcg", noTcgplayer: true },
    narutokayou: { usText: "naruto kayou", noTcgplayer: true },
    // Marvel Hero Rush (conferido em 19/11/2026): o TCGplayer não tem o jogo
    // (94 categorias da TCGCSV) e ele só é vendido na Ásia; sem loja BR. Fica
    // a busca do eBay, onde os singles aparecem.
    herorush: { usText: "marvel hero rush", noTcgplayer: true },
    // Grand Archive TCG (13/11/2026): TCGplayer na linha "grand-archive" (o
    // prefixo do endereço de produto de lá). Loja BR e Cardmarket NÃO foram
    // conferidos: entram quando alguém conferir à mão.
    grandarchive: { tcgLine: "grand-archive", usText: "grand archive tcg" },
    // hololive OFFICIAL CARD GAME (13/11/2026): TCGplayer na linha
    // "hololive-official-card-game" (o prefixo do endereço de produto de lá).
    // Loja BR e Cardmarket NÃO foram conferidos.
    hololive: { tcgLine: "hololive-official-card-game", usText: "hololive official card game" },
    // Shadowverse: Evolve (13/11/2026): TCGplayer na linha "shadowverse-evolve"
    // (o prefixo do endereço de produto de lá). Loja BR e Cardmarket NÃO foram
    // conferidos.
    shadowverse: { tcgLine: "shadowverse-evolve", usText: "shadowverse evolve" },
    // Rush of Ikorr (conferido em 22/11/2026): TCGplayer na linha
    // "rush-of-ikorr" (o productLineUrlName da API de linhas de lá). Sem loja
    // BR (MYP e Liga não têm o jogo) e sem Cardmarket: só vendem nos EUA e no
    // Canadá.
    ikorr: { tcgLine: "rush-of-ikorr", usText: "rush of ikorr" }
  };
  function marketOf(game) { return MARKETS[game] || MARKETS.pokemon; }

  function brMarketplaces(game) {
    const m = marketOf(game);
    const out = [];
    // Só o Pokémon usa a query com número zerado à esquerda ("Nome (004/102)").
    // Nos demais, token extra faz a busca da Liga/MYP voltar VAZIA — o nome puro
    // já casa (no Lorcana ele inclusive traz a versão: "Hades - Looking for a Deal").
    //
    // Carta JAPONESA: as lojas BR catalogam pelo nome em INGLÊS (o `name` em
    // kana/kanji não casa com nada, e a busca "カビゴン (181/165)" da Liga
    // caía no Dragonair 181/165 do 151 em inglês — só o número sobrava). Vai o
    // `pokemonName`. Na Liga o produto japonês ainda leva "JP" grudado no
    // número, antes da barra: "Snorlax (181JP/165)" — é assim que ela separa a
    // versão JP da inglesa de mesmo número.
    const q = (card) => (m.padded ? ligaPokemonQuery(card) : brSearchName(card));
    if (m.liga) out.push({ key: "liga", label: m.liga[0], url: (card) => `${m.liga[1]}/?view=cards/search&card=${enc(q(card))}` });
    if (m.ligabra) out.push({ key: "ligabra", label: "LigaBRA", url: (card) => `https://ligabra.com/filter-products/${enc(cardSearchQuery(card))}` });
    if (m.myp) out.push({ key: "myp", label: "MYP", url: (card) => `https://mypcards.com/${m.myp}?ProdutoSearch%5Bquery%5D=${enc(m.padded ? paddedCardQuery(card, false) : brSearchName(card))}` });
    return out;
  }

  // Mercado internacional/EUA (eBay/TCGplayer/PriceCharting). A linha do
  // TCGplayer e o texto de busca seguem o jogo da CARTA (ver brMarketplaceLinks).
  function usMarketplaces(game, gradedTag) {
    const m = marketOf(game);
    const line = m.tcgLine || "pokemon";
    const noTcgplayer = !!m.noTcgplayer; // TCGplayer não lista os Carddass JP
    // Carta graduada: eBay e PriceCharting buscam com a graduadora+nota (ex.: "PSA
    // 9") junto do nome — é onde o preço graded mora. O TCGplayer não lista graded,
    // então segue com a busca normal (sem o tag).
    const g = gradedTag ? " " + gradedTag : "";
    return [
      { key: "ebay", label: "eBay", url: (card) => `https://www.ebay.com/sch/i.html?_nkw=${enc(usSearchText(card, game) + g)}` },
      // Vendas CONCLUÍDAS do eBay (LH_Sold): preço pedido é opinião, vendido é
      // fato — é a checagem de realidade da cotação, e a única referência pros
      // vintage/graded que nenhuma fonte de preço cobre.
      { key: "ebaysold", label: t("price.ebaySold"), url: (card) => `https://www.ebay.com/sch/i.html?_nkw=${enc(usSearchText(card, game) + g)}&LH_Sold=1&LH_Complete=1` },
      { key: "tcgplayer", label: "TCGplayer", url: (card) => `https://www.tcgplayer.com/search/${line}/product?productLineName=${line}&q=${enc(usSearchText(card, game))}` },
      { key: "pricecharting", label: "PriceCharting", url: (card) => `https://www.pricecharting.com/search-products?type=prices&q=${enc(usSearchText(card, game) + g)}` }
    ].filter((entry) => !(noTcgplayer && entry.key === "tcgplayer"));
  }

  // Mercado europeu (linha "Marketplace EU", 28/09/2026): o Cardmarket, direto
  // na página da CARTA quando se sabe o id do produto — o Cardmarket redireciona
  // /<jogo>/Products?idProduct=N pra ela (é o link que o próprio Scryfall usa).
  // Quem sabe o id é a cotação ao vivo da TCGdex (Pokémon): o link nasce na
  // busca e troca quando ela chega (ver fillMarketQuote).
  //
  // Sem id, a BUSCA do Cardmarket, no formato em que ele NOMEIA o produto, que
  // é o que ela casa. One Piece, Digimon e Fusion World levam o código no nome
  // ("Monkey.D.Luffy (OP01-024) (V.2)"): vai só o código (`cmq`), que acha a
  // carta mesmo quando o nome do TCGplayer diverge ("BT1-001 R" perde a
  // raridade). O Pokémon é "Nome (SET 018)": nome + número (o `padded`, que só
  // ele tem) — a ajuda do Cardmarket documenta a busca "Charizard 4". Nos
  // demais, só o nome, como o Scryfall faz no Magic. Sempre em INGLÊS (é como o
  // Cardmarket cataloga) e sem o sufixo de tratamento do TCGplayer ("(Alternate
  // Art)"), que lá não existe e zeraria a busca.
  function cardmarketUrl(card, idProduct) {
    const m = marketOf(card.game || currentGame());
    const base = `https://www.cardmarket.com/en/${m.cm}/Products`;
    if (idProduct) return `${base}?idProduct=${idProduct}`;
    const code = m.cmq && /^[A-Z]+\d*-\d+/.exec(card.number);
    const num = m.padded && /^\d+/.exec(card.number);
    const nome = String(card.nameEn || (/^(ja|zh)/.test(card.language) && card.pokemonName) || card.name)
      .replace(/\s*[([][^)\]]*[)\]]$/, "");
    return `${base}/Search?searchString=${enc(code ? code[0] : num ? `${nome} ${num[0]}` : nome)}`;
  }

  // Selo "PSA 9" (cor da graduadora) e o sufixo de busca pras lojas — usados só
  // quando o preview é aberto de uma carta GRADUADA.
  const GRADED_BADGE_COLORS = { psa: ["#c8102e", "#ffffff"], bgs: ["#15171d", "#e8c46a"], cgc: ["#0a3d91", "#ffffff"], sgc: ["#101216", "#ffffff"], tag: ["#0b0b0d", "#ffffff"] };
  // Texto da nota com a designação "Pristine" (BGS/CGC/TAG têm essa categoria —
  // um 10 sem defeito algum). Pristine é termo de mercado, mantido em inglês.
  function gradedGradeText(grade, pristine) { return pristine ? `Pristine ${grade || ""}`.trim() : (grade || ""); }
  function gradedSearchTag(g) { return (g && g.company) ? `${String(g.company).toUpperCase()} ${gradedGradeText(g.grade, g.pristine)}`.trim() : ""; }
  function gradedBadgeHtml(g) {
    if (!g || !g.company) return "";
    const [bg, fg] = GRADED_BADGE_COLORS[String(g.company).toLowerCase()] || GRADED_BADGE_COLORS.psa;
    return `<span class="graded-badge" style="--slab-bg:${bg};--slab-fg:${fg}">${escapeHtml(String(g.company).toUpperCase())} ${escapeHtml(gradedGradeText(g.grade, g.pristine))}</span>`;
  }

  // Ano da carta pra busca das lojas — SÓ nas linhas vintage (flag `vintage`
  // do cards.js: Carddass/Hyper Battle/Miracle Battle/Naruto Bandai). Nesses,
  // os anúncios do eBay/PriceCharting trazem o ano no título ("1999 Hunter x
  // Hunter Carddass Gon…") e "nome + código" sozinho não casa nada; o ano é
  // o filtro que faz a busca cair na carta. Fora do vintage fica vazio: no
  // Pokémon/One Piece atual o código ("4/102", "OP01-001") já é discriminante
  // e o ano só esconderia anúncios sem ele no título.
  function vintageSearchYear(card) {
    if (!card || card.vintage !== true) return "";
    const year = String(card.setReleaseDate || "").slice(0, 4);
    return /^\d{4}$/.test(year) ? year : "";
  }

  // Prefixo do jogo na busca do eBay/PriceCharting (sem ele, "Agumon" no eBay
  // traz brinquedo e mangá). Vem da mesma tabela MARKETS. Vintage vai com o
  // número PURO + ano ("hunter x hunter carddass Gon Freecss C01 1999"): o
  // "/total" do cardCode é convenção nossa, Carddass não imprime "C01/42" e
  // nenhum anúncio escreve assim — o ano, sim, está no título de todos.
  function usSearchText(card, game) {
    const m = marketOf(game);
    if (m.nameOnly) return `${m.usText} ${card.name}`;
    const year = vintageSearchYear(card);
    const code = year ? String(card.number || "").trim() : cardCode(card);
    return `${m.usText || "pokemon"} ${card.name} ${code} ${year}`.replace(/\s+/g, " ").trim();
  }

  // Separa número e total ("4/102" -> {4,102}; ou number "4" + setTotal "102").
  function splitNumberTotal(card) {
    const raw = String(card.number || "").trim();
    let num = raw;
    let total = String(card.setTotal || "").trim();
    if (raw.includes("/")) {
      const parts = raw.split("/");
      num = parts[0].trim();
      if (!total) total = (parts[1] || "").trim();
    }
    return { num, total };
  }

  // Carta japonesa no catálogo? (language "ja" — os sets de data/sets/ja/.)
  function isJapaneseCard(card) { return String(card.language || "").toLowerCase() === "ja"; }

  // Nome que as lojas BR entendem: o em inglês (`pokemonName`) na carta
  // japonesa — todo card JP do catálogo o traz, inclusive treinador e energia;
  // o `name` fica como fallback. Nas demais cartas é o próprio `name`.
  function brSearchName(card) {
    return (isJapaneseCard(card) && card.pokemonName) ? card.pokemonName : card.name;
  }

  // Sufixo do número na Liga: "JP" na carta japonesa ("181JP/165"), vazio no resto.
  function ligaNumberSuffix(card) { return isJapaneseCard(card) ? "JP" : ""; }

  // Número ORIGINAL de cada carta da Classic Collection dos 30 anos (30th-c),
  // na ordem do número da TCGdex (001–030). A carta reimprime o código da
  // antiga ("Charizard 4/102") e a Liga a cataloga com esse número e o total
  // do set: "Lugia (149/30)" — sem zero à esquerda no total. A busca ia com a
  // numeração sequencial da TCGdex ("Lugia (029/030)") e não achava nenhuma
  // (27/09/2026, pedido do Fernando). O número vem como o TCGplayer escreve
  // (é o que está impresso; a busca o zera, ver ligaClassicCode);
  // tests/marketplace-search-30th.test.mjs confere a tabela contra o de-para
  // cel30cc -> 30th-c do data/card-id-merges.json.
  const LIGA_CLASSIC_NUMBERS = {
    "30th-c": ["4", "5", "11", "11", "18", "19", "25", "33", "41", "43", "47", "050", "57", "58", "69",
      "85", "89", "94", "99", "100", "101", "106", "106", "106", "108", "114", "123", "138", "149", "203"]
  };
  // "149/30" pra carta da Classic Collection; "" nas demais. O número vai
  // SEMPRE com três dígitos, como nos outros sets: a Liga cataloga "Gengar
  // (094/30)" e a busca "Gengar (94/30)" não achava nada — nem as outras 17
  // de número curto (29/09/2026, pedido do Fernando). O total segue sem zero.
  function ligaClassicCode(card) {
    const lista = card && LIGA_CLASSIC_NUMBERS[card.setId];
    if (!lista) return "";
    const bruto = lista[parseInt(String(card.number || ""), 10) - 1] || "";
    const original = /^\d+$/.test(bruto) ? bruto.padStart(3, "0") : bruto;
    const total = String(card.setTotal || "").trim();
    return original && total ? `${original}/${total}` : original;
  }

  // Os dois casos que a LigaPokémon cataloga do jeito dela, fora do "Nome
  // (001/048)" de sempre (27/09/2026):
  //  • carta BÔNUS (Mew RGB da 30th Celebration): vai só o nome com o código
  //    ("Mew - B/RGB", ver ligaBonusName), que é só isso que a Liga tem —
  //    "Mew - B/RGB (B/128)" não acha nada. A JP (M6a) fica na regra de
  //    sempre: o nome em inglês + JP;
  //  • Classic Collection: número da carta antiga + total do set (ver acima).
  // Devolve o que vai entre parênteses ("094/30"), "" pra ir só o nome, ou null
  // quando vale a regra de sempre. Serve à busca (abaixo) e ao export "Compra
  // por Lista" (src/export-liga.js), que a lê pelo TCGShared: o export montava
  // o número por conta própria e mandava "Gengar (018/030)" e "Mew - B/RGB
  // (B/128)" (29/09/2026). Uma regra só, e a tabela não existe em dobro.
  function ligaSpecialCode(card) {
    if (isBonusCard(card) && !isJapaneseCard(card)) return "";
    return ligaClassicCode(card) || null;
  }

  // Nome da carta BÔNUS na Liga: "Mew - B/RGB". Até 07/11/2026 a TCGdex
  // gravava o nome assim; no snapshot de 08/11 ele virou só "Mew" (o código
  // ficou no número), e o export mandava "1 Mew", que a Liga não acha. O
  // código entra quando o nome não o traz, e o nome antigo segue igual.
  function ligaBonusName(card) {
    const nome = brSearchName(card);
    const num = bonusNumberOf(card && card.id);
    return !num || /\/RGB$/i.test(nome) ? nome : `${nome} - ${num}/RGB`;
  }

  // Busca da LigaPokémon: "Nome (001/048)", tirando os dois casos acima.
  function ligaPokemonQuery(card) {
    const code = ligaSpecialCode(card);
    if (code != null) return code ? `${brSearchName(card)} (${code})` : ligaBonusName(card);
    return paddedCardQuery(card, true, ligaNumberSuffix(card));
  }

  // "Nome (001/048)" pra Liga (padTotal=true) e "Nome (001/48)" pro MYP
  // (padTotal=false): esses sites zeram à esquerda o número (e a Liga o total).
  // Largura mínima 3 dígitos (ou a do total). Números não-numéricos ficam como vêm.
  // numSuffix cola no número, antes da barra ("181JP/165" — carta JP na Liga).
  function paddedCardQuery(card, padTotal, numSuffix) {
    const name = brSearchName(card);
    const { num, total } = splitNumberTotal(card);
    const suffix = numSuffix || "";
    if (!num) return name;
    if (!total) return `${name} (${num}${suffix})`;
    const width = Math.max(3, total.length);
    const numPadded = /^\d+$/.test(num) ? num.padStart(width, "0") : num;
    const totalOut = padTotal && /^\d+$/.test(total) ? total.padStart(width, "0") : total;
    return `${name} (${numPadded}${suffix}/${totalOut})`;
  }

  // Código da carta: "4/102" (número/total do set). Alguns catálogos já trazem
  // o número como "4/102"; nesse caso não duplica o total.
  // Número zero-preenchido ("009", como o Pokémon moderno e os catálogos JP/ZH
  // guardam) leva o total na MESMA largura — "009/094", que é o que a carta
  // imprime. Antes saía "009/94", forma que ninguém digita nem o Google indexa.
  // Numeração CORRIDA (o Gundam Carddass): o número segue de uma parte pra
  // outra (o 本弾 第3弾 vai do No.83 ao 123) e a carta não imprime total, então
  // "83/41" misturava o número da linha com o tamanho da parte (auditoria de
  // 15/11/2026): o código é só o número. Só a exibição: o endereço da carta
  // (functions/_lib/slug-carta.js) segue com o total e nenhum link muda. A
  // cópia da borda (functions/_lib/card-code.js) tem a mesma regra. O Naruto
  // Card Game (linha nrtcg) também é corrido: "忍-343", não "忍-343/126"
  // (auditoria de 09/12/2026; os ids da linha estão no narutoCardGame de lá).
  function cardCode(card) {
    const number = String(card.number || "").trim();
    if (!number) return "";
    const total = String(card.setTotal || "").trim();
    if (number.includes("/") || !total || /^gcd-/.test(card.id) || card.vintageLine === "nrtcg" ||
      /^nrt-(?:[A-Z]+|nin|jutsu|saku|irai|ki|atari)-/.test(card.id)) return number;
    if (/^0\d+$/.test(number) && /^\d+$/.test(total)) return `${number}/${total.padStart(number.length, "0")}`;
    return `${number}/${total}`;
  }

  // Formas pelas quais um NÚMERO de carta é digitado: como está, sem zeros à
  // esquerda e zero-preenchido a 3 dígitos (a largura que as impressoras usam).
  // "009" -> ["009", "9"]; "9" -> ["9", "009"]; "H01" -> ["H01", "H1"] (o
  // prefixo de letra segue a regra do numCompact do haystack). Serve à busca
  // do cliente e ao índice estático de decks/listas, que só têm o número.
  function numberSearchForms(number, width) {
    const raw = String(number || "").trim();
    if (!raw) return [];
    const out = [raw];
    const add = (f) => { if (f && !out.includes(f)) out.push(f); };
    if (/^\d+$/.test(raw)) {
      add(String(parseInt(raw, 10)));
      add(String(parseInt(raw, 10)).padStart(Math.max(3, width || 0), "0"));
    } else {
      add(raw.replace(/([a-zA-Z]+)0+(\d)/, "$1$2"));
    }
    return out;
  }

  // Todas as escritas do CÓDIGO da carta que alguém pode digitar (ou que o OCR
  // do scanner pode ler): número e número/total, cada um com e sem zeros à
  // esquerda. A Nymble guardada como "9" + total 94 vira "9", "009", "9/94" e
  // "009/094" — é assim que "009/094" (o impresso) acha a carta cujo catálogo
  // diz "9". O Riftbound guarda "001/003": ganha "1/3". Códigos com hífen
  // (OP05-119) ficam como são — já casam por substring.
  function cardCodeForms(card) {
    const { num, total } = splitNumberTotal(card);
    const totalNum = /^\d+$/.test(total) ? String(parseInt(total, 10)) : "";
    const width = totalNum ? Math.max(3, total.length) : 3;
    const nums = numberSearchForms(num, width);
    // O Magic moderno imprime número E total a QUATRO dígitos ("0042/0321" na
    // Great Gilded Boat, guardada como "42" + total 321) — largura que a régua
    // de 3 acima não gera. "hob 0042", digitado como está na carta, não achava
    // com o catálogo carregado, enquanto a borda e a paleta (que comparam por
    // valor) achavam (2026-09-10). Entra como escrita a mais, número e fração.
    const n4 = /^\d+$/.test(num) ? String(parseInt(num, 10)).padStart(4, "0") : "";
    const out = [];
    const add = (f) => { if (f && !out.includes(f)) out.push(f); };
    add(String(card.number || "").trim());
    nums.forEach(add);
    add(n4);
    // Hífen depois de letra japonesa ("忍-343", "PR忍-1-R", "忍伝-001"): quem
    // digita costuma juntar, "忍343", e não achava (auditoria do Naruto Card
    // Game, 09/12/2026). A escrita sem hífen entra como forma a mais.
    if (/[^\x00-\x7F]-\d/.test(num)) add(num.replace(/-/g, ""));
    // Código com prefixo ("OP05-119", "BT1-001"): a parte numérica final vira
    // forma própria ("119"; "001" e "1") — "luffy 119" acha a carta, como a
    // borda (que indexa a palavra "119") já achava.
    const cauda = /\d$/.test(num) && !/^\d+$/.test(num) ? num.match(/(\d+)$/)[1] : "";
    if (cauda) numberSearchForms(cauda, 3).forEach(add);
    if (total) {
      add(cardCode(card));
      if (totalNum) {
        const totalPad = totalNum.padStart(width, "0");
        nums.forEach((n) => {
          add(`${n}/${total}`);
          add(`${n}/${totalNum}`);
          add(`${n}/${totalPad}`);
        });
        if (n4) add(`${n4}/${totalNum.padStart(4, "0")}`);
      } else {
        nums.forEach((n) => add(`${n}/${total}`));
      }
    }
    return out;
  }

  // Nome exibido com o código: "Charizard (4/102)". Diferencia cartas com o
  // mesmo nome e é o formato Nome (número/total) que Liga e MYP usam nos títulos
  // dos produtos, então a busca nesses sites cai direto na carta certa.
  function cardLabel(card) {
    const code = cardCode(card);
    return code ? `${card.name} (${code})` : card.name;
  }

  // Busca do LigaBRA: mesmo "Nome (número/total)" do rótulo, mas com o nome
  // que a loja entende (inglês na carta japonesa).
  function cardSearchQuery(card) {
    const code = cardCode(card);
    const name = brSearchName(card);
    return code ? `${name} (${code})` : name;
  }

  // Escapa um campo para CSV: usa ; como separador (amigável ao Excel pt-BR) e
  // protege valores com ; aspas ou quebra de linha.
  function csvCell(value) {
    const s = value == null ? "" : String(value);
    return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  // Monta o CSV do inventário: uma linha por carta/variante/condição com a
  // quantidade e o preço BR (quando houver). Preço com vírgula decimal pra
  // abrir certinho no Excel brasileiro.
  function buildCollectionCsv(store, prices, cardsById) {
    const collection = store.toObject();
    const priceData = prices ? prices.toObject() : {};
    const headers = ["ID", "Nome", "Código", "Set", "Número", "Raridade", "Idioma", "Variante", "Condição", "Quantidade", "Preço BR (R$)"];
    const rows = [headers];
    Object.keys(collection).sort().forEach((cardId) => {
      const card = cardsById.get(cardId) || { id: cardId };
      const variants = collection[cardId] || {};
      Object.keys(variants).forEach((variant) => {
        const conditions = variants[variant] || {};
        Object.keys(conditions).forEach((condition) => {
          const qty = conditions[condition];
          if (!(qty > 0)) return;
          const entry = priceData[cardId] && priceData[cardId][variant];
          const priceVal = entry && entry.prices && entry.prices[condition];
          const price = priceVal > 0 ? String(priceVal).replace(".", ",") : "";
          rows.push([
            cardId, card.name || "", cardCode(card), card.set || "", card.number || "",
            card.rarity || "", card.language || "", variant, condition, qty, price
          ]);
        });
      });
    });
    return rows.map((row) => row.map(csvCell).join(";")).join("\r\n");
  }

  // Texto pesquisável de uma carta (nome, espécie, número, código, set, artista,
  // raridade, idioma e variantes), normalizado. Memoizado na própria carta — a
  // busca varre o catálogo inteiro (ex.: Sets/Artistas) a cada tecla, então
  // construir o texto uma vez só evita refazer ~48k normalizações por busca.
  // Busca EN/romaji -> japonês (vintages de Naruto, One Piece e Hunter×Hunter):
  // "sasuke" acha うちはサスケ, "luffy" acha モンキー・D・ルフィ, em qualquer busca
  // do site (coleção, jogo, Explorar). A tabela e a função moraram aqui até
  // 2026-11-28 (~1,8 KB gz no núcleo, varridas em toda carta de todo jogo); agora
  // vivem em functions/_lib/apelidos-jp.js e o build grava o resultado na própria
  // carta, no campo `apelidos` (termos em romaji separados por espaço, só nas
  // cartas que casam). Aqui só se junta o campo ao texto de busca.
  function cardSearchHaystack(card) {
    if (card._haystack) return card._haystack;
    // Número em TODAS as escritas (cardCodeForms): com e sem zeros à esquerda,
    // com e sem o total — "9", "009", "9/94", "009/094"; e "H1" pra "H01" nos
    // vintages do One Piece. É o que faz o código impresso na carta (e lido
    // pelo scanner) achar a carta seja como for que o catálogo o guarde.
    // Espaço nas pontas: número e fração casam como TOKEN inteiro (" 9/94 "),
    // ver matchesCardQuery.
    // nameEn: o nome em inglês das cartas JAPONESAS do Pokémon (enrich-ja):
    // o `name` delas é o japonês, e "boss's orders" tem que achar a carta.
    card._haystack = " " + normalize([
      card.name, card.nameJp, card.nameEn, card.pokemonName, card.dexId, ...cardCodeForms(card),
      card.set, card.setJp, card.artist, card.rarity, card.language, card.cardType, ...(card.variants || []), card.apelidos
    ].join(" ")) + " ";
    return card._haystack;
  }

  // Busca tolerante: separa a query em termos e exige que TODOS estejam no
  // texto da carta. Assim funciona por nome ("bulbasaur"), por código ("95/165"
  // ou só "95") e por nome + código ("bulbasaur 95/165"). Parênteses e "#" são
  // ignorados, então colar "Bulbasaur (95/165)" ou "Charizard #4" também casa.
  // Termo NUMÉRICO ou FRAÇÃO ("9", "009/094") casa como token inteiro, não
  // como substring: "9/94" achava Charcadet 019/094 (substring de "19/94") e
  // "009/094" achava uma Makino EB03-009 de um set de 94 cartas. Texto segue
  // por substring ("chari" acha Charizard).
  let queryTermsCache = { q: null, terms: [] };
  function queryTerms(rawQuery) {
    const query = normalize(rawQuery || "").replace(/[()#]/g, " ").trim();
    if (query === queryTermsCache.q) return queryTermsCache.terms;
    const terms = query ? query.split(/\s+/).map((t) => (/^\d+(\/\d+)?$/.test(t) ? ` ${t} ` : t)) : [];
    queryTermsCache = { q: query, terms };
    return terms;
  }
  function matchesCardQuery(card, rawQuery) {
    const terms = queryTerms(rawQuery);
    if (!terms.length) return true;
    const haystack = cardSearchHaystack(card);
    return terms.every((term) => haystack.includes(term));
  }

  // Lojas BR levam utm_source=sleevu: é a Liga/MYP que precisa ENXERGAR o
  // tráfego que mandamos, no analytics dela, pra uma conversa de parceria ter
  // número dos dois lados. As duas buscas leem só os próprios parâmetros
  // (`view`/`card`, `ProdutoSearch[query]`); os internacionais ficam sem —
  // eBay e TCGplayer têm programa de afiliado próprio, com outro parâmetro.
  const UTM_LOJAS_BR = ["liga", "ligabra", "myp"];
  // AFILIADOS (docs/PLANO-ADS.md, seção 7 — decidido em 2026-09-27). Vazio =
  // o link sai IGUAL ao de sempre: é o estado até o cadastro nos programas ser
  // aprovado. O afiliado nunca muda a ordem nem quais lojas aparecem; muda só
  // o href, ganha rel="sponsored" e acende a nota de comissão embaixo dos
  // chips (a nota só existe quando algum link da carta é mesmo de afiliado).
  //   tcgplayer  link de rastreio do Impact, SEM o destino:
  //              "https://partner.tcgplayer.com/c/<conta>/<anúncio>/<campanha>"
  //              — o deep link do Impact leva a busca no ?u= (URL-encoded).
  //   ebay       campid do eBay Partner Network (10 dígitos). Vale pra busca e
  //              pra "vendidos"; mkrid 711-53200-19255-0 é o programa dos EUA.
  const AFILIADOS = { tcgplayer: "", ebay: "" };
  function linkDeLoja(key, url, afiliados) {
    const af = afiliados || AFILIADOS;
    if (UTM_LOJAS_BR.indexOf(key) >= 0) return url + (url.indexOf("?") >= 0 ? "&" : "?") + "utm_source=sleevu&utm_medium=referral";
    if (key === "tcgplayer" && /^https:\/\/[^?#]+\/c\/\d+\/\d+\/\d+$/.test(af.tcgplayer)) return `${af.tcgplayer}?u=${enc(url)}`;
    if ((key === "ebay" || key === "ebaysold") && /^\d{10}$/.test(af.ebay)) return `${url}&mkcid=1&mkrid=711-53200-19255-0&siteid=0&campid=${af.ebay}&toolid=10001&mkevt=1`;
    return url;
  }
  // Um grupo do bloco de lojas: o rótulo numa linha e os chips embaixo dele
  // (empilhado desde 2026-09-22 — ver .market-links no styles.css).
  function marketplaceRow(labelKey, list, card) {
    if (!list.length) return "";
    const links = list
      .map(({ key, label, url }) => {
        const bruto = url(card);
        const href = linkDeLoja(key, bruto);
        // Link que mudou fora do utm = afiliado: rel="sponsored" é o que o
        // Google pede pra link com comissão (e o que sinaliza pra nota abaixo).
        const afiliado = href !== bruto && UTM_LOJAS_BR.indexOf(key) < 0;
        return `<a class="br-link br-link-${key}" data-mkt="${key}" href="${escapeAttribute(href)}" target="_blank" rel="${afiliado ? "sponsored noopener" : "noopener"}">${escapeHtml(label)}</a>`;
      })
      .join("");
    return `<span class="br-links-label">${escapeHtml(t(labelKey))}</span><div class="br-links-chips">${links}</div>`;
  }

  // Valor da carta em R$ (inteiro) pro store_click — o "valor encaminhado"
  // do relatório de loja. Mesma conta que o preço do preview (cardValue:
  // manual > mercado), convertida pra real; sem preço, 0 (e o clique conta
  // do mesmo jeito, só sem valor).
  function valorEmReais(card, variant, prices) {
    try {
      const cv = cardValue(card, variant, prices);
      if (!cv || !(cv.value > 0)) return 0;
      const brl = cv.currency === "BRL" ? cv.value : convertMoney(cv.value, cv.currency, "BRL");
      return brl > 0 ? Math.round(brl) : 0;
    } catch (e) { return 0; }
  }
  function brMarketplaceLinks(card, gradedTag, valorBRL) {
    // O jogo vem da PRÓPRIA carta (card.game), não da sessão: uma carta Pokémon
    // mostra LigaPokémon mesmo numa sessão Lorcana, e vice-versa. Fallback pra
    // sessão só pra cartas sem tag (catálogos antigos). gradedTag (ex.: "PSA 9")
    // só vem quando a carta é graduada e entra na busca de eBay/PriceCharting.
    const game = card.game || currentGame();
    const linhas = marketplaceRow("price.checkBr", brMarketplaces(game), card)
      + marketplaceRow("price.checkUs", usMarketplaces(game, gradedTag), card)
      // Linha vintage (Carddass/OP 2002/Miracle Battle) não existe no Cardmarket:
      // a busca voltaria vazia, então a linha EU nem aparece. É isVintageCard, e
      // não a flag, porque a carta vinda da borda (Coleção/Explorar) chega sem
      // ela — mas só nos jogos sem `cmv`: no Pokémon "vintage" é só a data de
      // lançamento e o Base Set existe no Cardmarket; o WoW TCG é todo vintage
      // e está lá.
      + marketplaceRow("price.checkEu", marketOf(game).cm && (marketOf(game).cmv || !isVintageCard(card)) ? [{ key: "cardmarket", label: "Cardmarket", url: cardmarketUrl }] : [], card);
    // Transparência do afiliado: a nota aparece SÓ se algum link desta carta
    // for de afiliado — com os IDs vazios (ou numa carta sem TCGplayer/eBay)
    // ela diria algo que não é verdade.
    const nota = linhas.indexOf('rel="sponsored') >= 0 ? `<p class="market-source">${escapeHtml(t("price.affiliateNote"))}</p>` : "";
    // Jogo, carta e "graduada" viajam no container pro store_click (ver
    // initStoreClicks): o link em si só sabe a loja.
    return `<div class="market-links" data-mkt-game="${escapeAttribute(game)}" data-mkt-card="${escapeAttribute(card.id || "")}"${gradedTag ? ' data-mkt-gr="1"' : ""}${valorBRL > 0 ? ` data-mkt-v="${Math.round(valorBRL)}"` : ""}>`
      + linhas + nota + `</div>`;
  }

  // Grade de preços BR por condição de uma variante (inputs editáveis).
  function variantPriceRow(card, variant, prices) {
    const entry = prices.entry(card.id, variant);
    const cells = CARD_CONDITIONS.map((condition) => {
      const value = prices.getPrice(card.id, variant, condition);
      return `
        <label class="price-cell">
          <span>${condition}</span>
          <input type="text" inputmode="decimal" placeholder="–" value="${moneyInput(value)}"
            data-price-card-id="${escapeAttribute(card.id)}" data-price-variant="${escapeAttribute(variant)}" data-price-condition="${condition}"
            aria-label="${escapeAttribute(t("price.inputAria", { variant, condition: t(`condition.${condition}`) }))}">
        </label>
      `;
    }).join("");
    const updated = entry && entry.updatedAt
      ? `<span class="price-updated">${escapeHtml(t("price.updatedAt", { date: entry.updatedAt }))}</span>`
      : "";
    return `
      <div class="price-row">
        <div class="price-row-head">
          <span class="price-row-label">${escapeHtml(t("price.rowLabel"))}</span>
          ${updated}
        </div>
        <div class="price-cells">${cells}</div>
      </div>
    `;
  }

  // Por variante: nome + total e um stepper por condição (M, NM, SP, MP, HP, D).
  // Cada cópia fica distinguida por condição para o cálculo futuro do portfólio.
  // Se `only` for informado, renderiza apenas aquela variante (o preview é
  // aberto a partir de um tile específico carta×variante, não da carta inteira).
  function variantQuantityRows(card, store, prices, only) {
    const all = card.variants && card.variants.length ? card.variants : [defaultVariant(card)];
    const variants = only && all.includes(only) ? [only] : all;
    return variants.map((variant) => {
      const total = store.variantTotal(card.id, variant);
      const conditions = CARD_CONDITIONS.map((condition) => {
        const quantity = store.getQuantity(card.id, variant, condition);
        const conditionName = t(`condition.${condition}`);
        return `
          <div class="condition-stepper${quantity > 0 ? " owned" : ""}">
            <span class="condition-label" title="${escapeAttribute(conditionName)}">${condition}</span>
            <div class="qty-stepper" aria-label="${escapeAttribute(conditionName)}">
              <button type="button" data-qty-action="dec" data-qty-card-id="${escapeAttribute(card.id)}" data-qty-variant="${escapeAttribute(variant)}" data-qty-condition="${condition}" aria-label="${escapeAttribute(t("qty.removeCondAria", { variant, condition: conditionName }))}" ${quantity === 0 ? "disabled" : ""}>−</button>
              <span class="qty-value">${quantity}</span>
              <button type="button" data-qty-action="inc" data-qty-card-id="${escapeAttribute(card.id)}" data-qty-variant="${escapeAttribute(variant)}" data-qty-condition="${condition}" aria-label="${escapeAttribute(t("qty.addCondAria", { variant, condition: conditionName }))}">+</button>
            </div>
          </div>
        `;
      }).join("");
      // A gaveta "Na sua coleção" da tela da carta (2026-10-13) é o
      // "gerenciar": a grade vem aberta, sem a linha-resumo com −/+ rápidos e
      // "tocar para gerenciar" — a versão já é escolhida nas pílulas e o −/+
      // da barra de ação soma e tira a NM.
      return `
        <div class="variant-conditions${total > 0 ? " owned" : ""}">
          <div class="condition-grid">${conditions}</div>
          ${prices ? variantPriceRow(card, variant, prices) : ""}
        </div>
      `;
    }).join("");
  }

  // Resumo curto das condições de uma variante ("NM ×2 · M ×1") para o tile.
  function conditionSummary(store, cardId, variant) {
    return store.conditionBreakdown(cardId, variant)
      .map(({ condition, quantity }) => `${condition} ×${quantity}`)
      .join(" · ");
  }

  // Expande as cartas em pares carta×variante — cada par vira um tile na grade.
  // `opts.group` (preferência "agrupar versões", só nas grades de CATÁLOGO):
  // devolve UM par por carta, na variante padrão. O tile sabe que representa a
  // carta inteira (grouped, ver variantTile) e o + abre o card pra escolher.
  // Quem NÃO passa opts (Coleção, Wishlist, Binders, Vendas, Graded) continua
  // por versão — nessas listas cada tile é um item seu, não uma entrada de
  // catálogo, e o flag não chega até aqui de propósito.
  function cardVariantPairs(sourceCards, opts) {
    if (opts && opts.group) {
      return sourceCards.map((card) => ({ card, variant: defaultVariant(card) }));
    }
    return sourceCards.flatMap((card) => {
      const variants = card.variants && card.variants.length ? card.variants : [defaultVariant(card)];
      return variants.map((variant) => ({ card, variant }));
    });
  }

  const TILE_ICONS = {
    plus: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    minus: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
    heart: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg>',
    heartFilled: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg>',
    share: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.6" y1="13.5" x2="15.4" y2="17.5"/><line x1="15.4" y1="6.5" x2="8.6" y2="10.5"/></svg>',
    folder: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    tag: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0l-7.2-7.2A2 2 0 0 1 2.8 11.8V4.8a2 2 0 0 1 2-2h7a2 2 0 0 1 1.4.6l7.4 7.4a2 2 0 0 1 0 2.6z"/><circle cx="7.5" cy="7.5" r="1.4" fill="currentColor"/></svg>',
    // Listas: três linhas + um "mais". Linhas (e não uma etiqueta) porque a
    // lista é a visão em texto — o mesmo ícone da entrada no Hub.
    list: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h11"/><path d="M4 12h11"/><path d="M4 18h7"/><path d="M17.5 15v6"/><path d="M14.5 18h6"/></svg>'
  };

  // O X de fechar/remover — UM só pro site inteiro (2026-09-29). Os botões
  // desenhavam o glifo "×"/"✕" em texto, contra a regra de ícone em SVG: o ✕
  // nem existe na Outfit (sai da fonte de símbolos de cada sistema, com outro
  // tamanho e outro traço), e os fechar de modal escondiam o "×" com
  // font-size: 0 pra desenhar o X em ::before/::after. Traço 2.4, o mesmo do
  // +/− dos tiles: a 20px (fechar de modal) dá exatamente o X de 2px que o CSS
  // desenhava; a 16px (remover do tile) fica com o peso do +/− do lado.
  // O tamanho mora no CSS de cada botão (`.botão svg { width; height }`). A
  // classe tira o max-width: 100% do reset de mídia: em botão que ainda
  // carrega o padding de texto da base de <button> (.pp-x, .ts-close…), a
  // caixa de conteúdo tem 0–8px e o ícone sumia espremido.
  const CLOSE_ICON = '<svg class="close-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  function variantSlug(variant) {
    return normalize(variant).replace(/\s+/g, "-");
  }

  // Modos de visualização das grades. "compact" é o 3º: linha sem imagem, pra
  // cadastrar rápido (ver docs/LISTAS.md). "binder" é o 4º (2026-09-14 na página
  // de set, 2026-09-16 na Coleção): só as imagens, em páginas de 4/9/12/16
  // bolsos com rolagem lateral, como um fichário de verdade — o miolo é o
  // src/binder-view.js (carregado só por quem tem o modo); aqui só a classe. Cada página guarda o valor na própria chave
  // (tcg-cards-view, tcg-detail-view...), e um valor desconhecido — de uma
  // versão futura ou de storage mexido à mão — cai em "grid".
  const GRID_VIEWS = ["grid", "list", "compact", "binder"];
  function gridViewValue(v) { return GRID_VIEWS.includes(v) ? v : "grid"; }
  function applyGridViewClasses(el, view) {
    if (!el) return;
    el.classList.toggle("is-list", view === "list");
    el.classList.toggle("is-compact", view === "compact");
    el.classList.toggle("is-binder", view === "binder");
  }

  // Tile minimalista (imagem em destaque + nome, variante, set·número e ações).
  // Um tile por variante; quantidades além de 1 são ajustadas no preview da carta.
  // Snippet de preço do tile na moeda escolhida (vazio se sem valor). `≈` quando
  // vem da referência TCGdex ou de estimativa por condição.
  function tilePriceHtml(card, variant, prices) {
    const val = cardValue(card, variant, prices);
    if (!val.value) return "";
    const cls = val.source === "ref" ? "tile-price tile-price-ref" : "tile-price";
    const prefix = val.estimated ? "≈ " : "";
    // Preço por vendas reais (vintage, `vd`): o mouse mostra a mediana de cada
    // país, que somadas pela metade dão o valor do tile.
    const ref = val.source === "ref" && pricingRefFor(card.id);
    const pais = (k, usd) => (usd > 0 ? t(k) + " " + fmtMoney(val.currency, convertMoney(usd, "USD", val.currency)) : "");
    const title = ref && ref.vd ? t("market.sales") + ": " + [pais("market.salesUs", ref.vu), pais("market.salesJp", ref.vj)].filter(Boolean).join(" · ")
      : val.source === "ref" ? t("price.refTitle") : t("price.manualTitle");
    return `<p class="${cls}" title="${escapeAttribute(title)}">${escapeHtml(prefix + fmtMoney(val.currency, val.value))}</p>`;
  }

  // A FICHA do tile (etiquetas, "Nome (código)", bandeira · set · jogo) e o
  // link do set moram no src/capsula.js desde 2026-11-23: uma ficha só pra
  // toda grade, fora do núcleo. Quem chama o variantTile carrega o arquivo
  // (tests/capsula.test.mjs confere página por página).
  function variantTile(card, variant, store, wishlist, prices, opts) {
    const cap = window.TCGCapsula;
    // addMode (página de busca): o botão sempre é "+" e cada clique soma +1 (com
    // feedback de ✓ por 2s). Fora dele, o botão alterna posse (liga/desliga).
    const addMode = !!(opts && opts.addMode);
    // AGRUPADO (preferência "agrupar versões", grades de catálogo): este tile
    // representa a carta INTEIRA, não uma versão. Só muda algo quando a carta
    // tem mais de uma versão — Normal-só fica idêntica ao modo normal.
    // Posse/quantidade/desejo somam TODAS as versões, e +/− /coração viram
    // "abrir o card": adicionar às cegas teria que chutar entre Normal e Foil,
    // e chutar errado no Foil é errar o valor da coleção. Os botões carregam
    // data-preview-card-id — o MESMO atributo da imagem, que toda página de
    // grade já escuta antes dos handlers de posse, então nenhum listener muda.
    const variants = cardVariants(card);
    const grouped = !!(opts && opts.grouped) && variants.length > 1;
    const quantity = grouped
      ? variants.reduce((sum, v) => sum + store.variantTotal(card.id, v), 0)
      : store.variantTotal(card.id, variant);
    const isOwned = quantity > 0;
    const isWanted = wishlist
      ? (grouped ? variants.some((v) => wishlist.has(card.id, v)) : wishlist.has(card.id, variant))
      : false;
    const article = document.createElement("article");
    article.className = `card-tile${isOwned ? " owned" : ""}${isWanted ? " wanted" : ""}`;
    article.dataset.tileCardId = card.id;
    article.dataset.tileVariant = variant;
    // Rótulos de exibição das versões (Surge Foil…): pro menu de versões do +,
    // que lê o tile em vez de precisar do catálogo da página, e pro title da
    // etiqueta de tipo do tile agrupado.
    const rotulos = variants.map((v) => variantDisplayLabel(card, v));
    if (grouped) {
      article.dataset.tileGrouped = variants.join("|");
      article.dataset.tileGroupedLabels = rotulos.join("|");
    }
    const img = cardImageSources(card, false);
    const imageInner = img.url
      ? localizedImg(img.url, { alt: card.name, loading: "lazy", thumb: true, fallback: img.fallback, sizes: SIZES_CARD_TILE })
      : cardBackPlaceholder();
    // Agrupado, o preview abre SEM variante: com ela, o modal restringe a
    // gestão àquela versão só (o `only` do variantQuantityRows) — e a graça do
    // tile agrupado é justamente ver Normal E Foil lado a lado ao abrir.
    const previewVariantAttr = grouped ? "" : ` data-preview-variant="${escapeAttribute(variant)}"`;
    // A imagem e o NOME (na ficha) são LINK de verdade pra página da carta
    // (2026-12-08): Ctrl/⌘+clique, o botão do meio e o menu "abrir em nova aba"
    // abrem a carta em outra aba sem sair da grade. O clique comum segue
    // abrindo pelo handler da página; a guarda no capsula.js só impede o
    // navegador de seguir o link junto.
    const link = ` href="${escapeAttribute(linkDaCarta(card))}" data-preview-card-id="${escapeAttribute(card.id)}"${previewVariantAttr}`;
    const image = `<a class="image-open"${link} aria-label="${escapeAttribute(t("card.zoom", { name: card.name }))}">${imageInner}</a>`;
    const ownAria = grouped
      ? t("tile.chooseVersion")
      : addMode
        ? (isOwned ? t("tile.addAnotherAria", { variant }) : t("tile.addAria", { variant }))
        : (isOwned ? t("tile.removeAria", { variant }) : t("tile.addAria", { variant }));
    // LEGENDA do hover (2026-09-16, pedido do Fernando): o + era o único botão
    // do tile sem `title` — passar o mouse nele não dizia nada, enquanto ♥, −,
    // pasta e lista todos se apresentavam. Texto curto, como nos vizinhos (o
    // aria-label é que carrega a versão, pro leitor de tela).
    const ownTitle = grouped
      ? t("tile.chooseVersion")
      : addMode
        ? (isOwned ? t("tile.addAnother") : t("tile.add"))
        : (isOwned ? t("tile.remove") : t("tile.add"));
    // No addMode, mostra a contagem assim que tem 1 (o botão é sempre "+", então
    // o badge é o sinal de posse); fora dele, só destaca quando há mais de uma.
    const qtyBadge = quantity > (addMode ? 0 : 1) ? `<span class="tile-qty">×${quantity}</span>` : "";
    const ownIcon = addMode ? TILE_ICONS.plus : (isOwned ? TILE_ICONS.check : TILE_ICONS.plus);
    const ownActive = !addMode && isOwned ? " active" : "";
    // Agrupado: o + abre o MENU DE VERSÕES (popover com uma linha por versão,
    // +1 direto na que escolher) — adicionar às cegas continuaria errado, mas
    // abrir o card inteiro pra somar 1 Normal era burocracia. O coração segue
    // abrindo o card (desejo por versão mora lá). aria-pressed sai do botão de
    // desejo — ele deixa de ser um toggle e vira um "abrir pra escolher".
    const ownData = grouped
      ? `data-varmenu-card-id="${escapeAttribute(card.id)}"`
      : `data-own-card-id="${escapeAttribute(card.id)}" data-own-variant="${escapeAttribute(variant)}"`;
    // Página sem wishlist (perfil público, vitrines): o coração não existe e o
    // slot fica vazio, como os botões opt-in de lista/pasta — nada de botão
    // desabilitado ocupando lugar em grade nobre.
    const wantButton = !wishlist
      ? ""
      : grouped
        ? `<button type="button" class="tile-btn tile-want${isWanted ? " active" : ""}" data-preview-card-id="${escapeAttribute(card.id)}" aria-label="${escapeAttribute(t("tile.chooseVersion"))}" title="${escapeAttribute(t("tile.chooseVersion"))}">${isWanted ? TILE_ICONS.heartFilled : TILE_ICONS.heart}</button>`
        : `<button type="button" class="tile-btn tile-want${isWanted ? " active" : ""}" data-want-card-id="${escapeAttribute(card.id)}" data-want-variant="${escapeAttribute(variant)}" aria-pressed="${isWanted}" aria-label="${escapeAttribute(isWanted ? t("tile.unwantAria", { variant }) : t("tile.wantAria", { variant }))}" title="${escapeAttribute(isWanted ? t("tile.wanted") : t("tile.want"))}">${isWanted ? TILE_ICONS.heartFilled : TILE_ICONS.heart}</button>`;

    // Botão de REMOVER uma cópia (−), à esquerda do +: desfaz um clique errado
    // sem ter de abrir o preview. Fica no DOM sempre e o refreshTileOwnership só
    // liga/desliga o `hidden` — recriar o tile faria a imagem piscar. Sem cópia
    // não há o que remover, então ele nasce escondido.
    // Agrupado, o − some de vez: tirar "uma cópia" sem dizer de QUAL versão
    // apagaria a errada. O ajuste fino é no card, versão a versão.
    const minusButton = grouped
      ? ""
      : `<button type="button" class="tile-btn tile-minus" data-minus-card-id="${escapeAttribute(card.id)}" data-minus-variant="${escapeAttribute(variant)}" aria-label="${escapeAttribute(t("tile.removeOneAria", { variant }))}" title="${escapeAttribute(t("tile.removeOne"))}"${quantity > 0 ? "" : " hidden"}>${TILE_ICONS.minus}</button>`;

    // Rótulo das versões, um <span> por variante: o texto usa o nome de
    // EXIBIÇÃO (Surge Foil…) e a classe is-have acende, na cor do jogo, a
    // versão que você TEM — no agrupado é o que diz "tenho a Foil, falta a
    // Normal" sem abrir o card. data-vn guarda a chave real da variante pro
    // refreshTileOwnership re-acender sem re-render.
    const vnSpan = (v) => `<span class="tile-vn${store.variantTotal(card.id, v) > 0 ? " is-have" : ""}" data-vn="${escapeAttribute(v)}">${escapeHtml(variantDisplayLabel(card, v))}</span>`;
    const variantLabel = grouped
      ? variants.map(vnSpan).join(`<span class="tile-vn-sep"> · </span>`)
      : vnSpan(variant);

    // Botão "+ Lista" (≡+), no canto OPOSTO ao +: opt-in por página (opts.lists),
    // como o de pasta — Binders/Vendas/Graded não ganham um botão que ali não
    // faz sentido. É STATELESS de propósito (ícone fixo, o estado vive no
    // popover): assim ele não entra na assinatura do refreshTileOwnership, e não
    // há como o tile congelar por causa dele.
    const listButton = opts && opts.lists
      ? `<button type="button" class="tile-btn tile-list" data-list-card-id="${escapeAttribute(card.id)}" data-list-variant="${escapeAttribute(grouped ? "" : variant)}" aria-label="${escapeAttribute(t("tile.addToList"))}" title="${escapeAttribute(t("tile.addToList"))}">${TILE_ICONS.list}</button>`
      : "";

    // Etiqueta do JOGO (opts.gameTag, 2026-09-29): o .game-tag na linha do set
    // (no compacto, antes dele). Quem liga é a página, e só quando a grade
    // MISTURA jogos — Explorar, Coleção e Wishlist em "Todos"/"Vintage". Com
    // um jogo só, a mesma palavra em todo tile seria ruído.
    const jogo = !!(opts && opts.gameTag && card.game);

    // Ordem: lista, pasta, coração, −, +. O − precisa colar no + (é o par de
    // ajuste de quantidade), e o coração cedeu esse lugar. As TAGS saíram daqui:
    // com quatro botões não cabia o chip "+ Tag" sem sobrepor, e etiquetar é
    // tarefa de dentro do card (o preview tem a seção de tags).
    const actionsHtml = `
      <div class="tile-actions">
        ${listButton}
        ${opts && opts.folders ? `<button type="button" class="tile-btn tile-folder${opts.inFolder ? " active" : ""}" data-folder-card-id="${escapeAttribute(card.id)}" data-folder-variant="${escapeAttribute(variant)}" aria-label="${escapeAttribute(t("tile.collection"))}" title="${escapeAttribute(t("tile.collection"))}">${TILE_ICONS.folder}</button>` : ""}
        ${wantButton}
        ${minusButton}
        <button type="button" class="tile-btn tile-own${ownActive}" ${ownData}${grouped ? "" : ` aria-pressed="${!addMode && isOwned}"`} aria-label="${escapeAttribute(ownAria)}" title="${escapeAttribute(ownTitle)}">
          ${ownIcon}${qtyBadge}
        </button>
      </div>`;

    // MODO COMPACTO: uma linha por carta, SEM imagem. O <img> não é escondido
    // com CSS — ele nem entra no DOM, senão o navegador baixaria a imagem de
    // qualquer jeito e o modo perderia a razão de existir (é o modo de quem quer
    // cadastrar rápido, muitas vezes no celular). A carta continua acessível:
    // o nome carrega a URL em data-hover-thumb (miniatura flutuante no mouse) e
    // clicar abre o card, como a imagem faria.
    // Os BOTÕES são exatamente os mesmos do tile normal — mesmas classes, mesmos
    // data-*: o refreshTileOwnership e os handlers das páginas seguem valendo
    // sem saber que existe um modo novo.
    // O nome é o LIMPO (sem código, raridade e acabamento — ver capsula.js): o
    // código e a raridade têm coluna própria, e a versão também.
    if (opts && opts.compact) {
      article.classList.add("tile-compact");
      article.innerHTML = semEspacos(`
        <button class="tile-name" data-preview-card-id="${escapeAttribute(card.id)}"${previewVariantAttr} data-hover-thumb="${escapeAttribute(img.url || "")}">
          ${cardFlag(card.language)}<span>${escapeHtml(cap.nomeLimpo(card, grouped ? "" : variant).nome)}</span>
        </button>
        <span class="tile-c-num">${escapeHtml(card.number || "")}</span>
        <span class="tile-c-set">${jogo ? gameTagHtml(card.game, "tile-game") : ""}${cap.setLink(card, opts)}</span>
        <span class="tile-c-rar">${cap.colunaRaridade(card)}</span>
        <span class="tile-c-var variant-${escapeAttribute(variantSlug(variant))}">${variantLabel}</span>
        <span class="tile-c-price">${tilePriceHtml(card, variant, prices)}</span>
        ${actionsHtml}`);
      return article;
    }

    article.innerHTML = semEspacos(`
      <div class="card-image">${image}</div>
      <div class="tile-info">
        ${cap.ficha(card, { variant, tipo: variantLabel, grupo: grouped && rotulos.join(" · "), jogo, setAtual: opts && opts.setAtual, link })}
        ${cap.base(tilePriceHtml(card, variant, prices), actionsHtml)}
      </div>
    `);

    return article;
  }

  // Tira do HTML do tile a indentação do template (quebra de linha + espaços
  // entre duas tags): cada uma virava um nó de texto — 17 por tile, e o tile
  // inteiro tinha ~67 nós (2026-10-08). Só some espaço que tem QUEBRA DE
  // LINHA: o espaço de verdade entre dois elementos na mesma linha fica.
  function semEspacos(html) {
    return html.replace(/>\s*\n\s*</g, "><").trim();
  }

  // Atualiza o estado de posse de um tile no DOM existente, sem recriar a
  // imagem — evita o "piscar" de recarregar a grade inteira.
  function refreshTileOwnership(tile, store, wishlist, opts) {
    const addMode = !!(opts && opts.addMode);
    const cardId = tile.dataset.tileCardId;
    const variant = tile.dataset.tileVariant;
    if (!cardId) return;

    // Tile AGRUPADO (ver variantTile): representa a carta inteira. O que muda
    // por fora (fechar o preview depois de mexer nas versões) se resume a
    // posse somada, desejo em qualquer versão e o badge de quantidade — os
    // botões dele não trocam de papel (continuam abrindo o card), então o
    // refresh completo lá de baixo, que reescreve aria/ícones por versão, não
    // se aplica e faria os botões voltarem ao modo por-versão.
    const versoes = tile.dataset.tileGrouped ? tile.dataset.tileGrouped.split("|") : null;
    if (versoes) {
      const total = versoes.reduce((sum, v) => sum + store.variantTotal(cardId, v), 0);
      const querida = wishlist ? versoes.some((v) => wishlist.has(cardId, v)) : false;
      // O bitmap de posse POR VERSÃO entra na assinatura: trocar 1 Normal por
      // 1 Foil mantém o total e mesmo assim precisa re-acender o rótulo.
      const possuidas = versoes.map((v) => (store.variantTotal(cardId, v) > 0 ? "1" : "0")).join("");
      const assinaturaG = `g|${total}|${querida ? 1 : 0}|${possuidas}`;
      if (tile.dataset.tileState === assinaturaG) return;
      tile.dataset.tileState = assinaturaG;
      tile.classList.toggle("owned", total > 0);
      tile.classList.toggle("wanted", querida);
      tile.querySelectorAll(".tile-vn").forEach((el) => {
        el.classList.toggle("is-have", store.variantTotal(cardId, el.dataset.vn) > 0);
      });
      const own = tile.querySelector(".tile-own");
      if (own) own.innerHTML = `${TILE_ICONS.plus}${total > 0 ? `<span class="tile-qty">×${total}</span>` : ""}`;
      const want = tile.querySelector(".tile-want");
      if (want) {
        want.classList.toggle("active", querida);
        want.innerHTML = querida ? TILE_ICONS.heartFilled : TILE_ICONS.heart;
      }
      return;
    }

    const quantity = store.variantTotal(cardId, variant);
    const isOwned = quantity > 0;

    // SAÍDA ANTECIPADA quando este tile não mudou. Marcar UMA carta faz a página
    // varrer a grade inteira chamando esta função (as grades só crescem ao
    // rolar: dez páginas = 600 tiles), e cada passagem reescrevia o innerHTML do
    // botão de posse E do de desejo — 1.200 parses de HTML pra refletir a
    // mudança de um tile só. Era o caminho quente da interação principal do app.
    // A assinatura cobre tudo que o corpo abaixo escreve; se ela bate, não há
    // nada a fazer. O botão em pleno flash de "✓ Adicionada!" entra na conta
    // (classe `added`), senão o tile ficaria preso no estado do flash.
    const querido = wishlist ? wishlist.has(cardId, variant) : false;
    const flash = addMode && tile.querySelector(".tile-own.added") ? "1" : "0";
    const resumo = conditionSummary(store, cardId, variant);
    const assinatura = `${quantity}|${querido ? 1 : 0}|${addMode ? 1 : 0}|${flash}|${resumo}`;
    if (tile.dataset.tileState === assinatura) return;
    tile.dataset.tileState = assinatura;

    tile.classList.toggle("owned", isOwned);
    // Rótulo da variante acende na cor do jogo quando ela é possuída (o tile
    // não-agrupado só tem um <span> — a própria variante do tile).
    const vn = tile.querySelector(".tile-vn");
    if (vn) vn.classList.toggle("is-have", isOwned);

    // O − só existe quando há cópia pra tirar (nasce hidden no variantTile).
    const minusButton = tile.querySelector(".tile-minus");
    if (minusButton) {
      minusButton.hidden = !isOwned;
      minusButton.setAttribute("aria-label", t("tile.removeOneAria", { variant }));
    }

    const button = tile.querySelector(".tile-own");
    // Em addMode, não toca num botão em pleno feedback de "✓ Adicionada!" (a flag
    // .added é removida pelo próprio timer do flash, que então restaura o "+").
    if (button && !(addMode && button.classList.contains("added"))) {
      if (addMode) {
        button.classList.remove("active");
        button.setAttribute("aria-pressed", "false");
        button.setAttribute("aria-label", isOwned ? t("tile.addAnotherAria", { variant }) : t("tile.addAria", { variant }));
        button.setAttribute("title", isOwned ? t("tile.addAnother") : t("tile.add"));
        button.innerHTML = `${TILE_ICONS.plus}${quantity > 0 ? `<span class="tile-qty">×${quantity}</span>` : ""}`;
      } else {
        button.classList.toggle("active", isOwned);
        button.setAttribute("aria-pressed", String(isOwned));
        button.setAttribute("aria-label", isOwned ? t("tile.removeAria", { variant }) : t("tile.addAria", { variant }));
        button.setAttribute("title", isOwned ? t("tile.remove") : t("tile.add"));
        button.innerHTML = `${isOwned ? TILE_ICONS.check : TILE_ICONS.plus}${quantity > 1 ? `<span class="tile-qty">×${quantity}</span>` : ""}`;
      }
    }

    if (wishlist) {
      const isWanted = wishlist.has(cardId, variant);
      tile.classList.toggle("wanted", isWanted);
      const wantButton = tile.querySelector(".tile-want");
      if (wantButton) {
        wantButton.classList.toggle("active", isWanted);
        wantButton.setAttribute("aria-pressed", String(isWanted));
        wantButton.setAttribute("aria-label", isWanted ? t("tile.unwantAria", { variant }) : t("tile.wantAria", { variant }));
        wantButton.setAttribute("title", isWanted ? t("tile.wanted") : t("tile.want"));
        wantButton.innerHTML = isWanted ? TILE_ICONS.heartFilled : TILE_ICONS.heart;
      }
    }

    const summaryEl = tile.querySelector("[data-tile-conditions]");
    if (summaryEl) summaryEl.textContent = resumo;
  }

  // ---------------------------------------------------------------------------
  // Popover "+ Lista" do tile (e do card). Ver docs/LISTAS.md.
  //
  // Listener GLOBAL, montado uma vez: diferente dos outros botões do tile, este
  // não precisa de nada da página (nem store por jogo, nem re-render da grade),
  // então pedir a cada página que fizesse a própria delegação só criaria cinco
  // cópias do mesmo handler — e a chance de esquecer uma.
  // ---------------------------------------------------------------------------
  let listMenuEl = null;
  let listMenuBackdrop = null;
  function closeListMenu() {
    if (listMenuEl) { listMenuEl.remove(); listMenuEl = null; }
    if (listMenuBackdrop) { listMenuBackdrop.remove(); listMenuBackdrop = null; }
  }
  // opts.sheet: em vez de popover ancorado no botão, uma FOLHA centralizada
  // por cima do popup do card, com título e fechar, e um fundo escurecido
  // (2026-09-21, botão "Pastas" do card). Ancorar não servia ali: o painel do
  // card rola no celular e o popover fixo descolava do botão.
  function openListMenu(anchor, cardId, variant, opts) {
    closeListMenu();
    const sheet = !!(opts && opts.sheet);
    const store = createListStore();
    const lists = store.list();
    const marcadas = new Set(store.listsWith(cardId, variant || null));
    const box = document.createElement("div");
    box.className = sheet ? "list-menu list-menu-sheet" : "list-menu";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", t("tile.addToList"));
    box.innerHTML = `
      ${sheet ? `<div class="list-menu-head"><h3>${escapeHtml(t("tile.addToList"))}</h3><button type="button" class="preview-close list-menu-close" data-lm-close aria-label="${escapeAttribute(t("modal.close"))}">${CLOSE_ICON}</button></div>` : ""}
      ${lists.length ? lists.map((l) => `
        <button type="button" class="list-menu-item${marcadas.has(l.id) ? " is-on" : ""}" data-lm-toggle="${escapeAttribute(l.id)}">
          <span class="list-menu-dot" style="background:${escapeAttribute(safeColor(l.color) || "#3b6fe0")}"></span>
          <span class="list-menu-name">${escapeHtml(l.name || t("lists.untitled"))}</span>
          <span class="list-menu-check" aria-hidden="true">${marcadas.has(l.id) ? "✓" : ""}</span>
        </button>`).join("")
        : `<p class="list-menu-empty">${escapeHtml(t("lists.menuEmpty"))}</p>`}
      <a class="list-menu-new" href="pastas">+ ${escapeHtml(t("lists.new"))}</a>`;
    if (sheet) {
      // Fundo que fecha ao toque: fica FORA do .list-menu de propósito — o
      // listener global fecha em clique fora, e o backdrop é "fora".
      listMenuBackdrop = document.createElement("div");
      listMenuBackdrop.className = "list-menu-backdrop";
      document.body.appendChild(listMenuBackdrop);
    }
    document.body.appendChild(box);
    listMenuEl = box;

    if (!sheet) {
      // Ancorado no botão, preso na tela: no fim da grade o popover sairia embaixo.
      const r = anchor.getBoundingClientRect();
      const w = box.offsetWidth || 220;
      box.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + "px";
      const abaixo = r.bottom + 6;
      box.style.top = (abaixo + (box.offsetHeight || 200) > window.innerHeight
        ? Math.max(8, r.top - (box.offsetHeight || 200) - 6)
        : abaixo) + "px";
    } else {
      const fechar = box.querySelector("[data-lm-close]");
      if (fechar) fechar.focus();
    }

    box.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-lm-close]")) { closeListMenu(); return; }
      const item = ev.target.closest("[data-lm-toggle]");
      if (!item) return;
      const listId = item.dataset.lmToggle;
      const lista = store.get(listId);
      const ficou = store.toggleEntry(listId, cardId, { v: variant || null, c: DEFAULT_CONDITION });
      // Lista VINCULADA: entrar na lista é entrar na coleção. Sair NÃO remove da
      // coleção — tirar da lista não é dizer que não tenho mais a carta.
      // Sem variante (tile agrupado) a coleção NÃO é tocada: chutar entre Normal
      // e Foil erra o valor da coleção, que é a mesma razão de o + agrupado abrir
      // o card em vez de adicionar. A entrada fica na lista como marcador.
      if (ficou && variant && lista && lista.linked && lista.game) {
        setOrigemCadastro("lista");   // funil: esta carta entrou por lista vinculada
        createCollectionStore(lista.game).add(cardId, variant, DEFAULT_CONDITION, 1);
        setOrigemCadastro("ui");
      }
      item.classList.toggle("is-on", ficou);
      const check = item.querySelector(".list-menu-check");
      if (check) check.textContent = ficou ? "✓" : "";
    });
  }
  // ---------------------------------------------------------------------------
  // Menu de VERSÕES do + agrupado. O tile agrupado representa a carta inteira e
  // o + abria o card — três toques pra tarefa mais comum do app (somar 1 cópia
  // de uma versão). Agora abre este popover: uma linha por versão (nome de
  // exibição + ×N), clique na linha soma +1 NM, o − tira 1 (NM preferido).
  // Fica ABERTO depois do clique (dá pra somar várias em sequência) e fecha em
  // clique fora, Esc ou rolagem. Diferente do "+ Lista", este precisa do store
  // do jogo e do refresh da grade — por isso quem o liga é o handler de clique
  // de cada página (handleGroupedAddClick), não um listener global.
  // ---------------------------------------------------------------------------
  let variantMenuEl = null;
  function closeVariantMenu() {
    if (!variantMenuEl) return;
    variantMenuEl.remove();
    variantMenuEl = null;
    document.removeEventListener("click", onVariantMenuDocClick);
    document.removeEventListener("keydown", onVariantMenuKey);
    document.removeEventListener("scroll", onVariantMenuScroll, true);
  }
  function onVariantMenuDocClick(ev) {
    if (!ev.target.closest(".variant-menu")) closeVariantMenu();
  }
  function onVariantMenuKey(ev) { if (ev.key === "Escape") closeVariantMenu(); }
  // Rolagem fecha (o popover é fixed e descolaria do tile) — MENOS a rolagem de
  // dentro do próprio menu, que é como se chega nas versões de uma lista longa.
  function onVariantMenuScroll(ev) {
    if (variantMenuEl && ev.target instanceof Node && variantMenuEl.contains(ev.target)) return;
    closeVariantMenu();
  }

  function openVariantMenu(anchor, tile, store, wishlist, onChange) {
    closeVariantMenu();
    closeListMenu();
    const cardId = tile.dataset.tileCardId;
    const versoes = (tile.dataset.tileGrouped || "").split("|").filter(Boolean);
    const rotulos = (tile.dataset.tileGroupedLabels || "").split("|");
    if (!cardId || !versoes.length) return;
    const box = document.createElement("div");
    box.className = "list-menu variant-menu";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", t("tile.chooseVersion"));
    box.dataset.anchorId = cardId;
    box.innerHTML = versoes.map((v, i) => {
      const rotulo = rotulos[i] || v;
      const qtd = store.variantTotal(cardId, v);
      return `<div class="vm-row">
        <button type="button" class="vm-add" data-vm-add="${escapeAttribute(v)}" aria-label="${escapeAttribute(t("tile.addAria", { variant: rotulo }))}">
          <span class="vm-name${qtd > 0 ? " is-have" : ""}">${escapeHtml(rotulo)}</span>
          <span class="vm-qty">${qtd > 0 ? `×${qtd}` : ""}</span>
          <span class="vm-plus" aria-hidden="true">+</span>
        </button>
        <button type="button" class="vm-minus" data-vm-minus="${escapeAttribute(v)}" aria-label="${escapeAttribute(t("tile.removeOneAria", { variant: rotulo }))}"${qtd > 0 ? "" : " hidden"}>−</button>
      </div>`;
    }).join("");
    document.body.appendChild(box);
    variantMenuEl = box;

    // Mesmo posicionamento do "+ Lista": ancorado no botão, preso na tela.
    const r = anchor.getBoundingClientRect();
    const w = box.offsetWidth || 220;
    box.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + "px";
    const abaixo = r.bottom + 6;
    box.style.top = (abaixo + (box.offsetHeight || 160) > window.innerHeight
      ? Math.max(8, r.top - (box.offsetHeight || 160) - 6)
      : abaixo) + "px";

    // Pós-clique: re-pinta ×N/−/cor por índice (a ordem das linhas é a ordem
    // de `versoes` — não dá pra usar seletor por valor, variante tem espaço).
    const refreshRows = () => {
      box.querySelectorAll(".vm-row").forEach((row, i) => {
        const qtd = store.variantTotal(cardId, versoes[i]);
        row.querySelector(".vm-name").classList.toggle("is-have", qtd > 0);
        row.querySelector(".vm-qty").textContent = qtd > 0 ? `×${qtd}` : "";
        row.querySelector(".vm-minus").hidden = qtd <= 0;
      });
    };
    box.addEventListener("click", (ev) => {
      const addBtn = ev.target.closest("[data-vm-add]");
      const minusBtn = ev.target.closest("[data-vm-minus]");
      if (addBtn) {
        store.add(cardId, addBtn.dataset.vmAdd, DEFAULT_CONDITION, 1);
        // Comprei: sai da lista de desejos (mesmo contrato do + de sempre).
        if (wishlist && store.variantTotal(cardId, addBtn.dataset.vmAdd) > 0) wishlist.remove(cardId, addBtn.dataset.vmAdd);
      } else if (minusBtn) {
        removeOneCopy(store, cardId, minusBtn.dataset.vmMinus);
      } else return;
      refreshRows();
      if (onChange) onChange();
    });
  }

  // Clique no + de um tile AGRUPADO: abre/fecha o menu de versões. Cada página
  // de grade chama isto no próprio handler de clique (antes do preview) e passa
  // o store do jogo + o refresh da grade. Devolve true se consumiu o clique.
  function handleGroupedAddClick(event, store, wishlist, onChange) {
    const btn = event.target.closest("[data-varmenu-card-id]");
    if (!btn) return false;
    event.preventDefault();
    // O clique que ABRE não pode borbulhar até o document: o listener de
    // fechar-ao-clicar-fora (adicionado logo abaixo) ainda receberia ESTE mesmo
    // evento e fecharia o menu no ato.
    event.stopPropagation();
    const tile = btn.closest(".card-tile");
    if (!tile) return true;
    if (variantMenuEl && variantMenuEl.dataset.anchorId === tile.dataset.tileCardId) {
      closeVariantMenu();
      return true;
    }
    openVariantMenu(btn, tile, store, wishlist, onChange);
    document.addEventListener("click", onVariantMenuDocClick);
    document.addEventListener("keydown", onVariantMenuKey);
    document.addEventListener("scroll", onVariantMenuScroll, true);
    return true;
  }

  // Miniatura flutuante do modo compacto. A linha não tem imagem de propósito;
  // parar o mouse no nome mostra a carta, que é como se confere "é essa mesmo?"
  // sem perder a densidade. Um listener só no document (as grades trocam de
  // conteúdo o tempo todo — pendurar em cada tile vazaria handler a cada render).
  //
  // No CELULAR não há hover: o gesto é TOQUE LONGO em qualquer ponto da linha
  // (fora dos botões) — a miniatura aparece enquanto o dedo fica, e some ao
  // soltar (2026-09-12). Mesmo <img> pros dois casos; a classe is-press é o
  // que libera a exibição no CSS de ≤700px, onde a versão do hover é
  // escondida (o toque emula mouseover e deixava a miniatura presa na tela).
  // A imagem vai com a cadeia de fallback (webp → png → outra fonte), como a
  // do tile normal: URL crua quebrava nas cartas que a TCGdex não tem.
  let hoverThumbEl = null;
  const LONG_PRESS_MS = 380;      // abaixo do padrão do iOS (~500ms) pra parecer resposta, não espera
  const LONG_PRESS_TOLERANCIA = 10; // px de movimento que ainda conta como "segurar"
  function hoverThumbNode() {
    if (!hoverThumbEl) {
      hoverThumbEl = document.createElement("img");
      hoverThumbEl.className = "tile-hover-thumb";
      hoverThumbEl.alt = "";
      hoverThumbEl.decoding = "async";
      hoverThumbEl.setAttribute("data-card-img", "");
      document.body.appendChild(hoverThumbEl);
    }
    return hoverThumbEl;
  }
  function hoverThumbShow(url, isPress) {
    const el = hoverThumbNode();
    if (el.getAttribute("data-thumb-src") !== url) {
      const { src, chain } = cardImgChain(url);
      el.removeAttribute("data-img-orig");
      el.removeAttribute("data-img-orig-fb");
      el.removeAttribute("data-img-retries");
      if (chain.length) el.setAttribute("data-img-fallbacks", chain.join("|"));
      else el.removeAttribute("data-img-fallbacks");
      el.setAttribute("data-thumb-src", url);
      el.src = src;
    }
    el.classList.toggle("is-press", !!isPress);
    el.hidden = false;
    return el;
  }
  function hoverThumbHide() {
    if (!hoverThumbEl) return;
    hoverThumbEl.hidden = true;
    hoverThumbEl.classList.remove("is-press");
  }
  function initCompactHoverThumb() {
    // Alvo que não é elemento (o document, um nó de texto) não tem closest():
    // em 13/11/2026 um Chrome 157 no Android quebrou aqui na home ("s.target.
    // closest is not a function"). Os dois ouvintes do documento inteiro
    // passam pelo mesmo filtro.
    const elementoDe = (ev) => (ev.target && typeof ev.target.closest === "function" ? ev.target : null);
    document.addEventListener("mouseover", (ev) => {
      // Enquanto o dedo segura a linha, o mouseover emulado do toque não manda.
      if (hoverThumbEl && hoverThumbEl.classList.contains("is-press")) return;
      const quem = elementoDe(ev);
      const alvo = quem && quem.closest("[data-hover-thumb]");
      const url = alvo && alvo.dataset.hoverThumb;
      if (!url) { hoverThumbHide(); return; }
      const el = hoverThumbShow(url, false);
      const r = alvo.getBoundingClientRect();
      el.style.top = Math.max(8, Math.min(window.innerHeight - 300, r.top - 40)) + "px";
      el.style.left = Math.min(window.innerWidth - 220, r.right + 14) + "px";
    });

    // ── Toque longo na linha compacta ──────────────────────────────────────
    // Estado de UM toque por vez: timer até virar "segurar", ponto inicial pra
    // cancelar se virou rolagem, e a linha em foco (ganha .is-pressing).
    let pressTimer = 0;
    let pressRow = null;
    let pressX = 0, pressY = 0;
    let pressAtivo = false; // a miniatura chegou a aparecer neste toque
    function pressReset() {
      if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; }
      if (pressRow) { pressRow.classList.remove("is-pressing"); pressRow = null; }
      if (pressAtivo) { hoverThumbHide(); pressAtivo = false; }
    }
    document.addEventListener("touchstart", (ev) => {
      pressReset();
      const quem = elementoDe(ev);
      if (ev.touches.length !== 1 || !quem) return;
      const row = quem.closest(".card-tile.tile-compact");
      // Os botões têm ação própria (segurar o + não é "ver a carta").
      if (!row || quem.closest(".tile-btn, a")) return;
      const alvo = row.querySelector("[data-hover-thumb]");
      const url = alvo && alvo.dataset.hoverThumb;
      if (!url) return;
      pressRow = row;
      pressX = ev.touches[0].clientX;
      pressY = ev.touches[0].clientY;
      pressTimer = setTimeout(() => {
        pressTimer = 0;
        pressAtivo = true;
        row.classList.add("is-pressing");
        const el = hoverThumbShow(url, true);
        el.style.top = "";
        el.style.left = "";
        vibrar(10); // o long-press "pegou" (ver vibrar())
      }, LONG_PRESS_MS);
    }, { passive: true });
    document.addEventListener("touchmove", (ev) => {
      if (!pressRow) return;
      const t0 = ev.touches[0];
      if (!t0) return;
      // Virou rolagem: desiste do toque longo. Se a miniatura já está na tela,
      // some junto (o dedo saiu da linha).
      if (Math.abs(t0.clientX - pressX) > LONG_PRESS_TOLERANCIA || Math.abs(t0.clientY - pressY) > LONG_PRESS_TOLERANCIA) pressReset();
    }, { passive: true });
    document.addEventListener("touchend", (ev) => {
      // Soltar depois de "segurar" NÃO pode virar clique: o nome da linha abre
      // o card, e a pessoa só queria espiar. O preventDefault no touchend
      // cancela o click sintetizado (e o mouseover emulado que viria com ele).
      if (pressAtivo && ev.cancelable) ev.preventDefault();
      pressReset();
    });
    document.addEventListener("touchcancel", pressReset);
    // Android dispara contextmenu no toque longo; sobre a linha compacta a
    // miniatura é a resposta, não o menu do navegador.
    document.addEventListener("contextmenu", (ev) => {
      if (pressRow || pressAtivo) ev.preventDefault();
    });
    // Rolagem/troca de página com o dedo parado (raro, mas acontece com o
    // scroll por inércia): esconde pra não ficar uma carta presa na tela.
    document.addEventListener("scroll", () => { if (pressAtivo) pressReset(); }, { passive: true, capture: true });
  }

  function initListTileMenu() {
    document.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-list-card-id]");
      if (btn) {
        ev.preventDefault();
        ev.stopPropagation();
        // Segundo clique no mesmo botão fecha (é um toggle, como todo popover).
        if (listMenuEl && listMenuEl.dataset.anchorId === btn.dataset.listCardId + "|" + (btn.dataset.listVariant || "")) {
          closeListMenu();
          return;
        }
        openListMenu(btn, btn.dataset.listCardId, btn.dataset.listVariant || null, { sheet: !!btn.closest("#cardPreviewModal") });
        if (listMenuEl) listMenuEl.dataset.anchorId = btn.dataset.listCardId + "|" + (btn.dataset.listVariant || "");
        return;
      }
      if (listMenuEl && !ev.target.closest(".list-menu")) closeListMenu();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape" || !listMenuEl) return;
      // Folha aberta por cima do popup do card: o Esc fecha SÓ a folha. Este
      // listener corre antes do do popup (registrado no boot do shared), então
      // segura a propagação aqui — senão o mesmo Esc fechava os dois.
      const folha = listMenuEl.classList.contains("list-menu-sheet");
      closeListMenu();
      if (folha) ev.stopImmediatePropagation();
    });
  }

  // Tira UMA cópia. Prefere tirar da condição PADRÃO (NM), que é a que o +
  // adiciona; se não houver NM, tira da última condição da lista (quem tem só
  // cartas jogadas também precisa desfazer). Devolve true se mexeu. Usado pelo
  // − do tile, pelo − rápido do modal e pelo − do menu de versões.
  function removeOneCopy(store, cardId, variant) {
    const breakdown = store.conditionBreakdown(cardId, variant);
    if (!breakdown.length) return false;
    const alvo = breakdown.find((x) => x.condition === DEFAULT_CONDITION) || breakdown[breakdown.length - 1];
    store.add(cardId, variant, alvo.condition, -1);
    return true;
  }

  // Move UMA cópia de uma variante entre dois ids da MESMA carta em idiomas
  // diferentes (30th-151 <-> 30th-151-pt). A cópia leva a condição junto — a
  // mesma escolha do removeOneCopy (NM primeiro, senão a pior) — e a variante.
  // Um passo por clique de propósito: quem tem 3 EN + 3 PT da mesma carta
  // chega lá movendo uma a uma, sem um seletor "tudo pra PT" que apagaria a
  // mistura (pedido de 24/09/2026).
  function moveOneCopy(store, fromId, toId, variant) {
    const breakdown = store.conditionBreakdown(fromId, variant);
    if (!breakdown.length || fromId === toId) return false;
    const alvo = breakdown.find((x) => x.condition === DEFAULT_CONDITION) || breakdown[breakdown.length - 1];
    store.add(fromId, variant, alvo.condition, -1);
    store.add(toId, variant, alvo.condition, 1);
    return true;
  }

  // Clique no − do tile: tira UMA cópia (ver removeOneCopy).
  function handleRemoveOneTileClick(event, store) {
    const button = event.target.closest("[data-minus-card-id]");
    if (!button) return false;
    return removeOneCopy(store, button.dataset.minusCardId, button.dataset.minusVariant);
  }

  // Trata o clique no botão +/✓ de um tile (liga/desliga a variante; default NM).
  // Com wishlist, ao passar a ter a carta ela sai da lista de desejos ("comprei!").
  function handleOwnedTileClick(event, store, wishlist) {
    const button = event.target.closest("[data-own-card-id]");
    if (!button) return false;
    const cardId = button.dataset.ownCardId;
    const variant = button.dataset.ownVariant;
    store.toggleVariant(cardId, variant);
    if (wishlist && store.variantTotal(cardId, variant) > 0) {
      wishlist.remove(cardId, variant);
    }
    return true;
  }

  // Quick-add (página de busca): cada clique soma +1 NM da variante (nunca
  // remove — a remoção é na coleção/no preview). Retorna o botão clicado pra
  // dar o feedback visual, ou null se o clique não foi num botão de posse.
  function handleAddTileClick(event, store, wishlist) {
    const button = event.target.closest("[data-own-card-id]");
    if (!button) return null;
    const cardId = button.dataset.ownCardId;
    const variant = button.dataset.ownVariant;
    store.add(cardId, variant, DEFAULT_CONDITION, 1);
    if (wishlist && store.variantTotal(cardId, variant) > 0) wishlist.remove(cardId, variant);
    return button;
  }

  // Pisca o botão em "✓ Adicionada!" por 2s e depois volta ao "+", deixando o
  // badge ×N atualizado — assim dá pra clicar de novo e somar mais uma cópia.
  function flashTileAdded(button, store) {
    const variant = button.dataset.ownVariant;
    const qty = store.variantTotal(button.dataset.ownCardId, variant);
    const badge = qty > 0 ? `<span class="tile-qty">×${qty}</span>` : "";
    button.classList.add("added");
    vibrar(10); // toque curto: a carta entrou (ver vibrar())
    button.setAttribute("title", t("tile.added"));
    button.innerHTML = `${TILE_ICONS.check}${badge}`;
    clearTimeout(button._flashTimer);
    button._flashTimer = window.setTimeout(() => {
      button.classList.remove("added");
      const now = store.variantTotal(button.dataset.ownCardId, variant);
      // Devolve a legenda do botão (era removeAttribute, de quando o + não
      // tinha title nenhum — hoje isso apagaria a legenda de vez).
      button.setAttribute("title", now > 0 ? t("tile.addAnother") : t("tile.add"));
      button.innerHTML = `${TILE_ICONS.plus}${now > 0 ? `<span class="tile-qty">×${now}</span>` : ""}`;
    }, 2000);
  }

  // Trata o clique no botão de coração de um tile (liga/desliga "Eu quero").
  function handleWantTileClick(event, wishlist) {
    const button = event.target.closest("[data-want-card-id]");
    if (!button || !wishlist) return false;
    wishlist.toggle(button.dataset.wantCardId, button.dataset.wantVariant);
    return true;
  }

  // Trata cliques nos steppers de condição. Retorna true se o evento foi consumido.
  function handleQuantityClick(event, store) {
    const button = event.target.closest("[data-qty-action]");
    if (!button || button.disabled) return false;
    const delta = button.dataset.qtyAction === "inc" ? 1 : -1;
    store.add(button.dataset.qtyCardId, button.dataset.qtyVariant, button.dataset.qtyCondition || DEFAULT_CONDITION, delta);
    return true;
  }


  // Espera o catálogo do jogo (window.TCG_*) terminar de carregar. O game.js
  // injeta os scripts em runtime e resolve window.SLEEVU.catalogReady — sem isto
  // os globais ainda não existem. Fallback p/ páginas sem game.js (ex.: login).
  // Tabela de preços SOB DEMANDA. Saiu do data-catalog (onde o game.js a baixava
  // no boot de 9 páginas) porque ela só é lida quando algum VALOR é desenhado —
  // e valor só aparece depois de as cartas chegarem. O monólito tem 306KB
  // brotli / 1,4MB decodificados no Pokémon; desde os chunks de preço (`pc` no
  // manifest — ver fetchSetChunks) ele nem é baixado em produção: os preços
  // chegam por set, junto das cartas.
  // Enganchada no awaitCatalog, que é o ponto de espera de TODOS os carregadores
  // (loadCatalog, loadCatalogForCardIds, loadIndexesOnly): quem espera cartas
  // passa a esperar as duas coisas juntas, então nenhum consumidor muda — o
  // window.TCG_PRICING continua pronto quando o catálogo fica pronto.
  // Ganho concreto: no Explorar o catálogo virou sob intenção, e o preço foi
  // junto — quem abre e sai não baixa mais nem um nem outro.
  let pricingPromise = null;
  function loadPricing() {
    if (!pricingPromise) {
      const sleevu = window.SLEEVU || {};
      // Hub não tem dataDir; e se alguém já carregou a tabela, não repete.
      if (!sleevu.dataDir || window.TCG_PRICING) pricingPromise = Promise.resolve();
      else {
        // Espera o manifest (catalogReady) ANTES de decidir: com `pc` no
        // manifest, os preços viajam POR SET junto dos chunks de carta
        // (fetchSetChunks) e o monólito nem é pedido — a tabela nasce vazia e
        // vai enchendo com o que a tela realmente carrega. Sem a flag (dev, ou
        // produção antiga), o monólito de sempre.
        pricingPromise = Promise.resolve(sleevu.catalogReady).then(() => {
          if (sleevu.manifest && window.TCG_MANIFEST && window.TCG_MANIFEST.pc) {
            window.TCG_PRICING = window.TCG_PRICING || {};
            return;
          }
          return injectScript(sleevu.dataDir + (sleevu.manifest ? "pricing.generated.js" : "pricing.js"));
        });
      }
    }
    return pricingPromise;
  }

  function awaitCatalog() {
    const ready = (window.SLEEVU && window.SLEEVU.catalogReady) || Promise.resolve();
    return Promise.all([ready, loadPricing()]).then((r) => {
      // O teto do game.js soltou o catalogReady sem o manifest (conexão que
      // pendurou): erro com saída na tela de quem chamou, não "nenhuma carta".
      if (window.SLEEVU && window.SLEEVU.catalogoAtrasado && !window.TCG_MANIFEST && !window.TCG_CARDS) throw new Error("catálogo não chegou");
      return r;
    });
  }

  // `cardLang` opcional ("all" ou um idioma): no modo manifest baixa só os
  // chunks daquele idioma (corta o download — ex.: PT ~14k em vez de 48k);
  // no modo local filtra a amostra já carregada.
  async function loadCatalog(cardLang) {
    return withPageLoading(loadCatalogInner(cardLang));
  }
  async function loadCatalogInner(cardLang) {
    await awaitCatalog();
    const lang = cardLang || "all";
    // Normalizado: pedir "zh" carrega zh-cn E zh-tw (Chinês único do site).
    const matches = (value) => lang === "all" || normalizeCardLanguage(value) === normalizeCardLanguage(lang);

    if (Array.isArray(window.TCG_CARDS) && window.TCG_CARDS.length) {
      const cards = window.TCG_CARDS.filter((card) => matches(card.language));
      return { cards, indexes: window.TCG_INDEXES || null, manifest: window.TCG_MANIFEST || null };
    }

    const manifest = window.TCG_MANIFEST;
    if (manifest && Array.isArray(manifest.sets)) {
      const sets = manifest.sets.filter((set) => matches(set.language));
      const cards = await fetchSetChunks(sets);
      return { cards, indexes: window.TCG_INDEXES || null, manifest };
    }

    return { cards: [], indexes: null, manifest: null };
  }

  // Carga direcionada: baixa apenas os chunks dos sets que contêm os cardIds
  // informados (em vez do catálogo inteiro). Usada pela Coleção — que só precisa
  // das cartas que você tem. No modo local (amostra em window.TCG_CARDS) ou sem
  // manifest, cai no loadCatalog normal.
  async function loadCatalogForCardIds(cardIds) {
    await awaitCatalog();
    if (Array.isArray(window.TCG_CARDS) && window.TCG_CARDS.length) {
      return loadCatalog();
    }
    const manifest = window.TCG_MANIFEST;
    if (!manifest || !Array.isArray(manifest.sets)) return loadCatalog();
    const setIds = manifest.sets.map((set) => set.id);
    const setIdSet = new Set(setIds);
    const needed = new Set();
    const unresolved = [];
    (cardIds || []).forEach((id) => {
      const setId = setIdForCard(id, setIds);
      if (setId && setIdSet.has(setId)) needed.add(setId);
      else unresolved.push(id);
    });
    // Ids cujo prefixo NÃO é o setId (One Piece: op-<produtoId>): resolve pelo
    // índice name->cardIds (indexes.generated.js, que o game.js já carregou) e
    // casa o nome do set com as entradas do manifest.
    if (unresolved.length && window.TCG_INDEXES && Array.isArray(window.TCG_INDEXES.sets)) {
      const want = new Set(unresolved);
      const byName = new Map();
      manifest.sets.forEach((set) => {
        if (!byName.has(set.name)) byName.set(set.name, []);
        byName.get(set.name).push(set.id);
      });
      window.TCG_INDEXES.sets.forEach((ix) => {
        if (!(ix.cardIds || []).some((id) => want.has(id))) return;
        (byName.get(ix.name) || []).forEach((sid) => needed.add(sid));
      });
    }
    const sets = manifest.sets.filter((set) => needed.has(set.id));
    const cards = await fetchSetChunks(sets);
    return { cards, indexes: window.TCG_INDEXES || null, manifest };
  }

  // Catálogo só com índices (sem baixar os chunks de carta). A Pokédex roda
  // com isto — espécies, contadores e progresso saem dos índices + coleção,
  // sem o custo de baixar dezenas de MB de cartas. No modo local o
  // window.TCG_CARDS (amostra pequena) já está presente e é reaproveitado.
  // Baixa UMA fatia de índice sob demanda. O game.js só carrega as declaradas
  // no data-catalog da página, e há fatia que só faz falta em certas condições:
  // a lista de Sets precisa do índice nome→cardIds APENAS pra contar quantas
  // cartas suas estão em cada set — quem não tem coleção no jogo não paga o
  // download (1,3 MB no Magic, 0,7 MB no Pokémon). Falha vira null: o chamador
  // segue sem o índice, como se a fatia não existisse.
  const indexSlicePromises = new Map();
  function loadIndexSlice(key) {
    if (window.TCG_INDEXES && window.TCG_INDEXES[key]) return Promise.resolve(window.TCG_INDEXES[key]);
    if (indexSlicePromises.has(key)) return indexSlicePromises.get(key);
    const sleevu = window.SLEEVU || {};
    if (!sleevu.dataDir) return Promise.resolve(null);
    const file = `indexes-${key}${sleevu.manifest ? ".generated" : ""}.json`;
    const promise = fetch(sleevu.dataDir + file)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!data) return null;
        window.TCG_INDEXES = window.TCG_INDEXES || {};
        window.TCG_INDEXES[key] = data;
        return data;
      })
      .catch(() => null);
    indexSlicePromises.set(key, promise);
    return promise;
  }

  async function loadIndexesOnly() {
    await awaitCatalog();
    return {
      cards: Array.isArray(window.TCG_CARDS) ? window.TCG_CARDS : [],
      indexes: window.TCG_INDEXES || null,
      manifest: window.TCG_MANIFEST || null
    };
  }

  // ── Carga MULTI-JOGO (Coleção/Wishlist/Binders unificadas) ─────────────────
  // O catálogo é single-game: game.js carrega só o jogo da sessão nos globals
  // window.TCG_*. Pra ver os dois jogos numa página só, carregamos o catálogo de
  // CADA jogo (das cartas que você tem), marcando card.game, e unimos as tabelas
  // de preço de referência (os cardIds não colidem entre jogos).
  // Um slug por jogo, na ordem das páginas multi-jogo. O catálogo mora em
  // data/<slug>/ (o Pokémon, o primeiro, direto em data/): derivar o dataDir
  // em vez de repeti-lo economiza bytes do núcleo, que está no teto
  // (2026-11-11, pra caber o gw).
  const DATA_GAMES = [
    "pokemon",
    "lorcana",
    "onepiece",
    "magic",
    "fab",
    "gundam",
    "swu",
    "cyberpunk",
    "sorcery",
    "dbfw",
    "dbs",
    "ygo",
    "digimon",
    "riftbound",
    "unionarena",
    "narutocg",
    "naruto",
    "hxh",
    "dbc",
    "dbsb",
    "dbva",
    "dbbw",
    "dbz",
    "wow",
    "lotr",
    "harrypotter",
    "weiss",
    "godzilla",
    "palworld",
    "fftcg",
    "grandarchive",
    "hololive",
    "shadowverse",
    "vanguard",
    "duelmasters",
    "narutomythos",
    "narutokayou",
    "herorush",
    "ikorr",
    "mbc",
    "cdm",
    "gcd",
    "gw",
    "seiya",
    "seiyatc",
    "seiyacr",
    "pcd",
    "pcda",
    "narutoboruto",
    "narutotc",
    "fma"
  ].map((game) => ({ game, dataDir: game === "pokemon" ? "data/" : `data/${game}/` }));
  // Slugs e cor de cada jogo, num lugar só (adicionar um jogo = 1 entrada aqui
  // + 1 no game.js + labels no i18n; as páginas iteram em vez de hardcodear).
  const GAME_SLUGS = DATA_GAMES.map((d) => d.game);
  // Cor de cada marca. Escolhidas pelo Fernando; os tons exatos foram calibrados
  // em dois eixos antes de entrar:
  //   1. CONTRASTE — o textOnColor abaixo escolhe preto ou branco pelo maior
  //      contraste real; todas passam em AA (≥4.5:1) com a cor escolhida.
  //   2. DISTINÇÃO — as etiquetas aparecem lado a lado na galeria e nos filtros,
  //      então cores muito próximas se confundem. O ouro do Riftbound começou em
  //      #b8860b e virou #a67c00: a 46 de distância RGB ele empatava com o
  //      amarelo do One Piece; a 65 dá pra diferenciar de relance.
  // Pokémon × Naruto ficam a 54 (vermelho × laranja) — herdado e mantido a
  // pedido; os dois nunca aparecem no mesmo filtro por acaso, mas fica o registro.
  //   3. MESMA IP = MESMA COR (Fernando, 14/11/2026): jogo da mesma franquia
  //      usa a cor do jogo moderno dela (Dragon Ball = a do Fusion World,
  //      Naruto = a do Naruto Card Game, Gundam = a do Gundam Card Game), e os
  //      vintage de uma marca sem jogo moderno dividem uma cor só (Saint Seiya =
  //      a do Carddass). A régua de 65
  //      vale ENTRE franquias; dentro da mesma, a cor é a mesma de propósito.
  //      Crossover (Carddass Masters, Miracle Battle) e jogo de várias IPs
  //      (Weiß, Union Arena) seguem com cor própria.
  const GAME_COLOR = {
    pokemon: "#e23030",    // vermelho
    lorcana: "#3f3d96",    // roxo
    onepiece: "#d9a400",   // amarelo
    magic: "#7a4a2b",      // marrom (o couro do verso da carta)
    fab: "#a34a5e",        // vinho claro
    gundam: "#2563eb",     // azul (o tom que era do Magic)
    swu: "#000000",        // preto, texto branco (pedido do Fernando, 30/09/2026)
    cyberpunk: "#fcee0a",  // amarelo da marca (o do logo oficial); 17:1 com preto, a 82 do One Piece
    sorcery: "#c9a66b",    // pergaminho (a moldura das cartas); 9.2:1 com preto, a 82 do DBFW
    dbfw: "#9aa3ae",       // prata
    dbs: "#9aa3ae", // = dbfw: mesma IP (Dragon Ball), mesma cor
    ygo: "#7c3aed",        // roxo-violeta
    digimon: "#123f6d",    // azul escuro
    riftbound: "#a67c00",  // ouro
    unionarena: "#0891b2", // ciano
    naruto: "#f65400", // = narutocg: mesma IP (Naruto), mesma cor
    narutocg: "#f65400",   // o laranja do naruto mais saturado (pedido do Fernando, 2026-11-11): 6.2:1 com preto; a 17 do naruto, abaixo da régua de 65 DE PROPÓSITO (é a mesma marca)
    hxh: "#15803d",        // verde
    dbc: "#9aa3ae", // = dbfw: mesma IP (Dragon Ball), mesma cor
    dbsb: "#9aa3ae", // = dbfw: mesma IP (Dragon Ball), mesma cor
    dbva: "#9aa3ae", // = dbfw: mesma IP (Dragon Ball), mesma cor
    dbbw: "#9aa3ae", // = dbfw: mesma IP (Dragon Ball), mesma cor
    dbz: "#9aa3ae", // = dbfw: mesma IP (Dragon Ball), mesma cor
    wow: "#00aeff",        // azul da Blizzard; 8.5:1 com preto, a 83 do Union Arena (os azuis estão cheios)
    lotr: "#4d7c0f"  ,      // verde-musgo (pedido do Fernando: "algum tom de verde"); 5.0:1 com branco, a 73 do verde do HxH
    weiss: "#ffffff",      // branco ("Weiß"; o preto é do Star Wars); 21:1 com preto, a 159 do prata do DBFW
    palworld: "#81ad4c",   // verde do site oficial (en.palworld-official-cardgame.com); 8.0:1 com preto, a 66 do Godzilla e a 79 do Sorcery. O ouro do logo (#ceaf73) ficava a 13 do Sorcery (definida em 14/11/2026)
    fftcg: "#a5d8ff",      // azul-cristal (os cristais do Final Fantasy); 13.9:1 com preto, a 84 do Shadowverse e a 88 do Grand Archive. Era #93c5fd, que ficou a 60 do Shadowverse quando ele entrou (definida em 14/11/2026)
    grandarchive: "#f0abfc", // lilás (definida em 14/11/2026): o logo oficial é branco e não dá cor; 11.9:1 com preto, a 85 do branco do Weiß e a 88 do azul do Final Fantasy
    hololive: "#38d6f5",   // ciano: o azul-céu da marca hololive (definida em 14/11/2026); 12.1:1 com preto, a 70 do WoW, o vizinho mais próximo
    shadowverse: "#818cf8", // índigo claro (confirmada pelo Fernando, 2026-11-14): o ciano do logo já é do hololive e do WoW; 7.0:1 com preto, a 60 do Final Fantasy e a 83 do Yu-Gi-Oh!
    narutomythos: "#f65400", // = narutocg: mesma IP (Naruto), mesma cor
    narutokayou: "#f65400", // = narutocg: mesma IP (Naruto), mesma cor
    ikorr: "#70f0c8",      // menta (proposta, 2026-11-22): a Upper Deck não tem cor de marca no jogo; 15.0:1 com preto, a 73 do vizinho mais próximo contando também os accents do styles.css (o verde #4ade80 é o do Hunter × Hunter no escuro)
    herorush: "#b0003a",   // carmim: o vermelho da Marvel (#ec1d24) fica a 25 do Pokémon; 7.2:1 com branco, a 70 do Pokémon e a 83 do Flesh and Blood e do Harry Potter (proposta, 2026-11-19)
    duelmasters: "#fde68a", // ouro-claro, o amarelo do logo; 16.9:1 com preto, a 88 do Sorcery, o vizinho mais próximo (definida em 14/11/2026)
    vanguard: "#ff5a7a",   // coral: o vermelho do logo, clareado pra não colar no Pokémon (#e23030); 7.0:1 com preto, a 84 do Miracle Battle e a 90 do Pokémon (definida em 14/11/2026)
    godzilla: "#5e7c68",   // verde-chumbo, a pele do Godzilla (o vermelho #e60012 do logo fica a 57 do Pokémon); 4.6:1 com branco, a 66 do Palworld e a 84 do Magic (definida em 14/11/2026)
    harrypotter: "#740001", // escarlate da Grifinória; 12:1 com branco, a 85 do Magic (o vizinho mais próximo)
    mbc: "#fb923c",        // pêssego (o laranja-dourado do logo); 9.3:1 com preto, a 71 do One Piece e a 77 do Naruto
    cdm: "#a21caf",        // fúcsia; 6.3:1 com branco, a 79 do Yu-Gi-Oh! e a 81 do DBC (proposta, 2026-11-09)
    gcd: "#2563eb", // = gundam: mesma IP (Gundam), mesma cor
    narutoboruto: "#f65400", // = narutocg: mesma IP (Naruto), mesma cor
    narutotc: "#f65400", // = narutocg: mesma IP (Naruto), mesma cor
    gw: "#2563eb", // = gundam: mesma IP (Gundam), mesma cor
    seiya: "#4400cc",      // violeta-índigo (o cosmo de Athena; o lilás é do Grand Archive); 9.9:1 com branco, a 82 do Lorcana (proposta, 2026-11-13)
    seiyatc: "#4400cc", // = seiya: mesma IP (Saint Seiya), mesma cor
    seiyacr: "#4400cc", // = seiya: mesma IP (Saint Seiya), mesma cor
    fma: "#b03000",        // vermelho-tijolo, o casaco do Edward (o vermelho puro fica colado no Pokémon); 6.4:1 com branco, a 69 do Pokémon e a 74 do Magic (aprovada pelo Fernando, 2026-11-22)
    pcd: "#e23030", // = pokemon: mesma IP (Pokémon), mesma cor
    pcda: "#e23030" // = pokemon: mesma IP (Pokémon), mesma cor
  };
  // Preto ou branco sobre a cor do jogo — o que der MAIOR contraste de verdade
  // (fórmula WCAG), não um limiar de luminância chutado: com limiar fixo o
  // amarelo do One Piece (#d9a400) ficava com texto branco a 2.3:1, ilegível.
  function relLuminance(hex) {
    const h = String(hex || "").replace("#", "");
    if (h.length !== 6) return 0;
    const ch = (i) => {
      const v = parseInt(h.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * ch(0) + 0.7152 * ch(2) + 0.0722 * ch(4);
  }
  function textOnColor(hex) {
    const L = relLuminance(hex);
    const vsWhite = 1.05 / (L + 0.05);   // contraste com #fff
    const vsBlack = (L + 0.05) / 0.05;   // contraste com preto
    // Preto PURO (não o quase-preto do tema): com #0a0c10 o vermelho do Pokémon
    // parava em 4.47; com #000 todos os jogos passam de 4.5 (AA).
    return vsBlack >= vsWhite ? "#000000" : "#ffffff";
  }
  // Etiqueta do jogo: retângulo PREENCHIDO na cor do jogo (mesmo idioma visual
  // dos cards da Coleção). Substitui o "pontinho + texto", que perdia a cor de
  // vista em listas densas.
  function gameTagHtml(game, extraClass) {
    const g = normalizeGame(game);
    const bg = GAME_COLOR[g] || GAME_COLOR.pokemon;
    return `<span class="game-tag${extraClass ? " " + escapeAttribute(extraClass) : ""}" style="--gt:${escapeAttribute(bg)};--gt-fg:${textOnColor(bg)}">${escapeHtml(gameLabel(g))}</span>`;
  }
  // Rótulo curto do jogo (chips, filtros, resumos). UM lugar só: as telas chamam
  // shared.gameLabel em vez de repetir o mesmo ternário em cada página — assim
  // um jogo novo aparece rotulado em todas elas de uma vez.
  // A chave i18n é "filter.game" + o slug com a inicial maiúscula
  // (filter.gameLorcana, filter.gamePalworld); só os três de nome composto
  // fogem da regra. Até 2026-11-11 era um mapa com as 28 chaves escritas por
  // extenso, e o Palworld não cabia no teto do núcleo (scripts/check-size.mjs)
  // depois do Godzilla: derivar tirou ~150 B gz e um ponto do registro de
  // jogo. Jogo fora do registro (o hub) segue caindo no rótulo do Pokémon; o
  // registro é olhado PRIMEIRO, senão "toString" achava a função do protótipo
  // do mapa (o mapa antigo tinha esse furo). tests/rotulo-jogo.test.mjs trava
  // a chave de todo jogo nos três idiomas.
  const GAME_LABEL_KEY = { onepiece: "filter.gameOnePiece", unionarena: "filter.gameUnionArena", harrypotter: "filter.gameHarryPotter" };
  function gameLabel(g) {
    return t(GAME_SLUGS.includes(g) ? GAME_LABEL_KEY[g] || "filter.game" + g[0].toUpperCase() + g.slice(1) : "filter.gamePokemon");
  }
  // Nomes em inglês dos sets vintage e japoneses (VINTAGE_SET_EN, JA_SET_EN e
  // JA_SERIE_EN): moram em src/nomes-sets.js desde 2026-10-08, carregado só
  // pelas telas que mostram nome de set traduzido. Lidos na hora da chamada;
  // sem o arquivo, vale o nome original do catálogo.
  const nomesDeSet = () => window.SLEEVU_NOMES_SETS || {};

  // Nome de EXIBIÇÃO do set. Os vintages japoneses (Naruto 2003-06, Miracle
  // Battle de One Piece/HxH) só existem com nome em japonês — nunca tiveram
  // lançamento ocidental, então não há nome oficial em outra língua. Na lista de
  // sets isso virava uma parede de kanji ilegível pra quase todo mundo. O mesmo
  // vale pro catálogo japonês do Pokémon (JA_SET_EN, em src/nomes-sets.js).
  // Regra: a LISTA mostra a tradução em inglês; o nome ORIGINAL aparece só ao
  // abrir o set. Inglês inclusive no pt-BR de propósito — é o nome pelo qual a
  // comunidade conhece esses sets, e traduzir de novo pro português criaria um
  // terceiro nome que não existe em lugar nenhum.
  // O `name` do catálogo (original) segue sendo a CHAVE de link/busca; só a
  // apresentação muda.
  function setEnName(setId, language) {
    const n = nomesDeSet();
    return (n.vintage || {})[setId] || (language === "ja" ? (n.ja || {})[setId] : "") || "";
  }
  function setDisplayName(setId, name, language) {
    return setEnName(setId, language) || name || "";
  }
  // O original só quando difere do que está sendo exibido (senão repetiria).
  // `original`: o nome de origem que o catálogo guarda quando o set já vem
  // TRADUZIDO no build (setJp do Naruto vintage, 14/11/2026) — aí o `name` é o
  // inglês e o japonês só existe nesse campo.
  function setOriginalName(setId, name, language, original) {
    const exibido = setDisplayName(setId, name, language);
    if (original && original !== exibido) return original;
    const en = setEnName(setId, language);
    return en && name && en !== name ? name : "";
  }
  function setSerieDisplayName(serieName, language) {
    return (language === "ja" && (nomesDeSet().serieJa || {})[serieName]) || serieName || "";
  }

  // Jogos por MARCA: cada IP pode ter várias LINHAS de jogo (o principal e os
  // vintage). A NAVEGAÇÃO do Explorar trata cada linha como um jogo próprio
  // (?line= define o escopo; sem line = só o jogo principal, excluindo as
  // linhas). A CONTA (Coleção/Portfólio/Wishlist) soma tudo pela marca — sem
  // filtro por linha lá, por decisão de produto.
  // Rótulo de um token de tratamento: traduzido quando conhecido; senão o
  // próprio token com a primeira letra maiúscula (surgefoil -> "Surgefoil").
  // Tokens de `treat` que NÃO são tratamento visual: moldura (legendary),
  // marca de linha do set (universesbeyond) e marcas de evento/produto. Ver o
  // comentário da faceta `treat` pra medição que motivou cada um.
  const TREAT_NOISE = new Set([
    "legendary", "universesbeyond", "bundle", "playpromo", "storechampionship",
    "tourney", "convention", "gameday", "judgegift", "league", "openhouse", "draftweekend"
  ]);
  function treatLabel(token) {
    const chave = `mtg.treat.${token}`;
    const traduzido = t(chave);
    return traduzido === chave ? token.charAt(0).toUpperCase() + token.slice(1) : traduzido;
  }

  // `label` é o nome do jogo no registro dos endereços (o `nome` do
  // functions/_lib/jogos.js; tests/games-url.test.mjs trava): desde 2026-09-30
  // cada linha é jogo próprio em /games/<url>, e o h1 e a trilha que o JS
  // monta têm que dizer o mesmo que a borda ("Naruto Data Carddass", não
  // "Data Carddass (arcade)", que tirava o Naruto do h1; 2026-12-03).
  const GAME_LINES = {
    onepiece: {
      "opcd": { prefix: "opcd-", label: "One Piece Carddass Hyper Battle" },
      "op2002": { prefix: "op2002-", label: "One Piece Card Game (2002)" }
    },
    // O Miracle Battle era linha aqui, no Naruto e no HxH até 2026-10-01; virou
    // o jogo mbc (as sete séries do crossover num jogo só).
    naruto: {
      // Data Carddass é o ARCADE da Bandai (a máquina lê o código de barras da
      // carta), e o do Naruto teve quatro títulos em sequência, de 2005 a 2010:
      // Narutimate Card Battle (DN), Mission (NM), Formation (NF) e Cross (NX).
      // Cada título é um jogo próprio (máquina, regras e numeração novas), mas o
      // arcade é um só — então é UMA linha, com uma seção por título na página
      // de Sets (groupNarutoDataCarddass no app.js), como as eras de um jogo.
      // Até 2026-09-30 Formation e Cross eram linhas à parte (nrt-nf/nrt-nx), e
      // o tile "Data Carddass" do hub parecia ser só dos dois primeiros. As
      // cartas não trocaram de id, por isso a linha tem três prefixos.
      "nrt-dc": { prefixes: ["nrt-dc-", "nrt-nf-", "nrt-nx-"], label: "Naruto Data Carddass" },
      // O CCG americano (Bandai USA, 2006–2013) — o jogo EN, linha vintage.
      "nrt-ccg": { prefix: "nrt-ccg-", label: "Naruto Collectible Card Game" },
      // O jogo de mesa japonês do Shippuden (2007–2008), sucessor do de 2002:
      // outro jogo (regras e numeração 忍伝/術伝/作伝 novas), então linha própria.
      // Rótulo sem os anos, como o do gcd: com eles o shared.js passava 2 bytes
      // gz do teto (2026-11-10). Os anos estão no "Sobre" da tela.
      "nrt-scg": { prefix: "nrt-scg-", label: "Naruto Shippuden Card Game" }
      // O NARUTO CARD GAME de 2027 foi a linha nrt-ncg daqui até 2026-11-11 e
      // virou o jogo narutocg.
    }
  };
  // ── Vintage: filtro AGNÓSTICO de jogo ──────────────────────────────────────
  // "Vintage" não é um jogo — é um corte que atravessa as marcas: as linhas
  // antigas (a flag `vintage` do cards.js) e, no Pokémon, tudo que saiu até
  // 2008 (fim de Diamond & Pearl), japonês incluído. A flag só existe no
  // catálogo estático; a borda (D1, loadOwnedFast/searchApi) não a carrega —
  // por isso a regra também lê o PREFIXO do id, que as duas fontes têm em
  // comum (mesma família de prefixos do GAME_LINES acima).
  const VINTAGE_FILTER = "vintage";
  const VINTAGE_COLOR = "#8b6b43"; // sépia de papel velho: não é a cor de marca nenhuma
  const VINTAGE_POKEMON_UNTIL = "2008-12-31";
  const VINTAGE_ID_PREFIX = {
    onepiece: ["opcd-", "op2002-"],           // Carddass 1999–2002, OPCG 2002–05
    hxh: ["hxh-"],                            // Hyper Battle 1999–2001: tudo vintage
    dbc: ["dbc-"],                            // Carddass 1988–1997: o jogo inteiro é vintage
    dbsb: ["dbc-sb"], dbva: ["dbc-va"], dbbw: ["dbc-bw"], // séries do dbc até 2026-11-13: os ids ficaram
    mbc: ["mb-", "op-mb-", "nrt-mb-", "hxh-mb-"], // Miracle Battle 2009–2014: idem (os 3 últimos são os ids de antes de virar jogo)
    wow: ["wow-"],                            // WoW TCG 2006–2013: idem (e é o único vintage com preço)
    lotr: ["lotr-"],                          // Decipher 2001–2007: idem
    dbz: ["dbz-"],                            // Score 2000–2006: idem
    cdm: ["cdm-"],                            // Bandai 1996–2009: idem
    gcd: ["gcd-"],                            // Bandai 1988–1997: idem
    narutoboruto: ["nb-"],                    // Bandai 2019–2020 (Chrono Clash System): idem
    narutotc: ["ntc-"],                       // Amada/Ensky 2004–2005 (cartas de coleção): idem
    gw: ["gw-"],                              // Bandai 1999–2011: idem
    seiya: ["ss-"],                           // Bandai 1988–2023: idem
    seiyatc: ["sstc-"],                       // Amada 2000–2003: idem
    seiyacr: ["sscr-"],                       // Bandai 2012–2014: idem
    fma: ["fma-"],                            // Bandai 2004–2005: idem
    pcd: ["pcd-"],                            // Bandai 1996–1997: idem
    pcda: ["pcda-"],                          // Bandai 1998–1999: idem
    harrypotter: ["hp-"],                     // Wizards 2001–2002: idem
    naruto: ["nrt-"]                          // Bandai 2003–2013: idem (o NARUTO CARD GAME de 2027, nrt-ncg-, é o jogo narutocg)
  };
  function isVintageCard(card) {
    if (!card) return false;
    if (card.vintage === true) return true;
    const game = card.game || currentGame();
    if (game === "pokemon") {
      const d = String(card.setReleaseDate || "");
      return d.length >= 4 && d.slice(0, 10) <= VINTAGE_POKEMON_UNTIL;
    }
    const id = String(card.id || "");
    const pre = VINTAGE_ID_PREFIX[game];
    return !!pre && pre.some((p) => id.indexOf(p) === 0);
  }
  // Filtro de jogo que também entende "all" e "vintage". Coleção, Hub e
  // Explorar filtram por aqui pra não divergirem sobre o que é vintage.
  function cardMatchesGameFilter(card, filter) {
    if (!filter || filter === "all") return true;
    if (filter === VINTAGE_FILTER) return isVintageCard(card);
    return !!card && card.game === filter;
  }

  // Linhas que viraram SEÇÃO de outra: o ?line= antigo (favorito, link
  // compartilhado) continua abrindo, já na linha nova.
  const LINE_ALIASES = { "nrt-nf": "nrt-dc", "nrt-nx": "nrt-dc" };
  function lineParamOf() {
    // A linha pode vir do endereço (/games/naruto-data-carddass): o game.js a
    // resolve no <head> e deixa em SLEEVU.line. Senão, o ?line= de sempre.
    let line = (window.SLEEVU || {}).line || "";
    try { line = line || new URLSearchParams(window.location.search).get("line") || ""; } catch (e) { /* sem linha */ }
    return LINE_ALIASES.hasOwnProperty(line) ? LINE_ALIASES[line] : line;
  }
  // Definição da linha no registro, só por chave PRÓPRIA: `lines[line]` sozinho
  // deixava ?line=constructor virar "linha" (a função do protótipo) — o mesmo
  // furo que o game.js fecha no ?game=. A linha chega já resolvida pelo
  // lineParamOf (apelido -> linha nova).
  function lineDefOf(game, line) {
    const lines = GAME_LINES[game];
    return lines && line && lines.hasOwnProperty(line) ? lines[line] : null;
  }
  // Escopo de setId do "jogo" atual: ?line= conhecida -> só a linha; sem line
  // -> o jogo principal (exclui as linhas da marca). Jogo sem linhas -> tudo.
  // Cada linha tem `prefix` (um) ou `prefixes` (vários).
  function lineScope(game, lineParam) {
    const lines = GAME_LINES[game];
    if (!lines) return { line: null, def: null, includes: () => true };
    const def = lineDefOf(game, lineParam);
    const prefixos = (def ? [def] : Object.values(lines)).flatMap((d) => d.prefixes || [d.prefix]);
    const daLinha = (setId) => prefixos.some((p) => String(setId || "").indexOf(p) === 0);
    return def ? { line: lineParam, def, includes: daLinha } : { line: null, def: null, includes: (setId) => !daLinha(setId) };
  }
  function normalizeGame(g) {
    return GAME_SLUGS.includes(g) ? g : "pokemon";
  }
  function gameDataDir(g) {
    const d = DATA_GAMES.find((x) => x.game === g);
    return d ? d.dataDir : "data/";
  }

  function injectScript(src) {
    return new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = false;
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      (document.head || document.documentElement).appendChild(s);
    });
  }

  // Carrega o catálogo das cartas que você tem de UM jogo. Se for o jogo da
  // sessão, os globals já estão prontos — reaproveita. Senão, injeta os dados do
  // outro jogo em globals temporários, lê, e restaura os da sessão no fim.
  // `ids`: array de cardIds a carregar (carga direcionada) — ou null pro catálogo
  // INTEIRO daquele jogo (usado pelo seletor do Binder).
  // FILA: o caminho de baixo troca os globais do catálogo (TCG_CARDS,
  // TCG_MANIFEST, TCG_PRICING…) pelos do jogo pedido e restaura no fim, com
  // `await` no meio. Duas cargas concorrentes — e existem: a hidratação
  // cross-game do listas.js dispara os jogos em Promise.all, e no Explorar a
  // fileira "mais vistas" e a busca do ?q= saem na mesma janela — se
  // entrelaçavam: a segunda salvava o estado JÁ ZERADO pela primeira e o
  // "restaurava" no fim, apagando os globais da sessão; ou lia o manifest do
  // jogo errado e hidratava chunk vazio. Dava busca global que "às vezes"
  // voltava sem carta ou sem preço.
  //
  // Serializar não custa desempenho real aqui: o gargalo é a rede de cada
  // carga, e elas disputariam os mesmos globais de qualquer forma.
  let filaCatalogo = Promise.resolve();
  function loadGameCatalog(game, dataDir, ids) {
    const proxima = filaCatalogo.then(
      () => loadGameCatalogAgora(game, dataDir, ids),
      () => loadGameCatalogAgora(game, dataDir, ids) // falha anterior não trava a fila
    );
    // A fila segue mesmo se ESTA carga falhar (o catch é só pra não deixar
    // rejeição sem tratamento; quem chamou continua recebendo o erro).
    filaCatalogo = proxima.catch(() => {});
    return proxima;
  }

  async function loadGameCatalogAgora(game, dataDir, ids) {
    const run = () => (ids == null ? loadCatalog() : loadCatalogForCardIds(ids));
    // Caminho rápido só quando a página REALMENTE tem o catálogo da sessão.
    // decks.html tem data-catalog VAZIO: um deck do mesmo jogo da sessão caía
    // aqui, run() não achava nem TCG_CARDS nem TCG_MANIFEST e o viewer abria
    // sem nome/imagem/valor — visitante de sessão Lorcana via um deck de
    // Lorcana quebrado, enquanto o de sessão Pokémon via perfeito (o caminho
    // de injeção abaixo funciona pra qualquer combinação, inclusive esta).
    const temCatalogo = (Array.isArray(window.TCG_CARDS) && window.TCG_CARDS.length)
      || (window.TCG_MANIFEST && Array.isArray(window.TCG_MANIFEST.sets));
    if ((window.SLEEVU && window.SLEEVU.game) === game && temCatalogo) {
      const r = await run();
      return { cards: r.cards, indexes: r.indexes, pricing: window.TCG_PRICING || null };
    }
    // Resolve a tabela de preços da SESSÃO antes de trocar os globals. Sem isto,
    // se esta função rodasse antes de qualquer carga do jogo da sessão, o
    // loadPricing (disparado lá dentro pelo awaitCatalog) veria TCG_PRICING já
    // zerado e injetaria o preço do jogo da SESSÃO no meio da carga do OUTRO
    // jogo — e o `pricing` devolvido sairia do jogo errado.
    await loadPricing();
    const saved = {
      cards: window.TCG_CARDS, indexes: window.TCG_INDEXES, manifest: window.TCG_MANIFEST,
      pricing: window.TCG_PRICING, setIdMap: window.TCG_SET_ID_MAP
    };
    window.TCG_CARDS = window.TCG_INDEXES = window.TCG_MANIFEST = window.TCG_PRICING = undefined;
    const manifestMode = !!(window.SLEEVU && window.SLEEVU.manifest);
    // set-id-map SÓ no Pokémon: o de-para de id de set (build-set-id-map.mjs)
    // não existe pros outros jogos, e pedi-lo era um 404 por jogo carregado —
    // o Explorar, que passa por vários, colecionava três ou quatro por
    // pageview. O game.js já tinha exatamente esta guarda pro data-catalog;
    // aqui, no caminho de carga cruzada, ela faltava.
    const files = manifestMode
      ? ["manifest.generated.js", "indexes.generated.js"]
      : ["cards.js", "indexes.js"];
    if (game === "pokemon") files.push("set-id-map.js");
    for (const f of files) await injectScript(dataDir + f);
    // O monólito de preços DESTE jogo só entra se o manifest dele não anunciar
    // chunks de preço (pc) — com a flag, o fetchSetChunks logo abaixo traz os
    // preços por set, só dos sets que os ids pedem. É o que faz o Portfólio
    // parar de baixar a tabela INTEIRA de cada jogo em que você tem carta.
    if (!(manifestMode && window.TCG_MANIFEST && window.TCG_MANIFEST.pc)) {
      await injectScript(dataDir + (manifestMode ? "pricing.generated.js" : "pricing.js"));
    }
    window.TCG_PRICING = window.TCG_PRICING || {};
    let r, pricing;
    try {
      r = await run();
      pricing = window.TCG_PRICING || null;
    } finally {
      window.TCG_CARDS = saved.cards; window.TCG_INDEXES = saved.indexes;
      window.TCG_MANIFEST = saved.manifest; window.TCG_PRICING = saved.pricing;
      window.TCG_SET_ID_MAP = saved.setIdMap;
    }
    return { cards: r.cards, indexes: r.indexes, pricing };
  }

  // Une catálogos dos jogos, cada carta marcada com card.game; window.TCG_PRICING
  // vira a UNIÃO das tabelas (pra cardValue achar a referência de qualquer jogo).
  async function loadAcrossGames(idsByGame) {
    await awaitCatalog(); // garante os globals do jogo da sessão antes de salvar/restaurar
    const cards = [];
    const indexesByGame = {};
    // A união NASCE da tabela que a sessão já tem, não do zero. Esta função
    // roda mais de uma vez na mesma página (Portfólio: carga inicial pela
    // borda, depois movers/listas buscando meia dúzia de ids) e o replace
    // apagava a tabela inteira que a primeira carga montou — com `pc` no
    // manifest sobrava SÓ o preço dos sets recém-pedidos, o resto da coleção
    // passava a computar R$ 0 e o clique seguinte de filtro re-gravava o ponto
    // do dia despencado. Preço não colide entre jogos (ids próprios), então
    // mesclar por cima é seguro; entrada repetida sai atualizada.
    const mergedPricing = Object.assign({}, window.TCG_PRICING);
    // Espelho do `parcial` da borda (fetchCollectionApi), que este caminho não
    // tinha: um jogo que cai INTEIRO num soluço de rede virava silenciosamente
    // "zero cartas", o total saía subestimado e o ponto do dia gravava no
    // gráfico uma queda que não aconteceu.
    let jogoCaiu = false;
    for (const { game, dataDir } of DATA_GAMES) {
      const ids = idsByGame ? (idsByGame[game] || []) : null; // null = catálogo inteiro
      // Carga DIRECIONADA e sem nenhum id deste jogo: não há o que baixar.
      // Sem esta saída, um jogo em que você não tem carta nenhuma ainda pagava
      // os 4 round-trips do loadGameCatalog (cards + indexes + pricing +
      // set-id-map) — com 12 jogos no ar, ~44 requisições em série jogadas
      // fora em toda abertura de Coleção/Portfólio/Dashboard.
      if (ids && !ids.length) { indexesByGame[game] = null; continue; }
      // Resiliência: um jogo falhar (soluço de rede num chunk) não pode derrubar a
      // página toda — cai vazio só pra aquele jogo e segue.
      let r;
      try { r = await loadGameCatalog(game, dataDir, ids); }
      catch (e) { r = { cards: [], indexes: null, pricing: null }; jogoCaiu = true; }
      (r.cards || []).forEach((c) => { c.game = game; cards.push(c); });
      indexesByGame[game] = r.indexes || null;
      if (r.pricing) Object.assign(mergedPricing, r.pricing);
    }
    window.TCG_PRICING = mergedPricing;
    // Índice MESCLADO (sets/artistas/pokemonTotals dos dois jogos) num global, pro
    // buildPublicPayload embutir os totais (denominador do progresso) no payload.
    const mergedIdx = { sets: [], artists: [], pokemonTotals: {} };
    Object.keys(indexesByGame).forEach((g) => {
      const idx = indexesByGame[g]; if (!idx) return;
      (idx.sets || []).forEach((s) => mergedIdx.sets.push(s));
      (idx.artists || []).forEach((a) => mergedIdx.artists.push(a));
      if (idx.pokemonTotals) Object.assign(mergedIdx.pokemonTotals, idx.pokemonTotals);
    });
    window.TCG_INDEXES_MERGED = mergedIdx;
    // `parcial` = este total não representa a coleção: um jogo caiu inteiro,
    // ou algum chunk de carta/preço foi pulado nesta sessão (flags pegajosas,
    // de propósito — carga seguinte nenhuma completa o que faltou). Os
    // gravadores do ponto do dia (Portfólio/Coleção/Hub) já pulam quando
    // parcial, seja a carga da borda ou esta.
    return { cards, indexesByGame, parcial: jogoCaiu || catalogoIncompleto || precosIncompletos };
  }

  // Só as cartas que você tem (Coleção/Wishlist): carga direcionada por jogo.
  function loadOwnedAcrossGames(idsByGame) { return withPageLoading(loadAcrossGames(idsByGame || {})); }

  // ── Coleção pela BORDA (/api/collection) ───────────────────────────────────
  // Mesma carga direcionada acima, mas em vez de baixar os CHUNKS INTEIROS dos
  // sets em que você tem carta (dezenas de MB pra usar algumas centenas de
  // linhas), pede à borda exatamente os ids que você tem. A borda devolve DADO
  // — carta no formato do chunk e preço verbatim —, nunca um total calculado:
  // a fórmula do valor continua num lugar só (cardValue), que é o que impede
  // Coleção, Portfólio e Hub de voltarem a discordar.
  //
  // Devolve { cards } no mesmo contrato do loadAcrossGames (e escreve
  // window.TCG_PRICING igual), ou null quando a borda não pode servir — aí
  // quem chama usa o caminho de chunks de sempre, sem o usuário perceber.
  const COLLECTION_LOTE = 1000;   // teto do endpoint é 1200; folga de propósito
  let collectionApiOff = false;
  async function fetchCollectionApi(idsByGame) {
    if (collectionApiOff) return null;
    // Fatia por REQUISIÇÃO respeitando o teto do endpoint, sem misturar jogos
    // num lote maior que ele.
    const lotes = [];
    let atual = {}, n = 0;
    for (const game of Object.keys(idsByGame || {})) {
      const ids = (idsByGame[game] || []).filter(Boolean);
      for (let i = 0; i < ids.length; i += COLLECTION_LOTE) {
        const pedaco = ids.slice(i, i + COLLECTION_LOTE);
        if (n && n + pedaco.length > COLLECTION_LOTE) { lotes.push(atual); atual = {}; n = 0; }
        atual[game] = (atual[game] || []).concat(pedaco);
        n += pedaco.length;
      }
    }
    if (n) lotes.push(atual);
    if (!lotes.length) return { cards: [], pricing: {} };

    // Os lotes saem JUNTOS (2026-11-22). Em fila, uma coleção de 3.000 cartas
    // pagava três idas à borda, uma atrás da outra, antes de a tela desenhar.
    // O Promise.all devolve na ordem dos lotes, então as cartas chegam na
    // mesma ordem de antes. Qualquer falha devolve null e os chunks assumem:
    // rede caída ou JSON torto só nesta carga; 503/404 desliga a borda pra
    // sessão (o `throw` abaixo liga a marca antes de sair).
    let partes;
    try {
      partes = await Promise.all(lotes.map(async (lote) => {
        const r = await fetch("/api/collection", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(lote)
        });
        if (!r.ok) throw (collectionApiOff = true);
        return r.json();
      }));
    } catch (e) { return null; }
    const cards = [], pricing = {};
    for (const j of partes) {
      Object.keys(j.c || {}).forEach((game) => {
        (j.c[game] || []).forEach((card) => { card.game = game; cards.push(card); });
      });
      Object.keys(j.p || {}).forEach((game) => Object.assign(pricing, j.p[game]));
    }
    // Pedimos ids e não veio carta nenhuma: banco vazio ou fora de sincronia —
    // não dá pra afirmar patrimônio zero, então o caminho de chunks decide.
    //
    const pedidos = Object.keys(idsByGame || {}).reduce((s, g) => s + (idsByGame[g] || []).length, 0);
    if (pedidos && !cards.length) return null;
    // Resposta PARCIAL não invalida a carga — mas invalida o RETRATO dela. Um
    // id que o D1 ainda não tem (catálogo recém-atualizado) faz o total sair
    // menor; como o ponto do dia SUBSTITUI o de hoje, o gráfico do Portfólio e
    // o valor do Hub registravam uma queda que nunca aconteceu. Cair pros
    // chunks seria pior: ids órfãos de verdade existem (carta removida do
    // catálogo, import antigo) e condenariam essa pessoa a baixar o catálogo
    // inteiro pra sempre. Então segue com o que veio e só não grava histórico.
    //
    // Os ids em SLAB são pedidos a TODOS os jogos de propósito (o registro do
    // slab não guarda o jogo), então cada um conta como faltante em 12 dos 13
    // jogos — descontar isso evita marcar parcial quem só tem graded.
    const slabs = gradedCardIds().length;
    const jogosPedidos = Object.keys(idsByGame || {}).filter((g) => (idsByGame[g] || []).length).length;
    const esperados = Math.max(0, pedidos - slabs * Math.max(0, jogosPedidos - 1));
    const parcial = esperados > 20 && cards.length < esperados * 0.98;
    return { cards, pricing, parcial };
  }

  // Carga direcionada PREFERINDO a borda, com os chunks como rede de segurança.
  async function loadOwnedFast(idsByGame) {
    const pedido = idsByGame || {};
    const viaApi = await withPageLoading(fetchCollectionApi(pedido));
    if (viaApi) {
      // Mesmo efeito colateral do loadAcrossGames: a tabela de preços da sessão
      // passa a ser a UNIÃO dos jogos, que é onde o cardValue procura. MESCLA,
      // não troca (2026-10-08): quem chamava duas vezes na mesma página (Cartas:
      // as mais vistas e o popup do ?card=; Portfólio: listas e movers em
      // paralelo) perdia o preço do que a outra carga tinha trazido. Preço não
      // colide entre jogos (ids próprios).
      Object.assign(window.TCG_PRICING = window.TCG_PRICING || {}, viaApi.pricing);
      // `parcial`: veio menos carta do que se pediu (ver fetchCollectionApi).
      // Quem grava o ponto do dia no histórico deve PULAR nesse caso, senão
      // registra uma queda de patrimônio que não existiu.
      // `pricing` vai junto (2026-11-27): a cópia que o src/colecao-guardada.js
      // guarda no aparelho precisa da tabela desta resposta, não da união.
      return Object.assign(viaApi, { indexesByGame: {}, viaApi: true, parcial: !!viaApi.parcial });
    }
    // O caminho de chunks também devolve `parcial` (ver loadAcrossGames): os
    // dois caminhos falham diferente, mas o contrato pro gravador é um só.
    const r = await loadOwnedAcrossGames(pedido);
    return Object.assign({ viaApi: false }, r);
  }
  // Catálogo INTEIRO dos dois jogos (seletor do Binder).
  function loadAllGamesCatalog() { return withPageLoading(loadAcrossGames(null)); }

  // ── Fatias de índice POR JOGO (denominadores de progresso da Coleção) ──────
  // A Coleção via borda (loadOwnedFast) recebe só as SUAS cartas — não o índice
  // inteiro (2,86 MB no Magic) que o caminho de chunks baixava. Mas os totais de
  // progresso (X/Y por set/artista) precisam do denominador. Estas fatias
  // (indexes-sets/artists/pokemonTotals) são um subconjunto do índice, uma por
  // jogo, baixadas SÓ dos jogos em que você tem carta e EM PARALELO — sem tocar
  // os globais da sessão (window.TCG_INDEXES é single-game).
  const DATA_DIR_BY_GAME = Object.fromEntries(DATA_GAMES.map((d) => [d.game, d.dataDir]));
  const gameSlicePromises = new Map();
  function loadGameIndexSlice(game, key) {
    const ck = `${game}:${key}`;
    if (gameSlicePromises.has(ck)) return gameSlicePromises.get(ck);
    const dataDir = DATA_DIR_BY_GAME[game];
    if (!dataDir) return Promise.resolve(null);
    const manifest = !!(window.SLEEVU && window.SLEEVU.manifest);
    // MESMO remap do build (sync-common.mjs indexSliceFile): a fatia
    // pokemonTotals é gravada como indexes-totals*.json. Sem ele, era 404
    // garantido em toda visita e o progresso por espécie ficava sem denominador
    // no caminho rápido da Coleção (o game.js remapeia na leitura; aqui não
    // remapeava).
    const file = `indexes-${key === "pokemonTotals" ? "totals" : key}${manifest ? ".generated" : ""}.json`;
    const promise = fetch(dataDir + file)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    gameSlicePromises.set(ck, promise);
    return promise;
  }


  // Facade que despacha cada método por jogo (resolvido por gameOf(cardId));
  // agregados (size/totalQuantity/...) somam os jogos. Deixa Coleção/Wishlist/
  // Binders usarem variantTile/preview/handlers sem saber que há vários jogos.
  // Stores dos 13 jogos + as facades que despacham por carta. Toda página
  // pessoal (Coleção, Vendas, Explorar, Graded, Portfólio, Wishlist, Binders)
  // abria com as MESMAS 8 linhas; agora é uma chamada. O `cardGameMap` vem
  // vazio de propósito: quem carrega o catálogo é que sabe de que jogo é cada
  // carta, e preenche conforme hidrata.
  function createCrossGameStores() {
    const ownedByGame = Object.fromEntries(GAME_SLUGS.map((g) => [g, createCollectionStore(g)]));
    const wishlistByGame = Object.fromEntries(GAME_SLUGS.map((g) => [g, createWishlistStore(g)]));
    const pricesByGame = Object.fromEntries(GAME_SLUGS.map((g) => [g, createPriceStore(g)]));
    const cardGameMap = new Map();
    const gameOf = (id) => cardGameMap.get(id) || "pokemon";
    return {
      ownedByGame, wishlistByGame, pricesByGame, cardGameMap, gameOf,
      owned: mergedCollectionStore(ownedByGame, gameOf),
      wishlist: mergedWishlistStore(wishlistByGame, gameOf),
      prices: mergedPriceStore(pricesByGame, gameOf)
    };
  }
  function mergedCollectionStore(byGame, gameOf) {
    const list = () => Object.keys(byGame).map((g) => byGame[g]);
    const pick = (id) => byGame[gameOf(id)] || list()[0];
    return {
      has: (id) => pick(id).has(id),
      variantTotal: (id, v) => pick(id).variantTotal(id, v),
      totalForCard: (id) => pick(id).totalForCard(id),
      getQuantity: (id, v, c) => pick(id).getQuantity(id, v, c),
      conditionBreakdown: (id, v) => pick(id).conditionBreakdown(id, v),
      add: (id, v, c, d) => pick(id).add(id, v, c, d),
      toggleVariant: (id, v) => pick(id).toggleVariant(id, v),
      toggle: (card) => pick(card.id).toggle(card),
      toObject: () => { const o = {}; list().forEach((s) => Object.assign(o, s.toObject())); return o; },
      totalQuantity: () => list().reduce((sum, s) => sum + s.totalQuantity(), 0),
      get size() { return list().reduce((sum, s) => sum + s.size, 0); }
    };
  }

  function mergedWishlistStore(byGame, gameOf) {
    const list = () => Object.keys(byGame).map((g) => byGame[g]);
    const pick = (id) => byGame[gameOf(id)] || list()[0];
    return {
      has: (id, v) => pick(id).has(id, v),
      hasCard: (id) => pick(id).hasCard(id),
      toggle: (id, v) => pick(id).toggle(id, v),
      remove: (id, v) => pick(id).remove(id, v),
      variants: (id) => pick(id).variants(id),
      toObject: () => { const o = {}; list().forEach((s) => Object.assign(o, s.toObject())); return o; },
      get size() { return list().reduce((sum, s) => sum + s.size, 0); }
    };
  }

  function mergedPriceStore(byGame, gameOf) {
    const list = () => Object.keys(byGame).map((g) => byGame[g]);
    const pick = (id) => byGame[gameOf(id)] || list()[0];
    return {
      valueFor: (id, v, c) => pick(id).valueFor(id, v, c),
      getPrice: (id, v, c) => pick(id).getPrice(id, v, c),
      setPrice: (id, v, c, val, src) => pick(id).setPrice(id, v, c, val, src),
      entry: (id, v) => pick(id).entry(id, v)
    };
  }

  // Algum chunk de set foi PULADO nesta sessão (falhou 2x)? O catálogo em
  // memória está incompleto — quem publica dado derivado dele (publishProfile)
  // precisa saber. Não reseta: só um reload recomeça do zero.
  let catalogoIncompleto = false;
  // Irmão do de cima, pros chunks de PREÇO (pc): a falha deles não derruba a
  // carga (carta sem valor é melhor que tela sem carta), mas deixa o patrimônio
  // calculado SUBESTIMADO — quem grava o ponto do dia no histórico precisa
  // saber, senão o gráfico registra uma queda que não houve (ver o `parcial`
  // do loadAcrossGames). Também não reseta: as cargas seguintes da sessão não
  // completam a tabela que ficou manca.
  let precosIncompletos = false;
  // Baixa os chunks de set com concorrência limitada (não 400+ fetches de uma
  // vez): o navegador serializa em ~6 por host de qualquer forma, e o limite
  // evita estourar memória/conexões em catálogos grandes.
  async function fetchSetChunks(entries, concurrency = 8) {
    const list = entries.slice();
    const chunks = [];
    // Preços POR SET: com `pc` no manifest ATIVO (os globals são trocados por
    // jogo no loadGameCatalog, então este é sempre o manifest de quem pediu),
    // cada chunk de carta tem um irmão em /pricing-chunks/ com as entradas do
    // set — inclusive as dos ids BASE, de que as cartas localizadas dependem.
    // Mescla no window.TCG_PRICING ANTES de resolver: os consumidores leem a
    // tabela de forma síncrona logo depois que as cartas chegam.
    // Falha no preço não derruba o chunk — carta sem valor é melhor que tela
    // sem carta (e o cardValue já trata entrada ausente como "sem preço").
    const pc = window.TCG_MANIFEST && window.TCG_MANIFEST.pc;
    // Falha na CARTA também não derruba mais a carga inteira: era um throw no
    // primeiro chunk ruim — tudo-ou-nada em 234 fetches, e em rede móvel um
    // soluço no 200º jogava fora os 199 que já tinham chegado (a página ficava
    // sem NENHUMA carta até uns F5 aquecerem o cache). Agora: 1 retry e, se
    // persistir, segue sem o set. Só quando TUDO falhou (queda de verdade) o
    // erro sobe, senão o catálogo resolveria vazio e a busca afirmaria
    // "nenhum resultado" — mentira pior que a tela de erro.
    let falhas = 0;
    // Prazo por pedido (2026-10-08): conexão que pendura (nem resposta, nem
    // erro) segurava a grade em esqueleto pra sempre. 45 s é folga até pra um
    // chunk grande dividindo banda com outros 7 na rede fraca; só pega o que
    // travou de vez. E a 2ª tentativa espera 1,5 s: tentar na hora repetia o soluço.
    const prazo = () => (typeof AbortSignal !== "undefined" && AbortSignal.timeout ? { signal: AbortSignal.timeout(45000) } : undefined);
    const baixa = async (url) => {
      const r = await fetch(url, prazo());
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    };
    async function worker() {
      while (list.length) {
        const entry = list.shift();
        const buscaPreco = pc && entry.file.includes("/sets/")
          ? fetch(entry.file.replace("/sets/", "/pricing-chunks/"), prazo())
              .then((r) => (r.ok ? r.json() : null)).catch(() => null)
          : null;
        let dados = null;
        try { dados = await baixa(entry.file); }
        catch (e) {
          await new Promise((res) => setTimeout(res, 1500));
          try { dados = await baixa(entry.file); }
          catch (e2) { falhas++; console.warn(`Sleevu: chunk pulado (${entry.file})`, e2); }
        }
        if (dados) chunks.push(...dados);
        if (buscaPreco) {
          const tabela = await buscaPreco;
          if (tabela) Object.assign(window.TCG_PRICING = window.TCG_PRICING || {}, tabela);
          // Com `pc` no manifest todo chunk de set tem o irmão de preço: vir
          // null é falha (rede ou build), e as cartas deste set vão computar
          // R$ 0. A carga segue; o RETRATO dela é que fica inválido.
          else precosIncompletos = true;
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
    if (falhas && !chunks.length) throw new Error(`catalog chunks failed (${falhas} sets)`);
    // Catálogo PARCIAL passa (mostrar 90% dos sets é melhor que uma página
    // morta), mas fica marcado na sessão: o publishProfile se recusa a
    // republicar o perfil público com ele — o payload é filtrado do catálogo
    // carregado, e um soluço de CDN não pode APAGAR cartas de um dado
    // persistido e publicamente visível.
    if (falhas) catalogoIncompleto = true;
    return chunks;
  }

  // Skeletons: cards fantasma enquanto os chunks do catálogo baixam (o layout
  // aparece na hora; percepção de velocidade no 3G). O primeiro render real
  // substitui tudo (os renders fazem grid.innerHTML = ""). kind: "card" | "set".
  // Indicador GLOBAL de carregamento: pill fixa no topo enquanto houver
  // trabalho inicial em andamento (sync da conta e/ou download de catálogo).
  // Ref-count: vários carregamentos simultâneos = uma pill só; some no fim.
  // Resolve o "site parado sem dizer nada" em conexão lenta/primeiro acesso.
  let pageLoadingCount = 0;
  function pageLoading(on) {
    pageLoadingCount = Math.max(0, pageLoadingCount + (on ? 1 : -1));
    let el = document.getElementById("pageLoadingPill");
    if (pageLoadingCount > 0) {
      if (!el) {
        el = document.createElement("div");
        el.id = "pageLoadingPill";
        el.className = "page-loading";
        el.setAttribute("role", "status");
        el.innerHTML = `<span class="page-loading-spin" aria-hidden="true"></span><span>${escapeHtml(t("loading.data"))}</span>`;
        (document.body || document.documentElement).appendChild(el);
      }
      el.hidden = false;
    } else if (el) {
      el.hidden = true;
    }
  }
  // Envolve uma promise com a pill (garante o decremento mesmo em erro).
  async function withPageLoading(promise) {
    pageLoading(true);
    try { return await promise; } finally { pageLoading(false); }
  }

  function showSkeletons(grid, kind, count) {
    if (!grid || grid.children.length) return;
    const one = kind === "set"
      ? '<div class="skel skel-set" aria-hidden="true"><div class="skel-art"></div><div class="skel-body"><div class="skel-line"></div><div class="skel-line short"></div></div></div>'
      : '<div class="skel skel-card" aria-hidden="true"><div class="skel-img"></div><div class="skel-body"><div class="skel-line"></div><div class="skel-line short"></div></div></div>';
    grid.innerHTML = new Array(count || 12).fill(one).join("");
  }

  function setIdForCard(cardId, setIds) {
    let match = "";
    setIds.forEach((setId) => {
      if (cardId.startsWith(`${setId}-`) && setId.length > match.length) {
        match = setId;
      }
    });
    return match || cardId.slice(0, cardId.lastIndexOf("-"));
  }

  function createPager({ grid, pageSize = 60, onAppend = null }) {
    let items = [];
    let renderItem = null;
    let renderedCount = 0;

    const sentinel = document.createElement("div");
    sentinel.className = "grid-sentinel";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary load-more";
    button.addEventListener("click", renderMore);

    const observer = "IntersectionObserver" in window
      ? new IntersectionObserver((observedEntries) => {
          if (observedEntries.some((observed) => observed.isIntersecting)) {
            renderMore();
          }
        }, { rootMargin: "400px" })
      : null;

    function render(newItems, newRenderItem, { resetCount = false } = {}) {
      const target = resetCount ? pageSize : Math.max(pageSize, renderedCount);
      items = newItems;
      renderItem = newRenderItem;
      renderedCount = 0;
      grid.innerHTML = "";
      appendUpTo(Math.min(target, items.length));
    }

    function renderMore() {
      appendUpTo(Math.min(renderedCount + pageSize, items.length));
    }

    function appendUpTo(target) {
      const primeiroAppend = renderedCount === 0;
      const fragment = document.createDocumentFragment();
      for (; renderedCount < target; renderedCount++) {
        fragment.appendChild(renderItem(items[renderedCount]));
      }
      // As primeiras imagens da grade são a PRIMEIRA DOBRA — normalmente o LCP
      // da tela. Nascendo `lazy`, o navegador só as pede depois de calcular o
      // layout, e ainda com prioridade baixa; como a descoberta já é tardia
      // (HTML -> shared -> chunk -> render), esse era o único pedaço do atraso
      // grátis de recuperar. O prerender de /set/ e /card/ já fazia assim.
      // Só no primeiro append: no scroll infinito, lazy é o comportamento certo.
      // No celular são DUAS (2026-10-08): na tela de set o trilho ocupa a
      // primeira tela e só a primeira fileira aparece, e as 8 eager (100 a 210
      // KB cada, na variante de 600 px) desciam juntas — ~1,2 MB disputando
      // banda com o que estava à vista. Com o popup aberto (pouso na rota da
      // carta), a imagem que importa é a dele: nenhuma eager.
      if (primeiroAppend && !document.body.classList.contains("preview-open") && !document.body.classList.contains("carta-pagina")) {
        // Sem as de data: URI (a bandeira de idioma do tile, desde 2026-10-08):
        // elas não vão à rede, e contadas tiravam o eager da metade das cartas.
        const acimaDaDobra = fragment.querySelectorAll('img:not([src^="data:"])');
        const n = window.matchMedia && window.matchMedia("(max-width: 720px)").matches ? 2 : 8;
        for (let i = 0; i < Math.min(n, acimaDaDobra.length); i++) {
          acimaDaDobra[i].loading = "eager";
          acimaDaDobra[i].setAttribute("fetchpriority", i < 4 ? "high" : "auto");
        }
      }
      grid.appendChild(fragment);
      // Callback pós-append (ex.: reaplicar categorias recolhidas aos cards que
      // acabaram de entrar via scroll infinito) — antes de recalcular controles.
      if (onAppend) onAppend();
      updateControls();
    }

    function updateControls() {
      if (observer) observer.disconnect();
      sentinel.remove();
      button.remove();

      const remaining = items.length - renderedCount;
      if (remaining <= 0) return;

      button.textContent = tn("pager.more", remaining);
      grid.after(sentinel, button);
      if (observer) observer.observe(sentinel);
    }

    return { render };
  }

  function debounce(fn, wait) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  function addOptions(select, values, formatLabel) {
    if (!select) return;
    values.forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = formatLabel ? formatLabel(value) : value;
      select.appendChild(option);
    });
  }

  // O link de SET DESCARTA o nome quando ele foge do ASCII imprimível (japonês,
  // acento) e há setId: o nome codificado (%E3%82%B8…) é o que o "copiar
  // endereço do link" entregava, e o detail.js resolve o nome pelo id
  // (resolveSetNameFromId). Exportada porque quem MONTA o link precisa saber
  // disso: sem o nome, quem identifica a edição na URL é o ID — e um id
  // sozinho é ambíguo (o mesmo `30th-c` é a edição EN e a PT). Ver
  // setDetailUrl() no app.js.
  function setLinkDropsName(name, setId) {
    return Boolean(setId) && /[^ -~]/.test(String(name || ""));
  }

  function detailUrl(type, name, scope, game, extra) {
    const params = new URLSearchParams({ type });
    if (!(type === "set" && extra && setLinkDropsName(name, extra.setId))) params.set("name", name);
    if (scope) params.set("scope", scope);
    // `extra` (setId/region): desambiguação de SET. O nome não é chave única —
    // o mesmo set existe em várias línguas e há sets homônimos com ids
    // diferentes. Quem monta o link sabe qual edição está mostrando e carrega
    // isso junto; ver scopeToEdition() no detail.js.
    if (extra) Object.keys(extra).forEach((key) => { if (extra[key]) params.set(key, extra[key]); });
    // Multi-jogo: o detail é página de SESSÃO — sem ?game= ele abre no último
    // jogo visitado e resolve o set/artista errado. Páginas mescladas
    // (Coleção/Portfólio/Graded) passam o jogo da carta; as páginas de um jogo
    // só (Sets/Pokédex/Artistas) não passavam nada, e o link saía sem o jogo.
    // O link ficava certo pra quem clicava (a sessão resolvia) e QUEBRADO pra
    // quem recebia: sleevu.app/detail?type=set&name=Freedom+Ascension abria o
    // catálogo do Pokémon e mostrava o set do Gundam vazio.
    // Por isso o fallback é o jogo da sessão: todo link nasce se descrevendo,
    // inclusive o que o "copiar endereço do link" copia (que é o href cru, não
    // o que está na barra de endereço).
    const slug = game || currentGame();
    if (slug && GAME_SLUGS.includes(slug)) params.set("game", slug);
    return `detail?${params.toString()}`;
  }

  // URL CANÔNICA E ABSOLUTA de uma carta: a página do set com ?card=<id>, que é
  // a única que abre pra QUALQUER PESSOA (o detail.js chama openFromUrl e não
  // exige login). Mesmo formato que as listas de "mais valiosas" e a lista de
  // impressões do popup já montam, e o mesmo destino das páginas /card/<slug>.html.
  //
  // Existe porque compartilhar location.href estava quebrado do mesmo jeito que
  // os links de set estavam antes do ?game= (ver detailUrl acima): a URL da
  // Coleção/Desejos/Graded é a da SUA página pessoal. Ela abria pra você — a
  // sessão e o localStorage resolviam — e chegava morta pra quem recebia:
  // sleevu.app/collection.html?card=mep-070-pt manda o visitante pro /login e,
  // logado, o catálogo daquela página só tem as cartas DELE. A carta compartilhada
  // não pode depender de quem clica; o link tem que se descrever inteiro.
  //
  // Âncora no ORIGIN, não em location.href: o perfil público mora em
  // /users/<handle> (servido pela collection.html via _redirects), e resolver
  // "detail?…" relativo lá dava /users/detail?… — 404.
  function cardShareUrl(card) {
    if (!card || !card.set) return location.href; // carta sem set: nada melhor a oferecer
    const rel = detailUrl("set", card.set, "", card.game, { card: card.id, setId: card.setId });
    try { return new URL(`/${rel}`, window.SLEEVU.origem).href; } catch (e) { return location.href; }
  }

  // O LINK da carta, pra quem vai sair da tela: o href da grade (Ctrl+clique e
  // "abrir em nova aba", 2026-12-08), o clique no desktop e o compartilhar.
  // /games/<jogo>/_id/<id>?setName=: o nome da carta no endereço sai do set
  // inteiro, que a grade nem sempre tem, então vai o id e a borda responde 301
  // pra página dela (functions/games/, rota _id). No APP (sem `publico`) vai
  // pelo /detail?…&card=: o /_id/ só a borda resolve, e o id com ponto no fim
  // do caminho (sv10.5b-172) o Capacitor serve como ARQUIVO — 404 antes da
  // ponte rodar. O detail.js abre a carta e troca a barra pro endereço limpo.
  function linkDaCarta(card, publico) {
    const u = (window.SLEEVU || {}).urlDoSet;
    const base = card.set && u && u(card.game || currentGame(), card.setId);
    return !publico && window.SLEEVU_APP && card.set ? `/${detailUrl("set", card.set, "", card.game, { card: card.id, setId: card.setId })}`
      : base ? `${base}/_id/${encodeURIComponent(card.id)}?setName=${encodeURIComponent(card.set)}` : cardShareUrl(card);
  }

  function unique(values) {
    return Array.from(new Set(values.filter(Boolean))).sort((a, b) => String(a).localeCompare(String(b)));
  }

  // Compara números de carta ("4/102", "199/165", "TG12/TG30") numericamente
  // pelo primeiro inteiro — localeCompare ordenaria "10" antes de "4".
  // Peso de raridade pra ORDENAÇÃO (maior = mais rara), cobrindo os 4 jogos:
  // nomes da TCGdex em en+pt (Common/Comum ... Special Illustration/Secreta),
  // siglas da TCGCSV do One Piece (C/UC/R/SR/L/SEC/PR) e tiers do Lorcana
  // (Super_rare/Legendary/Enchanted...). Heurística por palavra-chave, do mais
  // específico pro mais genérico; raridade vazia/desconhecida (vintage) = 0.
  // Siglas EXATAS: One Piece (C/UC/R/SR/L/SEC/PR/TR), Lorcana (Super_rare) e
  // as dos vintage (2026-11-01) — N/Normal/UR/Memorial do Naruto japonês e
  // do Data Carddass, e o Miracle Battle (U, P, B = ブーストキラ, M =
  // ミラクルキラ, Ω, 超Ω). LR (2026-11-23): a Legend Rare do Gundam em sigla,
  // que o catálogo só traz com marca (LR+, LR++) — a cor da raridade na
  // cápsula (capsula.js) tira a marca e consulta a base aqui.
  const RARITY_SIGLA = {
    c: 10, n: 10, normal: 10, u: 20, uc: 20, r: 30, p: 35, pr: 35, tr: 35, promo: 35, prism: 40,
    b: 45, sr: 50, super_rare: 50, l: 55, lr: 55, m: 55, ur: 60, "ω": 60, "超ω": 65, memorial: 65, sec: 70,
    // Shadowverse: Evolve (2026-11-13): a escada é de metal (Bronze, Silver,
    // Gold, Legendary) e as paralelas têm nome próprio; sem isto Bronze,
    // Silver, Premium e Ultimate valiam 0, e a Super Legendary empatava com a
    // Legendary.
    bronze: 10, silver: 20, gold: 30, premium: 40, "super legendary": 62, "super special": 66, ultimate: 68
  };
  function rarityRank(rarity) {
    const s = String(rarity || "").toLowerCase().trim();
    if (!s || s === "none") return 0;
    if (RARITY_SIGLA[s]) return RARITY_SIGLA[s];
    // Estrelas do One Piece 2002: ☆ = 30 (rara) até ☆☆☆ = 50.
    if (/^☆+$/.test(s)) return 20 + 10 * s.length;
    if (/starter/.test(s)) return 12; // Starter Deck (Naruto CCG): logo acima da comum
    // hololive (2026-11-13): "Special" e "Special Yell" são as de arte
    // alternativa e caíam abaixo da comum. Só lá e no Shadowverse: Evolve (a
    // SP): no Star Wars Unlimited a "Special" é carta de starter.
    if (/^special/.test(s) && /^(holo|shadow)/.test((window.SLEEVU || {}).game)) return 60;
    if (/special illustration|ilustração rara especial|hyper|hiper|secret|secreta|enchanted|iconic/.test(s)) return 70;
    if (/illustration|ilustração|shiny|brilhante|full art|arte completa/.test(s)) return 60;
    if (/legendary|legend/.test(s)) return 55;
    if (/gold/.test(s)) return 45; // Gold Stamp do Carddass: mais rara que a holo
    // "Super Rare" por extenso (Naruto CCG, Weiß) caía no /rare/ lá embaixo.
    if (/ultra|super/.test(s)) return 50;
    if (/epic/.test(s)) return 45;
    if (/holo|prism|laser|double|dupla|radiant|radiante|amazing|incríveis|ace spec|prime|classic/.test(s)) return 40; // prism: as do Carddass (Hidden/Reverse/Pixel)
    if (/uncommon|incomum/.test(s)) return 20;
    if (/common|comum/.test(s)) return 10;
    if (/rare|rara/.test(s)) return 30;
    return 5; // sigla desconhecida (NR, SP… do Data Carddass): acima do vazio, abaixo do comum
  }
  // Opções de um filtro de raridade na ordem da escada, não alfabética:
  // "Common, Promo, Rare, Super Rare, Uncommon" separava o Incomum do Comum.
  function sortRarities(lista) {
    return lista.sort((a, b) => (rarityRank(a) - rarityRank(b)) || String(a).localeCompare(String(b)));
  }

  // "Set · número" (e "número · idioma"): junta com " · " pulando o que vier
  // vazio. O WoW TCG chega da TCGCSV sem número de coleção, e "Heroes of
  // Azeroth · " ficaria com o ponto sobrando.
  function dotJoin(...partes) {
    return partes.filter((p) => p != null && String(p).trim() !== "").join(" · ");
  }

  // ── Ordem oficial da carta no set (2026-11-29) ─────────────────────────────
  // Antes, a comparação lia só o PRIMEIRO número do texto e, no empate, o
  // texto: "H01" valia 1 e caía entre o 1 e o 2 (o Skyridge saía 1, H01, 2,
  // H02…), e o mesmo com RC, SH, TG, GG e SV no Pokémon e com os tipos dos
  // vintage (作-1, 術-1, 忍-1, 作-2… no Naruto). Medido no catálogo nesse dia:
  // 23 sets do Pokémon em inglês com série de letra, 70 de 112 do Naruto, 63
  // de 67 do Gundam War. A ordem em que a FONTE lista não serve de régua: o TCGdex
  // lista BW10, BW100, BW11 e RC1, RC10, RC11; o DBZ vem por raridade, de trás
  // pra frente.
  //
  // A regra, só pelo número:
  //   1. a série principal (número que começa com dígito) vem antes das
  //      séries com letra (H, SH, RC, TG, GG, SV…);
  //   2. as séries com letra, entre si, pelo prefixo;
  //   3. dentro da série, ordem natural em TODOS os números do texto
  //      (BW9 < BW10 < BW100, 63 < 63a, 26-07 < 26-10).
  // O código de set na frente do número (OP01-001, BT3-001, LOB-EN001) é o
  // mesmo em todas as cartas do set, então os modernos não mudam.
  const ORDEM_NATURAL = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
  const textoDoNumero = (n) => String(n == null ? "" : n).trim();
  const prefixoDoNumero = (n) => n.match(/^\D*/)[0];
  function compareCardNumbers(a, b) {
    const na = textoDoNumero(a);
    const nb = textoDoNumero(b);
    const pa = prefixoDoNumero(na);
    const pb = prefixoDoNumero(nb);
    if (!pa !== !pb) return pa ? 1 : -1;
    return ORDEM_NATURAL.compare(pa, pb) || ORDEM_NATURAL.compare(na, nb) || (na < nb ? -1 : na > nb ? 1 : 0);
  }

  // Linhas em que a letra do número é o TIPO da carta (não uma série à parte)
  // e a ordem dos tipos é a do checklist oficial, que não é a alfabética. No
  // Gundam War e no Saint Seiya Crusade o número ainda se repete em cada COR
  // do set (cada cor tem o seu U-1): a cor vem antes do tipo. Linha que não
  // está aqui segue a regra do compareCardNumbers. Uma linha só entra com a
  // ordem tirada de uma fonte, e o comentário dela diz qual.
  //   tipos:  prefixos na ordem oficial. Vale o mais longo que começa o
  //           número; o que sobra depois dele é uma série da mesma cor (o "Z"
  //           de U-Z1), que vem depois da série sem letra.
  //   series: a ordem dessas séries ("" é a sem letra). Série fora da lista
  //           vem depois, pelo texto.
  //   depois: prefixos que vêm depois de tudo isso (promos e afins), na ordem
  //           dada. Prefixo que não está em lista nenhuma fica no fim.
  //   abre:   números INTEIROS que vêm na frente do `depois` (carta que abre
  //           o bloco das promos por ser a primeira da história).
  //   cores:  o campo `color` da carta, na ordem do jogo. Sem cor, no fim.
  //   cor:    quando a cor da ordem não é o `color` (a dual do Gundam War).
  const ORDEM_DOS_TIPOS = [
    // NARUTO カードゲーム (Bandai, 2002–2006): a lista oficial da Bandai
    // (data/vintage/naruto-bandai-oficial.json) põe 忍 → 騎 → 術 → 作 → 依 em
    // todos os volumes. A fonte de fã do catálogo listava ao contrário. As
    // promos vêm depois, na ordem da página "promo" da mesma lista. TR- são os
    // 任務完遂証明書 (número do Sleevu), na frente das promos no set de torneio.
    // A PR忍-1-R abre tudo isso (2026-12-03, pedido do Fernando): é a primeira
    // carta de prêmio do jogo (lista oficial de 02/02/2003, data/vintage/
    // naruto-torneio.json), então é a primeira do set de torneio em Ordem do
    // set, Número e Lançamento.
    {
      jogo: "naruto", linha: "nrtcg", tipos: ["忍-", "騎-", "術-", "作-", "依-"], abre: ["PR忍-1-R"],
      depois: ["TR-", "PR忍-", "OP忍-", "CAN-", "PR騎士-", "PR術-", "PR作-", "PR依-", "COIN-", "あたり-"]
    },
    // NARUTO 疾風伝 カードゲーム: os mesmos tipos com 伝, na ordem da fonte, que
    // é a da lista oficial do jogo de antes.
    { jogo: "naruto", linha: "nrt-scg", tipos: ["忍伝-", "術伝-", "作伝-"], depois: ["PR忍伝-", "PR-学", "PR作伝-"] },
    // ガンダムウォー: a cor na régua do jogo (o CORES do sync-gundam-war.mjs) e,
    // dentro dela, as seções de cada página da lista oficial da Bandai (U, CH,
    // C, O, G). As séries de letra (U-Z1, U-X1…) vêm depois da sem letra da
    // mesma cor, que é como a fonte lista em quase todo set; entre elas, só
    // há duas na mesma cor, e a fonte põe Z antes de OO (4 de 4) e X antes de
    // G (15 de 16). A carta dual tem numeração própria (o `d` do id) e vem
    // depois das cores, como a página デュアル da lista, mesmo quando a fonte
    // dá uma cor a ela.
    {
      jogo: "gw", cores: ["Blue", "Green", "Black", "Red", "Brown", "White", "Purple"],
      cor: (card) => (/^gw-[^-]+-d-/.test(String(card.id || "")) ? "" : card.color),
      tipos: ["U-", "CH-", "C-", "O-", "G-"], series: ["", "Z", "C", "X", "G", "S", "OO"],
      depois: ["VU-", "VCH-", "VC-", "VO-", "QG-", "A-", "SP-", "SPC-", "SPO-", "SPG-", "EV-", "EX-"]
    },
    // Saint Seiya Crusade: o esquema do Gundam War (cor + U, CH, C), da mesma
    // Bandai. As cores na ordem do Gundam War, que é a da fonte no 聖闘士星矢Ω e
    // no 第7弾; só o ～黄金十二宮編～ lista por tipo.
    { jogo: "seiyacr", cores: ["Blue", "Green", "Black", "Red", "Purple", "White", "Yellow"], tipos: ["U-", "CH-", "C-"] },
    // Carddass Masters Evangelion, 第壱集 e 第弐集: uma letra por tipo de carta,
    // na ordem da fonte (animecollection.fr), a mesma nas duas partes.
    { jogo: "cdm", set: /^cdm-eva-p\d/, tipos: ["TI", "OP", "GR", "CH", "EV", "PH", "IL", "LD", "PP", "EP", "ED", "SP"] },
    // Saint Seiya Trading Collection (Amada): a coleção do filme (III-, IV-)
    // e depois as especiais, na ordem em que a fonte (animecollection.fr)
    // lista em todos os sets. Pela letra, o H- passaria na frente do III-.
    { jogo: "seiyatc", tipos: ["III-", "IV-"], depois: ["H-", "SP-", "S-", "PR-", "PR", "BOX-"] },
    // Naruto Trading Cards (Amada): as especiais depois da coleção, na ordem
    // da fonte (Pa. e V. antes do SP.).
    { jogo: "narutotc", tipos: [], depois: ["Pa.", "V.", "SP."] }
  ];
  const JOGOS_COM_REGRA = new Set(ORDEM_DOS_TIPOS.map((r) => r.jogo));
  function regraDosTipos(card) {
    const jogo = card.game || currentGameSlug();
    if (!JOGOS_COM_REGRA.has(jogo)) return -1;
    for (let i = 0; i < ORDEM_DOS_TIPOS.length; i++) {
      const r = ORDEM_DOS_TIPOS[i];
      if (r.jogo !== jogo) continue;
      if (r.linha && card.vintageLine !== r.linha) continue;
      if (r.set && !r.set.test(String(card.setId || ""))) continue;
      return i;
    }
    return -1;
  }
  // Chave da carta na regra: [cor, bloco, posição da série, texto da série,
  // posição do tipo]. Bloco: -1 sem prefixo, 0 tipo da lista, 1 `depois`, 2
  // prefixo desconhecido (aí o "texto da série" é o prefixo inteiro).
  function chaveDoTipo(regra, card) {
    const p = prefixoDoNumero(textoDoNumero(card.number));
    const cores = regra.cores;
    const c = cores ? cores.indexOf(regra.cor ? regra.cor(card) : card.color) : 0;
    const cor = c < 0 ? cores.length : c;
    if (!p) return [cor, -1, 0, "", 0];
    // `abre`: posição negativa no bloco do `depois`, na frente do primeiro.
    const a = regra.abre ? regra.abre.indexOf(textoDoNumero(card.number)) : -1;
    if (a >= 0) return [cor, 1, a - regra.abre.length, "", 0];
    let tipo = -1;
    let tam = -1;
    regra.tipos.forEach((t, i) => { if (t.length > tam && p.startsWith(t)) { tipo = i; tam = t.length; } });
    if (tipo >= 0) {
      const serie = p.slice(tam);
      const s = (regra.series || [""]).indexOf(serie);
      return [cor, 0, s < 0 ? Infinity : s, serie, tipo];
    }
    const d = (regra.depois || []).indexOf(p);
    return d >= 0 ? [cor, 1, d, "", 0] : [cor, 2, 0, p, 0];
  }
  // A mesma régua, pela carta: as linhas de ORDEM_DOS_TIPOS pelo tipo (e
  // cor), o resto pelo número. Cartas de regras diferentes (dois jogos numa
  // grade só, ordenada por número) separam pela regra antes do número: sem
  // isso a comparação deixaria de ser transitiva (Azul U-1 < Verde C-1 pela
  // cor, mas C-1 < D-1 < U-1 pelo texto) e o sort sairia torto.
  // A chave do tipo sai uma vez por carta (o objeto é o do catálogo e não
  // muda): montada a cada comparação, ordenar as 6,5 mil cartas do Gundam War
  // levava ~90 ms; guardada, ~30 ms. Jogo sem regra nem passa por aqui.
  const chavesDoTipo = new WeakMap();
  function chaveGuardada(r, card) {
    let k = chavesDoTipo.get(card);
    if (!k) { k = chaveDoTipo(ORDEM_DOS_TIPOS[r], card); chavesDoTipo.set(card, k); }
    return k;
  }
  function compareCardOrder(a, b) {
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return compareCardNumbers(a && a.number, b && b.number);
    const ra = regraDosTipos(a);
    const rb = regraDosTipos(b);
    if (ra !== rb) return ra - rb;
    if (ra >= 0) {
      const ka = chaveGuardada(ra, a);
      const kb = chaveGuardada(ra, b);
      for (let i = 0; i < ka.length; i++) {
        if (ka[i] === kb[i]) continue;
        const r = typeof ka[i] === "string" ? ORDEM_NATURAL.compare(ka[i], kb[i]) : (ka[i] < kb[i] ? -1 : 1);
        if (r) return r;
      }
    }
    return compareCardNumbers(a.number, b.number);
  }

  function normalize(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  // Chave do ARTISTA (2026-10-17): o catálogo traz o mesmo ilustrador com
  // grafias diferentes ("takuyoa" 384 cartas e "Takuyoa" 2; "Juan Diego León"
  // e "Leon"; aspas retas e curvas). Caixa, acento e pontuação não separam
  // gente — a lista de Artistas junta pela chave e a página do artista filtra
  // por ela, senão o cartão diria 51 cartas e a página abriria 28.
  function artistKey(value) {
    return normalize(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function escapeAttribute(value) {
    return escapeHtml(value).replace(/`/g, "&#096;");
  }

  // Cor vinda de dado NÃO confiável (tags importadas/perfil público de outro
  // usuário) interpolada em style="...": só passa #hex — qualquer outra coisa
  // vira vazio (senão dava pra quebrar o atributo e injetar markup).
  function safeColor(value) {
    const s = String(value || "").trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : "";
  }

  function speciesName(name) {
    return String(name || "")
      .replace(/\b(VMAX|VSTAR|ex|EX|GX|V-UNION|V)\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Tipos de Pokémon (slugs em inglês, na ordem canônica) e cores associadas.
  const POKEMON_TYPES = [
    "normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison",
    "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"
  ];

  const TYPE_COLORS = {
    normal: "#9fa19f", fire: "#e62829", water: "#2980ef", electric: "#fac000",
    grass: "#3fa129", ice: "#3dcef3", fighting: "#ff8000", poison: "#9141cb",
    ground: "#915121", flying: "#81b9ef", psychic: "#ef4179", bug: "#91a119",
    rock: "#afa981", ghost: "#704170", dragon: "#5060e1", dark: "#50413f",
    steel: "#60a1b8", fairy: "#ef70ef"
  };

  const REGION_BY_GENERATION = {
    1: "Kanto", 2: "Johto", 3: "Hoenn", 4: "Sinnoh", 5: "Unova",
    6: "Kalos", 7: "Alola", 8: "Galar", 9: "Paldea"
  };

  function typeLabel(slug) {
    const translated = t(`type.${slug}`);
    return translated === `type.${slug}` ? slug : translated;
  }

  function regionForGeneration(generation) {
    return REGION_BY_GENERATION[Number(generation)] || "";
  }

  // Numeral romano de 0–9 (gerações Pokémon). Fora desse intervalo devolve o
  // próprio número como texto.
  function toRoman(value) {
    const numerals = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];
    return numerals[Number(value)] || String(value);
  }

  function typesForDex(dexId) {
    const map = window.TCG_POKEMON_TYPES || {};
    return map[dexId] || [];
  }

  // Busca de cartas pela BORDA (/api/search, D1): responde os mesmos campos do
  // search-index (i/n/s/u/t/c/r/k) + g (jogo), em poucos KB — indexa nome, set,
  // número e artista por prefixo de palavra. game "all" busca em TODOS os
  // jogos numa consulta só (o Explorar).
  // Erro NÃO desliga mais a sessão inteira: era um kill-switch — um único
  // 500/429 transitório calava a ponte até um F5, e o fallback é baixar o
  // catálogo COMPLETO (minutos de skeleton no celular). Agora é pausa com
  // prazo: soluço (5xx/429) = 30s; desligada de propósito (503 {off:1} = banco
  // ainda não ligado; 404 = dev sem Function) = 5min e re-sonda sozinha. Quem
  // chama trata null como "use o caminho estático de sempre" — a borda
  // acelera, nunca erra na cara do usuário.
  let searchApiPausaAte = 0;
  async function searchApi(game, consulta, limite) {
    if (Date.now() < searchApiPausaAte) return null;
    try {
      const r = await fetch("/api/search?game=" + encodeURIComponent(game)
        + "&q=" + encodeURIComponent(consulta) + "&limit=" + (limite || 60));
      if (!r.ok) {
        let off = 0;
        try { off = (await r.json()).off; } catch (e) { /* corpo não-JSON (ex.: 404 do dev) */ }
        searchApiPausaAte = Date.now() + (off || r.status === 404 ? 300e3 : 30e3);
        return null;
      }
      const j = await r.json();
      return Array.isArray(j.c) ? j.c : null;
    } catch (e) { return null; }               // rede oscilou: a próxima tecla tenta de novo
  }

  // Busca COMPLETA pela borda (/api/search &full=1, 27/09/2026): TODAS as
  // cartas que casam (até 10 mil), da mais relevante pra menos, já no formato
  // do chunk e com os preços — o que o Explorar precisa pra mostrar e ordenar
  // o resultado inteiro sem baixar os chunks dos sets. Antes ele pedia 60
  // cartas e dizia "60 resultados" pra uma busca que tem 370.
  // Devolve { cards, pricing, total, truncated } ou null (borda fora ou
  // resposta sem o modo completo) — quem chama cai no caminho estático.
  // Cada carta sai com `game` e `_x` (quantos termos casaram como palavra
  // inteira, o sinal de relevância da borda — ver searchRelevance).
  async function searchApiFull(game, consulta) {
    if (Date.now() < searchApiPausaAte) return null;
    try {
      const r = await fetch("/api/search?game=" + encodeURIComponent(game)
        + "&q=" + encodeURIComponent(consulta) + "&full=1");
      if (!r.ok) {
        let off = 0;
        try { off = (await r.json()).off; } catch (e) { /* corpo não-JSON (ex.: 404 do dev) */ }
        searchApiPausaAte = Date.now() + (off || r.status === 404 ? 300e3 : 30e3);
        return null;
      }
      const j = await r.json();
      // Sem `p` é a resposta curta (Function de antes do modo completo): não
      // traz carta pronta pra grade, então quem chama usa o caminho estático.
      if (!j || !Array.isArray(j.c) || !j.p || typeof j.p !== "object") return null;
      const pricing = {};
      Object.keys(j.p).forEach((g) => Object.assign(pricing, j.p[g]));
      const cards = j.c.filter((c) => c && c.id).map((c) => {
        const card = Object.assign({}, c, { game: c.g || game });
        delete card.g; delete card.x;
        card._x = Number(c.x) || 0;
        return card;
      });
      const total = Math.max(Number(j.t) || 0, cards.length);
      return { cards, pricing, total, truncated: total > cards.length };
    } catch (e) { return null; }
  }

  // setTotal das cartas que vieram da BORDA (o D1 não guarda o total do set):
  // sem ele o código sai "063" em vez de "063/197" no tile, e a busca por
  // código impresso ("9/94") não confere a fração. O manifest de cada jogo tem
  // o `total` de cada set (o mesmo número que o chunk grava em setTotal) e é
  // leve — o mesmo que a paleta já baixa pro quick-add por código. Devolve
  // true se alguma carta ganhou total (quem chama redesenha os rótulos).
  async function enrichSetTotals(cards) {
    const faltam = (cards || []).filter((c) => c && !c.setTotal && c.setId && c.game);
    if (!faltam.length) return false;
    const jogos = unique(faltam.map((c) => c.game));
    const metas = await Promise.all(jogos.map((g) => cmdkLoadGameMeta(g).catch(() => null)));
    let mudou = false;
    jogos.forEach((g, i) => {
      const manifest = metas[i] && metas[i].manifest;
      if (!manifest || !Array.isArray(manifest.sets)) return;
      // O mesmo id de set existe em mais de um idioma (EN/PT do Pokémon): a
      // chave é id + idioma, com o id sozinho de reserva.
      const totais = new Map();
      manifest.sets.forEach((s) => {
        if (!s || !s.id || !s.total) return;
        totais.set(`${s.id}|${s.language || ""}`, s.total);
        if (!totais.has(s.id)) totais.set(s.id, s.total);
      });
      faltam.forEach((c) => {
        if (c.game !== g) return;
        const total = totais.get(`${c.setId}|${c.language || ""}`) || totais.get(c.setId);
        if (!total) return;
        c.setTotal = total;
        delete c._haystack; // o haystack memoizado não tinha as frações
        mudou = true;
      });
    });
    return mudou;
  }

  // RELEVÂNCIA de uma carta pra uma busca (a ordenação "Mais relevantes"):
  // por termo, 3 se é uma palavra INTEIRA do nome, 2 se começa uma palavra do
  // nome, 1 se aparece no meio do nome, 0 se só casou fora do nome (set,
  // artista…). Termo numérico vale 3 quando é o NÚMERO da carta (em qualquer
  // escrita) — "94" põe a carta 94 antes das cartas do set de 94. O nome inclui
  // nameEn/nameJp/pokemonName quando a carta os tem. Empate = mesma relevância;
  // quem ordena desempata pelo valor.
  // Carta de nome SEM letra latina (japonesa/chinesa vinda da borda, que não
  // traz o nameEn): o nome não diz nada sobre "mew", mas a borda achou a carta
  // por uma palavra — `_x` diz quantos termos casaram como palavra inteira, e
  // o resto casou como prefixo. É o que impede a ミュウ de cair atrás de todos
  // os Mewtwo numa busca por "mew".
  // Mesmas palavras e mesma lista de palavras-função da borda (termosDaBusca
  // em functions/api/_search-sql.js).
  const RELEVANCIA_STOP = new Set(["the", "of", "a", "an", "and", "to", "de", "da", "do", "la", "el"]);
  const palavrasDe = (texto) => normalize(texto).split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
  let relevanciaCache = { q: null, termos: [] };
  function relevanceTerms(rawQuery) {
    const q = String(rawQuery || "");
    if (q === relevanciaCache.q) return relevanciaCache.termos;
    const todas = palavrasDe(q);
    const uteis = todas.filter((w) => !RELEVANCIA_STOP.has(w));
    const termos = unique(uteis.length ? uteis : todas).slice(0, 5);
    relevanciaCache = { q, termos };
    return termos;
  }
  function searchRelevance(card, rawQuery) {
    const termos = relevanceTerms(rawQuery);
    if (!card || !termos.length) return 0;
    const nome = normalize([card.name, card.nameEn, card.nameJp, card.pokemonName].filter(Boolean).join(" "));
    const doNome = palavrasDe(nome);
    let codigos = null;
    let pontos = 0, textuais = 0, noNome = 0;
    for (const t of termos) {
      if (/^\d+$/.test(t)) {
        if (!codigos) codigos = cardCodeForms(card).map((f) => normalize(f));
        if (codigos.includes(t) || codigos.includes(String(parseInt(t, 10)))) pontos += 3;
        continue;
      }
      textuais++;
      if (doNome.includes(t)) { pontos += 3; noNome++; }
      else if (doNome.some((w) => w.startsWith(t))) { pontos += 2; noNome++; }
      else if (nome.includes(t)) { pontos += 1; noNome++; }
    }
    if (!noNome && textuais && typeof card._x === "number" && !/[a-z]/.test(nome)) {
      // _x da borda conta também os termos numéricos e de uma letra (casam
      // sempre por igualdade): tira esses pra sobrar só os textuais inteiros.
      const fixos = termos.filter((t) => /^\d+$/.test(t) || Array.from(t).length === 1).length;
      const inteiros = Math.max(0, Math.min(textuais, card._x - fixos));
      pontos += 3 * inteiros + 2 * (textuais - inteiros);
    }
    return pontos;
  }

  // Índice de busca ESTÁTICO do jogo (data/<jogo>/search-index.json): só
  // id/nome/set/número + facetas, gerado no build. É o caminho de baixo quando a
  // borda não responde — e a fonte das facetas, que a API não fornece.
  // Cacheia a PROMESSA, não o resultado: um segundo pedido no meio do download
  // não pode baixar de novo (no Magic são 8 MB). Erro descarta o cache pra
  // próxima busca tentar outra vez.
  // Vive aqui (e não no editor de decks, de onde saiu) porque a página de listas
  // precisa do mesmo índice — duas cópias divergiriam na primeira correção.
  const searchIndexCache = {};
  const searchIndexReady = {};
  function loadSearchIndex(game) {
    if (searchIndexCache[game]) return searchIndexCache[game];
    const p = (async () => {
      try {
        const r = await fetch(gameDataDir(game) + "search-index.json");
        if (r.ok) {
          const raw = await r.json();
          // Formato compacto ({ d: dicionários, c: cartas com índices }):
          // re-expande uma vez, pra quem consome ver strings normais.
          const d = raw.d || {};
          const back = (key, i) => (i == null ? "" : ((d[key] || [])[i] || ""));
          return (raw.c || []).map((e) => ({
            i: e.i, n: e.n, u: e.u, c: e.c,
            s: back("s", e.s), t: back("t", e.t), r: back("r", e.r), k: back("k", e.k)
          }));
        }
      } catch (e) { /* sem índice: monta do catálogo abaixo */ }
      // Local/dev (o índice é gerado no build): monta a partir do catálogo, que
      // aqui é a amostra pequena. Mesma forma de dado — quem busca não vê diferença.
      // Se ATÉ o catálogo falhar (blip de rede), deixa REJEITAR: o handler lá
      // embaixo descarta o cache e a próxima busca tenta de novo. Um catch que
      // resolvia [] aqui marcava o índice como "pronto e vazio" — decks/listas
      // passavam a pular a API da borda (searchIndexLoaded === true) e TODA
      // busca voltava zerada até recarregar a página.
      const cat = await loadGameCatalog(game, gameDataDir(game), null);
      return (cat.cards || []).map((c) => ({
        i: c.id, n: c.name, s: c.set, u: c.number,
        t: c.cardType, c: c.cost, r: c.rarity,
        k: c.ink || c.opColor || c.color || c.colorId || c.types || c.attribute
      }));
    })();
    searchIndexCache[game] = p;
    p.then(
      () => { searchIndexReady[game] = true; },
      () => { if (searchIndexCache[game] === p) delete searchIndexCache[game]; }
    );
    return p;
  }
  function searchIndexLoaded(game) { return !!searchIndexReady[game]; }

  // src/backup-import.js sob demanda (ver o comentário no export). O backup.html
  // o carrega estático (precisa do lastImportSnapshot síncrono no load); nas
  // outras páginas ele só desce se alguém escolher um arquivo no menu da conta.
  let backupImportCarregando = null;
  function carregaBackupImport() {
    if (window.TCGBackupImport) return Promise.resolve(true);
    if (!backupImportCarregando) {
      backupImportCarregando = injectScript("src/backup-import.js").then((ok) => { if (!ok) backupImportCarregando = null; return ok; });
    }
    return backupImportCarregando;
  }
  function viaBackupImport(nome) {
    return function (file) {
      return carregaBackupImport().then((ok) => {
        const mod = ok && window.TCGBackupImport;
        if (!mod || typeof mod[nome] !== "function") { alert(t("error.import")); return undefined; }
        return mod[nome](file);
      });
    };
  }

  window.TCGShared = {
    createCollectionStore,
    // Importação de backup/CSV: bloco FRIO (só roda quando a pessoa escolhe um
    // arquivo), então mora em src/backup-import.js e desce sob demanda. O
    // módulo substitui estes três pelas funções de verdade ao carregar.
    importBackupJson: viaBackupImport("importJson"),
    importCsvFile: viaBackupImport("importGenericCsv"),
    importDexCsvFile: viaBackupImport("importDexCsv"),
    treatLabel,
    TREAT_NOISE,
    createFavoritesStore,
    createDexOwnedStore,
    readDexProgress,
    writeDexProgress,
    dexAutoMarkEnabled,
    setDexAutoMark,
    createWishlistStore,
    createPriceStore,
    createListStore,
    isStandalonePWA,
    canInstallPWA,
    pwaInstallFlow,
    marcaPasso,
    logEvento,
    setOrigemCadastro,
    PASSOS_KEY,
    defaultVariant,
    cardVariants,
    CARD_CONDITIONS,
    DEFAULT_CONDITION,
    cardVariantPairs,
    variantTile,
    gridViewValue,
    applyGridViewClasses,
    refreshTileOwnership,
    gameKey,
    handleOwnedTileClick,
    handleRemoveOneTileClick,
    handleAddTileClick,
    handleGroupedAddClick,
    variantDisplayLabel,
    flashTileAdded,
    handleWantTileClick,
    createCardPreview,
    t,
    tn,
    getLanguage,
    getLocale,
    getCardLang,
    setCardLang,
    getCurrency,
    loadFxRates,
    sumCardsValue,
    formatMoney: fmtMoney,
    parseMoney,
    moneyInput,
    mergeData, // exposto p/ testes (offline) e diagnóstico
    convertMoney,
    applyGameAccent,
    gameColorsEnabled,
    setGameColors,
    GAME_SLUGS,
    GAME_COLOR,
    gameTagHtml,
    textOnColor,
    gameLabel,
    setDisplayName,
    setOriginalName,
    setSerieDisplayName,
    normalizeGame,
    gameDataDir,
    getThemePref,
    setTheme,
    setLanguage,
    setCurrency,
    sensitiveEnabled,
    setSensitive,
    getProfile,
    renderDashProfile,
    setProfile,
    normalizeHandle,
    currentUser,
    collectionCounts,
    portfolioValueTotal,
    publicProfileUrl,
    saleFolderSlugs,
    adminChamada,
    adminRpc,
    // fetch no Supabase com a sessão (renova o token velho antes). Nasceu pro
    // push; o blog (editor e o "sou editor?") usa o mesmo, em vez de repetir
    // a renovação — que é single-flight e não pode ter duas cópias.
    authedFetch: pushAuthedFetch,
    partnerReport,
    experimento,
    pushProfile,
    handleAvailable,
    fetchPublicProfile,
    publishProfile,
    sendMagicLink,
    oauthSignIn,
    getSession,
    getSyncStatus,
    authSignOut,
    getLastAccount,
    forgetLastAccount,
    createShare,
    fetchShare,
    hasConsent,
    setConsent,
    setGameFilterScope,
    initGameFilterSelects,
    gameFilterFromUrl,
    VINTAGE_FILTER,
    VINTAGE_COLOR,
    isVintageCard,
    cardMatchesGameFilter,
    stampGameFilter,
    markGameFilterChip,
    listShares,
    listShareZones,
    listMyShares,
    updateShare,
    deleteShare,
    cardValue,
    usdForVariant,
    gradedValue,
    gradedGradeText,
    gradedBadgeHtml,
    gradedSlabsValued,
    gradedTotalValue,
    gradedCardIds,
    collectionLoadIds,
    collectionValueLines,
    collectionNetWorth,
    valueSnapshot,
    valueHistory,
    saneiaHistorico,
    recordValueSnapshot,
    currencySymbol: saleCurrencySymbol,
    distBarsHtml,
    memoValue,
    createSoldStore,
    createCostsStore,
    createManualItemsStore,
    createWishTargetsStore,
    readSoldList,
    soldValues,
    getSaleFeePct,
    setSaleFeePct,
    moneyToCurrent,
    snapshotKeys,
    toastUndo,
    initSubnavScrollHint, // abas da Coleção usam o mesmo desbotado da subnav
    // Materializa as escritas adiadas AGORA. Quem tira um snapshot pra desfazer
    // precisa disto: sem o flush, o timer do scheduleWrite dispara depois do
    // restore e regrava por cima o que o usuário acabou de desfazer.
    canvasCardHelpers,
    baixarCanvasPng,
    flushPendingWrites: flushWrites,
    // Stores que gravam chave SINCRONIZADA com localStorage.setItem direto
    // (decks/binders/vendas/graded/pastas/histórico) precisam avisar o laço de
    // sync — sem isto a edição espera a varredura de 5 min em vez dos 20 s.
    marcaSuja,
    notifyStorageFull,
    mostraErroDeCatalogo,
    vibrar,
    compartilharLink,
    loadPriceDeltas7d,
    basePricingId,
    sameCardKey,
    ownedSameCardIndex,
    otherLanguageOwned,
    getAnyLangProgress,
    setAnyLangProgress,
    contributePrice,
    toBrl,
    communityPricesEnabled,
    setCommunityPrices,
    logDeckView,
    fetchDeckViews,
    fetchTopViewed,
    findSellers,
    pushWishlist,
    cardLanguageFromId,
    spriteUrl,
    POKEMON_TYPES,
    TYPE_COLORS,
    REGION_BY_GENERATION,
    typeLabel,
    regionForGeneration,
    toRoman,
    typesForDex,
    cardFlag,
    cardFlagEmoji,
    cardLanguageLabel,
    normalizeCardLanguage,
    cardLangSigla,
    cardLanguageRegion,
    pickSetEdition,
    setLinkDropsName,
    localizedImg,
    cardImgChain,
    hoverThumb,
    caixaDeTexto,
    copiaTexto,
    toastSimples,
    SIZES_CARD_TILE,
    SIZES_BINDER_SLOT,
    cardImageSources,
    cardHasImage,
    cardBackPlaceholder,
    cardCode,
    cardCodeForms,
    numberSearchForms,
    cardLabel,
    matchesCardQuery,
    searchApi,
    searchApiFull,
    enrichSetTotals,
    searchRelevance,
    cmdkCardsByCode,
    awaitCatalog,
    loadCatalog,
    loadCatalogForCardIds,
    loadOwnedAcrossGames,
    loadOwnedFast,
    loadGameIndexSlice,
    loadSearchIndex,
    searchIndexLoaded,
    collectorModeEnabled,
    setCollectorMode,
    groupVariantsEnabled,
    setGroupVariants,
    initGroupVariantsChip,
    // Catálogo de UM jogo (pode ser diferente do jogo da sessão) — o construtor
    // de decks precisa disto: um deck de Lorcana aberto numa sessão Pokémon.
    loadGameCatalog,
    showSkeletons,
    uiEditorEnabled,
    setUiEditor,
    loadAllGamesCatalog,
    createCrossGameStores,
    mergedCollectionStore,
    mergedPriceStore,
    loadIndexesOnly,
    loadIndexSlice,
    fetchSetChunks,
    setIdForCard,
    mergedSetId,
    isBonusCard,
    // Exceções da Liga no Pokémon (Mew RGB, Classic Collection): o export
    // "Compra por Lista" (src/export-liga.js) usa a mesma regra da busca.
    ligaSpecialCode,
    ligaBonusName,
    createPager,
    debounce,
    addOptions,
    detailUrl,
    cardShareUrl,
    unique,
    compareCardNumbers,
    compareCardOrder,
    dotJoin,
    rarityRank,
    sortRarities,
    // A página de um set (detail.js) descobre a linha PELO set, não pela URL.
    GAME_LINES,
    lineScope,
    setCrumbs,
    jogoVintage,
    lineParamOf,
    normalize,
    artistKey,
    escapeHtml,
    escapeAttribute,
    safeColor,
    speciesName,
    CLOSE_ICON // o X de todo botão de fechar/remover (ver a definição)
  };

  // ===========================================================================
  // Login + sync na nuvem (Supabase), OPCIONAL. Sem SDK (CSP script-src 'self'):
  // tudo via fetch nos endpoints Auth (GoTrue) e REST (PostgREST). A URL e a
  // anon key são públicas (a segurança é a RLS por usuário). Local-first segue
  // sendo o padrão: sem login, nada muda.
  // ===========================================================================
  const SUPABASE_URL = "https://dlnalopazitfdgnmdguu.supabase.co";
  const SUPABASE_KEY = "sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL";
  const AUTH_ENABLED = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(SUPABASE_URL) && !!SUPABASE_KEY;
  const SESSION_KEY = "tcg-supabase-session-v1";
  // Stores sincronizados (binders ficam de fora por ora: têm fotos no IndexedDB,
  // que não sobem pra nuvem).
  const SYNC_KEYS = {
    collection: gameKey("collection-v3"),
    collectionMeta: gameKey("collection-meta-v1"),
    wishlist: gameKey("wishlist-v1"),
    wishlistMeta: gameKey("wishlist-meta-v1"),
    prices: gameKey("prices-v1"),
    binders: "tcg-collector-binders-all-v1", // binders são globais (cross-game)
    decks: "tcg-collector-decks-all-v1", // decks são globais (cada deck tem seu `game`)
    lists: LISTS_KEY, // listas são globais (cada lista tem seu `game`)
    folders: "tcg-collector-collection-folders-v1", // pastas da coleção (globais)
    sales: "tcg-collector-collection-sales-v1", // cartas à venda (globais)
    graded: "tcg-collector-collection-graded-v1", // cartas graduadas/slabs (globais)
    tags: TAGS_KEY, // tags custom (legado; migradas pras listas — ver migrateTagsToLists)
    sold: "tcg-collector-collection-sold-v1", // vendas realizadas (globais)
    costs: "tcg-collector-collection-costs-v1", // custo pago por carta×variante (globais)
    wishTargets: "tcg-collector-wishlist-targets-v1", // preço-alvo por carta da wishlist (globais)
    manual: MANUAL_ITEMS_KEY, // selados/itens manuais do Portfólio (globais)
    favorites: "tcg-collector-favorites-v1", // Pokémon favoritados (globais)
    favoritesMeta: "tcg-collector-favorites-meta-v1", // updatedAt p/ LWW dos favoritos
    dexOwned: "tcg-collector-dex-owned-v1", // Pokédex "já tenho" por dexId (global)
    dexOwnedMeta: "tcg-collector-dex-owned-meta-v1", // updatedAt p/ LWW do "já tenho"
    // Histórico do portfólio (v2: c=raw, b=graded, w=desejos). Campo NOVO no blob
    // ("history2") de propósito: o "history" antigo (v1, b=binders) fica ignorado
    // no pull — sincronizar o velho dentro do v2 misturaria semânticas.
    history2: gameKey("history-v2")
  };
  // Chaves de sync de um jogo ESPECÍFICO (o sync roda pra todos os jogos, não só
  // o da sessão — senão uma carta de One Piece marcada no PC só aparecia no
  // celular depois de entrar numa sessão One Piece lá). Globais são as mesmas.
  function syncKeysFor(game) {
    return Object.assign({}, SYNC_KEYS, {
      collection: gameKey("collection-v3", game),
      collectionMeta: gameKey("collection-meta-v1", game),
      wishlist: gameKey("wishlist-v1", game),
      wishlistMeta: gameKey("wishlist-meta-v1", game),
      prices: gameKey("prices-v1", game),
      history2: gameKey("history-v2", game)
    });
  }

  function authHeaders(token) {
    const h = { apikey: SUPABASE_KEY, "Content-Type": "application/json" };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }
  // Sessão de login num cookie (em vez de só localStorage). O domínio fica em
  // .sleevu.app — hoje o site é único (sleevu.app), mas escopar no domínio-pai é
  // inócuo e evita ter que re-logar caso uma área sob *.sleevu.app volte a existir.
  // Fora de *.sleevu.app (localhost, *.pages.dev) cai no localStorage — um cookie
  // .sleevu.app nem setaria ali. O cookie NÃO é HttpOnly (o cliente roda em JS,
  // como a localStorage de hoje), mas é Secure + SameSite=Lax e o CSP 'self' limita
  // XSS. Guardamos só o essencial (user enxuto p/ id+email) pra caber bem abaixo
  // do teto de 4KB do cookie.
  const COOKIE_NAME = "sleevu_session";
  const COOKIE_MAX_AGE = 60 * 24 * 3600; // ~60 dias; renovado a cada setSession
  function sharedCookieDomain() {
    return /(^|\.)sleevu\.app$/i.test(location.hostname) ? ".sleevu.app" : null;
  }
  function readCookie(name) {
    const m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
    return m ? decodeURIComponent(m[1]) : null;
  }
  function writeSessionCookie(value, domain) {
    let c = COOKIE_NAME + "=" + encodeURIComponent(value)
      + "; Path=/; Max-Age=" + COOKIE_MAX_AGE + "; SameSite=Lax; Secure";
    if (domain) c += "; Domain=" + domain;
    document.cookie = c;
  }
  function clearSessionCookie(domain) {
    let c = COOKIE_NAME + "=; Path=/; Max-Age=0; SameSite=Lax; Secure";
    if (domain) c += "; Domain=" + domain;
    document.cookie = c;
  }
  function readLocalSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch (e) { return null; }
  }
  function getSession() {
    if (sharedCookieDomain()) {
      const raw = readCookie(COOKIE_NAME);
      if (raw) { try { return JSON.parse(raw); } catch (e) { /* cookie corrompido */ } }
      return readLocalSession(); // migração: usuário já logado tinha no localStorage
    }
    return readLocalSession();
  }
  function setSession(s) {
    const domain = sharedCookieDomain();
    if (s) {
      // Enxuga o user (só id+email são usados) pra o cookie caber com folga.
      // `lang` é o idioma que o Supabase tem guardado pra esta conta (o e-mail
      // de entrada sai nele): fica aqui pra saber, sem pedido nenhum, se já
      // bate com o da interface (ver gravaIdiomaDoEmail).
      const trimmed = {
        access_token: s.access_token,
        refresh_token: s.refresh_token,
        user: s.user ? { id: s.user.id, email: s.user.email, lang: (s.user.user_metadata || s.user).lang } : s.user,
        ts: s.ts || Date.now()
      };
      if (domain) {
        writeSessionCookie(JSON.stringify(trimmed), domain);
        // Só descarta o localStorage legado se o cookie REALMENTE pegou — senão
        // um usuário já logado correria risco de cair (cookie = fonte única).
        if (readCookie(COOKIE_NAME)) { try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignora */ } }
      } else {
        try { localStorage.setItem(SESSION_KEY, JSON.stringify(trimmed)); } catch (e) { /* ignora */ }
      }
    } else {
      if (domain) clearSessionCookie(domain);
      try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignora */ }
    }
  }

  // --- Última conta usada NESTE navegador -------------------------------------
  // Guarda e-mail, primeiro nome e por onde a pessoa entrou (Google ou link
  // mágico). É o que permite a tela de login dizer "Continuar como Fernando"
  // com o e-mail à vista, em vez de pedir tudo de novo a cada volta.
  //
  // SOBREVIVE AO LOGOUT de propósito — é justamente o caso que a lembrança
  // serve. Por isso mora numa chave só dela, e não na sessão: o cookie de
  // sessão é apagado no logout e ainda tem teto de 4KB. Some quando a pessoa
  // pede ("entrar com outra conta"), quando a conta é excluída, ou quando ela
  // limpa os dados do site — é dado local, nunca sai deste navegador.
  //
  // Prefixo `sleevu-`: o wipe da exclusão de conta varre só `tcg-`, então esta
  // chave é apagada EXPLICITAMENTE lá (deleteAccountFlow) — o esquecimento é
  // uma decisão, não um efeito colateral do prefixo.
  const LAST_ACCOUNT_KEY = "sleevu-ultima-conta-v1";
  // A fila de erros do theme.js é ligada ao envio assim que dá — o envio lê
  // as constantes de sessão acima (TDZ se viesse antes; ver
  // tests/module-boot-order.test.mjs): erro que quebrar o resto deste arquivo
  // ainda sai.
  initErros();
  function rememberAccount(user) {
    const email = user && user.email;
    if (!email) return;
    const meta = user.user_metadata || {};
    const app = user.app_metadata || {};
    // `provider` do app_metadata é o provedor da conta no Supabase: "google" em
    // quem entrou pelo Google, "email" no link mágico. É ele que decide QUAL
    // atalho a tela oferece — mostrar o botão do Google pra quem só usa link
    // mágico mandaria a pessoa pra um fluxo que ela nunca fez (e que pode nem
    // existir com aquele e-mail).
    const via = app.provider === "google" ? "google" : "email";
    // Só o primeiro nome, como o próprio Google faz: cabe no botão sem quebrar
    // linha e é o que a pessoa reconhece. Sem nome (link mágico não tem), o
    // botão mostra só o e-mail.
    const nome = String(meta.full_name || meta.name || "").trim().split(/\s+/)[0] || "";
    try {
      localStorage.setItem(LAST_ACCOUNT_KEY, JSON.stringify({ email, nome, via, ts: Date.now() }));
    } catch (e) { /* ignora */ }
  }
  function getLastAccount() {
    try {
      const c = JSON.parse(localStorage.getItem(LAST_ACCOUNT_KEY) || "null");
      return c && c.email ? c : null;
    } catch (e) { return null; }
  }
  function forgetLastAccount() {
    try { localStorage.removeItem(LAST_ACCOUNT_KEY); } catch (e) { /* ignora */ }
  }

  // Pra onde o login volta. Normalmente, pra esta mesma página (o hash com os
  // tokens é lido pelo consumeAuthRedirect). Quando o login foi pedido PELO
  // APP (Capacitor, mobile/README.md), o app abriu esta página no navegador do
  // sistema com ?app=<desafio PKCE> e o login.js guardou o desafio aqui: aí o
  // link mágico e o Google voltam pro app (app.sleevu://login?code=…), e só o
  // app — que guarda o segredo do desafio — troca o código por sessão. Quem
  // interceptar o link não entra. Desafio fora do formato = login normal.
  function voltaDoLogin() {
    let app = null;
    try { app = JSON.parse(sessionStorage.getItem("sleevu-login-app") || "null"); } catch (e) { /* sem storage */ }
    if (app && /^[\w-]{43,128}$/.test(app.c) && /^(s256|plain)$/.test(app.m)) {
      return { redirect: "app.sleevu://login", pkce: { code_challenge: app.c, code_challenge_method: app.m } };
    }
    return { redirect: window.location.origin + window.location.pathname, pkce: null };
  }
  async function sendMagicLink(email, captchaToken) {
    const { redirect, pkce } = voltaDoLogin();
    // Turnstile (Cloudflare): com a proteção de captcha LIGADA no Supabase Auth,
    // o token vai em gotrue_meta_security e o Supabase valida no siteverify.
    // Sem token (widget bloqueado/omitido), o campo fica de fora — funciona
    // enquanto a proteção estiver desligada e falha explícito quando ligada.
    // `data.lang` (só o código do idioma, nada mais) vira user_metadata na
    // CRIAÇÃO da conta e é o que o modelo do e-mail lê pra escolher o texto
    // (supabase/email-templates). Pra quem já tem conta o GoTrue ignora o
    // `data` do /otp — nesses casos o idioma vai pelo gravaIdiomaDoEmail.
    const body = Object.assign({ email, create_user: true, data: { lang: currentLanguage } }, pkce);
    if (captchaToken) body.gotrue_meta_security = { captcha_token: captchaToken };
    const res = await fetch(`${SUPABASE_URL}/auth/v1/otp?redirect_to=${encodeURIComponent(redirect)}`, {
      method: "POST", headers: authHeaders(), body: JSON.stringify(body)
    });
    if (res.ok) return { ok: true };
    // O motivo IMPORTA: um `return res.ok` seco escondeu por dias que o Supabase
    // estava rejeitando TODO login com captcha_failed (secret do Turnstile
    // errado no painel) — o usuário via "não consegui enviar" e achava que era
    // o e-mail dele. error_code é o campo do GoTrue; msg é o texto cru.
    let code = "", msg = "";
    try { const b = await res.json(); code = b.error_code || ""; msg = b.msg || b.message || ""; } catch (e) { /* corpo não-JSON */ }
    return { ok: false, status: res.status, code, msg };
  }
  // Login social (hoje só Google). O Supabase faz o trabalho todo: /authorize
  // manda pro consentimento do provedor e, na volta, devolve os tokens no MESMO
  // formato do link mágico — #access_token=…&refresh_token=… — que o
  // consumeAuthRedirect logo abaixo já sabe ler. Por isso não há nenhum
  // tratamento de sessão novo aqui: é uma navegação e mais nada.
  //
  // Sem captcha de propósito: a proteção do Turnstile no Supabase cobre otp/
  // signup, não o /authorize — quem valida o usuário é o Google.
  //
  // É `location.href` (navegação de topo), não fetch: o fluxo OAuth precisa
  // trocar de origem duas vezes e depende dos cookies do Google. A CSP não
  // atrapalha — `form-action 'self'` vale pra <form>, não pra navegação.
  //
  // `extras` viaja de carona até o provedor: o GoTrue repassa pro /authorize do
  // Google todo parâmetro de query que não seja dele (só os que ele controla —
  // redirect_uri, state, code_challenge… — são removidos). É assim que o
  // `login_hint` do atalho da última conta faz o Google já vir com a conta
  // certa escolhida, pulando o seletor pra quem segue logado lá. Se algum dia
  // o hint for ignorado, o pior que acontece é aparecer o seletor de sempre.
  function oauthSignIn(provider, extras) {
    const { redirect, pkce } = voltaDoLogin();
    let url = `${SUPABASE_URL}/auth/v1/authorize?provider=${encodeURIComponent(provider)}` +
      `&redirect_to=${encodeURIComponent(redirect)}`;
    Object.entries(Object.assign({}, extras, pkce)).forEach(([chave, valor]) => {
      if (valor) url += `&${encodeURIComponent(chave)}=${encodeURIComponent(valor)}`;
    });
    window.location.href = url;
  }
  // O e-mail de entrada sai no idioma da interface (2026-11-28). O modelo do
  // Supabase lê `user_metadata.lang`, e o `data` do /otp só grava na criação da
  // conta — quem já existe (e quem entrou pelo Google) precisa gravar por aqui,
  // com a sessão aberta. Só pede quando o idioma guardado NÃO bate com o da
  // interface (`user.lang`, que o setSession mantém na sessão, vem do próprio
  // Supabase), então não é um pedido por página: é um por conta nova e um por
  // troca de idioma — o setLanguage recarrega, e a página seguinte vê a
  // diferença. Uma tentativa por aba e idioma (sessionStorage): sem rede ou com
  // token vencido não vira um laço. PUT /user mescla o `data`, o nome vindo do
  // Google não se perde, e não manda e-mail nenhum.
  function gravaIdiomaDoEmail(s) {
    const k = "sleevu-lang-email";
    try { if (sessionStorage.getItem(k) === currentLanguage) return; sessionStorage.setItem(k, currentLanguage); } catch (e) { /* sem storage: tenta */ }
    fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: "PUT", headers: authHeaders(s.access_token), body: JSON.stringify({ data: { lang: currentLanguage } })
    }).then((r) => {
      const n = r.ok && getSession();
      if (n && n.user && n.user.id === s.user.id) { n.user.lang = currentLanguage; setSession(n); }
    }).catch(() => { /* a próxima aba tenta de novo */ });
  }
  async function fetchAuthUser(token) {
    try { const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: authHeaders(token) }); return r.ok ? r.json() : null; } catch (e) { return null; }
  }
  // Single-flight: o refresh_token do Supabase é de uso único (rotaciona). Se dois
  // refresh disparassem juntos (loop de 20s + visibilitychange), o segundo
  // receberia invalid_grant e deslogaria o usuário. Aqui um refresh em andamento
  // é compartilhado.
  let refreshInFlight = null;
  function refreshSession() {
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = (async () => {
      const s = getSession();
      if (!s || !s.refresh_token) return null;
      try {
        const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
          method: "POST", headers: authHeaders(), body: JSON.stringify({ refresh_token: s.refresh_token })
        });
        // Só 400/401 dizem que o refresh token não vale mais (girado em outra
        // aba, revogado, conta apagada). 429/5xx é a nuvem soluçando: deslogar
        // aí jogava a pessoa pra fora por um engasgo do Supabase (2026-10-08).
        if (r.status === 400 || r.status === 401) { setSession(null); return null; }
        if (!r.ok) return s;
        const j = await r.json();
        const ns = { access_token: j.access_token, refresh_token: j.refresh_token, user: j.user, ts: Date.now() };
        setSession(ns);
        return ns;
      } catch (e) { return s; } // erro de rede: mantém a sessão, tenta de novo depois
    })();
    return refreshInFlight.finally(() => { refreshInFlight = null; });
  }
  async function authSignOut() {
    const s = getSession();
    // Remove a assinatura de push ANTES de derrubar a sessão: senão a linha em
    // push_subs fica órfã (o robô segue notificando a wishlist da conta antiga
    // neste navegador — e mistura contas se outra logar e ativar push aqui).
    try { await pushWishlist.disable(); } catch (e) { /* best-effort */ }
    if (s) { try { await fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: "POST", headers: authHeaders(s.access_token) }); } catch (e) { /* ignora */ } }
    setSession(null);
    // Saiu: a marca de "entrando" não pode sobreviver ao logout (senão a página
    // de login abriria travada na tela de carregamento).
    try { sessionStorage.removeItem("sleevu-entrando"); } catch (e) { /* ignora */ }
    window.location.reload();
  }
  // Volta do e-mail: tokens vêm no hash (#access_token=...&refresh_token=...).
  async function consumeAuthRedirect() {
    if (!window.location.hash || window.location.hash.indexOf("access_token") < 0) return null;
    const p = new URLSearchParams(window.location.hash.slice(1));
    const access_token = p.get("access_token");
    const refresh_token = p.get("refresh_token");
    history.replaceState(null, "", window.location.pathname + window.location.search);
    if (!access_token) return null;
    const user = await fetchAuthUser(access_token);
    if (!user) return null;
    const s = { access_token, refresh_token, user, ts: Date.now() };
    setSession(s);
    // Único ponto por onde TODO login passa (link mágico e Google voltam pelo
    // mesmo hash), e o único em que o user vem inteiro — o setSession enxuga o
    // objeto pra caber no cookie e perde nome e provedor.
    rememberAccount(user);
    marcarSignup(user);
    return s;
  }

  // --- Sync (merge sem perder dados) ---
  // `cache` opcional: Map storageKey -> valor já parseado, compartilhado por
  // várias chamadas seguidas. Das 18 chaves de um snapshot, 12 são GLOBAIS
  // (binders, decks, pastas, vendas, graded, tags, custos…) — as mesmas em todo
  // jogo. Sem o cache, uma passada pelos 13 jogos reparseava esses 12 blobs 13
  // vezes: 156 JSON.parse redundantes por rodada, e o de decks/binders não é
  // pequeno. Quem passa o cache é o syncPush; o resto chama sem ele e nada muda.
  function localSnapshot(game, cache) {
    const keys = game ? syncKeysFor(game) : SYNC_KEYS;
    const out = {};
    Object.entries(keys).forEach(([k, key]) => {
      if (cache && cache.has(key)) { const v = cache.get(key); if (v) out[k] = v; return; }
      let v = null;
      try { v = JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { /* ignora */ }
      if (cache) cache.set(key, v);
      if (v) out[k] = v;
    });
    return out;
  }
  // Devolve false se alguma chave não coube (o boot não dá a versão da nuvem
  // por vista: o próximo baixa a linha e tenta gravar de novo).
  function writeSnapshot(data, game) {
    if (!data) return true;
    const keys = game ? syncKeysFor(game) : SYNC_KEYS;
    let gravou = true;
    Object.entries(keys).forEach(([k, key]) => {
      if (data[k] == null) return;
      // Descarta escrita pendente STALE da mesma chave: as stores em memória
      // ainda têm o estado pré-merge, e o flush (timer/pagehide do reload)
      // regravaria o snapshot antigo por cima do mesclado — a perda propagaria
      // no próximo push. Perder o clique dos últimos ~250ms é o custo aceitável.
      pendingWrites.delete(key);
      // Escrita DIRETA (não passa pelo scheduleWrite): marca a chave à mão pro
      // laço de sync não dormir sobre um dado que acabou de mudar no disco.
      marcaSuja(key);
      // Cota cheia (iPhone perto do teto) lançava aqui pra fora do boot: a pílula
      // "Carregando" ficava na tela e o laço de sync nunca ligava. Agora avisa e
      // segue; o push que vem logo depois leva o mesclado pra nuvem do mesmo jeito.
      try { localStorage.setItem(key, JSON.stringify(data[k])); } catch (e) { gravou = false; notifyStorageFull(); }
    });
    return gravou;
  }
  // LWW-element-set por carta: para cada id, compara o "presente mais novo"
  // (mod) com o "apagado mais novo" (del); se a exclusão for mais recente que a
  // última edição, a carta fica de fora (e o tombstone é mantido pra propagar).
  // Uma edição com mod > del "revive". Cartas legadas sem timestamp contam como
  // mod=0 (sobrevivem até serem apagadas explicitamente em algum dispositivo).
  const TOMBSTONE_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 1 ano
  const TOMBSTONE_MAX = 4000;
  function pruneTombstones(del) {
    const cutoff = Date.now() - TOMBSTONE_TTL_MS;
    let ids = Object.keys(del).filter((id) => (Number(del[id]) || 0) >= cutoff);
    if (ids.length > TOMBSTONE_MAX) {
      ids = ids.sort((x, y) => (Number(del[y]) || 0) - (Number(del[x]) || 0)).slice(0, TOMBSTONE_MAX);
    }
    const out = {};
    ids.forEach((id) => { out[id] = Number(del[id]) || 0; });
    return out;
  }
  // Decide, por carta, se ela vive (e com qual mod-ts) ou morre. presentTs só
  // conta para lados que de fato têm a carta. Retorna { live, mod } ou null.
  function resolveCard(aHas, aMod, bHas, bMod, aDel, bDel) {
    const presentTs = Math.max(aHas ? aMod : 0, bHas ? bMod : 0);
    const delTs = Math.max(aDel, bDel);
    if (delTs > 0 && delTs > presentTs) return null; // exclusão vence
    return { live: true, mod: presentTs };
  }
  // Cópia isolada de uma entrada de coleção. A forma é sempre a mesma e tem
  // dois níveis — { variante: { condição: quantidade } } —, então o
  // JSON.parse(JSON.stringify(...)) que estava aqui era serializar e reparsear
  // um objeto de três chaves. Parece pouco; multiplicado pelas cartas de uma
  // coleção grande vira o custo dominante do merge, e o merge roda DUAS vezes
  // (base + mesclado) em TODA navegação de quem está logado.
  // A cópia continua profunda no que importa: mexer no resultado não altera o
  // objeto de origem, que é o que o passo de empate abaixo depende.
  function copiaEntrada(entry) {
    const out = {};
    for (const variante in entry) {
      const conds = entry[variante];
      if (!conds || typeof conds !== "object") { out[variante] = conds; continue; }
      const copia = {};
      for (const cond in conds) copia[cond] = conds[cond];
      out[variante] = copia;
    }
    return out;
  }
  function mergeCollection(aCol, aMeta, bCol, bMeta) {
    aCol = aCol || {}; bCol = bCol || {};
    aMeta = normalizeMeta(aMeta); bMeta = normalizeMeta(bMeta);
    const ids = new Set([].concat(Object.keys(aCol), Object.keys(bCol), Object.keys(aMeta.del), Object.keys(bMeta.del)));
    const collection = {}; const mod = {}; const del = {};
    ids.forEach((id) => {
      const aHas = !!aCol[id], bHas = !!bCol[id];
      const r = resolveCard(aHas, Number(aMeta.mod[id]) || 0, bHas, Number(bMeta.mod[id]) || 0, Number(aMeta.del[id]) || 0, Number(bMeta.del[id]) || 0);
      if (!r) { del[id] = Math.max(Number(aMeta.del[id]) || 0, Number(bMeta.del[id]) || 0); return; }
      let entry;
      if (aHas && bHas) {
        const aTs = Number(aMeta.mod[id]) || 0;
        const bTs = Number(bMeta.mod[id]) || 0;
        if (aTs !== bTs) {
          // LWW por carta: o lado com a mudança MAIS RECENTE vence inteiro —
          // assim reduzir quantidade/vender uma cópia propaga entre devices
          // (o max por condição revertia qualquer redução pra sempre).
          entry = copiaEntrada(aTs > bTs ? aCol[id] : bCol[id]);
        } else {
          // Empate/sem timestamp (dados antigos): união com max por condição
          // — nunca perde carta na migração.
          entry = copiaEntrada(aCol[id]);
          Object.entries(bCol[id]).forEach(([variant, conds]) => {
            entry[variant] = entry[variant] || {};
            Object.entries(conds || {}).forEach(([cond, qty]) => {
              entry[variant][cond] = Math.max(Number(entry[variant][cond]) || 0, Number(qty) || 0);
            });
          });
        }
      } else {
        entry = copiaEntrada(aHas ? aCol[id] : bCol[id]);
      }
      if (entry && Object.keys(entry).length) { collection[id] = entry; if (r.mod > 0) mod[id] = r.mod; }
    });
    return { collection, meta: { mod, del: pruneTombstones(del) } };
  }
  function mergeWishlist(aW, aMeta, bW, bMeta) {
    aW = aW || {}; bW = bW || {};
    aMeta = normalizeMeta(aMeta); bMeta = normalizeMeta(bMeta);
    const ids = new Set([].concat(Object.keys(aW), Object.keys(bW), Object.keys(aMeta.del), Object.keys(bMeta.del)));
    const wishlist = {}; const mod = {}; const del = {};
    ids.forEach((id) => {
      const aList = Array.isArray(aW[id]) ? aW[id] : [];
      const bList = Array.isArray(bW[id]) ? bW[id] : [];
      const aTs = Number(aMeta.mod[id]) || 0;
      const bTs = Number(bMeta.mod[id]) || 0;
      const r = resolveCard(!!aList.length, aTs, !!bList.length, bTs, Number(aMeta.del[id]) || 0, Number(bMeta.del[id]) || 0);
      if (!r) { del[id] = Math.max(Number(aMeta.del[id]) || 0, Number(bMeta.del[id]) || 0); return; }
      // LWW por carta quando os timestamps diferem (remover UMA variante da
      // wishlist propaga); união só no empate/sem timestamp (migração).
      const list = (aList.length && bList.length && aTs !== bTs)
        ? (aTs > bTs ? aList : bList)
        : Array.from(new Set([].concat(aList, bList)));
      if (list.length) { wishlist[id] = list.slice(); if (r.mod > 0) mod[id] = r.mod; }
    });
    return { wishlist, meta: { mod, del: pruneTombstones(del) } };
  }
  // Merge de preços manuais: LWW POR CONDIÇÃO, não por variante. A versão
  // antiga trocava a entrada inteira pelo updatedAt (só data) — anotar o NM no
  // PC e o SP no celular em dias diferentes fazia o dia mais novo engolir o
  // bloco todo, e edições do mesmo dia em dois aparelhos empatavam (um lado era
  // descartado em silêncio). Agora cada condição decide pelo seu carimbo `at`
  // (ISO com hora, ver setPrice); entrada antiga sem `at` cai no updatedAt — e
  // o ISO completo do mesmo dia vence o só-data lexicograficamente, que é o
  // desempate certo (quem tem hora é a edição mais nova). O `at` também é
  // tombstone: condição apagada num aparelho não ressuscita do outro.
  function mergePrices(a, b) {
    const out = {};
    const cardIds = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
    cardIds.forEach((cardId) => {
      const va = (a || {})[cardId] || {};
      const vb = (b || {})[cardId] || {};
      const variants = new Set([...Object.keys(va), ...Object.keys(vb)]);
      variants.forEach((variant) => {
        const ea = va[variant];
        const eb = vb[variant];
        if (!ea || !eb) {
          const only = ea || eb;
          if (only) (out[cardId] = out[cardId] || {})[variant] = JSON.parse(JSON.stringify(only));
          return;
        }
        const tsOf = (e, c) => String((e.at && e.at[c]) || e.updatedAt || "");
        // "Opinião" sobre a condição = tem preço nela OU tombstone dela. Sem
        // isso, o fallback pro updatedAt fazia um lado VENCER uma condição que
        // nunca tocou, só porque a entrada dele foi mexida (noutra condição)
        // mais recentemente — e o preço do outro aparelho sumia. Foi exatamente
        // o caso que o teste pegou: NM no PC engolia o SP do celular.
        const claims = (e, c) => !!((e.prices && e.prices[c] > 0) || (e.at && e.at[c]));
        const conds = new Set([]
          .concat(Object.keys(ea.prices || {}), Object.keys(eb.prices || {}))
          .concat(Object.keys(ea.at || {}), Object.keys(eb.at || {})));
        const prices = {}, at = {};
        conds.forEach((c) => {
          const inA = claims(ea, c), inB = claims(eb, c);
          if (!inA && !inB) return;
          // Só um lado opina -> ele leva. Os dois -> carimbo mais novo; empate
          // fica com `a` (o lado local), como o merge antigo fazia.
          const win = !inA ? eb : (!inB ? ea : (tsOf(eb, c) > tsOf(ea, c) ? eb : ea));
          const v = win.prices && win.prices[c];
          if (v > 0) prices[c] = v;
          const t = tsOf(win, c);
          if (t) at[c] = t;
        });
        const newer = String(eb.updatedAt || "") > String(ea.updatedAt || "") ? eb : ea;
        (out[cardId] = out[cardId] || {})[variant] = {
          prices, at,
          source: newer.source || "manual",
          updatedAt: newer.updatedAt || ""
        };
      });
    });
    return out;
  }
  // Binders ({ binders: [...] }): une por id, mantendo o de updatedAt mais novo.
  // (As fotos ficam só no IndexedDB local; só a estrutura/cartas sincroniza.)
  // Decks: mesma estratégia dos binders — união por id, LWW por updatedAt e
  // tombstones de exclusão. Sem os tombstones, apagar um deck no celular o
  // traria de volta do PC no próximo sync.
  function mergeDecks(a, b) {
    const al = (a && Array.isArray(a.decks)) ? a.decks : [];
    const bl = (b && Array.isArray(b.decks)) ? b.decks : [];
    const deleted = {};
    [a, b].forEach((side) => {
      const d = side && side.deleted;
      if (d && typeof d === "object") Object.keys(d).forEach((id) => {
        const ts = Number(d[id]) || 0;
        if (ts > (deleted[id] || 0)) deleted[id] = ts;
      });
    });
    const byId = new Map();
    al.concat(bl).forEach((dk) => {
      if (!dk || !dk.id) return;
      const prev = byId.get(dk.id);
      if (!prev || (Number(dk.updatedAt) || 0) > (Number(prev.updatedAt) || 0)) byId.set(dk.id, dk);
    });
    // Uma edição posterior à exclusão "revive" o deck (editei no PC depois de
    // apagar no celular = quis manter).
    const decks = Array.from(byId.values()).filter((dk) => (deleted[dk.id] || 0) < (Number(dk.updatedAt) || 0));
    return { decks, deleted };
  }

  // Listas ({ lists, deleted }): união por id com LWW POR LISTA — e não do bloco
  // inteiro, como nas tags. A diferença importa: com LWW de bloco, editar a lista
  // A no PC e a lista B no celular fazia o device que sincronizasse por último
  // apagar o trabalho do outro. Aqui só a MESMA lista entra em conflito (aí sim
  // vence a mais nova, entradas inclusive). Tombstones no padrão dos decks, com
  // a poda de TTL que eles não têm — lista é objeto de vida curta (criar pra uma
  // compra, apagar depois), então o mapa de apagadas cresceria sem parar.
  function mergeLists(a, b) {
    // Ausente dos DOIS lados → undefined (não {} vazio): o writeSnapshot grava
    // tudo que não é null, e devolver objeto criaria a chave no localStorage de
    // quem nunca abriu a página de listas — bytes a mais em todo push.
    if (!a && !b) return undefined;
    const al = (a && Array.isArray(a.lists)) ? a.lists : [];
    const bl = (b && Array.isArray(b.lists)) ? b.lists : [];
    const deleted = {};
    [a, b].forEach((side) => {
      const d = side && side.deleted;
      if (d && typeof d === "object") Object.keys(d).forEach((id) => {
        const ts = Number(d[id]) || 0;
        if (ts > (deleted[id] || 0)) deleted[id] = ts;
      });
    });
    const byId = new Map();
    al.concat(bl).forEach((ls) => {
      if (!ls || !ls.id) return;
      const prev = byId.get(ls.id);
      if (!prev || (Number(ls.updatedAt) || 0) > (Number(prev.updatedAt) || 0)) byId.set(ls.id, ls);
    });
    // Edição posterior à exclusão "revive" a lista (editei no PC depois de apagar
    // no celular = quis manter).
    const lists = Array.from(byId.values()).filter((ls) => (deleted[ls.id] || 0) < (Number(ls.updatedAt) || 0));
    return { lists, deleted: pruneTombstones(deleted) };
  }

  function mergeBinders(a, b) {
    const al = (a && Array.isArray(a.binders)) ? a.binders : [];
    const bl = (b && Array.isArray(b.binders)) ? b.binders : [];
    // Tombstones de exclusão (id -> deletedAt). A exclusão mais nova vence; uma
    // edição com updatedAt > deletedAt "revive" o binder (deleção não propaga
    // sobre uma edição posterior). Resolve "binder apagado volta de outro device".
    const deleted = {};
    [a, b].forEach((side) => {
      const d = side && side.deleted;
      if (d && typeof d === "object") Object.keys(d).forEach((id) => {
        const ts = Number(d[id]) || 0;
        if (ts > (deleted[id] || 0)) deleted[id] = ts;
      });
    });
    const byId = new Map();
    al.concat(bl).forEach((bind) => {
      if (!bind || !bind.id) return;
      const prev = byId.get(bind.id);
      if (!prev || (Number(bind.updatedAt) || 0) > (Number(prev.updatedAt) || 0)) byId.set(bind.id, bind);
    });
    const binders = Array.from(byId.values()).filter((bind) => (deleted[bind.id] || 0) < (Number(bind.updatedAt) || 0));
    return { binders, deleted };
  }
  // Pastas da coleção ({ folders, assign, order, updatedAt }): LWW do BLOCO todo
  // pelo updatedAt (carimbado a cada mudança). É uma organização pessoal, quase
  // sempre editada num device por vez — o último a salvar vence. (Edição
  // concorrente nos dois ao mesmo tempo: a sincronizada por último ganha.)
  // LWW do bloco pelo updatedAt. Ambos ausentes → undefined (NÃO null): o
  // JSON.stringify OMITE undefined, então `merged` bate com o localSnapshot (que
  // também omite a chave) e o boot não entra em loop de reload. (null seria
  // mantido no JSON e nunca gravado pelo writeSnapshot → diff eterno = F5 infinito.)
  function mergeFolders(a, b) {
    if (a && b) return ((Number(b.updatedAt) || 0) > (Number(a.updatedAt) || 0)) ? b : a;
    return a || b || undefined;
  }
  // Itens manuais/selados ({ order, items, updatedAt }): mesmo LWW de bloco.
  function mergeManual(a, b) {
    if (a && b) return ((Number(b.updatedAt) || 0) > (Number(a.updatedAt) || 0)) ? b : a;
    return a || b || undefined;
  }
  // Vendas ({ sales, order, updatedAt }): mesmo LWW do bloco que as pastas.
  function mergeSales(a, b) {
    if (a && b) return ((Number(b.updatedAt) || 0) > (Number(a.updatedAt) || 0)) ? b : a;
    return a || b || undefined;
  }
  // Vendas REALIZADAS ({ items:{sid:rec}, order, updatedAt }): é histórico
  // financeiro — UNIÃO por sid (LWW do bloco descartava todos os registros do
  // device perdedor). Em conflito do MESMO sid, vence o bloco mais novo.
  function mergeSold(a, b) {
    if (!a || !b) return a || b || undefined;
    const newer = (Number(b.updatedAt) || 0) > (Number(a.updatedAt) || 0) ? b : a;
    const older = newer === a ? b : a;
    const items = Object.assign({}, older.items || {}, newer.items || {});
    const order = [];
    [].concat(newer.order || [], older.order || []).forEach((sid) => {
      if (items[sid] && !order.includes(sid)) order.push(sid);
    });
    return { items, order, updatedAt: Math.max(Number(a.updatedAt) || 0, Number(b.updatedAt) || 0) };
  }
  // Custos "Paguei" ({ costs:{cardId|variant:{v,cur}}, updatedAt }): união por
  // chave; em conflito da mesma chave vence o bloco mais novo.
  function mergeCosts(a, b) {
    if (!a || !b) return a || b || undefined;
    const newer = (Number(b.updatedAt) || 0) > (Number(a.updatedAt) || 0) ? b : a;
    const older = newer === a ? b : a;
    return {
      costs: Object.assign({}, older.costs || {}, newer.costs || {}),
      updatedAt: Math.max(Number(a.updatedAt) || 0, Number(b.updatedAt) || 0)
    };
  }
  // Preço-alvo da wishlist ({ targets: { cardId: { v, cur } }, updatedAt }):
  // união com o bloco mais novo por cima (igual costs). Remoção vira v:0 (fica
  // como "sem alvo") — tombstone barato que não ressuscita no merge.
  function mergeWishTargets(a, b) {
    if (!a || !b) return a || b || undefined;
    const newer = (Number(b.updatedAt) || 0) > (Number(a.updatedAt) || 0) ? b : a;
    const older = newer === a ? b : a;
    return {
      targets: Object.assign({}, older.targets || {}, newer.targets || {}),
      updatedAt: Math.max(Number(a.updatedAt) || 0, Number(b.updatedAt) || 0)
    };
  }
  // Graded ({ items, order, updatedAt }): mesmo LWW do bloco (cada slab é único).
  function mergeGraded(a, b) {
    if (a && b) return ((Number(b.updatedAt) || 0) > (Number(a.updatedAt) || 0)) ? b : a;
    return a || b || undefined;
  }
  // Tags ({ tags, assign, updatedAt }): mesmo LWW do bloco que folders/graded.
  function mergeTags(a, b) {
    if (a && b) return ((Number(b.updatedAt) || 0) > (Number(a.updatedAt) || 0)) ? b : a;
    return a || b || undefined;
  }
  // Histórico do portfólio ([{ d, c, b, w }]): une por dia; em conflito o local
  // vence (foi recém-calculado a partir da coleção já mesclada). Teto de 800 dias.
  // União por data (local vence no empate) e depois o saneiaHistorico: sem
  // ele, um vale já apagado aqui voltaria do outro lado na próxima união.
  function mergeHistory(a, b) {
    const byDate = new Map();
    (Array.isArray(b) ? b : []).forEach((p) => { if (p && p.d) byDate.set(p.d, p); });
    (Array.isArray(a) ? a : []).forEach((p) => { if (p && p.d) byDate.set(p.d, p); });
    const out = saneiaHistorico(Array.from(byDate.values()).sort((x, y) => String(x.d).localeCompare(String(y.d))));
    return out.length > 800 ? out.slice(out.length - 800) : out;
  }
  // Favoritos (lista de ids): LWW pelo updatedAt do meta — o lado com a mudança
  // MAIS RECENTE vence inteiro, então desfavoritar TAMBÉM propaga. Empate (ex.:
  // dados antigos sem timestamp, ts=0) → UNIÃO, pra nunca perder favorito na
  // migração. Mantém a ordem do local quando ele vence (não dispara reload à toa);
  // ausente nos dois → undefined (o JSON omite, evitando diff eterno).
  function mergeFavorites(a, aMeta, b, bMeta) {
    const arrA = Array.isArray(a) ? a : null;
    const arrB = Array.isArray(b) ? b : null;
    if (!arrA && !arrB) return { favorites: undefined, meta: undefined };
    const tsA = (aMeta && Number(aMeta.updatedAt)) || 0;
    const tsB = (bMeta && Number(bMeta.updatedAt)) || 0;
    if (tsA > tsB) return { favorites: arrA || [], meta: aMeta };
    if (tsB > tsA) return { favorites: arrB || [], meta: bMeta };
    return { favorites: Array.from(new Set([...(arrA || []), ...(arrB || [])])), meta: aMeta || bMeta };
  }
  function mergeData(localD, remoteD) {
    // O blob que vem da nuvem pode ter sido gravado por um aparelho que ainda
    // não rodou a migração de id (ou de antes dela existir): sem reescrever
    // AQUI, o id aposentado voltava do remoto a cada pull e a carta migrada
    // virava duas. Uma passada a mais no blob que o pull já parseou.
    // A coleção do blob passa com `somar` (cópias do id velho e do novo se
    // juntam); o resto, com a regra de sempre.
    if (TEM_ID_MERGES && remoteD) {
      const colecao = remoteD.collection ? remapIdsDeep(remoteD.collection, { somar: true }).v : remoteD.collection;
      remoteD = Object.assign(remapIdsDeep(remoteD).v, remoteD.collection ? { collection: colecao } : {});
    }
    // Versão renomeada (VARIANTES_RENOMEADAS): mesma passada, mesmo motivo —
    // aparelho que não migrou (o app sem live update, por exemplo) sobe o nome
    // antigo, e ele voltaria a cada pull.
    if (remoteD) remoteD = remapVariantesDeep(remoteD).v;
    const a = localD || {}, b = remoteD || {};
    const col = mergeCollection(a.collection, a.collectionMeta, b.collection, b.collectionMeta);
    const wl = mergeWishlist(a.wishlist, a.wishlistMeta, b.wishlist, b.wishlistMeta);
    const fav = mergeFavorites(a.favorites, a.favoritesMeta, b.favorites, b.favoritesMeta);
    const dex = mergeFavorites(a.dexOwned, a.dexOwnedMeta, b.dexOwned, b.dexOwnedMeta); // mesma regra: lista de ids + LWW
    return {
      collection: col.collection,
      collectionMeta: col.meta,
      wishlist: wl.wishlist,
      wishlistMeta: wl.meta,
      prices: mergePrices(a.prices, b.prices),
      binders: mergeBinders(a.binders, b.binders),
      decks: mergeDecks(a.decks, b.decks),
      lists: mergeLists(a.lists, b.lists),
      folders: mergeFolders(a.folders, b.folders),
      sales: mergeSales(a.sales, b.sales),
      graded: mergeGraded(a.graded, b.graded),
      tags: mergeTags(a.tags, b.tags),
      sold: mergeSold(a.sold, b.sold),   // união por sid (histórico financeiro não se perde)
      costs: mergeCosts(a.costs, b.costs), // união por carta×variante
      wishTargets: mergeWishTargets(a.wishTargets, b.wishTargets), // preço-alvo da wishlist
      manual: mergeManual(a.manual, b.manual), // selados/itens manuais
      favorites: fav.favorites,
      favoritesMeta: fav.meta,
      dexOwned: dex.favorites,
      dexOwnedMeta: dex.meta,
      history2: mergeHistory(a.history2, b.history2)
    };
  }
  // Observabilidade do sync: registra o resultado de cada pull/push (no console
  // e em localStorage) para a UI mostrar e o dev diagnosticar em produção.
  const SYNC_STATUS_KEY = "tcg-sync-status";
  function recordSync(op, ok, detail) {
    const status = { ts: Date.now(), op, ok: !!ok };
    if (!ok) { status.detail = String(detail || ""); console.warn(`[sync] ${op} falhou:`, detail); }
    try { localStorage.setItem(SYNC_STATUS_KEY, JSON.stringify(status)); } catch (e) { /* ignora */ }
  }
  function getSyncStatus() {
    try { return JSON.parse(localStorage.getItem(SYNC_STATUS_KEY) || "null"); } catch (e) { return null; }
  }
  // Jogo atual (multi-TCG): a coleção na nuvem é por (user_id, game), então
  // Pokémon e Lorcana não colidem na mesma conta. O jogo vem da sessão do site
  // (game.js); sem ele, "pokemon" (default do backend).
  function currentGame() { return (window.SLEEVU && window.SLEEVU.game) || "pokemon"; }

  async function pullRemote(token, uid, game) {
    try {
      const g = game || currentGame();
      const r = await fetch(`${SUPABASE_URL}/rest/v1/collections?user_id=eq.${uid}&game=eq.${g}&select=data`, { headers: authHeaders(token) });
      if (!r.ok) { recordSync("pull", false, `HTTP ${r.status}`); return null; }
      const rows = await r.json();
      recordSync("pull", true);
      return rows && rows[0] ? rows[0].data : {};
    } catch (e) { recordSync("pull", false, e && e.message); return null; }
  }
  // Os 12 jogos numa requisição SÓ. O pullRemote acima é por jogo, e o boot
  // chamava um por vez, em série: 12 round-trips ao Supabase em TODA abertura
  // de página, mesmo sem nada ter mudado — 1,5–3s de "Carregando informações"
  // antes de a página poder desenhar qualquer coisa.
  // Devolve { jogo: dados } (jogo sem linha simplesmente não aparece, que é o
  // mesmo que o {} do pullRemote) ou null se a requisição falhou. `jogos`
  // restringe às linhas pedidas (o pull leve do boot, ver marcasDaNuvem).
  async function pullAllRemote(token, uid, jogos) {
    try {
      const filtro = jogos ? `&game=in.(${jogos.join(",")})` : "";
      const r = await fetch(`${SUPABASE_URL}/rest/v1/collections?user_id=eq.${uid}${filtro}&select=game,data`, { headers: authHeaders(token) });
      if (!r.ok) { recordSync("pull", false, `HTTP ${r.status}`); return null; }
      const rows = await r.json();
      recordSync("pull", true);
      const out = {};
      (rows || []).forEach((row) => { if (row && row.game) out[row.game] = row.data || {}; });
      return out;
    } catch (e) { recordSync("pull", false, e && e.message); return null; }
  }
  // Versão de cada linha da conta: { jogo: updated_at em ms }. É o pull LEVE
  // do boot (2026-10-08): o boot de TODA página logada baixava as linhas
  // inteiras de todos os jogos — cada uma com uma cópia das chaves globais —,
  // sem olhar se algo tinha mudado (estimado: 1,7 MB de JSON por navegação com
  // 3,5 mil cartas, 7,4 MB com 16 mil). Agora vêm só as datas (~50 bytes por
  // linha) e desce inteira só a linha que mudou desde o que ESTE aparelho viu
  // (leVisto). null = falhou; 401 = token recusado (o boot renova e tenta de novo).
  async function marcasDaNuvem(token, uid) {
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/collections?user_id=eq.${uid}&select=game,updated_at`, { headers: authHeaders(token) });
      if (!r.ok) { recordSync("pull", false, `HTTP ${r.status}`); return r.status === 401 ? 401 : null; }
      const out = {};
      ((await r.json()) || []).forEach((row) => { if (row && GAME_SLUGS.includes(row.game)) out[row.game] = Date.parse(row.updated_at); });
      return out;
    } catch (e) { recordSync("pull", false, e && e.message); return null; }
  }
  // O Miracle Battle virou o jogo mbc em 2026-10-01: carta op-mb-/nrt-mb-/
  // hxh-mb- que ainda está na coleção ou nos desejos do jogo da marca muda de
  // gaveta (e a gcd- do gundam, a nrt-ncg- do naruto: o gcd e o narutocg; e a
  // dbc-sb/va/bw do dbc: dbsb, dbva e dbbw). O como fica em src/migra-mbc.js, que só desce pra quem tem o que
  // mover. Roda DEPOIS do merge com a nuvem, e os jogos que mudaram entram em
  // `subir`, pro push que vem logo em seguida.
  async function moveMiracleBattle(subir) {
    try {
      if (!["onepiece", "naruto", "hxh", "gundam", "dbc"].some((g) => /"((op|nrt|hxh)-mb|gcd|nrt-ncg|dbc-(sb|va|bw)\d+)-/.test(localStorage.getItem(gameKey("collection-v3", g)) + localStorage.getItem(gameKey("wishlist-v1", g))))) return false;
    } catch (e) { return false; }
    const jogos = (await injectScript("/src/migra-mbc.js")) && window.TCGMigraMbc ? window.TCGMigraMbc() : [];
    jogos.forEach((g) => { subir[g] = localSnapshot(g); });
    return jogos.length > 0;
  }
  // keepalive tem teto de 64 KB por corpo (especificação do Fetch): acima dele
  // o navegador RECUSA o pedido na hora, e o blob de um jogo com algumas
  // centenas de cartas já passa disso — o push de saída falhava sempre. Acima
  // do teto (contando 3 bytes por caractere, o pior caso do UTF-8) vai sem
  // keepalive: com a aba oculta ele costuma completar, e se a página fechar
  // antes, a pendência (lePendencia) leva o jogo pro próximo boot.
  const comKeepalive = (keepalive, body) => !!keepalive && body.length < 21000;
  async function pushRemote(token, uid, data, keepalive, game) {
    try {
      const g = game || currentGame();
      const quando = new Date().toISOString();
      const body = JSON.stringify({ user_id: uid, game: g, data, updated_at: quando });
      const r = await fetch(`${SUPABASE_URL}/rest/v1/collections?on_conflict=user_id,game`, {
        method: "POST",
        headers: Object.assign(authHeaders(token), { Prefer: "resolution=merge-duplicates,return=minimal" }),
        body,
        keepalive: comKeepalive(keepalive, body)
      });
      recordSync("push", r.ok, r.ok ? "" : `HTTP ${r.status}`);
      if (r.ok) anotaSubida(uid, [g], quando);
      return r.ok;
    } catch (e) { recordSync("push", false, e && e.message); return false; /* tenta de novo no próximo ciclo */ }
  }

  // Vários jogos num POST só. O PostgREST aceita um ARRAY no mesmo upsert, e o
  // on_conflict continua valendo linha a linha. Usado onde se grava o pacote
  // inteiro — o sync que roda logo depois do login (a tela de "Entrando…") e o
  // "Forçar sincronização" —, que eram 12 POSTs em série. O push avulso do laço
  // de sync (uma carta mudou num jogo) segue no pushRemote acima.
  async function pushAllRemote(token, uid, byGame, keepalive) {
    const quando = new Date().toISOString();
    const linhas = Object.keys(byGame).map((game) => ({
      user_id: uid, game, data: byGame[game], updated_at: quando
    }));
    if (!linhas.length) return true;
    try {
      const body = JSON.stringify(linhas);
      const r = await fetch(`${SUPABASE_URL}/rest/v1/collections?on_conflict=user_id,game`, {
        method: "POST",
        headers: Object.assign(authHeaders(token), { Prefer: "resolution=merge-duplicates,return=minimal" }),
        body,
        // keepalive: o laço de sync também usa este caminho no pagehide/aba
        // escondida, e sem isto o navegador mataria o POST ao fechar (só cabe
        // corpo pequeno — ver comKeepalive).
        keepalive: comKeepalive(keepalive, body)
      });
      if (r.ok) { recordSync("push", true); anotaSubida(uid, Object.keys(byGame), quando); return true; }
      // Rede de segurança: se o upsert em lote for recusado (uma versão do
      // PostgREST que implique algo diferente do array, um limite de corpo),
      // cai no caminho antigo — um POST por jogo. Vale a redundância: falhar
      // aqui em silêncio seria a coleção parando de subir pra nuvem.
      recordSync("push", false, `HTTP ${r.status} (lote) — caindo pro envio por jogo`);
      return await pushOneByOne(token, uid, byGame, keepalive);
    } catch (e) {
      recordSync("push", false, e && e.message);
      return await pushOneByOne(token, uid, byGame, keepalive);
    }
  }
  async function pushOneByOne(token, uid, byGame, keepalive) {
    let ok = true;
    for (const game of Object.keys(byGame)) {
      if (!(await pushRemote(token, uid, byGame[game], !!keepalive, game))) ok = false;
    }
    return ok;
  }

  // --- Vitrines em PNG (canvas): helpers comuns ------------------------------
  // Três telas geram imagem de cartas — Coleção (vitrine), Vendas e Graded — e
  // cada uma tinha a MESMA cozinha copiada: cache-buster, carregador com
  // crossOrigin, recorte "cover", retângulo arredondado e o download. O que
  // muda de verdade entre elas é o LAYOUT de cada célula, que fica em cada
  // página. Aqui mora só o que era idêntico nas três.
  function canvasCardHelpers(ctx) {
    // Cache-buster: o tile/preview pode ter carregado a MESMA imagem SEM
    // crossOrigin, poluindo o cache — e aí a carga com crossOrigin reusa a
    // versão poluída e "taint"a o canvas. Uma query nova força um fetch CORS limpo.
    const bust = (u) => (u ? u + (u.indexOf("?") >= 0 ? "&" : "?") + "sx=1" : u);
    const loadImage = (url, cross) => new Promise((res) => {
      if (!url) return res(null);
      const im = new Image();
      if (cross) im.crossOrigin = "anonymous";
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = url;
    });
    const drawCover = (img, x, y, w, h) => {
      const ir = img.width / img.height, rr = w / h;
      let sw, sh, sx, sy;
      if (ir > rr) { sh = img.height; sw = sh * rr; sx = (img.width - sw) / 2; sy = 0; }
      else { sw = img.width; sh = sw / rr; sx = 0; sy = (img.height - sh) / 2; }
      ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
    };
    const roundRect = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };
    // Lorcana (cards.lorcast.io) e One Piece (tcgplayer-cdn) NÃO mandam CORS →
    // o crossOrigin falhava e caía no fallback (que é uma URL de Pokémon!).
    // Roteia pela wsrv.nl (proxy com CORS) e NÃO usa o fallback nesses casos.
    // O espelho (img.sleevu.app) manda CORS pra sleevu.app: quando a carta está
    // nele, é a primeira tentativa de QUALQUER jogo — sem proxy no caminho.
    const imagemDaCarta = async (card) => {
      const src = cardImageSources(card);
      const espelho = mirrorImg(src.url, 1000);
      const daBorda = espelho ? await loadImage(espelho, true) : null;
      if (daBorda) return daBorda;
      if (card.game === "lorcana" || card.game === "onepiece") {
        return loadImage(`https://wsrv.nl/?url=${encodeURIComponent(src.url)}&output=webp`, true);
      }
      const img = await loadImage(bust(src.url), true);
      if (img || !src.fallback) return img;
      return loadImage(bust(src.fallback), true);
    };
    return { bust, loadImage, drawCover, roundRect, imagemDaCarta };
  }
  // Fecha a vitrine: blob → compartilhar (celular) ou baixar. `onTainted` cobre
  // o caso de uma imagem sem CORS ter sujado o canvas (toBlob devolve null).
  function baixarCanvasPng(canvas, filename, opts) {
    const o = opts || {};
    const fim = () => { if (typeof o.onFinish === "function") o.onFinish(); };
    const falhou = () => { if (typeof o.onTainted === "function") o.onTainted(); fim(); };
    try {
      canvas.toBlob(async (blob) => {
        if (!blob) return falhou();
        if (o.share && navigator.share && navigator.canShare) {
          const file = new File([blob], filename, { type: "image/png" });
          if (navigator.canShare({ files: [file] })) {
            try { await navigator.share({ files: [file] }); fim(); return; }
            catch (e) { /* cancelou: cai no download */ }
          }
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        fim();
      }, "image/png");
    } catch (e) { falhou(); }
  }

  // --- Compartilhamento por link público (tabela `shares`) ---
  // Escrita exige login (RLS: auth.uid() = user_id); leitura é pública pelo id.
  async function createShare(kind, title, data, game) {
    let s = getSession();
    if (!s) return { error: "auth" };
    if (Date.now() - (s.ts || 0) > 50 * 60 * 1000) s = (await refreshSession()) || s;
    // `game` explícito: um deck de Lorcana publicado numa sessão Pokémon tem que
    // ser arquivado (e filtrado na galeria) como Lorcana, não como a sessão.
    const body = JSON.stringify({ kind, game: game || currentGame(), title: title || null, data });
    const post = (tok) => fetch(`${SUPABASE_URL}/rest/v1/shares`, {
      method: "POST", body,
      headers: Object.assign(authHeaders(tok), { Prefer: "return=representation" })
    });
    try {
      let r = await post(s.access_token);
      if (r.status === 401) { const ns = await refreshSession(); if (ns) r = await post(ns.access_token); }
      if (!r.ok) {
        // O MOTIVO importa: `return { error: "http" }` seco escondeu por semanas
        // que todo publicar de deck batia num CHECK da coluna `kind` (a tabela
        // só conhecia collection/binder). O usuário via "tente de novo em
        // instantes" e tentava pra sempre. Guarda code/message do PostgREST.
        let code = "", message = "";
        try { const b = await r.json(); code = b.code || ""; message = b.message || b.msg || ""; } catch (e) { /* corpo não-JSON */ }
        console.warn("createShare falhou:", r.status, code, message);
        return { error: "http", status: r.status, code: code, message: message };
      }
      const rows = await r.json();
      if (rows && rows[0] && rows[0].id) logEvento("share_created", { k: kind });
      return rows && rows[0] && rows[0].id ? { id: rows[0].id } : { error: "empty" };
    } catch (e) { return { error: "net" }; }
  }
  // Atualiza um share EXISTENTE (id estável). É o que faz "republicar" virar
  // "salvar público": sem isto o cliente só sabia inserir, e cada republicação
  // criava uma linha nova — o mesmo deck aparecia duplicado na galeria, e a
  // versão antiga ficava lá sem como remover.
  // Depende da policy de UPDATE (migração 20260727b). Enquanto ela não estiver
  // aplicada o PostgREST devolve 0 linhas; quem chama trata como "não achou" e
  // cai no createShare, então nada quebra.
  async function updateShare(id, title, data) {
    let s = getSession();
    if (!s) return { error: "auth" };
    if (Date.now() - (s.ts || 0) > 50 * 60 * 1000) s = (await refreshSession()) || s;
    const body = JSON.stringify({ title: title || null, data });
    const patch = (tok) => fetch(`${SUPABASE_URL}/rest/v1/shares?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH", body,
      headers: Object.assign(authHeaders(tok), { Prefer: "return=representation" })
    });
    try {
      let r = await patch(s.access_token);
      if (r.status === 401) { const ns = await refreshSession(); if (ns) r = await patch(ns.access_token); }
      if (!r.ok) {
        let code = "", message = "";
        try { const b = await r.json(); code = b.code || ""; message = b.message || b.msg || ""; } catch (e) { /* corpo não-JSON */ }
        console.warn("updateShare falhou:", r.status, code, message);
        return { error: "http", status: r.status, code: code, message: message };
      }
      const rows = await r.json();
      // 0 linhas = o share sumiu (apagado) OU a policy de UPDATE ainda não
      // existe. Nos dois casos o certo é publicar de novo.
      return rows && rows.length ? { id: id } : { error: "missing" };
    } catch (e) { return { error: "net" }; }
  }

  // Shares publicados PELO usuário logado. Existe pra dar controle sobre
  // publicações que nenhum deck local referencia mais — o "órfão": republicar
  // sem a policy de UPDATE criava uma linha nova e o publishedId do deck
  // passava a apontar só pra ela, deixando a anterior pública e inalcançável
  // pela interface.
  async function listMyShares(kind) {
    const s = getSession();
    if (!s || !s.user || !s.user.id) return [];
    try {
      const k = kind ? `&kind=eq.${encodeURIComponent(kind)}` : "";
      const sel = "id,title,game,created_at,data->>total,data->>cover";
      const r = await fetch(`${SUPABASE_URL}/rest/v1/shares?user_id=eq.${encodeURIComponent(s.user.id)}${k}&select=${encodeURIComponent(sel)}&order=created_at.desc&limit=100`, { headers: authHeaders(s.access_token) });
      return r.ok ? await r.json() : [];
    } catch (e) { return []; }
  }

  // Despublica: apaga a linha do share. Só o dono (RLS).
  async function deleteShare(id) {
    let s = getSession();
    if (!s) return { error: "auth" };
    if (Date.now() - (s.ts || 0) > 50 * 60 * 1000) s = (await refreshSession()) || s;
    // Prefer: return=representation é OBRIGATÓRIO aqui. Sem ele o PostgREST
    // devolve 204 tanto pra "apaguei" quanto pra "o RLS filtrou tudo e não
    // apaguei nada" — e o cliente dizia "despublicado" com a linha intacta no
    // banco. Com representation, a resposta traz as linhas afetadas: vazio =
    // não apagou (não é dono, ou falta a policy de DELETE).
    const del = (tok) => fetch(`${SUPABASE_URL}/rest/v1/shares?id=eq.${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: Object.assign(authHeaders(tok), { Prefer: "return=representation" })
    });
    try {
      let r = await del(s.access_token);
      if (r.status === 401) { const ns = await refreshSession(); if (ns) r = await del(ns.access_token); }
      if (!r.ok) {
        let code = "", message = "";
        try { const b = await r.json(); code = b.code || ""; message = b.message || b.msg || ""; } catch (e) { /* corpo não-JSON */ }
        console.warn("deleteShare falhou:", r.status, code, message);
        return { error: "http", status: r.status, code: code, message: message };
      }
      let rows = [];
      try { rows = await r.json(); } catch (e) { rows = []; }
      return (rows && rows.length) ? { ok: true } : { error: "notOwner" };
    } catch (e) { return { error: "net" }; }
  }

  async function fetchShare(id) {
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/shares?id=eq.${encodeURIComponent(id)}&select=kind,title,data,created_at`, { headers: authHeaders() });
      if (!r.ok) return null;
      const rows = await r.json();
      const row = rows && rows[0] ? rows[0] : null;
      // Viralidade: um link aberto, e se quem abriu é visitante que chegou
      // AGORA (uuid nascido nesta página). Conta também o dono revendo o
      // próprio link — por isso o /admin lê os NOVOS, não o total.
      if (row) {
        anonId();
        logEvento("share_open", anonNovo ? { k: row.kind, nv: 1 } : { k: row.kind });
      }
      return row;
    } catch (e) { return null; }
  }
  // Lista pública de shares de um tipo (galeria de decks da comunidade). O RLS
  // da tabela já permite SELECT anônimo (o fetchShare por id depende disso);
  // aqui só se lista mais de um. `game` opcional filtra no servidor.
  // SEM o `data` no select de propósito: a listagem só precisa dos metadados —
  // trazer o payload de 60 decks seria pesado à toa.
  async function listShares(kind, game, limit) {
    if (!AUTH_ENABLED) return [];
    try {
      const g = game ? `&game=eq.${encodeURIComponent(normalizeGame(game))}` : "";
      // Campos do JSON por PATH (data->>x), não o `data` inteiro: a galeria
      // precisa de contagem/autor/capa pra desenhar o card, e baixar as zonas de
      // 60 decks só pra isso custaria dezenas de KB. Decks publicados antes
      // destes campos voltam null — o card degrada sem eles.
      const sel = "id,title,game,created_at,data->>author,data->>format,data->>total,data->>cover,data->>cost";
      const r = await fetch(`${SUPABASE_URL}/rest/v1/shares?kind=eq.${encodeURIComponent(kind)}${g}&select=${encodeURIComponent(sel)}&order=created_at.desc&limit=${Math.min(Number(limit) || 60, 100)}`, { headers: authHeaders() });
      return r.ok ? await r.json() : [];
    } catch (e) { return []; }
  }
  // Só as ZONAS (a lista de cartas) de vários shares, numa chamada. Exceção
  // deliberada à regra do listShares acima: é o mínimo que dá pra pedir pra
  // saber quantas cartas de cada deck FALTAM na coleção de quem está olhando —
  // ~2 KB por deck, e a galeria só chama quando o visitante tem coleção.
  // Devolve { [id]: zones }; deck sem zonas legíveis simplesmente não entra.
  async function listShareZones(ids) {
    if (!AUTH_ENABLED || !Array.isArray(ids) || !ids.length) return {};
    // Os ids entram CRUS no in.(...) — o encodeURIComponent do parâmetro inteiro
    // quebraria a sintaxe da lista. Então filtra pelo formato antes: o que não
    // for id de share fica de fora em vez de virar injeção na query.
    const limpos = ids.filter((id) => /^[0-9a-zA-Z_-]{8,64}$/.test(String(id))).slice(0, 100);
    if (!limpos.length) return {};
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/shares?id=in.(${limpos.join(",")})&select=${encodeURIComponent("id,zones:data->zones")}&limit=${limpos.length}`, { headers: authHeaders() });
      if (!r.ok) return {};
      const rows = await r.json();
      const out = {};
      (rows || []).forEach((x) => { if (x && x.id && x.zones && typeof x.zones === "object") out[x.id] = x.zones; });
      return out;
    } catch (e) { return {}; }
  }
  // --- Perfil na nuvem (tabelas `profiles` + `public_profiles`) ---
  // Sobe o perfil (handle/nome/visibilidade). Exige login. 409 = @ já em uso.
  async function pushProfile() {
    let s = getSession();
    if (!s) return { error: "auth" };
    if (Date.now() - (s.ts || 0) > 50 * 60 * 1000) s = (await refreshSession()) || s;
    if (!s) return { error: "auth" };
    const p = getProfile();
    if (!p.handle) return { error: "no-handle" };
    const body = JSON.stringify({
      user_id: s.user.id, handle: p.handle, display_name: p.displayName || null,
      is_public: !!p.isPublic, show_values: !!p.showValues,
      updated_at: new Date(p.updatedAt || Date.now()).toISOString()
    });
    const post = (tok) => fetch(`${SUPABASE_URL}/rest/v1/profiles?on_conflict=user_id`, {
      method: "POST", body,
      headers: Object.assign(authHeaders(tok), { Prefer: "resolution=merge-duplicates,return=minimal" })
    });
    try {
      let r = await post(s.access_token);
      if (r.status === 401) { const ns = await refreshSession(); if (ns) r = await post(ns.access_token); }
      if (r.status === 409) return { error: "taken" };
      return r.ok ? { ok: true } : { error: "http", status: r.status };
    } catch (e) { return { error: "net" }; }
  }
  // Puxa o próprio perfil da nuvem e mescla no local (LWW por updated_at). Boot.
  async function pullProfile() {
    const s = getSession();
    if (!s) return;
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${s.user.id}&select=handle,display_name,is_public,show_values,updated_at`, { headers: authHeaders(s.access_token) });
      if (!r.ok) return;
      const rows = await r.json();
      const remote = rows && rows[0];
      if (!remote) return;
      const rt = Date.parse(remote.updated_at) || 0;
      if (rt > (getProfile().updatedAt || 0)) {
        setProfile({ handle: remote.handle || "", displayName: remote.display_name || "", isPublic: !!remote.is_public, showValues: !!remote.show_values });
        const merged = getProfile(); merged.updatedAt = rt; // mantém o ts remoto p/ LWW
        try { localStorage.setItem(PROFILE_KEY, JSON.stringify(merged)); } catch (e) { /* ignora */ }
      }
    } catch (e) { /* ignora */ }
  }
  // @ disponível? (rpc security definer; ignora o próprio @). true/false | null=erro.
  async function handleAvailable(handle) {
    const s = getSession();
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/handle_available`, {
        method: "POST", headers: authHeaders(s && s.access_token), body: JSON.stringify({ p_handle: handle })
      });
      if (!r.ok) return null;
      return await r.json();
    } catch (e) { return null; }
  }
  // --- Onboarding do @ (primeiro login) ---
  // Aparece na volta do login, POR CIMA da tela "Entrando…", quando o perfil
  // ainda não tem @: cadastro novo, ou conta antiga que nunca escolheu um. O
  // perfil já nasce público (PROFILE_DEFAULTS), mas sem @ nada é publicado —
  // é aqui que a conta ganha o endereço público dela. "Agora não" segue sem @
  // (na prática, perfil privado); a pergunta volta no próximo login.
  // Resolve sempre (salvou, pulou ou Escape) — o boot do login espera por ela.
  function promptHandleOnboarding() {
    return new Promise((resolve) => {
      let modal = document.getElementById("handleOnboardModal");
      if (!modal) { modal = document.createElement("div"); modal.id = "handleOnboardModal"; modal.className = "ts-modal"; document.body.appendChild(modal); }
      modal.innerHTML = `
        <div class="ts-backdrop"></div>
        <section class="ts-panel" role="dialog" aria-modal="true" aria-labelledby="obTitle">
          <h2 id="obTitle">${escapeHtml(t("onboard.title"))}</h2>
          <p class="ts-intro">${escapeHtml(t("onboard.intro"))}</p>
          <span class="setting-handle"><span class="setting-handle-at" aria-hidden="true">@</span><input type="text" id="obHandle" class="setting-input" maxlength="24" autocomplete="off" spellcheck="false" aria-label="${escapeAttribute(t("settings.handle"))}"></span>
          <span class="setting-field-status" id="obStatus" aria-live="polite"></span>
          <p class="ts-hint">${escapeHtml(t("onboard.publicNote"))}</p>
          <div class="onboard-actions">
            <button type="button" data-ob-save disabled>${escapeHtml(t("onboard.save"))}</button>
            <button type="button" class="secondary" data-ob-skip>${escapeHtml(t("onboard.skip"))}</button>
          </div>
        </section>`;
      document.body.classList.add("preview-open");
      const input = modal.querySelector("#obHandle");
      const status = modal.querySelector("#obStatus");
      const saveBtn = modal.querySelector("[data-ob-save]");
      function setStatus(key, kind) {
        status.textContent = key ? t(key) : "";
        status.className = "setting-field-status" + (kind ? " is-" + kind : "");
      }
      const esc = (e) => { if (e.key === "Escape") close(); };
      const close = () => {
        document.removeEventListener("keydown", esc);
        modal.remove();
        document.body.classList.remove("preview-open");
        resolve();
      };
      document.addEventListener("keydown", esc);

      // Mesma dança do settings.js: normaliza no input, checa no servidor com
      // debounce, e só habilita o salvar com o veredito do valor ATUAL.
      let checkT = null;
      let usable = false;
      input.addEventListener("input", () => {
        const norm = normalizeHandle(input.value);
        if (input.value !== norm) input.value = norm;
        usable = false; saveBtn.disabled = true;
        clearTimeout(checkT);
        if (!norm) { setStatus("", ""); return; }
        if (norm.length < 3) { setStatus("settings.handleShort", "warn"); return; }
        setStatus("settings.handleChecking", "");
        checkT = setTimeout(async () => {
          const avail = await handleAvailable(norm);
          if (input.value !== norm) return; // já digitou outra coisa
          if (avail === false) { setStatus("settings.handleTaken", "bad"); return; }
          // null = erro de rede na checagem: deixa tentar — o 409 do push decide.
          usable = true; saveBtn.disabled = false;
          setStatus(avail === true ? "settings.handleAvailable" : "", avail === true ? "good" : "");
        }, 500);
      });
      input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !saveBtn.disabled) saveBtn.click(); });

      saveBtn.addEventListener("click", async () => {
        if (!usable) return;
        const h = normalizeHandle(input.value);
        if (h.length < 3) return;
        saveBtn.disabled = true;
        setProfile({ handle: h, isPublic: true });
        const res = await pushProfile();
        if (res && res.ok) { close(); return; }
        // Falhou: desfaz o @ local — senão fica um @ NÃO reservado no aparelho,
        // aparentando salvo (e o dono de verdade dele ficaria bloqueado aqui).
        setProfile({ handle: "" });
        if (res && res.error === "taken") { usable = false; setStatus("settings.handleTaken", "bad"); }
        else { saveBtn.disabled = false; setStatus("onboard.error", "warn"); }
      });
      modal.querySelector("[data-ob-skip]").addEventListener("click", close);
      input.focus();
    });
  }

  // Lê um perfil público pelo handle (anon). {handle,display_name,show_values,data}|null.
  // Via RPC get_public_profile (leitura PONTUAL — a tabela não é mais paginável
  // por anon, anti-scraping). Fallback pro SELECT direto enquanto a RPC não
  // existir no banco (404), pra ordem deploy×migração não importar.
  async function fetchPublicProfile(handle) {
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_public_profile`, {
        method: "POST", headers: authHeaders(), body: JSON.stringify({ p_handle: handle })
      });
      if (r.ok) {
        const rows = await r.json();
        return rows && rows[0] ? rows[0] : null;
      }
      if (r.status !== 404) return null;
      const f = await fetch(`${SUPABASE_URL}/rest/v1/public_profiles?handle=eq.${encodeURIComponent(handle)}&select=handle,display_name,show_values,data,updated_at`, { headers: authHeaders() });
      if (!f.ok) return null;
      const rows = await f.json();
      return rows && rows[0] ? rows[0] : null;
    } catch (e) { return null; }
  }
  // Publica/atualiza o payload curado (coleção + vendas). Exige login + handle.
  async function pushPublicProfile(data) {
    let s = getSession();
    if (!s) return { error: "auth" };
    if (Date.now() - (s.ts || 0) > 50 * 60 * 1000) s = (await refreshSession()) || s;
    if (!s) return { error: "auth" };
    const p = getProfile();
    if (!p.handle) return { error: "no-handle" };
    const body = JSON.stringify({
      user_id: s.user.id, handle: p.handle, display_name: p.displayName || null,
      show_values: !!p.showValues, data: data || {}, updated_at: new Date().toISOString()
    });
    const post = (tok) => fetch(`${SUPABASE_URL}/rest/v1/public_profiles?on_conflict=user_id`, {
      method: "POST", body,
      headers: Object.assign(authHeaders(tok), { Prefer: "resolution=merge-duplicates,return=minimal" })
    });
    try {
      let r = await post(s.access_token);
      if (r.status === 401) { const ns = await refreshSession(); if (ns) r = await post(ns.access_token); }
      return r.ok ? { ok: true } : { error: "http", status: r.status };
    } catch (e) { return { error: "net" }; }
  }
  // Remove o perfil público (quando o usuário volta a privado).
  async function deletePublicProfile() {
    let s = getSession();
    if (!s) return;
    if (Date.now() - (s.ts || 0) > 50 * 60 * 1000) s = (await refreshSession()) || s;
    if (!s) return;
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/public_profiles?user_id=eq.${s.user.id}`, {
        method: "DELETE", headers: authHeaders(s.access_token)
      });
    } catch (e) { /* ignora */ }
  }

  // Lê a lista de vendas direto do localStorage (global), pra montar o payload
  // público sem depender da store da página de Vendas. `groups` são as pastas
  // de venda (2026-09-27) e `g` a pasta de cada item.
  function readSalesData() {
    try {
      const data = JSON.parse(localStorage.getItem(SYNC_KEYS.sales) || "{}");
      const map = data.sales || {};
      const order = Array.isArray(data.order) ? data.order : Object.keys(map);
      return {
        groups: Array.isArray(data.groups) ? data.groups.filter((g) => g && g.id) : [],
        items: order.filter((k) => map[k]).map((k) => {
          const e = map[k];
          return { cardId: e.cardId, variant: e.variant, price: Number(e.price) || 0, cond: e.cond || "NM", g: e.g };
        })
      };
    } catch (e) { return { groups: [], items: [] }; }
  }
  // Lê as Coleções (pastas) do localStorage global, p/ a vitrine do perfil público.
  function readFoldersData() {
    try {
      const d = JSON.parse(localStorage.getItem(SYNC_KEYS.folders) || "{}");
      return { folders: Array.isArray(d.folders) ? d.folders : [], assign: (d.assign && typeof d.assign === "object") ? d.assign : {} };
    } catch (e) { return { folders: [], assign: {} }; }
  }
  // Tags (multi por carta) p/ a vitrine de tags do perfil público.
  // Tags do PERFIL PÚBLICO, no formato { tags, assign } que o payload e o viewer
  // esperam. Depois da migração (ver migrateTagsToLists) a fonte são as LISTAS —
  // este adaptador existe pra o payload e o viewer não precisarem saber disso.
  // O blob antigo de tags entra junto, pra quem tem um device que ainda não
  // migrou não ver o perfil esvaziar.
  function readTagsData() {
    const tags = [];
    const assign = {};
    const juntar = (id, listaId) => {
      if (!assign[id]) assign[id] = [];
      if (!assign[id].includes(listaId)) assign[id].push(listaId);
    };
    const jaMigradas = new Set();
    try {
      createListStore().list().forEach((l) => {
        tags.push({ id: l.id, name: l.name || "", color: l.color });
        if (l.fromTag) jaMigradas.add(l.fromTag);
        l.entries.forEach((e) => juntar(e.id, l.id));
      });
    } catch (e) { /* sem listas: cai só no legado abaixo */ }
    try {
      const d = JSON.parse(localStorage.getItem(SYNC_KEYS.tags) || "{}");
      const legado = Array.isArray(d.tags) ? d.tags : [];
      legado.forEach((tg) => {
        // Tag já virada lista não entra de novo (sairia duplicada no perfil).
        if (jaMigradas.has(tg.id) || tags.some((x) => x.id === tg.id)) return;
        tags.push(tg);
      });
      const at = (d.assign && typeof d.assign === "object") ? d.assign : {};
      Object.keys(at).forEach((cardId) => (at[cardId] || []).forEach((tid) => {
        if (!jaMigradas.has(tid)) juntar(cardId, tid);
      }));
    } catch (e) { /* blob corrompido: só as listas */ }
    return { tags, assign };
  }
  // Slabs graded p/ a aba Graded do perfil público.
  function readGradedList() {
    try {
      const d = JSON.parse(localStorage.getItem(SYNC_KEYS.graded) || "{}");
      const items = d.items || {};
      const order = Array.isArray(d.order) ? d.order : Object.keys(items);
      return order.filter((g) => items[g]).map((g) => { const e = items[g]; return { cardId: e.cardId, variant: e.variant || "Normal", company: e.company || "psa", grade: e.grade || "", pristine: !!e.pristine, value: Number(e.value) || 0 }; });
    } catch (e) { return []; }
  }
  // Monta o payload CURADO do perfil público: coleção (valor de mercado só se
  // showValues) + lista de vendas + as Coleções (vitrine). Auto-contido (embute
  // detalhe da carta). `cards`=catálogo, `owned`=store da página, `prices`=preços.
  function buildPublicPayload(cards, owned, prices, showValues, currency) {
    const cur = currency || "BRL";
    const colItems = [];
    const setsMeta = {};
    // Total de cada set pelo ÍNDICE mesclado (name → cardIds), por jogo — o
    // MESMO denominador que a aba Sets da Minha Coleção usa (totalsForTab).
    // Antes saía de card.setTotal, que as linhas da borda (/api/collection)
    // não trazem: o total ficava 0, o viewer caía em "total = possuídas" e a
    // aba Sets do perfil mostrava 100% em todo set (2026-09-21).
    const idx = window.TCG_INDEXES_MERGED || null;
    const setIdx = {};
    if (idx) (idx.sets || []).forEach((sx) => {
      const g = sx.game || "pokemon";
      setIdx[g] = setIdx[g] || {};
      // Denominador do progresso: sem as cartas bônus (isBonusCard).
      setIdx[g][sx.name] = (setIdx[g][sx.name] || 0) + (sx.cardIds ? sx.cardIds.filter((id) => !isBonusCard(id)).length : 0);
    });
    cardVariantPairs((cards || []).filter((c) => owned.has(c.id))).forEach(({ card, variant }) => {
      const qty = owned.variantTotal(card.id, variant);
      if (qty <= 0) return;
      const src = cardImageSources(card);
      let vbrl = 0;
      if (showValues) {
        // Valor POR CONDIÇÃO (igual ao total da Coleção), não tudo a NM. vbrl é o
        // valor unitário médio em BRL, então vbrl*q = valor real do lote.
        let valCur = 0;
        owned.conditionBreakdown(card.id, variant).forEach(({ condition, quantity }) => {
          valCur += (cardValue(card, variant, prices, condition).value || 0) * quantity;
        });
        const c = convertMoney(valCur, cur, "BRL");
        const totalBRL = c == null ? valCur : c;
        vbrl = qty > 0 ? Math.round((totalBRL / qty) * 100) / 100 : 0;
      }
      colItems.push({ id: card.id, n: card.name, s: card.set, num: card.number, lang: card.language, g: card.game, a: card.artist || "", r: card.rarity || "", pk: card.pokemonName || "", dx: card.dexId || 0, v: variant, q: qty, vbrl, img: src.url, fb: src.fallback || "" });
      // Meta do set (uma vez por set): total oficial + símbolo, p/ a aba Sets do
      // perfil público mostrar a barra de progresso igual à Coleção.
      if (card.set && !setsMeta[card.set]) {
        const g = card.game || "pokemon";
        // lg = logo (a arte do modo grade da aba Sets); rd = data de lançamento
        // (o "Ordenar por lançamento" das abas de progresso) — 2026-09-21.
        setsMeta[card.set] = { t: (setIdx[g] && setIdx[g][card.set]) || card.setTotal || 0, sy: card.setSymbol || "", lg: card.setLogo || "", rd: card.setReleaseDate || "", g };
      }
    });
    colItems.sort((a, b) => (b.vbrl * b.q) - (a.vbrl * a.q));
    const byId = new Map((cards || []).map((c) => [c.id, c]));
    // Pastas de venda: cada item leva o SLUG da pasta (sg), e a lista de
    // pastas vai junto (id = slug, que é o que a URL do perfil carrega).
    // Item sem pasta (ou de pasta apagada) cai na 1ª — a mesma regra da página
    // de Vendas. Sem pasta nenhuma, sai sem sg e o perfil mostra a grade plana.
    const sd = readSalesData();
    const slugs = saleFolderSlugs(sd.groups);
    const g0 = sd.groups.length ? sd.groups[0].id : null;
    const saleItems = [];
    sd.items.forEach((it) => {
      const card = byId.get(it.cardId);
      if (!card) return;
      const src = cardImageSources(card);
      saleItems.push({ id: card.id, n: card.name, s: card.set, num: card.number, lang: card.language, g: card.game, v: it.variant, q: 1, sp: it.price, cond: it.cond || "NM", cur, img: src.url, fb: src.fallback || "", sg: slugs.get(slugs.has(it.g) ? it.g : g0) });
    });
    const saleGroups = sd.groups.map((g) => ({ id: slugs.get(g.id), name: g.name || "" }))
      .filter((g) => saleItems.some((it) => it.sg === g.id));
    // Coleções (vitrine): marca cada carta com a sua coleção (f) e lista as
    // coleções que têm cartas (nome/estrelas/capa), na ordem do dono.
    const fdata = readFoldersData();
    colItems.forEach((it) => { const fid = fdata.assign[it.id]; if (fid) it.f = fid; });
    const used = new Set(colItems.map((it) => it.f).filter(Boolean));
    const pubFolders = fdata.folders
      .filter((f) => used.has(f.id))
      .map((f) => ({ id: f.id, name: f.name || "", stars: f.stars || 0, cover: f.cover || null }));

    // Tags: marca cada carta com suas tags (tg) e lista as tags usadas (id/nome/cor).
    const tdata = readTagsData();
    colItems.forEach((it) => { const ids = tdata.assign[it.id]; if (ids && ids.length) it.tg = ids.slice(); });
    const usedTags = new Set(); colItems.forEach((it) => (it.tg || []).forEach((id) => usedTags.add(id)));
    const pubTags = tdata.tags.filter((tg) => usedTags.has(tg.id)).map((tg) => ({ id: tg.id, name: tg.name || "", color: tg.color }));

    // Graded (slabs): cada um com graduadora (co), nota (gr) e valor graded (gv, só se showValues).
    const gradedItems = [];
    readGradedList().forEach((it) => {
      const card = byId.get(it.cardId);
      if (!card) return;
      const src = cardImageSources(card);
      const gv = showValues ? (it.value > 0 ? it.value : (gradedValue(card, it.company, it.grade).value || 0)) : 0;
      gradedItems.push({ id: card.id, n: card.name, s: card.set, num: card.number, lang: card.language, g: card.game, a: card.artist || "", v: it.variant, co: it.company, gr: it.grade, pr: it.pristine ? 1 : 0, gv, cur, img: src.url, fb: src.fallback || "" });
    });

    // Totais de espécie (Pokémon) e artista, tirados do índice mesclado — só pras
    // espécies/artistas que o dono TEM (payload compacto). Denominador do progresso.
    const speciesTotals = {}, artistTotals = {};
    if (idx) {
      const artIdx = {};
      (idx.artists || []).forEach((a) => { artIdx[a.name] = (artIdx[a.name] || 0) + (a.cardIds ? a.cardIds.length : 0); });
      const spSeen = new Set(), arSeen = new Set();
      colItems.forEach((it) => { const sp = it.pk || speciesName(it.n); if (sp) spSeen.add(sp); if (it.a) arSeen.add(it.a); });
      spSeen.forEach((sp) => { if (idx.pokemonTotals && idx.pokemonTotals[sp] != null) speciesTotals[sp] = idx.pokemonTotals[sp]; });
      arSeen.forEach((ar) => { if (artIdx[ar] != null) artistTotals[ar] = artIdx[ar]; });
    }
    // Pokédex: só os totais (capturados/total), do cache que a página da
    // Pokédex mantém — a lista de dexIds não sai daqui.
    const dexProg = readDexProgress();
    return { collection: { items: colItems }, sales: { items: saleItems, cur, scope: "sale", groups: saleGroups }, folders: pubFolders, tags: pubTags, graded: { items: gradedItems }, setsMeta, speciesTotals, artistTotals, showValues: !!showValues, dex: dexProg ? { c: dexProg.c, t: dexProg.t } : undefined };
  }
  // Publica/atualiza (ou apaga) o perfil público conforme is_public. Debounced e
  // só re-envia se o payload mudou. Chamado pelas páginas (coleção/vendas).
  let lastPublished = null;
  let publishT = null;
  // `agora` pula o debounce e devolve a promessa: o "Compartilhar" de uma pasta
  // de venda recém-criada espera o perfil sair, senão o link copiado abriria
  // a pasta antes de ela existir no perfil publicado.
  function publishProfile(cards, owned, prices, agora) {
    clearTimeout(publishT);
    const run = async () => {
      // Catálogo incompleto nesta sessão (chunk de set pulado por falha de
      // rede): NÃO republica. buildPublicPayload filtra o catálogo carregado
      // por posse — publicar agora reescreveria o perfil público sem as cartas
      // do set que faltou. O próximo carregamento completo publica normalmente.
      if (catalogoIncompleto) { console.warn("Sleevu: perfil não republicado (catálogo incompleto nesta sessão)"); return; }
      const p = getProfile();
      if (!getSession() || !p.handle || p.handle.length < 3) return;
      if (!p.isPublic) {
        if (lastPublished !== "DELETED") { lastPublished = "DELETED"; await deletePublicProfile(); }
        return;
      }
      const payload = buildPublicPayload(cards, owned, prices, p.showValues, getCurrency());
      const json = JSON.stringify({ h: p.handle, n: p.displayName, sv: p.showValues, d: payload });
      if (json === lastPublished) return;
      lastPublished = json;
      await pushPublicProfile(payload);
    };
    if (agora) return run();
    publishT = setTimeout(run, 1500);
  }

  // Apaga a conta na nuvem (RPC `delete_account` com security definer: remove
  // collections + shares + o usuário do auth). Retorna true se deu certo.
  async function deleteAccount() {
    let s = getSession();
    if (!s) return true;
    if (Date.now() - (s.ts || 0) > 50 * 60 * 1000) s = (await refreshSession()) || s;
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/delete_account`, {
        method: "POST", headers: authHeaders(s.access_token), body: "{}"
      });
      return r.ok;
    } catch (e) { return false; }
  }

  const lastPushedByGame = {};
  // PENDÊNCIA que sobrevive à página (2026-10-08). O que foi editado e não teve
  // o push confirmado ficava só neste aparelho: a saída da página tenta um
  // push keepalive, mas o corpo de um jogo passa dos 64 KB que o keepalive
  // aceita com algumas centenas de cartas, e o boot seguinte carimba o local
  // como "já enviado" quando a nuvem não traz nada novo. Agora a saída grava
  // QUAIS jogos ficaram devendo (com o dono, pra não subir pra outra conta) e
  // o próximo boot com pull bom sobe o snapshot mesclado deles. Também é o que
  // segura o login cujo pull falhou: ele não sobe nada e deixa todos os jogos
  // devendo, pro merge acontecer quando a nuvem responder.
  const PENDENCIA_KEY = "tcg-sync-pendente-v1";
  function lePendencia(uid) {
    try {
      const p = JSON.parse(localStorage.getItem(PENDENCIA_KEY) || "null");
      return p && p.u === uid && Array.isArray(p.g) ? p.g.filter((g) => GAME_SLUGS.includes(g)) : [];
    } catch (e) { return []; }
  }
  function gravaPendencia(uid, jogos) {
    try {
      if (jogos.length) localStorage.setItem(PENDENCIA_KEY, JSON.stringify({ u: uid, g: [...new Set(jogos)] }));
      else localStorage.removeItem(PENDENCIA_KEY);
    } catch (e) { /* sem armazenamento: fica como antes */ }
  }
  // O que ESTE aparelho já viu de cada linha (2026-10-08): { jogo: updated_at
  // em ms } da última vez que a mesclou ou que subiu ela. O boot só baixa a
  // linha cuja versão na nuvem é outra (ver marcasDaNuvem). Depois de um push
  // confirmado vale o updated_at que o próprio push gravou — se a nuvem
  // carimbar outro (gatilho), o próximo boot baixa a linha uma vez e se
  // acerta. Com o dono, como a pendência.
  const VISTO_KEY = "tcg-sync-visto-v1";
  function leVisto(uid) {
    try {
      const v = JSON.parse(localStorage.getItem(VISTO_KEY) || "null");
      return v && v.u === uid && v.g && typeof v.g === "object" ? v.g : {};
    } catch (e) { return {}; }
  }
  function gravaVisto(uid, g) {
    try { localStorage.setItem(VISTO_KEY, JSON.stringify({ u: uid, g })); } catch (e) { /* sem armazenamento: o boot baixa as linhas */ }
  }
  // Jogos com linha na nuvem (o boot conta pelas marcas; o push confirmado soma).
  const naNuvem = new Set();
  function anotaSubida(uid, jogos, quando) {
    const v = leVisto(uid);
    jogos.forEach((g) => { naNuvem.add(g); v[g] = Date.parse(quando); });
    gravaVisto(uid, v);
  }
  // Linha só pra jogo que TEM dado (2026-10-08). O login subia os 22 jogos e
  // uma edição numa chave global mantinha os 22 — cada linha com uma cópia
  // inteira das globais (binders, decks, listas…), que todo pull baixava.
  // Linha que JÁ existe segue sendo atualizada: a cópia das globais dela não
  // pode envelhecer (o merge de uma cópia velha traria de volta o que foi
  // apagado). Jogo sem linha só ganha uma com carta, desejo, preço ou
  // histórico. Conta sem linha nenhuma e sem jogo com dado ganha UMA (o jogo
  // da sessão, ou Pokémon), senão as globais nunca subiriam.
  const temAlgo = (v) => !!v && (typeof v !== "object" || Object.keys(v).length > 0);
  const temDadoDoJogo = (snap) => ["collection", "wishlist", "prices", "history2"].some((k) => temAlgo(snap && snap[k]));
  function linhasQueSobem(byGame) {
    const out = {};
    Object.keys(byGame).forEach((g) => { if (naNuvem.has(g) || temDadoDoJogo(byGame[g])) out[g] = byGame[g]; });
    const g = GAME_SLUGS.includes(currentGame()) ? currentGame() : "pokemon";
    if (!naNuvem.size && !Object.keys(out).length && byGame[g] && Object.values(byGame[g]).some(temAlgo)) out[g] = byGame[g];
    return out;
  }
  // Jogos tocados pelas chaves sujas: chave de um jogo -> o jogo; chave GLOBAL
  // de sync (binders, listas, custos…) -> todos, porque ela vai em toda linha
  // (o syncPush faz igual).
  const BASES_DO_JOGO = ["collection-v3", "collection-meta-v1", "wishlist-v1", "wishlist-meta-v1", "prices-v1", "history-v2"];
  function jogosDasChaves() {
    const globais = new Set(Object.values(SYNC_KEYS));
    const out = new Set();
    chavesSujas.forEach((key) => {
      const g = GAME_SLUGS.find((x) => BASES_DO_JOGO.some((b) => key === `tcg-collector-${x}-${b}`));
      if (g) out.add(g);
      else if (globais.has(key)) GAME_SLUGS.forEach((x) => out.add(x));
    });
    return [...out];
  }
  // Lê a sessão na hora de cada push (pega o token renovado) e renova de forma
  // preguiçosa antes de expirar (token do Supabase dura ~1h) — sem isso o sync
  // morre silenciosamente depois de uma hora. Percorre TODOS os jogos (páginas
  // unificadas editam qualquer jogo, não só o da sessão); só empurra o que mudou.
  // Rodadas do laço desde a última varredura COMPLETA (ver syncPush).
  let rodadasDesdeVarredura = 0;
  let pushPendente = false; // algum push não confirmou: reter na próxima rodada
  const RODADAS_ATE_VARREDURA = 15; // 15 x 20 s = 5 min
  async function syncPush(keepalive) {
    let s = getSession();
    if (!s) return;
    if (Date.now() - (s.ts || 0) > 50 * 60 * 1000) {
      s = (await refreshSession()) || getSession();
      if (!s) return;
    }
    // NADA FOI EDITADO: não há o que empurrar. Sem esta saída, o laço refazia a
    // cada 20 segundos, pra sempre, o snapshot dos 13 jogos — dezenas de
    // JSON.parse do localStorage e 13 JSON.stringify — só pra concluir que o
    // resultado era igual ao da rodada anterior. Numa coleção de 5 mil cartas
    // isso media ~18 ms por rodada no desktop (uns 70 ms num celular), e o pico
    // caía em cima de qualquer toque que acontecesse junto.
    //
    // A saída é conservadora de propósito:
    //  · a cada 5 minutos uma rodada varre tudo mesmo assim, então uma escrita
    //    que não passe pelo scheduleWrite atrasa no máximo isso (antes desta
    //    guarda ela seria pega em 20 s — é o preço, e é pequeno perto de um push
    //    que só acontece quando algo muda);
    //  · quem decide o que sobe continua sendo a comparação com o último JSON
    //    enviado, logo abaixo. Isto aqui só evita CALCULAR esse JSON à toa.
    // O push de SAÍDA (pagehide / aba oculta, keepalive=true) varria tudo
    // sempre, duas vezes por navegação (os dois eventos disparam juntos): ~45 ms
    // no desktop com uma coleção grande, sem nada editado. Desde 2026-10-08 ele
    // respeita o mesmo portão — o que sobrar fica na pendência (abaixo), que o
    // próximo boot sobe.
    const varreduraCompleta = !keepalive && ++rodadasDesdeVarredura >= RODADAS_ATE_VARREDURA;
    if (varreduraCompleta) rodadasDesdeVarredura = 0;
    // `pushPendente` mantém a rodada acordada enquanto houver push que não
    // confirmou (offline, 5xx). Sem ele, o retry de 20 segundos viraria um
    // retry de 5 minutos: a edição que falhou já teria limpado as chaves sujas.
    else if (!chavesSujas.size && !pushPendente) return;
    chavesSujas.clear();

    const cacheLeitura = new Map(); // ver localSnapshot: as 12 chaves globais
    pushPendente = false;
    const aSubir = {}, jsonPorJogo = {};
    for (const g of GAME_SLUGS) {
      const snap = localSnapshot(g, cacheLeitura);
      const json = JSON.stringify(snap);
      if (json === lastPushedByGame[g]) continue;
      aSubir[g] = snap;
      jsonPorJogo[g] = json;
    }
    // Jogo sem dado e sem linha na nuvem não ganha linha (linhasQueSobem): fica
    // como enviado e volta à conta quando o snapshot dele mudar de novo.
    const sobem = linhasQueSobem(aSubir);
    Object.keys(aSubir).forEach((g) => { if (!sobem[g]) { lastPushedByGame[g] = jsonPorJogo[g]; delete aSubir[g]; } });
    const jogos = Object.keys(aSubir);
    if (!jogos.length) return;
    // Saindo da página: grava ANTES de enviar quais jogos ficam devendo. Se o
    // push de saída não chegar (página fechada, corpo acima do teto do
    // keepalive), o próximo boot sobe esses jogos depois do merge.
    if (keepalive) gravaPendencia(s.user.id, lePendencia(s.user.id).concat(jogos));
    // Só marca como enviado APÓS o push confirmar (r.ok) — marcar antes fazia
    // um push falho (offline/5xx) nunca ser retentado até a PRÓXIMA edição.
    const confirma = (ok) => {
      if (ok) {
        jogos.forEach((g) => { lastPushedByGame[g] = jsonPorJogo[g]; });
        gravaPendencia(s.user.id, lePendencia(s.user.id).filter((g) => !jogos.includes(g)));
      } else pushPendente = true; // tenta de novo na próxima rodada
    };
    // UM POST pros vários jogos (o PostgREST faz upsert de um array, linha a
    // linha). Qualquer edição numa chave GLOBAL (decks, listas, binders,
    // graded…) muda o snapshot dos 13 jogos de uma vez: era um POST por jogo,
    // 13 round-trips em série no celular por um "+1" de quantidade. Um jogo só
    // continua indo pelo caminho simples.
    if (jogos.length === 1) {
      const g = jogos[0];
      pushRemote(s.access_token, s.user.id, aSubir[g], keepalive, g).then(confirma);
    } else {
      pushAllRemote(s.access_token, s.user.id, aSubir, keepalive).then(confirma);
    }
  }
  function startSyncLoop() {
    setInterval(() => syncPush(false), 20000);
    // UM push por saída: na navegação a aba fica oculta e a página vai embora
    // no mesmo instante, e cada evento disparava o seu.
    // A página que volta (aba visível de novo, ou restaurada do bfcache) pode
    // sair de novo.
    let saindo = false;
    const sai = () => { if (!saindo) { saindo = true; syncPush(true); } };
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") sai(); else saindo = false; });
    window.addEventListener("pagehide", sai);
    window.addEventListener("pageshow", () => { saindo = false; });
  }

  // --- Troubleshooting (suporte): versão + limpar cache + forçar sync ---
  // Versão do app pro suporte saber o que o usuário está rodando. Bump junto com
  // o SHELL_CACHE do sw.js quando sair algo relevante.
  const APP_VERSION = "1.0.0";

  // Limpa SÓ os caches do app (Service Worker: código/catálogo/imagens) e
  // desregistra o SW — a coleção no localStorage fica intacta. Resolve "código
  // velho preso" / glitches sem perder dados. Recarrega no fim pra reinstalar.
  async function clearDataCache() {
    if (!window.confirm(t("ts.clearConfirm"))) return;
    try {
      if (window.caches) { const keys = await caches.keys(); await Promise.all(keys.map((k) => caches.delete(k))); }
      if (navigator.serviceWorker) { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map((r) => r.unregister())); }
    } catch (e) { /* best-effort: recarrega de qualquer jeito */ }
    window.location.reload();
  }

  // Puxa a versão mais recente da nuvem e mescla (mesmo fluxo do boot). Precisa
  // estar logado. Recarrega no fim pra refletir.
  async function forceSync(btn) {
    let session = getSession();
    if (!session) { window.alert(t("ts.syncNeedsLogin")); return; }
    const label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "…"; }
    const fail = (msg) => { if (btn) { btn.disabled = false; btn.textContent = label; } window.alert(msg); };
    session = (await refreshSession()) || session;
    if (!getSession()) { fail(t("ts.syncNeedsLogin")); return; }
    const remoteAll = await pullAllRemote(session.access_token, session.user.id);
    if (!remoteAll) { fail(t("ts.syncError")); return; }
    const mesclado = {};
    Object.keys(remoteAll).forEach((g) => { if (GAME_SLUGS.includes(g)) naNuvem.add(g); });
    for (const g of GAME_SLUGS) {
      const merged = mergeData(localSnapshot(g), remoteAll[g] || {});
      writeSnapshot(merged, g);
      mesclado[g] = merged;
    }
    await moveMiracleBattle(mesclado);
    if (!(await pushAllRemote(session.access_token, session.user.id, linhasQueSobem(mesclado)))) { fail(t("ts.syncError")); return; }
    gravaPendencia(session.user.id, []); // subiu tudo: nada mais devendo
    window.location.reload();
  }

  // Modal de Troubleshooting (aberto pelo menu da conta e por qualquer
  // [data-open-troubleshoot], ex.: a página de Ajuda).
  function openTroubleshooting() {
    let modal = document.getElementById("troubleshootModal");
    if (!modal) { modal = document.createElement("div"); modal.id = "troubleshootModal"; modal.className = "ts-modal"; document.body.appendChild(modal); }
    const loggedIn = !!getSession();
    modal.innerHTML = `
      <div class="ts-backdrop" data-ts-close></div>
      <section class="ts-panel" role="dialog" aria-modal="true" aria-labelledby="tsTitle">
        <button type="button" class="ts-close" data-ts-close aria-label="${escapeAttribute(t("modal.close"))}">${CLOSE_ICON}</button>
        <h2 id="tsTitle">${escapeHtml(t("ts.title"))}</h2>
        <p class="ts-intro">${escapeHtml(t("ts.intro", { version: APP_VERSION }))}</p>
        <p class="ts-hint">${escapeHtml(t("ts.cacheHint"))}</p>
        <button type="button" class="secondary ts-action" data-ts-clear>${escapeHtml(t("ts.clearCache"))}</button>
        <p class="ts-hint">${escapeHtml(t("ts.syncHint"))}</p>
        <button type="button" class="secondary ts-action" data-ts-sync${loggedIn ? "" : " disabled"}>${escapeHtml(t("ts.forceSync"))}</button>
        ${loggedIn ? "" : `<p class="ts-note">${escapeHtml(t("ts.syncNeedsLogin"))}</p>`}
        <p class="ts-contact">${escapeHtml(t("ts.contact"))}
          <a href="mailto:hi@sleevu.app">hi@sleevu.app</a></p>
      </section>`;
    document.body.classList.add("preview-open");
    // Gestão de foco + Escape SEM vazar: o removeEventListener fica no close()
    // (antes, fechar pelo × ou backdrop acumulava um keydown por abertura).
    const opener = document.activeElement;
    const esc = (e) => { if (e.key === "Escape") close(); };
    const close = () => {
      document.removeEventListener("keydown", esc);
      modal.remove();
      document.body.classList.remove("preview-open");
      if (opener && document.contains(opener) && opener.focus) opener.focus();
    };
    modal.addEventListener("click", (event) => {
      if (event.target.closest("[data-ts-close]")) { close(); return; }
      if (event.target.closest("[data-ts-clear]")) { clearDataCache(); return; }
      if (event.target.closest("[data-ts-sync]")) { forceSync(event.target.closest("[data-ts-sync]")); return; }
    });
    document.addEventListener("keydown", esc);
    const closeBtn = modal.querySelector(".ts-close");
    if (closeBtn) closeBtn.focus();
  }

  // Qualquer link/botão com [data-open-troubleshoot] abre o modal (ex.: Ajuda).
  function initTroubleshootTriggers() {
    document.addEventListener("click", (event) => {
      const trigger = event.target.closest("[data-open-troubleshoot]");
      if (trigger) { event.preventDefault(); openTroubleshooting(); }
    });
  }

  function initAuth() {
    if (!AUTH_ENABLED) return;
    const actions = document.querySelector(".header-actions");
    if (!actions) return;

    const slot = document.createElement("div");
    slot.className = "auth-slot";
    actions.appendChild(slot);

    // --- Export/Import (agora vivem no menu da conta) ---
    function dl(content, filename, type) {
      const blob = new Blob([content], { type });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      // Na página e com o revoke adiado, como os outros downloads do site: o
      // Safari aborta o download do backup se a URL some no mesmo tique.
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    // O que fica de FORA, de propósito:
    //  • `collectionMeta`/`favoritesMeta`/`dexOwnedMeta` (carimbos de LWW do sync). Restaurar um
    //    backup tem que VENCER, e é o que acontece sem eles: o replace() carimba
    //    tudo como "agora", e favoritos sem meta empatam no merge — empate faz
    //    união, então nada se perde. Trazer o carimbo velho junto faria o
    //    remoto ganhar do arquivo que a pessoa acabou de restaurar.
    //  • `history2` (histórico do portfólio): é POR JOGO, e este backup só cobre
    //    o jogo da sessão nas chaves por jogo — salvar o histórico de um jogo só
    //    seria mais confuso do que não salvar. Ele também se reconstrói sozinho
    //    com o uso.
    function backupObject() {
      const payload = {
        version: 3, exportedAt: new Date().toISOString(),
        collection: createCollectionStore().toObject(),
        wishlist: createWishlistStore().toObject(),
        prices: createPriceStore().toObject()
      };
      try { const b = JSON.parse(localStorage.getItem(SYNC_KEYS.binders) || "null"); if (b) payload.binders = b; } catch (e) { /* ignora */ }
      // Decks estavam de FORA deste backup desde que a feature nasceu: eles
      // sincronizam na nuvem (SYNC_KEYS.decks), então o buraco só aparecia pra
      // quem usa sem conta — exportava o backup "completo", restaurava noutro
      // navegador e os decks não vinham. São dado autoral, o mais caro de
      // reconstruir do site.
      try { const dk = JSON.parse(localStorage.getItem(SYNC_KEYS.decks) || "null"); if (dk) payload.decks = dk; } catch (e) { /* ignora */ }
      try { const f = JSON.parse(localStorage.getItem(SYNC_KEYS.folders) || "null"); if (f) payload.folders = f; } catch (e) { /* ignora */ }
      try { const sa = JSON.parse(localStorage.getItem(SYNC_KEYS.sales) || "null"); if (sa) payload.sales = sa; } catch (e) { /* ignora */ }
      try { const gr = JSON.parse(localStorage.getItem(SYNC_KEYS.graded) || "null"); if (gr) payload.graded = gr; } catch (e) { /* ignora */ }
      try { const tg = JSON.parse(localStorage.getItem(SYNC_KEYS.tags) || "null"); if (tg) payload.tags = tg; } catch (e) { /* ignora */ }
      try { const li = JSON.parse(localStorage.getItem(SYNC_KEYS.lists) || "null"); if (li) payload.lists = li; } catch (e) { /* ignora */ }
      try { const sd = JSON.parse(localStorage.getItem(SYNC_KEYS.sold) || "null"); if (sd) payload.sold = sd; } catch (e) { /* ignora */ }
      try { const co = JSON.parse(localStorage.getItem(SYNC_KEYS.costs) || "null"); if (co) payload.costs = co; } catch (e) { /* ignora */ }
      try { const wt = JSON.parse(localStorage.getItem(SYNC_KEYS.wishTargets) || "null"); if (wt) payload.wishTargets = wt; } catch (e) { /* ignora */ }
      try { const fav = JSON.parse(localStorage.getItem(SYNC_KEYS.favorites) || "null"); if (Array.isArray(fav)) payload.favorites = fav; } catch (e) { /* ignora */ }
      try { const dx = JSON.parse(localStorage.getItem(SYNC_KEYS.dexOwned) || "null"); if (Array.isArray(dx)) payload.dexOwned = dx; } catch (e) { /* ignora */ }
      try { const mi = JSON.parse(localStorage.getItem(SYNC_KEYS.manual) || "null"); if (mi) payload.manual = mi; } catch (e) { /* ignora */ }
      return payload;
    }
    function exportJson() {
      dl(JSON.stringify(backupObject(), null, 2), "tcg-collection.json", "application/json");
      // Carimbo pro aviso de backup: exportou = protegido por 30 dias.
      try { localStorage.setItem("tcg-backup-exported-at", String(Date.now())); } catch (e) { /* ignora */ }
      logEvento("backup_done");
    }
    async function exportCsv() {
      let byId = new Map();
      try { const cat = await loadCatalog(); byId = new Map((cat.cards || []).map((c) => [c.id, c])); } catch (e) { /* CSV sem nomes */ }
      dl("﻿" + buildCollectionCsv(createCollectionStore(), createPriceStore(), byId), "tcg-collection.csv", "text/csv;charset=utf-8");
      logEvento("export_done", { f: "csv" });
    }
    // A importação (backup JSON, CSV genérico, CSV do Dex) saiu daqui: vive em
    // src/backup-import.js e desce sob demanda — ver importBackupJson no
    // export do TCGShared. A página Exportar/Importar (backup.html) e o banner
    // de backup usam as MESMAS rotinas de export.
    window.TCGShared.exportBackupJson = exportJson;
    window.TCGShared.exportBackupCsv = exportCsv;
    window.TCGShared.deleteAccountFlow = deleteAccountFlow;

    // Instalar como app (PWA): só aparece quando dá pra instalar.
    const installItem = `<li class="lang-dd-option auth-install" role="menuitem" tabindex="0" data-pwa-install hidden>${escapeHtml(t("pwa.install"))}</li>`;
    function updateInstallItem() {
      const el = slot.querySelector("[data-pwa-install]");
      if (el) el.hidden = !canInstallPWA();
    }
    async function pwaInstall() {
      await pwaInstallFlow(); // prompt no Android, folha de 2 passos no iOS
      updateInstallItem();
    }
    document.addEventListener("sleevu:installable", updateInstallItem);

    // Atalhos de navegação (relativos — site único).
    // Apoiar (lugar do "assine" dos concorrentes — aqui é grátis, só doação).
    const supportItem = `<li class="auth-sep" aria-hidden="true"></li>
      <a class="lang-dd-option auth-link auth-support" role="menuitem" href="https://ko-fi.com/fernandopepe" target="_blank" rel="noopener">${escapeHtml(t("auth.support"))}</a>`;
    // Dados: um item só — a página backup.html concentra export/import com
    // explicação de cada formato (o menu tinha 5 itens crípticos).
    const dataItems = `<li class="auth-sep" aria-hidden="true"></li>
      <a class="lang-dd-option auth-link" role="menuitem" href="backup">${escapeHtml(t("auth.transfer"))}</a>`;
    // Sobre (ajuda + troubleshooting + privacidade/termos).
    // Blog e Ferramentas aqui também: o celular tem a mesma lista na tela
    // Perfil (account.html, desenhada à parte desde 2026-10-26), e a barra de
    // baixo não tem vaga pro "Mais" do topo.
    const aboutItems = `<li class="auth-sep" aria-hidden="true"></li>
      <a class="lang-dd-option auth-link" role="menuitem" href="tools">${escapeHtml(t("dash.tools"))}</a>
      <a class="lang-dd-option auth-link" role="menuitem" href="blog">${escapeHtml(t("nav.blog"))}</a>
      <a class="lang-dd-option auth-link" role="menuitem" href="novidades" data-news-link>${escapeHtml(t("news.heading"))}</a>
      <a class="lang-dd-option auth-link" role="menuitem" href="settings">${escapeHtml(t("footer.settings"))}</a>
      <a class="lang-dd-option auth-link" role="menuitem" href="help">${escapeHtml(t("footer.help"))}</a>
      <li class="lang-dd-option" role="menuitem" tabindex="0" data-troubleshoot>${escapeHtml(t("ts.title"))}</li>
      <a class="lang-dd-option auth-link" role="menuitem" href="privacy">${escapeHtml(t("footer.privacy"))}</a>
      <a class="lang-dd-option auth-link" role="menuitem" href="terms">${escapeHtml(t("footer.terms"))}</a>`;
    // Apagar dados (zona de perigo).
    // "Apagar conta e dados" saiu do menu — mora nas Configurações (zona de
    // perigo), via window.TCGShared.deleteAccountFlow.
    const deleteItem = "";

    // Apaga conta+nuvem (logado) ou só os dados locais (deslogado), e zera tudo.
    async function deleteAccountFlow() {
      const session = getSession();
      if (!window.confirm(session ? t("auth.deleteConfirmAccount") : t("auth.deleteConfirmLocal"))) return;
      if (session) {
        const ok = await deleteAccount();
        if (!ok) { window.alert(t("auth.deleteError")); return; }
      }
      // Bloqueia qualquer regravação pendente (stores em memória / flush no pagehide).
      dataWiped = true;
      pendingWrites.clear();
      try { Object.keys(localStorage).filter((k) => /^tcg-/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* ignora */ }
      try { if (window.indexedDB) indexedDB.deleteDatabase("tcg-collector"); } catch (e) { /* fotos de binder */ }
      try { await caches.delete("tcg-colecao-v1"); } catch (e) { /* cópia das cartas da coleção (src/colecao-guardada.js) */ }
      try { setSession(null); } catch (e) { /* cookie de sessão não pode sobreviver à exclusão da conta */ }
      forgetLastAccount(); // conta que não existe mais não pode seguir sendo oferecida no login
      window.location.replace(window.location.pathname);
    }
    const fileInput = `<input type="file" accept="application/json" data-import-input hidden aria-label="${escapeAttribute(t("auth.import"))}">
      <input type="file" accept=".csv,text/csv" data-import-dex-input hidden aria-label="${escapeAttribute(t("dex.import"))}">
      <input type="file" accept=".csv,text/csv" data-import-csv-input hidden aria-label="${escapeAttribute(t("csvimport.menu"))}">`;

    function wireDropdown() {
      const dd = slot.querySelector("#authDd");
      if (!dd) return;
      const toggle = dd.querySelector("[aria-haspopup]");
      const menu = dd.querySelector(".lang-dd-menu");
      toggle.addEventListener("click", () => { const open = menu.hidden; if (open) refreshSyncStatus(); menu.hidden = !open; toggle.setAttribute("aria-expanded", String(open)); });
      document.addEventListener("click", (e) => { if (!menu.hidden && !e.target.closest("#authDd")) menu.hidden = true; });
    }

    function renderLoggedOut() {
      // Deslogado: só o botão "Entrar" (vai direto pro login). Sem submenu —
      // o menu de conta só existe quando há sessão.
      slot.innerHTML = `<button type="button" class="secondary auth-acct auth-signin" data-auth-login>${escapeHtml(t("auth.signIn"))}</button>`;
    }
    function renderLoggedIn(session) {
      const email = (session.user && session.user.email) || "conta";
      const initial = (email.trim().charAt(0) || "?").toUpperCase();
      // Atalho pro hub de perfil do dono (profile.html). De lá se vê o perfil público.
      const profileItem = `<a class="lang-dd-option auth-link" role="menuitem" href="profile">${escapeHtml(t("profile.heading"))}</a>`;
      slot.innerHTML = `<div class="lang-dd auth-dd" id="authDd">
        <button type="button" class="auth-avatar" aria-haspopup="menu" aria-expanded="false" aria-label="${escapeAttribute(email)}" title="${escapeAttribute(email)}">${escapeHtml(initial)}</button>
        <ul class="lang-dd-menu auth-menu" role="menu" hidden>
          <li class="lang-dd-option auth-email">${escapeHtml(email)}</li>
          <li class="auth-sync" data-auth-sync></li>
          ${profileItem}
          ${installItem}
          ${supportItem}
          ${dataItems}
          ${aboutItems}
          ${deleteItem}
          <li class="auth-sep" aria-hidden="true"></li>
          <li class="lang-dd-option" role="menuitem" tabindex="0" data-auth-logout>${escapeHtml(t("auth.signOut"))}</li>
        </ul>
        ${fileInput}
      </div>`;
      wireDropdown();
      updateInstallItem();
      refreshSyncStatus();
    }
    // Mostra o estado da última sincronização (lido na hora de abrir o menu).
    function refreshSyncStatus() {
      const el = slot.querySelector("[data-auth-sync]");
      if (!el) return;
      const s = getSyncStatus();
      if (!s) { el.textContent = t("auth.syncIdle"); el.className = "auth-sync"; return; }
      el.textContent = s.ok ? t("auth.syncOk") : t("auth.syncFail");
      el.className = "auth-sync " + (s.ok ? "ok" : "fail");
    }

    slot.addEventListener("click", async (event) => {
      if (event.target.closest("[data-auth-login]")) {
        // Página de login dedicada; guarda de onde veio pra voltar depois.
        try { localStorage.setItem("tcg-login-return", window.location.pathname + window.location.search); } catch (e) { /* ignora */ }
        window.location.href = "login";
        return;
      }
      if (event.target.closest("[data-pwa-install]")) { pwaInstall(); return; }
      if (event.target.closest("[data-export-json]")) { exportJson(); return; }
      if (event.target.closest("[data-export-csv]")) { exportCsv(); return; }
      if (event.target.closest("[data-import]")) { const inp = slot.querySelector("[data-import-input]"); if (inp) inp.click(); return; }
      if (event.target.closest("[data-import-dex]")) { const inp = slot.querySelector("[data-import-dex-input]"); if (inp) inp.click(); return; }
      if (event.target.closest("[data-import-csv]")) { const inp = slot.querySelector("[data-import-csv-input]"); if (inp) inp.click(); return; }
      if (event.target.closest("[data-troubleshoot]")) { openTroubleshooting(); return; }
      if (event.target.closest("[data-delete-account]")) { deleteAccountFlow(); return; }
      if (event.target.closest("[data-auth-logout]")) { authSignOut(); }
    });
    slot.addEventListener("change", (event) => {
      const inp = event.target.closest("[data-import-input]");
      if (inp && inp.files && inp.files[0]) { window.TCGShared.importBackupJson(inp.files[0]); inp.value = ""; return; }
      const dexInp = event.target.closest("[data-import-dex-input]");
      if (dexInp && dexInp.files && dexInp.files[0]) { window.TCGShared.importDexCsvFile(dexInp.files[0]); dexInp.value = ""; }
      const csvInp = event.target.closest("[data-import-csv-input]");
      if (csvInp && csvInp.files && csvInp.files[0]) { window.TCGShared.importCsvFile(csvInp.files[0]); csvInp.value = ""; }
    });

    (async function boot() {
      // 1) Acabou de voltar do e-mail? Cria sessão, sincroniza e recarrega.
      const fresh = await consumeAuthRedirect();
      if (fresh) {
        renderLoggedIn(fresh);
        pageLoading(true); // sync inicial da conta (a página recarrega no fim)
        const remoteAll = await pullAllRemote(fresh.access_token, fresh.user.id);
        if (remoteAll) {
          const mesclado = {};
          Object.keys(remoteAll).forEach((g) => { if (GAME_SLUGS.includes(g)) naNuvem.add(g); });
          for (const g of GAME_SLUGS) {
            const merged = mergeData(localSnapshot(g), remoteAll[g] || {});
            writeSnapshot(merged, g);
            mesclado[g] = merged;
          }
          await moveMiracleBattle(mesclado);
          const sobem = linhasQueSobem(mesclado); // sem linha pra jogo sem dado
          if (!(await pushAllRemote(fresh.access_token, fresh.user.id, sobem))) gravaPendencia(fresh.user.id, Object.keys(sobem));
        } else {
          // Pull FALHOU (5xx, 429, rede trocando de Wi-Fi pra 4G): não sobe
          // nada. Sem o remoto na mão, o upsert trocaria cada linha da conta
          // pelo que este aparelho tem — num celular novo, a coleção vazia por
          // cima da nuvem (2026-10-08). Todos os jogos ficam devendo e o boot
          // da próxima página faz o merge e sobe quando a nuvem responder.
          gravaPendencia(fresh.user.id, GAME_SLUGS);
        }
        await pullProfile();
        // Sem @ depois de puxar o perfil = primeiro login (ou conta antiga que
        // nunca escolheu um): pergunta AQUI, em cima da tela "Entrando…" — o
        // único ponto em que todo usuário passa, uma vez por login. O timeout
        // do login.js não atropela: com sessão gravada, ele deixa a tela quieta.
        if (!getProfile().handle) await promptHandleOnboarding();
        // O reload abaixo chega SEM o #access_token, então a página de login
        // não teria como saber que ainda é uma volta de login e mostraria o
        // formulário por um instante. A marca mantém a tela de "entrando" de
        // pé até o redirect; o login.js a apaga quando mostra o formulário.
        try { sessionStorage.setItem("sleevu-entrando", "1"); } catch (e) { /* ignora */ }
        // Link mágico que aterrissa na HOME (Site URL do Supabase) segue pro
        // Hub pessoal: quem acabou de logar quer as suas coisas, não a landing.
        // /login recarrega em si (o login.js redireciona honrando o
        // tcg-login-return de quem foi barrado numa página); página funda
        // recarrega nela mesma — link profundo continua valendo.
        const pousou = (window.location.pathname.split("/").pop() || "").replace(/\.html$/, "");
        if (pousou === "" || pousou === "index") window.location.replace("/dashboard");
        else window.location.reload();
        return;
      }
      // 2) Sessão existente: puxa a VERSÃO de cada linha, baixa só as que
      // mudaram desde o que este aparelho viu e mescla (recarrega se algum mudou).
      let session = getSession();
      if (!session) { renderLoggedOut(); return; }
      // Token com menos de 50 min vale como está (2026-10-08): renovar em TODA
      // navegação era um round-trip a mais antes do pull e girava o refresh
      // token a cada página. Token recusado pela nuvem (401) renova logo abaixo.
      if (Date.now() - (session.ts || 0) > 50 * 60 * 1000) session = await refreshSession() || session;
      if (!getSession()) { renderLoggedOut(); return; }
      renderLoggedIn(session);
      if (session.user.lang !== currentLanguage) gravaIdiomaDoEmail(session);
      const uid = session.user.id;
      let changed = false;
      const aSubir = {};
      pageLoading(true); // puxando a coleção da nuvem (1º acesso pode demorar)
      let marcas = await marcasDaNuvem(session.access_token, uid);
      if (marcas === 401) {
        const nova = await refreshSession();
        if (!nova) { pageLoading(false); renderLoggedOut(); return; }
        session = nova;
        marcas = await marcasDaNuvem(session.access_token, uid);
        if (marcas === 401) marcas = null;
      }
      const visto = leVisto(uid);
      const mudaram = marcas ? Object.keys(marcas).filter((g) => marcas[g] !== visto[g]) : [];
      const remoteAll = !marcas ? null : mudaram.length ? await pullAllRemote(session.access_token, uid, mudaram) : {};
      // Página que não pode ligar o laço de sync: o que for editado nela vira
      // pendência na saída e sobe mesclado no próximo boot.
      const soPendencia = () => {
        pageLoading(false);
        const marca = () => gravaPendencia(uid, lePendencia(uid).concat(jogosDasChaves()));
        window.addEventListener("pagehide", marca);
        document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") marca(); });
      };
      if (!remoteAll) {
        // Pull FALHOU: esta página não sobe nada (2026-10-08). Com o laço
        // ligado e o `lastPushedByGame` vazio, o 1º push subia o snapshot local
        // de todos os jogos SEM o merge, apagando da nuvem o que outro aparelho
        // gravou desde o último pull deste (o upsert troca a linha inteira).
        soPendencia();
        return;
      }
      // Jogo sem linha na nuvem vale {} — é o que o pullRemote por jogo
      // devolvia, e é o que mantém o `lastPushedByGame` carimbado pro laço.
      // Linha que NÃO mudou desde o que este aparelho viu também vale {}: o
      // local já contém o que ela trouxe da última vez (foi mesclada ou subiu
      // daqui), então o merge não teria o que acrescentar.
      Object.keys(marcas).forEach((g) => naNuvem.add(g));
      // A versão vista de cada linha que segue igual, mais a das que desceram
      // agora e couberam no aparelho (ver o writeSnapshot abaixo).
      const vistoNovo = {};
      Object.keys(marcas).forEach((g) => { if (marcas[g] === visto[g]) vistoNovo[g] = marcas[g]; });
      const semGravar = []; // jogos cujo mesclado não coube no aparelho (cota cheia)
      const cacheBoot = new Map(); // ver localSnapshot: não reparseia as globais
      for (const g of GAME_SLUGS) {
        const remote = remoteAll[g] || {};
        const local = localSnapshot(g, cacheBoot);
        const localJson = JSON.stringify(local);
        if (g in remoteAll) vistoNovo[g] = marcas[g];
        // ATALHO pro jogo que a nuvem não conhece. Sem linha remota não há o que
        // a nuvem possa trazer, então `mergeData(local, {})` e
        // `mergeData(local, remote)` são a MESMA conta — o resultado da
        // comparação abaixo é sempre "não mudou". Fazer os dois merges e os dois
        // JSON.stringify pra chegar nisso era o grosso do trabalho deste laço:
        // ele roda pros 13 jogos em toda navegação, e quase ninguém tem carta em
        // mais de dois ou três.
        if (!remote || !Object.keys(remote).length) {
          lastPushedByGame[g] = localJson;
          continue;
        }
        // Compara MAÇÃ COM MAÇÃ. O localSnapshot só traz as chaves que existem
        // no localStorage; o mergeData SEMPRE devolve as 18 (com objetos vazios
        // onde não há nada). Comparar os dois crus dava "mudou" pra todo jogo
        // sem dados — ou seja, pra 11 dos 12 jogos de quase todo mundo —, e o
        // `changed` recarregava a PÁGINA INTEIRA no primeiro boot de cada
        // navegador. Justo no login novo, em cima da tela de "Entrando…".
        // A base é o local passado pelo MESMO mergeData: assim a pergunta vira
        // a certa — "a nuvem trouxe alguma coisa nova?".
        const base = JSON.stringify(mergeData(local, {}));
        const merged = mergeData(local, remote);
        if (JSON.stringify(merged) !== base) {
          // Não coube (cota cheia): a versão não conta como vista, e o próximo
          // boot baixa a linha e tenta de novo (ver semGravar lá embaixo).
          if (!writeSnapshot(merged, g)) { delete vistoNovo[g]; semGravar.push(g); }
          // O writeSnapshot acabou de mudar chaves GLOBAIS no localStorage; o
          // cacheBoot ainda guarda a versão pré-merge. Sem limpar, o merge do
          // jogo seguinte parte do global velho e pode regravar (e re-subir)
          // um blob SEM o que este jogo acabou de puxar da nuvem.
          cacheBoot.clear();
          aSubir[g] = merged; // sobe tudo de uma vez depois do laço
          changed = true;
        } else {
          // Snapshot CRU (não o normalizado): é o que o syncPush compara.
          lastPushedByGame[g] = localJson;
        }
      }
      gravaVisto(uid, vistoNovo); // antes do push: o push confirmado sobrescreve com a versão dele
      // O que ficou DEVENDO de outra página (saída sem push confirmado, pull
      // falho, login que não leu a nuvem) sobe agora, já mesclado. Sem isto o
      // laço acima carimbava o local como enviado quando a nuvem não trazia
      // nada novo, e a edição ficava só neste aparelho.
      lePendencia(uid).forEach((g) => { if (!aSubir[g]) aSubir[g] = localSnapshot(g, cacheBoot); });
      // Só com o pull que deu certo: o push abaixo regrava a linha inteira.
      if (await moveMiracleBattle(aSubir)) changed = true;
      // Jogo devendo que não tem dado nem linha (o login falho deixa os 22)
      // não ganha linha: sai da pendência sem subir.
      const sobem = linhasQueSobem(aSubir);
      const jogosASubir = Object.keys(sobem);
      if (jogosASubir.length) {
        const ok = await pushAllRemote(session.access_token, uid, sobem);
        // Falhou: tudo o que ia subir passa a dever (inclusive o merge que
        // trouxe novidade, que senão se perdia no reload logo abaixo) e o laço
        // tenta de novo na próxima rodada.
        gravaPendencia(uid, ok ? [] : jogosASubir);
        if (!ok) { jogosASubir.forEach((g) => { delete lastPushedByGame[g]; }); pushPendente = true; }
      } else if (lePendencia(uid).length) gravaPendencia(uid, []);
      // COTA CHEIA: o mesclado subiu (estava em memória), mas não coube no
      // aparelho. Recarregar entraria em laço — o boot mescla de novo e de novo
      // não grava — e o laço de sync subiria o local VELHO por cima da nuvem.
      // Esta página fica só com a pendência, e a versão não conta como vista
      // (o push acima a tinha marcado).
      if (semGravar.length) {
        const v = leVisto(uid);
        semGravar.forEach((g) => { delete v[g]; });
        gravaVisto(uid, v);
        soPendencia();
        return;
      }
      pageLoading(false);
      if (changed) { if (!document.documentElement.hasAttribute("data-ocupado")) window.location.reload(); return; } // data-ocupado: a foto do Centering Tool só existe em memória
      pullProfile(); // sincroniza o perfil (handle/visibilidade) sem bloquear
      startSyncLoop();
    })();

    // --- Aviso de backup (proteção contra perda de dados do local-first) ---
    // Coleção só neste navegador = limpar os dados apaga tudo. Banner discreto
    // quando há >= 20 cópias, SEM conta e SEM export recente (30d). "Depois"
    // adia 14 dias. Nunca derruba a página (try/catch em volta de tudo).
    function maybeShowBackupBanner() {
      try {
        if (/login\.html$/i.test(window.location.pathname)) return; // já está resolvendo
        if (getSession()) return; // logado = sincronizado na nuvem
        const SNOOZE_KEY = "tcg-backup-snooze-until";
        const EXPORT_KEY = "tcg-backup-exported-at";
        if (Date.now() < Number(localStorage.getItem(SNOOZE_KEY) || 0)) return;
        if (Date.now() - Number(localStorage.getItem(EXPORT_KEY) || 0) < 30 * 864e5) return;
        let copies = 0;
        GAME_SLUGS.forEach((g) => {
          const raw = JSON.parse(localStorage.getItem(`tcg-collector-${g}-collection-v3`) || "{}");
          Object.values(raw).forEach((variants) => Object.values(variants || {}).forEach((conds) => Object.values(conds || {}).forEach((q) => { copies += Number(q) || 0; })));
        });
        if (copies < 20) return;
        const header = document.querySelector(".app-header");
        if (!header) return;
        const bar = document.createElement("div");
        bar.className = "backup-banner";
        bar.setAttribute("role", "status");
        bar.innerHTML = `<span class="backup-banner-text">${escapeHtml(t("backup.banner", { n: copies }))}</span>
          <span class="backup-banner-actions">
            <button type="button" class="backup-banner-btn is-primary" data-backup-login>${escapeHtml(t("backup.createAccount"))}</button>
            <button type="button" class="backup-banner-btn" data-backup-export>${escapeHtml(t("backup.export"))}</button>
            <button type="button" class="backup-banner-later" data-backup-later>${escapeHtml(t("backup.later"))}</button>
          </span>`;
        header.insertAdjacentElement("afterend", bar);
        bar.addEventListener("click", (event) => {
          if (event.target.closest("[data-backup-login]")) {
            try { localStorage.setItem("tcg-login-return", window.location.pathname + window.location.search); } catch (e) { /* ignora */ }
            window.location.href = "login";
            return;
          }
          if (event.target.closest("[data-backup-export]")) { exportJson(); bar.remove(); return; }
          if (event.target.closest("[data-backup-later]")) {
            try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + 14 * 864e5)); } catch (e) { /* ignora */ }
            bar.remove();
          }
        });
      } catch (e) { /* aviso é opcional: nunca quebra a página */ }
    }
    maybeShowBackupBanner();
  }

  // Título "Procurar:" acima do campo de busca. É um <label> de verdade ligado
  // ao campo (a11y: leitor de tela anuncia o rótulo, e clicar nele foca a
  // busca) — antes era só uma <div> decorativa.
  // Hoje as 10 páginas com .page-search já trazem o <label> no HTML: criá-lo
  // aqui, depois do primeiro paint, empurrava tudo ~26px pra baixo e era a
  // MAIOR fonte de CLS do site. Esta função virou rede de segurança — sai na
  // primeira linha quando o rótulo já está no markup. Página nova com busca
  // deve trazer o <label class="page-search-label" for="..."> no HTML.
  function initSearchLabel() {
    const section = document.querySelector(".page-search");
    if (!section) return;
    const prev = section.previousElementSibling;
    if (prev && prev.classList.contains("page-search-label")) return;
    const input = section.querySelector('input[type="search"], input[type="text"], input:not([type])');
    const label = document.createElement(input ? "label" : "div");
    label.className = "page-search-label";
    label.textContent = t("search.title");
    if (input) {
      if (!input.id) input.id = "pageSearchInput";
      label.setAttribute("for", input.id);
    }
    section.parentNode.insertBefore(label, section);
  }

  // Prefixa o título (H1) das páginas de explorar (Sets, Pokédex, Artistas,
  // Treinadores, Todas as cartas) com o nome do jogo que está sendo visto
  // (Pokémon/Lorcana), pra não confundir. O nome vai no .h1-jogo, irmão do
  // .h1-titulo (o do data-i18n): o re-translate reescreve só o título e o nome
  // fica. Até 2026-11-16 era data-game + ::before, que o robô não lê como
  // texto; o HTML antigo (sem o .h1-jogo) ainda cai nele.
  function initPageGameTitle() {
    const nav = document.querySelector(".page-nav[data-active-page]");
    if (!nav) return;
    const GAME_TITLE_PAGES = ["pokedex", "lore", "sets", "artists", "trainers", "cards"];
    if (!GAME_TITLE_PAGES.includes(nav.dataset.activePage)) return;
    const game = (window.SLEEVU && window.SLEEVU.game) || "pokemon";
    const name = window.SLEEVU && window.SLEEVU.name;
    if (game === "hub" || !name) return;
    const h1 = document.querySelector(".page-head h1") || document.querySelector("main h1");
    const lineDef = lineDefOf(game, lineParamOf());
    const rotulo = lineDef ? lineDef.label : name;
    const nomeDoJogo = h1 && h1.querySelector(".h1-jogo");
    if (nomeDoJogo) { nomeDoJogo.textContent = rotulo; nomeDoJogo.hidden = false; }
    else if (h1) h1.dataset.game = rotulo;
    // Trilha: "Jogos › Pokémon" (na linha, "Vintage › Naruto Data Carddass").
    // Só se ninguém montou antes (a vista de série, no app.js, estende a
    // trilha com o próprio nível).
    const trilha = document.querySelector(".crumbs");
    if (trilha && trilha.children.length === 1) setCrumbs([{ label: rotulo }], jogoVintage(game, lineParamOf()));
  }

  // O jogo (ou a linha) mora no menu Vintage? A régua é a do game.js
  // (SLEEVU.vintageDoJogo), a mesma que acende o item Vintage do menu.
  function jogoVintage(game, line) {
    const sl = window.SLEEVU;
    return !!(sl && sl.vintageDoJogo && sl.vintageDoJogo(game, line || ""));
  }

  // Trilha do cabeçalho (2026-09-30, pedido do Fernando, no molde do
  // Collectr: "Sets › Pokemon › 30th Celebration"). O HTML traz só o 1º nível
  // (Jogos → hub, com data-i18n); aqui entram os seguintes. Todo nível é link
  // menos o último, que é a página atual. Desktop só: no celular a tabbar já
  // tem Jogos e o cabeçalho segue com o "← Voltar" de antes (ver .crumbs).
  // `vintage` (2026-12-09, pedido do Fernando): num jogo que saiu de linha o
  // 1º nível é "Vintage" → /vintage, a lista de onde a pessoa veio; "Jogos"
  // levava pro hub, que não lista esses jogos. A borda já entrega a tela do
  // jogo vintage com ele trocado (functions/games/[[path]].js); aqui ele é
  // montado de novo nos dois casos, pra uma 2ª chamada não herdar o da 1ª.
  function setCrumbs(itens, vintage) {
    const nav = document.querySelector(".crumbs");
    if (!nav) return;
    const ultimo = itens.length - 1;
    const [href, chave] = vintage ? ["vintage", "hub.vintage"] : ["hub", "nav.games"];
    nav.innerHTML = `<a href="${href}" data-i18n="${chave}">${escapeHtml(t(chave))}</a>` + itens.map((it, i) => i < ultimo
      ? `<a href="${escapeHtml(it.href)}">${escapeHtml(it.label)}</a>`
      : `<span aria-current="page">${escapeHtml(it.label)}</span>`).join("");
    nav.hidden = false;
  }

  // Accent por contexto de jogo: vermelho (Pokémon), roxo (Lorcana), neutro (all).
  // Marca data-game-accent no <html>; o CSS troca --accent + tints. As páginas
  // unificadas (Coleção/Vendas) chamam applyGameAccent(filtro) ao trocar o jogo.
  // Pode ser DESLIGADO nas Configurações (pref local) — aí fica sempre neutro.
  // UI Editor (experimental, modo de teste): flag local; com ela ligada o
  // script do editor é injetado (custo zero pros demais usuários). ?uieditor=1
  // liga a flag por deep-link (útil pra abrir direto numa versão de testes).
  const UI_EDITOR_PREF = "tcg-collector-pref-ui-editor";
  function uiEditorEnabled() {
    try { return localStorage.getItem(UI_EDITOR_PREF) === "on"; } catch (e) { return false; }
  }
  function setUiEditor(on) {
    try { localStorage.setItem(UI_EDITOR_PREF, on ? "on" : "off"); } catch (e) { /* ignora */ }
  }
  function initUiEditor() {
    let urlOn = false;
    try { urlOn = new URLSearchParams(location.search).get("uieditor") === "1"; } catch (e) { /* ignora */ }
    // ?uieditor=1 liga o editor só NESTA carga — não grava mais a pref. Antes
    // persistia, e um link ?uieditor=1 deixava o painel de dev flutuando na tela
    // da vítima pra sempre. A pref durável só vem do toggle das Configurações.
    if (!urlOn && !uiEditorEnabled()) return;
    const sc = document.createElement("script");
    sc.src = "src/ui-editor.js";
    sc.defer = true;
    document.head.appendChild(sc);
  }

  const GAME_COLORS_PREF = "tcg-collector-pref-game-colors";
  function gameColorsEnabled() {
    try { return localStorage.getItem(GAME_COLORS_PREF) !== "off"; } catch (e) { return true; }
  }
  function applyGameAccent(value) {
    const v = gameColorsEnabled() && GAME_SLUGS.includes(value) ? value : "all";
    document.documentElement.dataset.gameAccent = v;
  }
  function setGameColors(on) {
    try { localStorage.setItem(GAME_COLORS_PREF, on ? "on" : "off"); } catch (e) { /* ignora */ }
    initGameAccent(); // re-aplica o accent da página atual respeitando a pref
  }
  function initGameAccent() {
    const nav = document.querySelector(".page-nav[data-active-page]");
    const active = nav ? nav.dataset.activePage : "";
    // Páginas de um jogo só (explorar + detalhe da carta): seguem o jogo da sessão.
    const GAME_PAGES = ["pokedex", "lore", "sets", "artists", "trainers", "cards", "detail"];
    const g = (window.SLEEVU && window.SLEEVU.game) || "";
    applyGameAccent(GAME_PAGES.includes(active) ? g : "all");
  }

  // Login OBRIGATÓRIO nas páginas pessoais (Toda Coleção + Portfólio + Badges):
  // sem sessão, guarda a página pra voltar e manda pro login. As views PÚBLICAS
  // servidas pelas mesmas páginas ficam de fora: ?s= (links compartilhados de
  // coleção/pasta/tag/binder/vendas/graded) e /users/<handle> (perfil público).
  function enforceLoginGate() {
    // "pastas" (na época "listas") e "mydecks" entraram em 2026-08-30: as duas são páginas pessoais
    // (estão no grupo pessoal do nav e os Termos dizem que listas exigem conta),
    // mas ficaram de fora daqui. Deslogado, a pessoa usava as duas gravando no
    // localStorage o que NUNCA sobe pra nuvem — e descobria isso ao abrir em
    // outro aparelho. A galeria pública e o viewer ?s= vivem em decks.html, que
    // segue aberta; my-decks é só o editor de quem tem conta.
    // "troca" saiu em 2026-10-27: o Analisador não lê nada da conta (busca da
    // borda, cotação do catálogo, histórico local) e virou página pública.
    const AUTH_PAGES = ["dashboard", "collection", "wishlist", "binders", "sales", "portfolio", "badges", "backup", "sleeves", "pastas", "mydecks"];
    const nav = document.querySelector(".page-nav[data-active-page]");
    const page = nav ? nav.dataset.activePage : "";
    if (!AUTH_PAGES.includes(page) || getSession()) return false;
    if (new URLSearchParams(window.location.search).get("s")) return false;
    if (/^\/users\//.test(window.location.pathname)) return false;
    try { localStorage.setItem("tcg-login-return", window.location.pathname + window.location.search); } catch (e) { /* ignora */ }
    // Funil: quanta gente bate no portão. Com tráfego de UA isto vira o maior
    // ralo do produto — a pessoa clica no anúncio, cai na Coleção e leva um
    // login na cara — e hoje ele é invisível. O keepalive do mandaEvento
    // entrega o beacon apesar do replace() logo abaixo.
    logEvento("login_gate", document.documentElement.hasAttribute("data-iab") ? { p: page, iab: 1 } : { p: page });
    window.location.replace("login");
    return true;
  }
  // ── Resgate do ?card=<id> órfão ────────────────────────────────────────────
  // Toda página com popup estampa ?card=<id> na URL (stampCardUrl), mas nas
  // páginas PESSOAIS o catálogo é só o SEU — loadOwnedAcrossGames pede
  // exatamente os ids que você marcou — ou desce sob demanda (Binders,
  // Explorar). Então o link que sai delas chegava MORTO pra quem recebe: sem
  // sessão o portão de login o intercepta e o param se perde; com sessão,
  // getCard(id) devolve null porque a carta não está na coleção de quem clicou.
  //
  // Aqui o link é resolvido e mandado pro destino canônico (cardShareUrl), que
  // abre pra qualquer um. RODA ANTES do enforceLoginGate de propósito: o
  // visitante anônimo é o caso principal, e o login o expulsaria antes.
  //
  // A decisão é SÍNCRONA (só localStorage): carta que é SUA fica onde está e a
  // própria página a abre (openFromUrl), pra quem é dono não perder a tela por
  // dar F5. Só sai daqui o que a página não tem como abrir.
  const RESCUE_PAGES = ["collection", "wishlist", "sales", "binders", "explore"];
  function rescueSharedCard() {
    const nav = document.querySelector(".page-nav[data-active-page]");
    const page = nav ? nav.dataset.activePage : "";
    if (!RESCUE_PAGES.includes(page)) return false;
    let params;
    try { params = new URLSearchParams(window.location.search); } catch (e) { return false; }
    const cardId = params.get("card");
    // Regex: nenhum id de carta foge disso (mep-070-pt, op-12345, base1-4, 1-1)
    // e lixo da barra de endereço não vira corpo de POST.
    if (!cardId || !/^[a-zA-Z0-9_.-]{1,64}$/.test(cardId)) return false;
    // Views PÚBLICAS trazem o catálogo desnormalizado junto e abrem a carta
    // sozinhas — mesma exceção do portão de login logo abaixo.
    if (params.get("s") || /^\/users\//.test(window.location.pathname)) return false;
    // Explorar COM busca na URL: o catálogo vai descer de qualquer jeito e o
    // openFromUrl reabre no lugar. Redirecionar aqui jogaria a busca fora.
    if (page === "explore" && params.get("q")) return false;
    // Páginas que já pedem AS SUAS cartas no load: se a carta é sua, elas a
    // abrem no lugar e tirar a pessoa da tela seria pior. Binders e Explorar
    // ficam de fora — o catálogo delas é sob demanda, e baixar o catálogo
    // INTEIRO dos 15 jogos só pra reabrir um popup custa mais que mandar a
    // carta pra página canônica dela.
    if (["collection", "wishlist", "sales"].includes(page)) {
      const gradadas = new Set(gradedCardIds());
      const minha = gradadas.has(cardId) || GAME_SLUGS.some((g) =>
        createCollectionStore(g).has(cardId) || createWishlistStore(g).hasCard(cardId));
      if (minha) return false;
    }
    // O resolvedor (sondas na borda em duas ondas) vive em src/card-rescue.js:
    // só desce quando um link com ?card= chega numa página pessoal, que é
    // raro — antes eram ~150 linhas em TODA página.
    injectScript("src/card-rescue.js").then((ok) => {
      if (ok && typeof window.TCGCardRescue === "function") window.TCGCardRescue(cardId);
      else desisteDoResgate();
    });
    return true;
  }
  // Não deu: segue pra própria página SEM o ?card=. Não vira laço (o param
  // que dispara o resgate deixou de existir) e a pessoa cai onde cairia antes.
  function desisteDoResgate() {
    try {
      const u = new URL(location.href);
      u.searchParams.delete("card");
      window.location.replace(u.href);
    } catch (e) { window.location.reload(); }
  }

  // Internos que os módulos sob demanda precisam (src/backup-import.js,
  // src/card-rescue.js, src/grafico-preco.js). NÃO é API pública: é o que
  // aqueles arquivos usavam quando ainda viviam neste closure. Montado aqui,
  // antes do boot, porque SYNC_KEYS e afins são `const` declaradas acima (TDZ
  // se fosse no export).
  window.TCGShared._nucleo = { SYNC_KEYS, currentGame, currentGameSlug, eixoTemporal, fetchCollectionApi, flushWrites, freezeWritesUntilReload, isUnsafeKey, mergeBinders, mergeCollection, mergeCosts, mergeDecks, mergeFolders, mergeGraded, mergeLists, mergeManual, mergePrices, mergeSales, mergeSold, mergeTags, mergeWishTargets, mergeWishlist, normalizeMeta, readObject };

  // Link de carta com id APOSENTADO (?card=cel30-001, compartilhado ou salvo
  // nos dias em que o set tinha o id velho): reescreve pro id novo ANTES de
  // qualquer página olhar a URL — o resgate abaixo e o openFromUrl do popup
  // leem location.search de novo. É a mesma cortesia que o link de set já
  // tinha (mergedSetId no detail.js); sem isto o ?card= velho caía no verso
  // cinza ou no "carta não encontrada" mesmo com a carta migrada na conta.
  (function resgataCardIdAposentadoNaUrl() {
    if (!TEM_ID_MERGES) return;
    try {
      const u = new URL(window.location.href);
      const atual = u.searchParams.get("card");
      const novo = atual && mergedCardId(atual);
      if (!novo) return;
      u.searchParams.set("card", novo);
      history.replaceState(history.state, "", u.href);
    } catch (e) { /* URL/history bloqueados: segue com o id velho */ }
  })();

  // Saída de emergência (.falha-boot no HTML e no styles.css): o aviso "esta
  // tela não terminou de carregar" aparece sozinho se o <html> não ganhar o
  // data-app em 15 s. Marca logo depois de montar a navegação — dali em diante
  // a pessoa sempre tem pra onde ir, mesmo que o script da própria página
  // quebre — e nas duas saídas abaixo, que já estão levando pra outra tela.
  const appNoAr = () => document.documentElement.setAttribute("data-app", "");
  if (rescueSharedCard()) { appNoAr(); return; } // resolvendo a carta compartilhada; não monta a página
  if (enforceLoginGate()) { appNoAr(); return; } // já está indo pro login; não monta a página

  applyTranslations();
  initLanguageSwitcher();
  initCurrencySwitcher();
  initSearchLabel();
  initPageNav();
  appNoAr();
  initPageGameTitle();
  initGameAccent();
  applySensitive();
  logPageview(); // analytics anônimo first-party (1 pageview por carregamento)
  initStoreClicks();
  initPageTime();
  injectCfBeacon(); // Cloudflare Web Analytics (só em produção)
  initMobileMenu();
  initSiteFooter();
  initUiEditor();
  // O localStorage é a FONTE DA VERDADE deste site (decisão travada), e sob
  // pressão de disco o navegador pode descartar a origem inteira sem avisar —
  // levando junto a coleção de quem nunca logou. Pedir persistência é a única
  // defesa que existe, e no Chrome ela é concedida em silêncio pra origem
  // engajada ou PWA instalado. Só pede quando há o que proteger: numa primeira
  // visita sem coleção, o pedido não teria sentido (e no Firefox abriria um
  // aviso do nada).
  try {
    if (navigator.storage && navigator.storage.persist && navigator.storage.persisted) {
      navigator.storage.persisted().then((jaTem) => {
        if (jaTem) return;
        const temColecao = GAME_SLUGS.some((g) => createCollectionStore(g).totalQuantity() > 0);
        if (temColecao) navigator.storage.persist().catch(() => { /* negado: segue igual a hoje */ });
      }).catch(() => { /* sem suporte */ });
    }
  } catch (e) { /* API ausente: nada muda */ }

  // Abriu o app = viu o aviso: a bolinha do ícone sai (o par do setAppBadge
  // que o sw.js põe ao receber o push).
  try { if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {}); } catch (e) { /* sem suporte */ }
  initNewsBadge();
  initInstallInvite();
  // Backup restaurado: o aviso vive do outro lado do reload (ver importJson).
  try {
    if (sessionStorage.getItem("tcg-import-ok")) {
      sessionStorage.removeItem("tcg-import-ok");
      toastSimples(t("backup.restored"));
    }
  } catch (e) { /* sem sessionStorage: sem toast */ } // bolinha "novo" nos links de Novidades (footer + menu)
  initThemeToggle();
  initCollectorToggle(); // depois do tema: insere o olhinho ANTES do botão de tema
  initTroubleshootTriggers();
  // A11y: spans/divs com role="button" (chips de tag, slots, etc.) ativam com
  // Enter/Espaço como um <button> real — um listener global cobre o site todo.
  // Também os itens <li> dos menus do cabeçalho (idioma, moeda, conta): sem
  // isso o teclado abria o menu e não escolhia nada (2026-10-13).
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const el = event.target;
    const papel = el && el.getAttribute && el.getAttribute("role");
    if ((papel === "button" || papel === "option" || papel === "menuitem")
      && el.tagName !== "BUTTON" && el.tagName !== "A" && el.tagName !== "INPUT") {
      event.preventDefault();
      el.click();
    }
  });
  // "Buscar" no teclado do celular fecha o teclado (2026-10-10, teste do
  // Fernando no Galaxy S10). As buscas do site filtram enquanto a pessoa
  // digita, então o Enter não fazia nada e o teclado seguia cobrindo metade
  // dos resultados. Em tela de toque, Enter num campo de busca tira o foco,
  // que é o que fecha o teclado no Android e no iPhone. É no keyup, e não no
  // keydown: até lá o ouvinte da própria página já rodou (a paleta navega) e
  // o envio do formulário da busca do topo também — ele nasce do keypress no
  // campo focado, e um blur antes disso cancelava a busca em silêncio.
  if (window.matchMedia("(pointer: coarse)").matches) {
    document.addEventListener("keyup", (event) => {
      const el = event.target;
      if (event.key !== "Enter" || !el || el.tagName !== "INPUT") return;
      if (el.type === "search" || el.getAttribute("enterkeyhint") === "search") el.blur();
    });
  }
  initCommandPalette();
  initPageSearchScan();
  initGameFilterChips();   // ANTES do applyTranslations não: os rótulos usam t()
  initGameFilterSelects(); // depois dos chips: o select é espelho deles
  initSearchShortcutHint(); // depois do applyTranslations (placeholders já traduzidos)
  initHeaderSearch();
  initFilterToggle();
  initListTileMenu();      // botão "+ Lista" dos tiles (delegação global)
  initCompactHoverThumb(); // miniatura no hover do modo compacto
  initAuth();

  // Service worker: cacheia as imagens já vistas para sobreviverem a um outage
  // do CDN. Caminho relativo funciona tanto na raiz local quanto sob /tcg-collector/.
  // No `load` o navegador ainda está baixando as imagens da primeira tela, e a
  // instalação do SW dispara de uma vez as ~70 requisições do shell (~380 KB
  // comprimidos, os 3 idiomas inclusos — os três precisam estar lá pra trocar de
  // idioma offline não virar tela de chaves cruas). Essa rajada disputa banda e
  // conexões justamente com as cartas que a pessoa está esperando ver.
  // O idle adia a rajada pro primeiro respiro do aparelho; o timeout de 3 s é a
  // garantia de que ela acontece mesmo numa página que nunca fica ociosa
  // (requestIdleCallback não existe no Safari — lá cai direto no setTimeout).
  // Guarda pelo OBJETO, não por `"serviceWorker" in navigator`: a chave pode
  // existir valendo undefined (é o caso do sandbox dos testes), e aí o `in`
  // passa e a leitura logo abaixo explode. O registro em si só acontece no
  // load, mas o estado do controlador é lido agora — antes de o SW novo assumir.
  if (navigator.serviceWorker) {
    // Havia service worker no comando quando esta página carregou? Se NÃO, o
    // controllerchange que vier é a primeira instalação — não é "versão nova",
    // e avisar ali seria mentira na primeira visita de todo mundo.
    const jaTinhaControle = !!navigator.serviceWorker.controller;
    window.addEventListener("load", () => {
      const instala = () => navigator.serviceWorker.register("sw.js").then((reg) => {
        if (!reg) return;
        // Página de uma leva MAIS NOVA que o SW no comando (saiu deploy): pede a
        // atualização agora, com a página carregada. Era o SW que pedia, no meio
        // da navegação, e o install do novo disputava banda com esta página.
        buildDoServiceWorker().then((dele) => { if (dele !== null && dele !== buildDaPagina()) reg.update().catch(() => {}); });
        // App voltando do segundo plano é o momento natural de conferir se saiu
        // versão nova: sem isto, uma sessão parada numa tela (o Portfólio
        // aberto o dia todo) nunca pede atualização nenhuma. No máximo a cada
        // 30 min: trocar de app toda hora não precisa de uma conferência por vez.
        let conferiu = Date.now();
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState !== "visible" || Date.now() - conferiu < 18e5) return;
          conferiu = Date.now();
          reg.update().catch(() => { /* offline: tenta na próxima */ });
        });
      }).catch(() => { /* SW é só otimização: ignora falha */ });
      if (typeof requestIdleCallback === "function") requestIdleCallback(instala, { timeout: 3000 });
      else setTimeout(instala, 1200);
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (jaTinhaControle) versaoNovaAssumiu();
    });
  }
})();
