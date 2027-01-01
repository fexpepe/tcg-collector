// Primeiro login num aparelho em que nenhuma conta sincronizou antes
// (2026-12-31, primeiroLogin no src/troca-de-conta.js).
//
// O defeito: sem dono no aparelho, o login caía direto no merge do sync, em que
// pastas, vendas, slabs, selados e tags são UM bloco e o mais novo vence inteiro.
// A regra é pra duas cópias da mesma coleção. Aqui são duas que nunca se viram: a
// pasta criada ontem sem conta trocava todas as da conta, e o resultado subia.
//
// Agora soma os dois lados, sem perguntar nada: quem marcou cartas sem conta não
// perde nada ao entrar, e a conta também não. Uma vez só, mesmo que a página
// feche no meio; dali em diante o aparelho é da conta e vale a regra do sync.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { montaApp, ligaAbas, SESSAO, UID } from "./lib/app-sync.mjs";
import { LOGIN, COLECAO, META, carta, linha, dadosNaNuvem, cartasNaNuvem, cartasNoAparelho, guardadas, dono, adiciona, passaTempo, abre, sai, prende } from "./lib/conta.mjs";

const PASTAS = "tcg-collector-collection-folders-v1", VENDAS = "tcg-collector-collection-sales-v1", SLABS = "tcg-collector-collection-graded-v1";
const SELADOS = "tcg-collector-manual-items-v1", TAGS = "tcg-collector-collection-tags-v1", FAVORITOS = "tcg-collector-favorites-v1";
const j = JSON.stringify;
const agora = () => new Date().toISOString().replace("Z", "+00:00");
const baixaTudo = (u) => u.includes("select=game,data") && !u.includes("game=in.(");
const le = (app, k) => JSON.parse(app.store[k] || "null");
const linhaCom = (extra, ...ids) => { const l = linha(...ids); Object.assign(l.data, extra); return l; };
const pasta = (id, extra) => ({ folders: [{ id, name: id }], assign: {}, order: [], ...extra });
const venda = (chave, price, updatedAt) => ({ sales: { [chave]: { price } }, order: [chave], groups: [], updatedAt });
const ids = (lista) => lista.map((x) => x.id).sort();

// A conta de quem já usa o site em outro aparelho.
const contaCheia = () => [linhaCom({
  folders: pasta("p1", { assign: { "base1-1": "p1" }, updatedAt: 1000 }),
  sales: venda("base1-1|Normal|0", 50, 1000),
  graded: { items: { g1: { cardId: "base1-1", grade: "10" } }, order: ["g1"], updatedAt: 1000 },
  manual: { items: { m1: { name: "ETB" } }, order: ["m1"], updatedAt: 1000 },
  tags: { tags: [{ id: "t1", name: "Rara" }], assign: { "base1-1": ["t1"] }, updatedAt: 1000 },
  favorites: ["25", "6"], favoritesMeta: { updatedAt: 1000 }
}, "base1-1", "base1-2")];

// O que alguém marcou agora, sem conta, num aparelho em que ninguém entrou.
const semConta = () => ({
  [COLECAO]: j(carta("base1-9")), [META]: j({ mod: { "base1-9": Date.now() }, del: {} }),
  [PASTAS]: j(pasta("pN", { assign: { "base1-9": "pN" }, updatedAt: Date.now() })),
  [VENDAS]: j(venda("base1-9|Normal|0", 5, Date.now())),
  [SLABS]: j({ items: { gN: { cardId: "base1-9", grade: "9" } }, order: ["gN"], updatedAt: Date.now() }),
  [SELADOS]: j({ items: { mN: { name: "Lata" } }, order: ["mN"], updatedAt: Date.now() }),
  [TAGS]: j({ tags: [{ id: "tN", name: "Troca" }], assign: { "base1-9": ["tN"] }, updatedAt: Date.now() }),
  [FAVORITOS]: j(["7"]), "tcg-collector-favorites-meta-v1": j({ updatedAt: Date.now() })
});

