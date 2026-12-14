// Faixa de sanidade: um número fora dela é API quebrada, não o câmbio.
export function cotacaoSa(r) {
  return !!r && r.USD >= 2 && r.USD <= 20 && r.EUR >= 2 && r.EUR <= 25;
}

export function daAwesome(json) {
  const r = { USD: Number(json && json.USDBRL && json.USDBRL.bid), EUR: Number(json && json.EURBRL && json.EURBRL.bid) };
  return cotacaoSa(r) ? r : null;
}
