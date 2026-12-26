// Preço de referência de carta VINTAGE tirado de vendas reais (2026-12-03).
//
// Carta vintage (Carddass Hyper Battle e afins) não tem preço em API nenhuma:
// nem TCGplayer, nem Cardmarket, nem PPT. O caminho foi ler as vendas
// concluídas direto nas lojas, pelo navegador (extensão em scripts/precos-vendas/extensao/),
// e guardar só o resumo por carta em data/vintage/precos-vendas.json.
//
// A régua (2026-12-25, pedido do Fernando: "o last sold é muito importante"):
//   - Dois mercados: EUA (eBay, lido pelo 130point) e Japão (Yahoo Leilões +
//     Mercari, juntos). Só venda avulsa: sem lote, graduada, danificada nem
//     versão com erro.
//   - O preço parte da ÚLTIMA VENDA da carta, em qualquer dos dois mercados, e
//     só faz média com o que vendeu até 30 dias antes dela (JANELA). Venda mais
//     velha que isso não entra: carta que saiu por 200 ontem e por 50 há quatro
//     meses vale 200, porque o mercado mudou no meio, não porque a média caiu.
//   - Uma venda só basta. Quem nunca vendeu nos últimos 12 meses (LIMITE) fica
//     sem preço.
//   - Dentro da janela, cada mercado dá a sua MEDIANA (com 2 vendas, a média
//     das duas) e o preço da carta (`u`) é o MEIO entre os dois, com peso igual:
//     misturar todas as vendas daria, na prática, o preço do Japão, que vende
//     ~4× mais. Mercado sem venda na janela não entra.
//   - Duas vendas só, e uma vale mais de 5× a outra (DISCORDAM): a média não é
//     preço de nenhuma das duas, então vale a última. A No.42 do Visual Adventure
//     スペシャル saiu por ¥565.000 e, 13 dias depois, por ¥25.000 (2026-12-26).
//   - Ficam guardados os dois preços (`vu`, `vj`), quantas vendas contaram
//     (`nu`, `nj`) e o dia da última venda (`ul`): é ele que diz se o preço é
//     fresco ou velho, e não o dia da coleta (`d`).
//
// Até 2026-12-25 era a mediana dos 90 dias (ou das 5 últimas do ano), com 2
// vendas no mínimo por mercado (3 até 08/12). A janela larga puxava pra baixo a
// carta que subiu, e o mínimo deixava sem preço 371 cartas que tinham venda.
import { readFile } from "node:fs/promises";

// Só entra na média quem vendeu até tantos dias antes da última venda.
export const JANELA = 30;
// Venda mais velha que isto (dias antes da coleta) não dá preço.
export const LIMITE = 365;
// Duas vendas na janela mais longe que tantas vezes uma da outra: vale a última.
export const DISCORDAM = 5;
// Conferência à mão: preço de 1 ou 2 vendas a mais de tantas vezes (pra cima
// ou pra baixo) da mediana das vendas de antes. Não muda o preço, só avisa.
export const FORA_DA_CURVA = 3;
export const ARQUIVO = new URL("../../data/vintage/precos-vendas.json", import.meta.url);

