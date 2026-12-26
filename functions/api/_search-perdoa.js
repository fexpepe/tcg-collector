// A busca que perdoa (2026-12-21): o que o /api/search faz quando o que a
// pessoa digitou, ao pé da letra, não acha carta nenhuma.
//
// O banco indexa palavras e casa por PREFIXO: "farfetchd", "hooh" e "op01120"
// não começam palavra nenhuma (Farfetch'd, Ho-Oh e OP01-120 viram duas),
// "charzard" também não, e "charizard japanese" pedia uma carta com a palavra
// "japanese" no nome. As oito buscas do plano de robustez voltavam vazias.
//
// Nada disso pede palavra nova no banco (seria uma régua nova e centenas de
// milhares de escritas no D1). Só roda depois do vazio, no modo completo, e só
// com IGUALDADE no índice: nenhuma tentativa varre a tabela. Na ordem:
//   1. nome de jogo, de idioma e de raridade viram FILTRO;
//   2. palavra que não existe é partida em duas ("hooh" → ho + oh), e só vale
//      se alguma carta achada tem a palavra colada no nome ou no número;
//   3. ou trocada pela palavra mais comum a UMA letra de distância;
// Antes de partir ou trocar, duas vizinhas são coladas ("mew two").
import { STOP, buildSearch, formasNumericas, palavras, prefixoLike } from "./_search-sql.js";

const NARUTO = ["naruto", "narutocg", "narutoboruto", "narutotc", "narutomythos", "narutokayou"];
const DRAGON_BALL = ["dbs", "dbfw", "dbz", "dbc", "dbsb", "dbva", "dbbw"];

// Nomes que SÓ podem ser o jogo. Valem antes da busca ao pé da letra: "pokemon
// charizard" achava 2 cartas (as do set Pokémon GO), não os Charizards.
const JOGOS_CERTOS = {
  "pokemon": ["pokemon", "pcd", "pcda"], "one piece": ["onepiece"], "digimon": ["digimon"],
  "lorcana": ["lorcana"], "yugioh": ["ygo"], "yu gi oh": ["ygo"], "flesh and blood": ["fab"],
  "union arena": ["unionarena"], "riftbound": ["riftbound"]
};
// Nomes que também são carta, personagem ou palavra comum ("dark magic",
// "naruto uzumaki"): só viram filtro quando o literal não achou nada.
const JOGOS_TALVEZ = {
  "magic": ["magic"], "mtg": ["magic"], "naruto": NARUTO, "dragon ball": DRAGON_BALL, "dragonball": DRAGON_BALL,
  "gundam": ["gundam", "gcd", "gw"], "hunter x hunter": ["hxh"], "hxh": ["hxh"], "star wars": ["swu"],
  "harry potter": ["harrypotter"], "final fantasy": ["fftcg"], "vanguard": ["vanguard"], "sorcery": ["sorcery"],
  "cyberpunk": ["cyberpunk"], "palworld": ["palworld"], "hololive": ["hololive"], "shadowverse": ["shadowverse"],
  "weiss schwarz": ["weiss"], "duel masters": ["duelmasters"], "fullmetal alchemist": ["fma"],
  "saint seiya": ["seiya", "seiyatc", "seiyacr"], "lord of the rings": ["lotr"], "lotr": ["lotr"],
  "world of warcraft": ["wow"], "warcraft": ["wow"], "godzilla": ["godzilla"], "grand archive": ["grandarchive"],
  "ygo": ["ygo"], "fab": ["fab"], "swu": ["swu"]
};
// Prefixo da coluna `language` (o chinês é zh-cn e zh-tw).
const IDIOMAS = {
  ja: ["japanese", "japones", "japonesa", "japan", "jap", "jp", "jpn"],
  en: ["english", "ingles", "inglesa"],
  pt: ["portuguese", "portugues", "portuguesa", "ptbr"],
  zh: ["chinese", "chines", "chinesa", "chino", "china"]
};
const IDIOMA_DE = new Map(Object.entries(IDIOMAS).flatMap(([cod, ws]) => ws.map((w) => [w, cod])));
const RARIDADE = new Set(("rare rara raro secret secreta secreto ultra super hyper hiper common comum comun uncommon incomum "
  + "mythic holo foil promo illustration ilustracao special especial alt art full parallel shiny gold").split(" "));

const soDigitos = (w) => /^\d+$/.test(w);
const cola = (texto) => palavras(texto).join("");

