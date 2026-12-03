// O HTML que o servidor entrega não afirma estado que a página não tem
// (2026-12-03, plano de SEO/GEO, F1 · SEO-010; docs/seo/AUDIT.md).
//
// Robô sem JS e leitor de página das buscas de IA leem o TEXTO do HTML, em
// geral sem CSS e muitas vezes ignorando o `hidden`. Lida assim, a página do
// Naruto Data Carddass (42 sets no índice) "dizia" que a tela não terminou de
// carregar e que nenhum set foi encontrado, e a de um set de 50 cartas, que
// havia "0 cartas nessa página" (OBS-01 a 04 do plano). Nada disso era
// verdade: eram o cartão da saída de emergência, os avisos de grade vazia e
// os contadores antes do JS. Aqui fica travado:
//   - o cartão da saída de emergência (.falha-boot) sem texto no HTML: o texto
//     vem do CSS (:empty::before), nas três línguas, igual ao src/i18n.js;
//   - com o JavaScript desligado, o cartão não acende (@media scripting: none);
//   - os avisos de "nenhum resultado" das telas do catálogo sem texto no HTML
//     (o applyTranslations os enche no navegador);
//   - os contadores da tela do set nascem "—", não 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const RAIZ = fileURLToPath(new URL("../", import.meta.url));
const ler = (f) => readFileSync(RAIZ + f, "utf8");

function mensagens() {
  const w = {};
  new Function("window", "document", "navigator", ler("src/i18n.js"))(w, {}, {});
  return w.TCG_MESSAGES;
}

const PAGINAS = readdirSync(RAIZ).filter((f) => f.endsWith(".html"));

test("nenhuma página traz o texto do cartão de falha no HTML", () => {
  const M = mensagens();
  const frases = ["pt", "en", "es"].flatMap((l) => ["boot.stuck", "boot.retry", "boot.home"].map((k) => M[l][k]));
  let comCartao = 0;
  for (const f of PAGINAS) {
    const html = ler(f);
    const cartao = /<div class="falha-boot" hidden>([\s\S]*?)<\/div>/.exec(html);
    if (!cartao) continue;
    comCartao++;
    for (const m of cartao[1].matchAll(/data-i18n="(boot\.[a-z]+)"[^>]*>([^<]*)</g)) {
      assert.equal(m[2], "", `${f}: ${m[1]} com texto no HTML`);
    }
    for (const frase of frases) assert.ok(!cartao[1].includes(frase), `${f}: "${frase}" no HTML`);
  }
  assert.ok(comCartao >= 40, `esperava o cartão em quase toda página (achei ${comCartao})`);
});

test("o texto do cartão vem do CSS, nas três línguas, igual ao i18n", () => {
  const M = mensagens();
  const css = ler("styles.css");
  const regra = (prefixo, seletor) => {
    const re = new RegExp(`(?:^|\\n)${prefixo.replace(/[[\]^"]/g, "\\$&")}\\.falha-boot ${seletor.replace(/[[\]".]/g, "\\$&")}:empty::before \\{ content: "([^"]*)"; \\}`);
    const m = re.exec(css);
    return m && m[1];
  };
  const LINGUAS = { pt: "", en: 'html[lang^="en"] ', es: 'html[lang^="es"] ' };
  for (const [l, prefixo] of Object.entries(LINGUAS)) {
    assert.equal(regra(prefixo, "p"), M[l]["boot.stuck"], `${l}: boot.stuck`);
    assert.equal(regra(prefixo, '[data-i18n="boot.retry"]'), M[l]["boot.retry"], `${l}: boot.retry`);
    assert.equal(regra(prefixo, '[data-i18n="boot.home"]'), M[l]["boot.home"], `${l}: boot.home`);
  }
});

test("sem JavaScript o cartão de falha não acende (a página está toda no HTML)", () => {
  const css = ler("styles.css");
  const bloco = /@media \(scripting: none\) \{([\s\S]*?)\n\}/.exec(css);
  assert.ok(bloco, "falta o @media (scripting: none)");
  // As duas regras que acendem o cartão, com a mesma especificidade e DEPOIS
  // delas no arquivo (a última vence no empate de !important).
  assert.match(bloco[1], /html:not\(\[data-app\]\) \.falha-boot\[hidden\],\s*html:not\(\[data-game\]\) \.falha-boot\[hidden\] \{ display: none !important; \}/);
  assert.ok(css.indexOf("@media (scripting: none)") > css.indexOf("html:not([data-game]) .falha-boot[hidden] { display: flex"));
});

test("avisos de 'nenhum resultado' das telas do catálogo sem texto no HTML", () => {
  const avisos = {
    "sets.html": ["emptyState"], "detail.html": ["emptyState"], "vintage.html": ["vtVazio", "vtMarcaVazio"],
    "explore.html": ["exploreEmpty"], "cards.html": ["emptyState"], "artists.html": ["emptyState"],
    "pokedex.html": ["emptyState"], "trainers.html": ["emptyState"]
  };
  const M = mensagens();
  for (const [f, ids] of Object.entries(avisos)) {
    const html = ler(f);
    for (const id of ids) {
      const m = new RegExp(`<p [^>]*id="${id}"[^>]*>([^<]*)</p>`).exec(html);
      assert.ok(m, `${f}: #${id} sumiu`);
      assert.match(m[0], / hidden[ >]/, `${f}: #${id} sem hidden`);
      assert.match(m[0], / data-i18n="[^"]+"/, `${f}: #${id} sem data-i18n (o navegador não teria texto pra pôr)`);
      const chave = / data-i18n="([^"]+)"/.exec(m[0])[1];
      assert.ok(M.pt[chave] || (f === "vintage.html"), `${f}: chave ${chave} sem texto em pt`);
      assert.equal(m[1], "", `${f}: #${id} com texto no HTML`);
    }
  }
});

test("contadores da tela do set nascem '—', não 0", () => {
  const html = ler("detail.html");
  for (const id of ["ownedCount", "totalCount", "completionRate"]) {
    assert.match(html, new RegExp(`<span id="${id}">—</span>`), id);
  }
  // O detail.js é quem os escreve, sempre que a grade sai.
  const js = ler("src/detail.js");
  for (const id of ["ownedCount", "totalCount", "completionRate"]) {
    assert.match(js, new RegExp(`elements\\.${id}\\.textContent = `), id);
  }
});
