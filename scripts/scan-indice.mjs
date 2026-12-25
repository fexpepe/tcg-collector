// Índice do scanner 2 — o job que calcula a "impressão digital" de cada carta e
// publica o que o celular vai baixar (docs/PLANO-SCANNER-2.md, Fase 2).
//
// Como: lê o catálogo construído (o mesmo pacote do espelho de imagens), pega a
// miniatura de 300 px que JÁ está no bucket (nada de bater nas fontes de novo) —
// ou o arquivo do repositório, pras que moram no próprio site (/assets/cards/) —,
// passa pela rede (scripts/scan-rede/, onnxruntime) e grava um arquivo por jogo.
// O formato e as contas estão em scripts/lib/scan-indice.mjs.
//
// Carta nova entra sozinha: a rodada compara a assinatura de cada imagem no
// espelho com a da rodada anterior (scan/<rede>/estado/<grupo>.json) e só
// calcula o que é novo ou teve a arte trocada. Jogo novo também: não há lista
// de jogos aqui. A primeira rodada (ou a primeira com uma rede nova) calcula o
// catálogo inteiro, umas 430 mil cartas; se o tempo acabar no meio, publica o
// que deu, marca o grupo como incompleto e continua na seguinte.
//
// Carta sem imagem, ou com a imagem ainda fora do espelho, fica de fora: não há
// com o que comparar a foto. A que tem no lugar dela uma figura de aviso da loja
// ("Image Coming Soon"), também. O log conta quantas e por quê.
//
// Quem diz o que vale é o scan/atual.json (sem cache). Os outros arquivos têm o
// hash no nome e são imutáveis. A versão anterior de cada arquivo fica no bucket
// até a troca seguinte, pra quem estava com o scanner aberto; a de antes dessa é
// apagada — só arquivos deste job, nunca imagem. Trocar de rede deixa a pasta da
// antiga onde está (uns 100 MB), pra dar pra voltar.
//
//   node scripts/scan-indice.mjs [--grupo <g>] [--minutes M] [--limit N] [--dry]
// Env: R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, CLOUDFLARE_ACCOUNT_ID (R2_BUCKET
// opcional), SHARP_DIR e ORT_DIR (pastas dos pacotes instalados fora do repo —
// o workflow scan-indice.yml instala). --dry só conta, sem calcular nem gravar.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { RAIZ, lerCatalogo } from "./lib/d1-catalogo.mjs";
import { chaveBase, chaveDe, hostDe } from "./lib/img-mirror.mjs";
import { clienteR2 } from "./lib/r2.mjs";
import { ALTURA, ATUAL, BYTES_COMPACTO, DIM, LARGURA, PASTA, REGRA, abreGrupo, arquivoLocal, assinaturaDe, assinaturaLocal, compactoEmDia, ehAviso, grupoDe, hashDe, montaCompacto, montaGrupo, paraInt8, planoDoGrupo, poeNoLote } from "./lib/scan-indice.mjs";
import { mapLimit } from "./lib/sync-common.mjs";

const arg = (nome, padrao) => { const i = process.argv.indexOf(`--${nome}`); return i > -1 ? process.argv[i + 1] : padrao; };
const SO_GRUPO = arg("grupo", "");
const MINUTOS = Number(arg("minutes", 300)) || 300;
const LIMITE = Number(arg("limit", 0)) || Infinity;
const SECO = process.argv.includes("--dry");
const INICIO = Date.now();
const acabouTempo = () => Date.now() - INICIO > MINUTOS * 60000;
const LOTE = 32, DOWNLOADS = 48;

const REDE = JSON.parse(readFileSync(new URL("scripts/scan-rede/rede.json", RAIZ), "utf8"));
const RAIZ_REDE = `${PASTA}${REDE.versao}/`;
const PASTA_AVISOS = "scripts/scan-rede/avisos/";

const r2 = clienteR2();
if (!r2) {
  console.log("scan-indice: sem R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / CLOUDFLARE_ACCOUNT_ID no ambiente — nada a fazer.");
  process.exit(0);
}

