// "Um link seu saiu do ar": o que a moderação tirou, por quê, e como pedir
// revisão (2026-12-23, migração 20261223f; Lei 15.211/2025, art. 30).
//
// Antes disto a pessoa não ficava sabendo: o dono continua vendo o próprio link,
// então tudo parecia normal. O aviso não fala em denúncia, nem em quem fez.
//
// O shared.js baixa este arquivo no máximo uma vez por dia por conta, e só com
// sessão; as Configurações carregam sempre, para mostrar a lista. A marca
// "sleevu-mod-<conta>" guarda a hora da última conferência e o que já foi lido:
// "1766500000000 <id>@<hora> <id>@<hora>".
(function () {
  const S = window.TCGShared;
  if (!S || window.TCGModeracao) return;
  const { t, escapeHtml: esc, escapeAttribute: escA } = S;
  const MOTIVOS = ["golpe", "ofensivo", "sexual", "menor", "falso", "direitos", "spam", "outro"];
  const TIPOS = ["conta", "deck", "binder", "collection"];

  const conta = () => { const s = S.getSession(); return s && s.user && s.user.id; };
  const chave = (uid) => `sleevu-mod-${uid}`;
  const lidos = (uid) => { try { return (localStorage.getItem(chave(uid)) || "").split(" ").slice(1); } catch (e) { return []; } };
  const marca = (uid, ls) => { try { localStorage.setItem(chave(uid), [Date.now(), ...ls].join(" ")); } catch (e) { /* sem armazenamento: avisa de novo */ } };

  // Os textos só descem quando há o que mostrar.
  const textos = () => new Promise((fim) => {
    if (t("mod.entendi") !== "mod.entendi") return fim(true);
    const s = document.createElement("script");
    s.src = "/src/i18n-moderacao.js";
    s.onload = () => fim(true);
    s.onerror = () => fim(false);
    document.head.appendChild(s);
  });

  // null = a nuvem não respondeu; [] = nada fora do ar.
  let pedido = null;
  function fora() {
    pedido = pedido || (async () => {
      try {
        const r = await S.authedFetch("/rest/v1/rpc/minha_moderacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        if (!r || !r.ok) return null;
        const v = (await r.json()) || {};
        return [v.conta && { id: "conta", kind: "conta", desde: v.conta.desde, motivo: v.conta.motivo }, ...(v.links || [])].filter(Boolean);
      } catch (e) { return null; }
    })();
    return pedido;
  }

  const selo = (x) => `${x.id}@${Date.parse(x.desde) || 0}`;
  const nome = (x) => (x.titulo || "").trim() || t("mod.nome." + (TIPOS.includes(x.kind) ? x.kind : "collection"));
  const motivo = (x) => t("mod.motivo." + (MOTIVOS.includes(x.motivo) ? x.motivo : "outro"));
  const data = (x) => new Date(x.desde).toLocaleDateString(document.documentElement.lang || undefined);
  // O e-mail já sai com o que é preciso para achar o caso.
  function revisao(itens) {
    const assunto = t("mod.email.assunto", { nome: nome(itens[0]) });
    const ref = itens.map((x) => `${x.id === "conta" ? `conta ${conta()}` : `link ${x.id}`} (${x.motivo})`).join(", ");
    return `mailto:hi@sleevu.app?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(`${t("mod.email.corpo")}\n\n\n\n${t("mod.email.ref", { ref })}`)}`;
  }

  function abre(itens, fechou) {
    const suspensa = itens.find((x) => x.id === "conta");
    // Conta suspensa já leva todos os links: um aviso só.
    const ls = suspensa ? [suspensa] : itens;
    const volta = document.activeElement;
    const wrap = document.createElement("div");
    wrap.className = "list-modal";
    wrap.innerHTML = `<div class="list-modal-box mod-aviso" role="dialog" aria-modal="true" aria-labelledby="modTitulo" tabindex="-1">
      <h2 id="modTitulo">${esc(t(suspensa ? "mod.titulo.conta" : ls.length > 1 ? "mod.titulo.links" : "mod.titulo.link"))}</h2>
      ${ls.map((x) => `<p>${esc(x === suspensa ? t("mod.conta", { data: data(x) }) : t("mod.link", { nome: nome(x), data: data(x) }))} <strong>${esc(t("mod.motivo", { motivo: motivo(x) }))}</strong></p>`).join("")}
      <p>${esc(t("mod.quem"))} <a href="/terms">${esc(t("mod.regras"))}</a>.</p>
      <p>${esc(t("mod.recurso"))}</p>
      <div class="list-modal-foot">
        <button type="button" class="cta" data-mod-ok>${esc(t("mod.entendi"))}</button>
        <a class="lst-mini" href="${escA(revisao(ls))}">${esc(t("mod.pedir"))}</a>
      </div>
    </div>`;
    document.body.appendChild(wrap);
    document.body.classList.add("preview-open");
    const caixa = wrap.firstElementChild;
    const fecha = () => {
      wrap.remove();
      document.body.classList.remove("preview-open");
      document.removeEventListener("keydown", tecla, true);
      if (volta && volta.isConnected && volta.focus) volta.focus();
      fechou();
    };
    const tecla = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); fecha(); return; }
      if (e.key !== "Tab") return;
      const fs = [...caixa.querySelectorAll("a, button")];
      const i = fs.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === fs.length - 1) { e.preventDefault(); fs[e.shiftKey ? fs.length - 1 : 0].focus(); }
    };
    document.addEventListener("keydown", tecla, true);
    // Só o botão (ou Esc) fecha: um toque fora não pode valer como "li".
    wrap.addEventListener("click", (e) => { if (e.target.closest("[data-mod-ok]")) fecha(); });
    caixa.focus();
  }

  async function confere() {
    const uid = conta();
    if (!uid) return;
    const itens = await fora();
    if (!itens) return; // sem resposta não conta como conferido
    const antes = lidos(uid);
    const novos = itens.filter((x) => !antes.includes(selo(x)));
    const leu = () => marca(uid, itens.map(selo));
    if (!novos.length) { leu(); return; }
    if (!(await textos())) return;
    // Espera a vez: nunca por cima do scanner, da carta ou de outra janela.
    const tenta = () => {
      if (conta() !== uid) return;
      if (document.body.classList.contains("preview-open") || document.querySelector(".list-modal, .ts-modal")) { setTimeout(tenta, 2000); return; }
      abre(novos, leu);
    };
    tenta();
  }

  window.TCGModeracao = { fora, textos, nome, motivo, data, revisao };
  confere();
})();
