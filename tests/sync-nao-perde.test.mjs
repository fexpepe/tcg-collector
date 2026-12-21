// A coleção nunca se perde (Fase 1 do docs/PLANO-ROBUSTEZ-2026-12.md).
//
// Cada teste é um caso em que uma carta sumia ou ficava presa num aparelho só,
// reproduzido com o shared.js real antes da correção (2026-12-21): editar
// antes de o boot ler a nuvem, aba antiga por cima do outro aparelho, importar,
// sair com envio no meio, sair da conta, desfazer, duas abas.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { montaApp, ligaAbas, comSessao, PENDENCIA, UID } from "./lib/app-sync.mjs";

const COLECAO = "tcg-collector-pokemon-collection-v3";
const carta = (...ids) => Object.fromEntries(ids.map((id) => [id, { Normal: { NM: 1 } }]));
const meta = (...ids) => ({ mod: Object.fromEntries(ids.map((id) => [id, 1000])), del: {} });
const linhaPokemon = (...ids) => ({ game: "pokemon", data: { collection: carta(...ids), collectionMeta: meta(...ids) } });
const naNuvem = (app, game = "pokemon") => (app.nuvem.find((l) => l.game === game) || { data: {} }).data;
const cartasNaNuvem = (app) => Object.keys(naNuvem(app).collection || {}).sort();
const cartasNoAparelho = (app) => Object.keys(JSON.parse(app.ls.getItem(COLECAO) || "{}")).sort();
const passaTempo = () => new Promise((r) => setTimeout(r, 3)); // a versão da linha é em ms
const adiciona = (app, id) => { app.t.createCollectionStore("pokemon").add(id, "Normal", "NM", 1); app.t.flushWrites(); };
const rodada = async (app) => { for (const fn of app.intervalos) fn(); await app.espera(); };
const esconde = async (app) => { app.sandbox.document.visibilityState = "hidden"; app.dispara("visibilitychange"); await app.espera(); };
const mostra = async (app) => { app.sandbox.document.visibilityState = "visible"; app.dispara("visibilitychange"); await app.espera(); };

// Aparelho com a conta em dia: o 1º boot traz a nuvem e recarrega; a página
// seguinte abre sem novidade e com o laço ligado.
async function aparelho(nuvem) {
  const primeiro = montaApp({ seed: comSessao(), nuvem });
  await primeiro.espera();
  const app = montaApp({ store: primeiro.store, nuvem });
  await app.espera();
  assert.equal(app.intervalos.length, 1, "o laço de sync tem de estar ligado");
  await passaTempo();
  return app;
}
const conta = (...linhas) => linhas.map((l) => ({ updated_at: "2026-10-08T10:00:00.000+00:00", ...l }));

// ── 1A: a pendência nasce junto da edição ───────────────────────────────────
test("editar ANTES de o boot ler a nuvem: a carta sobe", async () => {
  const app = montaApp({ seed: comSessao(), linhas: [] });
  adiciona(app, "base1-4"); // o boot ainda está esperando a nuvem
  await app.espera();
  await rodada(app);
  assert.deepEqual(cartasNaNuvem(app), ["base1-4"]);
  assert.equal(app.pendencia(), null, "subiu: nada devendo");
});

test("a edição vira pendência no ato, sem depender da saída da página", async () => {
  const app = await aparelho(conta(linhaPokemon("base1-1")));
  adiciona(app, "base1-4");
  assert.deepEqual(app.pendencia(), { u: UID, g: ["pokemon"] });
});

test("sem conta não há pendência", async () => {
  const app = montaApp({});
  await app.espera();
  adiciona(app, "base1-4");
  assert.equal(app.pendencia(), null);
});

test("página fechada no meio do envio: o próximo boot sobe", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const app = await aparelho(nuvem);
  adiciona(app, "base1-4");
  app.rede.aoPedir = () => new Promise(() => {}); // o pedido saiu e a página morreu antes da resposta
  for (const fn of app.intervalos) fn();
  await app.espera();
  const depois = montaApp({ store: app.store, nuvem });
  await depois.espera();
  assert.deepEqual(cartasNaNuvem(depois), ["base1-1", "base1-4"]);
  assert.equal(depois.pendencia(), null);
});

