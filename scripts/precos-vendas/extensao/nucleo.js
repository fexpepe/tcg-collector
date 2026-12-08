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
  // anúncios) nem no 130point (cada busca devolve no máximo 200 vendas,
  // ~4,5 dias do jogo inteiro): esses dois seguem carta por carta.
  const LOJAS = {
    "130point": { nome: "130point", mercado: "eBay · EUA", url: "https://130point.com/search", pausa: [35000, 20000] },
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
    S.analisa = (chave, db, agora) => {
      const c = db[chave];
      const card = S.cards.find((x) => x.k === chave);
      const k = [], x = {};
      for (const [ms, usd, t, id] of c.rows) {
        const cl = S.classifica(t, card);
        if (cl.b === "x") { x[cl.w] = (x[cl.w] || 0) + 1; continue; }
        k.push([Math.round((agora - ms) / 864e5), usd, cl.b === "g" ? cl.g : cl.b, t, id]);
      }
      return { n: c.rows.length, k, x };
    };
    S.fmt = (v) => (v < 20 ? v.toFixed(1) : String(Math.round(v)));
    // Uma linha por carta (chave = id sem o prefixo): C04|n151|r=dias:US$,...|e=n:med:mín:máx|g=PSA10:n:med,...|x=motivo:n,...
    // r = até 40 avulsas do último ano, as mais recentes primeiro.
    // Na ordem da lista (o coletor antigo saía na ordem da busca, que era a
    // mesma; a CLI não depende da ordem). Carta ainda não buscada fica de fora.
    S.exporta = (db, agora = Date.now()) => {
      const med = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
      return S.cards.filter((x) => db[x.k]).map((x) => x.k).map((n) => {
        const c = S.analisa(n, db, agora);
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
    S.distribui = (rows) => {
      const porNumero = {}, db = {}, visto = new Set();
      for (const c of S.cards) {
        (porNumero[S.pad(c.n)] = porNumero[S.pad(c.n)] || []).push(c);
        db[c.k] = { q: c.n, rows: [], ok: 1 };
      }
      for (const r of rows) {
        const id = r[3] || r[0] + "|" + r[2];
        if (visto.has(id)) continue;
        visto.add(id);
        for (const n of new Set(S.nums(S.N(r[2])))) for (const c of porNumero[n] || []) db[c.k].rows.push(r);
      }
      return db;
    };

    const P = perfil(nomePerfil);
    if (P) P.ajusta(S);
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
  // Devolve "fim", "parado" ou o motivo de ter parado sozinho.
  //
  // Coleta longa (744 cartas ≈ 8 h por loja) roda sem ninguém olhando: um
  // bloqueio ou erro PAUSA 10 min e tenta a mesma carta de novo; só a 3ª
  // falha seguida para. 12 buscas vazias seguidas também param (bloqueio
  // calado), a não ser que uma carta que já veio cheia volte cheia de novo.
  async function roda(o) {
    const db = o.db, sorteio = o.sorteio || Math.random;
    let zeros = 0, i = 0;
    const pendente = (e, refaz) => !e || (refaz && !e.ok && !e.rows.length);
    for (const c of [...o.cards, ...(o.refazZeros ? o.cards.map((x) => Object.assign({}, x, { refaz: true })) : [])]) {
      const k = c.k;
      if (o.parar()) return "parado";
      if (!pendente(db[k], c.refaz)) continue;
      if (c.refaz) o.avisa("rodando (refazendo zeros sem confirmação)");
      // Número repetido (Grand Box DX × Compilation 1), ou o mesmo nome no
      // perfil que busca por nome: mesma busca, reaproveita.
      const q = o.consulta ? o.consulta(c) : c.n;
      const igual = Object.values(db).find((v) => v.q === q && (!c.refaz || v.ok || v.rows.length));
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
      const e = igual ? { q, rows: igual.rows } : { q, rows: r.itens.filter((v) => v.usd > 0 && v.ms > 0).map((v) => [v.ms, Math.round(v.usd * 100) / 100, (v.t || "").slice(0, 120), v.id]) };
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

  raiz.SLVNucleo = { JPY, BUSCA, LOJAS, PERFIS, perfil, chaveCarta, leLista, idDaLista, criaColeta, roda, varre };
})(typeof globalThis !== "undefined" ? globalThis : this);
