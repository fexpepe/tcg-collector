// Data de lançamento dos grupos da TCGCSV (2026-12-10). Grupo sem data no
// TCGplayer vem com o publishedOn preenchido pela HORA em que a TCGCSV gerou o
// arquivo, e o set antigo virava "lançado ontem" todo dia em /lancamentos, nos
// "Sets novos" da Busca e no Ordenar por data. Segura aqui:
//  - a regra da dataDoGrupo (meia-noite = data; hora quebrada = carimbo);
//  - um sync de ponta a ponta (o do Dragon Ball Super) com grupo carimbado;
//  - nenhum sync volta a ler o publishedOn cru.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { dataDoGrupo } from "../scripts/lib/sync-common.mjs";
import { cardOf } from "../scripts/sync-dbs.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");

test("data real (meia-noite ou só o dia) passa; carimbo da geração vira desconhecida", () => {
  assert.equal(dataDoGrupo({ publishedOn: "2026-12-04T00:00:00" }), "2026-12-04");
  assert.equal(dataDoGrupo({ publishedOn: "2017-06-07" }), "2017-06-07");
  // Se um dia a data real vier com Z, continua sendo data.
  assert.equal(dataDoGrupo({ publishedOn: "2026-12-04T00:00:00Z" }), "2026-12-04");
  // Os carimbos de 2026-12-09, como a TCGCSV publicou.
  assert.equal(dataDoGrupo({ publishedOn: "2026-12-09T20:00:06.3357822Z" }), "");
  assert.equal(dataDoGrupo({ publishedOn: "2026-12-09T20:00:05.75093Z" }), "");
  assert.equal(dataDoGrupo({ publishedOn: "2026-12-09T20:00:05Z" }), "");
  // Sem data ou lixo.
  assert.equal(dataDoGrupo({ publishedOn: null }), "");
  assert.equal(dataDoGrupo({}), "");
  assert.equal(dataDoGrupo(null), "");
  assert.equal(dataDoGrupo({ publishedOn: "sem data" }), "");
});

test("sync de ponta a ponta: grupo carimbado sai sem data, grupo com data mantém", () => {
  const produto = {
    productId: 700002,
    name: "Son Goku",
    extendedData: [{ name: "Number", value: "P-001" }, { name: "Rarity", value: "Promo" }]
  };
  const carimbado = { groupId: 99010, name: "Tournament Promotion Cards", publishedOn: "2026-12-09T20:00:05.8893686Z" };
  const datado = { groupId: 24900, name: "Impact Beyond Dimensions", publishedOn: "2026-07-03T00:00:00" };
  assert.equal(cardOf(produto, carimbado, "TPR", 1).card.setReleaseDate, "");
  assert.equal(cardOf(produto, datado, "BT31", 1).card.setReleaseDate, "2026-07-03");
});

test("nenhum sync lê o publishedOn cru", () => {
  const arquivos = readdirSync(join(raiz, "scripts")).filter((f) => /^sync-.*\.mjs$/.test(f)).map((f) => join("scripts", f));
  arquivos.push(join("scripts", "lib", "tcgcsv-pokemon.mjs"));
  for (const f of arquivos) {
    const codigo = readFileSync(join(raiz, f), "utf8").split(/\r?\n/).filter((l) => !/^\s*\/\//.test(l)).join("\n");
    assert.doesNotMatch(codigo, /\.publishedOn\b/, `${f}: use dataDoGrupo(g) em vez do publishedOn cru`);
  }
});
