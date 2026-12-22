// Somente Coleção e Vendas publicam o perfil. O núcleo continua cuidando da
// sessão e da fila de envio. Este módulo monta os dados exibidos ao visitante.
// O complemento do catálogo (logo do set, espécie) serve também às abas Sets e
// Pokémon do próprio dono.
(function () {
  const { isBonusCard, cardVariantPairs, cardImageSources, cardValue,
    convertMoney, saleFolderSlugs, gradedValue, speciesName, readDexProgress, loadGameIndexSlice, gameDataDir } = window.TCGShared;
  // O que a linha da borda (/api/collection) não traz e o PERFIL e as abas do
  // dono mostram (2026-12-22): logo e símbolo do set, número da Pokédex e nome
  // da espécie. Sem isto a aba Sets saía só com a inicial do nome, e na aba
  // Pokémon a carta japonesa ou chinesa virava um grupo só dela, sem número nem
  // total. Vem do manifesto de cada jogo e do índice da Pokédex, que cobre
  // todos os idiomas (pelo NOME, metade das japonesas ficaria de fora).
  const setsDoJogo = new Map(); // jogo -> Map("id|idioma" e "id" -> set do manifesto)
  let especies = null;          // id da carta -> { dexId, name }
  const ESPERA_MS = 4000;
  // A aba aberta e a publicação do perfil pedem o mesmo arquivo quase juntas:
  // a segunda espera o pedido da primeira. Pedido que falhou sai da lista, e a
  // próxima tentativa vai à rede de novo.
  const emVoo = new Map();
  function umaVez(chave, baixa) {
    if (!emVoo.has(chave)) emVoo.set(chave, baixa().finally(() => emVoo.delete(chave)));
    return emVoo.get(chave);
  }
  const carregaSets = (g) => (setsDoJogo.has(g) ? Promise.resolve() : umaVez(g, () => baixaSets(g)));
  const carregaEspecies = () => (especies ? Promise.resolve() : umaVez("#pokedex", baixaEspecies));
  async function baixaSets(g) {
    try {
      const r = await fetch(gameDataDir(g) + "manifest.generated.js");
      const tx = r.ok ? await r.text() : "";
      const mapa = new Map();
      // Só o que está entre as chaves: o arquivo é "window.TCG_MANIFEST = {…};".
      JSON.parse(tx.slice(tx.indexOf("{"), tx.lastIndexOf("}") + 1)).sets.forEach((s) => {
        // O mesmo id existe em mais de um idioma (EN/PT): id + idioma manda, o
        // id sozinho é a reserva. A mesma chave do enrichSetTotals.
        mapa.set(`${s.id}|${s.language || ""}`, s);
        if (!mapa.has(s.id)) mapa.set(s.id, s);
      });
      setsDoJogo.set(g, mapa);
    } catch (e) { /* sem o manifesto o perfil sai sem o logo; tenta na próxima */ }
  }
  // Direto, e não pelo loadGameIndexSlice: ele guarda a falha até recarregar a
  // página, e a aba Pokémon ficaria sem número a visita inteira.
  async function baixaEspecies() {
    try {
      const r = await fetch(gameDataDir("pokemon") + "indexes-pokedex.generated.json");
      const lista = r.ok ? await r.json() : null;
      if (!Array.isArray(lista)) return;
      const mapa = new Map();
      lista.forEach((sp) => (sp.cardIds || []).forEach((id) => mapa.set(id, sp)));
      especies = mapa;
    } catch (e) { /* sem o índice fica o nome impresso; tenta na próxima */ }
  }
  const ehPokemon = (c) => (c.game || "pokemon") === "pokemon";
  const jogosSemArte = (cards) => new Set(cards.filter((c) => c.setId && !c.setLogo && !c.setSymbol).map((c) => c.game || "pokemon"));
  // A carta dos arquivos de set sempre traz pokemonName; a da borda, nunca.
  const faltaEspecie = (cards) => cards.some((c) => ehPokemon(c) && !c.pokemonName);
  // Chamada pelo publishProfile ANTES de montar o payload, e só com o perfil
  // público: quem não publica não baixa nada. Nunca rejeita, e não segura a
  // publicação além de ESPERA_MS (o "Compartilhar" espera por ela).
  function completa(cards, owned) {
    if (!window.SLEEVU?.manifest) return Promise.resolve(); // catálogo de desenvolvimento já vem inteiro
    const minhas = (cards || []).filter((c) => owned.has(c.id));
    const cargas = Array.from(jogosSemArte(minhas), carregaSets);
    if (faltaEspecie(minhas)) cargas.push(carregaEspecies());
    if (!cargas.length) return Promise.resolve();
    return Promise.race([
      Promise.all(cargas).catch(() => {}),
      new Promise((ok) => setTimeout(ok, ESPERA_MS))
    ]);
  }
  // Aba Sets ou Pokémon da Coleção do dono: baixa SÓ o que aquela aba mostra, e
  // só com ela aberta. A tela desenha antes, sem esperar; a resposta diz se
  // chegou algo novo (true = redesenhar). Falhou: false, e a próxima vez que a
  // aba desenhar tenta de novo. Nunca rejeita.
  async function completaAba(aba, cards) {
    if (!window.SLEEVU?.manifest) return false;
    if (aba === "sets") {
      const faltam = Array.from(jogosSemArte(cards)).filter((g) => !setsDoJogo.has(g));
      await Promise.all(faltam.map(carregaSets));
      return faltam.some((g) => setsDoJogo.has(g));
    }
    if (aba !== "pokemon" || especies || !faltaEspecie(cards)) return false;
    await carregaEspecies();
    return !!especies;
  }
  function setDaCarta(card) {
    const mapa = setsDoJogo.get(card.game || "pokemon");
    return (mapa && (mapa.get(`${card.setId}|${card.language || ""}`) || mapa.get(card.setId))) || {};
  }
  // Consultas, e não campos gravados na carta: `cards` chega duas vezes (cópia
  // guardada e rede), e assim o que já baixou vale para as duas passadas.
  function arteDoSet(card) {
    const s = setDaCarta(card);
    return { logo: card.setLogo || s.logo || "", symbol: card.setSymbol || s.symbol || "" };
  }
  function especieDa(card) {
    const sp = (ehPokemon(card) && especies?.get(card.id)) || {};
    return { dexId: card.dexId || sp.dexId || 0, name: card.pokemonName || sp.name || "" };
  }
  // Lê a lista de vendas direto do localStorage (global), pra montar o payload
  // público sem depender da store da página de Vendas. `groups` são as pastas
  // de venda (2026-09-27) e `g` a pasta de cada item.
  function readSalesData(SYNC_KEYS) {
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
  function readFoldersData(SYNC_KEYS) {
    try {
      const d = JSON.parse(localStorage.getItem(SYNC_KEYS.folders) || "{}");
      return { folders: Array.isArray(d.folders) ? d.folders : [], assign: (d.assign && typeof d.assign === "object") ? d.assign : {} };
    } catch (e) { return { folders: [], assign: {} }; }
  }
  // Monta o payload CURADO do perfil público: coleção (valor de mercado só se
  // showValues) + lista de vendas + as Coleções (vitrine). Auto-contido (embute
  // detalhe da carta). `cards`=catálogo, `owned`=store da página, `prices`=preços.
  function buildPublicPayload(cards, owned, prices, showValues, currency, SYNC_KEYS, readGradedList, readTagsData) {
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
      setIdx[g][sx.name] = (setIdx[g][sx.name] || 0) + (sx.total ?? sx.cardIds?.filter((id) => !isBonusCard(id)).length ?? 0);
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
      const especie = especieDa(card);
      colItems.push({ id: card.id, n: card.name, s: card.set, num: card.number, lang: card.language, g: card.game, a: card.artist || "", r: card.rarity || "", pk: especie.name, dx: especie.dexId, v: variant, q: qty, vbrl, img: src.url, fb: src.fallback || "" });
      // Meta do set (uma vez por set): total oficial + símbolo, p/ a aba Sets do
      // perfil público mostrar a barra de progresso igual à Coleção.
      if (card.set && !setsMeta[card.set]) {
        const g = card.game || "pokemon";
        // lg = logo (a arte do modo grade da aba Sets); rd = data de lançamento
        // (o "Ordenar por lançamento" das abas de progresso) — 2026-09-21.
        const arte = arteDoSet(card);
        setsMeta[card.set] = { t: (setIdx[g] && setIdx[g][card.set]) || card.setTotal || 0, sy: arte.symbol, lg: arte.logo, rd: card.setReleaseDate || setDaCarta(card).release || "", g };
      }
    });
    colItems.sort((a, b) => (b.vbrl * b.q) - (a.vbrl * a.q));
    const byId = new Map((cards || []).map((c) => [c.id, c]));
    // Pastas de venda: cada item leva o SLUG da pasta (sg), e a lista de
    // pastas vai junto (id = slug, que é o que a URL do perfil carrega).
    // Item sem pasta (ou de pasta apagada) cai na 1ª — a mesma regra da página
    // de Vendas. Sem pasta nenhuma, sai sem sg e o perfil mostra a grade plana.
    const sd = readSalesData(SYNC_KEYS);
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
    const fdata = readFoldersData(SYNC_KEYS);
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
      (idx.artists || []).forEach((a) => { artIdx[a.name] = (artIdx[a.name] || 0) + (a.total ?? a.cardIds?.length ?? 0); });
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
  // Monta o indexesByGame que a Coleção mescla (mesmo formato do caminho de
  // chunks) a partir das fatias, e espelha o global TCG_INDEXES_MERGED que o
  // buildPublicPayload lê pros denominadores do PERFIL público. Nunca rejeita:
  // fatia que falhar cai em vazio (o total daquele grupo usa as cartas carregadas).
  async function loadCollectionIndexes(games) {
    const byGame = {};
    await Promise.all((games || []).map(async (g) => {
      if (window.SLEEVU?.manifest) {
        const resumo = await loadGameIndexSlice(g, "progresso");
        const valido = (lista) => Array.isArray(lista) && lista.every((par) =>
          Array.isArray(par) && typeof par[0] === "string" && Number.isInteger(par[1]) && par[1] >= 0);
        if (valido(resumo?.sets) && valido(resumo.artists) && resumo.pokemonTotals) {
          const grupo = ([name, total]) => ({ name, total });
          byGame[g] = { sets: resumo.sets.map(grupo), artists: resumo.artists.map(grupo), pokemonTotals: resumo.pokemonTotals };
          return;
        }
      }
      const [sets, artists, pokemonTotals] = await Promise.all([
        loadGameIndexSlice(g, "sets"),
        loadGameIndexSlice(g, "artists"),
        g === "pokemon" ? loadGameIndexSlice(g, "pokemonTotals") : Promise.resolve(null)
      ]);
      byGame[g] = (sets || artists || pokemonTotals)
        ? { sets: sets || [], artists: artists || [], pokemonTotals: pokemonTotals || {} }
        : null;
    }));
    window.TCG_INDEXES_MERGED = mergeIndexes(byGame);
    return byGame;
  }

  // Une os índices dos jogos (cada entrada marcada com .game) p/ os totais de
  // progresso das abas de grupo respeitarem o filtro de jogo.
  function mergeIndexes(byGame) {
    const sets = [];
    const artists = [];
    let pokemonTotals = {};
    Object.keys(byGame || {}).forEach((g) => {
      const idx = byGame[g];
      if (!idx) return;
      (idx.sets || []).forEach((s) => sets.push(Object.assign({ game: g }, s)));
      (idx.artists || []).forEach((a) => artists.push(Object.assign({ game: g }, a)));
      if (idx.pokemonTotals) pokemonTotals = Object.assign(pokemonTotals, idx.pokemonTotals);
    });
    return { sets, artists, pokemonTotals };
  }

  window.TCGPublicacao = { completa, completaAba, arteDoSet, especieDa, buildPublicPayload, loadCollectionIndexes, mergeIndexes };
})();
