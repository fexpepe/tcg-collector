// As telas do /admin que falam do SITE (src/admin-site.js) e o retrato que as
// alimenta (scripts/lib/admin-catalogo.mjs). As telas rodam aqui com uma página de
// mentira: o que se confere é o texto que sai, com e sem o retrato.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { painel, graficos, lerFonte as ler } from "./lib/admin-sandbox.mjs";
import { resumoDoJogo, montaRetrato, PIORES } from "../scripts/lib/admin-catalogo.mjs";

const HOJE = new Date().toISOString().slice(0, 10);
const retrato = () => ({
  v: 1, geradoEm: new Date().toISOString(), commit: "abc", completo: true, total: { jogos: 3, cartas: 60, sets: 3, semImagem: 6, comPreco: 25 },
  jogos: [
    { jogo: "magic", linha: "", nome: "Magic <b>", url: "magic", cartas: 30, sets: 1, semImagem: 0, comPreco: 20, ultimoSet: { d: "2026-12-01", nome: "Último" }, mudou: { ate: HOJE, ultima: HOJE, conta: Array(14).fill(3) } },
    { jogo: "naruto", linha: "nrt-dc", nome: "Data Carddass", url: "ndc", vintage: true, cartas: 20, sets: 1, semImagem: 5, comPreco: 5, coletas: [["2026-12-08", 4], ["2026-12-09", 7]] },
    { jogo: "gw", linha: "", nome: "Gundam War", url: "gw", vintage: true, cartas: 10, sets: 1, semImagem: 1, comPreco: 0 }
  ],
  setsSemImagem: [{ jogo: "naruto", linha: "nrt-dc", set: "s1", nome: "Set <i>1", idioma: "ja", total: 20, falta: 5 }, { jogo: "gw", linha: "", set: "g1", nome: "G1", idioma: "ja", total: 10, falta: 1 }],
  setsSemPreco: []
});
const dia = (atras) => new Date(Date.now() - atras * 864e5).toISOString().slice(0, 10);
// O formato do data/status-precos.json (scripts/status-precos.mjs).
const status = () => ({ modernos: {}, vintage: {
  gw: { nome: "Gundam War", game: "gw", linha: "", cartas: 100, comPreco: 0, procuradas: {}, vendas: {}, sets: [["g1", "G <i>1", 100, 0, ""]] },
  ncg: { nome: "Naruto 2002", game: "naruto", linha: "", cartas: 100, comPreco: 20, procuradas: { [dia(10)]: 60, [dia(200)]: 40 }, vendas: { [dia(5)]: 12, [dia(400)]: 8 }, sets: [["s1", "Vol. 1", 60, 20, dia(10)], ["s2", "Vol. 2", 40, 0, dia(200)]] },
  wow: { nome: "WoW", game: "wow", linha: "", cartas: 100, comPreco: 90, build: dia(0), preco: dia(1), procuradas: {}, vendas: {}, sets: [] }
} });
const visitas = { jogos: [{ game: "gw", visitantes: 10 }, { game: "naruto", visitantes: 900 }, { game: "wow", visitantes: 999 }], linhas: [{ game: "naruto", linha: "", visitantes: 50 }, { game: "naruto", linha: "nrt-dc", visitantes: 850 }] };
function motor(dados) {
  const el = { innerHTML: "", addEventListener() {}, querySelector: () => null };
  const P = Object.assign(painel(), {
    dias: () => 30, svg: () => "<svg></svg>", ICONE: {}, acesso: async () => dados.acesso || "", esquece() {}, motivo: () => "sem rede",
    retrato: async () => dados.retrato, deploy: async () => dados.deploy || null, rotinas: async () => dados.rotinas || {}, arquivo: async () => dados.status || null
  });
  const window = { TCGAdminCharts: Object.assign(graficos(), { ligaDica() {} }), SleevuAdmin: P, TCGShared: { adminChamada: async (rpc) => (rpc === "admin_jogos" ? dados.jogos : dados.banco) || { st: 404 } } };
  vm.runInNewContext(ler("src/admin-site.js"), { window, document: { getElementById: () => el }, console, setTimeout, Date });
  return { el, P, tela: window.SleevuAdminTelas.site };
}

