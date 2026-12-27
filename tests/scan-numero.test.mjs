// LER O NÚMERO QUANDO SÓ ELE MUDA (src/scan-numero.js e as pontas dele no src/scan-motor.js
// e no src/scan.js), 2026-12-25. O acerto é medido com fotos reais, fora do CI
// (docs/PLANO-SCANNER-2.md).
//
// O que se trava aqui:
//   - a leitura é entre números conhecidos, e na dúvida a resposta é nenhuma: número lido
//     errado põe na coleção uma carta que a pessoa não tem;
//   - "57" não sai de "157", de "574" nem do total do set;
//   - o caminho do pedaço da foto, da resolução da câmera até a tarja, sem andar um pixel;
//   - a rede publicada é a que o código espera, e lê.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { gunzipSync, inflateSync } from "node:zlib";
import vm from "node:vm";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const le = (f) => readFileSync(join(raiz, f), "utf8").replace(/\r\n/g, "\n");
const scanSrc = le("src/scan.js"), motorSrc = le("src/scan-motor.js");

// Um canvas de mentira, em cinza: o drawImage tira a média da área, como o do navegador
// quando reduz, e respeita que o meio do pixel 0 fica em 0,5.
function telaFalsa() {
  const c = { width: 0, height: 0 };
  c.getContext = () => ({
    drawImage(f, sx, sy, sw, sh, dx, dy, dw, dh) {
      c.g = new Float32Array(c.width * c.height);
      const n = Math.max(1, Math.ceil(sw / dw)), p = (x, y) => f.g[Math.max(0, Math.min(f.height - 1, y)) * f.width + Math.max(0, Math.min(f.width - 1, x))];
      for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
        let s = 0;
        for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
          const X = sx + ((x + (a + 0.5) / n) * sw) / dw - 0.5, Y = sy + ((y + (b + 0.5) / n) * sh) / dh - 0.5, i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j;
          s += (p(i, j) * (1 - u) + p(i + 1, j) * u) * (1 - v) + (p(i, j + 1) * (1 - u) + p(i + 1, j + 1) * u) * v;
        }
        c.g[(dy + y) * c.width + dx + x] = s / (n * n);
      }
    },
    getImageData: () => { const d = new Uint8ClampedArray(c.g.length * 4); c.g.forEach((v, i) => { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }); return { data: d }; }
  });
  return c;
}
const sandbox = { console, performance, document: { querySelector: () => null, getElementById: () => null, createElement: telaFalsa }, location: { origin: "https://sleevu.app", search: "" } };
sandbox.window = sandbox;
sandbox.TCGShared = { t: (k) => k, escapeHtml: String, escapeAttribute: String };
vm.createContext(sandbox);
["src/scan-motor.js", "src/scan-edicao.js", "src/scan-numero.js", "src/scan.js"].forEach((f) => vm.runInContext(le(f), sandbox));
const N = sandbox.TCGScanNumero, M = sandbox.TCGScanMotor, E = sandbox.TCGScanEdicao, S = sandbox.TCGScan;
const aqui = (x) => JSON.parse(JSON.stringify(x)); // os objetos do vm são de outro mundo

const LETRAS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ/-";
// A saída da rede pra tarjas que leem exatamente `textos`: cada letra numa coluna, a `passo`
// da anterior; espaço = buraco maior. Todo o resto perde de longe.
function saida(textos, passo = 5) {
  const T = 90, d = new Float32Array(textos.length * N.CLASSES * T).fill(-12);
  textos.forEach((x, i) => {
    const o = i * N.CLASSES * T;
    for (let t = 0; t < T; t++) d[o + t] = 0;
    Array.from(x).forEach((c, k) => { if (c === " ") return; const t = 6 + k * passo; d[o + t] = -12; d[o + (LETRAS.indexOf(c) + 1) * T + t] = 0; });
  });
  return { d, n: textos.length, T };
}
const notas = (lidas, textos) => { const s = saida(lidas); return aqui(N.notas(s.d, s.n, s.T, textos).map((v) => N.junta(Array.from(v)))); };

