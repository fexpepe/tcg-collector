// PILHA DE CARTAS IGUAIS na leitura automática do scanner (src/scan.js, 2026-12-27).
//
// Tirar a de cima não muda a cena: a de baixo tem a mesma cara, no mesmo lugar, e a segunda
// só contava em metade das vezes. Quem conta agora é a carta aparecer DUAS vezes no quadro,
// uma parada no lugar e a outra saindo de cima dela (duasNaCena).
//
// O que se trava aqui:
//   - a nota passa do limite com a de cima saindo pra qualquer lado, em qualquer luz, e fica
//     longe dele com a carta sozinha: parada, num tranco, tremida, girada, com reflexo ou com
//     a lanterna acesa. Desenho que se repete na carta também não é a segunda;
//   - no laço, cada carta da pilha conta, depressa e devagar; tranco e reflexo não contam;
//   - a cena guardada acompanha a mão que escorrega, mas não guarda um reflexo;
//   - a espiada no meio do intervalo só procura isso, e só com a cena se mexendo;
//   - a borda da carta vem dos cantos que o motor achou.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { S, scanSrc, W, H, A, B, mesa, carta, anda, reflexo, acesa, pilha, quadro, amostraDe, roda, naMao } from "./lib/cena-do-scanner.mjs";

const T = S.DUAS.nota, CAIXA = [22 / 8, 28 / 8, 170 / 8, 235 / 8]; // a carta de mentira, em pontos da cena
const cena = (f, luz) => S.cenaDe(quadro(f, luz));
const mexida = (graus, escala, f) => { const c = Math.cos(graus / 57.3) / escala, s = Math.sin(graus / 57.3) / escala; return (x, y) => f(96 + (x - 96) * c + (y - 132) * s, 132 - (x - 96) * s + (y - 132) * c); };
// O quadro tremido: a câmera soma o que viu durante a foto, e cada cópia sai apagada.
const tremida = (f, ...ds) => (x, y) => ds.reduce((s, d) => s + f(x - d, y), 0) / ds.length;
// A sombra da mão, que cobre um lado do quadro.
const sombra = (f, forte) => (x, y) => f(x, y) * (1 - forte / (1 + Math.exp((x - 80) / 12)));
// A foto que pegou a câmera em dois lugares: a carta sai duas vezes, com `k` da força na segunda.
const emDois = (f, d, k) => (x, y) => (1 - k) * f(x, y) + k * f(x - d, y);
// A mão que entra por um lado e cobre `ate` pontos do quadro.
const coberta = (f, ate, tom) => (x, y) => { const m = 1 / (1 + Math.exp((W - ate - x) / 4)); return f(x, y) * (1 - m) + tom * m; };
const LADOS = [[36, 0], [75, 0], [105, 0], [-45, 0], [-90, 0], [0, 60], [0, 120], [0, -60], [60, 60], [-60, 80]];

test("com a de cima da pilha saindo, pra qualquer lado, a carta aparece duas vezes", () => {
  for (const semente of [5, 9, 13]) {
    const f = carta(semente), nota = S.duasNaCena(cena(f), CAIXA), solta = S.duasNaCena(cena(f), null);
    for (const d of LADOS) assert.ok(nota(cena(pilha(...d, f))) > 1.5 * T, `carta ${semente}, a ${d}: ${nota(cena(pilha(...d, f))).toFixed(2)}`);
    assert.ok(solta(cena(pilha(75, 0, f))) > 1.5 * T, "sem saber onde é a borda também");
    // Dois terços da carta sem desenho: o liso não diz nada, e não pode enfraquecer o resto.
    const lisa = (x, y) => (f(x, y) !== mesa(x, y) && y > 90 ? 170 : f(x, y)), quase = S.duasNaCena(cena(lisa), CAIXA)(cena(pilha(0, -60, lisa)));
    assert.ok(quase > 2.4 * T, `carta ${semente}, quase toda lisa: ${quase.toFixed(2)}`);
  }
});

