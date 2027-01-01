// LABORATÓRIO (não mesclar). O que o service worker enxerga dentro do WebView do app:
// o user-agent dele, as telas abertas, os cabeçalhos do pedido, e se a cola foi guardada.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const saida = process.argv[2] || "lab"; mkdirSync(saida, { recursive: true });
const PKG = "app.sleevu.teste", TELA = `${PKG}/app.sleevu.MainActivity`;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...a) => { try { return execFileSync("adb", a, { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"] }).trim(); } catch (e) { return `ERRO ${String(e.stderr || e.message).slice(0, 200)}`; } };
const sh = (c) => adb("shell", c);
async function alvos() {
  for (let i = 0; i < 200; i++) {
    const pid = sh(`pidof ${PKG}`).split(" ")[0];
    if (pid && sh("cat /proc/net/unix").includes(`webview_devtools_remote_${pid}`)) {
      adb("forward", "tcp:9333", `localabstract:webview_devtools_remote_${pid}`);
      try { return await (await fetch("http://127.0.0.1:9333/json", { signal: AbortSignal.timeout(4000) })).json(); } catch (e) {}
    }
    await espera(200);
  }
  return [];
}
async function avalia(alvo, expression) {
  if (!alvo) return "sem alvo";
  const ws = new WebSocket(alvo.webSocketDebuggerUrl.replace(/ws:\/\/[^/]+/, "ws://127.0.0.1:9333"));
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("ws")); });
  const r = await new Promise((ok) => { setTimeout(() => ok({ tempo: true }), 15000); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) ok(d); }; ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } })); });
  ws.close(); return r.tempo ? "tempo" : r.error ? r.error.message : r.result.exceptionDetails ? `ERRO ${r.result.exceptionDetails.exception?.description?.slice(0, 200)}` : r.result.result.value;
}
adb("root"); await espera(2500); adb("wait-for-device");
const bloqueio = ["*.supabase.co", "*.cloudflareinsights.com", "*.googlesyndication.com"].map((h) => `MAP ${h} 0.0.0.0`).join(", ");
writeFileSync(`${saida}/flags.txt`, `_ --host-resolver-rules="${bloqueio}"`);
adb("push", `${saida}/flags.txt`, "/data/local/tmp/webview-command-line"); sh("chmod 644 /data/local/tmp/webview-command-line"); sh("settings put global hide_error_dialogs 1");
const tudo = {};
for (const site of [process.env.NOVO, "https://sleevu.app"]) {
  sh(`pm clear ${PKG}`);
  for (let vez = 1; vez <= 3; vez++) {
    sh(`am force-stop ${PKG}`); await espera(800);
    sh(`am start -W -n ${TELA} --es entrada ${site}/hub --ez calado false`);
    await espera(vez === 1 ? 20000 : 6000); // o service worker instala na 1ª
    const l = await alvos(), pagina = l.find((a) => a.type === "page"), sw = l.find((a) => a.type === "service_worker");
    const r = tudo[`${site} ${vez}ª`] = { tipos: l.map((a) => a.type), };
    r.pagina = await avalia(pagina, `(async () => { const nomes = await caches.keys(), cola = []; for (const n of nomes) for (const q of await (await caches.open(n)).keys()) if (/app-casca/.test(q.url)) cola.push(n + " " + new URL(q.url).pathname); return { onde: location.pathname, ua: navigator.userAgent.slice(-60), controlada: !!navigator.serviceWorker.controller, estado: (await navigator.serviceWorker.getRegistration())?.active?.state, caches: nomes, cola }; })()`);
    r.sw = await avalia(sw, `(async () => ({ ua: navigator.userAgent, naoApp: typeof NO_APP === "undefined" ? "sem NO_APP" : NO_APP, telas: (await clients.matchAll({ type: "window", includeUncontrolled: true })).map((c) => c.url) }))()`);
    // Ouvinte posto depois: o Chrome só avisa que é tarde, e chama assim mesmo.
    r.ouvinte = await avalia(sw, `self.addEventListener("fetch", (e) => { if (e.request.mode === "navigate") self.__h = { url: e.request.url, referrer: e.request.referrer, h: [...e.request.headers] }; }); "posto"`);
    await avalia(pagina, `setTimeout(() => { location.href = "/hub"; }, 50); 1`); await espera(5000);
    const l2 = await alvos(); r.pedido = await avalia(l2.find((a) => a.type === "service_worker"), `self.__h || "nada"`);
    console.log(`\n${site} ${vez}ª\n${JSON.stringify(r, null, 1)}`);
  }
}
writeFileSync(`${saida}/agente.json`, JSON.stringify(tudo, null, 1));
process.exit(0);
