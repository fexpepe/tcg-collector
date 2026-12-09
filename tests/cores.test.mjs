// Régua de cores (auditoria de design, 2026-12-09).
//
// O styles.css tinha 185 cores soltas: cada tela escrevia o próprio tom (cinco
// rosas pro "quero", três verdes pro "ok", quatro laranjas pro "aviso") e o
// tema claro herdava o tom do escuro. Viraram tokens de sentido no :root, com o
// par do claro no [data-theme="light"], e o DESIGN.md (Colors > Cores de
// sentido) diz o papel de cada um.
//
// Este teste segura duas coisas:
// 1. Os tokens no CSS batem com a paleta do DESIGN.md (o detector do impeccable
//    lê a paleta de lá, então os dois não podem divergir).
// 2. As cores soltas aceitas de propósito (cor de jogo, da PSA, do Google, do
//    Magic, desenho) ficam no seletor em que foram aceitas. O ignore do
//    .impeccable/config.json vale pro VALOR no arquivo inteiro; sem este teste
//    o #15803d do swatch do HxH voltaria a pintar um "ok" qualquer sem aviso.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const design = readFileSync(join(raiz, "DESIGN.md"), "utf8").replace(/\r\n/g, "\n");
const config = JSON.parse(readFileSync(join(raiz, ".impeccable/config.json"), "utf8"));
const css = readFileSync(join(raiz, "styles.css"), "utf8")
  .replace(/\r\n/g, "\n")
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));

// Token → [nome no escuro, nome no claro] na paleta do DESIGN.md. Claro null:
// o token não muda no tema claro (fundo sólido com texto branco, ou cor que
// não é texto).
const PARES = {
  "--want": ["want-pink", "day-want"],
  "--foil": ["foil-violet", "day-foil"],
  "--first-ed": ["first-edition-yellow", "day-gold-ink"],
  "--warn": ["warn-amber", "day-warn"],
  "--info": ["info-blue", null],
  "--proxy": ["proxy-violet", "day-foil"],
  "--switch-on": ["switch-teal", "day-switch"],
  "--vintage": ["vintage-bronze", null],
  "--vintage-ink": ["vintage-ink", "day-vintage-ink"],
  "--torneio": ["tournament-peach", "day-tournament"],
  "--torneio-bg": ["tournament-peach", "day-tournament-bg"],
  "--torneio-ink": ["tournament-ink", "day-tournament-ink"],
  "--on-gold": ["on-gold", null],
  "--line-strong": ["line-strong", null],
  "--up-fill": ["up-fill", null],
  "--warn-fill": ["warn-fill", null],
  "--danger-fill": ["danger-fill", null],
  "--proxy-fill": ["proxy-fill", null],
};

// Cor solta aceita → seletores (a lista inteira da regra, normalizada) em que
// ela pode aparecer. O mesmo conjunto do .impeccable/config.json.
const EXCECOES = {
  "#c8102e": [".graded-badge"],                         // vermelho da PSA (reserva do --slab-bg)
  "#1b1c1f": [".card-back"],                            // verso de carta desenhado
  "#c2c4c8": ['[data-theme="light"] .card-back'],
  "#44464b": ['[data-theme="light"] .card-back'],
  "#3f3d96": [".sw-lorcana"],                           // swatches dos jogos (Configurações)
  "#d9a400": [".sw-onepiece"],
  "#f65400": [".sw-naruto"],
  "#15803d": [".sw-hxh"],
  "#4d5156": [".bed-serp-url", ".bed-serp-desc"],       // prévia do Google no editor do blog
  "#1a0dab": [".bed-serp-title"],
  "#35d0c0": [".dash-avatar"],                          // anel do avatar
  "#7a5cff": [".dash-avatar"],
  "#a78bfa": [".lp-main"],                              // faixa dos jogos na home
  "#facc15": [".lp-main"],
  "#38bdf8": [".lp-main"],
  "#fb923c": [".lp-main"],
  "rgba(167, 139, 250, 0.17)": [".lp-hero::before"],    // brilho do topo da home
  "rgba(250, 204, 21, 0.1)": [".lp-hero::before"],
  "#d2691e": [".deck-hit-tag.rar-mythic"],              // raridades do Magic
  "#b08d3a": [".deck-hit-tag.rar-rare"],
};

