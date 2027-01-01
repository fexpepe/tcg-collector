// Calcula o preço de referência por vendas reais das cartas vintage a partir
// das COLETAS e grava em data/vintage/precos-vendas.json e no pricing.js de
// cada jogo (a régua está em scripts/lib/precos-vendas.mjs).
//
// Uma coleta é uma pasta em data/vintage/precos-vendas/<nome>-<AAAA-MM-DD>/
// com um .txt por loja:
//   130point.txt   eBay (EUA)
//   yahoo.txt      Yahoo Leilões (Japão)
//   mercari.txt    Mercari (Japão)
// A data da pasta é a data da coleta: os "dias" de cada venda contam dela. Os
// .txt saem do coletor do Chrome (scripts/precos-vendas/extensao/).
//
// Uso:
//   node scripts/precos-vendas.mjs data/vintage/precos-vendas/dbc-h01-2026-12-08 --prefixo dbc-h01-
//     registra a coleta em data/vintage/precos-vendas/coletas.json e refaz tudo
//   node scripts/precos-vendas.mjs
//     só refaz tudo (mudou a régua)
// --prefixo: o que vem antes do número da carta no id do catálogo (opcd-C01).
// --exclusiva: esta coleta manda sozinha nas cartas dela e apaga o que as de
//   antes diziam (as "-versoes-": o número tinha dois desenhos misturados).
//
// Desde 2026-12-25 a tabela é refeita INTEIRA das coletas, na ordem do
// coletas.json. Antes cada coleta só escrevia as cartas dela por cima, e mudar
// a régua pedia rodar tudo de novo à mão, na ordem certa. Em cada carta vale,
// LOJA A LOJA, a coleta mais nova que achou venda: refazer só o Japão não joga
// fora o que o eBay já tinha dado, e carta que não vendeu desde a coleta
// passada fica com o preço que tinha (com a data da última venda à mostra).
//
// Roda à mão, uma vez por coleta; o build só LÊ (sync-*-carddass e cia.). O
// data/vintage/ não vai pro ar (o deploy apaga a pasta), então coletas e
// resultado ficam versionados sem pesar no teto de arquivos do Pages.
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ARQUIVO, aplicaPrecosVendas, foraDaCurva, lePrecosVendas, lerExportacao, precoDaCarta } from "./lib/precos-vendas.mjs";

const RAIZ = new URL("../", import.meta.url);
const PASTA = new URL("data/vintage/precos-vendas/", RAIZ);
const COLETAS = new URL("coletas.json", PASTA);
export const LOJAS = ["130point", "yahoo", "mercari"];
const DIA = 86400000;

export const dataDaPasta = (pasta) => (path.basename(pasta).match(/(\d{4}-\d{2}-\d{2})$/) || [])[1] || null;

// Junta as coletas (na ordem dada) → Map id → { data, vendas: { loja: [[dias, usd]] } }.
// `coletas`: [{ data, prefixo, exclusiva, lojas: { "130point": {num: [...]}, … } }].
// `data` é a da última vez que a carta foi procurada, e os `dias` já contam dela.
export function juntaColetas(coletas) {
  const cartas = new Map();
  for (const c of coletas) {
    const nums = new Set(Object.values(c.lojas).flatMap((l) => Object.keys(l)));
    for (const num of nums) {
      const id = c.prefixo + num;
      const antes = (!c.exclusiva && cartas.get(id)) || { data: c.data, vendas: {} };
      const data = antes.data > c.data ? antes.data : c.data;
      const desloca = (vendas, de) => vendas.map(([d, u]) => [d + Math.round((Date.parse(data) - Date.parse(de)) / DIA), u]);
      const vendas = {};
      for (const loja of LOJAS) {
        const nova = (c.lojas[loja] || {})[num] || [];
        const velha = antes.vendas[loja] || [];
        if (nova.length) vendas[loja] = desloca(nova, c.data);
        else if (velha.length) vendas[loja] = desloca(velha, antes.data);
      }
      cartas.set(id, { data, vendas });
    }
  }
  return cartas;
}

// { eua, japao } de uma carta juntada, na forma que a régua lê.
export const mercados = ({ vendas }) => ({ eua: vendas["130point"] || [], japao: [...(vendas.yahoo || []), ...(vendas.mercari || [])] });

export async function leColetas() {
  const lista = JSON.parse(await readFile(COLETAS, "utf8"));
  return Promise.all(lista.map(async (c) => {
    const lojas = {};
    for (const loja of LOJAS) {
      const arq = new URL(`${c.pasta}/${loja}.txt`, PASTA);
      if (existsSync(arq)) lojas[loja] = lerExportacao(await readFile(arq, "utf8"));
    }
    return { ...c, data: dataDaPasta(c.pasta), lojas };
  }));
}

