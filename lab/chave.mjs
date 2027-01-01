// LABORATÓRIO, não mesclar. A conta que vai junto para o celular novo, de ponta a ponta:
// o plugin (Restaura.java), a parte da página (src/app-casca.js, o arquivo de verdade), o
// servidor de login do Supabase (supabase/auth 2.200.0) rodando nesta máquina e cobrando
// captcha, o script do Turnstile com a chave de TESTE da Cloudflare, e a troca de aparelho
// como o Android Studio faz. Nada daqui toca o projeto de produção: o app abre uma página
// vazia, dele mesmo, e o endereço do Supabase na cola é trocado por um que não existe.
//
// uso: node lab/chave.mjs <pasta de saída>   (APK em apk/app-debug.apk, servidor na 9999)
import { execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const saida = process.argv[2] || "chave";
const AUTH = "http://127.0.0.1:9999", 
  // LOJA=1: o pacote igual ao da loja (encolhido de verdade, sem depuração). A cópia do
  // aparelho em modo de teste só aceita app de depuração, então a parte 3 fica de fora.
  LOJA = !!process.env.LOJA, PKG = LOJA ? "app.sleevu" : "app.sleevu.teste", TELA = `${PKG}/app.sleevu.MainActivity`, APK = LOJA ? "apk/app-release.apk" : "apk/app-debug.apk";
// Chaves públicas de teste do Turnstile (developers.cloudflare.com/turnstile/troubleshooting/testing).
const TS_PASSA = "1x00000000000000000000AA", TS_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
mkdirSync(saida, { recursive: true });

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (args, extra = {}) => { try { return execFileSync("adb", args, { encoding: "utf8", timeout: 180000, maxBuffer: 64e6, stdio: ["pipe", "pipe", "pipe"], ...extra }); } catch (e) { return `ERRO ${e.stdout || ""} ${String(e.stderr || e.message).slice(0, 600)}`; } };
const sh = (c) => String(adb(["shell", c])).trim();
const exige = (cond, porque) => { if (!cond) throw new Error(typeof porque === "string" ? porque : JSON.stringify(porque)); };
async function ate(faz, porque, ms = 45000) {
  const limite = Date.now() + ms; let v;
  while (Date.now() < limite) { try { v = await faz(); if (v) return v; } catch (e) { v = e.message; } await espera(250); }
  throw new Error(`${porque} (${JSON.stringify(v)?.slice(0, 300)})`);
}

// ── a página do app, pelo DevTools ──────────────────────────────────────────
let ws = null, id = 0; const pendentes = new Map();
let recusa = null; // ["GET /passkeys", 503]: o pedido que o servidor "não atende"
let rede = []; // o que a cola pediu ao Supabase: "POST /passkeys/… 200"
const cdp = (method, params = {}) => new Promise((ok, no) => {
  const n = ++id; pendentes.set(n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params }));
  setTimeout(() => { if (pendentes.delete(n)) no(new Error(`tempo: ${method}`)); }, 60000);
});
// O https://auth.invalid da cola é este servidor aqui.
async function desvia({ requestId, request }) {
  const cab = [{ name: "Access-Control-Allow-Origin", value: "https://localhost" }, { name: "Access-Control-Allow-Headers", value: "apikey, authorization, content-type" }, { name: "Access-Control-Allow-Methods", value: "GET, POST, DELETE" }];
  if (request.method === "OPTIONS") return cdp("Fetch.fulfillRequest", { requestId, responseCode: 204, responseHeaders: cab });
  const rota = request.url.replace("https://auth.invalid/auth/v1", ""), autoriza = request.headers.Authorization || request.headers.authorization;
  if (recusa && `${request.method} ${rota}` === recusa[0]) { rede.push(`${recusa[0]} ${recusa[1]}`); return cdp("Fetch.fulfillRequest", { requestId, responseCode: recusa[1], responseHeaders: [...cab, { name: "Content-Type", value: "application/json" }], body: Buffer.from("{}").toString("base64") }); }
  const r = await fetch(AUTH + rota, { method: request.method, headers: { "Content-Type": "application/json", ...(autoriza && { Authorization: autoriza }) }, body: request.postData });
  const corpo = Buffer.from(await r.arrayBuffer());
  rede.push(`${request.method} ${rota.replace(/[0-9a-f-]{36}/, "{id}")} ${r.status}${r.status >= 400 ? ` ${corpo.toString("utf8").slice(0, 160)}` : ""}`);
  await cdp("Fetch.fulfillRequest", { requestId, responseCode: r.status, responseHeaders: [...cab, { name: "Content-Type", value: "application/json" }], body: corpo.toString("base64") });
}
async function conecta() {
  await ate(async () => {
    if (ws) { ws.close(); ws = null; }
    const nome = sh("cat /proc/net/unix").split("\n").filter((l) => l.includes("webview_devtools_remote")).pop()?.split("@").pop().trim();
    if (!nome) return false;
    adb(["forward", "tcp:9333", `localabstract:${nome}`]);
    const alvo = (await (await fetch("http://127.0.0.1:9333/json", { signal: AbortSignal.timeout(4000) })).json()).find((a) => a.type === "page");
    if (!alvo) return false;
    const novo = new WebSocket(alvo.webSocketDebuggerUrl.replace(/ws:\/\/[^/]+/, "ws://127.0.0.1:9333"));
    await new Promise((ok, no) => { novo.onopen = ok; novo.onerror = () => no(new Error("ws")); });
    novo.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.method === "Fetch.requestPaused") return void desvia(d.params).catch((e) => rede.push(`desvio: ${e.message}`));
      const p = pendentes.get(d.id); if (!p) return; pendentes.delete(d.id); if (d.error) p.no(new Error(d.error.message)); else p.ok(d.result);
    };
    ws = novo; return true;
  }, "não conectou na página do app", 90000);
  await cdp("Fetch.enable", { patterns: [{ urlPattern: "https://auth.invalid/*" }] });
  await ate(() => js("document.readyState === 'complete' && !!(window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Restaura)"), "o plugin não está na página");
}
async function js(expression) {
  const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function abre() { sh(`am force-stop ${PKG}`); await espera(800); sh(`am start -W -n ${TELA}`); await conecta(); }
async function foto(nome) { try { writeFileSync(`${saida}/${nome}.png`, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64e6, timeout: 30000 })); } catch (e) { /* sem foto */ } }
// Chama o plugin e devolve { ok, ms, ...resposta } ou { erro, codigo, ms }. O Play Services
// se reinicia sozinho num aparelho recém-ligado: a chamada que cai no meio se repete, como
// a cola faz.
async function plugin(metodo, pedido) {
  for (let vez = 1; ; vez++) {
    const r = await js(`(async () => { const t = performance.now();
      try { const r = await Capacitor.Plugins.Restaura.${metodo}(${pedido === undefined ? "" : JSON.stringify({ pedido: JSON.stringify(pedido) })}); return { ok: true, ms: Math.round(performance.now() - t), ...(r || {}) }; }
      catch (e) { return { erro: String(e && e.message || e), codigo: e && e.code, ms: Math.round(performance.now() - t) }; } })()`);
    if (r.ok || vez === 3) return { ...r, ...(vez > 1 && { tentativas: vez }) };
    quedas.push(`${metodo}: ${r.erro} ${r.codigo || ""}`); await espera(3000);
  }
}
const quedas = [];

