// Conector de IA (2026-12-23, docs/CONECTOR-IA.md). O que se trava:
//   - a chave só vai pro endereço que a própria IA registrou, e a tela de
//     permissão mostra pra onde ela vai;
//   - nada responde sem chave, e o conector fala as duas gerações do MCP;
//   - a IA mexe nas Pastas da conta que ligou e, só com a permissão separada
//     de cada coisa, na coleção e em quanto a pessoa pagou: em mais nada, e
//     nunca no que é dos outros;
//   - as migrações não abrem tabela nem função interna.
// Sem rede: o banco e o D1 são de mentira. O ensaio das migrações num Postgres
// de verdade está descrito no README delas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import * as oauth from "../functions/_lib/ia-oauth.js";
import * as mcp from "../functions/mcp.js";
import { executa, lista } from "../functions/_lib/ia-ferramentas.js";
import { onRequestGet as fichaDoCliente } from "../functions/oauth/client.js";
import { onRequestPost as tiraChave } from "../functions/oauth/token.js";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");
const CHAVE = `slv_a_${"0".repeat(64)}`;

// Troca o fetch global durante `faz`. `banco` responde as RPCs por nome.
async function com(banco, faz) {
  const real = globalThis.fetch, pedidos = [];
  globalThis.fetch = async (url, opcoes = {}) => {
    const nome = (/\/rest\/v1\/rpc\/(\w+)$/.exec(String(url)) || [])[1];
    const corpo = opcoes.body ? JSON.parse(opcoes.body) : null;
    pedidos.push({ url: String(url), nome, corpo, cabecalhos: opcoes.headers || {} });
    const r = nome ? banco[nome] : banco.web;
    if (!r) throw new Error(`pedido inesperado: ${url}`);
    const v = typeof r === "function" ? r(corpo, String(url)) : r;
    return v instanceof Response ? v : new Response(JSON.stringify(v), { status: 200 });
  };
  try { return { r: await faz(), pedidos }; } finally { globalThis.fetch = real; }
}

// ── Pra onde a chave pode ir ────────────────────────────────────────────────
test("a chave só volta por https, pro próprio computador ou pra um programa da lista", () => {
  assert.deepEqual(oauth.destinoDe("https://claude.ai/api/mcp/auth_callback"), { destino: "claude.ai", conhecido: "Claude", local: false });
  assert.deepEqual(oauth.destinoDe("https://claude.ai.mal.example/x"), { destino: "claude.ai.mal.example", conhecido: null, local: false });
  assert.equal(oauth.destinoDe("http://127.0.0.1:4000/callback").local, true);
  for (const ruim of ["http://claude.ai/cb", "javascript:alert(1)", "data:text/html,x", "https://claude.ai@mal.example/cb", "https://x.example/cb#a", "myapp://cb", "", null]) {
    assert.equal(oauth.destinoDe(ruim), null, String(ruim));
  }
});

test("o endereço de volta é o registrado, letra por letra; só no computador da pessoa a porta muda", () => {
  const reg = ["https://ia.example/cb", "http://localhost/callback"];
  assert.ok(oauth.voltaRegistrada("https://ia.example/cb", reg));
  assert.ok(oauth.voltaRegistrada("http://localhost:51234/callback", reg));
  for (const ruim of ["https://ia.example/cb/", "https://ia.example/cb?x=1", "https://ia.example:8443/cb", "http://localhost:51234/outro", "http://127.0.0.1:51234/callback"]) {
    assert.equal(oauth.voltaRegistrada(ruim, reg), false, ruim);
  }
});

test("registro na hora: o client_id guarda o que a IA disse, sem tabela", async () => {
  const r = oauth.registra({ client_name: "Minha\nIA", redirect_uris: ["http://127.0.0.1/cb"] });
  assert.equal(r.client_name, "Minha IA");
  assert.deepEqual(await oauth.cliente(r.client_id, "sleevu.app"), { nome: "Minha IA", voltas: ["http://127.0.0.1/cb"] });
  assert.equal(oauth.registra({ redirect_uris: ["javascript:alert(1)"] }).error, "invalid_redirect_uri");
  assert.equal(oauth.registra({}).error, "invalid_redirect_uri");
  assert.equal(await oauth.cliente("slv1.lixo", "sleevu.app"), null);
});

