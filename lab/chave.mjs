// LABORATÓRIO, não mesclar. A chave do Restore Credentials (Restaura.java) contra o
// servidor de login do Supabase (supabase/auth 2.200.0) rodando nesta máquina. Nada
// daqui toca o projeto de produção: o app abre uma página vazia, dele mesmo.
//
// uso: node lab/chave.mjs <pasta de saída>   (APK em apk/app-debug.apk, servidor na 9999)
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

const saida = process.argv[2] || "chave";
const AUTH = "http://127.0.0.1:9999", PKG = "app.sleevu.teste", TELA = `${PKG}/app.sleevu.MainActivity`, APK = "apk/app-debug.apk";
mkdirSync(saida, { recursive: true });

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (args, extra = {}) => { try { return execFileSync("adb", args, { encoding: "utf8", timeout: 180000, maxBuffer: 64e6, stdio: ["pipe", "pipe", "pipe"], ...extra }); } catch (e) { return `ERRO ${e.stdout || ""} ${String(e.stderr || e.message).slice(0, 600)}`; } };
const sh = (c) => String(adb(["shell", c])).trim();
const exige = (cond, porque) => { if (!cond) throw new Error(porque); };
async function ate(faz, porque, ms = 45000) {
  const limite = Date.now() + ms; let v;
  while (Date.now() < limite) { try { v = await faz(); if (v) return v; } catch (e) { v = e.message; } await espera(250); }
  throw new Error(`${porque} (${JSON.stringify(v)?.slice(0, 300)})`);
}