// ── a cola de verdade, na página vazia do app ───────────────────────────────
// Muda só o endereço do Supabase, a chave do captcha (a de teste) e um gancho pra saber
// quando ela terminou.
function preparaCola() {
  let t = readFileSync("src/app-casca.js", "utf8").replace(/\r\n/g, "\n");
  const troca = (de, para) => { exige(t.split(de).length === 2, `a cola mudou: ${de}`); t = t.replace(de, () => para); };
  troca("https://dlnalopazitfdgnmdguu.supabase.co", "https://auth.invalid");
  troca("0x4AAAAAAD5d9S3IBkZHZ2-G", TS_PASSA);
  troca("const cuida = (denovo) => cuidaDaChave(denovo).catch(", "const cuida = (denovo) => (window.__cuida = cuidaDaChave(denovo).then(() => 'fim', (e) => { window.__erro = String(e && e.message || e); throw e; })).catch(");
  return t;
}
const COLA = preparaCola();
// Uma página do app. `sessao`: a conta aberta nela (null = ninguém). `abertura`: app fechado
// e aberto de novo. Devolve como a cola terminou e o que ela pediu ao servidor.
async function pagina(sessao, { abertura = false, limpa = false, prazo = 60000, caminho = "/", turnstile = false } = {}) {
  // (limpar e matar o app em seguida perde a limpeza: o WebView grava com segundos de atraso)
  if (abertura) { await abre(); if (limpa) await js("localStorage.clear(), sessionStorage.clear(), 0"); } else { await js(`location.href = '${caminho}', true`).catch(() => {}); await espera(700); await ate(() => js(`location.pathname === '${caminho}' && !location.hash && !window.__cuida && document.readyState === 'complete' && !!window.Capacitor?.Plugins?.Restaura`), "a página não recarregou"); }
  if (turnstile) await js("new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'; s.onload = () => ok(1); s.onerror = () => no(new Error('turnstile')); document.head.append(s); })");
  rede = [];
  await js(`window.TCGShared = { getSession: () => (${JSON.stringify(sessao)}), t: (k) => (k === "login.entering" ? "Entrando…" : k) }; 0`);
  const t0 = Date.now(); await js(`${COLA}\n;0`);
  let fim = null, url = "";
  await ate(async () => {
    url = await js("location.href").catch(() => "");
    if (url.includes("/login#")) { fim = "entrou"; return true; }
    fim = await js("Promise.race([Promise.resolve(window.__cuida).then((v) => v || 'sem gancho', () => 'erro: ' + window.__erro), new Promise((ok) => setTimeout(() => ok(''), 400))])").catch(() => "");
    if (!fim) return false;
    await espera(600); url = await js("location.href").catch(() => url); if (url.includes("/login#")) fim = "entrou"; return true;
  }, "a cola não terminou", prazo);
  return { fim, url, rede: [...rede], ms: Date.now() - t0 };
}
const marca = () => js('JSON.parse(localStorage.getItem("sleevu-app-chave") || "null")');

