// Os três desenhos da tela da carta (histórico de preço, graduadas e Preço da
// Comunidade) moram em src/grafico-preco.js desde 2026-12-27: o shared.js
// estava a 5 B do teto do check-size. Aqui se prova o contrato da mudança — o
// módulo só desce quando há o que desenhar, um download serve os três, falha de
// rede não trava a próxima carta, e a troca de carta no meio do download não
// desenha na tela errada. Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadShared, instalarGraficos } from "./lib/shared-sandbox.mjs";

const DIAS = ["2026-12-20", "2026-12-21", "2026-12-25"];
const carta = (id) => ({ id, name: "Charizard", number: "4", game: "pokemon", setId: "base1", variants: ["Holo"] });
const linha = (month, kind, median, extra) => Object.assign({ month, kind, median, n: 3, variant: "Holo", cond: "NM", company: "" }, extra);

function tela({ graded = {}, comunidade = [] } = {}) {
  const sb = loadShared("window.__test = { fillGradedHistory, fillCommunityPrice };");
  const scripts = [];
  sb.document.head.appendChild = (el) => scripts.push(el);
  sb.fetch = (url) => Promise.resolve({
    ok: /community_price_for|graded-history/.test(url), status: 200,
    json: async () => (/community_price_for/.test(url) ? comunidade : { d: DIAS, c: graded })
  });
  const secao = () => ({
    isConnected: true, hidden: true, innerHTML: "",
    querySelector: () => null,
    insertAdjacentHTML(_, html) { this.innerHTML += html; }
  });
  return {
    sb, scripts, secao,
    graduadas: (s, id) => sb.__test.fillGradedHistory(s, carta(id)),
    comunidade(s, id, variante) {
      sb.document.querySelector = (sel) => (sel === "#cardPreviewModal [data-community-price]" ? s : null);
      return sb.__test.fillCommunityPrice(carta(id), variante);
    },
    // Espera as promessas de dado (fragmento, RPC) antes de olhar os scripts.
    respira: () => new Promise((ok) => setImmediate(ok))
  };
}

test("carta sem série não baixa o módulo dos gráficos", async () => {
  const p = tela({ comunidade: [linha("2026-11-01", "sold", 100, { company: "PSA" })] });
  const a = p.secao(), b = p.secao();
  await p.graduadas(a, "base1-4");
  await p.comunidade(b, "base1-4");
  assert.equal(p.scripts.length, 0);
  assert.equal(a.innerHTML + b.innerHTML, "");
  assert.equal(b.hidden, true);
});

test("graduadas e comunidade dividem um download só, e a carta seguinte não baixa de novo", async () => {
  const p = tela({
    graded: { "base1-4": { 9: [900, 910, 950], 10: [9000, null, 9500] } },
    comunidade: [linha("2026-10-01", "listed", 400), linha("2026-11-01", "listed", 440), linha("2026-11-01", "sold", 380)]
  });
  const g = p.secao(), c = p.secao();
  const prontos = [p.graduadas(g, "base1-4"), p.comunidade(c, "base1-4")];
  await p.respira();
  assert.equal(p.scripts.length, 1);
  assert.equal(p.scripts[0].src, "/src/grafico-preco.js");
  instalarGraficos(p.sb);
  p.scripts[0].onload();
  await Promise.all(prontos);

  // PSA 10 primeiro; o eixo é por tempo (20→21→25/12: o 2º ponto a 1/5 da largura).
  assert.ok(g.innerHTML.indexOf("PSA 10") < g.innerHTML.indexOf("PSA 9<"));
  assert.match(g.innerHTML, /points="6\.0,[\d.]+ 554\.0,[\d.]+"/);
  assert.match(g.innerHTML, /points="6\.0,[\d.]+ 115\.6,[\d.]+ 554\.0,[\d.]+"/);
  assert.match(g.innerHTML, /<span>20\/12<\/span><span>25\/12<\/span>/);
  // Duas séries: a de vendas tem um mês só e vira ponto, não linha.
  assert.equal(c.hidden, false);
  assert.match(c.innerHTML, /<polyline[^>]+#7aa2ff/);
  assert.match(c.innerHTML, /<circle[^>]+#34d399/);
  assert.match(c.innerHTML, /<span>10\/26<\/span><span>11\/26<\/span>/);

  await p.graduadas(p.secao(), "base1-4");
  assert.equal(p.scripts.length, 1);
});

test("falha no download não trava: a próxima carta tenta de novo", async () => {
  const p = tela({ graded: { "base1-4": { 10: [1, 2, 3] } } });
  const a = p.secao(), b = p.secao();
  const pa = p.graduadas(a, "base1-4");
  await p.respira();
  p.scripts[0].onerror();
  await pa;
  assert.equal(a.innerHTML, "");
  const pb = p.graduadas(b, "base1-4");
  await p.respira();
  assert.equal(p.scripts.length, 2);
  instalarGraficos(p.sb);
  p.scripts[1].onload();
  await pb;
  assert.match(b.innerHTML, /gp-history/);
});

test("trocou de carta durante o download: nada é desenhado na seção que saiu", async () => {
  const p = tela({ graded: { "base1-4": { 10: [1, 2, 3] } }, comunidade: [linha("2026-11-01", "sold", 380)] });
  const g = p.secao(), c = p.secao();
  const prontos = [p.graduadas(g, "base1-4"), p.comunidade(c, "base1-4")];
  await p.respira();
  g.isConnected = c.isConnected = false;
  instalarGraficos(p.sb);
  p.scripts[0].onload();
  await Promise.all(prontos);
  assert.equal(g.innerHTML + c.innerHTML, "");
  assert.equal(c.hidden, true);
});

test("o service worker guarda o módulo: offline a carta segue com os gráficos", () => {
  const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(sw, /const SHELL_ASSETS = \[[^\]]*"src\/grafico-preco\.js"/);
});
