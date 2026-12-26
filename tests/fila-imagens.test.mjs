// A fila das imagens nas grades de carta (src/fila-imagens.js) e a ligação dela com
// o paginador (createPager, no shared.js).
//
// O que não pode voltar: jogar a lista com força e esperar a tela se completar atrás
// de dezenas de cartas que passaram voando (2 a 3 s no 4G, medido no S10 em
// 26/12/2026), e o embalo do dedo morrer no fim de cada lote de 60.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadShared } from "./lib/shared-sandbox.mjs";

const FONTE = readFileSync(new URL("../src/fila-imagens.js", import.meta.url), "utf8");
const TELA = 800; // altura da tela de mentira
const LINHA = 400; // cada cartão ocupa uma fileira

function imagem(src, extra = {}) {
  const attrs = new Map(Object.entries({ loading: "lazy", src, srcset: `${src} 600w`, ...extra }).filter(([, v]) => v !== null));
  const ouvintes = {};
  const classes = new Set();
  return {
    ordem: [], // em que ordem os atributos voltaram
    classes,
    hasAttribute: (n) => attrs.has(n),
    getAttribute: (n) => (attrs.has(n) ? attrs.get(n) : null),
    setAttribute(n, v) { attrs.set(n, String(v)); this.ordem.push(n); if (n === "src" && this.aoPedir) this.aoPedir(); },
    removeAttribute: (n) => attrs.delete(n),
    set loading(v) { attrs.set("loading", v); },
    addEventListener(ev, fn) { (ouvintes[ev] = ouvintes[ev] || []).push(fn); },
    dispara(ev) { const fns = ouvintes[ev] || []; ouvintes[ev] = []; fns.forEach((fn) => fn()); }
  };
}

// Um navegador do tamanho do que a fila usa: tela que rola, cartões empilhados e o
// IntersectionObserver com a margem que o arquivo pediu.
function monta({ rede } = {}) {
  let relogio = 0;
  const timers = [];
  const observadores = [];
  const janela = {
    innerHeight: TELA, scrollY: 0,
    navigator: rede ? { connection: { effectiveType: rede } } : {}, // o Safari não tem connection
    setTimeout: (fn, ms) => { timers.push({ fn, em: relogio + ms }); return timers.length; },
    IntersectionObserver: class {
      constructor(cb, opcoes) { this.cb = cb; this.margem = parseInt(opcoes.rootMargin, 10); this.alvos = new Map(); observadores.push(this); }
      observe(alvo) { this.alvos.set(alvo, null); }
      unobserve(alvo) { this.alvos.delete(alvo); }
      confere() {
        const mudou = [];
        this.alvos.forEach((antes, alvo) => {
          const c = alvo.getBoundingClientRect();
          const agora = alvo.isConnected && c.top < TELA + this.margem && c.bottom > -this.margem;
          if (agora !== antes) { this.alvos.set(alvo, agora); mudou.push({ target: alvo, isIntersecting: agora }); }
        });
        if (mudou.length) this.cb(mudou);
      }
    }
  };
  janela.window = janela;
  vm.createContext(janela);
  vm.runInContext(FONTE, janela);

  const grade = { children: [] };
  const pedidas = []; // cartões que saíram pra rede e ainda não voltaram, na ordem em que saíram
  const cartao = (n, { classe = "card-tile", imgs = [imagem(`/carta-${n}.webp`)] } = {}) => ({
    n, imgs: imgs.map((i) => Object.assign(i, { aoPedir: () => pedidas.push(n) })), isConnected: false,
    classList: { contains: (c) => c === classe },
    getBoundingClientRect() { const top = this.isConnected ? n * LINHA - janela.scrollY : 0; return { top, bottom: this.isConnected ? top + LINHA : 0 }; },
    querySelectorAll: (sel) => (sel.includes("data-fila-src")
      ? imgs.filter((i) => i.hasAttribute("data-fila-src"))
      : imgs.filter((i) => i.getAttribute("loading") === "lazy" && i.hasAttribute("src") && !i.classes.has("is-loaded") && !i.getAttribute("src").startsWith("data:")))
  });
  const poe = (cartoes) => { cartoes.forEach((c) => { c.isConnected = true; grade.children.push(c); }); };
  const m = {
    fila: janela.TCGFilaImagens, janela, grade, cartao, poe,
    lote: (de, ate) => Array.from({ length: ate - de }, (_, i) => cartao(de + i)),
    quadro: () => observadores.forEach((o) => o.confere()),
    rola(y) { janela.scrollY = y; m.quadro(); },
    passa(ms) {
      relogio += ms;
      timers.splice(0).forEach((t) => (t.em <= relogio ? t.fn() : timers.push(t)));
    },
    ve: () => pedidas.slice(),
    chega(n, ev = "load") {
      pedidas.splice(pedidas.indexOf(n), 1);
      grade.children.find((c) => c.n === n).imgs.forEach((i) => i.dispara(ev));
    }
  };
  return m;
}

