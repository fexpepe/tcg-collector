// Controle dos pais, nas Configurações (2026-12-25): o responsável marca os
// jogos que podem aparecer neste aparelho e tranca a escolha com um PIN. Quem
// some com os outros é o src/escondidos.js.
//
// Vale no APARELHO (o navegador e o app contam como dois), e não na conta: quem
// usa o Sleevu sem conta também precisa dele, e a conta é da criança, que muda
// qualquer coisa que more nela.
//
// O PIN tranca a tela, e só. Quem apaga os dados do site desliga o controle, e
// é também a saída de quem esqueceu o PIN: a página /parents diz as duas coisas.
(function () {
  const shared = window.TCGShared;
  const site = window.SLEEVU || {};
  const sec = document.getElementById("settingsPais");
  if (!shared || !sec) return;
  // Sem o registro dos jogos ou sem o cofre do navegador (página fora do https)
  // o botão não teria o que fazer.
  if (!site.enderecos || !(window.crypto && window.crypto.subtle)) { sec.hidden = true; return; }
  const { t, tn, escapeHtml: esc, escapeAttribute: escA } = shared;

  const CHAVE = "sleevu-responsavel-v1";              // o src/theme.js e o src/escondidos.js leem esta
  const TENTATIVAS = "sleevu-responsavel-tentativas"; // à parte: mexer na de cima recarrega as outras abas

  // <regras> (tests/responsavel.test.mjs)
  const PIN = /^\d{4}$/;
  const MAX_ERROS = 5, ESPERA = 60000;
  // Segundos até poder tentar de novo; 0 = pode. O teto é pro relógio atrasado
  // no aparelho não virar uma espera de anos.
  const falta = (tent, agora) => {
    const ms = ((tent && tent.ate) || 0) - agora;
    return ms > 0 && ms <= ESPERA ? Math.ceil(ms / 1000) : 0;
  };
  const errou = (tent, agora) => {
    const erros = ((tent && tent.erros) || 0) + 1;
    return erros >= MAX_ERROS ? { erros: 0, ate: agora + ESPERA } : { erros };
  };
  // O PIN não fica escrito no aparelho: muita gente usa o do celular ou o do
  // banco. Fica o resumo, com sal e muitas voltas.
  async function resumo(pin, sal) {
    const enc = new TextEncoder();
    const chave = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(sal), iterations: 200000 }, chave, 256);
    return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  // O registro que fica no aparelho. `urls` são os endereços dos liberados, e
  // `vintage` diz se algum é de jogo antigo: as páginas estáticas não têm a
  // tabela dos jogos. A conta é por endereço, e não por jogo, porque o One Piece
  // está em atividade e tem duas linhas antigas.
  async function registro(jogos, pin, { enderecos, vintageDoJogo }) {
    const sal = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    const meus = enderecos.filter((e) => jogos.includes(e[1]));
    return { v: 1, jogos, urls: meus.map((e) => e[0]), vintage: meus.some((e) => vintageDoJogo(e[1], e[2])), sal, pin: await resumo(pin, sal) };
  }
  // </regras>

  const leJSON = (k) => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const ligado = () => { const r = leJSON(CHAVE); return r && Array.isArray(r.jogos) && r.jogos.length ? r : null; };

  // Um jogo pode ter mais de um endereço (as linhas antigas do One Piece e do
  // Naruto): a escolha é por jogo, e os outros nomes vêm embaixo do dele.
  const nomeDo = (g) => (site.games[g] || {}).name || g;
  function lista() {
    const jogos = [...new Set(site.enderecos.map((e) => e[1]))].map((g) => ({
      g, nome: nomeDo(g), vintage: site.vintageDoJogo(g),
      linhas: site.enderecos.filter((e) => e[1] === g && e[2]).map((e) => ((shared.GAME_LINES[g] || {})[e[2]] || {}).label).filter(Boolean)
    }));
    return jogos.sort((a, b) => a.nome.localeCompare(b.nome, shared.getLocale()));
  }
  const emLista = (nomes) => {
    try { return new Intl.ListFormat(shared.getLocale(), { type: "conjunction" }).format(nomes); } catch (e) { return nomes.join(", "); }
  };

  // ── A seção ───────────────────────────────────────────────────────────────
  // O estado fica à vista de quem usa o aparelho, sem PIN: a criança também tem
  // de saber que o controle está ligado.
  const POUCOS = 6;
  function pinta() {
    const r = ligado();
    if (!r) return; // o HTML já diz "desligado"
    const nomes = lista().filter((j) => r.jogos.includes(j.g)).map((j) => j.nome);
    const estado = sec.querySelector("[data-pais-estado]");
    const botao = sec.querySelector("[data-pais-abre]");
    estado.removeAttribute("data-i18n");
    estado.innerHTML = `<b>${esc(t("pais.ligado"))}</b> ${esc(nomes.length <= POUCOS
      ? tn("pais.aparece", nomes.length, { nomes: emLista(nomes) }) : t("pais.aparecem", { n: nomes.length }))}`;
    botao.setAttribute("data-i18n", "pais.mudar");
    botao.textContent = t("pais.mudar");
  }

  // ── A caixa ───────────────────────────────────────────────────────────────
  const campoPin = (nome, rotulo) => `<label class="setting-pais-campo"><span>${esc(rotulo)}</span>
      <input class="list-input" name="${nome}" type="text" inputmode="numeric" maxlength="4" autocomplete="off" data-1p-ignore data-lpignore="true" required></label>`;
  const pe = (acao, voltar) => `<p class="den-erro" role="alert" hidden></p>
      <div class="list-modal-foot">
        <button type="submit" class="cta">${esc(acao)}</button>
        <button type="button" class="lst-mini" ${voltar ? "data-pais-volta" : "data-pais-fecha"}>${esc(t(voltar ? "pais.voltar" : "action.cancel"))}</button>
      </div>`;

  function abre(botao) {
    const wrap = document.createElement("div");
    wrap.className = "list-modal";
    wrap.innerHTML = '<div class="list-modal-box den-caixa" role="dialog" aria-modal="true" aria-labelledby="paisTitulo" tabindex="-1"></div>';
    document.body.appendChild(wrap);
    document.body.classList.add("preview-open");
    const caixa = wrap.firstElementChild;
    const jogos = lista();
    let reg = ligado();
    let marcados = new Set(reg ? reg.jogos : []);
    let pinCerto = ""; // o PIN aceito agora há pouco: salvar não pede de novo

    const fecha = () => {
      wrap.remove();
      document.body.classList.remove("preview-open");
      document.removeEventListener("keydown", tecla, true);
      if (botao.isConnected) botao.focus();
    };
    const tecla = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); fecha(); return; }
      if (e.key !== "Tab") return;
      const ls = [...caixa.querySelectorAll("a[href], button, input")].filter((x) => !x.disabled);
      const i = ls.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === ls.length - 1) { e.preventDefault(); ls[e.shiftKey ? ls.length - 1 : 0].focus(); }
    };
    document.addEventListener("keydown", tecla, true);
    const erro = (texto) => {
      const p = caixa.querySelector(".den-erro");
      p.hidden = !texto;
      p.textContent = texto || "";
    };
    const mostra = (html) => {
      caixa.innerHTML = html;
      caixa.scrollTop = 0;
      (caixa.querySelector('input[type="text"]') || caixa).focus();
    };

    const pedePin = () => mostra(`<h2 id="paisTitulo">${esc(t("pais.pin.titulo"))}</h2>
      <form data-pais="pin">${campoPin("pin", t("pais.pin.campo"))}${pe(t("pais.continuar"))}</form>
      <a class="setting-pais-link" href="parents#pin">${esc(t("pais.pin.esqueci"))}</a>`);

    const conta = () => esc(tn("pais.jogos.conta", marcados.size));
    const linha = (j) => `<label class="den-op"><input type="checkbox" value="${escA(j.g)}"${marcados.has(j.g) ? " checked" : ""}>
        <span>${esc(j.nome)}${j.linhas.length ? `<small>${esc(t("pais.tambem", { nomes: emLista(j.linhas) }))}</small>` : ""}</span></label>`;
    const grupo = (titulo, vintage) => `<fieldset class="den-motivos setting-pais-grupo"><legend>${esc(titulo)}</legend>
        ${jogos.filter((j) => j.vintage === vintage).map(linha).join("")}</fieldset>`;
    const escolhe = () => mostra(`<h2 id="paisTitulo">${esc(t("pais.jogos.titulo"))}</h2>
      <p class="list-modal-hint">${esc(t("pais.jogos.nota"))}</p>
      <form data-pais="jogos">
        ${reg ? `<div class="den-pe"><button type="button" class="lst-mini" data-pais-desliga>${esc(t("pais.desligar"))}</button></div>` : ""}
        <div class="den-pe">
          <button type="button" class="lst-mini" data-pais-todos>${esc(t("pais.jogos.todos"))}</button>
          <button type="button" class="lst-mini" data-pais-nenhum>${esc(t("pais.jogos.nenhum"))}</button>
        </div>
        ${grupo(t("nav.games"), false)}${grupo(t("hub.vintage"), true)}
        <div class="setting-pais-pe"><p data-pais-conta role="status">${conta()}</p>${pe(t(reg ? "pais.salvar" : "pais.continuar"))}</div>
      </form>`);

    const mudou = () => { erro(""); caixa.querySelector("[data-pais-conta]").innerHTML = conta(); };

    const criaPin = () => mostra(`<h2 id="paisTitulo">${esc(t("pais.novo.titulo"))}</h2>
      <p class="list-modal-hint">${esc(t("pais.novo.nota"))}</p>
      <form data-pais="novo">${campoPin("pin", t("pais.pin.campo"))}${campoPin("outra", t("pais.novo.repete"))}${pe(t("pais.ligar"), true)}</form>`);

    async function salva(pin) {
      const novo = await registro(jogos.map((j) => j.g).filter((g) => marcados.has(g)), pin, site);
      try { localStorage.setItem(CHAVE, JSON.stringify(novo)); } catch (e) { erro(t("pais.erro.guardar")); return; }
      location.reload(); // a página volta já sem os jogos escondidos
    }

    const envia = {
      async pin(f) {
        const agora = Date.now();
        const s = falta(leJSON(TENTATIVAS), agora);
        if (s) { erro(tn("pais.erro.espera", s)); return; }
        if (PIN.test(f.pin.value) && await resumo(f.pin.value, reg.sal) === reg.pin) {
          try { localStorage.removeItem(TENTATIVAS); } catch (e) { /* ignora */ }
          pinCerto = f.pin.value;
          escolhe();
          return;
        }
        const tent = errou(leJSON(TENTATIVAS), agora);
        try { localStorage.setItem(TENTATIVAS, JSON.stringify(tent)); } catch (e) { /* ignora */ }
        f.pin.value = "";
        f.pin.focus();
        erro(tent.ate ? tn("pais.erro.espera", falta(tent, agora)) : t("pais.erro.pin"));
      },
      jogos() {
        if (!marcados.size) { erro(t("pais.erro.nenhum")); return null; }
        return reg ? salva(pinCerto) : criaPin();
      },
      novo(f) {
        if (!PIN.test(f.pin.value)) { erro(t("pais.erro.quatro")); f.pin.focus(); return null; }
        if (f.pin.value !== f.outra.value) { erro(t("pais.erro.diferente")); f.outra.value = ""; f.outra.focus(); return null; }
        return salva(f.pin.value);
      }
    };
    wrap.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target, enviar = f.querySelector("[type=submit]");
      if (enviar.disabled) return;
      enviar.disabled = true;
      erro("");
      try { await envia[f.dataset.pais](f); } catch (err) { erro(t("pais.erro.guardar")); }
      enviar.disabled = false;
    });
    wrap.addEventListener("change", (e) => {
      if (e.target.type !== "checkbox") return;
      if (e.target.checked) marcados.add(e.target.value); else marcados.delete(e.target.value);
      mudou();
    });
    wrap.addEventListener("click", (e) => {
      const em = (a) => e.target.closest(`[data-pais-${a}]`);
      if (e.target === wrap || em("fecha")) { fecha(); return; }
      if (em("volta")) { escolhe(); return; }
      if (em("desliga")) {
        try { localStorage.removeItem(CHAVE); } catch (err) { /* ignora */ }
        location.reload();
        return;
      }
      if (!em("todos") && !em("nenhum")) return;
      marcados = new Set(em("todos") ? jogos.map((j) => j.g) : []);
      caixa.querySelectorAll('input[type="checkbox"]').forEach((c) => { c.checked = marcados.has(c.value); });
      mudou();
    });

    if (reg) pedePin(); else escolhe();
  }

  pinta();
  sec.querySelector("[data-pais-abre]").addEventListener("click", (e) => abre(e.currentTarget));
})();
