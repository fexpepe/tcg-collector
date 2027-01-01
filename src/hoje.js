// "Hoje no Sleevu" (home.html, 2026-12-29): a home de quem já usa o site. Quem
// chega de fora com conta, entra ou abre o app cai aqui; a landing (/) segue
// sendo a de quem não conhece o Sleevu, e a do clique no logo.
//
// Duas fontes:
//   - data/hoje.generated.json (scripts/build-hoje.mjs, a cada deploy): mercado
//     do dia, sets, novidades e o jogo do acervo. É igual pra todo mundo, e a
//     página inteira pinta com esse arquivo só;
//   - o que é da pessoa (os jogos dela, o valor da coleção) sai do aparelho, e
//     as cartas dela da mesma cópia que a Coleção e o Hub usam
//     (src/colecao-guardada.js).
// As mais vistas da semana e os posts vêm do Supabase, lidos como visitante.
//
// Nada roda sozinho nem troca depois de pintado: o banner não gira, e bloco sem
// o que mostrar some em vez de ficar vazio.
(function () {
  "use strict";
  const shared = window.TCGShared;
  const pagina = document.getElementById("hoje");
  if (!shared || !pagina) return;
  const { t, tn, escapeHtml, escapeAttribute } = shared;
  const $ = (id) => document.getElementById(id);
  const fora = (jogo) => !!window.TCGEscondidos?.fora(jogo); // controle dos pais
  const lang = shared.getLanguage();
  const locale = shared.getLocale();

  // <regras> (tests/hoje.test.mjs)
  const DIA = 86400000;
  const diasAte = (hoje, d) => Math.round((Date.parse(d) - Date.parse(hoje)) / DIA);
  const porData = (a, b) => a.d.localeCompare(b.d) || (b.total || 0) - (a.total || 0);

  // Cinco linhas por lado. Num jogo só, as cinco maiores dele. Em "todos", uma de
  // cada jogo antes de repetir, e no máximo duas por jogo: num dia de reajuste de
  // um jogo as cinco seriam dele. Os itens já vêm do maior pro menor.
  function escolheMercado(itens, jogo, max = 5) {
    if (jogo) return itens.filter((x) => x.g === jogo).slice(0, max);
    const quantas = {};
    return itens.map((x) => ({ x, vez: (quantas[x.g] = (quantas[x.g] || 0) + 1) })).filter((o) => o.vez <= 2)
      .sort((a, b) => a.vez - b.vez).slice(0, max).map((o) => o.x)
      .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  }

  // Quem tem coleção escolhe primeiro: os jogos dela entram antes dos outros,
  // sem tirar ninguém da lista quando eles não enchem o bloco.
  const meusPrimeiro = (sets, meus) => sets.filter((s) => meus.includes(s.g)).concat(sets.filter((s) => !meus.includes(s.g)));

  // "Em breve": o deck pronto e o pacotinho que acompanham um set grande (mesmo
  // jogo, a menos de dez dias) não repetem o lançamento dele.
  function proximos(sets, hoje, meus, max = 6) {
    const fica = [];
    sets.filter((s) => s.d > hoje).sort((a, b) => (b.total || 0) - (a.total || 0)).forEach((s) => {
      if (!fica.some((o) => o.g === s.g && Math.abs(diasAte(o.d, s.d)) < 10)) fica.push(s);
    });
    return meusPrimeiro(fica.sort(porData), meus).slice(0, max).sort(porData);
  }

  // "Acabaram de sair": um por jogo, do mais novo pro mais antigo.
  function sairam(sets, hoje, meus, max = 6) {
    const jogos = new Set();
    const um = sets.filter((s) => s.d <= hoje).sort((a, b) => -porData(a, b)).filter((s) => !jogos.has(s.g) && jogos.add(s.g));
    return meusPrimeiro(um, meus).slice(0, max).sort((a, b) => -porData(a, b));
  }

  // O banner grande: o próximo set de um jogo da pessoa (até 60 dias), o que
  // acabou de sair num jogo dela (até 14), o próximo de qualquer jogo, o último
  // que saiu. Só set com as três cartas do leque.
  function setDoBanner(sets, hoje, meus) {
    const comArte = sets.filter((s) => (s.cartas || []).length >= 3);
    const vem = proximos(comArte, hoje, [], Infinity);
    const saiu = sairam(comArte, hoje, [], Infinity);
    return vem.find((s) => meus.includes(s.g) && diasAte(hoje, s.d) <= 60)
      || saiu.find((s) => meus.includes(s.g) && diasAte(s.d, hoje) <= 14)
      || vem[0] || saiu[0] || null;
  }

  // Oito mais vistas, no máximo duas por jogo.
  function variado(tops, max = 8) {
    const quantas = {};
    return tops.filter((x) => (quantas[x.game] = (quantas[x.game] || 0) + 1) <= 2).slice(0, max);
  }

  // O jogo do acervo do dia da pessoa. Escondido pelo controle dos pais, o do dia
  // seguinte; arquivo velho (sem o dia dela), o último que houver.
  function doAcervo(lista, hoje, esconde) {
    const visiveis = lista.filter((x) => !esconde(x.g));
    return visiveis.find((x) => x.dia >= hoje) || visiveis[visiveis.length - 1] || null;
  }

  // O código na frente do nome ("EB06: Extra Booster East Blue") já aparece na
  // página do set; no banner e nas listas ele só empurra o nome.
  const semCodigo = (nome) => String(nome || "").replace(/^[A-Z]{1,4}-?\d{1,3}:\s+(?=\S)/, "");
  // </regras>

  // Logos que continuam legíveis em branco sobre a arte escura do banner (os
  // outros viram uma mancha: conferidos um a um em 29/12/2026). Jogo fora da
  // lista entra pelo nome.
  const LOGO_EM_BRANCO = ["magic", "onepiece", "unionarena", "digimon", "ikorr", "hololive", "swu", "riftbound", "godzilla", "grandarchive", "palworld", "cyberpunk", "dbs"];

  // Dia da PESSOA (o toISOString daria o de Greenwich: às 22h em São Paulo a
  // página já estaria em amanhã).
  const agora = new Date();
  const hoje = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-${String(agora.getDate()).padStart(2, "0")}`;
  const data = (iso, opts) => new Date(iso.slice(0, 10) + "T12:00:00Z").toLocaleDateString(locale, { ...opts, timeZone: "UTC" });
  const longa = (iso) => data(iso, { day: "numeric", month: "long" });
  const curta = (iso) => data(iso, { day: "numeric", month: "short" });
  const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const dinheiro = (v) => shared.formatMoney(shared.getCurrency(), v);
  const pct = (v) => `${v < 0 ? "−" : "+"}${Math.abs(v).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  const noIdioma = (o) => (o && (o[lang] || o.en || o.pt)) || "";
  const nomeDo = (s) => semCodigo((s.nomes && (s.nomes[lang] || s.nomes.en)) || s.n || s.id);
  const SETA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  // O endereço dos Lançamentos: a borda manda pro /games/<jogo>/<set>. (O urlDoSet
  // do game.js, apesar do nome, devolve a página do JOGO.) O nome vai inteiro, como
  // está no catálogo: sem o código na frente, a borda não acha os do One Piece.
  const linkDoSet = (s) => `/${shared.detailUrl("set", s.n, "", s.g, { setId: s.id })}`;
  // A página pública da carta pelo id (a mesma conta do src/busca.js).
  function linkDaCarta(jogo, setId, set, id) {
    const base = set && (window.SLEEVU || {}).urlDoSet?.(jogo, setId);
    return base ? `${base}/_id/${encodeURIComponent(id)}?setName=${encodeURIComponent(set)}`
      : `/${shared.detailUrl("set", set, "", jogo, { card: id, setId })}`;
  }
  const carta = (url, className, sizes, alt = "", loading = "lazy") => shared.localizedImg(url, { alt, className: `hj-c ${className}`, thumb: true, sizes, loading });
  // Três cartas em leque; no HTML, a ordem é a de empilhar (as de trás primeiro).
  function leque(cartas, sizes, loading) {
    const uma = (i, lado) => (cartas[i] ? carta(cartas[i].img || cartas[i], lado, sizes, "", loading) : "");
    return `<span class="hj-leque" aria-hidden="true">${uma(1, "is-esq")}${uma(2, "is-dir")}${uma(0, "is-frente")}</span>`;
  }
  const fundo = (url) => `<span class="hj-fundo" aria-hidden="true">${shared.localizedImg(url, { thumb: true, sizes: "300px" })}</span>`;
  const pronto = (el) => { el.removeAttribute("aria-busy"); };
  const some = (el) => { el.hidden = true; pronto(el); };

  // Carta deitada (as de máquina da Bandai, alguns tipos do Magic): só dá pra
  // saber quando a imagem chega. Na miniatura ela aparece inteira em vez de
  // cortada, no leque ela gira, e o grupo só deita quando todas são deitadas.
  // `load` não borbulha: captura.
  pagina.addEventListener("load", (e) => {
    const img = e.target;
    if (!img.classList || !img.classList.contains("hj-c") || !(img.naturalWidth > img.naturalHeight)) return;
    img.classList.add("is-deitada");
    const grupo = img.closest(".hj-acervo-cartas, .hj-leque");
    if (grupo && !grupo.querySelector(".hj-c:not(.is-deitada)")) grupo.classList.add("tem-deitada");
  }, true);

  $("hjData").textContent = maiuscula(data(hoje, { weekday: "long", day: "numeric", month: "long" }));

  // ── A pessoa ────────────────────────────────────────────────────────────────
  const logado = !!shared.getSession();
  const stores = shared.createCrossGameStores();
  const idsDela = shared.collectionLoadIds(stores.ownedByGame);
  // Os jogos dela, do que tem mais carta pro que tem menos.
  const meus = Object.keys(idsDela).filter((g) => idsDela[g].length && !fora(g)).sort((a, b) => idsDela[b].length - idsDela[a].length);
  const temColecao = Object.values(idsDela).some((ids) => ids.length);
  document.body.classList.toggle("hj-quieta", !logado || temColecao);
  const emFolga = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 600));

  // ── Faixa da coleção ────────────────────────────────────────────────────────
  // Curta de propósito: a página é sobre o que aconteceu hoje, e o Hub já é a
  // tela do patrimônio. O número pinta na hora com o último guardado no aparelho.
  const faixa = $("hjFaixa");
  function pintaFaixa(valor) {
    const v = valor > 0 ? valor : null;
    const d = v && window.TCGGuardada.variacaoEmDias(v);
    faixa.innerHTML = `<h2>${escapeHtml(t("hoje.colecao"))}</h2>
      <p class="hj-faixa-valor"><strong class="sensitive-value">${v ? escapeHtml(dinheiro(v)) : "—"}</strong>${d
    ? `<span class="${d.dif > 0 ? "is-up" : "is-down"}">${escapeHtml(tn("hoje.emDias", d.dias, { p: pct(d.pct) }))}</span>` : ""}</p>
      <p class="hj-faixa-mudou" id="hjMudou">${escapeHtml(mudou)}</p>
      <a class="hj-mais" href="dashboard"><span>${escapeHtml(t("hoje.abrirHub"))}</span>${SETA}</a>`;
  }
  let mudou = "";
  if (!logado) {
    faixa.className = "hj-faixa is-convite";
    faixa.innerHTML = `<div><h2>${escapeHtml(t("hoje.convite"))}</h2><p>${escapeHtml(t("hoje.conviteSub"))}</p></div>
      <div class="hj-faixa-botoes"><a class="cta" href="login">${escapeHtml(t("hoje.criar"))}</a><a class="cta secondary-cta" href="login">${escapeHtml(t("auth.signIn"))}</a></div>`;
  } else if (!temColecao) {
    faixa.className = "hj-faixa is-convite";
    faixa.innerHTML = `<div><h2>${escapeHtml(t("hoje.vazia"))}</h2><p>${escapeHtml(t("hoje.vaziaSub"))}</p></div>
      <div class="hj-faixa-botoes"><a class="cta" href="search">${escapeHtml(t("hoje.vaziaBotao"))}</a></div>`;
  } else {
    pintaFaixa(shared.portfolioValueTotal());
    emFolga(atualizaColecao);
  }

  // O valor de agora, com as cartas dela, e o ponto do dia no histórico: quem
  // abria o Hub todo dia passou a abrir aqui, e sem isto o gráfico do Portfólio
  // ganharia buracos. A mesma conta e a mesma cópia ("colecao") do Hub.
  function atualizaColecao() {
    const { ownedByGame, cardGameMap, gameOf, owned, prices } = stores;
    const hidrata = (catalogo, repetido) => {
      const vistas = new Set();
      catalogo.cards.forEach((c) => cardGameMap.set(c.id, c.game));
      const minhas = catalogo.cards.filter((c) => !vistas.has(c.id) && vistas.add(c.id)
        && shared.cardVariants(c).some((v) => owned.variantTotal(c.id, v) > 0));
      if (!minhas.length && !shared.gradedCardIds().length) return;
      if (!catalogo.parcial) {
        const porJogo = window.TCGGuardada.valoresPorJogo(minhas, owned, prices, gameOf);
        shared.recordValueSnapshot(Object.fromEntries(porJogo.map((x) => [x.g, { raw: x.raw, graded: x.graded, priced: x.priced, copies: x.copies }])));
      }
      if (!repetido) pintaFaixa(shared.collectionNetWorth(minhas, owned, prices, { gameOf }).total);
    };
    window.TCGGuardada.carrega(shared.collectionLoadIds(ownedByGame), "colecao", hidrata, shared.loadFxRates()).catch(() => { /* fica o número guardado */ });
    // Quantas cartas dela mudaram de preço: o arquivo do dia de cada jogo que ela
    // tem. Quem pediu economia de dados fica sem a frase.
    if (navigator.connection && navigator.connection.saveData) return;
    Promise.all(meus.map((g) => shared.loadPriceDeltas(g).then((d) => [g, d]))).then((lista) => {
      let n = 0, de = "";
      lista.forEach(([g, d]) => {
        if (!d || !d.c) return;
        n += idsDela[g].filter((id) => d.c[id]).length;
        if (d.from > de) de = d.from;
      });
      if (!n) return;
      mudou = tn("hoje.mudaram", n, { n: n.toLocaleString(locale), d: longa(de) });
      const el = $("hjMudou");
      if (el) el.textContent = mudou;
    }).catch(() => { /* frase opcional */ });
  }

  // ── Destaques ───────────────────────────────────────────────────────────────
  const destaques = $("hjDestaques");
  const [b1, b2, b3] = destaques.children;
  const poe = (el, html) => { const novo = document.createElement("template"); novo.innerHTML = html; el.replaceWith(novo.content.firstElementChild); };

  function bannerDoSet(s, logos) {
    const falta = diasAte(hoje, s.d);
    const cartas = (s.total || 0).toLocaleString(locale);
    const quando = falta > 0
      ? `${t("hoje.b.sai", { d: longa(s.d) })} ${s.total ? tn("hoje.b.jaTem", s.total, { n: cartas }) : ""}`
      : falta === 0 ? t("hoje.b.saiHoje") : tn("hoje.b.saiu", s.total || 0, { d: longa(s.d), n: cartas });
    const jogo = shared.gameLabel(s.g);
    const logo = LOGO_EM_BRANCO.includes(s.g) && logos[s.g];
    return `<a class="hj-banner hj-b1" href="${escapeAttribute(linkDoSet(s))}">
        ${fundo(s.cartas[0].img)}
        <span class="hj-b-txt">
          ${logo ? `<img class="hj-b-logo" src="${escapeAttribute(logo)}?v=2" alt="${escapeAttribute(jogo)}" decoding="async">` : `<span class="hj-b-jogo">${escapeHtml(jogo)}</span>`}
          <strong>${escapeHtml(nomeDo(s))}</strong>
          <span class="hj-b-sub">${escapeHtml(quando.trim())}</span>
          <span class="hj-b-ir">${escapeHtml(t("hoje.b.ver"))}${SETA}</span>
        </span>
        ${leque(s.cartas, "(max-width: 860px) 128px, 208px", "")}
      </a>`;
  }
  // Novidade do site: as cartas dela em leque, ou o print da tela.
  function bannerDaNovidade(it, vaga) {
    const texto = `<span class="hj-b-txt"><strong>${escapeHtml(noIdioma(it.h))}</strong><span class="hj-b-sub">${escapeHtml(t("hoje.b.novidade", { d: longa(it.d) }))}</span></span>`;
    const href = escapeAttribute(it.u || "/whats-new");
    if (!it.cards) return `<a class="hj-banner ${vaga} is-foto" href="${href}">${texto}<img class="hj-b-foto" src="${escapeAttribute(it.shot)}" alt="" decoding="async"></a>`;
    return `<a class="hj-banner ${vaga}" href="${href}">${fundo(it.cards[0])}${texto}${leque(it.cards, "(max-width: 860px) 128px, 92px", "")}</a>`;
  }
  const bannerDoPost = (p) => `<a class="hj-banner hj-b3 is-foto" href="${escapeAttribute(p.href)}"><span class="hj-b-txt"><strong>${escapeHtml(p.titulo)}</strong><span class="hj-b-sub">${escapeHtml(t("hoje.b.blog", { d: longa(p.d) }))}</span></span><img class="hj-b-foto is-capa" src="${escapeAttribute(p.capa)}" alt="" decoding="async"></a>`;

  // ── Mercado ─────────────────────────────────────────────────────────────────
  const mercadoEl = $("hjMercado");
  let mercado = { up: [], down: [] };
  const linhaDoMercado = (x) => `<li><a class="hj-linha" href="${escapeAttribute(linkDaCarta(x.g, x.sid, x.s, x.id))}">
      <span class="hj-mini">${carta(x.img, "", "42px")}</span>
      <span class="hj-linha-txt"><strong>${escapeHtml(x.n)}</strong><span>${escapeHtml(shared.dotJoin(shared.gameLabel(x.g), x.s))}</span></span>
      <span class="hj-linha-val"><strong>${escapeHtml(dinheiro(shared.moneyToCurrent(x.v, "USD")))}</strong><span class="hj-pct ${x.pct > 0 ? "is-up" : "is-down"}">${escapeHtml(pct(x.pct))}</span></span>
    </a></li>`;
  function pintaMercado() {
    const jogo = $("hjJogo").value;
    [["up", "hjAltas"], ["down", "hjQuedas"]].forEach(([lado, id]) => {
      const linhas = escolheMercado(mercado[lado], jogo);
      $(id).innerHTML = linhas.map(linhaDoMercado).join("")
        || `<li class="hj-nada">${escapeHtml(t(lado === "up" ? "hoje.semAlta" : "hoje.semQueda"))}</li>`;
    });
  }
  function iniciaMercado(m) {
    const visivel = (x) => !fora(x.g);
    mercado = { up: ((m && m.up) || []).filter(visivel), down: ((m && m.down) || []).filter(visivel) };
    const jogos = [...new Set(mercado.up.concat(mercado.down).map((x) => x.g))];
    // Preço de mais de uma semana não é "hoje": melhor sem o bloco.
    if (!jogos.length || diasAte(m.ate, hoje) > 7) { some(mercadoEl); return; }
    const corte = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(m.corte);
    $("hjMercadoSub").textContent = t("hoje.mercadoSub", { v: corte, de: curta(m.de), ate: curta(m.ate) });
    // Os jogos da pessoa primeiro no filtro, os outros em ordem alfabética.
    const nome = (g) => shared.gameLabel(g);
    const ordem = meus.filter((g) => jogos.includes(g)).concat(jogos.filter((g) => !meus.includes(g)).sort((a, b) => nome(a).localeCompare(nome(b))));
    $("hjJogo").insertAdjacentHTML("beforeend", ordem.map((g) => `<option value="${escapeAttribute(g)}">${escapeHtml(nome(g))}</option>`).join(""));
    $("hjJogo").addEventListener("change", pintaMercado);
    mercadoEl.querySelector(".hj-abas").addEventListener("click", (e) => {
      const b = e.target.closest("[data-hj-lado]");
      if (!b) return;
      mercadoEl.dataset.lado = b.dataset.hjLado;
      mercadoEl.querySelectorAll("[data-hj-lado]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    });
    pintaMercado();
    pronto(mercadoEl);
    // A cotação do dólar pode chegar depois do arquivo.
    document.addEventListener("sleevu:fx-updated", pintaMercado);
  }

  // ── Em breve e Acabaram de sair ─────────────────────────────────────────────
  function pintaSets(sets) {
    const vem = proximos(sets, hoje, meus);
    if (!vem.length) some($("hjBreve"));
    $("hjBreveLista").innerHTML = vem.map((s) => `<li><a class="hj-linha" href="${escapeAttribute(linkDoSet(s))}">
        <time class="hj-dia" datetime="${s.d}"><strong>${escapeHtml(data(s.d, { day: "numeric" }))}</strong><span>${escapeHtml(data(s.d, { month: "short" }).replace(".", ""))}</span></time>
        <span class="hj-linha-txt"><strong>${escapeHtml(nomeDo(s))}</strong><span>${escapeHtml(shared.gameLabel(s.g))}</span></span>
      </a></li>`).join("");
    pronto($("hjBreve"));
    const novos = sairam(sets, hoje, meus);
    if (novos.length < 2) some($("hjSets"));
    $("hjSetsLista").innerHTML = novos.map((s) => `<li><a class="hj-set" href="${escapeAttribute(linkDoSet(s))}">
        <span class="hj-set-arte">${leque(s.cartas, "76px", "lazy")}</span>
        <span class="hj-set-txt"><strong>${escapeHtml(nomeDo(s))}</strong><span class="hj-set-jogo">${escapeHtml(shared.gameLabel(s.g))}</span><span>${escapeHtml(shared.dotJoin(curta(s.d), s.total ? tn("rel.cards", s.total, { n: s.total.toLocaleString(locale) }) : ""))}</span></span>
      </a></li>`).join("");
    pronto($("hjSets"));
  }

  // ── Novo no Sleevu ──────────────────────────────────────────────────────────
  // Não marca as novidades como vistas: isso é de quem abriu a página delas, e é
  // o que mantém a bolinha do menu acesa.
  function pintaNovidades(lista) {
    const comArte = lista.filter((x) => x.cards || x.shot).slice(0, 3);
    const linhas = lista.filter((x) => !comArte.includes(x)).slice(0, 4);
    if (!comArte.length) { some($("hjNovo")); return; }
    $("hjNovoCartoes").innerHTML = comArte.map((x) => `<li><a class="hj-nota" href="${escapeAttribute(x.u || "/whats-new")}">
        <span class="hj-nota-arte">${x.cards ? fundo(x.cards[0]) + leque(x.cards, "104px", "lazy") : `<img src="${escapeAttribute(x.shot)}" width="960" height="540" alt="" loading="lazy" decoding="async">`}</span>
        <strong>${escapeHtml(noIdioma(x.h))}</strong><time datetime="${x.d}">${escapeHtml(longa(x.d))}</time>
      </a></li>`).join("");
    $("hjNovoLinhas").innerHTML = linhas.map((x) => `<li><a href="${escapeAttribute(x.u || "/whats-new")}"><strong>${escapeHtml(noIdioma(x.h))}</strong><time datetime="${x.d}">${escapeHtml(longa(x.d))}</time></a></li>`).join("");
    pronto($("hjNovo"));
  }

  // ── Do acervo ───────────────────────────────────────────────────────────────
  function pintaAcervo(lista) {
    const x = doAcervo(lista, hoje, fora);
    const el = $("hjAcervo");
    if (!x || !x.cartas.length) { some(el); return; }
    const anos = x.de && x.ate && x.de !== x.ate ? t("hoje.acervoAnos", { de: x.de, ate: x.ate }) : x.de || "";
    el.innerHTML = `<a class="hj-acervo-link" href="/games/${escapeAttribute(x.url)}">
        ${fundo(x.cartas[0].img)}
        <span class="hj-acervo-txt">
          <strong>${escapeHtml(t("hoje.acervo", { nome: x.n + (anos ? `, ${anos}` : "") }))}</strong>
          <span>${escapeHtml(noIdioma(x.r))}</span>
          <span class="hj-acervo-ir">${escapeHtml(t("hoje.conhecer"))}${SETA}</span>
        </span>
        <span class="hj-acervo-cartas" aria-hidden="true">${x.cartas.slice(0, 2).map((c) => carta(c.img, "", "190px")).join("")}</span>
      </a>`;
    pronto(el);
  }

  // ── Leituras públicas do Supabase ───────────────────────────────────────────
  // Sem o token de quem entrou: a página mostra o que qualquer visitante vê (com
  // o token, um editor do blog receberia rascunho). Os mesmos do shared.js, que
  // não os exporta (tests/hoje.test.mjs confere).
  const SUPABASE_URL = "https://dlnalopazitfdgnmdguu.supabase.co";
  const SUPABASE_KEY = "sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL";
  const doBanco = (caminho, corpo) => fetch(SUPABASE_URL + caminho, {
    signal: AbortSignal.timeout?.(6000), // o terceiro banner espera pelo post
    method: corpo ? "POST" : "GET", headers: { apikey: SUPABASE_KEY, ...(corpo ? { "Content-Type": "application/json" } : {}) }, body: corpo && JSON.stringify(corpo)
  }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));

  // ── Do blog ─────────────────────────────────────────────────────────────────
  // O post na língua de quem lê, quando existe a versão (a mesma regra do
  // versao() do src/blog-render.js, que são 40 KB só pra isto).
  function noMeuIdioma(p) {
    const v = p.lang !== lang && p.versoes && p.versoes[lang];
    return { d: p.published_at, capa: p.cover_url, titulo: (v && v.title) || p.title, href: v ? `/blog/${lang}/${p.slug}` : `/blog/${p.slug}` };
  }
  const posts = doBanco("/rest/v1/posts?select=slug,title,cover_url,lang,published_at,versoes&status=eq.published&order=published_at.desc&limit=3")
    .then((lista) => lista.filter((p) => p.slug && p.title && p.published_at).map(noMeuIdioma))
    .catch(() => []);
  posts.then((lista) => {
    if (!lista.length) { some($("hjBlog")); return; }
    $("hjBlogLista").innerHTML = lista.slice(0, 2).map((p) => `<li><a class="hj-post" href="${escapeAttribute(p.href)}">
        ${p.capa ? `<img src="${escapeAttribute(p.capa)}" alt="" width="1600" height="900" loading="lazy" decoding="async">` : ""}
        <span><strong>${escapeHtml(p.titulo)}</strong><time datetime="${p.d.slice(0, 10)}">${escapeHtml(longa(p.d))}</time></span>
      </a></li>`).join("");
    pronto($("hjBlog"));
  });

  // ── Mais vistas da semana ───────────────────────────────────────────────────
  const vistasEl = $("hjVistas");
  const TOP_GUARDADO = "tcg-hoje-top-v1";
  const TOP_VALE_MS = 30 * 60 * 1000;
  function pintaVistas(catalogo, tops) {
    const porId = new Map(catalogo.cards.map((c) => [`${c.game}|${c.id}`, c]));
    const comCarta = tops.filter((x) => { const c = porId.get(`${x.game}|${x.id}`); return c && shared.cardImageSources(c).url; });
    const lista = variado(comCarta);
    if (lista.length < 4) { if (!catalogo.guardado) some(vistasEl); return; }
    $("hjVistasLista").innerHTML = lista.map((x, i) => {
      const c = porId.get(`${x.game}|${x.id}`);
      const img = shared.cardImageSources(c);
      const v = shared.cardValue(c, shared.defaultVariant(c), stores.prices).value;
      return `<li><a class="hj-vista" href="${escapeAttribute(linkDaCarta(c.game, c.setId, c.set, c.id))}">
          <span class="hj-vista-img">${shared.localizedImg(img.url, { alt: "", fallback: img.fallback, className: "hj-c", thumb: true, sizes: "(max-width: 860px) 126px, 160px", loading: "lazy" })}</span>
          <span class="hj-vista-txt"><span class="hj-pos" aria-hidden="true">${i + 1}</span><span><strong>${escapeHtml(c.name)}</strong><span>${escapeHtml(shared.dotJoin(shared.gameLabel(c.game), c.set))}</span>${v > 0 ? `<span class="hj-preco">${escapeHtml(dinheiro(v))}</span>` : ""}</span></span>
        </a></li>`;
    }).join("");
    pronto(vistasEl);
  }
  async function maisVistas() {
    let guardado = null;
    try { guardado = JSON.parse(localStorage.getItem(TOP_GUARDADO) || "null"); } catch (e) { /* ignora */ }
    let tops = guardado && Array.isArray(guardado.tops) && Date.now() - guardado.t < TOP_VALE_MS ? guardado.tops : null;
    if (!tops) {
      const enxuga = (linhas) => linhas.filter((x) => shared.GAME_SLUGS.includes(x.game)).map((x) => ({ id: x.card_id, game: x.game }));
      tops = await doBanco("/rest/v1/rpc/cartas_da_semana", { p_dias: 7, p_limite: 60 }).then(enxuga).catch(() => []);
      if (tops.length >= 8) {
        try { localStorage.setItem(TOP_GUARDADO, JSON.stringify({ t: Date.now(), tops })); } catch (e) { /* sem storage: pede de novo */ }
      } else {
        // Semana parada ou o banco sem a função: o ranking de sempre, sem dizer
        // que é da semana.
        tops = enxuga(await shared.fetchTopViewed("", 200));
        $("hjVistasSub").hidden = true;
      }
    }
    // Três por jogo dão folga pra carta sem imagem; a página mostra duas.
    const quantas = {};
    tops = tops.filter((x) => !fora(x.game) && (quantas[x.game] = (quantas[x.game] || 0) + 1) <= 3).slice(0, 24);
    if (tops.length < 4) { some(vistasEl); return; }
    const idsByGame = {};
    tops.forEach((x) => { (idsByGame[x.game] = idsByGame[x.game] || []).push(x.id); });
    window.TCGGuardada.carrega(idsByGame, "hoje", (c, repetido) => { if (!repetido) pintaVistas(c, tops); }, shared.loadFxRates()).catch(() => some(vistasEl));
  }
  // Mora lá embaixo: só pede as cartas quando a pessoa chega perto.
  if ("IntersectionObserver" in window) {
    const olho = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      olho.disconnect();
      maisVistas();
    }, { rootMargin: "600px 0px" });
    olho.observe(vistasEl);
  } else maisVistas();

  // ── O arquivo do dia ────────────────────────────────────────────────────────
  // O service worker responde data/ com a cópia guardada, que aqui é a de ontem;
  // o ?sleevu_retry=1 busca na rede e renova a cópia (recuperaArquivo, no sw.js).
  // Sem rede, serve a guardada, que diz de que dia é o preço.
  const le = (url, op) => fetch(url, op).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    const copia = r.clone();
    return r.json().then((dia) => { guardaCopia(copia); return dia; });
  });
  // Na primeira abertura o service worker ainda está se instalando e não vê este
  // pedido: sem a cópia feita aqui, no cache de dados dele, quem abria o app uma vez
  // e voltava sem rede achava a página vazia (bancada do app, 2026-12-29).
  function guardaCopia(copia) {
    try {
      if (!navigator.serviceWorker || navigator.serviceWorker.controller) return;
      caches.open("tcg-data-v1").then((c) => c.put("/data/hoje.generated.json", copia)).catch(() => {});
    } catch (e) { /* sem Cache Storage: segue sem a cópia */ }
  }
  le("data/hoje.generated.json?sleevu_retry=1", { cache: "no-cache" })
    .catch(() => le("data/hoje.generated.json"))
    .catch(() => null)
    .then(async (dia) => {
      const cambio = shared.loadFxRates();
      const sets = ((dia && dia.sets) || []).filter((s) => !fora(s.g));
      const novidades = (dia && dia.novidades) || [];
      const grande = setDoBanner(sets, hoje, meus);
      if (grande) poe(b1, bannerDoSet(grande, dia.logos || {})); else b1.remove();
      const ilustradas = novidades.filter((x) => x.cards || x.shot);
      const segunda = ilustradas.find((x) => x.cards) || ilustradas[0];
      if (segunda) poe(b2, bannerDaNovidade(segunda, "hj-b2")); else b2.remove();
      pintaSets(sets);
      pintaAcervo((dia && dia.acervo) || []);
      // O terceiro banner é o último post; sem blog, mais uma novidade.
      const post = (await posts).find((p) => p.capa);
      const terceira = !post && ilustradas.find((x) => x !== segunda);
      if (post) poe(b3, bannerDoPost(post)); else if (terceira) poe(b3, bannerDaNovidade(terceira, "hj-b3")); else b3.remove();
      pintaNovidades(novidades.filter((x) => x !== segunda && x !== terceira));
      pronto(destaques);
      if (!destaques.children.length) some(destaques);
      // Sem o arquivo quase tudo some: melhor dizer do que parecer que é só isso.
      if (!dia) destaques.insertAdjacentHTML("beforebegin", `<p class="hj-falhou">${escapeHtml(t("boot.stuck"))} <a href="">${escapeHtml(t("boot.retry"))}</a></p>`);
      await cambio;
      iniciaMercado(dia && dia.mercado);
    });
})();