test("o número do catálogo vira o que está impresso, sem enfeite e com os zeros dele", () => {
  const casos = { "057": "057", "032/264": "032/264", "EX9-060 C": "EX9-060", "ARC077 // ARC003": "ARC077", "300*/298": "300/298", "op01-024": "OP01-024", "": "", "忍-43": "-43" };
  Object.entries(casos).forEach(([a, b]) => assert.equal(N.limpo(a), b, a));
  assert.equal(N.limpo(undefined), "");
  // O catálogo do Magic marca a promo com uma letra que a carta não traz.
  assert.deepEqual(["35s", "23p", "64z", "123★", "163a", "CG04"].map((x) => N.limpo(x, "magic")), ["35", "23", "64", "123", "163A", "CG04"]);
  assert.equal(N.limpo("SPY/S106-E001S", "weiss"), "SPY/S106-E001S", "no Weiß Schwarz a letra é impressa");
  assert.deepEqual(["057", "57", "000", "OP01-024"].map(N.semZeros), ["57", "57", "0", "OP01-024"]);
});

test("a nota é 0 quando a rede lê aquele número, e cai a cada letra forçada", () => {
  const [certa, outra, longe] = notas(["57/193", "57/193"], ["57", "58", "274"]);
  assert.equal(certa, 0);
  assert.ok(outra <= -10, `58: ${outra}`);
  assert.ok(longe < outra, "duas letras erradas custam mais que uma");
  assert.equal(notas(["0P01-120", "0P01-120"], ["OP01-I20"])[0], 0, "a letra O e a I não existem pra rede: ela diz 0 e 1");
});

test("algarismo colado ou a barra na frente: é outro número", () => {
  assert.equal(notas(["057/193", "057/193"], ["57"])[0], 0, "o zero na frente é do próprio número");
  assert.equal(notas(["157/193", "157/193"], ["57"])[0], -6);
  assert.equal(notas(["574", "574"], ["57"])[0], -6);
  assert.equal(notas(["12/57", "12/57"], ["57"])[0], -6, "depois da barra vem o total do set");
  assert.equal(notas(["9   57 EN", "9   57 EN"], ["57"])[0], 0, "longe não está colado");
  assert.equal(notas(["R0P01-024", "R0P01-024"], ["OP01-024"])[0], 0, "letra antes de letra não diz nada: é a raridade");
});

// 25/12/2026: a "031/193" perdia pra "006", porque um "6" solto se acha em qualquer canto.
test("o zero que o catálogo escreve tem de estar impresso", () => {
  const [certa, com, sem] = notas(["031/193  6", "031/193  6"], ["031", "006", "6"]);
  assert.equal(certa, 0);
  assert.equal(sem, 0, "um 6 sozinho ali do lado");
  assert.ok(com <= -10, `006: ${com}`);
});

test("letra repetida precisa do vão entre as duas", () => {
  assert.equal(notas(["11/99", "11/99"], ["11"])[0], 0);
  assert.ok(notas(["1/99", "1/99"], ["11"])[0] <= -10, "um 1 só não vira 11");
});

test("a nota do lugar é a média das duas melhores tarjas: um acaso só não basta", () => {
  assert.equal(N.junta([-20, 0, -20, -1]), -0.5);
  assert.equal(N.junta([-20, 0, -20]), -10);
  assert.equal(N.junta([-3]), -3);
});

test("só diz o número com certeza dele e longe do segundo", () => {
  const e = (t, n) => aqui(N.escolhe(t, n));
  assert.deepEqual(e(["057", "274", "030"], [-0.2, -9, -7]), { lido: "057", dele: [0], nota: -0.2, folga: 6.8 });
  assert.deepEqual([e(["57", "274"], [-0.2, -2]).lido, e(["57", "274"], [-0.2, -2]).dele], ["", []], "os dois cabem no que se leu");
  assert.equal(e(["57", "274"], [-5, -20]).lido, "", "nenhum foi lido: o certo pode nem estar na lista");
  assert.deepEqual(e(["057", "57", "274"], [-0.1, 0, -9]).dele, [0, 1], "duas edições com o mesmo número não são rivais");
  assert.deepEqual(e(["", "57"], [-1e9, 0]).dele, [1], "carta sem número no catálogo não disputa");
  assert.equal(e(["", ""], [-1e9, -1e9]).lido, "");
  assert.equal(e(["5", "274"], [0, -20]).lido, "", "um algarismo só se acha em qualquer canto");
});

