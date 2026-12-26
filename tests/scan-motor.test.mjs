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

// Uma carta de frente no meio da moldura, com 260×363 num quadro de 420×560.
const GUIA = [70, 70, 280, 391], DE_FRENTE = [80, 84, 340, 84, 340, 447, 80, 447];
const mexe = (q, f) => q.map((v, i) => (i % 2 ? f(q[i - 1], v)[1] : f(v, q[i + 1])[0]));
const gira = (g) => (x, y) => { const a = (g * Math.PI) / 180, dx = x - 210, dy = y - 265; return [210 + dx * Math.cos(a) - dy * Math.sin(a), 265 + dx * Math.sin(a) + dy * Math.cos(a)]; };

test("a forma de uma carta: proporção, quase em pé, no tamanho e no lugar da moldura", () => {
  const f = (q) => M.formaDeCarta(q, GUIA);
  assert.equal(f(DE_FRENTE), true);
  assert.equal(f([...DE_FRENTE.slice(4), ...DE_FRENTE.slice(0, 4)]), true, "de ponta-cabeça");
  assert.equal(f(mexe(DE_FRENTE, gira(12))), true);
  assert.equal(f(mexe(DE_FRENTE, gira(30))), false, "torta demais");
  assert.equal(f([80, 84, 340, 84, 340, 344, 80, 344]), false, "quadrado");
  assert.equal(f(mexe(DE_FRENTE, (x, y) => [210 + (x - 210) * 0.45, 265 + (y - 265) * 0.45])), false, "pequena demais");
  assert.equal(f(mexe(DE_FRENTE, (x, y) => [x + 90, y])), false, "fora do meio");
  assert.equal(f([120, 84, 300, 84, 340, 447, 80, 447]), false, "muito mais estreita em cima");
  assert.equal(f([80, 84, 340, 84, 360, 447, 100, 447]), true, "um pouco de perspectiva");
  assert.equal(f([80, 84, 80, 84, 340, 447, 80, 447]), false, "lado de comprimento zero");
});

test("o contorno: três dos quatro lados onde a luz muda, com muita ou pouca luz", () => {
  // `some`: os lados (0 = em cima, em sentido horário) onde a carta tem a cor da mesa.
  const pinta = (luz, some = []) => {
    const r = sorteio(7), w = 420, h = 560, data = new Uint8ClampedArray(w * h * 4);
    const arte = Array.from({ length: 16 * 22 }, () => 130 + 190 * r());
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4) {
        const d = [y - 84, 340 - x, 447 - y, x - 80], perto = Math.min(...d), lado = d.indexOf(perto);
        const v = perto < 0 || (perto < 40 && some.includes(lado)) ? 90 : perto < 12 ? 225 : arte[Math.floor((y - 84) / 17) * 16 + Math.floor((x - 80) / 17)];
        data[i] = data[i + 1] = data[i + 2] = v * luz + r() * 6;
        data[i + 3] = 255;
      }
    }
    return { data, w, h };
  };
  for (const luz of [1, 0.25]) {
    const c = (some, q = DE_FRENTE) => M.contorno(pinta(luz, some), q, GUIA);
    assert.equal(c([]), true, `luz ${luz}`);
    assert.equal(c([], mexe(DE_FRENTE, (x, y) => [x + 5, y - 4])), true, `luz ${luz}: a rede erra um pouco os cantos`);
    assert.equal(c([2]), true, `luz ${luz}: a mão tapa um lado`);
    assert.equal(c([1, 2]), false, `luz ${luz}: dois lados sem borda não fazem uma carta`);
    assert.equal(c([0, 1, 2, 3]), false, `luz ${luz}: desenho sem borda nenhuma`);
  }
  assert.equal(M.contorno(pinta(1), mexe(DE_FRENTE, gira(30)), GUIA), false, "sem a forma, nem olha os lados");
  // Cantos fora da foto: não lê fora da imagem nem inventa borda.
  assert.equal(M.contorno({ data: new Uint8ClampedArray(420 * 560 * 4).fill(90), w: 420, h: 560 }, [-6, -8, 256, -8, 256, 355, -6, 355], [-10, -14, 280, 391]), false);
});

