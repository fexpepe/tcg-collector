// Novidades (whats-new.html): desenha o data/changelog.json (curado, versionado
// no repo) no idioma da interface. Visitar a página marca tudo como visto (a
// bolinha dos links some, ver shared.js#initNewsBadge).
//
// Redesenho de 2026-12-24 (pedido do Fernando: "algo que as pessoas queiram
// ver"). Era uma lista de parágrafos em bullets, com a data em cima e a direita
// da tela vazia; 69 notas iguais, sem dizer o que era jogo novo e o que era
// ajuste. Agora:
//  - Nota de jogo novo ou de tela nova tem ILUSTRAÇÃO: três cartas do jogo em
//    leque, o print da tela, ou o logo quando não há imagem de carta.
//  - A ilustrada mais nova abre a página; as outras formam a grade do mês, e o
//    que é ajuste vira linha curta embaixo ("Também em novembro").
//  - Abas por tipo, com a escolha no endereço (?type=game).
//  - Cada nota leva pro lugar de que fala (o jogo, a tela).
//
// Campos do JSON: d (data), k (tipo: game, feature, catalog, site), u (link),
// h (título, nos 3 idiomas; obrigatório em texto longo), cards (3 URLs de
// ORIGEM, a da frente primeiro; o espelho entra pelo localizedImg), land (cartas
// deitadas), shot (print em assets/news/), logo, e o texto em pt/en/es. Nota
// nova: escrever tudo isso e acertar a data do data/changelog-ultima.json (o
// tests/changelog-idiomas.test.mjs cobra).
(function () {
  const shared = window.TCGShared;
  const lista = document.getElementById("newsList");
  const abas = document.getElementById("novTabs");
  if (!shared || !lista || !abas) return;
  const { t, tn, escapeHtml, escapeAttribute } = shared;
  const lang = (shared.getLanguage && shared.getLanguage()) || "en";

  // <regras> (tests/novidades.test.mjs)
  const TIPOS = ["game", "feature", "catalog", "site"];
  const LINHAS = 6; // linhas curtas à vista por mês; o resto abre num botão
  const CARTOES = 10; // cartões ilustrados à vista por mês; idem
  // Sobrou um ou dois, mostra logo: um botão no lugar de um cartão não encurta nada.
  const corta = (cartoes) => (cartoes.length > CARTOES + 2 ? [cartoes.slice(0, CARTOES), cartoes.slice(CARTOES)] : [cartoes, []]);
  const temArte = (it) => !!(it.cards || it.shot || it.logo);
  // Do mais novo pro mais antigo. O sort é estável: no mesmo dia vale a ordem do
  // arquivo, que é a do que importa mais.
  // Nota sem tipo conhecido vira "site": o tipo escolhe o ícone e o rótulo, e sem
  // ele a tela escrevia "undefined" por cima do texto (2026-12-28).
  const ordena = (itens) => itens.filter((it) => it && it.d)
    .map((it) => (TIPOS.includes(it.k) ? it : { ...it, k: "site" }))
    .sort((a, b) => b.d.localeCompare(a.d));
  // A que abre a página: a mais nova com carta ou print. Logo sozinho não segura
  // meia tela.
  const destaque = (itens) => itens.find((it) => it.cards || it.shot) || null;
  // A capa conta no total do mês dela, mas não se repete na lista.
  function porMes(itens, capa) {
    const meses = [];
    itens.forEach((it) => {
      const mes = it.d.slice(0, 7);
      let m = meses[meses.length - 1];
      if (!m || m.mes !== mes) { m = { mes, n: 0, cartoes: [], linhas: [] }; meses.push(m); }
      m.n += 1;
      if (it !== capa) (temArte(it) ? m.cartoes : m.linhas).push(it);
    });
    return meses.filter((m) => m.cartoes.length || m.linhas.length);
  }
  // Mesma chave do hub e do calendário (ver logoDoCalendario em lancamentos.js).
  const logoComVersao = (url) => (/^assets\/games\/[\w-]+\.webp$/.test(url) ? url + "?v=2" : url);
  // </regras>

  // Cada nota vem nos três idiomas; o que faltar cai no inglês, depois no
  // português (o tests/changelog-idiomas.test.mjs cobra os três em toda nota).
  const txt = (it) => (it && (it[lang] || it.en || it.pt)) || "";
  const data = (iso, opts) => new Date(iso + "T12:00:00Z").toLocaleDateString(shared.getLocale(), { ...opts, timeZone: "UTC" });
  const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONE = {
    game: svg('<rect x="8" y="3" width="12" height="16" rx="1.5"/><path d="M4 7v12.5A1.5 1.5 0 0 0 5.5 21H15"/>'),
    feature: svg('<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>'),
    catalog: svg('<rect x="3" y="4" width="18" height="5"/><path d="M5 9v11h14V9M10 13.5h4"/>'),
    site: svg('<rect x="3" y="4.5" width="18" height="15" rx="1.5"/><path d="M3 9.5h18"/>')
  };
  const SETA = svg('<path d="M5 12h14M13 6l6 6-6 6"/>');

  let itens = [];
  let vistoAte = "";
  let tipo = "";
  let seq = 0;
  let guardados = {}; // mês → cartões que o botão ainda não mostrou

  const novo = (it) => (vistoAte && it.d > vistoAte ? `<span class="nov-selo">${escapeHtml(t("nov.new"))}</span>` : "");
  const quando = (it, opts) => `<time datetime="${it.d}">${escapeHtml(data(it.d, opts || { day: "numeric", month: "short" }))}</time>`;
  const meta = (it, opts) => `<p class="nov-meta">${ICONE[it.k]}<span>${escapeHtml(t(`nov.one.${it.k}`))}</span>${quando(it, opts)}${novo(it)}</p>`;
  const rotuloDoLink = (it) => t(it.k === "game" || it.k === "catalog" ? "nov.goCards" : "nov.goTry");
  // Um link só por nota, no título, esticado sobre o cartão inteiro (CSS): o
  // leitor de tela ouve o título, e não "Ver as cartas" doze vezes.
  const titulo = (it, texto) => (it.u ? `<a class="nov-abre" href="${escapeAttribute(it.u)}">${escapeHtml(texto)}</a>` : escapeHtml(texto));
  const ir = (it) => (it.u ? `<span class="nov-ir" aria-hidden="true">${escapeHtml(rotuloDoLink(it))}${SETA}</span>` : "");
  // Texto cortado em N linhas (CSS). O botão nasce escondido e só aparece se o
  // corte aconteceu mesmo (mede()).
  function corpo(it) {
    const id = `nov-t${++seq}`;
    const mais = t("nov.more");
    return {
      texto: `<p class="nov-texto" id="${id}">${escapeHtml(txt(it))}</p>`,
      botao: `<button type="button" class="nov-mais" aria-expanded="false" aria-controls="${id}" aria-label="${escapeAttribute(`${mais}: ${txt(it.h)}`)}" hidden>${escapeHtml(mais)}</button>`
    };
  }

  function arte(it, grande) {
    if (it.cards) {
      // A ordem no HTML é a de empilhar: as de trás primeiro. O fundo é a
      // própria carta da frente desfocada, então a cor sai da arte, não do jogo.
      const op = { thumb: true, sizes: grande ? "300px" : "220px", loading: grande ? "" : "lazy" };
      const carta = (i, cls) => (it.cards[i] ? shared.localizedImg(it.cards[i], { ...op, className: `nov-carta ${cls}` }) : "");
      return `<div class="nov-arte${it.land ? " is-deitada" : ""}">${shared.localizedImg(it.cards[0], { ...op, className: "nov-fundo" })}${carta(1, "is-esq")}${carta(2, "is-dir")}${carta(0, "is-frente")}</div>`;
    }
    if (it.shot) return `<div class="nov-arte"><img class="nov-print" src="${escapeAttribute(it.shot)}" width="960" height="540" alt="" decoding="async"${grande ? "" : ' loading="lazy"'}></div>`;
    return `<div class="nov-arte is-logo"><img src="${escapeAttribute(logoComVersao(it.logo))}" alt="" decoding="async" loading="lazy"></div>`;
  }

  function topo(it) {
    const c = corpo(it);
    return `<article class="nov-topo">
        ${arte(it, true)}
        <div class="nov-topo-txt">
          ${meta(it, { day: "numeric", month: "long", year: "numeric" })}
          <h2>${escapeHtml(txt(it.h))}</h2>
          ${c.texto}${c.botao}
          ${it.u ? `<a class="cta nov-cta" href="${escapeAttribute(it.u)}">${escapeHtml(rotuloDoLink(it))}${SETA}</a>` : ""}
        </div>
      </article>`;
  }

  function cartao(it) {
    const c = corpo(it);
    return `<li class="nov-card">
        ${arte(it)}
        <div class="nov-card-txt">
          ${meta(it)}
          <h3>${titulo(it, txt(it.h))}</h3>
          ${c.texto}
          <div class="nov-pe">${ir(it)}${c.botao}</div>
        </div>
      </li>`;
  }

  // Nota de uma linha só não tem título: o próprio texto é a linha.
  function linha(it, i) {
    const c = it.h ? corpo(it) : null;
    return `<li class="nov-linha${it.h ? "" : " is-curta"}"${i >= LINHAS ? " hidden" : ""}>
        ${ICONE[it.k]}
        <h3><span class="sr-only">${escapeHtml(t(`nov.one.${it.k}`))}: </span>${titulo(it, it.h ? txt(it.h) : txt(it))}${novo(it)}</h3>
        ${c ? `<div class="nov-linha-txt">${c.texto}${c.botao}</div>` : ""}
        ${quando(it)}
      </li>`;
  }

  function mes(m) {
    const nome = data(m.mes + "-15", { month: "long" });
    const sobra = m.linhas.length - LINHAS;
    const [cartoes, resto] = corta(m.cartoes);
    if (resto.length) guardados[m.mes] = resto;
    return `<section class="nov-mes">
        <div class="nov-mes-cab"><h2>${escapeHtml(maiuscula(nome))}</h2><p>${m.mes.slice(0, 4)} · ${escapeHtml(tn("nov.count", m.n))}</p></div>
        <div class="nov-mes-itens">
          ${m.cartoes.length ? `<ul class="nov-cards">${cartoes.map(cartao).join("")}</ul>` : ""}
          ${resto.length ? `<button type="button" class="nov-todas is-cartoes" data-nov-mes="${m.mes}">${escapeHtml(tn("nov.showMore", resto.length))}</button>` : ""}
          ${m.linhas.length ? `<div class="nov-bolso">
            ${m.cartoes.length ? `<p class="nov-tambem">${escapeHtml(t("nov.also", { m: nome }))}</p>` : ""}
            <ul>${m.linhas.map(linha).join("")}</ul>
            ${sobra > 0 ? `<button type="button" class="nov-todas">${escapeHtml(tn("nov.showMore", sobra))}</button>` : ""}
          </div>` : ""}
        </div>
      </section>`;
  }

  function pinta() {
    abas.querySelectorAll("[data-nov-tab]").forEach((b) => {
      const k = b.dataset.novTab;
      b.setAttribute("aria-pressed", String(k === tipo));
      b.querySelector(".nov-tab-n").textContent = String(itens.filter((it) => !k || it.k === k).length);
    });
    const vale = itens.filter((it) => !tipo || it.k === tipo);
    const capa = destaque(vale);
    guardados = {};
    lista.innerHTML = (capa ? topo(capa) : "") + porMes(vale, capa).map(mes).join("");
    lista.removeAttribute("aria-busy");
    mede();
    // No celular a fileira rola: sem isto, ?type=site abria com a aba acesa
    // fora da tela. Mexe só no scroll da fileira, nunca no da página.
    const acesa = abas.querySelector('[aria-pressed="true"]');
    abas.scrollLeft = acesa.offsetLeft - (abas.clientWidth - acesa.offsetWidth) / 2;
  }

  // Mostra o "Ler mais" só onde o texto foi mesmo cortado. Lê tudo e depois
  // escreve tudo: misturado, cada botão custaria um recálculo de layout.
  function mede() {
    const pares = [...lista.querySelectorAll(".nov-mais[aria-expanded='false']")].map((b) => {
      const p = document.getElementById(b.getAttribute("aria-controls"));
      return [b, !p || p.scrollHeight <= p.clientHeight + 1];
    });
    pares.forEach(([b, cabe]) => { b.hidden = cabe; });
  }

  lista.addEventListener("click", (e) => {
    const mais = e.target.closest(".nov-mais");
    if (mais) {
      const abre = mais.getAttribute("aria-expanded") !== "true";
      const rotulo = t(abre ? "nov.less" : "nov.more");
      document.getElementById(mais.getAttribute("aria-controls")).classList.toggle("is-aberto", abre);
      mais.setAttribute("aria-expanded", String(abre));
      mais.setAttribute("aria-label", mais.getAttribute("aria-label").replace(mais.textContent, rotulo));
      mais.textContent = rotulo;
      return;
    }
    const todas = e.target.closest(".nov-todas");
    if (!todas) return;
    // Os cartões que faltavam entram numa lista NOVA, embaixo: na mesma, a
    // contagem do CSS mudaria (a 1ª do mês deita conforme quantas são) e o que a
    // pessoa já viu pularia de lugar.
    const resto = guardados[todas.dataset.novMes];
    if (resto) {
      delete guardados[todas.dataset.novMes];
      todas.insertAdjacentHTML("beforebegin", `<ul class="nov-cards">${resto.map(cartao).join("")}</ul>`);
      const h3 = todas.previousElementSibling.querySelector("h3");
      todas.remove();
      mede();
      h3.tabIndex = -1;
      h3.focus({ preventScroll: true });
      return;
    }
    const escondidas = [...todas.parentElement.querySelectorAll(".nov-linha[hidden]")];
    escondidas.forEach((li) => { li.hidden = false; });
    todas.remove();
    mede();
    // O botão sumiu com o foco nele: o teclado segue da 1ª linha que apareceu.
    const alvo = escondidas[0] && escondidas[0].querySelector("h3");
    if (alvo) { alvo.tabIndex = -1; alvo.focus({ preventScroll: true }); }
  });

  abas.addEventListener("click", (e) => {
    const b = e.target.closest("[data-nov-tab]");
    if (!b || !itens.length || b.dataset.novTab === tipo) return;
    tipo = b.dataset.novTab;
    try { history.replaceState(null, "", location.pathname + (tipo ? `?type=${tipo}` : "")); } catch (err) { /* sem histórico: só não guarda a aba */ }
    pinta();
  });

  let quadro = 0;
  window.addEventListener("resize", () => { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(mede); });
  // A Outfit chega depois do primeiro desenho e muda onde o texto quebra.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(mede);

  const pedido = new URLSearchParams(location.search).get("type") || "";
  if (TIPOS.includes(pedido)) tipo = pedido;

  const vazio = () => {
    lista.innerHTML = `<p class="empty-state">${escapeHtml(t("news.empty"))}</p>`;
    lista.removeAttribute("aria-busy");
  };
  // O service worker responde data/ com a cópia guardada e só atualiza por trás:
  // quem já tinha aberto as novidades via a lista da visita ANTERIOR, e depois do
  // redesenho essa lista era a antiga, sem tipo nem ilustração (2026-12-28). O
  // ?sleevu_retry=1 busca na rede e renova a cópia (recuperaArquivo, no sw.js);
  // vale também pro SW velho que a pessoa ainda tem. Sem rede, serve a guardada.
  const le = (url, op) => fetch(url, op).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
  le("data/changelog.json?sleevu_retry=1", { cache: "no-cache" })
    .catch(() => le("data/changelog.json"))
    .then((lidos) => {
      itens = ordena(Array.isArray(lidos) ? lidos : []);
      if (!itens.length) { vazio(); return; }
      // Lê ANTES de gravar: é o que separa as notas novas desta visita. Quem
      // nunca abriu a página não vê selo nenhum (tudo seria "novo").
      try { vistoAte = localStorage.getItem("tcg-news-seen-v1") || ""; } catch (e) { /* ignora */ }
      pinta();
      try { localStorage.setItem("tcg-news-seen-v1", itens[0].d); } catch (e) { /* ignora */ }
      // Se a bolinha dos links já acendeu nesta página, apaga: a pessoa está vendo.
      document.querySelectorAll(".has-news").forEach((el) => el.classList.remove("has-news"));
    })
    .catch(vazio);
})();
