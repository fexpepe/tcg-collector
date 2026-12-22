// `node --import` deste arquivo antes do deploy-d1.mjs: o wrangler vira um
// SQLite local (D1_FALSO) e a API da Cloudflare, uma resposta pronta. Cada
// pedido vai pro D1_FALSO_LOG. D1_FALSO_FALHA escolhe o que quebra: lista,
// meta, meta-uma-vez ou grava. A espera de 30 s da segunda chance vira zero.
import child from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { appendFileSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const falha = process.env.D1_FALSO_FALHA;
const anota = (t) => appendFileSync(process.env.D1_FALSO_LOG, `${t}\n`);
let metas = 0;

function comando(sql) {
  const db = new DatabaseSync(process.env.D1_FALSO);
  try {
    // Um resultado por statement, como o wrangler --json. Os do script não têm
    // ";" dentro de texto.
    return JSON.stringify(sql.split(";").map((s) => s.trim()).filter(Boolean).map((s) => {
      const st = db.prepare(s);
      const results = /^select/i.test(s) ? st.all() : (st.run(), []);
      return { results, success: true, meta: { rows_read: results.length, rows_written: 0 } };
    }));
  } finally { db.close(); }
}

child.execFileSync = (_npx, args) => {
  const [, , , acao] = args; // --yes wrangler@3 d1 <ação>
  if (acao === "list") {
    anota("d1 list");
    if (falha === "lista") throw new Error("Authentication error [code: 10000]");
    return JSON.stringify([{ name: "sleevu-api", uuid: "u" }]);
  }
  const arq = args.indexOf("--file"), cmd = args.indexOf("--command");
  if (cmd > 0) {
    const sql = args[cmd + 1];
    anota(sql.slice(0, 40));
    if (sql === "SELECT k, v FROM meta" && (falha === "meta" || (falha === "meta-uma-vez" && !metas++))) throw new Error("D1_ERROR: network connection lost");
    return comando(sql);
  }
  anota("arquivo");
  if (falha === "grava") throw new Error("D1_ERROR: internal error");
  const db = new DatabaseSync(process.env.D1_FALSO);
  try { db.exec(readFileSync(args[arq + 1].replace(/^\/([A-Za-z]:)/, "$1"), "utf8")); } finally { db.close(); }
  return "🚣 Executed (10 rows read, 20 rows written)";
};
syncBuiltinESMExports();

globalThis.fetch = async (_url, opt) => { anota((opt && opt.method) || "GET"); return Response.json({ success: true }); };
const espera = globalThis.setTimeout;
globalThis.setTimeout = (f, _ms, ...a) => espera(f, 0, ...a);
