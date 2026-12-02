// Grade das páginas ESTÁTICAS pelo espelho de imagens (2026-12-02).
//
// O set em inglês (/games/<jogo>/<set>-en) e o artista saem do
// scripts/prerender-catalog.mjs e pediam a URL crua do catálogo: o JPEG de
// 1000 px do TCGplayer pra um tile de 138 px (5,6 MB na primeira tela do One
// Piece no desktop, contra 0,76 MB da mesma página no app). O que se trava:
//   - a foto sai do espelho com as larguras da grade do app e a MESMA chave
//     (urlEspelho), com a origem de reserva;
//   - sem espelho, a página sai igual a antes (origem, low/high na TCGdex);
//   - a pré-conexão aposta no host da primeira carta, não na TCGdex fixa;
//   - o src/theme.js troca pra reserva uma vez quando a foto do espelho falha;
//   - o deploy grava a lista de hosts ANTES de o prerender ler.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { fotoDaGrade, fotoDaOrigem, preconexaoDaGrade, SIZES_GRADE_ESTATICA } from "../scripts/lib/img-estatica.mjs";
import { statusDoEspelho, urlEspelho } from "../scripts/lib/img-mirror.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (arq) => readFileSync(join(raiz, arq), "utf8").replace(/\r\n/g, "\n");

// O status do espelho como estava no ar em 02/12/2026 (todos completos, com a
// 450; TCGdex na geração 3, o resto na 2), passado pela mesma régua do deploy.
const ESPELHO = statusDoEspelho({
  hosts: Object.fromEntries([
    ["cards.lorcast.io", 2], ["wsrv.nl", 2], ["tcgplayer-cdn.tcgplayer.com", 2],
    ["assets.tcgdex.net", 3], ["cards.scryfall.io", 2], ["images.pokemontcg.io", 2]
  ].map(([h, g]) => [h, { completo: true, esquema: 2, geracao: g, intermediaria: true }]))
});
const SEM_ESPELHO = { hosts: [], geracoes: {}, intermediaria: [] };
const OP = "https://tcgplayer-cdn.tcgplayer.com/product/545922_in_1000x1000.jpg";
const MAGIC = "https://cards.scryfall.io/normal/front/2/5/25a06f82-ebdb-4dd6-bfe8-958018ce557c.jpg?1783910866";
const PKM = "https://assets.tcgdex.net/en/sv/sv03.5/001/high.png";

test("com o espelho, a grade pede 300/450/600 do espelho com a chave do app", () => {
  const f = fotoDaGrade(OP, ESPELHO);
  assert.equal(f.src, urlEspelho(OP, ESPELHO.hosts, 300, ESPELHO.geracoes));
  assert.equal(f.src, "https://img.sleevu.app/tcgplayer-cdn.tcgplayer.com/product/545922_in_1000x1000.jpg@300.g2.webp");
  assert.equal(f.srcset, [300, 450, 600].map((w) => `${urlEspelho(OP, ESPELHO.hosts, w, ESPELHO.geracoes)} ${w}w`).join(", "));
  // Scryfall: a query (carimbo da arte) não entra na chave, como no app.
  assert.equal(fotoDaGrade(MAGIC, ESPELHO).src, "https://img.sleevu.app/cards.scryfall.io/normal/front/2/5/25a06f82-ebdb-4dd6-bfe8-958018ce557c.jpg@300.g2.webp");
  // TCGdex na geração 3.
  assert.match(fotoDaGrade(PKM, ESPELHO).src, /\/assets\.tcgdex\.net\/en\/sv\/sv03\.5\/001\/high\.png@300\.g3\.webp$/);
});

test("a 450 só entra no srcset do host em que toda carta já a tem", () => {
  const sem450 = { ...ESPELHO, intermediaria: ESPELHO.intermediaria.filter((h) => h !== "tcgplayer-cdn.tcgplayer.com") };
  assert.deepEqual(fotoDaGrade(OP, sem450).srcset.split(", ").map((c) => c.split(" ")[1]), ["300w", "600w"]);
  assert.deepEqual(fotoDaGrade(MAGIC, sem450).srcset.split(", ").map((c) => c.split(" ")[1]), ["300w", "450w", "600w"]);
});

