// Facetas da página de SET e o TIPO principal da carta, por jogo — usados só
// pelo detalhe do set (detail.js) e pelo construtor de decks (decks.js). Saiu do
// shared.js em 2026-09-14: ~200 linhas de tabela que as outras 30 páginas
// baixavam sem usar. Carregado estático por detail.html, decks.html e
// my-decks.html, depois do shared.js; treatLabel/TREAT_NOISE ficaram no núcleo
// porque o popup da carta (que abre em qualquer página) também os usa.
(function () {
  const S = window.TCGShared;
  if (!S) return;
  const { TREAT_NOISE, t, treatLabel } = S;

  // ── Facetas da página de SET, por jogo ─────────────────────────────────────
  // Configurado UMA vez por jogo e valendo pra todo set dele — presente e
  // futuro: a lista de opções de cada faceta sai das cartas que a página
  // carregou, não de uma lista fixa. Set novo do Magic já nasce filtrável, e
  // uma raridade/cor/tratamento inédito aparece sozinho.
  //
  // Contrato de cada faceta:
  //   key      identificador (vai pro estado da página)
  //   labelKey chave i18n do título do grupo
  //   of(card) valores DA CARTA nessa faceta (array; várias = a carta conta em
  //            todas — ex.: "Artifact Creature" é Artefato E Criatura)
  //   label(v) rótulo de uma opção
  //   order    ordem fixa das opções conhecidas; o que não está aqui vai pro
  //            fim, em ordem alfabética (é o que faz token novo aparecer)
  //
  // Magic: os quatro campos abaixo existem no catálogo (sync-magic.mjs) —
  // rarity/cardType em 100% das cartas, color ausente = incolor, e `treat`
  // (tratamento) só nas impressões especiais. "Impressões"
  // (lançamento/relançamento) NÃO entra: o Scryfall tem `reprint`, mas a gente
  // não grava, e o Fernando dispensou.
  const MTG_COLOR = { W: "white", U: "blue", B: "black", R: "red", G: "green" };
  function mtgColorBucket(card) {
    const cores = String(card.color || "").split(";").filter(Boolean);
    if (cores.length > 1) return "multi";
    if (cores.length === 1) return MTG_COLOR[cores[0]] || "colorless";
    // Sem cor: terreno é categoria própria (é o que o jogador procura), o resto
    // é incolor (artefatos, Eldrazi…).
    return /\bland\b/i.test(String(card.cardType || "")) ? "land" : "colorless";
  }
  // Tipos de carta do Magic, em ordem canônica (os oito primeiros são o que
  // aparece num deck de verdade; o resto existe em produto de brincadeira/
  // suplemento e entra só pra não sobrar type_line crua na lista).
  const MTG_TYPES = [
    "creature", "instant", "sorcery", "artifact", "enchantment", "land", "planeswalker", "battle",
    "kindred", "tribal", "conspiracy", "dungeon", "phenomenon", "plane", "scheme", "vanguard", "emblem"
  ];
  // As 17 RegExp compiladas UMA vez (2026-10-08): eram montadas por carta, 17
  // por carta a cada contagem da faceta — num set grande, dezenas de milhares.
  const MTG_TYPE_RE = MTG_TYPES.map((tipo) => [tipo, new RegExp(`\\b${tipo}\\b`)]);
  function mtgTypeBuckets(card) {
    const linha = String(card.cardType || "").toLowerCase();
    // Uma carta pode ser vários tipos ("Artifact Creature", "Land Creature").
    const achados = MTG_TYPE_RE.filter(([, re]) => re.test(linha)).map(([tipo]) => tipo);
    if (achados.length) return achados;
    // "Summon — Dinosaur" / "Summon Wolf": grafia dos anos 90 (Legends/The Dark)
    // pro que hoje é Creature. Sem isto cada Summon virava um tipo só dele.
    if (/^summon\b/.test(linha)) return ["creature"];
    return [];
  }
  // Helpers das facetas fora do Magic. Valor multi vira uma opção POR PARTE
  // ("Green;Red" do One Piece/Digimon, "Amber/Steel" dos dual-ink do Lorcana):
  // quem procura "as verdes" espera achar a Green;Red lá dentro. Os RÓTULOS
  // ficam no inglês da fonte de propósito (Amber, Leader, Digi-Egg…) — é o
  // texto impresso na carta, como os tratamentos do Magic.
  const facetSplit = (v, sep) => String(v || "").split(sep).map((s) => s.trim()).filter(Boolean);
  const FACET_COLOR_ORDER = ["Red", "Green", "Blue", "Purple", "Black", "Yellow", "White"];
  const facetColor = (field) => ({
    key: "color", labelKey: "facet.color",
    of: (c) => facetSplit(c[field], ";"),
    label: (v) => v,
    order: FACET_COLOR_ORDER
  });
  const facetType = (order) => ({
    key: "type", labelKey: "facet.cardType",
    of: (c) => (c.cardType ? [String(c.cardType)] : []),
    label: (v) => v,
    order: order || []
  });
  // Nível (Digimon/Gundam): só dígito limpo — a fonte deixa passar "—"/"-".
  const facetLevel = {
    key: "level", labelKey: "facet.level",
    of: (c) => (/^\d+$/.test(String(c.level)) ? [String(c.level)] : []),
    label: (v) => v,
    order: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]
  };

  // Facetas por jogo, derivadas dos campos que o sync já grava — as guardas do
  // renderFacets fazem o resto (faceta sem dado não aparece; opção presente em
  // 100% das cartas é descartada). Raridade fica FORA de propósito nos jogos
  // novos: o select de raridade deles já funciona e tem tratamento próprio
  // (rarityAsFacet só esconde o select de quem declara a faceta, como o Magic).
  // Pokémon segue fora: o types/stage só existe no catálogo de produção, que
  // este ambiente não alcança pra conferir — ligar às cegas é contra a regra.
  const GAME_FACETS = {
    lorcana: [
      {
        key: "ink", labelKey: "facet.ink",
        of: (c) => facetSplit(c.ink, "/"),
        label: (v) => v,
        order: ["Amber", "Amethyst", "Emerald", "Ruby", "Sapphire", "Steel"]
      },
      facetType(["Character", "Action", "Action/Song", "Item", "Location"])
    ],
    onepiece: [
      facetColor("opColor"),
      facetType(["Leader", "Character", "Event", "Stage"]),
      // Carddass Hyper Battle (1999–2002): as MARCAS de jogo da carta (賊, 剣,
      // 武, Ｌ…), várias por carta ("賊 武 Ｌ"). Moravam no `rarity` até
      // 2026-11-01; só existem nos sets do Carddass, então a faceta só aparece
      // lá. Glifo cru de rótulo, como os nomes da fonte nos outros jogos.
      {
        key: "mark", labelKey: "facet.mark",
        of: (c) => facetSplit(c.mark, /\s+/),
        label: (v) => v,
        order: []
      }
    ],
    digimon: [
      facetColor("color"),
      facetLevel,
      facetType(["Digi-Egg", "Digimon", "Tamer", "Option"])
    ],
    // Gundam War (1999–2011): as sete cores do jogo (a dual conta na cor
    // principal, a do fundo da linha na lista oficial) e os seis tipos.
    gw: [
      {
        key: "color", labelKey: "facet.color",
        of: (c) => facetSplit(c.color, ";"),
        label: (v) => v,
        order: ["Blue", "Green", "Black", "Red", "Brown", "White", "Purple"]
      },
      facetType(["Unit", "Character", "Command", "Operation", "G", "ACE"])
    ],
    // Fullmetal Alchemist Carddass (22/11/2026): o tipo impresso no topo da
    // carta do Alchemic Card Battle (as placas não têm tipo).
    fma: [
      facetType(["Main Character", "Support Character", "Battle", "Event"])
    ],
    // Saint Seiya Crusade (o TCG de 2012–2014, da família do Gundam War): a cor
    // e o tipo impressos no topo da carta.
    seiyacr: [
      {
        key: "color", labelKey: "facet.color",
        of: (c) => facetSplit(c.color, ";"),
        label: (v) => v,
        order: ["Blue", "Black", "Green", "Red", "Purple", "White", "Yellow"]
      },
      facetType(["Unit", "Character", "Command"])
    ],
    // Pokémon Carddass (1996–97): nas Partes 1 e 2 cada Pokémon sai em VERDE e
    // em VERMELHO (as versões do jogo), e a Title Card EX em azul. Nas Partes 3
    // e 4 não há cor: a faceta só aparece onde ela existe.
    pcd: [
      {
        key: "color", labelKey: "facet.color",
        of: (c) => facetSplit(c.color, ";"),
        label: (v) => v,
        order: ["Green", "Red", "Blue"]
      }
    ],
    gundam: [
      facetColor("color"),
      facetLevel,
      facetType(["Unit", "Pilot", "Command", "Base", "Resource", "EX Base", "EX Resource"])
    ],
    // Star Wars: Unlimited: o "color" do catálogo é o ASPECTO (sync-swu.mjs).
    swu: [
      {
        key: "aspect", labelKey: "facet.aspect",
        of: (c) => facetSplit(c.color, ";"),
        label: (v) => v,
        order: ["Vigilance", "Command", "Aggression", "Cunning", "Heroism", "Villainy"]
      },
      facetType(["Leader", "Base", "Unit", "Event", "Upgrade", "Token"])
    ],
    // Cardfight!! Vanguard (13/11/2026): o "color" do catálogo é a NAÇÃO
    // (sync-vanguard.mjs) — as seis de hoje primeiro, depois as das eras
    // antigas e os títulos das colaborações em ordem alfabética. O GRAU (0–4;
    // 5, 10 e 11 em poucas cartas) é o que o jogo usa como curva. O clã fica
    // de fora: só as eras original, G e V imprimem.
    vanguard: [
      {
        key: "nation", labelKey: "facet.nation",
        of: (c) => (c.color ? [String(c.color)] : []),
        label: (v) => v,
        order: ["Dragon Empire", "Dark States", "Brandt Gate", "Keter Sanctuary", "Stoicheia", "Lyrical Monasterio",
          "United Sanctuary", "Dark Zone", "Star Gate", "Magallanica", "Zoo"]
      },
      {
        key: "grade", labelKey: "facet.grade",
        of: (c) => (Number.isFinite(c.grade) ? [String(c.grade)] : []),
        label: (v) => v,
        order: ["0", "1", "2", "3", "4", "5", "10", "11"]
      },
      facetType(["Normal Unit", "Trigger Unit", "G Unit", "G Guardian", "Normal Order", "Blitz Order", "Set Order", "Trigger Order"])
    ],
    // Weiß Schwarz: 4 cores, nível 0–3 e 3 tipos (01/10/2026).
    weiss: [
      facetColor("color"),
      facetLevel,
      facetType(["Character", "Event", "Climax"])
    ],
    // Godzilla Card Game: 4 cores (a multicor "Red;Blue" conta nas duas) e
    // 4 tipos (11/11/2026). O Rank fica de fora: mistura I–IV dos monstros
    // com 1–8 das cartas de batalha, e não é custo.
    godzilla: [
      facetColor("color"),
      facetType(["Monster", "Battle", "Strategy", "Rage"])
    ],
    // Final Fantasy TCG: o "color" do catálogo é o ELEMENTO (sync-fftcg.mjs),
    // na ordem do cristal do jogo; a carta de dois elementos conta nos dois.
    // A SÉRIE é de qual Final Fantasy a carta vem (VII, XIV, Type-0, MOBIUS…;
    // "VI;DFF" conta nos dois): os numerados em ordem, o resto alfabético
    // (11/11/2026).
    fftcg: [
      {
        key: "element", labelKey: "facet.element",
        of: (c) => facetSplit(c.color, ";"),
        label: (v) => v,
        order: ["Fire", "Ice", "Wind", "Earth", "Lightning", "Water", "Light", "Dark"]
      },
      facetType(["Forward", "Backup", "Summon", "Monster"]),
      {
        key: "series", labelKey: "facet.series",
        of: (c) => facetSplit(c.series, ";"),
        label: (v) => v,
        order: ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI"]
      }
    ],
    // Grand Archive TCG (13/11/2026): o "color" do catálogo é o ELEMENTO
    // (sync-grandarchive.mjs) — Norm, os três básicos e depois os avançados,
    // na ordem em que o jogo os lançou. O TIPO vem multi e em ordem solta
    // ("Item;Regalia" e "Regalia;Item"): conta em cada parte. A CLASSE é a do
    // campeão que joga a carta; a de duas classes conta nas duas.
    // hololive OFFICIAL CARD GAME (13/11/2026): a COR (seis, mais a Neutral
    // das Cheer coringa; a de duas cores vem "Blue;Red" e conta nas duas), o
    // TIPO e o BLOOM — o degrau do holomem, do Debut ao 2nd, mais o Spot.
    hololive: [
      {
        key: "color", labelKey: "facet.color",
        of: (c) => facetSplit(c.color, ";"),
        label: (v) => v,
        order: ["White", "Green", "Red", "Blue", "Purple", "Yellow", "Neutral"]
      },
      facetType(["Oshi holomem", "holomem", "buzz holomem", "Support", "Cheer"]),
      {
        key: "bloom", labelKey: "facet.bloom",
        of: (c) => (c.bloom ? [String(c.bloom)] : []),
        label: (v) => v,
        order: ["Debut", "1st", "2nd", "Spot"]
      }
    ],
    // Shadowverse: Evolve (13/11/2026): o "color" do catálogo é a CLASSE
    // (sync-shadowverse.mjs), na ordem do jogo, com a Neutral no fim. O TIPO
    // vem multi ("Follower;Evolved", "Spell;Token"): conta em cada parte.
    shadowverse: [
      {
        key: "class", labelKey: "facet.class",
        of: (c) => facetSplit(c.color, ";"),
        label: (v) => v,
        order: ["Forestcraft", "Swordcraft", "Runecraft", "Dragoncraft", "Abysscraft", "Havencraft", "Neutral"]
      },
      {
        key: "type", labelKey: "facet.cardType",
        of: (c) => facetSplit(c.cardType, ";"),
        label: (v) => v,
        order: ["Leader", "Follower", "Spell", "Amulet", "Equipment", "Evolved", "Advanced", "Token", "Crest", "Evolution Point"]
      }
    ],
    grandarchive: [
      {
        key: "element", labelKey: "facet.element",
        of: (c) => facetSplit(c.color, ";"),
        label: (v) => v,
        order: ["Norm", "Fire", "Water", "Wind", "Arcane", "Astra", "Crux", "Tera", "Luxem", "Umbra", "Exalted", "Exia", "Neos"]
      },
      {
        key: "type", labelKey: "facet.cardType",
        of: (c) => facetSplit(c.cardType, ";"),
        label: (v) => v,
        order: ["Champion", "Ally", "Action", "Attack", "Item", "Weapon", "Regalia", "Domain", "Phantasia", "Unique", "Token"]
      },
      {
        key: "class", labelKey: "facet.class",
        of: (c) => facetSplit(c.cardClass, ";"),
        label: (v) => v,
        order: ["Warrior", "Guardian", "Cleric", "Mage", "Assassin", "Ranger", "Tamer", "Spirit", "Anomaly"]
      }
    ],
    // Cyberpunk TCG: 4 cores (Red/Blue/Green/Yellow) e 4 tipos (30/09/2026).
    cyberpunk: [
      facetColor("color"),
      facetType(["Legend", "Unit", "Program", "Gear"])
    ],
    // Marvel Hero Rush (19/11/2026): as seis cores (uma por Joia do Infinito;
    // as RUSH POINT não têm cor) e os dois tipos de carta.
    herorush: [
      facetColor("color"),
      facetType(["Character", "Impact"])
    ],
    // Rush of Ikorr (22/11/2026): a LEALDADE (o panteão, no `color` do
    // catálogo), os ASPECTOS (a carta de dois conta nos dois; Colorless e
    // Aspectless no fim) e o tipo da carta.
    ikorr: [
      {
        key: "culture", labelKey: "facet.culture",
        of: (c) => facetSplit(c.color, ";"),
        label: (v) => v,
        order: ["Greek", "Egyptian", "Japanese", "Maya", "Chinese"]
      },
      {
        key: "aspect", labelKey: "facet.aspect",
        of: (c) => facetSplit(c.aspect, ";"),
        label: (v) => v,
        order: ["Ambition", "Curiosity", "Devotion", "Fear", "Intuition", "Prophecy", "Colorless", "Aspectless"]
      },
      facetType(["Avatar", "Champion", "Fabled Champion", "Spell", "Location", "Fabled Location", "Influence", "Infusion", "Unique Infusion", "Token"])
    ],
    // Palworld OFFICIAL CARD GAME (11/11/2026): a cor da carta (as 4 mais a
    // Colorless, que vai pro fim), o ELEMENTO do Pal — os 9 do videogame, na
    // ordem dele; o Pal de dois ("Dragon;Fire") conta nos dois — e o tipo.
    palworld: [
      facetColor("color"),
      {
        key: "element", labelKey: "facet.element",
        of: (c) => facetSplit(c.element, ";"),
        label: (v) => v,
        order: ["Neutral", "Fire", "Water", "Grass", "Electric", "Ice", "Ground", "Dark", "Dragon"]
      },
      facetType(["Pal", "Structure", "Gear", "Event", "Soul"])
    ],
    // Sorcery: Contested Realm: o "color" do catálogo é o ELEMENTO (sync-sorcery.mjs);
    // a carta de dois elementos ("Air;Earth") conta nos dois. Tipos de 01/10/2026.
    sorcery: [
      {
        key: "element", labelKey: "facet.element",
        of: (c) => facetSplit(c.color, ";"),
        label: (v) => v,
        order: ["Air", "Earth", "Fire", "Water"]
      },
      facetType(["Avatar", "Minion", "Magic", "Aura", "Artifact", "Site", "Token"])
    ],
    // Harry Potter TCG: a LIÇÃO (as cinco cores do jogo) e o tipo da carta.
    harrypotter: [
      {
        key: "lesson", labelKey: "facet.lesson",
        of: (c) => facetSplit(c.lesson, "/"),
        label: (v) => v,
        order: ["Care of Magical Creatures", "Charms", "Potions", "Quidditch", "Transfiguration"]
      },
      facetType(["Character", "Lesson", "Creature", "Spell", "Item", "Adventure", "Match", "Location"])
    ],
    // LOTR TCG da Decipher: a CULTURA (os povos do Senhor dos Anéis; o
    // Ringwraith vira "Wraith" do Shadows em diante, como está na carta) e o
    // tipo. Povos Livres primeiro, Sombra depois, como no livro de regras.
    lotr: [
      {
        key: "culture", labelKey: "facet.culture",
        of: (c) => (c.culture ? [String(c.culture)] : []),
        label: (v) => v,
        order: ["Dwarven", "Elven", "Gandalf", "Gondor", "Rohan", "Shire", "Gollum", "Dunland", "Isengard", "Men", "Moria", "Orc", "Raider", "Ringwraith", "Wraith", "Sauron", "Uruk-hai"]
      },
      facetType(["Companion", "Ally", "Follower", "Possession", "Artifact", "Condition", "Event", "Minion", "Site", "The One Ring"])
    ],
    dbfw: [
      facetColor("color"),
      facetType(["Leader", "Battle", "Extra"])
    ],
    fab: [
      {
        key: "pitch", labelKey: "facet.pitch",
        of: (c) => (/^\d+$/.test(String(c.pitch)) ? [String(c.pitch)] : []),
        label: (v) => v,
        order: ["0", "1", "2", "3", "4"]
      },
      {
        key: "talent", labelKey: "facet.talent",
        of: (c) => facetSplit(c.talent, ";"),
        label: (v) => v,
        order: []
      },
      facetType(["Hero", "Weapon", "Equipment", "Action", "Attack Reaction", "Defense Reaction", "Instant"])
    ],
    magic: [
      {
        key: "rarity", labelKey: "toolbar.rarity",
        of: (c) => (c.rarity ? [String(c.rarity)] : []),
        label: (v) => { const k = `mtg.rarity.${v}`; const r = t(k); return r === k ? v : r; },
        order: ["common", "uncommon", "rare", "mythic", "special", "bonus"]
      },
      {
        key: "color", labelKey: "facet.color",
        of: (c) => [mtgColorBucket(c)],
        label: (v) => t(`mtg.color.${v}`),
        order: ["white", "blue", "black", "red", "green", "multi", "colorless", "land"]
      },
      {
        key: "type", labelKey: "facet.cardType",
        of: mtgTypeBuckets,
        label: (v) => t(`mtg.type.${v}`),
        order: MTG_TYPES
      },
      {
        key: "treat", labelKey: "facet.treatment",
        // Filtra o RUÍDO que o sync deixou passar. Medido no LTR:
        // `universesbeyond` marcava as 854 cartas do set (opção que não filtra
        // nada), `legendary` (398) é MOLDURA e não tratamento, e bundle/
        // playpromo/storechampionship/tourney são marcas de EVENTO. Sobram os
        // que a pessoa procura: showcase, scroll, silverfoil, borderless,
        // fullart, extendedart, surgefoil, inverted, poster…
        // Aqui no CLIENTE de propósito: mexer na denylist do sync exigiria
        // rebuild completo do Magic (648 sets no Scryfall) a cada ajuste.
        of: (c) => String(c.treat || "").split(";").filter((tk) => tk && !TREAT_NOISE.has(tk)),
        label: treatLabel,
        order: ["borderless", "extendedart", "showcase", "fullart", "etched", "inverted", "surgefoil"]
      }
    ]
  };
  function gameFacets(game) { return GAME_FACETS[game] || []; }

  // TIPO PRINCIPAL da carta, pra AGRUPAR (lista do deck, facetas…). No Magic o
  // `cardType` é a type_line INTEIRA ("Artifact Creature — Golem"), então
  // agrupar pelo campo cru separava cada subtipo num grupo: Golem de um lado,
  // Goblin Sorcerer de outro, e a lista virava uma escada. Aqui volta o tipo de
  // verdade (Criatura), com o mesmo vocabulário da faceta.
  // Carta de vários tipos entra no PRIMEIRO da ordem canônica — a lista precisa
  // de um grupo só por carta (diferente da faceta, onde ela conta em todos).
  // Jogos sem regra própria seguem com o campo cru, que já é o tipo deles.
  function cardTypeGroup(game, card) {
    if (!card) return { key: "", label: "" };
    if (game === "magic") {
      const b = mtgTypeBuckets(card);
      // Rótulo tolerante: tipo sem tradução (os de suplemento) mostra o próprio
      // token capitalizado, então dá pra estender MTG_TYPES sem 3 traduções.
      if (b.length) {
        const chave = `mtg.type.${b[0]}`;
        const rot = t(chave);
        return { key: b[0], label: rot === chave ? b[0].charAt(0).toUpperCase() + b[0].slice(1) : rot };
      }
      return { key: "", label: "" };
    }
    const cru = String(card.cardType || card.category || "");
    return { key: cru, label: cru };
  }

  Object.assign(S, { gameFacets, cardTypeGroup });
})();
