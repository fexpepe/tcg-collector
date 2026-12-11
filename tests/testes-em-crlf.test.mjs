// Teste que recorta o fonte tem de ler sem o \r (2026-12-11).
//
// O checkout do Windows (autocrlf) traz os arquivos em CRLF, e o CI roda em LF.
// Teste que lê o fonte cru e corta a função até o "\n  }\n" não acha o fim no
// Windows: ou falha lá e só lá, ou, pior, o indexOf dá -1, o trecho vira o
// resto do arquivo inteiro e ele passa sem conferir a função certa. Em
// 11/12/2026, 7 arquivos falhavam por causa do CR e 5 passavam sem conferir, e o
// CI não via nenhum.
// O conserto é na leitura: .replace(/\r\n/g, "\n").
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// Corta por linha que é só o fecha-chave, com quebra dos dois lados, em string
// ("\n  }\n") ou em regex (/\n  \}\n/). A regra vale pro arquivo: quem corta
// assim lê tudo sem o CR, inclusive a leitura que não precisaria.
const CORTA = /\\n *\\?\}[;)]*\\n/;
// A leitura inteira, até o ponto e vírgula: o .replace pode estar na linha de baixo.
const LEITURA = /readFile(?:Sync)?\([^;]*?"utf-?8"[^;]*;/g;
const semCR = (leitura) => /\\r|fromCharCode\(13\)|JSON\.parse/.test(leitura);

const cruas = (fonte) => (CORTA.test(fonte) ? [...fonte.matchAll(LEITURA)].map((m) => m[0]).filter((l) => !semCR(l)) : []);

test("teste que corta o fonte pelo fim da função lê sem o CR do Windows", () => {
  const pasta = new URL("./", import.meta.url);
  const achados = [];
  for (const arq of readdirSync(pasta).filter((f) => f.endsWith(".test.mjs"))) {
    const fonte = readFileSync(new URL(arq, pasta), "utf8").replace(/\r\n/g, "\n").replace(/^\s*\/\/.*$/gm, "");
    for (const l of cruas(fonte)) achados.push(`${arq}: ${l}`);
  }
  assert.deepEqual(achados, [], `falta .replace(/\\r\\n/g, "\\n") na leitura:\n${achados.join("\n")}`);
});
