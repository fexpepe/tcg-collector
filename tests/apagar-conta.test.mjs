// Apagar a conta (2026-12-23). As lojas de app exigem uma página na web que
// apague a conta sem precisar do app, e que ela diga a verdade sobre o que sai.
// O que se trava:
//   - toda tabela com dono morre com a conta (a community_prices sobrevivia);
//   - a página cita o app, o e-mail e os três blocos exigidos, nos três idiomas;
//   - o botão usa o fluxo das Configurações e não apaga sem confirmação.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");
const MIG = "supabase/migrations";
const sql = ler(`${MIG}/20261223c_apagar_conta.sql`);

test("toda tabela com dono é apagada junto com a conta", () => {
  // Sem os comentários: o "Desfazer" do cabeçalho tem uma versão menor da função.
  const codigo = sql.replace(/^--.*$/gm, "");
  const corpo = /function public\.delete_account\(\)([\s\S]*?)end \$\$;/.exec(codigo)[1];
  const vinculos = /foreach tab in array array\[([^\]]+)\]/.exec(codigo)[1].match(/\w+/g);
  for (const t of ["community_prices", "public_profiles", "profiles", "push_subs", "shares", "collections"]) {
    assert.match(corpo, new RegExp(`delete from ${t} where user_id = eu;`), t);
    assert.ok(vinculos.includes(t), `${t} sem vínculo`);
  }
  assert.match(corpo, /delete from auth\.users where id = eu;\s*$/, "o usuário sai por último");
  // Tabela NOVA com user_id: ou nasce com o vínculo, ou entra na lista acima.
  for (const f of readdirSync(join(raiz, MIG)).filter((n) => n.endsWith(".sql"))) {
    for (const [, nome, colunas] of ler(`${MIG}/${f}`).matchAll(/create table (?:if not exists )?(?:public\.)?(\w+)\s*\(([\s\S]*?)\n\s*\);/g)) {
      const dono = colunas.split("\n").find((l) => /^\s*user_id\s+uuid/.test(l));
      if (dono && !vinculos.includes(nome)) assert.match(dono, /references auth\.users \(id\) on delete cascade/, `${f}: ${nome} sobrevive à conta`);
    }
  }
});

test("a função só vale pra quem está com a conta aberta", () => {
  assert.match(sql, /if eu is null then raise exception/);
  assert.match(sql, /revoke all on function public\.delete_account\(\) from public, anon;/);
  assert.match(sql, /grant execute on function public\.delete_account\(\) to authenticated;/);
  assert.doesNotMatch(sql, /\$'/, "o SQL Editor do Supabase quebra em cifrão colado em aspas");
});

test("a página diz o que as lojas pedem, nos três idiomas", () => {
  const html = ler("delete-account.html");
  for (const k of ["del.s.intro", "del.s.other", "del.s.what", "del.s.keeps"]) assert.ok(html.includes(`data-i18n-html="${k}"`), k);
  assert.match(html, /rel="canonical" href="https:\/\/sleevu\.app\/delete-account"/);
  const ctx = { window: {} };
  vm.createContext(ctx);
  for (const f of ["src/i18n.js", "src/i18n-docs.js"]) vm.runInContext(ler(f), ctx);
  for (const lg of ["pt", "en", "es"]) {
    const m = ctx.window.TCG_MESSAGES[lg];
    assert.match(m["del.heading"], /Sleevu/, lg);
    assert.match(m["del.s.other"], /mailto:hi@sleevu\.app/, lg);
    assert.match(m["del.s.other"], /settings#settingsDanger/, lg);
    // Os mesmos prazos da política: 13 meses de estatística, 30 dias de cópia.
    for (const prazo of [/\b13\b/, /\b30\b/]) {
      assert.match(m["del.s.keeps"], prazo, `${lg}: por quanto tempo fica o que fica`);
      assert.match(m["privacy.s.retention"], prazo, `${lg}: a política mudou de prazo, a página também muda`);
    }
    assert.match(m["privacy.s.rights"], /href="delete-account"/, `${lg}: a política leva até aqui`);
  }
});

// A página de verdade, com um TCGShared de mentira.
function monta({ sessao, apaga }) {
  const guardado = new Map();
  let clique;
  const caixa = { innerHTML: "", addEventListener: (_, f) => { clique = f; } };
  const estado = { sessao, chamadas: 0 };
  const loja = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: (k) => guardado.delete(k) };
  const window = {
    location: { href: "" },
    TCGShared: {
      t: (k, v) => k + (v ? " " + Object.values(v).join(" ") : ""),
      escapeHtml: (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"),
      getSession: () => estado.sessao,
      deleteAccountFlow: async () => { estado.chamadas++; apaga(estado); }
    }
  };
  const roda = () => vm.runInNewContext(ler("src/delete-account.js"), { window, document: { getElementById: () => caixa }, sessionStorage: loja, localStorage: loja });
  roda();
  const toca = (attr) => clique({ target: { closest: (s) => (s === `[${attr}]` ? { disabled: false } : null) } });
  return { caixa, estado, guardado, window, roda, toca };
}
const CONTA = { user: { email: "a<b@x.com" } };

test("sem conta: leva a entrar e volta pra cá", async () => {
  const p = monta({ sessao: null, apaga() {} });
  assert.match(p.caixa.innerHTML, /data-entrar/);
  assert.doesNotMatch(p.caixa.innerHTML, /data-apagar/);
  await p.toca("data-entrar");
  assert.equal(p.guardado.get("tcg-login-return"), "/delete-account");
  assert.equal(p.window.location.href, "login");
});

test("com conta: apaga pelo fluxo de sempre e avisa ao voltar", async () => {
  const p = monta({ sessao: CONTA, apaga: (e) => { e.sessao = null; } });
  assert.match(p.caixa.innerHTML, /a&lt;b@x\.com/, "e-mail escapado");
  assert.equal(p.estado.chamadas, 0, "abrir a página não apaga nada");
  await p.toca("data-apagar");
  assert.equal(p.estado.chamadas, 1);
  p.roda();
  assert.match(p.caixa.innerHTML, /del\.done/);
});

test("desistiu ou falhou: o botão volta e ninguém lê que foi apagada", async () => {
  const p = monta({ sessao: CONTA, apaga() {} });
  await p.toca("data-apagar");
  assert.match(p.caixa.innerHTML, /data-apagar/);
  p.estado.sessao = null;
  p.roda();
  assert.doesNotMatch(p.caixa.innerHTML, /del\.done/);
});
