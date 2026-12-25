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

// ── roteiro ─────────────────────────────────────────────────────────────────
await confere("primeira abertura sem rede mostra o aviso, e a volta da rede abre o site", async () => {
  rede(false); await espera(3000);
  await abre();
  await ate(() => js("!!document.getElementById('acao')"), "o aviso não apareceu", 20000);
  exige(await js("document.getElementById('titulo').textContent.length > 5"), "aviso sem texto");
  foto("1-sem-rede");
  rede(true);
  await ate(async () => (await caminho()) === "/hub" && await montou(), "não voltou sozinho quando a rede voltou", 40000);
});

await confere("o site sabe que está no app, e o app fala com o nativo", async () => {
  await vai("/hub"); // não depende do ponto anterior ter passado
  await ate(() => js("!!window.SLEEVU_APP"), "a cola (src/app-casca.js) não carregou");
  const r = await js(`(async () => ({ iab: document.documentElement.getAttribute('data-iab'), share: typeof navigator.share, plugins: Object.keys(Capacitor.Plugins).sort(), info: await Capacitor.Plugins.App.getInfo(), aviso: !!document.querySelector('[data-aviso]') }))()`);
  exige(r.iab === "app", `data-iab = ${r.iab}`);
  exige(r.share === "function", "sem compartilhar");
  exige(r.info.id === PKG, `getInfo devolveu ${JSON.stringify(r.info)}`);
  exige(!r.aviso, "o aviso de anúncio apareceu no app");
  foto("2-jogos");
  return r.plugins;
});

await confere("sets, set e carta abrem", async () => {
  await vai("/games/pokemon"); await ate(() => js("document.querySelectorAll('main img').length > 6"), "sets sem imagem"); foto("3-sets");
  await vai("/games/pokemon/black-bolt"); await ate(() => js("document.querySelectorAll('[data-tile-card-id]').length > 20"), "set sem cartas");
  // Id com ponto (sv10.5b-172): quebrava no app de outubro.
  await vai("/games/pokemon/black-bolt/zekrom-ex-172-86"); await ate(() => js("/Zekrom/.test(document.title)"), "a carta não abriu"); await espera(1200); foto("4-carta");
});

await confere("voltar: instantâneo onde o WebView deixa, e o botão do Android segue vivo depois", async () => {
  await vai("/games/pokemon/black-bolt"); await vai("/games/pokemon/black-bolt/zekrom-ex-172-86"); // histórico próprio
  await js("addEventListener('pageshow', (e) => { window.__volta = e.persisted; })");
  await vai("/games/onepiece");
  const t0 = Date.now(); sh("input keyevent 4");
  await ate(async () => (await caminho()).endsWith("/zekrom-ex-172-86"), "o botão voltar não voltou");
  const ms = Date.now() - t0, instantaneo = await js("window.__volta === true");
  if (webview >= 130) exige(instantaneo, "a volta recarregou a página");
  sh("input keyevent 4");
  await ate(async () => (await caminho()) === "/games/pokemon/black-bolt", "o botão morreu depois da volta instantânea");
  return { instantaneo, ms };
});

await confere("scanner abre com a câmera ligada", async () => {
  sh(`pm grant ${PKG} android.permission.CAMERA`);
  await vai("/cards?game=onepiece");
  await ate(() => js("!!document.querySelector('.scan-btn')"), "sem botão da câmera");
  await js("document.querySelector('.scan-btn').click()");
  const v = await ate(() => js("(() => { const v = document.querySelector('video'); return v && v.videoWidth && !v.paused ? v.videoWidth + 'x' + v.videoHeight : ''; })()"), "a câmera não ligou", 25000);
  await espera(800); foto("5-scanner");
  return v;
});

await confere("arquivo gerado na página abre a folha de compartilhar do Android", async () => {
  await vai("/hub");
  await ate(() => js("!!window.SLEEVU_APP"), "sem a cola");
  await js("(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['a;b'], { type: 'text/csv' })); a.download = 'colecao.csv'; a.click(); })()");
  const frente = await ate(() => { const f = naFrente(); return /Chooser|Resolver|intentresolver/i.test(f) && f; }, "a folha não abriu");
  await espera(1200); foto("6-compartilhar");
  sh("input keyevent 4"); await ate(() => naFrente().startsWith(PKG), "não voltou pro app");
  return frente;
});

await confere("link de fora abre no navegador, e o app fica onde estava", async () => {
  await js("location.assign('https://example.com/')").catch(() => { /* segue */ });
  await ate(() => /chrome|browser/i.test(naFrente()), "não saiu pro navegador");
  sh(`am start -n ${TELA}`); await ate(() => naFrente().startsWith(PKG), "não voltou pro app");
  exige((await caminho()) === "/hub", "o app saiu do site");
});

await confere("link do site abre no app, fechado ou aberto, e link estranho não mexe em nada", async () => {
  // O filtro do Android vale pro domínio de verdade; na PR, o app abre a prévia.
  const atende = (u) => sh(`cmd package query-activities --brief -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d '${u}' -p ${PKG}`).includes(PKG);
  exige(atende("https://sleevu.app/games/pokemon/black-bolt"), "o app não atende o link de um set");
  exige(!atende("https://sleevu.app/login?app=x"), "o app atende o /login, que tem de abrir no navegador");
  const toca = (u) => sh(`am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -n ${TELA} -d '${u}'`);
  sh(`am force-stop ${PKG}`); await espera(800);
  toca(`${SITE}/games/onepiece`); await conecta();
  await ate(async () => (await caminho()) === "/games/onepiece" && await montou(), "fechado: não abriu no link", 30000);
  toca(`${SITE}/games/pokemon?origem=bancada`);
  await ate(async () => (await js("location.pathname + location.search")) === "/games/pokemon?origem=bancada" && await montou(), "aberto: não foi pro link");
  sh("input keyevent 4");
  await ate(async () => (await caminho()) === "/games/onepiece", "o voltar não devolveu a página de antes");
  const antes = await js("location.href");
  for (const u of [`${SITE}/games/../login#access_token=x`, "https://example.com/games", `https://example.com\\@${new URL(SITE).host}/games`]) { toca(u); await espera(1200); }
  exige((await js("location.href")) === antes, `link estranho levou pra ${await js("location.href")}`);
});

