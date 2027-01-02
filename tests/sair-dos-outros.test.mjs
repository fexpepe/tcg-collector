// "Sair" vale só para o aparelho em que a pessoa está, e as Configurações tiram a
// conta dos outros (2027-01-01).
//
// O defeito: sem dizer o alcance, o Supabase derruba TODAS as sessões. Sair no
// computador tirava o celular da conta em até uma hora, e com a chave do celular novo
// (src/app-casca.js) tiraria também a chave dele.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { aparelho, linha, sai } from "./lib/conta.mjs";

const ler = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("Sair pede ao Supabase só a sessão deste aparelho", async () => {
  const app = await aparelho([linha("base1-1")]);
  const pedidos = [];
  app.rede.aoPedir = (u) => { if (u.includes("/auth/v1/logout")) pedidos.push(u.split("/auth/v1/")[1]); };
  await sai(app);
  assert.deepEqual(pedidos, ["logout?scope=local"]);
});

// O settings.js de verdade, numa página que só tem a linha dos outros aparelhos.
async function configuracoes({ logado = true, chaves = [], status = {}, assinatura, semPush } = {}) {
  const no = (extra) => ({ hidden: true, disabled: false, textContent: "", className: "", addEventListener(_, f) { this.clique = f; }, ...extra });
  const botao = no(), recado = no(), outros = no({ querySelector: (s) => (s === "button" ? botao : recado) });
  const pedidos = [], rotulos = [], guardado = { "sleevu-app-chave": JSON.stringify({ conta: "u1", id: "k2" }), outra: "fica" };
  const resposta = (s, corpo) => ({ ok: s < 400, status: s, json: async () => corpo });
  const TCGShared = new Proxy({
    t: (k) => k,
    getSession: () => (logado ? { user: { id: "u1" } } : null),
    async authedFetch(rota, { method }) {
      const r = rota.replace(/^\/(auth|rest)\/v1\//, "");
      pedidos.push(`${method} ${r}`); rotulos.push([botao.disabled, recado.textContent, "sleevu-app-chave" in guardado]);
      const s = status[r.split("?")[0]] ?? status[r];
      if (s === "cai") throw new Error("sem rede");
      return resposta(s || 200, r === "passkeys" ? chaves.map((id) => ({ id })) : null);
    }
  }, { get: (o, k) => (k in o ? o[k] : () => ({})) });
  const registro = semPush ? {} : { pushManager: { getSubscription: async () => assinatura && { endpoint: assinatura } } };
  runInNewContext(ler("src/settings.js"), {
    window: { TCGShared, location: { search: "" }, addEventListener() {} }, URLSearchParams, setTimeout, clearTimeout, encodeURIComponent, JSON, console,
    navigator: { serviceWorker: { getRegistration: async () => registro } },
    localStorage: { getItem: (k) => guardado[k] ?? null, setItem() {}, removeItem(k) { delete guardado[k]; } },
    document: { getElementById: (id) => ({ settingsRoot: no(), outrosAparelhos: outros })[id] || null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} }
  });
  return { outros, botao, recado, pedidos, rotulos, guardado, async clica() { await botao.clique(); return recado.textContent; } };
}

test("sair dos outros: a linha só existe com conta", async () => {
  assert.equal((await configuracoes({ logado: false })).outros.hidden, true);
  assert.equal((await configuracoes()).outros.hidden, false);
});

// Nenhuma é poupada: a anotada neste aparelho pode não estar mais nele, e sim na cópia
// que foi para outro. Sem a anotação, o app cria outra para este na tela seguinte.
test("sair dos outros: todas as chaves saem antes das sessões, e o app refaz a deste", async () => {
  const c = await configuracoes({ chaves: ["k1", "k2", "k3"], assinatura: "https://push.exemplo/a?b=1" });
  assert.equal(await c.clica(), "settings.othersDone");
  assert.deepEqual(c.pedidos, [
    "GET passkeys", "DELETE passkeys/k1", "DELETE passkeys/k2", "DELETE passkeys/k3", "POST logout?scope=others",
    `DELETE push_subs?endpoint=neq.${encodeURIComponent("https://push.exemplo/a?b=1")}`
  ]);
  assert.equal(c.recado.className, "setting-field-status is-good");
  assert.ok(c.rotulos.every(([preso, texto]) => preso && texto === "sair.titulo"), "botão preso e 'Saindo…' enquanto pede");
  // Antes da primeira chave: se a rede cair no meio, o app não fica com uma morta por 90 dias.
  assert.deepEqual(c.rotulos.map(([, , anotada]) => anotada), [true, false, false, false, false, false]);
  assert.deepEqual(c.guardado, { outra: "fica" });
  assert.equal(c.botao.disabled, false);
});

test("sair dos outros: no site, e com as chaves desligadas no Supabase, funciona igual", async () => {
  const c = await configuracoes({ status: { passkeys: 404 }, semPush: true });
  assert.equal(await c.clica(), "settings.othersDone");
  assert.deepEqual(c.pedidos, ["GET passkeys", "POST logout?scope=others", "DELETE push_subs?endpoint=neq."]);
});

test("sair dos outros: a chave que já tinha saído por outro lado não vira erro", async () => {
  const c = await configuracoes({ chaves: ["k1", "k2"], status: { "passkeys/k1": 404 } });
  assert.equal(await c.clica(), "settings.othersDone");
  assert.ok(c.pedidos.includes("DELETE passkeys/k2") && c.pedidos.includes("POST logout?scope=others"));
});

// Dizer "pronto" com uma chave de pé seria pior que não ter o botão.
test("sair dos outros: se algo não saiu, diz que não deu", async () => {
  for (const status of [{ passkeys: 500 }, { passkeys: "cai" }, { "passkeys/k1": 500 }, { logout: 500 }, { logout: "cai" }]) {
    const c = await configuracoes({ chaves: ["k1"], status });
    assert.equal(await c.clica(), "settings.othersFail", JSON.stringify(status));
    assert.equal(c.recado.className, "setting-field-status is-bad");
    assert.equal(c.botao.disabled, false, "dá para tentar de novo");
  }
  const c = await configuracoes({ status: { push_subs: "cai" } });
  assert.equal(await c.clica(), "settings.othersDone", "o aviso de preço não muda o resultado");
});
