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
// A cor da hora, da bateria e dos botões, lida da janela do Android: o plugin não conta.
// São dois avisos, um por barra. Se discordam, devolve o desencontro, que reprova sempre.
const iconesEscuros = () => {
  const t = sh("dumpsys window windows"), i = t.indexOf(TELA);
  if (i < 0) throw new Error("a janela do app não está aberta");
  const cores = (/apr=([A-Z_ ]*)/.exec(t.slice(i, i + 3000)) || ["", ""])[1];
  const hora = cores.includes("LIGHT_STATUS_BARS"), botoes = cores.includes("LIGHT_NAVIGATION_BARS");
  return hora === botoes ? hora : `hora ${hora ? "preta" : "branca"} e botões ${botoes ? "pretos" : "brancos"}`;
};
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

// ── A hora e os botões em cima da tela ──────────────────────────────────────
// Página clara que passa atrás das barras pede ícone escuro. Tela escura pede claro, e o
// fundo da casca também: é ele que fica atrás delas no WebView antigo, onde o recuo é zero.
async function paginaClara() {
  const recuo = () => js(`(() => {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-top,0px)';
    document.body.append(el); const h = el.offsetHeight; el.remove(); return h;
  })()`);
  if (webview >= 140) await ate(recuo, "a página não foi pra trás das barras");
  return (await recuo()) > 0 && await js("document.documentElement.getAttribute('data-theme') === 'light'");
}
const leem = (sobreClaro, onde) => ate(() => iconesEscuros() === sobreClaro, `${onde}: a hora ou os botões ${sobreClaro ? "brancos sobre a página clara" : "pretos sobre fundo escuro"}`, 8000);
async function fotoDaPagina(nome) { await leem(await paginaClara(), nome); foto(nome); }
// Tela escura nos dois temas que cobre a página inteira, barras inclusive: clareia os
// ícones e devolve a cor ao fechar. No tema claro eles ficavam pretos em cima (2026-12-25).
async function porCima(nome, abrir, aberta, arquivo, comElaAberta) {
  const claro = await paginaClara();
  await leem(claro, `antes de abrir ${nome}`);
  await js(abrir); await ate(() => js(aberta), `${nome} não abriu`);
  await leem(false, nome); await espera(800); foto(arquivo);
  const visto = comElaAberta && await comElaAberta();
  sh("input keyevent 4"); await ate(() => js(`!(${aberta})`), `o voltar não fechou ${nome}`);
  await leem(claro, `depois de fechar ${nome}`);
  return visto;
}
// O X da carta ampliada abria com 75% embaixo da bateria (2026-12-26). Mede a área livre e
// cada parte da tela: [topo, direita, base, esquerda], em px da página. No WebView antigo o
// recuo é zero, e a área livre é a janela inteira.
async function foraDasBarras(onde, partes) {
  const r = await js(`(() => {
    const area = document.createElement('div'), r = {};
    area.style.cssText = 'position:fixed;visibility:hidden;inset:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    document.body.append(area);
    const lados = (el) => { const c = el.getBoundingClientRect(); return [c.top, c.right, c.bottom, c.left].map(Math.round); };
    r.livre = lados(area); area.remove();
    for (const [nome, seletor] of ${JSON.stringify(Object.entries(partes))}) r[nome] = lados(document.querySelector(seletor));
    return r;
  })()`);
  const [topo, direita, base, esquerda] = r.livre;
  for (const nome of Object.keys(partes)) {
    const [t, d, b, e] = r[nome]; // 1 px de folga: o arredondamento
    exige(t >= topo - 1 && d <= direita + 1 && b <= base + 1 && e >= esquerda - 1, `${onde}: ${nome} embaixo das barras, ${JSON.stringify(r)}`);
  }
  return r;
}
// Deitado, os três botões vão pra um lado da tela, a câmera pro outro, e a altura cai pela metade.
async function deitado(faz) {
  const gira = (v) => sh(`settings put system user_rotation ${v}`);
  let visto;
  sh("settings put system accelerometer_rotation 0"); gira(1);
  try {
    await ate(() => js("innerWidth > innerHeight"), "a tela não deitou");
    // O recuo novo chega um instante depois do tamanho: com o de antes, a medida passaria à toa.
    // Quem avisa são os botões, que vão pra direita. A câmera não serve de aviso: o emulador
    // às vezes liga sem o recorte dela, e a espera não acabava mais (2026-12-26).
    await ate(async () => { const [topo, direita] = (await foraDasBarras("", {})).livre; return !topo || direita < await js("innerWidth"); }, "o recuo das barras não acompanhou o giro");
    // Sem placa de vídeo, o emulador leva até uns 3 s pra desenhar a página girada: antes
    // disso a foto sai com o X em cima dos botões (2026-12-26).
    await espera(4000); visto = await faz();
  } finally { gira(0); }
  await ate(() => js("innerWidth < innerHeight"), "a tela não voltou a ficar em pé");
  return visto;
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
// Exclusivo: com o modo de gestos ligado junto, o Android 14 desenha os três botões e
// informa a altura da barra de gestos, e a página cobre metade deles.
sh("cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.threebutton");
// Emulador recém-ligado engasga: espera a carga baixar.
for (let i = 0; i < 12 && parseFloat(sh("cat /proc/loadavg")) > 4; i++) await espera(5000);
const webview = parseInt((sh("dumpsys webviewupdate | grep -i 'Current WebView package'").match(/, (\d+)\./) || [])[1], 10);
console.log(`site ${SITE} | Android ${sh("getprop ro.build.version.release")} | WebView ${webview}`);

sh("logcat -G 16M"); sh("logcat -c");

// ── roteiro ─────────────────────────────────────────────────────────────────
// A mesma tela do server.url (capacitor.config.json). A 1.0.0 abre em /hub, e o
// src/theme.js leva pra cá.
const ENTRADA = "/home";

await confere("primeira abertura sem rede mostra o aviso, e a volta da rede abre o site", async () => {
  rede(false); await espera(3000);
  await abre();
  await ate(() => js("!!document.getElementById('acao')"), "o aviso não apareceu", 20000);
  exige(await js("document.getElementById('titulo').textContent.length > 5"), "aviso sem texto");
  await espera(800); foto("1-sem-rede"); // o texto existe antes de estar pintado
  const pretos = iconesEscuros();
  rede(true);
  await ate(async () => (await caminho()) === ENTRADA && await montou(), "não voltou sozinho quando a rede voltou", 40000);
  exige(!pretos, "hora e botões pretos sobre o aviso, que é escuro");
});

// Android 15+ com WebView 140+: a página fica atrás das barras. O Android só informava o
// tamanho delas depois da página pintada, e em toda abertura no tema claro a tela pulava
// 49 px e a hora terminava branca sobre branco (2026-12-26). No WebView antigo o recuo é
// zero, e atrás das barras fica o fundo escuro da casca.
await confere("na abertura a tela não pula, e a hora e os botões do Android leem em cima dela", async () => {
  await espera(3000); await abre(); await ate(montou, "não montou", 25000);
  const mede = () => js(`new Promise((ok) => {
    const el = document.createElement('div'), saltos = [];
    el.style.cssText = 'position:fixed;visibility:hidden;width:env(safe-area-inset-top,0px);height:env(safe-area-inset-bottom,0px)';
    document.body.append(el);
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (e.sources || []).forEach((s) => s.node && s.node.matches && s.node.matches('main, .mobile-tabbar') && saltos.push(s.node.nodeName + ' ' + Math.round(s.previousRect.top) + '>' + Math.round(s.currentRect.top))))).observe({ type: 'layout-shift', buffered: true });
    setTimeout(() => { ok({ topo: el.offsetWidth, base: el.offsetHeight, saltos, tema: document.documentElement.getAttribute('data-theme'), faixa: Math.round(parseFloat(getComputedStyle(document.body, '::after').height)) || 0 }); el.remove(); }, 300);
  })`);
  if (webview >= 140) await ate(async () => (await mede()).topo > 0, "a página não foi pra trás das barras");
  await espera(2500);
  const r = await mede(), claro = r.tema === "light" && r.topo > 0;
  await leem(claro, "na abertura");
  foto("10-abertura");
  exige(!r.saltos.length, `a tela pulou: ${r.saltos.join(", ")}`);
  // Os três botões (48 px) pedem fundo, senão somem em cima das cartas.
  exige(r.faixa === (r.base > 36 ? r.base + 24 : 0), `faixa de ${r.faixa}px com a barra de baixo em ${r.base}px`);
  return r;
});

await confere("o site sabe que está no app, e o app fala com o nativo", async () => {
  await vai("/hub"); // não depende do ponto anterior ter passado
  await ate(() => js("!!window.SLEEVU_APP"), "a cola (src/app-casca.js) não carregou");
  const r = await js(`(async () => ({ iab: document.documentElement.getAttribute('data-iab'), share: typeof navigator.share, plugins: Object.keys(Capacitor.Plugins).sort(), info: await Capacitor.Plugins.App.getInfo(), aviso: !!document.querySelector('[data-aviso]') }))()`);
  exige(r.iab === "app", `data-iab = ${r.iab}`);
  exige(r.share === "function", "sem compartilhar");
  exige(r.info.id === PKG, `getInfo devolveu ${JSON.stringify(r.info)}`);
  exige(!r.aviso, "o aviso de anúncio apareceu no app");
  await fotoDaPagina("2-jogos");
  return r.plugins;
});

await confere("sets, set e carta abrem", async () => {
  await vai("/games/pokemon"); await ate(() => js("document.querySelectorAll('main img').length > 6"), "sets sem imagem"); await fotoDaPagina("3-sets");
  await vai("/games/pokemon/black-bolt"); await ate(() => js("document.querySelectorAll('[data-tile-card-id]').length > 20"), "set sem cartas");
  // Id com ponto (sv10.5b-172): quebrava no app de outubro.
  await vai("/games/pokemon/black-bolt/zekrom-ex-172-86"); await ate(() => js("/Zekrom/.test(document.title)"), "a carta não abriu"); await espera(1200); await fotoDaPagina("4-carta");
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
  const claro = await paginaClara(); await leem(claro, "antes de abrir o scanner");
  await js("document.querySelector('.scan-btn').click()");
  const v = await ate(() => js("(() => { const v = document.querySelector('video'); return v && v.videoWidth && !v.paused ? v.videoWidth + 'x' + v.videoHeight : ''; })()"), "a câmera não ligou", 25000);
  await leem(false, "o scanner"); await espera(800); foto("5-scanner");
  // O voltar fecha só o scanner. Até 2026-12-25 trocava a página por baixo da câmera.
  const onde = await caminho(); sh("input keyevent 4");
  await ate(() => js("!document.querySelector('.scan-modal')"), "o voltar não fechou o scanner");
  await espera(800); exige((await caminho()) === onde, "o voltar trocou a página junto com o scanner");
  await leem(claro, "depois de fechar o scanner");
  return v;
});

// O ‹ é o fechar da folha no celular. Ela espremia a própria barra do topo, o recuo sumia
// e 43% dele ficava embaixo da hora (2026-12-26).
await confere("folha da carta: o ‹ do topo fica fora das barras e fecha a folha", async () => {
  const volta = "#cardPreviewModal .cs-back", tile = ".image-open[data-preview-card-id]";
  await vai("/games/pokemon/black-bolt"); await ate(() => js(`!!document.querySelector('${tile}')`), "set sem cartas");
  await js(`document.querySelector('${tile}').click()`); await ate(() => js(`!!document.querySelector('${volta}')`), "a folha não abriu");
  await espera(800); await fotoDaPagina("14-folha-da-carta");
  const r = await foraDasBarras("em pé", { volta });
  await js(`document.querySelector('${volta}').click()`);
  await ate(() => js("!document.getElementById('cardPreviewModal') && !location.search"), "o ‹ não fechou a folha");
  exige((await caminho()) === "/games/pokemon/black-bolt", "o ‹ saiu do set junto com a folha");
  return r;
});

await confere("carta ampliada: a hora e os botões leem por cima, o X e a carta ficam fora das barras, e o voltar fecha só a foto", async () => {
  const zoom = "#cardPreviewModal [data-cs-zoom]", partes = { x: ".cs-lightbox .preview-close", carta: ".cs-lightbox img" };
  await vai("/games/pokemon/black-bolt/zekrom-ex-172-86"); await ate(() => js(`!!document.querySelector('${zoom}')`), "a carta não abriu");
  // Aberta é com a foto carregada: antes disso ela não tem tamanho pra medir.
  const r = await porCima("a carta ampliada", `document.querySelector('${zoom}').click()`, "document.querySelector('.cs-lightbox img')?.naturalWidth > 0", "11-carta-ampliada", async () => ({
    emPe: await foraDasBarras("em pé", partes),
    deitada: await deitado(() => { foto("13-carta-ampliada-deitada"); return foraDasBarras("deitado", partes); }),
  }));
  exige((await caminho()).endsWith("/zekrom-ex-172-86"), "o voltar saiu da carta junto com a foto");
  return r;
});

await confere("editor de centralização: a hora e os botões leem por cima, e o voltar fecha só ele", async () => {
  await vai("/centering");
  // Ele só abre com uma foto: uma carta desenhada aqui mesmo, sobre a mesa escura.
  await porCima("o editor de centralização", `(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 900, height: 1200 }), g = c.getContext('2d'), d = new DataTransfer();
    for (const [cor, ...area] of [['#3a3430', 0, 0, 900, 1200], ['#f6f4ec', 170, 210, 560, 782], ['#285aaa', 204, 244, 484, 708]]) { g.fillStyle = cor; g.fillRect(...area); }
    d.items.add(new File([await new Promise((ok) => c.toBlob(ok))], 'carta.png', { type: 'image/png' }));
    const campo = document.getElementById('ctrInGaleria'); campo.files = d.files; campo.dispatchEvent(new Event('change', { bubbles: true }));
  })()`, "!!document.querySelector('.ctr-editor[aria-modal=\"true\"]')", "12-editor");
  exige((await caminho()) === "/centering", "o voltar saiu do Centering junto com o editor");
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
  // O Chrome abre em duas etapas. Um pedido só, dado entre uma e outra, punha o app
  // na frente e a aba passava por cima 17 ms depois (2026-12-25, Android 17).
  await ate(async () => {
    if (!naFrente().startsWith(PKG)) sh(`am start -n ${TELA}`);
    await espera(700);
    return naFrente().startsWith(PKG);
  }, "não voltou pro app");
  exige((await caminho()) === "/hub", "o app saiu do site");
});

await confere("link do site abre no app, fechado ou aberto, e link estranho não mexe em nada", async () => {
  // O filtro do Android vale pro domínio de verdade; na PR, o app abre a prévia.
  const atende = (u) => sh(`cmd package query-activities --brief -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d '${u}' -p ${PKG}`).includes(PKG);
  exige(atende("https://sleevu.app/games/pokemon/black-bolt"), "o app não atende o link de um set");
  exige(!atende("https://sleevu.app/login?app=x"), "o app atende o /login, que tem de abrir no navegador");
  const toca = (u) => sh(`am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -n ${TELA} -d '${u}'`);
  sh(`am force-stop ${PKG}`); await espera(800);
  // O endereço curto, que está em link já compartilhado: o site leva ao oficial.
  toca(`${SITE}/games/onepiece`); await conecta();
  await ate(async () => (await caminho()) === "/games/one-piece-card-game" && await montou(), "fechado: não abriu no link", 30000);
  toca(`${SITE}/games/pokemon?origem=bancada`);
  await ate(async () => (await js("location.pathname + location.search")) === "/games/pokemon?origem=bancada" && await montou(), "aberto: não foi pro link");
  sh("input keyevent 4");
  await ate(async () => (await caminho()) === "/games/one-piece-card-game", "o voltar não devolveu a página de antes");
  const antes = await js("location.href");
  for (const u of [`${SITE}/games/../login#access_token=x`, "https://example.com/games", `https://example.com\\@${new URL(SITE).host}/games`]) { toca(u); await espera(1200); }
  exige((await js("location.href")) === antes, `link estranho levou pra ${await js("location.href")}`);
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
  await espera(1500); await fotoDaPagina("8-login-volta");
});

await confere("sem rede, o que já foi visto abre do aparelho", async () => {
  await vai("/games/pokemon"); await espera(4000);
  rede(false); await espera(3000);
  await abre();
  await ate(async () => (await caminho()) === ENTRADA && await montou(), "a entrada não abriu do aparelho", 25000);
  await ate(() => js("!document.querySelector('#hjDestaques[aria-busy], .hj-falhou')"), "a entrada abriu sem o conteúdo do dia");
  exige(!(await js("!!document.getElementById('acao')")), "o aviso cobriu a página guardada");
  await vai("/games/pokemon"); await fotoDaPagina("9-sem-rede-guardado");
  // O shared.js espera a rede pra sincronizar a coleção (evento "online").
  exige(await js("navigator.onLine === false"), "o site não percebe que está sem rede");
  rede(true);
});

// A cola tem nome com hash e chega na 1ª página antes do service worker. Medido em
// 2027-01-01: nenhum cache dele a tinha até a 2ª abertura. Quem salva é o cache HTTP do
// WebView, que mora na pasta de cache do app, a que o Android esvazia quando falta espaço.
async function aberturaUnica() {
  rede(true); await espera(3000);
  exige(/Success/.test(sh(`pm clear ${PKG}`)), "não limpou o app");
  await abre(); await ate(montou, "não montou", 30000);
  await ate(() => js("!!window.SLEEVU_APP"), "a 1ª abertura veio sem a cola");
  await ate(() => js("navigator.serviceWorker.controller?.state === 'activated'"), "o service worker não assumiu", 90000);
  await espera(2000);
  return js(`(async () => { const r = []; for (const n of await caches.keys()) for (const q of await (await caches.open(n)).keys()) if (/app-casca/.test(q.url)) r.push(n + ' ' + q.url); return r; })()`);
}
for (const [caso, limpa] of [["com o cache HTTP", false], ["sem o cache HTTP", true]]) await confere(`sem rede logo depois da 1ª abertura, ${caso}, a cola está lá`, async () => {
  const guardada = await aberturaUnica();
  rede(false); await espera(3000);
  sh(`am force-stop ${PKG}`); await espera(800);
  const pasta = sh(`ls /data/data/${PKG}/cache /data/data/${PKG}/cache/WebView/Default`);
  if (limpa) sh(`rm -rf /data/data/${PKG}/cache/WebView`);
  await abre();
  await ate(async () => (await caminho()) === ENTRADA && await montou(), "a entrada não abriu do aparelho", 25000);
  await espera(3000);
  const r = { guardada, pasta: pasta.split("\n"), cola: await js("!!window.SLEEVU_APP"), share: await js("typeof navigator.share"), pedido: await js("performance.getEntriesByType('resource').filter((e) => /app-casca/.test(e.name)).map((e) => e.name + ' ' + e.decodedBodySize)") };
  foto(limpa ? "15-sem-cola" : "16-com-http"); rede(true);
  exige(r.cola, `a página abriu sem a cola ${JSON.stringify(r)}`);
  return r;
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