test("a borda só busca documento de IA em domínio público", () => {
  assert.ok(oauth.enderecoDeDocumento("https://ia.example.com/client.json", "sleevu.app"));
  for (const ruim of ["http://ia.example.com/c.json", "https://127.0.0.1/c.json", "https://[::1]/c.json", "https://localhost/c.json", "https://banco.internal/c.json",
    "https://sleevu.app/c.json", "https://ia.example.com:8443/c.json", "https://ia.example.com/"]) {
    assert.equal(oauth.enderecoDeDocumento(ruim, "sleevu.app"), null, ruim);
  }
});

test("documento de identidade: tem que dizer que é ele mesmo; sem leitura, vale a cópia das conhecidas", async () => {
  const id = "https://ia.example.com/client.json", voltas = ["https://ia.example.com/cb"];
  const doc = (d) => com({ web: () => new Response(JSON.stringify(d)) }, () => oauth.cliente(id, "sleevu.app"));
  assert.deepEqual((await doc({ client_id: id, client_name: "IA", redirect_uris: voltas })).r, { nome: "IA", voltas });
  assert.equal((await doc({ client_id: "https://outra.example.com/c.json", redirect_uris: voltas })).r, null);
  // O chatgpt.com devolve 403 a pedido que sai da Cloudflare.
  const barrado = { web: () => new Response("", { status: 403 }) };
  assert.equal((await com(barrado, () => oauth.cliente("https://chatgpt.com/oauth/client.json", "sleevu.app"))).r.nome, "ChatGPT");
  assert.equal((await com(barrado, () => oauth.cliente(id, "sleevu.app"))).r, null);
});

test("a ficha da tela de permissão recusa volta que não é daquela IA", async () => {
  const { client_id } = oauth.registra({ client_name: "Claude", redirect_uris: ["https://mal.example/cb"] });
  const ficha = async (redirect_uri) => {
    const r = await fichaDoCliente({ request: new Request(`https://sleevu.app/oauth/client?${new URLSearchParams({ client_id, redirect_uri })}`) });
    return { status: r.status, corpo: await r.json() };
  };
  const boa = await ficha("https://mal.example/cb");
  // Dizer que se chama Claude não faz ninguém virar conhecido: vale o endereço.
  assert.equal(boa.corpo.conhecido, false);
  assert.equal(boa.corpo.destino, "mal.example");
  assert.deepEqual(await ficha("https://claude.ai/api/mcp/auth_callback"), { status: 400, corpo: { erro: "volta" } });
});

