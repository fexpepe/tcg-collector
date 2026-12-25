// Id novo de uma carta aposentada, pelo de-para do data/card-id-merges.json
// ({ prefixes, cards }); "" quando o id não mudou. MESMA regra do mergedCardId
// do src/shared.js: lá a tabela chega carimbada e enxuta ({ p, c }), aqui vem do
// arquivo. O par exato vence o prefixo de set.
// Mora em functions/_lib, e sem import nenhum, porque a borda (aposentados.js) e
// os scripts do build usam a mesma; o scripts/lib/set-supersede.mjs a reexporta.
export function resolveMergedId(id, merges) {
  const s = String(id || "");
  const m = merges || {};
  const cards = m.cards || {}, prefixes = m.prefixes || {};
  if (cards[s]) return cards[s];
  const corte = s.indexOf("-");
  if (corte > 0 && prefixes[s.slice(0, corte)]) return prefixes[s.slice(0, corte)] + s.slice(corte);
  return "";
}
