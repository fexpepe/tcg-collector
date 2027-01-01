// Sair, entrar e juntar com alguma coisa no ar (2026-12-30): pedido que ainda não
// voltou, outra aba aberta, aparelho sem espaço. Cada caso daqui apagava ou
// misturava cartas na primeira versão do "sair tira as cartas do aparelho".
//
// Duas regras. Mudou o dono do aparelho, quem carregou as cartas de antes não
// grava nem envia mais nada (fechaSeVelha, no shared.js). E "juntar" soma: a
// regra do sync, o mais novo vence, é pra duas cópias da MESMA coleção.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { montaApp, ligaAbas, comSessao, SESSAO, UID } from "./lib/app-sync.mjs";
import { LOGIN, COLECAO, META, carta, meta, linha, dadosNaNuvem, cartasNaNuvem, cartasNoAparelho, guardadas, dono, adiciona, passaTempo, abre, aparelho, sai, prende, relogio } from "./lib/conta.mjs";

const src = (nome) => readFileSync(new URL("../src/" + nome, import.meta.url), "utf8");
const linhaCom = (extra, ...ids) => { const l = linha(...ids); Object.assign(l.data, extra); return l; };
const logout = (u) => u.includes("/auth/v1/logout");
const baixaJogo = (u) => u.includes("game=in.(");
const baixaTudo = (u, i) => u.includes("select=game,data") && !baixaJogo(u) && (i.method || "GET") === "GET";
// Outro aparelho mexeu na conta: a próxima rodada tem o que baixar.
const outroAparelho = (nuvem, ...ids) => { nuvem[0] = { ...linha(...ids), updated_at: new Date().toISOString().replace("Z", "+00:00") }; };
async function entra(app, nuvem, junta) {
  await passaTempo();
  const volta = await abre({ hash: LOGIN, store: app.store, nuvem });
  assert.equal(volta.perguntas.length, 1);
  volta.responde(junta);
  await volta.espera();
  await passaTempo();
  return volta;
}
// Sai, marca cartas sem conta e entra de novo.
async function saiMarcaEntra(nuvem, mexe, junta) {
  const app = await aparelho(nuvem);
  await sai(app);
  const visitante = await abre({ store: app.store, nuvem });
  mexe(visitante);
  visitante.t.flushWrites();
  return entra(app, nuvem, junta);
}
// localStorage cheio de verdade: o teto é a soma de tudo, chaves inclusive.
function enche(app, folga) {
  const tamanho = () => Object.entries(app.store).reduce((n, [k, v]) => n + k.length + String(v).length, 0);
  const teto = tamanho() + folga, grava = app.ls.setItem;
  app.ls.setItem = (k, v) => {
    const antes = k in app.store ? k.length + app.store[k].length : 0;
    if (tamanho() - antes + k.length + String(v).length > teto) throw new Error("QuotaExceededError");
    grava(k, v);
  };
}

