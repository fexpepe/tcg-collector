// Laboratório do app (2026-12-22): mede, no MESMO emulador Android, três jeitos
// de entregar o Sleevu como app. Não vai pra main: é prova pra decidir o plano.
//   pacote  Capacitor com o site dentro do APK (o esqueleto de hoje)
//   remoto  Capacitor abrindo https://sleevu.app (server.url)
//   twa     Trusted Web Activity: o site no motor do Chrome, em tela cheia
// uso: node lab.mjs <variante> <pasta de saída>
// O Supabase, a medição e os anúncios ficam bloqueados por DNS (flags do
// Chrome/WebView): o laboratório não pode virar visita no /admin.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

// Modo comparação: todas as versões no MESMO emulador, alternando a ordem.
import { execSync } from "node:child_process";
const [saida = "lab-out"] = process.argv.slice(2);
const TODAS = {
  pacote: { pkg: "app.sleevu", act: "app.sleevu/.MainActivity", base: "https://localhost", sock: "webview_devtools_remote" },
  remoto: { pkg: "app.sleevu.remoto", act: "app.sleevu.remoto/app.sleevu.MainActivity", base: "https://sleevu.app", sock: "webview_devtools_remote" },
  ajustado: { pkg: "app.sleevu.ajustado", act: "app.sleevu.ajustado/app.sleevu.MainActivity", base: "https://sleevu.app", sock: "webview_devtools_remote" },
  twa: { pkg: "app.sleevu.twalab", act: "app.sleevu.twalab/com.google.androidbrowserhelper.trusted.LauncherActivity", base: "https://sleevu.app", sock: "chrome_devtools_remote" }
};
let variante = "compara", V = TODAS.pacote, rotulo = "";
mkdirSync(saida, { recursive: true });
const rel = { variante, quando: new Date().toISOString(), paginas: [], notas: [] };
const adb = (...a) => { try { return execFileSync("adb", a, { encoding: "utf8", timeout: 60000, maxBuffer: 64e6 }).trim(); } catch (e) { return `ERRO ${String(e.stderr || e.message).slice(0, 200)}`; } };
const sh = (c) => adb("shell", c);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const foto = (nome) => { try { writeFileSync(`${saida}/${variante}-${nome}.png`, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64e6, timeout: 30000 })); } catch (e) { rel.notas.push(`foto ${nome}: ${e.message}`); } };
const salva = () => writeFileSync(`${saida}/${variante}.json`, JSON.stringify(rel, null, 1));

// ── preparo ──────────────────────────────────────────────────────────────────
const BLOQ = ["*.supabase.co", "static.cloudflareinsights.com", "cloudflareinsights.com", "pagead2.googlesyndication.com", "challenges.cloudflare.com"].map((h) => `MAP ${h} 0.0.0.0`).join(", ");
const FLAGS = `_ --disable-fre --no-first-run --no-default-browser-check --disable-digital-asset-link-verification-for-url="https://sleevu.app" --host-resolver-rules="${BLOQ}"`;
adb("root"); await espera(3000); adb("wait-for-device");
for (const f of ["chrome-command-line", "webview-command-line", "content-shell-command-line"]) {
  writeFileSync(`${saida}/${f}`, FLAGS);
  adb("push", `${saida}/${f}`, `/data/local/tmp/${f}`); sh(`chmod 644 /data/local/tmp/${f}`);
}
sh("am set-debug-app --persistent com.android.chrome");
sh("settings put global hide_error_dialogs 1"); sh("settings put secure immersive_mode_confirmations confirmed");
for (const p of [...Object.values(TODAS).map((x) => x.pkg), "com.android.chrome"]) sh(`pm grant ${p} android.permission.CAMERA`);
// O emulador recém-ligado engasga (ANR do launcher): espera a carga baixar.
for (let i = 0; i < 12; i++) { const c = parseFloat(sh("cat /proc/loadavg")); if (c < 4) break; await espera(5000); }
rel.carga = sh("cat /proc/loadavg");
sh("cmd overlay enable com.android.internal.systemui.navbar.threebutton");
sh("pm grant com.android.chrome android.permission.POST_NOTIFICATIONS");
rel.android = sh("getprop ro.build.version.release") + " / API " + sh("getprop ro.build.version.sdk");
rel.chrome = sh("dumpsys package com.android.chrome | grep versionName | head -1").trim();
rel.webview = sh("dumpsys webviewupdate | grep -i 'Current WebView package'").trim();
rel.apk = Object.fromEntries(Object.entries(TODAS).map(([k, v]) => [k, Number(sh(`stat -c %s $(pm path ${v.pkg} | head -1 | cut -d: -f2)`)) || null]));

