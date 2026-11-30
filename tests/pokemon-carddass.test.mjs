// Testes do sync da Pokémon Carddass (scripts/sync-pokemon-carddass.mjs, o
// jogo vintage pcd): as listas transcritas dos checklists impressos, o id
// (com a cor nas Partes 1 e 2), as cartas especiais, a raridade e o scan das
// Partes 3 e 4 pelo animecollection, o scan das 1 e 2 pelo PokeBoon e as
// prismas delas, e o nome do set (e o endereço que sai dele). Sem rede: os
// snapshots versionados e fixtures.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { SETS, CORES, ESPECIAIS, ID_PREFIX, LISTAS, setIdOf, cartasDaParte, numeroImpresso, scanDe, IMG, IMG_PB, parsePokeBoon, cartasDoJogo } from "../scripts/sync-pokemon-carddass.mjs";
import { slugify } from "../functions/_lib/slug-carta.js";
import { chaveBase } from "../scripts/lib/img-mirror.mjs";

const ler = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const SNAP = JSON.parse(ler("data/vintage/pokemon-carddass.json"));
const SNAP_PB = JSON.parse(ler("data/vintage/pokemon-carddass-pokeboon.json"));
const dex = (code) => LISTAS.partes[code].map(Number);
const de1a151 = Array.from({ length: 151 }, (_, i) => i + 1);
const semCurada = () => "";

test("listas: as Partes 1 e 2 dividem os 151, e as 3 e 4 também", () => {
  for (const [a, b, na, nb] of [["p1", "p2", 75, 76], ["p3", "p4", 74, 77]]) {
    assert.equal(dex(a).length, na, a);
    assert.equal(dex(b).length, nb, b);
    const juntas = [...dex(a), ...dex(b)].sort((x, y) => x - y);
    assert.deepEqual(juntas, de1a151, `${a}+${b} não cobre 1–151 sem repetir`);
  }
  // número impresso com três dígitos, em ordem
  for (const code of ["p1", "p2", "p3", "p4"]) {
    const l = LISTAS.partes[code];
    assert.ok(l.every((n) => /^\d{3}$/.test(n)), code);
    assert.deepEqual(l, l.slice().sort(), `${code} fora de ordem`);
  }
});

test("listas: vale o checklist impresso, que põe a 046 na Parte 1 e a 045 na Parte 2 (a Bulbapedia troca)", () => {
  assert.ok(LISTAS.partes.p1.includes("046") && !LISTAS.partes.p1.includes("045"));
  assert.ok(LISTAS.partes.p2.includes("045") && !LISTAS.partes.p2.includes("046"));
  assert.match(LISTAS._partes, /045.*046/);
});

test("nomes: os 151 em japonês, todos diferentes, na grafia do checklist", () => {
  const nomes = Object.entries(LISTAS.pokemon);
  assert.equal(nomes.length, 151);
  assert.equal(new Set(nomes.map(([, v]) => v)).size, 151);
  assert.ok(nomes.every(([k, v]) => /^\d{3}$/.test(k) && /^[ァ-ヶー♀♂ィ]+$/.test(v)), "nome fora do katakana");
  assert.equal(LISTAS.pokemon["025"], "ピカチュウ");
  assert.equal(LISTAS.pokemon["029"], "ニドラン♀");
  assert.equal(LISTAS.pokemon["032"], "ニドラン♂");
  assert.equal(LISTAS.pokemon["151"], "ミュウ");
});

test("id: Partes 1 e 2 com a cor (verde e vermelha de cada Pokémon), 3 e 4 sem", () => {
  const p1 = cartasDaParte("p1");
  assert.ok(p1.some((c) => c.id === "pcd-p1-g-025") && p1.some((c) => c.id === "pcd-p1-r-025"));
  assert.ok(cartasDaParte("p3").some((c) => c.id === "pcd-p3-025"));
  assert.ok(cartasDaParte("p4").some((c) => c.id === "pcd-p4-carddass"));
  const ids = SETS.flatMap((s) => cartasDaParte(s.code).map((c) => c.id));
  assert.equal(new Set(ids).size, ids.length, "id repetido");
  assert.ok(ids.every((id) => id.startsWith(ID_PREFIX) && /^pcd-p[1-4]-([grb]-)?[a-z0-9]+$/.test(id)), "id fora do formato");
  // contagem por parte: 75×2+3, 76×2+4, 74+1, 77+1
  assert.deepEqual(SETS.map((s) => cartasDaParte(s.code).length), [153, 156, 75, 78]);
});

