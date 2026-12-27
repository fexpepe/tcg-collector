// Carrega o src/shared.js num sandbox de Node (vm) com stubs de navegador, pra
// testar a lógica interna sem browser. `expose` é um trecho injetado logo antes
// do export público — use pra capturar funções do closure em window.__test.
// Ex.: loadShared("window.__test = { mergeData, createCollectionStore };")
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));

// `length` + `key(i)` existem porque a migração de cardId aposentado
// (migrateMergedCardIds, no shared.js) VARRE as chaves "tcg-" em vez de
// enumerar store por store — store novo não pode ficar de fora por esquecimento.
export function makeLocalStorage(seed = {}) {
  const store = { ...seed };
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
    get length() { return Object.keys(store).length; },
    key: (i) => Object.keys(store)[i] ?? null,
    _dump: () => ({ ...store })
  };
}

export function loadShared(expose, { localStorage, location, history, antes, publicacao } = {}) {
  let src = readFileSync(join(here, "..", "..", "src", "shared.js"), "utf8");
  src = src.replace("window.TCGShared = {", `${expose || ""}\nwindow.TCGShared = {`);

  const noop = () => {};
  // Elemento fake: qualquer propriedade lida vira função-noop; atribuições são
  // aceitas. dataset/classList/style são objetos reais (código de produção seta
  // document.documentElement.dataset.gameAccent etc.).
  const makeEl = () => new Proxy(
    { dataset: {}, style: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false } },
    { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => { t[k] = v; return true; } }
  );
  const documentStub = {
    querySelector: () => null, querySelectorAll: () => [],
    getElementById: () => null, createElement: makeEl,
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop,
    documentElement: makeEl(), body: makeEl(), head: makeEl(), title: ""
  };
  const sandbox = {
    document: documentStub,
    localStorage: localStorage || makeLocalStorage(),
    navigator: { language: "pt-BR", serviceWorker: undefined, onLine: true },
    // `location`/`history` aceitam override: o resgate do ?card= aposentado
    // (resgataCardIdAposentadoNaUrl) lê a URL e reescreve pelo replaceState.
    location: location || { pathname: "/", search: "", hash: "", origin: "http://x", hostname: "localhost", href: "http://x/" },
    history: history || { replaceState: noop },
    // fetch "offline": resolve com !ok (os caminhos de produção tratam), em vez
    // de rejeitar — rejeição de boot viraria unhandledRejection e o node:test
    // marca o ARQUIVO como falho mesmo com todos os testes passando.
    fetch: () => Promise.resolve({ ok: false, status: 599, json: async () => null, text: async () => "" }),
    setInterval: noop, clearTimeout: noop, clearInterval: noop,
    console, URL, URLSearchParams, Blob: class {}, CustomEvent: class {},
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, addListener: noop }),
    TCG_MESSAGES: { pt: {}, en: {} },
    IntersectionObserver: function () { return { observe: noop, disconnect: noop }; },
    indexedDB: { open: () => ({}) }
  };
  // setTimeout vira uma FILA: o shared.js debouncia os writes de localStorage
  // (scheduleWrite); os testes chamam sandbox.__flushTimers() pra materializar.
  const timers = [];
  sandbox.setTimeout = (fn) => { if (typeof fn === "function") timers.push(fn); return timers.length; };
  sandbox.__flushTimers = () => { while (timers.length) timers.shift()(); };

  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  // `antes` mexe nos stubs antes do shared.js rodar (ex.: matchMedia de tela
  // de toque, ou capturar os ouvintes que ele registra no document).
  if (antes) antes(sandbox);
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  if (publicacao) vm.runInContext(readFileSync(join(here, "..", "..", "src", "publicacao.js"), "utf8"), sandbox);
  return sandbox;
}

// Carrega o shared.js E o src/backup-import.js (importação de backup/CSV, que
// saiu do núcleo em 2026-09-14) no MESMO sandbox. `expose` é injetado logo antes
// do marcador `window.TCGBackupImport =`, dentro do closure do módulo — captura
// as funções puras e as de backup pelo nome, como o loadShared faz no shared.
export function loadBackupImport(expose, opts) {
  const sandbox = loadShared("", opts);
  let mod = readFileSync(join(here, "..", "..", "src", "backup-import.js"), "utf8");
  const marcador = "  window.TCGBackupImport = {";
  if (!mod.includes(marcador)) throw new Error("backup-import.js sem o marcador dos testes");
  mod = mod.replace(marcador, `${expose || ""}\n${marcador}`);
  vm.runInContext(mod, sandbox);
  return sandbox;
}

// Permite atrasar a chegada do módulo no mesmo sandbox que abriu a carta.
export function instalarLojas(sandbox, expose = "") {
  const mod = readFileSync(join(here, "..", "..", "src", "lojas.js"), "utf8");
  const marcador = "  window.TCGLojas = {";
  if (!mod.includes(marcador)) throw new Error("lojas.js sem o marcador dos testes");
  vm.runInContext(mod.replace(marcador, expose + "\n" + marcador), sandbox);
}

// Os desenhos dos gráficos da carta (src/grafico-preco.js), no mesmo contrato
// das lojas: `expose` entra antes do marcador, dentro do closure do módulo.
export function instalarGraficos(sandbox, expose = "") {
  const mod = readFileSync(join(here, "..", "..", "src", "grafico-preco.js"), "utf8");
  const marcador = "  window.TCGGraficoPreco = {";
  if (!mod.includes(marcador)) throw new Error("grafico-preco.js sem o marcador dos testes");
  vm.runInContext(mod.replace(marcador, expose + "\n" + marcador), sandbox);
}

export function loadLojas(expose, exposeShared) {
  const sandbox = loadShared(exposeShared);
  instalarLojas(sandbox, expose);
  return sandbox;
}
