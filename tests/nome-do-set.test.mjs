// Nome do set é só o nome do set (contrato 7 do docs/CATALOGO.md, 2026-11-02).
//
// Os syncs vintage punham o jogo ou a linha na frente ("Naruto CCG — The Path
// to Hokage", "Miracle Battle DB01 — …", "Carddass — First Stage"), e o
// TCGplayer faz o mesmo nos grupos genéricos dos modernos ("One Piece
// Promotion Cards"): o nome repetia o cabeçalho, o logo e o endereço, e o tile
// cortava justo a parte que diferencia os sets. Aqui ficam travados os
// catálogos vintage (o nome sai dos nossos syncs) e os da família TCGCSV (o
// nome do grupo passa por scripts/lib/nome-do-set.mjs). Pokémon, Magic e
// Lorcana usam o nome oficial da fonte, que já não traz o jogo na frente.
//
// E o 301 dos endereços que a mudança trocou: o de-para de
// scripts/data/sets-renomeados.json tem de apontar pra set que existe.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { JOGOS_URL, urlDoSet } from "../functions/_lib/jogos.js";
import { slugify } from "../functions/_lib/slug-carta.js";
import { setDoDePara, setAposentado } from "../functions/_lib/borda.js";
import { enderecosRenomeados } from "../scripts/lib/sets-renomeados.mjs";
import { baseDoEnderecoDoSet, agrupaPorSet, paginasDoJogo } from "../scripts/lib/paginas-de-set.mjs";
import { resolveMergedId } from "../scripts/lib/set-supersede.mjs";
import { nomeDoSet, NOMES_DO_JOGO as NOMES_TCGCSV } from "../scripts/lib/nome-do-set.mjs";

function catalogo(jogo) {
  // Yu-Gi-Oh!: padrão Magic, só os chunks são versionados.
  if (jogo === "ygo") {
    const dir = new URL("../data/ygo/sets/", import.meta.url);
    return readdirSync(dir).filter((f) => f.endsWith(".json")).flatMap((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));
  }
  // Pokémon: os chunks data/sets/<idioma>/<set>.json (o cards.js da raiz é amostra).
  if (jogo === "pokemon") {
    const raiz = new URL("../data/sets/", import.meta.url);
    return readdirSync(raiz).flatMap((lang) => {
      const dir = new URL(`${lang}/`, raiz);
      return readdirSync(dir).filter((f) => f.endsWith(".json")).flatMap((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));
    }).filter((c) => !c.retired);
  }
  const s = readFileSync(new URL(`../data/${jogo}/cards.js`, import.meta.url), "utf8");
  return JSON.parse(s.slice(s.indexOf("["), s.lastIndexOf("]") + 1));
}
const tabela = JSON.parse(readFileSync(new URL("../scripts/data/sets-renomeados.json", import.meta.url), "utf8"));
const automatico = JSON.parse(readFileSync(new URL("../data/sets-renomeados-auto.json", import.meta.url), "utf8"));
const merges = JSON.parse(readFileSync(new URL("../data/card-id-merges.json", import.meta.url), "utf8"));

