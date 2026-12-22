// Sync com a nuvem falhando não pode apagar dado (2026-10-08).
//
// Três buracos travados aqui, todos no boot do initAuth (src/shared.js):
//  1. LOGIN cujo pull falhava (5xx, 429, rede trocando de Wi-Fi pra 4G) subia
//     mesmo assim o snapshot de cada jogo deste aparelho. O upsert troca o
//     `data` inteiro da linha: num celular novo, a coleção VAZIA ia por cima da
//     nuvem. Agora não sobe nada e todos os jogos ficam devendo.
//  2. Boot de SESSÃO com pull falho ligava o laço com `lastPushedByGame`
//     vazio: o 1º push subia o local de todos os jogos sem o merge. Agora a
//     página não sobe nada; o que for editado vira pendência na saída.
//  3. Edição que não teve push confirmado antes de a pessoa sair (keepalive
//     recusado acima de 64 KB, página fechada) ficava só no aparelho: o boot
//     seguinte carimbava o local como "já enviado". Agora a saída grava a
//     pendência e o próximo boot com pull bom sobe o jogo.
// O shared.js roda inteiro num sandbox com um Supabase falso no fetch.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { montaApp, comSessao, PENDENCIA, SESSAO, UID } from "./lib/app-sync.mjs";

const UMA_CARTA = JSON.stringify({ "base1-4": { Normal: { NM: 1 } } });

test("login com o pull FALHANDO não sobe nada e deixa todos os jogos devendo", async () => {
  const app = montaApp({ hash: "#access_token=t1&refresh_token=r1", pullOk: false, seed: { "tcg-collector-profile-v1": JSON.stringify({ handle: "teste" }) } });
  await app.espera();
  assert.equal(app.pushes.length, 0, "com o pull falho o login subiu o snapshot local por cima da nuvem");
  const p = app.pendencia();
  assert.ok(p && p.u === UID, "a pendência do login tem de ficar gravada com o dono");
  assert.deepEqual([...p.g].sort(), [...app.t.GAME_SLUGS].sort());
});

// Linha só pra jogo com dado (2026-10-08): o login subia os 22 jogos, cada
// linha com uma cópia das chaves globais, e todo pull baixava as 22.
test("login com o pull bom sobe só os jogos com dado e os que já têm linha, sem pendência", async () => {
  const app = montaApp({
    hash: "#access_token=t1&refresh_token=r1",
    linhas: [{ game: "lorcana", data: {} }],
    seed: {
      "tcg-collector-profile-v1": JSON.stringify({ handle: "teste" }),
      "tcg-collector-pokemon-collection-v3": UMA_CARTA,
      "tcg-collector-magic-wishlist-v1": JSON.stringify({ "mtg-lea-1": ["Normal"] })
    }
  });
  await app.espera();
  assert.equal(app.pushes.length, 1);
  assert.deepEqual(app.pushes[0].corpo.map((l) => l.game).sort(), ["lorcana", "magic", "pokemon"], "Pokémon e Magic têm dado; Lorcana já tinha linha");
  assert.equal(app.pendencia(), null);
});

test("login de conta nova sem dado nenhum sobe no máximo UMA linha", async () => {
  const app = montaApp({ hash: "#access_token=t1&refresh_token=r1", linhas: [], seed: { "tcg-collector-profile-v1": JSON.stringify({ handle: "teste" }) } });
  await app.espera();
  assert.ok(app.pushes.length <= 1);
  if (app.pushes.length) assert.ok(app.pushes[0].corpo.length <= 1, `subiu ${app.pushes[0].corpo.length} linhas`);
});

test("sessão com o pull FALHANDO não sobe nada; o que for editado vira pendência na saída", async () => {
  const app = montaApp({ seed: comSessao(), pullOk: false });
  await app.espera();
  app.t.createCollectionStore("pokemon").add("base1-4", "Normal", "NM", 1);
  app.t.flushWrites();
  app.dispara("pagehide");
  await app.espera();
  assert.equal(app.pushes.length, 0, "pull falho: nenhum push sem merge");
  const p = app.pendencia();
  assert.ok(p && p.g.includes("pokemon"), `a edição do Pokémon tinha de ficar devendo: ${JSON.stringify(p)}`);
});

