// O RESUMO DO USO DO SCANNER (src/scan.js, 2026-12-27).
//
// O `scan_done` só saía quando a pessoa fechava o scanner pelo X, e quase
// ninguém fecha: em dezembro, 65 aberturas de visitantes mandaram 17 resumos.
// Quem sumia da conta era justamente quem não conseguiu ler. O que se trava aqui:
//   - o resumo sai também quando a página some da frente, e uma vez só, embora
//     fechar a aba dispare dois avisos;
//   - quem volta continua o mesmo uso: vai só o que é novo, marcado com `cont`,
//     e a soma das partes é o total;
//   - todo contador do scanner é mandado e zerado: o que ficasse de fora
//     contaria duas vezes;
//   - o aparelho, que é o que diz se o iPhone lê tão bem quanto o Android.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const scanSrc = readFileSync(new URL("../src/scan.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
function carrega(navigator = {}, iab = null) {
  const sandbox = { console, navigator, document: { querySelector: () => null, getElementById: () => null, documentElement: { getAttribute: (k) => (k === "data-iab" ? iab : null) } }, location: { origin: "https://sleevu.app" } };
  sandbox.window = sandbox;
  sandbox.TCGShared = { t: (k) => k, escapeHtml: String, escapeAttribute: String };
  vm.createContext(sandbox);
  vm.runInContext(scanSrc, sandbox);
  return sandbox.TCGScan;
}
const S = carrega();
const PRONTO = { ap: "android", cam: "ok", lt: "img", j: "magic" };

test("abriu e foi embora sem ler nada: o resumo sai assim mesmo, com o ponto em que parou", () => {
  const f = S.novoUso(1000), p = S.parteDoUso(f, { ap: "ios", cam: "", lt: "jogo", j: "" }, 5000);
  assert.ok(p, "é a pessoa que mais importa contar");
  assert.equal(p.n, 0);
  assert.equal(p.ms, 4000);
  assert.deepEqual([p.ap, p.cam, p.lt, p.j], ["ios", "", "jogo", ""]);
  assert.ok(!("cont" in p));
  for (const k of S.CONTAGENS) assert.equal(p[k], 0, `sem a chave ${k}, o painel não sabe que ela já era medida`);
});

test("fechar a aba dispara dois avisos, e só o primeiro manda", () => {
  const f = S.novoUso(0);
  f.n = f.achou = 2;
  assert.equal(S.parteDoUso(f, PRONTO, 9000).n, 2);
  assert.equal(S.parteDoUso(f, PRONTO, 9001), null);
});

test("foi a outro app e voltou: a segunda parte leva só o que é novo, e as duas somam o total", () => {
  const f = S.novoUso(0);
  Object.assign(f, { n: 5, achou: 4, add: 0, img: 6, imgMs: 3000, leMs: 7000, t1: 0 });
  const a = S.parteDoUso(f, PRONTO, 60000);
  f.desde = 200000; // a volta: o tempo longe não conta
  Object.assign(f, { n: 3, achou: 3, add: 8, img: 3, imgMs: 1200, leMs: 2100, t1: 210000 });
  const b = S.parteDoUso(f, PRONTO, 230000);
  assert.equal(b.cont, 1);
  assert.deepEqual([a.n + b.n, a.achou + b.achou, a.add + b.add, a.img + b.img, a.leMs + b.leMs], [8, 7, 8, 9, 9100]);
  assert.deepEqual([a.ms, b.ms], [60000, 30000]);
  assert.deepEqual([a.t1, b.t1], [0, 210000]);
  // A 1ª carta é uma só: na terceira parte o tempo dela não vai de novo.
  f.n = 1;
  assert.ok(f.t1, "zerado, a próxima carta viraria a primeira");
  assert.equal(S.parteDoUso(f, PRONTO, 240000).t1, 0);
});

test("a câmera que só abriu na volta é novidade, mesmo sem nenhuma leitura", () => {
  const f = S.novoUso(0);
  S.parteDoUso(f, { ap: "ios", cam: "", lt: "abrindo", j: "magic" }, 1000);
  const p = S.parteDoUso(f, { ap: "ios", cam: "ok", lt: "img", j: "magic" }, 9000);
  assert.ok(p && p.cont === 1 && p.cam === "ok");
});