async function leJson(chave, vazio) {
  const r = await r2.get(chave);
  if (r.status === 404) return vazio;
  if (!r.ok) throw new Error(`ler ${chave}: HTTP ${r.status}`);
  return r.json();
}
async function grava(chave, corpo, contentType, cacheControl) {
  const r = await r2.put(chave, corpo, { contentType, cacheControl });
  if (!r.ok) throw new Error(`gravar ${chave}: HTTP ${r.status}`);
}
const gravaJson = (chave, obj, cacheControl) => grava(chave, JSON.stringify(obj), "application/json", cacheControl);

// ── 1. O que existe no espelho ──────────────────────────────────────────────
const indices = new Map();
async function indiceDoHost(host) {
  if (!indices.has(host)) indices.set(host, ((await leJson(`_index/${host}.json`, null)) || {}).objetos || {});
  return indices.get(host);
}

// ── 2. As cartas de cada grupo, com a assinatura da imagem ──────────────────
// `chave` = onde está no bucket; `arquivo` = caminho no repositório. Uma das duas.
const grupos = new Map();   // grupo -> [{ id, ass, chave | arquivo }]
let semEspelho = 0, semImagem = 0, doRepo = 0;
const outras = [];   // endereço que não é nem do espelho nem arquivo daqui: tem que aparecer no log
function noGrupo(game, linha, carta) {
  const g = grupoDe(game, linha.language);
  if (!grupos.has(g)) grupos.set(g, []);
  grupos.get(g).push({ id: linha.id, ...carta });
}
for await (const { game, cards } of lerCatalogo()) {
  for (const c of cards) {
    const u = c.linha.image || c.reserva;
    if (!u) { semImagem++; continue; }
    if (!/^https:/.test(u)) {
      const arquivo = arquivoLocal(u);
      let corpo = null;
      if (arquivo) try { corpo = readFileSync(new URL(arquivo, RAIZ)); } catch { /* vai pra `outras` */ }
      if (!corpo) { outras.push(`${game}/${c.linha.id}: ${u}`); continue; }
      noGrupo(game, c.linha, { ass: assinaturaLocal(arquivo, corpo), arquivo });
      doRepo++;
      continue;
    }
    const base = chaveBase(u);
    const tem = base && (await indiceDoHost(hostDe(u)))[base];
    if (!tem) { semEspelho++; continue; }
    noGrupo(game, c.linha, { ass: assinaturaDe(base, tem), chave: chaveDe(u, 300, tem[3] || 1) });
  }
}
if (!grupos.size) {
  console.log("::error::scan-indice: nenhum jogo com imagem no espelho — o pacote do catálogo ou o índice do espelho não veio.");
  process.exit(1);
}
const totalCartas = [...grupos.values()].reduce((a, l) => a + l.length, 0);
console.log(`scan-indice: ${totalCartas} cartas com imagem em ${grupos.size} grupos (${doRepo} do repositório; de fora: ${semEspelho} ainda sem cópia no espelho, ${semImagem} sem imagem), rede ${REDE.versao}.`);
if (outras.length) console.log(`::warning::scan-indice: ${outras.length} carta(s) com imagem que não abre daqui, fora do índice — ${outras.slice(0, 5).join("; ")}`);

// ── 3. O que já está publicado ──────────────────────────────────────────────
// Rede nova = pasta nova e tudo de novo: impressões de redes diferentes não se
// comparam. O atual.json só troca de rede quando TODOS os grupos fecharem na
// nova; até lá o site segue inteiro na anterior.
const publicado = await leJson(ATUAL, null);
const mesmaRede = publicado && publicado.rede && publicado.rede.versao === REDE.versao;
const parcial = mesmaRede ? publicado : await leJson(`${RAIZ_REDE}parcial.json`, null);
const atual = { v: 1, rede: null, cantos: null, jogos: { ...((parcial && parcial.jogos) || {}) }, todos: (parcial && parcial.todos) || null, em: "" };