// Tira de `ws` o primeiro nome de jogo da tabela. Só com outra palavra na
// busca: "pokemon" sozinho segue achando as cartas que têm a palavra.
function tiraJogo(ws, tabela, game) {
  for (const nome of Object.keys(tabela)) {
    const partes = nome.split(" ");
    const i = ws.findIndex((_, k) => partes.every((p, j) => ws[k + j] === p));
    if (i < 0 || (game !== "all" && !tabela[nome].includes(game))) continue;
    const resto = ws.slice(0, i).concat(ws.slice(i + partes.length));
    if (resto.some((w) => !STOP.has(w))) return { resto, jogos: tabela[nome] };
  }
  return null;
}

// `so` (aqui e no perdoa) = a lista de quem busca só em alguns jogos (ver o
// search.js), ou null. O jogo digitado fora dela não abre a porta.
const dentroDe = (jogos, so) => (so ? jogos.filter((g) => so.includes(g)) : jogos);

// A consulta com o nome do jogo como filtro, ou null se não há nome CERTO.
export function buscaComJogo(game, q, limite, so) {
  const j = tiraJogo(palavras(q), JOGOS_CERTOS, game);
  if (!j) return null;
  const jogos = dentroDe(j.jogos, so);
  if (!jogos.length) return null;
  // O "9/94" some das palavras: a fração segue no texto pra peneira do número.
  const fracao = (String(q).match(/\d+\s*\/\s*\d+/g) || []).join(" ");
  return buildSearch(game, `${j.resto.join(" ")} ${fracao}`, limite, { completo: true, jogos });
}

// Tudo a uma edição de `w` (troca vizinha, letra a mais, a menos ou errada).
// ~54 por letra, conferidas por igualdade no índice.
export function aUmaLetra(w) {
  const abc = "abcdefghijklmnopqrstuvwxyz", out = new Set();
  for (let i = 0; i <= w.length; i++) {
    const a = w.slice(0, i), b = w.slice(i);
    if (b) out.add(a + b.slice(1));
    if (b.length > 1) out.add(a + b[1] + b[0] + b.slice(2));
    for (const c of abc) { out.add(a + c + b); if (b) out.add(a + c + b.slice(1)); }
  }
  out.delete(w);
  return [...out];
}

