// Galeria de binders no molde de Meus Decks (2026-12-09). Segura as três
// queixas da fila de redesenho, pra não voltarem numa mexida futura:
//  - o "← Hub" no topo (a tabbar e o cabeçalho já levam ao Hub);
//  - o formulário de binder novo aberto de cara (agora só o cartão "Criar
//    novo binder" o abre);
//  - o "{n} página(s)" (agora singular e plural de verdade, pelo tn()).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, f), "utf8").replace(/\r\n/g, "\n");
const html = ler("binders.html");
const js = ler("src/binders.js");
const i18n = ler("src/i18n-binders.js");

test("galeria sem o \"← Hub\" e sem o botão \"+ Novo binder\" no topo", () => {
  const galeria = html.slice(html.indexOf('id="binderGallery"'), html.indexOf('id="binderDetail"'));
  assert.ok(galeria.length > 100, "bloco da galeria não encontrado");
  assert.doesNotMatch(galeria, /href="dashboard"/);
  assert.doesNotMatch(galeria, /id="binderNewToggle"/);
});

test("o formulário nasce fechado e só o cartão de criar o abre", () => {
  assert.match(html, /<section class="binder-toolbar" id="binderCreatePanel"[^>]*\shidden>/);
  const render = js.slice(js.indexOf("function renderGallery()"), js.indexOf("// --- Detalhe de um binder aberto ---"));
  assert.ok(render.length > 100, "renderGallery não encontrado");
  assert.doesNotMatch(render, /setCreateOpen\(true\)/, "a galeria voltou a abrir o formulário sozinha");
  assert.match(render, /novoCardHtml\(/, "o cartão \"Criar novo binder\" saiu da grade");
  assert.match(js, /closest\("\[data-binder-new\]"\)/);
});

test("páginas e cartas no singular e no plural, nos três idiomas", () => {
  assert.doesNotMatch(i18n, /página\(s\)|page\(s\)/);
  assert.doesNotMatch(js, /binders\.pagesCount/);
  for (const chave of ["binders.pages.one", "binders.pages.other", "binders.cards.one", "binders.cards.other", "binders.newCard", "binders.updated", "binders.complete"]) {
    const n = i18n.split(`"${chave}":`).length - 1;
    assert.equal(n, 3, `${chave} precisa estar em pt, en e es (achei ${n})`);
  }
});
