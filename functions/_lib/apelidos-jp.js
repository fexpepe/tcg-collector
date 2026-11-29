// Apelidos em romaji das cartas japonesas ("sasuke" acha うちはサスケ).
//
// Até 2026-11-28 isto morava no src/shared.js (JP_NAME_ALIASES + jpNameAliases,
// ~1,8 KB comprimido) e o cardSearchHaystack varria a tabela inteira em TODA
// carta de TODO jogo, em toda página. O teto do núcleo estava a 100% e isso é
// dado de catálogo, não código de tela: agora a tabela vive aqui, o build
// calcula o texto UMA vez por carta e o grava no campo `apelidos` (termos em
// romaji separados por espaço, só nas cartas que casam). O cardSearchHaystack
// só junta `card.apelidos` ao resto do texto.
//
// Regra do campo: é função do `name` + `nameJp` da carta, do JOGO dela e (nos
// jogos de várias séries) do prefixo do id, e de nada mais. Por isso o escritor
// comum (sync-common.mjs#writeGameCatalog e o merge-catalogs do Pokémon)
// recalcula em toda gravação: carta que ganhou ou perdeu o nome em japonês
// ganha ou perde o campo sozinha, sem ninguém lembrar de tocá-lo.
//
// Cada bloco da tabela vale só nos jogos da franquia dele (2026-11-29). A
// tabela casa PEDAÇO do nome, e pedaço de katakana é comum: até ali リー ("lee")
// casava em qualquer nome com esse som, ロー ("law") em ヌマクロー, ゴン ("gon")
// em フライゴン e ドギラゴン, ゾロ ("zoro") em ゾロア. Eram 5.136 cartas com
// apelido de personagem que não é do jogo delas (Duel Masters 2.840, Pokémon
// japonês e chinês 1.202, Gundam War 558, Dragon Ball, Saint Seiya... e até o
// "nami" de One Piece na Tsunami do Naruto), e buscar "zoro" no Pokémon
// trazia o Zorua. Agora Naruto só nos jogos do Naruto, One Piece só no One
// Piece e Hunter×Hunter só no HxH; o Miracle Battle e o Carddass Masters, que
// juntam séries num jogo só, decidem pela série da carta (franquiasDaCarta).
//
// Mora em functions/_lib (e não em scripts/lib) porque a BORDA também usa: o D1
// não tem `nameJp` nem a coluna de apelidos, e a Coleção, o Portfólio, o Painel,
// os Fichários e o Explorar recebem as cartas de /api/collection, não dos
// chunks. Antes do pacote o cliente calculava os apelidos do `name` que a borda
// devolve (japonês nos vintage); agora a /api/collection acrescenta o campo
// calculado do mesmo `name`. Sem ISSO a busca em romaji sumia dessas telas em
// produção (em desenvolvimento a borda responde 405 e as telas caem nos chunks,
// que já têm o campo). Os scripts do build importam daqui (o caminho contrário
// já existe: scripts/prerender-catalog.mjs importa functions/_lib/slug-carta.js).
// Sem dependência de Node: roda na borda.
//
// A busca da borda (functions/api/search.js, D1) NUNCA teve os apelidos e segue
// sem eles: o resultado dela não é refiltrado no cliente pelo texto.
//
// A tabela é a do shared.js, sem mudar uma entrada, agora em três blocos (um
// por franquia); JP_NAME_ALIASES junta os três na ordem de antes e o
// tests/apelidos-jp.test.mjs trava a tabela.

