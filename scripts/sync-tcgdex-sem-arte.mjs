// Lista as imagens da TCGdex que o catálogo usa e que não existem (404), pro
// merge-catalogs trocar pela foto do TCGplayer. O porquê está em
// scripts/lib/tcgdex-sem-arte.mjs (os Mew RGB do 30th, 2026-12-09).
//
// Roda no BUILD depois do sync-tcgdex (que regrava os chunks com a URL da
// TCGdex) e ANTES do merge-catalogs. Lê o `faltando` do índice do espelho
// (img.sleevu.app/_index/assets.tcgdex.net.json), confere por HEAD só as URLs
// dessa lista que algum chunk ainda usa (umas centenas, não as 40 mil) e grava
// data/tcgdex-sem-arte.generated.json: { urls: [...] }.
//
// Sem rede ou sem o índice: não grava nada e sai com sucesso. O merge segue
// com a lista que houver (a do cache do build ou nenhuma) — o pior caso é o de
// antes deste passo, a carta com a URL da TCGdex.
//   node scripts/sync-tcgdex-sem-arte.mjs
import { readdir, readFile, writeFile } from "node:fs/promises";
import { ESPELHO } from "./lib/img-mirror.mjs";
import { temFotoNoCdn } from "./lib/imagem-da-irma.mjs";
import { HOST_TCGDEX, candidatas, confirmaSemArte, faltandoDoIndice } from "./lib/tcgdex-sem-arte.mjs";

const DATA = new URL("../data/", import.meta.url);
const SAIDA = new URL("tcgdex-sem-arte.generated.json", DATA);

let indice;
try {
  const r = await fetch(`${ESPELHO}_index/${HOST_TCGDEX}.json`, { signal: AbortSignal.timeout(60000), headers: { "cache-control": "no-cache" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  indice = await r.json();
} catch (e) {
  console.log(`tcgdex-sem-arte: índice do espelho inacessível (${e.message}) — nada a fazer neste build.`);
  process.exit(0);
}
const faltando = faltandoDoIndice(indice);

const cartas = [];
const setsDir = new URL("sets/", DATA);
for (const lang of await readdir(setsDir)) {
  let arquivos;
  try { arquivos = await readdir(new URL(`${lang}/`, setsDir)); } catch { continue; } // não é pasta
  for (const f of arquivos) {
    if (!f.endsWith(".json")) continue;
    try { cartas.push(...JSON.parse(await readFile(new URL(`${lang}/${f}`, setsDir), "utf8"))); } catch { /* chunk ilegível: o merge reclama */ }
  }
}

const urls = candidatas(cartas, faltando);
const sem = await confirmaSemArte(urls, temFotoNoCdn);
await writeFile(SAIDA, JSON.stringify({ urls: sem }));
console.log(`tcgdex-sem-arte: ${faltando.size} faltando no espelho, ${urls.length} ainda no catálogo, ${sem.length} seguem sem arquivo na TCGdex` +
  (urls.length > sem.length ? ` (${urls.length - sem.length} já têm: ficam com a URL da TCGdex).` : "."));
