// Lógica PURA do sync da TCGCSV pro Pokémon (scripts/sync-tcgcsv-pokemon.mjs):
// casar set nosso ↔ grupo do TCGplayer, casar carta ↔ produto pelo número,
// sintetizar carta nova. Sem rede e sem fs de propósito — é o que os testes
// travam (tests/tcgcsv-pokemon.test.mjs), já que o sync de verdade só roda no
// deploy com a fonte viva.
import { dataDoGrupo, normNum, numDoId } from "./sync-common.mjs";
import { cardNameKey } from "./set-supersede.mjs";
import { compactTcgcsvPrice, chunkNumberPrefixes, missAllowed, VARIANTS, variantOfPrinting } from "./pricing.mjs";

// ── Nome de set: TCGdex ↔ TCGplayer ─────────────────────────────────────────
// O TCGplayer decora o nome com o código da era ("SWSH07: Evolving Skies",
// "SV01: Scarlet & Violet Base Set", "SM - Ultra Prism", "XY - Evolutions",
// "HS—Undaunted") e sufixos ("Base Set", "Trainer Gallery"); a TCGdex escreve
// o nome limpo ("Evolving Skies", "Scarlet & Violet"). A normalização tira
// tudo isso e iguala "&"/"and", acento e caixa. Devolve as duas formas: com e
// sem o sufixo "base set" — "Expedition Base Set" (TCGplayer) É "Expedition"
// (TCGdex), mas "Base Set" sozinho tem que continuar sendo "Base Set".
export function normalizeSetName(name) {
  let s = String(name || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  s = s.replace(/^\s*(?:swsh|sv|sm|xy|bw|hs|hgss|dp|pl|pop|ex|me|mep|svp|swshp)\s*\d*(?:\.\d)?\s*[:\-–—]\s*/, ""); // "SWSH07: ", "SM - ", "XY - "
  s = s.replace(/^\s*(?:sv|swsh|sm|xy|bw)\s*:\s*/, "");
  s = s.replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  s = s.replace(/^(?:pokemon\s+)?(?:tcg\s+)?/, "");
  const semBase = s.replace(/\s+base\s+set$/, "").trim();
  return { full: s, short: semBase || s };
}

// Todas as chaves pelas quais um nome pode casar (as duas formas + apelidos
// de era que a TCGdex escreve diferente do TCGplayer).
const ALIAS = {
  "expedition": ["expedition base set"],
  "ruby and sapphire": ["ex ruby and sapphire"],
  "sword and shield": ["sword and shield base set"],
  "scarlet and violet": ["scarlet and violet base set"],
  "sun and moon": ["sm base set", "sun and moon base set"],
  "black and white": ["black and white base set"],
  "diamond and pearl": ["diamond and pearl base set"],
  "151": ["scarlet and violet 151"],
  "shining fates": ["shining fates shiny vault"],
  "hidden fates": ["hidden fates shiny vault"],
  "wizards black star promos": ["wotc promo", "wizards of the coast promos"],
  "mcdonald s collection 2011": ["mcdonald s promos 2011"]
};
export function setNameKeys(name) {
  const n = normalizeSetName(name);
  const keys = new Set([n.full, n.short]);
  for (const k of [...keys]) for (const a of ALIAS[k] || []) keys.add(a);
  for (const [canon, aliases] of Object.entries(ALIAS)) if (aliases.includes(n.full) || aliases.includes(n.short)) keys.add(canon);
  keys.delete("");
  return [...keys];
}

// Índice dos grupos do TCGplayer por chave de nome. Um nome pode ter vários
// grupos (o TCGplayer separa "Brilliant Stars" e "Brilliant Stars Trainer
// Gallery"; a TCGdex junta os dois num chunk) — por isso lista, não valor.
export function indexGroupsByName(groups) {
  const idx = new Map();
  for (const g of groups || []) {
    if (!g || g.groupId == null) continue;
    for (const k of setNameKeys(g.name)) {
      if (!idx.has(k)) idx.set(k, []);
      idx.get(k).push(g);
    }
  }
  return idx;
}

// Candidatos de grupo pra um set nosso: pelo nome exato normalizado, mais as
// galerias-irmãs ("<nome> trainer gallery" / "galarian gallery") que na TCGdex
// vivem no mesmo chunk. Sem candidato → o set fica com o preço da TCGdex.
export function candidateGroups(ourSet, groupIndex) {
  const out = [];
  const seen = new Set();
  const push = (g) => { if (g && !seen.has(g.groupId)) { seen.add(g.groupId); out.push(g); } };
  for (const k of setNameKeys(ourSet.name)) {
    for (const g of groupIndex.get(k) || []) push(g);
    for (const suf of [" trainer gallery", " galarian gallery", " shiny vault"]) for (const g of groupIndex.get(k + suf) || []) push(g);
  }
  return out;
}

// Número da carta no produto do TCGplayer (extendedData "Number": "4/102",
// "SWSH227", "TG08/TG30", "025/165") → chave normNum ("4", "swsh227", "tg8", "25").
export function productNumber(product) {
  const d = (product && product.extendedData || []).find((e) => e && e.name === "Number");
  return d ? String(d.value) : "";
}
export function productKey(product) {
  const n = productNumber(product);
  return n ? normNum(n) : "";
}

// Foto do produto no CDN do TCGplayer. Produto cadastrado sem foto (imageCount
// 0) responde 403 nessa URL, e a carta ficava com endereço de imagem quebrado em
// vez de sem imagem — conferido em 58 de 58 (24/12/2026). Sem o campo, vale
// tentar a URL, como sempre foi.
export function productImage(product) {
  if (!product || product.productId == null || product.imageCount === 0) return "";
  return `https://tcgplayer-cdn.tcgplayer.com/product/${product.productId}_in_400x400.jpg`;
}

// "Charizard ex - 199/165" / "Pikachu (025/165) (Poke Ball Pattern)" → nome
// limpo. O número já vai no campo próprio; sufixos de padrão ("Master Ball
// Pattern", "Poke Ball Pattern") são impressões separadas do MESMO número e
// ficam no nome, que é como o TCGplayer as distingue.
export function cleanProductName(name) {
  let s = String(name || "");
  // " - 199/165", " - SWSH227", " - 227/S-P" (o denominador JP é o código do set)
  s = s.replace(/\s*-\s*[A-Za-z]*\s?\d{1,4}[A-Za-z]?(?:\/[A-Za-z0-9-]{1,8})?\s*$/, "");
  s = s.replace(/\s*\(\s*[A-Za-z]*\d{1,4}[A-Za-z]?(?:\/[A-Za-z0-9-]{1,8})?\s*\)/g, "");     // " (025/165)"
  return s.replace(/\s{2,}/g, " ").trim();
}

// Versão de prêmio ou de equipe, que o TCGplayer vende como produto à parte com
// o MESMO número da carta comum: "[Staff]", "(Prerelease Staff)", "[Winner]",
// "[Top 16]", "[2nd Place]", "[W Stamped]", "[Pokemon Center NY]", "[Set of 4]".
// Lista fechada de propósito: colchete também é nome de carta ("Professor's
// Research [Professor Oak]", "Unown [A]").
const CARIMBO = /[[(][^\])]*\b(?:staff|winner|champion|(?:semi-|quarter[- ])?finalist|top (?:\d+|sixteen|thirty-two)|\d(?:st|nd|rd|th) place|w stamped|pokemon center|set of \d+)\b/i;

// Produto "principal" entre vários do mesmo número (arte base × "Poke Ball
// Pattern" × "Master Ball Pattern"…), nesta ordem:
//   1. sem carimbo de prêmio ou de equipe. Até 2027-01-01 só o preço desempatava,
//      e a promo de pré-lançamento levava o da [Staff], 5 a 40 vezes maior: a
//      Charizard SWSH066 saía a US$ 651 no lugar de US$ 99. Se a comum não tem
//      preço lá, a carta fica sem, e não com o da carimbada;
//   2. nome sem parêntese;
//   3. com preço de mercado (venda): o pedido de um anúncio parado não ganha de
//      venda de verdade;
//   4. o maior preço (é a impressão que existe de verdade no mercado).
export function pickMainProduct(products, priceOf, temVenda = () => false) {
  let best = null, bestScore = -1;
  for (const p of products) {
    const nome = String(p.name || "");
    const score = (CARIMBO.test(nome) ? 0 : 4e9) + (/\(/.test(nome) ? 0 : 2e9) + (temVenda(p) ? 1e9 : 0) + (priceOf(p) || 0);
    if (score > bestScore) { best = p; bestScore = score; }
  }
  return best;
}

// Casa os produtos de um grupo com o chunk nosso. Devolve:
//   entries: { cardId: { u, v?, img } }
//   misses:  produtos com número fora do chunk E dentro do padrão de numeração
//            (candidatos a carta nova; a guarda missAllowed é a de sempre)
//   matched/total: pra confirmar que o grupo é mesmo o set (ver groupFits)
//   extraNumbers: RegExp de numeradores fora do padrão conferidos à mão
//            (extraNumbersOf) — passa direto pela guarda missAllowed
//   produtos: { productId: cardId } do produto que está no grupo com o número de
//            OUTRA carta (ja.produtos no tcgcsv-set-map.json). Sai do casamento
//            por número e grava direto na carta dele. Sem isso a Taipei's
//            Pikachu, que é a 057/SV-P em chinês, ganhava da Penny (a 057/SV-P
//            japonesa) por ter preço, e a Penny aparecia a US$ 119 (25/12/2026).
export function matchGroup(chunk, products, prices, { setId, lang, extraNumbers, produtos }) {
  const suffix = lang === "en" ? "" : `-${lang}`;
  const byKey = new Map();
  for (const c of chunk || []) {
    const local = String(c.id).replace(`${setId}-`, "").replace(/-(pt|ja|zh-cn|zh-tw|zh)$/, "");
    const k = normNum(local);
    if (k && !byKey.has(k)) byKey.set(k, c.id);
  }
  const rowsByProduct = new Map();
  for (const p of prices || []) {
    if (!p || p.productId == null) continue;
    if (!rowsByProduct.has(p.productId)) rowsByProduct.set(p.productId, []);
    rowsByProduct.get(p.productId).push(p);
  }
  const priceOf = (p) => { const c = compactTcgcsvPrice(rowsByProduct.get(p.productId)); return c ? c.u : 0; };
  const temVenda = (p) => (rowsByProduct.get(p.productId) || []).some((r) => Number(r.marketPrice) > 0);
  const entries = {};
  const byNumber = new Map();
  for (const p of products || []) {
    const k = productKey(p);
    if (!k) continue; // selado (booster, ETB…) não tem Number
    const deOutra = produtos && produtos[p.productId];
    if (deOutra) {
      const e = { ...(productImage(p) ? { img: productImage(p) } : {}), ...(compactTcgcsvPrice(rowsByProduct.get(p.productId)) || {}) };
      if (Object.keys(e).length) entries[deOutra] = e;
      continue;
    }
    if (!byNumber.has(k)) byNumber.set(k, []);
    byNumber.get(k).push(p);
  }
  const prefixes = chunkNumberPrefixes(chunk);
  const misses = [];
  let matched = 0;
  // Set importado INTEIRO (sem chunk): o mesmo numerador com denominadores
  // diferentes são cartas DIFERENTES — a Classic Collection reimprime cada
  // carta com o número original ("Blastoise 2/102" e "Blaine's Charizard
  // 2/132" conviviam na de 2021), e escolher uma perderia a outra. A primeira
  // (menor denominador) fica com o id simples; as demais levam o denominador
  // no id (idExtra). Num set que já existe a régua é a de sempre: um número =
  // uma carta, e o que sobra são impressões (Poke Ball Pattern…) da mesma.
  const importMode = !(chunk && chunk.length);
  for (const [k, list] of byNumber) {
    const buckets = importMode ? splitByDenominator(list) : [{ den: "", list }];
    buckets.forEach((b, i) => {
      const main = pickMainProduct(b.list, priceOf, temVenda);
      const compact = compactTcgcsvPrice(rowsByProduct.get(main.productId));
      const img = productImage(main);
      const ourId = byKey.get(k);
      if (ourId) {
        matched++;
        const e = img ? { img } : {};
        if (compact) Object.assign(e, compact);
        if (img || compact) entries[ourId] = e;
      } else if (missAllowed(productNumber(main), prefixes, extraNumbers)) {
        // Impressões que o TCGplayer vende deste produto, na ordem canônica: é a
        // lista de variantes da carta sintetizada (uma promo só-Holo tem que
        // nascer ["Holo"], não ["Normal"], senão a Coleção oferece a versão errada).
        const printings = VARIANTS.filter((v) => (rowsByProduct.get(main.productId) || []).some((r) => variantOfPrinting(r.subTypeName) === v));
        misses.push({ product: main, key: i ? `${k}-${b.den}` : k, idExtra: i ? b.den : "", price: compact, img, variants: printings });
      }
    });
  }
  return { entries, misses, matched, total: byNumber.size, ourCount: byKey.size, suffix };
}
// Produtos do mesmo numerador agrupados pelo denominador impresso ("4/102" →
// "102"; sem barra → ""), em ordem numérica (depois alfabética) pra o id ser
// estável entre builds.
export function splitByDenominator(products) {
  const by = new Map();
  for (const p of products) {
    const n = productNumber(p);
    const den = n.includes("/") ? n.split("/")[1].trim().toLowerCase() : "";
    if (!by.has(den)) by.set(den, []);
    by.get(den).push(p);
  }
  const num = (d) => (/^\d+$/.test(d) ? Number(d) : Infinity);
  return [...by.entries()].sort((a, b) => num(a[0]) - num(b[0]) || a[0].localeCompare(b[0])).map(([den, list]) => ({ den, list }));
}

// Casamento por NOME, pra set cuja numeração NÃO bate com a do TCGplayer.
//
// Por que existe (19/09/2026): a Classic Collection é numerada de dois jeitos.
// A TCGdex dá número sequencial ao set (001–030 no "30th Classic Collection",
// CC001–CC025 no "Celebrations Classic Collection" de 2021) e o TCGplayer
// mantém o número ORIGINAL da carta reimpressa ("Blastoise - 2/102"). Nenhum
// número bate, o groupFits não confirma o grupo e o set inteiro ficava sem
// preço e sem imagem — era o estado do 30th-c e do cel25cc.
//
// A régua é conservadora de propósito, porque preço errado numa carta é pior
// que preço nenhum (a mesma razão que já vale pra imagem):
//   • só casa nome INEQUÍVOCO — uma carta no chunk e um produto no grupo. As
//     duas metades do "Darkrai & Cresselia LEGEND" ficam de fora por isso, e
//     tudo bem: 28 de 30 com preço é melhor que 30 sem;
//   • NUNCA sintetiza carta nova. O número do TCGplayer não serve de id aqui —
//     usá-lo seria recriar a duplicata DENTRO do set;
//   • quem chama só aceita o resultado se ele cobrir metade do chunk (nameFits).
//
// Devolve { entries, matched, ourCount } — sem misses, de propósito.
export function matchGroupByName(chunk, products, prices) {
  const cards = chunk || [];
  if (!cards.length) return { entries: {}, matched: 0, ourCount: 0 };
  const porNome = (lista, nomeDe) => {
    const m = new Map();
    for (const x of lista || []) {
      const k = cardNameKey(nomeDe(x));
      if (!k) continue;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(x);
    }
    return m;
  };
  const nossas = porNome(cards, (c) => c.name);
  const deles = porNome((products || []).filter((p) => productKey(p)), (p) => cleanProductName(p.name));
  const rowsByProduct = new Map();
  for (const r of prices || []) {
    if (!r || r.productId == null) continue;
    if (!rowsByProduct.has(r.productId)) rowsByProduct.set(r.productId, []);
    rowsByProduct.get(r.productId).push(r);
  }
  const entries = {};
  let matched = 0;
  for (const [k, minhas] of nossas) {
    const seus = deles.get(k);
    if (!seus || minhas.length !== 1 || seus.length !== 1) continue; // ambíguo: fica de fora
    const prod = seus[0];
    const compact = compactTcgcsvPrice(rowsByProduct.get(prod.productId));
    const img = productImage(prod);
    const e = img ? { img } : {};
    if (compact) Object.assign(e, compact);
    if (img || compact) entries[minhas[0].id] = e;
    matched++;
  }
  return { entries, matched, ourCount: cards.length };
}
// O casamento por nome só vale se cobrir METADE do chunk — mesma régua do
// groupFits, pra um punhado de homônimos não confirmar um grupo que não é o set.
export function nameFits(m) {
  return Boolean(m && m.ourCount && m.matched / m.ourCount >= 0.5);
}

// Casamento carta a carta pelo productId, pros sets em que nem o número nem o
// nome servem: os japoneses de 1996–2001 e os Trainer Kits em inglês.
//
// Por que existe (24/12/2026): o TCGplayer não dá número às cartas dessa época,
// e o nome não substitui o número aqui. O nosso é o japonês (no neo3 a TCGdex
// ainda traz tradução automática, "航海" no lugar de アズマオウ) e os sets de
// ginásio têm duas cartas do mesmo Pokémon do mesmo dono, que só o nível separa.
// Então o par foi conferido uma vez, na foto, e gravado: o productId é estável
// (é a chave do TCGplayer) e o número do ID também. É o do id, e não o
// `number`, porque o impresso pode ser corrigido depois: a Dark Houndoom do neo4
// vem da TCGdex como 229 e o enrich-ja, que roda depois daqui, a passa pra 024.
// Por `number` ela casava no build completo e deixava de casar no snapshot, com
// o CI vermelho em toda PR (26/12/2026).
//
// Nunca sintetiza carta nova, como o matchGroupByName e pelo mesmo motivo: sem
// número lá, não há id a dar. Produto que sumiu do grupo só não casa.
//
// Nos Trainer Kits em inglês o motivo é outro: um grupo do TCGplayer vale pelas
// DUAS metades do kit (Latias e Latios), as duas numeradas de 1 a 30. Por
// número, a carta 5 de uma metade levaria a foto da 5 da outra.
//   cartas: { número do id: productId } (data/tcgcsv-ja-produtos.json e
//           data/tcgcsv-en-produtos.json)
//   semFoto: Set de números cujo par só vale pro preço — a imagem de lá não é a
//            carta (o cartaz "Image Coming Soon" conta como foto na imageCount)
//            ou tem marca d'água sobre a arte (PMCG1, 3, 4 e neo1, 2, 4)
export const numeroDoId = (id) => String(id).replace(/-ja$/, "").split("-").pop(); // neo4-229-ja → 229
export function matchGroupByProduct(chunk, products, prices, cartas, semFoto) {
  const byId = new Map((products || []).filter((p) => p && p.productId != null).map((p) => [p.productId, p]));
  const rowsByProduct = new Map();
  for (const r of prices || []) {
    if (!r || r.productId == null) continue;
    if (!rowsByProduct.has(r.productId)) rowsByProduct.set(r.productId, []);
    rowsByProduct.get(r.productId).push(r);
  }
  const entries = {};
  let matched = 0;
  for (const c of chunk || []) {
    const num = numeroDoId(c.id);
    const prod = byId.get((cartas || {})[num]);
    if (!prod) continue;
    matched++;
    const img = semFoto && semFoto.has(num) ? "" : productImage(prod);
    const compact = compactTcgcsvPrice(rowsByProduct.get(prod.productId));
    if (img || compact) entries[c.id] = { ...(img ? { img } : {}), ...(compact || {}) };
  }
  return { entries, misses: [], matched, total: byId.size, ourCount: (chunk || []).length };
}
// setId -> [{ grupo, cartas, semFoto }] a partir do data/tcgcsv-en-produtos.json.
// O contrário do japonês (grupo -> set): aqui um grupo serve a dois sets nossos.
export function enProductPins(pins) {
  const m = new Map();
  for (const [setId, p] of Object.entries(pins || {})) {
    if (!p || !p.grupos) continue;
    const semFoto = new Set(p.semFoto || []);
    m.set(setId, Object.entries(p.grupos).map(([grupo, cartas]) => ({ grupo, cartas, semFoto })));
  }
  return m;
}
// { nome do grupo -> { setId, cartas, semFoto } } a partir do data/tcgcsv-ja-produtos.json
// (as chaves que não são set, como a "_" do comentário, ficam de fora).
export function jpProductPins(pins) {
  const m = new Map();
  for (const [setId, p] of Object.entries(pins || {})) {
    if (p && p.grupo && p.cartas) m.set(p.grupo, { setId, cartas: p.cartas, semFoto: new Set(p.semFoto || []) });
  }
  return m;
}

// Um grupo do TCGplayer É o set nosso quando os números batem: metade das
// nossas cartas achadas nele (ou metade das dele nas nossas, pra chunk que
// junta galeria + set). Nome igual sozinho não basta — "Base Set" existe em
// três eras e o Cardmarket/TCGplayer reciclam nomes.
export function groupFits(m) {
  if (!m || !m.ourCount || !m.total) return false;
  return m.matched / m.ourCount >= 0.5 || m.matched / m.total >= 0.5;
}

// Código do set japonês no nome do grupo: "SV4a: Shiny Treasure ex" -> "SV4a";
// "SV-P Promotional Cards" -> "SV-P"; "S-P Promotional Cards" -> "S-P". Sem
// código reconhecível → null (o sync loga e pula: não dá pra dar setId estável).
export function jpSetCode(name) {
  const s = String(name || "").trim();
  let m = s.match(/^([A-Za-z0-9.-]+)\s*[:：]\s*\S/);
  if (m) return m[1];
  m = s.match(/^([A-Za-z0-9-]+(?:-P)?)\s+Promo(?:tional)?\b/i);
  if (m) return m[1];
  return null;
}
// Nome do set sem o código: "SV4a: Shiny Treasure ex" -> "Shiny Treasure ex".
export function jpSetTitle(name) {
  return String(name || "").replace(/^[A-Za-z0-9.-]+\s*[:：]\s*/, "").trim() || String(name || "");
}

// Apelido de um grupo JP (data/tcgcsv-set-map.json, ja.alias): pelo NOME
// exato do grupo ("SV: Stellar Miracle Deck Build Box" -> "SVK") ou pelo
// código ("SVP" -> "SV-P"). O nome vem primeiro porque é o que desambigua:
// o TCGplayer batiza dezenas de decks iniciais só com o código da era.
export function jpAliasOf(group, code, alias) {
  const a = alias || {};
  const name = String(group && group.name || "").trim();
  return a[name] || a[code] || a[String(code || "").toUpperCase()] || null;
}

// Destino de um grupo JP no sync: { code, ourId } (ourId null = set que não
// temos, importado inteiro pelo código), { semCodigo: true } ou { pular: true }.
// O apelido pelo NOME vale também pra grupo SEM código: os sets japoneses de
// 2001–2006 (VS, web, e-Card, ADV, PCG) o TCGplayer batiza só com o nome em
// inglês ("Flight of Legends", "Split Earth"), e o "sem código" saía antes de
// olhar o ja.alias — 17 sets que temos, com o grupo inteiro no TCGplayer e
// casando 100% pelo número, ficavam sem preço nenhum (09/12/2026). Grupo sem
// código só entra por apelido de um set que JÁ temos: sem código não há setId
// estável pra importar.
// O apelido vem ANTES da ambiguidade: "SV: Ceruledge ex…" tem apelido (SVLS) e
// casa mesmo com outros 17 grupos "SV: …" no ar (o 2º build de 16/09 pulou os
// três apelidados por conferir a ordem errada).
//   alias: ja.alias; skip: Set de códigos em maiúsculas; ambiguous: Map de
//   jpAmbiguousCodes; ourIdOfCode: código em maiúsculas -> nosso setId ou null
export function jpGroupTarget(group, { alias, skip, ambiguous, ourIdOfCode }) {
  const code = jpSetCode(group && group.name);
  const apelido = jpAliasOf(group, code, alias);
  if (!code && !apelido) return { semCodigo: true };
  if (code && ((skip && skip.has(code.toUpperCase())) || (!apelido && ambiguous && ambiguous.has(code)))) return { pular: true };
  return { code, ourId: apelido || (code ? ourIdOfCode(code.toUpperCase()) : null) };
}

// Códigos AMBÍGUOS entre os grupos JP sem chunk nosso: o mesmo código em mais
// de um grupo (16/09/2026, 1º build do import JP em produção: 11 decks
// "SV: …", 5 "sA: … Starter Set V", os pares BW1 Black/White Collection…).
// Importar todos com o mesmo setId fundia decks diferentes num set só, com
// os números colidindo (a primeira carta de cada número ficava, as outras
// sumiam). Esses códigos são pulados até ganharem apelido por nome de grupo
// em ja.alias; o sync lista os grupos no log pra facilitar o pin.
//   groups: grupos do TCGplayer Japan; codeOf: grupo -> código (jpSetCode);
//   hasChunk: código -> bool; alias: ja.alias
// O grupo com apelido CONTA pra ambiguidade, só não entra na lista do que é
// pulado: o "BW8" é Spiral Force e Thunder Knuckle, e com o primeiro apelidado
// (BW8a) o outro sobraria sozinho e entraria como um set "BW8" — o código de
// dois sets com as cartas de um só (24/12/2026).
// Devolve Map código -> [grupos sem apelido] só dos ambíguos.
export function jpAmbiguousCodes(groups, { codeOf, hasChunk, alias }) {
  const byCode = new Map();
  for (const g of groups || []) {
    const code = codeOf(g);
    if (!code || hasChunk(code)) continue;
    if (!byCode.has(code)) byCode.set(code, { total: 0, list: [] });
    const c = byCode.get(code);
    c.total++;
    if (!jpAliasOf(g, code, alias)) c.list.push(g);
  }
  return new Map([...byCode].filter(([, c]) => c.total > 1 && c.list.length).map(([code, c]) => [code, c.list]));
}

// Série de um set JP importado inteiro, pelo código — os MESMOS valores que a
// TCGdex grava nos chunks ja (setSerieId/setSerieName) onde ela tem a era, pra
// o set cair no grupo certo da tela de Sets. Sem isso um "M6a: 30th
// Celebration" nascia sem série e ia parar em "Outros" (16/09/2026), longe dos
// irmãos M1–M6. Até 20/09/2026 só as eras que a TCGdex ja cobre entravam, e
// 34 sets importados (ADV-P, DP-P, Pt1–4, L3, BW…) ficavam sem série. Agora a
// tabela cobre TODAS as eras japonesas: onde a TCGdex tem nome canônico
// (PMCG, neo, e, PCG, XY, SM, S, SV, M) o nome é o dela; nas que ela não tem
// (ADV, DP, Pt, LEGEND, BW) o id é o código da era, que é como a comunidade
// e a Bulbapedia chamam. Regex, não prefixo: "S" sozinho engoliria SM/SV, e
// "E1" não pode casar com qualquer código que comece com E.
const JP_SERIES = [
  [/^PMCG\d/, "PMCG", "ポケットモンスターカードゲーム"],
  [/^NEO\d/, "neo", "ポケモンカード★neo"],
  [/^VS\d/, "VS", "VS"],
  [/^WEB\d/, "web", "web"],
  [/^E\d$/, "e", "ポケモンカードe"],
  [/^ADV(\d|-P)/, "ADV", "ADV"],
  [/^PCG(\d|-P)/, "PCG", "PCG"],
  [/^DPT(\d|-P)/, "DPt", "DPt"],
  [/^DP(\d|-P)/, "DP", "DP"],
  [/^PT(\d|[A-Z]$)/, "Pt", "Pt"],
  [/^L(\d|-P|L$)/, "L", "LEGEND"],
  [/^BW(\d|-P|$)/, "BW", "BW"],
  // Decks e promos de era que não levam o código dela no nome (o TCGplayer
  // batiza pelo produto): datados pelo lançamento — Battle Strength Decks e
  // Beginning Set são BW (2011–12), PLAY promos são ADV (2003), T promos são
  // e (2002), PPP é DP (2007), Worlds 2023 é SV, os sp/sC são Sword & Shield.
  [/^(BKB|BKR|BKW|BKZ|CS1|HSZ)$/, "BW", "BW"],
  [/^PLAY$/, "ADV", "ADV"],
  [/^T$/, "e", "ポケモンカードe"],
  [/^PPP$/, "DP", "DP"],
  [/^WCS2[3-4]$/, "SV", "ポケモンカードゲーム スカーレット&バイオレット"],
  [/^MP\d/, "M", "ポケモンカードゲーム MEGA"],
  [/^(XY|CP)/, "XY", "XY"],
  [/^SM/, "SM", "サン＆ムーン"],
  [/^(SV|SVPJ)/, "SV", "ポケモンカードゲーム スカーレット&バイオレット"],
  // DEPOIS de SM/SV: "sC2"/"sp1" (starters e specials da era Sword & Shield)
  [/^S(C|P)\d/, "S", "剣と盾"],
  [/^S(\d|-P|[A-Z]{1,3}$)/, "S", "剣と盾"],
  [/^M(\d|-P|[A-Z]{1,3}$)/, "M", "ポケモンカードゲーム MEGA"]
];
export function jpSerieOfCode(code) {
  const c = String(code || "").toUpperCase();
  const hit = JP_SERIES.find(([re]) => re.test(c));
  if (!hit) return null;
  return { setSerieId: hit[1], setSerieName: hit[2] };
}

// ── Import de set EN inteiro (pins `enImport` em data/tcgcsv-set-map.json) ──
// A TCGdex demora dias pra publicar um set novo em inglês; o TCGplayer cria o
// grupo na pré-venda e lista os singles no lançamento. O pin diz qual grupo
// vira qual set nosso: { group: "ME: 30th Celebration" | <groupId>, setId,
// name?, serie?, numbers?, date?, total? }. `numbers` é uma regex sobre o
// número IMPRESSO ("001/158", "4/102") pra dividir um grupo em dois sets
// (set principal × Classic Collection) quando o TCGplayer junta tudo.
const EN_SERIES = {
  me: "Mega Evolution", sv: "Scarlet & Violet", swsh: "Sword & Shield", sm: "Sun & Moon", xy: "XY"
};
export function enImportEntries(pins) {
  const list = pins && Array.isArray(pins.enImport) ? pins.enImport : [];
  return list.filter((e) => e && e.setId && e.group != null);
}
// Grupo do TCGplayer que o pin aponta: pelo groupId (número) ou pelo nome
// normalizado (mesma régua do casamento por nome, então "ME: 30th Celebration"
// e "30th Celebration" são o mesmo grupo).
export function findImportGroup(entry, groups) {
  if (!entry) return null;
  if (typeof entry.group === "number") return (groups || []).find((g) => g && g.groupId === entry.group) || null;
  const want = normalizeSetName(entry.group).full;
  if (!want) return null;
  return (groups || []).find((g) => g && normalizeSetName(g.name).full === want) || null;
}
// Campos de set das cartas sintetizadas (faz as vezes da carta-irmã): nome de
// exibição, série, data e total vêm do pin, senão do grupo.
export function importSetFields(entry, group) {
  const serie = String(entry.serie || "").toLowerCase();
  return {
    set: entry.name || (group ? group.name : entry.setId),
    setSerieId: serie, setSerieName: EN_SERIES[serie] || "",
    setReleaseDate: entry.date || "",
    setTotal: entry.total || "",
    setLogo: "", setSymbol: ""
  };
}
// Filtro de número do pin (`numbers`): sem regex, tudo passa.
export function importNumberFilter(entry) {
  if (!entry || !entry.numbers) return () => true;
  const re = new RegExp(entry.numbers);
  return (product) => re.test(productNumber(product));
}

// Numeradores fora do padrão do set, conferidos à mão: `extraNumbers` em
// data/tcgcsv-set-map.json, { setId: { numbers: regex do NUMERADOR, mirror?:
// [idiomas] } }. Sem pin, null (a guarda missAllowed segue como sempre).
export function extraNumbersOf(pins, setId) {
  const e = pins && pins.extraNumbers && pins.extraNumbers[setId];
  return e && e.numbers ? new RegExp(e.numbers) : null;
}
// Idiomas pra onde a carta EN desse número é ESPELHADA (ver mirrorCard).
export function mirrorLangsOf(pins, setId) {
  const e = pins && pins.extraNumbers && pins.extraNumbers[setId];
  return e && Array.isArray(e.mirror) ? e.mirror.filter((l) => l && l !== "en") : [];
}
// Cópia localizada de uma carta EN sintetizada, pro set que o idioma TAMBÉM
// imprime mas a fonte do idioma ainda não publicou por inteiro. Existe pelo
// Mew RGB (23/09/2026): a "Celebração de 30 Anos" saiu no Brasil no mesmo dia,
// com os três Mew, mas a TCGdex pt tinha 2 cartas do set e o TCGplayer não
// vende PT — sem espelho o set PT nunca teria os Mew. Campos de set vêm da
// carta-irmã do chunk do idioma (nome "Celebração de 30 Anos", série
// "Megaevolução"); nome da carta, número, raridade e arte vêm do EN (a arte do
// Mew RGB não tem texto que mude por idioma). Sem preço: o do TCGplayer é da
// impressão EN, e a carta PT não pode herdar valor de mercado de outra.
// Quando a TCGdex pt publicar a carta com o mesmo id, o dedupe por id do merge
// deixa a dela e ignora esta.
export function mirrorCard(card, lang, sib) {
  const { price, ...base } = card;
  return {
    ...base,
    id: `${card.id}-${lang}`,
    language: lang,
    set: (sib && sib.set) || card.set,
    setLogo: (sib && sib.setLogo) || card.setLogo || "",
    setSymbol: (sib && sib.setSymbol) || card.setSymbol || "",
    setTotal: (sib && sib.setTotal) || card.setTotal || "",
    setReleaseDate: (sib && sib.setReleaseDate) || card.setReleaseDate || "",
    setSerieId: (sib && sib.setSerieId) || card.setSerieId || "",
    setSerieName: (sib && sib.setSerieName) || card.setSerieName || ""
  };
}

// Espécie a partir do nome da carta (mesma régua do sync-tcgdex/PPT).
// Sufixo de variante que o TCGplayer põe no nome ("Mew - R/RGB") sai antes: é
// o número impresso, não parte do nome do Pokémon — sem isto o Mew RGB nascia
// sem dexId e ficava fora da página do Mew e da Pokédex.
export function speciesOf(name) {
  return String(name || "").replace(/\s+-\s+[A-Za-z]+\/[A-Za-z]+$/, "").replace(/\b(VMAX|VSTAR|ex|EX|GX|V-UNION|V|BREAK|LV\.X|Prime|LEGEND)\b/g, "").replace(/\s+/g, " ").trim();
}
export function genOf(dexId) {
  const id = Number(dexId); if (!id) return "";
  const caps = [151, 251, 386, 493, 649, 721, 809, 905];
  const i = caps.findIndex((c) => id <= c);
  return i < 0 ? 9 : i + 1;
}

// Sintetiza UMA carta nova (add-on-miss ou set importado inteiro) no formato
// do catálogo. `pinned` = id já publicado pra esse número (nunca muda id de
// quem já tem a carta); `sib` = carta-irmã do chunk (campos do set) ou null
// num set importado do zero (aí `group` dá nome/data).
// `keepZeros`: o id leva o número como impresso ("001", não "1") — é a
// convenção da TCGdex nas eras SV/ME ("me05-001", "sv01-001"); um set EN
// importado inteiro nasce assim pra, quando a TCGdex publicar o mesmo id, as
// cartas casarem em vez de duplicar. Promo/add-on segue sem zeros (numDoId).
// `idExtra`: sufixo do id quando o mesmo numerador aparece duas vezes num set
// importado (o denominador — ver matchGroup).
export function synthesizeCard({ product, price, img, setId, lang, sib, group, pinned, revNames, variants, keepZeros, idExtra }) {
  const name = cleanProductName(product.name);
  const number = productNumber(product).split("/")[0].trim();
  const suffix = lang === "en" ? "" : `-${lang}`;
  const species = speciesOf(name);
  const dexId = (revNames && revNames[species.toLowerCase()]) || "";
  const rarity = ((product.extendedData || []).find((e) => e && e.name === "Rarity") || {}).value || "";
  // Total do set só quando o denominador é número ("199/165" -> 165; "TG08/TG30"
  // -> 30). Promo JP "227/S-P" tem o CÓDIGO no lugar do total: fica vazio.
  const withDen = productNumber(product);
  const den = withDen.includes("/") ? withDen.split("/")[1].trim().replace(/^[A-Za-z]+/, "") : "";
  const total = /^\d+$/.test(den) ? Number(den) : "";
  const card = {
    id: pinned || `${setId}-${keepZeros ? number : numDoId(number)}${idExtra ? `-${idExtra}` : ""}${suffix}`,
    name,
    pokemonName: dexId ? "" : species, // o merge canoniza por dexId
    category: "",
    dexId, generation: genOf(dexId),
    pokemonImage: dexId ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${dexId}.png` : "",
    number,
    set: (sib && sib.set) || (group ? (lang === "ja" ? jpSetTitle(group.name) : group.name) : setId),
    setId,
    setLogo: (sib && sib.setLogo) || "", setSymbol: (sib && sib.setSymbol) || "",
    setTotal: (sib && sib.setTotal) || total || "",
    setReleaseDate: (sib && sib.setReleaseDate) || dataDoGrupo(group) || "",
    setSerieId: (sib && sib.setSerieId) || "", setSerieName: (sib && sib.setSerieName) || "",
    artist: "", rarity: String(rarity || ""), language: lang,
    image: img,
    // Variantes = impressões vendidas (ordem canônica); sem informação, Normal.
    variants: (variants && variants.length) ? VARIANTS.filter((v) => variants.includes(v))
      : (price && price.v ? VARIANTS.filter((v) => price.v[v] > 0) : ["Normal"]),
    _new: true
  };
  if (price && price.u > 0) card.price = price;
  return card;
}

// ── Janela de lançamento: set EN novo entra SOZINHO ─────────────────────────
// O pin `enImport` resolve a janela entre o lançamento e a TCGdex publicar, mas
// depende de alguém ler o log do deploy e escrever o pin à mão — foi o que
// custou dois dias no "30th Celebration" (16/09/2026). Agora que a
// aposentadoria automática existe (retire-imported-sets: se a TCGdex batizar o
// set com outro id, o nosso é aposentado e a conta de quem marcou migra), dá
// pra fechar o ciclo e deixar o set novo entrar sem pin.
//
// A elegibilidade é estreita de propósito — grupo importado por engano vira
// set-lixo visível pra todo mundo:
//   • nome com prefixo de era MODERNA ("ME: …", "SV09: …"): é o formato que o
//     TCGplayer usa nos sets principais;
//   • publicado na JANELA (90 dias): sem isso, o primeiro build importaria de
//     uma vez toda a lista histórica de grupos que a TCGdex nunca teve —
//     exatamente o que não queremos;
//   • não casou com set nosso nem tem pin (quem chama já filtrou);
//   • e, no sync, um mínimo de singles numerados (grupo só com selado não é set).
const ERA_MODERNA = /^(?:me|sv|swsh)\s*\d*(?:\.\d)?\s*[:\-–—]/i;
export function isModernEnGroup(name) {
  return ERA_MODERNA.test(String(name || ""));
}
// setId PROVISÓRIO do grupo: slug do nome sem o código de era ("ME: Delta
// Reign" -> "delta-reign"). É um id que ninguém escolheu a dedo, e é por isso
// que a aposentadoria automática precisa existir antes desta função: quando a
// TCGdex publicar com o id dela, o nosso morre e as contas migram.
// Id que JÁ existe devolve "" — colisão quer dizer que o set já é nosso.
export function autoImportSetId(groupName, existingIds) {
  const slug = normalizeSetName(groupName).full.replace(/\s+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug || slug.length > 40) return "";
  const tem = existingIds instanceof Set ? existingIds : new Set(existingIds || []);
  return tem.has(slug) ? "" : slug;
}
// Grupos elegíveis à janela de lançamento. `hoje` e `janelaDias` entram por
// parâmetro pra o teste não depender do relógio.
//   groups: grupos do TCGplayer; usedIds: groupIds já casados ou pinados;
//   existingIds: setIds que já temos.
export function autoImportGroups(groups, { usedIds, existingIds, hoje = Date.now(), janelaDias = 90 } = {}) {
  const usados = usedIds instanceof Set ? usedIds : new Set(usedIds || []);
  const corte = hoje - janelaDias * 24 * 3600 * 1000;
  const out = [];
  for (const g of groups || []) {
    if (!g || usados.has(g.groupId) || !isModernEnGroup(g.name)) continue;
    const t = Date.parse(dataDoGrupo(g));
    if (!Number.isFinite(t) || t < corte) continue;
    const setId = autoImportSetId(g.name, existingIds);
    if (!setId) continue;
    out.push({ group: g, setId });
  }
  return out;
}
// O "entry" que o import automático usa no lugar do pin: mesmo formato, só que
// o nome e a série saem do próprio nome do grupo ("ME: Delta Reign" -> nome
// "Delta Reign", série "me") em vez de serem escolhidos à mão.
export function autoImportEntry(group, setId) {
  const era = String(group && group.name || "").match(/^(me|sv|swsh|sm|xy)/i);
  return { setId, name: jpSetTitle(group && group.name), serie: era ? era[1].toLowerCase() : "", group: group && group.groupId };
}
