// O site e o app consultam a mesma origem. Só os pares fixos saem daqui.
// Nunca repasse parâmetros, cookies ou cabeçalhos do visitante às fontes.
import { daAwesome, daCoinbase } from "../_lib/cambio.js";

const AWESOME = "https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL";
const COINBASE = "https://api.coinbase.com/v2/exchange-rates?currency=USD";

// Mesmo com duas tentativas, deixe tempo para a reserva antes dos 2,5 s
// da primeira tela. Não propague corpo de erro, URL ou credenciais.
async function consulta(url, interpreta, headers) {
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), 950);
  try {
    // O Pages aceita "manual" nas versões anteriores do runtime. O !ok
    // abaixo recusa 3xx sem seguir o destino nem repassar a chave.
    const res = await fetch(url, { signal: controle.signal, headers, redirect: "manual" });
    if (!res.ok) return { falha: "http-" + res.status };
    const taxas = interpreta(await res.json());
    return taxas ? { taxas } : { falha: "invalida" };
  } catch (e) {
    return { falha: controle.signal.aborted ? "timeout" : e instanceof SyntaxError ? "json" : "rede" };
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequestGet({ request, env, waitUntil }) {
  const chave = new Request(new URL("/api/fx", request.url));
  const cache = globalThis.caches?.default;
  try {
    const anterior = await cache?.match(chave);
    if (anterior) return anterior;
  } catch { /* cache indisponível, consulta as fontes */ }

  const credencial = env?.AWESOMEAPI_KEY ? { "x-api-key": env.AWESOMEAPI_KEY } : undefined;
  const principal = await consulta(AWESOME, daAwesome, credencial);
  // A segunda fonte só é consultada quando a primeira falha. Nunca misture
  // moedas de momentos ou provedores diferentes.
  const alternativa = principal.taxas ? null : await consulta(COINBASE, daCoinbase);
  const taxas = principal.taxas || alternativa?.taxas;
  const headers = { "Cache-Control": taxas ? "public, max-age=300" : "public, max-age=60" };
  if (principal.falha) headers["X-FX-Awesome"] = principal.falha;
  if (alternativa?.falha) headers["X-FX-Coinbase"] = alternativa.falha;

  // O carimbo é o instante da consulta bem-sucedida. O cache não o renova.
  // Se ambas falharem, 204 mantém o caminho offline do arquivo do build.
  const resultado = taxas
    ? Response.json({ t: Date.now(), r: taxas, fonte: principal.taxas ? "awesomeapi" : "coinbase" }, { headers })
    : new Response(null, { status: 204, headers });
  if (cache && waitUntil) {
    try { waitUntil(cache.put(chave, resultado.clone()).catch(() => {})); } catch { /* cache opcional */ }
  }
  return resultado;
}
