// O índice do scanner 2 (scripts/lib/scan-indice.mjs, docs/PLANO-SCANNER-2.md).
// O que está travado: carta nova e arte trocada são recalculadas, o resto é
// reaproveitado; carta que sai do catálogo sai do índice; o arquivo vai e volta
// inteiro; e a mesma entrada dá sempre o mesmo arquivo (o hash do nome depende
// disso — sem isso, o celular baixaria tudo de novo todo dia).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import {
  ALTURA, BYTES_COMPACTO, DESVIO, DIM, LARGURA, MEDIA, REGRA, abreGrupo, arquivoLocal, assinaturaDe, assinaturaLocal, compactoEmDia, ehAviso, grupoDe, montaCompacto,
  montaGrupo, paraBits, paraInt8, planoDoGrupo, poeNoLote, semelhanca
} from "../scripts/lib/scan-indice.mjs";

// Impressão inventada, mas sempre a mesma pra mesma semente.
function impressao(semente) {
  const v = new Float32Array(DIM);
  let s = semente * 9301 + 49297;
  for (let i = 0; i < DIM; i++) { s = (s * 9301 + 49297) % 233280; v[i] = s / 233280 - 0.5; }
  return v;
}

test("grupo: um por jogo, e o Pokémon por idioma", () => {
  assert.equal(grupoDe("magic", "en"), "magic");
  assert.equal(grupoDe("onepiece", "ja"), "onepiece");
  assert.equal(grupoDe("pokemon", "en"), "pokemon");
  assert.equal(grupoDe("pokemon", ""), "pokemon");
  assert.equal(grupoDe("pokemon", "pt"), "pokemon-pt");
  assert.equal(grupoDe("pokemon", "ja"), "pokemon-ja");
  assert.equal(grupoDe("pokemon", "zh-cn"), "pokemon-zh");
  assert.equal(grupoDe("pokemon", "zh-tw"), "pokemon-zh");
});

test("assinatura: muda com a imagem, não com o dia da reconferência", () => {
  const tem = [81234, "1783943085", "2026-12-01", 2, "", 1];
  const a = assinaturaDe("cards.scryfall.io/x.jpg", tem);
  assert.match(a, /^[0-9a-f]{12}$/);
  assert.equal(assinaturaDe("cards.scryfall.io/x.jpg", [81234, "1783943085", "2026-12-20", 2, "", 1]), a);
  assert.notEqual(assinaturaDe("cards.scryfall.io/x.jpg", [90000, "1783943085", "2026-12-01", 2, "", 1]), a, "tamanho novo");
  assert.notEqual(assinaturaDe("cards.scryfall.io/x.jpg", [81234, "1799999999", "2026-12-01", 2, "", 1]), a, "versão nova");
  assert.notEqual(assinaturaDe("cards.scryfall.io/x.jpg", [81234, "1783943085", "2026-12-01", 3, "", 1]), a, "geração nova");
  assert.notEqual(assinaturaDe("cards.scryfall.io/y.jpg", tem), a, "outra carta");
  assert.equal(assinaturaDe("cards.scryfall.io/x.jpg", null), "");
});

// 23/12/2026: a primeira rodada só olhava imagem https e deixou 3.050 cartas de
// fora (2.257 do Naruto), sem uma linha no log.
test("imagem do próprio site: o arquivo do repositório entra no índice", () => {
  assert.equal(arquivoLocal("/assets/cards/naruto/nrt-S-003.webp"), "assets/cards/naruto/nrt-S-003.webp");
  assert.equal(arquivoLocal("data/onepiece/vintage-images/c35.webp"), "data/onepiece/vintage-images/c35.webp");
  assert.equal(arquivoLocal("/assets/cards/gcd/a.webp?v=2"), "assets/cards/gcd/a.webp");
  for (const u of ["", null, "https://x.y/a.webp", "//x.y/a.webp", "/assets/../../fora.png", "scripts/scan-rede/rede-r1.onnx", "/assets/cards/"]) {
    assert.equal(arquivoLocal(u), "", String(u));
  }
  const a = assinaturaLocal("assets/cards/x.webp", Buffer.from("um"));
  assert.match(a, /^[0-9a-f]{12}$/);
  assert.equal(assinaturaLocal("assets/cards/x.webp", Buffer.from("um")), a);
  assert.notEqual(assinaturaLocal("assets/cards/x.webp", Buffer.from("dois")), a, "foto trocada com o mesmo nome");
});

// Toda imagem local do catálogo de hoje tem que ser reconhecida E existir: um
// caminho novo, fora das pastas conhecidas, sumiria do scanner em silêncio.
test("imagem do próprio site: todas as do catálogo abrem daqui", () => {
  const raiz = new URL("../", import.meta.url);
  let locais = 0;
  for (const jogo of ["naruto", "onepiece", "gcd", "mbc", "narutocg"]) {
    const texto = readFileSync(new URL(`data/${jogo}/cards.js`, raiz), "utf8");
    for (const [, u] of texto.matchAll(/"?image"?:\s*"((?!https:)[^"]+)"/g)) {
      const p = arquivoLocal(u);
      assert.ok(p && existsSync(new URL(p, raiz)), `${jogo}: ${u}`);
      locais++;
    }
  }
  assert.ok(locais > 100, `só ${locais} imagens locais: o formato do cards.js mudou?`);
});

