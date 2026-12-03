// Ordem oficial da carta no set (src/shared.js, compareCardNumbers e
// compareCardOrder, 2026-11-29). Antes a comparação lia só o primeiro número
// do texto: o Skyridge saía 1, H01, 2, H02…, o Trainer Gallery entrava no
// meio do set e o Naruto vintage intercalava os tipos (作-1, 術-1, 忍-1…). Este
// teste segura a regra nova e confere o Naruto contra a lista oficial da
// Bandai que mora no repositório.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const ler = (rel) => readFileSync(join(root, rel), "utf8").replace(/\r\n/g, "\n");

// O bloco da ordem, recortado do shared.js (o arquivo inteiro precisa de DOM).
// Vai do cabeçalho do bloco até a função que vem depois dele.
const fonte = ler("src/shared.js");
const ini = fonte.indexOf("  // ── Ordem oficial da carta no set");
const fim = fonte.indexOf("  function normalize(value)", ini);
assert.ok(ini > 0 && fim > ini, "o bloco da ordem oficial sumiu do shared.js (ou mudou de lugar)");
function carrega(jogo) {
  const ctx = { jogo };
  vm.createContext(ctx);
  vm.runInContext(`function currentGameSlug() { return jogo; }\n${fonte.slice(ini, fim)}\nthis.porNumero = compareCardNumbers; this.porCarta = compareCardOrder;`, ctx);
  return ctx;
}
const { porNumero, porCarta } = carrega("pokemon");
const ordena = (nums) => Array.from(nums).sort(porNumero);
const numeros = (cartas) => cartas.map((c) => (c.color ? `${c.color}:` : "") + c.number);

test("série principal antes das séries com letra (Skyridge, Trainer Gallery, Shiny Vault)", () => {
  assert.deepEqual(ordena(["H02", "2", "H01", "150", "1"]), ["1", "2", "150", "H01", "H02"]);
  assert.deepEqual(ordena(["TG02", "002", "TG01", "001"]), ["001", "002", "TG01", "TG02"]);
  assert.deepEqual(ordena(["SV002", "1", "SV001", "2"]), ["1", "2", "SV001", "SV002"]);
  // Séries de letra entre si, pelo prefixo (Arceus: AR antes de SH).
  assert.deepEqual(ordena(["SH2", "AR1", "99", "SH1", "AR2"]), ["99", "AR1", "AR2", "SH1", "SH2"]);
});

test("ordem natural em todos os números do texto", () => {
  // O TCGdex lista as promos em ordem de texto (BW10, BW100, BW11).
  assert.deepEqual(ordena(["BW100", "BW10", "BW11", "BW9"]), ["BW9", "BW10", "BW11", "BW100"]);
  assert.deepEqual(ordena(["RC10", "RC2", "RC1"]), ["RC1", "RC2", "RC10"]);
  assert.deepEqual(ordena(["64", "63a", "63"]), ["63", "63a", "64"]);
  assert.deepEqual(ordena(["26-10", "26-07"]), ["26-07", "26-10"]);
  assert.deepEqual(ordena(["10/80", "2/80", "1/80"]), ["1/80", "2/80", "10/80"]);
});

test("moderno com código de set na frente continua como era", () => {
  assert.deepEqual(ordena(["OP01-010", "OP01-002", "OP01-001"]), ["OP01-001", "OP01-002", "OP01-010"]);
  assert.deepEqual(ordena(["BT11-062 U", "BT9-092 R"]), ["BT9-092 R", "BT11-062 U"]);
  assert.deepEqual(ordena(["LOB-EN010", "LOB-EN002"]), ["LOB-EN002", "LOB-EN010"]);
});

test("número vazio ou ausente não quebra e vem primeiro", () => {
  assert.deepEqual(ordena(["2", "", null, "1"]), ["", null, "1", "2"]);
  assert.equal(porNumero(undefined, undefined), 0);
  assert.equal(porCarta(null, { number: "1" }) <= 0, true);
});

test("Naruto vintage: os tipos na ordem da lista oficial (忍 騎 術 作 依), promos depois", () => {
  const { porCarta: ord } = carrega("naruto");
  const c = (number) => ({ number, vintageLine: "nrtcg" });
  const lista = [c("作-1"), c("依-1"), c("PR忍-1"), c("術-2"), c("忍-2"), c("騎-7"), c("術-1"), c("忍-1")];
  assert.deepEqual(numeros(lista.sort(ord)), ["忍-1", "忍-2", "騎-7", "術-1", "術-2", "作-1", "依-1", "PR忍-1"]);
  // Linha sem regra (o Naruto CCG em inglês, sem checklist achado): pela letra.
  const en = (number) => ({ number, vintageLine: "nrt-ccg" });
  assert.deepEqual(numeros([en("N-001"), en("J-001"), en("M-001"), en("C-001")].sort(ord)), ["C-001", "J-001", "M-001", "N-001"]);
});

