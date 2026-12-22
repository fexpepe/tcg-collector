// Smoke test estático do Sleevu — roda rápido, sem dependências.
//   node scripts/check.mjs
//
// Pega a classe de bug que mais nos mordeu: chave i18n usada mas inexistente,
// pt/en fora de paridade, sintaxe quebrada e ordem errada de <script>.
import { readFileSync, readdirSync } from "node:fs";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const errors = [];
const warnings = [];
const fail = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

const srcFiles = readdirSync(`${ROOT}/src`).filter((f) => f.endsWith(".js")).map((f) => `src/${f}`);
const htmlFiles = readdirSync(ROOT).filter((f) => f.endsWith(".html"));
const read = (rel) => readFileSync(`${ROOT}/${rel}`, "utf8");
// Na checkout Windows (core.autocrlf=true) o texto chega com CRLF; no CI, com
// LF. Guarda que parte o texto em linhas usa split(/\r?\n/) — a 2c conta o
// que dá errado com split("\n").

// 1) Sintaxe de todos os JS (src + sw).
for (const f of [...srcFiles, "sw.js"]) {
  try { execSync(`node --check "${ROOT}/${f}"`, { stdio: "pipe" }); }
  catch (e) { fail(`Sintaxe inválida em ${f}: ${String(e.stderr || e).split("\n")[0]}`); }
}

// 2) Carrega a tabela i18n. São VÁRIOS arquivos: o src/i18n.js (núcleo, que
//    toda página carrega) e os pacotes por página — hoje só o src/i18n-docs.js
//    (privacidade/termos/sobre/ajuda/faq). Todos mesclam em window.TCG_MESSAGES.
const I18N_FILES = srcFiles.filter((f) => /^src\/i18n(-[a-z]+)?\.js$/.test(f));
const I18N_EXTRAS = I18N_FILES.filter((f) => f !== "src/i18n.js");
let MESSAGES = {};
const keysOf = (file) => {
  try {
    const sandbox = { window: {} };
    new Function("window", read(file))(sandbox.window);
    return Object.keys((sandbox.window.TCG_MESSAGES || {}).pt || {});
  } catch (e) { fail(`Não consegui carregar ${file}: ${e.message}`); return []; }
};
try {
  const sandbox = { window: {} };
  for (const f of I18N_FILES) new Function("window", read(f))(sandbox.window);
  MESSAGES = sandbox.window.TCG_MESSAGES || {};
} catch (e) { fail(`Não consegui carregar a tabela i18n: ${e.message}`); }

const ptKeys = new Set(Object.keys(MESSAGES.pt || {}));
const enKeys = new Set(Object.keys(MESSAGES.en || {}));
const esKeys = new Set(Object.keys(MESSAGES.es || {}));