function temOsDois(d, onde) {
  assert.deepEqual(Object.keys(d.collection).sort(), ["base1-1", "base1-2", "base1-9"], onde + ": cartas");
  assert.deepEqual(ids(d.folders.folders), ["p1", "pN"], onde + ": pastas");
  assert.deepEqual({ ...d.folders.assign }, { "base1-1": "p1", "base1-9": "pN" }, onde + ": cartas nas pastas");
  assert.deepEqual(Object.keys(d.sales.sales).sort(), ["base1-1|Normal|0", "base1-9|Normal|0"], onde + ": vendas");
  assert.deepEqual(Object.keys(d.graded.items).sort(), ["g1", "gN"], onde + ": slabs");
  assert.deepEqual(Object.keys(d.manual.items).sort(), ["m1", "mN"], onde + ": selados");
  assert.deepEqual(ids(d.tags.tags), ["t1", "tN"], onde + ": tags");
  assert.deepEqual([...d.favorites].sort(), ["25", "6", "7"], onde + ": favoritos");
}
const doAparelho = (app) => ({ collection: le(app, COLECAO), folders: le(app, PASTAS), sales: le(app, VENDAS), graded: le(app, SLABS), manual: le(app, SELADOS), tags: le(app, TAGS), favorites: le(app, FAVORITOS) });

test("pasta e venda marcadas sem conta somam às da conta, na nuvem e no aparelho", async () => {
  const nuvem = contaCheia();
  const app = await abre({ hash: LOGIN, seed: semConta(), nuvem });
  assert.equal(app.perguntas.length, 0, "sem pergunta: é a decisão");
  temOsDois(dadosNaNuvem(nuvem), "nuvem");
  temOsDois(doAparelho(app), "aparelho");
  assert.equal(app.reloads.length, 1);
  await passaTempo();
  const depois = await abre({ store: app.store, nuvem });
  temOsDois(dadosNaNuvem(nuvem), "nuvem, na página seguinte");
  temOsDois(doAparelho(depois), "aparelho, na página seguinte");
  assert.equal(depois.pendencia(), null);
});

// ── O que não pode mudar ────────────────────────────────────────────────────
test("conta nova: o que está no aparelho vira a conta, baixando e subindo uma vez só", async () => {
  const nuvem = [];
  const app = await abre({ hash: LOGIN, seed: semConta(), nuvem });
  assert.deepEqual(cartasNaNuvem(app), ["base1-9"]);
  assert.deepEqual(ids(dadosNaNuvem(nuvem).folders.folders), ["pN"]);
  assert.equal(app.gets.filter(baixaTudo).length, 1);
  assert.equal(app.pushes.length, 1);
  assert.equal(app.pendencia(), null);
  assert.equal(dono(app), UID);
});

test("aparelho vazio recebe a conta, e a conta não é baixada duas vezes", async () => {
  const nuvem = contaCheia();
  const app = await abre({ hash: LOGIN, nuvem });
  assert.deepEqual(cartasNoAparelho(app), ["base1-1", "base1-2"]);
  assert.deepEqual(ids(le(app, PASTAS).folders), ["p1"]);
  assert.equal(app.gets.filter(baixaTudo).length, 1);
});

test("mesmo dono de volta: segue a regra do sync, o mais novo vence", async () => {
  const nuvem = contaCheia();
  const app = await abre({ hash: LOGIN, nuvem });
  delete app.store[SESSAO]; // a sessão venceu; as cartas são da conta
  await passaTempo();
  // Noutro aparelho a conta trocou a pasta p1 pela p2 e apagou a base1-2.
  const la = JSON.parse(j(nuvem[0].data));
  la.folders = pasta("p2", { updatedAt: Date.now() });
  delete la.collection["base1-2"];
  la.collectionMeta = { mod: { "base1-1": 1000 }, del: { "base1-2": Date.now() } };
  nuvem[0] = { game: "pokemon", data: la, updated_at: agora() };
  await passaTempo();
  const volta = await abre({ hash: LOGIN, store: app.store, nuvem });
  assert.deepEqual(cartasNaNuvem(volta), ["base1-1"]);
  assert.deepEqual(ids(dadosNaNuvem(nuvem).folders.folders), ["p2"], "a pasta apagada lá não volta");
  assert.deepEqual(ids(le(volta, PASTAS).folders), ["p2"]);
});

