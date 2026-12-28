// Novidades (/whats-new, 2026-12-24). A tela virou grade ilustrada por mês, com
// abas por tipo, e trocou de endereço (era /novidades, em português).
// Os dados do changelog são cobrados no tests/changelog-idiomas.test.mjs.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { AREAS } from "../scripts/lib/css-areas.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, f), "utf8").replace(/\r\n/g, "\n");
const html = ler("whats-new.html");
const fonte = ler("src/news.js");

const regras = fonte.match(/\/\/ <regras>[^\n]*\n([\s\S]*?)\/\/ <\/regras>/);
assert.ok(regras, "não achei o bloco <regras> no src/news.js");
const N = new Function(`${regras[1]}; return { TIPOS, LINHAS, CARTOES, corta, temArte, ordena, destaque, porMes, logoComVersao };`)();

test("ordena do mais novo pro mais antigo e mantém a ordem do arquivo no mesmo dia", () => {
  const saida = N.ordena([{ d: "2026-07-01", n: 1 }, { d: "2026-11-13", n: 2 }, null, { n: 9 }, { d: "2026-11-13", n: 3 }]);
  assert.deepEqual(saida.map((x) => x.n), [2, 3, 1]);
});

// 2026-12-28: a cópia guardada pelo service worker era a lista de antes do
// redesenho, e a tela escreveu "undefined" no lugar do ícone de toda nota.
test("nota sem tipo (lista guardada de antes do redesenho) entra como site, nunca undefined", () => {
  const saida = N.ordena([{ d: "2026-11-13", en: "x" }, { d: "2026-11-12", k: "outro" }, { d: "2026-11-11", k: "game" }]);
  assert.deepEqual(saida.map((x) => x.k), ["site", "site", "game"]);
});

test("a lista vem da rede, e a cópia guardada só entra quando a rede falha", () => {
  const rede = fonte.indexOf('le("data/changelog.json?sleevu_retry=1"');
  const guardada = fonte.indexOf('.catch(() => le("data/changelog.json"))');
  assert.ok(rede > 0 && guardada > rede, "pela rota comum do data/, o service worker entrega a lista da visita anterior");
});

test("a capa é a mais nova com carta ou print; logo sozinho não abre a página", () => {
  const logo = { d: "2026-11-13", logo: "x" };
  const print = { d: "2026-11-10", shot: "y" };
  assert.equal(N.destaque([{ d: "2026-11-14" }, logo, print]), print);
  assert.equal(N.destaque([{ d: "2026-11-14" }, logo]), null);
});

test("a capa conta no total do mês, mas não se repete, e mês que só tinha ela some", () => {
  const capa = { d: "2026-11-13", cards: [] };
  const meses = N.porMes([capa, { d: "2026-11-09" }, { d: "2026-10-02", logo: "x" }], capa);
  assert.deepEqual(meses.map((m) => [m.mes, m.n, m.cartoes.length, m.linhas.length]), [["2026-11", 2, 0, 1], ["2026-10", 1, 1, 0]]);
  assert.deepEqual(N.porMes([capa], capa), []);
});

test("mês com muitos cartões guarda o resto num botão, mas não por um ou dois", () => {
  const mes = (n) => N.corta(Array.from({ length: n }, (_, i) => i)).map((l) => l.length);
  assert.deepEqual(mes(N.CARTOES), [N.CARTOES, 0]);
  assert.deepEqual(mes(N.CARTOES + 2), [N.CARTOES + 2, 0]);
  assert.deepEqual(mes(N.CARTOES + 3), [N.CARTOES, 3]);
  assert.deepEqual(N.corta([1, 2, 3])[0], [1, 2, 3]);
});

test("logo de jogo leva a mesma versão que o hub usa", () => {
  assert.equal(N.logoComVersao("assets/games/naruto.webp"), "assets/games/naruto.webp?v=2");
  assert.equal(N.logoComVersao("assets/news/hub.webp"), "assets/news/hub.webp");
});

test("a página está no endereço novo e o antigo redireciona", () => {
  assert.ok(!existsSync(join(raiz, "novidades.html")), "novidades.html voltou: ele venceria o 301 do _redirects");
  assert.match(html, /<link rel="canonical" href="https:\/\/sleevu\.app\/whats-new">/);
  assert.match(html, /data-active-page="whats-new"/);
  assert.match(ler("_redirects"), /^\/novidades\s+\/whats-new\s+301$/m);
  assert.ok(existsSync(join(raiz, "functions/whats-new.js")));
});

test("abas do HTML = tipos do script", () => {
  const nas = [...html.matchAll(/data-nov-tab="([a-z]*)"/g)].map((m) => m[1]);
  assert.deepEqual(nas, ["", ...N.TIPOS]);
});

test("o menu Mais leva até a página, embaixo dos Lançamentos", () => {
  const shared = ler("src/shared.js");
  assert.match(shared, /megaCol\("nav\.colFollow", link\("lancamentos", "rel\.heading"\) \+ link\("whats-new", "news\.heading"\)\)/);
  assert.match(shared, /const moreActive = \[[^\]]*"whats-new"/, "a página não acende o Mais");
  assert.doesNotMatch(shared, /href="novidades"/, "sobrou link pro endereço antigo");
});

test("a página carrega os textos e o script dela, na ordem, com a folha de CSS própria", () => {
  const scripts = [...html.matchAll(/<script defer src="src\/([a-z0-9-]+\.js)"[^>]*><\/script>/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ["i18n.js", "i18n-novidades.js", "shared.js", "news.js"]);
  const area = AREAS.find((a) => a.nome === "novidades");
  assert.ok(area && area.paginas.includes("whats-new.html"), 'whats-new.html fora da área "novidades" do css-areas.mjs');
  const sw = ler("sw.js");
  for (const arq of ["whats-new.html", "src/news.js", "src/i18n-novidades.js"]) assert.ok(sw.includes(`"${arq}"`), `sw.js sem ${arq} no SHELL_ASSETS`);
});

test("os textos da página existem nos três idiomas, sem chave sobrando", () => {
  const janela = {};
  new Function("window", ler("src/i18n-novidades.js"))(janela);
  const M = janela.TCG_MESSAGES;
  const chaves = Object.keys(M.pt);
  assert.deepEqual(Object.keys(M.en).sort(), [...chaves].sort(), "en");
  assert.deepEqual(Object.keys(M.es).sort(), [...chaves].sort(), "es");
  const pedidas = new Set([...html.matchAll(/data-i18n(?:-[a-z-]+)?="((?:nov|news)\.[A-Za-z.]+)"/g)].map((m) => m[1]));
  for (const m of fonte.matchAll(/"((?:nov|news)\.[A-Za-z.]+)"/g)) pedidas.add(m[1]);
  for (const k of N.TIPOS) pedidas.add(`nov.one.${k}`);
  for (const m of fonte.matchAll(/\btn\("(nov\.[A-Za-z.]+)"/g)) { pedidas.delete(m[1]); pedidas.add(`${m[1]}.one`); pedidas.add(`${m[1]}.other`); }
  pedidas.delete("news.heading"); // mora no núcleo: o menu também usa
  assert.deepEqual([...pedidas].filter((k) => !(k in M.pt)), [], "chave pedida e não definida");
  assert.deepEqual(chaves.filter((k) => !pedidas.has(k)), [], "chave definida que a página não usa");
});