// 2b) Chave DUPLICADA dentro do mesmo idioma. Num objeto literal a última
//     definição vence e a primeira some — sem erro, sem aviso, sem o objeto
//     "parecer" diferente. Foi exatamente o que aconteceu com "market.title":
//     ele já existia ("Cotação de mercado", no preview da carta) e uma chave
//     nova com o mesmo nome ficou morta; a página nova saiu com o texto errado
//     e nenhuma guarda acusou. A paridade pt/en/es também não pega: duplicar
//     nos três idiomas mantém os três "iguais".
//
//     Varre o TEXTO do arquivo, e não o objeto (que já perdeu a informação).
//     A indentação dos blocos e das chaves varia entre os arquivos (o i18n.js
//     usa 4/6 espaços, o i18n-listas.js usa 2/4), então o bloco é achado por
//     regex frouxa e a indentação das CHAVES é a da primeira chave dele — o que
//     também evita descer em objeto aninhado, se algum dia houver um.
for (const arquivo of I18N_FILES) {
  const texto = read(arquivo);
  // Duas formas de abrir o bloco: `pt: {` (i18n.js, aninhado num objeto) e
  //     `window.TCG_MESSAGES.pt = Object.assign(window.TCG_MESSAGES.pt || {}, {`
  //     (os extras por área: binders/decks/docs/listas). Só a primeira era
  //     reconhecida — os quatro extras ficavam sem a checagem, e o aviso de
  //     "não achei os blocos" saía em todo check.mjs desde que existem.
  //     (`M.pt = Object.assign(M.pt || {}, {` no i18n-listas.js é a mesma forma
  //     com o objeto apelidado).
  const blocos = [...texto.matchAll(/\n\s*(?:[\w.]+\.)?(pt|en|es)(?::\s*|\s*=\s*Object\.assign\([^,]+,\s*)\{/g)];
  if (!blocos.length) { warn(`${arquivo}: não achei os blocos de idioma pra checar chave duplicada`); continue; }
  blocos.forEach((abre, i) => {
    const fim = i + 1 < blocos.length ? blocos[i + 1].index : texto.length;
    const corpo = texto.slice(abre.index, fim);
    const primeira = /\n([ \t]+)"[^"]+":/.exec(corpo);
    if (!primeira) return; // bloco vazio
    const re = new RegExp(`^${primeira[1]}"([^"]+)":`, "gm");
    const vistas = new Set();
    for (const m of corpo.matchAll(re)) {
      if (vistas.has(m[1])) {
        const linha = texto.slice(0, abre.index + m.index).split(/\r?\n/).length;
        fail(`i18n: "${m[1]}" está DUPLICADA no bloco ${abre[1]} de ${arquivo} (linha ${linha}) — a primeira definição morre em silêncio`);
      } else vistas.add(m[1]);
    }
  });
}

// 2c) window.prompt está BANIDO. Ele é suprimido em webview de Instagram e
//     Facebook — de onde vem boa parte do tráfego brasileiro —, e lá o clique
//     não faz nada: nenhum diálogo, nenhum erro, nenhum jeito de a pessoa saber
//     que o site não quebrou. Batia em criar coleção, marcar alvo de preço e no
//     plano B de toda cópia de link. O substituto é shared.caixaDeTexto (mesma
//     coisa, em HTML). Sem esta guarda, o próximo `prompt` volta em silêncio.
//
//     As linhas saem de split(/\r?\n/), não de split("\n"): na checkout Windows
//     (core.autocrlf=true) cada linha terminava em "\r", e o /\/\/.*$/ não
//     tirava comentário nenhum — o "." não casa "\r" e o "$" sem flag m só casa
//     no fim da string. Comentário que só CITA o prompt virava erro (2 falsos
//     em 2026-09-29, no shared.js e no wishlist.js), e no CI, em LF, dava verde.
for (const arquivo of srcFiles) {
  const texto = read(arquivo);
  texto.split(/\r?\n/).forEach((linha, i) => {
    if (/(^|[^.\w])(window\.)?prompt\s*\(/.test(linha.replace(/\/\/.*$/, ""))) {
      fail(`${arquivo}:${i + 1}: window.prompt é suprimido em webview de rede social — use shared.caixaDeTexto`);
    }
  });
}

// 2d) Botão de fechar/remover com o GLIFO "×"/"✕" está banido (regra do
//     CLAUDE.md: ícone em SVG, nunca glifo de texto em botão). O "✕" nem existe
//     na Outfit — sai da fonte de símbolos de cada sistema, com outro tamanho e
//     outro traço —, e o "×" dos modais vivia escondido com font-size: 0 pra um
//     X em ::before/::after desenhar por cima. Os 15 que restavam viraram o
//     shared.CLOSE_ICON em 2026-09-29; sem esta guarda o próximo "×" volta
//     copiado de um template antigo. Varre o texto inteiro (não linha a linha):
//     `[^>]*` e `\s*` atravessam quebra de linha, então botão em várias linhas
//     também é pego.
const GLIFO_X = /<button\b[^>]*>\s*(?:×|✕|✖|&times;|&#215;|&#x2715;)\s*<\/button>/g;
for (const arquivo of [...srcFiles, ...htmlFiles]) {
  const texto = read(arquivo);
  for (const m of texto.matchAll(GLIFO_X)) {
    const linha = texto.slice(0, m.index).split(/\r?\n/).length;
    fail(`${arquivo}:${linha}: botão com o glifo "×"/"✕" — use shared.CLOSE_ICON (SVG)`);
  }
}

// 3) Paridade pt/en — toda chave deve existir nos dois idiomas.
for (const k of ptKeys) if (!enKeys.has(k)) fail(`i18n: "${k}" existe em pt mas falta em en`);
for (const k of enKeys) if (!ptKeys.has(k)) fail(`i18n: "${k}" existe em en mas falta em pt`);

// 3b) Espanhol: paridade TOTAL, núcleo e pacotes extras. Era aviso enquanto os
//     pacotes (i18n-docs.js) não tinham tradução; agora que têm, chave sem es é
//     ERRO — é o que mantém o espanhol em dia sem depender de alguém lembrar.
for (const k of esKeys) if (!ptKeys.has(k)) fail(`i18n: "${k}" existe em es mas falta em pt`);
for (const k of ptKeys) if (!esKeys.has(k)) fail(`i18n: "${k}" existe em pt mas falta em es`);

// 3c) O FALLBACK do HTML tem que dizer a mesma coisa que o i18n no idioma do
//     <html lang> da página: o inglês desde o passo 4 da troca de público
//     (2026-12-04; o scripts/html-en.mjs escreve esse texto), o português no
//     blog. Até ali era sempre o i18n(pt).
//     Por que isto virou guarda: o subtítulo do Portfólio passou semanas
//     dizendo, EM RUNTIME e nos três idiomas, que o valor da coleção vinha
//     "dos preços que você registrou" — negando o preço automático de mercado
//     na página mais vitrine do site. O HTML tinha a copy nova; o dicionário
//     tinha a velha; e como o applyTranslations sobrescreve o HTML, quem
//     mandava era o dicionário. Ninguém percebeu porque os dois lados existem
//     em arquivos diferentes e nada os comparava.
//
//     O fallback importa por si: é o que o Google indexa e o que aparece no
//     primeiro paint, antes de o i18n aplicar. Divergir é sempre bug — de um
//     lado ou do outro.
//
//     Fallback com MARKUP dentro fica de fora: ali o HTML é estrutura, não
//     texto (o data-i18n-html tem outro contrato).
const semTags = (t) => t.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const ENTIDADES_3C = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const decodifica3c = (t) => t.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTIDADES_3C[e]);
for (const arquivo of htmlFiles) {
  const txt = read(arquivo);
  const idioma = /^\s*<!doctype html>\s*<html[^>]*\slang="en"/i.test(txt) ? "en" : "pt";
  for (const m of txt.matchAll(/<([a-z0-9]+)[^>]*\sdata-i18n="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)) {
    const [, , chave, dentro] = m;
    if (dentro.includes("<")) continue;
    const bruto = (MESSAGES[idioma] || {})[chave];
    if (!bruto || !dentro.trim()) continue;
    // {game}: nas páginas da raiz o jogo é o padrão (a mesma troca do t()).
    const valor = String(bruto).split("{game}").join("Pokémon");
    if (semTags(decodifica3c(dentro)) !== semTags(valor)) {
      fail(`${arquivo}: o fallback de "${chave}" diverge do i18n(${idioma})\n      HTML: ${semTags(dentro).slice(0, 60)}…\n      i18n: ${semTags(valor).slice(0, 60)}…`);
    }
  }
}

// 3d) aria-label estático precisa de data-i18n-aria.
//     Rótulo de leitor de tela escrito direto no HTML fica em português fixo:
//     quem usa o site em inglês ou espanhol ouvia "Páginas" e "Resumo da
//     coleção" no meio da navegação, enquanto TODO o resto da interface já
//     estava traduzido (os aria-label construídos por JS passam por t()).
//     Eram 148 quando isto entrou; a guarda existe pra não voltarem um a um.
for (const arquivo of htmlFiles) {
  for (const m of read(arquivo).matchAll(/<[^>]*\saria-label="([^"]+)"[^>]*>/g)) {
    if (!m[0].includes("data-i18n-aria")) {
      fail(`${arquivo}: aria-label="${m[1]}" sem data-i18n-aria (fica em pt pra quem usa en/es)`);
    }
  }
}

// 4) Chaves usadas DIRETO — t("x"), tn("x"), data-i18n*="x" — que não existem.
//    (Pega o bug clássico: t("set.officialCards") sem a chave definida.)
const haystack = [...srcFiles, ...htmlFiles].map(read).join("\n");
// Prefixo dinâmico nas DUAS formas: template (`x.${k}`) e concatenação ("x." + k).
const dynPrefixes = [
  ...[...haystack.matchAll(/["'`]([a-zA-Z0-9_.]+)\.\$\{/g)].map((m) => m[1] + "."),
  ...[...haystack.matchAll(/["']([a-zA-Z0-9_.]+)\.["']\s*\+/g)].map((m) => m[1] + ".")
];
const skip = (k) => dynPrefixes.some((p) => k.startsWith(p));
// t("x") e data-i18n="x" exigem "x". tn("x") exige "x.one" e "x.other" (plural).
const tUsed = new Set();
const tnUsed = new Set();
for (const m of haystack.matchAll(/\btn\(\s*["']([a-zA-Z0-9_.]+)["']/g)) tnUsed.add(m[1]);
for (const m of haystack.matchAll(/(?<![a-zA-Z0-9_.])t\(\s*["']([a-zA-Z0-9_.]+)["']/g)) tUsed.add(m[1]);
for (const m of haystack.matchAll(/data-i18n(?:-html|-placeholder)?="([a-zA-Z0-9_.]+)"/g)) tUsed.add(m[1]);
for (const k of tUsed) if (!ptKeys.has(k) && !skip(k)) fail(`i18n: chave usada mas inexistente: "${k}"`);
for (const k of tnUsed) {
  if (skip(k)) continue;
  for (const suf of ["one", "other"]) if (!ptKeys.has(`${k}.${suf}`)) fail(`i18n: plural usado mas falta "${k}.${suf}"`);
}

// 5) Chaves órfãs (definidas e sem nenhuma referência). Considera "referenciada"
//    se a string aparece em qualquer fonte (cobre uso indireto: link("x","nav.y"),
//    arrays [k, key], etc.), se bate um prefixo dinâmico, ou se é variante de
//    plural (.one/.other) cuja base é chamada via tn().
const codeNoI18n = [...srcFiles.filter((f) => f !== "src/i18n.js"), ...htmlFiles].map(read).join("\n");
const literals = new Set([...codeNoI18n.matchAll(/["']([a-zA-Z0-9_.]+)["']/g)].map((m) => m[1]));
const isReferenced = (k) => {
  if (literals.has(k)) return true;
  if (dynPrefixes.some((p) => k.startsWith(p))) return true;
  const m = k.match(/^(.*)\.(one|other|zero|two|few|many)$/);
  return !!(m && literals.has(m[1]));
};
for (const k of ptKeys) if (!isReferenced(k)) warn(`i18n: chave órfã (definida, sem referência): "${k}"`);

// 6) Ordem de scripts: i18n.js antes de shared.js em toda página que usa shared.
for (const f of htmlFiles) {
  const html = read(f);
  if (!html.includes("src/shared.js")) continue;
  const i = html.indexOf("src/i18n.js");
  const s = html.indexOf("src/shared.js");
  if (i < 0) fail(`${f}: carrega shared.js mas não carrega i18n.js`);
  else if (i > s) fail(`${f}: i18n.js precisa vir ANTES de shared.js`);
}

// 7) Pacotes i18n por página: nenhuma chave de um pacote pode ser usada numa
//    página que NÃO o carrega — senão a página mostra a chave crua na tela.
//    É a guarda que torna a divisão segura: dividir de novo (decks, binders…)
//    é só criar o src/i18n-<nome>.js e apontar as páginas que o carregam.
//    Um .js do src conta como "usado" por toda página que carrega aquele .js.
const htmlPorScript = (js) => htmlFiles.filter((h) => read(h).includes(js));
for (const bundle of I18N_EXTRAS) {
  const donas = htmlFiles.filter((h) => read(h).includes(bundle.replace("src/", "src/")));
  if (!donas.length) { warn(`${bundle}: nenhuma página carrega este pacote`); continue; }
  const chaves = new Set(keysOf(bundle));
  for (const f of [...srcFiles.filter((s2) => !I18N_FILES.includes(s2)), ...htmlFiles]) {
    const txt = read(f);
    const usadas = [...chaves].filter((k) => txt.includes(`"${k}"`) || txt.includes(`'${k}'`));
    if (!usadas.length) continue;
    const paginas = f.endsWith(".html") ? [f] : htmlPorScript(f);
    const orfas = paginas.filter((p) => !donas.includes(p));
    if (orfas.length) {
      fail(`${f}: usa ${usadas.slice(0, 2).map((k) => `"${k}"`).join(", ")} do ${bundle}, mas ${orfas.join(", ")} não carrega esse arquivo`);
    }
  }
}

// 8) Folhas de CSS por área (scripts/split-css.mjs): no DEPLOY o styles.css é
//    repartido, e as regras de cada área (binder-, coll-, pf-…) só descem nas
//    páginas listadas em scripts/lib/css-areas.mjs. Página fora da lista que
//    desenha uma dessas classes recebe o componente SEM ESTILO — e só em
//    produção: aqui o styles.css é um só e tudo parece certo. Foi assim que o
//    fichário das Pastas (src/binder-view.js) virou "uma carta por tela" em
//    2026-09-26, e o cartão-herói da pasta (.coll-hero) saía torto.
//
//    A regra: toda classe de área que aparece num .js do src (ou num HTML) exige
//    que TODA página que carrega aquele arquivo esteja nas páginas da área. Um
//    .js injetado em runtime pelo shared.js (injectScript) vale pra toda página
//    que carrega o shared. As classes vêm do próprio styles.css (só as que o
//    split move de verdade — FICA_NO_NUCLEO fica de fora, como no split).
//    SO_CONSULTA: classe que o arquivo só PERGUNTA se existe, sem desenhar.
{
  const { AREAS, FICA_NO_NUCLEO } = await import("./lib/css-areas.mjs");
  const SO_CONSULTA = {
    // shared.js: `document.body.classList.contains("login-body")` — só decide
    // se a paleta de busca global liga; quem pinta o login é o login.html.
    "src/shared.js": ["login-body"]
  };
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const semComentario = (s) => s
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  const cssRepo = read("styles.css").replace(/\/\*[\s\S]*?\*\//g, " ");
  const noNucleo = (c) => [...FICA_NO_NUCLEO].some((f) => c === f || c.startsWith(f + "-"));
  const sharedTxt = semComentario(read("src/shared.js"));
  const paginasDoShared = htmlFiles.filter((h) => read(h).includes('src="src/shared.js"'));
  const paginasDe = (f) => {
    if (f.endsWith(".html")) return [f];
    const diretas = htmlFiles.filter((h) => read(h).includes(`src="${f}"`));
    const injetado = new RegExp(`["'\`]/?${escRe(f)}["'\`]`).test(sharedTxt);
    return [...new Set([...diretas, ...(injetado ? paginasDoShared : [])])];
  };
  const fontes = [...srcFiles.filter((f) => !I18N_FILES.includes(f)), ...htmlFiles].map((f) => [f, semComentario(read(f))]);
  for (const area of AREAS) {
    const classes = new Set();
    for (const p of area.prefixos) {
      for (const m of cssRepo.matchAll(new RegExp(`\\.(${escRe(p)}[\\w-]*)`, "g"))) {
        if (!noNucleo(m[1])) classes.add(m[1]);
      }
    }
    for (const [f, txt] of fontes) {
      const ignora = SO_CONSULTA[f] || [];
      const usadas = [...classes].filter((c) => !ignora.includes(c) && new RegExp(`(?<![\\w$.-])${escRe(c)}(?![\\w-])`).test(txt));
      if (!usadas.length) continue;
      const orfas = paginasDe(f).filter((p) => !area.paginas.includes(p));
      if (orfas.length) {
        fail(`${f} desenha ${usadas.slice(0, 3).map((c) => `.${c}`).join(", ")} (área "${area.nome}" do split-css), mas ${orfas.join(", ")} não está nas páginas dela em scripts/lib/css-areas.mjs — em produção chega sem estilo`);
      }
    }
  }
}

// 9) Vitrine (espaço de anúncio, src/ads.js) NUNCA em tela de trabalho nem de
//    conta — decisão do Fernando em 2026-09-27 (docs/PLANO-ADS.md, seção 14):
//    anúncio só onde se descobre (catálogo), nunca onde se trabalha. Quem pode
//    ter vitrine é a página que carrega o script, então a guarda é sobre o
//    script: página desta lista que passar a carregá-lo quebra o CI, e toda
//    página que o carrega tem que estar na área "vitrine" do css-areas.mjs
//    (senão o espaço chega sem estilo em produção).
{
  const { AREAS } = await import("./lib/css-areas.mjs");
  const SEM_VITRINE = [
    // pessoais (grupo C do plano) e perfil
    "collection.html", "portfolio.html", "wishlist.html", "binders.html", "pastas.html", "listas.html",
    "sales.html", "troca.html", "tools.html", "condition.html", "centering.html", "sleeves.html", "my-decks.html", "dashboard.html", "badges.html", "profile.html",
    // conta, ferramentas e conversão
    "index.html", "hub.html", "vintage.html", "login.html", "account.html", "settings.html", "backup.html", "admin.html", "parceiro.html", "scanner-fotos.html", "search.html",
    // institucionais (o revisor do AdSense e quem lê a política não podem ver anúncio aqui)
    "about.html", "help.html", "faq.html", "privacy.html", "terms.html", "novidades.html", "404.html"
  ];
  const area = AREAS.find((a) => a.nome === "vitrine");
  if (!area) fail("scripts/lib/css-areas.mjs: sumiu a área \"vitrine\" (o CSS do espaço de anúncio)");
  for (const f of htmlFiles) {
    if (!/<script[^>]*src="\/?src\/ads\.js"/.test(read(f))) continue;
    if (SEM_VITRINE.includes(f)) fail(`${f} carrega o src/ads.js — vitrine (anúncio) é proibida nesta página (docs/PLANO-ADS.md, seção 14)`);
    if (area && !area.paginas.includes(f)) fail(`${f} carrega o src/ads.js mas não está na área "vitrine" de scripts/lib/css-areas.mjs`);
  }
  for (const p of (area ? area.paginas : [])) {
    if (SEM_VITRINE.includes(p)) fail(`scripts/lib/css-areas.mjs: ${p} está na área "vitrine", mas é página sem anúncio por decisão`);
  }
}

// 10) Lembrete das tabelas do Centering Tool (docs/PLANO-CENTERING-V2.md §4.8):
//     algum "conferido" do src/centering-graders.js com mais de 180 dias vira
//     UMA linha própria no relatório, sempre (fora da lista de avisos, que só
//     aparece com --verbose), e ::warning:: no GitHub Actions. Nunca é erro.
//     A regra e o porquê estão em scripts/lib/lembrete-centering.mjs.
let lembreteCentering = null;
{
  const { lembreteTabelas } = await import("./lib/lembrete-centering.mjs");
  let texto = "";
  try { texto = read("src/centering-graders.js"); } catch (e) { /* ainda não existe: sem lembrete */ }
  lembreteCentering = lembreteTabelas(texto);
}

// 11) Trava do live update do app (pedida pelo Fernando em 2026-10-08): o
//     envio pro Capgo troca o código de todo app instalado, então só sai do
//     .github/workflows/app-live-update.yml — à mão, da main e com aprovação
//     no ambiente do GitHub. Outra automação chamando a CLI, ou a porta
//     perdendo uma das travas, quebra o CI. A regra e o porquê estão em
//     scripts/lib/trava-live-update.mjs.
{
  const { arquivosDeAutomacao, confereTravaLiveUpdate } = await import("./lib/trava-live-update.mjs");
  for (const e of confereTravaLiveUpdate(arquivosDeAutomacao(ROOT))) fail(e);
}

// Relatório. Avisos só listam com --verbose (senão poluem o uso diário).
const verbose = process.argv.includes("--verbose") || process.argv.includes("-v");
console.log(`\n  i18n: ${ptKeys.size} chaves (pt) · ${enKeys.size} (en)`);
console.log(`  arquivos: ${srcFiles.length} JS · ${htmlFiles.length} HTML\n`);
if (warnings.length) {
  console.log(`  ⚠ ${warnings.length} aviso(s)${verbose ? ":" : " (rode com --verbose para listar)"}`);
  if (verbose) for (const w of warnings) console.log(`     - ${w}`);
  console.log("");
}
if (lembreteCentering) {
  console.log(`  ${lembreteCentering}`);
  console.log("");
  if (process.env.GITHUB_ACTIONS) console.log(`::warning file=src/centering-graders.js::${lembreteCentering}`);
}
if (errors.length) {
  console.log(`  ✖ ${errors.length} ERRO(S):`);
  for (const e of errors) console.log(`     - ${e}`);
  console.log("");
  process.exit(1);
}
console.log("  ✓ tudo certo\n");
