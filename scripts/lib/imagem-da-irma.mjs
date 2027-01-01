// Foto da carta-irmã quando o TCGplayer não tem a da própria carta (2026-11-12).
//
// O TCGplayer cadastra produto sem subir foto, e a TCGCSV avisa com
// `imageCount: 0`. Os syncs da família TCGCSV montavam a URL do CDN pelo
// productId mesmo assim: ela responde 403 e o site mostrava "Imagem não
// Encontrada". Foi o que o Fernando viu nas três "(Serial Numbered)" do T1 2025
// Worlds Champion Bundles do Riftbound. No Riftbound eram 136 de 1.802 cartas.
//
// Quase todas têm uma IRMÃ com foto e a mesma arte, que se acha pelo nome sem
// os qualificadores do fim e pelo número impresso:
//   - "Galio (… Signature Edition Bundle) (Serial Numbered)" T1S 003/005 é a
//     Signature Edition com o número de série carimbado;
//   - "Ekko (Signature)" 168*/167 é a "Ekko (Overnumbered)" 168/167 assinada
//     (o * do número é a marca da assinatura);
//   - "Azir (Metal) (Prize Wall)" 197/221 do OPP é a 197/221 do Spiritforged
//     impressa em metal. O número com "/total" aponta pra carta do set de
//     origem, então vale procurar em OUTRO set.
//
// O que NÃO vale: número com letra de variante (R03a, 007a/298, 214b/298) é
// arte alternativa, e cada set tem a sua. A "Mind Rune (R03a)" do Vendetta não
// é a do Radiance. Conferido nas imagens: a "Fury Rune" R01 é igual no Radiance
// e no Vendetta, a R01a muda de set pra set. Com letra, só a irmã do mesmo set.
//
// Entre as candidatas ganha a que tem os qualificadores mais parecidos (a
// promo comum pega a carta comum, não a versão Metal), depois a do mesmo set,
// depois o menor productId (pra rodar igual todo dia). Sem candidata, a carta
// fica com a URL dela: o dia em que o TCGplayer subir a foto, ela aparece.
//
// `imageCount` ausente conta como "tem foto": fonte sem o campo não muda nada.
//
// Regras por jogo (2026-11-12, ao ligar nos outros syncs da TCGCSV). Medido
// comparando as imagens de cartas que TÊM foto: finge que não têm, vê qual
// irmã a regra escolheria e confere se é a mesma arte.
//   - `arte`: qualificador que marca OUTRA arte com o mesmo número. No
//     Yu-Gi-Oh a "Blue-Eyes White Dragon (Version 2)" LCKC-EN001 não é a
//     "(Version 1)"; no Weiß a "(Alternate Art)" não é a comum. Carta e irmã
//     precisam ter os MESMOS qualificadores de arte; o resto (raridade,
//     carimbo, acabamento) continua livre.
//   - `soArteBase`: o número NÃO identifica a arte. One Piece, DBFW e Digimon
//     repetem o número da carta na arte alternativa, na "SP" e nas promos de
//     judge/evento, e o nome só diz "(Judge Pack Vol. 8)". Aí todo
//     qualificador conta como arte, menos o código ("(060)", "(OP17-119)"), e
//     só vale versão base com versão base.
//   - `carimbo`: o sufixo que o nome do GRUPO ganha na edição carimbada de um
//     set ("Brightness of Hope Release Event Cards" sem ele é "Brightness of
//     Hope"). Com ele, outro set só vale se for o mesmo set com ou sem o
//     carimbo. Nos jogos da Bandai, carta sem nenhum qualificador em OUTRO set
//     ainda pode ser outra arte: o deck inicial reimprime a Nami OP01-016 com
//     arte nova, e o Manga Booster do DBFW traz a World King FB06-096 desenhada
//     em mangá. A Release Event e a Pre-Release são a carta do set com um selo.
//
//   - `pares`: tabela { productId sem foto: { foto: productId } } conferida na
//     imagem, pra carta que a regra não alcança. Só vale quando a regra não
//     achou irmã e a foto do par existe. No Yu-Gi-Oh o número muda de set pra
//     set, e o nome sozinho erra: a Raigeki do Rarity Collection 5 tem texto
//     japonês sobre o desenho e o nome não avisa. No Dragon Ball Super Masters
//     é a promo que só muda o carimbo; no Digimon, o Demo Deck e os packs de
//     torneio de loja (26/12/2026); no Final Fantasy, os decks do mundial e o
//     Heavensward; no One Piece, os decks prontos e as promos com selo
//     (27/12/2026).
//   - `soPares`: a regra do nome e do número não vale neste jogo, só a tabela.
//     São seis jogos, ligados em 27/12/2026 com os pares conferidos um a um.
//   - `cartaz: true` num par: o TCGplayer diz que a carta tem foto, mas o
//     arquivo é o aviso "Image Coming Soon" (ver CARTAZES abaixo) ou nem
//     existe (403). A carta conta como sem foto e não serve de irmã pra
//     ninguém.
//   - `foilVizinha`: grupos em que a promo "(Foil)" tem o número logo depois
//     do da comum de mesmo nome (D-PR/1101EN e D-PR/1100EN). A regra do
//     número igual não as juntava. Aqui o imageCount também mente ao
//     contrário: 28 delas diziam ter foto e o CDN respondia 403, então quem
//     decide é o HEAD, na carta e na irmã.
//
// Quem usa: Riftbound (regra pura e `pares`), Yu-Gi-Oh (`arte` e `pares`), Weiß
// (`arte`), FFTCG (`arte`: a Noir, e `pares`), Palworld (regra pura), DBFW
// (REGRAS_BANDAI e `pares`), One Piece (REGRAS_ONEPIECE e `pares`), Digimon
// (REGRAS_DIGIMON e `pares`), DBS Masters (REGRAS_DBS), Vanguard
// (REGRAS_VANGUARD e `pares`). O Weiß tem ainda uma tabela própria, fora
// daqui, porque a maioria vem do site oficial (aplicaConferidas no
// sync-weiss.mjs).
// Só com a tabela (`soPares`), porque a regra erra ou não alcança: Union Arena
// (o mesmo número no UE01NC é outra arte), Sorcery (sem número, e a promo tem
// arte própria), Godzilla (o "+" do Promotion Pack é outra arte em 38 de 102
// pares), Gundam (promo de juiz), Shadowverse (a ficha P07 é a T07 em foil) e
// FAB (a promo dourada tem número próprio).
// Ficaram de fora: Star Wars: Unlimited (medido em 27/12/2026: a promo e a do
// Gift Box têm arte própria nos 11 pares vistos), Grand Archive, e os
// jogos sem carta sem foto (Cyberpunk, WoW, Naruto). Jogo novo: medir antes de
// ligar.

