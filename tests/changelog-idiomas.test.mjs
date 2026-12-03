// Tradução completa (2026-12-03): o público principal do Sleevu passou a ser o
// internacional, e o português virou um idioma de interface como o espanhol.
// Quem usa o site em espanhol lia as Novidades em português (o changelog era
// só pt/en, "idioma-irmão"); agora toda nota vem nos três idiomas, e o que
// faltar num idioma cai no inglês, não no português. O mesmo vale pro t() do
// shared.js. Ver docs/IDIOMAS.md.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, f), "utf8").replace(/\r\n/g, "\n");

test("toda nota do changelog tem data e texto em pt, en e es", () => {
  const notas = JSON.parse(ler("data/changelog.json"));
  assert.ok(notas.length > 0);
  for (const n of notas) {
    assert.match(String(n.d), /^\d{4}-\d{2}-\d{2}$/, `data inválida: ${n.d}`);
    for (const l of ["pt", "en", "es"]) {
      assert.ok(typeof n[l] === "string" && n[l].trim(), `nota de ${n.d} sem texto em ${l}`);
    }
  }
});

test("as Novidades mostram o idioma da interface e caem no inglês, não no português", () => {
  const news = ler("src/news.js");
  assert.match(news, /it\[lang\] \|\| it\.en \|\| it\.pt/);
  assert.doesNotMatch(news, /=== "en" \? "en" : "pt"/, "o espanhol voltou a cair no português");
});

// O t() de verdade, tirado do shared.js e rodado com tabelas de mentira.
function tDoShared(MESSAGES, currentLanguage) {
  const fonte = ler("src/shared.js");
  const inicio = fonte.indexOf("  function t(key, vars) {");
  assert.ok(inicio > 0, "não achei o t() no shared.js");
  const fim = fonte.indexOf("\n    return text;\n  }\n", inicio);
  assert.ok(fim > inicio, "não achei o fim do t()");
  const corpo = fonte.slice(inicio, fim + "\n    return text;\n  }\n".length);
  const sandbox = { MESSAGES, currentLanguage, window: {} };
  vm.createContext(sandbox);
  vm.runInContext(`${corpo}; this.t = t;`, sandbox);
  return sandbox.t;
}

test("t(): chave que falta no idioma vem em inglês, depois em português, depois a chave", () => {
  const M = { pt: { a: "pt-a", b: "pt-b", c: "pt-c" }, en: { a: "en-a", b: "en-b" }, fr: { a: "fr-a" } };
  const t = tDoShared(M, "fr");
  assert.equal(t("a"), "fr-a");
  assert.equal(t("b"), "en-b", "o que falta no francês vem do inglês");
  assert.equal(t("c"), "pt-c", "só o que falta também no inglês vem do português");
  assert.equal(t("z"), "z");
  // Idioma sem tabela nenhuma cai inteiro no inglês.
  assert.equal(tDoShared(M, "de")("a"), "en-a");
  // Em produção só a tabela do idioma ativo existe (scripts/split-i18n.mjs):
  // sem en nem pt carregados, o t() não quebra.
  assert.equal(tDoShared({ es: { a: "es-a" }, pt: {} }, "es")("b"), "b");
  assert.equal(tDoShared({ es: { a: "es-a" } }, "es")("a"), "es-a");
});

test("o pacote de cada idioma no deploy já vem com o inglês no que faltar", () => {
  const split = ler("scripts/split-i18n.mjs");
  assert.match(split, /Object\.assign\(\{\}, tabelas\.pt \|\| \{\}, lang === "pt" \? \{\} : tabelas\.en \|\| \{\}, tabelas\[lang\] \|\| \{\}\)/);
});