const planos = [];
for (const [grupo, cartas] of grupos) {
  if (SO_GRUPO && grupo !== SO_GRUPO) continue;
  const estado = atual.jogos[grupo] ? await leJson(`${RAIZ_REDE}estado/${grupo}.json`, {}) : {};
  planos.push({ grupo, cartas, estado, plano: planoDoGrupo(cartas, estado) });
}
// Os que têm menos a calcular primeiro: carta nova de qualquer jogo não espera
// a primeira passada do Magic.
planos.sort((a, b) => a.plano.calcular.length - b.plano.calcular.length);
for (const { grupo, cartas, plano } of planos) {
  if (plano.mudou) console.log(`  ${grupo}: ${cartas.length} cartas, ${plano.calcular.length} a calcular, ${plano.sairam.length} saíram`);
}
// Publicado com outra regra (o que entra no arquivo): refaz sem recalcular.
const regraVelha = (grupo) => !!atual.jogos[grupo] && atual.jogos[grupo].regra !== REGRA;
const refazer = planos.filter((p) => !p.plano.mudou && regraVelha(p.grupo)).length;
if (refazer) console.log(`scan-indice: a regra do índice mudou, ${refazer} grupo(s) sem carta nova serão refeitos sem recalcular.`);
if (SECO) { console.log("scan-indice: --dry, nada calculado nem gravado."); process.exit(0); }

// ── 4. A rede e o decodificador, de fora do repositório ─────────────────────
const falta = ["SHARP_DIR", "ORT_DIR"].filter((v) => !process.env[v]);
if (falta.length) { console.log(`::error::scan-indice: falta ${falta.join(" e ")} (os pacotes que o workflow instala).`); process.exit(1); }
const sharp = (await import(pathToFileURL(join(process.env.SHARP_DIR, "lib", "index.js")).href)).default;
const ortMod = await import(pathToFileURL(join(process.env.ORT_DIR, "dist", "index.js")).href);
const ort = ortMod.default || ortMod;
const arquivoDa = (nome) => readFileSync(new URL(`scripts/scan-rede/${nome}`, RAIZ));
const pesos = arquivoDa(REDE.rede.arquivo);
const sessao = await ort.InferenceSession.create(pesos, { graphOptimizationLevel: "all" });
const entrada = sessao.inputNames[0], saida = sessao.outputNames[0];

// Os dois modelos vão pro bucket junto do índice: o site baixa tudo do mesmo lugar.
async function publicaModelo(m) {
  const corpo = arquivoDa(m.arquivo);
  const chave = `${RAIZ_REDE}${m.arquivo.replace(/\.onnx$/, "")}.${hashDe(corpo)}.onnx`;
  const tem = await r2.head(chave);
  if (tem.status === 404) await grava(chave, corpo, "application/octet-stream");
  else if (!tem.ok) throw new Error(`conferir ${chave}: HTTP ${tem.status}`);
  return { ...m, arquivo: chave, bytes: corpo.length };
}
atual.rede = { versao: REDE.versao, ...(await publicaModelo(REDE.rede)) };
atual.cantos = REDE.cantos ? await publicaModelo(REDE.cantos) : null;

