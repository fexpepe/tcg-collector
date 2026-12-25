// sync-ppt sem crédito: cota do dia esgotada e o modo --so-cache.
//
// O teste existe por causa de 30/09/2026: cinco builds completos no mesmo dia
// (três da main, dois de preview de branch) somaram os 20.000 créditos da PPT.
// O build seguinte levou "PPT 429: Daily rate limit exceeded" no primeiro /sets
// — o único ppt() sem try em volta — e o sync saiu com exit 1: deploy parado.
// O anterior, que bateu na cota no meio, tinha perdido o preço/graded das
// cartas curadas (Ancient Mew), porque elas não tinham cache.
//
// Roda o script DE VERDADE numa raiz de mentira (cópia de scripts/sync-ppt.mjs
// e scripts/lib), com o fetch trocado via --import: a PPT responde o erro
// escolhido e a "produção" devolve um manifest com dois sets JP. Conta as
// chamadas à PPT pra travar que o 429 diário não é repetido.
// Roda com: node --test tests/
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");

// fetch falso: a PPT responde conforme PPT_FALSA — "diario" (padrão: 429
// "Daily rate limit exceeded"), "minuto" (429 do limite por minuto) ou "401"
// (token revogado); produção = um manifest com SV4a e SV9 (JP); o resto 404.
// "grupo" é a PPT com crédito: só o grupo 23779 tem cartas (o ppt-grupo.json da
// raiz), e o manifest de produção é o de antes da aposentadoria do svpj.
// Imprime no stderr, ao sair, quantas vezes a PPT foi chamada. O setTimeout
// vira 0: o MIN_GAP de 10,5s e o backoff de 8s não entram no tempo do teste.
const FETCH_FALSO = `
import { readFileSync } from "node:fs";
let chamadasPpt = 0;
process.on("exit", () => process.stderr.write("CHAMADAS_PPT=" + chamadasPpt + String.fromCharCode(10)));
const setTimeoutReal = globalThis.setTimeout;
globalThis.setTimeout = (fn, _ms, ...a) => setTimeoutReal(fn, 0, ...a);
const RESPOSTAS = {
  diario: [429, "Too Many Requests", "Daily rate limit exceeded"],
  minuto: [429, "Too Many Requests", "Rate limit exceeded"],
  401: [401, "Unauthorized", "Invalid API key"]
};
globalThis.fetch = async (url) => {
  url = String(url);
  if (url.startsWith("https://www.pokemonpricetracker.com/")) {
    chamadasPpt++;
    if (process.env.PPT_FALSA === "grupo") {
      process.stderr.write("PEDIU " + url + String.fromCharCode(10));
      const data = new URL(url).searchParams.get("setId") === "23779" ? JSON.parse(readFileSync("ppt-grupo.json", "utf8")) : [];
      return new Response(JSON.stringify({ data, metadata: { hasMore: false } }), { headers: { "content-type": "application/json" } });
    }
    const [status, statusText, error] = RESPOSTAS[process.env.PPT_FALSA || "diario"];
    return new Response(JSON.stringify({ error }), { status, statusText, headers: { "content-type": "application/json" } });
  }
  if (url.endsWith("/data/manifest.generated.js")) {
    if (process.env.PPT_FALSA === "grupo") return new Response('window.TCG_MANIFEST = {"sets":[{"id":"svpj","language":"ja"},{"id":"SV-P","language":"ja"}]};');
    return new Response('window.TCG_MANIFEST = {"sets":[{"id":"SV4a","language":"ja"},{"id":"SV9","language":"ja"}]};');
  }
  return new Response("", { status: 404 });
};
`;

// Cada raiz de mentira leva uma cópia de scripts/lib: apaga tudo no fim.
const raizes = [];
after(() => { for (const d of raizes) rmSync(d, { recursive: true, force: true }); });