import { readFile } from "node:fs/promises";

const QUALIFICADORES_DO_FIM = /(\s*\([^()]*\))+\s*$/;
// "(060)", "(OP17-119)", "(P-053)": código ou número repetido no nome, não
// versão. Com estrela não é código: "(AP1*)" do Union Arena é a paralela.
const CODIGO = /^[\w-]*\d[\w-]*$/;

export function nomeBase(nome) {
  return String(nome || "").replace(QUALIFICADORES_DO_FIM, "").trim();
}

export function qualificadores(nome) {
  const fim = QUALIFICADORES_DO_FIM.exec(String(nome || ""));
  if (!fim) return [];
  return [...fim[0].matchAll(/\(([^()]*)\)/g)].map((m) => m[1].trim().toLowerCase());
}

// "168*/167" → "168/167": o * marca a versão assinada da mesma arte.
export function numeroBase(numero) {
  return String(numero || "").replace(/\*/g, "").trim();
}

// Dígito seguido de letra no fim do número ou logo antes da barra.
// "T1S 003/005" não tem (o S vem antes do espaço, é o código do produto).
export function temLetraDeVariante(numero) {
  return /\d[a-z](?=\/|$)/i.test(numeroBase(numero));
}

const semFoto = (p, pares = {}) => p.imageCount === 0 || !!(pares[p.productId] || {}).cartaz;
const chave = (p) => `${nomeBase(p.name).toLowerCase()}|${numeroBase(p.number).toLowerCase()}`;