test("a carta sozinha não são duas: tranco, tremida, giro, reflexo, lanterna e a mesa vazia", () => {
  for (const semente of [5, 9, 13]) {
    const f = carta(semente), nota = S.duasNaCena(cena(f), CAIXA);
    const casos = {
      parada: [f], escuro: [f, 0.25], mesa: [mesa], "reflexo no meio": [reflexo(f, 92, 75)], "reflexo no canto": [reflexo(f, 40, 75)], lanterna: [acesa(f)], sombra: [sombra(f, 0.5)],
      girou: [mexida(12, 1, f)], "chegou perto": [mexida(0, 1.25, f)], afastou: [mexida(0, 0.8, f)], "tudo junto": [anda(mexida(8, 1.1, f), 20, -15)]
    };
    for (const d of [10, 30, 50, 80]) Object.assign(casos, { [`tranco de ${d}`]: [anda(f, d, d / 2)], [`tremida de ${d}`]: [tremida(f, 0, d)], [`borrada de ${d}`]: [tremida(f, 0, d / 2, d)] });
    for (const d of [30, 50, 80]) for (const k of [0.3, 0.4, 0.5]) casos[`em dois lugares, ${d} e ${k}`] = [emDois(f, d, k)];
    for (const [nome, [g, luz]] of Object.entries(casos)) assert.ok(nota(cena(g, luz)) < T / 2, `carta ${semente}, ${nome}: ${nota(cena(g, luz)).toFixed(2)}`);
    // Quase meio a meio é o pior caso: passa de 0,05, e por isso o limite não pode ser menor.
    assert.ok(nota(cena(emDois(f, 50, 0.45))) < T);
  }
});

test("a luz que muda enquanto a mão mexe não esconde a pilha", () => {
  // A mão faz sombra, e a câmera se ajusta sozinha quando ela entra no quadro.
  const nota = S.duasNaCena(cena(A), CAIXA);
  for (const luz of [0.5, 0.7, 1.3]) {
    for (const d of [[60, 0], [90, 0], [0, 80]]) assert.ok(nota(cena(pilha(...d), luz)) > T, `luz ${luz}, a ${d}: ${nota(cena(pilha(...d), luz)).toFixed(2)}`);
    for (const d of [30, 50]) assert.ok(nota(cena(tremida(A, 0, d), luz)) < T / 2, `luz ${luz}, tremida de ${d}`);
  }
  assert.ok(nota(cena(sombra(pilha(75, 0), 0.45))) > T, "com a sombra da mão no pedaço descoberto");
});

test("o desenho que se repete dentro da carta não é a segunda", () => {
  // Listras: andada de uma, a carta já se parece com ela mesma.
  for (const p of [16, 40, 48, 56]) {
    const listras = (x, y) => (A(x, y) === mesa(x, y) ? mesa(x, y) : 130 + 70 * Math.sin((x * 2 * Math.PI) / p) + 0.15 * (A(x, y) - 130));
    const nota = S.duasNaCena(cena(listras), CAIXA), casos = { parada: listras, "andou uma": anda(listras, p, 0) };
    if (p > 16) Object.assign(casos, { "andou meia": anda(listras, p / 2, 0), escorregou: anda(listras, 6, 4), girou: mexida(3, 1, listras), reflexo: reflexo(listras, 60, 40) });
    for (const [nome, f] of Object.entries(casos)) assert.ok(nota(cena(f)) < T, `listras de ${p}, ${nome}: ${nota(cena(f)).toFixed(2)}`);
  }
});

// A de cima indo embora em `n` amostras, pro lado de `d`; ao contrário, alguém pondo outra.
const saindo = (n, d = [1, 0]) => Array.from({ length: n }, (_, i) => quadro(pilha((160 * d[0] * (i + 1)) / n, (220 * d[1] * (i + 1)) / n)));
const copias = (quadros) => roda(quadros).map((x) => x.copia);

test("cada carta da pilha conta, depressa e devagar", () => {
  // De um terço de segundo a um e meio.
  for (const n of [3, 4, 6, 9, 12]) {
    for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.8, 0.6]]) {
      assert.deepEqual(copias([...naMao(A, 6), ...saindo(n, d), ...naMao(A, 8)]), [false, false], `${n} amostras, pra ${d}`);
      if (n > 3) assert.deepEqual(copias([...naMao(A, 6), ...saindo(n, d).reverse(), ...naMao(A, 8)]), [false, false], `empilhando, ${n} amostras, de ${d}`);
    }
  }
  const pilhaDeQuatro = [0, 1, 2].flatMap(() => [...saindo(6), ...naMao(A, 6)]);
  assert.deepEqual(copias([...naMao(A, 6), ...pilhaDeQuatro]), [false, false, false, false]);
  assert.equal(roda([...naMao(A, 6), ...Array.from({ length: 6 }, (_, i) => quadro(pilha(27 * (i + 1), 0, A, B))), ...naMao(B, 8)]).length, 2, "com outra carta embaixo, ela é lida");
});

