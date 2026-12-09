// Auditoria de catálogo por jogo (scripts/lib/auditoria-catalogo.mjs): as
// regras, com cartas de mentira, e o Naruto Card Game 2002–2006 de verdade sem
// erro nenhum (auditoria de 09/12/2026, docs/naruto-card-game/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { auditaCatalogo, valoresDoCaminho, numeroDaImagem, normNumero, cartasDoEscopo, relatorioMarkdown } from "../scripts/lib/auditoria-catalogo.mjs";

const CONFIG = JSON.parse(readFileSync(new URL("../scripts/data/auditoria-catalogo.json", import.meta.url), "utf8"));
const NRT = CONFIG["naruto-card-game-2002"];
const regras = (r, nivel) => r.achados.filter((a) => a.nivel === nivel).map((a) => a.regra).sort();

const carta = (o) => ({ vintageLine: "nrtcg", setTotal: 3, setReleaseDate: "2004-12-07", rarity: "N", image: "", ...o });

test("número sem zero à esquerda e caminho com * no JSON", () => {
  assert.equal(normNumero("忍-007"), "忍-7");
  assert.equal(normNumero(" PR作-01-R "), "PR作-1-R");
  assert.deepEqual(valoresDoCaminho({ pages: [{ cards: [{ num: "a" }, { num: "b" }] }, { cards: [{ num: "c" }] }] }, "pages.*.cards.*.num"), ["a", "b", "c"]);
  assert.deepEqual(valoresDoCaminho(null, "a.*"), []);
});

test("o arquivo da imagem diz o número: miniatura da TV Tokyo e scan do tcg-db", () => {
  const tvt = "https://wsrv.nl/?url=www.tv-tokyo.co.jp%2Fanime%2Fnaruto2002%2Fgoods%2Fcardimg%2Fn297.jpg&w=440";
  assert.equal(numeroDaImagem(tvt, NRT.imagemNumero), "忍-297");
  assert.equal(numeroDaImagem(tvt.replace("n297", "j270b"), NRT.imagemNumero), "術-270");
  assert.equal(numeroDaImagem(tvt.replace("n297", "ir12"), NRT.imagemNumero), "依-12");
  assert.equal(numeroDaImagem("https://wsrv.nl/?url=tcg-db.nikita.jp%2Fimg%2Fcard%2Fnrt%2FS-013_2.jpg", NRT.imagemNumero), "作-13");
  assert.equal(numeroDaImagem("https://wsrv.nl/?url=tcg-db.nikita.jp%2Fimg%2Fcard%2Fnrt%2FPRN-018.jpg", NRT.imagemNumero), "");
  assert.equal(numeroDaImagem("/assets/cards/naruto/nrt-nin-365.webp", NRT.imagemNumero), "");
});

