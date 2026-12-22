// Fotos do scanner (scanner-fotos.html): o banco de FOTOS REAIS que decide se o
// Scanner 2 é melhor que o de hoje (Fase 1 do docs/PLANO-SCANNER-2.md).
//
// Até aqui toda medida do scanner usou foto simulada a partir da imagem do
// catálogo, que é otimista por construção: o protótipo faz 100% nela e 89% em
// foto de verdade. A resposta certa de cada foto só existe se alguém disser
// qual carta está ali, então a tela pede a carta ANTES e depois fotografa.
//
// Onde a foto fica: neste aparelho (IndexedDB), e sai num ZIP. Não sobe pra
// servidor nenhum, de propósito — são fotos da mesa do dono, o Supabase está
// no plano grátis com o banco a 77% do teto, e a bancada roda no computador
// dele. O scripts/scanner-fotos.mjs lê o ZIP do outro lado.
//
// Só a conta de admin usa. A porta é da tela, não de segurança: aqui não há
// dado de ninguém pra proteger, só não é página de visitante.
//
// Texto em pt fixo — é uma página interna, como o /admin.
(function () {
  "use strict";

  // ── Roteiro ──────────────────────────────────────────────────────────────
  // As cinco condições em que o scanner erra na mão de quem usa. A chave vai no
  // nome do arquivo e no fotos.json: não renomear depois da primeira foto.
  const SITUACOES = [
    ["normal", "Normal", "Carta inteira entre as duas molduras, boa luz."],
    ["torta", "Torta", "Gire um pouco o celular, como quem fotografa com pressa."],
    ["longe", "De longe", "Afaste: a carta ocupa metade da moldura."],
    ["escuro", "Pouca luz", "Apague a luz ou faça sombra em cima da carta."],
    ["reflexo", "Reflexo", "Deixe a luz bater na carta. Com sleeve fica melhor ainda."]
  ];
  const CHAVES = SITUACOES.map((s) => s[0]);
  // Os seis da Fase 1. Outro jogo pode ser fotografado também; só não entra na
  // conta da meta.
  const ALVO_JOGOS = ["pokemon", "magic", "onepiece", "lorcana", "gundam", "swu"];
  const ALVO_CARTAS = 10;   // cartas DIFERENTES por jogo
  const ALVO_FOTOS = 60;    // total, a régua pra passar pra Fase 2
  const IDIOMAS = [["en", "Inglês"], ["pt", "Português"], ["ja", "Japonês"], ["es", "Espanhol"], ["outro", "Outro"]];

  // ── Contas puras (testadas em tests/scanner-fotos.test.mjs) ──────────────
  // O pedaço do vídeo que a tela mostra (object-fit: cover) e a moldura dentro
  // dele, em px da foto salva. Salvar só o visível guarda o que a pessoa
  // enquadrou, com 60% dos pixels do quadro inteiro num celular em pé. `palco`
  // e `guia` são retângulos da tela ({ left, top, width, height }).
  function recorteVisivel(vw, vh, palco, guia) {
    const escala = Math.max(palco.width / vw, palco.height / vh);
    const sw = Math.min(vw, palco.width / escala);
    const sh = Math.min(vh, palco.height / escala);
    const sx = (vw - sw) / 2, sy = (vh - sh) / 2;
    const px = (v) => Math.round(v / escala);
    return {
      sx, sy, sw, sh,
      guia: guia ? [px(guia.left - palco.left), px(guia.top - palco.top), px(guia.width), px(guia.height)] : null
    };
  }

  // Resumo por jogo: quantas cartas diferentes e quantas fotos.
  function resumo(fotos) {
    const jogos = {};
    fotos.forEach((f) => {
      const j = jogos[f.carta.game] || (jogos[f.carta.game] = { ids: new Set(), fotos: 0 });
      j.ids.add(f.carta.id);
      j.fotos++;
    });
    const linha = (g) => ({ game: g, cartas: jogos[g] ? jogos[g].ids.size : 0, fotos: jogos[g] ? jogos[g].fotos : 0 });
    const extras = Object.keys(jogos).filter((g) => !ALVO_JOGOS.includes(g)).sort();
    return { total: fotos.length, alvo: ALVO_JOGOS.map(linha), extras: extras.map(linha) };
  }

  // A próxima condição que falta pra esta carta (na ordem do roteiro, a partir
  // da atual); null quando as cinco já foram.
  function proximaSituacao(feitas, atual) {
    const i = Math.max(0, CHAVES.indexOf(atual));
    for (let k = 0; k < CHAVES.length; k++) {
      const c = CHAVES[(i + k) % CHAVES.length];
      if (!feitas.includes(c)) return c;
    }
    return null;
  }

  // Nome do arquivo: jogo, carta, condição e hora. Só [a-z0-9_-], porque o id
  // de carta tem barra e ponto em alguns jogos e isso vira pasta dentro do ZIP.
  const limpo = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "x";
  function nomeDoArquivo(f) {
    return `${limpo(f.carta.game)}/${limpo(f.carta.id)}_${limpo(f.situacao)}_${Number(f.quando).toString(36)}.jpg`;
  }

  // ── ZIP ──────────────────────────────────────────────────────────────────
  // Sem compressão (JPEG não encolhe) e sem biblioteca. As fotos entram no Blob
  // final por REFERÊNCIA, então um ZIP de 300 MB não passa pela memória do
  // celular: só os cabeçalhos são bytes daqui. É por isso que o CRC é guardado
  // junto da foto na hora de salvar, e não calculado na hora de baixar.
  const TABELA = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = TABELA[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  // entradas: [{ nome, crc, bytes (tamanho), dado (Blob ou Uint8Array) }].
  // Devolve as partes, na ordem, pra um new Blob(partes).
  function partesDoZip(entradas) {
    const enc = new TextEncoder();
    const partes = [], central = [];
    let pos = 0;
    entradas.forEach((e) => {
      const nome = enc.encode(e.nome);
      // 26 bytes que os dois cabeçalhos repetem: versão, bandeira UTF-8, sem
      // compressão, 01/01/1980 (a hora de verdade está no fotos.json), CRC,
      // tamanhos e o tamanho do nome.
      const comum = new DataView(new ArrayBuffer(26));
      comum.setUint16(0, 20, true);
      comum.setUint16(2, 0x0800, true);
      comum.setUint16(4, 0, true);
      comum.setUint16(6, 0, true);
      comum.setUint16(8, 0x21, true);
      comum.setUint32(10, e.crc, true);
      comum.setUint32(14, e.bytes, true);
      comum.setUint32(18, e.bytes, true);
      comum.setUint16(22, nome.length, true);
      comum.setUint16(24, 0, true);
      const c26 = new Uint8Array(comum.buffer);

      const local = new Uint8Array(30 + nome.length);
      new DataView(local.buffer).setUint32(0, 0x04034b50, true);
      local.set(c26, 4);
      local.set(nome, 30);

      const dir = new Uint8Array(46 + nome.length);
      const d = new DataView(dir.buffer);
      d.setUint32(0, 0x02014b50, true);
      d.setUint16(4, 20, true);
      dir.set(c26, 6);
      d.setUint32(42, pos, true);
      dir.set(nome, 46);

      partes.push(local, e.dado);
      central.push(dir);
      pos += local.length + e.bytes;
    });
    const tamDir = central.reduce((s, c) => s + c.length, 0);
    const fim = new DataView(new ArrayBuffer(22));
    fim.setUint32(0, 0x06054b50, true);
    fim.setUint16(8, entradas.length, true);
    fim.setUint16(10, entradas.length, true);
    fim.setUint32(12, tamDir, true);
    fim.setUint32(16, pos, true);
    return partes.concat(central, [new Uint8Array(fim.buffer)]);
  }

  // O que o script da bancada lê: uma linha por foto, com a resposta certa.
  function manifesto(fotos, aparelho) {
    return {
      versao: 1,
      aparelho: aparelho || "",
      fotos: fotos.map((f) => ({
        arquivo: nomeDoArquivo(f), carta: f.carta, situacao: f.situacao,
        foil: !!f.foil, sleeve: !!f.sleeve, idioma: f.idioma || "", origem: f.origem,
        largura: f.largura, altura: f.altura, guia: f.guia || null,
        quando: new Date(f.quando).toISOString(), bytes: f.bytes
      }))
    };
  }

  window.TCGScannerFotos = {
    SITUACOES, ALVO_JOGOS, ALVO_CARTAS, ALVO_FOTOS,
    recorteVisivel, resumo, proximaSituacao, nomeDoArquivo, crc32, partesDoZip, manifesto
  };

  const shared = window.TCGShared;
  const root = document.getElementById("sfoRoot");
  if (!shared || !root) return;
  const esc = shared.escapeHtml, attr = shared.escapeAttribute;

  const SVG = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    fecha: SVG('<path d="M6 6l12 12M18 6L6 18"/>'),
    luz: SVG('<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>'),
    galeria: SVG('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="M21 16l-5-5-9 9"/>'),
    lixo: SVG('<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>'),
    certo: SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    camera: SVG('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>')
  };

  // ── Banco no aparelho ────────────────────────────────────────────────────
  // Banco próprio, fora do "tcg-collector" dos fichários: apagar um não mexe
  // no outro, e a versão de um não trava a abertura do outro.
  let bancoAberto = null;
  function banco() {
    if (!bancoAberto) {
      bancoAberto = new Promise((ok, erro) => {
        const r = indexedDB.open("sleevu-scanner-fotos", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("fotos", { keyPath: "id", autoIncrement: true });
        r.onsuccess = () => ok(r.result);
        r.onerror = () => erro(r.error);
      });
      bancoAberto.catch(() => { bancoAberto = null; });
    }
    return bancoAberto;
  }
  // Resolve no COMMIT da transação, não no sucesso do pedido: com o disco cheio
  // o pedido dá certo e é a transação que falha — a tela diria "salva" pra uma
  // foto que não existe.
  async function mexe(modo, faz) {
    const db = await banco();
    return new Promise((ok, erro) => {
      const tx = db.transaction("fotos", modo);
      const pedido = faz(tx.objectStore("fotos"));
      tx.oncomplete = () => ok(pedido && pedido.result);
      tx.onerror = tx.onabort = () => erro(tx.error || new Error("banco"));
    });
  }

  const estado = {
    fotos: [],            // tudo o que está no aparelho, da mais velha pra mais nova
    jogo: "all", termo: "", achados: null, buscando: false, semBusca: false,
    carta: null, sleeve: false, foil: false, idioma: "en"
  };
  const urls = new Map(); // id da foto -> object URL da miniatura
  const mini = (f) => {
    if (!urls.has(f.id)) urls.set(f.id, URL.createObjectURL(f.mini));
    return urls.get(f.id);
  };
  const daCarta = (c) => estado.fotos.filter((f) => f.carta.id === c.id && f.carta.game === c.game);
  const nomeJogo = (g) => shared.gameLabel(g);
  const megas = (b) => `${(b / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: b < 1e7 ? 1 : 0 })} MB`;
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

  // ── Tela ─────────────────────────────────────────────────────────────────
  function desenha() {
    root.innerHTML = `
      <section class="sfo-meta" data-sfo-meta aria-label="Quanto falta"></section>
      <section class="sfo-bloco" aria-labelledby="sfoBuscaTit">
        <h2 id="sfoBuscaTit">Qual carta você vai fotografar?</h2>
        <p class="sfo-dica">Escolha a versão exata, a mesma que está na sua mão. É ela que vira a resposta certa do teste.</p>
        <form class="sfo-busca" data-sfo-form role="search">
          <label class="sr-only" for="sfoJogo">Jogo</label>
          <select id="sfoJogo" class="sfo-campo">
            <option value="all">Todos os jogos</option>
            ${shared.GAME_SLUGS.map((g) => `<option value="${attr(g)}">${esc(nomeJogo(g))}</option>`).join("")}
          </select>
          <label class="sr-only" for="sfoTermo">Nome ou número da carta</label>
          <input id="sfoTermo" class="sfo-campo" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Nome ou número da carta">
        </form>
        <div data-sfo-achados aria-live="polite"></div>
      </section>
      <section class="sfo-bloco" data-sfo-fotos aria-label="Fotos neste aparelho"></section>`;
    pintaMeta();
    pintaFotos();
  }

  function pintaMeta() {
    const r = resumo(estado.fotos);
    const linha = (l) => {
      const ok = l.cartas >= ALVO_CARTAS;
      return `<li class="sfo-jogo${ok ? " is-ok" : ""}"><span class="sfo-jogo-nome">${esc(nomeJogo(l.game))}</span>
        <span class="sfo-jogo-num">${ok ? I.certo : ""}${l.cartas} de ${ALVO_CARTAS} cartas</span>
        <progress max="${ALVO_CARTAS}" value="${Math.min(l.cartas, ALVO_CARTAS)}" aria-hidden="true"></progress></li>`;
    };
    const falta = ALVO_FOTOS - r.total;
    root.querySelector("[data-sfo-meta]").innerHTML = `
      <p class="sfo-total"><strong>${r.total}</strong> ${r.total === 1 ? "foto" : "fotos"}. ${falta > 0 ? `Faltam ${falta} para medir o scanner novo.` : "Já dá para medir o scanner novo; mais fotos deixam a medida mais firme."}</p>
      <ul class="sfo-jogos">${r.alvo.map(linha).join("")}</ul>
      ${r.extras.length ? `<p class="sfo-dica">Também tem: ${r.extras.map((l) => `${esc(nomeJogo(l.game))} (${plural(l.cartas, "carta", "cartas")})`).join(", ")}.</p>` : ""}`;
  }

  function pintaAchados() {
    const alvo = root.querySelector("[data-sfo-achados]");
    if (!estado.termo) { alvo.innerHTML = ""; return; }
    if (estado.semBusca) { alvo.innerHTML = `<p class="sfo-aviso">A busca não respondeu. Confira a internet e digite de novo.</p>`; return; }
    if (!estado.achados) { alvo.innerHTML = `<p class="sfo-dica">Buscando…</p>`; return; }
    if (!estado.achados.length) { alvo.innerHTML = `<p class="sfo-dica">Nenhuma carta com “${esc(estado.termo)}”. Tente só o nome, ou o número impresso.</p>`; return; }
    alvo.innerHTML = `<ul class="sfo-lista">${estado.achados.map((c, i) => {
      const n = daCarta(c).length;
      return `<li><button type="button" class="sfo-carta" data-sfo-escolhe="${i}">
        <span class="sfo-carta-img">${c.img ? shared.localizedImg(c.img, { alt: "", loading: "lazy", thumb: true }) : ""}</span>
        <span class="sfo-carta-txt"><strong>${esc(c.nome)}</strong><span>${esc([c.numero, c.set].filter(Boolean).join(" · "))}</span><span>${esc([nomeJogo(c.game), c.raridade].filter(Boolean).join(" · "))}</span></span>
        ${n ? `<span class="sfo-carta-n">${plural(n, "foto", "fotos")}</span>` : ""}</button></li>`;
    }).join("")}</ul>`;
  }

  function pintaFotos() {
    const alvo = root.querySelector("[data-sfo-fotos]");
    const novas = estado.fotos.filter((f) => !f.baixada);
    const bytes = (l) => megas(l.reduce((s, f) => s + f.bytes, 0));
    if (!estado.fotos.length) {
      alvo.innerHTML = `<h2>Fotos neste aparelho</h2><p class="sfo-dica">Nenhuma ainda. Elas ficam só neste navegador até você baixar o ZIP.</p>`;
      return;
    }
    const grupos = new Map();
    estado.fotos.slice().reverse().forEach((f) => {
      const k = `${f.carta.game}|${f.carta.id}`;
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(f);
    });
    alvo.innerHTML = `<h2>Fotos neste aparelho</h2>
      <p class="sfo-dica">Ficam só neste navegador: limpar os dados do site apaga tudo. Baixe o ZIP e passe para o computador.</p>
      <div class="sfo-acoes">
        <button type="button" class="primary" data-sfo-baixa="novas"${novas.length ? "" : " disabled"}>${novas.length ? `Baixar ${plural(novas.length, "foto nova", "fotos novas")} (${bytes(novas)})` : "Tudo já foi baixado"}</button>
        ${novas.length < estado.fotos.length ? `<button type="button" class="secondary" data-sfo-baixa="todas">Baixar todas (${bytes(estado.fotos)})</button>
        <button type="button" class="secondary" data-sfo-limpa>Apagar as já baixadas</button>` : ""}
      </div>
      <ul class="sfo-grupos">${Array.from(grupos.values()).map((fs) => {
        const c = fs[0].carta;
        return `<li class="sfo-grupo"><p class="sfo-grupo-tit"><strong>${esc(c.nome)}</strong> <span>${esc([c.numero, c.set, nomeJogo(c.game)].filter(Boolean).join(" · "))}</span></p>
          <ul class="sfo-minis">${fs.slice().reverse().map((f) => `<li><img src="${attr(mini(f))}" alt="" width="72" height="96" loading="lazy" decoding="async"><span>${esc(nomeSituacao(f.situacao))}</span>
            <button type="button" class="sfo-apaga" data-sfo-apaga="${f.id}" aria-label="Apagar a foto ${attr(nomeSituacao(f.situacao))} de ${attr(c.nome)}">${I.lixo}</button></li>`).join("")}</ul></li>`;
      }).join("")}</ul>`;
  }
  const nomeSituacao = (k) => (SITUACOES.find((s) => s[0] === k) || [k, k])[1];

  // ── Busca ────────────────────────────────────────────────────────────────
  // Direto na borda, com a imagem junto (&img=1): o searchApi do shared não a
  // pede, e sem ver a carta não dá pra separar a normal da arte alternativa.
  let vez = 0;
  async function busca() {
    const n = ++vez;
    const termo = estado.termo;
    estado.semBusca = false;
    estado.achados = null;
    pintaAchados();
    if (!termo) return;
    let lista = null;
    try {
      const r = await fetch(`/api/search?game=${encodeURIComponent(estado.jogo)}&q=${encodeURIComponent(termo)}&limit=40&img=1`);
      const j = r.ok ? await r.json() : null;
      if (j && Array.isArray(j.c)) {
        lista = j.c.map((h) => ({ id: h.i, game: h.g || estado.jogo, nome: h.n || "", set: h.s || "", numero: h.u || "", raridade: /^none$/i.test(h.r || "") ? "" : h.r || "", img: h.m || "" }));
      }
    } catch (e) { /* sem rede: cai no aviso */ }
    if (n !== vez) return; // já digitaram outra coisa
    estado.achados = lista;
    estado.semBusca = !lista;
    pintaAchados();
  }
  const buscaCalma = shared.debounce(busca, 250);

  // ── Guardar ──────────────────────────────────────────────────────────────
  const paraJpeg = (c, q) => new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error("jpeg"))), "image/jpeg", q));
  // Passa SEMPRE pelo canvas, também a da galeria: tira o EXIF, que leva o
  // endereço de GPS de onde a foto foi feita.
  async function guarda(fonte, rec, extra) {
    const c = document.createElement("canvas");
    c.width = Math.round(rec.sw);
    c.height = Math.round(rec.sh);
    c.getContext("2d").drawImage(fonte, rec.sx, rec.sy, rec.sw, rec.sh, 0, 0, c.width, c.height);
    const m = document.createElement("canvas");
    m.width = 144;
    m.height = 192;
    const k = Math.max(m.width / c.width, m.height / c.height);
    m.getContext("2d").drawImage(c, (m.width - c.width * k) / 2, (m.height - c.height * k) / 2, c.width * k, c.height * k);
    const [blob, miniBlob] = await Promise.all([paraJpeg(c, 0.9), paraJpeg(m, 0.75)]);
    const f = Object.assign({
      blob, mini: miniBlob, bytes: blob.size, crc: crc32(new Uint8Array(await blob.arrayBuffer())),
      largura: c.width, altura: c.height, guia: rec.guia || null, quando: Date.now(), baixada: false,
      carta: estado.carta, sleeve: estado.sleeve, foil: estado.foil, idioma: estado.idioma
    }, extra);
    f.id = await mexe("readwrite", (s) => s.add(f));
    estado.fotos.push(f);
    return f;
  }
  async function apaga(ids) {
    await mexe("readwrite", (s) => { ids.forEach((id) => s.delete(id)); });
    ids.forEach((id) => { if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); } });
    estado.fotos = estado.fotos.filter((f) => !ids.includes(f.id));
  }

  async function baixa(quais) {
    const lista = estado.fotos.filter((f) => quais === "todas" || !f.baixada);
    if (!lista.length) return;
    const json = new TextEncoder().encode(JSON.stringify(manifesto(lista, navigator.userAgent), null, 1));
    const entradas = [{ nome: "fotos.json", crc: crc32(json), bytes: json.length, dado: json }]
      .concat(lista.map((f) => ({ nome: nomeDoArquivo(f), crc: f.crc, bytes: f.bytes, dado: f.blob })));
    const url = URL.createObjectURL(new Blob(partesDoZip(entradas), { type: "application/zip" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `scanner-fotos-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-")}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // O navegador lê o Blob DEPOIS do clique: soltar a URL na hora cancelava o
    // download grande no celular.
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
    lista.forEach((f) => { f.baixada = true; });
    await mexe("readwrite", (s) => { lista.forEach((f) => s.put(f)); });
    pintaFotos();
  }

  // ── Câmera ───────────────────────────────────────────────────────────────
  // Mesma moldura e mesmo pedido de resolução do scanner (src/scan.js): a foto
  // do teste tem que ser a que o scanner receberia.
  function abreCamera(carta) {
    estado.carta = carta;
    estado.foil = false; // é da carta; a sleeve e o idioma costumam se repetir
    let stream = null, video = null, ocupado = false, ultima = null, tirou = false;
    let situacao = proximaSituacao(daCarta(carta).map((f) => f.situacao), "normal") || "normal";
    const antes = document.activeElement;

    const cx = document.createElement("div");
    cx.className = "sfo-cam";
    cx.setAttribute("role", "dialog");
    cx.setAttribute("aria-modal", "true");
    cx.setAttribute("aria-label", `Fotografar ${carta.nome}`);
    cx.innerHTML = `
      <video class="sfo-video" playsinline muted></video>
      <div class="sfo-guia" aria-hidden="true"><span></span></div>
      <div class="sfo-cam-topo">
        <button type="button" class="sfo-ico" data-c="fecha" aria-label="Fechar a câmera">${I.fecha}</button>
        <p><strong>${esc(carta.nome)}</strong><span>${esc([carta.numero, carta.set].filter(Boolean).join(" · "))}</span></p>
        <button type="button" class="sfo-ico" data-c="luz" aria-label="Lanterna" aria-pressed="false" hidden>${I.luz}</button>
      </div>
      <p class="sfo-cam-falha" data-c-falha hidden></p>
      <div class="sfo-cam-base">
        <p class="sfo-cam-dica" data-c-dica aria-live="polite"></p>
        <div class="sfo-cam-sits" role="group" aria-label="Condição da foto"></div>
        <div class="sfo-cam-tiro">
          <label class="sfo-ico sfo-arquivo" title="Usar uma foto da galeria">${I.galeria}<span class="sr-only">Usar uma foto da galeria</span><input type="file" accept="image/*" data-c-arquivo></label>
          <button type="button" class="sfo-disparo" data-c="tira" aria-label="Tirar a foto" disabled></button>
          <button type="button" class="sfo-ico sfo-desfaz" data-c="desfaz" aria-label="Apagar a última foto" hidden></button>
        </div>
        <div class="sfo-cam-opc">
          <button type="button" class="sfo-op" data-c="sleeve" aria-pressed="false">Com sleeve</button>
          <button type="button" class="sfo-op" data-c="foil" aria-pressed="false">Foil</button>
          <label class="sr-only" for="sfoIdioma">Idioma da carta</label>
          <select id="sfoIdioma" class="sfo-op">${IDIOMAS.map(([k, n]) => `<option value="${k}"${k === estado.idioma ? " selected" : ""}>${n}</option>`).join("")}</select>
        </div>
      </div>`;
    document.body.appendChild(cx);
    document.documentElement.classList.add("sfo-travado");
    video = cx.querySelector("video");
    const $ = (s) => cx.querySelector(s);
    const guia = $(".sfo-guia"), tira = $('[data-c="tira"]'), dica = $("[data-c-dica]");

    function pinta(msg) {
      const feitas = daCarta(carta).map((f) => f.situacao);
      $(".sfo-cam-sits").innerHTML = SITUACOES.map(([k, n]) => `<button type="button" class="sfo-op" data-sit="${k}" aria-pressed="${k === situacao}">${feitas.includes(k) ? I.certo : ""}${n}</button>`).join("");
      const atual = $('[data-sit][aria-pressed="true"]');
      // Só a fileira de botões anda; o scrollIntoView mexeria na página atrás.
      if (atual) { const f = atual.parentElement; f.scrollLeft = atual.offsetLeft - (f.clientWidth - atual.offsetWidth) / 2; }
      $('[data-c="sleeve"]').setAttribute("aria-pressed", String(estado.sleeve));
      $('[data-c="foil"]').setAttribute("aria-pressed", String(estado.foil));
      dica.textContent = msg || SITUACOES.find((s) => s[0] === situacao)[2];
      const d = $('[data-c="desfaz"]');
      d.hidden = !ultima;
      d.innerHTML = ultima ? `<img src="${attr(mini(ultima))}" alt="">${I.lixo}` : "";
    }
    function falhou(texto) {
      const p = $("[data-c-falha]");
      p.hidden = false;
      p.textContent = `${texto} Dá para usar uma foto da galeria pelo botão embaixo à esquerda.`;
      guia.hidden = true;
      tira.disabled = true;
    }
    function fecha() {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      document.removeEventListener("keydown", tecla);
      document.documentElement.classList.remove("sfo-travado");
      cx.remove();
      const campo = document.getElementById("sfoTermo");
      // Fotografou: o próximo passo é outra carta, então a busca já volta
      // vazia. Só abriu e fechou (carta errada): a lista continua ali.
      if (tirou) { vez++; estado.termo = ""; estado.achados = null; if (campo) campo.value = ""; }
      pintaMeta();
      pintaAchados();
      pintaFotos();
      if (antes && antes.isConnected) antes.focus(); else if (campo) campo.focus({ preventScroll: true });
    }
    function tecla(e) {
      if (e.key === "Escape") { fecha(); return; }
      if (e.key !== "Tab") return;
      // O foco não sai pra página que ficou atrás.
      const f = Array.from(cx.querySelectorAll("button, select, input")).filter((x) => !x.disabled && x.offsetParent !== null);
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    }

    async function salva(fonte, rec, origem) {
      if (ocupado) return;
      ocupado = true;
      tira.disabled = true;
      let msg = "";
      try {
        ultima = await guarda(fonte, rec, { situacao, origem });
        tirou = true;
        const feita = nomeSituacao(situacao);
        const prox = proximaSituacao(daCarta(carta).map((f) => f.situacao), situacao);
        if (prox) { situacao = prox; msg = `${feita} salva. Agora: ${SITUACOES.find((s) => s[0] === prox)[2]}`; }
        else msg = "As cinco estão salvas. Feche para escolher a próxima carta.";
      } catch (e) {
        msg = /quota/i.test(`${e && e.name} ${e && e.message}`)
          ? "Sem espaço no aparelho: a foto não foi salva. Baixe o ZIP e apague as já baixadas."
          : "A foto não foi salva. Tente de novo.";
      }
      ocupado = false;
      tira.disabled = !stream;
      pinta(msg);
    }

    cx.addEventListener("click", async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.sit) { situacao = b.dataset.sit; pinta(); return; }
      const c = b.dataset.c;
      if (c === "fecha") fecha();
      else if (c === "tira" && video.videoWidth) {
        salva(video, recorteVisivel(video.videoWidth, video.videoHeight, video.getBoundingClientRect(), guia.getBoundingClientRect()), "camera");
      } else if (c === "sleeve" || c === "foil") { estado[c] = !estado[c]; pinta(); }
      else if (c === "desfaz" && ultima && !ocupado) {
        const f = ultima;
        ultima = null;
        try { await apaga([f.id]); situacao = f.situacao; pinta("Foto apagada. Tire de novo."); }
        catch (err) { ultima = f; pinta("Não consegui apagar. Tente de novo."); }
      } else if (c === "luz" && stream) {
        const liga = b.getAttribute("aria-pressed") !== "true";
        try {
          await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: liga }] });
          b.setAttribute("aria-pressed", String(liga));
        } catch (err) { /* o aparelho recusou */ }
      }
    });
    cx.querySelector("#sfoIdioma").addEventListener("change", (e) => { estado.idioma = e.target.value; });
    $("[data-c-arquivo]").addEventListener("change", async (e) => {
      const arq = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!arq) return;
      let bmp;
      try { bmp = await createImageBitmap(arq, { imageOrientation: "from-image" }); }
      catch (err) { pinta("Não consegui abrir essa imagem."); return; }
      await salva(bmp, { sx: 0, sy: 0, sw: bmp.width, sh: bmp.height, guia: null }, "galeria");
      bmp.close();
    });
    document.addEventListener("keydown", tecla);
    pinta();
    $('[data-c="fecha"]').focus();

    (async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { falhou("Este navegador não abre a câmera."); return; }
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2880 } }
        });
        // Fechou enquanto o navegador perguntava: solta a câmera na hora.
        if (!cx.isConnected) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
      } catch (e) {
        if (cx.isConnected) falhou(/NotAllowed|Security/.test((e && e.name) || "") ? "A câmera está bloqueada para este site." : "Não consegui abrir a câmera.");
        return;
      }
      video.srcObject = stream;
      try {
        const t = stream.getVideoTracks()[0];
        const caps = t.getCapabilities ? t.getCapabilities() : {};
        if (caps.focusMode && caps.focusMode.includes("continuous")) await t.applyConstraints({ advanced: [{ focusMode: "continuous" }] });
        if (caps.torch) $('[data-c="luz"]').hidden = false;
      } catch (e) { /* sem controle de foco ou lanterna */ }
      try { await video.play(); } catch (e) { /* o muted + playsinline já deixa tocar */ }
      if (!cx.isConnected) return;
      tira.disabled = ocupado;
    })();
  }

  // ── Eventos da página ────────────────────────────────────────────────────
  function liga() {
    root.addEventListener("submit", (e) => { if (e.target.matches("[data-sfo-form]")) { e.preventDefault(); busca(); } });
    root.addEventListener("input", (e) => {
      if (e.target.id === "sfoTermo") { estado.termo = e.target.value.trim(); buscaCalma(); }
    });
    root.addEventListener("change", (e) => {
      if (e.target.id === "sfoJogo") { estado.jogo = e.target.value; busca(); }
    });
    root.addEventListener("click", async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      try {
        if (b.dataset.sfoEscolhe) abreCamera(estado.achados[Number(b.dataset.sfoEscolhe)]);
        else if (b.dataset.sfoBaixa) await baixa(b.dataset.sfoBaixa);
        else if (b.dataset.sfoApaga) {
          if (!window.confirm("Apagar esta foto?")) return;
          await apaga([Number(b.dataset.sfoApaga)]);
          pintaMeta(); pintaAchados(); pintaFotos();
        } else if (b.hasAttribute("data-sfo-limpa")) {
          const ids = estado.fotos.filter((f) => f.baixada).map((f) => f.id);
          if (!window.confirm(`Apagar ${plural(ids.length, "foto", "fotos")} deste aparelho? Confira antes se o ZIP está no computador.`)) return;
          await apaga(ids);
          pintaMeta(); pintaAchados(); pintaFotos();
        }
      } catch (err) {
        shared.toastSimples ? shared.toastSimples("Não deu certo. Tente de novo.") : window.alert("Não deu certo. Tente de novo.");
      }
    });
  }

  // ── Porta ────────────────────────────────────────────────────────────────
  // Pergunta ao banco se a conta é admin (admin_notas: a mais leve das RPCs do
  // painel) e guarda o sim no aparelho: longe do Wi-Fi ou com o banco frio, a
  // tela de tirar foto não pode ficar esperando o Postgres.
  async function entra() {
    const s = shared.getSession && shared.getSession();
    const chave = s && s.user ? `tcg-scanner-fotos-ok-${s.user.id}` : "";
    let guardado = false;
    try { guardado = !!chave && localStorage.getItem(chave) === "1"; } catch (e) { /* sem storage: pergunta */ }
    if (!guardado) {
      const r = await shared.adminChamada("admin_notas", {});
      if (r.code === "sessao" || r.st === 401) return barra(`Entre com a conta de admin para continuar. <a href="/login" data-sfo-entrar>Entrar</a>`);
      if (!(r.st >= 200 && r.st < 300)) return barra(`Não consegui conferir a sua conta agora. <button type="button" class="chip" data-sfo-denovo>Tentar de novo</button>`);
      if (!r.v) return barra("Esta tela é só da conta de admin.");
      try { localStorage.setItem(chave, "1"); } catch (e) { /* pergunta de novo na próxima */ }
    }
    try { estado.fotos = await mexe("readonly", (st) => st.getAll()); }
    catch (e) { return barra("Este navegador não deixou guardar fotos (janela anônima?). Abra numa janela normal."); }
    // Pede pro navegador não descartar as fotos quando faltar espaço.
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* cortesia */ }
    desenha();
    liga();
  }
  function barra(html) {
    root.innerHTML = `<p class="empty-state">${html}</p>`;
    const de = root.querySelector("[data-sfo-denovo]");
    if (de) de.addEventListener("click", () => { root.innerHTML = `<p class="empty-state">Carregando…</p>`; entra(); });
    const en = root.querySelector("[data-sfo-entrar]");
    if (en) en.addEventListener("click", () => { try { localStorage.setItem("tcg-login-return", "/scanner-fotos"); } catch (e) { /* volta pro início */ } });
  }
  entra();
})();
