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
//   - Ninguém nunca entrou aqui: soma, sem perguntar (primeiroLogin, abaixo).
//   - Juntar: as cartas daqui SOMAM às da conta (TCGSoma). Até 2026-12-30 valia
//     a regra do sync, "o mais novo vence", que é pra duas cópias da mesma
//     coleção: uma pasta feita aqui apagava todas as da conta.
//   - Manter separadas: as chaves da outra conta mudam de nome
//     (tcg-aparte-<conta>|<chave>) e voltam quando ela entrar de novo. Nunca
//     são apagadas: pode haver ali edição que não chegou a subir. O prefixo
//     segue "tcg-" pra passar pelas migrações de id e pelo "apagar dados".
//
// SAIR DA CONTA (2026-12-30, pedido do Fernando) mora aqui também, porque é a
// outra ponta da mesma coisa: de quem são as cartas deste aparelho. Até então
// sair só derrubava a sessão. As cartas ficavam à vista de quem usasse o
// aparelho depois, com um "salvas SÓ neste aparelho" que era mentira, e o que
// fosse marcado ali entrava na conta no próximo login. Agora (TCGSair):
//
//   1. baixa a conta e confere que ela tem TUDO o que está aqui (sobe o que
//      faltar e baixa de novo). Só assim apaga: a chave "pendente" sozinha não
//      basta, porque o "Sair" pode vir antes de a página terminar de falar com a
//      nuvem, nem o "ok" do envio, que outro atrasado pode desfazer;
//   2. não deu pra conferir: pergunta. Saindo mesmo assim, as cartas mudam de
//      nome como no "manter separadas", e voltam no próximo login desta conta;
//   3. o aparelho fica com o "visitante" de dono: cartas marcadas sem conta dali
//      em diante passam pela mesma pergunta antes de entrar numa conta, e as que
//      ficarem separadas voltam quando a pessoa sair.
//
// Quem segura as outras abas e os pedidos que ainda estão no ar é o fechaSeVelha
// do shared.js: mudou o dono, a página não grava nem envia mais nada.
//
// Ficam no aparelho: tema, idioma, moeda e as outras preferências, o histórico
// do Analisador de troca, a lista do scanner e as fotos dos fichários (só
// existem aqui, nunca sobem; sem o fichário, não aparecem em tela nenhuma).
(function () {
  const S = window.TCGShared;
  if (!S || !S._nucleo) return;
  const { fechaConversa, syncKeysFor, localSnapshot, writeSnapshot, mergeData, rehydrateCrossTab, flushWrites, donoDoAparelho, outraConta, assumeAparelho, naNuvem, pullAllRemote, refreshSession, GAME_SLUGS, VISITANTE } = S._nucleo;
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

  // Nomes que as chaves tinham antes de haver um por jogo. A loja nova lê a
  // antiga quando não acha a dela: sem levar estas junto, tirar as cartas da tela
  // trazia de volta as de meses atrás.
  const ANTIGA = /^tcg-(collector-(\w+-)?(collection-v2|owned-v1|binders-v1|history-v1)|portfolio-history-v1)$/;
  // O "já tenho" da Pokédex (dex-owned-v1) tem cara de antiga e é de hoje.
  const antigas = () => { const hoje = chaves(); return Object.keys(ls).filter((k) => ANTIGA.test(k) && !hoje.includes(k)); };
  // Coleção antiga de um jogo que já tem a nova: o site não lê mais. Guardada,
  // ela voltava no login ANTES de a nuvem descer, valia de novo por falta da nova
  // e subia pra conta cartas que a pessoa apagou há meses.
  const superada = (k) => {
    const m = /^tcg-collector-(?:(\w+)-)?(?:collection-v2|owned-v1)$/.exec(k);
    return !!m && ls.getItem(syncKeysFor(m[1] || "pokemon").collection) != null;
  };
  // Coleção que só existe no formato v2: as telas passam pro novo quando abrem o
  // jogo. Aqui não dá pra esperar, senão ela ficava de fora da conta e da soma.
  function migraAntigas() {
    GAME_SLUGS.forEach((g) => {
      if (ls.getItem(`tcg-collector-${g}-collection-v2`) && ls.getItem(syncKeysFor(g).collection) == null) S.createCollectionStore(g).migrateLegacy(() => "Normal");
    });
    flushWrites();
  }
  // Cópia de antes da última importação (src/backup-import.js). Não passa de um
  // dono pro outro: "desfazer" ali punha no lugar da conta inteira o que havia
  // no aparelho antes dela.
  const PRE_IMPORT = "tcg-collector-pre-import-v1";
  // As cartas mudam de nome e saem da tela, até `uid` voltar. Tudo ou nada: com o
  // aparelho cheio, parar no meio deixava metade à vista, a tela gravava por cima
  // da outra metade, e a próxima guarda trocava o que estava salvo pelo vazio.
  function guarda(uid) {
    ls.removeItem(PRE_IMPORT);
    const p = prefixo(uid), foi = [];
    try {
      chaves().concat(antigas()).forEach((k) => { if (ls.getItem(k) != null) { muda(k, p + k); foi.push(k); } });
    } catch (e) {
      foi.forEach((k) => muda(p + k, k)); // o nome de volta é mais curto: sempre cabe
      throw e;
    }
  }
  const guardadas = (uid) => Object.keys(ls).filter((k) => k.startsWith(prefixo(uid)));
  const devolve = (uid) => guardadas(uid).forEach((k) => muda(k, k.slice(prefixo(uid).length)));
  // O @, os resumos e a cópia pronta das cartas são de quem saiu: sem isto, conta
  // sem perfil herdava o nome de quem usou o aparelho antes.
  async function esqueceQuemEra() {
    ["tcg-collector-profile-v1", "tcg-badges-summary-v1", "tcg-sync-status"].forEach((k) => ls.removeItem(k));
    try { await window.caches.delete("tcg-colecao-v1"); } catch (e) { /* sem Cache Storage */ }
  }

  // Tem algo que a pessoa marcou? Loja vazia guarda { items: {}, updatedAt },
  // que não é nada. Preço e histórico sozinhos não valem uma pergunta.
  const temItem = (v) => (Array.isArray(v) ? v.length > 0
    : v && typeof v === "object" ? Object.keys(v).some((k) => !/^(updatedAt|deleted|t)$/.test(k) && temItem(v[k])) : Number(v) > 0);
  const temDado = (snap) => Object.keys(snap).some((k) => !/Meta$|^(prices|history2|tags)$/.test(k) && temItem(snap[k]));
  const copias = (col) => Object.values(col || {}).reduce((n, porVersao) => n + Object.values(porVersao || {}).reduce((a, porEstado) =>
    a + Object.values(porEstado || {}).reduce((b, q) => b + (Number(q) || 0), 0), 0), 0);

  // ── Somar duas coleções que nunca se viram ────────────────────────────────
  // As do www sem conta (src/junta-www.js) e as deste aparelho com as da conta
  // que entra ("Juntar" e o primeiro login). A regra do sync, o mais novo vence,
  // perderia coisa.
  // `aqui` é o que já está no aparelho; `la`, o que chega.
  // No sync, estes blocos são cópias do MESMO bloco e o mais novo vence inteiro.
  // Aqui são dois blocos que nunca se viram, e o mais velho sumiria: soma item a
  // item (no mesmo id, fica o daqui).
  const BLOCOS = ["folders", "sales", "graded", "manual", "tags", "favorites", "dexOwned"];
  const VALORES = [["costs", "costs"], ["wishTargets", "targets"]]; // nome no snapshot e campo dentro dele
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
  // dois fica com a maior quantidade de cada estado: é o que o mergeData faz no
  // empate, com uma data que vence a cópia de antes, ainda na nuvem.
  function semDatas(aqui, la) {
    ["collection", "wishlist"].forEach((n) => {
      const meta = la[n + "Meta"];
      if (meta) meta.del = {};
      if (!aqui[n] || !la[n]) return;
      Object.keys(la[n]).filter((carta) => aqui[n][carta]).forEach((carta) => {
        const datas = [aqui, la].map((lado) => { const m = lado[n + "Meta"] = lado[n + "Meta"] || {}; return (m.mod = m.mod || {}); });
        datas[0][carta] = datas[1][carta] = depois(datas[0][carta], datas[1][carta], (aqui[n + "Meta"].del || {})[carta]);
      });
    });
    // Custo e preço-alvo: apagar é gravar zero, e o de lá apagaria o daqui.
    VALORES.forEach(([n, campo]) => {
      const de = (la[n] || {})[campo] || {}, ja = (aqui[n] || {})[campo] || {};
      Object.keys(de).forEach((k) => { if ((ja[k] && ja[k].v) || !de[k] || !de[k].v) delete de[k]; });
    });
    Object.values(la.prices || {}).forEach((versoes) => Object.values(versoes || {}).forEach((e) => {
      Object.keys((e && e.at) || {}).forEach((c) => { if (!(e.prices && e.prices[c] > 0)) delete e.at[c]; });
    }));
  }
  // Carimbo mais novo que os dados, mesmo com o relógio daqui atrasado: a cópia de
  // antes da soma ainda está na nuvem, e venceria no próximo sync.
  const depois = (...carimbos) => Math.max(Date.now(), ...carimbos.map((c) => (Number(c) || 0) + 1));
  function depoisDeSomar(aqui, la, juntos) {
    BLOCOS.forEach((n) => {
      if (!aqui[n] || !la[n]) return;
      juntos[n] = soma(aqui[n], la[n], 0);
      const lista = Array.isArray(juntos[n]), carimbo = (lado) => ((lista ? lado[n + "Meta"] : lado[n]) || {}).updatedAt;
      const updatedAt = depois(carimbo(aqui), carimbo(la));
      if (lista) juntos[n + "Meta"] = { updatedAt };
      else juntos[n].updatedAt = updatedAt;
    });
  }

  // Soma no aparelho as cartas de `deles` ({ jogo: snapshot }). `jogos` restringe;
  // `mesmaConta` são cartas da própria conta, e aí vale a regra do sync, com as
  // datas. Devolve false se alguma coisa não coube.
  window.TCGSoma = function (deles, jogos, mesmaConta) {
    const [g0, g1] = GAME_SLUGS;
    const globais = new Set(Object.keys(deles[g0] || {}).filter((n) => syncKeysFor(g0)[n] === syncKeysFor(g1)[n]));
    if (!jogos) {
      // O que é de um jogo só, mais UMA passada nas globais (vão no primeiro).
      jogos = GAME_SLUGS.filter((g) => Object.keys(deles[g] || {}).some((n) => !globais.has(n)));
      if (!jogos.length && globais.size) jogos = [g0];
    }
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
    return coube;
  };

  // A conta inteira, ou null. Token recusado antes da hora (a pergunta pode ter
  // ficado aberta por horas): renova uma vez, como o boot.
  // Só quando ela RECUSA: fora do ar, o laço renovava o token a cada rodada.
  async function baixa(s) {
    const nuvem = await pullAllRemote(s.access_token, s.user.id);
    return nuvem || (/ 401/.test((S.getSyncStatus() || {}).detail) && (s = await refreshSession()) ? pullAllRemote(s.access_token, s.user.id) : null);
  }

  // ── Primeiro login do aparelho (2026-12-31) ───────────────────────────────
  // Nenhuma conta sincronizou aqui. O que houver no aparelho foi marcado sem conta
  // e nunca viu a coleção de quem entra: soma os dois lados, sem perguntar. Até
  // então este login caía direto na regra do sync, e uma pasta feita aqui trocava
  // todas as da conta, com o resultado subindo pra nuvem.
  //
  // A soma é feita na memória e gravada por cima, de uma vez, já com o nome da
  // conta: não há instante em que as cartas daqui só existam na página, e fechar no
  // meio deixa ou tudo por fazer ou tudo feito. No que os dois têm, vale o da conta.
  const [G0, G1] = GAME_SLUGS.map(syncKeysFor);
  const GLOBAIS = Object.keys(G0).filter((n) => G0[n] === G1[n]); // pastas, vendas, listas…: as mesmas em todo jogo
  const soGlobais = (snap) => Object.fromEntries(GLOBAIS.map((n) => [n, snap[n]]));
  // Cartas desta mesma conta guardadas quando outra ocupou o aparelho (sobram
  // quando essa outra apaga a conta dela, e o aparelho fica sem dono).
  const daGaveta = (uid, g) => Object.fromEntries(Object.entries(syncKeysFor(g))
    .map(([n, k]) => [n, ls.getItem(prefixo(uid) + k)]).filter((x) => x[1]).map(([n, v]) => [n, JSON.parse(v)]));
  // O que foi apagado de um lado não apaga o do outro: o que sobrevive ganha data
  // nova, senão a cópia que ainda está na nuvem o apagava no sync seguinte. Vale
  // pra carta, custo, preço-alvo e preço anotado.
  const semApagar = (a, b) => [[a, b], [b, a]].forEach(([de, tem]) => {
    ["collection", "wishlist"].forEach((n) => {
      const del = (de[n + "Meta"] || {}).del || {};
      Object.keys(del).filter((carta) => (tem[n] || {})[carta]).forEach((carta) => {
        const meta = tem[n + "Meta"] = tem[n + "Meta"] || {};
        (meta.mod = meta.mod || {})[carta] = depois(del[carta]);
      });
    });
    VALORES.forEach(([n, campo]) => {
      const zeros = (de[n] || {})[campo] || {};
      Object.entries((tem[n] || {})[campo] || {}).forEach(([k, x]) => { if (x && x.v && zeros[k] && !zeros[k].v) x.t = depois(zeros[k].t); });
    });
    Object.entries(tem.prices || {}).forEach(([carta, versoes]) => Object.entries(versoes || {}).forEach(([versao, e]) => {
      const la = ((de.prices || {})[carta] || {})[versao] || {};
      Object.keys((e && e.prices) || {}).forEach((c) => {
        if (e.prices[c] > 0 && (la.at || {})[c] && !((la.prices || {})[c] > 0)) (e.at = e.at || {})[c] = new Date(depois(Date.parse(la.at[c]))).toISOString();
      });
    }));
  });

  // Devolve a conta já somada ({ jogo: snapshot }), pro login não baixar tudo de
  // novo; true se outra aba somou antes; false se não deu (nada muda no aparelho).
  async function primeiroLogin(uid) {
    const daVez = () => { const s = S.getSession(); return s && s.user.id === uid ? s : null; };
    const nuvem = daVez() && await baixa(daVez());
    if (donoDoAparelho() === uid) return true;
    if (!nuvem || !daVez() || !outraConta(uid)) return false;
    migraAntigas(); // e o clique dos últimos 250 ms entra na soma
    const gaveta = Object.fromEntries(GAME_SLUGS.map((g) => [g, daGaveta(uid, g)]));
    const jogos = GAME_SLUGS.filter((g) => nuvem[g] || Object.keys(gaveta[g]).length);
    // Cada linha da nuvem traz uma cópia das globais: entre elas, e com o que
    // estava guardado, são a mesma coleção e vale a regra do sync. A linha entra
    // por último: é nela que o bloco guardado pela metade (src/sem-espaco.js) soma.
    const conta = {}, somado = {};
    let comuns = {};
    jogos.forEach((g) => {
      if (nuvem[g]) naNuvem.add(g);
      conta[g] = mergeData(mergeData(comuns, gaveta[g]), nuvem[g] || {});
      comuns = soGlobais(conta[g]);
    });
    jogos.forEach((g, i) => {
      const daConta = { ...conta[g], ...comuns }, daqui = localSnapshot(g);
      if (i) GLOBAIS.forEach((n) => { delete daqui[n]; }); // já entraram no primeiro jogo
      semApagar(daConta, daqui);
      semDatas(daConta, daqui);
      somado[g] = mergeData(daConta, daqui);
      depoisDeSomar(daConta, daqui, somado[g]);
      comuns = soGlobais(somado[g]);
    });
    const antes = chaves().map((k) => [k, ls.getItem(k)]);
    if (!jogos.map((g) => writeSnapshot(somado[g], g)).every(Boolean)) {
      // Não coube: o aparelho volta a ser como era e a soma vai direto pra conta.
      // Confirmado o envio, segue como todo aparelho cheio, com o que couber.
      antes.forEach(([k]) => ls.removeItem(k));
      antes.forEach(([k, v]) => { if (v != null) ls.setItem(k, v); });
      if (!(await pushAllRemote(daVez().access_token, uid, linhasQueSobem(somado)))) return false;
      // Mexeram enquanto subia: soma de novo, senão a pasta criada agora trocava
      // todas as da conta no merge que vem depois.
      flushWrites();
      if (antes.some(([k, v]) => ls.getItem(k) !== v)) return false;
      // O que ficou aqui é só um pedaço do que está na conta. Sem anotar isso, a
      // pasta criada nesta mesma página trocava todas as da conta (2027-01-02).
      fechaConversa(uid, {}, new Map(BLOCOS.map((n) => [n])));
    }
    chaves().forEach((k) => ls.removeItem(prefixo(uid) + k));
    devolve(uid); // as de formato antigo
    ls.removeItem(PRE_IMPORT); // "desfazer" punha no lugar da conta o que havia aqui antes dela
    assumeAparelho(uid);
    rehydrateCrossTab(null);
    return somado;
  }

  // `semConta`: as cartas são de quem marcou depois de sair da conta.
  function pergunta(n, semConta) {
    return new Promise((resolve) => {
      const foco = document.activeElement;
      const modal = document.createElement("div");
      modal.id = "trocaContaModal";
      modal.className = "ts-modal";
      modal.innerHTML = `
        <div class="ts-backdrop"></div>
        <section class="ts-panel" role="alertdialog" aria-modal="true" aria-labelledby="trocaTitulo" aria-describedby="trocaTexto trocaNota">
          <h2 id="trocaTitulo">${escapeHtml(t("troca.contaTitulo"))}</h2>
          <p class="ts-intro" id="trocaTexto">${escapeHtml(t(semConta ? "troca.semContaTexto" : "troca.contaTexto", { n }))}</p>
          <p class="ts-hint" id="trocaNota">${escapeHtml(t(semConta ? "troca.semContaNota" : "troca.contaNota"))}</p>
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

  // true (ou a conta já somada) = o aparelho é desta conta e o login pode seguir.
  window.TCGTroca = async function (uid) {
    const dono = donoDoAparelho();
    if (!dono && outraConta(uid)) {
      try { return await primeiroLogin(uid); } catch (e) { return false; }
    }
    const outra = !!dono && dono !== uid;
    let nuvem = null;
    if (outra) {
      migraAntigas();
      const snaps = GAME_SLUGS.map((g) => localSnapshot(g));
      const junta = snaps.some(temDado) && await pergunta(snaps.reduce((n, s) => n + copias(s.collection), 0), dono === VISITANTE);
      // Pra somar é preciso ter os dois lados na mão.
      if (junta && donoDoAparelho() === dono) {
        const s = S.getSession();
        if (!s || s.user.id !== uid || !(nuvem = await baixa(s))) return false;
      }
      if (donoDoAparelho() === uid) return true; // respondida em outra aba
      if (donoDoAparelho() !== dono) return false;
    }
    flushWrites();
    try {
      const daqui = Object.fromEntries(GAME_SLUGS.map((g) => [g, localSnapshot(g)]));
      if (outra) guarda(dono);
      if (guardadas(uid).length) {
        devolve(uid);
        if (!outra) GAME_SLUGS.forEach((g) => writeSnapshot(mergeData(localSnapshot(g), daqui[g]), g));
      }
      if (nuvem) {
        // Primeiro a conta, depois as cartas daqui por cima. Não coube: seguem
        // guardadas, como em "manter separadas".
        let coube = true;
        GAME_SLUGS.filter((g) => nuvem[g]).forEach((g) => { naNuvem.add(g); coube = writeSnapshot(mergeData(localSnapshot(g), nuvem[g]), g) && coube; });
        if (coube && window.TCGSoma(daqui)) {
          // As de hoje já entraram na soma; as antigas voltam pro lugar.
          chaves().forEach((k) => ls.removeItem(prefixo(dono) + k));
          devolve(dono);
        }
      }
    } catch (e) { return false; }
    // Antes de esperar qualquer coisa: fechar a página aqui deixaria as cartas de
    // um com o nome do outro, e um clique gravaria a memória de antes.
    assumeAparelho(uid);
    rehydrateCrossTab(null); // as lojas em memória ainda tinham as cartas de antes
    if (outra) await esqueceQuemEra();
    return true;
  };

  // ── Sair da conta ─────────────────────────────────────────────────────────
  const { contaDoAparelho, fechaAparelho, lePendencia, linhasQueSobem, envios, nuvemJaTem, pushAllRemote, sessaoValida, derrubaSessao, syncPush } = S._nucleo;
  const PRAZO = 15000; // a conferência baixa a conta inteira, às vezes no 4G
  const comPrazo = (promessa, ms) => Promise.race([Promise.resolve(promessa).catch(() => null), new Promise((r) => setTimeout(r, ms, null))]);
  // O que está no aparelho, pra saber se mudou depois de conferido. Sem o
  // histórico do portfólio, que a própria página recalcula sozinha.
  const foto = () => { flushWrites(); return JSON.stringify(GAME_SLUGS.map((g) => localSnapshot(g)), (k, v) => (k === "history2" ? undefined : v)); };

  // Devolve { foto, n } do que a nuvem DEVOLVEU por inteiro, ou null se não deu
  // pra saber. `n` é a conta de envios desta página: se sair mais algum depois,
  // a conferência não vale mais.
  async function confere() {
    await syncPush(false); // o envio que já estava no meio termina antes
    for (let volta = 0; volta < 4; volta++) {
      await Promise.all([...envios.vivos]);
      const n = envios.n;
      const antes = await sessaoValida(), nuvem = antes && await baixa(antes), s = S.getSession();
      if (!nuvem || !s) return null;
      const daqui = foto(), junto = {};
      GAME_SLUGS.forEach((g) => { if (nuvem[g]) naNuvem.add(g); junto[g] = mergeData(localSnapshot(g), nuvem[g] || {}); });
      const sobe = linhasQueSobem(junto);
      Object.keys(sobe).forEach((g) => {
        const la = nuvem[g] && mergeData({}, nuvem[g]);
        // O histórico do portfólio só pesa na 1ª volta: é calculado, não marcado.
        if (la && nuvemJaTem(junto[g], nuvem[g]) && (volta || JSON.stringify(junto[g].history2) === JSON.stringify(la.history2))) delete sobe[g];
      });
      if (!Object.keys(sobe).length) { if (envios.n === n) return { foto: daqui, n }; }
      else if (!await pushAllRemote(s.access_token, s.user.id, sobe)) return null;
    }
    return null;
  }

  // "Saindo…" e, se a nuvem não confirmar, a escolha. Resolve true (sair), ou
  // false: Escape, o X e o fundo ficam na conta, sem mexer em nada.
  function janelaDeSaida(uid) {
    const abriu = document.activeElement;
    const modal = document.createElement("div");
    modal.id = "sairModal";
    modal.className = "ts-modal";
    let responde = () => {};
    let decidido = false; // já está saindo: fechar a janela não seguraria mais nada
    const j = { aberta: true, escolha: () => new Promise((r) => { responde = r; }) };
    const esc = (e) => { if (e.key === "Escape") j.fecha(); };
    const desenha = (titulo, corpo) => {
      modal.innerHTML = `<div class="ts-backdrop" data-sair="fica"></div>
        <section class="ts-panel" role="alertdialog" aria-modal="true" aria-labelledby="sairTitulo" aria-describedby="sairTexto" tabindex="-1">
          ${decidido ? "" : `<button type="button" class="ts-close" data-sair="fica" aria-label="${escapeHtml(t("modal.close"))}">${S.CLOSE_ICON}</button>`}
          <h2 id="sairTitulo">${escapeHtml(titulo)}</h2>
          ${corpo}
        </section>`;
      const foco = modal.querySelector("[data-sair=\"tenta\"]") || modal.querySelector(".ts-panel");
      if (foco) foco.focus();
    };
    j.fecha = () => {
      if (!j.aberta || decidido) return;
      j.aberta = false;
      document.removeEventListener("keydown", esc);
      modal.remove();
      document.body.classList.remove("preview-open");
      if (abriu && abriu.focus) abriu.focus();
      responde("fica");
    };
    j.saindo = (jaDecidiu) => { decidido = !!jaDecidiu; desenha(t("sair.titulo"), `<p class="ts-intro sair-espera" id="sairTexto" role="status"><span class="page-loading-spin" aria-hidden="true"></span>${escapeHtml(t("sair.conferindo"))}</p>`); };
    j.pergunta = () => {
      desenha(t(lePendencia(uid).length ? "sair.devendo" : "sair.semConferir"), `<p class="ts-intro" id="sairTexto">${escapeHtml(t("sair.texto"))}</p>
          <div class="onboard-actions">
            <button type="button" data-sair="tenta">${escapeHtml(t("action.retry"))}</button>
            <button type="button" class="secondary" data-sair="sai">${escapeHtml(t("sair.mesmoAssim"))}</button>
          </div>`);
      return j.escolha();
    };
    modal.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const b = [...modal.querySelectorAll("button")], i = b.indexOf(document.activeElement);
      e.preventDefault();
      if (b.length) b[(i + (e.shiftKey ? b.length - (i < 0 ? 0 : 1) : 1)) % b.length].focus();
    });
    modal.addEventListener("click", (e) => {
      const b = e.target.closest("[data-sair]");
      if (!b) return;
      if (b.dataset.sair === "fica") j.fecha(); else responde(b.dataset.sair);
    });
    document.addEventListener("keydown", esc);
    document.body.classList.add("preview-open");
    document.body.appendChild(modal);
    return j;
  }

  window.TCGSair = async function () {
    // Sessão que já caiu (outra aba, token recusado) com o menu ainda na tela:
    // quem toca em "Sair" quer as cartas fora do aparelho do mesmo jeito.
    const conta = () => (S.getSession() || {}).user;
    const uid = (conta() || {}).id || contaDoAparelho();
    // As cartas são de outra conta, ou de ninguém, enquanto a pergunta "juntar?"
    // não for respondida, ou o primeiro login não somar. Aí só a sessão sai, e
    // elas ficam como estavam.
    const minhas = () => !outraConta(uid) && (!conta() || conta().id === uid);
    if (!uid || !minhas()) { derrubaSessao(); window.location.reload(); return; }
    if (document.getElementById("sairModal")) return; // segundo toque no "Sair"
    const j = janelaDeSaida(uid);
    migraAntigas();
    let conferida = null;
    while (S.getSession()) {
      j.saindo();
      conferida = await comPrazo(confere(), PRAZO);
      if (!j.aberta) return;
      // Sessão que não vale mais: não há o que tentar, sai guardando as cartas.
      if (conferida || !S.getSession() || await j.pergunta() === "sai") break;
      if (!j.aberta) return;
    }
    j.saindo(true);
    // A assinatura de push sai ANTES da sessão: senão a linha em push_subs fica
    // órfã (o robô segue notificando a wishlist da conta antiga neste navegador).
    if (S.getSession()) await comPrazo(S.pushWishlist.disable(), 4000);
    // Saíram ou trocaram de conta em outra aba durante a espera: já não é daqui.
    if (!minhas()) { window.location.reload(); return; }
    // Daqui até o recarregar, tudo no mesmo passo: outra aba ou um clique que
    // tenham mudado algo depois da conferência fazem guardar em vez de apagar.
    const apaga = conferida && conferida.foto === foto() && conferida.n === envios.n;
    const naRede = derrubaSessao();
    try {
      // Antes de tudo, esquece o que este aparelho "já viu" da nuvem: se algo
      // falhar no meio, o próximo login baixa a conta inteira em vez de achar
      // que o aparelho vazio está em dia.
      assumeAparelho(uid);
      if (apaga) Object.keys(ls).filter(superada).concat(chaves()).forEach((k) => ls.removeItem(k));
      guarda(uid); // o que não foi apagado: tudo, ou só o que está em formato antigo
      devolve(VISITANTE);
      assumeAparelho(VISITANTE); // é também o que avisa as outras abas
      ["tcg-sync-pendente-v1", "tcg-backup-exported-at", "tcg-backup-snooze-until"].forEach((k) => ls.removeItem(k)); // as do backup eram da conta
    } catch (e) { /* sem espaço pra mudar o nome: as cartas ficam como da conta, e a faixa diz isso (avisaSemConta) */ }
    fechaAparelho();
    await comPrazo(Promise.all([esqueceQuemEra(), naRede]), 2000);
    window.location.reload();
  };
})();
