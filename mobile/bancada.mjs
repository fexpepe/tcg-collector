// Bancada do app: instala a casca num emulador Android e confere, um por um, os
// pontos em que ela já quebrou no celular. Cada `confere` que falha reprova a PR.
//
// uso: ENDERECO=https://sleevu.app node mobile/bancada.mjs <pasta de saída>
// (o APK de teste já instalado; ver .github/workflows/app-nativo.yml)
//
// Fala com a página pelo DevTools do WebView (o APK de teste deixa) e com o
// Android pelo adb. Supabase, medição e anúncio ficam bloqueados por DNS: a
// bancada roda em toda PR e não pode virar visita no /admin.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const saida = process.argv[2] || "bancada";
const SITE = process.env.ENDERECO || "https://sleevu.app";
const PKG = "app.sleevu.teste", TELA = `${PKG}/app.sleevu.MainActivity`;
mkdirSync(saida, { recursive: true });

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...a) => { try { return execFileSync("adb", a, { encoding: "utf8", timeout: 60000, maxBuffer: 64e6, stdio: ["ignore", "pipe", "pipe"] }).trim(); } catch (e) { return `ERRO ${String(e.stderr || e.message).slice(0, 200)}`; } };
const sh = (c) => adb("shell", c);
const foto = (nome) => writeFileSync(`${saida}/${nome}.png`, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64e6, timeout: 30000 }));
const naFrente = () => (sh("dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity' | head -1").match(/ ([\w.]+)\/([\w.$]+)/) || []).slice(1).join("/");
const rede = (liga) => { for (const r of ["wifi", "data"]) sh(`svc ${r} ${liga ? "enable" : "disable"}`); };

// O launcher do emulador às vezes trava, e o "não está respondendo" dele abre por
// cima de tudo e engole a tecla voltar: três pontos reprovaram assim em
// 2026-12-22 com o app certo. Aviso de OUTRO programa: fecha. Do nosso: é falha.
const travados = () => [...new Set([...sh("dumpsys window windows").matchAll(/Application Not Responding: ([\w.]+)/g)].map((m) => m[1]))];
async function fechaTravados() {
  const outros = travados().filter((p) => p !== PKG);
  for (const p of outros) { console.log(`(fechei o aviso de travamento de ${p})`); sh(`am force-stop ${p}`); }
  if (outros.length) await espera(1500);
  return outros.length > 0;
}

const resultado = [];
async function confere(nome, faz, repetindo = false) {
  await fechaTravados();
  const t0 = Date.now(); let ok = false, detalhe;
  try { detalhe = await faz(); ok = true; } catch (e) {
    // O que havia na tela e na página na hora da falha: sem isto só dava pra
    // adivinhar, porque o próximo ponto já muda tudo.
    detalhe = { erro: e.message, frente: naFrente() };
    try { detalhe.pagina = await js("({ url: location.href, cola: !!window.SLEEVU_APP, visivel: document.visibilityState, online: navigator.onLine, volta: sessionStorage.getItem('sleevu-app-volta'), pkce: !!localStorage.getItem('sleevu-app-pkce') })"); } catch (x) { detalhe.pagina = x.message; }
    try { foto(`falha-${resultado.length + 1}`); } catch (x) { /* sem tela */ }
    // Só repete se havia aviso de outro programa na tela, e uma vez só.
    if (!repetindo && await fechaTravados()) {
      sh(`am start -n ${TELA}`); await espera(1500);
      return confere(nome, faz, true);
    }
  }
  if (travados().includes(PKG)) { ok = false; detalhe = { erro: "o app travou (não está respondendo)", detalhe }; }
  resultado.push({ nome, ok, detalhe, ms: Date.now() - t0 });
  console.log(`${ok ? "✔" : "✖"} ${nome} (${Date.now() - t0} ms)${detalhe === undefined ? "" : ` ${JSON.stringify(detalhe)}`}`);
}
const exige = (cond, porque) => { if (!cond) throw new Error(porque); };
async function ate(faz, porque, ms = 15000) {
  const limite = Date.now() + ms; let v;
  while (Date.now() < limite) { try { v = await faz(); if (v) return v; } catch (e) { v = e.message; } await espera(200); }
  throw new Error(`${porque} (${JSON.stringify(v)?.slice(0, 200)})`);
}

