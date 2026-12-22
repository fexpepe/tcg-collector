// O banco da busca não anda na frente do site, e a falha dele avisa (3C do
// plano de robustez, 21/12/2026). O deploy-d1.mjs roda de verdade aqui, numa
// raiz pequena, com um SQLite no lugar do D1 (o wrangler e a API da Cloudflare
// são trocados pelo tests/lib/d1-de-mentira.mjs).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");

function bancada() {
  const dir = mkdtempSync(join(tmpdir(), "deploy-d1-"));
  cpSync(join(raiz, "scripts", "lib"), join(dir, "scripts", "lib"), { recursive: true });
  for (const f of ["build-d1.mjs", "deploy-d1.mjs"]) cpSync(join(raiz, "scripts", f), join(dir, "scripts", f));
  for (const p of ["api", "_lib"]) cpSync(join(raiz, "functions", p), join(dir, "functions", p), { recursive: true });
  mkdirSync(join(dir, "data", "sets", "en"), { recursive: true });
  const catalogo = (nomes) => {
    writeFileSync(join(dir, "data", "manifest.generated.js"), `window.TCG_MANIFEST = ${JSON.stringify({ sets: [{ id: "base1", file: "data/sets/en/base1.json" }] })};\n`);
    writeFileSync(join(dir, "data", "pricing.generated.js"), `window.TCG_PRICING = ${JSON.stringify({ "base1-1": { u: 10 } })};\n`);
    writeFileSync(join(dir, "data", "sets", "en", "base1.json"), JSON.stringify(nomes.map((name, i) => ({ id: `base1-${i + 1}`, name, number: String(i + 1), set: "Base Set", setId: "base1", language: "en", image: "x" }))));
    const r = spawnSync(process.execPath, ["scripts/build-d1.mjs"], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  };
  const roda = (fase, falha = "") => {
    const log = join(dir, "pedidos.log");
    rmSync(log, { force: true });
    const r = spawnSync(process.execPath, ["--import", pathToFileURL(join(raiz, "tests", "lib", "d1-de-mentira.mjs")).href, "scripts/deploy-d1.mjs", ...(fase ? [fase] : [])], {
      cwd: dir, encoding: "utf8",
      env: { ...process.env, CLOUDFLARE_API_TOKEN: "teste", CLOUDFLARE_ACCOUNT_ID: "teste", D1_FALSO: join(dir, "d1.db"), D1_FALSO_LOG: log, D1_FALSO_FALHA: falha }
    });
    return { codigo: r.status, saida: r.stdout + r.stderr, pedidos: existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [] };
  };
  const le = (sql) => { const db = new DatabaseSync(join(dir, "d1.db")); try { return db.prepare(sql).all().map((l) => ({ ...l })); } finally { db.close(); } };
  return { catalogo, roda, le, fim: () => rmSync(dir, { recursive: true, force: true }) };
}

test("--liga só liga o binding; --carga só grava, e grava a diferença", () => {
  const b = bancada();
  try {
    b.catalogo(["Alakazam", "Blastoise"]);
    const liga = b.roda("--liga");
    assert.equal(liga.codigo, 0, liga.saida);
    assert.deepEqual(liga.pedidos, ["d1 list", "PATCH"], "antes de publicar, nada é lido nem escrito no banco");

    const carga = b.roda("--carga");
    assert.equal(carga.codigo, 0, carga.saida);
    assert.ok(!carga.pedidos.includes("PATCH"));
    assert.deepEqual(b.le("SELECT id, name FROM cards ORDER BY id"), [{ id: "base1-1", name: "Alakazam" }, { id: "base1-2", name: "Blastoise" }]);

    b.catalogo(["Alakazam", "Chansey"]);
    const diferenca = b.roda("--carga");
    assert.equal(diferenca.codigo, 0, diferenca.saida);
    assert.match(diferenca.saida, /pokemon: 0 novas, 1 com palavras mudadas/);
    assert.deepEqual(b.le("SELECT name FROM cards ORDER BY id"), [{ name: "Alakazam" }, { name: "Chansey" }]);
    assert.deepEqual(b.le("SELECT v FROM meta WHERE k = 'lock'"), []);
  } finally { b.fim(); }
});

test("banco que falha: a --carga sai com 1 e diz por quê; a --liga não segura o site", () => {
  const b = bancada();
  try {
    b.catalogo(["Alakazam"]);
    assert.equal(b.roda("--carga").codigo, 0);
    b.catalogo(["Alakazam", "Blastoise"]);
    for (const [falha, motivo] of [["lista", /não consegui listar os bancos/], ["meta", /banco não respondeu/], ["grava", /GRAVAÇÃO DE CATÁLOGO FALHOU/]]) {
      const r = b.roda("--carga", falha);
      assert.equal(r.codigo, 1, `${falha}: ${r.saida}`);
      const aviso = r.saida.split("\n").find((l) => l.startsWith("::warning title=Banco da busca::"));
      assert.match(aviso || "", motivo, falha);
    }
    assert.deepEqual(b.le("SELECT v FROM meta WHERE k = 'lock'"), [], "o lock é solto mesmo com a gravação recusada");
    assert.equal(b.roda("--liga", "lista").codigo, 0);
    // O deploy seguinte, no mesmo dia, recupera o que faltou.
    assert.equal(b.roda("--carga").codigo, 0);
    assert.equal(b.le("SELECT count(*) n FROM cards")[0].n, 2);
  } finally { b.fim(); }
});

test("soluço na primeira leitura não vira falha", () => {
  const b = bancada();
  try {
    b.catalogo(["Alakazam"]);
    const r = b.roda("--carga", "meta-uma-vez");
    assert.equal(r.codigo, 0, r.saida);
    assert.match(r.saida, /Tento de novo em 30 s/);
    assert.equal(b.le("SELECT count(*) n FROM cards")[0].n, 1);
  } finally { b.fim(); }
});

test("deploy.yml: o banco vem depois da publicação, da cópia feita antes da poda, e a falha fica vermelha à parte", () => {
  const wf = readFileSync(join(raiz, ".github", "workflows", "deploy.yml"), "utf8").replace(/\r\n/g, "\n");
  const onde = (nome) => { const i = wf.indexOf(`      - name: ${nome}\n`); assert.ok(i > 0, nome); return i; };
  const passo = (nome) => { const i = onde(nome); return wf.slice(i, wf.indexOf("\n      - name: ", i + 10)); };
  const ordem = ["Prepara a API na borda (D1)", "Minifica JS e CSS", "Poda o que o site não pede (crus do modo dev, logos sem uso)", "Remove arquivos que não vão para o site", "Deploy para Cloudflare Pages", "Atualiza o banco da busca (D1)"].map(onde);
  assert.deepEqual(ordem, [...ordem].sort((a, b) => a - b));
  const prepara = passo("Prepara a API na borda (D1)"), atualiza = passo("Atualiza o banco da busca (D1)");
  assert.match(prepara, /set -o pipefail/);
  assert.match(prepara, /deploy-d1\.mjs --liga\n/);
  assert.match(prepara, /tar -c --exclude=data\/\.cache data \| tar -x -C "\$RUNNER_TEMP\/d1"/);
  assert.match(atualiza, /id: banco/);
  assert.match(atualiza, /env\.PUBLICA != 'false'/, "build que não publica não pode adiantar o banco");
  assert.match(atualiza, /continue-on-error: true/);
  assert.match(atualiza, /working-directory: \$\{\{ runner\.temp \}\}\/d1/);
  assert.match(atualiza, /deploy-d1\.mjs --carga/);
  assert.match(wf, /banco: \$\{\{ steps\.banco\.outcome \}\}/);
  assert.match(wf, /\n {2}banco:\n {4}needs: build-deploy\n {4}if: needs\.build-deploy\.outputs\.banco == 'failure'\n[\s\S]*?exit 1/);
});

test("uptime e healthcheck conferem as duas APIs da borda", () => {
  const uptime = readFileSync(join(raiz, ".github", "workflows", "uptime.yml"), "utf8");
  const saude = readFileSync(join(raiz, "scripts", "healthcheck.mjs"), "utf8");
  for (const [nome, txt] of [["uptime", uptime], ["healthcheck", saude]]) for (const api of ["/api/search", "/api/collection"]) assert.ok(txt.includes(api), `${nome} sem ${api}`);
});
