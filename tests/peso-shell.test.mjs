import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { medirShell } from "../scripts/lib/peso-shell.mjs";

function pasta(t) {
  const dir = mkdtempSync(join(tmpdir(), "sleevu-shell-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "src"));
  return dir;
}

test("a divisão tira os monólitos sem antecipar idioma e mantém os três no SW", (t) => {
  const dir = pasta(t);
  writeFileSync(join(dir, "src/theme.js"), "var I18N = null; /* SLEEVU_I18N */");
  writeFileSync(join(dir, "src/i18n.js"), "window.TCG_MESSAGES = { pt: {}, en: {}, es: {} };");
  writeFileSync(join(dir, "sw.js"), 'const SHELL_ASSETS = ["src/i18n.js"];');
  writeFileSync(join(dir, "index.html"), '<html><script src="src/theme.js"></script><script defer src="src/i18n.js"></script></html>');
  const split = fileURLToPath(new URL("../scripts/split-i18n.mjs", import.meta.url));
  execFileSync(process.execPath, [split, "--write"], { cwd: dir });
  const html = readFileSync(join(dir, "index.html"), "utf8");
  assert.match(html, /data-i18n-packs="i18n"/);
  assert.doesNotMatch(html, /src\/i18n/);
  for (const arq of ["sw.js", "src/theme.js"]) {
    const texto = readFileSync(join(dir, arq), "utf8");
    for (const lang of ["pt", "en", "es"]) assert.ok(texto.includes("src/i18n." + lang + ".js"));
  }
});

// O aviso de moderação pede os textos dele só quando há o que mostrar. O
// monólito some no deploy: sem esta troca o pedido seria um 404 (2026-12-24).
test("texto pedido por um script vira o arquivo do idioma de quem lê", (t) => {
  const dir = pasta(t);
  writeFileSync(join(dir, "src/theme.js"), "var I18N = null; /* SLEEVU_I18N */");
  for (const nome of ["i18n", "i18n-extra"]) writeFileSync(join(dir, "src", nome + ".js"), "window.TCG_MESSAGES = { pt: {}, en: {}, es: {} };");
  writeFileSync(join(dir, "src/aviso.js"), 'pede("/src/i18n-extra.js");');
  writeFileSync(join(dir, "sw.js"), 'const SHELL_ASSETS = ["src/i18n.js", "src/i18n-extra.js"];');
  writeFileSync(join(dir, "index.html"), '<html><script src="src/theme.js"></script><script defer src="src/i18n.js"></script></html>');
  const split = fileURLToPath(new URL("../scripts/split-i18n.mjs", import.meta.url));
  execFileSync(process.execPath, [split, "--write"], { cwd: dir });
  const js = readFileSync(join(dir, "src/aviso.js"), "utf8");
  for (const [lido, arquivo] of [["pt", "pt"], ["en", "en"], ["es", "es"], [undefined, "en"]]) {
    const pedidos = [];
    new Function("window", "pede", js)({ SLEEVU_LANG: lido }, (u) => pedidos.push(u));
    assert.deepEqual(pedidos, ["/src/i18n-extra." + arquivo + ".js"]);
    assert.ok(readFileSync(join(dir, pedidos[0]), "utf8").includes("TCG_MESSAGES"));
  }
});

test("peso por página inclui referências finais, uma cópia por URL e só o idioma ativo", (t) => {
  const dir = pasta(t);
  const arquivos = ["src/shared.11223344.js", "styles.aabbccdd.css", "styles-area.1234cdef.css",
    "src/i18n.pt.11223344.js", "src/i18n.en.11223344.js", "src/i18n.es.11223344.js"];
  const bytes = arquivos.map((nome) => {
    writeFileSync(join(dir, nome), nome);
    return gzipSync(nome, { level: 9 }).length;
  });
  writeFileSync(join(dir, "index.html"), [
    '<html data-i18n-packs="i18n">',
    '<script src="src/shared.11223344.js"></script><script src="/src/shared.11223344.js"></script>',
    '<link rel="stylesheet" href="styles.aabbccdd.css"><link rel="stylesheet" href="/styles-area.1234cdef.css">',
    '<!-- <script src="src/antigo.js"></script> --><link rel="preload" href="src/lojas.js">',
  ].join("\n"));
  const { paginas, shared, styles } = medirShell(dir);
  assert.equal(shared, arquivos[0]);
  assert.equal(styles, arquivos[1]);
  assert.equal(paginas[0].css, bytes[1] + bytes[2]);
  for (const [i, idioma] of ["pt", "en", "es"].entries()) {
    assert.deepEqual(paginas[0][idioma], { arquivos: 4, bytes: bytes[0] + bytes[1] + bytes[2] + bytes[3 + i] });
  }
  writeFileSync(join(dir, "src/shared.99999999.js"), "");
  assert.throws(() => medirShell(dir), /duplicados/);
});

test("um arquivo anterior ao hash não satisfaz o orçamento de produção", (t) => {
  const dir = pasta(t);
  writeFileSync(join(dir, "src/shared.js"), "pequeno");
  writeFileSync(join(dir, "index.html"), "<html></html>");
  assert.throws(() => medirShell(dir), /ausente para src\/shared\.js/);
});

test("CI e deploy minificam as áreas com sintaxe estrita e medem depois dos hashes", () => {
  for (const fluxo of ["ci", "deploy"]) {
    const yaml = readFileSync(new URL("../.github/workflows/" + fluxo + ".yml", import.meta.url), "utf8");
    const css = yaml.match(/npx --yes esbuild .*styles\.css styles-\*\.css/)?.[0];
    assert.match(css, /--log-override:css-syntax-error=error/);
    const hash = yaml.indexOf("node scripts/hash-assets.mjs");
    assert.ok(hash > yaml.indexOf(css));
    assert.ok(yaml.indexOf("node scripts/check-size.mjs --final .") > hash);
  }
});