export function mediana(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const arred = (v) => Math.round(v * 100) / 100;

// Uma exportação do coletor (um .txt por fonte) → { C04: [[dias, usd], ...] }.
// Linha: `C04|n151|r=3:70,4:120,...|e=...|g=...|x=...`. Só o campo `r` (vendas
// avulsas, `dias` = há quantos dias da coleta) entra no preço; o resto fica no
// arquivo pra auditoria.
export function lerExportacao(texto) {
  const out = {};
  for (const linha of String(texto).split(/\r?\n/)) {
    if (!linha.trim()) continue;
    const [num, , ...campos] = linha.split("|");
    const r = campos.find((c) => c.startsWith("r="));
    const v = r ? r.slice(2) : "";
    out[num] = v ? v.split(",").map((x) => x.split(":").map(Number)).filter(([d, u]) => d >= 0 && u > 0) : [];
  }
  return out;
}

// "2026-12-25" menos N dias.
export function diaMenos(data, dias) {
  return new Date(Date.parse(data + "T00:00:00Z") - dias * 86400000).toISOString().slice(0, 10);
}

// Entrada de uma carta em precos-vendas.json, ou null sem venda no ano.
// `eua` e `japao`: [[dias antes da coleta, usd], ...]; `data`: dia da coleta.
export function precoDaCarta({ eua, japao }, data) {
  const doAno = (v) => (v || []).filter(([d]) => d <= LIMITE);
  const us = doAno(eua), jp = doAno(japao);
  if (!us.length && !jp.length) return null;
  const ultima = Math.min(...[...us, ...jp].map(([d]) => d));
  const naJanela = (v) => {
    const perto = v.filter(([d]) => d <= ultima + JANELA).sort((a, b) => a[0] - b[0]);
    if (perto.length === 2 && perto[0][0] !== perto[1][0] && Math.max(perto[0][1] / perto[1][1], perto[1][1] / perto[0][1]) > DISCORDAM) perto.pop();
    return perto.map(([, u]) => u);
  };
  const u = naJanela(us), j = naJanela(jp);
  const vu = u.length ? arred(mediana(u)) : null, vj = j.length ? arred(mediana(j)) : null;
  const e = { u: vu && vj ? arred((vu + vj) / 2) : vu || vj };
  if (vu) { e.vu = vu; e.nu = u.length; }
  if (vj) { e.vj = vj; e.nj = j.length; }
  e.ul = diaMenos(data, ultima);
  e.d = data;
  return e;
}

// Preço de 1 ou 2 vendas muito longe do que a carta vinha vendendo: pode ser o
// mercado, pode ser anúncio na carta errada. Devolve a mediana das vendas de
// antes da janela (3 ou mais), ou null se está tudo dentro do normal.
export function foraDaCurva({ eua, japao }, preco) {
  if (!preco || (preco.nu || 0) + (preco.nj || 0) > 2) return null;
  const todas = [...(eua || []), ...(japao || [])].filter(([d]) => d <= LIMITE);
  const ultima = Math.min(...todas.map(([d]) => d));
  const antes = todas.filter(([d]) => d > ultima + JANELA).map(([, u]) => u);
  if (antes.length < 3) return null;
  const m = mediana(antes), q = preco.u / m;
  return q > FORA_DA_CURVA || q < 1 / FORA_DA_CURVA ? arred(m) : null;
}

export async function lePrecosVendas(arquivo = ARQUIVO) {
  try { return JSON.parse(await readFile(arquivo, "utf8")); } catch { return { cartas: {} }; }
}

// Grava as referências na tabela de preço do jogo (TCG_PRICING). Só os ids que
// existem no catálogo (`ids`): carta que saiu do catálogo não deixa preço
// órfão. `vd` = data da coleta; é por ele que a tela sabe que o preço veio de
// vendas e não do TCGplayer. `vl` = dia da última venda e `vn` = quantas vendas
// deram o preço: a tela diz os dois, porque aqui uma venda só já vale.
export function aplicaPrecosVendas(pricing, tabela, ids) {
  for (const [id, p] of Object.entries((tabela && tabela.cartas) || {})) {
    if (ids && !ids.has(id)) continue;
    if (!(p && p.u > 0)) continue;
    const e = { u: p.u, vd: p.d };
    if (p.vu > 0) e.vu = p.vu;
    if (p.vj > 0) e.vj = p.vj;
    if (p.ul) { e.vl = p.ul; e.vn = (p.nu || 0) + (p.nj || 0); }
    pricing[id] = Object.assign({}, pricing[id], e);
  }
  return pricing;
}

// O que cada sync faz no build com as cartas DELE: o preço que a coleta deu no
// build anterior sai e entra de novo, pra carta que saiu da tabela não ficar com
// preço velho. Os outros preços do arquivo (o One Piece moderno, por exemplo)
// ficam como estão.
export async function renovaPrecosVendas(pricing, cartas) {
  const ids = new Set(cartas.map((c) => c.id));
  for (const id of ids) if (pricing[id] && pricing[id].vd) delete pricing[id];
  return aplicaPrecosVendas(pricing, await lePrecosVendas(), ids);
}
