// LABORATÓRIO (não mesclar). Abre o app dezenas de vezes, alternando os caminhos no
// mesmo emulador, e cruza a pergunta registrada pelo instrumenta.mjs com o que pulou.
// uso: node mobile/lab/pulo.mjs <saída> ; ENDERECO, RODADAS, VARIANTES
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const saida = process.argv[2] || "lab"; mkdirSync(saida, { recursive: true });
const NOVO = process.env.NOVO || "https://sleevu.app", SITE = process.env.ENDERECO || "https://sleevu.app", RODADAS = +(process.env.RODADAS || 8);
const PKG = "app.sleevu.teste", TELA = `${PKG}/app.sleevu.MainActivity`;
const TODAS = {
  "hub-site-novo": { entrada: "/hub", site: NOVO },    // a 1.0.0 com o desvio do sw.js e da borda
  // Link de endereço curto tocado fora do app: depois do conserto, ainda há dois documentos?
  "link-curto": { entrada: "/home", site: NOVO, link: "/games/onepiece" },
  "home-site-novo": { entrada: "/home", site: NOVO },  // a casca nova com o site novo
  hub: { entrada: "/hub" },                          // a 1.0.0 da loja, hoje
  home: { entrada: "/home" },                        // casca direto na entrada
  "hub-calado": { entrada: "/hub", calado: true },   // sem a pergunta do Capacitor
  "home-calado": { entrada: "/home", calado: true }
};
const VARIANTES = (process.env.VARIANTES || "hub,home").split(",");
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...a) => { try { return execFileSync("adb", a, { encoding: "utf8", timeout: 60000, maxBuffer: 64e6, stdio: ["ignore", "pipe", "pipe"] }).trim(); } catch (e) { return `ERRO ${String(e.stderr || e.message).slice(0, 200)}`; } };
const sh = (c) => adb("shell", c);
async function ate(faz, porque, ms = 20000) { const fim = Date.now() + ms; let v; while (Date.now() < fim) { try { v = await faz(); if (v) return v; } catch (e) { v = e.message; } await espera(150); } throw new Error(`${porque} (${JSON.stringify(v)?.slice(0, 160)})`); }
let ws = null, id = 0; const pend = new Map();
const cdp = (method, params = {}) => new Promise((ok, no) => { const n = ++id; pend.set(n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params })); setTimeout(() => { if (pend.delete(n)) no(new Error(`tempo: ${method}`)); }, 15000); });
const conecta = () => ate(async () => {
  if (ws) { ws.close(); ws = null; }
  const pid = sh(`pidof ${PKG}`).split(" ")[0]; if (!pid || !sh("cat /proc/net/unix").includes(`webview_devtools_remote_${pid}`)) return false;
  adb("forward", "tcp:9333", `localabstract:webview_devtools_remote_${pid}`);
  const alvo = (await (await fetch("http://127.0.0.1:9333/json", { signal: AbortSignal.timeout(4000) })).json()).find((a) => a.type === "page"); if (!alvo) return false;
  const novo = new WebSocket(alvo.webSocketDebuggerUrl.replace(/ws:\/\/[^/]+/, "ws://127.0.0.1:9333"));
  await new Promise((ok, no) => { novo.onopen = ok; novo.onerror = () => no(new Error("ws")); });
  novo.onmessage = (m) => { const d = JSON.parse(m.data), p = pend.get(d.id); if (!p) return; pend.delete(d.id); if (d.error) p.no(new Error(d.error.message)); else p.ok(d.result); };
  ws = novo; return true;
}, "não conectou", 45000);
async function js(expression) { const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; }
// A mesma medida do teste "na abertura a tela não pula" (bancada.mjs).
const mede = () => js(`new Promise((ok) => { const el = document.createElement('div'), saltos = []; el.style.cssText = 'position:fixed;visibility:hidden;width:env(safe-area-inset-top,0px)'; document.body.append(el);
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (e.sources || []).forEach((s) => s.node && s.node.matches && s.node.matches('main, .mobile-tabbar') && saltos.push(s.node.nodeName + ' ' + Math.round(s.previousRect.top) + '>' + Math.round(s.currentRect.top))))).observe({ type: 'layout-shift', buffered: true });
  setTimeout(() => { ok({ topo: el.offsetWidth, saltos, onde: location.pathname, veio: document.referrer, desvios: performance.getEntriesByType("navigation")[0].redirectCount, sw: !!navigator.serviceWorker.controller }); el.remove(); }, 250); })`);

