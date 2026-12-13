// Home (functions/index.js): o anúncio pago com tema próprio vai pra página do
// tema, com a query inteira; o resto da home segue igual (next()).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { DESTINO_DA_PECA, destinoDoAnuncio, onRequestGet, onRequestHead } from "../functions/index.js";

const UTM = "utm_source=ig&utm_medium=paid_social&utm_campaign=pt-site-visitas";
const casca = () => new Response("home", { status: 200, headers: { "content-type": "text/html" } });

test("peça com tema: destino é a página do tema, com a query original inteira", () => {
  assert.equal(destinoDoAnuncio(`https://sleevu.app/?${UTM}&utm_content=pt-vintage`),
    `/vintage?${UTM}&utm_content=pt-vintage`);
  assert.equal(destinoDoAnuncio("https://sleevu.app/?utm_content=en-every-game&fbclid=abc"),
    "/hub?utm_content=en-every-game&fbclid=abc");
  assert.equal(destinoDoAnuncio("https://sleevu.app/?utm_content=PT-Pokemon-Valor"),
    "/games/pokemon?utm_content=PT-Pokemon-Valor");
});

test("peça de tema geral, sem utm ou com valor estranho: fica na home", () => {
  for (const q of ["", "?utm_content=en-spreadsheet", "?utm_content=pt-camera-codigo", "?utm_source=ig",
    "?utm_content=__proto__", "?utm_content=constructor", "?utm_content="]) {
    assert.equal(destinoDoAnuncio(`https://sleevu.app/${q}`), null, q);
  }
});

test("todo destino do mapa é caminho do próprio site que carrega a medição", () => {
  for (const [peca, destino] of Object.entries(DESTINO_DA_PECA)) {
    assert.match(destino, /^\/[a-z]/, peca);
    // /games (a raiz) é estática sem shared.js: a visita paga sumiria do /admin.
    assert.notEqual(destino, "/games", peca);
  }
});

test("GET: 302 pro tema; sem peça do mapa, a home de sempre", async () => {
  const r = await onRequestGet({ request: new Request(`https://sleevu.app/?${UTM}&utm_content=en-vintage`), next: casca });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), `https://sleevu.app/vintage?${UTM}&utm_content=en-vintage`);

  const home = await onRequestGet({ request: new Request("https://sleevu.app/?utm_content=en-spreadsheet"), next: casca });
  assert.equal(home.status, 200);
  assert.equal(await home.text(), "home");
});

test("HEAD: mesmo status e Location do GET, sem corpo", async () => {
  const r = await onRequestHead({ request: new Request("https://sleevu.app/?utm_content=pt-binders-51-jogos", { method: "HEAD" }), next: casca });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "https://sleevu.app/hub?utm_content=pt-binders-51-jogos");
  assert.equal(r.body, null);
});