test("especiais: como cada uma se imprime, e a Title Card EX é azul", () => {
  assert.deepEqual(ESPECIAIS.p1.map((e) => e.num), ["000", "152", "153"]);
  assert.deepEqual(ESPECIAIS.p2.map((e) => e.num), ["000", "154", "155", "156"]);
  assert.ok(ESPECIAIS.p1.every((e) => e.cor === "g"));
  assert.deepEqual(ESPECIAIS.p2.map((e) => e.cor), ["r", "r", "r", "b"]);
  assert.equal(CORES.b, "Blue");
  assert.deepEqual([ESPECIAIS.p3[0].num, ESPECIAIS.p4[0].num], ["000", "CARDDASS"]);
});

test("número da fonte -> impresso", () => {
  assert.equal(numeroImpresso("1"), "001");
  assert.equal(numeroImpresso("0"), "000");
  assert.equal(numeroImpresso("151"), "151");
  assert.equal(numeroImpresso("CARDDASS"), "CARDDASS");
});

test("snapshot do animecollection: as 153 cartas das Partes 3 e 4, cada número da lista com a sua", () => {
  assert.equal(SNAP.cards.length, 153);
  const nums = new Set(SNAP.cards.map((c) => numeroImpresso(c.num)));
  for (const code of ["p3", "p4"]) {
    for (const c of cartasDaParte(code)) assert.ok(nums.has(c.num), `${c.id}: sem carta na fonte`);
  }
  for (const c of SNAP.cards) assert.ok(Number.isInteger(c.src) && /^\d+\/\d+$/.test(c.dir), JSON.stringify(c));
  // 16 prismas, a Mew de metal e as duas especiais (Bulbapedia: "16 cards are
  // holographic prism cards and one is a rainbow holofoil mew")
  const rar = {};
  for (const c of SNAP.cards) rar[c.rar] = (rar[c.rar] || 0) + 1;
  assert.deepEqual(rar, { Normal: 134, Prism: 16, Metal: 1, Promo: 2 });
});

test("catálogo: nome inglês e japonês, cor, raridade e imagem só onde há fonte", () => {
  const ingles = { 25: "Pikachu", 151: "Mew" };
  const snap = { cards: [{ src: 4811, num: "25", rar: "Prism", dir: "59/130" }, { src: 4942, num: "CARDDASS", rar: "Promo", dir: "59/130" }] };
  const pb = { cards: [{ parte: "p1", num: "025", cor: "g", img: "https://pokeboon.com/wp-content/uploads/2018/09/Pikachu-Green.jpg" }] };
  const cartas = cartasDoJogo(snap, ingles, LISTAS, semCurada, pb);
  const por = new Map(cartas.map((c) => [c.id, c]));
  const g = por.get("pcd-p1-g-025");
  assert.deepEqual([g.name, g.nameJp, g.color, g.set, g.setId, g.number, g.setTotal, g.rarity, g.artist], ["Pikachu (Green)", "ピカチュウ", "Green", "パート1", "pcd-p1", "025", 153, "Normal", "Ken Sugimori"]);
  assert.equal(g.image, IMG_PB("https://pokeboon.com/wp-content/uploads/2018/09/Pikachu-Green.jpg"));
  // a vermelha não está no PokeBoon de teste: sem imagem, nunca a da verde
  assert.equal(por.get("pcd-p1-r-025").image, "");
  // as prismas das Partes 1 e 2, nas duas cores; título e checklist não
  assert.deepEqual(["pcd-p1-g-006", "pcd-p1-r-076", "pcd-p2-g-094", "pcd-p2-r-151"].map((id) => por.get(id).rarity), ["Prism", "Prism", "Prism", "Prism"]);
  assert.deepEqual(["pcd-p1-g-000", "pcd-p1-g-152", "pcd-p2-b-156", "pcd-p2-r-013"].map((id) => por.get(id).rarity), ["Normal", "Normal", "Normal", "Normal"]);
  // sem a lista de prismas, a raridade das Partes 1 e 2 fica vazia (contrato 3)
  const semLista = cartasDoJogo(snap, ingles, { ...LISTAS, prismas: undefined }, semCurada, pb);
  assert.ok(semLista.filter((c) => /^pcd-p[12]-/.test(c.id)).every((c) => c.rarity === ""));
  // imagem curada passa na frente do PokeBoon
  const curada = cartasDoJogo(snap, ingles, LISTAS, (id) => (id === "pcd-p1-g-025" ? "/assets/cards/pcd/pcd-p1-g-025.webp" : ""), pb);
  assert.equal(curada.find((c) => c.id === "pcd-p1-g-025").image, "/assets/cards/pcd/pcd-p1-g-025.webp");
  // a verde e a vermelha levam a cor no nome (sem ela, dois quadros iguais na grade)
  assert.deepEqual([por.get("pcd-p1-r-025").name, por.get("pcd-p1-r-025").color], ["Pikachu (Red)", "Red"]);
  const ex = por.get("pcd-p2-b-156");
  assert.deepEqual([ex.name, ex.nameJp, ex.color, ex.artist], ["Title Card EX", "タイトルカードEX", "Blue", ""]);
  const p3 = por.get("pcd-p3-025");
  assert.equal(p3.name, "Pikachu");
  assert.deepEqual([p3.rarity, p3.color, p3.artist, p3.setReleaseDate], ["Prism", undefined, "", "1997-04"]);
  assert.equal(p3.image, IMG(scanDe({ src: 4811, dir: "59/130" })));
  const sp = por.get("pcd-p4-carddass");
  assert.deepEqual([sp.name, sp.nameJp, sp.number, sp.rarity], ["Special Carddass", undefined, "CARDDASS", "Promo"]);
  // sem a carta na fonte: sem imagem e sem raridade, nunca inventado
  assert.deepEqual([por.get("pcd-p4-151").image, por.get("pcd-p4-151").rarity], ["", ""]);
  assert.ok(cartas.every((c) => c.vintage === true && c.language === "ja" && !("price" in c)));
});

