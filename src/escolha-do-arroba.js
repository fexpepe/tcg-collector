// Primeiro login: a pessoa escolhe o @ e QUEM VÊ o perfil dela.
//
// Aparece na volta do login, POR CIMA da tela "Entrando…", quando a nuvem
// respondeu que a conta ainda não tem @: cadastro novo, ou conta antiga que
// nunca escolheu um. "Agora não" segue sem @; a pergunta volta no próximo login.
//
// Quem vê (decisão do Fernando, 2026-12-23): nasce em "Só eu". Até aqui a conta
// nova já saía pública (2026-08-02) e a pessoa só descobria lendo a nota do pé
// da janela. A lei de proteção de crianças e adolescentes na internet pede a
// opção mais fechada como ponto de partida (docs/ECA-DIGITAL.md), e escolher
// aqui, com as duas opções à vista, serve pra qualquer idade. Quem já tem @ não
// passa por aqui, e o perfil dela fica como estava.
//
// Mora fora do shared.js (que está no teto de peso) e só baixa neste momento.
(function () {
  const S = window.TCGShared;
  if (!S) return;
  const { t, escapeHtml, escapeAttribute, normalizeHandle, handleAvailable, setProfile, pushProfile } = S;

  const opcao = (valor, nome, marcada) => `
    <label class="onboard-op">
      <input type="radio" name="obQuem" value="${valor}"${marcada ? " checked" : ""}>
      <span><strong>${escapeHtml(t("onboard." + nome))}</strong><small>${escapeHtml(t("onboard." + nome + "Desc"))}</small></span>
    </label>`;

  // Resolve sempre (salvou, pulou ou Escape): o boot do login espera por ela.
  window.TCGEscolheArroba = () => new Promise((resolve) => {
    const modal = document.createElement("div");
    modal.id = "handleOnboardModal";
    modal.className = "ts-modal";
    modal.innerHTML = `
      <div class="ts-backdrop"></div>
      <section class="ts-panel" role="dialog" aria-modal="true" aria-labelledby="obTitle">
        <h2 id="obTitle">${escapeHtml(t("onboard.title"))}</h2>
        <p class="ts-intro">${escapeHtml(t("onboard.intro"))}</p>
        <span class="setting-handle"><span class="setting-handle-at" aria-hidden="true">@</span><input type="text" id="obHandle" class="setting-input" maxlength="24" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="${escapeAttribute(t("settings.handle"))}"></span>
        <span class="setting-field-status" id="obStatus" aria-live="polite"></span>
        <fieldset class="onboard-quem">
          <legend>${escapeHtml(t("onboard.who"))}</legend>
          ${opcao("eu", "onlyMe", true)}
          ${opcao("todos", "public", false)}
        </fieldset>
        <p class="ts-hint">${escapeHtml(t("onboard.whoNote"))}</p>
        <div class="onboard-actions">
          <button type="button" data-ob-save disabled>${escapeHtml(t("onboard.save"))}</button>
          <button type="button" class="secondary" data-ob-skip>${escapeHtml(t("onboard.skip"))}</button>
        </div>
      </section>`;
    document.body.appendChild(modal);
    document.body.classList.add("preview-open");
    const input = modal.querySelector("#obHandle");
    const status = modal.querySelector("#obStatus");
    const saveBtn = modal.querySelector("[data-ob-save]");
    function setStatus(key, kind) {
      status.textContent = key ? t(key) : "";
      status.className = "setting-field-status" + (kind ? " is-" + kind : "");
    }
    const esc = (e) => { if (e.key === "Escape") close(); };
    const close = () => {
      document.removeEventListener("keydown", esc);
      modal.remove();
      document.body.classList.remove("preview-open");
      resolve();
    };
    document.addEventListener("keydown", esc);

    // Mesma dança do settings.js: normaliza no input, checa no servidor com
    // debounce, e só habilita o salvar com o veredito do valor ATUAL.
    let checkT = null;
    let usable = false;
    input.addEventListener("input", () => {
      const norm = normalizeHandle(input.value);
      if (input.value !== norm) input.value = norm;
      usable = false; saveBtn.disabled = true;
      clearTimeout(checkT);
      if (!norm) { setStatus("", ""); return; }
      if (norm.length < 3) { setStatus("settings.handleShort", "warn"); return; }
      setStatus("settings.handleChecking", "");
      checkT = setTimeout(async () => {
        const avail = await handleAvailable(norm);
        if (input.value !== norm) return; // já digitou outra coisa
        if (avail === false) { setStatus("settings.handleTaken", "bad"); return; }
        // null = erro de rede na checagem: deixa tentar — o 409 do push decide.
        usable = true; saveBtn.disabled = false;
        setStatus(avail === true ? "settings.handleAvailable" : "", avail === true ? "good" : "");
      }, 500);
    });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !saveBtn.disabled) saveBtn.click(); });

    saveBtn.addEventListener("click", async () => {
      if (!usable) return;
      const h = normalizeHandle(input.value);
      if (h.length < 3) return;
      saveBtn.disabled = true;
      setProfile({ handle: h, isPublic: modal.querySelector('[name="obQuem"][value="todos"]').checked });
      const res = await pushProfile();
      if (res && res.ok) { close(); return; }
      // Falhou: desfaz o @ local — senão fica um @ NÃO reservado no aparelho,
      // aparentando salvo (e o dono de verdade dele ficaria bloqueado aqui). A
      // visibilidade volta junto: sem @ salvo, ninguém escolheu ficar público.
      setProfile({ handle: "", isPublic: false });
      if (res && res.error === "taken") { usable = false; setStatus("settings.handleTaken", "bad"); }
      else { saveBtn.disabled = false; setStatus("onboard.error", "warn"); }
    });
    modal.querySelector("[data-ob-skip]").addEventListener("click", close);
    input.focus();
  });
})();
