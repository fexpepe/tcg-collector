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

const variante = "nova"; const saida = "lab-out";
const V = { pkg: "app.sleevu.nova", act: "app.sleevu.nova/.MainActivity", base: "https://sleevu.app", sock: "webview_devtools_remote" };
if (!V) throw new Error("variante?");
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
for (const p of [V.pkg, "com.android.chrome"]) sh(`pm grant ${p} android.permission.CAMERA`);
// O emulador recém-ligado engasga (ANR do launcher): espera a carga baixar.
for (let i = 0; i < 12; i++) { const c = parseFloat(sh("cat /proc/loadavg")); if (c < 4) break; await espera(5000); }
rel.carga = sh("cat /proc/loadavg");
sh("cmd overlay enable com.android.internal.systemui.navbar.threebutton");
sh("pm grant com.android.chrome android.permission.POST_NOTIFICATIONS");
rel.android = sh("getprop ro.build.version.release") + " / API " + sh("getprop ro.build.version.sdk");
rel.chrome = sh("dumpsys package com.android.chrome | grep versionName | head -1").trim();
rel.webview = sh("dumpsys webviewupdate | grep -i 'Current WebView package'").trim();
rel.apkBytes = Number(sh(`stat -c %s $(pm path ${V.pkg} | head -1 | cut -d: -f2)`)) || null;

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
        const p = alvos.filter((a) => a.type === "page" && /sleevu\.app|localhost|chrome-error/.test(a.url))[0];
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
      if (noLugar && u.fcp > t0 && u.app > t0 && (u.imgs >= 6 || Date.now() > limite - 13000) && u.pronto === "complete") break;
    } catch (e) { /* navegando */ }
    await espera(120);
  }
  await espera(700); try { u = await js(LE, 5000); } catch (e) { /* fica a última */ }
  const d = (x) => (x && x > t0 ? x - t0 : null);
  const fora = rede.filter((r) => !/^https:\/\/localhost/.test(r.u) && !/^data:|^blob:/.test(r.u));
  const r = { nome, url: u && u.url, resp: d(u?.resp), fcp: d(u?.fcp), app: d(u?.app), img1: d(u?.img1), img6: d(u?.img6), lcp: d(u?.lcp), imgs: u?.imgs, heapMB: u?.heapMB, sw: u?.sw,
    bfcache: volta ? !!(u?.volta?.persistida && u.volta.em >= t0) : undefined, voltaMs: volta && u?.volta?.persistida ? u.volta.em - t0 : undefined,
    kbRede: Math.round(fora.reduce((s, x) => s + x.b, 0) / 1024), pedidos: rede.length, doSW: rede.filter((x) => x.sw).length, doCache: rede.filter((x) => x.dc).length };
  rel.paginas.push(r); console.log(JSON.stringify(r)); salva();
  return r;
}
const vai = (rodada, nome, caminho) => mede(`${rodada}: ${nome}`, `location.assign(${JSON.stringify(V.base + caminho)})`, { caminho });

async function abre(rotulo) {
  sh(`am force-stop ${V.pkg}`); if (variante === "twa") sh("am force-stop com.android.chrome");
  await espera(1200);
  const t0 = Number(sh("date +%s%3N"));
  let saidaStart = sh(`am start -W -n ${V.act}`); rel.start = saidaStart;
  const total = Number((saidaStart.match(/TotalTime: (\d+)/) || [])[1]) || null;
  const url = await conecta();
  let u = null; const lim = Date.now() + 25000;
  while (Date.now() < lim) { try { u = await js(LE, 5000); if (u.fcp && u.pronto === "complete") break; } catch (e) { /* abrindo */ } await espera(150); }
  const r = { nome: `abrir (${rotulo})`, url: u?.url || url, amStartMs: total, fcp: u?.fcp ? u.fcp - t0 : null, resp: u?.resp ? u.resp - t0 : null };
  rel.paginas.push(r); console.log(JSON.stringify(r)); salva();
}