test("os erros que a auditoria de 09/12/2026 achou no Naruto CG, em cartas de mentira", () => {
  const tvt = (f) => `https://wsrv.nl/?url=www.tv-tokyo.co.jp%2Fanime%2Fnaruto2002%2Fgoods%2Fcardimg%2F${f}&w=440`;
  const cards = [
    // o 忍-302 com a miniatura do 忍-297 (a página da TV Tokyo repetia o arquivo)
    carta({ id: "a", setId: "s13", number: "忍-297", image: tvt("n297.jpg") }),
    carta({ id: "b", setId: "s13", number: "忍-302", image: tvt("n297.jpg") }),
    carta({ id: "c", setId: "s13", number: "忍-303" }),
    // o vol. 10 com total 80 e 75 números; número repetido no set
    carta({ id: "d", setId: "s10", number: "忍-229", setTotal: 4, setReleaseDate: "2003-02-01" }),
    carta({ id: "e", setId: "s10", number: "忍-229", setTotal: 4, setReleaseDate: "2003-02-01" }),
    // o segundo desenho (-alt) não conta como repetido nem no total
    carta({ id: "f", setId: "s14", number: "作-270", setTotal: 1 }),
    carta({ id: "f-alt", setId: "s14", number: "作-270", setTotal: 1 }),
    // fora do escopo (outra linha): não entra
    carta({ id: "g", setId: "dc", number: "忍-302", vintageLine: "nrt-dc", image: tvt("n297.jpg") })
  ];
  const r = auditaCatalogo(cards, { ...NRT, listaOficial: null }, { listaOficial: ["忍-229", "忍-297", "忍-302", "忍-303", "作-270", "忍-999"] });
  assert.equal(r.cartas, 7);
  assert.deepEqual(regras(r, "erro"), ["falta-no-catalogo", "imagem-de-outro-numero", "imagem-repetida", "numero-repetido-no-set", "total-do-set"].sort());
  assert.match(r.achados.find((a) => a.regra === "imagem-de-outro-numero").msg, /忍-302 \(b\) usa a imagem do 忍-297/);
  assert.match(r.achados.find((a) => a.regra === "total-do-set").msg, /s10: 1 números no catálogo, total 4/);
  assert.match(r.achados.find((a) => a.regra === "falta-no-catalogo").msg, /忍-999/);
  assert.ok(regras(r, "aviso").includes("data-dia-01"));
  assert.ok(regras(r, "info").includes("numero-em-varios-sets") === false, "o 忍-302 da outra linha não entra no mapa");
  // o relatório sai em Markdown com a tabela e os erros
  const md = relatorioMarkdown("teste", r);
  assert.match(md, /^# Auditoria do catálogo — teste/);
  assert.match(md, /\| s14 \| .* \| 2 \| 1 \| 1 \|/);
  assert.match(md, /## Erros \(5\)/);
});

test("set de produto conta o segundo desenho no total; promo -R aceita fora da lista", () => {
  const cards = [
    carta({ id: "x", setId: "nrt-sp-gokui", number: "忍-115", setTotal: 2 }),
    carta({ id: "y-alt", setId: "nrt-sp-gokui", number: "忍-19", setTotal: 2 }),
    carta({ id: "p", setId: "nrt-promo", number: "PR忍-1-R", setTotal: 9 })
  ];
  const r = auditaCatalogo(cards, NRT, { listaOficial: ["忍-115", "忍-19", "PR忍-1"] });
  assert.deepEqual(regras(r, "erro"), ["falta-no-catalogo"], "só o PR忍-1, que não está nas cartas de mentira");
  const sem = auditaCatalogo(cards, { ...NRT, setsTotalComAlt: null, foraDaListaAceitos: null }, { listaOficial: ["忍-115", "忍-19", "PR忍-1"] });
  assert.deepEqual(regras(sem, "erro"), ["falta-no-catalogo", "fora-da-lista-oficial", "total-do-set"]);
});

test("Naruto Card Game 2002–2006 de verdade: nenhum erro, e o escopo é só a linha", () => {
  const s = readFileSync(new URL("../data/naruto/cards.js", import.meta.url), "utf8");
  const cards = JSON.parse(s.slice(s.indexOf("["), s.lastIndexOf("]") + 1));
  const lista = valoresDoCaminho(JSON.parse(readFileSync(new URL(`../${NRT.listaOficial.arquivo}`, import.meta.url), "utf8")), NRT.listaOficial.caminho);
  assert.ok(lista.length > 1000, `lista oficial com ${lista.length}`);
  const escopo = cartasDoEscopo(cards, NRT);
  assert.ok(escopo.every((c) => c.vintageLine === "nrtcg"));
  const r = auditaCatalogo(cards, NRT, { listaOficial: lista });
  assert.deepEqual(r.achados.filter((a) => a.nivel === "erro").map((a) => a.msg), []);
  // nenhuma data com dia 01 de marcador
  assert.deepEqual(r.achados.filter((a) => a.regra === "data-dia-01").map((a) => a.msg), []);
});