test("edição feita DURANTE o envio continua devendo e sobe na rodada seguinte", async () => {
  const app = await aparelho(conta(linhaPokemon("base1-1")));
  adiciona(app, "base1-4");
  let feito = false;
  app.rede.aoPedir = (u, init) => { if (init.method === "POST" && !feito) { feito = true; adiciona(app, "base1-5"); } };
  await rodada(app);
  assert.ok(feito);
  assert.deepEqual(app.pendencia(), { u: UID, g: ["pokemon"] }, "a 2ª carta ainda não subiu");
  await rodada(app);
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-4", "base1-5"]);
  assert.equal(app.pendencia(), null);
});

test("clique que ainda não tinha ido pro disco não se perde quando a nuvem traz novidade", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const app = montaApp({ seed: comSessao(), nuvem });
  app.t.createCollectionStore("pokemon").add("base1-4", "Normal", "NM", 1); // sem flush: é o que os 250 ms seguram
  await app.espera();
  app.dispara("pagehide"); // o reload que o boot pediu
  await app.espera();
  assert.deepEqual(cartasNoAparelho(app), ["base1-1", "base1-4"]);
  const depois = montaApp({ store: app.store, nuvem });
  await depois.espera();
  assert.deepEqual(cartasNaNuvem(depois), ["base1-1", "base1-4"]);
});

test("sair da conta envia antes o que falta", async () => {
  const app = await aparelho(conta(linhaPokemon("base1-1")));
  adiciona(app, "base1-4");
  await app.t.authSignOut();
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-4"]);
});

test("sair da conta sem rede não trava, e a carta fica devendo pra mesma conta", async () => {
  const app = await aparelho(conta(linhaPokemon("base1-1")));
  adiciona(app, "base1-4");
  app.rede.cai = true;
  await app.t.authSignOut();
  assert.deepEqual(app.pendencia(), { u: UID, g: ["pokemon"] });
  assert.deepEqual(cartasNoAparelho(app), ["base1-1", "base1-4"]);
});

test("nuvem fora do ar no boot: quando volta, a mesma página sobe a edição", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const emDia = await aparelho(nuvem);
  const app = montaApp({ store: emDia.store, nuvem });
  app.rede.cai = true;
  await app.espera();
  adiciona(app, "base1-4");
  await rodada(app);
  assert.deepEqual(cartasNaNuvem(app), ["base1-1"]);
  app.rede.cai = false;
  await rodada(app);
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-4"]);
});

// ── 1B: não passar por cima do outro aparelho ───────────────────────────────
test("aba antiga aberta no PC não apaga o que o celular adicionou", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const pc = await aparelho(nuvem);
  const cel = await aparelho(nuvem);
  adiciona(cel, "base1-4");
  await rodada(cel);
  await passaTempo();
  adiciona(pc, "base1-5"); // a página do PC está aberta desde antes
  await rodada(pc);
  assert.deepEqual(cartasNaNuvem(pc), ["base1-1", "base1-4", "base1-5"]);
  assert.deepEqual(cartasNoAparelho(pc), ["base1-1", "base1-4", "base1-5"], "e o PC passa a mostrar a do celular");
  adiciona(pc, "base1-6"); // a memória da página também tem de ter a do celular
  await rodada(pc);
  assert.deepEqual(cartasNaNuvem(pc), ["base1-1", "base1-4", "base1-5", "base1-6"]);
});

test("aba antiga que SAI da tela também não apaga (envio de saída é condicional)", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const pc = await aparelho(nuvem);
  const cel = await aparelho(nuvem);
  adiciona(cel, "base1-4");
  await rodada(cel);
  await passaTempo();
  adiciona(pc, "base1-5");
  await esconde(pc);
  assert.ok(cartasNaNuvem(pc).includes("base1-4"), "o envio de saída passou por cima do celular");
  assert.ok(pc.pendencia(), "não subiu: segue devendo");
  const depois = montaApp({ store: pc.store, nuvem });
  await depois.espera();
  assert.deepEqual(cartasNaNuvem(depois), ["base1-1", "base1-4", "base1-5"]);
});

test("envio de saída sem conflito sobe na hora, num pedido só por jogo", async () => {
  const app = await aparelho(conta(linhaPokemon("base1-1")));
  adiciona(app, "base1-4");
  const antes = app.pushes.length;
  await esconde(app);
  assert.equal(app.pushes.length, antes + 1);
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-4"]);
  assert.equal(app.pendencia(), null);
});