// Nas simuladas de 25/12/2026 o "RA02-EN050" saía com -5,7 e o segundo com -27: uma letra
// ruim em dez não muda o número, e o limite do "57" jogava fora essa leitura.
test("número comprido aguenta nota pior, se o segundo ficar bem longe", () => {
  const e = (t, n) => N.escolhe(t, n).lido;
  assert.equal(e(["RA02-EN050", "AP05-EN022"], [-5.7, -27]), "RA02-EN050");
  assert.equal(e(["RA02-EN050", "RA02-EN056"], [-5.7, -9]), "", "o vizinho perto também cabe");
  assert.equal(e(["RA02-EN050", "AP05-EN022"], [-11, -40]), "", "aí já não é ele que está escrito");
  assert.equal(e(["205", "21"], [-9, -2.2]), "", "número curto não ganha essa folga");
});

test("só se lê em jogo de lugar conhecido, e com números diferentes em disputa", () => {
  const jogos = Object.keys(N.LUGARES);
  assert.ok(jogos.length >= 20, `${jogos.length} jogos`);
  assert.deepEqual(aqui(N.textosDe("pokemon", ["057", "274"])), ["057", "274"]);
  assert.equal(N.textosDe("pokemon", ["057", "57"]), null, "o mesmo número: ler não separa");
  assert.equal(N.textosDe("pokemon", ["057", ""]), null);
  assert.equal(N.textosDe("sorcery", ["1", "2"]), null, "a carta de Sorcery não tem número");
  jogos.forEach((g) => N.LUGARES[g].forEach((l) => {
    assert.ok(l[0] >= 0 && l[0] < l[1] && l[1] <= E.W && l[2] >= 0 && l[2] <= l[3] && l[3] <= E.H, `${g}: ${l}`);
    assert.ok(N.tarjasDe(l).ms.length <= 14, `${g}: tarja demais custa tempo no celular`);
  }));
});

test("o pedaço da câmera chega na tarja sem andar: carta torta, quadro reduzido e recortado", () => {
  // A carta de 560 × 784 com um traçado no lugar do número, fotografada torta num quadro de
  // câmera; a leitura vê o quadro reduzido a 640 px de moldura, e o número volta do grande.
  const lugar = N.LUGARES.onepiece[0], alvo = (x, y) => 128 + 90 * Math.sin(x / 2.3 + y / 9) * Math.cos(y / 3.1);
  const carta = [2.31, -0.11, 402, 0.13, 2.27, 251, 0.00004, 0.00003, 1]; // carta -> quadro da câmera
  const inv = E.inversa(carta), W = 2100, H = 2300, foto = { width: W, height: H, g: new Float32Array(W * H) };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = inv[6] * x + inv[7] * y + inv[8];
    foto.g[y * W + x] = Math.round(alvo((inv[0] * x + inv[1] * y + inv[2]) / z, (inv[3] * x + inv[4] * y + inv[5]) / z));
  }
  const rec = { sx: 330, sy: 190, sw: 1500, sh: 2000 }, q = S.quadroDaImagem(foto, rec);
  assert.ok(q.de[2] < 0.6, "o quadro da leitura é menor que o da câmera");
  // Do quadro da câmera pro da leitura, contando o meio do pixel em 0,5.
  const [x0, y0, ex, ey] = q.de, H0 = E.vezes([ex, 0, (0.5 - x0) * ex - 0.5, 0, ey, (0.5 - y0) * ey - 0.5, 0, 0, 1], carta);
  const p = S.pedacoDoQuadro(foto, q.de, N.caixa(lugar, H0));
  const im = { g: E.cinza(new Uint8Array(p.rgba), p.w * p.h), w: p.w, h: p.h }, T = N.tarjasDe(lugar);
  T.ms.forEach((m) => {
    const A = E.vezes(E.vezes(p.M, H0), m), t = E.leva(im, A, T.w, N.ALTO, N.escala(A, T.w) > 1.4 ? 2 : 1);
    let erro = 0;
    for (let y = 0; y < N.ALTO; y++) for (let x = 0; x < T.w; x++) erro += Math.abs(t.g[y * T.w + x] - alvo(m[0] * x + m[2], m[4] * y + m[5]));
    assert.ok(erro / (T.w * N.ALTO) < 4, `erro médio ${(erro / (T.w * N.ALTO)).toFixed(1)}: meio pixel fora já passa de 8`);
  });
  assert.equal(S.pedacoDoQuadro(foto, q.de, [-900, -900, 40, 20]), null, "número fora do quadro");
});

