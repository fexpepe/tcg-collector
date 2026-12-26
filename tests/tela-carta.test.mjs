// Tela da carta (2026-10-13): o popup virou a PÁGINA da carta. Duas formas da
// mesma tela — camada por cima da grade (clique) e página no fluxo (o endereço
// /games/<jogo>/<set>/<carta>, que é o que o Google e quem recebe o link veem).
// Estes testes seguram as regras que, se quebrarem, não dão erro nenhum: só
// devolvem o set com o popup por cima, a ação cortada no celular ou as notas
// PSA em dobro.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const shared = readFileSync(new URL("../src/shared.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const detail = readFileSync(new URL("../src/detail.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

function regra(seletor, desde = 0) {
  const i = css.indexOf(seletor + " {", desde);
  assert.ok(i >= 0, `sumiu a regra ${seletor}`);
  return css.slice(i, css.indexOf("}", i));
}

test("o endereço da carta abre a carta como PÁGINA, sem o set por baixo", () => {
  // A classe sai cedo (antes do catálogo) pra o set não piscar na tela...
  assert.ok(detail.includes('document.body.classList.add("carta-pagina");'));
  // ...e é ela que esconde o resto da tela do set.
  // (desde 2026-11-10 junto do html[data-carta], que o game.js carimba antes
  // do primeiro paint: ver tests/cls-tela-set.test.mjs)
  assert.ok(css.includes("body.carta-pagina main > :not(#cardPreviewModal):not(.cs-more):not(.cs-esqueleto),\nhtml[data-carta] main > :not(#cardPreviewModal):not(.cs-more):not(.cs-esqueleto) { display: none; }"));
  // Carta que não está no set, ou catálogo que não chegou: o set volta.
  assert.ok(detail.includes("saiDaPaginaDaCarta(); // a carta do endereço não está no set: mostra o set"));
  assert.ok(detail.includes("saiDaPaginaDaCarta(); // e o erro aparece no lugar do set"));
});

test("no modo página a tela não fecha, não trava a rolagem e não empilha histórico", () => {
  assert.ok(shared.includes("const empilha = !modoPagina && gestoDeVolta()"), "voltar sai da página, não fecha a carta");
  assert.ok(shared.includes("if (!modoPagina) close(); // a página não fecha"), "Esc não apaga a página");
  const abre = shared.indexOf("    function open(cardId, variant, opts) {");
  const trava = shared.indexOf('document.body.classList.add("preview-open");', abre);
  assert.ok(abre > 0 && shared.lastIndexOf("if (!modoPagina) {", trava) > abre, "preview-open (trava a rolagem) só na camada");
});

test("celular: a fileira −/Tenho/+ fica presa no pé, com folga do gesto de home", () => {
  const ini = css.indexOf("/* TELA DA CARTA no celular");
  assert.ok(ini > 0);
  const barra = regra("  #cardPreviewModal .preview-content > .preview-actions", ini);
  assert.ok(barra.includes("order: 99;"), "última da coluna (é ela que gruda no pé)");
  assert.ok(barra.includes("position: sticky;") && barra.includes("bottom: 0;"));
  // O piso do max() vale no PWA do iOS, onde o env() vem zero (check-mobile).
  assert.ok(barra.includes("max(12px, var(--tabbar-lift, 12px))"));
});

// 2026-12-26: no app em Android 15+ o X abria com 75% embaixo da bateria. A bancada
// (mobile/bancada.mjs) mede isto num Android de verdade, mas não roda em PR que só mexe
// no styles.css. A gaveta de configurações do editor do blog tem o X no mesmo canto.
test("botão de fechar no canto de cima desconta as barras do sistema", () => {
  const x = regra("#cardPreviewModal .cs-lightbox .preview-close"), caixa = regra("\n.cs-lightbox");
  assert.ok(x.includes("top: calc(16px + env(safe-area-inset-top, 0px));"), "o X embaixo da hora e da bateria");
  assert.ok(x.includes("right: calc(16px + env(safe-area-inset-right, 0px));"), "o X embaixo dos três botões, com o celular deitado");
  for (const lado of ["top", "right", "bottom", "left"]) assert.ok(caixa.includes(`max(24px, env(safe-area-inset-${lado}, 0px))`), `a carta embaixo da barra: ${lado}`);
  // Na linha automática do grid o max-height da foto não vale: ela abre no tamanho do
  // arquivo e perde o pé em toda tela mais baixa que ela.
  assert.ok(caixa.includes("grid-template: minmax(0, 1fr) / minmax(0, 1fr);"), "a carta inteira na tela");
  assert.ok(regra("\n.bed-config").includes("padding: calc(18px + env(safe-area-inset-top, 0px)) calc(20px + env(safe-area-inset-right, 0px))"), "editor do blog");
  // O ‹ da folha: sem o flex: none a coluna espreme a barra do topo e o recuo some.
  const topo = regra("  #cardPreviewModal .cs-bar", css.indexOf("/* TELA DA CARTA no celular"));
  assert.ok(topo.includes("flex: none;") && topo.includes("padding: env(safe-area-inset-top, 0px) 8px 0;"), "o ‹ da folha embaixo da hora");
  const carta = regra("  .cs-art", css.indexOf("/* TELA DA CARTA no celular"));
  for (const altura of ["50vh", "50dvh"]) assert.ok(carta.includes(`calc((${altura} - env(safe-area-inset-top, 0px)) * 63 / 88)`), `o valor fora da primeira dobra: ${altura}`);
});

