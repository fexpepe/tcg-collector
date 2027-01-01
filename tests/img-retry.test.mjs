// Imagem que não existe não vira rajada (2026-10-08). Quando a cadeia de
// fallback esgotava, o TCGImg refazia a cadeia INTEIRA até 4 vezes, com
// cache-buster: medido em produção, 15 pedidos por carta sem imagem em todo
// set recém-lançado (404 do espelho e 403 do TCGplayer), 150 pedidos falhos
// pra 10 cartas, repetidos em toda visita. Agora: cadeia que falhou em hosts
// diferentes é falta de imagem e para ali; cadeia de um host só (rate-limit)
// ganha UMA nova tentativa, só da URL original.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadShared } from "./lib/shared-sandbox.mjs";

// <img> de mentira: guarda os atributos e conta cada `src` pedido.
function imgFalso(src, cadeia) {
  const attrs = new Map([["src", src]]);
  if (cadeia.length) attrs.set("data-img-fallbacks", cadeia.join("|"));
  attrs.set("data-card-img", "");
  const pedidos = [src];
  return {
    pedidos,
    isConnected: true,
    classList: { contains: () => false },
    closest: () => null,
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    setAttribute: (k, v) => attrs.set(k, String(v)),
    removeAttribute: (k) => attrs.delete(k),
    hasAttribute: (k) => attrs.has(k),
    set src(v) { attrs.set("src", v); pedidos.push(v); },
    get src() { return attrs.get("src"); }
  };
}
// Falha cada URL até não sobrar nada pra tentar (os timers do retry rodam na hora).
function falhaTudo(sandbox, img) {
  for (let i = 0; i < 20; i++) {
    const antes = img.pedidos.length;
    sandbox.TCGImg.fallback(img);
    sandbox.__flushTimers();
    if (img.pedidos.length === antes) break;
  }
}

test("cadeia que falhou em hosts diferentes: nenhuma nova tentativa", () => {
  const sandbox = loadShared();
  const img = imgFalso("https://img.sleevu.app/op/OP18-022.webp", ["https://tcgplayer-cdn.tcgplayer.com/product/718691_in_400x400.jpg"]);
  falhaTudo(sandbox, img);
  assert.deepEqual(img.pedidos, [
    "https://img.sleevu.app/op/OP18-022.webp",
    "https://tcgplayer-cdn.tcgplayer.com/product/718691_in_400x400.jpg"
  ], "2 pedidos e acabou (eram 10: a cadeia refeita 4 vezes)");
});

test("cadeia de um host só: UMA nova tentativa, só da URL original", () => {
  const sandbox = loadShared();
  const img = imgFalso("https://assets.tcgdex.net/en/sv/sv1/1/low.webp", ["https://assets.tcgdex.net/en/sv/sv1/1/high.png"]);
  falhaTudo(sandbox, img);
  assert.deepEqual(img.pedidos, [
    "https://assets.tcgdex.net/en/sv/sv1/1/low.webp",
    "https://assets.tcgdex.net/en/sv/sv1/1/high.png",
    "https://assets.tcgdex.net/en/sv/sv1/1/low.webp?_r=1"
  ]);
});

test("imagem que carregou ou saiu da tela antes do retry não é pedida de novo", () => {
  const sandbox = loadShared();
  const img = imgFalso("https://assets.tcgdex.net/en/sv/sv1/2/low.webp", []);
  sandbox.TCGImg.fallback(img); // agenda o retry
  img.isConnected = false;
  sandbox.__flushTimers();
  assert.equal(img.pedidos.length, 1);
});

// Carta cuja imagem falhou de vez vira o verso da Sleevu (2026-11-12), igual à
// carta sem URL nenhuma — na grade (.image-open), nas impressões (.print-art)
// e, desde 27/12/2026, na tela da carta (.preview-image-stack). Antes ficava a
// caixa cinza do carregamento (ou o ícone de imagem quebrada), sem aviso.
// `minhas` são as classes da própria <img>; `irmaCarregou`, se a outra imagem da
// pilha (a miniatura por baixo da grande) já apareceu.
function comPai(img, classe, { minhas = [], irmaCarregou = false } = {}) {
  const pai = { outerHTML: null, querySelector: (s) => (s === ".is-loaded" && irmaCarregou ? {} : null) };
  img.parentNode = pai;
  img.outerHTML = null;
  img.querySelector = () => null; // <img> não tem filhos
  img.closest = (seletor) => {
    const classes = seletor.split(",").map((s) => s.trim().slice(1));
    if (classes.some((c) => minhas.includes(c))) return img;
    return classes.includes(classe) ? pai : null;
  };
  return img;
}

test("cadeia esgotada na grade: a <img> vira o verso de carta", () => {
  const sandbox = loadShared();
  const img = comPai(imgFalso("https://img.sleevu.app/op/OP18-022.webp", ["https://tcgplayer-cdn.tcgplayer.com/product/718691_in_400x400.jpg"]), "image-open");
  falhaTudo(sandbox, img);
  assert.match(String(img.outerHTML), /class="card-back"/);
  assert.match(String(img.outerHTML), /class="card-back-art"/);
});

test("cadeia de um host só: o verso só entra depois da nova tentativa", () => {
  const sandbox = loadShared();
  const img = comPai(imgFalso("https://assets.tcgdex.net/en/sv/sv1/3/low.webp", []), "print-art");
  sandbox.TCGImg.fallback(img); // agenda o retry: ainda não desistiu
  assert.equal(img.outerHTML, null);
  sandbox.__flushTimers();
  sandbox.TCGImg.fallback(img); // o retry falhou também
  assert.match(String(img.outerHTML), /class="card-back"/);
});

const SEM_FOTO = ["https://img.sleevu.app/op/OP18-023.webp", ["https://tcgplayer-cdn.tcgplayer.com/product/1_in_400x400.jpg"]];

test("tela da carta: a grande falhou e não há miniatura, a pilha inteira vira o verso", () => {
  const sandbox = loadShared();
  const img = comPai(imgFalso(...SEM_FOTO), "preview-image-stack");
  falhaTudo(sandbox, img);
  assert.match(String(img.parentNode.outerHTML), /class="card-back"/);
  assert.equal(img.outerHTML, null, "troca a pilha, não só a imagem grande");
});

test("tela da carta: com a miniatura na tela, a grande que falhou não a apaga", () => {
  const sandbox = loadShared();
  const img = comPai(imgFalso(...SEM_FOTO), "preview-image-stack", { irmaCarregou: true });
  falhaTudo(sandbox, img);
  assert.equal(img.parentNode.outerHTML, null);
  assert.equal(img.outerHTML, null);
});

test("tela da carta: a miniatura que falha espera a imagem grande", () => {
  const sandbox = loadShared();
  const img = comPai(imgFalso(...SEM_FOTO), "preview-image-stack", { minhas: ["preview-image-thumb"] });
  falhaTudo(sandbox, img);
  assert.equal(img.parentNode.outerHTML, null);
  assert.equal(img.outerHTML, null);
});

test("fora desses lugares (hover, listas) a <img> que falhou fica como está", () => {
  const sandbox = loadShared();
  const img = comPai(imgFalso(...SEM_FOTO), "hover-thumb");
  falhaTudo(sandbox, img);
  assert.equal(img.outerHTML, null);
  assert.equal(img.parentNode.outerHTML, null);
});
