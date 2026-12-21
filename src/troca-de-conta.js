// Outra conta entrou num aparelho que já tem cartas (2026-12-21, fase 1E do
// docs/PLANO-ROBUSTEZ-2026-12.md; decisão do Fernando: PERGUNTAR).
//
// O login mescla o que está no aparelho com a conta, de propósito: é assim que
// quem marcou cartas sem conta não perde nada ao criar uma. Só que num aparelho
// dividido as cartas de uma pessoa iam parar na conta da outra, sem aviso.
//
// Só baixa quando o dono do aparelho (a última conta que sincronizou aqui) não
// é quem está entrando, ou quando há cartas guardadas à espera desta conta. O
// shared.js (resolveTroca) espera a resposta antes de falar com a nuvem.
//
//   - Juntar: o que está aqui segue no lugar e o login mescla, como sempre.
//   - Manter separadas: as chaves da outra conta mudam de nome
//     (tcg-aparte-<conta>|<chave>) e voltam quando ela entrar de novo. Nunca
//     são apagadas: pode haver ali edição que não chegou a subir. O prefixo
//     segue "tcg-" pra passar pelas migrações de id e pelo "apagar dados".
(function () {
  const S = window.TCGShared;
  if (!S || !S._nucleo) return;
  const { syncKeysFor, localSnapshot, writeSnapshot, mergeData, rehydrateCrossTab, flushWrites, donoDoAparelho, assumeAparelho, GAME_SLUGS } = S._nucleo;
  const { t, escapeHtml } = S;
  const ls = window.localStorage;
  const prefixo = (uid) => `tcg-aparte-${uid}|`;
  const chaves = () => [...new Set(GAME_SLUGS.flatMap((g) => Object.values(syncKeysFor(g))))];

  // Mudar de nome não pode perder o dado: se o novo não couber, o velho volta.
  function muda(de, para) {
    const v = ls.getItem(de);
    if (v == null) return;
    const antes = ls.getItem(para);
    ls.removeItem(de);
    try { ls.setItem(para, v); } catch (e) {
      if (antes != null) ls.setItem(para, antes);
      ls.setItem(de, v);
      throw e;
    }
  }

  // Tem algo que a pessoa marcou? Loja vazia guarda { items: {}, updatedAt },
  // que não é nada. Preço e histórico sozinhos não valem uma pergunta.
  const temItem = (v) => (Array.isArray(v) ? v.length > 0
    : v && typeof v === "object" ? Object.keys(v).some((k) => !/^(updatedAt|deleted|t)$/.test(k) && temItem(v[k])) : Number(v) > 0);
  const temDado = (snap) => Object.keys(snap).some((k) => !/Meta$|^(prices|history2|tags)$/.test(k) && temItem(snap[k]));
  const copias = (col) => Object.values(col || {}).reduce((n, porVersao) => n + Object.values(porVersao || {}).reduce((a, porEstado) =>
    a + Object.values(porEstado || {}).reduce((b, q) => b + (Number(q) || 0), 0), 0), 0);

  function pergunta(n) {
    return new Promise((resolve) => {
      const foco = document.activeElement;
      const modal = document.createElement("div");
      modal.id = "trocaContaModal";
      modal.className = "ts-modal";
      modal.innerHTML = `
        <div class="ts-backdrop"></div>
        <section class="ts-panel" role="alertdialog" aria-modal="true" aria-labelledby="trocaTitulo" aria-describedby="trocaTexto trocaNota">
          <h2 id="trocaTitulo">${escapeHtml(t("troca.contaTitulo"))}</h2>
          <p class="ts-intro" id="trocaTexto">${escapeHtml(t("troca.contaTexto", { n }))}</p>
          <p class="ts-hint" id="trocaNota">${escapeHtml(t("troca.contaNota"))}</p>
          <div class="onboard-actions">
            <button type="button" data-junta="0">${escapeHtml(t("troca.contaSeparar"))}</button>
            <button type="button" class="secondary" data-junta="1">${escapeHtml(t("troca.contaJuntar"))}</button>
          </div>
        </section>`;
      // Sem Escape nem clique fora: as duas saídas mudam onde as cartas ficam,
      // então quem escolhe é a pessoa. Fechar a página deixa tudo como estava, e
      // a pergunta volta na próxima.
      modal.addEventListener("keydown", (e) => {
        if (e.key !== "Tab") return;
        const b = [...modal.querySelectorAll("button")];
        e.preventDefault();
        b[(b.indexOf(document.activeElement) + 1) % b.length].focus();
      });
      modal.addEventListener("click", (e) => {
        const b = e.target.closest("[data-junta]");
        if (!b) return;
        modal.remove();
        document.body.classList.remove("preview-open");
        if (foco && foco.focus) foco.focus();
        resolve(b.dataset.junta === "1");
      });
      document.body.classList.add("preview-open");
      document.body.appendChild(modal);
      const primeiro = modal.querySelector("button");
      if (primeiro) primeiro.focus();
    });
  }

  // true = o aparelho já é desta conta e o login pode seguir.
  window.TCGTroca = async function (uid) {
    flushWrites();
    const dono = donoDoAparelho();
    const outra = !!dono && dono !== uid;
    let junta = true;
    if (outra) {
      const snaps = GAME_SLUGS.map((g) => localSnapshot(g));
      junta = snaps.some(temDado) && await pergunta(snaps.reduce((n, s) => n + copias(s.collection), 0));
      if (donoDoAparelho() === uid) return true; // respondida em outra aba
      flushWrites();
    }
    try {
      if (!junta) chaves().forEach((k) => muda(k, prefixo(dono) + k));
      const p = prefixo(uid);
      const guardadas = Object.keys(ls).filter((k) => k.startsWith(p));
      if (guardadas.length) {
        const daqui = junta ? GAME_SLUGS.map((g) => [g, localSnapshot(g)]) : [];
        guardadas.forEach((k) => muda(k, k.slice(p.length)));
        daqui.forEach(([g, snap]) => writeSnapshot(mergeData(localSnapshot(g), snap), g));
      }
    } catch (e) { return false; }
    if (outra) {
      // O @ e a cópia pronta das cartas são da outra conta: sem isto, conta sem
      // perfil herdava o nome de quem usou o aparelho antes.
      ls.removeItem("tcg-collector-profile-v1");
      try { await window.caches.delete("tcg-colecao-v1"); } catch (e) { /* sem Cache Storage */ }
    }
    assumeAparelho(uid);
    rehydrateCrossTab(null); // as lojas em memória ainda tinham as cartas de antes
    return true;
  };
})();