const nativo = () => js(`(async () => { const C = window.Capacitor; const r = { url: location.href, nativo: !!(C && C.isNativePlatform && C.isNativePlatform()), plugins: C && C.Plugins ? Object.keys(C.Plugins) : null, sw: !!(navigator.serviceWorker && navigator.serviceWorker.controller), bfOn: null };
  try { r.info = await Promise.race([C.nativePromise('App', 'getInfo', {}), new Promise((x) => setTimeout(() => x('mudo'), 4000))]); } catch (e) { r.info = String(e && e.message || e); }
  const cs = getComputedStyle(document.documentElement); r.varTopo = cs.getPropertyValue('--safe-area-inset-top'); const d = document.createElement('div'); d.style.cssText = 'position:fixed;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)'; document.body.appendChild(d); r.envTopo = getComputedStyle(d).paddingTop; r.envPe = getComputedStyle(d).paddingBottom; d.remove(); return r; })()`).catch((e) => String(e));
try {
  rel.apkBytes = Number(sh(`stat -c %s $(pm path ${V.pkg} | head -1 | cut -d: -f2)`));
  // 1. Primeira abertura da vida SEM rede: o que aparece?
  sh(`pm clear ${V.pkg}`); sh(`pm grant ${V.pkg} android.permission.CAMERA`); sh("svc wifi disable"); sh("svc data disable"); await espera(5000);
  sh(`am start -W -n ${V.act}`); await espera(9000); foto("1-primeira-vez-sem-rede");
  try { await conecta(); rel.semRede1 = await js("({ url: location.href, titulo: document.title, txt: (document.body.innerText || '').slice(0, 200) })"); } catch (e) { rel.semRede1 = String(e.message); }
  sh("svc wifi enable"); sh("svc data enable"); await espera(9000);
  // 2. Com rede: ponte nativa na página do site, antes e depois do service worker.
  await abre("1ª vez"); rel.ponte1 = await nativo(); console.log(JSON.stringify(rel.ponte1)); salva(); foto("2-hub");
  await vai("prova", "Sets Pokémon", "/games/pokemon"); await espera(9000);
  await abre("2ª vez"); rel.ponte2 = await nativo(); console.log(JSON.stringify(rel.ponte2)); salva();
  await vai("prova", "Sets Pokémon", "/games/pokemon"); await vai("prova", "Black Bolt", "/games/pokemon/black-bolt"); foto("3-set");
  await mede("prova: voltar", "history.back()", { caminho: "/games/pokemon", volta: true });
  await vai("prova", "Carta", "/games/pokemon/black-bolt/zekrom-ex-172-86"); await espera(1500); foto("4-carta");
  // 3. Câmera de verdade pela página do site.
  rel.camera = await js(`(async () => { try { const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2880 } } }); const t = s.getVideoTracks()[0]; const r = { rotulo: t.label, ...t.getSettings(), cap: t.getCapabilities ? { foco: t.getCapabilities().focusMode, lanterna: t.getCapabilities().torch, zoom: t.getCapabilities().zoom } : null }; t.stop(); return r; } catch (e) { return e.name + ': ' + e.message; } })()`, 20000).catch((e) => String(e)); console.log(JSON.stringify(rel.camera)); salva();
  await vai("prova", "Cartas", "/cards?game=onepiece"); await js("document.querySelector('.scan-btn').click()"); await espera(7000); foto("5-scanner");
  // 4. Sem rede, já usado.
  sh("svc wifi disable"); sh("svc data disable"); await espera(4000); await abre("sem rede"); foto("6-sem-rede"); rel.ponte3 = await nativo();
} catch (e) { rel.notas.push(String(e.stack)); foto("erro"); rel.logcat = sh("logcat -d -t 400 | grep -iE 'sleevu|Capacitor|AndroidRuntime' | tail -50"); }
finally { rel.logs = sh("logcat -d | grep SLEEVULAB | tail -6"); sh("svc wifi enable"); salva(); process.exit(0); }