test("jogo novo na saída: cria a linha, mas não troca a que o outro aparelho acabou de criar", async () => {
  const nuvem = conta();
  const pc = await aparelho(nuvem);
  const cel = await aparelho(nuvem);
  adiciona(cel, "base1-4");
  await esconde(cel);
  assert.deepEqual(cartasNaNuvem(cel), ["base1-4"]);
  await passaTempo();
  adiciona(pc, "base1-5");
  await esconde(pc);
  assert.deepEqual(cartasNaNuvem(pc), ["base1-4"]);
  assert.ok(pc.pendencia());
});

test("voltar pra aba traz o que mudou no outro aparelho", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const pc = await aparelho(nuvem);
  const cel = await aparelho(nuvem);
  await esconde(pc);
  adiciona(cel, "base1-4");
  await rodada(cel);
  await mostra(pc);
  assert.deepEqual(cartasNoAparelho(pc), ["base1-1", "base1-4"]);
  assert.ok(pc.t.createCollectionStore("pokemon").has("base1-4"), "a tela lê da memória");
});

test("a linha perdeu uma carta que este aparelho tem: o boot devolve", async () => {
  const nuvem = conta(linhaPokemon("base1-1", "base1-4"));
  const app = await aparelho(nuvem);
  // Os dois aparelhos enviaram no mesmo instante e o outro ganhou.
  nuvem[0] = { ...linhaPokemon("base1-1"), updated_at: "2026-12-20T10:00:00.000+00:00" };
  const depois = montaApp({ store: app.store, nuvem });
  await depois.espera();
  assert.deepEqual(cartasNaNuvem(depois), ["base1-1", "base1-4"]);
  assert.equal(depois.reloads.length, 0, "não há novidade pra este aparelho: não recarrega");
});

test("dois aparelhos em dia não ficam se reenviando a mesma coisa", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const pc = await aparelho(nuvem);
  const cel = await aparelho(nuvem);
  adiciona(cel, "base1-4");
  await rodada(cel);
  await passaTempo();
  let envios = 0;
  for (let i = 0; i < 3; i++) {
    for (const quem of [pc, cel]) {
      const app = montaApp({ store: quem.store, nuvem });
      await app.espera();
      envios += app.pushes.length;
      await passaTempo();
    }
  }
  assert.equal(envios, 0, "o que veio da nuvem não precisa voltar pra ela");
});

test("carta apagada num aparelho não volta do outro", async () => {
  const nuvem = conta(linhaPokemon("base1-1", "base1-4"));
  const pc = await aparelho(nuvem);
  const cel = await aparelho(nuvem);
  cel.t.createCollectionStore("pokemon").add("base1-4", "Normal", "NM", -1);
  cel.t.flushWrites();
  await rodada(cel);
  await passaTempo();
  adiciona(pc, "base1-5");
  await rodada(pc);
  assert.deepEqual(cartasNaNuvem(pc), ["base1-1", "base1-5"]);
});

test("venda e custo apagados num aparelho não voltam do outro", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const cel = await aparelho(nuvem);
  const sid = cel.t.createSoldStore().add({ cardId: "base1-9", price: 10, cur: "BRL" });
  cel.t.createCostsStore().set("base1-1", "Normal", 5, "BRL");
  await rodada(cel);
  await passaTempo();
  const pc = await aparelho(nuvem); // recebeu a venda e o custo
  assert.equal(pc.t.createSoldStore().list().length, 1);
  cel.t.createSoldStore().remove(sid);
  cel.t.createCostsStore().set("base1-1", "Normal", 0, "BRL");
  await rodada(cel);
  assert.equal(cel.t.createCostsStore().get("base1-1", "Normal"), null);
  assert.equal(cel.t.createCostsStore().any(), false);
  await passaTempo();
  const pc2 = montaApp({ store: pc.store, nuvem });
  await pc2.espera();
  assert.equal(pc2.t.createSoldStore().list().length, 0);
  assert.equal(pc2.t.createCostsStore().get("base1-1", "Normal"), null);
});