test("juntar soma às da conta: pastas, vendas, slabs, selados, favoritos e quantidades", async () => {
  const slab = (n) => ({ game: "pokemon", cardId: "base1-" + n, variant: "Normal", company: "psa", grade: "10" });
  const nuvem = [linhaCom({
    graded: { items: { g1: slab(1), g2: slab(2) }, order: ["g1", "g2"], updatedAt: 1000 },
    folders: { folders: [{ id: "p1", name: "Favoritas" }], assign: { "base1-1": "p1" }, order: [], updatedAt: 1000 },
    sales: { sales: { "base1-1|Normal|0": { price: 50 } }, order: [], groups: [], updatedAt: 1000 },
    manual: { items: { m1: { name: "ETB" } }, order: ["m1"], updatedAt: 1000 },
    favorites: ["25", "6"], favoritesMeta: { updatedAt: 1000 },
    dexOwned: ["1", "2"], dexOwnedMeta: { updatedAt: 1000 }
  }, "base1-1", "base1-2")];
  nuvem[0].data.collection["base1-1"].Normal.NM = 3;
  await saiMarcaEntra(nuvem, (v) => {
    // Como as telas fazem: leem o bloco do disco, mudam um item, carimbam agora.
    const mexe = (k, vazio, f) => { const d = JSON.parse(v.store[k] || "null") || vazio; f(d); d.updatedAt = Date.now(); v.ls.setItem(k, JSON.stringify(d)); v.t.marcaSuja(k); };
    mexe("tcg-collector-collection-graded-v1", { items: {}, order: [] }, (d) => { d.items.novo = slab(9); d.order.push("novo"); });
    mexe("tcg-collector-collection-folders-v1", { folders: [], assign: {}, order: [] }, (d) => { d.folders.push({ id: "pN", name: "Nova" }); });
    mexe("tcg-collector-collection-sales-v1", { sales: {}, order: [], groups: [] }, (d) => { d.sales["base1-9|Normal|0"] = { price: 5 }; });
    mexe("tcg-collector-manual-items-v1", { items: {}, order: [] }, (d) => { d.items.mN = { name: "Lata" }; d.order.push("mN"); });
    v.sandbox.TCGShared.createFavoritesStore().toggle("7");
    v.sandbox.TCGShared.createDexOwnedStore().toggle("7");
    adiciona(v, "base1-1");
  }, true);
  const d = dadosNaNuvem(nuvem);
  assert.deepEqual(Object.keys(d.graded.items).sort(), ["g1", "g2", "novo"]);
  assert.deepEqual(d.folders.folders.map((f) => f.id).sort(), ["p1", "pN"]);
  assert.equal(d.folders.assign["base1-1"], "p1");
  assert.deepEqual(Object.keys(d.sales.sales).sort(), ["base1-1|Normal|0", "base1-9|Normal|0"]);
  assert.deepEqual(Object.keys(d.manual.items).sort(), ["m1", "mN"]);
  assert.deepEqual([...d.favorites].sort(), ["25", "6", "7"]);
  assert.deepEqual([...d.dexOwned].sort(), ["1", "2", "7"], "a chave da Pokédex tem cara de formato antigo e não é");
  assert.equal(d.collection["base1-1"].Normal.NM, 3, "a maior quantidade, e não a mais nova");
});

test("juntar: carta marcada e desmarcada sem conta não sai da conta", async () => {
  const nuvem = [linha("base1-1", "base1-2")];
  const volta = await saiMarcaEntra(nuvem, (v) => { adiciona(v, "base1-9"); adiciona(v, "base1-2"); adiciona(v, "base1-2", -1); }, true);
  assert.deepEqual(cartasNaNuvem(volta), ["base1-1", "base1-2", "base1-9"]);
  assert.deepEqual(guardadas(volta), [], "entraram na conta: não ficam guardadas também");
});

test("juntar sem conseguir baixar a conta: não junta às cegas, e a pergunta volta", async () => {
  const nuvem = [linha("base1-1")];
  const app = await aparelho(nuvem);
  await sai(app);
  adiciona(await abre({ store: app.store, nuvem }), "base1-9");
  await passaTempo();
  const volta = montaApp({ hash: LOGIN, store: app.store, nuvem });
  volta.sandbox.alert = () => {};
  await volta.espera();
  volta.rede.cai = true;
  volta.responde(true);
  await volta.espera();
  assert.ok(!volta.store[SESSAO]);
  assert.deepEqual(cartasNoAparelho(volta), ["base1-9"]);
  assert.equal(dono(volta), "visitante");
  assert.deepEqual(cartasNaNuvem(await entra(app, nuvem, true)), ["base1-1", "base1-9"]);
});

