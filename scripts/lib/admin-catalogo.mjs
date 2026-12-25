// O retrato do SITE pro /admin (Catálogo e Preços), em funções puras: quem lê o
// disco é o scripts/build-admin-catalogo.mjs. Aqui fica a conta, que é o que o
// teste confere (tests/admin-catalogo.test.mjs).
import { basePricingId } from "./sync-common.mjs";

// Dias de mudança de preço que a tela mostra (o mini-gráfico da linha do jogo).
export const DIAS_DE_MUDANCA = 14;
// Quantos sets entram nas listas "onde falta mais".
export const PIORES = 10;

// Valor de verdade numa entrada do pricing: dólar, euro ou real. `vd` sozinho
// (vintage coletado e sem venda que valha) não é preço.
export function temPreco(p) {
  if (!p) return false;
  for (const v of [p.u, p.uf, p.e, p.ef]) if (Number(v) > 0) return true;
  if (p.x && Object.values(p.x).some((v) => Number(v) > 0)) return true;
  return !!(p.b && Object.values(p.b).some((v) => Number(v) > 0));
}

// A linha do jogo a que o set pertence: a de prefixo próprio (nrt-dc-…), senão a
// entrada sem linha, que é "o resto" do jogo.
export function linhaDoSet(linhas, setId) {
  const id = String(setId || "");
  return linhas.find((l) => (l.prefixos || []).some((p) => id.startsWith(p))) || linhas.find((l) => !l.linha) || linhas[0];
}

// Em que dias o preço MUDOU, e em quantas cartas. A série do histórico ganha um
// ponto por build mesmo que a busca de preço falhe (os passos do deploy têm
// "|| echo": mantêm o que havia), então "tem ponto de hoje" não prova nada. O que
// prova é o valor ser outro.
export function mudancasDePreco(hist, idsDaLinha) {
  const dias = (hist && hist.d) || [], conta = new Array(dias.length).fill(0);
  if (!dias.length) return { dias: [], conta: [], ultima: null };
  for (const [id, serie] of Object.entries(hist.c || {})) {
    if (idsDaLinha && !idsDaLinha.has(id)) continue;
    const p = (serie && serie.p) || [], folga = dias.length - p.length;
    for (let i = 1; i < p.length; i++) if (p[i] != null && p[i - 1] != null && p[i] !== p[i - 1]) conta[i + folga]++;
  }
  let ultima = null;
  for (let i = conta.length - 1; i > 0; i--) if (conta[i] > 0) { ultima = dias[i]; break; }
  return { dias: dias.slice(-DIAS_DE_MUDANCA), conta: conta.slice(-DIAS_DE_MUDANCA), ultima };
}

// sets: [{ id, nome, idioma, release, cartas }]. Devolve uma entrada por LINHA do
// jogo (o One Piece são três: o atual, o Hyper Battle e o Card Game de 2002).
export function resumoDoJogo({ linhas, sets, pricing, hist }) {
  const preco = pricing || {};
  const porLinha = new Map(linhas.map((l) => [l, { sets: [], ids: new Set() }]));
  for (const s of sets) {
    const alvo = porLinha.get(linhaDoSet(linhas, s.id));
    alvo.sets.push(s);
    for (const c of s.cartas) if (c && c.id) { alvo.ids.add(c.id); alvo.ids.add(basePricingId(c.id)); }
  }
  const semImagem = [], semPreco = [];
  const resumo = linhas.map((l) => {
    const { sets: meus, ids } = porLinha.get(l);
    const r = { jogo: l.game, linha: l.linha || "", nome: l.nome, logo: l.logo, url: l.url, cartas: 0, sets: 0, semImagem: 0, comPreco: 0 };
    if (l.vintage) r.vintage = l.vintage;
    const idiomas = {}, coletas = {};
    let ultimo = null;
    const vistos = new Set();
    for (const s of meus) {
      let falta = 0, comPreco = 0;
      for (const c of s.cartas) {
        if (!c.image) falta++;
        const p = preco[c.id] || preco[basePricingId(c.id)];
        if (temPreco(p)) comPreco++;
        if (p && p.vd) coletas[p.vd] = (coletas[p.vd] || 0) + 1;
      }
      const n = s.cartas.length;
      r.cartas += n; r.semImagem += falta; r.comPreco += comPreco;
      vistos.add(s.id);
      const i = idiomas[s.idioma || "?"] || (idiomas[s.idioma || "?"] = { cartas: 0, semImagem: 0, comPreco: 0 });
      i.cartas += n; i.semImagem += falta; i.comPreco += comPreco;
      if (s.release && (!ultimo || s.release > ultimo.d)) ultimo = { d: s.release, nome: s.nome };
      const base = { jogo: l.game, linha: l.linha || "", set: s.id, nome: s.nome, idioma: s.idioma || "", total: n };
      if (falta) semImagem.push({ ...base, falta });
      if (n - comPreco > 0) semPreco.push({ ...base, falta: n - comPreco });
    }
    r.sets = vistos.size;
    if (ultimo) r.ultimoSet = ultimo;
    if (Object.keys(idiomas).length > 1) r.idiomas = idiomas;
    const m = mudancasDePreco(hist, ids);
    if (m.dias.length) r.mudou = { ate: m.dias[m.dias.length - 1], ultima: m.ultima, conta: m.conta };
    const datas = Object.keys(coletas).sort().reverse();
    if (datas.length) r.coletas = datas.slice(0, 12).map((d) => [d, coletas[d]]);
    return r;
  });
  return { resumo, semImagem, semPreco };
}

const porFalta = (a, b) => b.falta - a.falta || (a.nome < b.nome ? -1 : 1);
// Os PIORES de cada jogo e idioma, não do site inteiro: a lista única era só Gundam
// War e Pokémon chinês, e o filtro por jogo não tinha o que mostrar pros outros.
function piores(sets) {
  const quantos = new Map();
  return sets.sort(porFalta).filter((s) => {
    const k = `${s.jogo}:${s.linha}:${s.idioma}`, n = (quantos.get(k) || 0) + 1;
    quantos.set(k, n);
    return n <= PIORES;
  });
}

// Junta os jogos no arquivo que a tela lê. No "sem preço", só jogo que TEM preço
// em alguma carta: num vintage sem fonte nenhuma, a lista seria o jogo inteiro.
export function montaRetrato(partes, extra) {
  const jogos = partes.flatMap((p) => p.resumo).filter((j) => j.cartas > 0);
  const soma = (k) => jogos.reduce((t, j) => t + j[k], 0);
  const temFonte = new Set(jogos.filter((j) => j.comPreco > 0).map((j) => `${j.jogo}:${j.linha}`));
  return {
    v: 1,
    ...extra,
    total: { jogos: jogos.length, cartas: soma("cartas"), sets: soma("sets"), semImagem: soma("semImagem"), comPreco: soma("comPreco") },
    jogos,
    setsSemImagem: piores(partes.flatMap((p) => p.semImagem)),
    setsSemPreco: piores(partes.flatMap((p) => p.semPreco).filter((s) => temFonte.has(`${s.jogo}:${s.linha}`)))
  };
}
