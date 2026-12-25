// Núcleo do coletor de vendas (2026-12-04): o que NÃO depende de loja nem de
// navegador. É o mesmo arquivo em três lugares:
//   - na extensão, no mundo isolado de cada loja (o laço de busca) e no popup
//     (a exportação);
//   - no service worker da extensão (importScripts: endereços e ritmo);
//   - nos testes (tests/precos-vendas-extensao.test.mjs, por vm).
// Script clássico, sem import/export: content script e service worker da
// extensão não carregam módulo sem bundler, e o repositório não tem build.
//
// O classificador e a exportação vieram do coletor de colar no console
// (scripts/precos-vendas/coletor.js, que saiu com a extensão; a última versão
// está em `git show 3da7113c:scripts/precos-vendas/coletor.js`), copiados sem
// mudar uma regra: 200 mil títulos sorteados deram a mesma classificação nos
// dois, e a exportação as mesmas linhas. Depois disso só entrou a correção
// do Grand Box DX que o coletor.js ganhou na #432 (S.numDx). A CLI (scripts/precos-vendas.mjs →
// lerExportacao) lê esta saída, e a régua do preço mora lá
// (scripts/lib/precos-vendas.mjs), não aqui.
(function (raiz) {
  "use strict";

  // Iene → dólar pelo câmbio fixo (BCE no dia da coleta do piloto). A mesma
  // conta do coletor antigo: trocar aqui troca nas duas lojas japonesas.
  const JPY = 160.35;

  // O termo que vai antes do número da carta em cada loja.
  const BUSCA = { "130point": "hyper battle ", yahoo: "ハイパーバトル ", mercari: "ハイパーバトル " };

  // Endereço da aba de cada loja e o ritmo entre cartas ([mínimo, variação]
  // em ms; +60 s a cada 10 cartas, no laço). O 130point foi pra 35–55 s
  // depois que a verificação do Cloudflare apertou (2026-12-04); Yahoo e
  // Mercari rodaram 744 cartas a 25–40 s sem bloqueio.
  // Yahoo e Mercari rodam no /robots.txt: página sem o app da loja, que não
  // acumula memória nem navega sozinha (o Mercari congelou perto de 180
  // cartas com o app em cima e saiu pra "/" três vezes). O Yahoo busca por
  // fetch na mesma origem, então qualquer página dele serve; a do robots.txt
  // também deixa a navegação normal no Yahoo fora do alcance da extensão.
  //
  // varre (= itens por página): em vez de uma busca por carta, a loja
  // pesquisa só o termo (BUSCA sem o número) e pagina até o fim; as vendas vão pras cartas pelo
  // número no título (criaColeta → distribui). Medido em 2026-12-04 (PR #431):
  // no Yahoo, 77 páginas de 100 cobrem os 180 dias que ele guarda e acham as
  // mesmas vendas da busca por carta (2.385 × 2.379 avulsas nas 594 cartas já
  // coletadas, nenhuma carta perdeu), com 77 pedidos em vez de 786 (~40 min em
  // vez de ~7 h). No Mercari não serve (para em 100 páginas, ~4 meses de
  // anúncios): segue carta por carta.
  //
  // datas (= teto de vendas por busca): o 130point também pesquisa só o termo,
  // mas em FATIAS DE DATA (varreDatas, abaixo), porque cada busca devolve no
  // máximo as 200 vendas mais recentes (~2,4 dias do jogo inteiro em
  // nov–dez). Medido em 2026-12-08: o filtro "Sold date" vai pro servidor
  // (soldDateMin/soldDateMax, dias UTC, as duas pontas inclusas), fatias
  // encadeadas não deixam buraco, e o termo acha as mesmas vendas da busca
  // por carta (35 de 35 na janela). ~100 fatias cobrem os ~320 dias que o
  // filtro alcança; depois, cada volta só busca o que vendeu desde a última.
  const LOJAS = {
    "130point": { nome: "130point", mercado: "eBay · EUA", url: "https://130point.com/search", pausa: [35000, 20000], datas: 200 },
    yahoo: { nome: "Yahoo Leilões", mercado: "Japão", url: "https://auctions.yahoo.co.jp/robots.txt", pausa: [25000, 15000], varre: 100 },
    mercari: { nome: "Mercari", mercado: "Japão", url: "https://jp.mercari.com/robots.txt", pausa: [25000, 15000] },
  };

  // Chave de uma carta buscada no chrome.storage.local. O id da coleta
  // separa uma lista da outra (o papel do SLV_KEY do coletor antigo).
  const chaveCarta = (coleta, fonte, k) => "c:" + coleta + ":" + fonte + ":" + k;

  // Perfis de set (2026-12-08): outro jogo vintage com outro jeito de
  // escrever número e título (Dragon Ball Carddass: "No.13", "⑬", "13
  // ヤムチャ") registra o seu em perfis.js, carregado depois deste arquivo.
  // A lista diz qual usar ({ perfil: "dbc" }); sem perfil é o Hyper Battle,
  // com tudo daqui igual a antes.
  const PERFIS = {};
  const perfil = (nome) => (nome && PERFIS[nome]) || null;

  // A mesma venda vinda de duas buscas (páginas do Yahoo que andaram, fatias
  // do 130point que se encostam, busca por carta × varredura): o id da loja,
  // ou data + título quando ela não dá id.
  const idDaVenda = (r) => r[3] || r[0] + "|" + r[2];
  // Linha crua guardada: [ms, US$, título, id] e, no 130point por fatias, o
  // tipo de venda (L<lances> leilão, F preço fixo, O oferta aceita).
  const linha = (v) => {
    const r = [v.ms, Math.round(v.usd * 100) / 100, (v.t || "").slice(0, 120), v.id];
    if (v.tipo) r.push(v.tipo);
    return r;
  };

  // A lista que o scripts/precos-vendas/lista.mjs gera. Aceita o JSON de
  // hoje ({ jogo, prefixo, nome, sets, perfil, cartas }), a lista pura e o
  // formato de colar no console (window.SLV_CARDS=[...];), pra lista já gerada.
  // Cada carta: [chave, número impresso, nome EN, nome JP, set, ano].
  function leLista(texto) {
    let t = String(texto || "").trim();
    if (t.startsWith("window.")) t = t.slice(t.indexOf("["), t.lastIndexOf("]") + 1);
    const v = JSON.parse(t);
    const l = Array.isArray(v) ? { cartas: v } : v || {};
    if (!Array.isArray(l.cartas) || !l.cartas.length) throw new Error("a lista não tem cartas");
    const P = perfil(l.perfil);
    if (l.perfil && !P) throw new Error("perfil desconhecido: " + l.perfil);
    const numero = P ? P.numero : /^[A-Z]+[0-9]+$/;
    for (const c of l.cartas) {
      if (!Array.isArray(c) || c.length < 6 || !c[0] || !numero.test(String(c[1]))) {
        throw new Error("carta fora do formato [chave, número, nome EN, nome JP, set, ano]: " + JSON.stringify(c));
      }
    }
    return { jogo: l.jogo || "", prefixo: l.prefixo || "", nome: l.nome || "", sets: l.sets || [], perfil: l.perfil || "", cartas: l.cartas };
  }

  // Id estável da lista (FNV-1a do conteúdo): escolher a MESMA lista de novo
  // retoma a coleta em vez de começar outra.
  function idDaLista(cartas) {
    const s = JSON.stringify(cartas);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(36);
  }

  const cortadaNaNota = (titulo) => [...String(titulo || "")].length === 40 && /[\s】)](?:PS?|PCG?|BG?|AR?|CG?|SG?|鑑)$/.test(String(titulo).normalize("NFKC").toUpperCase());

  // O mesmo corte no meio do NÚMERO: "… うちはイタチ NF-33" era a NF-338 (visto na
  // foto, 2026-12-25), e a venda ia pra NF-033. Título de 40 letras que acaba em
  // um ou dois dígitos não diz o número inteiro.
  const cortadoNoNumero = (titulo) => [...String(titulo || "")].length === 40 && /(?<![0-9])[0-9]{1,2}$/.test(String(titulo).normalize("NFKC"));

  // As regras de uma lista: cartas, irmãs de número, classificador e
  // exportação. O objeto S e os nomes S.x são os do coletor antigo de
  // propósito: o miolo abaixo é o mesmo texto, linha por linha. Com perfil
  // (perfis.js), o perfil troca no fim o que for dele (S.classifica, S.nums…).
  function criaColeta(cartas, nomePerfil) {
    const S = {};
    S.cards = cartas.map(([k, n, en, jp, s, ano]) => ({ k, n, en, jp, s, ano }));
    // Mesmo número em duas cartas do MESMO set: o título só serve se disser o
    // nome (o lista.mjs já tira as que nem nome japonês têm).
    S.irmas = {};
    for (const c of S.cards) (S.irmas[c.s + "|" + c.n] = S.irmas[c.s + "|" + c.n] || []).push(c);
    // Números que o Grand Box DX divide com outro set (C400…, H12, S94, FP31…):
    // só nesses o "DX" do título decide de qual set é o anúncio.
    S.numDx = new Set(S.cards.filter((c) => c.s === "gbdx" && S.cards.some((x) => x.n === c.n && x.s !== "gbdx")).map((c) => c.n));

    S.N = (s) => (s || "").normalize("NFKC").toUpperCase();
    // Número = prefixo + dígitos: C (personagem), S (especial), H (habilidade),
    // FP (campo). "C-05", "C5" e "C05" são o mesmo número.
    S.parte = (n) => { const m = /^([A-Z]+)(\d+)$/.exec(n); return [m[1], +m[2]]; };
    S.pad = (n) => { const [p, d] = S.parte(n); return p + String(d).padStart(2, "0"); };
    S.alvo = (n) => { const [p, d] = S.parte(n); return new RegExp("(?<![A-Z0-9-])" + p + "[-.]?0*" + d + "(?![0-9])"); };
    S.nums = (t) => [...t.matchAll(/(?<![A-Z0-9-])(FP|[CSH])[-.]?0*(\d{1,3})(?![0-9])/g)].map((m) => m[1] + String(+m[2]).padStart(2, "0"));

    // O anúncio cita OUTRO set que não o da carta? Os números do Hyper Battle
    // seguem corridos entre os sets, então isso pega reimpressão (Treasure Pack,
    // o Grand Box DX repetindo números da Grand Line Compilation 1 e do Grand
    // Box 4) e anúncio com o set trocado. Etiquetas: st1…st7 (Nth Stage),
    // gb1…gb5 e gbdx (Grand Box), glc1…glc3 (Grand Line Compilation).
    S.outroSet = (t, c) => {
      if (/TREASURE|トレジャー/.test(t)) return true;
      const fam = c.s.replace(/\d+$|dx$/, ""), num = c.s === "gbdx" ? "dx" : +c.s.replace(/\D/g, "");
      const gb = /GRAND ?BOX|グランドボックス/.test(t);
      const glc = /COMPILATION|コンピ/.test(t);
      const dx = /(?<![A-Z])DX(?![A-Z])|DELUXE|デラックス/.test(t);
      const st = new Set([...t.matchAll(/(?<![0-9A-Z])([1-7])(?:ST|ND|RD|TH)(?![A-Z])/g)].map((m) => +m[1]));
      for (const m of t.matchAll(/(?<![0-9])([1-7])弾/g)) st.add(+m[1]);
      if (/\bSECOND\b|セカンド/.test(t)) st.add(2);
      if (/\bTHIRD\b|サード/.test(t)) st.add(3);
      // Carta do Grand Box DX com número só dela (C520–C546, S127–S137,
      // H36–H40, FP43–FP46) não tem com quem confundir, e o eBay quase nunca
      // escreve "DX" no título: exigir o "DX" deixou as 47 sem preço nenhum
      // (2026-12-04, ex.: "C520 Monkey D. Luffy Holo ... Hyper Battle" caía
      // como outro set). Mesma correção do coletor.js na #432.
      if ((num === "dx") !== dx && !(num === "dx" && !S.numDx.has(c.n))) return true;
      if (fam === "st") return gb || glc || [...st].some((x) => x !== num);
      // Grand Box e Compilation: "第2弾"/"2nd" podem ser o número da própria
      // caixa; só "STAGE" com ordinal aponta pra um Nth Stage.
      if (/STAGE|ステージ/.test(t) && st.size) return true;
      const vol = (re) => { const m = t.match(re); return m ? +m[1] : null; };
      if (fam === "gb") {
        if (glc) return true;
        const v = vol(/(?:GRAND ?BOX|グランドボックス)\s*(?:VOL\.?\s*|第\s*)?([1-5])(?![0-9])/);
        return num !== "dx" && v !== null && v !== num;
      }
      if (fam === "glc") {
        if (gb) return true;
        const v = vol(/(?:COMPILATION|コンピレーション|コンピ)\s*(?:VOL\.?\s*|第\s*)?([1-3])(?![0-9])/);
        return v !== null && v !== num;
      }
      return false;
    };

    // Classifica um anúncio pelo título. b: "r" = avulsa (entra no preço), "e" =
    // versão com erro de impressão (à parte), "g" = graduada (g = empresa+nota),
    // "x" = descartada (w = motivo). A ordem importa: cada regra veio de um falso
    // positivo do piloto ("1ST EVER SET" virava lote; "S05 Card" virava 5 cartas;
    // reimpressão do Treasure Pack 2001 sem o nome do pack).
    S.classifica = (titulo, c) => {
      const t = S.N(titulo);
      if (!S.alvo(c.n).test(t)) return { b: "x", w: "sem-numero" };
      const op = /ONE ?PIECE|ワンピース/.test(t);
      if (!op && /HUNTER|ハンター|DRAGON ?BALL|ドラゴンボール|NARUTO|ナルト|DIGIMON|デジモン|POKEMON|ポケモン|遊戯王|幽遊白書|YU ?YU/.test(t)) return { b: "x", w: "outro-jogo" };
      // Nome vazio não conta como achado ("".includes vale sempre).
      const nome = (c.jp && t.includes(S.N(c.jp))) || (c.en && t.includes(S.N(c.en.split(/[\s']/)[0])));
      if (!op && !nome) return { b: "x", w: "sem-one-piece" };
      if (!/HYPER ?BATTLE|ハイパーバトル|CARDDASS|カードダス/.test(t) && !(op && nome)) return { b: "x", w: "sem-hyper-battle" };
      if ([...new Set(S.nums(t))].some((x) => x !== S.pad(c.n))) return { b: "x", w: "varios-numeros" };
      const irmas = S.irmas[c.s + "|" + c.n] || [];
      if (irmas.length > 1) {
        const meu = S.N(c.jp);
        if (!t.includes(meu) || irmas.some((o) => o !== c && S.N(o.jp).length > meu.length && t.includes(S.N(o.jp)))) return { b: "x", w: "mesmo-numero" };
      }
      // Hífen opcional: "10-Card Set" (S57 no eBay, 2026-12-04) passava como avulsa.
      const q = t.match(/(?<![A-Z0-9])(\d+)\s*-?\s*(枚|点|CARDS?\b|PCS\b)/);
      if (/\bLOTS?\b|SET OF|COMPLETE SET|FULL SET|BUNDLE|まとめ|セット|コンプ|全種/.test(t) || (q && +q[1] >= 2 && +q[1] < 1900)) return { b: "x", w: "lote" };
      if (S.outroSet(t, c)) return { b: "x", w: "outro-set" };
      // Ano no título que não é o do set = reimpressão (ou set trocado).
      const anos = [...t.matchAll(/(?<![0-9])(199[89]|200[0-6])(?![0-9円])/g)].map((m) => +m[1]);
      if (anos.length && c.ano && !anos.includes(c.ano)) return { b: "x", w: "ano-diferente" };
      if (/PROXY|REPRINT|FAKE|REPLICA|オリカ|レプリカ|CUSTOM|複製/.test(t)) return { b: "x", w: "replica" };
      const g = t.match(/(PSA|BGS|CGC|SGC|TAG|ARS|AGS|BECKETT)\s*-?\s*(10|[1-9](?:\.5)?)(?![0-9])/);
      if (g) return { b: "g", g: (g[1] === "BECKETT" ? "BGS" : g[1]) + g[2] };
      if (/PSA|BGS|CGC|SGC|ARS|鑑定|GRADED|SLAB/.test(t)) return { b: "x", w: "graduada-sem-nota" };
      if (/ジャンク|傷あり|キズあり|DAMAGED|\bPOOR\b|HEAVILY|\bHP\b|CREASE|折れ/.test(t)) return { b: "x", w: "danificada" };
      if (/ERROR|ERRATA|MISPRINT|エラー|誤植|ミスプリ|朗/.test(t)) return { b: "e" };
      return { b: "r" };
    };

    // Guarda as linhas CRUAS (data, US$, título, id) e classifica só na
    // exportação: mudar o classificador não exige buscar de novo.
    // db = { chave: { q, rows: [[ms, usd, título, id], ...], ok } }.
    // agora = hora da exportação: os "dias" de cada venda contam dela (a CLI
    // conta da data da pasta, que é o dia da exportação).
    // reimp = vendas de reimpressão de cada carta, somadas nas lojas da
    // coleta (S.reimpressoes, logo abaixo); sem ele, nada muda.
    S.analisa = (chave, db, agora, reimp) => {
      const c = db[chave];
      const card = S.cards.find((x) => x.k === chave);
      const exigeMarca = !!(reimp && S.corteReimpressao && (reimp[chave] || 0) >= S.corteReimpressao);
      const k = [], x = {};
      for (const [ms, usd, t, id] of c.rows) {
        let cl = S.classifica(t, card);
        if (exigeMarca && cl.b === "r" && !S.temMarca(t, card)) cl = { b: "x", w: "sem-marca" };
        if (cl.b === "x") { x[cl.w] = (x[cl.w] || 0) + 1; continue; }
        k.push([Math.round((agora - ms) / 864e5), usd, cl.b === "g" ? cl.g : cl.b, t, id]);
      }
      return { n: c.rows.length, k, x };
    };
    // Reimpressão à venda (2026-12-10, decisão do Fernando no NARUTO カード
    // ゲーム): o título sem ano não diz se a carta é a tiragem do set ou a
    // reimpressão de mesmo desenho, e onde a reimpressão vende muito o "sem
    // ano" tem boa chance de ser ela (o 忍-43 do 巻ノ弐: uma de 2004 e três
    // "復刻版" no Mercari, e o "sem ano" puxava o preço pra US$ 25 contra
    // US$ 67 do que diz 初期/当時). O perfil diz o que é venda de reimpressão
    // (S.ehReimpressao), o que marca a tiragem do set (S.temMarca) e a partir
    // de quantas vendas de reimpressão em 365 dias o título sem marca deixa
    // de contar (S.corteReimpressao). A conta é por carta e SOMA as lojas
    // (S.exportaLojas): 2 no Yahoo e 1 no Mercari são 3. Perfil sem isso
    // (Hyper Battle, dbc…) não muda.
    S.reimpressoes = (db, agora) => {
      const n = {};
      if (!S.ehReimpressao) return n;
      for (const c of S.cards) {
        if (!db[c.k]) continue;
        for (const [ms, , t] of db[c.k].rows) {
          if (Math.round((agora - ms) / 864e5) <= 365 && S.ehReimpressao(t, c)) n[c.k] = (n[c.k] || 0) + 1;
        }
      }
      return n;
    };
    S.fmt = (v) => (v < 20 ? v.toFixed(1) : String(Math.round(v)));
    // Uma linha por carta (chave = id sem o prefixo): C04|n151|r=dias:US$,...|e=n:med:mín:máx|g=PSA10:n:med,...|x=motivo:n,...
    // r = até 40 avulsas do último ano, as mais recentes primeiro.
    // Na ordem da lista (o coletor antigo saía na ordem da busca, que era a
    // mesma; a CLI não depende da ordem). Carta ainda não buscada fica de fora.
    S.exporta = (db, agora = Date.now(), reimp) => {
      const med = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
      return S.cards.filter((x) => db[x.k]).map((x) => x.k).map((n) => {
        const c = S.analisa(n, db, agora, reimp);
        const k = c.k.filter((v) => v[0] <= 365).sort((a, b) => a[0] - b[0]);
        const r = k.filter((v) => v[2] === "r").slice(0, 40).map((v) => v[0] + ":" + S.fmt(v[1])).join(",");
        const e = k.filter((v) => v[2] === "e").map((v) => v[1]);
        const es = e.length ? [e.length, S.fmt(med(e)), S.fmt(Math.min(...e)), S.fmt(Math.max(...e))].join(":") : "";
        const gm = {};
        k.filter((v) => v[2] !== "r" && v[2] !== "e").forEach((v) => (gm[v[2]] = gm[v[2]] || []).push(v[1]));
        const gs = Object.entries(gm).map(([g, xs]) => g + ":" + xs.length + ":" + S.fmt(med(xs))).join(",");
        return n + "|n" + c.n + "|r=" + r + "|e=" + es + "|g=" + gs + "|x=" + Object.entries(c.x).map(([a, b]) => a + ":" + b).join(",");
      }).join("\n");
    };
    // As lojas de uma coleta juntas ({ yahoo: db, mercari: db, … }): soma as
    // vendas de reimpressão de cada carta em todas e exporta cada loja com a
    // soma. É o que o popup chama; uma loja sozinha não vê a reimpressão que
    // vendeu na outra.
    S.exportaLojas = (dbs, agora = Date.now()) => {
      const reimp = {};
      for (const db of Object.values(dbs)) for (const [k, n] of Object.entries(S.reimpressoes(db, agora))) reimp[k] = (reimp[k] || 0) + n;
      const out = {};
      for (const [f, db] of Object.entries(dbs)) out[f] = S.exporta(db, agora, reimp);
      return out;
    };

    // Varredura do termo (LOJAS.varre): cada venda vai pra toda carta cujo
    // número aparece no título, como se tivesse vindo da busca por carta;
    // número repetido (Grand Box DX × Compilation 1) e título com dois
    // números caem em todas, e o classificador decide na exportação, igual.
    // A busca por carta trazia também anúncios SEM o número (descartados como
    // "sem-numero"); aqui eles nem entram: o n= e o x= da linha mudam, o r=
    // (o que a CLI lê) não. A varredura vê a loja inteira, então carta sem
    // venda é zero confirmado (ok), e "refazer zeros" não tem o que refazer.
    // A lista anda enquanto se pagina (2026-12-04: 3 leilões repetidos entre
    // páginas do Yahoo): o mesmo id entra uma vez só.
    // As cartas de cada número, montadas no primeiro uso: um perfil de set
    // que troca S.pad/S.nums depois daqui (o dbc, 2026-12-08) vale também
    // pra distribuição.
    let porNumero = null;
    S.cartasDo = (titulo) => {
      if (!porNumero) {
        porNumero = {};
        for (const c of S.cards) (porNumero[S.pad(c.n)] = porNumero[S.pad(c.n)] || []).push(c);
      }
      return [].concat(...[...new Set(S.nums(S.N(titulo)))].map((n) => porNumero[n] || []));
    };
    // O título traz algum número de carta, da lista ou não (fotos.mjs: a foto
    // só decide onde o título não diz).
    S.temCodigo = (titulo) => S.nums(S.N(titulo)).length > 0;
    S.distribui = (rows) => {
      const db = {}, visto = new Set();
      for (const c of S.cards) db[c.k] = { q: c.n, rows: [], ok: 1 };
      for (const r of rows) {
        const id = idDaVenda(r);
        if (visto.has(id)) continue;
        visto.add(id);
        for (const c of S.cartasDo(r[2])) db[c.k].rows.push(r);
      }
      return db;
    };

    // Varredura por fatias de data (130point): as vendas de cada fatia
    // ENTRAM no que a carta já tem, em vez de trocar. A busca por carta
    // alcança dez/2024 e a fatia só ~320 dias; trocando, a referência EUA de
    // 9 das 571 cartas com venda mudava (3 perdiam o mercado), medido na
    // coleta de 2026-12-04. Carta que só a varredura viu fica marcada (v: 1):
    // a busca por carta ainda não passou por ela. Devolve as chaves que
    // mudaram, pra gravar só essas.
    // Os ids de cada carta ficam fora da entrada (WeakMap): a entrada vai
    // inteira pro chrome.storage, que não guarda Set.
    const idsDe = new WeakMap();
    S.junta = (db, rows) => {
      const mudou = new Set();
      for (const r of rows) {
        for (const c of S.cartasDo(r[2])) {
          const e = db[c.k] || (db[c.k] = { q: c.n, rows: [], v: 1 });
          if (!idsDe.has(e)) idsDe.set(e, new Set(e.rows.map(idDaVenda)));
          const ids = idsDe.get(e);
          if (ids.has(idDaVenda(r))) continue;
          ids.add(idDaVenda(r));
          e.rows.push(r);
          mudou.add(c.k);
        }
      }
      return [...mudou];
    };
    // Fim da varredura (janela inteira coberta): carta sem venda nenhuma é
    // zero confirmado, como na busca por carta que voltou 200.
    S.fecha = (db) => {
      const mudou = [];
      for (const c of S.cards) {
        const e = db[c.k];
        if (e && (e.ok || !e.v)) continue;
        db[c.k] = Object.assign(e || { q: c.n, rows: [], v: 1 }, { ok: 1 });
        mudou.push(c.k);
      }
      return mudou;
    };

    // Como escrever a carta num título que não diz o número (fotos.mjs).
    S.escreve = (c) => c.n;
    const P = perfil(nomePerfil);
    if (P) P.ajusta(S);
    // O Mercari corta o título na 40ª letra, e o "PSA10" do fim vira um "P"
    // solto: "や*ん様 … うちはサスケ DN113 P" entrava como carta avulsa a
    // US$ 1.826 (2026-12-25). Título de 40 letras que acaba no começo do nome
    // de uma graduadora é graduada sem nota, em qualquer perfil.
    const classifica = S.classifica;
    S.classifica = (titulo, c) => {
      const r = classifica(titulo, c);
      if (r.b === "r" && cortadaNaNota(titulo)) return { b: "x", w: "graduada-sem-nota" };
      const fim = r.b === "r" && cortadoNoNumero(titulo) && /(\d+)\D*$/.exec(c.n);
      if (fim && +fim[1] === +/(\d+)$/.exec(titulo.normalize("NFKC"))[1]) return { b: "x", w: "titulo-cortado" };
      return r;
    };
    return S;
  }

  // O laço de uma loja (era o S.roda do coletor antigo). Não sabe de
  // navegador: quem chama dá a busca, o relógio e onde guardar.
  //   o.cards      as cartas da lista (criaColeta(...).cards)
  //   o.db         o que já foi buscado ({ chave: { q, rows, ok } }); o laço
  //                pula essas, então recarregar a página RETOMA
  //   o.busca(n)   → null (bloqueou) | { itens: [{ t, usd, ms, id }], ok }
  //                (ok = a loja confirmou a busca: zero com ok é zero mesmo)
  //   o.grava(k, entrada), o.dorme(ms), o.parar() → bool, o.avisa(texto)
  //   o.pausa      [mínimo, variação] em ms entre cartas
  //   o.refazZeros depois da volta normal, busca de novo as cartas com 0
  //                venda SEM confirmação da loja
  //   o.consulta(c) (perfil) a chave da busca de uma carta; sem ela é o
  //                número (o.busca soma o termo da loja). Mesma chave =
  //                mesma busca, reaproveitada.
  //   o.junta      a busca ENTRA no que a carta já tem (130point: a
  //                varredura por fatias pode ter passado antes); sem ele,
  //                troca, como sempre foi
  // Carta que só a varredura por fatias viu (v: 1) conta como não buscada:
  // é pra ela que a busca por carta existe ainda (alcança antes de jan/2026).
  // Devolve "fim", "parado" ou o motivo de ter parado sozinho.
  //
  // Coleta longa (744 cartas ≈ 8 h por loja) roda sem ninguém olhando: um
  // bloqueio ou erro PAUSA 10 min e tenta a mesma carta de novo; só a 3ª
  // falha seguida para. 12 buscas vazias seguidas também param (bloqueio
  // calado), a não ser que uma carta que já veio cheia volte cheia de novo.
  async function roda(o) {
    const db = o.db, sorteio = o.sorteio || Math.random;
    let zeros = 0, i = 0;
    const pendente = (e, refaz) => !e || !!e.v || (refaz && !e.ok && !e.rows.length);
    for (const c of [...o.cards, ...(o.refazZeros ? o.cards.map((x) => Object.assign({}, x, { refaz: true })) : [])]) {
      const k = c.k;
      if (o.parar()) return "parado";
      if (!pendente(db[k], c.refaz)) continue;
      if (c.refaz) o.avisa("rodando (refazendo zeros sem confirmação)");
      // Número repetido (Grand Box DX × Compilation 1), ou o mesmo nome no
      // perfil que busca por nome: mesma busca, reaproveita. Entrada que só
      // a varredura viu (v) não é busca, não serve.
      const q = o.consulta ? o.consulta(c) : c.n;
      const igual = Object.values(db).find((v) => v.q === q && !v.v && (!c.refaz || v.ok || v.rows.length));
      let r;
      for (let tent = 1; !igual && r === undefined; tent++) {
        let x, motivo;
        try { x = await o.busca(q); if (x === null) motivo = "bloqueio"; } catch (e) { motivo = "erro: " + e.message; }
        if (!motivo) { r = x; break; }
        if (tent >= 3) return motivo + " em " + k + " (3 tentativas)";
        o.avisa("pausa 10 min (" + motivo + " em " + k + ", tentativa " + tent + ")");
        await o.dorme(600000);
        if (o.parar()) return "parado";
        o.avisa("rodando");
      }
      const e = igual ? { q, rows: igual.rows } : { q, rows: r.itens.filter((v) => v.usd > 0 && v.ms > 0).map(linha) };
      if (o.junta && db[k]) {
        const ids = new Set(e.rows.map(idDaVenda));
        e.rows = e.rows.concat(db[k].rows.filter((x) => !ids.has(idDaVenda(x))));
      }
      if (igual ? igual.ok : r.ok) e.ok = 1;
      db[k] = e;
      await o.grava(k, e);
      if (igual) continue;
      zeros = r.itens.length ? 0 : zeros + 1;
      // 12 vazias seguidas: bloqueio calado OU set sem venda mesmo (no eBay,
      // o 3rd Stage tem dezenas de cartas seguidas sem nenhuma). Refaz uma
      // carta que já veio cheia: voltou cheia de novo, era o set, e segue.
      if (zeros >= 12) {
        const cheia = Object.values(db).find((v) => v.rows.length >= 5);
        await o.dorme(30000);
        if (o.parar()) return "parado";
        const teste = cheia ? await o.busca(cheia.q).catch(() => null) : null;
        if (!teste || !teste.itens.length) return "12 vazias seguidas até " + k + " (e a carta de teste também)";
        zeros = 0;
      }
      i++;
      const [pmin, pvar] = o.pausa;
      await o.dorme(pmin + sorteio() * pvar + (i % 10 === 0 ? 60000 : 0));
    }
    return "fim";
  }

  // A varredura de uma loja (LOJAS.varre): pagina o termo até o fim, no
  // mesmo ritmo e com a mesma paciência do laço por carta.
  //   o.paginas    as páginas já buscadas ({ b: { rows, total, em } }); a
  //                varredura pula essas, então recarregar a página RETOMA
  //   o.pagina(b)  → null (bloqueou) | { itens: [{ t, usd, ms, id }], total }
  //                b = posição do 1º item da página (1, 101, 201…)
  //   o.por        itens por página (LOJAS.varre)
  //   o.grava(b, pagina), o.dorme(ms), o.parar() → bool, o.pausa, o.agora()
  //   o.avisa(texto, { pagina, paginas })
  // Devolve "fim" (todas as páginas em o.paginas), "parado" ou o motivo.
  // A 1ª página vazia é bloqueio calado (o termo do jogo tem milhares de
  // vendas), não "nenhuma venda": nada é gravado como zero.
  async function varre(o) {
    const sorteio = o.sorteio || Math.random, agora = o.agora || Date.now, por = o.por;
    const paginas = (total) => Math.max(1, Math.ceil(total / por));
    let b = 1, i = 0;
    for (;;) {
      if (o.parar()) return "parado";
      let p = o.paginas[b];
      if (!p) {
        let x;
        for (let tent = 1; ; tent++) {
          let motivo;
          try {
            x = await o.pagina(b);
            if (x === null) motivo = "bloqueio";
            else if (b === 1 && !x.itens.length) motivo = "1ª página vazia";
          } catch (e) { motivo = "erro: " + e.message; }
          if (!motivo) break;
          const onde = "página " + (1 + (b - 1) / por);
          if (tent >= 3) return motivo + " na " + onde + " (3 tentativas)";
          o.avisa("pausa 10 min (" + motivo + " na " + onde + ", tentativa " + tent + ")");
          await o.dorme(600000);
          if (o.parar()) return "parado";
        }
        p = { rows: x.itens.filter((v) => v.usd > 0 && v.ms > 0).map((v) => [v.ms, Math.round(v.usd * 100) / 100, (v.t || "").slice(0, 120), v.id]), total: +x.total || 0, em: agora(), n: x.itens.length };
        o.paginas[b] = p;
        await o.grava(b, p);
        i++;
      }
      const pagina = 1 + (b - 1) / por;
      o.avisa("varrendo: página " + pagina + " de " + paginas(p.total), { pagina, paginas: paginas(p.total) });
      // Fim: página vazia ou o total que a loja informa já coberto (ele
      // anda um pouco durante a varredura: vale o da página mais recente).
      if (!p.n || b + por > p.total) return "fim";
      b += por;
      if (!o.paginas[b]) {
        const [pmin, pvar] = o.pausa;
        await o.dorme(pmin + sorteio() * pvar + (i && i % 10 === 0 ? 60000 : 0));
      }
    }
  }

  // --- 130point: o termo em fatias de data (LOJAS.datas) ---
  // O que a medição de 2026-12-08 ensinou e o código abaixo segue:
  //   - soldDateMin/soldDateMax são dias UTC, as duas pontas inclusas;
  //   - cada busca devolve as `cap` (200) vendas MAIS RECENTES da fatia, e o
  //     data-total-results diz quantas a fatia tem;
  //   - o "De" só funciona até ~318–332 dias atrás (24/01/2026 sim, 10/01
  //     não). Mais velho que isso, a chamada volta 200 com a resposta da
  //     busca ANTERIOR, calada: sem a conferência das datas, ela entrava
  //     como venda nova.
  // Cobertura = trechos [de, ate] (ms) já vistos por inteiro. Cada volta
  // busca de cima pra baixo o primeiro buraco: o que vendeu desde a última
  // volta, buracos entre voltas e, por fim, o fundo até o limite do 130point.
  // Fatia que veio cheia (200) cobre só da venda mais velha dela pra cima; a
  // próxima tem o "Até" no dia dessa venda (o dia se repete e o id tira a
  // venda dobrada).
  const DIA = 864e5;
  const diaDe = (ms) => Math.floor(ms / DIA);
  const textoDia = (d) => new Date(d * DIA).toISOString().slice(0, 10);
  // seguro: até onde o "De" funciona sem medo (o limite medido é 318–332
  // dias); duro: a régua do preço não olha venda de mais de 365 dias;
  // velhas: sondas do limite por volta (a busca binária acha o dia em ~6);
  // deVale: quanto tempo um "De" fica sem repetir (o cache do servidor, abaixo).
  const FATIAS = { seguro: 310, duro: 365, velhas: 8, deVale: 300000 };

  function uneTrechos(ts) {
    const s = (ts || []).filter((t) => t && t[1] > t[0]).map((t) => [t[0], t[1]]).sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const t of s) {
      const u = out[out.length - 1];
      if (u && t[0] <= u[1] + 1) u[1] = Math.max(u[1], t[1]);
      else out.push(t);
    }
    return out;
  }

  // A próxima fatia ({ min, max } em dias UTC; sonda = o "De" passa do que
  // já se sabe que funciona) ou null quando não falta nada que o 130point
  // ainda mostre. cob.falha = o "De" mais novo que voltou resposta velha
  // (vale pra sempre: a janela do 130point só anda pra frente); cob.bom = o
  // mais velho que funcionou (vale 12 h, a janela pode andar).
  function planejaFatia(cob, agora) {
    const hoje = diaDe(agora), duro = hoje - FATIAS.duro, fundo = duro * DIA;
    const ruim = Math.max(cob.falha == null ? -Infinity : cob.falha, duro - 1);
    const valido = cob.bom != null && agora - (cob.bomEm || 0) < 12 * 3600000;
    let bom = Math.min(hoje - FATIAS.seguro, valido ? cob.bom : Infinity);
    if (bom <= ruim) bom = ruim + 1;
    const tr = uneTrechos(cob.trechos).filter((t) => t[1] > fundo).reverse();
    let teto = agora;
    for (let k = 0; ; k++) {
      const t = tr[k];
      const chao = t ? Math.max(t[1], fundo) : fundo;
      // No topo, menos de 1 h desde a última fatia não vale uma busca.
      if (teto - chao > (k === 0 ? 3600000 : 0)) {
        const max = diaDe(teto - 1), quer = diaDe(chao);
        if (quer >= bom) return { min: quer, max };
        if (max >= bom) return { min: bom, max };
        // Abaixo do que se sabe que funciona: busca binária entre o último
        // "De" que falhou e o dia que falta.
        if (max <= ruim) return null;
        return { min: Math.max(quer, Math.ceil((ruim + max + 1) / 2)), max, sonda: true };
      }
      if (!t || t[0] <= fundo) return null;
      teto = t[0];
    }
  }

  // A resposta é velha (de outra busca)? Data fora da fatia, a página que
  // mandou outras datas, ou a mesma lista de ids da fatia anterior.
  function velhaFatia(x, p, assinatura) {
    if (x.enviado && (x.enviado.min !== textoDia(p.min) || x.enviado.max !== textoDia(p.max))) return true;
    const ini = p.min * DIA, fim = (p.max + 1) * DIA;
    if (x.itens.some((v) => Number.isFinite(v.ms) && (v.ms < ini || v.ms >= fim))) return true;
    return !!(assinatura && x.itens.length && x.itens.map((v) => v.id).join("|") === assinatura);
  }

  // O trecho que uma fatia boa cobre: inteira se não veio cheia; cheia, da
  // venda mais velha dela até o fim do "Até" (ou agora, se o "Até" é hoje).
  function trechoDa(x, p, t0, cap) {
    const topo = Math.min((p.max + 1) * DIA - 1, t0);
    const n = x.itens.length;
    if (n < cap && !(x.total > n)) return [p.min * DIA, topo];
    const velha = Math.min(...x.itens.map((v) => v.ms).filter(Number.isFinite));
    // 200 vendas num dia só: o filtro é por dia, não dá pra fatiar mais fino.
    // O resto daquele dia fica de fora e a varredura segue pro dia anterior.
    return [diaDe(velha) >= p.max ? p.max * DIA : velha, topo];
  }

  // Dias cobertos × dias que dá pra cobrir (do limite, ou de 365 dias, até agora).
  function cobertura(cob, agora) {
    const piso = Math.max(diaDe(agora) - FATIAS.duro, cob.falha == null ? -Infinity : cob.falha + 1);
    const ini = piso * DIA;
    let ms = 0;
    for (const [de, ate] of uneTrechos(cob.trechos)) {
      const a = Math.max(de, ini), b = Math.min(ate, agora);
      if (b > a) ms += b - a;
    }
    return { dias: Math.floor(ms / DIA), diasAlvo: Math.ceil((agora - ini) / DIA) };
  }

  // A varredura do 130point por fatias de data. Mesma paciência das outras:
  // bloqueio pausa 10 min e tenta de novo, a 3ª falha seguida para.
  //   o.cob       { trechos, falha, bom, bomEm, em, des }: o que já foi
  //               coberto (des = cada "De" usado nos últimos minutos e
  //               quando); muda no lugar e vai junto em cada o.grava
  //   o.col       criaColeta(...) (junta e fecha)
  //   o.db        as cartas da lista ({ chave: { q, rows, ok, v } }); as
  //               vendas de cada fatia ENTRAM nelas (S.junta)
  //   o.fatia(min, max) → null (bloqueou) | { itens: [{ t, preco, cur, ms,
  //               id, tipo }], total, enviado: { min, max } }; datas
  //               "AAAA-MM-DD"; itens em qualquer moeda (a conferência usa
  //               todos, o preço só o dólar)
  //   o.cap       vendas por busca (LOJAS.datas)
  //   o.grava(chaves das cartas que mudaram), o.dorme, o.parar, o.pausa,
  //   o.agora, o.avisa(texto, { dias, diasAlvo, ultima })
  // Resposta velha: se a fatia era sonda, é o limite do 130point (cob.falha) e
  // nada dela entra; se não era, é a página que não aplicou as datas, e conta
  // como bloqueio. Devolve "fim" (nada mais a buscar), "parado" ou o motivo.
  async function varreDatas(o) {
    const sorteio = o.sorteio || Math.random, agora = o.agora || Date.now, cob = o.cob, cap = o.cap || 200;
    const [pmin, pvar] = o.pausa;
    cob.trechos = cob.trechos || [];
    let i = 0, sondas = 0, assinatura = null, duvida = null;
    // Pausa contada da última busca, que fica guardada: depois de a página
    // recarregar (verificação do Cloudflare), a 1ª fatia ainda espera.
    const espera = async () => {
      const falta = pmin + sorteio() * pvar + (i && i % 10 === 0 ? 60000 : 0) - (agora() - (cob.em || 0));
      if (falta > 0) await o.dorme(falta);
    };
    // O servidor do 130point guarda a resposta por termo + "De", sem o "Até",
    // por 41 s a ~2,6 min. Teste na aba real (2026-12-08): o mesmo "De" com
    // outro "Até" 41 s depois devolveu a busca anterior inteira, e outro "De"
    // no mesmo ritmo veio certo. O plano usa o mesmo "De" (o piso seguro) em
    // quase toda fatia, então sem isto cada fatia voltava velha e pausava
    // 10 min (simulação: ~12 h em vez de ~1,9 h). Regra: um "De" não se
    // repete em FATIAS.deVale.
    // - Fatia comum: o "De" sobe um dia por vez até achar um livre. Se ela
    //   enche as 200 antes de chegar nele, o "De" não muda nada. Se não
    //   enche, o dia que ficou de fora volta no plano seguinte.
    // - Sonda: testa aquele dia exato, então espera ele liberar.
    // cob.des vai junto em cada o.grava: vale também depois de a página
    // recarregar.
    cob.des = cob.des || {};
    const deLivre = (d, t) => !(cob.des[d] > t - FATIAS.deVale);
    for (;;) {
      if (o.parar()) return "parado";
      const t0 = agora();
      const p = planejaFatia(cob, t0);
      if (!p) {
        await o.grava(o.col.fecha(o.db));
        const c = cobertura(cob, t0);
        o.avisa("varredura completa: " + c.dias + " dias", c);
        return "fim";
      }
      for (const d of Object.keys(cob.des)) if (!(cob.des[d] > t0 - FATIAS.deVale)) delete cob.des[d];
      if (!p.sonda) while (p.min < p.max && !deLivre(p.min, t0)) p.min++;
      if (!deLivre(p.min, t0)) {
        const falta = cob.des[p.min] + FATIAS.deVale - t0;
        o.avisa("pausa " + Math.ceil(falta / 1000) + " s (o 130point ainda guarda a busca com De " + textoDia(p.min) + ")", cobertura(cob, t0));
        await o.dorme(falta);
        continue;
      }
      const nome = textoDia(p.min) + " a " + textoDia(p.max);
      o.avisa("varrendo: fatia " + nome + (p.sonda ? " (procurando o limite do 130point)" : ""), cobertura(cob, t0));
      await espera();
      if (o.parar()) return "parado";
      let x;
      for (let tent = 1; ; tent++) {
        let motivo = null;
        try {
          x = await o.fatia(textoDia(p.min), textoDia(p.max));
          if (x === null) motivo = "bloqueio";
          else if (!p.sonda && velhaFatia(x, p, assinatura)) motivo = "resposta velha";
        } catch (e) { motivo = "erro: " + e.message; }
        cob.em = agora();
        cob.des[p.min] = cob.em;
        if (!motivo) break;
        await o.grava([]);
        if (tent >= 3) return motivo + " na fatia " + nome + " (3 tentativas)";
        o.avisa("pausa 10 min (" + motivo + " na fatia " + nome + ", tentativa " + tent + ")", cobertura(cob, t0));
        await o.dorme(600000);
        if (o.parar()) return "parado";
      }
      i++;
      if (p.sonda && velhaFatia(x, p, assinatura)) {
        // Resposta velha aparece também longe do limite (rodada real de
        // 2026-12-08: a 3ª fatia, que terminava 5 dias atrás, voltou igual à
        // anterior; era o cache por "De", acima). Como o limite marcado vale
        // pra sempre, só a 2ª velha seguida no mesmo "De", depois de 10 min,
        // marca o limite.
        if (duvida !== p.min) {
          duvida = p.min;
          o.avisa("pausa 10 min (resposta velha na sonda " + nome + ": confirmando o limite)", cobertura(cob, t0));
          await o.dorme(600000);
          continue;
        }
        duvida = null;
        cob.falha = Math.max(cob.falha == null ? -Infinity : cob.falha, p.min);
        await o.grava([]);
        if (++sondas >= FATIAS.velhas) return "o limite do 130point não apareceu em " + FATIAS.velhas + " sondas";
        continue;
      }
      duvida = null;
      if (p.sonda) { cob.bom = p.min; cob.bomEm = t0; }
      assinatura = x.itens.map((v) => v.id).join("|");
      cob.trechos = uneTrechos(cob.trechos.concat([trechoDa(x, p, t0, cap)]));
      const rows = x.itens.filter((v) => v.cur === "USD" && v.preco > 0 && v.ms > 0).map((v) => linha({ ms: v.ms, usd: v.preco, t: v.t, id: v.id, tipo: v.tipo }));
      await o.grava(o.col.junta(o.db, rows));
      o.avisa("varrendo: fatia " + nome + " com " + x.itens.length + " vendas", Object.assign({ ultima: "fatia " + nome }, cobertura(cob, agora())));
    }
  }

  raiz.SLVNucleo = { JPY, BUSCA, LOJAS, PERFIS, perfil, FATIAS, chaveCarta, cortadaNaNota, cortadoNoNumero, leLista, idDaLista, criaColeta, roda, varre, varreDatas, planejaFatia, velhaFatia, textoDia };
})(typeof globalThis !== "undefined" ? globalThis : this);
