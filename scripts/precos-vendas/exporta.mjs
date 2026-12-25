// Da varredura crua (varre.mjs) pra exportação que a CLI lê (2026-12-25).
//
// O varre.mjs guarda cada venda como a loja mostrou (título, iene, data); aqui
// o classificador do jogo (extensao/nucleo.js + perfis.js, os mesmos da
// extensão do Chrome) decide de qual carta ela é e se vale: avulsa, lote,
// graduada, danificada, outra carta. Sai um .txt por loja, uma linha por
// carta, só com dias e preço, que é o que entra no repositório.
//
// Uso:
//   node scripts/precos-vendas/lista.mjs naruto nrt- "nrt-dc-*" "nrt-nf-*" "nrt-nx-*" --nome nrtdc > <bruto>/lista.json
//   node scripts/precos-vendas/exporta.mjs <bruto> [--data AAAA-MM-DD] [--iene 161.95] [--confere] [--saida <pasta>]
//
//   <bruto>     a pasta da varredura: yahoo.jsonl, mercari.jsonl e lista.json
//               (e fotos.jsonl, se o fotos.mjs já leu as fotos dos anúncios)
//   --data      o dia da coleta (padrão: hoje); vira o fim do nome da pasta, e
//               os "dias" de cada venda contam dele
//   --iene      ienes por dólar no dia da coleta (padrão: o do nucleo.js)
//   --saida     padrão: data/vintage/precos-vendas/<nome da lista>-<data>
//   --confere   não grava: mostra a conta de cada loja, por que as vendas
//               ficaram fora e as mais caras que entraram, com o título
//
// Depois: node scripts/precos-vendas.mjs <pasta> --prefixo <prefixo da lista>
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";

const EXT = new URL("./extensao/", import.meta.url);

// O núcleo e os perfis são scripts clássicos (a extensão não carrega módulo).
export async function carregaNucleo() {
  const ctx = vm.createContext({});
  for (const f of ["nucleo.js", "perfis.js"]) vm.runInContext(await readFile(new URL(f, EXT), "utf8"), ctx, { filename: f });
  return ctx.SLVNucleo;
}

// Uma venda da varredura → a linha crua do núcleo: [ms, US$, título, id].
export const linhaCrua = (v, jpy) => [v.ms, Math.round((v.jpy / jpy) * 100) / 100, String(v.t || "").slice(0, 120), v.id];

export const leJsonl = (texto) => texto.split("\n").filter(Boolean).map((l) => JSON.parse(l));

// A leitura da foto (fotos.mjs) vale a partir daqui. Medido em 560 vendas do
// Data Carddass com o código no título (2026-12-25): com folga de 0,08 pra cima
// a foto diz a mesma carta em 98 %, e a maior parte do resto é erro do
// vendedor. Sem nome nenhum de personagem no título, não há o que confira a
// foto, e a folga pedida sobe.
export const FOTO = { folga: 0.08, nota: 0.45, folgaSemNome: 0.15, desmente: 0.2, notaDesmente: 0.6 };

// O que a foto decide sobre uma venda: { titulo } pra classificar (o do anúncio,
// ou com a carta que a foto mostrou escrita na frente), ou { fora } quando ela
// desmente o código do título.
export function leituraDaFoto(N, S, v, foto) {
  const porChave = S.porChave || (S.porChave = new Map(S.cards.map((c) => [c.k, c])));
  const c = foto && porChave.get(foto.k);
  if (!c) return { titulo: v.t };
  const cortado = N.cortadoNoNumero(v.t);
  const titulo = cortado ? v.t.replace(/\S*[0-9０-９]{1,2}$/, "") : v.t;
  // Mesma arte em cartas de números diferentes: a foto não separa.
  const outras = (foto.mesma || []).map((k) => porChave.get(k)).filter((x) => x && S.pad(x.n) + S.serie(x) !== S.pad(c.n) + S.serie(c));
  if (S.temCodigo(titulo)) {
    const doTitulo = S.cartasDo(titulo);
    const outra = doTitulo.length && !doTitulo.some((x) => x.k === c.k || (foto.mesma || []).includes(x.k));
    if (outra) return foto.folga >= FOTO.desmente && foto.nota >= FOTO.notaDesmente ? { fora: "foto-desmente" } : { titulo: v.t };
    // O título diz o número e não o set (dbc, "No.12 ピッコロ"): se a foto mostra
    // a carta desse número, o set é o dela.
    const falta = S.classifica(v.t, c).w === "sem-contexto" && S.fotoServe(c) && !outras.length && foto.nota >= FOTO.nota && foto.folga >= FOTO.folga;
    return falta ? { titulo: S.escreve(c) + " " + v.t, porFoto: true } : { titulo: v.t };
  }
  if (!S.fotoServe(c) || outras.length || foto.nota < FOTO.nota || foto.folga < FOTO.folga) return { titulo: v.t };
  if (N.cortadaNaNota(v.t)) return { titulo: v.t };
  const nome = S.temPessoa(titulo, c);
  if (nome === false || (nome === null && foto.folga < FOTO.folgaSemNome)) return { titulo: v.t };
  return { titulo: S.escreve(c) + " " + titulo, porFoto: true };
}

