// Monta a lista de cartas que o coletor de vendas (a extensão do Chrome em
// scripts/precos-vendas/extensao/) busca, a partir do catálogo. Sai um JSON
// pra escolher no popup da extensão ("Escolher lista…"):
//   { jogo, prefixo, nome, sets, cartas: [[chave, número, nome EN, nome JP, set, ano], ...] }
// (Até 2026-12-04 saía window.SLV_CARDS=[...]; pra colar no console antes do
// coletor antigo; o popup ainda aceita esse formato.)
//
//   chave   o id do catálogo sem o prefixo (C01, C400-grand-box-dx): é com ela
//           que scripts/precos-vendas.mjs volta pro id (--prefixo + chave).
//   número  o impresso na carta, que é o que vai na busca e no classificador.
//   set     etiqueta curta da família do set (st1…st7, gb1…gb5, gbdx,
//           glc1…glc3): o classificador descarta anúncio de OUTRO set.
//   ano     ano de lançamento do set: anúncio com outro ano é reimpressão.
//
// Uso:
//   node scripts/precos-vendas/lista.mjs onepiece opcd- opcd-2nd-stage opcd-grand-box ... > lista.json
//   node scripts/precos-vendas/lista.mjs onepiece opcd- --todos-menos opcd-first-stage > lista.json
//   node scripts/precos-vendas/lista.mjs dbc dbc-h01- dbc-h01 > lista.json   (Dragon Ball Carddass, perfil "dbc")
//   node scripts/precos-vendas/lista.mjs dbc dbc- "dbc-h*" --nome dbc > lista.json   (o 本弾 inteiro, 31 sets)
//   node scripts/precos-vendas/lista.mjs naruto nrt- nrt-s01 > lista.json     (Naruto Card Game 2002, perfil "nrtcg")
//   node scripts/precos-vendas/lista.mjs naruto nrt-dc- nrt-dc-s03 > lista.json   (Narutimate Card Battle, perfil "nrtdc")
//   node scripts/precos-vendas/lista.mjs naruto nrt- "nrt-dc-*" "nrt-nf-*" "nrt-nx-*" --nome nrtdc > lista.json   (o Data Carddass inteiro)
//   node scripts/precos-vendas/lista.mjs gcd gcd-wd01- gcd-wd01 > lista.json   (SDガンダム カードダス 本弾, perfil "gcd")
//   node scripts/precos-vendas/lista.mjs hxh hxh-hb- --todos-menos x --nome hxh-hb > lista.json   (HUNTER×HUNTER カードダスハイパーバトル, perfil "hxh")
//   node scripts/precos-vendas/lista.mjs mbc "" "*" --perfil mbc --nome mbc > lista.json   (prefixo vazio: o jogo tem quatro)
//   --nome <nome>  o nome da coleta (vira a pasta da exportação, com a data
//                  no fim); sem ele, o setId quando é um set só.
//
// Correções de cadastro que a busca precisa (2026-12-03, Hyper Battle):
//   - opcd-159 (Gaimon, 4th Stage) está com o número sem o "C"; entre o C158 e
//     o C160 ele é o C159 impresso.
//   - opcd-C113 está com o nome "C113"; o nome em inglês vazio deixa só o
//     japonês valendo (senão o próprio número "batia" como nome).
//   - Carta que divide o número com outra do MESMO set e não tem nome japonês
//     (opcd-S75, "A Journey to The Legend", e o S75 Luffy Pirates) fica de
//     fora: o título do anúncio não diz qual das duas é.
import { readFile } from "node:fs/promises";

const args = process.argv.slice(2);
const iNome = args.indexOf("--nome");
const nomeDado = iNome >= 0 ? args.splice(iNome, 2)[1] : "";
// --perfil <nome>: um leitor do linhas.js (dbsb, nrtscg, sdg…). Com ele o nome
// japonês que o catálogo guarda no `name` também vai na coluna dele.
const iPerfil = args.indexOf("--perfil");
const perfilDado = iPerfil >= 0 ? args.splice(iPerfil, 2)[1] : "";
const [jogo, prefixo, ...resto] = args;
// Prefixo vazio (""): o jogo tem mais de um (mbc: mb-, op-mb-, hxh-mb-, nrt-mb-),
// e a chave da carta é o id inteiro.
if (!jogo || prefixo === undefined || !resto.length) {
  console.error("uso: node scripts/precos-vendas/lista.mjs <jogo> <prefixo> <setId...> | --todos-menos <setId...> [--nome <nome>]");
  process.exit(1);
}
const src = await readFile(new URL(`../../data/${jogo}/cards.js`, import.meta.url), "utf8");
const cartas = JSON.parse(src.slice(src.indexOf("["), src.lastIndexOf("]") + 1)).filter((c) => String(c.id).startsWith(prefixo));
const todosMenos = resto[0] === "--todos-menos";
// "nrt-dc-*" = todo set que começa assim (a linha inteira de um jogo).
const sets = todosMenos ? resto.slice(1) : resto;
const pedido = (id) => sets.some((s) => (s.endsWith("*") ? id.startsWith(s.slice(0, -1)) : s === id));
const escolhidas = cartas.filter((c) => pedido(String(c.setId)) !== todosMenos);

