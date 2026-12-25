// Link antigo que leva o ID de uma carta ou de um set aposentado, na borda
// (functions/_lib/aposentados.js, 25/12/2026): o "compartilhar" do app
// (/games/<jogo>/_id/<id>) e o link de set (/detail?type=set&…).
//
// O endereço com o NOME da carta já era resolvido pelo registro do 301 (que o
// tests/set-japones-repetido.test.mjs confere). Estes dois procuram o set pelo
// nome, e o nome do svpj japonês, "SV-P Promotional Cards", continua no ar no set
// chinês: sem o de-para, o link da carta japonesa abria o chinês, sem a carta.
//
// Roda o onRequestGet de verdade das duas rotas com um env.ASSETS de mentira. O
// de-para também é de mentira, no formato do data/card-id-merges.json: o de
// verdade é conferido, id por id, no outro arquivo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequestGet as detail } from "../functions/detail.js";
import { onRequestGet as games } from "../functions/games/[[path]].js";
import { pedidoDeHoje } from "../functions/_lib/aposentados.js";

const NOME = "SV-P Promotional Cards";
const carta = (id, number, name, nameEn, set, language) => ({ id, number, name, nameEn, set, language, setTotal: "288" });
const MERGES = {
  sets: [
    { from: "svpj", to: "SV-P", lang: "ja", repetido: true },
    { from: "swsh12.5tg", to: "swsh12tg", lang: "en" },
    { from: "cel30", to: "30th", lang: "en" }
  ],
  prefixes: { svpj: "SV-P", cel30: "30th" },
  // A exceção do set, e uma carta juntada em outra do MESMO set.
  cards: { "svpj-057-ja": "SV-P-057-zh-tw", "mep-89": "mep-089" }
};
const ARQUIVOS = {
  "/detail.html": "<!doctype html><title>Detalhe</title>",
  "/data/card-id-merges.json": MERGES,
  "/data/game-pages/pokemon.json": {
    s: {
      "sv-p": { n: "SV-Pプロモカード", f: ["data/sets/ja/SV-P.json"] },
      "sv-p-2": { n: "特典卡 朱&紫", f: ["data/sets/zh-tw/SV-P.json"] },
      "sv-p-promotional-cards": { n: NOME, f: ["data/sets/zh-cn/SV-PC.json"] },
      "mep-black-star-promos": { n: "MEP Black Star Promos", f: ["data/sets/en/mep.json"] },
      "30th-celebration": { n: "30th Celebration", f: ["data/sets/en/30th.json"] },
      "trainer-gallery": { n: "Trainer Gallery", f: ["data/sets/en/swsh12tg.json"] },
      "galeria-de-treinador": { n: "Galeria de Treinador", f: ["data/sets/pt/swsh12tg.json"] }
    }
  },
  "/data/sets/ja/SV-P.json": [
    carta("SV-P-001-ja", "001", "ピカチュウ", "Pikachu", "SV-Pプロモカード", "ja"),
    carta("SV-P-057-ja", "057", "ボタン", "Penny", "SV-Pプロモカード", "ja")
  ],
  "/data/sets/zh-tw/SV-P.json": [carta("SV-P-057-zh-tw", "057", "臺北的皮卡丘", "Taipei's Pikachu", "特典卡 朱&紫", "zh-tw")],
  "/data/sets/zh-cn/SV-PC.json": [carta("SV-PC-001-zh-cn", "001", "皮卡丘", "Pikachu", NOME, "zh-cn")],
  "/data/sets/en/mep.json": [carta("mep-089", "089", "Mega Zeraora ex", "", "MEP Black Star Promos", "en")],
  "/data/sets/en/30th.json": [carta("30th-001", "001", "Exeggcute", "", "30th Celebration", "en")],
  "/data/sets/en/swsh12tg.json": [], "/data/sets/pt/swsh12tg.json": []
};
const LINK = encodeURIComponent(NOME);

// O destino do link: "301 /games/…", "302 /games/…" ou "200" (a casca do app).
async function pede(caminho, { fora = [] } = {}) {
  const env = { ASSETS: { async fetch(pedido) {
    const p = new URL(pedido instanceof Request ? pedido.url : String(pedido)).pathname;
    const corpo = fora.includes(p) ? undefined : ARQUIVOS[p];
    if (corpo === undefined) return new Response("não achou", { status: 404 });
    const texto = typeof corpo === "string";
    return new Response(texto ? corpo : JSON.stringify(corpo), { headers: { "content-type": texto ? "text/plain" : "application/json" } });
  } } };
  const url = new URL(caminho, "https://sleevu.app"), request = new Request(url);
  const r = url.pathname.startsWith("/games/")
    ? await games({ env, request, params: { path: url.pathname.split("/").slice(2) }, waitUntil() {}, next: async () => new Response("next") })
    : await detail({ env, request });
  const loc = r.headers.get("location");
  return `${r.status}${loc ? ` ${loc.replace("https://sleevu.app", "")}` : ""}`;
}

