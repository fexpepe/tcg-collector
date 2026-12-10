// Preço de referência por vendas reais (vintage): a régua de
// scripts/lib/precos-vendas.mjs e o arquivo que o build aplica no catálogo.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { aplicaPrecosVendas, lePrecosVendas, lerExportacao, precoDaCarta, referenciaDoMercado } from "../scripts/lib/precos-vendas.mjs";

const vendas = (...pares) => pares.map(([d, u]) => [d, u]);

test("mercado: mediana dos 90 dias quando tem 3 vendas ou mais", () => {
  const r = referenciaDoMercado(vendas([5, 10], [20, 30], [80, 20], [200, 999]));
  assert.deepEqual(r, { v: 20, n: 3 });
});

test("mercado: menos de 3 em 90 dias usa as 5 mais recentes do ano", () => {
  const r = referenciaDoMercado(vendas([10, 50], [100, 10], [150, 20], [200, 30], [300, 40], [340, 60], [400, 1000]));
  assert.deepEqual(r, { v: 30, n: 5 });
});

// 2026-12-08: o corte do mercado baixou de 3 pra 2 vendas no ano, e a janela
// de 90 dias continuou pedindo 3. Os testes abaixo seguram os dois lados.
test("mercado: menos de 2 vendas em 12 meses fica de fora", () => {
  assert.equal(referenciaDoMercado(vendas([10, 50], [500, 20])), null);
  assert.equal(referenciaDoMercado([]), null);
});

test("mercado: 2 vendas no ano entram, e o preço é a média das duas", () => {
  assert.deepEqual(referenciaDoMercado(vendas([10, 50], [100, 10], [500, 20])), { v: 30, n: 2 });
});

test("mercado: 2 vendas em 90 dias não bastam pra janela curta", () => {
  // Com 2 nos 90 dias, vale o ano: entra a venda de 200 dias e a mediana é 30.
  assert.deepEqual(referenciaDoMercado(vendas([5, 10], [20, 30], [200, 999])), { v: 30, n: 3 });
});

test("carta: o preço é o meio entre EUA e Japão, e os dois ficam guardados", () => {
  const e = precoDaCarta({ eua: vendas([1, 140], [2, 145], [3, 150]), japao: vendas([1, 50], [2, 55], [3, 60]) }, "2026-12-03");
  assert.deepEqual(e, { u: 100, vu: 145, nu: 3, vj: 55, nj: 3, d: "2026-12-03" });
});

test("carta: país sem venda suficiente sai, e vale só o outro", () => {
  const e = precoDaCarta({ eua: vendas([1, 140]), japao: vendas([1, 50], [2, 55], [3, 60]) }, "2026-12-03");
  assert.deepEqual(e, { u: 55, vj: 55, nj: 3, d: "2026-12-03" });
  const dois = precoDaCarta({ eua: vendas([1, 140], [2, 145]), japao: vendas([1, 50], [2, 55], [3, 60]) }, "2026-12-03");
  assert.deepEqual(dois, { u: 98.75, vu: 142.5, nu: 2, vj: 55, nj: 3, d: "2026-12-03" });
  assert.equal(precoDaCarta({ eua: [], japao: [] }, "2026-12-03"), null);
});

test("exportação do coletor: só o campo r entra", () => {
  const t = "C04|n151|r=3:70,4:120|e=1:51:51:51|g=PSA10:8:3026|x=lote:2\nC06|n0|r=|e=|g=|x=\n";
  assert.deepEqual(lerExportacao(t), { C04: [[3, 70], [4, 120]], C06: [] });
});

test("build: aplica só nos ids do catálogo e marca a data da coleta", () => {
  const pricing = { "opcd-C01": { x: 1 }, "op-1": { u: 2 } };
  const tabela = { cartas: { "opcd-C01": { u: 10, vu: 12, vj: 8, d: "2026-12-03" }, "opcd-ZZZ": { u: 5, vu: 5, d: "2026-12-03" } } };
  aplicaPrecosVendas(pricing, tabela, new Set(["opcd-C01"]));
  assert.deepEqual(pricing["opcd-C01"], { x: 1, u: 10, vd: "2026-12-03", vu: 12, vj: 8 });
  assert.equal(pricing["opcd-ZZZ"], undefined);
  assert.deepEqual(pricing["op-1"], { u: 2 });
});

test("precos-vendas.json: o First Stage inteiro, ids que existem e meio que bate", async () => {
  const tabela = await lePrecosVendas();
  const cards = await readFile(new URL("../data/onepiece/cards.js", import.meta.url), "utf8");
  const fs = new Set([...cards.matchAll(/"id":"(opcd-[^"]+)","[^}]*?"setId":"opcd-first-stage"/g)].map((m) => m[1]));
  // Desde 2026-12-08 a tabela também tem o Dragon Ball Carddass (dbc-h01-*):
  // o id tem de existir no catálogo do jogo dele.
  const dbc = await readFile(new URL("../data/dbc/cards.js", import.meta.url), "utf8");
  // E o Naruto Card Game 2002 (nrt-*), também desde 2026-12-08.
  const nrt = await readFile(new URL("../data/naruto/cards.js", import.meta.url), "utf8");
  // E o SDガンダム カードダス 本弾 (gcd-*), desde 2026-12-09.
  const gcd = await readFile(new URL("../data/gcd/cards.js", import.meta.url), "utf8");
  // E o HUNTER×HUNTER Hyper Battle (hxh-hb-*), desde 2026-12-09.
  const hxh = await readFile(new URL("../data/hxh/cards.js", import.meta.url), "utf8");
  const ids = new Set([...cards.matchAll(/"id":"(opcd-[^"]+)"/g), ...dbc.matchAll(/"id":"(dbc-[^"]+)"/g), ...nrt.matchAll(/"id":"(nrt-[^"]+)"/g), ...gcd.matchAll(/"id":"(gcd-[^"]+)"/g), ...hxh.matchAll(/"id":"(hxh-hb-[^"]+)"/g)].map((m) => m[1]));
  assert.equal(fs.size, 42, "o First Stage tem 42 cartas no catálogo");
  for (const id of fs) assert.ok(tabela.cartas[id], `${id} sem preço`);
  for (const [id, p] of Object.entries(tabela.cartas)) {
    assert.ok(ids.has(id), `${id} não existe no catálogo`);
    assert.match(p.d, /^\d{4}-\d{2}-\d{2}$/);
    const meio = p.vu > 0 && p.vj > 0 ? (p.vu + p.vj) / 2 : p.vu || p.vj;
    assert.ok(Math.abs(p.u - meio) < 0.01, `${id}: u ${p.u} ≠ ${meio}`);
  }
});
