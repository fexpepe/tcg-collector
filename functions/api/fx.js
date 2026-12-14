// Câmbio para o site e o app. A URL é fixa. A consulta não leva cabeçalhos,
// parâmetros nem credenciais do visitante para a AwesomeAPI.
import { daAwesome } from "../_lib/cambio.js";

const FONTE = "https://economia.awesomeapi.com.br/last/USD-BRL,EUR-BRL";

export async function onRequestGet({ request, waitUntil }) {
  const chave = new Request(new URL("/api/fx", request.url));
  const cache = globalThis.caches?.default;
  try {
    const anterior = await cache?.match(chave);
    if (anterior) return anterior;
  } catch { /* cache indisponível, consulta a fonte */ }

  let taxas;
  try {
    // Deixa tempo para a reserva antes do limite de 2,5 s da primeira tela.
    const resposta = await fetch(FONTE, { signal: AbortSignal.timeout(1800) });
    if (resposta.ok) taxas = daAwesome(await resposta.json());
  } catch { /* a reserva fica no cliente, inclusive offline */ }

  // Também compartilha a pausa após um 429. A ausência de cotação ao vivo
  // (204) manda o cliente usar data/fx.generated.json, sem guardar zeros.
  const resultado = taxas
    ? Response.json({ t: Date.now(), r: taxas }, { headers: { "Cache-Control": "public, max-age=300" } })
    : new Response(null, { status: 204, headers: { "Cache-Control": "public, max-age=60" } });
  if (cache && waitUntil) {
    try { waitUntil(cache.put(chave, resultado.clone()).catch(() => {})); } catch { /* cache opcional */ }
  }
  return resultado;
}