test("todo contador que o scanner soma é mandado e zerado", () => {
  const somados = new Set([...scanSrc.matchAll(/\bfunil\.(\w+) (?:\+= |= 1;)/g)].map((m) => m[1]));
  assert.ok(somados.size >= 20, `só achei ${[...somados].join(", ")}`);
  for (const k of somados) assert.ok(S.CONTAGENS.includes(k), `funil.${k} é somado e não está em CONTAGENS`);
  for (const k of S.CONTAGENS) assert.ok(somados.has(k), `${k} está em CONTAGENS e ninguém soma`);
  // A coleção ganha carta por dois caminhos, e os dois contam.
  assert.equal(scanSrc.match(/\n\s+lote \+= (\w+);\n\s+funil\.add \+= \1;/g).length, 2);
});

test("a fiação: sai no fechar, ao esconder a página e ao sair dela, e não sobra ouvinte", () => {
  const fechar = scanSrc.slice(scanSrc.indexOf("function fechar()"), scanSrc.indexOf("const tecla ="));
  assert.match(scanSrc, /const aoSumir = \(\) => \{ if \(document\.hidden\) mandarResumo\(\); else funil\.desde = Date\.now\(\); \};/);
  for (const [alvo, nome, f] of [["document", "visibilitychange", "aoSumir"], ["window", "pagehide", "mandarResumo"]]) {
    assert.ok(scanSrc.includes(`${alvo}.addEventListener("${nome}", ${f});`), nome);
    assert.ok(fechar.includes(`${alvo}.removeEventListener("${nome}", ${f});`), `${nome} continua ouvindo depois de fechar`);
  }
  assert.match(scanSrc, /shared\.logEvento\("scan_open", \{ ap \}\);/, "a abertura também diz o aparelho: é o total de cada um");
  // Medido no Chromium: perguntado de novo na saída da página, o iPhone respondeu "pc".
  assert.match(scanSrc, /parteDoUso\(funil, \{ ap, cam: funil\.cam,/);
  assert.equal(scanSrc.match(/\baparelho\(\)/g).length, 2, "a função e a chamada da abertura, e mais nenhuma");
});

test("a espera conta do disparo ao resultado, sem o download do índice", () => {
  const entregar = scanSrc.slice(scanSrc.indexOf("function entregar("), scanSrc.indexOf("function adicionar("));
  assert.match(entregar, /funil\.n \+= 1;\s*funil\.leMs \+= Math\.round\(performance\.now\(\) - disparo\);/, "só a leitura que foi pra tela, igual ao n");
  const lerAgora = scanSrc.slice(scanSrc.indexOf("async function lerAgora("), scanSrc.indexOf("btnLer.addEventListener"));
  assert.ok(lerAgora.indexOf("disparo = performance.now();") > 0 && lerAgora.indexOf("disparo = performance.now();") < lerAgora.indexOf("await rajada("), "os quadros do disparo também são espera");
  assert.match(scanSrc, /if \(!deu\) return null;\s*if \(abrindo\) disparo = performance\.now\(\);/);
  assert.match(scanSrc, /if \(rec\.galeria\) disparo = t0;/);
});

test("o aparelho: iPhone, iPad que se diz Mac, Android, computador, e o app que abriu a página", () => {
  const IPHONE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", platform: "iPhone", maxTouchPoints: 5 };
  const ANDROID = { userAgent: "Mozilla/5.0 (Linux; Android 12; SM-G973F)", platform: "Linux armv8l", maxTouchPoints: 5 };
  assert.equal(carrega(IPHONE).aparelho(), "ios");
  assert.equal(carrega({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 5 }).aparelho(), "ios");
  assert.equal(carrega({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 0 }).aparelho(), "pc");
  assert.equal(carrega({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", platform: "Win32", maxTouchPoints: 0 }).aparelho(), "pc");
  assert.equal(carrega(ANDROID).aparelho(), "android");
  assert.equal(carrega(ANDROID, "app").aparelho(), "android:app");
  assert.equal(carrega(IPHONE, "instagram").aparelho(), "ios:instagram");
});

test("o resumo cheio cabe com folga no que o banco aceita", () => {
  const f = S.novoUso(0);
  S.CONTAGENS.forEach((k) => { f[k] = 9999999; });
  f.t1 = 86400000;
  S.parteDoUso(f, PRONTO, 1);
  S.CONTAGENS.forEach((k) => { f[k] = 9999999; });
  const p = S.parteDoUso(f, { ap: "android:instagram", cam: "negada:instagram", lt: "abrindo", j: "narutokayou" }, 86400000);
  assert.ok(JSON.stringify(p).length < 1000, `${JSON.stringify(p).length} letras (o banco aceita 4 KB, e o índice do painel, ~2,7 KB)`);
});
