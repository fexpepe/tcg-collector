// Registro de atualização dos preços (scripts/status-precos.mjs, 2026-12-25):
// o data/status-precos.json que o /admin lê em Conteúdo › Preços e o
// docs/PRECOS.md. O que se trava: a data do moderno é a do último preço que
// MUDOU (fonte caída não pode parecer em dia), a contagem do vintage, a aba do
// admin e o passo do deploy que grava os dois.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { JOGOS_URL } from "../functions/_lib/jogos.js";
import { digital, entradaDoSet, escreveMd, statusVintage, ultimaMudanca } from "../scripts/status-precos.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");
const status = JSON.parse(ler("data/status-precos.json"));

test("moderno: a data é a do último preço que mudou, não a do último build", () => {
  const d = ["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"];
  const c = { a: { p: [1, 2, 2, 2] }, b: { p: [5, 6, 6, 6] }, nova: { p: [null, null, 3, 3] } };
  assert.deepEqual(ultimaMudanca({ d, c }), { preco: "2026-12-21", mudaram: 2 }, "a fonte caiu em 22/12 e o build seguiu");
  assert.equal(ultimaMudanca({ d: ["2026-12-20"], c }), null);
  assert.equal(ultimaMudanca(null), null);
});

test("moderno sem histórico: a digital muda com o preço, não com a ordem", () => {
  const a = digital({ x: { u: 1 }, y: { u: 2 } });
  assert.equal(a, digital({ y: { u: 2 }, x: { u: 1 }, z: {} }));
  assert.notEqual(a, digital({ x: { u: 1 }, y: { u: 3 } }));
  assert.equal(digital({}), "");
});

test("vintage: cartas com preço, procuradas por dia, idade das vendas e sets", () => {
  const cards = [{ id: "a", setId: "s1", set: "Um" }, { id: "b", setId: "s1", set: "Um" }, { id: "c", setId: "s2", set: "Dois" }];
  const vendas = { a: { u: 5, nj: 1, ul: "2026-11-03", d: "2026-12-10" } };
  const dia = { a: "2026-12-10", b: "2026-12-08" };
  assert.deepEqual(statusVintage(cards, { a: { u: 5, vd: "2026-12-10" } }, vendas, (id) => dia[id]), {
    cartas: 3, comPreco: 1, umaVenda: 1,
    procuradas: { "2026-12-08": 1, "2026-12-10": 1 },
    vendas: { "2026-11-03": 1 },
    sets: [["s1", "Um", 2, 1, "2026-12-10"], ["s2", "Dois", 1, 0, ""]]
  });
});

test("vintage: o set cai na linha dele, como no endereço", () => {
  assert.equal(entradaDoSet("naruto", "nrt-s01").url, "naruto-card-game-2002");
  assert.equal(entradaDoSet("naruto", "nrt-nx-01").url, "naruto-data-carddass");
  assert.equal(entradaDoSet("onepiece", "opcd-first-stage").url, "one-piece-carddass");
});

// Jogo novo entra sozinho no build seguinte: a PR dele não precisa mexer aqui.
test("status-precos.json: cada jogo está do lado certo, com conta que fecha", () => {
  const lados = { modernos: 0, vintage: 0 };
  for (const j of JOGOS_URL) {
    const lado = j.vintage ? "vintage" : "modernos", outro = j.vintage ? "modernos" : "vintage";
    assert.ok(!status[outro][j.url], `${j.url} do lado errado`);
    const e = status[lado][j.url];
    if (!e) continue;
    lados[lado]++;
    assert.ok(e.cartas > 0 && e.comPreco >= 0 && e.comPreco <= e.cartas, `${j.url}: ${e.comPreco} de ${e.cartas}`);
  }
  assert.ok(lados.modernos >= 25 && lados.vintage >= 25, JSON.stringify(lados));
  assert.ok(status.modernos["one-piece-card-game"].cartas < 9000, "o Carddass e o Card Game de 2002 não contam no moderno");
});

test("docs/PRECOS.md: as duas tabelas são as do registro", () => {
  const md = ler("docs/PRECOS.md");
  assert.equal(escreveMd(md, status), md, "rode node scripts/status-precos.mjs");
});

test("admin: a aba Preços lê o arquivo pela rede, e as visitas são opcionais", () => {
  const admin = ler("src/admin.js");
  assert.ok(admin.includes('precos: ["jogos", "precos"]'), "a 1ª chave é o portão do painel: tem de ser consulta do banco, não o arquivo aberto");
  assert.ok(admin.includes('precos: ["jogos"],'), "sem a admin_jogos a aba pinta");
  assert.ok(admin.includes('"/data/status-precos.json?sleevu_retry=1"'), "pela rota comum do /data/ viria o arquivo de ontem");
  assert.ok(admin.includes("precos: (x) => tabPrecos(x.precos, x.jogos)"), "RENDER");
});

test("deploy.yml: o registro vem depois dos históricos e antes do snapshot, que guarda o documento", () => {
  const wf = ler(".github/workflows/deploy.yml");
  const passo = wf.indexOf("- name: Registro de atualização dos preços");
  const snap = wf.indexOf("- name: Versiona snapshot do catálogo");
  assert.ok(passo > wf.lastIndexOf("node scripts/sync-price-history.mjs"), "depois do último histórico");
  assert.ok(passo < snap, "antes do snapshot");
  assert.ok(wf.slice(passo, snap).includes("--modernos"));
  assert.ok(wf.slice(snap).includes("git add data src/shared.js docs/PRECOS.md"));
});