// ── o servidor de login ─────────────────────────────────────────────────────
async function api(rota, corpo, token, method = "POST") {
  if (/^\/(signup|token|passkeys\/authentication\/options)/.test(rota)) corpo = { ...corpo, gotrue_meta_security: { captcha_token: TS_TOKEN } };
  const r = await fetch(AUTH + rota, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; }
  return { status: r.status, corpo: j };
}
async function novaConta() {
  const s = await api("/signup", { email: `lab-${randomUUID()}@example.com`, password: randomBytes(12).toString("hex") });
  exige(s.status === 200 && s.corpo.access_token, `cadastro ${s.status} ${JSON.stringify(s.corpo).slice(0, 300)}`);
  return { token: s.corpo.access_token, id: s.corpo.user.id, sessao: { access_token: s.corpo.access_token, refresh_token: "x", user: { id: s.corpo.user.id }, ts: Date.now() } };
}
const chavesDe = async (c) => { const r = await api("/passkeys", undefined, c.token, "GET"); exige(r.status === 200, r); return r.corpo; };
const b64 = (s) => Buffer.from(s, "base64url");
const cliente = (cred) => JSON.parse(b64(cred.response.clientDataJSON).toString("utf8"));
function sinais(d) { const f = d[32]; return { presente: !!(f & 1), digital: !!(f & 4), be: !!(f & 8), bs: !!(f & 16), contador: d.readUInt32BE(33) }; }
function autDoRegistro(cred) {
  if (cred.response.authenticatorData) return b64(cred.response.authenticatorData);
  const a = b64(cred.response.attestationObject), i = a.indexOf("authData") + 8; // CBOR: 58 nn | 59 nn nn
  return a[i] === 0x58 ? a.subarray(i + 2) : a.subarray(i + 3);
}
// Uma chave feita aqui mesmo, sem aparelho: é como a conta fica com dez delas.
async function chaveDeMentira(c) {
  const op = await api("/passkeys/registration/options", {}, c.token);
  if (op.status !== 200) return { status: op.status, corpo: op.corpo, onde: "options" };
  const { x, y } = generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "jwk" }), credId = randomBytes(16);
  const cose = Buffer.concat([Buffer.from("a5010203262001215820", "hex"), b64(x), Buffer.from("225820", "hex"), b64(y)]);
  const auth = Buffer.concat([createHash("sha256").update("sleevu.app").digest(), Buffer.from([0x49]), Buffer.alloc(4), Buffer.alloc(16), Buffer.from([0, 16]), credId, cose]);
  const objeto = Buffer.concat([Buffer.from([0xa3, 0x63]), Buffer.from("fmt"), Buffer.from([0x64]), Buffer.from("none"), Buffer.from([0x67]), Buffer.from("attStmt"), Buffer.from([0xa0, 0x68]), Buffer.from("authData"), Buffer.from([0x58, auth.length]), auth]);
  const dados = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: op.corpo.options.challenge, origin: "https://sleevu.app", crossOrigin: false }));
  const cred = { id: credId.toString("base64url"), rawId: credId.toString("base64url"), type: "public-key", response: { clientDataJSON: dados.toString("base64url"), attestationObject: objeto.toString("base64url"), transports: ["internal"] }, clientExtensionResults: {} };
  const v = await api("/passkeys/registration/verify", { challenge_id: op.corpo.challenge_id, credential: cred }, c.token);
  return { status: v.status, corpo: v.corpo, onde: "verify" };
}

