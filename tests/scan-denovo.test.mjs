// OLHAR DE NOVO ANTES DE PERGUNTAR (src/scan.js e src/scan-motor.js): quando o motor não
// sabe qual carta é, a câmera olha outra vez sozinha antes de a dúvida virar pergunta.
//
// O que se trava aqui:
//   - o olhar novo só toma o lugar do que ficou em dúvida se for da MESMA carta: a pessoa
//     pode ter passado pra próxima, e a que estava em dúvida sumiria da lista;
//   - o posto da carta na leitura anterior, que é como se sabe disso;
//   - só a câmera olha de novo, com prazo, e a dúvida de EDIÇÃO não entra;
//   - a carta mexida devagar não é lida duas vezes.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const ler = (arq) => readFileSync(join(here, "..", "src", arq), "utf8").replace(/\r\n/g, "\n");
const scanSrc = ler("scan.js"), motorSrc = ler("scan-motor.js");
const sandbox = { console, document: { querySelector: () => null, getElementById: () => null }, location: { origin: "https://sleevu.app", search: "" } };
sandbox.window = sandbox;
sandbox.window.TCGShared = { t: (k) => k, escapeHtml: String, escapeAttribute: String };
vm.createContext(sandbox);
vm.runInContext(motorSrc, sandbox);
vm.runInContext(scanSrc, sandbox);
const S = sandbox.window.TCGScan, M = sandbox.window.TCGScanMotor;

// Um olhar: o estado, a nota, as primeiras do motor e quantos pulos a cena já tinha dado.
const olhar = (estado, nota, ids, pulos = 0, posto = 1) => ({
  r: { nota, achados: ids.map((id) => ({ jogo: "magic", id })) },
  res: { estado, achados: estado === "nada" ? [] : ids.map((id) => ({ card: { id }, game: "magic" })) },
  pulos, posto
});

test("a mesma carta: sem pulo na cena, entre as primeiras de antes, ou nos 2 % mais parecidos", () => {
  const duvida = olhar("duvida", 0.45, ["a", "b", "c", "d", "e", "f"]);
  assert.equal(S.mesmaCarta(duvida, olhar("certo", 0.7, ["z"])), true, "a cena não pulou: é a carta que estava ali");
  assert.equal(S.mesmaCarta(duvida, olhar("certo", 0.7, ["z"], 1)), false, "pulou, e a de agora não estava em lugar nenhum");
  assert.equal(S.mesmaCarta(duvida, olhar("certo", 0.7, ["e"], 1)), true, "pulou, mas era a 5ª da leitura em dúvida");
  assert.equal(S.mesmaCarta(duvida, olhar("certo", 0.7, ["f"], 1)), false, "a 6ª já não conta");
  assert.equal(S.mesmaCarta(duvida, olhar("certo", 0.7, ["z"], 1, 0.014)), true, "fora da lista, e bem parecida com a foto de antes");
  assert.equal(S.mesmaCarta(duvida, olhar("certo", 0.7, ["z"], 1, 0.03)), false);
  assert.equal(S.mesmaCarta(olhar("nada", 0.3, []), olhar("certo", 0.7, ["z"], 1)), true, "sem carta antes, não há dúvida a perder");
  assert.equal(S.mesmaCarta(duvida, olhar("nada", 0.3, [], 1)), false, "a carta saiu do quadro");
});

test("fica o olhar que diz mais, e nunca o de outra carta", () => {
  const nada = olhar("nada", 0.35, []), duvida = olhar("duvida", 0.45, ["a", "b"]), certo = olhar("certo", 0.44, ["z"]);
  assert.equal(S.olharMelhor(duvida, certo), true, "certo vale mais que dúvida, seja qual for a nota");
  assert.equal(S.olharMelhor(nada, duvida), true);
  assert.equal(S.olharMelhor(duvida, nada), false);
  assert.equal(S.olharMelhor(duvida, olhar("duvida", 0.6, ["z"])), true, "duas dúvidas: a que se pareceu mais com alguma");
  assert.equal(S.olharMelhor(duvida, olhar("duvida", 0.4, ["z"])), false);
  assert.equal(S.olharMelhor(duvida, olhar("certo", 0.8, ["z"], 1)), false, "certa, e de outra carta: a dúvida continua na lista");
});