test("aparelho de antes de o dono ser anotado é cópia da conta: também a regra do sync", async () => {
  const nuvem = contaCheia();
  nuvem[0].data.folders = pasta("p2", { updatedAt: Date.now() });
  const app = await abre({ hash: LOGIN, nuvem, seed: { "tcg-sync-status": j({ ts: 1, op: "push", ok: true }), [PASTAS]: j(pasta("p1", { updatedAt: 1000 })) } });
  assert.deepEqual(ids(dadosNaNuvem(nuvem).folders.folders), ["p2"]);
  assert.deepEqual(ids(le(app, PASTAS).folders), ["p2"]);
});

// ── Uma vez só ──────────────────────────────────────────────────────────────
test("a página fecha antes de a conta descer: a próxima soma, sem subir nada antes", async () => {
  const nuvem = contaCheia();
  const app = montaApp({ hash: LOGIN, seed: semConta(), nuvem });
  prende(app, baixaTudo);
  await app.espera();
  assert.equal(app.pushes.length, 0);
  assert.equal(dono(app), null, "ainda não é de ninguém");
  const depois = await abre({ store: { ...app.store }, nuvem });
  assert.equal(depois.reloads.length, 1);
  temOsDois(doAparelho(depois), "aparelho");
  await passaTempo();
  await abre({ store: depois.store, nuvem });
  temOsDois(dadosNaNuvem(nuvem), "nuvem");
});

test("a página fecha depois de somar e antes de o envio confirmar: não soma de novo", async () => {
  const nuvem = contaCheia();
  const app = await abre({ hash: LOGIN, seed: semConta(), nuvem, pushOk: false });
  temOsDois(doAparelho(app), "aparelho");
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-2"], "o envio não chegou");
  assert.equal(dono(app), UID, "mas o aparelho já é da conta");
  await passaTempo();
  // A pessoa apaga uma pasta e uma carta aqui. Somar outra vez as traria da nuvem.
  const d = le(app, PASTAS);
  app.store[PASTAS] = j({ ...d, folders: d.folders.filter((f) => f.id !== "p1"), updatedAt: Date.now() + 5 });
  const edita = await abre({ store: { ...app.store }, nuvem, pushOk: false });
  adiciona(edita, "base1-2", -1);
  await passaTempo();
  const depois = await abre({ store: edita.store, nuvem });
  assert.deepEqual(cartasNaNuvem(depois), ["base1-1", "base1-9"]);
  assert.deepEqual(ids(dadosNaNuvem(nuvem).folders.folders), ["pN"]);
});

test("duas abas com a sessão aberta e a soma por fazer: soma uma vez, e nenhuma sobe só o que tem", async () => {
  const nuvem = contaCheia();
  const login = montaApp({ hash: LOGIN, seed: semConta(), nuvem });
  prende(login, baixaTudo);
  await login.espera();
  const store = { ...login.store };
  const a = montaApp({ store, nuvem }), b = montaApp({ store, nuvem });
  ligaAbas(a, b);
  const presoA = prende(a, baixaTudo), presoB = prende(b, baixaTudo);
  await a.espera(); await b.espera();
  await presoA.solta();
  temOsDois(doAparelho(a), "aparelho");
  const antes = store[PASTAS];
  await presoB.solta();
  assert.equal(store[PASTAS], antes, "a segunda aba não soma por cima");
  await passaTempo();
  await abre({ store, nuvem });
  temOsDois(dadosNaNuvem(nuvem), "nuvem");
});

// ── Quando não dá pra somar na hora ─────────────────────────────────────────
for (const [caso, liga] of [["a nuvem não responde", (app, fora) => { app.rede.cai = fora; }], ["o arquivo da soma não baixa", (app, fora) => { app.rede.semScript = fora; }]]) {
  test(`${caso}: fica na conta, não sobe nada, e a mesma página soma quando volta`, async () => {
    const nuvem = contaCheia();
    const login = montaApp({ hash: LOGIN, seed: semConta(), nuvem });
    liga(login, true); // o pedido de quem é a pessoa já saiu; os seguintes caem
    await login.espera();
    assert.ok(login.store[SESSAO], "não derruba o login");
    assert.deepEqual(cartasNoAparelho(login), ["base1-9"]);

    const app = montaApp({ store: login.store, nuvem });
    liga(app, true);
    await app.espera();
    assert.equal(app.reloads.length, 0, "recarregar aqui viraria um laço");
    const roda = async () => { app.intervalos.forEach((f) => f()); await app.espera(); };
    adiciona(app, "base1-8"); // a página segue usável
    await roda();
    assert.match(app.faixas[0].innerHTML, /sync\.pending/, "a pessoa é avisada");
    assert.equal(login.pushes.length + app.pushes.length, 0);
    assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-2"]);
    liga(app, false);
    await roda();
    await roda();
    assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-2", "base1-8", "base1-9"]);
    assert.deepEqual(ids(dadosNaNuvem(nuvem).folders.folders), ["p1", "pN"]);
    assert.equal(app.faixas.length, 0);
    assert.ok(app.t.createCollectionStore("pokemon").has("base1-1"), "a tela aberta passa a ter as da conta");
  });
}