// ── a página do app, pelo DevTools ──────────────────────────────────────────
let ws = null, id = 0; const pendentes = new Map();
const cdp = (method, params = {}) => new Promise((ok, no) => {
  const n = ++id; pendentes.set(n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params }));
  setTimeout(() => { if (pendentes.delete(n)) no(new Error(`tempo: ${method}`)); }, 60000);
});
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
    novo.onmessage = (m) => { const d = JSON.parse(m.data), p = pendentes.get(d.id); if (!p) return; pendentes.delete(d.id); if (d.error) p.no(new Error(d.error.message)); else p.ok(d.result); };
    ws = novo; return true;
  }, "não conectou na página do app", 90000);
  await ate(() => js("!!(window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Restaura)"), "o plugin não está na página");
}
async function js(expression) {
  const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function abre() { sh(`am force-stop ${PKG}`); await espera(800); sh(`am start -W -n ${TELA}`); await conecta(); }
// Chama o plugin e devolve { ok, ms, ...resposta } ou { erro, codigo, ms }.
const plugin = (metodo, pedido) => js(`(async () => { const t = performance.now();
  try { const r = await Capacitor.Plugins.Restaura.${metodo}(${pedido === undefined ? "" : JSON.stringify({ pedido: JSON.stringify(pedido) })}); return { ok: true, ms: Math.round(performance.now() - t), ...(r || {}) }; }
  catch (e) { return { erro: String(e && e.message || e), codigo: e && e.code, ms: Math.round(performance.now() - t) }; } })()`);

// ── o servidor de login ─────────────────────────────────────────────────────
async function api(rota, corpo, token, method = "POST") {
  const r = await fetch(AUTH + rota, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; }
  return { status: r.status, corpo: j };
}
const b64 = (s) => Buffer.from(s, "base64url");
const cliente = (cred) => JSON.parse(b64(cred.response.clientDataJSON).toString("utf8"));
function sinais(d) { const f = d[32]; return { presente: !!(f & 1), digital: !!(f & 4), be: !!(f & 8), bs: !!(f & 16), contador: d.readUInt32BE(33) }; }
function autDoRegistro(cred) {
  if (cred.response.authenticatorData) return b64(cred.response.authenticatorData);
  const a = b64(cred.response.attestationObject), i = a.indexOf("authData") + 8; // CBOR: 58 nn | 59 nn nn
  return a[i] === 0x58 ? a.subarray(i + 2) : a.subarray(i + 3);
}

const resultado = [];
async function ponto(nome, faz) {
  const t0 = Date.now(); let ok = false, detalhe;
  try { detalhe = await faz(); ok = true; } catch (e) { detalhe = { erro: e.message }; }
  resultado.push({ nome, ok, detalhe, ms: Date.now() - t0 });
  console.log(`${ok ? "✔" : "✖"} ${nome} (${Date.now() - t0} ms) ${JSON.stringify(detalhe) ?? ""}`);
  writeFileSync(`${saida}/resultado.json`, JSON.stringify({ ambiente, resultado }, null, 1));
}

const ambiente = {
  android: sh("getprop ro.build.version.release"), api: sh("getprop ro.build.version.sdk"),
  gms: (sh("dumpsys package com.google.android.gms | grep -m1 versionName").match(/versionName=(\S+)/) || [])[1],
  gmsCodigo: (sh("dumpsys package com.google.android.gms | grep -m1 versionCode").match(/versionCode=(\d+)/) || [])[1],
  contaGoogle: sh("dumpsys account | grep -c 'Account {.*com.google'"), hash: process.env.HASH_APP
};
console.log(JSON.stringify(ambiente));

let conta = null;           // { token, id }
let ultima = null;          // a última credencial criada no aparelho
async function registra({ semLista = true } = {}) {
  const op = await api("/passkeys/registration/options", {}, conta.token);
  exige(op.status === 200, `options ${op.status} ${JSON.stringify(op.corpo)}`);
  const pedido = { ...op.corpo.options }; if (semLista) delete pedido.excludeCredentials;
  const r = await plugin("cria", pedido);
  if (!r.ok) return { op: op.corpo, r };
  const cred = JSON.parse(r.resposta);
  const v = await api("/passkeys/registration/verify", { challenge_id: op.corpo.challenge_id, credential: cred }, conta.token);
  if (v.status < 300) ultima = cred.id;
  return { op: op.corpo, r, cred, v };
}
async function entraPelaChave() {
  const op = await api("/passkeys/authentication/options", {});
  exige(op.status === 200, `options ${op.status} ${JSON.stringify(op.corpo)}`);
  const r = await plugin("le", op.corpo.options);
  if (!r.ok || !r.resposta) return { r };
  const cred = JSON.parse(r.resposta);
  const v = await api("/passkeys/authentication/verify", { challenge_id: op.corpo.challenge_id, credential: cred });
  return { op: op.corpo, r, cred, v };
}

await ponto("servidor de login de pé, com passkey ligada", async () => {
  await ate(async () => (await api("/health", undefined, null, "GET")).status === 200, "o servidor não respondeu", 60000);
  const s = await api("/signup", { email: `lab-${randomUUID()}@example.com`, password: randomBytes(12).toString("hex") });
  exige(s.status === 200 && s.corpo.access_token, `cadastro ${s.status} ${JSON.stringify(s.corpo).slice(0, 300)}`);
  conta = { token: s.corpo.access_token, id: s.corpo.user.id };
  return { conta: "criada" };
});

await ponto("aparelho sem chave responde vazio, sem erro e sem abrir tela", async () => {
  await abre();
  const r = await plugin("le", { challenge: randomBytes(32).toString("base64url"), rpId: "sleevu.app", allowCredentials: [], userVerification: "preferred" });
  exige(r.ok && !r.resposta, JSON.stringify(r));
  return r;
});

await ponto("entrou na conta: o app cria a chave e o Supabase guarda", async () => {
  const x = await registra();
  if (!x.cred) throw new Error(`cria: ${JSON.stringify(x.r)}`);
  writeFileSync(`${saida}/registro.json`, JSON.stringify({ pedido: x.op, resposta: x.cred, servidor: x.v }, null, 1));
  const d = { ms: x.r.ms, nuvem: x.r.nuvem, origem: cliente(x.cred).origin, sinais: sinais(autDoRegistro(x.cred)), servidor: x.v.status, corpo: x.v.corpo };
  exige(x.v.status < 300, `o Supabase recusou: ${JSON.stringify(d)}`);
  exige(d.origem === `android:apk-key-hash:${process.env.HASH_APP}`, `origem ${d.origem}`);
  return d;
});

await ponto("a chave devolve a conta, depois de fechar e abrir o app", async () => {
  await abre();
  const x = await entraPelaChave();
  if (!x.cred) throw new Error(`le: ${JSON.stringify(x.r)}`);
  writeFileSync(`${saida}/entrada.json`, JSON.stringify({ pedido: x.op, resposta: x.cred, servidor: { status: x.v.status, tipo: typeof x.v.corpo.access_token } }, null, 1));
  const d = { ms: x.r.ms, sinais: sinais(b64(x.cred.response.authenticatorData)), servidor: x.v.status, mesmaConta: x.v.corpo.user?.id === conta.id, temRefresh: !!x.v.corpo.refresh_token, erro: x.v.status < 300 ? undefined : x.v.corpo };
  exige(d.mesmaConta && d.temRefresh, JSON.stringify(d));
  return d;
});

await ponto("com desafio inventado o aparelho também responde: dá pra perguntar antes do captcha", async () => {
  const r = await plugin("le", { challenge: randomBytes(32).toString("base64url"), rpId: "sleevu.app", allowCredentials: [], userVerification: "preferred" });
  exige(r.ok && r.resposta, JSON.stringify(r)); return { ms: r.ms };
});

await ponto("criar de novo troca a chave do aparelho (e o que a lista de exclusão faz)", async () => {
  const antes = ultima, comLista = await registra({ semLista: false });
  const d = { comLista: comLista.cred ? "criou" : comLista.r };
  if (!comLista.cred) { const x = await registra(); exige(x.cred && x.v.status < 300, JSON.stringify(x.r)); }
  exige(ultima !== antes, "não criou outra");
  const x = await entraPelaChave(); exige(x.cred, JSON.stringify(x.r));
  d.leANova = x.cred.id === ultima; d.servidor = x.v.status;
  const lista = await api("/passkeys", undefined, conta.token, "GET"); d.noServidor = Array.isArray(lista.corpo) ? lista.corpo.length : lista;
  exige(d.leANova && d.servidor < 300, JSON.stringify(d)); return d;
});

// ── a troca de celular, como o Android Studio faz ───────────────────────────
// (platform/tools/base/backup: BackupServiceImpl.kt e AbstractAdbServices.kt)
const URI = "content://com.google.android.gms.fileprovider/backup_testing_flows/", ARQUIVOS = ["restore_token_file", "pm_backup", "app_backup", "auth_backup"];
const D2D = "com.google.android.gms/.backup.migrate.service.D2dTransport", D2D_C = "com.google.android.gms/.backup.component.D2dTransportService", NUVEM = "com.google.android.gms/.backup.BackupTransportService";
const bolsa = {};
await ponto("cópia do aparelho leva a chave", async () => {
  const d = {};
  d.ligou = sh("bmgr --user 0 enable true"); sh("settings put --user 0 secure backup_enable_testing_flows 1");
  d.transporte = sh(`bmgr --user 0 transport -c ${D2D_C}`); d.inicio = sh(`bmgr --user 0 init ${D2D}`).split("\n").pop();
  sh("settings put --user 0 secure backup_testing_flows_type 0");
  await abre(); sh("input keyevent 3"); await espera(1500); // no Android 17 app parado não entra na cópia
  const s = sh(`bmgr --user 0 backupnow @pm@ ${PKG} --non-incremental --monitor-verbose`); writeFileSync(`${saida}/copia.txt`, s); d.copia = s.split("\n").slice(-1)[0];
  for (const a of ARQUIVOS) {
    const x = execFileSync("adb", ["exec-out", `content read --user 0 --uri ${URI}${a}`], { maxBuffer: 64e6, timeout: 60000 });
    if (!/^Error/.test(x.subarray(0, 40).toString())) bolsa[a] = x; d[a] = bolsa[a] ? x.length : x.toString().slice(0, 200);
  }
  exige(bolsa.restore_token_file?.length && bolsa.auth_backup?.length, JSON.stringify(d)); return d;
});

await ponto("aparelho novo, sem a cópia: não há chave", async () => {
  sh(`pm uninstall ${PKG}`); const i = String(adb(["install", "-r", APK])).trim().split("\n").pop(); exige(/Success/.test(i), i);
  await abre();
  const r = await plugin("le", { challenge: randomBytes(32).toString("base64url"), rpId: "sleevu.app", allowCredentials: [], userVerification: "preferred" });
  exige(r.ok && !r.resposta, JSON.stringify(r)); return r;
});

await ponto("aparelho novo, com a cópia: o app abre e a conta volta sozinha", async () => {
  const d = {};
  exige(bolsa.auth_backup, "sem a cópia do passo anterior");
  sh(`bmgr --user 0 transport -c ${NUVEM}`);
  for (const a of ARQUIVOS) if (bolsa[a]) d[a] = String(adb(["shell", `content write --user 0 --uri ${URI}${a}`], { input: bolsa[a] })).trim() || "ok";
  const token = BigInt(bolsa.restore_token_file.toString("utf8").trim()).toString(16);
  sh("settings put --user 0 secure backup_testing_flows_type 0"); sh(`pm clear --user 0 ${PKG}`);
  const s = sh(`bmgr --user 0 restore ${token} ${PKG} --monitor-verbose`); writeFileSync(`${saida}/volta.txt`, s); d.volta = s.split("\n").slice(-1)[0];
  await abre();
  const x = await entraPelaChave(); if (!x.cred) throw new Error(`${JSON.stringify(d)} le: ${JSON.stringify(x.r)}`);
  Object.assign(d, { ms: x.r.ms, mesmaChave: x.cred.id === ultima, servidor: x.v.status, mesmaConta: x.v.corpo.user?.id === conta.id });
  exige(d.mesmaConta, JSON.stringify(d)); return d;
});

await ponto("com bloqueio de tela, a chave pode ir pra nuvem?", async () => {
  const d = { pin: sh("locksettings set-pin 1234") };
  const x = await registra(); d.r = x.cred ? { nuvem: x.r.nuvem, ms: x.r.ms } : x.r; d.servidor = x.v?.status;
  d.semPin = sh("locksettings clear --old 1234"); exige(x.cred, JSON.stringify(d)); return d;
});

await ponto("saiu da conta: a chave some do aparelho e do servidor", async () => {
  const a = await plugin("apaga"); exige(a.ok, JSON.stringify(a));
  const x = await entraPelaChave(); exige(x.r.ok && !x.cred, `ainda responde: ${JSON.stringify(x.r)}`);
  const lista = (await api("/passkeys", undefined, conta.token, "GET")).corpo;
  for (const k of lista) { const r = await api(`/passkeys/${k.id}`, undefined, conta.token, "DELETE"); exige(r.status < 300, `apagar ${r.status} ${JSON.stringify(r.corpo)}`); }
  const depois = (await api("/passkeys", undefined, conta.token, "GET")).corpo; exige(depois.length === 0, JSON.stringify(depois));
  return { ms: a.ms, haviaNoServidor: lista.length, modelo: lista[0] };
});

await ponto("chave apagada no servidor não devolve a conta", async () => {
  const x = await registra(); exige(x.cred && x.v.status < 300, JSON.stringify(x.r));
  await api(`/passkeys/${x.v.corpo.id}`, undefined, conta.token, "DELETE");
  const y = await entraPelaChave(); exige(y.cred, JSON.stringify(y.r)); exige(y.v.status >= 400, `entrou! ${y.v.status}`);
  return { servidor: y.v.status, corpo: y.v.corpo };
});

await ponto("o teto de 10 por conta e o que o servidor responde na 11ª", async () => {
  let n = 0, ultimo;
  for (let i = 0; i < 11; i++) { const op = await api("/passkeys/registration/options", {}, conta.token); if (op.status !== 200) { ultimo = { onde: "options", status: op.status, corpo: op.corpo }; break; } const p = { ...op.corpo.options }; delete p.excludeCredentials; const r = await plugin("cria", p); exige(r.ok, JSON.stringify(r)); const v = await api("/passkeys/registration/verify", { challenge_id: op.corpo.challenge_id, credential: JSON.parse(r.resposta) }, conta.token); if (v.status >= 300) { ultimo = { onde: "verify", status: v.status, corpo: v.corpo }; break; } n++; }
  return { criadas: n, ultimo };
});

writeFileSync(`${saida}/logcat.txt`, String(adb(["logcat", "-d", "-v", "time"])).split("\n").filter((l) => /sleevu|credential|blockstore|restore|Restaura|AndroidRuntime|D2dTransport/i.test(l)).slice(-4000).join("\n"));
const falhas = resultado.filter((r) => !r.ok); console.log(`\n${resultado.length - falhas.length}/${resultado.length}`);
process.exit(falhas.length ? 1 : 0);