const resultado = [];
async function ponto(nome, faz) {
  const t0 = Date.now(); let ok = false, detalhe;
  try { detalhe = await faz(); ok = true; } catch (e) { detalhe = { erro: e.message }; }
  resultado.push({ nome, ok, detalhe, ms: Date.now() - t0 });
  console.log(`${ok ? "✔" : "✖"} ${nome} (${Date.now() - t0} ms) ${JSON.stringify(detalhe) ?? ""}`);
  if (!ok) await foto(`falha-${resultado.length}`);
  writeFileSync(`${saida}/resultado.json`, JSON.stringify({ ambiente, resultado, quedas }, null, 1));
}

const ambiente = {
  pacote: PKG,
  android: sh("getprop ro.build.version.release"), api: sh("getprop ro.build.version.sdk_full") || sh("getprop ro.build.version.sdk"),
  gms: (sh("dumpsys package com.google.android.gms | grep -m1 versionName").match(/versionName=(\S+)/) || [])[1],
  webview: (sh("dumpsys webviewupdate | grep -m1 'Current WebView package'").match(/, ([^)]+)\)/) || [])[1],
  contaGoogle: sh("dumpsys account | grep -c 'Account {.*com.google'"), hash: process.env.HASH_APP
};
console.log(JSON.stringify(ambiente));
sh("logcat -G 16M");

const DESAFIO = () => ({ challenge: randomBytes(32).toString("base64url"), rpId: "sleevu.app", userVerification: "preferred" });
let ana = null, bia = null;

