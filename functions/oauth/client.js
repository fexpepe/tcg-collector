// GET /oauth/client?client_id=…&redirect_uri=…: quem está pedindo acesso, pra
// tela /connect-ai mostrar. É aqui que se confere se o endereço de volta é
// mesmo daquele cliente: a tela só manda a pessoa pra um que passou.
import { cliente, destinoDe, json, voltaRegistrada } from "../_lib/ia-oauth.js";
export async function onRequestGet({ request }) {
  const u = new URL(request.url);
  const volta = u.searchParams.get("redirect_uri") || "";
  const c = await cliente(u.searchParams.get("client_id"), u.hostname);
  if (!c) return json({ erro: "cliente" }, 400);
  const d = destinoDe(volta);
  if (!d || !voltaRegistrada(volta, c.voltas)) return json({ erro: "volta" }, 400);
  return json({ nome: d.conhecido || c.nome, destino: d.destino, conhecido: !!d.conhecido, local: d.local });
}
