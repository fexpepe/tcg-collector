// A etiqueta Tournament igual em toda tela (2026-12-04). O Fernando viu a
// PR忍-1-R com "Promo · Tournament · Foil" na grade do set, "Promo · Foil" na
// Coleção e só "Promo" na página da carta, e pediu: "elas precisam ser
// consistentes onde aparece". Três causas, uma trava pra cada:
//   1. o set "Tournament & Trophy Cards" não casava com a regra de set do
//      capsula.js — a etiqueta vinha só do campo `tournament` do catálogo;
//   2. a borda (/api/collection, /api/search) monta a carta do D1, que não
//      tem o campo: agora ela o devolve pela lista do functions/_lib/torneio.js,
//      e a lista tem de bater com o catálogo;
//   3. a página da carta desenhava só a raridade: agora desenha as etiquetas
//      da ficha (capsula.etiquetasDaPagina).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { DatabaseSync } from "node:sqlite";
import { SCHEMA, SCHEMA_PRICES, cardRows } from "../functions/api/_search-sql.js";
import { CARTAS_DE_TORNEIO, eDeTorneio } from "../functions/_lib/torneio.js";
import { loadShared } from "./lib/shared-sandbox.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (rel) => readFileSync(join(raiz, rel), "utf8").split("\r\n").join("\n");
const sb = loadShared("");
vm.runInContext(ler("src/capsula.js"), sb);
const C = sb.window.TCGCapsula;

// As três cartas do caso, como o catálogo as grava (sem os campos que não
// importam aqui). A PR忍-2 é o contraexemplo: mesma linha, set de promos, sem
// prêmio (decisão do Fernando em 03/12: fica em Promotion Cards, sem etiqueta).
const PR1R = { id: "nrt-PRN-001R", name: "Naruto Uzumaki (Foil)", set: "Tournament & Trophy Cards", setId: "nrt-tournament", number: "PR忍-1-R", rarity: "Promo", language: "ja", variants: ["Foil"], tournament: true };
const PR19 = { id: "nrt-PRS-019", name: "Legend of the Stone of Gelel", set: "Promotion Cards", setId: "nrt-promo", number: "PR作-19", rarity: "", language: "ja", variants: ["Normal"], tournament: true };
const PR2 = { id: "nrt-PRN-002", name: "Sasuke Uchiha", set: "Promotion Cards", setId: "nrt-promo", number: "PR忍-2", rarity: "", language: "ja", variants: ["Normal"] };
const semCampo = ({ tournament, ...resto }) => resto;

// ── 1. A regra do set ───────────────────────────────────────────────────────

test("o set 'Tournament & Trophy Cards' já diz que é prêmio, sem o campo da curadoria", () => {
  assert.equal(C.torneio(semCampo(PR1R)), true);
  assert.equal(C.torneio({ name: "Carta", set: "Trophy Cards" }), true);
  assert.equal(C.torneio({ name: "Carta", set: "Pokémon Trophies" }), true);
  // "troph" dentro de outra palavra não conta (o booster do Vanguard).
  assert.equal(C.torneio({ name: "Carta", set: "Catastrophic Outbreak" }), false);
  // A PR作-19 fica no set de promos: só o campo diz.
  assert.equal(C.torneio(semCampo(PR19)), false);
  assert.equal(C.torneio(PR19), true);
  assert.equal(C.torneio(PR2), false);
});

// ── 2. A borda devolve o campo que o D1 não guarda ──────────────────────────

// Cartas com o campo nos catálogos de cards.js, que é onde a curadoria grava
// (os jogos em chunks vêm de sync automático). Lê só o objeto em volta de cada
// ocorrência: o catálogo grava as cartas como objetos planos, em JSON compacto.
function marcadasNoCatalogo() {
  const achou = {};
  const marca = '"tournament":true';
  for (const d of readdirSync(join(raiz, "data"))) {
    const f = join(raiz, "data", d, "cards.js");
    if (!existsSync(f)) continue;
    const texto = readFileSync(f, "utf8");
    for (let i = texto.indexOf(marca); i >= 0; i = texto.indexOf(marca, i + 1)) {
      const carta = JSON.parse(texto.slice(texto.lastIndexOf("{", i), texto.indexOf("}", i) + 1));
      (achou[d] = achou[d] || []).push(carta.id);
    }
  }
  return achou;
}

test("a lista da borda é EXATAMENTE o conjunto de cartas com `tournament: true` no catálogo", () => {
  const catalogo = marcadasNoCatalogo();
  assert.ok((catalogo.naruto || []).length >= 35, "achou poucas cartas marcadas: " + JSON.stringify(catalogo));
  const ordena = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, [...o[k]].sort()]));
  assert.deepEqual(ordena(CARTAS_DE_TORNEIO), ordena(catalogo),
    "carta marcada no catálogo e fora da lista (ou o contrário): atualize functions/_lib/torneio.js");
  assert.equal(eDeTorneio("naruto", "nrt-PRS-019"), true);
  assert.equal(eDeTorneio("naruto", "nrt-PRN-002"), false);
  // Id de um jogo não vale em outro.
  assert.equal(eDeTorneio("narutocg", "nrt-PRS-019"), false);
  // O módulo roda na borda: nada de Node.
  assert.ok(!ler("functions/_lib/torneio.js").split("\n").some((l) => l.startsWith("import ")));
});

