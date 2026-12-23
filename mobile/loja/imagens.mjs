// Gera as imagens da ficha das lojas em mobile/loja/imagens/ (ver o README ao
// lado). As telas são o sleevu.app de verdade, no modo app, por um repasse local:
// a conta e a coleção são de mentira, e o Supabase, a medição e os anúncios
// ficam barrados, então rodar isto não cria visita no /admin nem toca no banco.
//
//   node mobile/loja/imagens.mjs <pasta do playwright> [pt,en,es] [painel,carta…]
//
// Fora daqui, de propósito: telas com logo de jogo (Jogos, Vintage, Sets). A
// regra de metadados do Google Play barra logo de marca sem permissão.
import { createServer } from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const AQUI = dirname(fileURLToPath(import.meta.url)), RAIZ = join(AQUI, "..", ".."), SAIDA = join(AQUI, "imagens");
const [pw, idiomas = "pt,en,es", so = ""] = process.argv.slice(2);
if (!pw) { console.error("Uso: node mobile/loja/imagens.mjs <pasta do playwright> [idiomas] [telas]"); process.exit(1); }
const { chromium } = createRequire(import.meta.url)(resolve(pw));
const SITE = "https://sleevu.app", PORTA = 4182, LOCAL = `http://127.0.0.1:${PORTA}`;
const LOCALE = { pt: "pt-BR", en: "en-US", es: "es-ES" }, MOEDA = { pt: "BRL", en: "USD", es: "EUR" };

// Rota, quanto rolar (px) e legenda. A tela mostra o que a legenda diz, e no
// set a rolagem também tira o logo dele do quadro. A legenda não diz "grátis", "melhor"
// nem "baixe": o Google recomenda contra. E fica em até 20% da imagem.
const TELAS = {
  painel: { rota: "/dashboard", pt: "Quanto vale a sua coleção hoje", en: "What your collection is worth today", es: "Cuánto vale tu colección hoy" },
  colecao: { rota: "/collection", rola: 304, pt: "Cartas de vários jogos num lugar só", en: "Cards from many games in one place", es: "Cartas de varios juegos en un solo lugar" },
  set: { rota: "/games/pokemon/sv03-5-151", rola: 384, pt: "Veja o que falta em cada set", en: "See what's missing from each set", es: "Mira qué falta en cada set" },
  carta: { rota: "/games/pokemon/sv03-5-151/charizard-ex-199-165", rola: 520, pt: "Preço de mercado, com histórico", en: "Market price, with its history", es: "Precio de mercado, con historial" },
  desejos: { rota: "/wishlist", rola: 96, pt: "Lista de desejos com o total que falta", en: "A wishlist with the total still to buy", es: "Lista de deseos con el total que falta" }
};

const repasse = createServer(async (q, r) => {
  try {
    const corpo = await new Promise((ok) => { const b = []; q.on("data", (x) => b.push(x)); q.on("end", () => ok(Buffer.concat(b))); });
    const resp = await fetch(SITE + q.url, { method: q.method, redirect: "manual", headers: { accept: q.headers.accept || "*/*", "content-type": q.headers["content-type"] || "text/plain" }, body: /^(GET|HEAD)$/.test(q.method) ? undefined : corpo });
    const h = {};
    for (const k of ["content-type", "location"]) if (resp.headers.get(k)) h[k] = resp.headers.get(k).replace(SITE, LOCAL);
    r.writeHead(resp.status, h); r.end(Buffer.from(await resp.arrayBuffer()));
  } catch (e) { r.writeHead(502); r.end(); }
}).listen(PORTA, "127.0.0.1");

const ID = "00000000-0000-0000-0000-000000000009";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const sessao = { access_token: `${b64({ alg: "HS256" })}.${b64({ sub: ID, exp: Math.floor(Date.now() / 1e3) + 3600 })}.x`, refresh_token: "r", user: { id: ID, email: "colecao@exemplo.test" }, ts: Date.now() };
const daFonte = (p) => readFileSync(join(RAIZ, p));
const fonte = `@font-face{font-family:Outfit;src:url(data:font/woff2;base64,${daFonte("assets/fonts/outfit-latin.woff2").toString("base64")}) format("woff2");font-weight:100 900}`;