test("boot com pull bom sobe o que ficou devendo e limpa a pendência", async () => {
  const app = montaApp({
    seed: comSessao({ "tcg-collector-pokemon-collection-v3": UMA_CARTA, [PENDENCIA]: JSON.stringify({ u: UID, g: ["pokemon"] }) }),
    linhas: []
  });
  await app.espera();
  assert.equal(app.pushes.length, 1, "o jogo devendo tinha de subir no boot");
  const linha = app.pushes[0].corpo.find((l) => l.game === "pokemon");
  assert.ok(linha && linha.data.collection && linha.data.collection["base1-4"], "a carta que só existia no aparelho tinha de ir pra nuvem");
  assert.equal(app.pendencia(), null);
});

test("pendência de OUTRA conta não sobe", async () => {
  const app = montaApp({
    seed: comSessao({ "tcg-collector-pokemon-collection-v3": UMA_CARTA, [PENDENCIA]: JSON.stringify({ u: "outra-conta", g: ["pokemon"] }) }),
    linhas: []
  });
  await app.espera();
  assert.equal(app.pushes.length, 0);
});

test("push do boot que falha mantém o jogo devendo", async () => {
  const app = montaApp({
    seed: comSessao({ "tcg-collector-pokemon-collection-v3": UMA_CARTA, [PENDENCIA]: JSON.stringify({ u: UID, g: ["pokemon"] }) }),
    linhas: [], pushOk: false
  });
  await app.espera();
  assert.ok(app.pushes.length >= 1);
  assert.deepEqual(app.pendencia(), { u: UID, g: ["pokemon"] });
});

test("saída sem nada editado não varre nem sobe; com edição, grava a pendência antes de enviar", async () => {
  const app = montaApp({ seed: comSessao(), linhas: [] });
  await app.espera();
  const antes = app.pushes.length;
  app.dispara("pagehide");
  await app.espera();
  assert.equal(app.pushes.length, antes, "saída sem edição não pode subir nada");
  app.dispara("pageshow"); // a página voltou (bfcache): pode sair de novo
  app.t.createCollectionStore("pokemon").add("base1-4", "Normal", "NM", 1);
  app.t.flushWrites();
  app.sandbox.document.visibilityState = "hidden";
  app.dispara("visibilitychange");
  app.dispara("pagehide"); // os dois juntos, como na navegação: UM push só
  await app.espera();
  assert.equal(app.pushes.length, antes + 1, "um push por saída");
  // O push confirmou: a pendência gravada antes do envio foi limpa.
  assert.equal(app.pendencia(), null);
});

test("keepalive só com corpo que cabe nos 64 KB do Fetch", () => {
  const { t } = montaApp({});
  assert.equal(t.comKeepalive(true, "x".repeat(1000)), true);
  assert.equal(t.comKeepalive(true, "x".repeat(30000)), false, "corpo grande com keepalive é recusado pelo navegador na hora");
  assert.equal(t.comKeepalive(false, "x"), false);
});

// ── Sync leve (2026-10-08) ──────────────────────────────────────────────────
// O boot de TODA página logada renovava o token e baixava as linhas inteiras
// de todos os jogos, mudasse algo ou não. Agora pede as versões (updated_at) e
// desce só a linha que mudou desde o que este aparelho viu.
const VISTO = "tcg-sync-visto-v1";
const DUAS_LINHAS = () => [
  { game: "pokemon", data: { collection: JSON.parse(UMA_CARTA) }, updated_at: "2026-10-08T10:00:00.000+00:00" },
  { game: "magic", data: { wishlist: { "mtg-lea-1": ["Normal"] } }, updated_at: "2026-10-08T11:00:00.000+00:00" }
];
const dados = (gets) => gets.filter((u) => !u.includes("select=game,updated_at"));