test("aparelho vazio, conta que não desceu, e uma pasta criada nesse meio: soma também", async () => {
  const nuvem = contaCheia();
  const login = await abre({ hash: LOGIN, nuvem, pullOk: false });
  const app = await abre({ store: login.store, nuvem, pullOk: false });
  app.ls.setItem(PASTAS, j(pasta("pN", { updatedAt: Date.now() })));
  app.t.marcaSuja(PASTAS);
  await passaTempo();
  const depois = await abre({ store: app.store, nuvem });
  await abre({ store: depois.store, nuvem });
  assert.deepEqual(ids(dadosNaNuvem(nuvem).folders.folders), ["p1", "pN"]);
});

test("'Forçar sincronização' antes de somar: soma, em vez de passar por cima", async () => {
  const nuvem = contaCheia();
  const login = await abre({ hash: LOGIN, seed: semConta(), nuvem, pullOk: false });
  const app = montaApp({ store: login.store, nuvem });
  app.rede.semScript = true;
  await app.espera();
  await app.t.forceSync();
  assert.equal(app.pushes.length, 0, "sem conseguir somar, avisa e não sobe");
  app.rede.semScript = false;
  await app.t.forceSync();
  temOsDois(dadosNaNuvem(nuvem), "nuvem");
});

test("sair antes de somar: as cartas seguem no aparelho, de ninguém, e somam na conta que entrar", async () => {
  const login = await abre({ hash: LOGIN, seed: semConta(), nuvem: contaCheia(), pullOk: false });
  const app = await abre({ store: login.store, nuvem: contaCheia(), pullOk: false });
  await sai(app);
  assert.ok(!app.store[SESSAO]);
  assert.equal(app.saidas.length, 0, "não há o que conferir");
  assert.deepEqual(cartasNoAparelho(app), ["base1-9"]);
  assert.deepEqual(guardadas(app), []);
  await passaTempo();
  const nuvemB = [linhaCom({ folders: pasta("pB", { updatedAt: 1000 }) }, "base1-5")];
  const b = await abre({ hash: LOGIN, store: app.store, nuvem: nuvemB, uid: "u-b" });
  assert.equal(b.perguntas.length, 0);
  assert.equal(dono(b), "u-b");
  assert.deepEqual(cartasNaNuvem(b), ["base1-5", "base1-9"]);
  assert.deepEqual(ids(dadosNaNuvem(nuvemB).folders.folders), ["pB", "pN"]);
});

test("aparelho sem espaço: o que não cabe aqui chega à conta do mesmo jeito", async () => {
  const nuvem = contaCheia();
  const app = await abre({ hash: LOGIN, seed: semConta(), nuvem, cota: 60 });
  temOsDois(dadosNaNuvem(nuvem), "nuvem");
  await passaTempo();
  await abre({ store: app.store, nuvem, cota: 60 });
  temOsDois(dadosNaNuvem(nuvem), "nuvem, na página seguinte");
});

test("aparelho sem espaço e envio recusado: fica tudo como estava, pra tentar depois", async () => {
  const nuvem = contaCheia(), seed = semConta();
  const app = await abre({ hash: LOGIN, seed, nuvem, cota: 60, pushOk: false });
  Object.keys(seed).forEach((k) => assert.equal(app.store[k], seed[k], k));
  assert.equal(dono(app), null);
  await passaTempo();
  const depois = await abre({ store: app.store, nuvem });
  temOsDois(doAparelho(depois), "aparelho");
});