test("a reserva é a foto de antes do espelho", () => {
  assert.deepEqual(
    { reserva: fotoDaGrade(OP, ESPELHO).reserva, reservaSrcset: fotoDaGrade(OP, ESPELHO).reservaSrcset },
    { reserva: OP, reservaSrcset: "" }
  );
  const pkm = fotoDaGrade(PKM, ESPELHO);
  assert.equal(pkm.reserva, "https://assets.tcgdex.net/en/sv/sv03.5/001/low.webp");
  assert.equal(pkm.reservaSrcset, "https://assets.tcgdex.net/en/sv/sv03.5/001/low.webp 245w, https://assets.tcgdex.net/en/sv/sv03.5/001/high.webp 600w");
});

test("sem espelho (local, ou fora do ar no deploy) a página sai igual a antes", () => {
  assert.deepEqual(fotoDaGrade(OP, SEM_ESPELHO), { src: OP, srcset: "", reserva: "", reservaSrcset: "" });
  assert.deepEqual(fotoDaGrade(PKM, SEM_ESPELHO), { ...fotoDaOrigem(PKM), reserva: "", reservaSrcset: "" });
  assert.deepEqual(fotoDaGrade(OP, undefined), { src: OP, srcset: "", reserva: "", reservaSrcset: "" });
  // Host fora da lista (ou foto do próprio site) também fica na origem.
  const site = "https://sleevu.app/data/onepiece/set-logos/op01.png";
  assert.equal(fotoDaGrade(site, ESPELHO).src, site);
  assert.equal(fotoDaGrade(site, ESPELHO).reserva, "");
});

test("a pré-conexão aposta no host da primeira carta com foto", () => {
  assert.equal(preconexaoDaGrade([OP, PKM], ESPELHO, "https://sleevu.app"), "https://img.sleevu.app");
  assert.equal(preconexaoDaGrade([MAGIC], SEM_ESPELHO, "https://sleevu.app"), "https://cards.scryfall.io");
  assert.equal(preconexaoDaGrade(["", undefined, PKM], SEM_ESPELHO, "https://sleevu.app"), "https://assets.tcgdex.net");
  assert.equal(preconexaoDaGrade(["https://sleevu.app/data/x.png"], ESPELHO, "https://sleevu.app"), "");
  assert.equal(preconexaoDaGrade([], ESPELHO, "https://sleevu.app"), "");
});

// O Chrome pega a MENOR candidata cuja densidade (largura ÷ slot) cobre o DPR
// (medido em 2026-11-12, ver qualidade das imagens). Aqui o slot é o que o
// sizes declara; os tiles reais foram medidos no navegador em 02/12.
function escolhe(larguras, slot, dpr) {
  return larguras.find((w) => w / slot >= dpr) || larguras[larguras.length - 1];
}
function slotDoSizes(vw) {
  const m = /^\(max-width: (\d+)px\) calc\(50vw - (\d+)px\), (\d+)px$/.exec(SIZES_GRADE_ESTATICA);
  assert.ok(m, "o sizes mudou de forma: refaça a conta deste teste");
  return vw <= Number(m[1]) ? vw / 2 - Number(m[2]) : Number(m[3]);
}
test("o sizes casa com o tile medido e nunca pede foto menor que a tela", () => {
  // tela -> tile medido (px CSS)
  const TILE = { 360: 132, 390: 147, 412: 158, 430: 167, 600: 162.7, 640: 128, 700: 139.3, 768: 121.8, 1024: 141.5, 1366: 137.7 };
  for (const [vw, tile] of Object.entries(TILE)) {
    const slot = slotDoSizes(Number(vw));
    assert.ok(slot >= tile - 0.5, `${vw}px: sizes ${slot} menor que o tile ${tile}`);
    if (Number(vw) <= 471) assert.ok(slot - tile < 1, `${vw}px: até duas colunas o sizes é exato (${slot} × ${tile})`);
  }
  const L = [300, 450, 600];
  assert.equal(escolhe(L, slotDoSizes(390), 3), 450, "celular 390 px em tela 3× leva a de 450 (era a de 600)");
  assert.equal(escolhe(L, slotDoSizes(412), 2.625), 450);
  assert.equal(escolhe(L, slotDoSizes(1366), 1), 300);
  assert.equal(escolhe(L, slotDoSizes(1440), 2), 300, "notebook 2× ainda cobre com a de 300 (tile de 142)");
});

