// Cloudflare Pages Function: /en e /en/ — 301 pra home (2026-12-04).
//
// De 2026-11-28 até o passo 4 da troca de público, /en/ era a home em inglês:
// o mesmo index.html com os textos trocados na borda, com hreflang pra home em
// português em /. Desde o passo 4 a própria home é em inglês (o index.html já
// nasce assim, scripts/html-en.mjs) e o português é tradução de interface no
// mesmo endereço, então /en/ virou cópia da home. Leva 301 pra /, com a query
// (os links que circulam têm ?utm_…): o Google transfere o que a /en/ tinha
// pra home, que é a página que diz a mesma coisa. Quem chega sem idioma
// escolhido abre no do navegador (src/theme.js), como em toda página.
//
//   /en, /en/  -> 301 pra /
import { redireciona, headDoGet } from "./_lib/borda.js";

export const onRequestGet = async ({ request }) => redireciona(request, `/${new URL(request.url).search}`, 301);

export const onRequestHead = headDoGet(onRequestGet);