test("as notas PSA aparecem uma vez só (na seção de graduadas)", () => {
  assert.ok(!shared.includes("gradedHtml("), "a cotação não monta mais o bloco graded");
  assert.ok(shared.includes('<section class="cs-sec graded-price" data-graded-price hidden></section>'));
});

test("o ‹ › da página anda pelo set na ordem oficial; a camada, pela grade", () => {
  assert.ok(shared.includes("if (modoPagina && listaDaTela) {"));
  assert.ok(shared.includes('document.querySelectorAll(".image-open[data-preview-card-id], .tile-name[data-preview-card-id]")'));
  assert.ok(detail.includes(".sort(shared.compareCardOrder)"));
});

test("desktop: o clique leva à PÁGINA da carta; celular segue na camada", () => {
  // 2026-10-14: a folha por cima ficou estranha no desktop. Acima do corte do
  // celular o open() vai pra página — e o ‹ ›, a troca de versão/idioma e o
  // próprio modo página não podem navegar (virariam um laço de recarga).
  assert.ok(shared.includes('if (window.matchMedia("(max-width: 720px)").matches) return false;'));
  assert.ok(shared.includes("if (!(opts && (opts.pagina || opts.nav || opts.versao)) && lookupCard(cardId)"));
  assert.ok(shared.includes("/_id/${encodeURIComponent(card.id)}?setName="), "o mesmo link do compartilhar");
  // Na tela do set a troca é no próprio documento, e o voltar devolve a grade.
  assert.ok(detail.includes('history.pushState({ sleevuCarta: 1 }, "", caminho);'));
  assert.ok(detail.includes("if (!m[1]) { if (naPagina) voltaPraGrade(); return; }"));
  assert.ok(detail.includes("window.scrollTo(0, scrollDaGrade);"));
});

test("o valor em destaque é o MESMO cardValue do tile", () => {
  const i = shared.indexOf("function precoHeroiHtml() {");
  const corpo = shared.slice(i, shared.indexOf("\n    }\n", i));
  assert.ok(corpo.includes("cardValue(activeCard, v, prices)"));
});

// 2026-12-26: o ponto é um ::before e entrava na bandeira (20px, overflow: hidden): em toda
// carta sem o botão de idioma só 37% do desenho aparecia. A conta é de QUEM leva o ponto na
// linha, e não do texto da regra, pra valer também se ela for escrita de outro jeito.
function casa(seletor, linha, i) {
  const partes = seletor.trim().split(/\s*\+\s*(?![^(]*\))/), alvo = partes.pop();
  if (partes.length && (i === 0 || !casa(partes.join(" + "), linha, i - 1))) return false;
  for (const [, qual, lista] of alvo.matchAll(/:(is|not)\(([^()]*)\)/g)) {
    if (lista.split(",").some((s) => casa(s, linha, i)) !== (qual === "is")) return false;
  }
  const [tag, ...classes] = alvo.replace(/:(is|not)\([^()]*\)/g, "").split("."), [meuTag, ...minhas] = linha[i].split(".");
  return (!tag || tag === meuTag) && classes.every((c) => minhas.includes(c));
}

test("linha do set: o ponto separa set, número e ano, e não entra na bandeira nem no selo da nota", () => {
  const regras = [...css.matchAll(/^\s*\.cs-eyebrow > ([^{}\n]*)::before \{[^}]*content: "·"/gm)].map((m) => m[1]);
  assert.ok(regras.length, "sumiu o ponto da linha do set");
  const comPonto = (linha) => linha.filter((_, i) => regras.some((r) => casa(r, linha, i)));
  const inicio = ["a.preview-set-link", "span", "span.preview-year"], nota = ["span.graded-badge", "span.preview-graded-price"];
  const certo = ["span", "span.preview-year", "span.preview-graded-price"];
  assert.deepEqual(comPonto([...inicio, "button.preview-lang-btn", ...nota]), certo, "carta com o botão de idioma");
  // A mesma linha com a bandeira e a sigla soltas, como o langButtonHtml as devolve.
  assert.ok(shared.includes("return `${flag}<span>${sigla}</span>`;"));
  assert.deepEqual(comPonto([...inicio, "span.card-flag", "span", ...nota]), certo, "carta sem o botão de idioma");
  // A bandeira guarda o lugar da sigla: sem isso a linha quebra entre as duas.
  assert.ok(regra(".cs-eyebrow > .card-flag").includes("margin-right: 28px;") && regra(".cs-eyebrow > .card-flag + span").includes("margin-left: -31px;"), "a sigla sozinha na linha de baixo");
});
