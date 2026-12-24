// Motor do scanner pela IMAGEM (src/scan-motor.js) e a ligação dele com a tela
// (src/scan.js), 2026-12-23. A rede em si é medida com fotos reais fora do CI
// (docs/PLANO-SCANNER-2.md); aqui ficam as contas em volta dela, onde um sinal
// trocado passa calado: a geometria do recorte, a nota do índice inteiro e a do
// compacto, a folga que separa "é esta" de "confira", os trechos que o worker pede ao
// servidor e o que a tela faz com a resposta.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import * as indice from "../scripts/lib/scan-indice.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const le = (f) => readFileSync(join(raiz, f), "utf8").replace(/\r\n/g, "\n");
const motorSrc = le("src/scan-motor.js"), scanSrc = le("src/scan.js");
function carrega(src, extra) {
  const c = Object.assign({ console, location: { origin: "https://sleevu.app", search: "" }, document: { querySelector: () => null, getElementById: () => null } }, extra);
  c.window = c;
  vm.createContext(c);
  vm.runInContext(src, c);
  return c;
}
const M = carrega(motorSrc).TCGScanMotor;
const S = carrega(scanSrc, { TCGShared: { t: (k) => k, escapeHtml: String, escapeAttribute: String } }).TCGScan;
const perto = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

// Impressões de mentira, com semente fixa: vetores soltos, sem relação entre si.
function sorteio(semente) { let s = semente; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 - 0.5; }; }
const vetor = (semente) => { const r = sorteio(semente), v = new Float32Array(M.DIM); let q = 0; for (let i = 0; i < M.DIM; i++) { v[i] = r(); q += v[i] * v[i]; } q = Math.sqrt(q); return v.map((x) => x / q); };
const linhas = [11, 22, 33, 44, 55].map((s) => indice.paraInt8(vetor(s)));
const inteiro = new Int8Array(linhas.length * M.DIM);
linhas.forEach((l, i) => inteiro.set(l, i * M.DIM));

test("as constantes do motor são as do índice: mesma entrada, mesmo tamanho de impressão", () => {
  assert.equal(M.LARG, indice.LARGURA);
  assert.equal(M.ALT, indice.ALTURA);
  assert.equal(M.DIM, indice.DIM);
  const lote = new Float32Array(3 * M.LARG * M.ALT), rgb = new Uint8Array(3 * M.LARG * M.ALT);
  const rgba = new Uint8ClampedArray(4 * M.LARG * M.ALT);
  for (let i = 0; i < M.LARG * M.ALT; i++) { rgb.set([200, 90, 30], i * 3); rgba.set([200, 90, 30, 255], i * 4); }
  indice.poeNoLote(lote, 0, rgb);
  const daFoto = new Float32Array(3 * M.LARG * M.ALT);
  M.recorta({ data: rgba, w: M.LARG, h: M.ALT }, [0, 0, M.LARG, 0, M.LARG, M.ALT, 0, M.ALT], daFoto, 0, false);
  for (const i of [0, 777, M.LARG * M.ALT, 2 * M.LARG * M.ALT + 5]) perto(daFoto[i], lote[i], 1e-5);
});

test("a perspectiva leva os cantos do quadrado aos quatro pontos, inclusive torta", () => {
  const q = [10, 20, 110, 5, 130, 160, -4, 150], H = M.perspectiva(q);
  [[0, 0, 0], [1, 0, 1], [1, 1, 2], [0, 1, 3]].forEach(([u, v, k]) => {
    const p = M.ponto(H, u, v);
    perto(p[0], q[k * 2], 1e-6);
    perto(p[1], q[k * 2 + 1], 1e-6);
  });
  // A rede fala de -1 a 1: os cantos da própria área voltam nela mesma.
  M.cantosDaRede([-1, -1, 1, -1, 1, 1, -1, 1], q).forEach((v, i) => perto(v, q[i], 1e-6));
});

test("a segunda olhada devolve um retângulo de pé, na proporção de carta, em volta do achado", () => {
  const q = M.voltaDoQuad([100, 100, 200, 100, 200, 180, 100, 180], 1.35); // altura cortada
  perto(q[2] - q[0], 135, 1e-6);
  perto((q[5] - q[3]) / (q[2] - q[0]), 1.4, 1e-6);
  perto((q[0] + q[2]) / 2, 150, 1e-6);
  perto((q[1] + q[5]) / 2, 140, 1e-6);
});

