// Aparelho com o armazenamento cheio, na mesma conta de outro que não está
// (2027-01-01).
//
// O defeito: pastas, vendas, slabs, selados, tags, favoritos e o "já tenho" da
// Pokédex são UM bloco cada, e no sync o mais novo vence inteiro. O outro aparelho
// criava 60 pastas; este baixava a linha, mas o bloco não cabia e o disco ficava
// com o de antes, de 1 pasta. Criar uma pasta aqui dava ao bloco velho a data mais
// nova, e na página seguinte ele trocava o da conta: de 61 pastas pra 2.
//
// Aqui o armazenamento inteiro tem um teto (`cotaTotal`), como no navegador.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { montaApp, comSessao, UID, PENDENCIA } from "./lib/app-sync.mjs";

const PASTAS = "tcg-collector-collection-folders-v1", VENDAS = "tcg-collector-collection-sales-v1", SLABS = "tcg-collector-collection-graded-v1";
const SELADOS = "tcg-collector-manual-items-v1", TAGS = "tcg-collector-collection-tags-v1";
const FAVORITOS = "tcg-collector-favorites-v1", DEX = "tcg-collector-dex-owned-v1";
const LOGIN = "#access_token=t9&refresh_token=r9&type=magiclink";
const j = JSON.stringify;
const le = (app, k) => JSON.parse(app.store[k] || "null");
const passaTempo = (ms = 3) => new Promise((r) => setTimeout(r, ms)); // as versões são em ms
const abre = async (opcoes) => { const app = montaApp(opcoes); await app.espera(); await passaTempo(); return app; };
const ate = (n, de = 1) => Array.from({ length: n - de + 1 }, (_, i) => i + de);
const linhas = (nuvem) => Object.fromEntries(nuvem.map((l) => [l.game, l.data]));
const ids = (lista) => lista.map((x) => x.id || x).sort();
const tamanho = (store) => Object.keys(store).reduce((n, k) => n + k.length + store[k].length, 0);
const pastas = (ns, updatedAt) => ({ folders: ns.map((n) => ({ id: "p" + n, name: "Pasta " + n })), assign: Object.fromEntries(ns.map((n) => ["base1-" + n, "p" + n])), order: {}, updatedAt });
const idsDasPastas = (bloco) => ids(bloco.folders);

// Mexe num bloco como as telas fazem: relê o disco, muda, carimba e grava.
function edita(app, chave, muda) {
  const d = le(app, chave) || { folders: [], assign: {}, order: {} };
  muda(d);
  app.ls.setItem(chave, j({ ...d, updatedAt: Date.now() }));
  app.t.marcaSuja(chave);
}
const criaPasta = (app, id) => edita(app, PASTAS, (d) => { d.folders.push({ id, name: id }); });

// Outro aparelho da mesma conta, com espaço de sobra, mexe e sobe. A 1ª página
// traz o que mudou e recarrega; é a 2ª que fica com o laço ligado.
async function outroAparelho(nuvem, mexe, store = comSessao()) {
  await abre({ store, nuvem });
  const app = await abre({ store, nuvem });
  mexe(app);
  for (const fn of app.intervalos) fn();
  await app.espera();
  await passaTempo();
  return app;
}
const linhaDe = (game, extra) => ({ game, updated_at: "2026-10-08T10:00:00.000+00:00", data: { collection: { [game + "-1"]: { Normal: { NM: 1 } } }, collectionMeta: { mod: {}, del: {} }, ...extra } });

// Este aparelho, em dia com a conta de 1 pasta, e a folga que sobra nele depois.
async function aparelhoCheio(nuvem, folga = 400) {
  const um = await abre({ seed: comSessao(), nuvem });
  const app = await abre({ store: um.store, nuvem });
  return { store: app.store, cotaTotal: tamanho(app.store) + folga };
}

test("pasta criada no aparelho cheio soma às 61 da conta, em vez de trocar todas", async () => {
  const nuvem = [linhaDe("pokemon", { folders: pastas([1], 1000) })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem);
  await outroAparelho(nuvem, (app) => edita(app, PASTAS, (d) => Object.assign(d, pastas(ate(61)))));
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 61);

  const cheio = await abre({ store, nuvem, cotaTotal });
  assert.deepEqual(idsDasPastas(le(cheio, PASTAS)), ["p1"], "o bloco da conta não coube");
  criaPasta(cheio, "nova");
  await abre({ store, nuvem, cotaTotal });
  const daConta = linhas(nuvem).pokemon.folders;
  assert.equal(daConta.folders.length, 62);
  assert.ok(idsDasPastas(daConta).includes("nova"));
  assert.equal(Object.keys(daConta.assign).length, 61, "as cartas seguem nas pastas delas");
});

// Cada bloco que o mais novo leva inteiro: o da conta (1 item), o que o outro
// aparelho acrescenta, o que este acrescenta depois e a conta do que tem na nuvem.
const itens = (ns) => Object.fromEntries(ns.map((n) => ["i" + n, { cardId: "base1-" + n, n: "Item " + n }]));
const emItens = (campo) => ({
  bloco: (ns) => ({ [campo]: itens(ns), order: ns.map((n) => "i" + n) }),
  poe: (d) => { d[campo].novo = { cardId: "base1-99", n: "novo" }; d.order.push("novo"); },
  tem: (b) => { assert.deepEqual([...b.order].sort(), Object.keys(b[campo]).sort()); return Object.keys(b[campo]); }
});
const BLOCOS = {
  folders: [PASTAS, { bloco: (ns) => pastas(ns), poe: (d) => { d.folders.push({ id: "novo", name: "novo" }); }, tem: idsDasPastas }],
  sales: [VENDAS, emItens("sales")],
  graded: [SLABS, emItens("items")],
  manual: [SELADOS, emItens("items")],
  tags: [TAGS, { bloco: (ns) => ({ tags: ns.map((n) => ({ id: "t" + n, name: "Tag " + n })), assign: {} }), poe: (d) => { d.tags.push({ id: "novo", name: "novo" }); }, tem: (b) => ids(b.tags) }]
};
for (const [nome, [chave, { bloco, poe, tem }]] of Object.entries(BLOCOS)) {
  test(`aparelho cheio, ${nome}: o que se põe aqui soma ao da conta`, async () => {
    const nuvem = [linhaDe("pokemon", { [nome]: { ...bloco([1]), updatedAt: 1000 } })];
    const { store, cotaTotal } = await aparelhoCheio(nuvem);
    await outroAparelho(nuvem, (app) => edita(app, chave, (d) => Object.assign(d, bloco(ate(41)))));
    const cheio = await abre({ store, nuvem, cotaTotal });
    assert.equal(tem(le(cheio, chave)).length, 1, "não coube");
    edita(cheio, chave, poe);
    await abre({ store, nuvem, cotaTotal });
    const daConta = tem(linhas(nuvem).pokemon[nome]);
    assert.equal(daConta.length, 42);
    assert.ok(daConta.includes("novo"));
  });
}
for (const [nome, chave] of [["favorites", FAVORITOS], ["dexOwned", DEX]]) {
  test(`aparelho cheio, ${nome}: o que se marca aqui soma ao da conta`, async () => {
    const meta = chave.replace("-v1", "-meta-v1");
    const nuvem = [linhaDe("pokemon", { [nome]: [1], [nome + "Meta"]: { updatedAt: 1000 } })];
    const { store, cotaTotal } = await aparelhoCheio(nuvem, 200);
    const marca = (app, n) => { const s = app.t.createIdStore(chave, meta); n.forEach((x) => s.toggle(x)); app.t.flushWrites(); };
    await outroAparelho(nuvem, (app) => marca(app, ate(150, 2)));
    assert.equal(linhas(nuvem).pokemon[nome].length, 150);
    const cheio = await abre({ store, nuvem, cotaTotal });
    assert.deepEqual(le(cheio, chave), [1], "não coube");
    marca(cheio, [999]);
    await abre({ store, nuvem, cotaTotal });
    assert.equal(linhas(nuvem).pokemon[nome].length, 151);
  });
}

// O caso de sempre: 1 pasta nos dois, o outro aparelho leva a conta a 61 e este,
// cheio, abre a página. Devolve a página aberta.
async function comAConta61(nuvem, folga) {
  const cheio = await aparelhoCheio(nuvem, folga);
  const outro = await outroAparelho(nuvem, (app) => edita(app, PASTAS, (d) => Object.assign(d, pastas(ate(61)))));
  return { ...cheio, outro, pagina: () => abre({ store: cheio.store, nuvem, cotaTotal: cheio.cotaTotal }) };
}
const umaPasta = () => [linhaDe("pokemon", { folders: pastas([1], 1000) })];
const FALTA = "tcg-sync-falta-" + UID;
const marcado = (store) => (store[FALTA] ? Object.keys(JSON.parse(store[FALTA])) : undefined);
const esconde = async (app) => { app.sandbox.document.visibilityState = "hidden"; app.dispara("visibilitychange"); await app.espera(); };

test("sem editar nada, a conta fica como está, página após página", async () => {
  const nuvem = umaPasta();
  const { pagina, store } = await comAConta61(nuvem);
  const antes = j(linhas(nuvem).pokemon.folders);
  for (let i = 0; i < 3; i++) await pagina();
  assert.equal(j(linhas(nuvem).pokemon.folders), antes);
  assert.deepEqual(marcado(store), ["folders"]);
});

test("aparelho que não tinha bloco nenhum: a primeira pasta dele soma às da conta", async () => {
  const nuvem = [linhaDe("pokemon")];
  const { pagina, store } = await comAConta61(nuvem);
  const app = await pagina();
  assert.equal(store[PASTAS], undefined);
  criaPasta(app, "nova");
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
});

