// /parents: o que fica público, onde está o risco e como fechar (2026-12-23,
// docs/RISCOS-MENORES.md). A página faz promessas sobre o produto; aqui se
// trava a que mais importa, junto com os caminhos que ela manda seguir.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ler = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const w = {};
vm.runInNewContext(ler("src/i18n-docs.js"), { window: w });
const html = ler("parents.html");
const blocos = [...html.matchAll(/data-i18n-html="([^"]+)"/g)].map((m) => m[1]);

test("a página existe nos três idiomas, com os mesmos blocos e links", () => {
  assert.equal(blocos.length, 9);
  const links = (lg) => blocos.map((k) => [...w.TCG_MESSAGES[lg][k].matchAll(/href="(?!mailto)([^"]+)"/g)].map((m) => m[1]).join());
  for (const lg of ["pt", "en", "es"]) {
    for (const k of blocos) assert.ok(w.TCG_MESSAGES[lg][k], `${lg}: ${k}`);
    assert.deepEqual(links(lg), links("pt"), lg);
    const tudo = blocos.map((k) => w.TCG_MESSAGES[lg][k]).join("");
    for (const alvo of ["settings", "connect-ai", "delete-account", "terms#regras", "privacy", "mailto:hi@sleevu.app"]) assert.ok(tudo.includes(`href="${alvo}`), `${lg}: ${alvo}`);
    // Os termos e a política levam até aqui: é por onde um responsável chega.
    assert.match(w.TCG_MESSAGES[lg]["terms.s.intro"], /href="parents"/, lg);
    assert.match(w.TCG_MESSAGES[lg]["privacy.s.minors"], /href="parents"/, lg);
    // O app lê a faixa de idade que a loja informa: a política e esta página dizem.
    for (const k of ["privacy.s.minors", "par.s.intro"]) assert.match(w.TCG_MESSAGES[lg][k], /Google Play/, `${lg}: ${k}`);
  }
});

// O controle dos pais manda pra cá em duas horas: "como funciona" e "esqueci o PIN".
test("os links pra um trecho desta página caem num trecho que existe", () => {
  const daqui = blocos.map((k) => w.TCG_MESSAGES.pt[k]).join("");
  const deFora = ler("settings.html") + ler("src/responsavel.js");
  const alvos = [...daqui.matchAll(/href="#([^"]+)"/g), ...deFora.matchAll(/href="parents#([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(alvos)].sort(), ["esconder", "pin"]);
  for (const id of alvos) assert.match(html, new RegExp(`<section id="${id}"`), id);
});

test("a página promete perfil fechado de saída, e o código cumpre", () => {
  assert.match(w.TCG_MESSAGES.pt["par.s.public"], /Começa em “Só eu”/);
  assert.match(ler("src/shared.js"), /PROFILE_DEFAULTS = \{[^}]*isPublic: false/);
});

test("o endereço está no sitemap e a página não carrega anúncio", () => {
  assert.match(ler("scripts/prerender-catalog.mjs"), /"\/parents"/);
  assert.match(html, /rel="canonical" href="https:\/\/sleevu\.app\/parents"/);
  assert.doesNotMatch(html, /ads\.js/);
});
