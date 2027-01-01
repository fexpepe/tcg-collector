// Scanner fora da tela (src/scan.js, 2026-12-23). No Galaxy S10, sair do app
// com o scanner aberto deixava a câmera ligada por trás até o Android cortar
// (~1 min), e na volta o vídeo ficava parado pra sempre. O que se trava aqui:
//   - sair da tela desliga a câmera, e voltar reabre UMA vez;
//   - sair enquanto ela ainda abria também desliga;
//   - câmera que cai sozinha reabre, sem virar laço;
//   - na volta, a carta que ainda está na frente é a de antes, e não outra cópia;
//   - o iPhone fica com o comportamento do sistema.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "scan.js"), "utf8").replace(/\r\n/g, "\n");
const bloco = src.slice(src.indexOf("// <camera-fora>"), src.indexOf("// </camera-fora>"));
assert.ok(bloco.length > 200, "bloco <camera-fora> não encontrado");
const ehIOS = /const ehIOS = [^\n]+/.exec(src)[0];

const ANDROID = { userAgent: "Mozilla/5.0 (Linux; Android 12; SM-G973F)", platform: "Linux armv8l", maxTouchPoints: 5 };
const IPHONE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", platform: "iPhone", maxTouchPoints: 5 };

function monta(navigator = ANDROID) {
  const doc = { hidden: false }, feito = { abriu: 0, semCamera: [], luz: null }, relogio = { agora: 1e6 };
  const faixa = () => ({ parada: false, stop() { this.parada = true; } });
  const novo = () => { const tr = faixa(); return { tr, getTracks: () => [tr] }; };
  const api = new Function("document", "navigator", "btnTorch", "abrirCamera", "semCamera", "Date", `
    let stream = null, estAuto = { armado: false, parados: 9 };
    ${ehIOS}
    ${bloco}
    return { sai: () => { document.hidden = true; aoMudarVista(); }, volta: () => { document.hidden = false; aoMudarVista(); },
      cai: aoCairCamera, desliga: desligarCamera, liga: (s) => { stream = s; abertaEm = Date.now(); }, get stream() { return stream; }, get voltaAte() { return voltaAte; }, get parados() { return estAuto.parados; } };`)(
    doc, navigator, { setAttribute: (k, v) => { feito.luz = v; } }, () => { feito.abriu++; }, (m) => feito.semCamera.push(m), { now: () => relogio.agora });
  return { api, feito, doc, relogio, novo };
}

test("sair desliga a câmera e a lanterna; voltar reabre uma vez só", () => {
  const { api, feito, novo } = monta();
  const s = novo(); api.liga(s);
  api.sai();
  assert.equal(s.tr.parada, true, "a câmera seguiu ligada com o app fora da tela");
  assert.equal(api.stream, null);
  assert.equal(feito.luz, "false", "o botão da lanterna ficou aceso");
  assert.equal(feito.abriu, 0, "não abre câmera com a tela escondida");
  api.volta(); api.volta();
  assert.equal(feito.abriu, 1);
});

test("sem câmera ligada (só foto, ou permissão negada), voltar não pede a câmera", () => {
  const { api, feito } = monta();
  api.sai(); api.volta();
  assert.equal(feito.abriu, 0);
});

test("câmera que cai com a tela à vista reabre; se mal abriu, avisa em vez de insistir", () => {
  const { api, feito, relogio, novo } = monta();
  let s = novo(); api.liga(s); relogio.agora += 60000; api.cai(s.tr);
  assert.equal(feito.abriu, 1);
  s = novo(); api.liga(s); relogio.agora += 900; api.cai(s.tr);
  assert.equal(feito.abriu, 1, "virou laço");
  assert.deepEqual(feito.semCamera, ["ocupada"]);
});

test("câmera que cai com o app fora reabre na volta; a de uma abertura antiga não conta", () => {
  const { api, feito, doc, novo } = monta(IPHONE);
  const s = novo(); api.liga(s);
  api.cai(novo().tr);
  assert.equal(api.stream, s, "derrubou a câmera nova por causa da antiga");
  doc.hidden = true; api.cai(s.tr);
  assert.equal(feito.abriu, 0);
  api.volta();
  assert.equal(feito.abriu, 1);
});

test("no iPhone quem pausa é o sistema: sair não desliga nem pede a permissão de novo", () => {
  const { api, feito, novo } = monta(IPHONE);
  const s = novo(); api.liga(s); api.sai(); api.volta();
  assert.equal(s.tr.parada, false);
  assert.equal(feito.abriu, 0);
});

test("voltou: por uns segundos, a mesma carta na frente é a de antes de sair", () => {
  for (const aparelho of [ANDROID, IPHONE]) {
    const { api, relogio, novo } = monta(aparelho);
    api.liga(novo()); api.sai();
    assert.equal(api.voltaAte, 0);
    relogio.agora += 60000; api.volta();
    assert.ok(api.voltaAte >= relogio.agora + 5000, "tempo de a câmera abrir e a pessoa mirar de novo");
    assert.ok(api.voltaAte <= relogio.agora + 15000);
    assert.equal(api.parados, 0, "a carta parada de antes de sair não prova que ela está no lugar agora");
  }
});

test("fiação: escuta, solta ao fechar, e confere a tela depois de a câmera abrir", () => {
  const abrir = src.slice(src.indexOf("async function abrirCamera()"), src.indexOf('btnTorch.addEventListener("click"'));
  assert.match(src, /document\.addEventListener\("visibilitychange", aoMudarVista\)/);
  assert.match(src.slice(src.indexOf("function fechar()"), src.indexOf("const tecla =")), /desligarCamera\(\);\s+document\.removeEventListener\("visibilitychange", aoMudarVista\)/);
  assert.ok(abrir.indexOf("aoMudarVista()") > abrir.indexOf("getUserMedia({") && abrir.indexOf("aoMudarVista()") < abrir.indexOf("video.srcObject = stream"), "sair enquanto a câmera abre tem de desligar");
  assert.match(abrir, /addEventListener\("ended", \(\) => aoCairCamera\(tr\)\)/);
  // A volta não pode contar a mesma carta de novo. A pausa começa ANTES de o vídeo trocar: por um instante ele não tem imagem, e a amostra
  // saía igual à última de antes de sair (4 de 8 voltas contando outra cópia, 2026-12-26).
  assert.match(abrir, /if \(reabriu\) calmaAte = Date\.now\(\) \+ \d+;[\s\S]*?video\.srcObject = stream;[\s\S]*?await video\.play\(\);[\s\S]*?if \(reabriu\) \{ calmaAte = Date\.now\(\) \+ \d+; aoVoltar\(\); \}/);
  assert.match(src, /\|\| Date\.now\(\) < calmaAte;/);
});