// ── 1. o plugin e o servidor, sem a cola ────────────────────────────────────
await ponto("servidor de login de pé, com passkey ligada e cobrando captcha", async () => {
  await ate(async () => (await api("/health", undefined, null, "GET")).status === 200, "o servidor não respondeu", 60000);
  const r = await fetch(`${AUTH}/passkeys/authentication/options`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  exige(r.status >= 400, "não cobrou o captcha"); const recusa = await r.json();
  ana = await novaConta(); return { semCaptcha: `${r.status} ${recusa.error_code || recusa.msg}` };
});
await ponto("plugin: sem chave responde vazio; cria, o Supabase aceita, e ela devolve a mesma conta", async () => {
  await abre();
  const nada = await plugin("apaga"); exige(nada.ok, { apagarSemChave: nada });
  const vazio = await plugin("le", DESAFIO()); exige(vazio.ok && !vazio.resposta, vazio);
  const op = await api("/passkeys/registration/options", {}, ana.token); exige(op.status === 200, op); delete op.corpo.options.excludeCredentials;
  const c = await plugin("cria", op.corpo.options); exige(c.ok, c); const cred = JSON.parse(c.resposta);
  const v = await api("/passkeys/registration/verify", { challenge_id: op.corpo.challenge_id, credential: cred }, ana.token); exige(v.status < 300, v);
  const od = await api("/passkeys/authentication/options", {}); exige(od.status === 200, od);
  const l = await plugin("le", od.corpo.options); exige(l.ok && l.resposta, l);
  const e = await api("/passkeys/authentication/verify", { challenge_id: od.corpo.challenge_id, credential: JSON.parse(l.resposta) }); exige(e.corpo.user?.id === ana.id && e.corpo.refresh_token, e);
  const a = await plugin("apaga"); exige(a.ok, a); const fim = await plugin("le", DESAFIO()); exige(fim.ok && !fim.resposta, fim);
  await api(`/passkeys/${v.corpo.id}`, undefined, ana.token, "DELETE");
  return { ms: { apagarSemChave: nada.ms, vazio: vazio.ms, cria: c.ms, le: l.ms, apaga: a.ms }, nuvem: c.nuvem, origemCerta: cliente(cred).origin === `android:apk-key-hash:${process.env.HASH_APP}`, sinais: sinais(autDoRegistro(cred)) };
});

// ── 2. a cola de verdade ────────────────────────────────────────────────────
await ponto("cola: aparelho sem chave e ninguém na conta: uma pergunta por abertura, nada de rede", async () => {
  const a = await pagina(null, { abertura: true, limpa: true }); exige(a.fim === "fim" && !a.rede.length, a);
  const feita = await js('sessionStorage.getItem("sleevu-app-chave")'); exige(feita === "1", `sessão: ${feita}`);
  const b = await pagina(null); exige(b.fim === "fim" && !b.rede.length, b);
  return { primeira: a.ms, segunda: b.ms, marca: await marca() };
});
await ponto("cola: quem está na conta ganha a chave, uma vez só", async () => {
  const a = await pagina(ana.sessao); exige(a.fim === "fim", a);
  const lista = await chavesDe(ana), m = await marca(); exige(lista.length === 1 && m.conta === ana.id && m.id === lista[0].id, { a, lista, m });
  const b = await pagina(ana.sessao, { abertura: true }); exige(!b.rede.length, b);
  return { ms: a.ms, rede: a.rede, modelo: lista[0], dias: Math.round((m.volta - Date.now()) / 864e5) };
});
await ponto("cola: celular novo (memória do app vazia, chave no aparelho): entra sozinha pelo captcha", async () => {
  const a = await pagina(null, { abertura: true, limpa: true }); exige(a.fim === "entrou", a);
  const p = new URLSearchParams(a.url.split("#")[1]), eu = await api("/user", undefined, p.get("access_token"), "GET"); exige(eu.corpo.id === ana.id && p.get("refresh_token"), eu);
  const turnstile = await js("!!document.querySelector('script[src*=turnstile]')").catch(() => "página nova");
  const destino = await js('localStorage.getItem("tcg-login-return")'); exige(destino === "/", `destino: ${destino}`);
  return { ms: a.ms, rede: a.rede, turnstile, destino, recado: await js('sessionStorage.getItem("sleevu-app-chave")') };
});
await ponto("cola: na tela de entrar, com o Turnstile já carregado, a chave também entra", async () => {
  await abre(); await js("localStorage.clear(), sessionStorage.clear(), 0");
  const a = await pagina(null, { caminho: "/login", turnstile: true }); exige(a.fim === "entrou", a);
  const eu = await api("/user", undefined, new URLSearchParams(a.url.split("#")[1]).get("access_token"), "GET"); exige(eu.corpo.id === ana.id, eu);
  const destino = await js('localStorage.getItem("tcg-login-return")'); exige(destino === null, `destino: ${destino}`);
  return { ms: a.ms, rede: a.rede };
});
await ponto("cola: 90 dias depois troca a chave, e o Supabase esquece a antiga", async () => {
  const [velha] = await chavesDe(ana);
  await js(`localStorage.setItem("sleevu-app-chave", ${JSON.stringify(JSON.stringify({ conta: ana.id, id: velha.id, volta: Date.now() - 864e5 }))}), 0`);
  const a = await pagina(ana.sessao); exige(a.fim === "fim", a);
  const lista = await chavesDe(ana); exige(lista.length === 1 && lista[0].id !== velha.id && (await marca()).id === lista[0].id, { a, lista });
  return { ms: a.ms, rede: a.rede, usadaEm: velha.last_used_at ?? "campo não veio" };
});
await ponto("cola: saiu da conta, ninguém volta sozinho; entrou de novo, ganha outra", async () => {
  const s = await pagina(null); exige(s.fim === "fim" && !s.rede.length, s);
  const m = await marca(); exige(!m.conta && m.id, m);
  const v = await plugin("le", DESAFIO()); exige(v.ok && !v.resposta, v);
  const n = await pagina(null, { abertura: true }); exige(n.fim === "fim" && !n.rede.length, n);
  const e = await pagina(ana.sessao); exige(e.fim === "fim", e); const lista = await chavesDe(ana); exige(lista.length === 1 && lista[0].id !== m.id, { e, lista });
  return { sair: s.ms, volta: e.rede };
});
await ponto("cola: outra conta por cima, e a criação falha: a chave da primeira sai do aparelho", async () => {
  const antes = await plugin("le", DESAFIO()); exige(antes.resposta, "não havia chave");
  bia = await novaConta(); recusa = ["GET /passkeys", 503]; const a = await pagina(bia.sessao); recusa = null;
  const depois = await plugin("le", DESAFIO()), m = await marca(); exige(a.rede.length === 1 && depois.ok && !depois.resposta && m.conta === bia.id, { a, depois, m });
  await js(`localStorage.setItem("sleevu-app-chave", ${JSON.stringify(JSON.stringify({ conta: bia.id, id: m.id }))}), 0`); // passou o dia
  return { rede: a.rede, horas: Math.round((m.volta - Date.now()) / 36e5) };
});
await ponto("cola: outra conta no mesmo aparelho fica com a chave dela", async () => {
  const a = await pagina(bia.sessao); const lista = await chavesDe(bia), m = await marca();
  exige(lista.length === 1 && m.conta === bia.id && m.id === lista[0].id, { a, lista, m });
  const e = await pagina(null, { abertura: true, limpa: true }); exige(e.fim === "entrou", e);
  const eu = await api("/user", undefined, new URLSearchParams(e.url.split("#")[1]).get("access_token"), "GET"); exige(eu.corpo.id === bia.id, "entrou na conta errada");
  return { fim: a.fim, rede: a.rede };
});
await ponto("cola: conta com dez chaves abre espaço para a nova", async () => {
  const caio = await novaConta(); let n = 0, cheia;
  for (; n < 12; n++) { const k = await chaveDeMentira(caio); if (k.status >= 300) { cheia = k; break; } }
  const antes = (await chavesDe(caio)).map((k) => k.id); await js("localStorage.clear(), 0");
  const a = await pagina(caio.sessao); const depois = (await chavesDe(caio)).map((k) => k.id), m = await marca();
  exige(a.fim === "fim" && depois.length === 9 && depois.includes(m.id), { n, cheia, a, depois: depois.length });
  return { cabem: n, naSeguinte: `${cheia?.onde} ${cheia?.status} ${cheia?.corpo?.error_code || JSON.stringify(cheia?.corpo)}`, sairam: antes.filter((k) => !depois.includes(k)).length };
});
await ponto("cola: chave que o Supabase não conhece mais sai do aparelho e não atrapalha", async () => {
  const dora = await novaConta(); await js("localStorage.clear(), 0"); await pagina(dora.sessao); const [k] = await chavesDe(dora); exige(k, "não criou");
  await api(`/passkeys/${k.id}`, undefined, dora.token, "DELETE");
  const a = await pagina(null, { abertura: true, limpa: true }); exige(a.fim.startsWith("erro") && a.rede.some((r) => /verify 4/.test(r)), a);
  const v = await plugin("le", DESAFIO()); exige(v.ok && !v.resposta, "a chave ficou"); return { fim: a.fim, rede: a.rede };
});

// ── 3. a troca de celular, como o Android Studio faz ────────────────────────
// (platform/tools/base/backup: BackupServiceImpl.kt e AbstractAdbServices.kt)
const URI = "content://com.google.android.gms.fileprovider/backup_testing_flows/", ARQUIVOS = ["restore_token_file", "pm_backup", "app_backup", "auth_backup"];
const D2D = ["com.google.android.gms/.backup.component.D2dTransportService", "com.google.android.gms/.backup.migrate.service.D2dTransport"], NUVEM = ["com.google.android.gms/.backup.BackupTransportService", "com.google.android.gms/.backup.BackupTransportService"];
const transporte = () => (sh("bmgr --user 0 list transports").split("\n").find((l) => /^\s*\*/.test(l)) || "").replace(/^\s*\*\s*/, "").trim();
// O Play Services devolve o transporte da nuvem quando bem entende (na 1ª rodada, 0,9 s
// depois do init): escolhe e confere.
async function escolhe([componente, classe], vezes = 8) {
  for (let i = 0; i < vezes; i++) { sh(`bmgr --user 0 transport -c ${componente}`); if (transporte() === classe) { await espera(400); if (transporte() === classe) return i; } await espera(700); }
  throw new Error(`o transporte ficou em ${transporte()}`);
}
async function modoDeTeste() {
  const d = { ligou: sh("bmgr --user 0 enable true").split("\n").pop() }; sh("settings put --user 0 secure backup_enable_testing_flows 1");
  await escolhe(D2D); d.inicio = sh(`bmgr --user 0 init ${D2D[1]}`).split("\n").pop(); d.depoisDoInicio = transporte(); return d;
}
const bolsa = {};
if (!LOJA) {
// O Android 17 mais novo só aceita a cópia de teste com o Play Services 26.33.30 ou mais novo. A imagem traz o
// 26.32.37, que se atualiza sozinho uns minutos depois de ligar (26/12/2026: no meio da rodada). Espera por ele.
const playServices = () => (sh("dumpsys package com.google.android.gms | grep -m1 versionName").match(/versionName=(\d+)\.(\d+)\.(\d+)/) || []).slice(1).map(Number);
const serve = ([a = 0, b = 0, c = 0]) => a * 1e6 + b * 1e3 + c >= 26033030;
if (Number(sh("getprop ro.build.version.sdk_full")) >= 37.2 && !serve(playServices())) {
  const t0 = Date.now(); while (!serve(playServices()) && Date.now() - t0 < 15 * 60000) await espera(10000);
  console.log(`Play Services ${playServices().join(".")} depois de ${Math.round((Date.now() - t0) / 1000)} s`);
  if (serve(playServices())) await espera(30000); // ele reinicia ao se atualizar
}
await ponto("cópia do aparelho leva a chave", async () => {
  await js("localStorage.clear(), 0"); const a = await pagina(ana.sessao); exige(a.fim === "fim", a);
  sh("input keyevent 3"); await espera(1500); // app parado à força não entra na cópia; no fundo, entra
  let d; const tentativas = [];
  for (let vez = 1; vez <= 3 && !bolsa.auth_backup; vez++) {
  d = { ...(await modoDeTeste()), vez };
  for (let i = 0; i < 4; i++) {
    d.escolhas = await escolhe(D2D); sh("settings put --user 0 secure backup_testing_flows_type 0");
    const s = sh(`bmgr --user 0 backupnow @pm@ ${PKG} --non-incremental --monitor-verbose`); tentativas.push(s, `transporte depois: ${transporte()}`); d.copia = s.split("\n").slice(-1)[0];
    if (/Success/.test(d.copia)) break; await espera(2000);
  }
  writeFileSync(`${saida}/copia.txt`, tentativas.join("\n====\n"));
  for (const n of ARQUIVOS) {
    const x = execFileSync("adb", ["exec-out", `content read --user 0 --uri ${URI}${n}`], { maxBuffer: 64e6, timeout: 60000 });
    if (!/^Error/.test(x.subarray(0, 40).toString())) bolsa[n] = x; d[n] = bolsa[n] ? x.length : x.toString().slice(0, 160);
  }
  sh("settings put --user 0 secure backup_enable_testing_flows 0");
  }
  await escolhe(NUVEM).catch(() => {});
  exige(bolsa.restore_token_file?.length && bolsa.auth_backup?.length, d); return d;
});
await ponto("aparelho novo, sem a cópia: abre fora da conta, como hoje", async () => {
  sh(`pm uninstall ${PKG}`); const i = String(adb(["install", "-r", APK])).trim().split("\n").pop(); exige(/Success/.test(i), i);
  const a = await pagina(null, { abertura: true }); exige(a.fim === "fim" && !a.rede.length, a); return { ms: a.ms };
});
await ponto("aparelho novo, com a cópia: o app abre e a conta volta sozinha", async () => {
  exige(bolsa.auth_backup, "sem a cópia do passo anterior");
  let d = {}, s = "";
  const volta = async (apk) => {
  sh(`pm uninstall ${PKG}`); const inst = String(adb(["install", "-r", apk])).trim().split("\n").pop(); exige(/Success/.test(inst), inst);
  d = await modoDeTeste(); await escolhe(NUVEM);
  for (const n of ARQUIVOS) if (bolsa[n]) d[n] = String(adb(["shell", `content write --user 0 --uri ${URI}${n}`], { input: bolsa[n] })).trim() || "ok";
  const cru = bolsa.restore_token_file.toString("utf8").trim(), token = /^\d+$/.test(cru) ? BigInt(cru).toString(16) : cru; d.token = cru.length;
  sh("settings put --user 0 secure backup_testing_flows_type 0");
  s = sh(`bmgr --user 0 restore ${token} ${PKG} --monitor-verbose`); writeFileSync(`${saida}/volta-${apk.replace(/\W+/g, "-")}.txt`, s); d.volta = (s.match(/restoreStarting.*|restoreFinished.*/g) || []).join(", ");
  sh("settings put --user 0 secure backup_enable_testing_flows 0");
  };
  await volta(APK);
  // O modo de teste pede Play Services 26.33.30 neste Android, e a imagem traz um mais velho:
  // ele trata a volta como cópia de nuvem e pula app com allowBackup="false". Aí, e só aí, a
  // volta é no mesmo app com ele ligado. Numa troca de verdade o valor não importa.
  if (/restoreStarting: 0 /.test(s)) { const antes = d.volta; await volta("apk/app-copia.apk"); d.semBackupLigado = antes; }
  const antes = (await chavesDe(ana)).map((k) => k.id);
  const a = await pagina(null, { abertura: true }); Object.assign(d, { fim: a.fim, rede: a.rede, ms: a.ms }); exige(a.fim === "entrou", d);
  const eu = await api("/user", undefined, new URLSearchParams(a.url.split("#")[1]).get("access_token"), "GET"); exige(eu.corpo.id === ana.id, "conta errada");
  // Já na conta, este aparelho cria a chave dele; a do antigo continua valendo.
  const b = await pagina(ana.sessao); const depois = (await chavesDe(ana)).map((k) => k.id); exige(b.fim === "fim" && antes.every((k) => depois.includes(k)) && depois.length === antes.length + 1, { b, antes: antes.length, depois: depois.length });
  return d;
});
}
await foto("fim");

writeFileSync(`${saida}/logcat.txt`, String(adb(["logcat", "-d", "-v", "time"])).split("\n").filter((l) => /sleevu|credential|blockstore|restore|Restaura|AndroidRuntime|Transport|BackupManager|PFTBT|Backup  /i.test(l)).slice(-9000).join("\n"));
const falhas = resultado.filter((r) => !r.ok); console.log(`\n${resultado.length - falhas.length}/${resultado.length}${quedas.length ? `  quedas: ${quedas.join(" | ")}` : ""}`);
process.exit(falhas.length ? 1 : 0);
