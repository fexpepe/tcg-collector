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

test("redirecionamentos, erros, arquivos e páginas sem a política esperada passam intactos", async () => {
  const request = new Request("https://sleevu.app/help");
  for (const pagina of [
    Response.redirect("https://sleevu.app/login"),
    new Response("", { status: 404 }),
    new Response("", { headers: { "content-type": "text/css", "content-security-policy": csp } }),
    new Response("", { headers: { "content-type": "text/html", "content-security-policy": "script-src 'none'" } }),
  ]) assert.equal(await paginaComNonce({ request, next: () => pagina }), pagina);
});
