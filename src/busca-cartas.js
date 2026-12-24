// As CARTAS no resultado da busca (2026-12-24, pacote C do
// docs/PLANO-PRIMEIRA-CARTA.md). A paleta (tela Buscar e Ctrl+K) só conhecia
// nomes de set, espécie e ilustrador: "luffy" trazia 5 baralhos e ~50 linhas
// "Buscar nas cartas", uma por jogo, e nenhuma carta. Aqui a pergunta vai pra
// borda (a mesma do Explorar) e as cartas vêm na frente, com foto e o + de
// marcar ali mesmo.
//
// O que sai na lista, de cima pra baixo:
//   1. set ou ilustrador com EXATAMENTE o nome digitado ("151", "mitsuhiro arita");
//   2. as cartas, e "Ver todas as N cartas" quando há mais;
//   3. espécies, sets e ilustradores que casam;
//   4. o atalho por jogo, só dos jogos que apareceram nas cartas.
// Sem a borda (fora do ar, offline, servidor local) volta a lista de antes.
//
// Injetado pelo shared.js quando a paleta abre: o núcleo está no teto de peso.
(function () {
  const S = window.TCGShared;
  if (!S || window.TCGBuscaCartas) return;
  const { t, escapeHtml: esc, escapeAttribute: escA, normalize } = S;

  // <regras>
  // Quantas pedir (a ordem final é feita aqui) e quantas mostrar. Código
  // impresso mostra mais: "4/102" existe em vários sets, e o Charizard de 1999
  // é o mais antigo deles.
  const PEDE = 60, MOSTRA = 8, MOSTRA_CODIGO = 12;
  const FRACAO = /^#?\s*\d{1,4}\s*\/\s*\d{1,4}$/;
  // "op05-119", "sv03.5 198", "1 216": a segunda parte tem número. Sem essa
  // trava "sol ring" e "charizard ex" baixavam o índice de sets de 50 jogos.
  const CODIGO = /^[a-z0-9.]{1,12}[\s\-/·]+(?=[a-z]*\d)[a-z0-9]{1,6}$/i;

  // A borda devolve por palavra inteira e depois pelo lançamento mais novo.
  // Aqui entram: a relevância pelo NOME e NÚMERO (senão "pikachu 58" abria com
  // a Arezu 058 do set "Pikachu & Clefairy…"), o que já foi lançado antes do
  // que ainda vai sair, e o idioma que a pessoa lê antes dos outros.
  // Se nenhuma carta legível casou pelo nome ("mitsuhiro arita" casa pelo
  // ilustrador), a nota não separa nada e só empurrava as japonesas, que ganham
  // pontos por não ter letra latina.
  function ordena(cartas, nota, idioma, hoje) {
    const lingua = (c) => { const l = String(c.language || "en").slice(0, 2); return l === "en" || l === idioma ? 0 : 1; };
    const futura = (c) => (String(c.setReleaseDate || "") > hoje ? 1 : 0);
    const lista = cartas.map((c, i) => ({ c, i, n: nota(c), l: lingua(c), f: futura(c) }));
    if (lista.some((x) => !x.l) && !lista.some((x) => !x.l && x.n)) lista.forEach((x) => { x.n = 0; });
    return lista.sort((a, b) => b.n - a.n || a.f - b.f || a.l - b.l || a.i - b.i)
      .map((x) => x.c);
  }
  const junta = (s) => normalize(s).replace(/[\s\-/·]/g, "");
  // Menos de 3 letras latinas é meio nome ("pi" casa com 7 mil cartas) e só
  // gastaria leitura do banco. "ミュ" e "25" já dizem alguma coisa.
  const vaiNaBorda = (q) => q.length > 2 || (q.length === 2 && !/^[\x00-\x7f]*[a-z][\x00-\x7f]*$/i.test(q));
  // </regras>

  const guardadas = new Map(); // "jogo|busca" → resposta já montada
  let pedida = "", timer = 0, ultimas = [];

  // O caminho antigo do código impresso: acha pelo índice de sets de cada jogo.
  const porCodigo = async (q, game) => (await S.cmdkCardsByCode(q).catch(() => []))
    .filter((h) => !game || h.game === game).map((h) => Object.assign({}, h.card, { game: h.game }));

  async function procura(q, game) {
    const r = await S.searchApiFull(game || "all", q, false, PEDE);
    const codigo = CODIGO.test(q), fracao = FRACAO.test(q);
    let cards = r ? r.cards : [];
    const texto = (r && r.ajuste) || q;
    const nota = (c) => S.searchRelevance(c, texto);
    cards = ordena(cards, nota, S.getLanguage().slice(0, 2), new Date().toISOString().slice(0, 10));
    // O número impresso inteiro ("op05-119") ou o nome ("pikachu 58") na 1ª
    // carta já responde; senão pode ser código de set + número ("sv03.5 198"),
    // que a borda não conhece.
    const certeza = cards.length && (junta(cards[0].number) === junta(q) || normalize(cards[0].name).includes(normalize(q).split(/[\s\-/·]+/)[0]));
    if (fracao ? !cards.length : codigo && !certeza) {
      const doCodigo = await porCodigo(q, game);
      const ids = new Set(doCodigo.map((c) => c.id));
      cards = doCodigo.concat(cards.filter((c) => !ids.has(c.id)));
    }
    if (!r && !cards.length) return null; // sem borda: a lista de antes
    return {
      cards: cards.slice(0, codigo || fracao ? MOSTRA_CODIGO : MOSTRA),
      total: Math.max((r && r.total) || 0, cards.length),
      jogos: [...new Set(cards.map((c) => c.game))],
      ajuste: (r && r.ajuste) || "",
      // Nenhuma carta com isso no nome: casou pelo set ou pelo ilustrador, e é
      // a linha dele que responde. Número solto ("151") idem: há milhares de
      // cartas 151 e um set com esse nome.
      porFora: !!cards.length && !codigo && !fracao && (/^\d+$/.test(q) || !nota(cards[0]))
    };
  }

  // ── Linhas ───────────────────────────────────────────────────────────────
  const ICONE = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const MAIS = ICONE('<path d="M12 5v14M5 12h14"/>');
  const CORACAO = ICONE('<path d="M20.8 5.6a5.2 5.2 0 0 0-7.4 0L12 7l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21.5l8.8-8.5a5.2 5.2 0 0 0 0-7.4z"/>');
  const lojas = {};
  const loja = (tipo, g) => lojas[tipo + g] || (lojas[tipo + g] = tipo === "wl" ? S.createWishlistStore(g) : S.createCollectionStore(g));

  // Quem já tem a carta vê "×2" no lugar do +.
  function pinta(btn, tipo, card) {
    const v = S.defaultVariant(card);
    if (tipo === "wl") {
      const on = loja("wl", card.game).has(card.id, v);
      btn.classList.toggle("done", on);
      btn.setAttribute("aria-pressed", String(on));
      return;
    }
    const n = loja("col", card.game).variantTotal(card.id, v);
    btn.classList.toggle("done", n > 0);
    btn.innerHTML = n > 0 ? `×${n}` : MAIS;
    btn.setAttribute("aria-label", n > 0 ? `${t("cmdk.addCol")} (${t("card.haveN", { n })})` : t("cmdk.addCol"));
  }

  function linha(card, group) {
    // Endereço da CARTA: o de antes abria o set e a pessoa procurava de novo.
    const url = S.detailUrl("set", card.set, "", card.game, { card: card.id, setId: card.setId });
    const idioma = String(card.language || "en").slice(0, 2) === "en" ? "" : S.cardLanguageLabel(card.language);
    return {
      group, name: card.name, game: card.game, card, url,
      html: () => {
        const src = S.cardImageSources(card);
        return `<span class="cmdk-thumb">${S.localizedImg(src.url, { alt: "", fallback: src.fallback, loading: "lazy", thumb: true })}</span>
          <span class="cmdk-item-name"><span class="cmdk-card-nome">${esc(card.name)}</span>
            <small class="cmdk-card-sub">${esc(S.dotJoin(card.number, card.set))}</small>
            <small class="cmdk-card-sub">${esc(S.dotJoin(S.gameLabel(card.game), idioma))}</small></span>
          <span class="cmdk-actions">
            <button type="button" class="cmdk-add" data-cmdk-add="wl" aria-label="${escA(t("cmdk.addWl"))}">${CORACAO}</button>
            <button type="button" class="cmdk-add" data-cmdk-add="col">${MAIS}</button>
          </span>`;
      }
    };
  }

  const ESPERA = `<div class="cmdk-espera" aria-hidden="true">${'<div class="skel"></div>'.repeat(4)}</div>`;
  const aviso = (texto) => `<p class="cmdk-empty">${esc(texto)}</p>`;

  // A lista inteira da paleta. `indice` = espécies, sets e ilustradores que
  // casaram; `atalhos` = "Buscar nas cartas", um por jogo; `pronto` = redesenha.
  // Na lista que volta: `antes` = HTML acima das linhas; `carregando` = as
  // cartas ainda vêm (a estatística de busca vazia espera).
  function monta({ q, game, indice, atalhos, pronto }) {
    const chave = `${game}|${q}`;
    if (!vaiNaBorda(q)) { pedida = ""; clearTimeout(timer); return indice.concat(atalhos); }
    const exatos = indice.filter((x) => x.tipo !== "pokemon" && normalize(x.name) === normalize(q));
    const resto = indice.filter((x) => !exatos.includes(x));
    const r = guardadas.get(chave);
    if (r === undefined) {
      if (pedida !== chave) {
        pedida = chave;
        clearTimeout(timer);
        // Espera a pessoa parar de digitar: uma ida à borda por palavra.
        timer = setTimeout(async () => {
          const achou = await procura(q, game).catch(() => null);
          if (achou) ultimas = achou.cards;
          guardadas.set(chave, achou);
          // Falha não fica guardada: a próxima digitação tenta de novo.
          if (pedida === chave) { pedida = ""; pronto(); }
          if (!achou) guardadas.delete(chave);
        }, 250);
      }
      // Enquanto não chega, ficam as da busca anterior que ainda servem
      // ("luf" → "luffy"): a tela não pisca a cada letra.
      const servem = ultimas.filter((c) => (!game || c.game === game) && normalize(c.name).includes(normalize(q)));
      const lista = exatos.concat(servem.map((c) => linha(c, t("cmdk.cards"))), resto);
      if (!servem.length && !exatos.length) lista.antes = ESPERA;
      lista.carregando = true;
      return lista;
    }
    if (!r) return indice.concat(atalhos);
    const busca = r.ajuste || q;
    const todas = {
      explore: true, group: "", name: t("cmdk.all", { n: r.total.toLocaleString(S.getLocale()) }),
      url: `${game ? `cards?game=${game}&` : "explore?"}q=${encodeURIComponent(busca)}`
    };
    const linhas = r.cards.map((c) => linha(c, t("cmdk.cards")));
    const falta = r.total > r.cards.length;
    if (falta) linhas.push(todas);
    const porJogo = falta && !game && r.jogos.length > 1 ? atalhos.filter((a) => r.jogos.includes(a.game)) : [];
    const lista = r.porFora ? indice.concat(linhas, porJogo) : exatos.concat(linhas, resto, porJogo);
    if (!r.total) lista.antes = aviso(t("cmdk.none", { q }));
    else if (r.ajuste) lista.antes = aviso(t("explore.ajuste", { q, a: r.ajuste }));
    return lista;
  }

  // Toque no + (soma uma cópia; repetir soma mais) ou no coração, sem sair da
  // busca: quem abriu um booster marca várias seguidas.
  function marca(btn, item) {
    if (!item || !item.card) return;
    const card = item.card, tipo = btn.dataset.cmdkAdd, v = S.defaultVariant(card);
    if (tipo === "wl") loja("wl", card.game).toggle(card.id, v);
    else loja("col", card.game).add(card.id, v, S.DEFAULT_CONDITION, 1);
    pinta(btn, tipo, card);
  }

  // Depois que a paleta põe as linhas na tela: o estado de cada botão.
  function acende(caixa, items) {
    caixa.querySelectorAll("[data-cmdk-add]").forEach((btn) => {
      const it = items[Number(btn.closest("[data-cmdk-i]").dataset.cmdkI)];
      if (it && it.card) pinta(btn, btn.dataset.cmdkAdd, it.card);
    });
  }

  window.TCGBuscaCartas = { monta, marca, acende, _regras: { ordena, vaiNaBorda, CODIGO, FRACAO } };
})();
