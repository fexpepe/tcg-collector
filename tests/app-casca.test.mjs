// O app (Capacitor, mobile/): uma casca que abre o sleevu.app, e a cola dela com
// o site (src/app-casca.js). Aqui a lógica, num navegador de mentira; o que só um
// Android prova (a casca abre, a câmera, o voltar, sem rede) é da bancada
// (mobile/bancada.mjs, no app-nativo.yml).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { webcrypto, createHash } from "node:crypto";
import { loadShared, makeLocalStorage } from "./lib/shared-sandbox.mjs";
import { previaDaBranch, temPrevia } from "../mobile/bancada-site.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (rel) => readFileSync(join(RAIZ, rel), "utf8").replace(/\r\n/g, "\n");
const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));

// O querySelector de mentira entende o que a cola usa: .classe e [atributo="valor"].
const casa = (el, seletor) => [...seletor.matchAll(/\.([\w-]+)|\[([\w-]+)="([^"]*)"\]/g)].every(([, classe, nome, valor]) => (classe ? el.classes.includes(classe) : el[nome] === valor));

// A página dentro do app: só o que a cola toca. `reg` guarda o que ela pediu.
function abre({ nativo = true, href = "https://sleevu.app/hub", local = makeLocalStorage(), sessao = makeLocalStorage(), tema = "dark", recuo = { top: 24, bottom: 48 }, lancamento, sem = [], semBody = false, carta = null, idade, tempo = setTimeout, token = { ok: true, corpo: { access_token: "at", refresh_token: "rt", expires_in: 3600 } }, restaura, conta, semShared = false, servidor, turnstile = "ok", turnstileNaPagina = false, entrando = false } = {}) {
  const reg = { ouvintes: {}, lista: {}, navegador: [], barras: [], share: [], gravou: [], token: [], foi: null, recarregou: 0, minimizou: 0, voltou: 0, click: null, pageshow: [], baixou: 0, tema: null, janelas: [], foco: null, mudancas: [], telas: new Set(), modal: () => {}, medidas: 0, recuo, tirou: 0, cartao: null, baixouTurnstile: 0, soltou: 0, filhos: new Map(), corpo: () => reg.filhos.get(ctx.document.body)(), main: {}, carta, arvore: 0 };
  const u = new URL(href);
  const plugins = {
    App: { addListener: (n, fn) => { (reg.lista[n] ||= []).push(fn); reg.ouvintes[n] = fn; }, removeAllListeners: () => { reg.lista = {}; reg.ouvintes = {}; }, minimizeApp: () => { reg.minimizou++; }, getLaunchUrl: async () => (lancamento ? { url: lancamento } : undefined) },
    Browser: { open: async (o) => { reg.navegador.push(o.url); }, close: async () => {} },
    SystemBars: { setStyle: async (o) => { reg.barras.push(o.style); } },
    Share: { share: async (o) => { if (reg.cancela) throw new Error("Share canceled"); reg.share.push(o); } },
    Filesystem: { writeFile: async (o) => { reg.gravou.push(o); return { uri: `file:///cache/${o.path}` }; } }
  };
  if (idade) plugins.Idade = { faixa: () => { reg.idade = (reg.idade || 0) + 1; return idade(); } };
  if (restaura) plugins.Restaura = restaura;
  for (const n of sem) delete plugins[n];
  class Ancora {
    constructor(attrs = {}, naPagina = true) { this.attrs = attrs; this.isConnected = naPagina; }
    get href() { return this.attrs.href || ""; }
    hasAttribute(k) { return k in this.attrs; }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    closest(s) { return s === "a[download]" && this.hasAttribute("download") ? this : null; }
    click() { reg.baixou++; }
  }
  // O Turnstile responde, pede um toque, falha, fica com o cartão na tela ou não diz nada.
  const caixa = { render: (el, o) => { assert.match(o.sitekey, /^0x4/); if (turnstile === "toque" || turnstile === "ignorou") o["before-interactive-callback"](); if (turnstile === "erro") o["error-callback"](); else if (turnstile !== "ignorou" && turnstile !== "mudo") o.callback("ts-ok"); }, remove: () => { reg.soltou++; } };
  const html = { attrs: { "data-theme": tema, ...(entrando && { "data-entering": "1" }) }, getAttribute: (k) => html.attrs[k] ?? null, appendChild() {} };
  reg.escape = () => true; // quem ouve o Escape na página: sem nada aberto, ninguém muda nada
  const urls = new Map(); let n = 0;
  class UrlFalsa extends URL {}
  UrlFalsa.createObjectURL = (b) => { const x = `blob:https://sleevu.app/${++n}`; urls.set(x, b); return x; };
  UrlFalsa.revokeObjectURL = (x) => { urls.delete(x); };
  const ctx = {
    console, URL: UrlFalsa, URLSearchParams, Blob, TextEncoder, Uint8Array, atob, btoa, crypto: webcrypto, setTimeout: tempo, HTMLAnchorElement: Ancora,
    FileReader: class { readAsDataURL(b) { b.arrayBuffer().then((a) => { this.result = `data:${b.type};base64,${Buffer.from(a).toString("base64")}`; this.onload(); }); } },
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(alvo, o) { if (!alvo) throw new TypeError("observe sem alvo"); const f = o.attributeFilter || []; if (f.includes("data-theme")) reg.tema = this.fn; else if (f.includes("aria-modal") && o.subtree) reg.modal = this.fn; else if (o.childList && !o.subtree) reg.filhos.set(alvo, this.fn); else { reg.arvore++; reg.mudancas = []; } } takeRecords() { return reg.mudancas; } disconnect() {} },
    KeyboardEvent: class { constructor(type, o) { Object.assign(this, { type }, o); } },
    navigator: {}, localStorage: local, sessionStorage: sessao,
    location: { origin: u.origin, href: u.href, pathname: u.pathname, search: u.search, replace: (x) => { reg.foi = x; }, reload: () => { reg.recarregou++; } },
    history: { back: () => { reg.voltou++; } },
    ResizeObserver: class { constructor(fn) { this.fn = fn; } observe() { reg.muda = (novo) => { reg.recuo = novo; this.fn(); }; } },
    document: {
      documentElement: html, body: { nome: "página", append: (...els) => { for (const s of els) if (s.src) { assert.match(s.src, /^https:\/\/challenges\.cloudflare\.com\//); ctx.turnstile = caixa; reg.baixouTurnstile++; setTimeout(s.onload, 1); } }, dispatchEvent: (e) => reg.escape(ctx.document.body, e) }, get activeElement() { return reg.foco || this.body; },
      querySelectorAll: (q) => (q === '[aria-modal="true"]' ? reg.janelas : []),
      getElementById: (id) => (id === "cardPreviewModal" ? reg.carta : null),
      querySelector: (q) => q === "main" ? ctx.document.body && reg.main : [...reg.telas].find((el) => q.split(",").some((s) => casa(el, s))) || null,
      // A medida das barras: a altura sai dos env() que o CSS dela somar.
      createElement: () => ({ style: {}, remove() { reg.tirou++; }, prepend(x) { reg.cartao = x; }, get offsetHeight() { reg.medidas++; return [.../(?:^|;)height:([^;]*)/.exec(this.style.cssText)[1].matchAll(/env\(safe-area-inset-(\w+)/g)].reduce((s, [, lado]) => s + (reg.recuo[lado] || 0), 0); } }), addEventListener: (t, fn) => { if (t === "click") reg.click = fn; if (t === "DOMContentLoaded") reg.pronto = fn; }
    },
    addEventListener: (t, fn) => { if (t === "pageshow") reg.pageshow.push(fn); if (t === "load") reg.load = fn; },
    fetch: async (url, o) => { if (servidor) return servidor(url.split("/auth/v1/passkeys")[1], o); reg.token.push({ url, corpo: JSON.parse(o.body), chave: o.headers.apikey }); if (token === "rede") throw new Error("rede"); return { ok: token.ok, json: async () => token.corpo }; }
  };
  ctx.window = ctx;
  if (turnstileNaPagina) ctx.turnstile = caixa;
  if (!semShared) ctx.TCGShared = { getSession: () => conta || null, t: (k) => k };
  if (semBody) { const corpo = ctx.document.body; ctx.document.body = null; reg.chegaBody = () => { ctx.document.body = corpo; reg.pronto(); }; }
  if (nativo !== undefined) ctx.Capacitor = { isNativePlatform: () => nativo, getPlatform: () => "android", Plugins: plugins };
  vm.createContext(ctx);
  vm.runInContext(ler("src/app-casca.js"), ctx);
  return { ctx, reg, html, Ancora, urls, local, sessao };
}
const hashDe = (x) => new URLSearchParams(String(x).split("#")[1]);

test("fora do app a cola não faz nada", () => {
  const a = abre({ nativo: false });
  assert.equal(a.ctx.SLEEVU_APP, undefined);
  assert.equal(a.ctx.navigator.share, undefined);
});

test("login: abre o site no navegador com o desafio, e só o segredo guardado vira sessão", async () => {
  const a = abre({ href: "https://sleevu.app/collection" });
  assert.equal(await a.ctx.SLEEVU_APP.entrar(), true);
  const url = new URL(a.reg.navegador[0]);
  assert.equal(url.origin + url.pathname, "https://sleevu.app/login");
  assert.equal(url.searchParams.get("m"), "s256");
  assert.equal(url.searchParams.get("p"), "android");
  const { v } = JSON.parse(a.local.getItem("sleevu-app-pkce"));
  assert.equal(createHash("sha256").update(v).digest("base64url"), url.searchParams.get("app"), "o desafio é o S256 do segredo");
  assert.ok(!a.reg.navegador[0].includes(v), "o segredo não sai do app");

  await a.reg.ouvintes.appUrlOpen({ url: "app.sleevu://login?code=abc" });
  await espera();
  assert.deepEqual(a.reg.token[0].corpo, { auth_code: "abc", code_verifier: v });
  assert.equal(a.reg.foi.split("#")[0], "/login");
  assert.equal(hashDe(a.reg.foi).get("access_token"), "at");
  assert.equal(a.local.getItem("sleevu-app-pkce"), null, "o segredo só serve uma vez");
  // Aberto na própria página de login, só o #hash mudaria: tem que recarregar.
  const b = abre({ href: "https://sleevu.app/login" });
  await b.ctx.SLEEVU_APP.entrar();
  await b.ctx.SLEEVU_APP._trataVolta("app.sleevu://login?code=abc");
  assert.equal(b.reg.recarregou, 1);
  assert.equal(a.reg.recarregou, 0);
});

test("login: sem segredo, vencido, recusado, sem rede ou com erro, volta pra página de login com aviso", async () => {
  const pkce = (t) => { const l = makeLocalStorage(); l.setItem("sleevu-app-pkce", JSON.stringify({ v: "x".repeat(43), t })); return l; };
  const motivo = async (op, volta = "app.sleevu://login?code=a") => { const a = abre(op); await a.ctx.SLEEVU_APP._trataVolta(volta); return { a, h: hashDe(a.reg.foi) }; };
  for (const op of [{}, { local: pkce(Date.now() - 31 * 60000) }, { local: pkce(Date.now()), token: { ok: false } }, { local: pkce(Date.now()), token: "rede" }]) {
    assert.equal((await motivo(op)).h.get("error"), "app_login");
  }
  const recusa = await motivo({ local: pkce(Date.now()) }, "app.sleevu://login#error=access_denied&error_description=venceu");
  assert.equal(recusa.h.get("error_description"), "venceu");
  assert.equal(recusa.a.reg.token.length, 0);
  // A mesma volta duas vezes na mesma abertura (evento + getLaunchUrl): só a 1ª.
  const sessao = makeLocalStorage();
  const c = abre({ sessao, local: pkce(Date.now()) });
  assert.equal(await c.ctx.SLEEVU_APP._trataVolta("app.sleevu://login?code=um"), true);
  assert.equal(await abre({ sessao }).ctx.SLEEVU_APP._trataVolta("app.sleevu://login?code=um"), false);
  assert.equal(await c.ctx.SLEEVU_APP._trataVolta("https://sleevu.app/login?code=x"), false, "outro endereço não é volta de login");
  // App fechado e aberto pelo link: chega como endereço de abertura.
  const d = abre({ lancamento: "app.sleevu://login?code=z", local: pkce(Date.now()) });
  await espera();
  assert.equal(hashDe(d.reg.foi).get("access_token"), "at");
});

// Onde a lei manda, a Google Play informa a faixa de idade (docs/ECA-DIGITAL.md).
test("idade da loja: menos de 13 não abre o login, sem resposta vale o de todos, e nada é guardado", async () => {
  const toca = async (idade, op = {}) => { const a = abre({ href: "https://sleevu.app/login", idade, ...op }); return { a, abriu: await a.ctx.SLEEVU_APP.entrar() }; };
  const menor = await toca(async () => ({ min: 0, max: 12 }));
  assert.equal(menor.abriu, "idade");
  assert.deepEqual(menor.a.reg.navegador, []);
  assert.equal(menor.a.reg.idade, 1, "perguntou ao abrir a tela, e o toque usou a mesma resposta");
  assert.equal(menor.a.local.length + menor.a.sessao.length, 0, "a idade não fica gravada");

  const casos = { "app mais velho": undefined, "sem lei no lugar": async () => ({}), "13 a 15": async () => ({ min: 13, max: 15 }), "18 ou mais": async () => ({ min: 18 }), "teto nulo": async () => ({ min: 18, max: null }), "erro da loja": async () => { throw new Error("APP_NOT_OWNED"); } };
  for (const [nome, idade] of Object.entries(casos)) {
    const { a, abriu } = await toca(idade);
    assert.equal(abriu, true, nome);
    assert.deepEqual([...new URL(a.reg.navegador[0]).searchParams.keys()], ["app", "m", "p"], `${nome}: a idade não vai no endereço`);
  }
  assert.equal((await toca(() => new Promise(() => {}), { tempo: (fn) => setTimeout(fn, 1) })).abriu, true, "a loja que não responde não prende o login");
  const fora = abre({ href: "https://sleevu.app/games", idade: async () => ({ min: 0, max: 12 }) });
  assert.equal(fora.reg.idade, undefined, "só a tela de entrar pergunta");

  assert.match(ler("src/login.js"), /abriu === "idade"\) \{ showMsg\(t\("login\.app\.age"\)\); return; \}/);
  assert.match(ler("mobile/android/app/src/main/java/app/sleevu/MainActivity.java"), /registerPlugin\(Idade\.class\);\s*registerPlugin\(Restaura\.class\);\s*super\.onCreate/, "depois do super.onCreate o Capacitor já não vê o plugin");
});

// As lojas pedem um login que o revisor repita, sem código nem link de e-mail.
test("revisão da loja: e-mail e senha entram dentro do app, com o anti-bot; no site o caminho não existe", async () => {
  const a = abre({ href: "https://sleevu.app/login" });
  assert.equal((await a.ctx.SLEEVU_APP.entrarComSenha("revisao@exemplo.test", "senha-de-teste", "ts-1")).ok, true);
  const p = a.reg.token[0];
  assert.match(p.url, /\/auth\/v1\/token\?grant_type=password$/);
  assert.deepEqual(JSON.parse(JSON.stringify(p.corpo)), { email: "revisao@exemplo.test", password: "senha-de-teste", gotrue_meta_security: { captcha_token: "ts-1" } });
  assert.equal(hashDe(a.reg.foi).get("access_token"), "at");
  assert.equal(a.reg.recarregou, 1, "já estava no /login: só o # não recarrega");

  for (const token of ["rede", { ok: false, corpo: { error_code: "invalid_credentials" } }]) {
    const b = abre({ href: "https://sleevu.app/login", token });
    assert.equal((await b.ctx.SLEEVU_APP.entrarComSenha("x@exemplo.test", "errada", "")).ok, false);
    assert.equal(b.reg.foi, null, "recusado, fica na tela com o aviso");
  }

  // O botão mora no bloco que o CSS só mostra dentro do app, a senha nasce
  // desligada (o link mágico do site não a exige) e o login.js só liga no app.
  const html = ler("login.html");
  const bloco = html.slice(html.indexOf('<div class="login-app">'), html.indexOf('class="login-app-web"'));
  assert.match(bloco, /id="loginRevisao"/);
  assert.match(html, /<label class="login-field login-senha" hidden>[\s\S]{0,200}id="loginSenha"[^>]*\bdisabled\b/);
  assert.match(ler("src/login.js"), /if \(noApp && form && senhaInput && revisaoBtn\)/);
});

// ── A conta que vai junto para o celular novo ───────────────────────────────
// O Supabase e o Play Services de mentira, com o que o laboratório mediu nos de verdade
// (2026-12-26, supabase/auth 2.200.0 e Play Services 26.32 no Android 17): uma chave por
// app no aparelho, criar de novo troca, e o servidor só conhece a que passou pelo verify.
const DIA = 864e5, HORA = 36e5;
function mundo() {
  const m = { chaves: [], pedidos: [], desafios: 0, captchas: [], recusa: {}, aparelho: null, nuvem: true, chamadas: [], cai: 0, n: 0 };
  const resposta = (status, corpo) => ({ ok: status < 300, status, json: async () => { if (status === 204) throw new Error("sem corpo"); return corpo; } });
  m.servidor = async (rota, o) => {
    const conta = (o.headers.Authorization || "").replace("Bearer token-de-", ""), corpo = o.body ? JSON.parse(o.body) : null;
    m.pedidos.push(`${o.method} ${rota}`);
    const recusa = m.recusa[rota]; if (recusa === "rede") throw new TypeError("rede"); if (recusa) return resposta(...[].concat(recusa, {})); // 503 ou [400, { error_code }]
    if (rota === "" && o.method === "GET") return resposta(200, m.chaves.filter((k) => k.conta === conta).map(({ id, created_at, last_used_at }) => ({ id, created_at, last_used_at })));
    if (o.method === "DELETE") { const k = m.chaves.findIndex((x) => `/${x.id}` === rota && x.conta === conta); if (k < 0) return resposta(404, {}); m.chaves.splice(k, 1); return resposta(204); }
    if (rota === "/registration/options") return m.chaves.filter((k) => k.conta === conta).length >= 10 ? resposta(422, {}) : resposta(200, { challenge_id: `d${++m.desafios}`, options: { challenge: "de-verdade", rp: { id: "sleevu.app" }, user: { id: conta }, excludeCredentials: [{ id: "x" }] } });
    if (rota === "/registration/verify") { const k = { id: `k${++m.n}`, conta, cred: corpo.credential.id, created_at: new Date().toISOString() }; m.chaves.push(k); return resposta(200, { id: k.id, created_at: k.created_at }); }
    if (rota === "/authentication/options") { m.captchas.push(corpo.gotrue_meta_security.captcha_token); return resposta(200, { challenge_id: `d${++m.desafios}`, options: { challenge: "de-verdade", rpId: "sleevu.app" } }); }
    const k = m.chaves.find((x) => x.cred === corpo.credential.id); // /authentication/verify
    return k ? resposta(200, { access_token: `token-de-${k.conta}`, refresh_token: "rt", expires_in: 3600 }) : resposta(400, { error_code: "webauthn_verification_failed" });
  };
  const chama = (nome, faz) => async (o) => { m.chamadas.push(nome); if (m.cai > 0) { m.cai--; throw new Error("20: service disconnection"); } return faz(o && JSON.parse(o.pedido)); };
  m.restaura = {
    cria: chama("cria", (p) => { assert.equal(p.challenge, "de-verdade"); assert.equal(p.excludeCredentials, undefined, "o Google manda não pedir a lista"); m.aparelho = `cred${++m.n}`; m.marcaNoMeio = m.marca(); return { resposta: JSON.stringify({ id: m.aparelho }), nuvem: m.nuvem }; }),
    le: chama("le", (p) => { m.ultimoDesafio = p.challenge; assert.equal(p.rpId, "sleevu.app"); return m.aparelho ? { resposta: JSON.stringify({ id: m.aparelho }) } : {}; }),
    apaga: chama("apaga", () => { m.aparelho = null; })
  };
  // Uma página do app: abre, termina de carregar e deixa a cola trabalhar. `local` e
  // `sessao` são as do aparelho e as da abertura do app.
  m.local = makeLocalStorage(); m.novaAbertura = () => { m.sessao = makeLocalStorage(); }; m.novaAbertura();
  m.pagina = async (conta, op = {}) => {
    m.pedidos = []; m.chamadas = [];
    // As esperas da cola passam em 1 ms, e o prazo de um minuto do captcha, em 20 (ou nunca).
    const tempo = (fn, ms) => (ms < 6e4 ? setTimeout(fn, 1) : op.semPrazo || setTimeout(fn, 20));
    const a = abre({ restaura: m.restaura, servidor: m.servidor, local: m.local, sessao: m.sessao, tempo, conta: conta && { access_token: `token-de-${conta}`, user: { id: conta }, ts: Date.now(), ...op.sessaoDaConta }, ...op });
    // Até a cola terminar, e não um tempo fixo: com a suíte cheia, 40 ms não bastavam.
    const fim = a.reg.load?.();
    if (op.semPrazo) while (!a.reg.cartao) await espera(1); else await fim;
    return a;
  };
  m.marca = () => JSON.parse(m.local.getItem("sleevu-app-chave") || "null");
  m.venceu = () => m.local.setItem("sleevu-app-chave", JSON.stringify({ ...m.marca(), volta: Date.now() - 1 }));
  // O celular novo: a chave veio na cópia; o armazenamento e a abertura do app são outros.
  m.celularNovo = () => { m.local = makeLocalStorage(); m.novaAbertura(); };
  return m;
}
const daquiA = (m, prazo) => Math.abs(m.marca().volta - Date.now() - prazo) < 3e4;
const LOGIN = "https://sleevu.app/login";

test("conta no celular novo: quem está na conta ganha uma chave, uma vez", async () => {
  const m = mundo();
  await m.pagina("ana");
  assert.deepEqual(m.pedidos, ["GET ", "POST /registration/options", "POST /registration/verify"]);
  assert.equal(m.chaves[0].cred, m.aparelho, "a do aparelho é a que o Supabase guardou");
  const { conta, id } = m.marca();
  assert.deepEqual([conta, id], ["ana", m.chaves[0].id]);
  assert.ok(daquiA(m, 90 * DIA));
  m.novaAbertura(); await m.pagina("ana");
  assert.deepEqual([m.pedidos, m.chamadas], [[], []], "nas outras páginas e aberturas, nenhum pedido");
  // Aparelho sem bloqueio de tela, ou com a cópia do Google desligada: a chave não foi pra nuvem.
  const s = mundo(); s.nuvem = false; await s.pagina("ana");
  assert.ok(daquiA(s, 7 * DIA), "tenta de novo em uma semana");
});

test("conta no celular novo: na tela de entrar a chave não nasce, e a cortada no meio recomeça logo", async () => {
  // Ela troca de página assim que a conta abre. Até 2027-01-01 a chave começava ali, morria no
  // meio e só voltava no dia seguinte: 23 de 32 tempos medidos terminavam sem chave boa.
  const m = mundo();
  await m.pagina("ana", { href: LOGIN });
  assert.deepEqual([m.pedidos, m.aparelho, m.marca()], [[], null, { conta: "ana" }]);
  await m.pagina("ana"); assert.equal(m.chaves[0].cred, m.aparelho);
  assert.ok(m.marcaNoMeio.volta - Date.now() <= 6e4, "se a tela trocar durante a criação, a próxima recomeça em um minuto");
});

test("conta no celular novo: refaz em 90 dias ou se trocar de conta, e só esquece a velha depois da nova", async () => {
  const m = mundo();
  await m.pagina("ana"); const [velha] = m.chaves;
  m.venceu();
  await m.pagina("ana");
  assert.deepEqual(m.pedidos.slice(-2), ["POST /registration/verify", `DELETE /${velha.id}`]);
  assert.deepEqual(m.chaves.map((k) => k.cred), [m.aparelho]);
  // Outra conta no mesmo aparelho: a chave de lá não é dela para apagar, e tudo bem.
  await m.pagina("bia");
  assert.equal(m.marca().conta, "bia"); assert.equal(m.chaves.find((k) => k.cred === m.aparelho).conta, "bia");
  assert.ok(daquiA(m, 90 * DIA), "a recusa não faz refazer a chave todo dia");
});

test("conta no celular novo: a chave de uma conta não fica no aparelho de quem entrou em outra", async () => {
  // Senão, o próximo celular da Bia abriria na conta da Ana.
  for (const falha of [(m) => { m.recusa[""] = 503; }, (m) => { m.recusa["/registration/options"] = "rede"; }, () => ({ href: LOGIN }), () => ({ sessaoDaConta: { ts: Date.now() - 55 * 6e4 } })]) {
    const m = mundo(); await m.pagina("ana"); assert.ok(m.aparelho);
    await m.pagina("bia", falha(m));
    assert.deepEqual([m.aparelho, m.marca().conta], [null, "bia"]);
  }
  // A que veio na cópia não tem marca: a Bia entrou à mão no celular novo antes de ela ser usada.
  const m = mundo(); await m.pagina("ana"); m.celularNovo(); m.recusa[""] = 503;
  await m.pagina("bia"); assert.equal(m.aparelho, null);
  // O Play Services não deixou apagar: a marca não muda de dono, e a próxima página tenta de novo.
  const p = mundo(); await p.pagina("ana"); const daAna = p.aparelho; p.cai = 1;
  await p.pagina("bia"); assert.deepEqual([p.aparelho, p.marca().conta, p.pedidos], [daAna, "ana", []]);
  await p.pagina("bia"); assert.equal(p.chaves.find((k) => k.cred === p.aparelho).conta, "bia");
});

test("conta no celular novo: com muitas chaves na conta, saem as mais velhas e cabe a nova", async () => {
  const m = mundo(), ha = (dias) => new Date(Date.now() - dias * DIA).toISOString();
  for (let i = 0; i < 10; i++) m.chaves.push({ id: `a${i}`, conta: "ana", cred: `x${i}`, created_at: ha(100 + i), last_used_at: i === 9 ? ha(1) : undefined });
  await m.pagina("ana");
  assert.deepEqual(m.pedidos.filter((p) => p.startsWith("DELETE")).sort(), ["DELETE /a7", "DELETE /a8"], "a 9 é a mais velha, mas foi usada ontem");
  assert.equal(m.chaves.length, 9);
});

test("conta no celular novo: se não der, a pessoa nem percebe, e a próxima tentativa é no dia seguinte", async () => {
  for (const estraga of [(m) => { m.recusa[""] = 404; }, (m) => { m.recusa["/registration/options"] = "rede"; }, (m) => { m.cai = 3; }, (m) => { m.recusa["/registration/verify"] = 400; }]) {
    const m = mundo(); await m.pagina("ana", { href: LOGIN }); estraga(m);
    const a = await m.pagina("ana");
    assert.equal(a.reg.foi, null); assert.equal(m.chaves.length, 0); assert.ok(daquiA(m, DIA));
    m.recusa = {}; m.novaAbertura(); await m.pagina("ana");
    assert.deepEqual([m.pedidos, m.chamadas], [[], []]);
    m.venceu();
    await m.pagina("ana"); assert.equal(m.chaves.length, 1);
  }
  const m = mundo(); await m.pagina("ana", { href: LOGIN }); m.cai = 2; await m.pagina("ana");
  assert.deepEqual([m.chamadas, m.chaves.length], [["cria", "cria", "cria"], 1], "o Play Services reiniciou no meio: tenta de novo");
  // Falhou justo na troca dos 90 dias: a antiga continua valendo, e sai quando a nova vier.
  const [velha] = m.chaves;
  m.venceu(); m.cai = 3; await m.pagina("ana"); assert.deepEqual([m.chaves, m.marca().id], [[velha], velha.id]);
  m.venceu(); await m.pagina("ana"); assert.deepEqual(m.chaves.map((k) => k.cred), [m.aparelho]);
});

test("conta no celular novo: com o token quase vencido, olha de novo depois que o site o renova", async () => {
  // Quem abre o app uma vez por dia chega sempre assim: desistir da página deixava sem chave
  // quem só olha a primeira tela.
  const m = mundo(), v = mundo(); let olhou = 0;
  const conta = (renova) => ({ conta: { access_token: "token-de-ana", user: { id: "ana" }, get ts() { return Date.now() - (olhou++ && renova ? 0 : 55 * 6e4); } } });
  await m.pagina("ana", conta(true));
  for (let i = 0; i < 2000 && !m.marca().id; i++) await espera(1);
  assert.equal(m.chaves[0].cred, m.aparelho);
  olhou = 0; await v.pagina("ana", conta(false)); await espera(30);
  assert.deepEqual([olhou, v.pedidos, v.marca()], [2, [], { conta: "ana" }], "sem rede ele não muda: fica pra próxima página");
});

test("conta no celular novo: saiu da conta, a chave some do aparelho e ninguém volta sozinho", async () => {
  const m = mundo();
  await m.pagina("ana"); const { id } = m.marca();
  await m.pagina(null);
  assert.deepEqual([m.chamadas, m.aparelho, m.marca()], [["apaga"], null, { id }]);
  m.novaAbertura(); const a = await m.pagina(null);
  assert.deepEqual([a.reg.foi, m.pedidos], [null, []]);
  await m.pagina("ana"); // entrou de novo: o Supabase esquece a de antes
  assert.deepEqual(m.chaves.map((k) => k.cred), [m.aparelho]);
  // Página sem o shared.js não sabe se há conta. Não pode achar que a pessoa saiu.
  await m.pagina(undefined, { semShared: true });
  assert.deepEqual([m.chamadas, m.marca().conta], [[], "ana"]);
  // Armazenamento cheio: a marca não grava, e sem marca sair não apagaria a chave. Então não há chave.
  const c = mundo(); await c.pagina("ana"); c.celularNovo();
  c.local.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.ok((await c.pagina(null)).reg.foi, "entrou pela que veio na cópia");
  await c.pagina("ana"); assert.equal(c.aparelho, null);
  c.novaAbertura(); assert.equal((await c.pagina(null)).reg.foi, null);
});

test("conta no celular novo: sem chave no aparelho, uma pergunta por abertura e nada de rede", async () => {
  const m = mundo();
  await m.pagina(null); assert.deepEqual([m.chamadas, m.pedidos, m.captchas], [["le"], [], []]);
  await m.pagina(null); assert.deepEqual(m.chamadas, []);
  await m.pagina(null, { href: LOGIN }); assert.deepEqual(m.chamadas, []);
  const a = abre({ conta: null, sem: ["Restaura"] }); assert.equal(a.reg.load, undefined, "app mais velho ou iPhone: nada muda");
});

test("conta no celular novo: a chave veio na cópia, o app entra sozinho e depois cria a dele", async () => {
  const m = mundo();
  await m.pagina("ana"); const doAntigo = m.chaves[0];
  m.celularNovo(); m.cai = 1; // o Play Services ainda está se arrumando
  const a = await m.pagina(null, { href: "https://sleevu.app/explore?q=charizard" });
  assert.deepEqual(m.chamadas, ["le", "le", "le"], "uma caiu; uma com desafio inventado, outra com o de verdade");
  assert.equal(m.ultimoDesafio, "de-verdade");
  assert.deepEqual(m.captchas, ["ts-ok"]); assert.equal(a.reg.tirou, 1, "o captcha saiu da página");
  assert.equal(a.reg.foi.split("#")[0], "/login"); assert.equal(hashDe(a.reg.foi).get("access_token"), "token-de-ana");
  assert.equal(m.marca(), null);
  assert.equal(m.local.getItem("tcg-login-return"), "/explore?q=charizard", "e volta pro link que a pessoa abriu");
  await m.pagina("ana");
  assert.equal(m.chaves.length, 2); assert.ok(m.chaves.includes(doAntigo), "a do celular antigo continua valendo");
});

test("conta no celular novo: a tela de entrar também usa a chave, menos com um login chegando", async () => {
  // Um link da Coleção aberto no celular novo cai nela, com o destino já guardado.
  const m = mundo(); await m.pagina("ana"); m.celularNovo(); m.local.setItem("tcg-login-return", "/collection");
  await m.pagina(null, { href: LOGIN, entrando: true });
  assert.deepEqual(m.chamadas, [], "a pessoa entrou à mão, talvez em outra conta: quem manda é ela");
  const a = await m.pagina(null, { href: LOGIN, turnstileNaPagina: true });
  assert.equal(hashDe(a.reg.foi).get("access_token"), "token-de-ana");
  assert.equal(a.reg.recarregou, 1, "trocar só o #hash não recarrega");
  assert.deepEqual([a.reg.baixouTurnstile, a.reg.soltou], [0, 1], "usa o Turnstile da página e devolve: o reset() do login.js pega a última caixa viva");
  assert.equal(m.local.getItem("tcg-login-return"), "/collection");
});

test("conta no celular novo: chave recusada sai do aparelho; rede ruim ou captcha não estragam nada", async () => {
  const chega = async (estraga, op) => { const m = mundo(); await m.pagina("ana"); m.celularNovo(); estraga(m); return { m, a: await m.pagina(null, op) }; };
  const apagada = await chega((m) => { m.chaves = []; });
  assert.deepEqual([apagada.a.reg.foi, apagada.m.aparelho], [null, null]);
  const verify = (r) => (m) => { m.recusa["/authentication/verify"] = r; };
  for (const estraga of [verify("rede"), verify(503), verify(429), verify([400, { error_code: "webauthn_challenge_expired" }]), verify([403, { error_code: "email_not_confirmed" }]), (m) => { m.recusa["/authentication/options"] = 400; }]) {
    const { m, a } = await chega(estraga);
    assert.equal(a.reg.foi, null); assert.ok(m.aparelho, "a chave fica");
    m.recusa = {}; await m.pagina(null); assert.deepEqual(m.chamadas, [], "não insiste a cada página");
    m.novaAbertura(); assert.ok((await m.pagina(null)).reg.foi, "na próxima abertura entra");
  }
  const crianca = await chega(() => {}, { idade: async () => ({ min: 0, max: 12 }) });
  assert.deepEqual([crianca.a.reg.foi, crianca.m.pedidos], [null, []], "menor de 13, segundo a loja: não entra");
  for (const turnstile of ["erro", "mudo"]) { // o que não responde tem um minuto
    const { m, a } = await chega(() => {}, { turnstile });
    assert.deepEqual([a.reg.foi, !!m.aparelho, a.reg.tirou], [null, true, 1]);
    await m.pagina(null); assert.deepEqual(m.chamadas, []);
  }
  const comToque = await chega(() => {}, { turnstile: "toque" });
  assert.equal(comToque.a.reg.cartao, "login.entering", "pediu um toque: a caixa diz o que está acontecendo");
  assert.ok(comToque.a.reg.foi);
  const { m, a } = await chega(() => {}, { turnstile: "ignorou", semPrazo: true });
  assert.deepEqual([a.reg.foi, a.reg.tirou], [null, 0], "o cartão espera");
  await m.pagina(null); assert.deepEqual(m.chamadas, [], "mas não persegue a pessoa de tela em tela");
  m.novaAbertura(); assert.equal((await m.pagina(null, { turnstile: "ignorou" })).reg.tirou, 1, "e sai da frente em um minuto");
  m.novaAbertura(); assert.ok((await m.pagina(null)).reg.foi);
});

test("site: login pedido pelo app volta pro app (link e Google), com o desafio; sem pedido, nada muda", async () => {
  const sb = loadShared("window.__test = { sendMagicLink, oauthSignIn };");
  const pedidos = [];
  sb.fetch = async (url, o) => { pedidos.push({ url, corpo: JSON.parse(o.body) }); return { ok: true }; };
  const c = "a".repeat(43);
  const guardado = {}; sb.sessionStorage = { getItem: (k) => guardado[k] ?? null, setItem: (k, v) => { guardado[k] = v; }, removeItem: (k) => { delete guardado[k]; } };
  await sb.window.__test.sendMagicLink("a@b.c");
  assert.ok(!decodeURIComponent(pedidos[0].url).includes("app.sleevu"));
  guardado["sleevu-login-app"] = JSON.stringify({ c, m: "s256", p: "android" });
  await sb.window.__test.sendMagicLink("a@b.c");
  assert.ok(decodeURIComponent(pedidos[1].url).includes("app.sleevu://login"));
  assert.equal(pedidos[1].corpo.code_challenge, c);
  assert.equal(pedidos[1].corpo.code_challenge_method, "s256");
});

test("botão voltar: volta no histórico, e na primeira tela minimiza; o nativo religa depois de limpar", () => {
  const a = abre();
  a.reg.ouvintes.backButton({ canGoBack: true });
  a.reg.ouvintes.backButton({ canGoBack: false });
  assert.deepEqual([a.reg.voltou, a.reg.minimizou], [1, 1]);
  // O Capacitor apaga os ouvintes a cada página, às vezes já os da nova: o
  // ClienteDoApp.java chama religa() depois. Um de cada, tenha limpado ou não.
  a.reg.lista = {}; a.reg.ouvintes = {};
  for (let i = 0; i < 2; i++) {
    a.ctx.SLEEVU_APP.religa();
    assert.deepEqual(Object.entries(a.reg.lista).map(([n, l]) => [n, l.length]).sort(), [["appUrlOpen", 1], ["backButton", 1]]);
  }
  assert.match(ler("mobile/android/app/src/main/java/app/sleevu/ClienteDoApp.java"), /super\.onPageStarted\(view, url, favicon\);\s*view\.evaluateJavascript\("window\.SLEEVU_APP && SLEEVU_APP\.religa && SLEEVU_APP\.religa\(\)", null\);/);
});

// No S10 (2026-12-25), com o scanner aberto, o voltar trocava a página por baixo da câmera.
test("botão voltar com algo aberto fecha só ele; sem nada aberto, sai da página", () => {
  const toca = ({ janelas = [], foco, faz = () => true } = {}) => {
    const a = abre(); const recebeu = [];
    a.reg.escape = (quem, e) => { assert.deepEqual([e.type, e.key, e.bubbles, e.cancelable], ["keydown", "Escape", true, true]); recebeu.push(quem.nome); return faz(a.reg) !== false; };
    const el = ({ nome, visivel = true, busca = false, dentro = [] }) => ({ nome, getClientRects: () => (visivel ? [{}] : []), closest: (q) => (busca && q === ".cmdk-page" ? {} : null), contains: (x) => dentro.includes(x && x.nome), dispatchEvent(e) { return a.reg.escape(this, e); } });
    a.reg.janelas = janelas.map(el); if (foco) a.reg.foco = el({ nome: foco });
    a.reg.ouvintes.backButton({ canGoBack: true });
    return { recebeu, saiu: a.reg.voltou === 1 };
  };
  const some = (reg) => { reg.mudancas.push({ type: "childList" }); };
  const atributo = (antes, agora) => (reg) => { reg.mudancas.push({ type: "attributes", attributeName: "aria-expanded", oldValue: antes, target: { getAttribute: () => agora } }); };

  assert.deepEqual(toca({ janelas: [{ nome: "scanner" }], faz: some }), { recebeu: ["scanner"], saiu: false });
  assert.deepEqual(toca({ janelas: [{ nome: "carta" }, { nome: "de cima" }], faz: some }).recebeu, ["de cima"]);
  assert.deepEqual(toca({ janelas: [{ nome: "scanner", dentro: ["lista"] }], foco: "lista", faz: some }).recebeu, ["lista"], "o foco já está nela: quem está por dentro ouve primeiro");
  assert.equal(toca({ faz: atributo("true", "false") }).saiu, false, "menu do topo, que não é janela, também segura");
  assert.equal(toca({ faz: () => false }).saiu, false, "a página tratou a tecla (editor da centralização)");
  assert.equal(toca({ janelas: [{ nome: "troca de conta" }] }).saiu, false, "janela que exige escolha não deixa a página sair por baixo");

  assert.deepEqual(toca(), { recebeu: ["página"], saiu: true });
  assert.equal(toca({ faz: atributo("false", "false") }).saiu, true, "menu fechado que regrava o que já tinha não segura");
  assert.equal(toca({ janelas: [{ nome: "escondida", visivel: false }] }).saiu, true);
  assert.equal(toca({ janelas: [{ nome: "tela de busca", busca: true }] }).saiu, true);
});

// O voltar do Android vira um Escape: janela que não o atende prende a pessoa no app.
test("toda janela fecha no Escape", () => {
  const exceto = {
    "binders.js": "um ouvinte só, no fim do arquivo, pras duas janelas",
    "centering.js": "o editor inteiro ouve em onTecla",
    "shared.js mostraFolhaIOS": "só no Safari do iPhone",
    "troca-de-conta.js pergunta": "exige uma das duas respostas"
  };
  const faltam = [];
  for (const f of readdirSync(join(RAIZ, "src")).filter((x) => x.endsWith(".js"))) {
    // Um pedaço por função do módulo. Janela é quem põe o aria-modal: `[aria-modal` só
    // procura, e o attributeFilter da cola só observa.
    for (const c of ler("src/" + f).split(/\n(?=  (?:async )?function |  (?:const|let|var) \w+ = (?:async )?(?:\(|function))/)) {
      const nome = (/(?:function|const|let|var) (\w+)/.exec(c) || [])[1];
      if (/(?<!\[)aria-modal=|setAttribute\("aria-modal"/.test(c) && !c.includes('"Escape"') && !exceto[f] && !exceto[`${f} ${nome}`]) faltam.push(`${f} ${nome}`);
    }
  }
  assert.deepEqual(faltam, []);
});

// Entrar abre outra página; a de antes volta do cache do navegador como estava.
test("página congelada de antes de entrar ou sair da conta recarrega ao voltar", () => {
  const abrePagina = (local) => {
    const ouve = []; const p = { recarregou: 0 };
    const sb = loadShared("window.__test = { setSession };", { localStorage: local, antes: (s) => { s.addEventListener = (t, fn) => { if (t === "pageshow") ouve.push(fn); }; } });
    sb.location.reload = () => { p.recarregou++; };
    p.mostra = (persisted) => { ouve.forEach((fn) => fn({ persisted })); return p.recarregou; };
    p.conta = (id, tok = "a") => sb.window.__test.setSession(id && { access_token: tok, refresh_token: "r", user: { id } });
    p.mostra(false);
    return p;
  };
  const semConta = abrePagina(makeLocalStorage());
  assert.equal(semConta.mostra(true), 0, "ninguém entrou nem saiu");
  semConta.conta("u1");
  assert.equal(semConta.mostra(true), 1, "entrou");

  const local = makeLocalStorage(); abrePagina(local).conta("u1");
  const comConta = abrePagina(local);
  assert.equal(comConta.recarregou, 0, "página nova já nasce com a conta");
  comConta.conta("u1", "token novo");
  assert.equal(comConta.mostra(true), 0, "renovar o token não é trocar de conta");
  comConta.conta("u2");
  assert.equal(comConta.mostra(true), 1, "trocou");
  comConta.conta(null);
  assert.equal(comConta.mostra(true), 2, "saiu");
});

test("barras do sistema seguem o tema do site, e ficam claras no fundo escuro da casca (WebView antigo)", () => {
  const a = abre({ tema: "light" });
  assert.deepEqual(a.reg.barras, ["LIGHT"]);
  a.html.attrs["data-theme"] = "dark"; a.reg.tema();
  assert.deepEqual(a.reg.barras, ["LIGHT", "DARK"]);
  a.reg.tema();
  assert.equal(a.reg.barras.length, 2, "sem mudança, não repete");
  assert.deepEqual(abre({ tema: "light", recuo: {} }).reg.barras, ["DARK"]);
});

// No Android 15 ou mais novo a página fica atrás das barras, e o tamanho delas às vezes
// chega depois do load. Medida só na chegada, a hora ficava branca sobre a página clara
// (2026-12-26). Também some e volta com a tela dividida.
test("barras do sistema: o recuo que chega tarde, some ou volta troca a cor dos ícones", () => {
  const a = abre({ tema: "light", recuo: {} });
  assert.deepEqual(a.reg.barras, ["DARK"], "ainda não chegou");
  a.reg.muda({ top: 24, bottom: 48 });
  assert.deepEqual(a.reg.barras, ["DARK", "LIGHT"], "chegou");
  a.reg.muda({ bottom: 48 });
  assert.equal(a.reg.barras.length, 2, "metade de baixo da tela dividida: os botões seguem sobre a página");
  a.reg.muda({});
  assert.deepEqual(a.reg.barras.slice(2), ["DARK"], "sumiu");
  // Por baixo do scanner, só vale depois que ele fecha.
  scanner(a, true); a.reg.muda({ top: 24 });
  assert.equal(a.reg.barras.length, 3);
  scanner(a, false);
  assert.deepEqual(a.reg.barras.slice(3), ["LIGHT"]);
  const escuro = abre({ tema: null, recuo: {} });
  escuro.reg.muda({ top: 24, bottom: 48 });
  assert.deepEqual(escuro.reg.barras, ["DARK"], "no tema escuro não há o que trocar");
});

// O scanner é escuro nos dois temas e ocupa a tela inteira, barras inclusive: no tema
// claro, a hora e a bateria ficavam escuras em cima dele (2026-12-25).
const entraESai = (classe) => { const el = { classes: [classe], "aria-modal": "true" }; return (a, aberto) => { a.reg.telas[aberto ? "add" : "delete"](el); a.reg.corpo(); }; };
const scanner = entraESai("scan-modal");
const trocaTema = (a, tema) => { a.html.attrs["data-theme"] = tema; a.reg.tema(); }; // o escuro é o <html> sem data-theme

test("barras do sistema: ícone claro com o scanner aberto, e de volta ao tema quando ele fecha", () => {
  const a = abre({ tema: "light" });
  scanner(a, true);
  assert.deepEqual(a.reg.barras, ["LIGHT", "DARK"], "abriu");
  scanner(a, false);
  assert.deepEqual(a.reg.barras, ["LIGHT", "DARK", "LIGHT"], "fechou");
  scanner(a, true); scanner(a, false);
  assert.deepEqual(a.reg.barras.slice(3), ["DARK", "LIGHT"], "e de novo, na mesma página");

  // Aviso, menu e janela também passam pelo <body>: ali não há o que medir.
  const antes = a.reg.medidas;
  a.reg.corpo();
  assert.equal(a.reg.medidas, antes);

  // Onde as barras já eram claras, abrir e fechar não chama o nativo à toa.
  for (const op of [{ tema: null }, { tema: "light", recuo: {} }]) {
    const b = abre(op);
    scanner(b, true); scanner(b, false);
    assert.deepEqual(b.reg.barras, ["DARK"], JSON.stringify(op));
  }
});

test("barras do sistema: trocar de tema com o scanner aberto só aparece depois que ele fecha", () => {
  const anoitece = abre({ tema: "light" });
  scanner(anoitece, true); trocaTema(anoitece, null); scanner(anoitece, false);
  assert.deepEqual(anoitece.reg.barras, ["LIGHT", "DARK"]);

  const amanhece = abre({ tema: null });
  scanner(amanhece, true); trocaTema(amanhece, "light");
  assert.deepEqual(amanhece.reg.barras, ["DARK"], "o scanner continua escuro no tema claro");
  scanner(amanhece, false);
  assert.deepEqual(amanhece.reg.barras, ["DARK", "LIGHT"]);
});

test("barras do sistema: a página que volta congelada com o scanner aberto volta com o ícone claro", () => {
  const a = abre({ tema: "light" });
  scanner(a, true);
  a.reg.pageshow.forEach((fn) => fn({ persisted: true })); // a outra página pintou as barras do jeito dela
  assert.deepEqual(a.reg.barras, ["LIGHT", "DARK", "DARK"]);
  scanner(a, false);
  a.reg.pageshow.forEach((fn) => fn({ persisted: true }));
  assert.deepEqual(a.reg.barras.slice(3), ["LIGHT", "LIGHT"]);
});

test("barras do sistema: a cola que chega antes do <body> também vê o scanner", () => {
  const a = abre({ tema: "light", semBody: true });
  assert.deepEqual(a.reg.barras, ["LIGHT"], "sem <body> ainda, vale o tema");
  a.reg.chegaBody();
  scanner(a, true); scanner(a, false);
  assert.deepEqual(a.reg.barras, ["LIGHT", "DARK", "LIGHT"]);
});

// A cola reconhece o scanner pela classe e por ele ser filho direto do <body>. Se um dos
// dois mudar no scan.js, a hora some de novo sem nada acusar.
test("barras do sistema: o scan.js abre e fecha do jeito que a cola espera", () => {
  const scan = ler("src/scan.js");
  assert.match(scan, /\bwrap\.className = "scan-modal";/);
  assert.match(scan, /\bdocument\.body\.appendChild\(wrap\);/);
  assert.match(scan, /\n {4}function fechar\(\) \{\n(?:(?! {4}\}\n).*\n)* {6}wrap\.remove\(\);/, "fechar() tira o scanner da página");
  assert.match(scan, /\n\.scan-modal \{ position: fixed; inset: 0;[^}]*background: #0b0d12;/, "tela inteira, e escuro nos dois temas");
});

// A câmera do /scanner-fotos e, no celular, o editor de centralização são o mesmo caso.
// O editor não sai da página ao fechar, nem perde a classe da tela cheia: só o aria-modal
// dele muda, e ele mora no <main>, onde quem olha o <body> não vê.
const camera = entraESai("sfo-cam");
const editor = (a, aberto) => { a.editor ||= { classes: ["ctr-editor", "ctr-imersivo"] }; a.reg.telas.add(a.editor); a.editor["aria-modal"] = aberto ? "true" : null; a.reg.modal(); };
const outrasTelas = Object.entries({ "editor de centralização": editor, "câmera do /scanner-fotos": camera });

test("barras do sistema: ícone claro também com o editor de centralização e a câmera do /scanner-fotos", () => {
  for (const [nome, tela] of outrasTelas) {
    const a = abre({ tema: "light" });
    tela(a, true);
    assert.deepEqual(a.reg.barras, ["LIGHT", "DARK"], `${nome}: abriu`);
    tela(a, false);
    assert.deepEqual(a.reg.barras, ["LIGHT", "DARK", "LIGHT"], `${nome}: fechou`);
    tela(a, true); tela(a, false);
    assert.deepEqual(a.reg.barras.slice(3), ["DARK", "LIGHT"], `${nome}: e de novo, na mesma página`);

    for (const op of [{ tema: null }, { tema: "light", recuo: {} }]) {
      const b = abre(op);
      tela(b, true); tela(b, false);
      assert.deepEqual(b.reg.barras, ["DARK"], `${nome}: já eram claras, não chama o nativo ${JSON.stringify(op)}`);
    }
  }
});

test("barras do sistema: trocar de tema com o editor ou a câmera na tela só aparece depois de fechar", () => {
  for (const [nome, tela] of outrasTelas) {
    const anoitece = abre({ tema: "light" });
    tela(anoitece, true); trocaTema(anoitece, null); tela(anoitece, false);
    assert.deepEqual(anoitece.reg.barras, ["LIGHT", "DARK"], nome);

    const amanhece = abre({ tema: null });
    tela(amanhece, true); trocaTema(amanhece, "light");
    assert.deepEqual(amanhece.reg.barras, ["DARK"], `${nome}: continua escura no tema claro`);
    tela(amanhece, false);
    assert.deepEqual(amanhece.reg.barras, ["DARK", "LIGHT"], nome);
  }
});

test("barras do sistema: com o scanner por cima do editor, ao fechar um vale o que ficou aberto", () => {
  for (const [primeiro, ultimo] of [[scanner, editor], [editor, scanner]]) {
    const a = abre({ tema: "light" });
    editor(a, true); scanner(a, true); primeiro(a, false);
    assert.deepEqual(a.reg.barras, ["LIGHT", "DARK"], "ainda há tela escura aberta");
    ultimo(a, false);
    assert.deepEqual(a.reg.barras, ["LIGHT", "DARK", "LIGHT"]);
  }
});

test("barras do sistema: o editor aberto na página que volta congelada, na cola que chega antes do <body> e ao girar o celular", () => {
  const a = abre({ tema: "light", semBody: true });
  a.reg.chegaBody();
  editor(a, true);
  a.reg.pageshow.forEach((fn) => fn({ persisted: true })); // a outra página pintou as barras do jeito dela
  assert.deepEqual(a.reg.barras, ["LIGHT", "DARK", "DARK"]);

  // A cada mudança de tamanho o arrumaLayout põe o mesmo aria-modal de novo.
  const antes = a.reg.medidas;
  editor(a, true);
  assert.equal(a.reg.medidas, antes, "nada mudou, nada é medido");
  editor(a, false);
  assert.deepEqual(a.reg.barras.slice(3), ["LIGHT"]);
});

// O mesmo cuidado do scan.js: se um destes mudar, a hora some de novo sem nada acusar.
test("barras do sistema: o centering.js e o scanner-fotos.js abrem e fecham do jeito que a cola espera", () => {
  const cen = ler("src/centering.js"), fotos = ler("src/scanner-fotos.js"), css = ler("styles.css");
  const corpo = (js, nome, recuo) => new RegExp(`\\n${recuo}function ${nome}\\(.*\\) \\{\\n((?:(?!${recuo}\\}\\n).*\\n)*)`).exec(js)[1];

  assert.match(cen, /\bed\.className = "ctr-editor";/);
  assert.match(corpo(cen, "imersivo", "  "), /if \(on\) \{[^}]*ed\.setAttribute\("aria-modal", "true"\);[\s\S]*\} else \{[^}]*ed\.removeAttribute\("aria-modal"\);/);
  assert.match(corpo(cen, "arrumaLayout", "  "), /classList\.toggle\("ctr-imersivo", modo !== "pc"\);[\s\S]*\bimersivo\(ui\.aberto && modo !== "pc"\);/, "aria-modal só na tela cheia");
  assert.match(corpo(cen, "fechaEditor", "  "), /\bimersivo\(false\);/);
  assert.match(css, /\n\.ctr-editor\.ctr-imersivo \{\s*position: fixed; inset: 0;[^}]*background: var\(--ctr-palco\);[^}]*--surface: #13151b;/, "tela inteira, e escuro nos dois temas");
  assert.equal(css.match(/--ctr-palco:/g).length, 1, "a mesma cor nos dois temas");

  assert.match(fotos, /\bcx\.className = "sfo-cam";/);
  assert.match(fotos, /\bdocument\.body\.appendChild\(cx\);/);
  assert.match(corpo(fotos, "fecha", "    "), /\n {6}cx\.remove\(\);/, "fecha() tira a câmera da página");
  assert.match(css, /\n\.sfo-cam \{ position: fixed; inset: 0;[^}]*background: #000;/, "tela inteira, e escura nos dois temas");
});

// A carta ampliada entra e sai de DENTRO da tela da carta, que é filha do <main> (a carta
// como página) ou do <body> (a folha por cima da lista). Só é avisado quem olha o pai certo.
const avisa = (a, pai) => { const fn = a.reg.filhos.get(pai); if (fn) fn(); };
const lugares = { página: (a) => a.reg.main, folha: (a) => a.ctx.document.body };
function telaDaCarta(a, modo, tela = {}) {
  const foto = { classes: ["cs-lightbox"] };
  a.reg.carta = tela; avisa(a, lugares[modo](a));
  return {
    amplia() { a.reg.telas.add(foto); avisa(a, tela); },
    fechaFoto() { a.reg.telas.delete(foto); avisa(a, tela); },
    fechaTudo() { a.reg.telas.delete(foto); a.reg.carta = null; avisa(a, lugares[modo](a)); }
  };
}

test("barras do sistema: ícone claro com a carta ampliada, na página e na folha", () => {
  for (const modo of Object.keys(lugares)) {
    const a = abre({ tema: "light" }), c = telaDaCarta(a, modo);
    assert.deepEqual(a.reg.barras, ["LIGHT"], `${modo}: a tela da carta segue o tema`);
    c.amplia();
    assert.deepEqual(a.reg.barras, ["LIGHT", "DARK"], `${modo}: ampliou`);
    c.fechaFoto();
    assert.deepEqual(a.reg.barras, ["LIGHT", "DARK", "LIGHT"], `${modo}: fechou só a foto`);
    c.amplia(); c.fechaTudo();
    assert.deepEqual(a.reg.barras.slice(3), ["DARK", "LIGHT"], `${modo}: saiu da carta com a foto aberta`);
    const outra = telaDaCarta(a, modo);
    outra.amplia(); outra.fechaFoto();
    assert.deepEqual(a.reg.barras.slice(5), ["DARK", "LIGHT"], `${modo}: e de novo, em outra carta (a tela é nova)`);
    assert.equal(a.reg.arvore, 0, "a cola não olha a árvore toda: a grade a acordaria a cada leva de cartas");

    for (const op of [{ tema: null }, { tema: "light", recuo: {} }]) {
      const b = abre(op), d = telaDaCarta(b, modo);
      d.amplia(); d.fechaFoto();
      assert.deepEqual(b.reg.barras, ["DARK"], `${modo}: já eram claras, não chama o nativo ${JSON.stringify(op)}`);
    }
  }
});

test("barras do sistema: trocar de tema com a carta ampliada só aparece depois de fechar", () => {
  for (const modo of Object.keys(lugares)) {
    const anoitece = abre({ tema: "light" }), n = telaDaCarta(anoitece, modo);
    n.amplia(); trocaTema(anoitece, null); n.fechaFoto();
    assert.deepEqual(anoitece.reg.barras, ["LIGHT", "DARK"], modo);

    const amanhece = abre({ tema: null }), d = telaDaCarta(amanhece, modo);
    d.amplia(); trocaTema(amanhece, "light");
    assert.deepEqual(amanhece.reg.barras, ["DARK"], `${modo}: continua escura no tema claro`);
    d.fechaFoto();
    assert.deepEqual(amanhece.reg.barras, ["DARK", "LIGHT"], modo);
  }
});

test("barras do sistema: a carta ampliada com o scanner por cima, na volta congelada e com a cola chegando cedo ou tarde", () => {
  for (const modo of Object.keys(lugares)) {
    const a = abre({ tema: "light", semBody: true });
    a.reg.chegaBody();
    const c = telaDaCarta(a, modo);
    c.amplia(); scanner(a, true); scanner(a, false);
    assert.deepEqual(a.reg.barras, ["LIGHT", "DARK"], `${modo}: o scanner fechou, a foto segue aberta`);
    a.reg.pageshow.forEach((fn) => fn({ persisted: true })); // a outra página pintou as barras do jeito dela
    c.fechaFoto();
    assert.deepEqual(a.reg.barras.slice(2), ["DARK", "LIGHT"], modo);

    // A cola vem por <script> solto: a carta pode já estar aberta quando ela chega.
    const tela = {}, tarde = abre({ tema: "light", carta: tela });
    const foto = { classes: ["cs-lightbox"] };
    tarde.reg.telas.add(foto); avisa(tarde, tela);
    assert.deepEqual(tarde.reg.barras, ["LIGHT", "DARK"], "a carta já estava na tela");
  }
});

// O mesmo cuidado das outras: se o shared.js puser a foto em outro lugar, a hora some de novo.
test("barras do sistema: o shared.js amplia e fecha a carta do jeito que a cola espera", () => {
  const js = ler("src/shared.js"), css = ler("styles.css");
  const corpo = (nome) => new RegExp(`\\n {4}function ${nome}\\(.*\\) \\{\\n((?:(?! {4}\\}\\n).*\\n)*)`).exec(js)[1];
  assert.match(corpo("abreZoom"), /const modal = document\.getElementById\("cardPreviewModal"\);[\s\S]*caixa\.className = "cs-lightbox";[\s\S]*\n {6}modal\.appendChild\(caixa\);/);
  assert.match(corpo("fechaZoom"), /querySelector\("#cardPreviewModal \.cs-lightbox"\);\n {6}if \(caixa\) caixa\.remove\(\);/);
  assert.match(js, /const host = modoPagina && document\.querySelector\("main"\);\n {8}if \(host\) host\.insertBefore\(modal, host\.firstChild\); else document\.body\.appendChild\(modal\);/, "filha direta do <main> ou do <body>");
  assert.match(css, /\n\.cs-lightbox \{\s*position: fixed;\s*inset: 0;[^}]*background: rgba\(0, 0, 0, 0\.92\);/, "tela inteira, e escura nos dois temas");
});

test("compartilhar: link e arquivo pela folha do sistema; cancelar não vira download", async () => {
  const a = abre();
  await a.ctx.navigator.share({ title: "Zekrom", text: "t", url: "/games/pokemon" });
  assert.deepEqual({ ...a.reg.share[0] }, { title: "Zekrom", text: "t", url: "https://sleevu.app/games/pokemon" });
  const png = Object.assign(new Blob(["oi"], { type: "image/png" }), { name: "meu/binder?.png" });
  assert.equal(a.ctx.navigator.canShare({ files: [png] }), true);
  await a.ctx.navigator.share({ files: [png] });
  assert.equal(a.reg.gravou[0].path, "exportados/meu_binder_.png");
  assert.equal(a.reg.gravou[0].data, Buffer.from("oi").toString("base64"));
  assert.equal(a.reg.gravou[0].directory, "CACHE");
  assert.deepEqual([...a.reg.share[1].files], ["file:///cache/exportados/meu_binder_.png"]);
  a.reg.cancela = true;
  await a.ctx.navigator.share({ files: [png] }); // não rejeita
  // App antigo, sem o plugin de arquivo: link sim, arquivo não.
  const velho = abre({ sem: ["Filesystem"] });
  assert.equal(velho.ctx.navigator.canShare({ files: [png] }), false);
  assert.equal(velho.ctx.navigator.canShare({ url: "x" }), true);
  assert.equal(abre({ sem: ["Share"] }).ctx.navigator.share, undefined, "sem o plugin, o site copia o link como antes");
});

test("download gerado na página é salvo pela folha do sistema, na página ou solto", async () => {
  const a = abre();
  const u = a.ctx.URL.createObjectURL(new Blob(["a;b"], { type: "text/csv" }));
  const naPagina = new a.Ancora({ href: u, download: "colecao.csv" });
  let barrou = 0;
  a.reg.click({ target: naPagina, preventDefault: () => { barrou++; } });
  a.ctx.URL.revokeObjectURL(u); // o site solta o endereço logo depois do clique
  await espera();
  assert.equal(barrou, 1);
  assert.equal(a.reg.gravou[0].path, "exportados/colecao.csv");
  // Link criado só pra clicar (medalha, portfólio): não está na página.
  new a.Ancora({ href: "data:text/plain,ol%C3%A1", download: "x.txt" }, false).click();
  await espera();
  assert.equal(Buffer.from(a.reg.gravou[1].data, "base64").toString("utf8"), "olá");
  assert.equal(a.reg.baixou, 0);
  // Link comum segue comum.
  new a.Ancora({ href: "https://sleevu.app/x.pdf", download: "x.pdf" }, false).click();
  assert.equal(a.reg.baixou, 1);
});

test("aviso de sem internet: pergunta ao site até ele responder, e abre uma vez só", async () => {
  const js = /<script>([\s\S]*)<\/script>/.exec(ler("mobile/android/app/src/main/res/raw/aviso.html"))[1];
  const roda = (dados) => {
    const r = { idas: [], pedidos: 0, rede: false, timer: null, online: null };
    const el = () => ({});
    const ids = { titulo: el(), texto: el(), acao: el() };
    vm.runInNewContext(js.replace("/*DADOS*/null", JSON.stringify(dados)), {
      navigator: { language: "pt-BR" }, document: { documentElement: {}, getElementById: (i) => ids[i] },
      location: { set href(x) { r.idas.push(x); } }, window: { addEventListener: (n, fn) => { r.online = fn; } },
      setTimeout: (fn) => { r.timer = fn; return 1; }, clearTimeout() { r.timer = null; },
      fetch: async () => { r.pedidos++; if (!r.rede) throw new Error("rede"); }
    });
    return { r, ids };
  };
  const { r, ids } = roda({ tipo: "rede", destino: "https://sleevu.app/games/pokemon" });
  assert.equal(ids.titulo.textContent, "Sem internet");
  r.timer(); await espera(5);
  assert.deepEqual(r.idas, [], "sem rede fica no aviso");
  assert.equal(typeof r.timer, "function", "e marca a próxima tentativa");
  r.rede = true; r.timer(); r.online(); await espera(5);
  assert.deepEqual(r.idas, ["https://sleevu.app/games/pokemon"]);
  const velho = roda({ tipo: "webview", destino: "x" });
  assert.equal(velho.r.timer, null, "WebView velho não se resolve com rede");
});

// theme.js: carimba o app, puxa a cola e escolhe a tela de entrada.
function tema({ href, nativo = true, cookie = "", sessao = makeLocalStorage() }) {
  const u = new URL(href); const r = { attrs: {}, scripts: [], foi: null };
  const ctx = {
    navigator: { userAgent: "Mozilla/5.0 (Linux; Android 17; wv) SleevuApp/1", language: "pt-BR", languages: ["pt-BR"] }, URL, URLSearchParams, console, setTimeout: () => 0, clearTimeout() {},
    location: { origin: u.origin, href: u.href, pathname: u.pathname, search: u.search, hash: u.hash, hostname: u.hostname, replace: (x) => { r.foi = x; } },
    history: { replaceState() {} }, localStorage: makeLocalStorage(), sessionStorage: sessao, matchMedia: () => ({ matches: false, addEventListener() {} }),
    MutationObserver: class { observe() {} disconnect() {} }, addEventListener() {},
    document: { cookie, referrer: "", readyState: "loading", documentElement: { setAttribute: (k, v) => { r.attrs[k] = v; }, getAttribute: (k) => r.attrs[k] ?? null, hasAttribute: (k) => k in r.attrs, removeAttribute() {}, classList: { add() {}, toggle() {} }, style: { setProperty() {} }, dataset: {} },
      createElement: () => ({ setAttribute() {} }), head: { appendChild: (e) => { r.scripts.push(e.src); } }, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} }
  };
  if (nativo) ctx.Capacitor = { isNativePlatform: () => true };
  ctx.window = ctx; vm.createContext(ctx); vm.runInContext(ler("src/theme.js"), ctx);
  return r;
}

test("tela de entrada: abre no Hoje no Sleevu, com ou sem conta; a home de divulgação não aparece no app", () => {
  const conta = "sleevu_session=abc";
  const sessao = makeLocalStorage();
  const r = tema({ href: "https://sleevu.app/hub", cookie: conta, sessao });
  assert.equal(r.attrs["data-iab"], "app");
  assert.ok(r.scripts.includes("/src/app-casca.js"));
  assert.equal(r.foi, "/home");
  assert.equal(tema({ href: "https://sleevu.app/hub", cookie: conta, sessao }).foi, null, "na mesma abertura, o Hub tocado na barra abre o Hub");
  const semConta = makeLocalStorage();
  assert.equal(tema({ href: "https://sleevu.app/hub", sessao: semConta }).foi, "/home");
  assert.equal(tema({ href: "https://sleevu.app/hub", sessao: semConta }).foi, null, "sem conta também: o Jogos da barra abre os Jogos");
  assert.equal(tema({ href: "https://sleevu.app/" }).foi, "/home");
  assert.equal(tema({ href: "https://sleevu.app/", cookie: conta }).foi, "/home");
  assert.equal(tema({ href: "https://sleevu.app/home", cookie: conta }).foi, null, "a própria tela não se manda pra ela mesma");
  assert.equal(tema({ href: "https://sleevu.app/games/pokemon", cookie: conta }).foi, null, "link aberto fica onde está");
  const site = tema({ href: "https://sleevu.app/", nativo: false });
  assert.equal(site.foi, null);
  assert.ok(!site.scripts.includes("/src/app-casca.js"));
});

test("no app: sem anúncio, sem link de pagamento e sem convite de instalar", () => {
  const ads = ler("src/ads.js");
  const guarda = ads.indexOf('getAttribute("data-iab") === "app") return;');
  assert.ok(guarda > 0 && guarda < ads.indexOf('fetch("/data/ads.json")'), "nada de rede de anúncio");
  assert.match(ler("styles.css"), /html\[data-iab="app"\] \.acc-apoio, html\[data-iab="app"\] \.auth-support \{ display: none; \}/);
  const sb = loadShared("", { antes: (s) => { s.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" }; } });
  assert.equal(sb.window.TCGShared.isStandalonePWA(), true);
});

// O painel do Cloudflare conta visita por país. A política e a declaração de
// dados da Play dizem que o app não registra de onde a pessoa vem.
test("o medidor do Cloudflare entra no site e fica fora do app", () => {
  const sb = loadShared("window.__test = { injectCfBeacon };");
  const pede = (nativo) => {
    let entrou = 0;
    sb.location = { hostname: "sleevu.app", pathname: "/", search: "", hash: "", href: "https://sleevu.app/" };
    sb.Capacitor = nativo ? { isNativePlatform: () => true, getPlatform: () => "android" } : undefined;
    sb.document.head.appendChild = () => { entrou++; };
    sb.window.__test.injectCfBeacon();
    return entrou;
  };
  assert.equal(pede(false), 1, "no site continua");
  assert.equal(pede(true), 0, "no app não");
});

test("a cola usa o mesmo Supabase do site", () => {
  const url = (s) => /SUPABASE_URL = "([^"]+)"/.exec(s)[1], chave = (s) => /SUPABASE_KEY = "([^"]+)"/.exec(s)[1];
  const site = ler("src/shared.js"), cola = ler("src/app-casca.js");
  assert.equal(url(cola), url(site));
  assert.equal(chave(cola), chave(site));
});

// O caminho inteiro: o shared.js registra o service worker, e o sw.js se instala naquele
// endereço. O user-agent dele é o mesmo no app e no site, o do WebView puro: foi lido num
// Android 17 em 2027-01-01, sem o "SleevuApp" que a casca põe no da página. O teste de
// antes conferia só o texto da linha, e por isso passou com a cola fora do cache.
async function precache(nativo) {
  const aoCarregar = [], ouvintes = {}, guardou = [];
  let endereco = null, instalou;
  loadShared("", { antes: (s) => {
    if (nativo) s.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" };
    s.addEventListener = (t, fn) => { if (t === "load") aoCarregar.push(fn); };
    s.requestIdleCallback = (fn) => fn();
    s.navigator.serviceWorker = { controller: null, addEventListener() {}, register: async (x) => { endereco = x; } };
  } });
  aoCarregar.forEach((fn) => fn());
  const location = new URL(endereco, "https://sleevu.app/");
  assert.equal(location.pathname, "/sw.js");
  const userAgent = "Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/149.0.0.0 Mobile Safari/537.36";
  vm.runInNewContext(ler("sw.js"), {
    self: { location, navigator: { userAgent }, addEventListener: (t, fn) => { ouvintes[t] = fn; }, skipWaiting() {} },
    URL, Request: class { constructor(x) { this.url = new URL(x, location).href; } },
    fetch: async () => ({ ok: true }), caches: { open: async () => ({ put: async (x) => { guardou.push(x); } }) }
  });
  ouvintes.install({ waitUntil: (p) => { instalou = p; } });
  await instalou;
  return guardou.sort();
}

test("o service worker guarda a cola já na instalação dentro do app, e quem usa o site não a baixa", async () => {
  const app = await precache(true), site = await precache(false);
  assert.ok(site.includes("src/shared.js"), "a instalação de mentira não guardou nada");
  assert.ok(!site.includes("src/app-casca.js"), "o site baixou a cola");
  assert.deepEqual(app.filter((x) => !site.includes(x)), ["src/app-casca.js"], "no app, o mesmo do site e mais a cola");
});

test("a casca: abre o site ao vivo, sem Capgo, e o mesmo id nos três lugares", () => {
  const cfg = JSON.parse(ler("mobile/capacitor.config.json"));
  assert.equal(cfg.appId, "app.sleevu");
  assert.equal(cfg.server.url, "https://sleevu.app/home");
  assert.equal(cfg.server.errorPath, undefined, "a tela de erro pronta cobre a página guardada no aparelho (ClienteDoApp.java)");
  // A abertura e o "Sem internet" são escuros nos dois temas do celular, e ali a cola não chega.
  assert.equal(cfg.plugins.SystemBars.style, "DARK", "hora e botões claros até o site assumir");
  assert.match(ler("mobile/android/app/src/main/res/raw/aviso.html"), /background: #101218/);
  assert.match(ler("mobile/android/app/build.gradle"), /applicationId "app\.sleevu"/);
  assert.match(ler("mobile/ios/App/App.xcodeproj/project.pbxproj"), /PRODUCT_BUNDLE_IDENTIFIER = app\.sleevu;/);
  const deps = JSON.parse(ler("mobile/package.json"));
  for (const [nome, versao] of Object.entries({ ...deps.dependencies, ...deps.devDependencies })) {
    assert.match(versao, /^\d+\.\d+\.\d+$/, `${nome} sem versão fixa`);
    assert.match(nome, /^@capacitor\//, `${nome}: a página enxerga todo plugin do app; plugin novo se discute`);
  }
  const automacao = [...readdirSync(join(RAIZ, ".github/workflows")).map((f) => `.github/workflows/${f}`), "codemagic.yaml", "mobile/package.json"];
  for (const f of automacao) assert.doesNotMatch(ler(f), /capgo/i, `${f} ainda cita o Capgo`);
});

// 2027-01-01: a casca abria em /hub e o theme.js trocava por /home. A cada página o Capacitor
// perguntava pelo viewport-fit=cover, e a pergunta do /hub caía no /home sem <head>: "não", a
// página encolhia e a tela pulava. Repetido 40 vezes por versão na bancada (Android 17).
test("a abertura é uma navegação só, e o recuo das barras não depende de resposta da página", () => {
  const cfg = JSON.parse(ler("mobile/capacitor.config.json")), entrada = new URL(cfg.server.url).pathname;
  const sessao = makeLocalStorage();
  assert.equal(tema({ href: cfg.server.url, sessao }).foi, null, "a tela de entrada não manda pra outra");
  assert.equal(tema({ href: "https://sleevu.app/hub", sessao }).foi, null, "e depois dela o Jogos da barra abre os Jogos");
  const aviso = ler("mobile/android/app/src/main/res/raw/aviso.html");
  assert.deepEqual([...aviso.matchAll(/https:\/\/sleevu\.app[^"]*/g)].map((x) => x[0]), [cfg.server.url, cfg.server.url], "o Sem internet volta pra mesma tela");
  assert.ok(ler(".github/workflows/app-nativo.yml").includes(`c.server.url=process.env.ENDERECO+"${entrada}"`), "a bancada abre a mesma tela");
  assert.ok(ler("mobile/bancada.mjs").includes(`const ENTRADA = "${entrada}";`));
  // Sem a pergunta, o app conta com o cover em TODA página: uma sem ele ficaria com o topo embaixo da hora.
  assert.equal(cfg.plugins.SystemBars.initialViewportFitValueHint, "cover");
  assert.doesNotMatch(ler("mobile/android/app/src/main/java/app/sleevu/ClienteDoApp.java").replace(/\/\/.*$/gm, ""), /super\.onPageCommitVisible/);
  const paginas = ["mobile/android/app/src/main/res/raw/aviso.html", "scripts/prerender-catalog.mjs", "scripts/lib/catalog-stats.mjs", ...readdirSync(RAIZ).filter((f) => f.endsWith(".html"))];
  for (const f of paginas) {
    const metas = [...ler(f).matchAll(/<meta name="viewport"[^>]*>/g)].map((x) => x[0]);
    if (/<html[\s>]/.test(ler(f))) assert.ok(metas.length, `${f} sem viewport`);
    for (const m of metas) assert.match(m, /viewport-fit=cover/, f);
  }
});

test("Android: sessão fora do backup, sem acesso a arquivos do aparelho, e a queda da página não fecha o app", () => {
  const m = ler("mobile/android/app/src/main/AndroidManifest.xml");
  assert.match(m, /android:allowBackup="false"/);
  assert.match(m, /android:dataExtractionRules="@xml\/sem_backup"/);
  assert.match(m, /android:scheme="app\.sleevu" android:host="login"/);
  assert.deepEqual([...m.matchAll(/uses-permission android:name="([^"]+)"/g)].map((x) => x[1]), ["android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE", "android.permission.CAMERA", "android.permission.VIBRATE"]);
  assert.doesNotMatch(ler("mobile/android/app/src/main/res/xml/file_paths.xml"), /<external-path/);
  const cliente = ler("mobile/android/app/src/main/java/app/sleevu/ClienteDoApp.java");
  assert.match(cliente, /onRenderProcessGone[\s\S]*recreate\(\);\s*return true;/);
  assert.ok(existsSync(join(RAIZ, "mobile/android/app/src/main/res/raw/aviso.html")));
  assert.match(ler("mobile/android/app/src/main/java/app/sleevu/MainActivity.java"), /void onPause\(\) \{\s*super\.onPause\(\);\s*CookieManager\.getInstance\(\)\.flush\(\);/, "a sessão recém-criada vai pro disco");
});

// O @capacitor/assets reescreve os dois arquivos quando gera os ícones de novo.
test("ícone do Android: fundo em cor, frente sem recuo, e a versão de uma cor (tema do Android 13)", () => {
  for (const f of ["ic_launcher", "ic_launcher_round"]) {
    const x = ler(`mobile/android/app/src/main/res/mipmap-anydpi-v26/${f}.xml`);
    assert.match(x, /<background android:drawable="@color\/ic_launcher_background"\/>/, f);
    assert.match(x, /<foreground android:drawable="@mipmap\/ic_launcher_foreground"\/>/, f);
    assert.match(x, /<monochrome android:drawable="@mipmap\/ic_launcher_foreground"\/>/, f);
    assert.ok(!/inset/.test(x), f);
  }
});

test("link do site abre no app: os mesmos caminhos no manifesto e no Java, e nunca o /login", () => {
  const filtro = /<intent-filter android:autoVerify="true">([\s\S]*?)<\/intent-filter>/.exec(ler("mobile/android/app/src/main/AndroidManifest.xml"))[1];
  assert.match(filtro, /android:scheme="https" android:host="sleevu\.app"/);
  const manifesto = [...filtro.matchAll(/android:pathPrefix="([^"]+)"/g)].map((m) => m[1]);
  const java = [...(/String\[\] LINKS = \{([\s\S]*?)\};/.exec(ler("mobile/android/app/src/main/java/app/sleevu/MainActivity.java"))[1]).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(manifesto, java);
  const abre = (c) => manifesto.some((p) => c.startsWith(p));
  for (const c of ["/games/pokemon/black-bolt/zekrom-ex-172-86", "/users/fulano", "/deck/x", "/decks", "/collection", "/binders", "/blog/pt/x", "/artist/x"]) assert.ok(abre(c), `${c} devia abrir no app`);
  // O login do app usa o /login no navegador. As páginas que a loja pede e as de
  // servidor também ficam lá.
  for (const c of ["/", "/login", "/delete-account", "/privacy", "/terms", "/parents", "/oauth/x", "/mcp", "/connect-ai", "/admin", "/api/x"]) assert.ok(!abre(c), `${c} não pode abrir no app`);
});

// O Android só abre o link no app se este arquivo disser, com a assinatura do app
// instalado. A Play assina com três chaves (a do Android até o 16, a nova e a
// pós-quântica do 17): faltando uma, os links param de abrir só naqueles celulares.
test("assetlinks.json: só o app da loja, com as três assinaturas da Play", () => {
  const lista = JSON.parse(ler(".well-known/assetlinks.json"));
  assert.equal(lista.length, 1);
  assert.deepEqual(lista[0].relation, ["delegate_permission/common.handle_all_urls"]);
  const { namespace, package_name, sha256_cert_fingerprints: chaves } = lista[0].target;
  // O app.sleevu.teste fica de fora: a chave dele é pública no repositório, e
  // qualquer um assinaria um app que abre os nossos links.
  assert.deepEqual([namespace, package_name], ["android_app", "app.sleevu"]);
  assert.equal(new Set(chaves).size, 3);
  for (const c of chaves) assert.match(c, /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/);
  // A chave de ENVIO (Codemagic) nunca chega ao celular: a Play troca pela dela.
  assert.ok(!chaves.some((c) => c.startsWith("A1:71:0E:")), "chave de envio não é a do app instalado");
});

test("codemagic.yaml: build de loja só por tag, e cada loja tem a sua", () => {
  const cm = ler("codemagic.yaml");
  const eventos = [...cm.matchAll(/events:\n((?:\s+- \w+\n)+)/g)].map((m) => m[1].trim().split(/\s*- /).filter(Boolean).map((s) => s.trim()));
  assert.ok(eventos.length >= 2, "workflows sem gatilho");
  for (const e of eventos) assert.deepEqual(e, ["tag"]);
  // Na mesma tag, o build do iPhone (sem conta da Apple) falhava em toda versão
  // do Android e levava os minutos grátis junto.
  assert.deepEqual([...cm.matchAll(/- pattern: "([^"]+)"/g)].map((m) => m[1]), ["v*", "ios-v*"]);
  assert.match(cm, /VERSAO="\$\{CM_TAG#v\}"[\s\S]*VERSAO="\$\{CM_TAG#ios-v\}"/);
  // Com `working_directory`, caminho relativo não acha o arquivo e o build passa
  // sem entregar nada (1ª tentativa da 1.0.0, 25/12/2026).
  const arquivos = [...cm.matchAll(/artifacts:\n((?:\s+- \S+\n)+)/g)].flatMap((m) => m[1].trim().split(/\s*\n?\s*- /).filter(Boolean));
  assert.ok(arquivos.length >= 2, "workflows sem arquivo pra entregar");
  for (const a of arquivos) assert.match(a, /^(\$CM_BUILD_DIR)?\//, `${a}: caminho relativo`);
});

test("bancada: abre a prévia do commit mais novo que gerou deploy; PR só de mobile/ usa o sleevu.app", async () => {
  assert.equal(previaDaBranch("claude/app-casca-1222"), "https://claude-app-casca-1222.tcg-collector.pages.dev");
  assert.equal(previaDaBranch("claude/colecao-guardada-7f3a-x"), "https://claude-colecao-guardada-7f3a.tcg-collector.pages.dev", "28 caracteres, sem hífen na ponta");
  const ok = { status: "completed", conclusion: "success" }, ruim = { status: "completed", conclusion: "failure" }, indo = { status: "in_progress" };
  let dormiu = 0; const op = { dorme: async () => { dormiu++; } };
  const em = (mapa) => async (sha) => mapa[sha] || [];
  assert.equal(await temPrevia(["a"], em({ a: [ok] }), op), true);
  assert.equal(dormiu, 0);
  // Push só de mobile/ por cima de um que mexeu no site: vale o de baixo.
  assert.equal(await temPrevia(["b", "a"], em({ a: [ok] }), op), true);
  assert.equal(await temPrevia(["b", "a"], em({}), op), false);
  let vez = 0;
  assert.equal(await temPrevia(["a"], async () => (++vez > 3 ? [ok] : [indo]), op), true, "espera o deploy que está rodando");
  await assert.rejects(temPrevia(["a"], em({ a: [ruim] }), op), /não passou/);
  await assert.rejects(temPrevia(["a"], em({ a: [indo] }), op), /20 min/);

  // Na main ela abre o sleevu.app, mas só depois do deploy daquele commit; o que falhou não segura.
  const naMain = (...checks) => {
    const rede = `let n=0;const c=${JSON.stringify(checks)};globalThis.setTimeout=(ok)=>{ok()};globalThis.fetch=async(u)=>{console.error(u);return{ok:true,json:async()=>({check_runs:[c[Math.min(n++,c.length-1)]]})}}`;
    const r = spawnSync(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(rede)}`, join(RAIZ, "mobile/bancada-site.mjs")], { encoding: "utf8", env: { ...process.env, PEDIDO: "", SHA: "", GITHUB_EVENT_NAME: "push", GITHUB_SHA: "abc123", GITHUB_REPOSITORY: "x/y" } });
    return [r.stdout.trim(), r.stderr.split("/commits/abc123/check-runs").length - 1];
  };
  assert.deepEqual(naMain(indo, indo, indo, ok), ["endereco=https://sleevu.app", 4]);
  assert.deepEqual(naMain(ruim), ["endereco=https://sleevu.app", 2]);
});