adb("root"); await espera(2500); adb("wait-for-device");
const bloqueio = ["*.supabase.co", "*.cloudflareinsights.com", "*.googlesyndication.com"].map((h) => `MAP ${h} 0.0.0.0`).join(", ");
writeFileSync(`${saida}/flags.txt`, `_ --host-resolver-rules="${bloqueio}"`);
adb("push", `${saida}/flags.txt`, "/data/local/tmp/webview-command-line"); sh("chmod 644 /data/local/tmp/webview-command-line");
sh("settings put global hide_error_dialogs 1");
sh("cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.threebutton");
for (let i = 0; i < 12 && parseFloat(sh("cat /proc/loadavg")) > 4; i++) await espera(5000);
const webview = (sh("dumpsys webviewupdate | grep -i 'Current WebView package'").match(/, ([\d.]+)/) || [])[1];
console.log(`site ${SITE} | Android ${sh("getprop ro.build.version.release")} | WebView ${webview} | ${RODADAS} rodadas de ${VARIANTES.join(", ")}`);
sh("logcat -G 16M");

const linhas = [];
async function abertura(nome, rodada, vez) {
  const v = TODAS[nome];
  sh(`am force-stop ${PKG}`); await espera(800); sh("logcat -c");
  sh(`am start -W -n ${TELA} --es entrada ${v.site || SITE}${v.entrada} --ez calado ${!!v.calado}${v.link ? ` -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d ${v.site || SITE}${v.link}` : ""}`);
  const r = { variante: nome, rodada, vez };
  try {
    await conecta();
    await ate(() => js("document.readyState === 'complete' && document.documentElement.hasAttribute('data-app')"), "não montou", 30000);
    await ate(async () => (await mede()).topo > 0, "não foi pra trás das barras", 12000).catch((e) => { r.erro = e.message; });
    await espera(1200); Object.assign(r, await mede());
  } catch (e) { r.erro = e.message; }
  const log = sh("logcat -d -v epoch -s PULO:I").split("\n").filter((l) => l.includes("PULO"));
  const t0 = parseFloat(log[0]); r.log = log.map((l) => `${Math.round((parseFloat(l) - t0) * 1000)} ${l.replace(/^.*?PULO\s*(\(\s*\d+\))?:\s*/, "").replaceAll(NOVO, "").replaceAll(SITE, "")}`);
  r.nao = r.log.filter((l) => l.includes("resposta") && !l.includes("SIM"));
  r.encolheu = r.log.some((l) => l.includes("recuo passa=false"));
  r.pulou = !!(r.saltos && r.saltos.length);
  linhas.push(r);
  console.log(`${r.encolheu || r.pulou ? "✖" : "✔"} ${nome} ${rodada}.${vez} encolheu=${r.encolheu} pulou=${JSON.stringify(r.saltos || null)} veio=${JSON.stringify(r.veio)} sw=${r.sw}${r.nao.length ? ` | ${r.nao.join(" ; ")}` : ""}${r.erro ? ` | ERRO ${r.erro}` : ""}`);
}
for (let i = 1; i <= RODADAS; i++) {
  for (let k = 0; k < VARIANTES.length; k++) {
    const nome = VARIANTES[(i + k) % VARIANTES.length];
    // Do zero: a 1ª abertura sem service worker, a 2ª com ele recém-instalado (a que
    // reprova na bancada) e a 3ª com o app já assentado.
    sh(`pm clear ${PKG}`);
    for (let vez = 1; vez <= 3; vez++) { await abertura(nome, i, vez); await espera(2000); }
  }
  writeFileSync(`${saida}/pulo.json`, JSON.stringify({ site: SITE, webview, linhas }, null, 1));
}
const conta = {};
for (const r of linhas) for (const chave of [`${r.variante} (todas)`, `${r.variante} (${r.vez}ª abertura)`]) {
  const c = conta[chave] ||= { aberturas: 0, encolheu: 0, pulou: 0, erro: 0 };
  c.aberturas++; if (r.encolheu) c.encolheu++; if (r.pulou) c.pulou++; if (r.erro) c.erro++;
}
console.table(conta);
writeFileSync(`${saida}/conta.json`, JSON.stringify(conta, null, 1));
process.exit(0); // o WebSocket aberto segurava o processo até o teto do job