await confere("LAB: a idade da loja, caso a caso, pelo código nativo", async () => {
  const s = await js("Capacitor.Plugins.Idade.erro()");
  const pede = async (c) => { await js(`Capacitor.Plugins.Idade.finge(${JSON.stringify(c)})`); return JSON.stringify(await js("Capacitor.Plugins.Idade.faixa()")); };
  const casos = [["sem lei", { lei: false, status: s.compartilhada, min: 0, max: 12 }, "{}"], ["negada", { lei: true, status: s.negada, min: 0, max: 12 }, "{}"], ["verificar", { lei: true, status: s.verificar, min: 0, max: 12 }, "{}"], ["0 a 12", { lei: true, status: s.compartilhada, min: 0, max: 12 }, '{"min":0,"max":12}'], ["13 a 15", { lei: true, status: s.compartilhada, min: 13, max: 15 }, '{"min":13,"max":15}'], ["18 ou mais", { lei: true, status: s.compartilhada, min: 18 }, '{"min":18}'], ["sem faixa", { lei: true, status: s.compartilhada }, "{}"]];
  const saiu = {};
  for (const [nome, c, certo] of casos) { saiu[nome] = await pede(c); exige(saiu[nome] === certo, `${nome}: ${saiu[nome]}`); }
  await js(`Capacitor.Plugins.Idade.finge({ lei: true, status: ${s.compartilhada}, min: 0, max: 12 })`);
  await vai("/login");
  await ate(() => js("!!window.SLEEVU_APP"), "sem cola");
  await js("document.getElementById('loginApp').click()"); await espera(1500);
  const aviso = await js("document.getElementById('loginMsg').textContent");
  exige(/13/.test(aviso) && naFrente().startsWith(PKG), `não segurou o login: ${aviso} | ${naFrente()}`);
  foto("lab-idade");
  await js("Capacitor.Plugins.Idade.finge({})");
  return { loja: s, saiu, aviso };
});

await confere("login: abre no navegador, e a volta pelo app.sleevu:// chega na página", async () => {
  // App que não veio da loja nunca recebe a idade: a resposta é vazia, e não um erro.
  const faixa = JSON.stringify(await js("Capacitor.Plugins.Idade.faixa()"));
  exige(faixa === "{}", `a idade da loja devolveu ${faixa}`);
  await vai("/login");
  await ate(() => js("getComputedStyle(document.getElementById('loginApp')).display !== 'none'"), "sem o botão de entrar do app");
  exige(await js("getComputedStyle(document.getElementById('loginForm')).display === 'none'"), "o formulário do site apareceu no app");
  await ate(() => js("!!window.SLEEVU_APP"), "sem a cola");
  await js("document.getElementById('loginApp').click()");
  await ate(() => /chrome|browser/i.test(naFrente()), "o login não abriu no navegador", 20000);
  await espera(2500); foto("7-login-navegador");
  // Código inventado: o Supabase está bloqueado, então a troca falha — e o aviso
  // da página de login prova que o caminho de volta inteiro funcionou.
  sh("am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d 'app.sleevu://login?code=bancada'");
  await ate(() => naFrente().startsWith(PKG), "o link não trouxe o app de volta");
  await ate(async () => (await caminho()) === "/login" && await js("sessionStorage.getItem('sleevu-app-volta') === 'app.sleevu://login?code=bancada' && localStorage.getItem('sleevu-app-pkce') === null"), "a volta não chegou na página", 20000);
  await espera(1500); foto("8-login-volta");
});

await confere("sem rede, o que já foi visto abre do aparelho", async () => {
  await vai("/games/pokemon"); await espera(4000);
  rede(false); await espera(3000);
  await abre();
  await ate(async () => (await caminho()) === "/hub" && await montou(), "a entrada não abriu do aparelho", 25000);
  exige(!(await js("!!document.getElementById('acao')")), "o aviso cobriu a página guardada");
  await vai("/games/pokemon"); foto("9-sem-rede-guardado");
  // O shared.js espera a rede pra sincronizar a coleção (evento "online").
  exige(await js("navigator.onLine === false"), "o site não percebe que está sem rede");
  rede(true);
});

await confere("na primeira tela, o botão voltar minimiza", async () => {
  await espera(3000); await abre(); await ate(montou, "não montou", 25000);
  await ate(() => js("!!window.SLEEVU_APP"), "sem a cola");
  sh("input keyevent 4");
  await ate(() => !naFrente().startsWith(PKG), "o app não saiu da frente");
});

const falhas = resultado.filter((r) => !r.ok);
writeFileSync(`${saida}/resultado.json`, JSON.stringify({ site: SITE, webview, resultado }, null, 1));
if (falhas.length) writeFileSync(`${saida}/logcat.txt`, sh("logcat -d -v time | grep -E 'Capacitor|AndroidRuntime|chromium|app\\.sleevu'").slice(-3e6));
console.log(`\n${resultado.length - falhas.length}/${resultado.length} certos`);
process.exit(falhas.length ? 1 : 0);