// ── Desfazer e importar ─────────────────────────────────────────────────────
test("desfazer depois que a exclusão já subiu: o item fica, nos dois aparelhos", async () => {
  const lista = { lists: [{ id: "l1", name: "Trocas", entries: [], updatedAt: 1000 }], deleted: {} };
  const nuvem = conta({ game: "pokemon", data: { ...linhaPokemon("base1-1").data, lists: lista } });
  const LISTAS = "tcg-collector-lists-all-v1";
  const cel = await aparelho(nuvem);
  const pc = await aparelho(nuvem);
  const desfaz = cel.t.snapshotKeys([LISTAS]);
  cel.t.createListStore().remove("l1");
  await rodada(cel);
  await passaTempo();
  const pc2 = montaApp({ store: pc.store, nuvem });
  await pc2.espera();
  assert.equal(JSON.parse(pc2.ls.getItem(LISTAS)).lists.length, 0, "a exclusão chegou no PC");
  await passaTempo();
  desfaz(true);
  const cel2 = montaApp({ store: cel.store, nuvem });
  await cel2.espera();
  await passaTempo();
  const pc3 = montaApp({ store: pc2.store, nuvem });
  await pc3.espera();
  assert.deepEqual(JSON.parse(pc3.ls.getItem(LISTAS)).lists.map((l) => l.id), ["l1"], "o PC recebe a lista de volta");
  assert.deepEqual(JSON.parse(cel2.ls.getItem(LISTAS)).lists.map((l) => l.id), ["l1"]);
});

test("desfazer cartas somadas à coleção apaga também do outro aparelho", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const cel = await aparelho(nuvem);
  const pc = await aparelho(nuvem);
  const desfaz = cel.t.snapshotKeys([COLECAO, "tcg-collector-pokemon-collection-meta-v1"]);
  adiciona(cel, "base1-4");
  await rodada(cel);
  await passaTempo();
  const pc2 = montaApp({ store: pc.store, nuvem });
  await pc2.espera();
  assert.deepEqual(cartasNoAparelho(pc2), ["base1-1", "base1-4"]);
  await passaTempo();
  desfaz(true);
  const cel2 = montaApp({ store: cel.store, nuvem });
  await cel2.espera();
  await passaTempo();
  const pc3 = montaApp({ store: pc2.store, nuvem });
  await pc3.espera();
  assert.deepEqual(cartasNoAparelho(cel2), ["base1-1"]);
  assert.deepEqual(cartasNoAparelho(pc3), ["base1-1"]);
});

// ── 1C: duas abas ───────────────────────────────────────────────────────────
async function duasAbas(seed = {}) {
  const nuvem = conta(linhaPokemon("base1-1"));
  const base = await aparelho(nuvem);
  Object.assign(base.store, seed);
  const a = montaApp({ store: base.store, nuvem });
  const b = montaApp({ store: base.store, nuvem });
  await a.espera(); await b.espera();
  ligaAbas(a, b);
  return [a, b];
}

test("duas abas: a que ficou atrás não apaga venda, custo, item manual nem lista da outra", async () => {
  const [a, b] = await duasAbas();
  // As duas já leram tudo antes de qualquer gravação.
  for (const x of [a, b]) { x.t.createSoldStore(); x.t.createCostsStore(); x.t.createManualItemsStore(); x.t.createListStore(); }
  const poe = (x, n) => {
    x.t.createSoldStore().add({ cardId: `base1-${n}`, price: 10, cur: "BRL" });
    x.t.createCostsStore().set(`base1-${n}`, "Normal", 5, "BRL");
    x.t.createManualItemsStore().add({ n: `Box ${n}`, q: 1, v: 1, cur: "BRL" });
    x.t.createListStore().create({ name: `Lista ${n}` });
    x.t.flushWrites();
  };
  poe(a, 1); poe(b, 2); poe(a, 3);
  const depois = montaApp({ store: a.store, nuvem: a.nuvem });
  assert.equal(depois.t.createSoldStore().list().length, 3, "vendas");
  assert.equal(depois.t.createCostsStore().entries().length, 3, "custos");
  assert.equal(depois.t.createManualItemsStore().list().length, 3, "itens manuais");
  assert.equal(depois.t.createListStore().list().length, 3, "listas");
});

