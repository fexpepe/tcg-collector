// Coletor de vendas, o laço de uma loja (mundo isolado da extensão).
//
// Roda na aba que a extensão abriu pra loja (servico.js guarda qual é) e só
// quando o popup mandou rodar. Lê a lista e o que já foi buscado do
// chrome.storage.local, pede cada busca ao pagina.js (mundo da página) e grava
// cada carta assim que ela volta (no Yahoo, cada página da varredura do termo;
// as cartas saem todas no fim: ver varreLoja). Se a página recarregar no meio (a
// verificação do Cloudflare do 130point faz isso ~1×/hora), o Chrome injeta
// tudo de novo e o laço recomeça da carta seguinte, sem ninguém colar nada.
//
// O que é de quem no chrome.storage.local:
//   lista           { id, nome, prefixo, sets, cartas }    o popup grava
//   quer:<loja>     { rodar, refazZeros, desde }           o popup grava
//   estado:<loja>   { fase, texto, feitas, total, ... }    só esta aba grava
//   c:<id>:<loja>:<chave>  { q, rows, ok, v }              só esta aba grava
//   c:<id>:yahoo:~p<b>     página da varredura do Yahoo    (some no fim)
//   c:<id>:130point:~cob   o que as fatias de data cobriram (fica)
(() => {
  const N = globalThis.SLVNucleo;
  const fonte = /130point/.test(location.host) ? "130point" : /yahoo/.test(location.host) ? "yahoo" : /mercari/.test(location.host) ? "mercari" : null;
  if (!N || !fonte) return;
  const ST = chrome.storage.local;
  const kQuer = "quer:" + fonte, kEstado = "estado:" + fonte;

  // --- O canal com o pagina.js (mundo da página) ---
  let porta = null, seq = 0;
  const espera = new Map();
  const abreCanal = () => {
    const c = new MessageChannel();
    c.port1.onmessage = (m) => {
      const f = m.data && espera.get(m.data.id);
      if (f) { espera.delete(m.data.id); f(m.data); }
    };
    window.postMessage({ slvPorta: 1 }, "*", [c.port2]);
    porta = c.port1;
  };
  const rpc = (op, a, ms = 15000) => new Promise((res, rej) => {
    const id = ++seq;
    const t = setTimeout(() => { espera.delete(id); rej(new Error("a página não respondeu (" + op + ")")); }, ms);
    espera.set(id, (d) => { clearTimeout(t); if (d.erro) rej(new Error(d.erro)); else res(d.r); });
    porta.postMessage({ id, op, a });
  });
  // O pagina.js entra em document_start e este arquivo em document_idle, mas
  // o aperto de mão tenta de novo se a página demorou a responder.
  const conecta = async () => {
    for (let t = 0; t < 10; t++) {
      abreCanal();
      try { return await rpc("ola", null, 3000); } catch (e) { /* tenta de novo com canal novo */ }
    }
    throw new Error("o pagina.js não respondeu nesta aba");
  };

  // --- Estado que o popup mostra ---
  let estado = {};
  // faseDesde: o servico.js acende o "!" do ícone quando a loja fica mais de
  // 3 min esperando (a verificação do Cloudflare pedindo um clique).
  const avisa = (mud) => {
    const agora = Date.now();
    const desde = mud.fase && mud.fase !== estado.fase ? { faseDesde: agora } : {};
    estado = Object.assign({}, estado, mud, desde, { vivo: agora });
    return ST.set({ [kEstado]: estado });
  };

  // --- Relógio que o pause interrompe ---
  // A espera roda no Worker do pagina.js (fora do freio de aba em segundo
  // plano); "Pausar" no popup acorda na hora em vez de esperar a pausa acabar.
  let parar = false, acorda = null;
  const dorme = (ms) => (parar ? Promise.resolve() : new Promise((res) => {
    acorda = res;
    rpc("dorme", { ms }, ms + 120000).then(() => res(), () => res());
  }));
  const interrompe = () => { parar = true; if (acorda) acorda(); };

  // Uma loja = uma aba: a que o servico.js registrou. Outra aba da mesma loja
  // (navegação normal do Fernando) não faz nada.
  const souEu = () => chrome.runtime.sendMessage({ op: "souEu", fonte }).catch(() => false);

  async function coleta(q) {
    const { lista } = await ST.get("lista");
    if (!lista) return "nenhuma lista escolhida no popup";
    await avisa({ fase: "esperando", texto: "abrindo a página", coleta: lista.id, ultima: estado.coleta === lista.id ? estado.ultima : "" });
    await conecta();

    // 1) A página de busca na tela. No 130point, antes dela vem a verificação
    //    do Cloudflare: ela passa sozinha e a página recarrega (este arquivo
    //    volta do zero). Se pedir um clique, quem clica é uma pessoa.
    //    Enquanto espera, o relógio é o daqui (setTimeout): na página de
    //    verificação o pagina.js só lê o DOM, não cria Worker nem pega trava.
    //    Presa na verificação por mais de 1 min (2026-12-08: com a janela do
    //    Chrome atrás de outra, ela não termina), a loja fica em "desafio":
    //    o popup pede pra trazer a janela pra frente e a vigia do servico.js
    //    não recarrega (recarregar só trazia a verificação de novo). A
    //    extensão só OLHA a página: nunca clica na verificação nem em termos.
    let esperou = false, presa = 0;
    while (!(await rpc("pronta"))) {
      const cf = await rpc("desafio").catch(() => false);
      presa = cf ? presa || Date.now() : 0;
      if (presa && Date.now() - presa > 60000) {
        if (estado.fase !== "desafio") await avisa({ fase: "desafio", texto: "verificação do Cloudflare presa na aba do 130point: traga a janela do Chrome pra frente com a aba visível (Ver aba). Ela passa sozinha; a coleta volta quando a página de busca aparecer" });
      } else if (!esperou) {
        esperou = true;
        await avisa({ fase: "esperando", texto: cf ? "verificação do Cloudflare na aba: esperando passar sozinha" : "esperando a página de busca (verificação do Cloudflare? passa sozinha; se pedir clique, resolva na aba)" });
      }
      await new Promise((r) => setTimeout(r, 3000));
      if (parar) return "parado";
    }

    // 2) Uma aba por loja, e nunca junto do coletor colado no console.
    for (;;) {
      if ((await rpc("trava")) !== "ocupada") break;
      await avisa({ fase: "esperando", texto: "outra aba já coleta nesta loja (o coletor colado no console?): espero ela soltar" });
      await dorme(60000);
      if (parar) return "parado";
    }

    // 3) Depois de recarregar, o 130point refaz sozinho a última busca: dá
    //    tempo pra ela terminar antes de ler a tela (ver busca130).
    if (fonte === "130point") await dorme(8000);
    if (parar) return "parado";

    // 4) O que já foi buscado desta lista, nesta loja.
    const col = N.criaColeta(lista.cartas, lista.perfil);
    const chaves = col.cards.map((c) => N.chaveCarta(lista.id, fonte, c.k));
    const salvo = await ST.get(chaves);
    const db = {};
    col.cards.forEach((c, i) => { if (salvo[chaves[i]]) db[c.k] = salvo[chaves[i]]; });
    const conta = () => {
      let feitas = 0, zeros = 0;
      for (const c of col.cards) {
        const e = db[c.k];
        if (!e) continue;
        feitas++;
        if (!e.ok && !e.rows.length) zeros++;
      }
      return { feitas, zeros };
    };
    await avisa(Object.assign({ fase: "rodando", texto: "rodando", total: col.cards.length, pagina: null, paginas: null, dias: null, diasAlvo: null }, conta()));

    // Loja que varre o termo (Yahoo): uma varredura só pra lista inteira.
    if (N.LOJAS[fonte].varre) {
      if (col.cards.every((c) => db[c.k])) return "fim";
      return varreLoja(lista, col, db, conta);
    }

    // 130point: o termo em fatias de data, a não ser que o popup tenha
    // pedido carta por carta (a única busca que alcança antes de jan/2026).
    if (N.LOJAS[fonte].datas && !q.porCarta) return varreDatasLoja(lista, col, db, conta);

    // Com perfil (perfis.js), a busca inteira vem dele; sem, é termo + número.
    const P = N.perfil(lista.perfil);
    return N.roda({
      cards: col.cards,
      db,
      pausa: N.LOJAS[fonte].pausa,
      refazZeros: !!q.refazZeros,
      consulta: P ? (c) => P.consulta(fonte, c) : null,
      junta: !!N.LOJAS[fonte].datas,
      busca: (n) => rpc("busca", { q: P ? n : N.BUSCA[fonte] + n, jpy: N.JPY }, 180000),
      dorme,
      parar: () => parar,
      avisa: (texto) => avisa({ texto }),
      grava: async (k, e) => {
        await ST.set({ [N.chaveCarta(lista.id, fonte, k)]: e });
        await avisa(Object.assign({ ultima: k }, conta()));
      },
    });
  }

  // A varredura do termo (nucleo.js → varre). Cada página fica guardada
  // (c:<lista>:<loja>:~p<b>, apagada junto com as buscas da lista), então a
  // aba que recarrega continua da página seguinte. Só no fim as vendas vão
  // pras cartas, todas de uma vez, no mesmo formato da busca por carta: a
  // exportação e a CLI não sabem a diferença. Exportar no meio da varredura
  // não traz nada desta loja.
  async function varreLoja(lista, col, db, conta) {
    const prefixo = N.chaveCarta(lista.id, fonte, "~p");
    const tudo = await ST.get(null);
    let paginas = {};
    for (const k of Object.keys(tudo)) if (k.startsWith(prefixo)) paginas[+k.slice(prefixo.length)] = tudo[k];
    // Varredura parada há mais de 12 h: a lista da loja já andou um dia
    // (vendas novas empurram as velhas pras páginas seguintes); recomeça.
    const chavesDe = (p) => Object.keys(p).map((b) => prefixo + b);
    if (Object.values(paginas).some((p) => Date.now() - p.em > 12 * 3600000)) {
      await ST.remove(chavesDe(paginas));
      paginas = {};
    }
    const P = N.perfil(lista.perfil);
    const termo = P ? P.termo(fonte, col.cards) : N.BUSCA[fonte].trim();
    const fim = await N.varre({
      paginas,
      por: N.LOJAS[fonte].varre,
      pausa: N.LOJAS[fonte].pausa,
      pagina: (b) => rpc("pagina", { q: termo, b, jpy: N.JPY }, 60000),
      dorme,
      parar: () => parar,
      avisa: (texto, extra) => avisa(Object.assign({ texto }, extra || {})),
      grava: (b, p) => ST.set({ [prefixo + b]: p }),
    });
    if (fim !== "fim") return fim;
    const novo = col.distribui([].concat(...Object.values(paginas).map((p) => p.rows)));
    await ST.set(Object.fromEntries(col.cards.map((c) => [N.chaveCarta(lista.id, fonte, c.k), novo[c.k]])));
    Object.assign(db, novo);
    await ST.remove(chavesDe(paginas));
    await avisa(Object.assign({ ultima: col.cards[col.cards.length - 1].k, pagina: null, paginas: null }, conta()));
    return "fim";
  }

  // A varredura do 130point por fatias de data (nucleo.js → varreDatas). O
  // que já foi coberto fica em c:<lista>:130point:~cob, gravado na MESMA
  // escrita das cartas que a fatia mudou: a aba que recarrega no meio
  // continua do buraco seguinte e, no pior caso, busca a mesma fatia de novo
  // (o id da venda tira a dobra). Cada fatia já entra nas cartas, então
  // exportar no meio sai com o que foi varrido até ali.
  async function varreDatasLoja(lista, col, db, conta) {
    const kCob = N.chaveCarta(lista.id, fonte, "~cob");
    const cob = (await ST.get(kCob))[kCob] || {};
    // Com perfil (perfis.js), o termo vem dele, como na varredura do Yahoo.
    const P = N.perfil(lista.perfil);
    const termo = P ? P.termo(fonte, col.cards) : N.BUSCA[fonte].trim();
    const fim = await N.varreDatas({
      cob,
      col,
      db,
      cap: N.LOJAS[fonte].datas,
      pausa: N.LOJAS[fonte].pausa,
      fatia: async (min, max) => {
        // Aviso de termos novos aberto (2026-12-08, no 1º Apply do filtro):
        // a coleta espera uma pessoa responder. A extensão não clica nele.
        for (let d; (d = await rpc("desafio").catch(() => false)); ) {
          if (estado.fase !== "desafio") await avisa({ fase: "desafio", texto: d === "termos" ? "o 130point abriu o aviso de termos novos: responda você na aba (Ver aba); a coleta espera" : "verificação do Cloudflare na aba do 130point: traga a janela do Chrome pra frente com a aba visível (Ver aba)" });
          await dorme(15000);
          if (parar) return null;
        }
        if (estado.fase === "desafio") await avisa({ fase: "rodando", texto: "rodando" });
        return rpc("fatia", { q: termo, min, max }, 180000);
      },
      dorme,
      parar: () => parar,
      avisa: (texto, extra) => avisa(Object.assign({ texto }, extra || {})),
      grava: async (chaves) => {
        const mud = { [kCob]: cob };
        for (const k of chaves) mud[N.chaveCarta(lista.id, fonte, k)] = db[k];
        await ST.set(mud);
        if (chaves.length) await avisa(conta());
      },
    });
    await avisa({ dias: null, diasAlvo: null });
    return fim;
  }

  async function termina(fim) {
    if (fim === "parado") return avisa({ fase: "parado", texto: "pausado" });
    const ok = fim === "fim";
    await avisa({ fase: ok ? "fim" : "erro", texto: ok ? "terminou a lista" : fim });
    // Fim ou erro desligam a loja: o computador pode dormir e a vigia do
    // servico.js não reabre a aba.
    const q = (await ST.get(kQuer))[kQuer] || {};
    await ST.set({ [kQuer]: Object.assign({}, q, { rodar: false }) });
  }

  // Liga quando o popup manda e quando a página carrega com a loja ligada
  // (é assim que a coleta volta depois da verificação do Cloudflare).
  let ocupado = false;
  async function talvezComece() {
    if (ocupado) return;
    ocupado = true;
    try {
      // Pausou e religou no meio de uma busca: o laço termina "parado" e
      // esta volta confere se é pra rodar de novo.
      for (;;) {
        const q = (await ST.get(kQuer))[kQuer];
        if (!q || !q.rodar || !(await souEu())) return;
        parar = false;
        const pulso = setInterval(() => avisa({}), 60000);
        let fim;
        try { fim = await coleta(q); } catch (e) { fim = "erro: " + e.message; }
        clearInterval(pulso);
        await termina(fim);
        if (fim !== "parado") return;
      }
    } finally {
      ocupado = false;
    }
  }

  chrome.storage.onChanged.addListener((mud, area) => {
    if (area !== "local" || !mud[kQuer]) return;
    const q = mud[kQuer].newValue;
    if (q && q.rodar) talvezComece();
    else interrompe();
  });
  ST.get(kEstado).then((t) => { estado = t[kEstado] || {}; talvezComece(); });
})();
