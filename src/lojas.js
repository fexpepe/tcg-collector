// Links de compra do detalhe da carta. Carregado pelo preview e guardado
// pelo service worker para abrir também sem rede.
(function () {
  const { cardCode, isVintageCard, t, escapeAttribute, escapeHtml } = window.TCGShared;
  const { currentGame, ligaPokemonQuery, paddedCardQuery, brSearchName, cardSearchQuery } = window.TCGShared._nucleo;

  // Busca da carta nos marketplaces brasileiros (não têm API pública; o link
  // abre a busca pra conferir o preço e digitar no campo manual). Cada um tem
  // sua própria formatação de número (ver as buscas do núcleo em shared.js).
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

  window.TCGLojas = { brMarketplaceLinks, cardmarketUrl };
})();
