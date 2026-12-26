// Laboratório descartável: endereço curto ou antigo de jogo com o service worker no
// comando. node curto.mjs <base> <chromium|webkit> [caminho do playwright]
import { createRequire } from "node:module"; import { pathToFileURL } from "node:url";
const [base, motor = "chromium", onde] = process.argv.slice(2);
const pw = onde ? createRequire(import.meta.url)(onde) : await import(pathToFileURL(createRequire(process.cwd() + "/x.js").resolve("playwright")).href).then((m) => m.default || m);
const nav = await pw[motor].launch(motor === "chromium" ? { args: ["--host-resolver-rules=MAP *.supabase.co 0.0.0.0, MAP *.cloudflareinsights.com 0.0.0.0, MAP *.googlesyndication.com 0.0.0.0, MAP *.google-analytics.com 0.0.0.0, MAP *.googletagmanager.com 0.0.0.0, MAP *.doubleclick.net 0.0.0.0"] } : {});
console.log(motor, nav.version(), base);
const ctx = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const p = await ctx.newPage(); const erros = []; p.on("pageerror", (e) => erros.push(e.message.slice(0, 120)));
let trilha = []; p.on("framenavigated", (f) => { if (f === p.mainFrame()) trilha.push(new URL(f.url()).pathname + new URL(f.url()).search); });
await p.goto(base + "/games/pokemon", { waitUntil: "load" });
await p.evaluate(() => Promise.race([navigator.serviceWorker ? navigator.serviceWorker.ready.then(() => 1) : 0, new Promise((ok) => setTimeout(ok, 20000))]));
await p.waitForTimeout(8000);
await p.goto(base + "/games/pokemon", { waitUntil: "load" }); await p.waitForTimeout(2000);
const ve = () => p.evaluate(() => ({ url: location.pathname + location.search, titulo: document.title.slice(0, 60), jogo: document.documentElement.dataset.game || "", cartas: document.querySelectorAll("article.card-tile").length, sets: document.querySelectorAll(".sx-hero, .set-tile, .sx-grid > *").length, sw: !!(navigator.serviceWorker && navigator.serviceWorker.controller) }));
let ruins = 0;
const casos = [
  ["/games/magic", "/games/magic-the-gathering", (v) => v.jogo === "magic"],
  ["/games/yugioh", "/games/yu-gi-oh", (v) => v.jogo !== "pokemon"],
  ["/games/mtg/final-fantasy", "/games/magic-the-gathering/final-fantasy", (v) => v.cartas > 10],
  ["/games/naruto-miracle-battle", "/games/miracle-battle-carddass", (v) => v.jogo === "mbc"],
  ["/games/dragon-ball-carddass/dbc-sb01-1", "/games/dragon-ball-super-battle/dbc-sb01-1", (v) => v.cartas > 10],
  ["/games/pokemon/paldea-evolved", "/games/pokemon/paldea-evolved", (v) => v.cartas > 10, 1],
  ["/games/magic-the-gathering", "/games/magic-the-gathering", (v) => v.jogo === "magic", 1],
  ["/games/naoexiste", "/games/naoexiste", (v) => !v.sets && !v.cartas],
  ["/games/pokemon/naoexiste", "/games/pokemon/naoexiste", (v) => !v.cartas]
];
for (const [pedido, quer, ok, cargas] of casos) {
  trilha = []; await p.goto(base + pedido, { waitUntil: "load" }).catch((e) => console.log("  goto:", e.message.slice(0, 80))); await p.waitForTimeout(5000);
  const v = await ve(); const bom = v.url === quer && ok(v) && (!cargas || trilha.length === cargas); if (!bom) ruins++;
  console.log(`${bom ? "ok  " : "RUIM"} ${pedido.padEnd(40)} → ${v.url} | ${v.titulo} | ${v.jogo} | ${v.cartas} cartas, ${v.sets} sets | sw ${v.sw} | ${trilha.join(" > ")}`);
}
// Pelo toque num link, como no app: a página de onde a pessoa vem é outra do site.
await p.goto(base + "/games/pokemon", { waitUntil: "load" }); await p.waitForTimeout(1500); trilha = [];
await p.evaluate(() => { const a = document.createElement("a"); a.href = "/games/swu"; document.body.append(a); a.click(); }); await p.waitForTimeout(6000);
{ const v = await ve(); const bom = v.url === "/games/star-wars-unlimited" && v.jogo === "swu"; if (!bom) ruins++; console.log(`${bom ? "ok  " : "RUIM"} link /games/swu → ${v.url} | ${v.titulo} | ${trilha.join(" > ")}`); trilha = []; await p.goBack().catch(() => {}); await p.waitForTimeout(3000); const b = await ve(); console.log(`     voltar → ${b.url} | ${trilha.join(" > ")}`); }
await ctx.setOffline(true); trilha = [];
await p.goto(base + "/games/lorcana", { waitUntil: "load" }).catch((e) => console.log("  sem rede:", e.message.slice(0, 80))); await p.waitForTimeout(5000);
{ const v = await ve().catch((e) => ({ url: "?" + e.message.slice(0, 60) })); const bom = trilha.length <= 3 && !/game=/.test(v.url); if (!bom) ruins++; console.log(`${bom ? "ok  " : "RUIM"} sem rede /games/lorcana → ${v.url} | ${v.titulo} | ${v.sets} sets | cargas ${trilha.length}`); }
console.log("erros:", [...new Set(erros)].join(" ; ") || "nenhum"); console.log(ruins ? `${ruins} RUINS` : "tudo certo"); await nav.close(); process.exit(0);