test("o posto é a fração das cartas do jogo que pontuaram mais, em todos os grupos dele", () => {
  const g = (jogo, ids, notas, pos) => ({ jogo, n: notas.length, ids, pos, nota: (i) => notas[i] });
  const inteiro = g("pokemon", ["a", "b", "c", "d"], [0.1, 0.9, 0.5, 0.3]);
  assert.equal(M.postoDaCarta([inteiro], "pokemon", "b"), 0, "a 1ª");
  assert.equal(M.postoDaCarta([inteiro], "pokemon", "a"), 0.75);
  assert.equal(M.postoDaCarta([inteiro], "magic", "b"), 1, "o mesmo id em outro jogo não é ela");
  assert.equal(M.postoDaCarta([inteiro], "pokemon", "z"), 1, "fora do índice: não dá pra saber");
  // No compacto a nota é por POSIÇÃO, e `pos` diz a linha do id: aqui "c" está na posição 0.
  const compacto = g("pokemon", ["a", "b", "c", "d"], [0.8, 0.2], Uint32Array.from([2, 0]));
  assert.equal(M.postoDaCarta([compacto], "pokemon", "c"), 0);
  assert.equal(M.postoDaCarta([compacto], "pokemon", "a"), 0.5);
  assert.equal(M.postoDaCarta([compacto], "pokemon", "b"), 1, "não está no compacto");
  assert.equal(M.postoDaCarta([inteiro, g("pokemon", ["j"], [0.6])], "pokemon", "c"), 0.4, "conta os outros grupos do jogo (idiomas)");
  // Na busca em todos os jogos, as cartas dos outros diluiriam o posto: 1.000 cartas do
  // mesmo jogo à frente seriam só 0,2 % do catálogo.
  assert.equal(M.postoDaCarta([inteiro, g("magic", ["x", "y"], [0.7, 0.05])], "pokemon", "a"), 0.75, "as de outro jogo ficam fora da conta");
});

