// Um set que ENTROU POR IMPORT (pin `enImport` da TCGCSV, ou a janela de
// lançamento do sync-tcgcsv — ver importedSetIds) e depois foi publicado pela
// TCGdex com OUTRO setId: a fonte canônica passa a
// ter o set, o nosso vira duplicata e as duas entradas aparecem na tela de Sets.
//
// Por que isto existe (18/09/2026): o "30th Celebration" entrou em 16/09 pelo
// pin `enImport` como `cel30` + `cel30cc` — o id foi um chute editorial
// (modelado no cel25/cel25cc de 2021, com a aposta declarada de que a TCGdex
// usaria o mesmo). Ela batizou de `30th` e `30th-c`. O pin só sabia comparar o
// id EXATO (`ourIds.has(entry.setId)`), então os chunks da TCGdex nasceram ao
// LADO dos nossos: 4 coleções de 30 anos na tela onde só existem 2. O ajuste de
// numeração da mesma rodada (ids com o número como impresso, `cel30-001`) evita
// duplicar CARTA dentro do mesmo set — não serve pra nada quando o `setId`
// difere.
//
// A régua daqui não usa nome de set (a TCGdex escreve "30th Classic Collection"
// e o TCGplayer "ME: 30th Celebration Classic Collection") nem data: usa o NOME
// DAS CARTAS, em MÃO DUPLA. Metade dos nomes de A em B *e* metade dos de B em A.
// A mão dupla é o que impede um Classic Collection de casar com o set original
// que ele reimprime: `cel25cc` (25 cartas) tem quase todos os nomes dentro do
// `base1` (102), mas o `base1` não tem metade dos seus nomes lá.
//
// No japonês o nome não serve de régua: o import traz o do TCGplayer, em
// inglês, e a TCGdex o impresso na carta. Lá quem decide é a FOTO (ver
// pairByProduct, 25/12/2026).
//
// Sem rede e sem fs de propósito — é o que os testes travam
// (tests/set-supersede.test.mjs).

// Id novo de uma carta aposentada ("" quando não mudou). A regra mora em
// functions/_lib desde 25/12/2026, quando a borda passou a resolver os links que
// levam o id; os scripts do build seguem pegando daqui.
import { resolveMergedId } from "../../functions/_lib/id-merges.js";
export { resolveMergedId };

