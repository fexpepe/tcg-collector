// Revisão das fotos (página da extensão): pra cada carta, as candidatas que a
// busca achou, as do Suruga-ya antes das do Mercari; a pessoa escolhe uma,
// marca os 4 cantos da carta na foto e aprova, ou diz que nenhuma serve. Nada
// sai daqui sem essa escolha: é aqui que morrem os erros que o Fernando
// aceitou ao liberar as fotos de loja (carta errada, reimpressão, foto torta,
// reflexo, lote).
//
// A foto do Suruga-ya vem rente à carta: o editor já abre com os 4 cantos na
// borda da foto, e basta conferir o rodapé (o ano da impressão) e aprovar.
// "Nenhuma serve" numa carta que o Mercari ainda não buscou manda a carta pra
// busca de lá (Iniciar de novo no popup, se a busca já tinha terminado).
//
// O recorte endireita a carta (homografia, nucleo.js → recorta) e já sai na
// receita das fotos de loja do README do assets/cards/naruto: 63:88, no
// máximo 640 de largura, cantos arredondados transparentes, WebP. O
// scripts/imagens-lojas.mjs só confere e copia.
(() => {
  const N = globalThis.SLVImagens;
  const ST = chrome.storage.local;
  const $ = (id) => document.getElementById(id);
  const SITE = "https://sleevu.app";
  const FOTO_N = (item, n) => "https://static.mercdn.net/item/detail/orig/photos/" + item + "_" + n + ".jpg";
  const msg = (t, erro) => { $("msg").textContent = t || ""; $("msg").classList.toggle("erro", !!erro); };

  // buscas[id] = { s, c }: o que o Suruga-ya e o Mercari acharam pra carta.
  let lista = null, lid = "", buscas = {}, decisoes = {};
  let filtro = "pendentes", atual = null;
  // Editor: a candidata aberta, qual foto do anúncio, a foto em pixels e os cantos.
  let cand = null, fotoN = 1, foto = null, cantos = [], arrasta = -1, ultimo = -1, pedidoFoto = 0;

  const candsDe = (id) => { const b = buscas[id] || {}; return N.todasCandidatas(b.s, b.c); };
  const estadoDe = (id) => {
    const d = decisoes[id], b = buscas[id] || {};
    if (d && d.foto) return "aprovada";
    if (d && d.nenhuma && d.mercari === "pedir") {
      if (!b.c) return "naobuscada"; // na fila do Mercari
      return (b.c.cands || []).length ? "pendente" : "nenhuma";
    }
    if (d && d.nenhuma) return "nenhuma";
    if (!b.s && !b.c) return "naobuscada";
    if (candsDe(id).length) return "pendente";
    return b.c || !N.precisaMercari(b.s, b.c, d) ? "vazia" : "naobuscada";
  };
  // As candidatas que ainda valem: depois de "Nenhuma serve" nas do
  // Suruga-ya, só as do Mercari.
  const candsVivas = (id) => {
    const d = decisoes[id];
    const todas = candsDe(id);
    return d && d.nenhuma && d.mercari === "pedir" ? todas.filter((x) => x.loja === "mercari") : todas;
  };
  const passaFiltro = (id) => {
    const e = estadoDe(id);
    if (filtro === "pendentes") return e === "pendente";
    if (filtro === "aprovadas") return e === "aprovada";
    if (filtro === "sem") return e === "nenhuma" || e === "vazia";
    return true;
  };
  const cartaDe = (id) => lista.cartas.find((c) => c.id === id);

  async function carrega() {
    const tudo = await ST.get(null);
    lista = null;
    try { lista = tudo.lista ? N.leLista(tudo.lista) : null; } catch (e) { lista = null; }
    if (!lista) return;
    lid = lista.id;
    buscas = {};
    decisoes = {};
    for (const c of lista.cartas) {
      buscas[c.id] = { s: tudo[N.chaveSuruga(lid, c.id)], c: tudo[N.chaveBusca(lid, c.id)] };
      decisoes[c.id] = tudo[N.chaveDecisao(lid, c.id)];
    }
  }

  // --- Lista de cartas (coluna da esquerda) ---
  function desenhaLista() {
    if (!lista) { $("listaNome").textContent = "Revisão"; $("cartas").textContent = ""; return; }
    $("listaNome").textContent = lista.nome;
    const conta = { naobuscada: 0, pendente: 0, aprovada: 0, nenhuma: 0, vazia: 0 };
    for (const c of lista.cartas) conta[estadoDe(c.id)]++;
    $("contagem").textContent = lista.cartas.length + " cartas · " + conta.pendente + " a decidir · " + conta.aprovada + " aprovadas · " +
      (conta.nenhuma + conta.vazia) + " sem foto" + (conta.naobuscada ? " · " + conta.naobuscada + " ainda sem busca" : "");
    $("exportar").disabled = !conta.aprovada;
    $("exportar").textContent = "Baixar as aprovadas (" + conta.aprovada + ")";
    const ul = $("cartas");
    ul.textContent = "";
    for (const c of lista.cartas) {
      if (!passaFiltro(c.id) && c.id !== atual) continue;
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.id = c.id;
      if (c.id === atual) b.setAttribute("aria-current", "true");
      const p = document.createElement("span");
      p.className = "ponto";
      p.dataset.e = estadoDe(c.id);
      const num = document.createElement("span");
      num.className = "num";
      num.textContent = c.numero + " " + (c.nomeJp || c.nome || "");
      const q = document.createElement("span");
      q.className = "qtd";
      const bu = buscas[c.id] || {};
      q.textContent = bu.s || bu.c ? String(candsVivas(c.id).length) : "–";
      b.append(p, num, q);
      b.addEventListener("click", () => abreCarta(c.id));
      li.append(b);
      ul.append(li);
    }
  }

  // --- A carta da vez ---
  function abreCarta(id) {
    atual = id;
    fechaEditor();
    const c = cartaDe(id);
    $("semCarta").hidden = !!c;
    $("carta").hidden = !c;
    desenhaLista();
    if (!c) return;
    const viz = c.vizinha ? (c.vizinha.startsWith("/") ? SITE + c.vizinha : c.vizinha) : "";
    $("ref").hidden = !viz;
    $("refImg").src = viz;
    $("refLegenda").textContent = viz ? "Do mesmo set: " + (c.vizinhaNumero || "") + " (pra comparar a moldura)" : "";
    $("cartaTitulo").textContent = c.numero + " " + (c.nomeJp || "");
    const dl = $("cartaDados");
    dl.textContent = "";
    const b = buscas[id] || {};
    const desc = (x, loja, unid) => x ? loja + ": " + x.q.join("  →  ") + " (" + x.n + " " + unid + ")" : "";
    const linhas = [["Nome", c.nome], ["Set", [c.setJp, c.set].filter(Boolean).join(" · ")], ["Raridade", c.raridade], ["Ano", c.ano],
      ["Busca", [desc(b.s, "Suruga-ya", "linhas vistas"), desc(b.c, "Mercari", "anúncios vistos")].filter(Boolean).join("  ·  ") || "ainda não buscada"]];
    for (const [k, v] of linhas) {
      if (!v) continue;
      const dt = document.createElement("dt"); dt.textContent = k;
      const dd = document.createElement("dd"); dd.textContent = v;
      dl.append(dt, dd);
    }
    const d = decisoes[id];
    $("desfaz").hidden = !d;
    desenhaCandidatas();
    window.scrollTo(0, 0);
  }

  function desenhaCandidatas() {
    const box = $("cands");
    box.textContent = "";
    const b = buscas[atual], d = decisoes[atual];
    if (d && d.foto) {
      const fig = document.createElement("figure");
      fig.className = "cand";
      fig.setAttribute("aria-pressed", "true");
      const img = document.createElement("img");
      img.src = d.foto;
      img.alt = "foto aprovada";
      img.style.aspectRatio = "63 / 88";
      img.style.objectFit = "contain";
      const t = document.createElement("span");
      t.className = "titulo";
      t.textContent = "Aprovada: " + d.w + "×" + d.h + " px, " + (d.loja === "suruga" ? "do produto " + d.item + " do Suruga-ya" : "do anúncio " + d.item + " do Mercari");
      fig.append(img, t);
      box.append(fig);
    }
    const cs = candsVivas(atual);
    if (!cs.length) {
      const p = document.createElement("p");
      p.className = "vazio";
      const recusou = d && d.nenhuma && d.mercari === "pedir";
      p.textContent = !b || (!b.s && !b.c) ? "A busca ainda não chegou nesta carta."
        : !b.c ? (recusou ? "As fotos do Suruga-ya não serviram" : "Nada no Suruga-ya") + ": a carta espera a busca do Mercari."
        : "Nada no Suruga-ya nem no Mercari com este número.";
      box.append(p);
      return;
    }
    for (const c of cs) {
      const fig = document.createElement("figure");
      fig.className = "cand";
      fig.dataset.loja = c.loja || "mercari";
      fig.setAttribute("aria-pressed", String(!!(cand && cand.id === c.id)));
      const bt = document.createElement("button");
      bt.type = "button";
      bt.className = "foto";
      bt.title = "Recortar esta foto";
      const img = document.createElement("img");
      img.src = c.mini;
      img.alt = c.t;
      img.loading = "lazy";
      bt.append(img);
      bt.addEventListener("click", () => abreEditor(c, 1));
      const t = document.createElement("span");
      t.className = "titulo";
      const suruga = c.loja === "suruga";
      t.textContent = (suruga ? "Suruga-ya · " : "Mercari · ") + c.t + (c.nome ? "" : "  (sem o nome no título)");
      // Produto do Suruga-ya sem foto: a CDN dá 404 e a miniatura some.
      img.addEventListener("error", () => { bt.disabled = true; t.textContent += "  (a loja não tem foto deste produto)"; }, { once: true });
      const a = document.createElement("a");
      a.href = (suruga ? N.SURUGA_PRODUTO : N.ANUNCIO) + c.id;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = suruga ? "produto na loja" : "anúncio" + (c.st === "SOLD_OUT" ? " (vendido)" : c.st === "ON_SALE" ? " (à venda)" : "");
      fig.append(bt, t, a);
      box.append(fig);
    }
  }

  // --- Recorte ---
  const PASSOS = [
    "Clique no canto de CIMA à ESQUERDA da carta",
    "Agora o de cima à direita",
    "Agora o de baixo à direita",
    "Agora o de baixo à esquerda",
  ];
  function fechaEditor() {
    cand = null; foto = null; cantos = []; arrasta = -1; ultimo = -1;
    $("editor").hidden = true;
  }
  async function abreEditor(c, n) {
    cand = c;
    fotoN = n;
    const d = decisoes[atual];
    cantos = d && d.foto && d.item === c.id && d.n === n && d.cantos ? d.cantos.map((p) => p.slice()) : [];
    ultimo = cantos.length - 1;
    $("editor").hidden = false;
    for (const f of document.querySelectorAll(".cand")) f.setAttribute("aria-pressed", "false");
    desenhaCandidatas();
    for (const bt of document.querySelectorAll("[data-foto]")) bt.setAttribute("aria-pressed", String(+bt.dataset.foto === n));
    // O produto do Suruga-ya tem uma foto só: some a escolha da foto do anúncio.
    const suruga = c.loja === "suruga";
    for (const bt of document.querySelectorAll("[data-foto]")) bt.hidden = suruga;
    document.querySelector(".fotos-anuncio .fraco").hidden = suruga;
    const url = n === 1 || suruga ? c.foto : FOTO_N(c.id, n);
    const meu = ++pedidoFoto;
    foto = null;
    $("passo").textContent = "carregando a foto…";
    try {
      // fetch da página da extensão: a permissão de host do static.mercdn.net
      // e do cdn.suruga-ya.jp dispensa o CORS, e o canvas não fica "sujo"
      // (dá pra ler os pixels).
      const r = await fetch(url);
      if (!r.ok) throw new Error(r.status === 404 ? (suruga ? "a loja não tem foto deste produto" : "o anúncio não tem a foto " + n) : "a foto não veio (" + r.status + ")");
      const bmp = await createImageBitmap(await r.blob());
      if (meu !== pedidoFoto) return;
      const tela = new OffscreenCanvas(bmp.width, bmp.height);
      const cx = tela.getContext("2d");
      cx.drawImage(bmp, 0, 0);
      foto = { bmp, url, w: bmp.width, h: bmp.height, px: cx.getImageData(0, 0, bmp.width, bmp.height).data };
      // Foto da loja: a carta ocupa a foto inteira (vem rente, de cantos
      // retos). Os cantos já nascem na borda; dá pra ajustar se precisar.
      if (suruga && cantos.length === 0) {
        cantos = [[0, 0], [foto.w, 0], [foto.w, foto.h], [0, foto.h]];
        ultimo = 3;
      }
      const palco = $("palco");
      palco.width = foto.w;
      palco.height = foto.h;
      desenhaPalco();
      atualizaPrevia();
      $("editor").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      if (meu !== pedidoFoto) return;
      $("passo").textContent = String((e && e.message) || e);
    }
  }

  function desenhaPalco() {
    const palco = $("palco"), cx = palco.getContext("2d");
    if (!foto) return;
    cx.drawImage(foto.bmp, 0, 0);
    const s = palco.width / Math.max(1, palco.clientWidth || palco.width);
    if (cantos.length) {
      cx.lineWidth = 2 * s;
      cx.strokeStyle = "#5fb47a";
      cx.beginPath();
      cantos.forEach((p, i) => (i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])));
      if (cantos.length === 4) cx.closePath();
      cx.stroke();
      cantos.forEach((p, i) => {
        cx.beginPath();
        cx.arc(p[0], p[1], 9 * s, 0, Math.PI * 2);
        cx.fillStyle = i === ultimo ? "rgba(224,33,138,.85)" : "rgba(46,107,63,.85)";
        cx.fill();
        cx.lineWidth = 1.5 * s;
        cx.strokeStyle = "#fff";
        cx.stroke();
        cx.fillStyle = "#fff";
        cx.font = "bold " + Math.round(11 * s) + "px system-ui, sans-serif";
        cx.textAlign = "center";
        cx.textBaseline = "middle";
        cx.fillText(String(i + 1), p[0], p[1] + 0.5 * s);
      });
    }
    // O canto da carta é arredondado: o ponto certo é onde as duas bordas
    // retas se encontrariam (o recorte arredonda de novo, no raio da receita).
    $("passo").textContent = cantos.length < 4
      ? PASSOS[cantos.length] + ": onde as bordas retas se encontrariam, um pouco fora da curva (cima = o topo da arte, mesmo com a carta deitada na foto)"
      : "Ajuste arrastando os cantos. As setas movem o canto rosa 1 px (com Shift, 10 px).";
  }

  const ponto = (e) => {
    const palco = $("palco"), r = palco.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * palco.width, ((e.clientY - r.top) / r.height) * palco.height];
  };
  $("palco").addEventListener("pointerdown", (e) => {
    if (!foto) return;
    const p = ponto(e), palco = $("palco");
    const s = palco.width / palco.getBoundingClientRect().width;
    let perto = -1, melhor = 16 * s;
    cantos.forEach((c, i) => { const d = Math.hypot(c[0] - p[0], c[1] - p[1]); if (d < melhor) { melhor = d; perto = i; } });
    if (perto < 0 && cantos.length < 4) { cantos.push(p); perto = cantos.length - 1; }
    if (perto < 0) return;
    arrasta = ultimo = perto;
    palco.setPointerCapture(e.pointerId);
    desenhaPalco();
    atualizaPrevia();
  });
  let quadro = 0;
  $("palco").addEventListener("pointermove", (e) => {
    if (arrasta < 0) return;
    cantos[arrasta] = ponto(e);
    if (!quadro) quadro = requestAnimationFrame(() => { quadro = 0; desenhaPalco(); atualizaPrevia(); });
  });
  const solta = () => { arrasta = -1; };
  $("palco").addEventListener("pointerup", solta);
  $("palco").addEventListener("pointercancel", solta);

  // A carta recortada no tamanho final. ss = superamostragem: recorta ss×
  // maior e reduz (a borda e o texto ficam sem serrilhado); a prévia usa 1.
  function geraSaida(ss) {
    const { w, h } = N.tamanhoSaida(cantos, !!cand && cand.loja === "suruga");
    const W = w * ss, H = h * ss;
    const grande = new OffscreenCanvas(W, H), gx = grande.getContext("2d");
    const img = gx.createImageData(W, H);
    if (!N.recorta(foto.px, foto.w, foto.h, cantos, W, H, img.data)) return null;
    gx.putImageData(img, 0, 0);
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const ox = out.getContext("2d");
    ox.imageSmoothingEnabled = true;
    ox.imageSmoothingQuality = "high";
    ox.drawImage(grande, 0, 0, w, h);
    // Cantos arredondados transparentes (o raio relativo das fotos de loja).
    ox.globalCompositeOperation = "destination-in";
    ox.beginPath();
    ox.roundRect(0, 0, w, h, N.raioCanto(w));
    ox.fill();
    return { canvas: out, w, h };
  }

  function atualizaPrevia() {
    const pronto = !!foto && cantos.length === 4;
    const cruzados = pronto && !N.convexo(cantos);
    $("aprovar").disabled = !pronto || cruzados;
    $("aviso").textContent = cruzados ? "Os cantos se cruzam: confira a ordem (1 cima-esq., 2 cima-dir., 3 baixo-dir., 4 baixo-esq.)." : "";
    const pv = $("previa");
    if (!pronto || cruzados) { $("medida").textContent = ""; pv.getContext("2d").clearRect(0, 0, pv.width, pv.height); return; }
    const s = geraSaida(1);
    if (!s) return;
    pv.width = s.w;
    pv.height = s.h;
    pv.getContext("2d").drawImage(s.canvas, 0, 0);
    $("medida").textContent = s.w + " × " + s.h + " px, WebP q" + Math.round(N.qualidade(s.w) * 100);
    if (s.w < N.PEQUENA) $("aviso").textContent = "Foto pequena: a carta tem só " + s.w + " px de largura nesta foto. Veja se " + (cand && cand.loja === "suruga" ? "outra candidata" : "outra foto do anúncio (2, 3, 4) ou outra candidata") + " está maior.";
  }

  async function aprova() {
    if ($("aprovar").disabled || !cand || !foto) return;
    $("aprovar").disabled = true;
    const s = geraSaida(3);
    const dados = s && s.canvas.toDataURL("image/webp", N.qualidade(s.w));
    if (!dados || !dados.startsWith("data:image/webp")) { msg("o navegador não gerou WebP", true); $("aprovar").disabled = false; return; }
    const d = { foto: dados, w: s.w, h: s.h, item: cand.id, loja: cand.loja || "mercari", url: foto.url, titulo: cand.t, n: fotoN, cantos: cantos.map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]), em: Date.now() };
    await ST.set({ [N.chaveDecisao(lid, atual)]: d });
    decisoes[atual] = d;
    msg(cartaDe(atual).numero + " aprovada (" + s.w + "×" + s.h + ")");
    proxima();
  }
  async function nenhuma() {
    if (!atual) return;
    // As do Suruga-ya não servem e o Mercari ainda não buscou: a carta vai
    // pra fila de lá, em vez de ficar sem foto.
    const b = buscas[atual] || {};
    const pedir = !b.c;
    const d = pedir ? { nenhuma: true, mercari: "pedir", em: Date.now() } : { nenhuma: true, em: Date.now() };
    await ST.set({ [N.chaveDecisao(lid, atual)]: d });
    decisoes[atual] = d;
    const { quer = {} } = await ST.get("quer");
    msg(cartaDe(atual).numero + (pedir
      ? ": nenhuma do Suruga-ya serve, a carta vai pra busca do Mercari" + (quer.rodar ? "" : " (aperte Iniciar no popup)")
      : ": nenhuma foto serve"));
    proxima();
  }
  async function desfaz() {
    if (!atual) return;
    await ST.remove(N.chaveDecisao(lid, atual));
    delete decisoes[atual];
    abreCarta(atual);
  }
  // A próxima carta a decidir depois da atual (na ordem da lista).
  function proxima() {
    const i = lista.cartas.findIndex((c) => c.id === atual);
    const ordem = lista.cartas.slice(i + 1).concat(lista.cartas.slice(0, i + 1));
    const prox = ordem.find((c) => estadoDe(c.id) === "pendente");
    if (prox) abreCarta(prox.id);
    else { abreCarta(atual); msg("não sobrou carta a decidir"); }
  }

  $("aprovar").addEventListener("click", aprova);
  $("nenhuma").addEventListener("click", nenhuma);
  $("desfaz").addEventListener("click", desfaz);
  $("limpaCantos").addEventListener("click", () => { cantos = []; ultimo = -1; desenhaPalco(); atualizaPrevia(); });
  for (const bt of document.querySelectorAll("[data-foto]")) bt.addEventListener("click", () => { if (cand) abreEditor(cand, +bt.dataset.foto); });
  for (const bt of document.querySelectorAll("[data-filtro]")) {
    bt.addEventListener("click", () => {
      filtro = bt.dataset.filtro;
      for (const o of document.querySelectorAll("[data-filtro]")) o.setAttribute("aria-pressed", String(o === bt));
      desenhaLista();
    });
  }
  document.addEventListener("keydown", (e) => {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === "Enter" && !$("aprovar").disabled) { e.preventDefault(); aprova(); return; }
    if ((e.key === "n" || e.key === "N") && atual && !e.ctrlKey && !e.metaKey) { e.preventDefault(); nenhuma(); return; }
    if (e.key === "Backspace" && cantos.length && !$("editor").hidden) { e.preventDefault(); cantos.pop(); ultimo = cantos.length - 1; desenhaPalco(); atualizaPrevia(); return; }
    const passo = e.shiftKey ? 10 : 1;
    const mov = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] }[e.key];
    if (mov && ultimo >= 0 && cantos[ultimo] && !$("editor").hidden) {
      e.preventDefault();
      cantos[ultimo] = [cantos[ultimo][0] + mov[0], cantos[ultimo][1] + mov[1]];
      desenhaPalco();
      atualizaPrevia();
    }
  });

  // --- Exportação ---
  // As aprovadas vão para Downloads/imagens-lojas/<lista>-<data>/, uma
  // <id>.webp por carta + procedencia.json (de onde veio cada uma).
  $("exportar").addEventListener("click", async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    const pasta = "imagens-lojas/" + lista.nome + "-" + hoje;
    const proc = N.procedencia(lista, decisoes, hoje);
    try {
      for (const im of proc.imagens) {
        await chrome.downloads.download({ url: decisoes[im.id].foto, filename: pasta + "/" + im.arquivo, conflictAction: "overwrite", saveAs: false });
      }
      const json = "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(proc, null, 2) + "\n");
      await chrome.downloads.download({ url: json, filename: pasta + "/procedencia.json", conflictAction: "overwrite", saveAs: false });
    } catch (e) {
      msg("o download falhou: " + ((e && e.message) || e), true);
      return;
    }
    $("depois").hidden = false;
    $("depoisPasta").textContent = pasta;
    $("comando").textContent = 'node scripts/imagens-lojas.mjs "$env:USERPROFILE\\Downloads\\' + pasta.replace(/\//g, "\\") + '"';
    msg(proc.imagens.length + " imagens baixadas");
  });

  // A busca segue rodando enquanto a revisão está aberta: carta nova
  // buscada aparece na lista sem recarregar.
  chrome.storage.onChanged.addListener(async (mud, area) => {
    if (area !== "local") return;
    if (mud.lista) { await carrega(); atual = null; inicia(); return; }
    let muda = false;
    for (const k of Object.keys(mud)) {
      if (!lista) break;
      const m = k.match(/^([sca]):([^:]+):(.+)$/);
      if (!m || m[2] !== lid) continue;
      if (m[1] === "a") decisoes[m[3]] = mud[k].newValue;
      else (buscas[m[3]] = buscas[m[3]] || {})[m[1]] = mud[k].newValue;
      muda = true;
    }
    if (muda) desenhaLista();
  });

  async function inicia() {
    if (!lista) { $("semCarta").hidden = false; $("carta").hidden = true; desenhaLista(); return; }
    desenhaLista();
    const prim = lista.cartas.find((c) => estadoDe(c.id) === "pendente") || lista.cartas[0];
    abreCarta(prim.id);
  }
  carrega().then(inicia);
})();
