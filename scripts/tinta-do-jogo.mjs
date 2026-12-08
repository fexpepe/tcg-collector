#!/usr/bin/env node
// Tinta do jogo (--accent-ink): o tom do accent calibrado pra TEXTO.
//
// O accent de cada jogo tem dois papéis com exigências opostas — FUNDO (com o
// --on-accent por cima) e TEXTO (link, botão secundário, aba ativa, "Entrar").
// Um tom só raramente passa nos dois: o amarelo do One Piece no tema claro é
// ótimo de fundo com texto escuro, mas como texto dava 1.6:1 (auditoria de
// design, 2026-12-08). Daí cada bloco [data-game-accent] do styles.css declarar
// a sua tinta.
//
// Este script lê os blocos de jogo e as superfícies dos dois temas no próprio
// styles.css e, pra cada bloco, mede a tinta contra o bg, o panel, o
// panel-strong e o accent-soft por cima de cada um (o fundo do .secondary).
// Bloco sem tinta ganha uma SUGESTÃO: o próprio accent se ele passa; senão o
// accent no mesmo matiz (OKLCH), mais claro no escuro / mais fechado no
// claro, até passar com folga (4.6).
//
// Uso:
//   node scripts/tinta-do-jogo.mjs            tabela + sugestões
//   node scripts/tinta-do-jogo.mjs --aplica   escreve a sugestão nos blocos sem tinta
// Sai com código 1 se alguma tinta (declarada ou herdada do accent) reprovar.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

export const MINIMO = 4.5;
const FOLGA = 4.6;

const hex = (h) => { h = h.replace("#", ""); if (h.length === 3) h = [...h].map((c) => c + c).join(""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const toHex = (c) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const unlin = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const mistura = (cor, fundo, a) => cor.map((v, i) => Math.round(v * a + fundo[i] * (1 - a)));

function paraOklch(rgb) {
  const [r, g, b] = rgb.map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
}
function deOklch(L, C, H) {
  // Fora do sRGB, corta o croma até caber (o matiz fica).
  for (let c = C, i = 0; i < 80; i++, c *= 0.95) {
    const A = c * Math.cos(H), B = c * Math.sin(H);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4)) return rgb.map((v) => unlin(Math.max(0, Math.min(1, v))));
  }
  return null;
}

// Superfícies de cada tema, lidas do :root e do [data-theme="light"].
function superficies(css) {
  const bloco = (sel) => {
    const i = css.indexOf(`\n${sel} {`);
    if (i < 0) throw new Error(`bloco ${sel} não achado no styles.css`);
    return css.slice(i, css.indexOf("\n}", i));
  };
  const le = (txt, nome) => {
    const m = txt.match(new RegExp(`--${nome}:\\s*(#[0-9a-fA-F]{3,6})`));
    if (!m) throw new Error(`--${nome} não achado`);
    return hex(m[1]);
  };
  const out = {};
  for (const [tema, sel] of [["escuro", ":root"], ["claro", '[data-theme="light"]']]) {
    const b = bloco(sel);
    out[tema] = { bg: le(b, "bg"), panel: le(b, "panel"), "panel-strong": le(b, "panel-strong") };
  }
  return out;
}

// Pior contraste da tinta: puro nas três superfícies e sobre o accent-soft
// (a cor e o alfa do bloco) por cima de cada uma.
function pior(tinta, soft, sup) {
  let p = Infinity;
  for (const s of Object.values(sup)) {
    p = Math.min(p, contraste(tinta, s), contraste(tinta, mistura(soft.cor, s, soft.alfa)));
  }
  return p;
}

function sugere(accent, soft, sup, tema) {
  if (pior(accent, soft, sup) >= MINIMO) return toHex(accent);
  const [L0, C, H] = paraOklch(accent);
  const passo = tema === "escuro" ? 0.002 : -0.002;
  for (let L = L0 + passo; L > 0 && L < 1; L += passo) {
    const rgb = deOklch(L, C, H);
    if (rgb && pior(rgb, soft, sup) >= FOLGA) return toHex(rgb);
  }
  return tema === "escuro" ? "#ffffff" : "#000000";
}

// Blocos de jogo: seletor que começa num [data-game-accent="x"] (com ou sem o
// tema claro na frente), corpo com --accent. A regra-rede `[data-game-accent]`
// (sem valor) não entra.
export function analisa(css) {
  const sup = superficies(css);
  const re = /((?:\[data-theme="light"\]\s*)?\[data-game-accent="([a-z0-9-]+)"\][^{}]*)\{([^}]*)\}/g;
  const blocos = [];
  let m;
  while ((m = re.exec(css))) {
    const [, seletor, jogo, corpo] = m;
    const accent = (corpo.match(/--accent:\s*(#[0-9a-fA-F]{3,6})/) || [])[1];
    if (!accent) continue;
    const tema = seletor.includes('[data-theme="light"]') ? "claro" : "escuro";
    const ink = (corpo.match(/--accent-ink:\s*(#[0-9a-fA-F]{3,6})/) || [])[1] || null;
    const sm = corpo.match(/--accent-soft:\s*rgba\(([^)]*)\)/);
    const p = sm ? sm[1].split(",").map((v) => Number(v.trim())) : [...hex(accent), tema === "escuro" ? 0.13 : 0.1];
    const soft = { cor: p.slice(0, 3), alfa: p[3] };
    const efetiva = ink || accent;
    blocos.push({
      jogo, tema, accent, ink,
      inicio: m.index + seletor.length, fim: m.index + m[0].length,
      pior: pior(hex(efetiva), soft, sup[tema]),
      sugestao: ink ? null : sugere(hex(accent), soft, sup[tema], tema),
    });
  }
  return blocos;
}

function main() {
  const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
  const arq = join(raiz, "styles.css");
  let css = readFileSync(arq, "utf8");
  const blocos = analisa(css);
  let falhas = 0;
  console.log("jogo".padEnd(14), "tema".padEnd(7), "accent ", "tinta  ", "pior");
  for (const b of blocos) {
    const ok = b.pior >= MINIMO;
    if (!ok) falhas++;
    console.log(
      b.jogo.padEnd(14), b.tema.padEnd(7), b.accent, (b.ink || "(accent)").padEnd(8),
      b.pior.toFixed(2), ok ? "" : "  REPROVA", b.sugestao && b.sugestao !== b.accent.toLowerCase() ? `  sugestão ${b.sugestao}` : "",
    );
  }
  if (process.argv.includes("--aplica")) {
    // De trás pra frente, pra os índices não andarem.
    for (const b of [...blocos].reverse()) {
      if (b.ink || !b.sugestao) continue;
      const corpo = css.slice(b.inicio, b.fim);
      const novo = corpo.replace(/(--accent-rgb:\s*[^;]+;)/, `$1 --accent-ink: ${b.sugestao};`);
      css = css.slice(0, b.inicio) + novo + css.slice(b.fim);
    }
    writeFileSync(arq, css);
    console.log("\ntintas escritas nos blocos sem --accent-ink. Rode de novo pra conferir.");
    return;
  }
  console.log(`\n${blocos.length} blocos, ${falhas} reprovam (mínimo ${MINIMO}:1)`);
  if (falhas) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
