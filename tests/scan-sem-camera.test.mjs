// Scanner quando a câmera não abre (src/scan.js, 2A do
// docs/PLANO-ROBUSTEZ-2026-12.md, 2026-12-21).
//
// A tela dizia "Toque em Usar foto", e o botão era um ícone sem texto; não
// havia como buscar pelo nome, e o motivo da falha não era medido: em 30 dias,
// 44 pessoas abriram o scanner e saíram 7 leituras.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const scanSrc = readFileSync(new URL("../src/scan.js", import.meta.url), "utf8");
const sandbox = { console, document: { querySelector: () => null, getElementById: () => null }, location: { origin: "https://sleevu.app" } };
sandbox.window = sandbox;
sandbox.TCGShared = { t: (k) => k, escapeHtml: String, escapeAttribute: String };
vm.createContext(sandbox);
vm.runInContext(scanSrc, sandbox);
const { motivoSemCamera } = sandbox.TCGScan;

test("o motivo da recusa vira uma palavra fixa pro funil", () => {
  const casos = {
    NotAllowedError: "negada", SecurityError: "negada", PermissionDeniedError: "negada",
    NotFoundError: "ausente", OverconstrainedError: "ausente",
    NotReadableError: "ocupada", AbortError: "ocupada", TypeError: "erro"
  };
  for (const [name, motivo] of Object.entries(casos)) assert.equal(motivoSemCamera({ name }), motivo, name);
  assert.equal(motivoSemCamera(null), "erro");
});

test("as saídas da tela sem câmera têm texto: foto, nome da carta e tentar de novo", () => {
  const tela = /<section class="scan-semcam"[\s\S]*?<\/section>/.exec(scanSrc)[0];
  for (const chave of ["title", "photo", "name", "retry"]) assert.match(tela, new RegExp(`scan\\.nocam\\.${chave}`), chave);
  // Sem `capture`: com ele o Android abre direto a câmera e não deixa escolher
  // uma foto que já existe.
  const foto = /<input type="file"[^>]*>/.exec(tela)[0];
  assert.doesNotMatch(foto, /capture/);
  // `hidden` tiraria o campo do teclado.
  assert.doesNotMatch(foto, /\bhidden\b/);
});

test("o scan_done leva o motivo, e quem busca pelo nome fecha a sessão antes de sair", () => {
  assert.match(scanSrc, /parteDoUso\(funil, \{[^\n]*\bcam: funil\.cam\b/);
  for (const campo of ["foto", "nome"]) assert.ok(sandbox.TCGScan.CONTAGENS.includes(campo), campo);
  assert.match(scanSrc, /funil\.nome = 1;\s*sair\(`\/explore\?q=/);
  assert.match(scanSrc, /const sair = \(url\) => \{ fechar\(\);/);
});
