// Vendas de cartas com DUAS VERSÕES no mesmo número (2026-12-11): o 赤箔 × 青箔
// e o 2º desenho do Naruto Card Game, que o catálogo tem como a carta e a
// "-alt". A coleta por número (lista.mjs + extensão) não separa as duas: o
// número e o nome são iguais, e quase nenhum título diz a versão. Aqui quem
// separa é a FOTO de cada anúncio, vista uma a uma.
// O lista.mjs já deixa essas cartas fora da coleta por número.
//
// Este script só transforma a tabela já separada nas exportações que o
// scripts/precos-vendas.mjs lê:
//   node scripts/precos-vendas/versoes.mjs data/vintage/precos-vendas/nrtcg-versoes-2026-12-11
//   node scripts/precos-vendas.mjs data/vintage/precos-vendas/nrtcg-versoes-2026-12-11 --prefixo nrt-
//
// vendas.tsv, uma venda por linha:
//   numero      o impresso (忍-371), igual nas duas versões
//   carta       a chave da versão (nin-371 ou nin-371-alt); "-" = não entra
//   loja        yahoo | mercari
//   anuncio     id do anúncio: com ele dá pra abrir a foto e conferir
//   vendida_em  hora do Japão
//   ienes       preço da venda
//   situacao    avulsa, ou por que ficou fora (lote, graduada, mais de uma
//               carta na foto, ano-diferente lido no rodapé da foto…)
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

// O câmbio e o arredondamento das outras coletas (extensao/nucleo.js): mesma
// venda, mesmo preço.
const JPY = 160.35;
const fmt = (v) => (v < 20 ? v.toFixed(1) : String(Math.round(v)));

// Texto do vendas.tsv → { yahoo, mercari }, no formato da extensão. Sai uma
// linha pra CADA versão, mesmo sem venda: é a linha vazia que faz a CLI tirar
// da carta o preço que era da outra versão.
export function exportaVersoes(tsv, data) {
  const agora = Date.parse(data + "T23:59:00+09:00");
  const vendas = tsv.trim().split(/\r?\n/).slice(1).map((l) => {
    const [numero, carta, loja, anuncio, quando, ienes, situacao] = l.split("\t");
    return { numero, carta, loja, anuncio, dias: Math.round((agora - Date.parse(quando + ":00+09:00")) / 864e5), usd: Math.round((+ienes / JPY) * 100) / 100, situacao };
  });
  const bases = [...new Set(vendas.filter((v) => v.carta !== "-").map((v) => v.carta.replace(/-alt$/, "")))];
  const out = {};
  for (const loja of ["yahoo", "mercari"]) {
    out[loja] = bases.flatMap((b) => [b, b + "-alt"]).map((k) => {
      const r = vendas.filter((v) => v.loja === loja && v.carta === k && v.dias <= 365).sort((a, b) => a.dias - b.dias);
      return `${k}|n${r.length}|r=${r.map((v) => v.dias + ":" + fmt(v.usd)).join(",")}|e=|g=|x=`;
    }).join("\n") + "\n";
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pasta = process.argv[2];
  const data = (path.basename(pasta || "").match(/-versoes-(\d{4}-\d{2}-\d{2})$/) || [])[1];
  if (!data) {
    console.error("uso: node scripts/precos-vendas/versoes.mjs <pasta …-versoes-AAAA-MM-DD>");
    process.exit(1);
  }
  const out = exportaVersoes(await readFile(path.join(pasta, "vendas.tsv"), "utf8"), data);
  for (const [loja, texto] of Object.entries(out)) await writeFile(path.join(pasta, loja + ".txt"), texto, "utf8");
  console.log(`${out.yahoo.trim().split("\n").length} cartas → yahoo.txt e mercari.txt`);
}
