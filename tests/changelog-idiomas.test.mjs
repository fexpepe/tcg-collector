// Tradução completa (2026-12-03): o público principal do Sleevu passou a ser o
// internacional, e o português virou um idioma de interface como o espanhol.
// Quem usa o site em espanhol lia as Novidades em português (o changelog era
// só pt/en, "idioma-irmão"); agora toda nota vem nos três idiomas, e o que
// faltar num idioma cai no inglês, não no português. O mesmo vale pro t() do
// shared.js. Ver docs/IDIOMAS.md.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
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

// Os campos que a tela de 2026-12-24 passou a usar (ver o cabeçalho do news.js).
test("toda nota diz de que tipo é, e a que tem arte ou texto longo tem título nos três idiomas", () => {
  const notas = JSON.parse(ler("data/changelog.json"));
  for (const n of notas) {
    const quem = `nota de ${n.d} ("${n.en.slice(0, 40)}")`;
    assert.ok(["game", "feature", "catalog", "site"].includes(n.k), `${quem}: k inválido: ${n.k}`);
    const arte = n.cards || n.shot || n.logo;
    if (arte || n.en.length > 120) {
      for (const l of ["pt", "en", "es"]) assert.ok(n.h && n.h[l] && n.h[l].trim(), `${quem}: sem título em ${l}`);
    }
    if (n.cards) {
      assert.equal(n.cards.length, 3, `${quem}: o leque pede três cartas`);
      for (const c of n.cards) assert.ok(/^https:\/\//.test(c) || existsSync(join(raiz, c)), `${quem}: ${c} não existe`);
      // O espelho entra na hora de desenhar (localizedImg); URL dele no JSON
      // ficaria presa numa geração velha.
      for (const c of n.cards) assert.doesNotMatch(c, /img\.sleevu\.app/, `${quem}: use a URL de origem`);
    }
    for (const arq of [n.shot, n.logo].filter(Boolean)) assert.ok(existsSync(join(raiz, arq)), `${quem}: ${arq} não existe`);
    if (n.u) assert.match(n.u, /^\/($|[a-z0-9])/, `${quem}: link tem de ser um endereço do site`);
    assert.doesNotMatch(JSON.stringify([n.h, n.pt, n.en, n.es]), /\p{Extended_Pictographic}/u, `${quem}: emoji no texto`);
  }
});

// A bolinha "novo" do menu lê só este arquivo, em toda página do site: nota nova
// sem a data aqui não acende nada.
test("data/changelog-ultima.json tem a data da nota mais nova", () => {
  const notas = JSON.parse(ler("data/changelog.json"));
  const ultima = JSON.parse(ler("data/changelog-ultima.json"));
  assert.equal(ultima.d, notas.map((n) => n.d).sort().pop());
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
