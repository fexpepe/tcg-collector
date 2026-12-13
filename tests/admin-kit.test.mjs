// Kit para parceiros (/admin › Visão geral › Para parceiros), revisão de
// 2026-12-13. O kit é o PDF que sai do painel pra loja, anunciante e
// investidor; os quatro defeitos desta data saíam no papel sem aviso nenhum:
//
//   1. "O que mais se busca" vazio: o cartão lia só o search_hit, e a busca de
//      CARTA (Explorar, cartas do jogo) não mandava evento nenhum — só a
//      paleta, que conhece espécie, set e ilustrador.
//   2. O anúncio pago do Meta (desde 08/12) somado como público orgânico.
//   3. Páginas 2, 3 e 4 passando de 11 a 47 px da folha A4 (overflow hidden).
//   4. 51 logos de 21 × 11 px na capa, o do Naruto duas vezes.
//
// Aqui ficam as escolhas puras (buscasDoKit, logosDoKit, fatiaPaga) e a forma
// do resto. O encaixe na folha só se confere renderizando (PR da revisão).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");
const admin = ler("src/admin.js");
const explore = ler("src/explore.js");
const cards = ler("src/cards.js");
const shared = ler("src/shared.js");

function carrega() {
  const window = { document: { getElementById: () => null }, location: { hash: "" } };
  const sandbox = { window, document: window.document, location: window.location, history: {}, console };
  vm.runInNewContext(admin, sandbox);
  return sandbox.window.TCGAdminCharts;
}
const C = carrega();
// O vm devolve objetos de outro contexto: deepEqual compara o protótipo.
const simples = (x) => JSON.parse(JSON.stringify(x));

test("buscasDoKit: junta achou + não achou por termo e corta quem tem menos de 3 pessoas", () => {
  const dm = {
    buscas_top: [
      { q: "charizard", game: "pokemon", n: 40, pessoas: 12 },
      { q: "charizard", game: "", n: 5, pessoas: 4 },
      { q: "pikachu", game: "pokemon", n: 9, pessoas: 2 }
    ],
    buscas: [
      { q: "luffy", game: "", n: 30, pessoas: 9 },
      { q: "Charizard ", game: "pokemon", n: 3, pessoas: 3 },
      { q: "meu nome", game: "", n: 50, pessoas: 1 }
    ]
  };
  const r = simples(C.buscasDoKit(dm, 3, 14));
  assert.deepEqual(r.map((x) => x.q), ["charizard", "luffy"], "termo de 1 ou 2 pessoas não vai pro papel, por mais vezes que apareça");
  assert.equal(r[0].n, 48, "as vezes somam entre jogos e entre as duas listas");
  assert.equal(r[0].pessoas, 12, "pessoas fica com o maior recorte: somar contaria quem fez as duas buscas duas vezes");
  assert.equal(C.buscasDoKit(dm, 3, 1).length, 1, "respeita o teto de linhas");
  assert.deepEqual(simples(C.buscasDoKit({}, 3, 14)), []);
  assert.deepEqual(simples(C.buscasDoKit(null, 3, 14)), []);
});

test("buscasDoKit: o kit usa o mesmo corte de pessoas do CSV da loja", () => {
  assert.ok(admin.includes("const buscas = buscasDoKit(dm, MIN_PESSOAS_CSV, 14);"));
  assert.ok(admin.includes("const MIN_PESSOAS_CSV = 3;"));
  assert.ok(!admin.includes("(dm.buscas_top || []).slice(0, 14)"), "o cartão não lê mais só o search_hit");
  assert.ok(admin.includes('kitCard("Desejadas por jogo"'), "sem termo que passe no corte, o cartão mostra as cartas desejadas por jogo");
});

test("logosDoKit: quem tem mais público primeiro, cada arquivo uma vez, o resto vira +N", () => {
  const mapa = { pokemon: "game_pokemon.webp", naruto: "game_naruto-v2.webp", narutotc: "game_naruto-v2.webp", lorcana: "game_lorcana.webp", magic: "game_magic.webp", sem: "" };
  const r = C.logosDoKit(mapa, ["magic", "narutotc", "hub", "naruto"], 3, 6);
  assert.deepEqual(simples(r.lista), ["magic", "narutotc", "pokemon"], "ordem do público, sem slug fora do mapa e sem o mesmo logo duas vezes");
  assert.equal(r.resto, 3);
  const todos = C.logosDoKit(mapa, [], 14, 5);
  assert.deepEqual(simples(todos.lista), ["pokemon", "naruto", "lorcana", "magic"], "sem público, a ordem do mapa; jogo sem arquivo não entra");
  assert.equal(todos.resto, 1);
});

test("logosDoKit no mapa real: 13 logos + '+N jogos', nenhum arquivo repetido", () => {
  const ini = admin.indexOf("const KIT_LOGO = {");
  const bloco = admin.slice(ini + "const KIT_LOGO = ".length, admin.indexOf("};", ini) + 1);
  const mapa = vm.runInNewContext(`(${bloco})`);
  const n = Object.keys(mapa).length;
  const r = C.logosDoKit(mapa, [], 13, n);
  assert.equal(r.lista.length, 13);
  assert.equal(new Set(r.lista.map((g) => mapa[g])).size, 13, "arquivo repetido na capa");
  assert.equal(r.resto, n - 13);
  assert.ok(admin.includes("nJogos > KIT_LOGOS_CAPA ? KIT_LOGOS_CAPA - 1 : KIT_LOGOS_CAPA"), "a última casa é do +N quando há mais jogos que casas");
});

