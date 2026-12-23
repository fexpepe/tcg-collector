// Cópia de segurança do banco (docs/COPIA-BANCO.md). O caminho de verdade
// (copiar, trancar, restaurar) é ensaiado no Actions, com Postgres; aqui ficam
// as regras que não podem cair numa edição distraída: o repositório é público,
// então cópia em artifact ou dado no log seria vazamento.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chaveDaCopia, estaTrancado, sobe } from "../scripts/copia-banco/sobe.mjs";

const le = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const semComentario = (t) => t.replace(/^\s*(#|--).*$/gm, "");
const fluxo = le(".github/workflows/copia-banco.yml");
const copia = le("scripts/copia-banco/copia.sh");
const papel = le("supabase/migrations/20261223b_papel_copia.sql");

const trancado = Buffer.from("age-encryption.org/v1\n-> X25519 abc\n");
function r2Falso({ recusa = false, estraga = false } = {}) {
  const guardado = new Map();
  return {
    guardado,
    put: async (k, c, o) => { if (recusa) return { ok: false, status: 403 }; guardado.set(k, { c, o }); return { ok: true, status: 200 }; },
    get: async (k) => ({ ok: true, status: 200, arrayBuffer: async () => (estraga ? Buffer.from("x") : guardado.get(k).c) })
  };
}

test("sobe só arquivo trancado, com nome por hora e sem cache público", async () => {
  const r2 = r2Falso();
  const quando = new Date("2026-12-24T07:20:31Z");
  assert.equal(await sobe(trancado, r2, quando), "diario/2026-12-24T0720Z.tar.gz.age");
  assert.equal(r2.guardado.get(chaveDaCopia(quando)).o.cacheControl, "private, no-store");
  assert.equal(estaTrancado(Buffer.from("PGDMP")), false);
  const outro = r2Falso();
  await assert.rejects(sobe(Buffer.from("PGDMP dado aberto"), outro, quando), /não está trancado/);
  assert.equal(outro.guardado.size, 0);
});

test("R2 que recusa ou devolve diferente vira erro, não cópia silenciosa", async () => {
  await assert.rejects(sobe(trancado, r2Falso({ recusa: true })), /HTTP 403/);
  await assert.rejects(sobe(trancado, r2Falso({ estraga: true })), /não é igual/);
});

test("a cópia nunca vira artifact nem cache do Actions (o repositório é público)", () => {
  assert.doesNotMatch(semComentario(fluxo), /upload-artifact|actions\/cache/);
  assert.match(fluxo, /R2_BUCKET: sleevu-copias/);
  assert.doesNotMatch(semComentario(fluxo), /sleevu-img/);
});

test("o ensaio da PR não recebe secret nenhum", () => {
  const ensaio = fluxo.slice(fluxo.indexOf("\n  ensaio:"));
  assert.ok(ensaio.length > 100);
  assert.doesNotMatch(ensaio, /secrets\./);
  const producao = fluxo.slice(fluxo.indexOf("\n  copia:"), fluxo.indexOf("\n  ensaio:"));
  assert.match(producao, /if: github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'/);
});

test("medição bruta e IP ficam fora, na cópia e na conferência", () => {
  assert.match(copia, /--exclude-table-data=public\.events/);
  assert.match(copia, /--exclude-table-data=public\.rate_limits/);
  assert.match(le("scripts/copia-banco/contagem.sql"), /not in \('events', 'rate_limits'\)/);
  assert.doesNotMatch(semComentario(copia), /auth\.(sessions|refresh_tokens|one_time_tokens)/);
});

test("o script da cópia não imprime dado: sem modo falante e com o erro filtrado", () => {
  const corpo = semComentario(copia);
  assert.doesNotMatch(corpo, /set -[a-z]*x|pg_dump[^\n]*(--verbose| -v )|cat "\$ERRO"/);
  assert.match(corpo, /context:\|detail:/);
  // A senha vai pelo ambiente, nunca na linha de comando do contêiner.
  assert.doesNotMatch(corpo, /-e PGPASSWORD="?\$/);
  assert.match(corpo, /trap termina EXIT/);
});

test("o papel da cópia só recebe leitura, e a senha não está no repositório", () => {
  const sql = semComentario(papel);
  for (const g of sql.match(/^(grant|alter default privileges)[^;]*;/gm)) {
    assert.match(g, /\b(usage on schema (public|copia) |(grant )?select on |execute on function copia\.contas\(\) )/, g);
    assert.doesNotMatch(g, /insert|update|delete|all privileges/, g);
  }
  assert.match(sql, /default_transaction_read_only = on/);
  assert.match(sql, /password %L', v_senha/);
  assert.doesNotMatch(sql, /password '/);
  // Código de login pendente abre a conta de alguém: não entra na cópia.
  for (const c of ["confirmation_token", "recovery_token", "email_change_token_new", "email_change_token_current", "reauthentication_token"]) {
    assert.match(sql, new RegExp(`'${c}', ''`));
  }
  assert.match(sql, /revoke all on function copia\.contas\(\) from public, anon, authenticated/);
});

test("a restauração tira o padrão aberto do projeto novo antes de criar as tabelas", () => {
  const r = le("scripts/copia-banco/restaura.sh");
  const tira = r.indexOf("alter default privileges in schema public revoke all on tables from anon, authenticated");
  assert.ok(tira > 0 && tira < r.indexOf('carrega -L "$LISTA"'));
});

test("a política de privacidade fala das cópias nos três idiomas, com o mesmo prazo", () => {
  const docs = le("src/i18n-docs.js");
  const guarda = docs.match(/"privacy\.s\.retention": .*/g);
  assert.equal(guarda.length, 3);
  for (const t of guarda) assert.match(t, /<strong>30 (dias|days|días)<\/strong>/);
  assert.match(le("docs/COPIA-BANCO.md"), /apagar objetos com \*\*28 dias\*\*/);
});