// Monta a raiz de mentira. `cache`: { arquivo: conteúdo } dentro de
// data/.cache/ppt/; `artefato`: conteúdo pros dois .generated.json (ou nada);
// `chunks`: { "ja/SV9.json": [cartas] } dentro de data/sets/; `dados`: outros
// arquivos do data/ (o pin e o de-para) e o ppt-grupo.json, na raiz.
function montaRaiz({ cache = {}, artefato = null, chunks = {}, dados = {}, grupo = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "sync-ppt-"));
  raizes.push(dir);
  mkdirSync(join(dir, "scripts"), { recursive: true });
  cpSync(join(raiz, "scripts", "sync-ppt.mjs"), join(dir, "scripts", "sync-ppt.mjs"));
  cpSync(join(raiz, "scripts", "lib"), join(dir, "scripts", "lib"), { recursive: true });
  // O que o scripts/lib divide com a borda: a tabela de apelidos (sync-common) e a
  // regra do id aposentado (set-supersede). Os dois sem import nenhum.
  mkdirSync(join(dir, "functions", "_lib"), { recursive: true });
  for (const f of ["apelidos-jp.js", "id-merges.js"]) cpSync(join(raiz, "functions", "_lib", f), join(dir, "functions", "_lib", f));
  mkdirSync(join(dir, "data", ".cache", "ppt", "sets"), { recursive: true });
  for (const [nome, corpo] of Object.entries(cache)) {
    writeFileSync(join(dir, "data", ".cache", "ppt", nome), JSON.stringify(corpo), "utf8");
  }
  for (const [nome, cartas] of Object.entries(chunks)) {
    mkdirSync(dirname(join(dir, "data", "sets", nome)), { recursive: true });
    writeFileSync(join(dir, "data", "sets", nome), JSON.stringify(cartas), "utf8");
  }
  for (const [nome, corpo] of Object.entries(dados)) writeFileSync(join(dir, "data", nome), JSON.stringify(corpo), "utf8");
  if (grupo) writeFileSync(join(dir, "ppt-grupo.json"), JSON.stringify(grupo), "utf8");
  if (artefato) {
    writeFileSync(join(dir, "data", "ppt-prices.generated.json"), artefato.precos, "utf8");
    writeFileSync(join(dir, "data", "ppt-newcards.generated.json"), artefato.novas, "utf8");
  }
  writeFileSync(join(dir, "fetch-falso.mjs"), FETCH_FALSO, "utf8");
  return dir;
}

// Roda o sync; devolve { ok, saida, chamadas, precos, novas }.
function roda(dir, args = [], pptFalsa = "diario") {
  const argv = ["--import", pathToFileURL(join(dir, "fetch-falso.mjs")).href, join(dir, "scripts", "sync-ppt.mjs"), "--budget", "8000", "--graded", ...args];
  const p = spawnSync(process.execPath, argv, { cwd: dir, encoding: "utf8", env: { ...process.env, PPT_API_TOKEN: "falso", PPT_FALSA: pptFalsa } });
  const saida = `${p.stdout || ""}${p.stderr || ""}`;
  const m = saida.match(/CHAMADAS_PPT=([0-9]+)/);
  const ler = (f) => { const c = join(dir, "data", f); return existsSync(c) ? readFileSync(c, "utf8") : null; };
  return { ok: p.status === 0, saida, chamadas: m ? Number(m[1]) : null, precos: ler("ppt-prices.generated.json"), novas: ler("ppt-newcards.generated.json") };
}

// Carta sintetizada mínima (o que o cache por set guarda em newCards).
const nova = (id) => ({ id, name: id, number: "1", setId: id.split("-")[0], language: "ja", image: "x", _new: true });

// Cache de set VENCIDO (t: 0): sem a cota, é o que existe — e tem de ir pro artefato.
const CACHE_COMPLETO = {
  "sets.json": { v: 4, t: 0, m: [["SV4A", 111]] },
  "sets/SV4a.json": { t: 0, entries: { "SV4a-1-ja": { u: 1.5 } }, newCards: [nova("SV4a-999-ja")] },
  "sets/enfill-swsh9.json": { t: 0, entries: { "swsh9-TG08": { u: 3.95 } }, newCards: [] },
  "sets/en-base1.json": { t: 0, entries: { "base1-4": { g: { 10: { s: 14800 } } } } },
  "sets/jpimport-M5.json": { t: 0, newCards: [nova("M5-1-ja")] },
  "sets/curado-amew-1.json": { t: 0, entry: { u: 527.22 }, card: { id: "amew-1", name: "Ancient Mew", setId: "amew", _new: true } }
};

test("cota do dia esgotada: sai com sucesso, sem repetir o 429, e monta o artefato do cache", () => {
  const dir = montaRaiz({ cache: CACHE_COMPLETO });
  const r = roda(dir);
  assert.equal(r.ok, true, `o sync devia sair com 0: ${r.saida}`);
  const precos = JSON.parse(r.precos);
  assert.deepEqual(precos["SV4a-1-ja"], { u: 1.5 }, "set JP do cache");
  assert.deepEqual(precos["swsh9-TG08"], { u: 3.95 }, "fill EN do cache");
  assert.ok(precos["base1-4"] && precos["base1-4"].g, "graded EN do cache");
  assert.deepEqual(precos["amew-1"], { u: 527.22 }, "curada do cache (antes sumia)");
  const ids = JSON.parse(r.novas).map((c) => c.id).sort();
  assert.deepEqual(ids, ["M5-1-ja", "SV4a-999-ja", "amew-1"]);
  assert.ok(r.saida.includes("::warning::PPT: cota da PPT esgotada"), r.saida);
  // Uma chamada só no run inteiro: o /sets que levou o 429. Repetir o diário
  // custava 3×8s por chamada, até o teto de tempo do run.
  assert.equal(r.chamadas, 1, r.saida);
});