test("duas abas: preço anotado numa não some na outra", async () => {
  const [a, b] = await duasAbas();
  const pa = a.t.createPriceStore("pokemon"), pb = b.t.createPriceStore("pokemon");
  pa.setPrice("base1-1", "Normal", "NM", 10); a.t.flushWrites();
  pb.setPrice("base1-2", "Normal", "NM", 20); b.t.flushWrites();
  const p = JSON.parse(a.ls.getItem("tcg-collector-pokemon-prices-v1"));
  assert.deepEqual(Object.keys(p).sort(), ["base1-1", "base1-2"]);
});

test("envio de uma aba não dá baixa na pendência do que a outra gravou no meio", async () => {
  const [a, b] = await duasAbas();
  adiciona(a, "base1-4");
  let feito = false;
  a.rede.aoPedir = (u, init) => { if (init.method === "POST" && !feito) { feito = true; adiciona(b, "base1-5"); } };
  await rodada(a);
  assert.ok(a.pendencia(), "a carta da outra aba ainda não subiu");
  await rodada(b);
  assert.deepEqual(cartasNaNuvem(b), ["base1-1", "base1-4", "base1-5"]);
});

test("venda que não coube no aparelho devolve null: a carta não pode sair da coleção", () => {
  const app = montaApp({});
  const grava = app.ls.setItem;
  app.ls.setItem = (k, v) => { if (k.includes("-sold-")) throw new Error("QuotaExceededError"); grava(k, v); };
  const vendas = app.t.createSoldStore();
  assert.equal(vendas.add({ cardId: "base1-4", price: 10, cur: "BRL" }), null);
  assert.equal(vendas.list().length, 0, "e a memória não mostra venda que não foi gravada");
});

// ── 1D: o aviso ─────────────────────────────────────────────────────────────
test("faixa 'ainda não salvo': aparece na 2ª falha seguida e some quando sobe", async () => {
  const app = await aparelho(conta(linhaPokemon("base1-1")));
  app.rede.cai = true;
  await rodada(app);
  assert.equal(app.faixas.length, 0, "sem edição não há o que avisar");
  adiciona(app, "base1-4");
  await rodada(app);
  assert.equal(app.faixas.length, 0, "uma falha só é soluço de rede");
  await rodada(app);
  assert.equal(app.faixas.length, 1);
  await rodada(app);
  assert.equal(app.faixas.length, 1, "não empilha");
  app.rede.cai = false;
  app.dispara("online"); // a rede voltou: não espera os 20 s
  await app.espera();
  assert.equal(app.faixas.length, 0);
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-4"]);
});

test("envio de saída que perdeu a vez pro outro aparelho não conta como falha", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const pc = await aparelho(nuvem);
  const cel = await aparelho(nuvem);
  adiciona(cel, "base1-4");
  await rodada(cel);
  await passaTempo();
  for (const id of ["base1-5", "base1-6", "base1-7"]) { adiciona(pc, id); pc.sandbox.document.visibilityState = "hidden"; pc.dispara("pageshow"); pc.dispara("pagehide"); await pc.espera(); }
  assert.equal(pc.faixas.length, 0);
});

test("importar e desfazer pela página de backup deixam o jogo devendo", async () => {
  const { readFileSync } = await import("node:fs");
  const vm = await import("node:vm");
  const app = await aparelho(conta(linhaPokemon("base1-1")));
  app.sandbox.TCGBackupImport = null;
  vm.runInContext(readFileSync(new URL("../src/backup-import.js", import.meta.url), "utf8")
    .replace("window.TCGBackupImport = {", "window.__imp = { applyBackupImport };\n  window.TCGBackupImport = {"), app.sandbox);
  app.sandbox.__imp.applyBackupImport({ [COLECAO]: carta("base1-1", "base1-8"), "tcg-collector-pokemon-collection-meta-v1": meta("base1-1", "base1-8") });
  assert.ok(app.pendencia().g.includes("pokemon"));
  const depois = montaApp({ store: app.store, nuvem: app.nuvem });
  await depois.espera();
  assert.deepEqual(cartasNaNuvem(depois), ["base1-1", "base1-8"]);
});

// ── Achados da revisão independente (2026-12-21) ────────────────────────────
const LOGIN = "#access_token=t1&refresh_token=r1";
const perfil = { "tcg-collector-profile-v1": JSON.stringify({ handle: "teste" }) };