// ── O que se faz com o número ───────────────────────────────────────────────
// O que a comparação devolve, a partir do quanto cada edição ficou atrás da escolhida.
const fim = (diz, atras, soltas = []) => ({ diz, ordem: atras.map((a, i) => ({ i, atras: a, empate: a < 0.1, disputa: a < 0.25 })), soltas });
const cartas = (...n) => n.map((numero) => ({ jogo: "pokemon", numero }));

test("lê quando há números diferentes entre as edições que a imagem não descartou", () => {
  const de = (f, cs) => { const r = M.aLer(N, { fim: f, cartas: cs }); return r && aqui(r); };
  assert.deepEqual(de(fim("edicao", [0, 0.02]), cartas("57", "274")), { jogo: "pokemon", quais: [0, 1], textos: ["57", "274"] });
  assert.equal(de(fim("edicao", [0, 0.02]), cartas("057", "57")), null, "o mesmo número: não há o que ler");
  // 25/12/2026: a me02.5-159 no escuro dava a sv06-129 como certa, 0,11 na frente.
  assert.deepEqual(de(fim("certo", [0, 0.11, 0.8]), cartas("129", "159", "119")).quais, [0, 1], "a certa pode ter ficado um pouco atrás");
  assert.equal(de(fim("certo", [0, 0.4]), cartas("57", "274")), null, "longe assim quem decidiu foi o texto da carta");
  assert.equal(de(fim("carta", [0, 0.02]), cartas("57", "274")), null, "nem a carta se sabe qual é");
  assert.equal(de(fim("fica", [0, 0.02]), cartas("57", "274")), null);
  assert.deepEqual(de(fim("edicao", [0], [1]), cartas("57", "274")).quais, [0, 1], "a que ficou sem imagem também disputa");
});

test("o número lido escolhe entre as que a imagem deixou de pé, e nunca passa por cima dela", () => {
  const de = (f, lidas, sobra = false) => aqui(M.comONumero(E, { fim: f, lidas, sobra }));
  assert.deepEqual(de(fim("edicao", [0, 0.02]), [1]), { diz: "certo", quais: [1] });
  assert.deepEqual(de(fim("edicao", [0, 0.02, 0.03]), [0, 2]), { diz: "edicao", quais: [0, 2] }, "duas com o mesmo número");
  assert.deepEqual(de(fim("edicao", [0, 0.02, 0.35]), [0, 2]), { diz: "certo", quais: [0] }, "a inglesa já tinha saído pelo texto");
  assert.deepEqual(de(fim("edicao", [0, 0.2, 0.8]), [1, 2]), { diz: "certo", quais: [1] }, "a brasileira do número lido, um pouco atrás de outra brasileira");
  assert.deepEqual(de(fim("certo", [0, 0.2]), [1]), { diz: "edicao", quais: [1] }, "número e imagem discordam: a pessoa decide");
  assert.deepEqual(de(fim("certo", [0, 0.2]), [0]), { diz: "certo", quais: [0] });
  assert.deepEqual(de(fim("edicao", [0, 0.02]), []), { diz: "edicao", quais: [] }, "não leu: fica como estava");
  assert.deepEqual(de(fim("certo", [0, 0.2]), []), { diz: "certo", quais: [] });
  assert.deepEqual(de(fim("edicao", [0], [1]), [1]), { diz: "certo", quais: [1] }, "a que ficou sem imagem, achada pelo número");
  assert.deepEqual(de(fim("edicao", [0, 0.02]), [0], true), { diz: "edicao", quais: [0] }, "há edições que nem foram comparadas");
});

