// Coletor de vendas como extensão do Chrome (scripts/precos-vendas/extensao/):
// o classificador de anúncios, a exportação que a CLI lê e o laço que retoma
// sozinho. O nucleo.js é script clássico (content script/service worker não
// carregam módulo sem bundler), então entra aqui por vm.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { lerExportacao } from "../scripts/lib/precos-vendas.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const EXT = join(raiz, "scripts/precos-vendas/extensao");
const ler = (p) => readFileSync(join(EXT, p), "utf8").replace(/\r\n/g, "\n");
const ctx = vm.createContext({});
vm.runInContext(ler("nucleo.js"), ctx);
const N = ctx.SLVNucleo;
const NL = String.fromCharCode(10);

// Cartas de exemplo: [chave, número, nome EN, nome JP, set, ano].
const LISTA = [
  ["C04", "C04", "Luffy", "ルフィ", "st1", 1999],
  ["C06", "C06", "Zoro", "ゾロ", "st1", 1999],
  ["S75", "S75", "Luffy Pirates", "ルフィ海賊団", "st7", 2001],
  ["S75-luffy", "S75", "Luffy", "ルフィ", "st7", 2001],
  ["C300", "C300", "Nami", "ナミ", "gb2", 2002],
  ["C400-grand-box-dx", "C400", "Sanji", "サンジ", "gbdx", 2003],
  ["C113", "C113", "", "クロ", "st3", 2000],
  // O Grand Box DX repete o C400 da Grand Line Compilation 1; o C520 é só dele.
  ["C400", "C400", "Sanji", "サンジ", "glc1", 2002],
  ["C520", "C520", "Monkey D. Luffy", "モンキー・D・ルフィ", "gbdx", 2003],
];
const col = N.criaColeta(LISTA);
const carta = (k) => col.cards.find((c) => c.k === k);
const cl = (titulo, k = "C04") => JSON.parse(JSON.stringify(col.classifica(titulo, carta(k))));

test("classificador: avulsa entra, com ou sem a marca Hyper Battle", () => {
  assert.deepEqual(cl("One Piece Hyper Battle C-04 Luffy 1999 Bandai"), { b: "r" });
  assert.deepEqual(cl("ワンピース ハイパーバトル C04 ルフィ"), { b: "r" });
  // One Piece + nome da carta já basta, sem "Hyper Battle" no título.
  assert.deepEqual(cl("ワンピース C4 ルフィ キラ"), { b: "r" });
  assert.deepEqual(cl("Carddass One Piece C.04 Luffy"), { b: "r" });
});

test("classificador: número, jogo e marca", () => {
  assert.deepEqual(cl("One Piece Hyper Battle Luffy"), { b: "x", w: "sem-numero" });
  // C040 não é C04, e H04 não é C04.
  assert.deepEqual(cl("One Piece Hyper Battle C040 Luffy"), { b: "x", w: "sem-numero" });
  assert.deepEqual(cl("One Piece Hyper Battle H04 Luffy"), { b: "x", w: "sem-numero" });
  assert.deepEqual(cl("Dragon Ball Hyper Battle C04 Goku"), { b: "x", w: "outro-jogo" });
  assert.deepEqual(cl("Carddass C04 Goku"), { b: "x", w: "sem-one-piece" });
  assert.deepEqual(cl("ワンピース C04 カード"), { b: "x", w: "sem-hyper-battle" });
  assert.deepEqual(cl("One Piece Hyper Battle C04 C06 Luffy Zoro"), { b: "x", w: "varios-numeros" });
});

test("classificador: o mesmo número em duas cartas do set só vale com o nome", () => {
  // S75 "ルフィ海賊団" × S75 "ルフィ": o nome mais longo decide.
  assert.deepEqual(cl("ハイパーバトル S75 ルフィ海賊団", "S75"), { b: "r" });
  assert.deepEqual(cl("ハイパーバトル S75 ルフィ海賊団", "S75-luffy"), { b: "x", w: "mesmo-numero" });
  assert.deepEqual(cl("ハイパーバトル S75 ルフィ", "S75-luffy"), { b: "r" });
  assert.deepEqual(cl("ワンピース ハイパーバトル S75 ルフィ", "S75"), { b: "x", w: "mesmo-numero" });
  // Sem "One Piece" e sem o nome da carta, cai antes, como anúncio de outra coisa.
  assert.deepEqual(cl("ハイパーバトル S75 ルフィ", "S75"), { b: "x", w: "sem-one-piece" });
});

