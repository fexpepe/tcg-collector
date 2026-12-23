// Fotos do scanner (src/scanner-fotos.js + scripts/scanner-fotos.mjs): o banco
// de fotos reais que decide a Fase 1 do docs/PLANO-SCANNER-2.md. O que não pode
// falhar calado aqui é a RESPOSTA CERTA (foto amarrada à carta errada estraga a
// medida sem ninguém ver) e o caminho celular → ZIP → computador.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { crc32 as crcNode } from "node:zlib";
import vm from "node:vm";
import { abreZip, importa, leBanco, placar } from "../scripts/scanner-fotos.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const fonte = readFileSync(join(raiz, "src", "scanner-fotos.js"), "utf8");
// Sem o TCGShared o arquivo só publica as contas puras e para.
function carrega() {
  const cx = { TextEncoder, document: { getElementById: () => null } };
  cx.window = cx;
  vm.createContext(cx);
  vm.runInContext(fonte, cx);
  return cx.TCGScannerFotos;
}
const F = carrega();
const puro = (x) => JSON.parse(JSON.stringify(x));

const foto = (o) => Object.assign({
  carta: { id: "op-454512", game: "onepiece", nome: "Roronoa Zoro", set: "OP01", numero: "OP01-001" },
  situacao: "normal", quando: 1766400000000, origem: "camera", largura: 1774, altura: 3840, guia: [120, 300, 1500, 2095], bytes: 0
}, o);
function zipDe(fotos, estraga) {
  const enc = new TextEncoder();
  const comDado = fotos.map((f, i) => {
    const dado = Uint8Array.from({ length: 900 + i }, (_, k) => (k * 7 + i) & 255);
    return Object.assign({}, f, { bytes: dado.length, crc: F.crc32(dado), dado });
  });
  const man = puro(F.manifesto(comDado, "Teste"));
  if (estraga) estraga(man);
  const json = enc.encode(JSON.stringify(man));
  const partes = F.partesDoZip([{ nome: "fotos.json", crc: F.crc32(json), bytes: json.length, dado: json }]
    .concat(comDado.map((f) => ({ nome: F.nomeDoArquivo(f), crc: f.crc, bytes: f.bytes, dado: f.dado }))));
  return Buffer.concat(Array.from(partes).map((p) => Buffer.from(p)));
}
function comPasta(faz) {
  const d = mkdtempSync(join(tmpdir(), "sfo-"));
  try { return faz(d); } finally { rmSync(d, { recursive: true, force: true }); }
}

test("o CRC é o do ZIP (igual ao do Node)", () => {
  for (const s of ["", "a", "123456789", "carta ".repeat(500)]) {
    const b = Buffer.from(s);
    assert.equal(F.crc32(b), crcNode(b), s.slice(0, 12));
  }
});

test("a foto guarda só o que a tela mostrava, com a moldura no lugar", () => {
  // Celular em pé (390×844) e câmera 3:4: o vídeo sobra dos lados.
  const palco = { left: 0, top: 0, width: 390, height: 844 };
  const guia = { left: 27, top: 76, width: 336, height: 469 };
  const r = F.recorteVisivel(2880, 3840, palco, guia);
  assert.ok(Math.abs(r.sh - 3840) < 0.01 && r.sy === 0, "altura inteira");
  assert.ok(Math.abs(r.sw / r.sh - 390 / 844) < 1e-6, "mesma proporção da tela");
  assert.ok(Math.abs(r.sx - (2880 - r.sw) / 2) < 1e-6, "centralizado, como o object-fit: cover");
  // A moldura tem a mesma fração na foto e na tela.
  assert.ok(Math.abs(r.guia[0] / r.sw - 27 / 390) < 0.001);
  assert.ok(Math.abs(r.guia[3] / r.sh - 469 / 844) < 0.001);
  // Tela deitada (desktop): sobra em cima e embaixo, e nunca passa do vídeo.
  const d = F.recorteVisivel(1280, 960, { left: 0, top: 0, width: 1400, height: 800 }, null);
  assert.ok(d.sx === 0 && d.sy > 0 && d.sw <= 1280 && d.sh <= 960 && d.guia === null);
});