test("somar não se repete: outra pasta na página seguinte entra, e o que o outro aparelho apaga não volta", async () => {
  const nuvem = umaPasta();
  const { pagina, outro, store } = await comAConta61(nuvem);
  criaPasta(await pagina(), "nova");
  criaPasta(await pagina(), "outra");
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 63);
  const subiu = j(linhas(nuvem).pokemon.folders);
  await pagina();
  assert.equal(j(linhas(nuvem).pokemon.folders), subiu, "sem edição, nada muda");
  const tira = (id) => (d) => { d.folders = d.folders.filter((f) => f.id !== id); };
  await outroAparelho(nuvem, (app) => { edita(app, PASTAS, tira("p2")); edita(app, PASTAS, tira("nova")); }, outro.store);
  const app = await pagina();
  assert.deepEqual(idsDasPastas(JSON.parse(store[PASTAS])), ["outra", "p1"], "a apagada lá sai daqui também");
  criaPasta(app, "mais");
  await pagina();
  const ficou = idsDasPastas(linhas(nuvem).pokemon.folders);
  assert.ok(!ficou.includes("p2") && !ficou.includes("nova") && ficou.includes("mais"));
  assert.equal(ficou.length, 62);
});

test("o que o outro aparelho mudou em item que já existia aqui não volta atrás", async () => {
  const venda = (n, price) => ["i" + n, { cardId: "base1-" + n, price, g: "vd" }];
  const bloco = (ns, price) => ({ sales: Object.fromEntries(ns.map((n) => venda(n, price))), order: ns.map((n) => "i" + n), groups: [{ id: "vd", name: "Vendas" }] });
  const nuvem = [linhaDe("pokemon", { sales: { ...bloco(ate(3), 10), updatedAt: 1000 } })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem);
  await outroAparelho(nuvem, (app) => edita(app, VENDAS, (d) => { Object.assign(d, bloco(ate(60), 25)); d.groups[0].name = "Feira"; d.sales.i2.nota = d.sales.i3.nota = "com brinde"; }));
  const app = await abre({ store, nuvem, cotaTotal });
  assert.deepEqual(Object.values(le(app, VENDAS).sales).map((v) => v.price), [25, 25, 25], "os daqui ficam em dia");
  edita(app, VENDAS, (d) => { d.sales.i1.price = 7; delete d.sales.i3.nota; d.sales.novo = { cardId: "x", price: 1, g: "vd" }; d.order.push("novo"); });
  await abre({ store, nuvem, cotaTotal });
  const v = linhas(nuvem).pokemon.sales;
  assert.equal(v.order.length, 61);
  assert.deepEqual([v.sales.i1.price, v.sales.i2.price, v.sales.i3.price, v.sales.novo.price], [7, 25, 25, 1]);
  assert.equal(v.groups[0].name, "Feira");
  assert.deepEqual([v.sales.i2.nota, v.sales.i3.nota], ["com brinde", undefined], "o item vai inteiro: o campo tirado aqui não volta");
});

test("quando o espaço volta: o aparelho recebe tudo, e o sync volta à regra de sempre", async () => {
  const nuvem = umaPasta();
  const { pagina, store } = await comAConta61(nuvem);
  criaPasta(await pagina(), "nova");
  await pagina();
  await abre({ store, nuvem }); // baixa, cabe e recarrega
  assert.equal(JSON.parse(store[PASTAS]).folders.length, 62);
  assert.equal(marcado(store), undefined);
  const app = await abre({ store, nuvem });
  assert.equal(app.intervalos.length, 1, "o laço de sync está ligado");
  assert.deepEqual(app.pedidos, [], "o arquivo do aparelho cheio não é pedido");
  edita(app, PASTAS, (d) => { d.folders = d.folders.filter((f) => f.id !== "p7"); });
  app.intervalos[0]();
  await app.espera();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 61, "apagar vale pra conta");
});

// Não dá pra saber se a pasta sumiu daqui porque apagaram ou porque não coube.
test("apagar no aparelho cheio não apaga da conta, nem leva as outras junto", async () => {
  const nuvem = umaPasta();
  const { pagina, store } = await comAConta61(nuvem);
  edita(await pagina(), PASTAS, (d) => { d.folders = []; d.assign = {}; });
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 61);
  assert.deepEqual(JSON.parse(store[PASTAS]).folders, [], "aqui ela segue apagada");
});

// A saída da página manda uma linha por pedido: uma chega e a outra não.
for (const [nova, velha] of [["pokemon", "lorcana"], ["lorcana", "pokemon"]]) {
  test(`linhas desiguais (${nova} em dia, ${velha} pra trás): a soma parte da mais nova`, async () => {
    const nuvem = [linhaDe("pokemon", { folders: pastas([1, 99], 1000) }), linhaDe("lorcana", { folders: pastas([1, 99], 1000) })];
    const { store, cotaTotal } = await aparelhoCheio(nuvem);
    // Carta do outro jogo que ficou devendo: essa linha sobe daqui no mesmo boot em
    // que o bloco não cabe, e nem por isso passa a contar como vista.
    const devendo = await abre({ store, nuvem, cotaTotal });
    devendo.t.createCollectionStore(velha).add(velha + "-9", "Normal", "NM", 1);
    devendo.t.flushWrites();
    const l = nuvem.find((x) => x.game === nova);
    l.data = { ...l.data, folders: pastas(ate(61), 2000) }; // e sem a p99, que ele apagou
    // A velha também mudou: desce com uma carta nova, e o bloco velho dela cabe aqui.
    const v = nuvem.find((x) => x.game === velha);
    v.data = { ...v.data, collection: { ...v.data.collection, [velha + "-2"]: { Normal: { NM: 1 } } } };
    l.updated_at = v.updated_at = new Date().toISOString().replace("Z", "+00:00");
    const app = await abre({ store, nuvem, cotaTotal });
    assert.deepEqual(marcado(store), ["folders"]);
    criaPasta(app, "nova");
    // O envio em lote cai, e só uma das linhas sobe antes de a página fechar.
    for (const sobe of [velha, nova]) {
      const copia = structuredClone(nuvem), disco = { ...store };
      const pagina = montaApp({ store: disco, nuvem: copia, cotaTotal });
      pagina.rede.aoPedir = async (u, i) => { if (i.method === "POST" && u.includes("/collections")) pagina.rede.pushOk = JSON.parse(i.body).game === sobe; };
      await pagina.espera();
      const limpo = await abre({ seed: comSessao(), nuvem: copia });
      const tem = idsDasPastas(le(limpo, PASTAS));
      assert.ok(tem.includes("p61") && tem.includes("nova"), `só ${sobe} subiu: ${tem.length} pastas`);
    }
    await abre({ store, nuvem, cotaTotal });
    assert.equal(j(linhas(nuvem)[velha].folders), j(linhas(nuvem)[nova].folders), "as duas linhas ficam iguais");
    const limpo = await abre({ seed: comSessao(), nuvem });
    assert.equal(le(limpo, PASTAS).folders.length, 62);
    assert.ok(!idsDasPastas(le(limpo, PASTAS)).includes("p99"), "a cópia velha não traz de volta a apagada");
  });
}

test("linha da conta que ficou pra trás é posta em dia daqui, mesmo sem edição", async () => {
  const nuvem = ["pokemon", "lorcana"].map((g) => linhaDe(g, { folders: pastas([1], 1000) }));
  const { pagina, store } = await comAConta61(nuvem);
  await pagina();
  const l = nuvem.find((x) => x.game === "lorcana");
  l.data = { ...l.data, folders: pastas([1], 1000) };
  await abre({ store, nuvem }); // e coube
  assert.deepEqual(Object.values(linhas(nuvem)).map((d) => d.folders.folders.length), [61, 61]);
});

test("outra aba, aberta antes de o bloco não caber, não manda o pedaço daqui", async () => {
  const nuvem = umaPasta();
  const cheio = await aparelhoCheio(nuvem, 900);
  const velha = await abre({ store: cheio.store, nuvem, cotaTotal: cheio.cotaTotal });
  assert.equal(velha.intervalos.length, 1);
  await outroAparelho(nuvem, (app) => edita(app, PASTAS, (d) => Object.assign(d, pastas(ate(61)))));
  await abre({ store: cheio.store, nuvem, cotaTotal: cheio.cotaTotal });
  criaPasta(velha, "nova");
  // Jogo novo, sem linha na conta: a saída criaria uma com as pastas daqui.
  velha.t.createCollectionStore("lorcana").add("lor-9", "Normal", "NM", 1);
  velha.t.flushWrites();
  await esconde(velha);
  assert.equal(linhas(nuvem).lorcana, undefined, "a saída não sobe enquanto o bloco estiver atrasado");
  velha.sandbox.document.visibilityState = "visible";
  velha.intervalos[0]();
  await velha.espera();
  await abre({ store: cheio.store, nuvem, cotaTotal: cheio.cotaTotal });
  const limpo = await abre({ seed: comSessao(), nuvem });
  assert.equal(le(limpo, PASTAS).folders.length, 62);
  assert.ok(linhas(nuvem).lorcana, "a carta do jogo novo subiu");
});

test("página já aberta: o bloco que chega pelo laço e não cabe fica anotado, e sai quando cabe", async () => {
  const nuvem = umaPasta();
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 900);
  const [app, outraAba] = [await abre({ store, nuvem, cotaTotal }), await abre({ store, nuvem, cotaTotal })];
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => { Object.assign(d, pastas(ate(61))); d.folders[0].name = "de lá"; }));
  const volta = async (a) => { a.sandbox.document.visibilityState = "visible"; a.dispara("visibilitychange"); await a.espera(); await passaTempo(); };
  await volta(app);
  assert.deepEqual(marcado(store), ["folders"]);
  assert.equal(le(app, PASTAS).folders[0].name, "de lá", "a que já estava aqui fica em dia");
  criaPasta(app, "nova");
  outraAba.rede.cotaTotal = Infinity; // liberou espaço
  await volta(outraAba);
  assert.equal(JSON.parse(store[PASTAS]).folders.length, 62);
  assert.deepEqual(Object.keys(JSON.parse(store["tcg-sync-visto-v1"]).g), ["pokemon"], "a linha volta a contar como vista");
  outraAba.intervalos[0]();
  await outraAba.espera();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
  edita(outraAba, PASTAS, (d) => { d.folders = d.folders.filter((f) => f.id !== "p7"); });
  outraAba.intervalos[0]();
  await outraAba.espera();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 61, "com o bloco inteiro aqui, apagar vale pra conta na mesma página");
});

