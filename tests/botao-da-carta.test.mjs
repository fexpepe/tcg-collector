// O botão principal da carta diz a AÇÃO enquanto a pessoa não tem a carta
// (2026-12-23). Dizia o estado ("Não tenho"), e quem tinha a carta precisava
// tocar em "Não tenho" pra marcá-la.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const shared = ler("src/shared.js");
const i18n = ler("src/i18n.js");
const corpo = shared.slice(shared.indexOf("function ownedLabel(n) {"));
const ownedLabel = new Function("t", `${corpo.slice(0, corpo.indexOf("\n    }") + 6)}; return ownedLabel;`);
const valores = (chave) => [...i18n.matchAll(new RegExp(`"${chave.replace(".", "\\.")}": "([^"]*)"`, "g"))].map((m) => m[1]);

test("sem cópia, o botão convida a adicionar; com cópia, conta quantas", () => {
  const rotulo = ownedLabel((k, p) => (p ? `${k}:${p.n}` : k));
  assert.equal(rotulo(0), "card.add");
  assert.equal(rotulo(1), "card.haveN:1");
  assert.equal(rotulo(3), "card.haveN:3");
});

test("os três idiomas trazem o verbo, e o texto de negação não volta", () => {
  assert.deepEqual(valores("card.add"), ["Adicionar", "Add", "Añadir"]);
  assert.deepEqual(valores("card.notOwned"), []);
});
