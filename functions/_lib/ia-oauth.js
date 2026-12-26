// Conector de IA: o login (OAuth 2.1 com PKCE), a parte que não precisa de
// banco (docs/CONECTOR-IA.md). Quem é o cliente, pra onde a chave pode ir e os
// dois documentos que a IA lê pra saber como entrar.
//
// Quem aprova é a pessoa, na tela /connect-ai. O nome que a IA dá a si mesma é
// só um texto que qualquer um escreve; o que não dá pra falsificar é o ENDEREÇO
// pra onde a chave vai, e é ele que a tela mostra.

export const ESCOPO = "collection:read folders:write";
// Com a coleção e o custo junto. A IA pode pedir os quatro; quem decide é a
// pessoa, na tela, e a resposta diz o que ela deu (RFC 6749, 3.3). O do custo
// vale pra ver e pra anotar: a chavinha é uma só.
export const ESCOPOS = `${ESCOPO} collection:write costs:write`;
export const escopoDado = (par) => [ESCOPO, par.colecao && "collection:write", par.custo && "costs:write"].filter(Boolean).join(" ");

// Endereços das IAs conhecidas: a tela mostra o nome de verdade, sem alerta.
// Conferidos em 23/12/2026 na documentação de cada uma (a do Grok não publica
// o caminho; o domínio é dele).
const CONHECIDOS = {
  "claude.ai": "Claude", "claude.com": "Claude",
  "chatgpt.com": "ChatGPT", "chat.openai.com": "ChatGPT",
  "grok.com": "Grok", "vscode.dev": "VS Code"
};
// Programa instalado que abre por endereço próprio. Lista fechada: um esquema
// qualquer aqui seria "javascript:" na barra de endereço de quem aprova.
const PROGRAMAS = { "cursor:": "Cursor", "vscode:": "VS Code", "vscode-insiders:": "VS Code", "windsurf:": "Windsurf" };
const LOCAIS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate",
  "Access-Control-Max-Age": "86400"
};

// Resposta de Function não herda o _headers do site: os de segurança vão aqui.
export function json(corpo, status = 200, extra = {}) {
  return new Response(corpo === null ? null : JSON.stringify(corpo), {
    status,
    headers: {
      ...(corpo === null ? {} : { "Content-Type": "application/json" }),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
      ...cors, ...extra
    }
  });
}
export const preflight = () => json(null, 204);

export const origem = (request) => new URL(request.url).origin;
export const recurso = (o) => `${o}/mcp`;

// RFC 9728: "a chave deste endereço se tira ali".
export const metaRecurso = (o) => ({
  resource: recurso(o),
  authorization_servers: [o],
  scopes_supported: ESCOPOS.split(" "),
  bearer_methods_supported: ["header"],
  resource_name: "Sleevu",
  resource_documentation: `${o}/connect-ai`
});

// RFC 8414: "é assim que se tira".
export const metaServidor = (o) => ({
  issuer: o,
  authorization_endpoint: `${o}/connect-ai`,
  token_endpoint: `${o}/oauth/token`,
  registration_endpoint: `${o}/oauth/register`,
  revocation_endpoint: `${o}/oauth/revoke`,
  response_types_supported: ["code"],
  response_modes_supported: ["query"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  revocation_endpoint_auth_methods_supported: ["none"],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
  scopes_supported: ESCOPOS.split(" "),
  service_documentation: `${o}/connect-ai`
});

// Pra onde a chave pode voltar: https, o próprio computador, ou um programa da
// lista. Null = não pode.
export function destinoDe(volta) {
  let u;
  try { u = new URL(String(volta)); } catch (e) { return null; }
  if (String(volta).length > 1000 || u.hash || u.username || u.password) return null;
  if (u.protocol === "https:") return { destino: u.host, conhecido: CONHECIDOS[u.host] || null, local: false };
  if (u.protocol === "http:" && LOCAIS.has(u.hostname)) return { destino: u.hostname, conhecido: null, local: true };
  if (PROGRAMAS[u.protocol]) return { destino: u.protocol.slice(0, -1), conhecido: PROGRAMAS[u.protocol], local: true };
  return null;
}

// O endereço pedido está entre os que o cliente registrou? Igual, letra por
// letra. No próprio computador a porta muda a cada vez (RFC 8252, 7.3).
export function voltaRegistrada(volta, registradas) {
  if (registradas.includes(volta)) return true;
  const semPorta = (x) => {
    try {
      const u = new URL(x);
      return u.protocol === "http:" && LOCAIS.has(u.hostname) ? `${u.hostname}${u.pathname}${u.search}` : null;
    } catch (e) { return null; }
  };
  const alvo = semPorta(volta);
  return alvo !== null && registradas.some((r) => semPorta(r) === alvo);
}

// Os documentos publicados pelas IAs mais usadas, copiados em 23/12/2026. É a
// reserva de quando a borda não consegue ler o original: o chatgpt.com devolve
// a barreira contra robôs (403) a pedido que sai da Cloudflare, e sem isto o
// ChatGPT não entraria. O original, quando abre, vale mais que a cópia.
const PUBLICADOS = {
  "https://chatgpt.com/oauth/client.json": { nome: "ChatGPT", voltas: ["https://chatgpt.com/connector_platform_oauth_redirect"] },
  "https://claude.ai/oauth/mcp-oauth-client-metadata": { nome: "Claude", voltas: ["https://claude.ai/api/mcp/auth_callback"] },
  "https://claude.ai/oauth/claude-code-client-metadata": { nome: "Claude Code", voltas: ["http://localhost/callback", "http://127.0.0.1/callback"] }
};

const nomeLimpo = (n) => String(n || "").replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 80);
const voltasBoas = (v) => (Array.isArray(v) && v.length >= 1 && v.length <= 10 && v.every((x) => typeof x === "string" && destinoDe(x)) ? v : null);

