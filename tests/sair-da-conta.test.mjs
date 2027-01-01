// Sair da conta tira as cartas do aparelho (2026-12-30, src/troca-de-conta.js), e
// o aviso de quem está sem sessão diz a verdade (avisaSemConta, no shared.js).
//
// O defeito: sair só derrubava a sessão. As cartas ficavam à vista de quem usasse
// o aparelho, com "salvas SÓ neste aparelho" e "Criar conta" pra quem tinha conta
// e tudo na nuvem; e o que fosse marcado ali entrava na conta no próximo login.
//
// A regra que nenhum destes testes pode deixar cair: só se APAGA o que a nuvem
// confirmou ter. Na dúvida, a carta muda de nome e volta no próximo login.
import { test } from "node:test";
import assert from "node:assert/strict";
import { montaApp, ligaAbas, comSessao, SESSAO, UID } from "./lib/app-sync.mjs";
import { LOGIN, COLECAO, carta, meta, linha, cartasNaNuvem, cartasNoAparelho, guardadas, dono, adiciona, passaTempo, abre, aparelho, sai } from "./lib/conta.mjs";

const cartas = (n) => Array.from({ length: n }, (_, i) => `base1-${i + 1}`);
const faixa = (app) => (app.faixas[0] ? app.faixas[0].innerHTML : null);

test("tudo na nuvem: a sessão cai e as cartas saem do aparelho, sem pergunta", async () => {
  const nuvem = [linha("base1-1", "base1-2")];
  const app = await aparelho(nuvem);
  app.store["tcg-collector-theme-v1"] = "dark";
  app.store["tcg-collector-pre-import-v1"] = "{}";
  app.store["tcg-backup-exported-at"] = "1";
  await sai(app);
  assert.ok(!app.store[SESSAO]);
  assert.deepEqual(cartasNoAparelho(app), []);
  assert.deepEqual(guardadas(app), [], "nada escondido: a nuvem confirmou");
  assert.equal(dono(app), "visitante");
  ["tcg-collector-profile-v1", "tcg-collector-pre-import-v1", "tcg-backup-exported-at", "tcg-sync-pendente-v1"].forEach((k) => assert.ok(!(k in app.store), k));
  assert.equal(app.store["tcg-collector-theme-v1"], "dark", "preferência do aparelho fica");
  assert.equal(app.reloads.length, 1);
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-2"]);

  const depois = await abre({ store: app.store, nuvem });
  assert.equal(faixa(depois), null, "sem carta no aparelho não há aviso");
  await passaTempo();
  const volta = await abre({ hash: LOGIN, store: app.store, nuvem });
  assert.equal(volta.perguntas.length, 0);
  assert.deepEqual(cartasNoAparelho(volta), ["base1-1", "base1-2"], "ao entrar de novo, tudo volta");
  assert.deepEqual(cartasNaNuvem(volta), ["base1-1", "base1-2"]);
});

test("a carta por subir sobe antes, e só então sai do aparelho", async () => {
  const app = await aparelho([linha("base1-1")]);
  adiciona(app, "base1-4");
  await sai(app);
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-4"]);
  assert.deepEqual(cartasNoAparelho(app), []);
});

// A pendência sozinha não basta: aqui não há nenhuma anotada.
test("carta que a nuvem não tem, sem pendência anotada: a conferência acha e sobe", async () => {
  const nuvem = [linha("base1-1", "base1-2")];
  const app = await aparelho(nuvem);
  nuvem[0].data = { collection: carta("base1-1"), collectionMeta: meta("base1-1") };
  assert.equal(app.pendencia(), null);
  await sai(app);
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-2"]);
  assert.deepEqual(cartasNoAparelho(app), []);
});

