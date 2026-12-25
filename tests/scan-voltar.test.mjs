// O botão VOLTAR com o scanner aberto (pilhaDoVoltar, no src/scan.js). No Chrome do
// Android ele trocava a página por baixo da câmera: só a carta tinha entrada no
// histórico (Galaxy S10, 2026-12-25). O que se trava aqui:
//   - cada voltar fecha UMA camada (folha, lista, scanner), e só depois a página sai;
//   - no app da loja o voltar chega como Escape, e o mesmo toque não conta duas vezes;
//   - a página de baixo não ouve nada disso, e nenhuma entrada fica pra trás.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import vm from "node:vm";

const raiz = new URL("../", import.meta.url);
const le = (arq) => readFileSync(new URL(arq, raiz), "utf8").replace(/\r\n/g, "\n");
const scanSrc = le("src/scan.js"), sharedSrc = le("src/shared.js");

const sandbox = { console, document: { querySelector: () => null, getElementById: () => null }, location: { origin: "https://sleevu.app" } };
sandbox.window = sandbox;
sandbox.TCGShared = { t: (k) => k, escapeHtml: String, escapeAttribute: String };
vm.createContext(sandbox);
vm.runInContext(scanSrc, sandbox);
const { pilhaDoVoltar } = sandbox.TCGScan;