// Lote novo já com a fila ligada: guarda fora da página, entra e passa um quadro.
function comLote(n = 60) {
  const m = monta();
  const cartoes = m.lote(0, n);
  m.fila.guarda({ children: cartoes });
  m.poe(cartoes);
  m.quadro();
  return { m, cartoes };
}

test("guarda o endereço do lote novo e devolve o srcset antes do src, sem o lazy", () => {
  const m = monta();
  const [c] = m.lote(0, 1);
  m.fila.guarda({ children: [c] });
  const [img] = c.imgs;
  assert.equal(img.getAttribute("src"), null);
  assert.equal(img.getAttribute("srcset"), null);
  assert.equal(img.getAttribute("data-fila-src"), "/carta-0.webp");

  m.poe([c]);
  img.ordem.length = 0;
  m.quadro();
  assert.equal(img.getAttribute("src"), "/carta-0.webp");
  assert.equal(img.getAttribute("srcset"), "/carta-0.webp 600w");
  assert.equal(img.getAttribute("loading"), "eager");
  assert.equal(img.getAttribute("data-fila-src"), null);
  assert.deepEqual(img.ordem, ["srcset", "src"]);
});

test("na primeira rolagem, só fica com o navegador o que ele já pode ter pedido", () => {
  const guardados = (rede) => {
    const m = monta({ rede });
    const cartoes = m.lote(0, 60);
    m.poe(cartoes);
    cartoes[40].imgs[0].classes.add("is-loaded");
    m.fila.guarda(m.grade);
    return cartoes.filter((c) => c.imgs[0].hasAttribute("data-fila-src")).map((c) => c.n);
  };
  // 800 de tela + 1.300 = até o cartão 5 (2.000 px). O lazy do Chrome olha 1.250.
  [undefined, "4g"].forEach((rede) => {
    assert.equal(guardados(rede)[0], 6);
    assert.ok(!guardados(rede).includes(40), "a que já apareceu não se mexe");
    assert.equal(guardados(rede).length, 53);
  });
  // De 3G pra baixo o Chrome olha 2.500: até o cartão 8 (3.200 px).
  ["3g", "slow-2g"].forEach((rede) => assert.equal(guardados(rede)[0], 9));
});

test("só mexe em imagem de carta que vai à rede", () => {
  const m = monta();
  const bandeira = imagem("data:image/svg+xml,x");
  const primeiraDobra = imagem("/dobra.webp", { loading: "eager" });
  const semSrcset = imagem("/simples.webp", { srcset: null });
  const carta = m.cartao(0, { imgs: [bandeira, primeiraDobra, semSrcset] });
  const outro = m.cartao(1, { classe: "sx-card" });
  assert.equal(m.fila.guarda({ children: [carta, outro] }), 5000, "devolve a folga do próximo lote");
  assert.equal(bandeira.getAttribute("src"), "data:image/svg+xml,x");
  assert.equal(primeiraDobra.getAttribute("src"), "/dobra.webp");
  assert.equal(outro.imgs[0].getAttribute("src"), "/carta-1.webp");
  assert.equal(semSrcset.getAttribute("src"), null);
  assert.equal(semSrcset.hasAttribute("data-fila-srcset"), false);
  // Grade de sets ou de artistas, grade vazia, página sem grade: nada muda, nem a folga.
  assert.equal(m.fila.guarda({ children: [outro] }), undefined);
  assert.equal(outro.imgs[0].getAttribute("src"), "/carta-1.webp");
  assert.equal(m.fila.guarda({ children: [] }), undefined);
  assert.equal(m.fila.guarda(null), undefined);
});

test("começa com quatro, a mais perto da tela primeiro", () => {
  const { m } = comLote();
  // No alcance (3.300 px) cabem os cartões 0 a 8. Com 12 de saída, um gesto só numa
  // internet ruim deixava a tela cinza por mais tempo que sem fila nenhuma.
  assert.deepEqual(m.ve(), [0, 1, 2, 3]);
  m.passa(200);
  m.chega(0);
  assert.deepEqual(m.ve(), [1, 2, 3, 4, 5], "chegou a tempo: sai a próxima, e mais uma");
});