test("o espaço volta junto com a soma: todas as linhas sobem com o mesmo bloco", async () => {
  const nuvem = ["pokemon", "lorcana"].map((g) => linhaDe(g, { folders: pastas([1], 1000) }));
  const { pagina, store } = await comAConta61(nuvem);
  criaPasta(await pagina(), "nova");
  await abre({ store, nuvem });
  const { pokemon, lorcana } = linhas(nuvem);
  assert.equal(pokemon.folders.folders.length, 62);
  assert.equal(j(lorcana.folders), j(pokemon.folders));
  assert.equal(j(JSON.parse(store[PASTAS])), j(pokemon.folders), "e é o que ficou aqui");
});

test("clique durante o envio: o pedaço daqui não é trocado por baixo dele", async () => {
  const nuvem = umaPasta();
  const { pagina, store, cotaTotal } = await comAConta61(nuvem);
  criaPasta(await pagina(), "nova");
  const app = montaApp({ store, nuvem, cotaTotal });
  let clicou = false;
  app.rede.aoPedir = async (u, i) => { if (i.method === "POST" && u.includes("/collections") && !clicou) { clicou = true; await passaTempo(); criaPasta(app, "no-meio"); } };
  await app.espera();
  await passaTempo();
  assert.ok(clicou);
  assert.ok(idsDasPastas(le(app, PASTAS)).includes("no-meio"));
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 63);
});

// As cartas do www e a troca de conta também gravam por ali, sem falar com a nuvem.
test("fora de uma conversa com a nuvem, o que não cabe não mexe no disco nem é anotado", async () => {
  const nuvem = umaPasta();
  const { store } = await aparelhoCheio(nuvem);
  const app = await abre({ store, nuvem });
  const antes = store[PASTAS];
  app.rede.cotaTotal = tamanho(store);
  assert.equal(app.sandbox.TCGShared._nucleo.writeSnapshot({ folders: pastas(ate(30, 2), 5) }, "pokemon"), false);
  assert.equal(store[PASTAS], antes);
  app.rede.cotaTotal = Infinity;
  await outroAparelho(nuvem, (b) => criaPasta(b, "a"));
  app.dispara("visibilitychange");
  await app.espera();
  assert.equal(marcado(store), undefined);
  assert.deepEqual(idsDasPastas(le(app, PASTAS)), ["a", "p1"]);
});

test("depois de somado, o pedaço daqui perde pro da conta mesmo sem a anotação", async () => {
  const nuvem = umaPasta();
  const { pagina, store } = await comAConta61(nuvem);
  criaPasta(await pagina(), "nova");
  await pagina();
  delete store[FALTA];
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
});

test("o arquivo que soma não baixa: nada sobe, e a página seguinte resolve", async () => {
  const nuvem = umaPasta();
  const { pagina, store, cotaTotal } = await comAConta61(nuvem, 1200); // cabe a pendência, e as pastas não
  criaPasta(await pagina(), "nova");
  const antes = j(nuvem);
  const app = montaApp({ store, nuvem, cotaTotal });
  app.rede.semScript = true;
  await app.espera();
  for (const fn of app.intervalos) fn();
  await app.espera();
  assert.equal(j(nuvem), antes);
  assert.ok(app.pendencia().g.includes("pokemon"), "segue devendo");
  app.rede.semScript = false; // e a mesma página se acerta quando ele vem
  app.intervalos[0]();
  await app.espera();
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
});

test("login num aparelho cheio, e a pasta criada depois dele", async () => {
  const nuvem = [linhaDe("pokemon", { folders: pastas(ate(61), 1000) })];
  const store = {};
  await abre({ hash: LOGIN, store, nuvem, cotaTotal: 2000 });
  assert.deepEqual(marcado(store), ["folders"]);
  const cotaTotal = tamanho(store) + 300;
  criaPasta(await abre({ store, nuvem, cotaTotal }), "nova");
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => d.folders.push({ id: "de-la", name: "de-la" })));
  await abre({ hash: LOGIN, store, nuvem, cotaTotal }); // a sessão caiu e a mesma conta entra
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 63);
});

test("login com o pedaço de antes no aparelho: ele fica em dia com a conta", async () => {
  const nuvem = umaPasta();
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 700);
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => { Object.assign(d, pastas(ate(61))); d.folders[0].name = "de lá"; }));
  const app = await abre({ hash: LOGIN, store, nuvem, cotaTotal });
  assert.deepEqual(le(app, PASTAS).folders.map((f) => f.name), ["de lá"]);
  app.rede.cotaTotal += 200; // o login enche o que sobrava com as chaves vazias de cada jogo
  edita(app, PASTAS, (d) => { d.folders.push({ id: "nova", name: "nova" }); });
  await abre({ store, nuvem, cotaTotal: cotaTotal + 200 });
  const conta = linhas(nuvem).pokemon.folders.folders;
  assert.deepEqual([conta.length, conta[0].name], [62, "de lá"]);
});

test("aparelho sem um caractere de folga: a anotação toma o lugar do que se refaz sozinho", async () => {
  const nuvem = [linhaDe("pokemon", { folders: pastas([1], 1700000000000) })]; // carimbo do tamanho de um de verdade
  const { pagina, store } = await comAConta61(nuvem, 0);
  const app = await pagina();
  assert.deepEqual([marcado(store), idsDasPastas(le(app, PASTAS))], [["folders"], ["p1"]]);
  edita(app, PASTAS, (d) => { d.folders = [{ id: "n", name: "" }, ...d.folders]; d.assign = {}; });
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
});

test("aparelho sem folga nem envio anotado: basta o lugar do registro das linhas vistas", async () => {
  const jogos = ["pokemon", "lorcana", "onepiece", "naruto", "magic"];
  const nuvem = jogos.map((g) => linhaDe(g, { folders: pastas([1], 1000) }));
  const { store } = await aparelhoCheio(nuvem);
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => Object.assign(d, pastas(ate(61)))));
  delete store["tcg-sync-status"];
  const app = await abre({ store, nuvem, cotaTotal: tamanho(store) });
  assert.deepEqual([marcado(store), idsDasPastas(le(app, PASTAS)), "tcg-collector-variantes-v1" in store], [["folders"], ["p1"], true]);
});

test("nem assim a anotação cabe: o pedaço velho dá o lugar, e o que se põe depois soma", async () => {
  const ANTES = 1700000000000;
  const todos = { folders: pastas([1], ANTES), favorites: [1], favoritesMeta: { updatedAt: ANTES }, dexOwned: [1], dexOwnedMeta: { updatedAt: ANTES } };
  for (const n of ["sales", "graded", "manual", "tags"]) todos[n] = { ...BLOCOS[n][1].bloco([1]), updatedAt: ANTES };
  const nuvem = [linhaDe("pokemon", todos)];
  const { store } = await aparelhoCheio(nuvem, 0);
  delete store["tcg-collector-variantes-v1"]; // já saiu, e não há lugar pra ele voltar
  const cotaTotal = tamanho(store);
  await outroAparelho(nuvem, (app) => {
    for (const [chave, { bloco }] of Object.values(BLOCOS)) edita(app, chave, (d) => Object.assign(d, bloco(ate(41))));
    for (const k of [FAVORITOS, DEX]) { const s = app.t.createIdStore(k, k.replace("-v1", "-meta-v1")); ate(41, 2).forEach((n) => s.toggle(n)); }
    app.t.flushWrites();
  });
  const app = await abre({ store, nuvem, cotaTotal });
  assert.equal(marcado(store).length, 7);
  criaPasta(app, "nova");
  await abre({ store, nuvem, cotaTotal });
  const d = linhas(nuvem).pokemon;
  assert.deepEqual([d.folders.folders.length, d.sales.order.length, d.graded.order.length, d.manual.order.length, d.tags.tags.length, d.favorites.length, d.dexOwned.length], [42, 41, 41, 41, 41, 41, 41]);
  await abre({ store, nuvem }); // liberou espaço: volta tudo
  assert.deepEqual([JSON.parse(store[PASTAS]).folders.length, JSON.parse(store[FAVORITOS]).length, marcado(store)], [42, 41, undefined]);
});

// Daqui pra baixo, o que uma revisão independente achou (2027-01-01). Em todos a
// conta perdia as pastas, ou este aparelho perdia a dele.

for (const [nome, { depois, atraso = 0 }] of Object.entries({
  "o outro aparelho mexe nas pastas depois": { depois: true },
  "o relógio daqui está 5 minutos atrasado": { atraso: 3e5 }
})) {
  test(`o bloco da conta é o mais novo, e a pasta criada aqui soma assim mesmo: ${nome}`, async () => {
    const nuvem = umaPasta();
    const { pagina, outro, store } = await comAConta61(nuvem);
    const app = await pagina();
    edita(app, PASTAS, (d) => { d.folders.push({ id: "nova", name: "nova" }); });
    if (atraso) app.ls.setItem(PASTAS, j({ ...le(app, PASTAS), updatedAt: Date.now() - atraso }));
    await passaTempo();
    if (depois) await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => { d.folders[4].name = "de lá"; }), outro.store);
    await pagina();
    const conta = linhas(nuvem).pokemon.folders.folders;
    assert.equal(conta.length, 62);
    if (depois) assert.equal(conta[4].name, "de lá");
    assert.deepEqual(idsDasPastas(JSON.parse(store[PASTAS])), ["nova", "p1"]);
  });
}

test("o relógio do outro aparelho está atrasado: o pedaço daqui, sem edição, não vence", async () => {
  const nuvem = umaPasta();
  const { pagina, outro, store } = await comAConta61(nuvem);
  criaPasta(await pagina(), "nova");
  await pagina();
  const la = await outroAparelho(nuvem, () => {}, outro.store);
  la.ls.setItem(PASTAS, j({ ...le(la, PASTAS), folders: le(la, PASTAS).folders.concat({ id: "de-la", name: "" }), updatedAt: 1800 }));
  nuvem[0].data = { ...nuvem[0].data, folders: le(la, PASTAS) };
  nuvem[0].updated_at = new Date().toISOString().replace("Z", "+00:00");
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 63);
  delete store[FALTA]; // nem se a anotação se perder
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 63);
});