test("fatiaPaga: só fala de anúncio quando houve visita paga", () => {
  assert.equal(C.fatiaPaga(undefined), null, "sem a migração 20261208a");
  assert.equal(C.fatiaPaga(null), null, "RPC falhou");
  assert.equal(C.fatiaPaga({ canais: [{ k: "direto", a: 50 }, { k: "pago", a: 0 }] }), null);
  assert.deepEqual(simples(C.fatiaPaga({ canais: [{ k: "direto", a: 300 }, { k: "busca", a: 100 }, { k: "pago", a: 100 }] })), { pagas: 100, total: 500 });
});

test("kit: busca a admin_pago sem travar e põe o anúncio na capa e no Como chegam", () => {
  assert.ok(admin.includes('parceiros: ["dash", "retention", "stores", "demand", "growth", "engagement", "users", "anuncios", "pulso", "geo", "jogos", "pago"]'), "NEEDS");
  assert.ok(admin.includes('parceiros: ["users", "anuncios", "pulso", "geo", "jogos", "pago"]'), "OPCIONAIS");
  assert.ok(admin.includes("x.geo, x.jogos, x.pago)"), "RENDER passa o pago");
  assert.ok(admin.includes("function tabParceiros(dash, ret, st, dm, gr, eg, us, vt, pu, geo, jg, pg) {"));
  assert.ok(admin.includes("das visitas do período vieram de anúncio pago"), "a capa diz a fração paga");
  assert.ok(admin.includes('cor: x.k === "pago" ? KIT_CORES.vermelho : KIT_CORES.escuro'), "o pago tem barra própria no Como chegam");
});

test("kit: a frase do aparelho fala de páginas (a admin_dashboard conta pageviews)", () => {
  assert.ok(admin.includes("das páginas são vistas no celular"));
  assert.ok(!admin.includes("das visitas vêm do celular"));
});

test("kit: o encaixe na folha corta lista marcada e avisa o que não coube", () => {
  assert.ok(admin.includes("function encaixaKit() {"));
  assert.ok(/function ajustaKit\(\) \{[^]*?encaixaKit\(\);[^]*?\n  \}/.test(admin), "ajustaKit encaixa depois de cada pintura");
  assert.ok(/async function imprimeKit\(\) \{[^]*?encaixaKit\(\);[^]*?window\.print\(\);/.test(admin), "e de novo antes de imprimir, com as imagens já decodificadas");
  assert.ok(admin.includes('<p class="adm-kit-aviso" data-kit-aviso role="status" hidden></p>'), "o aviso mora na barra, fora do papel");
  for (const lista of ['<tbody data-kit-min="5">', '<tbody data-kit-min="3">', '<ul class="adm-kit-buscas" data-kit-min="6">'])
    assert.ok(admin.includes(lista), `lista sem marca de encaixe: ${lista}`);
  assert.ok(admin.includes('<ul class="adm-kit-barras"${min ? ` data-kit-min="${Number(min)}"` : ""}>'), "kitBarras aceita o mínimo");
});

test("busca medida no Explorar e nas cartas do jogo, com as travas da paleta", () => {
  const paleta = shared.slice(shared.indexOf("function talvezBuscaVazia(q) {"), shared.indexOf("function renderList(q) {"));
  assert.ok(paleta.includes("sleevu-busca-${achados ? \"hit\" : \"vazia\"}:${nq}"), "a chave de sessão da paleta mudou: ajuste os dois helpers");
  for (const [nome, src] of [["explore.js", explore], ["cards.js", cards]]) {
    const ini = src.indexOf("function registraBusca(");
    assert.ok(ini > 0, `${nome}: sem registraBusca`);
    const corpo = src.slice(ini, src.indexOf("}, 1500);", ini));
    assert.ok(corpo.includes("nq.length < 3 || /@|"), `${nome}: 3+ letras e nada que pareça e-mail ou telefone`);
    assert.ok(corpo.includes("const chave = (tipo) => `sleevu-busca-${tipo}:${nq}`;"), `${nome}: mesma chave da paleta`);
    assert.ok(corpo.includes('sessionStorage.getItem(chave("hit")) || sessionStorage.getItem(chave("vazia"))'), `${nome}: termo já mandado (aqui ou na paleta) não conta de novo`);
    assert.ok(corpo.includes('shared.logEvento("search_hit"') && corpo.includes('shared.logEvento("search_empty"'), `${nome}: manda os dois eventos`);
    assert.ok(src.includes('registraBusca(""); // apagou o campo'), `${nome}: campo apagado cancela o termo pendente`);
  }
  assert.ok(explore.includes("if ((options && options.list) || catalogPronto) registraBusca(q, gameFilter, base.total);"), "Explorar: só resposta de verdade (borda ou catálogo inteiro)");
  assert.ok(cards.includes("registraBusca(textoDaBusca(), tiles.length);"), "cartas do jogo: depois dos esqueletos");
});