// Devolve { linhas, ajuste } ou null. `ajuste` é o texto que foi buscado de
// fato, só quando responde a OUTRA pergunta (palavra corrigida ou raridade
// deixada de lado): a tela tem de dizer. Forma colada, jogo e idioma são a
// mesma pergunta, e vão sem aviso.
export async function perdoa(db, game, q, limite, so) {
  let ws = palavras(q);
  const f = { completo: true, jogos: so || null };
  const jogo = tiraJogo(ws, JOGOS_CERTOS, game) || tiraJogo(ws, JOGOS_TALVEZ, game);
  if (jogo) {
    ws = jogo.resto;
    f.jogos = dentroDe(jogo.jogos, so);
    if (!f.jogos.length) return null;
  }
  ws = [...new Set(ws.filter((w) => !STOP.has(w)))];
  const idioma = ws.find((w) => IDIOMA_DE.has(w));
  if (idioma) { ws = ws.filter((w) => !IDIOMA_DE.has(w)); f.idioma = IDIOMA_DE.get(idioma); }
  const raras = ws.filter((w) => RARIDADE.has(w));
  const nucleo = ws.filter((w) => !RARIDADE.has(w)).slice(0, 5);
  if (!nucleo.length || nucleo.join("").length < 2) return null;

  // Cada tentativa é uma consulta; o teto é o que limita o custo de um vazio.
  let folego = 10;
  const roda = async (termos, extra) => {
    if (folego-- <= 0) return [];
    const b = buildSearch(game, termos.join(" "), limite, Object.assign({}, f, extra));
    return b ? (await db.prepare(b.sql).bind(...b.params).all()).results || [] : [];
  };
  // Com a raridade pedida e, se ela não existe, sem ela.
  const tenta = async (termos, corrigido) => {
    if (raras.length) {
      const linhas = await roda(termos, { raridade: raras });
      if (linhas.length) return { linhas, ajuste: corrigido ? termos.concat(raras).join(" ") : "" };
    }
    const linhas = await roda(termos);
    return linhas.length ? { linhas, ajuste: corrigido || raras.length ? termos.join(" ") : "" } : null;
  };

  const doJogo = game === "all" ? "" : "game = ?1 AND ";
  const n = game === "all" ? 1 : 2;
  const base = game === "all" ? [] : [game];
  const lote = async (sts) => (await db.batch(sts.map(([sql, v]) => db.prepare(sql).bind(...base, v)))).map((r) => r.results || []);

  // Cada palavra e cada par de vizinhas colado ("mew two" → mewtwo).
  const pares = nucleo.slice(1).map((w, i) => nucleo[i] + w);
  const existe = await lote([...nucleo, ...pares].map((w) => (soDigitos(w) || Array.from(w).length === 1
    ? [`SELECT 1 FROM card_words WHERE ${doJogo}word IN (SELECT value FROM json_each(?${n})) LIMIT 1`, JSON.stringify(formasNumericas(w))]
    : [`SELECT 1 FROM card_words WHERE ${doJogo}word LIKE ?${n} LIMIT 1`, prefixoLike(w)])));
  const colou = pares.map((_, i) => existe[nucleo.length + i].length > 0);
  let faltam = nucleo.filter((_, i) => !existe[i].length);
  const quais = `SELECT value AS w, (SELECT COUNT(*) FROM (SELECT 1 FROM card_words WHERE ${doJogo}word = value LIMIT 300)) AS n FROM json_each(?${n})`;

  if (!faltam.length && (jogo || idioma || raras.length)) {
    const r = await tenta(nucleo);
    if (r) return r;
  }
  for (let i = 0; i < pares.length; i++) {
    if (!colou[i] || faltam.some((w) => w !== nucleo[i] && w !== nucleo[i + 1])) continue;
    const r = await tenta([...nucleo.slice(0, i), pares[i], ...nucleo.slice(i + 2)]);
    if (r) return r;
  }
  if (!faltam.length) {
    // "blue eyes white dragn": "dragn" começa palavra de outra carta (Dragna).
    // Sobra desconfiar das que só casam como começo, nunca inteiras.
    const [inteiras] = await lote([[quais, JSON.stringify(nucleo)]]);
    faltam = inteiras.filter((l) => !l.n && Array.from(l.w).length >= 4 && !soDigitos(l.w)).map((l) => l.w);
    if (!faltam.length) return null;
  }
  // Três palavras desconhecidas não são um erro de digitação.
  if (faltam.length > 2) return null;

  // Alternativas de cada palavra que falta, a partida antes da corrigida.
  const opcoes = [];
  for (const w of faltam) {
    const chars = Array.from(w);
    if (chars.length < 4 || chars.length > 24 || soDigitos(w)) return null;
    const cortes = chars.slice(1).map((_, i) => [chars.slice(0, i + 1).join(""), chars.slice(i + 1).join("")]);
    const letras = /^[a-z]+$/.test(w) ? aUmaLetra(w) : [];
    const [partes, vizinhas] = await lote([
      [quais, JSON.stringify([...new Set(cortes.flat().flatMap(formasNumericas))])],
      [quais, JSON.stringify(letras)]
    ]);
    const ha = new Set(partes.filter((r) => r.n).map((r) => r.w));
    const tem = (x) => formasNumericas(x).some((y) => ha.has(y));
    // A mais comum ganha; a que começa com a mesma letra vale dez vezes mais
    // (quase ninguém erra a primeira).
    const nota = (r) => r.n * (r.w[0] === w[0] ? 10 : 1);
    opcoes.push([
      ...cortes.filter(([a, b]) => tem(a) && tem(b)).slice(0, 3).map((termos) => ({ termos, colada: w })),
      ...vizinhas.filter((r) => r.n).sort((a, b) => nota(b) - nota(a)).slice(0, 3).map((r) => ({ termos: [r.w] }))
    ]);
  }
  for (const a of opcoes[0]) {
    for (const b of opcoes[1] || [null]) {
      const troca = new Map([[faltam[0], a], [faltam[1], b]]);
      const termos = nucleo.flatMap((w) => (troca.get(w) ? troca.get(w).termos : [w]));
      const r = await tenta(termos, !a.colada || (b && !b.colada));
      if (!r) continue;
      const coladas = [a, b].filter((x) => x && x.colada).map((x) => x.colada);
      const cartaTem = (c) => (l) => cola(l.name).includes(c) || cola(l.number).includes(c);
      if (coladas.every((c) => r.linhas.some(cartaTem(c)))) return r;
    }
  }
  return null;
}
