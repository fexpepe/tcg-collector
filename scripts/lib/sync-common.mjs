// Helpers compartilhados dos scripts de sync/build de catálogo. Sem dependências.
// Cada jogo novo deve custar ~1 arquivo pequeno usando estas peças.
import { writeFile, readFile, mkdir, rm } from "node:fs/promises";
import { isBonusCardId } from "./bonus-cards.mjs";
import { usdForVariant, pickPricingRef } from "./pricing.mjs";
import { carimbaApelidos } from "../../functions/_lib/apelidos-jp.js";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// fetch com retry/backoff (rede/429/5xx). Lança no esgotamento.
export async function fetchRetry(url, { headers = {}, tries = 4, timeoutMs = 30000 } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const signal = (typeof AbortSignal !== "undefined" && AbortSignal.timeout) ? AbortSignal.timeout(timeoutMs) : undefined;
      const r = await fetch(url, { headers, signal });
      if (r.ok) return r;
      last = new Error(`HTTP ${r.status} em ${url}`);
      if (r.status < 500 && r.status !== 429) throw last; // 4xx (menos 429): não adianta repetir
    } catch (e) { last = e; }
    await sleep(1000 * (i + 1));
  }
  throw last;
}

// fetch de JSON com retry/backoff EXPONENCIAL e Retry-After. Nasceu no
// sync-tcgdex (15/09/2026): a TCGdex devolveu 503 na primeira chamada do build
// diário e o script, que só insistia 4x em ~3,5 s, derrubou o deploy inteiro.
// Uma queda de API costuma durar minutos, então aqui a espera padrão soma ~1 min
// (1+2+4+8+16+32 s) e respeita o Retry-After quando o servidor manda um.
//   - 2xx: devolve o JSON.
//   - 4xx (menos 429): lança na hora, `status` preenchido — repetir não ajuda.
//   - 429/5xx/rede/timeout/JSON inválido: repete; ao esgotar lança com
//     `transient: true`, pra quem chama saber que foi a API (não o pedido).
// fetchImpl/sleepImpl são injetáveis só pelos testes.
export async function fetchJsonRetry(url, {
  retries = 6, timeoutMs = 30000, baseDelayMs = 1000, maxDelayMs = 60000,
  headers = {}, fetchImpl = fetch, sleepImpl = sleep
} = {}) {
  for (let attempt = 0; ; attempt++) {
    let retryable = true;
    let retryAfterMs = 0;
    try {
      const signal = (typeof AbortSignal !== "undefined" && AbortSignal.timeout) ? AbortSignal.timeout(timeoutMs) : undefined;
      const response = await fetchImpl(url, { headers, signal });
      if (!response.ok) {
        retryable = response.status === 429 || response.status >= 500;
        const ra = Number(response.headers && response.headers.get && response.headers.get("retry-after"));
        retryAfterMs = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 0;
        const error = new Error(`Falha ao buscar ${url}: ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return await response.json();
    } catch (error) {
      if (!retryable) throw error;
      if (attempt >= retries) {
        error.transient = true;
        throw error;
      }
      await sleepImpl(Math.min(maxDelayMs, Math.max(retryAfterMs, baseDelayMs * 2 ** attempt)));
    }
  }
}

// map com concorrência limitada (ordem preservada).
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx], idx); }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// Data de lançamento de um grupo da TCGCSV, "AAAA-MM-DD" ou "" (desconhecida).
// Quando o TCGplayer não tem a data do grupo, a TCGCSV preenche o publishedOn
// com a HORA em que gerou o arquivo — "2026-12-09T20:00:06.3357822Z", o mesmo
// valor em todos os grupos da categoria. Lido como data, o set andava um dia
// a cada build (o "The Lost Art Promotion" do Yu-Gi-Oh! saiu de 23/07 e
// chegou a 07/12/2026 sem nunca ter tido data): ~80 grupos antigos, quase
// todos promos, apareciam em /lancamentos como lançados ontem, encabeçavam os
// "Sets novos" da Busca e iam pro topo do Ordenar por data. Achado em
// 2026-12-10. Data real vem à meia-noite ("2026-12-04T00:00:00", 3.038 de
// 3.038 grupos conferidos); sobrou dígito diferente de zero depois do dia, é
// hora de verdade, e hora de verdade aqui é o carimbo. Sem data o set some de
// /lancamentos e vai pro fim do Ordenar, como os sets sem data do DBZ. Onde a
// data real é conhecida, o DATA_FIXA do sync continua mandando.
export function dataDoGrupo(g) {
  const v = String((g && g.publishedOn) || "");
  if (!/^\d{4}-\d{2}-\d{2}/.test(v)) return "";
  return /[1-9]/.test(v.slice(10)) ? "" : v.slice(0, 10);
}

export function slug(s) {
  return String(s).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// Entidades HTML comuns + strip de tags (parsers de wiki).
export const decodeEntities = (s) => String(s || "")
  .replace(/&#8217;|&#39;|&rsquo;/g, "'").replace(/&amp;/g, "&").replace(/&#8211;|&#8212;/g, "-")
  .replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

// Nome de arquivo seguro pro Windows: CON/AUX/PRN/NUL/COM1-9/LPT1-9 são nomes
// de DISPOSITIVO reservados — o git (core.protectNTFS) recusa versioná-los e o
// checkout quebra em Windows. Ex.: o set "Conspiracy" do Magic tem código
// "con". Sufixa com "_" (mesma regra no mirror e no sync, pra os caminhos
// baterem). Case-insensitive (o Windows não distingue CON de con).
const WIN_RESERVED = /^(con|aux|prn|nul|com[0-9]|lpt[0-9])$/i;
export function winSafeName(name) {
  return WIN_RESERVED.test(name) ? name + "_" : name;
}

// Lê um window.<var> de um arquivo data/*.js (formato dos catálogos).
export async function readGlobalVar(fileUrl, varName) {
  try {
    const t = await readFile(fileUrl, "utf8");
    const g = { window: {} };
    new Function("window", t)(g.window);
    return g.window[varName];
  } catch { return null; }
}

// Índices padrão (sets/artists) a partir das cartas — formato que o front consome.
export function buildSetIndexes(cards) {
  const bySet = new Map();
  const byArtist = new Map();
  for (const c of cards) {
    if (!bySet.has(c.set)) bySet.set(c.set, []);
    bySet.get(c.set).push(c.id);
    if (c.artist) {
      if (!byArtist.has(c.artist)) byArtist.set(c.artist, []);
      byArtist.get(c.artist).push(c.id);
    }
  }
  return {
    sets: [...bySet.entries()].map(([name, cardIds]) => ({ name, cardIds })).sort((a, b) => a.name.localeCompare(b.name)),
    artists: [...byArtist.entries()].map(([name, cardIds]) => ({ name, cardIds })).sort((a, b) => a.name.localeCompare(b.name))
  };
}

// Escreve o catálogo completo de um jogo, nos DOIS modos que o front conhece:
//   dev  -> cards.js/indexes.js/pricing.js (versionados; catálogo inteiro)
//   prod -> manifest.generated.js = window.TCG_MANIFEST (só a LISTA de sets) +
//           chunks por set em <dir>/sets/<slug>.json + indexes/pricing .generated
// Antes o manifest.generated era uma CÓPIA integral do cards.js: toda página de
// Lorcana/One Piece parseava o catálogo inteiro (One Piece = 3,6MB de JS). Com o
// manifest real, os loaders do shared.js (game-agnósticos, provados no Pokémon)
// baixam só os chunks necessários.
// Índices FATIADOS por chave. O indexes.js junto tem ~800KB no Pokémon
// (pokedex 234 + sets 236 + artists 243 + trainers 83), mas NENHUMA página usa
// mais de uma ou duas chaves: sets.html só quer `sets`, artists.html só
// `artists`, e as telas de coleção/portfólio só `sets`. Baixar as quatro em
// todas as páginas era o maior peso do caminho crítico.
//
// Cada fatia faz `(window.TCG_INDEXES = window.TCG_INDEXES || {}).<k> = ...`,
// então as fatias COMPÕEM entre si e com o arquivo junto (que continua sendo
// gerado — o caminho multi-jogo do loadGameCatalog ainda o usa). Nenhum
// consumidor muda: quem lê `indexes.sets` continua lendo `indexes.sets`.
//
// O game.js pede uma fatia com o token `indexes:<chave>` no data-catalog.
export const INDEX_KEYS = ["pokedex", "trainers", "sets", "artists", "pokemonTotals"];

// Nome de arquivo da fatia (pokemonTotals vira "totals" pra casar com o token
// `indexes:totals` do data-catalog).
//
// .json e NÃO .js: o navegador roda JSON.parse em vez de parse+compile+execute
// de JavaScript, que é bem mais caro pro mesmo payload (o JSON.parse do V8 é um
// caminho especializado; um literal de objeto passa pelo parser da linguagem
// inteira). Na fatia do Magic são 1,4 MB, e isso pesa no celular.
// Deu pra fazer sem migração porque as fatias nasceram já assim.
export const indexSliceFile = (key, generated) =>
  `indexes-${key === "pokemonTotals" ? "totals" : key}${generated ? ".generated" : ""}.json`;

// Conteúdo exato da fatia. Usado tanto pela escrita quanto pelo --check do
// split-indexes.mjs, pra os dois nunca divergirem.
export function indexSliceBody(key, value) {
  // Chave ausente vira arquivo VAZIO de propósito, não 404: o 404 custaria um
  // round-trip em toda página do jogo (só o Pokémon tem pokedex/trainers).
  const fallback = key === "pokemonTotals" ? {} : [];
  return JSON.stringify(value === undefined ? fallback : value) + "\n";
}

// `only` limita a qual família escrever ("dev" = indexes-X.js, "generated" =
// indexes-X.generated.js). O padrão escreve as duas com o mesmo conteúdo, que é
// o caso da maioria dos jogos; no Pokémon o .generated é o merge de idiomas e
// difere do dev, então o split-indexes.mjs chama uma vez por família.
export async function writeSplitIndexes(outDirUrl, idx, { only } = {}) {
  for (const k of INDEX_KEYS) {
    const body = indexSliceBody(k, idx && idx[k]);
    if (only !== "generated") await writeFile(new URL(indexSliceFile(k, false), outDirUrl), body, "utf8");
    if (only !== "dev") await writeFile(new URL(indexSliceFile(k, true), outDirUrl), body, "utf8");
  }
}

// ── Manifest ENRIQUECIDO ────────────────────────────────────────────────────
// A LISTA de sets precisa, por set: logo, símbolo, data, série, total oficial e
// o valor de mercado. Tudo isso ou é METADADO DE SET (idêntico em toda carta do
// set) ou é uma SOMA. Enquanto viveu só dentro das cartas, desenhar a lista
// custava baixar o catálogo inteiro do jogo — 43 MB e 647 requisições no Magic,
// 29 MB e 452 no Pokémon, antes do primeiro tile aparecer. Passa a viajar no
// manifest, que a página já baixa de qualquer jeito (~100 KB).
//
// O valor vai SEPARADO POR MOEDA DE ORIGEM (vb=BRL/MYP, vu=USD, ve=EUR) porque
// é assim que o cliente converte: cada carta escolhe sua fonte pela MESMA
// precedência do cardValue (BR > USD > EUR em real; USD > EUR > BR em dólar e
// euro, no `vx` — ver setValueBuckets) e o câmbio entra depois, na moeda que a
// pessoa escolheu. `vn` = quantas cartas do set ficaram sem preço nenhum.
//
// basePricingId é cópia da do shared.js (o porquê está lá): só a carta em
// português herda a cotação da inglesa. Com a japonesa junto, o valor do set
// 闇、そして光へ... somava os Shining do Neo Destiny (25/12/2026).
export const basePricingId = (id) => String(id || "").replace(/-pt$/, "");

// ── Número de carta: chave de casamento e número que vai no ID ───────────────
// Chave PRESERVANDO o prefixo alfabético: "TG08/TG30" -> "tg8", "077/071" ->
// "77", "199" -> "199", "GG05" -> "gg5". Crucial pros sets que a TCGdex junta a
// Trainer/Galarian Gallery no chunk principal: o "TG08" não pode colidir com o
// regular "8" (um numOf simples daria 8 pros dois → preço trocado).
export function normNum(s) {
  const t = String(s || "").split("/")[0].trim().toLowerCase();
  const m = t.match(/^([a-z]*)0*(\d+)([a-z]*)$/);
  return m ? m[1] + m[2] + m[3] : t;
}

// Número que vai DENTRO do id de uma carta NOVA: o cru sem zeros à esquerda
// ("005" -> "5", "TG08" -> "TG8"), mantendo a caixa que a fonte usa (a TCGdex
// escreve "bwp-BW01"; id de carta irmã em minúscula no mesmo set ficaria torto).
//
// Existe por causa de uma armadilha real: as fontes têm VÁRIAS impressões no
// mesmo número ("5" e "005"), a gente fica com a de maior preço, e o preço muda
// todo dia — então um id derivado do número CRU trocava sozinho de um build pro
// outro. Id de carta é chave de coleção, deck, wishlist e binder de quem já
// coleciona: id que muda faz a carta sumir da conta e voltar como se fosse
// outra. numDoId dá o mesmo número pra qualquer impressão do mesmo normNum.
export function numDoId(s) {
  return String(s || "").split("/")[0].trim().replace(/^(\D*)0+(\d)/, "$1$2");
}

// A soma sai em DUAS réguas, porque a ordem das fontes do cardValue segue a
// moeda de quem lê (2026-11-28, D2): em real vale BR (MYP) > USD > EUR (é o
// vb/vu/ve de sempre); em dólar e euro vale USD > EUR > BR, e essa segunda soma
// vai em `vx` — só no set em que ela DIFERE da primeira, e isso só acontece
// quando alguma carta do set tem preço MYP (sem `b` as duas réguas dão o mesmo
// número). Sem MYP no catálogo (o estado de produção hoje) nenhum set ganha
// byte. O cliente (src/app.js#entryRefValue) usa `vx` fora do real e, sem ele
// (manifest velho, ou set igual nas duas), cai nos vb/vu/ve de hoje.
function somaDoSet(cards, table, brPrimeiro) {
  let vb = 0, vu = 0, ve = 0, vn = 0;
  for (const card of cards) {
    // Mesma régua do cardValue (lib/pricing.mjs): própria × base pela melhor
    // fonte, e o USD da impressão padrão da carta (v) antes do principal (u).
    const ref = pickPricingRef(table[card.id], table[basePricingId(card.id)], brPrimeiro);
    if (!ref) { vn++; continue; }
    const variant = (card.variants && card.variants[0]) || "Normal";
    const usd = usdForVariant(ref, variant);
    const myp = ref.b && ref.b.md > 0 ? ref.b.md : 0;
    if (brPrimeiro && myp) vb += myp;
    else if (usd > 0) vu += usd;
    else if (ref.e > 0) ve += ref.e;
    else if (myp) vb += myp;
    else vn++;
  }
  const round = (n) => Math.round(n * 100) / 100;
  const out = {};
  if (vb) out.vb = round(vb);
  if (vu) out.vu = round(vu);
  if (ve) out.ve = round(ve);
  if (vn) out.vn = vn;
  return out;
}

export function setValueBuckets(cards, pricing) {
  const table = pricing || {};
  const out = somaDoSet(cards, table, true);
  // `vn` (cartas sem preço nenhum) é o mesmo nas duas réguas: carta com alguma
  // fonte entra numa das somas em ambas.
  const alt = somaDoSet(cards, table, false);
  const { vn, ...soma } = alt;
  if (soma.vb !== out.vb || soma.vu !== out.vu || soma.ve !== out.ve) out.vx = soma;
  return out;
}

// Metadados de set + somas, a partir das cartas do próprio chunk. `sample` é
// qualquer carta dele (os campos set* se repetem em todas).
// Cartas bônus (lib/bonus-cards.mjs) ficam fora da soma de valor e são
// contadas em `bonus`: o tile de set desconta do `count` pra o X/Y do
// progresso bater com a página do set.
export function setManifestMeta(chunkCards, pricing) {
  const sample = chunkCards[0] || {};
  const meta = { total: sample.setTotal || chunkCards.length };
  const bonus = chunkCards.filter((card) => isBonusCardId(card && card.id)).length;
  if (bonus) meta.bonus = bonus;
  if (sample.setLogo) meta.logo = sample.setLogo;
  if (sample.setSymbol) meta.symbol = sample.setSymbol;
  if (sample.setReleaseDate) meta.release = sample.setReleaseDate;
  if (sample.setSerieId) meta.serieId = sample.setSerieId;
  if (sample.setSerieName) meta.serieName = sample.setSerieName;
  // Tipo do set ("deck" = deck/kit/caixa; ver tipoDoSet em bulbapedia-zh):
  // a tela de Sets separa esses numa seção própria sem baixar carta.
  if (sample.setKind) meta.kind = sample.setKind;
  // Set PAI declarado pela fonte (hoje só o Magic, parent_set_code do Scryfall
  // — ver paiDosSets no sync-magic): a tela de Sets põe este set como chip no
  // cartão do pai mesmo quando o nome não começa com o dele.
  if (sample.setParent) meta.parent = sample.setParent;
  return Object.assign(meta, setValueBuckets(bonus ? chunkCards.filter((card) => !isBonusCardId(card && card.id)) : chunkCards, pricing));
}

// ── setId estável sob RENAME da fonte ───────────────────────────────────────
// A TCGplayer troca a abreviação de um grupo às vezes (18/08/2026: "EB-03" →
// "EB-03-04" no One Piece — mesmo groupId, mesmas 94 cartas), e a abreviação é
// o setId de toda a família TCGCSV. setId publicado não pode mudar: é slug de
// URL (link de set carrega setId=), chave de logo local e a assinatura da
// régua de estabilidade de id do lint-catalog — que barra o deploy inteiro
// (foi o que aconteceu: 2 noites de build derrubadas até alguém abrir o log).
// Então, antes de escrever: se TODAS as cartas de um set novo que JÁ estavam
// publicadas vinham de UM MESMO setId (mesmo idioma) e esse setId sumiu do
// catálogo novo, é rename — volta pro setId publicado, automaticamente.
// Split/merge/troca de idioma NÃO caem aqui de propósito: histórico misto ou
// setId antigo ainda vivo é mudança de verdade, e quem decide é a régua (erro
// duro + humano). Um pin manual no sync do jogo (ex.: ABREV_FIXA do One Piece)
// continua valendo mais: ele age antes do logo ser resolvido — aqui o sync já
// pode ter procurado o logo pelo nome novo e não achado (cosmético, o log avisa).
//
// `aposentados`: setIds que o sync DIVIDIU de propósito e que podem sumir do
// catálogo. Sem isto, a divisão parece rename e volta inteira: em 09/12/2026 o
// "Expansions & Specials" do Naruto (nrt-extra) virou um set por produto
// (nrt-sp-*), e cada set novo cuja carta publicada vinha toda do nrt-extra
// era re-fixado nele.
async function repinSetIdsRenomeados(cards, outDirUrl, aposentados) {
  if (!cards || !cards.length) return;
  const prev = await readGlobalVar(new URL("cards.js", outDirUrl), "TCG_CARDS");
  if (!prev || !prev.length) return;
  const sigDe = (c) => `${c.language || "en"}|${c.setId || ""}`;
  const antigo = new Map();
  for (const c of prev) if (c && c.id) antigo.set(c.id, sigDe(c));
  const grupos = new Map();
  for (const c of cards) {
    const sig = sigDe(c);
    if (!grupos.has(sig)) grupos.set(sig, []);
    grupos.get(sig).push(c);
  }
  for (const [sig, grupo] of grupos) {
    const anteriores = new Set();
    for (const c of grupo) { const a = antigo.get(c.id); if (a !== undefined) anteriores.add(a); }
    if (anteriores.size !== 1) continue;                        // sem histórico, ou misto (split/merge)
    const sigAntiga = anteriores.values().next().value;
    if (sigAntiga === sig || grupos.has(sigAntiga)) continue;   // nada mudou / setId antigo ainda existe
    const corte = sigAntiga.indexOf("|");
    if (sigAntiga.slice(0, corte) !== sig.slice(0, sig.indexOf("|"))) continue; // idioma mudou: régua decide
    const setIdAntigo = sigAntiga.slice(corte + 1);
    if (aposentados && aposentados.has(setIdAntigo)) continue;  // divisão de propósito (o sync diz)
    const setIdNovo = grupo[0].setId;
    for (const c of grupo) c.setId = setIdAntigo;
    console.log(`  setId re-fixado (a fonte renomeou o set): "${setIdNovo}" -> "${setIdAntigo}" (${grupo.length} cartas; se o set tem logo local, confira — e considere um pin manual no sync)`);
  }
}

// Slug do jogo pelo diretório do catálogo: "data/<jogo>/", do webDir explícito
// ou do caminho físico (o mesmo que o manifest usa logo abaixo). "" quando o
// diretório não é de jogo.
export function jogoDoDiretorio(outDirUrl, webDir) {
  const caminho = webDir || decodeURIComponent((outDirUrl && outDirUrl.pathname) || "");
  const m = String(caminho).match(/(?:^|\/)data\/([^/]+)\/?$/);
  return m ? m[1] : "";
}

export async function writeGameCatalog(outDirUrl, { cards, indexes, pricing, webDir, setIdsAposentados }) {
  await mkdir(outDirUrl, { recursive: true });
  // Apelidos em romaji ("sasuke" acha うちはサスケ): o texto sai do name/nameJp e
  // vai gravado na carta, pra o cliente só juntar `card.apelidos` ao texto de
  // busca (a tabela saiu do shared.js em 2026-11-28; ver functions/_lib/apelidos-jp.js).
  // Aqui porque TODO jogo fora o Pokémon grava por este escritor (o Pokémon
  // grava pelo merge-catalogs.mjs, que faz o mesmo). Recalcula sempre: nome que
  // mudou na fonte leva o campo junto, e carta que deixou de casar o perde.
  // O jogo é o diretório (data/<jogo>/): cada bloco da tabela só vale nos jogos
  // da franquia dele (2026-11-29).
  carimbaApelidos(cards, jogoDoDiretorio(outDirUrl, webDir));
  // setId estável: rename de abreviação na fonte não reescreve o que já foi publicado.
  await repinSetIdsRenomeados(cards, outDirUrl, new Set(setIdsAposentados || []));
  const w = (name, varName, value) => writeFile(new URL(name, outDirUrl), `window.${varName} = ${JSON.stringify(value)};\n`, "utf8");
  const idx = indexes || buildSetIndexes(cards);
  await w("cards.js", "TCG_CARDS", cards);
  await w("indexes.js", "TCG_INDEXES", idx);
  await w("indexes.generated.js", "TCG_INDEXES", idx);
  await writeSplitIndexes(outDirUrl, idx);
  await w("pricing.js", "TCG_PRICING", pricing || {});
  await w("pricing.generated.js", "TCG_PRICING", pricing || {});

  // Caminho do diretório NA URL DO SITE (o manifest.file é fetch()ado pelo
  // navegador da raiz): explícito via webDir ou inferido do path físico.
  const dir = webDir || (() => {
    const m = decodeURIComponent(outDirUrl.pathname).match(/\/(data\/.*)$/);
    return m ? m[1].replace(/\/?$/, "/") : "data/";
  })();

  // Um chunk por setId (arquivo = slug; colisão pós-slug ganha sufixo). O
  // diretório é recriado do zero pra não sobrar chunk órfão de set removido.
  const bySet = new Map();
  for (const c of cards) {
    const key = String(c.setId || c.set || "sem-set");
    if (!bySet.has(key)) bySet.set(key, []);
    bySet.get(key).push(c);
  }
  const setsDir = new URL("sets/", outDirUrl);
  await rm(setsDir, { recursive: true, force: true });
  await mkdir(setsDir, { recursive: true });
  const used = new Set();
  const manifestSets = [];
  for (const [setId, chunk] of bySet) {
    // Nome do chunk seguro pro Windows via winSafeName (CON/AUX/PRN/NUL/COM/LPT
    // são dispositivos reservados — ex.: Conflux do Magic = "con", que trava o
    // checkout/git no Windows; o CI Linux gera, mas o pull/rebase local quebra).
    // O manifest.file carrega o nome, então o cliente (que busca só por .file)
    // segue idêntico e o setId nos dados não muda.
    let f = winSafeName(slug(setId) || "set"), i = 2;
    const base = f;
    while (used.has(f)) f = `${base}-${i++}`;
    used.add(f);
    await writeFile(new URL(`${f}.json`, setsDir), JSON.stringify(chunk), "utf8");
    manifestSets.push(Object.assign({
      id: setId, name: chunk[0].set || String(setId), count: chunk.length,
      language: chunk[0].language || "en", file: `${dir}sets/${f}.json`
    }, setManifestMeta(chunk, pricing)));
  }
  await w("manifest.generated.js", "TCG_MANIFEST", { generatedAt: new Date().toISOString(), sets: manifestSets });

  // Índice de BUSCA (search-index.json): só o necessário pra achar a carta —
  // sem texto, sem imagem, sem preço. O construtor de decks precisa varrer nomes
  // do jogo inteiro; sem isto ele baixaria TODOS os chunks (Yu-Gi-Oh! tem 46k
  // cartas, Magic 97k). Achou a carta, aí sim baixa só o chunk dela.
  // Chaves curtas de propósito: o arquivo é servido a cada abertura do editor.
  //   i=id · n=nome · s=set · u=número · t=tipo · c=custo · k=cor · r=raridade
  // Set/tipo/raridade/cor repetem muito (um set name aparece em centenas de
  // cartas). Vão em DICIONÁRIO e a carta guarda só o índice — sem isso o arquivo
  // do Magic passaria de 10 MB. O cliente re-expande ao carregar.
  const COLOR_FIELDS = ["ink", "opColor", "color", "colorId", "types", "attribute"];
  const dicts = { s: [], t: [], r: [], k: [] };
  const dictPos = { s: new Map(), t: new Map(), r: new Map(), k: new Map() };
  const put = (key, value) => {
    const v = String(value);
    let i = dictPos[key].get(v);
    if (i === undefined) { i = dicts[key].length; dicts[key].push(v); dictPos[key].set(v, i); }
    return i;
  };
  const entries = cards.map((c) => {
    const e = { i: c.id, n: c.name };
    if (c.set) e.s = put("s", c.set);
    if (c.number) e.u = String(c.number);
    if (c.cardType != null && c.cardType !== "") e.t = put("t", c.cardType);
    if (c.cost != null && c.cost !== "") e.c = c.cost;          // numérico: não vale dicionário
    if (c.rarity) e.r = put("r", c.rarity);
    // Cor tem nome diferente por jogo (ink/opColor/color/types…): normaliza numa
    // chave só, senão o filtro do editor teria que conhecer cada jogo.
    for (const f of COLOR_FIELDS) { if (c[f] != null && c[f] !== "") { e.k = put("k", c[f]); break; } }
    return e;
  });
  await writeFile(new URL("search-index.json", outDirUrl), JSON.stringify({ d: dicts, c: entries }), "utf8");
}

// União preservadora: cartas do catálogo ANTERIOR que sumiram do novo são
// mantidas (append no fim). Carta indexada nunca some — API removeu = congela.
// Carta CONGELADA (a fonte parou de listar) conta a história do set do dia em
// que foi gravada: o nome do set, em especial. Quando a fonte conserta o nome
// das cartas que ainda lista, as congeladas ficavam com o antigo e o setId
// passava a ter DOIS nomes — e a tela de Sets só dá cartão a um deles. Caso
// real, 2026-11-11: a TCGdex entregava o SV4a com o nome do SV3a
// (レイジングサーフ) e passou a mandar o certo (シャイニートレジャーex) pras 320
// cartas que lista; as 40 que ela não lista (as "Mirror Holofoil" que o
// TCGCSV acrescentou) ficaram com o nome errado. Idem o WCS23 em 2026-11-08
// (1 carta em japonês, 29 em inglês).
// Então a congelada adota o nome que as cartas VIVAS do mesmo setId têm (o mais
// comum, se por acaso divergirem) e sai sem espaço nas pontas. Set sem nenhuma
// carta viva (a fonte largou o set inteiro) só perde o espaço. Devolve cópias:
// não mexe nas cartas de quem chamou.
export function alinhaSetDasCongeladas(congeladas, vivas) {
  const nomes = new Map();
  for (const c of vivas || []) {
    const nome = c && typeof c.set === "string" ? c.set.trim() : "";
    if (!nome || !c.setId) continue;
    const conta = nomes.get(c.setId) || new Map();
    conta.set(nome, (conta.get(nome) || 0) + 1);
    nomes.set(c.setId, conta);
  }
  const doSet = new Map();
  for (const [setId, conta] of nomes) {
    // Empate: o que apareceu primeiro (a ordem de inserção do Map).
    doSet.set(setId, [...conta].reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
  }
  return (congeladas || []).map((c) => {
    if (!c || typeof c.set !== "string") return c;
    const alvo = doSet.get(c.setId) || c.set.trim();
    return alvo === c.set ? c : { ...c, set: alvo };
  });
}

export function preserveMissingCards(previousCards, newCards) {
  const have = new Set((newCards || []).map((c) => c && c.id).filter(Boolean));
  return (previousCards || []).filter((c) => c && c.id && !have.has(c.id));
}

// Snapshot versionado (fontes-fã frágeis): lê/escreve data/vintage/<nome>.json.
// A regra de ouro: o build SEMPRE parte do snapshot; o fetch da fonte só
// ATUALIZA o snapshot quando responde e não regride (menos cartas = suspeito).
export async function readSnapshot(fileUrl) {
  try { return JSON.parse(await readFile(fileUrl, "utf8")); } catch { return null; }
}
export async function writeSnapshot(fileUrl, snap) {
  await mkdir(new URL("./", fileUrl), { recursive: true });
  await writeFile(fileUrl, JSON.stringify(snap, null, 1), "utf8");
}
export function snapshotCardCount(snap) {
  return (snap && snap.sets || []).reduce((n, s) => n + (s.cards ? s.cards.length : 0), 0);
}
