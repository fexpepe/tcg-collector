// Imagem não regride (scripts/lib/imagem-nao-regride.mjs): a URL de imagem
// nova de uma carta publicada só entra se responder; senão fica a publicada,
// que existe na origem ou no R2. Caso que motivou (09/12/2026): as três Mew
// RGB do 30th, que trocaram a foto do TCGplayer pela URL da TCGdex que dá 404
// e ficaram um mês sem imagem com a foto guardada no R2.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ehArquivoDeCatalogo, jogoDoArquivo, mudancasDeImagem, decideTrocas, confereNovas,
  restauraNasCartas, estadoHttp, consultaDoEspelho, amostraDe
} from "../scripts/lib/imagem-nao-regride.mjs";

const TCGPLAYER = "https://tcgplayer-cdn.tcgplayer.com/product/717607_in_400x400.jpg";
const TCGDEX_404 = "https://assets.tcgdex.net/en/me/30th/R/high.png";
const carta = (id, image, setId = "30th") => ({ id, name: id, setId, set: "30th Celebration", image });
const mapa = (...cartas) => new Map(cartas.map((c) => [c.id, c]));

// estado/noEspelho de mentira: dicionário de URL -> resposta.
const falso = (respostas, espelho = []) => ({
  estado: async (u) => respostas[u] || "falta",
  noEspelho: async (u) => espelho.includes(u)
});

test("arquivo de catálogo: o mesmo recorte do lint-catalog", () => {
  assert.ok(ehArquivoDeCatalogo("data/sets/en/30th.json"));
  assert.ok(ehArquivoDeCatalogo("data/magic/sets/lea.json"));
  assert.ok(ehArquivoDeCatalogo("data/lorcana/cards.js"));
  assert.ok(!ehArquivoDeCatalogo("data/lorcana/pricing.js"));
  assert.ok(!ehArquivoDeCatalogo("data/set-logos/pt/me06.webp"));
  assert.equal(jogoDoArquivo("data/sets/pt/30th.json"), "pokemon");
  assert.equal(jogoDoArquivo("data/naruto/cards.js"), "naruto");
});

test("mudanças: troca de URL, imagem apagada e carta nova; o resto não conta", () => {
  const antes = mapa(carta("a", TCGPLAYER), carta("b", "https://x/b.jpg"), carta("c", ""), carta("d", "https://x/d.jpg"));
  const depois = mapa(carta("a", TCGDEX_404), carta("b", ""), carta("c", "https://x/c.jpg"), carta("d", "https://x/d.jpg"),
    carta("e", "https://x/e.jpg"), carta("f", ""));
  const { trocas, novas } = mudancasDeImagem(antes, depois);
  assert.deepEqual(trocas.map((t) => [t.id, t.velha, t.nova]), [["a", TCGPLAYER, TCGDEX_404], ["b", "https://x/b.jpg", ""]]);
  // "c" já estava publicada sem imagem: ganhar uma não é regressão nem carta nova.
  assert.deepEqual(novas.map((n) => n.id), ["e"]);
});

test("o caso Mew: URL nova dá 404 e a publicada existe — fica a publicada", async () => {
  const trocas = [{ id: "30th-R", velha: TCGPLAYER, nova: TCGDEX_404, setId: "30th" }];
  const d = await decideTrocas(trocas, falso({ [TCGPLAYER]: "ok", [TCGDEX_404]: "falta" }));
  assert.equal(d.restaurar.length, 1);
  assert.equal(d.restaurar[0].motivo, "falta");
  assert.equal(d.aceitas.length, 0);
});

test("URL nova que responde entra", async () => {
  const trocas = [{ id: "x", velha: "https://x/velha.jpg", nova: "https://x/nova.jpg" }];
  const d = await decideTrocas(trocas, falso({ "https://x/nova.jpg": "ok" }));
  assert.deepEqual(d.aceitas.map((t) => t.id), ["x"]);
  assert.equal(d.restaurar.length, 0);
});

test("a publicada vale como reserva também quando só o R2 a tem (a fonte apagou o arquivo)", async () => {
  const trocas = [{ id: "x", velha: "https://x/velha.jpg", nova: "https://x/nova.jpg" }];
  const d = await decideTrocas(trocas, falso({}, ["https://x/velha.jpg"]));
  assert.equal(d.restaurar.length, 1);
});

