// Conector de IA: como tirar a chave (RFC 8414). Ver functions/_lib/ia-oauth.js.
import { json, metaServidor, origem, preflight } from "../_lib/ia-oauth.js";
export const onRequestOptions = preflight;
export const onRequestGet = ({ request }) => json(metaServidor(origem(request)), 200, { "Cache-Control": "public, max-age=300" });