test("a lista jogada longe pede primeiro o que está na tela, não o que passou voando", () => {
  const { m } = comLote(200);
  const antes = m.ve();
  // Voou até 40.100 px sem nenhuma imagem ter chegado: enche as vagas pelo caminho…
  for (let y = 1100; y <= 40100; y += 1000) m.rola(y);
  const noCaminho = m.ve();
  assert.equal(noCaminho.length, 4, "nunca mais que as vagas");
  // …e, parada, as vagas que abrem vão pra tela (cartões 100 a 102) e daí pra baixo.
  m.passa(1000);
  antes.forEach((n) => m.chega(n));
  assert.deepEqual(m.ve(), [100, 101, 102, 103]);
  assert.equal(m.grade.children[50].imgs[0].hasAttribute("data-fila-src"), true, "a que passou voando não foi pedida");
});

test("subindo, a vez é de quem está acima", () => {
  const { m } = comLote(200);
  const antes = m.ve();
  for (let y = 1100; y <= 40100; y += 1000) m.rola(y);
  const noCaminho = m.ve();
  m.rola(39700); // voltou uma fileira: na tela estão 99, 100 e 101
  m.passa(500);
  antes.slice(0, 3).forEach((n) => m.chega(n));
  assert.deepEqual(m.ve().filter((n) => !noCaminho.includes(n)), [99, 100, 101, 98, 97, 96], "a tela, e daí pra cima");
});

test("ninguém fica cinza pra sempre: sobrando vaga, a que ficou pra trás também sai", () => {
  const { m, cartoes } = comLote(30);
  for (let y = 1000; y <= 11200; y += 1000) m.rola(y);
  m.rola(11200);
  for (let i = 0; i < 200 && m.ve().length; i++) { m.passa(100); m.chega(m.ve()[0]); }
  const esperando = cartoes.filter((c) => c.imgs[0].hasAttribute("data-fila-src"));
  const noAlcance = esperando.filter((c) => c.getBoundingClientRect().bottom > -2500);
  assert.deepEqual(noAlcance.map((c) => c.n), []);
  // As de fora do alcance saem quando a pessoa volta.
  m.rola(0);
  for (let i = 0; i < 200 && m.ve().length; i++) { m.passa(100); m.chega(m.ve()[0]); }
  assert.equal(cartoes[0].imgs[0].hasAttribute("data-fila-src"), false);
});

test("a vaga volta no erro e no pedido que não responde", () => {
  const { m } = comLote(200);
  m.rola(4100); // sobra carta esperando
  assert.deepEqual(m.ve(), [0, 1, 2, 3]);
  m.passa(500);
  m.chega(0, "error");
  assert.equal(m.ve().length, 4, "o erro devolve a vaga e outra entra, sem abrir mais uma");
  const antes = m.ve();
  m.passa(19000);
  assert.deepEqual(m.ve(), antes, "imagem demorando segue dona da vaga");
  m.passa(1500); // 20 s sem resposta: devolve
  const novas = m.ve().filter((n) => !antes.includes(n));
  assert.ok(novas.length > 0, "a fila andou sem resposta");
  // A resposta que chega depois do prazo não devolve a vaga duas vezes.
  const total = m.ve().length;
  m.chega(antes[0]);
  assert.ok(m.ve().length <= total);
});

test("com internet boa abre mais vagas, com internet ruim fecha", () => {
  const vagasDepoisDe = (ms) => {
    const { m } = comLote(2000);
    // Tela que anda sempre um pouco: há carta esperando o tempo todo.
    for (let i = 1; i <= 60; i++) {
      m.rola(i * 3000);
      m.passa(ms);
      m.ve().slice(0, 4).forEach((n) => m.chega(n));
    }
    // Vagas em uso agora: o que saiu e não voltou, com a lista cheia de espera.
    m.rola(400000);
    return m.ve().length;
  };
  assert.equal(vagasDepoisDe(100), 24, "rápida: vai até 24");
  assert.equal(vagasDepoisDe(3000), 4, "lenta: não passa de 4");
});

test("a internet piorou no meio: fecha as vagas sem esperar as imagens chegarem", () => {
  const { m } = comLote(2000);
  for (let i = 1; i <= 60; i++) {
    m.rola(i * 3000);
    m.passa(100);
    m.ve().slice(0, 4).forEach((n) => m.chega(n));
  }
  m.rola(400000);
  assert.equal(m.ve().length, 24);
  m.passa(800); // nenhuma chegou a tempo
  // Das 24 que já saíram, as 20 primeiras chegam sem pôr ninguém no lugar.
  m.ve().slice(0, 20).forEach((n) => m.chega(n));
  assert.equal(m.ve().length, 4);
  m.chega(m.ve()[0]);
  assert.equal(m.ve().length, 4, "daí em diante, uma sai quando outra chega");
});

