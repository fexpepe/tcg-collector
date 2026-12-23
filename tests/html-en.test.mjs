// O HTML das páginas da raiz em inglês (scripts/html-en.mjs, 2026-12-04, passo
// 4 da troca de público; docs/IDIOMAS.md).
//
// O que se trava aqui:
//   - toda página da raiz (menos o blog e as ferramentas do dono) nasce com
//     lang="en" e com o texto marcado igual ao inglês do i18n: mexeu num texto
//     em inglês e não rodou o gerador, reprova;
//   - o blog e as ferramentas do dono seguem em português;
//   - a troca é a do applyTranslations do shared.js (texto escapado, HTML
//     de confiança, placeholder, title e aria-label), elemento vazio fica
//     vazio, o de fora vence o de dentro, {game} vira Pokémon, chave sem
//     inglês é acusada;
//   - o <head> (descrição, Open Graph, Twitter), traduzido à mão no passo 4,
//     não volta pro português.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { paginaEmIngles, paginasDaRaiz, lerMensagensEn, FORA } from "../scripts/html-en.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, f), "utf8").replace(/\r\n/g, "\n");
const EN = lerMensagensEn();

test("toda página da raiz está em inglês e em dia com o i18n (rode node scripts/html-en.mjs)", () => {
  const paginas = paginasDaRaiz();
  assert.ok(paginas.length >= 40, `só ${paginas.length} páginas`);
  for (const f of ["index.html", "hub.html", "explore.html", "faq.html", "sets.html", "detail.html", "collection.html", "404.html"]) {
    assert.ok(paginas.includes(f), `${f} fora da lista`);
  }
  const atrasadas = [];
  for (const f of paginas) {
    const html = ler(f);
    assert.match(html, /<html lang="en"[\s>]/, `${f}: lang`);
    const r = paginaEmIngles(html, EN);
    assert.deepEqual(r.faltam, [], `${f}: chave sem inglês no i18n`);
    if (r.html !== html) atrasadas.push(f);
  }
  assert.deepEqual(atrasadas, [], "HTML fora do inglês do i18n: rode node scripts/html-en.mjs e commite");
});

test("o blog e as ferramentas do dono seguem em português", () => {
  assert.deepEqual([...FORA].sort(), ["admin.html", "blog-editor.html", "blog-post.html", "blog.html", "listas.html", "scanner-fotos.html"]);
  for (const f of ["blog.html", "blog-post.html", "admin.html", "blog-editor.html", "scanner-fotos.html"]) assert.match(ler(f), /<html lang="pt-BR"/, f);
});

test("imagem de compartilhamento: inglês na raiz, português no blog", () => {
  // O og-image.png tinha a chamada em português ("Sua coleção de cartas,
  // levada a sério.") e era o que o WhatsApp e o X mostravam até pras páginas
  // em inglês. Desde 2026-12-04 é inglês, e o blog (pt-BR) aponta a cópia em
  // português, og-image-pt.png. Os dois saem do scripts/build-og-image.mjs.
  const imagens = (html) => [...html.matchAll(/<meta (?:property="og:image"|name="twitter:image") content="([^"]+)">/g)].map((m) => m[1]);
  for (const f of paginasDaRaiz()) {
    for (const url of imagens(ler(f))) {
      assert.notEqual(url, "https://sleevu.app/og-image-pt.png", `${f}: página em inglês com a imagem em português`);
    }
  }
  for (const f of ["blog.html", "blog-post.html"]) {
    assert.deepEqual(imagens(ler(f)), ["https://sleevu.app/og-image-pt.png", "https://sleevu.app/og-image-pt.png"], f);
  }
  const visivel = (html) => html.split("<body>")[1].replace(/<[^>]+>/g, " ");
  const en = ler("scripts/og/og-image.html");
  const pt = ler("scripts/og/og-image-pt.html");
  assert.match(en, /<html lang="en">/);
  assert.match(pt, /<html lang="pt-BR">/);
  assert.doesNotMatch(visivel(en), /[ãõçâêáíú]|\b(?:coleção|cartas|jogos|grátis|preços|sem)\b/i, "og-image.html com texto em português");
  assert.match(visivel(pt), /Sua coleção de cartas/);
  for (const f of ["og-image.png", "og-image-pt.png"]) {
    const png = readFileSync(join(raiz, f));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], `${f}: 1200x630 (as páginas anunciam essa medida)`);
  }
});

