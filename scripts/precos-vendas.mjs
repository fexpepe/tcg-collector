// Calcula o preço de referência por vendas reais de um set vintage a partir de
// uma COLETA e grava em data/vintage/precos-vendas.json (a régua está em
// scripts/lib/precos-vendas.mjs).
//
// Uma coleta é uma pasta em data/vintage/precos-vendas/<setId>-<AAAA-MM-DD>/
// com as exportações do coletor do navegador (a extensão do Chrome em
// scripts/precos-vendas/extensao/, botão "Baixar os três .txt"):
//   130point.txt   eBay (EUA)
//   yahoo.txt      Yahoo Leilões (Japão)
//   mercari.txt    Mercari (Japão)
// A data da pasta é a data da coleta: os "dias" de cada venda contam dela.
// Fonte que faltar só deixa aquele mercado vazio.
//
// Uso:
//   node scripts/precos-vendas.mjs data/vintage/precos-vendas/opcd-first-stage-2026-12-03 --prefixo opcd-
//   node scripts/precos-vendas.mjs data/vintage/precos-vendas/dbc-h01-2026-12-08 --prefixo dbc-h01-
// --prefixo: o que vem antes do número da carta no id do catálogo (opcd-C01).
//
// Roda à mão, uma vez por coleta; o build só LÊ o JSON (sync-onepiece-vintage
// pro Hyper Battle; sync-dbc-carddass pro Dragon Ball Carddass, desde 2026-12-08).
// O data/vintage/ não vai pro ar (o deploy apaga a pasta), então coletas e
// resultado ficam versionados sem pesar no teto de arquivos do Pages.
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ARQUIVO, lerExportacao, lePrecosVendas, precoDaCarta } from "./lib/precos-vendas.mjs";

const args = process.argv.slice(2);
const pasta = args.find((a) => !a.startsWith("--"));
const opt = (nome) => { const i = args.indexOf(nome); return i >= 0 ? args[i + 1] : null; };
const prefixo = opt("--prefixo");
const data = opt("--data") || (pasta && (path.basename(pasta).match(/(\d{4}-\d{2}-\d{2})$/) || [])[1]);
if (!pasta || !prefixo || !data) {
  console.error("uso: node scripts/precos-vendas.mjs <pasta-da-coleta-AAAA-MM-DD> --prefixo <ex.: opcd-> [--data AAAA-MM-DD]");
  process.exit(1);
}

async function fonte(arq) {
  const p = path.join(pasta, arq);
  if (!existsSync(p)) { console.warn(`  sem ${arq}: esse mercado fica vazio`); return {}; }
  return lerExportacao(await readFile(p, "utf8"));
}
const ebay = await fonte("130point.txt");
const yahoo = await fonte("yahoo.txt");
const mercari = await fonte("mercari.txt");

const tabela = await lePrecosVendas();
tabela.cartas = tabela.cartas || {};
const nums = [...new Set([...Object.keys(ebay), ...Object.keys(yahoo), ...Object.keys(mercari)])];
let gravadas = 0;
const linhas = [];
for (const num of nums) {
  const id = prefixo + num;
  const e = precoDaCarta({ eua: ebay[num] || [], japao: [...(yahoo[num] || []), ...(mercari[num] || [])] }, data);
  if (!e) { delete tabela.cartas[id]; linhas.push(`${id}  sem venda suficiente`); continue; }
  tabela.cartas[id] = e;
  gravadas++;
  linhas.push(`${id}  US$ ${e.u}  (EUA ${e.vu ?? "—"} n=${e.nu ?? 0} · Japão ${e.vj ?? "—"} n=${e.nj ?? 0})`);
}
// Ordem estável: o diff de uma coleta nova mostra só o que mudou.
tabela.cartas = Object.fromEntries(Object.entries(tabela.cartas).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })));
await writeFile(ARQUIVO, JSON.stringify(tabela, null, 1) + "\n", "utf8");
console.log(linhas.join("\n"));
console.log(`\n${gravadas} de ${nums.length} cartas com preço → ${path.relative(process.cwd(), fileURLToPath(ARQUIVO))}`);
