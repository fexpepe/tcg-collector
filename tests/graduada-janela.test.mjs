// A janela "Adicionar cartas" das graduadas (src/graded-ui.js, 2026-12-27).
//
// No computador ela abria sem nenhuma carta pra escolher: um botão por jogo do
// site tomava a altura toda, a lista encolhia até 0px e o rodapé saía da
// janela. Os botões nasceram em julho, com poucos jogos; cada jogo novo
// acrescentava um, e nada reprovava.
//
// O que fica preso aqui: o jogo é um menu, só com os jogos em que a pessoa TEM
// carta; o filtro da Coleção que abre a janela não a deixa vazia; e, se faltar
// altura, quem cede é a rolagem da janela, nunca a lista nem o rodapé.
// Roda com: node --test tests/graduada-janela.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadShared, makeLocalStorage } from "./lib/shared-sandbox.mjs";

const ler = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");

// A pessoa tem Pokémon, Magic e Naruto. A de Lorcana está na memória da página
// (o catálogo do set, por exemplo), mas não é dela.
const TEM = { pokemon: ["pk-1", "pk-2"], magic: ["mg-1"], naruto: ["nrt-1"] };
const TODAS = Object.values(TEM).flat().sort();
const CARTAS = Object.entries({ ...TEM, lorcana: ["lor-1"] })
  .flatMap(([game, ids]) => ids.map((id) => ({ id, name: id, game, language: "en", variants: ["Normal"] })));

// Abre a janela com o shared.js, a cápsula e o Ordenar de verdade. De mentira,
// só o DOM: guarda o HTML escrito e os ouvintes registrados.
function abre({ tem = TEM, filtro = "all", escondidos = [] } = {}) {
  const sb = loadShared("", { localStorage: makeLocalStorage(Object.fromEntries(Object.entries(tem).map(([game, ids]) =>
    [`tcg-collector-${game}-collection-v3`, JSON.stringify(Object.fromEntries(ids.map((id) => [id, { Normal: { NM: 1 } }])))]))) });
  for (const modulo of ["capsula", "ordenar", "graded-ui"]) vm.runInContext(ler(`src/${modulo}.js`), sb);
  sb.TCGEscondidos = { fora: (jogo) => escondidos.includes(jogo) }; // controle dos pais
  const partes = { ".sales-picker-search": { value: "", addEventListener() {} }, ".sales-picker-results": {}, ".sales-picker-count": {} };
  const ouvintes = {};
  const janela = { querySelector: (s) => partes[s] || null, addEventListener: (tipo, fn) => { ouvintes[tipo] = fn; } };
  sb.document.createElement = () => janela;
  const shared = sb.TCGShared, { owned, prices, cardGameMap } = shared.createCrossGameStores();
  for (const c of CARTAS) cardGameMap.set(c.id, c.game);
  sb.TCGGradedUI.openPicker({ shared, owned, prices, graded: sb.TCGGradedUI.createGradedStore(), cards: () => CARTAS, gameFilter: () => filtro });
  const select = /<select[^>]*id="gradedPickerGame"[^>]*>([\s\S]*?)<\/select>/.exec(janela.innerHTML);
  const opcoes = select && [...select[1].matchAll(/<option value="([^"]*)"( selected)?>/g)].map(([, jogo, aberta]) => ({ jogo, aberta: !!aberta }));
  return {
    campo: janela.innerHTML.includes('id="gradedPickerGame"'),
    menu: opcoes && opcoes.map((o) => o.jogo),
    abertoEm: opcoes && (opcoes.find((o) => o.aberta) || opcoes[0]).jogo,
    lista: () => [...partes[".sales-picker-results"].innerHTML.matchAll(/data-pick-card="([^"]+)"/g)].map((m) => m[1]).sort(),
    escolhe: (jogo) => ouvintes.change({ target: { closest: (s) => (s === "#gradedPickerGame" ? { value: jogo } : null) } })
  };
}

test("o jogo é um menu, só com os jogos em que há carta", () => {
  const j = abre();
  assert.ok(j.menu, "a janela ficou sem o menu de jogo (#gradedPickerGame)");
  assert.equal(j.menu[0], "all");
  assert.deepEqual(j.menu.slice(1).sort(), Object.keys(TEM).sort());
  assert.deepEqual(j.lista(), TODAS);
});

test("com carta de um jogo só, o campo de jogo nem aparece", () => {
  const j = abre({ tem: { naruto: TEM.naruto } });
  assert.equal(j.campo, false);
  assert.deepEqual(j.lista(), TEM.naruto);
});

test("abre no jogo do filtro da Coleção; sem carta dele, abre em todos", () => {
  // "vintage" é um grupo de jogos, não um jogo: antes a janela abria vazia.
  for (const [filtro, jogo, lista] of [["naruto", "naruto", TEM.naruto], ["all", "all", TODAS], ["lorcana", "all", TODAS], ["vintage", "all", TODAS]]) {
    const j = abre({ filtro });
    assert.equal(j.abertoEm, jogo, `filtro "${filtro}"`);
    assert.deepEqual(j.lista(), lista, `filtro "${filtro}"`);
  }
});

test("trocar o jogo no menu troca a lista, e voltar pra todos traz tudo", () => {
  const j = abre();
  j.escolhe("pokemon");
  assert.deepEqual(j.lista(), TEM.pokemon);
  j.escolhe("all");
  assert.deepEqual(j.lista(), TODAS);
});

test("jogo escondido pelo controle dos pais não entra no menu nem na lista", () => {
  const j = abre({ escondidos: ["naruto"], filtro: "naruto" });
  assert.equal(j.abertoEm, "all");
  assert.deepEqual(j.menu.slice(1).sort(), ["magic", "pokemon"]);
  assert.deepEqual(j.lista(), [...TEM.magic, ...TEM.pokemon].sort());
});

test("se faltar altura, rola a janela: a lista guarda uma carta e o rodapé não sai", () => {
  const css = ler("styles.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const corpo = (alvo) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, seletor]) => seletor.split(",").some((s) => s.trim() === alvo)).map(([, , regra]) => regra).join("\n");
  const minimos = [...corpo(".sales-picker-results").matchAll(/min-height:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  assert.ok(minimos.length && Math.min(...minimos) >= 200, `a lista pode encolher até ${minimos.join(" / ") || "sumir"}px; uma carta tem mais de 200`);
  assert.match(corpo(".sales-picker-panel"), /overflow-y:\s*auto/, "sem rolagem na janela, o que não cabe sai por baixo");
  assert.match(corpo(".sales-picker-foot"), /position:\s*sticky/, 'rolando a janela, o "Concluir" vai embora com o conteúdo');
  // No celular o .preview-close é preso no canto da TELA: aqui ele tem de ficar
  // no cabeçalho, senão cobre o campo de busca.
  assert.match(corpo(".sales-picker-head .preview-close"), /top:\s*auto/, "o X desce pra cima do primeiro campo");
});