test("1º boot depois da troca: pede as versões, baixa as linhas e guarda o que viu", async () => {
  const app = montaApp({ seed: comSessao(), linhas: DUAS_LINHAS() });
  await app.espera();
  assert.ok(app.gets[0].includes("select=game,updated_at"), "primeiro as versões");
  assert.equal(dados(app.gets).length, 1);
  assert.match(dados(app.gets)[0], /game=in\.\((pokemon,magic|magic,pokemon)\)/, "só as linhas que existem");
  // As duas linhas trouxeram novidade pro aparelho (vazio) e subiram de volta
  // mescladas: o que fica visto é a versão que o push gravou na nuvem.
  const visto = JSON.parse(app.ls.getItem(VISTO));
  assert.equal(visto.u, UID);
  for (const g of ["pokemon", "magic"]) {
    assert.equal(visto.g[g], Date.parse(app.nuvem.find((l) => l.game === g).updated_at), `${g}: a versão da nuvem depois do boot`);
  }
});

test("linha baixada que não muda nada no aparelho conta como vista pela versão dela", async () => {
  const app = montaApp({ seed: comSessao({ "tcg-collector-pokemon-collection-v3": UMA_CARTA }), linhas: [{ game: "pokemon", data: { collection: JSON.parse(UMA_CARTA) }, updated_at: "2026-10-08T10:00:00.000+00:00" }] });
  await app.espera();
  assert.equal(app.pushes.length, 0);
  assert.equal(JSON.parse(app.ls.getItem(VISTO)).g.pokemon, Date.parse("2026-10-08T10:00:00.000+00:00"));
});

test("boot com nada mudado na nuvem: só as versões, nenhuma linha inteira, nenhum push", async () => {
  const primeiro = montaApp({ seed: comSessao(), linhas: DUAS_LINHAS() });
  await primeiro.espera();
  const app = montaApp({ seed: { ...primeiro.store }, linhas: primeiro.nuvem });
  await app.espera();
  assert.equal(app.gets.length, 1, `pediu ${JSON.stringify(app.gets)}`);
  assert.equal(app.pushes.length, 0);
  assert.equal(app.tokens.length, 0, "token com menos de 50 min não é renovado");
});

test("linha que mudou em OUTRO aparelho: desce só ela", async () => {
  const primeiro = montaApp({ seed: comSessao(), linhas: DUAS_LINHAS() });
  await primeiro.espera();
  const nuvem = primeiro.nuvem.map((l) => (l.game === "magic" ? { ...l, data: { wishlist: { "mtg-lea-1": ["Normal"], "mtg-lea-2": ["Normal"] } }, updated_at: "2026-10-08T12:00:00.000+00:00" } : l));
  const app = montaApp({ seed: { ...primeiro.store }, linhas: nuvem });
  await app.espera();
  assert.equal(dados(app.gets).length, 1);
  assert.match(dados(app.gets)[0], /game=in\.\(magic\)/);
  assert.ok(JSON.parse(app.ls.getItem("tcg-collector-magic-wishlist-v1"))["mtg-lea-2"], "a novidade da outra máquina chegou");
});

// O 1º boot de um aparelho vazio traz novidade e RECARREGA a página (sem
// ligar o laço); quem edita e sai é a página seguinte, que abre sem novidade.
async function aparelhoEmDia(linhas) {
  const primeiro = montaApp({ seed: comSessao(), linhas });
  await primeiro.espera();
  const app = montaApp({ seed: { ...primeiro.store }, linhas: primeiro.nuvem });
  await app.espera();
  assert.equal(app.reloads.length, 0, "a 2ª página abre sem novidade");
  assert.equal(app.intervalos.length, 1, "e com o laço de sync ligado");
  return app;
}
const sai = async (app) => { app.sandbox.document.visibilityState = "hidden"; app.dispara("visibilitychange"); await app.espera(); };

test("o push confirmado guarda a versão que gravou: o boot seguinte não baixa a própria edição", async () => {
  const app = await aparelhoEmDia(DUAS_LINHAS());
  app.t.createCollectionStore("pokemon").add("base1-2", "Normal", "NM", 1);
  app.t.flushWrites();
  await sai(app);
  assert.equal(app.pushes.length, 1, "a edição subiu na saída");
  const seguinte = montaApp({ seed: { ...app.store }, linhas: app.nuvem });
  await seguinte.espera();
  assert.equal(dados(seguinte.gets).length, 0, `baixou de novo o que acabou de subir: ${JSON.stringify(seguinte.gets)}`);
});

