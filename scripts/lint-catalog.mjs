// Lint dos catálogos gerados — roda no deploy DEPOIS dos syncs, pra corrupção
// não ir pro ar em silêncio (os syncs têm "|| echo" de resiliência; o lint é o
// contrapeso que FALHA alto em erro duro).
//
//   node scripts/lint-catalog.mjs                # todos os jogos
//   node scripts/lint-catalog.mjs --update-baseline  # regrava a régua (rodar local e commitar)
//   node scripts/lint-catalog.mjs --aceitar-mudanca-de-id   # libera id que sumiu/repontou
//
// Erro DURO (exit 1): ids duplicados, carta sem id/nome/set, catálogo zerado
//   OU não lido quando a régua diz que havia cartas (scripts/lib/regua-catalogo.mjs;
//   de 1 a 99 cartas vale o atalho de amostra), set cujo setLogo é a imagem de uma
//   carta dele (contrato 3 do CATALOGO: sem logo próprio, setLogo "" e a tela
//   mostra o nome), e — a trava que importa pras CONTAS —
//   id publicado que SUMIU ou passou a apontar pra outra carta.
// AVISO (exit 0): contagem caiu vs a régua (data/catalog-baseline.json), % de
//   imagem baixou muito, id renumerado, id de produto do TCGplayer que a fonte
//   mudou de set (mesma carta) — pode ser legítimo, então não bloqueia, mas
//   fica gritante no log do deploy. Set do Naruto Mythos sem pin também é aviso,
//   e vira ::warning:: no Actions: aparece nos checks da PR sem reprovar.
//
// POR QUE A ESTABILIDADE DE ID É ERRO DURO: coleção, wishlist, decks, binders,
// vendas e custos são todos indexados por cardId — no localStorage de cada
// pessoa e no blob da nuvem. O catálogo é a ÚNICA ponte entre esse id e uma
// carta de verdade. Então um id que some faz a carta desaparecer da conta (e
// voltar como "nova" quando a pessoa readiciona = duplicada), e um id que passa
// a apontar pra outra carta troca a carta da pessoa em silêncio — inclusive por
// uma de outro idioma, que é o sintoma que já foi reportado. Nenhum dos dois é
// consertável depois do deploy: a régua tem que barrar ANTES.
import { readFile, writeFile, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolveMergedId } from "./lib/set-supersede.mjs";
import { classificaMudanca, assinatura, idiomaDe, numDe, setIdsComVariosNomes } from "./lib/id-stability.mjs";
import { avaliaRegua, medeCatalogo } from "./lib/regua-catalogo.mjs";
import { setsComLogoDeCarta } from "./lib/logo-de-carta.mjs";
import { setsSemPin } from "./sync-narutomythos.mjs";

const ROOT = new URL("../", import.meta.url);
const BASELINE = new URL("data/catalog-baseline.json", ROOT);
const GAMES = { pokemon: "data/", lorcana: "data/lorcana/", onepiece: "data/onepiece/", magic: "data/magic/", fab: "data/fab/", gundam: "data/gundam/", swu: "data/swu/", cyberpunk: "data/cyberpunk/", sorcery: "data/sorcery/", dbfw: "data/dbfw/", dbs: "data/dbs/", ygo: "data/ygo/", digimon: "data/digimon/", riftbound: "data/riftbound/", unionarena: "data/unionarena/", naruto: "data/naruto/", hxh: "data/hxh/", dbc: "data/dbc/", dbsb: "data/dbsb/", dbva: "data/dbva/", dbbw: "data/dbbw/", dbz: "data/dbz/", wow: "data/wow/", lotr: "data/lotr/", harrypotter: "data/harrypotter/", weiss: "data/weiss/", mbc: "data/mbc/", cdm: "data/cdm/", gcd: "data/gcd/", gw: "data/gw/", seiya: "data/seiya/", seiyatc: "data/seiyatc/", seiyacr: "data/seiyacr/", fma: "data/fma/", pcd: "data/pcd/", pcda: "data/pcda/", narutocg: "data/narutocg/", godzilla: "data/godzilla/", fftcg: "data/fftcg/", grandarchive: "data/grandarchive/", hololive: "data/hololive/", shadowverse: "data/shadowverse/", vanguard: "data/vanguard/", duelmasters: "data/duelmasters/", narutomythos: "data/narutomythos/", narutokayou: "data/narutokayou/", herorush: "data/herorush/", ikorr: "data/ikorr/", palworld: "data/palworld/", narutoboruto: "data/narutoboruto/", narutotc: "data/narutotc/", jump: "data/jump/" };
const UPDATE = process.argv.includes("--update-baseline");
const ACEITA_ID = process.argv.includes("--aceitar-mudanca-de-id");

