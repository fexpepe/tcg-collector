// Tiles do hub no molde do cartão do Vintage (2026-12-09): caixa branca do
// logo + corpo com o nome e "N sets · N cartas". A aba Jogos do celular
// alterna o hub e o Vintage, e eram dois desenhos de tile. Segura aqui:
//  - todo tile tem o corpo, com o MESMO nome do texto de reserva do logo;
//  - o logo é decorativo (alt vazio) — o nome agora está escrito embaixo, e
//    o leitor de tela lia o jogo duas vezes;
//  - a contagem sai do mesmo contagem.json do Vintage, com plural nos três
//    idiomas;
//  - os títulos de seção não voltam a ser rótulo em caixa alta.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, f), "utf8").replace(/\r\n/g, "\n");
const html = ler("hub.html");

test("todo tile tem logo decorativo e corpo com o nome e a vaga da contagem", () => {
  const tiles = [...html.matchAll(/<a class="hub-tile"[\s\S]*?<\/a>/g)].map((m) => m[0]);
  assert.ok(tiles.length >= 25, `só ${tiles.length} tiles: o regex quebrou?`);
  for (const t of tiles) {
    const reserva = /<span class="hub-logo-text" aria-hidden="true">([^<]+)<\/span>/.exec(t);
    const nome = /<span class="hub-nome">([^<]+)<\/span>/.exec(t);
    assert.ok(reserva && nome, `tile sem nome: ${t.slice(0, 90)}`);
    assert.equal(nome[1], reserva[1], "o nome do corpo e o de reserva do logo divergiram");
    assert.match(t, /<img class="hub-logo" [^>]*alt=""/, `${nome[1]}: o logo voltou a ter alt (leitura dupla)`);
    assert.match(t, /<span class="hub-conta" data-hub-conta><\/span>/, `${nome[1]}: sem a vaga da contagem`);
  }
});

test("a contagem vem do contagem.json do Vintage, com plural nos três idiomas", () => {
  const js = ler("src/hub.js");
  assert.match(js, /fetch\("data\/game-pages\/contagem\.json"\)/);
  assert.match(js, /tn\("hub\.sets"/);
  assert.match(js, /tn\("hub\.cards"/);
  const i18n = ler("src/i18n.js");
  for (const chave of ["hub.sets.one", "hub.sets.other", "hub.cards.one", "hub.cards.other"]) {
    assert.equal(i18n.split(`"${chave}":`).length - 1, 3, `${chave} precisa estar em pt, en e es`);
  }
});

test("títulos de seção do hub sem caixa alta espaçada", () => {
  const css = ler("styles.css");
  for (const sel of [".hub-section-head", ".hub-porta-titulo"]) {
    const regra = new RegExp(`^\\${sel} \\{([^}]*)\\}`, "m").exec(css);
    assert.ok(regra, `${sel} não encontrado`);
    assert.doesNotMatch(regra[1], /text-transform:\s*uppercase|letter-spacing/, `${sel} voltou a ser eyebrow`);
  }
});
