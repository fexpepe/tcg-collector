// Conector de IA: de quem é a chave do /mcp (RFC 9728). A IA procura aqui e em
// /.well-known/oauth-protected-resource/mcp; os dois dizem o mesmo.
import { json, metaRecurso, origem, preflight } from "../../_lib/ia-oauth.js";
export const onRequestOptions = preflight;
export const onRequestGet = ({ request }) => json(metaRecurso(origem(request)), 200, { "Cache-Control": "public, max-age=300" });