test("nem quando nada foi editado aqui: a anotação se perde, e a conta segue inteira", async () => {
  const nuvem = umaPasta();
  const { pagina, store } = await comAConta61(nuvem);
  await pagina();
  nuvem[0].data = { ...nuvem[0].data, folders: pastas(ate(63), 900) }; // mais velho que o pedaço daqui
  nuvem[0].updated_at = new Date().toISOString().replace("Z", "+00:00");
  await pagina();
  delete store[FALTA];
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 63);
});

test("envio que cai: a edição segue contando como daqui até a conta confirmar", async () => {
  const nuvem = umaPasta();
  const { pagina, outro, store, cotaTotal } = await comAConta61(nuvem);
  criaPasta(await pagina(), "nova");
  await abre({ store, nuvem, cotaTotal, pushOk: false });
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => { d.folders = d.folders.filter((f) => f.id !== "p9"); }), outro.store);
  await pagina();
  const ids61 = idsDasPastas(linhas(nuvem).pokemon.folders);
  assert.ok(ids61.includes("nova") && !ids61.includes("p9"));
  assert.equal(ids61.length, 61);
});

test("jogo que a conta ainda não tem sobe com o bloco inteiro, mesmo que só ele chegue", async () => {
  const nuvem = umaPasta();
  const { pagina, outro, store, cotaTotal } = await comAConta61(nuvem, 1300);
  const app = await pagina();
  criaPasta(app, "nova");
  app.t.createCollectionStore("lorcana").add("lor-9", "Normal", "NM", 1);
  app.t.flushWrites();
  const caindo = montaApp({ store, nuvem, cotaTotal });
  caindo.rede.aoPedir = async (u, i) => { if (i.method === "POST" && u.includes("/collections")) caindo.rede.pushOk = JSON.parse(i.body).game === "lorcana"; };
  await caindo.espera();
  await passaTempo();
  assert.equal(linhas(nuvem).lorcana.folders.folders.length, 62);
  await pagina();
  await abre({ store: outro.store, nuvem });
  assert.deepEqual([le(outro, PASTAS).folders.length, linhas(nuvem).pokemon.folders.folders.length], [62, 62]);
});

test("outra conta passa pelo aparelho (Manter separadas) e a dona volta: a pasta dela soma", async () => {
  const nuvem = umaPasta(), daOutra = [];
  const { pagina, store, cotaTotal } = await comAConta61(nuvem, 900);
  const sai = async (app) => { await Promise.race([app.t.authSignOut(), new Promise((r) => setTimeout(r, 200))]); };
  const entra = async (opcoes) => {
    const app = await abre({ hash: LOGIN, store, cotaTotal, ...opcoes });
    while (app.perguntas.length) { app.responde(false); await app.espera(); }
    return app;
  };
  const app = await pagina();
  criaPasta(app, "nova");
  await sai(app);
  await entra({ nuvem: daOutra, uid: "u-outra" });
  await sai(await abre({ store, nuvem: daOutra, cotaTotal, uid: "u-outra" }));
  await entra({ nuvem });
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
});

test("sair da conta com a pasta criada na mesma página: a conta confirma, e o aparelho sai limpo", async () => {
  for (const folga of [60, 140, 900]) {
    const nuvem = umaPasta();
    const { pagina, store } = await comAConta61(nuvem, folga);
    const app = await pagina();
    criaPasta(app, "n");
    app.t.authSignOut();
    for (let i = 0; i < 2; i++) { await app.espera(); await passaTempo(20); }
    assert.ok(!/sair\.(devendo|semConferir)/.test(app.saidas[0].innerHTML), "folga " + folga);
    assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
    assert.deepEqual([PASTAS in store, Object.keys(store).some((k) => k.startsWith("tcg-aparte-"))], [false, false], "folga " + folga);
  }
});

test("a dona saiu sem rede, outra conta usou o aparelho e se apagou: a pasta guardada soma quando ela volta", async () => {
  const nuvem = umaPasta(), daOutra = [];
  const { pagina, store, cotaTotal } = await comAConta61(nuvem, 1200);
  const app = await pagina();
  criaPasta(app, "nova");
  app.rede.cai = true;
  app.t.authSignOut();
  await app.espera();
  app.naSaida("sai");
  for (let i = 0; i < 2; i++) { await app.espera(); await passaTempo(20); }
  assert.ok(Object.keys(store).some((k) => k.startsWith("tcg-aparte-")));
  const outra = await abre({ hash: LOGIN, store, nuvem: daOutra, uid: "u-outra" });
  while (outra.perguntas.length) { outra.responde(false); await outra.espera(); }
  const naPagina = await abre({ store, nuvem: daOutra, uid: "u-outra" });
  store["tcg-sync-falta-u-outra"] = j({ folders: 0 });
  const { sandbox } = naPagina, daRede = sandbox.fetch;
  Object.assign(sandbox, { confirm: () => true, fetch: (u, i) => (/rpc\/delete_account/.test(u) ? Promise.resolve({ ok: true }) : daRede(u, i)) });
  await naPagina.sandbox.TCGShared.deleteAccountFlow();
  await naPagina.espera();
  assert.deepEqual(Object.keys(store).filter((k) => /u-outra/.test(k) || k === "tcg-sync-visto-v1"), [], "a que se apagou não deixa nada");
  const volta = await abre({ hash: LOGIN, store, nuvem, cotaTotal: cotaTotal + 1500 });
  assert.equal(volta.perguntas.length, 0);
  await abre({ store, nuvem, cotaTotal: cotaTotal + 1500 });
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
});

test("as cartas do www chegam no aparelho cheio: a anotação continua", async () => {
  const nuvem = umaPasta();
  const { pagina, store } = await comAConta61(nuvem, 1200);
  const app = await pagina();
  app.sandbox.location.host = "localhost";
  const quadros = [], cria = app.sandbox.document.createElement;
  app.sandbox.document.createElement = (tag) => { const e = cria(tag); if (tag === "iframe") quadros.push(e); return e; };
  app.roda(readFileSync(new URL("../src/junta-www.js", import.meta.url), "utf8"), "junta-www.js");
  app.dispara("message", { origin: "http://www.localhost", source: quadros[0].contentWindow, data: { sleevuPonte: { "tcg-collector-lorcana-collection-v3": j({ "lor-1": { Normal: { NM: 1 } } }) }, fotos: [] } });
  await app.espera();
  assert.ok(store["sleevu-www-v1"], "as do www entraram");
  const { mergeData } = (await pagina()).sandbox.TCGShared._nucleo; // o que não é linha da conta segue a regra de sempre
  assert.deepEqual(idsDasPastas(mergeData({ folders: pastas([1], 1) }, { folders: pastas([2], 2) }).folders), ["p2"]);
  criaPasta(app, "nova");
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
});

test("duas abas: a que já estava baixando quando a outra anotou não apaga a anotação", async () => {
  const nuvem = [linhaDe("pokemon", { folders: pastas([1], 1000) }), linhaDe("lorcana", { folders: pastas([1], 1000) })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 1300);
  const outro = await outroAparelho(nuvem, (b) => { b.t.createCollectionStore("lorcana").add("lor-2", "Normal", "NM", 1); b.t.flushWrites(); });
  const lorcanaAntes = structuredClone(nuvem.find((l) => l.game === "lorcana"));
  let solta;
  const presa = montaApp({ store, nuvem: [nuvem.find((l) => l.game === "pokemon"), lorcanaAntes], cotaTotal });
  presa.rede.aoPedir = (u) => (/select=game,data/.test(u) ? new Promise((r) => { solta = r; }) : null);
  await presa.espera();
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => Object.assign(d, pastas(ate(61)))), outro.store);
  const app = await abre({ store, nuvem, cotaTotal });
  assert.deepEqual(marcado(store), ["folders"]);
  solta();
  await presa.espera();
  assert.deepEqual(marcado(store), ["folders"]);
  criaPasta(app, "nova");
  await abre({ store, nuvem, cotaTotal });
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
});

// A loja de verdade: ela põe na primeira pasta a venda que está numa pasta que não existe.
const VENDAS_JS = readFileSync(new URL("../src/sales.js", import.meta.url), "utf8");
const lojaDeVendas = (app) => app.roda(`(() => { const shared = window.TCGShared, t = (k) => k, unique = (x) => [...new Set(x)];
  ${VENDAS_JS.slice(VENDAS_JS.indexOf("  function nomePadrao()"), VENDAS_JS.indexOf("  // Ícones (SVG inline"))}; return createSalesStore(); })()`, "sales.js");
const emVendas = (ns, g) => ({ sales: Object.fromEntries(ns.map((n) => [`base1-${n}|Normal|0`, { cardId: "base1-" + n, variant: "Normal", idx: 0, price: 9, cond: "NM", auto: false, g }])), order: ns.map((n) => `base1-${n}|Normal|0`) });
// A loja nasce junto com a página, antes de a nuvem responder.
const abreVendas = async (opcoes) => { const app = montaApp(opcoes), loja = lojaDeVendas(app); await app.espera(); await passaTempo(); return loja; };

test("venda que o outro aparelho moveu pra uma pasta nova segue nela", async () => {
  const nuvem = [linhaDe("pokemon", { sales: { ...emVendas(ate(3), "vd_padrao"), groups: [{ id: "vd_padrao", name: "Minhas vendas", markup: 0 }], updatedAt: 1000 } })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 900);
  let feira;
  await outroAparelho(nuvem, (app) => {
    const loja = lojaDeVendas(app);
    feira = loja.createGroup("Feira").id;
    ate(3).forEach((n) => loja.moveTo("base1-" + n, "Normal", feira));
    ate(63, 4).forEach((n) => loja.add("base1-" + n, "Normal", 0, 25, "NM", feira));
  });
  const loja = await abreVendas({ store, nuvem, cotaTotal });
  assert.equal(j(loja.list().map((v) => loja.group(v.g).name)), j(["Feira", "Feira", "Feira"]));
  loja.add("base1-99", "Normal", 0, 5, "NM", loja.groups()[0].id);
  await abreVendas({ store, nuvem, cotaTotal });
  const v = linhas(nuvem).pokemon.sales;
  assert.equal(v.order.length, 64);
  assert.equal(Object.values(v.sales).filter((x) => x.g === feira).length, 63);
});

