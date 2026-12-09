// Passo do deploy (build completo, depois de TODOS os syncs e antes do lint):
// imagem não regride. A regra e o porquê (as Mew RGB do 30th, 09/12/2026)
// estão em scripts/lib/imagem-nao-regride.mjs.
//
// Compara o catálogo recém-gerado com o PUBLICADO (o HEAD: o build commita o
// catálogo validado a cada noite), só nos arquivos que mudaram:
//   · carta publicada cuja imagem mudou: a URL nova só entra se responder; se
//     não, volta a publicada (que existe na origem ou no R2), no arquivo
//     versionado E nos chunks gerados do jogo (data/<jogo>/sets/);
//   · carta nova: a imagem é conferida na entrada.
// O que a guarda segurou e o set que chegou sem foto viram ISSUE no GitHub
// (uma aberta por vez, achado novo vira comentário, achado já citado não
// repete — o mesmo esquema do report-provisional-ids.mjs). Sem GITHUB_TOKEN
// (local) ou com a API fora, fica o ::warning:: no resumo do run.
//
//   node scripts/imagem-nao-regride.mjs            # no deploy
//   node scripts/imagem-nao-regride.mjs --dry-run  # confere e imprime; não grava nem avisa
import { readFile, writeFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  ehArquivoDeCatalogo, jogoDoArquivo, cartasDoArquivo, mudancasDeImagem,
  decideTrocas, confereNovas, restauraNasCartas, estadoHttp, consultaDoEspelho
} from "./lib/imagem-nao-regride.mjs";
import { lerCatalogo } from "./lib/logos-set.mjs";

const ROOT = new URL("../", import.meta.url);
const DRY = process.argv.includes("--dry-run");
const TITULO = "Imagens: o catálogo recebeu URL de imagem que não existe";
const git = (args) => execFileSync("git", ["-c", "core.quotepath=off", ...args], { cwd: fileURLToPath(ROOT), encoding: "utf8", maxBuffer: 1024 * 1024 * 1024 });
const linhas = (s) => s.split("\n").map((x) => x.trim()).filter(Boolean);

// ── O que mudou desde o publicado ───────────────────────────────────────────
// data/cards.js do Pokémon é a amostra de 13 cartas do modo dev: fica de fora.
const doCatalogo = (f) => ehArquivoDeCatalogo(f) && f !== "data/cards.js";
let mudados, novosArquivos;
try {
  mudados = linhas(git(["diff", "--name-only", "HEAD", "--", "data"])).filter(doCatalogo);
  // Set novo do Pokémon/Magic/YGO é chunk NOVO (fora do índice do git).
  novosArquivos = linhas(git(["ls-files", "--others", "--exclude-standard", "--", "data"])).filter(doCatalogo);
} catch {
  console.log("imagem-nao-regride: sem git (ou sem HEAD) — nada a conferir");
  process.exit(0);
}
if (!mudados.length && !novosArquivos.length) {
  console.log("imagem-nao-regride: nenhum arquivo de catálogo mudou");
  process.exit(0);
}

const porJogo = new Map();   // jogo -> { antes: Map(id -> carta), depois: Map(id -> carta) }
const doJogo = (j) => { if (!porJogo.has(j)) porJogo.set(j, { antes: new Map(), depois: new Map() }); return porJogo.get(j); };
for (const f of mudados) {
  const m = doJogo(jogoDoArquivo(f));
  try { for (const c of cartasDoArquivo(f, git(["show", `HEAD:${f}`]))) if (c && c.id) m.antes.set(c.id, c); }
  catch { /* arquivo que não estava no HEAD */ }
  try { for (const c of cartasDoArquivo(f, await readFile(new URL(f, ROOT), "utf8"))) if (c && c.id) m.depois.set(c.id, c); }
  catch { /* arquivo apagado: as cartas dele não têm imagem nova a conferir */ }
}
for (const f of novosArquivos) {
  const m = doJogo(jogoDoArquivo(f));
  try { for (const c of cartasDoArquivo(f, await readFile(new URL(f, ROOT), "utf8"))) if (c && c.id) m.depois.set(c.id, c); }
  catch { /* chunk ilegível: o lint reclama dele */ }
}