test("plano: só calcula carta nova ou com arte trocada", () => {
  const cartas = [{ id: "a", ass: "1" }, { id: "b", ass: "2" }, { id: "c", ass: "3" }, { id: "c", ass: "3" }, { id: "sem", ass: "" }];
  const p = planoDoGrupo(cartas, { a: "1", b: "velha", x: "9" });
  assert.deepEqual(p.calcular.map((c) => c.id), ["b", "c"]);
  assert.deepEqual(p.manter.map((c) => c.id), ["a"]);
  assert.deepEqual(p.sairam, ["x"]);
  assert.equal(p.mudou, true);
  assert.equal(planoDoGrupo([{ id: "a", ass: "1" }], { a: "1" }).mudou, false, "dia sem carta nova não regrava nada");
  assert.equal(planoDoGrupo([{ id: "a", ass: "1" }], null).calcular.length, 1, "primeira rodada");
  assert.equal(planoDoGrupo([], { a: "1" }).mudou, true, "carta retirada regrava");
});

test("int8 guarda o ângulo da impressão", () => {
  for (let s = 1; s < 20; s++) {
    const v = impressao(s), q = paraInt8(v);
    assert.equal(Math.max(...q.map(Math.abs)), 127);
    assert.ok(semelhanca(v, q) > 0.9999, `semente ${s}: ${semelhanca(v, q)}`);
  }
  assert.deepEqual([...paraInt8(new Float32Array(4))], [0, 0, 0, 0]);
});

test("arquivo do grupo: vai e volta, em ordem estável", () => {
  const linhas = new Map(["zz-2", "a-1", "m-3"].map((id, i) => [id, paraInt8(impressao(i + 1))]));
  const g = montaGrupo(linhas);
  assert.deepEqual(g.ids, ["a-1", "m-3", "zz-2"]);
  assert.equal(g.bin.length, 3 * DIM);
  const volta = abreGrupo(g.ids, g.bin);
  for (const [id, l] of linhas) assert.deepEqual([...volta.get(id)], [...l]);
  const outraOrdem = montaGrupo(new Map([...linhas].reverse()));
  assert.ok(outraOrdem.bin.equals(g.bin), "a ordem de entrada não muda o arquivo");
  // Buffer.concat devolve um pedaço de um bloco maior: o deslocamento conta.
  const recortado = Buffer.concat([Buffer.from([1, 2, 3]), g.bin]).subarray(3);
  assert.deepEqual([...abreGrupo(g.ids, recortado).get("m-3")], [...linhas.get("m-3")]);
  assert.throws(() => abreGrupo(["a"], g.bin), /índice com/);
  assert.throws(() => abreGrupo(null, g.bin), /índice com/);
  assert.throws(() => montaGrupo(new Map([["a", new Int8Array(3)]])), /tamanho errado/);
});

// 25/12/2026: quem tinha os mesmos bits de outra carta do jogo (a reimpressão, a mesma
// carta em outro idioma) ficava fora, 10.323 cartas. O scanner nem sabia que elas existiam
// e dizia a edição da vizinha com toda a certeza.
test("compacto: 32 bytes por carta, e a de arte idêntica também está lá", () => {
  assert.deepEqual([...paraBits(new Int8Array([1, -1, 0, 5, -2, -2, -2, 9]))], [0b10010001]);
  const a = paraInt8(impressao(1)), b = paraInt8(impressao(2));
  const um = montaGrupo(new Map([["1", a], ["2", b], ["3", a]])), dois = montaGrupo(new Map([["9", a]]));
  const c = montaCompacto([["pokemon", "p.1.json", um.ids, um.bin], ["magic", "m.1.json", dois.ids, dois.bin]]);
  assert.deepEqual(c.grupos, [["pokemon", 3, "p.1.json"], ["magic", 1, "m.1.json"]]);
  assert.deepEqual(c.linhas, [0, 1, 2, 0]);
  assert.equal(c.bin.length, 4 * BYTES_COMPACTO);
  [a, b, a, a].forEach((x, k) => assert.ok(c.bin.subarray(k * 32, (k + 1) * 32).equals(Buffer.from(paraBits(x))), `linha ${k}`));
});

test("a figura de aviso da loja não é carta: sai do índice, e só ela", () => {
  const aviso = paraInt8(impressao(7)), avisos = [paraInt8(impressao(8)), aviso];
  assert.equal(ehAviso(aviso, avisos), true);
  // A mesma figura salva de novo muda um pouco cada número.
  assert.equal(ehAviso(aviso.map((x, i) => x + (i % 3) - 1), avisos), true);
  const meia = impressao(7).map((x, i) => x + 0.6 * impressao(3)[i]);
  assert.ok(semelhanca(paraInt8(meia), aviso) > 0.6, "parecida");
  assert.equal(ehAviso(paraInt8(meia), avisos), false, "uma carta parecida com ela continua valendo");
  assert.equal(ehAviso(aviso, []), false);
});