// Perfil do jogo na extensão (scripts/precos-vendas/extensao/perfis.js): o
// jeito de buscar e de ler o número no título. Jogo sem perfil é o Hyper
// Battle, o primeiro, que mora direto no nucleo.js.
//   dbc  Dragon Ball Carddass 本弾 (2026-12-08): número só com dígitos
//        ("1"…"42", igual ao impresso), set = h01…h31 (a ordem do 弾).
//   nrtcg  NARUTO カードゲーム (2026-12-08): número com a categoria ("忍-1",
//          "作-22"), global no jogo inteiro; set = s01…s17 (o volume). O id
//          (nrt-S-001, nrt-saku-5, nrt-N-001…) não é o número: a chave é o
//          id sem o "nrt-", e o número vai à parte, como nos outros perfis.
//   nrtdc  データカードダス ナルティメットカードバトル (2026-12-08), a linha dc
//          do mesmo jogo naruto: número "DN-066" (estreia) ou "DN-001T3"
//          (retorno, com o sufixo); set = cb1…cb8, o 弾 tirado do nome
//          japonês do set ("第３弾"), porque o setId (nrt-dc-s05 é o 第4弾)
//          não segue o 弾 depois das folhas de combo.
//   gcd  SDガンダム カードダス 本弾 (2026-12-09): número só com dígitos, ÚNICO
//        do 第1弾 ao 第13弾 (1–537); set = wd01…wd13 (o 弾). Outras linhas do
//        jogo (外伝 gd, 戦国伝 sg…) recomeçam do 1 e ainda não têm coleta.
//   hxh  HUNTER×HUNTER カードダスハイパーバトル (2026-12-09): número com a letra
//        (C01, S07, N07-2, C-J1, S-K1), ÚNICO nas 6 partes e nas promos; set =
//        p1…p6, gb, jf00…jf02 (o setId sem o "hxh-hb-").
const soDc = escolhidas.length > 0 && escolhidas.every((c) => /^nrt-(?:dc|nf|nx)-/.test(c.setId));
const PERFIL = perfilDado ? perfilDado : jogo === "naruto" && soDc ? "nrtdc" : { dbc: "dbc", naruto: "nrtcg", gcd: "gcd", hxh: "hxh" }[jogo] || "";

// Família do set pelo setId (Hyper Battle): Nth Stage, Grand Box N/DX,
// Grand Line Compilation N. No dbc, a etiqueta é o código do set (h01); no
// Naruto, o volume (s01).
function etiqueta(setId, setJp) {
  if (perfilDado) return prefixo && setId.startsWith(prefixo) ? setId.slice(prefixo.length) : setId.replace(/^[a-z]+-/, "");
  if (PERFIL === "dbc") return setId.replace(/^dbc-/, "");
  if (PERFIL === "gcd") return setId.replace(/^gcd-/, "");
  if (PERFIL === "hxh") return setId.replace(/^hxh-hb-/, "");
  if (PERFIL === "nrtdc") {
    const m = String(setJp || "").normalize("NFKC").match(/ナルティメットカードバトル\s*第\s*(\d+)\s*弾/);
    return m ? "cb" + m[1] : setId.replace(/^nrt-(?:dc-)?/, "");
  }
  if (PERFIL === "nrtcg") return setId.replace(/^nrt-/, "");
  const s = setId.slice(prefixo.length);
  if (s === "first-stage") return "st1";
  let m = s.match(/^(\d)(?:st|nd|rd|th)-stage$/);
  if (m) return "st" + m[1];
  if (s === "grand-box") return "gb1";
  if (s === "grand-box-dx") return "gbdx";
  if ((m = s.match(/^grand-box-(\d)$/))) return "gb" + m[1];
  if ((m = s.match(/^grand-line-compilation-(\d)$/))) return "glc" + m[1];
  return s;
}
const numero = (c) => (PERFIL ? String(c.number) : /^\d+$/.test(c.number) ? "C" + c.number : c.number);

