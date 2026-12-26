// Página de CARTA (/games/<jogo>/<set>/<carta>), montada na borda por
// functions/games/[[path]].js (2026-09-30).
//
// Até aqui ela era gerada no build pras ~1.500 cartas mais caras e mais vistas,
// em /card/<slug>. O teto de 20.000 arquivos do Cloudflare Pages não deixava ir
// além, e a TCGplayer aparece pra "nome da carta + número" justamente porque tem
// uma página por produto. Na borda não há teto: toda carta do catálogo tem
// página, montada na primeira visita e guardada no cache da borda.
//
// O texto é o mesmo molde da página estática antiga (título no orçamento do
// Google, parágrafo com os fatos da carta, ficha técnica, JSON-LD CreativeWork), com
// os endereços novos. Função pura: recebe os dados já resolvidos e devolve o
// HTML. Quem busca chunk, preço e casca é a Function, e o
// tests/pagina-carta.test.mjs testa daqui sem precisar da borda.
import { cardCode, alternateCodes, narutoCardGame } from "./card-code.js";
import { jsonLdSeguro } from "./json-ld.js";
import { rotuloDoDesempate } from "./desempate-carta.js";
import { urlDoEspelho } from "./img-espelho.js";

export const ORIGEM = "https://sleevu.app";
// Mesmo orçamento de título das páginas de set (ver o prerender): o Google
// mostra ~60-65 caracteres. O nome da carta nunca é cortado.
const TITULO_MAX = 65;

export function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
export function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, "&#39;");
}
// og:image e o `image` do JSON-LD precisam de URL absoluta (os crawlers
// ignoram relativa); imagem de catálogo pode vir como caminho do site.
export function absUrl(u) {
  const s = String(u || "");
  if (!s) return s;
  return /^https?:\/\//.test(s) ? s : `${ORIGEM}/` + s.replace(/^\/+/, "");
}

