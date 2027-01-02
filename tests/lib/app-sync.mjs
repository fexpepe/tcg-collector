// Bancada do sync: o src/shared.js INTEIRO num sandbox, com um Supabase falso
// no fetch. Saiu do sync-pendencia.test.mjs em 2026-12-21, quando os casos
// passaram a precisar de DOIS aparelhos na mesma conta e de DUAS abas no mesmo
// aparelho:
//  - `nuvem`: passe a de um app pro outro e os dois falam com a mesma conta;
//  - `store`: passe o de um app pro outro e os dois são abas do mesmo
//    navegador (ligaAbas entrega o evento `storage` entre elas).
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";


const raiz = join(dirname(fileURLToPath(import.meta.url)), "../..");
const FONTE = readFileSync(join(raiz, "src/shared.js"), "utf8");
const TROCA = readFileSync(join(raiz, "src/troca-de-conta.js"), "utf8");
const SEM_ESPACO = existsSync(join(raiz, "src/sem-espaco.js")) ? readFileSync(join(raiz, "src/sem-espaco.js"), "utf8") : "";
export const PENDENCIA = "tcg-sync-pendente-v1";
export const SESSAO = "tcg-supabase-session-v1";
export const UID = "u-teste";

export function montaApp({ seed = {}, hash = "", pullOk = true, linhas = [], pushOk = true, tokenStatus = 200, marcas401 = 0, cota = Infinity, cotaTotal = Infinity, store: storeDeFora = null, nuvem: nuvemDeFora = null, uid = UID, perfil = undefined } = {}) {
  const noop = () => {};
  const makeEl = (extra = {}) => new Proxy(
    Object.assign({ dataset: {}, style: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, children: [], childNodes: [], options: [], attributes: [] }, extra),
    {
      get: (t, k) => {
        if (k in t) return t[k];
        if (typeof k !== "string") return undefined;
        if (/^(textContent|innerHTML|innerText|value|id|className|tagName|href|src|type|name|placeholder|title)$/.test(k)) return "";
        if (/^(querySelectorAll|getElementsByTagName|getElementsByClassName|getClientRects)$/.test(k)) return () => [];
        // querySelector de elemento CRIADO devolve outro falso: o initAuth monta
        // o menu da conta e os dropdowns por innerHTML e liga ouvintes nos filhos.
        if (k === "querySelector") return () => makeEl();
        if (/^(closest|getAttribute)$/.test(k)) return () => null;
        if (k === "getBoundingClientRect") return () => ({ top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 });
        if (/^(appendChild|insertBefore|prepend|append|replaceWith|cloneNode)$/.test(k)) return (x) => x || makeEl();
        if (k === "hasAttribute") return () => false;
        return noop;
      },
      set: (t, k, v) => { t[k] = v; return true; }
    }
  );
  const attrs = new Map();
  const html = makeEl({ setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null), hasAttribute: (k) => attrs.has(k), removeAttribute: (k) => attrs.delete(k), lang: "pt-BR" });
  const nav = makeEl({ dataset: { activePage: "detail" } });
  const acoes = makeEl();
  // O que a página pendura embaixo do cabeçalho (as faixas de aviso).
  const faixas = [];
  const cabecalho = makeEl({ insertAdjacentElement: (_, el) => { faixas.push(el); el.remove = () => { faixas.splice(faixas.indexOf(el), 1); }; } });
  // O "juntar as cartas?" (src/troca-de-conta.js) roda de verdade; `responde`
  // aperta um dos dois botões. rede.semScript = o arquivo não baixou.
  const perguntas = [];
  // A janela do "Sair" (TCGSair, no mesmo arquivo) também roda de verdade;
  // `naSaida("tenta" | "sai" | "fica")` toca num botão dela.
  const saidas = [];
  const naSaida = (acao) => saidas[saidas.length - 1].ouve.click({ target: { closest: () => ({ dataset: { sair: acao } }) } });
  // A escolha do @ (src/escolha-do-arroba.js) só conta quantas vezes abriu.
  // `perfil`: a linha da conta em `profiles` (null = conta sem perfil; sem o
  // parâmetro, a leitura falha, que é a rede fora no meio do login).
  const arroba = { abriu: 0 };
  const publicados = [];
  const pedidos = []; // quantas vezes o src/sem-espaco.js foi pedido
  const injeta = (el) => {
    // O aparelho cheio (src/sem-espaco.js) também roda de verdade.
    if (/sem-espaco/.test(el.src || "")) {
      pedidos.push(el.src);
      if (rede.semScript === "pendurado") return el; // nem chega, nem falha
      if (rede.semScript) { el.onerror(); return el; }
      vm.runInContext(SEM_ESPACO, sandbox, { filename: "sem-espaco.js" });
      el.onload();
      return el;
    }
    if (/migra-mbc/.test(el.src || "")) {
      vm.runInContext(readFileSync(join(raiz, "src/migra-mbc.js"), "utf8"), sandbox, { filename: "migra-mbc.js" });
      el.onload();
      return el;
    }
    if (/escolha-do-arroba/.test(el.src || "")) {
      sandbox.TCGEscolheArroba = async () => { arroba.abriu++; };
      el.onload();
      return el;
    }
    if (!/troca-de-conta/.test(el.src || "")) return el;
    if (rede.semScript === true) { el.onerror(); return el; }
    vm.runInContext(TROCA, sandbox, { filename: "troca-de-conta.js" });
    el.onload();
    return el;
  };
  const responde = (junta) => perguntas.shift().ouve.click({ target: { closest: () => ({ dataset: { junta: junta ? "1" : "0" } }) } });
  const store = storeDeFora || { ...seed };
  // Rede que o teste liga e desliga no meio do caminho: `cai` derruba tudo,
  // `aoPedir` roda a cada pedido (é onde o outro aparelho mexe na linha).
  const rede = { cai: false, pushOk, aoPedir: null, recusa: marcas401 };
  // `cota`: quantos caracteres cabem por chave de coleção (simula o iPhone no teto).
  // `cotaTotal`: quantos caracteres cabem no armazenamento inteiro, nome + valor
  // de cada chave, como o navegador conta. rede.cotaTotal muda no meio do caminho.
  rede.cotaTotal = cotaTotal;
  const ocupado = (fora) => Object.keys(store).reduce((n, k) => (k === fora ? n : n + k.length + store[k].length), 0);
  const ls = new Proxy({
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { if (rede.cotaTotal !== Infinity && ocupado(k) + k.length + String(v).length > rede.cotaTotal) throw new Error("QuotaExceededError"); if (/-collection-v3$/.test(k) && String(v).length > cota) throw new Error("QuotaExceededError"); store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
    clear: () => { for (const k of Object.keys(store)) delete store[k]; }, get length() { return Object.keys(store).length; }, key: (i) => Object.keys(store)[i] ?? null
  }, { // Object.keys(localStorage) lista as chaves guardadas, como no navegador
    ownKeys: () => Object.keys(store),
    getOwnPropertyDescriptor: (alvo, k) => (k in store ? { value: store[k], enumerable: true, configurable: true } : Reflect.getOwnPropertyDescriptor(alvo, k))
  });
  const ouvintes = {};
  const ouve = (tipo, fn) => { (ouvintes[tipo] = ouvintes[tipo] || []).push(fn); };
  const pushes = [];
  const reloads = [];
  const intervalos = [];
  const gets = []; // URLs dos GET em /collections (o pull leve pede as versões e só depois os dados)
  const tokens = []; // pedidos de renovação do token
  // Linhas da conta: { game, data, updated_at }. O GET responde como o PostgREST:
  // select=game,updated_at traz as versões; game=in.(…) restringe as linhas.
  const nuvem = nuvemDeFora || linhas.map((l) => ({ updated_at: "2026-10-08T10:00:00.000+00:00", ...l }));
  const resposta = (ok, corpo, status = ok ? 200 : 503) => Promise.resolve({ ok, status, json: async () => corpo, text: async () => JSON.stringify(corpo) });
  const fetch = async (url, init = {}) => {
    const u = String(url);
    if (rede.cai) throw new TypeError("Failed to fetch");
    if (rede.aoPedir) await rede.aoPedir(u, init);
    if (u.includes("/rest/v1/profiles") && perfil !== undefined) return resposta(true, perfil ? [perfil] : []);
    if (u.includes("/rest/v1/public_profiles")) { publicados.push(init.method); return resposta(true, null); }
    if (u.includes("/auth/v1/user")) return resposta(true, { id: uid, email: "a@b.c" });
    if (u.includes("/auth/v1/token")) {
      tokens.push(u);
      return tokenStatus === 200 ? resposta(true, { access_token: "t2", refresh_token: "r2", user: { id: uid, email: "a@b.c" } }) : resposta(false, { error: "x" }, tokenStatus);
    }
    if (u.includes("/rest/v1/collections") && (init.method || "GET") === "GET") {
      gets.push(u);
      if (!pullOk) return resposta(false, { message: "fora" });
      if (u.includes("select=game,updated_at")) {
        if (rede.recusa > 0) { rede.recusa--; return resposta(false, { message: "JWT expired" }, 401); }
        return resposta(true, nuvem.map((l) => ({ game: l.game, updated_at: l.updated_at })));
      }
      const m = /game=in\.\(([^)]*)\)/.exec(u);
      const quais = m ? m[1].split(",") : null;
      return resposta(true, nuvem.filter((l) => !quais || quais.includes(l.game)).map((l) => ({ game: l.game, data: l.data })));
    }
    // Escrita. Como no PostgREST: POST com merge-duplicates troca a linha, com
    // ignore-duplicates só cria a que não existe, e PATCH só mexe na linha que
    // casa com os filtros. return=representation devolve o que foi gravado.
    if (u.includes("/rest/v1/collections") && (init.method === "POST" || init.method === "PATCH")) {
      let corpo = JSON.parse(init.body);
      const prefer = (init.headers && init.headers.Prefer) || "";
      const q = new URL(u).searchParams;
      if (init.method === "PATCH") corpo = { game: q.get("game").replace("eq.", ""), ...corpo };
      pushes.push({ corpo, keepalive: !!init.keepalive, metodo: init.method });
      if (!rede.pushOk) return resposta(false, null);
      const gravadas = [];
      [].concat(corpo).forEach((l) => {
        const i = nuvem.findIndex((x) => x.game === l.game);
        const linha = { game: l.game, data: l.data, updated_at: l.updated_at.replace("Z", "+00:00") };
        if (init.method === "PATCH") {
          const ts = i < 0 ? NaN : Date.parse(nuvem[i].updated_at);
          const passa = q.getAll("updated_at").every((f) => (f.startsWith("gte.") ? ts >= Date.parse(f.slice(4)) : f.startsWith("lt.") ? ts < Date.parse(f.slice(3)) : false));
          if (i < 0 || !passa) return;
          nuvem[i] = linha;
        } else if (i >= 0) {
          if (prefer.includes("ignore-duplicates")) return;
          nuvem[i] = linha;
        } else nuvem.push(linha);
        gravadas.push({ game: linha.game });
      });
      return resposta(true, prefer.includes("return=representation") ? gravadas : null);
    }
    return resposta(false, null, 599);
  };
  const sandbox = {
    document: {
      querySelector: (sel) => (sel === ".app-header" ? cabecalho : /page-nav/.test(sel) ? nav : /header-actions/.test(sel) ? acoes : null), querySelectorAll: () => [],
      getElementById: () => null, createElement: () => { const ouve = {}; return makeEl({ ouve, addEventListener: (tipo, fn) => { ouve[tipo] = fn; } }); }, createTextNode: () => makeEl(), createDocumentFragment: () => makeEl(),
      addEventListener: ouve, removeEventListener: noop, dispatchEvent: noop,
      documentElement: html, body: makeEl({ appendChild: (el) => { if (el.id === "trocaContaModal") perguntas.push(el); if (el.id === "sairModal") saidas.push(el); return el; } }), head: makeEl({ appendChild: injeta }), title: "", cookie: "", referrer: "", visibilityState: "visible", readyState: "loading",
      scripts: [], currentScript: null
    },
    localStorage: ls, sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    navigator: { language: "pt-BR", languages: ["pt-BR"], serviceWorker: undefined, onLine: true, userAgent: "Mozilla/5.0 (Linux; Android 14)" },
    location: { pathname: "/collection", search: "", hash, origin: "http://localhost", hostname: "localhost", host: "localhost", protocol: "http:", href: "http://localhost/collection" + hash, replace: noop, reload: () => reloads.push(1) },
    history: { replaceState: noop, pushState: noop, state: null },
    fetch,
    setInterval: (fn) => { intervalos.push(fn); return intervalos.length; }, clearTimeout: noop, clearInterval: noop, setTimeout: noop, requestIdleCallback: noop, requestAnimationFrame: noop,
    console: { ...console, warn: noop, log: noop, info: noop }, URL, URLSearchParams, Blob: class {}, CustomEvent: class {},
    MessageChannel: class { constructor() { this.port1 = {}; this.port2 = {}; } },
    addEventListener: ouve, removeEventListener: noop, dispatchEvent: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, addListener: noop }),
    TCG_MESSAGES: { pt: {} },
    SLEEVU: { game: "hub", dataDir: "", manifest: true, catalogReady: Promise.resolve(), games: {}, line: "", urlDoJogo: () => "/games/pokemon", urlDoSet: () => "/games/pokemon" },
    IntersectionObserver: function () { return { observe: noop, disconnect: noop }; },
    ResizeObserver: function () { return { observe: noop, disconnect: noop }; },
    MutationObserver: function () { return { observe: noop, disconnect: noop }; },
    indexedDB: { open: () => ({}) }, performance: { now: () => 0, getEntriesByType: () => [] },
    screen: { width: 390, height: 844 }, innerWidth: 390, innerHeight: 844, devicePixelRatio: 3,
    alert: noop
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const fonte = FONTE.replace("window.TCGShared = {", "window.__t = { GAME_SLUGS, createCollectionStore, createIdStore, createSoldStore, createCostsStore, createListStore, createManualItemsStore, createPriceStore, flushWrites, snapshotKeys, authSignOut, mergeData, marcaSuja, getSyncStatus, get comKeepalive() { return comKeepalive; }, forceSync };\nwindow.TCGShared = {");
  vm.runInContext(fonte, sandbox, { filename: "shared.js" });
  const espera = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r)); };
  const dispara = (tipo, evento = {}) => (ouvintes[tipo] || []).forEach((fn) => fn({ type: tipo, ...evento }));
  const pendencia = () => { const p = ls.getItem(PENDENCIA); return p ? JSON.parse(p) : null; };
  // Roda outro arquivo do site na mesma página (a loja de Vendas, as cartas do www).
  const roda = (codigo, nome) => vm.runInContext(codigo, sandbox, { filename: nome });
  return { roda, arroba, publicados, pedidos, rede, faixas, perguntas, responde, saidas, naSaida, sandbox, t: sandbox.__t, ls, pushes, gets, tokens, nuvem, store, reloads, intervalos, espera, dispara, pendencia };
}

export const comSessao = (extra = {}, uid = UID) => ({
  [SESSAO]: JSON.stringify({ access_token: "t1", refresh_token: "r1", user: { id: uid, email: "a@b.c" }, ts: Date.now() }),
  "tcg-collector-profile-v1": JSON.stringify({ handle: "teste" }),
  ...extra
});

// Duas abas do mesmo navegador: o que uma grava dispara `storage` na OUTRA,
// como o navegador faz (nunca na própria aba).
export function ligaAbas(a, b) {
  [[a, b], [b, a]].forEach(([de, para]) => {
    const grava = de.ls.setItem, tira = de.ls.removeItem;
    de.ls.setItem = (k, v) => { const antes = de.ls.getItem(k); grava(k, v); if (antes !== String(v)) para.dispara("storage", { key: k }); };
    de.ls.removeItem = (k) => { const antes = de.ls.getItem(k); tira(k); if (antes !== null) para.dispara("storage", { key: k }); };
  });
}
