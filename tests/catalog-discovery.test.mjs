import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { catalogStats, catalogCsv, sampleSheet, reportHtml } from "../scripts/lib/catalog-stats.mjs";
import { atualizaContagem, mensagensEn, preencheTextos } from "../scripts/seo-estatico.mjs";
import { enderecosDoPost } from "../scripts/lib/sitemap.mjs";
import { B } from "../functions/blog/_comum.js";
import { guias, comGuias } from "../functions/blog/_guias.js";
import { metaDoPost } from "../functions/blog/[slug].js";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const pt = { id: "a", setId: "a", name: "Raichu", number: "001", language: "pt" };
const pages = [
  { game: "pokemon", url: "pokemon", name: "A", slug: "a",
    cards: [pt, { ...pt, id: "b", language: "en" }, { id: "c" }], slugsCartas: new Map([["a","raichu-001-pt"], ["b","raichu-001"]]) },
  { game: "naruto", url: "naruto-card-game-2002", cards: [{ id: "d" }] },
  { game: "naruto", url: "naruto-data-carddass", cards: [{ id: "e" }] }
];
const prices = async () => ({ a: { b: { md: 22 }, u: 7 }, b: { e: 1 }, c: { g: { 10: 15 } }, d: { v: { Normal: 4 } }, e: { uf: 2 } });
const date = "2026-12-29";

test("a tabela separa linhas, números únicos por set, versões e cobertura direta", async () => {
  const stats = await catalogStats(pages, prices, date);
  assert.equal(stats.games, 2);
  assert.equal(stats.extra, 1);
  assert.deepEqual(stats.totals, { cards: 4, sets: 3, records: 5, priced: 4, br: 1 });
  assert.equal(stats.vintage.cards, 2);
  assert.equal(stats.examples.br.url, "/games/pokemon/a/raichu-001-pt");
  assert.equal(stats.examples.foreign.url, "/games/pokemon/a/raichu-001");
  assert.equal(stats.rows[0].languages, "en, pt");
  assert.match(catalogCsv(stats), /"en, pt","1","2","3","2","1"/);
  const sample = sampleSheet(pages, date);
  assert.equal(sample.size, 1);
  assert.match(sample.csv, /"001","pt","https:\/\/sleevu.app\/games\/pokemon\/a\/raichu-001-pt"/);
  assert.ok(!sample.csv.includes("undefined"));
  for (const [lang, path] of [["pt","/pt-br/catalogo-tcg"], ["en","/catalog-stats"]]) {
    const html = reportHtml(stats, lang, sample.size);
    assert.ok(html.includes('<link rel="canonical" href="https://sleevu.app' + path + '">'));
    assert.ok(html.includes('hreflang="pt-BR"') && html.includes('hreflang="en"'));
    assert.ok(html.includes('href="/games/naruto-data-carddass"'));
    assert.ok(html.includes('href="/catalog-sample.csv"'));
    assert.ok(!/undefined|NaN/.test(html));
    const ld = JSON.parse(html.match(/application\/ld\+json">([^<]+)</)[1]);
    assert.equal(ld.url, "https://sleevu.app" + path);
    assert.equal(ld.distribution.contentUrl, "https://sleevu.app/catalog-stats.csv");
  }
});

test("fonte indisponível fica em branco no CSV, sem confundir com um catálogo sem cotação", async () => {
  const stats = await catalogStats(pages, async game => game === "pokemon" ? null : {}, date);
  assert.equal(stats.totals.priced, null);
  assert.deepEqual(stats.examples, {});
  assert.equal(stats.vintage.priced, 0);
  assert.match(catalogCsv(stats), /"en, pt","1","2","3","",""/);
  assert.match(reportHtml(stats, "pt", 0), /data-label="Com preço">—<\/td>/);
});

test("home e kit recebem o mesmo snapshot no deploy e rejeitam totais vazios", () => {
  const html = read("index.html"), admin = read("src/admin.js");
  const s = { cards: 418575, sets: 4123, games: 49 };
  const r = atualizaContagem(html, admin, s);
  assert.ok(r.html.includes("<strong>418,575</strong>"));
  assert.ok(r.html.includes("<strong>4,123</strong>"));
  assert.ok(r.admin.includes('cartas: "418.575", sets: "4.123"'));
  assert.deepEqual(atualizaContagem(r.html, r.admin, s), r);
  assert.throws(() => atualizaContagem(html, admin, {}));
  for (const href of ["/comparar", "/games", "/catalog-stats", "/blog/en/alternativas-ao-collectr"]) {
    assert.ok(html.includes('href="' + href + '"'));
  }
  const messages = mensagensEn();
  const vs = preencheTextos(read("comparar.html"), messages).html;
  assert.match(vs, /https:\/\/getcollectr.com\/track/);
  assert.match(vs, /Multiple currencies/);
  assert.match(vs, /href="\/blog\/en\/alternativas-ao-collectr"/);
  assert.ok(preencheTextos(read("faq.html"), messages).html.includes('href="/comparar"'));
});

test("cada guia tem HTML útil, links internos, canônica e alternates recíprocos nas duas línguas", () => {
  const summaries = comGuias([{ slug: "outro", published_at: "2026-12-01" }, guias[0]]);
  assert.equal(summaries.length, guias.length + 1);
  assert.ok(!JSON.stringify(summaries).includes("body_md"));
  const paths = new Set(guias.flatMap(enderecosDoPost));
  assert.equal(paths.size, 2 * guias.length);
  for (const guide of guias) for (const lang of ["pt", "en"]) {
    const version = B.versao(guide, lang);
    const meta = metaDoPost(version);
    assert.equal(meta.canonical, "https://sleevu.app" + version.caminho);
    assert.deepEqual(meta.alternativas.map(a => a.hreflang), ["pt-BR", "en", "x-default"]);
    assert.ok(B.listaHtml(summaries, lang).includes('href="' + version.caminho + '"'));
    const rendered = B.render(version.body_md, { lang, ancora: version.caminho });
    const html = B.paginaDoPostHtml(version, rendered, { card: () => null });
    assert.ok(html.includes("<h2") && html.includes('href="/games'));
    assert.ok(!html.includes("undefined"));
    for (const link of html.matchAll(/href="(\/blog\/(?:en\/)?[a-z-]+)"/g)) assert.ok(paths.has(link[1]), link[1]);
    if (guide.slug === "alternativas-ao-collectr") assert.ok(html.includes('href="/catalog-sample.csv"'));
  }
});
