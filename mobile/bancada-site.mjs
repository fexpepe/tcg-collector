// Diz qual site a bancada abre (saída no formato do GITHUB_OUTPUT):
//   - endereço pedido à mão no workflow_dispatch;
//   - PR que mexe no site: a prévia da branch no Cloudflare, depois que o deploy
//     do commit mais novo terminar (antes disso ela ainda é a do anterior);
//   - o resto: o sleevu.app. Na main, só depois que o deploy do commit terminar: em
//     26/12/2026 ele levou 12 min e a bancada reprovou o app pela versão velha do site.
import { pathToFileURL } from "node:url";

const { PEDIDO, BASE, SHA, GITHUB_EVENT_NAME, GITHUB_SHA, GITHUB_HEAD_REF, GITHUB_REPOSITORY, GH_TOKEN } = process.env;
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

// A regra do Cloudflare Pages pro endereço da prévia: minúsculas, tudo que não é
// letra ou número vira hífen, 28 caracteres, sem hífen nas pontas.
export function previaDaBranch(branch) {
  const apelido = branch.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 28).replace(/^-+|-+$/g, "");
  return `https://${apelido}.tcg-collector.pages.dev`;
}

async function api(caminho) {
  const r = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/${caminho}`, { headers: { accept: "application/vnd.github+json", ...(GH_TOKEN && { authorization: `Bearer ${GH_TOKEN}` }) } });
  if (!r.ok) throw new Error(`GitHub ${r.status} em ${caminho}`);
  return r.json();
}

// Nem todo commit gera deploy: o deploy.yml ignora push só de mobile/ ou de
// documentação. Então vale o commit mais novo da PR que gerou um. `runsDe`
// devolve os checks "build-deploy" de um commit.
export async function temPrevia(commits, runsDe, { folga = 90000, teto = 20 * 60000, passo = 15000, dorme = espera } = {}) {
  let gasto = 0;
  const pausa = async () => { if (gasto >= teto) throw new Error("o deploy não terminou em 20 min"); gasto += passo; await dorme(passo); };
  // O check do commit recém-subido pode demorar uns segundos pra aparecer.
  while (commits.length && gasto < folga && !(await runsDe(commits[0])).length) await pausa();
  for (const sha of commits) {
    let runs = await runsDe(sha);
    if (!runs.length) continue;
    while (runs.some((r) => r.status !== "completed")) { await pausa(); runs = await runsDe(sha); }
    if (runs.some((r) => r.conclusion === "success")) return true;
    throw new Error(`o deploy não passou (${sha.slice(0, 8)}): sem site pra testar`);
  }
  return false;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let endereco = "https://sleevu.app";
  const checks = async (sha) => (await api(`commits/${sha}/check-runs?check_name=build-deploy`)).check_runs;
  if (PEDIDO) {
    if (!/^https:\/\/(sleevu\.app|[a-z0-9-]+\.tcg-collector\.pages\.dev)$/.test(PEDIDO)) throw new Error("endereço fora do Sleevu");
    endereco = PEDIDO;
  } else if (SHA) {
    const commits = (await api(`compare/${BASE}...${SHA}`)).commits.map((c) => c.sha).reverse();
    if (await temPrevia(commits, checks)) endereco = previaDaBranch(GITHUB_HEAD_REF);
  } else if (GITHUB_EVENT_NAME === "push") {
    // Deploy que falhou, ou que outro push cancelou, já avisa por conta própria: testa o que está no ar.
    await temPrevia([GITHUB_SHA], checks).catch((e) => console.error(e.message));
  }
  console.log(`endereco=${endereco}`);
}
