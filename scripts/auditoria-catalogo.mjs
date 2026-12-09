// Auditoria de catálogo de um jogo, pela configuração de
// scripts/data/auditoria-catalogo.json (as regras estão em
// scripts/lib/auditoria-catalogo.mjs). Só lê; não precisa de rede.
//
//   node scripts/auditoria-catalogo.mjs naruto-card-game-2002            # relatório no terminal
//   node scripts/auditoria-catalogo.mjs naruto-card-game-2002 --saida x.md
//   node scripts/auditoria-catalogo.mjs naruto-card-game-2002 --json
//   node scripts/auditoria-catalogo.mjs naruto-card-game-2002 --estrito  # sai com 1 se houver erro
//   node scripts/auditoria-catalogo.mjs --lista                          # as configurações
//
// Jogo novo: uma entrada no JSON (o comentário do lib diz o que cada chave faz).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { auditaCatalogo, relatorioMarkdown, valoresDoCaminho } from "./lib/auditoria-catalogo.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const CONFIG = JSON.parse(readFileSync(new URL("./data/auditoria-catalogo.json", import.meta.url), "utf8"));
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const valor = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };

if (flag("--lista") || !args.length) {
  for (const [k, c] of Object.entries(CONFIG)) console.log(`${k}\t${c.nome || ""}`);
  process.exit(0);
}
const chave = args.find((a) => !a.startsWith("--") && a !== valor("--saida"));
const cfg = CONFIG[chave];
if (!cfg) {
  console.error(`auditoria-catalogo: "${chave}" não está em scripts/data/auditoria-catalogo.json (veja --lista)`);
  process.exit(2);
}

export function lerCartas(jogo) {
  const w = {};
  new Function("window", readFileSync(`${ROOT}data/${jogo}/cards.js`, "utf8"))(w);
  return Array.isArray(w.TCG_CARDS) ? w.TCG_CARDS : [];
}

const listaOficial = cfg.listaOficial
  ? valoresDoCaminho(JSON.parse(readFileSync(ROOT + cfg.listaOficial.arquivo, "utf8")), cfg.listaOficial.caminho).map(String)
  : null;
const r = auditaCatalogo(lerCartas(cfg.jogo), cfg, { listaOficial });
const saida = flag("--json") ? JSON.stringify(r, null, 1) + "\n" : relatorioMarkdown(cfg.nome || chave, r);
if (valor("--saida")) {
  writeFileSync(valor("--saida"), saida, "utf8");
  console.log(`auditoria-catalogo: ${chave} — ${r.cartas} cartas, ${r.erros} erro(s), ${r.avisos} aviso(s) → ${valor("--saida")}`);
} else process.stdout.write(saida);
if (flag("--estrito") && r.erros) process.exit(1);
