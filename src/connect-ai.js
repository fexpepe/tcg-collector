// /connect-ai: ligar a própria IA à conta (docs/CONECTOR-IA.md). A mesma página
// faz três coisas:
//   - explica como conectar e dá o endereço pra colar na IA;
//   - vira a tela de PERMISSÃO quando a IA manda a pessoa pra cá (o endereço
//     traz client_id, redirect_uri…: é o authorization_endpoint do OAuth);
//   - mostra as IAs ligadas e o que elas mudaram, com desligar e desfazer.
//
// Mudar a coleção e ver quanto a pessoa pagou são permissões à parte, cada uma
// desligada até a pessoa ligar: ao permitir, ou depois, ao lado do nome da IA
// (20261223e e 20261225b).
//
// Quem confere de quem é o pedido é a borda (/oauth/client); a chave nasce no
// banco (ia_autoriza, 20261223d) e nunca passa por aqui: daqui só sai o código
// de uso único, pro endereço que a borda confirmou ser daquela IA.
(() => {
  const shared = window.TCGShared;
  if (!shared) return;
  const { t, escapeHtml: esc, escapeAttribute: escA } = shared;
  const $ = (id) => document.getElementById(id);
  const ORIGEM = window.location.origin;
  const MCP = `${ORIGEM}/mcp`;

  const X = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4 2.8 20h18.4z"/><path d="M12 10v4.5"/><path d="M12 17.4v.1"/></svg>';
  const data = (d) => { try { return new Date(d).toLocaleDateString(shared.getLocale()); } catch (e) { return ""; } };
  const quando = (d) => { try { return new Date(d).toLocaleString(shared.getLocale(), { dateStyle: "short", timeStyle: "short" }); } catch (e) { return ""; } };

  // { ok, v, motivo }. Sem conta, sem rede ou recusado: ok false.
  async function rpc(nome, corpo) {
    try {
      const r = await shared.authedFetch(`/rest/v1/rpc/${nome}`, { method: "POST", body: JSON.stringify(corpo || {}) });
      if (!r) return { ok: false, motivo: "conta" };
      if (r.ok) return { ok: true, v: await r.json() };
      const e = await r.json().catch(() => ({}));
      return { ok: false, motivo: r.status === 401 ? "conta" : String(e.message || "") };
    } catch (e) { return { ok: false, motivo: "" }; }
  }
  function entra() {
    try { localStorage.setItem("tcg-login-return", window.location.pathname + window.location.search); } catch (e) { /* sem storage: volta pro início */ }
    window.location.href = "login";
  }

  // ── O endereço pra copiar ─────────────────────────────────────────────────
  const COMANDO = `claude mcp add --transport http sleevu ${MCP}`;
  if ($("ciaEndereco")) $("ciaEndereco").textContent = MCP;
  if ($("ciaComando")) $("ciaComando").textContent = COMANDO;
  document.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-cia-copia]");
    if (!b) return;
    const ok = await shared.copiaTexto(b.dataset.ciaCopia === "comando" ? COMANDO : MCP);
    if (!ok) return;
    b.textContent = t("cia.copied");
    setTimeout(() => { b.textContent = t("cia.copy"); }, 2000);
  });

  // ── O pedido de uma IA ────────────────────────────────────────────────────
  const caixa = $("ciaPedido");
  const q = new URLSearchParams(window.location.search);
  const pedido = q.has("client_id") || q.has("redirect_uri") || q.has("response_type");
  let ficha = null;

  // Volta pra IA com a resposta. O `iss` diz quem respondeu (RFC 9207).
  function volta(campos) {
    const u = new URL(q.get("redirect_uri"));
    Object.entries(campos).forEach(([k, v]) => u.searchParams.set(k, v));
    if (q.has("state")) u.searchParams.set("state", q.get("state"));
    u.searchParams.set("iss", ORIGEM);
    window.location.href = u.href;
    // Programa instalado abre por fora e a página continua aqui.
    if (ficha.local) caixa.innerHTML = `<p class="cia-recado" role="status">${esc(t("cia.done"))}</p>`;
  }
  // A chavinha liga e desliga. `dados` diz de quem ela é.
  const chavinha = (ligada, rotulo, dados) => `<button type="button" class="cia-chave" role="switch" aria-checked="${ligada}" aria-label="${escA(rotulo)}" ${dados}><span></span></button>`;
  // As permissões à parte. `p` é o nome no banco: a coluna que o ia_painel devolve
  // e, com "p_" na frente, o argumento do ia_autoriza e do ia_permite.
  const PERMISSOES = [
    { p: "colecao", escopo: "collection:write", nome: "cia.collection", dica: "cia.collectionHint", aria: "cia.collectionAria" },
    { p: "custo", escopo: "costs:write", nome: "cia.cost", dica: "cia.costHint", aria: "cia.costAria" }
  ];
  const linhaDaPermissao = (x, ligada, rotulo, dados) => `<div class="cia-extra">
        <div class="cia-texto"><strong>${esc(t(x.nome))}</strong><span>${esc(t(x.dica))}</span></div>
        ${chavinha(ligada, rotulo, dados)}
      </div>`;
  // Só oferece se a IA não pediu menos que isso.
  const oferecidas = PERMISSOES.filter((x) => !q.has("scope") || q.get("scope").split(" ").includes(x.escopo));
  const ligadas = { colecao: false, custo: false };
  const recado = (chave, botao) => {
    caixa.innerHTML = `<p class="cia-recado" role="status">${esc(t(chave))}</p>${botao || ""}`;
  };

  function desenhaPedido(erro) {
    const sessao = shared.getSession();
    const alerta = ficha.conhecido ? "" : `<p class="cia-aviso">${X}<span>${esc(t(ficha.local ? "cia.unknownLocal" : "cia.unknown"))}</span></p>`;
    caixa.innerHTML = `<h2 class="cia-pergunta" id="ciaPergunta" tabindex="-1">${esc(t("cia.ask", { nome: ficha.nome }))}</h2>
      <dl class="cia-ficha">
        <div><dt>${esc(t(ficha.local ? "cia.goesLocal" : "cia.goes"))}</dt><dd>${esc(ficha.destino)}</dd></div>
        ${sessao ? `<div><dt>${esc(t("cia.account"))}</dt><dd>${esc((sessao.user && sessao.user.email) || "")}</dd></div>` : ""}
      </dl>
      ${alerta}
      ${erro ? `<p class="cia-erro" role="alert">${esc(t(erro))}</p>` : ""}
      ${sessao ? "" : `<p>${esc(t("cia.signInAsk"))}</p>`}
      ${sessao ? oferecidas.map((x) => linhaDaPermissao(x, ligadas[x.p], t(x.nome), `data-cia-extra="${x.p}"`)).join("") : ""}
      <div class="cia-botoes">
        ${sessao ? `<button type="button" class="primary" data-cia-permite>${esc(t("cia.allow"))}</button>` : `<button type="button" class="primary" data-cia-entra>${esc(t("cia.signIn"))}</button>`}
        <button type="button" class="secondary" data-cia-nega>${esc(t("cia.deny"))}</button>
      </div>
      ${sessao ? `<p class="cia-miudo">${esc(t("cia.revokeHint"))}</p>` : ""}`;
  }

  async function abrePedido() {
    // Pedindo permissão, o passo a passo de como conectar só atrapalha: fica a
    // pergunta e o que a IA pode e não pode.
    document.querySelectorAll("[data-cia-guia]").forEach((e) => { e.hidden = true; });
    caixa.hidden = false;
    recado("cia.checking");
    const recurso = (q.get("resource") || MCP).replace(/\/$/, "");
    if (q.get("response_type") !== "code" || q.get("code_challenge_method") !== "S256"
      || !/^[A-Za-z0-9_-]{43}$/.test(q.get("code_challenge") || "") || recurso !== MCP) { recado("cia.bad"); return; }
    let r;
    try { r = await fetch(`/oauth/client?${new URLSearchParams({ client_id: q.get("client_id") || "", redirect_uri: q.get("redirect_uri") || "" })}`); } catch (e) { r = null; }
    if (r && r.status === 400) { recado("cia.bad"); return; }
    ficha = r && r.ok ? await r.json().catch(() => null) : null;
    if (!ficha) { recado("cia.fail", `<div class="cia-botoes"><button type="button" class="secondary" data-cia-denovo>${esc(t("cia.retry"))}</button></div>`); return; }
    desenhaPedido();
  }

  if (caixa) caixa.addEventListener("click", async (ev) => {
    if (ev.target.closest("[data-cia-entra]")) { entra(); return; }
    if (ev.target.closest("[data-cia-denovo]")) { abrePedido(); return; }
    if (ev.target.closest("[data-cia-nega]")) { volta({ error: "access_denied" }); return; }
    const extra = ev.target.closest("[data-cia-extra]");
    if (extra) { const p = extra.dataset.ciaExtra; ligadas[p] = !ligadas[p]; extra.setAttribute("aria-checked", String(ligadas[p])); return; }
    const b = ev.target.closest("[data-cia-permite]");
    if (!b) return;
    caixa.querySelectorAll("button").forEach((x) => { x.disabled = true; });
    const r = await rpc("ia_autoriza", {
      p_cliente: q.get("client_id"), p_nome: ficha.nome, p_destino: ficha.destino,
      p_volta: q.get("redirect_uri"), p_desafio: q.get("code_challenge"),
      ...Object.fromEntries(oferecidas.filter((x) => ligadas[x.p]).map((x) => [`p_${x.p}`, true]))
    });
    if (r.ok && r.v) { volta({ code: r.v }); return; }
    if (r.motivo === "conta") { entra(); return; }
    desenhaPedido(r.motivo === "muitas conexoes" ? "cia.many" : "cia.fail");
  });

  // ── As IAs ligadas e o que elas mudaram ───────────────────────────────────
  const painel = $("ciaPainel");
  const secao = (titulo, dica, corpo) => `<section><h2>${esc(titulo)}</h2>${dica ? `<p>${esc(dica)}</p>` : ""}${corpo}</section>`;
  const vazio = (texto) => `<p class="cia-vazio">${esc(texto)}</p>`;

  const NOME_DA_ACAO = { cria: "cia.created", apaga: "cia.deleted", muda: "cia.changed" };
  const NA_COLECAO = { poe: "cia.colAdded", tira: "cia.colRemoved", acerta: "cia.colFixed" };
  const NO_CUSTO = { anota: "cia.costSet", limpa: "cia.costCleared" };
  function linhaDaMudanca(h) {
    const partes = (h.resumo || []).map((r) => {
      if (NO_CUSTO[r.acao]) return { titulo: t(NO_CUSTO[r.acao]), nomes: r, cartas: `${shared.gameLabel(r.jogo)} · ${t("cia.cards", { n: r.cartas })}` };
      if (r.jogo) {
        return {
          titulo: t(NA_COLECAO[r.acao] || "cia.colFixed"), nomes: r,
          // Corrigir versão ou condição não muda a conta: "de 2 para 2" só confundiria.
          cartas: shared.gameLabel(r.jogo) + (r.antes === r.depois ? "" : ` · ${t("cia.copiesFromTo", { a: r.antes, b: r.depois })}`)
        };
      }
      const renomeou = r.acao === "muda" && r.nomeAntes && r.nomeAntes !== r.pasta;
      return {
        titulo: renomeou ? t("cia.renamed", { antes: r.nomeAntes, pasta: r.pasta }) : t(NOME_DA_ACAO[r.acao] || "cia.changed", { pasta: r.pasta }),
        cartas: r.acao === "muda" ? (r.antes === r.depois ? "" : t("cia.cardsFromTo", { a: r.antes, b: r.depois })) : t("cia.cards", { n: r.acao === "apaga" ? r.antes : r.depois })
      };
    });
    const o = partes.map((p) => p.titulo).join(". ");
    return `<li class="cia-linha">
      <div class="cia-texto">${partes.map((p) => `<strong>${esc(p.titulo)}</strong>${p.nomes ? `<span data-cia-nomes="${escA(JSON.stringify(p.nomes))}" hidden></span>` : ""}${p.cartas ? `<span>${esc(p.cartas)}</span>` : ""}`).join("")}
        <span>${esc(h.nome)} · ${esc(quando(h.quando))}</span></div>
      ${h.desfeita ? `<span class="cia-feito">${esc(t("cia.undone"))}</span>`
        : `<button type="button" class="secondary" data-cia-desfaz="${escA(h.id)}" aria-label="${escA(t("cia.undoAria", { o }))}">${esc(t("cia.undo"))}</button>`}
    </li>`;
  }
  // Os nomes das cartas saem do catálogo, pelo id que o banco guardou, e não do
  // que a IA disse que mudou.
  async function poeNomes() {
    const vagas = [...painel.querySelectorAll("[data-cia-nomes]")].map((el) => ({ el, r: JSON.parse(el.dataset.ciaNomes) }));
    if (!vagas.length) return;
    const pedido = {};
    vagas.forEach(({ r }) => { pedido[r.jogo] = [...new Set((pedido[r.jogo] || []).concat(r.ids || []))]; });
    let c;
    try { c = (await (await fetch("/api/collection", { method: "POST", body: JSON.stringify(pedido) })).json()).c || {}; } catch (e) { return; }
    vagas.forEach(({ el, r }) => {
      const nomes = (r.ids || []).map((id) => ((c[r.jogo] || []).find((x) => x.id === id) || {}).name).filter(Boolean);
      if (!nomes.length) return;
      const resto = r.cartas - nomes.length;
      el.textContent = resto > 0 ? t("cia.andMore", { nomes: nomes.join(", "), n: resto }) : nomes.join(", ");
      el.hidden = false;
    });
  }
  const linhaDaConexao = (c) => `<li class="cia-linha cia-conexao">
      <div class="cia-texto"><strong>${esc(c.nome)}</strong>
        <span>${esc(c.destino)} · ${esc(t("cia.since", { data: data(c.criada) }))}${c.usada ? ` · ${esc(t("cia.used", { data: data(c.usada) }))}` : ""}</span></div>
      <button type="button" class="secondary" data-cia-desliga="${escA(c.id)}" data-nome="${escA(c.nome)}" aria-label="${escA(t("cia.disconnectAria", { nome: c.nome }))}">${esc(t("cia.disconnect"))}</button>
      ${PERMISSOES.filter((x) => typeof c[x.p] === "boolean")
        .map((x) => linhaDaPermissao(x, c[x.p], t(x.aria, { nome: c.nome }), `data-cia-liga="${x.p}" data-id="${escA(c.id)}"`)).join("")}
    </li>`;

  async function desenhaPainel() {
    if (!shared.getSession()) {
      painel.innerHTML = secao(t("cia.connected"), t("cia.signInList"), `<div class="cia-botoes"><button type="button" class="secondary" data-cia-entra>${esc(t("cia.signIn"))}</button></div>`);
      return;
    }
    if (!painel.innerHTML) painel.innerHTML = secao(t("cia.connected"), "", vazio(t("cia.loading")));
    const r = await rpc("ia_painel");
    if (!r.ok || !r.v) {
      painel.innerHTML = secao(t("cia.connected"), t(r.motivo === "conta" ? "cia.signInList" : "cia.fail"),
        `<div class="cia-botoes"><button type="button" class="secondary" ${r.motivo === "conta" ? "data-cia-entra" : "data-cia-recarrega"}>${esc(t(r.motivo === "conta" ? "cia.signIn" : "cia.retry"))}</button></div>`);
      return;
    }
    const { conexoes = [], mudancas = [] } = r.v;
    // Quem já ligou uma IA volta aqui pra desligar ou desfazer: a lista sobe pra
    // antes do passo a passo.
    if (conexoes.length || mudancas.length) painel.parentNode.insertBefore(painel, caixa.nextSibling);
    painel.innerHTML = secao(t("cia.connected"), "", conexoes.length ? `<ul class="cia-lista">${conexoes.map(linhaDaConexao).join("")}</ul>` : vazio(t("cia.none")))
      + (conexoes.length || mudancas.length
        ? secao(t("cia.changes"), t("cia.changesHint"), mudancas.length ? `<ul class="cia-lista">${mudancas.map(linhaDaMudanca).join("")}</ul>` : vazio(t("cia.noChanges")))
        : "");
    poeNomes();
  }

  if (painel) painel.addEventListener("click", async (ev) => {
    if (ev.target.closest("[data-cia-entra]")) { entra(); return; }
    if (ev.target.closest("[data-cia-recarrega]")) { painel.innerHTML = ""; desenhaPainel(); return; }
    const desliga = ev.target.closest("[data-cia-desliga]"), desfaz = ev.target.closest("[data-cia-desfaz]"), chave = ev.target.closest("[data-cia-liga]");
    if (desliga) {
      if (!window.confirm(t("cia.disconnectAsk", { nome: desliga.dataset.nome }))) return;
      desliga.disabled = true;
      const r = await rpc("ia_revoga", { p_id: desliga.dataset.ciaDesliga });
      if (!r.ok) shared.toastSimples(t("cia.fail"));
      desenhaPainel();
    } else if (desfaz) {
      desfaz.disabled = true;
      const r = await rpc("ia_desfaz", { p_id: Number(desfaz.dataset.ciaDesfaz) });
      const v = (r.ok && r.v) || {};
      shared.toastSimples(v.ok ? (v.ficaram ? t("cia.undoPart", { n: v.ficaram }) : t("cia.undoOk")) : t(v.erro === "mudou" ? "cia.undoNewer" : "cia.fail"));
      desenhaPainel();
    } else if (chave) {
      const liga = chave.getAttribute("aria-checked") !== "true";
      chave.disabled = true;
      const r = await rpc("ia_permite", { p_id: chave.dataset.id, [`p_${chave.dataset.ciaLiga}`]: liga });
      chave.disabled = false;
      if (r.ok && r.v) chave.setAttribute("aria-checked", String(liga));
      else shared.toastSimples(t("cia.fail"));
    }
  });

  if (pedido && caixa) abrePedido();
  else if (painel) desenhaPainel();
})();