// Vintage: nomes do jogo e das linhas, como apareceriam na frente do set.
// `sets` limita aos setIds das linhas vintage quando o catálogo mistura
// moderno.
const NOMES_DO_JOGO = {
  // Gundam Carddass: a marca do jogo no Japão é "SDガンダム カードダス"; a série
  // abre o nome sem ela ("本弾 第1弾", "外伝 第1弾「…」"). "機動武闘伝Gガンダム" é
  // o título do anime, e não começa com a marca.
  gcd: { nomes: ["Gundam", "GUNDAM", "SD Gundam", "SDガンダム", "ガンダム", "Carddass", "カードダス"] },
  // Gundam War: o set é o produto (第1弾, ドラマチックブースター「…」), sem o
  // "ガンダムウォー" da frente.
  gw: { nomes: ["Gundam War", "GUNDAM WAR", "GUNDAMWAR", "ガンダムウォー", "Carddass Masters", "カードダスマスターズ"] },
  // Saint Seiya, três jogos (2026-11-13): nem a marca (聖闘士星矢) nem o jogo
  // abrem o nome do set. No Carddass, as partes de 1988–89 são "パート2「…」" e
  // a série abre o resto ("セイントパラダイス ACT.1"). Exceções: a Trading
  // Collection de 2000, cujo nome É トレーディングコレクション (não tem
  // subtítulo), e a promo dela; e, no Crusade, o 聖闘士星矢Ω, que é o título do
  // anime e abre o nome de três produtos.
  seiya: { nomes: ["Saint Seiya", "SAINT SEIYA", "聖闘士星矢", "星矢", "Carddass", "カードダス"] },
  seiyatc: { nomes: ["Saint Seiya", "聖闘士星矢", "Trading Collection", "トレーディングコレクション"], oficiais: ["トレーディングコレクション", "トレーディングコレクション プロモ"] },
  // Fullmetal Alchemist Carddass: o produto abre o nome ("ALCHEMIC CARD
  // BATTLE FILE.1", "アルケミストプレートコレクション"), a IP e o jogo não.
  fma: { nomes: ["Fullmetal Alchemist", "FULLMETAL ALCHEMIST", "鋼の錬金術師", "Carddass", "カードダス"] },
  seiyacr: { nomes: ["Saint Seiya", "聖闘士星矢", "Crusade", "クルセイド"], oficiais: ["聖闘士星矢Ω", "聖闘士星矢Ω～黄金十二宮編～", "聖闘士星矢Ω～新生聖衣編～"] },
  // Pokémon Carddass (2026-11-16): o set é a parte ("パート1"), sem a marca
  // (ポケットモンスター, Pokémon) nem o produto (カードダス) na frente.
  pcd: { nomes: ["Pokémon", "Pokemon", "POKEMON", "ポケモン", "ポケットモンスター", "Pocket Monsters", "Carddass", "カードダス"] },
  // A Anime Collection (2026-11-30) idem, e sem o "アニメコレクション".
  pcda: { nomes: ["Pokémon", "Pokemon", "POKEMON", "ポケモン", "ポケットモンスター", "Pocket Monsters", "Carddass", "カードダス", "Anime Collection", "アニメコレクション"] },
  // Naruto Boruto Card Game: o grupo do TCGplayer é "NB Tournament Pack
  // Cards"; o set fica sem a sigla do jogo na frente.
  narutoboruto: { nomes: ["Naruto Boruto", "NARUTO BORUTO", "Chrono Clash", "NB "] },
  // Naruto Trading Cards: o set é o produto ("エッチングカードコレクション2",
  // "トレーディングコレクション 忍術大全"), sem o "NARUTO-ナルト-" da frente.
  narutotc: { nomes: ["Naruto", "NARUTO", "ナルト", "Trading Cards"] },
  // "疾風伝"/"Shippuden": a linha nrt-scg (2007–2008). Só a promo leva
  // "（疾風伝）", no fim, pra não ter o mesmo nome do set de 2002.
  naruto: { nomes: ["Naruto", "NARUTO", "ナルト", "Data Carddass", "データカードダス", "疾風伝", "Shippuden"] },
  onepiece: { nomes: ["One Piece", "ONE PIECE", "ワンピース", "Carddass", "カードダス", "OP 2002", "OP2002"], sets: /^(opcd|op2002)-/ },
  mbc: { nomes: ["Miracle Battle", "ミラクルバトル"] },
  // Carddass Masters: a IP abre o nome do set ("HUNTER×HUNTER パート1 …"), o
  // jogo não.
  cdm: { nomes: ["Carddass", "CARDDASS", "カードダス", "Masters", "MASTERS", "マスターズ"] },
  hxh: { nomes: ["Hunter", "HUNTER", "ハンター", "Hyper Battle", "ハイパーバトル", "Carddass", "カードダス"] },
  dbc: { nomes: ["Dragon Ball", "DRAGON BALL", "ドラゴンボール", "Carddass", "カードダス"] },
  // As três séries paralelas do Carddass (jogos próprios desde 2026-11-13): o
  // set é o número da série ("第1弾", "第1集", "パート1", "'95EX"), sem a IP, a
  // marca nem o nome da linha na frente.
  dbsb: { nomes: ["Dragon Ball", "DRAGON BALL", "ドラゴンボール", "Carddass", "カードダス", "Super Battle", "スーパーバトル"] },
  dbva: { nomes: ["Dragon Ball", "DRAGON BALL", "ドラゴンボール", "Carddass", "カードダス", "Visual Adventure", "ビジュアルアドベンチャー"] },
  dbbw: { nomes: ["Dragon Ball", "DRAGON BALL", "ドラゴンボール", "Carddass", "カードダス", "Barcode Wars", "バーコードウォーズ"] },
  dbz: { nomes: ["Dragon Ball", "DBZ"] },
  harrypotter: { nomes: ["Harry Potter"] },
  // "LOTR Online" é o jogo DIGITAL da Decipher, outro produto: sem ele o nome
  // viraria "Online Promos".
  lotr: { nomes: ["The Lord of the Rings", "Lord of the Rings", "LOTR"], oficiais: ["LOTR Online Promos"] },
  wow: { nomes: ["World of Warcraft", "Warcraft", "WoW"] },
  // Jogos de fonte própria (fora da TCGCSV) que entraram depois do contrato 7 e
  // não estavam aqui: o set é o produto ("Starter Deck REALITY", "Konoha Shidō",
  // "Heaven Scroll Series 1"), sem a marca na frente. "Marvel" sozinho entra
  // porque o jogo é a licença da Marvel e nenhum set abre com ela; "Naruto" é a
  // IP e o jogo ("Naruto Mythos", "Naruto Kayou") nunca abre o nome.
  herorush: { nomes: ["Marvel Hero Rush", "Hero Rush", "Marvel"] },
  narutomythos: { nomes: ["Naruto Mythos", "Naruto", "NARUTO"] },
  narutokayou: { nomes: ["Naruto Kayou", "Naruto", "NARUTO", "火影忍者", "Kayou"] }
};

