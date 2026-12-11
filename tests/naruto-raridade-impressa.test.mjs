// Raridade dos 巻ノ十六 e 十七 do Naruto Card Game (2026-12-10). As 123 cartas
// saíam sem raridade: o hinokunian, que dá a dos outros volumes, para no
// 巻ノ十五. A carta traz a raridade impressa no rodapé (os pontos depois do
// número), e a leitura mora em data/vintage/naruto-raridade-impressa.json,
// feita à mão. Aqui fica travado que a lista é coerente (número e nome da
// Bandai, raridade que o catálogo usa, sem disputar número com o hinokunian) e
// que o catálogo está com ela aplicada.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aplicaRaridade } from "../scripts/naruto-raridade-hinokunian.mjs";

const json = (arq) => JSON.parse(readFileSync(new URL(`../data/vintage/${arq}`, import.meta.url), "utf8"));
const impressa = json("naruto-raridade-impressa.json");
const hino = json("naruto-raridade.json");
const bandai = json("naruto-bandai-oficial.json");
const catalogo = (() => {
  const s = readFileSync(new URL("../data/naruto/cards.js", import.meta.url), "utf8");
  return JSON.parse(s.slice(s.indexOf("["), s.lastIndexOf("]") + 1));
})();
const volumes = catalogo.filter((c) => c.setId === "nrt-s16" || c.setId === "nrt-s17");
const originais = volumes.filter((c) => !/-alt$/.test(c.id));
const peloNomeJp = { nomeDe: (c) => c.nameJp || c.name };

test("a lista usa só raridade do catálogo, sem número repetido, e diz onde cada uma foi lida", () => {
  const nums = impressa.cards.map(([num]) => num);
  assert.equal(new Set(nums).size, nums.length);
  for (const [num, rar, nome, onde] of impressa.cards) {
    assert.ok(["N", "R", "SR", "UR", "Memorial"].includes(rar), `${num}: ${rar}`);
    assert.ok(nome, `${num} sem nome`);
    assert.ok(onde, `${num} sem procedência`);
  }
});

test("os nomes são os da lista oficial da Bandai, e nenhum número é do hinokunian", () => {
  const oficial = new Map(bandai.pages.flatMap((p) => p.cards).map((c) => [c.num, c.name]));
  const doHino = new Set(hino.cards.map(([num]) => num));
  for (const [num, , nome] of impressa.cards) {
    if (oficial.has(num)) assert.equal(nome, oficial.get(num), num);
    assert.ok(!doHino.has(num), `${num} já tem raridade no hinokunian`);
  }
});

test("todas as linhas casam com uma carta dos dois volumes, e o catálogo já está com elas", () => {
  const copia = originais.map((c) => ({ ...c, rarity: "" }));
  assert.deepEqual(aplicaRaridade(copia, impressa, peloNomeJp), { aplicadas: impressa.cards.length, nomeDiferente: 0 });
  assert.deepEqual(originais.map((c) => [c.number, c.rarity]), copia.map((c) => [c.number, c.rarity]));
});

test("carta com foto no catálogo tem a raridade lida: foto nova nestes volumes pede a linha dela", () => {
  assert.deepEqual(volumes.filter((c) => c.image && !c.rarity).map((c) => c.number), []);
});

test("os pontos conhecidos: 忍-373 é UR, 忍-369 é SR, 忍-376 é R, 忍-385 é N e 作-320 é Memorial", () => {
  const de = new Map(originais.map((c) => [c.number, c.rarity]));
  assert.deepEqual(["忍-373", "忍-369", "忍-376", "忍-385", "作-320"].map((n) => de.get(n)), ["UR", "SR", "R", "N", "Memorial"]);
});