const NARUTO = [
  ["naruto", ["ナルト"]], ["sasuke", ["サスケ"]], ["sakura", ["サクラ", "春野"]],
  ["kakashi", ["カカシ"]], ["lee", ["リー"]], ["rock", ["ロック"]],
  ["neji", ["ネジ"]], ["hinata", ["ヒナタ"]], ["gaara", ["我愛羅"]],
  ["shikamaru", ["シカマル"]], ["ino", ["山中いの"]], ["choji", ["チョウジ"]], ["chouji", ["チョウジ"]],
  ["kiba", ["キバ", "犬塚"]], ["shino", ["油女", "シノ"]], ["temari", ["テマリ"]],
  ["kankuro", ["カンクロウ"]], ["tsunade", ["綱手"]], ["jiraiya", ["自来也"]],
  ["orochimaru", ["大蛇丸"]], ["itachi", ["イタチ"]], ["kisame", ["鬼鮫", "干柿"]],
  ["zabuza", ["再不斬", "桃地"]], ["haku", ["白"]], ["guy", ["マイト", "ガイ"]], ["gai", ["ガイ"]],
  ["kabuto", ["薬師", "カブト"]], ["anko", ["アンコ", "みたらし"]], ["shizune", ["シズネ"]],
  ["kimimaro", ["君麻呂"]], ["tayuya", ["多由也"]], ["asuma", ["アスマ", "猿飛"]],
  ["tenten", ["テンテン"]], ["hokage", ["火影"]], ["akatsuki", ["暁"]],
  ["rasengan", ["螺旋丸"]], ["chidori", ["千鳥"]], ["sharingan", ["写輪眼"]], ["byakugan", ["白眼"]],
  ["kyuubi", ["九尾"]], ["deidara", ["デイダラ"]], ["sai", ["サイ"]], ["yamato", ["ヤマト"]]
];
const ONE_PIECE = [
  ["luffy", ["ルフィ"]], ["zoro", ["ゾロ", "ロロノア"]], ["nami", ["ナミ"]],
  ["usopp", ["ウソップ"]], ["sanji", ["サンジ"]], ["chopper", ["チョッパー"]],
  ["robin", ["ロビン"]], ["franky", ["フランキー"]], ["brook", ["ブルック"]],
  ["jinbe", ["ジンベエ"]], ["ace", ["エース", "ポートガス"]], ["shanks", ["シャンクス"]],
  ["buggy", ["バギー"]], ["crocodile", ["クロコダイル"]], ["mihawk", ["ミホーク"]],
  ["hancock", ["ハンコック"]], ["blackbeard", ["ティーチ", "黒ひげ"]], ["teach", ["ティーチ"]],
  ["whitebeard", ["白ひげ", "ニューゲート"]], ["marco", ["マルコ"]], ["garp", ["ガープ"]],
  ["sengoku", ["センゴク"]], ["ivankov", ["イワンコフ"]], ["bonney", ["ボニー"]],
  ["kidd", ["キッド"]], ["kid", ["キッド"]], ["drake", ["ドレーク"]], ["law", ["トラファルガー", "ロー"]],
  ["vivi", ["ビビ"]], ["smoker", ["スモーカー"]], ["arlong", ["アーロン"]], ["sabo", ["サボ"]],
  ["monkey", ["モンキー"]], ["gomu", ["ゴムゴム"]], ["merry", ["メリー"]], ["sunny", ["サニー"]]
];
const HXH = [
  ["gon", ["ゴン"]], ["freecss", ["フリークス"]], ["killua", ["キルア"]], ["zoldyck", ["ゾルディック"]],
  ["kurapika", ["クラピカ"]], ["leorio", ["レオリオ"]], ["hisoka", ["ヒソカ"]], ["kuroro", ["クロロ"]],
  ["chrollo", ["クロロ"]], ["lucilfer", ["ルシルフル"]], ["biscuit", ["ビスケット"]], ["bisky", ["ビスケット"]],
  ["kruger", ["クルーガー"]], ["shizuku", ["シズク"]], ["shalnark", ["シャルナーク"]], ["feitan", ["フェイタン"]],
  ["machi", ["マチ"]], ["nobunaga", ["ノブナガ"]], ["uvogin", ["ウボォー"]], ["pakunoda", ["パクノダ"]],
  ["netero", ["ネテロ"]], ["zushi", ["ズシ"]], ["wing", ["ウイング"]], ["kite", ["カイト"]],
  ["ging", ["ジン"]], ["illumi", ["イルミ"]], ["genthru", ["ゲンスルー"]], ["meruem", ["メルエム"]],
  ["nen", ["念"]], ["kurta", ["クルタ"]], ["ryodan", ["旅団"]], ["phantom", ["幻影旅団"]]
];
export const JP_NAME_ALIASES = [...NARUTO, ...ONE_PIECE, ...HXH];

