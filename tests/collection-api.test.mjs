// Contrato do /api/collection: as queries que a borda roda pra devolver as
// cartas e os preços de quem coleciona. Banco real (node:sqlite) montado com o
// MESMO esquema que vai pro D1. Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  SCHEMA, SCHEMA_PRICES, buildCards, buildPrices, buildPricesJson, buildSearch, idsComBase,
  basePricingId, LOTE_IDS, cardRows, formasNumericas, prefixoLike, termosDaBusca, palavras,
  TETO_OPERANDO, LIMITE_COMPLETO
} from "../functions/api/_search-sql.js";
import { loadShared } from "./lib/shared-sandbox.mjs";

function banco() {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  db.exec(SCHEMA_PRICES);
  const carta = db.prepare(`INSERT INTO cards
    (game,id,name,set_name,number,card_type,cost,rarity,color,set_id,artist,language,image,variants,released)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  // base1-4 (EN, com variantes) e sua versão -pt (sem preço próprio)
  carta.run("pokemon", "base1-4", "Charizard", "Base Set", "4", "", "", "Rare", "Fire",
    "base1", "Mitsuhiro Arita", "en", "https://img/4.png", JSON.stringify(["1st Edition", "Holo"]), "1999-01-09");
  carta.run("pokemon", "base1-4-pt", "Charizard", "Base Set", "4", "", "", "Rare", "Fire",
    "base1", "Mitsuhiro Arita", "pt", "https://img/4pt.png", JSON.stringify(["Holo"]), "1999-01-09");
  carta.run("lorcana", "tfc-1", "Ariel", "The First Chapter", "1", "", "", "Common", "Amber",
    "tfc", "X", "en", "https://img/a.png", JSON.stringify(["Normal", "Foil"]), "2023-08-18");
  const preco = db.prepare("INSERT INTO prices (game,id,j) VALUES (?,?,?)");
  preco.run("pokemon", "base1-4", JSON.stringify({ u: 320.5, e: 290, uf: 900, g: { 10: { s: 9999, n: 3 } } }));
  preco.run("lorcana", "tfc-1", JSON.stringify({ u: 1.5 }));
  return db;
}

const roda = (db, q) => (q ? db.prepare(q.sql).all(...q.params) : []);

test("buildCards devolve a carta no contrato do chunk (com variantes e imagem)", () => {
  const db = banco();
  const linhas = roda(db, buildCards("pokemon", ["base1-4"]));
  assert.equal(linhas.length, 1);
  const c = linhas[0];
  assert.equal(c.name, "Charizard");
  assert.equal(c.set_name, "Base Set");
  assert.equal(c.set_id, "base1");
  assert.equal(c.artist, "Mitsuhiro Arita");
  assert.equal(c.image, "https://img/4.png");
  assert.equal(c.language, "en");
  assert.equal(c.released, "1999-01-09");
  // variantes viajam como JSON — é o que decide de qual preço a cópia vale
  assert.deepEqual(JSON.parse(c.variants), ["1st Edition", "Holo"]);
});

test("buildCards não vaza carta de outro jogo", () => {
  const db = banco();
  assert.equal(roda(db, buildCards("pokemon", ["tfc-1"])).length, 0);
  assert.equal(roda(db, buildCards("lorcana", ["tfc-1"])).length, 1);
});

test("buildPrices traz o preço da carta BASE pra localizada sem preço próprio", () => {
  const db = banco();
  // A -pt não tem linha de preço; o cardValue cai na base. Sem os ids base na
  // consulta, o Portfólio somaria MENOS que a tela que usa chunk.
  const ids = idsComBase(["base1-4-pt"]);
  assert.ok(ids.includes("base1-4"), "id base incluído");
  const linhas = roda(db, buildPrices("pokemon", ids));
  const porId = Object.fromEntries(linhas.map((l) => [l.id, JSON.parse(l.j)]));
  assert.equal(porId["base1-4"].u, 320.5);
  assert.equal(porId["base1-4"].uf, 900);
  // O preço volta VERBATIM: o graded aninhado tem de sobreviver ao trajeto.
  assert.equal(porId["base1-4"].g["10"].s, 9999);
});

test("idsComBase não duplica quando o id já é base", () => {
  assert.deepEqual(idsComBase(["base1-4", "base1-4"]), ["base1-4"]);
  assert.deepEqual(idsComBase(["x-1-pt"]).sort(), ["x-1", "x-1-pt"]);
  // A japonesa tem numeração própria: o id sem o idioma é outra carta (preco-herdado.test.mjs).
  assert.deepEqual(idsComBase(["x-1-ja"]), ["x-1-ja"]);
});

test("basePricingId da borda casa com o do cliente (mesma régua dos dois lados)", () => {
  const sb = loadShared("window.__test = { basePricingId };");
  const doCliente = sb.window.__test.basePricingId;
  for (const id of ["base1-4", "base1-4-pt", "sv3-1-ja", "x-9-zh-cn", "y-2-zh-tw", "z-3-zh", "w-4-en"]) {
    assert.equal(basePricingId(id), doCliente(id), `divergiu em ${id}`);
  }
});

test("um lote cabe no teto de parâmetros do D1", () => {
  const ids = Array.from({ length: LOTE_IDS }, (_, i) => `c-${i}`);
  const q = buildCards("pokemon", ids);
  assert.equal(q.params.length, LOTE_IDS + 1);       // + o jogo
  assert.ok(q.params.length <= 100, "dentro do teto de 100 do D1");
});

test("lista vazia não vira query (nem SELECT sem filtro)", () => {
  assert.equal(buildCards("pokemon", []), null);
  assert.equal(buildPrices("pokemon", []), null);
});

// Palavras de busca pro banco de teste (o banco() só põe as cartas).
function comPalavras(db) {
  const w = db.prepare("INSERT INTO card_words (game,word,id) VALUES (?,?,?)");
  [["pokemon", "charizard", "base1-4"], ["pokemon", "base", "base1-4"],
    ["pokemon", "charizard", "base1-4-pt"], ["pokemon", "base", "base1-4-pt"],
    ["lorcana", "ariel", "tfc-1"], ["lorcana", "chapter", "tfc-1"]].forEach((l) => w.run(...l));
  return db;
}

test("busca por prefixo USA o índice — NOCASE + sem ESCAPE travados no plano", () => {
  // As duas condições da otimização do LIKE (word COLLATE NOCASE no SCHEMA e
  // query sem cláusula ESCAPE) degradam pra VARREDURA em silêncio se alguém
  // desfizer qualquer uma — foi assim que a global passou a ler 1,7M linhas
  // por palavra e estourou a cota do D1. Este teste quebra na hora.
  const db = comPalavras(banco());
  for (const q of [buildSearch("pokemon", "chari", 10), buildSearch("all", "chari", 10)]) {
    const plano = db.prepare("EXPLAIN QUERY PLAN " + q.sql).all(...q.params).map((r) => r.detail).join(" | ");
    assert.match(plano, /word>\?/, `plano sem range de prefixo: ${plano}`);
    assert.doesNotMatch(plano, /SCAN card_words/, `varredura completa: ${plano}`);
  }
});

test("busca acha por prefixo e interseção de palavras", () => {
  const db = comPalavras(banco());
  // "chari base" = charizard* ∩ base* — as DUAS versões (en e -pt) da carta
  const hits = roda(db, buildSearch("pokemon", "chari base", 10));
  assert.deepEqual(hits.map((h) => h.id).sort(), ["base1-4", "base1-4-pt"]);
  // global: acha em qualquer jogo e diz de qual veio (g na resposta da Function)
  const g = roda(db, buildSearch("all", "ariel", 10));
  assert.deepEqual(g.map((h) => [h.game, h.id]), [["lorcana", "tfc-1"]]);
});

// Cartas com NÚMERO indexado como o cardRows faz hoje: número + total do set.
// A Nymble é guardada como "9" + 94 (Pokémon antigo/TCGdex), a Spewpa como
// "009" + 198 (Pokémon moderno, já zero-preenchido).
function comNumeros(db) {
  const carta = db.prepare(`INSERT INTO cards
    (game,id,name,set_name,number,card_type,cost,rarity,color,set_id,artist,language,image,variants,released)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  carta.run("pokemon", "x-9", "Nymble", "Set X", "9", "", "", "Common", "", "x", "", "en", "", "[]", "2024-01-01");
  carta.run("pokemon", "sv01-009", "Spewpa", "Scarlet & Violet", "009", "", "", "Common", "", "sv01", "", "en", "", "[]", "2023-03-31");
  const w = db.prepare("INSERT INTO card_words (game,word,id) VALUES (?,?,?)");
  for (const c of [{ id: "x-9", name: "Nymble", set: "Set X", number: "9", setTotal: 94 },
    { id: "sv01-009", name: "Spewpa", set: "Scarlet & Violet", number: "009", setTotal: 198 }]) {
    for (const p of cardRows("pokemon", c).words) w.run(p.game, p.word, p.id);
  }
  return db;
}

test("cardRows: o total do set entra como palavra EXTRA; número com barra não duplica", () => {
  const r = cardRows("pokemon", { id: "x-9", name: "Nymble", set: "Set X", number: "9", setTotal: 94 });
  assert.deepEqual(r.extras.map((w) => w.word), ["94"]);
  assert.deepEqual(r.legado.map((w) => w.word), ["nymble", "set", "x", "9"]);
  assert.deepEqual(r.words.map((w) => w.word), ["nymble", "set", "x", "9", "94"]);
  const barra = cardRows("pokemon", { id: "base1-4", name: "Charizard", set: "Base Set", number: "4/102", setTotal: 102 });
  assert.deepEqual(barra.extras, []);
  assert.ok(barra.words.some((w) => w.word === "102"));
  // Total repetido no nome/set não entra duas vezes (Set "2024" com total 2024 é raro, mas o dedupe é a regra).
  const rep = cardRows("pokemon", { id: "y-1", name: "Carta 94", set: "S", number: "1", setTotal: 94 });
  assert.deepEqual(rep.extras, []);
});

test("número casa por IGUALDADE nas suas escritas: 009/094, 9/94, nome + número", () => {
  const db = comNumeros(banco());
  const ids = (q) => roda(db, buildSearch("pokemon", q, 10)).map((h) => h.id).sort();
  assert.deepEqual(ids("009/094"), ["x-9"]);          // o impresso acha a guardada como "9"
  assert.deepEqual(ids("9/94"), ["x-9"]);
  assert.deepEqual(ids("nymble 9"), ["x-9"]);
  assert.deepEqual(ids("Nymble (009/094)"), ["x-9"]);
  assert.deepEqual(ids("spewpa 9"), ["sv01-009"]);    // "9" acha a guardada como "009"
  assert.deepEqual(ids("009"), ["sv01-009", "x-9"]);  // número solto: todas as 9/009
  assert.deepEqual(ids("9/198"), ["sv01-009"]);
  assert.deepEqual(ids("94"), ["x-9"]);               // "94" não vira prefixo de "940"…
  assert.deepEqual(ids("10/94"), []);
  // global também
  assert.deepEqual(roda(db, buildSearch("all", "009/094", 10)).map((h) => [h.game, h.id]), [["pokemon", "x-9"]]);
});

test("termo numérico usa o índice (igualdade, sem varredura) e o teto por operando", () => {
  const db = comNumeros(banco());
  for (const q of [buildSearch("pokemon", "009/094", 10), buildSearch("all", "nymble 9", 10)]) {
    const plano = db.prepare("EXPLAIN QUERY PLAN " + q.sql).all(...q.params).map((r) => r.detail).join(" | ");
    assert.doesNotMatch(plano, /SCAN card_words/, `varredura completa: ${plano}`);
    assert.match(plano, /word=\?/, `sem igualdade no índice: ${plano}`);
  }
  const q = buildSearch("pokemon", "nymble 9", 10);
  assert.match(q.sql, new RegExp(`word IN \\(\\?4,\\?5\\) LIMIT ${TETO_OPERANDO}`));
  assert.match(q.sql, new RegExp(`word LIKE \\?3 LIMIT ${TETO_OPERANDO}`));
  // ?1 = jogo, ?2 = a palavra EXATA (relevância), ?3 = o prefixo, ?4/?5 = as escritas do número
  assert.deepEqual(q.params, ["pokemon", "nymble", "nymble%", "9", "009"]);
  assert.deepEqual(buildSearch("pokemon", "0001", 10).params, ["pokemon", "0001", "1", "001"]);
});

// ── Busca COMPLETA e ORDENADA (27/09/2026) ──────────────────────────────────
// Até aqui cada operando lia no máximo 2.000 linhas e a interseção perdia o
// que ficava depois do corte — no catálogo real "blue eyes" voltava VAZIO e
// "charizard ex" achava metade. E não havia ORDER BY: o limite devolvia as
// primeiras cartas na ordem do banco.

// Banco com MUITAS palavras comuns na frente da carta procurada: 3.000 cartas
// de outros jogos com "blue…" (o Yu-Gi-Oh! vem por último na ordem do índice),
// mais as "Blue-Eyes" de verdade.
function comMuitasPalavras() {
  const db = banco();
  const carta = db.prepare(`INSERT INTO cards
    (game,id,name,set_name,number,card_type,cost,rarity,color,set_id,artist,language,image,variants,released)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const w = db.prepare("INSERT INTO card_words (game,word,id) VALUES (?,?,?)");
  const poe = (game, c) => {
    carta.run(game, c.id, c.name, c.set || "S", c.number || "1", "", "", "", "", "s", "", "en", "", "[]", c.released || "2020-01-01");
    for (const p of cardRows(game, c).words) w.run(p.game, p.word, p.id);
  };
  for (let i = 0; i < 3000; i++) poe("magic", { id: `m-${i}`, name: `Blue Thing ${i}`, number: String(i) });
  poe("ygo", { id: "y-1", name: "Blue-Eyes White Dragon", number: "LOB-001", released: "2002-03-08" });
  poe("ygo", { id: "y-2", name: "Blue-Eyes Alternative White Dragon", number: "MVP1-001", released: "2016-01-01" });
  poe("ygo", { id: "y-3", name: "Blue-Eyed Wolf", number: "X-001", released: "2020-01-01" });
  poe("pokemon", { id: "p-1", name: "Mew", number: "151", released: "2023-09-22" });
  poe("pokemon", { id: "p-2", name: "Mewtwo", number: "150", released: "2024-01-01" });
  poe("pokemon", { id: "p-3", name: "ミュウ", nameEn: "Mew", number: "151", released: "2023-06-16" });
  return db;
}

test("interseção não perde carta atrás de palavra comum (\"blue eyes\" achava 0)", () => {
  const db = comMuitasPalavras();
  const hits = roda(db, buildSearch("all", "blue eyes", 100));
  assert.deepEqual(hits.map((h) => h.id).sort(), ["y-1", "y-2"]);
  // e o total vem na própria linha, antes do limite
  assert.equal(hits[0].t, 2);
});

test("t = total de cartas antes do LIMIT; modo completo passa de 100", () => {
  const db = comMuitasPalavras();
  const curta = roda(db, buildSearch("all", "blue", 50));
  assert.equal(curta.length, 50);
  assert.equal(curta[0].t, 3003);
  // sem o modo completo o teto é 100, com ele vai até LIMITE_COMPLETO
  assert.equal(roda(db, buildSearch("all", "blue", 5000)).length, 100);
  assert.equal(roda(db, buildSearch("all", "blue", 5000, { completo: true })).length, 3003);
  assert.match(buildSearch("all", "blue", 999999, { completo: true }).sql, new RegExp(`LIMIT ${LIMITE_COMPLETO}$`));
});

test("relevância: palavra INTEIRA antes de prefixo (Mew antes de Mewtwo), inclusive pelo nameEn", () => {
  const db = comMuitasPalavras();
  const hits = roda(db, buildSearch("all", "mew", 10));
  assert.deepEqual(hits.map((h) => [h.id, h.x]), [["p-1", 1], ["p-3", 1], ["p-2", 0]]);
  // empate de relevância: o lançamento mais novo primeiro
  const eyes = roda(db, buildSearch("ygo", "blue eyes", 10));
  assert.deepEqual(eyes.map((h) => h.id), ["y-2", "y-1"]);
});

test("termo de UMA letra casa como palavra inteira (\"charizard x\" quer a X)", () => {
  const db = banco();
  const carta = db.prepare(`INSERT INTO cards (game,id,name,set_name,number,released) VALUES (?,?,?,?,?,?)`);
  const w = db.prepare("INSERT INTO card_words (game,word,id) VALUES (?,?,?)");
  for (const c of [{ id: "a", name: "Mega Charizard X ex" }, { id: "b", name: "Charizard Xtreme" }]) {
    carta.run("pokemon", c.id, c.name, "S", "1", "2024-01-01");
    for (const p of cardRows("pokemon", c).words) w.run(p.game, p.word, p.id);
  }
  assert.deepEqual(roda(db, buildSearch("pokemon", "charizard x", 10)).map((h) => h.id), ["a"]);
  assert.match(buildSearch("pokemon", "charizard x", 10).sql, /word IN \(\?4\)/);
});

test("fração confere o NÚMERO da carta: 009/094 não traz a EB03-009 de um set de 94", () => {
  const db = comNumeros(banco());
  const carta = db.prepare(`INSERT INTO cards (game,id,name,set_name,number,released) VALUES (?,?,?,?,?,?)`);
  const w = db.prepare("INSERT INTO card_words (game,word,id) VALUES (?,?,?)");
  const makino = { id: "eb03-009", name: "Makino", set: "EB03", number: "EB03-009", setTotal: 94 };
  carta.run("onepiece", makino.id, makino.name, makino.set, makino.number, "2025-01-01");
  for (const p of cardRows("onepiece", makino).words) w.run(p.game, p.word, p.id);
  // Pela palavra ela casa (tem "009" e "94"); pelo número, não.
  assert.deepEqual(roda(db, buildSearch("all", "009/094", 10)).map((h) => h.id), ["x-9"]);
  // número guardado com a barra ("4/102") também confere
  const base = banco();
  const wb = base.prepare("INSERT INTO card_words (game,word,id) VALUES (?,?,?)");
  for (const p of cardRows("pokemon", { id: "base1-4", name: "Charizard", set: "Base Set", number: "4/102" }).words) wb.run(p.game, p.word, p.id);
  base.prepare("UPDATE cards SET number = '4/102' WHERE id = 'base1-4'").run();
  assert.deepEqual(roda(base, buildSearch("pokemon", "charizard 4/102", 10)).map((h) => h.id), ["base1-4"]);
  // duas frações no máximo: o D1 recusa statement com mais de 100 parâmetros
  assert.ok(buildSearch("all", "1/2 3/4 5/6 7/8 9/10", 10).params.length <= 100);
});

test("prefixo de LIKE cabe nos 50 bytes do D1 (nome japonês longo derrubava a consulta)", () => {
  const longo = "リザードン".repeat(4); // 20 caracteres = 60 bytes
  const pat = prefixoLike(longo);
  assert.ok(new TextEncoder().encode(pat).length <= 50, pat);
  assert.ok(longo.startsWith(pat.slice(0, -1)));
  const q = buildSearch("pokemon", longo, 10);
  for (const v of q.params) if (String(v).endsWith("%")) assert.ok(new TextEncoder().encode(v).length <= 50);
  // a palavra EXATA (relevância) segue inteira: igualdade não tem esse teto
  // (na forma NFD, como a borda normaliza tudo)
  assert.ok(q.params.includes(palavras(longo)[0]));
});

// O laço do prefixoLike era quadrático no tamanho do termo e o `q` da busca
// não tinha teto: 15 mil letras custavam 700 ms de CPU na borda, antes do
// cache (2026-11-10). O corte nos 49 primeiros caracteres dá o mesmo padrão.
test("prefixo de LIKE não depende do tamanho do termo (q gigante custava 700 ms de CPU)", () => {
  assert.equal(prefixoLike("a".repeat(15000)), "a".repeat(49) + "%");
  assert.equal(prefixoLike("charizard"), "charizard%");
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) buildSearch("all", "a".repeat(15000), 40, { completo: true });
  assert.ok(performance.now() - t0 < 500, "montar a consulta de um termo longo voltou a custar caro");
});

test("preços em lote por json_each usam a PK (sem varredura)", () => {
  const db = banco();
  const q = buildPricesJson("pokemon", idsComBase(["base1-4-pt", "tfc-1"]));
  const plano = db.prepare("EXPLAIN QUERY PLAN " + q.sql).all(...q.params).map((r) => r.detail).join(" | ");
  assert.doesNotMatch(plano, /SCAN prices/, plano);
  const linhas = roda(db, q);
  assert.deepEqual(linhas.map((l) => l.id), ["base1-4"]);
  assert.equal(q.params.length, 2);
});

test("busca completa usa os índices (sem varredura de card_words nem de cards)", () => {
  const db = comMuitasPalavras();
  for (const q of [buildSearch("all", "blue eyes", 10, { completo: true }), buildSearch("ygo", "blue eyes 001", 10, { completo: true })]) {
    const plano = db.prepare("EXPLAIN QUERY PLAN " + q.sql).all(...q.params).map((r) => r.detail).join(" | ");
    assert.doesNotMatch(plano, /SCAN card_words/, plano);
    assert.doesNotMatch(plano, /SCAN c\b/, plano);
  }
});

test("busca de um jogo parte das cartas que casaram, não do jogo inteiro", () => {
  // Banco SEM estatística (nenhum ANALYZE), como o D1: com JOIN comum o SQLite
  // abria `cards` só pelo jogo (`game=?`) e lia todas as cartas dele.
  const db = comMuitasPalavras();
  for (const [jogo, q] of [["ygo", "blue eyes"], ["pokemon", "charizard"], ["pokemon", "4/102"], ["pokemon", "nadaaqui"], ["all", "blue eyes"]]) {
    for (const completo of [true, false]) {
      const { sql, params } = buildSearch(jogo, q, 40, { completo });
      const plano = db.prepare("EXPLAIN QUERY PLAN " + sql).all(...params).map((r) => r.detail);
      const naCarta = plano.filter((d) => /\b(SEARCH|SCAN) c\b/.test(d));
      assert.equal(naCarta.length, 1, plano.join(" | "));
      assert.match(naCarta[0], /game=\? AND id=\?/, `${jogo} "${q}": ${plano.join(" | ")}`);
    }
  }
});

test("termosDaBusca: palavra-função cai, repetição cai, máx. 5", () => {
  assert.deepEqual(termosDaBusca("The One Ring"), ["one", "ring"]);
  assert.deepEqual(termosDaBusca("the"), ["the"]);
  assert.deepEqual(termosDaBusca("mega mega charizard"), ["mega", "charizard"]);
  assert.equal(termosDaBusca("a b c d e f g h").length, 5);
});

test("formasNumericas da borda = numberSearchForms do cliente (mesma régua dos dois lados)", () => {
  const sb = loadShared("window.__test = { numberSearchForms };");
  const doCliente = sb.window.__test.numberSearchForms;
  for (const n of ["9", "009", "94", "094", "0001", "123", "1000"]) {
    assert.deepEqual(new Set(formasNumericas(n)), new Set(doCliente(n)), `divergiu em ${n}`);
  }
});

test("termo repetido não vira operando duplicado (linha lida é linha cobrada)", () => {
  const db = comPalavras(banco());
  // "chari chari" descreve a MESMA restrição de "chari": mesmo resultado, mas
  // sem o dedupe eram dois operandos idênticos (hoje unidos por UNION ALL) —
  // o dobro de linhas lidas no D1 por uma repetição que o usuário nem percebe
  // que digitou.
  const uma = buildSearch("pokemon", "chari", 10);
  const duas = buildSearch("pokemon", "chari chari", 10);
  assert.equal(duas.params.length, uma.params.length);
  assert.equal((duas.sql.match(/UNION ALL/g) || []).length, 0);
  assert.deepEqual(roda(db, duas).map((h) => h.id).sort(), roda(db, uma).map((h) => h.id).sort());
});

// ── A borda: uma viagem ao banco pra todos os jogos (2026-11-22) ────────────
// D1 de mentira em cima do banco de verdade: conta quantas VIAGENS a função
// faz (cada .all() solto é uma; o batch() é uma só, com tudo dentro).
function d1Falso(db, { falha } = {}) {
  const viagens = { all: 0, batch: 0, porBatch: [] };
  const stmt = (sql, params) => ({
    sql, params,
    bind: (...p) => stmt(sql, p),
    all: async () => { viagens.all++; return { results: db.prepare(sql).all(...params) }; }
  });
  return {
    viagens,
    prepare: (sql) => stmt(sql, []),
    batch: async (lista) => {
      viagens.batch++;
      viagens.porBatch.push(lista.length);
      if (falha) throw new Error("D1 fora");
      return lista.map((s) => ({ results: db.prepare(s.sql).all(...s.params) }));
    }
  };
}
const pede = async (DB, corpo) => {
  const { onRequestPost } = await import("../functions/api/collection.js");
  const texto = JSON.stringify(corpo);
  return onRequestPost({
    env: { DB },
    request: new Request("https://sleevu.app/api/collection", {
      method: "POST", body: texto,
      headers: { "Content-Type": "application/json", "content-length": String(texto.length) }
    })
  });
};

test("a borda vai ao banco UMA vez, seja qual for o número de jogos", async () => {
  // Em fila (um `await` por jogo) o tempo crescia ~147 ms por JOGO em produção:
  // 162 ms com 1 jogo, 2.050 ms com 14. Uma viagem só não cresce com eles.
  const DB = d1Falso(banco());
  const r = await pede(DB, { pokemon: ["base1-4", "base1-4-pt"], lorcana: ["tfc-1"] });
  assert.equal(r.status, 200);
  assert.equal(DB.viagens.batch, 1, "um batch pra tudo");
  assert.equal(DB.viagens.all, 0, "nenhuma consulta solta fora do batch");
  // cartas + preços de cada jogo: 2 jogos × 2 consultas
  assert.deepEqual(DB.viagens.porBatch, [4]);
  const j = await r.json();
  assert.deepEqual(j.c.pokemon.map((c) => c.id), ["base1-4", "base1-4-pt"]);
  assert.deepEqual(j.c.lorcana.map((c) => c.id), ["tfc-1"]);
  // contrato do chunk preservado, e cada jogo com o SEU preço
  assert.equal(j.c.pokemon[0].set, "Base Set");
  assert.equal(j.c.pokemon[0].setId, "base1");
  assert.deepEqual(j.c.pokemon[0].variants, ["1st Edition", "Holo"]);
  assert.equal(j.p.pokemon["base1-4"].u, 320.5);
  assert.equal(j.p.lorcana["tfc-1"].u, 1.5);
  assert.equal(j.p.lorcana["base1-4"], undefined, "preço não vaza entre jogos");
});

test("a borda: jogo sem linha fica FORA da resposta e lote grande segue fatiado", async () => {
  const DB = d1Falso(banco());
  // 200 ids de um jogo = 3 lotes de cartas (LOTE_IDS) e os de preço, ainda numa viagem.
  const muitos = Array.from({ length: 200 }, (_, i) => `nao-existe-${i}`).concat("base1-4");
  const r = await pede(DB, { pokemon: muitos, onepiece: ["OP01-001"] });
  const j = await r.json();
  assert.equal(DB.viagens.batch, 1);
  assert.ok(DB.viagens.porBatch[0] >= Math.ceil(201 / LOTE_IDS) * 2, "os lotes continuam no teto de parâmetros");
  assert.deepEqual(j.c.pokemon.map((c) => c.id), ["base1-4"]);
  assert.equal(j.c.onepiece, undefined, "jogo sem carta achada não entra em c");
  assert.equal(j.p.onepiece, undefined, "nem em p");
});

test("a borda: banco fora devolve 503 {off:1} (o cliente cai nos chunks)", async () => {
  const DB = d1Falso(banco(), { falha: true });
  const r = await pede(DB, { pokemon: ["base1-4"] });
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { off: 1 });
});

// Apelidos em romaji (2026-11-28): a tabela saiu do shared.js e o cliente só lê
// `card.apelidos`. O D1 tem `name` e não tem `nameJp` nem a coluna, então a
// borda calcula o campo do `name` — senão "sasuke" deixava de achar o
// うちはサスケ na Coleção, no Portfólio, no Painel, nos Fichários e no Explorar
// de produção (que recebem as cartas daqui, não dos chunks).
test("a borda: carta de nome japonês volta com apelidos; a de nome latino, sem o campo", async () => {
  const db = banco();
  db.prepare(`INSERT INTO cards
    (game,id,name,set_name,number,card_type,cost,rarity,color,set_id,artist,language,image,variants,released)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run("naruto", "nrt-1", "うちはサスケ", "Vol. 1", "1", "", "", "Rare", "", "nrt-v1", "", "ja", "", "[]", "2002-01-01");
  const DB = d1Falso(db);
  const r = await pede(DB, { naruto: ["nrt-1"], pokemon: ["base1-4"] });
  const j = await r.json();
  assert.equal(j.c.naruto[0].apelidos, "sasuke");
  assert.equal("apelidos" in j.c.pokemon[0], false, "nome latino: o formato do chunk, sem campo novo");
  // De ponta a ponta no cliente: a carta como a borda a devolve é achada pelo
  // romaji, que é o que o cardSearchHaystack lê.
  const { matchesCardQuery } = loadShared().window.TCGShared;
  assert.equal(matchesCardQuery(j.c.naruto[0], "sasuke"), true);
  assert.equal(matchesCardQuery(j.c.pokemon[0], "sasuke"), false);
});

// 2026-11-29: cada bloco da tabela só vale nos jogos da franquia dele. A borda
// calcula com o jogo do pedido, igual ao build: ゾロア (Zorua) não vira "zoro".
test("a borda: o apelido é da franquia do jogo — nome japonês do Pokémon volta sem o campo", async () => {
  const db = banco();
  const ins = db.prepare(`INSERT INTO cards
    (game,id,name,set_name,number,card_type,cost,rarity,color,set_id,artist,language,image,variants,released)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  ins.run("pokemon", "BW1-1-ja", "ゾロア", "ブラックコレクション", "1", "", "", "C", "", "BW1", "", "ja", "", "[]", "2010-09-18");
  ins.run("mbc", "op-mb-op01-1", "モンキー・D・ルフィ", "OP01", "1", "", "", "R", "", "op-mb-op01", "", "ja", "", "[]", "2012-01-01");
  ins.run("mbc", "mb-db01-49", "フリーザ", "DB01", "49", "", "", "R", "", "mb-db01", "", "ja", "", "[]", "2012-01-01");
  const r = await pede(d1Falso(db), { pokemon: ["BW1-1-ja"], mbc: ["op-mb-op01-1", "mb-db01-49"] });
  const j = await r.json();
  assert.equal("apelidos" in j.c.pokemon[0], false, "Pokémon não é de nenhuma franquia da tabela");
  const porId = Object.fromEntries(j.c.mbc.map((c) => [c.id, c]));
  assert.equal(porId["op-mb-op01-1"].apelidos, "luffy monkey", "Miracle Battle: a série One Piece vem do id");
  assert.equal("apelidos" in porId["mb-db01-49"], false, 'Miracle Battle: o Frieza (Dragon Ball) não ganha o "lee" do Naruto');
});

test("o cliente manda os lotes JUNTOS e junta as cartas na ordem dos lotes", async () => {
  // 2.300 ids = 3 lotes de 1.000. Em fila eram três idas à borda, uma atrás da
  // outra, antes de a Coleção desenhar.
  let emVoo = 0, pico = 0;
  const corpos = [];
  const sb = loadShared("window.__test = { fetchCollectionApi };", {
    antes: (s) => {
      s.fetch = (url, opts) => {
        if (url !== "/api/collection") return Promise.resolve({ ok: false, status: 599, json: async () => null, text: async () => "" });
        const pedido = JSON.parse(opts.body);
        corpos.push(pedido);
        emVoo++; pico = Math.max(pico, emVoo);
        return new Promise((ok) => setImmediate(() => {
          emVoo--;
          ok({ ok: true, json: async () => ({ c: { pokemon: pedido.pokemon.map((id) => ({ id })) }, p: {} }) });
        }));
      };
    }
  });
  const ids = Array.from({ length: 2300 }, (_, i) => `c-${i}`);
  const r = await sb.__test.fetchCollectionApi({ pokemon: ids });
  assert.equal(corpos.length, 3, "três lotes");
  assert.equal(pico, 3, "os três em voo ao mesmo tempo");
  assert.deepEqual(Array.from(r.cards, (c) => c.id), ids, "ordem das cartas = ordem dos lotes");
  assert.equal(r.cards[0].game, "pokemon");
});

test("o cliente: um lote recusado desliga a borda pra sessão (chunks assumem)", async () => {
  let n = 0;
  const sb = loadShared("window.__test = { fetchCollectionApi };", {
    antes: (s) => {
      s.fetch = (url) => {
        if (url !== "/api/collection") return Promise.resolve({ ok: false, status: 599, json: async () => null, text: async () => "" });
        n++;
        return Promise.resolve(n === 2 ? { ok: false, status: 503, json: async () => ({ off: 1 }) }
          : { ok: true, json: async () => ({ c: { pokemon: [{ id: "x" }] }, p: {} }) });
      };
    }
  });
  const ids = Array.from({ length: 2300 }, (_, i) => `c-${i}`);
  assert.equal(await sb.__test.fetchCollectionApi({ pokemon: ids }), null);
  // desligada: a chamada seguinte nem vai à rede
  const antes = n;
  assert.equal(await sb.__test.fetchCollectionApi({ pokemon: ["c-1"] }), null);
  assert.equal(n, antes);
});
