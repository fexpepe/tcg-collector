// As telas do /admin que falam do SITE, não de quem o usa (2026-12-25): cartas e
// imagens, preços, rotinas do GitHub e o banco. Descem só quando uma delas abre.
//
// Quase nada aqui consulta o banco. O build escreve o retrato do catálogo
// (data/admin-catalogo.generated.json, scripts/build-admin-catalogo.mjs), as coletas de
// preço vintage têm o registro delas (data/status-precos.json) e as rotinas vêm da API
// pública do GitHub. Do banco vêm só a tela do Banco (admin_banco, 20261225a) e os
// visitantes que ordenam a fila de coleta (admin_jogos).
//
// Texto em pt fixo — é uma página interna.
(function () {
  "use strict";
  const G = window.TCGAdminCharts, P = window.SleevuAdmin, shared = window.TCGShared;
  const root = document.getElementById("adminSite");
  if (!G || !P || !shared || !root) return;
  const { esc, fmt, pct } = G;

  const est = { aba: null, ordem: "falta", jogo: "", paginas: {} };
  const POR_PAGINA = 20;
  const IDIOMA = { en: "inglês", ja: "japonês", pt: "português", es: "espanhol", "zh-tw": "chinês (Taiwan)", "zh-cn": "chinês (China)", ko: "coreano", fr: "francês", de: "alemão", it: "italiano" };
  const mb = (b) => (b >= 1048576 ? `${(b / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: b >= 104857600 ? 0 : 1 })} MB` : `${Math.max(1, Math.round((b || 0) / 1024)).toLocaleString("pt-BR")} KB`);
  const dataCheia = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || "")); return m ? `${m[3]}/${m[2]}/${m[1]}` : "—"; };
  const duracao = (ms) => (ms == null ? "—" : ms < 90e3 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60e3)} min`);

  const numero = (rotulo, valor, nota, texto) => `<div class="admin-stat adm-kpi${texto ? " adm-stat-txt" : ""}"><span class="admin-stat-label">${esc(rotulo)}</span><span class="admin-stat-val">${esc(valor)}</span>${nota ? `<span class="admin-stat-hint">${esc(nota)}</span>` : ""}</div>`;
  const secao = (titulo, corpo, nota, controle) => `<section class="admin-section">${controle ? `<div class="adm-sec-head"><h2>${esc(titulo)}</h2>${controle}</div>` : `<h2>${esc(titulo)}</h2>`}${corpo}${nota ? `<p class="admin-note">${esc(nota)}</p>` : ""}</section>`;
  const tabela = (cab, linhas, vazio) => (linhas.length
    ? `<div class="adm-scroll"><table class="admin-table pnl-tabela"><thead><tr>${cab.map((c) => `<th${c[1] ? ' class="num"' : ""}>${esc(c[0])}</th>`).join("")}</tr></thead><tbody>${linhas.join("")}</tbody></table></div>`
    : `<p class="admin-empty">${esc(vazio || "Nada por aqui.")}</p>`);
  // Barra de parte sobre o todo, com o número ao lado (nunca só a barra).
  const medida = (n, total) => { const p = total ? 100 * n / total : 0; return `<span class="pnl-medida"><i><b style="width:${Math.max(p > 0 ? 2 : 0, Math.min(100, p)).toFixed(1)}%"></b></i>${esc(pct(n, total))}</span>`; };
  const jogoCel = (j) => `<td class="pnl-jogo"><a href="/games/${esc(j.url)}">${esc(j.nome)}</a>${j.vintage ? ` <small>vintage</small>` : ""}</td>`;
  const estado = (tipo, texto) => `<span class="pnl-estado is-${tipo}">${esc(texto)}</span>`;
  const faltaRetrato = `<p class="adm-banner">O retrato do catálogo não veio (<code>data/admin-catalogo.generated.json</code>). Ele nasce no build do site; se o deploy de agora é o primeiro com esta tela, espere ele terminar.</p>`;
  const rodapeRetrato = (r) => `Retrato tirado no build de ${new Date(r.geradoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}${r.commit ? ` (${r.commit})` : ""}.`;

  function paginada(id, cab, linhas, vazio) {
    const pg = G.pageSlice(linhas, est.paginas[id] || 1, POR_PAGINA);
    est.paginas[id] = pg.page;
    const nav = pg.pages > 1 ? `<nav class="adm-pager" aria-label="Paginação"><button type="button" class="chip" data-pagina="${esc(id)}" data-passo="-1" aria-label="Página anterior"${pg.page <= 1 ? " disabled" : ""}>${P.svg(P.ICONE.volta, 18)}</button><span class="adm-pager-info">${fmt(pg.from)}–${fmt(pg.to)} de ${fmt(pg.total)}</span><button type="button" class="chip" data-pagina="${esc(id)}" data-passo="1" aria-label="Próxima página"${pg.page >= pg.pages ? " disabled" : ""}>${P.svg(P.ICONE.vai, 18)}</button></nav>` : "";
    return tabela(cab, pg.rows, vazio) + nav;
  }
  const nomeDe = (r, s) => { const j = r.jogos.find((x) => x.jogo === s.jogo && x.linha === s.linha); return j ? j.nome : s.jogo; };
  const seletor = (nome, valor, opcoes) => `<label class="pnl-filtro"><span class="sr-only">${esc(nome)}</span><select data-filtro="${esc(nome)}">${opcoes.map(([v, t]) => `<option value="${esc(v)}"${v === valor ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;

  // ── Catálogo ──────────────────────────────────────────────────────────────
  const ORDENS = { falta: ["Mais cartas sem imagem", (a, b) => b.semImagem - a.semImagem || b.cartas - a.cartas], cartas: ["Mais cartas", (a, b) => b.cartas - a.cartas], preco: ["Menos cobertura de preço", (a, b) => a.comPreco / a.cartas - b.comPreco / b.cartas || b.cartas - a.cartas] };
  function telaCatalogo(d) {
    const r = d.retrato;
    if (!r) return faltaRetrato;
    const t = r.total, vint = r.jogos.filter((j) => j.vintage).length;
    const linhas = r.jogos.slice().sort(ORDENS[est.ordem][1]).map((j) => `<tr>${jogoCel(j)}<td class="num">${fmt(j.cartas)}</td><td class="num">${fmt(j.sets)}</td><td class="num">${j.semImagem ? fmt(j.semImagem) : "—"}</td><td>${medida(j.cartas - j.semImagem, j.cartas)}</td><td>${medida(j.comPreco, j.cartas)}</td><td>${j.ultimoSet ? `${esc(j.ultimoSet.nome)} <small>${esc(dataCheia(j.ultimoSet.d))}</small>` : "—"}</td></tr>`);
    return `<div class="admin-stats adm-kpis">
        ${numero("Cartas", fmt(t.cartas), "em todos os idiomas")}${numero("Sets", fmt(t.sets))}${numero("Jogos", fmt(t.jogos), `${fmt(vint)} vintage`)}
        ${numero("Sem imagem", fmt(t.semImagem), `${pct(t.semImagem, t.cartas)} do catálogo`)}${numero("Com preço", pct(t.comPreco, t.cartas), `${fmt(t.comPreco)} cartas`)}
      </div>
      ${secao("Por jogo", tabela([["Jogo"], ["Cartas", 1], ["Sets", 1], ["Sem imagem", 1], ["Com imagem"], ["Com preço"], ["Set mais novo"]], linhas), rodapeRetrato(r), seletor("ordem", est.ordem, Object.keys(ORDENS).map((k) => [k, ORDENS[k][0]])))}`;
  }
  // As duas listas "onde falta mais" (imagem e preço) são a mesma tela.
  function telaFalta(r, chave, o) {
    if (!r) return faltaRetrato;
    // Filtro por jogo e, no jogo de vários idiomas, por idioma também.
    const lista = r[chave], chaveJogo = (s) => `${s.jogo}|${s.linha}`, chaveIdioma = (s) => `${chaveJogo(s)}|${s.idioma}`;
    const opcoes = [["", "Todos os jogos"]];
    Array.from(new Set(lista.map(chaveJogo))).forEach((k) => {
      const dele = lista.filter((s) => chaveJogo(s) === k), linguas = Array.from(new Set(dele.map(chaveIdioma)));
      opcoes.push([k, nomeDe(r, dele[0])]);
      if (linguas.length > 1) linguas.forEach((l) => opcoes.push([l, `${nomeDe(r, dele[0])}, ${IDIOMA[l.split("|")[2]] || l.split("|")[2]}`]));
    });
    if (!opcoes.some((o) => o[0] === est.jogo)) est.jogo = "";
    const meus = lista.filter((s) => !est.jogo || est.jogo === chaveJogo(s) || est.jogo === chaveIdioma(s));
    const linhas = meus.map((s) => `<tr><td><a href="${esc(shared.detailUrl ? shared.detailUrl("set", s.nome, "", s.jogo, { setId: s.set }) : `/games/${s.jogo}`)}">${esc(s.nome || s.set)}</a>${s.idioma ? ` <small>${esc(IDIOMA[s.idioma] || s.idioma)}</small>` : ""}</td><td>${esc(nomeDe(r, s))}</td><td class="num">${fmt(s.falta)}</td><td class="num">${fmt(s.total)}</td><td>${medida(s.falta, s.total)}</td></tr>`);
    const topo = r.jogos.map((j) => ({ label: j.nome, value: o.falta(j), sub: `${pct(o.falta(j), j.cartas)} do jogo`, color: "var(--pnl-dado)" })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value).slice(0, 12);
    const comIdioma = r.jogos.filter((j) => j.idiomas && Object.values(j.idiomas).some((i) => o.falta(i)));
    const porIdioma = comIdioma.flatMap((j) => Object.keys(j.idiomas).map((k) => ({ j, k, i: j.idiomas[k] }))).filter((x) => o.falta(x.i)).sort((a, b) => o.falta(b.i) - o.falta(a.i));
    return `<div class="adm-grid-2">
        ${secao(o.porJogo, G.hbars(topo))}
        ${secao("Por idioma", tabela([["Jogo"], ["Idioma"], [o.coluna, 1], ["Cartas", 1], [""]], porIdioma.slice(0, 12).map((x) => `<tr><td>${esc(x.j.nome)}</td><td>${esc(IDIOMA[x.k] || x.k)}</td><td class="num">${fmt(o.falta(x.i))}</td><td class="num">${fmt(x.i.cartas)}</td><td>${medida(o.falta(x.i), x.i.cartas)}</td></tr>`), "Nenhum jogo com mais de um idioma tem falta."))}
      </div>
      ${secao("Sets onde falta mais", paginada(chave, [["Set"], ["Jogo"], [o.coluna, 1], ["Cartas", 1], ["Quanto falta"]], linhas), `Até dez sets por jogo e idioma, os com mais cartas faltando. ${rodapeRetrato(r)}`,
        seletor("jogo", est.jogo, opcoes))}${o.extra || ""}`;
  }
  const telaSemImagem = (d) => telaFalta(d.retrato, "setsSemImagem", { falta: (x) => x.semImagem, coluna: "Sem imagem", porJogo: "Cartas sem imagem por jogo",
    extra: secao("Fotos que as pessoas mandam", `<p class="admin-note">As fotos tiradas no scanner ficam numa tela própria, feita para o celular. <a class="pnl-link" href="/scanner-fotos">Abrir as fotos do scanner</a></p>`) });
  const telaSemPreco = (d) => telaFalta(d.retrato, "setsSemPreco", { falta: (x) => x.cartas - x.comPreco, coluna: "Sem preço", porJogo: "Cartas sem preço por jogo" });

  // ── Preços ────────────────────────────────────────────────────────────────
  // O mini-gráfico de 14 dias: quantas cartas mudaram de preço em cada um.
  function mudancas(m) {
    const n = m.conta.length, max = Math.max(1, ...m.conta), fim = new Date(`${m.ate}T12:00:00Z`).getTime();
    return `<svg class="pnl-mudancas" viewBox="0 0 ${n * 7} 24" width="${n * 7}" height="24" role="img" aria-label="Cartas que mudaram de preço nos últimos ${n} dias">${m.conta.map((v, i) => {
      const h = v ? Math.max(2, 22 * v / max) : 1, dia = new Date(fim - (n - 1 - i) * 864e5).toISOString().slice(0, 10);
      return `<g><rect x="${i * 7}" y="0" width="7" height="24" class="pnl-alvo"/><rect x="${i * 7 + 1}" y="${(24 - h).toFixed(1)}" width="5" height="${h.toFixed(1)}" class="${v ? "pnl-col" : "pnl-col-zero"}"/><title>${esc(P.diaBR(dia))}: ${v ? `${fmt(v)} cartas mudaram` : "nenhuma mudança"}</title></g>`;
    }).join("")}</svg>`;
  }
  const haDias = (n) => (n == null ? "sem mudança em 60 dias" : n === 0 ? "hoje" : n === 1 ? "ontem" : `há ${n} dias`);
  function telaPrecos(d) {
    const r = d.retrato;
    if (!r) return faltaRetrato;
    const g = P.precosPorJogo(r, Date.now()), t = r.total;
    const parados = g.auto.filter((j) => j.parado);
    const auto = g.auto.slice().sort((a, b) => Number(b.parado) - Number(a.parado) || b.cartas - a.cartas).map((j) => {
      const u = j.mudou.conta[j.mudou.conta.length - 1];
      return `<tr>${jogoCel(j)}<td>${j.parado ? estado("ruim", "Parado") : estado("bom", "Em dia")}</td><td>${j.mudou.ultima ? `${esc(dataCheia(j.mudou.ultima))} <small>${esc(haDias(j.dias))}</small>` : esc(haDias(null))}</td><td>${mudancas(j.mudou)}</td><td class="num">${fmt(u)}</td><td>${medida(j.comPreco, j.cartas)}</td></tr>`;
    });
    const col = g.coleta.slice().sort((a, b) => (a.coletas[0][0] < b.coletas[0][0] ? 1 : -1)).map((j) => {
      const dias = P.diasAtras(j.coletas[0][0], Date.now());
      return `<tr>${jogoCel(j)}<td>${esc(dataCheia(j.coletas[0][0]))} <small>${esc(haDias(dias))}</small></td><td class="num">${fmt(j.coletas.reduce((n, c) => n + c[1], 0))}</td><td>${medida(j.comPreco, j.cartas)}</td></tr>`;
    });
    const sem = g.sem.slice().sort((a, b) => b.cartas - a.cartas);
    return `<div class="admin-stats adm-kpis">
        ${numero("Cartas com preço", pct(t.comPreco, t.cartas), `${fmt(t.comPreco)} de ${fmt(t.cartas)}`)}
        ${numero("Preço automático em dia", `${fmt(g.auto.length - parados.length)} de ${fmt(g.auto.length)}`, "jogos que o build atualiza")}
        ${numero("Preço por coleta", fmt(g.coleta.length), "jogos vintage, por venda real")}
        ${numero("Sem fonte de preço", fmt(g.sem.length), `jogos, ${fmt(sem.reduce((n, j) => n + j.cartas, 0))} cartas`)}
      </div>
      ${secao("Atualizados sozinhos, todo dia", tabela([["Jogo"], ["Estado"], ["Último preço novo"], ["Últimos 14 dias"], ["Mudaram no último", 1], ["Cobertura"]], auto),
        `"Último preço novo" é o último dia em que alguma carta mudou de valor. Se a busca de preço falha, o build continua passando com o preço antigo, e é aqui que aparece. ${rodapeRetrato(r)}`)}
      ${secao("Coletados à mão (vintage)", tabela([["Jogo"], ["Última coleta"], ["Cartas olhadas", 1], ["Cobertura"]], col, "Nenhum jogo coletado ainda."), "O que coletar em seguida, e a idade das vendas por trás de cada preço, está em Coletas do vintage.")}
      ${sem.length ? secao("Sem fonte de preço", `<ul class="pnl-etiquetas">${sem.map((j) => `<li><a href="/games/${esc(j.url)}">${esc(j.nome)}</a> <small>${fmt(j.cartas)} cartas</small></li>`).join("")}</ul>`) : ""}`;
  }

  // ── Coletas do vintage ────────────────────────────────────────────────────
  // O pedido (2026-12-25): "um status de quando os preços foram atualizados, moderno
  // separado de vintage, e escolher o que coletar de novo por quantas pessoas usam × o
  // mais desatualizado". O registro é o data/status-precos.json (docs/PRECOS.md), e as
  // visitas são as da admin_jogos no período escolhido em cima.
  // Coleta com mais de 90 dias pede outra. Carta procurada há menos que isso e sem
  // venda não volta pra fila: procurar de novo não ajuda.
  const COLETA_VALE = 90;
  // Do preço mais fresco ao que já passou de um ano (a régua não aceita, mas o preço
  // antigo fica no site até a próxima coleta).
  const IDADES = [[30, "de até 1 mês"], [90, "de 1 a 3 meses"], [180, "de 3 a 6 meses"], [365, "de 6 a 12 meses"], [Infinity, "de mais de 1 ano"]];
  const idade = (d) => P.diasAtras(d, Date.now());
  const somaDe = (o, quais) => Object.keys(o || {}).reduce((s, k) => s + (quais(k) ? Number(o[k]) || 0 : 0), 0);
  // Jogo com linhas (Naruto, One Piece) conta os visitantes da linha; null = sem resposta.
  function visitasDe(jogos, v) {
    if (!jogos) return null;
    const daLinha = (jogos.linhas || []).filter((l) => l.game === v.game);
    const x = daLinha.length ? daLinha.find((l) => l.linha === (v.linha || "")) : (jogos.jogos || []).find((j) => j.game === v.game);
    return x ? Number(x.visitantes) || 0 : 0;
  }
  // A fila: visitantes × a parte das cartas que ninguém procurou nos últimos 90 dias.
  // Vintage com preço diário de API (`build`) não entra: ninguém coleta à mão.
  function filaDeColeta(status, jogos) {
    return Object.keys((status && status.vintage) || {}).map((url) => {
      const v = status.vintage[url], vis = visitasDe(jogos, v);
      const falta = v.build ? 0 : Math.max(0, v.cartas - somaDe(v.procuradas, (d) => idade(d) <= COLETA_VALE));
      return Object.assign({}, v, { url, vis, falta, ultima: v.build ? v.preco : Object.keys(v.procuradas || {}).sort().pop() || null, peso: (vis == null ? 1 : vis) * (v.cartas ? falta / v.cartas : 0) });
    }).sort((a, b) => b.peso - a.peso || (b.vis || 0) - (a.vis || 0) || b.falta - a.falta);
  }
  function barraIdade(v) {
    if (v.build) return "<small>preço diário, por API</small>";
    let de = -1;
    const partes = IDADES.map(([ate, nome], i) => {
      const min = de; de = ate;
      return { i, nome, n: somaDe(v.vendas, (d) => { const x = idade(d); return x > min && x <= ate; }) };
    }).filter((p) => p.n);
    if (!partes.length) return "<small>sem preço</small>";
    const lido = partes.map((p) => `${fmt(p.n)} ${p.nome}`).join(", ");
    return `<span class="pnl-idade" role="img" aria-label="${esc(`Última venda: ${lido}`)}" title="${esc(lido)}">${partes.map((p) => `<i class="is-${p.i}" style="flex-grow:${p.n}"></i>`).join("")}</span><small>${esc(lido)}</small>`;
  }
  // O diário: um dia de um jogo por linha, com os sets procurados nele. Sem o registro
  // no site, a data de coleta gravada em cada preço dá o dia e quantas cartas.
  function diario(status, retrato) {
    const linhas = status
      ? Object.keys(status.vintage || {}).flatMap((url) => { const v = status.vintage[url]; return Object.keys(v.procuradas || {}).map((d) => ({ d, nome: v.nome, cartas: Number(v.procuradas[d]) || 0, sets: (v.sets || []).filter((s) => s[4] === d).map((s) => s[1]) })); })
      : ((retrato && retrato.jogos) || []).flatMap((j) => (j.coletas || []).map(([d, n]) => ({ d, nome: j.nome, cartas: n, sets: [] })));
    return linhas.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b.cartas - a.cartas));
  }
  function telaColetas(d) {
    const dias = diario(d.status, d.retrato), ha = (iso) => (iso ? haDias(idade(iso)) : "nunca");
    const secaoDiario = secao("Diário de coletas", paginada("coletas", [["Dia"], ["Jogo"], ["Cartas procuradas", 1], ["Sets"]], dias.map((x) => `<tr><td>${esc(dataCheia(x.d))} <small>${esc(ha(x.d))}</small></td><td>${esc(x.nome)}</td><td class="num">${fmt(x.cartas)}</td><td>${x.sets.length ? esc(x.sets.slice(0, 4).join(", ") + (x.sets.length > 4 ? ` e mais ${x.sets.length - 4}` : "")) : "—"}</td></tr>`), "Nenhuma coleta registrada."),
      d.status ? "Conta a última vez que cada carta foi procurada: coletada de novo, ela passa para o dia novo." : "Só as cartas que ficaram com alguma marca da coleta no preço.");
    if (!d.status) return `<p class="adm-banner">A fila do que coletar usa o registro de preços (<code>data/status-precos.json</code>), que ainda não está neste site.</p>${secaoDiario}`;
    const fila = filaDeColeta(d.status, d.jogos), soma = (l, k) => l.reduce((s, x) => s + (Number(x[k]) || 0), 0);
    const porVenda = fila.filter((v) => !v.build), comVenda = soma(porVenda, "comPreco"), frescos = porVenda.reduce((s, v) => s + somaDe(v.vendas, (x) => idade(x) <= 180), 0);
    const prox = fila.find((v) => v.peso > 0);
    const sets = (v) => (v.sets && v.sets.length && !v.build ? `<details class="pnl-sets"><summary>${fmt(v.sets.length)} ${v.sets.length === 1 ? "set" : "sets"}</summary><ul>${v.sets.slice().sort((a, b) => a[3] / a[2] - b[3] / b[2]).map((s) => `<li><span>${esc(s[1])}</span><small>${fmt(s[3])} de ${fmt(s[2])}, ${s[4] ? `procurado ${esc(ha(s[4]))}` : "nunca procurado"}</small></li>`).join("")}</ul></details>` : "");
    return `${d.jogos ? "" : `<p class="adm-banner">As visitas por jogo não vieram; a fila está só pelo que falta procurar.</p>`}<div class="admin-stats adm-kpis">
        ${numero("Próximo a coletar", prox ? prox.nome : "Nenhum", prox ? `${prox.vis == null ? "" : `${fmt(prox.vis)} visitantes, `}${fmt(prox.falta)} cartas a procurar` : `tudo procurado nos últimos ${COLETA_VALE} dias`, true)}
        ${numero("Última coleta", dias.length ? dataCheia(dias[0].d) : "Nenhuma", dias.length ? dias[0].nome : "")}
        ${numero("Vintage com preço", pct(soma(fila, "comPreco"), soma(fila, "cartas")), `${fmt(soma(fila, "comPreco"))} de ${fmt(soma(fila, "cartas"))} cartas`)}
        ${numero("Venda de até 6 meses", pct(frescos, comVenda), `dos ${fmt(comVenda)} preços por venda real`)}
      </div>
      ${secao("O que coletar em seguida", paginada("fila", [["Jogo"], ["Visitantes", 1], ["Com preço"], ["Idade da última venda"], ["Última coleta"], ["A procurar", 1]], fila.map((v) => `<tr><td class="pnl-jogo"><a href="/games/${esc(v.url)}">${esc(v.nome)}</a>${sets(v)}</td><td class="num">${v.vis == null ? "—" : fmt(v.vis)}</td><td>${medida(v.comPreco, v.cartas)}</td><td>${barraIdade(v)}</td><td>${v.ultima ? `${esc(dataCheia(v.ultima))} <small>${esc(ha(v.ultima))}</small>` : "nunca"}</td><td class="num">${v.falta ? fmt(v.falta) : "—"}</td></tr>`)),
        `Na ordem de coleta: visitantes do período vezes a parte das cartas a procurar. "A procurar" são as que ninguém procurou nos últimos ${COLETA_VALE} dias. A regra do preço e o passo a passo estão em docs/PRECOS.md.`)}
      ${secaoDiario}`;
  }

  // ── Rotinas ───────────────────────────────────────────────────────────────
  const ESTADO = { ok: ["bom", "Passou"], falhou: ["ruim", "Falhou"], atrasada: ["alerta", "Atrasada"], sem: ["neutro", "Sem rodada"] };
  function telaRotinas(d) {
    const x = d.rotinas || {}, dep = d.deploy;
    const erro = x.erro ? `<p class="adm-banner">Não consegui ler as rotinas agora: ${esc(x.erro)}.${x.lista ? ` Abaixo, o que veio ${esc(P.haQuanto(Date.now() - x.t))}.` : ""}</p>` : "";
    const lista = x.lista || [];
    const linhas = lista.map((r) => `<tr><td><strong>${esc(r.nome)}</strong><br><small>${esc(r.quando)}</small></td><td>${estado(...ESTADO[r.estado])}${r.rodando ? " <small>rodando agora</small>" : ""}</td><td>${r.ultima ? `<a href="${esc(r.ultima.url)}" rel="noopener" target="_blank">${esc(P.haQuanto(Date.now() - r.ultima.t))}</a>` : "—"}</td><td class="num">${esc(duracao(r.ultima && r.ultima.ms))}</td><td><span class="pnl-rodadas" role="img" aria-label="${r.historico.filter((h) => h.ok === false).length} falhas nas últimas ${r.historico.length} rodadas">${r.historico.slice().reverse().map((h) => `<i class="${h.ok === null ? "is-roda" : h.ok ? "is-ok" : "is-falha"}" title="${esc(`${new Date(h.t).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}: ${h.ok === null ? "rodando" : h.ok ? "passou" : "falhou"}`)}"></i>`).join("")}</span></td></tr>`);
    const pub = lista.find((r) => r.arquivo === "deploy.yml" && r.evento === "push");
    return `${erro}
      ${dep && dep.teto ? secao("Arquivos publicados", `<p class="pnl-grande"><b>${fmt(dep.arquivos)}</b> de ${fmt(dep.teto)}</p>${medida(dep.arquivos, dep.teto)}`, "O Cloudflare Pages recusa o site acima desse teto. A trava do deploy para antes, em 19.000.") : ""}
      ${secao("Rotinas do GitHub", tabela([["Rotina"], ["Estado"], ["Última rodada"], ["Durou", 1], ["Últimas dez"]], linhas, "Sem resposta do GitHub."), x.t ? `Lido do GitHub ${P.haQuanto(Date.now() - x.t)}. Rodada cancelada pela seguinte não conta.` : "")}
      ${pub ? secao("Últimas publicações", tabela([["Mudança"], ["Quando"], ["Resultado"]], pub.historico.map((h) => `<tr><td><a href="${esc(h.url)}" rel="noopener" target="_blank">${esc(h.titulo)}</a></td><td>${esc(P.haQuanto(Date.now() - h.t))}</td><td>${h.ok === null ? estado("neutro", "Rodando") : h.ok ? estado("bom", "No ar") : estado("ruim", "Falhou")}</td></tr>`))) : ""}`;
  }

  // ── Banco ─────────────────────────────────────────────────────────────────
  function telaBanco(d) {
    const r = d.banco;
    if (!r || r.st === 404) return `<p class="adm-banner">Esta tela precisa da migração <code>supabase/migrations/20261225a_admin_painel.sql</code>.</p>`;
    if (!r.v) return `<p class="empty-state">Não consegui ler o banco: ${esc(P.motivo(r))}. <button type="button" class="chip adm-mini" data-atualiza>Tentar de novo</button></p>`;
    const b = r.v, tabelas = (b.tabelas || []).slice(0, 15), maior = Math.max(1, ...tabelas.map((t) => t.bytes));
    const tarefas = (b.tarefas || []).map((t) => `<tr><td><strong>${esc(t.nome)}</strong><br><small class="adm-mono">${esc(t.agenda)}</small></td><td>${!t.ativa ? estado("neutro", "Desligada") : t.estado === "succeeded" ? estado("bom", "Passou") : t.estado === "failed" ? estado("ruim", "Falhou") : estado("neutro", t.estado || "Sem rodada")}</td><td>${t.inicio ? esc(P.haQuanto(Date.now() - new Date(t.inicio))) : "—"}</td><td class="num">${esc(duracao(t.ms))}</td><td class="num">${fmt(t.falhas7d)}</td><td><small>${esc(t.estado === "failed" ? String(t.recado || "").slice(0, 160) : "")}</small></td></tr>`);
    return `<div class="admin-stats adm-kpis">
        ${numero("Espaço usado", mb(b.bytes), `${pct(b.bytes, b.cota)} dos ${mb(b.cota)} do plano`)}${numero("Espaço livre", mb(Math.max(0, b.cota - b.bytes)))}
        ${b.foto ? numero("Foto do Painel", P.haQuanto(Date.now() - new Date(b.foto.gerado_em)), `levou ${duracao(b.foto.levou_ms)}`) : ""}
      </div>
      ${secao("Tabelas que mais ocupam", tabela([["Tabela"], ["Linhas", 1], ["Tamanho", 1], ["Índices", 1], [""]], tabelas.map((t) => `<tr><td class="adm-mono">${esc(t.nome.replace(/^public\./, ""))}</td><td class="num">${fmt(t.linhas)}</td><td class="num">${mb(t.bytes)}</td><td class="num">${mb(t.indices)}</td><td><span class="pnl-medida"><i><b style="width:${(100 * t.bytes / maior).toFixed(1)}%"></b></i></span></td></tr>`)), "O número de linhas é a estimativa do Postgres. O tamanho já inclui os índices.")}
      ${b.tarefas ? secao("Tarefas agendadas do banco", tabela([["Tarefa"], ["Última rodada"], ["Quando"], ["Durou", 1], ["Falhas em 7 dias", 1], ["Motivo"]], tarefas, "Nenhuma tarefa agendada.")) : secao("Tarefas agendadas do banco", `<p class="admin-empty">O banco não deixou ler as tarefas: ${esc(b.tarefas_erro || "sem motivo")}.</p>`)}`;
  }

  P.diario = diario; P.filaDeColeta = filaDeColeta;   // pro teste (tests/admin-site.test.mjs)

  // ── Orquestração ──────────────────────────────────────────────────────────
  const retrato = () => P.retrato().then((r) => ({ retrato: r }));
  // Cada tela: o que buscar e quem desenha.
  const TELAS = {
    catalogo: [retrato, telaCatalogo], semimagem: [retrato, telaSemImagem], sempreco: [retrato, telaSemPreco], precos: [retrato, telaPrecos],
    coletas: [async () => {
      const [status, r] = await Promise.all([P.arquivo("data/status-precos.json"), shared.adminChamada("admin_jogos", { days: P.dias() })]);
      return status ? { status, jogos: r.v || null } : { status: null, retrato: await P.retrato() };
    }, telaColetas],
    rotinas: [() => Promise.all([P.rotinas(20), P.deploy()]).then(([r, p]) => ({ rotinas: r, deploy: p })), telaRotinas],
    banco: [() => shared.adminChamada("admin_banco", {}).then((r) => ({ banco: r })), telaBanco]
  };
  // O que já veio, por tela (e por período, nas que têm).
  const guarda = {}, chave = (aba) => (P.SEM_PERIODO.indexOf(aba) >= 0 ? aba : `${aba}:${P.dias()}`);
  let vez = 0;
  function pinta() {
    const d = guarda[chave(est.aba)];
    if (!d) return;
    try { root.innerHTML = `<div class="adm-body">${TELAS[est.aba][1](d)}</div>`; } catch (err) {
      root.innerHTML = `<p class="adm-banner">Esta tela não conseguiu desenhar: <code>${esc(err && err.message)}</code>. As outras seguem funcionando.</p>`;
      setTimeout(() => { throw err; });   // vai pro rastreio de erros como qualquer outro
    }
  }
  async function abre(aba, denovo) {
    const minha = ++vez, k = chave(aba);
    est.aba = aba;
    if (guarda[k] && !denovo) pinta();
    else if (!denovo) root.innerHTML = `<p class="empty-state">Carregando…</p>`;
    // O conteúdo é público (o próprio site mostra), mas a tela é do admin: quem não é
    // vê o mesmo aviso das outras.
    const r = await P.acesso();
    if (minha !== vez) return;
    if (r) { root.innerHTML = r; return; }
    if (guarda[k] && !denovo) return;
    const d = await TELAS[aba][0]();
    if (minha !== vez) return;
    guarda[k] = d;
    pinta();
  }

  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-pagina]");
    if (!t) return;
    est.paginas[t.dataset.pagina] = (est.paginas[t.dataset.pagina] || 1) + Number(t.dataset.passo);
    pinta();
    const b = root.querySelector(`[data-pagina="${t.dataset.pagina}"][data-passo="${t.dataset.passo}"]`);
    if (b && !b.disabled) b.focus({ preventScroll: true });
  });
  root.addEventListener("change", (e) => {
    const s = e.target.closest("[data-filtro]");
    if (!s) return;
    est[s.dataset.filtro] = s.value;
    est.paginas = {};
    pinta();
    const n = root.querySelector(`[data-filtro="${s.dataset.filtro}"]`);
    if (n) n.focus({ preventScroll: true });
  });
  G.ligaDica(root);

  (window.SleevuAdminTelas = window.SleevuAdminTelas || {}).site = {
    abre: (aba) => abre(aba),
    atualiza() { P.esquece(); return abre(est.aba, true); },
    sai() { vez++; root.innerHTML = ""; },
    async dados(aba) { return guarda[chave(aba)] || TELAS[aba][0](); }
  };
})();
