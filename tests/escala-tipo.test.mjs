// Escala de tipo (auditoria de design, 2026-12-08).
//
// Antes desta data o styles.css tinha 33 tamanhos de fonte diferentes, com
// 9 / 9.5 / 10 / 10.5px espalhados por selo, aba e data de set, e meios
// pixels (12.5, 13.5, 11.5) em quase 200 regras. O detector do impeccable
// apontava 605 tamanhos fora da régua do DESIGN.md. A régua virou 13 degraus
// (11 a 34px, piso de 11) e os títulos fluidos usam clamp() com as pontas na
// régua ou nos tamanhos de vitrine (40, 42, 48, 52).
//
// A régua mora no DESIGN.md (front matter, typography.*.fontSize): tamanho
// novo entra lá primeiro, com papel na seção Hierarchy, e só depois no CSS.
// Este teste lê a régua de lá e segura o styles.css nela.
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
// na seção Hierarchy do DESIGN.md). Seletor exato → valor exato.
const EXCECOES = {
  ".dash-pie-sub": "5.5px",        // texto SVG em unidades do viewBox 100×100
  ".lp-slab-label": "8px",         // ilustração do slab na home
  ".lp-slab-label span": "6.5px",
  ".adm-kit-hero h1": "52px",      // kit A4 do admin, feito pra impressão
  ".notfound-code": "64px",        // o "404" gigante
};
const PISO = 11;

function regua() {
  const fm = design.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(fm, "DESIGN.md sem front matter");
  const bloco = fm[1].match(/\ntypography:\n([\s\S]*?)\n(?=\S)/);
  assert.ok(bloco, "DESIGN.md sem typography no front matter");
  const fixos = new Set(), pontas = new Set();
  for (const [, v] of bloco[1].matchAll(/fontSize:\s*"([^"]+)"/g)) {
    if (/^\d+(\.\d+)?px$/.test(v)) fixos.add(parseFloat(v));
    else {
      const c = v.match(/^clamp\(\s*([^,]+),[^,]+,\s*([^)]+)\)$/);
      assert.ok(c, `token de tipo que o teste não entende: ${v}`);
      for (const p of [c[1], c[2]]) pontas.add(px(p.trim()));
    }
  }
  return { fixos, pontas };
}

function px(v) {
  const m = v.match(/^(\d+(?:\.\d+)?)(px|rem)$/);
  if (!m) return NaN;
  return m[2] === "rem" ? parseFloat(m[1]) * 16 : parseFloat(m[1]);
}

// Todas as declarações font-size com o primeiro seletor da regra.
function declaracoes() {
  const out = [];
  const pilha = [];
  let buf = "";
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "{") { pilha.push(buf.trim()); buf = ""; continue; }
    if (c === "}") {
      const sel = (pilha.pop() || "").replace(/\s+/g, " ").split(",")[0].trim();
      for (const m of buf.matchAll(/(?:^|[;\s])font-size\s*:\s*([^;!]+)/g)) {
        out.push({ sel, valor: m[1].trim(), linha: css.slice(0, i).split("\n").length });
      }
      buf = "";
      continue;
    }
    buf += c;
  }
  return out;
}

const { fixos, pontas } = regua();
const decl = declaracoes();

test("a régua do DESIGN.md tem o piso de 11px e os 13 degraus", () => {
  assert.equal(Math.min(...fixos), PISO);
  for (const d of [11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 28, 34]) {
    assert.ok(fixos.has(d), `degrau ${d}px sumiu do DESIGN.md`);
  }
});

test("o parser do styles.css acha as declarações", () => {
  assert.ok(decl.length > 1000, `só ${decl.length} font-size lidos — o parser quebrou?`);
});

test("todo font-size fixo do styles.css está num degrau da régua", () => {
  const fora = decl
    .filter((d) => /^\d+(\.\d+)?(px|rem)$/.test(d.valor))
    .filter((d) => EXCECOES[d.sel] !== d.valor)
    .filter((d) => !fixos.has(px(d.valor)))
    .map((d) => `linha ${d.linha}: ${d.sel} { font-size: ${d.valor} }`);
  assert.deepEqual(fora, [], "tamanho fora da régua: use um degrau do DESIGN.md (ou registre o novo lá)");
});

test("as pontas de todo clamp() estão na régua ou nos tamanhos de vitrine", () => {
  const validas = new Set([...fixos, ...pontas]);
  const fora = [];
  for (const d of decl.filter((d) => d.valor.startsWith("clamp("))) {
    const c = d.valor.match(/^clamp\(\s*([^,]+),[^,]+,\s*([^)]+)\)$/);
    if (!c) { fora.push(`linha ${d.linha}: ${d.sel} — clamp que o teste não entende`); continue; }
    for (const p of [c[1].trim(), c[2].trim()]) {
      if (!validas.has(px(p))) fora.push(`linha ${d.linha}: ${d.sel} — ponta ${p}`);
    }
  }
  assert.deepEqual(fora, []);
});

test("nada abaixo do piso de 11px fora das exceções", () => {
  const miudos = decl
    .filter((d) => px(d.valor) < PISO && EXCECOES[d.sel] !== d.valor)
    .map((d) => `linha ${d.linha}: ${d.sel} { font-size: ${d.valor} }`);
  assert.deepEqual(miudos, []);
});

test("as exceções continuam existindo (senão saem da lista)", () => {
  for (const [sel, valor] of Object.entries(EXCECOES)) {
    assert.ok(decl.some((d) => d.sel === sel && d.valor === valor), `exceção ${sel} ${valor} não existe mais: tire da lista`);
  }
});
