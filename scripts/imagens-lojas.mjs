// Aplica as fotos que o coletor de imagens exportou (a extensão do Chrome em
// scripts/imagens-lojas/extensao/; README lá dentro): confere cada .webp
// (WebP, 63:88, no máximo 640 de largura), copia pra assets/cards/<jogo>/<id>.webp
// — o mecanismo de imagem curada que os syncs já leem — e registra de onde
// veio cada uma em data/vintage/imagens-lojas.json (anúncio, foto, título,
// data da revisão). Só entra carta que ainda não tem imagem nenhuma.
//
// Uso:
//   node scripts/imagens-lojas.mjs <pasta da exportação> [--seco]
//   --seco  só diz o que faria, sem copiar nem gravar.
// Depois: o sync da linha (ex.: node scripts/sync-naruto-dc-cross-formation.mjs
// --no-fetch) leva a imagem pro cards.js; o CI também roda no deploy.
import { aplicaExportacao } from "./lib/imagens-lojas.mjs";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const seco = args.includes("--seco");
const pasta = args.find((a) => !a.startsWith("--"));
if (!pasta) {
  console.error("uso: node scripts/imagens-lojas.mjs <pasta da exportação> [--seco]");
  process.exit(1);
}
const raiz = fileURLToPath(new URL("..", import.meta.url));
const r = await aplicaExportacao(pasta, { raiz, seco });
for (const f of r.feitas) console.log(`${seco ? "copiaria" : "copiada"}  ${f.id}  ${f.w}×${f.h}`);
for (const [id, motivo] of r.puladas) console.log(`pulada   ${id}  ${motivo}`);
console.log(`\n${r.feitas.length} imagem(ns) ${seco ? "a copiar" : "copiadas"} para assets/cards/${r.jogo}/, ${r.puladas.length} pulada(s).`);
if (r.feitas.length && !seco) console.log("Procedência em data/vintage/imagens-lojas.json. Rode o sync da linha (--no-fetch) pra levar ao cards.js.");
if (r.puladas.length) process.exitCode = 2;
