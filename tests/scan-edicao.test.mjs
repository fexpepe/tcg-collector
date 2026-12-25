// A EDIÇÃO da carta pela imagem (src/scan-edicao.js), 2026-12-25. O acerto é medido com
// fotos reais fora do CI (docs/PLANO-SCANNER-2.md). Aqui, cartas de mentira desenhadas
// na hora provam o caminho inteiro (achar os pontos, endireitar, comparar só onde as
// edições diferem) e, principalmente, quando ele NÃO pode responder sozinho.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const le = (f) => readFileSync(join(raiz, f), "utf8").replace(/\r\n/g, "\n");
const c = vm.createContext({ performance });
vm.runInContext(le("src/scan-motor.js"), c);
vm.runInContext(le("src/scan-edicao.js"), c);
const E = c.TCGScanEdicao, M = c.TCGScanMotor;

// ── Cartas de mentira ───────────────────────────────────────────────────────
const LARG = 450, ALT = 630;
const sorteio = (s) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
function caixa(im, x0, y0, x1, y1, v) { for (let y = Math.max(0, y0 | 0); y < Math.min(im.h, y1); y++) for (let x = Math.max(0, x0 | 0); x < Math.min(im.w, x1); x++) im.g[y * im.w + x] = v; }
// `arte`: a metade de cima. `texto`: letras (blocos miúdos) da metade de baixo. `sample`:
// a marca atravessada no meio, que a carta impressa não tem.
function carta({ arte, texto, linhas = 9, sample = false, numero = 1 }) {
  const im = { g: new Uint8Array(LARG * ALT).fill(205), w: LARG, h: ALT };
  let r = sorteio(arte);
  for (let i = 0; i < 260; i++) { const x = 20 + r() * 390, y = 50 + r() * 260; caixa(im, x, y, x + 6 + r() * 40, y + 6 + r() * 34, 20 + r() * 220); }
  r = sorteio(9); // a moldura do jogo, igual em toda carta
  for (let i = 0; i < 40; i++) { const x = r() * LARG, y = r() < 0.5 ? r() * 40 : 600 + r() * 28; caixa(im, x, y, x + 5 + r() * 14, y + 4 + r() * 8, 40 + r() * 80); }
  const letras = (s, x0, y0, n) => { const q = sorteio(s); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const x = x0 + i * 11 + q() * 7, y = y0 + q() * 11; caixa(im, x, y, x + 2 + q() * 5, y + 2 + q() * 4, 25); } };
  for (let l = 0; l < linhas; l++) letras(texto * 100 + l, 34, 340 + l * 24, 34);
  letras(7000 + numero, 34, 574, 9);
  if (sample) for (let i = 0; i < 7; i++) { caixa(im, 40 + i * 54, 275, 74 + i * 54, 285, 250); caixa(im, 40 + i * 54, 275, 50 + i * 54, 335, 250); caixa(im, 64 + i * 54, 300, 74 + i * 54, 335, 250); }
  return im;
}
// A carta fotografada: torta, sobre a mesa, com luz de lado e ruído. `quad`: os cantos
// como a rede os acha, com uns px de erro.
function fotografa(im, { quad = [92, 80, 590, 104, 604, 800, 70, 790], w = 700, h = 900, luz = 0.35, ruido = 14 } = {}) {
  const g = new Uint8Array(w * h), H = M.perspectiva(quad), r = sorteio(77);
  // Destino -> origem: a inversa da matriz que leva o quadrado unitário aos cantos.
  const I = E.inversa([H[0], H[1], H[2], H[3], H[4], H[5], H[6], H[7], 1]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = I[6] * x + I[7] * y + I[8], u = ((I[0] * x + I[1] * y + I[2]) / z) * im.w, v = ((I[3] * x + I[4] * y + I[5]) / z) * im.h;
    let c = 70 + ((x * 7 + y * 3) % 23);
    if (u >= 0 && v >= 0 && u < im.w - 1 && v < im.h - 1) {
      const a = u | 0, b = v | 0, fx = u - a, fy = v - b, o = b * im.w + a;
      c = (im.g[o] * (1 - fx) + im.g[o + 1] * fx) * (1 - fy) + (im.g[o + im.w] * (1 - fx) + im.g[o + im.w + 1] * fx) * fy;
      c = c * (1 - luz * (x / w)) + 12;
    }
    g[y * w + x] = Math.max(0, Math.min(255, c + (r() - 0.5) * ruido));
  }
  return { im: { g, w, h }, quad: quad.map((v, i) => v + [3, -2, -3, 2, 2, 3, -2, -2][i]) };
}
const prontas = new Map();
const prepara = (cartas) => cartas.map((x) => { const k = JSON.stringify(x); if (!prontas.has(k)) prontas.set(k, E.preparaRef(carta(x))); return prontas.get(k); });
const olha = (x, cartas, certa = 0, opcoes) => {
  const f = fotografa(carta(x), opcoes), r = E.confere(E.preparaFoto(f.im, f.quad, M.perspectiva), prepara(cartas), certa, new Map());
  return { r, diz: E.decide(r, certa !== null, 0.1) };
};
const EN = { arte: 1, texto: 1 }, PT = { arte: 1, texto: 2 }, JA = { arte: 1, texto: 3 };

test("a edição certa ganha pelo texto, esteja em que lugar da lista estiver", () => {
  for (const [x, i] of [[EN, 0], [PT, 1], [JA, 2]]) {
    const { r, diz } = olha(x, [EN, PT, JA]);
    assert.equal(diz, "certo");
    assert.equal(r.i, i);
    assert.equal(r.grupo.length, 3, "as três são a mesma arte");
    assert.ok(r.margem >= E.MARGEM_EDICAO && r.bate >= E.BATE_CERTO, `margem ${r.margem} bate ${r.bate}`);
  }
});

