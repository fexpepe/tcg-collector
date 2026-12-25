// A tela do scanner (src/scan.js): o que o Galaxy S10 mostrou em 2026-12-25.
//   - o botão da lista dizia "R$ 0" com R$ 0,45 lidos;
//   - o cartão do resultado cobria a dica embaixo da moldura;
//   - o leitor de tela anunciava "Não foi possível abrir a mídia." com a câmera boa;
//   - no tema claro, "+ Coleção" e o contador da lista sumiam no fundo escuro.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { analisa, contraste, MINIMO } from "../scripts/tinta-do-jogo.mjs";

const le = (arq) => readFileSync(new URL("../" + arq, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const scanSrc = le("src/scan.js"), css = le("styles.css");
const estilo = /const ESTILO = `([\s\S]*?)`;/.exec(scanSrc)[1];

const sandbox = { console, document: { querySelector: () => null, getElementById: () => null }, location: { origin: "https://sleevu.app" } };
sandbox.window = sandbox;
sandbox.TCGShared = { t: (k) => k, escapeHtml: String, escapeAttribute: String };
vm.createContext(sandbox);
vm.runInContext(scanSrc, sandbox);
const { casasDoTotal, medidaDaGuia, topoDaDica, coresDoEscuro, CORES_DO_JOGO } = sandbox.TCGScan;

// O corpo de uma regra do scanner, pelo seletor exato.
const regra = (sel) => {
  const m = new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`).exec(estilo);
  assert.ok(m, `sem a regra ${sel}`);
  return m[1];
};
const px = (corpo, prop) => Number(new RegExp(`(?:^|[;\\s])${prop}: (\\d+)px`).exec(corpo)[1]);

// ── 1. O total no botão da lista ────────────────────────────────────────────
test("o total pequeno sai com centavos, e nunca vira zero", () => {
  const mostra = (v) => v.toLocaleString("pt-BR", { minimumFractionDigits: casasDoTotal(v), maximumFractionDigits: casasDoTotal(v) });
  const casos = [[0.45, "0,45"], [0.05, "0,05"], [1, "1,00"], [9.99, "9,99"], [9.994, "9,99"], [9.996, "10"], [10, "10"], [12.4, "12"], [1234.5, "1.235"]];
  for (const [v, texto] of casos) assert.equal(mostra(v), texto, String(v));
  assert.match(scanSrc, /"\[data-scan-lote-t\]"\)\.textContent = total \? fmtPreco\(total, casasDoTotal\(total\.value\)\)/);
});

test("o botão da lista não passa da coluna dele: o que não couber desce e fica cortado", () => {
  const b = regra(".scan-lote"), linha = px(b, "height") - 2; // menos a borda
  assert.match(b, /max-width: 100%/);
  assert.match(b, /flex-wrap: wrap/);
  assert.match(b, /overflow: hidden/);
  // Cada parte ocupa a altura toda: com menos, uma ponta da segunda linha aparecia.
  const n = regra(".scan-lote-n"), seta = regra(".scan-lote svg");
  assert.equal(px(n, "height") + 2 * px(n, "margin"), linha);
  assert.equal(px(seta, "height") + 2 * px(seta, "margin"), linha);
  assert.equal(px(regra(".scan-lote-t"), "line-height"), linha);
});

// ── 2. A dica entre a moldura e o cartão ────────────────────────────────────
const TELAS = [];
for (const W of [320, 360, 375, 390, 412, 430, 1280]) for (const H of [560, 612, 640, 740, 800, 844, 915, 932]) for (const barra of [16, 24, 34, 48]) TELAS.push({ W, H, barra });
const CARTAO = 92;

test("a altura do cartão que a conta usa é a do CSS dele", () => {
  const v = /padding: (\d+)px/.exec(regra(".scan-res"))[1];
  const acoes = px(regra(".scan-res-add"), "height") + px(regra(".scan-res-acoes"), "gap") + px(regra(".scan-res-alt"), "height");
  assert.equal(acoes + 2 * v + 2, CARTAO);
  assert.match(scanSrc, new RegExp(`ALTURA_CARTAO = ${CARTAO}\\b`));
  assert.match(regra(".scan-res"), /bottom: calc\(var\(--scan-bot\) \+ 110px\)/);
});

test("o cartão nunca cobre a dica, de uma ou de duas linhas", () => {
  let justas = 0;
  for (const { W, H, barra } of TELAS) {
    const y = 78, chao = barra + 110, { w, h } = medidaDaGuia(W, H, y, chao), fim = y + h, cartao = H - chao - CARTAO;
    const nome = `${W}x${H}, barra de ${barra}`;
    assert.ok(Math.abs(h / w - 88 / 63) < 1e-9, `${nome}: a moldura perdeu a proporção da carta`);
    assert.ok(w <= W * 0.86 + 1e-9 && w <= 440, nome);
    for (const altura of [28, 44]) {
      const topo = topoDaDica(fim, altura, cartao);
      assert.ok(topo + altura <= cartao, `${nome}: o cartão cobre a dica de ${altura}`);
      // Só na tela baixa demais (moldura no mínimo de 200) a dica sobe pra dentro da moldura.
      if (h > 200) assert.ok(topo >= fim, `${nome}: a dica de ${altura} subiu na moldura`);
      if (h > 200 && altura === 28) assert.equal(topo, fim + 10, `${nome}: a de uma linha fica no lugar de sempre`);
    }
    if (h < w * 88 / 63 + 1e-9 && w < Math.min(W * 0.86, 440)) justas++;
  }
  assert.ok(justas > 20, "nenhuma tela em que a altura manda: o teste perdeu o alvo");
});

test("sem o cartão, a dica fica logo abaixo da moldura", () => {
  assert.equal(topoDaDica(500, 44, Infinity), 510);
  // O cartão entra e sai em vários pontos do código: quem reposiciona é o tamanho dele.
  assert.match(scanSrc, /olhoNaDica\.observe\(resCard\); olhoNaDica\.observe\(dica\);/);
  assert.match(scanSrc, /if \(olhoNaDica\) olhoNaDica\.disconnect\(\);/);
});

// ── 4. O leitor de tela ─────────────────────────────────────────────────────
test("o vídeo da câmera não existe pro leitor de tela", () => {
  assert.match(/<video[^>]*data-scan-video[^>]*>/.exec(scanSrc)[0], /aria-hidden="true"/);
});

// ── 5. A cor do jogo no scanner, que é escuro nos dois temas ────────────────
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const FUNDO = "#1d212b"; // o mais claro dos fundos do scanner (o do cartão)

test("a cor do tema escuro se lê no scanner em todos os jogos", () => {
  const jogos = analisa(css).filter((b) => b.tema === "escuro"); // um bloco pode servir a vários
  assert.ok(jogos.length >= 30 && jogos.some((b) => b.jogo === "all"), `só ${jogos.length} blocos`);
  assert.match(regra(".scan-res-alt"), new RegExp(`background: ${FUNDO}`));
  for (const b of jogos) {
    const corpo = css.slice(b.inicio, b.fim), sobre = /--on-accent:\s*(#[0-9a-f]{6})/i.exec(corpo)[1];
    assert.ok(contraste(hex(b.accent), hex(FUNDO)) >= 3, `${b.jogo}: o botão some no fundo`);
    assert.ok(contraste(hex(b.ink || b.accent), hex(FUNDO)) >= MINIMO, `${b.jogo}: o link some no fundo`);
    assert.ok(contraste(hex(sobre), hex(b.accent)) >= MINIMO, `${b.jogo}: o texto some no botão`);
  }
});

test("o scanner leva todas as cores que um jogo declara", () => {
  const vistas = new Set();
  for (const b of analisa(css)) for (const m of css.slice(b.inicio, b.fim).matchAll(/(--[a-z-]*accent[a-z-]*)\s*:/g)) vistas.add(m[1]);
  assert.deepEqual([...vistas].sort(), [...CORES_DO_JOGO].sort(), "cor nova no jogo e fora daqui ficaria com a do tema claro");
});

test("lê a cor com a página no escuro por um instante, e devolve o tema", () => {
  const ordem = [];
  let tema = "light", quebra = false;
  const raiz = {
    getAttribute: () => tema,
    removeAttribute: () => { tema = null; ordem.push("escuro"); },
    setAttribute: (_n, v) => { tema = v; ordem.push(v); }
  };
  sandbox.document.documentElement = raiz;
  sandbox.getComputedStyle = () => {
    if (quebra) throw new Error("sem estilo");
    return { getPropertyValue: (nome) => (nome === "--accent-soft" ? "" : ` ${tema || "escuro"}:${nome}`) };
  };
  const posto = {}, el = { style: { setProperty: (k, v) => { posto[k] = v; } } };
  coresDoEscuro(el);
  assert.equal(posto["--accent"], "escuro:--accent");
  assert.equal(posto["--on-accent"], "escuro:--on-accent");
  assert.ok(!("--accent-soft" in posto), "cor que a página não tem fica por conta da reserva do CSS");
  assert.deepEqual(ordem, ["escuro", "light"]);

  quebra = true;
  assert.throws(() => coresDoEscuro(el));
  assert.equal(tema, "light", "um erro no meio deixaria o site inteiro no tema errado");

  // No tema escuro não há o que trocar.
  quebra = false; tema = null; ordem.length = 0;
  coresDoEscuro(el);
  assert.deepEqual(ordem, []);
  assert.match(scanSrc, /document\.body\.appendChild\(wrap\);\n {4}coresDoEscuro\(wrap\);/);
});

test("os controles do navegador e o texto de exemplo dos campos também são os do escuro", () => {
  // No tema claro, a lista de jogos abria com texto branco sobre branco.
  assert.match(regra(".scan-modal"), /color-scheme: dark/);
  const exemplo = /color: (#[0-9a-f]{6})/.exec(regra(".scan-field input::placeholder"))[1];
  assert.ok(contraste(hex(exemplo), hex(FUNDO)) >= MINIMO);
});
