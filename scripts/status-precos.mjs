// Registro de quando o preço de cada jogo foi atualizado pela última vez
// (2026-12-25, pedido do Fernando): data/status-precos.json, que o /admin lê
// (tela de coletas do vintage), e docs/PRECOS.md, a mesma coisa pra ler no
// repositório.
//
// MODERNOS (e os vintage que a TCGCSV cobre, como o World of Warcraft): o
// build completo busca os preços todo dia. O que falha em silêncio é a fonte
// cair e o build seguir com o preço de ontem: ele termina verde e a tela não
// diz nada. Por isso o registro guarda DUAS datas:
//   build = o último build completo que passou por aqui;
//   preco = o último dia em que algum preço do jogo MUDOU.
// Num jogo vivo os preços mudam todo dia (de outubro a dezembro de 2026, o
// maior intervalo com o build rodando foi de 4 dias, no menor deles). `preco`
// parado com `build` andando é a fonte caída; os dois parados, o build.
//
// VINTAGE por vendas reais: sai das coletas versionadas (scripts/precos-vendas
// .mjs). Pra cada jogo: quantas cartas têm preço, quantas já foram procuradas
// e quando, e de que dia é a última venda de cada preço.
//
// Uso:
//   node scripts/status-precos.mjs               só o vintage (offline)
//   node scripts/status-precos.mjs --modernos    build completo: relê também os
//                                                modernos dos arquivos gerados
//   node scripts/status-precos.mjs --producao    os modernos pelo que está no ar
//                                                (à mão, sem fazer build)
// Os modernos que não puderem ser lidos ficam como estavam.
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JOGOS_URL } from "../functions/_lib/jogos.js";
import { setValueBuckets } from "./lib/sync-common.mjs";
import { lePrecosVendas } from "./lib/precos-vendas.mjs";
import { juntaColetas, leColetas } from "./precos-vendas.mjs";

const RAIZ = new URL("../", import.meta.url);
const JSON_ARQ = new URL("data/status-precos.json", RAIZ);
const MD_ARQ = new URL("docs/PRECOS.md", RAIZ);
const SITE = "https://sleevu.app/";
const dirDe = (game) => (game === "pokemon" ? "data/" : `data/${game}/`);

const doGlobal = (texto) => JSON.parse(texto.slice(texto.indexOf("=") + 1).trim().replace(/;\s*$/, ""));
const temPreco = (p) => !!p && (p.u > 0 || p.uf > 0 || p.e > 0 || !!(p.b && p.b.md > 0));

// ── MODERNOS ────────────────────────────────────────────────────────────────
// Último dia em que o preço de alguma carta mudou, e em quantas, pelo
// histórico diário ({ d: [dias], c: { id: { p: [preços] } } }).
export function ultimaMudanca(hist) {
  const dias = (hist && hist.d) || [], series = Object.values((hist && hist.c) || {});
  for (let i = dias.length - 1; i > 0; i--) {
    let n = 0;
    for (const { p } of series) if (p[i] != null && p[i - 1] != null && p[i] !== p[i - 1]) n++;
    if (n) return { preco: dias[i], mudaram: n };
  }
  return null;
}

// Jogo sem histórico (Duel Masters): a digital da tabela de preços. Mudou em
// relação ao registro anterior = preço novo hoje.
export function digital(pricing) {
  const linhas = Object.keys(pricing).filter((id) => temPreco(pricing[id])).sort().map((id) => id + JSON.stringify(pricing[id]));
  return linhas.length ? createHash("sha1").update(linhas.join("\n")).digest("hex").slice(0, 10) : "";
}

async function statusModerno(game, le, antes, hoje) {
  const dir = dirDe(game);
  const manifest = doGlobal(await le(`${dir}manifest.generated.js`));
  const pricing = doGlobal(await le(`${dir}pricing.generated.js`)) || {};
  // O manifest do One Piece traz também o Carddass e o Card Game de 2002, que
  // são vintage e têm a linha deles na outra tabela.
  const daLinha = JOGOS_URL.filter((j) => j.game === game && j.linha).flatMap((j) => j.prefixos);
  const moderno = (id) => !daLinha.some((p) => String(id).startsWith(p));
  const sets = (manifest.sets || []).filter((x) => moderno(x.id));
  const cartas = sets.reduce((s, x) => s + (Number(x.count) || 0), 0);
  // `vn` = cartas do set sem preço. No ar ele já vem no manifest; no build,
  // este passo roda antes do enrich-manifest, então a conta sai dos chunks.
  let sem = 0;
  for (const s of sets) {
    if (le.noAr) { sem += Number(s.vn) || 0; continue; }
    if (s.file) sem += setValueBuckets(JSON.parse(await le(s.file)), pricing).vn || 0;
  }
  const algum = Object.keys(pricing).some((id) => moderno(id) && temPreco(pricing[id]));
  const st = { cartas, comPreco: algum ? cartas - sem : 0 };
  if (!algum) return st;                       // jogo sem fonte de preço
  let hist = null;
  try { hist = JSON.parse(await le(`${dir}price-history.generated.json`)); } catch { /* jogo sem histórico */ }
  if (hist && hist.d && hist.d.length) {
    st.build = hist.d[hist.d.length - 1];
    hist.c = Object.fromEntries(Object.entries(hist.c).filter(([id]) => moderno(id)));
    Object.assign(st, ultimaMudanca(hist) || (antes && antes.preco ? { preco: antes.preco } : {}));
  } else {
    st.build = le.noAr ? String(manifest.generatedAt || "").slice(0, 10) || hoje : hoje;
    st.digital = digital(pricing);
    st.preco = antes && antes.digital === st.digital ? antes.preco : st.build;
  }
  return st;
}

