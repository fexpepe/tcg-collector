// Regras da comunidade e aceite dos termos (2026-12-23). As lojas de app pedem
// que a pessoa aceite as regras ANTES de publicar, que elas digam o que não
// pode e que expliquem como denunciar. Tudo que se publica aqui exige conta,
// então o aceite mora na tela de entrar. O que se trava:
//   - o aceite existe, com link pros dois textos, e não some dentro do app;
//   - a âncora /terms#regras (vai na ficha das lojas) e os itens que elas
//     exigem, nos três idiomas;
//   - a política conta o que a denúncia guarda.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");
const M = (() => {
  const ctx = { window: {} };
  vm.createContext(ctx);
  for (const f of ["src/i18n.js", "src/i18n-docs.js"]) vm.runInContext(ler(f), ctx);
  return ctx.window.TCG_MESSAGES;
})();

test("a tela de entrar pede o aceite, com 13 anos e os dois links", () => {
  assert.match(ler("login.html"), /<p class="login-terms" data-i18n-html="login\.terms">/);
  for (const lg of ["pt", "en", "es"]) {
    const x = M[lg]["login.terms"];
    assert.match(x, /\b13\b/, lg);
    assert.match(x, /href="terms"/, lg);
    assert.match(x, /href="privacy"/, lg);
  }
  // Dentro do app o formulário e o "como funciona" somem; o aceite, não.
  for (const regra of ler("styles.css").match(/[^{}]*\{[^{}]*display: none[^{}]*\}/g) || []) {
    assert.doesNotMatch(regra.split("{")[0], /\.login-terms/);
  }
});

test("as regras têm âncora, dizem o que não pode e como denunciar", () => {
  assert.match(ler("terms.html"), /<section id="regras" data-i18n-html="terms\.s\.use">/);
  const pede = {
    pt: [/golpe/, /ofender/, /conteúdo sexual/, /crianças/, /se passar por/, /denunciar ou bloquear/, /suspender a conta/],
    en: [/scam/, /insult/, /sexual content/, /children/, /pretend to be/, /report or block/, /suspend the account/],
    es: [/estafar/, /ofender/, /contenido sexual/, /niños/, /hacerte pasar/, /denunciar o bloquear/, /suspender la cuenta/]
  };
  for (const [lg, rs] of Object.entries(pede)) {
    for (const r of rs) assert.match(M[lg]["terms.s.use"], r, lg);
    assert.match(M[lg]["terms.s.use"], /mailto:hi@sleevu\.app/, `${lg}: por onde contestar`);
  }
});

test("a política conta o que a denúncia guarda", () => {
  assert.match(ler("privacy.html"), /<section id="denuncias" data-i18n-html="privacy\.s\.reports">/);
  for (const lg of ["pt", "en", "es"]) {
    assert.match(M[lg]["privacy.s.reports"], /href="settings"/, lg);
    // "Apagar conta" mudou do menu pras Configurações e o texto tinha ficado
    // apontando pro menu: o caminho escrito tem que existir na página.
    assert.match(M[lg]["privacy.s.rights"], /href="settings#settingsDanger"/, lg);
    assert.ok(M[lg]["privacy.s.rights"].includes(M[lg]["auth.deleteData"]), `${lg}: nome do botão`);
    assert.ok(M[lg]["privacy.s.rights"].includes(M[lg]["settings.danger"]), `${lg}: nome da seção`);
  }
  assert.match(ler("settings.html"), /id="settingsDanger"[\s\S]*id="deleteAccountBtn"/);
  // Se a tabela passar a guardar mais do que isto, o texto tem que mudar junto.
  const sql = ler("supabase/migrations/20261223a_denuncias_bloqueio.sql");
  const tab = /create table if not exists public\.denuncias \(([\s\S]*?)\n\);/.exec(sql)[1];
  assert.deepEqual([...tab.matchAll(/^  (\w+)\s/gm)].map((m) => m[1]),
    ["id", "criada_em", "tipo", "alvo", "alvo_uid", "rotulo", "motivo", "detalhe", "autor_uid", "estado", "acao", "fechada_em"]);
});
