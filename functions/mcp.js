// POST /mcp: o endereço que a pessoa cola na IA dela (docs/CONECTOR-IA.md).
//
// MCP por HTTP (Streamable HTTP), sem sessão e sem biblioteca: cada pedido é
// um JSON-RPC que entra e um que sai. Fala as duas gerações do protocolo: a de
// 2026-07-28, em que todo pedido diz a versão no `_meta` e nos cabeçalhos, e a
// anterior, que abre com `initialize`. Especificação conferida em 23/12/2026
// em modelcontextprotocol.io.
//
// Nada responde sem a chave, nem a lista de ferramentas: é o 401 daqui que faz
// a IA abrir a tela de permissão.
import { comTeto, ESCOPOS, json, origem, preflight } from "./_lib/ia-oauth.js";
import { Indisponivel, rpc } from "./_lib/ia-banco.js";
import { ChaveMorta, executa, existe, INSTRUCOES, lista, Recusa } from "./_lib/ia-ferramentas.js";

const NOVA = "2026-07-28";
const ANTIGAS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const META = "io.modelcontextprotocol/";
const QUEM = { name: "sleevu", title: "Sleevu", version: "1.1.0" };
const CAPACIDADES = { tools: {} };
const CORPO_MAX = 262144; // 500 cartas por pedido dão uns 60 KB

const erroRpc = (id, code, message, status, data, extra) =>
  json({ jsonrpc: "2.0", id: id === undefined ? null : id, error: { code, message, ...(data ? { data } : {}) } }, status, extra);

function semChave(o, tinha) {
  return erroRpc(null, -32001, "Sign in to Sleevu to use this connector.", 401, null, {
    "WWW-Authenticate": `Bearer resource_metadata="${o}/.well-known/oauth-protected-resource/mcp", scope="${ESCOPOS}"${tinha ? ', error="invalid_token"' : ""}`
  });
}
const foraDoAr = (id) => erroRpc(id, -32603, "The Sleevu connector is not available right now. Try again in a few minutes.", 503, null, { "Retry-After": "60" });

// Página de navegador pedindo por JavaScript. A chave vai no Authorization e
// não em cookie, então outro site não usa a de ninguém; ainda assim a regra do
// protocolo é conferir, e daqui só passa https ou o próprio computador.
function origemBoa(request) {
  const o = request.headers.get("Origin");
  if (!o) return true;
  try {
    const u = new URL(o);
    return u.protocol === "https:" || (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname));
  } catch (e) { return false; }
}

export const onRequestOptions = preflight;

// Quem abre o endereço no navegador quer saber o que é isso.
export function onRequestGet({ request }) {
  if ((request.headers.get("Accept") || "").includes("text/html")) return Response.redirect(`${origem(request)}/connect-ai`, 302);
  return naoServe();
}
export const onRequestDelete = () => naoServe();
const naoServe = () => json({ error: "method_not_allowed" }, 405, { Allow: "POST, OPTIONS" });

