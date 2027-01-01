// Coleção guardada no aparelho (2026-11-27): Coleção, Painel e Explorar
// desenham na hora a partir da ÚLTIMA resposta da borda, e a rede atualiza por
// trás. Em 2026-11-28 entraram Portfólio, Desejos, Badges e os preços dos
// Fichários.
//
// Por quê: nessas telas o conteúdo dependia de um POST /api/collection a
// cada abertura, que só saía depois de o JS subir, e nada ficava no aparelho
// (a resposta é `no-store`). Medido em produção em 23/11, com 1.464 cartas: a
// página pronta aos 0,09 s e em esqueleto até 0,65–0,92 s no desktop, ~2 s num
// celular lento. As telas de set não têm essa espera porque o dado delas é
// arquivo que o service worker já guarda.
//
// Como:
//  - a cópia mora no Cache Storage (cabe 1 MB sem disputar a cota de 5 MB do
//    localStorage, onde vive a coleção em si). O sw.js mantém este cache entre
//    deploys (CACHES) e o "apagar conta e dados" do shared.js o apaga;
//  - o pedido à rede sai JÁ, junto com a leitura da cópia: a cópia nunca
//    atrasa a resposta de verdade, só chega antes dela;
//  - a cópia vai pra tela marcada `guardado` e `parcial`: quem grava o ponto do
//    dia do patrimônio ou republica o perfil público espera a rede (preço de
//    ontem não vira patrimônio de hoje);
//  - a rede respondeu IGUAL à cópia (o caso comum: preço muda uma vez por dia)
//    → `repetido`, e a página não redesenha nada;
//  - respondeu diferente (preço novo, carta nova) → a página redesenha e a
//    cópia é trocada;
//  - sem rede, com cópia: a tela fica com a cópia, em vez de erro.
//
// Fica FORA do shared.js de propósito: só as telas que mostram as cartas da
// pessoa usam, e o núcleo está no teto de peso (scripts/check-size.mjs).
//
// As cópias (uma por NOME; tela que divide o nome faz o mesmo pedido, senão
// uma pinta só um pedaço da cópia da outra e a regrava a cada abertura):
//   "colecao"  possuídas + as que estão em slab: Coleção, Painel, Badges,
//              Vendas (2026-12-22) e Hoje no Sleevu (2026-12-29);
//   "vendas"   as de cima + as já vendidas que saíram da coleção: só Vendas, e
//              só pra quem tem alguma;
//   "desejos"  as de cima + as desejadas: Portfólio e Lista de Desejos;
//   "explorar" as mais vistas do Explorar;
//   "hoje"     as mais vistas da semana, da /home;
//   "fichario" as cartas do último fichário aberto (só os preços dependem
//              dela: os bolsos já desenham do aparelho).
(function () {
  const shared = window.TCGShared;
  // O MESMO nome está no CACHES do sw.js e no deleteAccountFlow do shared.js
  // (tests/colecao-guardada.test.mjs confere os três).
  const CACHE = "tcg-colecao-v1";
  // Endereço sintético: é só a chave da cópia, nunca vai à rede.
  const chave = (nome) => "/guardado/" + nome + ".json";

  function le(nome) {
    try {
      return caches.open(CACHE).then((c) => c.match(chave(nome))).then((r) => (r ? r.text() : "")).catch(() => "");
    } catch (e) { return Promise.resolve(""); } // sem Cache Storage (http, WebView antiga)
  }
  function grava(nome, texto) {
    try {
      caches.open(CACHE)
        .then((c) => c.put(chave(nome), new Response(texto, { headers: { "Content-Type": "application/json" } })))
        .catch(() => { /* cota cheia: a próxima abertura só não ganha o atalho */ });
    } catch (e) { /* sem Cache Storage */ }
  }

  // Da cópia, só as cartas que o pedido de AGORA quer: carta que saiu da
  // coleção (ou do ranking) desde a última visita não volta pra tela.
  // <do-pedido>
  function doPedido(cartas, pedido) {
    const quer = {};
    Object.keys(pedido || {}).forEach((g) => { quer[g] = new Set(pedido[g] || []); });
    return (cartas || []).filter((c) => c && quer[c.game] && quer[c.game].has(c.id));
  }
  // </do-pedido>

  // Uma edição traduzida pode usar a cotação da carta base.
  function chavesDePreco(cartas) {
    const ids = new Set();
    for (const c of cartas) {
      ids.add(c.id);
      if (shared.basePricingId) ids.add(shared.basePricingId(c.id));
    }
    return ids;
  }

  // carrega(idsByGame, nome, pinta, espera)
  //   nome   — qual cópia (a lista está no cabeçalho deste arquivo);
  //   pinta(resultado, repetido) — chamada uma vez com a cópia (se houver) e
  //            outra com a resposta da rede. `resultado` tem o contrato do
  //            loadOwnedFast, mais `guardado: true` quando é a cópia;
  //   espera — promessa que precisa estar pronta antes de cada pintura (o
  //            câmbio), sem segurar o pedido à rede.
  // Resolve com a resposta da rede (null se ela falhou e a cópia ficou na
  // tela); rejeita só quando não há nem rede nem cópia.
  async function carrega(idsByGame, nome, pinta, espera) {
    const pedido = idsByGame || {};
    // Só a rede COMPLETA pode dispensar uma leitura que ainda está em curso.
    // A rejeição ganha um handler já aqui, mesmo se o câmbio estiver lento.
    const leitura = le(nome);
    const rede = shared.loadOwnedFast(pedido);
    let pronta = false;
    const completa = rede.then((r) => {
      pronta = !r.parcial;
      return pronta ? "" : leitura;
    }, () => leitura);
    const texto = await Promise.race([leitura, completa]);
    let pintado = null;
    if (texto && !pronta) {
      let copia = null;
      try { copia = JSON.parse(texto); } catch (e) { /* cópia torta: segue pela rede */ }
      const cartas = Array.isArray(copia?.cards) ? doPedido(copia.cards, pedido) : [];
      if (cartas.length) {
        const precos = {};
        for (const id of chavesDePreco(cartas)) {
          if (copia.pricing?.[id] != null) precos[id] = copia.pricing[id];
        }
        // Mesmo efeito do loadOwnedFast: o cardValue procura o preço aqui.
        Object.assign(window.TCG_PRICING = window.TCG_PRICING || {}, precos);
        // `texto` só serve de comparação se a cópia foi pra tela INTEIRA.
        pintado = { texto: cartas.length === copia.cards.length ? texto : "", precos, cartas };
        await espera;
        pinta({ cards: cartas, indexesByGame: {}, viaApi: true, parcial: true, guardado: true }, false);
      }
    }
    let fresco;
    try { fresco = await rede; } catch (e) {
      if (pintado) return null;
      throw e;
    }
    const daRede = fresco.parcial && !fresco.viaApi ? doPedido(fresco.cards, pedido) : fresco.cards;
    if (pintado && fresco.parcial) {
      // Uma resposta parcial pode trazer cartas novas. Completa só as lacunas
      // com a cópia filtrada, sem transformar o resultado em dado confirmado.
      const recebidas = new Set(daRede.map((c) => c.game + ":" + c.id));
      const faltam = pintado.cartas.filter((c) => !recebidas.has(c.game + ":" + c.id));
      if (!fresco.viaApi) {
        // O carregador de chunks substitui a tabela inteira.
        Object.assign(window.TCG_PRICING = window.TCG_PRICING || {}, pintado.precos);
        if (pintado.cartas.length - faltam.length === recebidas.size) return null;
      }
      // `daCopia`: quais são elas, pra quem precisa ir buscar (Vendas).
      fresco = { ...fresco, cards: daRede.concat(faltam), daCopia: faltam.map((c) => c.id) };
    }
    if (fresco.pricing) {
      // A leitura pode ter terminado depois do POST. Prevalecem os preços
      // novos, inclusive quando uma carta retornou sem cotação.
      for (const id of chavesDePreco(daRede)) {
        if (!(id in fresco.pricing)) delete window.TCG_PRICING[id];
      }
      Object.assign(window.TCG_PRICING, fresco.pricing);
    }
    let repetido = false;
    // Só vira cópia a resposta da BORDA e com a tabela de preços dela: carta
    // guardada sem preço pintaria a coleção valendo zero na próxima abertura.
    if (!fresco.parcial && fresco.viaApi && fresco.cards.length && fresco.pricing) {
      // Serializa ANTES de entregar: a página acrescenta campo na carta
      // (setTotal, por exemplo) e a cópia tem de ser o que a borda mandou.
      const novo = JSON.stringify({ cards: fresco.cards, pricing: fresco.pricing });
      repetido = !!pintado && pintado.texto === novo;
      if (!repetido) grava(nome, novo);
    }
    await espera;
    pinta(fresco, repetido);
    return fresco;
  }

  // Um só agrupamento e uma única leitura da store de graduadas por retrato.
  function valoresPorJogo(cards, owned, prices, gameOf) {
    const jogos = new Map(shared.GAME_SLUGS.map((g) => [g, { cards: [], graded: 0 }]));
    for (const c of cards) jogos.get(c.game)?.cards.push(c);
    for (const slab of shared.gradedSlabsValued(gameOf)) {
      const jogo = jogos.get(slab.game);
      if (jogo) jogo.graded += slab.value || 0;
    }
    return Array.from(jogos, ([g, jogo]) => {
      const linhas = shared.collectionValueLines(jogo.cards, owned, prices, { gameFilter: g });
      return { g, raw: linhas.total, graded: jogo.graded, priced: linhas.pricedCopies, copies: linhas.totalCopies };
    });
  }

  // Variação do patrimônio em ~7 dias, contra `agora` (na moeda da tela). A base
  // é o histórico do Portfólio: por jogo, o último ponto com data até 7 dias atrás
  // (jogo que ainda não existia conta zero — o que entrou depois É crescimento do
  // patrimônio). Sem ponto tão velho, vale o mais antigo, desde que tenha 2 dias
  // ou mais: com menos, a "variação" seria só a carga de hoje contra a de ontem à
  // noite. null = nada a dizer. Uma conta só pro Hub e pra /home (2026-12-29).
  function variacaoEmDias(agora) {
    const DIA = 86400000;
    const hojeMs = Date.parse(new Date().toISOString().slice(0, 10));
    const hists = shared.GAME_SLUGS.map((g) => shared.valueHistory(g)).filter((h) => h.length);
    const datas = hists.map((h) => h[0].d).sort();
    if (!datas.length) return null;
    const alvo = new Date(hojeMs - 7 * DIA).toISOString().slice(0, 10);
    const base = datas[0] <= alvo ? alvo : datas[0];
    const dias = Math.round((hojeMs - Date.parse(base)) / DIA);
    let antes = 0;
    hists.forEach((h) => {
      for (let i = h.length - 1; i >= 0; i--) {
        if (h[i].d <= base) { antes += (Number(h[i].c) || 0) + (Number(h[i].b) || 0); break; }
      }
    });
    antes = shared.moneyToCurrent(antes, "BRL");
    const dif = agora - antes;
    if (dias < 2 || !(antes > 0) || Math.abs(dif) < 0.01) return null;
    return { dif, pct: (dif / antes) * 100, dias };
  }

  // Prefixos que identificam um único catálogo. Sem correspondência, manter
  // a descoberta por jogo dos fichários e das listas de compra.
  const PREFIXO_JOGO = [
    // Miracle Battle ANTES de op-/nrt-/hxh-: os ids de antes de virar o jogo
    // mbc (2026-10-01) levam o prefixo da marca, e o primeiro que casa vence.
    // Pelo mesmo motivo o nrt-ncg- (narutocg, 2027) vem antes do nrt- (naruto).
    ["op-mb-", "mbc"], ["nrt-mb-", "mbc"], ["hxh-mb-", "mbc"], ["mb-", "mbc"], ["nrt-ncg-", "narutocg"],
    ["mtg-", "magic"], ["ygo-", "ygo"], ["op-", "onepiece"], ["opcd-", "onepiece"], ["op2002-", "onepiece"],
    ["fab-", "fab"], ["gcg-", "gundam"], ["gcd-", "gcd"], ["gw-", "gw"], ["ss-", "seiya"], ["sstc-", "seiyatc"], ["sscr-", "seiyacr"], ["fma-", "fma"], ["pcd-", "pcd"], ["pcda-", "pcda"], ["nb-", "narutoboruto"], ["ntc-", "narutotc"], ["swu-", "swu"], ["cpk-", "cyberpunk"], ["sor-", "sorcery"], ["dbfw-", "dbfw"], ["dbs-", "dbs"], ["dgm-", "digimon"], ["rb-", "riftbound"],
    ["ua-", "unionarena"], ["nrt-", "naruto"], ["mhr-", "herorush"], ["ikr-", "ikorr"], ["hxh-", "hxh"], ["dbc-sb", "dbsb"], ["dbc-va", "dbva"], ["dbc-bw", "dbbw"], ["dbc-", "dbc"], ["wow-", "wow"], ["lotr-", "lotr"], ["dbz-", "dbz"], ["ws-", "weiss"], ["gzc-", "godzilla"], ["pal-", "palworld"], ["fftcg-", "fftcg"], ["ga-", "grandarchive"], ["holo-", "hololive"], ["shv-", "shadowverse"], ["vg-", "vanguard"], ["dm-", "duelmasters"], ["nmy-", "narutomythos"], ["nky-", "narutokayou"], ["hp-", "harrypotter"], ["cdm-", "cdm"]
  ];
  function jogoPorPrefixo(id) {
    return PREFIXO_JOGO.find(([pre]) => String(id).startsWith(pre))?.[1];
  }

  window.TCGGuardada = { carrega, valoresPorJogo, variacaoEmDias, jogoPorPrefixo };
})();
