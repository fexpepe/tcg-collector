// Régua de raios (auditoria de design, 2026-12-09).
//
// O DESIGN.md diz que o site tem três formas: reto (0) em todo controle,
// bolso (12/14px) no que guarda conteúdo e o canto real da carta (4,8% / 3,4%)
// na arte. O styles.css tinha 178 raios fora disso (10, 8, 7, 6, 9, 4, 3, 2,
// 16, 18, 20px…), a maioria sobra de antes do passe FLAT de 2026-07: 69 já
// eram anulados por uma regra posterior de mesmo seletor (código morto) e o
// resto deixava botão, campo e menu arredondados no meio de um site reto.
//
// A régua mora no DESIGN.md (front matter, rounded.*): forma nova entra lá
// primeiro, com papel na seção Shapes, e só depois no CSS. Este teste lê a
// régua de lá e segura o styles.css nela.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const design = readFileSync(join(raiz, "DESIGN.md"), "utf8").replace(/\r\n/g, "\n");
const css = readFileSync(join(raiz, "styles.css"), "utf8")
  .replace(/\r\n/g, "\n")
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));

// Fora da régua de propósito (o mesmo que está no .impeccable/config.json e
// na seção Shapes do DESIGN.md). Primeiro seletor da regra → valor exato.
const EXCECOES = {
  ".header-profile-btn": "8px",                    // perfil no cabeçalho do celular
  ".lp-cel": "46px",                               // celular desenhado na home
  ".lp-cel-tela": "37px",
  ".lp-cel-tela::after": "2px",
  ".lore-tree ul > li:first-child::after": "8px",  // curva do conector da árvore
  ".lore-tree ul > li:last-child::before": "8px",
};

function regua() {
  const fm = design.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(fm, "DESIGN.md sem front matter");
  const bloco = fm[1].match(/\nrounded:\n([\s\S]*?)\n(?=\S)/);
  assert.ok(bloco, "DESIGN.md sem rounded no front matter");
  const valores = new Set();
  for (const [, v] of bloco[1].matchAll(/^\s+[a-z-]+:\s*"([^"]+)"/gm)) valores.add(v);
  return valores;
}

// Todas as declarações de raio (atalho e lados) com o primeiro seletor da regra.
function declaracoes() {
  const out = [];
  const pilha = [];
  let buf = "";
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "{") { pilha.push(buf.trim()); buf = ""; continue; }
    if (c === "}") {
      const sel = (pilha.pop() || "").replace(/\s+/g, " ").split(",")[0].trim();
      for (const m of buf.matchAll(/(?:^|[;\s])(border(?:-[a-z]+)*-radius)\s*:\s*([^;!]+)/g)) {
        out.push({ sel, prop: m[1], valor: m[2].trim(), linha: css.slice(0, i).split("\n").length });
      }
      buf = "";
      continue;
    }
    buf += c;
  }
  return out;
}

const valores = regua();
// Valor de uma palavra só (0, 12px, 999px…) pode compor atalho de 2–4 cantos.
const soltos = new Set([...valores].filter((v) => !/\s/.test(v)));
const naRegua = (v) => v === "inherit" || valores.has(v) || v.split(/\s+/).every((t) => soltos.has(t));
const decl = declaracoes();

test("a régua do DESIGN.md tem as três formas, cápsula e círculo", () => {
  for (const v of ["0", "12px", "14px", "4.8% / 3.4%", "999px", "50%"]) {
    assert.ok(valores.has(v), `forma ${v} sumiu do DESIGN.md`);
  }
});

test("o parser do styles.css acha as declarações", () => {
  assert.ok(decl.length > 250, `só ${decl.length} raios lidos — o parser quebrou?`);
});

test("todo raio do styles.css está na régua do DESIGN.md", () => {
  const fora = decl
    .filter((d) => EXCECOES[d.sel] !== d.valor)
    .filter((d) => !naRegua(d.valor))
    .map((d) => `linha ${d.linha}: ${d.sel} { ${d.prop}: ${d.valor} }`);
  assert.deepEqual(fora, [], "raio fora da régua: controle é 0, bolso 12/14px, arte de carta 4.8% / 3.4% (ou registre a forma nova no DESIGN.md)");
});

test("as exceções continuam existindo (senão saem da lista)", () => {
  for (const [sel, valor] of Object.entries(EXCECOES)) {
    assert.ok(decl.some((d) => d.sel === sel && d.valor === valor), `exceção ${sel} ${valor} não existe mais: tire da lista`);
  }
});
