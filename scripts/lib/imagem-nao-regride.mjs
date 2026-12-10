// Imagem não regride: a regra (testada em tests/imagem-nao-regride.test.mjs).
// Quem roda é o scripts/imagem-nao-regride.mjs, no build completo, depois de
// todos os syncs e antes do lint.
//
// POR QUE EXISTE (09/12/2026): as três Mew RGB do 30th Celebration sumiram do
// site por um mês. A imagem estava no R2 o tempo todo, guardada pela URL do
// TCGplayer; a TCGdex cadastrou as cartas, o catálogo trocou a URL pela dela
// (que dá 404) e o site passou a pedir ao espelho um endereço que nunca
// existiu. O espelho guarda imagem por URL de ORIGEM, então ele só protege
// contra a fonte apagar o arquivo com a URL de sempre; troca de URL passava
// sem ninguém conferir. Aqui a troca é conferida:
//
//   · carta que JÁ estava publicada e cuja imagem mudou (ou sumiu): a URL nova
//     só entra se responder. Se não responder e a antiga ainda existir (na
//     origem ou no R2), fica a antiga. No build seguinte a conferência se
//     repete, então quando a fonte publicar o arquivo a URL nova entra sozinha;
//   · carta NOVA no catálogo: a imagem é conferida uma vez, na entrada, e a
//     que não existe vira aviso (set que chega sem foto é trabalho de
//     curadoria, não regressão).
//
// Medido nos 25 snapshots de 19/11 a 08/12/2026: ~12 imagens trocadas por
// build (máximo 92; 89 delas foram TCGplayer -> TCGdex, o caso da Mew) e
// NENHUMA imagem apagada. Por isso a conferência é pedido a pedido; acima do
// `teto` (refatoração que troca o padrão de URL de um jogo inteiro) vale uma
// amostra, e amostra ruim devolve o jogo todo pras URLs publicadas.
//
// Imagem tirada DE PROPÓSITO: a guarda compara com o catálogo versionado, que
// o próprio build commita. Pra tirar uma imagem, tire-a também do catálogo
// versionado (chunk do Pokémon/Magic/YGO ou data/<jogo>/cards.js) no mesmo
// commit da mudança no sync; aí o publicado já não tem a URL e não há o que
// restaurar.
import { chaveBase, hostDe, FONTES, ESPELHO } from "./img-mirror.mjs";

// Arquivo de catálogo, no mesmo recorte do lint-catalog: chunk de set do
// Pokémon (data/sets/<idioma>/), do Magic e do YGO (data/<jogo>/sets/) ou o
// cards.js de um jogo.
export const ehArquivoDeCatalogo = (f) => /^data\/(sets\/[^/]+\/[^/]+\.json|[a-z0-9]+\/sets\/[^/]+\.json|[a-z0-9]+\/cards\.js|cards\.js)$/.test(f);
export const jogoDoArquivo = (f) => (f.startsWith("data/sets/") || f === "data/cards.js" ? "pokemon" : f.split("/")[1]);

// Cartas de um arquivo de catálogo (chunk JSON ou cards.js).
export function cartasDoArquivo(nome, texto) {
  if (nome.endsWith(".json")) { const a = JSON.parse(texto); return Array.isArray(a) ? a : []; }
  const g = { window: {} };
  new Function("window", texto)(g.window);
  return g.window.TCG_CARDS || [];
}

// antes/depois: Map(id -> carta). `trocas` = carta publicada com imagem cuja
// imagem mudou (inclusive pra vazio); `novas` = carta que não estava publicada
// e chega com imagem.
export function mudancasDeImagem(antes, depois) {
  const trocas = [], novas = [];
  for (const [id, c] of depois) {
    const nova = (c && c.image) || "";
    if (antes.has(id)) {
      const velha = (antes.get(id) && antes.get(id).image) || "";
      if (velha && nova !== velha) trocas.push({ id, velha, nova, setId: c.setId || "", set: c.set || "" });
    } else if (nova) {
      novas.push({ id, nova, setId: c.setId || "", set: c.set || "" });
    }
  }
  return { trocas, novas };
}

export async function emParalelo(itens, fn, paralelo = 8) {
  const out = new Array(itens.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(paralelo, itens.length) }, async () => {
    while (i < itens.length) { const k = i++; out[k] = await fn(itens[k]); }
  }));
  return out;
}

// Amostra espaçada (determinística: o mesmo build confere as mesmas cartas).
export function amostraDe(itens, n) {
  if (itens.length <= n) return itens.slice();
  const passo = itens.length / n;
  return Array.from({ length: n }, (_, i) => itens[Math.floor(i * passo)]);
}