// Prefixo de id → pasta em data/. O dbc- é de quatro jogos: as linhas do Dragon
// Ball se separaram (2026-11-13) e as cartas guardaram o id.
export const JOGOS_DO_PREFIXO = [
  ["opcd-", "onepiece"], ["op2002-", "onepiece"], ["nrt-", "naruto"], ["gcd-", "gcd"], ["hxh-", "hxh"],
  ["dbc-", "dbc"], ["dbc-", "dbsb"], ["dbc-", "dbva"], ["dbc-", "dbbw"],
  ["ss-", "seiya"], ["sscr-", "seiyacr"], ["fma-", "fma"], ["cdm-", "cdm"], ["gw-", "gw"], ["pcda-", "pcda"],
  ["pcd-", "pcd"], ["sstc-", "seiyatc"], ["ntc-", "narutotc"], ["mb-", "mbc"], ["op-mb-", "mbc"], ["hxh-mb-", "mbc"], ["nrt-mb-", "mbc"]
];

// Escreve os preços no pricing.js do jogo. É o mesmo que o sync de cada jogo
// faz no build; aqui sai direto, porque rodar o sync offline mexeria no
// catálogo inteiro (o do Naruto perde os sets que dependem da rede).
async function gravaNosJogos(tabela) {
  for (const [prefixo, jogo] of JOGOS_DO_PREFIXO) {
    const arq = new URL(`data/${jogo}/pricing.js`, RAIZ);
    const texto = await readFile(arq, "utf8");
    const pricing = JSON.parse(texto.slice(texto.indexOf("{"), texto.lastIndexOf("}") + 1));
    const cards = await readFile(new URL(`data/${jogo}/cards.js`, RAIZ), "utf8");
    const ids = new Set([...cards.matchAll(/"id":"([^"]+)"/g)].map((m) => m[1]).filter((id) => id.startsWith(prefixo)));
    for (const id of Object.keys(pricing)) if (id.startsWith(prefixo) && pricing[id].vd) delete pricing[id];
    aplicaPrecosVendas(pricing, tabela, ids);
    await writeFile(arq, `window.TCG_PRICING = ${JSON.stringify(pricing)};\n`, "utf8");
  }
}

async function principal() {
  const args = process.argv.slice(2);
  const iPrefixo = args.indexOf("--prefixo");
  const prefixo = iPrefixo >= 0 ? args[iPrefixo + 1] : null;
  const pasta = args.find((a, i) => !a.startsWith("--") && (iPrefixo < 0 || i !== iPrefixo + 1));
  if (pasta) {
    if (prefixo == null || !dataDaPasta(pasta)) {
      console.error("uso: node scripts/precos-vendas.mjs [<pasta-da-coleta-AAAA-MM-DD> --prefixo <ex.: opcd-> [--exclusiva]]");
      process.exit(1);
    }
    const lista = JSON.parse(await readFile(COLETAS, "utf8"));
    const nome = path.basename(pasta);
    const nova = { pasta: nome, prefixo, ...(args.includes("--exclusiva") ? { exclusiva: true } : {}) };
    const i = lista.findIndex((c) => c.pasta === nome);
    if (i >= 0) lista[i] = nova; else lista.push(nova);
    await writeFile(COLETAS, "[\n" + lista.map((c) => " " + JSON.stringify(c).replace(/([{,])"/g, '$1 "').replace(/":/g, '": ').replace(/}$/, " }")).join(",\n") + "\n]\n", "utf8");
  }

  const tabela = await lePrecosVendas();
  const antes = tabela.cartas || {};
  const juntas = juntaColetas(await leColetas());
  const cartas = {}, avisos = [];
  for (const [id, c] of juntas) {
    const m = mercados(c);
    const p = precoDaCarta(m, c.data);
    if (!p) continue;
    cartas[id] = p;
    const era = foraDaCurva(m, p);
    if (era != null) avisos.push(`  ${id}: US$ ${p.u} de ${(p.nu || 0) + (p.nj || 0)} venda(s) em ${p.ul}; antes vendia por ~US$ ${era}`);
  }
  // Ordem estável: o diff de uma coleta nova mostra só o que mudou.
  tabela.cartas = Object.fromEntries(Object.entries(cartas).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })));
  tabela._sobre = "Preço de referência de cartas vintage sem preço em API nenhuma, tirado de vendas reais: a última venda, em média com as de até 30 dias antes dela. u = meio entre a mediana dos EUA (vu, eBay pelo 130point) e a do Japão (vj, Yahoo Leilões + Mercari); nu/nj = vendas usadas; ul = dia da última venda; d = data da coleta. Gerado por scripts/precos-vendas.mjs a partir das coletas em data/vintage/precos-vendas/ (ordem em coletas.json); a régua está em scripts/lib/precos-vendas.mjs. Lido pelos syncs dos jogos vintage no build.";
  await writeFile(ARQUIVO, JSON.stringify(tabela, null, 1) + "\n", "utf8");
  await gravaNosJogos(tabela);

  const ids = new Set([...Object.keys(antes), ...Object.keys(cartas)]);
  let novas = 0, mudaram = 0, sairam = 0;
  for (const id of ids) {
    if (!antes[id]) novas++; else if (!cartas[id]) sairam++; else if (antes[id].u !== cartas[id].u) mudaram++;
  }
  if (avisos.length) console.log(`Conferir à mão (1 ou 2 vendas, longe do preço de antes):\n${avisos.join("\n")}\n`);
  console.log(`${Object.keys(cartas).length} de ${juntas.size} cartas procuradas têm preço (${novas} novas, ${mudaram} mudaram, ${sairam} saíram) → ${path.relative(process.cwd(), fileURLToPath(ARQUIVO))}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await principal();