test("catálogo inteiro dos snapshots: toda carta com nome, imagem e raridade", () => {
  const ingles = Object.fromEntries(de1a151.map((n) => [n, `P${n}`]));
  const cartas = cartasDoJogo(SNAP, ingles, LISTAS, semCurada, SNAP_PB);
  assert.equal(cartas.length, 462);
  assert.ok(cartas.every((c) => !/^No\. /.test(c.name)));
  for (const c of cartas) assert.ok(c.image && c.rarity, `${c.id}: sem imagem ou raridade`);
  // as 309 das Partes 1 e 2 vêm do PokeBoon, cada uma com o SEU scan
  const p12 = cartas.filter((c) => /^pcd-p[12]-/.test(c.id));
  assert.equal(p12.length, 309);
  assert.equal(new Set(p12.map((c) => c.image)).size, 309);
  const rar = {};
  for (const c of p12) rar[c.rarity] = (rar[c.rarity] || 0) + 1;
  assert.deepEqual(rar, { Normal: 285, Prism: 24 });
  // nenhuma parte tem logo próprio: todo set leva o logo do jogo (exceção
  // vintage da regra 3 do CATALOGO, desde 2026-11-30), e o arquivo existe
  assert.ok(cartas.every((c) => c.setLogo === "/assets/games/game_pcd.webp"));
  assert.ok(existsSync(new URL("../assets/games/game_pcd.webp", import.meta.url)));
});

test("prismas das Partes 1 e 2: 6 por parte, todas da parte certa", () => {
  assert.equal(LISTAS.prismas.length, 12);
  assert.equal(LISTAS.prismas.filter((n) => LISTAS.partes.p1.includes(n)).length, 6);
  assert.equal(LISTAS.prismas.filter((n) => LISTAS.partes.p2.includes(n)).length, 6);
});

test("PokeBoon: a página vira um scan por carta, e a cor das especiais sai do ESPECIAIS", () => {
  const linha = (num, nome, g, r) => `<tr class="row-2"><td class="column-1">${num}</td><td class="column-2">${nome}</td><td class="column-3">${g ? `<img decoding="async" class="aligncenter size-medium" src="https://pokeboon.com/wp-content/uploads/2018/09/${g}" alt="image_x">` : ""}</td><td class="column-4">${r ? `<img src="https://pokeboon.com/wp-content/uploads/2018/09/${r}" alt="image_y">` : ""}</td></tr>`;
  const html = `<p>Part1 List</p><table><thead><tr><th>No</th></tr></thead><tbody>${linha("025", "Pikachu", "Pikachu-Green.jpg", "Pikachu-Red.jpg")}${linha("000", "Map card", "Mapcard-Green.jpg", "")}</tbody></table>`
    + `<table><tbody>${linha("154", "List card 3", "Listcard3-Green.jpg", "")}${linha("156", "Map card 3", "Mapcard3-Green.jpg", "")}${linha("150", "Mewtwo", "Mewtwo-Green.jpg", "")}</tbody></table>`;
  assert.deepEqual(parsePokeBoon(html).map((c) => `${c.parte}-${c.cor}-${c.num} ${c.img.split("/").pop()}`), [
    "p1-g-025 Pikachu-Green.jpg", "p1-r-025 Pikachu-Red.jpg", "p1-g-000 Mapcard-Green.jpg",
    // a カードリスト3 é vermelha, apesar do "-Green" no nome do arquivo; a 156 é a azul
    "p2-r-154 Listcard3-Green.jpg", "p2-b-156 Mapcard3-Green.jpg",
    // coluna vazia: sem carta, nunca a imagem da outra cor
    "p2-g-150 Mewtwo-Green.jpg"
  ]);
  // o snapshot cobre exatamente as 309 cartas das Partes 1 e 2
  const ids = SNAP_PB.cards.map((c) => `pcd-${c.parte}-${c.cor}-${c.num}`).sort();
  assert.deepEqual(ids, ["p1", "p2"].flatMap((p) => cartasDaParte(p).map((c) => c.id)).sort());
});