async function readCards(dir) {
  // Pokémon não tem cards.js de verdade: em produção são os CHUNKS
  // (data/sets/<idioma>/<set>.json) e o cards.js versionado é só uma amostra de
  // 13 cartas pro dev. Ler a amostra deixava justamente o maior catálogo do
  // site (52 mil cartas, 5 idiomas, o único que recebe cartas injetadas pela
  // PPT) FORA de toda checagem — id duplicado passava batido aqui.
  let deCards = null;
  try {
    const t = await readFile(new URL(dir + "cards.js", ROOT), "utf8");
    const g = { window: {} };
    new Function("window", t)(g.window);
    deCards = g.window.TCG_CARDS || null;
  } catch { /* sem cards.js: só chunks */ }
  // Só cai nos chunks quando o cards.js não serve como catálogo (ausente ou
  // amostra): pros outros jogos ele continua sendo a fonte que a régua conhece.
  if (deCards && deCards.length >= 100) return deCards;
  const porChunks = await readChunks(dir);
  return (porChunks && porChunks.length) ? porChunks : deCards;
}

// Chunks de set: <dir>sets/*.json (magic, ygo) ou <dir>sets/<idioma>/*.json
// (Pokémon). Devolve null quando o jogo não usa chunks.
async function readChunks(dir) {
  const base = new URL(dir + "sets/", ROOT);
  let entradas;
  try { entradas = await readdir(base, { withFileTypes: true }); } catch { return null; }
  const arquivos = [];
  for (const e of entradas) {
    if (e.isDirectory()) {
      try { (await readdir(new URL(e.name + "/", base))).forEach((f) => { if (f.endsWith(".json")) arquivos.push(`${e.name}/${f}`); }); }
      catch { /* subpasta ilegível: segue */ }
    } else if (e.name.endsWith(".json")) arquivos.push(e.name);
  }
  if (!arquivos.length) return null;
  const cards = [];
  for (const f of arquivos) {
    try {
      const arr = JSON.parse(await readFile(new URL(f, base), "utf8"));
      if (Array.isArray(arr)) cards.push(...arr);
    } catch { /* chunk ilegível vira "carta quebrada" pela contagem que não veio */ }
  }
  return cards;
}

const errors = [];
const warnings = [];
const lidos = {};   // jogo -> cartas já lidas no laço principal
let baseline = {};
try { baseline = JSON.parse(await readFile(BASELINE, "utf8")); } catch { /* primeira rodada */ }
const nextBaseline = {};