test("sem rede: pergunta; tentar de novo resolve quando a rede volta", async () => {
  const app = await aparelho([linha("base1-1")]);
  adiciona(app, "base1-4");
  app.rede.cai = true;
  await sai(app);
  assert.match(app.saidas[0].innerHTML, /sair\.devendo/);
  assert.ok(app.store[SESSAO], "ainda não saiu");
  app.rede.cai = false;
  app.naSaida("tenta");
  await app.espera();
  assert.ok(!app.store[SESSAO]);
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-4"]);
  assert.deepEqual(guardadas(app), []);
});

test("sem rede, sair mesmo assim: some da tela, e volta e sobe no próximo login", async () => {
  const nuvem = [linha("base1-1")];
  const app = await aparelho(nuvem);
  adiciona(app, "base1-4");
  app.rede.cai = true;
  await sai(app);
  app.naSaida("sai");
  await app.espera();
  assert.ok(!app.store[SESSAO]);
  assert.deepEqual(cartasNoAparelho(app), []);
  assert.ok(app.store[`tcg-aparte-${UID}|${COLECAO}`]);
  assert.equal(app.reloads.length, 1);
  await passaTempo();
  const volta = await abre({ hash: LOGIN, store: app.store, nuvem });
  assert.equal(volta.perguntas.length, 0);
  assert.deepEqual(cartasNoAparelho(volta), ["base1-1", "base1-4"]);
  assert.deepEqual(cartasNaNuvem(volta), ["base1-1", "base1-4"]);
  assert.deepEqual(guardadas(volta), []);
});

test("sem rede e sem nada devendo: diz que não deu pra conferir, e fechar fica na conta", async () => {
  const app = await aparelho([linha("base1-1")]);
  app.rede.cai = true;
  await sai(app);
  assert.match(app.saidas[0].innerHTML, /sair\.semConferir/);
  app.naSaida("fica");
  await app.espera();
  assert.ok(app.store[SESSAO]);
  assert.deepEqual(cartasNoAparelho(app), ["base1-1"]);
  assert.equal(dono(app), UID);
  assert.equal(app.reloads.length, 0);
});

test("a nuvem lê mas não grava: não apaga", async () => {
  const app = await aparelho([linha("base1-1")]);
  adiciona(app, "base1-4");
  app.rede.pushOk = false;
  await sai(app);
  assert.match(app.saidas[0].innerHTML, /sair\.devendo/);
  assert.deepEqual(cartasNoAparelho(app), ["base1-1", "base1-4"]);
});

test("sessão que a nuvem já não aceita: sai sem perguntar, guardando as cartas", async () => {
  const nuvem = [linha("base1-1")];
  const primeiro = await aparelho(nuvem);
  adiciona(primeiro, "base1-4");
  const app = await abre({ store: primeiro.store, nuvem, tokenStatus: 400 });
  app.rede.aoPedir = (u) => { if (u.includes("/rest/v1/collections")) throw new Error("401"); };
  const s = JSON.parse(app.store[SESSAO]); s.ts = 1; app.store[SESSAO] = JSON.stringify(s);
  await sai(app);
  assert.ok(!app.store[SESSAO]);
  assert.ok(app.store[`tcg-aparte-${UID}|${COLECAO}`]);
});

test("mexeram em outra aba depois da conferência: guarda em vez de apagar", async () => {
  const app = await aparelho([linha("base1-1")]);
  app.sandbox.TCGShared.pushWishlist.disable = async () => {
    app.store[COLECAO] = JSON.stringify(carta("base1-1", "base1-7"));
  };
  await sai(app);
  assert.deepEqual(Object.keys(JSON.parse(app.store[`tcg-aparte-${UID}|${COLECAO}`])), ["base1-1", "base1-7"]);
});

test("outra aba aberta não devolve as cartas pro aparelho", async () => {
  const nuvem = [linha("base1-1", "base1-2")];
  const a = await aparelho(nuvem);
  const b = await abre({ store: a.store, nuvem });
  b.dispara("pageshow", { persisted: false });
  b.t.createCollectionStore("pokemon"); // a memória da aba tem as cartas
  ligaAbas(a, b);
  await sai(a);
  assert.equal(b.reloads.length, 1, "a outra aba recarrega");
  adiciona(b, "base1-9"); // toque antes de o recarregar acontecer
  assert.deepEqual(cartasNoAparelho(b), []);
  assert.equal(dono(b), "visitante");
});

