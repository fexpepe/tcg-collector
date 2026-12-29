// Mesma unidade da lista de cada set. Uma edição em outro idioma pode
// acrescentar um registro sem acrescentar outro número ao checklist.
import { cardsForLang } from "../../functions/_lib/pagina-set.js";
import { JOGOS_URL } from "../../functions/_lib/jogos.js";
import { cabecalhoEstatico, ESTILO_DO_CABECALHO } from "../../functions/_lib/cabecalho-estatico.js";
import { jsonLdSeguro } from "./json-ld.mjs";

export const reports = { en: "/catalog-stats", pt: "/pt-br/catalogo-tcg" };
const site = "https://sleevu.app";
const escape = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const fields = ["sets", "cards", "records", "priced", "br"];
const zero = () => Object.fromEntries(fields.map(k => [k, 0]));

export async function catalogStats(pages, pricingFor, date = new Date().toISOString().slice(0, 10)) {
  const byUrl = new Map(), examples = {};
  // Pages are grouped by game at build time. Load one price table at a time.
  let game, prices;
  for (const page of pages) {
    if (game !== page.game) {
      game = page.game;
      prices = await pricingFor(game);
    }
    const row = byUrl.get(page.url) || { ...zero(), languages: new Set() };
    if (prices == null) row.priced = row.br = null;
    row.sets++;
    row.cards += cardsForLang(page.cards, "pt").length;
    row.records += page.cards.length;
    for (const card of page.cards) {
      if (card.language) row.languages.add(card.language);
      const ref = prices?.[card.id];
      if (ref?.b?.md > 0) row.br++;
      const priced = ref && (ref.b?.md > 0 || ref.u > 0 || ref.uf > 0 || ref.e > 0 || Object.values(ref.v || {}).some(v => v > 0));
      if (priced) row.priced++;
      // Um exemplo verificável por situação, sem inferir o valor mostrado no app
      // (uma edição pode usar a referência de outra).
      if (game === "pokemon" && prices && card.name && card.number) {
        const kind = ref?.b?.md > 0 ? "br" : priced ? "foreign" : "none";
        if (!examples[kind]) {
          const url = cardLink(page, card);
          if (url) examples[kind] = { url, label: [card.name, card.number, page.name, card.language].filter(Boolean).join(" · ") };
        }
      }
    }
    byUrl.set(page.url, row);
  }
  const rows = JOGOS_URL.filter(j => byUrl.has(j.url)).map(j => {
    const data = byUrl.get(j.url);
    return { ...j, ...data, languages: [...data.languages].sort().join(", ") };
  });
  const totals = zero(), vintage = zero();
  for (const row of rows) for (const key of fields) {
    for (const sum of row.vintage ? [totals, vintage] : [totals]) {
      sum[key] = row[key] == null || sum[key] == null ? null : sum[key] + row[key];
    }
  }
  const games = new Set(rows.map(r => r.game)).size;
  return { date, rows, totals, vintage, examples, games, extra: rows.length - games };
}

export function catalogCsv({ date, rows }) {
  const values = rows.map(r => [date, r.nome, site + "/games/" + r.url, r.vintage || "", r.languages, ...fields.map(k => r[k])]);
  return csv([["date_utc", "game_or_line", "url", "vintage_years", "language_codes", "sets", "checklist_cards", "records", "priced_records", "brl_records"], ...values]);
}

