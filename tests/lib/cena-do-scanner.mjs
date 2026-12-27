// O scanner (src/scan.js) carregado fora do navegador e o que a câmera dele vê, desenhado por
// conta: mesa, cartas, reflexo, lanterna e pilha. Usado pelos testes da leitura automática.
// Não termina em .test.mjs, então o glob do CI não o roda sozinho.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { rng } from "./carta-sintetica.mjs";

export const scanSrc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "scan.js"), "utf8");
// Compilado neste contexto, e não num vm.createContext: lá dentro cada `Math` passa pelo
// objeto global da caixa, e as contas por ponto levavam 17 s em vez de um.
function load() {
  const window = { TCGShared: { t: (k) => k, escapeHtml: String, escapeAttribute: String } };
  const document = { querySelector: () => null, getElementById: () => null }, location = { origin: "https://sleevu.app", search: "" };
  vm.compileFunction(scanSrc, ["window", "document", "location"])(window, document, location);
  return window.TCGScan;
}
export const S = load();

// O que a câmera vê na moldura, a 192×264. Cartas: borda clara e uma arte de manchas
// sorteadas, cada semente uma carta. `f(x, y)` dá o cinza de cada ponto.
export const W = 192, H = 264, PARADA = S.AUTO.parada;
export const mesa = (x, y) => 90 + 8 * Math.sin(x * 0.055 + y * 0.01);
const naCarta = (x, y) => x >= 22 && x < 170 && y >= 28 && y < 235;
export function carta(semente) {
  const r = rng(semente), m = Array.from({ length: 16 * 22 }, () => 40 + 190 * r());
  const arte = (x, y) => {
    const i = Math.floor(x / 12), j = Math.floor(y / 12), u = x / 12 - i, v = y / 12 - j, c = (a, b) => m[b * 16 + a];
    return (c(i, j) * (1 - u) + c(i + 1, j) * u) * (1 - v) + (c(i, j + 1) * (1 - u) + c(i + 1, j + 1) * u) * v;
  };
  return (x, y) => (!naCarta(x, y) ? mesa(x, y) : x < 30 || x >= 162 || y < 36 || y >= 227 ? 215 : arte(x - 22, y - 28));
}
export const A = carta(5), B = carta(9);
export const anda = (f, dx, dy) => (x, y) => f(x - dx, y - dy);
export const reflexo = (f, cx, raio) => (x, y) => f(x, y) + 400 * Math.exp(-((x - cx) ** 2 + (y - 130) ** 2) / raio ** 2);
// A carta com a lanterna do celular acesa: mais luz, e o ponto branco dela no meio.
export const acesa = (f) => (x, y) => f(x, y) * 1.5 + 500 * Math.exp(-((x - 96) ** 2 + (y - 132) ** 2) / 55 ** 2);
// A carta de cima da pilha, já a (dx, dy) do lugar; embaixo tem outra igual, ou a `outra`.
export const pilha = (dx, dy = 0, f = A, outra = f) => (x, y) => (naCarta(x - dx, y - dy) ? f(x - dx, y - dy) : outra(x, y));
// O quadro com `luz` (1 = sala clara) e o ruído da câmera, outro a cada quadro.
let ruido = 0;
export function quadro(f, luz = 1) {
  const q = new Uint8Array(W * H), r = rng(++ruido);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) q[i] = Math.max(0, Math.min(255, f(x, y) * luz + (r() - 0.5) * 6));
  return q;
}
export const mede = (q, ant) => S.medirQuadro(S.reduz(q, W, H, 4), 48, 66, ant ? S.reduz(ant, W, H, 4) : null);
// O que o amostrar() do scanner devolve pra um quadro.
export const amostraDe = (q, ant) => { const g = S.reduz(q, W, H, 4); return { q, g, m: S.medirQuadro(g, 48, 66, ant), cena: S.cenaDe(q) }; };

// Roda quadros pela máquina de estados, com a leitura acabando na hora. Cada disparo:
// { i, copia (seria a mesma cópia da leitura anterior), cega (saiu sem ver carta) }.
// `lanterna`: o quadro em que ela acendeu; `duvida`: a tela perguntava qual é a carta.
export function roda(quadros, o = {}) {
  let st = o.st || { armado: true, parados: 0 }, ant = null;
  const out = [];
  quadros.forEach((q, i) => {
    if (i === o.lanterna) { st = S.outraLuz(st, o.duvida); ant = null; }
    const m = mede(q, ant);
    ant = q;
    const r = S.passoAuto(st, Object.assign(m, { cena: S.cenaDe(q), imagem: o.imagem !== false, carta: S.temCarta(q, m.brilho) }));
    st = r.st;
    if (!r.disparar) return;
    out.push({ i, copia: S.mesmaCopia(st), cega: st.cega });
    st = S.depoisDeLer(S.cenaDe(q));
  });
  return out;
}
// A carta `f` na mão, por `n` quadros: um ponto pra lá, um pra cá.
export const naMao = (f, n, luz) => Array.from({ length: n }, (_, i) => quadro(anda(f, [0, 1, 0, -1][i % 4], [0, 0, 1, 1][i % 4]), luz));
