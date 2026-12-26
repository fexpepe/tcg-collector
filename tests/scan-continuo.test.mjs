// Leitura AUTOMÁTICA e lista da sessão do scanner (src/scan.js) — o "modo
// ManaBox": a carta entra no quadro, é lida sozinha, vai pra lista; a pessoa
// revisa e adiciona tudo de uma vez.
//
// O que se trava aqui:
//   - as medidas do quadro (luz, reflexo, contraste, movimento), que valem igual em
//     qualquer luz;
//   - a máquina de estados do disparo: lê quando PARA, na mão e na penumbra também, e não
//     lê a mesma carta duas vezes — só volta a ler quando ela sai do quadro;
//   - a mesma carta que volta a ser lida (um reflexo passou, devagar ou depressa, com ou sem um
//     tranco antes, ou no meio da leitura) não é mais uma cópia, e a lanterna acesa em cima
//     dela também não;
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
// `lanterna`: o quadro em que ela acendeu; `duvida`: a tela perguntava qual é a carta.
function roda(quadros, o = {}) {
  let st = o.st || { armado: true, parados: 0 }, ant = null;
  const out = [];
  quadros.forEach((q, i) => {
    if (i === o.lanterna) { st = S.outraLuz(st, o.duvida); ant = null; }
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

// Um reflexo atravessando a carta: de onde até onde, e quantos pontos por amostra.
const passa = (de, ate, passo) => Array.from({ length: Math.round((ate - de) / passo) }, (_, k) => quadro(reflexo(A, de + k * passo, 75)));

test("um reflexo que passa pela carta não é carta nova", () => {
  assert.ok(S.semelhancaDeCena(S.cenaDe(quadro(A)), S.cenaDe(quadro(reflexo(A, 92, 75)))) < S.AUTO.parece, "com ele no meio, a cena já não parece a mesma");
  // Entrando e saindo aos poucos, a carta nem é lida de novo.
  assert.deepEqual(indices(roda([...naMao(A, 6), ...passa(-90, 281, 7), ...naMao(A, 8)])), [3]);
  // Aparecendo de repente e correndo por ela, é relida, e conta como a mesma cópia.
  const d = roda([...naMao(A, 6), ...passa(-20, 281, 21), ...naMao(A, 8)]);
  assert.ok(d.length > 1, "o reflexo rearmou o laço");
  assert.ok(d.slice(1).every((x) => x.copia), JSON.stringify(d));
  // Depressa, a cena anda tanto quanto numa troca, mas nada aparece no lugar da carta.
  for (const passo of [40, 55, 75]) {
    const r = roda([...naMao(A, 6), ...passa(-60, 281, passo), ...naMao(A, 8)]);
    assert.ok(r.length > 1 && r.slice(1).every((x) => x.copia), `de ${passo} em ${passo}: ${JSON.stringify(r)}`);
  }
});

// A de cima da pilha saindo pro lado, já `d` pontos fora do lugar; embaixo tem outra igual.
const pilha = (d) => (x, y) => (x - d >= 22 && x - d < 170 && y >= 28 && y < 235 ? A(x - d, y) : A(x, y));

test("outra coisa no lugar da carta: a mesa e a pilha, sim; ela andando, girando de leve ou com luz em cima, não", () => {
  const cena = (f, luz) => S.cenaDe(quadro(f, luz)), a = cena(A), outra = (f, luz) => S.outraCoisa(a, cena(f, luz)), T = S.AUTO.outra;
  const gira = (graus) => { const c = Math.cos(graus / 57.3), s = Math.sin(graus / 57.3); return (x, y) => A(96 + (x - 96) * c + (y - 132) * s, 132 - (x - 96) * s + (y - 132) * c); };
  const mesma = { parada: [A], andou: [anda(A, 30, -12)], girou: [gira(8)], reflexo: [reflexo(A, 92, 75)], canto: [reflexo(A, 40, 75)], lanterna: [acesa(A)], escuro: [A, 0.25] };
  for (const [nome, f] of Object.entries(mesma)) assert.ok(outra(...f) <= T, `${nome}: ${outra(...f).toFixed(2)}`);
  assert.ok(outra(mesa) > 3 * T, `mesa: ${outra(mesa).toFixed(2)}`);
  assert.ok(outra(pilha(60)) > T, `pilha: ${outra(pilha(60)).toFixed(2)}`);
});

test("a cópia igual que estava embaixo, na pilha, conta", () => {
  for (const passos of [[30, 60, 90, 120, 150], [50, 100, 150]]) {
    assert.deepEqual(roda([...naMao(A, 6), ...passos.map((d) => quadro(pilha(d))), ...naMao(A, 8)]).map((x) => x.copia), [false, false], passos.join());
  }
});

test("o tranco que já passou não faz o reflexo de depois contar outra cópia", () => {
  const trancos = { "vai e volta": [14, -10, 7, -4], "escapa da mão": [26, 0], "volta torto": [30, -10] };
  for (const [nome, passos] of Object.entries(trancos)) {
    const tranco = () => passos.map((d) => quadro(anda(A, d, d / 2)));
    // Meio segundo, um e dois segundos entre um e outro.
    for (const n of [4, 8, 17]) {
      const d = roda([...naMao(A, 6), ...tranco(), ...naMao(A, n), ...passa(-20, 281, 21), ...naMao(A, 8)]);
      assert.ok(d.length > 1 && d.slice(1).every((x) => x.copia), `${nome}, ${n} quadros depois: ${JSON.stringify(d)}`);
    }
    // Esquecer o tranco não é esquecer a troca: a segunda cópia e a outra carta contam.
    const mesa4 = Array.from({ length: 4 }, () => quadro(mesa));
    assert.deepEqual(roda([...naMao(A, 6), ...tranco(), ...naMao(A, 8), ...mesa4, ...naMao(A, 6)]).map((x) => x.copia), [false, false], nome);
    assert.equal(roda([...naMao(A, 6), ...tranco(), ...naMao(A, 4), ...naMao(B, 8)]).length, 2, nome);
  }
});

// A carta com a lanterna do celular acesa: mais luz, e o ponto branco dela no meio.
const acesa = (f) => (x, y) => f(x, y) * 1.5 + 500 * Math.exp(-((x - 96) ** 2 + (y - 132) ** 2) / 55 ** 2);

test("a lanterna acesa com a carta já lida não é carta nova", () => {
  const seq = [...naMao(A, 6), ...naMao(acesa(A), 14)];
  assert.equal(roda(seq).length, 2, "sem o aviso, a luz nova faz ler de novo à toa");
  assert.deepEqual(indices(roda(seq, { lanterna: 6 })), [3]);
  // Com a tela perguntando qual é a carta, a luz nova pode responder: lê, e é a mesma cópia.
  const [, d, mais] = roda(seq, { lanterna: 6, duvida: "carta" });
  assert.ok(d && d.copia && !mais, JSON.stringify(d));
  // Dali em diante, a outra carta e a segunda cópia seguem contando.
  const mesa4 = Array.from({ length: 4 }, () => quadro((x, y) => mesa(x, y) * 1.5));
  for (const f of [B, A]) assert.deepEqual(roda([...seq, ...mesa4, ...naMao(acesa(f), 8)], { lanterna: 6 }).map((x) => x.copia), [false, false]);
});

test("a lanterna não atrapalha quem ainda vai ler", () => {
  const esperando = { armado: true, parados: 2 }, vazia = S.depoisDeLer(S.cenaDe(quadro(A, 0.12)), S.cenaDe(quadro(A, 0.12)), false, true), galeria = S.depoisDeLer(null);
  for (const st of [esperando, vazia, galeria]) assert.equal(S.outraLuz(st, ""), st);
  // Escuro demais, a leitura não achou nada. A luz acende, e ela sai sozinha.
  assert.equal(roda(naMao(acesa(A), 8), { st: vazia, lanterna: 0 }).length, 1);
  // Uma releitura que já ia sair (a cena pulou, e pode ser outra carta) continua de pé.
  const talvez = Object.assign(S.depoisDeLer(S.cenaDe(quadro(A))), { armado: true, talvez: true });
  assert.equal(S.outraLuz(talvez, "").armado, true);
});

// O botão da lanterna e a vigia da cena durante uma leitura, tirados do scanner e rodados com
// a câmera e o relógio do teste. `mostra(f)` troca o que a câmera vê.
function botao(o = {}) {
  const corta = (de, ate) => { const i = scanSrc.indexOf(de), f = scanSrc.indexOf(ate, i); assert.ok(i > 0 && f > i, de); return scanSrc.slice(i, f + ate.length); };
  const relogio = { agora: 1000, fila: null }, atributos = { "aria-pressed": "false" }, clique = {};
  const btnTorch = { getAttribute: (k) => atributos[k], setAttribute: (k, v) => { atributos[k] = v; }, addEventListener: (_, f) => { clique.f = f; } };
  const camera = { f: A, applyConstraints: async () => { if (o.recusa) throw new Error("sem lanterna"); relogio.agora += 200; camera.f = acesa(A); } };
  const api = new Function("S", "btnTorch", "stream", "Date", "setTimeout", "clearTimeout", "amostrar", `
    const { passoAuto, mesmaCopia, outraLuz, diferenca, temCarta, AUTO } = S, CENA_L = 24, CENA_A = 33;
    let calmaAte = 0, amostraAnt = {}, emDuvida = "", dicaQuadro = "Pouca luz", disparando = false, ocupado = ${!!o.lendo}, estAuto = { armado: false, parados: 0, lida: {} };
    const pronto = () => {}, sugerirLanterna = () => {};
    ${corta("function vigiarCena(rec, foto) {", "\n    }")}
    ${corta('btnTorch.addEventListener("click", async () => {', "\n    });")}
    return { vigiarCena, ve: () => ({ calmaAte, amostraAnt, estAuto, dicaQuadro }) };`)(
    S, btnTorch, { getVideoTracks: () => [camera] }, { now: () => relogio.agora }, (f) => { relogio.fila = f; }, () => {},
    (rec, ant) => { const q = quadro(camera.f), g = S.reduz(q, W, H, 4); return { q, g, m: S.medirQuadro(g, 48, 66, ant), cena: S.cenaDe(q) }; });
  const passa = (n) => { for (let i = 0; i < n; i++) { relogio.agora += S.AUTO.intervalo; relogio.fila(); } };
  return Object.assign(api, { relogio, atributos, toca: () => clique.f(), passa, mostra: (f, n) => { camera.f = f; passa(n); } });
}
const fotoDe = (f) => { const q = quadro(f); return { g: S.reduz(q, W, H, 4), cena: S.cenaDe(q) }; };

test("o botão da lanterna avisa o laço, e ele espera a luz assentar", async () => {
  const b = botao(), antes = b.ve().estAuto, indo = b.toca();
  assert.ok(b.ve().calmaAte > b.relogio.agora, "o laço já está parado enquanto a câmera acende");
  await indo;
  assert.equal(b.atributos["aria-pressed"], "true");
  assert.notEqual(b.ve().estAuto, antes);
  assert.equal(b.ve().estAuto.lida, null, "vale a cena que vier");
  assert.equal(b.ve().amostraAnt, null);
  assert.equal(b.ve().dicaQuadro, "", "a dica de pouca luz sai na hora, e não quando o laço voltar");
  assert.ok(b.ve().calmaAte > b.relogio.agora && b.ve().calmaAte <= b.relogio.agora + 1000);
  // O aparelho recusou: nada mudou na cena.
  const r = botao({ recusa: true }), igual = r.ve().estAuto;
  await r.toca();
  assert.equal(r.atributos["aria-pressed"], "false");
  assert.equal(r.ve().estAuto, igual);
});

test("a lanterna acesa no meio de uma leitura não é a carta saindo", async () => {
  const b = botao({ lendo: true }), antes = b.ve().estAuto, cena = b.vigiarCena(null, fotoDe(A));
  b.passa(3);
  await b.toca();
  assert.equal(b.ve().estAuto, antes, "o fim da leitura é que escreve o estado");
  b.passa(12);
  assert.equal(cena.pulos() + cena.saidas(), 0);
  assert.equal(cena.talvez(), true, "se a luz mudou muito a cena, o laço olha de novo, sem somar");
  // Sem o clique, a mesma mudança é um pulo.
  const s = botao({ lendo: true }), solta = s.vigiarCena(null, fotoDe(A));
  s.passa(3); s.mostra(acesa(A), 12);
  assert.equal(solta.pulos(), 1);
});

test("durante a leitura, o reflexo não é a carta saindo, e nenhuma troca passa em branco", () => {
  const com = reflexo(A, 92, 50), forte = reflexo(A, 70, 60);
  for (const [nome, foto, depois] of [["aparece", A, com], ["some", com, A], ["some, e era forte", forte, A]]) {
    const b = botao({ lendo: true });
    b.mostra(foto, 0);
    const cena = b.vigiarCena(null, fotoDe(foto));
    b.passa(3); b.mostra(depois, 6);
    assert.equal(cena.saidas(), 0, nome);
    assert.equal(cena.talvez(), true, nome);
  }
  // Tirada bem no fim da leitura, a cena só andou metade do que anda numa troca. Quem diz que
  // ela saiu é o quadro sem carta, senão a segunda cópia não contava (2026-12-26).
  const tirada = botao({ lendo: true }), vigia = tirada.vigiarCena(null, fotoDe(A));
  tirada.passa(3); tirada.mostra(mesa, 1);
  assert.equal(vigia.saidas(), 1);
  // A carta que saiu dá lugar a outra cópia. Trocada num instante a cena anda pouco: o pulo
  // conta, pra a dúvida da primeira não virar a segunda, e o laço lê de novo no fim.
  for (const passos of [[[mesa, 6]], [[mesa, 3], [B, 6]], [[B, 6]]]) {
    const b = botao({ lendo: true }), foto = fotoDe(A), cena = b.vigiarCena(null, foto);
    b.passa(3);
    for (const [f, n] of passos) b.mostra(f, n);
    assert.ok(cena.pulos() >= 1);
    if (passos[0][0] === mesa) assert.ok(cena.saidas() >= 1);
    const fim = S.depoisDeLer(foto.cena, cena.amostra().cena, cena.saidas() > 0, false, cena.talvez());
    assert.equal(S.passoAuto(fim, Object.assign(cena.amostra().m, { cena: cena.amostra().cena })).st.armado, true);
  }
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
  // Volta a ser uma leitura como as outras quando há uma carta no quadro que a tela não tem.
  const olhar = corpo("async function olhar(", "async function olharDeNovo(");
  assert.match(olhar, /if \(quieta && r\.contorno && !aMesma && \(doMotor\.length \|\| !repete\)\) quieta\(\);/);
  // Sem o contorno de uma carta, só a certeza que a imagem oficial provar, e isso é visto
  // antes e depois da comparação. No toque a pessoa pediu: vai a mais parecida, em dúvida.
  assert.match(olhar, /semCarta = \(\) => auto && !r\.contorno && !aMesma;\s*if \(semCarta\(\) && r\.estado !== "certo"\) doMotor = \[\];/);
  assert.match(olhar, /perto = await lerNumero\(perto, fonte, q, r\.n\);\s*\}\s*if \(semCarta\(\)\) \{ perto = null; doMotor = \[\]; \}/);
  assert.match(scanSrc, /if \(p && p\.alinhou\) r\.contorno = true;/);
});

// Um pedaço do scanner de verdade, com as variáveis dele numa caixa. O que o teste não põe
// na caixa vira uma função que não faz nada.
function naCaixa(vars, de, ate, nome) {
  const i = scanSrc.indexOf(de), f = scanSrc.indexOf(ate, i);
  assert.ok(i > 0 && f > i, de);
  const caixa = new Proxy(vars, { has: (_, k) => typeof k === "string", get: (o, k) => (k in o ? o[k] : k in globalThis ? globalThis[k] : () => {}) });
  return new Function("caixa", `with (caixa) { ${scanSrc.slice(i, f + ate.length)}\n return ${nome}; }`)(caixa);
}

test("voltar de outro app com a carta ainda na frente não conta outra cópia", () => {
  const X = { game: "magic", card: { id: "x" } }, Y = { game: "magic", card: { id: "y" } };
  const cena = () => {
    const v = { repete: false, quieta: null, tocou: false, emDuvida: "", resultados: [X], primario: 0, itemAtual: X, inclinadaAte: 0, voltaAte: Date.now() + 9000, funil: {}, captura: null, trava: null, recentes: [], sugestao: "", estAuto: {}, somou: 0, btnTrava: { classList: { toggle() {} } } };
    v.registrar = (a) => { v.somou += 1; v.itemAtual = a[0]; };
    v.corrigirItem = (it) => it;
    v.entregar = naCaixa(v, "const ehDaUltima = ", "\n    }", "entregar");
    v.le = (h, auto) => { v.entregar({ achados: [h], imagem: true, estado: "certo" }, auto); return v.somou; };
    return v;
  };
  const a = cena();
  assert.equal(a.le(X, true), 0, "é a que já estava lida");
  assert.equal(a.le(X, true), 1, "a folga vale pra primeira carta: a segunda cópia conta");
  assert.equal(cena().le(Y, true), 1, "outra carta conta na hora");
  assert.equal(cena().le(X, false), 1, "no botão, a pessoa pediu mais uma");
  const tarde = cena();
  tarde.voltaAte = Date.now() - 1;
  assert.equal(tarde.le(X, true), 1);
  // O laço viu a carta de antes parada no lugar: a folga acaba ali. Com a mesa na frente, não.
  for (const [f, vazia, acaba] of [[A, false, true], [mesa, true, false]]) {
    const v = { wrap: { isConnected: true }, motorPronto: true, stream: {}, video: { videoWidth: 1 }, ocupado: false, disparando: false, fundo: { hidden: true }, document: { hidden: false }, calmaAte: 0, amostraAnt: null, autoLigado: true, comImagem: () => true, dicaQuadro: "", dicaFalha: "", escuras: 0, btnTorch: {}, voltaAte: 1, setTimeout: () => 0 };
    Object.assign(v, { AUTO: S.AUTO, passoAuto: S.passoAuto, temCarta: S.temCarta, dicaDoQuadro: S.dicaDoQuadro, estAuto: S.depoisDeLer(S.cenaDe(quadro(f)), S.cenaDe(quadro(f)), false, vazia) });
    v.amostrar = (_, ant) => { const q = quadro(f), g = S.reduz(q, W, H, 4); return { q, g, m: S.medirQuadro(g, 48, 66, ant), cena: S.cenaDe(q) }; };
    const tick = naCaixa(v, "function tickAuto() {", "\n    }", "tickAuto");
    for (let i = 0; i < 6; i++) tick();
    assert.ok(!v.estAuto.armado && v.estAuto.parados >= 3, "a cena parou, e o laço espera");
    assert.equal(v.voltaAte, acaba ? 0 : 1);
  }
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
