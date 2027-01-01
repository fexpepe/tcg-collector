// Junta o que ficou guardado no www.sleevu.app (2026-12-22, Fase 4A do plano
// de robustez). O www era um site à parte: mesma pessoa, mesmo navegador, duas
// coleções. Agora ele redireciona pra cá, e sem isto quem marcou cartas lá sem
// conta abriria a coleção vazia.
//
// Sob demanda, uma vez por navegador: o shared.js só pede este arquivo enquanto
// a marca FEITO não existir. Abre a ponte (functions/ponte.js) num iframe
// invisível, recebe as chaves e mescla com as MESMAS regras do sync, então
// repetir não duplica carta. Nada é apagado no www.
(function () {
  const S = window.TCGShared;
  if (!S || !S._nucleo) return;
  const { syncKeysFor, rehydrateCrossTab, donoDoAparelho, assumeAparelho, injectScript, GAME_SLUGS } = S._nucleo;
  // Prefixo `sleevu-`: apagar a conta varre só `tcg-`, e a coleção apagada não
  // pode voltar do www na visita seguinte.
  const FEITO = "sleevu-www-v1";
  const TENTOU = "sleevu-www-tentou";
  const VISTO = "tcg-sync-visto-v1", PENDENTE = "tcg-sync-pendente-v1";
  // Escolhas da pessoa, só onde aqui ainda não há nenhuma. O consentimento é o
  // que mais importa: quem desligou a medição lá desligou no site.
  const AJUSTES = ["sleevu-consent-v1", "tcg-collector-theme-v1", "tcg-collector-ui-lang-v1", "tcg-collector-currency-v1", "tcg-collector-card-lang-v1"];

  try {
    // Ponte fora do ar não vira um iframe por página: tenta de novo na próxima
    // sessão.
    if (localStorage.getItem(FEITO) || sessionStorage.getItem(TENTOU)) return;
    sessionStorage.setItem(TENTOU, "1");
  } catch (e) { return; }

  const objeto = (texto) => { try { const v = JSON.parse(texto); return v && typeof v === "object" ? v : null; } catch (e) { return null; } };

  function guardaFotos(fotos) {
    if (!fotos.length) return Promise.resolve();
    return new Promise((fim, falha) => {
      const pedido = indexedDB.open("tcg-collector", 1); // o mesmo banco do src/binders.js
      pedido.onupgradeneeded = () => { if (!pedido.result.objectStoreNames.contains("binderPhotos")) pedido.result.createObjectStore("binderPhotos"); };
      pedido.onerror = () => falha(pedido.error);
      pedido.onsuccess = () => {
        const db = pedido.result, tx = db.transaction("binderPhotos", "readwrite");
        fotos.forEach(([id, blob]) => tx.objectStore("binderPhotos").put(blob, id)); // o id é um UUID: não colide
        tx.oncomplete = () => { db.close(); fim(); };
        tx.onerror = tx.onabort = () => { db.close(); falha(tx.error); };
      };
    });
  }

  // true = resolvido (juntou ou não havia o que juntar); false = tenta depois.
  async function junta(chaves, fotos) {
    // Primeiro as fotos: elas nunca sobem pra nuvem, então vêm mesmo quando as
    // cartas já estão na conta. Sem elas o fichário chegaria com bolso vazio.
    if (fotos === null) return false;
    await guardaFotos(fotos);
    AJUSTES.forEach((k) => { if (chaves[k] != null && localStorage.getItem(k) === null) localStorage.setItem(k, chaves[k]); });

    const deles = Object.fromEntries(GAME_SLUGS.map((g) => {
      const snap = {};
      Object.entries(syncKeysFor(g)).forEach(([nome, chave]) => { const v = chaves[chave] && objeto(chaves[chave]); if (v) snap[nome] = v; });
      return [g, snap];
    }));
    if (!Object.values(deles).some((snap) => Object.keys(snap).length)) return true;
    // A soma é a mesma do "juntar" de quando uma conta entra.
    if (!(await injectScript("/src/troca-de-conta.js")) || !window.TCGSoma) return false;

    // De quem são as cartas de lá? Com dono e nada devendo, já estão na nuvem
    // dele e chegam pelo sync: remesclar só arriscaria trazer de volta carta
    // apagada há tempo. Devendo, só entram se forem da conta daqui.
    const sessao = S.getSession(), daqui = donoDoAparelho(), conta = sessao && sessao.user && sessao.user.id;
    // A pergunta "juntar as cartas?" e a soma do primeiro login vêm antes: dar o
    // aparelho por desta conta aqui pulava as duas.
    if (conta && daqui !== conta) return false;
    let dono = conta || daqui, jogos = null;
    const visto = objeto(chaves[VISTO]), devendo = objeto(chaves[PENDENTE]);
    const mesmaConta = !!(visto && visto.u); // aí vale a regra do sync, com as datas
    if (mesmaConta) {
      if (!devendo || devendo.u !== visto.u || !Array.isArray(devendo.g)) return true;
      if (dono && dono !== visto.u) return false;
      dono = visto.u;
      jogos = GAME_SLUGS.filter((g) => devendo.g.includes(g));
      if (!jogos.length) return true;
    }

    const coube = window.TCGSoma(deles, jogos, mesmaConta);
    if (dono) assumeAparelho(dono); // sobe pra conta, e a próxima página confere tudo
    rehydrateCrossTab(null); // a tela aberta passa a mostrar as cartas
    return coube;
  }

  const WWW = location.protocol + "//www." + location.host;
  const quadro = document.createElement("iframe");
  quadro.hidden = true;
  quadro.title = "Sleevu";
  quadro.setAttribute("aria-hidden", "true");
  const fecha = () => { window.removeEventListener("message", ouve); quadro.remove(); };
  async function ouve(e) {
    if (e.origin !== WWW || e.source !== quadro.contentWindow || !e.data || !e.data.sleevuPonte) return;
    fecha();
    try { if (await junta(e.data.sleevuPonte, e.data.fotos)) localStorage.setItem(FEITO, String(Date.now())); }
    catch (erro) { /* sem espaço ou banco ocupado: a próxima sessão tenta de novo */ }
  }
  window.addEventListener("message", ouve);
  quadro.addEventListener("load", () => {
    const pede = [...new Set(GAME_SLUGS.flatMap((g) => Object.values(syncKeysFor(g))))].concat(VISTO, PENDENTE, AJUSTES);
    quadro.contentWindow.postMessage({ sleevuPede: pede }, WWW);
  });
  setTimeout(fecha, 20000);
  quadro.src = WWW + "/ponte";
  document.body.appendChild(quadro);
})();
