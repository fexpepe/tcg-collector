// Calendário de lançamentos redesenhado em 2026-12-09 (src/lancamentos.js).
// O que se guarda aqui:
//  - as abas: "Em breve" de hoje pra frente (o mais perto primeiro) e "Já
//    saíram" do mais recente pro mais antigo. Era uma lista só a partir de 45
//    dias atrás, e a página "Próximos lançamentos" abria com o que já saiu;
//  - o agrupamento mês → dia → sets (a data aparece uma vez por dia);
//  - o logo de cada jogo, que o build tira do GAME_LOGO do src/app.js (o dono
//    do mapa) em vez de manter uma segunda cópia.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { logosDosJogos } from "../scripts/lib/logos-dos-jogos.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, f), "utf8").replace(/\r\n/g, "\n");
const js = ler("src/lancamentos.js");
const ini = js.indexOf("// <regras>"), fim = js.indexOf("// </regras>");
assert.ok(ini >= 0 && fim > ini, "bloco <regras> não encontrado");
const { diasEntre, separa, agrupa, logoDoCalendario } = new Function(`${js.slice(ini, fim)}\nreturn { diasEntre, separa, agrupa, logoDoCalendario };`)();

const set = (g, d, n) => ({ g, id: `${g}-${n}`, d, n });

test("dias de calendário, inclusive virando o mês e o ano", () => {
  assert.equal(diasEntre("2026-12-09", "2026-12-09"), 0);
  assert.equal(diasEntre("2026-12-09", "2026-12-11"), 2);
  assert.equal(diasEntre("2026-12-09", "2026-12-07"), -2);
  assert.equal(diasEntre("2026-12-30", "2027-01-02"), 3);
  assert.equal(diasEntre("2027-02-27", "2027-03-01"), 2);
});

test("Em breve começa hoje e vai do mais perto ao mais longe; Já saíram, do mais recente", () => {
  const sets = [
    set("magic", "2027-02-05", "a"), set("ygo", "2026-11-04", "b"), set("digimon", "2026-12-09", "c"),
    set("fab", "2026-12-08", "d"), set("onepiece", "2026-12-11", "e"), set("pokemon", "2026-11-27", "f"),
  ];
  const { breve, saiu } = separa(sets, "2026-12-09");
  assert.deepEqual(breve.map((s) => s.d), ["2026-12-09", "2026-12-11", "2027-02-05"], "o de hoje é 'em breve'");
  assert.deepEqual(saiu.map((s) => s.d), ["2026-12-08", "2026-11-27", "2026-11-04"]);
  assert.equal(sets[0].d, "2027-02-05", "não reordena a lista de quem chamou");
});

test("agrupa por mês e por dia, na ordem em que a lista vem", () => {
  const meses = agrupa([
    set("ygo", "2026-12-07", "a"), set("ygo", "2026-12-07", "b"), set("swu", "2026-12-04", "c"), set("dbs", "2026-11-27", "d"),
  ]);
  assert.deepEqual(meses.map((m) => m.mes), ["2026-12", "2026-11"]);
  assert.deepEqual(meses[0].dias.map((d) => [d.d, d.sets.length]), [["2026-12-07", 2], ["2026-12-04", 1]]);
  assert.deepEqual(agrupa([]), []);
});

test("o logo de cada jogo vem do GAME_LOGO do app.js, e todo arquivo existe", () => {
  const logos = logosDosJogos(ler("src/app.js"));
  const jogos = Object.keys(logos);
  assert.ok(jogos.length >= 40, `só ${jogos.length} jogos lidos: o formato do GAME_LOGO mudou?`);
  assert.equal(logos.pokemon, "assets/games/game_pokemon.webp");
  for (const g of jogos) assert.ok(existsSync(join(raiz, logos[g])), `${g}: ${logos[g]} não existe`);
  assert.deepEqual(logosDosJogos("sem mapa nenhum"), {});
});

test("o build publica o mapa de logos e a página não tem mais os chips de jogo", () => {
  const build = ler("scripts/build-releases.mjs");
  assert.match(build, /logosDosJogos\(/);
  assert.match(build, /JSON\.stringify\(\{[^}]*\blogos\b[^}]*\bsets\b/);
  const html = ler("lancamentos.html");
  assert.doesNotMatch(html, /id="relGames"/, "24 chips voltaram (quebravam em três linhas)");
  assert.match(html, /<select id="relGame"/);
  assert.match(html, /data-rel-tab="breve" aria-pressed="true"/, "a página abre em 'Em breve'");
});

test("logos do mapa anterior usam a URL do hub sem duplicar query nem mudar links externos", () => {
  const logo = "assets/games/game_digimon-v2.webp";
  assert.equal(logoDoCalendario(logo), logo + "?v=2");
  for (const url of [undefined, "", logo + "?v=2", logo + "?id=3", "https://outro.site/" + logo]) {
    assert.equal(logoDoCalendario(url), url);
  }
});

// Passe visual de 2026-12-23, quando a tela entrou no menu "Mais".
test("set que não saiu diz 'até agora', e o nome do jogo está escrito", () => {
  // O total de um set futuro é o que a fonte já listou, não o tamanho do set.
  assert.match(js, /aba === "breve" \? "rel\.soFar" : "rel\.cards"/);
  const i18n = ler("src/i18n.js");
  for (const forma of ["one", "other"]) {
    assert.equal(i18n.split(`"rel.soFar.${forma}"`).length - 1, 3, `rel.soFar.${forma} em pt, en e es`);
  }
  assert.match(js, /const meta = \[jogo \? "" : shared\.gameLabel\(s\.g\), cartas\]/);
});

test("os dias são filhos diretos de #relList (o ads.js insere a faixa entre eles)", () => {
  assert.match(js, /<h2 class="rel-month">/);
  assert.match(js, /<div class="rel-day/);
  assert.doesNotMatch(js, /<section/, "embrulhar o mês mudaria a conta das faixas");
});
