// Tráfego PAGO separado do orgânico (2026-12-08, migração 20261208a).
//
// As campanhas do Meta Ads levam
//   utm_source={{site_source_name}}&utm_medium=paid_social
//   &utm_campaign={{campaign.name}}&utm_content={{ad.name}}
// e o site não tem Meta Pixel: a etiqueta gravada pela própria medição é o
// único jeito de ver no /admin quanto do tráfego veio dos anúncios. Trava:
//   - cliente: o pageview leva os QUATRO utm (u, m, c, a), curtos e
//     saneados — e nada do fbclid além do nome; os parâmetros saem da barra
//     (replaceState) pra não irem em link copiado, com o resto da query
//     intacto; a home que manda quem tem conta pro /dashboard leva a query;
//   - admin: a aba Canais busca a admin_pago e, sem a migração, só a seção
//     nova mostra o aviso;
//   - SQL: o portão, os 30 s, o execute fechado e nenhum cifrão.
// O comportamento do SQL foi ensaiado no PGlite com dados falsos; aqui fica a
// forma, que é o que uma edição futura quebra sem perceber.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { loadShared, makeLocalStorage } from "./lib/shared-sandbox.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");

const ANUNCIO = "?utm_source=ig&utm_medium=paid_social&utm_campaign=pt-site-visitas&utm_content=pt-post2-seu-jeito";

// ── Cliente ──────────────────────────────────────────────────────────────────
// O shared.js inteiro num navegador de mentira em PRODUÇÃO (sleevu.app,
// medição ligada ou não). Devolve o pageview enviado e o endereço que ficou
// na barra depois do replaceState.
function visita(pathname, search, { hash = "", medicao = true } = {}) {
  const enviados = [], barra = [];
  const location = { pathname, search, hash, origin: "https://sleevu.app", hostname: "sleevu.app", href: `https://sleevu.app${pathname}${search}${hash}` };
  loadShared("", {
    localStorage: makeLocalStorage({ "sleevu-consent-v1": JSON.stringify({ analytics: medicao }) }),
    location,
    history: { state: null, replaceState: (st, _t, url) => barra.push(String(url)) },
    antes: (sb) => {
      sb.SLEEVU = { game: "hub", line: "" };
      sb.document.cookie = "";
      sb.fetch = (url, init) => {
        if (String(url).includes("/rest/v1/events") && init && init.body) enviados.push(JSON.parse(init.body));
        return Promise.resolve({ ok: false, status: 599, json: async () => null, text: async () => "" });
      };
    }
  });
  return { pv: enviados.find((e) => e.name === "pageview"), barra };
}

test("o anúncio do Meta chega ao pageview com os quatro utm", () => {
  const { pv } = visita("/", ANUNCIO);
  assert.ok(pv, "o pageview saiu");
  const { u, m, c, a } = pv.props;
  assert.deepEqual({ u, m, c, a }, { u: "ig", m: "paid_social", c: "pt-site-visitas", a: "pt-post2-seu-jeito" });
  assert.equal(pv.path, "home");
});

test("os utm vão curtos e saneados; do fbclid, só o nome", () => {
  const { pv } = visita("/", "?utm_source=IG&utm_medium=Paid Social!&utm_campaign=" + "x".repeat(80) + "&utm_content=<script>&fbclid=IwAR0segredo");
  assert.equal(pv.props.u, "ig");
  assert.equal(pv.props.m, "paidsocial");
  assert.equal(pv.props.c, "x".repeat(30));
  assert.equal(pv.props.a, "script");
  assert.equal(pv.props.k, "fbclid");
  assert.ok(!JSON.stringify(pv).includes("IwAR0segredo"), "o código do clique nunca vai pro banco");
  // utm_term, utm_id e afins não entram no evento (só saem da barra).
  const { pv: pv2 } = visita("/", "?utm_source=ig&utm_term=charizard&utm_id=123");
  assert.deepEqual(Object.keys(pv2.props).filter((k) => /^[umca]$/.test(k)), ["u"]);
});