test("só a câmera olha de novo, com prazo, e só enquanto não se sabe a carta", () => {
  const i = scanSrc.indexOf("async function olharDeNovo("), corpo = scanSrc.slice(i, scanSrc.indexOf("async function lerPelaImagem("));
  assert.ok(i > 0);
  assert.match(corpo, /while \(o\.res\.estado !== "certo" && segue\(\)\)/, "a dúvida de edição (estado certo) não entra");
  assert.match(corpo, /if \(hora === "chega" \|\| !segue\(\)\) break;/);
  assert.match(corpo, /wrap\.isConnected && !!stream && !document\.hidden && fundo\.hidden/, "para se a pessoa foi pra outra coisa");
  assert.match(corpo, /await rajada\(rec, RAJADA\.auto, tela\)/, "no mesmo canvas: dois quadros 4K vivos derrubam o celular");
  assert.match(scanSrc, /const cena = rec\.galeria \|\| !stream \? null : vigiarCena\(rec, captura && captura\.amostra\);/, "foto da galeria é uma só");
  assert.match(scanSrc, /if \(!quieta && !\(auto && !o\.r\.contorno\)\) o = await olharDeNovo\(/, "sozinho, sem carta no quadro ou relendo a mesma, não pede pra inclinar nada");
  assert.match(scanSrc, /finally \{ if \(cena\) cena\.para\(\); \}/);
});

test("a hora de olhar: quando a imagem mudou e parou, ou de tempos em tempos, e com fim", () => {
  const { parado, assenta, prazo, teto, mudou } = S.DE_NOVO, h = S.horaDeOlhar;
  assert.equal(h(50, parado, false, mudou + 0.1), "olha", "a carta já foi inclinada: não espera o relógio");
  assert.equal(h(50, parado, false, mudou - 0.1), "espera", "a mesma imagem daria a mesma resposta");
  assert.equal(h(50, parado, false, NaN), "espera", "sem a amostra da foto, vale o relógio");
  assert.equal(h(parado, parado, false, 0.1), "olha", "a pessoa não inclinou: tenta assim mesmo");
  assert.equal(h(50, parado, true, 0.9), "espera", "ainda mexendo sairia tremida");
  assert.equal(h(parado + assenta, parado, true, 0.9), "olha", "não para de mexer: a rajada escolhe o quadro mais nítido");
  assert.equal(h(prazo + 50, prazo + 400, false, 0.1), "chega", "parada, e já tentou");
  assert.equal(h(prazo + 50, prazo + 400, false, mudou + 0.1), "olha", "inclinou durante o último olhar: vale mais um");
  assert.equal(h(teto + 1, 0, false, 0.9), "chega");
  assert.equal(h(teto + 1, 0, true, 0.9), "chega");
  assert.ok(teto <= 3500, "a pessoa está esperando");
});

test("depois da leitura o laço automático segue da cena atual, senão lê a mesma carta de novo", () => {
  assert.match(scanSrc, /const saiu = cena\.saidas\(\) !== o\.antes && \(cena\.dupla\(\) \? "dupla" : "saiu"\);\s*estAuto = depoisDeLer\(foto && foto\.cena, agora && agora\.cena, saiu, vazia, cena\.talvez\(\), o\.caixa\);\s*amostraAnt = agora && agora\.g;/);
  // A releitura que não reconheceu a carta que continua ali não é quadro vazio: depois de
  // um quadro vazio, a mesma carta seria outra cópia.
  assert.match(scanSrc, /vazia = !o\.res\.achados\.length && !\(repete && o\.r\.contorno\);/);
});

test("a carta ainda sendo inclinada, lida outra vez pelo laço, não soma mais uma cópia", () => {
  const i = scanSrc.indexOf("function entregar(r, auto) {"), corpo = scanSrc.slice(i, scanSrc.indexOf("function adicionar(tipo, i, btn)"));
  assert.match(corpo, /const mesma = auto && \(denovo \|\| \(Date\.now\(\) < inclinadaAte && /, "só no automático: tocar no disparador é pedir mais uma");
  assert.match(corpo, /inclinadaAte = r\.inclinou \|\| \(mesma && !denovo\) \? Date\.now\(\) \+ FOLGA_INCLINADA : 0;/);
  assert.match(corpo, /if \(mesma\) \{ if \(!emDuvida\) itemAtual = corrigirItem\(itemAtual, achados\[0\], 1\); \}[^\n]*\n\s*else if \(achados\.length\) registrar\(/);
  // Quem é a mesma tem de ser visto antes de o resultado novo tomar o lugar do anterior.
  assert.ok(corpo.indexOf("const mesma = ") < corpo.indexOf("resultados = achados;"));
  assert.match(scanSrc, /o\.res\.inclinou = true;/);
});

test("o worker guarda as notas da leitura em dúvida enquanto a câmera olha de novo", () => {
  assert.match(scanSrc, /antes: antes \? antes\.r\.n : 0/);
  assert.match(motorSrc, /duvida = !m\.antes \? null : ultima && ultima\.n === m\.antes \?/);
  assert.match(motorSrc, /m\.op === "posto" \? posto\(m\)/);
  // O `id` da mensagem é o número do pedido: mandar a carta nele fazia o posto sair sempre
  // 100 % (pego no navegador em 2026-12-25).
  assert.match(scanSrc, /op: "posto", antes: o\.r\.n, jogo: um\.game, carta: um\.card\.id/);
  assert.match(motorSrc, /\}\), m\.jogo, m\.carta\);/);
});

test("durante a leitura, o pulo é a mesma conta do laço, e recomeça da cena nova", () => {
  // A conta em si (a carta da foto saiu do quadro) está em scan-continuo.test.mjs, que também
  // roda a vigia com um reflexo, uma troca e a lanterna no meio.
  const i = scanSrc.indexOf("function vigiarCena(rec, foto) {"), corpo = scanSrc.slice(i, scanSrc.indexOf("function tickAuto(", i));
  assert.ok(i > 0);
  assert.match(corpo, /st = depoisDeLer\(foto && foto\.cena\);/);
  assert.match(corpo, /passoAuto\(st, Object\.assign\(a\.m, \{ cena: a\.cena \}\)\)\.st;\s*if \(st\.armado && !st\.talvez\) \{\s*(?:\/\/[^\n]*\s*)?const mesma = mesmaCopia\(st\) && temCarta\(a\.q, a\.m\.brilho\);\s*pulos \+= 1;\s*if \(!mesma\) saidas \+= 1;\s*dupla = dupla \|\| !!st\.dupla;\s*st = \{ armado: false, lida: a\.cena, base: st\.base, talvez: mesma \};/);
});

test("o relatório do diagnóstico conta cada olhar, e o resumo da sessão quantos resolveram", () => {
  const im = { jogo: "magic", estado: "certo", nota: 0.7, folga: 0.2, passadas: 3, ms: {}, achados: [], olhares: [{ estado: "duvida", nota: 0.45, folga: 0.004, ms: 700, pulos: 0, posto: 1 }, { estado: "certo", nota: 0.7, folga: 0.2, ms: 520, pulos: 1, posto: 0.0037 }] };
  assert.match(S.relatorio({ t: 0, imagem: im }), /olhares duvida 0\.45\/0\.004 700ms · certo 0\.70\/0\.200 520ms pulo 1 posto 0\.37%/);
  for (const campo of ["denovo", "denovoOk"]) assert.ok(S.CONTAGENS.includes(campo), campo);
});