test("o recorte põe a carta de pé e, junto, de ponta-cabeça", () => {
  // Metade de cima vermelha, metade de baixo azul, com a carta no meio do quadro.
  const w = 300, h = 400, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(y < 200 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * w + x) * 4);
  const n = M.LARG * M.ALT, lote = new Float32Array(2 * 3 * n), alto = 10 * M.LARG + 80, baixo = 213 * M.LARG + 80;
  M.recorta({ data: d, w, h }, M.quadDaGuia([70, 88, 160, 224], 1), lote, 0, true);
  const vermelho = (i, o) => lote[o * 3 * n + i] > lote[o * 3 * n + 2 * n + i];
  assert.equal(vermelho(alto, 0), true);
  assert.equal(vermelho(baixo, 0), false);
  assert.equal(vermelho(alto, 1), false);
  assert.equal(vermelho(baixo, 1), true);
});

test("carta encostada na beira da foto repete a borda, sem ler fora da imagem", () => {
  const d = new Uint8ClampedArray(20 * 20 * 4).fill(128), lote = new Float32Array(3 * M.LARG * M.ALT);
  M.recorta({ data: d, w: 20, h: 20 }, [-30, -30, 60, -30, 60, 60, -30, 60], lote, 0, false);
  assert.ok(lote.every(Number.isFinite));
  perto(lote[0], lote[M.LARG * M.ALT - 1], 1e-5);
});

test("índice inteiro: a carta da foto fica em 1º, com nota perto de 1", () => {
  const notas = M.notasInteiro(vetor(33), inteiro, 5);
  assert.equal(M.maiores(5, (i) => notas[i], 2)[0], 2);
  assert.ok(notas[2] > 0.99, String(notas[2]));
  assert.ok(notas[0] < 0.5);
});

test("índice compacto: a tabela por byte dá a mesma conta feita número por número", () => {
  const bits = new Uint8Array(5 * 32);
  linhas.forEach((l, i) => bits.set(indice.paraBits(l), i * 32));
  const v = vetor(22), notas = M.notasCompacto(v, bits, 5);
  linhas.forEach((l, i) => { let s = 0; for (let j = 0; j < M.DIM; j++) s += l[j] > 0 ? v[j] : -v[j]; perto(notas[i], s / 16, 1e-4); });
  assert.equal(M.maiores(5, (i) => notas[i], 1)[0], 1);
});

test("a nota da carta é a média das três melhores entre os recortes, sem contar os que faltam", () => {
  const A = M.acumulador(1);
  A.soma([0.9]); perto(A.nota(0), 0.9, 1e-6);
  A.soma([0.5]); perto(A.nota(0), 0.7, 1e-6);
  A.soma([0.1]); A.soma([0.7]);
  perto(A.nota(0), (0.9 + 0.7 + 0.5) / 3, 1e-6);
});

test("maiores: em ordem, sem repetir, e aguenta lista menor que o corte", () => {
  const v = [3, 9, 1, 9, 7];
  assert.deepEqual(Array.from(M.maiores(5, (i) => v[i], 3)), [1, 3, 4]);
  assert.deepEqual(Array.from(M.maiores(2, (i) => v[i], 10)), [1, 0]);
});

test("folga: a reimpressão da mesma arte não é rival, é versão", () => {
  const quase = linhas[0].slice(); quase[0] = -quase[0]; // a mesma arte noutro set
  const f = M.folgaDe([{ nota: 0.8, linha: linhas[0] }, { nota: 0.79, linha: quase }, { nota: 0.5, linha: linhas[1] }]);
  perto(f.folga, 0.3, 1e-9);
  assert.deepEqual(Array.from(f.mesma), [true, true, false]);
  // Sem os números cheios não dá pra saber: a 2ª conta como rival.
  perto(M.folgaDe([{ nota: 0.8, linha: null }, { nota: 0.79, linha: null }]).folga, 0.01, 1e-9);
  assert.equal(M.folgaDe([]).folga, 0);
});

test("veredito: folga responde; nota fraca pede folga de sobra; sem as duas não há carta", () => {
  assert.equal(M.veredito(0.8, 0.05, false), "certo");
  assert.equal(M.veredito(0.8, 0.04, false), "duvida");
  assert.equal(M.veredito(0.8, 0.055, true), "duvida", "só com o compacto o corte é maior");
  assert.equal(M.veredito(0.43, 0.1, false), "duvida", "nota fraca com folga comum era onde o motor errava calado");
  assert.equal(M.veredito(0.4, 0.2, false), "certo");
  assert.equal(M.veredito(0.3, 0.02, false), "nada");
});

// Resumo publicado de mentira, no formato do scripts/scan-indice.mjs.
const atual = {
  jogos: {
    pokemon: { n: 21000, bin: "p.bin", ids: "p.json", bytes: 21000 * 256 }, "pokemon-ja": { n: 100, bin: "pj.bin", ids: "pj.json", bytes: 100 * 256 },
    lorcana: { n: 3500, bin: "l.bin", ids: "l.json", bytes: 3500 * 256 }, naruto: { n: 10, bin: "n.bin", ids: "n.json", bytes: 2560 }, narutocg: { n: 2, bin: "nc.bin", ids: "nc.json", bytes: 512 }
  },
  todos: { n: 1000, bin: "todos.bin", grupos: [["pokemon", 600, "p.json"], ["pokemon-ja", 90, "pj.json"], ["lorcana", 300, "l.json"], ["naruto", 8, "n.json"], ["narutocg", 2, "nc.json"]] }
};

