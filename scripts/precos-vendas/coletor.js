// Coletor de vendas concluídas pra o preço de referência de cartas vintage
// (2026-12-03, piloto no One Piece Hyper Battle First Stage). NÃO roda no site
// nem no build: é colado no console do navegador, numa aba de cada loja, com a
// sessão normal de quem coleta. As lojas não têm API aberta pra isso; ler a
// página como uma pessoa leria, devagar, foi o caminho.
//
// Como coletar um set (ou vários de uma vez):
//   1. Gere a lista de cartas com scripts/precos-vendas/lista.mjs (sai um
//      window.SLV_CARDS = [...] do catálogo) e cole no console ANTES deste
//      arquivo. Sem ela, o coletor usa a lista do First Stage (o piloto).
//      Opcional: window.SLV_KEY troca a chave do localStorage, pra uma coleta
//      nova não misturar com a anterior na mesma loja.
//   2. Abra uma aba em cada loja e cole este arquivo inteiro no console:
//        https://130point.com/search          eBay (EUA)
//        https://auctions.yahoo.co.jp/        Yahoo Leilões (Japão)
//        https://jp.mercari.com/robots.txt    Mercari (Japão), busca num iframe
//      A última linha detecta a loja pelo endereço e começa a rodar. O
//      130point passa pela verificação do Cloudflare ~1×/hora e a página
//      recarrega: cole de novo depois (ver busca130 lá embaixo).
//   3. Espere: 25–40 s entre cartas e +60 s a cada 10 (~30 min por loja em 42
//      cartas; ~8 h nas 744 dos outros sets do Hyper Battle). No piloto, nenhuma das três bloqueou nesse ritmo. O timer mora
//      num Worker pra aba em segundo plano não ser freada pelo navegador.
//      SLV.progresso() diz onde está; o que já foi buscado fica no localStorage
//      da loja (chave SLV.KEY), então recarregar e colar de novo RETOMA.
//   4. SLV.mostra(SLV.exporta()) põe a exportação no topo da página; copie pra
//      data/vintage/precos-vendas/<setId>-<AAAA-MM-DD>/{130point,yahoo,mercari}.txt
//      e rode scripts/precos-vendas.mjs (o preço sai de lá, não daqui).
//
// Por que cada loja é lida do jeito que é:
//   - 130point: mostra as vendas do eBay com o preço REAL do Best Offer aceito
//     (o eBay esconde). O ?q= do endereço é ignorado; a busca é escrever no
//     campo e enviar o formulário, e o fim dela é a lista MUDAR (repetir a
//     mesma busca volta vazia: refaça a carta depois de outra).
//   - Yahoo Leilões: a página de encerrados traz os dados no __NEXT_DATA__;
//     um fetch da mesma origem basta.
//   - Mercari: o Chrome traduz a página, então o texto do DOM não serve; os
//     dados originais vêm das props do React do item. A data é a da última
//     atualização do anúncio (aproximação da data da venda).
// Iene → dólar pelo câmbio fixo SLV.JPY (BCE no dia da coleta).
(async () => {
  const S = (window.SLV = window.SLV || {});
  // Lista padrão = First Stage, o piloto ([número, nome EN, nome JP]). A do
  // lista.mjs (window.SLV_CARDS) troca. Cada carta vira { k: chave do id,
  // n: número impresso, en, jp, s: família do set, ano: do lançamento }.
  const PILOTO = [["C01","Luffy","ルフィ"],["C02","Luffy","ルフィ"],["C03","Luffy","ルフィ"],["C04","Luffy","ルフィ"],["C05","Luffy","ルフィの帽子"],["C06","Zoro","ゾロ"],["C07","Zoro","ゾロ"],["C08","Zoro","ゾロ"],["C09","Nami","ナミ"],["C10","Nami","ナミ"],["C11","Nami","ナミ"],["C12","Usopp","ウソップ"],["C13","Usopp","ウソップ"],["C14","Shanks","シャンクス"],["C15","Beckman","ベックマン"],["C16","Kuina","くいな"],["C17","Koby","コビー"],["C18","Rika","リカ"],["C19","Boodle","ブードル"],["C20","Chou","シュシュ"],["C21","Alvida","アルビダ"],["C22","Morgan","モーガン"],["C23","Helmeppo","ヘルメッポ"],["C24","Buggy","バギー"],["C25","Buggy","バギー"],["C26","Buggy","バギー砲"],["C27","Mohji","モージ"],["C28","Richie","リッチー"],["C29","Cabaji","カバジ"],["C30","Lord of the Coast","近海の主"],["C31","Alvida","アルビダ一家"],["C32","Morgan","モーガン部隊"],["C33","Buggy","バギー一味"],["C34","Red Hair","赤髪海賊団"],["S01","Luffy","ルフィ海賊団"],["S02","Luffy","ルフィ"],["S03","Gum","ゴムゴムの実"],["S04","Zoro","ゾロ"],["S05","Nami","ナミ"],["S06","Shanks","シャンクス"],["S07","Morgan","モーガン"],["S08","Buggy","バギー"]];
  S.cards = (window.SLV_CARDS || PILOTO.map(([n, en, jp]) => [n, n, en, jp, "st1", 1999])).map(([k, n, en, jp, s, ano]) => ({ k, n, en, jp, s, ano }));
  // Mesmo número em duas cartas do MESMO set: o título só serve se disser o
  // nome (o lista.mjs já tira as que nem nome japonês têm).
  S.irmas = {};
  for (const c of S.cards) (S.irmas[c.s + "|" + c.n] = S.irmas[c.s + "|" + c.n] || []).push(c);
  // Números que o Grand Box DX divide com outro set (C400…, H12, S94, FP31…):
  // só nesses o "DX" do título decide de qual set é o anúncio.
  S.numDx = new Set(S.cards.filter((c) => c.s === "gbdx" && S.cards.some((x) => x.n === c.n && x.s !== "gbdx")).map((c) => c.n));
  S.JPY = 160.35;
  S.KEY = window.SLV_KEY || "slv-hb1";
  S.BUSCA_EN = "hyper battle ";
  S.BUSCA_JP = "ハイパーバトル ";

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
    // como outro set).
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

  // Espera fora do freio de aba em segundo plano: o timer roda num Worker.
  S.sleep = (ms) => new Promise((r) => { if (S.w) { const id = Math.random(); S.cb[id] = r; S.w.postMessage({ id, ms }); } else setTimeout(r, ms); });
  S.preparaWorker = async () => {
    try {
      const w = new Worker(URL.createObjectURL(new Blob(["onmessage=e=>setTimeout(()=>postMessage(e.data.id),e.data.ms)"], { type: "text/javascript" })));
      S.cb = {};
      w.onmessage = (e) => { const f = S.cb[e.data]; delete S.cb[e.data]; f && f(); };
      const ok = await Promise.race([new Promise((r) => { S.cb.t = () => r(true); w.postMessage({ id: "t", ms: 20 }); }), new Promise((r) => setTimeout(() => r(false), 1500))]);
      S.w = ok ? w : null;
    } catch (e) { S.w = null; }
    return !!S.w;
  };

  // Guarda as linhas CRUAS (data, US$, título, id) e classifica só na
  // exportação: mudar o classificador não exige buscar de novo.
  S.db = () => { try { return JSON.parse(localStorage.getItem(S.KEY)) || { cartas: {} }; } catch (e) { return { cartas: {} }; } };
  // Coleta longa (744 cartas ≈ 8 h por loja) roda sem ninguém olhando: um
  // bloqueio ou erro PAUSA 10 min e tenta a mesma carta de novo; só a 3ª
  // falha seguida para. 12 buscas vazias seguidas também param (bloqueio
  // calado), a não ser que uma carta que já veio cheia volte cheia de novo.
  // window.SLV_REFAZ_ZEROS: depois da volta normal, busca de novo as cartas
  // que ficaram com 0 venda SEM confirmação da loja (ok), as do 130point de
  // antes da espia da chamada da busca.
  S.roda = async (fonte, busca, lista) => {
    S.estado = "rodando"; S.parar = false;
    let zeros = 0, i = 0;
    const pendente = (e, refaz) => !e || (refaz && !e.ok && !e.rows.length);
    for (const c of [...S.cards, ...(window.SLV_REFAZ_ZEROS ? S.cards.map((x) => ({ ...x, refaz: true })) : [])]) {
      const k = c.k;
      if (lista && !lista.includes(k)) continue;
      if (S.parar) { S.estado = "parado"; return; }
      let db = S.db();
      if (!pendente(db.cartas[k], c.refaz)) continue;
      if (c.refaz) S.estado = "rodando (refazendo zeros sem confirmação)";
      // Número repetido (Grand Box DX × Compilation 1): mesma busca, reaproveita.
      const igual = Object.values(db.cartas).find((v) => v.q === c.n && (!c.refaz || v.ok || v.rows.length));
      let rows = igual ? null : undefined;
      for (let tent = 1; !igual && rows === undefined; tent++) {
        let r, motivo;
        try { r = await busca(c.n); if (r === null) motivo = "bloqueio"; } catch (e) { motivo = "erro: " + e.message; }
        if (!motivo) { rows = r; break; }
        if (tent >= 3) { S.estado = motivo + " em " + k + " (3 tentativas)"; return; }
        S.estado = "pausa 10 min (" + motivo + " em " + k + ", tentativa " + tent + ")";
        await S.sleep(600000);
        if (S.parar) { S.estado = "parado"; return; }
        S.estado = "rodando";
      }
      db = S.db();
      db.fonte = fonte;
      db.cartas[k] = igual ? { q: c.n, rows: igual.rows } : { q: c.n, rows: rows.filter((v) => v.usd > 0 && v.ms > 0).map((v) => [v.ms, Math.round(v.usd * 100) / 100, (v.t || "").slice(0, 120), v.id]) };
      if (igual ? igual.ok : rows.ok) db.cartas[k].ok = 1;
      db.at = Date.now();
      localStorage.setItem(S.KEY, JSON.stringify(db));
      S.ultima = k;
      if (igual) continue;
      zeros = rows.length ? 0 : zeros + 1;
      // 12 vazias seguidas: bloqueio calado OU set sem venda mesmo (no eBay,
      // o 3rd Stage tem dezenas de cartas seguidas sem nenhuma). Refaz uma
      // carta que já veio cheia: voltou cheia de novo, era o set, e segue.
      if (zeros >= 12) {
        const cheia = Object.values(S.db().cartas).find((v) => v.rows.length >= 5);
        await S.sleep(30000);
        const teste = cheia ? await busca(cheia.q).catch(() => null) : null;
        if (!teste || !teste.length) { S.estado = "12 vazias seguidas até " + k + " (e a carta de teste também)"; return; }
        zeros = 0;
      }
      i++;
      // window.SLV_PAUSA = [mínimo, variação] em ms troca os 25–40 s (no
      // 130point, depois da verificação do Cloudflare apertar, foi 35–55 s).
      const [pmin, pvar] = window.SLV_PAUSA || [25000, 15000];
      await S.sleep(pmin + Math.random() * pvar + (i % 10 === 0 ? 60000 : 0));
    }
    S.estado = "fim";
  };
  S.progresso = () => {
    const cs = Object.entries(S.db().cartas).filter(([n]) => S.cards.some((x) => x.k === n));
    const semOk = cs.filter(([, e]) => !e.ok && !e.rows.length).length;
    return (S.estado || "-") + " | feitas " + cs.length + "/" + S.cards.length + " | última " + S.ultima + " | worker " + !!S.w + (window.SLV_REFAZ_ZEROS ? " | zeros sem confirmação " + semOk : "");
  };

  S.analisa = (chave) => {
    const c = S.db().cartas[chave];
    const card = S.cards.find((x) => x.k === chave);
    const k = [], x = {};
    for (const [ms, usd, t, id] of c.rows) {
      const cl = S.classifica(t, card);
      if (cl.b === "x") { x[cl.w] = (x[cl.w] || 0) + 1; continue; }
      k.push([Math.round((Date.now() - ms) / 864e5), usd, cl.b === "g" ? cl.g : cl.b, t, id]);
    }
    return { n: c.rows.length, k, x };
  };
  S.fmt = (v) => (v < 20 ? v.toFixed(1) : String(Math.round(v)));
  // Uma linha por carta (chave = id sem o prefixo): C04|n151|r=dias:US$,...|e=n:med:mín:máx|g=PSA10:n:med,...|x=motivo:n,...
  // r = até 40 avulsas do último ano, as mais recentes primeiro.
  S.exporta = () => {
    const med = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    return Object.keys(S.db().cartas).filter((n) => S.cards.some((x) => x.k === n)).map((n) => {
      const c = S.analisa(n);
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
  // O texto vai pra um <article> no topo da página (translate="no": o Chrome
  // traduziria os títulos japoneses).
  S.mostra = (txt) => {
    document.getElementById("slv-out")?.remove();
    const a = document.createElement("article");
    a.setAttribute("translate", "no"); a.className = "notranslate"; a.id = "slv-out";
    const p = document.createElement("pre"); p.textContent = txt; a.appendChild(p);
    document.body.prepend(a);
    return "ok " + txt.length;
  };

  // --- Uma busca por loja: devolve [{t, usd, ms, id}] ou null se bloqueou ---
  // 130point. O Cloudflare de lá refaz a verificação de segurança ~1×/hora
  // (2026-12-03: 23:38 e 00:39 UTC). Antes de a página navegar pra ela, a
  // chamada da busca (/api/search/html) já volta 403, e a lista que não muda
  // virava "0 vendas" calado. Agora o fetch da página é espiado: lista parada
  // + chamada 200 = carta sem venda mesmo (e segue sem esperar os 21 s); sem
  // 200 = null (pausa e tenta de novo). Quando a página navega pra
  // verificação, o coletor morre junto: depois que ela passa (sozinha, no
  // navegador), cole de novo. Num iframe a verificação não termina, por isso
  // a busca fica na página mesmo.
  const espia130 = () => {
    if (S.espiando) return;
    S.espiando = true;
    const f = window.fetch;
    window.fetch = function (u) {
      const p = f.apply(window, arguments);
      if (/\/api\/search\/html/.test(String((u && u.url) || u))) {
        const marca = (S.api130 = { ok: false, fim: false });
        p.then((r) => { marca.ok = r.status === 200; marca.fim = true; S.viuApi = true; }, () => { marca.fim = true; });
      }
      return p;
    };
  };
  const busca130 = async (q) => {
    const inp = [...document.querySelectorAll("input")].find((i) => i.offsetParent && /Search by player/.test(i.placeholder || i.getAttribute("aria-label") || ""));
    if (!inp) return null;
    espia130();
    const ids = () => [...document.querySelectorAll("a[data-sold-result]")].map((a) => a.dataset.itemId).join("|");
    const lista = () => [...document.querySelectorAll("a[data-sold-result]")].map((a) => ({ id: a.dataset.itemId, t: a.dataset.itemTitle, p: parseFloat(a.dataset.itemPrice), cur: a.dataset.itemCurrency, end: a.dataset.itemEndtime }));
    // Depois de recarregar, a página refaz sozinha a última busca, que é a
    // carta que o coletor vai retomar; repetir a mesma busca não chama a API
    // e a lista não muda (2026-12-04: o C251 saiu 0 com 3 vendas na tela). A
    // lista na tela já é dessa busca; vazia, fica 0 sem confirmação.
    if (inp.value === q) return lista();
    const antes = ids();
    S.api130 = null;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(inp, q);
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    const form = inp.closest("form");
    if (form) form.requestSubmit ? form.requestSubmit() : form.submit();
    else inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
    let mudou = false;
    for (let k = 0, depois = 0; k < 30 && !mudou; k++) {
      await S.sleep(700);
      mudou = ids() !== antes;
      if (!mudou && S.api130 && S.api130.fim && ++depois >= 4) break;
    }
    const api = S.api130;
    if (api && api.fim && !api.ok) return null;
    // Sem ter visto a chamada: se a espia já funcionou antes, é falha (null);
    // senão fica o jeito antigo, e o zero não sai confirmado
    // (SLV_REFAZ_ZEROS refaz depois).
    if (!mudou) { const r = []; if (api && api.ok) r.ok = true; else if (S.viuApi) return null; return r; }
    await S.sleep(1000);
    const r = lista();
    if (api && api.ok) r.ok = true;
    return r;
  };
  S.buscas = {
    "130point": async (n) => {
      const r = await busca130(S.BUSCA_EN + n);
      if (r === null) return null;
      const v = r.filter((x) => x.cur === "USD").map((x) => ({ t: x.t, usd: x.p, ms: Date.parse(x.end), id: (x.id || "").split("|")[1] }));
      v.ok = r.ok;
      return v;
    },
    yahoo: async (n) => {
      const r = await fetch("/closedsearch/closedsearch?p=" + encodeURIComponent(S.BUSCA_JP + n) + "&n=100", { credentials: "include" });
      if (r.status !== 200) return null;
      const m = (await r.text()).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (!m) return null;
      const pilha = [JSON.parse(m[1])];
      let L = null;
      while (pilha.length && !L) { const v = pilha.pop(); if (!v || typeof v !== "object") continue; if (v.listing && Array.isArray(v.listing.items)) L = v.listing; else for (const k in v) pilha.push(v[k]); }
      if (!L) return [];
      return L.items.filter((i) => i.price > 0).map((i) => ({ t: i.title, usd: i.price / S.JPY, ms: Date.parse(i.endTime), id: i.auctionId }));
    },
    mercari: async (n) => {
      let fr = document.getElementById("slv-frame");
      // Iframe novo a cada 20 buscas: em 2026-12-03 a aba congelou depois de
      // ~180 páginas do Mercari carregadas no mesmo iframe (memória acumula no
      // mesmo processo da aba).
      S.cargasFrame = (S.cargasFrame || 0) + 1;
      if (fr && S.cargasFrame % 20 === 0) { fr.remove(); fr = null; }
      if (!fr) {
        fr = document.createElement("iframe"); fr.id = "slv-frame";
        // Sem allow-top-navigation: em 2026-12-04 a aba saiu do /robots.txt
        // pra "/" três vezes no meio da coleta, sem o evento navigate da
        // aba disparar (quem navegou foi um quadro de outra origem dentro da
        // busca). O sandbox vale pros quadros de dentro também.
        fr.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms");
        fr.style.cssText = "position:fixed;right:0;bottom:0;width:900px;height:700px;opacity:0.01;pointer-events:none;z-index:-1";
        document.body.appendChild(fr);
      }
      const itens = (doc) => {
        const c = doc && doc.querySelector('[data-testid="item-cell"]');
        if (!c) return null;
        let f = c[Object.keys(c).find((k) => k.startsWith("__reactFiber"))];
        for (let d = 0; f && d < 40; d++, f = f.return) { const p = f.memoizedProps; if (p && Array.isArray(p.items) && p.items.length && "price" in p.items[0]) return p.items; }
        return null;
      };
      await new Promise((res) => { fr.onload = res; fr.src = "/search?keyword=" + encodeURIComponent(S.BUSCA_JP + n) + "&status=sold_out&sort=created_time&order=desc"; });
      let its = null;
      for (let k = 0; k < 20 && !its; k++) {
        await S.sleep(1000);
        try { its = itens(fr.contentDocument); } catch (e) { /* ainda carregando */ }
        const tx = (fr.contentDocument && fr.contentDocument.body && fr.contentDocument.body.innerText) || "";
        if (!its && k > 8 && /見つかりません|ありません/.test(tx)) its = [];
      }
      // Nem item nem "não encontrado": página não carregou ou bloqueou (o
      // S.roda pausa e tenta de novo).
      if (its === null) return null;
      return its.filter((i) => /SOLD_OUT|TRADING/.test(i.status)).map((i) => ({ t: i.name, usd: (+i.price) / S.JPY, ms: (+i.updated) * 1000, id: i.id }));
    }
  };

  const fonte = /130point/.test(location.host) ? "130point" : /yahoo/.test(location.host) ? "yahoo" : /mercari/.test(location.host) ? "mercari" : null;
  if (!fonte) return "abra numa aba do 130point, do Yahoo Leilões ou do Mercari";
  // Mercari no /robots.txt: página sem o app, pra a aba não acumular memória
  // (com o app em cima ela congelou duas vezes perto de 180 cartas). A busca
  // roda no iframe com sandbox (ver S.buscas.mercari). A saída da aba fica
  // anotada em slv-navlog, pra a próxima queda, se houver, dizer quando foi.
  if (fonte === "mercari" && location.pathname !== "/search" && !S.anotaSaida) {
    S.anotaSaida = true;
    addEventListener("pagehide", () => {
      const l = JSON.parse(localStorage.getItem("slv-navlog") || "[]");
      l.push({ t: new Date().toISOString(), ultima: S.ultima, cargas: S.cargasFrame });
      localStorage.setItem("slv-navlog", JSON.stringify(l.slice(-30)));
    });
  }
  // Uma trava da Web Locks API segurada pra sempre: o Chrome não congela
  // página que segura trava. Em 2026-12-04, com a janela do Chrome
  // minimizada, cada aba oculta congelava 25 s depois (evento freeze) e a
  // coleta parava até alguém abrir a aba (o iframe do Mercari ficou 24 min
  // no meio da página).
  if (navigator.locks && !S.trava) { S.trava = true; navigator.locks.request("slv-coletor-" + fonte, () => new Promise(() => {})); }
  await S.preparaWorker();
  S.roda(fonte, S.buscas[fonte]);
  return fonte + " rodando; SLV.progresso() acompanha";
})();
