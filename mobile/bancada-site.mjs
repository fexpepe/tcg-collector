// Diz qual site a bancada abre (saída no formato do GITHUB_OUTPUT):
//   - endereço pedido à mão no workflow_dispatch;
//   - PR: a prévia da branch no Cloudflare, depois que o deploy DESTE commit
//     terminar (antes disso ela ainda é a do commit anterior);
//   - o resto: o sleevu.app.
const { PEDIDO, SHA, GITHUB_HEAD_REF, GITHUB_REPOSITORY, GH_TOKEN } = process.env;

// A regra do Cloudflare Pages pro endereço da prévia: minúsculas, tudo que não é
// letra ou número vira hífen, 28 caracteres, sem hífen nas pontas.
export function previaDaBranch(branch) {
  const apelido = branch.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 28).replace(/^-+|-+$/g, "");
  return `https://${apelido}.tcg-collector.pages.dev`;
}

async function deployDoCommit() {
  const limite = Date.now() + 20 * 60 * 1000;
  while (Date.now() < limite) {
    const r = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/commits/${SHA}/check-runs?check_name=build-deploy`, { headers: { authorization: `Bearer ${GH_TOKEN}`, accept: "application/vnd.github+json" } });
    const runs = r.ok ? (await r.json()).check_runs : [];
    if (runs.some((c) => c.conclusion === "success")) return;
    if (runs.length && runs.every((c) => c.status === "completed")) throw new Error("o deploy da prévia não passou: sem site pra testar");
    await new Promise((ok) => setTimeout(ok, 15000));
  }
  throw new Error("o deploy da prévia não terminou em 20 min");
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  let endereco = "https://sleevu.app";
  if (PEDIDO) {
    if (!/^https:\/\/(sleevu\.app|[a-z0-9-]+\.tcg-collector\.pages\.dev)$/.test(PEDIDO)) throw new Error("endereço fora do Sleevu");
    endereco = PEDIDO;
  } else if (SHA) {
    await deployDoCommit();
    endereco = previaDaBranch(GITHUB_HEAD_REF);
  }
  console.log(`endereco=${endereco}`);
}