const nav = await chromium.launch();
async function barraTudo(ctx) {
  await ctx.route((u) => u.hostname !== "127.0.0.1", (rota) => {
    const u = new URL(rota.request().url());
    if (/supabase\.co$/.test(u.hostname)) return rota.fulfill({ json: u.pathname.endsWith("/profiles") ? [{ handle: "colecao", display_name: "Sleevu", is_public: false, show_values: true, updated_at: new Date().toISOString() }] : [] });
    return rota.request().resourceType() === "image" ? rota.continue() : rota.abort();
  });
}

// A coleção de exemplo: o 151 quase inteiro e um punhado de cada jogo.
async function semente() {
  const cartas = await (await fetch(`${SITE}/data/sets/en/sv03.5.json`)).json();
  const lista = Array.isArray(cartas) ? cartas : cartas.cards;
  const ctx = await nav.newContext({ serviceWorkers: "block" }); await barraTudo(ctx);
  const pg = await ctx.newPage(); await pg.goto(`${LOCAL}/about`, { waitUntil: "load" });
  const outras = await pg.evaluate(async (buscas) => {
    const r = {};
    for (const [jogo, termo] of buscas) {
      try { const a = await window.TCGShared.searchApiFull(jogo, termo); r[jogo] = (Array.isArray(a) ? a : (a && (a.cards || a.results)) || []).filter((c) => c.image || c.img).slice(0, 14).map((c) => [c.id, (c.variants || ["Normal"])[0]]); } catch (e) { r[jogo] = String(e); }
    }
    return r;
  }, [["onepiece", "Zoro"], ["magic", "Dragon"], ["digimon", "Agumon"], ["ygo", "Dark Magician"]]);
  await ctx.close();
  const uma = (pares) => Object.fromEntries(pares.map(([id, v]) => [id, { [v]: { NM: 1 } }]));
  const s = { "tcg-collector-pokemon-collection-v3": uma(lista.filter((c, i) => (i < 165 ? i % 4 !== 3 : i % 3 === 0)).map((c) => [c.id, (c.variants || ["Normal"])[0]])) };
  for (const [jogo, pares] of Object.entries(outras)) {
    if (!Array.isArray(pares) || !pares.length) { console.log("sem cartas de", jogo, pares); continue; }
    s[`tcg-collector-${jogo}-collection-v3`] = uma(pares);
  }
  const quero = lista.filter((c, i) => i >= 165 && i % 3 === 1).slice(0, 8);
  s["tcg-collector-pokemon-wishlist-v1"] = Object.fromEntries(quero.map((c) => [c.id, [(c.variants || ["Normal"])[0]]]));
  s["tcg-primeiros-passos-v1"] = { off: 1 };
  return s;
}

const moldura = (tela, legenda) => `<style>${fonte}*{margin:0;box-sizing:border-box}body{width:432px;height:768px;background:linear-gradient(160deg,#7f1d1d,#1b1216 55%);font-family:Outfit;color:#fff;overflow:hidden}
h1{height:132px;display:flex;align-items:center;justify-content:center;text-align:center;padding:14px 30px 0;font-size:29px;line-height:1.15;font-weight:700;letter-spacing:-.01em;text-wrap:balance}
img{display:block;width:384px;height:612px;margin:8px auto 0;border-radius:18px;box-shadow:0 0 0 1px rgba(255,255,255,.18),0 18px 50px rgba(0,0,0,.5)}</style><h1>${legenda}</h1><img src="data:image/png;base64,${tela.toString("base64")}">`;

