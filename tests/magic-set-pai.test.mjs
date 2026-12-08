// Set PAI declarado pela fonte (2026-12-08). A tela de Sets põe os produtos de
// um lançamento dentro do cartão do set principal, como chips, e até aqui só
// achava o pai pelo NOME. No Magic isso deixava 42 produtos em cartão solto
// ("Tales of Middle-earth Commander" não começa com "The Lord of the Rings:
// Tales of Middle-earth"). Agora o sync grava o parent_set_code do Scryfall na
// carta (setParent), o manifest leva como `parent` e o aninhaPorNome usa o pai
// declarado antes do nome. O que se trava aqui:
//   - paiDosSets: pai mais próximo que está no catálogo, sem laço infinito;
//   - setManifestMeta leva o setParent pro manifest; o enrich-manifest não
//     deixa um `parent` velho sobrar no manifest do cache;
//   - a tela de Sets lê o pai nos dois modos (manifest e cartas);
//   - aninhaPorNome: pai declarado + rótulo do chip; o pai longe que o nome
//     não confirma ("Prismatic Pride" no "Unknown Event") não vale.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { paiDosSets } from "../scripts/sync-magic.mjs";
import { setManifestMeta } from "../scripts/lib/sync-common.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (arq) => readFileSync(join(raiz, arq), "utf8").replace(/\r\n/g, "\n");
const app = ler("src/app.js");

function corpo(nome) {
  const i = app.search(new RegExp(`^ {2}(?:async )?function ${nome}\\s*\\(`, "m"));
  assert.ok(i >= 0, `${nome} existe`);
  return app.slice(i, app.indexOf("\n  }\n", i) + 4);
}
function constante(nome) {
  const m = app.match(new RegExp(`^ {2}const ${nome} =.*$`, "m"));
  assert.ok(m, `${nome} existe`);
  return m[0];
}

const sortByReleaseDesc = (a, b) => (b.releaseDate || "").localeCompare(a.releaseDate || "") || a.name.localeCompare(b.name);
const semEdicao = () => null;
const aninhaPorNome = new Function("sortByReleaseDesc", "edicaoDoSet",
  `${constante("VOLUME_SEGUINTE")}\n${corpo("aninhaPorNome")}\nreturn aninhaPorNome;`)(sortByReleaseDesc, semEdicao);
const set = (setId, name, releaseDate, parentId = "", extra = {}) =>
  Object.assign({ type: "set", setId, name, displayName: name, releaseDate, parentId }, extra);

test("paiDosSets: o pai mais próximo que está no catálogo", () => {
  const todos = [
    { code: "ltr", set_type: "expansion" },
    { code: "ltc", set_type: "commander", parent_set_code: "ltr" },
    { code: "pltc", set_type: "promo", parent_set_code: "ltc" },
    // Token fica fora do catálogo: o filho dele sobe pro avô.
    { code: "tltr", set_type: "token", parent_set_code: "ltr" },
    { code: "xtok", set_type: "promo", parent_set_code: "tltr" },
    // Pai que não existe na lista e laço nos dados não travam.
    { code: "orfa", set_type: "promo", parent_set_code: "zzz" },
    { code: "aaa", set_type: "promo", parent_set_code: "bbb" },
    { code: "bbb", set_type: "token", parent_set_code: "aaa" }
  ];
  const pais = paiDosSets(todos, (s) => s.set_type !== "token");
  assert.equal(pais.get("ltc"), "ltr");
  assert.equal(pais.get("pltc"), "ltc", "grava o pai imediato; o cliente sobe pro avô");
  assert.equal(pais.get("xtok"), "ltr", "pai fora do catálogo: vale o avô");
  assert.equal(pais.has("ltr"), false);
  assert.equal(pais.has("tltr"), false, "set fora do catálogo não ganha pai");
  assert.equal(pais.has("orfa"), false);
  assert.equal(pais.has("aaa"), false, "laço nos dados termina sem pai");
});

test("setManifestMeta leva o setParent pro manifest; o enrich-manifest zera o velho", () => {
  const cartas = [{ id: "mtg-ltc-1", setId: "ltc", setParent: "ltr", setTotal: 1 }];
  assert.equal(setManifestMeta(cartas, {}).parent, "ltr");
  assert.equal(setManifestMeta([{ id: "mtg-ltr-1", setId: "ltr" }], {}).parent, undefined);
  const enrich = ler("scripts/enrich-manifest.mjs");
  assert.match(enrich, /for \(const k of \[[^\]]*"parent"[^\]]*\]\) delete entrada\[k\];/, "o parent do manifest do cache precisa sair antes do Object.assign");
});