test("os parâmetros de campanha saem da barra, o resto da query fica", () => {
  assert.deepEqual(visita("/", ANUNCIO).barra, ["/"], "só utm: a barra fica sem query");
  assert.deepEqual(visita("/sets", "?q=charizard" + ANUNCIO.replace("?", "&")).barra, ["/sets?q=charizard"]);
  assert.deepEqual(visita("/sets", ANUNCIO + "&q=charizard").barra, ["/sets?q=charizard"], "utm antes da query da página");
  assert.deepEqual(visita("/cards", "?a=1&utm_source=ig&b=2&fbclid=x&c=3").barra, ["/cards?a=1&b=2&c=3"]);
  assert.deepEqual(visita("/", "?gclid=abc&UTM_SOURCE=x").barra, ["/"], "clique do Google e maiúsculas também");
  assert.deepEqual(visita("/", ANUNCIO, { hash: "#topo" }).barra, ["/#topo"], "o #fragmento fica");
});

test("sem utm nem clique, a barra não é tocada", () => {
  for (const s of ["", "?q=charizard", "?q=a&b=c", "?xutm_source=1", "?card=sv1-1"]) {
    assert.deepEqual(visita("/", s).barra, [], s);
  }
});

test("com a medição desligada, nada vai pro banco e a barra é limpa do mesmo jeito", () => {
  const { pv, barra } = visita("/", ANUNCIO, { medicao: false });
  assert.equal(pv, undefined);
  assert.deepEqual(barra, ["/"]);
});

// O trecho de campanha do contextoPageview também é rodado sozinho no
// eventos-por-visitante.test.mjs; aqui, a ordem: lê ANTES de limpar.
test("a etiqueta é lida antes de a barra ser limpa", () => {
  const js = ler("src/shared.js");
  const i = js.indexOf("function contextoPageview() {");
  const f = js.slice(i, js.indexOf("\n  }\n", i));
  assert.ok(f.includes('for (const x of ["usource", "mmedium", "ccampaign", "acontent"])'));
  assert.ok(f.indexOf("history.replaceState(") > f.indexOf("p.k = k"), "limpar antes de ler perderia a campanha");
});

// ── Home → /dashboard leva a query ───────────────────────────────────────────
function destinoTheme(search) {
  const THEME = ler("src/theme.js");
  const dados = { "tcg-supabase-session-v1": "{\"access_token\":\"x\"}" };
  const storage = { getItem: (k) => (k in dados ? dados[k] : null), setItem() {}, removeItem() {} };
  const attrs = new Map([["lang", "pt-BR"]]);
  const window = { localStorage: storage, sessionStorage: storage, matchMedia: () => ({ matches: false }), addEventListener() {} };
  window.window = window;
  const document = {
    addEventListener() {}, currentScript: null, querySelector: () => null, write: () => {}, referrer: "", cookie: "",
    documentElement: { getAttribute: (n) => (attrs.has(n) ? attrs.get(n) : null), setAttribute: (n, v) => attrs.set(n, String(v)), hasAttribute: (n) => attrs.has(n) }
  };
  let foi = null;
  vm.runInNewContext(THEME, {
    window, document, localStorage: storage,
    navigator: { userAgent: "Mozilla/5.0 (iPhone) Instagram 300.0", languages: ["pt-BR"], language: "pt-BR" },
    location: { search, pathname: "/", hash: "", origin: "https://sleevu.app", replace: (u) => { if (foi === null) foi = u; } },
    history: { state: null, replaceState() {} }
  });
  return foi;
}

test("quem tem conta e toca no anúncio vai pro /dashboard com a etiqueta", () => {
  assert.equal(destinoTheme(ANUNCIO), "/dashboard" + ANUNCIO);
  assert.equal(destinoTheme(""), "/dashboard");
});

// ── Admin ────────────────────────────────────────────────────────────────────
const admin = ler("src/admin.js");

