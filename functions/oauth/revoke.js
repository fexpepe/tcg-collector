// POST /oauth/revoke: "desconectar" do lado da IA (RFC 7009). A resposta é a
// mesma exista ou não a chave.
import { comTeto, json, preflight } from "../_lib/ia-oauth.js";
import { rpc } from "../_lib/ia-banco.js";
export const onRequestOptions = preflight;
export async function onRequestPost({ request }) {
  try {
    const chave = new URLSearchParams(await comTeto(request, 16384)).get("token");
    if (!chave) return json({ error: "invalid_request" }, 400);
    await rpc("ia_encerra", { p_chave: chave });
  } catch (e) { return json({ error: "temporarily_unavailable" }, 503, { "Retry-After": "30" }); }
  return json({}, 200);
}
