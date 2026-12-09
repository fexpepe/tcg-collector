// URL de imagem da TCGdex que responde 404 vira imagem vazia no merge
// (scripts/lib/tcgdex-sem-arte.mjs). Caso que motivou: os três Mew RGB do 30th
// Celebration (30th-R/G/B), que a TCGdex cadastrou em 08/11/2026 sem subir o
// arquivo — o merge trocava a foto do TCGplayer pela URL quebrada.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { candidatas, confirmaSemArte, faltandoDoIndice, semImagemUtil } from "../scripts/lib/tcgdex-sem-arte.mjs";

const MEW_R = "https://assets.tcgdex.net/en/me/30th/R/high.png";
const MEW_R_PT = "https://assets.tcgdex.net/pt/me/30th/R/high.png";
const MEW_065 = "https://assets.tcgdex.net/en/me/30th/065/high.png";
const TCGPLAYER = "https://tcgplayer-cdn.tcgplayer.com/product/717607_in_400x400.jpg";

// Recorte do índice do espelho (img.sleevu.app/_index/assets.tcgdex.net.json).
const indice = {
  v: 2,
  objetos: { "assets.tcgdex.net/en/me/30th/065/high.png": [299312, "", "2026-12-01", 3, "t", 1] },
  faltando: {
    "assets.tcgdex.net/en/me/30th/R/high.png": "2026-12-09",
    "assets.tcgdex.net/pt/me/30th/R/high.png": "2026-12-09",
    "assets.tcgdex.net/en/me/30th/G/high.png": "2026-12-09",
    "tcgplayer-cdn.tcgplayer.com/product/1_in_400x400.jpg": "2026-12-09"
  }
};

test("faltando: só as bases da TCGdex entram", () => {
  const f = faltandoDoIndice(indice);
  assert.equal(f.size, 3);
  assert.ok(f.has("assets.tcgdex.net/en/me/30th/R/high.png"));
  assert.ok(!f.has("tcgplayer-cdn.tcgplayer.com/product/1_in_400x400.jpg"));
  assert.equal(faltandoDoIndice(null).size, 0);
  assert.equal(faltandoDoIndice({ v: 2 }).size, 0);
});

test("candidatas: só as URLs que o catálogo usa, sem repetir", () => {
  const cartas = [
    { id: "30th-R", image: MEW_R },
    { id: "30th-R-dup", image: MEW_R },
    { id: "30th-R-pt", image: MEW_R_PT },
    { id: "30th-065", image: MEW_065 },
    { id: "sem", image: "" },
    { id: "tcgp", image: TCGPLAYER },
    null
  ];
  assert.deepEqual(candidatas(cartas, faltandoDoIndice(indice)), [MEW_R, MEW_R_PT]);
});

test("confirma: só um 'tem arquivo' tira a URL da lista; erro conta como sem", async () => {
  const resposta = { [MEW_R]: false, [MEW_R_PT]: true };
  const temArte = async (u) => {
    if (u === "boom") throw new Error("rede");
    return resposta[u];
  };
  assert.deepEqual(await confirmaSemArte([MEW_R_PT, MEW_R, "boom"], temArte, 2), ["boom", MEW_R]);
  assert.deepEqual(await confirmaSemArte([], temArte), []);
});

test("semImagemUtil: vazia ou na lista precisa de outra; o resto fica", () => {
  const sem = new Set([MEW_R]);
  assert.equal(semImagemUtil("", sem), true);
  assert.equal(semImagemUtil(undefined, sem), true);
  assert.equal(semImagemUtil(MEW_R, sem), true);
  assert.equal(semImagemUtil(MEW_065, sem), false);
  assert.equal(semImagemUtil(TCGPLAYER, new Set()), false);
});
