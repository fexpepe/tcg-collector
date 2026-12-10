// O verso de carta sem imagem não pode pôr texto de "não encontrado" na
// página (2026-12-10). O Search Console marcou como soft 404 a página de uma
// carta chinesa sem imagem (/games/pokemon/si-100/tauros-336-414-zh): ela
// respondia 200 com o texto todo, mas depois do JS tinha 62 vezes "Image Not
// Found" (a carta, as impressões e o "Mais do set" sem foto). A volta do soft
// 404 no painel bate com a virada do site pro inglês (04/12); em pt o aviso
// era "Imagem não Encontrada".
//
// O conserto tem duas pernas, e este teste trava as duas:
// - o aviso mora só no aria-label do verso, e o CSS o desenha com
//   `content: attr(aria-label)`: conteúdo gerado não entra no texto da página;
// - a frase não diz "não encontrado" em nenhuma língua (o aria-label continua
//   no HTML, e é o texto alternativo da "imagem").
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadShared } from "./lib/shared-sandbox.mjs";

const ler = (arq) => readFileSync(new URL("../" + arq, import.meta.url), "utf8").replace(/\r\n/g, "\n");

function mensagens() {
  const sandbox = { window: {} };
  vm.runInNewContext(ler("src/i18n.js"), sandbox);
  return sandbox.window.TCG_MESSAGES;
}

test("o verso de carta não tem texto no HTML: o aviso vai só no aria-label", () => {
  const sandbox = loadShared();
  const html = sandbox.TCGShared.cardBackPlaceholder();
  assert.match(html, /class="card-back"/);
  assert.match(html, /role="img"/);
  const rotulo = /aria-label="([^"]*)"/.exec(html);
  assert.ok(rotulo && rotulo[1].trim(), "o aviso segue no aria-label (leitor de tela)");
  const texto = html.replace(/<[^>]*>/g, "").trim();
  assert.equal(texto, "", `texto solto no verso: "${texto}"`);
  assert.doesNotMatch(html, /card-back-label/, "o <span> do aviso saiu");
});

test("o CSS desenha o aviso a partir do aria-label, e o esconde no verso estreito", () => {
  const css = ler("styles.css");
  const regras = [...css.matchAll(/\.card-back::before\s*\{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(regras.some((r) => /content:\s*attr\(aria-label\)/.test(r)), "falta .card-back::before com content: attr(aria-label)");
  assert.match(css, /@container \(max-width: 90px\)\s*\{\s*\.card-back::before\s*\{\s*display:\s*none;?\s*\}/);
  assert.doesNotMatch(css, /\.card-back-label/, "regra do <span> antigo sobrando");
});

test("a frase do verso não soa como página inexistente em nenhuma língua", () => {
  const msgs = mensagens();
  for (const lang of ["pt", "en", "es"]) {
    const frase = msgs[lang] && msgs[lang]["card.noImageFound"];
    assert.ok(frase, `card.noImageFound sem ${lang}`);
    assert.doesNotMatch(frase, /not found|n[ãa]o encontrad|no encontrad|404/i, `${lang}: "${frase}"`);
  }
});