test("aba Canais busca a admin_pago, e sem a migração só a seção nova avisa", () => {
  assert.ok(admin.includes('canais: ["retention", "growth", "pago"]'), "NEEDS da aba");
  assert.ok(admin.includes('pago: "admin_pago"'), "RPC");
  assert.ok(admin.includes('pago: "20261208a_admin_pago.sql"'), "MIGRACAO aponta o arquivo");
  assert.ok(/canais: \["pago"\]\n {2}\};/.test(admin), "OPCIONAIS: a falta dela não segura a aba");
  assert.ok(admin.includes("canais: (x) => tabCanais(x.retention, x.growth, x.pago)"), "RENDER");
  assert.ok(admin.includes('pago: "Pago (anúncios)"'), "CANAL tem nome pro pago");
  const i = admin.indexOf("function secaoPago(pg) {");
  assert.ok(i >= 0);
  const f = admin.slice(i, admin.indexOf("\n  }\n", i));
  assert.ok(f.includes('if (pg === undefined) return section(titulo, pedePago('), "migração pendente = aviso da 20261208a");
  assert.ok(f.includes('if (!pg) return section(titulo, naoVeio("pago"'), "falha = motivo e botão");
  assert.ok(admin.includes("supabase/migrations/20261208a_admin_pago.sql</code>"));
  for (const k of ["pg.campanhas", "pg.anuncios", "pg.fontes", "pg.serie", "pg.desde"]) assert.ok(f.includes(k), k);
});

// ── SQL ──────────────────────────────────────────────────────────────────────
const sql = ler("supabase/migrations/20261208a_admin_pago.sql");
const corpo = (nome) => {
  const i = sql.indexOf(`create or replace function public.${nome}(`);
  assert.ok(i >= 0, nome);
  return sql.slice(i, sql.indexOf("$$;", sql.indexOf("as $$", i) + 5));
};

test("admin_pago: portão, 30 s, execute só pro authenticated, sem cifrão", () => {
  const f = corpo("admin_pago");
  assert.ok(f.includes("if not _is_admin() then return null; end if;"));
  assert.ok(f.includes("set statement_timeout = '30s'"), "RPC nova nasce com o tempo-limite");
  assert.ok(f.includes("where name = 'pageview' and not bot and anon is not null and ts >= ant"), "só gente, só a janela de 2 × days");
  assert.ok(f.includes("case when _pago(p0) then 'pago' else _canal(p0->>'r', p0->>'u') end as canal"), "pago antes do canal orgânico");
  assert.ok(f.includes("'migration', '20261208a'"));
  assert.ok(sql.includes("revoke all on function public.admin_pago(int) from public, anon;"));
  assert.ok(sql.includes("grant execute on function public.admin_pago(int) to authenticated;"));
  assert.ok(sql.includes("revoke all on function public._pago(jsonb) from public, anon, authenticated;"));
  assert.ok(!/create table/i.test(sql), "sem tabela nova (tabela nova exigiria GRANT explícito)");
  assert.ok(!sql.replace(/^--.*$/gm, "").split("$$").join("").includes("$"), "nenhum cifrão dentro de corpo de função (o SQL Editor se perde)");
});

test("_pago: utm_medium de mídia paga ou clique do Google Ads; fbclid não", () => {
  const f = corpo("_pago");
  assert.ok(f.includes("coalesce(p->>'m', '') ~* '(paid|cpc|ppc|cpm|display)'"));
  assert.ok(f.includes("coalesce(p->>'k', '') in ('gclid', 'gbraid', 'wbraid')"));
  assert.ok(!f.includes("fbclid"), "o fbclid vem até em post orgânico");
});

test("a migração entra na lista de pendentes do README", () => {
  // Na seção de pendentes, não necessariamente a 1ª: migração mais nova entra
  // em cima dela (a 20261216a, em 2026-12-16).
  const readme = ler("supabase/migrations/README.md");
  const pend = readme.slice(readme.indexOf("## Pendentes de aplicar"), readme.indexOf("### Já aplicadas"));
  assert.match(pend, /\n- `20261208a` — \/admin: o tráfego \*\*pago\*\*/);
});
