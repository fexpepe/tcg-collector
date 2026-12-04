// A casca do app EM INGLÊS na borda (2026-12-03, passo 2 da troca de público,
// docs/IDIOMAS.md). As telas do jogo (sets.html) e do set e da carta
// (detail.html) nascem com o texto de interface em português: "Procurar:",
// "Ordenar:", "Inglês / Português / Japonês", "cartas marcadas"… Nos jogos
// cujo endereço já é em inglês (JOGOS_RAIZ_EN, em jogos.js), a borda escreve o
// título, a descrição e o conteúdo em inglês; sem isto, o HTML que o robô sem
// JS lê misturava os dois idiomas, e quem lê em inglês via o português piscar
// até o shared.js traduzir (o theme.js não segura o texto de quem lê no idioma
// do HTML).
//
// Mesmo desenho da home em inglês (home-en.js): o texto NÃO é copiado à mão.
// Sai das chaves do src/i18n.js, as mesmas que a tela usa, por uma tabela
// gerada (casca-en-textos.js, por scripts/gen-casca-en.mjs), e o
// tests/casca-en.test.mjs reprova se ela ficar pra trás. A troca é a do
// applyTranslations do shared.js: data-i18n troca o texto, data-i18n-aria o
// aria-label, data-i18n-placeholder o placeholder e data-i18n-title o title.
//
// Elemento VAZIO na casca fica vazio: é texto que só o navegador põe (o cartão
// da saída de emergência, que o CSS escreve; ver .falha-boot no styles.css).
// O HTMLRewriter não sabe, ao abrir a tag, se ela está vazia; por isso a
// tabela não leva chave de elemento vazio (o gerador recusa), e a troca só
// mexe em chave que está na tabela. O <title> também fica de fora: quem o
// escreve é a borda (tituloDaTela, em decora-app.js).
//
// Desde o passo 4 (2026-12-04) os próprios sets.html e detail.html são
// escritos em inglês (scripts/html-en.mjs), e esta troca dá o mesmo texto que
// já está lá. Ela fica: é a rede se o HTML escorregar (o tests/html-en.test.mjs
// reprova, mas o deploy de um commit sem o teste passaria), e a tabela dela
// (casca-en-textos.js) é a que os índices escritos pela borda leem.

// Texto que a casca traz SEM data-i18n porque é o cliente quem o escreve, com
// um número (o contador de resultados do sets.html: "0 resultados", até o
// app.js contar). Um data-i18n ali faria a tradução do cliente apagar o
// número; a borda põe o mesmo molde em inglês, com o número da casca.
export const TROCAS_SEM_CHAVE = [{ seletor: "#resultCount", chave: "results.count.other", n: 0 }];

// Textos que a BORDA escreve na tela (os índices de sets e de cartas, e os de
// artistas e de decks no pé de /artists e /decks, em indices.js, e as trocas
// sem chave acima) e que a casca não marca: vão na mesma tabela.
export const CHAVES_DA_BORDA = ["idx.artistsTitle", "idx.cardWord", "idx.cardsOf", "idx.cardsWord", "idx.decksTitle", "idx.setsOf", "idx.viewList",
  ...TROCAS_SEM_CHAVE.map((x) => x.chave)];

const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// Tag de abertura por vez, com os atributos (aspas podem conter ">").
const RE_TAG = /<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
function lerAttr(attrs, nome) {
  const m = new RegExp(`(?:^|\\s)${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(attrs);
  return m ? (m[1] !== undefined ? m[1] : m[2]) : null;
}

// As chaves de tradução de uma casca: { chaves, vazias }. `chaves` é o que a
// troca usa (texto de elemento com conteúdo, aria-label, placeholder, title);
// `vazias`, as de data-i18n em elemento vazio, que a tabela não pode levar.
export function chavesDaCasca(html) {
  const fonte = String(html);
  const chaves = new Set();
  const vazias = new Set();
  const re = new RegExp(RE_TAG.source, "g");
  let m;
  while ((m = re.exec(fonte))) {
    const [, nome, attrs] = m;
    for (const tipo of ["aria", "placeholder", "title"]) {
      const k = lerAttr(attrs, `data-i18n-${tipo}`);
      if (k) chaves.add(k);
    }
    const k = lerAttr(attrs, "data-i18n");
    if (!k || nome.toLowerCase() === "title") continue;
    const vazio = new RegExp(`^\\s*</${nome}\\s*>`, "i").test(fonte.slice(re.lastIndex, re.lastIndex + 80));
    (vazio ? vazias : chaves).add(k);
  }
  return { chaves: [...chaves].sort(), vazias: [...vazias].sort() };
}

// Os manipuladores do HTMLRewriter. Puros o bastante pra testar com um
// elemento de mentira (o HTMLRewriter não roda em node). `nomeDoJogo` entra no
// {game}, como no traduzCedo do theme.js.
export function trocasDaCasca(textos, nomeDoJogo) {
  const t = (k) => (k && tem(textos, k) ? String(textos[k]).split("{game}").join(nomeDoJogo || "Pokémon") : null);
  const poeAttr = (fonte, alvo) => ({ element(el) {
    const v = t(el.getAttribute(fonte));
    if (v != null) el.setAttribute(alvo, v);
  } });
  return {
    texto: { element(el) {
      // O <title> é da borda; e quem já tirou o data-i18n (o h1 do set, o
      // tituloDaTela) escreveu o texto dele: getAttribute devolve null.
      if (String(el.tagName).toLowerCase() === "title") return;
      const v = t(el.getAttribute("data-i18n"));
      if (v != null) el.setInnerContent(v, { html: false });
    } },
    aria: poeAttr("data-i18n-aria", "aria-label"),
    placeholder: poeAttr("data-i18n-placeholder", "placeholder"),
    title: poeAttr("data-i18n-title", "title"),
    semChave: TROCAS_SEM_CHAVE.map(({ seletor, chave, n }) => [seletor, { element(el) {
      const v = t(chave);
      if (v != null) el.setInnerContent(v.split("{n}").join(String(n)), { html: false });
    } }])
  };
}

// Pendura as trocas num HTMLRewriter. Registre DEPOIS dos manipuladores que
// escrevem texto próprio (título, h1): eles tiram o data-i18n antes.
export function traduzCasca(rw, textos, nomeDoJogo) {
  const h = trocasDaCasca(textos, nomeDoJogo);
  let r = rw
    .on("[data-i18n]", h.texto)
    .on("[data-i18n-aria]", h.aria)
    .on("[data-i18n-placeholder]", h.placeholder)
    .on("[data-i18n-title]", h.title);
  for (const [seletor, manipulador] of h.semChave) r = r.on(seletor, manipulador);
  return r;
}
