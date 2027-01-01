// /admin › Engajamento › Scanner (2026-12-27, migração 20261227a).
//
// O painel media o leitor de código, que saiu em 23/12, e misturava os testes
// do dono com o uso de visitante. A tela nova desenha a resposta da
// admin_scanner. O que se trava aqui:
//   - a tela, desenhada de verdade com uma resposta parecida com a do banco,
//     com ela vazia e com texto malicioso (o jogo e o aparelho vêm do
//     navegador da pessoa);
//   - o acordo entre os três arquivos: o que a tela lê o SQL soma, e o que o
//     SQL soma o src/scan.js manda;
//   - o SQL: só admin, 30 s, só o scanner novo, sem os aparelhos da equipe e
//     com as partes do mesmo uso juntas.
// As contas do SQL foram ensaiadas no PGlite (README das migrações).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { categorias, graficos, lerFonte } from "./lib/admin-sandbox.mjs";

const admin = lerFonte("src/admin.js");
const sql = lerFonte("supabase/migrations/20261227a_admin_scanner.sql");
const scan = lerFonte("src/scan.js");

// Do `ini` até o primeiro `fim` depois dele, inclusive.
const pedaco = (ini, fim) => {
  const i = admin.indexOf(ini), f = admin.indexOf(fim, i);
  assert.ok(i >= 0 && f >= 0, ini);
  return admin.slice(i, f + fim.length);
};
const tela = (() => {
  const ini = admin.indexOf("  const APARELHO = {"), f = admin.indexOf("  function tabScanner(sc) {");
  assert.ok(ini >= 0 && f > ini);
  return admin.slice(ini, admin.indexOf("\n  }\n", f) + 5);
})();
const G = graficos();
const tabScanner = vm.runInNewContext(`(({ esc, fmt, pct, partes, hbars, funnel, barrasEmpilhadas }, gameColor, gameName, CW) => {
  ${pedaco("  const stat = ", "\n")}${pedaco("  const section = ", "\n")}${pedaco("  const table = ", "</p>`;\n")}
  ${pedaco("  const gameChip = ", "\n")}${pedaco("  function cartao(", "\n  }\n")}${pedaco("  const dur = (ms) => {", "\n  };\n")}
  ${tela}
  return tabScanner;
})`)(G, () => "#123456", (g) => (g === "magic" ? "Magic" : g), () => ({ w: 960, h: 220 }));
const texto = (html) => html.replace(/<title>[^<]*<\/title>/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const cartao = (html, rotulo) => {
  const m = html.match(new RegExp(`admin-stat-label">${rotulo}</span><span class="admin-stat-val">([^<]*)</span>(?:<span class="admin-stat-hint">([^<]*)</span>)?`));
  assert.ok(m, `sem o cartão "${rotulo}"`);
  return [m[1], m[2]];
};

