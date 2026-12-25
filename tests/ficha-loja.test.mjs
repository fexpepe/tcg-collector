// A ficha das lojas (mobile/loja/): o Play Console recusa texto ou imagem fora
// do tamanho, e a regra de metadados barra emoji e preço no nome e na curta.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const LOJA = join(dirname(fileURLToPath(import.meta.url)), "..", "mobile", "loja");
const md = readFileSync(join(LOJA, "README.md"), "utf8").replace(/\r\n/g, "\n");
const textos = Object.fromEntries([...md.matchAll(/```text (pt|en|es) (nome|curta|completa|notas)\n([\s\S]*?)\n```/g)].map((m) => [`${m[1]} ${m[2]}`, m[3]]));
const IDIOMAS = ["pt", "en", "es"], LIMITE = { nome: 30, curta: 80, completa: 4000, notas: 500 };

test("textos da ficha: os três idiomas, dentro do limite e sem o que a loja barra", () => {
  for (const lg of IDIOMAS) for (const [campo, max] of Object.entries(LIMITE)) {
    const x = textos[`${lg} ${campo}`];
    assert.ok(x, `${lg}: falta ${campo}`);
    assert.ok([...x].length <= max, `${lg} ${campo}: ${[...x].length} de ${max}`);
    assert.doesNotMatch(x, /\p{Extended_Pictographic}/u, `${lg} ${campo}: emoji`);
    if (campo === "nome" || campo === "curta") {
      assert.doesNotMatch(x, /\n|gr[áa]tis|\bfree\b|#1|melhor|\bbest\b|mejor|!/i, `${lg} ${campo}`);
      assert.doesNotMatch(x, /\b\p{Lu}{3,}\b/u, `${lg} ${campo}: maiúsculas`);
    }
  }
});

// PNG: largura, altura e tipo de cor no cabeçalho. JPEG: no bloco SOF.
function mede(arq) {
  const b = readFileSync(join(LOJA, "imagens", arq));
  if (b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), alfa: b[25] === 6, kb: b.length / 1024 };
  for (let i = 2; i < b.length;) {
    const marca = b[i + 1];
    if (marca >= 0xc0 && marca <= 0xc3) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7), alfa: false, kb: b.length / 1024 };
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error(`${arq}: não achei o tamanho`);
}

test("imagens da ficha: tamanho, transparência e quantidade que o Google pede", () => {
  const icone = mede("icone-512.png");
  assert.deepEqual([icone.w, icone.h, icone.alfa], [512, 512, true]);
  assert.ok(icone.kb <= 1024);
  const arquivos = readdirSync(join(LOJA, "imagens"));
  for (const lg of IDIOMAS) {
    const d = mede(`${lg}-destaque.png`);
    assert.deepEqual([d.w, d.h, d.alfa], [1024, 500, false], `${lg}: recurso gráfico`);
    const telas = arquivos.filter((a) => new RegExp(`^${lg}-\\d-`).test(a));
    assert.ok(telas.length >= 4 && telas.length <= 8, `${lg}: ${telas.length} telas`);
    for (const a of telas) { const t = mede(a); assert.deepEqual([t.w, t.h], [1080, 1920], a); assert.ok(t.kb < 8192, a); }
  }
});