test("a pasta de venda padrão, que aqui nasce de novo, não desfaz o nome que tem na conta", async () => {
  const nuvem = [linhaDe("pokemon")];
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 900);
  const troca = (bloco) => (d) => { for (const k of Object.keys(d)) delete d[k]; Object.assign(d, bloco); };
  await outroAparelho(nuvem, (app) => edita(app, VENDAS, troca({ ...emVendas(ate(60), "vd_padrao"), groups: [{ id: "vd_padrao", name: "Feira", markup: -10 }] })));
  const app = await abre({ store, nuvem, cotaTotal });
  assert.equal(store[VENDAS], undefined);
  edita(app, VENDAS, troca(emVendas([99]))); // o "Pôr à venda" da Coleção não diz a pasta
  await abreVendas({ store, nuvem, cotaTotal });
  const v = linhas(nuvem).pokemon.sales;
  assert.equal(v.order.length, 61);
  assert.deepEqual(v.groups, [{ id: "vd_padrao", name: "Feira", markup: -10 }]);
});

test("a ordem que se dá às pastas aqui vale, com as que não couberam no lugar delas", async () => {
  const nuvem = [linhaDe("pokemon", { folders: { ...pastas(ate(3)), order: { p1: ["a", "b"] }, updatedAt: 1000 } })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 900);
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => Object.assign(d, pastas(ate(61)), { order: { p1: ["a", "b"] } })));
  edita(await abre({ store, nuvem, cotaTotal }), PASTAS, (d) => { d.folders.reverse(); d.order.p1.reverse(); });
  await abre({ store, nuvem, cotaTotal });
  const d = linhas(nuvem).pokemon.folders;
  assert.deepEqual(d.folders.slice(0, 4).map((x) => x.id), ["p3", "p2", "p1", "p4"]);
  assert.equal(d.folders.length, 61);
  assert.deepEqual(d.order.p1, ["b", "a"]);
});

test("as pastas que o outro pôs em outra ordem depois ficam na ordem dele", async () => {
  const nuvem = [linhaDe("pokemon", { folders: pastas(ate(3), 1000) })];
  const { pagina, outro } = await comAConta61(nuvem, 900);
  edita(await pagina(), PASTAS, (d) => { d.folders[0].name = "daqui"; });
  await passaTempo();
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => { d.folders.reverse(); }), outro.store);
  await pagina();
  const { folders } = linhas(nuvem).pokemon.folders;
  assert.deepEqual([folders.length, folders[0].id, folders[60].id, folders[60].name], [61, "p61", "p1", "daqui"]);
});

test("campo que só o bloco daqui tem entra no da conta", async () => {
  const nuvem = umaPasta();
  const { pagina } = await comAConta61(nuvem);
  const app = await pagina();
  const { order, ...semOrdem } = nuvem[0].data.folders;
  nuvem[0].data = { ...nuvem[0].data, folders: semOrdem };
  edita(app, PASTAS, (d) => { d.order = { p1: ["b", "a"] }; });
  await pagina();
  const d = linhas(nuvem).pokemon.folders;
  assert.deepEqual([d.folders.length, d.order], [61, { p1: ["b", "a"] }]);
});

// O mergeData troca o id de carta aposentado em toda linha que desce.
test("linha gravada com id de carta antigo: a soma usa o de hoje", async () => {
  const nuvem = umaPasta();
  const { pagina } = await comAConta61(nuvem);
  criaPasta(await pagina(), "nova");
  const l = nuvem[0].data.folders;
  nuvem[0].data = { ...nuvem[0].data, folders: { ...l, assign: { ...l.assign, "cel30-1": "p2" } } };
  await pagina();
  const { assign } = linhas(nuvem).pokemon.folders;
  assert.deepEqual([assign["cel30-1"], assign["30th-1"]], [undefined, "p2"]);
});

// Segunda revisão independente (2027-01-01): o que a soma ainda fazia de errado.

// O banco guarda em jsonb: as chaves de um objeto voltam em outra ordem.
const comoDoBanco = (v) => (Array.isArray(v) ? v.map(comoDoBanco) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, comoDoBanco(x)])) : v);

test("cada item fica com quem mexeu nele, mesmo que o outro aparelho mexa depois", async () => {
  const vendas = (ns) => ({ sales: Object.fromEntries(ns.map((n) => ["i" + n, { cardId: "base1-" + n, price: 10 }])), order: ns.map((n) => "i" + n) });
  const nuvem = [linhaDe("pokemon", { folders: pastas(ate(3), 1000), sales: { ...vendas(ate(3)), updatedAt: 1000 } })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 900);
  const outro = await outroAparelho(nuvem, (b) => { edita(b, PASTAS, (d) => Object.assign(d, pastas(ate(61)))); edita(b, VENDAS, (d) => Object.assign(d, vendas(ate(60)))); });
  const app = await abre({ store, nuvem, cotaTotal });
  edita(app, PASTAS, (d) => { d.folders[1].collapsed = true; d.folders[2].name = "daqui"; });
  edita(app, VENDAS, (d) => { d.sales.i1.price = 7; });
  await passaTempo();
  await outroAparelho(nuvem, (b) => {
    edita(b, PASTAS, (d) => { d.folders[0].name = "Trocas"; d.folders[2].name = "de lá"; d.assign["base1-1"] = "p50"; });
    edita(b, VENDAS, (d) => { d.sales.i2.price = 99; });
  }, outro.store);
  nuvem[0].data = comoDoBanco(nuvem[0].data);
  await abre({ store, nuvem, cotaTotal });
  const { folders, sales } = linhas(nuvem).pokemon;
  assert.deepEqual([folders.folders.length, folders.folders[0].name, folders.folders[1].collapsed, folders.assign["base1-1"]], [61, "Trocas", true, "p50"]);
  assert.equal(folders.folders[2].name, "de lá", "nos dois: o do bloco mais novo");
  assert.deepEqual([sales.order.length, sales.sales.i1.price, sales.sales.i2.price], [60, 7, 99]);
});

test("item que o outro apagou e ninguém mexeu aqui não volta com a edição de outro", async () => {
  const nuvem = [linhaDe("pokemon", { folders: pastas(ate(3), 1000) })];
  const { pagina, outro } = await comAConta61(nuvem, 700);
  edita(await pagina(), PASTAS, (d) => { d.folders[0].name = "daqui"; });
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => { d.folders = d.folders.filter((f) => f.id !== "p3"); delete d.assign["base1-3"]; d.order.p3 = ["base1-3"]; }), outro.store); // a ordem dela pode sobrar
  await pagina();
  const { folders, assign } = linhas(nuvem).pokemon.folders;
  assert.deepEqual([folders.length, folders[0].name, folders.some((f) => f.id === "p3"), assign["base1-3"]], [60, "daqui", false, undefined]);
});

test("nem o pedaço em dia coube: o que o outro já tinha mudado não volta com a edição daqui", async () => {
  const nuvem = umaPasta();
  const { store } = await aparelhoCheio(nuvem);
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => { Object.assign(d, pastas(ate(61))); d.folders[0].name = "Pasta das cartas".padEnd(120, "."); d.assign["base1-1"] = "p50"; }));
  const cotaTotal = tamanho(store) + 100;
  const app = await abre({ store, nuvem, cotaTotal });
  assert.equal(le(app, PASTAS).folders[0].name, "Pasta 1");
  assert.ok(Array.isArray(JSON.parse(store[FALTA]).folders), "a marca coube");
  app.rede.cotaTotal += 30; // só pra pasta nova
  edita(app, PASTAS, (d) => { d.folders.push({ id: "n" }); });
  await abre({ store, nuvem, cotaTotal: cotaTotal + 30 });
  const { folders, assign } = linhas(nuvem).pokemon.folders;
  assert.deepEqual([folders.length, folders[0].name.slice(0, 16), assign["base1-1"]], [62, "Pasta das cartas", "p50"]);
});

test("nem a marca coube, e ninguém mexeu aqui: a pasta apagada no outro aparelho não volta", async () => {
  const nuvem = [linhaDe("pokemon", { folders: pastas(ate(3), 1000) })];
  const { pagina, outro, store } = await comAConta61(nuvem, 60);
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => { d.folders = d.folders.filter((f) => f.id !== "p2"); }), outro.store);
  await pagina();
  await pagina();
  assert.equal(JSON.parse(store[FALTA]).folders, 1000);
  assert.ok(!idsDasPastas(linhas(nuvem).pokemon.folders).includes("p2"));
});

test("nem a marca coube: no item dos dois fica o do bloco mais novo", async () => {
  const nuvem = [linhaDe("pokemon", { folders: pastas(ate(12), 1000) })];
  const { pagina, outro, store } = await comAConta61(nuvem, 120);
  edita(await pagina(), PASTAS, (d) => { d.folders[0].name = "Trocas1"; });
  assert.equal(JSON.parse(store[FALTA]).folders, 1000);
  await pagina();
  let { folders } = linhas(nuvem).pokemon.folders;
  assert.deepEqual([folders.length, folders[0].name], [61, "Trocas1"]);
  const [de, marcas] = JSON.parse(store[FALTA]).folders;
  assert.deepEqual([de, marcas], [le({ store }, PASTAS).updatedAt, 0], "a data da edição confirmada cabe");
  edita(await pagina(), PASTAS, (d) => { d.folders[1].name = "Trocas2"; });
  await passaTempo();
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => { d.folders[1].name = "de lá"; }), outro.store);
  await pagina();
  ({ folders } = linhas(nuvem).pokemon.folders);
  assert.deepEqual([folders.length, folders[0].name, folders[1].name], [61, "Trocas1", "de lá"]);
});

test("clique no meio do envio: fica, mesmo que o outro aparelho mexa em outra pasta depois", async () => {
  const nuvem = [linhaDe("pokemon", { folders: pastas(ate(3), 1000) })];
  const { pagina, outro, store, cotaTotal } = await comAConta61(nuvem, 900);
  edita(await pagina(), PASTAS, (d) => { d.folders[0].name = "daqui 1"; });
  await passaTempo();
  const app = montaApp({ store, nuvem, cotaTotal });
  let clicou = false;
  app.rede.aoPedir = async (u, init) => {
    if (clicou || !init || init.method !== "POST") return;
    clicou = true;
    await passaTempo();
    edita(app, PASTAS, (d) => { d.folders[1].name = "daqui 2"; });
  };
  await app.espera();
  await passaTempo();
  assert.ok(clicou);
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => { d.folders[2].name = "de lá"; }), outro.store);
  await pagina();
  const { folders } = linhas(nuvem).pokemon.folders;
  assert.deepEqual([folders.length, ...folders.slice(0, 3).map((f) => f.name)], [61, "daqui 1", "daqui 2", "de lá"]);
});