// { loja: [venda, …] } → { S, dbs, textos: { loja: "linha\nlinha" } }
export function exportaVarredura(N, lista, lojas, agora, { jpy = N.JPY, fotos = new Map() } = {}) {
  const S = N.criaColeta(lista.cartas, lista.perfil);
  // A que set a carta pertence, quando o número sozinho não diz (dbc).
  S.serie ||= () => "";
  // Carta que a foto não pode decidir sozinha (reedição de mesma arte).
  S.fotoServe ||= () => true;
  // O nome do personagem no título: true = o desta carta, false = só o de outra,
  // null = nenhum.
  S.temPessoa ||= (t, c) => (S.outraCarta && S.outraCarta(S.N(t), c) ? false : c.jp && S.N(t).includes(S.N(c.jp).replace(/\(.*$/, "")) ? true : null);
  const dbs = {}, conta = { porFoto: 0, "foto-desmente": 0 };
  for (const [loja, vendas] of Object.entries(lojas)) {
    const linhas = [];
    for (const v of vendas) {
      const f = leituraDaFoto(N, S, v, fotos.get(v.id));
      if (f.fora) { conta[f.fora]++; continue; }
      if (f.porFoto) conta.porFoto++;
      linhas.push(linhaCrua({ ...v, t: f.titulo }, jpy));
    }
    dbs[loja] = S.distribui(linhas);
  }
  return { S, dbs, conta, textos: S.exportaLojas(dbs, agora) };
}

// Meio-dia do dia da coleta, em UTC: a mesma venda dá sempre o mesmo "dias",
// rode o exporta de manhã ou de noite.
export const horaDaColeta = (dia) => Date.parse(dia + "T12:00:00Z");

async function roda(args) {
  const tira = (nome) => { const i = args.indexOf(nome); return i < 0 ? "" : args.splice(i, 2)[1]; };
  const data = tira("--data") || new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const saida = tira("--saida");
  const iene = tira("--iene");
  const confere = args.includes("--confere");
  const bruto = args.find((a) => !a.startsWith("--"));
  if (!bruto || !/^\d{4}-\d\d-\d\d$/.test(data)) throw new Error("uso: node scripts/precos-vendas/exporta.mjs <bruto> [--data AAAA-MM-DD] [--confere] [--saida <pasta>]");
  const N = await carregaNucleo();
  const lista = N.leLista(await readFile(path.join(bruto, "lista.json"), "utf8"));
  const lojas = {};
  for (const loja of ["yahoo", "mercari"]) {
    const t = await readFile(path.join(bruto, loja + ".jsonl"), "utf8").catch(() => "");
    if (t) lojas[loja] = leJsonl(t);
  }
  if (!Object.keys(lojas).length) throw new Error("sem yahoo.jsonl nem mercari.jsonl em " + bruto);
  const agora = horaDaColeta(data);
  const fotos = new Map(leJsonl(await readFile(path.join(bruto, "fotos.jsonl"), "utf8").catch(() => "")).map((f) => [f.id, f]));
  const { S, dbs, textos, conta } = exportaVarredura(N, lista, lojas, agora, { jpy: +iene || undefined, fotos });
  if (fotos.size) console.log(`${fotos.size} fotos lidas: ${conta.porFoto} vendas sem número ganharam a carta pela foto, ${conta["foto-desmente"]} saíram porque a foto mostra outra carta`);

  const reimp = {};
  for (const db of Object.values(dbs)) for (const [k, n] of Object.entries(S.reimpressoes(db, agora))) reimp[k] = (reimp[k] || 0) + n;
  const comVenda = new Set(), caras = [];
  for (const [loja, db] of Object.entries(dbs)) {
    const fora = {}, minhas = new Set();
    for (const c of S.cards) {
      const a = S.analisa(c.k, db, agora, reimp);
      for (const [w, n] of Object.entries(a.x)) fora[w] = (fora[w] || 0) + n;
      for (const [dias, usd, tipo, t] of a.k) if (tipo === "r" && dias <= 365) { minhas.add(c.k); comVenda.add(c.k); caras.push([usd, dias, loja, c.n, c.jp, t]); }
    }
    console.log(`${loja}: ${lojas[loja].length} vendas varridas, ${minhas.size} cartas com venda avulsa; fora: ${Object.entries(fora).sort((x, y) => y[1] - x[1]).map(([w, n]) => w + " " + n).join(", ")}`);
  }
  console.log(`${comVenda.size} de ${S.cards.length} cartas com venda avulsa no ano`);
  if (confere) {
    console.log("\nAs mais caras que entraram:");
    for (const [usd, dias, loja, n, jp, t] of caras.sort((a, b) => b[0] - a[0]).slice(0, 60)) console.log(`  US$ ${usd}  ${dias}d  ${loja}  ${n} ${jp}  ← ${t}`);
    return;
  }
  const pasta = saida || path.join("data/vintage/precos-vendas", `${lista.nome}-${data}`);
  await mkdir(pasta, { recursive: true });
  for (const [loja, t] of Object.entries(textos)) await writeFile(path.join(pasta, loja + ".txt"), t + "\n", "utf8");
  console.log(`→ ${pasta}\nagora: node scripts/precos-vendas.mjs ${pasta} --prefixo ${lista.prefixo}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  roda(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
