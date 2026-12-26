// Conector de IA: a conversa da borda com o banco (docs/CONECTOR-IA.md).
//
// A borda não tem poder nenhum aqui. Ela chama as funções ia_* como visitante,
// com a chave pública do site, e quem abre a porta é a chave da pessoa, que vai
// no argumento. O que cada chave pode fazer está nas migrações
// 20261223d, 20261223e e 20261225b.
import { SUPABASE_URL, SUPABASE_KEY } from "../users/_perfil.js";

// Banco fora, lento, ou migração ainda não aplicada.
export class Indisponivel extends Error {}

const ESPERA_MS = 8000;

export async function rpc(nome, argumentos) {
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${nome}`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(argumentos),
      signal: AbortSignal.timeout(ESPERA_MS)
    });
    if (r.ok) return r.status === 204 ? null : await r.json();
  } catch (e) { throw new Indisponivel(nome); }
  // O texto do erro do banco não sai daqui: só o código, pro log da Cloudflare.
  console.error("conector-ia", nome, r.status);
  throw new Indisponivel(nome);
}
