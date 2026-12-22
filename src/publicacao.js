// Somente Coleção e Vendas publicam o perfil. O núcleo continua cuidando da
// sessão e da fila de envio. Este módulo monta os dados exibidos ao visitante.
(function () {
  const { isBonusCard, cardVariantPairs, cardImageSources, cardValue,
    convertMoney, saleFolderSlugs, gradedValue, speciesName, readDexProgress, loadGameIndexSlice } = window.TCGShared;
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

  window.TCGPublicacao = { buildPublicPayload, loadCollectionIndexes, mergeIndexes };
})();
