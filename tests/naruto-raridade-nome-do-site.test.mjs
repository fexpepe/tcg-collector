// Raridade do Naruto Card Game quando o hinokunian grafa o nome diferente da
// carta impressa (2026-12-09). O 作-25 ヒーロー登場！ do 巻ノ弐 (nrt-S-025)
// era a única carta do set sem raridade: o site escreve "ヒーロー参上！", e o
// aplicaRaridade só aceita número E nome batendo. A troca pontual mora em
// NOME_DO_SITE (scripts/naruto-raridade-hinokunian.mjs); aqui fica travado
// que ela vale, que não abre brecha e que só entra conferida na Bandai.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aplicaRaridade, nomeChave, NOME_DO_SITE } from "../scripts/naruto-raridade-hinokunian.mjs";

const json = (arq) => JSON.parse(readFileSync(new URL(`../data/vintage/${arq}`, import.meta.url), "utf8"));
const hino = json("naruto-raridade.json");
const bandai = json("naruto-bandai-oficial.json");
const catalogo = (() => {
  const s = readFileSync(new URL("../data/naruto/cards.js", import.meta.url), "utf8");
  return JSON.parse(s.slice(s.indexOf("["), s.lastIndexOf("]") + 1));
})();
// O sync aplica com o nome japonês (a tradução roda depois): aqui é o nameJp.
const peloNomeJp = { nomeDe: (c) => c.nameJp || c.name };

test("nrt-S-025 (作-25 ヒーロー登場！) sai R do snapshot real do hinokunian", () => {
  const carta = catalogo.find((c) => c.id === "nrt-S-025");
  assert.ok(carta, "nrt-S-025 sumiu do catálogo");
  assert.equal(carta.number, "作-25");
  assert.equal(carta.nameJp, "ヒーロー登場！");
  const copia = { ...carta, rarity: "" };
  assert.deepEqual(aplicaRaridade([copia], hino, peloNomeJp), { aplicadas: 1, nomeDiferente: 0 });
  assert.equal(copia.rarity, "R");
});

test("巻ノ弐: as 57 cartas do set saem com raridade do hinokunian", () => {
  const set = catalogo.filter((c) => c.setId === "nrt-s02").map((c) => ({ ...c, rarity: "" }));
  assert.equal(set.length, 57);
  assert.deepEqual(aplicaRaridade(set, hino, peloNomeJp), { aplicadas: 57, nomeDiferente: 0 });
  assert.deepEqual(set.filter((c) => !c.rarity).map((c) => c.id), []);
});

test("a troca do nome do site não abre brecha: vale só o número E o nome do site juntos", () => {
  const snap = { cards: [["作-25", "R", "ヒーロー参上！"], ["作-26", "SR", "ヒーロー参上！"]] };
  const cards = [
    { number: "作-25", name: "ヒーロー登場！", rarity: "" }, // a carta impressa: casa
    { number: "作-25", name: "分身合戦", rarity: "" }, // outra carta no mesmo número: não
    { number: "作-26", name: "ヒーロー登場！", rarity: "" } // o mesmo nome noutro número: não
  ];
  assert.deepEqual(aplicaRaridade(cards, snap, { nomeDe: (c) => c.name }), { aplicadas: 1, nomeDiferente: 2 });
  assert.deepEqual(cards.map((c) => c.rarity), ["R", "", ""]);
});

// Cada troca precisa do nome impresso conferido na lista oficial da Bandai e
// do nome do site ainda no snapshot: se o hinokunian corrigir a grafia (e o
// snapshot for regerado), a entrada fica morta e este teste avisa pra tirar.
test("NOME_DO_SITE: nome impresso = lista oficial da Bandai; nome do site = snapshot do hinokunian", () => {
  const oficial = new Map(bandai.pages.flatMap((p) => p.cards).map((c) => [c.num, c.name]));
  const doSite = new Map();
  for (const [num, , nome] of hino.cards) doSite.set(num, [...(doSite.get(num) || []), nomeChave(nome)]);
  assert.ok(Object.keys(NOME_DO_SITE).length > 0);
  for (const [num, [site, impresso]] of Object.entries(NOME_DO_SITE)) {
    assert.equal(oficial.get(num), impresso, `${num}: o nome impresso não é o da lista oficial da Bandai`);
    assert.ok((doSite.get(num) || []).includes(nomeChave(site)), `${num}: o snapshot do hinokunian não traz mais "${site}"`);
    assert.notEqual(nomeChave(site), nomeChave(impresso), `${num}: troca sem efeito`);
  }
});