test("imagem: o scan grande pelo wsrv, e o espelho do R2 guarda pela URL de origem", () => {
  const c = { src: 4811, dir: "59/130" };
  assert.equal(scanDe(c), "www.animecollection.fr/cartes/59/130/h3000_4811_carte.jpg");
  assert.equal(chaveBase(IMG(scanDe(c))), "wsrv.nl/www.animecollection.fr/cartes/59/130/h3000_4811_carte.jpg");
  // o do PokeBoon também, mas sem largura (o scan tem 210 px; o wsrv ampliaria)
  const pb = IMG_PB("https://pokeboon.com/wp-content/uploads/2018/09/Pikachu-Green.jpg");
  assert.equal(chaveBase(pb), "wsrv.nl/pokeboon.com/wp-content/uploads/2018/09/Pikachu-Green.jpg");
  assert.ok(!/[?&]w=/.test(pb));
});

test("set: o nome é a parte, sem o jogo na frente, e o endereço não depende da ordem do catálogo", () => {
  for (const s of SETS) assert.match(s.ja, /^パート[1-4]$/);
  // a mesma conta do scripts/lib/paginas-de-set.mjs, sem o desempate -2
  const slugs = SETS.map((s) => {
    let base = slugify(s.ja) || slugify(setIdOf(s.code));
    if (base.length < 4) base = `${slugify(setIdOf(s.code))}-${base}`;
    return base;
  });
  assert.equal(new Set(slugs).size, slugs.length);
});

test("nome em inglês dos sets (src/nomes-sets.js) é o `en` do sync", () => {
  const fonte = ler("src/nomes-sets.js");
  const noArquivo = Object.fromEntries([...fonte.matchAll(/^\s*"(pcd-p\d)": ("(?:[^"\\]|\\.)*"),?$/gm)].map((m) => [m[1], JSON.parse(m[2])]));
  assert.deepEqual(noArquivo, Object.fromEntries(SETS.map((s) => [setIdOf(s.code), s.en])));
});

// O importador dos scans das Partes 1 e 2, baixados à mão do Bulbagarden
// Archives (scripts/importa-scans-pcd.mjs): nome do arquivo -> id da carta.
test("importa-scans-pcd: nome do arquivo do Archives vira o id da carta", async () => {
  const { idDoScan, arquivoDoArchives, cartasDoArchives } = await import("../scripts/importa-scans-pcd.mjs");
  const cartas = cartasDoArchives();
  assert.equal(cartas.length, 309);
  const id = (nome) => (idDoScan(nome, cartas) || {}).id;
  // a cor e a parte (a Pikachu está na Parte 1, a 045 na 2 — ver o cabeçalho
  // das listas), com espaço ou sublinhado, a cópia " (1)" do navegador
  assert.equal(id("Bandai - Carddass - red 25.jpg"), "pcd-p1-r-025");
  assert.equal(id("Bandai_-_Carddass_-_green_25.jpg"), "pcd-p1-g-025");
  const p = (n) => (LISTAS.partes.p1.includes(n) ? "p1" : "p2");
  assert.equal(id("Bandai_-_Carddass_-_red_45.jpg"), `pcd-${p("045")}-r-045`);
  assert.equal(id("Bandai_-_Carddass_-_green_46.jpg"), `pcd-${p("046")}-g-046`);
  assert.deepEqual(idDoScan("Bandai_-_Carddass_-_red_25 (1).jpg", cartas), { id: "pcd-p1-r-025", copia: true });
  // as especiais: cada parte tem a sua タイトルカード, e a EX é azul no catálogo
  assert.equal(id("Bandai_-_Carddass_-_green_0.jpg"), "pcd-p1-g-000");
  assert.equal(id("Bandai_-_Carddass_-_red_0.jpg"), "pcd-p2-r-000");
  assert.equal(id("Bandai_-_Carddass_-_green_153.jpg"), "pcd-p1-g-153");
  assert.equal(id("Bandai_-_Carddass_-_red_155.jpg"), "pcd-p2-r-155");
  assert.equal(id("Bandai_-_Carddass_-_red_156.jpg"), "pcd-p2-b-156");
  // o que não é carta das Partes 1 e 2
  assert.equal(idDoScan("Bandai_-_Carddass_-_green_154.jpg", cartas), null);
  assert.equal(idDoScan("Bandai_-_Carddass_-_red_0.jpg", cartas.filter((c) => c.id.startsWith("pcd-p1-"))), null);
  assert.equal(idDoScan("Bandai - Carddass - Anime 3.jpg", cartas), null);
  // ida e volta: o nome que a lista do que falta aponta casa com a própria carta
  for (const c of cartas) assert.equal(id(arquivoDoArchives(c)), c.id, c.id);
});