test("sem mapa de sets (nem cache dele) e cota esgotada: os sets JP saem do cache mesmo assim", () => {
  const { "sets.json": _semMapa, ...semMapa } = CACHE_COMPLETO;
  const dir = montaRaiz({ cache: semMapa });
  const r = roda(dir);
  assert.equal(r.ok, true, r.saida);
  // Antes o set sem pptId dava "sem equivalente na PPT" e o cache era ignorado.
  assert.deepEqual(JSON.parse(r.precos)["SV4a-1-ja"], { u: 1.5 });
  assert.ok(JSON.parse(r.novas).some((c) => c.id === "SV4a-999-ja"));
});

test("--so-cache com o artefato já no disco: não chama a PPT e não mexe nele", () => {
  const artefato = { precos: '{"sentinela":{"u":1}}', novas: "[]" };
  const dir = montaRaiz({ cache: CACHE_COMPLETO, artefato });
  const r = roda(dir, ["--so-cache"]);
  assert.equal(r.ok, true, r.saida);
  assert.equal(r.chamadas, 0, r.saida);
  assert.equal(r.precos, artefato.precos);
  assert.equal(r.novas, artefato.novas);
  assert.ok(!r.saida.includes("::warning::"), r.saida);
});

test("--so-cache sem artefato: remonta do cache sem chamar a PPT e sem aviso", () => {
  const dir = montaRaiz({ cache: CACHE_COMPLETO });
  const r = roda(dir, ["--so-cache"]);
  assert.equal(r.ok, true, r.saida);
  assert.equal(r.chamadas, 0, r.saida);
  assert.deepEqual(JSON.parse(r.precos)["SV4a-1-ja"], { u: 1.5 });
  assert.ok(JSON.parse(r.novas).some((c) => c.id === "amew-1"));
  assert.ok(!r.saida.includes("::warning::"), r.saida);
});

test("cota esgotada e cache vazio: o artefato que veio do build não vira um vazio", () => {
  const artefato = { precos: '{"sentinela":{"u":1}}', novas: '[{"id":"x"}]' };
  const dir = montaRaiz({ artefato });
  const r = roda(dir);
  assert.equal(r.ok, true, r.saida);
  assert.equal(r.precos, artefato.precos);
  assert.equal(r.novas, artefato.novas);
});

test("/sets com 401 (não é a cota): segue com o mapa vencido e deixa aviso no resumo", () => {
  const dir = montaRaiz({ cache: CACHE_COMPLETO });
  const r = roda(dir, [], "401");
  assert.equal(r.ok, true, r.saida);
  assert.ok(r.saida.includes("usando o de 1970-01-01"), `devia cair no mapa vencido: ${r.saida}`);
  assert.ok(r.saida.includes("::warning::PPT: /sets falhou (PPT 401: Invalid API key)"), r.saida);
  assert.ok(!r.saida.includes("cota da PPT esgotada"), r.saida);
  assert.deepEqual(JSON.parse(r.precos)["SV4a-1-ja"], { u: 1.5 });
});

test("429 por minuto que sobrevive ao backoff falha só aquela chamada, não o run", () => {
  const dir = montaRaiz({ cache: CACHE_COMPLETO });
  const r = roda(dir, [], "minuto");
  assert.equal(r.ok, true, r.saida);
  assert.ok(!r.saida.includes("cota da PPT esgotada"), r.saida);
  // 4 tentativas (1 + 3 retries) por chamada: o /sets e, depois dele, as
  // curadas e o import com id fixo ainda tentam. Só-cache pararia em 4.
  assert.ok(r.chamadas > 4, `devia seguir tentando depois do /sets (chamadas: ${r.chamadas})`);
  assert.deepEqual(JSON.parse(r.precos)["amew-1"], { u: 527.22 }, "curada do cache quando a chamada falha");
});

