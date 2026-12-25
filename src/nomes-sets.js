// Nomes em INGLÊS dos sets vintage e japoneses, exibidos no lugar do nome
// original do catálogo (que segue sendo a chave de link e busca).
//
// Moravam no src/shared.js e saíram em 2026-10-08 pra abrir espaço no
// orçamento do núcleo (scripts/check-size.mjs): são ~4 KB comprimidos que
// viajavam em TODA página, e só três telas mostram nome de set traduzido —
// Sets (app.js, também em Artistas/Treinadores/Pokédex), o set (detail.js) e
// a Coleção (collection.js). As páginas delas carregam este arquivo antes do
// shared.js. Os getters (setEnName, setDisplayName, setOriginalName,
// setSerieDisplayName) continuam no shared.js e leem daqui na HORA da
// chamada: numa página sem este arquivo, ou se ele não chegar, aparece o
// nome original, como antes de haver tradução.
//
// O scripts/sync-bulbapedia-ja.mjs lê o JA_SET_EN DESTE arquivo pelo texto
// (`const JA_SET_EN = {` … `\n  };`): mantenha a indentação de dois espaços.
(function () {
  const VINTAGE_SET_EN = {
    // ---- Miracle Battle Carddass (jogo mbc, sync-miracle-battle.mjs). As
    // séries dividem o jogo desde 2026-10-01, então o nome leva a franquia: só
    // "Promotional Cards" eram três sets. Tradução nossa, no padrão do One
    // Piece (o primeiro traduzido); os ids op-mb-/nrt-mb-/hxh-mb- são os de
    // antes de virar jogo, e os mb- são as séries que entraram com ele.
    "mb-dbs01": "Dragon Ball Kai Starter Deck 1",
    "mb-dbs02": "Dragon Ball Kai Starter Deck 2 — The Dragon Generation",
    "mb-dbs04": "Dragon Ball Kai Starter Deck — Instant Limit Break",
    "mb-db01": "Dragon Ball Kai Booster Pack 1",
    "mb-db02": "Dragon Ball Kai Booster Pack 2 — A New Battle",
    "mb-db03": "Dragon Ball Kai Booster Pack 3 — Power Beyond the Limit",
    "mb-db04": "Dragon Ball Kai Booster Pack 4 — Birth of the Super Warriors!!",
    "mb-db05": "Dragon Ball Kai Super Fierce Battle — Booster 1: The Ultimate Fusion Warrior",
    "mb-db06": "Dragon Ball Kai Super Fierce Battle — Booster 2: Shining Super Warriors",
    "mb-db07": "Dragon Ball Kai Super Fierce Battle — Booster 3: Limit Break",
    "mb-db08": "Dragon Ball Kai Super Fierce Battle — Booster 4: Warrior Race",
    "mb-db09": "Dragon Ball Kai Super Fierce Battle — Booster 5: Explosive Fusion",
    "mb-db10": "Dragon Ball Kai Booster Pack — Extreme Struggle",
    "mb-db11": "Dragon Ball Kai Booster Pack — Pride of the Prince",
    "mb-db12": "Dragon Ball Kai Booster Pack — Under the Red Ribbon Flag",
    "mb-db13": "Dragon Ball Kai Booster Pack — MIRACLE OF GOD",
    "mb-db14": "Dragon Ball Kai Booster Pack — Evolution Alliance",
    "mb-db16": "Dragon Ball Kai Character Booster — Showdown!! The World Martial Arts Tournament!!",
    "mb-db17": "Dragon Ball Kai Character Booster — The Ultimate Golden Warrior",
    "mb-db": "Dragon Ball Kai Promotional Cards",
    "op-mb-ops01": "One Piece Starter Deck — Battle Begins! Luffy Pirates!!",
    "op-mb-ops02": "One Piece Starter Deck — Seaquake \"Grand Line\"!!",
    "op-mb-ops03": "One Piece Super Miracle Heroes Deck — Fierce Battle at Marineford!!",
    "op-mb-ops04": "One Piece Super Fierce Battle — Starter Deck: New World",
    "op-mb-op01": "One Piece Booster Pack 1",
    "op-mb-op02": "One Piece Booster Pack 2 — Threat of the Logia",
    "op-mb-op03": "One Piece Booster Pack 3 — Dawn of a New Era",
    "op-mb-op04": "One Piece Booster Pack 4 — Summit War",
    "op-mb-op05": "One Piece Super Fierce Battle — Booster 1: Powerhouses of the New World",
    "op-mb-op06": "One Piece Super Fierce Battle — Booster 2: Heirs of D's Will",
    "op-mb-op07": "One Piece Super Fierce Battle — Booster 3: Awakening of Haki",
    "op-mb-op08": "One Piece Super Fierce Battle — Booster 4: ROMANCE DAWN ~for the new world~",
    "op-mb-op09": "One Piece Super Fierce Battle — Booster 5: Fish-Man Island Adventure",
    "op-mb-op10": "One Piece Booster Pack — Ryugu Palace Occupied",
    "op-mb-op11": "One Piece Booster Pack — Young Pirates Worth Over 100 Million",
    "op-mb-op12": "One Piece Booster Pack — Blast!! Fire Fist Pistol",
    "op-mb-op13": "One Piece Booster Pack — The Threat of Z",
    "op-mb-op14": "One Piece Booster Pack — Raging New World",
    "op-mb-op15": "One Piece Booster Pack — Haki vs Devil Fruit Users",
    "op-mb-op16": "One Piece Booster Pack — Fighting Alliance",
    "op-mb-op17": "One Piece Character Booster — To the New Era of Heroes",
    "op-mb-op18": "One Piece Character Booster — Fierce Battle! Dressrosa",
    "op-mb-opc01": "One Piece Gigant Pack",
    "op-mb-op": "One Piece Promotional Cards",
    "mb-tr01": "Toriko Super Fierce Battle — Booster 1: Gourmet Era of Fierce Battles",
    "mb-tr02": "Toriko Super Fierce Battle — Booster 2: The Battle for the Jewel Meat",
    "mb-tr03": "Toriko Super Fierce Battle — Booster 3: The Legendary Century Soup",
    "mb-tr04": "Toriko Super Fierce Battle — Booster 4: The Sky's Ozone Herb",
    "mb-tr05": "Toriko Super Fierce Battle — Booster 5: Melk Stardust",
    "mb-tr06": "Toriko Super Fierce Battle — Booster 6: Heavenly King Zebra",
    "mb-tr": "Toriko Promotional Cards",
    "hxh-mb-hhs01": "Hunter × Hunter Preconstructed Deck — Four Challengers",
    "hxh-mb-hh01": "Hunter × Hunter Booster Pack — Hunter Exam",
    "hxh-mb-hh02": "Hunter × Hunter Booster Pack — Nen Users",
    "hxh-mb-hh03": "Hunter × Hunter Booster Pack — Phantom Troupe",
    "hxh-mb-hhex01": "Hunter × Hunter Phantom Booster",
    "hxh-mb-hh": "Hunter × Hunter Promotional Cards",
    "nrt-mb-nrs01": "Naruto Shippuden Starter Deck — Bonds of the Leaf",
    "nrt-mb-nr01": "Naruto Shippuden Booster Pack 1 — Great Ninja War",
    "nrt-mb-nr02": "Naruto Shippuden Booster Pack 2 — Will of the Hokage",
    "nrt-mb-nr03": "Naruto Shippuden Booster Pack 3 — Those Who Control the Tailed Beasts",
    "nrt-mb-nr04": "Naruto Shippuden Booster Pack 4 — The One Who Bears the Shadow",
    "nrt-mb-nr05": "Naruto Shippuden Booster Pack 5 — Uchiha Awakening",
    "nrt-mb-nr": "Naruto Shippuden Promotional Cards",
    "mb-das02": "J-Heroes Deck — Heroes Assemble!",
    "mb-as01": "J-Heroes Booster 1",
    "mb-as02": "J-Heroes Booster 2",
    "mb-as03": "J-Heroes Booster 3",
    "mb-js01": "J-Heroes MiraBat Jump Hero Deck (Saikyo Jump, January 2013)",
    "mb-js02": "J-Heroes Dragon Team Assemble Deck (Saikyo Jump, 2014 issue 8)",
    "mb-as": "J-Heroes Promotional Cards",
    "mb-kb01": "Kuroko's Basketball Booster Pack 1 — Tip-Off! Battle of Miracles",
    // ---- Naruto · Card Game (2002–2006), o jogo principal
    "nrt-s01": "Vol. 1",
    "nrt-s02": "Vol. 2 — Demon! Zabuza",
    "nrt-s03": "Vol. 3 — Challengers Assemble!",
    "nrt-s04": "Vol. 4 — Test of the Forest of Death!",
    "nrt-s05": "Vol. 5 — Evenly Matched! Preliminary Death Match",
    "nrt-s06": "Vol. 6 — Each to Their Own Test!",
    "nrt-s07": "Vol. 7 — Clash! Chunin Final Exam",
    "nrt-s08": "Vol. 8 — Assault! Konoha Crush",
    "nrt-s09": "Vol. 9 — Akatsuki, Star of Ill Omen",
    "nrt-s10": "Vol. 10 — What Is Inherited and Entrusted",
    "nrt-s11": "Vol. 11 — Formed! The Konoha Squad",
    "nrt-s12": "Vol. 12 — The Chilling Cursed Seal",
    "nrt-s13": "Vol. 13 — Two Rivals Clash! Valley of the End",
    "nrt-s14": "Vol. 14 — Splendid! The Great Ninja Gathering",
    "nrt-s15": "Vol. 15 — Legend of the Young Days",
    "nrt-s16": "Vol. 16 — Heir of the Fire",
    "nrt-s17": "Vol. 17 — Island of the Mighty Beasts",
    // "Promotion Cards", e não "Promotional Cards": desde 14/11/2026 este nome é
    // também o do CATÁLOGO (translate-naruto-names.mjs), e "Promotional Cards" é
    // o das promos do CCG americano, no mesmo jogo (o nome é a chave do set e do
    // endereço, contrato 7 do docs/CATALOGO.md). É a tradução literal de
    // プロモーションカード.
    "nrt-promo": "Promotion Cards",
    // Prêmios de torneio da Bandai e os 任務完遂証明書 (02/12/2026).
    "nrt-tournament": "Tournament & Trophy Cards",
    // 巻ノ零: o 全員サービス do 週刊少年ジャンプ 2003 (as cinco promos -R).
    "nrt-vol0": "Vol. 0 — Legendary Ninja of the Hidden Leaf Village",
    // Produtos especiais fora dos volumes (09/12/2026): cada um é um set com
    // as cartas que estrearam nele (PRODUTOS em scripts/sync-naruto-vintage.mjs).
    // Até aí as 126 iam todas pro "Expansions & Specials" (nrt-extra), que
    // fica só como rede pra número fora de faixa e hoje não tem carta.
    "nrt-sp-higi": "Secret Technique Starter Box",
    "nrt-sp-gokui": "Gokui Ninpocho Expansion Sheets",
    "nrt-sp-yuki": "Ninja Clash in the Land of Snow — Movie Expansion Sheets",
    "nrt-sp-bs2": "Best Select II — Shinobi Strategy Scroll II",
    // "Vol. 1/2" e não "Coin Plus"/"Coin Plus 2": o 疾風伝 Card Game (nrt-scg-coin),
    // no mesmo jogo, já se chama "Coin Plus", e o nome é a chave do set e do
    // endereço (contrato 7 do docs/CATALOGO.md).
    "nrt-sp-coin1": "Coin Plus Vol. 1",
    "nrt-sp-kfs": "Expansion Filing Sheet — Legend of the Stone of Gelel",
    "nrt-sp-daizen": "Collection Box — Shinobi Card Encyclopedia",
    "nrt-sp-kfs2": "Expansion Filing Sheet 2 — Narutimate Hero 3",
    "nrt-sp-coin2": "Coin Plus Vol. 2",
    "nrt-sp-spc2": "Special Combo Sheet 2",
    "nrt-sp-choco": "Card Game Chocolate",
    "nrt-extra": "Expansions & Specials",
    "nrt-atari": "\"Atari\" Winner Cards",
    // ---- Naruto · Data Carddass (Narutimate Card Battle / Mission)
    "nrt-dc-s01": "Narutimate Card Battle — Vol. 1",
    "nrt-dc-s02": "Narutimate Card Battle — Vol. 2",
    "nrt-dc-s03": "Narutimate Card Battle — Vol. 3",
    // A 1ª folha combo só tem carta que já existia, e por isso ficou sem set
    // até 01/12/2026; desde então as 45 da folha são cartas próprias.
    "nrt-dc-s04": "Narutimate Card Battle — Special Combo Sheet",
    "nrt-dc-s05": "Narutimate Card Battle — Vol. 4",
    "nrt-dc-s06": "Narutimate Card Battle — Vol. 5",
    "nrt-dc-s07": "Narutimate Card Battle — Special Combo Sheet 2",
    "nrt-dc-s08": "Narutimate Card Battle — Vol. 6",
    "nrt-dc-s09": "Narutimate Card Battle — Vol. 7",
    "nrt-dc-s10": "Narutimate Card Battle — Vol. 8: Narutimate SP!",
    "nrt-dc-s11": "Narutimate Mission — Ch. 1: Blue Sky! A New Departure",
    "nrt-dc-s12": "Narutimate Mission — Ch. 2: Reign! Wind Dancing in the Yellow Sand",
    "nrt-dc-s13": "Narutimate Mission — Ch. 3: Assault! Fangs of Red Despair",
    "nrt-dc-s14": "Narutimate Mission — Ch. 4: Fierce Battle! Dark Clouds Bearing Gloom",
    "nrt-dc-s15": "Narutimate Mission — Special Mission Chapter",
    "nrt-dc-s16": "Narutimate Mission — Promotional Cards",
    "nrt-dc-s17": "Narutimate Card Battle — Promotional Cards",
    "nrt-dc-s18": "Narutimate Mission — Shippuden Clear Cards",
    // ---- Naruto · Data Carddass Narutimate Formation
    // (o nrt-nf-s02, "Campaign Cards", era só a CAN-001 da Mission: virou
    // parte do nrt-dc-s16 em 04/11/2026)
    "nrt-nf-s01": "Narutimate Formation — Ch. 1",
    // (o nrt-nf-s03 chamava só "Narutimate Formation" até 04/11/2026: era a
    // NFF-008 e a NFC-016 sem série no Suruga-ya; ficou sendo o da folha)
    "nrt-nf-s03": "Narutimate Formation — Sortie! Four-Man Cell Sheet",
    "nrt-nf-s04": "Narutimate Formation — Promotional Cards",
    "nrt-nf-s05": "Narutimate Formation — Top Secret Mission",
    "nrt-nf-s06": "Narutimate Formation — Ch. 2: Reunion! Two Bound by Destiny",
    "nrt-nf-s07": "Narutimate Formation — Ch. 5: Clash! The Will of Fire Piercing the Dark",
    "nrt-nf-s08": "Narutimate Formation — Ch. 7: The Will of Fire Passed On",
    "nrt-nf-s10": "Narutimate Formation — Ch. 3: Rescue! The Soul of a Friend Asleep in the Desert",
    "nrt-nf-s12": "V Jump Card Festa 2008",
    "nrt-nf-s13": "Narutimate Formation — Ch. 6: Gathering! The Heroes' Lament",
    "nrt-nf-s26": "Pocket File Dass — Narutimate Formation",
    "nrt-nf-s27": "Narutimate Formation — Shippuden Clear Cards 2",
    "nrt-nf-s28": "Narutimate Formation — Ch. 4: Assembly! Crimson Ambition Floating in the Jet Black",
    // ---- Naruto · Data Carddass Narutimate Cross
    "nrt-nx-s14": "Narutimate Cross — Ch. 2",
    "nrt-nx-s15": "Narutimate Cross — Ch. 3",
    "nrt-nx-s16": "Narutimate Cross — McDonald's Exclusive",
    "nrt-nx-s17": "Narutimate Cross — Promotional Cards",
    "nrt-nx-s18": "Narutimate Cross — Ch. 1",
    "nrt-nx-s19": "Pocket File Dass — Narutimate Cross",
    "nrt-nx-s21": "Narutimate Cross — Ch. 4: 100 Million Cards Commemorative",
    "nrt-nx-s22": "V Jump Card Festa 2009",
    "nrt-nx-s23": "Narutimate Cross — Ch. 5: 10th Anniversary SP",
    "nrt-nx-s24": "Narutimate Cross — Ch. 6",
    "nrt-nx-s25": "Narutimate Cross — Ch. 7",
    // ---- Naruto · 疾風伝 カードゲーム (2007–2008, sync-naruto-shippuden.mjs).
    // Tradução nossa, no padrão do Card Game de 2002 ("幕" = ato). A promo leva
    // "Shippuden" porque "Promotional Cards" já é a do jogo de 2002, e na
    // Coleção os dois apareceriam iguais.
    "nrt-scg-s01": "Act 1 — The Threat Closing In on the Sand",
    "nrt-scg-st1": "Act 1 Starter Box",
    "nrt-scg-s02": "Act 2 — Chase the Akatsuki! Rescue Gaara",
    "nrt-scg-coin": "Coin Plus",
    "nrt-scg-s03": "Act 3 — Fierce Ambition! Puppet Dance",
    "nrt-scg-st3": "Act 3 Starter Box",
    "nrt-scg-gaku": "Ninja Academy Rules",
    "nrt-scg-s04": "Act 4 — Showdown at Heaven-Earth Bridge! The Man from Root",
    "nrt-scg-s05": "Act 5 — Reunion, the Cursed Sharingan!",
    "nrt-scg-s06": "Act 6 — Bonds with a Friend! Feelings That Can't Be Severed",
    "nrt-scg-s07": "Act 7 — Bonds of the Crimson Gale",
    "nrt-scg-st7": "Act 7 Starter Set",
    "nrt-scg-s08": "Act 8 — New Jutsu Unleashed! Power Beyond Legend",
    // Espelha o japonês, プロモーションカード（疾風伝）: a linha no FIM, só pra
    // separar do set de 2002 — "Shippuden …" na frente cairia no contrato 7.
    "nrt-scg-promo": "Promotion Cards (Shippuden)",
    // ---- Naruto Trading Cards · cartas de coleção da Amada e da Ensky (jogo
    // narutotc, sync-naruto-trading-cards.mjs). "Etching Card Collection" e "Trading
    // Collection" são o katakana do próprio produto; "Ninjutsu Taizen" é a
    // leitura de 忍術大全, sem tradução.
    "ntc-ecc1": "Etching Card Collection",
    "ntc-ecc2": "Etching Card Collection 2",
    "ntc-ecc3": "Etching Card Collection 3",
    "ntc-ntz1": "Trading Collection — Ninjutsu Taizen",
    // ---- Hunter × Hunter · Carddass Hyper Battle
    "hxh-hb-p1": "Part 1 — Hunter Exam",
    "hxh-hb-p2": "Part 2 — Finished! × Passed? × Hunter Exam",
    "hxh-hb-p3": "Part 3 — Ten × Zetsu × Ren × Hatsu × Nen Special",
    "hxh-hb-p4": "Part 4 — Auction? × Secret Maneuvers × Phantom Troupe!!!",
    "hxh-hb-p5": "Part 5 — Yorknew × Phantom Troupe × Requiem",
    "hxh-hb-p6": "Part 6 — September 4th × G・I × Hatsu Training",
    "hxh-hb-gb": "Game Boy — Hunter's Genealogy bonus",
    "hxh-hb-jf00": "Jump Festa 2000 limited card",
    "hxh-hb-jf01": "Jump Festa 2001 Edition pack",
    "hxh-hb-jf02": "Jump Festa 2002 Edition pack",
    // ---- Carddass Masters (jogo cdm, sync-carddass-masters.mjs). Com a IP na
    // frente: fora da página do jogo "Part 2" seria de várias séries; dentro
    // da seção da IP o groupCdmSets tira o prefixo. Subtítulo da Parte 1 e
    // "Premium Edition": Hunterpedia; o resto, tradução nossa.
    "cdm-hxh-p1": "Hunter × Hunter Part 1 — Gon × Rival × Hunter Exam Begins!",
    "cdm-hxh-pe": "Hunter × Hunter Premium Edition",
    "cdm-hxh-p2": "Hunter × Hunter Part 2",
    "cdm-hxh-vd": "Hunter × Hunter VHS purchase bonus card",
    // Naruto: o título em inglês do filme (Viz, "Naruto the Movie 2").
    "cdm-naruto-m2": "Naruto the Movie 2: Legend of the Stone of Gelel",
    // Evangelion: "Vol." é tradução nossa de 第壱集/第弐集; os Wide levam o
    // título em inglês de cada filme (Death & Rebirth, The End of Evangelion).
    "cdm-eva-p1": "Neon Genesis Evangelion Vol. 1",
    "cdm-eva-p2": "Neon Genesis Evangelion Vol. 2",
    "cdm-eva-w1": "Neon Genesis Evangelion Wide — Death & Rebirth",
    "cdm-eva-w2": "Neon Genesis Evangelion Wide — The End of Evangelion",
    // CR (pachinko): o subtítulo em inglês que a própria carta imprime.
    "cdm-eva-cr1": "CR Neon Genesis Evangelion — The Angels Are Back Again",
    "cdm-eva-cr2": "CR Neon Genesis Evangelion — The Beginning and the End",
    "cdm-eva-cr3": "CR Evangelion — Evangelical of the Beginnings",
    // 新劇場版: o título em inglês do filme (2.0); "Chapter 2" é nosso (第2章).
    "cdm-eva-ha2": "Evangelion: 2.0 You Can (Not) Advance Chapter 2",
    // Fullmetal Alchemist (2026-11-22): as partes como o pacote as escreve
    // (PART 1–3, FINAL PART) e o título em inglês do filme ("Fullmetal
    // Alchemist the Movie: Conqueror of Shamballa"; o "The" maiúsculo é pra
    // ler bem dentro da seção, onde o groupCdmSets tira o nome da IP).
    "cdm-fma-p1": "Fullmetal Alchemist Part 1",
    "cdm-fma-p2": "Fullmetal Alchemist Part 2",
    "cdm-fma-p3": "Fullmetal Alchemist Part 3",
    "cdm-fma-p4": "Fullmetal Alchemist Final Part",
    "cdm-fma-m1": "Fullmetal Alchemist The Movie: Conqueror of Shamballa",
    // ---- Gundam War (jogo gw, sync-gundam-war.mjs). Tradução nossa (o SET_EN
    // do sync, travado no tests/gundam-war.test.mjs): "第N弾" vira "Part N".
    "gw-s01": "Part 1",
    "gw-s02": "Part 2 — The Ace Pilot Sorties",
    "gw-ds1a": "Dramatic Starter — Decisive Battle! Operation Star One",
    "gw-ds1b": "Dramatic Starter — Space Fortress A Baoa Qu",
    "gw-s03": "Part 3 — Memories of Space",
    "gw-s04": "Part 4 — New Wings",
    "gw-ds2a": "Dramatic Starter — Scars of Justice",
    "gw-ds2b": "Dramatic Starter — The Black Path of Conquest",
    "gw-ds2c": "Dramatic Starter — The Red Menace",
    "gw-s05": "Part 5 — Eternal Bonds",
    "gw-db1": "Dramatic Booster — One Year War",
    "gw-s06": "Part 6 — Pulse of a New Century",
    "gw-db2": "Dramatic Booster — Wing / Turn A",
    "gw-s07": "Part 7 — Waves of Innovation",
    "gw-bb1": "Based Booster",
    "gw-s08": "Part 8 — Battle Dust Under the Moon",
    "gw-ds3a": "Dramatic Starter — Gihren's Greed A",
    "gw-ds3b": "Dramatic Starter — Gihren's Greed B",
    "gw-s09": "Part 9 — Trails of Conflict",
    "gw-bb2": "Based Booster 2",
    "gw-s10": "Part 10 — Descendants of Time",
    "gw-ds4": "Dramatic Starter — Gundam SEED: Glorious ZAFT",
    "gw-db3": "Dramatic Booster — Gundam SEED",
    "gw-s11": "Part 11 — Death Match on the Blue Sea",
    "gw-cb1": "Collaboration Booster — Gundam Ace",
    "gw-s12": "Part 12 — Spiral of Fate",
    "gw-bb3": "Based Booster 3",
    "gw-s13": "Part 13 — Roar of Raging Fire",
    "gw-ext1": "Expansion Sheet Ver.1",
    "gw-gm1": "Dramatic Booster — Goddesses of the Battlefield",
    "gw-ext2": "Expansion Sheet Ver.2",
    "gw-s14": "Part 14 — Endless Destiny",
    "gw-ds5": "Dramatic Starter — Gundam SEED Destiny: Flash of the Minerva",
    "gw-db4": "Dramatic Booster — Gundam SEED Destiny",
    "gw-s15": "Part 15 — Stirrings of the Forbidden",
    "gw-db5": "Dramatic Booster — Mobile Suit Z Gundam The Movie",
    "gw-ts1a": "Tactical Starter — Gale of Gunfire",
    "gw-ts1b": "Tactical Starter — Wicked Blade of War",
    "gw-s16": "Part 16 — Crest of the Conqueror",
    "gw-db6": "Dramatic Booster — Gundam the Gundam",
    "gw-ts2": "Tactical Starter — Arena of Blazing Flames",
    "gw-s17": "Part 17 — The Undefeated School",
    "gw-eb1": "Extension Booster",
    "gw-gmc": "Goddesses of the Battlefield Coin Plus",
    "gw-s18": "Part 18 — Terrifying Military Might",
    "gw-db7": "Dramatic Booster — Photographs from the Front",
    "gw-s19": "Part 19 — Banner of Revolt",
    "gw-eb2": "Extension Booster 2",
    "gw-s20": "Part 20 — A World in Flux",
    "gw-dx1a": "DX Tactical Starter — The Cunning Commander",
    "gw-dx1b": "DX Tactical Starter — Lightning Cavalry",
    "gw-s21": "Part 21 — The Unleashed Blade",
    "gw-gm2": "Dramatic Booster — Goddesses of the Battlefield 2",
    "gw-s22": "Part 22 — Descent of the War God",
    "gw-dx2a": "DX Tactical Starter — Sword of Destruction and Rebirth",
    "gw-dx2b": "DX Tactical Starter — Envoy from Another World",
    "gw-s23": "Part 23 — Glorious War Archive",
    "gw-eb3": "Extension Booster 3",
    "gw-s26": "Part 26 — A Dialogue Called Battle",
    "gw-gma": "Goddesses of the Battlefield ADVENT",
    "gw-wb1": "Winners Booster 01",
    "gw-s27": "Part 27 — Apostles of Thunder",
    "gw-ws2": "Winners Starter — Pure White Steel Wings",
    "gw-s28": "Part 28 — Absolute Force",
    "gw-abs": "Always Beginning Set",
    "gw-promo": "Promotional Cards",
    "gw-prize": "Prize Cards",
    // ---- Saint Seiya (sync-saint-seiya.mjs): os três jogos, seiya (Carddass),
    // seiyatc (Trading Collection) e seiyacr (Crusade). No Carddass a SÉRIE vai
    // na frente ("Saint Paradise Act 1"), e o groupSeiyaSets a tira dentro da
    // seção (com o travessão que vem depois); as partes de 1988–89 não têm
    // prefixo. É o setNameEn do sync, travado no tests/saint-seiya.test.mjs; os
    // subtítulos japoneses em inglês são tradução nossa, salvo os do Reborn, que
    // o animecollection dá em inglês.
    "ss-cd01": "Part 1",
    "ss-cd02": "Part 2 — Battle Memorial",
    "ss-cd03": "Part 3 — The Sea Emperor's Ambition",
    "ss-sp01": "Saint Paradise Act 1",
    "ss-sp02": "Saint Paradise Act 2",
    "ss-sp03": "Saint Paradise Act 3",
    "ss-spx": "Saint Paradise Jumbo Carddass",
    "sstc-2000": "Trading Collection",
    "sstc-2000p": "Trading Collection Promo",
    "sstc-m1": "The Movie Part 1",
    "sstc-m1p": "The Movie Part 1 Promo",
    "sstc-m2": "The Movie Part 2",
    "sstc-tv": "TV Series & The Hades Chapter Sanctuary",
    "sstc-tvp": "TV Series & The Hades Chapter Sanctuary Box Cards",
    "sstc-hd": "The Hades Chapter Sanctuary Complete Edition",
    "sstc-hdp": "The Hades Chapter Sanctuary Complete Edition Promo",
    "sscr-01": "The Twelve Temples Arc",
    "sscr-02": "Saint Seiya Omega",
    "sscr-03": "Asgard & Sea Emperor Poseidon Arc",
    "sscr-04": "Omega: The Twelve Temples Arc",
    "sscr-05": "Hades Arc",
    "sscr-06": "Omega: New Cloth Arc",
    "sscr-07": "Legend of Sanctuary / Omega",
    "sscr-pr": "Promotion Cards",
    "ss-rb01": "Reborn Saint Paradise — A Heroic Legend Revived!",
    "ss-rb02": "Reborn Saint Paradise — Clash! The Proud Assassins",
    "ss-rb03": "Reborn Saint Paradise — Assemble! Gold Saints",
    // ---- Fullmetal Alchemist Carddass (sync-fma.mjs). O card game com o
    // nome do produto na frente ("Alchemic Card Battle File 1"), que o
    // groupFmaSets tira dentro da seção; as placas pelo nome do produto
    // (tradução nossa de アルケミストプレートコレクション). É o setNameEn do sync.
    "fma-f1": "Alchemic Card Battle File 1",
    "fma-f2": "Alchemic Card Battle File 2",
    "fma-f3": "Alchemic Card Battle File 3",
    "fma-f4": "Alchemic Card Battle File 4",
    "fma-pl1": "Alchemist Plate Collection",
    "fma-pl2": "Alchemist Plate Collection 2",
    "fma-pl3": "Alchemist Plate Collection 3",
    // ---- Pokémon Carddass (jogo pcd, sync-pokemon-carddass.mjs): as quatro
    // partes de 1996–97, パート1 a パート4 (o `en` do SETS do sync, travado no
    // tests/pokemon-carddass.test.mjs).
    "pcd-p1": "Part 1",
    "pcd-p2": "Part 2",
    "pcd-p3": "Part 3",
    "pcd-p4": "Part 4",
    // ---- Pokémon Carddass Anime Collection (jogo pcda,
    // sync-pokemon-anime-collection.mjs): as oito partes de 1998–99 (o `en` do
    // SETS do sync, travado no tests/pokemon-anime-collection.test.mjs).
    "pcda-p1": "Part 1",
    "pcda-p2": "Part 2: Mewtwo Strikes Back",
    "pcda-p3": "Part 3: Battle at Cinnabar Island",
    "pcda-p4": "Part 4: Enter Mewtwo",
    "pcda-p5": "Part 5: Into the Pokémon League",
    "pcda-p6": "Part 6: Into the Orange Islands",
    "pcda-p7": "Part 7: Revelation Lugia",
    "pcda-p8": "Part 8: Orange Islands Finale",
    // ---- Gundam Carddass (linha gcd do jogo gundam, sync-gundam-carddass.mjs).
    // Com a SÉRIE na frente ("SD Gundam Gaiden Part 1"): fora da página da linha
    // "Part 1" seria de cinco séries; dentro da seção da série o
    // groupGundamCarddassSets tira o prefixo. Subtítulos: tradução nossa do japonês
    // do 80storage (setNameEn do sync, travado no tests/gundam-carddass.test.mjs).
    // Só as partes que têm carta: as da 新SD戦国伝 sem fonte ficam no SETS do sync.
    "gcd-wd01": "SD Gundam World Part 1",
    "gcd-wd02": "SD Gundam World Part 2",
    "gcd-wd03": "SD Gundam World Part 3",
    "gcd-wd04": "SD Gundam World Part 4",
    "gcd-wd05": "SD Gundam World Part 5",
    "gcd-wd06": "SD Gundam World Part 6",
    "gcd-wd07": "SD Gundam World Part 7",
    "gcd-wd08": "SD Gundam World Part 8",
    "gcd-wd09": "SD Gundam World Part 9",
    "gcd-wd10": "SD Gundam World Part 10",
    "gcd-wd11": "SD Gundam World Part 11",
    "gcd-wd12": "SD Gundam World Part 12",
    "gcd-wd13": "SD Gundam World Part 13",
    "gcd-gd01": "SD Gundam Gaiden Part 1 — The Hero of Lacroa",
    "gcd-gd02": "SD Gundam Gaiden Part 2 — The Legendary Giant",
    "gcd-gd03": "SD Gundam Gaiden Part 3 — The Knights of Argus",
    "gcd-gd04": "SD Gundam Gaiden Part 4 — The Knight of Light",
    "gcd-gd05": "SD Gundam Gaiden Part 5 — The Sword of Vatras",
    "gcd-gd06": "SD Gundam Gaiden Part 6 — The Meteor Knights",
    "gcd-gd07": "SD Gundam Gaiden Part 7 — King Gundam",
    "gcd-gd08": "SD Gundam Gaiden Part 8 — The Knights of the Round Table",
    "gcd-gd09": "SD Gundam Gaiden Part 9 — The Holy Machine Soldier Revived",
    "gcd-gd10": "SD Gundam Gaiden Part 10 — Holy Machine Soldier vs. the Machine Soldier Army",
    "gcd-gd11": "SD Gundam Gaiden Part 11 — The Other Holy Machine Soldier",
    "gcd-gd12": "SD Gundam Gaiden Part 12 — Birth of the True Holy Machine Soldier",
    "gcd-gd13": "SD Gundam Gaiden Part 13 — The Crimson Mystic Machine Soldier",
    "gcd-gd14": "SD Gundam Gaiden Part 14 — The Six Armored Gods",
    "gcd-gd15": "SD Gundam Gaiden Part 15 — The Three Knights of Fate",
    "gcd-gd16": "SD Gundam Gaiden Part 16 — The Super Armored God of Light",
    "gcd-sg01": "SD Sengokuden Part 1 — Fūrinkazan Arc",
    "gcd-sg02": "SD Sengokuden Part 2 — Fūrinkazan Arc",
    "gcd-sg03": "SD Sengokuden Part 3 — Tenka Tōitsu Arc",
    "gcd-sg04": "SD Sengokuden Part 4 — Tenka Tōitsu Arc",
    "gcd-ns01": "Shin SD Sengokuden Part 1 — Chijō Saikyō Arc",
    "gcd-sd01": "SD Gundam Seiden Quest One — The Swordsman of Rion",
    "gcd-sd02": "SD Gundam Seiden Quest Two — The Strongest Fighter",
    "gcd-gg01": "Mobile Fighter G Gundam",
    "gcd-wdp": "SD Gundam World — Comic BomBom Prize Cards",
    // ---- Dragon Ball Carddass (sync-dbc-carddass.mjs): as 30 partes do Hondan
    // e o 特別弾 que fechou a linha (dbc-h31, set/1997 — não há "Part 31"), a
    // Super Battle, a Visual Adventure e a Super Barcode Wars. As três séries
    // entraram em 2026-11-12, com a fonte carta a carta (dbzcollection.fr); até
    // ali não geravam set e ficavam fora daqui. É o setNameEn do sync, travado
    // no tests/dbc-carddass.test.mjs. O Hondan com a série na frente (a página
    // de Sets tira o prefixo dentro da seção, groupDbcSets); as outras três são
    // jogos próprios desde 2026-11-13 (dbsb, dbva, dbbw) e o nome não repete o
    // jogo (contrato 7): "Part 1", "Special", "'95EX" (sem espaço: com ele o
    // aninhaPorNome faria do '95EX um chip "EX" no cartão do '95).
    "dbc-h01": "Hondan Part 1 — Great Martial Arts Showdown",
    "dbc-h02": "Hondan Part 2 — World Martial Arts Tournament",
    "dbc-h03": "Hondan Part 3 — Fierce Battle! The Saiyans",
    "dbc-h04": "Hondan Part 4 — Great Battle!! Planet Namek",
    "dbc-h05": "Hondan Part 5 — Sortie! The Ginyu Force",
    "dbc-h06": "Hondan Part 6 — Heated!! Goku vs. Ginyu",
    "dbc-h07": "Hondan Part 7 — Terror!! Frieza's Super Transformation!!",
    "dbc-h08": "Hondan Part 8 — Upheaval!! Super Saiyan",
    "dbc-h09": "Hondan Part 9 — Magnificent!! Strongest vs. Strongest",
    "dbc-h10": "Hondan Part 10 — Terror!! The Androids Awaken",
    "dbc-h11": "Hondan Part 11 — Rampage! Warriors of Steel",
    "dbc-h12": "Hondan Part 12 — Counterattack!! The Three Super Saiyans",
    "dbc-h13": "Hondan Part 13 — Terror!! The Cell Games Begin",
    "dbc-h14": "Hondan Part 14 — Showdown! The Ultimate Super Saiyan Awakens",
    "dbc-h15": "Hondan Part 15 — Victory! Birth of the Golden Warrior!!",
    "dbc-h16": "Hondan Part 16 — Rise Up!! The New Z Fighters",
    "dbc-h17": "Hondan Part 17 — Launch! The New Gohan Chapter",
    "dbc-h18": "Hondan Part 18 — Revival! The Legendary Majin",
    "dbc-h19": "Hondan Part 19 — Melee! The King of Destruction Appears",
    "dbc-h20": "Hondan Part 20 — Tremor! Ultimate Power Unleashed",
    "dbc-h21": "Hondan Part 21 — Complete! Super Fusion",
    "dbc-h22": "Hondan Part 22 — Deadly!! The Strongest Fusion Ever",
    "dbc-h23": "Hondan Part 23 — Ultimate Merge! Super Vegito Arrives",
    "dbc-h24": "Hondan Part 24 — And On to a Distant Battle (Part 1)",
    "dbc-h25": "Hondan Part 25 — And On to a Distant Battle (Part 2)",
    "dbc-h26": "Hondan Part 26 — Departure! On a New Adventure",
    "dbc-h27": "Hondan Part 27 — Explosion! Super Saiyan!!",
    "dbc-h28": "Hondan Part 28 — Invasion! The Super Life-Form",
    "dbc-h29": "Hondan Part 29 — Super Saiyan 4 Unleashed!!",
    "dbc-h30": "Hondan Part 30 — Emergence! The Ultimate Enemy, the Dragon Balls!?",
    "dbc-h31": "Hondan Special Part",
    "dbc-sb01": "Part 1",
    "dbc-sb02": "Part 2",
    "dbc-sb03": "Part 3",
    "dbc-sb04": "Part 4",
    "dbc-sb05": "Part 5",
    "dbc-sb06": "Part 6",
    "dbc-sb07": "Part 7",
    "dbc-sb08": "Part 8",
    "dbc-sb09": "Part 9",
    "dbc-sb10": "Part 10",
    "dbc-sb11": "Part 11",
    "dbc-sb12": "Part 12",
    "dbc-sb13": "Part 13",
    "dbc-sb14": "Part 14",
    "dbc-sb15": "Part 15",
    "dbc-sb16": "Part 16",
    "dbc-sb17": "Part 17",
    "dbc-sb18": "Part 18",
    "dbc-sb19": "Part 19",
    "dbc-sb20": "Part 20",
    "dbc-va01": "Part 1",
    "dbc-va02": "Part 2",
    "dbc-va03": "Part 3",
    "dbc-va04": "Part 4",
    "dbc-va05": "Part 5",
    "dbc-va06": "Special",
    "dbc-va07": "'95",
    "dbc-va08": "'95EX",
    "dbc-bw01": "Part 1",
    "dbc-bw02": "Part 2",
    "dbc-bw03": "Part 3",
    "dbc-bw04": "Part 4"
  };

  // Sets JAPONESES do Pokémon: mesma regra dos vintages acima, mas aqui o mapa
  // PRECISA do idioma pra ser consultado — estes setIds NÃO são exclusivos do
  // catálogo ja. `neo1`..`neo4` existem em en (Neo Genesis, Neo Discovery…) e
  // meia dúzia de SV são compartilhados com o chinês; sem o corte por idioma,
  // traduzir o japonês renomearia o set inglês junto.
  // Fonte: a coluna "Translated name" do "List of Japanese Pokémon Trading Card
  // Game expansions" da Bulbapedia — uma fonte só, verbatim, de propósito. Ela
  // diverge em alguns casos do apelido que a comunidade usa ("Rocket Gang" e
  // não "Team Rocket", "Terastal Fest ex" e não "…Festival ex"): preferir o
  // apelido caso a caso criaria um nome sem procedência, que é justamente o que
  // o comentário acima evita.
  // Fora do mapa de propósito: MBG, que a TCGdex já entrega em inglês.
  const JA_SET_EN = {
    // ---- Acrescentados em 21/09/2026 a partir da lista de expansões da Bulbapedia
    // (data/ja-enrich/_set-names.json, coluna "Translated name", verbatim),
    // casados pelo nome japonês do chunk.
    CP2: "Legendary Shine Collection",
    S10P: "Space Juggler",
    S10a: "Dark Phantasma",
    S11: "Lost Abyss",
    S11a: "Incandescent Arcana",
    S5I: "Single Strike Master",
    S6H: "Silver Lance",
    S6K: "Jet-Black Spirit",
    S7D: "Skyscraping Perfection",
    S8: "Fusion Arts",
    SM10a: "GG End",
    SM10b: "Sky Legend",
    SM11: "Miracle Twin",
    SM11a: "Remix Bout",
    SM1M: "Collection Moon",
    SM1S: "Collection Sun",
    SM1p: "Sun & Moon",
    SM2K: "Islands Await You",
    SM2L: "Alolan Moonlight",
    SM2p: "Facing a New Trial",
    SM3H: "To Have Seen the Battle Rainbow",
    SM3N: "Darkness that Consumes Light",
    SM3p: "Shining Legends",
    SM4A: "Ultradimensional Beasts",
    SM4S: "Awakened Heroes",
    SM5M: "Ultra Moon",
    SM5S: "Ultra Sun",
    SM5p: "Ultra Force",
    SM6: "Forbidden Light",
    SM6a: "Dragon Storm",
    SM6b: "Champion Road",
    SM7: "Sky-Splitting Charisma",
    SM7a: "Thunderclap Spark",
    SM7b: "Fairy Rise",
    SM8: "Super-Burst Impact",
    SM8a: "Dark Order",
    SM9: "Tag Bolt",
    SM9a: "Night Unison",
    SM9b: "Full Metal Wall",
    SV5M: "Cyber Judge",
    SV6a: "Night Wanderer",
    // ---- ポケットモンスターカードゲーム (1996-1999)
    PMCG1: "Expansion Pack",
    PMCG2: "Pokémon Jungle",
    PMCG3: "Mystery of the Fossils",
    PMCG4: "Rocket Gang",
    PMCG5: "Leaders' Stadium",
    PMCG6: "Challenge from the Darkness",
    // ---- neo (2000-2001)
    neo1: "Gold, Silver, to a New World...",
    neo2: "Crossing the Ruins...",
    neo3: "Awakening Legends",
    neo4: "Darkness, and to Light...",
    // ---- VS / web (2001)
    VS1: "Pokémon VS",
    web1: "Pokémon Web",
    // ---- ポケモンカードe (2001-2002)
    E1: "Base Expansion Pack",
    E2: "The Town on No Map",
    E3: "Wind from the Sea",
    E4: "Split Earth",
    E5: "Mysterious Mountains",
    // ---- PCG (2004-2006)
    PCG1: "Flight of Legends",
    PCG2: "Clash of the Blue Sky",
    PCG3: "Rocket Gang Strikes Back",
    PCG4: "Golden Sky, Silvery Ocean",
    PCG5: "Mirage Forest",
    PCG6: "Holon Research Tower",
    PCG7: "Holon Phantom",
    PCG8: "Miracle Crystal",
    PCG9: "Offense and Defense of the Furthest Ends",
    // ---- Concept Pack (2015)
    CP1: "Magma Gang VS Aqua Gang: Double Crisis",
    // ---- サン＆ムーン (2019)
    SM10: "Double Blaze",
    SM11b: "Dream League",
    SM12: "Alter Genesis",
    SM12a: "Tag All Stars",
    // ---- 剣と盾 (2022)
    S9: "Star Birth",
    S9a: "Battle Region",
    S12: "Paradigm Trigger",
    S12a: "VSTAR Universe",
    // ---- スカーレット&バイオレット (2023-2025)
    SV1S: "Scarlet ex",
    SV1V: "Violet ex",
    SV1a: "Triplet Beat",
    SV2D: "Clay Burst",
    SV2P: "Snow Hazard",
    SV2a: "Pokémon Card 151",
    SV3: "Ruler of the Black Flame",
    SV3a: "Raging Surf",
    SV4K: "Ancient Roar",
    SV4M: "Future Flash",
    // A TCGdex mandava SV4a com o nome do SV3a (レイジングサーフ) — bug da
    // fonte, corrigido por ela em 2026-11-11 (as 40 cartas que ela não lista
    // seguiram com o nome errado até o sync alinhá-las: sync-common
    // alinhaSetDasCongeladas). Aqui o certo aparece desde antes.
    SV4a: "Shiny Treasure ex",
    SV5K: "Wild Force",
    SV5a: "Crimson Haze",
    SV6: "Transformation Mask",
    SV7: "Stellar Miracle",
    SV7a: "Paradise Dragona",
    SV8: "Super Electric Breaker",
    SV8a: "Terastal Fest ex",
    SV9: "Battle Partners",
    SV9a: "Hot Wind Arena",
    SV10: "Glory of the Rocket Gang",
    SV11B: "Black Bolt",
    SV11W: "White Flare",
    SVK: "Stellar Miracle Deck Build Box",
    SVLN: "Starter Set Tera Type: Stellar Sylveon ex",
    SVLS: "Starter Set Tera Type: Stellar Ceruledge ex",
    // A TCGdex só dá o nome em japonês. O inglês é o do TCGplayer, que o site
    // já mostrava no `svpj`, a cópia deste set que saiu em 25/12/2026.
    "SV-P": "SV-P Promotional Cards",
    // ---- ポケモンカードゲーム MEGA (2025-2026)
    "M-P": "Mega Promo Card",
    M1S: "Mega Symphonia",
    M1L: "Mega Brave",
    M2: "Inferno X",
    M2a: "MEGA Dream ex",
    M3: "Nihil Zero",
    M4: "Ninja Spinner",
    M5: "Abyss Eye",
    M6: "Storm Emeralda",
    M6a: "30th Celebration",
    MC: "Start Deck 100 Battle Collection",
    // O WCS23 vinha do TCGplayer com este nome em inglês; desde 2026-11-08 a
    // TCGdex lista a carta 001 em japonês, e o set inteiro passou a ter o nome
    // japonês da fonte (sync-tcgdex, alinhaSetDasCongeladas). O inglês é o do
    // TCGplayer, que era o que o site já mostrava.
    WCS23: "2023 World Championships Yokohama Deck: Pikachu"
  };

  // Nome da SÉRIE, pelo original japonês (não pelo id: `neo`/`SV` colidem com o
  // en igual aos sets). Sem isto o cabeçalho de grupo da tela de Sets continuava
  // em japonês por cima de uma lista já traduzida. As séries que a TCGdex já
  // entrega em latim (PCG, VS, web) não precisam de entrada.
  const JA_SERIE_EN = {
    "ポケットモンスターカードゲーム": "Pocket Monsters Card Game",
    "ポケモンカード★neo": "Pokémon Card Neo",
    "ポケモンカードe": "Pokémon Card e",
    "サン＆ムーン": "Sun & Moon",
    "剣と盾": "Sword & Shield",
    "ポケモンカードゲーム スカーレット&バイオレット": "Scarlet & Violet",
    "ポケモンカードゲーム MEGA": "MEGA"
  };

  // ── Edição do set (2026-11-12) ────────────────────────────────────────────
  // Edição = o MESMO set impresso de novo: a 2ª edição do BP01 do Palworld, a
  // Worldwide English do Yu-Gi-Oh!, o Gold Edition do Movie Pack. Ela não
  // ganha cartão nem chip na lista de Sets (app.js, aninhaPorNome): mora num
  // seletor "Edição" no cartão "Visão geral" da página do set (detail.js).
  // Pedido do Fernando: o chip "2nd Edition" gastava o cartão, e jogo com
  // várias edições viraria uma fileira de chips. Regra do site (CATALOGO
  // 3.4): vale pra todo jogo, inclusive os que ainda vão entrar.
  // Só o que é reimpressão do set: "Special/Deluxe/Advanced Edition" do
  // Yu-Gi-Oh! são caixas com 2 a 7 promos (seguem chip), e o "Super
  // Pre-Release Edition" do One Piece é produto de evento. O nome tem de ser
  // "<original><separador><edição>", com ou sem parênteses.
  // Devolve { base, rotulo } (base = nome do set original) ou null.
  const EDICAO = /^(.+?)(?:\s*[:\-–—]\s*|\s+)\(?((?:\d+(?:st|nd|rd|th)|first|second|third|unlimited|revised|gold|secret)\s+edition|unlimited|worldwide english|第\d+版)\)?$/i;
  function edicaoDoSet(nome) {
    const m = EDICAO.exec(String(nome || "").trim());
    return m ? { base: m[1], rotulo: m[2] } : null;
  }

  window.SLEEVU_NOMES_SETS = { vintage: VINTAGE_SET_EN, ja: JA_SET_EN, serieJa: JA_SERIE_EN, edicaoDoSet };
})();
