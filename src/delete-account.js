// /delete-account: apagar a conta pela web, exigência das lojas de app. Quem está
// com a conta aberta apaga aqui mesmo, pelo MESMO fluxo das Configurações
// (deleteAccountFlow: confirma, apaga na nuvem e limpa o navegador). Quem não
// está é levado a entrar e volta pra cá.
(() => {
  const shared = window.TCGShared;
  const caixa = document.getElementById("apagarConta");
  if (!shared || !caixa) return;
  const { t, escapeHtml } = shared;
  // O fluxo recarrega a página no fim, já sem conta. Sem este recado a pessoa
  // cairia no botão "Entrar" sem saber se deu certo.
  const FEITO = "sleevu-conta-apagada";
  const guarda = (v) => { try { if (v) sessionStorage.setItem(FEITO, "1"); else sessionStorage.removeItem(FEITO); } catch (e) { /* sem storage: só não mostra o recado */ } };
  const feito = () => { try { return !!sessionStorage.getItem(FEITO); } catch (e) { return false; } };

  function desenha() {
    const sessao = shared.getSession();
    if (sessao) {
      guarda(false);
      const email = (sessao.user && sessao.user.email) || "";
      caixa.innerHTML = `<p>${escapeHtml(t("del.signedAs", { email }))}</p>
        <button type="button" class="secondary apg-botao apg-perigo" data-apagar>${escapeHtml(t("auth.deleteData"))}</button>`;
    } else if (feito()) {
      caixa.innerHTML = `<p><strong>${escapeHtml(t("del.done"))}</strong></p>`;
    } else {
      caixa.innerHTML = `<p>${escapeHtml(t("del.signInFirst"))}</p>
        <button type="button" class="primary apg-botao" data-entrar>${escapeHtml(t("del.signIn"))}</button>`;
    }
  }

  caixa.addEventListener("click", async (ev) => {
    if (ev.target.closest("[data-entrar]")) {
      try { localStorage.setItem("tcg-login-return", "/delete-account"); } catch (e) { /* sem storage: volta pro início */ }
      window.location.href = "login";
      return;
    }
    const botao = ev.target.closest("[data-apagar]");
    if (!botao || !shared.deleteAccountFlow) return;
    botao.disabled = true;
    guarda(true);
    await shared.deleteAccountFlow();
    // Conta ainda aberta = a pessoa desistiu ou não deu certo (o fluxo já avisou).
    if (shared.getSession()) desenha();
  });

  desenha();
})();