test("o roteiro anda pra condição que falta e acaba na quinta", () => {
  assert.equal(F.proximaSituacao([], "normal"), "normal");
  assert.equal(F.proximaSituacao(["normal"], "normal"), "torta");
  assert.equal(F.proximaSituacao(["normal", "torta", "reflexo"], "reflexo"), "longe", "dá a volta e pega a que pulou");
  assert.equal(F.proximaSituacao(F.SITUACOES.map((s) => s[0]), "normal"), null);
});

test("a meta conta cartas DIFERENTES, não fotos", () => {
  const r = F.resumo([foto(), foto({ situacao: "torta" }), foto({ carta: { id: "x", game: "naruto" } })]);
  const op = r.alvo.find((l) => l.game === "onepiece");
  assert.deepEqual(puro(op), { game: "onepiece", cartas: 1, fotos: 2 });
  assert.equal(r.total, 3);
  assert.deepEqual(puro(r.extras.map((l) => l.game)), ["naruto"]);
});

test("os seis jogos e as metas são os mesmos na tela e no script", () => {
  const p = placar([]);
  assert.deepEqual(p.linhas.map((l) => l.game), puro(F.ALVO_JOGOS));
  assert.equal(placar(Array.from({ length: F.ALVO_FOTOS }, () => foto())).pronto, true);
  assert.equal(placar(Array.from({ length: F.ALVO_FOTOS - 1 }, () => foto())).pronto, false);
});

test("id com barra, ponto ou acento não vira pasta no nome do arquivo", () => {
  const n = F.nomeDoArquivo(foto({ carta: { id: "../../忍-1/É.x", game: "naruto" } }));
  assert.match(n, /^[a-z0-9_-]+\/[a-z0-9_-]+\.jpg$/);
});

test("ida e volta: o ZIP da tela entra no banco com a carta certa, sem duplicar", () => comPasta((d) => {
  const fotos = [foto(), foto({ situacao: "torta", quando: 1766400001000, foil: true, sleeve: true, idioma: "ja" }),
    foto({ carta: { id: "9-43", game: "lorcana", nome: "Elsa" }, quando: 1766400002000 })];
  const zip = zipDe(fotos);
  assert.deepEqual(importa(zip, d), { novas: 3, repetidas: 0 });
  assert.deepEqual(importa(zip, d), { novas: 0, repetidas: 3 });
  const b = leBanco(d);
  assert.equal(b.length, 3);
  assert.equal(b[1].carta.id, "op-454512");
  assert.deepEqual([b[1].situacao, b[1].foil, b[1].sleeve, b[1].idioma, b[1].aparelho], ["torta", true, true, "ja", "Teste"]);
  assert.deepEqual(b[0].guia, [120, 300, 1500, 2095]);
  b.forEach((f) => assert.equal(readFileSync(join(d, f.arquivo)).length, f.bytes, f.arquivo));
}));

test("ZIP cortado, adulterado ou de outra coisa para com o motivo e não grava nada", () => comPasta((d) => {
  const zip = zipDe([foto()]);
  assert.throws(() => importa(zip.subarray(0, zip.length - 30), d), /pela metade/);
  const ruim = Buffer.from(zip);
  ruim[ruim.length - 400] ^= 255; // dentro do JPEG
  assert.throws(() => abreZip(ruim), /corromp/i);
  assert.throws(() => importa(zipDe([foto()], (m) => { m.fotos[0].arquivo = "../fora.jpg"; }), d), /inesperado/);
  assert.throws(() => importa(zipDe([foto()], (m) => { delete m.fotos[0].carta.id; }), d), /carta certa/);
  assert.throws(() => importa(zipDe([foto()], (m) => { m.versao = 9; }), d), /desconhecida/);
  assert.equal(existsSync(join(d, "banco.json")), false);
  assert.deepEqual(readdirSync(d), []);
}));

test("a tela não manda foto pra servidor nenhum", () => {
  const js = fonte.replace(/\/\/[^\n]*/g, "");
  assert.deepEqual(js.match(/fetch\([^)]*/g).map((s) => s.slice(0, 19)), ["fetch(`/api/search?"]);
  assert.ok(!/authedFetch|sendBeacon|XMLHttpRequest|FormData|method:/.test(js));
});

test("a página é interna: noindex, fora do app e só o próprio script a mais", () => {
  const html = readFileSync(join(raiz, "scanner-fotos.html"), "utf8");
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.deepEqual([...html.matchAll(/<script defer src="([^"]+)"/g)].map((m) => m[1]), ["src/i18n.js", "src/shared.js", "src/scanner-fotos.js"]);
});
