// A busca que perdoa (functions/api/_search-perdoa.js, 2B do
// docs/PLANO-ROBUSTEZ-2026-12.md, 2026-12-21).
//
// As oito buscas do plano voltavam vazias: a borda casa por começo de palavra,
// e "farfetchd" não começa palavra nenhuma (Farfetch'd são duas). Banco real
// (node:sqlite) com o esquema do D1 e a Function inteira por cima.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { SCHEMA, SCHEMA_PRICES, cardRows } from "../functions/api/_search-sql.js";
import { aUmaLetra } from "../functions/api/_search-perdoa.js";
import { onRequestGet } from "../functions/api/search.js";

const CARTAS = [
  ["pokemon", { id: "far", name: "Farfetch'd", set: "151", number: "083", rarity: "Common", language: "en" }],
  ["pokemon", { id: "hooh", name: "Ho-Oh", set: "Neo Revelation", number: "7", rarity: "Rare", language: "en" }],
  ["pokemon", { id: "boss", name: "Boss's Orders", set: "Rebel Clash", number: "154", rarity: "Uncommon", language: "en" }],
  ["pokemon", { id: "zard", name: "Charizard ex", set: "151", number: "006", rarity: "Double Rare", language: "en" }],
  ["pokemon", { id: "zard-sr", name: "Charizard VSTAR", set: "Brilliant Stars", number: "174", rarity: "Secret Rare", language: "en" }],
  ["pokemon", { id: "zard-ja", name: "リザードン", pokemonName: "Charizard", set: "VMAXクライマックス", number: "017", language: "ja" }],
  ["pokemon", { id: "zard-go", name: "Charizard", set: "Pokémon GO", number: "010", rarity: "Rare", language: "en" }],
  ["pokemon", { id: "mewtwo", name: "Mewtwo", set: "Base Set", number: "10", language: "en" }],
  ["onepiece", { id: "op120", name: "Shanks", set: "Romance Dawn", number: "OP01-120", rarity: "SEC", language: "en" }],
  ["ygo", { id: "dm", name: "Dark Magician", set: "Starter Deck", number: "SDY-006", language: "en" }],
  ["ygo", { id: "curtain", name: "Dark Magic Curtain", set: "Legendary Duels", number: "LD-1", language: "en" }],
  ["ygo", { id: "bewd", name: "Blue-Eyes White Dragon", set: "LOB", number: "LOB-001", language: "en" }],
  ["ygo", { id: "dragna", name: "Fata Dragna", set: "Blazing Dominion", number: "BLZD-082", language: "en" }],
  ["magic", { id: "dark", name: "Dark Ritual", set: "Alpha", number: "98", language: "en" }],
  ["magic", { id: "oh", name: "Ho, ho, oh", set: "Unhinged", number: "1", language: "en" }]
];

const db = new DatabaseSync(":memory:");
db.exec(SCHEMA + SCHEMA_PRICES);
for (const [game, c] of CARTAS) {
  const { linha, words } = cardRows(game, c);
  const cols = Object.keys(linha);
  db.prepare(`INSERT INTO cards (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`).run(...cols.map((k) => linha[k]));
  for (const w of words) db.prepare("INSERT INTO card_words (game,word,id) VALUES (?,?,?)").run(w.game, w.word, w.id);
}
let sqls = [];
const d1 = {
  prepare: (sql) => ({
    params: [],
    bind(...p) { this.params = p; return this; },
    async all() { sqls.push([sql, this.params]); return { results: db.prepare(sql).all(...this.params) }; }
  }),
  batch: (sts) => Promise.all(sts.map((s) => s.all()))
};
globalThis.caches = { default: { async match() { return null; }, async put() {} } };

async function busca(q, { game = "all", extra = "&full=1" } = {}) {
  sqls = [];
  const res = await onRequestGet({ env: { DB: d1 }, request: new Request(`https://x/api/search?game=${game}&q=${encodeURIComponent(q)}${extra}`), waitUntil() {} });
  const corpo = await res.json();
  return { ids: corpo.c.map((c) => c.id || c.i).sort(), ajuste: corpo.a, cache: res.headers.get("Cache-Control"), consultas: sqls.length };
}

