// Gera functions/_lib/casca-en-textos.js: o texto em inglês de cada chave que
// as cascas do app (sets.html e detail.html) e os índices da borda usam,
// copiado do src/i18n.js (2026-12-03, passo 2 da troca de público).
//
// A borda traduz a casca dos jogos cujo endereço já é em inglês
// (functions/_lib/casca-en.js) e não pode carregar o i18n.js inteiro (300 KB
// nos três idiomas) pra ler ~70 frases. Esta tabela é o recorte. Não há texto à
// mão: mexeu num texto dessas telas no i18n.js, rode
//   node scripts/gen-casca-en.mjs
// e commite o arquivo. O tests/casca-en.test.mjs reprova se ele ficar pra trás
// (e `--check` faz a mesma conferência na linha de comando).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { chavesDaCasca, CHAVES_DA_BORDA } from "../functions/_lib/casca-en.js";

// A tabela de um idioma do src/i18n.js, como o navegador a monta. (Morava no
// scripts/gen-home-en.mjs, que saiu com a home em /en/ no passo 4, 2026-12-04.)
export function tabelaDoIdioma(fonteI18n, lang) {
  const sandbox = { window: {} };
  vm.runInNewContext(fonteI18n, sandbox);
  const M = sandbox.window.TCG_MESSAGES;
  if (!M || !M[lang]) throw new Error(`src/i18n.js sem a tabela "${lang}"`);
  return M[lang];
}

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DESTINO = join(raiz, "functions", "_lib", "casca-en-textos.js");
export const CASCAS = ["sets.html", "detail.html"];

// Todas as chaves da tabela, de todas as cascas mais as da borda. Recusa chave
// que a casca usa num elemento VAZIO: a troca o encheria (ver casca-en.js).
export function chavesDasCascas(htmls) {
  const chaves = new Set(CHAVES_DA_BORDA);
  const vazias = new Set();
  for (const html of htmls) {
    const c = chavesDaCasca(html);
    c.chaves.forEach((k) => chaves.add(k));
    c.vazias.forEach((k) => vazias.add(k));
  }
  const nosDois = [...vazias].filter((k) => chaves.has(k));
  if (nosDois.length) throw new Error(`chave usada em elemento vazio E com texto nas cascas: ${nosDois.join(", ")}`);
  return [...chaves].sort();
}

// O conteúdo do módulo. Pura: o teste a chama com os arquivos do disco.
export function moduloDasCascas(htmls, fonteI18n) {
  const en = tabelaDoIdioma(fonteI18n, "en");
  const chaves = chavesDasCascas(htmls);
  const faltam = chaves.filter((c) => typeof en[c] !== "string");
  if (faltam.length) throw new Error(`chave das cascas sem texto em inglês no i18n.js: ${faltam.join(", ")}`);
  const linhas = chaves.map((c) => `  ${JSON.stringify(c)}: ${JSON.stringify(en[c])}`);
  return `// GERADO por scripts/gen-casca-en.mjs a partir do sets.html, do detail.html
// e do src/i18n.js. NÃO edite à mão: mexa no i18n.js e rode
// \`node scripts/gen-casca-en.mjs\`. O porquê está em functions/_lib/casca-en.js.
export const TEXTOS_CASCA_EN = {
${linhas.join(",\n")}
};
`;
}

const lerLF = (caminho) => readFileSync(caminho, "utf8").replace(/\r\n/g, "\n");
export const lerCascas = () => CASCAS.map((f) => lerLF(join(raiz, f)));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const novo = moduloDasCascas(lerCascas(), lerLF(join(raiz, "src", "i18n.js")));
  if (process.argv.includes("--check")) {
    let atual = "";
    try { atual = lerLF(DESTINO); } catch (e) { /* não existe ainda */ }
    if (atual !== novo) { console.error("casca-en-textos.js está desatualizado: rode node scripts/gen-casca-en.mjs"); process.exit(1); }
    console.log("casca-en-textos.js em dia.");
  } else {
    writeFileSync(DESTINO, novo, "utf8");
    console.log(`casca-en-textos.js: ${chavesDasCascas(lerCascas()).length} chaves.`);
  }
}
