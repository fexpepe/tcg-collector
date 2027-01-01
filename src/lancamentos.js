// Calendário de lançamentos (lancamentos.html). Lê UM arquivo pequeno gerado no
// build — data/releases.generated.json, do scripts/build-releases.mjs — em vez
// dos 13 manifests, que somam megabytes pra desenhar ~40 linhas. O mesmo passo
// publica o lancamentos.ics, então a página e o calendário assinado nunca
// divergem.
//
// A data já existia em `release` na entrada de cada set do manifest: nenhuma
// fonte nova, nenhuma chamada externa.
//
// Redesenho de 2026-12-09:
//  - Duas abas, "Em breve" (de hoje pra frente, do mais perto ao mais longe)
//    e "Já saíram" (os últimos 45 dias, do mais recente ao mais antigo). Era
//    uma lista só a partir de 45 dias atrás, e a página "Próximos lançamentos"
//    abria com dois meses de "já saiu" — 70 dos 86 sets no ar naquele dia.
//  - Agenda por DIA: a data aparece uma vez, à esquerda, com a contagem
//    ("em 2 dias"), e os sets do dia empilhados ao lado. Em 07/12 eram nove
//    linhas seguidas de Yu-Gi-Oh! com a mesma data e o mesmo selo.
//  - O logo do JOGO em cada linha (o mapa vem no próprio JSON, ver
//    scripts/lib/logos-dos-jogos.mjs): numa lista de 24 jogos ele diz de quem
//    é a data mais rápido que o nome. Com um jogo escolhido no filtro, a
//    coluna some — seria o mesmo logo em toda linha.
//  - O filtro de jogo virou <select>: 24 chips quebravam em três linhas.
//
// Passe visual de 2026-12-23 (a tela entrou no menu "Mais"):
//  - Cada DIA é um bolso, e os bolsos se encaixam lado a lado: quase todo dia
//    de "Em breve" tem um set só, e a agenda de uma linha por dia deixava
//    três quartos da largura vazios. Dia com três sets ou mais ocupa a linha.
//  - O nome do jogo voltou pro texto, ao lado do logo: a 70 px de largura o
//    logo do Flesh and Blood ou do Weiß Schwarz é um borrão.
//  - Set que não saiu diz "24 cartas até agora": o número é o que a fonte já
//    listou, e "24 cartas" parecia o tamanho do set.
(function () {
  const shared = window.TCGShared;
  if (!shared) return;
  const lista = document.getElementById("relList");
  if (!lista) return;
  const { t, tn, escapeHtml, escapeAttribute } = shared;
  const abas = document.getElementById("relTabs");
  const filtro = document.getElementById("relGame");

  // <regras> (tests/lancamentos.test.mjs)
  // Dias de CALENDÁRIO entre duas datas ISO, não horas: "falta 1 dia" tem que
  // valer pra amanhã de manhã e pra amanhã à noite igual.
  function diasEntre(deISO, ateISO) {
    const utc = (iso) => Date.UTC(...iso.split("-").map((n, i) => (i === 1 ? +n - 1 : +n)));
    return Math.round((utc(ateISO) - utc(deISO)) / 86400000);
  }
  // Separa a janela do JSON nas duas abas. Hoje conta como "em breve": é o
  // dia do lançamento, não algo que já passou. Reordena no cliente porque o
  // arquivo sai uma vez por deploy, e o set de ontem tem que mudar de aba
  // sozinho no dia seguinte.
  function separa(sets, hojeISO) {
    const breve = sets.filter((s) => s.d >= hojeISO).sort((a, b) => a.d.localeCompare(b.d));
    const saiu = sets.filter((s) => s.d < hojeISO).sort((a, b) => b.d.localeCompare(a.d));
    return { breve, saiu };
  }
  // Mês → dias → sets, na ordem em que a lista já vem.
  function agrupa(sets) {
    const meses = [];
    sets.forEach((s) => {
      const mes = s.d.slice(0, 7);
      let m = meses[meses.length - 1];
      if (!m || m.mes !== mes) { m = { mes, dias: [] }; meses.push(m); }
      let dia = m.dias[m.dias.length - 1];
      if (!dia || dia.d !== s.d) { dia = { d: s.d, sets: [] }; m.dias.push(dia); }
      dia.sets.push(s);
    });
    return meses;
  }
  // O mapa vem do JSON do catálogo, inclusive de cópias offline anteriores
  // à troca de URL dos logos no hash-assets.mjs. Use a mesma chave que o hub
  // para evitar que o logo antecipe um CSS antigo pelo cabeçalho Link.
  function logoDoCalendario(url) {
    return /^assets\/games\/[\w-]+\.webp$/.test(url) ? url + "?v=2" : url;
  }
  // </regras>

  let porAba = { breve: [], saiu: [] };
  let logos = {};
  let jogo = "";
  let aba = "breve";

  const hojeISO = () => {
    // Data LOCAL da pessoa (o toISOString daria a de Greenwich: às 22h em
    // São Paulo o calendário já pularia pro dia seguinte).
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  function selo(iso) {
    const d = diasEntre(hojeISO(), iso);
    if (d === 0) return { txt: t("rel.today"), cls: " is-today" };
    if (d === 1) return { txt: t("rel.tomorrow"), cls: " is-soon" };
    if (d > 1) return { txt: t("rel.inDays", { n: d }), cls: d <= 14 ? " is-soon" : "" };
    if (d === -1) return { txt: t("rel.yesterday"), cls: "" };
    return { txt: t("rel.daysAgo", { n: -d }), cls: "" };
  }

  // Nome no idioma da pessoa quando a fonte tem; senão o que veio.
  function nomeDo(s) {
    const lang = shared.getLanguage ? shared.getLanguage() : "en";
    return (s.nomes && (s.nomes[lang] || s.nomes.en)) || s.n || s.id;
  }

  const data = (iso, opts) => new Date(iso + "T12:00:00Z").toLocaleDateString(shared.getLocale(), { ...opts, timeZone: "UTC" });
  function mesDe(ym) {
    const txt = data(ym + "-15", { month: "long", year: "numeric" });
    return txt.charAt(0).toUpperCase() + txt.slice(1);
  }

  function pintaAbas() {
    if (!abas) return;
    abas.querySelectorAll("[data-rel-tab]").forEach((b) => {
      const k = b.dataset.relTab;
      b.setAttribute("aria-pressed", String(k === aba));
      const n = porAba[k].filter((s) => !jogo || s.g === jogo).length;
      const alvo = b.querySelector(".rel-tab-n");
      if (alvo) alvo.textContent = String(n);
    });
  }

  // As opções são os jogos com set na aba aberta (com a contagem), mais o
  // escolhido mesmo que ali ele tenha zero — senão a escolha sumiria ao
  // trocar de aba.
  function pintaFiltro() {
    if (!filtro) return;
    const conta = {};
    porAba[aba].forEach((s) => { conta[s.g] = (conta[s.g] || 0) + 1; });
    const jogos = shared.GAME_SLUGS.filter((g) => conta[g] || g === jogo);
    const opcao = (valor, rotulo) => `<option value="${escapeAttribute(valor)}"${valor === jogo ? " selected" : ""}>${escapeHtml(rotulo)}</option>`;
    filtro.innerHTML = opcao("", t("rel.allGames")) + jogos.map((g) => opcao(g, `${shared.gameLabel(g)} (${conta[g] || 0})`)).join("");
  }

  function vazio() {
    let msg;
    if (aba === "breve") msg = t(jogo ? "rel.emptyGame" : "rel.empty");
    else msg = t(jogo ? "rel.emptyOutGame" : "rel.empty");
    const ver = aba === "breve" && porAba.saiu.some((s) => !jogo || s.g === jogo)
      ? ` <button type="button" class="rel-ver-saiu" data-rel-tab="saiu">${escapeHtml(t("rel.seeOut"))}</button>`
      : "";
    return `<p class="empty-state">${escapeHtml(msg)}${ver}</p>`;
  }

  function linhaDoSet(s) {
    const nome = nomeDo(s);
    // Link pro set: o detalhe já sabe abrir por nome+setId+jogo. Set que ainda
    // não saiu costuma não ter carta no catálogo, e a própria página de
    // detalhe trata isso (mensagem + busca) desde o P8.
    const href = shared.detailUrl("set", nome, "", s.g, { setId: s.id });
    const logo = logoDoCalendario(logos[s.g]);
    // Com um jogo escolhido no filtro, nem logo nem nome: o select já diz.
    const comLogo = logo && !jogo;
    const cartas = s.total ? tn(aba === "breve" ? "rel.soFar" : "rel.cards", s.total, { n: s.total.toLocaleString(shared.getLocale()) }) : "";
    const meta = [jogo ? "" : shared.gameLabel(s.g), cartas].filter(Boolean).join(" · ");
    // alt vazio: o nome do jogo está escrito logo ao lado.
    return `<li><a class="rel-row" href="${escapeAttribute(href)}">
      ${comLogo ? `<span class="rel-logo"><img src="${escapeAttribute(logo)}" alt="" loading="lazy" decoding="async"></span>` : ""}
      <span class="rel-info">
        <strong class="rel-name">${escapeHtml(nome)}</strong>
        ${meta ? `<span class="rel-meta">${escapeHtml(meta)}</span>` : ""}
      </span>
    </a></li>`;
  }

  function pinta() {
    pintaAbas();
    pintaFiltro();
    const visiveis = porAba[aba].filter((s) => !jogo || s.g === jogo);
    lista.classList.toggle("is-one-game", !!jogo);
    if (!visiveis.length) { lista.innerHTML = vazio(); return; }
    const partes = [];
    agrupa(visiveis).forEach((m) => {
      const n = m.dias.reduce((soma, dia) => soma + dia.sets.length, 0);
      partes.push(`<h2 class="rel-month">${escapeHtml(mesDe(m.mes))} <span class="rel-month-n">${escapeHtml(tn("hub.sets", n, { n }))}</span></h2>`);
      m.dias.forEach((dia) => {
        const sl = selo(dia.d);
        // Filhos DIRETOS da lista (sem embrulhar o mês): o src/ads.js mede e
        // insere a faixa entre os filhos de #relList.
        partes.push(`<div class="rel-day${sl.cls}${dia.sets.length > 2 ? " is-cheio" : ""}">
          <p class="rel-when">
            <span class="rel-dnum">${escapeHtml(data(dia.d, { day: "numeric" }))}</span>
            <span class="rel-dwk">${escapeHtml(data(dia.d, { weekday: "short" }).replace(/\.$/, ""))}</span>
            <span class="rel-badge">${escapeHtml(sl.txt)}</span>
          </p>
          <ul class="rel-sets">${dia.sets.map(linhaDoSet).join("")}</ul>
        </div>`);
      });
    });
    lista.innerHTML = partes.join("");
  }

  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-rel-tab]");
    if (!b || (abas && !abas.contains(b) && !lista.contains(b))) return;
    if (b.dataset.relTab === aba) return;
    aba = b.dataset.relTab;
    pinta();
  });
  if (filtro) {
    filtro.addEventListener("change", () => {
      jogo = filtro.value;
      pinta();
    });
  }

  fetch("data/releases.generated.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .then((dados) => {
      // Sem os jogos do controle dos pais (src/escondidos.js), quando ligado:
      // a contagem das abas e o filtro saem certos.
      porAba = separa(((dados && dados.sets) || []).filter((s) => !window.TCGEscondidos?.fora(s.g)), hojeISO());
      logos = (dados && dados.logos) || {};
      // Sem nada marcado pela frente, a página abre direto nos que saíram.
      // "#saiu" é o "Todos os lançamentos" da /home (2026-12-29).
      if ((!porAba.breve.length || location.hash === "#saiu") && porAba.saiu.length) aba = "saiu";
      pinta();
    })
    .catch(() => { lista.innerHTML = `<p class="empty-state">${escapeHtml(t("rel.empty"))}</p>`; });
})();
