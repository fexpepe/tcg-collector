// Popup do coletor de imagens: escolhe a lista, liga e pausa a busca, mostra
// o progresso e abre a revisão. Quem busca é a aba da loja (suruga.js no
// Suruga-ya, depois loja.js no Mercari); quem decide a foto de cada carta é
// a revisão (revisao.html).
(() => {
  const N = globalThis.SLVImagens;
  const ST = chrome.storage.local;
  const $ = (id) => document.getElementById(id);
  const msg = (t, erro) => { $("msg").textContent = t || ""; $("msg").classList.toggle("erro", !!erro); };
  const NOME_LOJA = { suruga: "Suruga-ya", mercari: "Mercari" };

  async function desenha() {
    const { lista, quer = {}, estado = {}, etapa } = await ST.get(["lista", "quer", "estado", "etapa"]);
    $("listaNome").textContent = lista ? lista.nome : "nenhuma lista";
    $("listaInfo").textContent = lista ? "(" + lista.cartas.length + " cartas)" : "";
    $("liga").disabled = !lista;
    $("revisar").disabled = !lista;
    $("recomecar").disabled = !lista;
    $("liga").textContent = quer.rodar ? "Pausar" : "Iniciar";
    const mesma = lista && estado.lista === N.idDaLista(lista);
    $("loja").dataset.fase = quer.rodar ? estado.fase || "esperando" : mesma && estado.fase === "fim" ? "fim" : mesma && estado.fase === "erro" ? "erro" : "";
    $("estado").textContent = quer.rodar || (mesma && /fim|erro/.test(estado.fase)) ? estado.texto || "" : "parado";
    $("lojaNome").textContent = quer.rodar && NOME_LOJA[etapa] ? NOME_LOJA[etapa] : "Suruga-ya, depois Mercari";

    // Buscada = o Suruga-ya já passou (ou a carta já foi aprovada). Com foto
    // candidata, por loja; o Mercari só entra na carta que a loja não tinha.
    let buscadas = 0, noSuruga = 0, noMercari = 0, aprovadas = 0, nenhuma = 0;
    if (lista) {
      const lid = N.idDaLista(lista);
      const tudo = await ST.get(null);
      for (const c of lista.cartas) {
        const s = tudo[N.chaveSuruga(lid, c.id)], b = tudo[N.chaveBusca(lid, c.id)], d = tudo[N.chaveDecisao(lid, c.id)];
        if (s || b || (d && d.foto)) buscadas++;
        if (s && s.cands && s.cands.length) noSuruga++;
        if (b && b.cands && b.cands.length) noMercari++;
        if (d && d.nenhuma) nenhuma++;
        else if (d && d.foto) aprovadas++;
      }
      // Rodando, a barra é a da loja da vez (no Mercari, só as que ele busca).
      const [feitas, total] = quer.rodar && mesma && estado.total ? [estado.feitas || 0, estado.total] : [buscadas, lista.cartas.length];
      $("conta").textContent = feitas + "/" + total;
      $("barra").style.width = Math.round((100 * feitas) / Math.max(1, total)) + "%";
    } else {
      $("conta").textContent = "";
      $("barra").style.width = "0";
    }
    $("resumo").textContent = lista ? noSuruga + " com foto no Suruga-ya · " + noMercari + " no Mercari · " + aprovadas + " aprovadas · " + nenhuma + " sem foto que sirva" : "";
    const uso = await ST.getBytesInUse(null);
    $("uso").textContent = (uso / 1048576).toFixed(1) + " MB guardados";
  }

  $("arquivo").addEventListener("change", async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const l = N.leLista(await f.text());
      // Trocar de lista pausa a busca: o laço não troca de lista no meio.
      await ST.set({ lista: { jogo: l.jogo, nome: l.nome, prefixos: l.prefixos, cartas: l.cartas }, quer: { rodar: false } });
      msg("lista " + l.nome + " com " + l.cartas.length + " cartas" + " (a mesma lista escolhida de novo continua de onde parou)");
    } catch (x) {
      msg("lista inválida: " + ((x && x.message) || x), true);
    }
    desenha();
  });

  $("liga").addEventListener("click", async () => {
    const { quer = {} } = await ST.get("quer");
    if (quer.rodar) { await ST.set({ quer: { rodar: false } }); return; }
    // O Suruga-ya primeiro (nucleo.js): só pula direto pro Mercari se a loja
    // já passou por todas as cartas.
    const tudo = await ST.get(null);
    const etapa = tudo.lista ? N.etapaInicial(tudo.lista, tudo) : "suruga";
    await ST.set({ etapa, quer: { rodar: true, desde: Date.now() } });
    await chrome.runtime.sendMessage({ op: "abre" });
    msg("a busca roda na aba do " + NOME_LOJA[etapa] + (etapa === "suruga" ? " (e depois do Mercari)" : "") + ": pode fechar este popup e minimizar o Chrome. Se o Suruga-ya pedir a verificação, o ícone mostra \"!\"");
  });
  $("verAba").addEventListener("click", () => chrome.runtime.sendMessage({ op: "abre", foco: true }));
  $("revisar").addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("revisao.html") }));
  $("recomecar").addEventListener("click", async () => {
    const { lista } = await ST.get("lista");
    if (!lista) return;
    if (!confirm("Apagar as buscas E as fotos aprovadas da lista " + lista.nome + "? Exporte antes o que já foi aprovado.")) return;
    const lid = N.idDaLista(lista);
    const tudo = await ST.get(null);
    await ST.set({ quer: { rodar: false } });
    await ST.remove(Object.keys(tudo).filter((k) => /^[sca]:/.test(k) && k.slice(2).startsWith(lid + ":")).concat(["estado", "etapa"]));
    msg("lista recomeçada");
  });

  chrome.storage.onChanged.addListener((mud, area) => { if (area === "local") desenha(); });
  desenha();
})();
