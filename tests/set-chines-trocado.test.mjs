// O Kitakami Theme Pack chinês foi ao ar em 27/09/2026 com a lista de OUTRO set:
// a página da Bulbapedia tinha as 147 cartas do Travel Theme Pack (CSVL2C), e
// elas entraram com id CSVNC-*. A lista certa tem 44 e repete os números com
// outra carta (a 001 era Scyther e é Dipplin). Corrigido em 28/12/2026:
//
//   - quem marcou uma CSVNC-* fica com a carta que marcou, que é a do Travel
//     (data/card-id-merges.json);
//   - a lista certa entra com id próprio, CSVN, porque os CSVNC-* têm dono.
//
// Aqui é o catálogo e o de-para DE VERDADE. Os links que levam o id são os do
// tests/aposentados-borda.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadShared, makeLocalStorage } from "./lib/shared-sandbox.mjs";
import { resolveMergedId } from "../scripts/lib/set-supersede.mjs";
import { parseSetPage, impressaoFixa, montarCarta } from "../scripts/lib/bulbapedia-zh.mjs";

const url = (f) => new URL(`../${f}`, import.meta.url);
const ler = (f) => JSON.parse(readFileSync(url(f), "utf8"));
const MERGES = ler("data/card-id-merges.json");
const TRAVEL = new Map(ler("data/sets/zh-cn/CSVL2C.json").map((c) => [c.id, c]));
const KITAKAMI = ler("data/zh-import/CSVN.json");
const EXPOR = "window.__test = { mergedCardId, mergedSetId };";

test("os 147 ids antigos levam cada um à carta que mostravam, no Travel", () => {
  // O endereço antigo guarda o nome e o número que a carta tinha no ar: é a
  // prova de que o de-para não troca a carta de ninguém.
  const antigos = Object.entries(ler("data/cartas-movidas.json")).filter(([k]) => k.startsWith("pokemon/kitakami-theme-pack/"));
  assert.equal(antigos.length, 147);
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const { __test: t } = loadShared(EXPOR);
  for (const [endereco, novo] of antigos) {
    const carta = TRAVEL.get(novo);
    assert.ok(carta, `${endereco} -> ${novo}: não está no Travel`);
    assert.ok(endereco.split("/")[2].startsWith(`${slug(carta.name)}-${slug(carta.number)}`), `${endereco} -> ${carta.name} ${carta.number}`);
    const velho = novo.replace(/^CSVL2C-/, "CSVNC-");
    assert.equal(t.mergedCardId(velho), novo);
    assert.equal(resolveMergedId(velho, MERGES), novo, "a borda e os scripts dizem o mesmo que o app");
  }
  assert.equal(new Set(antigos.map(([, id]) => id)).size, 147, "duas antigas na mesma carta");
  assert.equal(t.mergedSetId("CSVNC"), "CSVL2C");
});

test("a lista certa: 44 cartas, com id que o de-para não leva embora", () => {
  assert.equal(KITAKAMI.set.id, "CSVN");
  assert.equal(KITAKAMI.set.total, 40);
  assert.deepEqual(KITAKAMI.cards.map((c) => c.number), Array.from({ length: 44 }, (_, i) => String(i + 1).padStart(3, "0")));
  assert.equal(KITAKAMI.cards[0].name, "Dipplin");
  const { __test: t } = loadShared(EXPOR);
  for (const c of KITAKAMI.cards) assert.equal(t.mergedCardId(`CSVN-${c.number}-zh-cn`), "");
  assert.equal(t.mergedSetId("CSVN"), "");
  assert.equal(existsSync(url("data/zh-import/CSVNC.json")), false);
  assert.equal(existsSync(url("data/sets/zh-cn/CSVNC.json")), false);
});

test("o próximo sync grava no CSVN, e o Travel segue no id dele", () => {
  const pagina = (nome, simbolo, entrada) => parseSetPage(`{{TCGExpansionInfobox|release=May 15, 2026}}
{{setlist/header|title=${nome}|symbol=yes|image=SetSymbol${simbolo}.png}}
${entrada}
{{setlist/footer}}`, `${nome} (ATCG)`).listas[0];
  const k = pagina("Kitakami Theme Pack", "CSVN", "{{setlist/entry|013/040|H|{{TCG ID|Kitakami Theme Pack|HearthFlame Mask Ogerpon ex|13|Hearthflame Mask Ogerpon}}{{Tera ex}}|Fire}}");
  assert.equal(k.setId, "CSVN");
  // A grafia do wiki se corrige no nome; a página tem de seguir como está lá.
  assert.equal(k.entries[0].name, "Hearthflame Mask Ogerpon ex");
  assert.equal(k.entries[0].page, "HearthFlame Mask Ogerpon ex (Kitakami Theme Pack 13)");
  assert.equal(pagina("Travel Theme Pack", "CSVL2", "{{setlist/entry|001/052|G|{{TCG ID|Travel Theme Pack|Scyther|1}}|Grass}}").setId, "CSVL2C");
});