test("login num aparelho sem espaço: a página seguinte não sobe a coleção incompleta", async () => {
  const nuvem = conta(linhaPokemon("base1-1", "base1-2", "base1-3", "base1-4"));
  const login = montaApp({ hash: LOGIN, seed: { ...perfil }, nuvem, cota: 60 });
  await login.espera();
  const app = montaApp({ store: { ...login.store, ...comSessao() }, nuvem, cota: 60 });
  await app.espera();
  adiciona(app, "base1-9");
  await rodada(app);
  await esconde(app);
  for (const id of ["base1-1", "base1-2", "base1-3", "base1-4"]) assert.ok(cartasNaNuvem(app).includes(id), `${id} sumiu da nuvem`);
});

test("clique durante o envio do login: nem apaga o que veio da nuvem, nem se perde", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const login = montaApp({ hash: LOGIN, seed: { ...perfil }, nuvem });
  login.t.createCollectionStore("pokemon"); // a página já tinha a coleção (vazia) na memória
  let feito = false;
  login.rede.aoPedir = (u, init) => { if (init.method === "POST" && u.includes("/collections") && !feito) { feito = true; adiciona(login, "base1-9"); } };
  await login.espera();
  assert.ok(feito);
  assert.deepEqual(cartasNoAparelho(login), ["base1-1", "base1-9"]);
  assert.ok(login.pendencia(), "a carta do clique ainda não subiu");
  const app = montaApp({ store: { ...login.store, ...comSessao() }, nuvem });
  await app.espera();
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-9"]);
});

test("venda apagada e custo editado num aparelho vencem mesmo que o outro tenha mexido em OUTRO item depois", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const cel = await aparelho(nuvem);
  const sid = cel.t.createSoldStore().add({ cardId: "base1-9", price: 10, cur: "BRL" });
  cel.t.createCostsStore().set("base1-1", "Normal", 5, "BRL");
  await rodada(cel);
  await passaTempo();
  const pc = await aparelho(nuvem);
  cel.t.createSoldStore().remove(sid);
  cel.t.createCostsStore().set("base1-1", "Normal", 50, "BRL");
  await rodada(cel);
  await passaTempo();
  pc.t.createSoldStore().add({ cardId: "base1-8", price: 20, cur: "BRL" }); // sem ter visto o celular
  pc.t.createCostsStore().set("base1-2", "Normal", 7, "BRL");
  await rodada(pc);
  assert.deepEqual([...pc.t.createSoldStore().list().map((v) => v.cardId)], ["base1-8"]); // lista nasce noutro contexto vm
  assert.equal(pc.t.createCostsStore().get("base1-1", "Normal").v, 50);
  assert.equal(pc.t.createCostsStore().get("base1-2", "Normal").v, 7);
});

test("desfazer a exclusão de uma venda que já tinha subido: ela volta nos dois", async () => {
  const VENDAS = "tcg-collector-collection-sold-v1";
  const nuvem = conta(linhaPokemon("base1-1"));
  const cel = await aparelho(nuvem);
  const sid = cel.t.createSoldStore().add({ cardId: "base1-9", price: 10, cur: "BRL" });
  await rodada(cel);
  await passaTempo();
  const desfaz = cel.t.snapshotKeys([VENDAS]);
  cel.t.createSoldStore().remove(sid);
  await rodada(cel);
  const pc = await aparelho(nuvem);
  assert.equal(pc.t.createSoldStore().list().length, 0);
  desfaz(true);
  const cel2 = montaApp({ store: cel.store, nuvem });
  await cel2.espera();
  await passaTempo();
  const pc2 = montaApp({ store: pc.store, nuvem });
  await pc2.espera();
  assert.equal(cel2.t.createSoldStore().list().length, 1);
  assert.equal(pc2.t.createSoldStore().list().length, 1);
});

test("favorito que desceu da nuvem não some no toque seguinte", async () => {
  const FAV = "tcg-collector-favorites-v1", META = "tcg-collector-favorites-meta-v1";
  const nuvem = conta(linhaPokemon("base1-1"));
  const pc = await aparelho(nuvem);
  const favoritos = pc.t.createIdStore(FAV, META);
  await esconde(pc);
  nuvem[0] = { ...nuvem[0], data: { ...nuvem[0].data, favorites: ["25", "6"], favoritesMeta: { updatedAt: Date.now() } }, updated_at: new Date(Date.now() + 5).toISOString() };
  await mostra(pc);
  favoritos.toggle("1");
  pc.t.flushWrites();
  assert.deepEqual(JSON.parse(pc.ls.getItem(FAV)).sort(), ["1", "25", "6"]);
});

