// Aviso de moderação (2026-12-23, migração 20261223f): quem teve um link tirado
// do ar ou a conta suspensa precisa saber o motivo e como pedir revisão (Lei
// 15.211/2025, art. 30). O que se trava aqui:
//   - só o que tem motivo chega à pessoa, e nunca uma pista da denúncia;
//   - "li" só depois do botão, e sem resposta da nuvem não conta como lido;
//   - o /admin manda o motivo, e "não avisar" não manda;
//   - os prazos do aviso e os das Regras da comunidade são os mesmos.
// O comportamento do SQL e o caminho inteiro foram ensaiados no PGlite.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ler = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const sql = ler("supabase/migrations/20261223f_motivo_da_retirada.sql");
const admin = ler("src/admin.js");
const UID = "00000000-0000-4000-8000-000000000001";
const LINK = { id: "10000000-0000-4000-8000-000000000001", kind: "deck", titulo: "Meu <b>deck</b>", desde: "2026-12-23T12:00:00Z", motivo: "spam" };
const CONTA = { desde: "2026-12-23T13:00:00Z", motivo: "golpe" };

function textosDe(lang) {
  const w = {};
  vm.runInNewContext(ler("src/i18n-moderacao.js"), { window: w });
  return w.TCG_MESSAGES[lang];
}

// O módulo com uma nuvem e uma página de mentira.
async function monta({ v = { conta: null, links: [] }, ok = true, guardado = {}, sessao = true } = {}) {
  const guarda = new Map(Object.entries(guardado));
  const M = textosDe("pt");
  const janelas = [];
  const pedidos = [];
  const elemento = () => {
    const el = { ouve: {}, classList: { add() {}, remove() {}, contains: () => false }, addEventListener(t, f) { this.ouve[t] = f; }, remove() { this.fechada = true; } };
    el.firstElementChild = { focus() {}, querySelectorAll: () => [] };
    return el;
  };
  const document = {
    documentElement: { lang: "pt-BR" }, activeElement: null, addEventListener() {}, removeEventListener() {}, querySelector: () => null,
    createElement: elemento, body: { classList: { add() {}, remove() {}, contains: () => false }, appendChild: (el) => janelas.push(el) }
  };
  const TCGShared = {
    t: (k, vars) => Object.entries(vars || {}).reduce((s, [n, x]) => s.split(`{${n}}`).join(x), M[k] || k),
    escapeHtml: (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"), escapeAttribute: (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;"),
    getSession: () => (sessao ? { user: { id: UID } } : null),
    authedFetch: async (u) => { pedidos.push(u); return { ok, json: async () => v }; }
  };
  const window = { TCGShared };
  vm.runInNewContext(ler("src/aviso-moderacao.js"), {
    window, document, setTimeout, Date, encodeURIComponent,
    localStorage: { getItem: (k) => (guarda.has(k) ? guarda.get(k) : null), setItem: (k, x) => guarda.set(k, String(x)) }
  });
  await new Promise((r) => setTimeout(r, 5));
  return { mod: window.TCGModeracao, janelas, pedidos, marca: () => guarda.get(`sleevu-mod-${UID}`), entendi: () => janelas[0].ouve.click({ target: { closest: () => ({}) } }) };
}

test("sem conta não pergunta; sem nada fora do ar, só anota a hora", async () => {
  assert.equal((await monta({ sessao: false })).pedidos.length, 0);
  const p = await monta();
  assert.deepEqual([p.pedidos, p.janelas.length], [["/rest/v1/rpc/minha_moderacao"], 0]);
  assert.ok(Date.now() - parseInt(p.marca()) < 5000);
});

test("o aviso diz o motivo, e só vale como lido depois do botão", async () => {
  const p = await monta({ v: { conta: null, links: [LINK] } });
  const html = p.janelas[0].innerHTML;
  assert.match(html, /“Meu &lt;b>deck&lt;\/b>” saiu do ar/, "o nome entra como texto");
  assert.match(html, /Motivo: spam ou propaganda\./);
  assert.match(html, /href="\/terms"/);
  assert.equal(p.marca(), undefined, "ainda não leu");
  p.entendi();
  assert.ok(p.janelas[0].fechada);
  const de_novo = await monta({ v: { conta: null, links: [LINK] }, guardado: { [`sleevu-mod-${UID}`]: p.marca() } });
  assert.equal(de_novo.janelas.length, 0, "não repete o que já foi lido");
  const outra = await monta({ v: { conta: null, links: [{ ...LINK, desde: "2026-12-30T12:00:00Z" }] }, guardado: { [`sleevu-mod-${UID}`]: p.marca() } });
  assert.equal(outra.janelas.length, 1, "retirado outra vez, avisa outra vez");
});