test("as especiais e a 028 usam a arte conferida na foto, que está no nosso catálogo", () => {
  const svp = new Map(ler("data/sets/en/svp.json").map((c) => [c.number, c]));
  const twm = new Map(ler("data/sets/en/sv06.json").map((c) => [c.number, c]));
  const quer = { "028": "Souichirou Gunjima", "041": "kodama", "042": "nagimiso", "043": "5ban Graphics", "044": "En Morikura" };
  for (const [numero, artista] of Object.entries(quer)) {
    const { en } = impressaoFixa("CSVN", numero);
    const carta = (en.set.startsWith("SVP") ? svp : twm).get(en.number);
    assert.equal(carta.name, KITAKAMI.cards.find((c) => c.number === numero).name);
    assert.equal(carta.artist, artista);
    assert.ok(carta.image);
  }
  assert.equal(impressaoFixa("CSVN", "001"), null);
  assert.equal(impressaoFixa("CSVL2C", "041"), null);
  // O pacote só tem carta foil; nos outros sets sem raridade nada muda.
  const raw = { number: "001", name: "Dipplin", type: "Grass", rarity: "" };
  assert.deepEqual(montarCarta(raw, { id: "CSVN" }).variants, ["Holo"]);
  assert.deepEqual(montarCarta(raw, { id: "CSVL2C" }).variants, ["Normal"]);
});

// O merge só acrescenta: se um id CSVNC-* voltasse no artefato (o cache velho
// num build), o set trocado renasceria ao lado do certo.
test("o build seguinte cria o CSVN e não traz o CSVNC de volta", () => {
  const dir = mkdtempSync(join(tmpdir(), "set-trocado-"));
  const grava = (f, corpo) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), JSON.stringify(corpo)); };
  try {
    for (const f of ["scripts/merge-catalogs.mjs", "scripts/lib", "functions/_lib", "src/shared.js", "data/card-id-merges.json", "data/tcgcsv-set-map.json"]) {
      cpSync(fileURLToPath(url(f)), join(dir, f), { recursive: true });
    }
    grava("package.json", { type: "module" });
    const travel = [...TRAVEL.values()].slice(0, 2);
    grava("data/sets/zh-cn/CSVL2C.json", travel);
    grava("data/zh-newcards.generated.json", [
      ...travel.map((c) => ({ ...c, id: c.id.replace("CSVL2C", "CSVNC"), set: "Kitakami Theme Pack", setId: "CSVNC", _new: true })),
      { ...montarCarta(KITAKAMI.cards[0], KITAKAMI.set), prov: "bulbapedia", _new: true }
    ]);
    execFileSync(process.execPath, [join(dir, "scripts/merge-catalogs.mjs"), "zh-cn"], { cwd: dir, stdio: "pipe" });
    assert.deepEqual(readdirSync(join(dir, "data/sets/zh-cn")).sort(), ["CSVL2C.json", "CSVN.json"]);
    const saiu = JSON.parse(readFileSync(join(dir, "data/sets/zh-cn/CSVN.json"), "utf8"));
    assert.deepEqual(saiu.map((c) => [c.id, c.name, c.setId]), [["CSVN-001-zh-cn", "Dipplin", "CSVN"]]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("coleção e desejos: a carta segue no Travel, e a cópia marcada nos dois soma", () => {
  const localStorage = makeLocalStorage({
    "tcg-collector-pokemon-collection-v3": JSON.stringify({
      "CSVNC-001-zh-cn": { Normal: { NM: 1 } }, "CSVL2C-001-zh-cn": { Normal: { NM: 2 } },
      "CSVNC-120-zh-cn": { Normal: { NM: 1 } }, "CSVN-001-zh-cn": { Holo: { NM: 1 } }
    }),
    "tcg-collector-pokemon-wishlist-v1": JSON.stringify({ "CSVNC-044-zh-cn": ["Normal"] })
  });
  const store = loadShared(EXPOR, { localStorage }).window.TCGShared.createCollectionStore("pokemon");
  assert.equal(store.getQuantity("CSVL2C-001-zh-cn", "Normal", "NM"), 3, "eram dois produtos na tela: nenhuma cópia some");
  assert.equal(store.getQuantity("CSVL2C-120-zh-cn", "Normal", "NM"), 1);
  assert.equal(store.getQuantity("CSVN-001-zh-cn", "Holo", "NM"), 1, "a Dipplin de verdade não vira Scyther");
  assert.equal(store.totalQuantity(), 5);
  assert.deepEqual(JSON.parse(localStorage._dump()["tcg-collector-pokemon-wishlist-v1"]), { "CSVL2C-044-zh-cn": ["Normal"] });
});