test("a tela de Sets lê o pai nos dois modos (manifest e cartas)", () => {
  assert.ok(corpo("toManifestSetItem").includes('parentId: entry.parent || ""'));
  assert.ok(corpo("toSetItem").includes('parentId: sample.setParent || ""'));
});

test("aninhaPorNome: o pai declarado põe o produto no cartão do set, com o rótulo certo", () => {
  const raizes = aninhaPorNome([
    set("ltr", "The Lord of the Rings: Tales of Middle-earth", "2023-06-23"),
    set("ltc", "Tales of Middle-earth Commander", "2023-06-23", "ltr"),
    set("pltr", "Tales of Middle-earth Promos", "2023-06-23", "ltr"),
    // Neto, 16 meses depois: sobe pro avô e entra porque o nome confirma.
    set("pltc", "Tales of Middle-earth Deluxe Commander Kit", "2024-10-16", "ltc"),
    set("neo", "Kamigawa: Neon Dynasty", "2022-02-18"),
    set("nec", "Neon Dynasty Commander", "2022-02-18", "neo"),
    set("stx", "Strixhaven: School of Mages", "2021-04-23"),
    set("sta", "Strixhaven Mystical Archive", "2021-04-23", "stx"),
    set("mh2", "Modern Horizons 2", "2021-06-18"),
    set("h1r", "Modern Horizons 1 Timeshifts", "2021-06-18", "mh2"),
    set("otj", "Outlaws of Thunder Junction", "2024-04-19"),
    set("potj", "Outlaws of Thunder Junction Promos", "2024-04-19", "otj"),
    set("big", "The Big Score", "2024-04-19", "otj"),
    // Neto pelo NOME (filho do The Big Score): o rótulo é contra o cartão
    // (OTJ), então sai o nome inteiro, e não um segundo "Promos".
    set("pbig", "The Big Score Promos", "2024-04-19"),
    set("sld", "Secret Lair Drop", "2019-12-02"),
    set("slu", "Secret Lair: Ultimate Edition", "2020-05-29", "sld"),
    // Pela regra do nome, como sempre.
    set("hob", "The Hobbit", "2026-08-14"),
    set("hoc", "The Hobbit Eternal", "2026-08-14")
  ]);
  const raizDe = (nome) => raizes.find((r) => r.name === nome);
  const chips = (nome) => raizDe(nome).filhos.map((f) => f.rotulo).sort();
  assert.deepEqual(chips("The Lord of the Rings: Tales of Middle-earth"), ["Commander", "Deluxe Commander Kit", "Promos"]);
  assert.deepEqual(chips("Kamigawa: Neon Dynasty"), ["Commander"]);
  assert.deepEqual(chips("Strixhaven: School of Mages"), ["Mystical Archive"]);
  assert.deepEqual(chips("Modern Horizons 2"), ["Modern Horizons 1 Timeshifts"], "resto que abre com número: nome inteiro");
  assert.deepEqual(chips("Outlaws of Thunder Junction"), ["Promos", "The Big Score", "The Big Score Promos"], "nome sem o set do cartão: nome inteiro");
  assert.deepEqual(chips("Secret Lair Drop"), ["Ultimate Edition"]);
  assert.deepEqual(chips("The Hobbit"), ["Eternal"]);
  assert.equal(raizes.length, 7);
});

test("aninhaPorNome: pai declarado longe que o nome não confirma não vale", () => {
  const raizes = aninhaPorNome([
    set("unk", "Unknown Event", "2023-02-15"),
    set("punk", "Prismatic Pride", "2026-11-13", "unk"),
    set("trk", "Star Trek", "2026-11-13")
  ]);
  assert.ok(raizes.some((r) => r.name === "Prismatic Pride"), "Prismatic Pride devia ter cartão próprio");
  assert.deepEqual(raizes.find((r) => r.name === "Unknown Event").filhos, []);
});

test("aninhaPorNome: pai de outra região de idioma não vale, e ciclo não trava", () => {
  const raizes = aninhaPorNome([
    set("sv1", "Scarlet & Violet", "2023-03-31", "", { langRegion: "en" }),
    set("svx", "Outro Set", "2023-03-31", "sv1", { langRegion: "pt" }),
    // A declara B, e B tem o nome de A na frente: um dos dois fica com cartão.
    set("aaa", "Alpha", "2020-01-01", "bbb"),
    set("bbb", "Alpha Beta", "2020-01-01")
  ]);
  assert.ok(raizes.some((r) => r.name === "Outro Set"));
  assert.ok(raizes.some((r) => r.name === "Alpha" || r.name === "Alpha Beta"), "o ciclo não pode sumir com os dois");
});