export async function onRequestPost({ request, env }) {
  const o = origem(request);
  if (!origemBoa(request)) return erroRpc(null, -32600, "Origin not allowed", 403);
  const auto = request.headers.get("Authorization") || "";
  const chave = (/^Bearer +(slv_a_[0-9a-f]{64})$/i.exec(auto) || [])[1];
  if (!chave) return semChave(o, !!auto);

  let m;
  try { m = JSON.parse(await comTeto(request, CORPO_MAX)); } catch (e) {
    return e.message === "grande" ? erroRpc(null, -32600, "Request too large", 413) : erroRpc(null, -32700, "Parse error", 400);
  }
  if (!m || typeof m !== "object" || Array.isArray(m) || m.jsonrpc !== "2.0") return erroRpc(null, -32600, "Send one JSON-RPC 2.0 message", 400);
  if (typeof m.method !== "string") return "result" in m || "error" in m ? json(null, 202) : erroRpc(m.id, -32600, "Missing method", 400);
  if (m.id === undefined) return json(null, 202); // notificação: nada a responder
  const p = m.params && typeof m.params === "object" ? m.params : {};

  // Qual geração? A nova diz a versão em cada pedido.
  const noCorpo = p._meta && p._meta[`${META}protocolVersion`], noCabecalho = request.headers.get("MCP-Protocol-Version");
  const versao = noCorpo || noCabecalho;
  const nova = !!noCorpo || versao === NOVA;
  const aceitas = [NOVA, ...ANTIGAS];
  if (m.method !== "initialize" && versao && !(nova ? versao === NOVA : ANTIGAS.includes(versao))) {
    return erroRpc(m.id, -32022, "Unsupported protocol version", 400, { supported: aceitas, requested: String(versao).slice(0, 40) });
  }
  if (nova && m.method !== "initialize") {
    const difere = [["MCP-Protocol-Version", noCorpo], ["Mcp-Method", m.method], ...(m.method === "tools/call" ? [["Mcp-Name", p.name]] : [])]
      .find(([h, v]) => request.headers.get(h) !== v);
    if (difere) return erroRpc(m.id, -32020, `Header ${difere[0]} is missing or does not match the request body`, 400);
  }
  const responde = (r) => json({ jsonrpc: "2.0", id: m.id, result: nova && m.method !== "initialize" ? { resultType: "complete", ...r, _meta: { [`${META}serverInfo`]: QUEM } } : r });

  try {
    if (m.method === "tools/call") {
      if (!existe(p.name)) return erroRpc(m.id, -32602, `Unknown tool: ${String(p.name).slice(0, 80)}`, 200);
      return responde(await chama({ env, chave, origem: o }, p));
    }
    // O resto não vai ao banco por conta própria, mas só responde a quem entrou.
    const c = await rpc("ia_confere", { p_chave: chave });
    if (c.erro === "chave") throw new ChaveMorta();
    if (c.erro) return erroRpc(m.id, -32000, "Too many requests. Wait a minute.", 429, null, { "Retry-After": "60" });
    switch (m.method) {
      case "initialize":
        return responde({ protocolVersion: ANTIGAS.includes(p.protocolVersion) ? p.protocolVersion : ANTIGAS[0], capabilities: CAPACIDADES, serverInfo: QUEM, instructions: INSTRUCOES });
      case "server/discover":
        return responde({ supportedVersions: aceitas, capabilities: CAPACIDADES, instructions: INSTRUCOES, ttlMs: 3600000, cacheScope: "public" });
      case "ping": return responde({});
      case "tools/list": return responde({ tools: lista(), ...(nova ? { ttlMs: 300000, cacheScope: "public" } : {}) });
      default: return erroRpc(m.id, -32601, "Method not found", nova ? 404 : 200);
    }
  } catch (e) {
    if (e instanceof ChaveMorta) return semChave(o, true);
    if (e instanceof Indisponivel) return foraDoAr(m.id);
    console.error("conector-ia", m.method, e && e.message);
    return erroRpc(m.id, -32603, "Internal error", 500);
  }
}

// Falha de uma ferramenta volta como resultado com isError, e não como erro do
// protocolo: assim a IA lê o motivo e conserta, em vez de só parar.
async function chama(ctx, p) {
  const falha = (texto) => ({ content: [{ type: "text", text: texto }], isError: true });
  try {
    const r = await executa(ctx, p.name, p.arguments);
    return { content: [{ type: "text", text: JSON.stringify(r) }], structuredContent: r };
  } catch (e) {
    if (e instanceof ChaveMorta) throw e;
    if (e instanceof Recusa) return falha(e.message);
    if (e instanceof Indisponivel) return falha("Sleevu did not answer in time. If this was a change, call recent_changes before repeating it: it may have been saved.");
    console.error("conector-ia", p.name, e && e.message);
    return falha("Something went wrong on Sleevu's side. Nothing else was done; try again in a moment.");
  }
}
