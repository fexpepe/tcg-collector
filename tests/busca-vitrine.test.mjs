// Vitrine da Busca com o campo vazio (src/busca.js, 2026-12-09): buscas
// recentes, mais vistas e sets novos debaixo do campo, onde era meia tela
// vazia na 2ª aba da tabbar.
//
// O que se guarda aqui:
//  - o ranking das mais vistas é calculado IGUAL ao do Explorar: as duas telas
//    gravam na mesma chave (tcg-explore-top-v1), e uma conta diferente
//    pintaria a outra tela errada;
//  - as regras das buscas recentes e da escolha dos sets novos;
//  - a fiação que só quebra no deploy: área de CSS, service worker e ordem dos
//    scripts no search.html.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, f), "utf8").replace(/\r\n/g, "\n");
const busca = ler("src/busca.js");
const trecho = (texto, nome) => {
  const ini = texto.indexOf(`// <${nome}>`), fim = texto.indexOf(`// </${nome}>`);
  assert.ok(ini >= 0 && fim > ini, `bloco <${nome}> não encontrado`);
  return texto.slice(ini, fim);
};
const { guardaRecente, escolheSets, variado } = new Function(`${trecho(busca, "regras")}\nreturn { guardaRecente, escolheSets, variado };`)();
const normaliza = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

test("o ranking das mais vistas é a MESMA conta do Explorar", () => {
  const limpa = (s) => s.replace(/\s+/g, " ").trim();
  assert.equal(limpa(trecho(busca, "escolhe-top")), limpa(trecho(ler("src/explore.js"), "escolhe-top")));
});

test("busca recente: nova no topo, sem repetir caixa nem acento, até 6", () => {
  let l = [];
  for (const q of ["Charizard", "Pikachu", "Mewtwo", "Eevee", "Snorlax", "Gengar"]) l = guardaRecente(l, q, normaliza);
  assert.deepEqual(l, ["Gengar", "Snorlax", "Eevee", "Mewtwo", "Pikachu", "Charizard"]);
  l = guardaRecente(l, "  pikachu ", normaliza);
  assert.deepEqual(l, ["pikachu", "Gengar", "Snorlax", "Eevee", "Mewtwo", "Charizard"], "a grafia mais nova sobe e substitui");
  l = guardaRecente(l, "Lugia", normaliza);
  assert.equal(l.length, 6);
  assert.equal(l.includes("Charizard"), false, "a mais velha sai");
  assert.deepEqual(guardaRecente(["Pokémon"], "pokemon", normaliza), ["pokemon"], "acento não duplica");
});

test("busca recente: termo de 1 letra ou vazio não entra (e a lista volta a MESMA)", () => {
  const l = ["Charizard"];
  assert.equal(guardaRecente(l, "a", normaliza), l);
  assert.equal(guardaRecente(l, "   ", normaliza), l);
  assert.equal(guardaRecente(l, null, normaliza), l);
});

test("sets novos: já saíram, do mais novo, um por jogo, sem promo nem caixinha", () => {
  const sets = [
    { g: "ygo", n: "Futuro", d: "2026-12-20", total: 200 },
    { g: "dbs", n: "Judge Promotion Cards", d: "2026-12-07", total: 224 },
    { g: "dbs", n: "Tournament Promotion Cards", d: "2026-12-07", total: 1300 },
    { g: "ygo", n: "Legendary Dragon Decks", d: "2026-12-07", total: 115 },
    { g: "ygo", n: "Light and Darkness Power Pack", d: "2026-12-07", total: 1 },
    { g: "weiss", n: "Forbidden Door", d: "2026-12-04", total: 315 },
    { g: "ygo", n: "Glorious Victors", d: "2026-12-04", total: 103 },
    { g: "dbs", n: "Chromatic Ascension", d: "2026-11-27", total: 197 },
    { g: "pokemon", n: "Aura Seeker", d: "2026-11-27", total: 78 },
  ];
  const r = escolheSets(sets, "2026-12-09", 6);
  assert.deepEqual(r.map((s) => s.n), ["Legendary Dragon Decks", "Forbidden Door", "Chromatic Ascension", "Aura Seeker"]);
  assert.deepEqual(escolheSets(sets, "2026-12-09", 2).map((s) => s.n), ["Legendary Dragon Decks", "Forbidden Door"]);
});

test("sets novos: com quase nada passando no filtro, vale tudo o que já saiu", () => {
  const sets = [
    { g: "swu", n: "Gamegenic Promos", d: "2026-12-07", total: 6 },
    { g: "godzilla", n: "Starter Deck", d: "2026-12-04", total: 32 },
    { g: "pokemon", n: "Aura Seeker", d: "2026-11-27", total: 78 },
  ];
  assert.deepEqual(escolheSets(sets, "2026-12-09", 6).map((s) => s.g), ["swu", "godzilla", "pokemon"]);
  assert.deepEqual(escolheSets([], "2026-12-09", 6), []);
});

test("mais vistas: no máximo duas por jogo, na ordem do ranking", () => {
  const par = (id, game) => ({ card: { id, game } });
  const pares = [par(1, "pokemon"), par(2, "pokemon"), par(3, "pokemon"), par(4, "magic"), par(5, "pokemon"), par(6, "naruto")];
  assert.deepEqual(variado(pares, 12).map((p) => p.card.id), [1, 2, 4, 6]);
  assert.deepEqual(variado(pares, 2).map((p) => p.card.id), [1, 2]);
});

test("fiação: área de CSS, service worker e ordem dos scripts", async () => {
  const { AREAS } = await import("../scripts/lib/css-areas.mjs");
  const area = AREAS.find((a) => a.prefixos.includes("bsc-"));
  assert.ok(area && area.paginas.includes("search.html"), "bsc- precisa de área com o search.html (senão chega sem estilo)");
  assert.match(ler("sw.js"), /"src\/busca\.js"/, "src/busca.js fora do SHELL_ASSETS do sw.js");
  const html = ler("search.html");
  const pos = (src) => html.indexOf(`src="src/${src}"`);
  for (const s of ["shared.js", "colecao-guardada.js", "busca.js"]) assert.ok(pos(s) > 0, `search.html sem src/${s}`);
  assert.ok(pos("shared.js") < pos("colecao-guardada.js") && pos("colecao-guardada.js") < pos("busca.js"), "ordem: shared → colecao-guardada → busca");
  assert.match(html, /id="buscaVitrine"/);
});

// Coluna automática de grid cresce até o texto que não quebra: um nome de set
// comprido deixou a página com 504px num celular de 411 (Galaxy S10, 2026-12-23).
test("nome comprido não alarga a página: toda coluna da Busca tem teto", () => {
  const regras = [...ler("styles.css").matchAll(/^\s*\.bsc-pagina \{([^}]*)\}/gm)].map((m) => m[1]);
  assert.match(regras[0] || "", /grid-template-columns: minmax\(0, 1fr\)/, "a regra base precisa do minmax(0, …)");
  for (const r of regras) for (const [, colunas] of r.matchAll(/grid-template-columns:([^;]*)/g)) {
    assert.doesNotMatch(colunas.replace(/minmax\(0, [^)]*\)/g, ""), /fr|auto|max-content/, `coluna sem teto: ${colunas}`);
  }
});