// ── VINTAGE ─────────────────────────────────────────────────────────────────
// De que linha do jogo é o set: a do prefixo, ou o jogo principal.
export function entradaDoSet(game, setId) {
  const doJogo = JOGOS_URL.filter((j) => j.game === game);
  return doJogo.find((j) => j.linha && j.prefixos.some((p) => String(setId).startsWith(p))) || doJogo.find((j) => !j.linha) || null;
}
const soma = (o, k) => { o[k] = (o[k] || 0) + 1; };
const emOrdem = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));

// `cards` e `pricing` são os da linha; `vendas` = precos-vendas.json (cartas);
// `procurada(id)` = dia da última coleta que procurou a carta, ou undefined.
export function statusVintage(cards, pricing, vendas, procurada) {
  const st = { cartas: cards.length, comPreco: 0, umaVenda: 0, procuradas: {}, vendas: {} };
  const sets = new Map();
  for (const c of cards) {
    const s = sets.get(c.setId) || sets.set(c.setId, { n: c.set || c.setId, t: 0, p: 0, d: "" }).get(c.setId);
    s.t++;
    const quando = procurada(c.id);
    if (quando) { soma(st.procuradas, quando); if (quando > s.d) s.d = quando; }
    if (!temPreco(pricing[c.id])) continue;
    st.comPreco++; s.p++;
    const v = vendas[c.id];
    if (!v) continue;
    soma(st.vendas, v.ul);
    if ((v.nu || 0) + (v.nj || 0) === 1) st.umaVenda++;
  }
  st.procuradas = emOrdem(st.procuradas);
  st.vendas = emOrdem(st.vendas);
  // [id, nome, cartas, com preço, última coleta]
  st.sets = [...sets].map(([id, s]) => [id, s.n, s.t, s.p, s.d]);
  return st;
}

async function leTudoDoVintage() {
  const { cartas: vendas } = await lePrecosVendas();
  const juntas = juntaColetas(await leColetas());
  const procurada = (id) => juntas.get(id)?.data;
  const out = {};
  const jogos = [...new Set(JOGOS_URL.filter((j) => j.vintage).map((j) => j.game))];
  for (const game of jogos) {
    const cards = doGlobal(await readFile(new URL(`${dirDe(game)}cards.js`, RAIZ), "utf8"));
    const pricing = doGlobal(await readFile(new URL(`${dirDe(game)}pricing.js`, RAIZ), "utf8"));
    const porLinha = new Map();
    for (const c of cards) {
      const j = entradaDoSet(game, c.setId);
      if (!j || !j.vintage) continue;
      (porLinha.get(j) || porLinha.set(j, []).get(j)).push(c);
    }
    for (const [j, cs] of porLinha) out[j.url] = { nome: j.nome, game, linha: j.linha || "", ...statusVintage(cs, pricing, vendas, procurada) };
  }
  return out;
}

// ── SAÍDA ───────────────────────────────────────────────────────────────────
// Uma linha por jogo: o diff do snapshot diário mostra o jogo que mudou, e o
// moderno (que o build mexe) não encosta no vintage (que a coleta mexe).
export function escreveJson(status) {
  const bloco = (o) => Object.entries(o).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n");
  return `{\n "_sobre": ${JSON.stringify(SOBRE)},\n "modernos": {\n${bloco(status.modernos)}\n },\n "vintage": {\n${bloco(status.vintage)}\n }\n}\n`;
}
const SOBRE = "Última atualização de preço de cada jogo. Gerado por scripts/status-precos.mjs (não editar à mão); a leitura está em docs/PRECOS.md e no /admin, em Preços.";