// O job não roda no CI (precisa do bucket): o que dá pra travar é a ligação.
test("a regra nova do índice chega em todo grupo, sem carta nova nenhuma", () => {
  const job = readFileSync(new URL("../scripts/scan-indice.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.ok(REGRA >= 2);
  assert.match(job, /completo, regra: REGRA,/, "o grupo publicado diz com que regra foi feito");
  assert.match(job, /if \(!p\.plano\.mudou && !regraVelha\(p\.grupo\)\) continue;/);
  assert.match(job, /ehAviso\(l, avisos\)/);
  const figuras = readdirSync(new URL("../scripts/scan-rede/avisos/", import.meta.url));
  assert.ok(figuras.length >= 1 && figuras.every((f) => /\.(webp|png|jpe?g)$/i.test(f)), figuras.join(", "));
});

test("entrada da rede: planar RGB, normalizada como no treino", () => {
  const n = LARGURA * ALTURA, rgb = new Uint8Array(n * 3), lote = new Float32Array(2 * n * 3);
  rgb[0] = 255; rgb[1] = 128; rgb[2] = 0;   // primeiro pixel
  poeNoLote(lote, 1, rgb);
  const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, `${a} x ${b}`);
  const o = n * 3;
  perto(lote[o], (1 - MEDIA[0]) / DESVIO[0]);
  perto(lote[o + n], (128 / 255 - MEDIA[1]) / DESVIO[1]);
  perto(lote[o + 2 * n], (0 - MEDIA[2]) / DESVIO[2]);
  assert.equal(lote[0], 0, "não encosta na outra carta do lote");
  assert.throws(() => poeNoLote(lote, 0, new Uint8Array(10)), /esperava/);
});

test("a rede descrita no rede.json existe e cabe no download combinado", () => {
  const pasta = new URL("../scripts/scan-rede/", import.meta.url);
  const rede = JSON.parse(readFileSync(new URL("rede.json", pasta), "utf8"));
  assert.match(rede.versao, /^r\d+$/);
  let total = 0;
  for (const m of [rede.rede, rede.cantos].filter(Boolean)) {
    assert.ok(existsSync(new URL(m.arquivo, pasta)), m.arquivo);
    total += statSync(new URL(m.arquivo, pasta)).size;
    assert.equal(m.largura, LARGURA);
    assert.equal(m.altura, ALTURA);
  }
  assert.equal(rede.rede.dim, DIM);
  assert.ok(total < 12e6, `os modelos somam ${total} bytes`);
});

// A linha do compacto é a POSIÇÃO da carta na lista do grupo. Rodada que cai entre
// regravar o grupo e refazer o compacto deixaria cada posição numa carta vizinha,
// e o scanner responderia a carta errada com toda a confiança.
test("compacto: é refeito quando fala de outra versão do índice de um jogo", () => {
  const jogos = { pokemon: { n: 2, ids: "p.1.json" }, magic: { n: 1, ids: "m.1.json" } };
  const todos = { grupos: [["magic", 1, "m.1.json"], ["pokemon", 2, "p.1.json"]] };
  assert.equal(compactoEmDia(todos, jogos), true);
  assert.equal(compactoEmDia(todos, { ...jogos, magic: { n: 1, ids: "m.2.json" } }), false, "o jogo mudou");
  assert.equal(compactoEmDia(todos, { ...jogos, magic: { n: 4, ids: "m.1.json" } }), false, "faltam cartas do jogo nele");
  assert.equal(compactoEmDia(todos, { ...jogos, novo: { n: 1, ids: "n.1.json" } }), false, "jogo novo");
  assert.equal(compactoEmDia(todos, { pokemon: jogos.pokemon }), false, "jogo que saiu");
  assert.equal(compactoEmDia(null, jogos), false);
  assert.equal(compactoEmDia({ grupos: [["magic", 1], ["pokemon", 2]] }, jogos), false, "formato sem o arquivo");
});

// O job do índice é disparado pelo NOME do workflow do espelho. Renomear o
// espelho desligaria o índice sem erro nenhum: carta nova deixaria de ser
// reconhecida e ninguém saberia por quê.
test("workflow: dispara depois do espelho e usa o mesmo pacote do catálogo", () => {
  const ler = (f) => readFileSync(new URL(`../.github/workflows/${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const espelho = ler("mirror-images.yml"), indice = ler("scan-indice.yml");
  const nome = /^name: (.+)$/m.exec(espelho)[1].trim();
  assert.ok(indice.includes(`workflows: ["${nome}"]`), `o gatilho cita "${nome}"`);
  for (const t of ["path: ${{ runner.temp }}/catalogo-espelho.tar", "restore-keys: catalogo-espelho-"]) assert.ok(indice.includes(t), t);
  // Ação de terceiro sempre presa num commit, como nos outros workflows.
  for (const [, acao] of indice.matchAll(/uses: (\S+)/g)) assert.match(acao, /@[0-9a-f]{40}$/, acao);
});