test("conta suspensa: um aviso só, o da conta", async () => {
  const p = await monta({ v: { conta: CONTA, links: [LINK] } });
  assert.equal(p.janelas.length, 1);
  assert.match(p.janelas[0].innerHTML, /não pode mais publicar/);
  assert.doesNotMatch(p.janelas[0].innerHTML, /spam/);
});

test("nuvem fora do ar não conta como conferido", async () => {
  const p = await monta({ ok: false });
  assert.deepEqual([p.janelas.length, p.marca()], [0, undefined]);
  assert.equal(await p.mod.fora(), null);
});

test("o pedido de revisão já leva o que acha o caso", async () => {
  const { mod } = await monta();
  const m = decodeURIComponent(mod.revisao([LINK]));
  assert.match(m, /^mailto:hi@sleevu\.app\?subject=Pedido de revisão/);
  assert.ok(m.includes(LINK.id) && m.includes("(spam)"));
});

test("todo motivo do banco tem texto nos três idiomas e opção no /admin", () => {
  const motivos = sql.match(/p_motivo not in \(([^)]+)\)/)[1].match(/\w+/g);
  assert.equal(motivos.length, 8);
  const opcoes = admin.match(/const MOTIVO_DEN = \{(.+)\};/)[1];
  for (const m of motivos) {
    for (const l of ["pt", "en", "es"]) assert.ok(textosDe(l)[`mod.motivo.${m}`], `${l}: ${m}`);
    assert.match(opcoes, new RegExp(`\\b${m}:`), `/admin: ${m}`);
  }
});

test("nenhum texto do aviso fala em denúncia", () => {
  for (const l of ["pt", "en", "es"]) assert.doesNotMatch(Object.values(textosDe(l)).join("\n"), /den[uú]nci|\breport/i, l);
});

test("os prazos do aviso são os das Regras da comunidade", () => {
  const regras = ler("src/i18n-docs.js").match(/"terms\.s\.use": ".*"/g);
  assert.equal(regras.length, 3);
  for (const r of regras) assert.match(r, /\b30 (dias|days|días)[\s\S]*\b15 (dias|days|días)/);
  for (const l of ["pt", "en", "es"]) assert.match(textosDe(l)["mod.recurso"], /\b30 (dias|days|días)[\s\S]*\b15 (dias|days|días)/);
});

test("o shared.js pergunta uma vez por dia, por conta", () => {
  const linha = ler("src/shared.js").split("\n").find((l) => l.includes("/src/aviso-moderacao.js"));
  const roda = (marca) => {
    const fila = [];
    new Function("uid", "localStorage", "setTimeout", "injectScript", linha)(UID, { getItem: (k) => (k === `sleevu-mod-${UID}` ? marca : null) }, (f, ms, x) => fila.push(x));
    return fila;
  };
  assert.deepEqual(roda(null), ["/src/aviso-moderacao.js"]);
  assert.deepEqual(roda(`${Date.now() - 9e7} x@1`), ["/src/aviso-moderacao.js"]);
  assert.deepEqual(roda(`${Date.now() - 1000} x@1`), []);
});

test("SQL: o portão continua, sem duas versões da função e sem cifrão colado em aspas", () => {
  assert.match(sql, /drop function if exists public\.admin_denuncia_decide\(text, text, text\);/);
  const decide = sql.slice(sql.indexOf("create or replace function public.admin_denuncia_decide"));
  assert.match(decide.slice(0, 400), /if not _is_admin\(\) then return null/);
  const minha = sql.slice(sql.indexOf("create or replace function public.minha_moderacao"));
  assert.equal(minha.slice(0, minha.indexOf("$$;")).match(/user_id = auth\.uid\(\)/g).length, 2, "só o que é de quem pergunta");
  assert.doesNotMatch(minha.slice(0, minha.indexOf("$$;")), /denuncias|autor|detalhe/);
  assert.match(sql, /revoke all on function public\.minha_moderacao\(\) from public, anon;/);
  assert.doesNotMatch(sql, /[^$]\$'/);
});