// ── CDP ──────────────────────────────────────────────────────────────────────
let ws, id = 0, pend = new Map(), rede = [];
async function conecta() {
  const limite = Date.now() + 60000;
  while (Date.now() < limite) {
    const linhas = sh("cat /proc/net/unix").split("\n").filter((l) => l.includes(V.sock));
    const nome = linhas.length ? linhas[linhas.length - 1].split("@").pop().trim() : "";
    if (nome) {
      adb("forward", "--remove-all"); adb("forward", "tcp:9333", `localabstract:${nome}`);
      try {
        const alvos = await (await fetch("http://127.0.0.1:9333/json", { signal: AbortSignal.timeout(4000) })).json();
        const p = alvos.filter((a) => a.type === "page" && /sleevu\.app|localhost/.test(a.url))[0];
        if (p) {
          ws = new WebSocket(p.webSocketDebuggerUrl.replace(/ws:\/\/[^/]+/, "ws://127.0.0.1:9333"));
          await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("ws")); });
          ws.onmessage = (m) => {
            const d = JSON.parse(m.data);
            if (d.id && pend.has(d.id)) { const { ok, no } = pend.get(d.id); pend.delete(d.id); d.error ? no(new Error(d.error.message)) : ok(d.result); }
            else if (d.method === "Network.responseReceived") rede.push({ id: d.params.requestId, u: d.params.response.url, sw: d.params.response.fromServiceWorker, dc: d.params.response.fromDiskCache, b: 0 });
            else if (d.method === "Network.loadingFinished") { const r = rede.find((x) => x.id === d.params.requestId); if (r) r.b = d.params.encodedDataLength; }
          };
          await cdp("Page.enable"); await cdp("Network.enable"); await cdp("Runtime.enable");
          await cdp("Page.addScriptToEvaluateOnNewDocument", { source: SONDA });
          return p.url;
        }
      } catch (e) { /* tenta de novo */ }
    }
    await espera(300);
  }
  throw new Error("sem CDP");
}
function cdp(metodo, params = {}, ms = 30000) {
  return new Promise((ok, no) => {
    const n = ++id; pend.set(n, { ok, no }); ws.send(JSON.stringify({ id: n, method: metodo, params }));
    setTimeout(() => { if (pend.delete(n)) no(new Error(`tempo: ${metodo}`)); }, ms);
  });
}
async function js(expr, ms = 30000) {
  const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }, ms);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
// Roda no começo de todo documento: marca LCP, "o app montou" (data-app) e as
// primeiras imagens da grade, no relógio do próprio documento.
const SONDA = `(() => { const L = window.__lab = { lcp: 0, app: 0, img1: 0, img6: 0, n: 0, volta: null };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) L.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  const v = () => { if (!L.app && document.documentElement && document.documentElement.hasAttribute('data-app')) L.app = performance.now(); };
  new MutationObserver(v).observe(document, { subtree: true, attributes: true, childList: true, attributeFilter: ['data-app'] });
  document.addEventListener('load', (e) => { if (e.target && e.target.tagName === 'IMG' && e.target.closest('main')) { L.n++; if (L.n === 1) L.img1 = performance.now(); if (L.n === 6) L.img6 = performance.now(); } }, true);
  addEventListener('pageshow', (e) => { L.volta = { persistida: e.persisted, em: Date.now() }; }); })();`;

const LE = `(() => { const L = window.__lab || {}; const n = performance.getEntriesByType('navigation')[0] || {}; const f = performance.getEntriesByName('first-contentful-paint')[0];
  const O = performance.timeOrigin; const a = (x) => x ? Math.round(O + x) : 0;
  return { url: location.href, pronto: document.readyState, tipo: n.type, titulo: document.title.slice(0, 60), resp: a(n.responseStart), dcl: a(n.domContentLoadedEventEnd), fcp: a(f && f.startTime), lcp: a(L.lcp), app: a(L.app), img1: a(L.img1), img6: a(L.img6), imgs: L.n, volta: L.volta,
    sw: !!(navigator.serviceWorker && navigator.serviceWorker.controller), heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : 0 }; })()`;

async function mede(nome, acao, { caminho, volta } = {}) {
  rede = [];
  const t0 = await js("Date.now()");
  try { await js(acao); } catch (e) { /* o documento foi embora no meio */ }
  const limite = Date.now() + 25000; let u = null;
  await espera(250);
  while (Date.now() < limite) {
    try {
      u = await js(LE, 5000);
      const noLugar = !caminho || new URL(u.url).pathname.replace(/\/$/, "") === caminho.split("?")[0].replace(/\/$/, "");
      if (volta && u.volta && u.volta.persistida && u.volta.em >= t0) break;
      if (noLugar && u.fcp > t0 && u.app > t0 && (u.imgs >= 6 || Date.now() > limite - 19000) && u.pronto === "complete") break;
    } catch (e) { /* navegando */ }
    await espera(120);
  }
  await espera(700); try { u = await js(LE, 5000); } catch (e) { /* fica a última */ }
  const d = (x) => (x && x > t0 ? x - t0 : null);
  const fora = rede.filter((r) => !/^https:\/\/localhost/.test(r.u) && !/^data:|^blob:/.test(r.u));
  const r = { v: variante, rede: rotulo, nome, url: u && u.url, resp: d(u?.resp), fcp: d(u?.fcp), app: d(u?.app), img1: d(u?.img1), img6: d(u?.img6), lcp: d(u?.lcp), imgs: u?.imgs, heapMB: u?.heapMB, sw: u?.sw,
    bfcache: volta ? !!(u?.volta?.persistida && u.volta.em >= t0) : undefined, voltaMs: volta && u?.volta?.persistida ? u.volta.em - t0 : undefined,
    kbRede: Math.round(fora.reduce((s, x) => s + x.b, 0) / 1024), pedidos: rede.length, doSW: rede.filter((x) => x.sw).length, doCache: rede.filter((x) => x.dc).length };
  rel.paginas.push(r); console.log(JSON.stringify(r)); salva();
  return r;
}
const vai = (rodada, nome, caminho) => mede(`${rodada}: ${nome}`, `location.assign(${JSON.stringify(V.base + caminho)})`, { caminho });

