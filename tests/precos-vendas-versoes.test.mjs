// Vendas separadas por versão (data/vintage/precos-vendas/*-versoes-<data>/,
// 2026-12-11): as cartas do Naruto Card Game com dois desenhos ou duas folhas
// (赤箔 × 青箔) no mesmo número. A foto de cada anúncio disse qual das duas foi
// vendida; aqui se confere que a tabela, as exportações e o preço publicado
// dizem a mesma coisa.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lerExportacao, precoDaCarta } from "../scripts/lib/precos-vendas.mjs";
import { exportaVersoes } from "../scripts/precos-vendas/versoes.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const vendasDir = join(raiz, "data/vintage/precos-vendas");
const le = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const pastas = readdirSync(vendasDir).filter((d) => /-versoes-\d{4}-\d{2}-\d{2}$/.test(d));
const precos = JSON.parse(le(join(raiz, "data/vintage/precos-vendas.json"))).cartas;
const linhas = (d) => le(join(vendasDir, d, "vendas.tsv")).trim().split("\n").slice(1).map((l) => l.split("\t"));

test("versões: as exportações saem da tabela, uma linha por versão", () => {
  assert.ok(pastas.length);
  for (const d of pastas) {
    const out = exportaVersoes(le(join(vendasDir, d, "vendas.tsv")), d.slice(-10));
    for (const loja of ["yahoo", "mercari"]) assert.equal(le(join(vendasDir, d, loja + ".txt")), out[loja], `${d}/${loja}.txt: rode scripts/precos-vendas/versoes.mjs`);
  }
});

test("versões: cada anúncio conta uma vez e só o avulso entra", () => {
  for (const d of pastas) {
    const dono = new Map();
    for (const [numero, carta, loja, anuncio, , ienes, situacao] of linhas(d)) {
      assert.equal(carta !== "-", situacao === "avulsa", `${numero} ${anuncio}`);
      assert.ok(+ienes > 0, anuncio);
      if (carta === "-") continue;
      assert.ok(!dono.has(loja + anuncio), `${anuncio} em duas versões`);
      dono.set(loja + anuncio, carta);
    }
  }
});

// Uma coleta por número, depois desta, misturaria as versões de novo e
// trocaria o preço da original pelo da mistura. O lista.mjs já tira essas
// cartas da lista; este teste pega quem rodar a CLI numa pasta antiga.
test("versões: o preço publicado é o desta coleta, nas duas cartas", () => {
  for (const d of pastas) {
    const y = lerExportacao(le(join(vendasDir, d, "yahoo.txt"))), m = lerExportacao(le(join(vendasDir, d, "mercari.txt")));
    for (const k of Object.keys(y)) assert.deepEqual(precos["nrt-" + k] || null, precoDaCarta({ eua: [], japao: [...y[k], ...m[k]] }, d.slice(-10)), `nrt-${k}: refaça a CLI com ${d}`);
  }
});

test("versões: toda carta da tabela existe no catálogo, com a -alt no mesmo set", () => {
  const src = le(join(raiz, "data/naruto/cards.js"));
  const cat = new Map(JSON.parse(src.slice(src.indexOf("["), src.lastIndexOf("]") + 1)).map((c) => [c.id, c]));
  for (const d of pastas) for (const [numero, carta] of linhas(d)) {
    if (carta === "-") continue;
    const base = cat.get("nrt-" + carta.replace(/-alt$/, "")), alt = cat.get("nrt-" + carta.replace(/-alt$/, "") + "-alt");
    assert.ok(base && alt, carta);
    assert.equal(base.number, numero);
    assert.deepEqual([alt.number, alt.setId], [base.number, base.setId]);
  }
});
