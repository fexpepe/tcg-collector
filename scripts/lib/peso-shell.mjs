import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

// Conta uma vez por página cada recurso estático do shell e só os pacotes
// do idioma escolhido pelo boot. Dados, imagens, SW e scripts sob demanda
// não fazem parte deste custo inicial.
export function medirShell(dir) {
  const raiz = readdirSync(dir);
  const nomes = [...raiz, ...readdirSync(join(dir, "src")).map((n) => "src/" + n)];
  const arquivos = new Map();
  for (const nome of nomes) {
    const chave = nome.replace(/\.[a-f0-9]{8}\.(js|css)$/, ".$1");
    if (chave === nome) continue;
    if (arquivos.has(chave)) throw new Error("Hashes duplicados para " + chave);
    arquivos.set(chave, nome);
  }

  function final(chave) {
    if (!arquivos.has(chave)) throw new Error("Arquivo final ausente para " + chave);
    return arquivos.get(chave);
  }

  const tamanhos = new Map();
  function peso(nome) {
    if (!tamanhos.has(nome)) tamanhos.set(nome, gzipSync(readFileSync(join(dir, nome)), { level: 9 }).length);
    return tamanhos.get(nome);
  }
  const soma = (nomes) => [...nomes].reduce((n, arq) => n + peso(arq), 0);
  const paginas = [];
  for (const pagina of raiz.filter((nome) => nome.endsWith(".html")).sort()) {
    const html = readFileSync(join(dir, pagina), "utf8").replace(/<!--[\s\S]*?-->/g, "");
    const js = new Set();
    const css = new Set();
    for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
      const script = /^<script\b/i.test(tag);
      if (!script && !/\srel=["']stylesheet["']/i.test(tag)) continue;
      const re = script ? /\ssrc=["']\/?(src\/[^"'?#]+\.js)["']/i : /\shref=["']\/?(styles[^"'?#]*\.css)["']/i;
      const nome = re.exec(tag)?.[1];
      if (nome) (script ? js : css).add(nome);
    }
    const packs = /<html\b[^>]*\sdata-i18n-packs=["']([^"']+)["']/i.exec(html)?.[1].split(",") || [];
    const idiomas = {};
    for (const idioma of ["pt", "en", "es"]) {
      const scripts = new Set(js);
      for (const pack of packs) scripts.add(final("src/" + pack + "." + idioma + ".js"));
      idiomas[idioma] = { bytes: soma(scripts) + soma(css), arquivos: scripts.size + css.size };
    }
    paginas.push({ pagina, css: soma(css), ...idiomas });
  }
  if (!paginas.length) throw new Error("Nenhum HTML na raiz do build");
  return { shared: final("src/shared.js"), styles: final("styles.css"), paginas };
}
