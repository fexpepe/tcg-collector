// Preço de referência por vendas reais (vintage): a régua de
// scripts/lib/precos-vendas.mjs e o arquivo que o build aplica no catálogo.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JANELA, LIMITE, aplicaPrecosVendas, foraDaCurva, lePrecosVendas, lerExportacao, precoDaCarta } from "../scripts/lib/precos-vendas.mjs";
import { JOGOS_DO_PREFIXO, juntaColetas, leColetas, mercados } from "../scripts/precos-vendas.mjs";

const vendas = (...pares) => pares.map(([d, u]) => [d, u]);
const HOJE = "2026-12-25";
const preco = (eua, japao) => precoDaCarta({ eua, japao }, HOJE);

// A régua de 2026-12-25, com os exemplos do próprio Fernando.
test("preço: 2 vendas no Japão há pouco e 3 nos EUA há 4 meses, vale só o Japão", () => {
  const p = preco(vendas([120, 20], [121, 20], [125, 20]), vendas([10, 100], [35, 100]));
  assert.deepEqual(p, { u: 100, vj: 100, nj: 2, ul: "2026-12-15", d: HOJE });
});

test("preço: vendida por 200 ontem e por 50 há 4 meses vale 200, sem média", () => {
  assert.equal(preco(vendas([1, 200], [120, 50]), []).u, 200);
  assert.equal(preco([], vendas([1, 200], [120, 50])).u, 200);
});

test("preço: uma venda só basta, e o dia dela fica guardado", () => {
  assert.deepEqual(preco(vendas([200, 40]), []), { u: 40, vu: 40, nu: 1, ul: "2026-06-08", d: HOJE });
});

test("preço: média só com o que vendeu até 30 dias antes da última venda", () => {
  assert.equal(JANELA, 30);
  // Última há 50 dias: a de 80 (30 antes) entra, a de 81 não.
  assert.deepEqual(preco([], vendas([50, 10], [80, 30], [81, 900])), { u: 20, vj: 20, nj: 2, ul: "2026-11-05", d: HOJE });
  // Com 3 ou mais é a mediana: uma venda maluca não puxa o preço.
  assert.equal(preco([], vendas([1, 10], [2, 12], [3, 900])).u, 12);
});

test("preço: duas vendas a mais de 5× uma da outra, vale a última", () => {
  assert.equal(precoDaCarta({ japao: [[75, 3523.54], [62, 156]] }, "2026-12-26").u, 156);
  assert.equal(precoDaCarta({ japao: [[3, 200], [10, 50]] }, "2026-12-26").u, 125);
  // Com três, a mediana já resolve.
  assert.equal(precoDaCarta({ japao: [[1, 10], [2, 12], [3, 900]] }, "2026-12-26").u, 12);
});

test("preço: venda com mais de um ano não dá preço", () => {
  assert.equal(LIMITE, 365);
  assert.equal(preco(vendas([366, 20]), []), null);
  assert.equal(preco(vendas([365, 20]), []).u, 20);
  assert.equal(preco([], []), null);
});

test("preço: os dois mercados na janela pesam igual, e os dois ficam guardados", () => {
  const p = preco(vendas([1, 140], [2, 145], [3, 150]), vendas([1, 50], [2, 55], [3, 60]));
  assert.deepEqual(p, { u: 100, vu: 145, nu: 3, vj: 55, nj: 3, ul: "2026-12-24", d: HOJE });
});

test("conferência: avisa preço de 1 ou 2 vendas longe do que a carta vendia", () => {
  const aviso = (eua, japao) => foraDaCurva({ eua, japao }, preco(eua, japao));
  assert.equal(aviso([], vendas([1, 40], [60, 10], [70, 10], [80, 12])), 10);
  assert.equal(aviso([], vendas([1, 25], [60, 10], [70, 10], [80, 12])), null, "até 3× é o mercado");
  assert.equal(aviso([], vendas([1, 40], [60, 10], [70, 10])), null, "só 2 vendas antes não é referência");
  assert.equal(aviso([], vendas([1, 40], [2, 40], [3, 40], [60, 10], [70, 10], [80, 12])), null, "3 vendas iguais é preço novo");
});

// Coleta nova por cima da velha: loja a loja, vale a mais nova que achou venda.
test("coletas: refazer só o Japão não joga fora o eBay, e os dias andam", () => {
  const velha = { data: "2026-12-05", prefixo: "x-", lojas: { "130point": { A: [[3, 50]], B: [[1, 9]] }, yahoo: { A: [[10, 30]], B: [] } } };
  const nova = { data: "2026-12-25", prefixo: "x-", lojas: { yahoo: { A: [[2, 40]], B: [] } } };
  const j = juntaColetas([velha, nova]);
  assert.deepEqual(j.get("x-A"), { data: "2026-12-25", vendas: { "130point": [[23, 50]], yahoo: [[2, 40]] } });
  assert.deepEqual(j.get("x-B"), { data: "2026-12-25", vendas: { "130point": [[21, 9]] } }, "sem venda nova, a de antes segue valendo");
  const e = juntaColetas([velha, { ...nova, exclusiva: true }]);
  assert.deepEqual(e.get("x-B"), { data: "2026-12-25", vendas: {} }, "exclusiva apaga o que as de antes diziam");
});