// Os blocos por franquia, na ordem da tabela (o texto sai sempre nessa ordem).
const FRANQUIAS = [["naruto", NARUTO], ["onepiece", ONE_PIECE], ["hxh", HXH]];
const TODAS = FRANQUIAS.map(([f]) => f);

// Jogos de várias séries: a série vem no começo do id da carta. Miracle Battle:
// nrt-mb-/op-mb-/hxh-mb- (ids de quando cada série era um jogo) e as coleções
// "Jヒーロー" (AS, DAS, JS), que juntam as três franquias. Carddass Masters:
// cdm-<franquia>-. O resto desses jogos (Dragon Ball, Toriko, Eva, FMA...) não
// é de nenhuma franquia da tabela.
const SERIE_PELO_ID = [
  [/^(nrt-mb-|cdm-naruto-)/, ["naruto"]],
  [/^op-mb-/, ["onepiece"]],
  [/^(hxh-mb-|cdm-hxh-)/, ["hxh"]],
  [/^mb-(as|das|js)[0-9]/, TODAS]
];

// Franquias cujos apelidos valem pra carta, pelo jogo (o diretório em data/,
// o mesmo slug da coluna `game` do D1). Jogo fora da lista não ganha apelido.
export function franquiasDaCarta(card, jogo) {
  const g = String(jogo || "");
  if (g.startsWith("naruto")) return ["naruto"];       // naruto, narutotc, narutocg, narutoboruto, narutokayou...
  if (g === "onepiece") return ["onepiece"];            // OP TCG, Carddass (opcd-) e 2002 (op2002-)
  if (g === "hxh") return ["hxh"];
  if (g === "jump") return TODAS;                       // promos da Jump, que cruzam franquias
  if (g === "mbc" || g === "cdm") {
    const id = String((card && card.id) || "");
    for (const [re, f] of SERIE_PELO_ID) if (re.test(id)) return f;
  }
  return [];
}

export const JP_CHARS = /[぀-ヿ一-鿿]/;
// Termos em romaji que casam no texto, cada um com espaço na frente (como o
// shared.js devolvia). Sem `franquias`, a tabela inteira (só pros testes e pra
// quem quer o texto puro); a carta passa sempre por apelidosDaCarta.
export function jpNameAliases(jpName, franquias = TODAS) {
  if (!JP_CHARS.test(jpName)) return "";
  let out = "";
  for (const [franquia, tabela] of FRANQUIAS) {
    if (!franquias.includes(franquia)) continue;
    for (const [en, jps] of tabela) {
      for (const jp of jps) { if (jpName.includes(jp)) { out += " " + en; break; } }
    }
  }
  return out;
}

// Texto de apelidos de UMA carta: os termos em romaji na ordem da tabela,
// separados por espaço, ou "" quando nenhum casa. Lê o mesmo que o cliente lia
// (name + nameJp) — nameEn e pokemonName ficam de fora de propósito, já são
// latinos e entram no texto de busca por conta própria. Sem o jogo não há
// apelido: quem chama sem ele erra pra menos, nunca pro personagem errado.
export function apelidosDaCarta(card, jogo) {
  const c = card || {};
  const franquias = franquiasDaCarta(c, jogo);
  if (!franquias.length) return "";
  return jpNameAliases(`${c.name || ""} ${c.nameJp || ""}`, franquias).trim();
}

// Grava (ou tira) o campo `apelidos` de UMA carta, no lugar. Devolve true se a
// carta mudou — quem escreve usa isso pra decidir se regrava o arquivo.
export function carimbaApelido(card, jogo) {
  if (!card || typeof card !== "object") return false;
  const texto = apelidosDaCarta(card, jogo);
  if (texto) {
    if (card.apelidos === texto) return false;
    card.apelidos = texto;
    return true;
  }
  if (!("apelidos" in card)) return false;
  delete card.apelidos;
  return true;
}

// O mesmo pra uma lista do mesmo jogo. Devolve quantas cartas MUDARAM.
export function carimbaApelidos(cards, jogo) {
  let mudou = 0;
  for (const card of cards || []) if (carimbaApelido(card, jogo)) mudou++;
  return mudou;
}