test("cota que acaba no meio da descoberta de set não grava o negativo", () => {
  // Mapa FRESCO sem o SV9: a primeira chamada à PPT é a busca da descoberta
  // (o SV9 tem chunk local), e é ela que leva o 429 diário.
  const cache = { ...CACHE_COMPLETO, "sets.json": { v: 4, t: Date.now(), m: [["SV4A", 111]] } };
  const dir = montaRaiz({ cache, chunks: { "ja/SV9.json": [{ id: "SV9-1-ja", name: "Pikachu", pokemonName: "Pikachu", dexId: 25 }] } });
  const r = roda(dir);
  assert.equal(r.ok, true, r.saida);
  assert.equal(r.chamadas, 1, r.saida);
  const arq = join(dir, "data", ".cache", "ppt", "discovered.json");
  const negativos = existsSync(arq) ? JSON.parse(readFileSync(arq, "utf8")).n || {} : {};
  // Com o negativo gravado, o SV9 ficaria 14 dias sem ser procurado de novo.
  assert.equal("SV9" in negativos, false, "negativo gravado sem o set ter sido de fato procurado");
});

// O `svpj` era importado daqui a cada rodada (25/12/2026). Aposentado, ele não
// volta nem com o cache dele no disco, e o grupo passa a servir o SV-P.
const noGrupo = (produto, numero, name, preco) => ({
  tcgPlayerId: String(produto), setId: 23779, setName: "SV-P Promotional Cards", name, cardNumber: numero,
  prices: { market: preco, variants: { Holofoil: { "Near Mint Holofoil - Japanese": { price: preco } } } },
  imageCdnUrl400: `https://tcgplayer-cdn.tcgplayer.com/product/${produto}_in_400x400.jpg`,
  ebay: { salesByGrade: { psa10: { count: 3, medianPrice: preco * 4, smartMarketPrice: { price: preco * 5 } } } }
});
const PIN_SVPJ = { ja: { produtos: { 587815: "SV-P-057-zh-tw" } }, jaImport: [{ setId: "svpj", grupo: 23779 }] };
const GRUPO_SVP = [
  noGrupo(587758, "001/SV-P", "Pikachu - 001/SV-P", 12.5),
  noGrupo(587814, "057/SV-P", "Penny - 057/SV-P", 1.5),
  noGrupo(587815, "057/SV-P", "Taipei's Pikachu - 057/SV-P", 119.46)
];
const CHUNK_SVP = { "ja/SV-P.json": ["001", "057"].map((n) => ({ id: `SV-P-${n}-ja`, name: "ピカチュウ", number: n, setId: "SV-P", set: "SV-P", language: "ja" })) };

test("set aposentado não volta: o grupo dele dá preço e nota ao que ficou, sem a foto", () => {
  const dir = montaRaiz({
    chunks: CHUNK_SVP, grupo: GRUPO_SVP,
    dados: { "tcgcsv-set-map.json": PIN_SVPJ, "card-id-merges.json": { sets: [{ from: "svpj", to: "SV-P", lang: "ja" }] } },
    cache: { "sets/jpimport-svpj.json": { t: Date.now(), newCards: [nova("svpj-001-ja")] }, "sets/svpj.json": { t: Date.now(), entries: { "svpj-001-ja": { u: 1 } }, newCards: [] } }
  });
  const r = roda(dir, [], "grupo");
  assert.equal(r.ok, true, r.saida);
  assert.deepEqual(JSON.parse(r.novas).filter((c) => /^(svpj|SV-P)-/.test(c.id)), [], "nenhuma carta criada nos dois sets");
  const precos = JSON.parse(r.precos);
  assert.equal(precos["svpj-001-ja"], undefined);
  assert.equal(precos["SV-P-001-ja"].u, 12.5);
  assert.equal(precos["SV-P-001-ja"].g["10"].s, 62.5, "a nota PSA, que o SV-P nunca teve");
  assert.equal(precos["SV-P-001-ja"].img, undefined);
  // O produto que a TCGplayer guarda com o número de outra carta vai pra dele.
  assert.equal(precos["SV-P-057-ja"].u, 1.5);
  assert.equal(precos["SV-P-057-zh-tw"].u, 119.46);
  assert.equal(r.saida.split("PEDIU ").filter((l) => l.includes("setId=23779")).length, 1, "o grupo é pago uma vez só");
});

test("enquanto a TCGdex não publica o set, o pin jaImport importa ele inteiro", () => {
  const dir = montaRaiz({ grupo: GRUPO_SVP, dados: { "tcgcsv-set-map.json": { jaImport: PIN_SVPJ.jaImport } } });
  const r = roda(dir, [], "grupo");
  assert.equal(r.ok, true, r.saida);
  const novas = JSON.parse(r.novas).filter((c) => c.setId === "svpj");
  assert.deepEqual(novas.map((c) => Number(c.number)).sort((a, b) => a - b), [1, 57]);
  assert.ok(novas.every((c) => c.id.startsWith("svpj-")));
});
