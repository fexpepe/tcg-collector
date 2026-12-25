// Scanner pela IMAGEM: qual EDIÇÃO é a carta (2026-12-25).
// A rede do scan-motor.js olha a carta em 160 px e reconhece a ARTE. Entre a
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
  // Com o motor seguro, a imagem que nem se parece com a da carta dele (moldura toda
  // diferente) só vira a escolhida com esta vezes mais evidência.
  const VEZES_FORA = 1.5;
  // Vantagem da edição escolhida sobre a segunda pra dizer sozinho.
  const MARGEM_EDICAO = 0.1;
  // Folga do motor sobre a segunda ARTE a partir da qual ele não errou nenhuma carta.
  const FOLGA_DE_SOBRA = 0.15;
  // O quanto a foto se parece com a escolhida, em si, nos pedaços em que as edições
  // diferem (o texto). Daqui pra cima ela está escrita na mesma língua: com a edição
  // certa fora da comparação, 1 em 87 cartas chinesas e nenhuma das 80 japonesas chegou
  // lá. Entre o português e o inglês não serve (letra igual, palavras do mesmo tamanho).
  // E abaixo do MINIMO o texto da foto não é o de nenhuma: a certa não foi comparada.
  // PESO: menos ladrilhos que isso não são texto, são um carimbo ou o número.
  const BATE_CERTO = 0.75, BATE_MINIMO = 0.6, PESO_CERTO = 10;

  // ── Contas de imagem (tudo em cinza, um byte por pixel) ────────────────────
  function cinza(rgba, n) {
    const g = new Uint8Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) g[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    return g;
  }
  // Desfoque pequeno (5 pesos que somam 256), nas duas direções. Tira o ruído da
  // câmera e o serrilhado da imagem oficial, que senão contam como diferença.
  function desfoca(g, w, h, k0, k1, k2) {
    const t = new Uint8Array(g.length), r = new Uint8Array(g.length), W1 = w - 1;
    for (let y = 0; y < h; y++) {
      const o = y * w, fim = o + w - 2;
      for (const x of [0, 1, w - 2, W1]) t[o + x] = (g[o + x] * k0 + (g[o + Math.max(0, x - 1)] + g[o + Math.min(W1, x + 1)]) * k1 + (g[o + Math.max(0, x - 2)] + g[o + Math.min(W1, x + 2)]) * k2 + 128) >> 8;
      for (let p = o + 2; p < fim; p++) t[p] = (g[p] * k0 + (g[p - 1] + g[p + 1]) * k1 + (g[p - 2] + g[p + 2]) * k2 + 128) >> 8;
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
    if (k === 1 && !M[1] && !M[3] && !M[6] && !M[7]) return estica(im, M[0] / M[8], M[2] / M[8], M[4] / M[8], M[5] / M[8], lw, lh);
    const d = im.g, w = im.w, mx = im.w - 1, my = im.h - 1, r = new Uint8Array(lw * lh), n = k * k, soma = k > 1 ? new Uint16Array(lw) : null;
    for (let y = 0; y < lh; y++) {
      const l = y * lw;
      if (soma) soma.fill(0);
      for (let a = 0; a < n; a++) {
        const Y = k === 1 ? y : y + (((a / k) | 0) + 0.5) / k - 0.5, X = k === 1 ? 0 : ((a % k) + 0.5) / k - 0.5;
        let u = M[0] * X + M[1] * Y + M[2], v = M[3] * X + M[4] * Y + M[5], z = M[6] * X + M[7] * Y + M[8];
        for (let x = 0; x < lw; x++, u += M[0], v += M[3], z += M[6]) {
          const i = 1 / z;
          let px = u * i, py = v * i;
          px = px > 0 ? (px < mx ? px : mx) : 0;
          py = py > 0 ? (py < my ? py : my) : 0;
          const ix = px | 0, iy = py | 0, fx = px - ix, p = iy * w + ix, dx = ix < mx ? 1 : 0, dy = iy < my ? w : 0;
          const c0 = d[p] + (d[p + dx] - d[p]) * fx, c1 = d[p + dy] + (d[p + dy + dx] - d[p + dy]) * fx, c = c0 + (c1 - c0) * (py - iy) + 0.5;
          if (soma) soma[x] += c; else r[l + x] = c;
        }
      }
      if (soma) for (let x = 0; x < lw; x++) r[l + x] = soma[x] / n;
    }
    return { g: r, w: lw, h: lh };
  }
  // O mesmo quando só muda a escala (sem giro nem perspectiva): cada linha da origem é
  // esticada uma vez só.
  function estica(im, ax, bx, ay, by, lw, lh) {
    const { g, w, h } = im, r = new Uint8Array(lw * lh), i0 = new Int32Array(lw), i1 = new Int32Array(lw), fx = new Float32Array(lw);
    for (let x = 0; x < lw; x++) { const p = Math.max(0, Math.min(w - 1, ax * x + bx)); i0[x] = p | 0; i1[x] = Math.min(w - 1, i0[x] + 1); fx[x] = p - i0[x]; }
    let A = new Float32Array(lw), B = new Float32Array(lw), ya = -1, yb = -1;
    const linha = (L, y) => { const o = y * w; for (let x = 0; x < lw; x++) { const a = g[o + i0[x]]; L[x] = a + (g[o + i1[x]] - a) * fx[x]; } };
    for (let y = 0, o = 0; y < lh; y++) {
      const p = Math.max(0, Math.min(h - 1, ay * y + by)), y0 = p | 0, y1 = Math.min(h - 1, y0 + 1), f = p - y0;
      if (ya !== y0) { if (yb === y0) { const t = A; A = B; B = t; ya = yb; yb = -1; } else { linha(A, y0); ya = y0; } }
      if (yb !== y1) { linha(B, y1); yb = y1; }
      for (let x = 0; x < lw; x++, o++) r[o] = A[x] + (B[x] - A[x]) * f + 0.5;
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
  const ESCALAS = [0.72, 0.5, 0.36];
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
    let nivel = realca(ESCALAS[0] < 1 ? reduz(im, ESCALAS[0]) : im, Math.round(30 * ESCALAS[0]));
    for (let e = 0; e < ESCALAS.length; e++) {
      if (e) nivel = reduz(nivel, ESCALAS[e] / ESCALAS[e - 1]);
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
      const des = caixa(caixa(g, w, h), w, h), oa = new Int32Array(256), ob = new Int32Array(256);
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
  // Correlação do ladrilho t×t que começa em T[to] com o que começa em J[jo] (as duas
  // imagens têm largura W). `tm`, `tn`: média e norma do ladrilho.
  function semelha(T, to, tm, tn, J, jo, t) {
    const n = t * t;
    let c = 0, s = 0, q = 0;
    for (let y = 0, a = to, b = jo; y < t; y++, a += W, b += W) {
      for (let x = 0; x < t; x++) { const j = J[b + x]; c += T[a + x] * j; s += j; q += j * j; }
    }
    const v = q - (s * s) / n;
    return v <= n ? -1 : (c - tm * s) / (tn * Math.sqrt(v));
  }
  // A maior correlação em volta de J[jo]: primeiro ali e a 2 px nas oito direções,
  // depois os vizinhos do melhor. `chega`: daqui pra cima nem procura mais.
  function procura(T, to, tm, tn, J, jo, t, chega) {
    let m = semelha(T, to, tm, tn, J, jo, t), mx = 0, my = 0;
    if (m >= chega) return m;
    for (let dy = -2; dy <= 2; dy += 2) for (let dx = -2; dx <= 2; dx += 2) {
      if (!dx && !dy) continue;
      const r = semelha(T, to, tm, tn, J, jo + dy * W + dx, t);
      if (r > m) { m = r; mx = dx; my = dy; }
    }
    const x0 = mx, y0 = my;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const r = semelha(T, to, tm, tn, J, jo + (y0 + dy) * W + x0 + dx, t);
      if (r > m) m = r;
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
      // De 2 em 2 px, depois os vizinhos do melhor (com a cruz em volta, pra fração).
      let m = -1, mx = 0, my = 0;
      const R = new Map(), olha = (dx, dy) => {
        const k = dy * 100 + dx;
        let r = R.get(k);
        if (r === undefined) { r = semelha(A.g, o, tm, tn, im.g, o + dy * W + dx, t); R.set(k, r); }
        if (r > m) { m = r; mx = dx; my = dy; }
        return r;
      };
      for (let dy = -f; dy <= f; dy += 2) for (let dx = -f; dx <= f; dx += 2) olha(dx, dy);
      if (m < 0.45) continue;
      for (let volta = 0; volta < 3; volta++) {
        const x0 = mx, y0 = my;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) olha(x0 + dx, y0 + dy);
        if (mx === x0 && my === y0) break;
      }
      if (m < 0.6 || Math.abs(mx) >= f || Math.abs(my) >= f) continue;
      // Fração de pixel: a parábola pelos vizinhos do pico.
      const par = (a, b, c) => { const d = a - 2 * b + c; return d < -1e-6 ? (a - c) / (2 * d) : 0; };
      const X = x + t / 2 - 0.5, Y = y + t / 2 - 0.5, X2 = X + mx + par(olha(mx - 1, my), m, olha(mx + 1, my)), Y2 = Y + my + par(olha(mx, my - 1), m, olha(mx, my + 1));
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

  // Duelo entre duas edições pela foto. Cada ladrilho em que elas diferem vota na que
  // se parece mais com a foto ali. O peso SATURA (diferir 30 % já vale tudo): sem isso
  // um ladrilho só decidia. Na M2a-031 japonesa a pedra atrás do "RR" é escura na carta
  // e clara na imagem oficial, e ganhava do código do set e do número juntos.
  const LADO = 24, PASSO = 12, COLS = Math.ceil((W - LADO - 32) / PASSO), LINS = Math.ceil((H - LADO - 32) / PASSO);
  const DIFERE = [0.1, 0.3], CONTRASTE = [30, 70];
  // Faixa do meio, onde fica a marca SAMPLE das imagens oficiais: no One Piece, no
  // Digimon e no Dragon Ball Super, 1 em cada 8 pares de edições tem marca diferente (ou
  // só uma tem). A carta impressa não tem marca nenhuma, então a edição de imagem limpa
  // ganhava calada (o Curiel comum virava o do Ace Deck). Diferença que atravessa a
  // faixa em mais da metade da largura não vota; carimbo (Pre-Release, Winner) é mais
  // estreito e continua votando.
  const FAIXA = [290, 486], JANELA = 48, COLUNA = 28, COLUNAS_DA_MARCA = 11;
  // Contraste e média de cada ladrilho de uma imagem.
  function mede(g) {
    const n = COLS * LINS, m = new Float32Array(n), z = new Float32Array(n), t = LADO, N2 = t * t;
    for (let l = 0, k = 0; l < LINS; l++) for (let c = 0; c < COLS; c++, k++) {
      let s = 0, q = 0;
      for (let b = 0, o = (16 + l * PASSO) * W + 16 + c * PASSO; b < t; b++, o += W) for (let a = 0; a < t; a++) { const v = g[o + a]; s += v; q += v * v; }
      m[k] = s / N2; z[k] = Math.sqrt(Math.max(0, q - (s * s) / N2));
    }
    return { g, m, z };
  }
  // Onde duas imagens oficiais diferem: ladrilhos que votam e o peso de cada um. `mesma`: é
  // a mesma imagem, sem ladrilho nenhum mudado. Conta também o apagado, que não vota: o
  // carimbo "Release Event" sobre fundo liso não decide a edição, mas mostra que a foto
  // teria o que ver. Em 601 pares, a imagem repetida (até a comprimida outra vez) muda no
  // máximo 6 de contraste e 0,06 de desenho; a menor diferença de verdade passa de 10.
  const MESMA = 7;
  function diferencas(A, B) {
    const ks = [], ws = [], t = LADO, marca = [];
    let mesma = true;
    for (let l = 0, k = 0; l < LINS; l++) for (let c = 0; c < COLS; c++, k++) {
      const da = A.z[k] / t, db = B.z[k] / t, d = Math.min(da, db), y = 16 + l * PASSO, meio = y >= FAIXA[0] && y + t <= FAIXA[1];
      const o = y * W + 16 + c * PASSO, igual = 1 - DIFERE[0];
      if (mesma && Math.max(da, db) > 12) mesma = Math.abs(da - db) < MESMA && (d <= 8 || semelha(A.g, o, A.m[k], A.z[k], B.g, o, t) >= igual);
      // Na faixa da marca conta também o ladrilho liso numa das duas: letra sobre o céu.
      if (meio ? Math.max(da, db) <= 12 : d <= CONTRASTE[0]) continue;
      if (d < 4) { marca.push(y, ((16 + c * PASSO + t / 2) / COLUNA) | 0); continue; }
      let r = procura(A.g, o, A.m[k], A.z[k], B.g, o, t, igual);
      if (r < igual) r = Math.min(r, procura(B.g, o, B.m[k], B.z[k], A.g, o, t, igual));
      const D = 1 - r;
      if (meio && D >= 0.35) marca.push(y, ((16 + c * PASSO + t / 2) / COLUNA) | 0);
      const w = Math.min(1, (D - DIFERE[0]) / (DIFERE[1] - DIFERE[0])) * Math.min(1, (d - CONTRASTE[0]) / (CONTRASTE[1] - CONTRASTE[0]));
      if (D > DIFERE[0] && w > 0) { ks.push(k); ws.push(w); }
    }
    let largura = 0;
    for (let y = FAIXA[0]; y + JANELA <= FAIXA[1]; y += PASSO) {
      const cs = new Set();
      for (let i = 0; i < marca.length; i += 2) if (marca[i] >= y && marca[i] + t <= y + JANELA) cs.add(marca[i + 1]);
      largura = Math.max(largura, cs.size);
    }
    const temMarca = largura >= COLUNAS_DA_MARCA, r = { ks: [], ws: [], marca: temMarca, largura, mesma };
    for (let i = 0; i < ks.length; i++) {
      const y = 16 + ((ks[i] / COLS) | 0) * PASSO;
      if (temMarca && y + t > FAIXA[0] && y < FAIXA[1]) continue;
      r.ks.push(ks[i]); r.ws.push(ws[i]);
    }
    return r;
  }
  // Quanto `i` se parece mais com a foto do que `j` (-1 a 1), onde os dois diferem.
  // `N`: semelhança de cada ladrilho com a foto, já feita pras outras disputas.
  function duelo(fo, As, i, j, dif, N) {
    let g = 0, p = 0;
    const vale = (e, k) => {
      if (N[e][k] < -1) N[e][k] = procura(As[e].g, lugar(k), As[e].m[k], As[e].z[k], fo, lugar(k), LADO, 2);
      return N[e][k];
    };
    for (let q = 0; q < dif.ks.length; q++) { const k = dif.ks[q], w = dif.ws[q]; g += w * (vale(i, k) - vale(j, k)); p += w; }
    return p > 1e-3 ? g / p : 0;
  }
  const lugar = (k) => (16 + ((k / COLS) | 0) * PASSO) * W + 16 + (k % COLS) * PASSO;
  // Torneio: a primeira defende o lugar contra as outras; quem ganha dela assume e
  // enfrenta quem faltou. São umas n disputas em vez de n²/2. Devolve a campeã, a
  // vantagem dela sobre a mais próxima, as disputas feitas (G[i][j], NaN = não houve) e
  // o quanto a foto bate com ela, em si, onde difere de alguma das outras.
  function torneio(fo, As, difs) {
    const n = As.length, G = As.map(() => new Float64Array(n).fill(NaN)), N = As.map(() => new Float32Array(COLS * LINS).fill(-9));
    const luta = (i, j) => {
      if (G[i][j] !== G[i][j]) { const v = duelo(fo, As, Math.min(i, j), Math.max(i, j), difs(Math.min(i, j), Math.max(i, j)), N); G[Math.min(i, j)][Math.max(i, j)] = v; G[Math.max(i, j)][Math.min(i, j)] = -v; }
      return G[i][j];
    };
    let c = 0;
    for (let volta = 0, mudou = true; mudou && volta < n; volta++) {
      mudou = false;
      for (let j = 0; j < n; j++) if (j !== c && luta(c, j) < 0) { c = j; mudou = true; }
    }
    let m = 1, bate = 0, peso = 0;
    const w = new Float32Array(COLS * LINS);
    for (let j = 0; j < n; j++) {
      if (j === c) continue;
      m = Math.min(m, luta(c, j));
      const d = difs(Math.min(c, j), Math.max(c, j));
      d.ks.forEach((k, q) => { w[k] = Math.max(w[k], d.ws[q]); });
    }
    w.forEach((v, k) => { if (v) { bate += v * N[c][k]; peso += v; } });
    return { i: c, margem: m, G, bate: peso ? bate / peso : 0, peso };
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
  // As edições da mesma arte da base, levadas pro lugar dela. Não depende da foto: fica
  // guardado em `memo` pro quadro seguinte da mesma carta.
  function irmas(refs, b, memo) {
    const ja = memo && memo.get(b);
    if (ja) return ja;
    const r = { grupo: [b], As: [mede(refs[b].g)], difs: new Map() };
    refs.forEach((x, i) => {
      if (i === b) return;
      const z = encaixa(refs[b].p, x.p, 0, 0, RAIO_IRMA, TOL_IRMA);
      if (!z.M || z.cob < COBERTURA_IRMA) return;
      r.As.push(mede(leva(x, afina(refs[b], x, z.M, 4).M, W, H, 1).g)); r.grupo.push(i);
    });
    if (memo) memo.set(b, r);
    return r;
  }
  // `refs`: imagens preparadas, uma por ARQUIVO de imagem (duas cartas com a mesma
  // imagem não têm como ser separadas aqui); `certa`: a posição da carta de que o motor
  // tem certeza, null se ele está em dúvida. Devolve:
  //   pontos, cob: por referência; base: a mais confirmada (-1 = nenhuma alinhou);
  //   grupo: as edições da mesma arte; i: a escolhida; margem: a vantagem dela;
  //   mesma: por edição do grupo, se a imagem oficial é igual à da escolhida;
  //   bate, peso: a semelhança da foto com ela em si, e em quanto texto foi medida;
  //   M: da base (560 × 784) pra foto preparada, e com ela se acha qualquer pedaço da carta.
  function confere(foto, refs, certa, memo, ms) {
    const t0 = agora(), e = refs.map((r) => encaixa(r.p, foto.p, MX, MY, RAIO_FOTO, TOL_FOTO));
    const r = { pontos: e.map((x) => x.n), cob: e.map((x) => x.cob), base: -1, grupo: [], i: -1, margem: 0, G: [], mesma: [], bate: 0, peso: 0, M: null };
    if (ms) ms.pontos = agora() - t0;
    const da = certa === null ? null : irmas(refs, certa, memo).grupo;
    let mb = 0;
    e.forEach((x, i) => { const v = (x.n * x.cob) / (!da || da.includes(i) ? 1 : VEZES_FORA); if (v > mb) { mb = v; r.base = i; } });
    if (r.base < 0 || e[r.base].n < PONTOS_MINIMO) { r.base = -1; return r; }
    const t1 = agora(), b = r.base, g = irmas(refs, b, memo);
    r.grupo = g.grupo;
    if (ms) ms.irmas = agora() - t1;
    r.M = e[b].M;
    if (g.grupo.length < 2) { r.i = b; r.margem = 1; r.mesma = [true]; return r; }
    const t2 = agora();
    r.M = afina(refs[b], foto, r.M, 6).M;
    r.M = afina(refs[b], foto, r.M, 4).M;
    const fo = naFoto(foto, r.M).g;
    if (ms) ms.fino = agora() - t2;
    const t3 = agora(), difs = (i, j) => { const k = i * 100 + j; if (!g.difs.has(k)) g.difs.set(k, diferencas(g.As[i], g.As[j])); return g.difs.get(k); };
    const v = torneio(fo, g.As, difs);
    r.i = g.grupo[v.i]; r.margem = v.margem; r.G = v.G; r.bate = v.bate; r.peso = v.peso;
    r.mesma = g.grupo.map((x, j) => j === v.i || difs(Math.min(v.i, j), Math.max(v.i, j)).mesma);
    if (ms) ms.duelo = agora() - t3;
    return r;
  }
  // O que fazer com a conferência. `seguro` e `folga`: o que o motor achou.
  //   "certo": é a `r.i`, diz sozinho; "edicao": a carta é essa, falta a edição;
  //   "carta": nem a carta está certa; "fica": não deu pra conferir, mas o motor tinha
  //   folga de sobra, então vale o que ele disse.
  function decide(r, seguro, folga) {
    const cob = r.grupo.length ? Math.max(...r.grupo.map((i) => r.cob[i])) : 0;
    if (r.base < 0 || r.pontos[r.base] < PONTOS_CERTO || cob < COBERTURA_CERTA) return seguro && folga >= FOLGA_DE_SOBRA ? "fica" : "carta";
    return r.margem >= MARGEM_EDICAO && !nenhuma(r) ? "certo" : "edicao";
  }
  // O texto da foto não é o de nenhuma das comparadas?
  function nenhuma(r) { return r.peso >= PESO_CERTO && r.bate < BATE_MINIMO; }
  const agora = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

  const API = {
    W, H, FW, FH, MX, MY, PONTOS_CERTO, COBERTURA_CERTA, COBERTURA_IRMA, MARGEM_EDICAO, PONTOS_MINIMO, BATE_CERTO, BATE_MINIMO, PESO_CERTO,
    cinza, desfoca, leva, reduz, realca, pontos, casa, ajusta, alinha, FOLGA_DE_SOBRA, encaixa, afina, mede, diferencas, torneio, deitada, preparaRef, preparaFoto, naFoto, confere, decide, nenhuma, inversa, vezes
  };
  (typeof self !== "undefined" ? self : globalThis).TCGScanEdicao = API;
})();
