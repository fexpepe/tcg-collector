// Carta da TCGdex com URL de imagem que NÃO existe (2026-12-09).
//
// A API da TCGdex dá o campo `image` de toda carta cadastrada, mesmo quando o
// arquivo ainda não subiu: os três Mew RGB do 30th Celebration (30th-R/G/B)
// entraram lá em 08/11 com "https://assets.tcgdex.net/en/me/30th/R", e
// /R/high.png responde 404 até hoje. Até então as três vinham da TCGCSV, com a
// foto do TCGplayer (espelhada no R2); quando a TCGdex publicou o mesmo id, o
// chunk passou a levar a URL dela, e o merge-catalogs, que só preenche imagem
// VAZIA com a do TCGplayer, deixou a quebrada. O site mostrava o "Imagem não
// encontrada" nos três, que o Fernando viu na Coleção.
//
// Quem sabe quais URLs da TCGdex dão 404 é o espelho do R2: o mirror-r2.mjs
// marca cada uma em `faltando` no índice do host (_index/assets.tcgdex.net.json,
// público em img.sleevu.app; 179 em 09/12, quase todas cartas PT de swsh/xy).
// O passo sync-tcgdex-sem-arte.mjs do build lê essa lista, confere cada URL
// que o catálogo ainda usa por HEAD — a TCGdex pode ter subido o arquivo
// depois da última passada do espelho, e aí a URL dela volta a valer — e grava
// as que seguem sem arquivo em data/tcgdex-sem-arte.generated.json. O
// merge-catalogs trata essas como imagem vazia: entra a do TCGplayer (ou da
// PPT, ou do de-para) e, na carta localizada, a da mesma carta em inglês.
//
// O índice do espelho guarda o `faltando` mesmo depois que a carta troca de
// URL (ele não volta a conferir uma URL que saiu do catálogo), por isso o HEAD
// de todo build: é ele que devolve a carta à TCGdex no dia em que o arquivo
// aparecer.
import { chaveBase } from "./img-mirror.mjs";

export const HOST_TCGDEX = "assets.tcgdex.net";

// Bases (host + caminho) que o espelho achou 404 na origem, só da TCGdex.
export function faltandoDoIndice(indice) {
  const faltando = (indice && indice.faltando) || {};
  return new Set(Object.keys(faltando).filter((base) => base.startsWith(`${HOST_TCGDEX}/`)));
}

function baseDe(url) {
  try { return chaveBase(url); } catch { return ""; }
}

// URLs (sem repetir) das cartas cuja imagem o espelho marcou como faltando.
export function candidatas(cartas, faltando) {
  const urls = new Set();
  for (const c of cartas || []) {
    const u = c && c.image;
    if (typeof u === "string" && u.includes(HOST_TCGDEX) && faltando.has(baseDe(u))) urls.add(u);
  }
  return [...urls].sort();
}

// Das candidatas, as que seguem sem arquivo. `temArte(url)` responde se a
// origem tem o arquivo; só um "sim" tira a URL da lista (erro de rede conta
// como "não": o espelho já disse 404, e a alternativa é uma foto que existe).
export async function confirmaSemArte(urls, temArte, paralelo = 8) {
  const fila = [...urls];
  const sem = [];
  await Promise.all(Array.from({ length: paralelo }, async () => {
    while (fila.length) {
      const u = fila.shift();
      let ok = false;
      try { ok = await temArte(u); } catch { ok = false; }
      if (!ok) sem.push(u);
    }
  }));
  return sem.sort();
}

// A carta precisa de outra imagem: não tem nenhuma ou a dela não existe.
export function semImagemUtil(url, semArte) {
  return !url || semArte.has(url);
}