function distancia(a, b) {
  const A = new Set(a);
  const B = new Set(b);
  let d = 0;
  for (const x of A) if (!B.has(x)) d++;
  for (const x of B) if (!A.has(x)) d++;
  return d;
}

// One Piece, DBFW e Digimon (Bandai): o TCGplayer nomeia a edição carimbada
// "<set> Release Event Cards", "<set> Pre-Release Cards" ou "<set>: 3rd
// Anniversary Tournament Cards". O "(Super Pre-Release Edition)" dos ST-01 a
// ST-04 do One Piece fica de fora: o LÍDER dele tem arte própria.
export const REGRAS_BANDAI = {
  soArteBase: true,
  carimbo: /\s*(?:Release Event Cards|Pre-Release Cards|:?\s*\d+\w* Anniversary Tournament Cards)\s*$/i
};

// Digimon: as regras da Bandai, mais o "(X Antibody)" como parte do nome
// (ver `doNome` abaixo). Medido em 14/12/2026 nas 31 "(X Antibody)" de Release
// Event e Pre-Release que TÊM foto: a regra acha a carta do set nas 31, e nos
// 8 pares conferidos na imagem a arte é a mesma, só muda o selo.
//
// Em 26/12/2026 entraram os "Celebration Event Cards" (edição com selo dos
// Release Special Booster) e, como parte do nome, "(English Exclusive)" e
// "(Awakened)": 85 cartas sem foto. Conferido nos 115 pares com foto dos dois
// lados (66 do Celebration 2.0, 1 do 2.5, 48 do Exceed Apocalypse): mesma arte
// em todos.
export const REGRAS_DIGIMON = {
  soArteBase: true,
  carimbo: /\s*(?:(?:Release|Celebration) Event Cards|Pre-Release Cards|:?\s*\d+\w* Anniversary Tournament Cards)\s*$/i,
  doNome: /^(?:x antibody|english exclusive|awakened)$/i
};

// One Piece: o codinome da Baroque Works vem entre parênteses e é o NOME da
// carta ("Mr.2.Bon.Kurei(Bentham)", "Mr.3(Galdino)"), como o da Grandma Nyon e
// o do Zephyr (Navy). Com `soArteBase` contava como arte, e a Release Event
// ficava sem irmã. Medido em 27/12/2026 nas 15 Release Event e Pre-Release com
// esses nomes que têm foto dos dois lados: mesma arte nas 15.
export const REGRAS_ONEPIECE = {
  ...REGRAS_BANDAI,
  doNome: /^(?:bentham|galdino|daz\.bonez|babe|gem|zala|marianne|drophy|grandma nyon|navy|brownbeard)$/i
};

// Vanguard: a promo D-PR sai em par, a comum e a "(Foil)" no número seguinte.
// Medido em 27/12/2026: 185 pares com foto dos dois lados, mesma arte em todos
// (72 vistos um a um, os de nota mais baixa; os outros acima de 0,99). Faltava
// a foto de 81 "(Foil)". Só este grupo: nos outros a foil tem o mesmo número.
export const REGRAS_VANGUARD = { foilVizinha: /^D Promo Cards$/ };

// Qualificadores que identificam a arte, ordenados, numa string comparável.
// `doNome`: parêntese que faz parte do NOME da carta, não da versão. No Digimon
// "Mamemon (X Antibody)" é outro Digimon, não uma arte do Mamemon; com
// `soArteBase` ele contava como arte e a Release Event dele ficava sem irmã
// (BT27-065 e BT27-072, sem foto desde 11/12/2026).
export function qualificadoresDeArte(nome, { arte = null, soArteBase = false, doNome = null } = {}) {
  const qs = qualificadores(nome).filter((q) => !(doNome && doNome.test(q)));
  const deArte = soArteBase ? qs.filter((q) => !CODIGO.test(q)) : (arte ? qs.filter((q) => arte.test(q)) : []);
  return deArte.sort().join("|");
}

// Nome do set sem o carimbo do evento (vazio quando não dá pra saber).
export function setSemCarimbo(grupo, carimbo) {
  return String(grupo || "").replace(carimbo, "").trim().toLowerCase();
}

