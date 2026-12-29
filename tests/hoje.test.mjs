// "Hoje no Sleevu" (/home, 2026-12-29): a página de entrada de quem tem conta.
// Regras do arquivo do dia (scripts/lib/hoje.mjs), regras da tela (o bloco
// <regras> do src/hoje.js) e as amarrações que quebram caladas.
// Quem cai em qual home é cobrado no tests/home-abre-no-app.test.mjs.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  CORTE, passamNoCorte, ehNumerada, ehPacote, cartasDoLeque, setsDaPagina, passoDoRodizio, jogoDoDia, novidadesDaPagina
} from "../scripts/lib/hoje.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, f), "utf8").replace(/\r\n/g, "\n");
const fonte = ler("src/hoje.js");
const html = ler("home.html");

const regras = fonte.match(/\/\/ <regras>[^\n]*\n([\s\S]*?)\/\/ <\/regras>/);
assert.ok(regras, "não achei o bloco <regras> no src/hoje.js");
const H = new Function(`${regras[1]}; return { diasAte, escolheMercado, proximos, sairam, setDoBanner, variado, doAcervo, semCodigo };`)();
const HOJE = "2026-12-29";
const set = (g, d, mais) => ({ g, d, n: `${g} ${d}`, total: 100, cartas: [1, 2, 3], ...mais });
const nomes = (lista) => lista.map((s) => s.n);

// ── O arquivo do dia ────────────────────────────────────────────────────────

test("mercado: só entra o que passou do corte, da maior mudança pra menor", () => {
  const precos = {
    boa: { u: 30 }, maior: { u: 25 }, barata: { u: CORTE.preco - 0.01 }, pouco: { u: 90 }, dobro: { u: 90 },
    voltou: { u: 90 }, semanaLouca: { u: 90 }, semSemana: { u: 90 }, brasil: { u: 90, b: { md: 400 } }
  };
  const dia = { boa: 10, maior: -20, barata: 30, pouco: 3.9, dobro: 50, voltou: 12, semanaLouca: 12, semSemana: 12, brasil: 12, semPreco: 12 };
  const semana = { boa: 8, maior: -5, barata: 30, pouco: 9, dobro: 60, voltou: -2, semanaLouca: 130, brasil: 12, semPreco: 12 };
  assert.deepEqual(passamNoCorte({ dia, semana, precos }).map((x) => x.id), ["maior", "boa"]);
});

test("mercado: empate sai sempre na mesma ordem, e jogo sem arquivo não quebra", () => {
  const precos = { b: { u: 30 }, a: { u: 30 }, cara: { u: 99 } };
  const igual = { b: 10, a: 10, cara: 10 };
  assert.deepEqual(passamNoCorte({ dia: igual, semana: igual, precos }).map((x) => x.id), ["cara", "a", "b"]);
  assert.deepEqual(passamNoCorte({ dia: null, semana: null, precos: null }), []);
});

test("mercado: carta numerada de série fica de fora", () => {
  assert.ok(ehNumerada({ name: "Sol Ring (Serialized)" }) && ehNumerada({ name: "X (Serial Numbered)" }));
  assert.ok(!ehNumerada({ name: "Marill" }) && !ehNumerada(null));
});

test("sets: pacote de torneio e de loja não é lançamento que se espera", () => {
  for (const n of ["MagicFest 2027", "Wizards Play Network 2027", "Judge Pack", "Pre-Release Cards", "Promotional Cards"]) assert.ok(ehPacote(n), n);
  for (const n of ["Nauctis: The Sunken Realm", "Outbreak", "Promise of Rain"]) assert.ok(!ehPacote(n), n);
});

test("sets: todos os próximos, e dos que saíram os dois mais novos de cada jogo", () => {
  const lista = [
    set("magic", "2026-12-01"), set("magic", "2026-11-01"), set("magic", "2026-10-01"),
    set("ygo", "2026-12-20", { total: 12 }), set("fab", "2027-02-12", { total: 3 }), set("digimon", "2027-01-22"), { g: "x", n: "sem data" }
  ];
  assert.deepEqual(nomes(setsDaPagina(lista, HOJE)), ["magic 2026-12-01", "magic 2026-11-01", "digimon 2027-01-22", "fab 2027-02-12"]);
});