test("o <head> das páginas da raiz não volta pro português", () => {
  // Letras que o inglês não usa (o "é" de Pokémon é nome próprio e fica).
  const PT = /[ãõçâêô]|\b(?:coleção|cartas|você|seus?|suas?|grátis|para|pra|sobre o)\b/i;
  const ruins = [];
  for (const f of paginasDaRaiz()) {
    const head = ler(f).split("</head>")[0];
    for (const m of head.matchAll(/<meta (?:name|property)="(description|og:title|og:description|twitter:title|twitter:description)" content="([^"]*)">/g)) {
      if (PT.test(m[2])) ruins.push(`${f} ${m[1]}: ${m[2].slice(0, 60)}`);
    }
    const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(head);
    if (ld && /"inLanguage": "pt-BR"/.test(ld[1])) ruins.push(`${f}: JSON-LD com inLanguage pt-BR`);
  }
  assert.deepEqual(ruins, []);
});

test("a troca: texto escapado, HTML de confiança, atributos, {game} e o lang", () => {
  const en = {
    "a.txt": "Cards & <more>", "a.html": "<strong>Bold</strong> text", "a.ph": "Search…", "a.tt": "Grid \"view\"",
    "a.aria": "Pages", "a.jogo": "Your {game} collection", "a.fora": "Outer", "a.dentro": "Inner"
  };
  const html = `<!doctype html>
<html lang="pt-BR" data-x="1">
<head><title data-i18n="a.txt">Cartas</title></head>
<body>
  <p data-i18n="a.txt">Cartas &amp; mais</p>
  <div data-i18n-html="a.html"><b>Negrito</b> texto</div>
  <input placeholder="Buscar" data-i18n-placeholder="a.ph">
  <input data-i18n-placeholder="a.ph" type="text">
  <button title="Grade" data-i18n-title="a.tt" data-i18n-aria="a.aria" aria-label="Páginas"><svg><path d="M0 0"/></svg></button>
  <h2 data-i18n="a.jogo">Sua coleção</h2>
  <div data-i18n-html="a.fora"><span data-i18n="a.dentro">Dentro</span></div>
</body>
</html>`;
  const { html: saida, faltam } = paginaEmIngles(html, en);
  assert.deepEqual(faltam, []);
  assert.match(saida, /<html lang="en" data-x="1">/);
  assert.match(saida, /<title data-i18n="a\.txt">Cards &amp; &lt;more&gt;<\/title>/);
  assert.match(saida, /<p data-i18n="a\.txt">Cards &amp; &lt;more&gt;<\/p>/);
  assert.match(saida, /<div data-i18n-html="a\.html"><strong>Bold<\/strong> text<\/div>/);
  assert.match(saida, /<input placeholder="Search…" data-i18n-placeholder="a\.ph">/);
  assert.match(saida, /<input data-i18n-placeholder="a\.ph" type="text" placeholder="Search…">/, "atributo que falta entra");
  assert.match(saida, /<button title="Grid &quot;view&quot;" data-i18n-title="a\.tt" data-i18n-aria="a\.aria" aria-label="Pages"><svg><path d="M0 0"\/><\/svg><\/button>/, "o conteúdo sem chave fica");
  assert.match(saida, /<h2 data-i18n="a\.jogo">Your Pokémon collection<\/h2>/);
  assert.match(saida, /<div data-i18n-html="a\.fora">Outer<\/div>/, "o de fora vence, como no navegador");
  assert.equal(paginaEmIngles(saida, en).html, saida, "rodar de novo não muda nada");
});

test("a troca: elemento vazio fica vazio; chave sem inglês fica como está e é acusada", () => {
  const html = `<html lang="pt-BR"><body><p data-i18n="boot.stuck"></p><section data-i18n-html="faq.a.free"></section><span data-i18n="nao.existe">Fica</span></body></html>`;
  const { html: saida, faltam } = paginaEmIngles(html, { "boot.stuck": "This screen didn't finish loading.", "faq.a.free": "<p>Yes.</p>" });
  assert.match(saida, /<p data-i18n="boot\.stuck"><\/p>/, "o cartão de emergência é do CSS");
  assert.match(saida, /<section data-i18n-html="faq\.a\.free"><\/section>/, "bloco vazio é do seo-estatico, no deploy");
  assert.match(saida, /<span data-i18n="nao\.existe">Fica<\/span>/);
  assert.deepEqual(faltam, ["nao.existe"]);
});

test("a troca não olha dentro de comentário nem de script", () => {
  const html = `<html lang="pt-BR"><body><!-- <p data-i18n="a">x</p> --><script>const s = '<p data-i18n="a">x</p>';</script><p data-i18n="a">y</p></body></html>`;
  const { html: saida } = paginaEmIngles(html, { a: "Z" });
  assert.ok(saida.includes(`<!-- <p data-i18n="a">x</p> -->`));
  assert.ok(saida.includes(`const s = '<p data-i18n="a">x</p>';`));
  assert.match(saida, /<p data-i18n="a">Z<\/p><\/body>/);
});
