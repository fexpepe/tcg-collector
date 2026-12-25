// Varredura de vendas por TERMO no Yahoo Leilões e no Mercari, sem abrir o
// Chrome de ninguém (2026-12-25). É a coleta do Japão da extensão
// (scripts/precos-vendas/extensao/) num navegador de fundo (Playwright): o
// termo do jogo é paginado até o fim, cada venda é guardada CRUA, e quem
// decide de qual carta ela é continua sendo o classificador do nucleo.js +
// perfis.js, na hora de exportar (scripts/precos-vendas/exporta.mjs).
//
// Por que por termo e não por carta: medido em 09–10/12/2026, a busca do
// termo acha as mesmas vendas da busca por carta com dezenas de pedidos em vez
// de milhares (o Naruto Card Game inteiro: 241 páginas em vez de ~1.200
// buscas). E uma varredura serve a TODOS os sets do jogo de uma vez.
//
// O 130point (eBay) fica de fora de propósito: os termos dele proíbem uso
// automatizado ("any automated use of the Platform or its Services is
// prohibited", lido em 25/12/2026), e ele ainda tem uma verificação do
// Cloudflare, que não se contorna.
//
// Educação com a loja: uma página por vez, 30–45 s entre páginas e +60 s a
// cada 10, só endereços que o robots.txt das duas libera (/closedsearch/closedsearch
// e /search). Página que não veio pausa 10 min; na 3ª falha seguida, para e
// diz onde parou. Rodar de novo RETOMA (o estado fica na pasta de saída).
//
// Limites de cada loja, medidos:
//   Yahoo    guarda 180 dias de encerrados; 50 por página, sem teto.
//   Mercari  ~1 ano de vendidos, mas a busca para na página 100 (~12 mil
//            anúncios): termo largo precisa de FAIXAS de preço (--faixas), e
//            cada faixa tem o próprio teto.
//
// Uso:
//   node scripts/precos-vendas/varre.mjs --loja mercari --termo "ナルティメットカードバトル" --saida <pasta>
//   node scripts/precos-vendas/varre.mjs --loja mercari --termo "NARUTO カードゲーム" --faixas 300-999,1000-1799,1800-2999,3000-5999,6000-14999,15000-9999999 --saida <pasta>
//   node scripts/precos-vendas/varre.mjs --loja yahoo --termo "ナルティメットカードバトル" --saida <pasta>
//   --termo repete (um depois do outro). --desde AAAA-MM-DD: no Yahoo, para
//   quando as vendas ficam mais velhas que a data; no Mercari, quando os
//   ANÚNCIOS ficam (a ordem de lá é a data do anúncio, não a da venda).
//
// Saída: <pasta>/<loja>.jsonl, uma venda por linha: { id, t, jpy, ms, img }.
// A pasta fica FORA do repositório: título e foto de anúncio não entram no
// git, só a exportação (dias e preço por carta).
//
// Playwright: `npm install --no-save playwright`, ou o caminho de um que já
// exista na máquina em PLAYWRIGHT_DIR (a pasta node_modules que o contém).
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const POR_PAGINA_YAHOO = 50;

export function leArgs(argv) {
  const o = { termos: [], faixas: [""], desde: 0, paginas: Infinity };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    if (a === "--loja") { o.loja = v; i++; }
    else if (a === "--termo") { o.termos.push(v); i++; }
    else if (a === "--saida") { o.saida = v; i++; }
    else if (a === "--faixas") { o.faixas = String(v || "").split(",").filter(Boolean); i++; }
    else if (a === "--desde") { o.desde = Date.parse(v + "T00:00:00Z"); i++; }
    else if (a === "--paginas") { o.paginas = +v; i++; }
    else throw new Error("opção desconhecida: " + a);
  }
  if (!["yahoo", "mercari"].includes(o.loja)) throw new Error("--loja yahoo ou mercari (o 130point é pela extensão)");
  if (!o.termos.length || !o.saida) throw new Error("faltou --termo ou --saida");
  if (Number.isNaN(o.desde)) throw new Error("--desde AAAA-MM-DD");
  for (const f of o.faixas) if (f && !/^\d+-\d+$/.test(f)) throw new Error("faixa fora do formato min-max: " + f);
  return o;
}

