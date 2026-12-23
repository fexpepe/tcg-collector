// Traz as fotos reais do celular pro banco de teste do scanner (Fase 1 do
// docs/PLANO-SCANNER-2.md). A tela /scanner-fotos gera um ZIP; isto o abre,
// confere cada foto e diz quanto falta.
//
//   node scripts/scanner-fotos.mjs <arquivo.zip> [outro.zip …]
//   node scripts/scanner-fotos.mjs                 (só o placar do que já tem)
//   node scripts/scanner-fotos.mjs --destino <pasta> …
//
// Fica em data/.cache/scan-fotos/ (fora do git: são fotos da casa do dono), com
// o banco.json ao lado: uma linha por foto e a carta certa de cada uma. Rodar
// duas vezes o mesmo ZIP, ou o "novas" e depois o "todas", não duplica nada — a
// chave é o nome do arquivo.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32 } from "node:zlib";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ALVO = ["pokemon", "magic", "onepiece", "lorcana", "gundam", "swu"];
const ALVO_CARTAS = 10, ALVO_FOTOS = 60;
// Só o formato que a tela escreve. Recusar o resto é o que impede um ZIP
// trocado de gravar fora da pasta ("../").
const NOME = /^[a-z0-9_-]+\/[a-z0-9_-]+\.jpg$/;

// Lê o ZIP sem compressão que a tela gera. ZIP recomprimido (o Windows faz isso
// ao "extrair e compactar de novo") para com o motivo, em vez de sair lixo.
export function abreZip(buf) {
  let fim = buf.length - 22;
  while (fim >= 0 && buf.readUInt32LE(fim) !== 0x06054b50) fim--;
  if (fim < 0) throw new Error("não é um ZIP, ou o download ficou pela metade");
  const total = buf.readUInt16LE(fim + 10);
  let p = buf.readUInt32LE(fim + 16);
  const arquivos = new Map();
  for (let i = 0; i < total; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("ZIP corrompido");
    const metodo = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), tam = buf.readUInt32LE(p + 20);
    const nNome = buf.readUInt16LE(p + 28), nExtra = buf.readUInt16LE(p + 30), nObs = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nome = buf.toString("utf8", p + 46, p + 46 + nNome);
    p += 46 + nNome + nExtra + nObs;
    if (metodo !== 0) throw new Error(`${nome}: ZIP recomprimido; use o que a tela baixou`);
    const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const dado = buf.subarray(ini, ini + tam);
    if (dado.length !== tam || crc32(dado) !== crc) throw new Error(`${nome}: arquivo corrompido`);
    arquivos.set(nome, dado);
  }
  return arquivos;
}

// Junta o ZIP ao banco. Devolve { novas, repetidas }.
export function importa(buf, destino) {
  const arquivos = abreZip(buf);
  if (!arquivos.has("fotos.json")) throw new Error("sem fotos.json: este ZIP não é da tela de fotos do scanner");
  const man = JSON.parse(arquivos.get("fotos.json").toString("utf8"));
  if (man.versao !== 1) throw new Error(`versão ${man.versao} do ZIP é desconhecida`);
  // Confere TUDO antes de gravar a primeira: um ZIP ruim não deixa meio banco.
  man.fotos.forEach((f) => {
    if (!NOME.test(f.arquivo)) throw new Error(`nome de arquivo inesperado: ${f.arquivo}`);
    if (!arquivos.has(f.arquivo)) throw new Error(`${f.arquivo}: está no fotos.json e não no ZIP`);
    if (!f.carta || !f.carta.id || !f.carta.game) throw new Error(`${f.arquivo}: sem a carta certa`);
  });
  const banco = leBanco(destino);
  const tem = new Set(banco.map((f) => f.arquivo));
  let novas = 0;
  man.fotos.forEach((f) => {
    if (tem.has(f.arquivo)) return;
    const alvo = join(destino, f.arquivo);
    mkdirSync(dirname(alvo), { recursive: true });
    writeFileSync(alvo, arquivos.get(f.arquivo));
    banco.push(Object.assign({ aparelho: man.aparelho }, f));
    tem.add(f.arquivo);
    novas++;
  });
  if (novas) writeFileSync(join(destino, "banco.json"), JSON.stringify(banco, null, 1) + "\n");
  return { novas, repetidas: man.fotos.length - novas };
}
export function leBanco(destino) {
  const f = join(destino, "banco.json");
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : [];
}

export function placar(banco) {
  const jogos = [...new Set([...ALVO, ...banco.map((f) => f.carta.game)])];
  const linhas = jogos.map((g) => {
    const fs = banco.filter((f) => f.carta.game === g);
    return { game: g, alvo: ALVO.includes(g), cartas: new Set(fs.map((f) => f.carta.id)).size, fotos: fs.length };
  });
  const porSituacao = {};
  banco.forEach((f) => { porSituacao[f.situacao] = (porSituacao[f.situacao] || 0) + 1; });
  return { total: banco.length, linhas, porSituacao, pronto: banco.length >= ALVO_FOTOS };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const k = args.indexOf("--destino");
  const destino = k >= 0 ? args.splice(k, 2)[1] : join(raiz, "data", ".cache", "scan-fotos");
  let falhou = false;
  for (const zip of args) {
    try {
      const r = importa(readFileSync(zip), destino);
      console.log(`${zip}: ${r.novas} foto(s) nova(s)${r.repetidas ? `, ${r.repetidas} que já estavam aqui` : ""}`);
    } catch (e) { falhou = true; console.error(`${zip}: ${e.message}`); }
  }
  const p = placar(leBanco(destino));
  console.log(`\n${p.total} foto(s) em ${destino}`);
  p.linhas.forEach((l) => console.log(`  ${l.game.padEnd(12)} ${String(l.cartas).padStart(3)}${l.alvo ? ` de ${ALVO_CARTAS}` : "      "} cartas  ${String(l.fotos).padStart(4)} fotos`));
  if (p.total) console.log(`  ${Object.entries(p.porSituacao).map(([s, n]) => `${s} ${n}`).join(" · ")}`);
  console.log(p.pronto ? "Já dá pra medir." : `Faltam ${ALVO_FOTOS - p.total} foto(s) pra medir.`);
  process.exitCode = falhou ? 1 : 0;
}
