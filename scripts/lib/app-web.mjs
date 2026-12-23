// O pacote web do app (Capacitor, mobile/) — a parte PURA da montagem: o que
// entra, o que fica de fora e o que muda em cada arquivo. Quem copia os
// arquivos é o scripts/app-web.mjs; os testes (tests/app-web.test.mjs) usam
// estas mesmas funções.
//
// O app roda o MESMO código do site, servido de dentro do aparelho. O que só
// existe no servidor continua no servidor e é pedido a ORIGEM
// (https://sleevu.app): o catálogo (data/, ~550 MB, muda todo dia), as APIs da
// borda (/api/*) e as páginas que a borda monta. O pacote leva o código e a
// ponte (mobile/web/app-nativo.js), que entra como 1º script de toda página.
import { injetaEspelho } from "./img-mirror.mjs";

export const ORIGEM_PADRAO = "https://sleevu.app";

// Páginas do repositório que NÃO vão pro app:
//   mockup-*      rascunhos de layout (nem sobem pro site);
//   games.html    índice estático gerado no deploy (no app, /games abre o HUB);
//   admin.html, parceiro.html, blog-editor.html, scanner-fotos.html: telas de quem administra —
//                 são do navegador, e no app só aumentariam a superfície.
const PAGINA_FORA = /^(?:mockup-.*|games|admin|parceiro|blog-editor|scanner-fotos)$/;
export function paginaDoApp(nome) { return !PAGINA_FORA.test(nome); }

// Arquivos soltos da raiz que as páginas usam (ícones e o manifest, que a
// <link rel=manifest> pede). sw.js, robots, sitemap, _headers, _redirects e
// afins são do servidor e ficam de fora.
export const ARQUIVOS_DA_RAIZ = ["styles.css", "favicon.svg", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "manifest.json"];

// assets/: tudo, menos o que o deploy também não publica (matéria-prima dos
// logos e os README de cada pasta) e o motor do scanner (vendor/, ~10 MB).
// O motor entrava no pacote até 2026-10-10, mas no Galaxy S10 o worker dele
// ficava mudo dentro do app — os pedidos de dentro de um Web Worker dependem
// de o WebView repassá-los ao servidor do Capacitor. Agora o scan.js busca o
// motor no sleevu.app (ORIGEM_MOTOR), como o site, e o APK fica ~10 MB menor.
const ASSET_FORA = /(?:^|\/)README\.md$|^brand\/(?!sleevu-wordmark\.svg$)|^vendor\//;
export function assetDoApp(rel) { return !ASSET_FORA.test(rel); }

