// Página de perfil do DONO logado (profile.html): o "hub" da conta — identidade
// (avatar/nome/@/email), status público/privado, stats rápidas (sem catálogo) e
// atalhos pra editar/ver o perfil público. Tudo client-side.
(function () {
  const shared = window.TCGShared;
  if (!shared) return;
  const root = document.getElementById("profileRoot");
  if (!root) return;
  const t = shared.t;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // --- Badges (unificado com badges.html) ---
  // O perfil NÃO recalcula conquistas: mostra o resumo do último cálculo da
  // página de Badges (tcg-badges-summary-v1, gravado pelo badges.js) e linka
  // pra lá. Uma fonte de verdade só — as 12 conquistas antigas viraram as 29
  // medalhas.
  function achievementsHtml() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem("tcg-badges-summary-v1") || "null"); } catch (e) { /* corrompido */ }
    const count = s ? ` <span class="ach-count">${s.earned}/${s.total}</span>` : "";
    // Os ícones são o traço SVG de cada medalha (badges.js grava em `icones`;
    // até 2026-10-27 eram `emojis`). Só passa o que parece um "d" de <path>.
    const icones = s && Array.isArray(s.icones) ? s.icones.filter((d) => typeof d === "string" && /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/.test(d)) : [];
    const body = icones.length
      ? `<div class="ach-strip" aria-hidden="true">${icones.map((d) => `<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${esc(d)}"/></svg></span>`).join("")}</div>`
      : `<p class="profile-hint">${esc(t("profile.badgesHint"))}</p>`;
    return `<section class="profile-card ach-card" aria-label="${esc(t("dash.badges"))}">
      <h2 class="ach-heading">${esc(t("dash.badges"))}${count}</h2>
      ${body}
      <div class="profile-actions"><a class="primary" href="badges">${esc(t("profile.badgesCta"))}</a></div>
    </section>`;
  }

  function render() {
    const user = shared.currentUser();
    if (!user) {
      // Local-first: as conquistas valem mesmo sem conta.
      root.innerHTML = `<section class="profile-card profile-empty">
        <p>${esc(t("profile.loggedOut"))}</p>
        <a class="primary" href="login">${esc(t("profile.signIn"))}</a>
      </section>` + achievementsHtml();
      return;
    }
    const p = shared.getProfile();
    const name = (p.displayName || "").trim();
    const handle = p.handle || "";
    const isPublic = !!(p.isPublic && handle && handle.length >= 3);
    const initial = (name || user.email || "?").trim().charAt(0).toUpperCase() || "?";
    const counts = shared.collectionCounts();
    const val = shared.portfolioValueTotal();
    const valStr = val == null ? "—" : shared.formatMoney(shared.getCurrency(), val);
    const publicUrl = "https://sleevu.app/users/" + handle;

    root.innerHTML = `
      <section class="profile-card">
        <div class="profile-id">
          <div class="profile-avatar" aria-hidden="true">${esc(initial)}</div>
          <div class="profile-id-text">
            <strong class="profile-name">${name ? esc(name) : "—"}</strong>
            <span class="profile-handle">${handle
              ? (isPublic ? `<a href="/users/${esc(handle)}">@${esc(handle)}</a>` : "@" + esc(handle))
              : esc(t("profile.noHandle"))}</span>
            <span class="profile-email">${esc(user.email)}</span>
          </div>
          <span class="profile-badge ${isPublic ? "is-public" : "is-private"}">${esc(isPublic ? t("profile.public") : t("profile.private"))}</span>
        </div>

        <div class="profile-stats">
          <div><span class="profile-stat-val">${counts.copies}</span><span class="profile-stat-label">${esc(t("stats.copies"))}</span></div>
          <div><span class="profile-stat-val">${counts.distinct}</span><span class="profile-stat-label">${esc(t("stats.distinct"))}</span></div>
          <div><span class="profile-stat-val sensitive-value">${esc(valStr)}</span><span class="profile-stat-label">${esc(t("dash.value"))}</span></div>
        </div>

        <div class="profile-actions">
          <a class="primary" href="settings">${esc(t("profile.edit"))}</a>
          ${isPublic ? `<a class="secondary" href="/users/${encodeURIComponent(handle)}" target="_blank" rel="noopener">${esc(t("profile.viewPublic"))}</a>` : ""}
        </div>

        ${isPublic
          ? `<div class="profile-url-row">
               <input type="text" class="setting-input" id="profileHubUrl" readonly value="${esc(publicUrl)}" aria-label="${esc(t("settings.profileUrl"))}">
               <button type="button" class="setting-copy" id="profileHubCopy" title="${esc(t("settings.copy"))}" aria-label="${esc(t("settings.copy"))}"><svg class="icon-btn-main" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg><svg class="icon-btn-ok" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></button>
             </div>`
          : `<p class="profile-hint">${esc(handle ? t("profile.privateHint") : t("profile.setupHint"))}</p>`}
      </section>` + achievementsHtml();

    const copy = document.getElementById("profileHubCopy");
    if (copy) copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(publicUrl);
        // ✓ por 1,2 s trocando o SVG (classe .is-ok), não o texto do botão.
        copy.classList.add("is-ok");
        setTimeout(() => { copy.classList.remove("is-ok"); }, 1200);
      } catch (e) { /* ignora */ }
    });
  }

  render();
})();