test("cartão tirado da grade não gasta vaga", () => {
  const { m, cartoes } = comLote(200);
  m.rola(1600);
  const antes = m.ve();
  // Filtro trocado antes da vez delas.
  cartoes.forEach((c) => { if (!antes.includes(c.n)) c.isConnected = false; });
  m.passa(500);
  m.chega(antes[0]);
  assert.deepEqual(m.ve(), antes.slice(1));
});

// ---- A ligação com o paginador ----------------------------------------------------

function comPaginador({ fila, folga } = {}) {
  const janela = { scroll: [] };
  const vigias = [];
  const injetados = [];
  const s = loadShared("window.__test = { createPager };", {
    antes(sandbox) {
      sandbox.addEventListener = (ev, fn) => { if (ev === "scroll") janela.scroll.push(fn); };
      sandbox.IntersectionObserver = function (cb, opcoes) { this.margem = opcoes && opcoes.rootMargin; this.ligado = false; this.observe = () => { this.ligado = true; }; this.disconnect = () => { this.ligado = false; }; vigias.push(this); this.cb = cb; };
      const el = () => ({ textContent: "", addEventListener() {}, remove() {}, setAttribute() {} });
      sandbox.document.createElement = (tag) => Object.assign(el(), { tag });
      sandbox.document.createDocumentFragment = () => ({ children: [], appendChild(n) { this.children.push(n); }, querySelectorAll: () => [] });
      sandbox.document.head = { appendChild(script) { injetados.push(script); } };
    }
  });
  const grade = { innerHTML: "", lotes: [], appendChild(f) { this.lotes.push(f.children.length); }, after() {} };
  vigias.length = 0; // os do resto do shared.js não interessam
  janela.scroll.length = 0;
  const pager = s.__test.createPager({ grid: grade, pageSize: 60 });
  pager.render(Array.from({ length: 200 }, (_, i) => i), (n) => ({ n }));
  const guardados = [];
  const rola = async () => {
    const espera = Promise.all(janela.scroll.map((fn) => fn()));
    injetados.forEach((script) => { if (fila) s.TCGFilaImagens = { guarda: (raiz) => { guardados.push(raiz); return folga; } }; (fila ? script.onload : script.onerror)(); });
    await espera;
  };
  // Só um vigia aceso por vez: dois pediriam o mesmo lote duas vezes.
  const ligados = () => vigias.filter((v) => v.ligado).map((v) => v.margem);
  const chegaNoFim = () => vigias.find((v) => v.ligado).cb([{ isIntersecting: true }]);
  return { grade, injetados, guardados, rola, ligados, chegaNoFim };
}

test("paginador: a fila só vem na primeira rolagem, e aí o lote entra bem antes", async () => {
  const p = comPaginador({ fila: true, folga: 5000 });
  assert.equal(p.injetados.length, 0, "nada a mais na abertura");
  assert.deepEqual(p.ligados(), ["400px"]);

  await p.rola();
  assert.deepEqual(p.injetados.map((x) => x.src), ["/src/fila-imagens.js"]);
  assert.equal(p.guardados[0], p.grade, "a grade que já estava na tela entra na fila");
  assert.deepEqual(p.ligados(), ["5000px"]);

  // O lote seguinte passa pela fila antes de entrar na página.
  p.chegaNoFim();
  assert.deepEqual(p.grade.lotes, [60, 60]);
  assert.equal(p.guardados[1].children.length, 60);
  assert.deepEqual(p.ligados(), ["5000px"]);
});

test("paginador: grade que não é de carta segue com a folga curta", async () => {
  const p = comPaginador({ fila: true, folga: undefined });
  await p.rola();
  assert.deepEqual(p.ligados(), ["400px"]);
  p.chegaNoFim();
  assert.deepEqual(p.ligados(), ["400px"]);
});

test("paginador: sem a fila, segue como sempre foi", async () => {
  const p = comPaginador({ fila: false });
  await p.rola();
  assert.deepEqual(p.ligados(), ["400px"]);
  p.chegaNoFim();
  assert.deepEqual(p.grade.lotes, [60, 60]);
  assert.deepEqual(p.ligados(), ["400px"]);
});