test("dois blocos sem caber: cada um sai da anotação, e ganha a marca, por sua conta", async () => {
  const tags = (ns) => ({ tags: ns.map((n) => ({ id: "t" + n, name: "Tag " + n })), assign: {} });
  const nuvem = [linhaDe("pokemon", { folders: pastas(ate(12), 1000), tags: { ...tags([1]), updatedAt: 1000 } })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 130);
  await outroAparelho(nuvem, (b) => { edita(b, PASTAS, (d) => Object.assign(d, pastas(ate(61)))); edita(b, TAGS, (d) => { delete d.folders; Object.assign(d, tags(ate(30))); }); });
  await abre({ store, nuvem, cotaTotal });
  const { folders, tags: daTag } = JSON.parse(store[FALTA]);
  assert.deepEqual([folders, Array.isArray(daTag)], [1000, true], "a marca das pastas é que não coube");
  await abre({ store, nuvem, cotaTotal: cotaTotal + 1000 }); // abriu espaço, mas só pras tags
  assert.deepEqual(marcado(store), ["folders"]);
});


for (const pushOk of [true, false]) test(`o pedaço saiu do aparelho (troca de conta) e a pessoa voltou${pushOk ? "" : ", com o envio caindo"}: o que nasce aqui não vale pelo da conta`, async () => {
  const grupos = [{ id: "vd_padrao", name: "Minhas vendas", markup: 0 }];
  const nuvem = [linhaDe("pokemon", { sales: { ...emVendas(ate(3), "vd_padrao"), groups: grupos, updatedAt: 1000 } })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 900);
  await outroAparelho(nuvem, (b) => edita(b, VENDAS, (d) => Object.assign(d, emVendas(ate(60), "vd_padrao"), { groups: [{ id: "vd_padrao", name: "Feira", markup: -10 }] })));
  const abreAqui = (mais) => abre({ store, nuvem, cotaTotal, ...mais });
  await abreAqui();
  delete store[VENDAS];
  const app = await abreAqui({ pushOk });
  app.ls.setItem(VENDAS, j({ ...emVendas([99], "vd_padrao"), groups: grupos, updatedAt: Date.now() }));
  app.t.marcaSuja(VENDAS);
  await abreAqui();
  const v = linhas(nuvem).pokemon.sales;
  assert.deepEqual([v.order.length, v.groups], [61, [{ id: "vd_padrao", name: "Feira", markup: -10 }]]);
});

test("aparelho sem bloco: a carta posta na pasta nova fica nela, e o preço posto aqui vale", async () => {
  const nuvem = [linhaDe("pokemon")];
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 600);
  await outroAparelho(nuvem, (b) => { edita(b, PASTAS, (d) => Object.assign(d, pastas(ate(61)))); edita(b, VENDAS, (d) => Object.assign(d, { sales: itens(ate(60)), order: ate(60).map((n) => "i" + n) })); });
  const app = await abre({ store, nuvem, cotaTotal });
  edita(app, PASTAS, (d) => { d.folders.push({ id: "nova" }); d.assign = { "base1-2": "nova", "base1-9": "nova" }; });
  edita(app, VENDAS, (d) => { d.sales = { i5: { cardId: "base1-5", price: 7 } }; d.order = ["i5"]; });
  await abre({ store, nuvem, cotaTotal });
  const { folders, sales } = linhas(nuvem).pokemon;
  assert.deepEqual([folders.folders.length, folders.assign["base1-2"], folders.assign["base1-9"], folders.assign["base1-3"]], [62, "nova", "nova", "p3"]);
  assert.deepEqual([sales.order.length, sales.sales.i5.price], [60, 7]);
});

test("vendas daqui sem a lista de pastas (o lote da Coleção grava assim): as da conta não mudam de pasta", async () => {
  const nuvem = [linhaDe("pokemon", { sales: { ...emVendas(ate(3)), updatedAt: 1000 } })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 900);
  let feira;
  await outroAparelho(nuvem, (app) => {
    const loja = lojaDeVendas(app);
    feira = loja.createGroup("Feira").id;
    ate(3).forEach((n) => loja.moveTo("base1-" + n, "Normal", feira));
    ate(63, 4).forEach((n) => loja.add("base1-" + n, "Normal", 0, 25, "NM", feira));
  });
  await abre({ store, nuvem, cotaTotal });
  const app = montaApp({ store, nuvem, cotaTotal, pullOk: false });
  lojaDeVendas(app).setPrice("base1-1", "Normal", 0, 5);
  await app.espera();
  await abre({ store, nuvem, cotaTotal });
  const v = linhas(nuvem).pokemon.sales;
  assert.deepEqual([v.order.length, Object.values(v.sales).filter((x) => x.g === feira).length, v.sales["base1-1|Normal|0"].price], [63, 63, 5]);
});

test("favorito antigo, sem data: coube, e a confirmação do envio não o anota de volta", async () => {
  const nuvem = [linhaDe("pokemon", { favorites: ate(400) })];
  const store = comSessao({ [FAVORITOS]: "[1,700]" });
  await abre({ store, nuvem, cotaTotal: tamanho(store) + 1100 });
  assert.deepEqual(marcado(store), ["favorites"]);
  const app = await abre({ store, nuvem });
  app.t.createIdStore(FAVORITOS, "x").toggle(701);
  await abre({ store, nuvem });
  assert.deepEqual([marcado(store), JSON.parse(store[FAVORITOS]).length], [undefined, 401]);
});

test("favorito antigo, sem data nos dois lados: segue a união de sempre", async () => {
  const nuvem = [linhaDe("lorcana", { favorites: ate(390) }), linhaDe("pokemon", { favorites: ate(400).concat(900) })];
  const store = comSessao({ [FAVORITOS]: "[1,700]" });
  const cotaTotal = tamanho(store) + 1100;
  await abre({ store, nuvem, cotaTotal, pushOk: false }); // o 1º envio cai
  for (let i = 0; i < 2; i++) await abre({ store, nuvem, cotaTotal });
  for (const d of Object.values(linhas(nuvem))) assert.deepEqual([d.favorites.length, d.favorites.includes(900), d.favorites.includes(700), d.favoritesMeta], [402, true, true, undefined]);
  assert.deepEqual(JSON.parse(store[FAVORITOS]), [1, 700]);
});

// A resposta que já estava a caminho foi pedida com a regra de antes.
for (const noBoot of [true, false]) {
  test(`duas abas, ${noBoot ? "uma abrindo" : "uma que voltou pra tela"}: a pasta posta na outra antes de a resposta chegar`, async () => {
    const nuvem = umaPasta();
    const { store, cotaTotal } = await aparelhoCheio(nuvem, 1300);
    let solta;
    const leituras = [];
    const segura = (app) => { app.rede.aoPedir = (u) => (/select=game,data/.test(u) && leituras.push(u) === 1 ? new Promise((r) => { solta = r; }) : null); };
    let lenta = noBoot ? null : await abre({ store, nuvem, cotaTotal });
    await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => Object.assign(d, pastas(ate(61)))));
    if (noBoot) lenta = montaApp({ store, nuvem, cotaTotal });
    segura(lenta);
    if (!noBoot) { lenta.sandbox.document.visibilityState = "visible"; lenta.dispara("visibilitychange"); }
    await lenta.espera();
    criaPasta(await abre({ store, nuvem, cotaTotal }), "nova");
    solta();
    await lenta.espera();
    assert.deepEqual(leituras.map((u) => /game=in/.test(u)), [true, false], "pede de novo, e a conta inteira");
    for (const fn of lenta.intervalos) fn();
    await lenta.espera();
    assert.ok(linhas(nuvem).pokemon.folders.folders.length >= 61);
    await abre({ store, nuvem, cotaTotal });
    assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
  });
}

test("o bloco coube noutra aba, que apagou uma pasta: a resposta velha não a traz de volta", async () => {
  const nuvem = umaPasta();
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 1300);
  const lenta = await abre({ store, nuvem, cotaTotal });
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => Object.assign(d, pastas(ate(61)))));
  await abre({ store, nuvem, cotaTotal });
  lenta.rede.cotaTotal = Infinity;
  const busca = lenta.sandbox.fetch;
  let solta;
  lenta.sandbox.fetch = async (u, i) => {
    const r = await busca(u, i);
    if (solta || !/select=game,data/.test(u)) return r;
    const velha = structuredClone(await r.json());
    await new Promise((ok) => { solta = ok; });
    return { ...r, json: async () => velha };
  };
  lenta.sandbox.document.visibilityState = "visible";
  lenta.dispara("visibilitychange");
  await lenta.espera();
  await abre({ store, nuvem });
  const q = await abre({ store, nuvem });
  edita(q, PASTAS, (d) => { d.folders = d.folders.filter((f) => f.id !== "p7"); });
  q.intervalos[0]();
  await q.espera();
  await passaTempo();
  solta();
  await lenta.espera();
  for (const fn of lenta.intervalos) fn();
  await lenta.espera();
  await abre({ store, nuvem });
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 60);
});

// src/migra-mbc.js: o jogo de onde a carta sai subia com o que estava no disco.
for (const pedaco of [true, false]) {
  test(`carta que muda de jogo com o bloco sem caber, ${pedaco ? "com" : "sem"} um pedaço dele aqui`, async () => {
    const nuvem = [linhaDe("gundam", pedaco ? { folders: pastas([1], 1000) } : {})];
    const { store, cotaTotal } = await aparelhoCheio(nuvem, 1200);
    for (const carta of ["gcd-1", "gcd-2"]) { // a página que anota, e a seguinte
      const d = nuvem[0].data;
      nuvem[0] = { game: "gundam", updated_at: new Date().toISOString().replace("Z", "+00:00"), data: { ...d, folders: pastas(ate(61), 2000), collection: { ...d.collection, [carta]: { Normal: { NM: 1 } } } } };
      await abre({ store, nuvem, cotaTotal });
      const l = linhas(nuvem);
      assert.ok(l.gcd.collection[carta], "a carta mudou de jogo");
      assert.deepEqual([l.gundam.folders.folders.length, l.gcd.folders.folders.length], [61, 61]);
    }
  });
}