test("o prerender monta as duas grades e a pré-conexão pela regra nova", () => {
  const fonte = ler("scripts/prerender-catalog.mjs");
  assert.ok(!fonte.includes('<link rel="preconnect" href="https://assets.tcgdex.net">'), "pré-conexão fixa na TCGdex voltou");
  assert.equal((fonte.match(/\? imgDaGrade\(c, alt, prioridade\)/g) || []).length, 2, "set e artista montam a <img> pelo imgDaGrade");
  assert.ok(!/<img class="pr-card-img" src="\$\{escapeAttr\(absUrl\(/.test(fonte), "sobrou <img> de grade com a URL crua");
  assert.equal((fonte.match(/\$\{preconexaoHtml\((cards|mostra)\)\}/g) || []).length, 2, "set e artista pré-conectam pela primeira carta");
  assert.match(fonte, /readFileSync\(join\("out", "img-mirror\.json"\)/);
});

test("o deploy grava a lista do espelho ANTES do prerender ler", () => {
  const deploy = ler(".github/workflows/deploy.yml");
  const grava = deploy.indexOf("run: node scripts/apply-img-mirror.mjs");
  const le = deploy.indexOf("run: node scripts/prerender-catalog.mjs");
  assert.ok(grava > 0 && le > 0, "os dois passos estão no deploy");
  assert.ok(grava < le, "apply-img-mirror tem de rodar antes do prerender-catalog");
  assert.match(ler("scripts/apply-img-mirror.mjs"), /writeFileSync\(new URL\("out\/img-mirror\.json", RAIZ\)/);
});

// --- o socorro do src/theme.js ---------------------------------------------
function rodaTheme() {
  const ouvintes = [];
  const storage = { getItem: () => null, setItem() {}, removeItem() {} };
  const document = {
    documentElement: { getAttribute: () => null, setAttribute() {}, hasAttribute: () => false },
    currentScript: null,
    cookie: "",
    addEventListener: (tipo, fn, captura) => ouvintes.push({ tipo, fn, captura })
  };
  vm.runInNewContext(ler("src/theme.js"), {
    window: { localStorage: storage, sessionStorage: storage, matchMedia: () => ({ matches: false }) },
    document,
    navigator: { userAgent: "Mozilla/5.0 Chrome/140.0.0.0", languages: ["en-US"], language: "en-US" },
    localStorage: storage,
    location: { search: "", pathname: "/games/magic-the-gathering/bloomburrow-en", hash: "", origin: "https://sleevu.app", replace() {} },
    history: { state: null, replaceState() {} }
  });
  const erro = ouvintes.filter((o) => o.tipo === "error");
  assert.equal(erro.length, 1, "um ouvinte de erro no document");
  assert.equal(erro[0].captura, true, "na captura: erro de <img> não borbulha");
  return erro[0].fn;
}
function img(attrs) {
  const a = new Map(Object.entries(attrs));
  return {
    tagName: "IMG",
    hasAttribute: (n) => a.has(n),
    getAttribute: (n) => (a.has(n) ? a.get(n) : null),
    setAttribute: (n, v) => a.set(n, String(v)),
    removeAttribute: (n) => a.delete(n),
    attrs: a
  };
}

test("o theme.js troca a foto do espelho pela reserva, uma vez só", () => {
  const noErro = rodaTheme();
  const f = fotoDaGrade(PKM, ESPELHO);
  const el = img({ src: f.src, srcset: f.srcset, "data-reserva": f.reserva, "data-reserva-srcset": f.reservaSrcset });
  noErro({ target: el });
  assert.equal(el.attrs.get("src"), f.reserva);
  assert.equal(el.attrs.get("srcset"), f.reservaSrcset);
  assert.equal(el.attrs.has("data-reserva"), false);
  // A origem falhando também: não há segunda troca (nada de laço).
  noErro({ target: el });
  assert.equal(el.attrs.get("src"), f.reserva);

  // Reserva sem srcset (TCGplayer): o srcset do espelho SAI, senão o navegador
  // seguiria escolhendo uma candidata do espelho.
  const op = fotoDaGrade(OP, ESPELHO);
  const el2 = img({ src: op.src, srcset: op.srcset, "data-reserva": op.reserva });
  noErro({ target: el2 });
  assert.equal(el2.attrs.get("src"), OP);
  assert.equal(el2.attrs.has("srcset"), false);
});

test("o socorro não toca <img> sem data-reserva (a cadeia do app é do shared.js)", () => {
  const noErro = rodaTheme();
  const el = img({ src: "https://img.sleevu.app/x@300.webp", "data-img-fallbacks": "https://a|https://b" });
  noErro({ target: el });
  assert.equal(el.attrs.get("src"), "https://img.sleevu.app/x@300.webp");
  noErro({ target: { tagName: "SCRIPT", hasAttribute: () => true } });
  noErro({ target: null });
});
