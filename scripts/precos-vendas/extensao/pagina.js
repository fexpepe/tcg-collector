// Coletor de vendas, a parte que roda DENTRO da página da loja (mundo MAIN,
// o mesmo do console onde o coletor antigo era colado). Só busca: quem decide
// qual carta, quando e onde guardar é o loja.js, no mundo isolado da
// extensão, que fala com este arquivo por um MessageChannel.
//
// Por que no mundo da página e não no isolado:
//   - Mercari: os dados vêm das props do React (o Chrome traduz o DOM, o texto
//     não serve), e a fibra do React é propriedade JS do nó, que o mundo
//     isolado não enxerga.
//   - 130point: a espia da chamada /api/search/html troca o window.fetch DA
//     PÁGINA; no mundo isolado o fetch é outro.
//   - A trava da Web Locks API e o relógio no Worker ficam do jeito que
//     funcionaram nas 744 cartas.
// Este arquivo entra em document_start, mas até o loja.js pedir ele só
// escuta a mensagem do canal: não troca o fetch nem pega trava na página de
// verificação do Cloudflare (a espia só entra na primeira busca, com a página
// de busca já na tela, como no coletor antigo).
(() => {
  const fonte = /130point/.test(location.host) ? "130point" : /yahoo/.test(location.host) ? "yahoo" : /mercari/.test(location.host) ? "mercari" : null;
  if (!fonte) return;
  const S = {};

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

  // --- Uma busca por loja: devolve { itens: [{t, usd, ms, id}], ok } ou null se bloqueou ---
  // 130point. O Cloudflare de lá refaz a verificação de segurança ~1×/hora
  // (2026-12-03: 23:38 e 00:39 UTC). Antes de a página navegar pra ela, a
  // chamada da busca (/api/search/html) já volta 403, e a lista que não muda
  // virava "0 vendas" calado. Agora o fetch da página é espiado: lista parada
  // + chamada 200 = carta sem venda mesmo (e segue sem esperar os 21 s); sem
  // 200 = null (pausa e tenta de novo). Quando a página navega pra
  // verificação, este arquivo morre junto; depois que ela passa (sozinha, no
  // navegador), a página de busca carrega de novo e a extensão volta sozinha
  // (antes alguém tinha de colar o coletor de novo). Num iframe a verificação
  // não termina, por isso a busca fica na página mesmo.
  // A espia guarda também o corpo do pedido (as datas que a página mandou de
  // verdade) e o texto da resposta (a fatia de data lê as vendas dela, não da
  // tela: a resposta velha do 130point nem muda a tela).
  const espia130 = () => {
    if (S.espiando) return;
    S.espiando = true;
    const f = window.fetch;
    window.fetch = function (u, init) {
      const p = f.apply(window, arguments);
      if (/\/api\/search\/html/.test(String((u && u.url) || u))) {
        let corpo = null;
        try { corpo = init && typeof init.body === "string" ? JSON.parse(init.body) : null; } catch (e) { /* corpo que não é JSON */ }
        const marca = (S.api130 = { ok: false, fim: false, corpo, texto: null });
        p.then((r) => {
          marca.ok = r.status === 200;
          S.viuApi = true;
          if (!marca.ok) { marca.fim = true; return; }
          r.clone().text().then((t) => { marca.texto = t; marca.fim = true; }, () => { marca.fim = true; });
        }, () => { marca.fim = true; });
      }
      return p;
    };
  };
  const campo130 = () => [...document.querySelectorAll("input")].find((i) => i.offsetParent && /Search by player/.test(i.placeholder || i.getAttribute("aria-label") || ""));
  const busca130 = async (q) => {
    const inp = campo130();
    if (!inp) return null;
    espia130();
    const ids = () => [...document.querySelectorAll("a[data-sold-result]")].map((a) => a.dataset.itemId).join("|");
    const lista = () => [...document.querySelectorAll("a[data-sold-result]")].map((a) => ({ id: a.dataset.itemId, t: a.dataset.itemTitle, p: parseFloat(a.dataset.itemPrice), cur: a.dataset.itemCurrency, end: a.dataset.itemEndtime }));
    // Depois de recarregar, a página refaz sozinha a última busca, que é a
    // carta que o coletor vai retomar; repetir a mesma busca não chama a API
    // e a lista não muda (2026-12-04: o C251 saiu 0 com 3 vendas na tela). A
    // lista na tela já é dessa busca; vazia, fica 0 sem confirmação. (A
    // extensão espera uns segundos depois de a página aparecer, pra essa
    // busca da própria página terminar: ver loja.js.)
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
    // ("Refazer zeros sem confirmação", no popup, refaz depois).
    if (!mudou) { const r = []; if (api && api.ok) r.ok = true; else if (S.viuApi) return null; return r; }
    await S.sleep(1000);
    const r = lista();
    if (api && api.ok) r.ok = true;
    return r;
  };
  // q = termo + número da carta; jpy = câmbio (os dois vêm do nucleo.js, pelo
  // loja.js). A resposta atravessa o MessageChannel, que copia o array e
  // perde propriedade solta (o r.ok do coletor antigo): por isso { itens, ok }.
  S.buscas = {
    "130point": async (q) => {
      const r = await busca130(q);
      if (r === null) return null;
      const v = r.filter((x) => x.cur === "USD").map((x) => ({ t: x.t, usd: x.p, ms: Date.parse(x.end), id: (x.id || "").split("|")[1] }));
      return { itens: v, ok: !!r.ok };
    },
    mercari: async (q, jpy) => {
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
      await new Promise((res) => { fr.onload = res; fr.src = "/search?keyword=" + encodeURIComponent(q) + "&status=sold_out&sort=created_time&order=desc"; });
      let its = null;
      for (let k = 0; k < 20 && !its; k++) {
        await S.sleep(1000);
        try { its = itens(fr.contentDocument); } catch (e) { /* ainda carregando */ }
        const tx = (fr.contentDocument && fr.contentDocument.body && fr.contentDocument.body.innerText) || "";
        if (!its && k > 8 && /見つかりません|ありません/.test(tx)) its = [];
      }
      // Nem item nem "não encontrado": página não carregou ou bloqueou (o
      // laço pausa e tenta de novo).
      if (its === null) return null;
      return { itens: its.filter((i) => /SOLD_OUT|TRADING/.test(i.status)).map((i) => ({ t: i.name, usd: (+i.price) / jpy, ms: (+i.updated) * 1000, id: i.id })), ok: false };
    }
  };

  // --- 130point: uma fatia de data do termo (nucleo.js → varreDatas) ---
  // Devolve { itens: [{ t, preco, cur, ms, id, tipo }], total, enviado } ou
  // null se bloqueou. É o filtro "Sold date" da própria página (De/Até +
  // Apply sold date), do jeito que foi medido em 2026-12-08; quem confere se
  // a resposta é mesmo da fatia é o nucleo.js (velhaFatia), por isso volta
  // tudo, em qualquer moeda, e as datas que a página mandou (enviado).
  const tipo130 = (s) => {
    if (/Best Offer/i.test(s)) return "O";
    if (/Auction/i.test(s)) { const l = s.match(/Bids:\s*(\d+)/i); return "L" + (l ? l[1] : ""); }
    return /Fixed Price|Buy It Now/i.test(s) ? "F" : "";
  };
  const vendas130 = (raiz) => [...raiz.querySelectorAll("a[data-sold-result]")].map((a) => ({
    id: (a.dataset.itemId || "").split("|")[1] || a.dataset.itemId || "",
    t: a.dataset.itemTitle || "",
    preco: parseFloat(a.dataset.itemPrice),
    cur: a.dataset.itemCurrency,
    ms: Date.parse(a.dataset.itemEndtime),
    tipo: tipo130(a.textContent || ""),
  }));
  const total130 = (raiz) => { const e = raiz.querySelector("[data-total-results]"); return e ? +e.getAttribute("data-total-results") : NaN; };
  // A resposta da /api/search/html é o pedaço de HTML da lista (ou JSON com ele).
  const doc130 = (texto) => {
    let html = texto || "";
    if (/^\s*[{"]/.test(html)) {
      try { const j = JSON.parse(html); html = typeof j === "string" ? j : j.html || j.data || ""; } catch (e) { /* era HTML mesmo */ }
    }
    return new DOMParser().parseFromString(String(html), "text/html");
  };
  // Valor num campo controlado pelo React: o setter nativo + os eventos.
  const poe = (inp, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(inp, v);
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const esperaApi = async (ms) => {
    for (let k = 0; k < ms / 500 && !(S.api130 && S.api130.fim); k++) await S.sleep(500);
    return S.api130 && S.api130.fim ? S.api130 : null;
  };
  // De/Até e o Apply ficam num painel de filtros, que pode estar recolhido
  // (2026-12-08, página aberta sem busca): escondidos, eles funcionam igual.
  // Depois da 1ª busca a página tem DOIS painéis, cada um com o seu De, Até e
  // Apply, um visível e outro escondido (rodada real de 2026-12-08: com "os
  // dois únicos campos de data" a 2ª fatia voltava null, bloqueio). Cada
  // Apply sobe até o pedaço da página com os dois campos dele; vale o painel
  // visível e, sem nenhum, o primeiro.
  const painel130 = () => {
    const ps = [...document.querySelectorAll("button")].filter((b) => /Apply sold date/i.test(b.getAttribute("aria-label") || "")).map((aplica) => {
      let p = aplica.parentElement;
      while (p && p.querySelectorAll('input[type="date"]').length < 2) p = p.parentElement;
      const datas = p ? [...p.querySelectorAll('input[type="date"]')] : [];
      return datas.length === 2 ? { aplica, datas } : null;
    }).filter(Boolean);
    return ps.find((p) => p.aplica.offsetParent) || ps[0] || null;
  };
  const fatia130 = async (q, min, max) => {
    const inp = campo130();
    const painel = painel130();
    if (!inp || !painel) return null;
    let { datas, aplica } = painel;
    espia130();
    poe(datas[0], min);
    poe(datas[1], max);
    let api = null;
    // A caixa de busca com outra coisa (a busca por carta passou antes):
    // pesquisa o termo, já com as datas nos campos. Se a página mandar sem
    // elas, espera o ritmo de uma busca (35–45 s) antes do Apply.
    if (inp.value !== q) {
      S.api130 = null;
      poe(inp, q);
      const form = inp.closest("form");
      if (form) form.requestSubmit ? form.requestSubmit() : form.submit();
      else inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
      api = await esperaApi(30000);
      if (!api || !api.ok) return null;
      if (!api.corpo || api.corpo.soldDateMin !== min || api.corpo.soldDateMax !== max) {
        api = null;
        await S.sleep(35000 + Math.random() * 10000);
        // A busca pode ter trazido o 2º painel: o visível agora.
        ({ datas, aplica } = painel130() || { datas, aplica });
        poe(datas[0], min);
        poe(datas[1], max);
      }
    }
    if (!api) {
      S.api130 = null;
      aplica.click();
      api = await esperaApi(30000);
      // Sem chamada: as datas e o termo já eram esses (a página refez a busca
      // sozinha depois de recarregar), e a tela já é a resposta. Se não for,
      // a conferência das datas no nucleo.js pega.
      if (!api) return datas[0].value === min && datas[1].value === max && inp.value === q ? { itens: vendas130(document), total: total130(document) } : null;
    }
    if (!api.ok || (api.corpo && api.corpo.q !== q)) return null;
    const d = doc130(api.texto);
    let itens = vendas130(d), total = total130(d);
    // Resposta num formato que não deu pra ler: a tela, depois de ela mudar.
    if (!itens.length && !Number.isFinite(total)) {
      await S.sleep(1500);
      itens = vendas130(document);
      total = total130(document);
    }
    return { itens, total: Number.isFinite(total) ? total : null, enviado: api.corpo ? { min: api.corpo.soldDateMin, max: api.corpo.soldDateMax } : null };
  };

  // --- Uma página da varredura do termo (nucleo.js → LOJAS.varre e varre) ---
  // Devolve { itens: [{t, usd, ms, id}], total } ou null se bloqueou.
  S.paginas = {
    // Yahoo: leilões encerrados, 100 por página a partir da posição b, por
    // fetch na mesma origem (a aba fica no /robots.txt). Sem a lista no
    // __NEXT_DATA__ na 1ª página é bloqueio; depois dela, é página além do
    // fim (o total anda durante a varredura).
    yahoo: async (q, b, jpy) => {
      const r = await fetch("/closedsearch/closedsearch?p=" + encodeURIComponent(q) + "&n=100&b=" + b, { credentials: "include" });
      if (r.status !== 200) return null;
      const m = (await r.text()).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (!m) return null;
      const pilha = [JSON.parse(m[1])];
      let L = null;
      while (pilha.length && !L) { const v = pilha.pop(); if (!v || typeof v !== "object") continue; if (v.listing && Array.isArray(v.listing.items)) L = v.listing; else for (const k in v) pilha.push(v[k]); }
      if (!L) return b === 1 ? null : { itens: [], total: 0 };
      return { itens: L.items.filter((i) => i.price > 0).map((i) => ({ t: i.title, usd: i.price / jpy, ms: Date.parse(i.endTime), id: i.auctionId })), total: +L.totalResultsAvailable || 0 };
    },
  };

  // Uma trava da Web Locks API segurada enquanto a página viver: o Chrome
  // não congela página que segura trava. Em 2026-12-04, com a janela do
  // Chrome minimizada, cada aba oculta congelava 25 s depois (evento freeze)
  // e a coleta parava até alguém abrir a aba. O nome é o do coletor antigo
  // de propósito: com ifAvailable, a extensão não roda numa loja onde o
  // coletor colado no console ainda está rodando (o contrário não vale: o
  // antigo pede a trava e segue sem esperar por ela).
  let travada = null;
  const trava = () => travada || (travada = new Promise((res) => {
    if (!navigator.locks) return res("sem-trava");
    navigator.locks.request("slv-coletor-" + fonte, { ifAvailable: true }, (lock) => {
      if (!lock) { travada = null; res("ocupada"); return null; }
      res("ok");
      return new Promise(() => {});
    });
  }));

  // A página está pronta pra buscar? No 130point é o campo de busca na tela:
  // antes dele é a verificação do Cloudflare, que passa sozinha (nunca
  // mexemos nela). As outras rodam no /robots.txt, pronto de cara.
  const pronta = () => {
    if (fonte !== "130point") return !!document.body;
    return !!campo130();
  };

  // O 130point parado em alguma coisa que é de uma pessoa resolver: a
  // verificação do Cloudflare (no lugar da página de busca) ou o aviso de
  // termos novos (em cima dela). Só LÊ a página: título, texto e se o diálogo
  // está visível. O script /cdn-cgi/challenge-platform/ não serve de sinal: o
  // Cloudflare põe ele também na página normal.
  const desafio = () => {
    if (fonte !== "130point" || !document.body) return false;
    if (!pronta() && (/Just a moment|Um momento|Un momento|Attention Required/i.test(document.title) || document.querySelector("#challenge-form, #challenge-stage, #challenge-running"))) return "cloudflare";
    const visivel = (e) => e.getClientRects().length > 0;
    if ([...document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]')].some((d) => visivel(d) && /terms/i.test(d.textContent) && /agree/i.test(d.textContent))) return "termos";
    return false;
  };

  // O canal com o loja.js: a primeira mensagem traz a porta; dali em
  // diante, cada pedido { id, op, a } volta como { id, r } ou { id, erro }.
  let porta = null;
  addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.slvPorta !== 1 || !e.ports || !e.ports[0]) return;
    if (porta) porta.close();
    porta = e.ports[0];
    porta.onmessage = async (m) => {
      const { id, op, a } = m.data || {};
      let r = null, erro = null;
      try {
        // O Worker do relógio só nasce na primeira espera, que vem depois de
        // a página de busca estar na tela: na verificação do Cloudflare este
        // arquivo só lê o DOM.
        if (op === "ola") r = { fonte };
        else if (op === "pronta") r = pronta();
        else if (op === "desafio") r = desafio();
        else if (op === "fatia") r = await fatia130(a.q, a.min, a.max);
        else if (op === "trava") r = await trava();
        else if (op === "dorme") { if (S.w === undefined) await S.preparaWorker(); await S.sleep(a.ms); r = !!S.w; }
        else if (op === "busca") r = await S.buscas[fonte](a.q, a.jpy);
        else if (op === "pagina") r = await S.paginas[fonte](a.q, a.b, a.jpy);
        else erro = "pedido desconhecido: " + op;
      } catch (x) { erro = String((x && x.message) || x); }
      porta.postMessage({ id, r, erro });
    };
  });
})();
