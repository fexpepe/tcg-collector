// O HTML das páginas da raiz em inglês (2026-12-04, passo 4 da troca de
// público, docs/IDIOMAS.md e ADR-6 em docs/seo/DECISIONS.md).
//
// Desde o passo 4 o inglês é o idioma do site: as páginas da raiz (home, hub,
// explorar, FAQ, ajuda, coleção…) nascem com o texto em inglês e lang="en", e o
// português e o espanhol são traduções de interface, como o inglês era antes
// (o theme.js segura o texto de quem lê em outro idioma até o pacote dele
// chegar, e o shared.js troca). O robô e quem lê sem JS ficam com o HTML.
//
// O texto NÃO é copiado à mão: é o que o applyTranslations do shared.js poria
// em inglês, tirado das chaves do próprio elemento e dos src/i18n*.js —
//   data-i18n             -> o texto do elemento (escapado, como textContent)
//   data-i18n-html        -> o HTML do elemento
//   data-i18n-placeholder -> placeholder
//   data-i18n-title       -> title
//   data-i18n-aria        -> aria-label
// Elemento VAZIO fica vazio, nos dois primeiros: é texto que só aparece pelo
// navegador (o cartão da saída de emergência, os avisos de "nada encontrado")
// ou bloco que o scripts/seo-estatico.mjs enche no deploy (Sobre, FAQ…).
// Mesma regra da casca dos jogos (functions/_lib/casca-en.js).
// Mexeu num texto em inglês do i18n, rode
//   node scripts/html-en.mjs
// e commite as páginas. O tests/html-en.test.mjs reprova se alguma ficar pra
// trás (e `--check` faz a mesma conferência na linha de comando).
//
// O que NÃO passa por aqui (o head e o resto sem chave) foi traduzido uma vez,
// à mão, no passo 4: a descrição, o Open Graph e o JSON-LD.
//
// Ficam em português, de propósito:
//  - o blog (blog.html e a casca do post, blog-post.html): é a parte do site que
//    segue indexada em pt-BR (ADR-6); a lista é de posts em português e a
//    borda põe o idioma de cada post no <html> dele;
//  - as ferramentas do dono (admin.html, blog-editor.html, scanner-fotos.html), que não têm i18n;
//  - listas.html, que é só um desvio.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
export const FORA = new Set(["admin.html", "blog-editor.html", "scanner-fotos.html", "listas.html", "blog.html", "blog-post.html"]);

export const paginasDaRaiz = () => readdirSync(raiz).filter((f) => f.endsWith(".html") && !FORA.has(f)).sort();

// O inglês de TODOS os src/i18n*.js juntos (cada pacote mescla o seu pedaço
// em window.TCG_MESSAGES.<idioma>, como no navegador).
export function mensagensEn(fontes) {
  const sandbox = { window: {}, document: {}, navigator: {} };
  vm.createContext(sandbox);
  for (const fonte of fontes) vm.runInContext(fonte, sandbox);
  const en = sandbox.window.TCG_MESSAGES && sandbox.window.TCG_MESSAGES.en;
  if (!en) throw new Error("src/i18n*.js sem a tabela en");
  return en;
}

export function lerMensagensEn() {
  const fontes = readdirSync(join(raiz, "src"))
    .filter((f) => /^i18n(-[\w-]+)?\.js$/.test(f))
    .sort((a, b) => (a === "i18n.js" ? -1 : b === "i18n.js" ? 1 : a.localeCompare(b)))
    .map((f) => lerLF(join(raiz, "src", f)));
  return mensagensEn(fontes);
}