// Cliente registrado na hora (RFC 7591). O próprio client_id carrega o que ele
// disse: não há tabela pra encher de lixo, e falsificar um não rende nada, já
// que registrar é aberto a todos. O que protege é a tela e o PKCE.
const PREFIXO = "slv1.";
const paraB64 = (t) => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64 = (t) => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

export function registra(pedido) {
  const voltas = voltasBoas(pedido && pedido.redirect_uris);
  if (!voltas) return { error: "invalid_redirect_uri", error_description: "redirect_uris must be https, loopback http, or a supported app scheme" };
  const nome = nomeLimpo(pedido.client_name) || "MCP client";
  const id = PREFIXO + paraB64(JSON.stringify({ n: nome, r: voltas }));
  if (id.length > 3500) return { error: "invalid_client_metadata", error_description: "metadata too large" };
  return {
    client_id: id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: nome,
    redirect_uris: voltas,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope: ESCOPOS
  };
}

// { nome, voltas } do cliente, ou null. Dois jeitos de se apresentar: o
// client_id daqui de cima, ou o endereço de um documento publicado por ele
// (Client ID Metadata Document, o jeito atual do Claude e do ChatGPT).
export async function cliente(id, host) {
  id = String(id || "");
  if (id.startsWith(PREFIXO) && id.length <= 3500) {
    try {
      const d = JSON.parse(deB64(id.slice(PREFIXO.length)));
      const voltas = voltasBoas(d.r);
      return voltas ? { nome: nomeLimpo(d.n) || "MCP client", voltas } : null;
    } catch (e) { return null; }
  }
  const u = enderecoDeDocumento(id, host);
  if (!u) return null;
  const copia = Object.hasOwn(PUBLICADOS, id) ? PUBLICADOS[id] : null;
  try {
    const r = await fetch(u.href, {
      headers: { Accept: "application/json" }, redirect: "manual",
      signal: AbortSignal.timeout(5000), cf: { cacheTtl: 300, cacheEverything: true }
    });
    if (r.status !== 200) return copia;
    const d = JSON.parse(await comTeto(r, 16384));
    const voltas = voltasBoas(d.redirect_uris);
    // Tem que dizer que é ele mesmo: senão qualquer JSON com redirect_uris em
    // qualquer site viraria uma identidade.
    if (!voltas || d.client_id !== id) return null;
    return { nome: nomeLimpo(d.client_name) || u.host, voltas };
  } catch (e) { return copia; }
}

// A borda vai buscar um endereço que veio de fora: só https, na porta padrão,
// num domínio de verdade (nada de IP, nome interno ou o próprio site).
export function enderecoDeDocumento(id, host) {
  let u;
  try { u = new URL(id); } catch (e) { return null; }
  const h = u.hostname;
  if (u.protocol !== "https:" || u.port || u.username || u.password || u.hash || u.pathname === "/" || id.length > 1000) return null;
  if (u.href !== id || h === host || h.startsWith("[") || /^[\d.]+$/.test(h) || !h.includes(".")) return null;
  if (/\.(local|localhost|internal|test|invalid|example|arpa|onion)$/.test(h)) return null;
  return u;
}

export async function comTeto(resposta, max) {
  if (!resposta.body) return "";
  const leitor = resposta.body.getReader(), partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await leitor.cancel(); throw new Error("grande"); }
    partes.push(value);
  }
  const tudo = new Uint8Array(total);
  let i = 0;
  for (const p of partes) { tudo.set(p, i); i += p.byteLength; }
  return new TextDecoder().decode(tudo);
}
