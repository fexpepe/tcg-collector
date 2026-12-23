// POST /oauth/register: a IA se apresenta (RFC 7591). Nada é guardado: ver
// `registra` em functions/_lib/ia-oauth.js.
import { comTeto, json, preflight, registra } from "../_lib/ia-oauth.js";
export const onRequestOptions = preflight;
export async function onRequestPost({ request }) {
  let pedido;
  try { pedido = JSON.parse(await comTeto(request, 16384)); } catch (e) {
    return json({ error: "invalid_client_metadata", error_description: "send a JSON object" }, 400);
  }
  const r = registra(pedido);
  return json(r, r.error ? 400 : 201);
}