for (const [game, dir] of Object.entries(GAMES)) {
  const cards = await readCards(dir);
  const base = baseline[game];
  // A decisão da régua mora em scripts/lib/regua-catalogo.mjs (testada). Antes
  // daqui, catálogo vazio caía no atalho de "amostra" e catálogo ausente era
  // pulado calado — a trava de "ZEROU" nunca disparava (22/11/2026).
  const regua = avaliaRegua(game, cards, base);
  errors.push(...regua.errors);
  warnings.push(...regua.warnings);
  if (!cards) {
    console.log(`  ${game}: sem catálogo${regua.errors.length ? " — ERRO: a régua diz que havia cartas" : " (ok se o jogo ainda não tem dados)"}`);
    continue;   // sem catálogo lido não há o que gravar na régua: a entrada antiga fica
  }

  // Erros duros: integridade básica.
  const { sets, imgPct, dupes, broken } = medeCatalogo(cards);
  if (dupes) errors.push(`${game}: ${dupes} id(s) duplicado(s)`);
  if (broken) errors.push(`${game}: ${broken} carta(s) sem id/nome/set`);

  // Contrato 3 do docs/CATALOGO.md: set sem logo próprio fica com setLogo ""
  // e a tela mostra o NOME; ilustração de carta no lugar do logo é o que a
  // regra proíbe (o One Piece Carddass fazia isso até 2026-11-28). Erro duro,
  // porque o sync que faz isso é código nosso, não dado de fonte: quem barra é
  // este lint e o teste tests/logo-de-carta.test.mjs.
  for (const s of setsComLogoDeCarta(cards)) {
    errors.push(`${game}: set "${s.set}" (${s.setId}) usa a imagem de uma carta como setLogo (${s.logo}; ${s.cartas} carta(s)) — sem logo próprio o setLogo fica "" e a tela mostra o nome (contrato 3 do docs/CATALOGO.md)`);
  }

  // Um setId = um set. AVISO, não erro, de propósito: o lint roda no build
  // completo e um erro aqui derruba o deploy inteiro. Carta congelada pelo
  // preserveMissingCards guarda o nome antigo do set, e um set renomeado na
  // fonte cairia aqui sem ser o bug. Quem impede o bug de voltar pelo código
  // é o teste tests/setid-unico.test.mjs (todo sync que tira o setId da
  // abreviação passa pelo desempate); isto é o retrato no dado.
  for (const [sig, nomes] of setIdsComVariosNomes(cards)) {
    // No Godzilla cada grupo tem código fixo, inclusive os starters de reimpressões.
    (game === "godzilla" ? errors : warnings).push(`${game}: setId "${sig}" com ${nomes.length} nomes de set (${nomes.slice(0, 3).map(([n, q]) => `${n}: ${q}`).join(" · ")}) — só um deles ganha cartão na tela de Sets`);
  }

  // Set novo do Naruto Mythos, que entrou pela fonte com o nome dela e sem data
  // (o SETS do sync não o conhece). O id e o setId já são os definitivos, então
  // não há o que barrar: falta só conferir nome e data no site oficial. O
  // snapshot do catálogo não roda o CI, e um erro aqui cairia na PR seguinte,
  // que não tem culpa (foi o que o Set 3 fez em 01/01/2027, pelo teste).
  if (game === "narutomythos") {
    for (const s of setsSemPin(cards)) {
      const msg = `${game}: set "${s.set}" (${s.setId}, ${s.cartas} carta(s)) sem pin — conferir nome e data no site oficial e pôr ${s.chave} no SETS do scripts/sync-narutomythos.mjs`;
      warnings.push(msg);
      if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Set novo sem pin::${msg}`);
    }
  }
  lidos[game] = cards;                        // reaproveitado pela trava de id
  const sample = regua.amostra;
  // Amostra ou catálogo vazio com régua: a régua antiga fica (regravar com o
  // número ruim apagaria o que a trava acabou de acusar).
  nextBaseline[game] = base && (sample || regua.errors.length) ? base : { cards: cards.length, sets, imgPct };
  console.log(`  ${game}: ${cards.length} cartas · ${sets} sets · ${imgPct}% com imagem${sample ? " (amostra: régua não aplicada)" : ""}`);
}

// ── Estabilidade de ID ──────────────────────────────────────────────────────
// Compara o catálogo recém-gerado com o PUBLICADO (o que está no HEAD do git —
// o deploy versiona o catálogo validado a cada build). Duas perguntas, as duas
// sobre a conta de quem já coleciona:
//   1. algum id que existia SUMIU?           -> carta some da coleção da pessoa
//   2. algum id passou a apontar pra OUTRA carta (idioma/número/set)?
//                                            -> a carta da pessoa vira outra
// Só os arquivos que MUDARAM entram na conta (o resto não tem como perder id),
// mas o "sumiu" é conferido contra o catálogo NOVO INTEIRO: carta que trocou de
// chunk (mudou de set/idioma no arquivo) não é sumiço.
await checarEstabilidadeDeId();

async function checarEstabilidadeDeId() {
  const cwd = fileURLToPath(ROOT);
  const git = (args) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });
  let mudados;
  try { mudados = git(["diff", "--name-only", "HEAD", "--", "data"]).split("\n").map((s) => s.trim()).filter(Boolean); }
  catch (e) {
    warnings.push("estabilidade de id: sem git (ou sem HEAD) — checagem pulada");
    return;
  }
  // Só arquivo de catálogo: chunk de set ou cards.js. O resto de data/ (preço,
  // índice, logo) não define id de carta.
  const ehCatalogo = (f) => /^data\/(sets\/[^/]+\/[^/]+\.json|[a-z0-9]+\/sets\/[^/]+\.json|[a-z0-9]+\/cards\.js|cards\.js)$/.test(f);
  const jogoDe = (f) => (f.startsWith("data/sets/") || f === "data/cards.js" ? "pokemon" : f.split("/")[1]);
  const alvos = mudados.filter(ehCatalogo);
  if (!alvos.length) { console.log("\n  estabilidade de id: nenhum arquivo de catálogo mudou"); return; }

  const parse = (nome, texto) => {
    if (nome.endsWith(".json")) { const a = JSON.parse(texto); return Array.isArray(a) ? a : []; }
    const g = { window: {} };
    new Function("window", texto)(g.window);
    return g.window.TCG_CARDS || [];
  };
  // IDENTIDADE = idioma + set (número é só aviso) — com a exceção do id que é
  // productId do TCGplayer, que a fonte muda de set sem virar outra carta. A
  // régua inteira mora em scripts/lib/id-stability.mjs (testada).
  // O nome do set vai junto: o classificaMudanca descarta o qualificador que só
  // repete o nome de um dos dois sets ("Fury Rune (Vendetta)", 12/11/2026).
  const resumo = (c) => ({ language: idiomaDe(c), setId: c.setId || "", set: c.set || "", number: numDe(c), name: c.name || "" });
  // De-para de id (data/card-id-merges.json, escrito pelo retire-imported-sets):
  // set que entrou por import e que a TCGdex publicou com outro setId tem os ids
  // APOSENTADOS de propósito, e o app migra a conta de quem marcou (ID_MERGES no
  // shared.js). Id com destino vivo no catálogo novo não é perda — sem esta
  // exceção a aposentadoria, que agora é automática, derrubava o deploy.
  let merges = {};
  try { merges = JSON.parse(await readFile(new URL("data/card-id-merges.json", ROOT), "utf8")); } catch { /* nenhum set aposentado */ }
  // Linha que virou JOGO próprio: o id fica o mesmo e muda de catálogo. O
  // Miracle Battle saiu do One Piece, do Naruto e do HxH pro mbc em
  // 2026-10-01, e o app leva a conta de quem marcou (moveMiracleBattle no
  // shared.js). Id com prefixo daqui que existe no catálogo de destino não é
  // perda.
  // O Gundam Carddass foi linha do gundam por algumas horas (10/11/2026) e
  // virou o jogo gcd, com os mesmos ids.
  // O NARUTO CARD GAME de 2027 foi a linha nrt-ncg- do naruto até 11/11/2026 e
  // virou o jogo narutocg, com os mesmos ids.
  // Super Battle, Visual Adventure e Super Barcode Wars foram séries do dbc
  // (12/11/2026, PR #299) e viraram os jogos dbsb, dbva e dbbw no dia
  // seguinte, com os mesmos ids (dbc-sb01-1…).
  const MUDOU_DE_JOGO = { "op-mb-": "mbc", "nrt-mb-": "mbc", "hxh-mb-": "mbc", "gcd-": "gcd", "nrt-ncg-": "narutocg", "dbc-sb": "dbsb", "dbc-va": "dbva", "dbc-bw": "dbbw" };
  const destinoDe = async (id) => {
    const pre = Object.keys(MUDOU_DE_JOGO).find((p) => id.startsWith(p));
    if (!pre) return null;
    const jogo = MUDOU_DE_JOGO[pre];
    lidos[jogo] = lidos[jogo] || await readCards(GAMES[jogo]);
    return (lidos[jogo] || []).some((c) => c && c.id === id) ? jogo : null;
  };

  const antes = {};   // jogo -> Map(id -> assinatura), lido do HEAD
  for (const f of alvos) {
    const jogo = jogoDe(f);
    let texto;
    try { texto = git(["show", `HEAD:${f}`]); } catch { continue; }   // arquivo NOVO: nada a perder
    let cartas;
    try { cartas = parse(f, texto); } catch { continue; }
    antes[jogo] = antes[jogo] || new Map();
    for (const c of cartas) if (c && c.id) antes[jogo].set(c.id, resumo(c));
  }

  let achou = false;
  for (const jogo of Object.keys(antes)) {
    const cards = lidos[jogo] || await readCards(GAMES[jogo] || `data/${jogo}/`);
    if (!cards || !cards.length) { warnings.push(`${jogo}: estabilidade de id não checada (catálogo novo não lido)`); continue; }
    const agora = new Map();
    for (const c of cards) if (c && c.id) agora.set(c.id, resumo(c));
    const sumidos = [], repontados = [], renumerados = [], movidos = [], migrados = [], mudaramDeJogo = [];
    for (const [id, antigo] of antes[jogo]) {
      const nova = agora.get(id);
      if (!nova) {
        const alvo = resolveMergedId(id, merges);
        if (alvo && agora.has(alvo)) migrados.push(id);
        else if (await destinoDe(id)) mudaramDeJogo.push(id);
        else sumidos.push(id);
        continue;
      }
      const tipo = classificaMudanca(jogo, id, antigo, nova);
      if (tipo === "repontado") repontados.push(`${id} (${assinatura(antigo)} -> ${assinatura(nova)})`);
      else if (tipo === "movido") movidos.push(`${id} (${antigo.setId} -> ${nova.setId}${antigo.name !== nova.name ? `, "${antigo.name}" -> "${nova.name}"` : ""})`);
      else if (tipo === "renumerado") renumerados.push(`${id} (nº ${antigo.number} -> ${nova.number})`);
    }
    const lista = (arr) => arr.slice(0, 10).join(", ") + (arr.length > 10 ? `, +${arr.length - 10}` : "");
    if (migrados.length) console.log(`  estabilidade de id: ${jogo} — ${migrados.length} id(s) aposentado(s) COM de-para (a conta de quem marcou migra): ${lista(migrados)}`);
    if (mudaramDeJogo.length) console.log(`  estabilidade de id: ${jogo} — ${mudaramDeJogo.length} id(s) mudaram de JOGO, com o mesmo id (a conta de quem marcou migra): ${lista(mudaramDeJogo)}`);
    if (sumidos.length) { achou = true; (ACEITA_ID ? warnings : errors).push(`${jogo}: ${sumidos.length} id(s) PUBLICADO(S) sumiram do catálogo — some da coleção de quem tem: ${lista(sumidos)}`); }
    if (repontados.length) { achou = true; (ACEITA_ID ? warnings : errors).push(`${jogo}: ${repontados.length} id(s) passaram a apontar pra OUTRA carta (idioma/set): ${lista(repontados)}`); }
    if (movidos.length) warnings.push(`${jogo}: ${movidos.length} id(s) o TCGplayer mudou de set (mesmo produto, mesmo nome ou só qualificador a mais/a menos — a carta de quem tem não muda): ${lista(movidos)}`);
    if (renumerados.length) warnings.push(`${jogo}: ${renumerados.length} id(s) mudaram de número (mesma carta?): ${lista(renumerados)}`);
    if (!sumidos.length && !repontados.length) {
      const extras = [movidos.length && `${movidos.length} mudado(s) de set na fonte`, renumerados.length && `${renumerados.length} renumerado(s)`].filter(Boolean);
      console.log(`  estabilidade de id: ${jogo} ok (${antes[jogo].size} ids conferidos${extras.length ? `, ${extras.join(", ")}` : ""})`);
    }
  }
  if (achou && !ACEITA_ID) console.log("\n  (mudança intencional? rode com --aceitar-mudanca-de-id — mas confira antes quem perde carta.)");
}

if (UPDATE) {
  // Jogo sem catálogo local (o .gitignore não versiona o cards.js de todos)
  // mantém a régua que já estava: regravar do zero apagaria a linha dele.
  await writeFile(BASELINE, JSON.stringify(Object.assign({}, baseline, nextBaseline), null, 1), "utf8");
  console.log("  régua atualizada: data/catalog-baseline.json (commitar).");
}
if (warnings.length) { console.log(`\n⚠ ${warnings.length} AVISO(S):`); warnings.forEach((w) => console.log("   - " + w)); }
if (errors.length) { console.log(`\n✖ ${errors.length} ERRO(S) DURO(S):`); errors.forEach((e) => console.log("   - " + e)); process.exit(1); }
console.log("\n✓ catálogos íntegros");