test("imagem apagada pela fonte volta a publicada", async () => {
  const d = await decideTrocas([{ id: "x", velha: TCGPLAYER, nova: "" }], falso({ [TCGPLAYER]: "ok" }));
  assert.equal(d.restaurar.length, 1);
  assert.equal(d.restaurar[0].motivo, "falta");
});

test("sem reserva: a nova não existe e a velha também não — nada a fazer", async () => {
  const d = await decideTrocas([{ id: "x", velha: "https://x/v.jpg", nova: "https://x/n.jpg" }], falso({}));
  assert.equal(d.semReserva.length, 1);
  assert.equal(d.restaurar.length, 0);
});

test("rede fora (erro dos dois lados, R2 sem a imagem): fica a nova, sem alarde", async () => {
  const d = await decideTrocas([{ id: "x", velha: "https://x/v.jpg", nova: "https://x/n.jpg" }],
    falso({ "https://x/v.jpg": "erro", "https://x/n.jpg": "erro" }));
  assert.equal(d.naoConferidas.length, 1);
  assert.equal(d.semReserva.length, 0);
});

test("nova sem resposta (5xx) e publicada boa: fica a publicada, com motivo erro (não vai pra issue)", async () => {
  const d = await decideTrocas([{ id: "x", velha: "https://x/v.jpg", nova: "https://x/n.jpg" }],
    falso({ "https://x/v.jpg": "ok", "https://x/n.jpg": "erro" }));
  assert.equal(d.restaurar.length, 1);
  assert.equal(d.restaurar[0].motivo, "erro");
});

test("em massa: amostra ruim devolve o jogo inteiro pras publicadas", async () => {
  const trocas = Array.from({ length: 50 }, (_, i) => ({ id: `c${i}`, velha: `https://x/v${i}.jpg`, nova: `https://y/n${i}.jpg` }));
  let pedidos = 0;
  const d = await decideTrocas(trocas, { estado: async () => { pedidos++; return "falta"; }, noEspelho: async () => false, teto: 10, amostra: 5 });
  assert.equal(pedidos, 5, "só a amostra é conferida");
  assert.ok(d.emMassa.restaurou);
  assert.equal(d.restaurar.length, 50);
});

test("em massa: amostra boa aceita a troca inteira", async () => {
  const trocas = Array.from({ length: 50 }, (_, i) => ({ id: `c${i}`, velha: `https://x/v${i}.jpg`, nova: `https://y/n${i}.jpg` }));
  const d = await decideTrocas(trocas, { estado: async () => "ok", noEspelho: async () => false, teto: 10, amostra: 5 });
  assert.equal(d.emMassa.restaurou, false);
  assert.equal(d.aceitas.length, 50);
});

test("amostra espaçada e determinística", () => {
  const itens = Array.from({ length: 10 }, (_, i) => i);
  assert.deepEqual(amostraDe(itens, 5), [0, 2, 4, 6, 8]);
  assert.deepEqual(amostraDe(itens, 20), itens);
});

test("cartas novas: 404 é quebrada, sem resposta não", async () => {
  const novas = [{ id: "a", nova: "https://x/a.jpg" }, { id: "b", nova: "https://x/b.jpg" }, { id: "c", nova: "https://x/c.jpg" }];
  const r = await confereNovas(novas, { estado: async (u) => ({ "https://x/a.jpg": "ok", "https://x/b.jpg": "falta", "https://x/c.jpg": "erro" })[u] });
  assert.deepEqual(r.quebradas.map((n) => n.id), ["b"]);
  assert.equal(r.semResposta, 1);
  assert.equal(r.porAmostra, false);
});

test("remendo: só a carta que ainda tem a imagem nova volta, inclusive sem campo image", () => {
  const cartas = [carta("30th-R", TCGDEX_404), carta("30th-G", "https://outra/curada.jpg"), { id: "z", name: "z" }];
  const porId = new Map([
    ["30th-R", { velha: TCGPLAYER, nova: TCGDEX_404 }],
    ["30th-G", { velha: TCGPLAYER, nova: TCGDEX_404 }],
    ["z", { velha: "https://x/z.jpg", nova: "" }]
  ]);
  assert.equal(restauraNasCartas(cartas, porId), 2);
  assert.equal(cartas[0].image, TCGPLAYER);
  assert.equal(cartas[1].image, "https://outra/curada.jpg");
  assert.equal(cartas[2].image, "https://x/z.jpg");
});

