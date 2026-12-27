// O contorno da bandeira do idioma aparece nos dois temas (2026-12-27).
//
// A bandeira do Japão é um círculo vermelho num campo branco. O contorno era um
// só, branco a 12%, feito pro tema escuro: no painel branco do claro ele sumia
// (1,00:1), o campo se juntava com o painel e sobrava o círculo sozinho.
//
// Cada tema tem o seu. No escuro a linha fica por fora da caixa e tem de se
// separar do fundo. No claro ela é escura e fica por DENTRO, em cima do campo
// branco: por fora, a pizza e as barras do Painel escondem o que passa da caixa
// e a bandeira saía com três lados.
// Roda com: node --test tests/bandeira-contorno.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { contraste } from "../scripts/tinta-do-jogo.mjs";

// O escuro, que sempre se leu bem, dá 1,39 na pior das três superfícies.
const MINIMO = 1.35;
const BRANCO = [255, 255, 255];

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(raiz, "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const regras = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, corpo]) => ({ sel: sel.trim(), corpo }));
const corpoDe = (sel) => regras.filter((r) => r.sel === sel).map((r) => r.corpo).join("\n");
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

function tokens(...seletores) {
  const t = {};
  for (const s of seletores) for (const [, k, v] of corpoDe(s).matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g)) t[k] = hex(v);
  return t;
}

// A cor da linha por cima de um fundo. Lê os dois formatos que as regras usam.
function linhaSobre(valor, fundo, t) {
  let cor, alfa;
  let m = /^rgba\((\d+), ?(\d+), ?(\d+), ?([\d.]+)\)$/.exec(valor);
  if (m) { cor = m.slice(1, 4).map(Number); alfa = Number(m[4]); }
  m = /^color-mix\(in srgb, var\((--[a-z0-9-]+)\) ([\d.]+)%, transparent\)$/.exec(valor);
  if (m) { cor = t[m[1]]; alfa = Number(m[2]) / 100; }
  assert.ok(cor, `contorno num formato que este teste não lê: ${valor}`);
  return cor.map((v, i) => v * alfa + fundo[i] * (1 - alfa));
}

test("tema escuro: a linha por fora se separa do fundo", () => {
  const t = tokens(":root");
  const valor = /box-shadow:\s*0 0 0 1px ([^;]+);/.exec(corpoDe(".card-flag"))?.[1].trim();
  assert.ok(valor, "a bandeira ficou sem o contorno de 1px");
  for (const nome of ["--bg", "--panel", "--panel-strong"]) {
    const c = contraste(linhaSobre(valor, t[nome], t), t[nome]);
    assert.ok(c >= MINIMO, `sobre ${nome}: ${c.toFixed(2)}:1 (mínimo ${MINIMO})`);
  }
});

test("tema claro: a linha vai por dentro e se separa do campo branco", () => {
  const t = tokens(":root", '[data-theme="light"]');
  const corpo = corpoDe('[data-theme="light"] .card-flag');
  const valor = /outline:\s*1px solid ([^;]+);/.exec(corpo)?.[1].trim();
  assert.ok(valor, "no claro a bandeira ficou sem o contorno escuro");
  assert.match(corpo, /outline-offset:\s*-1px;/, "a linha saiu da caixa: o Painel corta o lado esquerdo dela");
  const c = contraste(linhaSobre(valor, BRANCO, t), BRANCO);
  assert.ok(c >= MINIMO, `sobre o campo branco: ${c.toFixed(2)}:1 (mínimo ${MINIMO})`);
});
