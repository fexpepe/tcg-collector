// Busca do celular (search.html, 2026-12-09): o que mora debaixo do campo
// quando ele está vazio. Era meia tela vazia abaixo do convite e do botão do
// scanner — justamente na 2ª aba da tabbar, a tela que mais se abre sem saber
// o que procurar. Agora, com o campo vazio:
//  - Buscas recentes: as últimas buscas FEITAS (Enter, toque num resultado ou
//    o ?q= da barra do cabeçalho), só neste aparelho. Tocar refaz a busca.
//    A chave começa com tcg-, então o "apagar conta e dados" leva junto.
//  - Mais vistas: o MESMO ranking anônimo do Explorar (card_views), lido do
//    mesmo lugar — o ranking em tcg-explore-top-v1 e as cartas na cópia
//    "explorar" do src/colecao-guardada.js. Quem abriu uma das duas telas
//    abre a outra já pintada, e as duas fazem o mesmo pedido à borda (a regra
//    da cópia: tela que divide o nome pede a mesma coisa).
//  - Sets novos: o data/releases.generated.json da página de Lançamentos
//    (alguns KB), os que já saíram, um por jogo.
// Some enquanto há texto no campo. Quem decide é a própria paleta (ela
// esconde o .cmdk-intro ao digitar); aqui só se acompanha esse estado.
//
// Fica FORA do shared.js: só esta página desenha isto, e o núcleo está no teto
// de peso (scripts/check-size.mjs).
(function () {
  const shared = window.TCGShared;
  const pagina = document.getElementById("searchPage");
  const vitrine = document.getElementById("buscaVitrine");
  if (!shared || !pagina || !vitrine) return;
  const { t, tn, escapeHtml, escapeAttribute } = shared;

  const RECENTES = "tcg-busca-recentes-v1";
  const TOP_GUARDADO = "tcg-explore-top-v1"; // o do src/explore.js
  const TOP_VALE_MS = 30 * 60 * 1000;        // idem

  // <regras>
  // Busca nova entra no topo; a mesma busca com outra caixa ou acento não
  // duplica (fica a grafia mais nova). Seis cabem em duas linhas de chips.
  function guardaRecente(lista, q, normaliza) {
    const termo = String(q || "").trim().slice(0, 60);
    if (termo.length < 2) return lista;
    const chave = normaliza(termo);
    return [termo].concat((lista || []).filter((x) => normaliza(x) !== chave)).slice(0, 6);
  }

  // Sets que já saíram, do mais novo pro mais velho, UM por jogo (a tela é de
  // todos os jogos; seis sets do Yu-Gi-Oh! do mesmo dia não dizem nada).
  // Promo de juiz/torneio e caixinha de poucas cartas ficam de fora: a fonte
  // data esses pacotes como lançamento, mas ninguém abre a Busca pra eles.
  // Se o filtro deixar quase nada, vale tudo o que já saiu.
  function escolheSets(sets, hoje, max) {
    const saiu = (sets || []).filter((s) => s && s.d && s.d <= hoje)
      .sort((a, b) => b.d.localeCompare(a.d) || (b.total || 0) - (a.total || 0));
    const fortes = saiu.filter((s) => (s.total || 0) >= 50 && !/\b(promo|promos|promotion|promotional|judge|prize)\b/i.test(s.n || ""));
    const base = fortes.length >= 3 ? fortes : saiu;
    const jogos = new Set();
    const out = [];
    for (const s of base) {
      if (jogos.has(s.g)) continue;
      jogos.add(s.g);
      out.push(s);
      if (out.length === max) break;
    }
    return out;
  }

  // Das 30 mais vistas (já em ordem de views), no máximo duas por jogo: a
  // fileira é curta e a Busca é de todos os jogos.
  function variado(pares, max) {
    const porJogo = {};
    return pares.filter((p) => {
      porJogo[p.card.game] = (porJogo[p.card.game] || 0) + 1;
      return porJogo[p.card.game] <= 2;
    }).slice(0, max);
  }
  // </regras>

  // A MESMA conta do src/explore.js (o tests/busca-vitrine.test.mjs confere
  // que os dois blocos são iguais): as duas telas gravam o ranking na mesma
  // chave, e um ranking calculado de outro jeito pintaria o Explorar errado.
  // <escolhe-top>
  function escolheTop(linhas, games) {
    const porJogo = {}, tops = [];
    const emOrdem = (linhas || []).filter((x) => x && x.views >= 2 && games.indexOf(x.game) >= 0)
      .sort((a, b) => b.views - a.views);
    for (const x of emOrdem) {
      porJogo[x.game] = (porJogo[x.game] || 0) + 1;
      if (porJogo[x.game] > 6) continue;
      tops.push({ id: x.card_id, views: x.views, game: x.game });
      if (tops.length === 30) break;
    }
    return tops;
  }
  // </escolhe-top>

  const normaliza = (s) => (shared.normalize ? shared.normalize(s) : String(s).toLowerCase());
  const lerJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem storage: some na próxima */ } };
  const ICONE_RELOGIO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const SETA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

  // ── Buscas recentes ──────────────────────────────────────────────────────
  // Mora DENTRO do painel da paleta, logo abaixo dos chips: é o atalho mais
  // provável de quem abre a Busca, e acima do convite ele fica à mão sem
  // rolar. A paleta pode remontar o painel (innerHTML); o observador de baixo
  // põe o bloco de volta.
  const recentesEl = document.createElement("div");
  recentesEl.className = "bsc-bloco bsc-recentes";
  recentesEl.hidden = true;
  let recentes = (lerJSON(RECENTES) || []).filter((x) => typeof x === "string");

  function pintaRecentes() {
    if (!recentes.length) { recentesEl.innerHTML = ""; recentesEl.dataset.vazio = "1"; return; }
    delete recentesEl.dataset.vazio;
    recentesEl.innerHTML = `<div class="bsc-cab">
        <h2 class="bsc-tit">${escapeHtml(t("busca.recent"))}</h2>
        <button type="button" class="bsc-acao" data-bsc-limpar aria-label="${escapeAttribute(t("busca.clearAria"))}">${escapeHtml(t("busca.clear"))}</button>
      </div>
      <ul class="bsc-chips">${recentes.map((q) => `<li><button type="button" class="bsc-chip" data-bsc-q="${escapeAttribute(q)}">${ICONE_RELOGIO}<span>${escapeHtml(q)}</span></button></li>`).join("")}</ul>`;
  }

  function guarda(q) {
    const nova = guardaRecente(recentes, q, normaliza);
    if (nova === recentes) return;
    recentes = nova;
    gravar(RECENTES, recentes);
    pintaRecentes();
  }

  recentesEl.addEventListener("click", (e) => {
    if (e.target.closest("[data-bsc-limpar]")) {
      recentes = [];
      try { localStorage.removeItem(RECENTES); } catch (err) { /* ignora */ }
      pintaRecentes();
      acompanha();
      return;
    }
    const chip = e.target.closest("[data-bsc-q]");
    const input = pagina.querySelector(".cmdk-input");
    if (!chip || !input) return;
    // Mesmo caminho de quem digita: o "input" da paleta faz a busca. Sem
    // focar o campo: no celular o teclado subiria por cima dos resultados.
    input.value = chip.dataset.bscQ;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

  // Busca FEITA = Enter no campo, toque num resultado (ou no "+" de
  // adicionar). Fase de captura: o toque no resultado navega na hora.
  const termoAtual = () => (pagina.querySelector(".cmdk-input") || {}).value || "";
  pagina.addEventListener("click", (e) => {
    if (e.target.closest("[data-cmdk-i], [data-cmdk-add]")) guarda(termoAtual());
  }, true);
  pagina.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.closest(".cmdk-input")) guarda(termoAtual());
  }, true);
  const q0 = new URLSearchParams(window.location.search).get("q");
  if (q0) guarda(q0);

  // Campo vazio = vitrine à mostra. A paleta esconde o .cmdk-intro quando há
  // texto; os blocos daqui seguem o mesmo estado.
  function acompanha() {
    const painel = pagina.querySelector(".cmdk-panel");
    const intro = pagina.querySelector(".cmdk-intro");
    if (!painel || !intro) return;
    const resultados = painel.querySelector(".cmdk-results");
    if (recentesEl.parentNode !== painel && resultados) painel.insertBefore(recentesEl, resultados);
    const vazio = !intro.hidden;
    // Só grava quando MUDA: regravar o mesmo `hidden` ainda gera registro no
    // observador, que chamaria esta função de novo — laço sem fim.
    const mostra = (el, sim) => { if (el.hidden === sim) el.hidden = !sim; };
    mostra(recentesEl, vazio && !recentesEl.dataset.vazio);
    mostra(vitrine, vazio && !!vitrine.querySelector(".bsc-bloco:not([hidden])"));
  }
  new MutationObserver(acompanha).observe(pagina, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  pintaRecentes();
  acompanha();

  // ── Mais vistas ──────────────────────────────────────────────────────────
  const vistasEl = vitrine.querySelector("[data-bsc-vistas]");
  function linkDaCarta(card) {
    // O mesmo endereço do href da grade (linkDaCarta do shared.js, que não é
    // exportado): a página pública da carta pelo id.
    const u = (window.SLEEVU || {}).urlDoSet;
    const base = card.set && u && u(card.game, card.setId);
    return base ? `${base}/_id/${encodeURIComponent(card.id)}?setName=${encodeURIComponent(card.set)}`
      : `/${shared.detailUrl("set", card.set, "", card.game, { card: card.id, setId: card.setId })}`;
  }
  function pintaVistas(catalog, tops) {
    const byId = new Map(((catalog && catalog.cards) || []).map((c) => [c.id, c]));
    const pares = [];
    for (const { id } of tops) {
      const card = byId.get(id);
      if (card) pares.push({ card });
    }
    const lista = variado(pares, 12);
    if (lista.length < 4 || !vistasEl) return;
    vistasEl.querySelector(".bsc-trilho").innerHTML = lista.map(({ card }) => {
      const src = shared.cardImageSources(card);
      const img = shared.localizedImg(src.url, { alt: "", fallback: src.fallback, loading: "lazy", thumb: true });
      return `<li><a class="bsc-carta" href="${escapeAttribute(linkDaCarta(card))}">
          <span class="bsc-carta-img">${img}</span>
          <span class="bsc-carta-nome">${escapeHtml(card.name)}</span>
          <span class="bsc-carta-jogo">${escapeHtml(shared.gameLabel(card.game))}</span>
        </a></li>`;
    }).join("");
    vistasEl.hidden = false;
    acompanha();
  }
  function carregaCartas(tops, games) {
    const idsByGame = {};
    games.forEach((g) => { idsByGame[g] = tops.filter((x) => x.game === g).map((x) => x.id); });
    const pinta = (catalog, repetido) => { if (!repetido) pintaVistas(catalog, tops); };
    if (window.TCGGuardada) return window.TCGGuardada.carrega(idsByGame, "explorar", pinta, Promise.resolve()).catch(() => {});
    return shared.loadOwnedFast(idsByGame).then((c) => pinta(c, false)).catch(() => {});
  }
  (async function maisVistas() {
    if (!vistasEl || !shared.fetchTopViewed || !shared.loadOwnedFast) return;
    // Sem os jogos do controle dos pais: o ranking guardado pode ser de antes.
    const games = shared.GAME_SLUGS.filter((g) => !window.TCGEscondidos?.fora(g));
    const guardado = lerJSON(TOP_GUARDADO);
    const valido = guardado && Array.isArray(guardado.tops) && guardado.tops.length >= 4 ? guardado : null;
    if (valido) carregaCartas(valido.tops.filter((x) => x && games.indexOf(x.game) >= 0), games);
    // Ranking vencido: o novo fica guardado pra PRÓXIMA abertura (como no
    // Explorar: trocar as cartas debaixo do dedo seria pior).
    if (valido && Date.now() - valido.t <= TOP_VALE_MS) return;
    try {
      const tops = escolheTop(await shared.fetchTopViewed("", 200), games);
      if (tops.length < 4) return;
      gravar(TOP_GUARDADO, { t: Date.now(), tops });
      if (!valido) carregaCartas(tops, games);
    } catch (e) { /* bloco opcional */ }
  })();

  // ── Sets novos ───────────────────────────────────────────────────────────
  const setsEl = vitrine.querySelector("[data-bsc-sets]");
  function nomeDo(s) {
    const lang = shared.getLanguage ? shared.getLanguage() : "en";
    return (s.nomes && (s.nomes[lang] || s.nomes.en)) || s.n || s.id;
  }
  if (setsEl) {
    fetch("data/releases.generated.json", { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : null))
      .then((dados) => {
        const aVista = ((dados && dados.sets) || []).filter((s) => !window.TCGEscondidos?.fora(s.g)); // controle dos pais
        const sets = escolheSets(aVista, new Date().toISOString().slice(0, 10), 6);
        if (!sets.length) return;
        setsEl.querySelector(".bsc-sets").innerHTML = sets.map((s) => {
          const nome = nomeDo(s);
          const dia = new Date(s.d + "T12:00:00Z").toLocaleDateString(shared.getLocale(), { day: "numeric", month: "short", timeZone: "UTC" });
          const cartas = s.total ? `<span>${escapeHtml(tn("rel.cards", s.total, { n: s.total.toLocaleString(shared.getLocale()) }))}</span>` : "";
          return `<li><a class="bsc-set" href="${escapeAttribute(shared.detailUrl("set", nome, "", s.g, { setId: s.id }))}">
              <span class="bsc-set-info">
                <strong class="bsc-set-nome">${escapeHtml(nome)}</strong>
                <span class="bsc-set-meta">${shared.gameTagHtml(s.g, "bsc-tag")}${cartas}</span>
              </span>
              <span class="bsc-set-dia">${escapeHtml(dia)}</span>
              ${SETA}
            </a></li>`;
        }).join("");
        setsEl.hidden = false;
        acompanha();
      })
      .catch(() => { /* bloco opcional */ });
  }
})();
