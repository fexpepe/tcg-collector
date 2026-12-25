// Scanner pela IMAGEM: qual EDIÇÃO é a carta (2026-12-25).
// A rede do src/scan-motor.js olha a carta em 160 px e reconhece a ARTE. Entre a
// inglesa, a brasileira, a japonesa e a reimpressão, que têm a mesma arte, a nota
// dela é acaso: em 27 % das fotos reais o scanner perguntava, ou errava calado, a
// edição. Aqui a foto é comparada de perto (560 px) com a imagem oficial de cada
// candidata, e só onde elas diferem entre si: o texto, o símbolo, o número.
//
//   1. PONTOS: cantos do desenho achados na foto e na imagem oficial, casados um a
//      um. Dizem se é mesmo aquela carta e onde cada pedaço dela está na foto (a
//      carta sai endireitada com folga de poucos px).
//   2. LADRILHOS: a carta em quadradinhos. Em cada um, qual das edições se parece
//      mais com a foto, pesando pelo quanto as duas diferem ali. Ladrilho igual nas
//      duas não opina; ladrilho apagado numa delas também não.
//
// Roda no worker do scan-motor.js (importScripts), sobre o quadro que ele acabou de
// ler: a foto continua sem sair do aparelho, e o que desce são as imagens das cartas.
// Só contas aqui, sem rede e sem tela: os testes (tests/scan-edicao.test.mjs) usam o
// mesmo arquivo.
(function () {
  "use strict";

  // Tamanho de trabalho da carta. A 450 px o número pequeno some e o erro calado
  // dobra; a 744 px o acerto é o mesmo e a conta custa quase o dobro.
  const W = 560, H = 784;
  // Volta em torno do que a rede dos cantos achou: ela erra uns poucos por cento.
  const MARGEM = 0.06;
  const FW = Math.round(W * (1 + 2 * MARGEM)), FH = Math.round(H * (1 + 2 * MARGEM));
  const MX = Math.round(W * MARGEM), MY = Math.round(H * MARGEM);

  // ── Regras medidas nas 273 fotos reais (25/12/2026) ────────────────────────
  // Pontos que concordam e fração da carta coberta por eles, pra dizer "é esta
  // carta". A cobertura existe porque cartas do mesmo jogo dividem moldura, logo e
  // caixas de texto: só ali, dezenas de pontos concordam com a carta errada.
  const PONTOS_CERTO = 40, COBERTURA_CERTA = 0.4;
  // Duas imagens oficiais que se cobrem daqui pra cima são a mesma arte.
  const COBERTURA_IRMA = 0.45;
  // Menos pontos que isto não alinha nada.
  const PONTOS_MINIMO = 12;
  // Vantagem da edição escolhida sobre a segunda pra dizer sozinho.
  const MARGEM_EDICAO = 0.1;

  // ── Contas de imagem (tudo em cinza, um byte por pixel) ────────────────────
  function cinza(rgba, n) {
    const g = new Uint8Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) g[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    return g;
  }
  // Desfoque pequeno (5 pesos que somam 256), nas duas direções. Tira o ruído da
  // câmera e o serrilhado da imagem oficial, que senão contam como diferença.
  function desfoca(g, w, h, k0, k1, k2) {
    const t = new Uint8Array(g.length), r = new Uint8Array(g.length);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++) {
        const a = o + (x > 1 ? x - 2 : 0), b = o + (x > 0 ? x - 1 : 0), c = o + (x < w - 1 ? x + 1 : x), d = o + (x < w - 2 ? x + 2 : w - 1);
        t[o + x] = (g[o + x] * k0 + (g[b] + g[c]) * k1 + (g[a] + g[d]) * k2 + 128) >> 8;
      }
    }
    for (let y = 0; y < h; y++) {
      const o = y * w, a = (y > 1 ? y - 2 : 0) * w, b = (y > 0 ? y - 1 : 0) * w, c = (y < h - 1 ? y + 1 : y) * w, d = (y < h - 2 ? y + 2 : h - 1) * w;
      for (let x = 0; x < w; x++) r[o + x] = (t[o + x] * k0 + (t[b + x] + t[c + x]) * k1 + (t[a + x] + t[d + x]) * k2 + 128) >> 8;
    }
    return r;
  }
  // `im` levada pro retângulo `lw`×`lh` pela matriz M (3×3, do destino pra origem, em
  // px): bilinear, com a borda repetida. `k`: k×k amostras por pixel, pra quando a
  // origem é bem maior que o destino.
  function leva(im, M, lw, lh, k) {
    const d = im.g, w = im.w, mx = im.w - 1, my = im.h - 1, r = new Uint8Array(lw * lh), n = k * k;
    for (let y = 0, o = 0; y < lh; y++) {
      for (let x = 0; x < lw; x++, o++) {
        let s = 0;
        for (let a = 0; a < k; a++) {
          const Y = k === 1 ? y : y + (a + 0.5) / k - 0.5;
          for (let b = 0; b < k; b++) {
            const X = k === 1 ? x : x + (b + 0.5) / k - 0.5, z = M[6] * X + M[7] * Y + M[8];
            let px = (M[0] * X + M[1] * Y + M[2]) / z, py = (M[3] * X + M[4] * Y + M[5]) / z;
            px = px > 0 ? (px < mx ? px : mx) : 0;
            py = py > 0 ? (py < my ? py : my) : 0;
            const ix = px | 0, iy = py | 0, fx = px - ix, fy = py - iy, p = iy * w + ix, dx = ix < mx ? 1 : 0, dy = iy < my ? w : 0;
            const c0 = d[p] + (d[p + dx] - d[p]) * fx, c1 = d[p + dy] + (d[p + dy + dx] - d[p + dy]) * fx;
            s += c0 + (c1 - c0) * fy;
          }
        }
        r[o] = s / n + 0.5;
      }
    }
    return { g: r, w: lw, h: lh };
  }
  // Metade (ou outra fração) do tamanho, com a média de quem caiu fora.
  function reduz(im, e) {
    const s = { g: desfoca(im.g, im.w, im.h, 96, 64, 16), w: im.w, h: im.h }, lw = Math.round(im.w * e), lh = Math.round(im.h * e), ex = im.w / lw, ey = im.h / lh;
    return leva(s, [ex, 0, ex / 2 - 0.5, 0, ey, ey / 2 - 0.5, 0, 0, 1], lw, lh, 1);
  }
  // Tira a luz da cena: cada pixel menos a média da vizinhança, dividido pelo
  // contraste dela. Sem isto a sombra e o reflexo mandam em quais cantos aparecem.
  function realca(im, raio) {
    const { g, w, h } = im, r = new Uint8Array(g.length), S = new Float64Array(w + 1), Q = new Float64Array(w + 1);
    const cs = new Float64Array(w), cq = new Float64Array(w);
    const soma = (y, s) => { for (let x = 0, o = y * w; x < w; x++, o++) { const v = g[o]; cs[x] += s * v; cq[x] += s * v * v; } };
    for (let y = 0; y < Math.min(raio, h); y++) soma(y, 1);
    for (let y = 0; y < h; y++) {
      if (y + raio < h) soma(y + raio, 1);
      if (y - raio - 1 >= 0) soma(y - raio - 1, -1);
      const alt = Math.min(h - 1, y + raio) - Math.max(0, y - raio) + 1;
      for (let x = 0; x < w; x++) { S[x + 1] = S[x] + cs[x]; Q[x + 1] = Q[x] + cq[x]; }
      for (let x = 0, o = y * w; x < w; x++, o++) {
        const a = x > raio ? x - raio : 0, b = x + raio < w ? x + raio + 1 : w, n = (b - a) * alt;
        const m = (S[b] - S[a]) / n, v = (Q[b] - Q[a]) / n - m * m, z = 128 + (46 * (g[o] - m)) / (Math.sqrt(v > 0 ? v : 0) + 8);
        r[o] = z < 0 ? 0 : z > 255 ? 255 : z;
      }
    }
    return { g: r, w, h };
  }

  // ── Pontos ─────────────────────────────────────────────────────────────────
  // Escalas em que os cantos são procurados: a foto tremida perde os miúdos e fica
  // com os grandes. Foto e imagem oficial já estão quase do mesmo tamanho, então
  // cada escala só casa com ela mesma.
  const ESCALAS = [1, 0.72, 0.5, 0.36];
  const MEIO = 15;
  // Pares de posições comparados em volta do ponto (256: um bit cada): sorteio fixo,
  // mais denso perto do centro.
  const PARES = (() => {
    let s = 20261225;
    const u = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return (s + 0.5) / 0x80000000; };
    const g = () => Math.max(-MEIO, Math.min(MEIO, Math.round(Math.sqrt(-2 * Math.log(u())) * Math.cos(6.283185307 * u()) * 6.2)));
    const r = new Int8Array(1024);
    for (let i = 0; i < 1024; i++) r[i] = g();
    return r;
  })();
  // Cantos de uma imagem, em até `teto` por escala 1, espalhados: a imagem é dividida
  // em quadros e cada um dá os seus melhores. { n, x, y, e (escala), d (8 inteiros por ponto) }
  function pontos(im, teto) {
    const xs = [], ys = [], es = [], ds = [];
    let nivel = realca(im, 20), antes = 1;
    for (let e = 0; e < ESCALAS.length; e++) {
      if (e) { nivel = reduz(nivel, ESCALAS[e] / antes); antes = ESCALAS[e]; }
      const { g, w, h } = nivel, n = w * h, fx = im.w / w, fy = im.h / h;
      // Força do canto: o menor dos dois contrastes principais numa janela 5×5.
      const a = new Int32Array(n), b = new Int32Array(n), c = new Int32Array(n), f = new Float32Array(n);
      for (let y = 1; y < h - 1; y++) for (let x = 1, o = y * w + 1; x < w - 1; x++, o++) {
        const dx = g[o + 1] - g[o - 1], dy = g[o + w] - g[o - w];
        a[o] = dx * dx; b[o] = dx * dy; c[o] = dy * dy;
      }
      const sa = new Int32Array(w), sb = new Int32Array(w), sc = new Int32Array(w);
      const linha = (y, s) => { for (let x = 0, o = y * w; x < w; x++, o++) { sa[x] += s * a[o]; sb[x] += s * b[o]; sc[x] += s * c[o]; } };
      for (let y = 0; y < 4 && y < h; y++) linha(y, 1);
      const bd = MEIO + 1;
      for (let y = 2; y < h - 2; y++) {
        linha(y + 2 < h ? y + 2 : h - 1, 1);
        if (y > 2) linha(y - 3, -1);
        if (y < bd || y >= h - bd) continue;
        let A = 0, B = 0, C = 0;
        for (let x = bd - 2; x < bd + 2; x++) { A += sa[x]; B += sb[x]; C += sc[x]; }
        for (let x = bd, o = y * w + bd; x < w - bd; x++, o++) {
          A += sa[x + 2]; B += sb[x + 2]; C += sc[x + 2];
          const t = A - C;
          f[o] = (A + C - Math.sqrt(t * t + 4 * B * B)) * 0.5;
          A -= sa[x - 2]; B -= sb[x - 2]; C -= sc[x - 2];
        }
      }
      // Por quadro de ~56 px da carta, os mais fortes que são o máximo da vizinhança.
      const lado = Math.max(16, Math.round(56 * ESCALAS[e])), nx = Math.ceil(w / lado), ny = Math.ceil(h / lado);
      const cota = Math.max(2, Math.round((teto * (e ? 0.75 : 1)) / (nx * ny))), piso = 25 * 36;
      const des = { g: caixa(caixa(g, w, h), w, h) }.g, oa = new Int32Array(256), ob = new Int32Array(256);
      for (let k = 0; k < 256; k++) { oa[k] = PARES[k * 4] + PARES[k * 4 + 1] * w; ob[k] = PARES[k * 4 + 2] + PARES[k * 4 + 3] * w; }
      const mv = new Float32Array(cota), mo = new Int32Array(cota);
      for (let cy = 0; cy < ny; cy++) for (let cx = 0; cx < nx; cx++) {
        let m = 0;
        const x1 = Math.min(w - bd, (cx + 1) * lado), y1 = Math.min(h - bd, (cy + 1) * lado);
        for (let y = Math.max(bd, cy * lado); y < y1; y++) for (let x = Math.max(bd, cx * lado), o = y * w + x; x < x1; x++, o++) {
          const v = f[o];
          if (v < piso || (m === cota && v <= mv[m - 1])) continue;
          if (v < f[o - 1] || v <= f[o + 1] || v < f[o - w] || v <= f[o + w] || v < f[o - w - 1] || v < f[o - w + 1] || v <= f[o + w - 1] || v <= f[o + w + 1]) continue;
          if (v < f[o - 2] || v <= f[o + 2] || v < f[o - 2 * w] || v <= f[o + 2 * w]) continue;
          let i = m < cota ? m++ : m - 1;
          for (; i > 0 && mv[i - 1] < v; i--) { mv[i] = mv[i - 1]; mo[i] = mo[i - 1]; }
          mv[i] = v; mo[i] = o;
        }
        for (let i = 0; i < m; i++) {
          const o = mo[i];
          xs.push(((o % w) + 0.5) * fx - 0.5); ys.push((((o / w) | 0) + 0.5) * fy - 0.5); es.push(e);
          for (let p = 0; p < 256; p += 32) {
            let v = 0;
            for (let k = 0; k < 32; k++) if (des[o + oa[p + k]] < des[o + ob[p + k]]) v |= 1 << k;
            ds.push(v);
          }
        }
      }
    }
    return { n: xs.length, x: Float32Array.from(xs), y: Float32Array.from(ys), e: Uint8Array.from(es), d: Int32Array.from(ds), w: im.w, h: im.h };
  }
  // Média 5×5.
  function caixa(g, w, h) {
    const t = new Uint16Array(g.length), r = new Uint8Array(g.length);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let s = g[o] * 3 + g[o + 1] + g[o + 2];
      for (let x = 0; x < w; x++) { t[o + x] = s; s += g[o + (x + 3 < w ? x + 3 : w - 1)] - g[o + (x > 2 ? x - 2 : 0)]; }
    }
    const s = new Int32Array(w);
    for (let x = 0; x < w; x++) s[x] = t[x] * 3 + t[x + w] + t[x + 2 * w];
    for (let y = 0; y < h; y++) {
      const o = y * w, e = (y + 3 < h ? y + 3 : h - 1) * w, z = (y > 2 ? y - 2 : 0) * w;
      for (let x = 0; x < w; x++) { r[o + x] = (s[x] * 5243 + 65536) >>> 17; s[x] += t[e + x] - t[z + x]; }
    }
    return r;
  }
  function bits(v) { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; }
  // Cada ponto de A com o mais parecido de B que esteja a até `raio` px de onde ele
  // deveria estar (`dx`,`dy`: a margem da foto). Só vale se o segundo for bem pior.
  function casa(A, B, dx, dy, raio) {
    const nx = Math.ceil(B.w / raio), ny = Math.ceil(B.h / raio), ne = ESCALAS.length, ini = new Int32Array(nx * ny * ne + 1), lista = new Int32Array(B.n);
    const cel = (i) => (Math.min(ny - 1, (B.y[i] / raio) | 0) * nx + Math.min(nx - 1, (B.x[i] / raio) | 0)) * ne + B.e[i];
    for (let i = 0; i < B.n; i++) ini[cel(i) + 1]++;
    for (let i = 0; i < nx * ny * ne; i++) ini[i + 1] += ini[i];
    const pos = ini.slice();
    for (let i = 0; i < B.n; i++) lista[pos[cel(i)]++] = i;
    const p = [], q = [], a = A.d, b = B.d, r2 = raio * raio;
    for (let i = 0; i < A.n; i++) {
      const x = A.x[i] + dx, y = A.y[i] + dy, e = A.e[i], o = i * 8;
      const cx0 = Math.max(0, Math.floor(x / raio) - 1), cx1 = Math.min(nx - 1, Math.floor(x / raio) + 1), cy0 = Math.max(0, Math.floor(y / raio) - 1), cy1 = Math.min(ny - 1, Math.floor(y / raio) + 1);
      let m1 = 257, m2 = 257, k1 = -1;
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        const c = (cy * nx + cx) * ne + e;
        for (let l = ini[c]; l < ini[c + 1]; l++) {
          const j = lista[l], ex = B.x[j] - x, ey = B.y[j] - y;
          if (ex * ex + ey * ey > r2) continue;
          const z = j * 8;
          let s = bits(a[o] ^ b[z]) + bits(a[o + 1] ^ b[z + 1]) + bits(a[o + 2] ^ b[z + 2]) + bits(a[o + 3] ^ b[z + 3]);
          if (s >= m2) continue;
          s += bits(a[o + 4] ^ b[z + 4]) + bits(a[o + 5] ^ b[z + 5]) + bits(a[o + 6] ^ b[z + 6]) + bits(a[o + 7] ^ b[z + 7]);
          if (s < m1) { m2 = m1; m1 = s; k1 = j; } else if (s < m2) m2 = s;
        }
      }
      if (k1 >= 0 && m1 < 96 && m1 < 0.85 * m2) { p.push(A.x[i], A.y[i]); q.push(B.x[k1], B.y[k1]); }
    }
    return { n: p.length / 2, p, q };
  }

  // ── Homografia ─────────────────────────────────────────────────────────────
  // Matriz 3×3 que leva os pontos p aos q com o menor erro, pelos escolhidos (`usa`,
  // pesos). `grau` 6 = afim; 8 = com perspectiva.
  function ajusta(p, q, usa, n, grau) {
    const N = grau, A = new Float64Array(N * (N + 1)), l = new Float64Array(N + 1), E = 1 / 300;
    const cx = W / 2, cy = H / 2;
    let tem = 0;
    const poe = (z) => { for (let i = 0; i < N; i++) { const f = l[i] * z; if (f) for (let j = i; j <= N; j++) A[i * (N + 1) + j] += f * l[j]; } };
    for (let i = 0; i < n; i++) {
      const z = usa[i];
      if (!z) continue;
      tem++;
      const x = (p[i * 2] - cx) * E, y = (p[i * 2 + 1] - cy) * E, u = (q[i * 2] - cx) * E, v = (q[i * 2 + 1] - cy) * E;
      l[0] = x; l[1] = y; l[2] = 1; l[3] = l[4] = l[5] = 0; if (N === 8) { l[6] = -u * x; l[7] = -u * y; } l[N] = u; poe(z);
      l[0] = l[1] = l[2] = 0; l[3] = x; l[4] = y; l[5] = 1; if (N === 8) { l[6] = -v * x; l[7] = -v * y; } l[N] = v; poe(z);
    }
    if (tem < N / 2) return null;
    for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) A[i * (N + 1) + j] = A[j * (N + 1) + i];
    for (let i = 0; i < N; i++) {
      let m = i;
      for (let j = i + 1; j < N; j++) if (Math.abs(A[j * (N + 1) + i]) > Math.abs(A[m * (N + 1) + i])) m = j;
      const d = A[m * (N + 1) + i];
      if (Math.abs(d) < 1e-9) return null;
      if (m !== i) for (let k = i; k <= N; k++) { const t = A[i * (N + 1) + k]; A[i * (N + 1) + k] = A[m * (N + 1) + k]; A[m * (N + 1) + k] = t; }
      for (let j = 0; j < N; j++) {
        if (j === i) continue;
        const f = A[j * (N + 1) + i] / d;
        if (f) for (let k = i; k <= N; k++) A[j * (N + 1) + k] -= f * A[i * (N + 1) + k];
      }
    }
    const s = [];
    for (let i = 0; i < N; i++) s.push(A[i * (N + 1) + N] / A[i * (N + 1) + i]);
    const g = N === 8 ? s[6] : 0, h = N === 8 ? s[7] : 0;
    // Desfaz a normalização: T⁻¹ · S · T.
    const S = [s[0], s[1], s[2], s[3], s[4], s[5], g, h, 1];
    return norma(vezes(vezes([1 / E, 0, cx, 0, 1 / E, cy, 0, 0, 1], S), [E, 0, -cx * E, 0, E, -cy * E, 0, 0, 1]));
  }
  function vezes(A, B) {
    const r = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]);
    return r;
  }
  function norma(M) { return M.map((v) => v / M[8]); }
  function inversa(M) {
    const [a, b, c, d, e, f, g, h, i] = M;
    return norma([e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d]);
  }
  // Quem concorda com M a até `tol` px, e quantos são.
  function concordam(M, p, q, n, tol, usa) {
    const t2 = tol * tol;
    let c = 0;
    for (let i = 0; i < n; i++) {
      const x = p[i * 2], y = p[i * 2 + 1], z = M[6] * x + M[7] * y + M[8], dx = (M[0] * x + M[1] * y + M[2]) / z - q[i * 2], dy = (M[3] * x + M[4] * y + M[5]) / z - q[i * 2 + 1];
      usa[i] = dx * dx + dy * dy < t2 ? 1 : 0;
      c += usa[i];
    }
    return c;
  }
  // A melhor matriz entre pares de pontos, com muitos pares errados no meio. O palpite
  // sai de DOIS pares (giro, escala e posição), que já é quase certo porque a carta veio
  // endireitada; o ajuste com todos os que concordam acha a perspectiva.
  function alinha(m, tol) {
    const { n, p, q } = m;
    if (n < 8) return null;
    let s = 7919;
    const u = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x80000000; };
    const larga = 0.024 * W, l2 = larga * larga;
    let melhor = -1, M = null;
    for (let k = 0; k < 500; k++) {
      const i = (u() * n) | 0, j = (u() * n) | 0, ax = p[j * 2] - p[i * 2], ay = p[j * 2 + 1] - p[i * 2 + 1], a2 = ax * ax + ay * ay;
      if (a2 < 7000) continue;
      const bx = q[j * 2] - q[i * 2], by = q[j * 2 + 1] - q[i * 2 + 1], c = (ax * bx + ay * by) / a2, d = (ax * by - ay * bx) / a2;
      if (c < 0.8 || c > 1.22 || d > 0.25 || d < -0.25) continue;
      const tx = q[i * 2] - c * p[i * 2] + d * p[i * 2 + 1], ty = q[i * 2 + 1] - d * p[i * 2] - c * p[i * 2 + 1];
      let v = 0;
      for (let o = 0; o < 2 * n; o += 2) {
        const ex = c * p[o] - d * p[o + 1] + tx - q[o], ey = d * p[o] + c * p[o + 1] + ty - q[o + 1], e2 = ex * ex + ey * ey;
        if (e2 < l2) v += 1 - e2 / l2;
      }
      if (v > melhor) { melhor = v; M = [c, -d, tx, d, c, ty, 0, 0, 1]; }
    }
    if (!M) return null;
    const usa = new Uint8Array(n);
    let c = concordam(M, p, q, n, larga, usa);
    for (const [grau, t] of [[6, 2.4], [6, 1.8], [8, 1.5], [8, 1.2], [8, 1], [8, 1]]) {
      if (c < 8) return null;
      const N = ajusta(p, q, usa, n, grau);
      if (!N) break;
      M = N;
      c = concordam(M, p, q, n, tol * t, usa);
    }
    concordam(M, p, q, n, tol, usa);
    // Tem de continuar sendo uma carta: sem espelho, sem esmagar.
    const Q = [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => { const z = M[6] * x + M[7] * y + M[8]; return [(M[0] * x + M[1] * y + M[2]) / z, (M[3] * x + M[4] * y + M[5]) / z]; });
    let area = 0;
    for (let i = 0; i < 4; i++) {
      const a = Q[i], b = Q[(i + 1) % 4], z = Q[(i + 2) % 4];
      if ((b[0] - a[0]) * (z[1] - b[1]) - (b[1] - a[1]) * (z[0] - b[0]) <= 0) return null;
      area += a[0] * b[1] - b[0] * a[1];
    }
    return area / 2 > 0.4 * W * H ? { M, n: c, usa } : null;
  }
  // Fração da carta (grade 4×5) confirmada pelos pontos, contada só onde a imagem
  // oficial tem desenho. Um pedaço vale quando ao menos 15 % dos pontos dele concordam:
  // com um ponto só, a moldura do jogo confirmava a carta errada em 180 das 273 fotos.
  const CX = 4, CY = 5, PARTE_DA_CELULA = 0.15;
  function cobertura(A, m, usa) {
    const cel = (x, y) => Math.min(CY - 1, Math.max(0, ((y / H) * CY) | 0)) * CX + Math.min(CX - 1, Math.max(0, ((x / W) * CX) | 0));
    const tem = new Int32Array(CX * CY), bate = new Int32Array(CX * CY);
    for (let i = 0; i < A.n; i++) tem[cel(A.x[i], A.y[i])]++;
    for (let i = 0; i < m.n; i++) if (usa[i]) bate[cel(m.p[i * 2], m.p[i * 2 + 1])]++;
    let a = 0, b = 0;
    for (let i = 0; i < CX * CY; i++) if (tem[i] >= 4) { a++; if (bate[i] >= Math.max(3, PARTE_DA_CELULA * tem[i])) b++; }
    return a ? b / a : 0;
  }
  // A imagem oficial A contra B (a foto ou outra oficial): a matriz A -> B, quantos
  // pontos concordam e a cobertura.
  function encaixa(A, B, dx, dy, raio, tol) {
    const m = casa(A, B, dx, dy, raio), r = alinha(m, tol);
    return r ? { M: r.M, n: r.n, cob: cobertura(A, m, r.usa) } : { M: null, n: 0, cob: 0 };
  }

  // ── Ladrilhos ──────────────────────────────────────────────────────────────
  // Correlação máxima do ladrilho t×t que começa em T[to] com a imagem J, em volta de
  // J[jo], a até `f` px. `tm`, `tn`: média e norma do ladrilho.
  function encaixe(T, to, tm, tn, J, jo, w, t, f, chega) {
    let m = -1;
    const n = t * t;
    for (let dy = -f; dy <= f; dy++) for (let dx = -f; dx <= f; dx++) {
      let c = 0, s = 0, q = 0;
      for (let y = 0, a = to, b = jo + dy * w + dx; y < t; y++, a += w, b += w) {
        for (let x = 0; x < t; x++) { const j = J[b + x]; c += T[a + x] * j; s += j; q += j * j; }
      }
      const v = q - (s * s) / n;
      if (v <= n) continue;
      const r = (c - tm * s) / (tn * Math.sqrt(v));
      if (r > m) { m = r; if (m >= chega) return m; }
    }
    return m;
  }
  // Acerto fino da matriz M (oficial -> foto): ladrilhos com desenho procuram onde
  // estão de verdade na foto já endireitada, e a matriz é refeita por eles.
  function afina(A, foto, M, f) {
    const im = foto.im ? naFoto(foto, M) : leva(foto, M, W, H, 1), t = 24, p = [], q = [], w8 = [];
    for (let gy = 0; gy < 13; gy++) for (let gx = 0; gx < 9; gx++) {
      const x = 16 + Math.round((gx * (W - t - 32)) / 8), y = 16 + Math.round((gy * (H - t - 32)) / 12), o = y * W + x;
      let s = 0, z = 0;
      for (let b = 0; b < t; b++) for (let a = 0; a < t; a++) { const v = A.g[o + b * W + a]; s += v; z += v * v; }
      const v = z - (s * s) / (t * t);
      if (v < t * t * 144) continue;
      const tm = s / (t * t), tn = Math.sqrt(v);
      let m = -1, mx = 0, my = 0;
      const R = {};
      for (let dy = -f; dy <= f; dy++) for (let dx = -f; dx <= f; dx++) {
        const r = encaixe(A.g, o, tm, tn, im.g, o + dy * W + dx, W, t, 0, 2);
        R[dy * 100 + dx] = r;
        if (r > m) { m = r; mx = dx; my = dy; }
      }
      if (m < 0.6 || Math.abs(mx) === f || Math.abs(my) === f) continue;
      // Fração de pixel: a parábola pelos vizinhos do pico.
      const par = (a, b, c) => { const d = a - 2 * b + c; return d < -1e-6 ? (a - c) / (2 * d) : 0; };
      const X = x + t / 2 - 0.5, Y = y + t / 2 - 0.5, X2 = X + mx + par(R[my * 100 + mx - 1], m, R[my * 100 + mx + 1]), Y2 = Y + my + par(R[(my - 1) * 100 + mx], m, R[(my + 1) * 100 + mx]);
      p.push(X, Y); q.push(X2, Y2); w8.push(m);
    }
    const n = w8.length;
    if (n < 12) return { M, n };
    // O deslocamento medido é na foto já levada pra carta: a correção entra antes de M.
    let usa = new Float32Array(n).fill(1), D = null;
    for (const tol of [3, 2, 1.5]) {
      D = ajusta(p, q, usa, n, 8);
      if (!D) return { M, n };
      if (concordam(D, p, q, n, tol, usa) < 10) return { M, n };
    }
    D = ajusta(p, q, usa, n, 8);
    return D ? { M: norma(vezes(M, D)), n } : { M, n };
  }

  // Duelo entre as edições `As` (imagens no mesmo lugar) pela foto `fo`. Devolve
  // G[i][j]: quanto i se parece mais com a foto do que j, onde as duas diferem.
  const LADO = 24, PASSO = 12, FOLGA = 3, FOLGA_IRMA = 2;
  function duelo(fo, As) {
    const n = As.length, t = LADO, N2 = t * t, G = As.map(() => new Float64Array(n)), P = As.map(() => new Float64Array(n));
    const m = new Float64Array(n), z = new Float64Array(n), d = new Float64Array(n), N = new Float64Array(n);
    for (let y = 16; y < H - t - 16; y += PASSO) for (let x = 16; x < W - t - 16; x += PASSO) {
      const o = y * W + x;
      let fortes = 0;
      for (let i = 0; i < n; i++) {
        const g = As[i];
        let s = 0, q = 0;
        for (let b = 0, k = o; b < t; b++, k += W) for (let a = 0; a < t; a++) { const v = g[k + a]; s += v; q += v * v; }
        m[i] = s / N2; z[i] = Math.sqrt(q - (s * s) / N2); d[i] = z[i] / t;
        if (d[i] > 30) fortes++;
        N[i] = -9;
      }
      if (fortes < 2) continue;
      for (let i = 1; i < n; i++) for (let j = 0; j < i; j++) {
        const c = (Math.min(d[i], d[j]) - 30) / 40;
        if (c <= 0) continue;
        // Iguais ali (a menos de 2 px): o ladrilho não opina.
        const a = encaixe(As[i], o, m[i], z[i], As[j], o, W, t, FOLGA_IRMA, 0.8), b = encaixe(As[j], o, m[j], z[j], As[i], o, W, t, FOLGA_IRMA, 0.8);
        const D = 1 - Math.min(a, b) - 0.2;
        if (D <= 0) continue;
        const w = Math.min(1, D) * Math.min(1, c);
        for (const k of [i, j]) if (N[k] === -9) N[k] = encaixe(As[k], o, m[k], z[k], fo, o, W, t, FOLGA, 2);
        G[i][j] += w * (N[i] - N[j]); P[i][j] += w;
      }
    }
    for (let i = 1; i < n; i++) for (let j = 0; j < i; j++) { const v = P[i][j] > 1e-3 ? G[i][j] / P[i][j] : 0; G[i][j] = v; G[j][i] = -v; }
    return G;
  }

  // ── A conferência ──────────────────────────────────────────────────────────
  // Carta deitada gira 90° no sentido horário, como no índice do motor.
  function deitada(im) {
    const { g, w, h } = im, r = new Uint8Array(w * h);
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o++) r[x * h + h - 1 - y] = g[o];
    return { g: r, w: h, h: w };
  }
  // Imagem oficial (cinza, qualquer tamanho) pronta pra comparar.
  function preparaRef(im) {
    if (im.w > im.h) im = deitada(im);
    const ex = im.w / W, ey = im.h / H, k = ex > 1.4 ? 2 : 1;
    const g = leva(im, [ex, 0, ex / 2 - 0.5, 0, ey, ey / 2 - 0.5, 0, 0, 1], W, H, k);
    const r = { g: desfoca(g.g, W, H, 138, 56, 3), w: W, h: H };
    r.p = pontos(r, 700);
    return r;
  }
  // A carta da foto endireitada pelos cantos da rede (`quad`), com a margem em volta.
  function preparaFoto(im, quad, perspectiva) {
    const h = perspectiva(quad), sx = 1 / W, sy = 1 / H, tx = (0.5 - MX) / W, ty = (0.5 - MY) / H;
    const M = vezes([h[0], h[1], h[2] - 0.5, h[3], h[4], h[5] - 0.5, h[6], h[7], 1], [sx, 0, tx, 0, sy, ty, 0, 0, 1]);
    // (o −0,5 da origem é aproximado sob perspectiva: vale meio pixel no pior canto)
    const lado = (Math.hypot(quad[2] - quad[0], quad[3] - quad[1]) + Math.hypot(quad[4] - quad[6], quad[5] - quad[7])) / 2;
    const g = leva(im, M, FW, FH, lado > W * 1.4 ? 2 : 1), r = { g: desfoca(g.g, FW, FH, 128, 57, 7), w: FW, h: FH };
    r.p = pontos(r, 1150);
    r.im = im; r.P = M;
    return r;
  }
  // A foto no lugar da imagem oficial, tirada do quadro ORIGINAL: o recorte com margem
  // perde a ponta da carta quando a rede erra mais que a margem.
  function naFoto(foto, M) {
    const g = leva(foto.im, vezes(foto.P, M), W, H, 1);
    return { g: desfoca(g.g, W, H, 128, 57, 7), w: W, h: H };
  }
  const RAIO_FOTO = 64, RAIO_IRMA = 28, TOL_FOTO = 4.5, TOL_IRMA = 3;
  // `refs`: imagens preparadas; `certa`: a posição da carta de que o motor tem certeza
  // (null = em dúvida). Devolve:
  //   pontos, cob: por referência; base: a mais confirmada (-1 = não alinhou);
  //   grupo: as que são a mesma arte da base; G: o duelo entre elas.
  function confere(foto, refs, certa, ms) {
    const t0 = agora();
    const e = refs.map((r) => encaixa(r.p, foto.p, MX, MY, RAIO_FOTO, TOL_FOTO));
    const irma = refs.map((r, i) => certa === null || i === certa || encaixa(refs[certa].p, r.p, 0, 0, RAIO_IRMA, TOL_IRMA).cob >= COBERTURA_IRMA);
    let b = -1, mb = 0;
    e.forEach((x, i) => { const v = irma[i] ? x.n * x.cob : 0; if (v > mb) { mb = v; b = i; } });
    const r = { pontos: e.map((x) => x.n), cob: e.map((x) => x.cob), base: b, grupo: b < 0 ? [] : [b], G: [[0]] };
    if (ms) ms.pontos = agora() - t0;
    if (b < 0 || e[b].n < PONTOS_MINIMO) { r.base = -1; r.grupo = []; return r; }
    const t1 = agora(), As = [refs[b].g];
    let fino = null;
    refs.forEach((x, i) => {
      if (i === b || !irma[i]) return;
      const z = encaixa(refs[b].p, x.p, 0, 0, RAIO_IRMA, TOL_IRMA);
      if (!z.M || z.cob < COBERTURA_IRMA) return;
      const M = afina(refs[b], x, z.M, 4).M;
      As.push(leva(x, M, W, H, 1).g); r.grupo.push(i);
    });
    if (ms) ms.irmas = agora() - t1;
    if (As.length > 1) {
      const t2 = agora();
      let M = e[b].M;
      fino = afina(refs[b], foto, M, 6); M = fino.M;
      M = afina(refs[b], foto, M, 4).M;
      const fo = naFoto(foto, M).g;
      if (ms) ms.fino = agora() - t2;
      const t3 = agora();
      r.G = duelo(fo, As);
      if (ms) ms.duelo = agora() - t3;
      r.foto = fo; r.As = As;
    }
    return r;
  }
  const agora = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

  const API = {
    W, H, FW, FH, MX, MY, PONTOS_CERTO, COBERTURA_CERTA, COBERTURA_IRMA, MARGEM_EDICAO, PONTOS_MINIMO,
    cinza, desfoca, leva, reduz, realca, pontos, casa, ajusta, alinha, encaixa, afina, duelo, deitada, preparaRef, preparaFoto, naFoto, confere, inversa, vezes
  };
  (typeof self !== "undefined" ? self : globalThis).TCGScanEdicao = API;
})();
