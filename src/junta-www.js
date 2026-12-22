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
  const { syncKeysFor, localSnapshot, writeSnapshot, mergeData, rehydrateCrossTab, flushWrites, donoDoAparelho, assumeAparelho, GAME_SLUGS } = S._nucleo;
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

  // Daqui até o depoisDeSomar: cartas de lá SEM conta. Os dois lados nunca se
  // viram, então a regra do sync (o mais novo vence) perderia coisa.
  // No sync, estes blocos são cópias do MESMO bloco e o mais novo vence inteiro.
  // Aqui são dois blocos que nunca se viram, e o mais velho sumiria: soma item a
  // item (no mesmo id, fica o daqui).
  const BLOCOS = ["folders", "sales", "graded", "manual", "tags", "favorites", "dexOwned"];
  const id = (x) => (x && x.id) || x;
  function soma(a, b, nivel) {
    if (Array.isArray(a) && Array.isArray(b)) return a.concat(b.filter((x) => !a.some((y) => id(y) === id(x))));
    if (nivel > 1 || !a || !b || typeof a !== "object" || typeof b !== "object") return a;
    const junto = { ...b, ...a };
    Object.keys(a).forEach((k) => { if (k in b) junto[k] = soma(a[k], b[k], nivel + 1); });
    return junto;
  }
  // Coleção e desejos, antes do merge: a data de uma mudança lá não diz nada
  // sobre a carta daqui. Carta apagada lá não apaga a daqui, e a que está nos
  // dois fica com a maior quantidade de cada estado (o empate do mergeData).
  function semDatas(aqui, la) {
    ["collection", "wishlist"].forEach((n) => {
      const meta = la[n + "Meta"];
      if (meta) meta.del = {};
      if (!aqui[n] || !la[n]) return;
      Object.keys(la[n]).filter((carta) => aqui[n][carta]).forEach((carta) => {
        [aqui[n + "Meta"], meta].forEach((m) => { if (m && m.mod) delete m.mod[carta]; });
      });
    });
  }
  function depoisDeSomar(aqui, la, juntos) {
    const updatedAt = Date.now();
    ["collection", "wishlist"].forEach((n) => Object.keys((aqui[n] && la[n]) || {}).forEach((carta) => {
      if (aqui[n][carta] && juntos[n][carta]) juntos[n + "Meta"].mod[carta] = updatedAt;
    }));
    BLOCOS.forEach((n) => {
      if (!aqui[n] || !la[n]) return;
      juntos[n] = soma(aqui[n], la[n], 0);
      if (Array.isArray(juntos[n])) juntos[n + "Meta"] = { updatedAt };
      else juntos[n].updatedAt = updatedAt;
    });
  }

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
    const globais = new Set(Object.keys(deles[GAME_SLUGS[0]]).filter((n) => syncKeysFor(GAME_SLUGS[0])[n] === syncKeysFor(GAME_SLUGS[1])[n]));
    // O que é de um jogo só, mais UMA passada nas globais (vão no primeiro).
    let jogos = GAME_SLUGS.filter((g) => Object.keys(deles[g]).some((n) => !globais.has(n)));
    if (!jogos.length && globais.size) jogos = [GAME_SLUGS[0]];

    // De quem são as cartas de lá? Com dono e nada devendo, já estão na nuvem
    // dele e chegam pelo sync: remesclar só arriscaria trazer de volta carta
    // apagada há tempo. Devendo, só entram se forem da conta daqui.
    const sessao = S.getSession(), daqui = donoDoAparelho(), conta = sessao && sessao.user && sessao.user.id;
    if (daqui && conta && daqui !== conta) return false; // a pergunta "juntar as cartas?" vem antes
    let dono = conta || daqui;
    const visto = objeto(chaves[VISTO]), devendo = objeto(chaves[PENDENTE]);
    const mesmaConta = !!(visto && visto.u); // aí vale a regra do sync, com as datas
    if (mesmaConta) {
      if (!devendo || devendo.u !== visto.u || !Array.isArray(devendo.g)) return true;
      if (dono && dono !== visto.u) return false;
      dono = visto.u;
      jogos = GAME_SLUGS.filter((g) => devendo.g.includes(g));
    }
    if (!jogos.length) return true;

    flushWrites(); // o clique dos últimos 250 ms entra no merge
    let coube = true;
    jogos.forEach((g, i) => {
      const snap = deles[g];
      if (i) globais.forEach((n) => { delete snap[n]; });
      const aqui = localSnapshot(g);
      if (!mesmaConta) semDatas(aqui, snap);
      const juntos = mergeData(aqui, snap);
      if (!mesmaConta) depoisDeSomar(aqui, snap, juntos);
      if (!writeSnapshot(juntos, g)) coube = false;
    });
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
