// "Hoje no Sleevu" (/home, 2026-12-29): o arquivo ÚNICO que a página lê.
//   data/hoje.generated.json
//
// Por que um arquivo só: a página junta o que mora em ~200 (variação de preço e
// manifest de cada jogo, calendário, changelog, os textos do acervo). Montada no
// navegador, seriam dezenas de requisições e megabytes pra quem só abriu o site
// de manhã. Aqui o cruzamento sai no build, e a tela inteira pinta com uma
// requisição de ~15 KB comprimidos.
//
// O que é da PESSOA (o valor da coleção, os jogos dela, as mais vistas da
// semana) não entra: quem sabe disso é o navegador (src/hoje.js).
//
// Roda em TODO deploy, depois do build-releases (o calendário é insumo) e dos
// syncs de preço: no build rápido os insumos vêm do cache e o arquivo sai igual.
// Bloco sem insumo sai vazio, e a página esconde o bloco.
//
// Uso: node scripts/build-hoje.mjs
import { readFile, readdir, writeFile } from "node:fs/promises";
import { JOGOS_URL } from "../functions/_lib/jogos.js";
import {
  CORTE, passamNoCorte, ehNumerada, setsDaPagina, cartasDoLeque, jogoDoDia, novidadesDaPagina
} from "./lib/hoje.mjs";

const RAIZ = new URL("../", import.meta.url);
const POR_LADO = 5; // de cada jogo, por sentido: é o que o filtro mostra
const DIAS_DO_ACERVO = 9; // de ontem (fuso a oeste) até uma semana sem deploy

const dirDe = (jogo) => (jogo === "pokemon" ? "data/" : `data/${jogo}/`);
const leGlobal = (texto) => JSON.parse(texto.slice(texto.indexOf("=") + 1).trim().replace(/;\s*$/, ""));
const le = (caminho) => readFile(new URL(caminho, RAIZ), "utf8");
async function abre(caminho, como = JSON.parse) { try { return como(await le(caminho)); } catch { return null; } }

const guardado = {};
const manifestDe = async (jogo) => (guardado[`m${jogo}`] ??= (await abre(`${dirDe(jogo)}manifest.generated.js`, leGlobal))?.sets || []);
const precosDe = async (jogo) => (guardado[`p${jogo}`] ??= (await abre(`${dirDe(jogo)}pricing.generated.js`, leGlobal)) || {});

// A imagem existe mesmo? O TCGplayer dá o endereço da foto meses antes de ter a
// foto (403): em 29/12/2026 o próximo set do Digimon e o do One Piece abriam o
// banner com três ícones de imagem quebrada. Só a recusa clara tira a carta; rede
// lenta ou host que não responde HEAD conta como existente.
const olhadas = new Map();
function temImagem(url) {
  if (!/^https:/.test(url)) return Promise.resolve(true); // arquivo do próprio site
  if (!olhadas.has(url)) {
    olhadas.set(url, fetch(url, { method: "HEAD", signal: AbortSignal.timeout(6000) })
      .then((r) => ![403, 404, 410].includes(r.status)).catch(() => true));
  }
  return olhadas.get(url);
}
// As `n` primeiras que têm imagem, na ordem em que vieram.
async function comImagem(lista, n, url) {
  const boas = await Promise.all(lista.map((x) => temImagem(url(x))));
  return lista.filter((_, i) => boas[i]).slice(0, n);
}

const jogos = [...new Set(JOGOS_URL.map((j) => j.game))];
const agora = new Date();
const hoje = agora.toISOString().slice(0, 10);
const maisDias = (n) => new Date(agora.getTime() + n * 86400000).toISOString().slice(0, 10);