// fetch de mentira: devolve status/headers por método.
const resposta = (status, tipo = "image/jpeg") => ({ status, ok: status >= 200 && status < 300, headers: new Headers({ "content-type": tipo }), body: null });

test("estadoHttp: 2xx imagem ok; 404/410 falta; página HTML falta; 5xx e exceção erro", async () => {
  const com = (r) => ({ fetchFn: async () => (r instanceof Error ? Promise.reject(r) : r) });
  assert.equal(await estadoHttp("https://x/a.jpg", com(resposta(200))), "ok");
  assert.equal(await estadoHttp("https://x/a.jpg", com(resposta(404))), "falta");
  assert.equal(await estadoHttp("https://x/a.jpg", com(resposta(410))), "falta");
  assert.equal(await estadoHttp("https://x/a.jpg", com(resposta(200, "text/html; charset=utf-8"))), "falta");
  assert.equal(await estadoHttp("https://x/a.jpg", com(resposta(503))), "erro");
  assert.equal(await estadoHttp("https://x/a.jpg", com(new Error("rede"))), "erro");
});

test("estadoHttp: 403 é falta no CDN do TCGplayer (produto sem foto) e erro nos outros (bloqueio de robô)", async () => {
  const fetchFn = async () => resposta(403, "application/xml");
  assert.equal(await estadoHttp("https://tcgplayer-cdn.tcgplayer.com/product/99999999_in_400x400.jpg", { fetchFn }), "falta");
  assert.equal(await estadoHttp("https://archives.bulbagarden.net/media/upload/a.png", { fetchFn }), "erro");
});

test("estadoHttp: servidor que recusa HEAD ganha um GET de 1 byte", async () => {
  const metodos = [];
  const fetchFn = async (_u, init) => { metodos.push(init.method); return init.method === "HEAD" ? resposta(405) : resposta(206); };
  assert.equal(await estadoHttp("https://x/a.jpg", { fetchFn }), "ok");
  assert.deepEqual(metodos, ["HEAD", "GET"]);
});

test("espelho: acha pela chave base, baixa o índice uma vez por host e ignora host não espelhado", async () => {
  const pedidos = [];
  const fetchFn = async (u) => {
    pedidos.push(u);
    return { ok: true, json: async () => ({ v: 2, objetos: { "tcgplayer-cdn.tcgplayer.com/product/717607_in_400x400.jpg": [1, "", "2026-11-01", 3, "p", 1] }, faltando: {} }) };
  };
  const noEspelho = consultaDoEspelho({ fetchFn, espelho: "https://espelho/" });
  assert.equal(await noEspelho(TCGPLAYER), true);
  assert.equal(await noEspelho("https://tcgplayer-cdn.tcgplayer.com/product/1_in_400x400.jpg"), false);
  assert.equal(await noEspelho("https://outro.host/a.jpg"), false);
  assert.deepEqual(pedidos, ["https://espelho/_index/tcgplayer-cdn.tcgplayer.com.json"]);
});

test("espelho fora do ar: ninguém tem reserva por ele", async () => {
  const noEspelho = consultaDoEspelho({ fetchFn: async () => { throw new Error("fora"); } });
  assert.equal(await noEspelho(TCGPLAYER), false);
});

// O passo tem que ver o catálogo FINAL: depois do último sync e antes do lint,
// do commit do snapshot e de tudo que lê as imagens (espelho, D1, prerender).
test("deploy: a guarda roda no build completo, depois do último sync e antes do lint", () => {
  const yml = readFileSync(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");
  const passo = yml.indexOf("node scripts/imagem-nao-regride.mjs");
  assert.ok(passo > 0, "o deploy não roda a guarda");
  assert.ok(passo > yml.indexOf("node scripts/build-jump.mjs"), "a guarda precisa rodar depois do último sync (JUMP)");
  assert.ok(passo < yml.indexOf("node scripts/lint-catalog.mjs"), "a guarda precisa rodar antes do lint");
  assert.ok(passo < yml.indexOf("name: Versiona snapshot do catálogo"));
  const bloco = yml.slice(yml.lastIndexOf("- name:", passo), passo);
  assert.match(bloco, /if: env\.RODA_SYNC == 'true'/);
  assert.match(bloco, /GITHUB_TOKEN/);
});
