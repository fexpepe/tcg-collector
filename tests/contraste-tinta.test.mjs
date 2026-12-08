// Contraste da cor do jogo usada como TEXTO (auditoria de design, 2026-12-08).
//
// Cada bloco [data-game-accent] do styles.css declara a sua tinta
// (--accent-ink): o tom do accent que passa 4.5:1 no bg, no panel, no
// panel-strong e no accent-soft por cima de cada um (o fundo do botão
// secundário, o "Entrar" do cabeçalho). Até essa data só o Pokémon tinha, e
// 37 das 70 combinações de jogo × tema reprovavam — o One Piece claro dava
// 2.0:1 no "Entrar". Este teste segura jogo novo sem tinta (ou com tinta que
// não passa) e a volta do accent cru como cor de texto.
// Pra calcular a tinta de um jogo novo: node scripts/tinta-do-jogo.mjs
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { analisa, MINIMO } from "../scripts/tinta-do-jogo.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(raiz, "styles.css"), "utf8");

test("todo bloco de jogo declara --accent-ink", () => {
  const blocos = analisa(css);
  assert.ok(blocos.length >= 60, `só ${blocos.length} blocos de jogo lidos — o parser quebrou?`);
  const sem = blocos.filter((b) => !b.ink).map((b) => `${b.jogo}/${b.tema} (sugestão ${b.sugestao})`);
  assert.deepEqual(sem, [], "bloco sem tinta: rode node scripts/tinta-do-jogo.mjs --aplica");
});

test(`a tinta de cada jogo passa ${MINIMO}:1 em todas as superfícies dos dois temas`, () => {
  const ruins = analisa(css).filter((b) => b.pior < MINIMO).map((b) => `${b.jogo}/${b.tema} ${b.ink || b.accent} = ${b.pior.toFixed(2)}`);
  assert.deepEqual(ruins, []);
});

test("o accent cru não volta como cor de texto", () => {
  // `color: var(--accent)` só onde o fundo é o --on-accent (o par que cada
  // jogo garante). Texto sobre superfície usa a tinta.
  const permitidos = [".tile-own.added .tile-qty"];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const achados = [];
  let m;
  while ((m = re.exec(css))) {
    const [, sel, corpo] = m;
    if (!/(^|[^-])color:\s*var\(--accent\)/.test(corpo)) continue;
    const seletor = sel.replace(/\/\*[\s\S]*?\*\//g, "").trim();
    if (!permitidos.includes(seletor)) achados.push(seletor);
  }
  assert.deepEqual(achados, [], "use color: var(--accent-ink)");
});