test("desfazer a importação de antes do login não zera a conta", async () => {
  const nuvem = [linha("base1-1", "base1-2", "base1-3")];
  const volta = await saiMarcaEntra(nuvem, (v) => {
    // O que o applyBackupImport grava: a foto de antes e a coleção com o arquivo.
    v.ls.setItem("tcg-collector-pre-import-v1", JSON.stringify({ savedAt: Date.now(), game: "pokemon", keys: { [COLECAO]: v.ls.getItem(COLECAO), [META]: v.ls.getItem(META) } }));
    adiciona(v, "base1-2");
  }, true);
  const pagina = await abre({ store: volta.store, nuvem });
  vm.runInContext(src("backup-import.js"), pagina.sandbox);
  pagina.sandbox.TCGBackupImport.undoLastImport();
  await passaTempo();
  assert.deepEqual(cartasNaNuvem(await abre({ store: volta.store, nuvem })), ["base1-1", "base1-2", "base1-3"]);
});

test("rodada do sync que estava baixando quando saiu não sobe o aparelho vazio", async () => {
  const lorcana = { game: "lorcana", updated_at: "2026-10-08T10:00:00.000+00:00", data: { collection: carta("lor-1", "lor-2"), collectionMeta: meta("lor-1", "lor-2") } };
  const nuvem = [linha("base1-1"), lorcana];
  const app = await aparelho(nuvem);
  adiciona(app, "base1-4");
  outroAparelho(nuvem, "base1-1", "base1-77");
  const vence = relogio(app), preso = prende(app, baixaJogo);
  prende(app, logout); // segura o recarregar
  await sai(app);
  assert.equal(preso.length, 1);
  await vence(15000);
  app.naSaida("sai");
  await app.espera();
  await preso.solta();
  assert.equal(app.reloads.length, 0, "a resposta chegou com a página ainda viva");
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-77"]);
  assert.deepEqual(cartasNaNuvem(app, "lorcana"), ["lor-1", "lor-2"]);
  assert.deepEqual(cartasNoAparelho(app), []);
});

test("a mesma rodada, na outra aba", async () => {
  const lorcana = { game: "lorcana", updated_at: "2026-10-08T10:00:00.000+00:00", data: { collection: carta("lor-1"), collectionMeta: meta("lor-1") } };
  const nuvem = [linha("base1-1"), lorcana];
  const a = await aparelho(nuvem), b = await abre({ store: a.store, nuvem });
  ligaAbas(a, b);
  adiciona(b, "base1-4");
  outroAparelho(nuvem, "base1-1", "base1-77");
  const preso = prende(b, baixaJogo);
  b.intervalos.forEach((f) => f());
  await b.espera();
  assert.equal(preso.length, 1);
  await sai(a);
  assert.ok(!a.store[SESSAO]);
  await preso.solta();
  assert.deepEqual(cartasNaNuvem(a), ["base1-1", "base1-4", "base1-77"]);
  assert.deepEqual(cartasNaNuvem(a, "lorcana"), ["lor-1"]);
  assert.deepEqual(cartasNoAparelho(a), []);
});

test("conferência que responde depois de 'sair mesmo assim' não sobe as cartas de quem está sem conta", async () => {
  const nuvem = [linha("base1-1")];
  const { store } = await saiMarcaEntra(nuvem, (v) => adiciona(v, "base1-99"), false);
  const app = await abre({ store, nuvem });
  const vence = relogio(app), preso = prende(app, baixaTudo);
  prende(app, logout);
  await sai(app);
  assert.equal(preso.length, 1);
  await vence(15000);
  app.naSaida("sai");
  await app.espera();
  assert.deepEqual(cartasNoAparelho(app), ["base1-99"], "as sem conta voltaram pra tela");
  await preso.solta();
  assert.deepEqual(cartasNaNuvem(app), ["base1-1"]);
});

test("sair com a página ainda carregando: idem", async () => {
  const nuvem = [linha("base1-1")];
  const { store } = await saiMarcaEntra(nuvem, (v) => adiciona(v, "base1-99"), false);
  outroAparelho(nuvem, "base1-1", "base1-77");
  const app = montaApp({ store, nuvem });
  const preso = prende(app, baixaJogo);
  prende(app, logout);
  await app.espera();
  assert.equal(preso.length, 1);
  await sai(app);
  assert.equal(dono(app), "visitante");
  await preso.solta();
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-77"]);
});