const DESTAQUE = { pt: "Sua coleção de cartas, levada a sério", en: "Your card collection, taken seriously", es: "Tu colección de cartas, en serio" };
const wordmark = daFonte("assets/brand/sleevu-wordmark.svg").toString("base64");
const destaque = (frase) => `<style>${fonte}*{margin:0;box-sizing:border-box}body{width:1024px;height:500px;position:relative;overflow:hidden;background:linear-gradient(120deg,#dc2626,#7f1d1d 70%);font-family:Outfit;color:#fff}
.t{position:absolute;left:84px;top:142px;width:520px}.t img{height:104px;display:block;filter:brightness(0) invert(1)}.t p{margin-top:30px;font-size:42px;line-height:1.15;font-weight:600;letter-spacing:-.01em;text-wrap:balance}
.c{position:absolute;width:172px;height:240px;border-radius:14px;border:5px solid rgba(255,255,255,.92);background:linear-gradient(150deg,#d9605f,#9b2c2c);box-shadow:0 18px 40px rgba(60,0,0,.35)}
.c:before{content:"";position:absolute;inset:16px 16px 100px;border-radius:6px;background:rgba(255,255,255,.28)}.c:after{content:"";position:absolute;left:16px;right:48px;bottom:62px;height:12px;border-radius:6px;background:rgba(255,255,255,.5);box-shadow:0 24px 0 -1px rgba(255,255,255,.3)}</style>
<div class="t"><img src="data:image/svg+xml;base64,${wordmark}"><p>${frase}</p></div>
<div class="c" style="left:640px;top:142px;transform:rotate(-14deg)"></div><div class="c" style="left:726px;top:118px;transform:rotate(-2deg)"></div><div class="c" style="left:812px;top:142px;transform:rotate(10deg)"></div>`;

async function fotografa(html, w, h, escala, arquivo, tipo) {
  const pg = await nav.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: escala });
  await pg.setContent(html, { waitUntil: "load" }); await pg.evaluate(() => document.fonts.ready);
  await pg.screenshot({ path: join(SAIDA, arquivo), type: tipo, ...(tipo === "jpeg" ? { quality: 86 } : {}) }); await pg.close();
}

mkdirSync(SAIDA, { recursive: true });
const sem = await semente();
const querTela = (n) => !so || so.split(",").includes(n);
await Promise.all(idiomas.split(",").map(async (lang) => {
  const ctx = await nav.newContext({ viewport: { width: 384, height: 612 }, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: LOCALE[lang] });
  await ctx.addInitScript(([s, lang, moeda, sem]) => {
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { App: { addListener() {}, removeAllListeners() {}, minimizeApp() {} } } };
    if (localStorage.getItem("tcg-supabase-session-v1")) return;
    localStorage.setItem("tcg-supabase-session-v1", JSON.stringify(s));
    localStorage.setItem("tcg-collector-ui-lang-v1", lang); localStorage.setItem("tcg-collector-currency-v1", moeda); localStorage.setItem("tcg-collector-theme-v1", "dark");
    for (const k in sem) localStorage.setItem(k, JSON.stringify(sem[k]));
  }, [sessao, lang, MOEDA[lang], sem]);
  await barraTudo(ctx);
  for (const [nome, t] of Object.entries(TELAS).filter(([n]) => querTela(n))) {
    const pg = await ctx.newPage(); pg.on("pageerror", (e) => console.log(lang, nome, "erro:", e.message.slice(0, 120)));
    const r = await pg.goto(LOCAL + t.rota, { waitUntil: "load", timeout: 40000 });
    await pg.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(1500);
    if (t.rola) { await pg.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), t.rola); await pg.waitForTimeout(1800); }
    const tela = await pg.screenshot(); await pg.close();
    await fotografa(moldura(tela, t[lang]), 432, 768, 2.5, `${lang}-${Object.keys(TELAS).indexOf(nome) + 1}-${nome}.jpg`, "jpeg");
    console.log(lang, nome, r.status());
  }
  if (querTela("destaque")) await fotografa(destaque(DESTAQUE[lang]), 1024, 500, 1, `${lang}-destaque.png`, "png");
}));
await nav.close(); repasse.close();