function banco() {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  db.exec(SCHEMA_PRICES);
  const carta = db.prepare(`INSERT INTO cards
    (game,id,name,set_name,number,card_type,cost,rarity,color,set_id,artist,language,image,variants,released)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const w = db.prepare("INSERT INTO card_words (game,word,id) VALUES (?,?,?)");
  for (const c of [PR1R, PR19, PR2]) {
    const { linha: r, words } = cardRows("naruto", c);
    carta.run("naruto", r.id, r.name, r.set_name, r.number, r.card_type, r.cost, r.rarity, r.color,
      r.set_id, r.artist, r.language, r.image, r.variants, r.released);
    for (const p of words) w.run(p.game, p.word, p.id);
  }
  return db;
}
// D1 falso por cima do banco de verdade: a API que as Functions usam.
function d1(db) {
  const stmt = (sql, params) => ({
    sql, params,
    bind: (...p) => stmt(sql, p),
    all: async () => ({ results: db.prepare(sql).all(...params) })
  });
  return {
    prepare: (sql) => stmt(sql, []),
    batch: async (lista) => lista.map((s) => ({ results: db.prepare(s.sql).all(...s.params) }))
  };
}
globalThis.caches = globalThis.caches || { default: { async match() { return null; }, async put() {} } };

test("/api/collection devolve `tournament: true` como o chunk, e a Coleção ganha a etiqueta", async () => {
  const { onRequestPost } = await import("../functions/api/collection.js");
  const corpo = JSON.stringify({ naruto: [PR1R.id, PR19.id, PR2.id] });
  const r = await onRequestPost({
    env: { DB: d1(banco()) },
    request: new Request("https://sleevu.app/api/collection", {
      method: "POST", body: corpo, headers: { "Content-Type": "application/json", "content-length": String(corpo.length) }
    })
  });
  assert.equal(r.status, 200);
  const porId = Object.fromEntries((await r.json()).c.naruto.map((c) => [c.id, c]));
  assert.equal(porId[PR1R.id].tournament, true);
  assert.equal(porId[PR19.id].tournament, true);
  assert.ok(!("tournament" in porId[PR2.id]), "carta sem prêmio ganhou o campo");
  // A ficha da Coleção é a mesma da grade: Promo, Tournament e Foil.
  const ficha = C.ficha(porId[PR1R.id], { variant: "Foil" });
  for (const cls of ["cap-rar", "cap-torneio", "cap-tipo variant-foil"]) assert.ok(ficha.includes(cls), cls + " em " + ficha);
  assert.ok(C.ficha(porId[PR19.id], { variant: "Normal" }).includes("cap-torneio"));
  assert.ok(!C.ficha(porId[PR2.id], { variant: "Normal" }).includes("cap-torneio"));
});

test("/api/search (completa) devolve o campo; a busca rápida hidrata do chunk e não precisa", async () => {
  const { onRequestGet } = await import("../functions/api/search.js");
  const res = await onRequestGet({ env: { DB: d1(banco()) }, request: new Request("https://x/api/search?game=naruto&full=1&q=uzumaki"), waitUntil() {} });
  assert.equal(res.status, 200);
  const cartas = (await res.json()).c;
  assert.deepEqual(cartas.map((c) => [c.id, c.tournament]), [[PR1R.id, true]]);
  const res2 = await onRequestGet({ env: { DB: d1(banco()) }, request: new Request("https://x/api/search?game=naruto&full=1&q=sasuke"), waitUntil() {} });
  assert.ok(!("tournament" in (await res2.json()).c[0]), "o campo vazio não vai na resposta");
});

// ── 3. A página da carta ────────────────────────────────────────────────────

const ordem = (html, ...classes) => classes.map((c) => html.indexOf(c));
const crescente = (xs) => xs.every((x, i) => x >= 0 && (i === 0 || x > xs[i - 1]));

test("página da carta: raridade, torneio e tipo, na ordem e com as classes da ficha", () => {
  const html = C.etiquetasDaPagina(PR1R, { tipo: "Foil" });
  assert.ok(crescente(ordem(html, "cap-etq cap-rar", "cap-etq cap-torneio", "cap-etq cap-tipo variant-foil")), html);
  assert.ok(html.includes(">Promo<") && html.includes("cap.tournament") && html.includes(">Foil<"), html);
  // Com seletor de versões (o.tipo vazio), o tipo não se repete nos chips.
  assert.ok(!C.etiquetasDaPagina(PR1R, { tipo: "" }).includes("cap-tipo"));
  // Sem raridade e sem prêmio, só o tipo; nada de etiqueta vazia.
  assert.equal(C.etiquetasDaPagina(PR2, { tipo: "Normal" }), '<span class="cap-etq cap-tipo variant-normal">Normal</span>');
  assert.equal(C.etiquetasDaPagina(null), "");
});

test("página da carta: o shared.js desenha os chips pela cápsula, com o tipo só sem seletor", () => {
  const fonte = ler("src/shared.js");
  assert.ok(fonte.includes("cap.etiquetasDaPagina(activeCard, { tipo: (activeCard.variants || []).length < 2 ? defaultVariant(activeCard) : \"\" })"));
  // O seletor de versões aparece a partir de duas: a mesma conta dos dois lados.
  assert.ok(fonte.includes("if (vs.length < 2) return \"\";"));
  assert.ok(fonte.includes("<p class=\"cs-chips\">\n                ${etiquetas}"));
  // E o CSS da página tem as cores da ficha, no tamanho dos chips dela.
  const css = ler("styles.css");
  for (const sel of [".cs-chips > .cap-etq {", ".cs-chips > .cap-rar {", ".cs-chips > .cap-torneio {"]) assert.ok(css.includes(sel), sel);
});