test("os grupos de um jogo são ele e os idiomas dele, não o jogo de nome parecido", () => {
  assert.deepEqual(Array.from(M.gruposDoJogo(atual, "pokemon")), ["pokemon", "pokemon-ja"]);
  assert.deepEqual(Array.from(M.gruposDoJogo(atual, "naruto")), ["naruto"]);
  assert.equal(M.jogoDoGrupo("pokemon-ja"), "pokemon");
});

test("o pedaço de um grupo no compacto de todos: posições primeiro, sinais depois", () => {
  const t = M.trechosDoCompacto(atual.todos, "pokemon-ja");
  assert.deepEqual(JSON.parse(JSON.stringify(t)), { n: 90, ids: "pj.json", pos: [2400, 2760], bits: [4000 + 600 * 32, 4000 + 690 * 32] });
  assert.equal(M.trechosDoCompacto(atual.todos, "xadrez"), null);
});

test("o pedaço do compacto bate com o que o job do índice grava", () => {
  // Dois grupos pequenos passam pelas funções do job; o que o worker recorta tem de ser
  // o segundo grupo, posição e sinais.
  const monta = (sementes, pre) => { const m = new Map(); sementes.forEach((s) => m.set(pre + s, indice.paraInt8(vetor(s)))); return indice.montaGrupo(m); };
  const a = monta([1, 2, 3], "a"), b = monta([7, 8], "b");
  const c = indice.montaCompacto([["a", "a.json", a.ids, a.bin], ["b", "b.json", b.ids, b.bin]]);
  const arquivo = Buffer.concat([Buffer.from(Uint32Array.from(c.linhas).buffer), c.bin]);
  const t = M.trechosDoCompacto({ n: c.linhas.length, grupos: c.grupos }, "b");
  const pos = new Uint32Array(new Uint8Array(arquivo.subarray(t.pos[0], t.pos[1])).buffer), bits = arquivo.subarray(t.bits[0], t.bits[1]);
  const notas = M.notasCompacto(vetor(8), bits, t.n), i = M.maiores(t.n, (k) => notas[k], 1)[0];
  assert.equal(b.ids[pos[i]], "b8");
});

test("plano: jogo pequeno desce inteiro; o grande, no compacto; todos, sempre no compacto", () => {
  const l = M.planoDoJogo(atual, "lorcana");
  assert.deepEqual([l.grupos.length, l.grupos[0].inteiro, l.bytes], [1, true, 3500 * 256]);
  const p = M.planoDoJogo(atual, "pokemon");
  assert.deepEqual([p.grupos.length, p.grupos.every((g) => !g.inteiro), p.bytes], [2, true, 690 * 36]);
  const t = M.planoDoJogo(atual, "");
  assert.deepEqual([t.grupos.length, t.grupos.some((g) => g.inteiro), t.cartas], [5, false, 1000]);
  assert.equal(M.planoDoJogo(atual, "xadrez").cartas, 0);
});

test("trechos: linhas vizinhas saem num pedido só, sem repetir", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(M.trechosDeLinhas([500, 3, 1, 3, 9, 40]))), [[1, 10], [40, 41], [500, 501]]);
  assert.deepEqual(Array.from(M.trechosDeLinhas([])), []);
});

// ── A tela ──────────────────────────────────────────────────────────────────
const carta = (id, language, nota, mesma = true) => ({ card: { id, language, number: "95" }, game: "pokemon", nota, mesma });

test("empate entre versões da mesma arte: vale o idioma preferido, nunca uma bem mais parecida", () => {
  const l = [carta("en", "en", 0.9), carta("pt", "pt", 0.88), carta("ja", "ja", 0.7)];
  assert.deepEqual(Array.from(S.idiomaNaFrente(l, "pt"), (h) => h.card.id), ["pt", "en", "ja"]);
  assert.deepEqual(Array.from(S.idiomaNaFrente(l, "ja"), (h) => h.card.id), ["en", "pt", "ja"], "a japonesa ficou longe demais");
  assert.deepEqual(Array.from(S.idiomaNaFrente([carta("a", undefined, 0.9), carta("b", "pt", 0.89, false)], "pt"), (h) => h.card.id), ["a", "b"], "outra arte não entra no empate");
});

