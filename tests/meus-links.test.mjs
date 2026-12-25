// "Links compartilhados" nas Configurações (src/meus-links.js, 2026-12-23): o
// único lugar onde a pessoa tira do ar um link de binder, coleção ou pasta.
// O desenho foi conferido no navegador; aqui se trava o que não pode mentir.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ler = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fonte = ler("src/meus-links.js");
const espera = () => new Promise((ok) => setTimeout(ok, 5));

// A página de mentira: a seção, um banco em memória e o clique.
async function abre({ links = [], conta = true, rede = null, aceita = true } = {}) {
  const st = { links, pedidos: [], perguntas: [], rede };
  let clique = null;
  const el = { innerHTML: "", querySelectorAll: () => [], addEventListener: (_, f) => { clique = f; } };
  const sec = { hidden: true, querySelector: () => el };
  const shared = {
    getSession: () => (conta ? { user: { id: "eu" } } : null), getLocale: () => "pt-BR",
    t: (k, v) => k + (v ? ":" + Object.values(v).join() : ""), escapeHtml: String, escapeAttribute: String,
    authedFetch: async (url, init) => {
      st.pedidos.push({ url: decodeURIComponent(url), init });
      if (st.rede) return st.rede(init);
      if (!init) return { ok: true, json: async () => st.links };
      const ids = /id=in\.\(([^)]*)\)/.exec(url)[1].split(",");
      st.links = st.links.filter((l) => !ids.includes(l.id));
      return { ok: true, json: async () => ids.map((id) => ({ id })) };
    }
  };
  vm.runInNewContext(fonte, {
    window: { TCGShared: shared, location: { hash: "" } }, document: { getElementById: () => sec },
    confirm: (m) => { st.perguntas.push(m); return aceita; }
  });
  await espera();
  // `sel` = o atributo do botão tocado.
  const toca = async (sel, id) => {
    clique({ target: { closest: (s) => (s === `[${sel}]` ? { dataset: { linkApaga: id } } : null) } });
    await espera();
  };
  return { st, el, sec, toca };
}
const dois = () => [{ id: "a", kind: "binder", title: "Um" }, { id: "b", kind: "collection", title: null, escopo: "sale" }];

test("lista só o que é da pessoa, sem os decks, e abre no endereço certo", async () => {
  const { st, el, sec } = await abre({ links: dois() });
  assert.equal(sec.hidden, false);
  assert.match(st.pedidos[0].url, /user_id=eq\.eu&kind=neq\.deck/);
  assert.match(el.innerHTML, /href="binders\?s=a"/);
  assert.match(el.innerHTML, /href="collection\?s=b"[^>]*>lnk\.venda</);
});

test("sem conta a seção não aparece e nada é pedido", async () => {
  const { st, sec } = await abre({ conta: false });
  assert.equal(sec.hidden, true);
  assert.equal(st.pedidos.length, 0);
});

test("apaga o link tocado, e só depois da confirmação", async () => {
  const nao = await abre({ links: dois(), aceita: false });
  await nao.toca("data-link-apaga", "a");
  assert.equal(nao.st.links.length, 2);
  const { st, el, toca } = await abre({ links: dois() });
  await toca("data-link-apaga", "a");
  assert.deepEqual(st.links.map((l) => l.id), ["b"]);
  assert.equal(st.pedidos[1].init.headers.Prefer, "return=representation");
  assert.doesNotMatch(el.innerHTML, /binders\?s=a/);
  assert.match(el.innerHTML, /class="den-erro" role="status" hidden/);
});

test("não apagou, não diz que apagou", async () => {
  // Sem rede, e a regra do banco que devolve zero linha apagada com 200.
  for (const rede of [() => { throw new Error("rede"); }, (init) => ({ ok: true, json: async () => (init ? [] : dois()) })]) {
    const { st, el, toca } = await abre({ links: dois() });
    st.rede = rede;
    await toca("data-link-apaga", "a");
    assert.match(el.innerHTML, /binders\?s=a/);
    assert.match(el.innerHTML, /role="status">lnk\.erroApagar/);
  }
});

test("falha ao carregar não vira \"você não tem links\"", async () => {
  const { el } = await abre({ rede: () => ({ ok: false }) });
  assert.match(el.innerHTML, /lnk\.erroLista/);
  assert.doesNotMatch(el.innerHTML, /lnk\.vazio/);
});

test("a página carrega o módulo e os textos, e o app os tem sem rede", () => {
  const html = ler("settings.html"), sw = ler("sw.js");
  for (const f of ["src/meus-links.js", "src/i18n-links.js"]) {
    assert.ok(html.includes(`src="${f}"`), f);
    assert.ok(sw.includes(`"${f}"`), `${f} no shell do service worker`);
  }
  assert.ok(html.indexOf('src="src/shared.js"') < html.indexOf('src="src/meus-links.js"'));
});