for (const voltou of [false, true]) test(`a 1ª carta de um jogo sobe na página seguinte${voltou ? ", já com espaço" : ""}, mesmo que nem a pendência tenha cabido`, async () => {
  const nuvem = umaPasta();
  const { store, cotaTotal } = await aparelhoCheio(nuvem);
  const app = await abre({ store, nuvem, cotaTotal });
  await outroAparelho(nuvem, (b) => edita(b, PASTAS, (d) => Object.assign(d, pastas(ate(61)))));
  await abre({ store, nuvem, cotaTotal });
  app.rede.cotaTotal = tamanho(store) + 170;
  app.t.createCollectionStore("lorcana").add("lor-9", "Normal", "NM", 1);
  app.t.flushWrites();
  assert.ok(store["tcg-collector-lorcana-collection-v3"] && !store[PENDENCIA], "a carta coube, a pendência não");
  app.sandbox.document.visibilityState = "hidden";
  app.dispara("visibilitychange");
  await app.espera();
  await abre({ store, nuvem, cotaTotal: voltou ? Infinity : app.rede.cotaTotal });
  assert.ok(linhas(nuvem).lorcana, "a carta está na conta");
  assert.equal(linhas(nuvem).lorcana.folders.folders.length, 61);
});

test("a cotação guardada só sai do aparelho se a anotação não couber", async () => {
  const nuvem = umaPasta();
  const { pagina, store } = await comAConta61(nuvem, 600);
  store["tcg-pricing-en-base1-1"] = j({ t: Date.now(), p: null });
  for (let i = 0; i < 2; i++) await pagina();
  assert.deepEqual([marcado(store), "tcg-pricing-en-base1-1" in store], [["folders"], true]);
});

// O registro do que já foi visto guarda também a conta dona do aparelho: é por ele
// que o login de outra pergunta antes de juntar as cartas.
test("abrir lugar pra anotação não apaga de quem é o aparelho", async () => {
  const nuvem = umaPasta();
  const { store, cotaTotal } = await comAConta61(nuvem, 0);
  const app = montaApp({ store, nuvem, cotaTotal });
  const donos = [];
  app.rede.aoPedir = (u, init) => { if (init && init.method === "POST") donos.push(JSON.parse(store["tcg-sync-visto-v1"] || "{}").u); };
  await app.espera();
  assert.deepEqual([donos, marcado(store)], [[UID], ["folders"]]);
});

test("login com o arquivo que soma pendurado: a página segue", async () => {
  const app = montaApp({ hash: LOGIN, store: {}, nuvem: [linhaDe("pokemon", { folders: pastas(ate(61), 1000) })], cotaTotal: 2000 });
  app.rede.semScript = "pendurado";
  await app.espera();
  assert.equal(app.reloads.length, 1);
});

// ── Terceira revisão (2027-01-01): envios que se cruzam, e o que a marca custa ──

// Segura até o teste soltar: a resposta da gravação ou, com a página já fechada, a
// própria gravação (a resposta não tem quem a receba).
const escreve = (u, i = {}) => /collections/.test(u) && (i.method === "POST" || i.method === "PATCH");
function segura(app, fechada) {
  let solta; const portao = new Promise((r) => { solta = r; }), f = app.sandbox.fetch;
  app.sandbox.fetch = async (u, i) => {
    if (!escreve(String(u), i)) return f(u, i);
    if (fechada) { await portao; await f(u, i); return new Promise(() => {}); }
    const r = await f(u, i);
    await portao;
    return r;
  };
  return async () => { solta(); await app.espera(); await passaTempo(); };
}
const COLECAO_JS = readFileSync(new URL("../src/collection.js", import.meta.url), "utf8");
const lojaDePastas = (app) => app.roda(`(() => { const shared = window.TCGShared;
  ${COLECAO_JS.slice(COLECAO_JS.indexOf("  function createFolderStore()"), COLECAO_JS.indexOf("  // Cartas graded (slabs): a aba Graded"))}; return createFolderStore(); })()`, "collection.js");
const temNova = (nuvem) => idsDasPastas(linhas(nuvem).pokemon.folders).includes("nova");

test("envio velho que chega por último não leva a pasta que a conta já tinha confirmado", async () => {
  const nuvem = umaPasta(), { pagina } = await comAConta61(nuvem, 600);
  const { store, rede: { cotaTotal } } = await pagina();
  const velha = montaApp({ store, nuvem, cotaTotal }), solta = segura(velha, true);
  await velha.espera();
  criaPasta(velha, "nova");
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
  await solta();
  assert.ok(!temNova(nuvem), "o envio velho voltou a linha pra trás");
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
  assert.ok(temNova(nuvem));
  await pagina(); // e a soma dela não fica se repetindo
  const pc = await abre({ seed: comSessao(), nuvem });
  assert.equal(le(pc, PASTAS).folders.length, 62);
});

test("o outro aparelho marca uma carta, e o envio dele cruza com a pasta criada aqui", async () => {
  const nuvem = umaPasta(), { pagina, outro } = await comAConta61(nuvem, 600);
  criaPasta(await pagina(), "nova");
  const pc = await abre({ store: outro.store, nuvem });
  pc.t.createCollectionStore("pokemon").add("base1-9", "Normal", "NM", 1);
  pc.t.flushWrites();
  pc.rede.aoPedir = async (u, i) => { if (!escreve(u, i)) return; pc.rede.aoPedir = null; await pagina(); assert.ok(temNova(nuvem)); };
  for (const fn of pc.intervalos) fn();
  await pc.espera(); await passaTempo(); await pc.espera();
  assert.ok(!temNova(nuvem));
  await pagina();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
  assert.ok(linhas(nuvem).pokemon.collection["base1-9"]);
  await abre({ store: outro.store, nuvem }); // o outro recebe, sem trazer a linha velha de volta
  assert.ok(ids(le(outro, PASTAS).folders).includes("nova"));
});

test("a linha voltou atrás: o que foi mudado aqui em pasta que já existia também volta a valer", async () => {
  const nuvem = umaPasta(), { pagina, outro } = await comAConta61(nuvem, 600);
  edita(await pagina(), PASTAS, (d) => { d.folders[0].name = "Trocas"; d.assign["base1-1"] = "p2"; });
  await passaTempo();
  await outroAparelho(nuvem, (a) => edita(a, PASTAS, (d) => { d.folders[9].name = "de lá"; }), outro.store); // mais nova que a daqui
  const antes = structuredClone(nuvem[0]);
  await pagina();
  await pagina();
  const confirmada = linhas(nuvem).pokemon.folders.updatedAt;
  nuvem[0] = { ...antes, updated_at: new Date().toISOString().replace("Z", "+00:00") };
  await pagina();
  const f = linhas(nuvem).pokemon.folders;
  assert.deepEqual([f.folders.length, f.folders[0].name, f.folders[9].name, f.assign["base1-1"]], [61, "Trocas", "de lá", "p2"]);
  assert.ok(f.updatedAt > confirmada, "e vence em quem já tinha recebido a confirmada");
});

test("a confirmação de um envio não vale pra pasta criada depois dele", async () => {
  const nuvem = umaPasta(), { pagina, outro } = await comAConta61(nuvem, 900);
  const { store, rede } = await pagina();
  const app = montaApp({ store, nuvem, cotaTotal: rede.cotaTotal });
  const f = app.sandbox.fetch; let n = 0, solta; const portao = new Promise((r) => { solta = r; });
  app.sandbox.fetch = async (u, i) => {
    if (!escreve(String(u), i)) return f(u, i);
    if (n++) { solta(); await app.espera(); throw new TypeError("caiu"); } // o do botão
    const r = await f(u, i);
    await portao;
    return r;
  };
  criaPasta(app, "antes");
  await app.espera(); // o envio desta está no ar
  criaPasta(app, "nova");
  await app.t.forceSync();
  await app.espera();
  assert.ok(n > 1);
  assert.ok(!temNova(nuvem));
  await outroAparelho(nuvem, (a) => edita(a, PASTAS, (d) => { d.folders[9].name = "de lá"; }), outro.store);
  await pagina();
  assert.ok(temNova(nuvem));
});

test("a confirmação atrasada de uma aba não recua a anotação da outra", async () => {
  const nuvem = umaPasta(), { pagina, outro } = await comAConta61(nuvem, 600);
  const { store, rede } = await pagina();
  const aba = montaApp({ store, nuvem, cotaTotal: rede.cotaTotal }), solta = segura(aba, false);
  criaPasta(aba, "primeira");
  await aba.espera();
  criaPasta(await pagina(), "nova");
  await pagina();
  const nota = store[FALTA];
  await solta();
  assert.equal(store[FALTA], nota);
  assert.ok(idsDasPastas(le({ store }, PASTAS)).includes("nova"), "nem tira daqui a pasta que ela não viu");
  await outroAparelho(nuvem, (a) => edita(a, PASTAS, (d) => { d.folders = d.folders.filter((x) => x.id !== "nova"); }), outro.store);
  await pagina();
  assert.ok(!temNova(nuvem), "apagada lá, não volta");
});

test("a anotação que não para de mudar não prende a página num pedido atrás do outro", async () => {
  const nuvem = umaPasta(), { pagina } = await comAConta61(nuvem);
  const { store, rede } = await pagina();
  const app = montaApp({ store, nuvem, cotaTotal: rede.cotaTotal });
  let n = 0;
  app.rede.aoPedir = (u) => { if (/select=game,data/.test(u) && n < 20) store[FALTA] = j({ folders: 2000 + ++n }); };
  await app.espera();
  assert.equal(n, 2);
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 61);
  assert.equal(app.pushes.length, 0); // não deu pra conferir a nuvem: nada sobe
});