test("toda tela do site desenha, e o texto do dado sai escapado", async () => {
  const cheio = motor({
    retrato: retrato(), status: status(), jogos: { st: 200, v: visitas }, deploy: { arquivos: 17000, teto: 20000 },
    rotinas: { t: Date.now(), lista: [{ arquivo: "deploy.yml", evento: "push", nome: "Publicação", quando: "push", estado: "ok", ultima: { t: Date.now() - 6e5, ms: 2e5, url: "https://x", ok: true }, historico: [{ ok: true, t: Date.now(), url: "https://x", titulo: "Mudança <script>" }] }] },
    banco: { st: 200, v: { bytes: 250e6, cota: 5e8, tabelas: [{ nome: "public.events", linhas: 10, bytes: 1e6, indices: 1e5 }], tarefas: [{ nome: "t", agenda: "* * * * *", ativa: true, estado: "failed", recado: "erro <x>", inicio: new Date().toISOString(), ms: 100, falhas7d: 2 }], foto: { gerado_em: new Date().toISOString(), levou_ms: 200 } } }
  });
  for (const aba of cheio.P.DO_SITE) {
    await cheio.tela.abre(aba);
    assert.ok(cheio.el.innerHTML.length > 300, aba);
    assert.doesNotMatch(cheio.el.innerHTML, /undefined|NaN|\[object|não conseguiu desenhar|<b>"|<script|<i>1|erro <x>|Infinity/, aba);
  }
  await cheio.tela.abre("precos");
  assert.match(cheio.el.innerHTML, /Magic &lt;b&gt;/);
});

test("sem retrato, sem GitHub e sem a migração, a tela diz o que falta em vez de quebrar", async () => {
  const vazio = motor({ retrato: null, rotinas: { erro: "o GitHub respondeu 500" } });
  for (const aba of ["catalogo", "semimagem", "precos", "sempreco"]) {
    await vazio.tela.abre(aba);
    assert.match(vazio.el.innerHTML, /retrato do catálogo não veio/, aba);
  }
  await vazio.tela.abre("coletas");
  assert.match(vazio.el.innerHTML, /status-precos\.json[\s\S]*Nenhuma coleta registrada/);
  await vazio.tela.abre("rotinas");
  assert.match(vazio.el.innerHTML, /o GitHub respondeu 500/);
  await vazio.tela.abre("banco");
  assert.match(vazio.el.innerHTML, /20261225a_admin_painel\.sql/);
});

test("quem não é admin vê o aviso, não a tela", async () => {
  const fora = motor({ retrato: retrato(), acesso: "<p>Acesso restrito</p>" });
  await fora.tela.abre("precos");
  assert.equal(fora.el.innerHTML, "<p>Acesso restrito</p>");
});

test("fila de coleta: visitantes da linha × cartas sem procura recente; preço de API fica fora", () => {
  const { P } = motor({}), fila = (j) => Array.from(P.filaDeColeta(status(), j), (v) => [v.url, v.vis, v.falta]);
  assert.deepEqual(fila(visitas), [["ncg", 50, 40], ["gw", 10, 100], ["wow", 999, 0]], "50 × 40% ganha de 10 × 100%");
  assert.deepEqual(fila(null), [["gw", null, 100], ["ncg", null, 40], ["wow", null, 0]], "sem as visitas, pelo que falta");
});

test("a tela de coletas mostra a fila, a idade das vendas e o diário; sem visitas, avisa", async () => {
  const m = motor({ status: status(), jogos: { st: 500 } });
  await m.tela.abre("coletas");
  assert.match(m.el.innerHTML, /As visitas por jogo não vieram/);
  assert.match(m.el.innerHTML, /12 de até 1 mês, 8 de mais de 1 ano/);
  assert.match(m.el.innerHTML, /G &lt;i&gt;1/);
  const d = Array.from(m.P.diario(status(), null), (x) => [x.d, x.nome, x.cartas, Array.from(x.sets)]);
  assert.deepEqual(d, [[dia(10), "Naruto 2002", 60, ["Vol. 1"]], [dia(200), "Naruto 2002", 40, ["Vol. 2"]]]);
  assert.deepEqual(Array.from(m.P.diario(null, retrato()), (x) => [x.d, x.cartas]), [["2026-12-09", 7], ["2026-12-08", 4]], "sem o registro, a data gravada no preço");
});

// ── O retrato ───────────────────────────────────────────────────────────────
test("retrato: até os piores de cada jogo e idioma, e sem preço só em jogo que tem preço", () => {
  const sets = (jogo, n, idioma) => Array.from({ length: n }, (_, i) => ({ jogo, linha: "", set: `${jogo}${i}`, nome: `${jogo} ${i}`, idioma, total: 50, falta: i + 1 }));
  const linha = (jogo, comPreco) => ({ jogo, linha: "", nome: jogo, url: jogo, cartas: 100, sets: 1, semImagem: 1, comPreco });
  const r = montaRetrato([
    { resumo: [linha("pokemon", 50)], semImagem: [...sets("pokemon", PIORES + 5, "zh-tw"), ...sets("pokemon", 3, "en")], semPreco: sets("pokemon", 2, "en") },
    { resumo: [linha("gw", 0), { ...linha("vazio", 0), cartas: 0 }], semImagem: sets("gw", PIORES + 9, "ja"), semPreco: sets("gw", 4, "ja") }
  ], { geradoEm: "x" });
  const conta = (j, i) => r.setsSemImagem.filter((s) => s.jogo === j && s.idioma === i).length;
  assert.deepEqual([conta("pokemon", "zh-tw"), conta("pokemon", "en"), conta("gw", "ja")], [PIORES, 3, PIORES]);
  assert.ok(r.setsSemImagem.every((s, i, a) => !i || a[i - 1].falta >= s.falta), "o pior primeiro");
  assert.deepEqual(new Set(r.setsSemPreco.map((s) => s.jogo)), new Set(["pokemon"]));
  assert.deepEqual([r.total.jogos, r.total.cartas, r.total.comPreco], [2, 200, 50]);
});

test("o build escreve o retrato depois do preço, e a falha dele não segura o deploy", () => {
  const y = ler(".github/workflows/deploy.yml");
  const i = y.indexOf("node scripts/build-admin-catalogo.mjs ||");
  assert.ok(i > y.indexOf("node scripts/split-pricing.mjs") && i > y.indexOf("node scripts/build-set-trends.mjs"));
  assert.ok(y.indexOf("> data/admin-deploy.generated.json") > y.indexOf("Conta arquivos (teto de 20.000 do Pages)"));
  assert.equal(typeof resumoDoJogo, "function");
});
