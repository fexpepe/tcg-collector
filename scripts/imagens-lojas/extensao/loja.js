// Coletor de imagens, o laço de busca (mundo isolado da extensão, na aba do
// Mercari que o servico.js abriu).
//
// Lê a lista e o que já foi buscado do chrome.storage.local, pede cada busca
// ao pagina.js (mundo da página) e grava as candidatas de cada carta assim
// que a busca volta. Se a aba recarregar no meio, o Chrome injeta tudo de
// novo e o laço continua da carta seguinte.
//
// Desde 2026-12-09 o Mercari é a SEGUNDA loja: roda depois do Suruga-ya
// (suruga.js) e só busca a carta que a loja não tinha, ou cujas fotos de lá
// a revisão recusou (nucleo.js → precisaMercari).
(() => {
  const N = globalThis.SLVImagens;
  if (!N || !/(^|\.)mercari\.com$/.test(location.host)) return;
  const ST = chrome.storage.local;

  // --- O canal com o pagina.js ---
  let porta = null, seq = 0;
  const espera = new Map();
  const abreCanal = () => {
    const c = new MessageChannel();
    c.port1.onmessage = (m) => {
      const f = m.data && espera.get(m.data.id);
      if (f) { espera.delete(m.data.id); f(m.data); }
    };
    window.postMessage({ slvImgPorta: 1 }, "*", [c.port2]);
    porta = c.port1;
  };
  const rpc = (op, a, ms = 15000) => new Promise((res, rej) => {
    const id = ++seq;
    const t = setTimeout(() => { espera.delete(id); rej(new Error("a página não respondeu (" + op + ")")); }, ms);
    espera.set(id, (d) => { clearTimeout(t); if (d.erro) rej(new Error(d.erro)); else res(d.r); });
    porta.postMessage({ id, op, a });
  });
  const conecta = async () => {
    for (let t = 0; t < 10; t++) {
      abreCanal();
      try { return await rpc("ola", null, 3000); } catch (e) { /* tenta de novo */ }
    }
    throw new Error("o pagina.js não respondeu nesta aba");
  };

  // --- Estado que o popup mostra ---
  let estado = {};
  const avisa = (mud) => {
    const agora = Date.now();
    const desde = mud.fase && mud.fase !== estado.fase ? { faseDesde: agora } : {};
    estado = Object.assign({}, estado, mud, desde, { vivo: agora, loja: "mercari" });
    return ST.set({ estado });
  };

  // --- Relógio que o "Pausar" interrompe ---
  // A espera roda no Worker do pagina.js; em pedaços de 1 min, cada um
  // mandando sinal de vida (a vigia do servico.js recarrega aba calada há 5 min).
  let parar = false, acorda = null;
  const dormeUm = (ms) => (parar ? Promise.resolve() : new Promise((res) => {
    acorda = res;
    rpc("dorme", { ms }, ms + 120000).then(() => res(), () => res());
  }));
  const dorme = async (ms) => {
    for (let falta = ms; falta > 0 && !parar; falta -= 60000) {
      await dormeUm(Math.min(60000, falta));
      if (!parar) await avisa({});
    }
  };
  const interrompe = () => { parar = true; if (acorda) acorda(); };

  const souEu = () => chrome.runtime.sendMessage({ op: "souEu" }).catch(() => false);

  async function coleta() {
    const { lista: crua } = await ST.get("lista");
    if (!crua) return "nenhuma lista escolhida no popup";
    const lista = N.leLista(crua);
    await avisa({ fase: "esperando", texto: "abrindo a página", lista: lista.id, total: lista.cartas.length });
    await conecta();

    // Uma aba por vez no Mercari, contando o coletor de vendas (mesma trava).
    for (;;) {
      if ((await rpc("trava")) !== "ocupada") break;
      await avisa({ fase: "esperando", texto: "outra aba já busca no Mercari (o coletor de vendas?). Espero ela terminar, ou feche a aba do Mercari dela" });
      await dorme(60000);
      if (parar) return "parado";
    }

    // Só as cartas que o Suruga-ya não resolveu. A conta do popup é dessas.
    const tudo = await ST.get(lista.cartas.flatMap((c) => [N.chaveSuruga(lista.id, c.id), N.chaveBusca(lista.id, c.id), N.chaveDecisao(lista.id, c.id)]));
    const alvo = lista.cartas.filter((c) => N.precisaMercari(tudo[N.chaveSuruga(lista.id, c.id)], tudo[N.chaveBusca(lista.id, c.id)], tudo[N.chaveDecisao(lista.id, c.id)]));
    const feitas = new Set();
    let buscas = 0, falhas = 0, vazias = 0;
    const conta = () => ({ feitas: feitas.size, total: alvo.length });

    for (const carta of alvo) {
      const k = N.chaveBusca(lista.id, carta.id);
      let cands = [], n = 0;
      const qs = N.consultas(carta);
      for (let i = 0; i < qs.length; i++) {
        if (buscas > 0) {
          await avisa(Object.assign({ fase: "rodando", texto: "Mercari: esperando a próxima busca" }, conta()));
          await dorme(N.espera(buscas));
          if (parar) return "parado";
        }
        await avisa(Object.assign({ fase: "rodando", texto: "Mercari: buscando " + carta.numero + " (" + qs[i] + ")" }, conta()));
        let r = null;
        try { r = await rpc("busca", { q: qs[i] }, 90000); } catch (e) { r = null; }
        buscas++;
        // Sem resposta, ou várias buscas seguidas sem anúncio nenhuma (nem de
        // outra coisa: o Mercari sempre devolve ALGO pra um termo solto) =
        // bloqueio calado. Pausa 10 min e refaz a mesma busca; na 3ª, para.
        if (r && r.itens && r.itens.length === 0) vazias++;
        else if (r) vazias = 0;
        if (!r || vazias >= N.FALHA.vazias) {
          vazias = 0;
          if (++falhas >= N.FALHA.maximo) return "o Mercari não respondeu " + falhas + " vezes seguidas: parei";
          await avisa(Object.assign({ fase: "pausa", texto: "o Mercari não respondeu: pausa de 10 min (" + falhas + "ª falha)" }, conta()));
          await dorme(N.FALHA.pausa);
          if (parar) return "parado";
          i--;
          continue;
        }
        falhas = 0;
        n += r.itens.length;
        cands = N.candidatas(r.itens, carta, cands);
        if (cands.length) break;
      }
      // Grava mesmo sem candidata: a carta foi buscada (a revisão mostra
      // "nada no Mercari" e o popup conta).
      await ST.set({ [k]: { q: qs, cands, n, em: Date.now() } });
      feitas.add(k);
      await avisa(Object.assign({ ultima: carta.numero + ": " + cands.length + " no Mercari" }, conta()));
    }
    return "fim";
  }

  let rodando = false;
  async function talvez() {
    const { quer, etapa } = await ST.get(["quer", "etapa"]);
    if (!quer || !quer.rodar || etapa === "suruga") { interrompe(); return; }
    if (rodando || !(await souEu())) return;
    rodando = true;
    parar = false;
    let fim;
    try { fim = await coleta(); } catch (e) { fim = "erro: " + ((e && e.message) || e); }
    rodando = false;
    if (fim === "parado") { await avisa({ fase: "parado", texto: "pausado" }); return; }
    const ok = fim === "fim";
    await ST.set({ quer: { rodar: false } });
    await avisa({ fase: ok ? "fim" : "erro", texto: ok ? "terminou: abra a revisão no popup" : fim });
  }

  chrome.storage.onChanged.addListener((mud, area) => {
    if (area === "local" && (mud.quer || mud.etapa)) talvez();
  });
  talvez();
})();