test("aparelho sem espaço e só um jogo confirmado: segue na conta, e a próxima página soma o resto", async () => {
  const nuvem = contaCheia();
  nuvem.push({ ...linha("lor-1"), game: "lorcana" });
  const seed = { ...semConta(), "tcg-collector-lorcana-collection-v3": j(carta("lor-9")), "tcg-collector-lorcana-collection-meta-v1": j({ mod: { "lor-9": 5 }, del: { "lor-1": Date.now() } }) };
  const app = montaApp({ hash: LOGIN, seed, nuvem, cota: 60 });
  app.rede.aoPedir = async (u, i) => { if (i.method === "POST" && u.includes("/collections")) app.rede.pushOk = JSON.parse(i.body).game === "pokemon"; };
  await app.espera();
  assert.ok(app.pushes.some((p) => p.corpo.game === "pokemon"), "o lote caiu e foi jogo a jogo");
  assert.ok(app.store[SESSAO], "a sessão não cai");
  assert.equal(dono(app), null, "um jogo que subiu não faz o aparelho ser da conta");
  await passaTempo();
  const depois = await abre({ store: app.store, nuvem });
  await passaTempo();
  await abre({ store: depois.store, nuvem });
  assert.deepEqual(cartasNaNuvem(depois, "lorcana"), ["lor-1", "lor-9"]);
  temOsDois(dadosNaNuvem(nuvem), "nuvem");
});

test("aparelho sem espaço e uma pasta criada enquanto a soma sobe: entra junto, sem trocar as da conta", async () => {
  const nuvem = contaCheia();
  const app = montaApp({ hash: LOGIN, seed: semConta(), nuvem, cota: 60 });
  const preso = prende(app, (u, i) => i.method === "POST" && u.includes("/collections"));
  await app.espera();
  assert.equal(preso.length, 1, "o envio está no ar");
  await passaTempo();
  const d = le(app, PASTAS);
  d.folders.push({ id: "pX", name: "pX" });
  app.ls.setItem(PASTAS, j({ ...d, updatedAt: Date.now() }));
  app.t.marcaSuja(PASTAS);
  for (let i = 0; i < 4; i++) await preso.solta();
  await passaTempo();
  await abre({ store: app.store, nuvem, cota: 60 });
  assert.deepEqual(ids(dadosNaNuvem(nuvem).folders.folders), ["p1", "pN", "pX"]);
});

test("nuvem fora do ar: o laço tenta de novo sem renovar o token; recusado (401), renova uma vez", async () => {
  const nuvem = contaCheia();
  const login = await abre({ hash: LOGIN, seed: semConta(), nuvem, pullOk: false });
  const fora = await abre({ store: { ...login.store }, nuvem, pullOk: false });
  for (let i = 0; i < 5; i++) { fora.intervalos.forEach((f) => f()); await fora.espera(); }
  assert.equal(login.tokens.length + fora.tokens.length, 0);

  const app = montaApp({ store: login.store, nuvem });
  const busca = app.sandbox.fetch;
  let recusou = 0;
  app.sandbox.fetch = async (u, i) => (baixaTudo(String(u)) && !recusou++ ? { ok: false, status: 401, json: async () => ({}) } : busca(u, i));
  await app.espera();
  assert.equal(app.tokens.length, 1);
  temOsDois(doAparelho(app), "aparelho");
});

test("aba aberta sem conta: outra entra, soma e sai, e as cartas da conta não voltam por ela", async () => {
  const nuvem = contaCheia(), store = semConta();
  const a = await abre({ store, nuvem });
  a.t.createCollectionStore("pokemon").has("base1-9");
  const b = montaApp({ hash: LOGIN, store, nuvem });
  ligaAbas(a, b);
  await b.espera();
  assert.equal(a.reloads.length, 0, "entrar noutra aba não recarrega esta");
  await passaTempo();
  const c = montaApp({ store, nuvem });
  ligaAbas(a, c);
  await c.espera();
  await sai(c);
  assert.equal(dono(c), "visitante");
  assert.deepEqual(cartasNoAparelho(c), []);
  adiciona(a, "base1-50");
  assert.deepEqual(cartasNoAparelho(a), [], "a aba de antes não grava mais nada");
  assert.ok(a.reloads.length > 0, "e recarrega");
});

