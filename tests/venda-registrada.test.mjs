// A janela "Registrar venda" e o histórico "Vendas realizadas" (src/sales.js,
// 2026-12-27).
//
// O redesenho do Portfólio (2026-10-09) apagou três regras de CSS junto com a
// tela antiga, e a de Vendas ainda usava as três: os dois campos da taxa ficaram
// empilhados, e no histórico a taxa saía colada no preço ("R$ 62,71−R$ 6,27").
// Nada reprovou, porque classe sem regra não é erro pra ninguém.
//
// O que fica preso aqui: toda classe sold-* que a tela desenha tem regra; o aviso
// de que a carta sai da coleção mora no rodapé, que não rola; e cada item da linha
// do histórico tem a sua coluna, no computador e no celular.
// Roda com: node --test tests/venda-registrada.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadShared } from "./lib/shared-sandbox.mjs";

const ler = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fonte = ler("src/sales.js");
const css = ler("styles.css").replace(/\/\*[\s\S]*?\*\//g, "");

// Uma função de dentro da IIFE do sales.js, até o fecho na indentação dela.
function funcao(nome) {
  const m = new RegExp(`\\n  function ${nome}\\([\\s\\S]*?\\n  \\}\\n`).exec(fonte);
  assert.ok(m, `o sales.js não tem mais a função ${nome}`);
  return m[0];
}

// Desenha as duas telas com o código e o shared.js de verdade. De mentira, só a
// página em volta: uma carta, os números das vendas e o DOM.
function desenha() {
  const sb = loadShared();
  let janela;
  const cria = sb.document.createElement;
  sb.document.createElement = (...a) => (janela = cria(...a));
  const historico = vm.runInContext(`(() => {
    const shared = window.TCGShared, { t, escapeHtml: esc, escapeAttribute: escA, currencySymbol } = shared;
    const PRECO_ZERO = shared.moneyInput(0, 1, 1), openId = null, el = { soldSection: {}, soldList: {}, soldSummary: {} };
    const cardsById = new Map([["nrt-1", { id: "nrt-1", name: "Naruto", set: "Vol. 1", number: "1", game: "naruto", variants: ["Normal"] }]]);
    const aparece = () => true, matchesSearch = () => true;
    const sales = { priceOf: () => 62.71, condOf: () => "NM" }, costs = { get: () => null };
    // Sem taxa nem custo; com taxa; com taxa e lucro; com taxa e prejuízo.
    const sold = { list: () => [[0, 0], [6.27, 0], [6.27, 20], [6.27, 120]].map(([fee, paid], i) =>
      ({ sid: "v" + i, cardId: "nrt-1", variant: "Normal", cond: "NM", price: 62.71, fee, paid, cur: "BRL", date: "2026-12-27" })) };
    ${funcao("renderSold")}
    ${funcao("openSoldConfirm")}
    renderSold();
    openSoldConfirm("nrt-1", "Normal", 0);
    return el.soldList.innerHTML;
  })()`, sb);
  return { historico, janela: janela.innerHTML };
}

// O HTML em árvore: a classe e os filhos de cada elemento.
function arvore(html) {
  const raiz = { classes: [], filhos: [] }, pilha = [raiz];
  for (const [, fecha, tag, atributos, vazio] of html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<(\/?)([a-z][\w-]*)((?:"[^"]*"|[^">])*?)(\/?)>/gi)) {
    if (fecha) { pilha.pop(); continue; }
    const no = { classes: (/class="([^"]*)"/.exec(atributos) || ["", ""])[1].split(/\s+/).filter(Boolean), filhos: [] };
    pilha.at(-1).filhos.push(no);
    if (!vazio && !/^(img|input)$/i.test(tag)) pilha.push(no);
  }
  return raiz;
}
const todos = (no) => no.filhos.flatMap((f) => [f, ...todos(f)]);
const com = (no, classe) => todos(no).filter((n) => n.classes.includes(classe));

// O CSS em dois montes: o que vale sempre e o que só vale no celular.
const BLOCO = /@media([^{]*)\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g;
const sempre = css.replace(BLOCO, "");
const celular = [...css.matchAll(BLOCO)].filter(([, tela]) => tela.trim() === "(max-width: 700px)").map(([, , regras]) => regras).join("\n");
const valor = (monte, classe, prop) => [...monte.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(([, seletor]) => seletor.split(",").some((s) => s.trim() === "." + classe))
  .flatMap(([, , regra]) => [...regra.matchAll(new RegExp(`(?:^|;)\\s*${prop}:\\s*([^;]+)`, "g"))].map((m) => m[1].trim())).at(-1);
const TELAS = {
  computador: (classe, prop) => valor(sempre, classe, prop),
  celular: (classe, prop) => valor(celular, classe, prop) ?? valor(sempre, classe, prop)
};

const { historico, janela } = desenha();

test("toda classe sold-* que a tela desenha tem regra no styles.css", () => {
  const usadas = new Set([historico, janela, ler("sales.html")].flatMap((html) => todos(arvore(html)).flatMap((n) => n.classes)).filter((c) => c.startsWith("sold-")));
  assert.ok(usadas.has("sold-fee-fields") && usadas.has("sold-fee"), "o ensaio não desenhou a taxa: confira o desenha()");
  const semRegra = [...usadas].filter((c) => !new RegExp(`\\.${c}(?![\\w-])[^{}]*\\{`).test(css));
  assert.deepEqual(semRegra, [], "sem regra, o elemento cai no fluxo do texto e ninguém avisa");
});

test("o aviso de que a carta sai da coleção fica no rodapé, em cima dos botões", () => {
  const j = arvore(janela);
  assert.equal(com(j, "sold-confirm-note").length, 1);
  const [rodape] = com(j, "sales-picker-foot");
  assert.ok(rodape.filhos[0].classes.includes("sold-confirm-note"), "no corpo o aviso rola pra trás do rodapé, e dá pra confirmar sem ver");
});

test("no histórico, cada item à vista tem a sua coluna", () => {
  for (const [tela, regra] of Object.entries(TELAS)) {
    const colunas = regra("sold-row", "grid-template-columns").replace(/\([^)]*\)/g, "").split(/\s+/).length;
    const itens = (no) => no.filhos.flatMap((f) => {
      const display = f.classes.map((c) => regra(c, "display")).filter(Boolean).at(-1);
      return display === "none" ? [] : display === "contents" ? itens(f) : [f];
    });
    const linhas = com(arvore(historico), "sold-row").filter((l) => !(tela === "celular" && l.classes.includes("sold-row-head")));
    assert.ok(linhas.length >= 4);
    for (const l of linhas) assert.equal(itens(l).length, colunas, `${tela}: sobrou item, e o último (o X de apagar) cai pra uma segunda linha`);
  }
});