// Começa com o nome do jogo: em latim, seguido de fim ou de algo que não é
// letra/número ("Magic 2015" não é "MagicFest"); em japonês, colado mesmo
// ("カードダス本弾").
function comecaComONomeDoJogo(set, nomes) {
  return nomes.find((nome) => {
    if (!set.startsWith(nome)) return false;
    if (/[^\x00-\x7f]$/.test(nome)) return true;
    return !/^[A-Za-z0-9]/.test(set.slice(nome.length));
  }) || null;
}

test("a régua: nome do jogo na frente, sim; nome que só começa parecido, não", () => {
  assert.equal(comecaComONomeDoJogo("Naruto CCG — The Path to Hokage", ["Naruto"]), "Naruto");
  assert.equal(comecaComONomeDoJogo("カードダス本弾 第1弾", ["カードダス"]), "カードダス");
  assert.equal(comecaComONomeDoJogo("ナルティメットカードバトル 第１弾", ["ナルト"]), null);
  assert.equal(comecaComONomeDoJogo("WoWzers", ["WoW"]), null);
  assert.equal(comecaComONomeDoJogo("WoW: Promos", ["WoW"]), "WoW");
  assert.equal(comecaComONomeDoJogo("The Path to Hokage", ["Naruto"]), null);
});

test("set dos syncs vintage não leva o nome do jogo nem da linha na frente", () => {
  for (const [jogo, { nomes, sets, oficiais = [] }] of Object.entries(NOMES_DO_JOGO)) {
    const vistos = new Set();
    for (const c of catalogo(jogo)) {
      if (sets && !sets.test(String(c.setId))) continue;
      if (vistos.has(c.set)) continue;
      vistos.add(c.set);
      if (oficiais.includes(c.set)) continue;
      const nome = comecaComONomeDoJogo(String(c.set), nomes);
      assert.equal(nome, null, `${jogo} ${c.setId}: "${c.set}" começa com "${nome}" — o jogo já está no cabeçalho (contrato 7 do docs/CATALOGO.md)`);
    }
    assert.ok(vistos.size > 0, `${jogo}: catálogo sem sets`);
  }
});

