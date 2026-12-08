// Coletor de imagens (scripts/imagens-lojas/): a parte de Node, que a lista
// (scripts/imagens-lojas/lista.mjs) e a aplicação (scripts/imagens-lojas.mjs)
// usam e os testes conferem. A busca e o recorte moram na extensão
// (scripts/imagens-lojas/extensao/), que exporta as .webp já na receita; aqui
// só se monta a lista, confere o que veio e copia.
import { readFile, writeFile, copyFile, readdir, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

// As cartas SEM imagem cujo id começa por um dos prefixos, com a imagem da
// carta mais próxima do mesmo set (a revisão mostra ao lado, pra comparar a
// moldura).
export function montaLista(todas, { jogo, prefixos, nome }) {
  const doJogo = todas.filter((c) => prefixos.some((p) => String(c.id).startsWith(p)));
  const porSet = new Map();
  doJogo.forEach((c, i) => { if (!porSet.has(c.setId)) porSet.set(c.setId, []); porSet.get(c.setId).push(i); });
  const cartas = [];
  doJogo.forEach((c, i) => {
    if (c.image) return;
    let viz = null;
    for (const j of porSet.get(c.setId)) {
      if (!doJogo[j].image) continue;
      if (!viz || Math.abs(j - i) < Math.abs(viz.j - i)) viz = { j, c: doJogo[j] };
    }
    cartas.push({
      id: c.id,
      numero: String(c.number || ""),
      nome: c.name || "",
      nomeJp: c.nameJp || "",
      set: c.set || "",
      setJp: c.setJp || "",
      raridade: c.rarity || "",
      ano: +String(c.setReleaseDate || "").slice(0, 4) || 0,
      vizinha: viz ? viz.c.image : "",
      vizinhaNumero: viz ? String(viz.c.number || "") : "",
    });
  });
  return { jogo, nome, prefixos, cartas };
}

export function leCatalogo(src) {
  return JSON.parse(src.slice(src.indexOf("["), src.lastIndexOf("]") + 1));
}

// Largura e altura de um WebP (lossy "VP8 ", lossless "VP8L" ou estendido
// "VP8X", que é o que o canvas grava quando a imagem tem alfa — os cantos
// arredondados). null se não é WebP.
export function medidaWebp(buf) {
  const b = Buffer.from(buf);
  if (b.length < 30 || b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WEBP") return null;
  const tipo = b.toString("ascii", 12, 16);
  if (tipo === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3), alfa: !!(b[20] & 0x10) };
  if (tipo === "VP8L") {
    const v = b.readUInt32LE(21);
    return { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff), alfa: !!((v >> 28) & 1) };
  }
  if (tipo === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, alfa: false };
  return null;
}

// A imagem está na receita? 63:88 (altura = largura × 88/63, ±1 px de
// arredondamento), no máximo 640 de largura.
export function confereReceita({ w, h }) {
  if (w > 640) return `largura ${w} acima de 640`;
  if (Math.abs(h - Math.round((w * 88) / 63)) > 1) return `${w}×${h} fora de 63:88`;
  return "";
}

// Imagem curada que já existe pra carta (qualquer extensão, qualquer -vN).
export async function curadaExistente(pastaAssets, id) {
  if (!existsSync(pastaAssets)) return "";
  const nomes = await readdir(pastaAssets);
  const re = new RegExp("^" + id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(-v\\d+)?\\.(webp|jpe?g|png)$");
  return nomes.find((n) => re.test(n)) || "";
}

// Confere e aplica uma exportação da extensão: copia cada <id>.webp pra
// assets/cards/<jogo>/ e registra a procedência em data/vintage/imagens-lojas.json.
// Pula (com o motivo) carta que não existe, que já tem imagem no catálogo ou
// imagem curada, ou arquivo fora da receita. seco = só diz o que faria.
export async function aplicaExportacao(pasta, { raiz, seco = false, hoje = new Date().toISOString().slice(0, 10) } = {}) {
  const proc = JSON.parse(await readFile(join(pasta, "procedencia.json"), "utf8"));
  const jogo = proc.jogo;
  if (!/^[a-z0-9-]+$/.test(jogo || "")) throw new Error("procedencia.json sem jogo");
  const catalogo = leCatalogo(await readFile(join(raiz, "data", jogo, "cards.js"), "utf8"));
  const porId = new Map(catalogo.map((c) => [c.id, c]));
  const destino = join(raiz, "assets", "cards", jogo);
  const regPath = join(raiz, "data", "vintage", "imagens-lojas.json");
  const registro = existsSync(regPath) ? JSON.parse(await readFile(regPath, "utf8")) : {};
  const feitas = [], puladas = [];
  for (const im of proc.imagens || []) {
    const c = porId.get(im.id);
    if (!c) { puladas.push([im.id, "não existe no catálogo"]); continue; }
    if (c.image) { puladas.push([im.id, "já tem imagem no catálogo"]); continue; }
    const ja = await curadaExistente(destino, im.id);
    if (ja) { puladas.push([im.id, "já tem imagem curada (" + ja + ")"]); continue; }
    const arq = join(pasta, im.arquivo || im.id + ".webp");
    if (!existsSync(arq)) { puladas.push([im.id, "arquivo não veio na exportação"]); continue; }
    const m = medidaWebp(await readFile(arq));
    if (!m) { puladas.push([im.id, "não é WebP"]); continue; }
    const fora = confereReceita(m);
    if (fora) { puladas.push([im.id, fora]); continue; }
    if (!seco) {
      await mkdir(destino, { recursive: true });
      await copyFile(arq, join(destino, im.id + ".webp"));
    }
    registro[im.id] = {
      loja: im.loja,
      anuncio: im.url,
      foto: im.foto,
      titulo: im.titulo,
      revisado: im.revisado ? new Date(im.revisado).toISOString().slice(0, 10) : "",
      aplicado: hoje,
      lista: proc.lista,
    };
    feitas.push({ id: im.id, w: m.w, h: m.h });
  }
  if (!seco && feitas.length) {
    const ordenado = Object.fromEntries(Object.keys(registro).sort().map((k) => [k, registro[k]]));
    await writeFile(regPath, JSON.stringify(ordenado, null, 2) + "\n");
  }
  return { jogo, feitas, puladas };
}