// ── DevTools do WebView ─────────────────────────────────────────────────────
let ws = null, id = 0; const pendentes = new Map();
function cdp(method, params = {}) {
  return new Promise((ok, no) => {
    const n = ++id; pendentes.set(n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params }));
    setTimeout(() => { if (pendentes.delete(n)) no(new Error(`tempo: ${method}`)); }, 20000);
  });
}
async function conecta() {
  await ate(async () => {
    if (ws) { ws.close(); ws = null; }
    const nome = sh("cat /proc/net/unix").split("\n").filter((l) => l.includes("webview_devtools_remote")).pop()?.split("@").pop().trim();
    if (!nome) return false;
    adb("forward", "tcp:9333", `localabstract:${nome}`);
    const alvo = (await (await fetch("http://127.0.0.1:9333/json", { signal: AbortSignal.timeout(4000) })).json()).find((a) => a.type === "page");
    if (!alvo) return false;
    const novo = new WebSocket(alvo.webSocketDebuggerUrl.replace(/ws:\/\/[^/]+/, "ws://127.0.0.1:9333"));
    await new Promise((ok, no) => { novo.onopen = ok; novo.onerror = () => no(new Error("ws")); });
    novo.onmessage = (m) => { const d = JSON.parse(m.data), p = pendentes.get(d.id); if (!p) return; pendentes.delete(d.id); if (d.error) p.no(new Error(d.error.message)); else p.ok(d.result); };
    ws = novo;
    return true;
  }, "não conectou na página do app", 45000);
}
async function js(expression) {
  const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
const caminho = () => js("location.pathname");
const montou = () => js("document.readyState === 'complete' && document.documentElement.hasAttribute('data-app')");
async function vai(url) {
  await js(`window.__velha = 1; location.assign(${JSON.stringify(SITE + url)})`).catch(() => { /* a página foi embora */ });
  await ate(async () => (await js("!window.__velha")) && await montou(), `${url} não montou`, 25000);
}
async function abre() {
  sh(`am force-stop ${PKG}`); await espera(800);
  const r = sh(`am start -W -n ${TELA}`);
  exige(!/Error|does not exist/.test(r), r);
  await conecta();
}

// ── preparo ─────────────────────────────────────────────────────────────────
adb("root"); await espera(2500); adb("wait-for-device");
const bloqueio = ["*.supabase.co", "*.cloudflareinsights.com", "*.googlesyndication.com"].map((h) => `MAP ${h} 0.0.0.0`).join(", ");
writeFileSync(`${saida}/flags.txt`, `_ --host-resolver-rules="${bloqueio}"`);
adb("push", `${saida}/flags.txt`, "/data/local/tmp/webview-command-line"); sh("chmod 644 /data/local/tmp/webview-command-line");
writeFileSync(`${saida}/flags-chrome.txt`, `_ --disable-fre --no-first-run --host-resolver-rules="${bloqueio}"`);
adb("push", `${saida}/flags-chrome.txt`, "/data/local/tmp/chrome-command-line"); sh("chmod 644 /data/local/tmp/chrome-command-line");
sh("am set-debug-app --persistent com.android.chrome");
sh("settings put global hide_error_dialogs 1");
sh("cmd overlay enable com.android.internal.systemui.navbar.threebutton");
// Emulador recém-ligado engasga: espera a carga baixar.
for (let i = 0; i < 12 && parseFloat(sh("cat /proc/loadavg")) > 4; i++) await espera(5000);
const webview = parseInt((sh("dumpsys webviewupdate | grep -i 'Current WebView package'").match(/, (\d+)\./) || [])[1], 10);
console.log(`site ${SITE} | Android ${sh("getprop ro.build.version.release")} | WebView ${webview}`);

sh("logcat -G 16M"); sh("logcat -c");

// ── medição das barras (laboratório descartável) ────────────────────────────
const SOMA = [], chamadas = () => sh("logcat -d -v epoch | grep 'pluginId: SystemBars'").split("\n").map((l) => ({ t: Math.round(parseFloat(l) * 1000), estilo: (/"style":"(\w+)"/.exec(l) || [])[1], metodo: (/methodName: (\w+)/.exec(l) || [])[1] })).filter((x) => x.estilo && x.metodo === "setStyle");
// O que a janela do Android tem de verdade, sem perguntar ao plugin.
const janela = () => { const t = sh("dumpsys window windows"), i = t.indexOf(`${PKG}/app.sleevu.MainActivity`); const m = /apr=([A-Z_ ]+)/.exec(t.slice(i, i + 3000)); return m ? m[1].trim() : "(sem apr)"; };
const gravado = () => js("JSON.stringify(Object.assign({}, window.__rec, { url: location.pathname, tema: document.documentElement.getAttribute('data-theme'), pinta: performance.getEntriesByType('paint').map((p) => [p.name.replace('first-', '').replace('-paint', ''), Math.round(p.startTime)]) }))").then(JSON.parse);
const saltos = () => js("new Promise((ok) => { const v = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => v.push([Math.round(e.startTime), +e.value.toFixed(4), (e.sources || []).slice(0, 2).map((s) => (s.node && s.node.nodeName || '?') + ':' + Math.round(s.previousRect.top) + '>' + Math.round(s.currentRect.top)).join(' ')]))).observe({ type: 'layout-shift', buffered: true }); setTimeout(() => ok(JSON.stringify(v)), 400); })").then(JSON.parse);
console.log("== abertura do app, do zero");
for (let i = 1; i <= 6; i++) {
  await abre(); await ate(montou, "não montou", 40000); await espera(3500);
  const g = await gravado(), s = await saltos(); SOMA.push({ tipo: "abertura", ...g, saltos: s, janela: janela() });
  console.log(`abertura ${i} | ${g.url} tema ${g.tema} | load ${g.load} | pintou ${JSON.stringify(g.pinta)} | recuo/altura ${JSON.stringify(g.muda)} | saltos ${JSON.stringify(s)} | janela ${janela()}`);
  if (i < 3) foto(`abertura-${i}`);
}
console.log("== troca de telas");
const TELAS = ["/games/pokemon", "/games/pokemon/black-bolt", "/games/onepiece", "/hub", "/cards?game=onepiece", "/games/pokemon/black-bolt/zekrom-ex-172-86", "/tools", "/centering"];
for (let i = 0; i < 40; i++) {
  await vai(TELAS[i % TELAS.length]); await espera(2600);
  const g = await gravado(), jan = janela(); SOMA.push({ tipo: "tela", ...g, janela: jan }); foto(`tela-${String(i + 1).padStart(2, "0")}`);
}
const ch = chamadas(); writeFileSync(`${saida}/medicao.json`, JSON.stringify({ site: SITE, webview, SOMA, chamadas: ch }, null, 1));
const telas = SOMA.filter((x) => x.tipo === "tela"); let tarde = 0, zero = 0, brancas = 0, piscou = 0;
telas.forEach((g, i) => {
  const fim = telas[i + 1] ? telas[i + 1].ini : Infinity, minhas = ch.filter((c) => c.t >= g.ini - 50 && c.t < fim - 50).map((c) => [Math.round(c.t - g.ini), c.estilo]);
  const chega = g.muda.find((m) => m[1] > 0), depois = !!chega && chega[0] > g.load, claro = g.tema === "light", certo = (/LIGHT_STATUS_BARS/.test(g.janela)) === (claro && g.muda.at(-1)[1] > 0);
  const p = minhas.findIndex((m) => m[1] === "DARK"), pisca = claro && p >= 0 && minhas.slice(p).some((m) => m[1] === "LIGHT");
  if (g.muda[0] && g.muda[0][1] === 0) zero++; if (depois) tarde++; if (!certo) brancas++; if (pisca) piscou++;
  console.log(`${certo ? "ok  " : "RUIM"} ${g.url.padEnd(44)} ${g.tema} | load ${String(g.load).padStart(5)} | recuo ${JSON.stringify(g.muda.map((m) => [m[0], m[1]]))} | pintou ${JSON.stringify((g.pinta[0] || [])[1])} | pediu ${JSON.stringify(minhas)}${pisca ? " PISCA" : ""}`);
});
console.log(`\nRESUMO ${SITE} | ${telas.length} telas | começou em zero: ${zero} | recuo depois do load: ${tarde} | hora ilegível: ${brancas} | piscou: ${piscou}`);
writeFileSync(`${saida}/janelas.txt`, sh("dumpsys window windows")); console.log("amostra do dumpsys:", janela());
process.exit(0);
