// Push não cancela build completo (2026-12-10). Com uma fila só e
// cancel-in-progress, todo push na main derrubava o build completo (~50 min,
// que o cron do GitHub solta horas atrasado, no horário dos pushes): de 08/12
// a 10/12 nenhum terminou, e catálogo e preços ficaram parados. O desenho que
// este teste segura, no .github/workflows/deploy.yml:
//  - duas filas: rápido (push e o disparo com rapido=true) cancela rápido;
//    completo tem fila própria e não é cancelado;
//  - o completo não publica se a main andou (código mais velho por cima do
//    que um push já pôs no ar), e o job "republica" dispara um build rápido;
//  - o snapshot entra por cima da main que andou (cherry-pick), com o fetch
//    de refspec explícito (o checkout do Actions é raso e sem refspec).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const wf = readFileSync(join(raiz, ".github/workflows/deploy.yml"), "utf8").replace(/\r\n/g, "\n");
// Um passo do build-deploy, do "- name:" até o próximo passo ou job.
const passo = (nome) => {
  const i = wf.indexOf(`      - name: ${nome}\n`);
  assert.ok(i >= 0, `passo "${nome}" sumiu do deploy.yml`);
  const resto = wf.slice(i + 1);
  const fim = resto.search(/\n {6}- (name|uses):|\n {2}[a-z-]+:\n/);
  return fim < 0 ? resto : resto.slice(0, fim);
};

test("duas filas: push cancela push, e nada cancela o build completo", () => {
  const bloco = /^concurrency:\n((?: {2}.*\n)+)/m.exec(wf);
  assert.ok(bloco, "bloco concurrency sumiu");
  assert.match(bloco[1], /group: deploy-\$\{\{ github\.ref \}\}-.*'rapido'.*'completo'/);
  assert.doesNotMatch(bloco[1], /cancel-in-progress: true\b/, "cancel-in-progress fixo em true volta a deixar o push derrubar o completo");
  assert.match(bloco[1], /cancel-in-progress: \$\{\{ github\.event_name == 'push' \|\| inputs\.rapido == true \}\}/);
  assert.match(wf, /workflow_dispatch:\n(?:\s*#.*\n)*\s+inputs:\n\s+rapido:\n(?:\s+.*\n)*?\s+type: boolean/);
});

test("a etiqueta de versão do app não publica o site nem repete o CI", () => {
  // Push sem `branches` também dispara com etiqueta, e o paths-ignore não vale
  // pra ela: a v1.0.0 publicaria uma prévia solta do site (2026-12-25).
  for (const arq of ["deploy.yml", "ci.yml"]) {
    const y = readFileSync(join(raiz, ".github/workflows", arq), "utf8").replace(/\r\n/g, "\n");
    const push = /^ {2}push:\n((?: {4}.*\n)+)/m.exec(y);
    assert.ok(push, `${arq}: sem push`);
    assert.match(push[1], /^ {4}branches: \["\*\*"\]/m, `${arq}: a etiqueta dispararia`);
  }
});

test("o completo só publica se a main não andou, e o republica fecha o ciclo", () => {
  const confere = passo("Confere se a main andou (build completo)");
  assert.match(confere, /id: publica/);
  assert.match(confere, /\+refs\/heads\/main:refs\/remotes\/origin\/main/);
  assert.ok(wf.indexOf("- name: Confere se a main andou") < wf.indexOf("- name: Remove arquivos que não vão para o site"),
    "a conferência precisa vir antes do passo que apaga o .git");
  for (const nome of ["Deploy para Cloudflare Pages", "Purga da borda os arquivos-índice do catálogo", "IndexNow — avisa os buscadores das URLs novas"]) {
    assert.match(passo(nome), /env\.PUBLICA != 'false'/, `${nome} publicaria código velho por cima de um push`);
  }
  assert.match(wf, /outputs:\n\s+publicado: \$\{\{ steps\.publica\.outputs\.sha \}\}/);
  const republica = /\n {2}republica:\n([\s\S]*?)\n {2}(?:#|[a-z-]+:\n)/.exec(wf);
  assert.ok(republica, "job republica sumiu");
  assert.match(republica[1], /needs: build-deploy/);
  assert.match(republica[1], /inputs\.rapido != true/, "sem essa condição o build rápido disparado dispararia outro");
  assert.match(republica[1], /actions: write/);
  assert.match(republica[1], /gh workflow run deploy\.yml .*-f rapido=true/);
});

test("o snapshot entra por cima da main que andou, sem desistir no primeiro push recusado", () => {
  const versiona = passo("Versiona snapshot do catálogo");
  assert.match(versiona, /\+refs\/heads\/main:refs\/remotes\/origin\/main/);
  assert.match(versiona, /git merge-base --is-ancestor origin\/main HEAD/);
  assert.match(versiona, /cherry-pick "\$snap"/);
  assert.match(versiona, /cherry-pick --abort/);
});