test("as oito buscas do plano acham a carta", async () => {
  const casos = {
    "farfetchd": ["far"], "hooh": ["hooh"], "op01120": ["op120"], "bosss orders": ["boss"],
    "pokemon 151 charizard": ["zard"], "charizard secret rare": ["zard-sr"], "charizard japanese": ["zard-ja"]
  };
  for (const [q, ids] of Object.entries(casos)) {
    const r = await busca(q);
    for (const id of ids) assert.ok(r.ids.includes(id), `${q}: ${r.ids}`);
    assert.equal(r.ajuste, undefined, `${q} é a mesma pergunta, não pede aviso`);
  }
  const r = await busca("charzard");
  assert.deepEqual(r.ids, ["zard", "zard-go", "zard-ja", "zard-sr"]);
  assert.equal(r.ajuste, "charizard");
});

test("o nome do jogo é filtro, e não palavra da carta, quando só pode ser o jogo", async () => {
  // Ao pé da letra só a do set "Pokémon GO" tem as duas palavras.
  assert.deepEqual((await busca("pokemon charizard")).ids, ["zard", "zard-go", "zard-ja", "zard-sr"]);
  assert.deepEqual((await busca("charizard pokemon", { game: "pokemon" })).ids, ["zard", "zard-go", "zard-ja", "zard-sr"]);
  // Sozinho, segue achando a palavra.
  assert.deepEqual((await busca("pokemon")).ids, ["zard-go"]);
  // Com a fração, a peneira do número continua valendo.
  assert.deepEqual((await busca("pokemon charizard 6/165")).ids, []);
});

test("nome de jogo que também é palavra não toma o lugar do que já acha carta", async () => {
  assert.deepEqual((await busca("dark magic")).ids, ["curtain", "dm"]);
  // Só quando o literal não acha nada.
  assert.deepEqual((await busca("magic ritual")).ids, ["dark"]);
});

test("palavra partida só vale se alguma carta tem a forma colada", async () => {
  // "dark"+"ritual" existem, mas "darkcurtain" não está em carta nenhuma.
  assert.deepEqual((await busca("darkcurtain")).ids, []);
  assert.deepEqual((await busca("darkmagician")).ids, ["dm"]);
  assert.deepEqual((await busca("mew two")).ids, ["mewtwo"]);
});

test("erro numa palavra que é começo de outra também é corrigido", async () => {
  const r = await busca("blue eyes white dragn");
  assert.deepEqual(r.ids, ["bewd"]);
  assert.equal(r.ajuste, "blue eyes white dragon");
});

test("raridade que não existe sai da busca, e a tela fica sabendo", async () => {
  const r = await busca("farfetch'd full art");
  assert.deepEqual(r.ids, ["far"]);
  assert.equal(r.ajuste, "farfetch d");
});

test("quem acha ao pé da letra não paga nada a mais, e o vazio tem teto de consultas", async () => {
  assert.equal((await busca("charizard")).consultas, 2); // cartas + preços
  for (const q of ["asdfgh", "qwertyu zxcvbn", "aaaa bbbb cccc dddd", "darkcurtain rare", "blue whitte dragna curtan"]) {
    const r = await busca(q);
    assert.deepEqual(r.ids, [], q);
    assert.equal(r.cache, "no-store");
    assert.ok(r.consultas <= 25, `${q}: ${r.consultas} consultas`);
  }
});

test("nenhuma tentativa varre a tabela de palavras", async () => {
  for (const game of ["all", "pokemon"]) {
    for (const q of ["charzard", "hooh", "mew two", "charizard japanese"]) {
      await busca(q, { game });
      for (const [sql, params] of sqls) {
        const plano = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params).map((l) => l.detail);
        assert.ok(!plano.some((d) => /SCAN (card_words|cards|c)\b/.test(d)), `${game} ${q}\n${sql}\n${plano.join("\n")}`);
      }
    }
  }
});

