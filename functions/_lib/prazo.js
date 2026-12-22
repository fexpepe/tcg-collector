// Limite de espera das APIs que leem o D1 (21/12/2026). O banco não tem prazo
// próprio: numa hora ruim a consulta ficava pendurada e a tela junto, embora o
// cliente já saiba seguir sem a borda (chunks e índice estático) quando ela
// responde erro. Faltava o erro chegar.
//
// O corte é AQUI, e não no fetch do cliente: lá ele contaria também o tempo de
// baixar a resposta, e quem só tem a internet lenta trocaria uns 300 KB pelo
// catálogo inteiro. Medido em 21/12/2026, a busca global mais pesada ("dragon",
// 8 mil cartas com preço) leva 2,8 s; 5 s é banco com problema.
export const ESPERA_MS = 5000;

// A resposta do `trabalho`, ou a de `estourou()` se ele passar do prazo. O
// trabalho NÃO é cancelado: segue no waitUntil, e a busca que demorou ainda
// vai pro cache da borda e sai pronta na tentativa seguinte.
export async function comPrazo(context, trabalho, estourou, ms = ESPERA_MS) {
  let relogio;
  const prazo = new Promise((fim) => { relogio = setTimeout(() => fim(null), ms); });
  try {
    const resposta = await Promise.race([trabalho, prazo]);
    if (resposta) return resposta;
  } finally { clearTimeout(relogio); }
  try { context.waitUntil(trabalho.catch(() => {})); } catch (e) { /* sem waitUntil (teste): só responde */ }
  return estourou();
}

// 503 sem `off`: pro cliente é soluço (pausa curta), não "API desligada", que
// o faria parar de tentar por 5 minutos.
export const bancoLento = () => new Response(JSON.stringify({ erro: "lento" }), {
  status: 503,
  headers: {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'"
  }
});