test("leque: as mais caras com imagem, sem a mesma carta em três versões", () => {
  const c = (id, name, image = "x") => ({ id, name, image });
  const cartas = [c("1", "Zoro"), c("2", "Zoro (Parallel)"), c("3", "Nami"), c("4", "Sem foto", ""), c("5", "Luffy")];
  assert.deepEqual(cartasDoLeque(cartas, { 2: { u: 90 }, 4: { u: 999 }, 5: { u: 50 } }).map((x) => x.id), ["2", "5", "3"]);
  assert.deepEqual(cartasDoLeque(cartas, null).map((x) => x.id), ["1", "3", "5"], "sem preço, vale a ordem da lista");
});

test("acervo: um jogo por dia, sem repetir até dar a volta e sem vizinho seguido", () => {
  for (let total = 1; total <= 40; total++) {
    const lista = Array.from({ length: total }, (_, i) => i);
    const volta = lista.map((i) => jogoDoDia(lista, new Date(Date.UTC(2026, 11, 29 + i)).toISOString().slice(0, 10)));
    assert.equal(new Set(volta).size, total, `com ${total} jogos, algum ficou de fora`);
    if (total > 5) assert.ok(passoDoRodizio(total) > 1, `com ${total} jogos, sairia em ordem alfabética`);
  }
  assert.equal(jogoDoDia([], HOJE), null);
});

test("novidades: as mais novas, só com o que a página escreve", () => {
  const saida = novidadesDaPagina([
    { d: "2026-12-01", k: "game", h: { en: "a" }, pt: "texto longo", cards: ["x"] }, { d: "2026-12-05", k: "site", h: { en: "b" } }, { d: "2026-12-09" },
    { d: "2026-12-29", k: "feature", u: "/home", h: { en: "a própria página" } }
  ]);
  assert.deepEqual(saida, [{ d: "2026-12-05", k: "site", h: { en: "b" } }, { d: "2026-12-01", k: "game", h: { en: "a" }, cards: ["x"] }]);
});

// ── A tela ──────────────────────────────────────────────────────────────────

test("mercado na tela: um de cada jogo antes de repetir, no máximo dois por jogo", () => {
  const itens = [["ygo", 40], ["ygo", 39], ["ygo", 38], ["magic", 20], ["pokemon", -10]].map(([g, pct]) => ({ g, pct }));
  assert.deepEqual(H.escolheMercado(itens, "").map((x) => x.pct), [40, 39, 20, -10]);
  assert.deepEqual(H.escolheMercado(itens, "ygo").map((x) => x.pct), [40, 39, 38]);
});

test("em breve: o deck que acompanha o set não repete o lançamento, e os jogos da pessoa entram antes", () => {
  const sets = [
    set("magic", "2027-02-05", { total: 300 }), set("magic", "2027-02-06", { total: 20, n: "deck" }),
    set("fab", "2027-02-12"), set("digimon", "2027-01-22"), set("ygo", "2026-12-20")
  ];
  assert.deepEqual(nomes(H.proximos(sets, HOJE, [])), ["digimon 2027-01-22", "magic 2027-02-05", "fab 2027-02-12"]);
  assert.deepEqual(nomes(H.proximos(sets, HOJE, ["fab"], 2)), ["digimon 2027-01-22", "fab 2027-02-12"], "o dela entra, em ordem de data");
});

test("acabaram de sair: um por jogo, e o set que sai hoje já conta como saído", () => {
  const sets = [set("magic", "2026-11-13"), set("magic", "2026-10-01"), set("ygo", HOJE), set("fab", "2027-02-12")];
  assert.deepEqual(nomes(H.sairam(sets, HOJE, [])), [`ygo ${HOJE}`, "magic 2026-11-13"]);
});

