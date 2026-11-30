// Testes do sync da Pokémon Carddass Anime Collection
// (scripts/sync-pokemon-anime-collection.mjs, o jogo vintage pcda): a
// numeração das oito partes, a lista curada (título, prisma e o recorte de
// cada carta na grade), o id, as grades do snapshot, a imagem recortada pelo
// wsrv com chave própria no espelho e o nome dos sets. Sem rede: o snapshot
// versionado e fixtures.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { SETS, LISTA, ESCONDIDAS, GRADES_POR_PARTE, ID_PREFIX, setIdOf, idDe, gradesDoPost, IMG, cartasDoJogo, entradaUrl } from "../scripts/sync-pokemon-anime-collection.mjs";
import { slugify } from "../functions/_lib/slug-carta.js";
import { chaveBase, matrizDe } from "../scripts/lib/img-mirror.mjs";

const ler = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const SNAP = JSON.parse(ler("data/vintage/pokemon-anime-collection.json"));
const RARIDADES = ["Normal", "Prism", "Hidden Prism"];
const faixa = (a, b, f = String) => Array.from({ length: b - a + 1 }, (_, i) => f(a + i));

test("numeração: 8 partes de 45, 1–293 sem buraco, MOVIE1–54 e EX-1–13 (360 = a Bulbapedia)", () => {
  assert.equal(SETS.length, 8);
  for (const s of SETS) assert.equal(s.nums.length, 45, s.code);
  const todos = SETS.flatMap((s) => s.nums);
  assert.equal(todos.length, 360);
  assert.equal(new Set(todos).size, 360, "número repetido");
  assert.deepEqual(todos.filter((n) => /^\d+$/.test(n)), faixa(1, 293));
  assert.deepEqual(todos.filter((n) => n.startsWith("MOVIE")), faixa(1, 54, (n) => `MOVIE${n}`));
  assert.deepEqual(todos.filter((n) => n.startsWith("EX-")), faixa(1, 13, (n) => `EX-${n}`));
  // as fronteiras que o blog descreve, parte a parte
  const ponta = (code) => { const s = SETS.find((x) => x.code === code); return [s.nums[0], s.nums.at(-1)]; };
  assert.deepEqual(ponta("p2"), ["46", "MOVIE18"]);
  assert.deepEqual(ponta("p3"), ["73", "EX-6"]);
  assert.deepEqual(ponta("p4"), ["112", "EX-13"]);
  assert.deepEqual(ponta("p7"), ["234", "MOVIE54"]);
  assert.deepEqual(ponta("p8"), ["249", "293"]);
  assert.deepEqual(SETS.map((s) => s.ano), ["1998", "1998", "1998", "1998", "1999", "1999", "1999", "1999"]);
});

test("lista curada: uma carta por número, com título, nome em inglês, raridade e recorte", () => {
  assert.equal(LISTA.cartas.length, 360);
  const porNum = new Map(LISTA.cartas.map((c) => [c.num, c]));
  assert.equal(porNum.size, 360);
  for (const s of SETS) {
    s.nums.forEach((num, i) => {
      const c = porNum.get(num);
      assert.ok(c, `${s.code}: falta a ${num}`);
      assert.equal(c.parte, s.code, `${num}: parte`);
      assert.ok(c.ja && c.ja.trim(), `${num}: sem título`);
      assert.ok(c.en && c.en.trim(), `${num}: sem nome em inglês`);
      assert.ok(RARIDADES.includes(c.rar), `${num}: raridade ${c.rar}`);
      // a grade e a posição saem da ordem: 9 por grade, em ordem de leitura
      assert.equal(c.grade, Math.floor(i / 9) + 1, `${num}: grade`);
      assert.ok(Array.isArray(c.r) && c.r.length === 4 && c.r.every((v) => Number.isInteger(v) && v >= 0), `${num}: recorte`);
      const [, , w, h] = c.r;
      // a carta Carddass tem 59×86 mm (0,686): o recorte também
      assert.ok(w > 190 && w < 240 && h > 285 && h < 335, `${num}: recorte ${w}×${h}`);
      assert.ok(Math.abs(w / h - 0.69) < 0.04, `${num}: proporção ${(w / h).toFixed(3)}`);
    });
  }
});

test("prismas: 6 por parte; nas Partes 1–6 uma é a escondida, nas 7 e 8 nenhuma", () => {
  for (const s of SETS) {
    const daParte = LISTA.cartas.filter((c) => c.parte === s.code);
    const prismas = daParte.filter((c) => c.rar !== "Normal");
    assert.equal(prismas.length, 6, `${s.code}: ${prismas.map((c) => c.num).join(", ")}`);
    const escondidas = daParte.filter((c) => c.rar === "Hidden Prism").map((c) => c.num);
    assert.equal(escondidas.length, ["p7", "p8"].includes(s.code) ? 0 : 1, `${s.code}: escondida`);
  }
  assert.deepEqual(LISTA.cartas.filter((c) => c.rar === "Hidden Prism").map((c) => c.num), ESCONDIDAS);
});

test("id: o número impresso, sem a parte", () => {
  assert.equal(idDe("1"), "pcda-001");
  assert.equal(idDe("293"), "pcda-293");
  assert.equal(idDe("MOVIE3"), "pcda-movie03");
  assert.equal(idDe("MOVIE54"), "pcda-movie54");
  assert.equal(idDe("EX-7"), "pcda-ex07");
  assert.throws(() => idDe("EX7"));
  const ids = SETS.flatMap((s) => s.nums.map(idDe));
  assert.equal(new Set(ids).size, 360);
  assert.ok(ids.every((id) => id.startsWith(ID_PREFIX) && /^pcda-(\d{3}|movie\d{2}|ex\d{2})$/.test(id)));
});

