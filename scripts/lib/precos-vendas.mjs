// Preço de referência de carta VINTAGE tirado de vendas reais (2026-12-03).
//
// Carta vintage (Carddass Hyper Battle e afins) não tem preço em API nenhuma:
// nem TCGplayer, nem Cardmarket, nem PPT. O caminho foi ler as vendas
// concluídas direto nas lojas, pelo navegador (extensão em scripts/precos-vendas/extensao/),
// e guardar só o resumo por carta em data/vintage/precos-vendas.json.
//
// A régua, decidida com o Fernando no piloto do First Stage:
//   - Dois mercados: EUA (eBay, lido pelo 130point, que mostra o preço REAL do
//     Best Offer aceito) e Japão (Yahoo Leilões + Mercari, juntos).
//   - Em cada mercado, a MEDIANA das vendas avulsas (sem lote, graduada,
//     danificada nem versão com erro): as dos últimos 90 dias se forem 3 ou
//     mais (MIN_VENDAS_90); senão as 5 mais recentes do último ano.
//   - Mercado com menos de 2 vendas em 12 meses fica de fora (MIN_VENDAS).
//     Até 2026-12-08 o corte era 3 ("mediana de 1 ou 2 vendas é sorte"); nesse
//     dia o Fernando baixou pra 2, em todos os jogos. Com 2 vendas o preço do
//     mercado é a média das duas. A janela de 90 dias continua pedindo 3: são
//     números separados de propósito, e baixar um não mexe no outro.
//   - O preço da carta (`u`) é o MEIO entre os dois mercados. Cada país pesa
//     igual: misturar todas as vendas numa mediana só dava, na prática, o preço
//     do Japão (lá vende ~4× mais), e o eBay sozinho deixava carta com poucas
//     vendas nos EUA decidir o preço. Com um mercado só, vale o dele.
//   - Os dois preços ficam guardados (`vu`, `vj`) e a tela mostra os três.
import { readFile } from "node:fs/promises";

// Mínimo de vendas no ano pro mercado entrar no preço (era 3 até 2026-12-08).
export const MIN_VENDAS = 2;
// Mínimo de vendas nos 90 dias pra usar só a janela curta.
export const MIN_VENDAS_90 = 3;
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

// Mediana de UM mercado, ou null se ele não tem venda suficiente.
export function referenciaDoMercado(vendas) {
  const todas = vendas || [];
  const em90 = todas.filter(([d]) => d <= 90);
  const base = em90.length >= MIN_VENDAS_90 ? em90 : todas.filter(([d]) => d <= 365).sort((a, b) => a[0] - b[0]).slice(0, 5);
  if (base.length < MIN_VENDAS) return null;
  return { v: arred(mediana(base.map(([, u]) => u))), n: base.length };
}

// Entrada de uma carta em precos-vendas.json, ou null sem nenhum mercado.
export function precoDaCarta({ eua, japao }, data) {
  const us = referenciaDoMercado(eua);
  const jp = referenciaDoMercado(japao);
  if (!us && !jp) return null;
  const e = { u: us && jp ? arred((us.v + jp.v) / 2) : (us || jp).v };
  if (us) { e.vu = us.v; e.nu = us.n; }
  if (jp) { e.vj = jp.v; e.nj = jp.n; }
  e.d = data;
  return e;
}

export async function lePrecosVendas(arquivo = ARQUIVO) {
  try { return JSON.parse(await readFile(arquivo, "utf8")); } catch { return { cartas: {} }; }
}

// Grava as referências na tabela de preço do jogo (TCG_PRICING). Só os ids que
// existem no catálogo (`ids`): carta que saiu do catálogo não deixa preço
// órfão. `vd` = data da coleta; é por ele que a tela sabe que o preço veio de
// vendas e não do TCGplayer.
export function aplicaPrecosVendas(pricing, tabela, ids) {
  for (const [id, p] of Object.entries((tabela && tabela.cartas) || {})) {
    if (ids && !ids.has(id)) continue;
    if (!(p && p.u > 0)) continue;
    const e = { u: p.u, vd: p.d };
    if (p.vu > 0) e.vu = p.vu;
    if (p.vj > 0) e.vj = p.vj;
    pricing[id] = Object.assign({}, pricing[id], e);
  }
  return pricing;
}