const CHEIA = {
  days: 30, desde: "2026-12-23", aberturas: 20, pessoas: 15, equipe: 40,
  usos: { total: 16, abriu: 10, leu: 6, pos: 2, t1_ms: 42000, desistiu_ms: 7500 },
  motivos: [{ motivo: "negada", n: 3 }, { motivo: "sem_jogo", n: 2 }, { motivo: "sem_resposta", n: 2 }, { motivo: "abrindo", n: 1 }, { motivo: "pronto", n: 1 }, { motivo: "sem_camera", n: 1 }],
  soma: { n: 40, achou: 36, duv: 4, troca: 3, add: 1200, auto: 30, dig: 1, nome: 2, luz: 5, luzOk: 4, img: 50, imgMs: 20000,
    denovo: 6, denovoOk: 5, numero: 3, numeroOk: 2, leMs: 64000, leN: 32, nImg: 38 },
  aparelhos: [{ ap: "android", aberturas: 9, usos: 8, abriu: 6, leu: 4, n: 30, achou: 28, duv: 2, postas: 1200, espera: 48000, medidas: 24 },
    { ap: "ios:instagram", aberturas: 8, usos: 5, abriu: 1, leu: 1, n: 8, achou: 6, duv: 2, postas: 0, espera: 16000, medidas: 8 },
    { ap: "cel", aberturas: 3, usos: 3, abriu: 3, leu: 1, n: 2, achou: 2, duv: 0, postas: 0, espera: 0, medidas: 0 }],
  jogos: [{ jogo: "magic", usos: 9, leu: 5, n: 38, achou: 34, duv: 4, troca: 3, postas: 1200 }, { jogo: "", usos: 6, leu: 0, n: 0, achou: 0, duv: 0, troca: 0, postas: 0 },
    { jogo: "*", usos: 1, leu: 1, n: 2, achou: 2, duv: 0, troca: 0, postas: 0 }],
  dias: [{ day: "2026-12-23", aberturas: 12, leu: 4, n: 30 }, { day: "2026-12-24", aberturas: 8, leu: 2, n: 10 }]
};
const ZERADA = {
  days: 30, desde: "2026-12-23", aberturas: 0, pessoas: 0, equipe: 0,
  usos: { total: 0, abriu: 0, leu: 0, pos: 0, t1_ms: null, desistiu_ms: null }, motivos: [], aparelhos: [], jogos: [],
  soma: Object.fromEntries(Object.keys(CHEIA.soma).map((k) => [k, 0])), dias: [{ day: "2026-12-23", aberturas: 0, leu: 0, n: 0 }]
};
const semLixo = (html) => assert.doesNotMatch(html, /NaN|undefined|Infinity|null|\[object/, "conta sem denominador vira traço, não lixo na tela");

test("a tela com uso de verdade: cada número é o da conta", () => {
  const h = tabScanner(CHEIA), t = texto(h);
  semLixo(h);
  assert.deepEqual(cartao(h, "Abriram o scanner"), ["20", "15 pessoas"]);
  assert.deepEqual(cartao(h, "A câmera abriu"), ["62,5%", "10 de 16 usos"]);
  assert.deepEqual(cartao(h, "Leram alguma carta"), ["37,5%", "6 de 16 usos"]);
  assert.deepEqual(cartao(h, "Leituras em dúvida"), ["10%", "4 de 40 leituras"]);
  assert.deepEqual(cartao(h, "Espera por leitura"), ["2s", "em média, do disparo ao resultado"], "64 s em 32 leituras medidas, não nas 40");
  assert.deepEqual(cartao(h, "Cartas na coleção"), ["1.200", "postas em 2 usos; a 1ª em 42s (mediana)"]);
  assert.deepEqual(cartao(h, "Trocaram a carta"), ["8,3%", "a 1ª opção estava errada; buscas à mão: 3"]);
  assert.deepEqual(cartao(h, "Pela imagem")[0], "95%", "as leituras que saíram pela imagem, não as olhadas do motor (50 de 40)");
  assert.deepEqual(cartao(h, "Olhou de novo"), ["83,3%", "resolveu 5 de 6 dúvidas"]);
  assert.deepEqual(cartao(h, "Leu o número impresso"), ["66,7%", "decidiu 2 de 3 vezes"]);
  assert.match(t, /16 de 20 aberturas mandaram o resumo do uso/, "a tela diz sobre quantas aberturas ela fala");
  assert.match(t, /Não liberou a câmera/);
  assert.match(t, /Metade saiu em até 7,5s\./);
  assert.match(t, /Com certeza 32 .*Em dúvida: a pessoa confere 4 .*Não achou carta 4 /);
  assert.match(t, /Android 9 75% 50% 30 6,7% 2s 1\.200 iPhone, no Instagram 8 20% 20% 8 25% 2s 0 Celular 3 100% 33,3% 2 0% — 0/);
  assert.match(t, /Magic 9 55,6% 38 10,5% 10,5% 8,8% 1\.200 Não escolheu 6 0% 0 — — — 0 Todos os jogos 1 100% 2 0% 0% 0% 0/);
  assert.match(t, /40 aberturas ficaram de fora/);
  // A barra do dia é o total de aberturas: quem leu embaixo, o resto em cima.
  assert.match(h, /<title>23\/12 · Leram alguma carta: 4 \(33,3%\)<\/title>.*<title>23\/12 · Não leram, ou o resumo não chegou: 8 \(66,7%\)<\/title>/);
});

test("sem uso nenhum, e com um só: nem lixo nem plural errado", () => {
  const h = tabScanner(ZERADA);
  semLixo(h);
  assert.match(h, /Nenhuma leitura no período/);
  assert.equal(cartao(h, "Espera por leitura")[0], "—");
  const um = tabScanner({ ...ZERADA, aberturas: 1, pessoas: 1, equipe: 1, usos: { ...ZERADA.usos, total: 1, abriu: 1, leu: 1, pos: 1 }, soma: { ...ZERADA.soma, n: 1, achou: 1, duv: 1, add: 1, img: 1, imgMs: 1970 } });
  semLixo(um);
  assert.deepEqual(cartao(um, "Abriram o scanner"), ["1", "1 pessoa"]);
  assert.deepEqual(cartao(um, "Leituras em dúvida"), ["100%", "1 de 1 leitura"]);
  assert.deepEqual(cartao(um, "Cartas na coleção"), ["1", "postas em 1 uso"]);
  assert.match(texto(um), /1 de 1 abertura mandou o resumo.*1 abertura ficou de fora/);
  // Uso de antes de 27/12: não há a espera, só o tempo do reconhecimento, e a tela diz.
  assert.deepEqual(cartao(um, "Espera por leitura"), ["2s", "só o reconhecimento; a espera inteira é medida desde 27/12"]);
});

test("o aparelho e o jogo vêm do navegador da pessoa: nada vira código na página", () => {
  const mau = '"><img src=x onerror=alert(1)>';
  const h = tabScanner({ ...ZERADA, aparelhos: [mau, "constructor", "ios:" + mau, "ios:", "?"].map((ap) => ({ ...CHEIA.aparelhos[0], ap })),
    jogos: [mau, "constructor", "?"].map((jogo) => ({ ...CHEIA.jogos[0], jogo })) });
  assert.ok(!h.includes("<img"), "sem escapar, um evento forjado roda na conta de admin");
  assert.ok(!h.includes("native code"), "o que um objeto comum herda não é nome de aparelho nem de jogo");
});

test("ligada ao painel, e o Funil não repete os números do leitor antigo", () => {
  assert.deepEqual(categorias().filter((c) => c[2].includes("scanner")).map((c) => c[0]), ["engajamento"]);
  for (const t of ['scanner: ["scanner"]', 'scanner: "admin_scanner"', 'scanner: "20261227a_admin_scanner.sql"', "scanner: (x) => tabScanner(x.scanner)"]) assert.ok(admin.includes(t), t);
  assert.ok(admin.includes('if (keys.every((k) => k === "scanner")) return `<p class="adm-banner">Esta tela precisa da migração'), "sem a migração, o aviso dela");
  const funil = admin.slice(admin.indexOf("  function tabFunil("), admin.indexOf("  const APARELHO = {"));
  assert.doesNotMatch(funil, /f\.scan\b|scan_jogos|scan_t1_ms/, "a admin_funnel conta linhas de scan_done, que desde 27/12 podem ser mais de uma por uso");
  assert.ok(funil.includes('data-tab="scanner"'), "o Funil leva à tela");
});

test("o que a tela lê o SQL soma, e o que o SQL soma o scanner manda", () => {
  const somados = [...sql.match(/unnest\(array\[([^\]]+)\]\) k left join partes/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  const lidos = new Set([...tela.matchAll(/\bS\.(\w+)/g)].map((m) => m[1]));
  const calculados = ["leMs", "leN", "nImg"];
  for (const k of lidos) assert.ok(somados.includes(k) || calculados.includes(k), `a tela lê soma.${k}, que a admin_scanner não devolve`);
  for (const k of somados) assert.ok(lidos.has(k), `a admin_scanner soma ${k}, e nenhuma tela mostra`);
  const contagens = [...scan.match(/const CONTAGENS = \[([^\]]+)\]/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  for (const k of [...somados, "leMs", "nImg"]) assert.ok(contagens.includes(k), `o src/scan.js não manda ${k}`);
  // Os motivos que o SQL dá são os que a tela sabe explicar, e só eles.
  const doSql = new Set([...sql.slice(sql.indexOf("'motivos'"), sql.indexOf("'soma'")).matchAll(/(?:then|else) '(\w+)'/g)].map((m) => m[1]));
  const daTela = new Set([...tela.slice(tela.indexOf("const PAROU"), tela.indexOf("const JOGO_SCAN")).matchAll(/^ {4}(\w+): \[/gm)].map((m) => m[1]));
  assert.deepEqual([...doSql].sort(), [...daTela].sort());
  // E onde o leitor está, que decide dois deles, é o que o scanner escreve.
  const onde = scan.slice(scan.indexOf("ondeOLeitorEsta"), scan.indexOf("ondeOLeitorEsta") + 400);
  for (const lt of ["jogo", "abrindo"]) {
    assert.ok(sql.includes(`lt = '${lt}'`), lt);
    assert.ok(onde.includes(`"${lt}"`), `o scanner não manda lt "${lt}"`);
  }
});

test("admin_scanner: só admin, 30 s, só o scanner novo, sem a equipe, e um uso é um uso", () => {
  const f = sql.slice(sql.indexOf("create or replace function public.admin_scanner("), sql.indexOf("end $$;"));
  assert.ok(f.indexOf("if not _is_admin() then return null; end if;") < f.indexOf("from events"), "o portão vem antes da leitura");
  assert.ok(f.includes("set statement_timeout = '30s'"));
  assert.ok(sql.includes("revoke all on function public.admin_scanner(int) from public, anon;"));
  assert.ok(sql.includes("grant execute on function public.admin_scanner(int) to authenticated;"));
  assert.ok(!sql.replace(/^--.*$/gm, "").split("$$").join("").includes("$"), "nenhum cifrão dentro de corpo de função (o SQL Editor se perde)");
  assert.ok(f.includes("dia1 date := greatest(hoje - (d - 1), date '2026-12-23');"), "o leitor de código não entra na conta do novo");
  assert.ok(f.includes("where e.name = 'scan_done' and e.p->'img' is not null"), "nem o uso de uma página velha guardada no aparelho");
  assert.ok(f.includes("join profiles a on a.user_id = e.uid and a.is_admin") && f.includes("where not t.equipe"), "os testes do dono ficam de fora");
  assert.ok(f.includes("sum(case when e.p->'cont' is null then 1 else 0 end) over (partition by e.quem order by e.ts) as uso"), "a parte com cont é do mesmo uso");
});