// ── Conferência ─────────────────────────────────────────────────────────────
// Uma resposta por URL na rodada (a imagem EN serve várias cartas localizadas).
// URL relativa é arquivo do próprio repo (/assets/cards/..., data/onepiece/...).
const respostas = new Map();
const estado = (url) => {
  if (!respostas.has(url)) {
    respostas.set(url, url.includes("://") ? estadoHttp(url) : Promise.resolve((() => {
      try { return existsSync(new URL(decodeURIComponent(url.replace(/^\//, "").split(/[?#]/)[0]), ROOT)) ? "ok" : "falta"; }
      catch { return "erro"; }
    })()));
  }
  return respostas.get(url);
};
const noEspelho = consultaDoEspelho();

const relatorio = { jogos: {} };
const avisos = [];   // { chave, linha } pra issue
for (const [jogo, { antes, depois }] of porJogo) {
  const { trocas, novas } = mudancasDeImagem(antes, depois);
  if (!trocas.length && !novas.length) continue;
  const d = await decideTrocas(trocas, { estado, noEspelho });
  const n = await confereNovas(novas, { estado });

  // Remendo: o arquivo versionado e os chunks gerados do jogo.
  let remendadas = 0;
  if (d.restaurar.length) {
    const porId = new Map(d.restaurar.map((t) => [t.id, t]));
    for (const f of await arquivosDoJogo(jogo)) {
      try { remendadas += await remenda(f, porId); }
      catch (e) { console.warn(`imagem-nao-regride: ${f} não remendado (${e.message})`); }
    }
  }

  const r = relatorio.jogos[jogo] = {
    trocas: trocas.length, aceitas: d.aceitas.length, restauradas: d.restaurar.length, remendadas,
    semReserva: d.semReserva.length, naoConferidas: d.naoConferidas.length, emMassa: d.emMassa,
    novas: novas.length, novasConferidas: n.conferidas, novasPorAmostra: n.porAmostra,
    novasQuebradas: n.quebradas.length, novasSemResposta: n.semResposta,
    restauradasLista: d.restaurar.map(({ id, velha, nova, motivo }) => ({ id, velha, nova, motivo })),
    novasQuebradasLista: n.quebradas.map(({ id, nova }) => ({ id, nova }))
  };
  console.log(`  ${jogo}: ${r.trocas} imagem(ns) trocada(s) — ${r.aceitas} aceita(s), ${r.restauradas} mantida(s) a publicada (${remendadas} carta(s) remendada(s) nos arquivos)` +
    `${r.semReserva ? `, ${r.semReserva} sem imagem antes e depois` : ""}${r.naoConferidas ? `, ${r.naoConferidas} sem resposta (fica a nova)` : ""}` +
    `${d.emMassa ? ` · EM MASSA: amostra de ${d.emMassa.conferidas}, ${d.emMassa.ruins} ruim(ns)${d.emMassa.restaurou ? " — o jogo inteiro ficou com as publicadas" : " — aceitas"}` : ""}` +
    ` · ${r.novas} carta(s) nova(s) com imagem, ${r.novasConferidas} conferida(s)${n.porAmostra ? " (amostra)" : ""}, ${r.novasQuebradas} com URL que não existe`);

  // Issue: o que a guarda segurou (404 de verdade, não rede) e set que chegou
  // sem foto. Agrupado por set: é como se cura (e evita 300 linhas por set).
  const porSet = (lista) => { const m = new Map(); for (const x of lista) { const k = x.setId || "?"; if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
  const ex = (lista, f) => lista.slice(0, 3).map(f).join("; ") + (lista.length > 3 ? `; +${lista.length - 3}` : "");
  if (d.emMassa && d.emMassa.restaurou) {
    avisos.push({ chave: `massa:${jogo}:${new Date().toISOString().slice(0, 10)}`, linha: `**${jogo}**: ${trocas.length} imagens trocadas de uma vez e ${d.emMassa.ruins} de ${d.emMassa.conferidas} da amostra não respondem — o jogo inteiro ficou com as imagens publicadas. Conferir o sync (mudou o padrão da URL?).` });
  }
  for (const [setId, lista] of porSet(d.restaurar.filter((t) => t.motivo === "falta"))) {
    avisos.push({ chave: `mantida:${jogo}/${setId}`, linha: `**${jogo}** · ${lista[0].set || setId}: ${lista.length} imagem(ns) mantida(s) — a fonte trocou por URL que não existe. ${ex(lista, (t) => `\`${t.id}\`: ${t.nova || "(vazia)"}`)}` });
  }
  for (const [setId, lista] of porSet(n.quebradas)) {
    avisos.push({ chave: `sem-imagem:${jogo}/${setId}`, linha: `**${jogo}** · ${lista[0].set || setId}: ${lista.length} carta(s) nova(s) com imagem que não existe${n.porAmostra ? " (na amostra conferida)" : ""}. ${ex(lista, (x) => `\`${x.id}\``)}` });
  }
}

if (!Object.keys(relatorio.jogos).length) {
  console.log("imagem-nao-regride: nenhuma imagem trocada nem carta nova com imagem");
  process.exit(0);
}
if (!DRY) await writeFile(new URL("data/imagem-nao-regride.generated.json", ROOT), JSON.stringify(relatorio, null, 1) + "\n", "utf8");
await avisa(avisos);

// ── Arquivos ────────────────────────────────────────────────────────────────
// Todo arquivo de catálogo do jogo: o cards.js e os chunks (data/<jogo>/sets/,
// com uma subpasta por idioma no Pokémon, que mora em data/sets/).
async function arquivosDoJogo(jogo) {
  const dir = jogo === "pokemon" ? "data/" : `data/${jogo}/`;
  const out = [];
  if (jogo !== "pokemon" && existsSync(new URL(`${dir}cards.js`, ROOT))) out.push(`${dir}cards.js`);
  let entradas = [];
  try { entradas = await readdir(new URL(`${dir}sets/`, ROOT), { withFileTypes: true }); } catch { return out; }
  for (const e of entradas) {
    if (e.isDirectory()) {
      try { for (const f of await readdir(new URL(`${dir}sets/${e.name}/`, ROOT))) if (f.endsWith(".json")) out.push(`${dir}sets/${e.name}/${f}`); }
      catch { /* subpasta ilegível */ }
    } else if (e.name.endsWith(".json")) out.push(`${dir}sets/${e.name}`);
  }
  return out;
}

// Regrava só se a ida e volta do JSON for idêntica (é o formato dos escritores:
// writeGameCatalog e merge-catalogs); arquivo fora dele não é tocado. Arquivo
// sem nenhuma das cartas nem é lido como JSON (o Pokémon tem milhares).
async function remenda(f, porId) {
  const url = new URL(f, ROOT);
  const texto = await readFile(url, "utf8");
  let tem = false;
  for (const id of porId.keys()) if (texto.includes(`"id":${JSON.stringify(id)}`)) { tem = true; break; }
  if (!tem) return 0;
  let cartas, monta;
  if (f.endsWith("cards.js")) {
    const { cards, fim } = lerCatalogo(texto);
    cartas = cards;
    monta = () => `window.TCG_CARDS = ${JSON.stringify(cartas)}${fim}`;
  } else {
    const fim = texto.endsWith("\n") ? "\n" : "";
    cartas = JSON.parse(texto);
    if (!Array.isArray(cartas) || JSON.stringify(cartas) + fim !== texto) throw new Error("chunk fora do JSON compacto do escritor");
    monta = () => JSON.stringify(cartas) + fim;
  }
  const n = restauraNasCartas(cartas, porId);
  if (n && !DRY) await writeFile(url, monta(), "utf8");
  return n;
}

// ── Aviso ───────────────────────────────────────────────────────────────────
async function avisa(itens) {
  if (!itens.length) return;
  const linha = (i) => `- \`${i.chave}\` ${i.linha}`;
  const RODAPE = "\n\nO que fazer: **mantida** = nada; a imagem que já estava no ar ficou, e quando a fonte publicar o arquivo a URL nova entra sozinha. **Sem imagem** = set que chegou com foto quebrada: curadoria (Suruga-ya primeiro). **Em massa** = conferir o sync do jogo. Regra em `scripts/lib/imagem-nao-regride.mjs`.";
  const aviso = (texto) => console.log(`::warning title=${TITULO}::${texto.replace(/\n/g, "%0A")}`);
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (DRY || !token || !repo) {
    const corpo = itens.map(linha).join("\n");
    if (DRY) console.log("\n" + corpo + RODAPE); else aviso(corpo);
    return;
  }
  const api = async (caminho, init = {}) => {
    const r = await fetch(`https://api.github.com/repos/${repo}${caminho}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "content-type": "application/json", ...(init.headers || {}) }
    });
    if (!r.ok) throw new Error(`${init.method || "GET"} ${caminho}: HTTP ${r.status}`);
    return r.json();
  };
  try {
    const abertas = await api(`/issues?state=open&per_page=100`);
    const issue = abertas.find((i) => !i.pull_request && i.title === TITULO);
    if (!issue) {
      const criada = await api(`/issues`, { method: "POST", body: JSON.stringify({
        title: TITULO,
        body: `O build conferiu as imagens que mudaram no catálogo e as das cartas novas.\n\n${itens.map(linha).join("\n")}${RODAPE}`
      }) });
      console.log(`imagem-nao-regride: issue aberta — ${criada.html_url}`);
      return;
    }
    const comentarios = await api(`/issues/${issue.number}/comments?per_page=100`);
    const jaDito = [issue.body || "", ...comentarios.map((c) => c.body || "")].join("\n");
    const novos = itens.filter((i) => !jaDito.includes(`\`${i.chave}\``));
    if (!novos.length) { console.log(`imagem-nao-regride: tudo já está na issue #${issue.number}`); return; }
    await api(`/issues/${issue.number}/comments`, { method: "POST", body: JSON.stringify({ body: `Neste build:\n\n${novos.map(linha).join("\n")}` }) });
    console.log(`imagem-nao-regride: ${novos.length} achado(s) novo(s) comentado(s) na issue #${issue.number}`);
  } catch (e) {
    // Aviso nunca derruba o deploy: o remendo já foi feito.
    console.warn(`imagem-nao-regride: falha falando com o GitHub (${e.message}) — fica o aviso no log`);
    aviso(itens.map(linha).join("\n"));
  }
}
