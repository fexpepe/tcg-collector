// Scanner pela IMAGEM: ler o NÚMERO quando só ele muda (2026-12-25).
// A comparação de perto (o arquivo da edição) separa duas edições pelo que está
// diferente entre elas. Quando é só o código do set e o número, letra de 1 mm, a foto em
// 560 px não decide, e o scanner perguntava. Aqui a tarja do número sai do quadro na
// resolução da CÂMERA e é lida por uma rede pequena, treinada só pra isso.
//
// Não é leitor de texto livre: já se sabe os números possíveis (os das edições que
// empataram), e a pergunta é QUAL deles está escrito ali. Sem certeza de nenhum a
// resposta é nenhum, e o scanner pergunta como antes: número lido errado grava na
// coleção uma carta que a pessoa não tem.
//
// Só contas aqui, sem rede e sem tela: os testes (tests/scan-numero.test.mjs) usam o
// mesmo arquivo. Roda no worker do motor.
(function () {
  "use strict";

  // A tarja: 32 px de altura, a carta (560 × 784) aumentada 2,4 vezes. A letra do número
  // fica com 12 a 20 px, que é o que a rede viu no treino. O lugar traz o aumento dele no
  // jogo de letra maior e no que as fotos leram melhor com mais folga em volta.
  const ALTO = 32, ZOOM = 2.4, zoomDe = (lugar) => lugar[4] || ZOOM;
  // Volta em torno do lugar do número e passo na vertical (px da carta): o alinhamento
  // da foto erra até uns 10 px longe do meio.
  const FOLGA_X = 18, FOLGA_Y = 9, PASSO_Y = 3;
  // O que a rede diz a cada 2 px: nada, 0-9, A-Z, "/" e "-". O e 0, I e 1 são a mesma
  // coisa pra ela: nem gente separa os dois nessa letra.
  const LETRAS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ/-", CLASSES = LETRAS.length + 1;
  const classe = (c) => (c === "O" ? 1 : c === "I" ? 2 : LETRAS.indexOf(c) + 1);

  // Onde o número está impresso em cada jogo: [x0, x1, y0, y1, aumento] na carta de
  // 560 × 784 (y: o meio da linha). Medido nas imagens oficiais (ver o plano); jogo que não está
  // aqui não tem número, ou ele não separa as edições.
  const LUGARES = {
    dbbw: [[127, 180, 730, 737, 1.8], [100, 130, 730, 739]],
    dbfw: [[486, 538, 702, 709]],
    dbs: [[468, 525, 755, 765]],
    dbsb: [[20, 50, 648, 659, 1.8]],
    dbz: [[364, 529, 45, 51, 1.4]],
    digimon: [[434, 512, 626, 631, 1.8], [436, 512, 709, 714, 1.8], [437, 512, 592, 601, 1.8]],
    duelmasters: [[381, 455, 731, 741, 1.8], [424, 524, 743, 748]],
    fab: [[86, 119, 751, 753, 1.39], [150, 207, 746, 750, 1.85]],
    fftcg: [[233, 324, 752, 755]],
    fma: [[151, 196, 762, 773, 1.8]],
    godzilla: [[72, 134, 761, 765]],
    grandarchive: [[81, 121, 752, 755]],
    gundam: [[433, 501, 23, 28, 1.8]],
    herorush: [[443, 501, 28, 36]],
    hxh: [[28, 90, 751, 761, 1.4]],
    ikorr: [[218, 243, 743, 748]],
    lorcana: [[22, 40, 759, 759, 1.8]],
    lotr: [[502, 523, 723, 732]],
    magic: [[35, 154, 736, 740, 1.85], [178, 335, 745, 749, 2.31]],
    narutoboruto: [[436, 522, 748, 759, 1.8]],
    narutokayou: [[23, 136, 737, 748, 1.8], [426, 537, 753, 758]],
    narutomythos: [[82, 168, 731, 739, 1.8]],
    onepiece: [[432, 483, 744, 748], [28, 103, 746, 751, 1.1]],
    palworld: [[47, 121, 770, 773]],
    pcd: [[146, 180, 28, 28, 1.1]],
    pokemon: [[67, 148, 740, 755, 1.85], [432, 488, 743, 755, 1.85]],
    riftbound: [[68, 120, 755, 763]],
    seiyacr: [[100, 150, 723, 734, 1.8]],
    shadowverse: [[28, 96, 765, 773]],
    swu: [[488, 524, 746, 755]],
    unionarena: [[41, 158, 765, 769]],
    vanguard: [[17, 134, 765, 769, 1.4]],
    weiss: [[58, 139, 698, 706, 1.8]],
    ygo: [[394, 500, 569, 579, 1.4]]
  };

  // O número do catálogo como a rede o lê: sem espaço nem enfeite. "EX9-060 C" ->
  // "EX9-060"; "300*/298" -> "300/298". O zero da frente fica: onde o catálogo escreve
  // "006" a carta também escreve, e um "6" solto se acha em qualquer canto. No Magic o "s",
  // o "p" e o "z" do fim são do catálogo (pré-lançamento, pacote promocional, numerada): a
  // carta traz o mesmo 35 da comum, e quem separa as duas é a pessoa.
  function limpo(numero, jogo) {
    const x = String(numero || "").trim().split(/\s+/)[0].toUpperCase().replace(/[^0-9A-Z/-]/g, "");
    return jogo === "magic" ? x.replace(/(\d)[SPZ]$/, "$1") : x;
  }
  // Pra saber se duas edições têm o MESMO número, "057" e "57" são um só.
  const semZeros = (x) => x.replace(/^0+(?=\d)/, "");

  // Vale a pena ler? `numeros`: os das edições em jogo (o texto do catálogo). null se o
  // jogo não tem lugar conhecido ou se elas têm todas o mesmo número.
  function textosDe(jogo, numeros) {
    if (!LUGARES[jogo]) return null;
    const t = numeros.map((x) => limpo(x, jogo));
    return new Set(t.filter(Boolean).map(semZeros)).size > 1 ? t : null;
  }
  // As tarjas de um lugar: as matrizes (px da tarja -> px da carta) e a largura delas.
  function tarjasDe(lugar) {
    const z = zoomDe(lugar), x = lugar[0] - FOLGA_X, w = Math.round(((lugar[1] - lugar[0] + 2 * FOLGA_X) * z) / 2) * 2, ms = [];
    const y0 = lugar[2] - FOLGA_Y, n = Math.ceil((lugar[3] - lugar[2] + 2 * FOLGA_Y) / PASSO_Y);
    for (let i = 0; i <= n; i++) ms.push([1 / z, 0, x, 0, 1 / z, y0 + i * PASSO_Y - ALTO / 2 / z, 0, 0, 1]);
    return { w, ms };
  }
  // O retângulo (x, y, w, h) que cobre as tarjas de um lugar no quadro da foto, com `H`
  // da carta pro quadro.
  function caixa(lugar, H) {
    const x0 = lugar[0] - FOLGA_X, x1 = lugar[1] + FOLGA_X, m = FOLGA_Y + PASSO_Y + ALTO / 2 / zoomDe(lugar), y0 = lugar[2] - m, y1 = lugar[3] + m;
    const ps = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => { const z = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / z, (H[3] * x + H[4] * y + H[5]) / z]; });
    const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]), a = Math.min(...xs), b = Math.min(...ys);
    return [a, b, Math.max(...xs) - a, Math.max(...ys) - b];
  }
  // Quantos px da origem cabem num px da tarja: a foto bem maior que ela pede média, senão
  // a letra sai serrilhada.
  function escala(M, w) {
    const f = (x, y) => { const z = M[6] * x + M[7] * y + M[8]; return [(M[0] * x + M[1] * y + M[2]) / z, (M[3] * x + M[4] * y + M[5]) / z]; };
    const a = f(0, ALTO / 2), b = f(w, ALTO / 2);
    return Math.hypot(b[0] - a[0], b[1] - a[1]) / w;
  }
  // Uma tarja em cinza -> a entrada da rede: média 0 e desvio 1 (a luz da cena sai).
  function norma(g, saida, o) {
    const n = g.length;
    let s = 0, q = 0;
    for (let i = 0; i < n; i++) { s += g[i]; q += g[i] * g[i]; }
    const m = s / n, d = Math.sqrt(Math.max(0, (q - s * m) / (n - 1))) + 4;
    for (let i = 0; i < n; i++) saida[o + i] = (g[i] - m) / d;
  }

  // Saída da rede pra UMA tarja (classes × colunas, a partir de `o`) -> por coluna, o
  // quanto cada classe fica atrás da melhor (0 = é a melhor), e a melhor.
  function relativa(d, o, T) {
    const R = new Float32Array(T * CLASSES), G = new Uint8Array(T);
    for (let t = 0; t < T; t++) {
      let m = -Infinity, k = 0;
      for (let c = 0; c < CLASSES; c++) { const v = d[o + c * T + t]; if (v > m) { m = v; k = c; } }
      for (let c = 0; c < CLASSES; c++) R[t * CLASSES + c] = d[o + c * T + t] - m;
      G[t] = k;
    }
    return { R, G, T };
  }
  // Algarismo COLADO antes ou depois custa esta pena: "57" dentro de "157" ou de "574" é
  // outro número. O zero na frente não conta (o "057" do Pokémon é o 57), e a barra conta:
  // depois dela vem o total do set.
  const PENA = 6, PERTO = 7, BARRA = classe("/");
  const algarismo = (k) => k >= 1 && k <= 10;
  function bordas({ G, T }) {
    const antes = new Uint8Array(T), depois = new Uint8Array(T);
    for (let t = 0, u = -99, c = 0; t < T; t++) { antes[t] = t - u <= PERTO && ((algarismo(c) && c !== 1) || c === BARRA) ? 1 : 0; if (G[t]) { u = t; c = G[t]; } }
    for (let t = T - 1, u = 9999, c = 0; t >= 0; t--) { depois[t] = u - t <= PERTO && algarismo(c) ? 1 : 0; if (G[t]) { u = t; c = G[t]; } }
    return { antes, depois };
  }
  // O quanto a tarja "quer" aquele texto, no melhor lugar dela: 0 = a rede lê exatamente
  // isso; quanto mais negativo, mais letra foi preciso forçar.
  function pontua(r, b, texto) {
    const cs = Array.from(texto, classe), K = 2 * cs.length - 1, T = r.T, R = r.R, NADA = -1e9;
    const dAntes = algarismo(cs[0]), dDepois = algarismo(cs[cs.length - 1]);
    let v = new Float64Array(K).fill(NADA), nv = new Float64Array(K), melhor = NADA;
    for (let t = 0, o = 0; t < T; t++, o += CLASSES) {
      for (let k = 0; k < K; k++) {
        let x = v[k];
        if (k === 0) { const c = dAntes && b.antes[t] ? -PENA : 0; if (c > x) x = c; } else {
          if (v[k - 1] > x) x = v[k - 1];
          // De uma letra direto pra outra, sem o "nada" no meio: só se forem diferentes.
          if (!(k & 1) && cs[k >> 1] !== cs[(k >> 1) - 1] && v[k - 2] > x) x = v[k - 2];
        }
        nv[k] = x + R[o + (k & 1 ? 0 : cs[k >> 1])];
      }
      const f = nv[K - 1] - (dDepois && b.depois[t] ? PENA : 0);
      if (f > melhor) melhor = f;
      const w = v; v = nv; nv = w;
    }
    return melhor;
  }
  // As notas de cada texto em cada tarja de um lote (`d`: a saída da rede, n × classes × T).
  function notas(d, n, T, textos) {
    const r = textos.map(() => new Float64Array(n)), unicos = new Map();
    textos.forEach((x, i) => { if (x && !unicos.has(x)) unicos.set(x, i); });
    for (let i = 0; i < n; i++) {
      const x = relativa(d, i * CLASSES * T, T), b = bordas(x);
      unicos.forEach((j, texto) => { r[j][i] = pontua(x, b, texto); });
    }
    textos.forEach((x, i) => { if (!x) r[i].fill(-1e9); else if (unicos.get(x) !== i) r[i] = r[unicos.get(x)]; });
    return r;
  }

  // As tarjas do mesmo lugar são a mesma linha um pouco mais acima ou abaixo. A nota do
  // texto é a média das duas melhores: o rabisco que por acaso lembra um número aparece
  // numa só, e o número de verdade, em duas ou três seguidas.
  function junta(v) {
    let a = -1e9, b = -1e9;
    for (const x of v) if (x > a) { b = a; a = x; } else if (x > b) b = x;
    return v.length > 1 ? (a + b) / 2 : a;
  }
  // Qual número está escrito. `melhores`: por texto, a melhor nota. Devolve { lido, dele,
  // nota, folga }: o número, quais textos são ele, e `lido` vazio quando não dá pra dizer.
  // Quanto basta (medido nas fotos, ver o plano): número comprido erra uma letra aqui e
  // outra ali e segue sendo ele, então a nota pode cair 0,8 por letra; quanto pior a nota,
  // mais longe o segundo tem de estar. Um algarismo só não decide nada: acha-se um em
  // qualquer canto.
  const basta = (texto, nota, folga) => texto.length > 1 && nota >= -Math.max(2, 0.8 * texto.length) && folga >= Math.max(3, -1.5 * nota);
  function escolhe(textos, melhores) {
    let c = -1;
    textos.forEach((x, i) => { if (x && (c < 0 || melhores[i] > melhores[c])) c = i; });
    if (c < 0) return { lido: "", dele: [], nota: -99, folga: 0 };
    const dele = [], k = semZeros(textos[c]), nota = melhores[c];
    let rival = -99;
    textos.forEach((x, i) => { if (x && semZeros(x) === k) dele.push(i); else if (x && melhores[i] > rival) rival = melhores[i]; });
    const leu = basta(textos[c], nota, nota - rival);
    return { lido: leu ? textos[c] : "", dele: leu ? dele : [], nota, folga: nota - rival };
  }

  const API = { ALTO, ZOOM, CLASSES, LUGARES, limpo, semZeros, textosDe, tarjasDe, caixa, escala, norma, relativa, bordas, pontua, notas, junta, basta, escolhe };
  (typeof self !== "undefined" ? self : globalThis).TCGScanNumero = API;
})();
