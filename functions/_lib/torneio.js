// O campo `tournament: true` das cartas, pra borda (2026-12-04).
//
// A etiqueta Tournament da cápsula (src/capsula.js, torneio()) olha o nome, o
// set, a raridade e, por último, o campo `tournament: true` que a curadoria
// grava no catálogo quando nada disso diz que a carta é prêmio de torneio
// (scripts/sync-naruto-vintage.mjs, a partir do data/vintage/naruto-torneio.json).
// O D1 não tem a coluna — e acrescentar uma mudaria a impressão digital de
// TODAS as linhas (scripts/lib/d1-catalogo.mjs), regravando o catálogo
// inteiro de uma vez, bem acima da cota diária de escrita. Sem o campo, a
// Coleção, o Portfólio, os Fichários e o Explorar (que recebem as cartas de
// /api/collection) e a busca digitada (/api/search) mostravam a carta SEM a
// etiqueta que a grade do set, vinda do chunk, mostrava: foi o que o Fernando
// viu na PR忍-1-R em 04/12/2026 ("elas precisam ser consistentes onde aparece").
//
// Então a borda devolve o campo por esta lista, como já faz com os apelidos
// (apelidos-jp.js): o contrato dessas respostas é "o mesmo formato do chunk".
// É a lista INTEIRA das cartas com o campo, e não só as que a regra do set
// não pega (hoje só a PR作-19, que fica em Promotion Cards): assim a resposta
// da borda é igual ao chunk e ninguém precisa saber da regra aqui. O
// tests/torneio-consistente.test.mjs confere a lista contra os data/*/cards.js: uma
// carta marcada a mais ou a menos no catálogo quebra o teste até entrar aqui.
// Sem dependência de Node: roda na borda.
export const CARTAS_DE_TORNEIO = {
  naruto: [
    "nrt-PRN-001R", "nrt-PRN-004", "nrt-PRN-009", "nrt-PRN-014", "nrt-PRN-018",
    "nrt-PRS-005", "nrt-PRS-011", "nrt-PRS-012", "nrt-PRS-015", "nrt-PRS-016",
    "nrt-PRS-019", "nrt-PRS-021", "nrt-PRS-022", "nrt-PRS-023", "nrt-PRS-024",
    "nrt-PRS-025", "nrt-PRS-026", "nrt-PRS-027", "nrt-PRS-028", "nrt-PRS-029",
    "nrt-TR-2003-A", "nrt-TR-2003-B", "nrt-TR-2003-C", "nrt-TR-2003-D", "nrt-TR-2003-S",
    "nrt-TR-2005-A", "nrt-TR-2005-B", "nrt-TR-2005-C", "nrt-TR-2005-D", "nrt-TR-2005-S",
    "nrt-TR-2006-A", "nrt-TR-2006-B", "nrt-TR-2006-C", "nrt-TR-2006-D", "nrt-TR-2006-S"
  ]
};

const PORJOGO = new Map(Object.entries(CARTAS_DE_TORNEIO).map(([jogo, ids]) => [jogo, new Set(ids)]));

// true quando o catálogo grava `tournament: true` nesta carta.
export function eDeTorneio(game, id) {
  const ids = PORJOGO.get(game);
  return !!(ids && ids.has(id));
}
