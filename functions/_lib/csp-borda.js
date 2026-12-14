// A detecção de robô da Cloudflare injeta um script depois da Function.
// A borda lê o nonce da CSP e o copia para esse script. Aqui só acrescentamos
// o nonce à política existente, sem liberar inline em geral nem usar a CSP
// de anúncios. Nenhuma tag do HTML recebe autorização extra.
// https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/
import { nonceNovo } from "../_vitrine-csp.js";
import { headDoGet } from "./borda.js";

export async function paginaComNonce({ request, next }) {
  // Um 304 poderia juntar o nonce novo com o script de uma resposta antiga.
  const pedido = new Headers(request.headers);
  for (const h of ["if-none-match", "if-modified-since", "if-range", "range"]) pedido.delete(h);
  const pagina = await next(new Request(request, { method: "GET", headers: pedido }));
  if (pagina.status !== 200 || !/^text\/html\b/i.test(pagina.headers.get("content-type") || "")) return pagina;

  const headers = new Headers(pagina.headers);
  const csp = headers.get("content-security-policy") || "";
  const scripts = /((?:^|;)\s*script-src\s+)([^;]+)/i.exec(csp);
  if (!scripts || !scripts[2].includes("'self'") || scripts[2].includes("'nonce-")) return pagina;
  headers.set("content-security-policy", csp.replace(scripts[0], scripts[1] + "'nonce-" + nonceNovo() + "' " + scripts[2]));
  headers.delete("etag");
  headers.delete("last-modified");
  headers.set("cache-control", "private, no-cache");
  return new Response(pagina.body, { headers });
}

export const headComNonce = headDoGet(paginaComNonce);