// Imagem que serve de PRÉVIA (og:image, twitter:image). SVG fica de fora: o
// Facebook, o X, o WhatsApp e o Discord não desenham SVG, e os logos de set do
// Magic são todos SVG — o link colado saía sem imagem nenhuma. Sem prévia
// própria, a página fica com o og-image.png genérico (e as dimensões dele).
export function imagemDePrevia(u) {
  const s = absUrl(u);
  return /\.svgz?(?:[?#]|$)/i.test(s) ? "" : s;
}

// Preço de referência em US$: o `u` do preço (mercado americano) ou, sem ele,
// o do Cardmarket (EUR) com a margem que o ranqueamento antigo já usava. Só
// serve pra ORDENAR; o que a página mostra é o precoDeReferencia.
export function precoUSD(entrada) {
  if (!entrada) return 0;
  if (entrada.u > 0) return entrada.u;
  if (entrada.e > 0) return entrada.e * 1.1;
  return 0;
}

// O preço que a página MOSTRA, na moeda em que ele foi cotado: o `u` em US$
// ou, sem ele, o do Cardmarket em €. Até 2026-10-13 a página exibia o euro
// convertido (× 1,1) com "US$" na frente, e o JSON-LD anunciava esse número
// como USD: um preço que não existe em mercado nenhum (o build já avisava
// "não exibimos convertido"). É a mesma régua do precoTexto do blog.
export function precoDeReferencia(entrada) {
  if (!entrada) return null;
  if (entrada.u > 0) return { valor: Number(entrada.u), moeda: "USD" };
  if (entrada.e > 0) return { valor: Number(entrada.e), moeda: "EUR" };
  return null;
}
// De que mercado é esse preço. O vintage com preço por vendas reais (`vd`) guarda
// a mediana de cada país que contou: `vu` (EUA) e `vj` (Japão). Até 2026-12-26 o
// texto dizia "no mercado americano" pra todo `u`, e 7.035 das 7.536 cartas
// vintage com preço só têm venda no Japão.
function mercadoDoPreco(entrada, moeda) {
  if (moeda === "EUR") return "eu";
  if (!entrada.vd || !(entrada.vj > 0)) return "us";
  return entrada.vu > 0 ? "us-jp" : "jp";
}
const NO_MERCADO = {
  us: { pt: "no mercado americano", en: "on the US market", es: "en el mercado estadounidense" },
  eu: { pt: "no mercado europeu (Cardmarket)", en: "on the European market (Cardmarket)", es: "en el mercado europeo (Cardmarket)" },
  jp: { pt: "no mercado japonês (Yahoo! e Mercari)", en: "on the Japanese market (Yahoo! and Mercari)", es: "en el mercado japonés (Yahoo! y Mercari)" },
  "us-jp": { pt: "na média dos mercados americano e japonês", en: "averaging the US and Japanese markets", es: "promedio de los mercados estadounidense y japonés" }
};
const SIMBOLO = { USD: "US$", EUR: "€" };
// "US$ 1.234,50": o texto da página é em português (o JSON-LD segue com ponto).
function precoPtBr(valor, moeda) {
  const [inteiro, centavos] = valor.toFixed(2).split(".");
  return `${SIMBOLO[moeda] || moeda} ${inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${centavos}`;
}

// DATA DO SET como o catálogo guarda (2026-11-16): o dia (2024-11-08), só o
// mês (1997-09, quase todo o vintage: Carddass, Gundam War, Harry Potter) ou
// só o ano (1999, o Gundam Carddass). Até aqui só a data completa passava, e
// 265 sets, quase todos vintage, saíam sem data na descrição do set, no texto
// da carta e na ficha. Logo os jogos em que "de quando é" mais pesa na busca.
// Devolve { ano, mes (1-12, 0 = sem mês), dia (0 = sem dia) } ou null.
export function partesDaData(iso) {
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?(?![\d-])/.exec(String(iso || "").trim());
  if (!m) return null;
  const mes = m[2] ? Number(m[2]) : 0;
  if (mes < 0 || mes > 12) return { ano: m[1], mes: 0, dia: 0 };
  const dia = mes && m[3] ? Number(m[3]) : 0;
  return { ano: m[1], mes, dia: dia >= 1 && dia <= 31 ? dia : 0 };
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES_EN = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];
const MESES_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
// "8 de novembro de 2024", "setembro de 1997", "1999" (o "em" da frase serve
// pros três). En e es mudam a preposição com a precisão: ver naData.
export function dataNaLingua(iso, lang) {
  const p = partesDaData(iso);
  if (!p) return "";
  if (!p.mes) return p.ano;
  const i = p.mes - 1;
  if (lang === "en") return p.dia ? `${MESES_EN[i]} ${p.dia}, ${p.ano}` : `${MESES_EN[i]} ${p.ano}`;
  const mes = (lang === "es" ? MESES_ES : MESES)[i];
  return p.dia ? `${p.dia} de ${mes} de ${p.ano}` : `${mes} de ${p.ano}`;
}
// A preposição antes da data: "on November 8, 2024" mas "in September 1997";
// "el 8 de noviembre" mas "en septiembre de 1997". O pt diz "em" nos três.
export function naData(dt, lang) {
  if (!dt) return "";
  const comDia = lang === "en" ? /\d, \d{4}$/.test(dt) : /^\d/.test(dt) && / de .* de /.test(dt);
  if (lang === "en") return `${comDia ? "on" : "in"} ${dt}`;
  if (lang === "es") return `${comDia ? "el" : "en"} ${dt}`;
  return `em ${dt}`;
}

// ── O que a carta é, nas três línguas (2026-11-11) ──────────────────────────
// O relatório de Páginas de 10/11 (docs/SEO.md) tinha 9.626 cartas
// "rastreadas, mas não indexadas": na mediana, só uns 20% do parágrafo eram
// próprios da carta, e pesavam mais as ~42 mil japonesas e chinesas do
// Pokémon. A página delas não dizia em lugar nenhum que a carta é japonesa ou
// chinesa (só a ficha, com "Idioma"), e a ficha saía com o que o catálogo
// guarda em inglês ou em japonês ("Tipo: Pokemon", "Estágio: Basic",
// "Série: 剣と盾") no meio do texto em português. As tabelas abaixo dão
// nome, nas três línguas do site, ao que o catálogo já sabe da carta (a
// série, só na ficha, que é em português).

// Edição (o idioma impresso). Chave: o `language` do catálogo, com zh-cn e
// zh-tw separados (simplificado na China, tradicional em Taiwan e Hong Kong:
// são impressões diferentes, e o colecionador procura por elas assim).
const EDICAO = {
  ja: { pt: "japonesa", en: "Japanese", es: "japonesa" },
  "zh-cn": { pt: "em chinês simplificado", en: "Simplified Chinese", es: "en chino simplificado" },
  "zh-tw": { pt: "em chinês tradicional", en: "Traditional Chinese", es: "en chino tradicional" },
  zh: { pt: "em chinês", en: "Chinese", es: "en chino" },
  ko: { pt: "coreana", en: "Korean", es: "coreana" },
  pt: { pt: "em português", en: "Portuguese", es: "en portugués" },
  fr: { pt: "em francês", en: "French", es: "en francés" },
  de: { pt: "em alemão", en: "German", es: "en alemán" },
  it: { pt: "em italiano", en: "Italian", es: "en italiano" },
  es: { pt: "em espanhol", en: "Spanish", es: "en español" }
};
export function edicaoDaCarta(card) {
  const l = String((card && card.language) || "en").toLowerCase();
  if (/^zh-(tw|hk)/.test(l)) return "zh-tw";
  if (l.startsWith("zh-cn")) return "zh-cn";
  const k = l.slice(0, 2);
  return k === "en" || !EDICAO[k] ? "" : k;
}

// Pokémon: categoria, estágio, tipo de energia, tipo de treinador e de
// energia. O catálogo guarda em inglês (TCGdex en e ja, TCGCSV) ou em
// português (TCGdex pt); os dois lados viram a mesma chave. O pt de saída é o
// da TCGdex pt, o mesmo que as cartas brasileiras já mostram no site; o es,
// o da TCGdex es (api.tcgdex.net/v2/es/types, stages, trainer-types).
const TERMOS = {
  pokemon: { de: ["Pokemon", "Pokémon"], pt: "Pokémon", en: "Pokémon", es: "Pokémon" },
  trainer: { de: ["Trainer", "Treinador"], pt: "Treinador", en: "Trainer", es: "Entrenador" },
  energy: { de: ["Energy", "Energia"], pt: "Energia", en: "Energy", es: "Energía" },
  basic: { de: ["Basic", "Básico"], pt: "Básico", en: "Basic", es: "Básico" },
  stage1: { de: ["Stage1", "Stage 1", "Estágio 1"], pt: "Estágio 1", en: "Stage 1", es: "Fase 1" },
  stage2: { de: ["Stage2", "Stage 2", "Estágio 2"], pt: "Estágio 2", en: "Stage 2", es: "Fase 2" },
  baby: { de: ["Baby"], pt: "Bebê", en: "Baby", es: "Bebé" },
  restored: { de: ["RESTORED", "RESTAURADO", "RECREADO"], pt: "Restaurado", en: "Restored", es: "Recreado" },
  // Mecânicas: o nome é o mesmo, menos o VSTAR, que a TCGdex pt e es chama de
  // V-ASTRO (é o que as cartas brasileiras do site já mostram).
  vmax: { de: ["VMAX"], pt: "VMAX", en: "VMAX", es: "VMAX" },
  vstar: { de: ["VSTAR", "V-ASTRO"], pt: "V-ASTRO", en: "VSTAR", es: "V-ASTRO" },
  vunion: { de: ["V-UNION", "V-UNIÓN"], pt: "V-UNION", en: "V-UNION", es: "V-UNIÓN" },
  break: { de: ["BREAK"], pt: "BREAK", en: "BREAK", es: "BREAK" },
  lvx: { de: ["LV.X"], pt: "LV.X", en: "LV.X", es: "LV.X" },
  grass: { de: ["Grass", "Planta"], pt: "Planta", en: "Grass", es: "Planta" },
  fire: { de: ["Fire", "Fogo"], pt: "Fogo", en: "Fire", es: "Fuego" },
  water: { de: ["Water", "Água"], pt: "Água", en: "Water", es: "Agua" },
  lightning: { de: ["Lightning", "Elétrico"], pt: "Elétrico", en: "Lightning", es: "Rayo" },
  psychic: { de: ["Psychic", "Psíquico"], pt: "Psíquico", en: "Psychic", es: "Psíquico" },
  fighting: { de: ["Fighting", "Lutador"], pt: "Lutador", en: "Fighting", es: "Lucha" },
  darkness: { de: ["Darkness", "Sombrio"], pt: "Sombrio", en: "Darkness", es: "Oscura" },
  metal: { de: ["Metal"], pt: "Metal", en: "Metal", es: "Metálica" },
  dragon: { de: ["Dragon", "Dragão"], pt: "Dragão", en: "Dragon", es: "Dragón" },
  fairy: { de: ["Fairy", "Fada"], pt: "Fada", en: "Fairy", es: "Hada" },
  colorless: { de: ["Colorless", "Incolor"], pt: "Incolor", en: "Colorless", es: "Incolora" },
  supporter: { de: ["Supporter", "Apoiador"], pt: "Apoiador", en: "Supporter", es: "Partidario" },
  item: { de: ["Item"], pt: "Item", en: "Item", es: "Objeto" },
  tool: { de: ["Tool", "Ferramenta"], pt: "Ferramenta", en: "Pokémon Tool", es: "Herramienta" },
  stadium: { de: ["Stadium", "Estádio"], pt: "Estádio", en: "Stadium", es: "Estadio" },
  tm: { de: ["Technical Machine"], pt: "Máquina Técnica", en: "Technical Machine", es: "Máquina Técnica" },
  normal: { de: ["Normal"], pt: "Básica", en: "Basic", es: "Básica" },
  special: { de: ["Special", "Especial"], pt: "Especial", en: "Special", es: "Especial" }
};
const CHAVE_DO_TERMO = new Map();
for (const [k, v] of Object.entries(TERMOS)) for (const d of v.de) CHAVE_DO_TERMO.set(d.toLowerCase(), k);
const chaveDoTermo = (s) => CHAVE_DO_TERMO.get(String(s == null ? "" : s).trim().toLowerCase()) || "";
// Idioma sem o termo cai no inglês, depois no pt (docs/IDIOMAS.md).
const termo = (k, lang) => (TERMOS[k] ? TERMOS[k][lang] || TERMOS[k].en || TERMOS[k].pt : "");
// "Darkness;Metal", "Psychic, Metal" ou array: os tipos conhecidos, sem repetir.
const TIPOS_DE_ENERGIA = new Set(["grass", "fire", "water", "lightning", "psychic", "fighting", "darkness", "metal", "dragon", "fairy", "colorless"]);
function chavesDosTipos(v) {
  const lista = Array.isArray(v) ? v : String(v == null ? "" : v).split(/[;,]/);
  return [...new Set(lista.map(chaveDoTermo).filter((k) => TIPOS_DE_ENERGIA.has(k)))];
}

// Kana, CJK e formas de largura cheia, montado por código como no
// slug-carta.js (as ferramentas de edição trocam o escape unicode pelo
// caractere literal sem avisar).
const faixa = (a, b) => String.fromCharCode(a) + "-" + String.fromCharCode(b);
const CJK_NOME = new RegExp("[" + faixa(0x3040, 0x30ff) + faixa(0x3400, 0x9fff) + faixa(0xff00, 0xffef) + "]");

// Série (a era do Pokémon TCG) na ficha, pelo id que o catálogo guarda:
// minúsculo nos sets da TCGdex en/pt ("swsh"), maiúsculo nos japoneses e
// chineses ("S", "SV"). Na ficha das japonesas saía "Série: 剣と盾"; agora sai
// "Espada e Escudo (剣と盾)": o original fica, que é como ela vem impressa e
// como o colecionador de lá procura.
const SERIES = {
  sv: "Escarlate e Violeta", swsh: "Espada e Escudo", s: "Espada e Escudo", sm: "Sol e Lua",
  xy: "XY", bw: "Preto e Branco", dp: "Diamante e Pérola", pl: "Platina", pt: "Platina", dpt: "Platina",
  hgss: "HeartGold e SoulSilver", me: "Megaevolução", m: "Megaevolução", ex: "EX", neo: "Neo",
  ecard: "e-Card", e: "e-Card", pmcg: "Pocket Monsters Card Game"
};
// Os nomes oficiais em inglês, pra página em inglês (JOGOS_RAIZ_EN, 2026-12-03).
const SERIES_EN = {
  sv: "Scarlet & Violet", swsh: "Sword & Shield", s: "Sword & Shield", sm: "Sun & Moon",
  xy: "XY", bw: "Black & White", dp: "Diamond & Pearl", pl: "Platinum", pt: "Platinum", dpt: "Platinum",
  hgss: "HeartGold & SoulSilver", me: "Mega Evolution", m: "Mega Evolution", ex: "EX", neo: "Neo",
  ecard: "e-Card", e: "e-Card", pmcg: "Pocket Monsters Card Game"
};
export function serieDaCarta(card, lang = "pt") {
  const id = String((card && card.setSerieId) || "").trim().toLowerCase();
  const original = String((card && card.setSerieName) || "").trim();
  const nome = (lang === "en" ? SERIES_EN : SERIES)[id] || "";
  if (!nome) return original;
  return CJK_NOME.test(original) ? `${nome} (${original})` : nome;
}

// O que a carta é no jogo, só no Pokémon (os outros jogos guardam outra
// coisa nesses campos): { cat, estagio, tipos, sub, dex, especie }.
export function especieDaCarta(card, game) {
  if (game !== "pokemon" || !card) return null;
  const cat = chaveDoTermo(card.category);
  if (cat === "pokemon") {
    const estagio = chaveDoTermo(card.stage);
    return {
      cat,
      estagio: ["basic", "stage1", "stage2", "baby", "restored", "vmax", "vstar", "vunion", "break", "lvx"].includes(estagio) ? estagio : "",
      tipos: chavesDosTipos(card.types),
      dex: Number(card.dexId) > 0 ? Number(card.dexId) : 0,
      especie: String(card.pokemonName || "").trim()
    };
  }
  if (cat === "trainer") {
    const sub = chaveDoTermo(card.trainerType);
    return { cat, sub: ["supporter", "item", "tool", "stadium", "tm"].includes(sub) ? sub : "" };
  }
  if (cat === "energy") {
    const sub = chaveDoTermo(card.energyType);
    return { cat, sub: ["normal", "special"].includes(sub) ? sub : "" };
  }
  return null;
}

// Carta secreta: o número impresso passa do total do set ("201/173"). É o
// que o colecionador de Pokémon chama de secret rare; nos outros jogos o
// número além do total quer dizer outra coisa (no Magic, as variantes de
// colecionador), por isso só no Pokémon.
export function eSecreta(card, game) {
  if (game !== "pokemon" || !card) return false;
  const n = String(card.number || "").trim();
  const t = String(card.setTotal || "").trim();
  return /^\d+$/.test(n) && /^\d+$/.test(t) && Number(t) > 0 && Number(n) > Number(t);
}

// "Psíquico", "Sombrio e Metal".
function listaNaLingua(nomes, lang) {
  if (nomes.length < 2) return nomes.join("");
  const e = lang === "en" ? " and " : lang === "es" ? " y " : " e ";
  return nomes.slice(0, -1).join(", ") + e + nomes[nomes.length - 1];
}

// A frase "é um Pokémon Básico do tipo Psíquico, o nº 716 da Pokédex".
// A espécie entra entre parênteses quando o nome da carta não a traz
// ("Rocket's Mewtwo" traz; "Here Comes Team Rocket!" não é Pokémon).
function fraseDaEspecie(lang, e, nomesDaCarta) {
  if (!e) return "";
  if (e.cat === "pokemon") {
    // "É um Pokémon." sozinho não diz nada.
    if (!e.estagio && !e.tipos.length && !e.dex) return "";
    const est = e.estagio ? termo(e.estagio, lang) : "";
    const tipos = listaNaLingua(e.tipos.map((k) => termo(k, lang)), lang);
    const plural = e.tipos.length > 1;
    const traz = e.especie && nomesDaCarta.some((n) => n.toLowerCase().includes(e.especie.toLowerCase()));
    const esp = e.especie && !traz && !CJK_NOME.test(e.especie) ? ` (${e.especie})` : "";
    if (lang === "en") {
      const tipoBit = tipos ? ` ${tipos}-type` : "";
      return `It is a${/^[AEIOU]/i.test(est || tipos || "P") ? "n" : ""}${est ? ` ${est}` : ""}${tipoBit} Pokémon${e.dex ? `, No. ${e.dex} in the Pokédex${esp}` : ""}.`;
    }
    if (lang === "es") {
      return `Es un Pokémon${est ? ` ${est}` : ""}${tipos ? ` de tipo${plural ? "s" : ""} ${tipos}` : ""}${e.dex ? `, el n.º ${e.dex} de la Pokédex${esp}` : ""}.`;
    }
    return `É um Pokémon${est ? ` ${est}` : ""}${tipos ? ` do${plural ? "s" : ""} tipo${plural ? "s" : ""} ${tipos}` : ""}${e.dex ? `, o nº ${e.dex} da Pokédex${esp}` : ""}.`;
  }
  const cat = termo(e.cat, lang);
  const sub = e.sub ? termo(e.sub, lang) : "";
  if (e.cat === "energy") {
    if (lang === "en") return `It is a${sub ? ` ${sub}` : "n"} Energy card.`;
    if (lang === "es") return `Es una carta de Energía${sub ? ` ${sub}` : ""}.`;
    return `É uma carta de Energia${sub ? ` ${sub}` : ""}.`;
  }
  if (lang === "en") return `It is a ${cat} card${sub ? ` (${sub})` : ""}.`;
  if (lang === "es") return `Es una carta de ${cat}${sub ? ` de tipo ${sub}` : ""}.`;
  return `É uma carta de ${cat}${sub ? ` do tipo ${sub}` : ""}.`;
}

function fraseDaSecreta(lang, f) {
  if (!f.secreta) return "";
  if (lang === "en") return `Its number (${f.numero}) is above the set's printed total (${f.total}): it is a secret rare, outside the regular numbering.`;
  if (lang === "es") return `Su número (${f.numero}) supera el total impreso del set (${f.total}): es una carta secreta, fuera de la numeración regular.`;
  return `O número dela (${f.numero}) passa do total impresso do set (${f.total}): é uma carta secreta, fora da numeração regular.`;
}

// ── O mercado DA carta (2026-11-11) ─────────────────────────────────────────
// A frase do preço era molde ("o preço de referência é apurado no mercado
// americano; no Sleevu ele aparece convertido em reais…"), igual nas 340 mil
// páginas. O chunk de preço que a borda já lê pra achar o preço traz mais:
// o valor de cada acabamento (`v`), as vendas graduadas PSA (`g`) e o preço
// das outras cartas do set, que dá a posição desta no set. São números da
// carta, que nenhuma outra página repete.

// Valor em texto: "US$ 1.234,50" (pt e es) e "US$1,234.50" (en).
function precoNaLingua(valor, moeda, lang) {
  if (lang !== "en") return precoPtBr(valor, moeda);
  const [inteiro, centavos] = Number(valor).toFixed(2).split(".");
  return `${SIMBOLO[moeda] || moeda}${inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${centavos}`;
}

// Acabamento do preço por variante, na ordem em que o colecionador lista.
const ACABAMENTO = {
  Normal: { pt: "Normal", en: "Normal", es: "Normal" },
  Holo: { pt: "Holo", en: "Holo", es: "Holo" },
  Reverse: { pt: "Reverse Holo", en: "Reverse Holo", es: "Reverse Holo" },
  "1st Edition": { pt: "1ª Edição", en: "1st Edition", es: "1.ª Edición" }
};

// Edição no plural, pra "entre as 30 cartas japonesas do set" quando a página
// do set mistura idiomas (o 151 inglês traz as impressões em português).
const EDICAO_PLURAL = {
  "": { pt: "em inglês", en: "English", es: "en inglés" },
  ja: { pt: "japonesas", en: "Japanese", es: "japonesas" },
  ko: { pt: "coreanas", en: "Korean", es: "coreanas" }
};
function edicaoNoPlural(ed, lang) {
  if (EDICAO_PLURAL[ed]) return EDICAO_PLURAL[ed][lang];
  return EDICAO[ed] ? EDICAO[ed][lang] : "";
}

// { valor, moeda, onde, posicao, comPreco, edicaoDoRanking, topo, variantes, psa }
// precoDe(carta) devolve a entrada do chunk de preço ({ u, e, v, g, vd, vu, vj })
// ou null. onde: a chave do NO_MERCADO.
export function mercadoDaCarta(card, cartas, precoDe, nomeDaCarta) {
  if (typeof precoDe !== "function") return null;
  const entrada = precoDe(card);
  const ref = precoDeReferencia(entrada);
  if (!ref) return null;
  // Posição no set, entre as cartas da MESMA edição: a impressão em
  // português não tem preço próprio e herda o da inglesa (basePricingId), e
  // contaria a mesma carta duas vezes. Ordena por precoUSD (o euro com a
  // margem), como o resto do site.
  const ed = edicaoDaCarta(card);
  const mesmaEdicao = (cartas || []).filter((c) => edicaoDaCarta(c) === ed);
  const comPreco = mesmaEdicao.map((c) => ({ c, usd: precoUSD(precoDe(c)) })).filter((x) => x.usd > 0)
    .sort((a, b) => b.usd - a.usd || String(a.c.id).localeCompare(String(b.c.id)));
  const i = comPreco.findIndex((x) => x.c.id === card.id);
  const topoRef = comPreco.length && i > 0 ? precoDeReferencia(precoDe(comPreco[0].c)) : null;
  const variantes = entrada.v && typeof entrada.v === "object"
    ? Object.keys(ACABAMENTO).filter((k) => Number(entrada.v[k]) > 0).map((k) => [k, Number(entrada.v[k])])
    : [];
  const psa = entrada.g && typeof entrada.g === "object"
    ? Object.keys(entrada.g).filter((k) => entrada.g[k] && Number(entrada.g[k].s) > 0)
      .sort((a, b) => parseFloat(b) - parseFloat(a)).slice(0, 2)
      .map((k) => ({ nota: k, valor: Number(entrada.g[k].s), vendas: Number(entrada.g[k].n) || 0 }))
    : [];
  const multiIdioma = new Set((cartas || []).map(edicaoDaCarta)).size > 1;
  return {
    valor: ref.valor,
    moeda: ref.moeda,
    onde: mercadoDoPreco(entrada, ref.moeda),
    posicao: i >= 0 && comPreco.length > 1 ? i + 1 : 0,
    comPreco: comPreco.length,
    edicaoDoRanking: multiIdioma ? ed : null,
    topo: topoRef ? { nome: nomeDaCarta(comPreco[0].c), valor: topoRef.valor, moeda: topoRef.moeda } : null,
    variantes: variantes.length > 1 ? variantes : [],
    psa
  };
}

const ordinalEn = (n) => {
  const d = n % 100;
  const suf = d >= 11 && d <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
  return `${n}${suf}`;
};

// As frases do preço: o valor e a posição no set, os acabamentos com preço e
// as vendas graduadas. Sem preço, nada (não há o que dizer de mercado).
function frasesDoMercado(lang, m) {
  if (!m) return [];
  const frases = [];
  const p = (v, moeda) => precoNaLingua(v, moeda, lang);
  const onde = NO_MERCADO[m.onde][lang === "en" || lang === "es" ? lang : "pt"];
  const quantas = m.comPreco;
  const deQuem = m.edicaoDoRanking == null ? "" : edicaoNoPlural(m.edicaoDoRanking, lang);
  if (lang === "en") {
    frases.push(`Its reference price is ${p(m.valor, m.moeda)}${m.onde === "us-jp" ? "," : ""} ${onde}.`);
    if (m.posicao === 1) frases.push(`It is the most valuable of the ${quantas}${deQuem ? ` ${deQuem}` : ""} cards in the set with a price.`);
    else if (m.posicao > 1) frases.push(`Among the ${quantas}${deQuem ? ` ${deQuem}` : ""} cards in the set with a price, it ranks ${ordinalEn(m.posicao)}; the most valuable is ${m.topo.nome} (${p(m.topo.valor, m.topo.moeda)}).`);
    if (m.variantes.length) frases.push(`By finish: ${listaNaLingua(m.variantes.map(([k, v]) => `${ACABAMENTO[k].en} ${p(v, "USD")}`), "en")}.`);
    if (m.psa.length) frases.push(`Graded by PSA, its last recorded eBay sale was ${listaNaLingua(m.psa.map((g) => `${p(g.valor, "USD")} in grade ${g.nota}${g.vendas ? ` (${g.vendas} ${g.vendas === 1 ? "sale" : "sales"})` : ""}`), "en")}.`);
  } else if (lang === "es") {
    frases.push(`Su precio de referencia es ${p(m.valor, m.moeda)}, ${onde}.`);
    if (m.posicao === 1) frases.push(`Es la más valiosa de las ${quantas} cartas${deQuem ? ` ${deQuem}` : ""} del set con precio.`);
    else if (m.posicao > 1) frases.push(`Entre las ${quantas} cartas${deQuem ? ` ${deQuem}` : ""} del set con precio, es la ${m.posicao}.ª más valiosa; la primera es ${m.topo.nome} (${p(m.topo.valor, m.topo.moeda)}).`);
    if (m.variantes.length) frases.push(`Por acabado: ${listaNaLingua(m.variantes.map(([k, v]) => `${ACABAMENTO[k].es} ${p(v, "USD")}`), "es")}.`);
    if (m.psa.length) frases.push(`Graduada por PSA, su última venta registrada en eBay fue de ${listaNaLingua(m.psa.map((g) => `${p(g.valor, "USD")} con nota ${g.nota}${g.vendas ? ` (${g.vendas} ${g.vendas === 1 ? "venta" : "ventas"})` : ""}`), "es")}.`);
  } else {
    frases.push(`O preço de referência dela é ${p(m.valor, m.moeda)}, ${onde}.`);
    if (m.posicao === 1) frases.push(`É a mais valiosa das ${quantas} cartas${deQuem ? ` ${deQuem}` : ""} do set com preço.`);
    else if (m.posicao > 1) frases.push(`Entre as ${quantas} cartas${deQuem ? ` ${deQuem}` : ""} do set com preço, é a ${m.posicao}ª mais valiosa; a primeira é ${m.topo.nome} (${p(m.topo.valor, m.topo.moeda)}).`);
    if (m.variantes.length) frases.push(`Por acabamento: ${listaNaLingua(m.variantes.map(([k, v]) => `${ACABAMENTO[k].pt} ${p(v, "USD")}`), "pt")}.`);
    if (m.psa.length) frases.push(`Graduada pela PSA, a última venda registrada no eBay foi de ${listaNaLingua(m.psa.map((g) => `${p(g.valor, "USD")} na nota ${g.nota}${g.vendas ? ` (${g.vendas} ${g.vendas === 1 ? "venda" : "vendas"})` : ""}`), "pt")}.`);
  }
  return frases;
}

// O parágrafo "Sobre esta carta" num idioma (pt, en ou es). Frases curtas, só
// com o que a carta tem: cada fato varia por carta, e é isso que separa a
// página de um texto de molde. O do idioma da página é o que o robô lê
// (theme.js: pt, ou en nos jogos de JOGOS_RAIZ_EN); os outros vão em
// <template> pro popup de quem usa o site nesses idiomas (detail.js,
// textoDaCartaNoPopup). Até 2026-10-13 só o pt existia, e quem abria a carta
// em inglês via só a tela de ação (Não tenho, +, preço): o que fez o AdSense
// reprovar o site por "Low value content".
// f: { nome, nomes, rar, edicao, setBit, setNome, jogo, code, alt, artista, acab,
//      iso, total, numero, secreta, especie, nImpressoes, mercado,
//      valor, moeda (só quando não há mercado: quem chama sem o chunk de preço) }
export function textoDaCarta(lang, f) {
  const frases = [];
  const dt = dataNaLingua(f.iso, lang);
  const t = f.total;
  const eur = f.moeda === "EUR";
  const ed = f.edicao && EDICAO[f.edicao] ? EDICAO[f.edicao][lang] : "";
  const especie = fraseDaEspecie(lang, f.especie, f.nomes || [f.nome]);
  const secreta = fraseDaSecreta(lang, f);
  const mercado = frasesDoMercado(lang, f.mercado);
  // Os acabamentos sem preço por acabamento (o preço por acabamento, quando
  // existe, sai nas frases do mercado).
  const acab = f.acab.length > 1 && !(f.mercado && f.mercado.variantes.length);
  if (lang === "en") {
    // "the Base Set set": set cujo nome já termina em "Set" não ganha outro.
    const jaDizSet = /\bset$/i.test(f.setNome);
    frases.push(`${f.nome} is a card from the ${ed ? `${ed} edition of the ` : ""}${f.setBit}${jaDizSet ? "" : " set"} of ${f.jogo}${f.rar ? `, rarity ${f.rar}` : ""}${f.code ? `, numbered ${f.code}${f.alt.length ? ` (also written ${f.alt.join(" or ")})` : ""}` : ""}.`);
    if (especie) frases.push(especie);
    if (secreta) frases.push(secreta);
    if (f.artista) frases.push(`The illustration is by ${f.artista}.`);
    if (acab) frases.push(`It comes in ${f.acab.length} finishes (${f.acab.join(", ")}), each priced separately on the market.`);
    if (dt || t) frases.push(`The ${f.setNome}${jaDizSet ? "" : " set"}${dt ? ` was released ${naData(dt, "en")}` : ""}${dt && t ? " and" : ""}${t ? ` has ${t} cards` : ""}.`);
    if (f.nImpressoes) frases.push(`This card also appears ${f.nImpressoes === 1 ? "in another print" : `in ${f.nImpressoes} other prints`} in this set.`);
    if (mercado.length) frases.push(...mercado);
    else if (f.valor > 0) frases.push(`The reference price comes from the ${eur ? "European market (Cardmarket)" : "US market"}; on Sleevu it is shown in your currency, along with its price history.`);
    frases.push(`Add the card to your collection to track its price and see how much is left to complete ${f.setNome}.`);
  } else if (lang === "es") {
    frases.push(`${f.nome} es una carta ${ed ? `de la edición ${ed} ` : ""}del set ${f.setBit}, de ${f.jogo}${f.rar ? `, de rareza ${f.rar}` : ""}${f.code ? `, numerada ${f.code}${f.alt.length ? ` (también escrita ${f.alt.join(" o ")})` : ""}` : ""}.`);
    if (especie) frases.push(especie);
    if (secreta) frases.push(secreta);
    if (f.artista) frases.push(`La ilustración es de ${f.artista}.`);
    if (acab) frases.push(`Sale en ${f.acab.length} acabados (${f.acab.join(", ")}), que se cotizan por separado en el mercado.`);
    if (dt || t) frases.push(`El set ${f.setNome}${dt ? ` salió ${naData(dt, "es")}` : ""}${dt && t ? " y" : ""}${t ? ` reúne ${t} cartas` : ""}.`);
    if (f.nImpressoes) frases.push(`Esta carta también aparece ${f.nImpressoes === 1 ? "en otra impresión" : `en otras ${f.nImpressoes} impresiones`} en este set.`);
    if (mercado.length) frases.push(...mercado);
    else if (f.valor > 0) frases.push(`El precio de referencia viene del mercado ${eur ? "europeo (Cardmarket)" : "estadounidense"}; en Sleevu aparece convertido a tu moneda, junto con su historial de precios.`);
    frases.push(`Marca la carta en tu colección para seguir su precio y ver cuánto te falta para completar ${f.setNome}.`);
  } else {
    frases.push(`${f.nome} é uma carta${f.rar ? ` de raridade ${f.rar}` : ""}${ed ? ` da edição ${ed}` : ""} do set ${f.setBit}, de ${f.jogo}${f.code ? `, numerada ${f.code}${f.alt.length ? ` (também escrita ${f.alt.join(" ou ")})` : ""}` : ""}.`);
    if (especie) frases.push(especie);
    if (secreta) frases.push(secreta);
    if (f.artista) frases.push(`A ilustração é de ${f.artista}.`);
    if (acab) frases.push(`Sai em ${f.acab.length} acabamentos (${f.acab.join(", ")}), que são cotados separadamente no mercado.`);
    if (dt || t) frases.push(`O set ${f.setNome}${dt ? ` foi lançado em ${dt}` : ""}${dt && t ? " e" : ""}${t ? ` reúne ${t} cartas` : ""}.`);
    if (f.nImpressoes) frases.push(`Esta carta também aparece ${f.nImpressoes === 1 ? "em outra impressão" : `em outras ${f.nImpressoes} impressões`} neste set.`);
    if (mercado.length) frases.push(...mercado);
    else if (f.valor > 0) frases.push(`O preço de referência é apurado no mercado ${eur ? "europeu (Cardmarket)" : "americano"}; no Sleevu ele aparece convertido em reais, junto do histórico de variação.`);
    frases.push(`Marque a carta na sua coleção para acompanhar o preço e ver quanto falta para completar ${f.setNome}.`);
  }
  return frases.join(" ");
}

// CÓDIGO DO SET como o jogador digita ("Ms. All Sunday OP16"): só quando o
// fabricante escreve em caixa alta (OP16, EB-01), e sem repetir o que já está
// no número da carta (em OP01-079 o "OP01" já aparece).
export function codigoDoSet(card) {
  const bruto = String(card.setId || "").trim();
  if (!/[A-Z]/.test(bruto)) return "";
  // O "-<groupId>" do fim é do desempate de setId (dois grupos do TCGplayer com
  // a mesma abreviação, ver scripts/lib/setid-unico.mjs), não é código que
  // alguém digita. Sem tirar, o título da carta sairia "… MRD-EN-23052", e já
  // saía "P26-24784" em 193 cartas de Star Wars (2026-11-22).
  const code = bruto.replace(/-\d{3,}$/, "").replace(/_.*$/, "");
  const semTraco = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (semTraco(String(card.number || "")).includes(semTraco(code))) return "";
  return code;
}

// Título: nome > número > código do set > nome do set > nome do jogo. O nome
// do set é o primeiro a cair quando não cabe. O jogo só vem no VINTAGE
// (2026-11-16): ali o set sozinho não diz de onde a carta é ("本弾 特別弾",
// "Part 3", "Base Set"), e é pelo jogo que se procura ("Goku Carddass 1997").
// Set cujo nome já diz o jogo não o repete.
export function tituloDaCarta(nome, numero, code, nomeDoSet, nomeDoJogo = "") {
  const base = [nome, numero, code].filter(Boolean).join(" ");
  const sufixo = " | Sleevu";
  const jogo = nomeDoJogo && !String(nomeDoSet || "").toLowerCase().includes(nomeDoJogo.toLowerCase()) ? nomeDoJogo : "";
  const variantes = [
    nomeDoSet && jogo ? `${base} · ${nomeDoSet} · ${jogo}` : "",
    nomeDoSet ? `${base} · ${nomeDoSet}` : "",
    jogo ? `${base} · ${jogo}` : ""
  ].filter(Boolean);
  for (const v of variantes) if ((v + sufixo).length <= TITULO_MAX) return v + sufixo;
  return base + sufixo;
}

// Ordena "4/102" < "10/102" pelo primeiro inteiro.
function cmpNumero(a, b) {
  const na = parseInt(String(a || "").match(/\d+/), 10);
  const nb = parseInt(String(b || "").match(/\d+/), 10);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
  return String(a).localeCompare(String(b));
}

// Chinês simplificado e tradicional separados desde 2026-11-11 (ver EDICAO).
// Em inglês pra página em inglês (JOGOS_RAIZ_EN, 2026-12-03).
const IDIOMA = {
  pt: { pt: "Português", ja: "Japonês", zh: "Chinês", "zh-cn": "Chinês simplificado", "zh-tw": "Chinês tradicional", ko: "Coreano", fr: "Francês", de: "Alemão", it: "Italiano", es: "Espanhol" },
  en: { pt: "Portuguese", ja: "Japanese", zh: "Chinese", "zh-cn": "Simplified Chinese", "zh-tw": "Traditional Chinese", ko: "Korean", fr: "French", de: "German", it: "Italian", es: "Spanish" }
};
function rotuloDoIdioma(card, lang = "pt") {
  const l = String(card.language || "en").toLowerCase().slice(0, 2);
  if (l === "en") return "";
  const nomes = IDIOMA[lang] || IDIOMA.pt;
  return nomes[edicaoDaCarta(card)] || nomes[l] || l.toUpperCase();
}

// Os valores do Pokémon na ficha no idioma da página (2026-11-11): o catálogo
// guarda "Pokemon", "Basic", "Psychic" (e "剣と盾" na série das japonesas).
// Termo que a tabela não conhece sai como veio.
function naLingua(valor, lang) {
  const k = chaveDoTermo(valor);
  return k ? termo(k, lang) : String(valor == null ? "" : valor).trim();
}
function tiposNaLingua(v, lang) {
  const lista = Array.isArray(v) ? v : String(v == null ? "" : v).split(/[;,]/);
  return lista.map((s) => naLingua(s, lang)).filter(Boolean).join(", ");
}

// Os textos fixos da página da carta, no idioma dela: português, ou inglês
// nos jogos com o endereço em inglês (JOGOS_RAIZ_EN, 2026-12-03).
const TEXTOS_DA_CARTA = {
  pt: {
    ficha: "Ficha técnica", jogo: "Jogo", set: "Set", numero: "Número", idioma: "Idioma", raridade: "Raridade",
    ilustrador: "Ilustrador", tipo: "Tipo", estagio: "Estágio", tipos: "Tipos", custo: "Custo", poder: "Poder",
    cor: "Cor", hp: "HP", serie: "Série", dex: "Nº na Pokédex", acabamentos: "Acabamentos",
    lancamento: "Lançamento do set", cartasNoSet: "Cartas no set",
    sobre: "Sobre esta carta", impressoes: "Outras impressões desta carta", maisDoSet: (s) => `Mais cartas de ${s}`,
    mesmoNome: (n) => `Outras cartas com o nome ${n}`,
    verSet: "Ver o set completo:", jogos: "Jogos"
  },
  en: {
    ficha: "Card details", jogo: "Game", set: "Set", numero: "Number", idioma: "Language", raridade: "Rarity",
    ilustrador: "Illustrator", tipo: "Type", estagio: "Stage", tipos: "Types", custo: "Cost", poder: "Power",
    cor: "Color", hp: "HP", serie: "Series", dex: "Pokédex No.", acabamentos: "Finishes",
    lancamento: "Set release", cartasNoSet: "Cards in set",
    sobre: "About this card", impressoes: "Other prints of this card", maisDoSet: (s) => `More cards from ${s}`,
    mesmoNome: (n) => `Other cards named ${n}`,
    verSet: "See the whole set:", jogos: "Games"
  }
};

// Ficha técnica: só as linhas que a carta TEM (cada jogo traz um subconjunto:
// Magic tem custo de mana, Pokémon tem HP, One Piece tem cor).
function fichaTecnica(card, jogo, set, sCode, lang = "pt") {
  const T = TEXTOS_DA_CARTA[lang] || TEXTOS_DA_CARTA.pt;
  const poke = jogo.game === "pokemon";
  const tipoDaCarta = (() => {
    if (!poke || card.cardType) return card.cardType || card.category;
    const sub = card.trainerType || card.energyType;
    return `${naLingua(card.category, lang)}${sub && card.category ? ` (${naLingua(sub, lang)})` : ""}`;
  })();
  const linhas = [
    [T.jogo, jogo.nome],
    [T.set, sCode ? `${set.nome} (${sCode})` : set.nome],
    [T.numero, cardCode(card)],
    [T.idioma, rotuloDoIdioma(card, lang)],
    [T.raridade, card.rarity && card.rarity !== "None" ? card.rarity : ""],
    [T.ilustrador, card.artist],
    [T.tipo, tipoDaCarta],
    [T.estagio, poke ? naLingua(card.stage, lang) : card.stage],
    [T.tipos, poke ? tiposNaLingua(card.types, lang) : (Array.isArray(card.types) ? card.types.join(", ") : card.types)],
    [T.custo, card.manaCost || (card.cost != null && card.cost !== "" ? String(card.cost) : "")],
    [T.poder, card.power],
    [T.cor, card.color || card.colorId || card.ink || card.opColor],
    [T.hp, card.hp],
    [T.serie, poke ? serieDaCarta(card, lang) : card.setSerieName],
    [T.dex, card.dexId],
    [T.acabamentos, Array.isArray(card.variants) ? card.variants.join(", ") : ""],
    [T.lancamento, dataNaLingua(card.setReleaseDate, lang)],
    [T.cartasNoSet, card.setTotal ? String(card.setTotal) : ""]
  ].filter(([, v]) => v != null && String(v).trim() !== "");
  if (!linhas.length) return "";
  return `<h3>${escapeHtml(T.ficha)}</h3>
      <dl>${linhas.map(([k, v]) =>
    `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(String(v))}</dd></div>`).join("")}</dl>`;
}

function listaDeCartas(titulo, itens) {
  if (!itens || !itens.length) return "";
  return `<h3>${escapeHtml(titulo)}</h3>
      <ul>${itens.map((it) =>
    `<li><a href="${escapeAttr(it.href)}">${escapeHtml(it.rotulo)}</a></li>`).join("")}</ul>`;
}

// Link do APP com a carta aberta: o detail.js reabre o popup (openFromUrl), e
// quem chegou pelo Google cai direto na carta pra marcar na coleção.
// Nome fora do ASCII com setId conhecido vai só com o id + região (a mesma
// régua do appSetUrl do prerender e do detailUrl do shared.js).
function linkDoApp(card, game, nomeDoSet) {
  const regiao = (() => {
    const l = String(card.language || "en").toLowerCase();
    if (l.startsWith("ja")) return "japanese";
    if (l.startsWith("zh")) return "chinese";
    if (l.startsWith("pt")) return "portuguese";
    return "english";
  })();
  const semNome = Boolean(card.setId) && /[^ -~]/.test(nomeDoSet);
  const ident = semNome
    ? `setId=${encodeURIComponent(card.setId)}&region=${regiao}`
    : `name=${encodeURIComponent(nomeDoSet)}${card.setId ? `&setId=${encodeURIComponent(card.setId)}` : ""}`;
  return `/detail?type=set&${ident}&game=${game}&card=${encodeURIComponent(card.id)}`;
}

// "ゼルネアス (Xerneas) 012/028": como a carta aparece citada no texto de
// outra (a mais valiosa do set), com o nome em inglês quando o dela é em
// japonês ou chinês.
function rotuloDaCarta(c) {
  const en = c.nameEn || c.pokemonName;
  const enBit = en && CJK_NOME.test(String(c.name || "")) && !CJK_NOME.test(en) ? ` (${en})` : "";
  return `${c.name}${enBit} ${cardCode(c)}`.trim();
}

// As outras cartas da página que valem link: as outras IMPRESSÕES da mesma
// carta (outro idioma, arte paralela) e as vizinhas de número no mesmo idioma.
// Tudo sai da própria página do set, que é o que a borda tem em mão.
//
// Impressão é o mesmo NOME na regra geral (no Magic, mesmo nome = mesma
// carta). No Naruto Card Game não (auditoria de 09/12/2026): há dezenas de
// 「うずまきナルト」 e cada NÚMERO é outra carta, com outro efeito e outra arte
// — a página do 忍-343 listava COIN-1, 忍-61, 忍-115, 忍-284, 忍-307 e 忍-393
// como "outras impressões". Lá a impressão é o mesmo número (a segunda arte do
// mesmo booster, as -alt), e o mesmo nome com outro número vai numa lista à
// parte (`mesmoNome`), cujo título diz o que ela é.
function vizinhas(card, cartas, slugs, base, lang = "pt") {
  const nome = String(card.name || "").toLowerCase();
  const doMesmoNome = (o) => o.id !== card.id && String(o.name || "").toLowerCase() === nome;
  const peloNumero = narutoCardGame(card);
  const numero = String(card.number || "").trim();
  const impressoes = cartas.filter((o) => (peloNumero
    ? o.id !== card.id && numero !== "" && String(o.number || "").trim() === numero
    : doMesmoNome(o))).slice(0, 12);
  const jaListadas = new Set(impressoes.map((o) => o.id));
  const mesmoNome = peloNumero
    ? cartas.filter((o) => doMesmoNome(o) && !jaListadas.has(o.id)).slice(0, 12)
    : [];
  mesmoNome.forEach((o) => jaListadas.add(o.id));
  const mesmoIdioma = cartas.filter((o) => (o.language || "en") === (card.language || "en"))
    .sort((a, b) => cmpNumero(a.number, b.number));
  const i = mesmoIdioma.findIndex((o) => o.id === card.id);
  const janela = mesmoIdioma.slice(Math.max(0, i - 6), i + 7)
    .filter((o) => o.id !== card.id && !jaListadas.has(o.id)).slice(0, 12);
  const href = (o) => `${base}/${slugs.get(String(o.id))}`;
  const idiomaBit = (o) => (rotuloDoIdioma(o, lang) ? ` (${rotuloDoIdioma(o, lang)})` : "");
  return {
    impressoes: impressoes.map((o) => ({ href: href(o), rotulo: `${o.name} ${cardCode(o)}${idiomaBit(o)}`.trim() })),
    mesmoNome: mesmoNome.map((o) => ({ href: href(o), rotulo: `${o.name} ${cardCode(o)}`.trim() })),
    irmas: janela.map((o) => ({ href: href(o), rotulo: `${o.name} ${cardCode(o)}`.trim() }))
  };
}

// Estilo do bloco da carta no pé da tela do app. Inline porque só existe
// nesta página (o styles.css do núcleo está no teto do orçamento de peso).
// Com JS, o bloco espera a grade do app: antes dela ele ficava na primeira
// dobra e descia quando as cartas chegavam — boa parte do CLS de 0,8 da tela
// da carta no celular (2026-10-03, docs/PLANO-TECNICO.md S3). Sem JS (o robô
// que lê este texto), o html não tem data-game e o bloco aparece como sempre.
const ESTILO = `<style>
        html[data-game] #detailGrid:empty ~ .seo-carta { display: none; }
        .seo-carta { margin: 40px 0 8px; max-width: 760px; line-height: 1.65; }
        .seo-carta summary { cursor: pointer; color: var(--muted, #9ba4b3); min-height: 44px; display: flex; align-items: center; }
        .seo-carta summary h2 { font: inherit; margin: 0; }
        .seo-carta h3 { font-size: 1rem; margin: 22px 0 8px; }
        .seo-carta-img { float: right; width: min(180px, 38vw); height: auto; margin: 0 0 12px 16px; border-radius: 4.8% / 3.4%; }
        .seo-carta-sub { color: var(--muted, #9ba4b3); }
        .seo-carta-preco { font-weight: 800; }
        .seo-carta dl { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 8px 20px; margin: 0; }
        .seo-carta dl div { display: flex; gap: 8px; border-bottom: 1px solid var(--line, #2d333f); padding-bottom: 6px; }
        .seo-carta dt { color: var(--muted, #9ba4b3); flex: none; }
        .seo-carta dd { margin: 0; font-weight: 600; }
        .seo-carta ul { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 6px 20px; }
        .seo-carta a { color: var(--accent-ink, #f37272); text-decoration: none; }
      </style>`;

// O ESQUELETO da tela da carta, já no HTML (2026-11-22). A rota da carta
// esconde a tela do set por CSS (html[data-carta]) e só o detail.js, depois do
// shared.js, punha o esqueleto: no celular em rede lenta a primeira pintura com
// conteúdo ficava em 3,1 s e a imagem da carta só aos 7,3 s. Agora a borda
// manda o esqueleto no HTML com o NOME da carta (texto, que conta como
// conteúdo; um bloco de fundo não conta) e, quando o host da imagem está
// espelhado, a imagem de 300 px: é a MESMA URL que o brilho e a miniatura do
// popup pedem, então o popup a acha no cache. A de 1.000 px (150 a 250 KB)
// fica de fora de propósito: pedida cedo, disputaria banda com o CSS e o JS.
// A classe tem de ser .cs-esqueleto: é ela que a regra que esconde o set
// poupa (styles.css, travada por tests/tela-carta.test.mjs). O que falta de
// estilo mora aqui dentro, e não no styles.css (o núcleo está no teto de
// peso). A caixa da imagem tem a proporção 63/88 do esqueleto de antes, pra
// nada pular quando o popup entra; os filhos são <div> porque o nome é um <p>.
const ESTILO_ESQUELETO = `<style>
        .cs-esqueleto .cs-esq-img { aspect-ratio: 63 / 88; background: var(--panel); overflow: hidden; }
        .cs-esqueleto .cs-esq-img img { display: block; width: 100%; height: 100%; object-fit: contain; }
        .cs-esqueleto .cs-esq-nome { min-height: 260px; }
        .cs-esqueleto .cs-esq-nome p { margin: 0; font-size: clamp(28px, 3.1vw, 40px); font-weight: 800; line-height: 1.15; overflow-wrap: anywhere; }
      </style>`;
// `espelhar` só existe pro teste (o carimbo do deploy não está em disco).
export function esqueletoDaCarta(card, nome, espelhar = urlDoEspelho) {
  const espelho = espelhar(card && card.image, 300);
  const img = espelho
    ? `<img src="${escapeAttr(espelho)}" fetchpriority="high" alt="" decoding="async">`
    : "";
  return `<div class="cs-esqueleto" aria-hidden="true">${ESTILO_ESQUELETO}<div class="cs-esq-img">${img}</div><div class="cs-esq-nome"><p>${escapeHtml(nome)}</p></div></div>`;
}

// As peças da página da carta, pra borda pôr na casca do app (detail.html). Desde
// 2026-10-13 o endereço da carta mostra a CARTA como página (a tela da carta no
// fluxo, ver createCardPreview no shared.js); antes era a tela do set com o
// popup dela aberto, como era o &card=.
// jogo: a entrada do registro (functions/_lib/jogos.js). set: { slug, nome }.
// cartas: todas as cartas da página do set; slugs: Map id -> nome no endereço.
// preco: o valor (número) na `moeda` ("USD" ou "EUR", ver precoDeReferencia).
// precoDe (opcional): carta -> entrada do chunk de preço ({ u, e, v, g }), pra
// posição no set, preço por acabamento e PSA (ver mercadoDaCarta).
// lang: o idioma da página, "pt" ou "en" (os jogos com o endereço em inglês,
// JOGOS_RAIZ_EN, 2026-12-03). É o do título, da descrição, do texto e da ficha;
// o texto de abertura nos outros idiomas vai em <template> (textoDaCarta).
export function pecasDaCarta({ card, jogo, set, cartas, slugs, preco, moeda = "USD", precoDe = null, lang = "pt" }) {
  const idioma = lang === "en" ? "en" : "pt";
  const T = TEXTOS_DA_CARTA[idioma];
  const baseDoSet = `/games/${jogo.url}/${set.slug}`;
  const caminho = `${baseDoSet}/${slugs.get(String(card.id))}`;
  const canonical = `${ORIGEM}${caminho}`;
  const code = cardCode(card);
  // Carta com o mesmo nome e número de outra do set (edição chinesa,
  // raridade): o que a separa vai junto do número, no título, no h1, na
  // descrição e no Product (ver desempate-carta.js).
  const desempate = rotuloDoDesempate(card, cartas, { lang: idioma });
  const codeBit = `${code ? ` ${code}` : ""}${desempate ? ` (${desempate})` : ""}`;
  const altCodes = alternateCodes(card);
  const altBit = altCodes.length ? ` (${altCodes.join(", ")})` : "";
  // Nome japonês/chinês ganha o nome em inglês entre parênteses (a busca em
  // pt/en acha igual).
  const nomeEn = card.nameEn || card.pokemonName;
  const enBit = nomeEn && !/^[\x00-\x7F]/.test(card.name) ? ` (${nomeEn})` : "";
  // O nome impresso do vintage japonês (2026-11-16): o Carddass, o One Piece
  // Carddass, o Naruto e o Saint Seiya guardam o nome romanizado em `name` e o
  // da carta em `nameJp` (~10 mil cartas), que só o app mostrava. Vai no texto,
  // na descrição e no JSON-LD, não no título (o orçamento é do jogo e do set).
  const jpBit = !enBit && card.nameJp && card.nameJp !== card.name && /^[\x00-\x7F]/.test(card.name) ? ` (${card.nameJp})` : "";
  const sCode = codigoDoSet(card);
  const titulo = tituloDaCarta(`${card.name}${enBit}`, code, [sCode, desempate && `(${desempate})`].filter(Boolean).join(" "), set.nome, jogo.vintage ? jogo.nome : "");
  const valor = Number(preco) || 0;
  const moedaOk = SIMBOLO[moeda] ? moeda : "USD";
  const precoTxt = valor > 0 ? precoNaLingua(valor, moedaOk, idioma) : "";
  const priceBit = valor > 0 ? (idioma === "en" ? ` Reference price: ${precoTxt}.` : ` Preço de referência: ${precoTxt}.`) : "";
  const codeBitDesc = sCode ? ` (${sCode})` : "";
  // A edição na descrição (2026-11-11): o resultado da busca dizia "Xerneas
  // 012/028 (S8a) do set 25th Anniversary Collection" sem dizer que a carta
  // é a japonesa.
  const edicao = edicaoDaCarta(card);
  // Com a edição dita aqui, o rótulo do desempate entra sem ela: senão saía
  // "Charizard ex 006/165 (português) … da edição em português".
  const desempateDesc = edicao ? rotuloDoDesempate(card, cartas, { semEdicao: true, lang: idioma }) : desempate;
  const codeBitDescricao = `${code ? ` ${code}` : ""}${desempateDesc ? ` (${desempateDesc})` : ""}`;
  const quem = `${card.name}${enBit}${jpBit}${codeBitDescricao}${altBit}${codeBitDesc}`;
  // "the Base Set set": set cujo nome já termina em "Set" não ganha outro (a
  // régua do textoDaCarta em inglês).
  const desc = idioma === "en"
    ? `${quem}${edicao ? `, ${EDICAO[edicao].en} edition,` : ""} from the ${set.nome}${/\bset$/i.test(set.nome) ? "" : " set"} of ${jogo.nome}.${priceBit} See the image, track the price and add it to your collection for free on Sleevu.`
    : `${quem}${edicao ? ` da edição ${EDICAO[edicao].pt}` : ""} do set ${set.nome} de ${jogo.nome}.${priceBit} Veja a imagem, acompanhe o preço e marque na sua coleção grátis no Sleevu.`;
  const img = absUrl(card.image) || "";
  const { impressoes, mesmoNome, irmas } = vizinhas(card, cartas, slugs, baseDoSet, idioma);

  // Parágrafo de abertura (ver textoDaCarta): o do idioma da página no corpo,
  // os outros em <template> pro popup.
  const rarOk = card.rarity && card.rarity !== "None" &&
    !/[^\x00-\x7F]/.test(card.rarity) && String(card.rarity).length <= 24;
  // Carta com nome em japonês/chinês leva o inglês junto, como no título
  // ("ゼルネアス (Xerneas)"): é por ele que a maioria procura.
  const fatos = {
    nome: `${card.name}${enBit}${jpBit}`,
    nomes: [card.name, nomeEn].filter(Boolean).map(String),
    rar: rarOk ? card.rarity : "",
    edicao,
    numero: String(card.number || "").trim(),
    secreta: eSecreta(card, jogo.game),
    especie: especieDaCarta(card, jogo.game),
    setBit: sCode ? `${set.nome} (${sCode})` : set.nome,
    setNome: set.nome,
    jogo: jogo.nome,
    code,
    alt: altCodes,
    artista: card.artist || "",
    acab: Array.isArray(card.variants) ? card.variants.filter(Boolean) : [],
    iso: card.setReleaseDate,
    total: Number(card.setTotal) || 0,
    nImpressoes: impressoes.length,
    mercado: mercadoDaCarta(card, cartas, precoDe, rotuloDaCarta),
    valor,
    moeda: moedaOk
  };
  const texto = textoDaCarta(idioma, fatos);
  const outrasLinguas = ["pt", "en", "es"].filter((l) => l !== idioma)
    .map((l) => `<template data-texto-carta="${l}">${escapeHtml(textoDaCarta(l, fatos))}</template>`).join("");

  // O bloco da carta é um CreativeWork, com ou sem preço (2026-12-04, decisão
  // do plano de SEO/GEO, docs/seo/INDEXATION_POLICY.md). Até aqui a carta com
  // preço saía como Product com uma AggregateOffer "InStock" de uma oferta só:
  // o Sleevu não vende carta, e o preço é REFERÊNCIA de mercado (vendas e
  // anúncios de outras lojas), não oferta de ninguém nesta página. O Google
  // pede que oferta marcada seja oferta de verdade, e o Product sem offers,
  // review ou aggregateRating é item inválido no Search Console (2026-10-02),
  // então não há Product honesto aqui. O preço segue no texto da página e na
  // descrição, onde ele é o que é.
  //
  // CreativeWork (2026-11-16, o vintage sem preço já saía assim) não pede
  // oferta nem avaliação e diz o que a busca e as IAs usam pra entender a
  // carta: o nome nas outras línguas e nos outros formatos do número, a
  // edição, a data, o ilustrador, o set e o jogo.
  const p = partesDaData(card.setReleaseDate);
  const dataLd = p ? [p.ano, p.mes && String(p.mes).padStart(2, "0"), p.mes && p.dia && String(p.dia).padStart(2, "0")].filter(Boolean).join("-") : "";
  // Os outros formatos do número ("6/165" pra "006/165") entram como nome
  // alternativo, como no Product de antes: é como muita gente digita.
  const outrosNomes = [nomeEn, card.nameJp].filter((n) => n && n !== card.name)
    .concat(altCodes.map((c) => `${card.name} ${c} — ${set.nome}`));
  const obra = {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: `${card.name}${codeBit} — ${set.nome}`,
    alternateName: outrosNomes.length ? outrosNomes : undefined,
    genre: "Trading card",
    identifier: code || undefined,
    image: img || undefined,
    description: desc,
    url: canonical,
    inLanguage: card.language || undefined,
    datePublished: dataLd || undefined,
    creator: card.artist ? { "@type": "Person", name: String(card.artist) } : undefined,
    isPartOf: {
      "@type": "Collection",
      name: set.nome,
      url: `${ORIGEM}${baseDoSet}`,
      isPartOf: { "@type": "Game", name: jogo.nome, url: `${ORIGEM}/games/${jogo.url}` }
    }
  };
  // Trilha Jogos > jogo > set > carta. O BreadcrumbList faz o Google mostrar o
  // caminho no lugar da URL crua, que é mais clicável.
  const trilha = [
    { nome: T.jogos, url: `${ORIGEM}/games` },
    { nome: jogo.nome, url: `${ORIGEM}/games/${jogo.url}` },
    { nome: set.nome, url: `${ORIGEM}${baseDoSet}` },
    { nome: `${card.name}${codeBit}`, url: canonical }
  ];
  const trilhaLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trilha.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.nome, item: t.url }))
  };

  // O texto da carta, recolhido no pé da tela: quem abre o endereço vê a
  // página da carta (desenhada pelo JS, que esconde este bloco); o robô que não
  // roda JS lê daqui. data-seo-carta deixa o detail.js tirar o bloco de uma
  // cópia guardada que chegue pra OUTRA carta. O .seo-carta-texto também
  // aparece DENTRO da tela da carta, como "Sobre esta carta" (o detail.js
  // copia, ver textoDaCartaNoPopup; fora do português, o data-lingua diz em que
  // idioma ele está). O preço vem sem a nota "Preço de
  // referência de mercado. No Sleevu você vê em reais…" (até 2026-11-11):
  // repetia a frase-molde do parágrafo, que hoje diz de onde vem o preço.
  const nomeCompleto = `${card.name}${codeBit}${codeBitDesc}`;
  const corpoHtml = `<details class="seo-carta" data-seo-carta="${escapeAttr(caminho)}">
        ${ESTILO}
        <summary><h2>${escapeHtml(T.sobre)}: ${escapeHtml(nomeCompleto)}</h2></summary>
        ${img ? `<img class="seo-carta-img" src="${escapeAttr(img)}" alt="${escapeAttr(`${nomeCompleto} — ${set.nome}`)}" loading="lazy" decoding="async" width="180" height="251">` : ""}
        <p class="seo-carta-sub">${escapeHtml(`${jogo.nome} · ${set.nome}${card.rarity && card.rarity !== "None" ? ` · ${card.rarity}` : ""}`)}</p>
        ${valor > 0 ? `<p class="seo-carta-preco">${escapeHtml(precoTxt)}</p>` : ""}
        <p class="seo-carta-texto"${idioma === "pt" ? "" : ` data-lingua="${idioma}"`}>${escapeHtml(texto)}</p>${outrasLinguas}
        ${fichaTecnica(card, jogo, set, sCode, idioma)}
        ${listaDeCartas(T.impressoes, impressoes)}
        ${listaDeCartas(T.mesmoNome(card.name), mesmoNome)}
        ${listaDeCartas(T.maisDoSet(set.nome), irmas)}
        <p>${escapeHtml(T.verSet)} <a href="${escapeAttr(baseDoSet)}">${escapeHtml(set.nome)}</a></p>
      </details>`;

  return {
    lang: idioma,
    titulo,
    desc,
    canonical,
    // O h1 é o da CARTA desde que o endereço dela mostra a carta como página
    // (2026-10-13); antes era o do set, que era a tela por baixo do popup.
    h1: `${card.name}${codeBit}`,
    ogTitulo: `${nomeCompleto} — ${set.nome}`,
    ogImagem: img,
    alternates: [],
    jsonLds: [obra, trilhaLd],
    // O nome do esqueleto é o do h1 (a carta com o número e o desempate).
    esqueletoHtml: esqueletoDaCarta(card, `${card.name}${codeBit}`),
    corpoHtml
  };
}