const escTexto = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s) => escTexto(s).replace(/"/g, "&quot;");
// O {game} do t(): nas páginas da raiz o jogo é o padrão, Pokémon.
const comJogo = (s) => String(s).split("{game}").join("Pokémon");

const VAZIOS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
// Conteúdo que não é HTML: o que vem dentro é texto até o fechamento.
const CRUS = new Set(["script", "style", "textarea", "title"]);
// Uma tag por vez (aspas nos atributos podem ter ">"), comentário inteiro.
const RE_TOKEN = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;

function lerAttr(attrs, nome) {
  const m = new RegExp(`(?:^|\\s)${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(attrs);
  return m ? (m[1] !== undefined ? m[1] : m[2]) : null;
}

// Os elementos com chave, na ordem do documento: { nome, ini, fim (da tag de
// abertura), dentroIni, dentroFim (o conteúdo; null em elemento vazio),
// attrs }. Pilha simples: o HTML da raiz é escrito fechando tudo.
export function elementosComChave(html) {
  const achados = [];
  const pilha = [];
  const re = new RegExp(RE_TOKEN.source, "g");
  let m;
  while ((m = re.exec(html))) {
    if (m[0].startsWith("<!--")) continue;
    const [tudo, fecha, nomeCru, attrs] = m;
    const nome = nomeCru.toLowerCase();
    if (fecha) {
      const i = pilha.map((p) => p.nome).lastIndexOf(nome);
      if (i < 0) continue;
      const aberto = pilha[i];
      pilha.length = i;
      if (aberto.achado) { aberto.achado.dentroFim = m.index; }
      continue;
    }
    const temChave = /\sdata-i18n(?:-html|-placeholder|-title|-aria)?\s*=/.test(" " + attrs);
    const achado = temChave ? { nome, ini: m.index, fim: m.index + tudo.length, attrs, dentroIni: m.index + tudo.length, dentroFim: null } : null;
    if (achado) achados.push(achado);
    if (VAZIOS.has(nome) || /\/\s*$/.test(attrs)) continue;
    if (CRUS.has(nome)) {
      const fim = html.toLowerCase().indexOf(`</${nome}`, re.lastIndex);
      if (fim < 0) throw new Error(`<${nome}> sem fechamento`);
      if (achado) achado.dentroFim = fim;
      re.lastIndex = fim;
      pilha.push({ nome, achado: null });
      continue;
    }
    pilha.push({ nome, achado });
  }
  return achados;
}

// Troca (ou acrescenta) um atributo na tag de abertura.
function poeAttr(tag, nome, valor) {
  const re = new RegExp(`(\\s${nome}\\s*=\\s*)(?:"[^"]*"|'[^']*')`, "i");
  if (re.test(tag)) return tag.replace(re, (_, antes) => `${antes}"${escAttr(valor)}"`);
  return tag.replace(/\s*(\/?)>$/, (fim, barra) => ` ${nome}="${escAttr(valor)}"${barra ? " /" : ""}>`);
}

// A página em inglês. Pura: o teste a chama com o disco. Devolve { html,
// faltam } (chaves sem inglês: ficam como estão, e o gerador reclama).
export function paginaEmIngles(html, en) {
  const faltam = new Set();
  const texto = (k) => {
    if (typeof en[k] !== "string") { faltam.add(k); return null; }
    return comJogo(en[k]);
  };
  const trocas = [];
  for (const el of elementosComChave(html)) {
    let tag = html.slice(el.ini, el.fim);
    const original = tag;
    for (const [tipo, attr] of [["placeholder", "placeholder"], ["title", "title"], ["aria", "aria-label"]]) {
      const k = lerAttr(el.attrs, `data-i18n-${tipo}`);
      if (k == null) continue;
      const v = texto(k);
      if (v != null) tag = poeAttr(tag, attr, v);
    }
    if (tag !== original) trocas.push({ ini: el.ini, fim: el.fim, novo: tag, attr: true });
    const kTexto = lerAttr(el.attrs, "data-i18n");
    const kHtml = lerAttr(el.attrs, "data-i18n-html");
    if (el.dentroFim == null || !html.slice(el.dentroIni, el.dentroFim).trim()) continue;
    if (kTexto != null) {
      const v = texto(kTexto);
      if (v != null) trocas.push({ ini: el.dentroIni, fim: el.dentroFim, novo: escTexto(v) });
    } else if (kHtml != null) {
      const v = texto(kHtml);
      if (v != null) trocas.push({ ini: el.dentroIni, fim: el.dentroFim, novo: v });
    }
  }
  // Conteúdo dentro de outro que já é trocado some com a troca de fora (é o
  // que acontece no navegador: o de fora reescreve tudo). A tag de abertura de
  // dentro também.
  const conteudos = trocas.filter((t) => !t.attr);
  const valem = trocas.filter((t) => !conteudos.some((c) => c !== t && c.ini <= t.ini && t.fim <= c.fim && !(c.ini === t.ini && c.fim === t.fim)));
  valem.sort((a, b) => b.ini - a.ini);
  let saida = html;
  for (const t of valem) saida = saida.slice(0, t.ini) + t.novo + saida.slice(t.fim);
  saida = saida.replace(/<html\b([^>]*)>/i, (tag) => poeAttr(tag, "lang", "en"));
  return { html: saida, faltam: [...faltam].sort() };
}

function lerLF(caminho) { return readFileSync(caminho, "utf8").replace(/\r\n/g, "\n"); }

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const en = lerMensagensEn();
  const conferir = process.argv.includes("--check");
  const atrasadas = [];
  let faltou = false;
  for (const arq of paginasDaRaiz()) {
    const atual = lerLF(join(raiz, arq));
    const { html, faltam } = paginaEmIngles(atual, en);
    if (faltam.length) { faltou = true; console.error(`${arq}: chave sem inglês no i18n: ${faltam.join(", ")}`); }
    if (html === atual) continue;
    if (conferir) atrasadas.push(arq);
    else writeFileSync(join(raiz, arq), html, "utf8");
  }
  if (conferir) {
    if (atrasadas.length) { console.error(`HTML fora do inglês do i18n: ${atrasadas.join(", ")}. Rode node scripts/html-en.mjs`); process.exit(1); }
    console.log("páginas da raiz em dia com o inglês do i18n.");
  } else {
    console.log(`páginas da raiz em inglês: ${paginasDaRaiz().length}.`);
  }
  if (faltou) process.exit(1);
}
