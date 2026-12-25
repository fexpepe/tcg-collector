// Denunciar e bloquear (2026-12-23, migração 20261223a). As lojas de app exigem
// as duas coisas de quem mostra conteúdo de usuário, então o que se trava aqui
// é o que faria a exigência deixar de ser cumprida sem ninguém ver:
//   - toda tela com conteúdo de OUTRA pessoa carrega o módulo e o usa;
//   - a denúncia sai sem conta, e também com a sessão vencida;
//   - quem foi bloqueado some da galeria de decks e do "à venda por";
//   - o painel tem a aba, e o aviso aponta a migração certa;
//   - o SQL: tabelas trancadas, portão de admin, e nenhum cifrão colado em
//     aspas (o SQL Editor do Supabase parte o comando ali).
// O comportamento do SQL foi ensaiado no PGlite (README das migrações).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");
const fonte = ler("src/denuncia.js");
const sql = ler("supabase/migrations/20261223a_denuncias_bloqueio.sql");
const admin = ler("src/admin.js");

const EU = "00000000-0000-4000-8000-000000000001";
const DECK = "10000000-0000-4000-8000-000000000001";
const VENDA = "10000000-0000-4000-8000-000000000003";

// O módulo com um shared e uma rede de mentira. `conta` null = visitante.
function carrega({ conta = EU, handle = "ana", rede = () => ({}), guardado = {} } = {}) {
  const pedidos = [];
  const memoria = (ini) => { const m = new Map(Object.entries(ini)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const chama = (via) => async (url, init) => {
    const nome = String(url).split("/rpc/")[1];
    pedidos.push({ nome, via, corpo: JSON.parse(init.body) });
    const r = rede(nome, via) || {};
    const st = r.st || 200;
    return { status: st, ok: st < 300, json: async () => r.v };
  };
  const ouvintes = {};
  const ctx = {
    localStorage: memoria(guardado), sessionStorage: memoria({}), setTimeout, JSON, Promise, Map, Set, Object, Array, String, fetch: chama("aberto"),
    document: { addEventListener: (t, f) => { ouvintes[t] = f; } }, location: { pathname: "/decks", search: "", reload() {} },
    window: { TCGShared: {
      t: (k, v) => (v ? `${k}:${Object.values(v).join()}` : k), escapeHtml: (s) => String(s).replace(/</g, "&lt;"), escapeAttribute: (s) => String(s).replace(/"/g, "&quot;"),
      getSession: () => (conta ? { user: { id: conta } } : null), getProfile: () => ({ handle }), authedFetch: chama("conta")
    } }
  };
  vm.createContext(ctx);
  vm.runInContext(fonte, ctx);
  return { den: ctx.window.TCGDenuncia, pedidos, ctx };
}
const LISTA = [{ id: "b1", h: "golpista", n: "@golpista", s: [DECK] }];

test("o botão não aparece no que é de quem está olhando", () => {
  const { den } = carrega({ guardado: { "tcg-collector-decks-all-v1": JSON.stringify({ decks: [{ publishedId: DECK }] }) } });
  assert.equal(den.botao({ tipo: "perfil", alvo: "Ana", nome: "@ana" }), "");
  assert.equal(den.botao({ tipo: "link", alvo: DECK, nome: "@ana" }), "");
  assert.match(den.botao({ tipo: "perfil", alvo: "golpista", nome: "@golpista" }), /data-denunciar="d\d+"/);
  assert.match(den.botao({ tipo: "link", alvo: VENDA, nome: "@ana" }), /data-denunciar/, "deck assinado com o MEU @ por outra pessoa: é o caso de quem se passa por mim");
});

test("quem não bloqueou ninguém não paga pedido por link; visitante, nenhum", async () => {
  const v = carrega({ conta: null });
  const el = {};
  assert.equal(await v.den.barra(el, { tipo: "link", alvo: VENDA, nome: "" }), false);
  assert.equal(v.pedidos.length, 0);
  const c = carrega({ rede: () => ({ v: [] }) });
  await c.den.barra(el, { tipo: "link", alvo: VENDA, nome: "" });
  await c.den.barra(el, { tipo: "perfil", alvo: "golpista", nome: "@golpista" });
  assert.deepEqual(c.pedidos.map((p) => p.nome), ["meus_bloqueios"]);
});

test("bloqueado: o aviso no lugar do perfil, do deck e de link que a lista não conhece", async () => {
  const { den, pedidos } = carrega({ rede: (n) => ({ v: n === "link_bloqueado" ? "b1" : LISTA }) });
  const el = {};
  assert.equal(await den.barra(el, { tipo: "perfil", alvo: "Golpista", nome: "@golpista" }), true);
  assert.match(el.innerHTML, /den\.bloqueou:@golpista/);
  assert.match(el.innerHTML, /data-den-solta="b1"/);
  assert.equal(await den.barra(el, { tipo: "link", alvo: DECK, nome: "" }), true);
  assert.equal(pedidos.filter((p) => p.nome === "link_bloqueado").length, 0, "o deck está na lista: sem outra ida ao servidor");
  assert.equal(await den.barra(el, { tipo: "link", alvo: VENDA, nome: "" }), true);
  assert.match(el.innerHTML, /den\.bloqueouLink/, "link anônimo não diz de quem é");
  assert.doesNotMatch(el.innerHTML, /golpista/);
});

test("a cópia de outra conta no mesmo aparelho não vale", async () => {
  const { den } = carrega({ rede: () => ({ v: [] }), guardado: { "tcg-bloqueios-outra": JSON.stringify(LISTA) } });
  assert.equal((await den.sincroniza()).length, 0);
});

test("sem rede ou sem a migração, a página abre normal", async () => {
  const { den } = carrega({ rede: () => ({ st: 404 }) });
  assert.equal(await den.barra({}, { tipo: "perfil", alvo: "golpista", nome: "@golpista" }), false);
});

test("a denúncia não depende de conta nem de sessão válida", () => {
  assert.match(fonte, /r\.status === 401 && nome === "denunciar"\) r = await semConta\(\)/);
});

test("toda tela com conteúdo de outra pessoa carrega o módulo, antes do script dela", () => {
  for (const [pag, script] of [["collection.html", "collection"], ["decks.html", "decks"], ["binders.html", "binders"], ["settings.html", "settings"]]) {
    const html = ler(pag);
    const i = html.indexOf('src="src/denuncia.js"');
    assert.ok(i > 0 && i < html.indexOf(`src="src/${script}.js"`), pag);
    assert.ok(html.includes('src="src/i18n-denuncia.js"'), `${pag}: textos`);
  }
  const usos = { "src/collection.js": 2, "src/decks.js": 1, "src/binders.js": 1 };
  for (const [f, n] of Object.entries(usos)) {
    const js = ler(f);
    assert.equal((js.match(/\.barra\(/g) || []).length, n, `${f}: o aviso de bloqueado`);
    assert.equal((js.match(/\.botao\(/g) || []).length, n, `${f}: o botão`);
  }
  const sw = ler("sw.js");
  assert.ok(sw.includes('"src/denuncia.js"') && sw.includes('"src/i18n-denuncia.js"'), "no shell do service worker");
});

test("bloqueado sai da galeria de decks", () => {
  assert.match(ler("src/decks.js"), /const novas = lidas\.filter\(\(r\) => !fora\.has\(r\.id\)\)/);
});

test("bloqueado sai do à venda por, e só o da conta que está aberta", async () => {
  // O que o módulo grava é o que o shared.js procura.
  const { den, ctx } = carrega({ rede: () => ({ v: [{ id: "b1", h: "golpista", n: '"h":"ana"', s: [] }] }) });
  await den.sincroniza();
  const chave = "tcg-bloqueios-" + EU;
  const guardado = ctx.localStorage.getItem(chave);
  const js = ler("src/shared.js");
  const corpo = js.slice(js.indexOf('const b = localStorage["tcg-bloqueios-"'), js.indexOf("} catch", js.indexOf('const b = localStorage["tcg-bloqueios-"')));
  const filtra = async (sessao) => vm.runInNewContext(`(async () => { ${corpo} })()`, {
    localStorage: { [chave]: guardado }, getSession: () => sessao, r: { ok: true, json: async () => [{ handle: "golpista" }, { handle: "ana" }, { handle: "golpista2" }] }
  });
  const nomes = async (s) => (await filtra(s)).map((v) => v.handle).join();
  assert.equal(await nomes({ user: { id: EU } }), "ana,golpista2");
  assert.equal(await nomes({ user: { id: "outra" } }), "golpista,ana,golpista2");
  assert.equal(await nomes(null), "golpista,ana,golpista2");
});

test("/admin: a aba, a migração que falta e as decisões", () => {
  assert.match(ler("src/admin-painel.js"), /\["denuncias", "Denúncias"\]/);
  assert.match(admin, /denuncias: \["denuncias"\]/);
  assert.match(admin, /denuncias: "20261223a_denuncias_bloqueio\.sql"/);
  assert.match(admin, /SEM_DIAS = \[[^\]]*"denuncias"/);
  for (const a of ["recusar", "tirar", "suspender"]) {
    assert.ok(admin.includes(`acao(x, "${a}"`), a);
    assert.ok(sql.includes(`'${a}'`), `${a} no SQL`);
  }
  // Todo motivo que o site oferece tem nome no painel e é aceito pelo banco.
  const motivos = [...fonte.match(/const MOTIVOS = \[([^\]]+)\]/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.equal(motivos.length, 8);
  for (const m of motivos) {
    assert.match(admin.match(/const MOTIVO_DEN = \{[^}]+\}/)[0], new RegExp(`\\b${m}: `), m);
    assert.ok(sql.includes(`'${m}'`), `${m} no SQL`);
  }
});

test("SQL: trancado, com portão e sem cifrão colado em aspas", () => {
  for (const t of ["denuncias", "bloqueios", "shares_fora", "contas_suspensas"]) {
    assert.match(sql, new RegExp(`alter table public\\.${t}\\s+enable row level security`), `RLS em ${t}`);
  }
  for (const f of ["admin_denuncias", "admin_denuncia_decide", "admin_denuncia_desfaz"]) {
    const i = sql.indexOf(`create or replace function public.${f}`);
    assert.ok(i > 0, f);
    assert.match(sql.slice(i, i + 900), /_is_admin\(\)/, `${f}: portão`);
  }
  assert.doesNotMatch(sql, /[^$]\$'/);
});
