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
// vendedor. Comparado o preço (4.378 vendas dadas pela foto contra as que têm o
// código), a dispersão é a mesma; os absurdos eram lotes disfarçados, e saem
// por três portas: título sem o nome do personagem, título com o de outro
// personagem também, e preço 5 vezes acima (ou 8 abaixo) das vendas com código.
// Jogo em que a foto erra mais pede corte maior, no perfil (S.corteFoto).
export const FOTO = { folga: 0.08, nota: 0.45, desmente: 0.2, notaDesmente: 0.6 };

// A foto é de uma linha irmã (fotos.mjs --irmas)? Medido em 1.632 vendas do
// Dragon Ball que a foto não confirmou: as 19 que eram Super Battle ou Visual
// Adventure ficaram com nota de 0,51 a 0,95, e de 0,15 a 0,62 acima da melhor
// carta do 本弾. As outras são fotos ruins, com as duas notas baixas e juntas.
export const deOutraLinha = (foto) => !!(foto && foto.irma && foto.irma.nota >= 0.5 && foto.irma.folga >= 0.15 && foto.irma.nota - foto.nota >= 0.15);

// O título fala do personagem da carta, e só dele? "うずまきナルト うちはサスケ" é
// quase sempre um lote com uma carta só na foto. Sem personagem nenhum ("NARUTO
// データカードダス"), não há o que confira a foto.
function soEstePersonagem(S, titulo, c) {
  const casa = (a, b) => a.includes(b) || b.includes(a);
  const meus = S.personagensDo(c.jp), dele = S.personagensDo(titulo);
  return dele.length > 0 && dele.every((d) => meus.some((m) => casa(m, d)));
}
// Personagens citados num texto: os nomes da própria lista. O perfil do jogo
// pode trocar por uma versão que conhece os apelidos (nrtdc, nrtcg).
function personagensDaLista(S) {
  const limpo = (x) => S.N(x || "").replace(/\(.*$/, "").trim();
  const nomes = [...new Set(S.cards.map((x) => limpo(x.jp)))].filter((n) => n.length > 1 && !/[&・]|VS/.test(n));
  return (texto) => {
    const t = S.N(texto || ""), achados = nomes.filter((n) => t.includes(n));
    return achados.filter((a) => !achados.some((b) => b !== a && b.includes(a)));
  };
}

// O que a foto decide sobre uma venda: { titulo } pra classificar (o do anúncio,
// ou com a carta que a foto mostrou escrita na frente), ou { fora } quando ela
// desmente o código do título.
export function leituraDaFoto(N, S, v, foto) {
  const porChave = S.porChave || (S.porChave = new Map(S.cards.map((c) => [c.k, c])));
  const c = foto && porChave.get(foto.k), corte = { ...FOTO, ...S.corteFoto };
  const segura = foto && foto.nota >= corte.nota && foto.folga >= corte.folga;
  if (deOutraLinha(foto)) return { fora: "foto-desmente" };
  // A foto mostra, com folga, uma carta do jogo que não está na lista: "忍-1
  // うずまきナルト" era o redesenho de 2004 entrando como a 忍-1 do Vol. 1.
  if (foto && !foto.k && foto.folga >= corte.desmente && foto.nota >= corte.notaDesmente && S.temCodigo(v.t)) return { fora: "foto-desmente" };
  if (!c) return { titulo: v.t };
  const cortado = N.cortadoNoNumero(v.t);
  const titulo = cortado ? v.t.replace(/\S*[0-9０-９]{1,2}$/, "") : v.t;
  // Mesma arte em cartas de números diferentes: a foto não separa.
  const outras = (foto.mesma || []).map((k) => porChave.get(k)).filter((x) => x && S.pad(x.n) + S.serie(x) !== S.pad(c.n) + S.serie(c));
  if (S.temCodigo(titulo)) {
    const doTitulo = S.cartasDo(titulo);
    const outra = doTitulo.length && !doTitulo.some((x) => x.k === c.k || (foto.mesma || []).includes(x.k));
    // O título traz o nome da carta da foto com o número de outra ("決着の時
    // 忍-267": a foto é a 作-267, que se chama assim): o número está errado.
    const nome = (x) => S.N(x || "").replace(/[\s・･]/g, "").replace(/\(.*$/, "");
    if (outra && segura && nome(c.jp).length > 2 && nome(titulo).includes(nome(c.jp)) && !doTitulo.some((x) => nome(titulo).includes(nome(x.jp)))) return { fora: "foto-desmente" };
    if (outra) return foto.folga >= corte.desmente && foto.nota >= corte.notaDesmente ? { fora: "foto-desmente" } : { titulo: v.t };
    // O título diz o número e não o set (dbc, "No.12 ピッコロ"): se a foto mostra
    // a carta desse número, o set é o dela.
    const falta = S.classifica(v.t, c).w === "sem-contexto" && S.fotoServe(c, v.t) && !outras.length && segura;
    return falta ? { titulo: S.escreve(c) + " " + v.t, porFoto: true } : { titulo: v.t };
  }
  if (!S.fotoServe(c, titulo) || outras.length || !segura) return { titulo: v.t };
  if (N.cortadaNaNota(v.t)) return { titulo: v.t };
  if (S.citaOutra(titulo, c) || (!soEstePersonagem(S, titulo, c) && !S.citaACarta(titulo, c))) return { titulo: v.t };
  return { titulo: S.escreve(c) + " " + titulo, porFoto: true };
}

// O perfil do jogo com o que a leitura da foto precisa.
export function preparaColeta(N, lista) {
  const S = N.criaColeta(lista.cartas, lista.perfil);
  // A que set a carta pertence, quando o número sozinho não diz (dbc).
  S.serie ||= () => "";
  // Carta que a foto não pode decidir sozinha (reedição de mesma arte).
  S.fotoServe ||= () => true;
  S.personagensDo ||= personagensDaLista(S);
  // O título diz o nome da carta por inteiro, e nenhum outro; ou diz o de outra
  // carta também (nrtcg).
  S.citaACarta ||= () => false;
  S.citaOutra ||= () => false;
  return S;
}

// As leituras da foto de uma pasta: { id → { k, nota, folga, …, irma } }.
export async function leFotos(bruto) {
  const le = async (f) => leJsonl(await readFile(path.join(bruto, f), "utf8").catch(() => ""));
  const fotos = new Map((await le("fotos.jsonl")).map((f) => [f.id, f]));
  for (const x of await le("irmas.jsonl")) if (fotos.has(x.id)) fotos.get(x.id).irma = x;
  return fotos;
}

// { loja: [venda, …] } → { S, dbs, textos: { loja: "linha\nlinha" } }
export function exportaVarredura(N, lista, lojas, agora, { jpy = N.JPY, fotos = new Map() } = {}) {
  const S = preparaColeta(N, lista);
  const dbs = {}, conta = { porFoto: 0, "foto-desmente": 0, "foto-preco": 0 };
  // Quanto a carta vale nas vendas que dizem o código, pra pesar as da foto.
  const comCodigo = new Map();
  if (fotos.size) for (const v of Object.values(lojas).flat()) for (const c of S.cartasDo(v.t)) {
    if (S.classifica(v.t, c).b === "r") comCodigo.set(c.k, [...(comCodigo.get(c.k) || []), v.jpy]);
  }
  const estranho = (k, jpyVenda) => {
    const a = (comCodigo.get(k) || []).sort((x, y) => x - y), meio = a[a.length >> 1];
    return a.length >= 3 && (jpyVenda > meio * 5 || jpyVenda < meio / 8);
  };
  for (const [loja, vendas] of Object.entries(lojas)) {
    const linhas = [];
    for (const v of vendas) {
      const f = leituraDaFoto(N, S, v, fotos.get(v.id));
      if (f.fora) { conta[f.fora]++; continue; }
      if (f.porFoto && estranho(fotos.get(v.id).k, v.jpy)) { conta["foto-preco"]++; continue; }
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
  const fotos = await leFotos(bruto);
  const { S, dbs, textos, conta } = exportaVarredura(N, lista, lojas, agora, { jpy: +iene || undefined, fotos });
  if (fotos.size) console.log(`${fotos.size} fotos lidas: ${conta.porFoto} vendas sem número ganharam a carta pela foto, ${conta["foto-desmente"]} saíram porque a foto mostra outra carta, ${conta["foto-preco"]} pelo preço fora da curva`);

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