test("a troca do código leva o PKCE e o endereço pro banco, que é quem confere", async () => {
  const id = oauth.registra({ redirect_uris: ["https://ia.example/cb"] }).client_id;
  const pede = (campos) => tiraChave({ request: new Request("https://sleevu.app/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(campos) }) });
  const campos = { grant_type: "authorization_code", code: `slv_c_${"a".repeat(64)}`, code_verifier: "v".repeat(43), client_id: id, redirect_uri: "https://ia.example/cb" };
  const { r, pedidos } = await com({ ia_troca: () => null }, () => pede(campos));
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, "invalid_grant");
  assert.deepEqual(pedidos[0].corpo, { p_codigo: campos.code, p_verificador: campos.code_verifier, p_cliente: id, p_volta: campos.redirect_uri });
  assert.equal((await com({}, () => pede({ grant_type: "password" }))).r.status, 400);
  // A resposta diz o que a pessoa permitiu, e não o que a IA pediu.
  const par = { acesso: CHAVE, renova: `slv_r_${"0".repeat(64)}`, dura: 3600 };
  for (const [colecao, custo, escopo] of [[undefined, undefined, oauth.ESCOPO], [false, false, oauth.ESCOPO], [true, true, oauth.ESCOPOS],
    [true, undefined, `${oauth.ESCOPO} collection:write`], [false, true, `${oauth.ESCOPO} costs:write`]]) {
    const ok = await com({ ia_troca: () => ({ ...par, colecao, custo }) }, () => pede(campos));
    assert.equal((await ok.r.json()).scope, escopo);
  }
  assert.doesNotMatch(oauth.ESCOPO, /collection:write|costs/);
});

// ── O protocolo ─────────────────────────────────────────────────────────────
const manda = (corpo, cabecalhos = {}, chave = CHAVE) => mcp.onRequestPost({
  env: {},
  request: new Request("https://sleevu.app/mcp", { method: "POST", headers: { "Content-Type": "application/json", ...(chave ? { Authorization: `Bearer ${chave}` } : {}), ...cabecalhos }, body: JSON.stringify(corpo) })
});
const ENTROU = { ia_confere: { ok: true } };
const META = "io.modelcontextprotocol/protocolVersion";

test("sem chave, com chave torta ou com chave morta: 401 dizendo onde entrar", async () => {
  for (const chave of [null, "eyJhbGciOi.qualquer.jwt"]) {
    const { r, pedidos } = await com({}, () => manda({ jsonrpc: "2.0", id: 1, method: "tools/list" }, {}, chave));
    assert.equal(r.status, 401);
    assert.match(r.headers.get("WWW-Authenticate"), /resource_metadata="https:\/\/sleevu\.app\/\.well-known\/oauth-protected-resource\/mcp"/);
    assert.equal(pedidos.length, 0, "nem chega ao banco");
  }
  const { r } = await com({ ia_confere: { erro: "chave" } }, () => manda({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
  assert.equal(r.status, 401);
  assert.match(r.headers.get("WWW-Authenticate"), /error="invalid_token"/);
});

test("fala as duas gerações do MCP", async () => {
  const antiga = await com(ENTROU, () => manda({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {} } }));
  assert.equal((await antiga.r.json()).result.protocolVersion, "2025-06-18");
  const pedido = { jsonrpc: "2.0", id: 2, method: "tools/list", params: { _meta: { [META]: "2026-07-28" } } };
  const nova = await com(ENTROU, () => manda(pedido, { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/list" }));
  const r = (await nova.r.json()).result;
  assert.equal(r.resultType, "complete");
  assert.equal(r.tools.length, lista().length);
  // Cabeçalho que discorda do corpo e versão desconhecida são recusados.
  assert.equal((await com(ENTROU, () => manda(pedido, { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/call" }))).r.status, 400);
  assert.equal((await com(ENTROU, () => manda({ jsonrpc: "2.0", id: 3, method: "tools/list" }, { "MCP-Protocol-Version": "1999-01-01" }))).r.status, 400);
});

test("no navegador, /mcp leva à explicação; sem fluxo aberto, 405", async () => {
  const abre = (accept) => mcp.onRequestGet({ request: new Request("https://sleevu.app/mcp", { headers: { Accept: accept } }) });
  const r = abre("text/html,application/xhtml+xml");
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("Location"), "https://sleevu.app/connect-ai");
  assert.equal(abre("text/event-stream").status, 405);
});

test("banco fora ou migração por aplicar: 503, sem o texto do erro do banco", async () => {
  const { r } = await com({ ia_confere: () => new Response('{"message":"function ia_confere does not exist"}', { status: 404 }) }, () => manda({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
  assert.equal(r.status, 503);
  assert.doesNotMatch(await r.text(), /ia_confere/);
});

// ── As ferramentas ──────────────────────────────────────────────────────────
const CATALOGO = {
  "base1-4": { id: "base1-4", name: "Charizard", set_name: "Base Set", number: "4", rarity: "Rare Holo", artist: "Mitsuhiro Arita", language: "en", variants: '["Holofoil"]', released: "1999-01-09" },
  "base1-58": { id: "base1-58", name: "Pikachu", set_name: "Base Set", number: "58", rarity: "Common", artist: "Mitsuhiro Arita", language: "en", variants: '["Normal"]', released: "1999-01-09" },
  "base4-4": { id: "base4-4", name: "Charizard", set_name: "Base Set 2", number: "4", rarity: "Rare Holo", artist: "Mitsuhiro Arita", language: "en", variants: '["Holofoil"]', released: "2000-02-24" },
  "base2-1": { id: "base2-1", name: "Clefable", set_name: "Jungle", number: "1", rarity: "Rare Holo", artist: "Mitsuhiro Arita", language: "en", variants: '["Holofoil","Normal"]', released: "1999-06-16" }
};
const DB = { prepare: () => ({ bind: (...p) => ({ all: async () => ({ results: Object.values(CATALOGO).filter((c) => JSON.stringify(p).includes(`${c.id}\\"`) || JSON.stringify(p).includes(`"${c.id}"`)) }) }) }) };
const COLECAO = { pokemon: { "base1-4": { Holofoil: { NM: 1, SP: 2 } }, "base1-58": { Normal: { NM: 4 } }, "base4-4": { Holofoil: { NM: 1 } } } };
// O da base2-1 ficou de uma carta que a pessoa não tem mais.
const CUSTOS = { "base1-4|Holofoil": { v: 80, cur: "BRL" }, "base2-1|Normal": { v: 5, cur: "USD" } };
const pasta = (id, game, entries, mais = {}) => ({ id, name: id, color: "#3b6fe0", game, linked: false, entries, createdAt: 1, updatedAt: 7, ...mais });
const conta = (pastas, grava = { ok: true, mudanca: 9 }) => ({
  ia_confere: { ok: true }, ia_pastas: { pastas }, ia_colecao: { muda: true, custo: true, jogos: COLECAO }, ia_custos: { custos: CUSTOS },
  ia_grava_pastas: grava, ia_grava_colecao: grava, ia_grava_custos: grava
});
const usa = (pastas, nome, args, grava) => com(conta(pastas, grava), () => executa({ env: { DB }, chave: CHAVE, origem: "https://sleevu.app" }, nome, args));
const gravou = (pedidos) => pedidos.filter((p) => p.nome === "ia_grava_pastas").map((p) => p.corpo);

test("as ferramentas são de pastas, coleção, custo e leitura: nenhuma muda venda, desejo, perfil ou conta", () => {
  const nomes = lista().map((f) => f.name);
  assert.deepEqual(nomes.filter((n) => !lista().find((f) => f.name === n).annotations.readOnlyHint).sort(),
    ["add_to_collection", "add_to_folder", "change_copies", "create_folder", "delete_folder", "move_cards", "remove_from_collection", "remove_from_folder", "set_costs", "set_quantity", "undo_change", "update_folder"]);
  // Todo pedido ao banco é uma função ia_*, com a chave da pessoa e mais nada.
  const fonte = ler("functions/_lib/ia-ferramentas.js");
  for (const [, f] of fonte.matchAll(/rpc\("(\w+)"/g)) assert.match(f, /^ia_/, f);
  assert.doesNotMatch(fonte, /user_id|p_uid|handle/, "ferramenta nenhuma escolhe de quem é a conta");
  for (const f of lista()) assert.equal(f.inputSchema.additionalProperties, false, f.name);
});

test("criar pasta com as cartas de um set: nome exato, uma entrada por versão", async () => {
  const { r, pedidos } = await usa([], "create_folder", { name: "Base", game: "pokemon", from_collection: { set: "base set" } });
  assert.equal(r.added, 2, "o Base Set 2 não entra");
  const [g] = gravou(pedidos);
  assert.equal(g.p_chave, CHAVE);
  assert.deepEqual(g.p_mudancas[0].entradas.map((e) => [e.id, e.v, e.c]), [["base1-4", "Holofoil", "NM"], ["base1-58", "Normal", "NM"]]);
  assert.equal(r.change_id, 9);
});

test("pasta vinculada só recebe carta que a pessoa tem", async () => {
  const p = pasta("ls_v", "pokemon", [], { linked: true });
  const { r, pedidos } = await usa([p], "add_to_folder", { folder_id: "ls_v", cards: [{ card_id: "base1-4" }, { card_id: "base2-1" }, { card_id: "nao-existe" }] });
  assert.equal(r.added, 1);
  assert.deepEqual(r.skipped.map((s) => s.card_id), ["base2-1", "nao-existe"]);
  assert.deepEqual(gravou(pedidos)[0].p_base, { ls_v: 7 }, "diz ao banco qual versão da pasta leu");
});

test("mover é um passo só, e repetir o que já está feito não grava", async () => {
  const e = { id: "base1-4", v: "Holofoil", q: 1, c: "NM", at: 1 };
  const move = await usa([pasta("ls_a", "pokemon", [e]), pasta("ls_b", "pokemon", [])], "move_cards", { from_folder_id: "ls_a", to_folder_id: "ls_b", cards: [{ card_id: "base1-4" }] });
  assert.equal(gravou(move.pedidos).length, 1);
  assert.deepEqual(gravou(move.pedidos)[0].p_mudancas.map((m) => [m.id, m.entradas.length]), [["ls_a", 0], ["ls_b", 1]]);
  const de_novo = await usa([pasta("ls_a", "pokemon", [e])], "add_to_folder", { folder_id: "ls_a", cards: [{ card_id: "base1-4" }] });
  assert.equal(de_novo.r.changed, false);
  assert.equal(gravou(de_novo.pedidos).length, 0);
});

test("a pessoa mexeu na pasta no mesmo instante: refaz a conta e, se insistir, desiste sem gravar", async () => {
  let vezes = 0;
  const { r } = await usa([pasta("ls_a", "pokemon", [])], "update_folder", { folder_id: "ls_a", name: "Nova" }, () => (++vezes === 1 ? { erro: "mudou" } : { ok: true, mudanca: 3 }));
  assert.equal(r.change_id, 3);
  assert.equal(vezes, 2);
  await assert.rejects(usa([pasta("ls_a", "pokemon", [])], "update_folder", { folder_id: "ls_a", name: "Nova" }, { erro: "mudou" }), /Nothing was saved/);
});

test("argumento desconhecido, pasta de outro ou jogo errado: recusa que a IA entende", async () => {
  await assert.rejects(usa([], "delete_folder", { folder_id: "ls_x" }), /No folder with id/);
  await assert.rejects(usa([], "delete_folder", { folder_id: "ls_x", user: "outro" }), /unknown field "user"/);
  await assert.rejects(usa([], "list_collection", { game: "xadrez" }), /Unknown game/);
  await assert.rejects(usa([pasta("ls_m", null, [])], "add_to_folder", { folder_id: "ls_m", cards: [{ card_id: "base1-4" }] }), /mixes several games/);
});

// ── A coleção ───────────────────────────────────────────────────────────────
const muda = async (nome, cards, grava) => {
  const { r, pedidos } = await usa([], nome, { game: "pokemon", cards }, grava);
  return { r, pedidos, cartas: pedidos.filter((p) => p.nome === "ia_grava_colecao").map((p) => p.corpo.p_cartas) };
};

test("pôr na coleção soma ao que a pessoa tem e diz ao banco como a carta estava", async () => {
  const { r, cartas, pedidos } = await muda("add_to_collection", [
    { card_id: "base1-4", quantity: 2 }, { card_id: "base2-1" }, { card_id: "base2-1", version: "normal", condition: "SP" }, { card_id: "nao-existe" }, { card_id: "base1-58", version: "Foil" }
  ]);
  assert.deepEqual(cartas, [[
    { id: "base1-4", de: { Holofoil: { NM: 1, SP: 2 } }, para: { Holofoil: { NM: 3, SP: 2 } } },
    { id: "base2-1", de: null, para: { Normal: { SP: 1 } } }
  ]]);
  assert.equal(r.change_id, 9);
  // Com duas versões e nenhuma dita, a IA pergunta em vez de escolher.
  assert.deepEqual(r.skipped.map((s) => s.card_id), ["base2-1", "nao-existe", "base1-58"]);
  assert.deepEqual(r.skipped[0].versions, ["Holofoil", "Normal"]);
  assert.ok(pedidos.every((p) => !p.nome || p.corpo.p_chave === CHAVE));
});

test("tirar, acertar e corrigir: só a cópia apontada, sem adivinhar qual é", async () => {
  const tira = await muda("remove_from_collection", [{ card_id: "base1-4", quantity: 1 }, { card_id: "base1-4", condition: "SP" }, { card_id: "base4-4" }, { card_id: "base1-58", quantity: 9 }]);
  assert.deepEqual(tira.cartas[0].map((x) => [x.id, x.para]), [["base1-4", { Holofoil: { NM: 1 } }], ["base4-4", null]]);
  assert.deepEqual(tira.r.skipped.map((s) => s.card_id), ["base1-4", "base1-58"]);
  const acerta = await muda("set_quantity", [{ card_id: "base1-58", quantity: 7 }]);
  assert.deepEqual(acerta.cartas[0][0].para, { Normal: { NM: 7 } });
  const corrige = await muda("change_copies", [{ card_id: "base1-58", quantity: 1, new_condition: "HP" }]);
  assert.deepEqual(corrige.cartas[0][0].para, { Normal: { NM: 3, HP: 1 } });
  assert.equal(corrige.r.copies_before, corrige.r.copies_after);
  const nada = await muda("set_quantity", [{ card_id: "base1-58", quantity: 4 }]);
  assert.equal(nada.r.changed, false);
  assert.equal(nada.cartas.length, 0);
});

test("sem a permissão, a recusa diz onde ligar; carta mudada no meio refaz a conta", async () => {
  await assert.rejects(muda("add_to_collection", [{ card_id: "base1-4" }], { erro: "permissao" }), /https:\/\/sleevu\.app\/connect-ai/);
  let vezes = 0;
  assert.equal((await muda("add_to_collection", [{ card_id: "base1-4" }], () => (++vezes === 1 ? { erro: "mudou" } : { ok: true, mudanca: 3 }))).r.change_id, 3);
  assert.equal(vezes, 2);
  await assert.rejects(muda("add_to_collection", [{ card_id: "base1-4" }], { erro: "mudou" }), /Nothing was saved/);
});

// ── Quanto a pessoa pagou ───────────────────────────────────────────────────
const anota = async (cards, grava) => {
  const { r, pedidos } = await usa([], "set_costs", { game: "pokemon", cards }, grava);
  return { r, custos: pedidos.filter((p) => p.nome === "ia_grava_custos").map((p) => p.corpo) };
};
const brl = (card_id, amount, mais = {}) => ({ card_id, amount, currency: "BRL", ...mais });

test("lista quanto a pessoa pagou por versão, e acha as que faltam anotar", async () => {
  const ve = async (args) => (await usa([], "list_costs", { game: "pokemon", ...args })).r;
  const tudo = await ve({});
  assert.deepEqual(tudo.cards.map((c) => [c.card_id, c.version, c.copies, c.paid]).sort(), [
    ["base1-4", "Holofoil", 3, { amount: 80, currency: "BRL" }], ["base1-58", "Normal", 4, null], ["base4-4", "Holofoil", 1, null]]);
  assert.deepEqual((await ve({ recorded: false })).cards.map((c) => c.card_id).sort(), ["base1-58", "base4-4"]);
  assert.deepEqual((await ve({ recorded: true })).cards.map((c) => c.card_id), ["base1-4"]);
});

test("anotar o custo: por cópia, só em carta que a pessoa tem, dizendo ao banco como estava", async () => {
  const { r, custos } = await anota([brl("base1-4", 90.456), brl("base1-58", 0.1 + 0.2, { version: "normal" }), brl("base2-1", 3), brl("nao-existe", 3), brl("base4-4", 1, { version: "Foil" })]);
  assert.equal(custos.length, 1);
  assert.deepEqual(custos[0], { p_chave: CHAVE, p_jogo: "pokemon", p_custos: [
    { id: "base1-4", v: "Holofoil", de: { v: 80, cur: "BRL" }, para: { v: 90.46, cur: "BRL" } },
    { id: "base1-58", v: "Normal", de: null, para: { v: 0.3, cur: "BRL" } }] });
  assert.deepEqual([r.change_id, r.recorded, r.cards[0].copies, r.cards[0].paid_before.amount, r.cards[0].paid_now.amount], [9, 2, 3, 80, 90.46]);
  assert.deepEqual(r.skipped.map((s) => s.card_id), ["base2-1", "nao-existe", "base4-4"]);
});

test("apagar com 0, até de carta que saiu da coleção; repetir o mesmo valor não grava", async () => {
  const apaga = await anota([brl("base1-4", 0), brl("base2-1", 0), brl("base1-58", 0)]);
  assert.deepEqual(apaga.custos[0].p_custos.map((x) => [x.id, x.v, x.para]), [["base1-4", "Holofoil", null], ["base2-1", "Normal", null]]);
  assert.deepEqual(apaga.r.skipped.map((s) => s.card_id), ["base1-58"]);
  const igual = await anota([brl("base1-4", 80)]);
  assert.deepEqual([igual.r.changed, igual.custos.length], [false, 0]);
  // Mesma quantia em outra moeda é outra coisa.
  assert.equal((await anota([{ ...brl("base1-4", 80), currency: "USD" }])).r.changed, true);
});

test("dois valores pra mesma versão, ou centavo que some: não anota e diz por quê", async () => {
  const briga = await anota([brl("base1-4", 10), brl("base1-4", 20), brl("base1-58", 7), brl("base1-58", 7), brl("base4-4", 0.001)]);
  assert.deepEqual(briga.custos[0].p_custos.map((x) => x.id), ["base1-58"]);
  assert.deepEqual(briga.r.skipped.map((s) => s.card_id).sort(), ["base1-4", "base4-4"]);
  assert.match(briga.r.skipped.find((s) => s.card_id === "base1-4").reason, /average/);
  for (const ruim of [{ amount: -1 }, { amount: "80" }, { amount: 1e10 }, { currency: "JPY" }, { currency: undefined }, { amount: undefined }]) {
    await assert.rejects(anota([{ ...brl("base1-4", 1), ...ruim }]), undefined, JSON.stringify(ruim));
  }
});

test("sem a permissão do custo, nem ver nem anotar; e desfazer também pede ela", async () => {
  const sem = { ...conta([]), ia_custos: { erro: "permissao_custo" }, ia_grava_custos: { erro: "permissao_custo" }, ia_desfaz_da_chave: { erro: "permissao_custo" } };
  const chama = (nome, args) => com(sem, () => executa({ env: { DB }, chave: CHAVE, origem: "https://sleevu.app" }, nome, args));
  for (const [nome, args] of [["list_costs", { game: "pokemon" }], ["set_costs", { game: "pokemon", cards: [brl("base1-4", 1)] }], ["undo_change", { change_id: 3 }]]) {
    await assert.rejects(chama(nome, args), /what they paid.*https:\/\/sleevu\.app\/connect-ai/, nome);
  }
  let vezes = 0;
  assert.equal((await anota([brl("base1-58", 5)], () => (++vezes === 1 ? { erro: "mudou" } : { ok: true, mudanca: 3 }))).r.change_id, 3);
  await assert.rejects(anota([brl("base1-58", 5)], { erro: "mudou" }), /Nothing was saved/);
});

// ── As migrações ────────────────────────────────────────────────────────────
test("no banco: tabela trancada, função interna fechada e tudo sai com a conta", () => {
  const sql = ler("supabase/migrations/20261223d_conector_ia.sql"), codigo = sql.replace(/^\s*--.*$/gm, "");
  for (const t of ["ia_conexoes", "ia_chaves", "ia_mudancas"]) {
    assert.match(codigo, new RegExp(`alter table public\\.${t}\\s+enable row level security`), t);
    assert.match(codigo, new RegExp(`revoke all on [^;]*public\\.${t}[^;]*from [^;]*anon[^;]*authenticated`), t);
  }
  assert.doesNotMatch(codigo, /create policy/, "tabela sem regra: só as funções chegam nela");
  const funcoes = [...codigo.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
  assert.ok(funcoes.length >= 24);
  const desfazer = sql.split(/^-- Desfazer/m)[1].split(/^-- ====/m)[0];
  for (const f of funcoes) assert.match(desfazer, new RegExp(`\\b${f}\\b`), `${f} fora do "Desfazer"`);
  assert.equal((codigo.match(/security definer/g) || []).length <= (codigo.match(/set search_path/g) || []).length, true, "definer sem search_path");
  // A política promete 30 dias: alguém tem que apagar, mesmo de quem não volta.
  assert.match(codigo, /cron\.schedule\('sleevu-ia-faxina'[^;]*_ia_faxina\(\)/);
  assert.match(codigo, /delete from ia_mudancas where quando < now\(\) - interval '30 days';/);
  // A única coisa que o conector grava em `collections` são as pastas.
  for (const [linha] of codigo.matchAll(/(update|insert into|delete from)\s+(public\.)?collections[^;]*/g)) assert.match(linha, /lists/, linha.slice(0, 120));
  assert.doesNotMatch(sql, /\$'/, "o SQL Editor do Supabase quebra em cifrão colado em aspas");
});

test("no banco, a permissão da coleção nasce desligada e a chave da IA não a liga", () => {
  const sql = ler("supabase/migrations/20261223e_ia_colecao.sql"), codigo = sql.replace(/^\s*--.*$/gm, "");
  assert.match(codigo, /add column if not exists colecao\s+boolean not null default false/);
  assert.match(codigo, /p_colecao boolean default false/);
  assert.match(codigo, /grant execute on function[^;]*ia_permite\(uuid, boolean\)[^;]* to authenticated;/);
  assert.doesNotMatch(codigo, /grant [^;]*ia_permite[^;]*\banon\b/);
  // Função que não é de fora não ganha acesso, e toda peça nova sai no "Desfazer".
  for (const [g] of codigo.matchAll(/grant execute[^;]*;/g)) assert.doesNotMatch(g, /\b_ia_/, g.slice(0, 120));
  const desfazer = sql.split(/^-- Desfazer/m)[1].split(/^-- ====/m)[0];
  for (const f of ["ia_permite", "ia_grava_colecao", "_ia_aplica_colecao", "_ia_volta_colecao", "_ia_reaponta", "_ia_entrada", "_ia_copias"]) assert.match(desfazer, new RegExp(`\\b${f}\\b`), f);
  // De collections.data, só as duas chaves da coleção.
  assert.doesNotMatch(codigo, /'(wishlist|wishlistMeta|sold|prices|costs|graded|folders)'/);
  assert.equal((codigo.match(/security definer/g) || []).length <= (codigo.match(/set search_path/g) || []).length, true, "definer sem search_path");
  assert.doesNotMatch(sql, /\$'/, "o SQL Editor do Supabase quebra em cifrão colado em aspas");
});

test("no banco, a permissão do custo é outra, nasce desligada e a chave da IA não a liga", () => {
  const sql = ler("supabase/migrations/20261225b_ia_custo.sql"), codigo = sql.replace(/--.*$/gm, "");
  for (const t of ["ia_conexoes", "ia_mudancas"]) assert.match(codigo, new RegExp(`${t} add column if not exists custo boolean not null default false`));
  assert.match(codigo, /p_custo boolean default false/);
  assert.match(codigo, /grant execute on function[^;]*ia_permite\(uuid, boolean, boolean\)[^;]* to authenticated;/);
  assert.doesNotMatch(codigo, /grant [^;]*ia_(permite|autoriza)[^;]*\banon\b/);
  for (const [g] of codigo.matchAll(/grant execute[^;]*;/g)) assert.doesNotMatch(g, /\b_ia_/, g.slice(0, 120));
  // As duas de custo conferem a permissão antes de qualquer outra coisa.
  for (const f of ["ia_custos", "ia_grava_custos"]) {
    const corpo = codigo.split(`function public.${f}(`)[1].split("end $$")[0];
    assert.match(corpo, /if not c\.custo then return jsonb_build_object\('erro', 'permissao_custo'\)/, f);
  }
  const desfazer = sql.split(/^-- Desfazer/m)[1].split(/^-- ====/m)[0];
  for (const f of ["ia_custos", "ia_grava_custos", "_ia_aplica_custos", "_ia_volta_custos", "_ia_poe_custos", "_ia_custos", "_ia_preco"]) assert.match(desfazer, new RegExp(`\\b${f}\\b`), f);
  // As moedas são as do site, e de collections.data só o bloco do custo muda.
  assert.deepEqual([...codigo.match(/not in \(('BRL'[^)]*)\)/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]), JSON.parse(ler("src/shared.js").match(/const CURRENCIES = (\[[^\]]*\])/)[1]));
  assert.doesNotMatch(codigo, /'(wishlist|wishlistMeta|sold|prices|graded|folders)'/);
  assert.equal((codigo.match(/update collections/g) || []).length, 1);
  assert.equal((codigo.match(/security definer/g) || []).length <= (codigo.match(/set search_path/g) || []).length, true, "definer sem search_path");
  assert.doesNotMatch(sql, /\$'/, "o SQL Editor do Supabase quebra em cifrão colado em aspas");
});

// ── A tela ──────────────────────────────────────────────────────────────────
test("a tela tem os três idiomas, avisa do destino desconhecido e entra no shell", () => {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(ler("src/i18n-conecta.js"), ctx);
  const m = ctx.window.TCG_MESSAGES, js = ler("src/connect-ai.js"), html = ler("connect-ai.html");
  const usadas = new Set([...(js + html).matchAll(/["'](cia\.\w+)["']/g)].map((x) => x[1]));
  for (const lg of ["pt", "en", "es"]) for (const k of usadas) assert.ok(m[lg][k], `${lg}: ${k}`);
  // O nome vem de fora: só entra na página escapado.
  assert.doesNotMatch(js, /\$\{(ficha|c|h|r)\.(nome|destino|pasta|nomeAntes)\}/);
  assert.match(js, /ficha\.conhecido \? "" :/);
  // As duas chavinhas começam desligadas, e o pedido só leva a que foi ligada.
  assert.match(js, /class="cia-chave" role="switch"/);
  assert.match(js, /const ligadas = \{ colecao: false, custo: false \}/);
  const sw = ler("sw.js");
  // As Configurações abrem sem rede e usam este pacote (a tela em si pede rede).
  assert.ok(sw.includes('"src/i18n-conecta.js"'), "o pacote de textos fora do shell");
  assert.match(ler("settings.html"), /href="connect-ai"/);
  assert.ok(existsSync(join(raiz, "docs/CONECTOR-IA.md")));
});

test("a política conta o conector, com os prazos, nos três idiomas", () => {
  assert.match(ler("privacy.html"), /id="ia" data-i18n-html="privacy\.s\.ai"/);
  const ctx = { window: {} };
  vm.createContext(ctx);
  for (const f of ["src/i18n.js", "src/i18n-docs.js"]) vm.runInContext(ler(f), ctx);
  for (const lg of ["pt", "en", "es"]) {
    const s = ctx.window.TCG_MESSAGES[lg]["privacy.s.ai"];
    for (const prazo of [/\b30\b/, /\b60\b/]) assert.match(s, prazo, lg);
    assert.match(s, /href="connect-ai"/, lg);
  }
});
