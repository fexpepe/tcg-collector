// Foto da GRADE das páginas ESTÁTICAS do prerender — o set em inglês
// (/games/<jogo>/<set>-en, ~4.300 no sitemap) e o artista (/artist/<slug>) —
// pelo espelho de imagens (2026-12-02).
//
// O app passou pro espelho (img.sleevu.app) em 2026-11; estas páginas ficaram
// pra trás com a URL crua do catálogo: o TCGplayer de 1000 px, o Scryfall de
// 488 e o Lorcast de 674 pra um tile de 120 a 190 px CSS. Medido em produção na
// primeira tela do desktop (02/12): One Piece 5,6 MB e Magic 4,3 MB de imagem,
// contra 0,76 e 0,69 MB das mesmas cartas na página do app. E a página
// pré-conectava só na TCGdex, então o Magic ainda pagava 231 ms de conexão com o
// Scryfall antes da primeira carta.
//
// Mesma regra de URL do app (urlEspelho, scripts/lib/img-mirror.mjs, travada
// contra o cliente e a borda em tests/img-mirror.test.mjs) e as mesmas larguras
// da grade dele: 300, 450 (só nos hosts em que TODA carta já tem a 450) e 600.
// A lista de hosts vem do out/img-mirror.json, que o apply-img-mirror.mjs grava
// no passo do deploy logo antes do prerender; sem ela (rodando local, ou o
// espelho fora do ar no deploy) a página sai com a origem, como antes.
//
// O que o app tem e estas páginas não: a cadeia de reserva do shared.js. Carta
// que entrou no catálogo depois da última rodada do espelho daria 404 na
// página estática. Por isso a <img> leva a origem em data-reserva (e o srcset
// dela em data-reserva-srcset), e o src/theme.js — o único script destas
// páginas — troca uma vez no erro.
import { urlEspelho, INTERMEDIARIA } from "./img-mirror.mjs";

// sizes medido no navegador (02/12, a grade é `repeat(auto-fill, minmax(120px,
// 1fr))` com 16 px de vão dentro de 40 px de margem de cada lado no celular):
// até 471 px de tela são duas colunas de exatamente 50vw − 48 px (132 px em
// 360, 147 em 390, 167 em 430); de 472 a 640 três ou quatro colunas, que o
// 50vw − 48 superestima (pede uma foto maior, nunca menor); acima de 640 o
// tile fica entre 122 e 142 px. Era "(max-width: 640px) 50vw, 150px": no
// celular 390 px com tela 3× pedia 585 px e levava a de 600, quando a de 450
// (441 px) já é nítida.
export const SIZES_GRADE_ESTATICA = "(max-width: 640px) calc(50vw - 48px), 142px";

// Reserva da TCGdex, a mesma de antes do espelho: low.webp (245×337, 14 KB)
// no src e o high.webp (600×825) no srcset pra tela densa. As outras fontes
// não têm variante no caminho e ficam com a URL do catálogo.
const QUALIDADE_RE = /(?:\/(?:low|high))?\.(?:png|webp|jpg)$/;
const daTcgdex = (u) => String(u || "").includes("assets.tcgdex.net");
export function fotoDaOrigem(u) {
  const s = String(u || "");
  if (!daTcgdex(s)) return { src: s, srcset: "" };
  const low = s.replace(QUALIDADE_RE, "/low.webp");
  const high = s.replace(QUALIDADE_RE, "/high.webp");
  return { src: low, srcset: `${low} 245w, ${high} 600w` };
}

// `u`: a URL ABSOLUTA do catálogo (a mesma que o app passa pro mirrorImg — a
// chave do espelho sai dela, não da variante reduzida). `espelho`: o
// out/img-mirror.json ({ hosts, geracoes, intermediaria }).
// Devolve { src, srcset, reserva, reservaSrcset }; reserva vazia = a foto já
// é a da origem.
export function fotoDaGrade(u, espelho) {
  const origem = fotoDaOrigem(u);
  const { hosts = [], geracoes = {}, intermediaria = [] } = espelho || {};
  const de = (w) => urlEspelho(u, hosts, w, geracoes);
  const m300 = de(300);
  if (!m300) return { src: origem.src, srcset: origem.srcset, reserva: "", reservaSrcset: "" };
  const host = new URL(u).host;
  const larguras = [300, intermediaria.indexOf(host) >= 0 ? INTERMEDIARIA : 0, 600].filter(Boolean);
  return {
    src: m300,
    srcset: larguras.map((w) => `${de(w)} ${w}w`).join(", "),
    reserva: origem.src,
    reservaSrcset: origem.srcset
  };
}

// Pré-conexão da página: a ORIGEM de onde sai a primeira carta com foto (é o
// LCP da página — preconnect é aposta, e a aposta certa é nesse host). Vazio
// quando nenhuma carta tem foto ou a foto é do próprio site (`siteOrigem`).
export function preconexaoDaGrade(urls, espelho, siteOrigem) {
  const primeira = (urls || []).find((u) => /^https:\/\//.test(String(u || "")));
  if (!primeira) return "";
  const origem = new URL(fotoDaGrade(primeira, espelho).src).origin;
  return origem === siteOrigem ? "" : origem;
}
