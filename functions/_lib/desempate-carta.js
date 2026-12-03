// O que separa uma carta das outras do set que sairiam com o MESMO título
// (2026-11-11).
//
// Duas cartas com o mesmo nome e número no mesmo set saíam com o mesmo
// título, o mesmo h1 e a mesma descrição: a impressão em português na página
// do set inglês ("Charizard ex 006/165 · 151", endereço com "-pt"), a de
// chinês simplificado e a de tradicional, que dividem a página do set
// ("Budew 001/187", endereços "-zh" e "-zh-2"), a Common e a Ultra Rare do
// Yu-Gi-Oh!. O relatório de Páginas de 10/11 (docs/SEO.md) contou 113 delas
// em "Cópia, o Google escolheu uma canônica diferente": com o mesmo título e
// quase o mesmo texto, o Google fica com uma e larga a outra, que é outra
// carta, com outro preço.
//
// Aqui sai o rótulo que a página põe ao lado do número ("português",
// "chinês tradicional", "Ultra Rare", "verde"). O endereço não muda: o Google
// já tem esses endereços.
//
// Medido em 11/11 com todos os jogos (350 mil cartas): 3.112 cartas dividiam
// o título com outra da mesma página de set; com o rótulo, 92, conferidas uma
// a uma:
//   - 66 são as promos chinesas S-PC e SM-PC em normal e em reverse holo, que
//     o catálogo guardava com o mesmo acabamento (a lista da Bulbapedia anota
//     "[reverse holofoil]" e o sync jogava fora). Com o acabamento no
//     catálogo, o rótulo as separa ("(Reverse Holo)").
//   - 16 são a mesma carta duas vezes no catálogo (7 da The List do Magic, o
//     mesmo card do Scryfall; um H36 do One Piece Carddass). Os ids foram
//     juntados no data/card-id-merges.json (PR #273, que achou mais 33 pares
//     do mesmo tipo no Secret Lair, no Star Trek e nas promos MEP).
//   - 10 são cartas diferentes que o catálogo não separa (os dois No.215 do
//     Dragon Ball Carddass, o prisma e o prisma duplo do Gundam Carddass, o
//     "Channeler 4" e o "Channeler 5" do WoW, guardados sem número).
// Sem um fato que as separe, ficam sem rótulo: nada inventado.
import { cardCode } from "./card-code.js";

// Edição no rótulo, no idioma da página: português, ou inglês nos jogos com o
// endereço em inglês (JOGOS_RAIZ_EN, 2026-12-03). Os outros idiomas separam o
// endereço ("-jp", "-pt"), mas não o título; zh-cn e zh-tw nem o endereço
// ("-zh" os dois).
const EDICAO = {
  "zh-cn": { pt: "chinês simplificado", en: "Simplified Chinese" },
  "zh-tw": { pt: "chinês tradicional", en: "Traditional Chinese" },
  ja: { pt: "japonês", en: "Japanese" },
  ko: { pt: "coreano", en: "Korean" },
  pt: { pt: "português", en: "Portuguese" },
  en: { pt: "inglês", en: "English" }
};
// A chave da edição (o `language` do catálogo, com zh-cn e zh-tw à parte; o
// de Hong Kong é o mesmo chinês tradicional de Taiwan, e a mesma edição).
function edicao(card) {
  const l = String((card && card.language) || "en").toLowerCase();
  if (l === "zh-hk") return "zh-tw";
  return EDICAO[l] ? l : EDICAO[l.slice(0, 2)] ? l.slice(0, 2) : l;
}
const nomeDaEdicao = (k, lang) => (EDICAO[k] ? EDICAO[k][lang] : k);
function raridade(card) {
  const r = String((card && card.rarity) || "").trim();
  return r && r !== "None" ? r : "";
}
// Acabamento no rótulo como o colecionador diz: o catálogo guarda "Reverse" e
// "1st Edition" (as promos chinesas em normal e em reverse holo, a mesma
// carta do FAB em Normal e em Rainbow Foil).
const ACABAMENTO = { pt: { Reverse: "Reverse Holo", "1st Edition": "1ª Edição" }, en: { Reverse: "Reverse Holo" } };
function acabamentos(card, lang) {
  const nomes = ACABAMENTO[lang] || ACABAMENTO.pt;
  return Array.isArray(card && card.variants) ? card.variants.filter(Boolean).map((v) => nomes[v] || v).join(", ") : "";
}
// Cor: o Gundam War imprime a mesma carta de Operação ou Comando nas seis
// cores, com o mesmo nome e o mesmo número ("名も無き兵士 VO-1" em azul,
// verde, preto…), e cada cor é uma carta. Em português, como o resto da
// página; cor que a tabela não conhece sai como veio. Em inglês, como o
// catálogo guarda.
const CORES = { Blue: "azul", Green: "verde", Black: "preto", Red: "vermelho", Brown: "marrom", White: "branco", Purple: "roxo", Yellow: "amarelo" };
function cor(card, lang) {
  const c = String((card && (card.color || card.colorId || card.ink || card.opColor)) || "").trim();
  return lang === "en" ? c : CORES[c] || c;
}

// Dentro da mesma edição, o que pode separar, na ordem em que o colecionador diz.
const FATOS = [raridade, cor, acabamentos];

// O rótulo desta carta, ou "" quando ela já tem título próprio ou quando
// nada no catálogo a separa das outras. "Iguais" são as cartas do set com o
// mesmo nome e o mesmo número impresso, que é o que o título mostra (o
// endereço pode até ser outro: a impressão em português mora na página do
// set inglês, com "-pt" no endereço e o mesmo título).
// Primeiro a edição: separa das iguais de outro idioma. A inglesa é a padrão
// do catálogo e não ganha rótulo; as outras ganham ("português", "chinês
// tradicional"). Dentro da mesma edição, a raridade, a cor ou o acabamento; numa
// edição que não é a inglesa e que divide o título com outra edição, os
// dois juntos ("português, Double Rare"), senão a portuguesa e a inglesa de
// mesma raridade sairiam iguais de novo.
// semEdicao: o rótulo sem a parte da edição, pra quem já diz a edição em
// outro lugar (a descrição da página fala "da edição em português"; com o
// rótulo inteiro saía "(português) … da edição em português").
// lang: o idioma da página, "pt" (padrão) ou "en".
export function rotuloDoDesempate(card, cartas, { semEdicao = false, lang = "pt" } = {}) {
  const idioma = lang === "en" ? "en" : "pt";
  if (!card) return "";
  const nome = String(card.name || "");
  const codigo = cardCode(card);
  const iguais = (cartas || []).filter((c) => c && c.id !== card.id &&
    String(c.name || "") === nome && cardCode(c) === codigo);
  if (!iguais.length) return "";
  const minha = edicao(card);
  const mesmaEdicao = iguais.filter((c) => edicao(c) === minha);
  const rotuloDaEdicao = minha === "en" || semEdicao ? "" : nomeDaEdicao(minha, idioma);
  if (!mesmaEdicao.length) return rotuloDaEdicao;
  for (const fato of FATOS) {
    const meu = fato(card, idioma);
    if (!meu || !mesmaEdicao.every((c) => fato(c, idioma) !== meu)) continue;
    const outraEdicao = mesmaEdicao.length < iguais.length;
    return rotuloDaEdicao && outraEdicao ? `${rotuloDaEdicao}, ${meu}` : meu;
  }
  return "";
}
