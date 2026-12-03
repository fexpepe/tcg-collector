// Coletor de vendas concluídas pra o preço de referência de cartas vintage
// (2026-12-03, piloto no One Piece Hyper Battle First Stage). NÃO roda no site
// nem no build: é colado no console do navegador, numa aba de cada loja, com a
// sessão normal de quem coleta. As lojas não têm API aberta pra isso; ler a
// página como uma pessoa leria, devagar, foi o caminho.
//
// Como coletar um set:
//   1. Troque SLV.cards pela lista do set: [número, nome em inglês, nome em
//      japonês] de cada carta (sai do data/onepiece/cards.js: number/name/nameJp).
//      Confira também a regra "outro-set" do classificador: ela descarta as
//      reimpressões e os sets irmãos do First Stage e muda de set pra set.
//   2. Abra uma aba em cada loja e cole este arquivo inteiro no console:
//        https://130point.com/search          eBay (EUA)
//        https://auctions.yahoo.co.jp/        Yahoo Leilões (Japão)
//        https://jp.mercari.com/              Mercari (Japão)
//      A última linha detecta a loja pelo endereço e começa a rodar.
//   3. Espere: 25–40 s entre cartas e +60 s a cada 10 (~30 min por loja em 42
//      cartas). No piloto, nenhuma das três bloqueou nesse ritmo. O timer mora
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
  S.cards = [["C01","Luffy","ルフィ"],["C02","Luffy","ルフィ"],["C03","Luffy","ルフィ"],["C04","Luffy","ルフィ"],["C05","Luffy","ルフィの帽子"],["C06","Zoro","ゾロ"],["C07","Zoro","ゾロ"],["C08","Zoro","ゾロ"],["C09","Nami","ナミ"],["C10","Nami","ナミ"],["C11","Nami","ナミ"],["C12","Usopp","ウソップ"],["C13","Usopp","ウソップ"],["C14","Shanks","シャンクス"],["C15","Beckman","ベックマン"],["C16","Kuina","くいな"],["C17","Koby","コビー"],["C18","Rika","リカ"],["C19","Boodle","ブードル"],["C20","Chou","シュシュ"],["C21","Alvida","アルビダ"],["C22","Morgan","モーガン"],["C23","Helmeppo","ヘルメッポ"],["C24","Buggy","バギー"],["C25","Buggy","バギー"],["C26","Buggy","バギー砲"],["C27","Mohji","モージ"],["C28","Richie","リッチー"],["C29","Cabaji","カバジ"],["C30","Lord of the Coast","近海の主"],["C31","Alvida","アルビダ一家"],["C32","Morgan","モーガン部隊"],["C33","Buggy","バギー一味"],["C34","Red Hair","赤髪海賊団"],["S01","Luffy","ルフィ海賊団"],["S02","Luffy","ルフィ"],["S03","Gum","ゴムゴムの実"],["S04","Zoro","ゾロ"],["S05","Nami","ナミ"],["S06","Shanks","シャンクス"],["S07","Morgan","モーガン"],["S08","Buggy","バギー"]];
  S.JPY = 160.35;
  S.KEY = "slv-hb1";
  S.BUSCA_EN = "hyper battle ";
  S.BUSCA_JP = "ハイパーバトル ";

  S.N = (s) => (s || "").normalize("NFKC").toUpperCase();
  S.pad = (n) => n[0] + String(parseInt(n.slice(1), 10)).padStart(2, "0");
  S.alvo = (n) => new RegExp("(?<![A-Z0-9-])" + n[0] + "[-.]?0*" + parseInt(n.slice(1), 10) + "(?![0-9])");
  S.nums = (t) => [...t.matchAll(/(?<![A-Z0-9-])([CSH])[-.]?0*(\d{1,3})(?![0-9])/g)].map((m) => m[1] + String(+m[2]).padStart(2, "0"));

  // Classifica um anúncio pelo título. b: "r" = avulsa (entra no preço), "e" =
  // versão com erro de impressão (à parte), "g" = graduada (g = empresa+nota),
  // "x" = descartada (w = motivo). A ordem importa: cada regra veio de um falso
  // positivo do piloto ("1ST EVER SET" virava lote; "S05 Card" virava 5 cartas;
  // reimpressão do Treasure Pack 2001 sem o nome do pack).
  S.classifica = (titulo, n, en, jp) => {
    const t = S.N(titulo);
    if (!S.alvo(n).test(t)) return { b: "x", w: "sem-numero" };
    const op = /ONE ?PIECE|ワンピース/.test(t);
    if (!op && /HUNTER|ハンター|DRAGON ?BALL|ドラゴンボール|NARUTO|ナルト|DIGIMON|デジモン|POKEMON|ポケモン|遊戯王|幽遊白書|YU ?YU/.test(t)) return { b: "x", w: "outro-jogo" };
    const nome = t.includes(S.N(jp)) || t.includes(S.N(en.split(" ")[0]));
    if (!op && !nome) return { b: "x", w: "sem-one-piece" };
    if (!/HYPER ?BATTLE|ハイパーバトル|CARDDASS|カードダス/.test(t) && !(op && nome)) return { b: "x", w: "sem-hyper-battle" };
    if ([...new Set(S.nums(t))].some((x) => x !== S.pad(n))) return { b: "x", w: "varios-numeros" };
    const q = t.match(/(?<![A-Z0-9])(\d+)\s*(枚|点|CARDS?\b|PCS\b)/);
    if (/\bLOTS?\b|SET OF|COMPLETE SET|FULL SET|BUNDLE|まとめ|セット|コンプ|全種/.test(t) || (q && +q[1] >= 2 && +q[1] < 1900)) return { b: "x", w: "lote" };
    if (/2ND|3RD|[4-7]TH|SECOND|THIRD|GRAND ?BOX|COMPILATION|TREASURE|グランドボックス|コンピ|トレジャー|セカンド|サード|[2-7]弾/.test(t)) return { b: "x", w: "outro-set" };
    if (/(?<![0-9])200[0-2](?![0-9円])/.test(t) && !/1999/.test(t)) return { b: "x", w: "ano-diferente" };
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
  S.roda = async (fonte, busca, lista) => {
    S.estado = "rodando"; S.parar = false;
    let zeros = 0, i = 0;
    for (const [n] of S.cards) {
      if (lista && !lista.includes(n)) continue;
      if (S.parar) { S.estado = "parado"; return; }
      let db = S.db();
      if (db.cartas[n]) continue;
      let rows;
      try { rows = await busca(n); } catch (e) { S.estado = "erro em " + n + ": " + e.message; return; }
      if (rows === null) { S.estado = "bloqueio em " + n; return; }
      zeros = rows.length ? 0 : zeros + 1;
      if (zeros >= 6) { S.estado = "6 vazias seguidas em " + n; return; }
      db = S.db();
      db.fonte = fonte;
      db.cartas[n] = { rows: rows.filter((v) => v.usd > 0 && v.ms > 0).map((v) => [v.ms, Math.round(v.usd * 100) / 100, (v.t || "").slice(0, 120), v.id]) };
      db.at = Date.now();
      localStorage.setItem(S.KEY, JSON.stringify(db));
      S.ultima = n; i++;
      await S.sleep(25000 + Math.random() * 15000 + (i % 10 === 0 ? 60000 : 0));
    }
    S.estado = "fim";
  };
  S.progresso = () => (S.estado || "-") + " | feitas " + Object.keys(S.db().cartas).length + "/" + S.cards.length + " | última " + S.ultima + " | worker " + !!S.w;

  S.analisa = (n) => {
    const c = S.db().cartas[n];
    const card = S.cards.find((x) => x[0] === n);
    const k = [], x = {};
    for (const [ms, usd, t, id] of c.rows) {
      const cl = S.classifica(t, n, card[1], card[2]);
      if (cl.b === "x") { x[cl.w] = (x[cl.w] || 0) + 1; continue; }
      k.push([Math.round((Date.now() - ms) / 864e5), usd, cl.b === "g" ? cl.g : cl.b, t, id]);
    }
    return { n: c.rows.length, k, x };
  };
  S.fmt = (v) => (v < 20 ? v.toFixed(1) : String(Math.round(v)));
  // Uma linha por carta: C04|n151|r=dias:US$,...|e=n:med:mín:máx|g=PSA10:n:med,...|x=motivo:n,...
  // r = até 40 avulsas do último ano, as mais recentes primeiro.
  S.exporta = () => {
    const med = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    return Object.keys(S.db().cartas).map((n) => {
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
  const busca130 = async (q) => {
    const inp = [...document.querySelectorAll("input")].find((i) => i.offsetParent && /Search by player/.test(i.placeholder || i.getAttribute("aria-label") || ""));
    if (!inp) return null;
    const ids = () => [...document.querySelectorAll("a[data-sold-result]")].map((a) => a.dataset.itemId).join("|");
    const antes = ids();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(inp, q);
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    const form = inp.closest("form");
    if (form) form.requestSubmit ? form.requestSubmit() : form.submit();
    else inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
    let mudou = false;
    for (let k = 0; k < 30 && !mudou; k++) { await S.sleep(700); mudou = ids() !== antes; }
    if (!mudou) return [];
    await S.sleep(1000);
    return [...document.querySelectorAll("a[data-sold-result]")].map((a) => ({ id: a.dataset.itemId, t: a.dataset.itemTitle, p: parseFloat(a.dataset.itemPrice), cur: a.dataset.itemCurrency, end: a.dataset.itemEndtime }));
  };
  S.buscas = {
    "130point": async (n) => {
      const r = await busca130(S.BUSCA_EN + n);
      if (r === null) return null;
      return r.filter((x) => x.cur === "USD").map((x) => ({ t: x.t, usd: x.p, ms: Date.parse(x.end), id: (x.id || "").split("|")[1] }));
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
      if (!fr) {
        fr = document.createElement("iframe"); fr.id = "slv-frame";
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
      return (its || []).filter((i) => /SOLD_OUT|TRADING/.test(i.status)).map((i) => ({ t: i.name, usd: (+i.price) / S.JPY, ms: (+i.updated) * 1000, id: i.id }));
    }
  };

  const fonte = /130point/.test(location.host) ? "130point" : /yahoo/.test(location.host) ? "yahoo" : /mercari/.test(location.host) ? "mercari" : null;
  if (!fonte) return "abra numa aba do 130point, do Yahoo Leilões ou do Mercari";
  await S.preparaWorker();
  S.roda(fonte, S.buscas[fonte]);
  return fonte + " rodando; SLV.progresso() acompanha";
})();
