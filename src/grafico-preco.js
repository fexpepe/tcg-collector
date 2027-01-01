// Gráfico do histórico de preço na tela da carta (revisão de 2026-11-12).
//
// O Fernando pediu o gráfico no molde do Collectr: embutido num painel, com
// os períodos 1M/3M/6M/1A à mão, os VALORES do lado e as DATAS embaixo (o
// título seguiu o mesmo). Saiu do shared.js nessa revisão e desce sob demanda:
// o núcleo estava a 12 B do teto do check-size, e o desenho só roda quando
// uma carta com série é aberta.
//
// Em 2026-12-27 vieram pra cá os outros dois desenhos da carta, o das
// graduadas (uma linha por nota PSA) e o do Preço da Comunidade, mais a régua
// de tempo que eles dividem: o núcleo estava a 5 B do teto. Quem tem histórico
// de graduada tem o de preço, então quase nunca é um download a mais.
//
// Divisão de trabalho: o shared.js (fillPriceHistory, fillGradedHistory e
// fillCommunityPrice) segue dono do DADO — busca o fragmento ou a RPC e tira o
// que é da carta. Este arquivo só desenha e cuida da leitura ponto a ponto.
//
// Decisões do gráfico de preço (os outros dois seguem no traço antigo):
//
// - O eixo Y começa no ZERO. Antes ia do mínimo ao máximo da janela, e uma
//   variação de 1% (R$ 8.286 → R$ 8.206) ocupava a altura inteira: parecia
//   um tombo. Com o zero e os valores do lado, a altura é proporcional ao
//   preço, como no Collectr, e a área sombreada não mente; o detalhe fino
//   fica no crosshair.
// - O eixo X é por TEMPO (eixoTemporal, logo abaixo): o histórico envelhece
//   por faixas e os pontos não são equidistantes.
// - Os quatro períodos ficam SEMPRE no lugar. O que não mostraria nada novo
//   (o histórico é mais curto que o período anterior) aparece apagado, com a
//   data de início no title, e acende sozinho conforme o acumulador cresce.
//   "Tudo" só entra quando a série passa de um ano.
(function () {
  const S = window.TCGShared;
  if (!S) return;
  const { t, escapeHtml, escapeAttribute, getLocale, getCurrency, formatMoney, convertMoney, DEFAULT_CONDITION } = S;
  const DIA = 864e5;
  // viewBox: o svg estica (preserveAspectRatio=none), então todo TEXTO fica
  // fora dele, em HTML posicionado por %, e não deforma em largura nenhuma.
  const W = 600, H = 200, P = 4;
  const ROT = { 30: "cs.r30", 90: "cs.r90", 180: "cs.r180", 365: "cs.r365", 0: "cs.rAll" };
  // Id do degradê por desenho: `url(#id)` acha o PRIMEIRO do documento, e um
  // segundo gráfico (verde × laranja) pintaria a área com a cor do outro.
  let seq = 0;
  // O mesmo traço do selo "vintage1" (badges.js): relógio voltando.
  const ICONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l4 2"/></svg>';
  const f1 = (v) => v.toFixed(1);
  const ms = (d) => Date.parse(d + "T00:00:00Z");
  // "6 set" / "Sep 6" / "6 sept" (com ano no title e no tooltip). O Intl do pt
  // e do es escreve "6 de set."; o ponto e o "de" só ocupam espaço no eixo.
  const DIA_MES = { day: "numeric", month: "short" };
  const COM_ANO = { day: "numeric", month: "short", year: "numeric" };
  const data = (v, opc) => new Date(v).toLocaleDateString(getLocale(), Object.assign({ timeZone: "UTC" }, opc)).replace(/\.|\s+de(?=\s)/g, "");

  // Passo "redondo" do eixo Y (1, 2, 2,5 ou 5 × 10^k), de 3 a 5 intervalos do
  // zero ao primeiro múltiplo acima do máximo: vence o topo mais JUSTO (a
  // linha usa a altura) e, no empate, o de menos linhas. Sempre há candidato:
  // a faixa aceita [máx/5, máx/2) é mais larga que o maior salto da lista.
  function escala(max) {
    const pot = Math.pow(10, Math.floor(Math.log10(max / 5)));
    let melhor = null;
    for (const m of [1, 2, 2.5, 5, 10, 20, 25, 50]) {
      const passo = m * pot, n = Math.ceil(max / passo - 1e-9);
      if (n >= 3 && n <= 5 && (!melhor || n * passo <= melhor.n * melhor.passo * (1 + 1e-9))) melhor = { passo, n };
    }
    return melhor;
  }

  // Curva monotônica (Fritsch–Carlson, a curveMonotoneX do d3): suaviza como
  // a do Collectr sem passar do ponto — nunca inventa um pico ou um vale que
  // a série não tem, e um patamar continua reto.
  function curva(xs, ys) {
    const n = xs.length, d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i] || 1));
    for (let i = 0; i < n; i++) {
      if (!i || i === n - 1) { m.push(d[i ? i - 1 : 0]); continue; }
      const h0 = xs[i] - xs[i - 1], h1 = xs[i + 1] - xs[i], s0 = d[i - 1], s1 = d[i];
      const p = (s0 * h1 + s1 * h0) / (h0 + h1 || 1);
      m.push(s0 * s1 <= 0 ? 0 : 2 * Math.sign(s0) * Math.min(Math.abs(s0), Math.abs(s1), Math.abs(p) / 2));
    }
    let s = `M${f1(xs[0])},${f1(ys[0])}`;
    for (let i = 0; i < n - 1; i++) {
      const h = (xs[i + 1] - xs[i]) / 3;
      s += `C${f1(xs[i] + h)},${f1(ys[i] + m[i] * h)} ${f1(xs[i + 1] - h)},${f1(ys[i + 1] - m[i + 1] * h)} ${f1(xs[i + 1])},${f1(ys[i + 1])}`;
    }
    return s;
  }

  // ── Eixo X por TEMPO dos gráficos de série do card ────────────────────────
  // Uma régua só, usada pelo gráfico de preço e pelo de graded — a conta vivia
  // duplicada nos dois, e duas cópias divergem (esse bug já custou caro no
  // total da Coleção; ver a decisão "a borda devolve dado, não total").
  //
  // Por que não é a posição na lista: até 19/09/2026 os pontos eram
  // equidistantes, o que só não mentia porque a série era uma janela diária de
  // 60 dias. Desde que o histórico passa a envelhecer por faixas (diário 60d,
  // semanal até 1 ano, mensal depois — scripts/lib/price-history-retention.mjs),
  // um salto de um MÊS ocuparia a mesma largura de um de um dia: a parte antiga
  // da linha, que é justamente o que o acervo longo existe pra mostrar, sairia
  // com a forma errada. O gráfico de patrimônio do Portfólio já fazia por tempo.
  //
  // Devolve { X, pontoEmX }: X(i) é o x no viewBox do ponto i, e pontoEmX(vx) é
  // a volta — com pontos não equidistantes o índice não sai de regra de três,
  // então o crosshair procura o ponto mais PRÓXIMO do dedo.
  function eixoTemporal(datas, W, P) {
    const ms = datas.map((d) => Date.parse(d + "T00:00:00Z"));
    const t0 = ms.length ? ms[0] : 0;
    const span = ms.length ? ms[ms.length - 1] - t0 : 0;
    const util = W - 2 * P;
    // span <= 0: série de um ponto só, ou todas as datas iguais — centraliza em
    // vez de dividir por zero.
    const X = (i) => P + (span <= 0 ? util / 2 : ((ms[i] - t0) / span) * util);
    const pontoEmX = (vx) => {
      let melhor = 0, dist = Infinity;
      for (let i = 0; i < ms.length; i++) { const d = Math.abs(X(i) - vx); if (d < dist) { dist = d; melhor = i; } }
      return melhor;
    };
    return { X, pontoEmX };
  }

  // Título de seção: h2 na página da carta (o nome é o h1), h3 na camada por
  // cima de outra tela (o nome é h2).
  const tagDoTitulo = () => (document.body.classList.contains("carta-pagina") ? "h2" : "h3");

  // bloco: o .price-history vazio que o shared.js pôs no lugar do gráfico.
  // pts: [[data ISO, valor JÁ na moeda escolhida]], em ordem, 3+ pontos.
  function preco(bloco, pts, cur) {
    const ini = ms(pts[0][0]), fim = ms(pts[pts.length - 1][0]);
    const dias = (fim - ini) / DIA;
    // Um período só acende se mostrar algo que o anterior não mostra.
    const faixas = [30, 90, 180, 365].map((d, k, a) => ({ d, ok: !k || dias > a[k - 1] }));
    if (dias > 365) faixas.push({ d: 0, ok: true });
    // Abre na série inteira (o maior período aceso), como antes.
    let faixa = faixas.filter((x) => x.ok).pop().d;
    const desde = t("cs.rSince", { date: data(ini, COM_ANO) });

    function desenha() {
      let sel = faixa ? pts.filter((p) => fim - ms(p[0]) <= faixa * DIA) : pts;
      if (sel.length < 2) sel = pts.slice(-2); // 1M com buraco na coleta
      const vals = sel.map((p) => p[1]);
      const { passo, n } = escala(Math.max.apply(null, vals));
      const topo = n * passo;
      const { X, pontoEmX } = eixoTemporal(sel.map((p) => p[0]), W, P);
      const Y = (v) => H - (v / topo) * H;
      const xs = vals.map((_, i) => X(i)), ys = vals.map(Y);
      const linha = curva(xs, ys);
      const cor = vals[vals.length - 1] >= vals[0] ? "#34d399" : "#f0883e";
      // Eixo Y: inteiro abaixo de 10 mil, compacto ("15 mil", "15K") a partir
      // dele; casas decimais só quando o passo pede (cartas de centavos).
      let dec = 0;
      while (topo < 1e4 && dec < 3 && Math.abs(Math.round(passo * 10 ** dec) - passo * 10 ** dec) > 1e-6) dec++;
      const nf = new Intl.NumberFormat(getLocale(), topo >= 1e4 ? { notation: "compact", maximumFractionDigits: 1 } : { minimumFractionDigits: dec, maximumFractionDigits: dec });
      let yLab = "", grade = "";
      for (let i = 0; i <= n; i++) {
        yLab += `<span>${i ? escapeHtml(nf.format(i * passo)) : "0"}</span>`;
        grade += `<line x1="0" x2="${W}" y1="${f1(Y(i * passo))}" y2="${f1(Y(i * passo))}"/>`;
      }
      // Eixo X: 5 marcas espaçadas no TEMPO, das pontas pro meio. Janela de
      // mais de 10 meses troca o dia pelo ano.
      const a = ms(sel[0][0]), b = ms(sel[sel.length - 1][0]);
      let xLab = "", ant = "";
      for (let k = 0; k <= 4; k++) {
        const txt = data(a + ((b - a) * k) / 4, b - a > 300 * DIA ? { month: "short", year: "numeric" } : DIA_MES);
        if (txt !== ant) xLab += `<span style="left:${f1(((P + (k / 4) * (W - 2 * P)) / W) * 100)}%">${escapeHtml(txt)}</span>`;
        ant = txt;
      }
      // Dias COBERTOS, não pontos: o histórico envelhece pra semanal/mensal, e
      // 74 pontos podem ser 500 dias.
      const rotulo = t("market.history", { n: Math.round((b - a) / DIA) + 1 });
      const ult = vals.length - 1;
      const h = tagDoTitulo();
      bloco.innerHTML = `<div class="ph-head"><${h} class="ph-tit">${ICONE}<span>${escapeHtml(rotulo)}</span></${h}>
        <span class="ph-ranges" role="group">${faixas.map((x) => `<button type="button" class="ph-range${x.d === faixa ? " is-on" : ""}" data-ph-range="${x.d}" aria-pressed="${x.d === faixa}"${x.ok ? "" : ` aria-disabled="true" title="${escapeAttribute(desde)}"`}>${escapeHtml(t(ROT[x.d]))}</button>`).join("")}</span></div>
        <div class="ph-grafico">
          <div class="ph-y" aria-hidden="true">${yLab}</div>
          <div class="ph-plot">
            <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${escapeAttribute(rotulo)}">
              <defs><linearGradient id="phg${++seq}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${cor}" stop-opacity="0.16"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></linearGradient></defs>
              <g class="ph-grade">${grade}</g>
              <path d="${linha}L${f1(xs[ult])},${H}L${f1(xs[0])},${H}Z" fill="url(#phg${seq})"/>
              <path d="${linha}" fill="none" stroke="${cor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
            </svg>
            <span class="ph-fim" style="left:${f1((xs[ult] / W) * 100)}%;top:${f1((ys[ult] / H) * 100)}%;background:${cor}"></span>
          </div>
          <div class="ph-x" aria-hidden="true">${xLab}</div>
        </div>`;
      ponteiro(bloco.querySelector(".ph-plot"), sel, vals, X, Y, pontoEmX, cur);
    }
    bloco.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ph-range]");
      if (b && b.getAttribute("aria-disabled") !== "true") { faixa = Number(b.dataset.phRange); desenha(); }
    });
    desenha();
  }

  // Crosshair + tooltip. Overlay em HTML (não dentro do SVG): o viewBox estica
  // com preserveAspectRatio=none e distorceria o raio do ponto; posições em %
  // ficam certas em qualquer largura. O overlay mora no .ph-plot, que envolve
  // SÓ o svg, então o `top` em % é fração da mesma altura do viewBox.
  function ponteiro(plot, pts, vals, X, Y, pontoEmX, cur) {
    plot.insertAdjacentHTML("beforeend", '<div class="ph-cross" hidden></div><div class="ph-dot" hidden></div><div class="ph-tip" hidden></div>');
    const cross = plot.querySelector(".ph-cross");
    const dot = plot.querySelector(".ph-dot");
    const tip = plot.querySelector(".ph-tip");
    const svg = plot.querySelector("svg");
    function show(clientX) {
      const r = svg.getBoundingClientRect();
      if (!r.width) return;
      const i = pontoEmX(Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * W);
      const left = (X(i) / W) * 100;
      cross.style.left = dot.style.left = tip.style.left = left + "%";
      dot.style.top = (Y(vals[i]) / H) * 100 + "%";
      tip.textContent = `${data(ms(pts[i][0]), COM_ANO)} · ${formatMoney(cur, vals[i])}`;
      // O tooltip troca de lado no meio pra nunca sair do gráfico.
      tip.classList.toggle("is-flip", left > 55);
      cross.hidden = dot.hidden = tip.hidden = false;
    }
    function hide() { cross.hidden = dot.hidden = tip.hidden = true; }
    // Pointer Events cobrem mouse E toque. touch-action: pan-y (no CSS) deixa o
    // arraste HORIZONTAL ler o gráfico sem sequestrar a rolagem vertical.
    svg.addEventListener("pointerdown", (e) => { svg.setPointerCapture(e.pointerId); show(e.clientX); });
    svg.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.pressure > 0) show(e.clientX); });
    svg.addEventListener("pointerup", hide);
    svg.addEventListener("pointercancel", hide);
    svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") hide(); });
  }

  // Histórico das GRADUADAS, embaixo da tabela de notas: uma linha por nota.
  // entry: { "10": [usd], "9": [usd] }, na ordem de `datas` (dias ISO).
  function graduadas(section, entry, datas) {
    if (section.querySelector(".gp-history")) return;
    const cur = getCurrency();
    const conv = (usd) => { const r = convertMoney(usd, "USD", cur); return r == null ? usd : r; };
    const series = Object.keys(entry)
      .sort((a, b) => parseFloat(b) - parseFloat(a))
      .map((nota) => {
        const pts = [];
        (entry[nota] || []).forEach((v, i) => { if (v != null && v > 0 && datas[i]) pts.push({ i, v: conv(v) }); });
        return { nota, pts };
      })
      .filter((sr) => sr.pts.length >= 2);
    if (!series.length) return;
    const todos = [].concat.apply([], series.map((sr) => sr.pts.map((p) => p.v)));
    let mn = Math.min.apply(null, todos), mx = Math.max.apply(null, todos);
    if (mn === mx) { mn *= 0.95; mx = mx * 1.05 || 1; }
    const iMin = Math.min.apply(null, series.map((sr) => sr.pts[0].i));
    const iMax = Math.max.apply(null, series.map((sr) => sr.pts[sr.pts.length - 1].i));
    const W = 560, H = 120, P = 6;
    // Mesma régua do gráfico de preço. Aqui o índice é posição em `datas` e a
    // janela vai de iMin a iMax (as séries por nota começam em dias diferentes),
    // então a régua é montada sobre essa fatia e o índice é deslocado.
    const fatia = datas.slice(iMin, iMax + 1);
    const eixo = eixoTemporal(fatia, W, P);
    const X = (i) => eixo.X(i - iMin);
    const Y = (v) => H - P - ((v - mn) / (mx - mn)) * (H - 2 * P);
    // PSA 10 na cor dourada do site (é o que a pessoa procura); as demais
    // seguem a paleta das outras séries do card.
    const CORES = ["#f5c451", "#7aa2ff", "#34d399", "#f0883e"];
    const fmtDay = (d) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(d); return m ? `${m[2]}/${m[1]}` : d; };
    const linhas = series.map((sr, k) =>
      `<polyline points="${sr.pts.map((p) => `${X(p.i).toFixed(1)},${Y(p.v).toFixed(1)}`).join(" ")}" fill="none" stroke="${CORES[k % CORES.length]}" stroke-width="2" stroke-linejoin="round"/>`).join("");
    const legenda = series.map((sr, k) => {
      const u = sr.pts[sr.pts.length - 1];
      return `<span class="cp-leg"><span class="cp-dot" style="background:${CORES[k % CORES.length]}"></span>PSA ${escapeHtml(sr.nota)}<strong>${escapeHtml(formatMoney(cur, u.v))}</strong></span>`;
    }).join("");
    const n = Math.max.apply(null, series.map((sr) => sr.pts.length));
    const rotulo = t("graded.history", { n });
    const html = `<div class="gp-history"><span class="market-finish-label">${escapeHtml(rotulo)}</span>
      <div class="price-history-chart">
        <div class="price-history-plot">
          <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${escapeAttribute(rotulo)}">${linhas}</svg>
        </div>
        <div class="price-history-meta"><span>${escapeHtml(fmtDay(datas[iMin]))}</span><span>${escapeHtml(fmtDay(datas[iMax]))}</span></div>
      </div>
      <div class="cp-legend">${legenda}</div></div>`;
    // Antes da nota de fonte: ela vale pra tabela E pro gráfico.
    const fonte = section.querySelector(".market-source");
    if (fonte) fonte.insertAdjacentHTML("beforebegin", html); else section.insertAdjacentHTML("beforeend", html);
  }

  // Preço da COMUNIDADE: as duas séries mensais (cadastrados × vendas) da
  // variante aberta. mine: as linhas da RPC que são dela, só carta crua. A
  // seção nasce escondida e só aparece quando há o que desenhar.
  function comunidade(section, mine) {
    const cur = getCurrency();
    const conv = (brl) => { const r = convertMoney(brl, "BRL", cur); return r == null ? brl : r; };
    const serie = (kind) => {
      const byMonth = new Map();
      mine.filter((r) => r.kind === kind).forEach((r) => {
        // Mesma variante pode ter várias condições no mês; a série do card é a
        // NM quando existe, senão a de mais contribuições (mais representativa).
        const prev = byMonth.get(r.month);
        const melhor = !prev || r.cond === DEFAULT_CONDITION || (prev.cond !== DEFAULT_CONDITION && r.n > prev.n);
        if (melhor) byMonth.set(r.month, r);
      });
      return [...byMonth.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0])))
        .map(([month, r]) => ({ month, v: conv(Number(r.median) || 0), n: Number(r.n) || 0 }));
    };
    const listed = serie("listed");
    const sold = serie("sold");
    if (!listed.length && !sold.length) return;

    const meses = [...new Set([].concat(listed, sold).map((p) => p.month))].sort();
    const todos = [].concat(listed, sold).map((p) => p.v).filter((x) => x > 0);
    let mn = Math.min.apply(null, todos), mx = Math.max.apply(null, todos);
    if (!(mx > 0)) return;
    if (mn === mx) { mn *= 0.95; mx = mx * 1.05 || 1; }
    const W = 560, H = 120, P = 6;
    const X = (m) => P + (meses.length < 2 ? (W - 2 * P) / 2 : (meses.indexOf(m) / (meses.length - 1)) * (W - 2 * P));
    const Y = (val) => H - P - ((val - mn) / (mx - mn)) * (H - 2 * P);
    // Um ponto só não vira linha: marca com círculo pra não sumir do gráfico.
    const path = (pts, color) => {
      if (!pts.length) return "";
      if (pts.length === 1) return `<circle cx="${X(pts[0].month).toFixed(1)}" cy="${Y(pts[0].v).toFixed(1)}" r="4" fill="${color}"/>`;
      return `<polyline points="${pts.map((p) => `${X(p.month).toFixed(1)},${Y(p.v).toFixed(1)}`).join(" ")}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`;
    };
    const C_LISTED = "#7aa2ff", C_SOLD = "#34d399";
    const fmtMonth = (s) => { const m = /^(\d{4})-(\d{2})/.exec(s); return m ? `${m[2]}/${m[1].slice(2)}` : s; };
    const ultimo = (pts) => (pts.length ? pts[pts.length - 1] : null);
    const legenda = (rot, color, pts) => {
      const u = ultimo(pts);
      if (!u) return "";
      return `<span class="cp-leg"><span class="cp-dot" style="background:${color}"></span>${escapeHtml(rot)}`
        + `<strong>${escapeHtml(formatMoney(cur, u.v))}</strong>`
        + `<span class="cp-n">${escapeHtml(t("community.fromN", { n: u.n }))}</span></span>`;
    };

    const h = tagDoTitulo();
    section.innerHTML = `<div class="market-quote-head"><${h}>${escapeHtml(t("community.title"))}</${h}>
        <span class="cp-hint" title="${escapeAttribute(t("community.hint"))}">?</span></div>
      <div class="price-history-chart">
        <div class="price-history-plot">
          <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${escapeAttribute(t("community.title"))}">
            ${path(listed, C_LISTED)}${path(sold, C_SOLD)}
          </svg>
        </div>
        <div class="price-history-meta"><span>${escapeHtml(fmtMonth(meses[0]))}</span><span>${escapeHtml(fmtMonth(meses[meses.length - 1]))}</span></div>
      </div>
      <div class="cp-legend">${legenda(t("community.listed"), C_LISTED, listed)}${legenda(t("community.sold"), C_SOLD, sold)}</div>`;
    section.hidden = false;
  }

  window.TCGGraficoPreco = { preco, graduadas, comunidade };
})();
