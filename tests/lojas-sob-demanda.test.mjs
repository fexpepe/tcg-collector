import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadShared, instalarLojas } from "./lib/shared-sandbox.mjs";

const carta = (id) => ({ id, name: "Pikachu", number: "25", game: "pokemon" });
const preco = (idProduct) => Promise.resolve({ cardmarket: { idProduct } });

function preview() {
  const sb = loadShared("window.__test = { fillLojas };");
  const scripts = [];
  sb.document.head.appendChild = (script) => scripts.push(script);
  function abrir(id, pricingP) {
    const chip = {};
    const box = {
      isConnected: true, html: "",
      insertAdjacentHTML(_, html) { this.html += html; },
      querySelector: () => chip,
      appendChild(b) { this.botao = b; },
    };
    sb.document.querySelector = (sel) => sel === "#cardPreviewModal .cs-shops" ? box : null;
    const pronto = sb.__test.fillLojas(carta(id), "PSA 10", 440, pricingP);
    return { box, chip, pronto };
  }
  return { sb, abrir, scripts };
}

test("lojas chegam depois da cotação e da troca de carta, com um único download", async () => {
  const { sb, abrir, scripts } = preview();
  assert.equal(scripts.length, 0);
  assert.equal(sb.TCGLojas, undefined);
  const a = abrir("a", preco(123));
  a.box.isConnected = false;
  const b = abrir("b", preco(456));
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, "src/lojas.js");
  instalarLojas(sb);
  scripts[0].onload();
  await Promise.all([a.pronto, b.pronto]);
  assert.equal(a.box.html, "");
  assert.equal(a.chip.href, undefined);
  assert.match(b.box.html, /data-mkt-card="b" data-mkt-gr="1" data-mkt-v="440"/);
  assert.match(b.chip.href, /idProduct=456$/);
  const c = abrir("c", preco(789));
  assert.match(c.box.html, /data-mkt-card="c"/);
  await c.pronto;
  assert.equal(scripts.length, 1);
});

test("falha no módulo permite repetir a carga e reusar a cotação da carta", async () => {
  const { sb, abrir, scripts } = preview();
  const { box, pronto, chip } = abrir("a", preco(901));
  scripts[0].onerror();
  await pronto;
  assert.equal(box.html, "");
  box.botao.onclick();
  assert.equal(scripts.length, 2);
  instalarLojas(sb);
  scripts[1].onload();
  await new Promise((ok) => setImmediate(ok));
  assert.match(chip.href, /idProduct=901$/);
  assert.match(box.html, /data-mkt="ebay"/);
});

test("o service worker guarda o módulo para o detalhe offline", () => {
  const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(sw, /const SHELL_ASSETS = \[[^\]]*"src\/lojas\.js"/);
});