test("sem contorno, a certeza da rede só vale com a imagem oficial encaixando na foto", () => {
  // A folga larga dispensa a comparação das imagens. Na leitura que ninguém pediu e sem
  // contorno ela não dispensa, e só volta a valer se a comparação alinhou.
  assert.match(motorSrc, /provar: !!m\.auto && !tem,/, "no toque nada muda");
  assert.match(motorSrc, /aConferir\(u\.certo && !m\.tudo, u\.provar \? 0 : u\.folga, u\.achados, parecidas\)/);
  assert.match(motorSrc, /alinhou = pontos >= E\.PONTOS_CERTO;/);
  assert.match(motorSrc, /folga: u\.provar && !alinhou \? 0 : u\.folga,/);
  assert.match(scanSrc, /op: "le", auto, jogo: imgJogo,/);
  // Uma edição só, arte certa e folga de sobra: sem o que conferir, a não ser que falte provar.
  const uma = [{ jogo: "dbc", id: "a", mesma: true }];
  assert.equal(M.aConferir(true, 0.2, uma, []).quais.length, 0);
  assert.equal(M.aConferir(true, 0, uma, []).quais.length, 1);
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

// ── A conferência da edição (2026-12-25) ────────────────────────────────────
const plano = (x) => JSON.parse(JSON.stringify(x));
const ach = (id, mesma = true) => ({ jogo: "pokemon", id, mesma }), par = (id, sim) => ({ jogo: "pokemon", id, sim });
const ids = (r) => plano(r.quais).map((x) => x.id).join();

test("o que comparar de perto: as edições da carta certa, ou as primeiras em dúvida", () => {
  // Certa: as da leitura com a mesma arte mais as que só o índice conhece, sem repetir.
  const certa = M.aConferir(true, 0.1, [ach("a"), ach("b"), ach("x", false)], [par("a", 1), par("c", 0.7), par("d", 0.9), par("e", 0.5)]);
  assert.equal(ids(certa), "a,b,d,c");
  assert.equal(certa.sobra, false);
  // Em dúvida entram também as de outra arte, até oito.
  const duvida = M.aConferir(false, 0.01, Array.from({ length: 12 }, (_, i) => ach("n" + i, false)), [par("n0", 1), par("irma", 0.8)]);
  assert.equal(ids(duvida), "n0,n1,n2,n3,n4,n5,n6,n7,irma");
  // Uma edição só e folga de sobra: nada a baixar. Com folga curta, confere mesmo assim.
  assert.equal(ids(M.aConferir(true, 0.2, [ach("a")], [par("a", 1)])), "");
  assert.equal(ids(M.aConferir(true, 0.1, [ach("a")], [par("a", 1)])), "a");
  // Carta com edições demais: compara as mais parecidas e avisa que sobrou.
  const muitas = M.aConferir(true, 0.2, [ach("a")], Array.from({ length: 30 }, (_, i) => par("m" + i, 0.95 - i / 1000)));
  assert.equal(muitas.quais.length, 13);
  assert.equal(muitas.sobra, true);
});

const E = carrega(le("src/scan-edicao.js")).TCGScanEdicao;
test("a comparação das imagens vira resposta em cartas, e pergunta quando não dá pra saber", () => {
  // Duas imagens: a 0 ganhou da 1 por 0,3.
  const r = (x) => ({ pontos: [300, 200], cob: [0.9, 0.8], base: 0, grupo: [0, 1], i: 0, margem: 0.3, bate: 0.9, peso: 40, G: [[NaN, 0.3], [-0.3, NaN]], mesma: [true, false], ...x });
  const roda = (x) => plano(M.conclui(E, { r: r(), seguro: true, folga: 0.1, cartas: [{}, {}], de: [[0], [1]], parente: () => true, sobra: false, ...x }));
  const ok = roda({});
  assert.deepEqual([ok.diz, ok.outra, ok.nenhuma, ok.ordem.map((o) => [o.i, o.empate])], ["certo", false, false, [[0, true], [1, false]]]);
  // Duas cartas com o MESMO arquivo de imagem: empate, a pessoa escolhe.
  const divide = { cartas: [{}, {}, {}], de: [[0, 2], [1]] };
  assert.equal(roda(divide).diz, "edicao");
  // A chinesa que usa a imagem da inglesa sai do empate se o texto da foto bate, e vai
  // pro fim da fila; se não bate, continua valendo a pergunta.
  const chinesa = { cartas: [{ emprestada: true }, {}, {}], de: [[0, 2], [1]] }, sem = roda(chinesa);
  assert.deepEqual([sem.diz, sem.ordem.map((o) => [o.i, o.empate])], ["certo", [[2, true], [0, false], [1, false]]]);
  assert.equal(roda({ ...chinesa, r: r({ bate: 0.65 }) }).diz, "edicao");
  // Imagem que não veio: só importa se puder ser outra edição da escolhida.
  const faltou = { cartas: [{}, {}, {}], de: [[0], [1]] };
  assert.equal(roda(faltou).diz, "edicao");
  assert.equal(roda({ ...faltou, parente: (i) => i !== 2 }).diz, "certo");
  assert.equal(roda({ sobra: true }).diz, "edicao", "há edições que nem foram comparadas");
  // A escolhida não é a arte da 1ª da leitura: a tela ainda procura as edições dela.
  assert.equal(roda({ seguro: false, parente: (i, j) => j !== -1 }).outra, true);
  // Nada alinhou: sem ordem nenhuma, e a carta fica em dúvida.
  const nada = roda({ r: r({ base: -1, grupo: [], i: -1, G: [], mesma: [] }) });
  assert.deepEqual([nada.diz, nada.ordem, nada.outra], ["carta", [], false]);
});

// A loja usa a foto da comum na foil do mesmo set e, enquanto não tem a do carimbo, na
// promoção de lançamento.
const izo = (x) => ({ jogo: "onepiece", nome: "Izo", set: "OP16: The Time of Battle", setId: "OP16", numero: "OP16-002", ...x });
const lancamento = { set: "OP16: The Time of Battle Release Event Cards", setId: "OP16 RE" };

test("a versão da comum: foil do mesmo set e promoção de lançamento, com o mesmo número", () => {
  const versao = (a, b = {}) => M.versaoDa(izo(a), izo(b));
  assert.equal(versao({ nome: "Izo (Foil)" }), true);
  assert.equal(versao({ nome: "Izo [Curio Foil]" }), true);
  assert.equal(versao({}, { nome: "Izo (Foil)" }), false, "a comum não é versão da foil");
  assert.equal(versao({ nome: "Izo (Foil)" }, { nome: "Izo (Holo)" }), false, "duas especiais: nenhuma é a comum");
  assert.equal(versao({ nome: "Izo & Kiku" }), false, "outro nome que só começa igual");
  assert.equal(versao({}), false, "carta duplicada no catálogo segue sendo dúvida");
  assert.equal(versao(lancamento), true);
  assert.equal(versao({}, lancamento), false);
  assert.equal(versao({ set: "Great Legend Pre-Release Cards", setId: "BT-04_PR" }), true);
  assert.equal(versao(lancamento, { ...lancamento, setId: "OP18 RE" }), false, "duas promoções");
  // Reimpressão tem outro preço: segue perguntando.
  assert.equal(versao({ set: "OP16: The Time of Battle (2nd Edition)", setId: "OP16-2E" }), false);
  assert.equal(versao({ ...lancamento, numero: "OP16-003" }), false, "outro número: quem separa é o leitor");
  assert.equal(versao({ nome: "Izo (Foil)", numero: "" }, { numero: "" }), false, "sem número não dá pra saber que é a mesma");
  assert.equal(versao({ ...lancamento, jogo: "digimon" }), false);
  assert.equal(M.versaoDa({}, {}), false);
});

test("entre a comum e a versão dela vale a comum, e a outra fica logo atrás", () => {
  // A imagem 0 é das duas; a 1 é de outra edição, que perdeu por 0,3.
  const r = (x) => ({ pontos: [300, 200], cob: [0.9, 0.8], base: 0, grupo: [0, 1], i: 0, margem: 0.3, bate: 0.9, peso: 40, G: [[NaN, 0.3], [-0.3, NaN]], mesma: [true, false], ...x });
  const roda = (cartas, de, x) => plano(M.conclui(E, { r: r(), seguro: true, folga: 0.1, cartas, de, parente: () => true, sobra: false, ...x }));
  const outra = izo({ set: "Premium Booster", setId: "PRB" }), quem = (f) => f.ordem.map((o) => [o.i, o.empate, !!o.versao]);
  const f = roda([izo(lancamento), izo(), outra], [[0, 1], [2]]);
  assert.deepEqual([f.diz, quem(f)], ["certo", [[1, true, false], [0, false, true], [2, false, false]]]);
  // Arquivos diferentes com a mesma imagem: idem, e a vantagem é sobre a terceira.
  const tres = (x) => r({ grupo: [0, 1, 2], margem: 0, G: [[NaN, 0, 0.4], [0, NaN, 0.4], [-0.4, -0.4, NaN]], mesma: [true, true, false], ...x });
  const g = roda([izo(lancamento), izo(), outra], [[0], [1], [2]], { r: tres() });
  assert.deepEqual([g.diz, quem(g)], ["certo", [[1, true, false], [0, false, true], [2, false, false]]]);
  // Só as duas no páreo: não sobra rival nenhum.
  assert.equal(roda([izo({ nome: "Izo (Foil)" }), izo()], [[0], [1]], { r: r({ margem: 0, G: [[NaN, 0], [0, NaN]], mesma: [true, true] }) }).diz, "certo");
  // A imagem da promoção tem o carimbo e a foto não resolveu: quem decide é a pessoa, e a
  // que a foto achou melhor fica na frente.
  const carimbo = roda([izo(lancamento), izo()], [[0], [1]], { r: r({ margem: 0.09, G: [[NaN, 0.09], [-0.09, NaN]] }) });
  assert.deepEqual([carimbo.diz, quem(carimbo)], ["edicao", [[0, true, false], [1, true, false]]]);
  // A versão que ganhou com folga fica com a resposta.
  const especial = roda([izo({ nome: "Izo (Alternate Art)" }), izo()], [[0], [1]]);
  assert.deepEqual([especial.diz, quem(especial)], ["certo", [[0, true, false], [1, false, false]]]);
  // Com reimpressão empatada, ou uma terceira perto demais, continua perguntando.
  const reimpressa = izo({ set: "OP16: The Time of Battle (2nd Edition)", setId: "OP16-2E" });
  assert.equal(roda([izo(), reimpressa], [[0, 1], []]).diz, "edicao");
  assert.equal(roda([izo(lancamento), izo(), outra], [[0], [1], [2]], { r: tres({ G: [[NaN, 0, 0.05], [0, NaN, 0.05], [-0.05, -0.05, NaN]] }) }).diz, "edicao");
  // A imagem da promoção não veio: pode ser a do carimbo, então não dá pra dizer.
  assert.equal(roda([izo(), outra, izo(lancamento)], [[0], [1]]).diz, "edicao");
});

test("o número lido vale pra comum: a versão dela tem o mesmo", () => {
  const o = (i, atras, x) => ({ i, atras, fora: false, empate: false, disputa: true, ...x });
  const fim = { diz: "edicao", ordem: [o(1, 0, { empate: true }), o(0, 0, { versao: true }), o(2, 0.02, { empate: true })], soltas: [] };
  assert.deepEqual(plano(M.comONumero(E, { fim, lidas: [0, 1], sobra: false })), { diz: "certo", quais: [1] });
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

test("conferida de perto, vale o que a comparação disse, e não a nota da rede", () => {
  const duvida = { estado: "duvida", nota: 0.5 }, certo = { estado: "certo", nota: 0.9 };
  const l = (a, b) => [{ ...carta("en", "en", 0.7), empate: a }, { ...carta("pt", "pt", 0.9), empate: b }];
  // A rede tinha dúvida e a comparação confirmou: entra sem pergunta, na ordem dela.
  const sim = S.resultadoDaImagem(duvida, l(true, false), "pt", { diz: "certo" });
  assert.deepEqual([sim.estado, sim.foto.claro, sim.achados[0].card.id], ["certo", true, "en"]);
  // Empate de verdade entre as edições: o idioma preferido na frente, e pergunta.
  const qual = S.resultadoDaImagem(certo, l(true, true), "pt", { diz: "edicao" });
  assert.deepEqual([qual.estado, qual.foto.claro, qual.achados[0].card.id], ["certo", false, "pt"]);
  // Preferida que perdeu com folga não sobe, mesmo com a nota da rede maior.
  assert.equal(S.resultadoDaImagem(certo, l(true, false), "pt", { diz: "edicao" }).achados[0].card.id, "en");
  // A rede estava segura, mas a foto não é aquela carta.
  assert.equal(S.resultadoDaImagem(certo, l(true, false), "pt", { diz: "carta" }).estado, "duvida");
});

test("endereços da comparação: 450 px do espelho, a origem de reserva, e a imagem emprestada", () => {
  const card = (language, url) => ({ language, url });
  const c = carrega(scanSrc, {
    URL, SLEEVU: { imgMirror450: ["assets.tcgdex.net"] }, location: { href: "https://sleevu.app/explore", origin: "https://sleevu.app", search: "" },
    TCGShared: {
      t: (k) => k, escapeHtml: String, escapeAttribute: String, cardImageSources: (x) => ({ url: x.url }),
      cardImgChain: (u) => { const h = /^https:\/\/([^/]+)(\/.*)/.exec(u); return h && h[1] !== "novo.exemplo" ? { src: `https://img.sleevu.app/${h[1]}${h[2]}@1000.g2.webp`, chain: [u, "https://outra/versao.png"] } : { src: u, chain: [] }; }
    }
  }).TCGScan;
  const en = "https://assets.tcgdex.net/en/sv/sv01/001/high.png", tcg = "https://tcgplayer-cdn.tcgplayer.com/product/1_in_1000x1000.jpg";
  assert.deepEqual(plano(c.urlsDaEdicao(card("en", en))), ["https://img.sleevu.app/assets.tcgdex.net/en/sv/sv01/001/high.png@450.g2.webp?sx=1", en + "?sx=1"]);
  assert.match(c.urlsDaEdicao(card("en", tcg))[0], /@600\.g2\.webp\?sx=1$/, "host sem a de 450 completa: a de 600");
  assert.deepEqual(plano(c.urlsDaEdicao(card("en", "https://novo.exemplo/a.png"))), ["https://novo.exemplo/a.png?sx=1"]);
  assert.deepEqual(plano(c.urlsDaEdicao(card("en", "/data/imagens/x.webp"))), ["https://sleevu.app/data/imagens/x.webp?sx=1"], "o worker não resolve caminho relativo");
  assert.deepEqual(plano(c.urlsDaEdicao(card("en", ""))), []);
  const casos = [["zh-cn", en, true], ["ja", en, true], ["pt", en, false], ["en", en, false], ["zh-tw", en.replace("/en/", "/zh-tw/"), false], ["zh-cn", tcg, true], ["ja", tcg, false], [undefined, tcg, false]];
  casos.forEach(([l, u, r]) => assert.equal(c.imagemEmprestada(card(l, u)), r, `${l} ${u}`));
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
  assert.match(motorSrc, /try \{ importScripts\("\/src\/scan-edicao\.js"\); \} catch/, "sem a conferência, a leitura segue valendo");
  // Citação nos dois sentidos seria referência circular pro hash-assets.
  assert.doesNotMatch(le("src/scan-edicao.js"), /src\/scan/);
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