async function corpoDa({ chave, arquivo }) {
  if (arquivo) return readFileSync(new URL(arquivo, RAIZ));
  const r = await r2.get(chave);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
// A imagem da carta, em pé, em 160×224 RGB. Carta deitada gira 90° no sentido
// horário, como no treino; o scanner procura a foto nos dois sentidos.
async function pixels(carta) {
  const img = sharp(await corpoDa(carta));
  const { width, height } = await img.metadata();
  const pe = width > height ? img.rotate(90) : img;
  return pe.flatten({ background: "#fff" }).toColourspace("srgb").removeAlpha().resize(LARGURA, ALTURA, { fit: "fill" }).raw().toBuffer();
}

// As impressões de um lote de imagens.
async function impressoes(imagens) {
  const lote = new Float32Array(imagens.length * LARGURA * ALTURA * 3);
  imagens.forEach((rgb, k) => poeNoLote(lote, k, rgb));
  const r = await sessao.run({ [entrada]: new ort.Tensor("float32", lote, [imagens.length, 3, ALTURA, LARGURA]) });
  return imagens.map((_, k) => paraInt8(r[saida].data.subarray(k * DIM, (k + 1) * DIM)));
}
// As figuras de aviso, pela rede de hoje: trocar de rede não pede nada aqui.
const figuras = readdirSync(new URL(PASTA_AVISOS, RAIZ)).filter((f) => /\.(webp|png|jpe?g)$/i.test(f));
const avisos = figuras.length ? await impressoes(await Promise.all(figuras.map((f) => pixels({ arquivo: PASTA_AVISOS + f })))) : [];

// ── 5. Calcula e publica, grupo a grupo ─────────────────────────────────────
const trocas = [];   // arquivos de duas versões atrás, pra apagar no fim
let calculadas = 0, erros = 0, semFoto = 0;
const chaveIndice = () => (mesmaRede ? ATUAL : `${RAIZ_REDE}parcial.json`);

async function trabalha({ grupo, cartas, estado, plano }) {
  const antes = atual.jogos[grupo];
  let linhas = new Map();
  let { calcular } = plano;
  if (antes) {
    try {
      const [ids, bin] = await Promise.all([leJson(antes.ids, null), r2.get(antes.bin)]);
      if (!ids || !bin.ok) throw new Error(`HTTP ${bin.status}`);
      linhas = abreGrupo(ids.ids, Buffer.from(await bin.arrayBuffer()));
    } catch (e) {
      // Índice perdido ou pela metade: o estado não vale mais, recalcula tudo.
      console.log(`::warning::scan-indice: índice de ${grupo} ilegível (${e.message}) — recalculando o grupo.`);
      linhas = new Map(); estado = {}; calcular = planoDoGrupo(cartas, {}).calcular;
    }
  }
  const novas = new Map(), novoEstado = {};
  for (const c of plano.manter) {
    if (linhas.has(c.id) && estado[c.id] === c.ass) { novas.set(c.id, linhas.get(c.id)); novoEstado[c.id] = c.ass; }
    else if (!calcular.includes(c)) calcular.push(c);
  }
  let tentadas = 0, feitas = 0;
  for (let i = 0; i < calcular.length && !acabouTempo() && calculadas < LIMITE; i += LOTE * 8) {
    const fatia = calcular.slice(i, Math.min(i + LOTE * 8, i + (LIMITE - calculadas)));
    const prontas = [];
    tentadas += fatia.length;
    await mapLimit(fatia, DOWNLOADS, async (c) => {
      try { prontas.push([c, await pixels(c)]); }
      catch (e) { if (++erros <= 5) console.log(`  ${grupo}: ${c.id} — ${String(e && e.message || e).slice(0, 120)}`); }
    });
    for (let j = 0; j < prontas.length; j += LOTE) {
      const parte = prontas.slice(j, j + LOTE), linhasDela = await impressoes(parte.map(([, rgb]) => rgb));
      parte.forEach(([c], k) => { novas.set(c.id, linhasDela[k]); novoEstado[c.id] = c.ass; });
      calculadas += parte.length;
      feitas += parte.length;
    }
  }
  // Carta com arte trocada que não deu pra recalcular agora: fica a impressão
  // antiga (melhor que sumir) e, sem assinatura no estado, volta amanhã.
  for (const c of calcular) if (!novas.has(c.id) && linhas.has(c.id)) novas.set(c.id, linhas.get(c.id));
  // A carta com a figura de aviso sai do arquivo e fica no estado: quando a loja puser a
  // foto, a assinatura muda e ela entra.
  const comAviso = [...novas].filter(([, l]) => ehAviso(l, avisos)).map(([id]) => id);
  comAviso.forEach((id) => novas.delete(id));
  semFoto += comAviso.length;
  if (comAviso.length) console.log(`scan-indice: ${grupo} — ${comAviso.length} carta(s) ainda com a figura de aviso da loja, fora do índice (${comAviso.slice(0, 3).join(", ")}${comAviso.length > 3 ? "…" : ""}).`);
  if (!novas.size) return;
  const { ids, bin } = montaGrupo(novas);
  const h = hashDe(Buffer.concat([bin, Buffer.from(ids.join("\n"))]));
  const kBin = `${RAIZ_REDE}${grupo}.${h}.bin`, kIds = `${RAIZ_REDE}${grupo}.${h}.json`;
  // Os dados antes de quem aponta pra eles; o estado por último: uma queda no
  // meio só faz recalcular, nunca aponta pra arquivo que não existe.
  await grava(kBin, bin, "application/octet-stream");
  await gravaJson(kIds, { ids });
  // Completo = tentou todas. Uma imagem que não abre fica sem impressão e volta
  // amanhã; se ela contasse, bastava uma estragada pra rede nova nunca entrar.
  // Falha em massa (o bucket fora do ar) é outra coisa: aí não fecha.
  const falharam = tentadas - feitas;
  const completo = tentadas === calcular.length && (falharam <= 5 || falharam <= tentadas * 0.02);
  if (antes && antes.bin !== kBin) trocas.push(...(antes.antes || []).filter((k) => k !== kBin && k !== kIds));
  atual.jogos[grupo] = { n: ids.length, bin: kBin, ids: kIds, bytes: bin.length, completo, regra: REGRA, ...(antes ? { antes: antes.bin !== kBin ? [antes.bin, antes.ids] : antes.antes } : {}) };
  atual.em = new Date().toISOString();
  await gravaJson(chaveIndice(), atual, "no-store");
  await gravaJson(`${RAIZ_REDE}estado/${grupo}.json`, novoEstado, "no-store");
  console.log(`scan-indice: ${grupo} — ${ids.length} cartas (${(bin.length / 1e6).toFixed(1)} MB)${completo ? "" : ", INCOMPLETO"}; ${Math.round((Date.now() - INICIO) / 1000)}s.`);
}
for (const p of planos) {
  if (!p.plano.mudou && !regraVelha(p.grupo)) continue;
  if (acabouTempo() || calculadas >= LIMITE) { console.log(`scan-indice: ${p.grupo} fica pra próxima rodada (tempo/teto).`); continue; }
  await trabalha(p);
}
// Jogo que saiu do catálogo sai do índice (os arquivos ficam até a troca de rede).
if (!SO_GRUPO) for (const g of Object.keys(atual.jogos)) if (!grupos.has(g)) delete atual.jogos[g];

// ── 6. O compacto de todos, e a troca ───────────────────────────────────────
const completos = [...grupos.keys()].every((g) => atual.jogos[g] && atual.jogos[g].completo);
if (!compactoEmDia(atual.todos, atual.jogos)) {
  const partes = [];
  for (const g of Object.keys(atual.jogos).sort()) {
    const j = atual.jogos[g];
    const [ids, bin] = await Promise.all([leJson(j.ids, null), r2.get(j.bin)]);
    if (!ids || !bin.ok) throw new Error(`índice de ${g} sumiu do bucket`);
    partes.push([g, j.ids, ids.ids, Buffer.from(await bin.arrayBuffer())]);
  }
  const c = montaCompacto(partes);
  // Dois blocos: as linhas (inteiros de 4 bytes: a posição no índice do grupo) e os bits.
  const corpo = Buffer.concat([Buffer.from(new Uint32Array(c.linhas).buffer), c.bin]);
  const chave = `${RAIZ_REDE}todos.${hashDe(corpo)}.bin`;
  const antes = atual.todos;
  const trocou = !antes || antes.bin !== chave;
  if (trocou) await grava(chave, corpo, "application/octet-stream");
  if (antes && trocou) trocas.push(...(antes.antes || []).filter((k) => k !== chave));
  // O arquivo pode sair igual e a referência aos ids não (um id que mudou de nome):
  // o que está no atual.json é sempre refeito.
  const anteriores = antes ? (trocou ? [antes.bin] : antes.antes) : null;
  atual.todos = { n: c.linhas.length, bin: chave, bytes: corpo.length, bytesPorCarta: BYTES_COMPACTO, grupos: c.grupos, ...(anteriores ? { antes: anteriores } : {}) };
  console.log(`scan-indice: compacto de todos — ${c.linhas.length} impressões (${(corpo.length / 1e6).toFixed(1)} MB)${trocou ? "" : ", mesmo arquivo"}.`);
}
atual.em = new Date().toISOString();
if (completos || mesmaRede) await gravaJson(ATUAL, atual, "no-store");
else await gravaJson(`${RAIZ_REDE}parcial.json`, atual, "no-store");
for (const k of trocas) await r2.del(k);
console.log(`scan-indice: ${calculadas} impressões calculadas, ${erros} erros, ${semFoto} com a figura de aviso, ${completos ? "tudo completo" : "ainda incompleto (continua na próxima rodada)"}, ${trocas.length} arquivo(s) antigo(s) apagado(s), ${Math.round((Date.now() - INICIO) / 60000)} min.`);
if (erros > 50 && erros > calculadas * 0.05) { console.log("::error::scan-indice: imagens demais falharam — ver o log."); process.exit(1); }