test("envio atrasado que troca a linha: a conferência espera ele e olha de novo", async () => {
  const nuvem = [linha("base1-1")];
  const antes = await aparelho(nuvem);
  antes.rede.cai = true;
  adiciona(antes, "base1-2"); // ficou devendo
  await passaTempo();
  const app = montaApp({ store: antes.store, nuvem });
  let n = 0;
  const preso = prende(app, (u, i) => i.method === "POST" && u.includes("/rest/v1/collections") && !n++);
  await app.espera();
  assert.equal(preso.length, 1, "o envio do boot está no ar");
  adiciona(app, "base1-4");
  await sai(app);
  await preso.solta();
  assert.ok(!app.store[SESSAO], "saiu");
  assert.deepEqual(cartasNaNuvem(app), ["base1-1", "base1-2", "base1-4"]);
});

test("a renovação do token que responde depois de sair não traz a sessão de volta", async () => {
  const app = await aparelho([linha("base1-1")]);
  const s = JSON.parse(app.store[SESSAO]);
  s.ts = Date.now() - 55 * 60000;
  app.store[SESSAO] = JSON.stringify(s);
  const vence = relogio(app), preso = prende(app, (u) => u.includes("/auth/v1/token"));
  prende(app, logout);
  await sai(app);
  assert.equal(preso.length, 1);
  await vence(15000);
  app.naSaida("sai");
  await app.espera();
  await preso.solta();
  assert.ok(!app.store[SESSAO]);
});

test("depois de decidir sair, a janela não finge que dá pra ficar", async () => {
  const app = await aparelho([linha("base1-1")]);
  let solta;
  app.sandbox.TCGShared.pushWishlist.disable = () => new Promise((r) => { solta = r; });
  await sai(app);
  assert.doesNotMatch(app.saidas[0].innerHTML, /ts-close/);
  solta();
  await app.espera();
  assert.ok(!app.store[SESSAO]);
});

test("a sessão já tinha caído: 'Sair' tira as cartas da tela do mesmo jeito", async () => {
  const nuvem = [linha("base1-1")];
  const app = await aparelho(nuvem);
  delete app.store[SESSAO];
  await sai(app);
  assert.equal(app.reloads.length, 1);
  assert.deepEqual(cartasNoAparelho(app), []);
  assert.ok(guardadas(app).length, "sem sessão não dá pra conferir: guarda");
});

test("sair com a pergunta 'juntar?' sem resposta não dá as cartas de um pro outro", async () => {
  const X = "u-xis", nuvemX = [linha("base1-10")], nuvemU = [linha("base1-1")];
  const p = await abre({ seed: comSessao({}, X), nuvem: nuvemX, uid: X });
  const deX = await abre({ store: p.store, nuvem: nuvemX, uid: X });
  deX.rede.cai = true;
  adiciona(deX, "base1-50"); // edição de X que ainda não subiu
  Object.assign(deX.store, comSessao({}, UID));
  const app = await abre({ store: deX.store, nuvem: nuvemU });
  assert.equal(app.perguntas.length, 1);
  await sai(app);
  assert.ok(!app.store[SESSAO]);
  assert.equal(dono(app), X);
  await entra(app, nuvemU, false);
  assert.deepEqual(Object.keys(dadosNaNuvem(nuvemU).collection), ["base1-1"]);
  await passaTempo();
  const voltaX = await abre({ hash: LOGIN, store: app.store, nuvem: nuvemX, uid: X });
  if (voltaX.perguntas.length) { voltaX.responde(false); await voltaX.espera(); }
  assert.deepEqual(cartasNaNuvem(voltaX), ["base1-10", "base1-50"]);
});

test("aba que ainda estava carregando quando a outra saiu não põe as cartas de volta", async () => {
  const nuvem = [linha("base1-1")];
  const a = await aparelho(nuvem);
  outroAparelho(nuvem, "base1-1", "base1-3");
  const b = montaApp({ store: a.store, nuvem }), preso = prende(b, baixaJogo);
  ligaAbas(a, b);
  await b.espera();
  assert.equal(preso.length, 1);
  await sai(a);
  await preso.solta();
  assert.deepEqual(cartasNoAparelho(a), []);
  assert.equal(dono(a), "visitante");
});