test("envio velho que chega depois do novo não esconde a carta: ela volta a dever e sobe", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const app = await aparelho(nuvem);
  adiciona(app, "base1-4");
  let solta;
  app.rede.aoPedir = (u, init) => (init.method === "POST" ? new Promise((r) => { solta = r; }) : null);
  for (const fn of app.intervalos) fn();
  await app.espera();
  adiciona(app, "base1-5");
  await esconde(app); // PATCH com as duas passa na frente
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-4", "base1-5"]);
  app.rede.aoPedir = null;
  solta();            // o POST antigo aterrissa por cima
  await app.espera();
  const depois = montaApp({ store: app.store, nuvem });
  await depois.espera();
  assert.deepEqual(cartasNaNuvem(depois), ["base1-1", "base1-4", "base1-5"]);
});

test("preços antigos empatados: os dois aparelhos chegam no mesmo valor e param de enviar", async () => {
  const preco = (v) => ({ "base1-1": { Normal: { prices: { NM: v }, source: "manual", updatedAt: "2026-05-01" } } });
  const nuvem = conta({ game: "pokemon", data: { ...linhaPokemon("base1-1").data, prices: preco(10) } });
  const lojas = [await aparelho(nuvem), await aparelho(nuvem)].map((a) => a.store);
  lojas[1]["tcg-collector-pokemon-prices-v1"] = JSON.stringify(preco(20));
  delete lojas[1]["tcg-sync-visto-v1"];
  const envios = [];
  for (let i = 0; i < 8; i++) {
    const app = montaApp({ store: lojas[i % 2], nuvem });
    await app.espera();
    envios.push(app.pushes.length);
    await passaTempo();
  }
  assert.deepEqual(envios.slice(4), [0, 0, 0, 0], `envios por página: ${envios}`);
});

test("sem rede, apagar a última carta do jogo: a exclusão sobe quando a rede volta", async () => {
  const nuvem = conta(linhaPokemon("base1-1"));
  const emDia = await aparelho(nuvem);
  const app = montaApp({ store: emDia.store, nuvem });
  app.rede.cai = true;
  await app.espera();
  app.t.createCollectionStore("pokemon").add("base1-1", "Normal", "NM", -1);
  app.t.flushWrites();
  await rodada(app);
  assert.ok(app.pendencia());
  app.rede.cai = false;
  await rodada(app);
  assert.deepEqual(cartasNaNuvem(app), []);
});

test("token recusado no meio da página: renova e sobe na rodada seguinte", async () => {
  const app = await aparelho(conta(linhaPokemon("base1-1")));
  adiciona(app, "base1-4");
  app.rede.recusa = 1;
  await rodada(app);
  assert.equal(app.tokens.length, 1);
  await rodada(app);
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-4"]);
});

// ── 1E: outra conta no mesmo aparelho ───────────────────────────────────────
// A conta A usou o aparelho e saiu com uma carta que não chegou a subir.
async function aparelhoDaContaA() {
  const nuvemA = conta(linhaPokemon("base1-1"));
  const a = await aparelho(nuvemA);
  adiciona(a, "base1-2");
  delete a.store["tcg-supabase-session-v1"];
  return { store: a.store, nuvemA };
}
const entra = async (store, nuvem, uid) => {
  const app = montaApp({ hash: LOGIN, store, nuvem, uid });
  await app.espera();
  return app;
};

test("outra conta entrando: nada desce nem sobe antes da resposta", async () => {
  const { store } = await aparelhoDaContaA();
  const b = await entra(store, conta(linhaPokemon("base1-9")), "u-b");
  assert.equal(b.perguntas.length, 1);
  assert.match(b.perguntas[0].innerHTML, /troca\.contaTitulo/);
  assert.equal(b.pushes.length + b.gets.length, 0);
  // fechou a página sem responder: a próxima pergunta de novo, e uma aba aberta não sobe nada
  const depois = montaApp({ store, nuvem: b.nuvem, uid: "u-b" });
  await depois.espera();
  assert.equal(depois.perguntas.length, 1);
  assert.equal(depois.pushes.length + depois.gets.length, 0);
});

