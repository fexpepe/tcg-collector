// Id de carta e de set APOSENTADO, na borda (2026-12-25).
//
// O set que entrou por import com id escolhido por nós sai do catálogo quando a
// fonte o publica com o dela (scripts/retire-imported-sets.mjs), e o de-para
// fica no data/card-id-merges.json. O endereço com o NOME da carta já ganha 301
// pelo mapa do jogo (scripts/lib/cartas-movidas.mjs). Faltavam os dois links que
// levam o ID:
//   /games/<jogo>/_id/<id>?setName=…            o "compartilhar" do app
//   /detail?type=set&name=…&setId=<id>[&card=]  o link de set, que a lista de
//                                               Sets ainda gera quando dois sets
//                                               dividem o nome
// Os dois procuram o set pelo NOME, e o nome do set que saiu pode seguir no ar
// em outro: "SV-P Promotional Cards" era o svpj japonês e continua sendo o SV-PC
// chinês. Sem isto, o link da carta japonesa abria o set chinês, sem ela.
//
// O arquivo já é publicado com o site (35 KB) e só é lido por esses links: a
// visita comum a /games não passa por aqui.
import { jsonDoSite } from "./borda.js";
import { resolveMergedId } from "./id-merges.js";
import { cartasDoSet, slugsDasCartas } from "./slug-carta.js";

export const lerDePara = (env, request) => jsonDoSite(env, request, "/data/card-id-merges.json");

const aposentadoria = (merges, casa) => ((merges && merges.sets) || []).find((r) => r && r.from && r.to && casa(r));

// O pedido do link de set (pedidoDeSet do functions/detail.js) com os ids de
// hoje. O set que saiu é o do setId ou, no link que não o traz, o do id da carta,
// e o nome do link é DESCARTADO, como o src/detail.js faz: é o nome que saiu.
// Com carta, quem escolhe a edição é ela, porque a exceção de um set mora em
// outro idioma (a svpj-057-ja é a SV-P-057-zh-tw). Sem carta, é a região do link
// ou, sem ela, o idioma do set que saiu: o mesmo setId serve à japonesa e à
// chinesa.
const REGIAO = { en: "english", pt: "portuguese", ja: "japanese" };
export function pedidoDeHoje(pedido, merges) {
  const card = resolveMergedId(pedido.card, merges) || pedido.card;
  const r = aposentadoria(merges, (x) => x.from === pedido.setId
    || (card !== pedido.card && pedido.card.startsWith(`${x.from}-`)));
  if (!r) return { ...pedido, card };
  return { ...pedido, name: "", setId: r.to, region: card ? "" : pedido.region || REGIAO[r.lang] || "", card };
}

// "<set>/<carta>" de hoje pro id aposentado, ou null. `doNome` é o set que o
// link diz: é onde está a carta juntada em outra do MESMO set (mep-89 e
// mep-089). A do set que saiu inteiro está na página do chunk que ficou.
export async function cartaDeHoje(env, request, sets, id, doNome) {
  const merges = await lerDePara(env, request);
  const novo = resolveMergedId(id, merges);
  if (!novo) return null;
  const r = aposentadoria(merges, (x) => String(id).startsWith(`${x.from}-`));
  const arquivosDe = (slug) => (sets[slug] && sets[slug].f) || [];
  const candidatos = Object.keys(sets || {}).filter((slug) => slug === doNome
    || (r && arquivosDe(slug).some((f) => String(f).endsWith(`/${r.to}.json`))));
  // No máximo 4 páginas lidas, a mesma folga do link de set (functions/detail.js).
  for (const slug of candidatos.slice(0, 4)) {
    const listas = await Promise.all(arquivosDe(slug).map((f) => jsonDoSite(env, request, "/" + f)));
    const carta = slugsDasCartas(cartasDoSet([].concat(...listas.filter(Array.isArray)), sets[slug].n)).get(novo);
    if (carta) return `${slug}/${carta}`;
  }
  return null;
}