test("na tela, a do número passa na frente e só ela segue empatada", () => {
  const h = (id, empate) => ({ game: "pokemon", card: { id }, nota: 0.9, mesma: true, empate });
  const p = { diz: "edicao", todas: [h("a"), h("b"), h("c")], cartas: [h("a", true), h("b", true), h("c", false)] };
  const r = S.comNumero(p, { diz: "certo", quais: [1], lido: "274", notas: [] });
  assert.equal(r.diz, "certo");
  assert.deepEqual(aqui(r.cartas.map((x) => [x.card.id, x.empate])), [["b", true], ["a", false], ["c", false]]);
  assert.equal(r.numero.lido, "274");
  const n = S.comNumero(p, { diz: "edicao", quais: [], lido: "", notas: [] });
  assert.deepEqual(aqui(n.cartas), aqui(p.cartas), "não leu: a lista fica como a comparação deixou");
  assert.equal(S.comNumero(p, null).diz, "edicao", "o worker não respondeu a tempo");
  // O resultado que vai pro cartão: com o número lido, não se pergunta a edição.
  const res = S.resultadoDaImagem({ nota: 0.9, estado: "certo" }, r.cartas, "pt", r);
  assert.equal(res.foto.claro, true);
  assert.equal(res.achados[0].card.id, "b");
});

// ── As pontas ───────────────────────────────────────────────────────────────
test("a rede é a que o código espera, mora no site e tem uma cópia só no aparelho", () => {
  const arq = join(raiz, M.NUMERO);
  assert.ok(existsSync(arq), M.NUMERO);
  assert.equal(statSync(arq).size, M.NUMERO_BYTES, "trocou a rede: nome novo (numero-r2.onnx) e o tamanho junto, que o /assets fica um ano no navegador");
  assert.ok(M.NUMERO_BYTES < 700000);
  assert.match(le("sw.js"), /url\.pathname\.startsWith\("\/assets\/scan\/"\)\) return;/, "o worker guarda a dele");
  assert.match(motorSrc, /r\.url\.indexOf\(NUMERO\) < 0/, "a limpeza do cache do scanner não pode levar a rede do número");
  assert.match(motorSrc, /try \{ importScripts\("\/src\/scan-numero\.js"\); \} catch/, "sem a leitura do número, segue perguntando");
  assert.doesNotMatch(le("src/scan-numero.js"), /src\/scan/, "o hash dos arquivos não aceita citação cruzada");
});