test("resposta da nuvem que chega depois de sair não põe as cartas de volta", async () => {
  const nuvem = [linha("base1-1")];
  const app = await aparelho(nuvem);
  let solta;
  app.sandbox.caches = { delete: () => new Promise((r) => { solta = r; }) }; // segura o recarregar
  await sai(app);
  assert.equal(app.reloads.length, 0);
  const { writeSnapshot, assumeAparelho } = app.sandbox.TCGShared._nucleo;
  assert.equal(writeSnapshot({ collection: carta("base1-1") }, "pokemon"), false, "quem chama não pode dar por gravado");
  assumeAparelho(UID);
  assert.deepEqual(cartasNoAparelho(app), []);
  assert.equal(dono(app), "visitante");
  solta();
  await app.espera();
  assert.equal(app.reloads.length, 1);
});

// O que as telas com catálogo fazem ao abrir (app.js, cards.js, detail.js…): se
// a coleção nova não existe, traz a do formato antigo.
const abreTela = (app, g = "pokemon") => { const loja = app.t.createCollectionStore(g); loja.migrateLegacy(() => "Normal"); app.t.flushWrites(); return loja; };

test("coleção no formato antigo não ressuscita, nem ao sair nem no login seguinte", async () => {
  const nuvem = [linha("base1-1")];
  const app = await aparelho(nuvem);
  app.store["tcg-collector-pokemon-collection-v2"] = JSON.stringify({ "base1-55": { Normal: 1 } });
  app.store["tcg-collector-collection-v2"] = JSON.stringify({ "base1-55": { Normal: 1 } });
  await sai(app);
  assert.equal(abreTela(await abre({ store: app.store, nuvem })).has("base1-55"), false);
  delete app.store[COLECAO]; // a tela aberta acima gravou uma coleção vazia
  await passaTempo();
  const volta = montaApp({ hash: LOGIN, store: app.store, nuvem });
  // O catálogo chega (e a tela monta) enquanto a nuvem ainda não respondeu.
  let montou = false;
  volta.rede.aoPedir = (u) => { if (!montou && u.includes("/rest/v1/collections")) { montou = true; abreTela(volta); } };
  await volta.espera();
  assert.ok(montou);
  assert.deepEqual(cartasNoAparelho(volta), ["base1-1"]);
  assert.deepEqual(cartasNaNuvem(volta), ["base1-1"]);
});

test("o que só existe em formato antigo não se perde ao sair", async () => {
  const nuvem = [linha("base1-1")];
  const app = await aparelho(nuvem);
  const FICHARIO = "tcg-collector-pokemon-binders-v1", velho = JSON.stringify({ collection: [{ id: "f1" }], sale: [] });
  delete app.store["tcg-collector-lorcana-collection-v3"];
  app.store["tcg-collector-lorcana-collection-v2"] = JSON.stringify({ "lor-1": { Normal: 1 } });
  app.store[FICHARIO] = velho;
  await sai(app);
  assert.deepEqual(cartasNaNuvem(app, "lorcana"), ["lor-1"], "a coleção passa pro formato novo e sobe");
  assert.ok(!(FICHARIO in app.store), "o que não sobe some da tela");
  await passaTempo();
  const volta = await abre({ hash: LOGIN, store: app.store, nuvem });
  assert.equal(volta.store[FICHARIO], velho, "e volta no login");
  assert.ok(volta.t.createCollectionStore("lorcana").has("lor-1"));
});