test("só o modo completo perdoa: decks e scanner esperam o que pediram; &ex=1 desliga", async () => {
  assert.deepEqual((await busca("charzard", { extra: "" })).ids, []);
  assert.deepEqual((await busca("charzard", { extra: "&full=1&ex=1" })).ids, []);
});

// O controle dos pais (src/escondidos.js) manda os jogos liberados no lugar do
// "all". Nada de fora da lista pode voltar, nem pelo nome do jogo digitado, nem
// pela correção de digitação.
test("lista de jogos: a busca global só neles, em todos os caminhos", async () => {
  const so = { game: "pokemon,magic" };
  assert.deepEqual((await busca("dark", so)).ids, ["dark"], "o Dark Magician é do Yu-Gi-Oh!");
  assert.deepEqual((await busca("dark", { ...so, extra: "" })).ids, ["dark"], "a busca curta também");
  assert.deepEqual((await busca("pokemon charizard", so)).ids, ["zard", "zard-go", "zard-ja", "zard-sr"]);
  assert.deepEqual((await busca("charzard", so)).ids, ["zard", "zard-go", "zard-ja", "zard-sr"], "corrige dentro da lista");
  // O jogo escondido não entra pelo nome dele, certo ou talvez.
  assert.deepEqual((await busca("yugioh dark magician", so)).ids, []);
  assert.deepEqual((await busca("ygo dark magician", so)).ids, []);
  assert.deepEqual((await busca("one piece shanks", so)).ids, []);
  // Erro de digitação que só tem conserto num jogo escondido.
  assert.deepEqual((await busca("blue eyes white dragn", so)).ids, []);
});

test("lista de jogos: total certo, e jogo que não existe não vira busca em todos", async () => {
  const pede = async (game) => {
    const r = await onRequestGet({ env: { DB: d1 }, request: new Request(`https://x/api/search?game=${game}&q=dark&full=1&limit=1`), waitUntil() {} });
    return { status: r.status, corpo: await r.json() };
  };
  assert.equal((await pede("all")).corpo.t, 3);
  assert.equal((await pede("magic,ygo")).corpo.t, 3);
  assert.equal((await pede("magic,pokemon")).corpo.t, 1, "a conta não inclui os escondidos");
  assert.equal((await pede("magic,")).corpo.t, 1);
  assert.equal((await pede("magic,naoexiste'")).corpo.t, 1);
  for (const lixo of [",", "naoexiste,outro", "all,"]) assert.equal((await pede(lixo)).status, 400, lixo);
});

test("lista com todos os jogos cabe no teto de parâmetros do D1", async () => {
  const fonte = readFileSync(new URL("../functions/api/search.js", import.meta.url), "utf8");
  const todos = [...fonte.match(/const GAMES = new Set\(\[([\s\S]*?)\]\)/)[1].matchAll(/"([a-z0-9]+)"/g)].map((m) => m[1]).filter((g) => g !== "all");
  assert.ok(todos.length > 50);
  const r = await busca("dark magician ritual curtain dragon 1/2 3/4", { game: todos.join(",") });
  assert.deepEqual(r.ids, []);
  for (const [, params] of sqls) assert.ok(params.length <= 100, `${params.length} parâmetros`);
});

test("a resposta corrigida fica menos tempo no cache", async () => {
  assert.match((await busca("charizard")).cache, /max-age=300/);
  assert.match((await busca("charzard")).cache, /max-age=60/);
});

test("aUmaLetra cobre troca, falta, sobra e letra errada", () => {
  for (const errado of ["charzard", "chraizard", "charizzard", "charizerd"]) assert.ok(aUmaLetra(errado).includes("charizard"), errado);
  assert.ok(aUmaLetra("charizard").length < 600);
});