// ── A soma em si ────────────────────────────────────────────────────────────
test("carta apagada na conta não apaga a marcada aqui, nem o contrário, nem no sync seguinte", async () => {
  const nuvem = contaCheia();
  nuvem[0].data.collectionMeta.del["base1-9"] = Date.now() + 60000; // relógio do outro aparelho adiantado
  const seed = semConta();
  seed[META] = j({ mod: { "base1-9": 5000 }, del: { "base1-2": Date.now() } }); // marcou e desmarcou a base1-2 aqui
  const app = montaApp({ hash: LOGIN, seed, nuvem });
  prende(app, baixaTudo);
  await app.espera();
  // Pela página seguinte, que recarrega e ainda encontra na nuvem a cópia de antes.
  const depois = await abre({ store: { ...app.store }, nuvem });
  await passaTempo();
  await abre({ store: depois.store, nuvem });
  assert.deepEqual(cartasNaNuvem(depois), ["base1-1", "base1-2", "base1-9"]);
});

test("bloco da conta com data no futuro (relógio adiantado): a soma vence no sync seguinte", async () => {
  const nuvem = contaCheia();
  nuvem[0].data.folders.updatedAt = Date.now() + 120000;
  const app = montaApp({ hash: LOGIN, seed: semConta(), nuvem });
  prende(app, baixaTudo);
  await app.espera();
  const depois = await abre({ store: { ...app.store }, nuvem });
  await passaTempo();
  await abre({ store: depois.store, nuvem });
  assert.deepEqual(ids(dadosNaNuvem(nuvem).folders.folders), ["p1", "pN"]);
});

test("linha velha de um jogo não traz de volta a pasta que a conta já apagou", async () => {
  const nuvem = contaCheia();
  // A cópia das globais na linha do Pokémon ficou pra trás da do Lorcana.
  const { collection, collectionMeta, ...comuns } = nuvem[0].data;
  nuvem.push({ game: "lorcana", updated_at: nuvem[0].updated_at, data: { ...comuns, collection: carta("lor-1") } });
  nuvem[0].data.folders = pasta("apagada", { updatedAt: 10 });
  const app = await abre({ hash: LOGIN, seed: semConta(), nuvem });
  temOsDois(dadosNaNuvem(nuvem), "linha do Pokémon");
  assert.deepEqual(ids(dadosNaNuvem(nuvem, "lorcana").folders.folders), ["p1", "pN"], "e as duas linhas ficam iguais");
  assert.deepEqual(cartasNaNuvem(app, "lorcana"), ["lor-1"]);
});

test("custo apagado na conta não apaga o anotado aqui; nos dois, vale o da conta", async () => {
  const CUSTOS = "tcg-collector-collection-costs-v1", t = Date.now();
  const nuvem = [linhaCom({ costs: { costs: { "a|Normal": { v: 0, cur: "BRL", t: 1000 }, "b|Normal": { v: 7, cur: "BRL", t: 1000 } }, updatedAt: 1000 } }, "base1-1")];
  await abre({ hash: LOGIN, nuvem, seed: { [CUSTOS]: j({ costs: { "a|Normal": { v: 3, cur: "BRL", t }, "b|Normal": { v: 9, cur: "BRL", t } }, updatedAt: t }) } });
  const { costs } = dadosNaNuvem(nuvem).costs;
  assert.equal(costs["a|Normal"].v, 3);
  assert.equal(costs["b|Normal"].v, 7);
});

