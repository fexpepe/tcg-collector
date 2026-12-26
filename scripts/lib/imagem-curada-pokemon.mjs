// Imagem curada do Pokémon: assets/cards/pokemon/<id da carta>.webp, ou -v2,
// -v3… (a régua do nome é a do indiceDeCuradas). Quem usa é o merge-catalogs.
//
// Nos outros jogos a curada SUBSTITUI a imagem da fonte. Aqui ela só preenche
// carta que a TCGdex e a Bulbapedia deixam sem imagem: a primeira leva
// (25/12/2026, os sets japoneses de 1996 a 2001) é de fotos de anúncio com 270
// a 360 px, e o scan de 600 px entra sozinho no dia em que uma delas publicar.
// Do TCGplayer ela passa na frente: nesses sets a foto de lá tem marca d'água
// sobre a arte, e nos importados de lá (SVM, o スタートデッキGenerations) o
// endereço já vem gravado no chunk e a foto nunca existiu: as 175 respondiam 403
// (25/12/2026).
import { semImagemUtil } from "./tcgdex-sem-arte.mjs";

export const PASTA_CURADAS = "/assets/cards/pokemon/";

// A imagem que a carta leva no merge. `atual` é a do chunk, `curada` o nome do
// arquivo (ou nada), `outra` a do TCGplayer. Duas coisas que um merge anterior
// pode ter deixado no chunk não contam como imagem da fonte:
//   - o endereço desta pasta: sem isso, trocar o arquivo por um -v2 deixaria a
//     carta apontando pro nome que saiu do repositório;
//   - arte em INGLÊS numa carta japonesa: era a herança por número, que no Neo 4
//     dava a carta errada (ver o fallback por idioma no merge-catalogs). A
//     TCGdex não manda /en/ no catálogo japonês.
export function imagemDoMerge(atual, { lang, curada, outra, semArte = new Set() } = {}) {
  const url = String(atual || "");
  const doMerge = url.startsWith(PASTA_CURADAS) || (lang === "ja" && url.includes("assets.tcgdex.net/en/"));
  const daFonte = doMerge ? "" : url;
  const doTcgplayer = daFonte.startsWith("https://tcgplayer-cdn.tcgplayer.com/");
  if (!semImagemUtil(daFonte, semArte) && !(curada && doTcgplayer)) return daFonte;
  return (curada && PASTA_CURADAS + curada) || outra || daFonte;
}