test("compartilhar com id aposentado: 301 na carta de hoje, e não no set que herdou o nome", async () => {
  assert.equal(await pede(`/games/pokemon/_id/svpj-001-ja?setName=${LINK}`), "301 /games/pokemon/sv-p/pikachu-001-288-jp");
  // A exceção mora em outro idioma, e não vira a carta de mesmo número.
  assert.equal(await pede(`/games/pokemon/_id/svpj-057-ja?setName=${LINK}`), "301 /games/pokemon/sv-p-2/taipei-s-pikachu-057-288-zh");
  // Sem o nome do set, ou com um nome que saiu do catálogo, o id basta.
  assert.equal(await pede("/games/pokemon/_id/svpj-001-ja"), "301 /games/pokemon/sv-p/pikachu-001-288-jp");
  assert.equal(await pede("/games/pokemon/_id/cel30-001?setName=Nome%20Antigo"), "301 /games/pokemon/30th-celebration/exeggcute-001-288");
  // Juntada em outra do mesmo set.
  assert.equal(await pede("/games/pokemon/_id/mep-89?setName=MEP%20Black%20Star%20Promos"), "301 /games/pokemon/mep-black-star-promos/mega-zeraora-ex-089-288");
});

test("compartilhar com id que vale, ou que nunca existiu, segue como era", async () => {
  assert.equal(await pede(`/games/pokemon/_id/SV-PC-001-zh-cn?setName=${LINK}`), "301 /games/pokemon/sv-p-promotional-cards/pikachu-001-288-zh");
  assert.equal(await pede(`/games/pokemon/_id/nada-1?setName=${LINK}`), "302 /games/pokemon/sv-p-promotional-cards");
  assert.equal(await pede("/games/pokemon/_id/nada-1"), "302 /games/pokemon");
  // O número não existe no set que ficou: vai pro set do nome, sem inventar carta.
  assert.equal(await pede(`/games/pokemon/_id/svpj-999-ja?setName=${LINK}`), "302 /games/pokemon/sv-p-promotional-cards");
  // Id com cara de propriedade de objeto não vira carta nem derruba a borda.
  assert.equal(await pede("/games/pokemon/_id/constructor"), "302 /games/pokemon");
});

test("link de set aposentado: o set de hoje, no idioma do que saiu", async () => {
  assert.equal(await pede(`/detail?type=set&name=${LINK}&setId=svpj&region=japanese`), "301 /games/pokemon/sv-p");
  assert.equal(await pede(`/detail?type=set&name=${LINK}&setId=svpj`), "301 /games/pokemon/sv-p");
  assert.equal(await pede("/detail?type=set&setId=svpj"), "301 /games/pokemon/sv-p");
  // A região do link vence a do set que saiu.
  assert.equal(await pede("/detail?type=set&setId=swsh12.5tg"), "301 /games/pokemon/trainer-gallery");
  assert.equal(await pede("/detail?type=set&setId=swsh12.5tg&region=portuguese"), "301 /games/pokemon/galeria-de-treinador");
  // Quem aponta pro set chinês, por nome ou por id, continua nele.
  assert.equal(await pede(`/detail?type=set&name=${LINK}`), "301 /games/pokemon/sv-p-promotional-cards");
  assert.equal(await pede(`/detail?type=set&name=${LINK}&setId=SV-PC`), "301 /games/pokemon/sv-p-promotional-cards");
});

test("link de set com a carta aposentada: quem manda é a carta", async () => {
  assert.equal(await pede(`/detail?type=set&name=${LINK}&setId=svpj&region=japanese&card=svpj-001-ja`), "301 /games/pokemon/sv-p/pikachu-001-288-jp");
  assert.equal(await pede(`/detail?type=set&name=${LINK}&setId=svpj&region=japanese&card=svpj-057-ja&game=pokemon`), "301 /games/pokemon/sv-p-2/taipei-s-pikachu-057-288-zh");
  assert.equal(await pede(`/detail?type=set&name=${LINK}&card=svpj-001-ja`), "301 /games/pokemon/sv-p/pikachu-001-288-jp", "sem o setId, o id da carta diz o set");
  assert.equal(await pede("/detail?type=set&name=MEP%20Black%20Star%20Promos&setId=mep&card=mep-89"), "301 /games/pokemon/mep-black-star-promos/mega-zeraora-ex-089-288");
});

test("sem o de-para no ar, nada quebra: vale o que o link diz, como antes", async () => {
  const fora = ["/data/card-id-merges.json"];
  assert.equal(await pede(`/games/pokemon/_id/svpj-001-ja?setName=${LINK}`, { fora }), "302 /games/pokemon/sv-p-promotional-cards");
  assert.equal(await pede(`/games/pokemon/_id/SV-P-001-ja?setName=${encodeURIComponent("SV-Pプロモカード")}`, { fora }), "301 /games/pokemon/sv-p/pikachu-001-288-jp");
  assert.equal(await pede("/detail?type=set&name=30th%20Celebration&card=30th-001", { fora }), "301 /games/pokemon/30th-celebration/exeggcute-001-288");
  assert.equal(await pede("/detail?type=set&setId=svpj", { fora }), "200");
  const pedido = { game: "pokemon", name: NOME, setId: "svpj", region: "", card: "" };
  assert.deepEqual(pedidoDeHoje(pedido, null), pedido);
});