test("sem a edição certa entre as comparadas, o texto não bate com nenhuma e não há certeza", () => {
  const { r, diz } = olha(JA, [EN, PT]);
  assert.ok(E.nenhuma(r), `bate ${r.bate}`);
  assert.notEqual(diz, "certo");
});

test("duas imagens iguais empatam: a carta é aquela, a edição fica pra pessoa", () => {
  const { r, diz } = olha(EN, [EN, EN]);
  assert.equal(diz, "edicao");
  assert.ok(Math.abs(r.margem) < 0.02);
});

test("carta de outra arte não se confirma, mesmo com a moldura do jogo igual", () => {
  const { r, diz } = olha({ arte: 5, texto: 50 }, [EN, PT], null);
  assert.equal(diz, "carta");
  assert.ok(r.base < 0 || r.pontos[r.base] < E.PONTOS_CERTO || Math.max(...r.cob) < E.COBERTURA_CERTA);
});

test("a marca SAMPLE da imagem oficial não vota: a carta impressa não tem marca nenhuma", () => {
  // A certa é a de marca; a outra, limpa, "parece mais" com a foto na faixa do meio.
  const certa = { arte: 1, texto: 1, numero: 1 }, limpa = { arte: 1, texto: 1, numero: 2 };
  const [a, b] = prepara([{ ...certa, sample: true }, limpa]).map((x) => E.mede(x.g));
  const d = E.diferencas(a, b);
  assert.equal(d.marca, true);
  assert.ok(d.ks.length > 0, "o número continua votando");
  const f = fotografa(carta(certa)), r = E.confere(E.preparaFoto(f.im, f.quad, M.perspectiva), prepara([{ ...certa, sample: true }, limpa]), 0, new Map());
  assert.equal(r.i, 0);
});

test("sabe quando duas imagens oficiais são a mesma, e o carimbo sobre fundo liso conta", () => {
  // Fundo liso com um desenho em cima; o ruído imita a mesma foto comprimida outra vez.
  const im = ({ ruido = 0, carimbo = false }) => {
    const x = { g: new Uint8Array(E.W * E.H).fill(200), w: E.W, h: E.H }, s = sorteio(3);
    for (let k = 0; k < 90; k++) { const a = 40 + s() * 440, b = 40 + s() * 180; caixa(x, a, b, a + 14, b + 14, s() * 120); }
    if (carimbo) for (let k = 0; k < 8; k++) caixa(x, 200 + k * 16, 600, 208 + k * 16, 618, 90);
    for (let p = 0; ruido && p < x.g.length; p++) x.g[p] += (s() - 0.5) * ruido;
    return E.mede(x.g);
  };
  const comum = im({}), d = E.diferencas(comum, im({ carimbo: true }));
  assert.equal(E.diferencas(comum, comum).mesma, true);
  assert.equal(E.diferencas(comum, im({ ruido: 8 })).mesma, true);
  assert.deepEqual([d.ks.length, d.marca, d.mesma], [0, false, false], "o carimbo não vota, mas a imagem é outra");
  // E a conferência diz, pra cada edição, se a imagem dela é a da escolhida.
  const { r } = olha(EN, [EN, PT, { ...EN }], 0);
  assert.deepEqual(Array.from(r.mesma), [true, false, true]);
});

test("com o motor seguro, imagem de fora da arte dele só ganha com folga", () => {
  // A 0 é a da rede; a foto é da 1, que nem se alinha com ela (moldura e arte outras).
  const { r } = olha({ arte: 5, texto: 50 }, [EN, { arte: 5, texto: 50 }], 0);
  assert.equal(r.i, 1);
});

test("decide: pontos, cobertura e margem, e quando vale o que a rede disse", () => {
  const r = (x) => ({ pontos: [200], cob: [0.8], base: 0, grupo: [0], i: 0, margem: 0.2, bate: 0.9, peso: 40, ...x });
  assert.equal(E.decide(r(), true, 0.1), "certo");
  assert.equal(E.decide(r({ margem: 0.05 }), true, 0.1), "edicao");
  assert.equal(E.decide(r({ bate: 0.4 }), true, 0.1), "edicao", "o texto não é o de nenhuma");
  assert.equal(E.decide(r({ bate: 0.4, peso: 3 }), true, 0.1), "certo", "só o carimbo difere: não há texto pra medir");
  for (const fraca of [{ pontos: [20] }, { cob: [0.2] }, { base: -1, grupo: [], i: -1 }]) {
    assert.equal(E.decide(r(fraca), true, 0.1), "carta");
    assert.equal(E.decide(r(fraca), true, 0.2), "fica", "folga de sobra: a rede não errou nenhuma assim");
    assert.equal(E.decide(r(fraca), false, 0.2), "carta");
  }
});

test("a conta das edições fica guardada: o quadro seguinte da mesma carta não refaz", () => {
  const refs = prepara([EN, PT]), f = fotografa(carta(PT)), foto = E.preparaFoto(f.im, f.quad, M.perspectiva), memo = new Map();
  const a = E.confere(foto, refs, 0, memo), g = memo.get(a.base);
  assert.ok(g && g.difs.size === 1);
  const b = E.confere(foto, refs, 0, memo);
  assert.equal(memo.get(b.base), g);
  assert.deepEqual([b.i, b.margem], [a.i, a.margem]);
});

test("carta deitada: a imagem oficial gira como no índice, um quarto de volta no sentido horário", () => {
  const im = { g: Uint8Array.from([1, 2, 3, 4, 5, 6]), w: 3, h: 2 }, d = E.deitada(im);
  assert.deepEqual([d.w, d.h, ...d.g], [2, 3, 4, 1, 5, 2, 6, 3]);
});