test("resultado: certa sem rival entra direto; com versão empatada fica pra conferir; sem folga é dúvida", () => {
  const r = { estado: "certo", nota: 0.9 };
  const uma = S.resultadoDaImagem(r, [carta("en", "en", 0.9)], "pt");
  assert.deepEqual([uma.estado, uma.foto.claro, uma.codigo, uma.imagem], ["certo", true, "95", true]);
  const duas = S.resultadoDaImagem(r, [carta("en", "en", 0.9), carta("pt", "pt", 0.89)], "pt");
  assert.deepEqual([duas.estado, duas.foto.claro, duas.achados[0].card.id], ["certo", false, "pt"]);
  const longe = S.resultadoDaImagem(r, [carta("en", "en", 0.9), carta("pt", "pt", 0.8)], "pt");
  assert.deepEqual([longe.foto.claro, longe.achados[0].card.id], [true, "en"]);
  const duvida = S.resultadoDaImagem({ estado: "duvida", nota: 0.5 }, [carta("en", "en", 0.5), carta("pt", "pt", 0.49)], "pt");
  assert.deepEqual([duvida.estado, duvida.codigo, duvida.achados[0].card.id], ["duvida", "", "en"]);
  assert.equal(S.resultadoDaImagem(r, [], "pt").estado, "nada");
  // A carta certa saiu do catálogo e sobrou outra arte: não pode sair como certeza.
  assert.equal(S.resultadoDaImagem(r, [carta("x", "en", 0.4, false)], "pt").estado, "duvida");
});

test("o que mostrar: certa = as versões dela; dúvida = as mais parecidas, de qualquer arte", () => {
  const a = [carta("1", "en", 0.9), carta("2", "en", 0.8, false), carta("3", "pt", 0.7)];
  assert.deepEqual(Array.from(S.quaisDaImagem({ estado: "certo", achados: a }), (h) => h.card.id), ["1", "3"]);
  assert.equal(S.quaisDaImagem({ estado: "duvida", achados: a }).length, 3);
});

test("a moldura do motor é a da tela, sem a folga que o leitor de código põe em volta", () => {
  const g = S.molduraDaImagem({ sx: 96, sy: 96, sw: 108, sh: 151.2 });
  [100, 101.6, 100, 140].forEach((v, i) => perto(g[i], v, 1e-6));
  // Galeria: supõe a carta com uns 3/4 da foto, centrada.
  const f = S.molduraDaImagem({ sx: 0, sy: 0, sw: 3000, sh: 4000, galeria: true });
  perto(f[0] + f[2] / 2, 1500, 1e-6);
  perto(f[2], 3000 / 1.35, 1e-6);
});

test("o motor da imagem é o padrão; ?scanimg=0 volta ao leitor de código e fica no aparelho", () => {
  const abre = (search, guardado, semSuporte) => {
    const o = { k: guardado };
    const c = carrega(scanSrc, Object.assign({
      TCGShared: { t: (k) => k, escapeHtml: String, escapeAttribute: String }, location: { origin: "https://sleevu.app", search },
      localStorage: { getItem: () => o.k ?? null, setItem: (k, v) => { o.k = v; } }
    }, semSuporte ? {} : { Worker: function () {}, DecompressionStream: function () {} }));
    return [c.TCGScan.imagemLigada(), o.k];
  };
  assert.deepEqual(abre("", undefined), [true, undefined]);
  assert.deepEqual(abre("?scanimg=0", undefined), [false, "0"]);
  assert.deepEqual(abre("", "0"), [false, "0"], "a escolha vale nas próximas aberturas");
  assert.deepEqual(abre("?x=1&scanimg=1", "0"), [true, "1"]);
  assert.deepEqual(abre("", undefined, true), [false, undefined], "navegador sem suporte segue no leitor de código");
});

test("fiação: o leitor de código de reserva e o cache fora do deploy", () => {
  assert.match(scanSrc, /function desistirDaImagem[\s\S]{0,700}ligarOcr\(\)/);
  assert.match(scanSrc, /new Worker\("\/src\/scan-motor\.js"\)/, "o hash-assets reescreve este caminho no deploy");
  const sw = le("sw.js"), cache = /const CACHE = "([^"]+)"/.exec(motorSrc)[1];
  assert.ok(sw.includes(`const SCAN_CACHE = "${cache}"`));
  assert.match(sw, /const CACHES = \[[^\]]*SCAN_CACHE\]/);
  assert.match(sw, /url\.pathname\.startsWith\("\/scan\/"\)[\s\S]{0,120}\) return;/);
});

test("o WASM do repositório tem o tamanho que o worker espera, na pasta que ele cita", () => {
  const pasta = /const VENDOR = "\/([^"]+)"/.exec(motorSrc)[1], bytes = Number(/const VENDOR_BYTES = (\d+)/.exec(motorSrc)[1]);
  assert.equal(readFileSync(join(raiz, pasta, "ort-wasm-simd-threaded.wasm.gz")).length, bytes);
  assert.ok(readFileSync(join(raiz, pasta, "ort.wasm.bundle.min.mjs")).length > 0);
});