test("o tranco não é a pilha: até quase um quarto da moldura, nítido ou tremido, a mesma carta não soma", () => {
  // Pela conta de antes, que ficava baixa por causa da pilha, os de 38 e 44 contavam mais uma.
  for (const semente of [5, 9, 33]) {
    const f = carta(semente), nitido = (d) => quadro(anda(f, d, d / 3)), treme = (d) => quadro(anda(tremida(f, 0, d / 2), d / 2, d / 6));
    for (const longe of [20, 32, 38, 44]) {
      for (const n of [1, 3, 5]) {
        for (const mexe of [nitido, treme]) {
          const passos = Array.from({ length: n }, (_, i) => longe * Math.sin((Math.PI * (i + 1)) / (n + 1)));
          const d = copias([...naMao(f, 6), ...passos.map(mexe), ...naMao(f, 10)]);
          assert.ok(d.slice(1).every(Boolean), `carta ${semente}, ${longe} em ${n}, ${mexe.name}: ${d}`);
        }
      }
    }
  }
});

test("a mão que cobre a carta por um instante e sai também não é a pilha", () => {
  for (const semente of [5, 9]) {
    const f = carta(semente);
    for (const [ate, n, tom] of [[110, 3, 40], [120, 2, 80], [120, 3, 200], [150, 4, 60]]) {
      const vai = Array.from({ length: n }, (_, i) => (ate * (i + 1)) / n + 20), passa = [...vai, ate + 20, ate + 20, ...vai.slice(0, -1).reverse()];
      assert.ok(copias([...naMao(f, 6), ...passa.map((x) => quadro(coberta(f, x, tom))), ...naMao(f, 10)]).slice(1).every(Boolean), `carta ${semente}, ${ate} em ${n}`);
    }
  }
});

test("a cena guardada acompanha a mão, e não guarda o reflexo", () => {
  const anda3 = (st, f) => { let ant = null; for (let i = 0; i < 5; i++) { const a = amostraDe(quadro(f), ant); ant = a.g; st = S.passoAuto(st, Object.assign(a.m, { cena: a.cena })).st; } return st; };
  const st = S.depoisDeLer(cena(A), null, false, false, false, CAIXA), foi = anda(A, 9, -7), limpa = anda3(st, foi);
  assert.ok(!limpa.armado && limpa.base.cena !== st.base.cena, "a carta escorregou e parou: vale a cena de agora");
  assert.equal(limpa.base.caixa, CAIXA);
  const torta = anda(mexida(3, 1, A), 9, -7);
  assert.notEqual(anda3(st, torta).base.cena, st.base.cena, "girou um pouco também");
  // A lanterna muda a luz: vale a primeira cena com ela acesa, e a carta está onde estava.
  const luz = amostraDe(quadro(acesa(A)), null), acendeu = S.passoAuto(S.outraLuz(st, ""), Object.assign(luz.m, { cena: luz.cena })).st;
  assert.equal(acendeu.base.cena, luz.cena);
  assert.equal(acendeu.base.caixa, CAIXA);
  // Com um reflexo leve em cima ela ainda é a mesma carta, mas ele vai embora, e o que está
  // embaixo dele não pode passar por outra.
  const leve = reflexo(A, 60, 38), s = S.semelhancaDeCena(cena(A), cena(leve));
  assert.ok(s > S.AUTO.quase && s < S.AUTO.limpa, `semelhança ${s.toFixed(2)}`);
  const suja = anda3(st, leve);
  assert.ok(!suja.armado && suja.parados >= S.AUTO.quadros);
  assert.equal(suja.base.cena, st.base.cena);
  // Escorregada de pouco em pouco até longe, a pilha ainda conta.
  const longe = [4, 8, 12, 16, 20, 24].flatMap((d) => [0, 1, 2, 3].map(() => quadro(anda(A, d, d / 2))));
  const saiDali = [30, 60, 90, 120, 150].map((d) => quadro(anda(pilha(d), 24, 12)));
  assert.deepEqual(copias([...naMao(A, 6), ...longe, ...saiDali, ...Array.from({ length: 8 }, () => quadro(anda(A, 24, 12)))]), [false, false]);
});

