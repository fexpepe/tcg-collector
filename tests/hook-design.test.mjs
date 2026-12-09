// Hook do detector de design (impeccable), religado em 2026-12-09.
//
// O hook roda depois de cada Edit/Write em arquivo de interface e no fim do
// turno. Arquivo maior que `hook.limits.maxFileBytes` ele pula CALADO (o log
// diz "skipped: too-large" e a sessão não vê nada). O limite padrão do motor
// deixava o styles.css de fora (902 KB em 2026-12-09), justamente o arquivo em
// que mais se mexe, então o limite subiu para 2 MB. Este teste reprova se o
// styles.css passar do limite ou se a ligação do hook sumir do settings.json.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(readFileSync(join(raiz, ".impeccable/config.json"), "utf8"));
const settings = JSON.parse(readFileSync(join(raiz, ".claude/settings.json"), "utf8"));

test("o hook está ligado e lê o styles.css inteiro", () => {
  assert.equal(config.hook?.enabled, true, "hook.enabled no .impeccable/config.json");
  const limite = config.hook?.limits?.maxFileBytes || 0;
  const tamanho = statSync(join(raiz, "styles.css")).size;
  assert.ok(tamanho < limite, `styles.css tem ${tamanho} B e o hook só lê até ${limite} B: suba hook.limits.maxFileBytes`);
});

test("o .claude/settings.json chama o hook na edição e no fim do turno", () => {
  for (const evento of ["PostToolUse", "Stop"]) {
    const comandos = (settings.hooks?.[evento] || []).flatMap((h) => h.hooks || []).map((h) => h.command || "");
    assert.ok(comandos.some((c) => /skills\/impeccable\/scripts\/impeccable" hook$/.test(c)), `hook do impeccable no ${evento}`);
  }
});

test("a telemetria do impeccable segue desligada", () => {
  assert.equal(config.telemetry, false);
});
