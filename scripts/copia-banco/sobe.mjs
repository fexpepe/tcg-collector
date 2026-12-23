// Sobe a cópia trancada do banco pro bucket privado do R2 e baixa de volta pra
// conferir byte a byte. Uso: node scripts/copia-banco/sobe.mjs <arquivo>
//
// O nome leva a hora: o bucket tem trava contra troca e exclusão (docs/COPIA-
// BANCO.md), então gravar por cima seria recusado. Quem apaga o que envelheceu
// é a regra de validade do bucket, não este script: a chave da rotina não
// precisa saber apagar.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { clienteR2 } from "../lib/r2.mjs";

const MARCA = "age-encryption.org/v1";

export function chaveDaCopia(quando) {
  return `diario/${quando.toISOString().slice(0, 16).replace(":", "")}Z.tar.gz.age`;
}

// Última barreira: dado aberto não sai desta máquina, nem por engano no comando.
export function estaTrancado(corpo) {
  return corpo.subarray(0, MARCA.length).toString("latin1") === MARCA;
}

export async function sobe(corpo, r2, quando = new Date()) {
  if (!estaTrancado(corpo)) throw new Error("O arquivo não está trancado: nada foi enviado.");
  const chave = chaveDaCopia(quando);
  const ida = await r2.put(chave, corpo, { cacheControl: "private, no-store" });
  if (!ida.ok) throw new Error(`O R2 recusou a cópia (HTTP ${ida.status}).`);
  const volta = await r2.get(chave);
  if (!volta.ok) throw new Error(`A cópia subiu, mas não deu pra baixar de volta (HTTP ${volta.status}).`);
  const sha = (b) => createHash("sha256").update(b).digest("hex");
  if (sha(Buffer.from(await volta.arrayBuffer())) !== sha(corpo)) {
    throw new Error("A cópia no R2 não é igual à que foi enviada.");
  }
  return chave;
}

if (process.argv[1] && process.argv[1].endsWith("sobe.mjs")) {
  const r2 = clienteR2();
  if (!r2) { console.error("::error::Faltam as credenciais do R2."); process.exit(1); }
  try {
    console.log(`No R2, conferida byte a byte: ${await sobe(readFileSync(process.argv[2]), r2)}`);
  } catch (e) {
    console.error(`::error::${e.message}`);
    process.exit(1);
  }
}