// produtos: [{ productId, groupId, grupo, name, number, imageCount }], de TODOS
// os grupos do jogo (a irmã pode estar em outro set; `grupo` = nome do grupo,
// só a regra `carimbo` usa). Devolve Map productId sem foto → productId da
// irmã com foto. `regras`: ver o cabeçalho.
export function irmasComFoto(produtos, regras = {}) {
  const { carimbo = null, soArteBase = false, soPares = false, pares = {} } = regras;
  const mesmoSet = (p, q) => {
    if (!carimbo) return true;
    const a = setSemCarimbo(p.grupo, carimbo);
    return !!a && a === setSemCarimbo(q.grupo, carimbo);
  };
  const comFoto = new Map();
  const temFoto = new Set();
  for (const p of produtos) {
    if (semFoto(p, pares)) continue;
    temFoto.add(p.productId);
    const k = chave(p);
    if (!comFoto.has(k)) comFoto.set(k, []);
    comFoto.get(k).push(p);
  }
  const irmas = new Map();
  for (const p of produtos) {
    if (!semFoto(p, pares)) continue;
    const minhaArte = qualificadoresDeArte(p.name, regras);
    const conferida = (pares[p.productId] || {}).foto;
    const doPar = temFoto.has(conferida) ? conferida : null;
    // O par vale também pra carta com qualificador ("(Level 2)"), que a regra
    // da arte base pula: foi conferido na imagem, não deduzido do nome.
    if (soPares || (soArteBase && minhaArte)) {
      if (doPar) irmas.set(p.productId, doPar);
      continue;
    }
    // Sem número a chave é só o nome, e o nome não diz a arte: o "Soul (SSS)"
    // do Palworld BP01 não é o "Soul" das Prototype Cards. Só o mesmo set.
    const outroSetVale = !!numeroBase(p.number) && !temLetraDeVariante(p.number);
    const meus = qualificadores(p.name);
    const candidatas = (comFoto.get(chave(p)) || [])
      .filter((q) => q.groupId === p.groupId || (outroSetVale && mesmoSet(p, q)))
      .filter((q) => qualificadoresDeArte(q.name, regras) === minhaArte)
      .map((q) => ({ q, d: distancia(meus, qualificadores(q.name)), outroSet: q.groupId === p.groupId ? 0 : 1 }))
      .sort((x, y) => x.d - y.d || x.outroSet - y.outroSet || x.q.productId - y.q.productId);
    if (candidatas.length) irmas.set(p.productId, candidatas[0].q.productId);
    else if (doPar) irmas.set(p.productId, doPar);
  }
  return irmas;
}

// "D-PR/1101EN" → ["D-PR/", 1101, "EN"]; nulo quando não tem número.
function partesDoNumero(numero) {
  const m = /^(.*?)(\d+)(\D.*)?$/.exec(numeroBase(numero));
  return m ? [m[1], Number(m[2]), m[3] || ""] : null;
}

// Regra `foilVizinha`: Map productId da "(Foil)" → productId da comum de mesmo
// nome, no mesmo grupo, com o número imediatamente anterior. Entra toda foil,
// com ou sem imageCount: quem confere se falta foto é o `aplica`.
export function foilsVizinhas(produtos, { foilVizinha = null, pares = {} } = {}) {
  const achadas = new Map();
  if (!foilVizinha) return achadas;
  const doGrupo = produtos.filter((p) => foilVizinha.test(String(p.grupo || "")));
  const foil = (p) => qualificadores(p.name).includes("foil");
  for (const p of doGrupo.filter(foil)) {
    const meu = partesDoNumero(p.number);
    if (!meu) continue;
    const comum = doGrupo.find((q) => {
      if (q.groupId !== p.groupId || foil(q) || semFoto(q, pares)) return false;
      if (nomeBase(q.name).toLowerCase() !== nomeBase(p.name).toLowerCase()) return false;
      const dela = partesDoNumero(q.number);
      return !!dela && dela[0] === meu[0] && dela[2] === meu[2] && dela[1] === meu[1] - 1;
    });
    if (comum) achadas.set(p.productId, comum.productId);
  }
  return achadas;
}