test("snapshot: as 5 grades de cada parte, fotos do Hatena do autor", () => {
  for (const s of SETS) {
    const p = SNAP.partes[s.code];
    assert.ok(p, s.code);
    assert.equal(p.url, entradaUrl(s));
    assert.equal(p.grades.length, GRADES_POR_PARTE, s.code);
    for (const g of p.grades) assert.match(g, /^https:\/\/cdn-ak\.f\.st-hatena\.com\/images\/fotolife\/c\/cotoli_piyohiko\/\d{8}\/\d{14}\.jpg$/);
  }
  const todas = SETS.flatMap((s) => SNAP.partes[s.code].grades);
  assert.equal(new Set(todas).size, todas.length, "grade repetida");
});

test("post do blog: as fotos do autor dentro do texto, na ordem e sem repetir", () => {
  const foto = (n) => `https://cdn-ak.f.st-hatena.com/images/fotolife/c/cotoli_piyohiko/20240321/2024032104233${n}.jpg`;
  const html = `<html><img src="${foto(9)}"><div class="entry-content hatenablog-entry"><p>まずは</p>
    <img src="${foto(1)}" alt=""><img class="hatena-fotolife" src="${foto(2)}"><img src="${foto(1)}">
    <img src="https://b.st-hatena.com/images/entry-button/button-only.gif"><img src="${foto(3)}">
    </div><div class="entry-footer"><img src="${foto(8)}"></div></html>`;
  assert.deepEqual(gradesDoPost(html), [foto(1), foto(2), foto(3)]);
  assert.deepEqual(gradesDoPost("<html>sem post</html>"), []);
});

test("imagem: a carta recortada da grade, com precrop, e cada uma com chave própria no espelho", () => {
  const g = SNAP.partes.p1.grades[0];
  const u = IMG(g, [10, 12, 215, 313]);
  assert.equal(u, `https://wsrv.nl/?url=${encodeURIComponent(g)}&cx=10&cy=12&cw=215&ch=313&precrop&output=webp`);
  assert.ok(!/[?&]w=/.test(u), "sem largura: o recorte tem ~215 px e o wsrv ampliaria");
  assert.match(matrizDe(u), /&cx=10&cy=12&cw=215&ch=313&precrop&w=1000&output=webp$/);
  const cards = cartasDoJogo(SNAP);
  const chaves = new Set(cards.map((c) => chaveBase(c.image)));
  assert.equal(chaves.size, 360, "duas cartas com a mesma chave no espelho");
});

test("catálogo: nome em inglês e japonês, set, número, ano, raridade e imagem em todas", () => {
  const cards = cartasDoJogo(SNAP);
  assert.equal(cards.length, 360);
  const p1 = cards.find((c) => c.id === "pcda-001");
  assert.deepEqual(
    { name: p1.name, nameJp: p1.nameJp, set: p1.set, setId: p1.setId, number: p1.number, setTotal: p1.setTotal, setReleaseDate: p1.setReleaseDate, rarity: p1.rarity, language: p1.language, vintage: p1.vintage },
    { name: "Pikachu", nameJp: "ピカチュウ", set: "パート1", setId: "pcda-p1", number: "1", setTotal: 45, setReleaseDate: "1998", rarity: "Normal", language: "ja", vintage: true }
  );
  assert.equal(cards.find((c) => c.id === "pcda-045").rarity, "Hidden Prism");
  assert.equal(cards.find((c) => c.id === "pcda-movie01").setId, "pcda-p2");
  assert.equal(cards.find((c) => c.id === "pcda-ex13").setId, "pcda-p4");
  for (const c of cards) {
    assert.ok(c.name && c.nameJp && c.image && c.rarity, c.id);
    assert.ok(!/[ぁ-んァ-ヶ一-龯]/.test(c.name), `${c.id}: japonês no nome em inglês (${c.name})`);
  }
  // nenhuma parte tem logo próprio: todo set leva o logo do jogo (exceção
  // vintage da regra 3 do CATALOGO, desde 2026-11-30), e o arquivo existe
  assert.ok(cards.every((c) => c.setLogo === "/assets/games/game_pcda.webp"));
  assert.ok(existsSync(new URL("../assets/games/game_pcda.webp", import.meta.url)));
  // sem a grade no snapshot, a carta sai sem imagem (não com a de outra)
  assert.equal(cartasDoJogo({ partes: {} }).filter((c) => c.image).length, 0);
});

test("set: o nome é a parte com o subtítulo, sem o jogo na frente, e o endereço não depende da ordem", () => {
  for (const s of SETS) assert.match(s.ja, /^パート[1-8]( \S+編)?$/);
  assert.equal(SETS[0].ja, "パート1");
  const slugs = SETS.map((s) => {
    let base = slugify(s.ja) || slugify(setIdOf(s.code));
    if (base.length < 4) base = `${slugify(setIdOf(s.code))}-${base}`;
    return base;
  });
  assert.equal(new Set(slugs).size, slugs.length);
});

test("nome em inglês dos sets (src/nomes-sets.js) é o `en` do sync", () => {
  const fonte = ler("src/nomes-sets.js");
  const noArquivo = Object.fromEntries([...fonte.matchAll(/^\s*"(pcda-p\d)": ("(?:[^"\\]|\\.)*"),?$/gm)].map((m) => [m[1], JSON.parse(m[2])]));
  assert.deepEqual(noArquivo, Object.fromEntries(SETS.map((s) => [setIdOf(s.code), s.en])));
});
