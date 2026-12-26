// Construtor de decks (my-decks.html). Uma página, duas vistas:
//   sem ?id=  -> galeria dos meus decks
//   com ?id=  -> editor daquele deck
// (mesmo padrão do binders.html). As REGRAS de cada jogo vivem em deck-rules.js;
// aqui fica o store, a UI e o cálculo de valor. Ver docs/DECKS.md.
(function () {
  "use strict";
  const shared = window.TCGShared;
  const rules = window.TCGDeckRules;
  if (!shared || !rules) return;
  const t = shared.t;
  const esc = shared.escapeHtml;
  const escA = shared.escapeAttribute;

  // ---------------------------------------------------------------------------
  // Imagens de carta pelo ESPELHO (img.sleevu.app), 2026-11-22.
  // Até aqui a galeria e o visualizador pediam a URL crua da origem
  // (cards.scryfall.io, cards.lorcast.io...) em JPG de tamanho único: medido em
  // produção, 6 pedidos ao Scryfall e 7 ao Lorcast só pra abrir a galeria, e a
  // capa principal chegava aos 2,6 s. O resto do site usa shared.localizedImg:
  // WebP na largura da tela vindo do espelho, com a origem logo atrás na cadeia
  // de reserva (data-img-fallbacks) — espelho fora do ar cai no que já aparecia.
  //
  // REGRA DE NITIDEZ (a exigência do Fernando: foto não pode piorar), em duas
  // partes: (1) a imagem que o navegador escolhe cobre a largura DESENHADA × a
  // densidade da tela (3x no celular) sempre que a fonte tem esses pixels; e
  // (2) onde a tela pede mais do que a imagem tem, nunca chega menos pixel do
  // que a URL de origem entregava antes — nem com o espelho falhando. O
  // espelho oferece 300/(450)/600 com
  // `thumb`+`sizes` e, sem `thumb`, a de 1000 (a melhor imagem da fonte, que
  // ele nunca amplia). Medido em 390 e 1280 px de viewport:
  //   destaque da galeria (capa)        92 / 172 px   -> miniatura grande
  //   banner do deck (carta da capa)    92 / 164-184  -> miniatura grande
  //   pilha publicada / tile / pilha    170 / 117-170 -> miniatura grande
  //                                     (entre 460 e 700 px de tela chega a 325)
  //   miniatura da lista / da busca     26 / 34       -> thumb, a de 300 sobra
  //   card da galeria (arte recortada)  169-231 x1,35-1,42 de zoom (CSS scale)
  //                                     até 328 px -> 3x pede 984: SEM thumb (1000)
  //   fundo borrado do banner/destaque  409 / 1286    -> nenhuma cobre; SEM thumb
  //                                     (1000, a maior), nunca abaixo da origem
  //   preview de hover                  240 / 244     -> 3x pede 732: SEM thumb (1000)
  // "Miniatura grande" = ver usaThumb, logo abaixo. Os `sizes` repetem a largura
  // medida (com folga pra cima, nunca pra baixo): quem escolhe a candidata é o
  // navegador, pela densidade real.
  const SZ_CAPA_DESTAQUE = "(max-width: 700px) 92px, 172px";
  const SZ_CAPA_BANNER = "(max-width: 700px) 92px, 184px";
  const SZ_CARTA_PILHA = "(max-width: 700px) 50vw, 200px";
  // <img> de carta com o espelho na frente. A cobertura decorativa (aria-hidden)
  // o localizedImg nao emite, entao entra por aqui.
  const imgCarta = (url, opts) => shared.localizedImg(url, opts);
  const imgDecor = (url, opts) => imgCarta(url, opts).replace("<img", '<img aria-hidden="true"');
  // Quando a miniatura pode usar `thumb` (srcset 300/600) sem ferir a parte (2)
  // da regra. O `thumb` tem dois custos que a URL crua de antes não tinha:
  //  - a maior candidata é a de 600, e a origem de vários hosts é maior
  //    (Lorcast 674, pokemontcg.io 734, TCGplayer 1000);
  //  - a cadeia de reserva passa ANTES pela variante reduzida do host
  //    (shared.cardImgChain: TCGdex low 245 px, Lorcast normal 488, TCGplayer
  //    400x400) — carta ainda não espelhada, ou espelho fora do ar, cairia
  //    nela em vez da origem inteira (medido: tile de 170 px em tela 3x pede
  //    510 e receberia 488 no Lorcast, contra os 674 de antes).
  // Então: miniatura PEQUENA (a menor reserva, 245 px, cobre a largura × 3)
  // usa thumb em todo host; miniatura GRANDE só usa thumb no Scryfall, em que
  // o catálogo guarda a `normal` (488 px), a 600 do espelho sai da `large` e
  // não há variante reduzida na reserva. Nos outros hosts a miniatura grande
  // vai sem thumb: a de 1000 do espelho em WebP, origem inteira na reserva.
  const MENOR_RESERVA = 245;
  const ORIGEM_ABAIXO_DE_600 = /^https:\/\/cards\.scryfall\.io\/normal\//;
  // maxCss = a MAIOR largura desenhada do ponto (px de CSS).
  const usaThumb = (url, maxCss) => maxCss * 3 <= MENOR_RESERVA || ORIGEM_ABAIXO_DE_600.test(String(url));
  const imgMini = (url, opts, sizes, maxCss) => imgCarta(url,
    usaThumb(url, maxCss) ? Object.assign({ thumb: true, sizes: sizes }, opts) : opts);

  // ---------------------------------------------------------------------------
  // Store — GLOBAL (cross-game), igual aos binders: uma lista só, cada deck
  // carrega o próprio `game`. Entra de graça no sync da nuvem depois.
  // ---------------------------------------------------------------------------
  const STORAGE_KEY = "tcg-collector-decks-all-v1";

  function readData() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.decks)) {
        if (!parsed.deleted || typeof parsed.deleted !== "object") parsed.deleted = {};
        return parsed;
      }
    } catch (e) { /* corrompido: começa limpo */ }
    return { decks: [], deleted: {} };
  }
  // `deleted` = tombstones (id -> quando foi apagado). O sync na nuvem precisa
  // deles: sem tombstone, um deck apagado no celular volta do PC no próximo
  // merge (a união por id não sabe distinguir "não existe" de "foi apagado").
  const data = readData();
  shared.acompanhaDisco(STORAGE_KEY, data);

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      shared.marcaSuja(STORAGE_KEY); // escrita direta: acorda o laço de sync
      return true;
    } catch (e) {
      // Cota estourada: avisa em vez de perder o deck em silêncio.
      if (shared.notifyStorageFull) shared.notifyStorageFull();
      else alert(t("decks.storageFull"));
      return false;
    }
  }

  function newId() {
    return "dk_" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  }
  function list() { return data.decks; }
  function getDeck(id) { return data.decks.find((d) => d.id === id); }

  function createDeck(game, format, name) {
    const pack = rules.packFor(game, format);
    const zones = {};
    (pack.zones || []).forEach((z) => { zones[z.key] = []; });
    const deck = {
      id: newId(), game: game, format: format || null, name: name || t("decks.untitled"),
      zones: zones, createdAt: Date.now(), updatedAt: Date.now()
    };
    data.decks.unshift(deck);
    save();
    // E6: deck criado. Aqui e no fork abaixo são os DOIS únicos lugares onde um
    // deck nasce; o `f` separa os dois, porque copiar o deck de outra pessoa e
    // montar um do zero não são a mesma intenção.
    if (shared.logEvento) shared.logEvento("deck_created", { g: game });
    return deck;
  }
  // Pacote do deck (jogo + formato) — um lugar só, pra não esquecer o formato.
  function packOf(deck) { return rules.packFor(deck.game, deck.format); }

  function touch(deck) {
    // Apagado em outra aba ou aparelho com ele aberto aqui: continuar editando
    // é querer o deck (a mesma regra do merge), então ele volta pra lista.
    if (!data.decks.includes(deck)) data.decks.unshift(deck);
    deck.updatedAt = Date.now();
    save();
  }

  // ---------------------------------------------------------------------------
  // Helpers de deck
  // ---------------------------------------------------------------------------
  function allEntries(deck) {
    return Object.keys(deck.zones || {}).flatMap((k) => (deck.zones[k] || []).map((e) => ({ zone: k, entry: e })));
  }
  function totalCards(deck) {
    return allEntries(deck).reduce((s, x) => s + (x.entry.qty || 0), 0);
  }
  function deckCardIds(deck) {
    return [...new Set(allEntries(deck).map((x) => x.entry.id))];
  }

  // Soma/subtrai cópias de uma carta numa zona. qty<=0 remove a entrada.
  function addCard(deck, zoneKey, card, delta) {
    deck.zones[zoneKey] = deck.zones[zoneKey] || [];
    const arr = deck.zones[zoneKey];
    const found = arr.find((e) => e.id === card.id);
    if (found) {
      found.qty = (found.qty || 0) + delta;
      if (found.qty <= 0) arr.splice(arr.indexOf(found), 1);
    } else if (delta > 0) {
      arr.push({ id: card.id, qty: delta, variant: shared.defaultVariant(card) });
    }
    if (!deck.coverCardId && delta > 0) deck.coverCardId = card.id;
    touch(deck);
  }

  // Adiciona 1 cópia — SEMPRE. Quando a jogada sai do comum (2º comandante,
  // cópia além do limite, zona cheia) a carta é adicionada e o aviso aparece:
  // barrar era pior, porque o Magic tem carta que autoriza justamente isso
  // (Partner, Relentless Rats) e o site brigava com quem estava certo. O painel
  // de validação continua descrevendo o deck pronto.
  // `alvo` é o elemento que recebe o destaque (o resultado da busca ou a carta
  // já no deck); o motivo vai no title, então quem parar o mouse lê o porquê.
  function tryAdd(deck, zoneKey, card, alvo) {
    const r = rules.canAdd(deck, zoneKey, card, cat.byId);
    addCard(deck, zoneKey, card, 1);
    if (!r.warn) return true;
    // A zona vai traduzida ("Principal"), não com a chave crua ("main").
    const vals = Object.assign({}, r.warn.vals || {});
    if (vals.zone) vals.zone = t("decks.zone." + vals.zone);
    if (vals.what) vals.what = t("decks.limit." + vals.what);   // grupo (gatilhos, Signature…)
    const motivo = t("decks.blocked." + r.warn.code, vals);
    if (alvo) {
      alvo.classList.remove("deck-warned");
      void alvo.offsetWidth;              // reinicia a animação em cliques seguidos
      alvo.classList.add("deck-warned");
      alvo.setAttribute("title", motivo);
      setTimeout(() => alvo.classList.remove("deck-warned"), 1400);
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // Catálogo do jogo do deck (pode ser != do jogo da sessão). Cache em memória
  // por jogo: reabrir o editor no mesmo jogo não baixa de novo.
  // ---------------------------------------------------------------------------
  // Cartas COMPLETAS já carregadas, por jogo. Nunca baixa o catálogo inteiro: só
  // os chunks dos sets das cartas pedidas (loadGameCatalog com ids). Yu-Gi-Oh!
  // tem 46k cartas e Magic 97k — baixar tudo pra abrir um deck de 60 era inviável.
  const catalogCache = {};
  async function ensureCards(game, ids) {
    const entry = catalogCache[game] || (catalogCache[game] = { byId: {}, all: false });
    if (entry.all) return entry;
    const need = ids ? ids.filter((id) => !entry.byId[id]) : null;
    if (ids && !need.length) return entry;                    // tudo em cache
    const r = await shared.loadGameCatalog(game, shared.gameDataDir(game), need);
    (r.cards || []).forEach((c) => { c.game = game; entry.byId[c.id] = c; });
    if (!ids) entry.all = true;
    // cardValue lê window.TCG_PRICING; loadGameCatalog restaura o da sessão, então
    // mescla o do jogo do deck pra o preço não sair zerado.
    if (r.pricing) window.TCG_PRICING = Object.assign({}, window.TCG_PRICING || {}, r.pricing);
    return entry;
  }

  // Índice de busca (só id/nome/set/número + facetas, gerado no build): é o que
  // permite buscar no jogo inteiro sem baixá-lo. O carregador vive no shared.js
  // — a página de listas usa o mesmo, e duas cópias divergiriam na 1ª correção.
  const searchIndexFor = shared.loadSearchIndex;

  // A busca na borda em si (shared.searchApi) é compartilhada com o Explorar:
  // mesmos campos do índice, mesma regra de desligar no primeiro não-ok.

  // Dispara o download do índice SEM esperar por ele; quando chegar, liga a UI
  // de facetas (as opções saem do índice inteiro — a API não as fornece).
  function preloadIndexFor(game) {
    searchIndexFor(game).then((idx) => {
      if (!current || current.game !== game) return;
      const had = !!facetOptsCache[game];
      facetOptions(game, idx);
      const fbox = document.getElementById("deckFacets");
      if (fbox && !had) fbox.innerHTML = facetsHtml(game);
    }).catch(() => { /* o próximo renderResults reporta o erro se precisar */ });
  }

  // ---------------------------------------------------------------------------
  // Valor: total, o que já tenho e o que falta comprar (o número que importa).
  // ---------------------------------------------------------------------------
  // Stores por jogo, criados UMA vez cada: createCollectionStore/PriceStore leem
  // e parseiam o localStorage inteiro, e isto é chamado por carta a cada render.
  const ownedCache = {}, priceCache = {};
  const ownedFor = (g) => ownedCache[g] || (ownedCache[g] = shared.createCollectionStore(g));
  const pricesFor = (g) => priceCache[g] || (priceCache[g] = shared.createPriceStore(g));

  function computeValue(deck, byId) {
    const owned = ownedFor(deck.game);
    const prices = pricesFor(deck.game);
    let total = 0, have = 0, missing = 0, missingCards = 0, proxyCards = 0;
    allEntries(deck).forEach(({ entry }) => {
      const card = byId[entry.id];
      if (!card) return;
      const variant = entry.variant || shared.defaultVariant(card);
      const unit = (shared.cardValue(card, variant, prices) || {}).value || 0;
      const qty = entry.qty || 0;
      total += qty * unit;
      // Marcada como PROXY: sai da conta de "falta comprar" — é justamente o
      // que a pessoa decidiu NÃO comprar. Continua no total (o deck vale
      // aquilo) e vira uma linha própria no painel.
      if (entry.px) { proxyCards += qty; return; }
      // Posse conta QUALQUER variante: uma Charizard foil joga como Charizard.
      const inColl = owned.totalForCard ? owned.totalForCard(entry.id) : 0;
      const hv = Math.min(qty, inColl);
      have += hv * unit;
      missing += (qty - hv) * unit;
      missingCards += (qty - hv);
    });
    return { total, have, missing, missingCards, proxyCards };
  }
  function ownedCountOf(deck, cardId) {
    const owned = ownedFor(deck.game);
    return owned.totalForCard ? owned.totalForCard(cardId) : 0;
  }

  const money = (v) => shared.formatMoney(shared.getCurrency(), v);

  // ---------------------------------------------------------------------------
  // Vistas
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // Página PÚBLICA (decks.html): galeria da comunidade + viewer (?s=<id>).
  // Vive na tabela `shares` que JÁ existe (kind="deck") — sem mudança de banco.
  // Leitura é anônima (RLS de SELECT já era público, o fetchShare dependia
  // disso); publicar/copiar é que exigem conta.
  // ATENÇÃO: título/autor/nomes vêm de USUÁRIO — escapar TUDO ao renderizar.
  // ---------------------------------------------------------------------------
  // Estes helpers de GRÁFICO (cores, curva, barras) precisam viver ANTES do
  // early-return da página pública logo abaixo: o viewer público também os
  // usa, e como o módulo RETORNA cedo em decks.html, qualquer const declarada
  // depois fica em TDZ pra sempre — foi exatamente o crash 'Cannot access
  // inkColor before initialization' que pendurava o deck publicado no
  // "Carregando…".
  // Cor de cada tinta/cor pra pintar a curva e a distribuição. Chave em minúscula
  // porque os catálogos variam ("Amber", "W", "Red"). Fora da tabela cai no
  // accent do tema — jogo novo nunca fica sem cor.
  const INK_HEX = {
    // Lorcana
    amber: "#f0b84b", amethyst: "#a78bfa", emerald: "#34a06a", ruby: "#e05252", sapphire: "#60a5fa", steel: "#9ba4b3",
    // Magic (letras do color identity)
    w: "#efe3bd", u: "#4a9ff0", b: "#7d7f89", r: "#e05252", g: "#34a06a",
    c: "#c8ccd4",                                       // incolor (símbolo {C})
    // Bandai/Riot (Digimon, Gundam, DBFW, One Piece)
    red: "#e05252", blue: "#4a9ff0", green: "#34a06a", yellow: "#f0b84b", purple: "#a78bfa",
    black: "#6b7280", white: "#e3e7ee",
    // Pokémon (types)
    fire: "#f0803c", water: "#4a9ff0", grass: "#34a06a", lightning: "#f0c93c", psychic: "#c77dd6",
    fighting: "#c56a3a", darkness: "#5b6270", metal: "#9ba4b3", fairy: "#e77fb3", dragon: "#b8933c", colorless: "#c8ccd4",
    // Buckets sintéticos da curva
    multi: "#d4a017", none: "#4a5160"
  };
  const inkColor = (key) => INK_HEX[String(key || "").toLowerCase()] || "var(--accent)";
  // Texto POR CIMA da cor (a letra do símbolo de mana), sempre em par com o
  // inkColor. As cores da tabela são claras o bastante pro quase-preto (a mais
  // escura, o "b" do Magic, dá 4.70); fora da tabela a cor é o accent do jogo,
  // e aí o texto é o par dele (--on-accent) — o quase-preto dava 3.88 no
  // vermelho do Pokémon (lint do hallmark, 2026-12-07).
  const inkOnColor = (key) => (INK_HEX[String(key || "").toLowerCase()] ? "#101218" : "var(--on-accent)");
  // Rótulo legível: os catálogos trazem valores crus ("Super_rare" no Lorcana,
  // "double_faced" etc.) — underscore vira espaço e a 1ª letra sobe.
  function prettyLabel(key) {
    if (key === "multi") return t("decks.multicolor");
    if (key === "none") return t("decks.colorless");
    const s = String(key || "").replace(/[_-]+/g, " ").trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }
  const inkLabel = prettyLabel;

  // Curva de custo: COLUNAS verticais empilhadas por cor (padrão dos deck
  // builders). Sem lib — altura em % via flex.
  function curveHtml(rows) {
    if (!rows || !rows.length) return "";
    const max = Math.max(...rows.map((r) => r.n)) || 1;
    const cols = rows.map((r) => {
      const stack = (r.parts || []).map((p) =>
        `<span class="deck-cv-seg" style="height:${(p.n / r.n) * 100}%;background:${escA(inkColor(p.key))}" title="${escA(inkLabel(p.key) + ": " + p.n)}"></span>`).join("");
      return `<div class="deck-cv-col">
        <span class="deck-cv-n">${esc(String(r.n))}</span>
        <span class="deck-cv-bar" style="height:${(r.n / max) * 100}%">${stack}</span>
        <span class="deck-cv-x">${esc(r.label)}</span>
      </div>`;
    }).join("");
    return `<div class="deck-an-block"><h4>${esc(t("decks.curve"))}</h4><div class="deck-cv">${cols}</div></div>`;
  }

  // Barras simples (distribuição / raridade). Sem lib: largura em %.
  function barsHtml(title, rows, colored) {
    if (!rows || !rows.length) return "";
    const max = Math.max(...rows.map((r) => r.n)) || 1;
    return `<div class="deck-an-block"><h4>${esc(title)}</h4>` + rows.map((r) => {
      const bg = colored ? `;background:${escA(inkColor(r.label))}` : "";
      return `<div class="deck-bar"><span class="deck-bar-lbl">${esc(inkLabel(r.label))}</span>
        <span class="deck-bar-track"><span class="deck-bar-fill" style="width:${Math.round((r.n / max) * 100)}%${bg}"></span></span>
        <span class="deck-bar-n">${esc(String(r.n))}</span></div>`;
    }).join("") + `</div>`;
  }

  // SÍMBOLOS de mana — uma linha por cor, com as duas metades da pergunta que
  // toda base de mana responde: quanto o deck PEDE daquela cor (pips do custo)
  // e quanto ele TEM pra pagar (terrenos que produzem). Cores diferentes na
  // mesma linha porque, num painel de 320px, seis colunas viram seis colunas
  // ilegíveis — a informação é a mesma da referência, o arranjo é o que cabe.
  function pipsHtml(p) {
    if (!p || !p.rows || !p.rows.length) return "";
    const linha = (k, pct, txt) => `<span class="deck-pip-line">
      <span class="deck-pip-k">${esc(k)}</span>
      <span class="deck-pip-track"><span class="deck-pip-fill" style="width:${pct}%"></span></span>
      <span class="deck-pip-n">${esc(txt)}</span></span>`;
    return `<div class="deck-an-block"><h4>${esc(t("decks.pips"))}</h4>` + p.rows.map((r) => `
      <div class="deck-pip" style="--pip:${escA(inkColor(r.key))};--pip-ink:${escA(inkOnColor(r.key))}">
        <span class="deck-pip-sym">${esc(r.key)}</span>
        <span class="deck-pip-body">
          ${linha(t("decks.pipsNeed"), r.pct, `${r.n} · ${r.pct}%`)}
          ${p.lands ? linha(t("decks.pipsLands"), r.landPct, `${r.lands} · ${r.landPct}%`) : ""}
        </span>
      </div>`).join("") + `</div>`;
  }


  // Declarada ANTES da chamada: initPublicPage roda já na linha de baixo, e um
  // `let` depois dela ficaria em TDZ — a exceção travava o "Carregando…".
  let communityGame = "";                       // filtro ativo ("" = todos)
  // Ordenação da galeria (preferência do usuário, lembrada).
  let communitySort = (function () {
    try {
      const v = localStorage.getItem("tcg-deck-community-sort");
      return ["recent", "cards", "name"].includes(v) ? v : "recent";
    } catch (e) { return "recent"; }
  })();
  // ── Filtros da galeria ────────────────────────────────────────────────────
  // Só a ordenação é LEMBRADA. Os filtros abaixo nascem desligados de propósito:
  // voltar na página e não achar deck nenhum por causa de um teto de custo posto
  // semanas atrás não tem como ser entendido por quem chega.
  // Faixa de custo em BRL — a moeda-base do `cost` gravado no publicar (quem lê
  // converte pra moeda do header). O topo da régua é ABERTO: COM_COST_MAX quer
  // dizer "sem teto", senão deck caro nenhum apareceria.
  const COM_COST_MAX = 1000, COM_COST_STEP = 25;
  const COM_MISS_OPTS = [5, 10, 15, 20, 30, 50];
  let communityCostMin = 0, communityCostMax = COM_COST_MAX;
  let communityOnlyComplete = false;             // só decks que dá pra montar hoje
  let communityMaxMissing = null;                // teto de cartas faltando (null = off)
  // Cache da listagem. Filtros e ordenação rodam todos no CLIENTE, então trocar
  // qualquer um deles NÃO refaz a chamada — só o jogo, que filtra no servidor.
  let comCache = null;                           // { game, rows, views }
  // Jogos que TÊM deck publicado, com a contagem, tirados da listagem de
  // "todos os jogos" (a primeira que a página faz). Viram os chips do topo da
  // galeria: chip de jogo sem deck nenhum só levaria a uma tela vazia.
  let comGamesAll = null;                        // [[jogo, n], ...]
  // O painel "Filtros" é um <details>: a galeria se redesenha inteira a cada
  // mudança, e sem lembrar o estado ele fecharia no meio do ajuste.
  let comFiltersOpen = false;
  // Cartas faltando por deck, contra a coleção local do visitante.
  let comMissing = null;                         // { [shareId]: n }
  let comMissState = "idle";                     // idle | loading | ready | off
  let comFocus = null;                           // polegar da régua a refocar
  const pubBox = document.getElementById("deckCommunity");
  if (pubBox) { initPublicPage(pubBox); return; }

  function initPublicPage(box) {
    const logged = !!(shared.getSession && shared.getSession());
    const sharedId = new URLSearchParams(location.search).get("s");
    if (sharedId) {
      // No deck aberto, o "Decks da comunidade" do topo repetia o link de volta
      // logo abaixo e empurrava o banner. O nome do deck passa a ser o h1.
      const cab = document.querySelector("main > .page-head");
      if (cab) cab.hidden = true;
      renderPublicDeck(box, sharedId, logged);
      return;
    }
    renderCommunity(box, logged);
  }

  // "por @{author}" com o autor clicável -> perfil público. O marcador \u0001
  // preserva a posição do placeholder em qualquer idioma. Usado só no VIEWER:
  // o card da galeria é um <a> inteiro, e <a> dentro de <a> é HTML inválido.
  function authorHtml(author) {
    const raw = t("decks.byAuthor", { author: "\u0001" });
    const i = raw.indexOf("\u0001");
    const h = String(author).slice(0, 30);
    // Só vira link se for handle DE VERDADE (letras/dígitos/_, 3–24). No share
    // publicado o author já é o handle normalizado, mas um payload adulterado
    // podia trazer qualquer coisa e gerar um /users/<lixo> morto. Fora do padrão,
    // mostra só o texto (o escA já contém a aspa; isto tira o link quebrado).
    const isHandle = /^[a-z0-9_]{3,24}$/i.test(h);
    if (i < 0 || !isHandle) return esc(t("decks.byAuthor", { author: h }));
    return `${esc(raw.slice(0, i))}<a class="dkc-author-link" href="/users/${escA(h)}">${esc(h)}</a>${esc(raw.slice(i + 1))}`;
  }

  // Payload de share pode vir adulterado: só aceita o shape v1 e com limites.
  function sanitizeDeckPayload(raw) {
    if (!raw || typeof raw !== "object" || raw.v !== 1) return null;
    const game = shared.normalizeGame(String(raw.game || ""));
    if (!shared.GAME_SLUGS.includes(game)) return null;
    const zones = {};
    let total = 0;
    Object.keys(raw.zones && typeof raw.zones === "object" ? raw.zones : {}).slice(0, 6).forEach((k) => {
      if (!/^[a-z]{1,12}$/.test(k) || !Array.isArray(raw.zones[k])) return;
      zones[k] = raw.zones[k].slice(0, 300).map((e) => ({
        id: String(e && e.id || "").slice(0, 60),
        qty: Math.max(1, Math.min(99, Math.floor(Number(e && e.qty) || 1)))
      })).filter((e) => e.id);
      total += zones[k].reduce((s, e) => s + e.qty, 0);
    });
    if (!total) return null;
    return {
      game, zones, total,
      name: String(raw.name || "").slice(0, 60) || t("decks.untitled"),
      format: raw.format ? String(raw.format).slice(0, 20) : null,
      author: raw.author ? String(raw.author).slice(0, 30) : null
    };
  }

  // Esqueleto de carregamento da galeria e do viewer (2026-09-13). Antes era
  // um "Carregando…" de UMA linha: a página nascia mais curta que a tela do
  // celular (não rolava) e só crescia quando os decks chegavam. Página que não
  // rola muda o estado da barra do navegador (Safari/Chrome), e a tabbar —
  // que é fixa em relação a essa barra — subia e voltava a cada abertura.
  // Cinco blocos de skeleton passam da altura de qualquer celular, então a
  // página já nasce rolável e a barra fica quieta, como nas outras telas.
  // O texto continua lá pro leitor de tela.
  function skeletonHtml() {
    const bloco = `<div class="skel"><div class="skel-art"></div><div class="skel-body"><div class="skel-line"></div><div class="skel-line short"></div></div></div>`;
    return `<p class="deck-hint">${esc(t("decks.loading"))}</p><div class="dkc-list" aria-hidden="true">${bloco.repeat(5)}</div>`;
  }

  // ---------- Galeria da comunidade (filtros + ordenação) ----------
  async function renderCommunity(box, logged) {
    // Uma chamada por JOGO, não por interação: custo, cartas faltando e
    // ordenação rodam no cliente sobre estas mesmas 60 linhas. Antes, mudar a
    // ordenação refazia a listagem inteira no servidor.
    if (!comCache || comCache.game !== communityGame) {
      box.innerHTML = skeletonHtml();
      // O câmbio vai junto (localStorage na volta, fetch só na 1ª visita): a
      // galeria mostra custo em BRL convertido, e sem taxa o número saía em
      // real com o símbolo da moeda escolhida.
      const [lidas, , bloqueios] = await Promise.all([
        shared.listShares("deck", communityGame || null, 60),
        shared.loadFxRates(),
        window.TCGDenuncia ? window.TCGDenuncia.sincroniza() : []
      ]);
      // Deck de quem a pessoa bloqueou não entra na galeria (nem no destaque,
      // que sai destas mesmas linhas).
      const fora = new Set(bloqueios.flatMap((b) => b.s || []));
      const novas = lidas.filter((r) => !fora.has(r.id));
      // Visitas dos decks listados, numa chamada só (tabela deck_views). Sem a
      // migration aplicada volta {} — e aí a popularidade simplesmente não existe:
      // o destaque cai pro primeiro da ordem e a opção "mais vistos" não aparece.
      const views = await shared.fetchDeckViews(novas.map((r) => r.id));
      // Score de destaque publicado no build. Falta do arquivo é normal (build
      // sem rede pro Supabase, ou galeria recém-nascida) e não é erro: o hero
      // volta pra visita acumulada.
      const hot = await fetch("data/decks-hot.generated.json", { cache: "no-cache" })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null);
      comCache = { game: communityGame, rows: novas, views, hot };
      comMissing = null;
      comMissState = "idle";
      if (!communityGame) {
        const porJogo = new Map();
        novas.forEach((r) => { const g = shared.normalizeGame(r.game || "pokemon"); porJogo.set(g, (porJogo.get(g) || 0) + 1); });
        comGamesAll = [...porJogo.entries()].sort((a, b) => b[1] - a[1]);
      }
    }
    const views = comCache.views;
    const nViews = (r) => Number(views[r.id]) || 0;
    const temViews = Object.keys(views).length > 0;
    // Score de DESTAQUE com decaimento (scripts/build-decks-hot.mjs). A visita
    // acumulada só cresce, então o primeiro deck que viralizou ficava no topo
    // pra sempre e a galeria congelava. Aqui o arquivo do build já traz
    // views/(idade+2)^1.5. Sem ele (build que falhou, ou sem rede na hora do
    // deploy), `hot` fica vazio e o destaque volta a ser o mais visitado — o
    // comportamento de hoje, sem regressão.
    const hot = (comCache.hot && comCache.hot.hot) || {};
    const nHot = (r) => Number(hot[r.id]) || 0;
    const temHot = Object.keys(hot).length > 0;
    const nCards = (r) => Number(r.total) || 0;
    // Custo do publicar, em BRL. `null` = deck publicado antes do campo existir:
    // não é "de graça", é DESCONHECIDO — a diferença decide o filtro abaixo.
    const custoDe = (r) => (r.cost == null || r.cost === "" ? null : Number(r.cost) || 0);
    const faltamEm = (r) => (comMissing && comMissing[r.id] != null ? comMissing[r.id] : null);
    const costOn = communityCostMin > 0 || communityCostMax < COM_COST_MAX;
    const missOn = comMissState === "ready" && (communityOnlyComplete || communityMaxMissing != null);
    const filtrando = costOn || missOn;

    // Passo 1 — custo. Deck sem custo registrado sai da lista quando a régua
    // está mexida (não dá pra afirmar que ele cabe na faixa) e é CONTADO, pra
    // virar aviso embaixo do controle: sumiço silencioso parece bug.
    let semCusto = 0;
    const porCusto = comCache.rows.filter((r) => {
      if (!costOn) return true;
      const c = custoDe(r);
      if (c == null) { semCusto++; return false; }
      if (c < communityCostMin) return false;
      return communityCostMax >= COM_COST_MAX || c <= communityCostMax;
    });
    // Passo 2 — cartas faltando (contagem contra a coleção local do visitante).
    const completos = comMissState === "ready" ? porCusto.filter((r) => faltamEm(r) === 0).length : null;
    const rows = porCusto.filter((r) => {
      if (!missOn) return true;
      const f = faltamEm(r);
      if (f == null) return false;
      if (communityOnlyComplete) return f === 0;
      return communityMaxMissing == null || f <= communityMaxMissing;
    });
    // Ordenação no CLIENTE: a lista vem limitada a 60 do servidor (mais
    // recentes), então reordenar aqui é barato e não gasta round-trip.
    if (communitySort === "cards") rows.sort((a, b) => nCards(b) - nCards(a));
    else if (communitySort === "name") rows.sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")));
    else if (communitySort === "views") rows.sort((a, b) => nViews(b) - nViews(a));

    const topCta = logged
      ? `<a class="cta secondary-cta" href="my-decks">${esc(t("decks.goMine"))}</a>`
      : `<a class="cta" href="login">${esc(t("decks.publicCta"))}</a>`;
    // "Mais vistos" só entra quando HÁ contagem: sem a tabela de visitas a opção
    // ordenaria por nada e pareceria quebrada.
    const sortOpts = ["recent", "cards", "name"].concat(temViews ? ["views"] : []);
    const sortSel = `<label class="dkc-field"><span class="dkc-field-lbl">${esc(t("decks.sortBy"))}</span>
      <select class="deck-view-sel" data-dkc-sort>
        ${sortOpts.map((s) => `<option value="${escA(s)}"${communitySort === s ? " selected" : ""}>${esc(t("decks.sortCom." + s))}</option>`).join("")}
      </select></label>`;
    // Jogo: select em vez dos chips coloridos que ficavam no topo. Um controle
    // só, no mesmo lugar dos outros filtros — e no celular não empurra mais a
    // lista pra baixo com 13 botões.
    const gameSel = `<label class="dkc-field"><span class="dkc-field-lbl">${esc(t("decks.gameWord"))}</span>
      <select class="deck-view-sel" data-dkc-game>
        <option value=""${communityGame === "" ? " selected" : ""}>${esc(t("decks.allGames"))}</option>
        ${shared.GAME_SLUGS.map((g) => `<option value="${escA(g)}"${communityGame === g ? " selected" : ""}>${esc(shared.gameLabel(g))}</option>`).join("")}
      </select></label>`;
    // Rótulo curto da régua: sem centavos (o passo é de R$ 25) e na moeda do
    // header. O fmtMoney do shared devolveria "R$ 1.000,00" — e "—" no zero.
    const SIMB = { BRL: "R$", USD: "US$", EUR: "€" };
    const custoLabel = (brl) => {
      const cur = shared.getCurrency();
      const conv = cur === "BRL" ? brl : shared.convertMoney(brl, "BRL", cur);
      // Sem câmbio, mostra o valor em real com o símbolo do real: rotular BRL
      // como US$ seria mentira, e a régua filtra em BRL de qualquer jeito.
      const usa = conv == null ? "BRL" : cur;
      return `${SIMB[usa]} ${Math.round(conv == null ? brl : conv).toLocaleString(shared.getLocale())}`;
    };
    const pct = (v) => Math.round((v / COM_COST_MAX) * 100);
    // Faixa de custo: dois <input type=range> no mesmo trilho (HTML não tem
    // range de dois valores). O topo é ABERTO — em COM_COST_MAX o rótulo ganha
    // "+" e o filtro para de olhar teto, senão deck caro nenhum apareceria.
    const costBox = `<div class="dkc-field">
      <span class="dkc-field-lbl">${esc(t("decks.costRange"))}</span>
      <div class="dkc-range">
        <span class="dkc-range-v" data-dkc-cost-lbl="min">${esc(custoLabel(communityCostMin))}</span>
        <span class="dkc-range-track" style="--a:${pct(communityCostMin)}%;--b:${pct(communityCostMax)}%">
          <input type="range" min="0" max="${COM_COST_MAX}" step="${COM_COST_STEP}" value="${communityCostMin}" data-dkc-cost="min" aria-label="${escA(t("decks.costMin"))}">
          <input type="range" min="0" max="${COM_COST_MAX}" step="${COM_COST_STEP}" value="${communityCostMax}" data-dkc-cost="max" aria-label="${escA(t("decks.costMax"))}">
        </span>
        <span class="dkc-range-v" data-dkc-cost-lbl="max">${esc(custoLabel(communityCostMax))}${communityCostMax >= COM_COST_MAX ? "+" : ""}</span>
      </div>
      ${costOn && semCusto ? `<p class="dkc-field-hint">${esc(t("decks.costNoData", { n: semCusto }))}</p>` : ""}
    </div>`;
    // Cartas faltando só existe pra quem TEM coleção: sem nenhuma carta, todo
    // deck estaria 100% faltando e os dois controles seriam decorativos. O
    // cálculo roda depois do primeiro paint (loadMissing) e o bloco entra aí.
    const missBox = comMissState === "ready" ? `<div class="dkc-field">
      <span class="dkc-field-lbl">${esc(t("decks.missingLabel"))}</span>
      <label class="dkc-check">
        <input type="checkbox" data-dkc-complete${communityOnlyComplete ? " checked" : ""}>
        <span>${esc(t("decks.onlyComplete"))} <b>(${esc(String(completos))})</b></span>
      </label>
      <div class="dkc-miss-row">
        <label class="dkc-check${communityOnlyComplete ? " off" : ""}">
          <input type="checkbox" data-dkc-maxmiss${communityMaxMissing != null ? " checked" : ""}${communityOnlyComplete ? " disabled" : ""}>
          <span>${esc(t("decks.maxMissing"))}</span>
        </label>
        <select class="deck-view-sel" data-dkc-maxmiss-n${communityOnlyComplete || communityMaxMissing == null ? " disabled" : ""}>
          ${COM_MISS_OPTS.map((n) => `<option value="${n}"${(communityMaxMissing == null ? 10 : communityMaxMissing) === n ? " selected" : ""}>${n}</option>`).join("")}
        </select>
      </div>
    </div>` : "";
    // Ícones das seções (SVG inline: a CSP é 'self' e são dois).
    const IC_STAR = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.6 9.7l5.8-.8z"/></svg>';
    const IC_CLOCK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3.2 2"/></svg>';
    const IC_FILTER = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M7.5 12h9M10.5 18h3"/></svg>';

    // ── Versão "Vitrine" (2026-10-07) ─────────────────────────────────────────
    // A galeria era uma lista de linhas sem arte e um painel de filtros ao
    // lado (no celular, os filtros caíam DEPOIS dos decks). Agora é o padrão
    // dos builders de referência (Moxfield, Dreamborn): chips de jogo no topo,
    // o destaque como banner com a arte e os decks em cards com a arte da capa.
    // Só entra o que o registro TEM: a galeria lê campos por path (sem baixar
    // as zonas), então cada número aqui existe de verdade. `cost` é retrato do
    // publicar (decks antigos não têm) e vem em BRL: converte pra moeda do header.
    const IC_EYE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/></svg>';
    const IC_ARROW = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
    const custoDoDeck = (r) => {
      const brl = Number(r.cost) || 0;
      if (!(brl > 0)) return "";
      const conv = shared.convertMoney(brl, "BRL", shared.getCurrency());
      return shared.formatMoney(shared.getCurrency(), conv == null ? brl : conv);
    };
    const quandoDe = (r) => (r.created_at ? new Date(r.created_at).toLocaleDateString(shared.getLocale()) : "");
    const nomeDe = (r) => String(r.title || t("decks.untitled")).slice(0, 60);
    const tagsDe = (r) => {
      const g = shared.normalizeGame(r.game || "pokemon");
      return `${shared.gameTagHtml(g)}${r.format ? `<span class="dkc-fmt">${esc(t("decks.format." + r.format))}</span>` : ""}`;
    };
    // "Você tem X%": só depois do loadMissing (e só pra quem tem coleção). É o
    // número que o filtro de cartas faltando usa — mostrado no card, o "por que
    // este deck sumiu?" não acontece.
    const progressoDe = (r) => {
      const falta = faltamEm(r);
      const n = Number(r.total) || 0;
      if (falta == null || !n) return "";
      const pct = Math.max(0, Math.min(100, Math.round(((n - falta) / n) * 100)));
      const txt = falta === 0 ? t("decks.completeWord") : t("decks.v.havePct", { pct });
      return `<span class="dkc-v-prog${falta === 0 ? " is-ok" : ""}"><span class="dkc-v-prog-bar"><i style="width:${pct}%"></i></span><span class="dkc-v-prog-txt">${esc(txt)}</span></span>`;
    };
    // Capa do destaque (172/92 px): thumb com srcset. Capa do card (arte
    // recortada com zoom de até 1,42x): tamanho de 1000, sem srcset.
    const capaHtml = (r, cls) => r.cover
      ? (cls === "dkc-v-hero-img"
        ? imgMini(r.cover, { className: cls, alt: "", loading: "lazy" }, SZ_CAPA_DESTAQUE, 172)
        : imgCarta(r.cover, { className: cls, alt: "", loading: "lazy" }))
      : `<span class="${cls} deck-noimg"></span>`;
    const statsDe = (r) => {
      const n = Number(r.total) || 0;
      const custo = custoDoDeck(r);
      const vis = nViews(r);
      return [
        n ? `<span>${esc(t("decks.cardsCount", { n }))}</span>` : "",
        custo ? `<span class="dkc-v-money">${esc(custo)}</span>` : "",
        vis > 0 ? `<span class="dkc-v-views">${IC_EYE}${esc(String(vis))}</span>` : ""
      ].filter(Boolean).join("");
    };

    let body;
    if (!rows.length && filtrando) {
      // Vazio POR FILTRO é outra história que vazio de verdade: aqui existe deck,
      // só não bate com o que está marcado. O botão desfaz tudo de uma vez.
      body = `<section class="empty-state"><h2>${esc(t("decks.emptyFiltersTitle"))}</h2>
        <p>${esc(t("decks.emptyFilters"))}</p>
        <button type="button" class="cta secondary-cta" data-dkc-clear>${esc(t("decks.clearFilters"))}</button></section>`;
    } else if (!rows.length) {
      body = `<section class="empty-state"><h2>${esc(t("decks.emptyCommunityTitle"))}</h2>
        <p>${esc(t(communityGame ? "decks.emptyCommunityGame" : "decks.emptyCommunity"))}</p></section>`;
    } else {
      // DESTAQUE: score com decaimento > visita acumulada > o primeiro da ordem
      // escolhida (aí o rótulo vira "Último publicado": prefiro dizer o que é a
      // mostrar um ranking inventado). O hero SAI da grade pra não repetir.
      const popular = temHot
        ? rows.slice().sort((a, b) => nHot(b) - nHot(a)).find((r) => nHot(r) > 0) || null
        : (temViews ? rows.slice().sort((a, b) => nViews(b) - nViews(a))[0] : null);
      const heroForte = !!popular && (temHot ? nHot(popular) > 0 : nViews(popular) > 0);
      const hero = heroForte ? popular : rows[0];
      const resto = rows.filter((r) => r.id !== hero.id);
      const gHero = shared.normalizeGame(hero.game || "pokemon");
      // Banner: a arte da capa ESTICADA e desfocada no fundo, a carta inteira à
      // direita. <img> e não background-image: a URL vem do payload (dado de
      // usuário) e num url('...') de CSS uma aspa escaparia do atributo.
      const heroHtml = `<a class="dkc-v-hero" href="decks?s=${encodeURIComponent(hero.id)}" data-game-accent="${escA(gHero)}">
        ${hero.cover ? imgDecor(hero.cover, { className: "dkc-v-hero-bg", alt: "" }) : ""}
        <span class="dkc-v-hero-txt">
          <span class="dkc-v-eyebrow">${IC_STAR}${esc(t(heroForte ? "decks.featured" : "decks.spotlight"))}</span>
          <span class="dkc-v-hero-name">${esc(nomeDe(hero))}</span>
          <span class="dkc-v-tags">${tagsDe(hero)}</span>
          <span class="dkc-v-stats">${statsDe(hero)}</span>
          ${hero.author ? `<span class="dkc-v-by">${esc(t("decks.byAuthor", { author: String(hero.author).slice(0, 30) }))}${quandoDe(hero) ? ` · ${esc(quandoDe(hero))}` : ""}</span>` : ""}
          ${progressoDe(hero)}
          <span class="dkc-v-go">${esc(t("decks.v.open"))}${IC_ARROW}</span>
        </span>
        <span class="dkc-v-hero-card">${capaHtml(hero, "dkc-v-hero-img")}</span>
      </a>`;

      const cardsHtml = resto.map((r) => {
        const g = shared.normalizeGame(r.game || "pokemon");
        return `<a class="dkc-v-card" href="decks?s=${encodeURIComponent(r.id)}" data-game-accent="${escA(g)}">
          <span class="dkc-v-art">${capaHtml(r, "dkc-v-art-img")}</span>
          <span class="dkc-v-body">
            <span class="dkc-v-tags">${tagsDe(r)}</span>
            <span class="dkc-v-name">${esc(nomeDe(r))}</span>
            ${r.author ? `<span class="dkc-v-by">${esc(t("decks.byAuthor", { author: String(r.author).slice(0, 30) }))}${quandoDe(r) ? ` · ${esc(quandoDe(r))}` : ""}</span>` : ""}
            <span class="dkc-v-stats">${statsDe(r)}</span>
            ${progressoDe(r)}
          </span>
        </a>`;
      }).join("");
      const tituloLista = t(communitySort === "recent" ? "decks.recentTitle" : "decks.allTitle");
      body = heroHtml + (resto.length ? `<h2 class="dkc-v-h">${IC_CLOCK}<span>${esc(tituloLista)}</span><span class="dkc-v-h-n">${esc(String(resto.length))}</span></h2>
        <div class="dkc-v-grid">${cardsHtml}</div>` : "");
    }

    // Chips de jogo: "Todos" + os jogos que TÊM deck (com a contagem). Cada
    // chip pinta o pontinho com a cor do jogo (data-game-accent).
    const chips = [["", (comGamesAll || []).reduce((s, x) => s + x[1], 0)]].concat(comGamesAll || []);
    if (communityGame && !chips.some((c) => c[0] === communityGame)) chips.push([communityGame, 0]);
    const chipsHtml = `<div class="dkc-v-chips" role="group" aria-label="${escA(t("decks.gameWord"))}">` + chips.map(([g, n]) => {
      const on = communityGame === g;
      return `<button type="button" class="dkc-v-chip${on ? " on" : ""}" data-dkc-chip="${escA(g)}" aria-pressed="${on}"${g ? ` data-game-accent="${escA(g)}"` : ""}>
        ${g ? '<i class="dkc-v-dot" aria-hidden="true"></i>' : ""}<span>${esc(g ? shared.gameLabel(g) : t("decks.allGames"))}</span>${n ? `<b>${esc(String(n))}</b>` : ""}
      </button>`;
    }).join("") + `</div>`;
    const nFiltros = (costOn ? 1 : 0) + (missOn ? 1 : 0);
    const filtrosHtml = `<details class="dkc-v-more" data-dkc-more${comFiltersOpen ? " open" : ""}>
        <summary>${IC_FILTER}<span>${esc(t("decks.v.filters"))}</span>${nFiltros ? `<b>${nFiltros}</b>` : ""}</summary>
        <div class="dkc-v-pop">
          ${costBox}
          ${missBox}
          ${filtrando ? `<button type="button" class="dkc-clear" data-dkc-clear>${esc(t("decks.clearFilters"))}</button>` : ""}
        </div>
      </details>`;
    const barra = `<div class="dkc-v-bar">
        ${chipsHtml}
        <div class="dkc-v-tools">${sortSel}${filtrosHtml}${topCta}</div>
      </div>`;

    box.innerHTML = `<div class="dkc-v">${barra}${body}</div>`;
    const redraw = () => renderCommunity(box, logged);
    const sel = box.querySelector("[data-dkc-sort]");
    if (sel) sel.addEventListener("change", () => {
      communitySort = sel.value;
      try { localStorage.setItem("tcg-deck-community-sort", communitySort); } catch (e) { /* ignora */ }
      redraw();
    });
    const gsel = box.querySelector("[data-dkc-game]");
    if (gsel) gsel.addEventListener("change", () => { communityGame = gsel.value; redraw(); });
    box.querySelectorAll("[data-dkc-chip]").forEach((b) => b.addEventListener("click", () => {
      if (communityGame === b.dataset.dkcChip) return;
      communityGame = b.dataset.dkcChip;
      redraw();
    }));
    const mais = box.querySelector("[data-dkc-more]");
    if (mais) mais.addEventListener("toggle", () => { comFiltersOpen = mais.open; });

    // Régua de custo: arrastar só repinta o rótulo e a faixa cheia (barato); a
    // lista só é refeita no `change` (dedo/mouse soltos). Sem isso, cada pixel
    // de arrasto redesenharia 60 cards.
    const trilho = box.querySelector(".dkc-range-track");
    const rmin = box.querySelector('[data-dkc-cost="min"]');
    const rmax = box.querySelector('[data-dkc-cost="max"]');
    if (trilho && rmin && rmax) {
      const lmin = box.querySelector('[data-dkc-cost-lbl="min"]');
      const lmax = box.querySelector('[data-dkc-cost-lbl="max"]');
      const sync = (alvo) => {
        let a = Number(rmin.value) || 0, b = Number(rmax.value) || 0;
        // Polegares não se cruzam: quem está sendo arrastado empurra o outro.
        if (a > b) { if (alvo === rmin) b = a; else a = b; rmin.value = a; rmax.value = b; }
        communityCostMin = a; communityCostMax = b;
        trilho.style.setProperty("--a", pct(a) + "%");
        trilho.style.setProperty("--b", pct(b) + "%");
        if (lmin) lmin.textContent = custoLabel(a);
        if (lmax) lmax.textContent = custoLabel(b) + (b >= COM_COST_MAX ? "+" : "");
      };
      [rmin, rmax].forEach((inp) => {
        inp.addEventListener("input", () => sync(inp));
        inp.addEventListener("change", () => {
          sync(inp);
          // Teclado dispara change a cada seta: devolve o foco pro mesmo
          // polegar depois do redesenho, senão a régua "solta" no 1º toque.
          comFocus = inp.dataset.dkcCost;
          redraw();
        });
      });
    }

    const chkOk = box.querySelector("[data-dkc-complete]");
    if (chkOk) chkOk.addEventListener("change", () => { communityOnlyComplete = chkOk.checked; redraw(); });
    const chkMax = box.querySelector("[data-dkc-maxmiss]");
    const selMax = box.querySelector("[data-dkc-maxmiss-n]");
    if (chkMax) chkMax.addEventListener("change", () => {
      communityMaxMissing = chkMax.checked ? (Number(selMax && selMax.value) || 10) : null;
      redraw();
    });
    if (selMax) selMax.addEventListener("change", () => { communityMaxMissing = Number(selMax.value) || 10; redraw(); });
    box.querySelectorAll("[data-dkc-clear]").forEach((b) => b.addEventListener("click", () => {
      communityCostMin = 0; communityCostMax = COM_COST_MAX;
      communityOnlyComplete = false; communityMaxMissing = null;
      redraw();
    }));
    if (comFocus) {
      const alvo = box.querySelector(`[data-dkc-cost="${comFocus}"]`);
      comFocus = null;
      if (alvo) alvo.focus();
    }

    // Cartas faltando: só depois do primeiro paint, e uma vez por listagem.
    if (comMissState === "idle") loadMissing(box, logged);
  }

  // Conta quantas cartas de cada deck listado FALTAM na coleção local de quem
  // está olhando. Roda fora do caminho do primeiro paint porque precisa das
  // zonas (a lista de cartas) dos decks — o único pedido pesado desta página.
  // Sem coleção nenhuma o cálculo é inútil (todo deck estaria 100% faltando) e
  // o bloco de filtro nem chega a aparecer: comMissState = "off".
  async function loadMissing(box, logged) {
    comMissState = "loading";
    // Trocar o jogo no meio do caminho zera o cache e dispara OUTRO loadMissing:
    // este aqui tem que se descartar na volta, senão o mapa da listagem velha
    // sobrescreve o da nova (ids diferentes, contagem sumida).
    const alvo = comCache;
    const rows = comCache ? comCache.rows : [];
    if (!rows.length) { comMissState = "off"; return; }
    // Um store por JOGO presente na listagem: o id de carta só faz sentido
    // dentro do catálogo do jogo dele.
    const stores = {};
    let temColecao = 0;
    [...new Set(rows.map((r) => shared.normalizeGame(r.game || "pokemon")))].forEach((g) => {
      stores[g] = shared.createCollectionStore(g);
      temColecao += stores[g].size || 0;
    });
    if (!temColecao) { comMissState = "off"; return; }
    const zonas = await shared.listShareZones(rows.map((r) => r.id));
    if (comCache !== alvo) return;          // a listagem trocou: quem manda é a nova
    const mapa = {};
    rows.forEach((r) => {
      const z = zonas[r.id];
      if (!z) return;                       // deck sem zonas legíveis: fica de fora
      const store = stores[shared.normalizeGame(r.game || "pokemon")];
      let falta = 0;
      Object.keys(z).forEach((k) => {
        (Array.isArray(z[k]) ? z[k] : []).forEach((e) => {
          const id = String((e && e.id) || "");
          if (!id) return;
          const qty = Math.max(1, Math.min(99, Math.floor(Number(e && e.qty) || 1)));
          falta += Math.max(0, qty - (store.totalForCard ? store.totalForCard(id) : 0));
        });
      });
      mapa[r.id] = falta;
    });
    comMissing = mapa;
    comMissState = Object.keys(mapa).length ? "ready" : "off";
    if (comMissState === "ready") renderCommunity(box, logged);
  }

  // ---------- Viewer de um deck publicado ----------
  async function renderPublicDeck(box, id, logged) {
    try { await renderPublicDeckInner(box, id, logged); }
    catch (e) {
      // Erro aqui era rejection MUDA: a página ficava pendurada no "Carregando…"
      // pra sempre, sem pista. Agora loga e mostra o estado de erro.
      console.error("renderPublicDeck:", e);
      box.innerHTML = `<section class="empty-state"><p>${esc(t("decks.loadError"))}</p></section>`;
    }
  }
  async function renderPublicDeckInner(box, id, logged) {
    box.innerHTML = skeletonHtml();
    const den = window.TCGDenuncia;
    const pedido = shared.fetchShare(id);
    if (den && await den.barra(box, { tipo: "link", alvo: id, nome: "" })) return;
    const row = await pedido;
    const deck = row && row.kind === "deck" ? sanitizeDeckPayload(row.data) : null;
    if (!deck) { box.innerHTML = `<section class="empty-state"><p>${esc(t("decks.sharedGone"))}</p></section>`; return; }
    // Conta a visita (1 por deck por sessão, só em produção): é o que alimenta
    // o "Em destaque" da galeria. Depois de confirmar que o deck EXISTE, senão
    // link quebrado inflaria o contador.
    shared.logDeckView(id);

    // Catálogo + preços do jogo do deck, só das cartas dele.
    const ids = [...new Set(Object.values(deck.zones).flat().map((e) => e.id))];
    let byId = {}, priceOk = false;
    try {
      const [r] = await Promise.all([shared.loadGameCatalog(deck.game, shared.gameDataDir(deck.game), ids), shared.loadFxRates()]);
      (r.cards || []).forEach((c) => { byId[c.id] = c; });
      if (r.pricing) { window.TCG_PRICING = Object.assign({}, window.TCG_PRICING || {}, r.pricing); }
      priceOk = true;
    } catch (e) { /* sem catálogo: mostra ids mesmo */ }

    // Valor pro VISITANTE: total e quanto falta pra ELE (coleção local dele).
    const prices = shared.createPriceStore(deck.game);
    const owned = shared.createCollectionStore(deck.game);
    let total = 0, missing = 0;
    Object.values(deck.zones).flat().forEach((e) => {
      const card = byId[e.id];
      if (!card) return;
      const unit = (shared.cardValue(card, shared.defaultVariant(card), prices) || {}).value || 0;
      const have = owned.totalForCard ? owned.totalForCard(e.id) : 0;
      total += unit * e.qty;
      missing += unit * Math.max(0, e.qty - have);
    });
    const money = (v) => shared.formatMoney(shared.getCurrency(), v);

    // ANÁLISE (curva de custo, cores, raridade) pra quem VÊ o deck publicado —
    // é o contexto que decide se vale copiar. Calculada aqui no cliente, a
    // partir do catálogo que esta página já baixou: não vai no payload do
    // publicar, então não incha a linha da tabela nem congela num retrato
    // velho — deck antigo passa a exibir a análise sem republicar.
    const an = rules.analyze({ game: deck.game, format: deck.format, zones: deck.zones }, byId);
    const analiseHtml = (an.curve || an.dist || an.rarity || an.pips)
      ? `<section class="deck-analysis dkc-analysis">
          <h3>${esc(t("decks.analysis"))}</h3>
          ${curveHtml(an.curve)}
          ${pipsHtml(an.pips)}
          ${barsHtml(t("decks.dist"), an.dist, true)}
          ${barsHtml(t("decks.rarity"), an.rarity)}
        </section>`
      : "";

    // O nome do deck vira o título da aba — é o que aparece no histórico e em
    // quem cola o link em chat (as páginas /deck/ pré-renderizadas cuidam do OG).
    try { document.title = `${deck.name} — Sleevu`; } catch (e) { /* ignora */ }

    const totalCartas = Object.values(deck.zones).flat().reduce((s, e) => s + e.qty, 0);
    const unitOf = (e) => {
      const card = byId[e.id];
      return card ? ((shared.cardValue(card, shared.defaultVariant(card), prices) || {}).value || 0) : 0;
    };
    const haveOf = (e) => (owned.totalForCard ? owned.totalForCard(e.id) : 0);

    // ── Grade × Lista ──────────────────────────────────────────────────────
    // A grade mostra a ARTE; a lista mostra os DADOS (qtd, set·nº, preço
    // unitário, se você já tem) — padrão Dreamborn/Limitless, e o formato que
    // quem vai comprar as cartas realmente usa. Preferência lembrada.
    // Chave NOVA desde as pilhas (2026-10-07): quem tinha "grid" gravado só
    // porque era o único modo com arte abriria sem nunca ver as pilhas.
    const VIEW_KEY = "tcg-deck-public-view-v2";
    let pubView = "stacks";
    try { const v = localStorage.getItem(VIEW_KEY); if (v === "list" || v === "grid") pubView = v; } catch (e) { /* ignora */ }

    // Dentro da ZONA, quebra por CATEGORIA de carta (Criaturas, Instantâneas,
    // Terrenos…). É como um deck de Magic é lido em qualquer lugar, e o
    // cardTypeGroup já devolve o tipo principal de cada jogo (categoria no
    // Pokémon, tipo no Lorcana) — então isto vale pros 12, não só pro Magic.
    // A ordem é a CANÔNICA do jogo (a mesma da faceta de tipo), com o que não
    // estiver na lista caindo no fim por quantidade; zona de uma categoria só
    // volta a ser lista simples, sem cabeçalho redundante.
    // A faceta de TIPO do jogo já carrega a ordem canônica (no Magic: criatura,
    // instantânea, feitiço, artefato, encantamento, terreno…) — é a mesma que a
    // busca usa, então lista e filtro não discordam. Quem ARRASTA uma categoria
    // sobrescreve isso: a ordem escolhida é lembrada por jogo e vale em todas as
    // zonas (arrastar "Terreno" pro topo no Deck sobe também no Sideboard).
    const ordemTipo = ((shared.gameFacets(deck.game) || []).find((f) => f.key === "type") || {}).order || null;
    const qtdDe = (list) => list.reduce((s, e) => s + e.qty, 0);
    const categorias = (list) => {
      const map = new Map();
      list.forEach((e) => {
        const card = byId[e.id];
        const g = (card && shared.cardTypeGroup(deck.game, card)) || null;
        const k = (g && g.key) || "";
        if (!map.has(k)) map.set(k, { key: k, label: (g && g.label) || "", entries: [] });
        map.get(k).entries.push(e);
      });
      const minha = lerOrdemCat(deck.game);
      // Categoria arrastada vem primeiro, na ordem escolhida; o que o jogador
      // nunca tocou (categoria de outro deck, tipo novo) entra depois, na ordem
      // canônica — nunca some nem embaralha.
      const idx = (k) => {
        const meu = minha.indexOf(k);
        if (meu >= 0) return meu;
        const can = ordemTipo ? ordemTipo.indexOf(k) : -1;
        return 1000 + (can < 0 ? 999 : can);
      };
      return [...map.values()].sort((a, b) => (idx(a.key) - idx(b.key)) || (qtdDe(b.entries) - qtdDe(a.entries)));
    };

    const linhaHtml = (e) => {
      const card = byId[e.id];
      const unit = unitOf(e);
      const have = haveOf(e);
      const thumb = card && card.image ? imgMini(card.image, { alt: "", loading: "lazy" }, "26px", 26) : `<span class="deck-noimg"></span>`;
      // data-art: fonte do preview que segue o cursor (ver hoverPreview).
      return `<li class="deck-row dkc-row"${card && card.image ? ` data-art="${escA(card.image)}"` : ""}>
        <span class="deck-qty">${esc(String(e.qty))}×</span>
        <span class="dkc-row-thumb">${thumb}</span>
        <span class="dkc-row-body">
          <span class="deck-row-name">${esc((card && card.name) || e.id)}</span>
          <span class="dkc-row-meta">${esc(card ? `${card.set || ""} ${card.number || ""}`.trim() : "")}</span>
        </span>
        ${logged && have >= e.qty ? `<span class="deck-own ok">${esc(t("decks.ownHave"))}</span>` : logged && have > 0 ? `<span class="deck-own part">${esc(t("decks.ownPartial").replace("{n}", String(have)))}</span>` : ""}
        ${unit > 0 ? `<span class="dkc-row-price">${esc(money(unit))}</span>` : ""}
      </li>`;
    };
    const tileHtml = (e) => {
      const card = byId[e.id];
      const img = card && card.image ? imgMini(card.image, { alt: card.name || "", loading: "lazy" }, SZ_CARTA_PILHA, 200) : `<span class="deck-noimg"></span>`;
      return `<div class="deck-tile" title="${escA((card && card.name) || e.id)}">
        <span class="deck-tile-img">${img}</span>
        <span class="deck-tile-qty">${esc(String(e.qty))}×</span>
      </div>`;
    };
    // PILHAS (2026-10-07, versão "Vitrine"): cada categoria vira uma coluna de
    // cartas sobrepostas, mostrando só a faixa de cima de cada uma — o "Stacks"
    // do Moxfield/Archidekt. Com a grade, um Commander de 99 cartas dava 3.100px
    // no desktop e 12.600px no celular; em pilhas, a altura é a da MAIOR
    // categoria. O preview que segue o cursor (data-art) mostra a carta inteira,
    // e passar o mouse traz a carta pra frente. Quem tem a carta (coleção local
    // de quem olha) vê o selo de quantidade em verde; parcial, em âmbar — o
    // selo e não uma bolinha à parte, que cobriria o nome da carta na faixa.
    const pcHtml = (e) => {
      const card = byId[e.id];
      const have = haveOf(e);
      const own = logged ? (have >= e.qty ? " is-have" : have > 0 ? " is-part" : "") : "";
      const nome = (card && card.name) || e.id;
      const img = card && card.image ? imgMini(card.image, { alt: nome, loading: "lazy" }, SZ_CARTA_PILHA, 200) : `<span class="deck-noimg"></span>`;
      return `<div class="dkc-v-pc${own}"${card && card.image ? ` data-art="${escA(card.image)}"` : ""} title="${escA(nome)}">
        ${img}<span class="dkc-v-pc-qty">${esc(String(e.qty))}×</span>
      </div>`;
    };
    const corpoHtml = (list) => (pubView === "list"
      ? `<ul class="deck-list dkc-list">${list.map(linhaHtml).join("")}</ul>`
      : `<div class="deck-tiles">${list.map(tileHtml).join("")}</div>`);

    // Alça de arrastar (o "⠿" que todo reordenável usa). É <button> pra pegar
    // foco e responder às setas — arrastar não pode ser o ÚNICO jeito.
    const IC_GRIP = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';

    // Comandante / Líder PRIMEIRO: é a carta que define o deck, e no deck
    // publicado ela aparecia no fim, depois das 99.
    const ZONA_TOPO = ["commander", "leader"];
    const ordemZonas = Object.keys(deck.zones).sort((a, b) => {
      const ia = ZONA_TOPO.indexOf(a), ib = ZONA_TOPO.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    const zonesHtml = () => ordemZonas.map((zk) => {
      const list = deck.zones[zk];
      if (!list.length) return "";
      const label = t("decks.zone." + zk);
      const nomeZona = label === "decks.zone." + zk ? zk : label;
      const cats = categorias(list);
      if (pubView === "stacks") {
        const pilhas = (cats.length > 1 ? cats : [{ key: "", label: "", entries: list }]).map((c) => `<div class="dkc-v-stack">
            ${cats.length > 1 ? `<h4 class="dkc-v-stack-h"><span>${esc(c.label || t("decks.groupNone"))}</span><span class="deck-cat-n">${esc(String(qtdDe(c.entries)))}</span></h4>` : ""}
            <div class="dkc-v-pile">${c.entries.map(pcHtml).join("")}</div>
          </div>`).join("");
        return `<section class="deck-zone dkc-v-zone"><h3>${esc(nomeZona)} <span class="deck-zone-n">${esc(String(qtdDe(list)))}</span></h3>
          <div class="dkc-v-stacks">${pilhas}</div></section>`;
      }
      // "Ordem original" só aparece quando HÁ ordem própria: botão que não faz
      // nada é ruído, e sem ele uma arrastada infeliz não teria volta.
      const reset = lerOrdemCat(deck.game).length
        ? `<button type="button" class="deck-cat-reset" data-dkc-cat-reset>${esc(t("decks.catReset"))}</button>`
        : "";
      const head = `<h3>${esc(nomeZona)} <span class="deck-zone-n">${esc(String(qtdDe(list)))}</span>${reset}</h3>`;
      const corpo = (cats.length > 1)
        ? cats.map((c) => `<div class="deck-cat" data-cat="${escA(c.key)}">
            <h4 class="deck-cat-h">
              <button type="button" class="deck-cat-grip" aria-label="${escA(t("decks.catDrag"))}" title="${escA(t("decks.catDrag"))}">${IC_GRIP}</button>
              <span>${esc(c.label || t("decks.groupNone"))}</span> <span class="deck-cat-n">${esc(String(qtdDe(c.entries)))}</span>
            </h4>
            ${corpoHtml(c.entries)}
          </div>`).join("")
        : corpoHtml(list);
      return `<section class="deck-zone">${head}${corpo}</section>`;
    }).join("");

    // Data de publicação (created_at do share) — contexto de "quão atual é isto".
    let quando = "";
    try { if (row.created_at) quando = new Date(row.created_at).toLocaleDateString(shared.getLocale(), { day: "numeric", month: "short", year: "numeric" }); } catch (e) { /* ignora */ }
    const formatLabel = deck.format ? `<span class="dkc-meta-item">${esc(t("decks.format." + deck.format))}</span>` : "";

    // CAPA do banner: o comandante/líder (é a cara do deck); sem ele, a capa
    // que quem publicou escolheu; sem ela, a primeira carta com imagem.
    const capaCard = (() => {
      for (const z of ZONA_TOPO) {
        const e = (deck.zones[z] || [])[0];
        if (e && byId[e.id] && byId[e.id].image) return byId[e.id].image;
      }
      const cover = row.data && typeof row.data.cover === "string" && /^https:\/\//.test(row.data.cover) ? row.data.cover : "";
      if (cover) return cover;
      const primeira = Object.values(deck.zones).flat().find((e) => byId[e.id] && byId[e.id].image);
      return primeira ? byId[primeira.id].image : "";
    })();
    // Quanto do deck o visitante já tem, em CARTAS (o valor em R$ vem logo ao
    // lado): é o número que decide se vale copiar.
    const cartasTenho = Object.values(deck.zones).flat().reduce((s, e) => s + Math.min(e.qty, haveOf(e)), 0);
    const pctTenho = totalCartas ? Math.round((cartasTenho / totalCartas) * 100) : 0;

    const IC_HAND = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="9" height="13" rx="1.5" transform="rotate(-10 7.5 12.5)"/><rect x="12" y="5" width="9" height="13" rx="1.5" transform="rotate(8 16.5 11.5)"/></svg>';
    const IC_CART = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H7"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>';
    const IC_STACKS = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="6" rx="1"/><rect x="5" y="9" width="14" height="6" rx="1"/><rect x="5" y="15" width="14" height="6" rx="1"/></svg>';
    const temFalta = logged && missing > 0 && missing < total;

    const paint = () => {
      box.innerHTML = `
      <section class="dkc-v-banner" data-game-accent="${escA(deck.game)}">
        ${capaCard ? imgDecor(capaCard, { className: "dkc-v-banner-bg", alt: "" }) : ""}
        <div class="dkc-v-banner-in">
          <div class="dkc-v-topo"><a href="decks" class="dkc-v-back">${esc(t("decks.backCommunity"))}</a>${den ? den.botao({ tipo: "link", alvo: id, nome: deck.author ? "@" + deck.author : "" }) : ""}</div>
          <div class="dkc-v-banner-grid">
            ${capaCard ? `<span class="dkc-v-banner-card" data-art="${escA(capaCard)}">${imgMini(capaCard, { alt: "" }, SZ_CAPA_BANNER, 184)}</span>` : ""}
            <div class="dkc-v-banner-txt">
              <div class="dkc-view-meta">
                ${shared.gameTagHtml(deck.game)}
                ${formatLabel}
                <span class="dkc-meta-item">${esc(t("decks.cardsCount", { n: totalCartas }))}</span>
                ${an.avgCost != null ? `<span class="dkc-meta-item">${esc(t("decks.avgCost"))}: ${esc(String(an.avgCost))}</span>` : ""}
              </div>
              <h1 class="dkc-v-title">${esc(deck.name)}</h1>
              <p class="dkc-v-by">${deck.author ? `<span class="dkc-author">${authorHtml(deck.author)}</span>` : ""}${quando ? `<span class="dkc-meta-date">${esc(quando)}</span>` : ""}</p>
              ${priceOk ? `<div class="dkc-v-kpis">
                <div class="dkc-v-kpi"><span>${esc(t("decks.valueTotal"))}</span><strong>${esc(money(total))}</strong></div>
                ${logged ? `<div class="dkc-v-kpi"><span>${esc(t("decks.v.youHave"))}</span><strong class="have">${esc(String(pctTenho))}%</strong><small>${esc(money(total - missing))}</small></div>
                <div class="dkc-v-kpi"><span>${esc(t("decks.valueMissingYou"))}</span><strong class="miss">${esc(money(missing))}</strong></div>`
                  : `<div class="dkc-v-kpi dkc-v-kpi-in"><span>${esc(t("decks.v.youHave"))}</span><a href="login">${esc(t("decks.v.loginCompare"))}</a></div>`}
              </div>` : ""}
              <div class="dkc-v-acts">
                <button type="button" class="cta" data-dkc-copy>${esc(t(logged ? "decks.copyToMine" : "decks.loginToCopy"))}</button>
                <button type="button" class="deck-mini" data-dkc-goldfish>${IC_HAND}<span>${esc(t("decks.goldfish"))}</span></button>
                ${temFalta ? `<button type="button" class="deck-mini" data-dkc-export-missing>${IC_CART}<span>${esc(t("decks.v.exportMissing"))}</span></button>` : ""}
                <button type="button" class="deck-mini" data-dkc-export>${esc(t("decks.exportList"))}</button>
              </div>
            </div>
          </div>
        </div>
      </section>
      <div class="dkc-v-toolbar">
        <div class="deck-lays dkc-lays" role="group" aria-label="${escA(t("decks.v.viewAs"))}">
          <button type="button" class="deck-lay${pubView === "stacks" ? " on" : ""}" data-dkc-view="stacks" aria-pressed="${pubView === "stacks"}" title="${escA(t("decks.v.stacks"))}" aria-label="${escA(t("decks.v.stacks"))}">${IC_STACKS}</button>
          <button type="button" class="deck-lay${pubView === "grid" ? " on" : ""}" data-dkc-view="grid" aria-pressed="${pubView === "grid"}" title="${escA(t("decks.layout.grid"))}" aria-label="${escA(t("decks.layout.grid"))}"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg></button>
          <button type="button" class="deck-lay${pubView === "list" ? " on" : ""}" data-dkc-view="list" aria-pressed="${pubView === "list"}" title="${escA(t("decks.layout.list"))}" aria-label="${escA(t("decks.layout.list"))}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
        </div>
        <span class="dkc-v-toolbar-lbl">${esc(t("decks.v." + (pubView === "stacks" ? "stacks" : pubView === "list" ? "listWord" : "gridWord")))}</span>
        ${logged && pubView === "stacks" ? `<span class="dkc-v-legend"><i class="is-have"></i>${esc(t("decks.ownHave"))}<i class="is-part"></i>${esc(t("decks.v.partial"))}</span>` : ""}
      </div>
      <div class="dkc-view-cols">
        <div class="dkc-view-main">${zonesHtml()}</div>
        <aside class="dkc-view-side">
          ${analiseHtml}
        </aside>
      </div>`;
      bind();
    };

    function bind() {
      box.querySelectorAll("[data-dkc-view]").forEach((b) => b.addEventListener("click", () => {
        const v = b.dataset.dkcView;
        pubView = v === "list" || v === "grid" ? v : "stacks";
        try { localStorage.setItem(VIEW_KEY, pubView); } catch (e) { /* ignora */ }
        paint();
      }));
      bindCatDrag(box, deck.game, paint);
      box.querySelectorAll("[data-dkc-cat-reset]").forEach((b) => b.addEventListener("click", () => {
        limparOrdemCat(deck.game);
        paint();
      }));
      bindCopy();
      // Exportar não exige conta: é o "me passa a lista" de quem viu o deck
      // (comprar pela Liga, montar no Archidekt). Sai na ordem do deck publicado.
      box.querySelector("[data-dkc-export]").addEventListener("click", () => abrirExportDeck(deck, byId));
      // "Exportar o que falta": a mesma lista, só com o que a coleção de quem
      // olha NÃO cobre (qtd do deck − qtd que tenho). Vai direto pra Compra
      // por Lista da Liga ou pro carrinho de quem for comprar.
      const bFalta = box.querySelector("[data-dkc-export-missing]");
      if (bFalta) bFalta.addEventListener("click", () => {
        const zones = {};
        Object.keys(deck.zones).forEach((k) => {
          zones[k] = deck.zones[k].map((e) => ({ id: e.id, qty: Math.max(0, e.qty - haveOf(e)) })).filter((e) => e.qty > 0);
        });
        abrirExportDeck(Object.assign({}, deck, { zones, name: deck.name + " " + t("decks.v.missingSuffix") }), byId);
      });
      // Testar mão no deck de OUTRA pessoa: o módulo do editor (goldfish.js) já
      // vem nesta página — só faltava o botão. Não precisa de conta.
      const bMao = box.querySelector("[data-dkc-goldfish]");
      if (bMao) bMao.addEventListener("click", () => {
        if (window.TCGGoldfish) window.TCGGoldfish.abrir({ game: deck.game, format: deck.format, zones: deck.zones }, rules.packFor(deck.game, deck.format), byId);
      });
    }

    paint();
    hoverPreview(box);

    function bindCopy() {
      box.querySelector("[data-dkc-copy]").addEventListener("click", () => {
        if (!logged) { location.href = "login"; return; }
        // Fork: entra no MEU store local com id novo (o sync sobe no próximo ciclo).
        const zones = {};
        Object.keys(deck.zones).forEach((k) => { zones[k] = deck.zones[k].map((e) => ({ id: e.id, qty: e.qty, variant: "Normal" })); });
        const novo = {
          id: newId(), game: deck.game, format: deck.format, name: deck.name,
          zones, forkedFrom: id, createdAt: Date.now(), updatedAt: Date.now()
        };
        data.decks.unshift(novo);
        if (save()) {
          if (shared.logEvento) shared.logEvento("deck_created", { g: deck.game, f: 1 });
          location.href = "my-decks?id=" + encodeURIComponent(novo.id);
        }
      });
    }
  }

  // Ordem das categorias escolhida ARRASTANDO, por jogo. Declaradas como
  // function (não const): o módulo retorna cedo em decks.html e o viewer chama
  // estas daqui de cima — `const` depois do return ficaria em TDZ pra sempre.
  function catOrderKey(game) { return `tcg-deck-cat-order-${game}`; }
  function lerOrdemCat(game) {
    try {
      const v = JSON.parse(localStorage.getItem(catOrderKey(game)) || "[]");
      return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
    } catch (e) { return []; }
  }
  function salvarOrdemCat(game, arr) {
    try { localStorage.setItem(catOrderKey(game), JSON.stringify((arr || []).filter(Boolean))); } catch (e) { /* cota cheia: segue na ordem canônica */ }
  }
  function limparOrdemCat(game) {
    try { localStorage.removeItem(catOrderKey(game)); } catch (e) { /* ignora */ }
  }

  // Arrastar categoria pra reordenar. Pointer Events (não HTML5 drag-and-drop)
  // porque o mesmo código atende mouse E toque — o DnD nativo simplesmente não
  // existe no touch. O feedback é ao vivo: a categoria muda de lugar no DOM
  // enquanto o dedo/cursor passa pela metade da vizinha, e só no soltar é que a
  // ordem é gravada e a página repintada (pra valer nas OUTRAS zonas também).
  function bindCatDrag(box, game, repaint) {
    box.querySelectorAll(".deck-cat-grip").forEach((grip) => {
      grip.addEventListener("pointerdown", (ev) => {
        const cat = grip.closest(".deck-cat");
        const zona = cat && cat.parentElement;
        if (!cat || !zona) return;
        ev.preventDefault();                       // não seleciona texto ao arrastar
        try { grip.setPointerCapture(ev.pointerId); } catch (e) { /* navegador sem captura */ }
        cat.classList.add("is-dragging");
        const mover = (e) => {
          const irmas = [...zona.querySelectorAll(":scope > .deck-cat")];
          for (const alvo of irmas) {
            if (alvo === cat) continue;
            const r = alvo.getBoundingClientRect();
            if (e.clientY < r.top || e.clientY > r.bottom) continue;
            const antes = e.clientY < r.top + r.height / 2;
            zona.insertBefore(cat, antes ? alvo : alvo.nextSibling);
            break;
          }
        };
        const soltar = () => {
          grip.removeEventListener("pointermove", mover);
          cat.classList.remove("is-dragging");
          salvarOrdemCat(game, [...zona.querySelectorAll(":scope > .deck-cat")].map((el) => el.dataset.cat));
          repaint();
        };
        grip.addEventListener("pointermove", mover);
        grip.addEventListener("pointerup", soltar, { once: true });
        grip.addEventListener("pointercancel", soltar, { once: true });
      });
      // Sem mouse e sem toque também dá: seta move a categoria uma casa.
      grip.addEventListener("keydown", (ev) => {
        const passo = ev.key === "ArrowUp" ? -1 : ev.key === "ArrowDown" ? 1 : 0;
        if (!passo) return;
        ev.preventDefault();
        const cat = grip.closest(".deck-cat");
        const zona = cat && cat.parentElement;
        if (!zona) return;
        const irmas = [...zona.querySelectorAll(":scope > .deck-cat")];
        const i = irmas.indexOf(cat);
        const j = i + passo;
        if (j < 0 || j >= irmas.length) return;
        zona.insertBefore(passo < 0 ? cat : irmas[j], passo < 0 ? irmas[j] : cat);
        salvarOrdemCat(game, [...zona.querySelectorAll(":scope > .deck-cat")].map((el) => el.dataset.cat));
        repaint();
      });
    });
  }

  // Na LISTA, o nome sozinho não diz o que a carta faz — e abrir o modal por
  // carta pra descobrir é caro. Passar o mouse mostra a arte colada no cursor,
  // que é o gesto padrão de deck builder. Um <img> só, reaproveitado, ligado
  // por delegação (a lista é repintada a cada troca de layout, então prender
  // handler em cada linha vazaria). Fora no toque: sem cursor, sem hover — lá
  // o tile da grade já mostra a arte.
  function hoverPreview(box) {
    if (!window.matchMedia || !window.matchMedia("(hover: hover)").matches) return;
    const cx = document.createElement("div");
    cx.className = "dkc-hover";
    cx.hidden = true;
    cx.innerHTML = '<img alt="">';
    document.body.appendChild(cx);
    // hoverThumb troca o NÓ a cada carta (o estado de reserva do TCGImg é por
    // elemento; reaproveitar o <img> deixava o retry de uma carta gravar a URL
    // dela sobre a que está sob o mouse) e põe o espelho na frente, com a
    // origem na cadeia de reserva. Sem `thumb`: 1000 px, que cobre os 240 px
    // desenhados em tela 3x (720). `art` segue sendo a URL de ORIGEM.
    let img = cx.querySelector("img");
    let atual = "";
    const mover = (ev) => {
      // Prende na janela: perto da borda direita/baixo, a arte vira pro outro
      // lado em vez de sair da tela.
      const L = 240, A = 335, m = 16;
      const x = ev.clientX + m + L > window.innerWidth ? ev.clientX - m - L : ev.clientX + m;
      const y = Math.max(m, Math.min(ev.clientY - A / 2, window.innerHeight - A - m));
      cx.style.left = `${Math.max(m, x)}px`;
      cx.style.top = `${y}px`;
    };
    box.addEventListener("mousemove", (ev) => {
      const row = ev.target.closest("[data-art]");
      const art = row ? row.dataset.art : "";
      if (art !== atual) {
        atual = art;
        if (art) { img = shared.hoverThumb(img, art); cx.hidden = false; } else { cx.hidden = true; }
      }
      if (art) mover(ev);
    });
    // Esconde sem esvaziar o src: com hoverThumb, tirar o src deixaria o nó
    // sem imagem quando a MESMA carta voltasse (ele reconhece a URL e não recria).
    box.addEventListener("mouseleave", () => { atual = ""; cx.hidden = true; });
  }

  const el = {
    gallery: document.getElementById("deckGallery"),
    editor: document.getElementById("deckEditor")
  };
  if (!el.gallery || !el.editor) return;

  // Preview da carta — o MESMO modal do Explorar/Binder. Criado UMA vez (ele
  // registra listeners no document; recriar empilharia handlers), mas o jogo
  // muda por deck: os proxies encaminham pro store do deck aberto.
  const curGame = () => (current && current.game) || "pokemon";
  // Encaminha qualquer acesso pro store do jogo do deck ABERTO no momento
  // (métodos vêm ligados ao store certo).
  function liveStore(factory) {
    return new Proxy({}, {
      get(_t, prop) {
        const s = factory(curGame());
        const v = s[prop];
        return typeof v === "function" ? v.bind(s) : v;
      }
    });
  }
  const cardPreview = shared.createCardPreview({
    getCard: (cardId) => (cat && cat.byId ? cat.byId[cardId] : null),
    // Proxy em vez de listar os métodos na mão: o preview chama helpers que usam
    // outros métodos do store (getQuantity, conditionBreakdown…), e enumerar
    // quebraria de novo a cada método novo. O Proxy encaminha tudo.
    store: liveStore(ownedFor),
    prices: liveStore(pricesFor),
    // Mexer na posse pelo preview muda o selo "tenho/falta" e o valor do deck.
    onOwnedChange: () => { if (current && cat) renderEditor(); }
  });

  function show(view) {
    el.gallery.hidden = view !== "gallery";
    el.editor.hidden = view !== "editor";
    // No editor, o "Meus Decks / ← Hub" do topo repetia o link de volta do
    // banner e empurrava o deck pra baixo (versão "Vitrine", 2026-10-07).
    const cab = document.querySelector("main > .page-head");
    if (cab) cab.hidden = view === "editor";
  }

  // Etiqueta preenchida na cor do jogo (mesmo idioma visual da Coleção). O
  // "pontinho + texto" sumia em lista densa.
  function gameTag(game) { return shared.gameTagHtml(game); }

  // ---------- Galeria ----------
  // ── Meus Decks na versão "Vitrine" (2026-10-07) ──────────────────────────
  // Mesma linguagem da galeria da comunidade: chips de jogo (só os que TÊM
  // deck), cards com a ARTE da capa e "você tem X%" — antes eram retângulos só
  // com nome. A arte chega depois do primeiro paint: o catálogo de cada jogo é
  // carregado só com os ids das capas (ensureCards), e a galeria não espera.
  let meusJogo = "";
  // Capa do card: a que o deck guarda (1ª carta que entrou); sem ela, o
  // comandante/líder; sem ele, a 1ª carta de qualquer zona.
  function capaIdDe(d) {
    if (d.coverCardId) return d.coverCardId;
    for (const z of ["commander", "leader"]) { const e = ((d.zones || {})[z] || [])[0]; if (e) return e.id; }
    const e = allEntries(d)[0];
    return e ? e.entry.id : null;
  }
  // Quanto do deck a coleção cobre, em CARTAS (só precisa do store, não do
  // catálogo — sai na hora). Proxy conta como "não tenho", igual ao painel.
  function pctTenhoDe(d) {
    let tot = 0, tenho = 0;
    allEntries(d).forEach(({ entry }) => {
      const q = entry.qty || 0;
      tot += q;
      if (!entry.px) tenho += Math.min(q, ownedCountOf(d, entry.id));
    });
    return tot ? Math.round((tenho / tot) * 100) : 0;
  }
  function renderGallery() {
    // Sem os do jogo que o controle dos pais escondeu: a contagem dos chips sai daqui.
    const todos = list().filter((d) => !window.TCGEscondidos?.fora(d.game));
    const head = `
      <div class="deck-gal-head">
        <h2 class="dash-section-head">${esc(t("decks.mine"))}</h2>
        <button type="button" class="cta" id="deckNew">${esc(t("decks.new"))}</button>
      </div>`;
    if (!todos.length) {
      el.gallery.innerHTML = head + `<p class="empty-state">${esc(t("decks.emptyMine"))}</p><div id="deckPublished"></div>`;
      renderPublished();
      return;
    }
    const porJogo = new Map();
    todos.forEach((d) => porJogo.set(d.game, (porJogo.get(d.game) || 0) + 1));
    if (meusJogo && !porJogo.has(meusJogo)) meusJogo = "";
    const decks = meusJogo ? todos.filter((d) => d.game === meusJogo) : todos;
    // Chips só quando há mais de um jogo: com um só, filtrar não muda nada.
    const chips = porJogo.size > 1
      ? `<div class="dkc-v-chips" role="group" aria-label="${escA(t("decks.gameWord"))}">` +
        [["", todos.length]].concat([...porJogo.entries()].sort((a, b) => b[1] - a[1])).map(([g, n]) => {
          const on = meusJogo === g;
          return `<button type="button" class="dkc-v-chip${on ? " on" : ""}" data-meus-jogo="${escA(g)}" aria-pressed="${on}"${g ? ` data-game-accent="${escA(g)}"` : ""}>
            ${g ? '<i class="dkc-v-dot" aria-hidden="true"></i>' : ""}<span>${esc(g ? shared.gameLabel(g) : t("decks.allGames"))}</span><b>${esc(String(n))}</b>
          </button>`;
        }).join("") + `</div>`
      : "";
    const IC_PLUS = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    const novo = `<button type="button" class="dkc-v-novo" data-deck-new>${IC_PLUS}<span>${esc(t("decks.new"))}</span></button>`;
    const quando = (ts) => (ts ? new Date(ts).toLocaleDateString(shared.getLocale()) : "");
    const cards = decks.map((d) => {
      const n = totalCards(d);
      const pct = pctTenhoDe(d);
      const capa = capaIdDe(d);
      return `<article class="dkc-v-card dkc-v-mine" data-deck-id="${escA(d.id)}" data-game-accent="${escA(d.game)}">
        <a class="dkc-v-mine-open" href="my-decks?id=${encodeURIComponent(d.id)}">
          <span class="dkc-v-art"${capa ? ` data-capa="${escA(capa)}"` : ""}><span class="dkc-v-art-img deck-noimg"></span></span>
          <span class="dkc-v-body">
            <span class="dkc-v-tags">${gameTag(d.game)}${d.format ? `<span class="dkc-fmt">${esc(t("decks.format." + d.format))}</span>` : ""}${d.publishedId ? `<span class="dkc-v-pub">${esc(t("decks.v.public"))}</span>` : ""}</span>
            <span class="dkc-v-name">${esc(d.name)}</span>
            ${d.updatedAt ? `<span class="dkc-v-by">${esc(t("decks.v.updated", { d: quando(d.updatedAt) }))}</span>` : ""}
            <span class="dkc-v-stats"><span>${esc(t("decks.cardsCount", { n }))}</span></span>
            ${n ? `<span class="dkc-v-prog${pct === 100 ? " is-ok" : ""}"><span class="dkc-v-prog-bar"><i style="width:${pct}%"></i></span><span class="dkc-v-prog-txt">${esc(pct === 100 ? t("decks.completeWord") : t("decks.v.havePct", { pct }))}</span></span>` : ""}
          </span>
        </a>
        <div class="dkc-v-mine-acts">
          <button type="button" class="deck-mini" data-deck-dup="${escA(d.id)}">${esc(t("decks.duplicate"))}</button>
          <button type="button" class="deck-mini danger" data-deck-del="${escA(d.id)}">${esc(t("decks.delete"))}</button>
        </div>
      </article>`;
    }).join("");
    // Com decks na tela, o "Criar novo deck" é o 1º card da grade — o botão
    // do topo só fica no estado vazio (antes eram os dois, um repetindo o outro).
    const headSemBotao = `<div class="deck-gal-head"><h2 class="dash-section-head">${esc(t("decks.mine"))}</h2></div>`;
    el.gallery.innerHTML = headSemBotao + chips + `<div class="dkc-v-grid dkc-v-mine-grid">${novo}${cards}</div>` + `<div id="deckPublished"></div>`;
    renderPublished();
    carregaCapas(decks);
  }
  // Capas depois do paint: um carregamento por JOGO, só com os ids das capas.
  // Galeria redesenhada no meio do caminho (trocou de chip) só recebe o que
  // ainda estiver na tela — o seletor por data-capa acha os spans atuais.
  function carregaCapas(decks) {
    const porJogo = {};
    decks.forEach((d) => { const id = capaIdDe(d); if (id) (porJogo[d.game] = porJogo[d.game] || []).push(id); });
    Object.keys(porJogo).forEach((g) => {
      ensureCards(g, porJogo[g]).then((cat) => {
        el.gallery.querySelectorAll(`.dkc-v-mine[data-game-accent="${g}"] .dkc-v-art[data-capa]`).forEach((art) => {
          const card = cat.byId[art.dataset.capa];
          if (!card || !card.image || art.querySelector("img")) return;
          // Arte recortada com zoom (ver o bloco do topo): 1000, sem thumb.
          art.innerHTML = imgCarta(card.image, { className: "dkc-v-art-img", alt: "", loading: "lazy" });
        });
      }).catch(() => { /* sem catálogo: fica o fundo neutro */ });
    });
  }

  // ── Meus decks PUBLICADOS ────────────────────────────────────────────────
  // Lista as linhas de `shares` do usuário, não os decks locais. Existe porque
  // uma publicação pode ficar ÓRFÃ: antes da policy de UPDATE, republicar criava
  // uma linha nova e o publishedId do deck passava a apontar só pra ela — a
  // anterior seguia pública e sem nenhum botão que a alcançasse. Aqui ela
  // aparece e pode ser despublicada.
  async function renderPublished() {
    const box = document.getElementById("deckPublished");
    if (!box || !(shared.getSession && shared.getSession())) return;
    const rows = await shared.listMyShares("deck");
    if (!rows.length) { box.innerHTML = ""; return; }
    // Marca as publicações que nenhum deck local referencia.
    const ligados = new Set(list().map((d) => d.publishedId).filter(Boolean));
    box.innerHTML = `
      <h2 class="dash-section-head deck-pub-head">${esc(t("decks.publishedMine"))}</h2>
      <p class="deck-hint">${esc(t("decks.publishedMineHint"))}</p>
      <div class="deck-pub-list">` + rows.map((r) => {
        const orfao = !ligados.has(r.id);
        const quando = r.created_at ? new Date(r.created_at).toLocaleDateString(shared.getLocale()) : "";
        return `<div class="deck-pub-row">
          <a class="deck-pub-name" href="decks?s=${encodeURIComponent(r.id)}">${esc(String(r.title || t("decks.untitled")))}</a>
          <span class="deck-pub-meta">${shared.gameTagHtml(shared.normalizeGame(r.game || "pokemon"))}${r.total ? `<span>${esc(t("decks.cardsCount", { n: Number(r.total) }))}</span>` : ""}<span>${esc(quando)}</span></span>
          ${orfao ? `<span class="deck-pub-orphan" title="${escA(t("decks.orphanHint"))}">${esc(t("decks.orphan"))}</span>` : ""}
          <button type="button" class="deck-mini deck-unpub" data-pub-del="${escA(r.id)}">${esc(t("decks.unpublish"))}</button>
        </div>`;
      }).join("") + `</div>`;
    box.querySelectorAll("[data-pub-del]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm(t("decks.confirmUnpublish").replace("{name}", b.closest(".deck-pub-row").querySelector(".deck-pub-name").textContent))) return;
      b.disabled = true;
      const r = await shared.deleteShare(b.dataset.pubDel);
      b.disabled = false;
      if (r && r.ok) {
        // Solta o vínculo do deck local que apontava pra este share.
        list().forEach((d) => { if (d.publishedId === b.dataset.pubDel) { d.publishedId = null; d.publishedAt = null; touch(d); } });
        save();
        renderGallery();
      } else {
        alert(t(r && r.error === "auth" ? "decks.publishAuth" : "decks.unpublishFail"));
      }
    }));
  }

  // ---------------------------------------------------------------------------
  // Export / import de lista em TEXTO.
  //
  // EXPORT (2026-10-02): era um "Copiar lista" que só levava "4 Nome" — quem
  // monta o deck aqui pra vender e leva a lista pra LigaMagic (onde o comprador
  // vê o preço) perdia a EDIÇÃO de cada carta. Virou o modal de Exportar da
  // Coleção (src/export-ui.js) com os formatos de deck do src/export-liga.js:
  // Archidekt/Moxfield com as opções do Archidekt, o cadastro de deck da Liga e
  // a Compra por Lista. Function (não const) e sem tocar em const declarada
  // depois do early-return: o viewer público (decks.html) também exporta.
  // `ordena` = ordem das cartas dentro da zona (a do editor; o viewer manda a
  // do deck publicado).
  // ---------------------------------------------------------------------------
  function abrirExportDeck(deck, byId, ordena) {
    const ex = window.TCGExportLiga, ui = window.TCGExportUI;
    if (!ex || !ui) return;
    const pack = rules.packFor(deck.game, deck.format);
    const chaves = (pack.zones || []).map((z) => z.key);
    // Zona fora do pacote (deck publicado antes de uma mudança de formato) não
    // some: vai no fim, como parte do deck.
    Object.keys(deck.zones || {}).forEach((k) => { if (!chaves.includes(k)) chaves.push(k); });
    const zonas = chaves.map((k) => {
      const z = (pack.zones || []).find((x) => x.key === k) || {};
      const lista = deck.zones[k] || [];
      const rotulo = t("decks.zone." + k);
      return { key: k, rotulo: rotulo === "decks.zone." + k ? k : rotulo, scratch: !!z.scratch, entries: ordena ? ordena(lista) : lista };
    }).filter((z) => z.entries.length);
    // Contagem do rodapé: Liga (deck e Compra por Lista) deixa o rascunho de
    // fora, e o rodapé diz isso quando há rascunho — senão o número não bate
    // com o do editor e parece que faltou carta.
    const soma = (zs) => zs.reduce((s, z) => s + z.entries.reduce((a, e) => a + (e.qty || 0), 0), 0);
    const temRascunho = zonas.some((z) => z.scratch);
    const escopo = (formato) => {
      const semRascunho = formato === "liga" || formato === "ligaDeck";
      if (semRascunho && temRascunho) return t("decks.exportScopePlayed", { n: soma(zonas.filter((z) => !z.scratch)) });
      return t("decks.exportScope", { n: soma(zonas) });
    };
    const op = (key, padrao, depende) => ({ key, rotulo: t("decks.exportOpt." + key), padrao, depende });
    ui.abrir({
      titulo: t("decks.exportTitle"),
      jogos: zonas.length ? [deck.game] : [],
      // Archidekt/Moxfield e o deck da Liga são formatos do Magic (sigla e
      // número de colecionador do Scryfall). Nos outros jogos, o texto de
      // sempre; a Compra por Lista vale pra todos (a Liga tem um site por jogo).
      formatos: deck.game === "magic" ? ["archidekt", "ligaDeck", "liga"] : ["texto", "liga"],
      opcoes: { archidekt: [op("x", true), op("set", true), op("num", true, "set"), op("foil", true), op("cat", true)] },
      texto: (formato, _jogo, marcadas) => ex.exportarDeck(formato, zonas, byId, deck.game, marcadas),
      escopo: (_n, formato) => escopo(formato),
      arquivo: String(deck.name || "").normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "deck",
      vazio: t("decks.exportEmpty")
    });
  }

  // IMPORT: lê o "4 Nome" de sempre e os dialetos que o export acima produz
  // (Archidekt, Moxfield, LigaMagic) — a linha em si é do lerLinhaDeck (puro,
  // com teste). O cabeçalho de zona é reconhecido pelo rótulo traduzido e pelos
  // nomes em inglês dos outros sites; a CATEGORIA do Archidekt
  // ("[Commander{top}]", "[Sideboard]") também leva a carta pra zona certa.
  // O que não casa vira carta (lista sem cabeçalho continua funcionando).
  const ZONA_EN = { commander: "commander", sideboard: "side", "side deck": "side", side: "side", maybeboard: "maybe", maybe: "maybe", deck: "main", main: "main", mainboard: "main", "main deck": "main", leader: "leader", "extra deck": "extra", "egg deck": "egg" };
  function zonaDaCategoria(categorias, tem) {
    for (const c of categorias) {
      const base = norm(c.replace(/\{[^}]*\}/g, "").trim());
      const z = /\{top\}/i.test(c) ? "commander" : ZONA_EN[base];
      if (z && tem(z)) return z;
    }
    return "";
  }
  function parseDeckText(text, pack) {
    const tem = (k) => (pack.zones || []).some((z) => z.key === k);
    const zoneByLabel = {};
    Object.keys(ZONA_EN).forEach((k) => { if (tem(ZONA_EN[k])) zoneByLabel[k] = ZONA_EN[k]; });
    (pack.zones || []).forEach((z) => { zoneByLabel[norm(t("decks.zone." + z.key))] = z.key; });
    const first = (pack.zones && pack.zones[0] && pack.zones[0].key) || "main";
    const ler = window.TCGExportLiga && window.TCGExportLiga.lerLinhaDeck;
    let zone = first;
    const rows = [];
    String(text || "").split(/\r?\n/).forEach((raw) => {
      const line = raw.trim();
      const asZone = zoneByLabel[norm(line.replace(/[:\-–—]+$/, "").trim())];
      if (asZone) { zone = asZone; return; }
      const r = ler ? ler(line) : null;
      if (!r) return;
      rows.push(Object.assign(r, { zone: zonaDaCategoria(r.categorias, tem) || zone }));
    });
    return rows;
  }

  // Casa as linhas com o índice do jogo (nome exato, sem acento/caixa). Devolve
  // o que casou e o que não achou — a lista de "não encontradas" é mostrada, não
  // engolida: importar 58 de 60 em silêncio seria pior que falhar.
  async function importText(deck, text) {
    const pack = packOf(deck);
    const rows = parseDeckText(text, pack);
    if (!rows.length) return { added: 0, missing: [] };
    const index = await searchIndexFor(deck.game);
    // Nome -> TODAS as impressões. Carta de duas faces entra também pela face
    // da frente: MTGA e muita lista mandam só ela.
    const porNome = new Map();
    const poe = (k, e) => { if (!porNome.has(k)) porNome.set(k, []); porNome.get(k).push(e); };
    index.forEach((e) => {
      const k = norm(e.n);
      poe(k, e);
      const frente = k.split(" // ")[0];
      if (frente !== k) poe(frente, e);
    });
    // Impressão EXATA no Magic: o id é mtg-<sigla>-<número>, então a sigla (e o
    // número, quando vier) escolhem a edição entre as impressões do nome. Sem
    // casar, vale a primeira impressão do nome, como sempre foi.
    const achar = (r) => {
      const lista = porNome.get(norm(r.bruto)) || porNome.get(norm(r.nome));
      if (!lista) return null;
      if (deck.game === "magic" && r.sigla) {
        const daEdicao = lista.filter((e) => String(e.i).startsWith(`mtg-${r.sigla}-`));
        const num = String(r.numero || "").toLowerCase();
        return (num && daEdicao.find((e) => String(e.u || "").toLowerCase() === num)) || daEdicao[0] || lista[0];
      }
      return lista[0];
    };
    const hits = [], missing = [];
    rows.forEach((r) => {
      const e = achar(r);
      if (e) hits.push({ zone: r.zone, qty: r.qtd, id: e.i, acabamento: r.acabamento });
      else missing.push(r.nome);
    });
    if (hits.length) {
      cat = await ensureCards(deck.game, hits.map((h) => h.id));
      hits.forEach((h) => {
        const card = cat.byId[h.id];
        if (!card) return;
        // A zona do texto só vale se a carta couber nela (líder não vai pro deck).
        const ok = rules.zonesForCard(pack, card);
        const zone = ok.includes(h.zone) ? h.zone : rules.zoneForCard(pack, card);
        if (!zone) return;
        addCard(deck, zone, card, h.qty);
        // *F* / *E* da lista: vira a variante da entrada (é ela que dá o preço
        // foil e volta como *F* no export), se a impressão tiver esse acabamento.
        const v = h.acabamento && (card.variants || []).find((x) => (h.acabamento === "etched" ? /etched/i : /foil/i).test(x));
        const entrada = v && (deck.zones[zone] || []).find((x) => x.id === card.id);
        if (entrada) { entrada.variant = v; touch(deck); }
      });
    }
    return { added: hits.length, missing };
  }

  function openImportModal() {
    const wrap = document.createElement("div");
    wrap.className = "deck-modal";
    wrap.innerHTML = `
      <div class="deck-modal-box" role="dialog" aria-modal="true" aria-label="${escA(t("decks.import"))}">
        <h2>${esc(t("decks.import"))}</h2>
        <p class="deck-modal-hint">${esc(t("decks.importHint"))}</p>
        <textarea id="deckImportText" class="deck-import-area" rows="12" placeholder="4 Charizard&#10;2 Blastoise"></textarea>
        <p id="deckImportMsg" class="deck-modal-hint"></p>
        <div class="deck-modal-foot">
          <button type="button" class="deck-mini" data-deck-cancel>${esc(t("decks.cancel"))}</button>
          <button type="button" class="cta" data-import-go>${esc(t("decks.importGo"))}</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    document.body.classList.add("preview-open"); // trava a rolagem do fundo (body+html)
    // Escape fecha, como nas outras janelas; no app, é também o "voltar" do Android.
    const fechar = () => { wrap.remove(); document.body.classList.remove("preview-open"); document.removeEventListener("keydown", noEsc); };
    const noEsc = (ev) => { if (ev.key === "Escape") fechar(); };
    document.addEventListener("keydown", noEsc);
    wrap.addEventListener("click", async (ev) => {
      if (ev.target === wrap || ev.target.closest("[data-deck-cancel]")) { fechar(); return; }
      if (!ev.target.closest("[data-import-go]")) return;
      const msg = wrap.querySelector("#deckImportMsg");
      msg.textContent = t("decks.loading");
      try {
        const res = await importText(current, wrap.querySelector("#deckImportText").value);
        if (!res.added && !res.missing.length) { msg.textContent = t("decks.importEmpty"); return; }
        fechar();
        renderEditor();
        if (res.missing.length) {
          alert(t("decks.importMissing", { n: res.missing.length }) + "\n\n" + res.missing.slice(0, 20).join("\n"));
        }
      } catch (e) { msg.textContent = t("decks.loadError"); }
    });
    setTimeout(() => { const a = wrap.querySelector("#deckImportText"); if (a) a.focus(); }, 0);
  }

  // ---------- Modal: novo deck (jogo -> formato, quando o jogo tem mais de um) ----------
  function openNewDeckModal() {
    const wrap = document.createElement("div");
    wrap.className = "deck-modal";
    document.body.appendChild(wrap);
    document.body.classList.add("preview-open"); // trava a rolagem do fundo (body+html)

    function stepGame() {
      // data-pick-game (e não data-game): o <html> carrega data-game com o jogo
      // da SESSÃO, então um closest("[data-game]") casaria com ele e qualquer
      // clique no modal viraria "escolheu o jogo da sessão".
      const games = shared.GAME_SLUGS.map((g) =>
        `<button type="button" class="deck-game-pick" data-pick-game="${escA(g)}">${gameTag(g)}</button>`).join("");
      wrap.innerHTML = `
        <div class="deck-modal-box" role="dialog" aria-modal="true" aria-label="${escA(t("decks.new"))}">
          <h2>${esc(t("decks.pickGame"))}</h2>
          <div class="deck-game-list">${games}</div>
          <button type="button" class="deck-mini" data-deck-cancel>${esc(t("decks.cancel"))}</button>
        </div>`;
    }
    function stepFormat(game, formats) {
      const opts = formats.map((f) =>
        `<button type="button" class="deck-game-pick" data-format="${escA(f)}">${esc(t("decks.format." + f))}</button>`).join("");
      wrap.innerHTML = `
        <div class="deck-modal-box" role="dialog" aria-modal="true" aria-label="${escA(t("decks.new"))}">
          <h2>${esc(t("decks.pickFormat", { deckGame: shared.gameLabel(game) }))}</h2>
          <div class="deck-game-list">${opts}</div>
          <button type="button" class="deck-mini" data-deck-cancel>${esc(t("decks.cancel"))}</button>
        </div>`;
    }
    const fechar = () => { wrap.remove(); document.body.classList.remove("preview-open"); document.removeEventListener("keydown", noEsc); };
    const noEsc = (ev) => { if (ev.key === "Escape") fechar(); };
    document.addEventListener("keydown", noEsc);
    function go(game, format) {
      const deck = createDeck(game, format, "");
      fechar();
      location.href = `my-decks?id=${encodeURIComponent(deck.id)}`;
    }

    let chosenGame = null;
    stepGame();
    wrap.addEventListener("click", (ev) => {
      if (ev.target === wrap || ev.target.closest("[data-deck-cancel]")) { fechar(); return; }
      const g = ev.target.closest("[data-pick-game]");
      if (g) {
        chosenGame = g.dataset.pickGame;
        const formats = rules.formatsOf(chosenGame);
        // Jogo de formato único pula o passo — sem clique à toa.
        if (formats.length > 1) stepFormat(chosenGame, formats);
        else go(chosenGame, formats[0] || null);
        return;
      }
      const f = ev.target.closest("[data-format]");
      if (f && chosenGame) go(chosenGame, f.dataset.format);
    });
  }

  // ---------- Editor ----------
  let current = null;      // deck aberto
  let cat = null;          // { cards, byId } do jogo do deck
  let query = "";
  // Aba ativa no MOBILE ("deck" | "find" | "stats"). No desktop as 3 áreas
  // aparecem juntas e o CSS ignora isto.
  let mobTab = "deck";

  async function openEditor(deck) {
    current = deck;
    show("editor");
    el.editor.innerHTML = `<p class="empty-state">${esc(t("decks.loading"))}</p>`;
    try {
      // loadFxRates é OBRIGATÓRIO antes de calcular valor: sem as taxas,
      // convertMoney devolve null e cardValue cai pra 0 — o painel inteiro
      // sairia zerado mesmo com preço no catálogo.
      // Só as cartas DESTE deck: abrir um deck de 60 não pode baixar 46k.
      const [c] = await Promise.all([ensureCards(deck.game, deckCardIds(deck)), shared.loadFxRates()]);
      cat = c;
    } catch (e) {
      el.editor.innerHTML = `<p class="empty-state">${esc(t("decks.loadError"))}</p>`;
      return;
    }
    renderEditor();
    // ?card=<id>: reabre o popup (ver collection.js). Aqui o catálogo é o do
    // DECK aberto, então id de fora dele é no-op — que é o certo: um link de
    // deck compartilhado não deve sair do deck.
    cardPreview.openFromUrl();
  }

  function issueText(iss) {
    const v = iss.vals || {};
    const zone = v.zone ? t("decks.zone." + v.zone) : "";
    const what = v.what ? t("decks.limit." + v.what) : "";
    return t("decks.issue." + iss.code)
      .replace("{zone}", zone).replace("{what}", what).replace("{n}", v.n).replace("{min}", v.min)
      .replace("{max}", v.max).replace("{name}", v.name || "").replace("{qty}", v.qty)
      .replace("{list}", v.list || "");
  }

  // ---------------------------------------------------------------------------
  // View: layout (grade/lista/pilha), agrupamento e ordenação. Preferência é do
  // USUÁRIO, não do deck — vale pra todos, então vive na própria chave.
  // ---------------------------------------------------------------------------
  const VIEW_KEY = "tcg-collector-deck-view-v1";
  const SORTS = ["cost", "set", "nameAsc", "nameDesc", "priceAsc", "priceDesc"];
  const GROUPS = ["none", "type", "cost", "color", "rarity"];
  const LAYOUTS = ["grid", "list", "stack"];
  // Padrão: GRADE, sem agrupamento, por custo — deck se lê pela arte, não por
  // uma lista de nomes. Quem já escolheu outra coisa mantém a sua (só entra
  // aqui quando não há preferência salva).
  const VIEW_DEFAULT = { layout: "grid", group: "type", sort: "cost" };
  let view = (function readView() {
    try {
      const v = JSON.parse(localStorage.getItem(VIEW_KEY) || "null") || {};
      return {
        layout: LAYOUTS.includes(v.layout) ? v.layout : VIEW_DEFAULT.layout,
        group: GROUPS.includes(v.group) ? v.group : VIEW_DEFAULT.group,
        sort: SORTS.includes(v.sort) ? v.sort : VIEW_DEFAULT.sort
      };
    } catch (e) { return Object.assign({}, VIEW_DEFAULT); }
  })();
  function saveView() { try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch (e) { /* ignora */ } }

  // Preço unitário da entrada (usado por "Preço: menor/maior" e pela linha).
  function unitPrice(deck, entry) {
    const card = cat.byId[entry.id];
    if (!card) return 0;
    const prices = pricesFor(deck.game);
    return (shared.cardValue(card, entry.variant || shared.defaultVariant(card), prices) || {}).value || 0;
  }

  function sortEntries(deck, entries) {
    const c = (e) => cat.byId[e.id] || {};
    const num = (e) => { const m = String(c(e).number || "").match(/\d+/); return m ? Number(m[0]) : 1e9; };
    const cost = (e) => { const v = Number(c(e).cost); return Number.isFinite(v) ? v : 1e9; };
    const name = (e) => String(c(e).name || e.id);
    const arr = entries.slice();
    const byName = (a, b) => name(a).localeCompare(name(b), shared.getLocale ? shared.getLocale() : "pt-BR");
    switch (view.sort) {
      // Desempate por nome em todos: ordem estável e previsível entre re-renders.
      case "set": arr.sort((a, b) => String(c(a).setId || "").localeCompare(String(c(b).setId || "")) || (num(a) - num(b)) || byName(a, b)); break;
      case "nameAsc": arr.sort(byName); break;
      case "nameDesc": arr.sort((a, b) => byName(b, a)); break;
      case "priceAsc": arr.sort((a, b) => unitPrice(deck, a) - unitPrice(deck, b) || byName(a, b)); break;
      case "priceDesc": arr.sort((a, b) => unitPrice(deck, b) - unitPrice(deck, a) || byName(a, b)); break;
      default: arr.sort((a, b) => cost(a) - cost(b) || byName(a, b)); break;
    }
    return arr;
  }

  // Chave de agrupamento. Devolve "" quando o jogo não tem o dado (ex.: custo no
  // Pokémon) — aí o grupo vira "Sem categoria" em vez de sumir com a carta.
  function groupKeyOf(deck, entry) {
    const card = cat.byId[entry.id] || {};
    const pack = packOf(deck);
    // TIPO principal, não a type_line crua: no Magic ela traz os subtipos
    // ("Artifact Creature — Golem"), então cada criatura virava um grupo só
    // dela. O rótulo já vem traduzido e serve de chave (é único por tipo).
    if (view.group === "type") return shared.cardTypeGroup(deck.game, card).label;
    if (view.group === "cost") return card.cost == null || card.cost === "" ? "" : String(card.cost);
    if (view.group === "color") return pack.dist ? String(card[pack.dist] || "") : "";
    if (view.group === "rarity") return String(card.rarity || "");
    return "";
  }
  function groupEntries(deck, entries) {
    if (view.group === "none") return [{ label: null, entries: entries }];
    const map = new Map();
    entries.forEach((e) => {
      const k = groupKeyOf(deck, e);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(e);
    });
    // Ordem dos grupos: o MAIOR primeiro (soma de cópias, não de linhas). Num
    // deck de Lorcana os 52 personagens são o assunto principal e ficavam
    // embaixo de "Action 4" só porque A vem antes de C no alfabeto — obrigando a
    // rolar pra ver o miolo do deck. Empate desempata por nome, e os grupos sem
    // valor ("") vão sempre pro fim.
    const total = (list) => list.reduce((s, e) => s + (e.qty || 0), 0);
    return [...map.entries()]
      .sort((a, b) => {
        if (a[0] === "") return 1;
        if (b[0] === "") return -1;
        return total(b[1]) - total(a[1])
          || String(a[0]).localeCompare(String(b[0]), undefined, { numeric: true });
      })
      .map(([k, list]) => ({ label: k === "" ? t("decks.groupNone") : prettyLabel(k), entries: list }));
  }

  // Menu "View": layout + agrupar + ordenar. <details> nativo — abre/fecha e
  // fecha no Esc sem JS, e é acessível por teclado de graça.
  const LAYOUT_ICON = {
    grid: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg>',
    list: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
    stack: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/></svg>'
  };
  function viewMenuHtml() {
    const layouts = LAYOUTS.map((l) =>
      `<button type="button" class="deck-lay${view.layout === l ? " on" : ""}" data-layout="${escA(l)}" aria-pressed="${view.layout === l}" title="${escA(t("decks.layout." + l))}" aria-label="${escA(t("decks.layout." + l))}">${LAYOUT_ICON[l]}</button>`).join("");
    const opts = (name, values, cur) => values.map((v) =>
      `<option value="${escA(v)}"${v === cur ? " selected" : ""}>${esc(t("decks." + name + "." + v))}</option>`).join("");
    return `<details class="deck-view">
      <summary class="deck-mini">${esc(t("decks.view"))} <span aria-hidden="true">▾</span></summary>
      <div class="deck-view-panel">
        <label class="deck-view-lbl">${esc(t("decks.layoutLabel"))}</label>
        <div class="deck-lay-row">${layouts}</div>
        <label class="deck-view-lbl" for="deckGroupBy">${esc(t("decks.groupBy"))}</label>
        <select id="deckGroupBy" class="deck-view-sel">${opts("group", GROUPS, view.group)}</select>
        <label class="deck-view-lbl" for="deckSortBy">${esc(t("decks.sortBy"))}</label>
        <select id="deckSortBy" class="deck-view-sel">${opts("sort", SORTS, view.sort)}</select>
      </div>
    </details>`;
  }

  function renderEditor() {
    const deck = current;
    const pack = packOf(deck);
    const viewOpenEl = el.editor.querySelector(".deck-view");
    const viewWasOpen = !!(viewOpenEl && viewOpenEl.open);
    const val = computeValue(deck, cat.byId);
    const issues = rules.validate(deck, cat.byId);
    const an = rules.analyze(deck, cat.byId);

    // PROXY (`px` na entrada): "vou jogar esta com proxy". Serve pra montar o
    // deck inteiro e enxergar o que ainda falta comprar de verdade — o selo de
    // posse diz o que você TEM, o proxy diz o que você decidiu não comprar
    // agora. Some do cálculo de "falta" no painel de valor.
    const proxyBtn = (e) => `<button type="button" class="deck-mini deck-proxy${e.px ? " on" : ""}" data-proxy aria-pressed="${!!e.px}" title="${escA(t(e.px ? "decks.proxyOff" : "decks.proxyOn"))}" aria-label="${escA(t(e.px ? "decks.proxyOff" : "decks.proxyOn"))}">P</button>`;

    // Selo de posse — compartilhado pelos 3 layouts.
    const ownBadge = (e) => {
      if (e.px) return `<span class="deck-own proxy">${esc(t("decks.proxyTag"))}</span>`;
      const have = ownedCountOf(deck, e.id);
      return have >= (e.qty || 0)
        ? `<span class="deck-own ok">${esc(t("decks.ownHave"))}</span>`
        : have > 0
          ? `<span class="deck-own part">${esc(t("decks.ownPartial").replace("{n}", String(have)))}</span>`
          : `<span class="deck-own no">${esc(t("decks.ownNone"))}</span>`;
    };
    const imgOf = (card) => (card && card.image)
      ? imgMini(card.image, { alt: "", loading: "lazy" }, SZ_CARTA_PILHA, 200)
      : `<span class="deck-noimg"></span>`;

    function entriesHtml(zoneKey, list) {
      if (view.layout === "grid" || view.layout === "stack") {
        // Pilha (versão "Vitrine"): coluna de cartas sobrepostas. tabindex
        // porque no dedo não há hover: tocar a faixa FOCA a carta, que vem pra
        // frente com os botões −/P/+ à vista.
        const pilha = view.layout === "stack";
        const cls = pilha ? "deck-pile dkc-v-pile" : "deck-tiles";
        return `<div class="${cls}">` + list.map((e) => {
          const card = cat.byId[e.id];
          return `<div class="deck-tile${e.px ? " is-proxy" : ""}" data-zone="${escA(zoneKey)}" data-card="${escA(e.id)}" title="${escA((card && card.name) || e.id)}"${pilha ? ' tabindex="0"' : ""}>
            <span class="deck-tile-img">${imgOf(card)}</span>
            <span class="deck-tile-qty">${esc(String(e.qty))}×</span>
            ${e.px ? `<span class="deck-tile-proxy">${esc(t("decks.proxyTag"))}</span>` : ""}
            <span class="deck-tile-btns">
              <button type="button" class="deck-mini" data-dec>−</button>
              ${proxyBtn(e)}
              <button type="button" class="deck-mini" data-inc>+</button>
            </span>
          </div>`;
        }).join("") + `</div>`;
      }
      return `<ul class="deck-list">` + list.map((e) => {
        const card = cat.byId[e.id];
        // Preço unitário na linha (padrão Dreamborn): quem monta já vê o custo
        // de cada escolha sem abrir o card.
        const unit = card ? ((shared.cardValue(card, shared.defaultVariant(card), pricesFor(deck.game)) || {}).value || 0) : 0;
        return `<li class="deck-row${e.px ? " is-proxy" : ""}" data-zone="${escA(zoneKey)}" data-card="${escA(e.id)}">
          <span class="deck-qty">${esc(String(e.qty))}×</span>
          <span class="deck-row-name">${esc((card && card.name) || e.id)}</span>
          ${unit > 0 ? `<span class="dkc-row-price">${esc(money(unit))}</span>` : ""}
          ${ownBadge(e)}
          <span class="deck-row-btns">
            <button type="button" class="deck-mini" data-dec>−</button>
            ${proxyBtn(e)}
            <button type="button" class="deck-mini" data-inc>+</button>
          </span>
        </li>`;
      }).join("") + `</ul>`;
    }

    const zonesHtml = (pack.zones || []).map((z) => {
      const entries = deck.zones[z.key] || [];
      const n = rules.countIn(deck, z.key);
      const limit = z.max ? `${n}/${z.max}` : (z.min ? `${n}/${z.min}` : String(n));
      let body;
      if (!entries.length) {
        body = `<ul class="deck-list"><li class="deck-empty">${esc(t("decks.zoneEmpty"))}</li></ul>`;
      } else {
        // Ordena DENTRO de cada grupo: agrupar antes tornaria a ordenação
        // global inútil (os grupos já separam).
        const grupos = groupEntries(deck, entries).map((g) => ({
          g, inner: entriesHtml(z.key, sortEntries(deck, g.entries)),
          qty: g.entries.reduce((s, e) => s + (e.qty || 0), 0)
        }));
        // Pilha: cada grupo vira uma COLUNA, como no deck publicado; nos outros
        // layouts os grupos seguem um embaixo do outro.
        body = view.layout === "stack"
          ? `<div class="dkc-v-stacks">` + grupos.map(({ g, inner, qty }) => `<div class="dkc-v-stack">
              ${g.label == null ? "" : `<h4 class="dkc-v-stack-h"><span>${esc(g.label)}</span><span class="deck-cat-n">${esc(String(qty))}</span></h4>`}${inner}
            </div>`).join("") + `</div>`
          : grupos.map(({ g, inner, qty }) => (g.label == null ? inner
            : `<div class="deck-group"><h4>${esc(g.label)} <span>${esc(String(qty))}</span></h4>${inner}</div>`)).join("");
      }
      return `<section class="deck-zone">
        <h3>${esc(t("decks.zone." + z.key))} <span class="deck-zone-n">${esc(limit)}</span></h3>
        ${body}
      </section>`;
    }).join("");

    const issuesHtml = issues.length
      ? `<ul class="deck-issues">` + issues.map((i) => `<li>${esc(issueText(i))}</li>`).join("") + `</ul>`
      : `<p class="deck-legal">${esc(pack.free ? t("decks.freeMode") : t("decks.legal"))}</p>`;

    // ── Banner da versão "Vitrine" (2026-10-07) ──────────────────────────
    // O mesmo do deck publicado: arte da capa no fundo, a carta ao lado, o
    // NOME editável no lugar do título, o veredito das regras, os três números
    // (valor | você já tem | falta comprar) e as ações. Antes era uma linha de
    // botões e o valor ficava na lateral, depois da busca.
    const capaId = capaIdDe(deck);
    const capaImg = (capaId && cat.byId[capaId] && cat.byId[capaId].image) || "";
    const pctTenho = pctTenhoDe(deck);
    const IC_HAND = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="9" height="13" rx="1.5" transform="rotate(-10 7.5 12.5)"/><rect x="12" y="5" width="9" height="13" rx="1.5" transform="rotate(8 16.5 11.5)"/></svg>';
    const IC_CART = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H7"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>';
    const IC_OK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
    const IC_WARN = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4 2.5 20h19Z"/><path d="M12 10v4M12 17.2v.1"/></svg>';
    const nTotal = totalCards(deck);
    const veredito = issues.length
      ? `<p class="dkc-v-legal is-bad">${IC_WARN}<span>${esc(t("decks.v.issuesN", { n: issues.length }))}</span></p>`
      : `<p class="dkc-v-legal">${IC_OK}<span>${esc(pack.free ? t("decks.freeMode") : t("decks.legal"))}</span></p>`;
    el.editor.innerHTML = `
      <section class="dkc-v-banner dkc-v-ed" data-game-accent="${escA(deck.game)}">
        ${capaImg ? imgDecor(capaImg, { className: "dkc-v-banner-bg", alt: "" }) : ""}
        <div class="dkc-v-banner-in">
          <a href="my-decks" class="dkc-v-back">${esc(t("decks.backList"))}</a>
          <div class="dkc-v-banner-grid">
            ${capaImg ? `<span class="dkc-v-banner-card">${imgMini(capaImg, { alt: "" }, SZ_CAPA_BANNER, 184)}</span>` : ""}
            <div class="dkc-v-banner-txt">
              <div class="dkc-view-meta">
                ${gameTag(deck.game)}
                ${pack.format ? `<span class="dkc-meta-item">${esc(t("decks.format." + pack.format))}</span>` : ""}
                <span class="dkc-meta-item">${esc(t("decks.cardsCount", { n: nTotal }))}</span>
                ${an.avgCost != null ? `<span class="dkc-meta-item">${esc(t("decks.avgCost"))}: ${esc(String(an.avgCost))}</span>` : ""}
              </div>
              <input id="deckName" class="dkc-v-title dkc-v-name-input" value="${escA(deck.name)}" aria-label="${escA(t("decks.nameLabel"))}">
              ${veredito}
              <div class="dkc-v-kpis">
                <div class="dkc-v-kpi"><span>${esc(t("decks.valueTotal"))}</span><strong>${esc(money(val.total))}</strong></div>
                <div class="dkc-v-kpi"><span>${esc(t("decks.v.youHave"))}</span><strong class="have">${esc(String(pctTenho))}%</strong><small>${esc(money(val.have))}</small></div>
                <div class="dkc-v-kpi"><span>${esc(t("decks.valueMissing"))}</span><strong class="miss">${esc(money(val.missing))}</strong><small>${esc(t("decks.missingCount").replace("{n}", String(val.missingCards)))}${val.proxyCards ? " · " + esc(t("decks.proxyCount").replace("{n}", String(val.proxyCards))) : ""}</small></div>
              </div>
              <div class="dkc-v-acts">
                <button type="button" class="cta" data-deck-publish>${esc(t(deck.publishedId ? "decks.savePublic" : "decks.publish"))}</button>
                ${deck.publishedId ? `<button type="button" class="deck-mini deck-unpub" data-deck-unpublish>${esc(t("decks.unpublish"))}</button>` : ""}
                <button type="button" class="deck-mini" data-deck-goldfish>${IC_HAND}<span>${esc(t("decks.goldfish"))}</span></button>
                ${val.missing > 0 ? `<button type="button" class="deck-mini" data-deck-export-missing>${IC_CART}<span>${esc(t("decks.v.exportMissing"))}</span></button>` : ""}
                <button type="button" class="deck-mini" data-deck-export>${esc(t("decks.exportList"))}</button>
                <button type="button" class="deck-mini" data-deck-import>${esc(t("decks.import"))}</button>
              </div>
            </div>
          </div>
        </div>
      </section>
      ${issues.length ? issuesHtml : ""}
      <div class="dkc-v-toolbar dkc-v-ed-bar">
        ${viewMenuHtml()}
        <span class="dkc-v-toolbar-lbl">${esc(t("decks.layout." + view.layout))}</span>
      </div>
      <!-- Abas SÓ no mobile (CSS esconde no desktop, onde as 2 colunas cabem):
           sem elas, a busca fica embaixo do deck inteiro e cada carta
           adicionada exige rolar até o fim e voltar. -->
      <div class="deck-tabs" role="tablist">
        <button type="button" class="deck-tab" data-tab="deck" role="tab" aria-selected="${mobTab === "deck"}">${esc(t("decks.tab.deck"))}</button>
        <button type="button" class="deck-tab" data-tab="find" role="tab" aria-selected="${mobTab === "find"}">${esc(t("decks.tab.find"))}</button>
        <button type="button" class="deck-tab" data-tab="stats" role="tab" aria-selected="${mobTab === "stats"}">${esc(t("decks.tab.stats"))}</button>
      </div>
      <div class="deck-ed-cols" data-mobtab="${escA(mobTab)}">
        <!-- ESQUERDA: só as cartas do deck. -->
        <div class="deck-ed-left">
          ${zonesHtml}
        </div>
        <!-- DIREITA: busca + números do deck (valor e análise). -->
        <div class="deck-ed-right">
          <div class="deck-find">
            <h3>${esc(t("decks.addCards"))}</h3>
            <input id="deckSearch" class="deck-search" type="search" placeholder="${escA(t("decks.searchPlaceholder", { deckGame: shared.gameLabel(deck.game) }))}" value="${escA(query)}">
            <div id="deckFacets">${facetsHtml(deck.game)}</div>
            <div id="deckResults" class="deck-results"></div>
          </div>
          <div class="deck-stats">
          ${(an.curve || an.dist || an.rarity || an.pips) ? `<section class="deck-analysis">
            <h3>${esc(t("decks.analysis"))}${an.avgCost != null ? ` <span class="deck-avg">${esc(t("decks.avgCost"))}: ${esc(String(an.avgCost))}</span>` : ""}</h3>
            ${curveHtml(an.curve)}
            ${pipsHtml(an.pips)}
            ${barsHtml(t("decks.dist"), an.dist, true)}
            ${barsHtml(t("decks.rarity"), an.rarity)}
          </section>` : ""}
          </div>
        </div>
      </div>`;

    // O editor re-renderiza inteiro a cada ajuste; sem isto o painel de View
    // fecharia sozinho ao trocar "agrupar por" — ninguém consegue mexer em dois
    // controles seguidos.
    if (viewWasOpen) { const d = el.editor.querySelector(".deck-view"); if (d) d.open = true; }

    renderResults();
    const nameInput = document.getElementById("deckName");
    nameInput.addEventListener("input", () => { deck.name = nameInput.value.trim() || t("decks.untitled"); touch(deck); });
    const search = document.getElementById("deckSearch");
    let timer = null;
    search.addEventListener("input", () => {
      query = search.value;
      clearTimeout(timer);
      timer = setTimeout(renderResults, 180); // debounce: catálogo grande
    });
  }

  // Normaliza pra busca (sem acento/caixa) — o índice guarda o nome cru.
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

  // ---------------------------------------------------------------------------
  // Índice de PREFIXO (3 letras -> cartas). Varrer o índice inteiro a cada tecla
  // custava ~2,5s no Magic (97k) no desktop e bem mais no celular. Aqui o custo
  // é pago UMA vez por jogo e cada busca vira uma consulta a um Map.
  // ---------------------------------------------------------------------------
  const PREFIX_LEN = 3;
  const prefixCache = {};
  function buildPrefix(game, index) {
    if (prefixCache[game]) return prefixCache[game];
    const map = new Map();
    index.forEach((e) => {
      // Indexa por PALAVRA: "Ariel - Spectacular Singer" entra em ari/spe/sin,
      // então buscar "singer" acha sem varrer tudo.
      const seen = new Set();
      norm(e.n).split(/[^a-z0-9]+/).forEach((w) => {
        if (w.length < PREFIX_LEN) return;
        const p = w.slice(0, PREFIX_LEN);
        if (seen.has(p)) return;
        seen.add(p);
        let arr = map.get(p);
        if (!arr) { arr = []; map.set(p, arr); }
        arr.push(e);
      });
    });
    prefixCache[game] = map;
    return map;
  }
  // Universo a percorrer: o menor balde entre os termos. Termo com menos de 3
  // letras (ou sem balde) cai no índice inteiro — correção acima de velocidade.
  function prefixCandidates(game, index, terms) {
    const map = buildPrefix(game, index);
    let melhor = null;
    for (const tm of terms) {
      // Termo que começa com dígito é NÚMERO de carta ("009", "9/94", "058"),
      // não nome: o balde de prefixo é dos nomes e não o teria — devolvia vazio
      // pra "pikachu 058/102" mesmo com a carta no índice.
      if (tm.length < PREFIX_LEN || /^\d/.test(tm)) continue;
      const arr = map.get(tm.slice(0, PREFIX_LEN));
      if (!arr) return [];                       // nenhum nome começa assim
      if (!melhor || arr.length < melhor.length) melhor = arr;
    }
    return melhor || index;
  }

  // ---------------------------------------------------------------------------
  // Filtros por faceta. As opções saem do PRÓPRIO índice do jogo (não de uma
  // lista fixa): jogo sem custo não ganha filtro de custo, e nenhum jogo precisa
  // ser cadastrado à mão. Chaves do índice: k=cor, c=custo, t=tipo, r=raridade.
  // ---------------------------------------------------------------------------
  let facetSel = { k: "", c: "", t: "", r: "" };
  const facetOptsCache = {};
  function facetOptions(game, index) {
    if (facetOptsCache[game]) return facetOptsCache[game];
    const uniq = { k: new Set(), c: new Set(), t: new Set(), r: new Set() };
    index.forEach((e) => {
      rules.multi(e.k).forEach((v) => uniq.k.add(v));            // "Amber/Steel" -> 2 cores
      if (e.c != null && e.c !== "") uniq.c.add(String(e.c));
      // TIPO: no Magic o campo é a type_line inteira, então a lista crua virava
      // CENTENAS de opções ("Artifact // Artifact Creature — Golem"). O balde do
      // shared.js devolve o tipo de verdade (Criatura, Feitiço…).
      if (e.t) uniq.t.add(typeFacetValue(game, e.t));
      if (e.r) uniq.r.add(String(e.r));
    });
    const opts = {
      k: [...uniq.k].sort(),
      c: [...uniq.c].sort((a, b) => Number(a) - Number(b)),
      t: [...uniq.t].sort(),
      r: [...uniq.r].sort()
    };
    // Faceta com um valor só não filtra nada — não vira UI.
    Object.keys(opts).forEach((k) => { if (opts[k].length < 2) opts[k] = []; });
    facetOptsCache[game] = opts;
    return opts;
  }
  // Valor da faceta TIPO pra uma type_line — mesmo balde do agrupamento, então
  // a opção escolhida no filtro casa com o grupo mostrado na lista.
  function typeFacetValue(game, typeLine) {
    return shared.cardTypeGroup(game, { cardType: typeLine }).label || String(typeLine || "");
  }
  function passesFacets(e) {
    if (facetSel.k && !rules.multi(e.k).includes(facetSel.k)) return false;
    if (facetSel.c && String(e.c) !== facetSel.c) return false;
    if (facetSel.t && typeFacetValue(curGame(), e.t) !== facetSel.t) return false;
    if (facetSel.r && String(e.r || "") !== facetSel.r) return false;
    return true;
  }
  function facetsHtml(game) {
    const opts = facetOptsCache[game];
    if (!opts) return "";                                    // índice ainda não chegou
    const chips = (key, values, label) => {
      if (!values.length) return "";
      return `<div class="deck-facet"><span class="deck-facet-lbl">${esc(label)}</span>
        <div class="deck-facet-chips">` + values.map((v) =>
          `<button type="button" class="deck-facet-chip${facetSel[key] === v ? " on" : ""}" data-facet="${escA(key)}" data-facet-val="${escA(v)}"${key === "k" ? ` style="--fc:${escA(inkColor(v))}"` : ""}>${esc(prettyLabel(v))}</button>`).join("") + `</div></div>`;
    };
    const sel = (key, values, label) => {
      if (!values.length) return "";
      return `<div class="deck-facet"><span class="deck-facet-lbl">${esc(label)}</span>
        <select class="deck-facet-sel" data-facet-sel="${escA(key)}">
          <option value="">${esc(t("decks.facet.any"))}</option>
          ${values.map((v) => `<option value="${escA(v)}"${facetSel[key] === v ? " selected" : ""}>${esc(prettyLabel(v))}</option>`).join("")}
        </select></div>`;
    };
    const body = chips("k", opts.k, t("decks.facet.color"))
      + chips("c", opts.c, t("decks.facet.cost"))
      + sel("t", opts.t, t("decks.facet.type"))          // tipo pode ter 90+ valores: select
      + sel("r", opts.r, t("decks.facet.rarity"));
    if (!body) return "";
    const ativo = Object.keys(facetSel).some((k) => facetSel[k]);
    return `<div class="deck-facets">${body}${ativo ? `<button type="button" class="deck-mini" data-facet-clear>${esc(t("decks.facet.clear"))}</button>` : ""}</div>`;
  }

  // Resultados da busca — SEMPRE do jogo do deck (nunca mistura catálogo).
  // Varre o ÍNDICE (leve) e só depois baixa os chunks das ≤60 cartas exibidas.
  let searchSeq = 0;
  async function renderResults() {
    const box = document.getElementById("deckResults");
    if (!box) return;
    const deck = current;
    const q = query.trim();
    if (q.length < 2) { box.innerHTML = `<p class="deck-hint">${esc(t("decks.searchHint"))}</p>`; return; }
    const seq = ++searchSeq;                    // descarta resposta de busca velha
    // Índice do jogo ainda não chegou (8 MB no Magic numa 3G): a API na borda
    // responde JÁ, e o índice desce em paralelo — facetas e busca por
    // set/número continuam vindo dele. Com o índice na memória a busca local é
    // instantânea e sem rede, então a borda só serve o começo frio. As facetas
    // nunca estão ativas neste caminho: a UI delas nasce do próprio índice.
    let found = null;
    if (!shared.searchIndexLoaded(deck.game)) {
      const pApi = shared.searchApi(deck.game, q, 60);
      preloadIndexFor(deck.game);
      const daApi = await pApi;
      if (seq !== searchSeq) return;
      if (daApi && daApi.length) found = daApi.filter(passesFacets).slice(0, 60);
    }
    // Caminho estático: índice já presente, API desligada, ou zero resultados
    // dela (a borda busca por prefixo de palavra do NOME; número de
    // colecionador e nome do set só o índice acha).
    if (!found || !found.length) {
      let index;
      try { index = await searchIndexFor(deck.game); }
      catch (e) { box.innerHTML = `<p class="deck-hint">${esc(t("decks.loadError"))}</p>`; return; }
      if (seq !== searchSeq) return;
      // As opções de filtro saem do índice; ele chega assíncrono, então a UI de
      // facetas só existe a partir daqui.
      const hadOpts = !!facetOptsCache[deck.game];
      facetOptions(deck.game, index);
      const fbox = document.getElementById("deckFacets");
      if (fbox && !hadOpts) fbox.innerHTML = facetsHtml(deck.game);

      const terms = norm(q).split(/\s+/).filter(Boolean);
      // Candidatos pelo ÍNDICE DE PREFIXO em vez de varrer as 97k entradas do
      // Magic a cada tecla (2,5s no desktop, pior no celular). O prefixo de 3
      // letras do termo mais longo corta a busca pra algumas centenas.
      const pool = prefixCandidates(deck.game, index, terms);
      found = [];
      for (const e of pool) {
        // O haystack normalizado é memoizado no próprio item (`_h`): sem isso a
        // normalização (NFD + regex) rodava de novo a cada tecla digitada.
        // O número entra em todas as escritas (shared.numberSearchForms): "9"
        // e "009" são a mesma carta, seja como for que o índice a guarde.
        const hay = e._h || (e._h = norm(e.n + " " + (e.s || "") + " " + shared.numberSearchForms(e.u).join(" ")));
        if (terms.every((tm) => hay.includes(tm)) && passesFacets(e)) found.push(e);
        if (found.length >= 60) break;          // teto: o índice tem o jogo inteiro
      }
    }
    if (!found.length) { box.innerHTML = `<p class="deck-hint">${esc(t("decks.noResults"))}</p>`; return; }

    // Hidrata só os resultados exibidos (≤60): baixa os chunks dos sets deles.
    box.innerHTML = `<p class="deck-hint">${esc(t("decks.loading"))}</p>`;
    try { cat = await ensureCards(deck.game, found.map((e) => e.i)); }
    catch (e) { box.innerHTML = `<p class="deck-hint">${esc(t("decks.loadError"))}</p>`; return; }
    if (seq !== searchSeq) return;
    const hits = found.map((e) => cat.byId[e.i]).filter(Boolean);
    if (!hits.length) { box.innerHTML = `<p class="deck-hint">${esc(t("decks.noResults"))}</p>`; return; }
    const pack = packOf(deck);
    box.innerHTML = hits.map((c) => {
      const have = ownedCountOf(deck, c.id);
      const zones = rules.zonesForCard(pack, c);       // todas as que aceitam
      const def = rules.zoneForCard(pack, c);          // a padrão do "+"
      const img = c.image ? imgMini(c.image, { alt: "", loading: "lazy" }, "34px", 34) : `<span class="deck-noimg"></span>`;
      // Mais de uma zona possível (main × side, main × commander): mostra um
      // botão por zona em vez de escolher pelo usuário.
      const btns = zones.length > 1
        ? zones.map((z) => `<button type="button" class="deck-mini" data-add="${escA(c.id)}" data-zone="${escA(z)}">${esc(t("decks.zone." + z))}</button>`).join("")
        : `<button type="button" class="deck-mini" data-add="${escA(c.id)}" data-zone="${escA(def || "")}"${def ? "" : " disabled"}>+</button>`;
      // O resultado INTEIRO adiciona (não só o "+"): alvo grande é o que se
      // espera ao montar deck. Com várias zonas possíveis, o clique no corpo vai
      // pra zona padrão e os botões seguem lá pra escolher explicitamente —
      // o closest("[data-add]") pega o botão antes do container.
      const clickable = def ? ` data-add="${escA(c.id)}" data-zone="${escA(def)}" title="${escA(t("decks.clickToAdd"))}"` : "";
      return `<div class="deck-hit${def ? " is-clickable" : (zones.length ? "" : " is-off")}"${clickable}>
        <span class="deck-hit-img">${img}</span>
        <span class="deck-hit-body">
          <span class="deck-hit-name">${esc(c.name)}</span>
          <span class="deck-hit-meta">${esc(c.set || "")} ${esc(c.number || "")}${printTags(c)}</span>
        </span>
        ${have ? `<span class="deck-own ok">${esc(t("decks.ownHave"))} ${esc(String(have))}</span>` : ""}
        <span class="deck-hit-btns">${btns}</span>
      </div>`;
    }).join("");
  }

  // Etiquetas da IMPRESSÃO no resultado da busca. Sem elas, procurar "Kuja" no
  // Magic devolvia cinco linhas idênticas ("Final Fantasy 232", "…399", "…497")
  // e não havia como saber qual é a versão que a pessoa tem na mão.
  // Só usa dado que EXISTE no catálogo:
  //   raridade  — 100% das cartas do Magic (e a maioria dos outros jogos);
  //   foil      — a variante Foil está na lista de variantes da carta;
  //   promo     — número com sufixo de letra (o "252s" do Scryfall é promo/
  //               special; número puro é a impressão normal do set);
  //   tratamento— `treat` (Extended Art, Borderless, Surge Foil…), que aparece
  //               depois do primeiro build completo do Magic.
  function printTags(card) {
    const tags = [];
    const r = String(card.rarity || "");
    if (r) {
      const k = `mtg.rarity.${r}`;
      const rot = t(k);
      tags.push(`<span class="deck-hit-tag rar-${escA(r)}">${esc(rot === k ? r : rot)}</span>`);
    }
    String(card.treat || "").split(";").filter(Boolean).forEach((tok) => {
      const k = `mtg.treat.${tok}`;
      const rot = t(k);
      tags.push(`<span class="deck-hit-tag is-treat">${esc(rot === k ? tok.charAt(0).toUpperCase() + tok.slice(1) : rot)}</span>`);
    });
    if (/[a-z]$/i.test(String(card.number || ""))) tags.push(`<span class="deck-hit-tag is-promo">${esc(t("decks.tag.promo"))}</span>`);
    if ((card.variants || []).some((v) => /foil/i.test(v))) tags.push(`<span class="deck-hit-tag is-foil">${esc(t("decks.tag.foil"))}</span>`);
    return tags.length ? ` ${tags.join("")}` : "";
  }

  // ---------------------------------------------------------------------------
  // Eventos (delegação — a UI é re-renderizada inteira a cada mudança)
  // ---------------------------------------------------------------------------
  el.gallery.addEventListener("click", (ev) => {
    if (ev.target.closest("#deckNew, [data-deck-new]")) { openNewDeckModal(); return; }
    const chip = ev.target.closest("[data-meus-jogo]");
    if (chip) { meusJogo = chip.dataset.meusJogo; renderGallery(); return; }
    const dup = ev.target.closest("[data-deck-dup]");
    if (dup) {
      const src = getDeck(dup.dataset.deckDup);
      if (src) {
        const copy = JSON.parse(JSON.stringify(src));
        copy.id = newId(); copy.name = src.name + " " + t("decks.copySuffix");
        copy.createdAt = copy.updatedAt = Date.now();
        data.decks.unshift(copy); save(); renderGallery();
      }
      return;
    }
    const del = ev.target.closest("[data-deck-del]");
    if (del) {
      const d = getDeck(del.dataset.deckDel);
      if (!d) return;
      // Desfazer em vez de confirm(): o padrão da casa pra destrutivo QUE VOLTA
      // — e este volta, porque o snapshot restaura a chave inteira, tombstone
      // incluso. O confirm() bloqueante pedia certeza ANTES de a pessoa ver o
      // que ia acontecer; o toast deixa ela ver e voltar atrás em 6s.
      // (Despublicar continua com confirm: republicar gera um id NOVO e os
      // links que já circularam morrem — isso não volta.)
      const undo = shared.snapshotKeys([STORAGE_KEY]);
      data.decks.splice(data.decks.indexOf(d), 1);
      data.deleted[d.id] = Date.now();     // tombstone: a exclusão precisa propagar
      save(); renderGallery();
      shared.toastUndo(t("undo.deckDeleted"), undo);
    }
  });

  el.editor.addEventListener("click", (ev) => {
    const add = ev.target.closest("[data-add]");
    if (add && !add.disabled) {
      const card = cat.byId[add.dataset.add];
      if (card && add.dataset.zone) {
        if (!tryAdd(current, add.dataset.zone, card, ev.target.closest(".deck-hit") || add)) return;
        renderEditor();
      }
      return;
    }
    // Abas do mobile: troca sem re-render (o DOM já tem as 3 áreas; o CSS
    // decide qual mostrar). Re-renderizar perderia o texto digitado na busca.
    const tab = ev.target.closest("[data-tab]");
    if (tab) {
      mobTab = tab.dataset.tab;
      el.editor.querySelector(".deck-ed-cols").dataset.mobtab = mobTab;
      el.editor.querySelectorAll(".deck-tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === mobTab)));
      if (mobTab === "find") { const s = document.getElementById("deckSearch"); if (s) s.focus(); }
      return;
    }

    // Despublicar: tira o deck da galeria (apaga a linha do share). O deck
    // continua no "Meus Decks" — só deixa de ser público.
    const unpub = ev.target.closest("[data-deck-unpublish]");
    if (unpub) {
      (async () => {
        if (!confirm(t("decks.confirmUnpublish").replace("{name}", current.name))) return;
        unpub.disabled = true;
        const r = await shared.deleteShare(current.publishedId);
        unpub.disabled = false;
        if (r && r.ok) {
          current.publishedId = null;
          current.publishedAt = null;
          touch(current);
          renderEditor();
        } else {
          alert(t(r && r.error === "auth" ? "decks.publishAuth" : "decks.unpublishFail"));
        }
      })();
      return;
    }

    // Publicar na comunidade (tabela shares, kind="deck"). Exige login; o botão
    // fica sempre visível pra função ser DESCOBRÍVEL — sem conta, explica.
    const pub = ev.target.closest("[data-deck-publish]");
    if (pub) {
      (async () => {
        if (!totalCards(current)) { alert(t("decks.publishEmpty")); return; }
        pub.disabled = true;
        const zones = {};
        Object.keys(current.zones || {}).forEach((k) => {
          zones[k] = (current.zones[k] || []).map((e) => ({ id: e.id, qty: e.qty }));
        });
        const handle = (shared.getProfile && (shared.getProfile() || {}).handle) || null;
        // `total` e `cover` vão GRAVADOS no payload pra galeria mostrar contagem
        // e capa sem baixar a lista de cartas de cada deck (o listShares pede só
        // estes campos via JSON path). Sem eles, a galeria teria que puxar as
        // zonas de 60 decks — dezenas de KB pra desenhar um card.
        // A capa é a URL da imagem, não o id: assim a galeria não precisa do
        // catálogo de cada jogo só pra resolver uma miniatura.
        const capa = current.coverCardId && cat.byId[current.coverCardId];
        // `cost`: RETRATO do valor do deck no momento de publicar. A galeria lê
        // por path (data->>cost), do mesmo jeito que total/cover — ela NÃO baixa
        // as zonas dos 60 decks (seriam dezenas de KB só pra desenhar cards), e
        // sem o retrato não teria como mostrar "custo estimado" na lista.
        // Em BRL, a moeda-base dos preços; quem lê converte pra moeda do header.
        // Deck publicado antes disto volta sem o campo e o card omite a linha.
        const custo = computeValue(current, cat.byId);
        const payload = {
          v: 1, name: current.name, game: current.game, format: current.format || null,
          author: handle, zones,
          total: totalCards(current),
          cost: Math.round((custo.total || 0) * 100) / 100,
          cover: (capa && capa.image) || null
        };
        // Já publicado -> ATUALIZA a mesma linha ("salvar público"): o id do
        // share não muda, então o link já compartilhado continua valendo e a
        // página /deck/<slug> mantém o endereço. Antes isto inseria de novo e
        // o mesmo deck aparecia DUPLICADO na galeria, sem como apagar o antigo.
        // Se o share sumiu (apagado por fora) ou a policy de UPDATE ainda não
        // foi aplicada, o update devolve "missing" e caímos no publicar normal.
        let res = null;
        if (current.publishedId) {
          res = await shared.updateShare(current.publishedId, current.name, payload);
          if (res && res.error === "missing") res = null;
        }
        if (!res) res = await shared.createShare("deck", current.name, payload, current.game);
        pub.disabled = false;
        if (res && res.id) {
          current.publishedId = res.id;
          current.publishedAt = Date.now();
          touch(current);
          const url = `${window.SLEEVU.origem}${location.pathname.replace(/[^/]*$/, "")}decks?s=${res.id}`;
          try { await navigator.clipboard.writeText(url); } catch (e) { /* sem clipboard: o prompt abaixo cobre */ }
          // No celular o link vai direto pro grupo pelo sheet do sistema; sem
          // suporte (desktop, webview), segue o prompt de sempre com a URL.
          if (!shared.compartilharLink(t("decks.publishOk"), url)) shared.caixaDeTexto({ titulo: t("decks.publishOk"), valor: url, leitura: true });
          renderEditor();
        } else if (res && res.error === "auth") {
          alert(t("decks.publishAuth"));
        } else {
          // Anexa o motivo do servidor quando houver: "tente de novo em
          // instantes" é enganoso pra erro que NUNCA vai passar sozinho (foi o
          // caso do CHECK de `kind` sem 'deck' — ver 20260727a).
          const detalhe = res && (res.message || res.code) ? `\n\n(${res.code || res.status}: ${res.message || ""})` : "";
          alert(t("decks.publishFail") + detalhe);
        }
      })();
      return;
    }

    // Importar / exportar lista em texto
    if (ev.target.closest("[data-deck-import]")) { openImportModal(); return; }
    // Testar mão (goldfish): módulo próprio, carregado só nesta página (o
    // shared.js está no teto do orçamento). Ausente = botão inerte, não erro.
    if (ev.target.closest("[data-deck-goldfish]")) {
      if (window.TCGGoldfish) window.TCGGoldfish.abrir(current, packOf(current), cat.byId);
      return;
    }
    if (ev.target.closest("[data-deck-export]")) {
      abrirExportDeck(current, cat.byId, (lista) => sortEntries(current, lista));
      return;
    }
    if (ev.target.closest("[data-deck-export-missing]")) {
      const zones = {};
      Object.keys(current.zones || {}).forEach((k) => {
        zones[k] = (current.zones[k] || []).filter((e) => !e.px)
          .map((e) => Object.assign({}, e, { qty: Math.max(0, (e.qty || 0) - ownedCountOf(current, e.id)) }))
          .filter((e) => e.qty > 0);
      });
      abrirExportDeck(Object.assign({}, current, { zones, name: current.name + " " + t("decks.v.missingSuffix") }), cat.byId, (lista) => sortEntries(current, lista));
      return;
    }

    // Layout (grade/lista/pilha)
    const lay = ev.target.closest("[data-layout]");
    if (lay) { view.layout = lay.dataset.layout; saveView(); renderEditor(); return; }

    // Filtros por faceta: clicar no chip ativo desliga (toggle).
    const fc = ev.target.closest("[data-facet]");
    if (fc) {
      const k = fc.dataset.facet;
      facetSel[k] = facetSel[k] === fc.dataset.facetVal ? "" : fc.dataset.facetVal;
      refreshFacets();
      return;
    }
    if (ev.target.closest("[data-facet-clear]")) {
      facetSel = { k: "", c: "", t: "", r: "" };
      refreshFacets();
      return;
    }

    // +/− vale nos 3 layouts: linha (.deck-row) e miniatura (.deck-tile).
    const item = ev.target.closest(".deck-row, .deck-tile");
    if (!item) return;
    const card = cat.byId[item.dataset.card];
    if (!card) return;
    if (ev.target.closest("[data-inc]")) {
      if (!tryAdd(current, item.dataset.zone, card, item)) return;
      renderEditor();
    }
    else if (ev.target.closest("[data-dec]")) { addCard(current, item.dataset.zone, card, -1); renderEditor(); }
    else if (ev.target.closest("[data-proxy]")) {
      // Liga/desliga o proxy da entrada. `px` só existe quando true — entrada
      // sem a marca é o caso normal e não paga bytes no payload sincronizado.
      const entry = (current.zones[item.dataset.zone] || []).find((e) => e.id === card.id);
      if (entry) {
        if (entry.px) delete entry.px; else entry.px = 1;
        touch(current);
        renderEditor();
      }
    }
    else {
      // Clique fora do +/−: abre o card completo (texto, preço, marcar posse).
      hideHover();                                   // senão o preview de hover fica por cima
      const entry = (current.zones[item.dataset.zone] || []).find((e) => e.id === card.id);
      cardPreview.open(card.id, (entry && entry.variant) || shared.defaultVariant(card));
    }
  });

  // Redesenha só o bloco de facetas + resultados (não o editor inteiro: perderia
  // o foco do campo de busca no meio da digitação).
  function refreshFacets() {
    const fbox = document.getElementById("deckFacets");
    if (fbox && current) fbox.innerHTML = facetsHtml(current.game);
    renderResults();
  }

  // Agrupar / ordenar / facetas em <select> (não disparam "click" útil)
  el.editor.addEventListener("change", (ev) => {
    if (ev.target.id === "deckGroupBy") { view.group = ev.target.value; saveView(); renderEditor(); }
    else if (ev.target.id === "deckSortBy") { view.sort = ev.target.value; saveView(); renderEditor(); }
    else if (ev.target.dataset && ev.target.dataset.facetSel) {
      facetSel[ev.target.dataset.facetSel] = ev.target.value;
      refreshFacets();
    }
  });

  // ---------------------------------------------------------------------------
  // Preview no hover — SÓ na visão de lista (grade e pilha já mostram a arte).
  // Na lista você lê nomes; a imagem é o que faz reconhecer a carta rápido.
  // ---------------------------------------------------------------------------
  const HOVER_W = 244;                 // largura do preview (proporção 63/88)
  const HOVER_H = Math.round(HOVER_W * 88 / 63);
  const canHover = !window.matchMedia || window.matchMedia("(hover: hover)").matches;
  let hoverEl = null;

  function hoverBox() {
    if (hoverEl) return hoverEl;
    hoverEl = document.createElement("div");
    hoverEl.className = "deck-hover";
    hoverEl.setAttribute("aria-hidden", "true"); // decorativo: o nome já está na linha
    hoverEl.hidden = true;
    hoverEl.innerHTML = '<img alt="">';
    document.body.appendChild(hoverEl);
    return hoverEl;
  }
  // Aponta o preview pra carta com o espelho na frente (mesma razão do
  // hoverPreview, no visualizador: nó novo por carta, 1000 px sem `thumb`).
  // Mesma URL = mesmo nó, sem pedido novo.
  function hoverArt(box, url) { shared.hoverThumb(box.querySelector("img"), url); }
  // Segue o CURSOR. (Ancorar na linha deixava o preview sempre no mesmo X, já que
  // todas as linhas terminam na mesma borda — parecia preso no meio da tela.)
  function placeHover(x, y) {
    const box = hoverBox();
    const pad = 18;
    // À direita do cursor; se não couber, vai pra esquerda dele.
    let left = x + pad;
    if (left + HOVER_W > window.innerWidth - 8) left = x - pad - HOVER_W;
    if (left < 8) left = 8;
    // Centrado no cursor, preso à janela — nunca sai da tela.
    let top = y - HOVER_H / 2;
    top = Math.max(8, Math.min(top, window.innerHeight - HOVER_H - 8));
    box.style.left = left + "px";
    box.style.top = top + "px";
  }
  // Sem cursor (foco por teclado): usa a linha como referência.
  function placeHoverAtRow(row) {
    const r = row.getBoundingClientRect();
    placeHover(r.right, r.top + r.height / 2);
  }
  function showHover(card, x, y) {
    if (!card || !card.image) return hideHover();
    const box = hoverBox();
    hoverArt(box, card.image);
    box.hidden = false;
    placeHover(x, y);
  }
  function hideHover() { if (hoverEl) hoverEl.hidden = true; }

  if (canHover) {
    el.editor.addEventListener("mouseover", (ev) => {
      // Só linha de lista: nas miniaturas a arte já está à vista.
      const row = ev.target.closest(".deck-row[data-card]");
      if (!row) return;
      showHover(cat && cat.byId ? cat.byId[row.dataset.card] : null, ev.clientX, ev.clientY);
    });
    // Acompanha o cursor enquanto anda pela linha.
    el.editor.addEventListener("mousemove", (ev) => {
      if (hoverEl && !hoverEl.hidden && ev.target.closest(".deck-row[data-card]")) placeHover(ev.clientX, ev.clientY);
    });
    el.editor.addEventListener("mouseout", (ev) => {
      const to = ev.relatedTarget;
      if (!to || !to.closest || !to.closest(".deck-row[data-card]")) hideHover();
    });
    // Teclado: quem navega por Tab cai nos botões +/− da linha e também vê a arte.
    el.editor.addEventListener("focusin", (ev) => {
      const row = ev.target.closest(".deck-row[data-card]");
      if (!row) return hideHover();
      const card = cat && cat.byId ? cat.byId[row.dataset.card] : null;
      if (!card || !card.image) return hideHover();
      const box = hoverBox();
      hoverArt(box, card.image);
      box.hidden = false;
      placeHoverAtRow(row);
    });
    // Rolar/sair da aba com o preview aberto deixaria ele "solto" na tela.
    window.addEventListener("scroll", hideHover, { passive: true });
    window.addEventListener("blur", hideHover);
  }

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  const id = new URLSearchParams(location.search).get("id");
  const deck = id ? getDeck(id) : null;
  if (deck && !window.TCGEscondidos?.fora(deck.game)) openEditor(deck);
  else { show("gallery"); renderGallery(); }
  // Outra aba ou outro aparelho mexeu nos decks. Com um deck aberto não
  // redesenha: o objeto dele já foi atualizado no lugar.
  shared.aoMudarPorFora(() => { if (!el.gallery.hidden) renderGallery(); });
})();
