// O que os testes de entrar, sair e trocar de conta usam em cima do montaApp.
import { montaApp, comSessao } from "./app-sync.mjs";

export const LOGIN = "#access_token=t9&refresh_token=r9&type=magiclink";
export const COLECAO = "tcg-collector-pokemon-collection-v3";
export const META = "tcg-collector-pokemon-collection-meta-v1";
export const carta = (...ids) => Object.fromEntries(ids.map((id) => [id, { Normal: { NM: 1 } }]));
export const meta = (...ids) => ({ mod: Object.fromEntries(ids.map((id) => [id, 1000])), del: {} });
export const linha = (...ids) => ({ game: "pokemon", updated_at: "2026-10-08T10:00:00.000+00:00", data: { collection: carta(...ids), collectionMeta: meta(...ids) } });
export const dadosNaNuvem = (nuvem, game = "pokemon") => (nuvem.find((l) => l.game === game) || { data: {} }).data;
export const cartasNaNuvem = (app, game) => Object.keys(dadosNaNuvem(app.nuvem, game).collection || {}).sort();
export const cartasNoAparelho = (app) => Object.keys(JSON.parse(app.store[COLECAO] || "{}")).sort();
export const guardadas = (app) => Object.keys(app.store).filter((k) => k.startsWith("tcg-aparte-"));
export const dono = (app) => (JSON.parse(app.store["tcg-sync-visto-v1"] || "null") || {}).u;
export const adiciona = (app, id, n = 1) => { app.t.createCollectionStore("pokemon").add(id, "Normal", "NM", n); app.t.flushWrites(); };
export const passaTempo = () => new Promise((r) => setTimeout(r, 3));

export async function abre(opcoes) { const app = montaApp(opcoes); await app.espera(); return app; }
// Aparelho com a conta em dia, já na segunda página.
export async function aparelho(nuvem) {
  const primeiro = await abre({ seed: comSessao(), nuvem });
  const app = await abre({ store: primeiro.store, nuvem });
  await passaTempo();
  return app;
}
// Toca em "Sair" sem esperar: com pergunta aberta, a promessa não resolve.
export async function sai(app) { app.t.authSignOut(); await app.espera(); }

// Segura a resposta dos pedidos que casam, até `solta()`.
export function prende(app, casa) {
  const presos = [], antes = app.rede.aoPedir;
  app.rede.aoPedir = async (u, i) => {
    if (antes) await antes(u, i);
    if (casa(u, i || {})) await new Promise((r) => presos.push(r));
  };
  presos.solta = async () => { presos.splice(0).forEach((r) => r()); await app.espera(); };
  return presos;
}
// Guarda os prazos do setTimeout, pra o teste vencer o que quiser.
export function relogio(app) {
  const timers = [];
  app.sandbox.setTimeout = (fn, ms, ...a) => { timers.push({ ms, roda: () => fn(...a) }); return timers.length; };
  return async (ms) => { timers.filter((x) => x.ms === ms && !x.foi).forEach((x) => { x.foi = true; x.roda(); }); await app.espera(); };
}
