// Gráficos do /admin (e do portal da loja, parceiro.html): SVG e HTML desenhados à
// mão, sem biblioteca, como o resto do site. Saíram do arquivo das abas em
// 2026-12-25 (/admin 2.0): o Painel de entrada só precisa disto, e as abas
// (280 KB) passaram a descer só quando uma categoria abre.
//
// Cor vem das variáveis do tema; a cor de cada jogo é a da marca no resto do site.
(function () {
  "use strict";

  // ── Gráficos (puros: entram números, sai string SVG/HTML) ─────────────────
  // Nada aqui lê a página: os testes (tests/admin-charts.test.mjs e cia.)
  // carregam só este arquivo e exercitam tudo via window.TCGAdminCharts.
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function fmt(n) { return n == null ? "—" : Number(n).toLocaleString("pt-BR"); }
  function pct(n, d) { return d ? `${(100 * n / d).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—"; }
  // Paleta neutra pra categorias que não são jogo (dispositivo, idioma…).
  const PALETTE = ["#dc2626", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#65a30d", "#9aa3ae", "#7a4a2b"];
  const colorAt = (i) => PALETTE[i % PALETTE.length];

  // Treemap "squarified" (Bruls, Huizing & van Wijk): cada retângulo tem área
  // proporcional ao valor e a razão de aspecto fica perto de 1. Devolve
  // [{i, x, y, w, h}] no mesmo índice dos valores de entrada (zeros somem).
  function squarify(values, x, y, w, h) {
    const total = values.reduce((s, v) => s + (v > 0 ? v : 0), 0);
    const out = [];
    if (!(total > 0) || !(w > 0) || !(h > 0)) return out;
    const items = values.map((v, i) => ({ i, a: v > 0 ? (v / total) * w * h : 0 })).filter((o) => o.a > 0);
    items.sort((a, b) => b.a - a.a);
    let rx = x, ry = y, rw = w, rh = h;
    const worst = (row, len) => {
      const s = row.reduce((t, o) => t + o.a, 0);
      const mx = Math.max(...row.map((o) => o.a)), mn = Math.min(...row.map((o) => o.a));
      return Math.max((len * len * mx) / (s * s), (s * s) / (len * len * mn));
    };
    const layoutRow = (row) => {
      const s = row.reduce((t, o) => t + o.a, 0);
      if (rw >= rh) {
        const cw = s / rh; let cy = ry;
        row.forEach((o) => { const ch = o.a / cw; out.push({ i: o.i, x: rx, y: cy, w: cw, h: ch }); cy += ch; });
        rx += cw; rw -= cw;
      } else {
        const ch = s / rw; let cx = rx;
        row.forEach((o) => { const cw = o.a / ch; out.push({ i: o.i, x: cx, y: ry, w: cw, h: ch }); cx += cw; });
        ry += ch; rh -= ch;
      }
    };
    let row = [];
    items.forEach((o) => {
      const len = Math.max(1e-9, Math.min(rw, rh));
      if (row.length && worst(row, len) < worst(row.concat(o), len)) { layoutRow(row); row = [o]; }
      else row.push(o);
    });
    if (row.length) layoutRow(row);
    return out;
  }

  // Mosaico: items = [{label, value, color, hint}]. Rótulo só cabe quando o
  // retângulo é grande o bastante; o resto fica no <title> (hover) e na legenda.
  function treemap(items, opts) {
    const o = Object.assign({ w: 640, h: 320, gap: 3 }, opts || {});
    const rects = squarify(items.map((it) => Number(it.value) || 0), 0, 0, o.w, o.h);
    if (!rects.length) return `<p class="admin-empty">Sem dados no período.</p>`;
    const total = items.reduce((s, it) => s + (Number(it.value) || 0), 0);
    const cells = rects.map((r) => {
      const it = items[r.i];
      const g = o.gap / 2;
      const w = Math.max(0, r.w - o.gap), h = Math.max(0, r.h - o.gap);
      const fill = it.color || colorAt(r.i);
      const ink = it.text || "#fff";
      const cabe = w > Math.max(56, String(it.label).length * 7.2 + 12);
      const label = cabe && h > 26 ? `<text x="${(r.x + g + 6).toFixed(1)}" y="${(r.y + g + 16).toFixed(1)}" class="adm-tm-label" fill="${esc(ink)}">${esc(it.label)}</text>` : "";
      const val = cabe && h > 42 ? `<text x="${(r.x + g + 6).toFixed(1)}" y="${(r.y + g + 32).toFixed(1)}" class="adm-tm-val" fill="${esc(ink)}">${esc(fmt(it.value))} · ${esc(pct(it.value, total))}</text>` : "";
      return `<g><rect x="${(r.x + g).toFixed(1)}" y="${(r.y + g).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${esc(fill)}"><title>${esc(it.label)}: ${esc(fmt(it.value))} (${esc(pct(it.value, total))})${it.hint ? " · " + esc(it.hint) : ""}</title></rect>${label}${val}</g>`;
    }).join("");
    return `<div class="adm-treemap"><svg viewBox="0 0 ${o.w} ${o.h}" role="img" aria-label="${esc(o.aria || "Mosaico")}">${cells}</svg></div>`;
  }

  // Um todo dividido em partes (2026-11-10, no lugar da rosca): uma barra fina
  // segmentada em cima e a lista embaixo, com o nome INTEIRO, o número e a %.
  // A rosca cortava o rótulo ("Toque (…", "Portug…") pra caber ao lado do
  // círculo, e fatia de 2% contra fatia de 3% não se compara em arco. A lista
  // é a legenda e a tabela ao mesmo tempo. items = [{label, value, color}].
  function segmentos(items, opts) {
    const o = Object.assign({ aria: "Proporção" }, opts || {});
    const its = (items || []).map((it, i) => ({ label: it.label, v: Number(it.value) || 0, color: it.color || colorAt(i) })).filter((it) => it.v > 0);
    const total = its.reduce((t, it) => t + it.v, 0);
    if (!(total > 0)) return `<p class="admin-empty">Sem dados no período.</p>`;
    const barra = its.map((it) => `<span style="flex-grow:${it.v};background:${esc(it.color)}" title="${esc(`${it.label}: ${fmt(it.v)} (${pct(it.v, total)})`)}"></span>`).join("");
    const lista = its.map((it) => `<li><span class="adm-swatch" style="background:${esc(it.color)}"></span><span class="adm-legend-label">${esc(it.label)}</span><span class="adm-legend-val">${esc(fmt(it.v))}</span><span class="adm-legend-pct">${esc(pct(it.v, total))}</span></li>`).join("");
    return `<div class="adm-partes"><div class="adm-seg-bar" role="img" aria-label="${esc(o.aria)}">${barra}</div><ul class="adm-legend">${lista}</ul></div>`;
  }
  // Até 6 partes, a barra segmentada; acima disso as fatias viram lascas e o
  // que se quer é comparar — aí é ranking em barras, da maior pra menor.
  function partes(items, opts) {
    const its = (items || []).filter((it) => Number(it.value) > 0);
    if (its.length <= 6) return segmentos(its, opts);
    const total = its.reduce((t, it) => t + Number(it.value), 0);
    return hbars(its.slice().sort((x, y) => y.value - x.value).map((it, i) => ({ label: it.label, value: it.value, color: it.color || colorAt(i), sub: pct(it.value, total) })));
  }

  // Barras por dia, empilhadas: gente (accent) embaixo, robô (cinza) em cima.
  function dailyBars(daily, opts) {
    const o = Object.assign({ w: 720, h: 200, keyA: "views", keyB: "bots", labelA: "Gente", labelB: "Robôs", classA: "adm-bar-a", swatchA: "adm-swatch-a" }, opts || {});
    if (!daily || !daily.length) return `<p class="admin-empty">Sem pageviews registrados ainda.</p>`;
    const P = { l: 40, r: 8, t: 10, b: 22 };
    const iw = o.w - P.l - P.r, ih = o.h - P.t - P.b, n = daily.length;
    const max = Math.max(1, ...daily.map((d) => (Number(d[o.keyA]) || 0) + (Number(d[o.keyB]) || 0)));
    const bw = iw / n;
    const y = (v) => P.t + ih - (v / max) * ih;
    const grid = [0.5, 1].map((f) => {
      const v = Math.round(max * f);
      return `<line x1="${P.l}" x2="${o.w - P.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="adm-grid"/><text x="${P.l - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="adm-axis">${esc(fmt(v))}</text>`;
    }).join("");
    const step = n > 45 ? 14 : n > 14 ? 7 : 1;
    const bars = daily.map((d, i) => {
      const a = Number(d[o.keyA]) || 0, b = Number(d[o.keyB]) || 0;
      const x = P.l + i * bw + 1, w = Math.max(1, bw - 2);
      const ya = y(a), yb = y(a + b);
      const t = `<title>${esc(d.day)}: ${esc(fmt(a))} ${esc(o.labelA.toLowerCase())} · ${esc(fmt(b))} ${esc(o.labelB.toLowerCase())}${d.visitors != null ? ` · ${esc(fmt(d.visitors))} visitantes` : ""}</title>`;
      const lab = (i % step === 0 || i === n - 1) && (n <= 14 || i % step === 0)
        ? `<text x="${(x + w / 2).toFixed(1)}" y="${o.h - 6}" text-anchor="middle" class="adm-axis">${esc(String(d.day).slice(5))}</text>` : "";
      return `<g>${t}<rect x="${x.toFixed(1)}" y="${ya.toFixed(1)}" width="${w.toFixed(1)}" height="${(P.t + ih - ya).toFixed(1)}" rx="2" class="${esc(o.classA)}"/>${b > 0 ? `<rect x="${x.toFixed(1)}" y="${yb.toFixed(1)}" width="${w.toFixed(1)}" height="${(ya - yb).toFixed(1)}" rx="2" class="adm-bar-b"/>` : ""}${lab}</g>`;
    }).join("");
    return `<div class="admin-chart adm-chart-tall"><svg viewBox="0 0 ${o.w} ${o.h}" role="img" aria-label="${esc(o.aria || "Por dia")}">${grid}${bars}</svg></div>
      <ul class="adm-legend adm-legend-row"><li><span class="adm-swatch ${esc(o.swatchA)}"></span>${esc(o.labelA)}</li>${o.keyB && o.keyB !== "__none" ? `<li><span class="adm-swatch adm-swatch-b"></span>${esc(o.labelB)}</li>` : ""}</ul>`;
  }

  // Linhas: series = [{key, label, color}] sobre a mesma série diária.
  // v3: `marcos` (os mesmos do serieTempo) desenha as linhas verticais.
  function lines(daily, series, opts) {
    const o = Object.assign({ w: 720, h: 160, marcos: null }, opts || {});
    if (!daily || !daily.length) return `<p class="admin-empty">Sem dados no período.</p>`;
    const P = { l: 40, r: 8, t: o.marcos && o.marcos.length ? 24 : 10, b: 22 };
    const iw = o.w - P.l - P.r, ih = o.h - P.t - P.b, n = daily.length;
    const max = Math.max(1, ...daily.map((d) => Math.max(...series.map((s) => Number(d[s.key]) || 0))));
    const x = (i) => P.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
    const y = (v) => P.t + ih - (v / max) * ih;
    const grid = [0.5, 1].map((f) => {
      const v = Math.round(max * f);
      return `<line x1="${P.l}" x2="${o.w - P.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="adm-grid"/><text x="${P.l - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="adm-axis">${esc(fmt(v))}</text>`;
    }).join("");
    const paths = series.map((s, si) => {
      const pts = daily.map((d, i) => `${x(i).toFixed(1)},${y(Number(d[s.key]) || 0).toFixed(1)}`).join(" ");
      const dots = daily.map((d, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(Number(d[s.key]) || 0).toFixed(1)}" r="2.5" fill="${esc(s.color || colorAt(si))}"><title>${esc(d.day)}: ${esc(fmt(d[s.key]))} ${esc(s.label.toLowerCase())}</title></circle>`).join("");
      return `<polyline points="${pts}" fill="none" stroke="${esc(s.color || colorAt(si))}" stroke-width="2" stroke-linejoin="round"/>${dots}`;
    }).join("");
    const step = n > 45 ? 14 : n > 14 ? 7 : 1;
    const labs = daily.map((d, i) => (i % step === 0 || (n <= 14 && i === n - 1)) ? `<text x="${x(i).toFixed(1)}" y="${o.h - 6}" text-anchor="middle" class="adm-axis">${esc(String(d.day).slice(5))}</text>` : "").join("");
    const legend = series.map((s, si) => `<li><span class="adm-swatch" style="background:${esc(s.color || colorAt(si))}"></span>${esc(s.label)}</li>`).join("");
    const mk = marcosSvg(o.marcos, daily.map((d) => d.day), x, P.t, P.t + ih);
    return `<div class="admin-chart adm-chart-tall"><svg viewBox="0 0 ${o.w} ${o.h}" role="img" aria-label="${esc(o.aria || "Linhas")}">${grid}${paths}${mk.svg}${labs}</svg></div><ul class="adm-legend adm-legend-row">${legend}</ul>${mk.lista}`;
  }
  // Marcos num gráfico de tempo: linha vertical tracejada no dia, um número
  // num círculo em cima e a lista numerada embaixo (texto no SVG embolaria
  // com dois marcos perto). Marco fora dos dias do gráfico não aparece.
  function marcosSvg(marcos, dias, cx, topo, chao) {
    const idx = new Map((dias || []).map((d, i) => [String(d).slice(0, 10), i]));
    const ms = (marcos || []).map((m) => ({ m, i: idx.get(String(m.day).slice(0, 10)) })).filter((x) => x.i != null)
      .map((x, k) => Object.assign(x, { k: k + 1 }));
    if (!ms.length) return { svg: "", lista: "" };
    const svg = ms.map(({ m, i, k }) => {
      const xx = cx(i).toFixed(1);
      return `<g class="adm-st-marco" data-tipo="${esc(m.tipo || "outro")}"><title>${esc(diaCurto(m.day))} · ${esc(m.texto)}</title><line x1="${xx}" x2="${xx}" y1="${topo - 2}" y2="${chao}"/><circle cx="${xx}" cy="${topo - 11}" r="8.5"/><text x="${xx}" y="${(topo - 7.5).toFixed(1)}" text-anchor="middle">${k}</text></g>`;
    }).join("");
    const lista = `<ol class="adm-marcos">${ms.map(({ m, k }) => `<li data-tipo="${esc(m.tipo || "outro")}"><b>${k}</b><span>${esc(diaCurto(m.day))}</span>${esc(m.texto)}</li>`).join("")}</ol>`;
    return { svg, lista };
  }

  // Colunas simples (hora do dia, dia da semana): items = [{label, value}].
  function columns(items, opts) {
    const o = Object.assign({ w: 480, h: 120 }, opts || {});
    if (!items || !items.length) return `<p class="admin-empty">Sem dados no período.</p>`;
    const P = { l: 6, r: 6, t: 8, b: 18 };
    const iw = o.w - P.l - P.r, ih = o.h - P.t - P.b, n = items.length;
    const max = Math.max(1, ...items.map((it) => Number(it.value) || 0));
    const bw = iw / n;
    const cols = items.map((it, i) => {
      const v = Number(it.value) || 0, hh = (v / max) * ih;
      // Teto de 24 na largura: com 7 colunas (dia da semana) cada barra
      // enchia a faixa e o gráfico virava sete blocos pretos.
      const w = Math.min(24, Math.max(1, bw - 2)), x = P.l + i * bw + (bw - w) / 2;
      const lab = (n <= 8 || i % 3 === 0) ? `<text x="${(x + w / 2).toFixed(1)}" y="${o.h - 5}" text-anchor="middle" class="adm-axis">${esc(it.label)}</text>` : "";
      return `<g><title>${esc(it.title || it.label)}: ${esc(fmt(v))}</title><rect x="${x.toFixed(1)}" y="${(P.t + ih - hh).toFixed(1)}" width="${w.toFixed(1)}" height="${hh.toFixed(1)}" rx="2" class="adm-bar-a"/>${lab}</g>`;
    }).join("");
    return `<div class="admin-chart adm-chart-short"><svg viewBox="0 0 ${o.w} ${o.h}" role="img" aria-label="${esc(o.aria || "Colunas")}">${cols}</svg></div>`;
  }

  // Barras horizontais em HTML (ranking): items = [{label, value, color, href, sub}].
  function hbars(items, opts) {
    const o = Object.assign({ max: null, suffix: "" }, opts || {});
    if (!items || !items.length) return `<p class="admin-empty">Sem dados no período.</p>`;
    const max = o.max || Math.max(1, ...items.map((it) => Number(it.value) || 0));
    return `<ul class="adm-hbars">${items.map((it, i) => {
      const v = Number(it.value) || 0;
      const label = it.href ? `<a href="${esc(it.href)}">${esc(it.label)}</a>` : esc(it.label);
      return `<li><span class="adm-hbar-label">${label}${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</span><span class="adm-hbar-track"><span class="adm-hbar-fill" style="width:${((100 * v) / max).toFixed(1)}%;background:${esc(it.color || "var(--accent)")}"></span></span><span class="adm-hbar-val">${esc(fmt(v))}${esc(o.suffix)}</span></li>`;
    }).join("")}</ul>`;
  }

  // Funil: cada passo mostra o valor e a % em relação ao primeiro.
  function funnel(steps) {
    if (!steps || !steps.length) return "";
    const base = Number(steps[0].value) || 0;
    return `<ol class="adm-funnel">${steps.map((s, i) => {
      const v = Number(s.value) || 0;
      const w = base ? Math.max(4, (100 * v) / base) : 0;
      return `<li><span class="adm-funnel-bar" style="width:${w.toFixed(1)}%;background:${esc(s.color || colorAt(i))}"></span><span class="adm-funnel-txt"><strong>${esc(fmt(v))}</strong> ${esc(s.label)} <em>${esc(pct(v, base))}</em>${s.hint ? `<small>${esc(s.hint)}</small>` : ""}</span></li>`;
    }).join("")}</ol>`;
  }

  // ── Helpers puros do v2 (testados em tests/admin-charts.test.mjs) ─────────
  // Página de uma lista: nunca devolve página fora do intervalo, mesmo quando
  // a lista encolheu (troca de período) e a página guardada ficou grande.
  function pageSlice(rows, page, per) {
    const n = (rows || []).length, p = Math.max(1, per || 10);
    const pages = Math.max(1, Math.ceil(n / p));
    const pg = Math.min(Math.max(1, Math.floor(page) || 1), pages);
    const from = n ? (pg - 1) * p : 0, to = Math.min(n, pg * p);
    return { rows: (rows || []).slice(from, to), page: pg, pages, from: n ? from + 1 : 0, to, total: n };
  }

  // CSV com separador ";" e BOM: é o que o Excel em pt-BR abre certo com um
  // duplo clique (com "," e sem BOM, vira uma coluna só e acento quebra).
  function toCsv(rows, cols) {
    const cel = (v) => {
      const t = v == null ? "" : String(v);
      return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const head = cols.map((c) => cel(c.t)).join(";");
    const body = (rows || []).map((r) => cols.map((c) => cel(typeof c.k === "function" ? c.k(r) : r[c.k])).join(";"));
    return "\ufeff" + [head].concat(body).join("\r\n");
  }

  // Série diária (metrics_daily) → um ponto por MÊS. Estoques (MAU, contas,
  // colecionadores, cópias) valem o ÚLTIMO dia do mês com dado; fluxos
  // (ativações, cliques, contas novas) somam. Crescimento é mês contra mês
  // anterior, no estoque — é a conta que investidor faz.
  function monthly(serie) {
    const ESTOQUE = ["mau", "mau_users", "contas", "colecionadores", "copias", "valor_catalogado"];
    const FLUXO = ["novos", "contas_novas", "ativacoes", "cliques_loja", "cartas_add", "scans", "shares_criados", "valor_encaminhado"];
    const meses = new Map();
    (serie || []).forEach((d) => {
      const m = String(d.day || "").slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(m)) return;
      const o = meses.get(m) || { mes: m, dias: 0 };
      o.dias += 1;
      ESTOQUE.forEach((k) => { if (d[k] != null) o[k] = Number(d[k]) || 0; });
      FLUXO.forEach((k) => { o[k] = (o[k] || 0) + (Number(d[k]) || 0); });
      meses.set(m, o);
    });
    const out = Array.from(meses.values()).sort((a, b) => (a.mes < b.mes ? -1 : 1));
    out.forEach((o, i) => {
      const ant = out[i - 1];
      o.cresc_mau = ant && ant.mau ? (o.mau - ant.mau) / ant.mau : null;
    });
    return out;
  }

  // ── Kit para parceiros (2026-09-29) ───────────────────────────────────────
  // Teto "redondo" pro eixo Y: 5.214 → 6.000, não 10.000 (com passos 1-2-5 o
  // gráfico ficava com metade da altura vazia) nem 5.214 (a grade do meio
  // cairia em 2.607, número que ninguém lê).
  function niceMax(v) {
    if (!(v > 0)) return 1;
    const mag = Math.pow(10, Math.floor(Math.log10(v)));
    const passo = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((f) => f * mag >= v - 1e-9);
    return passo * mag;
  }
  // As marcas do eixo Y: o teto em partes iguais de número inteiro. Cortado sempre ao meio,
  // o teto 3 riscava a linha em 1,5 e escrevia "2" (Aberturas por dia do scanner,
  // 2026-12-27), e a barra do dia com 2 passava por cima da linha do 2.
  function marcasDoEixo(max) {
    const n = [2, 3, 5].find((k) => Number.isInteger(max / k)) || 1;
    return Array.from({ length: n + 1 }, (_, i) => (max * i) / n);
  }

  // Número curto pra cartão de destaque: "4,36 mi", "612 mil" (três dígitos
  // significativos). Abaixo de 100 mil fica exato (5.214 visitantes convence
  // mais que "5,21 mil"). `moeda` prefixa R$ — e aí o corte é em 10 mil:
  // "R$ 98,2 mil" lê melhor que "R$ 98.200" num cartão estreito.
  function compacto(n, moeda) {
    if (n == null || !isFinite(n)) return "—";
    const v = Number(n);
    const corte = moeda ? 1e4 : 1e5;
    const txt = Math.abs(v) < corte ? fmt(Math.round(v))
      : new Intl.NumberFormat("pt-BR", { notation: "compact", maximumSignificantDigits: 3 }).format(v);
    return (moeda ? "R$ " : "") + txt.replace(/\s/g, " ");
  }

  // Área (kit): série diária [{day, v}] → SVG com a área clara, a linha por
  // cima e o último ponto marcado com o valor. X rotulado no dia 1 de cada
  // mês; Y com três linhas de grade no teto redondo. Pontos sem valor saem.
  function area(pontos, opts) {
    const o = Object.assign({ w: 680, h: 190, cor: "#dc2626", aria: "Série no tempo" }, opts || {});
    const pts = (pontos || []).filter((p) => p && p.v != null && isFinite(p.v));
    if (pts.length < 2) return "";
    const P = { l: 40, r: 16, t: 16, b: 24 };
    const iw = o.w - P.l - P.r, ih = o.h - P.t - P.b, n = pts.length;
    const max = niceMax(Math.max(...pts.map((p) => Number(p.v))));
    const x = (i) => P.l + (i / (n - 1)) * iw;
    const y = (v) => P.t + ih - (Math.max(0, Number(v)) / max) * ih;
    const chao = (P.t + ih).toFixed(1);
    const linha = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join("");
    const grade = marcasDoEixo(max).map((v) => {
      const yy = y(v).toFixed(1);
      return `<line x1="${P.l}" x2="${o.w - P.r}" y1="${yy}" y2="${yy}" class="adm-grid"/><text x="${P.l - 8}" y="${(Number(yy) + 3.5).toFixed(1)}" text-anchor="end" class="adm-axis">${esc(compacto(v))}</text>`;
    }).join("");
    const meses = pts.map((p, i) => [p, i]).filter(([p]) => String(p.day).slice(8, 10) === "01").map(([p, i]) => {
      const nome = new Date(`${String(p.day).slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
      return `<line x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${chao}" y2="${(P.t + ih + 4).toFixed(1)}" class="adm-grid"/><text x="${x(i).toFixed(1)}" y="${o.h - 6}" text-anchor="middle" class="adm-axis">${esc(nome)}</text>`;
    }).join("");
    const ult = pts[n - 1], ux = x(n - 1), uy = y(ult.v);
    // Último valor em cima do ponto; se o ponto está no teto do eixo, embaixo
    // (em cima ele sairia da caixa e o PDF cortaria o número).
    const ly = uy - 10 < 14 ? uy + 20 : uy - 10;
    return `<svg class="adm-kit-area" viewBox="0 0 ${o.w} ${o.h}" role="img" aria-label="${esc(o.aria)}">${grade}${meses}`
      + `<path d="${linha}L${ux.toFixed(1)} ${chao}L${x(0).toFixed(1)} ${chao}Z" fill="${esc(o.cor)}" fill-opacity="0.1"/>`
      + `<path d="${linha}" fill="none" stroke="${esc(o.cor)}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`
      + `<circle cx="${ux.toFixed(1)}" cy="${uy.toFixed(1)}" r="4.5" fill="${esc(o.cor)}" stroke="#fff" stroke-width="2"/>`
      + `<text x="${(ux - 8).toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="end" class="adm-kit-area-ult">${esc(fmt(ult.v))}</text></svg>`;
  }

  // ── v3: régua, média, marcos, calor, caminhos (2026-10-09) ───────────────
  // Variação de b pra a, em fração. Sem base (b = 0) é null: "+∞%" não diz
  // nada; quem desenha mostra "novo" quando a > 0.
  function variacao(a, b) {
    const x = Number(a) || 0, y = Number(b) || 0;
    return y > 0 ? (x - y) / y : null;
  }
  const sinal = (x) => (x == null ? "—" : `${x >= 0 ? "+" : "−"}${Math.abs(100 * x).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
  const SETA = {
    sobe: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>`,
    desce: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="M6 13l6 6 6-6"/></svg>`
  };
  // Selo da variação contra o período anterior. `ruim` inverte a cor (erro
  // que sobe é vermelho). Abaixo de 2% é "igual": oscilação, não notícia.
  function deltaChip(a, b, ruim) {
    const v = variacao(a, b);
    if (v == null) return Number(a) > 0 ? `<span class="adm-delta adm-delta-novo">novo</span>` : "";
    const igual = Math.abs(v) < 0.02;
    const cls = igual ? "adm-delta-igual" : (v > 0) !== !!ruim ? "adm-delta-bom" : "adm-delta-ruim";
    return `<span class="adm-delta ${cls}">${igual ? "" : v > 0 ? SETA.sobe : SETA.desce}${esc(sinal(v))}</span>`;
  }
  // Média móvel de k dias olhando pra TRÁS (o ponto de hoje não espera o
  // futuro). Os primeiros k−1 pontos usam o que há, senão a linha começaria
  // uma semana depois das barras. É o que tira o serrilhado de dia útil ×
  // fim de semana e deixa a tendência à vista.
  function mediaMovel(vals, k) {
    const n = Math.max(1, Math.floor(k) || 7), v = (vals || []).map((x) => Number(x) || 0), out = [];
    let soma = 0;
    v.forEach((x, i) => {
      soma += x;
      if (i >= n) soma -= v[i - n];
      out.push(soma / Math.min(i + 1, n));
    });
    return out;
  }
  // O que mais mudou entre os dois períodos, pelo IMPACTO (a − b), não pela
  // porcentagem: 1 → 4 é "+300%" e não muda nada; 400 → 520 muda. `min` corta
  // o recorte pequeno demais pra conclusão (o maior dos dois tem de passar);
  // e a mudança tem de ser de 10%+ e 3+ unidades — 39 → 38 é ruído.
  function movimentos(lista, opts) {
    const o = Object.assign({ min: 10, n: 3, rel: 0.1, abs: 3 }, opts || {});
    const xs = (lista || []).map((x) => ({ k: x.k, a: Number(x.a) || 0, b: Number(x.b) || 0 }))
      .filter((x) => x.k != null && Math.max(x.a, x.b) >= o.min && Math.abs(x.a - x.b) >= o.abs
        && Math.abs(x.a - x.b) >= o.rel * Math.max(x.a, x.b))
      .map((x) => Object.assign(x, { d: x.a - x.b, v: variacao(x.a, x.b) }));
    return {
      sobe: xs.filter((x) => x.d > 0).sort((p, q) => q.d - p.d).slice(0, o.n),
      desce: xs.filter((x) => x.d < 0).sort((p, q) => p.d - q.d).slice(0, o.n)
    };
  }
  // Data curta pt-BR de "2026-10-09" (sem fuso: meio-dia não vira ontem).
  function diaCurto(day) {
    const s = String(day || "").slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : s;
  }
  // Mini-gráfico do cartão: a linha do período e, tracejada atrás, a do
  // anterior. Sem eixo nem número — é forma, o número está no cartão.
  function sparkline(vals, opts) {
    const o = Object.assign({ w: 160, h: 36, cor: "var(--accent)", fantasma: null }, opts || {});
    const v = (vals || []).map((x) => Number(x) || 0);
    if (v.length < 2) return "";
    const fz = Array.isArray(o.fantasma) && o.fantasma.length === v.length ? o.fantasma.map((x) => Number(x) || 0) : null;
    const max = Math.max(1, ...v, ...(fz || []));
    const x = (i) => 2 + (i / (v.length - 1)) * (o.w - 4);
    const y = (val) => o.h - 3 - (val / max) * (o.h - 6);
    const linha = (arr) => arr.map((val, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(val).toFixed(1)}`).join("");
    const u = v.length - 1;
    return `<svg class="adm-spark" viewBox="0 0 ${o.w} ${o.h}" aria-hidden="true" focusable="false">${fz ? `<path d="${linha(fz)}" class="adm-spark-ant"/>` : ""}<path d="${linha(v)}" fill="none" stroke="${esc(o.cor)}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(u).toFixed(1)}" cy="${y(v[u]).toFixed(1)}" r="2.6" fill="${esc(o.cor)}"/></svg>`;
  }
  // Série no tempo COM RÉGUA: barras do período, a média de 7 dias por cima,
  // o período anterior como linha tracejada alinhada dia a dia e os marcos
  // (campanha, deploy…) numerados em cima, com a lista embaixo. pontos =
  // [{day, v}]; fantasma = [v] do mesmo tamanho; marcos = [{day, texto, tipo}].
  function serieTempo(pontos, opts) {
    const o = Object.assign({ w: 960, h: 240, media: true, fantasma: null, marcos: [], fmtv: fmt, aria: "Série no tempo", rotulo: "Período" }, opts || {});
    const pts = (pontos || []).filter((p) => p && p.day);
    if (!pts.length) return `<p class="admin-empty">Sem dados no período.</p>`;
    const P = { l: 46, r: 10, t: 24, b: 24 };
    const iw = o.w - P.l - P.r, ih = o.h - P.t - P.b, n = pts.length;
    const vals = pts.map((p) => Number(p.v) || 0);
    const fz = Array.isArray(o.fantasma) && o.fantasma.length === n ? o.fantasma.map((x) => Number(x) || 0) : null;
    const mm = o.media && n >= 7 ? mediaMovel(vals, 7) : null;
    const max = niceMax(Math.max(1, ...vals, ...(fz || [])));
    const bw = iw / n;
    const cx = (i) => P.l + i * bw + bw / 2;
    const y = (v) => P.t + ih - (Math.max(0, v) / max) * ih;
    const grade = marcasDoEixo(max).map((v) => {
      const yy = y(v).toFixed(1);
      return `<line x1="${P.l}" x2="${o.w - P.r}" y1="${yy}" y2="${yy}" class="adm-grid"/><text x="${P.l - 6}" y="${(Number(yy) + 3.5).toFixed(1)}" text-anchor="end" class="adm-axis">${esc(compacto(v))}</text>`;
    }).join("");
    const barras = pts.map((p, i) => {
      const yy = y(vals[i]), w = Math.max(1, bw - (n > 60 ? 1 : 2));
      return `<rect x="${(P.l + i * bw + (bw - w) / 2).toFixed(1)}" y="${yy.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(0, P.t + ih - yy).toFixed(1)}" rx="2" class="adm-st-bar${mm ? " adm-st-fraca" : ""}"><title>${esc(diaCurto(p.day))}: ${esc(o.fmtv(vals[i]))}${mm ? ` · média 7d ${esc(o.fmtv(Math.round(mm[i] * 10) / 10))}` : ""}${fz ? ` · período anterior ${esc(o.fmtv(fz[i]))}` : ""}</title></rect>`;
    }).join("");
    const caminho = (arr) => arr.map((v, i) => `${i ? "L" : "M"}${cx(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
    const mk = marcosSvg(o.marcos, pts.map((p) => p.day), cx, P.t, P.t + ih);
    const passo = n > 60 ? 14 : n > 20 ? 7 : n > 10 ? 2 : 1;
    const eixo = pts.map((p, i) => ((n - 1 - i) % passo === 0 ? `<text x="${cx(i).toFixed(1)}" y="${o.h - 6}" text-anchor="middle" class="adm-axis">${esc(diaCurto(p.day))}</text>` : "")).join("");
    const leg = [`<li><span class="adm-swatch adm-swatch-a"></span>${esc(o.rotulo)}</li>`]
      .concat(mm ? [`<li><span class="adm-leg-linha"></span>Média de 7 dias</li>`] : [])
      .concat(fz ? [`<li><span class="adm-leg-linha adm-leg-ant"></span>Período anterior</li>`] : []).join("");
    return `<div class="admin-chart adm-chart-tall"><svg viewBox="0 0 ${o.w} ${o.h}" role="img" aria-label="${esc(o.aria)}">${grade}${barras}${fz ? `<path d="${caminho(fz)}" class="adm-st-ant"/>` : ""}${mm ? `<path d="${caminho(mm)}" class="adm-st-media"/>` : ""}${mk.svg}${eixo}</svg></div><ul class="adm-legend adm-legend-row">${leg}</ul>${mk.lista}`;
  }
  // Mapa de calor hora × dia da semana: [{dow, h, n}] → grade 7 × 24 com a
  // semana começando na segunda. A intensidade é n ÷ o maior; o número
  // exato fica no title (passar o dedo/mouse).
  function mapaCalor(celulas, opts) {
    const o = Object.assign({ unidade: "páginas" }, opts || {});
    const NOMES = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
    const m = new Map();
    let max = 0;
    (celulas || []).forEach((c) => {
      const k = (Number(c.dow) || 0) * 24 + (Number(c.h) || 0);
      m.set(k, (m.get(k) || 0) + (Number(c.n) || 0));
      max = Math.max(max, m.get(k));
    });
    if (!max) return `<p class="admin-empty">Sem dados no período.</p>`;
    const cab = `<span></span>${Array.from({ length: 24 }, (_, h) => `<span class="adm-calor-h">${h % 3 === 0 ? `${h}h` : ""}</span>`).join("")}`;
    const linhas = [1, 2, 3, 4, 5, 6, 0].map((d) => `<span class="adm-calor-d">${NOMES[d]}</span>${Array.from({ length: 24 }, (_, h) => {
      const n = m.get(d * 24 + h) || 0;
      return `<span class="adm-calor-c" style="--p:${Math.round((100 * n) / max)}%" title="${esc(`${NOMES[d]} ${h}h–${h + 1}h: ${fmt(n)} ${o.unidade}`)}"></span>`;
    }).join("")}`).join("");
    return `<div class="adm-calor" role="img" aria-label="${esc(`Mapa de calor de ${o.unidade} por hora e dia da semana`)}">${cab}${linhas}</div>`;
  }
  // Matriz linha × coluna (caminhos de área pra área, entrada × canal): a
  // cor é a fração da LINHA (de onde a pessoa vem), o número é absoluto.
  function matriz(linhas, colunas, valor, opts) {
    const o = Object.assign({ canto: "" }, opts || {});
    if (!linhas.length || !colunas.length) return `<p class="admin-empty">Sem dados no período.</p>`;
    const head = `<tr><th>${esc(o.canto)}</th>${colunas.map((c) => `<th class="num">${esc(c.label)}</th>`).join("")}</tr>`;
    const body = linhas.map((l) => {
      const vs = colunas.map((c) => Number(valor(l.k, c.k)) || 0);
      const tot = vs.reduce((s, v) => s + v, 0);
      return `<tr><th scope="row">${esc(l.label)}</th>${vs.map((v, i) => v
        ? `<td class="num adm-heat" style="--p:${Math.round(Math.min(0.6, tot ? v / tot : 0) * 100)}%" title="${esc(`${l.label} → ${colunas[i].label}: ${fmt(v)} (${pct(v, tot)} da linha)`)}">${esc(fmt(v))}</td>`
        : `<td class="num adm-zero">·</td>`).join("")}</tr>`;
    }).join("");
    return `<div class="adm-scroll"><table class="admin-table adm-matriz"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
  }
  // Barras empilhadas por dia (plataforma, área): dias = [{day, <k>: v}],
  // series = [{key, label, color}]. `pct` empilha em 100% — é a leitura de
  // PARTICIPAÇÃO (o app cresce mesmo se o total cair?), que o número absoluto
  // esconde quando o tráfego oscila.
  function barrasEmpilhadas(dias, series, opts) {
    const o = Object.assign({ w: 960, h: 220, pct: false, aria: "Barras empilhadas por dia" }, opts || {});
    if (!dias || !dias.length || !series || !series.length) return `<p class="admin-empty">Sem dados no período.</p>`;
    const P = { l: 46, r: 10, t: 10, b: 24 };
    const iw = o.w - P.l - P.r, ih = o.h - P.t - P.b, n = dias.length, bw = iw / n;
    const tot = dias.map((d) => series.reduce((s, se) => s + (Number(d[se.key]) || 0), 0));
    const max = o.pct ? 1 : niceMax(Math.max(1, ...tot));
    const grade = (o.pct ? [0, 0.5, 1] : marcasDoEixo(max)).map((v) => {
      const yy = (P.t + ih - (v / max) * ih).toFixed(1);
      return `<line x1="${P.l}" x2="${o.w - P.r}" y1="${yy}" y2="${yy}" class="adm-grid"/><text x="${P.l - 6}" y="${(Number(yy) + 3.5).toFixed(1)}" text-anchor="end" class="adm-axis">${esc(o.pct ? `${Math.round(v * 100)}%` : compacto(v))}</text>`;
    }).join("");
    const col = dias.map((d, i) => {
      let acc = 0;
      const w = Math.max(1, bw - (n > 60 ? 1 : 2)), x = P.l + i * bw + (bw - w) / 2;
      const partes = series.map((se) => {
        const v = Number(d[se.key]) || 0;
        if (!v) return "";
        const f = o.pct ? (tot[i] ? v / tot[i] : 0) : v / max;
        const hh = f * ih, yy = P.t + ih - acc - hh;
        acc += hh;
        return `<rect x="${x.toFixed(1)}" y="${yy.toFixed(1)}" width="${w.toFixed(1)}" height="${hh.toFixed(1)}" fill="${esc(se.color)}"><title>${esc(diaCurto(d.day))} · ${esc(se.label)}: ${esc(fmt(v))} (${esc(pct(v, tot[i]))})</title></rect>`;
      }).join("");
      return `<g>${partes}</g>`;
    }).join("");
    const passo = n > 60 ? 14 : n > 20 ? 7 : n > 10 ? 2 : 1;
    const eixo = dias.map((d, i) => ((n - 1 - i) % passo === 0 ? `<text x="${(P.l + i * bw + bw / 2).toFixed(1)}" y="${o.h - 6}" text-anchor="middle" class="adm-axis">${esc(diaCurto(d.day))}</text>` : "")).join("");
    const leg = series.map((se) => `<li><span class="adm-swatch" style="background:${esc(se.color)}"></span>${esc(se.label)}</li>`).join("");
    return `<div class="admin-chart adm-chart-tall"><svg viewBox="0 0 ${o.w} ${o.h}" role="img" aria-label="${esc(o.aria)}">${grade}${col}${eixo}</svg></div><ul class="adm-legend adm-legend-row">${leg}</ul>`;
  }

  // ── v4: de onde vêm os visitantes (2026-11-10, migração 20261110a) ───────
  // Nome do país em português pela sigla ISO de 2 letras (a que o Cloudflare
  // põe no cf-ipcountry). O Intl.DisplayNames já vem no navegador: nenhuma
  // tabela de nomes no repo.
  let nomesDePais = null;
  function nomePais(co) {
    const c = String(co || "").toUpperCase();
    if (c === "(OUTROS)") return "Outros países";
    if (!/^[A-Z]{2}$/.test(c)) return c || "—";
    try {
      nomesDePais = nomesDePais || new Intl.DisplayNames(["pt-BR"], { type: "region" });
      const n = nomesDePais.of(c);
      return n && n !== c ? n : c;
    } catch (e) { return c; }
  }
  // Faixas de cor do mapa. Com o Brasil em 60% do tráfego, a escala linear
  // pintava o Brasil e deixava o resto do mundo quase em branco — e o resto
  // é justamente o que o mapa veio mostrar. As faixas são frações do MAIOR
  // país (2%, 8%, 25%, 60%, 100%: cada degrau ~3× o anterior). Faixa que
  // cairia no mesmo número inteiro some: com 5 visitantes no líder não
  // existem 5 faixas. Devolve os tetos, do menor pro maior.
  function faixasMapa(max) {
    const m = Math.max(0, Math.round(Number(max) || 0));
    const tetos = [];
    if (!m) return tetos;
    [0.02, 0.08, 0.25, 0.6, 1].forEach((f) => {
      const t = Math.max(1, Math.round(m * f));
      if (!tetos.length || t > tetos[tetos.length - 1]) tetos.push(t);
    });
    return tetos;
  }
  // Mapa-múndi: paises = [{co, value, hint}], geo = window.TCGMundo
  // ({w, h, formas: {BR: "M…"}, pontos: {SG: [x, y]}}, gerado pelo
  // scripts/build-mapa-mundo.mjs). Um tom só, mais forte = mais gente (a
  // classe adm-geo-1…5; a cor é do CSS, que inverte o sentido no tema
  // escuro). País pequeno demais pro contorno vira um círculo, só quando tem
  // visitante. O número exato está na dica de cada país e na lista ao lado —
  // o mapa mostra ONDE, a lista mostra QUANTO.
  function mapaMundo(paises, geo, opts) {
    const o = Object.assign({ unidade: "visitantes", aria: "Mapa-múndi por país", ponto: 11 }, opts || {});
    if (!geo || !geo.formas) return `<p class="admin-empty">O contorno do mapa não carregou.</p>`;
    const val = {};
    let total = 0, max = 0;
    (paises || []).forEach((p) => {
      const v = Number(p.value) || 0;
      if (!(v > 0) || !p.co) return;
      val[p.co] = { v, hint: p.hint };
      total += v;
      max = Math.max(max, v);
    });
    const tetos = faixasMapa(max);
    const degrau = (i) => 5 - (tetos.length - 1 - i);
    const nivel = (v) => { const i = tetos.findIndex((t) => v <= t); return degrau(i < 0 ? tetos.length - 1 : i); };
    const dica = (co) => (val[co]
      ? `${nomePais(co)}: ${fmt(val[co].v)} ${o.unidade} (${pct(val[co].v, total)})${val[co].hint ? ` · ${val[co].hint}` : ""}`
      : `${nomePais(co)}: nenhum no período`);
    const formas = Object.keys(geo.formas).map((co) => `<path d="${esc(geo.formas[co])}" class="adm-geo${val[co] ? ` adm-geo-${nivel(val[co].v)}` : ""}" data-co="${esc(co)}"><title>${esc(dica(co))}</title></path>`).join("");
    const pontos = Object.keys(geo.pontos || {}).filter((co) => val[co]).map((co) => `<circle cx="${Number(geo.pontos[co][0])}" cy="${Number(geo.pontos[co][1])}" r="${Number(o.ponto)}" class="adm-geo adm-geo-ponto adm-geo-${nivel(val[co].v)}" data-co="${esc(co)}"><title>${esc(dica(co))}</title></circle>`).join("");
    const faixa = (i) => { const de = i ? tetos[i - 1] + 1 : 1; return de === tetos[i] ? fmt(de) : `${fmt(de)}–${fmt(tetos[i])}`; };
    const escala = `<ul class="adm-mapa-escala" aria-label="${esc(`Escala de cor: ${o.unidade} por país`)}"><li><span class="adm-geo-cor"></span>nenhum</li>${tetos.map((t, i) => `<li><span class="adm-geo-cor adm-geo-${degrau(i)}"></span>${esc(faixa(i))}</li>`).join("")}</ul>`;
    return `<div class="adm-mapa"><svg viewBox="0 0 ${Number(geo.w)} ${Number(geo.h)}" role="img" aria-label="${esc(o.aria)}">${formas}${pontos}</svg>${escala}</div>`;
  }

  // ── Kit para parceiros: o que vai pro papel (2026-12-13) ─────────────────
  // Três escolhas do kit que eram feitas no meio do HTML e saíam erradas no
  // PDF sem nenhum aviso. Puras pra serem testadas (tests/admin-kit.test.mjs).
  //
  // Termos de busca. O cartão "O que mais se busca" lia só o search_hit, e a
  // paleta (o único lugar que mandava busca até aqui) só conhece nome de
  // Pokémon, set e ilustrador: "luffy", com 588 cartas de One Piece, caía em
  // search_empty — e o cartão do kit saía "Sem dados no período". Pro
  // parceiro, as duas listas são o MESMO dado: o que as pessoas digitam. Um
  // termo por linha (somando jogos e as duas listas) e só termo de `min`
  // pessoas ou mais, a regra do CSV da loja: o que sai daqui não pode deixar
  // adivinhar o que uma pessoa procurou. `pessoas` fica com o MAIOR recorte
  // (somar contaria duas vezes quem fez as duas buscas), então o corte erra
  // pro lado de esconder.
  function buscasDoKit(dm, min, max) {
    const por = new Map();
    [].concat((dm && dm.buscas_top) || [], (dm && dm.buscas) || []).forEach((x) => {
      const q = String((x && x.q) || "").trim().toLowerCase();
      if (!q) return;
      const a = por.get(q) || { q, n: 0, pessoas: 0 };
      a.n += Number(x.n) || 0;
      a.pessoas = Math.max(a.pessoas, Number(x.pessoas) || 0);
      por.set(q, a);
    });
    return Array.from(por.values())
      .filter((x) => x.pessoas >= min)
      .sort((a, b) => b.n - a.n || b.pessoas - a.pessoas || a.q.localeCompare(b.q))
      .slice(0, max);
  }
  // Logos da capa. Os 51 jogos em até 3 fileiras davam logos de 21 × 11 px —
  // no papel, borrões de 5 mm. Vão `max` logos num tamanho que se lê: os
  // jogos com mais público no período primeiro (é o que a loja quer ver),
  // completando na ordem do mapa, e cada ARQUIVO uma vez só (Naruto e Naruto
  // Trading Cards usam o mesmo logo). `resto` = jogos que ficaram de fora,
  // pro "+N jogos" no fim da grade.
  function logosDoKit(mapa, ordem, max, total) {
    const vistos = new Set(), lista = [];
    (ordem || []).concat(Object.keys(mapa || {})).forEach((g) => {
      const arq = mapa && Object.prototype.hasOwnProperty.call(mapa, g) ? mapa[g] : "";
      if (!arq || vistos.has(arq) || lista.length >= max) return;
      vistos.add(arq);
      lista.push(g);
    });
    return { lista, resto: Math.max(0, (total || 0) - lista.length) };
  }
  // Quanto do período veio de anúncio pago: visitas cuja 1ª página chegou
  // por link de anúncio (admin_pago, 20261208a). Desde 08/12 a campanha do
  // Meta põe centenas de visitas por dia, e o kit somava tudo na audiência
  // e no crescimento sem dizer. Sem a RPC ou sem visita paga, null: o kit
  // não fala de anúncio que não houve.
  function fatiaPaga(pg) {
    const canais = pg && Array.isArray(pg.canais) ? pg.canais : [];
    const soma = (lista) => lista.reduce((n, x) => n + (Number(x && x.a) || 0), 0);
    const total = soma(canais), pagas = soma(canais.filter((x) => x && x.k === "pago"));
    return pagas > 0 && total > 0 ? { pagas, total } : null;
  }

  // A RPC de Qualidade agrupa por tipo, mensagem e primeiro quadro.
  // O navegador onde a página abriu não identifica o autor de um erro.
  // Uma exceção do site dentro do Instagram continua sendo do site.
  const GRUPOS_ERRO = {
    site: "Código do site", app: "Apps externos", terceiro: "Outros terceiros",
    recuperado: "Recuperados", persistente: "Persistentes", incerto: "Sem conclusão"
  };
  function grupoErro(a) {
    if (a.k === "recuperado" || a.k === "persistente") return a.k;
    if (/^iabjs:\/\//i.test(a.quadro || "") || /^iabjs:\/\//i.test(a.fonte || "")) return "app";
    // O preenchimento automático que o Instagram e o Facebook injetam no
    // iPhone chama um _AutofillCallbackHandler que o próprio app não definiu.
    // A pilha aponta para a página (":1:25", "hub:1:25"), não para iabjs://,
    // e caía em Sem conclusão como "investigar": ~135 em 30 dias, todos no
    // app do Instagram (lido em 18/12/2026). Nenhum código nosso usa o nome.
    if ((a.k === "js" || a.k === "promise") && /\b_AutofillCallbackHandler\b/.test(a.msg || "")) return "app";
    if (a.k === "csp" && /^script-src(?:-elem)? https:\/\/connect\.facebook\.net\/?$/i.test(a.msg)) {
      return (a.apps || []).some((x) => x.iab === "instagram" || x.iab === "facebook") || a.quadro === "iabjs" ? "app" : "terceiro";
    }
    if (a.classe === "terceiro" || a.classe === "extensao") return "terceiro";
    if (a.classe === "falha" || a.classe === "leva velha" ||
        ((a.k === "js" || a.k === "promise") && /^(?:https:\/\/(?:www\.)?sleevu\.app\/|\/?src\/)/.test(a.quadro || a.fonte || ""))) return "site";
    // Um recurso antigo sem informação da nova tentativa não comprova
    // falha persistente. Não reclassifique todos os bloqueios de CSP.
    return "incerto";
  }

  function diagnostico(er, aparelho) {
    const campo = aparelho === "m" ? "celular" : aparelho === "d" ? "desktop" : "vezes";
    const totais = er.totais || {};
    const corte = aparelho === "todos" ? Object.values(totais) : [totais[aparelho] || {}];
    const total = corte.reduce((n, t) => n + (Number(t.erros) || 0), 0);
    const views = corte.reduce((n, t) => n + (Number(t.views) || 0), 0);
    const grupos = Object.fromEntries(Object.keys(GRUPOS_ERRO).map((k) => [k, 0]));
    const linhas = (er.assinaturas || []).filter((a) => a[campo] > 0).sort((a, b) => b[campo] - a[campo]);
    let exibidos = 0;
    for (const a of linhas) {
      const n = Number(a[campo]);
      grupos[grupoErro(a)] += n;
      exibidos += n;
    }
    // A RPC limita a lista a 200 assinaturas. Não atribua o restante ao site.
    return { grupos, linhas, total, views, fora: Math.max(0, total - exibidos) };
  }

  // ── Dica dos gráficos (2026-11-10) ───────────────────────────────────────
  // Todo gráfico já escrevia o número exato num <title> — que o navegador
  // mostra depois de um segundo parado no mouse e NUNCA no toque: no
  // celular, nenhum gráfico do painel dizia quanto valia uma barra. Aqui o
  // mesmo texto vira uma dica própria, na hora, no mouse e no dedo. Um
  // ouvinte só por raiz (o Painel e as abas), delegado: gráfico novo ganha a
  // dica sem mexer aqui. O texto
  // entra por textContent (vem de dado: nome de campanha, origem, país).
  function ligaDica(root) {
    const ONDE_DICA = ".admin-chart, .adm-treemap, .adm-mapa, .adm-calor, .adm-matriz, .adm-seg-bar, .adm-spark, .adm-kit-area, .pnl-mudancas, .pnl-rodadas";
    let dicaEl = null, dicaAlvo = null;
    function alvoDaDica(el) {
      for (let x = el, i = 0; x && x !== root && i < 4; x = x.parentNode, i++) {
        if (x.nodeType !== 1) continue;
        if (x.hasAttribute("data-dica")) return x;
        if (!x.closest(ONDE_DICA)) return null;
        // O <title> (SVG) e o title (HTML) viram data-dica na 1ª passada: sem
        // tirar, a dica do navegador apareceria por cima da nossa. O nome
        // acessível fica no aria-label.
        const t = x.namespaceURI === "http://www.w3.org/2000/svg" ? Array.prototype.find.call(x.children, (c) => c.tagName === "title") : null;
        const txt = t ? t.textContent : x.getAttribute("title");
        if (!txt) continue;
        x.setAttribute("data-dica", txt);
        if (!x.hasAttribute("aria-label")) x.setAttribute("aria-label", txt);
        if (t) t.remove(); else x.removeAttribute("title");
        return x;
      }
      return null;
    }
    function poeDica(e) {
      if (!dicaEl || dicaEl.hidden) return;
      const w = dicaEl.offsetWidth, h = dicaEl.offsetHeight;
      const x = Math.max(8, Math.min(e.clientX + 14, window.innerWidth - w - 8));
      const y = e.clientY + 18 + h > window.innerHeight - 8 ? e.clientY - h - 12 : e.clientY + 18;
      dicaEl.style.left = `${x}px`;
      dicaEl.style.top = `${Math.max(8, y)}px`;
    }
    function escondeDica() {
      if (dicaAlvo) dicaAlvo.classList.remove("is-dica");
      dicaAlvo = null;
      if (dicaEl) dicaEl.hidden = true;
    }
    function mostraDica(e) {
      const alvo = alvoDaDica(e.target);
      if (alvo === dicaAlvo) return;
      escondeDica();
      if (!alvo) return;
      if (!dicaEl) {
        dicaEl = document.createElement("div");
        dicaEl.className = "adm-dica";
        dicaEl.setAttribute("role", "tooltip");
        document.body.appendChild(dicaEl);
      }
      // "Brasil: 2.310 visitantes (62%) · antes 2.100" → a 1ª parte em
      // destaque, o resto uma linha cada.
      dicaEl.textContent = "";
      alvo.getAttribute("data-dica").split(" · ").forEach((parte, i) => {
        const linha = document.createElement(i ? "span" : "b");
        linha.textContent = parte;
        dicaEl.appendChild(linha);
      });
      dicaAlvo = alvo;
      alvo.classList.add("is-dica");
      dicaEl.hidden = false;
      poeDica(e);
    }
    root.addEventListener("pointerover", mostraDica);
    // No mouse a dica acompanha o ponteiro (e volta sozinha depois de uma
    // rolagem). No toque o navegador avisa "saiu" assim que o dedo levanta:
    // se a gente ouvisse, a dica piscava e sumia.
    root.addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse") return; mostraDica(e); poeDica(e); });
    root.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") escondeDica(); });
    // No toque não há "sair de cima": a dica some ao rolar ou tocar fora.
    window.addEventListener("scroll", escondeDica, { passive: true });
    document.addEventListener("pointerdown", (e) => { if (dicaAlvo && !dicaAlvo.contains(e.target)) escondeDica(); });
    return escondeDica;
  }

  window.TCGAdminCharts = {
    grupoErro, diagnostico, squarify, treemap, segmentos, partes, nomePais, faixasMapa, mapaMundo, dailyBars, lines, columns, hbars, funnel, esc, fmt, pct,
    pageSlice, toCsv, monthly, niceMax, marcasDoEixo, compacto, area, variacao, mediaMovel, movimentos, diaCurto, sparkline, serieTempo, mapaCalor, matriz,
    barrasEmpilhadas, marcosSvg, buscasDoKit, logosDoKit, fatiaPaga, colorAt, GRUPOS_ERRO, sinal, SETA, deltaChip, ligaDica
  };
})();