// Nome de carta comparável entre as duas fontes. O TCGplayer decora com a
// mecânica entre parênteses e a TCGdex não ("Gengar (Prime)" = "Gengar",
// "Genesect ex (Team Plasma)" = "Genesect EX", "Palkia LV.X" = "Palkia"); o
// sinal de gênero vira letra num lado e símbolo no outro ("Nidoran F" =
// "Nidoran♀") e o acento não conta ("Poke Pad" = "Poké Pad").
export function cardNameKey(name) {
  return String(name || "")
    .replace(/♀/g, " f").replace(/♂/g, " m")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s+lv\.?\s*x\b/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Cartas agrupadas por nome, cada grupo em ordem de número impresso — é essa
// ordem que desempata nome repetido dentro do set (o "Darkrai & Cresselia
// LEGEND" é uma carta em duas metades: Top antes de Bottom nas duas fontes).
function byName(cards) {
  const num = (c) => {
    const n = String(c && c.number || "").split("/")[0].replace(/\D+/g, "");
    return n ? Number(n) : Infinity;
  };
  const m = new Map();
  for (const c of cards || []) {
    const k = cardNameKey(c && c.name);
    if (!k) continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(c);
  }
  for (const list of m.values()) list.sort((a, b) => num(a) - num(b) || String(a.id).localeCompare(String(b.id)));
  return m;
}

// Quantas cartas de `a` têm nome em `b` (contando repetição: duas "Pikachu" em
// A só casam se B também tiver duas).
function intersect(a, b) {
  let n = 0;
  for (const [k, list] of a) n += Math.min(list.length, (b.get(k) || []).length);
  return n;
}

// Semelhança em MÃO DUPLA entre dois chunks: a MENOR das duas frações. Zero
// quando um dos lados é pequeno demais pra a conta dizer algo (< 5 cartas).
export function chunkSimilarity(aCards, bCards) {
  const a = (aCards || []).length, b = (bCards || []).length;
  if (a < 5 || b < 5) return 0;
  const n = intersect(byName(aCards), byName(bCards));
  return Math.min(n / a, n / b);
}

// De-para carta a carta entre o chunk importado e o da TCGdex, pelo nome (e,
// dentro do mesmo nome, pela ordem de número). Devolve também as imagens que
// só o importado tem — a TCGdex publica o set antes da arte de algumas cartas,
// e o tile ficaria em branco onde hoje tem a arte do TCGplayer.
//   { cards: { <id velho>: <id novo> }, images: { <id novo>: url }, unmatched: [ids] }
export function pairCards(oldCards, newCards) {
  const a = byName(oldCards), b = byName(newCards);
  const cards = {};
  const images = {};
  let unmatched = [];
  for (const [k, list] of a) {
    const alvo = b.get(k) || [];
    list.forEach((c, i) => {
      const novo = alvo[i];
      if (!novo) { unmatched.push(c.id); return; }
      cards[c.id] = novo.id;
      if (c.image && !novo.image) images[novo.id] = c.image;
    });
  }
  // 2º passo, pelo NÚMERO impresso — só quando a numeração se preservou entre
  // as duas fontes (80%+ dos pares por nome têm o mesmo número): aí "mesmo
  // número" É a mesma carta, e o nome que não casou foi decoração que o
  // cardNameKey não previu ("Team Rocket's Mewtwo ex" × "Mewtwo ex"). Onde a
  // numeração mudou (Classic Collection) o passo não roda: número igual seria
  // outra carta. Uma carta sem par sumia da conta de quem a marcou
  // (20/09/2026) — o que sobrar daqui vira chunk CONGELADO no
  // retire-imported-sets, nunca id perdido.
  if (unmatched.length) {
    const velhosPorId = new Map((oldCards || []).map((c) => [c.id, c]));
    const novosPorId = new Map((newCards || []).map((c) => [c.id, c]));
    const pares = Object.entries(cards);
    const preservados = pares.filter(([v, n]) => numberKey(velhosPorId.get(v)) && numberKey(velhosPorId.get(v)) === numberKey(novosPorId.get(n))).length;
    if (pares.length && preservados / pares.length >= 0.8) {
      const usados = new Set(Object.values(cards));
      const livresPorNumero = new Map();
      for (const n of newCards || []) {
        const k = numberKey(n);
        if (k && !usados.has(n.id) && !livresPorNumero.has(k)) livresPorNumero.set(k, n);
      }
      unmatched = unmatched.filter((id) => {
        const c = velhosPorId.get(id);
        const novo = livresPorNumero.get(numberKey(c));
        if (!novo || usados.has(novo.id)) return true;
        cards[id] = novo.id;
        usados.add(novo.id);
        if (c.image && !novo.image) images[novo.id] = c.image;
        return false;
      });
    }
  }
  return { cards, images, unmatched };
}
// Número impresso comparável: "001" = "1", "TG05" = "tg5"; sem o "/total".
function numberKey(c) {
  return String(c && c.number || "").split("/")[0].trim().toLowerCase().replace(/^([a-z]*)0+(?=\d)/, "$1");
}

// productId do TCGplayer na foto da carta; "" quando a foto vem de outra fonte.
export function productOfPhoto(card) {
  const m = /tcgplayer-cdn\.tcgplayer\.com\/product\/(\d+)_/.exec(String(card && card.image || ""));
  return m ? m[1] : "";
}
// Carta por produto, só dos que aparecem UMA vez: foto usada em duas cartas não
// prova qual das duas é.
function byProduct(cards) {
  const m = new Map();
  for (const c of cards || []) {
    const p = productOfPhoto(c);
    if (p) m.set(p, m.has(p) ? null : c);
  }
  for (const [p, c] of m) if (!c) m.delete(p);
  return m;
}
// Semelhança em mão dupla pela foto: a mesma régua do chunkSimilarity, contando
// produto do TCGplayer em vez de nome.
export function productSimilarity(aCards, bCards) {
  const a = (aCards || []).length, b = (bCards || []).length;
  if (a < 5 || b < 5) return 0;
  const pa = byProduct(aCards), pb = byProduct(bCards);
  let n = 0;
  for (const p of pa.keys()) if (pb.has(p)) n++;
  return Math.min(n / a, n / b);
}

// De-para carta a carta do import JAPONÊS, onde o nome não casa (25/12/2026).
//
// Por que existe: o `svpj` entrou em 30/06/2026 pela PokemonPriceTracker, com
// id inventado aqui porque o nome do set lá não traz o código. A TCGdex publicou
// o mesmo set como `SV-P` em 25/08, e os dois conviveram por quatro meses: a
// aposentadoria só comparava nome, e "Pikachu" × "ピカチュウ" não casa nunca.
//
//   1. pela FOTO. Os dois lados usam a do TCGplayer, e o mesmo produto é a mesma
//      carta, seja qual for a língua do nome;
//   2. pelo NÚMERO, no que ficou sem foto, e só se a numeração se preservou
//      (80%+ dos pares da foto): a mesma guarda do 2º passo do pairCards. Foto
//      de produtos diferentes no mesmo número barra o par: é outra carta.
//
// `produtos` (data/tcgcsv-set-map.json, ja.produtos: productId -> cardId) são as
// exceções conferidas à mão, produto que o TCGplayer guarda no grupo com o
// número de outra carta. A "Taipei's Pikachu" é a 057/SV-P em chinês
// tradicional, e a 057/SV-P japonesa é a Penny: pelo número, quem marcou o
// Pikachu ficaria com uma treinadora. Exceção que aponta pra carta fora do
// catálogo não vira de-para: fica sem par, e o chunk congela com ela.
//
// O que só o import sabia vai junto, pra carta que fica (o merge-catalogs carimba
// em todo build, porque o sync-tcgdex reescreve o chunk):
//   names:    nome em inglês, quando a que fica não tem nameEn;
//   variants: as versões, quando a que fica lista só Normal. É o que a TCGdex
//             põe em toda promo japonesa; o import leu a impressão do TCGplayer.
// `images` sai vazio de propósito: a foto da PPT é o endereço montado com o
// número do produto, sem conferir se existe (14 das 217 do svpj respondiam 403),
// e quem dá foto conferida a esses sets todo dia é a TCGCSV (productImage).
//   Devolve { cards, others, images, names, variants, unmatched }; `others` são
//   as exceções, que não entram na conta da troca de prefixo.
export function pairByProduct(oldCards, newCards, { produtos = {}, cardById = new Map() } = {}) {
  const cards = {}, others = {}, names = {}, variants = {};
  const guarda = (velha, nova) => {
    if (!nova.nameEn && cardNameKey(velha.name)) names[nova.id] = velha.name;
    if (JSON.stringify(nova.variants) === '["Normal"]' && (velha.variants || []).length
      && JSON.stringify(velha.variants) !== '["Normal"]') variants[nova.id] = velha.variants;
  };
  const resto = [];
  const orfas = [];
  for (const c of oldCards || []) {
    const pin = produtos[productOfPhoto(c)];
    if (!pin) { resto.push(c); continue; }
    if (!cardById.has(pin)) { orfas.push(c.id); continue; }
    others[c.id] = pin;
    guarda(c, cardById.get(pin));
  }
  const novasPorProduto = byProduct(newCards), minhas = byProduct(resto);
  const usadas = new Set();
  let preservados = 0;
  let semPar = [];
  for (const c of resto) {
    const p = productOfPhoto(c);
    const nova = p && minhas.has(p) ? novasPorProduto.get(p) : null;
    if (!nova) { semPar.push(c); continue; }
    cards[c.id] = nova.id;
    usadas.add(nova.id);
    if (numberKey(c) && numberKey(c) === numberKey(nova)) preservados++;
    guarda(c, nova);
  }
  const pares = Object.keys(cards).length;
  if (semPar.length && pares && preservados / pares >= 0.8) {
    const livres = new Map();
    for (const n of newCards || []) {
      const k = numberKey(n);
      if (k && !usadas.has(n.id) && !livres.has(k)) livres.set(k, n);
    }
    semPar = semPar.filter((c) => {
      const nova = livres.get(numberKey(c));
      if (!nova || usadas.has(nova.id)) return true;
      const p = productOfPhoto(c), q = productOfPhoto(nova);
      if (p && q && p !== q) return true;
      cards[c.id] = nova.id;
      usadas.add(nova.id);
      guarda(c, nova);
      return false;
    });
  }
  return { cards, others, images: {}, names, variants, unmatched: orfas.concat(semPar.map((c) => c.id)) };
}

// Chunk CONGELADO: o que sobrou de um set aposentado sem par no set da TCGdex.
// Toda carta leva `retired: <setId novo>`; o merge marca a entrada do manifest
// e o cliente esconde o set da lista, mas o id continua resolvendo — é a
// regra do catálogo inteiro ("carta indexada nunca some") valendo também aqui.
export function isRetiredChunk(cards) {
  return Array.isArray(cards) && cards.length > 0 && cards.every((c) => c && c.retired);
}

// A troca é um PREFIXO puro quando todo id velho é `<from>-<resto>` e o novo é
// `<to>-<mesmo resto>` — é o caso do set principal, onde só o id do set errou
// (cel30-001 -> 30th-001). Aí a migração do app guarda uma linha em vez de 158.
// Quem chama confere antes se sobrou carta SEM par: a regra de prefixo vale pra
// todo id do set, e levaria a que ficou congelada pra um id que não existe.
export function isPrefixSwap(cards, from, to) {
  const ids = Object.keys(cards || {});
  if (!ids.length) return false;
  return ids.every((velho) => velho.startsWith(`${from}-`)
    && cards[velho] === `${to}-${velho.slice(from.length + 1)}`);
}

// Quem conta como set IMPORTADO (candidato à aposentadoria). Três portas de
// entrada, e as três criam setId que a TCGdex não vai usar:
//   • pin `enImport` (data/tcgcsv-set-map.json), escrito à mão;
//   • pin `jaImport` (o mesmo arquivo): set JP que a PPT importa com id nosso,
//     porque o nome dele lá não traz o código da embalagem;
//   • janela de lançamento (autoImportGroups no sync-tcgcsv): set EN novo que
//     entra SOZINHO, com o slug do nome do grupo ("delta-reign"), sem pin.
// Até 09/11/2026 só a primeira contava. O "Delta Reign" entrou em 27/10 pela
// janela como `delta-reign`, a TCGdex publicou em 08/11 como `me06`, e a tela de
// Sets passou a mostrar dois "Delta Reign" lado a lado — a aposentadoria que o
// import automático dizia ter como rede nunca olhou pra ele.
// O sinal da segunda porta é o carimbo `prov: "tcgcsv"` em TODA carta do chunk
// (o merge carimba cada carta sintetizada da TCGCSV): chunk da TCGdex tem carta
// sem `prov`, e o add-on-miss só SOMA carta a um chunk que já existe. Só inglês:
// o import JP sem pin usa o código impresso na embalagem ("M5", "S-P"), que é o
// mesmo id da TCGdex — quando ela publica, cai no mesmo chunk e não há
// duplicata. O `svpj` era a exceção, e até 25/12/2026 ninguém olhava pra ele.
//   chunks: [{ lang, setId, cards }]; pins: data/tcgcsv-set-map.json
export function importedSetIds(chunks, pins) {
  const lista = (k) => (pins && Array.isArray(pins[k]) ? pins[k] : []);
  const ids = new Set([...lista("enImport"), ...lista("jaImport")]
    .filter((e) => e && e.setId).map((e) => e.setId));
  for (const ch of chunks || []) {
    if (ch && ch.lang === "en" && Array.isArray(ch.cards) && ch.cards.length
      && ch.cards.every((c) => c && c.prov === "tcgcsv")) ids.add(ch.setId);
  }
  return ids;
}

// Os sets JP com id nosso (pins `jaImport`), pro sync-ppt: `ativos` ainda são
// importados; `herdados` são os que a TCGdex publicou e foram aposentados. O set
// da PPT não some com eles, passa a dar preço e nota PSA ao set que ficou:
// { setId: "SV-P", grupo: 23779 }. É o de-para de set que diz qual.
export function jaImports(pins, merges) {
  const destino = new Map(((merges && merges.sets) || []).filter((r) => r && r.from && r.to).map((r) => [r.from, r.to]));
  const lista = ((pins && pins.jaImport) || []).filter((e) => e && e.setId && e.grupo != null);
  return {
    ativos: lista.filter((e) => !destino.has(e.setId)),
    herdados: lista.filter((e) => destino.has(e.setId)).map((e) => ({ setId: destino.get(e.setId), grupo: e.grupo }))
  };
}

// Sets importados que a TCGdex já publicou com outro id.
//   chunks: [{ lang, setId, cards }] (todos os idiomas)
//   importedIds: Set dos setIds que entraram por import (importedSetIds)
//   minSimilarity: piso da semelhança em mão dupla (padrão 0,5)
//   produtos: exceções conferidas à mão do japonês (ver pairByProduct)
// Devolve [{ lang, from, to, similarity, ...pairCards }], só quando o vencedor
// é ÚNICO: dois candidatos empatados no topo viram aviso de quem chama, não
// exclusão (apagar chunk é irreversível pras contas).
// No japonês a régua e o par saem da foto do produto (pairByProduct).
export function findSupersededImports(chunks, importedIds, { minSimilarity = 0.5, produtos = {} } = {}) {
  const importados = importedIds instanceof Set ? importedIds : new Set(importedIds || []);
  const out = [];
  let cardById = null;
  for (const chunk of chunks || []) {
    if (!importados.has(chunk.setId)) continue;
    // Já aposentado e congelado (o que sobrou sem par): não é candidato de
    // nada — nem a ser aposentado de novo, nem a receber outro set.
    if (isRetiredChunk(chunk.cards)) continue;
    const semelhanca = chunk.lang === "ja" ? productSimilarity : chunkSimilarity;
    const pontuados = (chunks || [])
      .filter((o) => o.lang === chunk.lang && o.setId !== chunk.setId && !importados.has(o.setId) && !isRetiredChunk(o.cards))
      .map((o) => ({ o, s: semelhanca(chunk.cards, o.cards) }))
      .filter((x) => x.s >= minSimilarity)
      .sort((x, y) => y.s - x.s);
    if (!pontuados.length) continue;
    if (pontuados.length > 1 && pontuados[1].s === pontuados[0].s) {
      out.push({ lang: chunk.lang, from: chunk.setId, ambiguous: pontuados.filter((x) => x.s === pontuados[0].s).map((x) => x.o.setId) });
      continue;
    }
    const alvo = pontuados[0].o;
    if (chunk.lang === "ja" && !cardById) {
      cardById = new Map();
      for (const o of chunks) for (const c of o.cards || []) if (c && c.id) cardById.set(c.id, c);
    }
    out.push(Object.assign(
      { lang: chunk.lang, from: chunk.setId, to: alvo.setId, similarity: pontuados[0].s },
      chunk.lang === "ja" ? pairByProduct(chunk.cards, alvo.cards, { produtos, cardById }) : pairCards(chunk.cards, alvo.cards)
    ));
  }
  return out;
}

// Tira do catálogo a carta cujo id já foi juntado em outro (2026-11-11). O
// de-para migra a coleção de quem marcou o id velho; se a carta voltasse pelo
// cache do sync ou pelos chunks versionados (a união preservadora não deixa
// carta sumir), o set ficaria com a cópia de novo. O merge-catalogs faz o
// mesmo no Pokémon (jaMigrado); aqui é pros syncs dos outros jogos.
export function semIdsJuntados(cards, merges) {
  return (cards || []).filter((c) => !(c && resolveMergedId(c.id, merges)));
}

// Carimbo do de-para no src/shared.js (marcador SLEEVU_ID_MERGES). Recebe o
// TEXTO do núcleo e devolve o texto novo — sem fs, pra dois passos do build
// usarem a mesma régua: o retire-imported-sets (set inteiro aposentado) e o
// merge-catalogs (id provisório que ganhou gêmea oficial). O payload é enxuto
// de propósito (a troca de prefixo cobre um set inteiro numa linha) porque vai
// no núcleo, que tem teto de peso.
//   s: de-para de setId (link de set compartilhado com o id velho);
//   p: troca de prefixo de cardId; c: cardId par a par;
//   m: sets em que a mesma carta pode ter sido marcada nos dois ids (os dois
//      ficaram no ar juntos): fica a MAIOR quantidade, não a soma;
//   v: { versão: "id id id" } das cartas que só existem naquela versão e que a
//      fonte listava como Normal (o `variants` do JSON, ver pairByProduct).
export const ID_MERGES_MARCA = /const ID_MERGES = \{[^;]*\}; \/\* SLEEVU_ID_MERGES \*\//;
export function idMergesPayload(merges) {
  const m = merges || {};
  return {
    s: Object.fromEntries((m.sets || []).filter((x) => x && x.from && x.to).map((x) => [x.from, x.to])),
    p: m.prefixes || {},
    c: m.cards || {},
    m: [...new Set((m.sets || []).filter((x) => x && x.repetido).map((x) => x.to))],
    v: versoesPorNome(m.variants)
  };
}
// { "SV-P-003-ja": ["Holo"] } -> { Holo: "SV-P-003-ja SV-P-005-ja…" }. Só a carta
// de versão ÚNICA: com duas na lista não dá pra saber qual é a cópia marcada
// como Normal.
function versoesPorNome(variants) {
  const out = {};
  for (const [id, lista] of Object.entries(variants || {})) {
    if (!Array.isArray(lista) || lista.length !== 1 || lista[0] === "Normal") continue;
    out[lista[0]] = out[lista[0]] ? `${out[lista[0]]} ${id}` : id;
  }
  return out;
}
export function stampIdMerges(src, merges) {
  if (!ID_MERGES_MARCA.test(src)) throw new Error("marcador SLEEVU_ID_MERGES não encontrado em src/shared.js");
  return src.replace(ID_MERGES_MARCA, `const ID_MERGES = ${JSON.stringify(idMergesPayload(merges))}; /* SLEEVU_ID_MERGES */`);
}