test("Gundam War: cor, depois U CH C O G, série da facção depois, dual e promo no fim", () => {
  const { porCarta: ord } = carrega("gw");
  const c = (color, number, id = `gw-s06-x-${number}`) => ({ id, color, number });
  const lista = [
    c("Green", "U-1"), c("Blue", "CH-1"), c("Black", "U-Z1"), c("Blue", "U-2"), c("Black", "U-1"),
    c("Blue", "G-1"), c("Blue", "U-1"), c("Blue", "C-1", "gw-s06-d-c-1"), c("Black", "CH-1"), c("Blue", "VU-1")
  ];
  assert.deepEqual(numeros(lista.sort(ord)), [
    "Blue:U-1", "Blue:U-2", "Blue:CH-1", "Blue:G-1", "Blue:VU-1",
    "Green:U-1",
    "Black:U-1", "Black:CH-1", "Black:U-Z1",
    "Blue:C-1" // a dual (o d do id), depois de todas as cores
  ]);
});

test("a comparação é transitiva mesmo misturando jogos numa grade só", () => {
  const { porCarta: ord } = carrega("hub");
  const cartas = [
    { game: "gw", id: "gw-a", color: "Blue", number: "U-1" },
    { game: "gw", id: "gw-b", color: "Green", number: "C-1" },
    { game: "pokemon", id: "p1", number: "D-1" },
    { game: "pokemon", id: "p2", number: "3" },
    { game: "naruto", id: "n1", number: "作-1", vintageLine: "nrtcg" },
    { game: "naruto", id: "n2", number: "忍-1", vintageLine: "nrtcg" },
    { game: "magic", id: "m1", number: "1" }
  ];
  for (const a of cartas) for (const b of cartas) for (const c of cartas) {
    if (ord(a, b) < 0 && ord(b, c) < 0) assert.ok(ord(a, c) < 0, `${a.id} < ${b.id} < ${c.id}, mas não ${a.id} < ${c.id}`);
  }
});

test("catálogo: o Vol. 1 do Naruto sai na ordem da lista oficial da Bandai", () => {
  const t = ler("data/naruto/cards.js");
  const cartas = JSON.parse(t.slice(t.indexOf("["), t.lastIndexOf("]") + 1)).filter((c) => c.setId === "nrt-s01");
  assert.ok(cartas.length > 50, "o Vol. 1 do Naruto sumiu do catálogo");
  const oficial = JSON.parse(ler("data/vintage/naruto-bandai-oficial.json")).pages.find((p) => p.page === "1st").cards.map((c) => c.num);
  const { porCarta: ord } = carrega("naruto");
  const nossa = numeros(cartas.slice().sort(ord)).filter((n) => oficial.includes(n));
  assert.ok(nossa.length >= 60, `só ${nossa.length} cartas do Vol. 1 batem com a lista oficial`);
  assert.deepEqual(nossa, oficial.filter((n) => nossa.includes(n)));
});

// A PR忍-1-R é a primeira carta de prêmio do jogo (lista oficial de
// 02/02/2003) e abre o set de torneio, na frente dos certificados TR- — pedido
// do Fernando, 2026-12-03. A PR忍-1 comum (sem -R) segue no lugar dela.
test("Naruto vintage: a PR忍-1-R abre as promos, na frente dos TR-; a PR忍-1 comum não", () => {
  const { porCarta: ord } = carrega("naruto");
  const c = (number) => ({ number, vintageLine: "nrtcg" });
  const lista = [c("PR作-5"), c("TR-2003-A"), c("PR忍-4"), c("PR忍-1"), c("PR忍-1-R"), c("作-1")];
  assert.deepEqual(numeros(lista.sort(ord)), ["作-1", "PR忍-1-R", "TR-2003-A", "PR忍-1", "PR忍-4", "PR作-5"]);
});

test("catálogo: o set de torneio do Naruto começa pela PR忍-1-R", () => {
  const t = ler("data/naruto/cards.js");
  const cartas = JSON.parse(t.slice(t.indexOf("["), t.lastIndexOf("]") + 1)).filter((c) => c.setId === "nrt-tournament");
  assert.ok(cartas.length > 20, "o set de torneio do Naruto sumiu do catálogo");
  const { porCarta: ord } = carrega("naruto");
  const nums = numeros(cartas.slice().sort(ord));
  assert.equal(nums[0], "PR忍-1-R");
  assert.match(nums[1], /^TR-/);
});

test("catálogo: o Skyridge sai 1–150 e depois H01–H32", () => {
  const cartas = JSON.parse(ler("data/sets/en/ecard3.json"));
  const nums = numeros(cartas.slice().sort(porCarta));
  assert.equal(nums[0], "1");
  assert.equal(nums[149], "150");
  assert.equal(nums[150], "H01");
  assert.equal(nums[nums.length - 1], "H32");
});