function paleta() {
  const fm = design.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(fm, "DESIGN.md sem front matter");
  const bloco = fm[1].match(/\ncolors:\n([\s\S]*?)\n(?=\S)/);
  assert.ok(bloco, "DESIGN.md sem colors no front matter");
  const cores = {};
  for (const [, k, v] of bloco[1].matchAll(/^\s+([a-z0-9-]+):\s*"([^"]+)"/gm)) cores[k] = v.toLowerCase();
  return cores;
}

// Regras de nível de topo e de dentro de @media: [{ sel, corpo, linha }].
function regras() {
  const out = [];
  const pilha = [];
  let buf = "";
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "{") { pilha.push(buf.trim()); buf = ""; continue; }
    if (c === "}") {
      const sel = (pilha.pop() || "").replace(/\s+/g, " ");
      if (!sel.startsWith("@")) out.push({ sel, corpo: buf, linha: css.slice(0, i).split("\n").length });
      buf = "";
      continue;
    }
    buf += c;
  }
  return out;
}

const todas = regras();

function tokensDo(seletor) {
  const r = todas.find((x) => x.sel === seletor);
  assert.ok(r, `bloco ${seletor} não encontrado no styles.css`);
  const t = {};
  for (const [, k, v] of r.corpo.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) t[k] = v.trim().toLowerCase();
  return t;
}

test("cada token de sentido tem o valor da paleta do DESIGN.md nos dois temas", () => {
  const p = paleta();
  const escuro = tokensDo(":root");
  const claro = tokensDo('[data-theme="light"]');
  for (const [token, [nomeEscuro, nomeClaro]] of Object.entries(PARES)) {
    assert.ok(p[nomeEscuro], `${nomeEscuro} falta na paleta do DESIGN.md`);
    assert.equal(escuro[token], p[nomeEscuro], `${token} no :root ≠ ${nomeEscuro} do DESIGN.md`);
    if (nomeClaro) {
      assert.ok(p[nomeClaro], `${nomeClaro} falta na paleta do DESIGN.md`);
      assert.equal(claro[token], p[nomeClaro], `${token} no tema claro ≠ ${nomeClaro} do DESIGN.md`);
    } else {
      assert.equal(claro[token], undefined, `${token} não tem par claro na tabela, mas o tema claro o redefine`);
    }
  }
});

// Só as do styles.css: as cores de dado do JS (regiões, séries de gráfico) e o
// scanner têm exceção própria, com escopo no arquivo delas.
test("as exceções do teste e as do .impeccable/config.json são as mesmas", () => {
  const doConfig = config.detector.ignoreValues
    .filter((v) => v.rule === "design-system-color" && (v.files || []).includes("styles.css"))
    .map((v) => v.value.toLowerCase())
    .sort();
  assert.deepEqual(doConfig, Object.keys(EXCECOES).map((v) => v.toLowerCase()).sort());
});

test("cada cor solta aceita só aparece no seletor em que foi aceita", () => {
  const fora = [];
  for (const [valor, seletores] of Object.entries(EXCECOES)) {
    const alvo = valor.toLowerCase();
    let achou = 0;
    for (const r of todas) {
      for (const decl of r.corpo.split(";")) {
        const m = decl.match(/^\s*([a-z-]+)\s*:([\s\S]*)$/i);
        if (!m) continue;
        const [, prop, v] = m;
        // Definição de variável só conta quando é degradê: o detector não
        // aponta "--x: #cor" (é a forma certa de declarar um token), mas aponta
        // degradê guardado em variável, como a --lp-faixa.
        if (prop.startsWith("--") && !/gradient\(/i.test(v)) continue;
        const re = new RegExp(alvo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + (alvo.startsWith("#") ? "(?![0-9a-f])" : ""), "i");
        if (!re.test(v)) continue;
        achou++;
        const lista = r.sel.split(",").map((s) => s.trim());
        if (!lista.some((s) => seletores.includes(s))) fora.push(`${valor} em ${r.sel} (linha ${r.linha})`);
      }
    }
    assert.ok(achou > 0, `${valor} não aparece mais: tire do EXCECOES e do .impeccable/config.json`);
  }
  assert.deepEqual(fora, [], "cor aceita fora do seu seletor: use um token (DESIGN.md, Cores de sentido)");
});
