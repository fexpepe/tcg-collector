// Cloudflare Pages Function: / — o anúncio pago cai na página do TEMA dele
// (2026-12-13).
//
// As campanhas do Meta Ads (08→18/12/2026) apontam todas pra home
// (sleevu.app/?utm_…). Na leitura de 13/12 o /admin mostrou 806 visitas
// pagas, só 6,9% delas vendo uma 2ª página (no orgânico, 13,9%) e umas 2
// ativações: quem tocava no anúncio de cartas vintage caía na landing geral,
// sem nada de vintage na tela. Trocar o destino no Ads Manager não deu: a
// conta que gere os anúncios é um login do Instagram, sem acesso à Página do
// Facebook, e todo anúncio editado ou duplicado volta como rascunho "Facebook
// Page Is Missing". O que o anúncio carrega e o site lê é o utm_content (o
// nome do anúncio, {{ad.name}} na UTM), então o desvio fica aqui: peça com
// tema próprio vai pra página do tema, com a query inteira — o shared.js de
// lá lê e limpa a etiqueta, e a 1ª página da visita no /admin já é a do tema.
//
// Na borda e não no theme.js: um location.replace no <head> da home deixa o
// shared.js (defer) da landing rodar enquanto a página nova não chega, e o
// pageview da "/" somado ao do destino contaria a visita como "engajou"
// (2+ páginas) — justamente a métrica que motivou a troca.
//
// 302: é desvio de campanha, não endereço que mudou. Peça fora do mapa (as de
// tema geral: en-spreadsheet, en-free-features, pt-camera-codigo e os posts
// do Instagram) segue na landing como sempre. O mapa pode ficar depois que a
// campanha acabar: sem o anúncio no ar, ninguém chega com essas etiquetas.
// Anúncio novo com tema próprio = uma linha aqui, com o nome exato dele.
//
// O /games não serve de destino: é página estática sem o shared.js, e a
// visita paga sumiria do /admin. A grade de jogos com medição é o /hub.
//
//   /?utm_content=<peça do mapa>  -> 302 pra página do tema, query junto
//   /  (qualquer outra coisa)     -> a home de sempre (next())
import { paginaComNonce } from "./_lib/csp-borda.js";
import { redireciona, headDoGet } from "./_lib/borda.js";

export const DESTINO_DA_PECA = {
  "pt-vintage": "/vintage",
  "en-vintage": "/vintage",
  "pt-binders-51-jogos": "/hub",
  "en-every-game": "/hub",
  "pt-pokemon-valor": "/games/pokemon"
};

// Destino (caminho + query original) ou null. Compara em minúsculas, como o
// shared.js grava o utm_content; hasOwnProperty pra "__proto__" e cia. não
// acharem nada no objeto.
export function destinoDoAnuncio(url) {
  const u = new URL(url);
  const peca = String(u.searchParams.get("utm_content") || "").trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(DESTINO_DA_PECA, peca)) return null;
  return DESTINO_DA_PECA[peca] + u.search;
}

export const onRequestGet = async ({ request, next }) => {
  const destino = destinoDoAnuncio(request.url);
  return destino ? redireciona(request, destino, 302) : paginaComNonce({ request, next });
};

export const onRequestHead = headDoGet(onRequestGet);