async function abre() {
  for (const x of Object.values(TODAS)) sh(`am force-stop ${x.pkg}`); sh("am force-stop com.android.chrome"); if (ws) { try { ws.close(); } catch (e) { /* já foi */ } ws = null; }
  await espera(1200);
  const t0 = Number(sh("date +%s%3N"));
  let saidaStart = sh(`am start -W -n ${V.act}`); rel.start = saidaStart;
  const total = Number((saidaStart.match(/TotalTime: (\d+)/) || [])[1]) || null;
  const url = await conecta();
  let u = null; const lim = Date.now() + 25000;
  while (Date.now() < lim) { try { u = await js(LE, 5000); if (u.fcp && u.pronto === "complete") break; } catch (e) { /* abrindo */ } await espera(150); }
  const r = { v: variante, rede: rotulo, nome: "abrir", url: u?.url || url, amStartMs: total, fcp: u?.fcp ? u.fcp - t0 : null, resp: u?.resp ? u.resp - t0 : null };
  rel.paginas.push(r); console.log(JSON.stringify(r)); salva();
}

async function rodada(nome) {
  await vai(nome, "Hub", "/hub");
  await vai(nome, "Sets Pokémon", "/games/pokemon");
  await vai(nome, "Set Black Bolt", "/games/pokemon/black-bolt");
  await mede(`${nome}: voltar pros Sets`, "history.back()", { caminho: "/games/pokemon", volta: true });
  await vai(nome, "Busca pikachu", "/cards?game=pokemon&q=pikachu");
  await vai(nome, "Sets One Piece", "/games/onepiece");
}


async function volta1() {
  await abre();
  await vai("nav", "Sets Pokémon", "/games/pokemon");
  await vai("nav", "Set Black Bolt", "/games/pokemon/black-bolt");
  await mede("nav: voltar pros Sets", "history.back()", { caminho: "/games/pokemon", volta: true });
  await vai("nav", "Carta", "/games/pokemon/black-bolt/zekrom-ex-172-86");
  await vai("nav", "Sets One Piece", "/games/onepiece");
}
const host = (c) => { try { return execSync(c, { encoding: "utf8" }); } catch (e) { rel.notas.push(c + ": " + String(e.stderr || e.message).slice(0, 120)); return ""; } };
try {
  const nomes = Object.keys(TODAS);
  // Aquecimento (não conta): cria perfil, cache e service worker de cada uma.
  rotulo = "aquecimento";
  for (const n of nomes) { variante = n; V = TODAS[n]; try { if (n === "twa") { sh(`am start -W -n ${V.act}`); await espera(12000); } await volta1(); foto("abertura-" + rotulo); } catch (e) { rel.notas.push(`${n}: ${e.message}`); foto("erro"); rel["logcat_" + n] = sh("logcat -d -t 300 | grep -iE 'sleevu|customtab|trusted|AndroidRuntime' | tail -40"); } }
  for (const [nome, prep, vezes] of [
    ["rede boa", () => {}, 3],
    // 4G com atraso: 150 ms a mais por ida e volta, e 20 min depois (o SW só
    // confia no HTML guardado por 10 min; passado isso ele vai à rede).
    ["4G, 20 min depois", () => { host("IF=$(ip route get 8.8.8.8 | grep -oP 'dev \\K\\S+'); sudo tc qdisc add dev $IF root netem delay 150ms"); sh("settings put global auto_time 0"); sh("date @$(($(date +%s) + 1200))"); }, 2]
  ]) {
    rotulo = nome; prep(); await espera(1500);
    for (let r = 0; r < vezes; r++) for (let i = 0; i < nomes.length; i++) {
      variante = nomes[(i + r) % nomes.length]; V = TODAS[variante];
      try { await volta1(); if (r === 0) foto(nome.slice(0, 4).trim() + "-fim"); } catch (e) { rel.notas.push(`${variante} (${nome}): ${e.message}`); }
    }
  }
} catch (e) { rel.notas.push(`PAROU: ${e.stack}`); console.error(e); }
finally { salva(); process.exit(0); }