export const enderecos = {
  // p = página a partir de 0.
  // Yahoo sem o "n=" (itens por página): o robots.txt libera
  // /closedsearch/closedsearch, mas pede que robô não use esse parâmetro
  // (conferido em 25/12/2026). Fica a página padrão, de 50.
  yahoo: (termo, faixa, p) => "https://auctions.yahoo.co.jp/closedsearch/closedsearch?p=" + encodeURIComponent(termo) + "&b=" + (p * POR_PAGINA_YAHOO + 1),
  mercari: (termo, faixa, p) => {
    const [min, max] = (faixa || "").split("-");
    return "https://jp.mercari.com/search?keyword=" + encodeURIComponent(termo) + "&status=sold_out&sort=created_time&order=desc"
      + (faixa ? "&price_min=" + min + "&price_max=" + max : "") + (p ? "&page_token=v1%3A" + p : "");
  },
};

// O __NEXT_DATA__ do Yahoo → { itens, total }, ou null se a lista não veio.
export function leYahoo(html) {
  const m = String(html).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  const pilha = [JSON.parse(m[1])];
  let L = null;
  while (pilha.length && !L) {
    const v = pilha.pop();
    if (!v || typeof v !== "object") continue;
    if (v.listing && Array.isArray(v.listing.items)) L = v.listing;
    else for (const k in v) pilha.push(v[k]);
  }
  if (!L) return null;
  return {
    itens: L.items.filter((i) => i.price > 0).map((i) => ({ id: i.auctionId, t: i.title, jpy: +i.price, ms: Date.parse(i.endTime), img: i.imageUrl || "" })),
    total: +L.totalResultsAvailable || 0,
  };
}

// A resposta da busca do Mercari → { itens, fim }. A venda não traz a data
// exata: vale a última atualização do anúncio, como na extensão. `criado` só
// serve pra saber onde parar.
export function leMercari(j) {
  if (!j || !Array.isArray(j.items)) return null;
  return {
    itens: j.items.filter((i) => /SOLD_OUT|TRADING/.test(i.status) && +i.price > 0)
      .map((i) => ({ id: i.id, t: i.name, jpy: +i.price, ms: +i.updated * 1000, criado: +i.created * 1000, img: (i.thumbnails && i.thumbnails[0]) || "" })),
    n: j.items.length,
    fim: !(j.meta && j.meta.nextPageToken),
  };
}

export async function carregaPlaywright() {
  try { return await import("playwright"); } catch (e) { /* segue */ }
  const dir = process.env.PLAYWRIGHT_DIR;
  if (dir) return createRequire(path.join(dir, "x.js"))("playwright");
  console.error("Sem Playwright: npm install --no-save playwright, ou PLAYWRIGHT_DIR=<pasta node_modules>");
  process.exit(2);
}

const dorme = (ms) => new Promise((r) => setTimeout(r, ms));