test("nomeDoSet: tira a marca dos grupos genéricos do TCGplayer, não do título de outra obra", () => {
  assert.equal(nomeDoSet("onepiece", "One Piece Promotion Cards"), "Promotion Cards");
  assert.equal(nomeDoSet("fab", "Flesh and Blood: Promo Cards"), "Promo Cards");
  assert.equal(nomeDoSet("dbfw", "Fusion World Energy Markers"), "Energy Markers");
  assert.equal(nomeDoSet("riftbound", "Riftbound Judge Promotional Cards"), "Judge Promotional Cards");
  assert.equal(nomeDoSet("ygo", "Yu-Gi-Oh! Tokens"), "Tokens");
  // Série, mangá, videogame, filme e evento com a marca no título ficam.
  assert.equal(nomeDoSet("ygo", "Yu-Gi-Oh! GX Tag Force Promotional Cards"), "Yu-Gi-Oh! GX Tag Force Promotional Cards");
  assert.equal(nomeDoSet("ygo", "Yu-Gi-Oh! R Manga Promo"), "Yu-Gi-Oh! R Manga Promo");
  assert.equal(nomeDoSet("ygo", "Yu-Gi-Oh! Day Promos"), "Yu-Gi-Oh! Day Promos");
  assert.equal(nomeDoSet("digimon", "Digimon LIBERATOR"), "Digimon LIBERATOR");
  // Só a marca inteira, e o resto do nome não é tocado.
  assert.equal(nomeDoSet("gundam", "Gundamverse"), "Gundamverse");
  assert.equal(nomeDoSet("onepiece", "Extra Booster: One Piece Heroines Edition"), "Extra Booster: One Piece Heroines Edition");
  assert.equal(nomeDoSet("onepiece", "One Piece"), "One Piece");
  assert.equal(nomeDoSet("magic", "Magic 2015"), "Magic 2015");
  // Godzilla: só o nome inteiro do jogo sai; o monstro que abre o set fica.
  assert.equal(nomeDoSet("godzilla", "Godzilla Card Game Promo Cards"), "Promo Cards");
  assert.equal(nomeDoSet("godzilla", "Booster Set 1: Godzilla VS. Godzilla"), "Booster Set 1: Godzilla VS. Godzilla");
  assert.equal(nomeDoSet("godzilla", "Godzilla Minus One"), "Godzilla Minus One");
  // Final Fantasy TCG: o "FF:" das promos sai; o FF que é tema do set fica.
  assert.equal(nomeDoSet("fftcg", "FF: Promo Cards"), "Promo Cards");
  assert.equal(nomeDoSet("fftcg", "Boss Deck: Final Fantasy VII"), "Boss Deck: Final Fantasy VII");
  assert.equal(nomeDoSet("fftcg", "Final Fantasy VII Collection"), "Final Fantasy VII Collection");
  assert.equal(nomeDoSet("fftcg", "FFXIV Starter"), "FFXIV Starter");
  // Vanguard: o "Vanguard" que é parte do título fica.
  assert.equal(nomeDoSet("vanguard", "Cardfight Vanguard Promo Cards"), "Promo Cards");
  assert.equal(nomeDoSet("vanguard", "Vanguard & Deletor"), "Vanguard & Deletor");
});

test("catálogo da família TCGCSV já está com o nome que o sync grava hoje", () => {
  for (const jogo of Object.keys(NOMES_TCGCSV)) {
    const vistos = new Set();
    for (const c of catalogo(jogo)) {
      if (vistos.has(c.set)) continue;
      vistos.add(c.set);
      assert.equal(c.set, nomeDoSet(jogo, c.set), `${jogo} ${c.setId}: "${c.set}" — rode o sync (scripts/lib/nome-do-set.mjs)`);
    }
    assert.ok(vistos.size > 0, `${jogo}: catálogo sem sets`);
  }
});

