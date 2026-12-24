// Links que a pessoa compartilhou, com o botão de apagar (2026-12-23).
//
// Antes só o deck tinha volta ("Despublicar"). Link de binder, coleção, pasta,
// venda ou lista de desejo ficava no ar pra sempre: a política de privacidade
// fala em "até você apagá-los", e o único jeito era escrever pro e-mail. Cada
// toque em Compartilhar cria um link NOVO (é uma foto daquele momento), então
// uma conta antiga pode ter dezenas.
//
// Deck fica de fora de propósito: quem o despublica é o Meus Decks, que também
// solta o vínculo do deck salvo no aparelho.
(function () {
  const shared = window.TCGShared;
  const sec = document.getElementById("settingsLinks");
  const s = shared && shared.getSession();
  const eu = (s && s.user && s.user.id) || "";
  if (!sec || !eu) return; // sem conta não há link a apagar: a seção nem aparece
  const { t, escapeHtml: esc, escapeAttribute: escA } = shared;
  const el = sec.querySelector("[data-links]");

  const MAX = 100;    // o que um pedido traz; apagou tudo, o próximo traz o resto
  const A_VISTA = 5;  // o resto abre no "Ver todos"
  const TIPO = { folder: "pasta", pasta: "pasta", tag: "pasta", sale: "venda", graded: "graduadas", wishlist: "desejo" };
  let links = [], tudo = false;

  // null = não deu (sem rede, recusado). NÃO é o mesmo que lista vazia: dizer
  // "você não tem links" a quem só está sem internet seria falso.
  async function pede(caminho, init) {
    try {
      const r = await shared.authedFetch("/rest/v1/shares?" + caminho, init);
      return r && r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }
  const busca = () => pede(`user_id=eq.${encodeURIComponent(eu)}&kind=neq.deck&select=${encodeURIComponent("id,kind,title,game,created_at,escopo:data->>scope")}&order=created_at.desc&limit=${MAX}`);
  // Com `return=representation` a resposta traz o que saiu de verdade: sem isso,
  // "a regra do banco não deixou" e "apagado" chegam iguais.
  const apaga = (ids) => pede(`id=in.(${ids.map(encodeURIComponent).join(",")})&select=id`, { method: "DELETE", headers: { Prefer: "return=representation" } });

  const tipo = (l) => t("lnk." + (l.kind === "binder" ? "binder" : TIPO[l.escopo] || "colecao"));
  const nome = (l) => String(l.title || "").trim() || tipo(l);
  function linha(l) {
    const dia = l.created_at ? new Date(l.created_at).toLocaleDateString(shared.getLocale()) : "";
    return `<div class="den-linha">
      <div>
        <a href="${l.kind === "binder" ? "binders" : "collection"}?s=${escA(encodeURIComponent(l.id))}">${esc(nome(l))}</a>
        <span>${esc([nome(l) === tipo(l) ? "" : tipo(l), dia].filter(Boolean).join(" · "))}</span>
      </div>
      <button type="button" class="secondary" data-link-apaga="${escA(l.id)}" aria-label="${escA(t("lnk.apagarNome", { nome: nome(l) }))}">${esc(t("lnk.apagar"))}</button>
    </div>`;
  }
  function pinta(aviso) {
    const vista = tudo ? links : links.slice(0, A_VISTA);
    const pe = [
      links.length > vista.length ? `<button type="button" class="secondary" data-links-todos>${esc(t("lnk.verTodos", { n: links.length }))}</button>` : "",
      links.length > 1 ? `<button type="button" class="secondary" data-links-limpa>${esc(t("lnk.apagarTodos"))}</button>` : ""
    ].join("");
    el.innerHTML = (links.length ? vista.map(linha).join("") : aviso ? "" : `<p class="den-vazio">${esc(t("lnk.vazio"))}</p>`)
      + (pe ? `<div class="den-pe">${pe}</div>` : "")
      + `<p class="den-erro" role="status"${aviso ? "" : " hidden"}>${esc(aviso || "")}</p>`;
  }
  async function carrega() {
    const r = await busca();
    links = r || [];
    pinta(r ? "" : t("lnk.erroLista"));
  }
  async function tira(ids) {
    el.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    const saiu = await apaga(ids);
    if (!saiu) { pinta(t("lnk.erroApagar")); return; }
    // Relê do banco: outro aparelho pode ter apagado, e passou de 100 vem o resto.
    const r = await busca();
    links = r || links.filter((l) => !ids.includes(l.id));
    pinta(links.some((l) => ids.includes(l.id)) ? t("lnk.erroApagar") : "");
  }
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-links-todos]")) { tudo = true; pinta(); return; }
    if (e.target.closest("[data-links-limpa]")) {
      if (confirm(t("lnk.confirmaTodos", { n: links.length }))) tira(links.map((l) => l.id));
      return;
    }
    const b = e.target.closest("[data-link-apaga]");
    const l = b && links.find((x) => x.id === b.dataset.linkApaga);
    if (l && confirm(t("lnk.confirma", { nome: nome(l) }))) tira([l.id]);
  });

  sec.hidden = false;
  // Quem vem da política de privacidade traz #settingsLinks, e a seção nasce
  // escondida: o navegador já desistiu de rolar até ela.
  carrega().then(() => { if (window.location.hash === "#settingsLinks") sec.scrollIntoView(); });
})();
