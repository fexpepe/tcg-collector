// /pokedex — página de catálogo com vitrine (src/ads.js): serve o pokedex.html com a
// CSP de nonce que o AdSense exige. O porquê e as regras estão no
// functions/_vitrine-csp.js; a lista de páginas é a mesma da área "vitrine" do
// scripts/lib/css-areas.mjs (o tests/vitrine.test.mjs cruza as duas).
import { paginaComVitrine } from "./_vitrine-csp.js";

// A Cloudflare pode repetir o Link do deploy anterior no 103 antes de
// chamar a Function. A fonte tem URL estável. O CSS com hash é antecipado
// pelo próprio pokedex.html, junto da versão que realmente vai usá-lo.
export async function onRequestGet(context) {
  const pagina = await paginaComVitrine(context, "/pokedex.html");
  const link = pagina.headers.get("link");
  if (pagina.status !== 200 || !link) return pagina;
  const outros = link.split(/,\s*(?=<)/).filter((item) => !/^<\/styles\.[a-f0-9]{8}\.css>;/i.test(item));
  const headers = new Headers(pagina.headers);
  if (outros.length) headers.set("link", outros.join(", "));
  else headers.delete("link");
  return new Response(pagina.body, { headers });
}