test("depois de contar que são duas, a próxima é outra cópia até a leitura dela", () => {
  let st = S.depoisDeLer(cena(A), null, false, false, false, CAIXA);
  assert.equal(S.podeSerDupla(st), true);
  const m = Object.assign(amostraDe(quadro(pilha(70)), S.reduz(quadro(A), W, H, 4)).m, { cena: cena(pilha(70)) });
  assert.ok(m.movimento >= S.AUTO.parada);
  st = S.passoAuto(st, m).st;
  assert.ok(st.dupla && st.armado && !S.mesmaCopia(st));
  assert.equal(S.podeSerDupla(st), false, "já se sabe: não procura mais");
  // Voltou a parecer a mesma cena, e continua valendo. A lanterna acesa agora também não apaga.
  for (let i = 0; i < 2; i++) st = S.passoAuto(st, Object.assign(amostraDe(quadro(A), S.reduz(quadro(A), W, H, 4)).m, { cena: cena(A), imagem: true, carta: true })).st;
  assert.equal(S.mesmaCopia(st), false);
  assert.equal(S.outraLuz(st, ""), st);
  // Parada, a cena nem é olhada: a carta com desenho repetido não tem como enganar.
  const quieta = Object.assign({}, m, { movimento: 0.05 });
  assert.ok(!S.passoAuto(S.depoisDeLer(cena(A), null, false, false, false, CAIXA), quieta).st.dupla);
  // Sem carta na foto lida, ou esperando a primeira, não há o que procurar.
  assert.equal(S.podeSerDupla(S.depoisDeLer(cena(mesa), null, false, true)), false);
  assert.equal(S.podeSerDupla(Object.assign(S.depoisDeLer(cena(A)), { armado: true, pico: 2, outra: true })), false, "a mesa já apareceu: a próxima é outra de todo jeito");
  assert.equal(S.podeSerDupla({ armado: true, parados: 0 }), false);
});

test("se a de cima saiu durante a leitura, a que ficou é outra cópia", () => {
  const foto = cena(A), agora = cena(anda(A, 2, 1)), st = S.depoisDeLer(foto, agora, "dupla", false, false, CAIXA);
  assert.equal(S.mesmaCopia(st), false);
  // A de baixo é igual: pela semelhança, a carta nunca saiu dali.
  assert.equal(S.passoAuto(st, Object.assign(amostraDe(quadro(A), null).m, { cena: agora })).st.armado, true);
  let acendeu = S.outraLuz(st, "");
  for (let i = 0; i < 2; i++) acendeu = S.passoAuto(acendeu, Object.assign(amostraDe(quadro(acesa(A)), null).m, { cena: cena(acesa(A)) })).st;
  assert.ok(acendeu.armado && !S.mesmaCopia(acendeu), "nem a lanterna acesa bem nessa hora apaga isso");
  const saiu = S.depoisDeLer(foto, cena(B), "saiu", false, false, CAIXA);
  assert.equal(!!saiu.dupla, false);
  assert.equal(S.mesmaCopia(saiu), false);
});