test("carta marcada depois de sair não entra calada na conta", async () => {
  const nuvem = [linha("base1-1")];
  const saiu = await aparelho(nuvem);
  await sai(saiu);
  const semConta = await abre({ store: saiu.store, nuvem });
  adiciona(semConta, "base1-9");
  assert.equal(semConta.pendencia(), null, "não é da conta que saiu");
  await passaTempo();

  const volta = await abre({ hash: LOGIN, store: saiu.store, nuvem });
  assert.equal(volta.perguntas.length, 1);
  assert.match(volta.perguntas[0].innerHTML, /troca\.semContaTexto/);
  assert.match(volta.perguntas[0].innerHTML, /troca\.semContaNota/);
  volta.responde(false);
  await volta.espera();
  assert.deepEqual(cartasNaNuvem(volta), ["base1-1"]);
  assert.deepEqual(cartasNoAparelho(volta), ["base1-1"]);

  // As separadas voltam pra quem marcou, quando a conta sai de novo.
  await passaTempo();
  const logado = await abre({ store: saiu.store, nuvem });
  await sai(logado);
  assert.deepEqual(cartasNoAparelho(logado), ["base1-9"]);
  assert.deepEqual(guardadas(logado), []);
  await passaTempo();
  const junta = await abre({ hash: LOGIN, store: saiu.store, nuvem });
  junta.responde(true);
  await junta.espera();
  assert.deepEqual(cartasNaNuvem(junta), ["base1-1", "base1-9"]);
});

// ── O aviso ─────────────────────────────────────────────────────────────────
const semSessao = (extra = {}) => ({ [COLECAO]: JSON.stringify(carta(...cartas(25))), ...extra });
const DA_CONTA = { "tcg-sync-visto-v1": JSON.stringify({ u: UID, g: {} }) };

test("carta que é de uma conta: o aviso manda entrar, e não criar conta", async () => {
  const app = await abre({ seed: semSessao(DA_CONTA) });
  assert.match(faixa(app), /aviso\.daConta/);
  assert.match(faixa(app), /auth\.signIn/);
  assert.doesNotMatch(faixa(app), /backup\.banner|conta\.criar/);
  assert.equal(app.faixas.length, 1);
  adiciona(app, "base1-90"); // edição sem sessão numa coleção que é da conta
  const depois = await abre({ store: app.store });
  assert.match(faixa(depois), /aviso\.devendo/, "agora há o que salvar");
});

test("sessão que vence sozinha avisa já nesta página, e não mexe nas cartas", async () => {
  const velha = JSON.stringify({ access_token: "t1", refresh_token: "r1", user: { id: UID, email: "a@b.c" }, ts: 1 });
  const app = await abre({ seed: semSessao({ ...DA_CONTA, [SESSAO]: velha }), tokenStatus: 400 });
  assert.ok(!app.store[SESSAO]);
  assert.match(faixa(app), /aviso\.daConta/);
  assert.equal(cartasNoAparelho(app).length, 25);
});

test("quem nunca teve conta: convite a partir de 20 cartas, salvo backup recente ou 'agora não'", async () => {
  assert.match(faixa(await abre({ seed: semSessao() })), /backup\.banner[\s\S]*conta\.criar/);
  assert.equal(faixa(await abre({ seed: { [COLECAO]: JSON.stringify(carta(...cartas(19))) } })), null);
  assert.equal(faixa(await abre({ seed: semSessao({ "tcg-backup-exported-at": String(Date.now()) }) })), null);
  assert.equal(faixa(await abre({ seed: semSessao({ "tcg-backup-snooze-until": String(Date.now() + 1e6) }) })), null);
});

test("logado, voltando do login ou na tela de login, não há aviso", async () => {
  assert.equal(faixa(await abre({ seed: comSessao(semSessao(DA_CONTA)), nuvem: [linha(...cartas(25))] })), null);
  assert.equal(faixa(await abre({ hash: LOGIN, seed: semSessao(DA_CONTA), nuvem: [linha(...cartas(25))] })), null);
  for (const caminho of ["/login", "/login.html"]) {
    const app = montaApp({ seed: semSessao() }); // o boot espera a volta do login antes do aviso
    app.sandbox.location.pathname = caminho;
    await app.espera();
    assert.equal(faixa(app), null, caminho);
  }
});