// O ouvinte de verdade, do jeito que está no shared.js.
const OUVINTE = /^ {2}window\.addEventListener\("popstate", \(ev\) => \{ if \(window\.TCGScan.*$/m;

// Um navegador de mentira: o go() só chega depois (`demora`), e o popstate nasce no
// window, onde os ouvintes rodam na ordem em que se registraram, sem captura na frente.
function monta({ toque = true, demora = 20, entradas, abertas = ["scanner"] } = {}) {
  let agora = 0, i, id = 0, relogios = [];
  const hist = entradas || [{ url: "https://sleevu.app/sets", fora: true }, { url: "https://sleevu.app/explore", state: null }];
  i = hist.length - 1;
  const ouvintes = [], conta = { pagina: 0, go: 0, push: 0 };
  let saiu = "";
  const chega = (n) => {
    if (saiu || !hist[i + n]) return;
    i += n;
    if (hist[i].fora) { saiu = hist[i].url; return; }
    const ev = { state: hist[i].state, parou: false, stopImmediatePropagation() { this.parou = true; } };
    for (const f of ouvintes) { f(ev); if (ev.parou) break; }
  };
  const w = {
    setTimeout: (f, ms) => { relogios.push({ id: ++id, f, em: agora + ms }); return id; },
    clearTimeout: (n) => { relogios = relogios.filter((r) => r.id !== n); },
    matchMedia: () => ({ matches: toque }),
    addEventListener: (tipo, f) => { assert.equal(tipo, "popstate"); ouvintes.push(f); },
    location: { get href() { return hist[i].url; } },
    history: {
      get state() { return hist[i].state; },
      pushState(state, _t, url) { conta.push++; hist.splice(i + 1); hist.push({ url: url || hist[i].url, state }); i++; },
      go(n) { conta.go++; if (w.perdeOGo) return; w.setTimeout(() => chega(n), w.demora); }
    },
    demora
  };
  const passa = (ms) => { // o tempo anda, na ordem dos relógios
    const ate = agora + ms;
    for (;;) {
      const r = relogios.filter((x) => x.em <= ate).sort((a, b) => a.em - b.em || a.id - b.id)[0];
      if (!r) break;
      relogios = relogios.filter((x) => x !== r); agora = r.em; r.f();
    }
    agora = ate;
  };
  const pilha = pilhaDoVoltar(w);
  // Primeiro o do shared.js, depois o da página, como nos HTMLs (conferido no fim).
  w.TCGScan = { voltou: pilha.voltou };
  new Function("window", OUVINTE.exec(sharedSrc)[0])(w);
  w.addEventListener("popstate", () => { conta.pagina++; });
  // O scanner: camadas empilhadas, e a mesma conta do scan.js (fecharFolhaDeCima || fechar).
  let camadas = [];
  const fechar = () => { camadas = []; pilha.fecha(); };
  const fecha = () => { if (camadas.length > 1) { camadas.pop(); return true; } fechar(); return false; };
  return {
    w, pilha, conta, hist, passa, fechar,
    abre(novas = abertas) { camadas = novas.slice(); pilha.abre(fecha); },
    // Voltar do navegador, e espera a poeira baixar.
    voltar(espera = 100) { chega(-1); passa(espera); return this.estado(); },
    pula(n) { chega(n); passa(100); return this.estado(); },
    // Escape, × ou toque fora: fecha sem passar pelo histórico.
    escape(espera = 100) { if (camadas.length) fecha(); passa(espera); return this.estado(); },
    estado: () => (saiu ? "saiu pra " + saiu.split("/").pop() : camadas.join("+") || "página"),
    get onde() { return i; }
  };
}

test("cada voltar fecha uma camada, e só depois a página sai", () => {
  const n = monta({ abertas: ["scanner", "lista", "folha"] });
  n.abre();
  assert.equal(n.voltar(), "scanner+lista");
  assert.equal(n.voltar(), "scanner");
  assert.equal(n.voltar(), "página");
  assert.equal(n.conta.pagina, 0, "a página ouviu um voltar que não era dela");
  assert.equal(n.voltar(), "saiu pra sets");
  assert.equal(n.conta.push, 1, "é uma entrada só, e não uma por folha: a que nasce sem toque o Chrome pula");
});

test("a folha que abre sozinha também fecha num voltar", () => {
  const n = monta();
  n.abre();
  for (let i = 0; i < 5; i++) {
    n.abre(["scanner", "folha"]); // uma leitura sem carta abre a folha, sem toque
    assert.equal(n.voltar(), "scanner", `volta ${i + 1}`);
  }
  assert.equal(n.voltar(), "página");
});

test("no app o voltar vira Escape: fecha uma por vez, e o mesmo toque não conta duas", () => {
  const n = monta({ abertas: ["scanner", "lista", "folha"] });
  n.abre();
  assert.equal(n.escape(), "scanner+lista");
  assert.equal(n.escape(), "scanner");
  assert.equal(n.conta.go, 0, "fechar folha não mexe no histórico");
  assert.equal(n.escape(), "página");
  // Fechar tira a entrada, e esse popstate é nosso: nem fecha mais nada, nem chega na página.
  assert.deepEqual([n.conta.go, n.conta.pagina, n.onde], [1, 0, 1]);
  assert.equal(n.voltar(), "saiu pra sets", "sobrou uma entrada: o voltar seguinte pareceria travado");
});

test("no computador não entra no histórico", () => {
  const n = monta({ toque: false });
  n.abre();
  n.pilha.arma();
  let foi = 0;
  n.fechar();
  n.pilha.depois(() => { foi++; });
  assert.deepEqual([n.conta.push, n.conta.go, foi], [0, 0, 1], "sem entrada, sai na hora");
});

test("sair pra outra página espera a entrada do scanner sair do histórico", () => {
  const n = monta();
  n.abre();
  let onde = -1;
  n.fechar();
  n.pilha.depois(() => { onde = n.onde; });
  assert.equal(onde, -1, "navegou com a entrada ainda lá: o voltar de lá cairia nela");
  n.passa(100);
  assert.equal(onde, 1);
});

test("fechar no meio da nossa ida, e reabrir no meio da nossa volta", () => {
  const n = monta({ abertas: ["scanner", "folha"] });
  n.abre();
  n.voltar(5); // fechou a folha, e o go(1) ainda não chegou
  assert.equal(n.escape(200), "página");
  assert.equal(n.onde, 1, "ficou na entrada do scanner");

  n.abre(["scanner"]);
  n.fechar();
  n.passa(5); // o go(-1) ainda não chegou
  n.abre(["scanner", "folha"]);
  n.passa(200);
  assert.equal(n.estado(), "scanner+folha", "o popstate da saída fechou o scanner novo");
  assert.equal(n.voltar(), "scanner");
  assert.equal(n.voltar(), "página");
  assert.equal(n.voltar(), "saiu pra sets");
  assert.equal(n.conta.pagina, 0);
});

test("a volta que demora mais que o prazo não vira outro toque", () => {
  const n = monta({ abertas: ["scanner", "lista", "folha"], demora: 1500 });
  n.abre();
  assert.equal(n.voltar(3000), "scanner+lista");
  n.w.demora = 20;
  assert.equal(n.voltar(), "scanner");
});

test("a volta que se perde: o toque seguinte no scanner refaz a entrada", () => {
  const n = monta({ abertas: ["scanner", "folha"] });
  n.abre();
  n.w.perdeOGo = true;
  assert.equal(n.voltar(2000), "scanner");
  n.w.perdeOGo = false;
  n.pilha.arma(); // o clique em qualquer ponto do scanner
  assert.equal(n.voltar(), "página");
  assert.equal(n.voltar(), "saiu pra sets");
});

test("pular várias telas (o voltar segurado) fecha tudo, e aí quem trata é a página", () => {
  const n = monta({
    abertas: ["scanner", "lista", "folha"],
    entradas: [{ url: "https://sleevu.app/games/x/set", state: null }, { url: "https://sleevu.app/games/x/set/carta", state: { sleevuCarta: 1 } }]
  });
  n.abre();
  assert.equal(n.pula(-2), "página");
  assert.equal(n.conta.pagina, 1, "a tela do set precisa saber que voltou");
  assert.equal(n.onde, 0);
});

test("a página recarregada com o scanner aberto reaproveita a entrada", () => {
  const n = monta({ entradas: [{ url: "https://sleevu.app/sets", fora: true }, { url: "https://sleevu.app/explore", state: null }, { url: "https://sleevu.app/explore", state: { sleevuScan: 1 } }] });
  n.abre();
  assert.equal(n.conta.push, 0);
  assert.equal(n.voltar(), "página");
  assert.equal(n.voltar(), "saiu pra sets");
});

test("a entrada leva o estado da página junto, no mesmo endereço", () => {
  const n = monta({ entradas: [{ url: "https://sleevu.app/condition", state: { gc: 3 } }] });
  n.abre();
  assert.equal(n.hist[1].url, "https://sleevu.app/condition");
  assert.deepEqual({ ...n.hist[1].state }, { gc: 3, sleevuScan: 1 });
});

test("com o scanner fechado, o voltar é todo da página", () => {
  const n = monta({ entradas: [{ url: "https://sleevu.app/vintage", state: null }, { url: "https://sleevu.app/vintage?marca=naruto", state: null }] });
  n.voltar();
  assert.equal(n.conta.pagina, 1);
});

// ── A fiação ────────────────────────────────────────────────────────────────
test("o Escape, o voltar e o toque fora fecham pela mesma conta", () => {
  assert.match(scanSrc, /voltar\.abre\(\(\) => fecharFolhaDeCima\(\) \|\| \(fechar\(\), false\)\);/);
  const tecla = /const tecla = \(ev\) => \{([\s\S]*?)\n {4}\};/.exec(scanSrc)[1];
  assert.match(tecla, /"Escape"[\s\S]*ev\.stopPropagation\(\);\s*if \(!fecharFolhaDeCima\(\)\) fechar\(\);/);
  assert.match(scanSrc, /closest\("\.scan-sheet-handle"\)\) \{\s*fecharFolhaDeCima\(\);/);
  const conta = /function fecharFolhaDeCima\(\) \{([\s\S]*?)\n {4}\}/.exec(scanSrc)[1];
  for (const f of ["Jogos", "Sets", "Lista", "Som"]) assert.match(conta, new RegExp(`folha${f}\\.hidden\\) fechar${f}\\(\\)`), f);
  assert.match(conta, /folha\.hidden\) fecharFolha\(\)/);
  const fechar = scanSrc.slice(scanSrc.indexOf("function fechar()"), scanSrc.indexOf("const sair ="));
  assert.match(fechar, /voltar\.fecha\(\);/, "sem isto sobra a entrada do scanner no histórico");
});

test("toda saída do scanner passa por sair()", () => {
  assert.match(scanSrc, /const sair = \(url\) => \{ fechar\(\); voltar\.depois\(\(\) => \{ window\.location\.href = url; \}\); \};/);
  assert.equal((scanSrc.match(/location\.(href\s*=[^=]|assign\(|replace\()/g) || []).length, 1, "outra saída deixaria a entrada do scanner no meio do caminho");
  assert.match(scanSrc, /const link = ev\.target\.closest\("a\[href\]"\);[\s\S]{0,200}?sair\(link\.href\);/);
});

test("quem ouve o popstate vem depois do shared.js em toda página", () => {
  const i = sharedSrc.search(OUVINTE), carta = sharedSrc.indexOf('addEventListener("popstate"', i + 40);
  assert.ok(i > 0 && carta > i, "o ouvinte do scanner tem de ser o primeiro do shared.js");
  const ouve = (arq) => existsSync(new URL(arq, raiz)) && /addEventListener\("popstate"/.test(le(arq));
  let conferidas = 0;
  for (const pagina of readdirSync(raiz).filter((f) => f.endsWith(".html"))) {
    const scripts = [...le(pagina).replace(/<!--[\s\S]*?-->/g, "").matchAll(/<script[^>]*\ssrc="\/?(src\/[^"?]+)/g)].map((m) => m[1]);
    const shared = scripts.indexOf("src/shared.js");
    if (shared < 0) continue;
    for (const arq of scripts.slice(0, shared)) assert.ok(!ouve(arq), `${pagina}: ${arq} se registra antes e ouviria o voltar do scanner`);
    conferidas += scripts.slice(shared + 1).some(ouve) ? 1 : 0;
  }
  assert.ok(conferidas >= 5, "nenhuma página com ouvinte próprio: o teste perdeu o alvo");
});