test("classificador: lote, outro set, reimpressão e réplica", () => {
  assert.deepEqual(cl("One Piece Hyper Battle C04 Luffy lot"), { b: "x", w: "lote" });
  assert.deepEqual(cl("ワンピース ハイパーバトル C04 ルフィ まとめ"), { b: "x", w: "lote" });
  assert.deepEqual(cl("ワンピース ハイパーバトル C04 ルフィ 3枚"), { b: "x", w: "lote" });
  // "10-Card Set" com hífen passava como avulsa (S57 no eBay, 2026-12-04).
  assert.deepEqual(cl("One Piece Hyper Battle C04 Luffy 10-Card Set"), { b: "x", w: "lote" });
  // "1ST EVER SET" não é lote (falso positivo do piloto).
  assert.deepEqual(cl("One Piece Hyper Battle 1st ever C04 Luffy"), { b: "r" });
  assert.deepEqual(cl("One Piece Hyper Battle Treasure C04 Luffy"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("One Piece Hyper Battle 2nd C04 Luffy"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("ワンピース ハイパーバトル 第3弾 C04 ルフィ"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("One Piece Hyper Battle Grand Box C04 Luffy"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("One Piece Hyper Battle Grand Box 2 C300 Nami", "C300"), { b: "r" });
  assert.deepEqual(cl("One Piece Hyper Battle Grand Box Vol.3 C300 Nami", "C300"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("One Piece Hyper Battle Grand Box C400 Sanji", "C400-grand-box-dx"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("One Piece Hyper Battle Grand Box DX C400 Sanji", "C400-grand-box-dx"), { b: "r" });
  assert.deepEqual(cl("One Piece Hyper Battle C04 Luffy 2001"), { b: "x", w: "ano-diferente" });
  assert.deepEqual(cl("One Piece Hyper Battle C04 Luffy Proxy"), { b: "x", w: "replica" });
  assert.deepEqual(cl("ワンピース ハイパーバトル C04 ルフィ オリカ"), { b: "x", w: "replica" });
});

test("classificador: o \"DX\" no título só decide nos números que o Grand Box DX divide", () => {
  // C400 existe no DX e na Compilation 1: sem "DX", o anúncio é da original.
  assert.deepEqual(cl("One Piece Hyper Battle Compilation C400 Sanji", "C400"), { b: "r" });
  assert.deepEqual(cl("One Piece Hyper Battle Grand Box DX C400 Sanji", "C400"), { b: "x", w: "outro-set" });
  // C520 só existe no DX: o eBay quase nunca escreve "DX" e o Grand Box DX
  // inteiro ficou sem preço (0 de 65) enquanto o "DX" era exigido (2026-12-04).
  assert.deepEqual(cl("C520 Monkey D. Luffy Holo ONE PIECE Hyper Battle", "C520"), { b: "r" });
  assert.deepEqual(cl("One Piece Hyper Battle Grand Box DX C520 Luffy", "C520"), { b: "r" });
  // Mas outro set no título continua tirando a carta ("2nd" sozinho pode ser
  // a própria caixa; com "Stage" é o 2nd Stage).
  assert.deepEqual(cl("One Piece Hyper Battle 2nd Stage C520 Luffy", "C520"), { b: "x", w: "outro-set" });
});

test("classificador: graduada, danificada e erro de impressão", () => {
  assert.deepEqual(cl("One Piece Hyper Battle C04 Luffy PSA 10"), { b: "g", g: "PSA10" });
  assert.deepEqual(cl("One Piece Hyper Battle C04 Luffy BGS 9.5"), { b: "g", g: "BGS9.5" });
  assert.deepEqual(cl("One Piece Hyper Battle C04 Luffy Beckett 9"), { b: "g", g: "BGS9" });
  assert.deepEqual(cl("One Piece Hyper Battle C04 Luffy PSA graded"), { b: "x", w: "graduada-sem-nota" });
  assert.deepEqual(cl("ワンピース ハイパーバトル C04 ルフィ ジャンク"), { b: "x", w: "danificada" });
  assert.deepEqual(cl("One Piece Hyper Battle C04 Luffy damaged"), { b: "x", w: "danificada" });
  assert.deepEqual(cl("ワンピース ハイパーバトル C04 ルフィ エラー"), { b: "e" });
  assert.deepEqual(cl("One Piece Hyper Battle C04 Luffy Misprint"), { b: "e" });
});

test("classificador: carta sem nome inglês só vale pelo japonês", () => {
  // opcd-C113 tinha o nome "C113": o lista.mjs deixa o EN vazio, e o próprio
  // número não pode contar como nome.
  assert.deepEqual(cl("ワンピース C113 カード", "C113"), { b: "x", w: "sem-hyper-battle" });
  assert.deepEqual(cl("ワンピース C113 クロ", "C113"), { b: "r" });
});

test("exportação: a linha que a CLI lê, na ordem da lista", () => {
  const agora = Date.UTC(2026, 11, 4, 12);
  const dia = 864e5;
  const venda = (dias, usd, t) => [agora - dias * dia, usd, t, "id"];
  const db = {
    C06: { q: "C06", rows: [] },
    C04: {
      q: "C04",
      rows: [
        venda(30, 12.5, "One Piece Hyper Battle C04 Luffy"),
        venda(3, 70, "ワンピース ハイパーバトル C04 ルフィ"),
        venda(400, 999, "One Piece Hyper Battle C04 Luffy"), // mais de um ano: fora
        venda(10, 51, "ワンピース ハイパーバトル C04 ルフィ エラー"),
        venda(12, 3026, "One Piece Hyper Battle C04 Luffy PSA 10"),
        venda(20, 2000, "One Piece Hyper Battle C04 Luffy PSA 10"),
        venda(5, 30, "One Piece Hyper Battle C04 Luffy lot"),
        venda(5, 30, "Dragon Ball C04"),
      ],
      ok: 1,
    },
  };
  const txt = col.exporta(db, agora);
  assert.equal(txt, [
    "C04|n8|r=3:70,30:12.5|e=1:51:51:51|g=PSA10:2:2513|x=lote:1,outro-jogo:1",
    "C06|n0|r=|e=|g=|x=",
  ].join(NL));
  // A CLI (scripts/precos-vendas.mjs) lê só o r= de cada linha.
  assert.deepEqual(lerExportacao(txt + NL), { C04: [[3, 70], [30, 12.5]], C06: [] });
});

test("exportação: no máximo 40 avulsas, as mais recentes", () => {
  const agora = Date.UTC(2026, 11, 4, 12);
  const rows = [];
  for (let d = 1; d <= 60; d++) rows.push([agora - d * 864e5, d, "One Piece Hyper Battle C04 Luffy", "i" + d]);
  const [linha] = col.exporta({ C04: { q: "C04", rows } }, agora).split(NL);
  const r = lerExportacao(linha).C04;
  assert.equal(r.length, 40);
  assert.deepEqual(r[0], [1, 1]);
  assert.deepEqual(r[39], [40, 40]);
});

test("exportação das lojas juntas: perfil sem regra de reimpressão sai igual", () => {
  // A regra da reimpressão à venda (S.corteReimpressao) é do perfil nrtcg;
  // no Hyper Battle três reimpressões de 2003 não tiram o título sem ano.
  const agora = Date.UTC(2026, 11, 4, 12);
  const v = (dias, usd, t, id) => [agora - dias * 864e5, usd, t, id];
  const reimp = [1, 2, 3].map((d) => v(d, 5, "One Piece Hyper Battle C04 Luffy 2003", "rp" + d));
  const dbs = {
    yahoo: { C04: { q: "C04", ok: 1, rows: [...reimp, v(4, 20, "ワンピース ハイパーバトル C04 ルフィ", "y1")] } },
    mercari: { C04: { q: "C04", ok: 1, rows: [v(6, 30, "ワンピース ハイパーバトル C04 ルフィ", "m1")] } },
  };
  assert.deepEqual(JSON.parse(JSON.stringify(col.reimpressoes(dbs.yahoo, agora))), {});
  const t = col.exportaLojas(dbs, agora);
  assert.equal(t.yahoo, col.exporta(dbs.yahoo, agora));
  assert.equal(t.mercari, col.exporta(dbs.mercari, agora));
  assert.match(t.yahoo, /^C04\|n4\|r=4:20\|e=\|g=\|x=ano-diferente:3$/);
});

test("lista: lê o JSON do lista.mjs, a lista pura e o formato antigo do console", () => {
  const cartas = [["C01", "C01", "Luffy", "ルフィ", "st1", 1999]];
  const a = N.leLista(JSON.stringify({ jogo: "onepiece", prefixo: "opcd-", nome: "x", sets: ["opcd-first-stage"], cartas }));
  assert.equal(a.prefixo, "opcd-");
  assert.deepEqual(JSON.parse(JSON.stringify(a.cartas)), cartas);
  assert.equal(N.leLista(JSON.stringify(cartas)).cartas.length, 1);
  assert.equal(N.leLista("window.SLV_CARDS=" + JSON.stringify(cartas) + ";").cartas.length, 1);
  assert.throws(() => N.leLista("[]"), /não tem cartas/);
  assert.throws(() => N.leLista(JSON.stringify([["159", "159", "Gaimon", "", "st4", 2000]])), /fora do formato/);
  // Mesma lista = mesma coleta (retoma); outra lista = outra coleta.
  assert.equal(N.idDaLista(cartas), N.idDaLista(JSON.parse(JSON.stringify(cartas))));
  assert.notEqual(N.idDaLista(cartas), N.idDaLista([...cartas, ["C02", "C02", "Luffy", "ルフィ", "st1", 1999]]));
});

test("lista: o lista.mjs gera o JSON que o popup lê", () => {
  const saida = execFileSync(process.execPath, [join(raiz, "scripts/precos-vendas/lista.mjs"), "onepiece", "opcd-", "opcd-first-stage"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const l = N.leLista(saida);
  assert.equal(l.nome, "opcd-first-stage");
  assert.equal(l.prefixo, "opcd-");
  assert.equal(l.cartas.length, 42);
  assert.equal(l.cartas[0][4], "st1");
});

// --- O laço: retoma, reaproveita, pausa e para sozinho ---
function laco(opts = {}) {
  const buscas = [], esperas = [], avisos = [], gravadas = {};
  const respostas = opts.respostas || {};
  const o = {
    cards: N.criaColeta(opts.lista || LISTA.slice(0, 2)).cards,
    db: opts.db || {},
    pausa: opts.pausa || [35000, 20000],
    sorteio: () => 0,
    refazZeros: !!opts.refazZeros,
    busca: async (n) => {
      buscas.push(n);
      const r = respostas[n];
      const v = Array.isArray(r) ? r.shift() : r;
      return v === undefined ? { itens: [{ t: "x", usd: 1, ms: 1, id: "1" }], ok: true } : v;
    },
    dorme: async (ms) => { esperas.push(ms); },
    parar: opts.parar || (() => false),
    avisa: (t) => avisos.push(t),
    grava: async (k, e) => { gravadas[k] = e; },
  };
  return { o, buscas, esperas, avisos, gravadas };
}

test("laço: retoma da carta seguinte e guarda a confirmação da loja", async () => {
  const t = laco({ db: { C04: { q: "C04", rows: [[1, 1, "x", "1"]] } } });
  assert.equal(await N.roda(t.o), "fim");
  assert.deepEqual(t.buscas, ["C06"]);
  assert.deepEqual(JSON.parse(JSON.stringify(t.gravadas.C06)), { q: "C06", rows: [[1, 1, "x", "1"]], ok: 1 });
});

test("laço: número repetido na lista busca uma vez só", async () => {
  const lista = [["C400", "C400", "Sanji", "サンジ", "glc1", 2002], ["C400-grand-box-dx", "C400", "Sanji", "サンジ", "gbdx", 2003]];
  const t = laco({ lista });
  assert.equal(await N.roda(t.o), "fim");
  assert.deepEqual(t.buscas, ["C400"]);
  assert.deepEqual(t.gravadas["C400-grand-box-dx"].rows, t.gravadas.C400.rows);
});

test("laço: ritmo de 35–55 s no 130point, +60 s a cada 10 cartas", async () => {
  const lista = Array.from({ length: 11 }, (_, i) => ["C" + (i + 1), "C" + (i + 1), "Luffy", "ルフィ", "st1", 1999]);
  const t = laco({ lista, pausa: N.LOJAS["130point"].pausa });
  await N.roda(t.o);
  assert.equal(t.esperas.length, 11);
  assert.equal(t.esperas[0], 35000);
  assert.equal(t.esperas[9], 95000);
  assert.equal(t.esperas[10], 35000);
});

test("laço: bloqueio pausa 10 min e tenta de novo; na 3ª seguida, para", async () => {
  const volta = laco({ respostas: { C04: [null, null] } });
  assert.equal(await N.roda(volta.o), "fim");
  assert.deepEqual(volta.esperas.slice(0, 2), [600000, 600000]);
  assert.deepEqual(volta.buscas, ["C04", "C04", "C04", "C06"]);

  const para = laco({ respostas: { C04: [null, null, null] } });
  assert.equal(await N.roda(para.o), "bloqueio em C04 (3 tentativas)");
  assert.equal(para.gravadas.C04, undefined);
});

test("laço: 12 vazias seguidas só param se a carta cheia também vier vazia", async () => {
  const lista = Array.from({ length: 13 }, (_, i) => ["C" + (i + 1), "C" + (i + 1), "Luffy", "ルフィ", "st1", 1999]);
  const vazio = { itens: [], ok: true };
  const respostas = Object.fromEntries(lista.map(([k]) => [k, vazio]));
  const cheia = { C99: { q: "C99", rows: [1, 2, 3, 4, 5].map((i) => [i, 1, "x", String(i)]) } };

  const segue = laco({ lista, respostas, db: { ...cheia } });
  assert.equal(await N.roda(segue.o), "fim");
  assert.ok(segue.buscas.includes("C99"), "refez a carta que já veio cheia");

  const para = laco({ lista, respostas: { ...respostas, C99: vazio }, db: { ...cheia } });
  assert.equal(await N.roda(para.o), "12 vazias seguidas até C12 (e a carta de teste também)");
});

test("laço: pausar para entre as cartas; refazer zeros só refaz zero sem confirmação", async () => {
  let n = 0;
  const pausado = laco({ parar: () => n++ > 0 });
  assert.equal(await N.roda(pausado.o), "parado");
  assert.deepEqual(pausado.buscas, ["C04"]);

  const db = { C04: { q: "C04", rows: [] }, C06: { q: "C06", rows: [], ok: 1 } };
  const refaz = laco({ db, refazZeros: true });
  assert.equal(await N.roda(refaz.o), "fim");
  assert.deepEqual(refaz.buscas, ["C04"]);
});

// --- A varredura do termo (Yahoo): pagina, retoma e distribui ---
// Uma loja de mentira com `total` vendas, `por` por página; respostas[b]
// troca a resposta de uma página (null = bloqueio).
function varredura(opts = {}) {
  const por = opts.por || 2, total = opts.total ?? 5;
  const pedidos = [], esperas = [], avisos = [], gravadas = {};
  const respostas = opts.respostas || {};
  const venda = (i) => ({ t: "ワンピース ハイパーバトル C0" + (1 + (i % 3)) + " ルフィ", usd: 10 + i, ms: Date.UTC(2026, 11, 1) - i * 864e5, id: "v" + i });
  const o = {
    paginas: opts.paginas || {},
    por,
    pausa: [25000, 15000],
    sorteio: () => 0,
    agora: () => 1,
    pagina: async (b) => {
      pedidos.push(b);
      const r = respostas[b];
      const v = Array.isArray(r) ? r.shift() : r;
      if (v !== undefined) return v;
      const itens = [];
      for (let i = b - 1; i < Math.min(b - 1 + por, total); i++) itens.push(venda(i));
      return { itens, total };
    },
    dorme: async (ms) => { esperas.push(ms); },
    parar: opts.parar || (() => false),
    avisa: (t, extra) => avisos.push([t, extra]),
    grava: async (b, p) => { gravadas[b] = p; },
  };
  return { o, pedidos, esperas, avisos, gravadas };
}

test("varredura: pagina até o total, no ritmo da loja, e retoma das páginas guardadas", async () => {
  const t = varredura({ total: 5, por: 2 });
  assert.equal(await N.varre(t.o), "fim");
  assert.deepEqual(t.pedidos, [1, 3, 5]);
  assert.deepEqual(Object.keys(t.gravadas).map(Number), [1, 3, 5]);
  assert.equal(t.gravadas[5].rows.length, 1);
  // Mesma pausa da busca por carta entre uma página e outra.
  assert.deepEqual(t.esperas, [25000, 25000]);
  assert.deepEqual(JSON.parse(JSON.stringify(t.avisos.at(-1))), ["varrendo: página 3 de 3", { pagina: 3, paginas: 3 }]);

  // A aba recarregou depois da 1ª página: segue da 2ª sem pedir a 1ª de novo.
  const retoma = varredura({ total: 5, por: 2, paginas: { 1: t.gravadas[1] } });
  assert.equal(await N.varre(retoma.o), "fim");
  assert.deepEqual(retoma.pedidos, [3, 5]);

  // +60 s a cada 10 páginas, como a cada 10 cartas.
  const longa = varredura({ total: 12, por: 1 });
  await N.varre(longa.o);
  assert.equal(longa.esperas.length, 11);
  assert.equal(longa.esperas[9], 85000);
});

test("varredura: bloqueio pausa 10 min; 1ª página vazia é bloqueio; pausar para", async () => {
  const volta = varredura({ respostas: { 3: [null] } });
  assert.equal(await N.varre(volta.o), "fim");
  assert.deepEqual(volta.pedidos, [1, 3, 3, 5]);
  assert.ok(volta.esperas.includes(600000));

  const para = varredura({ respostas: { 3: [null, null, null] } });
  assert.equal(await N.varre(para.o), "bloqueio na página 2 (3 tentativas)");
  assert.equal(para.gravadas[3], undefined);

  // O termo do jogo inteiro sem nenhuma venda é a loja escondendo a lista:
  // nada vira "zero confirmado".
  const vazia = varredura({ respostas: { 1: [{ itens: [], total: 0 }, { itens: [], total: 0 }, { itens: [], total: 0 }] } });
  assert.equal(await N.varre(vazia.o), "1ª página vazia na página 1 (3 tentativas)");
  assert.deepEqual(vazia.gravadas, {});

  // Página além do fim (o total andou durante a varredura): termina.
  const curta = varredura({ total: 5, por: 2, respostas: { 5: { itens: [], total: 4 } } });
  assert.equal(await N.varre(curta.o), "fim");

  let n = 0;
  const pausado = varredura({ parar: () => n++ > 0 });
  assert.equal(await N.varre(pausado.o), "parado");
  assert.deepEqual(pausado.pedidos, [1]);
});

test("varredura: cada venda vai pras cartas do número no título, e o r= sai igual ao da busca por carta", () => {
  const agora = Date.UTC(2026, 11, 4, 12);
  const v = (dias, usd, t, id) => [agora - dias * 864e5, usd, t, id];
  const vendas = [
    v(2, 18.71, "ワンピース ハイパーバトル C04 ルフィ", "a"),
    v(4, 31.18, "ワンピース ハイパーバトル C04 ルフィ まとめ", "b"),
    v(5, 9.98, "ワンピース ハイパーバトル C-06 ゾロ キラ", "c"),
    v(6, 12, "ワンピース ハイパーバトル C04 C06 ルフィ ゾロ", "d"),
    v(7, 40, "ワンピース ハイパーバトル グランドボックス DX C400 サンジ", "e"),
    v(8, 22, "ワンピース ハイパーバトル コンピレーション C400 サンジ", "f"),
    v(9, 5, "ワンピース ハイパーバトル まとめ売り 10枚", "g"),
    v(2, 18.71, "ワンピース ハイパーバトル C04 ルフィ", "a"), // a lista andou: o mesmo leilão de novo
  ];
  const db = col.distribui(vendas);
  // Toda carta da lista tem entrada; sem venda = zero confirmado.
  assert.deepEqual(Object.keys(db).sort(), LISTA.map(([k]) => k).sort());
  assert.deepEqual(JSON.parse(JSON.stringify(db.C113)), { q: "C113", rows: [], ok: 1 });
  assert.deepEqual(Array.from(db.C04.rows, (r) => r[3]), ["a", "b", "d"]);
  assert.deepEqual(Array.from(db.C06.rows, (r) => r[3]), ["c", "d"]);
  // Número repetido (DX × Compilation 1): a venda vai pras duas; o "DX" decide.
  assert.deepEqual(Array.from(db.C400.rows, (r) => r[3]), ["e", "f"]);
  assert.deepEqual(Array.from(db["C400-grand-box-dx"].rows, (r) => r[3]), ["e", "f"]);

  // A busca por carta ("ハイパーバトル C04") traria os títulos com o número
  // e mais alguns sem ele; o r= das duas exportações é o mesmo.
  const rDe = (txt) => Object.fromEntries(txt.split(NL).map((l) => [l.split("|")[0], l.split("|").filter((p) => /^[reg]=/.test(p)).join("|")]));
  const porCarta = {};
  for (const c of col.cards) {
    const rows = vendas.slice(0, 7).filter((r) => col.alvo(c.n).test(col.N(r[2])) || r[3] === "g");
    porCarta[c.k] = { q: c.n, rows, ok: 1 };
  }
  assert.deepEqual(rDe(col.exporta(db, agora)), rDe(col.exporta(porCarta, agora)));
  assert.match(col.exporta(db, agora), /^C400-grand-box-dx\|n2\|r=7:40\|/m);
  assert.match(col.exporta(db, agora), /^C400\|n2\|r=8:22\|/m);
});

// --- 130point: o termo em fatias de data (varreDatas) ---
// Um 130point de mentira, do jeito que o de verdade se comportou em
// 2026-12-08: cada fatia devolve as 200 vendas mais recentes dela (e o total),
// dias UTC com as duas pontas inclusas, e um "De" mais velho que `limite` dias
// devolve a resposta da busca ANTERIOR, calada (com as datas novas no pedido).
// E o cache do servidor (teste na aba real, 2026-12-08): o mesmo "De" em
// menos de `cache` ms devolve a resposta daquela busca, qualquer que seja o
// "Até" (medido: entre 41 s e ~2,6 min; o padrão é o teto).
const DIA = 864e5;
const NUMS130 = ["C04", "C06", "S75", "C300", "C400", "C113", "C520"];
function site130(opts = {}) {
  const relogio = { t: opts.agora ?? Date.UTC(2026, 11, 8, 13) };
  const limite = opts.limite ?? 320;
  const d0 = Math.floor(relogio.t / DIA);
  const vendas = [];
  let i = 0;
  for (let d = d0 - 400; d <= d0 + 5; d++) {
    const n = opts.porDia ? opts.porDia(d0 - d) : d0 - d < 40 ? 80 : 15;
    for (let j = 0; j < n; j++, i++) {
      vendas.push({ t: "One Piece Hyper Battle " + NUMS130[i % NUMS130.length] + " Luffy", preco: 10 + (i % 50), cur: i % 25 === 0 ? "EUR" : "USD", ms: d * DIA + Math.floor(((j + 0.5) / n) * DIA), id: "e" + i, tipo: "L3" });
    }
  }
  const pedidos = [], quando = [], porDe = {};
  const cache = opts.cache ?? 159000;
  const site = { relogio, vendas, pedidos, quando, limite, doCache: 0 };
  let anterior = { itens: [], total: 0 };
  site.fatia = async (min, max) => {
    pedidos.push([min, max]);
    quando.push(relogio.t);
    const troca = opts.respostas && opts.respostas(min, max, pedidos.length);
    if (troca !== undefined) return troca;
    const g = porDe[min];
    if (g && relogio.t - g.em < cache) { site.doCache++; return Object.assign({}, g.r, { enviado: { min, max } }); }
    const a = Date.parse(min + "T00:00:00Z"), b = Date.parse(max + "T00:00:00Z") + DIA;
    if (a < (Math.floor(relogio.t / DIA) - limite) * DIA) return Object.assign({}, anterior, { enviado: { min, max } });
    const dentro = vendas.filter((v) => v.ms >= a && v.ms < b && v.ms <= relogio.t).sort((x, y) => y.ms - x.ms);
    anterior = { itens: dentro.slice(0, 200), total: dentro.length };
    porDe[min] = { em: relogio.t, r: anterior };
    return Object.assign({}, anterior, { enviado: { min, max } });
  };
  return site;
}
function fatiador(site, opts = {}) {
  const col = N.criaColeta(opts.lista || LISTA);
  const db = opts.db || {}, cob = opts.cob || {};
  const esperas = [], avisos = [], gravacoes = [];
  const o = {
    cob, col, db, cap: 200,
    pausa: N.LOJAS["130point"].pausa,
    sorteio: () => 0,
    agora: () => site.relogio.t,
    fatia: site.fatia,
    // O relógio anda enquanto dorme: vendas novas aparecem no meio da volta.
    dorme: async (ms) => { esperas.push(ms); site.relogio.t += ms; },
    parar: opts.parar || (() => false),
    avisa: (t, x) => avisos.push([t, x]),
    grava: async (chaves) => { gravacoes.push(chaves); },
  };
  return { o, col, db, cob, esperas, avisos, gravacoes };
}
const idsDe = (e) => Array.from(e.rows, (r) => r[3]);

test("fatias: a 1ª volta cobre do agora até o limite do 130point, sem buraco nem venda dobrada", async () => {
  const site = site130({ limite: 320 });
  const t = fatiador(site);
  assert.equal(await N.varreDatas(t.o), "fim");
  const hoje = Math.floor(site.relogio.t / DIA);
  // O limite achado é o dia exato: 320 dias funciona, 321 é resposta velha.
  assert.equal(t.cob.falha, hoje - 321);
  assert.equal(t.cob.trechos.length, 1);
  assert.equal(t.cob.trechos[0][0], (hoje - 320) * DIA);
  assert.ok(site.relogio.t - t.cob.trechos[0][1] < 3600000, "o topo chega a menos de 1 h do fim da volta");
  // A 1ª fatia vai do "De" seguro (310 dias) até hoje.
  assert.deepEqual(site.pedidos[0], [N.textoDia(hoje - 310), N.textoDia(hoje)]);
  // Busca binária: poucas sondas até o dia do limite; o resto é emenda.
  const sondas = site.pedidos.filter(([min]) => Date.parse(min + "T00:00:00Z") < (hoje - 310) * DIA);
  assert.ok(new Set(sondas.map(([min]) => min)).size <= 10, sondas.length + " sondas");
  // Sonda com resposta velha repete uma vez, 10 min depois, antes de marcar
  // o limite (a resposta velha aparece também longe dele).
  assert.equal(sondas.filter(([min]) => min === N.textoDia(hoje - 321)).length, 2);
  assert.ok(t.avisos.some(([a]) => /^pausa 10 min \(resposta velha na sonda .*: confirmando o limite\)$/.test(a)));
  assert.ok(site.pedidos.length < 60, site.pedidos.length + " fatias");
  // Toda venda em dólar da janela coberta, na carta do número, uma vez só.
  const [de, ate] = t.cob.trechos[0];
  for (const v of site.vendas.filter((x) => x.cur === "USD" && x.ms >= de && x.ms <= ate)) {
    const num = v.t.match(/[CS]\d+/)[0];
    for (const c of t.col.cards.filter((x) => x.n === num)) assert.ok(idsDe(t.db[c.k]).includes(v.id), v.id + " em " + c.k);
  }
  for (const e of Object.values(t.db)) assert.equal(new Set(idsDe(e)).size, e.rows.length);
  assert.ok(Object.values(t.db).every((e) => e.rows.every((r) => r[0] >= de && r[0] <= ate)));
  // Moeda que não é dólar fica de fora (a régua é em dólar); o tipo vai junto.
  assert.ok(!idsDe(t.db.C04).includes("e0"));
  assert.equal(t.db.C04.rows[0][4], "L3");
  // Fim da varredura: toda carta tem entrada, e as sem venda são zero confirmado.
  assert.deepEqual(Object.keys(t.db).sort(), LISTA.map(([k]) => k).sort());
  assert.deepEqual(JSON.parse(JSON.stringify(t.db.S75)).ok, 1);
  assert.ok(Object.values(t.db).every((e) => e.ok === 1 && e.v === 1));
  // Ritmo: 35 s entre fatias, +60 s a cada 10.
  assert.ok(t.esperas.every((ms) => ms >= 35000));
  assert.ok(t.esperas.includes(95000));
  // O popup mostra os dias cobertos da janela.
  const fim = t.avisos.at(-1)[1];
  assert.equal(fim.diasAlvo, 321);
  assert.ok(fim.dias >= 320);
});

test("fatias: a volta seguinte só busca o que vendeu desde a última, até emendar", async () => {
  const site = site130({ limite: 320 });
  const t = fatiador(site);
  await N.varreDatas(t.o);
  const topo = t.cob.trechos[0][1];
  site.relogio.t += 2 * DIA;
  site.pedidos.length = 0;
  const depois = fatiador(site, { db: t.db, cob: t.cob });
  assert.equal(await N.varreDatas(depois.o), "fim");
  // ~2 dias de vendas novas (80/dia) + o dia que se repete: 2 fatias, nenhuma sonda.
  assert.ok(site.pedidos.length >= 1 && site.pedidos.length <= 3, JSON.stringify(site.pedidos));
  assert.ok(site.pedidos.every(([min]) => Date.parse(min + "T00:00:00Z") >= Math.floor(topo / DIA) * DIA - 2 * DIA));
  assert.equal(depois.cob.trechos.length, 1);
  for (const v of site.vendas.filter((x) => x.cur === "USD" && x.ms > topo && x.ms <= depois.cob.trechos[0][1] && /C04/.test(x.t))) {
    assert.ok(idsDe(depois.db.C04).includes(v.id), v.id);
  }
  for (const e of Object.values(depois.db)) assert.equal(new Set(idsDe(e)).size, e.rows.length);
});

test("fatias: buraco entre duas voltas (varredura parada no meio) é preenchido de cima pra baixo", async () => {
  const site = site130({ limite: 320 });
  const agora = site.relogio.t, hoje = Math.floor(agora / DIA);
  // Coberto: os últimos 3 dias e de 30 a 20 dias atrás. Falta 20 → 3 dias atrás e o fundo.
  const cob = { trechos: [[(hoje - 30) * DIA, (hoje - 20) * DIA], [(hoje - 3) * DIA, agora]] };
  const p = N.planejaFatia(cob, agora);
  assert.deepEqual(JSON.parse(JSON.stringify(p)), { min: hoje - 20, max: hoje - 4 });
  const t = fatiador(site, { cob });
  assert.equal(await N.varreDatas(t.o), "fim");
  assert.equal(t.cob.trechos.length, 1);
});

test("fatias: resposta velha de sonda é o limite e não entra; fora da sonda, é bloqueio", async () => {
  // Fora da sonda (o "De" é seguro): uma resposta com venda fora da fatia é a
  // página que não aplicou as datas. Pausa 10 min e tenta de novo; nada dela entra.
  const falsa = (min, max) => ({ itens: [{ t: "One Piece Hyper Battle C04 Luffy", preco: 99, cur: "USD", ms: Date.parse(max + "T00:00:00Z") + 3 * DIA, id: "velha" }], total: 1, enviado: { min, max } });
  const uma = site130({ respostas: (min, max, n) => (n === 2 ? falsa(min, max) : undefined) });
  const t1 = fatiador(uma);
  assert.equal(await N.varreDatas(t1.o), "fim");
  assert.ok(t1.esperas.includes(600000));
  assert.ok(!idsDe(t1.db.C04).includes("velha"));
  assert.deepEqual(uma.pedidos[1], uma.pedidos[2], "a mesma fatia de novo");

  const sempre = site130({ respostas: (min, max, n) => (n >= 2 ? falsa(min, max) : undefined) });
  const t2 = fatiador(sempre);
  assert.match(await N.varreDatas(t2.o), /^resposta velha na fatia \d{4}-\d\d-\d\d a \d{4}-\d\d-\d\d \(3 tentativas\)$/);
  assert.ok(!idsDe(t2.db.C04).includes("velha"));
  assert.equal(t2.cob.falha, undefined, "sem sonda, não marca limite");

  // A página mandou outras datas que as pedidas: também é velha.
  const outra = site130({ respostas: (min, max, n) => (n === 1 ? Object.assign(falsa(min, max), { itens: [], enviado: { min: "2026-01-01", max } }) : undefined) });
  const t3 = fatiador(outra);
  await N.varreDatas(t3.o);
  assert.deepEqual(outra.pedidos[0], outra.pedidos[1]);

  // A conferência em si: dias UTC com as duas pontas inclusas.
  const p = { min: 100, max: 102 };
  const v = (ms, id = "a") => ({ ms, id });
  assert.equal(N.velhaFatia({ itens: [v(100 * DIA), v(103 * DIA - 1, "b")] }, p, null), false);
  assert.equal(N.velhaFatia({ itens: [v(103 * DIA)] }, p, null), true, "depois do Até");
  assert.equal(N.velhaFatia({ itens: [v(100 * DIA - 1)] }, p, null), true, "antes do De");
  assert.equal(N.velhaFatia({ itens: [v(101 * DIA)] }, p, "a"), true, "a mesma lista da fatia anterior");
  assert.equal(N.velhaFatia({ itens: [], enviado: { min: N.textoDia(100), max: N.textoDia(102) } }, p, "a"), false, "fatia vazia não é velha");
  assert.equal(N.velhaFatia({ itens: [], enviado: { min: N.textoDia(99), max: N.textoDia(102) } }, p, null), true, "a página mandou outro De");
});

test("fatias: sonda com UMA resposta velha (de passagem) não marca o limite", async () => {
  // Rodada real de 2026-12-08: a 3ª fatia, longe do limite, voltou igual à
  // anterior. Se isso cai numa sonda, a 2ª tentativa (10 min depois) vem boa.
  let velhas = 0;
  const site = site130({
    limite: 400,
    respostas: (min, max) => {
      const hoje = Math.floor(site.relogio.t / DIA);
      if (velhas || Date.parse(min + "T00:00:00Z") >= (hoje - 310) * DIA) return undefined;
      velhas++;
      return { itens: [{ t: "One Piece Hyper Battle C04 Luffy", preco: 99, cur: "USD", ms: Date.parse(max + "T00:00:00Z") + 3 * DIA, id: "velha" }], total: 1, enviado: { min, max } };
    },
  });
  const t = fatiador(site);
  assert.equal(await N.varreDatas(t.o), "fim");
  const hoje = Math.floor(site.relogio.t / DIA);
  assert.equal(velhas, 1);
  assert.equal(t.cob.falha, undefined, "o limite não foi marcado");
  assert.equal(t.cob.trechos.length, 1);
  assert.ok(t.cob.trechos[0][0] <= (hoje - 365) * DIA, "a varredura chegou aos 365 dias");
  assert.ok(!idsDe(t.db.C04).includes("velha"));
});

test("fatias: bloqueio pausa 10 min, a 3ª falha seguida para; pausar para", async () => {
  const volta = site130({ respostas: (min, max, n) => (n === 3 || n === 4 ? null : undefined) });
  const t1 = fatiador(volta);
  assert.equal(await N.varreDatas(t1.o), "fim");
  assert.equal(t1.avisos.filter(([a]) => /^pausa 10 min \(bloqueio/.test(a)).length, 2);

  const para = site130({ respostas: (min, max, n) => (n >= 2 ? null : undefined) });
  const t2 = fatiador(para);
  assert.match(await N.varreDatas(t2.o), /^bloqueio na fatia .* \(3 tentativas\)$/);
  // O que a 1ª fatia trouxe ficou; o limite não foi tocado.
  assert.ok(t2.db.C04.rows.length > 0);

  let n = 0;
  const pausa = fatiador(site130(), { parar: () => n++ > 1 });
  assert.equal(await N.varreDatas(pausa.o), "parado");
});

test("fatias: o histórico da busca por carta fica, e a varredura só soma", async () => {
  const site = site130({ limite: 320 });
  const hoje = Math.floor(site.relogio.t / DIA);
  const ja = site.vendas.find((v) => /C04/.test(v.t) && v.cur === "USD" && v.ms > (hoje - 5) * DIA);
  // Venda de 340 dias atrás: a fatia não alcança, a busca por carta alcançou.
  const antiga = [(hoje - 340) * DIA, 12, "One Piece Hyper Battle C04 Luffy", "antiga"];
  const db = { C04: { q: "C04", rows: [antiga, [ja.ms, ja.preco, ja.t, ja.id]], ok: 1 } };
  const t = fatiador(site, { db });
  assert.equal(await N.varreDatas(t.o), "fim");
  assert.ok(idsDe(t.db.C04).includes("antiga"));
  assert.equal(idsDe(t.db.C04).filter((id) => id === ja.id).length, 1);
  // A carta que a busca por carta já viu não vira "só da varredura".
  assert.equal(t.db.C04.v, undefined);
  assert.equal(t.db.C06.v, 1);
  // E a exportação segue contando a venda antiga como avulsa (até 365 dias).
  assert.ok(t.col.analisa("C04", t.db, site.relogio.t).k.some(([d, u, b, , id]) => id === "antiga" && d >= 340 && d <= 341 && u === 12 && b === "r"));
});

test("fatias: 200 vendas num dia só não prendem a varredura", async () => {
  const site = site130({ limite: 320, porDia: (d) => (d === 5 ? 260 : d < 40 ? 60 : 10) });
  const t = fatiador(site);
  assert.equal(await N.varreDatas(t.o), "fim");
  assert.equal(t.cob.trechos.length, 1);
  assert.ok(site.pedidos.length < 80, site.pedidos.length + " fatias");
});

test("fatias: o número das cartas sai do pad/nums da hora do uso (perfil de set troca depois)", () => {
  const c = N.criaColeta(LISTA.slice(0, 2));
  // Um perfil que lê "No.6" como C06 (o do dbc troca S.pad/S.nums no fim do criaColeta).
  c.nums = (t) => (/NO\.6/.test(t) ? ["C06"] : []);
  const db = {};
  assert.deepEqual(Array.from(c.junta(db, [[1, 5, "Dragon Ball Carddass No.6", "z1"]])), ["C06"]);
});

test("fatias: depois de recarregar, a 1ª fatia ainda espera o ritmo desde a última busca", async () => {
  const site = site130();
  const t = fatiador(site, { cob: { em: site.relogio.t - 10000 } });
  let n = 0;
  t.o.parar = () => n++ > 1;
  await N.varreDatas(t.o);
  assert.deepEqual(t.esperas, [25000]);
});

test("fatias: um \"De\" não se repete em 5 min (o 130point guarda a resposta por termo + De)", async () => {
  // Cache quase do tamanho da regra: nenhuma resposta sai dele, nenhuma
  // fatia volta velha, e a volta cobre o mesmo que sem cache nenhum.
  const site = site130({ limite: 320, cache: N.FATIAS.deVale - 1000 });
  const t = fatiador(site);
  assert.equal(await N.varreDatas(t.o), "fim");
  assert.equal(site.doCache, 0);
  assert.ok(!t.avisos.some(([a]) => /resposta velha na fatia/.test(a)));
  const ultimo = {};
  site.pedidos.forEach(([min], k) => {
    if (min in ultimo) assert.ok(site.quando[k] - ultimo[min] >= N.FATIAS.deVale, min + " repetido em " + (site.quando[k] - ultimo[min]) + " ms");
    ultimo[min] = site.quando[k];
  });
  const sem = fatiador(site130({ limite: 320, cache: 0 }));
  await N.varreDatas(sem.o);
  assert.equal(t.cob.falha, sem.cob.falha);
  assert.equal(t.cob.trechos[0][0], sem.cob.trechos[0][0]);
  assert.deepEqual(Object.keys(t.db).map((k) => t.db[k].rows.length), Object.keys(sem.db).map((k) => sem.db[k].rows.length));

  // O "De" usado vai no cob (gravado com as cartas): a página que recarrega
  // no meio não repete o "De" das últimas fatias.
  const outro = site130({ limite: 320 });
  const a = fatiador(outro, { parar: () => outro.pedidos.length >= 3 });
  await N.varreDatas(a.o);
  const b = fatiador(outro, { cob: a.cob, db: a.db, parar: () => outro.pedidos.length >= 4 });
  await N.varreDatas(b.o);
  const des = outro.pedidos.map(([min]) => min);
  assert.equal(des.length, 4);
  assert.equal(new Set(des).size, 4, des.join(" "));
  assert.equal(outro.doCache, 0);
});

test("busca por carta no 130point: refaz as cartas que só a varredura viu e soma ao que elas têm", async () => {
  const lista = LISTA.slice(0, 2);
  const db = {
    C04: { q: "C04", rows: [[5, 10, "One Piece Hyper Battle C04 Luffy", "f1"]], ok: 1, v: 1 },
    C06: { q: "C06", rows: [], ok: 1 },
  };
  const t = laco({ lista, db, respostas: { C04: { itens: [{ t: "One Piece Hyper Battle C04 Luffy", usd: 20, ms: 3, id: "p1" }, { t: "One Piece Hyper Battle C04 Luffy", usd: 10, ms: 5, id: "f1" }], ok: true } } });
  t.o.junta = true;
  assert.equal(await N.roda(t.o), "fim");
  assert.deepEqual(t.buscas, ["C04"]);
  assert.deepEqual(Array.from(t.gravadas.C04.rows, (r) => r[3]).sort(), ["f1", "p1"]);
  assert.equal(t.gravadas.C04.v, undefined);
  // Sem a opção (Mercari), a busca troca o que havia, como sempre.
  const troca = laco({ lista, db: { C04: { q: "C04", rows: [[1, 1, "x", "velho"]] } }, refazZeros: false });
  troca.o.db.C04.v = 1;
  await N.roda(troca.o);
  assert.deepEqual(Array.from(troca.gravadas.C04.rows, (r) => r[3]), ["1"]);
});

// --- A extensão em si ---
test("extensão: manifesto MV3 com tudo que ela usa, e os arquivos existem", () => {
  const m = JSON.parse(ler("manifest.json"));
  assert.equal(m.manifest_version, 3);
  for (const p of ["storage", "downloads", "power", "alarms", "unlimitedStorage"]) assert.ok(m.permissions.includes(p), "falta a permissão " + p);
  const arquivos = [m.background.service_worker, m.action.default_popup, ...m.content_scripts.flatMap((c) => c.js)];
  for (const a of arquivos) assert.ok(existsSync(join(EXT, a)), a + " não existe");
  // A busca roda no mundo da página (fibra do React no Mercari, fetch espiado
  // no 130point); o laço, no isolado, com o chrome.storage.
  const pagina = m.content_scripts.find((c) => c.js.includes("pagina.js"));
  assert.equal(pagina.world, "MAIN");
  const loja = m.content_scripts.find((c) => c.js.includes("loja.js"));
  // perfis.js (2026-12-08) entra entre os dois: registra os perfis de set no nucleo.
  assert.deepEqual(loja.js, ["nucleo.js", "perfis.js", "loja.js"]);
  // Cada loja numa página só: o 130point na busca, Yahoo e Mercari no robots.txt.
  for (const f of Object.keys(N.LOJAS)) assert.ok(loja.matches.some((p) => N.LOJAS[f].url.startsWith(p.replace("*", ""))), f + " sem content script");
  for (const html of ["popup.html"]) assert.match(ler(html), /<script src="nucleo.js"><.script>\s*<script src="perfis.js"><.script>/);
});

test("extensão: o ritmo e as travas que o piloto ensinou", () => {
  assert.ok(N.LOJAS["130point"].pausa[0] >= 35000 && N.LOJAS["130point"].pausa[0] + N.LOJAS["130point"].pausa[1] >= 55000);
  for (const f of ["yahoo", "mercari"]) assert.ok(N.LOJAS[f].pausa[0] >= 25000);
  const pagina = ler("pagina.js");
  // Mercari no iframe em sandbox SEM allow-top-navigation (a aba ia pra "/").
  assert.match(pagina, /setAttribute\("sandbox", "allow-scripts allow-same-origin allow-forms"\)/);
  assert.equal((pagina.match(/"sandbox"/g) || []).length, 1);
  // Só o Mercari usa iframe: no 130point a verificação do Cloudflare não
  // termina dentro de um.
  assert.equal((pagina.match(/createElement\("iframe"\)/g) || []).length, 1);
  assert.ok(pagina.indexOf('createElement("iframe")') > pagina.indexOf("mercari: async"));
  // A trava da Web Locks API tem o nome da do coletor antigo.
  assert.match(pagina, /"slv-coletor-" \+ fonte/);
  // O computador fica acordado enquanto alguma loja roda.
  assert.match(ler("servico.js"), /chrome\.power\.requestKeepAwake\("system"\)/);
  // Só o Yahoo pagina o termo: no Mercari a busca para em 100 páginas (~4
  // meses) e no 130point em 200 vendas (~2,4 dias) (medido em 2026-12-04).
  // O 130point varre o termo em fatias de data (medido em 2026-12-08).
  assert.deepEqual(Object.keys(N.LOJAS).filter((f) => N.LOJAS[f].varre), ["yahoo"]);
  assert.deepEqual(Object.keys(N.LOJAS).filter((f) => N.LOJAS[f].datas), ["130point"]);
  assert.equal(N.LOJAS["130point"].datas, 200);
  assert.match(pagina, /closedsearch\?p=" \+ encodeURIComponent\(q\) \+ "&n=100&b=" \+ b/);
});

test("extensão: no 130point, a extensão só clica no Apply do filtro de data e nunca recarrega em laço", () => {
  const pagina = ler("pagina.js"), loja = ler("loja.js"), servico = ler("servico.js");
  // O único clique é no "Apply sold date": nada na verificação do Cloudflare
  // nem no aviso de termos (que ela só lê, pra parar e chamar uma pessoa).
  assert.deepEqual(pagina.match(/\.click\(\)/g), [".click()"]);
  assert.match(pagina, /aplica\.click\(\)/);
  assert.match(pagina, /Apply sold date/);
  // Depois da 1ª busca são dois painéis (De, Até, Apply em cada): o Apply
  // vem com os campos do painel dele, não "os dois campos de data da página"
  // (a 2ª fatia da rodada real de 2026-12-08 voltava null por isso).
  assert.match(pagina, /const painel130 = \(\) =>/);
  assert.doesNotMatch(pagina, /datas\.length !== 2/);
  // O script do challenge-platform também está na página normal: não serve de sinal.
  assert.doesNotMatch(pagina, /querySelector[^\n]*challenge-platform/);
  // Presa na verificação ou no aviso de termos: a loja vai pra "desafio".
  assert.match(loja, /fase: "desafio"/);
  // A vigia não recarrega em "desafio" e só recarrega de novo depois de um sinal.
  assert.match(servico, /const pode = e\.fase !== "desafio" && \(!ultima \|\| sinal > ultima\)/);
  assert.match(servico, /abre\(f, \{ recarrega: pode \}\)/);
  assert.equal((servico.match(/recarrega: true/g) || []).length, 0);
});
