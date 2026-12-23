// Denunciar e bloquear (2026-12-23) — exigência das lojas de app pra quem
// mostra conteúdo de usuário: perfil, deck, venda e link públicos. O banco é a
// migração 20261223a (denunciar, bloquear, meus_bloqueios…); aqui fica a
// interface, igual no site e no app.
//
// Módulo próprio, e não shared.js: só quatro páginas mostram conteúdo de OUTRA
// pessoa (perfil/link na Coleção, decks, binders) ou a lista de bloqueados
// (Configurações), e o núcleo está no teto de peso.
//
// Alvo = { tipo: "perfil", alvo: "<handle>", nome: "@handle" }
//      | { tipo: "link",   alvo: "<id do share>", nome: "@autor" ou "" }
// Link de coleção e de binder não diz de quem é: `nome` vazio, e a tela fala em
// "quem publicou". O servidor também não conta (ver a migração).
(function () {
  const shared = window.TCGShared;
  if (!shared) return;
  const { t, escapeHtml: esc, escapeAttribute: escA } = shared;

  // ── Servidor ──────────────────────────────────────────────────────────────
  // Públicos por desenho (os mesmos do shared.js): a segurança é a RLS.
  const URL_RPC = "https://dlnalopazitfdgnmdguu.supabase.co/rest/v1/rpc/";
  const CHAVE = "sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL";
  const uid = () => { const s = shared.getSession(); return (s && s.user && s.user.id) || ""; };
  // { ok, v }. Sem rede, sem migração ou recusado: ok false.
  async function rpc(nome, corpo) {
    const init = { method: "POST", body: JSON.stringify(corpo || {}) };
    const semConta = () => fetch(URL_RPC + nome, Object.assign({ headers: { apikey: CHAVE, "Content-Type": "application/json" } }, init));
    try {
      let r = uid() ? await shared.authedFetch("/rest/v1/rpc/" + nome, init) : await semConta();
      // Sessão vencida não pode calar uma denúncia: ela vale sem conta.
      if (r && r.status === 401 && nome === "denunciar") r = await semConta();
      return r && r.ok ? { ok: true, v: await r.json() } : { ok: false };
    } catch (e) { return { ok: false }; }
  }

  // ── Lista de bloqueados ───────────────────────────────────────────────────
  // Cópia no aparelho, com a conta no nome da chave: a galeria de decks e o "à venda por"
  // (findSellers, no shared.js, que procura `"h":"<handle>"` no JSON cru) leem
  // daqui sem esperar rede. Relida do servidor
  // uma vez por sessão do navegador, que é como o bloqueio feito num aparelho
  // chega no outro.
  const COPIA = "tcg-bloqueios-";
  const LIDA = "tcg-bloqueios-lida";
  function copia() {
    try {
      const l = JSON.parse(localStorage.getItem(COPIA + uid()) || "null");
      return Array.isArray(l) ? l : null;
    } catch (e) { return null; }
  }
  function guarda(lista) {
    if (!Array.isArray(lista)) return;
    try {
      localStorage.setItem(COPIA + uid(), JSON.stringify(lista));
      sessionStorage.setItem(LIDA, uid());
    } catch (e) { /* sem armazenamento: vale só pra esta página */ }
  }
  let emCurso = null;
  function sincroniza() {
    if (!uid()) return Promise.resolve([]);
    let lida = "";
    try { lida = sessionStorage.getItem(LIDA) || ""; } catch (e) { /* idem */ }
    const tem = copia();
    if (tem && lida === uid()) return Promise.resolve(tem);
    if (!emCurso) emCurso = rpc("meus_bloqueios").then((r) => { emCurso = null; if (r.ok) guarda(r.v); return copia() || []; });
    // Com cópia, a tela não espera: a lista nova vale na próxima. Sem cópia,
    // espera até 2 s — conta sem bloqueio nenhum não pode pagar rede lenta.
    return tem ? Promise.resolve(tem) : Promise.race([emCurso, new Promise((ok) => setTimeout(() => ok([]), 2000))]);
  }
  // Devolve a entrada do bloqueio, ou null.
  async function entradaDe(a) {
    if (!uid()) return null;
    const lista = await sincroniza();
    const achada = lista.find((b) => (a.tipo === "perfil" ? b.h === String(a.alvo).toLowerCase() : (b.s || []).includes(a.alvo)));
    if (achada || a.tipo === "perfil" || !lista.length) return achada || null;
    // Outro link de quem já está bloqueado: só o servidor sabe de quem é.
    const r = await rpc("link_bloqueado", { p_id: a.alvo });
    return r.ok && r.v ? { id: r.v, h: null, n: "" } : null;
  }

  // ── Peças ─────────────────────────────────────────────────────────────────
  const svg = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const BANDEIRA = svg('<path d="M5 21V4"/><path d="M5 4.5h12.5l-2.4 4 2.4 4H5"/>');
  const PROIBIDO = svg('<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>');
  const MOTIVOS = ["golpe", "ofensivo", "sexual", "menor", "falso", "direitos", "spam", "outro"];
  const alvos = new Map(); // id do botão → alvo (nada de dado de outra pessoa no HTML)
  let nAlvo = 0;

  // Conteúdo de quem está olhando. O deck se reconhece pelo id publicado, e não
  // pelo autor escrito nele: quem se passa por outra pessoa assina com o @ dela,
  // e é ela que precisa do botão.
  const meu = (a) => {
    if (a.tipo === "perfil") return !!uid() && String(a.alvo).toLowerCase() === ((shared.getProfile && shared.getProfile().handle) || "");
    try { return (JSON.parse(localStorage.getItem("tcg-collector-decks-all-v1") || "{}").decks || []).some((d) => d && d.publishedId === a.alvo); }
    catch (e) { return false; }
  };
  // Botão pronto pra concatenar no HTML da página; "" quando o conteúdo é de
  // quem está olhando. Só a bandeirinha: é porta de exceção, não pode disputar
  // com "Copiar o deck" ou "Salvar".
  function botao(a) {
    if (!a || !a.alvo || meu(a)) return "";
    const id = "d" + (++nAlvo);
    alvos.set(id, a);
    const rotulo = t("den.botao");
    return `<button type="button" class="den-ic" data-denunciar="${id}" title="${escA(rotulo)}" aria-label="${escA(rotulo)}">${BANDEIRA}</button>`;
  }

  // "Você bloqueou @x", no lugar do conteúdo. true = pintou (a página para aí).
  async function barra(el, a) {
    const b = await entradaDe(a);
    if (!b) return false;
    const nome = b.n && b.n.charAt(0) === "@" ? b.n : a.nome;
    el.innerHTML = `<section class="empty-state den-aviso">
      <h1>${esc(nome ? t("den.bloqueou", { nome }) : t("den.bloqueouLink"))}</h1>
      <p>${esc(t("den.bloqueouNota"))}</p>
      <button type="button" class="secondary" data-den-solta="${escA(b.id)}">${esc(t("den.desbloquear"))}</button>
      <p class="den-erro" role="alert" hidden>${esc(t("den.erro.falha"))}</p>
    </section>`;
    return true;
  }
  async function desbloqueia(btn) {
    btn.disabled = true;
    const r = await rpc("desbloquear", { p_id: btn.dataset.denSolta });
    if (r.ok && Array.isArray(r.v)) { guarda(r.v); return true; }
    btn.disabled = false;
    return false;
  }

  // ── A caixa ───────────────────────────────────────────────────────────────
  // Nas classes .list-modal (núcleo). Uma porta só pros dois atos: quem quer
  // denunciar quase sempre quer também deixar de ver.
  function abre(a, volta) {
    const perfil = a.tipo === "perfil";
    const bloquear = a.nome ? t("den.bloquear", { nome: a.nome }) : t("den.bloquearLink");
    const wrap = document.createElement("div");
    wrap.className = "list-modal";
    const blocoBloqueio = `<div class="den-bloqueio">
        <button type="button" class="lst-mini den-bloq" data-den-bloquear>${PROIBIDO}<span>${esc(uid() ? bloquear : t("den.entrar"))}</span></button>
        <p>${esc(a.nome ? t("den.bloquearNota") : t("den.bloquearNotaLink"))}</p>
      </div>`;
    wrap.innerHTML = `<div class="list-modal-box den-caixa" role="dialog" aria-modal="true" aria-labelledby="denTitulo" tabindex="-1">
      <h2 id="denTitulo">${esc(perfil ? t("den.titulo", { nome: a.nome }) : t("den.tituloLink"))}</h2>
      <form data-den-form>
        <fieldset class="den-motivos">
          <legend>${esc(t("den.motivo"))}</legend>
          ${MOTIVOS.map((m) => `<label class="den-op"><input type="radio" name="motivo" value="${m}" required><span>${esc(t("den.motivo." + m))}</span></label>`).join("")}
        </fieldset>
        <label class="den-detalhe"><span>${esc(t("den.detalhe"))}</span><textarea name="detalhe" rows="3" maxlength="500"></textarea></label>
        <p class="den-erro" role="alert" hidden></p>
        <div class="list-modal-foot">
          <button type="submit" class="cta">${esc(t("den.enviar"))}</button>
          <button type="button" class="lst-mini" data-den-fecha>${esc(t("action.cancel"))}</button>
        </div>
      </form>
      ${blocoBloqueio}
    </div>`;
    document.body.appendChild(wrap);
    document.body.classList.add("preview-open");
    const caixa = wrap.firstElementChild;
    const erro = (k) => {
      const p = wrap.querySelector(".den-erro");
      if (!p) return;
      p.hidden = !k;
      p.textContent = k ? t("den.erro." + k) : "";
    };
    const fecha = () => {
      wrap.remove();
      document.body.classList.remove("preview-open");
      document.removeEventListener("keydown", tecla, true);
      if (volta && volta.isConnected) volta.focus();
    };
    const tecla = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); fecha(); return; }
      if (e.key !== "Tab") return;
      // Foco preso na caixa. O grupo de rádio é UMA parada: a marcada, ou a 1ª.
      const ls = [...caixa.querySelectorAll("button, textarea, input")].filter((x) => !x.disabled &&
        (x.type !== "radio" || x.checked || (!caixa.querySelector("input:checked") && x === caixa.querySelector("input"))));
      const i = ls.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === ls.length - 1) { e.preventDefault(); ls[e.shiftKey ? ls.length - 1 : 0].focus(); }
    };
    document.addEventListener("keydown", tecla, true);
    caixa.focus(); // a caixa, e não um motivo: nada marcado por engano

    wrap.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target;
      const btn = f.querySelector("[type=submit]");
      if (btn.disabled) return;
      btn.disabled = true;
      erro("");
      const r = await rpc("denunciar", { p_tipo: a.tipo, p_alvo: a.alvo, p_motivo: f.motivo.value, p_detalhe: f.detalhe.value.trim() || null });
      if (!r.ok || r.v !== "ok") {
        btn.disabled = false;
        erro(r.ok && ["limite", "sumiu", "proprio"].includes(r.v) ? r.v : "falha");
        return;
      }
      caixa.innerHTML = `<h2 id="denTitulo">${esc(t("den.enviada"))}</h2>
        <p class="den-ok" role="status">${esc(t("den.enviadaNota"))}</p>
        ${blocoBloqueio}
        <p class="den-erro" role="alert" hidden></p>
        <div class="list-modal-foot"><button type="button" class="cta" data-den-fecha>${esc(t("den.fechar"))}</button></div>`;
      caixa.focus();
    });
    wrap.addEventListener("click", async (e) => {
      if (e.target === wrap || e.target.closest("[data-den-fecha]")) { fecha(); return; }
      const b = e.target.closest("[data-den-bloquear]");
      if (!b || b.disabled) return;
      if (!uid()) {
        // Mesma chave que o portão do shared.js usa pra voltar depois do login.
        try { localStorage.setItem("tcg-login-return", location.pathname + location.search); } catch (err) { /* ignora */ }
        location.href = "/login";
        return;
      }
      b.disabled = true;
      erro("");
      const r = await rpc("bloquear", { p_tipo: a.tipo, p_alvo: a.alvo });
      if (!r.ok || !Array.isArray(r.v)) { b.disabled = false; erro("bloqueio"); return; }
      guarda(r.v);
      location.reload(); // a página volta já com o aviso no lugar do conteúdo
    });
  }

  document.addEventListener("click", (e) => {
    const d = e.target.closest && e.target.closest("[data-denunciar]");
    if (d) { const a = alvos.get(d.dataset.denunciar); if (a) abre(a, d); return; }
    const s = e.target.closest && e.target.closest(".den-aviso [data-den-solta]");
    if (s) desbloqueia(s).then((ok) => {
      if (ok) location.reload();
      else s.parentElement.querySelector(".den-erro").hidden = false;
    });
  });

  // ── Configurações › Pessoas bloqueadas ────────────────────────────────────
  async function lista(sec) {
    const el = sec && sec.querySelector("[data-den-lista]");
    if (!el || !uid()) return;
    sec.hidden = false;
    const r = await rpc("meus_bloqueios"); // aqui sempre a do servidor
    if (r.ok) guarda(r.v);
    const pinta = (ls) => {
      el.innerHTML = ls.length
        ? ls.map((b) => `<div class="den-linha">
            <div><strong>${esc(b.n || t("den.semNome"))}</strong>${b.h ? "" : `<span>${esc(t("den.porLink"))}</span>`}</div>
            <button type="button" class="secondary" data-den-solta="${escA(b.id)}">${esc(t("den.desbloquear"))}</button>
          </div>`).join("")
        : `<p class="den-vazio">${esc(t(r.ok ? "den.vazio" : "den.erro.lista"))}</p>`;
    };
    pinta(copia() || []);
    el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-den-solta]");
      if (b && await desbloqueia(b)) pinta(copia() || []);
    });
  }

  window.TCGDenuncia = { botao, barra, sincroniza, lista };
})();
