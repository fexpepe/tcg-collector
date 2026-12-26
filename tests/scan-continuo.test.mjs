// Leitura AUTOMÁTICA e lista da sessão do scanner (src/scan.js) — o "modo
// ManaBox": a carta entra no quadro, é lida sozinha, vai pra lista; a pessoa
// revisa e adiciona tudo de uma vez.
//
// O que se trava aqui:
//   - as medidas do quadro (luz, reflexo, contraste, movimento), que valem igual em
//     qualquer luz;
//   - a máquina de estados do disparo: lê quando PARA, na mão e na penumbra também, e não
//     lê a mesma carta duas vezes — só volta a ler quando ela sai do quadro;
//   - a mesma carta que volta a ser lida (um reflexo passou) não é mais uma cópia;
//   - duas cartas de moldura igual, trocadas sem a mesa aparecer, são lidas as duas;
//   - a leitura que ninguém pediu não tira o resultado da tela;
//   - a variante que entra na lista pela preferência da sessão;
//   - o laço pausa com folha aberta, falha automática sem código não abre a
//     folha, e a lista guarda só ids, por 24 h.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { rng } from "./lib/carta-sintetica.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const scanSrc = readFileSync(join(here, "..", "src", "scan.js"), "utf8");
// Compilado neste contexto, e não num vm.createContext: lá dentro cada `Math` passa pelo
// objeto global da caixa, e as contas por ponto levavam 17 s em vez de um.
function load() {
  const window = { TCGShared: { t: (k) => k, escapeHtml: String, escapeAttribute: String } };
  const document = { querySelector: () => null, getElementById: () => null }, location = { origin: "https://sleevu.app", search: "" };
  vm.compileFunction(scanSrc, ["window", "document", "location"])(window, document, location);
  return window.TCGScan;
}
const S = load();

// O que a câmera vê na moldura, a 192×264. Cartas: borda clara e uma arte de manchas
// sorteadas, cada semente uma carta. `f(x, y)` dá o cinza de cada ponto.
const W = 192, H = 264, PARADA = S.AUTO.parada;
const mesa = (x, y) => 90 + 8 * Math.sin(x * 0.055 + y * 0.01);
function carta(semente) {
  const r = rng(semente), m = Array.from({ length: 16 * 22 }, () => 40 + 190 * r());
  const arte = (x, y) => {
    const i = Math.floor(x / 12), j = Math.floor(y / 12), u = x / 12 - i, v = y / 12 - j, c = (a, b) => m[b * 16 + a];
    return (c(i, j) * (1 - u) + c(i + 1, j) * u) * (1 - v) + (c(i, j + 1) * (1 - u) + c(i + 1, j + 1) * u) * v;
  };
  return (x, y) => (x < 22 || x >= 170 || y < 28 || y >= 235 ? mesa(x, y) : x < 30 || x >= 162 || y < 36 || y >= 227 ? 215 : arte(x - 22, y - 28));
}
const anda = (f, dx, dy) => (x, y) => f(x - dx, y - dy);
const reflexo = (f, cx, raio) => (x, y) => f(x, y) + 400 * Math.exp(-((x - cx) ** 2 + (y - 130) ** 2) / raio ** 2);
// O quadro com `luz` (1 = sala clara) e o ruído da câmera, outro a cada quadro.
let ruido = 0;
function quadro(f, luz = 1) {
  const q = new Uint8Array(W * H), r = rng(++ruido);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) q[i] = Math.max(0, Math.min(255, f(x, y) * luz + (r() - 0.5) * 6));
  return q;
}
const mede = (q, ant) => S.medirQuadro(S.reduz(q, W, H, 4), 48, 66, ant ? S.reduz(ant, W, H, 4) : null);
const A = carta(5), B = carta(9);

