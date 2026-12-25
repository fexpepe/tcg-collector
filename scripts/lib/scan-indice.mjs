// Índice do scanner 2 (docs/PLANO-SCANNER-2.md, Fase 2): a parte PURA — em que
// arquivo cada carta entra, o que mudou desde ontem, e o formato binário que o
// celular vai baixar. Usada pelo job (scripts/scan-indice.mjs) e pelos testes.
//
// A rede transforma a imagem da carta em 256 números (a "impressão digital"),
// e reconhecer é achar a impressão mais parecida. Aqui cada impressão vira 256
// inteiros de 1 byte: medido em 23/12/2026, o acerto é o mesmo do número cheio
// e o arquivo cai a um quarto.
//
// Um arquivo por GRUPO (o jogo; no Pokémon, o jogo e o idioma):
//   <grupo>.<hash>.bin   n × 256 bytes (int8), uma linha por carta
//   <grupo>.<hash>.json  { ids: [...] } na MESMA ordem das linhas
// Mais o compacto de todos os jogos (1 bit por número, 32 bytes por carta),
// pro modo automático. O hash no nome deixa os arquivos imutáveis no cache; quem
// diz qual vale é o scan/atual.json, sem cache.
import { createHash } from "node:crypto";

export const PASTA = "scan/";
export const ATUAL = "scan/atual.json";
export const DIM = 256;
export const BYTES_COMPACTO = DIM / 8;
// Entrada da rede: a carta em pé, RGB, normalizada como no treino (as médias do
// ImageNet, de onde saíram os pesos de partida).
export const LARGURA = 160, ALTURA = 224;
export const MEDIA = [0.485, 0.456, 0.406], DESVIO = [0.229, 0.224, 0.225];

export const hashDe = (b, n = 10) => createHash("sha256").update(b).digest("hex").slice(0, n);

// O Pokémon é o único jogo com o MESMO catálogo em cinco idiomas: junto, o
// arquivo passaria de 20 MB pra quem só tem carta em português. O chinês fica
// num grupo só (simplificado e tradicional).
export function grupoDe(jogo, idioma) {
  if (jogo !== "pokemon") return jogo;
  const l = String(idioma || "en").toLowerCase();
  return l === "en" ? "pokemon" : `pokemon-${l.slice(0, 2)}`;
}

// A assinatura da imagem que está no espelho, a partir da entrada do índice
// dele ([tamanho, versão, dia, geração, fonte, 450] — ver mirror-r2.mjs). O dia
// fica de fora: a reconferência semanal só muda o dia, e recalcularia à toa.
export function assinaturaDe(base, tem) {
  return tem ? hashDe(`${base}|${tem[0]}|${tem[1] || ""}|${tem[3] || 1}|${tem[4] || ""}`, 12) : "";
}

