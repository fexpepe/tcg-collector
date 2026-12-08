// Coletor de imagens, a parte que roda DENTRO da página do Mercari (mundo
// MAIN). Só busca: quem decide qual carta, quando e onde guardar é o loja.js,
// no mundo isolado da extensão, que fala com este arquivo por um
// MessageChannel. É o mesmo desenho do coletor de vendas
// (scripts/precos-vendas/extensao/pagina.js), com a busca do Mercari copiada
// de lá:
//   - os anúncios vêm das props do React (o Chrome traduz o DOM, o texto não
//     serve), e a fibra do React é propriedade JS do nó, que o mundo isolado
//     não enxerga — por isso este arquivo existe;
//   - a busca roda num iframe em sandbox SEM allow-top-navigation, trocado a
//     cada 20 buscas (2026-12-03/04: sem isso a aba congelou perto de 180
//     buscas e saiu pra "/" sozinha);
//   - a trava da Web Locks API impede o Chrome de congelar a aba oculta, e o
//     relógio roda num Worker, fora do freio de aba em segundo plano.
// Diferença: aqui a busca não filtra vendidos (anúncio à venda também tem
// foto) e devolve a foto de cada anúncio.
(() => {
  if (!/(^|\.)mercari\.com$/.test(location.host)) return;
  const S = {};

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

  // Uma busca: { itens: [{ id, t, st, foto, mini, ms }] } ou null (a página
  // não carregou ou bloqueou: o laço pausa e tenta de novo).
  const busca = async (q) => {
    let fr = document.getElementById("slv-img-frame");
    S.cargas = (S.cargas || 0) + 1;
    if (fr && S.cargas % 20 === 0) { fr.remove(); fr = null; }
    if (!fr) {
      fr = document.createElement("iframe");
      fr.id = "slv-img-frame";
      fr.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms");
      fr.style.cssText = "position:fixed;right:0;bottom:0;width:900px;height:700px;opacity:0.01;pointer-events:none;z-index:-1";
      document.body.appendChild(fr);
    }
    const itens = (doc) => {
      const c = doc && doc.querySelector('[data-testid="item-cell"]');
      if (!c) return null;
      let f = c[Object.keys(c).find((k) => k.startsWith("__reactFiber"))];
      for (let d = 0; f && d < 40; d++, f = f.return) {
        const p = f.memoizedProps;
        if (p && Array.isArray(p.items) && p.items.length && "price" in p.items[0]) return p.items;
      }
      return null;
    };
    await new Promise((res) => { fr.onload = res; fr.src = "/search?keyword=" + encodeURIComponent(q); });
    let its = null;
    for (let k = 0; k < 20 && !its; k++) {
      await S.sleep(1000);
      try { its = itens(fr.contentDocument); } catch (e) { /* ainda carregando */ }
      const tx = (fr.contentDocument && fr.contentDocument.body && fr.contentDocument.body.innerText) || "";
      if (!its && k > 8 && /見つかりません|ありません/.test(tx)) its = [];
    }
    if (its === null) return null;
    // A foto grande vem em photos[0].uri (1080 px); a miniatura (240 px) é
    // a da grade da revisão.
    return {
      itens: its.map((i) => ({
        id: i.id,
        t: i.name,
        st: String(i.status || "").replace(/^ITEM_STATUS_/, ""),
        foto: (i.photos && i.photos[0] && i.photos[0].uri) || (i.thumbnails && i.thumbnails[0]) || "",
        mini: (i.thumbnails && i.thumbnails[0]) || "",
        ms: (+i.updated || +i.created || 0) * 1000,
      })),
    };
  };

  // A trava tem o MESMO nome da do coletor de vendas no Mercari: com
  // ifAvailable, as duas extensões nunca buscam no Mercari ao mesmo tempo
  // (o ritmo de uma busca a cada 25–40 s vale pra soma das duas).
  let travada = null;
  const trava = () => travada || (travada = new Promise((res) => {
    if (!navigator.locks) return res("sem-trava");
    navigator.locks.request("slv-coletor-mercari", { ifAvailable: true }, (lock) => {
      if (!lock) { travada = null; res("ocupada"); return null; }
      res("ok");
      return new Promise(() => {});
    });
  }));

  let porta = null;
  addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.slvImgPorta !== 1 || !e.ports || !e.ports[0]) return;
    if (porta) porta.close();
    porta = e.ports[0];
    porta.onmessage = async (m) => {
      const { id, op, a } = m.data || {};
      let r = null, erro = null;
      try {
        if (op === "ola") r = true;
        else if (op === "trava") r = await trava();
        else if (op === "dorme") { if (S.w === undefined) await S.preparaWorker(); await S.sleep(a.ms); r = !!S.w; }
        else if (op === "busca") r = await busca(a.q);
        else erro = "pedido desconhecido: " + op;
      } catch (x) { erro = String((x && x.message) || x); }
      porta.postMessage({ id, r, erro });
    };
  });
})();