async function roda(o) {
  await mkdir(o.saida, { recursive: true });
  const arqVendas = path.join(o.saida, o.loja + ".jsonl");
  const arqEstado = path.join(o.saida, o.loja + "-estado.json");
  const estado = await readFile(arqEstado, "utf8").then(JSON.parse, () => ({ buscas: {} }));
  const visto = new Set((await readFile(arqVendas, "utf8").catch(() => "")).split("\n").filter(Boolean).map((l) => JSON.parse(l).id));
  const { chromium } = await carregaPlaywright();
  const nav = await chromium.launch({ headless: true });
  const ctx = await nav.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo" });
  const pag = await ctx.newPage();
  // Imagem, fonte e vídeo não servem pra nada aqui: menos peso pra loja.
  await pag.route("**/*", (r) => (["image", "font", "media"].includes(r.request().resourceType()) ? r.abort() : r.continue()));

  const busca = async (termo, faixa, p) => {
    const url = enderecos[o.loja](termo, faixa, p);
    if (o.loja === "yahoo") {
      const r = await pag.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
      if (!r || r.status() !== 200) return null;
      return leYahoo(await pag.content());
    }
    const espera = pag.waitForResponse((r) => /entities:search/.test(r.url()) && r.request().method() === "POST" && r.status() === 200, { timeout: 60000 });
    espera.catch(() => {});
    await pag.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    return leMercari(await (await espera).json());
  };

  let pedidos = 0;
  const pausa = async () => { pedidos++; await dorme(30000 + Math.random() * 15000 + (pedidos % 10 === 0 ? 60000 : 0)); };
  try {
    for (const termo of o.termos) for (const faixa of o.loja === "mercari" ? o.faixas : [""]) {
      const chave = termo + "|" + faixa;
      const e = estado.buscas[chave] || (estado.buscas[chave] = { pagina: 0, fim: false });
      while (!e.fim && e.pagina < o.paginas) {
        let x = null, motivo = "";
        for (let tent = 1; tent <= 3; tent++) {
          motivo = "";
          try { x = await busca(termo, faixa, e.pagina); if (!x) motivo = "a lista não veio"; } catch (err) { motivo = err.message.split("\n")[0]; }
          if (!motivo) break;
          // Depois da 1ª página, o Yahoo devolve página sem lista quando o fim
          // andou: é fim, não bloqueio.
          if (o.loja === "yahoo" && e.pagina > 0 && motivo === "a lista não veio") { x = { itens: [], total: 0 }; motivo = ""; break; }
          console.log(new Date().toISOString(), chave, "página", e.pagina + 1, "falhou:", motivo, "tentativa", tent);
          if (tent < 3) await dorme(600000);
        }
        if (motivo) throw new Error("parou em " + chave + " página " + (e.pagina + 1) + ": " + motivo);
        const novos = x.itens.filter((v) => !visto.has(v.id) && v.ms > 0);
        novos.forEach((v) => visto.add(v.id));
        if (novos.length) await appendFile(arqVendas, novos.map((v) => JSON.stringify({ id: v.id, t: v.t, jpy: v.jpy, ms: v.ms, img: v.img, criado: v.criado })).join("\n") + "\n", "utf8");
        e.pagina++;
        // A data da página é a do MEIO dela: anúncio velho reativado aparece no
        // meio dos novos (2023 na 2ª página do ナルティメットカードバトル).
        const datas = x.itens.map((v) => v.criado || v.ms).sort((a, b) => a - b);
        const velha = datas.length ? datas[datas.length >> 1] : 0;
        e.ate = velha ? new Date(velha).toISOString().slice(0, 10) : e.ate;
        e.total = x.total;
        // O teto de 100 páginas do Mercari é fim calado: avisa, porque a faixa
        // precisa ser dividida pra cobrir o ano.
        if (o.loja === "mercari" && e.pagina >= 100 && !x.fim) { e.teto = true; e.fim = true; }
        e.fim = e.fim || !x.itens.length || (o.loja === "mercari" ? x.fim : e.pagina * POR_PAGINA_YAHOO >= x.total) || (o.desde && velha && velha < o.desde);
        e.em = new Date().toISOString();
        await writeFile(arqEstado, JSON.stringify(estado, null, 1), "utf8");
        console.log(e.em, chave, "página", e.pagina, "itens", x.itens.length, "novos", novos.length, "até", e.ate, e.teto ? "TETO" : e.fim ? "FIM" : "");
        await pausa();
      }
    }
  } finally { await nav.close(); }
  console.log("fim:", visto.size, "vendas em", arqVendas);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let o;
  try { o = leArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
  roda(o).catch((e) => { console.error(e.message); process.exit(1); });
}