test("edição numa chave GLOBAL sobe só as linhas que existem, não os 22 jogos", async () => {
  const app = await aparelhoEmDia(DUAS_LINHAS());
  // Um binder novo (chave global: muda o snapshot dos 22 jogos) e uma carta,
  // que é o que acorda o laço (a escrita direta do binder não passa pelo
  // scheduleWrite).
  app.ls.setItem("tcg-collector-binders-all-v1", JSON.stringify({ binders: [{ id: "b1", name: "x", slots: [] }] }));
  app.t.createCollectionStore("pokemon").add("base1-3", "Normal", "NM", 1);
  app.t.flushWrites();
  await sai(app);
  const subiram = app.pushes.flatMap((p) => [].concat(p.corpo).map((l) => l.game)).sort();
  assert.deepEqual(subiram, ["magic", "pokemon"], "as duas linhas que existem levam o binder; os outros 20 jogos não ganham linha");
});

test("token velho (> 50 min) renova antes do pull; token recusado (401) renova e tenta de novo", async () => {
  const velho = montaApp({ seed: comSessao({ [SESSAO]: JSON.stringify({ access_token: "t1", refresh_token: "r1", user: { id: UID, email: "a@b.c" }, ts: Date.now() - 3600e3 }) }), linhas: DUAS_LINHAS() });
  await velho.espera();
  assert.equal(velho.tokens.length, 1);
  const recusado = montaApp({ seed: comSessao(), linhas: DUAS_LINHAS(), marcas401: 1 });
  await recusado.espera();
  assert.equal(recusado.tokens.length, 1, "o 401 renovou o token");
  assert.equal(recusado.gets.filter((u) => u.includes("select=game,updated_at")).length, 2, "e pediu as versões de novo");
  assert.ok(recusado.ls.getItem(VISTO), "o boot seguiu até o fim");
});

test("renovação com a nuvem soluçando (5xx/429) não desloga; 400/401 desloga", async () => {
  const velhaSessao = () => comSessao({ [SESSAO]: JSON.stringify({ access_token: "t1", refresh_token: "r1", user: { id: UID, email: "a@b.c" }, ts: Date.now() - 3600e3 }) });
  for (const status of [503, 429]) {
    const app = montaApp({ seed: velhaSessao(), linhas: [], tokenStatus: status });
    await app.espera();
    assert.ok(app.ls.getItem(SESSAO), `HTTP ${status} na renovação deslogou`);
  }
  for (const status of [400, 401]) {
    const app = montaApp({ seed: velhaSessao(), linhas: [], tokenStatus: status });
    await app.espera();
    assert.equal(app.ls.getItem(SESSAO), null, `HTTP ${status} na renovação tinha de deslogar`);
  }
});

// Cota cheia (iPhone perto do teto): o mesclado não cabe no aparelho. Desde que
// o writeSnapshot deixou de lançar (pra pílula "Carregando" não ficar presa),
// o boot seguia: recarregava a página — e o boot seguinte mesclava e de novo
// não gravava, em laço — e ligava o laço de sync, que subiria o local VELHO por
// cima da nuvem.
test("linha que não coube no aparelho (cota cheia): sobe o mesclado, não recarrega, não liga o laço, não conta como vista", async () => {
  const grande = { game: "pokemon", data: { collection: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`base1-${i + 1}`, { Normal: { NM: 1 } }])) } };
  const app = montaApp({ seed: comSessao(), linhas: [grande], cota: 200 });
  await app.espera();
  const visto = JSON.parse(app.ls.getItem(VISTO) || "null");
  assert.ok(!visto || visto.g.pokemon === undefined, "o próximo boot tem de baixar a linha e tentar gravar de novo");
  assert.equal(app.reloads.length, 0, "recarregar aqui entra em laço");
  assert.equal(app.intervalos.length, 0, "o laço de sync subiria o local velho por cima da nuvem");
  const subiu = app.pushes.flatMap((p) => [].concat(p.corpo)).find((l) => l.game === "pokemon");
  assert.ok(subiu && Object.keys(subiu.data.collection).length === 50, "o mesclado (em memória) sobe inteiro");
});