// O imageCount da TCGCSV atrasa. Em 12/11, 22 das 23 cartas do FB11 do DBFW
// que a regra trocaria já tinham foto no CDN (subiu depois do espelho do dia),
// e 56 Pre-Release antigas do Digimon têm a foto própria, com o selo, e
// seguem com imageCount 0. Antes de trocar, um HEAD na URL da própria carta:
// respondeu 200, ela fica com a dela. Erro de rede conta como "sem foto" (o
// imageCount já disse isso).
const UA = "Sleevu (sleevu.app) catalog sync";
// "TCGPLAYER / Image Coming Soon": em vez de não ter foto, 30 produtos (22 do
// One Piece e 8 do Digimon, medido em 27/12/2026) têm este cartaz no lugar
// dela, com imageCount 1. A Nami ST01-007 aparecia assim no site. São três
// gravações do mesmo desenho, todas de 32.552 bytes; o ETag do CDN é o md5 do
// arquivo, então o HEAD já reconhece, e no dia em que a foto entrar ele muda.
export const CARTAZES = new Set([
  "6810409b5f6564ddf54aabf123f3819e",
  "cadb07e32b4400ddd93be6206bffc7f6",
  "6bf1b043ee6b171e9b1c2e87f790564a"
]);
export async function temFotoNoCdn(url) {
  try {
    const r = await fetch(url, { method: "HEAD", headers: { "User-Agent": UA } });
    return r.ok && !CARTAZES.has(String(r.headers.get("etag") || "").replace(/^W\/|"/g, ""));
  } catch {
    return false;
  }
}

// A tabela `pares` de um jogo: scripts/data/<jogo>-foto-de-outra-tiragem.json.
export async function paresConferidos(jogo) {
  const arquivo = new URL(`../data/${jogo}-foto-de-outra-tiragem.json`, import.meta.url);
  return JSON.parse(await readFile(arquivo, "utf8")).pares;
}

// Jeito único de ligar a regra num sync: `anota` cada produto com a carta que
// ele virou, dentro do laço dos grupos; depois do laço, `aplica` troca a
// imagem das cartas sem foto pela da irmã e devolve os números pro log.
export function fotosDasIrmas(regras = {}) {
  const produtos = [];
  const cartaDoProduto = new Map();
  return {
    anota(p, g, numero, carta) {
      produtos.push({ productId: p.productId, groupId: g.groupId, grupo: g.name, name: p.name, number: numero, imageCount: p.imageCount });
      cartaDoProduto.set(p.productId, carta);
    },
    async aplica(imagemDoProduto, { temFoto = temFotoNoCdn, paralelo = 8 } = {}) {
      const irmas = irmasComFoto(produtos, regras);
      const fila = [...irmas];
      for (const [id, comum] of foilsVizinhas(produtos, regras)) if (!irmas.has(id)) fila.push([id, comum, true]);
      const dizSemFoto = new Set(produtos.filter((p) => semFoto(p, regras.pares)).map((p) => p.productId));
      let comIrma = 0;
      let jaTinha = 0;
      let semArquivo = 0; // imageCount 1 e 403 no CDN
      await Promise.all(Array.from({ length: paralelo }, async () => {
        while (fila.length) {
          const [productId, irma, vizinha] = fila.shift();
          if (await temFoto(imagemDoProduto(productId))) {
            if (dizSemFoto.has(productId)) jaTinha++;
            continue;
          }
          if (!dizSemFoto.has(productId)) semArquivo++;
          if (vizinha && !(await temFoto(imagemDoProduto(irma)))) continue;
          cartaDoProduto.get(productId).image = imagemDoProduto(irma);
          comIrma++;
        }
      }));
      const faltam = dizSemFoto.size + semArquivo;
      const resumo = `Sem foto no TCGplayer: ${faltam} cartas, ${comIrma} com a foto da irmã` +
        (jaTinha ? ` (${jaTinha} já tinham a própria no CDN).` : ".");
      return { semFoto: faltam, comIrma, jaTinha, resumo };
    }
  };
}
