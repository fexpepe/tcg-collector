// Coletor de imagens, o laço de busca no Suruga-ya (mundo isolado da
// extensão, na aba da loja que o servico.js abriu). É a PRIMEIRA loja
// (2026-12-09, nucleo.js): toda carta passa por aqui antes do Mercari.
//
// Diferente do Mercari, não precisa do mundo da página: a busca de compra
// (/kaitori/search_buy) é HTML comum, lido por fetch da própria aba (mesma
// origem, com o cookie da verificação) e DOMParser. O texto vem no japonês
// original mesmo com o tradutor do Chrome ligado na aba.
//
// A verificação do Cloudflare: o site pede de novo a cada ~25–50 pedidos.
// Quando o fetch volta com ela, a aba vai pra mesma busca (a página mostra a
// caixa "Confirme que é humano"), o estado avisa no popup e a busca espera.
// Quem marca a caixa é a pessoa; este arquivo também é injetado na página da
// caixa (ela fica no endereço da busca), e ali não faz nada: nem busca, nem
// recarrega, nem toca na caixa. Depois que a pessoa passa, a página carrega a
// busca, o Chrome injeta este arquivo de novo e o laço continua da carta em
// que parou.
(() => {
  const N = globalThis.SLVImagens;
  if (!N || location.origin + "/" !== N.SURUGA_ORIGEM) return;
  const ST = chrome.storage.local;

  // --- Estado que o popup mostra ---
  let estado = {};
  const avisa = (mud) => {
    const agora = Date.now();
    const desde = mud.fase && mud.fase !== estado.fase ? { faseDesde: agora } : {};
    estado = Object.assign({}, estado, mud, desde, { vivo: agora, loja: "suruga" });
    return ST.set({ estado });
  };

  // --- Relógio que o "Pausar" interrompe ---
  // setTimeout do mundo isolado: com a aba em segundo plano o Chrome pode
  // esticar a espera até ~1 min, o que só deixa a busca mais calma. Em
  // pedaços de 1 min, cada um mandando sinal de vida pra vigia do servico.js.
  let parar = false, acorda = null;
  const dormeUm = (ms) => (parar ? Promise.resolve() : new Promise((res) => { acorda = res; setTimeout(res, ms); }));
  const dorme = async (ms) => {
    for (let falta = ms; falta > 0 && !parar; falta -= 60000) {
      await dormeUm(Math.min(60000, falta));
      if (!parar) await avisa({});
    }
  };
  const interrompe = () => { parar = true; if (acorda) acorda(); };

  // A trava da Web Locks API impede o Chrome de congelar a aba oculta.
  const trava = () => {
    if (!navigator.locks) return;
    navigator.locks.request("slv-coletor-suruga", { ifAvailable: true }, (lock) => (lock ? new Promise(() => {}) : null));
  };

  const souEu = () => chrome.runtime.sendMessage({ op: "souEu" }).catch(() => false);

  // Esta página é a caixa do Cloudflare, e não a loja? Pelo HTML, e não pelo
  // título: o tradutor do Chrome troca o título da página da loja.
  const naCaixa = () => N.CF_CAIXA.test(document.documentElement ? document.documentElement.outerHTML.slice(0, 60000) : "");

  // Uma busca: { linhas: [{ cod, t }], n } | { verificacao: true } | null.
  async function busca(q) {
    let r;
    try { r = await fetch(N.buscaSuruga(q), { credentials: "same-origin" }); } catch (e) { return null; }
    const html = await r.text().catch(() => "");
    const tipo = N.respostaSuruga(r.status, html);
    if (tipo === "verificacao") return { verificacao: true };
    if (tipo === "vazia") return { linhas: [], n: 0 };
    if (tipo !== "pagina") return null;
    const doc = new DOMParser().parseFromString(html, "text/html");
    const linhas = [];
    for (const tr of doc.querySelectorAll("tr.listap")) {
      const a = tr.querySelector('a[href*="kaitori_detail"]');
      const cod = a ? (a.getAttribute("href").split("?")[0].split("/").pop() || "") : "";
      if (!/^[A-Za-z0-9]+$/.test(cod)) continue;
      linhas.push({ cod, t: tr.textContent.replace(/\s+/g, " ").trim().slice(0, 300) });
    }
    // Página da loja sem a tabela nem o contador = página que mudou ou que
    // não carregou: falha, não "nada achado".
    if (!linhas.length && !/該当件数/.test(html)) return null;
    return { linhas, n: linhas.length };
  }

  async function coleta() {
    const { lista: crua } = await ST.get("lista");
    if (!crua) return "nenhuma lista escolhida no popup";
    const lista = N.leLista(crua);
    await avisa({ fase: "rodando", texto: "Suruga-ya: começando", lista: lista.id, total: lista.cartas.length });
    trava();

    const chaves = lista.cartas.map((c) => N.chaveSuruga(lista.id, c.id));
    const feitas = new Set(Object.keys(await ST.get(chaves)));
    // Voltando da verificação, a aba acabou de carregar uma busca: espera o
    // ritmo antes do próximo pedido, como se fosse uma busca do laço.
    let buscas = location.pathname === "/robots.txt" ? 0 : 1, falhas = 0;
    const conta = () => ({ feitas: feitas.size, total: lista.cartas.length });

    for (const carta of lista.cartas) {
      const k = N.chaveSuruga(lista.id, carta.id);
      if (feitas.has(k)) continue;
      const d = (await ST.get(N.chaveDecisao(lista.id, carta.id)))[N.chaveDecisao(lista.id, carta.id)];
      if (d && d.foto) { feitas.add(k); continue; } // já aprovada (de uma coleta antiga, pelo Mercari)
      let cands = [], n = 0;
      const qs = N.consultasSuruga(carta);
      for (let i = 0; i < qs.length; i++) {
        if (buscas > 0) {
          await avisa(Object.assign({ fase: "rodando", texto: "Suruga-ya: esperando a próxima busca" }, conta()));
          await dorme(N.espera(buscas, Math.random(), N.RITMO_SURUGA));
          if (parar) return "parado";
        }
        await avisa(Object.assign({ fase: "rodando", texto: "Suruga-ya: buscando " + carta.numero + " (" + qs[i] + ")" }, conta()));
        const r = await busca(qs[i]);
        buscas++;
        if (r && r.verificacao) {
          await avisa(Object.assign({ fase: "verificacao", texto: "o Suruga-ya pediu a verificação: clique em Ver aba e marque a caixa \"Confirme que é humano\". A busca continua sozinha depois" }, conta()));
          location.href = N.buscaSuruga(qs[i]);
          return "verificacao";
        }
        if (!r) {
          if (++falhas >= N.FALHA.maximo) return "o Suruga-ya não respondeu " + falhas + " vezes seguidas: parei";
          await avisa(Object.assign({ fase: "pausa", texto: "o Suruga-ya não respondeu: pausa de 10 min (" + falhas + "ª falha)" }, conta()));
          await dorme(N.FALHA.pausa);
          if (parar) return "parado";
          i--;
          continue;
        }
        falhas = 0;
        n += r.n;
        cands = N.candidatasSuruga(r.linhas, carta, cands);
        if (cands.length) break;
      }
      await ST.set({ [k]: { q: qs, cands, n, em: Date.now() } });
      feitas.add(k);
      await avisa(Object.assign({ ultima: carta.numero + ": " + cands.length + " no Suruga-ya" }, conta()));
    }
    return "fim";
  }

  let rodando = false;
  async function talvez() {
    const { quer, etapa } = await ST.get(["quer", "etapa"]);
    if (!quer || !quer.rodar || etapa !== "suruga") { interrompe(); return; }
    if (rodando || !(await souEu())) return;
    if (naCaixa()) {
      await avisa({ fase: "verificacao", texto: "o Suruga-ya pediu a verificação: clique em Ver aba e marque a caixa \"Confirme que é humano\". A busca continua sozinha depois" });
      return;
    }
    rodando = true;
    parar = false;
    let fim;
    try { fim = await coleta(); } catch (e) { fim = "erro: " + ((e && e.message) || e); }
    rodando = false;
    if (fim === "parado" || fim === "verificacao") {
      if (fim === "parado") await avisa({ fase: "parado", texto: "pausado" });
      return;
    }
    if (fim === "fim") {
      // Acabou o Suruga-ya: a mesma aba vai pro Mercari, que busca só o que
      // a loja não tinha (nucleo.js → precisaMercari).
      await ST.set({ etapa: "mercari" });
      await avisa({ fase: "rodando", texto: "Suruga-ya terminado: indo pro Mercari" });
      chrome.runtime.sendMessage({ op: "abre" }).catch(() => {});
      return;
    }
    await ST.set({ quer: { rodar: false } });
    await avisa({ fase: "erro", texto: fim });
  }

  chrome.storage.onChanged.addListener((mud, area) => {
    if (area === "local" && (mud.quer || mud.etapa)) talvez();
  });
  talvez();
})();
