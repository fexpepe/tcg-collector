// Monta a lista de cartas que o coletor de imagens (a extensão do Chrome em
// scripts/imagens-lojas/extensao/) busca: as cartas SEM imagem do catálogo
// cujo id começa por um dos prefixos. Sai um JSON pra escolher no popup:
//   { jogo, nome, prefixos, cartas: [{ id, numero, nome, nomeJp, set, setJp,
//     raridade, ano, vizinha, vizinhaNumero }] }
//
//   numero    o impresso na carta: vai na busca e no classificador.
//   vizinha   a imagem da carta mais próxima do MESMO set que tem imagem: a
//             revisão mostra ao lado, pra comparar a moldura (reimpressão e
//             carta de outra coleção denunciam pela moldura).
//
// Uso:
//   node scripts/imagens-lojas/lista.mjs naruto nrt-dc- nrt-nf- nrt-nx- --nome naruto-data-carddass > lista.json
//   --nome <nome>  o nome da coleta (vira a pasta da exportação, com a data
//                  no fim); sem ele, os prefixos.
import { readFile } from "node:fs/promises";
import { montaLista, leCatalogo } from "../lib/imagens-lojas.mjs";

const args = process.argv.slice(2);
const iNome = args.indexOf("--nome");
const nomeDado = iNome >= 0 ? args.splice(iNome, 2)[1] : "";
const [jogo, ...prefixos] = args;
if (!jogo || !prefixos.length) {
  console.error("uso: node scripts/imagens-lojas/lista.mjs <jogo> <prefixo...> [--nome <nome>]");
  process.exit(1);
}

const todas = leCatalogo(await readFile(new URL(`../../data/${jogo}/cards.js`, import.meta.url), "utf8"));
const nome = nomeDado || prefixos.map((p) => p.replace(/-$/, "")).join("+");
const lista = montaLista(todas, { jogo, prefixos, nome });
const semNumero = lista.cartas.filter((c) => !c.numero);
if (semNumero.length) console.error(`aviso: ${semNumero.length} carta(s) sem número (a busca não acha): ${semNumero.map((c) => c.id).join(", ")}`);
console.error(`${lista.cartas.length} cartas sem imagem (${jogo}: ${prefixos.join(" ")})`);
// Uma carta por linha: o diff de duas listas fica legível.
console.log(`{"jogo":${JSON.stringify(jogo)},"nome":${JSON.stringify(nome)},"prefixos":${JSON.stringify(prefixos)},"cartas":[`);
console.log(lista.cartas.map((c) => JSON.stringify(c)).join(",\n"));
console.log("]}");