// Nem toda imagem está no espelho: as curadas pelo dono e as fotos de anúncio do
// Naruto (/assets/cards/<jogo>/) e as do One Piece vintage (data/onepiece/
// vintage-images/) são arquivos do próprio repositório. A primeira rodada
// (23/12/2026) só olhava https e pulou 3.050 cartas sem avisar. Devolve o
// caminho a partir da raiz, ou "" se a imagem não é um arquivo daqui.
export function arquivoLocal(u) {
  const p = String(u || "").replace(/[?#].*$/, "").replace(/^\//, "");
  if (!/^(assets|data)\/[\w./-]+\.(webp|jpe?g|png)$/i.test(p) || p.split("/").includes("..")) return "";
  return p;
}
// A assinatura delas é o conteúdo: trocar a foto mantendo o nome recalcula.
export const assinaturaLocal = (caminho, corpo) => hashDe(`${caminho}|${hashDe(corpo, 64)}`, 12);

// O que fazer com um grupo. `cartas`: [{ id, ass }], só as que TÊM imagem (no
// espelho ou no repositório). `estado`: id -> assinatura da rodada anterior. Carta com a mesma
// assinatura reaproveita a impressão; nova ou com arte trocada recalcula; a que
// saiu do catálogo sai do índice.
export function planoDoGrupo(cartas, estado) {
  const antes = estado || {};
  const calcular = [], manter = [], vistos = new Set();
  for (const c of cartas) {
    if (!c.ass || vistos.has(c.id)) continue;
    vistos.add(c.id);
    (antes[c.id] === c.ass ? manter : calcular).push(c);
  }
  const sairam = Object.keys(antes).filter((id) => !vistos.has(id));
  return { calcular, manter, sairam, mudou: calcular.length > 0 || sairam.length > 0 };
}

// Pixels RGB (bytes, 160×224) -> a entrada da rede, planar, na posição `i` do lote.
export function poeNoLote(lote, i, rgb) {
  const n = LARGURA * ALTURA;
  if (rgb.length !== n * 3) throw new Error(`imagem com ${rgb.length} bytes; esperava ${n * 3}`);
  const o = i * n * 3;
  for (let c = 0; c < 3; c++) {
    const m = MEDIA[c], d = DESVIO[c], p = o + c * n;
    for (let k = 0; k < n; k++) lote[p + k] = (rgb[k * 3 + c] / 255 - m) / d;
  }
}

// Impressão (números cheios) -> int8. A escala é de CADA carta (o maior valor
// vira 127): na busca o que conta é o ângulo, então quem lê divide pelo
// comprimento da linha.
export function paraInt8(v) {
  let max = 0;
  for (let i = 0; i < v.length; i++) max = Math.max(max, Math.abs(v[i]));
  const s = new Int8Array(v.length);
  if (!(max > 0)) return s;
  for (let i = 0; i < v.length; i++) s[i] = Math.round((v[i] * 127) / max);
  return s;
}
// int8 -> 1 bit por número (o sinal), pro compacto.
export function paraBits(q) {
  const b = new Uint8Array(q.length >> 3);
  for (let i = 0; i < q.length; i++) if (q[i] > 0) b[i >> 3] |= 128 >> (i & 7);
  return b;
}

// Junta as linhas de um grupo. `linhas`: Map id -> Int8Array. A ordem é a do
// id, estável: rodada sem mudança dá o mesmo arquivo e o mesmo hash.
export function montaGrupo(linhas) {
  const ids = [...linhas.keys()].sort();
  const bin = new Int8Array(ids.length * DIM);
  ids.forEach((id, i) => {
    const l = linhas.get(id);
    if (!l || l.length !== DIM) throw new Error(`impressão de ${id} com tamanho errado`);
    bin.set(l, i * DIM);
  });
  return { ids, bin: Buffer.from(bin.buffer) };
}
// O contrário: o .bin e os ids de volta em Map. Tamanho que não bate = arquivo
// trocado ou pela metade; lança, e o job recalcula o grupo.
export function abreGrupo(ids, bin) {
  if (!Array.isArray(ids) || bin.length !== ids.length * DIM) throw new Error(`índice com ${bin.length} bytes pra ${ids && ids.length} cartas`);
  const linhas = new Map();
  ids.forEach((id, i) => linhas.set(id, new Int8Array(bin.buffer, bin.byteOffset + i * DIM, DIM).slice()));
  return linhas;
}

export const semelhanca = (a, b) => {
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
};

// ── O que NÃO é carta ───────────────────────────────────────────────────────
// A loja põe uma figura de aviso ("Image Coming Soon") no lugar da foto que ainda não
// tem. Em 25/12/2026 ela estava no índice como 34 cartas de quatro jogos: apontar a
// câmera pra um cartão branco com texto achava uma delas. As figuras ficam em
// scripts/scan-rede/avisos/, e o job passa cada uma pela rede do dia; a mesma figura,
// recomprimida, dá 0,999, e a carta de verdade mais parecida com ela não chega a 0,7.
export const SEMELHANCA_AVISO = 0.98;
export const ehAviso = (linha, avisos) => avisos.some((a) => semelhanca(a, linha) >= SEMELHANCA_AVISO);
// O que entra no arquivo de um grupo, fora a rede. Mudou aqui, sobe o número: todo grupo
// publicado com o anterior é refeito uma vez, sem recalcular imagem nenhuma.
export const REGRA = 2;

// O compacto de todos os jogos: TODAS as cartas de cada grupo. Até 25/12/2026 quem tinha
// os mesmos bits (a reimpressão, a mesma carta em outro idioma) entrava uma vez só, pra
// economizar 370 KB em 15 MB. Mas o índice não serve só pra achar a arte: é por ele que o
// scanner sabe QUE edições existem, e 10.323 cartas nunca apareciam. Quem tinha uma delas
// na mão via a edição errada, sem pergunta nenhuma.
//
// Cada linha diz a POSIÇÃO da carta na lista de ids do grupo, e a posição só vale
// pra uma versão da lista: carta nova entra no meio e empurra as outras. Por isso
// cada grupo leva junto o nome do arquivo de ids a que se refere (o do hash), e é
// ESSE que o site abre, não o que o atual.json diz ser o do dia. `grupos`:
// [[grupo, arquivoDeIds, ids, bin]]. Sai { grupos: [[grupo, n, arquivoDeIds]],
// linhas: [posição no grupo] }.
export function montaCompacto(grupos) {
  const partes = [], linhas = [], resumo = [];
  for (const [grupo, arquivo, ids, bin] of grupos) {
    for (let i = 0; i < ids.length; i++) {
      partes.push(paraBits(new Int8Array(bin.buffer, bin.byteOffset + i * DIM, DIM)));
      linhas.push(i);
    }
    resumo.push([grupo, ids.length, arquivo]);
  }
  return { grupos: resumo, linhas, bin: Buffer.concat(partes) };
}
// O compacto publicado ainda fala dos índices de hoje, e de todas as cartas deles? Uma
// rodada que cai entre gravar o grupo e refazer o compacto deixa os dois desencontrados;
// a seguinte não teria carta nova pra calcular e não refaria nada sem esta conferência.
export function compactoEmDia(todos, jogos) {
  if (!todos || !Array.isArray(todos.grupos)) return false;
  const de = new Map(todos.grupos.map(([g, n, arquivo]) => [g, `${n} ${arquivo}`]));
  const agora = Object.keys(jogos);
  return de.size === agora.length && agora.every((g) => de.get(g) === `${jogos[g].n} ${jogos[g].ids}`);
}
