// Aviso depois da primeira carta (src/convite-conta.js, 2026-12-23): aparece na
// 1ª e na 10ª, nunca pra quem tem conta, e não atropela janela aberta.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ler = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const FONTE = ler("src/convite-conta.js");
const VISTO = "tcg-convite-conta-v1";

// Página de mentira: só o que o módulo toca. `passa()` roda o relógio até o fim
// do que está agendado (com limite, porque com janela aberta ele se reagenda).
function monta({ cartas = 1, sessao = null, guardado = {}, janela = null, daConta = null, faixa = false } = {}) {
  const p = { faixa, cartas, sessao, janela, guardado: { ...guardado }, avisos: [], fila: [], gravou: 0 };
  const el = () => {
    const ouvintes = {};
    const alvo = (sel) => ({ addEventListener: (_, f) => { ouvintes[sel] = f; } });
    const e = { className: "", innerHTML: "", setAttribute() {}, querySelector: alvo, remove() { p.avisos = p.avisos.filter((x) => x !== e); }, toca: (sel) => ouvintes[sel]() };
    return e;
  };
  const document = {
    createElement: el,
    body: { appendChild: (e) => p.avisos.push(e) },
    querySelector: (sel) => (sel.includes(".pwa-invite") && p.avisos[0]) || (p.faixa && sel.includes(".backup-banner") ? {} : null),
    querySelectorAll: () => (p.janela ? [{ closest: (s) => (p.janela === s ? {} : null), getClientRects: () => [1] }] : [])
  };
  const window = { TCGShared: {
    t: (k, v) => (v ? `${k}:${v.n}` : k), escapeHtml: (x) => x, getSession: () => p.sessao,
    collectionCounts: () => ({ distinct: p.cartas }), _nucleo: { flushWrites: () => { p.gravou += 1; }, contaDoAparelho: () => daConta }
  } };
  const localStorage = { getItem: (k) => (k in p.guardado ? p.guardado[k] : null), setItem: (k, v) => { p.guardado[k] = String(v); } };
  const ctx = { window, document, localStorage, setTimeout: (f) => { p.fila = [f]; return 1; }, clearTimeout: () => { p.fila = []; } };
  vm.runInNewContext(FONTE, ctx);
  p.passa = (n = 1) => { while (n-- && p.fila.length) p.fila.shift()(); };
  p.marca = (total) => { p.cartas = total; window.TCGConviteConta(); p.passa(); };
  p.titulo = () => (p.avisos[0] ? p.avisos[0].innerHTML.match(/<strong>(.*?)<\/strong>/)[1] : null);
  return p;
}

test("na primeira carta avisa; na segunda não repete; na décima lembra uma vez só", () => {
  const p = monta();
  p.passa();
  assert.equal(p.titulo(), "conta.titulo");
  assert.ok(p.gravou, "a gravação atrasada da coleção saiu antes da contagem");
  p.avisos[0].toca(".pwa-invite-no");
  assert.equal(p.titulo(), null);
  p.marca(2);
  p.marca(9);
  assert.equal(p.titulo(), null);
  p.marca(10);
  assert.equal(p.titulo(), "conta.lembrete:10");
  p.avisos[0].toca(".pwa-invite-no");
  p.marca(11);
  p.marca(50);
  assert.equal(p.titulo(), null);
  assert.equal(p.guardado[VISTO], "2");
});

test("quem tem conta nunca vê, e quem desmarcou logo não gasta o aviso", () => {
  const logada = monta({ sessao: { user: {} } });
  logada.passa();
  assert.equal(logada.titulo(), null);
  const desfez = monta({ cartas: 0 });
  desfez.passa();
  assert.equal(desfez.titulo(), null);
  assert.equal(VISTO in desfez.guardado, false);
  desfez.marca(1);
  assert.equal(desfez.titulo(), "conta.titulo");
});

// Quem saiu da conta lia "Crie sua conta grátis pra não perder", por cima da faixa
// que já dizia a mesma coisa (2026-12-30).
test("um aviso por vez, e nenhum convite pra carta que já é de uma conta", () => {
  const comFaixa = monta({ faixa: true });
  comFaixa.passa();
  assert.equal(comFaixa.titulo(), null);
  assert.equal(VISTO in comFaixa.guardado, false, "não gastou o aviso");
  const daConta = monta({ daConta: "u1" });
  daConta.passa();
  assert.equal(daConta.titulo(), null);
});

test("com o scanner aberto espera fechar; a tela da carta não segura o aviso", () => {
  const p = monta({ janela: "scanner" });
  p.passa(3);
  assert.equal(p.titulo(), null);
  p.janela = null;
  p.passa();
  assert.equal(p.titulo(), "conta.titulo");
  const naCarta = monta({ janela: "#cardPreviewModal" });
  naCarta.passa();
  assert.equal(naCarta.titulo(), "conta.titulo");
});

test("criar conta volta pra Coleção depois do login", () => {
  const p = monta();
  p.passa();
  assert.match(p.avisos[0].innerHTML, /href="\/login"/);
  p.avisos[0].toca(".pwa-invite-yes");
  assert.equal(p.guardado["tcg-login-return"], "/collection");
});

test("o shared.js chama o aviso onde toda carta nova passa, e só sem sessão", () => {
  const shared = ler("src/shared.js");
  const gancho = shared.slice(shared.indexOf("function passouATer(cardId) {"));
  assert.match(gancho.slice(0, gancho.indexOf("\n    }")), /convidaConta\(\);/);
  const corpo = shared.slice(shared.indexOf("  function convidaConta() {"));
  const roda = (sessao, visto) => {
    const pedidos = [];
    new Function("getSession", "localStorage", "window", "injectScript", `${corpo.slice(0, corpo.indexOf("\n  }") + 4)}; convidaConta();`)(
      () => sessao, { getItem: () => visto }, {}, (src) => pedidos.push(src));
    return pedidos;
  };
  assert.deepEqual(roda(null, null), ["/src/convite-conta.js"]);
  assert.deepEqual(roda(null, "1"), ["/src/convite-conta.js"]);
  assert.deepEqual(roda(null, "2"), []);
  assert.deepEqual(roda({ user: {} }, null), []);
});