function csv(rows) {
  const cell = x => '"' + String(x ?? "").replace(/^[\s]*[=+@-]/, "'$&").replaceAll('"', '""') + '"';
  return rows.map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

function cardLink(page, card) {
  const slug = page.slugsCartas.get(String(card.id));
  return slug && "/games/" + page.url + "/" + page.slug + "/" + slug;
}

// Estratos e ordem fixos. Não substituir uma carta de um jogo ausente
// por outra de outro jogo. O leitor recebe uma ficha em branco, sem placar.
export function sampleSheet(pages, date) {
  const groups = [["pokemon", "pt"], ["magic-the-gathering"], ["one-piece-card-game"], ["naruto-card-game-2002"], ["gundam-carddass"]];
  const sheet = [["date_utc", "game", "set", "card", "number", "language", "source", "app", "edition_match", "price_source", "notes"]];
  for (const [game, lang] of groups) {
    const limit = game === "naruto-card-game-2002" ? 3 : game === "gundam-carddass" ? 2 : 5;
    let n = 0;
    for (const p of pages.filter(p => p.url === game).sort((a,b) => a.slug.localeCompare(b.slug, "en"))) {
      const c = p.cards.find(c => c.number && c.name && (!lang || c.language === lang) && p.slugsCartas.get(String(c.id)));
      if (!c) continue;
      sheet.push([date, game, p.name, c.name, c.number, c.language, site + cardLink(p, c), "", "", "", ""]);
      if (++n === limit) break;
    }
  }
  return { size: sheet.length - 1, csv: csv(sheet) };
}

export function reportHtml(stats, lang, sampleSize) {
  const { date, rows, totals, vintage, examples = {}, games, extra } = stats;
  const pt = lang === "pt";
  const pick = (a, b) => pt ? b : a;
  const locale = pick("en", "pt-BR");
  const fmt = n => n == null ? "—" : n.toLocaleString(locale);
  const title = pick("TCG catalog by game", "Catálogo de cartas TCG por jogo");
  const desc = pick(
    `Compare ${fmt(totals.sets)} sets from ${games} games and ${extra} additional lines on Sleevu. Check languages, vintage cards and price coverage. Download the data as CSV.`,
    `Consulte ${fmt(totals.sets)} coleções de ${games} jogos e ${extra} linhas adicionais no Sleevu. Compare idiomas, cartas vintage e cobertura de preços. Baixe os dados em CSV.`);
  const url = site + reports[lang];
  const other = pick("pt", "en");
  const guide = pick("/blog/en/alternativas-ao-collectr", "/blog/alternativas-ao-collectr");
  const fieldsText = pick(["Game or line", "Languages", "Sets", "Checklist", "Records", "Priced", "BRL"], ["Jogo ou linha", "Idiomas", "Coleções", "Checklist", "Registros", "Com preço", "BRL"]);
  const cases = [
    ["br", pick("Brazilian reference from MYP Cards", "Referência brasileira do MYP Cards")],
    ["foreign", pick("International reference, converted when viewed in BRL", "Referência internacional, convertida quando exibida em reais")],
    ["none", pick("No direct price for this record", "Sem cotação direta neste registro")]
  ].filter(([key]) => examples[key]).map(([key, text]) => {
    const { url, label } = examples[key];
    return `<li><a href="${escape(url)}">${escape(label)}</a> · ${text}</li>`;
  });
  const table = group => `<div class="scroll" role="region" aria-labelledby="${group[0].vintage ? "vintage" : "modern"}" tabindex="0">
    <table><thead><tr>${fieldsText.map(t => `<th scope="col">${t}</th>`).join("")}</tr></thead>
    <tbody>${group.map(r => `<tr><th scope="row"><a href="/games/${escape(r.url)}">${escape(r.nome)}</a>${r.vintage ? `<small>${escape(r.vintage)}</small>` : ""}</th><td data-label="${fieldsText[1]}">${escape(r.languages || "—")}</td>${fields.map((k,i) => `<td data-label="${fieldsText[i+2]}">${fmt(r[k])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const ld = { "@context": "https://schema.org", "@type": "Dataset", name: title + " | Sleevu", url, inLanguage: locale,
    description: desc, creator: { "@type": "Organization", name: "Sleevu", url: site + "/" },
    distribution: { "@type": "DataDownload", contentUrl: site + "/catalog-stats.csv", encodingFormat: "text/csv" } };
  return `<!doctype html>
<html lang="${locale}" data-idioma-fixo><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#101218">
<title>${title} | Sleevu</title><meta name="description" content="${escape(desc)}">
<link rel="canonical" href="${url}"><link rel="alternate" hreflang="en" href="${site}${reports.en}"><link rel="alternate" hreflang="pt-BR" href="${site}${reports.pt}">
<meta property="og:title" content="${title} | Sleevu"><meta property="og:description" content="${escape(desc)}"><meta property="og:url" content="${url}"><meta property="og:type" content="website"><meta property="og:image" content="${site}/og-image${pt ? "-pt" : ""}.png">
<link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/styles.css"><script src="/src/theme.js"></script>
<script type="application/ld+json">${jsonLdSeguro(ld)}</script>
<style>${ESTILO_DO_CABECALHO}
main.report{max-width:1100px;margin:auto;padding:24px clamp(16px,4vw,36px) 64px;line-height:1.55}
.report h1{font-size:clamp(1.75rem,4vw,2.65rem);line-height:1.15;margin:8px 0 16px}
.report h2{margin-top:32px;font-size:1.35rem}.report p{max-width:78ch}
.report a{color:inherit;text-decoration:underline;text-underline-offset:.2em}
.report nav{display:flex;align-items:center;gap:8px 24px;flex-wrap:wrap;font-weight:600}
.report nav a{padding:10px 0}.report .download{background:var(--accent,#ce2545);color:white;border-radius:12px;padding:12px 16px;text-decoration:none}
.report .scroll{overflow:auto;border:1px solid var(--line);border-radius:14px}
.report table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;font-size:.94rem}
.report th,.report td{text-align:right;padding:12px;border-bottom:1px solid var(--line)}
.report th:first-child,.report tr>:nth-child(2){text-align:left;min-width:10rem;max-width:19rem}
.report th:first-child{position:sticky;left:0;background:var(--panel);white-space:normal}
.report thead th{font-size:.83rem;white-space:nowrap;background:var(--panel)}
.report small{display:block;font-weight:400;color:var(--muted)}
.report tr:last-child td,.report tbody tr:last-child th{border:0}
@media(max-width:800px){
.report .scroll{border:0;overflow:visible}
.report table,.report tbody{display:block}
.report thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.report tbody tr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 6px;padding:16px;margin:10px 0;border:1px solid var(--line);border-radius:14px;background:var(--panel)}
.report th:first-child,.report tr>:nth-child(2){min-width:0;max-width:none}
.report tbody th:first-child{grid-column:1/-1;position:static;border:0;padding:0;font-size:1.05rem}
.report tbody td{font-weight:600;text-align:left;padding:0;border:0;overflow-wrap:anywhere}
.report td::before{display:block;content:attr(data-label);color:var(--muted);font-size:.8rem;font-weight:400}
.report h2{scroll-margin-top:76px}
}
</style></head><body>
${cabecalhoEstatico([["/games", pick("Games", "Jogos")], [reports[other], pick("Português", "English")]], pick("Pages", "Páginas"))}
<main class="report"><small>${pick("Sleevu catalog", "Catálogo do Sleevu")} · <time datetime="${date}">${date} UTC</time></small>
<h1>${title}</h1>
<p>${pick(`Sleevu tracks ${fmt(totals.cards)} checklist entries across ${fmt(totals.sets)} sets, covering ${games} games and ${extra} additional lines. Pick a game to open its set lists. The totals below cover the Sleevu catalog only.`,
`O Sleevu reúne ${fmt(totals.cards)} itens de checklist em ${fmt(totals.sets)} coleções, com ${games} jogos e ${extra} linhas adicionais. Escolha um jogo para abrir suas listas de cartas. A contagem cobre o acervo do Sleevu.`)}</p>
<nav><a class="download" download href="/catalog-stats.csv">${pick("Download catalog data", "Baixar dados do catálogo")} (CSV)</a><a href="#method">${pick("How we count", "Como contamos")}</a><a href="${guide}">${pick("Collectr alternatives", "Alternativas ao Collectr")}</a></nav>
${[false,true].map(old => {
    const group = rows.filter(r => Boolean(r.vintage) === old);
    if (!group.length) return "";
    return `<h2 id="${old ? "vintage" : "modern"}">${old ? 'Vintage' : pick('Modern games','Jogos modernos')} · ${group.length}</h2>${old ? `<p>${fmt(vintage.sets)} ${pick("sets", "coleções")} · ${fmt(vintage.cards)} ${pick("checklist entries", "itens de checklist")}</p>` : ""}${table(group)}`;
  }).join("")}
<h2 id="method">${pick("How we count", "Como contamos")}</h2>
<p>${pick(`The checklist groups cards by set ID and number within each set page. Cards without numbers use their ID. Two languages can share one checklist slot. Records count all ${fmt(totals.records)} active individual entries, including those languages. Language codes are shown only where recorded. A dash means missing metadata.`,
`O checklist agrupa as cartas por código da coleção e número dentro de cada página de coleção. Cartas sem número usam o ID. Duas versões em idiomas diferentes podem ocupar a mesma posição. Os ${fmt(totals.records)} registros contam cada entrada ativa separadamente. Um traço indica ausência de dados sobre o idioma.`)}</p>
<p>${pick("Priced counts records with a positive ungraded price directly attached to the card ID. BRL counts the subset with a Brazilian MYP Cards reference. Currency conversions and prices inherited from another edition are excluded. Zero means no direct quote. A dash or an empty CSV cell means the price source was unavailable for this build. Additional lines share a game in the app. Data is rebuilt with each catalog build.",
"Com preço conta registros com uma cotação positiva de carta sem graduação vinculada ao próprio ID. BRL indica quantos têm referência brasileira do MYP Cards. Conversões e valores herdados de outra edição ficam de fora. Zero indica ausência de cotação direta. Um traço ou uma célula vazia no CSV indica que a fonte de preços estava indisponível nesta atualização. Linhas adicionais compartilham um jogo no app. A tabela é recalculada a cada publicação do catálogo.")}</p>
${cases.length ? `<h2>${pick("Pokémon price examples", "Exemplos de preços em Pokémon")}</h2>
<p>${pick("These examples use direct references for ungraded cards in the catalog snapshot dated", "Os exemplos usam referências diretas de cartas sem graduação no catálogo de")} ${date} UTC. ${pick("The app may also use a quote from another printing or adjust for condition.", "O app também pode usar a cotação de outra edição ou ajustar o valor conforme o estado da carta.")}</p>
<ul>${cases.join("")}</ul>` : ""}
<nav><a href="/about#fontes">${pick("Data sources", "Fontes dos dados")}</a>${sampleSize ? `<a href="/catalog-sample.csv" download>${pick("Comparison worksheet", "Ficha para comparar aplicativos")} · ${sampleSize} ${pick("cards", "cartas")} (CSV)</a>` : ""}</nav>
</main></body></html>\n`;
}