test("aba congelada, que não ouviu a outra sair, confere ao voltar pra tela", async () => {
  const nuvem = [linha("base1-1")];
  const a = await aparelho(nuvem), b = await abre({ store: a.store, nuvem });
  b.t.createCollectionStore("pokemon");
  await sai(a);
  b.dispara("visibilitychange");
  assert.equal(b.reloads.length, 1);
  adiciona(b, "base1-9");
  assert.deepEqual(cartasNoAparelho(b), []);
});

test("'manter separadas' vale também pra aba sem conta que ficou aberta", async () => {
  const nuvem = [linha("base1-1")];
  const saiu = await aparelho(nuvem);
  await sai(saiu);
  const velha = await abre({ store: saiu.store, nuvem });
  adiciona(velha, "base1-99");
  await passaTempo();
  const login = montaApp({ hash: LOGIN, store: saiu.store, nuvem });
  ligaAbas(velha, login);
  await login.espera();
  login.responde(false);
  await login.espera();
  adiciona(velha, "base1-97");
  await passaTempo();
  assert.deepEqual(cartasNaNuvem(await abre({ store: saiu.store, nuvem })), ["base1-1"]);
  assert.equal(velha.reloads.length, 1);
});

test("aba que não pode recarregar (foto no Centering Tool) avisa que não está salvando", async () => {
  const nuvem = [linha("base1-1")];
  const a = await aparelho(nuvem), b = await abre({ store: a.store, nuvem });
  b.sandbox.document.documentElement.setAttribute("data-ocupado", "");
  ligaAbas(a, b);
  await sai(a);
  assert.equal(b.reloads.length, 0);
  const avisos = [], poe = b.sandbox.document.body.appendChild;
  b.sandbox.document.body.appendChild = (el) => { avisos.push(el.textContent || el.innerHTML || ""); return poe(el); };
  adiciona(b, "base1-9");
  assert.ok(avisos.some((x) => x.includes("aba.velha")), JSON.stringify(avisos));
  assert.deepEqual(cartasNoAparelho(b), []);
});

test("aparelho sem espaço: guardar é tudo ou nada, e a edição não se perde", async () => {
  const nuvem = [linha("base1-1")];
  const app = await aparelho(nuvem);
  adiciona(app, "base1-4");
  app.rede.cai = true;
  // Em produção a sessão é um cookie: sair não abre espaço no localStorage.
  app.sandbox.TCGShared.pushWishlist.disable = async () => { const s = app.store[SESSAO]; enche(app, 40 - SESSAO.length - s.length); };
  await sai(app);
  app.naSaida("sai");
  await app.espera();
  assert.ok(!app.store[SESSAO]);
  assert.deepEqual(guardadas(app), [], "não coube: nada fica pela metade");
  assert.deepEqual(cartasNoAparelho(app), ["base1-1", "base1-4"]);
  assert.equal(dono(app), UID, "seguem sendo da conta");
  await passaTempo();
  const volta = await abre({ hash: LOGIN, store: app.store, nuvem });
  assert.deepEqual(cartasNaNuvem(volta), ["base1-1", "base1-4"]);
});

test("cartas do www que chegam com a página já fechada não contam como juntadas", async () => {
  const app = await aparelho([linha("base1-1")]);
  let quadro;
  const cria = app.sandbox.document.createElement;
  app.sandbox.document.createElement = (nome) => { const el = cria(nome); if (nome === "iframe") quadro = el; return el; };
  vm.runInContext(src("junta-www.js"), app.sandbox);
  prende(app, logout);
  await sai(app);
  assert.equal(app.reloads.length, 0);
  app.dispara("message", { origin: "http://www.localhost", source: quadro.contentWindow, data: { sleevuPonte: { [COLECAO]: JSON.stringify(carta("base1-77")) }, fotos: [] } });
  await app.espera();
  assert.ok(!app.store["sleevu-www-v1"], "tenta de novo na próxima sessão");
});
