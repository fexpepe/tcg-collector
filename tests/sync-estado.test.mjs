// O "Sincronizado há 5 minutos" do Perfil e do menu da conta (26/12/2026).
//
// Toda página confere a nuvem pedindo só a versão de cada linha
// (marcasDaNuvem), e essa conferida só era anotada quando FALHAVA. Uma falha à
// toa (o token renovado na volta, o pedido cortado na troca de página) ficava
// valendo até alguma carta mudar: no app da loja, logo depois de entrar, o
// Perfil dizia "A última sincronização falhou" com tudo na nuvem.
import { test } from "node:test";
import assert from "node:assert/strict";
import { montaApp, comSessao } from "./lib/app-sync.mjs";

const ESTADO = "tcg-sync-status";
const FALHA_VELHA = JSON.stringify({ ts: 1, op: "pull", ok: false, detail: "Failed to fetch" });
const estado = (app) => JSON.parse(app.ls.getItem(ESTADO));

test("a conferida que dá certo apaga a falha velha, mesmo sem nada pra baixar", async () => {
  const app = montaApp({ seed: comSessao({ [ESTADO]: FALHA_VELHA }) });
  await app.espera();
  assert.equal(app.gets.length, 1, "só a conferida leve");
  assert.equal(estado(app).ok, true);
  assert.ok(estado(app).ts > 1, "o 'há quanto tempo' conta desta conferida");
});

test("token recusado e renovado no mesmo instante não é falha", async () => {
  const app = montaApp({ seed: comSessao(), marcas401: 1 });
  await app.espera();
  assert.equal(app.tokens.length, 1);
  assert.equal(estado(app).ok, true);
});

test("a nuvem fora do ar continua sendo dita", async () => {
  const app = montaApp({ seed: comSessao(), pullOk: false });
  await app.espera();
  assert.equal(estado(app).ok, false);
});

test("com carta por enviar, conferir a nuvem não esconde que o envio falhou", async () => {
  const app = montaApp({ seed: comSessao(), pushOk: false });
  await app.espera();
  app.t.createCollectionStore("pokemon").add("base1-4", "Normal", "NM", 1);
  app.t.flushWrites();
  app.intervalos.forEach((fn) => fn());
  await app.espera();
  assert.ok(app.pushes.length > 0, "tentou enviar");
  assert.equal(estado(app).ok, false);
  app.dispara("visibilitychange"); // a pessoa volta pra aba: só confere
  await app.espera();
  assert.equal(estado(app).ok, false, "a carta ainda não está na nuvem");
  app.rede.pushOk = true;
  app.intervalos.forEach((fn) => fn());
  await app.espera();
  assert.equal(estado(app).ok, true);
});