test("dentro de um jogo, dois sets não dividem o nome (é a chave do set e do endereço)", () => {
  for (const jogo of new Set([...Object.keys(NOMES_DO_JOGO), ...Object.keys(NOMES_TCGCSV)])) {
    if (jogo === "ygo") continue; // edições regionais do mesmo set dividem o nome de propósito
    const idsDoNome = new Map();
    for (const c of catalogo(jogo)) {
      if (!idsDoNome.has(c.set)) idsDoNome.set(c.set, new Set());
      idsDoNome.get(c.set).add(c.setId);
    }
    const renomeados = new Set(Object.values(tabela.games).flatMap((m) => Object.values(m)));
    for (const [nome, ids] of idsDoNome) {
      // A trava vale pros sets que este trabalho renomeou; homônimo que a fonte
      // já tinha (pré-release e set no mesmo nome, edições) é outra conversa.
      if (![...ids].some((id) => renomeados.has(id))) continue;
      assert.equal(ids.size, 1, `${jogo}: "${nome}" é o nome de ${[...ids].join(", ")}`);
    }
  }
});

// O setId da tabela pode sumir na fonte, no sync diário e sem PR: o deploy então
// registra pra onde as cartas foram (data/sets-renomeados-auto.json, 2026-12-19),
// e o endereço segue valendo. Antes disso o CI ficava vermelho na PR seguinte,
// que não tinha nada com isso (Riftbound, 16 a 18/12/2026). Falha quando nem a
// tabela nem o registro resolvem: o set se espalhou sem maioria ou saiu do
// catálogo, e aí o destino é decisão de gente ("" = vai pra página do jogo).
test("sets-renomeados.json: todo endereço antigo leva a um set que existe naquele /games", () => {
  const porUrl = new Map(JOGOS_URL.map((j) => [j.url, j]));
  // A mesma conta do prerender, só pro que a tabela sozinha não resolve.
  const pelaBorda = (url, cartas) => enderecosRenomeados(paginasDoJogo(porUrl.get(url).game, agrupaPorSet(cartas)),
    { games: { [url]: tabela.games[url] || {} }, set: tabela.set }, automatico, (id) => resolveMergedId(id, merges));
  const SEM_DESTINO = "e o registro automático não sabe pra onde as cartas foram: aponte a tabela pro set de hoje, ou \"\" se ele se dividiu";
  const doUrl = (url) => {
    const jogo = porUrl.get(url);
    assert.ok(jogo, `${url}: não é endereço de jogo (functions/_lib/jogos.js)`);
    return catalogo(jogo.game).filter((c) => urlDoSet(jogo.game, c.setId) === url);
  };
  let total = 0;
  for (const [url, dePara] of Object.entries(tabela.games)) {
    const cartas = doUrl(url);
    const setIds = new Set(cartas.map((c) => c.setId));
    // O slug de hoje é o da régua do prerender (nome, ou o setId quando o nome
    // japonês só deixa ruído: "30-db" é hoje "dbc-h30", 2026-11-28).
    const slugsDeHoje = new Set(cartas.map((c) => baseDoEnderecoDoSet(c.set, c.setId).base));
    for (const [antigo, setId] of Object.entries(dePara)) {
      total++;
      assert.match(antigo, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${url}: "${antigo}" não é slug`);
      // "" = set aposentado (dividido em outros): vai pra página do jogo.
      if (setId !== "" && !setIds.has(setId)) {
        const hoje = (pelaBorda(url, cartas).porUrl.get(url) || {})[antigo];
        assert.ok(hoje, `${url}/${antigo}: o set ${setId} não está em /games/${url}, ${SEM_DESTINO}`);
      }
      // Se um set de hoje tem esse nome, o endereço é dele e o de-para não vale.
      assert.ok(!slugsDeHoje.has(antigo), `${url}/${antigo}: é o slug de um set de hoje`);
    }
  }
  assert.ok(total >= 213, `de-para encolheu: ${total}`);
  for (const [antigo, destino] of Object.entries(tabela.set)) {
    const [url, setId] = destino.split("/");
    const cartas = doUrl(url);
    if (cartas.some((c) => c.setId === setId)) continue;
    assert.ok(pelaBorda(url, cartas).legado[antigo], `/set/${antigo}: o set ${setId} não está em /games/${url}, ${SEM_DESTINO}`);
  }
});

test("enderecosRenomeados: setId -> slug de hoje; set vivo com o slug antigo vence; chave do /set/ fixada", () => {
  const pages = [
    { url: "naruto-ccg", slug: "the-path-to-hokage", cards: [{ setId: "nrt-ccg-s01" }] },
    { url: "naruto-ccg", slug: "naruto-ccg-promo", cards: [{ setId: "nrt-ccg-novo" }] },
    { url: "naruto-card-game", slug: "promotion-cards", cards: [{ setId: "nrt-ncg-promo" }] },
    { url: "outro", slug: "the-path-to-hokage", cards: [{ setId: "nrt-ccg-s01" }] }
  ];
  const { porUrl, legado, avisos } = enderecosRenomeados(pages, {
    games: {
      "naruto-ccg": {
        "naruto-ccg-the-path-to-hokage": "nrt-ccg-s01",
        "naruto-ccg-promo": "nrt-ccg-promo",
        "naruto-ccg-sumiu": "nrt-ccg-s99"
      }
    },
    set: { "promotion-cards": "naruto-card-game/nrt-ncg-promo", "sumiu": "naruto-ccg/nrt-ccg-s99" }
  });
  assert.deepEqual(porUrl.get("naruto-ccg"), { "naruto-ccg-the-path-to-hokage": "the-path-to-hokage" });
  assert.equal(porUrl.has("outro"), false);
  assert.deepEqual(legado, { "promotion-cards": "naruto-card-game/promotion-cards" });
  assert.equal(avisos.length, 2);
  assert.match(avisos.join(" "), /nrt-ccg-s99/);
});

test("set aposentado: \"\" no de-para vira \"\" no mapa do jogo, sem chave do /set/, e a borda reconhece", () => {
  const pages = [{ url: "naruto-card-game-2002", slug: "secret-technique-starter-box", cards: [{ setId: "nrt-sp-higi" }] }];
  const { porUrl, legado, avisos } = enderecosRenomeados(pages, { games: { "naruto-card-game-2002": { "expansions-specials": "", "secret-technique-starter-box": "" } } });
  // o slug de um set de hoje não vira aposentado
  assert.deepEqual(porUrl.get("naruto-card-game-2002"), { "expansions-specials": "" });
  assert.deepEqual(legado, {});
  assert.deepEqual(avisos, []);
  const mapa = { s: { "secret-technique-starter-box": {} }, r: { "expansions-specials": "", "velho": "secret-technique-starter-box" } };
  assert.equal(setAposentado(mapa, "expansions-specials"), true);
  assert.equal(setAposentado(mapa, "velho"), false);
  assert.equal(setAposentado(mapa, "outro"), false);
  assert.equal(setAposentado(null, "expansions-specials"), false);
  assert.equal(setDoDePara(mapa, "expansions-specials"), null);
});

test("setDoDePara: só devolve set que está no mapa", () => {
  const mapa = { s: { "the-path-to-hokage": {} }, r: { "naruto-ccg-the-path-to-hokage": "the-path-to-hokage", "velho": "nao-existe" } };
  assert.equal(setDoDePara(mapa, "naruto-ccg-the-path-to-hokage"), "the-path-to-hokage");
  assert.equal(setDoDePara(mapa, "velho"), null);
  assert.equal(setDoDePara(mapa, "the-path-to-hokage"), null);
  assert.equal(setDoDePara({ s: {} }, "qualquer"), null);
  assert.equal(setDoDePara(null, "qualquer"), null);
  // Link compartilhado com o nome antigo: o slug dele é a chave.
  assert.equal(setDoDePara(mapa, slugify("Naruto CCG — The Path to Hokage")), "the-path-to-hokage");
});
