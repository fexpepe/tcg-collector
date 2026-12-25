// O perfil da conta nova nasce em "Só eu" (decisão do Fernando, 2026-12-23;
// docs/ECA-DIGITAL.md). O risco da troca do padrão é o outro lado dela: perfil
// privado APAGA o que está publicado, então quem já é público não pode ser lido
// como privado só porque o aparelho ainda não sabe do perfil.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { montaApp, comSessao } from "./lib/app-sync.mjs";

const PERFIL = "tcg-collector-profile-v1";
const VOLTA = "#access_token=t1&refresh_token=r1";
const publica = { handle: "antiga", display_name: "Bia", is_public: true, show_values: false, updated_at: "2026-10-01T10:00:00Z" };
const guardado = (app) => JSON.parse(app.store[PERFIL] || "null");
const publicaPerfil = (app) => app.sandbox.TCGShared.publishProfile([], {}, null, true);

test("conta nova: pergunta o @ e parte de 'Só eu'", async () => {
  const app = montaApp({ hash: VOLTA, perfil: null });
  await app.espera();
  assert.equal(app.arroba.abriu, 1);
  assert.equal(guardado(app).isPublic, false);
});

test("conta nova num aparelho com o padrão antigo guardado: também parte de 'Só eu'", async () => {
  const app = montaApp({ hash: VOLTA, perfil: null, seed: { [PERFIL]: JSON.stringify({ displayName: "Ana", handle: "", isPublic: true, updatedAt: 1 }) } });
  await app.espera();
  assert.equal(guardado(app).isPublic, false);
  assert.equal(guardado(app).displayName, "Ana", "o nome que a pessoa escreveu fica");
});

test("@ digitado nas Configurações antes de entrar: vale o interruptor de lá", async () => {
  const app = montaApp({ hash: VOLTA, perfil: null, seed: { [PERFIL]: JSON.stringify({ displayName: "", handle: "ana", isPublic: true, updatedAt: 1 }) } });
  await app.espera();
  assert.equal(app.arroba.abriu, 0);
  assert.equal(guardado(app).isPublic, true);
});

for (const isPublic of [true, false]) {
  test(`quem já tem @ não muda (público=${isPublic})`, async () => {
    const app = montaApp({ hash: VOLTA, perfil: { ...publica, is_public: isPublic } });
    await app.espera();
    assert.equal(app.arroba.abriu, 0);
    assert.equal(guardado(app).isPublic, isPublic);
  });
}

test("nuvem fora no login: não pergunta, não guarda palpite e não apaga o perfil publicado", async () => {
  const app = montaApp({ hash: VOLTA });
  await app.espera();
  assert.equal(app.arroba.abriu, 0, "com 'Só eu' marcado de saída, a pergunta fecharia o perfil de quem é público");
  assert.equal(guardado(app), null);
  await publicaPerfil(app);
  assert.deepEqual(app.publicados, []);
});

test("a visita seguinte lê o perfil que o login não conseguiu ler", async () => {
  const seed = comSessao();
  delete seed[PERFIL];
  const app = montaApp({ seed, perfil: publica });
  await app.espera();
  assert.equal(guardado(app).handle, "antiga");
  assert.equal(guardado(app).isPublic, true);
});

test("voltar pra 'Só eu' continua tirando o perfil do ar", async () => {
  const app = montaApp({ seed: comSessao({ [PERFIL]: JSON.stringify({ handle: "antiga", isPublic: false, updatedAt: 1 }) }) });
  await app.espera();
  await publicaPerfil(app);
  assert.deepEqual(app.publicados, ["DELETE"]);
});

test("a janela abre com 'Só eu' marcado e grava o que foi escolhido", () => {
  const js = readFileSync(new URL("../src/escolha-do-arroba.js", import.meta.url), "utf8");
  assert.match(js, /opcao\("eu", "onlyMe", true\)/);
  assert.match(js, /opcao\("todos", "public", false\)/);
  assert.match(js, /isPublic: modal\.querySelector\('\[name="obQuem"\]\[value="todos"\]'\)\.checked/);
  assert.doesNotMatch(js, /isPublic: true/);
});

test("ligar nas Configurações avisa antes; cancelar não muda nada, e desligar não pergunta", () => {
  const js = readFileSync(new URL("../src/settings.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const corpo = /publicToggle\.addEventListener\("click", (\(\) => \{[\s\S]*?\n    \})\);/.exec(js)[1];
  for (const [antes, aceita, depois, perguntas] of [[false, true, true, 1], [false, false, false, 1], [true, false, false, 0]]) {
    let perfil = { isPublic: antes }, n = 0;
    const shared = { t: (k) => k, getProfile: () => perfil, setProfile: (p) => (perfil = Object.assign({}, perfil, p)), publishProfile() {} };
    new Function("shared", "confirm", "refreshProfile", "scheduleSync", `(${corpo})()`)(shared, () => { n++; return aceita; }, () => {}, () => {});
    assert.deepEqual([perfil.isPublic, n], [depois, perguntas], `${antes} → ${aceita}`);
  }
});

test("desligar nas Configurações tira o perfil do ar na hora, sem passar pela Coleção", () => {
  const js = readFileSync(new URL("../src/settings.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const ouvinte = /publicToggle\.addEventListener\("click", (\(\) => \{[\s\S]*?\n    \})\);/.exec(js)[1];
  for (const [antes, chamadas] of [[true, 1], [false, 0]]) {
    let perfil = { isPublic: antes }, publicou = 0;
    const shared = { t: (k) => k, getProfile: () => perfil, setProfile: (p) => (perfil = { ...perfil, ...p }), publishProfile: (cartas, _, __, agora) => { publicou++; assert.deepEqual([cartas.length, agora], [0, true]); } };
    new Function("shared", "confirm", "refreshProfile", "scheduleSync", `(${ouvinte})()`)(shared, () => true, () => {}, () => {});
    assert.equal(perfil.isPublic, !antes);
    assert.equal(publicou, chamadas);
  }
});