// ── Mercado ─────────────────────────────────────────────────────────────────
const mercado = { de: "", ate: "", corte: CORTE.preco, up: [], down: [] };
// Os jogos vão juntos: a espera é da rede (temImagem), e em fila dava meio minuto.
await Promise.all(jogos.map(async (jogo) => {
  const dia = await abre(`${dirDe(jogo)}price-deltas.generated.json`);
  const semana = await abre(`${dirDe(jogo)}price-deltas-7d.generated.json`);
  if (!dia || !dia.c || !semana) return;
  const passaram = passamNoCorte({ dia: dia.c, semana: semana.c, precos: await precosDe(jogo) });
  if (!passaram.length) return;
  // Folga pras cartas sem imagem e as numeradas, que só dá pra saber abrindo o chunk.
  const alvos = new Map();
  for (const lado of [1, -1]) passaram.filter((m) => Math.sign(m.pct) === lado).slice(0, POR_LADO * 3).forEach((m) => alvos.set(m.id, m));
  const achadas = new Map();
  for (const entrada of await manifestDe(jogo)) {
    if (achadas.size === alvos.size) break;
    for (const c of (entrada.file && await abre(entrada.file)) || []) {
      if (alvos.has(c.id) && !achadas.has(c.id)) achadas.set(c.id, c);
    }
  }
  const linhas = [...alvos.values()].map((m) => ({ m, c: achadas.get(m.id) })).filter(({ c }) => c && c.image && !ehNumerada(c));
  for (const lado of ["up", "down"]) for (const { m, c } of await comImagem(linhas.filter(({ m }) => (m.pct > 0) === (lado === "up")), POR_LADO, ({ c }) => c.image)) {
    mercado[lado].push({ g: jogo, id: c.id, n: c.name, s: c.set, sid: c.setId, num: c.number || "", img: c.image, v: m.v, pct: m.pct });
  }
  // A data é a do jogo mais em dia: um sync que falhou não atrasa os outros.
  if (dia.to > mercado.ate) { mercado.ate = dia.to; mercado.de = dia.from; }
}));
// O desempate pelo id deixa o arquivo igual entre builds com os mesmos preços.
const porTamanho = (a, b) => Math.abs(b.pct) - Math.abs(a.pct) || a.id.localeCompare(b.id);
mercado.up.sort(porTamanho);
mercado.down.sort(porTamanho);

// ── Sets ────────────────────────────────────────────────────────────────────
const calendario = await abre("data/releases.generated.json");
const sets = await Promise.all(setsDaPagina(calendario && calendario.sets, hoje).map(async (s) => {
  const entradas = (await manifestDe(s.g)).filter((e) => e.id === s.id && e.file);
  const cartas = (entradas[0] && await abre(entradas[0].file)) || [];
  return { g: s.g, id: s.id, d: s.d, n: s.n, nomes: s.nomes, total: s.total, cartas: await comImagem(cartasDoLeque(cartas, await precosDe(s.g), 12), 3, (c) => c.img) };
}));

// O logo do jogo no banner grande (o mapa já vem pronto no calendário).
const logos = Object.fromEntries(sets.map((s) => [s.g, ((calendario && calendario.logos) || {})[s.g]]).filter(([, url]) => url));

// ── Do acervo ───────────────────────────────────────────────────────────────
const textos = [];
for (const f of (await readdir(new URL("data/sobre/", RAIZ))).filter((x) => x.endsWith(".json")).sort()) {
  const sobre = await abre(`data/sobre/${f}`);
  const jogo = sobre && JOGOS_URL.find((j) => j.url === sobre.url);
  if (jogo && sobre.resumo && sobre.periodo) textos.push({ sobre, jogo });
}
const acervo = [];
const doDia = new Map();
for (let i = -1; i < DIAS_DO_ACERVO - 1; i++) {
  const dia = maisDias(i);
  const escolhido = jogoDoDia(textos, dia);
  if (!escolhido) break;
  const { sobre, jogo } = escolhido;
  if (!doDia.has(jogo.url)) {
    // Linha de uma marca (o Naruto CCG dentro do Naruto): só os sets dela.
    const comecaCom = (lista) => (e) => (lista || []).some((p) => String(e.id).startsWith(p));
    const deOutraLinha = comecaCom(JOGOS_URL.filter((j) => j.game === jogo.game && j !== jogo).flatMap((j) => j.prefixos || []));
    const daLinha = jogo.prefixos ? comecaCom(jogo.prefixos) : (e) => !deOutraLinha(e);
    const cartas = [];
    for (const e of (await manifestDe(jogo.game)).filter(daLinha)) cartas.push(...((e.file && await abre(e.file)) || []));
    doDia.set(jogo.url, {
      g: jogo.game, url: jogo.url, n: sobre.nome, logo: sobre.logo,
      de: String(sobre.periodo.inicio || "").slice(0, 4), ate: String(sobre.periodo.fim || "").slice(0, 4),
      r: sobre.resumo, cartas: await comImagem(cartasDoLeque(cartas, await precosDe(jogo.game), 6), 2, (c) => c.img)
    });
  }
  acervo.push({ dia, ...doDia.get(jogo.url) });
}

const novidades = novidadesDaPagina(await abre("data/changelog.json"));

const saida = JSON.stringify({ feito: agora.toISOString(), mercado, sets, logos, novidades, acervo });
await writeFile(new URL("data/hoje.generated.json", RAIZ), saida, "utf8");
console.log(`build-hoje: mercado +${mercado.up.length}/-${mercado.down.length} (${mercado.de || "sem data"} → ${mercado.ate || "sem data"}), ${sets.length} set(s), ${novidades.length} novidade(s), acervo ${acervo.map((a) => a.g).join(", ") || "vazio"} (${Math.round(saida.length / 1024)} KB)`);