test("manter separadas: cada conta fica com o que é seu, e a edição que não subiu volta com a dona", async () => {
  const { store, nuvemA } = await aparelhoDaContaA();
  const nuvemB = conta(linhaPokemon("base1-9"));
  const b = await entra(store, nuvemB, "u-b");
  b.responde(false);
  await b.espera();
  assert.deepEqual(cartasNoAparelho(b), ["base1-9"]);
  assert.deepEqual(cartasNaNuvem(b), ["base1-9"]);
  assert.notEqual(JSON.parse(store["tcg-collector-profile-v1"] || "{}").handle, "teste", "o @ da outra conta não fica");
  delete store["tcg-supabase-session-v1"];
  await passaTempo();
  const a = await entra(store, nuvemA, UID);
  a.responde(false);
  await a.espera();
  assert.deepEqual(cartasNoAparelho(a), ["base1-1", "base1-2"]);
  assert.deepEqual(cartasNaNuvem(a), ["base1-1", "base1-2"], "a carta presa subiu pra conta certa");
  assert.deepEqual(cartasNaNuvem(b), ["base1-9"]);
});

test("juntar: as cartas do aparelho entram na conta nova", async () => {
  const { store, nuvemA } = await aparelhoDaContaA();
  const b = await entra(store, conta(linhaPokemon("base1-9")), "u-b");
  b.responde(true);
  await b.espera();
  assert.deepEqual(cartasNaNuvem(b), ["base1-1", "base1-2", "base1-9"]);
  assert.deepEqual(cartasNaNuvem({ nuvem: nuvemA }), ["base1-1"]);
});

test("respondida só na página seguinte, com a sessão já aberta: vale igual", async () => {
  const { store } = await aparelhoDaContaA();
  const nuvemB = conta(linhaPokemon("base1-9"));
  await entra(store, nuvemB, "u-b");
  const pagina = montaApp({ store, nuvem: nuvemB, uid: "u-b" });
  await pagina.espera();
  pagina.responde(true);
  await pagina.espera();
  assert.equal(pagina.reloads.length, 1);
  const depois = montaApp({ store, nuvem: nuvemB, uid: "u-b" });
  await depois.espera();
  assert.equal(depois.perguntas.length, 0, "pergunta uma vez só");
  assert.deepEqual(cartasNaNuvem(depois), ["base1-1", "base1-2", "base1-9"]);
});

test("não pergunta: mesma conta de volta, primeira conta do aparelho, aparelho sem cartas", async () => {
  const { store, nuvemA } = await aparelhoDaContaA();
  const mesma = await entra(store, nuvemA, UID);
  assert.equal(mesma.perguntas.length, 0);
  assert.deepEqual(cartasNaNuvem(mesma), ["base1-1", "base1-2"]);

  const semConta = montaApp({});
  await semConta.espera();
  adiciona(semConta, "base1-4");
  const primeira = await entra(semConta.store, [], "u-b");
  assert.equal(primeira.perguntas.length, 0);
  assert.deepEqual(cartasNaNuvem(primeira), ["base1-4"]);

  const vazio = await aparelho(conta({ game: "pokemon", data: { collection: {}, decks: { decks: [], updatedAt: 5 }, sold: { items: {}, order: [], updatedAt: 5 } } }));
  const outra = await entra(vazio.store, conta(linhaPokemon("base1-9")), "u-b");
  assert.equal(outra.perguntas.length, 0);
  assert.deepEqual(cartasNaNuvem(outra), ["base1-9"]);
});

test("sem conseguir perguntar, não mistura: sai da conta e as cartas ficam", async () => {
  const { store } = await aparelhoDaContaA();
  const app = montaApp({ hash: LOGIN, store, nuvem: conta(linhaPokemon("base1-9")), uid: "u-b" });
  app.rede.semScript = true;
  await app.espera();
  assert.equal(app.pushes.length, 0);
  assert.ok(!store["tcg-supabase-session-v1"]);
  assert.deepEqual(cartasNoAparelho(app), ["base1-1", "base1-2"]);
});