const br = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");
const mil = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ".");
const pct = (a, b) => (b ? `${Math.floor((a / b) * 100)}%` : "—");

export function escreveMd(modelo, status) {
  const linhasM = Object.values(status.modernos).filter((m) => m.comPreco).sort((a, b) => (a.preco || "").localeCompare(b.preco || "") || b.cartas - a.cartas)
    .map((m) => `| ${m.nome} | ${br(m.preco)} | ${br(m.build)} | ${mil(m.comPreco)} de ${mil(m.cartas)} (${pct(m.comPreco, m.cartas)}) |`);
  const semFonte = Object.values(status.modernos).filter((m) => !m.comPreco).map((m) => m.nome);
  const linhasV = Object.values(status.vintage).sort((a, b) => a.comPreco / a.cartas - b.comPreco / b.cartas || b.cartas - a.cartas).map((v) => {
    const dias = Object.keys(v.procuradas), meses = Object.keys(v.vendas).map((d) => d.slice(0, 7));
    const procuradas = Object.values(v.procuradas).reduce((s, n) => s + n, 0);
    return `| ${v.nome} | ${mil(v.comPreco)} de ${mil(v.cartas)} (${pct(v.comPreco, v.cartas)}) | ${v.build ? "todo dia (TCGplayer)" : procuradas ? mil(procuradas) : "nunca"} | ${v.build ? br(v.preco) : br(dias[dias.length - 1])} | ${meses.length ? `${meses[0].split("-").reverse().join("/")} a ${meses[meses.length - 1].split("-").reverse().join("/")}` : "—"} |`;
  });
  const troca = (md, marca, corpo) => md.replace(new RegExp(`(<!-- ${marca} -->)[\\s\\S]*?(<!-- /${marca} -->)`), (_, a, b) => `${a}\n${corpo}\n${b}`);
  let md = troca(modelo, "MODERNOS", ["| Jogo | Preço mudou em | Último build completo | Cartas com preço |", "| --- | --- | --- | --- |", ...linhasM, ...(semFonte.length ? ["", `Sem fonte de preço: ${semFonte.join(", ")}.`] : [])].join("\n"));
  md = troca(md, "VINTAGE", ["| Jogo | Cartas com preço | Cartas já procuradas | Última atualização | Vendas de |", "| --- | --- | --- | --- | --- |", ...linhasV].join("\n"));
  return md;
}

async function principal() {
  const noAr = process.argv.includes("--producao"), noBuild = process.argv.includes("--modernos");
  const hoje = new Date().toISOString().slice(0, 10);
  let antes = { modernos: {}, vintage: {} };
  try { antes = JSON.parse(await readFile(JSON_ARQ, "utf8")); } catch { /* 1ª vez */ }
  const le = noAr
    ? Object.assign(async (p) => { const r = await fetch(SITE + p); if (!r.ok) throw new Error(`HTTP ${r.status} em ${p}`); return r.text(); }, { noAr: true })
    : (p) => readFile(new URL(p, RAIZ), "utf8");

  const vintage = await leTudoDoVintage();
  // Vintage com preço da TCGCSV: as datas são as do build, como nos modernos.
  const doBuild = (j, st) => ({ build: st.build, preco: st.preco, ...(st.mudaram ? { mudaram: st.mudaram } : {}) });
  const modernos = {};
  for (const j of JOGOS_URL) {
    const velho = (j.vintage ? antes.vintage : antes.modernos)[j.url];
    if (j.vintage) {
      const v = vintage[j.url];
      const porFora = v && v.comPreco > Object.values(v.vendas).reduce((s, n) => s + n, 0);
      if (!porFora) continue;
      if (velho && velho.build) Object.assign(v, doBuild(j, velho));
      if (!noAr && !noBuild) continue;
    } else if (velho) modernos[j.url] = velho;
    if (!noAr && !noBuild) continue;
    try {
      const st = await statusModerno(j.game, le, velho, hoje);
      if (j.vintage) Object.assign(vintage[j.url], doBuild(j, st));
      else modernos[j.url] = { nome: j.nome, game: j.game, ...st };
    } catch (e) { console.warn(`status-precos: ${j.nome} não foi lido (${e.message}); fica o registro anterior`); }
  }
  const status = { modernos, vintage };
  await writeFile(JSON_ARQ, escreveJson(status), "utf8");
  await writeFile(MD_ARQ, escreveMd((await readFile(MD_ARQ, "utf8")).replace(/\r\n/g, "\n"), status), "utf8");
  const v = Object.values(vintage);
  console.log(`status-precos: ${Object.keys(modernos).length} modernos, ${v.length} vintage (${v.filter((x) => x.comPreco).length} com preço) → data/status-precos.json e docs/PRECOS.md`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await principal();
