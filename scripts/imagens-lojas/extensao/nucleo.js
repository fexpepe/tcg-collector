// Núcleo do coletor de imagens (2026-12-08): o que NÃO depende de navegador.
// É o mesmo arquivo em quatro lugares:
//   - no mundo isolado da aba do Mercari (loja.js: o laço de busca);
//   - no popup e na página de revisão (progresso, recorte, exportação);
//   - no service worker (importScripts: endereço e ritmo);
//   - nos testes (tests/imagens-lojas.test.mjs, por vm).
// Script clássico, sem import/export, pelo mesmo motivo do coletor de vendas
// (scripts/precos-vendas/extensao/nucleo.js): content script e service worker
// não carregam módulo sem bundler, e o repositório não tem build.
//
// Por que existe: carta vintage sem imagem nenhuma em fonte limpa. O Fernando
// aceitou foto de anúncio de loja só nas linhas em que ele liberou (Data
// Carddass Naruto e Card Game 2002, carta sem imagem nenhuma; ver
// assets/cards/naruto/README.md), e o Mercari como ÚLTIMA opção (2026-12-08:
// "pode rolar erros, mas acho que vale como ultima opção"). O Suruga-ya já
// foi lido inteiro pro Data Carddass (PR #397), então ali sobra o Mercari.
// Os erros morrem na revisão: nenhuma foto entra sem uma pessoa escolher e
// recortar (revisao.html).
(function (raiz) {
  "use strict";

  // A aba do Mercari fica no /robots.txt, como no coletor de vendas: página
  // sem o app da loja, que não acumula memória nem navega sozinha. A busca
  // roda num iframe em sandbox dentro dela (pagina.js).
  const MERCARI = "https://jp.mercari.com/robots.txt";
  const ANUNCIO = "https://jp.mercari.com/item/";

  // Ritmo entre buscas: o do coletor de vendas, que passou 744 cartas no
  // Mercari a 25–40 s sem bloqueio (+60 s a cada 10 buscas).
  const RITMO = { min: 25000, varia: 15000, cada: 10, extra: 60000 };
  // Falha (página sem resposta, bloqueio): pausa 10 min; na 3ª seguida, para.
  const FALHA = { pausa: 600000, maximo: 3, vazias: 6 };
  const MAX_CANDIDATAS = 8;

  // --- Título do anúncio ---
  // NFKC leva a largura cheia pro ASCII (ＮＸ－１４３ → NX-143) e o algarismo
  // romano pra letras (NX-SPⅡ → NX-SPII). O "ー" da katakana só vira traço
  // entre letras/números latinos ("NXー143"): dentro de palavra japonesa
  // (データカードダス) ele fica.
  function normaliza(s) {
    return String(s || "")
      .normalize("NFKC")
      .toUpperCase()
      .replace(/([A-Z0-9])\s*[‐‑‒–—―ー−~〜]\s*(?=[A-Z0-9])/g, "$1-")
      .replace(/\s*-\s*/g, "-")
      .replace(/\s+/g, " ")
      .trim();
  }
  // Nome pra comparar: sem o "(疾風伝)"/"(第一部)" do catálogo, sem espaço,
  // sem o ponto do meio (ロック・リー = ロックリー).
  const nomeCurto = (s) => String(s || "").replace(/[(（][^)）]*[)）]/g, "").trim();
  const nomeComparavel = (s) => normaliza(nomeCurto(s)).replace(/[\s・·.=＝]/g, "");

  // O número impresso como regex sobre o título normalizado. Cada pedaço de
  // letras ou de algarismos pode vir colado, com traço ou com espaço
  // (NX-MAC001, NX MAC001, NXMAC-001), e o zero à esquerda é opcional
  // (NFF-001 = NFF-1). As bordas impedem NX-14 de casar NX-143 e NX-SPII de
  // casar NX-SPIII. O romano no fim (SPII) também casa escrito em algarismo
  // (SP2).
  const ROMANO = { I: 1, II: 2, III: 3, IV: 4, V: 5 };
  function regexDoNumero(numero) {
    const n = normaliza(numero);
    const pedacos = n.match(/[A-Z]+|\d+/g) || [];
    if (!pedacos.length) return null;
    const partes = pedacos.map((p, i) => {
      if (/^\d+$/.test(p)) return "0*" + String(+p);
      if (i === pedacos.length - 1 && p.length > 2) {
        const m = p.match(/^([A-Z]+?)(III|II|IV|I|V)$/);
        if (m) return m[1] + "[-\\s]?(?:" + m[2] + "|" + ROMANO[m[2]] + ")";
      }
      return p;
    });
    const fim = /\d$/.test(n) ? "(?![0-9])" : "(?![A-Z0-9])";
    return new RegExp("(?<![A-Z0-9])" + partes.join("[-\\s・.]?") + fim);
  }

  // Outro número de carta no título (formato LETRAS-algarismos com traço):
  // anúncio de duas cartas, ou que cita outra. Ex.: "NX-143 / NX-144".
  const OUTRO_NUMERO = /(?<![A-Z0-9])[A-Z]{1,5}-[A-Z]{0,4}\d{1,4}[A-Z]?(?![0-9])/g;
  // Lote: várias cartas na foto. "1枚" passa.
  const LOTE = /まとめ|セット|(?:^|[^0-9])(?:[2-9]|[1-9]\d+)\s*枚|枚組|複数/;
  // O anúncio é do Naruto? Sem isso, VJCF-2009 casa a promo do One Piece da
  // mesma festa.
  const NARUTO = /NARUTO|ナルト|ナルティメット|データカードダス|カードダス|疾風伝|究極任務/;

  // Um anúncio serve pra carta? { ok, nome } ou { ok: false, m: motivo }.
  function classifica(titulo, carta) {
    const t = normaliza(titulo);
    const re = regexDoNumero(carta.numero);
    if (!re || !re.test(t)) return { ok: false, m: "sem-numero" };
    if (LOTE.test(t)) return { ok: false, m: "lote" };
    const meu = normaliza(carta.numero).replace(/[^A-Z0-9]/g, "");
    const outros = (t.match(OUTRO_NUMERO) || []).filter((c) => !re.test(c) && c.replace(/[^A-Z0-9]/g, "") !== meu);
    if (outros.length) return { ok: false, m: "outro-numero" };
    const nc = nomeComparavel(carta.nomeJp);
    const nome = !!nc && t.replace(/[\s・·.=＝]/g, "").includes(nc);
    if (!nome && !NARUTO.test(t)) return { ok: false, m: "outra-colecao" };
    return { ok: true, nome };
  }

  // As buscas de uma carta, em ordem: número + nome (o Mercari ordena por
  // relevância e mistura termo solto; o nome puxa a carta certa pra cima),
  // depois só o número. A segunda só roda se a primeira não achou nada.
  function consultas(carta) {
    const nome = nomeCurto(carta.nomeJp);
    const qs = [nome ? carta.numero + " " + nome : carta.numero + " NARUTO"];
    if (nome) qs.push(carta.numero);
    return qs;
  }

  // Candidatas de uma busca: as que o classificador aceita, sem repetir
  // anúncio, as com o nome no título antes, e dentro disso as mais novas.
  function candidatas(itens, carta, ja = []) {
    const vistos = new Set(ja.map((c) => c.id));
    const novas = [];
    for (const i of itens || []) {
      if (!i || !i.id || vistos.has(i.id) || !i.foto) continue;
      const c = classifica(i.t, carta);
      if (!c.ok) continue;
      vistos.add(i.id);
      novas.push({ id: i.id, t: i.t, foto: i.foto, mini: i.mini || i.foto, ms: i.ms || 0, st: i.st || "", nome: c.nome });
    }
    return ja.concat(novas).sort((a, b) => (b.nome - a.nome) || (b.ms - a.ms)).slice(0, MAX_CANDIDATAS);
  }

  // --- A lista (scripts/imagens-lojas/lista.mjs) ---
  // { jogo, nome, prefixos, cartas: [{ id, numero, nome, nomeJp, set, setJp, raridade, ano, vizinha }] }
  function leLista(txt) {
    const l = typeof txt === "string" ? JSON.parse(txt) : txt;
    if (!l || !Array.isArray(l.cartas) || !l.cartas.length) throw new Error("lista sem cartas");
    for (const c of l.cartas) if (!c || !c.id || !c.numero) throw new Error("carta sem id ou número na lista");
    return { jogo: String(l.jogo || ""), nome: String(l.nome || "lista"), prefixos: l.prefixos || [], cartas: l.cartas, id: idDaLista(l) };
  }
  // A mesma lista escolhida de novo continua de onde parou: o id sai do nome
  // e das cartas (FNV-1a), não da hora em que foi escolhida.
  function idDaLista(l) {
    let h = 0x811c9dc5;
    const s = String(l.nome) + "|" + l.cartas.map((c) => c.id).join(",");
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(36);
  }
  // Chaves do chrome.storage.local:
  //   lista                 a lista escolhida (o popup grava)
  //   quer                  { rodar, desde } (o popup grava)
  //   estado                { fase, texto, feitas, total, vivo } (só a aba grava)
  //   c:<lista>:<id>        { q, cands, n, em } o que a busca achou (só a aba grava)
  //   a:<lista>:<id>        a decisão da revisão: { foto, w, h, item, ... } ou { nenhuma }
  const chaveBusca = (lid, id) => "c:" + lid + ":" + id;
  const chaveDecisao = (lid, id) => "a:" + lid + ":" + id;

  // Espera entre buscas: [25, 40) s, +60 s a cada 10.
  function espera(n, sorte = Math.random()) {
    return RITMO.min + Math.floor(sorte * RITMO.varia) + (n > 0 && n % RITMO.cada === 0 ? RITMO.extra : 0);
  }

  // --- Recorte ---
  // Os quatro cantos que a pessoa marca na foto, NA ORDEM DA CARTA (topo-esq.,
  // topo-dir., base-dir., base-esq.; topo = o topo da arte). Carta deitada na
  // foto sai em pé, porque quem diz onde é o topo é a ordem dos cliques.
  //
  // Tamanho de saída = a receita das fotos do Suruga-ya (README do
  // assets/cards/naruto, 術-211): 63:88 na largura que a carta tem na foto,
  // sem ampliar, no máximo 640; cantos no raio 25,5/640; q90 até ~350 px de
  // largura e q80 a 640. A largura vem da média das bordas de cima e de baixo
  // e da altura convertida (63/88), a maior das duas: em foto inclinada uma
  // delas encolhe, a outra não.
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function tamanhoSaida(cantos) {
    const [a, b, c, d] = cantos;
    const larg = (dist(a, b) + dist(d, c)) / 2;
    const alt = (dist(a, d) + dist(b, c)) / 2;
    const w = Math.max(1, Math.min(640, Math.round(Math.max(larg, (alt * 63) / 88))));
    return { w, h: Math.round((w * 88) / 63) };
  }
  const qualidade = (w) => (w >= 500 ? 0.8 : w >= 420 ? 0.85 : 0.9);
  const raioCanto = (w) => (25.5 / 640) * w;
  // Pequena demais pra servir: a busca mostra, a revisão avisa.
  const PEQUENA = 260;

  // Homografia: a matriz 3×3 (9 números, h[8] = 1) que leva os 4 pontos de
  // `de` para os 4 de `para`. O recorte usa a INVERSA (do retângulo de saída
  // pra foto): pra cada pixel da saída, onde ler na foto.
  function homografia(de, para) {
    const A = [], B = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = de[i], [u, v] = para[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
    }
    const h = resolve(A, B);
    return h ? h.concat([1]) : null;
  }
  // Eliminação de Gauss com pivô parcial (8×8).
  function resolve(A, B) {
    const n = B.length, M = A.map((l, i) => l.concat([B[i]]));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let l = c + 1; l < n; l++) if (Math.abs(M[l][c]) > Math.abs(M[p][c])) p = l;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let l = 0; l < n; l++) {
        if (l === c) continue;
        const f = M[l][c] / M[c][c];
        for (let k = c; k <= n; k++) M[l][k] -= f * M[c][k];
      }
    }
    return M.map((l, i) => l[n] / l[i]);
  }
  function aplica(h, x, y) {
    const z = h[6] * x + h[7] * y + h[8];
    return [(h[0] * x + h[1] * y + h[2]) / z, (h[3] * x + h[4] * y + h[5]) / z];
  }
  // Os 4 cantos formam um quadrilátero convexo na ordem dada (sem cruzar)?
  function convexo(p) {
    let sinal = 0;
    for (let i = 0; i < 4; i++) {
      const a = p[i], b = p[(i + 1) % 4], c = p[(i + 2) % 4];
      const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(z) < 1e-9) return false;
      if (sinal && Math.sign(z) !== sinal) return false;
      sinal = Math.sign(z);
    }
    return true;
  }
  // Recorta: lê a foto (RGBA, largura sw × altura sh) e escreve a carta em
  // `out` (RGBA, w × h), com amostragem bilinear. ss = superamostragem: o
  // recorte sai ss× maior e a página reduz (a borda fica sem serrilhado).
  function recorta(foto, sw, sh, cantos, w, h, out) {
    const inv = homografia([[0, 0], [w, 0], [w, h], [0, h]], cantos);
    if (!inv) return false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const [fx, fy] = aplica(inv, x + 0.5, y + 0.5);
        const px = Math.min(sw - 1.001, Math.max(0, fx - 0.5)), py = Math.min(sh - 1.001, Math.max(0, fy - 0.5));
        const x0 = Math.floor(px), y0 = Math.floor(py), dx = px - x0, dy = py - y0;
        const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
        const o = (y * w + x) * 4;
        for (let k = 0; k < 4; k++) {
          const top = foto[i00 + k] * (1 - dx) + foto[i10 + k] * dx;
          const bot = foto[i01 + k] * (1 - dx) + foto[i11 + k] * dx;
          out[o + k] = Math.round(top * (1 - dy) + bot * dy);
        }
      }
    }
    return true;
  }

  // --- Exportação ---
  // O JSON que vai junto das imagens: de onde veio cada uma, pro
  // scripts/imagens-lojas.mjs registrar a procedência (contrato 4 do
  // docs/CATALOGO.md: fonte com procedência).
  function procedencia(lista, decisoes, hoje) {
    const imagens = [];
    for (const c of lista.cartas) {
      const d = decisoes[c.id];
      if (!d || d.nenhuma || !d.foto) continue;
      imagens.push({ id: c.id, numero: c.numero, arquivo: c.id + ".webp", loja: "mercari", item: d.item, url: ANUNCIO + d.item, foto: d.url, titulo: d.titulo, w: d.w, h: d.h, cantos: d.cantos, revisado: d.em });
    }
    return { lista: lista.nome, jogo: lista.jogo, exportado: hoje, imagens };
  }
  const dataUrlParaBytes = (u) => {
    const b64 = String(u).split(",")[1] || "";
    if (typeof atob === "function") { const s = atob(b64); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
    return null;
  };

  raiz.SLVImagens = {
    MERCARI, ANUNCIO, RITMO, FALHA, MAX_CANDIDATAS, PEQUENA,
    normaliza, nomeCurto, regexDoNumero, classifica, consultas, candidatas,
    leLista, idDaLista, chaveBusca, chaveDecisao, espera,
    tamanhoSaida, qualidade, raioCanto, homografia, aplica, convexo, recorta,
    procedencia, dataUrlParaBytes,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
