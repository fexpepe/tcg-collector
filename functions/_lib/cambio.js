// Faixa de sanidade: um número fora dela é API quebrada, não o câmbio.
export function cotacaoSa(r) {
  return !!r && r.USD >= 2 && r.USD <= 20 && r.EUR >= 2 && r.EUR <= 25;
}

export function daAwesome(json) {
  const r = { USD: Number(json && json.USDBRL && json.USDBRL.bid), EUR: Number(json && json.EURBRL && json.EURBRL.bid) };
  return cotacaoSa(r) ? r : null;
}

// BRL e EUR por 1 USD, da mesma resposta. Dividir os dois valores dá BRL
// por 1 EUR. É uma referência de mercado, não o bid da AwesomeAPI.
export function daCoinbase(json) {
  const dados = json?.data;
  if (dados?.currency !== "USD") return null;
  const brl = Number(dados.rates?.BRL);
  const eur = Number(dados.rates?.EUR);
  if (!(eur > 0 && Number.isFinite(eur))) return null;
  const r = { USD: brl, EUR: brl / eur };
  if (!cotacaoSa(r)) return null;
  return { USD: Number(brl.toFixed(6)), EUR: Number(r.EUR.toFixed(6)) };
}
