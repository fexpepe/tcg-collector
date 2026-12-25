// O retrato do site pro /admin: data/admin-catalogo.generated.json.
//
// Responde o que o banco não sabe, porque não é sobre visita: quantas cartas cada
// jogo tem, em quantas falta a imagem ou o preço, em que sets, e QUANDO o preço de
// cada jogo mudou pela última vez. O painel lê um arquivo pronto (uns 30 KB) em
// vez de baixar 56 catálogos no navegador.
//
// Roda em TODO deploy, por último entre os passos que mexem no catálogo (depois do
// split-pricing e do build-set-trends): no build rápido o catálogo vem do cache e o
// retrato sai igual. Falha aqui não derruba o site — a tela avisa que o arquivo não
// veio — por isso o passo do deploy tem "|| echo".
//
// É público como o resto de data/: só entra o que o próprio site já mostra
// (contagem de cartas, sets e datas), nunca número de visita.
//
// Uso: node scripts/build-admin-catalogo.mjs
import { readFile, readdir, writeFile } from "node:fs/promises";
import { JOGOS_URL } from "../functions/_lib/jogos.js";
import { resumoDoJogo, montaRetrato } from "./lib/admin-catalogo.mjs";

const RAIZ = new URL("../", import.meta.url);
const SAIDA = new URL("data/admin-catalogo.generated.json", RAIZ);

const leGlobal = (texto) => JSON.parse(texto.slice(texto.indexOf("=") + 1).trim().replace(/;\s*$/, ""));
const le = (caminho) => readFile(new URL(caminho, RAIZ), "utf8");
async function primeiro(caminhos, abre) {
  for (const c of caminhos) try { return abre(await le(c)); } catch { /* o próximo */ }
  return null;
}

// Os sets do jogo com as cartas: pelo manifest e os chunks (o que o deploy tem) ou
// pelo que o repositório versiona: o cards.js inteiro ou, no Pokémon, no Magic e no
// Yu-Gi-Oh!, só os chunks.
async function setsDoJogo(dir) {
  const manifest = await primeiro([`${dir}manifest.generated.js`], leGlobal);
  if (manifest && Array.isArray(manifest.sets)) {
    const sets = [];
    for (const s of manifest.sets) {
      if (!s || !s.file) continue;
      const cartas = await primeiro([s.file], JSON.parse);
      if (Array.isArray(cartas)) sets.push({ id: s.id, nome: s.name, idioma: s.language, release: s.release || "", cartas });
    }
    if (sets.length) return sets;
  }
  let cards = await primeiro([`${dir}cards.js`], leGlobal);
  const chunks = (await readdir(new URL(`${dir}sets/`, RAIZ), { recursive: true }).catch(() => [])).filter((f) => f.endsWith(".json"));
  if (chunks.length) {
    cards = [];
    for (const f of chunks) cards.push(...(await primeiro([`${dir}sets/${f.replace(/\\/g, "/")}`], JSON.parse) || []));
  }
  if (!Array.isArray(cards)) return [];
  const por = new Map();
  for (const c of cards) {
    if (!c || !c.setId) continue;
    const k = `${c.setId}|${c.language || ""}`;
    if (!por.has(k)) por.set(k, { id: c.setId, nome: c.set, idioma: c.language || "", release: c.setReleaseDate || "", cartas: [] });
    por.get(k).cartas.push(c);
  }
  return [...por.values()];
}

const jogos = [...new Set(JOGOS_URL.map((j) => j.game))];
const partes = [];
for (const jogo of jogos) {
  const dir = jogo === "pokemon" ? "data/" : `data/${jogo}/`;
  const sets = await setsDoJogo(dir);
  if (!sets.length) { console.warn(`  aviso: ${jogo} sem catálogo neste build`); continue; }
  const pricing = await primeiro([`${dir}pricing.generated.js`, `${dir}pricing.js`], leGlobal);
  const hist = await primeiro([`${dir}price-history.generated.json`], JSON.parse);
  partes.push(resumoDoJogo({ linhas: JOGOS_URL.filter((j) => j.game === jogo), sets, pricing, hist }));
}
if (!partes.length) { console.error("build-admin-catalogo: nenhum catálogo encontrado."); process.exit(1); }

const retrato = montaRetrato(partes, {
  geradoEm: new Date().toISOString(),
  commit: (process.env.GITHUB_SHA || "").slice(0, 8),
  completo: process.env.RODA_SYNC === "true"
});
await writeFile(SAIDA, JSON.stringify(retrato), "utf8");
const t = retrato.total;
console.log(`build-admin-catalogo: ${t.jogos} jogos, ${t.cartas} cartas, ${t.semImagem} sem imagem, ${t.comPreco} com preço (${Math.round(JSON.stringify(retrato).length / 1024)} KB)`);
