// Monta a lista de cartas que o coletor do navegador (coletor.js) busca, a
// partir do catálogo. Sai um trecho de JS pra colar no console ANTES do
// coletor: window.SLV_CARDS = [[chave, número, nome EN, nome JP, set, ano], ...].
//
//   chave   o id do catálogo sem o prefixo (C01, C400-grand-box-dx): é com ela
//           que scripts/precos-vendas.mjs volta pro id (--prefixo + chave).
//   número  o impresso na carta, que é o que vai na busca e no classificador.
//   set     etiqueta curta da família do set (st1…st7, gb1…gb5, gbdx,
//           glc1…glc3): o classificador descarta anúncio de OUTRO set.
//   ano     ano de lançamento do set: anúncio com outro ano é reimpressão.
//
// Uso:
//   node scripts/precos-vendas/lista.mjs onepiece opcd- opcd-2nd-stage opcd-grand-box ... > lista.js
//   node scripts/precos-vendas/lista.mjs onepiece opcd- --todos-menos opcd-first-stage > lista.js
//
// Correções de cadastro que a busca precisa (2026-12-03, Hyper Battle):
//   - opcd-159 (Gaimon, 4th Stage) está com o número sem o "C"; entre o C158 e
//     o C160 ele é o C159 impresso.
//   - opcd-C113 está com o nome "C113"; o nome em inglês vazio deixa só o
//     japonês valendo (senão o próprio número "batia" como nome).
//   - Carta que divide o número com outra do MESMO set e não tem nome japonês
//     (opcd-S75, "A Journey to The Legend", e o S75 Luffy Pirates) fica de
//     fora: o título do anúncio não diz qual das duas é.
import { readFile } from "node:fs/promises";

const [jogo, prefixo, ...resto] = process.argv.slice(2);
if (!jogo || !prefixo || !resto.length) {
  console.error("uso: node scripts/precos-vendas/lista.mjs <jogo> <prefixo> <setId...> | --todos-menos <setId...>");
  process.exit(1);
}
const src = await readFile(new URL(`../../data/${jogo}/cards.js`, import.meta.url), "utf8");
const cartas = JSON.parse(src.slice(src.indexOf("["), src.lastIndexOf("]") + 1)).filter((c) => String(c.id).startsWith(prefixo));
const todosMenos = resto[0] === "--todos-menos";
const sets = new Set(todosMenos ? resto.slice(1) : resto);
const escolhidas = cartas.filter((c) => sets.has(c.setId) !== todosMenos);

// Família do set pelo setId (Hyper Battle): Nth Stage, Grand Box N/DX,
// Grand Line Compilation N.
function etiqueta(setId) {
  const s = setId.slice(prefixo.length);
  if (s === "first-stage") return "st1";
  let m = s.match(/^(\d)(?:st|nd|rd|th)-stage$/);
  if (m) return "st" + m[1];
  if (s === "grand-box") return "gb1";
  if (s === "grand-box-dx") return "gbdx";
  if ((m = s.match(/^grand-box-(\d)$/))) return "gb" + m[1];
  if ((m = s.match(/^grand-line-compilation-(\d)$/))) return "glc" + m[1];
  return s;
}
const numero = (c) => (/^\d+$/.test(c.number) ? "C" + c.number : c.number);

const porNumeroNoSet = {};
for (const c of escolhidas) (porNumeroNoSet[c.setId + "|" + numero(c)] ||= []).push(c);

const lista = [];
for (const c of escolhidas) {
  const irmas = porNumeroNoSet[c.setId + "|" + numero(c)];
  if (irmas.length > 1 && irmas.some((x) => !x.nameJp)) {
    console.error(`fora: ${c.id} (${numero(c)} repetido no set, sem nome japonês pra separar)`);
    continue;
  }
  const en = /^[A-Z]{0,2}\d+$/.test(c.name || "") ? "" : c.name || "";
  lista.push([c.id.slice(prefixo.length), numero(c), en, c.nameJp || "", etiqueta(c.setId), +String(c.setReleaseDate || "").slice(0, 4) || 0]);
}
console.error(`${lista.length} cartas de ${new Set(escolhidas.map((c) => c.setId)).size} sets`);
console.log("window.SLV_CARDS=" + JSON.stringify(lista) + ";");