test("a amostra é média, e não pixel solto", () => {
  assert.deepEqual(Array.from(S.reduz(Uint8Array.from([0, 100, 10, 10, 200, 100, 10, 14]), 4, 2, 2)), [100, 11]);
  // É o que segura o movimento da mão: ver a amostra, em src/scan.js.
  assert.match(scanSrc, /ctxAmostra\.drawImage\(video, rec\.sx, rec\.sy, rec\.sw, rec\.sh, 0, 0, 192, 264\);/);
  assert.equal((scanSrc.match(/ctxAmostra\.drawImage\(/g) || []).length, 1, "o laço, a vigia da leitura e a rajada medem a mesma amostra");
});

test("medidas do quadro: luz, reflexo, contraste e movimento", () => {
  const liso = new Uint8Array(48 * 66).fill(95), m = S.medirQuadro(liso, 48, 66, null);
  assert.equal(m.brilho, 95);
  assert.equal(m.contraste, 0);
  assert.equal(m.reflexo, 0);
  assert.ok(Number.isNaN(m.movimento), "sem amostra anterior: nem parada nem mudança");
  assert.equal(S.medirQuadro(liso, 48, 66, liso).movimento, 0);
  const estourada = Uint8Array.from({ length: 48 * 66 }, (_, i) => (i % 48 < 5 ? 255 : 120));
  assert.ok(Math.abs(S.medirQuadro(estourada, 48, 66, null).reflexo - 5 / 48) < 1e-9);
  assert.ok(mede(quadro(A)).contraste > S.AUTO.contraste, "carta tem conteúdo");
  assert.ok(mede(quadro(mesa)).contraste < S.AUTO.contraste, "mesa lisa não tem");
});

test("o movimento vale igual em qualquer luz: a mão que treme fica abaixo, a troca de carta acima", () => {
  for (const luz of [1, 0.5, 0.25]) {
    const a = quadro(A, luz), treme = mede(quadro(anda(A, 1, 1), luz), a).movimento, troca = mede(quadro(B, luz), a).movimento;
    assert.ok(treme < PARADA, `luz ${luz}: o tremor deu ${treme.toFixed(2)}`);
    assert.ok(troca > PARADA * 1.5, `luz ${luz}: a troca deu ${troca.toFixed(2)}`);
    assert.ok(mede(quadro(mesa, luz), quadro(mesa, luz)).movimento < PARADA, `luz ${luz}: o ruído da mesa lisa não é movimento`);
  }
});

test("a cena: a mesma carta se reconhece andando na moldura e no escuro; outra carta e a mesa, não", () => {
  const cena = (f, luz) => S.cenaDe(quadro(f, luz)), a = cena(A);
  assert.ok(S.semelhancaDeCena(a, cena(anda(A, 6, -5))) > 0.8);
  assert.ok(S.semelhancaDeCena(a, cena(A, 0.25)) > 0.8);
  assert.ok(S.semelhancaDeCena(a, cena((x, y) => A(x, y) * (0.4 + (0.6 * x) / W))) > 0.8, "a sombra da mão não troca a carta");
  for (let s = 20; s < 32; s++) assert.ok(S.semelhancaDeCena(a, cena(carta(s))) < S.AUTO.parece, `carta ${s}`);
  assert.ok(S.semelhancaDeCena(a, cena(mesa)) < S.AUTO.parece);
});

// Roda quadros pela máquina de estados, com a leitura acabando na hora. Cada disparo:
// { i, copia (seria a mesma cópia da leitura anterior), cega (saiu sem ver carta) }.
function roda(quadros, o = {}) {
  let st = o.st || { armado: true, parados: 0 }, ant = null;
  const out = [];
  quadros.forEach((q, i) => {
    const m = mede(q, ant);
    ant = q;
    const r = S.passoAuto(st, Object.assign(m, { cena: S.cenaDe(q), imagem: o.imagem !== false, carta: S.temCarta(q, m.brilho) }));
    st = r.st;
    if (!r.disparar) return;
    out.push({ i, copia: S.mesmaCopia(st), cega: st.cega });
    st = S.depoisDeLer(S.cenaDe(q));
  });
  return out;
}
const indices = (d) => d.map((x) => x.i);
// A carta `f` na mão, por `n` quadros: um ponto pra lá, um pra cá.
const naMao = (f, n, luz) => Array.from({ length: n }, (_, i) => quadro(anda(f, [0, 1, 0, -1][i % 4], [0, 0, 1, 1][i % 4]), luz));

test("dispara quando a carta PARA, na mão também, uma vez só enquanto ela fica", () => {
  // O 1º quadro não tem anterior (não conta); depois três parados: dispara no 4º (índice 3).
  assert.deepEqual(indices(roda(naMao(A, 14))), [3]);
  const chegando = [60, 40, 24, 12].map((d) => quadro(anda(A, 0, d)));
  const [d] = indices(roda([...chegando, ...naMao(A, 6)]));
  assert.ok(d >= 6, `leu no quadro ${d}, com a carta ainda chegando`);
});

test("penumbra: a leitura pela imagem aceita metade da luz, e só com uma carta no quadro", () => {
  const brilho = mede(quadro(A, 0.25)).brilho;
  assert.ok(brilho < S.AUTO.brilho && brilho > S.AUTO.penumbra.brilho, `brilho ${brilho.toFixed(0)}`);
  assert.deepEqual(indices(roda(naMao(A, 8, 0.25))), [3]);
  assert.deepEqual(roda(naMao(A, 30, 0.25), { imagem: false }), [], "o leitor de código precisa da luz de antes");
  assert.deepEqual(roda(Array.from({ length: 30 }, () => quadro((x, y) => A(x * 3 + 40, y * 3 + 40), 0.25))), [], "conteúdo sem a borda de uma carta");
  assert.deepEqual(roda(naMao(A, 30, 0.12)), [], "escuro demais até pra imagem");
});

test("troca de carta rearma, e a que entra é outra cópia; mesa lisa não dispara", () => {
  // A (lê) → sai (mesa) → B (para, lê).
  const d = roda([...naMao(A, 6), ...Array.from({ length: 5 }, () => quadro(mesa)), ...naMao(B, 6)]);
  assert.equal(d.length, 2, `esperava duas leituras, deu ${indices(d)}`);
  assert.equal(d[0].i, 3);
  assert.ok(d[1].i >= 11 + 3, "B só depois de parar três vezes");
  assert.equal(d[1].copia, false);
  // Sem a mesa no meio, e no escuro.
  for (const luz of [1, 0.25]) assert.equal(roda([...naMao(A, 6, luz), ...naMao(B, 8, luz)]).length, 2, `luz ${luz}`);
  // Uma segunda carta IGUAL, com a mesa aparecendo entre as duas, também conta.
  const igual = roda([...naMao(A, 6), ...Array.from({ length: 4 }, () => quadro(mesa)), ...naMao(A, 6)]);
  assert.deepEqual(igual.map((x) => x.copia), [false, false]);
  assert.deepEqual(roda(Array.from({ length: 30 }, () => quadro(mesa))), []);
});

test("desarmado (acabou de ler), a mesma carta não é lida de novo, nem com um tranco no celular", () => {
  const st = () => S.depoisDeLer(S.cenaDe(quadro(A)));
  assert.deepEqual(roda(naMao(A, 40), { st: st() }), []);
  const tranco = [14, -10, 7, -4].map((d) => quadro(anda(A, d, d / 2)));
  assert.deepEqual(roda([...naMao(A, 4), ...tranco, ...naMao(A, 12)], { st: st() }), []);
  // Depois de uma foto da galeria não há cena lida: a da câmera começa a contar no 1º
  // quadro, e só a troca de carta rearma.
  const [d, mais] = roda([...naMao(A, 5), ...naMao(B, 7)], { st: S.depoisDeLer(null) });
  assert.ok(d && d.i >= 5 + 3 && !mais);
});

test("duas cartas de moldura igual, trocadas sem a mesa aparecer, são lidas as duas", () => {
  // Como duas de Magic da mesma cor, enchendo a moldura: o que muda é parte do desenho.
  const perto = (f) => (x, y) => f(96 + (x - 96) * 0.76, 132 + (y - 132) * 0.76);
  const uma = perto(A), C = perto(carta(13)), irma = (x, y) => 0.4 * uma(x, y) + 0.6 * C(x, y);
  const foto = S.cenaDe(quadro(uma)), agora = S.cenaDe(quadro(irma)), s = S.semelhancaDeCena(foto, agora);
  assert.ok(s > S.AUTO.parece && s < S.AUTO.quase, `semelhança ${s.toFixed(2)}`);
  const d = roda([...naMao(uma, 6), ...naMao(irma, 8)]);
  assert.equal(d.length, 2, `leituras em ${indices(d)}`);
  assert.equal(d[1].copia, true, "se a leitura der a mesma carta, foi só um pulo: não conta outra");
  // Com a mesa aparecendo depois do pulo, a certeza vence o talvez: é outra cópia.
  const igual = roda([...naMao(uma, 6), quadro(irma), quadro(mesa), quadro(mesa), ...naMao(uma, 8)]);
  assert.deepEqual(igual.map((x) => x.copia), [false, false]);
  // Trocadas durante a leitura da primeira, a segunda é lida logo depois.
  const dep = S.depoisDeLer(foto, agora, false, false, true);
  assert.equal(dep.armado, true);
  assert.equal(S.mesmaCopia(dep), true);
  assert.deepEqual(indices(roda(naMao(irma, 6), { st: dep })), [3]);
  // Um tranco que voltou pro lugar, ou a carta inclinada devagar, não relê.
  assert.equal(S.depoisDeLer(foto, S.cenaDe(quadro(anda(uma, 3, 2))), false, false, true).armado, false);
  assert.equal(S.depoisDeLer(foto, agora, false, false, false).armado, false);
});

test("um reflexo que passa pela carta não é carta nova", () => {
  const passa = (de, ate) => Array.from({ length: Math.round((ate - de) / 7) }, (_, k) => quadro(reflexo(A, de + k * 7, 75)));
  assert.ok(S.semelhancaDeCena(S.cenaDe(quadro(A)), S.cenaDe(quadro(reflexo(A, 92, 75)))) < S.AUTO.parece, "com ele no meio, a cena já não parece a mesma");
  // Entrando e saindo aos poucos, a carta nem é lida de novo.
  assert.deepEqual(indices(roda([...naMao(A, 6), ...passa(-90, 281), ...naMao(A, 8)])), [3]);
  // Aparecendo de repente, é relida, e conta como a mesma cópia.
  const d = roda([...naMao(A, 6), ...passa(-20, 215), ...naMao(A, 8)]);
  assert.ok(d.length > 1, "o reflexo rearmou o laço");
  assert.ok(d.slice(1).every((x) => x.copia), JSON.stringify(d));
});

test("depois da leitura vale a cena de agora; se a carta saiu no meio, a próxima é outra cópia", () => {
  const foto = S.cenaDe(quadro(A)), agora = S.cenaDe(quadro(anda(A, 3, 2))), vazia = S.cenaDe(quadro(mesa));
  const fica = S.depoisDeLer(foto, agora, false, false);
  assert.equal(fica.lida, agora);
  assert.equal(S.mesmaCopia(fica), true);
  const saiu = S.depoisDeLer(foto, S.cenaDe(quadro(B)), true, false);
  assert.equal(saiu.lida, foto);
  assert.equal(S.mesmaCopia(saiu), false);
  assert.equal(S.passoAuto(saiu, Object.assign(mede(quadro(B)), { cena: S.cenaDe(quadro(B)) })).st.armado, true, "a próxima amostra já arma");
  // Foto sem carta: o que aparecer serve, mesmo que a cena mal tenha andado.
  const nada = S.depoisDeLer(vazia, vazia, false, true);
  assert.equal(S.passoAuto(nada, Object.assign(mede(quadro(A)), { cena: foto })).st.armado, true);
  assert.equal(S.passoAuto(nada, Object.assign(mede(quadro(mesa)), { cena: S.cenaDe(quadro(mesa)) })).st.armado, false);
  assert.equal(S.mesmaCopia(nada), false);
  assert.equal(S.passoAuto(S.depoisDeLer(vazia, foto, false, true), Object.assign(mede(quadro(A)), { cena: foto })).st.armado, true, "a carta que chegou durante a leitura da mesa é lida");
});

test("dica do quadro: pouca luz, menos na penumbra em que ele lê sozinho, e reflexo", () => {
  const m = (f, luz, o) => Object.assign(mede(quadro(f, luz)), o);
  assert.equal(S.dicaDoQuadro(m(A)), "");
  assert.equal(S.dicaDoQuadro(m(A, 0.25)), "scan.hint.dark");
  assert.equal(S.dicaDoQuadro(m(A, 0.25, { imagem: true, carta: true })), "");
  assert.equal(S.dicaDoQuadro(m(A, 0.25, { imagem: true, carta: false })), "scan.hint.dark");
  assert.equal(S.dicaDoQuadro(m(A, 0.25, { imagem: false, carta: true })), "scan.hint.dark");
  assert.equal(S.dicaDoQuadro(m(A, 0.12, { imagem: true, carta: true })), "scan.hint.dark");
  assert.equal(S.dicaDoQuadro(m(reflexo(A, 96, 45))), "scan.hint.glare");
});

test("leitura quieta: a que ninguém pediu não tira o resultado da tela nem conta de novo", () => {
  const corpo = (de, ate) => { const i = scanSrc.indexOf(de); return scanSrc.slice(i, scanSrc.indexOf(ate, i)); };
  const ler = corpo("async function ler(fonte, rec, auto) {", "async function buscarManual(");
  // Decidida antes de o estado do laço ser zerado, e nunca no toque.
  assert.match(ler, /repete = auto && mesmaCopia\(estAuto\);\s*quieta = auto && comImagem\(\) && \(repete \|\| estAuto\.cega\) \? [\s\S]*?estAuto = depoisDeLer\(/);
  assert.match(ler, /if \(!quieta\) pintarLendo\(fonte, rec\);/);
  assert.match(corpo("const aviso = (msg) => {", "};"), /if \(quieta\) return;/);
  const entregar = corpo("function entregar(r, auto) {", "function adicionar(");
  const sai = entregar.indexOf("if (quieta && (!achados.length || (denovo && (!emDuvida || incerta)))) return;");
  assert.ok(sai > 0 && sai < entregar.indexOf("resultados = achados;") && sai < entregar.indexOf("funil.n += 1;"), "sai antes de mexer no que está na tela");
  assert.match(entregar, /const denovo = repete && achados\.some\(ehDaUltima\);/);
  // Volta a ser uma leitura como as outras quando há uma carta no quadro que a tela não tem.
  const olhar = corpo("async function olhar(", "async function olharDeNovo(");
  assert.match(olhar, /if \(quieta && r\.contorno && !aMesma && \(doMotor\.length \|\| !repete\)\) quieta\(\);/);
  // Sem o contorno de uma carta, só a certeza que a imagem oficial provar, e isso é visto
  // antes e depois da comparação. No toque a pessoa pediu: vai a mais parecida, em dúvida.
  assert.match(olhar, /semCarta = \(\) => auto && !r\.contorno && !aMesma;\s*if \(semCarta\(\) && r\.estado !== "certo"\) doMotor = \[\];/);
  assert.match(olhar, /perto = await lerNumero\(perto, fonte, q, r\.n\);\s*\}\s*if \(semCarta\(\)\) \{ perto = null; doMotor = \[\]; \}/);
  assert.match(scanSrc, /if \(p && p\.alinhou\) r\.contorno = true;/);
});

test("variante da sessão: padrão, foil/holo e reverse, com volta pra padrão", () => {
  const pk = ["Normal", "Reverse Holofoil"];
  assert.equal(S.varianteDe(pk, "padrao"), "Normal");
  assert.equal(S.varianteDe(pk, "reverse"), "Reverse Holofoil");
  assert.equal(S.varianteDe(pk, "foil"), "Normal", "reverse não é o foil da carta");
  const holo = ["Holofoil", "Reverse Holofoil"];
  assert.equal(S.varianteDe(holo, "foil"), "Holofoil");
  const mtg = ["Normal", "Foil", "Etched"];
  assert.equal(S.varianteDe(mtg, "foil"), "Foil");
  assert.equal(S.varianteDe(mtg, "reverse"), "Normal");
  assert.equal(S.varianteDe([], "foil"), "Normal");
  assert.equal(S.varianteDe(undefined, "padrao"), "Normal");
});

test("o laço pausa com folha aberta, e a leitura automática sem código não abre nada", () => {
  // O fundo escurecido aparece com QUALQUER folha aberta, e é ele que o laço olha:
  // folha nova entra na lista e pausa sozinha.
  assert.match(scanSrc, /!fundo\.hidden \|\| document\.hidden/);
  assert.match(scanSrc, /const folhas = \(\) => \[folha, folhaSom, folhaLista, folhaSets, folhaJogos\];/);
  assert.match(scanSrc, /fundo\.hidden = folhas\(\)\.every\(\(f\) => f\.hidden\);/);
  // Qualquer leitura desarma (a do toque também).
  assert.match(scanSrc, /async function ler\(fonte, rec, auto\) \{[\s\S]{0,640}?estAuto = depoisDeLer\(captura && captura\.amostra\.cena\);/);
  // Sem código — ou só com código fraco, que a foto derrubou (2026-11-10) —
  // a leitura automática vira dica, não folha.
  assert.match(scanSrc, /if \(auto && !\(codigo && r\.forte\)\) \{ dicaFalha = t\(r\.imagem \? "scan\.img\.retry" : "scan\.hint\.retry"\); return; \}/);
  // O resumo conta as leituras automáticas.
  const m = /logEvento\("scan_done",\s*\{([\s\S]{0,640}?)\}\)/.exec(scanSrc);
  assert.ok(m && /\bauto: funil\.auto/.test(m[1]), "scan_done sem auto");
});

test("a lista guarda só ids, por 24 h, e adiciona com a condição da sessão", () => {
  assert.match(scanSrc, /const CHAVE_LISTA = "tcg-scan-lista-v1";/);
  const salvar = /function salvarLista\(\) \{[\s\S]*?\n    \}/.exec(scanSrc)[0];
  assert.match(salvar, /itens: lista\.map\(\(it\) => \(\{ g: it\.game, id: it\.card\.id, v: it\.variante, q: it\.qtd, a: it\.adicionadas, c: it\.conferir \? 1 : 0 \}\)\)/);
  assert.doesNotMatch(salvar, /image|canvas|quadro/, "a foto nunca vai pro storage");
  assert.match(scanSrc, /Date\.now\(\) - salvo\.t < 86400000/);
  assert.match(scanSrc, /st\.add\(it\.card\.id, it\.variante, prefCond, q\);/);
});

test("o toque no disparador durante uma leitura quieta não se perde", () => {
  // Ninguém vê a leitura quieta: com o botão desligado, o toque sumia sem explicação. Ele
  // espera, e só é atendido se aquela leitura não tiver mostrado uma carta.
  assert.match(scanSrc, /if \(disparando \|\| quieta\) \{ tocou = true; return; \}/);
  assert.match(scanSrc, /btnLer\.disabled = !auto;/);
  assert.match(scanSrc, /btnLer\.disabled = !quieta;/);
  assert.match(scanSrc, /if \(achados\.length\) tocou = false;/);
  assert.match(scanSrc, /if \(tocou\) \{ tocou = false; await lerAgora\(false\); \}/);
});
