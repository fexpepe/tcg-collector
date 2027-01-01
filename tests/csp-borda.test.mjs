import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { paginaComNonce } from "../functions/_lib/csp-borda.js";

const csp = /Content-Security-Policy: (.+)/.exec(readFileSync(new URL("../_headers", import.meta.url), "utf8"))[1];

test("as cinco páginas permitem o script da Cloudflare por nonce e mantêm o resto da política", async () => {
  const vistos = new Set();
  for (const rota of ["index", "hub", "help", "condition", "whats-new"]) {
    const fn = await import("../functions/" + rota + ".js");
    const url = "https://sleevu.app/" + (rota === "index" ? "" : rota) + "?utm_source=teste";
    const headers = { "if-none-match": "antigo", "if-modified-since": "ontem", range: "bytes=0-1" };
    const next = (r) => {
      assert.equal(r.method, "GET");
      assert.equal(r.url, url);
      for (const k of Object.keys(headers)) assert.ok(!r.headers.has(k));
      return new Response("<script>sem autorização</script>", { headers: {
        "content-type": "text/html; charset=utf-8", "content-security-policy": csp,
        etag: "antigo", "last-modified": "ontem", link: "</styles.abcd1234.css>; rel=preload; as=style",
      } });
    };
    for (const method of ["GET", "HEAD"]) {
      const atende = method === "GET" ? fn.onRequestGet : fn.onRequestHead;
      const r = await atende({ request: new Request(url, { method, headers }), next });
      const politica = r.headers.get("content-security-policy");
      const nonce = /'nonce-([a-zA-Z0-9+/]{22}==)'/.exec(politica)?.[1];
      assert.ok(nonce && !vistos.has(nonce));
      vistos.add(nonce);
      assert.equal(politica.replace("'nonce-" + nonce + "' ", ""), csp);
      assert.match(politica, /script-src 'nonce-/);
      assert.ok(!r.headers.has("etag") && !r.headers.has("last-modified"));
      assert.match(r.headers.get("cache-control"), /private, no-cache/);
      assert.match(r.headers.get("link"), /rel=preload/);
      if (method === "HEAD") assert.equal(r.body, null);
      else assert.equal(await r.text(), "<script>sem autorização</script>");
    }
  }
});

// Mesma troca do sw.js, pra 1ª abertura do app, quando ainda não há service worker.
test("/hub: o app abrindo recebe o /home; site, toque no Jogos e service worker recebem o /hub", async () => {
  const { onRequestGet, onRequestHead } = await import("../functions/hub.js");
  const pede = async (h = {}, atende = onRequestGet) => {
    const headers = { "user-agent": "Mozilla/5.0 (Linux; Android 17; wv) SleevuApp/1", "sec-fetch-mode": "navigate", "sec-fetch-site": "none", ...h };
    return atende({ request: new Request("https://sleevu.app/hub", { headers }), next: async () => new Response("", { status: 404 }) });
  };
  for (const atende of [onRequestGet, onRequestHead]) {
    const r = await pede({}, atende);
    assert.equal(r.status, 302);
    assert.equal(r.headers.get("location"), "https://sleevu.app/home");
    assert.equal(r.headers.get("cache-control"), "no-store", "o toque no Jogos não pode herdar o desvio");
  }
  assert.equal((await pede({ "sec-fetch-site": "cross-site" })).status, 302, "vindo do aviso de sem internet da casca");
  for (const [quem, h] of Object.entries({
    "o navegador": { "user-agent": "Mozilla/5.0 (Linux; Android 17) Chrome/149" },
    "o Jogos da barra de baixo": { "sec-fetch-site": "same-origin" },
    "o service worker baixando a página": { "sec-fetch-mode": "cors", "sec-fetch-site": "same-origin" },
    "o pedido adiantado pro service worker": { "service-worker-navigation-preload": "true" }
  })) assert.equal((await pede(h)).status, 404, `${quem} recebe a página, e não o desvio`);
});

test("redirecionamentos, erros, arquivos e páginas sem a política esperada passam intactos", async () => {
  const request = new Request("https://sleevu.app/help");
  for (const pagina of [
    Response.redirect("https://sleevu.app/login"),
    new Response("", { status: 404 }),
    new Response("", { headers: { "content-type": "text/css", "content-security-policy": csp } }),
    new Response("", { headers: { "content-type": "text/html", "content-security-policy": "script-src 'none'" } }),
  ]) assert.equal(await paginaComNonce({ request, next: () => pagina }), pagina);
});
