// Scanner pela IMAGEM: o motor (Fase 3 do docs/PLANO-SCANNER-2.md, 2026-12-23).
// Roda num Web Worker criado pelo src/scan.js, só quando o scanner abre: as redes
// ocupam o processador por centenas de ms, e na página isso travaria o vídeo da
// câmera e o toque.
//
// O caminho de uma foto:
//   1. a rede dos CANTOS acha as quatro pontas da carta em volta da moldura, e
//      olha de novo mais de perto (duas passadas);
//   2. a carta sai endireitada em 160×224, de pé e de ponta-cabeça;
//   3. a rede da CARTA devolve 256 números (a "impressão") de cada recorte;
//   4. as impressões do jogo, publicadas pelo scripts/scan-indice.mjs, dizem quais
//      são as mais parecidas;
//   5. a EDIÇÃO (inglesa, japonesa, reimpressão: a mesma arte) sai de comparar a foto
//      de perto com a imagem oficial de cada uma (src/scan-edicao.js, 2026-12-25);
//   6. e, quando só o número separa duas edições, de ler o número (src/scan-numero.js).
// A foto não sai do aparelho: o que desce são as redes, o índice e as imagens das
// cartas, e o que sobe é o pedido dos números das candidatas.
//
// O MESMO arquivo é o worker e a biblioteca das contas: fora de um worker (os
// testes, em tests/scan-motor.test.mjs) ele só publica as funções.
(function () {
  "use strict";

  const LARG = 160, ALT = 224, DIM = 256;
  const MEDIA = [0.485, 0.456, 0.406], DESVIO = [0.229, 0.224, 0.225];
  const CDN = "https://img.sleevu.app/";
  const VENDOR = "/assets/vendor/onnxruntime-web-1.31.1/";
  // Bytes do WASM comprimido, só pro total do progresso (a resposta confere sozinha:
  // gzip truncado não abre).
  const VENDOR_BYTES = 3799557;
  const CACHE = "tcg-scan-v1";
  // A rede que lê o número. Mora no próprio site, e não no CDN com as outras: não depende
  // do índice, então troca junto com o código (arquivo novo, nome novo).
  const NUMERO = "/assets/scan/numero-r1.onnx", NUMERO_BYTES = 502613;

  // ── Regras medidas nas 273 fotos reais (2026-12-23) ────────────────────────
  // FOLGA é a distância entre a 1ª carta e a 1ª de OUTRA arte. É ela que diz se dá
  // pra confiar: a nota sozinha cai com sombra e reflexo mesmo quando a carta é a
  // certa. Com folga de 0,05 pra cima o scanner responde 93 % das fotos e erra
  // menos de 1 % delas; abaixo disso a carta sai "em dúvida", com as opções.
  const FOLGA_CERTA = 0.05;
  // Só com o índice compacto (sem rede pra buscar os números cheios) o corte sobe.
  const FOLGA_COMPACTO = 0.062;
  // Duas cartas com semelhança daqui pra cima são a MESMA arte (reimpressão, outro
  // idioma): não contam como rivais, viram opções de versão.
  const MESMA_ARTE = 0.8;
  // Nota fraca pede folga de sobra. Os três erros sem aviso do banco eram fotos com
  // reflexo ou tortas, de nota 0,39 a 0,50 e folga até 0,13; com este piso sobra um,
  // e a carta que não está no índice deixa de sair como certeza.
  const NOTA_CERTA = 0.45, FOLGA_ALTA = 0.15;
  // Abaixo disto e sem folga não há carta no quadro. A certa mais fraca do banco
  // tirou 0,35; mesa, mão e fundo ficam em volta de 0,43, sempre sem folga.
  const NOTA_MINIMA = 0.42;
  // Leitura em ETAPAS: a maioria das fotos se resolve com 2 passadas da rede, e só
  // a duvidosa paga as outras. `[recortes, folga que encerra]`. Rodar sempre os 18
  // recortes dava o mesmo acerto e custava 5 vezes mais tempo.
  const ETAPAS = [[["q2"], 0.13], [["q1", "q2+", "q2-"], 0.08], [["g100", "g92", "g85", "g70", "g55"], 9]];
  // Diferença entre os dois sentidos (de pé e de ponta-cabeça) que aposenta o pior.
  const TROCA_SENTIDO = 0.05;
  // Candidatas que o índice compacto manda pro detalhado, por sentido. Com 24 o
  // acerto é o mesmo de 100, e a leitura faz uns 15 pedidos pequenos em vez de 60.
  const CANDIDATAS = 24;
  // Jogo cujo índice detalhado cabe nisto desce inteiro, e a leitura não precisa mais
  // da rede. Maior que isto, desce o compacto (1/7 do tamanho) e só os números das
  // candidatas são pedidos a cada leitura: o Magic inteiro seriam 26 MB.
  const TETO_INTEIRO = 1300000;
  // Cartas a comparar de perto. IRMA: semelhança com a 1ª pra ser talvez outra edição
  // dela; mais baixa que a MESMA_ARTE porque a de moldura diferente fica em volta de
  // 0,7, e quem resolve é a comparação. Doze bastam: só 2 a 3 % das cartas do
  // Magic, do Pokémon e do Yu-Gi-Oh têm mais edições que isso, e nelas a pessoa escolhe.
  const IRMA = 0.65, TETO_IRMAS = 12, PRIMEIRAS = 8;
  // Prazo das imagens da conferência, e quantas já prontas ficam na memória (0,5 MB
  // cada): quem abre um booster vê as mesmas cartas de novo.
  const PRAZO_IMAGENS = 3000, TETO_PRONTAS = 40, TETO_MEMOS = 8;
  // Pedidos de trecho: linhas vizinhas (até este vão) saem juntas, e o conjunto tem
  // prazo — rede ruim não segura a leitura, que segue só com o compacto.
  const VAO_TRECHO = 12, PRAZO_TRECHOS = 2500;

  // ── Geometria ──────────────────────────────────────────────────────────────
  // Quadriláteros são [x0,y0, x1,y1, x2,y2, x3,y3]: em cima à esquerda, em cima à
  // direita, embaixo à direita, embaixo à esquerda, em px do quadro.
  // Retângulo da moldura [x, y, w, h] ampliado (ou reduzido) por `e` em volta do centro.
  function quadDaGuia(g, e) {
    const cx = g[0] + g[2] / 2, cy = g[1] + g[3] / 2, w = (g[2] * e) / 2, h = (g[3] * e) / 2;
    return [cx - w, cy - h, cx + w, cy - h, cx + w, cy + h, cx - w, cy + h];
  }
  function ampliaQuad(q, e) {
    const cx = (q[0] + q[2] + q[4] + q[6]) / 4, cy = (q[1] + q[3] + q[5] + q[7]) / 4;
    return q.map((v, i) => (i % 2 ? cy + (v - cy) * e : cx + (v - cx) * e));
  }
  const dist = (q, a, b) => Math.hypot(q[a * 2] - q[b * 2], q[a * 2 + 1] - q[b * 2 + 1]);
  // Área de procura da 2ª olhada: um retângulo de pé em volta do que a 1ª achou, na
  // proporção de uma carta (a 1ª pode ter cortado a altura) e com a folga `e`.
  function voltaDoQuad(q, e) {
    const cx = (q[0] + q[2] + q[4] + q[6]) / 4, cy = (q[1] + q[3] + q[5] + q[7]) / 4;
    const w0 = (dist(q, 1, 0) + dist(q, 2, 3)) / 2, h = Math.max((dist(q, 3, 0) + dist(q, 2, 1)) / 2, w0 * 1.4), w = h / 1.4;
    return quadDaGuia([cx - w / 2, cy - h / 2, w, h], e);
  }
  // Perspectiva que leva o quadrado unitário ao quadrilátero: [a b c d e f g h], com
  // x = (a·u + b·v + c) / (g·u + h·v + 1). A forma fechada (Heckbert) evita resolver
  // um sistema 8×8. Quadrilátero degenerado cai na afim.
  function perspectiva(q) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1;
    const g = den ? (sx * dy2 - dx2 * sy) / den : 0, h = den ? (dx1 * sy - sx * dy1) / den : 0;
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
  }
  function ponto(H, u, v) {
    const w = H[6] * u + H[7] * v + 1;
    return [(H[0] * u + H[1] * v + H[2]) / w, (H[3] * u + H[4] * v + H[5]) / w];
  }
  // A rede devolve os cantos de -1 a 1 dentro da área de procura.
  function cantosDaRede(p, procura) {
    const H = perspectiva(procura), q = [];
    for (let i = 0; i < 4; i++) { const c = ponto(H, (p[i * 2] + 1) / 2, (p[i * 2 + 1] + 1) / 2); q.push(c[0], c[1]); }
    return q;
  }
  // TEM CARTA AÍ? (2026-12-25) A rede dos cantos responde sempre, e a das artes sempre acha
  // alguma parecida: em 819 recortes sem carta (mesa e mão, tirados das fotos de teste), 146
  // saíram com palpite e 48 deles como certeza. Carta de verdade tem a forma de uma e quatro
  // lados onde a luz muda. Isto olha os dois nos cantos que a rede apontou: passam 271 das
  // 273 fotos e 41 dos 819 recortes. Não é veto, porque carta preta em mesa preta não tem
  // contorno: sem ele, quem prova que é carta é a imagem oficial encaixando na foto (nas
  // outras duas fotos são 55 pontos ou mais; nos recortes sem carta, 16 no máximo).
  //
  // A FORMA: a proporção de uma carta, vista quase de frente e quase em pé (ou de
  // ponta-cabeça), do tamanho da moldura e no meio dela.
  function formaDeCarta(q, guia) {
    const cima = dist(q, 0, 1), dir = dist(q, 1, 2), baixo = dist(q, 2, 3), esq = dist(q, 3, 0), w = (cima + baixo) / 2, h = (dir + esq) / 2;
    if (!cima || !dir || !baixo || !esq) return false;
    const graus = 180 / Math.PI, prop = (w / h) / (63 / 88), giro = Math.abs(Math.atan2(q[3] - q[1], q[2] - q[0]) * graus);
    for (let i = 0; i < 4; i++) {
      const o = i * 2, a = ((i + 3) % 4) * 2, b = ((i + 1) % 4) * 2;
      const ax = q[a] - q[o], ay = q[a + 1] - q[o + 1], bx = q[b] - q[o], by = q[b + 1] - q[o + 1];
      if (Math.abs(Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by))))) * graus - 90) > 16) return false;
    }
    const cx = (q[0] + q[2] + q[4] + q[6]) / 4, cy = (q[1] + q[3] + q[5] + q[7]) / 4;
    return prop > 0.78 && prop < 1.3 && Math.min(giro, 180 - giro) < 20
      && w > guia[2] * 0.5 && w < guia[2] * 1.25
      && Math.abs(cx - guia[0] - guia[2] / 2) < guia[2] * 0.22 && Math.abs(cy - guia[1] - guia[3] / 2) < guia[3] * 0.22
      && Math.abs(Math.log(cima / baixo)) < 0.32 && Math.abs(Math.log(esq / dir)) < 0.32;
  }
  // Os LADOS: em volta de cada um (a rede erra uns 3 % da largura, e a carta pode estar
  // curvada), procura a reta em que o cinza de fora mais se separa do de dentro, sempre pro
  // mesmo lado da escala. A diferença é medida contra o contraste da própria arte, então
  // vale igual com pouca luz. O pior dos quatro não conta: a mão ou a sombra apagam um.
  const LADO_VISIVEL = 0.15;
  function contorno(im, q, guia) {
    if (!formaDeCarta(q, guia)) return false;
    const d = im.data, W = im.w, H = im.h, cinza = (i) => d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    const le = (x, y) => {
      x = Math.round(x); y = Math.round(y);
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return NaN;
      const i = y * W + x;
      return (cinza(i) * 2 + cinza(i - 1) + cinza(i + 1) + cinza(i - W) + cinza(i + W)) / 6;
    };
    let n = 0, s = 0, s2 = 0;
    for (let i = 1; i < 20; i++) {
      for (let j = 1; j < 20; j++) {
        const u = i / 20, v = j / 20, em = (k) => (q[k] * (1 - u) + q[k + 2] * u) * (1 - v) + (q[(k + 6) % 8] * (1 - u) + q[k + 4] * u) * v, c = le(em(0), em(1));
        if (c === c) { n++; s += c; s2 += c * c; }
      }
    }
    const conteudo = n ? Math.sqrt(Math.max(1, s2 / n - (s / n) * (s / n))) : 1;
    const larg = (dist(q, 0, 1) + dist(q, 2, 3)) / 2, raio = Math.max(4, larg * 0.03), vao = Math.max(1.5, larg * 0.006);
    const cx = (q[0] + q[2] + q[4] + q[6]) / 4, cy = (q[1] + q[3] + q[5] + q[7]) / 4, PONTOS = 48, TRECHOS = 6;
    const lados = [0, 1, 2, 3].map((k) => {
      const x0 = q[k * 2], y0 = q[k * 2 + 1], dx = q[(k * 2 + 2) % 8] - x0, dy = q[(k * 2 + 3) % 8] - y0, L = Math.hypot(dx, dy);
      const fora = (x0 + dx / 2 - cx) * -dy + (y0 + dy / 2 - cy) * dx < 0 ? -1 : 1, nx = (-dy / L) * fora, ny = (dx / L) * fora;
      let maior = 0;
      for (let p = -raio; p <= raio; p += 1.5) {
        for (let g = -0.6; g < 0.7; g += 0.3) {
          const soma = new Float64Array(TRECHOS), tem = new Uint8Array(TRECHOS);
          for (let i = 0; i < PONTOS; i++) {
            const t = 0.14 + (0.72 * i) / (PONTOS - 1), o = p + g * raio * (t - 0.5) * 2, x = x0 + dx * t + nx * o, y = y0 + dy * t + ny * o;
            const v = le(x + nx * vao, y + ny * vao) - le(x - nx * vao, y - ny * vao), z = Math.floor((i / PONTOS) * TRECHOS);
            if (v === v) { soma[z] += v; tem[z]++; }
          }
          let mais = 0, menos = 0, vistos = 0;
          for (let z = 0; z < TRECHOS; z++) if (tem[z] >= 4) { const m = soma[z] / tem[z]; vistos++; if (m > 0) mais += m; else menos -= m; }
          if (vistos >= 3) maior = Math.max(maior, (Math.max(mais, menos) - Math.min(mais, menos) * 0.5) / TRECHOS);
        }
      }
      return maior;
    }).sort((a, b) => a - b);
    return lados[1] / conteudo > LADO_VISIVEL;
  }
  // Recorta `q` do quadro (RGBA) endireitado em 160×224, já no formato da rede
  // (planar, normalizado), na posição `i` do lote. Com `virado`, grava também a
  // versão de ponta-cabeça em i+1: é a mesma conta lida de trás pra frente.
  // Cada pixel é a média de k×k amostras: com uma só, a carta grande na foto perdia
  // o traço fino e a impressão piorava.
  function recorta(im, q, lote, i, virado) {
    const H = perspectiva(q), d = im.data, W = im.w, n = LARG * ALT, mx = im.w - 1, my = im.h - 1;
    const k = Math.max(1, Math.min(3, Math.round(((dist(q, 0, 1) + dist(q, 3, 2)) / 2) / LARG)));
    const o = i * n * 3, o2 = o + n * 3, div = k * k * 255;
    for (let y = 0, j = 0; y < ALT; y++) {
      for (let x = 0; x < LARG; x++, j++) {
        let r = 0, g = 0, b = 0;
        for (let a = 0; a < k; a++) {
          const v = (y + (a + 0.5) / k) / ALT;
          for (let c = 0; c < k; c++) {
            const u = (x + (c + 0.5) / k) / LARG, w = H[6] * u + H[7] * v + 1;
            // Fora do quadro repete a borda (a carta pode encostar na beira da foto).
            let px = (H[0] * u + H[1] * v + H[2]) / w - 0.5, py = (H[3] * u + H[4] * v + H[5]) / w - 0.5;
            px = px > 0 ? (px < mx ? px : mx) : 0;
            py = py > 0 ? (py < my ? py : my) : 0;
            const ix = px | 0, iy = py | 0, fx = px - ix, fy = py - iy;
            const p = (iy * W + ix) * 4, dx = ix < mx ? 4 : 0, dy = iy < my ? W * 4 : 0;
            const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
            r += d[p] * w00 + d[p + dx] * w10 + d[p + dy] * w01 + d[p + dx + dy] * w11;
            g += d[p + 1] * w00 + d[p + dx + 1] * w10 + d[p + dy + 1] * w01 + d[p + dx + dy + 1] * w11;
            b += d[p + 2] * w00 + d[p + dx + 2] * w10 + d[p + dy + 2] * w01 + d[p + dx + dy + 2] * w11;
          }
        }
        r = (r / div - MEDIA[0]) / DESVIO[0];
        g = (g / div - MEDIA[1]) / DESVIO[1];
        b = (b / div - MEDIA[2]) / DESVIO[2];
        lote[o + j] = r; lote[o + n + j] = g; lote[o + 2 * n + j] = b;
        if (virado) { const z = n - 1 - j; lote[o2 + z] = r; lote[o2 + n + z] = g; lote[o2 + 2 * n + z] = b; }
      }
    }
  }

  // ── Impressões ─────────────────────────────────────────────────────────────
  // Fatia a saída da rede em vetores de comprimento 1.
  function vetores(saida, n) {
    const r = [];
    for (let i = 0; i < n; i++) {
      const v = Float32Array.from(saida.subarray(i * DIM, (i + 1) * DIM));
      let s = 0;
      for (let j = 0; j < DIM; j++) s += v[j] * v[j];
      s = Math.sqrt(s) || 1;
      for (let j = 0; j < DIM; j++) v[j] /= s;
      r.push(v);
    }
    return r;
  }
  // Uma linha do índice detalhado (int8) contra um vetor da foto: o cosseno.
  function nota8(v, bin, o) {
    let s = 0, q = 0;
    for (let j = 0; j < DIM; j++) { const b = bin[o + j]; s += v[j] * b; q += b * b; }
    return q ? s / Math.sqrt(q) : 0;
  }
  // Semelhança entre duas linhas int8.
  function semelhanca8(a, b) {
    let ab = 0, aa = 0, bb = 0;
    for (let j = 0; j < DIM; j++) { ab += a[j] * b[j]; aa += a[j] * a[j]; bb += b[j] * b[j]; }
    return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
  }
  // Índice INTEIRO: a nota das `n` cartas contra o vetor.
  function notasInteiro(v, bin, n) {
    const r = new Float32Array(n);
    for (let i = 0, o = 0; i < n; i++, o += DIM) r[i] = nota8(v, bin, o);
    return r;
  }
  // Índice COMPACTO: cada carta são 256 sinais (32 bytes). Uma tabela por byte já
  // traz a soma dos 8 números da foto com cada combinação de sinais, e a nota da
  // carta vira 32 consultas em vez de 256 contas.
  function notasCompacto(v, bits, n) {
    const T = new Float32Array(32 * 256);
    for (let b = 0; b < 32; b++) {
      for (let x = 0; x < 256; x++) {
        let s = 0;
        for (let k = 0; k < 8; k++) s += x & (128 >> k) ? v[b * 8 + k] : -v[b * 8 + k];
        T[b * 256 + x] = s / 16;
      }
    }
    const r = new Float32Array(n);
    for (let i = 0, o = 0; i < n; i++) {
      let s = 0;
      for (let t = 0; t < 8192; t += 256) s += T[t + bits[o++]];
      r[i] = s;
    }
    return r;
  }
  // As três melhores notas de cada carta entre os recortes já vistos, e a média
  // delas. Um recorte sozinho pode acertar a carta errada por acaso; três, não.
  function acumulador(n) {
    const a = new Float32Array(n).fill(-9), b = new Float32Array(n).fill(-9), c = new Float32Array(n).fill(-9);
    let vistos = 0;
    return {
      soma(notas) {
        vistos++;
        for (let i = 0; i < n; i++) {
          const x = notas[i];
          if (x > a[i]) { c[i] = b[i]; b[i] = a[i]; a[i] = x; }
          else if (x > b[i]) { c[i] = b[i]; b[i] = x; }
          else if (x > c[i]) c[i] = x;
        }
      },
      nota: (i) => (vistos >= 3 ? (a[i] + b[i] + c[i]) / 3 : vistos === 2 ? (a[i] + b[i]) / 2 : a[i])
    };
  }
  // Posições das `k` maiores notas, da maior pra menor. Só guarda o que entra no
  // corte: ordenar 100 mil notas levaria mais tempo que calculá-las.
  function maiores(n, nota, k) {
    const v = [], p = [];
    for (let i = 0; i < n; i++) {
      const x = nota(i);
      if (v.length === k && x <= v[k - 1]) continue;
      let lo = 0, hi = v.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (v[m] >= x) lo = m + 1; else hi = m; }
      v.splice(lo, 0, x); p.splice(lo, 0, i);
      if (v.length > k) { v.pop(); p.pop(); }
    }
    return p;
  }
  // Onde uma carta fica entre todas as do jogo dela: a fração das que pontuaram mais (0: a
  // 1ª; 1: não está lá). Só o jogo dela, mesmo na busca em todos: cartas do mesmo jogo se
  // parecem, e no meio de 420 mil qualquer uma ficaria entre as primeiras. `grupos`:
  // [{ jogo, n, ids, pos, nota }], com `pos` só no compacto (posição -> linha dos ids).
  function postoDaCarta(grupos, jogo, id) {
    const dele = grupos.filter((g) => g.jogo === jogo);
    let dela = -9, n = 0, acima = 0;
    dele.forEach((g) => {
      const linha = g.ids.indexOf(id), i = linha < 0 || !g.pos ? linha : g.pos.indexOf(linha);
      if (i >= 0) dela = Math.max(dela, g.nota(i));
    });
    if (dela <= -9) return 1;
    dele.forEach((g) => { for (let i = 0; i < g.n; i++) if (g.nota(i) > dela) acima++; n += g.n; });
    return acima / n;
  }
  // Das candidatas já em ordem ([{ nota, linha }], linha = int8 ou null), a folga da
  // 1ª e quais são a mesma arte que ela. Sem as linhas (só o compacto, sem rede) vale
  // a distância pra 2ª, e nenhuma é dada como a mesma arte.
  function folgaDe(cands) {
    if (!cands.length) return { folga: 0, mesma: [] };
    const um = cands[0], mesma = cands.map((c, i) => i === 0 || !!(um.linha && c.linha && semelhanca8(um.linha, c.linha) >= MESMA_ARTE));
    const rival = cands.findIndex((c, i) => !mesma[i]);
    return { folga: um.nota - (rival < 0 ? cands[cands.length - 1].nota : cands[rival].nota), mesma };
  }
  // O que dizer da leitura. `compacto`: faltou o detalhado de alguma candidata.
  function veredito(nota, folga, compacto) {
    if (folga >= (compacto ? FOLGA_COMPACTO : FOLGA_CERTA) && (nota >= NOTA_CERTA || folga >= FOLGA_ALTA)) return "certo";
    return nota < NOTA_MINIMA ? "nada" : "duvida";
  }

  // Quais cartas comparar de perto. `achados`: as da leitura, em ordem ([{ jogo, id,
  // mesma }]); `irmas`: as do índice parecidas com a 1ª ([{ jogo, id, sim }]), que a
  // foto pode ter deixado fora da leitura. Arte certa: só as edições dela. Em dúvida: as
  // primeiras e as edições da 1ª. `sobra`: há mais edições do que as que vão comparadas,
  // e aí a comparação não pode decidir sozinha. Uma edição só e folga de sobra não têm
  // o que conferir: lista vazia, e nada é baixado.
  function aConferir(certo, folga, achados, irmas) {
    const quais = [], tem = new Set(), chave = (x) => x.jogo + ":" + x.id;
    const poe = (x) => { if (!tem.has(chave(x))) { tem.add(chave(x)); quais.push({ jogo: x.jogo, id: x.id }); } };
    achados.filter((a) => !certo || a.mesma).slice(0, PRIMEIRAS).forEach(poe);
    irmas.filter((x) => x.sim >= IRMA).sort((a, b) => b.sim - a.sim).slice(0, TETO_IRMAS).forEach(poe);
    const sobra = irmas.some((x) => x.sim >= MESMA_ARTE && !tem.has(chave(x)));
    return certo && quais.length < 2 && folga >= FOLGA_ALTA ? { quais: [], sobra: false } : { quais, sobra };
  }
  // A VERSÃO DA COMUM (2026-12-25): a loja usa a foto da carta comum na foil do mesmo set
  // ("Nome" e "Nome (Foil)") e, enquanto não chega a foto com o carimbo, na promoção de
  // lançamento, com o mesmo número. Com a imagem repetida nada na foto separa as duas, e
  // perguntar em cada carta de um booster cansa: vale a comum, e a outra fica nas opções.
  // Reimpressão ("2nd Edition", "25th Anniversary") é outra edição, com outro preço, e segue
  // virando pergunta.
  const LANCAMENTO = /\b(pre-?release|release event)\b/i;
  function versaoDa(c, comum) {
    if (!c.nome || !comum.nome || !c.numero || c.numero !== comum.numero || c.jogo !== comum.jogo) return false;
    if (c.setId === comum.setId) return c.nome.indexOf(comum.nome) === 0 && /^\s*[([].*[)\]]\s*$/.test(c.nome.slice(comum.nome.length));
    return LANCAMENTO.test(c.set) && !LANCAMENTO.test(comum.set);
  }
  // Da comparação das IMAGENS (`r`, do TCGScanEdicao.confere) pra resposta em CARTAS.
  // `de`: por imagem comparada, as posições em `cartas` que a usam. `parente(i, j)`: a
  // carta i pode ser outra edição da j (j -1: a 1ª da leitura). `sobra`: há edições que
  // nem couberam na comparação.
  function conclui(E, { r, seguro, folga, cartas, de, parente, sobra }) {
    // A chinesa sem imagem própria usa a da inglesa (9,5 mil cartas do Pokémon): as duas
    // empatariam sempre. Se o TEXTO da foto bate com o da escolhida, não é ela.
    const c = r.grupo.indexOf(r.i), mesmaLingua = r.bate >= E.BATE_CERTO && r.peso >= E.PESO_CERTO, ordem = [];
    r.grupo.forEach((x, j) => de[x].forEach((i) => {
      const atras = j === c ? 0 : r.G[c][j], fora = !!cartas[i].emprestada;
      ordem.push({ i, atras, fora, imagem: r.mesma[j] ? c : j, empate: atras < E.MARGEM_EDICAO && !(fora && mesmaLingua), disputa: atras < LONGE && !(fora && mesmaLingua) });
    }));
    // Entre as empatadas de imagem repetida, a que é versão de outra sai do empate e vem logo
    // depois dele.
    const versoes = ordem.filter((x) => x.empate && ordem.some((y) => y.empate && y.imagem === x.imagem && versaoDa(cartas[x.i], cartas[y.i]))), lugar = (x) => (x.empate ? 0 : x.versao ? 1 : 2);
    versoes.forEach((x) => { x.versao = true; x.empate = false; });
    ordem.sort((a, b) => lugar(a) - lugar(b) || a.atras - b.atras || a.fora - b.fora);
    // Sem elas, a vantagem da escolhida é sobre a primeira das outras.
    const margem = versoes.length ? Math.min(1, ...ordem.slice(1).filter((x) => !x.versao && !(x.fora && mesmaLingua)).map((x) => x.atras)) : r.margem;
    let diz = E.decide(Object.assign({}, r, { margem }), seguro, folga);
    // Não dá pra dizer sozinho se pode ser: a edição cuja imagem não veio; a que nem
    // coube na comparação; a de imagem emprestada, se o texto não desmentiu; e a que
    // divide o arquivo de imagem com a escolhida (o empate).
    const tem = new Set(de.flat()), soltas = ordem.length ? cartas.map((x, i) => i).filter((i) => !tem.has(i) && parente(i, ordem[0].i)) : [];
    if (diz === "certo") {
      if (soltas.length || sobra || (!mesmaLingua && ordem.some((x) => x.fora)) || ordem.filter((x) => x.empate).length > 1) diz = "edicao";
    }
    return { diz, ordem, soltas, outra: ordem.length > 0 && !parente(ordem[0].i, -1), nenhuma: E.nenhuma(r) };
  }
  // Vale ler o NÚMERO da carta? Quando as edições em disputa têm números diferentes: as que
  // a comparação deixou a menos de LONGE da escolhida e as que ficaram sem imagem. Vale
  // também pra confirmar a resposta certa: entre reimpressões do mesmo idioma a imagem
  // decide por um borrão (a certa chegou a perder por 0,2), e as de outro idioma ficam a
  // mais de 0,35. `fim`: o que o conclui devolveu. Devolve { jogo, quais, textos }: as
  // posições em `cartas` que disputam e o número de cada uma.
  const LONGE = 0.25;
  function aLer(N, { fim, cartas }) {
    if (!fim.ordem.length || (fim.diz !== "edicao" && fim.diz !== "certo")) return null;
    const jogo = cartas[fim.ordem[0].i].jogo, quais = fim.ordem.filter((o) => o.disputa).map((o) => o.i).concat(fim.soltas).filter((i) => cartas[i].jogo === jogo);
    const textos = N.textosDe(jogo, quais.map((i) => cartas[i].numero));
    return textos && { jogo, quais, textos };
  }
  // Do número lido pra resposta. `lidas`: as edições (posições em `cartas`) que têm esse
  // número. A brasileira e a inglesa dividem o número, e quem separa as duas é o texto:
  // valem as que não ficaram atrás de outra das lidas, e sobrando uma é ela. A pessoa decide
  // quando o número desmente uma resposta que estava certa e quando há edições que nem foram
  // comparadas (`sobra`).
  function comONumero(E, { fim, lidas, sobra }) {
    if (!lidas.length) return { diz: fim.diz, quais: [] };
    const de = new Map(fim.ordem.map((o) => [o.i, o.atras])), perto = Math.min(...lidas.map((i) => (de.has(i) ? de.get(i) : 99))), versoes = new Set(fim.ordem.filter((o) => o.versao).map((o) => o.i));
    // A que ficou sem imagem não perdeu de ninguém. A versão tem o número da comum, que está
    // entre as lidas também: vale a comum.
    const quais = lidas.filter((i) => !versoes.has(i) && (!de.has(i) || de.get(i) - perto < E.MARGEM_EDICAO));
    return { diz: quais.length === 1 && !sobra && (fim.diz !== "certo" || quais[0] === fim.ordem[0].i) ? "certo" : "edicao", quais };
  }

  // ── Índice publicado ───────────────────────────────────────────────────────
  // Grupos de um jogo: o próprio e os por idioma ("pokemon", "pokemon-ja"…).
  function gruposDoJogo(atual, jogo) {
    return Object.keys(atual.jogos).filter((g) => g === jogo || g.indexOf(jogo + "-") === 0);
  }
  const jogoDoGrupo = (g) => g.split("-")[0];
  // Onde o pedaço de um grupo começa no arquivo compacto de todos: as posições (4
  // bytes por carta) de todos os grupos vêm primeiro, depois os sinais (32 bytes).
  function trechosDoCompacto(todos, grupo) {
    let antes = 0;
    for (const [g, n, ids] of todos.grupos) {
      if (g === grupo) return { n, ids, pos: [antes * 4, (antes + n) * 4], bits: [todos.n * 4 + antes * 32, todos.n * 4 + (antes + n) * 32] };
      antes += n;
    }
    return null;
  }
  // O que baixar pra um jogo, e quanto pesa: inteiro se couber, senão o compacto.
  // `jogo` vazio = todos os jogos, sempre no compacto.
  function planoDoJogo(atual, jogo) {
    const grupos = jogo ? gruposDoJogo(atual, jogo) : Object.keys(atual.jogos);
    const inteiro = !!jogo && grupos.reduce((s, g) => s + atual.jogos[g].bytes, 0) <= TETO_INTEIRO;
    const partes = grupos.map((g) => {
      const j = atual.jogos[g], c = trechosDoCompacto(atual.todos, g);
      return inteiro || !c ? { grupo: g, inteiro: true, n: j.n, bytes: j.bytes } : { grupo: g, inteiro: false, n: c.n, bytes: c.n * 36 };
    });
    return { grupos: partes, cartas: partes.reduce((s, p) => s + p.n, 0), bytes: partes.reduce((s, p) => s + p.bytes, 0) };
  }
  // Linhas pedidas -> trechos [de, até) do arquivo detalhado, juntando as vizinhas.
  function trechosDeLinhas(linhas) {
    const l = Array.from(new Set(linhas)).sort((a, b) => a - b), r = [];
    for (const x of l) {
      const u = r[r.length - 1];
      if (u && x - u[1] <= VAO_TRECHO) u[1] = x + 1; else r.push([x, x + 1]);
    }
    return r;
  }

  const API = {
    LARG, ALT, DIM, ETAPAS, FOLGA_CERTA, FOLGA_COMPACTO, NOTA_CERTA, FOLGA_ALTA, NOTA_MINIMA,
    quadDaGuia, ampliaQuad, voltaDoQuad, perspectiva, ponto, cantosDaRede, formaDeCarta, contorno, recorta,
    vetores, nota8, semelhanca8, notasInteiro, notasCompacto, acumulador, maiores, postoDaCarta, folgaDe, veredito, aConferir, versaoDa, conclui, aLer, comONumero, NUMERO, NUMERO_BYTES,
    gruposDoJogo, jogoDoGrupo, trechosDoCompacto, planoDoJogo, trechosDeLinhas
  };
  const noWorker = typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope;
  if (!noWorker) { (typeof window !== "undefined" ? window : globalThis).TCGScanMotor = API; return; }

  // ═══ Daqui pra baixo só o worker ═══════════════════════════════════════════

  // As contas da edição. Sem elas (rede que falhou) vale a leitura da rede, como antes.
  try { importScripts("/src/scan-edicao.js"); } catch (e) { /* segue sem conferir */ }
  try { importScripts("/src/scan-numero.js"); } catch (e) { /* segue perguntando */ }

  // Arquivos com o hash no nome nunca mudam: ficam no Cache Storage do scanner, e a
  // segunda abertura não baixa nada. O sw.js não toca neles (uma cópia só) e não
  // apaga este cache no deploy.
  const abreCache = () => caches.open(CACHE).catch(() => null);
  async function doCache(chave) {
    try { const c = await abreCache(); const r = c && await c.match(chave); return r ? await r.arrayBuffer() : null; }
    catch (e) { return null; }
  }
  async function proCache(chave, buf) {
    try { const c = await abreCache(); if (c) await c.put(chave, new Response(buf)); }
    catch (e) { /* sem espaço ou modo privado: baixa de novo na próxima vez */ }
  }
  // Lê o corpo avisando o progresso. `bytes`: o tamanho certo; diferente disso é
  // resposta pela metade ou página de erro com status 200, e não pode ir pro cache.
  async function corpo(r, bytes, avisa) {
    if (!r.body || !avisa) { const b = await r.arrayBuffer(); if (avisa) avisa(b.byteLength); return confere(b, bytes); }
    const leitor = r.body.getReader(), partes = [];
    let n = 0;
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      partes.push(value); n += value.length; avisa(value.length);
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of partes) { out.set(p, o); o += p.length; }
    return confere(out.buffer, bytes);
  }
  function confere(b, bytes) {
    if (bytes && b.byteLength !== bytes) throw new Error(`arquivo com ${b.byteLength} bytes; esperava ${bytes}`);
    return b;
  }
  async function baixa(url, bytes, avisa) {
    const g = await doCache(url);
    if (g && (!bytes || g.byteLength === bytes)) { if (avisa) avisa(g.byteLength); return g; }
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status} em ${url}`);
    const b = await corpo(r, bytes, avisa);
    proCache(url, b);
    return b;
  }
  // Um pedaço [de, até) de um arquivo. Só 206 serve: servidor que ignorasse o Range
  // mandaria o arquivo inteiro, e o do Magic são 26 MB.
  async function trecho(url, de, ate, avisa, sinal) {
    const r = await fetch(url, { headers: { Range: `bytes=${de}-${ate - 1}` }, signal: sinal });
    if (r.status !== 206) { if (r.body) r.body.cancel().catch(() => {}); throw new Error(`${r.status} no trecho de ${url}`); }
    return corpo(r, ate - de, avisa);
  }

  // O resumo do dia. Sem rede vale o último visto: as redes e os índices dele estão
  // no cache, e o scanner segue funcionando na loja sem sinal.
  let atualP = null;
  function atual() {
    atualP = atualP || (async () => {
      const url = CDN + "scan/atual.json";
      try {
        const r = await fetch(url, { cache: "no-store" });
        if (!r.ok) throw new Error(`${r.status} em ${url}`);
        const txt = await r.text(), a = JSON.parse(txt);
        proCache(url, new TextEncoder().encode(txt));
        return a;
      } catch (e) {
        const g = await doCache(url);
        if (g) return JSON.parse(new TextDecoder().decode(g));
        throw e;
      }
    })();
    atualP.catch(() => { atualP = null; });
    return atualP;
  }

  // As duas redes. `avisa(bytes)` a cada pedaço que chega.
  let redesP = null;
  function redes(a, avisa) {
    redesP = redesP || (async () => {
      const [mod, gz, rede, cantos] = await Promise.all([
        import(VENDOR + "ort.wasm.bundle.min.mjs"),
        baixa(VENDOR + "ort-wasm-simd-threaded.wasm.gz", VENDOR_BYTES, avisa),
        baixa(CDN + a.rede.arquivo, a.rede.bytes, avisa),
        baixa(CDN + a.cantos.arquivo, a.cantos.bytes, avisa)
      ]);
      const ort = mod.default && mod.default.InferenceSession ? mod.default : mod;
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmBinary = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
      const opc = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
      // Em fila: a 1ª liga o WASM, e as duas juntas disputariam o mesmo processador.
      const c = await ort.InferenceSession.create(new Uint8Array(cantos), opc);
      const r = await ort.InferenceSession.create(new Uint8Array(rede), opc);
      return { ort, cantos: c, rede: r };
    })();
    redesP.catch(() => { redesP = null; });
    return redesP;
  }
  async function roda(R, qual, lote, n) {
    const s = R[qual], x = new R.ort.Tensor("float32", lote, [n, 3, ALT, LARG]);
    const saida = await s.run({ [s.inputNames[0]]: x });
    return saida[s.outputNames[0]].data;
  }

  // Um grupo carregado: { grupo, jogo, n, ids, bin } inteiro, ou { grupo, jogo, n,
  // ids, pos, bits, linhas } compacto (`linhas`: posição -> números já pedidos).
  const grupos = new Map();
  const lista = async (arquivo) => JSON.parse(new TextDecoder().decode(await baixa(CDN + arquivo))).ids;
  async function abreGrupo(a, parte, avisa) {
    const g = parte.grupo, j = a.jogos[g];
    // A chave é o arquivo detalhado, que troca de nome quando qualquer carta do grupo
    // muda: o compacto de todos muda de nome por causa de OUTRO jogo, e por ele o
    // Magic inteiro desceria de novo todo dia.
    const chave = (parte.inteiro ? "i:" : "c:") + j.bin;
    const tem = grupos.get(g);
    if (tem && tem.chave === chave) { avisa(parte.bytes); return tem; }
    const base = { chave, grupo: g, jogo: jogoDoGrupo(g), bytes: j.bytes, url: CDN + j.bin };
    let r;
    if (parte.inteiro) {
      const [bin, ids] = await Promise.all([baixa(CDN + j.bin, j.bytes, avisa), lista(j.ids)]);
      r = Object.assign(base, { n: j.n, ids, bin: new Int8Array(bin) });
    } else {
      const c = trechosDoCompacto(a.todos, g), url = CDN + a.todos.bin, guardado = CDN + "scan/compacto/" + j.bin.split("/").pop();
      let b = await doCache(guardado);
      if (b && b.byteLength === c.n * 36) avisa(b.byteLength);
      else {
        const [p, s] = await Promise.all([trecho(url, c.pos[0], c.pos[1], avisa), trecho(url, c.bits[0], c.bits[1], avisa)]);
        const junto = new Uint8Array(c.n * 36);
        junto.set(new Uint8Array(p), 0); junto.set(new Uint8Array(s), c.n * 4);
        b = junto.buffer;
        proCache(guardado, b);
      }
      const ids = await lista(c.ids);
      r = Object.assign(base, { n: c.n, ids, pos: new Uint32Array(b, 0, c.n), bits: new Uint8Array(b, c.n * 4), linhas: new Map() });
      // As posições do compacto valem pra lista de ids que ele cita. Se o detalhado já
      // é de outra lista (rodada do índice pela metade), traduz pelo id.
      if (c.ids !== j.ids) { const m = new Map((await lista(j.ids)).map((id, i) => [id, i])); r.traduz = (p) => m.get(ids[p]); }
    }
    grupos.set(g, r);
    return r;
  }
  // Números cheios das linhas pedidas ([{ g, linha }], g compacto). O que não chegar
  // no prazo fica de fora, e quem chama segue com a nota do compacto.
  async function pedeLinhas(pedidos) {
    const porGrupo = new Map();
    for (const { g, linha } of pedidos) {
      if (g.linhas.has(linha)) continue;
      const l = g.traduz ? g.traduz(linha) : linha;
      if (l === undefined) continue;
      if (!porGrupo.has(g)) porGrupo.set(g, new Map());
      porGrupo.get(g).set(l, linha);
    }
    if (!porGrupo.size) return;
    const corta = new AbortController(), relogio = setTimeout(() => corta.abort(), PRAZO_TRECHOS);
    const tarefas = [];
    porGrupo.forEach((m, g) => trechosDeLinhas(Array.from(m.keys())).forEach(([de, ate]) => tarefas.push(
      trecho(g.url, de * DIM, ate * DIM, null, corta.signal).then((b) => {
        for (let l = de; l < ate; l++) {
          // Vizinha que veio de carona também fica: a próxima carta costuma ser do mesmo set.
          const linha = m.has(l) ? m.get(l) : g.traduz ? null : l;
          if (linha !== null) g.linhas.set(linha, new Int8Array(b, (l - de) * DIM, DIM));
        }
      }).catch(() => {})
    )));
    await Promise.all(tarefas);
    clearTimeout(relogio);
  }

  // Baixa e deixa pronto o que um jogo precisa ("" = todos).
  async function prepara(m, avisa) {
    const a = await atual(), plano = planoDoJogo(a, m.jogo);
    if (!plano.cartas) return { cartas: 0 };
    const total = VENDOR_BYTES + a.rede.bytes + a.cantos.bytes + plano.bytes;
    let feito = 0;
    const soma = (n) => { feito += n; avisa({ feito: Math.min(feito, total), total }); };
    await Promise.all([redes(a, soma)].concat(plano.grupos.map((p) => abreGrupo(a, p, soma))));
    limpa(a);
    // Meio mega que só uma leitura em cada doze usa: desce depois, sem ninguém esperar.
    if (self.TCGScanNumero) baixa(NUMERO, NUMERO_BYTES).catch(() => {});
    return { cartas: plano.cartas, bytes: total, em: a.em || "" };
  }
  // Tira do cache as redes e os índices que o resumo de hoje não cita mais.
  let limpou = false;
  async function limpa(a) {
    if (limpou) return;
    limpou = true;
    try {
      const vivos = new Set(["scan/atual.json", a.rede.arquivo, a.cantos.arquivo].map((x) => CDN + x));
      Object.keys(a.jogos).forEach((g) => { const j = a.jogos[g]; vivos.add(CDN + j.bin); vivos.add(CDN + j.ids); vivos.add(CDN + "scan/compacto/" + j.bin.split("/").pop()); });
      a.todos.grupos.forEach((x) => vivos.add(CDN + x[2]));
      const c = await abreCache();
      for (const r of (c ? await c.keys() : [])) {
        const velho = r.url.indexOf(CDN) === 0 ? !vivos.has(r.url) : r.url.indexOf(VENDOR) < 0 && r.url.indexOf(NUMERO) < 0;
        if (velho) await c.delete(r);
      }
    } catch (e) { /* fica pra próxima */ }
  }

  // Procura os vetores (por sentido) nos grupos. `ac`: acumuladores por grupo e
  // sentido, que seguem de uma etapa pra outra. `so`: Map grupo -> linhas permitidas
  // (set travado). Devolve as candidatas em ordem, com a nota final.
  async function procura(gs, vivos, ac, vets, so) {
    // Compacto: escolhe as candidatas. Inteiro: a nota já é a final.
    let cands = [];
    for (const g of gs) {
      const linhasSo = so && so.get(g.grupo);
      if (so && !linhasSo) continue;
      if (linhasSo) { linhasSo.forEach((i) => cands.push({ g, i, linha: i, bruta: 0 })); continue; }
      const melhores = new Map();
      for (const s of vivos) {
        const k = g.grupo + s, A = ac[k] || (ac[k] = acumulador(g.n));
        for (const v of vets[s].novos) A.soma(g.bin ? notasInteiro(v, g.bin, g.n) : notasCompacto(v, g.bits, g.n));
        for (const i of maiores(g.n, A.nota, CANDIDATAS)) melhores.set(i, Math.max(melhores.has(i) ? melhores.get(i) : -9, A.nota(i)));
      }
      melhores.forEach((bruta, i) => cands.push({ g, i, linha: g.bin ? i : g.pos[i], bruta }));
    }
    cands.sort((x, y) => y.bruta - x.bruta);
    if (!so) cands = cands.slice(0, CANDIDATAS * vivos.length);
    await pedeLinhas(cands.filter((c) => !c.g.bin).map((c) => ({ g: c.g, linha: c.linha })));
    const porSentido = {};
    let faltou = false;
    vivos.forEach((s) => { porSentido[s] = -9; });
    for (const c of cands) {
      const bin = c.g.bin ? c.g.bin.subarray(c.i * DIM, (c.i + 1) * DIM) : c.g.linhas.get(c.linha);
      c.num = bin || null;
      c.nota = -9;
      if (!bin) { faltou = true; c.nota = so ? -9 : c.bruta; continue; }
      for (const s of vivos) {
        const n = vets[s].todos.map((v) => nota8(v, bin, 0)).sort((x, y) => y - x).slice(0, 3);
        const m = n.reduce((t, x) => t + x, 0) / n.length;
        if (m > porSentido[s]) porSentido[s] = m;
        if (m > c.nota) c.nota = m;
      }
    }
    // As que ficaram sem os números cheios têm outra escala: com detalhado na mão, elas saem.
    if (faltou && cands.some((c) => c.num)) cands = cands.filter((c) => c.num);
    const soCompacto = faltou && !cands.some((c) => c.num);
    cands.sort((x, y) => y.nota - x.nota);
    return { cands: cands.slice(0, 30), porSentido, soCompacto };
  }

  // Uma leitura. `m`: { jogo, rgba, w, h, guia: [x,y,w,h], so: ids do set travado, antes:
  // a leitura em dúvida que esta tenta resolver, que fica guardada pro `posto` }.
  async function le(m) {
    duvida = !m.antes ? null : ultima && ultima.n === m.antes ? { n: ultima.n, gs: ultima.gs, ac: ultima.ac, vivos: ultima.vivos } : duvida;
    const t0 = performance.now(), ms = {}, marca = (k, t) => { ms[k] = Math.round((ms[k] || 0) + performance.now() - t); };
    const a = await atual(), R = await redes(a, () => {});
    const plano = planoDoJogo(a, m.jogo);
    const gs = await Promise.all(plano.grupos.map((p) => abreGrupo(a, p, () => {})));
    const im = { data: new Uint8ClampedArray(m.rgba), w: m.w, h: m.h };
    let so = null;
    if (m.so) {
      const quer = new Set(m.so);
      so = new Map();
      gs.forEach((g) => { const l = []; g.ids.forEach((id, i) => { if (quer.has(id)) l.push(i); }); if (l.length) so.set(g.grupo, l); });
      if (!so.size) so = null;
    }
    // Cantos, em duas olhadas.
    let t = performance.now();
    const um = new Float32Array(3 * LARG * ALT);
    const olha = async (area) => { recorta(im, area, um, 0, false); return cantosDaRede(await roda(R, "cantos", um, 1), area); };
    const q1 = await olha(quadDaGuia(m.guia, 1.35)), q2 = await olha(voltaDoQuad(q1, 1.35)), tem = contorno(im, q2, m.guia);
    marca("cantos", t);
    const quads = {
      q1, q2, "q2+": ampliaQuad(q2, 1.05), "q2-": ampliaQuad(q2, 0.95),
      g100: quadDaGuia(m.guia, 1), g92: quadDaGuia(m.guia, 0.92), g85: quadDaGuia(m.guia, 0.85), g70: quadDaGuia(m.guia, 0.7), g55: quadDaGuia(m.guia, 0.55)
    };
    const ac = {}, vets = [{ todos: [], novos: [] }, { todos: [], novos: [] }];
    let vivos = [0, 1], r = null, f = null, passadas = 0;
    for (const [nomes, corte] of ETAPAS) {
      t = performance.now();
      const n = nomes.length * vivos.length, lote = new Float32Array(n * 3 * LARG * ALT);
      nomes.forEach((nome, i) => {
        if (vivos.length === 2) recorta(im, quads[nome], lote, i * 2, true);
        // De ponta-cabeça é o mesmo recorte com os cantos trocados dois a dois.
        else { const q = quads[nome]; recorta(im, vivos[0] ? [q[4], q[5], q[6], q[7], q[0], q[1], q[2], q[3]] : q, lote, i, false); }
      });
      marca("recorte", t); t = performance.now();
      const vs = vetores(await roda(R, "rede", lote, n), n);
      passadas += n;
      marca("rede", t); t = performance.now();
      vivos.forEach((s, k) => { vets[s].novos = vs.filter((v, i) => i % vivos.length === k); vets[s].todos = vets[s].todos.concat(vets[s].novos); });
      r = await procura(gs, vivos, ac, vets, so);
      f = folgaDe(r.cands.map((c) => ({ nota: c.nota, linha: c.num })));
      marca("busca", t);
      if (vivos.length === 2 && Math.abs(r.porSentido[0] - r.porSentido[1]) >= TROCA_SENTIDO) vivos = [r.porSentido[1] > r.porSentido[0] ? 1 : 0];
      if (f.folga >= corte) break;
    }
    const nota = r.cands.length ? r.cands[0].nota : 0;
    const estado = r.cands.length ? veredito(nota, f.folga, r.soCompacto) : "nada";
    const achados = r.cands.map((c, i) => ({ jogo: c.g.jogo, id: c.g.ids[c.linha], nota: c.nota, mesma: f.mesma[i] }));
    // O quadro fica guardado até a próxima leitura, pra conferência. Sem os números
    // cheios (rede fora) não há como achar as edições nem baixar as imagens. `provar`: leitura
    // que ninguém pediu e sem contorno. A folga da rede, que dispensaria a comparação de
    // perto, só vale depois que ela provar que há uma carta ali.
    const virado = vivos.length === 2 ? r.porSentido[1] > r.porSentido[0] : vivos[0] === 1;
    ultima = r.cands.length && !r.soCompacto && self.TCGScanEdicao
      ? { n: ++leituras, im, quad: virado ? [q2[4], q2[5], q2[6], q2[7], q2[0], q2[1], q2[2], q2[3]] : q2, certo: estado === "certo", folga: f.folga, provar: !!m.auto && !tem, achados, cands: r.cands, gs, so, ac, vivos }
      : null;
    ms.total = Math.round(performance.now() - t0);
    return { estado, nota, folga: f.folga, contorno: tem, passadas, ms, soCompacto: r.soCompacto, quad: q2, achados, n: ultima ? ultima.n : 0 };
  }

  // ── A conferência de perto ─────────────────────────────────────────────────
  let ultima = null, leituras = 0;
  let duvida = null; // as notas da leitura que ficou em dúvida, enquanto a câmera olha de novo
  // O posto da carta (`m.jogo`, `m.carta`) na leitura em dúvida `m.antes` (ver
  // postoDaCarta). O `m.id` é o número do pedido, como em toda mensagem.
  function posto(m) {
    const u = duvida;
    if (!u || u.n !== m.antes) return 1;
    return postoDaCarta(u.gs.map((g) => {
      const as = u.vivos.map((s) => u.ac[g.grupo + s]).filter(Boolean);
      return { jogo: g.jogo, n: g.n, ids: g.ids, pos: g.pos, nota: (i) => as.reduce((x, a) => Math.max(x, a.nota(i)), -9) };
    }), m.jogo, m.carta);
  }
  const prontas = new Map(); // endereço -> imagem oficial pronta pra comparar
  const memos = new Map();   // endereços comparados -> o que já se sabe entre eles
  // Guarda como o mais recente e larga o mais velho.
  const guarda = (m, k, v, teto) => { m.delete(k); m.set(k, v); if (m.size > teto) m.delete(m.keys().next().value); return v; };

  // As edições de uma carta: os números dela procurados no índice do jogo (só nas do
  // set, com ele travado). A carta é a 1ª da última leitura ou, nas voltas seguintes, a
  // `de` ({ jogo, id }), que a comparação escolheu e é de outra arte. `tudo`: o texto não
  // bateu com nenhuma, então entram também as outras primeiras da leitura. Devolve quais
  // comparar.
  async function irmas(m) {
    const u = ultima, nome = (c) => c.jogo + ":" + c.id;
    if (!u || u.n !== m.n) return [];
    u.nums = u.nums || new Map(u.achados.map((a, i) => [nome(a), u.cands[i].num]));
    const alvo = m.de || u.achados[0], dela = u.nums.get(nome(alvo)), l = [];
    if (!dela) return [];
    const v = Float32Array.from(dela), q = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
    for (let j = 0; j < DIM; j++) v[j] /= q;
    for (const g of u.gs) {
      if (g.jogo !== alvo.jogo || (u.so && !u.so.has(g.grupo))) continue;
      if (u.so) { u.so.get(g.grupo).forEach((i) => l.push({ g, linha: i })); continue; }
      const notas = g.bin ? notasInteiro(v, g.bin, g.n) : notasCompacto(v, g.bits, g.n);
      maiores(g.n, (i) => notas[i], CANDIDATAS).forEach((i) => l.push({ g, linha: g.bin ? i : g.pos[i] }));
    }
    await pedeLinhas(l.filter((c) => !c.g.bin));
    const parecidas = [];
    l.forEach(({ g, linha }) => {
      const num = g.bin ? g.bin.subarray(linha * DIM, (linha + 1) * DIM) : g.linhas.get(linha);
      if (!num) return;
      const x = { jogo: g.jogo, id: g.ids[linha], sim: semelhanca8(dela, num) };
      u.nums.set(nome(x), num);
      parecidas.push(x);
    });
    const a = m.de ? aConferir(true, 0, [Object.assign({ mesma: true }, m.de)], parecidas) : aConferir(u.certo && !m.tudo, u.provar ? 0 : u.folga, u.achados, parecidas);
    if (a.sobra) u.sobra = dela; // tem mais edições do que as que vão comparadas
    return a.quais;
  }
  // A imagem oficial, do primeiro endereço que responder, pronta pra comparar.
  async function imagemOficial(urls, sinal) {
    const E = self.TCGScanEdicao, k = urls[0];
    if (prontas.has(k)) return guarda(prontas, k, prontas.get(k), TETO_PRONTAS);
    for (const url of urls) {
      try {
        const r = await fetch(url, { signal: sinal });
        if (!r.ok) continue;
        const im = await createImageBitmap(await r.blob()), w = im.width, h = im.height;
        const x = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
        x.drawImage(im, 0, 0);
        im.close();
        return guarda(prontas, k, E.preparaRef({ g: E.cinza(x.getImageData(0, 0, w, h).data, w * h), w, h }), TETO_PRONTAS);
      } catch (e) { if (sinal.aborted) return null; }
    }
    return null;
  }
  // Compara a última foto com as cartas pedidas ([{ jogo, id, nome, set, setId, numero, urls,
  // emprestada }], a última quando a imagem é de uma edição em outra escrita). Devolve o que
  // dizer (ver TCGScanEdicao.decide) e as edições da carta em ordem ([{ i, atras, empate,
  // versao }]: a posição em `cartas`, o quanto ficou atrás da escolhida e se é só a versão de
  // uma empatada); `outra`: a escolhida não é a arte da 1ª da leitura, e as edições dela
  // ainda não foram procuradas; `nenhuma`: o texto da foto não é o de nenhuma delas;
  // `alinhou`: uma das imagens encaixou na foto, então há mesmo uma carta ali; `ler`:
  // quando é o número que separa as que sobraram, os pedaços do quadro ([x, y, w, h]) que a
  // tela manda de volta, e `qual` conferência os pediu (as voltas comparam cartas
  // diferentes). null se não deu pra comparar. `livre`: não se prende à arte da 1ª (as voltas
  // seguintes).
  async function conferePerto(m) {
    const E = self.TCGScanEdicao, u = ultima, ms = {}, t0 = performance.now();
    if (!u || u.n !== m.n || !u.nums) return null;
    const nome = (c) => c.jogo + ":" + c.id, porUrl = new Map();
    // Cartas com o mesmo endereço de imagem são uma comparação só, e saem empatadas.
    m.cartas.forEach((c, i) => { const k = c.urls[0]; if (!k) return; if (!porUrl.has(k)) porUrl.set(k, []); porUrl.get(k).push(i); });
    const corta = new AbortController(), relogio = setTimeout(() => corta.abort(), PRAZO_IMAGENS);
    const chegou = await Promise.all(Array.from(porUrl.values(), (l) => imagemOficial(m.cartas[l[0]].urls, corta.signal)));
    clearTimeout(relogio);
    ms.imagens = Math.round(performance.now() - t0);
    const unicas = Array.from(porUrl.keys()).filter((k, i) => chegou[i]), refs = chegou.filter(Boolean);
    // Motor seguro: só vale edição da carta dele, então sem a imagem dela não há medida.
    const seguro = u.certo && !m.livre, certa = seguro ? unicas.findIndex((k) => porUrl.get(k).some((i) => nome(m.cartas[i]) === nome(u.achados[0]))) : null;
    if (!refs.length || certa === -1) return null;
    let t = performance.now();
    if (!u.foto) {
      u.foto = E.preparaFoto({ g: E.cinza(u.im.data, u.im.w * u.im.h), w: u.im.w, h: u.im.h }, u.quad, perspectiva);
      u.im = null;
    }
    ms.foto = Math.round(performance.now() - t); t = performance.now();
    const k = unicas.join("|"), memo = guarda(memos, k, memos.get(k) || new Map(), TETO_MEMOS), r = E.confere(u.foto, refs, certa, memo);
    ms.conta = Math.round(performance.now() - t);
    // Parentesco pelos números do índice; sem eles, supõe que sim (na dúvida, pergunta).
    const num = (i) => u.nums.get(nome(i < 0 ? u.achados[0] : m.cartas[i])), parece = (a, b) => !a || !b || semelhanca8(a, b) >= IRMA;
    const pontos = r.base < 0 ? 0 : r.pontos[r.base], alinhou = pontos >= E.PONTOS_CERTO;
    const fim = conclui(E, {
      r, seguro, folga: u.provar && !alinhou ? 0 : u.folga, cartas: m.cartas, de: unicas.map((x) => porUrl.get(x)),
      parente: (i, j) => parece(num(i), num(j)), sobra: !!u.sobra && r.i >= 0 && parece(u.sobra, num(porUrl.get(unicas[r.i])[0]))
    });
    const N = self.TCGScanNumero, ler = N && r.M ? aLer(N, { fim, cartas: m.cartas }) : null;
    if (ler) {
      // Com uma edição só na comparação ninguém afinou o lugar dela.
      const M = r.grupo.length > 1 ? r.M : E.afina(refs[r.base], u.foto, r.M, 4).M;
      Object.assign(ler, { fim, sobra: !!u.sobra, H: E.vezes(u.foto.P, M), lugares: N.LUGARES[ler.jogo] });
      u.ler = (u.ler || []).concat(ler);
      fim.ler = { qual: u.ler.length - 1, pedacos: ler.lugares.map((l) => N.caixa(l, ler.H)) };
    }
    ms.total = Math.round(performance.now() - t0);
    return { ...fim, comparadas: refs.length, alinhou, pontos, cob: r.base < 0 ? 0 : r.cob[r.base], margem: r.margem, bate: r.bate, peso: r.peso, ms };
  }

  // ── O número impresso ──────────────────────────────────────────────────────
  let numeroP = null;
  function redeDoNumero() {
    numeroP = numeroP || (async () => {
      const [R, rede] = await Promise.all([atual().then((a) => redes(a, () => {})), baixa(NUMERO, NUMERO_BYTES)]);
      return { ort: R.ort, rede: await R.ort.InferenceSession.create(new Uint8Array(rede), { executionProviders: ["wasm"], graphOptimizationLevel: "all" }) };
    })();
    numeroP.catch(() => { numeroP = null; });
    return numeroP;
  }
  // Lê o número da última foto. `m.pedacos`: o que a conferência `m.qual` pediu, na mesma
  // ordem e na resolução da câmera ([{ rgba, w, h, M }], M do quadro da leitura pro
  // pedaço). Devolve { diz, quais, lido, nota, folga, notas }: o que dizer agora e as
  // cartas (posições no pedido da conferência) que têm aquele número.
  async function leNumero(m) {
    const N = self.TCGScanNumero, E = self.TCGScanEdicao, l = ultima && ultima.n === m.n && ultima.ler && ultima.ler[m.qual], t0 = performance.now();
    if (!l) return null;
    const S = await redeDoNumero(), t1 = performance.now(), melhores = l.textos.map(() => -1e9);
    for (let k = 0; k < l.lugares.length; k++) {
      const p = m.pedacos[k], im = { g: E.cinza(new Uint8Array(p.rgba), p.w * p.h), w: p.w, h: p.h };
      const T = N.tarjasDe(l.lugares[k]), n = T.ms.length, x = new Float32Array(n * N.ALTO * T.w), H = E.vezes(p.M, l.H);
      T.ms.forEach((M, i) => { const A = E.vezes(H, M), e = N.escala(A, T.w); N.norma(E.leva(im, A, T.w, N.ALTO, e > 1.4 ? 2 : 1).g, x, i * N.ALTO * T.w); });
      const s = await S.rede.run({ x: new S.ort.Tensor("float32", x, [n, 1, N.ALTO, T.w]) });
      N.notas(s.y.data, n, s.y.dims[2], l.textos).forEach((v, i) => { melhores[i] = Math.max(melhores[i], N.junta(v)); });
    }
    const e = N.escolhe(l.textos, melhores), r = comONumero(E, { fim: l.fim, lidas: e.dele.map((i) => l.quais[i]), sobra: l.sobra });
    return { ...r, ...e, notas: l.textos.map((x, i) => [x, melhores[i]]), ms: { rede: Math.round(t1 - t0), total: Math.round(performance.now() - t0) } };
  }

  // Uma mensagem de cada vez: duas leituras juntas só dividiriam o processador.
  let fila = Promise.resolve();
  self.onmessage = (ev) => {
    const m = ev.data || {};
    const faz = async () => {
      try {
        const r = m.op === "prepara" ? await prepara(m, (prog) => self.postMessage({ id: m.id, prog }))
          : m.op === "plano" ? planoDoJogo(await atual(), m.jogo) : m.op === "irmas" ? await irmas(m)
            : m.op === "perto" ? await conferePerto(m) : m.op === "numero" ? await leNumero(m) : m.op === "posto" ? posto(m) : await le(m);
        self.postMessage({ id: m.id, ok: r });
      } catch (e) { self.postMessage({ id: m.id, erro: String((e && e.message) || e) }); }
    };
    // O plano (quanto pesa) responde na hora, sem esperar um download em curso.
    if (m.op === "plano") faz(); else fila = fila.then(faz);
  };
})();