test("banner grande: jogo da pessoa primeiro, nunca set sem as três cartas", () => {
  const semArte = set("digimon", "2027-01-22", { cartas: [] });
  const magic = set("magic", "2027-02-05");
  const fab = set("fab", "2027-02-12");
  const novo = set("ygo", "2026-12-20");
  const velho = set("pokemon", "2026-11-27");
  const todos = [semArte, magic, fab, novo, velho];
  assert.equal(H.setDoBanner(todos, HOJE, []), magic);
  assert.equal(H.setDoBanner(todos, HOJE, ["fab"]), fab);
  assert.equal(H.setDoBanner(todos, HOJE, ["ygo"]), novo, "saiu há menos de 14 dias");
  assert.equal(H.setDoBanner(todos, HOJE, ["pokemon"]), magic, "saiu há um mês: não é notícia");
  assert.equal(H.setDoBanner([velho], HOJE, []), velho);
  assert.equal(H.setDoBanner([semArte], HOJE, []), null);
});

test("mais vistas: até oito, no máximo duas por jogo", () => {
  const tops = Array.from({ length: 30 }, (_, i) => ({ game: `g${Math.floor(i / 5)}`, id: i }));
  assert.deepEqual(H.variado(tops).map((x) => x.id), [0, 1, 5, 6, 10, 11, 15, 16]);
});

test("acervo na tela: o do dia da pessoa, pulando o escondido, e o último quando o arquivo é velho", () => {
  const lista = [{ g: "a", dia: "2026-12-28" }, { g: "b", dia: HOJE }, { g: "c", dia: "2026-12-30" }];
  const nada = () => false;
  assert.equal(H.doAcervo(lista, HOJE, nada).g, "b");
  assert.equal(H.doAcervo(lista, HOJE, (g) => g === "b").g, "c");
  assert.equal(H.doAcervo(lista, "2027-01-15", nada).g, "c");
  assert.equal(H.doAcervo(lista, HOJE, () => true), null);
});

test("o código some da frente do nome, sem comer nome que só parece código", () => {
  assert.equal(H.semCodigo("EB06: Extra Booster East Blue"), "Extra Booster East Blue");
  assert.equal(H.semCodigo("EX-14: Malevolent VII"), "Malevolent VII");
  for (const n of ["Nauctis: The Sunken Realm", "Marvel: Darkhold Destiny", "151"]) assert.equal(H.semCodigo(n), n);
});

// ── A variação da coleção (a mesma conta no Hub e aqui) ─────────────────────

