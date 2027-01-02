// Página de Configurações (settings.html). Espelha as preferências que também
// ficam no topo (tema/idioma/moeda) + toggles próprios (cores por jogo, modo
// sensível). Toda a lógica/persistência vive no shared.js; aqui só liga os controles.
(function () {
  const shared = window.TCGShared;
  if (!shared) return;
  const root = document.getElementById("settingsRoot");
  if (!root) return;

  // --- Perfil (nome + @handle + visibilidade). Por ora local (sem backend). ---
  const nameInput = document.getElementById("profileName");
  const handleInput = document.getElementById("profileHandle");
  const nameCount = document.getElementById("nameCount");
  const handleCount = document.getElementById("handleCount");
  const publicToggle = document.getElementById("publicToggle");
  const showValuesToggle = document.getElementById("showValuesToggle");
  const showValuesRow = document.getElementById("showValuesRow");
  const urlRow = document.getElementById("profileUrlRow");
  const urlInput = document.getElementById("profileUrl");
  const urlCopy = document.getElementById("profileUrlCopy");
  if (nameInput && handleInput) {
    const p0 = shared.getProfile();
    nameInput.value = p0.displayName || "";
    handleInput.value = p0.handle || "";

    function refreshProfile() {
      const p = shared.getProfile();
      if (nameCount) nameCount.textContent = (p.displayName || "").length + "/24";
      if (handleCount) handleCount.textContent = (p.handle || "").length + "/24";
      publicToggle.setAttribute("aria-checked", String(p.isPublic));
      showValuesToggle.setAttribute("aria-checked", String(p.showValues));
      showValuesRow.hidden = !p.isPublic;
      const ready = p.isPublic && !!p.handle;
      urlRow.hidden = !ready;
      if (ready) urlInput.value = "https://sleevu.app/users/" + p.handle;
    }

    // Status do @ (disponível / em uso / salvo) + sincroniza o perfil na nuvem.
    const handleStatus = document.getElementById("handleStatus");
    function setStatus(key, kind) {
      if (!handleStatus) return;
      handleStatus.textContent = key ? shared.t(key) : "";
      handleStatus.className = "setting-field-status" + (kind ? " is-" + kind : "");
    }
    let profT;
    function scheduleSync() { clearTimeout(profT); profT = setTimeout(runSync, 600); }
    async function runSync() {
      const h = shared.getProfile().handle;
      if (!h) { setStatus("", ""); return; }
      if (h.length < 3) { setStatus("settings.handleShort", "warn"); return; }
      setStatus("settings.handleChecking", "");
      const avail = await shared.handleAvailable(h);
      if (avail === false) { setStatus("settings.handleTaken", "bad"); return; }
      const res = await shared.pushProfile();
      if (res && res.ok) { setStatus("settings.handleSaved", "good"); }
      else if (res && res.error === "taken") { setStatus("settings.handleTaken", "bad"); }
      else if (res && res.error === "auth") { setStatus("settings.handleLogin", "warn"); }
      else { setStatus(avail === true ? "settings.handleAvailable" : "", avail === true ? "good" : ""); }
    }

    nameInput.addEventListener("input", () => { shared.setProfile({ displayName: nameInput.value }); refreshProfile(); scheduleSync(); });
    handleInput.addEventListener("input", () => {
      const norm = shared.normalizeHandle(handleInput.value);
      if (handleInput.value !== norm) handleInput.value = norm; // descarta caracteres inválidos
      shared.setProfile({ handle: norm });
      refreshProfile();
      scheduleSync();
    });
    publicToggle.addEventListener("click", () => {
      const liga = !shared.getProfile().isPublic;
      // Ligar diz ANTES o que fica à vista (2026-12-23, docs/RISCOS-MENORES.md):
      // a tela do @ já explica isso no primeiro login, e aqui era um toque só.
      if (liga && !confirm(shared.t("settings.publicWarn"))) return;
      const p = shared.setProfile({ isPublic: liga });
      refreshProfile();
      scheduleSync();
      // Desligar tira a página do ar NA HORA (2026-12-23). Só a Coleção e as
      // Vendas chamavam o publishProfile: quem desligava aqui e não voltava lá
      // seguia com o perfil aberto pra qualquer um. Privado não monta conteúdo,
      // por isso a lista vazia. Falhando a rede, a Coleção repete.
      if (!p.isPublic) shared.publishProfile([], {}, null, true);
    });
    showValuesToggle.addEventListener("click", () => { shared.setProfile({ showValues: !shared.getProfile().showValues }); refreshProfile(); scheduleSync(); });
    if (urlCopy) urlCopy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(urlInput.value);
        // ✓ por 1,2 s trocando o SVG (classe .is-ok), não o texto do botão.
        urlCopy.classList.add("is-ok");
        setTimeout(() => { urlCopy.classList.remove("is-ok"); }, 1200);
      } catch (e) { /* ignora */ }
    });
    refreshProfile();
  }

  // Tema — aplica na hora; o botão do topo se sincroniza via evento "sleevu:theme".
  // O select mostra a PREFERÊNCIA (auto/claro/escuro), não o tema efetivo — em
  // "auto" o site segue o sistema e o select continua dizendo "Automático".
  const theme = document.getElementById("settingTheme");
  if (theme) {
    theme.value = shared.getThemePref();
    theme.addEventListener("change", () => shared.setTheme(theme.value));
    document.addEventListener("sleevu:theme", () => { theme.value = shared.getThemePref(); });
  }

  // Notificações: aviso semanal de quedas da wishlist (web push; precisa de conta
  // e da permissão do navegador). O estado real vem da assinatura do SW.
  const pushToggle = document.getElementById("pushWishToggle");
  if (pushToggle && shared.pushWishlist) {
    const syncPush = async () => pushToggle.setAttribute("aria-checked", String(await shared.pushWishlist.isOn()));
    if (!shared.pushWishlist.supported()) {
      pushToggle.disabled = true;
      pushToggle.title = shared.t("settings.pushUnsupported");
    } else {
      syncPush();
      pushToggle.addEventListener("click", async () => {
        pushToggle.disabled = true;
        try {
          const on = await shared.pushWishlist.isOn();
          const r = on ? await shared.pushWishlist.disable() : await shared.pushWishlist.enable();
          if (r === "auth") alert(shared.t("settings.pushNeedLogin"));
          else if (r === "denied") alert(shared.t("settings.pushDenied"));
          else if (r === "error") alert(shared.t("settings.pushError"));
          await syncPush();
        } finally {
          pushToggle.disabled = false; // nunca deixa o switch travado
        }
      });
    }
  }

  // Idioma e moeda — recarregam (re-renderizam tudo).
  const lang = document.getElementById("settingLang");
  if (lang) {
    lang.value = shared.getLanguage();
    lang.addEventListener("change", () => shared.setLanguage(lang.value));
  }
  const currency = document.getElementById("settingCurrency");
  if (currency) {
    currency.value = shared.getCurrency();
    currency.addEventListener("change", () => shared.setCurrency(currency.value));
  }
  // Idioma das CARTAS (eixo Todas/PT/EN/JA/ZH) — também recarrega: o valor
  // decide quais chunks de catálogo o game.js injeta.
  const cardLang = document.getElementById("settingCardLang");
  if (cardLang) {
    cardLang.value = shared.getCardLang();
    cardLang.addEventListener("change", () => shared.setCardLang(cardLang.value));
  }

  // Cores por jogo — liga/desliga o accent por jogo (pref local).
  const gameColors = document.getElementById("gameColorsToggle");
  if (gameColors) {
    const sync = () => {
      const on = shared.gameColorsEnabled();
      gameColors.setAttribute("aria-checked", String(on));
      root.classList.toggle("colors-off", !on); // esmaece as amostras de cor
    };
    sync();
    gameColors.addEventListener("click", () => { shared.setGameColors(!shared.gameColorsEnabled()); sync(); });
  }

  // Modo Colecionador — esconde valores/preços no site todo (o mesmo do olho no
  // header). Fica em sincronia com ele pelo evento "sleevu:collector".
  const collector = document.getElementById("collectorModeToggle");
  if (collector) {
    const sync = () => collector.setAttribute("aria-checked", String(shared.collectorModeEnabled()));
    sync();
    collector.addEventListener("click", () => { shared.setCollectorMode(!shared.collectorModeEnabled()); sync(); });
    document.addEventListener("sleevu:collector", sync); // reflete a troca feita pelo olho do header
  }

  // Agrupar versões — uma carta = um tile nas grades de catálogo (o + abre o
  // card pra escolher Normal/Foil…). As páginas leem a preferência no boot;
  // quem estiver numa grade aberta vê o efeito na próxima navegação.
  const groupVariants = document.getElementById("groupVariantsToggle");
  if (groupVariants) {
    const sync = () => groupVariants.setAttribute("aria-checked", String(shared.groupVariantsEnabled()));
    sync();
    groupVariants.addEventListener("click", () => { shared.setGroupVariants(!shared.groupVariantsEnabled()); sync(); });
  }

  // Pokédex automática: carta de Pokémon adicionada marca o Pokémon como "já tenho".
  const dexAuto = document.getElementById("dexAutoMarkToggle");
  if (dexAuto) {
    const sync = () => dexAuto.setAttribute("aria-checked", String(shared.dexAutoMarkEnabled()));
    sync();
    dexAuto.addEventListener("click", () => { shared.setDexAutoMark(!shared.dexAutoMarkEnabled()); sync(); });
  }

  // UI Editor (experimental) — liga/desliga e recarrega (o script é injetado no boot).
  const uiEditor = document.getElementById("uiEditorToggle");
  if (uiEditor) {
    // A linha só aparece pra quem já liga o editor ou chegou com ?uieditor=1
    // (ver o comentário no settings.html) — visitante não vê ferramenta de dev.
    const row = document.getElementById("uiEditorRow");
    let pelaUrl = false;
    try { pelaUrl = new URLSearchParams(window.location.search).get("uieditor") === "1"; } catch (e) { /* ignora */ }
    if (row) row.hidden = !(shared.uiEditorEnabled() || pelaUrl);
    uiEditor.setAttribute("aria-checked", String(shared.uiEditorEnabled()));
    uiEditor.addEventListener("click", () => {
      shared.setUiEditor(!shared.uiEditorEnabled());
      window.location.reload();
    });
  }

  // Privacidade: opt-out da medição de audiência. Sem reload — o logPageview
  // desta página já rodou, e o efeito vale da próxima navegação em diante.
  const analytics = document.getElementById("analyticsToggle");
  if (analytics) {
    const sync = () => analytics.setAttribute("aria-checked", String(shared.hasConsent("analytics")));
    sync();
    analytics.addEventListener("click", () => {
      shared.setConsent("analytics", !shared.hasConsent("analytics"));
      sync();
    });
  }

  // Anúncios personalizados — opt-IN (padrão desligado; ver CONSENT_DEFAULT no
  // shared.js). Mexer aqui também conta como "respondeu": o aviso do catálogo
  // (src/ads.js) não pergunta de novo a quem já escolheu nas Configurações.
  const ads = document.getElementById("adsToggle");
  if (ads) {
    const sync = () => ads.setAttribute("aria-checked", String(shared.hasConsent("ads")));
    sync();
    ads.addEventListener("click", () => {
      shared.setConsent("ads", !shared.hasConsent("ads"));
      shared.setConsent("adsDecidido", true);
      sync();
    });
  }

  // Preço da Comunidade — opt-out do envio anônimo (padrão ligado). Sem reload:
  // a próxima anotação de preço já respeita a escolha.
  const community = document.getElementById("communityToggle");
  if (community) {
    const sync = () => community.setAttribute("aria-checked", String(shared.communityPricesEnabled()));
    sync();
    community.addEventListener("click", () => {
      shared.setCommunityPrices(!shared.communityPricesEnabled());
      sync();
    });
  }

  // Modo sensível — borra os valores de portfólio/coleção.
  const sensitive = document.getElementById("sensitiveToggle");
  if (sensitive) {
    const sync = () => sensitive.setAttribute("aria-checked", String(shared.sensitiveEnabled()));
    sync();
    sensitive.addEventListener("click", () => { shared.setSensitive(!shared.sensitiveEnabled()); sync(); });
  }
  // O que a moderação tirou do ar, com o motivo e o pedido de revisão. O aviso
  // (src/aviso-moderacao.js) aparece uma vez; aqui fica enquanto durar.
  const mod = window.TCGModeracao;
  if (mod && shared.getSession()) mod.fora().then((itens) => {
    if (!itens || !itens.length) return;
    const esc = shared.escapeHtml;
    const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const sec = document.getElementById("settingsModeracao");
    sec.querySelector("[data-mod-lista]").innerHTML = itens.map((x) => `<div class="den-linha">
        <div><strong>${esc(mod.nome(x))}</strong><span>${esc(shared.t("mod.desde", { data: mod.data(x), motivo: maiuscula(mod.motivo(x)) }))}</span></div>
        <a class="secondary setting-open" href="${shared.escapeAttribute(mod.revisao([x]))}">${esc(shared.t("mod.pedir"))}</a>
      </div>`).join("");
    sec.hidden = false;
  });
  // Pessoas bloqueadas (src/denuncia.js): a seção só aparece com conta.
  if (window.TCGDenuncia) window.TCGDenuncia.lista(document.getElementById("settingsBlocked"));

  // Sair dos outros aparelhos (2027-01-01): o "Sair" vale só pra este, e aqui fica a
  // saída pro celular perdido e pro computador que não é da pessoa.
  async function saiDosOutros() {
    const pede = (rota, method) => shared.authedFetch(rota, { method });
    try {
      // As chaves que levam a conta pro celular novo (src/app-casca.js) abrem a conta
      // sem sessão nenhuma: saem antes, e todas. A deste aparelho o app refaz na próxima
      // tela, porque a anotação dela sai primeiro. Poupar a anotada não servia: depois de
      // sair e entrar de novo, ela pode ser uma que não está mais aqui.
      // 404 = desligadas no Supabase, ou chave que já saiu por outro lado.
      const foi = (r) => r.ok || r.status === 404;
      const chaves = await pede("/auth/v1/passkeys", "GET");
      if (!foi(chaves)) return false;
      localStorage.removeItem("sleevu-app-chave");
      for (const k of chaves.ok ? await chaves.json() : []) {
        if (!foi(await pede(`/auth/v1/passkeys/${k.id}`, "DELETE"))) return false;
      }
      if (!(await pede("/auth/v1/logout?scope=others", "POST")).ok) return false;
    } catch (e) { return false; }
    try {
      // E o aviso de queda de preço para de chegar no celular que saiu.
      const reg = await navigator.serviceWorker.getRegistration();
      const aqui = reg && reg.pushManager && await reg.pushManager.getSubscription();
      await pede(`/rest/v1/push_subs?endpoint=neq.${encodeURIComponent(aqui ? aqui.endpoint : "")}`, "DELETE");
    } catch (e) { /* já saíram; o aviso é um por semana */ }
    return true;
  }
  const outros = document.getElementById("outrosAparelhos");
  if (outros && shared.getSession()) {
    const botao = outros.querySelector("button");
    const recado = outros.querySelector("[role=status]");
    outros.hidden = false;
    botao.addEventListener("click", async () => {
      botao.disabled = true;
      recado.className = "setting-field-status";
      recado.textContent = shared.t("sair.titulo");
      const ok = await saiDosOutros();
      botao.disabled = false;
      recado.className = `setting-field-status is-${ok ? "good" : "bad"}`;
      recado.textContent = shared.t(ok ? "settings.othersDone" : "settings.othersFail");
    });
  }

  // Zona de perigo: mesmo fluxo (com confirmações) que morava no menu do usuário.
  const delBtn = document.getElementById("deleteAccountBtn");
  if (delBtn) delBtn.addEventListener("click", () => { if (shared.deleteAccountFlow) shared.deleteAccountFlow(); });
})();