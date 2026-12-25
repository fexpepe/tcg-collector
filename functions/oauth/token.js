// POST /oauth/token: o código (ou a chave de renovar) vira um par novo de
// chaves. Quem decide é o banco (ia_troca e ia_renova, 20261223d); aqui se
// confere a forma do pedido e se fala a língua do OAuth.
import { comTeto, ESCOPO, ESCOPOS, json, origem, preflight, recurso } from "../_lib/ia-oauth.js";
import { rpc } from "../_lib/ia-banco.js";

export const onRequestOptions = preflight;

const erro = (error, error_description, status = 400) => json({ error, error_description }, status);

export async function onRequestPost({ request }) {
  let p;
  try { p = new URLSearchParams(await comTeto(request, 16384)); } catch (e) { return erro("invalid_request", "body too large"); }
  const v = (k) => p.get(k) || "";
  // A chave só vale pro /mcp daqui. Pedido pra outro recurso não é nosso.
  if (p.has("resource") && v("resource").replace(/\/$/, "") !== recurso(origem(request))) return erro("invalid_target", "unknown resource");
  if (!v("client_id")) return erro("invalid_request", "client_id is required");
  let par;
  try {
    if (v("grant_type") === "authorization_code") {
      if (!v("code") || !v("code_verifier") || !v("redirect_uri")) return erro("invalid_request", "code, code_verifier and redirect_uri are required");
      par = await rpc("ia_troca", { p_codigo: v("code"), p_verificador: v("code_verifier"), p_cliente: v("client_id"), p_volta: v("redirect_uri") });
    } else if (v("grant_type") === "refresh_token") {
      if (!v("refresh_token")) return erro("invalid_request", "refresh_token is required");
      par = await rpc("ia_renova", { p_renova: v("refresh_token"), p_cliente: v("client_id") });
    } else return erro("unsupported_grant_type", "use authorization_code or refresh_token");
  } catch (e) {
    return json({ error: "temporarily_unavailable", error_description: "try again in a moment" }, 503, { "Retry-After": "30" });
  }
  if (!par) return erro("invalid_grant", "expired, already used or revoked");
  return json({ access_token: par.acesso, token_type: "Bearer", expires_in: par.expira, refresh_token: par.renova, scope: par.colecao ? ESCOPOS : ESCOPO }, 200, { Pragma: "no-cache" });
}