test("variação da coleção: soma os jogos e cala quando não há com o que comparar", () => {
  const corpo = ler("src/colecao-guardada.js").match(/\n  function variacaoEmDias\(agora\) \{[\s\S]*?\n  \}\n/);
  assert.ok(corpo, "não achei a variacaoEmDias");
  const dia = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  const conta = (hist, agora) => new Function("shared", `${corpo[0]}; return variacaoEmDias;`)({
    GAME_SLUGS: Object.keys(hist), valueHistory: (g) => hist[g], moneyToCurrent: (v) => v
  })(agora);
  const v = conta({ a: [{ d: dia(9), c: 80 }, { d: dia(1), c: 500 }], b: [{ d: dia(8), c: 10, b: 10 }] }, 110);
  assert.deepEqual([v.dif, Math.round(v.pct), v.dias], [10, 10, 7]);
  assert.equal(conta({ a: [] }, 100), null, "sem histórico");
  assert.equal(conta({ a: [{ d: dia(1), c: 80 }] }, 100), null, "um dia só ainda não é tendência");
  assert.equal(conta({ a: [{ d: dia(9), c: 100 }] }, 100), null, "não mudou");
  assert.match(ler("src/dashboard.js"), /variacaoEmDias\(/, "o Hub tem de usar a mesma conta");
});

// ── Amarrações ──────────────────────────────────────────────────────────────

test("o arquivo do dia sai no deploy, depois do calendário, sem segurar o site se falhar", () => {
  const deploy = ler(".github/workflows/deploy.yml");
  const passo = deploy.indexOf("node scripts/build-hoje.mjs ||");
  assert.ok(passo > 0, "o passo sumiu do deploy.yml, ou voltou a derrubar o deploy");
  for (const antes of ["scripts/build-releases.mjs", "scripts/sync-price-history.mjs", "scripts/build-market.mjs"]) {
    const onde = deploy.lastIndexOf(antes);
    assert.ok(onde > 0 && onde < passo, `${antes} tem de rodar antes`);
  }
});

test("a página pede o arquivo na rede antes da cópia guardada, que é a de ontem", () => {
  const rede = fonte.indexOf('le("data/hoje.generated.json?sleevu_retry=1"');
  assert.ok(rede > 0 && fonte.indexOf('.catch(() => le("data/hoje.generated.json"))') > rede);
});

test("o endereço do set é o da página do set, não o do jogo", () => {
  // O urlDoSet do game.js devolve /games/<jogo>: por ele o banner do lançamento
  // abria a lista de sets.
  const linha = fonte.match(/const linkDoSet = [^\n]+/)[0];
  assert.match(linha, /detailUrl\("set", s\.n,/, "o nome inteiro: sem o código a borda não acha o OP18 nem o EB06");
  assert.doesNotMatch(linha, /urlDoSet/);
});

test("a chave pública do banco é a mesma do site", () => {
  const compartilhado = ler("src/shared.js");
  for (const nome of ["SUPABASE_URL", "SUPABASE_KEY"]) {
    const valor = fonte.match(new RegExp(`const ${nome} = "([^"]+)"`))[1];
    assert.ok(compartilhado.includes(`"${valor}"`), `${nome} divergiu do shared.js`);
  }
});

test("a página carrega o que usa, na ordem, e o service worker guarda os mesmos arquivos", () => {
  const scripts = [...html.matchAll(/<script[^>]+src="([^"?]+)/g)].map((m) => m[1].replace(/^\//, ""));
  const pos = (f) => { const i = scripts.indexOf(f); assert.ok(i >= 0, `home.html não carrega ${f}`); return i; };
  assert.ok(pos("src/i18n-hoje.js") < pos("src/hoje.js") && pos("src/shared.js") < pos("src/hoje.js") && pos("src/colecao-guardada.js") < pos("src/hoje.js"));
  const sw = ler("sw.js");
  for (const f of ["home.html", "src/i18n-hoje.js", "src/hoje.js"]) assert.ok(sw.includes(`"${f}"`), `${f} fora do sw.js: a página não abre sem rede`);
});

test("a home de quem tem conta não disputa o Google com a de divulgação", () => {
  assert.match(html, /<meta name="robots" content="noindex/);
  assert.doesNotMatch(ler("robots.txt"), /Disallow: \/home/, "bloqueada no robots, o Google nem lê o noindex");
});

// 2026-12-29, no dia da estreia: o Fernando abriu a página sem ter entrado, clicou
// no Início e foi parar na landing, de onde nada levava de volta. A regra da
// primeira vez está em home-abre-no-app.test.mjs; aqui, quem usa ela.
test("os caminhos com nome de Início chegam aqui, e o logo de quem tem conta também", () => {
  assert.match(ler("404.html"), /href="home" data-i18n="notfound\.home"/);
  assert.match(ler("login.html"), /href="home" class="login-back"/);
  const compartilhado = ler("src/shared.js");
  assert.ok(compartilhado.includes('const inicio = document.documentElement.hasAttribute("data-estreia") ? "/" : "home";'));
  assert.ok(compartilhado.includes('if (brand) brand.setAttribute("href", getSession() ? "home" : "/");'));
});

test("a primeira abertura guarda a cópia do dia no cache que o service worker lê", () => {
  const dados = ler("sw.js").match(/const DATA_CACHE = "([^"]+)"/)[1];
  assert.ok(ler("src/hoje.js").includes(`caches.open("${dados}").then((c) => c.put("/data/hoje.generated.json", copia))`), "sem rede, a segunda abertura acha a página vazia");
});

test("mais vistas da semana: função do banco com limites, e a contagem antiga como reserva", () => {
  const sql = ler("supabase/migrations/20261229a_cartas_da_semana.sql");
  assert.match(sql, /security definer\nset search_path = public/);
  assert.match(sql, /revoke all on function public\.cartas_da_semana\(int, int\) from public;/);
  assert.match(sql, /limit greatest\(1, least\(coalesce\(p_limite, 60\), 200\)\)/);
  assert.match(fonte, /rpc\/cartas_da_semana/);
  assert.match(fonte, /shared\.fetchTopViewed\("", 200\)/);
});
