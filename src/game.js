// Fundação multi-jogo. Script SÍNCRONO no <head>, antes de tudo (o CSP 'self'
// impede inline). Site ÚNICO (sleevu.app): o jogo é uma SESSÃO do site, não um
// subdomínio. Quem escolhe um jogo no HUB grava a escolha; as páginas de jogo
// leem essa sessão. Ordem de decisão:
//
//   página neutra (ver isNeutralPage)  -> "hub" (sem jogo, sem catálogo)
//   ?game=<slug> (deep-link / troca)   -> usa e GRAVA a sessão
//   sessão guardada (localStorage)     -> último jogo escolhido
//   página de jogo sem sessão          -> "pokemon" (padrão)
//
// O catálogo é injetado por aqui (em vez de <script src="data/..."> fixo) porque
// o MESMO HTML serve todos os jogos — o caminho dos dados sai do `dataDir` do
// jogo em runtime. Cada <script> declara o que precisa em data-catalog=
// "cards,indexes,...". Consumidores (shared.js) esperam window.SLEEVU.catalogReady.
(function () {
  // Registro central de jogos. dataDir do Pokémon = raiz de hoje (não move nada).
  var GAMES = {
    // Início/HUB: não é um jogo — não tem catálogo nem dados próprios.
    hub: { slug: "hub", name: "Sleevu", isHub: true },
    pokemon: { slug: "pokemon", name: "Pokémon", dataDir: "data/" },
    lorcana: { slug: "lorcana", name: "Lorcana", dataDir: "data/lorcana/" },
    onepiece: { slug: "onepiece", name: "One Piece", dataDir: "data/onepiece/" },
    magic: { slug: "magic", name: "Magic: The Gathering", dataDir: "data/magic/" }, // Scryfall (catálogo EN; pt-BR fase 2)
    fab: { slug: "fab", name: "Flesh and Blood", dataDir: "data/fab/" }, // TCGCSV cat. 62 (EN-só por design da LSS)
    gundam: { slug: "gundam", name: "Gundam Card Game", dataDir: "data/gundam/" }, // TCGCSV cat. 86 (Bandai, EN)
    swu: { slug: "swu", name: "Star Wars: Unlimited", dataDir: "data/swu/" }, // TCGCSV cat. 79 (FFG, EN; Hyperspace/Showcase = cartas próprias)
    cyberpunk: { slug: "cyberpunk", name: "Cyberpunk TCG", dataDir: "data/cyberpunk/" }, // TCGCSV cat. 92 (Weird Co. 2026, EN; edições Beta e Retail = sets próprios)
    sorcery: { slug: "sorcery", name: "Sorcery: Contested Realm", dataDir: "data/sorcery/" }, // TCGCSV cat. 77 (Erik's Curiosa 2023, EN; foil é outro produto, o sync junta)
    dbs: { slug: "dbs", name: "Dragon Ball Super Card Game Masters", dataDir: "data/dbs/" }, // TCGCSV cat. 27 (Bandai 2017+, "Masters" desde 2022; só a edição EN)
    dbfw: { slug: "dbfw", name: "Dragon Ball Fusion World", dataDir: "data/dbfw/" }, // TCGCSV cat. 80 (Bandai, EN; Fusion World, ≠ Masters)
    ygo: { slug: "ygo", name: "Yu-Gi-Oh!", dataDir: "data/ygo/" }, // TCGCSV cat. 2 (Konami, EN; ~46k cartas, padrão Magic: chunks versionados)
    digimon: { slug: "digimon", name: "Digimon Card Game", dataDir: "data/digimon/" }, // TCGCSV cat. 63 (Bandai 2020+, EN)
    riftbound: { slug: "riftbound", name: "Riftbound", dataDir: "data/riftbound/" }, // TCGCSV cat. 89 (Riot — League of Legends, EN)
    unionarena: { slug: "unionarena", name: "Union Arena", dataDir: "data/unionarena/" }, // TCGCSV cat. 81 (Bandai, EN; um set por anime)
    narutocg: { slug: "narutocg", name: "Naruto Card Game", dataDir: "data/narutocg/" }, // TCGCSV cat. 93 (Bandai, lançamento mundial 2027; até 11/11/2026, a linha nrt-ncg do naruto)
    naruto: { slug: "naruto", name: "Naruto Card Game", dataDir: "data/naruto/" },   // vintage Bandai 2003–2006 e as linhas dele (Data Carddass, CCG, 疾風伝)
    hxh: { slug: "hxh", name: "Hunter × Hunter", dataDir: "data/hxh/" },             // vintage Bandai 1999–2001: só o Carddass Hyper Battle (o Miracle Battle que ele já teve virou o jogo mbc em 2026-10-01)
    dbc: { slug: "dbc", name: "Dragon Ball Carddass", dataDir: "data/dbc/" },       // vintage Bandai 1988–1997 (本弾 e 特別弾)
    // As três séries paralelas do Carddass, jogos próprios desde 2026-11-13
    // (até ali, séries do dbc; os ids dbc-sb…/dbc-va…/dbc-bw… ficaram).
    dbsb: { slug: "dbsb", name: "Dragon Ball Super Battle", dataDir: "data/dbsb/" },       // vintage Bandai 1991–1997
    dbva: { slug: "dbva", name: "Dragon Ball Visual Adventure", dataDir: "data/dbva/" },   // vintage Bandai 1991–1995
    dbbw: { slug: "dbbw", name: "Dragon Ball Super Barcode Wars", dataDir: "data/dbbw/" }, // vintage Bandai 1992–1993
    wow: { slug: "wow", name: "World of Warcraft TCG", dataDir: "data/wow/" },     // vintage Upper Deck/Cryptozoic 2006–2013, TCGCSV cat. 13 (EN, com preço)
    lotr: { slug: "lotr", name: "The Lord of the Rings TCG", dataDir: "data/lotr/" }, // vintage Decipher 2001–2007 (banco do Player's Council)
    dbz: { slug: "dbz", name: "Dragon Ball Z CCG", dataDir: "data/dbz/" }, // vintage Score 2000–2006: DBZ CCG, GT TCG e o DBZ TCG de 2005 (galerias do retrodbzccg)
    harrypotter: { slug: "harrypotter", name: "Harry Potter TCG", dataDir: "data/harrypotter/" }, // vintage Wizards of the Coast 2001–2002 (hpjson; premium = cartas próprias)
    weiss: { slug: "weiss", name: "Weiß Schwarz", dataDir: "data/weiss/" }, // TCGCSV cat. 20 (Bushiroad, só a edição EN, 2013+; paralelas = cartas próprias)
    godzilla: { slug: "godzilla", name: "Godzilla Card Game", dataDir: "data/godzilla/" }, // TCGCSV cat. 88 (Bushiroad/Yuhodo 2025, só a edição EN; paralelas = cartas próprias)
    fftcg: { slug: "fftcg", name: "Final Fantasy TCG", dataDir: "data/fftcg/" }, // TCGCSV cat. 24 (Square Enix 2016+, os Opus; Full Art = carta própria)
    grandarchive: { slug: "grandarchive", name: "Grand Archive TCG", dataDir: "data/grandarchive/" }, // TCGCSV cat. 74 (Weebs of the Shore 2023+, EN; versão de colecionador = carta própria)
    hololive: { slug: "hololive", name: "hololive Official Card Game", dataDir: "data/hololive/" }, // TCGCSV cat. 87 (Bushiroad/COVER 2025+, só a edição EN; reimpressão e arte alternativa = cartas próprias)
    shadowverse: { slug: "shadowverse", name: "Shadowverse: Evolve", dataDir: "data/shadowverse/" }, // TCGCSV cat. 73 (Bushiroad/Cygames 2023+, só a edição EN; Premium, SL e Evolved = cartas próprias)
    narutomythos: { slug: "narutomythos", name: "Naruto Mythos TCG", dataDir: "data/narutomythos/" }, // galeria oficial (Cicaboom 2026+, EN; a 2ª edição do Set 1 = set próprio; sem preço)
    herorush: { slug: "herorush", name: "Marvel Hero Rush", dataDir: "data/herorush/" }, // API do site oficial (marvelherorush.com, 2026+, EN; imagem só pelo espelho: a URL da fonte é assinada e vence; sem preço)
    ikorr: { slug: "ikorr", name: "Rush of Ikorr", dataDir: "data/ikorr/" }, // TCGCSV cat. 94 (Upper Deck 2025+, EN; o Fracture e o Rapture Foil = versões da carta, não cartas próprias)
    narutokayou: { slug: "narutokayou", name: "Naruto Kayou", dataDir: "data/narutokayou/" }, // kayouofficial.com (Kayou, só a edição em inglês, 2025+; coleção, não jogo de mesa; sem preço)
    vanguard: { slug: "vanguard", name: "Cardfight!! Vanguard", dataDir: "data/vanguard/" }, // TCGCSV cat. 16 (Bushiroad 2011+, as cinco eras, só a edição EN; paralelas = cartas próprias)
    duelmasters: { slug: "duelmasters", name: "Duel Masters", dataDir: "data/duelmasters/" }, // banco oficial da Takara Tomy + preço da Yuyu-tei (o jogo japonês, 2002+; fora da TCGCSV)
    palworld: { slug: "palworld", name: "Palworld Official Card Game", dataDir: "data/palworld/" }, // TCGCSV cat. 91 (Bushiroad/Pocketpair 2026, EN; a 2ª edição do BP01 = set próprio)
    mbc: { slug: "mbc", name: "Miracle Battle Carddass", dataDir: "data/mbc/" }, // vintage Bandai 2009–2014, crossover da Jump (7 séries; tcg-db)
    cdm: { slug: "cdm", name: "Carddass Masters", dataDir: "data/cdm/" }, // vintage Bandai 1996–2009, uma seção por IP (Evangelion e HxH; fontes no sync-carddass-masters.mjs)
    gcd: { slug: "gcd", name: "Gundam Carddass", dataDir: "data/gcd/" }, // vintage Bandai 1988–1997, uma seção por série (animecollection.fr + 80storage; nome transcrito dos scans)
    narutoboruto: { slug: "narutoboruto", name: "Naruto Boruto Card Game", dataDir: "data/narutoboruto/" }, // vintage Bandai 2019–2020, Chrono Clash System (TCGCSV cat. 60: só as Tournament Pack Cards; sem preço)
    narutotc: { slug: "narutotc", name: "Naruto Trading Cards", dataDir: "data/narutotc/" }, // vintage Amada/Ensky 2004–2005, cartas de coleção: Etching Card Collection 1–3 e 忍術大全 (lista do 火の国庵; sem imagem, sem preço)
    gw: { slug: "gw", name: "Gundam War", dataDir: "data/gw/" }, // vintage Bandai 1999–2011, o TCG japonês (listas do site oficial; foto dos anúncios do Suruga-ya)
    seiya: { slug: "seiya", name: "Saint Seiya Carddass", dataDir: "data/seiya/" }, // vintage Bandai 1988–2023: Carddass, Saint Paradise e Reborn (animecollection.fr; nome transcrito dos scans)
    seiyatc: { slug: "seiyatc", name: "Saint Seiya Trading Collection", dataDir: "data/seiyatc/" }, // vintage Amada 2000–2003 (sync-saint-seiya.mjs)
    seiyacr: { slug: "seiyacr", name: "Saint Seiya Crusade", dataDir: "data/seiyacr/" }, // vintage Bandai 2012–2014, o TCG do sistema Crusade (sync-saint-seiya.mjs)
    fma: { slug: "fma", name: "Fullmetal Alchemist Carddass", dataDir: "data/fma/" }, // vintage Bandai 2004–2005: Alchemic Card Battle e as placas da Jumbo Carddass (animecollection.fr; nome transcrito dos scans)
    pcd: { slug: "pcd", name: "Pokémon Carddass", dataDir: "data/pcd/" }, // vintage Bandai 1996–1997: as Partes 1–4 da Carddass com os 151 (checklists impressos + animecollection.fr)
    pcda: { slug: "pcda", name: "Pokémon Carddass Anime Collection", dataDir: "data/pcda/" }, // vintage Bandai 1998–1999: as Partes 1–8 da série do anime (grades do blog ひみつつうしんのカードダス自販機; nome transcrito das cartas)
    // Em preparação (catálogo ainda vazio; sem tile no hub nem endereço em /games):
    jump: { slug: "jump", name: "JUMP", dataDir: "data/jump/" }            // promos curadas (Jump Festa, V-Jump…)
  };

  // Allowlist REAL: `GAMES[q]` sozinho deixa passar chave de protótipo
  // (?game=constructor, toString, __proto__…) — truthy, isHub undefined, e o
  // valor ia parar no localStorage e travava toda visita futura com "0 cartas".
  // indexOf num array de slugs não tem esse furo.
  var GAME_SLUGS = Object.keys(GAMES);
  function isRealGame(g) { return GAME_SLUGS.indexOf(g) >= 0 && !GAMES[g].isHub; }

  // Endereço público de cada jogo: /games/<url> é a tela de Sets dele
  // (2026-09-30). Cópia do registro de functions/_lib/jogos.js (este arquivo é
  // script clássico e não importa módulo); tests/games-url.test.mjs trava as
  // duas iguais. [url, jogo, linha, prefixos dos setIds da linha].
  var URL_DOS_JOGOS = [
    ["pokemon", "pokemon"], ["magic-the-gathering", "magic"], ["disney-lorcana", "lorcana"],
    ["one-piece-card-game", "onepiece"], ["riftbound", "riftbound"], ["star-wars-unlimited", "swu"],
    ["gundam-card-game", "gundam"], ["flesh-and-blood", "fab"], ["yu-gi-oh", "ygo"],
    ["dragon-ball-fusion-world", "dbfw"], ["digimon-card-game", "digimon"], ["union-arena", "unionarena"],
    ["cyberpunk-tcg", "cyberpunk"], ["sorcery-contested-realm", "sorcery"], ["naruto-card-game", "narutocg"],
    ["weiss-schwarz", "weiss"], ["godzilla-card-game", "godzilla"], ["palworld-official-card-game", "palworld"], ["final-fantasy-tcg", "fftcg"], ["grand-archive", "grandarchive"], ["hololive-official-card-game", "hololive"], ["shadowverse-evolve", "shadowverse"], ["cardfight-vanguard", "vanguard"], ["duel-masters", "duelmasters"],
    ["naruto-mythos-tcg", "narutomythos"], ["naruto-kayou", "narutokayou"], ["marvel-hero-rush", "herorush"], ["rush-of-ikorr", "ikorr"], ["dragon-ball-super-card-game", "dbs"],
    // Daqui em diante, os VINTAGE (o `vintage` do registro): o PRIMEIRO_VINTAGE
    // abaixo é a posição desta linha, e o teste confere um por um.
    ["gundam-carddass", "gcd"], ["saint-seiya-carddass", "seiya"],
    ["gundam-war", "gw"],
    ["dragon-ball-carddass", "dbc"], ["dragon-ball-visual-adventure", "dbva"], ["dragon-ball-super-battle", "dbsb"],
    ["dragon-ball-super-barcode-wars", "dbbw"], ["pokemon-carddass", "pcd"], ["pokemon-carddass-anime-collection", "pcda"], ["hunter-x-hunter-carddass", "hxh"],
    ["one-piece-carddass", "onepiece", "opcd", "opcd-"], ["lord-of-the-rings-tcg", "lotr"], ["harry-potter-tcg", "harrypotter"],
    ["dragon-ball-z-ccg", "dbz"], ["saint-seiya-trading-collection", "seiyatc"],
    ["one-piece-card-game-2002", "onepiece", "op2002", "op2002-"],
    ["naruto-card-game-2002", "naruto"], ["fullmetal-alchemist-carddass", "fma"], ["naruto-data-carddass", "naruto", "nrt-dc", "nrt-dc-,nrt-nf-,nrt-nx-"],
    ["naruto-ccg", "naruto", "nrt-ccg", "nrt-ccg-"], ["world-of-warcraft-tcg", "wow"],
    ["naruto-shippuden-card-game", "naruto", "nrt-scg", "nrt-scg-"], ["miracle-battle-carddass", "mbc"],
    ["saint-seiya-crusade", "seiyacr"],
    ["naruto-trading-cards", "narutotc"],
    ["naruto-boruto-card-game", "narutoboruto"],
    ["carddass-masters", "cdm"]
  ];
  // Quantos jogos em atividade vêm antes do primeiro vintage na lista acima.
  // É por ele que o menu sabe acender "Vintage", e não "Jogos", na tela de um
  // jogo que saiu de linha (SLEEVU.vintage, lido pelo shared.js).
  var PRIMEIRO_VINTAGE = 29;
  // Linha que virou seção de outra (o LINE_ALIASES do shared.js).
  var LINHA_APELIDO = { "nrt-nf": "nrt-dc", "nrt-nx": "nrt-dc" };
  // Linha que virou JOGO (o LINHAS_VIRARAM_JOGO do functions/_lib/jogos.js): o
  // Miracle Battle era linha do One Piece, do Naruto e do HxH até 2026-10-01; o
  // gcd, do gundam por um dia (10/11/2026); o narutocg (NARUTO CARD GAME de
  // 2027), a linha nrt-ncg do naruto até 11/11/2026.
  var LINHA_VIROU_JOGO = { "op-mb": "mbc", "nrt-mb": "mbc", "hxh-mb": "mbc", "gcd": "gcd", "nrt-ncg": "narutocg" };
  // /games/<url>, /games/<url>/<set> e /games/<url>/<set>/<carta>. O "_id" do
  // link de compartilhar não casa (tem "_"): ele é sempre um 301 da borda.
  var CAMINHO_DO_JOGO = /^\/games\/([a-z0-9-]+)(\/[a-z0-9-]+){0,2}\/?$/;
  function urlDoJogo(game, linha) {
    if (LINHA_VIROU_JOGO.hasOwnProperty(linha)) return urlDoJogo(LINHA_VIROU_JOGO[linha], "");
    var l = LINHA_APELIDO[linha] || linha || "";
    for (var i = 0; i < URL_DOS_JOGOS.length; i++) {
      var j = URL_DOS_JOGOS[i];
      if (j[1] === game && (j[2] || "") === l) return "/games/" + j[0];
    }
    return l ? urlDoJogo(game, "") : "";
  }
  // Em que /games/<url> mora um set: o da linha cujo prefixo casa com o setId,
  // senão o do jogo (a mesma régua do urlDoSet do servidor).
  function urlDoSet(game, setId) {
    var id = String(setId || "");
    for (var i = 0; i < URL_DOS_JOGOS.length; i++) {
      var j = URL_DOS_JOGOS[i];
      if (j[1] !== game || !j[3]) continue;
      var pre = j[3].split(",");
      for (var k = 0; k < pre.length; k++) if (id.indexOf(pre[k]) === 0) return "/games/" + j[0];
    }
    return urlDoJogo(game, "");
  }
  // O jogo (ou a linha, ou o set) mora no menu Vintage? A posição do endereço
  // dele no URL_DOS_JOGOS, a mesma régua do SLEEVU.vintage, mas sem depender
  // do endereço aberto (a tela do set também abre por ?type=set&setId=). As
  // grades de cartas abrem na Ordem do set nos vintage e no Preço nos outros
  // (2026-11-29, src/ordenar.js).
  function vintageDoEndereco(url) {
    for (var i = 0; i < URL_DOS_JOGOS.length; i++) {
      if ("/games/" + URL_DOS_JOGOS[i][0] === url) return i >= PRIMEIRO_VINTAGE;
    }
    return false;
  }
  function vintageDoJogo(game, linha) { return vintageDoEndereco(urlDoJogo(game, linha || "")); }
  function vintageDoSet(game, setId) { return vintageDoEndereco(urlDoSet(game, setId)); }
  // /games/<url> aberto: [jogo, linha]. null fora da árvore ou em url que não
  // é do registro (apelido já saiu da borda como 301). Vale também pros níveis
  // de baixo, a tela do set e a da carta (/games/<url>/<set>[/<carta>], desde
  // 2026-10-01): o jogo e a linha são os do 1º segmento.
  function jogoDoCaminho() {
    var m = CAMINHO_DO_JOGO.exec(location.pathname || "");
    if (!m) return null;
    for (var i = 0; i < URL_DOS_JOGOS.length; i++) {
      if (URL_DOS_JOGOS[i][0] === m[1]) return [URL_DOS_JOGOS[i][1], URL_DOS_JOGOS[i][2] || "", i >= PRIMEIRO_VINTAGE];
    }
    return null;
  }
  // Endereço de /games que a borda não entrega como página: apelido (/games/magic),
  // nome antigo, set que mudou de jogo. Com rede ela responde 301 (ou 404); se a tela
  // abriu assim mesmo, é a cópia de reserva que o service worker põe na hora pra quem já
  // está navegando no site (reservaDaNavegacao, sw.js). Até 26/12/2026 ela ficava:
  // /games/magic abria os Sets do último jogo visto, e /games/mtg/<set>, uma tela vazia.
  // Recarregar é o pedido que o service worker leva pra rede (pediuDeNovo), e aí o
  // redirecionamento vale. Uma vez só: sem rede a reserva volta e a tela segue como dá.
  function pedeNaRede() {
    try {
      var nav = performance.getEntriesByType("navigation")[0];
      if (nav && nav.type !== "reload") location.reload();
    } catch (e) { /* navegador sem isso: fica a reserva */ }
  }
  var linhaDaUrl = ""; // linha vinda de /games/<url> (o shared.js lê via SLEEVU.line)
  var vintageDaUrl = false; // /games/<url> de um jogo vintage (SLEEVU.vintage)

  var GAME_KEY = "tcg-collector-game-v1"; // sessão: jogo escolhido por último
  function readSession() {
    try { var g = localStorage.getItem(GAME_KEY); return isRealGame(g) ? g : null; } catch (e) { return null; }
  }
  function writeSession(g) {
    try { localStorage.setItem(GAME_KEY, g); } catch (e) { /* storage bloqueado: ignora */ }
  }
  // Páginas neutras: as que NÃO são de um jogo só. A Início e o HUB (que são a
  // porta de entrada), a busca global (Explorar), os Decks (galeria e "Meus
  // decks" mostram deck de qualquer jogo) e TODAS as páginas pessoais — elas
  // leem os 13 jogos de uma vez (stores mesclados + loadOwnedAcrossGames) e
  // filtram por jogo DENTRO da página. Aqui a sessão não é usada pra nada, e
  // carimbar ?game= (ver stampGame) só sujava o link que a pessoa copia: abrir
  // /collection e ver "?game=pokemon" na barra dá a entender que a página está
  // presa no Pokémon, quando o filtro dela começa em "Todos".
  // Cobre URL limpa do Cloudflare (/, /index, /decks) e o .html.
  // As ferramentas (2026-10-01: /tools, /condition, /centering, /sleeves) são
  // neutras também: o HTML delas já dizia "página NEUTRA", mas faltavam aqui,
  // e o /condition público saía com ?game= no link que a pessoa copia.
  function isNeutralPage() {
    var p = (location.pathname || "").replace(/\/+$/, "");
    return p === "" || /\/(index|home|hub|vintage|explore|search|account|dashboard|badges|backup|decks|my-decks|collection|portfolio|sales|binders|wishlist|graded|troca|tools|condition|centering|sleeves)(\.html)?$/i.test(p);
  }
  // Porta de entrada (Início/HUB): a única neutra onde ?game= grava a sessão.
  function isEntryPage() {
    var p = (location.pathname || "").replace(/\/+$/, "");
    return p === "" || /\/(index|hub)(\.html)?$/i.test(p);
  }

  function detectGame() {
    // /games/<url>: o jogo está no próprio endereço. Grava a sessão como o
    // ?game= fazia: quem abre a tela de um jogo segue nele pelas outras telas.
    var doCaminho = jogoDoCaminho();
    if (doCaminho) {
      linhaDaUrl = doCaminho[1];
      vintageDaUrl = doCaminho[2];
      writeSession(doCaminho[0]);
      // ?game= e ?line= não valem aqui (o jogo e a linha são os do endereço).
      // Sobra de link velho sai da barra; senão um ?line= solto trocaria a
      // lista de sets debaixo de um endereço que diz outra coisa.
      try {
        var u = new URL(location.href);
        if (u.searchParams.has("game") || u.searchParams.has("line")) {
          u.searchParams.delete("game");
          u.searchParams.delete("line");
          history.replaceState(history.state, "", u.pathname + u.search + u.hash);
        }
      } catch (e) { /* history bloqueado: segue com a barra como veio */ }
      return doCaminho[0];
    }
    if (CAMINHO_DO_JOGO.test(location.pathname || "")) pedeNaRede();
    var q = null;
    try {
      var busca = new URLSearchParams(location.search);
      q = busca.get("game");
      // ?game=onepiece&line=op-mb (link de antes de 2026-10-01): o jogo agora é o mbc.
      if (LINHA_VIROU_JOGO.hasOwnProperty(busca.get("line"))) q = LINHA_VIROU_JOGO[busca.get("line")];
      // ?game=dbc&setId=dbc-sb01 (link de 12/11/2026, quando Super Battle,
      // Visual Adventure e Barcode Wars eram séries do dbc): o jogo do set.
      var serie = q === "dbc" && /^dbc-(sb|va|bw)\d/.exec(busca.get("setId") || "");
      if (serie) q = { sb: "dbsb", va: "dbva", bw: "dbbw" }[serie[1]];
    } catch (e) { /* ignora */ }
    if (isNeutralPage()) {
      // Na porta de entrada, ?game= é intenção ("vim de um link daquele jogo"):
      // grava a sessão pra próxima navegação entrar no jogo certo. Nas DEMAIS
      // neutras (Decks etc.) o ?game= é sobra do carimbo antigo, em links que
      // ainda circulam — trocar a sessão de quem abre seria efeito colateral.
      if (isRealGame(q) && isEntryPage()) writeSession(q);
      return "hub";
    }
    if (q === "hub") return "hub";                              // deep-link legado (?game=hub): sessão neutra
    if (isRealGame(q)) { writeSession(q); vaiProEnderecoDoJogo(q); return q; } // troca/deep-link
    var s = readSession();
    if (s) { if (!vaiProEnderecoDoJogo(s)) stampGame(s); return s; }           // sessão atual
    if (!vaiProEnderecoDoJogo("pokemon")) stampGame("pokemon");
    return "pokemon";                                           // padrão
  }

  // /sets (e /sets?game=x&line=y) é o endereço ANTIGO da tela de Sets. Com
  // rede, a borda já responde 301 pra /games/<jogo>; chega aqui quando o
  // service worker serve a cópia guardada sem ir à rede, e quando /sets vem sem
  // jogo (a tela abre no da sessão). A barra passa pro endereço novo sem
  // recarregar: o que a pessoa copia e o que o "voltar" guarda já é o novo.
  // Depende do <base href="/"> do sets.html: com a barra em /games/…, os
  // caminhos relativos da tela continuam resolvendo na raiz.
  function vaiProEnderecoDoJogo(game) {
    try {
      if (!/^\/sets(\.html)?\/?$/.test(location.pathname || "")) return false;
      var url = new URL(location.href);
      var linha = url.searchParams.get("line") || "";
      var destino = urlDoJogo(game, linha);
      if (!destino) return false;
      // Linha que o registro não conhece cai no jogo principal (como o
      // lineScope faz); a que ele conhece segue valendo pelo SLEEVU.line.
      if (linha && destino !== urlDoJogo(game, "")) linhaDaUrl = LINHA_APELIDO[linha] || linha;
      url.searchParams.delete("game");
      url.searchParams.delete("line");
      history.replaceState(history.state, "", destino + url.search + url.hash);
      return true;
    } catch (e) { return false; }
  }

  // Escreve o jogo resolvido na barra de endereço quando ele NÃO veio da URL.
  // Sem isso, /sets e /detail?type=set&name=X são páginas de SESSÃO: cada
  // visitante abre no último jogo que ele visitou. Compartilhar "os sets do
  // Gundam" entregava os sets do Pokémon pra quem recebesse — e um link de set
  // de outro jogo abria a página vazia, porque o set não existe no catálogo que
  // foi carregado.
  // replaceState (não pushState): não cria entrada no histórico, então o
  // "voltar" do navegador segue funcionando igual. Roda no <head>, antes de
  // qualquer render — a URL já está certa quando a página aparece.
  // As <link rel="canonical"> são fixas e sem query, então o Google continua
  // consolidando tudo numa URL só.
  //
  // EXCEÇÃO: /users/<handle>. O perfil público é a vitrine da PESSOA, não de um
  // jogo — ele já abre em "Todos". Carimbar ali fazia dois estragos: o dono
  // copiava um link sujo (/users/fexpepe?game=onepiece) achando que o perfil
  // estava preso num jogo, e o jogo carimbado era o da sessão de QUEM VISITA —
  // então cada visitante via um sufixo diferente na mesma página.
  // Só o carimbo é suprimido: a detecção de jogo segue igual, então o catálogo
  // carrega como antes e a página não muda de comportamento.
  //
  // MESMA EXCEÇÃO pras páginas que não mostram jogo nenhum (18/11/2026): quem
  // abria sleevu.app/login via "/login?game=pokemon" na barra, e o mesmo valia
  // pra Sobre, FAQ, Ajuda, Privacidade, Termos, Comparar, Ajustes, Novidades,
  // Lançamentos, blog, admin e parceiro. Nenhuma delas lê o jogo da sessão (só
  // o cabeçalho lê, e ele segue lendo: a detecção não muda), então o sufixo
  // era só sujeira no link copiado. A 404 não tem caminho fixo (responde em
  // qualquer endereço que não existe), por isso ela se marca no próprio <html>
  // com data-sem-jogo. Em /games/… o jogo é o do endereço: num apelido aberto sem
  // rede, o sufixo dizia outro (/games/swu?game=pokemon).
  var SEM_CARIMBO = /^\/(users|blog|admin|games)\/|^\/(home|login|about|faq|help|privacy|terms|comparar|settings|whats-new|lancamentos|blog|blog-post|blog-editor|admin|parceiro|scanner-fotos)(\.html)?\/?$/i;
  function stampGame(slug) {
    try {
      var url = new URL(location.href);
      if (url.searchParams.get("game")) return;
      if (SEM_CARIMBO.test(url.pathname)) return;
      if (document.documentElement.hasAttribute("data-sem-jogo")) return;
      url.searchParams.set("game", slug);
      history.replaceState(history.state, "", url);
    } catch (e) { /* history bloqueado: segue sem carimbar */ }
  }

  var game = detectGame();
  var cfg = (GAME_SLUGS.indexOf(game) >= 0 && GAMES[game]) || GAMES.pokemon;
  document.documentElement.setAttribute("data-game", cfg.slug);

  // (O handshake do CDN de imagem mora mais abaixo, depois do IMG_MIRROR_HOSTS:
  // ele precisa saber quais hosts o espelho já cobre.)

  // O câmbio agora é da mesma origem. Só o Supabase ainda precisa
  // de conexão antecipada nas páginas com dados da coleção.
  var PAGINAS_COM_DADO = /\/(collection|portfolio|dashboard|sales|graded|wishlist|binders|cards|detail|explore|my-decks|listas)(\.html)?$/i;
  // A tela do set também mora em /games/<jogo>/<set>[/<carta>] (2026-10-01).
  var TELA_DO_SET = /^\/games\/[a-z0-9-]+\/[a-z0-9-]+(\/[a-z0-9-]+)?\/?$/;
  if (PAGINAS_COM_DADO.test(location.pathname) || TELA_DO_SET.test(location.pathname) || /^\/users\//i.test(location.pathname)) {
    var conexao = document.createElement("link");
    conexao.rel = "preconnect";
    conexao.href = "https://dlnalopazitfdgnmdguu.supabase.co";
    conexao.crossOrigin = "anonymous";
    (document.head || document.documentElement).appendChild(conexao);
  }

  // Idioma de CARTA no <html>, ainda no <head>. Não é usado pra traduzir nada
  // aqui — serve pro CSS decidir, ANTES do primeiro paint, se os chips de
  // região (#setRegionChips) aparecem. Antes quem escondia era o app.js depois
  // de montar a página: os chips pintavam, sumiam, e tudo abaixo pulava 38px
  // pra cima. Espelha o default do shared.js ("all" quando não há preferência).
  var cardLang = "all";
  try {
    var savedLang = localStorage.getItem("tcg-collector-card-lang-v1");
    if (savedLang === "zh-tw" || savedLang === "zh-cn") cardLang = "zh";
    else if (savedLang === "all" || ["pt", "en", "ja", "zh"].indexOf(savedLang) >= 0) cardLang = savedLang;
  } catch (e) { /* storage bloqueado: fica em "all" */ }
  document.documentElement.setAttribute("data-cardlang", cardLang);

  // Tipo da página de detalhe (set / pokemon / artist / trainer), carimbado no
  // <html> pelo MESMO motivo do data-cardlang: sai da URL, e sair daqui é sair
  // antes do primeiro paint. Nas páginas de SET o cabeçalho de texto (eyebrow
  // "Set" + título gigante) não existe — o hero logo abaixo já traz o nome —, e
  // o detail.js recolhia os dois só quando executava, DEPOIS do primeiro paint:
  // a faixa do topo pintava alta e larga e depois encolhia, levando junto as
  // abas e a busca, que hoje moram na mesma fileira. Com o carimbo aqui o CSS
  // resolve isso antes de haver o que mover (ver html[data-detail] no
  // styles.css). O detail.js continua marcando `hidden` — este atributo só
  // ganha a corrida do paint, não é a fonte da verdade.
  if (/(^|\/)detail(\.html)?$/.test((location.pathname || "").replace(/\/+$/, ""))) {
    try {
      var dType = new URLSearchParams(location.search).get("type") || "";
      if (/^[a-z]+$/.test(dType)) document.documentElement.setAttribute("data-detail", dType);
    } catch (e) { /* URL estranha: segue sem carimbo, o detail.js recolhe depois */ }
  } else if (TELA_DO_SET.test(location.pathname || "")) {
    // Endereço do set (ou da carta): é sempre a página de SET.
    document.documentElement.setAttribute("data-detail", "set");
  }
  // Rota de CARTA (/games/<jogo>/<set>/<carta>, ou ?card= na tela do set),
  // carimbada antes do primeiro paint (2026-11-10). Quem liga a página da
  // carta é o detail.js (body.carta-pagina), que é defer: até ele rodar a
  // tela pintava como SET, com o lugar reservado do trilho (235 px), e aí
  // trocava pro esqueleto da carta, com o trilho descendo a tela inteira.
  // Medido em produção: CLS de 0,23 no celular e 0,17 no desktop em toda
  // página de carta, que é a maior parte dos endereços do site. Com o carimbo
  // o CSS já esconde a tela do set (html[data-carta] no styles.css); o
  // detail.js tira o atributo quando assume. É a mesma conta que ele faz
  // (rotaDeCarta); se as duas divergirem, o pior caso é o de antes.
  try {
    var rotaSet = TELA_DO_SET.exec(location.pathname || "");
    if ((rotaSet && rotaSet[1])
      || ((rotaSet || document.documentElement.getAttribute("data-detail") === "set") && new URLSearchParams(location.search).get("card"))) {
      document.documentElement.setAttribute("data-carta", "");
      // Link direto de carta já vai abrir o detalhe. Antecipa as lojas
      // enquanto o catálogo carrega, sem pedir o módulo nas outras rotas.
      var lojas = document.createElement("link");
      lojas.rel = "preload";
      lojas.as = "script";
      lojas.href = "src/lojas.js";
      if (document.currentScript && document.currentScript.nonce) lojas.nonce = document.currentScript.nonce;
      (document.head || document.documentElement).appendChild(lojas);
    }
  } catch (e) { /* URL estranha: o detail.js decide depois, como antes */ }

  // Modo manifest (produção): o deploy flipa esta flag pra true (sed em game.js).
  // No modo manifest, cards/indexes/pricing viram os arquivos .generated mesclados.
  var MANIFEST = false; /* SLEEVU_MANIFEST */

  // Hosts de imagem já ESPELHADOS por completo no R2 (img.sleevu.app): o
  // deploy preenche a lista (scripts/apply-img-mirror.mjs) com o status que o
  // job de espelho publica. Vazia = toda imagem vem da origem, como sempre.
  // IMG_MIRROR_GEN: a geração completa de cada host (host -> n), quando passa
  // da 1 — a chave da imagem muda com ela (scripts/lib/img-mirror.mjs).
  // IMG_MIRROR_450: os hosts em que TODA carta já tem a largura intermediária
  // (450): só neles ela entra no srcset da grade.
  var IMG_MIRROR_HOSTS = []; /* SLEEVU_IMG_MIRROR */
  var IMG_MIRROR_GEN = {}; /* SLEEVU_IMG_MIRROR_GEN */
  var IMG_MIRROR_450 = []; /* SLEEVU_IMG_MIRROR_450 */

  // Handshake do CDN de imagem ADIANTADO, só pra ORIGEM que o espelho ainda não
  // cobre. Quem abre um jogo descobre o host da imagem só quando a primeira
  // carta é desenhada, e paga DNS + TCP + TLS inteiros dentro do caminho do
  // LCP; aqui o jogo já é conhecido (isto roda síncrono no head, antes do CSS).
  //
  // 2026-11-22: as dicas eram de ANTES do espelho. O HTML pré-conectava em
  // tcgdex e tcgplayer-cdn e esta tabela em Scryfall, Lorcast e wsrv.nl, mas
  // em produção os seis hosts de carta já saem de img.sleevu.app (a origem
  // virou só a reserva da cadeia de fallback). Resultado medido no pouso frio
  // da carta em 4G lento: a imagem pedida aos 4,2 s só chegava aos 7,3 s, com
  // o handshake do host certo dentro da conta, e duas conexões abertas à toa.
  // Agora a tag do HTML aponta pro espelho e isto abre a origem só quando o
  // host do jogo NÃO está em IMG_MIRROR_HOSTS (dev local, host novo ainda não
  // espelhado, ou host que saiu da lista porque o espelho ficou incompleto).
  // Jogo fora da tabela usa os dois hosts que o HTML tinha: TCGdex (Pokémon) e
  // TCGplayer (os jogos da TCGCSV). Todos estão no img-src/connect-src da CSP
  // (ver _headers). O svgs.scryfall.io (símbolo de set do Magic) não tem
  // espelho: segue sempre.
  var WSRV = ["https://wsrv.nl"];
  var IMG_HOST = {
    magic: ["https://cards.scryfall.io", "https://svgs.scryfall.io"],
    lorcana: ["https://cards.lorcast.io"],
    naruto: WSRV, hxh: WSRV, lotr: WSRV, dbz: WSRV, cdm: WSRV, fma: WSRV, gcd: WSRV,
    dbc: WSRV, dbsb: WSRV, dbva: WSRV, dbbw: WSRV, harrypotter: WSRV,
    // Faltavam (2026-11-22): oito jogos que também só têm imagem pelo wsrv.nl.
    mbc: WSRV, seiya: WSRV, seiyatc: WSRV, seiyacr: WSRV, duelmasters: WSRV,
    herorush: WSRV, narutomythos: WSRV, narutokayou: WSRV
  };
  // SEM crossorigin, igual à tag do HTML: na PRIMEIRA visita — a única em que o
  // handshake pesa — o service worker ainda não controla a página (ele só é
  // registrado no evento load), então as imagens saem pelo <img> comum, que não
  // é CORS. Marcar `anonymous` aqui prepararia um pool de conexão que essa
  // requisição não reusaria, e o TLS sairia duas vezes.
  (IMG_HOST[cfg.slug] || ["https://assets.tcgdex.net", "https://tcgplayer-cdn.tcgplayer.com"]).forEach(function (host) {
    if (IMG_MIRROR_HOSTS.indexOf(host.slice(8)) >= 0) return; // espelhado: a tag do HTML já abriu img.sleevu.app
    var l = document.createElement("link");
    l.rel = "preconnect";
    l.href = host;
    (document.head || document.documentElement).appendChild(l);
  });

  // dataset declarado -> arquivo real (depende do modo). set-id-map e os
  // pokemon-* não são mesclados, então são o mesmo arquivo nos dois modos.
  var FILE = {
    "cards":         MANIFEST ? "manifest.generated.js" : "cards.js",
    "indexes":       MANIFEST ? "indexes.generated.js"  : "indexes.js",
    "pricing":       MANIFEST ? "pricing.generated.js"  : "pricing.js",
    "set-id-map":    "set-id-map.js",
    "pokemon-names": "pokemon-names.js",
    "pokemon-types": "pokemon-types.js"
  };

  // `indexes` inteiro tem ~800KB e nenhuma página usa mais de duas chaves. O
  // token `indexes:<chave>` pega só uma fatia (ver writeSplitIndexes no
  // sync-common). `indexes:auto` é da detail.html, que só sabe de qual índice
  // precisa lendo o ?type= da URL.
  //
  // A tela de SET não lê fatia nenhuma (2026-10-08): ela resolve tudo pelo
  // manifest e pelo chunk do set; o detail.js só usa índice nas telas de
  // Pokémon, artista e treinador. Antes o `set` pedia a fatia `sets` (102 KB
  // no Pokémon, 122 KB no Magic) e, no endereço /games/<jogo>/<set> — que não
  // tem ?type= —, caía no padrão `pokedex` (224 KB, 926 KB de JSON no
  // Pokémon). Como o catalogReady espera todos os arquivos, o chunk do set só
  // começava a descer depois dela: medido em produção, +1,1 s no primeiro
  // tile no 4G lento. O tipo da tela também vai pro window.SLEEVU.tipo, que é
  // por onde o shared.js acende a aba certa (Sets) no endereço sem ?type=.
  var AUTO_INDEX = { artist: "artists", trainer: "trainers", set: "" };
  function tipoDaTela() {
    if (TELA_DO_SET.test(location.pathname || "")) return "set";
    try { return new URLSearchParams(location.search).get("type") || ""; } catch (e) { return ""; }
  }
  function autoIndexKey() {
    var type = tipoDaTela();
    return Object.prototype.hasOwnProperty.call(AUTO_INDEX, type) ? AUTO_INDEX[type] : "pokedex";
  }
  function fileFor(token) {
    if (token.slice(0, 8) === "indexes:") {
      var key = token.slice(8);
      if (key === "auto") key = autoIndexKey();
      if (!key) return null;
      // .json: entra por fetch + JSON.parse (ver loadJson), não por <script>.
      return "indexes-" + key + (MANIFEST ? ".generated.json" : ".json");
    }
    // pokemon-names/-types só existem em data/ (Pokémon). A detail.html e a
    // pokedex.html declaram os dois pra qualquer jogo, e em Lorcana/Magic/etc.
    // isso virava um 404 por pageview — round-trip jogado fora.
    if (token.slice(0, 8) === "pokemon-" && cfg.slug !== "pokemon") return null;
    // Os nomes das espécies só servem ao hero da tela de POKÉMON (anterior e
    // próximo) e à Pokédex: na tela de set eram 17 KB a mais no caminho.
    if (token === "pokemon-names" && tipoDaTela() === "set") return null;
    // set-id-map é a MESMA história e faltava a guarda: o de-para de id de set
    // pro fallback de imagem EN só existe no Pokémon (build-set-id-map.mjs), mas
    // detail/sets/cards declaram o token pra todo jogo — 11 dos 12 pagavam um
    // 404 por pageview.
    if (token === "set-id-map" && cfg.slug !== "pokemon") return null;
    return FILE[token] || null;
  }

  var me = document.currentScript;
  var list = ((me && me.getAttribute("data-catalog")) || "")
    .split(",").map(function (s) { return s.trim(); }).filter(Boolean);

  // Injeta TODOS os scripts de uma vez. `async = false` em script injetado
  // significa "execute na ordem de inserção", NÃO "baixe um de cada vez" — os
  // downloads acontecem em paralelo e só a execução é serializada. Antes cada
  // arquivo só era inserido no onload do anterior, o que virava uma cascata de
  // 4 round-trips (cards -> indexes -> set-id-map -> pricing) antes de a página
  // poder desenhar qualquer coisa.
  // catalogReady resolve quando o último terminar, inclusive após a
  // tentativa extra. Uma fatia opcional ausente ainda permite navegar.
  var resolveReady;
  var catalogReady = new Promise(function (res) { resolveReady = res; });
  var catalogoAtrasado = false; // o teto soltou o catalogReady com arquivo pendente (ver abaixo)
  // Dedupe: a detail.html pede `indexes:auto` + `indexes:sets`, e com ?type=set
  // os dois resolvem pro mesmo arquivo.
  var files = [];
  if (cfg.dataDir) {
    for (var i = 0; i < list.length; i++) {
      var f = fileFor(list[i]);
      if (f && files.indexOf(f) === -1) files.push(f);
    }
  }
  // O mesmo carregador atende o jogo da tela e as consultas a outros
  // jogos da coleção. Só há segunda transferência se a primeira falhar.
  // Cada arquivo baixa em paralelo e só libera o catalogReady uma vez.
  function carregaDado(src, fim) {
    var json = src.slice(-5) === ".json";
    var manifesto = /\/manifest\.generated\.js$/.test(src);
    var nome = manifesto ? "Manifesto do catálogo" : json ? "Índice do catálogo" : "Script do catálogo";
    function tenta(repetiu) {
      var url = src + (repetiu ? "?sleevu_retry=1" : "");
      function conclui(ok) {
        if (!ok && !repetiu) {
          setTimeout(function () { tenta(true); }, 350);
          return;
        }
        fim(ok);
        if (repetiu && window.__sleevuErroPoe) {
          window.__sleevuErroPoe({ k: ok ? "recuperado" : "persistente", m: nome, s: src.split(/[?#]/)[0] });
        }
      }
      if (json) {
        var key = src.split("/").pop().replace(/^indexes-/, "").replace(/\.generated/, "").replace(/\.json$/, "");
        if (key === "totals") key = "pokemonTotals";
        fetch(url)
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            if (!data || typeof data !== "object") return false;
            window.TCG_INDEXES = window.TCG_INDEXES || {};
            window.TCG_INDEXES[key] = data;
            return true;
          })
          .then(conclui, function () { conclui(false); });
        return;
      }
      var s = document.createElement("script");
      s.__sleevuTentativa = true;
      s.src = url;
      s.async = false;
      s.onload = function () {
        conclui(!manifesto || !!(window.TCG_MANIFEST && Array.isArray(window.TCG_MANIFEST.sets)));
      };
      s.onerror = function () { conclui(false); };
      (document.head || document.documentElement).appendChild(s);
    }
    tenta(false);
  }

  // Hub (sem dataDir) e páginas sem catálogo resolvem na hora.
  if (!files.length) resolveReady();
  else {
    var pending = files.length;
    var done = function () { if (--pending === 0) resolveReady(); };
    // TETO (2026-10-08): um <script> de catálogo cuja conexão pendura (nem
    // load, nem error) segurava o catalogReady pra sempre — a grade ficava em
    // esqueleto com "Carregando", sem erro nem saída, e o cartão de emergência
    // não aparece porque o app já subiu. Passados 30 s (folga até pra rede
    // muito fraca) ele resolve assim mesmo e marca o atraso: sem o manifest,
    // o shared.js (awaitCatalog) vira o erro com "Tentar de novo".
    setTimeout(function () {
      if (pending > 0) { catalogoAtrasado = true; resolveReady(); }
    }, 30000);
    files.forEach(function (file) {
      carregaDado(cfg.dataDir + file, done);
    });
  }

  window.SLEEVU = {
    game: cfg.slug,
    name: cfg.name,
    dataDir: cfg.dataDir,
    manifest: MANIFEST,
    imgMirrorHosts: IMG_MIRROR_HOSTS,
    imgMirrorGen: IMG_MIRROR_GEN,
    imgMirror450: IMG_MIRROR_450,
    catalogReady: catalogReady,
    carregaDado: carregaDado,
    exigeManifesto: MANIFEST && files.indexOf(FILE.cards) >= 0,
    get catalogoAtrasado() { return catalogoAtrasado; },
    // "set" no endereço /games/<jogo>/<set>[/<carta>], senão o ?type= (ver tipoDaTela).
    tipo: tipoDaTela(),
    // O registro INTEIRO, não só o jogo da sessão: nas páginas neutras a sessão
    // é "hub" (name = "Sleevu"), mas elas mostram todos os jogos e precisam do
    // nome de cada um. O CSV do Portfólio lê daqui (csvGameName no portfolio.js).
    games: GAMES,
    // Linha vinda do endereço (/games/naruto-data-carddass): o lineParamOf do
    // shared.js lê daqui antes do ?line=.
    line: linhaDaUrl,
    // O endereço aberto é de um jogo vintage (/games/dragon-ball-carddass e os
    // níveis de baixo): o menu acende "Vintage" no lugar de "Jogos".
    vintage: vintageDaUrl,
    // Endereço da tela de Sets de um jogo (e linha), e o de um set: os links
    // da tela de Sets, do hub e do "compartilhar" saem daqui.
    urlDoJogo: urlDoJogo,
    urlDoSet: urlDoSet,
    // A tabela inteira: o controle dos pais (src/responsavel.js) lista os jogos
    // por ela e guarda os endereços dos liberados.
    enderecos: URL_DOS_JOGOS,
    // O detail.js chama quando o set do endereço não existe no mapa do jogo.
    pedeNaRede: pedeNaRede,
    // O jogo/linha ou o set é vintage (menu Vintage): a ordem padrão da grade.
    vintageDoJogo: vintageDoJogo,
    vintageDoSet: vintageDoSet,
    // Origem dos links que saem daqui pra outra pessoa (compartilhar binder,
    // deck, coleção, carta).
    origem: location.origin
  };
})();