// estado(url) -> "ok" | "falta" | "erro" (erro = não deu pra saber: rede,
// 5xx, 429). noEspelho(url) -> bool (o R2 tem a imagem dessa URL).
// Devolve:
//   aceitas       — a URL nova responde: entra;
//   restaurar     — a nova não existe (ou não respondeu) e a antiga existe:
//                   fica a antiga. `motivo` "falta" (404 de verdade) ou "erro";
//   semReserva    — a nova não existe e a antiga também não: nada a fazer
//                   (a carta já estava sem imagem);
//   naoConferidas — nem a nova nem a antiga deram resposta clara: fica a nova;
//   emMassa       — acima do teto, decidido por amostra (null abaixo dele).
export async function decideTrocas(trocas, { estado, noEspelho, paralelo = 8, teto = 2000, amostra = 200, limiteQuebra = 0.05 }) {
  const r = { aceitas: [], restaurar: [], semReserva: [], naoConferidas: [], emMassa: null };
  if (trocas.length > teto) {
    const alvo = amostraDe(trocas, amostra);
    const estados = await emParalelo(alvo, (t) => (t.nova ? estado(t.nova) : "falta"), paralelo);
    // Na massa, "erro" conta como quebra: rede fora no meio de uma troca
    // geral de URL não pode publicar o jogo inteiro sem conferência.
    const ruins = estados.filter((e) => e !== "ok").length;
    r.emMassa = { conferidas: alvo.length, ruins, restaurou: ruins / alvo.length >= limiteQuebra };
    if (r.emMassa.restaurou) r.restaurar = trocas.map((t) => ({ ...t, motivo: "amostra" }));
    else r.aceitas = trocas.slice();
    return r;
  }
  await emParalelo(trocas, async (t) => {
    const en = t.nova ? await estado(t.nova) : "falta";
    if (en === "ok") { r.aceitas.push(t); return; }
    const reserva = (await estado(t.velha)) === "ok" || await noEspelho(t.velha);
    if (reserva) r.restaurar.push({ ...t, motivo: en });
    else if (en === "falta") r.semReserva.push(t);
    else r.naoConferidas.push(t);
  }, paralelo);
  return r;
}

// Cartas novas: imagem conferida na entrada (amostra acima do teto: jogo novo
// inteiro chegando). `quebradas` = as que não existem; "erro" não conta.
export async function confereNovas(novas, { estado, paralelo = 8, teto = 2000 }) {
  const alvo = amostraDe(novas, teto);
  const estados = await emParalelo(alvo, (n) => estado(n.nova), paralelo);
  return {
    conferidas: alvo.length,
    porAmostra: alvo.length < novas.length,
    quebradas: alvo.filter((_, i) => estados[i] === "falta"),
    semResposta: estados.filter((e) => e === "erro").length
  };
}

// Volta a imagem publicada nas cartas (mutando). `porId`: Map(id -> troca).
// Só mexe na carta que ainda tem a imagem nova (o que a guarda conferiu).
export function restauraNasCartas(cartas, porId) {
  let n = 0;
  for (const c of cartas) {
    const t = c && porId.get(c.id);
    if (!t || ((c.image || "") !== (t.nova || ""))) continue;
    c.image = t.velha;
    n++;
  }
  return n;
}

// ── Rede ────────────────────────────────────────────────────────────────────
const UA = "Sleevu (sleevu.app) catalog sync";

// HEAD na URL; servidor que não aceita HEAD ganha um GET de 1 byte. 404/410 é
// "falta", e página HTML no lugar da imagem também. 403 só é "falta" nos hosts
// em que ele quer dizer isso (o CDN do TCGplayer, um S3, responde 403 pra
// produto sem foto: conferido em 09/12/2026); nos outros pode ser bloqueio de
// robô (Cloudflare), e bloqueio não diz nada da imagem. O resto que não é 2xx
// fica "erro".
const HOSTS_403_E_FALTA = new Set(["tcgplayer-cdn.tcgplayer.com"]);
export async function estadoHttp(url, { fetchFn = fetch, timeoutMs = 15000 } = {}) {
  const pede = (method, extra = {}) => fetchFn(url, { method, redirect: "follow", headers: { "User-Agent": UA, ...extra }, signal: AbortSignal.timeout(timeoutMs) });
  try {
    let r = await pede("HEAD");
    if (r.status === 405 || r.status === 501) {
      r = await pede("GET", { Range: "bytes=0-0" });
      try { await r.body?.cancel(); } catch { /* corpo já fechado */ }
    }
    if (r.ok) return /^text\/html/i.test(r.headers.get("content-type") || "") ? "falta" : "ok";
    if (r.status === 404 || r.status === 410) return "falta";
    return r.status === 403 && HOSTS_403_E_FALTA.has(hostDe(url)) ? "falta" : "erro";
  } catch {
    return "erro";
  }
}

// O R2 tem a imagem dessa URL? Pelo índice público que o job do espelho
// publica (_index/<host>.json, chave = chaveBase). Baixa o índice de um host
// só quando precisa e uma vez por rodada (o do TCGplayer tem ~20 MB).
export function consultaDoEspelho({ fetchFn = fetch, espelho = ESPELHO } = {}) {
  const indices = new Map();
  return async (url) => {
    let base = "";
    try { base = chaveBase(url); } catch { return false; }
    const host = hostDe(url);
    if (!base || !FONTES[host]) return false;
    if (!indices.has(host)) {
      indices.set(host, (async () => {
        try {
          const r = await fetchFn(`${espelho}_index/${host}.json`, { signal: AbortSignal.timeout(120000) });
          return r.ok ? ((await r.json()).objetos || {}) : null;
        } catch { return null; }
      })());
    }
    const objetos = await indices.get(host);
    return !!objetos && Object.prototype.hasOwnProperty.call(objetos, base);
  };
}
