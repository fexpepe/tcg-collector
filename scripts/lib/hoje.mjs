// Regras da página "Hoje no Sleevu" (/home), sem disco nem rede: quem lê os
// arquivos é o scripts/build-hoje.mjs. Separadas pra ter teste (tests/hoje.test.mjs).

// ── Mercado ─────────────────────────────────────────────────────────────────
// A variação crua do dia não serve de manchete. Medido em 28/12/2026: ~39 mil
// cartas "mudaram de preço", e o topo da lista era carta japonesa de US$ 9 que
// "subiu 800%" (um anúncio só, sem venda nenhuma). O corte:
//  - preço de hoje a partir de US$ 20: abaixo disso, centavos viram manchete;
//  - entre 4% e 50% no dia: menos é oscilação, e metade ou mais num dia é
//    anúncio único que entrou ou saiu, não o mercado;
//  - a semana concorda com o dia (mesmo sentido, sem ter dobrado): o que subiu
//    hoje pra voltar ao preço de anteontem não é alta;
//  - carta numerada de série fica de fora: cada cópia é um preço.
export const CORTE = { preco: 20, min: 4, max: 50, semana: 100 };
const NUMERADA = /serial(ized| numbered)/i;

// `dia` e `semana` são os price-deltas do sync-price-history ({ id: pct }) e
// `precos`, o pricing do jogo ({ id: { u, uf, b, e } }). Só entra quem tem preço
// em dólar como referência: com `b` (mediana BR), a variação é da mediana.
export function passamNoCorte({ dia, semana, precos }, corte = CORTE) {
  const out = [];
  for (const [id, pct] of Object.entries(dia || {})) {
    const p = precos && precos[id];
    if (!p || (p.b && p.b.md > 0) || !(p.u >= corte.preco)) continue;
    const a = Math.abs(pct);
    const s = (semana || {})[id];
    if (a < corte.min || a >= corte.max) continue;
    if (!s || Math.sign(s) !== Math.sign(pct) || Math.abs(s) > corte.semana) continue;
    out.push({ id, pct, v: p.u });
  }
  return out.sort((x, y) => Math.abs(y.pct) - Math.abs(x.pct) || y.v - x.v || (x.id < y.id ? -1 : 1));
}
export const ehNumerada = (carta) => NUMERADA.test((carta && carta.name) || "");

// ── Sets ────────────────────────────────────────────────────────────────────
// O calendário inteiro mora em /lancamentos. Aqui, pacote de torneio, de loja e
// de juiz fica de fora: a fonte data como lançamento, mas não é set que se
// espera nem que se coleciona.
const PACOTE = /\b(promos?|promotion(al)?|judge|prize|magicfest|wizards play network|pre-?release|release event|event pack|gift box|bundles?)\b/i;
export const ehPacote = (nome) => PACOTE.test(nome || "");

const semVersao = (nome) => String(nome || "").replace(/\s*[([].*$/, "").trim().toLowerCase();

// As três cartas do leque: as mais caras com imagem, sem repetir a mesma carta
// em três versões. Set que ainda não saiu quase não tem preço: aí vale a ordem
// da lista, que é a de revelação.
export function cartasDoLeque(cartas, precos, n = 3) {
  const vistas = new Set();
  const valor = (c) => { const p = (precos || {})[c.id]; return p ? p.u || p.uf || p.e || 0 : 0; };
  return (cartas || []).filter((c) => c && c.image)
    .map((c, i) => ({ c, i, v: valor(c) }))
    .sort((a, b) => b.v - a.v || a.i - b.i)
    .filter(({ c }) => { const k = semVersao(c.name) || c.id; if (vistas.has(k)) return false; vistas.add(k); return true; })
    .slice(0, n)
    .map(({ c }) => ({ id: c.id, n: c.name || "", img: c.image }));
}

// Do calendário inteiro pro que a página usa: todos os próximos e, dos que já
// saíram, os dois mais novos de cada jogo com corpo de set.
export function setsDaPagina(sets, hoje, { minimo = 50, porJogo = 2 } = {}) {
  const limpos = (sets || []).filter((s) => s && s.d && !ehPacote(s.n));
  const proximos = limpos.filter((s) => s.d > hoje).sort((a, b) => a.d.localeCompare(b.d) || (b.total || 0) - (a.total || 0));
  const conta = {};
  const recentes = limpos.filter((s) => s.d <= hoje && (s.total || 0) >= minimo)
    .sort((a, b) => b.d.localeCompare(a.d) || (b.total || 0) - (a.total || 0))
    .filter((s) => (conta[s.g] = (conta[s.g] || 0) + 1) <= porJogo);
  return [...recentes, ...proximos];
}

// ── Do acervo ───────────────────────────────────────────────────────────────
// Um jogo vintage por dia, o mesmo pra todo mundo. O passo é primo com o total
// (e grande): em ordem alfabética, cinco Dragon Ball sairiam em seguida.
const mdc = (a, b) => (b ? mdc(b, a % b) : a);
export function passoDoRodizio(total) {
  let p = Math.max(1, Math.floor(total * 0.38));
  while (mdc(p, total) !== 1) p++;
  return p;
}
export function jogoDoDia(lista, dia) {
  if (!lista.length) return null;
  const n = Math.floor(Date.parse(dia + "T00:00:00Z") / 86400000);
  return lista[(n * passoDoRodizio(lista.length)) % lista.length];
}

// ── Novidades ───────────────────────────────────────────────────────────────
// Só o que a página escreve (título, link e arte): o changelog inteiro pesa
// 39 KB comprimidos, quase tudo texto que só a /whats-new mostra. A nota que
// anuncia esta página fica de fora: quem a leria já está nela.
export function novidadesDaPagina(changelog, n = 14) {
  return (changelog || []).filter((x) => x && x.d && x.h && x.h.en && x.u !== "/home")
    .map((x, i) => ({ x, i })).sort((a, b) => b.x.d.localeCompare(a.x.d) || a.i - b.i).slice(0, n)
    .map(({ x }) => {
      const o = { d: x.d, k: x.k, h: x.h };
      for (const c of ["u", "cards", "land", "shot", "logo"]) if (x[c]) o[c] = x[c];
      return o;
    });
}