// ── game.js ──────────────────────────────────────────────────────────────────
// Os mesmos marcadores que o deploy troca por sed (MANIFEST e o espelho de
// imagens), mais o dataDir de cada jogo, que no app aponta pra ORIGEM: é dele
// que saem o <script> do catálogo e o fetch das fatias de índice.
export function transformaGameJs(texto, { origem = ORIGEM_PADRAO, hostsEspelho = [], geracoesEspelho = {}, intermediariaEspelho = [] } = {}) {
  let out = texto;
  const troca = (re, por, oQue) => {
    if (!re.test(out)) throw new Error(`app-web: não achei ${oQue} no src/game.js — o formato mudou?`);
    out = out.replace(re, por);
  };
  troca(/var MANIFEST = false; \/\* SLEEVU_MANIFEST \*\//, "var MANIFEST = true; /* SLEEVU_MANIFEST */", "o marcador SLEEVU_MANIFEST");
  // Hosts espelhados, a geração de cada um e os que têm a 450: a mesma
  // injeção do deploy.
  try { out = injetaEspelho(out, { hosts: hostsEspelho, geracoes: geracoesEspelho, intermediaria: intermediariaEspelho }); }
  catch (e) { throw new Error(`app-web: ${e.message} — o formato mudou?`); }
  const antes = (out.match(/dataDir: "data\//g) || []).length;
  if (!antes) throw new Error("app-web: nenhum `dataDir: \"data/…\"` no src/game.js — o registro de jogos mudou?");
  out = out.replace(/dataDir: "data\//g, `dataDir: "${origem}/data/`);
  return { texto: out, jogos: antes };
}

// ── HTML ─────────────────────────────────────────────────────────────────────
// 1. A ponte logo depois do <head>, antes de qualquer outro script (o
//    theme.js e o game.js já leem o endereço). O Capacitor injeta o dele no
//    início do documento, então window.Capacitor existe quando ela roda.
// 2. Referência estática a data/ (o set-id-map de algumas páginas) vai pra
//    ORIGEM — no pacote não existe data/.
// 3. Só no index.html: <base href="/">. É ele que o Capacitor serve em TODO
//    endereço sem ponto (/games/pokemon/base-set…), e a ponte sai dali na
//    hora; mas o leitor antecipado do navegador já pediu src/theme.js etc.
//    relativos ao caminho fundo — 404 à toa. Na raiz a base é a mesma de
//    sempre. NÃO vai nas outras páginas: com base "/", href="?aba=x" e
//    href="" passariam a apontar pro início (as que têm base já tratam isso).
// 5. <meta name="sleevu-build"> com o commit do pacote ("app-<sha>"). No site
//    quem carimba é o hash-assets do deploy; é dele que o rastreio de erro
//    tira o `v` ("corrigido?" por leva — docs/PLANO-ANALYTICS-3.md, 4.3 item
//    7). Sem ele, todo erro do app chegaria sem versão, e depois de um live
//    update não daria pra saber se o erro é do JS velho ou do novo. A
//    comparação com o service worker (versaoNovaAssumiu) não roda no app:
//    lá não há SW.
export function transformaHtml(texto, { pagina, origem = ORIGEM_PADRAO, build = "app-dev" }) {
  const head = /<head(?:\s[^>]*)?>/i.exec(texto);
  if (!head) throw new Error(`app-web: ${pagina}.html sem <head>`);
  if (!/^app-[a-z0-9]+$/.test(build)) throw new Error(`app-web: build inválido: ${build}`);
  let ponte = `<script src="/src/app-nativo.js" data-pagina="${pagina}"></script>`;
  if (pagina === "index" && !/<base\s/i.test(texto)) ponte += `\n<base href="/">`;
  if (!/name="sleevu-build"/.test(texto)) ponte += `\n<meta name="sleevu-build" content="${build}">`;
  let out = texto.slice(0, head.index + head[0].length) + "\n" + ponte + texto.slice(head.index + head[0].length);
  out = out.replace(/(\s(?:src|href)=")(?:\.?\/)?data\//g, `$1${origem}/data/`);
  // O .ics dos lançamentos também é gerado no deploy: o link de assinar o
  // calendário abre o do servidor (no app, fora dele — o sistema cuida do .ics).
  out = out.replace(/(\shref=")(?:\.?\/)?lancamentos\.ics"/g, `$1${origem}/lancamentos.ics"`);
  out = out.replace(RE_VITRINE, "");
  out = out.replace(RE_TURNSTILE, "");
  return out;
}

// 6. Sem o Turnstile (captcha do link mágico) no app. O login não roda dentro
//    do app — o botão abre a página do SITE no navegador do sistema, onde o
//    widget funciona —, e aqui ele só tentaria montar um widget escondido numa
//    origem que o painel da Cloudflare não libera (capacitor://localhost).
const RE_TURNSTILE = /[ \t]*<script\b[^>]*\bsrc="https:\/\/challenges\.cloudflare\.com\/turnstile\/[^"]*"[^>]*><\/script>[ \t]*\r?\n?/g;
export const temTurnstile = (html) => new RegExp(RE_TURNSTILE.source).test(html);

// 4. Sem vitrine (src/ads.js) no app. O AdSense dentro de WebView viola a
//    política do Google (no app seria AdMob), e a "casa" da vitrine pede
//    apoio por Pix/Ko-fi — pagamento fora da loja, que a Apple e o Google
//    restringem. (Até 2026-11-09 ele ainda tirava os anúncios por 30 dias,
//    o que era desbloqueio digital pago; esse período saiu.)
//    Sem o script a página fica como sempre ficou sem vitrine.
const RE_VITRINE = /[ \t]*<script\b[^>]*\bsrc="\/?src\/ads\.js"[^>]*><\/script>[ \t]*\r?\n?/g;
export const temVitrine = (html) => new RegExp(RE_VITRINE.source).test(html);

// ── CSS ──────────────────────────────────────────────────────────────────────
// Entalhe e barras do sistema. O site já desenha por baixo da barra de status
// (viewport-fit=cover, o mesmo do PWA no iPhone) e afasta o conteúdo com
// env(safe-area-inset-*). No iOS isso vale igual no app. No Android o app é
// edge-to-edge (alvo SDK 36), e a WebView anterior à 140 não entrega a medida
// certa no env(); o Capacitor 8 (plugin SystemBars, ligado por padrão) injeta
// a medida em --safe-area-inset-*. Aqui cada env() ganha a variável na frente,
// com o próprio env() como reserva — no site nada muda, a troca é só no pacote.
export function transformaCss(texto) {
  return texto.replace(/env\(safe-area-inset-(top|right|bottom|left)(\s*,\s*[^)]*)?\)/g,
    (todo, lado) => `var(--safe-area-inset-${lado}, ${todo})`);
}

// ── A ponte ──────────────────────────────────────────────────────────────────
export function preenchePonte(texto, { origem = ORIGEM_PADRAO, paginas, supabase }) {
  let out = texto;
  const troca = (re, por, oQue) => {
    if (!re.test(out)) throw new Error(`app-web: não achei ${oQue} em mobile/web/app-nativo.js`);
    out = out.replace(re, por);
  };
  troca(/var ORIGEM = "[^"]*"; \/\* SLEEVU_APP_ORIGEM \*\//, `var ORIGEM = ${JSON.stringify(origem)}; /* SLEEVU_APP_ORIGEM */`, "SLEEVU_APP_ORIGEM");
  troca(/var PAGINAS = \[[^\]]*\]; \/\* SLEEVU_APP_PAGINAS \*\//, `var PAGINAS = ${JSON.stringify(paginas)}; /* SLEEVU_APP_PAGINAS */`, "SLEEVU_APP_PAGINAS");
  if (!supabase || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabase.url) || !supabase.chave) throw new Error("app-web: Supabase do login sem url/chave");
  troca(/var SUPABASE = \{[^}]*\}; \/\* SLEEVU_APP_SUPABASE \*\//, `var SUPABASE = ${JSON.stringify({ url: supabase.url, chave: supabase.chave })}; /* SLEEVU_APP_SUPABASE */`, "SLEEVU_APP_SUPABASE");
  return out;
}

// O Supabase que a ponte usa pra trocar o código do login (PKCE) por sessão:
// o MESMO do site, lido do src/shared.js (é a chave pública, a "publishable").
// Uma fonte só: se o projeto do Supabase mudar lá, o app acompanha.
export function supabaseDoSite(sharedJs) {
  const url = /const SUPABASE_URL = "([^"]+)";/.exec(sharedJs);
  const chave = /const SUPABASE_KEY = "([^"]+)";/.exec(sharedJs);
  if (!url || !chave) throw new Error("app-web: não achei SUPABASE_URL/SUPABASE_KEY no src/shared.js");
  return { url: url[1], chave: chave[1] };
}

// Origem válida: https (ou http só em localhost, pra testar contra um servidor
// local), sem barra no fim e sem caminho.
export function confereOrigem(origem) {
  let u;
  try { u = new URL(origem); } catch { throw new Error(`app-web: --origem inválida: ${origem}`); }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (!(u.protocol === "https:" || (u.protocol === "http:" && local))) throw new Error(`app-web: --origem precisa ser https (http só em localhost): ${origem}`);
  if (u.pathname !== "/" || u.search || u.hash) throw new Error(`app-web: --origem é só o endereço, sem caminho: ${origem}`);
  return u.origin;
}