// "MEP  089/217  C" em Arial, um pouco fora de foco e com a luz de lado: 208 × 32 em 16 tons.
const TARJA = [
  "eNrtlk2WmkAUhfeiWUGDWUCogh5HEByLP2QaNcocI/RYFJg3BWQBbRUb6BSLyivBn56onUkyaA6eU6jnfb66t+6Tsfde1V9d7IPzwfkHHFrcz4FX",
  "w+NlxWFZ3s3Jdn7BsnVMs/V67cd55EfRiZyJJY1isYyLktP88ASYvKhoFEXxEcTzvCivcVJdTaiHJvkMIYQdoiPcWzaf7eewpD+H45iReS9gnCzz",
  "n6MxFKdzl6VDwzCTBkPmo0VxjRM+fAr2g5aWDVqtVtsKH9qSpDUNhQipyd7GyKErrJsFCy1iG7pTcqI7gqN0Gg6FX4mX5VVO2826gtMW/YQPMpI6",
  "Sa2cp85xkKKxrWW2OcNPbNPf4sVMK6gn9Usa7Wy16SHVsYHMX9c5DvkiOJ+FPqE0WdtyUG+b/UiQE+LAU3e6k6Jv1HPScb7BSaoDh8MXrLoFvsGL",
  "3ewGR7JSRQKOFuc5C+Vl7sluzen2s26/5iAXnujMBSeEOPaQ5ACBGG5d6/dUSxi5vm+SoolX3U/+pp9uH26ij22r5uyHT/C214lXIwQcHqqNPL9F",
  "Y+y6DyRd9WSl0Se41OdFcfYDK7MRAhs6RLEyI6n4HkTZwT4Cxzvu1KveL2+cn1DWO3anW/tNXoYPLUkyizPnMdOBAz6YS4+kl1Rsq1hCOuBQ+1j9",
  "tduvbnKGsq4OLvrBvXrbmn62aGJruYd0ydqaBd9PZbesDpy93shzXz9zcMHgQh//mAcvQh/LU+MQJ2Q4UqzQKvhWEaIcOC/GU3W/PvKPL23TPvvN",
  "PeVZ7TdPTZ5xkPk7sF6f0anssIaT4qS632/y4mt7Yp/OzyXncH7AXmDt1ZLoS8+BHj8HDYc/H08pOOL2+ZHXg/bCbvSZXHLoVORBiCZTNZ6Zc+zP",
  "XPasqD4E6YGzUU+F78gD2f8u+9Mm37QVOnPqfCOQb5bwgZnNAraRZGNcNBztVPh2vqW9eAV3k9eT7dFsb/I6YGQ0CuiPhIWGITiQ1yXfTk6Fb+d1",
  "FuXiPs+fy7F3nj8U5g/LGcvF0GEVz6AovZg4N+fPOy7OSn4c4GKS8vLj/84H53/j/AFxCteL"
].join("");

test("a rede lê: o número desenhado sai com nota boa, e os parecidos ficam longe", async () => {
  const p = inflateSync(Buffer.from(TARJA, "base64")), w = 208, g = new Float32Array(w * N.ALTO), x = new Float32Array(w * N.ALTO);
  for (let i = 0; i < g.length; i++) g[i] = 17 * (i & 1 ? p[i >> 1] & 15 : p[i >> 1] >> 4);
  N.norma(g, x, 0);
  const V = join(raiz, "assets/vendor/onnxruntime-web-1.31.1"), mod = await import(pathToFileURL(join(V, "ort.wasm.bundle.min.mjs")).href), ort = mod.default && mod.default.InferenceSession ? mod.default : mod;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = gunzipSync(readFileSync(join(V, "ort-wasm-simd-threaded.wasm.gz")));
  const rede = await ort.InferenceSession.create(new Uint8Array(readFileSync(join(raiz, "assets/scan/numero-r1.onnx"))), { executionProviders: ["wasm"] });
  const { y } = await rede.run({ x: new ort.Tensor("float32", x, [1, 1, N.ALTO, w]) });
  assert.deepEqual(Array.from(y.dims), [1, N.CLASSES, w / 2]);
  const textos = ["089/217", "039/217", "189/217", "089/211", "89/217"], notas = N.notas(y.data, 1, y.dims[2], textos).map(N.junta), e = N.escolhe(textos, notas);
  assert.equal(e.lido, "089/217", `notas ${notas.map((v) => v.toFixed(1)).join(" ")}`);
  assert.ok(e.nota > -1 && e.folga > 4, `nota ${e.nota.toFixed(1)}, folga ${e.folga.toFixed(1)}`);
  await rede.release();
});

test("a tela manda o pedaço certo, com prazo, e nunca de um quadro que já passou", () => {
  assert.match(scanSrc, /if \(!p \|\| !p\.ler \|\| fonte === video\) return p;/);
  assert.match(scanSrc, /pede\(\{ op: "numero", n, qual: p\.ler\.qual, pedacos: ps \}/);
  assert.match(scanSrc, /numero: h\.card\.number \|\| ""/);
  // Só se lê com "edicao" ou "certo" (aLer), e cada um tem o seu prazo.
  assert.match(scanSrc, /PRAZO_NUMERO = \{ edicao: \d+, certo: \d+ \};/);
  assert.match(scanSrc, /ok\(null\), PRAZO_NUMERO\[p\.diz\]\)/);
  for (const campo of ["numero", "numeroOk"]) assert.ok(S.CONTAGENS.includes(campo), campo);
});