const semPastas = (ns) => { const v = emVendas(ns); delete v.groups; return v; };
test("vendas da conta sem a lista de pastas: a tela do aparelho cheio segue de pé, com as vendas na pasta", async () => {
  const nuvem = [linhaDe("pokemon", { sales: { ...semPastas([1, 2, 3]), updatedAt: 1000 } })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 900);
  await outroAparelho(nuvem, (a) => { a.ls.setItem(VENDAS, j({ ...semPastas(ate(60)), updatedAt: Date.now() })); a.t.marcaSuja(VENDAS); });
  for (let i = 0; i < 3; i++) {
    const loja = await abreVendas({ store, nuvem, cotaTotal });
    assert.equal(j(loja.groups().map((g) => [g.id, loja.list(g.id).length])), j([["vd_padrao", 3]]));
  }
  const loja = await abreVendas({ store, nuvem, cotaTotal });
  loja.createGroup("Feira");
  loja.setPrice("base1-1", "Normal", 0, 5);
  await abreVendas({ store, nuvem, cotaTotal });
  const s = linhas(nuvem).pokemon.sales;
  assert.deepEqual([s.order.length, s.sales["base1-1|Normal|0"].price, s.groups.map((g) => g.name)], [60, 5, ["Minhas vendas", "Feira"]]);
});

test("pastas da conta sem a ordem manual: a Coleção do aparelho cheio segue de pé", async () => {
  const sem = (ns) => { const p = pastas(ns); delete p.order; return p; };
  const nuvem = [linhaDe("pokemon", { folders: { ...sem([1, 2]), updatedAt: 1000 } })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem);
  await outroAparelho(nuvem, (a) => { a.ls.setItem(PASTAS, j({ ...sem(ate(61)), updatedAt: Date.now() })); a.t.marcaSuja(PASTAS); });
  await abre({ store, nuvem, cotaTotal });
  const app = montaApp({ store, nuvem, cotaTotal }), loja = lojaDePastas(app);
  await app.espera();
  assert.deepEqual([...loja.orderOf("p1")], []);
  loja.assign("base1-2", "p1");
  assert.equal(le(app, PASTAS).assign["base1-2"], "p1");
});

test("preço mudado aqui em carta que o outro aparelho tirou da venda: ela volta inteira, não pela metade", async () => {
  const nuvem = [linhaDe("pokemon", { sales: { ...emVendas([1, 2, 3], "vd_padrao"), groups: [{ id: "vd_padrao", name: "Minhas vendas", markup: 0 }], updatedAt: 1000 } })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem, 900);
  const outro = await outroAparelho(nuvem, (a) => edita(a, VENDAS, (d) => { const v = emVendas(ate(60), "vd_padrao"); d.sales = v.sales; d.order = v.order; }));
  await abreVendas({ store, nuvem, cotaTotal });
  (await abreVendas({ store, nuvem, cotaTotal })).setPrice("base1-1", "Normal", 0, 7);
  const { groups, order, ...resto } = le({ store }, VENDAS);
  store[VENDAS] = j({ groups, order, ...resto }); // o banco devolve a lista antes do mapa
  await outroAparelho(nuvem, (a) => { const v = lojaDeVendas(a); v.remove("base1-1", "Normal", 0); v.remove("base1-2", "Normal", 0); }, outro.store);
  await abreVendas({ store, nuvem, cotaTotal });
  const s = linhas(nuvem).pokemon.sales, k = (n) => `base1-${n}|Normal|0`;
  assert.deepEqual([k(1) in s.sales, s.order.includes(k(1)), s.sales[k(1)].price], [true, true, 7]);
  assert.deepEqual([k(2) in s.sales, s.order.includes(k(2))], [false, false]); // esta ninguém mexeu aqui
  assert.equal(s.order.length, 59);
});

test("sem bloco nenhum e sem um caractere de folga: a pasta criada aqui soma às da conta", async () => {
  const uid = "3f0c1a52-9f0e-4a63-8c52-0f6d5a7b9c11"; // o da conta de verdade é deste tamanho
  for (let folga = 0; folga <= 24; folga += 4) {
    const nuvem = [linhaDe("pokemon", { collection: Object.fromEntries(ate(40).map((n) => ["base1-" + n, { Normal: { NM: 1 } }])) })];
    const um = await abre({ seed: comSessao({}, uid), nuvem, uid });
    const { store } = await abre({ store: um.store, nuvem, uid }), cotaTotal = tamanho(store) + folga;
    const seis = { ...emItens("sales").bloco, updatedAt: 2000 };
    nuvem[0] = { ...nuvem[0], updated_at: new Date().toISOString().replace("Z", "+00:00"), data: { ...nuvem[0].data, folders: pastas(ate(61), 2000), sales: seis, graded: seis, favorites: ate(150), favoritesMeta: { updatedAt: 2000 } } };
    const app = await abre({ store, nuvem, cotaTotal, uid });
    const c = app.t.createCollectionStore("pokemon");
    ate(20).forEach((n) => c.add("base1-" + n, "Normal", "NM", -1));
    app.t.flushWrites(); // abriu lugar tirando cartas, na mesma página
    criaPasta(app, "nova");
    await abre({ store, nuvem, cotaTotal, uid });
    assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62, "folga " + folga);
    assert.equal(JSON.parse(store["tcg-sync-visto-v1"]).u, uid, "folga " + folga);
  }
});

test("primeiro login num aparelho cheio: a pasta criada logo depois da soma não troca as da conta", async () => {
  const nuvem = [linhaDe("pokemon", { folders: pastas(ate(61), 1000) })];
  const store = comSessao({ "tcg-sync-visto-v1": j({ u: null, g: {} }), [PASTAS]: j({ ...pastas([]), folders: [{ id: "sem-conta", name: "sem conta" }], updatedAt: 2000 }) });
  const app = montaApp({ store, nuvem, cotaTotal: tamanho(store) + 900 });
  app.rede.cai = true; // a rede volta com a página aberta: quem soma é o laço
  await app.espera();
  app.rede.cai = false;
  const laco = async () => { for (const fn of app.intervalos) fn(); await app.espera(); await passaTempo(); };
  app.t.marcaSuja(PASTAS); // o login deixou tudo devendo
  await laco();
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 62);
  criaPasta(app, "nova"); // na mesma página, antes de conversar com a nuvem de novo
  await laco();
  await abre({ store, nuvem, cotaTotal: app.rede.cotaTotal });
  assert.equal(linhas(nuvem).pokemon.folders.folders.length, 63);
});

// A marca é um conforto: não pode tirar o lugar do que a pessoa faz.
const muitas = (n, mais = {}) => ({ folders: ate(20).map((x) => ({ id: "p" + x, name: "Pasta " + x })), assign: Object.fromEntries(ate(n).map((x) => ["base1-" + x, "p" + (x % 20 + 1)])), order: {}, ...mais });
async function comMarcas(folga) {
  const nuvem = [linhaDe("pokemon", { folders: muitas(300, { updatedAt: 1000 }) })];
  const { store, cotaTotal } = await aparelhoCheio(nuvem, folga);
  await outroAparelho(nuvem, (a) => edita(a, PASTAS, (d) => Object.assign(d, muitas(900))));
  const pagina = () => abre({ store, nuvem, cotaTotal });
  await pagina();
  return { nuvem, store, cotaTotal, pagina, app: await pagina() };
}

test("a marca dá lugar à carta nova", async () => {
  const { store, cotaTotal, app } = await comMarcas(6000);
  assert.ok(store[FALTA].length > 2000, "com a marca");
  const cabiam = cotaTotal - tamanho(store) + store[FALTA].length;
  const c = app.t.createCollectionStore("pokemon");
  let n = 0;
  while (n < 500) { c.add("sv01-" + (1000 + n), "Normal", "NM", 1); app.t.flushWrites(); if (!store["tcg-collector-pokemon-collection-v3"].includes('"sv01-' + (1000 + n) + '"')) break; n++; }
  assert.ok(n * 58 > cabiam - 400, n + " cartas em " + cabiam);
  assert.deepEqual(marcado(store), ["folders"]); // a anotação fica
});

test("a marca deixa uma sobra pra pasta e pra venda, que gravam na hora", async () => {
  const { store, cotaTotal } = await comMarcas(2700); // a marca caberia, sem sobrar nada
  assert.ok(store[FALTA].length < 100);
  assert.ok(cotaTotal - tamanho(store) > 1000);
});

test("bloco que só cabe no lugar da marca: cabe, e o aparelho volta ao normal", async () => {
  const { nuvem, store, cotaTotal } = await comMarcas(6000);
  const livre = cotaTotal - tamanho(store), nota = store[FALTA].length;
  const falta = j(linhas(nuvem).pokemon.folders).length - store[PASTAS].length;
  const teto = cotaTotal + falta - livre - Math.round(nota / 2); // falta meia marca
  await abre({ store, nuvem, cotaTotal: teto });
  assert.equal(le({ store }, PASTAS).assign["base1-900"], "p1");
  assert.equal(marcado(store), undefined);
});

test("a marca que saiu do lugar sem adiantar volta, e vale pra edição que ainda não subiu", async () => {
  const { nuvem, store, cotaTotal, app } = await comMarcas(6000);
  const nota = store[FALTA];
  criaPasta(app, "nova");
  const caiu = await abre({ store, nuvem, cotaTotal, pushOk: false });
  assert.equal(store[FALTA], nota);
  assert.ok(caiu.pushes.length);
});

test("aparelho com espaço: segue valendo o mais novo inteiro, sem pedir o arquivo", async () => {
  const nuvem = [linhaDe("pokemon", { folders: pastas(ate(5), 1000) })];
  const a = await abre({ store: (await abre({ seed: comSessao(), nuvem })).store, nuvem });
  const b = await outroAparelho(nuvem, (app) => edita(app, PASTAS, (d) => { d.folders = d.folders.slice(0, 2); }));
  await esconde(a);
  a.sandbox.document.visibilityState = "visible";
  a.dispara("visibilitychange");
  await a.espera();
  assert.equal(le(a, PASTAS).folders.length, 2, "apagar num aparelho apaga no outro");
  assert.deepEqual([a.pedidos, b.pedidos], [[], []]);
  assert.deepEqual(Object.keys(JSON.parse(a.store["tcg-sync-visto-v1"]).g), ["pokemon"]);
});
