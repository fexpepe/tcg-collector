// Cloudflare Pages Function: /hub. No site, a página de sempre, com o nonce da CSP.
//
// O app (mobile/) na versão 1.0.0 abre aqui, e a entrada dele é o /home. Com o
// theme.js levando, eram duas páginas seguidas na abertura, e no Android 15+ a tela
// às vezes pulava 49 px (a história está em abrindoOApp, no sw.js). Aqui ele já
// recebe o /home. Vale só até o service worker existir no aparelho: depois quem
// troca é ele, que sabe se já há uma tela do site aberta. Por isso o pedido que o
// navegador adianta pra ele (navigation preload) passa direto.
import { paginaComNonce } from "./_lib/csp-borda.js";
import { headDoGet } from "./_lib/borda.js";

// O "Jogos" da barra de baixo também é o /hub, mas vem de uma tela do site
// (same-origin). O service worker baixando o hub.html não é navegação.
export function abrindoOApp({ headers }) {
  return /\bSleevuApp\//.test(headers.get("user-agent") || "")
    && headers.get("sec-fetch-mode") === "navigate"
    && /^(none|cross-site)$/.test(headers.get("sec-fetch-site") || "")
    && !headers.has("service-worker-navigation-preload");
}

export const onRequestGet = ({ request, next }) => {
  if (!abrindoOApp(request)) return paginaComNonce({ request, next });
  return new Response(null, { status: 302, headers: { location: new URL("/home", request.url).href, "cache-control": "no-store" } });
};

export const onRequestHead = headDoGet(onRequestGet);
