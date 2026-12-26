// Laboratório descartável (não vai pra main): a fila de imagens no motor do Safari.
// Abre a prévia da PR, rola a lista com embalo e confere se toda carta à vista se
// completa. node safari.mjs <endereço>
import { webkit, devices } from "playwright";
import { mkdirSync } from "node:fs";
const base = process.argv[2];
mkdirSync("fotos", { recursive: true });
const TELAS = [["set", "/games/pokemon/paldea-evolved"], ["artista", "/detail?type=artist&name=Mitsuhiro%20Arita&game=pokemon"], ["pokemon", "/detail?type=pokemon&name=Pikachu&game=pokemon"], ["explorar", "/explore?q=pikachu&game=pokemon"], ["sets", "/games/pokemon"]];
const nav = await webkit.launch();
console.log("WebKit", nav.version());
let ruins = 0;
// Imagem de 91 KB num canal de 1,6 Mbps, uma atrás da outra: 0,45 s cada.
const lenta = async (ctx) => {
  let livre = 0;
  await ctx.route(/\.(webp|png|jpe?g|avif)(\?|$)|wsrv\.nl|img\.sleevu\.app/, async (r) => {
    const agora = Date.now();
    livre = Math.max(livre, agora) + 450;
    await new Promise((ok) => setTimeout(ok, livre - agora + 150));
    await r.continue().catch(() => {});
  });
};
for (const aparelho of ["iPhone 15", "Desktop Safari"]) for (const rede of ["normal", "lenta"]) for (const modo of ["fila", "sem fila"]) for (const [nome, url] of TELAS) {
  if (rede === "lenta" && nome !== "set") continue;
  if (modo === "sem fila" && nome !== "set") continue;
  const cel = aparelho === "iPhone 15";
  const ctx = await nav.newContext({ ...devices[aparelho], serviceWorkers: rede === "lenta" || modo === "sem fila" ? "block" : "allow" });
  if (rede === "lenta") await lenta(ctx);
  if (modo === "sem fila") await ctx.route(/\/src\/fila-imagens/, (r) => r.abort());
  const p = await ctx.newPage();
  const erros = [];
  p.on("pageerror", (e) => erros.push(e.message.slice(0, 140)));
  await p.goto(base + url, { waitUntil: "load", timeout: 60000 });
  await p.waitForTimeout(rede === "lenta" ? 8000 : 3000);
  const conta = () => p.evaluate(() => {
    const T = [...document.querySelectorAll("article.card-tile")], H = innerHeight;
    const vis = T.filter((t) => { const r = t.getBoundingClientRect(); return r.height && r.bottom > 0 && r.top < H; });
    const img = (t) => t.querySelector(".image-open img, .card-image img");
    const perto = (i) => { const r = i.closest("article").getBoundingClientRect(); return r.height && r.bottom > -2400 && r.top < H + 2400; };
    return { tiles: T.length, y: Math.round(scrollY), alto: document.documentElement.scrollHeight, vis: vis.length,
      prontas: vis.filter((t) => { const i = img(t); return !i || (i.complete && i.naturalWidth > 0); }).length,
      guardadas: document.querySelectorAll("img[data-fila-src]").length,
      guardadasPerto: [...document.querySelectorAll("img[data-fila-src]")].filter(perto).length,
      semEndereco: [...document.querySelectorAll("article.card-tile img:not([src])")].filter((i) => !i.hasAttribute("data-fila-src")).length,
      fila: !!window.TCGFilaImagens, conexao: typeof navigator.connection };
  });
  const joga = (sinal, n) => p.evaluate(async ([s, vezes]) => {
    for (let i = 0; i < vezes; i++) await new Promise((ok) => { let v = 260; (function vai() { window.scrollBy(0, s * v); v *= 0.96; if (v > 3) requestAnimationFrame(vai); else ok(); })(); });
  }, [sinal, n]);
  const completa = async () => { const t0 = Date.now(); let c; do { c = await conta(); if (!c.vis || c.prontas === c.vis) return Date.now() - t0; await p.waitForTimeout(50); } while (Date.now() - t0 < 60000); return -1; };
  const antes = await conta();
  await joga(1, 5);
  const t1 = await completa();
  const longe = await conta();
  await p.waitForTimeout(rede === "lenta" ? 1000 : 4000);
  const parado = await conta();
  await p.screenshot({ path: `fotos/${cel ? "cel" : "pc"}-${rede}-${modo.replace(" ", "-")}-${nome}.png` });
  await joga(-1, 2);
  const t2 = await completa();
  await p.evaluate(() => window.scrollTo(0, 0));
  const t3 = await completa();
  const topo = await conta();
  const carta = nome !== "sets";
  const ruim = erros.length || t1 < 0 || t2 < 0 || t3 < 0 || parado.semEndereco || (modo === "fila" && !longe.fila) || (modo === "fila" && rede === "normal" && parado.guardadasPerto) || (carta && !longe.vis);
  if (ruim) ruins++;
  console.log(`${ruim ? "RUIM" : "ok  "} ${cel ? "cel" : "pc "} ${rede.padEnd(6)} ${modo.padEnd(8)} ${nome.padEnd(8)} | antes ${antes.tiles} cartas | rolou até ${longe.y} de ${longe.alto}, ${longe.tiles} cartas, fila ${longe.fila}, completa em ${t1} ms (${longe.prontas}/${longe.vis}) | parado: guardadas ${parado.guardadas}, perto ${parado.guardadasPerto}, sem endereço ${parado.semEndereco} | subiu ${t2} ms | topo ${t3} ms (${topo.prontas}/${topo.vis}) | connection ${longe.conexao} | erros ${erros.join(" ; ") || "nenhum"}`);
  await ctx.close();
}
await nav.close();
console.log(ruins ? `${ruins} RUINS` : "tudo certo");
process.exit(ruins ? 1 : 0);