// Um laço de verdade do scanner, com a câmera e o relógio do teste: `f(ms)` é o que ela vê.
// `espera`: até a próxima amostra; `vistas`: as que ele já olhou; `cena`: o que a vigia devolve.
function laco(f, nome, chama) {
  const corpo = (de) => { const i = scanSrc.indexOf(de); assert.ok(i > 0, de); return scanSrc.slice(i, scanSrc.indexOf("\n    }", i) + 6); };
  const v = {
    wrap: { isConnected: true }, motorPronto: true, stream: {}, video: { videoWidth: 1 }, ocupado: false, disparando: false, fundo: { hidden: true }, document: { hidden: false }, calmaAte: 0, amostraAnt: null, autoLigado: true,
    comImagem: () => true, dicaQuadro: "", dicaFalha: "", escuras: 0, btnTorch: {}, voltaAte: 0, tmAuto: 0, agora: 0, vistas: [], leu: 0, lerAgora: () => { v.leu += 1; },
    AUTO: S.AUTO, passoAuto: S.passoAuto, mesmaCopia: S.mesmaCopia, depoisDeLer: S.depoisDeLer, temCarta: S.temCarta, dicaDoQuadro: S.dicaDoQuadro, vendoDuas: S.vendoDuas, podeSerDupla: S.podeSerDupla,
    estAuto: S.depoisDeLer(cena(f(0)), null, false, false, false, CAIXA), foto: amostraDe(quadro(f(0)), null),
    amostrar: (_, ant) => { v.vistas.push({ ms: v.agora, ant: !!ant }); return amostraDe(quadro(f(v.agora)), ant); },
    setTimeout: (g, ms, ...a) => { v.fila = () => { v.agora += ms; g(...a); }; v.espera = ms; return 1; }
  };
  v.foto.cena.caixa = CAIXA;
  const caixa = new Proxy(v, { has: (_, k) => typeof k === "string", get: (o, k) => (k in o ? o[k] : k in globalThis ? globalThis[k] : () => {}) });
  v.cena = new Function("caixa", `with (caixa) { ${corpo("function espiar(st, rec) {")}\n${corpo(`function ${nome} {`)}\n return ${chama}; }`)(caixa);
  v.ate = (ms) => { while (v.agora + v.espera <= ms) v.fila(); return v; };
  return v;
}
const esperando = (f) => laco(f, "tickAuto(espia)", "tickAuto()"), lendo = (f) => laco(f, "vigiarCena(rec, foto)", "vigiarCena({}, foto)");
// A de cima passa tão depressa que as duas só se veem no meio de um intervalo.
const I = S.AUTO.intervalo, some = (ms) => (ms < 4 * I ? A : ms < 4.4 * I ? pilha(20) : ms < 4.9 * I ? pilha(85) : A);

test("a espiada: com a cena se mexendo, o laço olha também no meio do intervalo, e só pra isso", () => {
  const parada = esperando(() => A).ate(I * 8);
  assert.deepEqual(parada.vistas.map((x) => x.ms), Array.from({ length: 9 }, (_, i) => i * I), "parada, uma amostra por intervalo");
  const v = esperando(some).ate(4 * I);
  assert.equal(v.espera, I / 2, "a cena se mexeu");
  assert.ok(!v.estAuto.dupla);
  const antes = v.estAuto, amostra = v.amostraAnt;
  v.fila();
  assert.ok(v.estAuto.dupla, "só quem espiou viu as duas");
  assert.equal(v.espera, I / 2, "e a próxima amostra sai na hora dela");
  assert.equal(v.vistas[v.vistas.length - 1].ant, false, "a espiada não mede movimento");
  assert.equal(v.amostraAnt, amostra);
  assert.equal(v.estAuto, antes, "nem conta como amostra do laço");
  v.fila();
  assert.ok(v.estAuto.armado && !S.mesmaCopia(v.estAuto));
  assert.equal(v.espera, I, "já viu as duas: não espia mais");
  // Com uma folha aberta, ou lendo, ninguém olha.
  const p = esperando(some).ate(4 * I), n = p.vistas.length;
  p.ocupado = true;
  p.ate(6 * I);
  assert.equal(p.vistas.length, n);
});

test("durante uma leitura a espiada também vale", () => {
  const v = lendo(some).ate(4 * I);
  assert.equal(v.espera, I / 2);
  assert.equal(v.cena.dupla(), false);
  v.ate(6 * I);
  assert.equal(v.cena.dupla(), true);
  assert.ok(v.cena.saidas() > 0, "a de baixo é outra cópia");
  const quieta = lendo(() => A).ate(6 * I);
  assert.deepEqual([quieta.cena.dupla(), quieta.cena.saidas(), quieta.espera], [false, 0, I]);
});

test("a borda da carta vem dos cantos que o motor achou", () => {
  // Um quadro de 1200×1600, o recorte da cena, e o pedaço que o motor recebeu, na metade do tamanho.
  const rec = { sx: 300, sy: 340, sw: 600, sh: 825 }, de = [100, 120, 0.5, 0.5], px = (x, y) => [(x - de[0]) * de[2], (y - de[1]) * de[3]];
  const quad = [...px(350, 400), ...px(840, 410), ...px(850, 1100), ...px(340, 1090)].map(Number);
  const [x0, y0, x1, y1] = S.caixaDoMotor(quad, de, rec), perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
  perto(x0, (40 / 600) * 24); perto(y0, (60 / 825) * 33); perto(x1, (550 / 600) * 24); perto(y1, (760 / 825) * 33);
  // A carta que passa do recorte é cortada nele.
  assert.deepEqual(S.caixaDoMotor([...px(0, 0), ...px(1200, 0), ...px(1200, 1600), ...px(0, 1600)], de, rec), [0, 0, 24, 33]);
  // Sem o motor, a borda achada na própria amostra; sem nenhuma, null.
  const [a, b, c, d] = S.cartaNaCena(quadro(A), 120);
  for (const [u, w] of [[a, CAIXA[0]], [b, CAIXA[1]], [c, CAIXA[2]], [d, CAIXA[3]]]) assert.ok(Math.abs(u - w) < 1, `${u.toFixed(1)} perto de ${w.toFixed(1)}`);
  assert.equal(S.cartaNaCena(quadro(mesa), 90), null);
  assert.equal(S.depoisDeLer(Object.assign(cena(A), { caixa: CAIXA })).base.caixa, CAIXA);
  // Na leitura: a do motor quando ele viu a borda de uma carta, senão a da foto.
  assert.match(scanSrc, /caixa: r\.contorno \? caixaDoMotor\(r\.quad, q\.de, rec\) : null/);
  assert.match(scanSrc, /amostra\.cena\.caixa = cartaNaCena\(amostra\.q, amostra\.m\.brilho\);/);
});
