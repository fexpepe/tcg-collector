// O PIN do controle dos pais (src/responsavel.js, 2026-12-25). A caixa foi
// conferida no navegador; aqui ficam as regras que ninguém vê funcionando.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ler = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const trecho = (p) => /\/\/ <regras>.*\n([\s\S]*?)\/\/ <\/regras>/.exec(ler(p))[1];
const { PIN, MAX_ERROS, ESPERA, falta, errou, resumo, registro } = vm.runInNewContext(
  `${trecho("src/responsavel.js")}\n({ PIN, MAX_ERROS, ESPERA, falta, errou, resumo, registro });`,
  { crypto: globalThis.crypto, TextEncoder, Uint8Array }
);
const SITE = {
  enderecos: [["pokemon", "pokemon"], ["one-piece-card-game", "onepiece"], ["one-piece-carddass", "onepiece", "opcd"], ["magic-the-gathering", "magic"]],
  vintageDoJogo: (jogo, linha) => linha === "opcd"
};

test("o PIN são 4 números, e só", () => {
  for (const v of ["0000", "1234"]) assert.ok(PIN.test(v), v);
  for (const v of ["", "123", "12345", "12a4", " 123", "1234\n", "１２３４"]) assert.ok(!PIN.test(v), JSON.stringify(v));
});

test("cinco erros seguidos fazem esperar um minuto, e a conta recomeça", () => {
  const agora = 1_000_000;
  let tent = null;
  for (let i = 1; i < MAX_ERROS; i++) {
    tent = errou(tent, agora);
    assert.equal(falta(tent, agora), 0, `${i} erro(s) ainda deixam tentar`);
  }
  tent = errou(tent, agora);
  assert.equal(falta(tent, agora), ESPERA / 1000);
  assert.equal(falta(tent, agora + ESPERA - 1), 1);
  assert.equal(falta(tent, agora + ESPERA), 0);
  assert.equal(errou(tent, agora + ESPERA).erros, 1);
});

test("relógio atrasado no aparelho não tranca o responsável por anos", () => {
  const tent = { erros: 0, ate: 5_000_000_000_000 };
  assert.equal(falta(tent, 1_000_000), 0);
  assert.equal(falta(null, 1), 0);
});

test("o PIN não fica escrito: o registro guarda o resumo, com um sal por vez", async () => {
  const a = await registro(["pokemon", "onepiece"], "4071", SITE);
  const b = await registro(["pokemon", "onepiece"], "4071", SITE);
  assert.ok(!JSON.stringify({ ...a, sal: "", pin: "" }).includes("4071"));
  assert.match(a.pin, /^[0-9a-f]{64}$/);
  assert.match(a.sal, /^[0-9a-f]{32}$/);
  assert.notEqual(a.sal, b.sal);
  assert.notEqual(a.pin, b.pin, "o mesmo PIN em dois aparelhos não se reconhece pelo resumo");
  assert.equal(await resumo("4071", a.sal), a.pin);
  assert.notEqual(await resumo("4072", a.sal), a.pin);
});

test("o que um grava o outro lê, com todos os endereços de cada jogo liberado", async () => {
  const reg = await registro(["onepiece"], "1234", SITE);
  assert.deepEqual([...reg.urls], ["one-piece-card-game", "one-piece-carddass"]);
  const { leRegra } = vm.runInNewContext(`${trecho("src/escondidos.js")}\n({ leRegra });`);
  const lido = leRegra(JSON.stringify(reg));
  assert.deepEqual([[...lido.jogos], [...lido.urls]], [["onepiece"], ["one-piece-card-game", "one-piece-carddass"]]);
  // A página Vintage abre pra quem liberou o One Piece (a linha antiga dele mora
  // lá) e some pra quem só liberou jogo atual.
  assert.equal(lido.vintage, true);
  assert.equal(leRegra(JSON.stringify(await registro(["pokemon", "magic"], "1234", SITE))).vintage, false);
});