test("exportação do coletor: só o campo r entra", () => {
  const t = "C04|n151|r=3:70,4:120|e=1:51:51:51|g=PSA10:8:3026|x=lote:2\nC06|n0|r=|e=|g=|x=\n";
  assert.deepEqual(lerExportacao(t), { C04: [[3, 70], [4, 120]], C06: [] });
});

test("build: aplica só nos ids do catálogo e marca a data da coleta", () => {
  const pricing = { "opcd-C01": { x: 1 }, "op-1": { u: 2 } };
  const tabela = { cartas: { "opcd-C01": { u: 10, vu: 12, nu: 1, vj: 8, nj: 2, ul: "2026-12-01", d: "2026-12-03" }, "opcd-ZZZ": { u: 5, vu: 5, d: "2026-12-03" } } };
  aplicaPrecosVendas(pricing, tabela, new Set(["opcd-C01"]));
  assert.deepEqual(pricing["opcd-C01"], { x: 1, u: 10, vd: "2026-12-03", vu: 12, vj: 8, vl: "2026-12-01", vn: 3 });
  assert.equal(pricing["opcd-ZZZ"], undefined);
  assert.deepEqual(pricing["op-1"], { u: 2 });
});

test("precos-vendas.json: o First Stage inteiro, ids que existem e meio que bate", async () => {
  const tabela = await lePrecosVendas();
  const cards = await readFile(new URL("../data/onepiece/cards.js", import.meta.url), "utf8");
  const fs = new Set([...cards.matchAll(/"id":"(opcd-[^"]+)","[^}]*?"setId":"opcd-first-stage"/g)].map((m) => m[1]));
  // O id tem de existir no catálogo do jogo dele. A lista de jogos é a mesma que
  // grava os preços (JOGOS_DO_PREFIXO): jogo novo entra aqui sozinho.
  const ids = new Set();
  for (const [prefixo, jogo] of JOGOS_DO_PREFIXO) {
    const texto = await readFile(new URL(`../data/${jogo}/cards.js`, import.meta.url), "utf8");
    for (const m of texto.matchAll(/"id":"([^"]+)"/g)) if (m[1].startsWith(prefixo)) ids.add(m[1]);
  }
  assert.equal(fs.size, 42, "o First Stage tem 42 cartas no catálogo");
  for (const id of fs) assert.ok(tabela.cartas[id], `${id} sem preço`);
  for (const [id, p] of Object.entries(tabela.cartas)) {
    assert.ok(ids.has(id), `${id} não existe no catálogo`);
    assert.match(p.d, /^\d{4}-\d{2}-\d{2}$/);
    const meio = p.vu > 0 && p.vj > 0 ? (p.vu + p.vj) / 2 : p.vu || p.vj;
    assert.ok(Math.abs(p.u - meio) < 0.01, `${id}: u ${p.u} ≠ ${meio}`);
    assert.ok(p.ul <= p.d, `${id}: última venda depois da coleta`);
  }
});

// A tabela e o pricing.js de cada jogo saem das coletas: editar um dos três à
// mão, ou mudar a régua sem rodar a CLI, deixaria a tela com outro preço.
test("precos-vendas.json e os pricing.js batem com as coletas", async () => {
  const tabela = await lePrecosVendas();
  const refeita = {};
  for (const [id, c] of juntaColetas(await leColetas())) { const p = precoDaCarta(mercados(c), c.data); if (p) refeita[id] = p; }
  assert.deepEqual(tabela.cartas, refeita, "rode node scripts/precos-vendas.mjs");
  const noSite = new Set();
  for (const [prefixo, jogo] of JOGOS_DO_PREFIXO) {
    const texto = await readFile(new URL(`../data/${jogo}/pricing.js`, import.meta.url), "utf8");
    const pricing = JSON.parse(texto.slice(texto.indexOf("{"), texto.lastIndexOf("}") + 1));
    // O dbc- é de quatro jogos: cada carta só no pricing.js do dela.
    const cards = await readFile(new URL(`../data/${jogo}/cards.js`, import.meta.url), "utf8");
    const doJogo = new Set([...cards.matchAll(/"id":"([^"]+)"/g)].map((m) => m[1]));
    for (const [id, p] of Object.entries(tabela.cartas)) {
      if (!id.startsWith(prefixo) || !doJogo.has(id)) continue;
      noSite.add(id);
      assert.deepEqual([pricing[id]?.u, pricing[id]?.vl], [p.u, p.ul], `${id} no pricing.js do ${jogo}`);
    }
  }
  assert.deepEqual(Object.keys(tabela.cartas).filter((id) => !noSite.has(id)), [], "preço de carta que jogo nenhum tem");
});
