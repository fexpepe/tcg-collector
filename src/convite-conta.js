// Aviso depois da primeira carta (2026-12-23, pacote B do
// docs/PLANO-PRIMEIRA-CARTA.md). Quem marca carta sem conta só via o "✓ ×1":
// nada dizia que a carta está só neste aparelho, nem onde a coleção abre (ela
// pede login). O aviso diz as duas coisas e leva pra criação de conta; na volta
// do login, as cartas daqui sobem e a pessoa cai na Coleção com elas.
//
// Aparece no máximo DUAS vezes por navegador: na primeira carta e, pra quem
// seguiu sem conta, na décima. Não cobre a tela nem interrompe quem está
// marcando várias.
//
// Sob demanda: o shared.js chama a cada carta nova enquanto não houver sessão e
// a marca não disser "2". Usa a caixa do convite de instalar (.pwa-invite), e um
// não aparece por cima do outro. Também não sai com a faixa do topo na tela
// (avisaSemConta, no shared.js), nem pra carta que é de uma conta: a sessão caiu,
// e quem fala com essa pessoa é a faixa (2026-12-30).
(function () {
  const S = window.TCGShared;
  if (!S || window.TCGConviteConta) return;
  const { t, escapeHtml } = S;
  const VISTO = "tcg-convite-conta-v1";
  const LEMBRETE = 10;
  let timer = 0;

  // Janela aberta por cima (scanner, escolha de pasta): o aviso espera fechar.
  // A tela da carta não conta, porque é nela que muita gente marca a primeira.
  const janelaAberta = () => Array.from(document.querySelectorAll('[aria-modal="true"]'))
    .some((el) => !el.closest("#cardPreviewModal") && el.getClientRects().length > 0);

  function agenda(ms) {
    clearTimeout(timer);
    timer = setTimeout(tenta, ms);
  }

  function tenta() {
    if (S.getSession() || S._nucleo.contaDoAparelho() || document.querySelector(".pwa-invite, .backup-banner")) return;
    if (janelaAberta()) { agenda(1000); return; }
    let visto;
    try { visto = localStorage.getItem(VISTO); } catch (e) { return; }
    // A coleção é gravada com atraso: sem isto, a carta que acabou de entrar
    // ainda não estaria na conta.
    S._nucleo.flushWrites();
    const n = S.collectionCounts().distinct;
    // Zero = marcou e desmarcou: não gasta o aviso.
    if (!n || visto === "2" || (visto === "1" && n < LEMBRETE)) return;
    try { localStorage.setItem(VISTO, n >= LEMBRETE ? "2" : "1"); } catch (e) { return; }
    mostra(n);
  }

  function mostra(n) {
    const titulo = n >= LEMBRETE ? t("conta.lembrete", { n }) : t("conta.titulo");
    const el = document.createElement("section");
    el.className = "pwa-invite is-conta";
    el.setAttribute("aria-label", titulo);
    el.innerHTML = `<div class="pwa-invite-txt" role="status">
        <strong>${escapeHtml(titulo)}</strong>
        <span>${escapeHtml(t("conta.texto"))}</span>
      </div>
      <div class="pwa-invite-acts">
        <button type="button" class="pwa-invite-no">${escapeHtml(t("pwa.invite.dismiss"))}</button>
        <a class="pwa-invite-yes" href="/login">${escapeHtml(t("conta.criar"))}</a>
      </div>`;
    document.body.appendChild(el);
    el.querySelector(".pwa-invite-no").addEventListener("click", () => el.remove());
    el.querySelector(".pwa-invite-yes").addEventListener("click", () => {
      try { localStorage.setItem("tcg-login-return", "/collection"); } catch (e) { /* volta pro Hub */ }
    });
  }

  // Quase um segundo depois da última carta: dá tempo de ver o ✓ e não entra
  // no meio de uma sequência de toques.
  window.TCGConviteConta = () => agenda(900);
  window.TCGConviteConta();
})();
