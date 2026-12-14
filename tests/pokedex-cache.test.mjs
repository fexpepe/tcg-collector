import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { onRequestGet } from "../functions/pokedex.js";
import { confereEarlyHints, cssAntecipado } from "../scripts/lib/varredura.mjs";

const original = readFileSync(new URL("../pokedex.html", import.meta.url), "utf8");
const html = (hash) => original.replaceAll("styles.css", "styles." + hash + ".css");
const fonte = "</assets/fonts/outfit-latin.woff2?v=2>; rel=preload; as=font; crossorigin";
const link = (hash) => "</styles." + hash + ".css>; rel=preload; as=style, " + fonte;
const blocos = (antes, depois) => [{ status: 103, headers: { link: antes } }, { status: 200, headers: { link: depois } }];

test("a Pokédex antecipa o CSS da própria versão e mantém o Link da fonte entre dois deploys", async (t) => {
  // O runtime local não tem o HTMLRewriter da borda.
  const anterior = globalThis.HTMLRewriter;
  t.after(() => { if (anterior) globalThis.HTMLRewriter = anterior; else delete globalThis.HTMLRewriter; });
  globalThis.HTMLRewriter = class {
    on() { return this; }
    transform(r) { return r; }
  };
  let primeiro;
  for (const hash of ["5f94afd5", "abcd1234"]) {
    const request = new Request("https://sleevu.app/pokedex?game=pokemon");
    const env = { ASSETS: { fetch: async () => new Response(html(hash), { headers: {
      "content-type": "text/html", link: link(hash), "content-security-policy": "script-src 'self'; object-src 'none'",
    } }) } };
    const res = await onRequestGet({ request, env });
    assert.equal(res.headers.get("link"), fonte);
    assert.match(res.headers.get("content-security-policy"), /'nonce-/);
    assert.match(res.headers.get("cache-control"), /private, no-cache/);
    const texto = await res.text();
    assert.equal(texto, html(hash));
    assert.equal(cssAntecipado(texto), "/styles." + hash + ".css");
    primeiro ||= res.headers.get("link");
    assert.equal(confereEarlyHints(blocos(primeiro, res.headers.get("link")), texto).estado, "ok");
  }
});

test("o monitor compara o 103 ao HTML publicado e continua reprovando um preload antigo", () => {
  const atual = html("abcd1234");
  assert.equal(confereEarlyHints(blocos(link("abcd1234"), fonte), atual).estado, "ok");
  const antigo = confereEarlyHints(blocos(link("deadbeef"), fonte), atual);
  assert.equal(antigo.estado, "velho");
  assert.deepEqual(antigo.velhos, ["/styles.deadbeef.css"]);
  assert.equal(confereEarlyHints(blocos(fonte, link("abcd1234")), atual).estado, "preload-invalido");
  for (const errado of [
    atual.replace("styles.abcd1234.css", "styles.deadbeef.css"),
    atual.replace('rel="preload"', 'rel="alternate"'),
    atual.replace('rel="stylesheet"', 'rel="alternate"'),
    atual.replace("<head>", '<head><script src="antes.js"></script>'), "",
  ]) assert.equal(confereEarlyHints(blocos(fonte, fonte), errado).estado, "preload-invalido");
});

test("erro ou redirect do asset mantém status, destino e cabeçalhos", async () => {
  const request = new Request("https://sleevu.app/pokedex");
  const pagina = Response.redirect("https://sleevu.app/hub");
  const env = { ASSETS: { fetch: async () => pagina } };
  assert.equal(await onRequestGet({ request, env }), pagina);
});
