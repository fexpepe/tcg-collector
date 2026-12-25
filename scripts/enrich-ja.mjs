// Passo do deploy: ENRIQUECE os chunks japoneses (data/sets/ja/*.json) com o
// que a TCGdex e a TCGCSV não trazem — série da era, categoria/tipo/estágio
// pelo irmão inglês, e nome japonês/raridade/ilustrador/scan do cache da
// Bulbapedia (data/ja-enrich/, baixado LOCAL pelo sync-bulbapedia-ja.mjs).
// A regra é pura e testada em scripts/lib/enrich-ja.mjs; aqui é só o fs.
//
// Roda em TODO build completo, sem rede, DEPOIS do sync-tcgdex e do
// sync-tcgcsv-pokemon (que reescrevem os chunks a partir das fontes) e ANTES
// do merge-catalogs (que lê os chunks). Precisa rodar toda vez: o sync-tcgdex
// devolve o chunk como a API manda, então o enriquecimento não "fica" — ele é
// reaplicado do cache versionado. Só campo VAZIO é preenchido: TCGdex >
// Bulbapedia > TCGCSV, e nada apaga o que a fonte de cima disse.
//
// A exceção é o nome dos sets de 1996 a 2001, que a TCGdex traduziu por máquina:
// a tabela scripts/data/pokemon-ja-nomes.json vence a fonte (lib/nomes-ja.mjs).
//
//   node scripts/enrich-ja.mjs             # aplica e grava
//   node scripts/enrich-ja.mjs --dry-run   # só conta
import { readdir, readFile, writeFile } from "node:fs/promises";
import { buildEnIndex, enrichJaCard, cacheCabeNoChunk } from "./lib/enrich-ja.mjs";
import { aplicaNomeImpresso } from "./lib/nomes-ja.mjs";

const RAIZ = new URL("../", import.meta.url);
const SETS = new URL("data/sets/", RAIZ);
const CACHE = new URL("data/ja-enrich/", RAIZ);
const DRY = process.argv.includes("--dry-run");

async function leJson(url, padrao) {
  try { return JSON.parse(await readFile(url, "utf8")); } catch { return padrao; }
}
async function chunks(lang) {
  let files = [];
  try { files = (await readdir(new URL(`${lang}/`, SETS))).filter((f) => f.endsWith(".json")).sort(); } catch { return []; }
  const out = [];
  for (const f of files) {
    const cards = await leJson(new URL(`${lang}/${f}`, SETS), null);
    if (Array.isArray(cards) && cards.length) out.push({ setId: f.replace(/\.json$/, ""), file: new URL(`${lang}/${f}`, SETS), cards });
  }
  return out;
}

const en = await chunks("en");
const ja = await chunks("ja");
if (!ja.length) { console.log("enrich-ja: sem chunks em data/sets/ja — nada a fazer."); process.exit(0); }
const enIndex = buildEnIndex(en.flatMap((c) => c.cards));
// Sem try: a tabela é versionada junto com este script, e quebrada ela tem de
// aparecer no log em vez de devolver calada os nomes traduzidos.
const nomesImpressos = JSON.parse(await readFile(new URL("scripts/data/pokemon-ja-nomes.json", RAIZ), "utf8"));

let comCache = 0, chunksMudados = 0, cartasMudadas = 0;
const porCampo = {};
const recusados = [];
let nomesCorrigidos = 0;
const outraCarta = [];
const semCarta = new Set(Object.keys(nomesImpressos).filter((id) => id !== "_"));
for (const chunk of ja) {
  let mudouChunk = false;
  // Antes do resto: a guarda do cache e o irmão inglês leem o nome.
  for (const card of chunk.cards) {
    semCarta.delete(card.id);
    const campos = aplicaNomeImpresso(card, nomesImpressos);
    if (!campos) outraCarta.push(card.id);
    else if (campos.length) { mudouChunk = true; nomesCorrigidos++; }
  }
  let bulba = await leJson(new URL(`${chunk.setId}.json`, CACHE), null);
  if (bulba && bulba.cards) {
    // Cache que não cabe no chunk (página errada no wiki) NÃO entra.
    const fit = cacheCabeNoChunk(chunk.cards, bulba);
    if (!fit.cabe) { recusados.push(`${chunk.setId} (${fit.motivo})`); bulba = null; }
    else comCache++;
  }
  for (const card of chunk.cards) {
    const campos = enrichJaCard(card, { enIndex, bulba });
    if (!campos.length) continue;
    mudouChunk = true; cartasMudadas++;
    for (const f of campos) porCampo[f] = (porCampo[f] || 0) + 1;
  }
  if (mudouChunk) {
    chunksMudados++;
    if (!DRY) await writeFile(chunk.file, JSON.stringify(chunk.cards), "utf8");
  }
}
const resumo = Object.entries(porCampo).sort((a, b) => b[1] - a[1]).map(([f, n]) => `${f} ${n}`).join(", ");
if (recusados.length) console.warn(`enrich-ja: cache RECUSADO em ${recusados.length} set(s) — página do wiki não é a do set: ${recusados.join("; ")}`);
if (outraCarta.length || semCarta.size) console.warn(`enrich-ja: nome impresso SEM aplicar — a fonte mudou estas cartas, conferir scripts/data/pokemon-ja-nomes.json: ${[...outraCarta, ...[...semCarta].map((id) => `${id} (não existe)`)].join(", ")}`);
console.log(`enrich-ja: nome impresso ${DRY ? "mudaria" : "corrigido"} em ${nomesCorrigidos} carta(s) de 1996 a 2001`);
console.log(`enrich-ja: ${ja.length} sets ja (${comCache} com cache da Bulbapedia), ${en.length} sets en no índice · `
  + `${cartasMudadas} carta(s) em ${chunksMudados} chunk(s) ${DRY ? "mudariam" : "enriquecidas"}${resumo ? ` — ${resumo}` : ""}`);