const porNumeroNoSet = {};
for (const c of escolhidas) (porNumeroNoSet[c.setId + "|" + numero(c)] ||= []).push(c);

// Naruto Card Game inteiro (2026-12-10): o número do volume é global, então
// uma carta do extra com o MESMO número de uma do volume (as "-alt": 忍-1,
// 忍-19/20/21, 作-22…) não se separa pelo título; e TR-2003-A (torneio),
// あたり-1 e 忍-1(PS) não aparecem escritos assim nos anúncios. Ficam fora.
const numerosDeVolume = new Set(PERFIL === "nrtcg" ? escolhidas.filter((c) => /^nrt-s\d\d$/.test(c.setId)).map(numero) : []);
// Número com DUAS versões no mesmo volume (a carta e a "-alt": o 赤箔 × 青箔 do
// Vol. 16 e os 2ºs desenhos dos Vols. 13 a 17): o título não diz qual das duas
// é, e a coleta por número trocaria o preço da original pelo da mistura,
// calada. Saem as DUAS; quem faz o preço delas é a coleta das versões
// ("<nome>-versoes-<data>", pela foto de cada anúncio; ver versoes.mjs). A
// regra vem do catálogo, e não das tabelas já coletadas (como foi no começo de
// 11/12/2026): assim vale pra carta que nunca teve venda e pra "-alt" nova.
const temDuasVersoes = (c) => {
  const irmas = porNumeroNoSet[c.setId + "|" + numero(c)];
  return irmas.length > 1 && irmas.some((x) => /-alt$/.test(x.id));
};
const foraNrtcg = (c) => {
  if (PERFIL !== "nrtcg") return "";
  if (/^(?:TR-|あたり-)|\(PS\)$/.test(numero(c))) return "número que os anúncios não escrevem";
  if (!/^nrt-s\d\d$/.test(c.setId) && numerosDeVolume.has(numero(c))) return "mesmo número de uma carta de volume";
  if (temDuasVersoes(c)) return "duas versões no mesmo número: vai pela coleta das versões";
  return "";
};

// Dragon Ball Carddass inteiro (2026-12-25): "BH-8", "E-9" e "C1A" (os
// quebra-cabeças dos sets 15, 16, 24 e 25) não são o número que o título escreve.
const foraDbc = (c) => (PERFIL === "dbc" && !/^\d{1,3}$/.test(numero(c)) ? "número com letra" : "");

const lista = [];
for (const c of escolhidas) {
  if (foraDbc(c)) { console.error(`fora: ${c.id} (${numero(c)}: ${foraDbc(c)})`); continue; }
  if (foraNrtcg(c)) {
    console.error(`fora: ${c.id} (${numero(c)}: ${foraNrtcg(c)})`);
    continue;
  }
  const irmas = porNumeroNoSet[c.setId + "|" + numero(c)];
  // Com um leitor do linhas.js quem separa as irmãs é ele, pelo nome da carta.
  if (!perfilDado && irmas.length > 1 && irmas.some((x) => !x.nameJp)) {
    console.error(`fora: ${c.id} (${numero(c)} repetido no set, sem nome japonês pra separar)`);
    continue;
  }
  // Nome que é só o número ("C113"; no dbc, "No. 12" de carta sem nome) não é nome.
  const en = /^[A-Z]{0,2}\d+$|^No\. \d+$/.test(c.name || "") ? "" : c.name || "";
  lista.push([c.id.slice(prefixo.length), numero(c), en, c.nameJp || "", etiqueta(c.setId, c.setJp), +String(c.setReleaseDate || "").slice(0, 4) || 0]);
}
const setsUsados = [...new Set(escolhidas.map((c) => c.setId))];
console.error(`${lista.length} cartas de ${setsUsados.length} sets`);
const nome = nomeDado || (setsUsados.length === 1 ? setsUsados[0] : `${prefixo}${setsUsados.length}-sets`);
// Uma carta por linha: o diff de duas listas fica legível.
console.log(`{"jogo":${JSON.stringify(jogo)},"prefixo":${JSON.stringify(prefixo)},"nome":${JSON.stringify(nome)},"sets":${JSON.stringify(setsUsados)},${PERFIL ? `"perfil":${JSON.stringify(PERFIL)},` : ""}"cartas":[`);
console.log(lista.map((c) => JSON.stringify(c)).join(",\n"));
console.log("]}");