// Achados da revisão de 2026-12-31: a data do que foi apagado, e não só a da
// carta, também decidia no merge.
test("custo, preço-alvo e preço apagados na conta DEPOIS de anotados aqui: valem os daqui, também no sync seguinte", async () => {
  const CUSTOS = "tcg-collector-collection-costs-v1", ALVOS = "tcg-collector-wishlist-targets-v1", PRECOS = "tcg-collector-pokemon-prices-v1";
  const t = Date.now(), antes = t - 5000, iso = (ms) => new Date(ms).toISOString();
  const preco = (prices, quando) => ({ "base1-9": { Normal: { prices, at: { NM: iso(quando) }, source: "manual", updatedAt: iso(quando) } } });
  const nuvem = [linhaCom({
    costs: { costs: { "a|Normal": { v: 0, cur: "BRL", t } }, updatedAt: t },
    wishTargets: { targets: { a: { v: 0, cur: "BRL", t } }, updatedAt: t },
    prices: preco({}, t)
  }, "base1-1")];
  const app = montaApp({ hash: LOGIN, nuvem, seed: {
    [CUSTOS]: j({ costs: { "a|Normal": { v: 3, cur: "BRL", t: antes } }, updatedAt: antes }),
    [ALVOS]: j({ targets: { a: { v: 4, cur: "BRL", t: antes } }, updatedAt: antes }),
    [PRECOS]: j(preco({ NM: 12 }, antes))
  } });
  prende(app, baixaTudo);
  await app.espera();
  const depois = await abre({ store: { ...app.store }, nuvem });
  await passaTempo();
  await abre({ store: depois.store, nuvem });
  const d = dadosNaNuvem(nuvem);
  assert.equal(d.costs.costs["a|Normal"].v, 3);
  assert.equal(d.wishTargets.targets.a.v, 4);
  assert.equal(d.prices["base1-9"].Normal.prices.NM, 12);
});

test("carta nos dois lados com a data da conta adiantada: a maior quantidade chega à nuvem", async () => {
  const nuvem = contaCheia();
  nuvem[0].data.collectionMeta.mod["base1-1"] = Date.now() + 120000;
  const seed = { ...semConta(), [COLECAO]: j({ "base1-1": { Normal: { NM: 3 } } }), [META]: j({ mod: { "base1-1": Date.now() }, del: {} }) };
  const app = montaApp({ hash: LOGIN, seed, nuvem });
  prende(app, baixaTudo);
  await app.espera();
  const depois = await abre({ store: { ...app.store }, nuvem });
  await passaTempo();
  await abre({ store: depois.store, nuvem });
  assert.equal(dadosNaNuvem(nuvem).collection["base1-1"].Normal.NM, 3);
});

test("coleção que só existe no formato antigo entra na soma", async () => {
  const nuvem = contaCheia();
  await abre({ hash: LOGIN, nuvem, seed: { "tcg-collector-pokemon-collection-v2": j({ "base1-9": { Normal: 1 } }) } });
  assert.deepEqual(Object.keys(dadosNaNuvem(nuvem).collection).sort(), ["base1-1", "base1-2", "base1-9"]);
});

test("cartas desta conta que estavam guardadas entram junto, com a edição que não subiu", async () => {
  // Outra pessoa ocupou o aparelho ("manter separadas") e depois apagou a conta
  // dela: as guardadas ficam, e o aparelho perde o dono.
  const seed = { ...semConta(), [`tcg-aparte-${UID}|${COLECAO}`]: j(carta("base1-1", "base1-3")), [`tcg-aparte-${UID}|${META}`]: j({ mod: { "base1-1": 1000, "base1-3": 2000 }, del: {} }) };
  const nuvem = contaCheia();
  const app = await abre({ hash: LOGIN, seed, nuvem });
  assert.ok(app.store[SESSAO]);
  assert.deepEqual(guardadas(app), []);
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-2", "base1-3", "base1-9"]);
});

test("cartas do www que chegam antes da soma esperam a vez", async () => {
  const nuvem = contaCheia();
  const login = await abre({ hash: LOGIN, seed: semConta(), nuvem, pullOk: false });
  const app = await abre({ store: login.store, nuvem, pullOk: false });
  let quadro;
  const cria = app.sandbox.document.createElement;
  app.sandbox.document.createElement = (nome) => { const el = cria(nome); if (nome === "iframe") quadro = el; return el; };
  vm.runInContext(readFileSync(new URL("../src/junta-www.js", import.meta.url), "utf8"), app.sandbox);
  app.dispara("message", { origin: "http://www.localhost", source: quadro.contentWindow, data: { sleevuPonte: { [COLECAO]: j(carta("base1-77")) }, fotos: [] } });
  await app.espera();
  assert.equal(dono(app), null, "o www não dá o aparelho por desta conta");
  assert.ok(!app.store["sleevu-www-v1"], "tenta de novo na próxima sessão");
});
