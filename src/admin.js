// Painel de admin (admin.html): números agregados/anônimos do site, com
// período de 7/30/90 dias. Só o dono lê: todas as RPCs admin_* só respondem se
// is_admin; senão devolvem null.
//
// v2 (2026-09-23, migração 20260923a): cinco GRUPOS com sub-abas — Visão geral
// (Resumo, Crescimento, Para parceiros), Aquisição (Audiência, Canais),
// Engajamento (Retenção, Funil, Produto), Mercado (Lojas, Demanda, Conteúdo) e
// Técnico (Qualidade) — e tabelas longas paginadas. Cada aba busca só as RPCs
// de que precisa (NEEDS), uma vez por período.
//
// v3 (2026-10-09, migração 20261009a, docs/PLANO-ANALYTICS-3.md): oito
// grupos numa barra LATERAL (no celular, um seletor nativo) — entram Páginas
// (as páginas do site agrupadas em ÁREAS: catálogo, coleção, decks…) e App e
// plataformas (web × app instalado × Android × iOS, a soma, versões e os
// números das lojas). Todo número do Resumo vem com a RÉGUA do período
// anterior (mesmo tamanho, cortado na mesma hora do dia), e os gráficos de
// tempo ganharam média de 7 dias, a linha fantasma do período anterior e os
// MARCOS (campanha, deploy, lançamento) desenhados em cima.
//
// Gráficos em SVG inline, desenhados aqui mesmo — sem biblioteca, como o resto
// do site (sem build, sem bundler). São quatro formas: barras por dia (gente ×
// robô empilhados), linhas (visitantes × logados), rosca (proporções) e
// mosaico/treemap (tamanho = volume). Cor vem das variáveis do tema, e a cor de
// cada jogo é a mesma da marca no resto do site (GAME_COLOR). O v3 soma a
// série no tempo com régua (serieTempo), o mini-gráfico do cartão
// (sparkline), o mapa de calor hora × dia, a matriz de caminhos e as barras
// empilhadas (com a chave número | %).
//
// v4 (2026-11-10, migração 20261110a): DE ONDE vêm os visitantes — o país de
// cada pageview (carimbado pelo banco, do cabeçalho da borda) vira um
// mapa-múndi no Resumo e na Audiência (o contorno vem do src/admin-mundo.js).
// E a leitura do painel inteiro: dica própria em todo gráfico (o <title>
// nativo demora um segundo no mouse e não existe no toque), cartões num
// desenho só, barra segmentada no lugar da rosca, o botão de atualizar e a
// troca de período sem a tela piscar.
//
// Texto em pt fixo — é uma página interna.
(function () {
  "use strict";

  // ── Gráficos (puros: entram números, sai string SVG/HTML) ─────────────────
  // Ficam ANTES do guard do TCGShared de propósito: os testes
  // (tests/admin-charts.test.mjs) carregam este arquivo sem o shared.js e
  // exercitam só isto via window.TCGAdminCharts.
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
    const grade = [0, 0.5, 1].map((f) => {
      const yy = y(max * f).toFixed(1);
      return `<line x1="${P.l}" x2="${o.w - P.r}" y1="${yy}" y2="${yy}" class="adm-grid"/><text x="${P.l - 8}" y="${(Number(yy) + 3.5).toFixed(1)}" text-anchor="end" class="adm-axis">${esc(compacto(max * f))}</text>`;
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
    const grade = [0, 0.5, 1].map((f) => {
      const yy = y(max * f).toFixed(1);
      return `<line x1="${P.l}" x2="${o.w - P.r}" y1="${yy}" y2="${yy}" class="adm-grid"/><text x="${P.l - 6}" y="${(Number(yy) + 3.5).toFixed(1)}" text-anchor="end" class="adm-axis">${esc(compacto(max * f))}</text>`;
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
    const grade = [0, 0.5, 1].map((f) => {
      const yy = (P.t + ih - f * ih).toFixed(1);
      return `<line x1="${P.l}" x2="${o.w - P.r}" y1="${yy}" y2="${yy}" class="adm-grid"/><text x="${P.l - 6}" y="${(Number(yy) + 3.5).toFixed(1)}" text-anchor="end" class="adm-axis">${esc(o.pct ? `${Math.round(f * 100)}%` : compacto(max * f))}</text>`;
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

  window.TCGAdminCharts = { grupoErro, diagnostico, squarify, treemap, segmentos, partes, nomePais, faixasMapa, mapaMundo, dailyBars, lines, columns, hbars, funnel, esc, fmt, pct, pageSlice, toCsv, monthly, niceMax, compacto, area,
    variacao, mediaMovel, movimentos, diaCurto, sparkline, serieTempo, mapaCalor, matriz, barrasEmpilhadas, marcosSvg,
    buscasDoKit, logosDoKit, fatiaPaga };

  // ── Página ────────────────────────────────────────────────────────────────
  const shared = window.TCGShared;
  if (!shared) return;
  const root = document.getElementById("adminRoot");
  if (!root) return;

  // viewBox dos gráficos de linha/barra segue a largura real: com 720 fixos, no
  // desktop o SVG sobrava margem dos dois lados (preserva a proporção) e no
  // celular encolhia até o texto do eixo virar 5px.
  const NARROW = () => (root.clientWidth || 800) < 700;
  const CW = () => (NARROW() ? { w: 360, h: 200 } : { w: 960, h: 220 });
  const CWS = () => (NARROW() ? { w: 360, h: 120 } : { w: 480, h: 120 });
  const CWT = () => (NARROW() ? { w: 360, h: 300 } : { w: 640, h: 320 });
  // O contorno dos países (src/admin-mundo.js, carregado antes deste arquivo).
  const MUNDO = window.TCGMundo || null;
  const GAME_COLOR = shared.GAME_COLOR || {};
  const gameColor = (g) => GAME_COLOR[g] || "#9aa3ae";
  const gameInk = (g) => { try { return shared.textOnColor ? shared.textOnColor(gameColor(g)) : "#fff"; } catch (e) { return "#fff"; } };
  const gameName = (g) => {
    if (!g || g === "hub" || g === "?") return g === "hub" ? "Hub" : "—";
    try { return shared.gameLabel ? shared.gameLabel(g) : g; } catch (e) { return g; }
  };
  const PAGE_NAME = {
    home: "Início", hub: "Hub", cards: "Cartas", sets: "Sets", search: "Busca", detail: "Detalhe",
    collection: "Coleção", wishlist: "Desejos", portfolio: "Portfólio", binders: "Fichários", decks: "Decks",
    "my-decks": "Meus decks", explore: "Explorar", pokedex: "Pokédex", artists: "Artistas", trainers: "Treinadores",
    dashboard: "Painel", sales: "Vendas", graded: "Graded", badges: "Conquistas", profile: "Perfil",
    settings: "Config.", account: "Conta", login: "Login", backup: "Backup", listas: "Listas", troca: "Trocas", sleeves: "Sleeves",
    // Ferramentas com endereço em inglês desde 2026-10-01 (/tools, /condition,
    // /centering); as chaves antigas ficam pro histórico de antes da troca.
    tools: "Ferramentas", condition: "Guia de condição", centering: "Centering Tool",
    ferramentas: "Ferramentas (antigo)", condicao: "Guia de condição (antigo)",
    comparar: "Comparar", lancamentos: "Lançamentos", novidades: "Novidades", "whats-new": "Novidades", faq: "FAQ", help: "Ajuda",
    about: "Sobre", privacy: "Privacidade", terms: "Termos", "delete-account": "Apagar conta", "connect-ai": "Conectar IA", parents: "Pais e responsáveis", users: "Perfil público", card: "Carta (SEO)",
    set: "Set (SEO)", admin: "Admin",
    // v3: as que apareciam com a chave crua.
    deck: "Deck público", pastas: "Pastas", blog: "Blog", parceiro: "Portal da loja", "blog-editor": "Editor do blog", "scanner-fotos": "Fotos do scanner",
    lore: "Lore", 404: "Página não encontrada"
  };
  const pageName = (p) => PAGE_NAME[p] || p;

  // ── Áreas do site (v3) ────────────────────────────────────────────────────
  // Cada página (o `path` do analyticsPath: 1º segmento do endereço) cai numa
  // ÁREA — a pergunta passa de "qual arquivo abriu" pra "onde a pessoa está":
  // descobrindo carta (Catálogo), cuidando do que tem (Coleção), montando
  // deck… O mapa vai inteiro pra admin_paginas, então área nova ou página
  // nova é uma linha AQUI, sem migração. Página fora do mapa vira "Outras"
  // (e aparece na aba Todas as páginas pra ganhar área). Atenção: "detail" é
  // a tela de set E a de carta (/games/<jogo>/<set>[/<carta>] viram a mesma
  // chave no cliente) — as duas são Catálogo.
  const AREAS = [
    ["entrada", "Entrada e institucional", "#64748b", ["home", "about", "faq", "help", "privacy", "terms", "delete-account", "connect-ai", "parents", "404"]],
    ["catalogo", "Catálogo", "#2563eb", ["cards", "sets", "detail", "search", "explore", "pokedex", "artists", "trainers", "lancamentos", "comparar", "lore", "card", "set"]],
    ["colecao", "Minha coleção", "#16a34a", ["hub", "dashboard", "collection", "wishlist", "portfolio", "binders", "pastas", "listas", "graded", "sales", "badges"]],
    ["decks", "Decks", "#7c3aed", ["decks", "my-decks", "deck"]],
    ["comunidade", "Comunidade e conteúdo", "#db2777", ["users", "troca", "blog", "novidades", "whats-new"]],
    ["tools", "Ferramentas", "#d97706", ["tools", "condition", "centering", "sleeves"]],
    ["conta", "Conta e login", "#0891b2", ["login", "account", "settings", "profile", "backup"]],
    ["interno", "Interno", "#9aa3ae", ["admin", "parceiro", "blog-editor", "scanner-fotos"]]
  ];
  const AREA_INFO = { outros: ["Outras", "#7a4a2b"] };
  AREAS.forEach(([id, label, cor]) => { AREA_INFO[id] = [label, cor]; });
  const areaNome = (a) => (AREA_INFO[a] || [a])[0];
  const areaCor = (a) => (AREA_INFO[a] || [0, "#9aa3ae"])[1];
  // {path: área} — o que vai pra RPC.
  const MAPA_AREAS = {};
  AREAS.forEach(([id, , , paths]) => paths.forEach((p) => { MAPA_AREAS[p] = id; }));
  // Os endereços de antes de 2026-10-01 (/ferramentas, /condicao) seguem no
  // histórico. Sem aspas de propósito: a guarda de link antigo
  // (tests/tools-pages.test.mjs) procura o nome entre aspas.
  MAPA_AREAS.ferramentas = MAPA_AREAS.condicao = "tools";
  const areaDe = (path) => MAPA_AREAS[path] || "outros";

  // Plataformas (admin_plataformas): o pageview diz onde foi visto; a pessoa
  // (navegador anônimo) cai na de maior prioridade que usou.
  const PLAT = {
    web: ["Navegador", "#2563eb"], pwa: ["App da web (instalado)", "#0891b2"],
    android: ["App Android", "#16a34a"], ios: ["App iOS", "#7c3aed"]
  };
  const platNome = (p) => (PLAT[p] || [p])[0];
  const platCor = (p) => (PLAT[p] || [0, "#9aa3ae"])[1];
  const EVENT_NAME = {
    export_done: "Exportações", import_done: "Importações", deck_created: "Decks criados",
    backup_done: "Backups", share_created: "Links compartilhados"
  };
  const DEVICE = { m: "Toque (celular/tablet)", d: "Ponteiro (desktop)", "?": "Sem info (beacon antigo)" };
  const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const LANG = { pt: "Português", en: "Inglês", es: "Espanhol", ja: "Japonês", fr: "Francês", de: "Alemão", it: "Italiano", "?": "Sem info" };

  const STORE = {
    liga: "Liga", ligabra: "LigaBRA", myp: "MYP", ebay: "eBay", ebaysold: "eBay (vendidos)",
    tcgplayer: "TCGplayer", pricecharting: "PriceCharting", cardmarket: "Cardmarket", "?": "—"
  };
  const STORES_BR = ["liga", "ligabra", "myp"];
  const CANAL = {
    direto: "Direto / app", busca: "Busca (Google…)", social: "Redes sociais",
    ia: "IA (ChatGPT…)", site: "Outros sites", campanha: "Campanha (utm)",
    // Só a admin_pago (20261208a) separa este: nas outras o pago é "Campanha".
    pago: "Pago (anúncios)"
  };
  const SHARE_KIND = { collection: "Coleção", binder: "Fichário", deck: "Deck", "?": "—" };

  // Navegação em DOIS níveis (2026-09-23). Com o v2 o painel passou de 5 pra
  // 12 telas, e uma fileira de 12 chips quebrava em três linhas no celular sem
  // ordem nenhuma. Os GRUPOS são as perguntas (quanta gente? de onde vem?
  // fica? o que procura? está tudo bem?); as ABAS são os recortes de cada uma.
  // 2.1 (2026-09-28): grupo Usuários (quem são, maiores coleções, segmentos)
  // e as abas Campanhas, Tempo de uso, Experimentos, Portal, Sets e Medição.
  // v3 (2026-10-09): os grupos viram uma barra LATERAL no desktop (todas as
  // abas à vista, um clique) e um seletor nativo no celular — 30 telas em
  // chips não cabiam em nenhum dos dois. Entram Páginas (áreas do site) e
  // App e plataformas, e a ordem segue o caminho da pessoa: chega
  // (Aquisição), navega (Páginas), fica (Engajamento), quem é (Usuários), o
  // que procura e compra (Mercado), em que aparelho (App) — e se a medição
  // está de pé (Técnico).
  const GROUPS = [
    ["visao", "Visão geral", [["geral", "Resumo"], ["crescimento", "Crescimento"], ["parceiros", "Para parceiros"]]],
    ["aquisicao", "Aquisição", [["audiencia", "Audiência"], ["canais", "Canais"], ["campanhas", "Campanhas"]]],
    ["paginas", "Páginas", [["areas", "Áreas do site"], ["paginas", "Todas as páginas"], ["caminhos", "Caminhos"]]],
    // v5 (2026-11-11): o que se faz com CADA JOGO ganhou grupo próprio. Coleções
    // (a antiga aba Conteúdo), Demanda e Sets moravam em Mercado — e quem
    // procurava "qual jogo é mais acessado" não achava. Os ids das abas ficam
    // os mesmos: link salvo (#conteudo, #demanda, #sets) segue abrindo.
    // v6 (2026-11-21): o Blog entra aqui, post por post (admin_blog, 20261121a).
    // v7 (2026-12-25): Preços, quando cada jogo foi atualizado (status-precos.json).
    ["conteudo", "Conteúdo", [["jogos", "Jogos"], ["conteudo", "Coleções"], ["demanda", "Demanda"], ["sets", "Sets"], ["precos", "Preços"], ["blog", "Blog"]]],
    ["engajamento", "Engajamento", [["retencao", "Retenção"], ["funil", "Funil"], ["tempo", "Tempo de uso"], ["produto", "Produto"], ["experimentos", "Experimentos"]]],
    // Denúncias (2026-12-23, admin_denuncias/20261223a): a fila do que a gente
    // reporta em perfil, deck, venda e link público, e o que está fora do ar.
    ["usuarios", "Usuários", [["usuarios", "Perfil"], ["colecoes", "Maiores coleções"], ["segmentos", "Segmentos"], ["denuncias", "Denúncias"]]],
    ["mercado", "Mercado", [["lojas", "Lojas"], ["portal", "Portal da loja"], ["anuncios", "Vitrine"]]],
    ["app", "App e plataformas", [["plataformas", "Web × app"], ["versoes", "Versões do app"], ["lojasapp", "Lojas de apps"]]],
    // Robôs (2026-12-16, admin_robos/20261216b): quantos, de que tipo, de onde
    // e o que abrem — saiu de dentro da Qualidade depois do raspador SG/CN.
    ["tecnico", "Técnico", [["qualidade", "Qualidade"], ["robos", "Robôs"], ["medicao", "Medição"], ["marcos", "Marcos"]]]
  ];
  const TAB_GROUP = {}, TAB_NOME = {};
  GROUPS.forEach(([g, , tabs]) => tabs.forEach(([t, nome]) => { TAB_GROUP[t] = g; TAB_NOME[t] = nome; }));
  // Quais RPCs cada aba precisa. `dash` = admin_dashboard (20260914a),
  // `funnel` = admin_funnel (20260919a, recriada na 20260923a); o resto é da
  // 20260923a. Cada uma é buscada só quando uma aba que a usa abre.
  const NEEDS = {
    geral: ["dash", "pulso", "notas", "geo", "jogos"], audiencia: ["dash", "pulso", "geo"], conteudo: ["dash"], produto: ["dash"], qualidade: ["dash", "erros"],
    jogos: ["jogos"],
    // `jogos` na frente: a 1ª consulta da aba é o portão do painel, e o
    // registro de preços é um arquivo aberto, que não prova quem é admin.
    precos: ["jogos", "precos"],
    blog: ["blog"],
    crescimento: ["growth", "notas"], parceiros: ["dash", "retention", "stores", "demand", "growth", "engagement", "users", "anuncios", "pulso", "geo", "jogos", "pago"],
    canais: ["retention", "growth", "pago"], retencao: ["retention"], funil: ["funnel", "retention", "engagement"],
    lojas: ["stores"], demanda: ["demand"], anuncios: ["anuncios"],
    usuarios: ["users"], colecoes: ["users"], segmentos: ["users"], campanhas: ["campaigns", "anunciosutm"],
    denuncias: ["denuncias"],
    tempo: ["engagement"], experimentos: ["experiments"], portal: ["partners", "stores"], sets: ["demand"],
    medicao: ["health", "engagement", "descartes", "geo"],
    areas: ["paginas"], paginas: ["paginas"], caminhos: ["paginas"],
    plataformas: ["plataformas"], versoes: ["plataformas"], lojasapp: ["plataformas"],
    marcos: ["notas"],
    robos: ["robos"]
  };
  // Plano B da aba, buscado só quando a consulta dela não veio (2026-12-21).
  // A de Robôs pedia o painel geral sempre, só pra este caso: em 19/12, com o
  // banco frio, esperou 27 s por ele e 0,9 s pela dela.
  const RESERVA = { robos: "dash" };
  const RPC = {
    retention: "admin_retention", stores: "admin_stores", growth: "admin_growth", demand: "admin_demand", anuncios: "admin_vitrine",
    users: "admin_users", campaigns: "admin_campaigns", engagement: "admin_engagement", experiments: "admin_experiments",
    partners: "admin_partner_links", health: "admin_health", erros: "admin_erros",
    pulso: "admin_pulso", paginas: "admin_paginas", plataformas: "admin_plataformas", descartes: "admin_descartes",
    notas: "admin_notas", anunciosutm: "admin_anuncios", geo: "admin_geo", jogos: "admin_jogos",
    blog: "admin_blog", pago: "admin_pago", robos: "admin_robos",
    denuncias: "admin_denuncias"
  };
  // RPCs sem parâmetro: mandar { days } a elas faz o PostgREST procurar uma
  // assinatura que não existe (404) e o painel acharia que a migração falta.
  const SEM_DIAS = ["campaigns", "partners", "health", "notas", "anunciosutm", "denuncias"];
  // Corpo próprio: a admin_paginas leva o mapa página → área junto do período.
  const CORPO = { paginas: (days) => ({ days, p_areas: MAPA_AREAS }) };
  // Pedaço de aba que não segura a aba inteira quando a migração dele falta:
  // a seção mostra o próprio aviso e o resto da aba pinta normal. É POR ABA:
  // no kit de parceiros, perfil de usuário e vitrine são enfeite (sem eles o
  // kit cai no plano B); nas abas Usuários e Vitrine, são a aba.
  // Na Qualidade, sem a 20261003a a aba cai na tabela antiga dos erros.
  // v3: no Resumo, sem a 20261009a a aba cai no Resumo antigo com o aviso; na
  // Audiência, sem o mapa de calor; marcos e anúncios são enfeite.
  // v5: os jogos (20261111g) são enfeite no Resumo e no kit (sem eles, o
  // recorte antigo e a tabela sem a coluna de cadastros); em Jogos, são a aba.
  const OPCIONAIS = {
    // O pago (20261208a) também: sem ele, o kit sai sem a linha do anúncio e
    // com o "Como chegam" antigo.
    parceiros: ["users", "anuncios", "pulso", "geo", "jogos", "pago"], qualidade: ["erros"],
    // Preços: as visitas só ordenam a fila; sem elas, a ordem é a do que falta.
    precos: ["jogos"],
    geral: ["pulso", "notas", "geo", "jogos"], audiencia: ["pulso", "geo"], crescimento: ["notas"], campanhas: ["anunciosutm"],
    medicao: ["descartes", "geo"],
    // Robôs (20261216b): sem ela, a aba mostra o aviso e o resumo antigo
    // (Gente × robôs, robôs por dia), que vem do admin_dashboard.
    robos: ["robos"],
    // Pago × orgânico (20261208a): sem ela, a seção mostra o aviso e a aba
    // Canais pinta o resto como sempre.
    canais: ["pago"]
  };
  const PERIODS = [7, 30, 90];
  // metrica = a série do gráfico principal do Resumo; pct = barras
  // empilhadas em % (participação) em vez de número; areaFiltro = a área
  // escolhida em Todas as páginas.
  const state = { tab: "geral", days: 30, cache: {}, inflight: {}, falha: {}, errors: undefined, pages: {}, names: {}, meta: {}, metaPendente: false, marca: null, aparelho: "todos", grupoErro: "todos",
    metrica: "visitantes", pct: false, areaFiltro: "todas" };
  // Hash antigo (#produto, #qualidade…) continua valendo: link salvo não quebra.
  const abaDoEndereco = () => {
    const t = (location.hash || "").replace(/^#/, "");
    return Object.prototype.hasOwnProperty.call(TAB_GROUP, t) ? t : null;
  };
  state.tab = abaDoEndereco() || state.tab;

  const ICON = {
    prev: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`,
    next: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>`,
    down: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/></svg>`,
    print: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="6" y="14" width="12" height="7" rx="1"/><path d="M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2"/></svg>`,
    sobe: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>`,
    desce: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="M6 13l6 6 6-6"/></svg>`,
    atualiza: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>`,
    lixo: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/></svg>`
  };
  // Ícone de cada grupo na barra lateral (traço, currentColor).
  const ICON_GRUPO = {
    visao: `<path d="M3 13h4v8H3zM10 8h4v13h-4zM17 3h4v18h-4z"/>`,
    aquisicao: `<path d="M3 12h13"/><path d="M11 6l6 6-6 6"/><path d="M21 4v16"/>`,
    paginas: `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>`,
    engajamento: `<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>`,
    usuarios: `<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>`,
    conteudo: `<rect x="3" y="7" width="12" height="15" rx="2"/><path d="M8 7V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-4"/>`,
    mercado: `<path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6"/><circle cx="10" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/>`,
    app: `<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>`,
    tecnico: `<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>`
  };
  const iconeGrupo = (g) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON_GRUPO[g] || ""}</svg>`;

  // Um desenho só de cartão (2026-11-10): o rótulo em cima, o número, a nota.
  // O Resumo já era assim (kpi/cartao) e as outras 20 abas punham o número em
  // cima do rótulo — o mesmo painel lia de dois jeitos.
  const stat = (label, val, hint) => cartao(label, val, hint);
  const section = (title, body, note) => `<section class="admin-section"><h2>${esc(title)}</h2>${body}${note ? `<p class="admin-note">${esc(note)}</p>` : ""}</section>`;
  const table = (heads, rows) => rows.length
    ? `<div class="adm-scroll"><table class="admin-table"><thead><tr>${heads.map((h) => `<th${h.num ? ' class="num"' : ""}>${esc(h.t)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`
    : `<p class="admin-empty">—</p>`;
  // Tabela PAGINADA. Ranking comprido (60 cartas, 15 origens, todas as buscas)
  // numa tabela só empurrava o resto da aba pra longe — no celular, 60 linhas
  // são 20 telas de rolagem. As linhas ficam num registro por id e só o bloco
  // da tabela é redesenhado ao trocar de página; a página de cada tabela fica
  // guardada enquanto o painel está aberto.
  const PAGED = {};
  function paged(id, heads, rows, per) {
    PAGED[id] = { heads, rows, per: per || 10 };
    return `<div class="adm-paged" data-paged="${esc(id)}">${pagedInner(id)}</div>`;
  }
  function pagedInner(id) {
    const tb = PAGED[id];
    if (!tb) return "";
    const pg = pageSlice(tb.rows, state.pages[id] || 1, tb.per);
    state.pages[id] = pg.page;
    if (!pg.total) return `<p class="admin-empty">Sem dados no período.</p>`;
    const nav = pg.pages > 1
      ? `<nav class="adm-pager" aria-label="Paginação">
          <button type="button" class="chip" data-page="${esc(id)}" data-dir="-1" aria-label="Página anterior"${pg.page <= 1 ? " disabled" : ""}>${ICON.prev}</button>
          <span class="adm-pager-info">${esc(fmt(pg.from))}–${esc(fmt(pg.to))} de ${esc(fmt(pg.total))}</span>
          <button type="button" class="chip" data-page="${esc(id)}" data-dir="1" aria-label="Próxima página"${pg.page >= pg.pages ? " disabled" : ""}>${ICON.next}</button>
        </nav>`
      : "";
    return table(tb.heads, pg.rows) + nav;
  }
  const sinal = (x) => (x == null ? "—" : `${x >= 0 ? "+" : "−"}${Math.abs(100 * x).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
  const lastDef = (serie, k) => { for (let i = (serie || []).length - 1; i >= 0; i--) if (serie[i][k] != null) return serie[i][k]; return null; };
  // Nome da carta quando o catálogo já resolveu (resolveNames), senão o id.
  const nameOf = (g, id) => state.names[`${g}:${id}`];
  const cardCell = (g, id) => {
    const n = nameOf(g, id);
    return `<a href="${esc(cardLink(g, id))}">${n ? esc(n) : `<span class="adm-mono">${esc(id)}</span>`}</a>${n ? `<br><small class="adm-mono">${esc(id)}</small>` : ""}`;
  };
  const cardLink = (g, id) => `cards?game=${encodeURIComponent(g)}&card=${encodeURIComponent(id)}`;
  const gameChip = (g) => `<span class="adm-game" style="--g:${esc(gameColor(g))}">${esc(gameName(g))}</span>`;
  const cardRow = (c, cols) => `<tr><td>${gameChip(c.game)}</td><td>${cardCell(c.game, c.card_id)}</td>${cols.map((k) => `<td class="num">${esc(fmt(c[k]))}</td>`).join("")}</tr>`;

  // ── v3: cartão com régua, marcos e janela de dias ────────────────────────
  // Selo da variação contra o período anterior. `ruim` inverte a cor (erro
  // que sobe é vermelho). Abaixo de 2% é "igual": oscilação, não notícia.
  function deltaChip(a, b, ruim) {
    const v = variacao(a, b);
    if (v == null) return Number(a) > 0 ? `<span class="adm-delta adm-delta-novo">novo</span>` : "";
    const igual = Math.abs(v) < 0.02;
    const cls = igual ? "adm-delta-igual" : (v > 0) !== !!ruim ? "adm-delta-bom" : "adm-delta-ruim";
    return `<span class="adm-delta ${cls}">${igual ? "" : v > 0 ? ICON.sobe : ICON.desce}${esc(sinal(v))}</span>`;
  }
  // Cartão do Resumo: o número, a variação, o valor de antes e a forma da
  // série (o período tracejado atrás). `o.antes` troca o texto do "antes".
  function kpi(rotulo, valor, a, b, o) {
    const op = o || {};
    const antes = op.antes != null ? op.antes : `antes: ${fmt(b)}`;
    return `<div class="admin-stat adm-kpi"><span class="admin-stat-label">${esc(rotulo)}</span><span class="admin-stat-val">${esc(valor)}</span><span class="adm-kpi-cmp">${deltaChip(a, b, op.ruim)}<small>${esc(antes)}</small></span>${op.serie ? sparkline(op.serie, { fantasma: op.fantasma, cor: op.ruim ? "#dc2626" : "var(--accent)" }) : ""}${op.nota ? `<span class="admin-stat-hint">${esc(op.nota)}</span>` : ""}</div>`;
  }
  // Cartão sem régua no MESMO desenho do kpi (rótulo em cima). `texto` =
  // o valor é uma palavra ("Minha coleção"), não um número: fonte menor e
  // quebra de linha, senão o nome da área estoura o cartão.
  function cartao(rotulo, valor, nota, texto) {
    return `<div class="admin-stat adm-kpi${texto ? " adm-stat-txt" : ""}"><span class="admin-stat-label">${esc(rotulo)}</span><span class="admin-stat-val">${esc(valor)}</span>${nota ? `<span class="admin-stat-hint">${esc(nota)}</span>` : ""}</div>`;
  }
  // Marcos do gráfico: os anotados (admin_notas) + o começo de cada campanha
  // que a admin_pulso achou sozinha (utm com 5+ visitantes).
  function marcosDe(notas, pulso) {
    const m = (Array.isArray(notas) ? notas : []).map((n) => ({ day: String(n.dia).slice(0, 10), texto: n.texto, tipo: n.tipo }));
    ((pulso && pulso.campanhas) || []).forEach((c) => {
      const day = String(c.inicio).slice(0, 10);
      if (m.some((x) => x.day === day && x.tipo === "campanha")) return;
      m.push({ day, tipo: "campanha", texto: `Começou ${c.fonte}${c.campanha ? ` / ${c.campanha}` : ""} (${fmt(c.visitantes)} visitantes)` });
    });
    return m.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  }
  // Os últimos n dias (data local, que é a de Brasília pra quem abre o painel)
  // — pra série que só traz os dias com dado não encolher o eixo.
  function diasJanela(n) {
    const out = [], hoje = new Date();
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - i, 12);
      out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    }
    return out;
  }
  // Aviso de aba que precisa da 20261009a.
  const pedeV3 = (oque) => `<p class="adm-banner">${esc(oque)} precisa da migração <code>supabase/migrations/20261009a_admin_v3.sql</code> — aplique no SQL Editor. Nada se perde enquanto isso: estas telas só leem eventos que já chegam.</p>`;
  // Pedaço opcional que FALHOU (≠ migração pendente, que é undefined): o
  // motivo e o botão, sem esconder o resto da aba.
  const naoVeio = (key, oque) => `<p class="adm-banner">${esc(oque)} não carregou: ${esc(motivo(state.falha[key]))}. ${deNovo}</p>`;

  // ── Abas ──────────────────────────────────────────────────────────────────
  function tabGeral(d) {
    const o = d.overview || {}, daily = d.daily || [];
    const totalViews = (o.pageviews || 0) + (o.pageviews_bot || 0);
    const gamesViews = (d.games && d.games.views) || [];
    return `
      <div class="admin-stats">
        ${stat("Visitantes hoje", fmt(o.dau), "gente, anônimo")}
        ${stat("Visitantes 7 dias", fmt(o.wau))}
        ${stat("Visitantes 30 dias", fmt(o.mau))}
        ${stat("Logados hoje", fmt(o.dau_users), "contas ativas")}
        ${stat("Logados 7 dias", fmt(o.wau_users))}
        ${stat("Logados 30 dias", fmt(o.mau_users))}
      </div>
      <div class="admin-stats">
        ${stat(`Pageviews (${d.days}d)`, fmt(o.pageviews), "só gente")}
        ${stat("Orgânico", pct(o.pageviews, totalViews), `${fmt(o.pageviews_bot)} de robô`)}
        ${stat("Contas", fmt(o.total_users), `${fmt(o.new_users)} novas no período`)}
        ${stat("Com coleção na nuvem", fmt(o.collections_users))}
        ${stat("Login nos últimos 30d", fmt(o.signed_in_30d), "pelo Supabase")}
        ${stat("Perfis públicos", fmt(o.public_profiles))}
      </div>
      ${section(`Pageviews por dia (${d.days} dias)`, dailyBars(daily, Object.assign(CW(), { aria: "Pageviews por dia, gente e robôs" })))}
      ${section("Visitantes × logados por dia", lines(daily, [
        { key: "visitors", label: "Visitantes", color: "var(--accent)" },
        { key: "users", label: "Logados", color: "#2563eb" },
        { key: "signups", label: "Contas novas", color: "#16a34a" }
      ], Object.assign(CW(), { aria: "Visitantes, logados e contas novas por dia" })))}
      <div class="adm-grid-2">
        ${section("Pageviews por jogo", treemap(gamesViews.map((g) => ({ label: gameName(g.game), value: g.views, color: gameColor(g.game), text: gameInk(g.game), hint: `${fmt(g.visitors)} visitantes` })), Object.assign(CWT(), { aria: "Mosaico de pageviews por jogo" })))}
        ${section("Páginas mais acessadas", hbars(((d.paths && d.paths.top) || []).slice(0, 12).map((p) => ({ label: pageName(p.path), value: p.views, sub: `${fmt(p.visitors)} visitantes` }))))}
      </div>`;
  }

  function tabAudiencia(d, pu, geo) {
    const a = d.audience || {}, r = d.retention || {};
    const hours = Array.from({ length: 24 }, (_, h) => ({ label: `${h}h`, title: `${h}h–${h + 1}h`, value: ((a.hours || []).find((x) => x.h === h) || {}).views || 0 }));
    const dows = DOW.map((n, i) => ({ label: n, value: ((a.weekdays || []).find((x) => x.dow === i) || {}).views || 0 }));
    return `
      <div class="admin-stats">
        ${stat("Visitantes no período", fmt(r.visitors))}
        ${stat("Novos", fmt(r.new_visitors), "primeira visita no período")}
        ${stat("Voltaram em outro dia", pct(r.returning, r.visitors), `${fmt(r.returning)} visitantes`)}
        ${stat("Retenção 7 dias", pct(r.cohort_back7, r.cohort), `${fmt(r.cohort_back7)} de ${fmt(r.cohort)} voltaram 7+ dias depois`)}
      </div>
      ${secaoMapa(geo, 12)}
      ${secoesPaises(geo)}
      ${section("Funil: visitante → conta", funnel([
        { label: "visitantes (gente)", value: r.visitors, color: "var(--accent)" },
        { label: "engajados", value: r.engaged, color: "#d97706", hint: "2+ pageviews ou uma ação de produto" },
        { label: "logados", value: r.logged, color: "#2563eb", hint: "visitaram com sessão ativa" },
        { label: "contas novas", value: r.signups, color: "#16a34a", hint: "cadastros no período (Supabase)" }
      ]), "Retenção compara a primeira visita de cada uuid anônimo com as seguintes. Quem limpa o navegador vira visitante novo.")}
      <div class="adm-grid-3">
        ${section("Dispositivo", partes((a.devices || []).map((x, i) => ({ label: DEVICE[x.k] || x.k, value: x.views, color: colorAt(i) })), { aria: "Pageviews por tipo de dispositivo" }))}
        ${section("Idioma do navegador", partes((a.langs || []).map((x, i) => ({ label: LANG[x.k] || x.k, value: x.views, color: colorAt(i) })), { aria: "Pageviews por idioma" }))}
        ${section("Sites de origem", hbars((a.referrers || []).map((x) => ({ label: x.k, value: x.views, sub: `${fmt(x.visitors)} visitantes` }))), "Só o domínio de origem quando vem de fora. Acesso direto, app instalado e buscas sem referrer não aparecem.")}
      </div>
      ${pu && pu.hora_semana ? section("Quando o site é usado (hora × dia da semana, Brasília)", mapaCalor(pu.hora_semana),
        "Cada quadrado é uma hora de um dia da semana; mais forte = mais páginas vistas. Os dois gráficos separados (hora, dia) escondem que o pico de sábado pode ser de manhã e o de terça à noite — é a grade pra marcar post, push e campanha.") : ""}
      <div class="adm-grid-2">
        ${section("Hora do dia (Brasília)", columns(hours, Object.assign(CWS(), { aria: "Pageviews por hora do dia" })))}
        ${section("Dia da semana", columns(dows, Object.assign(CWS(), { aria: "Pageviews por dia da semana" })))}
      </div>`;
  }

  function tabConteudo(d) {
    const g = d.games || {}, c = d.cards || {};
    const col = g.collection || [], wl = g.wishlist || [];
    const wantsOf = (game) => (wl.find((x) => x.game === game) || {}).wants;
    const byGame = {};
    (c.by_game || []).forEach((x) => { (byGame[x.game] = byGame[x.game] || []).push(x); });
    const gamesOrder = col.map((x) => x.game).filter((x) => byGame[x]);
    return `
      <div class="adm-grid-2">
        ${section("Cópias cadastradas por jogo", treemap(col.map((x) => ({ label: gameName(x.game), value: x.copies, color: gameColor(x.game), text: gameInk(x.game), hint: `${fmt(x.users)} usuários · ${fmt(x.cards)} cartas distintas` })), Object.assign(CWT(), { aria: "Mosaico de cópias por jogo" })), "Lê o save sincronizado de cada conta (só quem tem conta entra).")}
        ${section("Usuários por jogo", partes(col.map((x) => ({ label: gameName(x.game), value: x.users, color: gameColor(x.game) })), { aria: "Usuários com coleção por jogo" }))}
      </div>
      ${section("Coleção por jogo", table(
        [{ t: "Jogo" }, { t: "Usuários", num: true }, { t: "Cartas distintas", num: true }, { t: "Cópias", num: true }, { t: "Na wishlist", num: true }],
        col.map((x) => `<tr><td>${gameChip(x.game)}</td><td class="num">${esc(fmt(x.users))}</td><td class="num">${esc(fmt(x.cards))}</td><td class="num">${esc(fmt(x.copies))}</td><td class="num">${esc(fmt(wantsOf(x.game)))}</td></tr>`)
      ))}
      ${section("Cartas mais cadastradas (todas as contas)", table(
        [{ t: "Jogo" }, { t: "Carta" }, { t: "Usuários", num: true }, { t: "Cópias", num: true }],
        (c.top || []).map((x) => cardRow(x, ["users", "copies"]))
      ), "Ordenado por quantas contas têm a carta; o id abre a carta no catálogo.")}
      ${section("Top por jogo", gamesOrder.length ? `<div class="adm-grid-3">${gamesOrder.map((game) => `<div class="adm-sub"><h3>${gameChip(game)}</h3>${hbars(byGame[game].map((x) => ({ label: x.card_id, value: x.users, href: cardLink(game, x.card_id), color: gameColor(game), sub: `${fmt(x.copies)} cópias` })))}</div>`).join("")}</div>` : `<p class="admin-empty">—</p>`)}
      <div class="adm-grid-2">
        ${section("Mais desejadas (wishlist)", table(
          [{ t: "Jogo" }, { t: "Carta" }, { t: "Usuários", num: true }],
          (c.wanted || []).map((x) => cardRow(x, ["users"]))
        ))}
        ${section("Mais visitadas (contador público)", table(
          [{ t: "Jogo" }, { t: "Carta" }, { t: "Visitas", num: true }],
          (c.viewed || []).map((x) => cardRow(x, ["views"]))
        ), "Contador de card_views: inclui visitantes sem conta e sem consentimento de medição.")}
      </div>`;
  }

  // ── Funil de ativação (RPC admin_funnel, migração 20260919a) ──────────────
  // As "Ações concluídas" abaixo dizem quantos TERMINARAM algo. Não dizem onde
  // a pessoa desiste — e é a queda entre dois passos que aponta o que consertar.
  // Cada passo é subconjunto do anterior, então a porcentagem é sempre contra o
  // passo de cima, nunca contra o total.
  function funilPassos(f) {
    const sc = (f && f.scan) || {};
    // O funil conta TENTATIVAS DE LEITURA, e começa nelas — não nas aberturas
    // do scanner. Aberturas e tentativas não são conjuntos aninhados (uma
    // sessão tem N leituras), então pôr as duas na mesma escada dava "428% do
    // passo anterior" e uma barra transbordando: número que só pode confundir.
    // As aberturas viram contexto nos cartões de cima, onde são comparáveis
    // com pessoas e sessões.
    const passos = [
      ["Tentou ler uma carta", sc.tentativas || 0, "disparos da câmera"],
      ["Leu o código", sc.leu || 0, "o OCR extraiu um código da carta"],
      ["Achou no catálogo", sc.achou || 0, "o código casou com uma carta"],
      ["Adicionou à coleção", sc.adicionou || 0, "virou carta na coleção"]
    ];
    const topo = passos[0][1] || 0;
    const linhas = passos.map(([label, n, hint], i) => {
      const ant = i ? passos[i - 1][1] : n;
      const pct = ant > 0 ? Math.min(100, Math.round((n / ant) * 100)) : 0;
      const larg = topo > 0 ? Math.min(100, Math.max(2, Math.round((n / topo) * 100))) : 0;
      return `<div class="adm-funil-passo">
        <div class="adm-funil-head"><span>${esc(label)}</span><strong>${esc(fmt(n))}</strong></div>
        <div class="adm-funil-barra"><span style="width:${larg}%"></span></div>
        <div class="adm-funil-hint">${i ? `${pct}% do passo anterior · ` : ""}${esc(hint)}</div>
      </div>`;
    }).join("");
    const secas = sc.secas || 0;
    const nota = sc.sessoes
      ? `${fmt(sc.aberturas || 0)} aberturas do scanner por ${fmt(sc.pessoas || 0)} pessoas geraram estas ${fmt(sc.tentativas || 0)} leituras. ${fmt(secas)} de ${fmt(sc.sessoes)} sessões fecharam sem adicionar nenhuma carta (${Math.round((secas / sc.sessoes) * 100)}%).`
      : "Nenhuma sessão de scanner no período.";
    return `<div class="adm-funil">${linhas}</div><p class="admin-note">${esc(nota)}</p>`;
  }

  // ── Precisão do scanner (migração 20260928b) ──────────────────────────────
  // O funil diz se a leitura ACHOU uma carta, não se era a CERTA. Quem troca o
  // 1º resultado por outra opção, ou desiste e digita o código, está dizendo
  // que o scanner errou — é a taxa de erro de verdade. "A foto escolheu" mede
  // a conferência pela imagem (src/scan.js), que desempata as cartas com o
  // mesmo código impresso (Alternate Art, Parallel, Manga). Com a RPC antiga
  // (sem as chaves novas) fica o aviso, não um "0%" que pareceria medido.
  function precisaoScanner(f) {
    const sc = (f && f.scan) || {};
    if (sc.trocou == null) return `<p class="admin-note">${esc("Aplique a migração 20260928b (supabase/migrations) pra ver a precisão do scanner.")}</p>`;
    const pctInt = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "—");
    const achou = sc.achou || 0;
    return `<div class="admin-stats">
        ${stat("1º resultado aceito", pctInt(Math.max(0, achou - (sc.trocou || 0)), achou), "leituras que acharam carta e não foram trocadas por outra opção")}
        ${stat("Com mais de uma opção", pctInt(sc.ambiguas || 0, achou), "o mesmo código casou com várias cartas")}
        ${stat("A foto escolheu", pctInt(sc.pela_foto || 0, sc.ambiguas || 0), "das leituras com várias opções, em quantas a imagem mudou a 1ª")}
        ${stat("Digitou o código", fmt(sc.digitou || 0), `buscas à mão na folha de correção (${pctInt(sc.digitou || 0, sc.tentativas || 0)} das leituras)`)}
      </div>`;
  }

  function tabFunil(f, ret, eg) {
    const ob = (eg && eg.onboarding) || {}, ps = (eg && eg.push) || {};
    const PASSO = { carta: "1ª carta na coleção", csv: "Importou uma planilha", lista: "Criou uma lista", app: "Instalou o app" };
    const cad = f.cadastro || [];
    const VIA = { ui: "Busca e tiles", scan: "Scanner", csv: "Importação CSV", lista: "Listas" };
    const totalCartas = cad.reduce((n, x) => n + (x.cartas || 0), 0);
    const melhorRitmo = cad.reduce((m, x) => (x.cartas_min > (m ? m.cartas_min : 0) ? x : m), null);
    const j = (ret && ret.jornada) || {};
    const t1 = f.scan_t1_ms ? `${Math.round(f.scan_t1_ms / 1000)}s` : "—";
    const jogos = f.scan_jogos || [];
    const pctInt = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "—");
    return `
      <div class="admin-stats">
        ${stat("Ativados", fmt(f.ativados || 0), "cadastraram a 1ª carta da vida")}
        ${stat("Abriram o scanner", fmt((f.scan || {}).pessoas || 0), `${fmt((f.scan || {}).aberturas || 0)} aberturas`)}
        ${stat("Até a 1ª carta", t1, "mediana: câmera aberta → carta na coleção")}
        ${stat("Cartas cadastradas", fmt(totalCartas), "cartas novas, não cópias a mais")}
        ${stat("Ritmo do scanner", (() => { const r = cad.find((x) => x.via === "scan"); return r && r.cartas_min ? `${r.cartas_min}/min` : "—"; })(), "mediana de cartas por minuto")}
        ${stat("Contas novas", fmt((f.signups || []).reduce((n, x) => n + x.n, 0)), (f.signups || []).map((x) => `${x.m}: ${fmt(x.n)}`).join(" · ") || "nenhuma no período")}
      </div>
      ${section(`Jornada de quem chegou nos últimos ${f.days} dias`, funnel([
        { label: "visitantes novos", value: j.visitantes, color: "var(--accent)" },
        { label: "engajaram", value: j.engajados, color: "#d97706", hint: "2+ páginas vistas" },
        { label: "ativaram", value: j.ativados, color: "#16a34a", hint: "puseram a 1ª carta na coleção" },
        { label: "10+ cartas", value: j.dez, color: "#0891b2", hint: "somando todas as rajadas de cadastro" },
        { label: "entraram com conta", value: j.contas, color: "#2563eb", hint: "criaram conta ou visitaram logados" },
        { label: "voltaram 7+ dias depois", value: j.voltaram, color: "#7c3aed", hint: `só ${fmt(j.el7)} deles chegaram há 7+ dias — é o teto deste passo` },
        { label: "criaram deck ou link", value: j.criaram, color: "#db2777", hint: "conteúdo que outras pessoas veem" }
      ]), "A porcentagem é sempre contra os visitantes novos do topo, e os passos não são uma escada: dá pra criar conta sem ter ativado. A unidade é o navegador (uuid anônimo), então quem usa celular e computador conta duas vezes.")}
      ${section(`Funil do scanner (${f.days} dias)`, funilPassos(f),
        "Cada passo é subconjunto do anterior. A maior queda entre dois passos é onde o produto está perdendo a pessoa.")}
      ${section("Precisão do scanner", precisaoScanner(f),
        "\"Aceito\" = leituras que acharam carta menos as em que a pessoa trocou o 1º resultado. Cartas/min (acima) é a régua de ritmo; esta é a de acerto.")}
      ${section("Scanner por jogo", table(
        [{ t: "Jogo" }, { t: "Sessões", num: true }, { t: "Leu o código", num: true }, { t: "Achou a carta", num: true }, { t: "1º aceito", num: true }, { t: "Sessões secas", num: true }],
        jogos.map((x) => `<tr><td>${gameChip(x.game)}</td><td class="num">${esc(fmt(x.sessoes))}</td><td class="num">${esc(pctInt(x.leu, x.tentativas))}</td><td class="num">${esc(pctInt(x.achou, x.leu))}</td><td class="num">${esc(x.trocou == null ? "—" : pctInt(Math.max(0, x.achou - x.trocou), x.achou))}</td><td class="num">${esc(pctInt(x.secas, x.sessoes))}</td></tr>`)),
        "\"Leu\" = leituras que extraíram código ÷ tentativas; \"achou\" = códigos que casaram com o catálogo ÷ lidos; \"1º aceito\" = achadas em que a pessoa não trocou o 1º resultado. Jogo com leitura boa e achou ruim é buraco no catálogo, não no OCR.")}
      ${section("Ritmo de cadastro por caminho", table(
        [{ t: "Caminho" }, { t: "Cartas", num: true }, { t: "Rajadas", num: true }, { t: "Pessoas", num: true }, { t: "Cartas/min", num: true }],
        cad.map((x) => `<tr><td>${esc(VIA[x.via] || x.via)}</td><td class="num">${esc(fmt(x.cartas))}</td><td class="num">${esc(fmt(x.rajadas))}</td><td class="num">${esc(fmt(x.pessoas))}</td><td class="num">${esc(x.cartas_min == null ? "—" : String(x.cartas_min))}</td></tr>`)),
        `Uma "rajada" é uma sequência de cadastros sem 20s de pausa. Cartas/min é a mediana entre rajadas de 5+ cartas.${melhorRitmo && melhorRitmo.cartas_min ? ` Hoje o caminho mais rápido é "${VIA[melhorRitmo.via] || melhorRitmo.via}", com ${melhorRitmo.cartas_min} cartas/min.` : ""}`)}
      <div class="adm-grid-2">
        ${section("Onde o login barrou", hbars((f.gate_paginas || []).map((x) => ({ label: pageName(x.pagina), value: x.n }))),
          `${fmt(f.gate_pessoas || 0)} pessoas bateram no portão; ${fmt(f.gate_conv || 0)} (${pctInt(f.gate_conv || 0, f.gate_pessoas || 0)}) entraram depois — criaram conta ou voltaram logadas.`)}
        ${section("App instalado", `<div class="admin-stats">${stat("Instalações", fmt(f.instalacoes || 0), `nos ${f.days} dias`)}</div>`,
          "Evento appinstalled do navegador (Android/desktop). No iPhone a instalação é pelo menu Compartilhar e o navegador não avisa — lá o sinal é a visita já aberta como app (aba Retenção).")}
      </div>
      <div class="adm-grid-2">
        ${section("Primeiros passos (checklist do Dashboard)", `${hbars(Object.keys(PASSO).map((k) => ({ label: PASSO[k], value: ((ob.passos || []).find((x) => x.passo === k) || {}).n || 0, sub: pct(((ob.passos || []).find((x) => x.passo === k) || {}).n || 0, ob.pessoas) })))}
          <p class="admin-note">${esc(`${fmt(ob.pessoas)} pessoas viram o checklist; ${fmt(ob.dispensou)} dispensaram. Passos concluídos: ${(ob.por_feitos || []).map((x) => `${x.f} → ${fmt(x.n)}`).join(" · ") || "—"}.`)}</p>`,
          "A foto mais recente de cada navegador no período: qual passo trava é onde o onboarding precisa de ajuda.")}
        ${section("Alertas de wishlist (push)", funnel([
          { label: "avisos enviados", value: ps.enviados, color: "var(--accent)" },
          { label: "aberturas", value: ps.aberturas, color: "#2563eb", hint: `${fmt(ps.pessoas)} pessoas` },
          { label: "clicaram numa loja em até 1h", value: ps.loja_1h, color: "#16a34a" }
        ]), "Enviados vem do robô semanal do push; abertura é a visita com utm_source=push. É o caminho mais curto até uma compra — e o argumento pra alerta patrocinado.")}
      </div>`;
  }

  function tabProduto(d) {
    const o = d.overview || {}, p = d.product || [], dk = d.decks || {}, g = d.games || {};
    const ev = (n) => p.find((x) => x.name === n) || {};
    return `
      <div class="admin-stats">
        ${Object.keys(EVENT_NAME).map((n) => stat(EVENT_NAME[n], fmt(ev(n).n || 0), ev(n).n ? `${fmt(ev(n).visitors)} visitantes · ${fmt(ev(n).users)} logados` : `nenhuma nos ${d.days}d`)).join("")}
      </div>
      <div class="admin-stats">
        ${stat("Decks publicados", fmt(o.decks), "na galeria")}
        ${stat("Visitas em decks", fmt(o.deck_views), "acumulado")}
        ${stat("Links compartilhados", fmt(o.shares), "coleções, fichários e decks")}
        ${stat("Preços da comunidade", fmt(o.price_points), "pontos contribuídos")}
        ${stat("Assinaturas de push", fmt(o.push_subs))}
      </div>
      ${section(`Ações concluídas (${d.days} dias)`, hbars(p.map((x) => ({ label: EVENT_NAME[x.name] || x.name, value: x.n, sub: `${fmt(x.visitors)} visitantes` }))), "Cada evento é uma ação que a pessoa terminou (importou, exportou, criou deck…), não um clique de caminho.")}
      <div class="adm-grid-2">
        ${section("Decks mais vistos", table(
          [{ t: "Deck" }, { t: "Jogo" }, { t: "Visitas", num: true }],
          (dk.top || []).map((x) => `<tr><td><a href="decks?s=${esc(encodeURIComponent(x.id))}">${esc(x.title || "(sem título)")}</a><br><small>${esc(x.created_at ? new Date(x.created_at).toLocaleDateString("pt-BR") : "")}</small></td><td>${gameChip(x.game)}</td><td class="num">${esc(fmt(x.views))}</td></tr>`)
        ))}
        <div class="adm-col">
          ${section("Decks publicados por jogo", partes((g.decks || []).map((x) => ({ label: gameName(x.game), value: x.decks, color: gameColor(x.game) })), { aria: "Decks por jogo" }))}
          ${section("Links por tipo", partes((dk.by_kind || []).map((x, i) => ({ label: { collection: "Coleção", binder: "Fichário", deck: "Deck" }[x.kind] || x.kind, value: x.n, color: colorAt(i + 1) })), { aria: "Compartilhamentos por tipo" }))}
        </div>
      </div>`;
  }

  // ── Técnico › Qualidade ───────────────────────────────────────────────
  // v2 (2026-10-03, migração 20261003a, docs/PLANO-TECNICO.md D0/D3): os
  // erros separados em celular × desktop — a pergunta da campanha paga. A
  // admin_erros tira robô, junta o mesmo bug entre levas (o hash do arquivo
  // abria uma linha por deploy) e vale RETROATIVO: o evento antigo, sem
  // aparelho, ganha o do pageview do mesmo navegador. A taxa (erros a cada
  // mil visitas, % dos visitantes com erro) é o que compara os dois lados;
  // volume sozinho só repete quem teve mais tráfego.
  const APARELHOS = [["todos", "Todos"], ["m", "Celular"], ["d", "Desktop"]];
  const CLASSE = {
    app: ["app externo", "componente do navegador embutido no aplicativo"],
    recuperado: ["recuperado", "o recurso carregou após a falha inicial"],
    persistente: ["persistente", "o recurso continuou indisponível após a nova tentativa"],
    investigar: ["investigar", "pode ser bug nosso: traduza a fonte (scripts/decodifica-erro.mjs) e reproduza no navegador da maioria"],
    rede: ["rede", "um pedido de rede que falhou (4G caindo, aba fechada, bloqueador)"],
    terceiro: ["terceiro", "script de outro domínio (AdSense, Turnstile, beacon) — o navegador esconde o detalhe"],
    extensao: ["extensão", "extensão do navegador da pessoa"],
    "leva velha": ["leva velha", "página aberta antes de um deploy pedindo arquivo que saiu do ar"],
    recurso: ["recurso", "script/CSS do próprio site que não carregou"],
    csp: ["CSP", "algo barrado pela política de segurança (host novo de imagem, script)"],
    armazenamento: ["armazenamento", "localStorage cheio ou bloqueado"],
    falha: ["falha", "falha tratada que o usuário sente (câmbio, catálogo…)"],
    ruido: ["ruído", "aviso inofensivo do navegador"]
  };
  const INFRA = ["leva velha", "recurso", "csp", "armazenamento", "falha"];
  const taxa = (t) => (t && t.views ? (1000 * (t.erros || 0)) / t.views : null);
  const fmtTaxa = (x) => (x == null ? "—" : x.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));

  function separacao(dados, filtro) {
    const { grupos, total, fora, views } = dados;
    const itens = Object.entries(GRUPOS_ERRO).map(([id, rotulo]) => {
      const n = grupos[id];
      return `<button type="button" class="admin-stat adm-grupo-erro" data-grupo-erro="${id}"${filtro ? ` aria-pressed="${filtro === id}"` : ""}>
        <span class="admin-stat-label">${rotulo}</span><span class="admin-stat-val">${esc(fmt(n))}</span>
        <span class="admin-stat-hint">${views ? esc(fmtTaxa(1000 * n / views)) + " por mil páginas" : "Sem páginas medidas"}</span></button>`;
    });
    return `<div class="admin-stats" role="group" aria-label="Origem e resultado">${itens.join("")}</div>
      <p class="admin-note">${esc(fmt(total))} registros na janela móvel de Qualidade. ${fora ? `A lista de assinaturas deixou ${esc(fmt(fora))} fora dos grupos. ` : ""}Cada registro entra em um só grupo. Recursos com nova tentativa ficam em Recuperados ou Persistentes. Os antigos sem resultado ficam em Sem conclusão.</p>`;
  }

  // O Resumo compara dias de calendário com o período anterior. A janela
  // móvel de Qualidade tem filtros próprios. Nunca subtraia uma da outra.
  function diagnosticoResumo(er) {
    if (!er) return `<p class="admin-note">Diagnóstico indisponível. <button type="button" class="chip" data-tab="qualidade">Abrir Qualidade</button></p>`;
    return separacao(diagnostico(er, "todos")) +
      `<p class="admin-note">Selecione um grupo para ver os registros. O total acima usa dias de calendário e filtros diferentes.</p>`;
  }

  // ── Técnico › Robôs (2026-12-16, admin_robos/20261216b) ──────────────────
  // O motivo de cada página ter virado robô. Desde a 20261217a o guard grava
  // o motivo (props.bt) e o user-agent manda: em 16/12 os "Automatizados"
  // eram quase todos a busca do ChatGPT, que diz quem é no user-agent mas
  // roda com o webdriver ligado, e a regra da leitura testava o webdriver
  // primeiro. Antes da 20261217a, o motivo segue recalculado na leitura (ver
  // notaMotivo). A ordem é a da pilha do gráfico, de baixo pra cima.
  const TIPO_ROBO = {
    declarado: ["Se identificam", "#9aa3ae", "user-agent de buscador, monitor ou ferramenta, ou sem user-agent, mesmo rodando automatizado (como a busca do ChatGPT)"],
    webdriver: ["Automatizados", "#d97706", "navegador comum com navigator.webdriver ligado (Selenium, Playwright…), sem dizer no user-agent que é robô"],
    raspador: ["Disfarçados de gente", "#dc2626", "navegador comum que só a regra própria pega — hoje, o raspador de Singapura/China de dez/2026"]
  };
  // Página de robô sem motivo gravado (de antes da 20261217a, ou o banco
  // ainda sem ela): lá o webdriver foi testado antes do user-agent, então
  // robô que se identifica e roda automatizado aparece em "Automatizados".
  // Some sozinha quando o período só tiver dias novos.
  function notaMotivo(rb) {
    const sem = rb.sem_motivo;
    if (sem === undefined) return " Até aplicar a migração 20261217a_robo_motivo.sql, robô que se identifica e roda automatizado (como a busca do ChatGPT) aparece em Automatizados.";
    if (!(Number(sem) > 0)) return "";
    return ` ${fmt(sem)} página${Number(sem) === 1 ? "" : "s"} do período ${Number(sem) === 1 ? "é" : "são"} de antes de o banco gravar o motivo: nelas, robô que se identifica e roda automatizado (como a busca do ChatGPT) aparece em Automatizados.`;
  }
  const NOTA_ROBOS = "Robô = user-agent de crawler/monitor, navegador sem user-agent, navigator.webdriver ligado ou o raspador de dez/2026 (Singapura/China, em chinês, no computador, sem site de origem e sem conta). Aqui só entra robô que executa o JS do site; o que só baixa o HTML (a maioria dos buscadores e das ferramentas de SEO) nunca manda evento — esse o Cloudflare vê, em Analytics › Tráfego e Security › Bots.";
  function robosAntigo(d) {
    d = d || {};   // o plano B também pode não ter vindo
    const o = d.overview || {}, daily = d.daily || [];
    return `
      <div class="adm-grid-2">
        ${section("Gente × robôs", partes([
          { label: "Gente", value: o.pageviews, color: "var(--accent)" },
          { label: "Robôs", value: o.pageviews_bot, color: "#9aa3ae" }
        ], { aria: "Proporção de pageviews de gente e de robôs" }), NOTA_ROBOS)}
        ${section("Páginas mais batidas por robô", hbars(((d.paths && d.paths.bots) || []).map((p) => ({ label: pageName(p.path), value: p.views, color: "#9aa3ae" }))))}
      </div>
      ${section("Robôs por dia", dailyBars(daily, Object.assign(CW(), { keyA: "bots", keyB: "__none", labelA: "Robôs", classA: "adm-bar-b", swatchA: "adm-swatch-b", aria: "Pageviews de robôs por dia" })))}`;
  }
  function tabRobos(d, rb) {
    if (rb === undefined) return `<p class="adm-banner">Tipo, país e navegadores dos robôs precisam da migração <code>supabase/migrations/20261216b_admin_robos.sql</code> (depois da 20261216a) — aplique no SQL Editor. Até lá, o resumo de sempre:</p>${robosAntigo(d)}`;
    if (!rb) return naoVeio("robos", "A quebra dos robôs") + robosAntigo(d);
    const T = rb.total || {}, A = rb.anterior || {}, n = rb.days || state.days;
    const tipos = Object.keys(TIPO_ROBO).map((k) => Object.assign({ tipo: k, pageviews: 0, navegadores: 0 }, (rb.tipos || []).find((x) => x.tipo === k)));
    const serie = rb.serie || [];
    const tudo = (Number(T.pageviews) || 0) + (Number(rb.gente) || 0);
    const disf = tipos.find((x) => x.tipo === "raspador");
    const paises = (rb.paises || []).map((x) => ({
      label: x.co === "??" ? "Sem país" : `${x.co} · ${nomePais(x.co)}`, value: x.pageviews, color: "#9aa3ae",
      sub: `${fmt(x.navegadores)} navegador${x.navegadores === 1 ? "" : "es"}`
    }));
    return `
      <div class="admin-stats adm-kpis">
        ${kpi("Páginas abertas por robô", fmt(T.pageviews), T.pageviews, A.pageviews, { ruim: true, antes: `antes: ${fmt(A.pageviews)}`, serie: serie.map((x) => x.declarado + x.webdriver + x.raspador), nota: `contra os ${n} dias anteriores` })}
        ${kpi("Navegadores-robô", fmt(T.navegadores), T.navegadores, A.navegadores, { ruim: true, serie: serie.map((x) => x.navegadores), nota: "cada um conta uma vez por dia" })}
        ${cartao("Parte do que foi aberto", pct(T.pageviews, tudo), `${fmt(rb.gente)} páginas de gente no mesmo período`)}
        ${cartao("Disfarçados de gente", fmt(disf.pageviews), `${fmt(disf.navegadores)} navegadores · ${pct(disf.pageviews, T.pageviews)} das páginas de robô`)}
      </div>
      ${section("Robôs por dia", barrasEmpilhadas(serie, Object.keys(TIPO_ROBO).map((k) => ({ key: k, label: TIPO_ROBO[k][0], color: TIPO_ROBO[k][1] })),
        Object.assign(CW(), { aria: "Páginas abertas por robô por dia, por tipo" })), "Páginas vistas por dia, empilhadas pelo motivo de cada uma contar como robô. Dia sem barra = nenhum robô que execute JS.")}
      <div class="adm-grid-2">
        ${section("Que tipo de robô", partes(tipos.map((x) => ({ label: TIPO_ROBO[x.tipo][0], value: x.pageviews, color: TIPO_ROBO[x.tipo][1] })), { aria: "Páginas de robô por tipo" }),
          tipos.map((x) => `${TIPO_ROBO[x.tipo][0]}: ${TIPO_ROBO[x.tipo][2]}`).join(". ") + "." + notaMotivo(rb))}
        ${section("De onde vêm", hbars(paises), "País de onde o pedido chegou (o do Cloudflare). Data center conta como o país do servidor, não da pessoa por trás.")}
      </div>
      <div class="adm-grid-2">
        ${section("O que mais abrem", hbars((rb.paginas || []).map((p) => ({ label: pageName(p.path), value: p.views, color: areaCor(areaDe(p.path)) }))), "A cor é a área do site.")}
        ${section("Jogos mais abertos por robô", hbars((rb.jogos || []).map((g) => ({ label: gameName(g.game), value: g.views, color: gameColor(g.game) }))))}
      </div>
      <p class="admin-note">${esc(NOTA_ROBOS)}</p>`;
  }

  // No Resumo, uma linha e não um 13º cartão (a grade já tem 12 e o 13º
  // sobrava sozinho numa linha — ver secaoMapa): os números de cima são só de
  // gente, e esta linha diz quanto ficou de fora e leva pra aba.
  function linhaRobos(o) {
    const bot = Number(o.pageviews_bot) || 0, tudo = bot + (Number(o.pageviews) || 0);
    if (!tudo) return "";
    return `<p class="admin-note">Robôs no período: <b>${esc(fmt(bot))}</b> páginas abertas (${esc(pct(bot, tudo))} de tudo que foi aberto), fora dos números acima. <button type="button" class="chip adm-mini" data-tab="robos">Ver em Técnico › Robôs</button></p>`;
  }

  function tabQualidade(d, er) {
    const robos = `<p class="admin-note">Gente × robôs, robôs por dia e de onde vêm ficam em <button type="button" class="chip adm-mini" data-tab="robos">Técnico › Robôs</button></p>`;
    if (!er) return qualidadeV1(d) + robos;

    const tot = er.totais || {}, m = tot.m || {}, dk = tot.d || {};
    const gente = Object.keys(tot).reduce((s, k) => s + (Number(tot[k].erros) || 0), 0);
    const ap = state.aparelho;
    const diag = diagnostico(er, ap);
    const filtro = state.grupoErro;
    const lista = diag.linhas.filter((a) => filtro === "todos" || grupoErro(a) === filtro);
    // Série: erros a cada mil visitas, por dia, celular × desktop.
    const porDia = new Map();
    (er.serie || []).forEach((x) => {
      const dia = String(x.dia).slice(0, 10);
      const o2 = porDia.get(dia) || { day: dia };
      if (x.d === "m" || x.d === "d") o2[x.d] = taxa(x) || 0;
      porDia.set(dia, o2);
    });
    const serie = Array.from(porDia.values()).sort((a, b) => (a.day < b.day ? -1 : 1))
      .map((x) => Object.assign({ m: 0, d: 0 }, x));
    const lado = (nome, t) => stat(`${nome} · registros por mil páginas`, fmtTaxa(taxa(t)),
      `${fmt(t.erros || 0)} registros · ${pct(t.navegadores || 0, t.visitantes || 0)} dos visitantes com registro`);
    const linha = (a) => {
      const grupo = grupoErro(a);
      const classe = ["app", "recuperado", "persistente"].includes(grupo) ? grupo : a.classe;
      const [rot, nota] = CLASSE[classe] || [classe, ""];
      const tipo = classe === "investigar" || classe === "persistente" ? "adm-classe adm-classe-investigar" : INFRA.indexOf(classe) >= 0 ? "adm-classe adm-classe-infra" : "adm-classe";
      const marcas = [].concat((a.browsers || []).map((x) => `${x.b} (${fmt(x.n)})`), (a.apps || []).map((x) => `no app ${x.iab} (${fmt(x.n)})`));
      const levas = (a.levas || []).length;
      return `<tr>
        <td><span class="${tipo}" title="${esc(nota)}">${esc(rot)}</span>
          <br><small>${esc(GRUPOS_ERRO[grupo])}</small></td>
        <td>${esc(a.msg)}${a.quadro ? `<br><small class="adm-mono">${esc(a.quadro)}</small>` : ""}${marcas.length ? `<br><small>${esc(marcas.join(" · "))}</small>` : ""}${levas ? `<br><small>${esc(`${levas} ${levas === 1 ? "leva" : "levas"}: ${(a.levas || []).join(", ")}`)}</small>` : ""}</td>
        <td class="num">${esc(fmt(a.vezes))}</td>
        <td class="num">${esc(fmt(a.celular))}</td>
        <td class="num">${esc(fmt(a.desktop))}</td>
        <td class="num">${esc(fmt(a.navegadores))}</td>
        <td><small>${esc(a.ultimo ? new Date(a.ultimo).toLocaleString("pt-BR") : "—")}</small>${a.fonte ? `<br><small class="adm-mono" title="Cole no scripts/decodifica-erro.mjs">${esc(String(a.fonte).trim().slice(0, 90))}</small>` : ""}</td>
      </tr>`;
    };
    return `
      <div class="adm-period adm-aparelho" role="group" aria-label="Aparelho">${APARELHOS.map(([id, rot]) => `<button type="button" class="chip" data-aparelho="${id}" aria-pressed="${ap === id}">${rot}</button>`).join("")}</div>
      <div class="admin-stats">
        ${lado("Celular", m)}
        ${lado("Desktop", dk)}
        ${stat("Registros no período", fmt(gente), `${fmt(er.dias)} dias, sem robô${tot["?"] && tot["?"].erros ? ` · ${fmt(tot["?"].erros)} sem aparelho (medição desligada)` : ""}`)}
      </div>
      ${section("Registros por mil páginas por dia", lines(serie, [
        { key: "m", label: "Celular (toque)", color: "var(--accent)" },
        { key: "d", label: "Desktop (ponteiro)", color: "#2563eb" }
      ], Object.assign(CW(), { aria: "Registros por mil páginas por dia, celular e desktop" })), "Inclui todos os grupos, até eventos externos e recuperados. Celular inclui tablets. Dia em UTC.")}
      ${section("Origem e resultado", separacao(diag, filtro) +
        `<button type="button" class="chip adm-todos-erros" data-grupo-erro="todos" aria-pressed="${filtro === "todos"}">Todos os grupos</button>`)}
      ${section(`${GRUPOS_ERRO[filtro] || "Todos os grupos"} · ${ap === "m" ? "celular" : ap === "d" ? "desktop" : "todos os aparelhos"} (${fmt(er.dias)} dias)`, paged("erros",
        [{ t: "Classe" }, { t: "Erro" }, { t: "Vezes", num: true }, { t: "Celular", num: true }, { t: "Desktop", num: true }, { t: "Navegadores", num: true }, { t: "Último · fonte" }],
        lista.map(linha), 15),
        "Uma linha reúne a mesma mensagem e fonte entre versões. Os filtros de aparelho e grupo se aplicam à tabela. A fonte com hash pode ser consultada com scripts/decodifica-erro.mjs.")}
      ${robos}`;
  }

  // Sem a 20261003a: a tabela antiga (7 dias, agrupada pela fonte com hash).
  function qualidadeV1(d) {
    const o = d.overview || {};
    const errs = state.errors;
    const errRows = Array.isArray(errs) ? errs.map((x) => `<tr><td>${esc(x.message)}<br><small>${esc(x.source || "")}</small></td><td class="num">${esc(fmt(x.hits))}</td><td class="num">${esc(fmt(x.users))}</td><td>${esc(x.last_seen ? new Date(x.last_seen).toLocaleString("pt-BR") : "—")}</td></tr>`) : [];
    return `
      <p class="adm-banner">A RPC <code>admin_erros</code> ainda não existe no banco: aplique <code>supabase/migrations/20261003a_erros_v2.sql</code> no SQL Editor pra ver os erros separados em celular × desktop (vale também pros dias que já passaram).</p>
      <div class="admin-stats">
        ${stat("Pageviews de gente", fmt(o.pageviews))}
        ${stat("Pageviews de robô", fmt(o.pageviews_bot), "executaram JS e mesmo assim se denunciaram")}
        ${stat("Orgânico", pct(o.pageviews, (o.pageviews || 0) + (o.pageviews_bot || 0)))}
        ${stat("Erros de JS", fmt(o.errors), `no período, robô incluído`)}
      </div>
      ${section("Erros de JS (7 dias)", errs === undefined
        ? `<p class="admin-empty">Carregando…</p>`
        : errRows.length ? table([{ t: "Erro" }, { t: "Vezes", num: true }, { t: "Usuários", num: true }, { t: "Último" }], errRows) : `<p class="admin-empty">Nenhum erro registrado.</p>`)}`;
  }

  // ── Crescimento (admin_growth: série diária da metrics_daily) ────────────
  function tabCrescimento(g, notas) {
    const serie = g.serie || [];
    const marcos = marcosDe(notas, null);
    if (!serie.length) return `<p class="admin-empty">A série ainda está vazia.</p>`;
    const ult = serie[serie.length - 1] || {};
    const mes = monthly(serie);
    const atual = mes[mes.length - 1] || {};
    const d30 = serie.length > 30 ? serie[serie.length - 31] : null;
    const cresc30 = d30 && d30.mau ? (ult.mau - d30.mau) / d30.mau : null;
    const inicioColecao = serie.find((d) => d.colecionadores != null);
    const ult120 = serie.slice(-120);
    return `
      <div class="admin-stats">
        ${stat("Visitantes 30 dias", fmt(ult.mau), cresc30 == null ? "a série ainda não tem 30 dias" : `${sinal(cresc30)} contra 30 dias atrás`)}
        ${stat("Logados 30 dias", fmt(ult.mau_users))}
        ${stat("Contas", fmt(ult.contas), `${fmt(atual.contas_novas || 0)} novas neste mês`)}
        ${stat("Colecionadores", fmt(lastDef(serie, "colecionadores")), "contas com carta na nuvem")}
        ${stat("Cópias catalogadas", fmt(lastDef(serie, "copias")), "somando todas as contas")}
        ${stat("Valor catalogado", brl(lastDef(serie, "valor_catalogado")), "R$ em cartas nas coleções")}
        ${stat("Ativações no mês", fmt(atual.ativacoes || 0), "1ª carta da vida")}
        ${stat("Valor enviado às lojas", brl(atual.valor_encaminhado || 0), "neste mês")}
      </div>
      ${section("Visitantes únicos, janela móvel", lines(ult120, [
        { key: "mau", label: "Últimos 30 dias", color: "var(--accent)" },
        { key: "wau", label: "Últimos 7 dias", color: "#2563eb" },
        { key: "dau", label: "No dia", color: "#16a34a" }
      ], Object.assign(CW(), { marcos, aria: "Visitantes únicos em janelas de 30, 7 e 1 dia" })),
        "Cada ponto é quantos visitantes únicos houve nos 30/7/1 dias até aquele dia. É a curva que investidor pede: MAU subindo e a distância entre MAU e DAU diminuindo (hábito).")}
      ${section("Por dia: ativações, contas novas e cliques em loja", lines(serie.slice(-90), [
        { key: "ativacoes", label: "Ativações", color: "#16a34a" },
        { key: "contas_novas", label: "Contas novas", color: "#2563eb" },
        { key: "cliques_loja", label: "Cliques em loja", color: "#d97706" }
      ], Object.assign(CW(), { marcos, aria: "Ativações, contas novas e cliques em loja por dia" })))}
      ${section("Mês a mês", paged("mes", [
        { t: "Mês" }, { t: "Visitantes 30d", num: true }, { t: "Crescimento", num: true }, { t: "Contas", num: true },
        { t: "Contas novas", num: true }, { t: "Ativações", num: true }, { t: "Cartas cadastradas", num: true }, { t: "Cliques em loja", num: true },
        { t: "Valor enviado", num: true }, { t: "Valor catalogado", num: true }
      ], mes.slice().reverse().map((m) => `<tr><td>${esc(m.mes)}${m.dias < 28 ? ` <small>(${m.dias} dias)</small>` : ""}</td><td class="num">${esc(fmt(m.mau))}</td><td class="num">${esc(sinal(m.cresc_mau))}</td><td class="num">${esc(fmt(m.contas))}</td><td class="num">${esc(fmt(m.contas_novas))}</td><td class="num">${esc(fmt(m.ativacoes))}</td><td class="num">${esc(fmt(m.cartas_add))}</td><td class="num">${esc(fmt(m.cliques_loja))}</td><td class="num">${esc(brl(m.valor_encaminhado))}</td><td class="num">${esc(m.valor_catalogado == null ? "—" : brl(m.valor_catalogado))}</td></tr>`), 12),
        `Estoques (visitantes 30d, contas) são o último dia do mês; fluxos somam o mês. A série vem da tabela metrics_daily: o que vem de eventos foi reconstruído 120 dias pra trás; colecionadores e cópias só existem desde ${inicioColecao ? new Date(inicioColecao.day + "T12:00:00").toLocaleDateString("pt-BR") : "o primeiro retrato"} (são fotografados no dia, não dá pra reconstruir).`)}`;
  }

  // ── Para parceiros: o kit que sai em PDF pra loja, anunciante e investidor ─
  // (2026-09-29) Era a própria tela impressa: sem marca, com o título "Admin -
  // Sleevu" e a URL do painel que o navegador carimba no papel, cartões
  // quebrando 5 + 1 por linha, as barras SUMINDO (são fundo, e fundo não
  // imprime por padrão) e meia página em branco antes de cada seção grande.
  // Agora é um documento A4 de quatro páginas desenhado pra papel — capa com
  // o wordmark e o que é o Sleevu, público, intenção de compra e como
  // trabalhar junto, com metodologia e contato — e a aba mostra a prévia fiel
  // do que sai. Paleta própria e fixa (.adm-kit no styles.css): o PDF é o
  // mesmo seja qual for o tema de quem imprime.
  // Continua valendo: só agregados, só números que se sustentam sozinhos.
  // Nada que identifique pessoa; as cartas vêm do índice de demanda, não da
  // coleção de alguém.
  //
  // Números do CATÁLOGO: os mesmos da .lp-stats da home (index.html) e do
  // og-image (scripts/og/og-image.html e og-image-pt.html). Ao recontar, mude
  // em todos.
  const KIT_CATALOGO = { cartas: "440 mil+", sets: "4.200+" };
  // Logos dos jogos: o mesmo mapa do src/app.js (que o admin não carrega).
  const KIT_LOGO = {
    pokemon: "game_pokemon.webp", lorcana: "game_lorcana-v2.webp", onepiece: "game_onepiece.webp",
    magic: "game_magic-v2.webp", fab: "game_fab.webp", gundam: "game_gundam-v2.webp", swu: "game_swu-v2.webp", cyberpunk: "game_cyberpunk.webp", sorcery: "game_sorcery-v2.webp", dbfw: "game_dbfw-v2.webp", dbs: "game_dbs.webp",
    ygo: "game_ygo-v2.webp", digimon: "game_digimon-v2.webp", riftbound: "game_riftbound-v2.webp",
    unionarena: "game_unionarena-v2.webp", narutocg: "game_naruto_2027.webp", naruto: "game_naruto-v2.webp", hxh: "game_hxh-v2.webp",
    dbc: "game_dbc-v3.webp", dbsb: "game_dbsb.webp", dbva: "game_dbva.webp", dbbw: "game_dbbw.webp", wow: "game_wow.webp", lotr: "game_lotr-v2.webp", dbz: "game_dbz-v2.webp", weiss: "game_weiss.webp", godzilla: "game_godzilla.webp", palworld: "game_palworld.webp", herorush: "game_herorush.webp", ikorr: "game_ikorr.webp", fftcg: "game_fftcg.webp", grandarchive: "game_grandarchive-v2.webp", hololive: "game_hololive.webp", shadowverse: "game_shadowverse-v2.webp", vanguard: "game_vanguard.webp", duelmasters: "game_duelmasters-v2.webp", narutomythos: "game_narutomythos.webp", narutokayou: "game_narutokayou.webp", harrypotter: "game_harrypotter.webp",
    mbc: "game_mbc-v2.webp", seiya: "game_seiya-v2.webp", seiyatc: "game_seiyatc.webp", seiyacr: "game_seiyacr.webp", fma: "game_fma.webp", pcd: "game_pcd.webp", pcda: "game_pcda.webp", cdm: "game_cdm-v2.webp", gcd: "game_gcd-v2.webp", gw: "game_gw-v2.webp", narutoboruto: "game_naruto_boruto.webp", narutotc: "game_naruto-v2.webp"
  };
  // Contato público: o mesmo da página Sobre e do data/ads.json (`contato`).
  const KIT_CONTATO = { email: "hi@sleevu.app", instagram: "@sleevu.app", site: "sleevu.app" };
  const KIT_PAGINAS = 4;
  // Casas da grade de logos da capa: 2 fileiras de 7 (ver logosDoKit).
  const KIT_LOGOS_CAPA = 14;
  // Largura do A4 em px CSS (210 mm a 96 dpi): a prévia é desenhada nela e
  // encolhe com zoom quando a tela é mais estreita (ajustaKit).
  const KIT_LARGURA = 794;
  const KIT_CORES = { vermelho: "#dc2626", escuro: "#101218", cinza: "#9aa3ae", claro: "#c9ced6" };

  // O wordmark vem do MESMO arquivo que o site usa, inline: dentro de <img> o
  // fill="currentColor" sai preto, e a máscara CSS do .brand é fundo, que o
  // papel só imprime com print-color-adjust. `n` renomeia os ids (clipPath e
  // glifos): dois wordmarks na mesma página com o mesmo id se atropelam.
  function carregaMarca() {
    if (state.marca != null) return Promise.resolve(state.marca);
    return fetch("assets/brand/sleevu-wordmark.svg")
      .then((r) => (r.ok ? r.text() : ""))
      .catch(() => "")
      .then((t) => { state.marca = /<svg[\s>]/.test(t) ? t.replace(/<\?xml[^>]*\?>\s*/i, "").trim() : ""; return state.marca; });
  }
  function marca(n) {
    if (!state.marca) return `<span class="adm-kit-marca-txt">Sleevu</span>`;
    return state.marca
      .replace(/\bid="([^"]+)"/g, `id="$1-k${n}"`)
      .replace(/#(font_\w+|clip_\d+)\b/g, `#$1-k${n}`)
      .replace("<svg ", `<svg aria-hidden="true" focusable="false" `);
  }

  // Porcentagem do kit: inteira a partir de 10% ("63%"), uma casa abaixo
  // ("4,8%") — no papel, "63,2%" é ruído.
  const pctK = (a, b) => {
    if (!b || a == null) return "—";
    const v = (100 * a) / b;
    return `${v.toLocaleString("pt-BR", { maximumFractionDigits: v >= 10 ? 0 : 1 })}%`;
  };
  // Barras do kit: rótulo e valor em cima, a barra embaixo em largura cheia —
  // cabe nos cartões estreitos do A4 (a .adm-hbars do painel reserva 170 px só
  // pro rótulo). `v` dá o tamanho da barra; `valor` é o texto da direita.
  // `min` (opcional) deixa o encaixaKit cortar a lista do fim até esse
  // tamanho quando a página passa da folha (as barras vêm do maior pro menor).
  function kitBarras(items, min) {
    const lista = (items || []).filter((it) => it && it.v > 0);
    if (!lista.length) return `<p class="adm-kit-vazio">Sem dados no período.</p>`;
    const teto = Math.max(...lista.map((it) => it.v));
    return `<ul class="adm-kit-barras"${min ? ` data-kit-min="${Number(min)}"` : ""}>${lista.map((it) => `<li><span class="adm-kit-barra-rot">${esc(it.label)}${it.sub ? ` <small>${esc(it.sub)}</small>` : ""}</span><b>${esc(it.valor)}</b><span class="adm-kit-trilho"><span style="width:${Math.max(1.5, (100 * it.v) / teto).toFixed(1)}%;background:${esc(it.cor || KIT_CORES.escuro)}"></span></span></li>`).join("")}</ul>`;
  }
  // Divisão em 100% (aparelho, idioma): uma barra fatiada e a legenda.
  function kitFatias(items) {
    const lista = (items || []).filter((it) => it && it.v > 0);
    const tot = lista.reduce((n, it) => n + it.v, 0);
    if (!tot) return `<p class="adm-kit-vazio">Sem dados no período.</p>`;
    return `<div class="adm-kit-fatias">${lista.map((it) => `<span style="width:${((100 * it.v) / tot).toFixed(2)}%;background:${esc(it.cor)}"></span>`).join("")}</div>
      <ul class="adm-kit-leg">${lista.map((it) => `<li><span class="adm-kit-sw" style="background:${esc(it.cor)}"></span>${esc(it.label)}<b>${esc(pctK(it.v, tot))}</b></li>`).join("")}</ul>`;
  }
  // Cartão de número. `delta` (fração) vira o selo verde/vermelho do lado.
  function kitNum(valor, rotulo, nota, delta) {
    const selo = delta == null ? "" : `<em class="${delta >= 0 ? "adm-kit-sobe" : "adm-kit-desce"}">${esc(sinal(delta))}</em> `;
    return `<div class="adm-kit-num"><strong>${esc(valor == null || valor === "" ? "—" : valor)}</strong><span>${esc(rotulo)}</span>${nota || selo ? `<small>${selo}${esc(nota || "")}</small>` : ""}</div>`;
  }
  const kitCard = (titulo, corpo) => `<div class="adm-kit-card"><h3>${esc(titulo)}</h3>${corpo}</div>`;

  // v5 (2026-11-11): o kit passa a ler o painel novo — a régua do período
  // anterior (admin_pulso), o país (admin_geo) e o movimento por jogo
  // (admin_jogos). Os três são opcionais: sem a migração de cada um, o kit
  // sai como antes naquele pedaço.
  // v6 (2026-12-13): + o anúncio pago (admin_pago, `pg`, opcional) e o
  // encaixe na folha (encaixaKit). Ver buscasDoKit, logosDoKit e fatiaPaga.
  function tabParceiros(dash, ret, st, dm, gr, eg, us, vt, pu, geo, jg, pg) {
    const o = dash.overview || {}, tx = ret.taxas || {}, stk = ret.stickiness || {};
    const PA = (pu && pu.atual) || null, PB = (pu && pu.anterior) || {};
    const JA = (jg && jg.atual) || null, JB = (jg && jg.anterior) || {};
    // Selo só com a régua inteira: sem o anterior, "+100%" seria invenção.
    const varK = (a, b) => (a != null && b > 0 ? (a - b) / b : null);
    const paises = comVisita(geo);
    const paisesTot = paises.reduce((n, x) => n + x.visitantes, 0);
    const jogosJg = jg && Array.isArray(jg.jogos) ? jg.jogos.filter((x) => x.game !== "hub" && x.visitantes > 0) : null;
    const ct = ((ret.contas || {}).taxas) || {};
    const tempo = (eg && eg.tempo) || {};
    const serie = gr.serie || [];
    const ult = serie[serie.length - 1] || {};
    const d30 = serie.length > 30 ? serie[serie.length - 31] : null;
    const cresc30 = d30 && d30.mau ? (ult.mau - d30.mau) / d30.mau : null;
    const dias = st.days || dash.days || state.days;
    const fim = new Date(dash.generated_at || Date.now());
    const ini = dash.since ? new Date(dash.since) : new Date(fim.getTime() - (dias - 1) * 864e5);
    const periodo = `${ini.toLocaleDateString("pt-BR")} a ${fim.toLocaleDateString("pt-BR")}`;
    const mesAno = fim.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    const nJogos = (shared.GAME_SLUGS || []).length || Object.keys(KIT_LOGO).length;
    const colecionadores = lastDef(serie, "colecionadores");
    const topo = (n) => `<div class="adm-kit-topo"><span class="adm-kit-marca">${marca(n)}</span><span>Kit para parceiros · ${esc(mesAno)}</span></div>`;
    const cab = (num, titulo, lede) => `<header class="adm-kit-cab"><span class="adm-kit-cab-num">${esc(num)}</span><div><h2>${esc(titulo)}</h2>${lede ? `<p>${esc(lede)}</p>` : ""}</div></header>`;
    const rodape = (n) => `<footer class="adm-kit-rodape"><span>${esc(KIT_CONTATO.site)}</span><span>Dados de ${esc(periodo)}</span><span>${n} / ${KIT_PAGINAS}</span></footer>`;

    // ── Página 1: capa, o que é o Sleevu e os destaques ─────────────────────
    // A curva começa no dia em que a janela de 30 dias ficou CHEIA de medição:
    // antes da 1ª visita medida o MAU é zero (não havia medição, e a nota dizia
    // "de 0 para…"), e nos 29 dias seguintes ele sobe só porque a janela está
    // enchendo — as duas coisas desenhariam um crescimento que não houve.
    const comDado = serie.filter((d) => d.mau != null);
    const dia0 = (comDado.find((d) => d.mau > 0) || {}).day;
    const cheia = dia0 ? new Date(new Date(`${dia0}T12:00:00`).getTime() + 29 * 864e5).toISOString().slice(0, 10) : "9999";
    const janela = comDado.filter((d) => d.day >= cheia).slice(-120);
    const g0 = janela[0], g1 = janela[janela.length - 1];
    const cresc = g0 && g1 && g0.mau ? (g1.mau - g0.mau) / g0.mau : null;
    // 112 px (era 150): com os logos em 3 fileiras e os 8 números, é o que
    // sobra na capa sem o gráfico ir pra baixo do rodapé.
    // Com a linha do anúncio pago (fatiaPaga, logo abaixo), o gráfico cede a
    // altura dela: a capa não tem lista pra cortar, e com 112 ela passava 25
    // px da folha (medido em 13/12).
    const fp = fatiaPaga(pg);
    const grafico = janela.length >= 14
      ? kitCard("Crescimento da audiência", area(janela.map((d) => ({ day: d.day, v: d.mau })), { h: fp ? 88 : 112, aria: "Visitantes únicos em janela móvel de 30 dias" })
        + `<p class="adm-kit-nota">Visitantes únicos nos 30 dias até cada dia: de ${esc(fmt(g0.mau))} para ${esc(fmt(g1.mau))} em ${esc(String(janela.length))} dias${cresc == null ? "" : ` (${esc(sinal(cresc))})`}.</p>`)
      : "";
    // A página é A4 de altura FIXA e o que passa some (overflow hidden). Em
    // 2026-11-11 eram 5 fileiras de logo empurrando o gráfico pra baixo do
    // rodapé; a saída foi estreitar a coluna (até 3 fileiras), e com 51 jogos
    // cada logo ficou com 21 × 11 px. Agora são DUAS fileiras de 7, fixas:
    // 13 logos que se leem (os jogos com mais público primeiro) e o "+N
    // jogos" na última casa. Jogo novo não mexe mais na altura da capa.
    const ordemPublico = (jogosJg || ((dash.games && dash.games.views) || []).filter((x) => x.visitors > 0)).map((x) => x.game);
    const lg = logosDoKit(KIT_LOGO, ordemPublico, nJogos > KIT_LOGOS_CAPA ? KIT_LOGOS_CAPA - 1 : KIT_LOGOS_CAPA, nJogos);
    const logos = lg.lista.map((g) => `<li><img src="assets/games/${esc(KIT_LOGO[g])}" alt="${esc(gameName(g))}" loading="eager" decoding="async"></li>`).join("")
      + (lg.resto ? `<li class="adm-kit-logos-mais"><strong>+${esc(fmt(lg.resto))}</strong><span>jogos</span></li>` : "");
    // Anúncio pago: a capa diz quanto do período veio dele. Desde 08/12 a
    // campanha do Meta põe centenas de visitas por dia, e audiência,
    // crescimento e engajamento somavam esse público calados. `desde` é o 1º
    // dia com o utm_medium gravado: antes dele o anúncio não se separa, e a
    // fração é um piso.
    const desdePago = pg && /^\d{4}-\d{2}-\d{2}$/.test(pg.desde || "") && pg.desde > ini.toISOString().slice(0, 10)
      ? new Date(`${pg.desde}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "";
    const notaPago = fp
      ? `<p class="adm-kit-nota adm-kit-nota-pago"><strong>${esc(pctK(fp.pagas, fp.total))} das visitas do período vieram de anúncio pago</strong>${desdePago ? ` (medido desde ${esc(desdePago)})` : ""}. Os números deste kit incluem esse público.</p>`
      : "";
    const p1 = `<section class="adm-kit-page">
      <header class="adm-kit-hero">
        <div class="adm-kit-hero-topo"><span class="adm-kit-marca">${marca(1)}</span><span class="adm-kit-selo">Kit para parceiros</span></div>
        <p class="adm-kit-sobre">Últimos ${esc(String(dias))} dias · ${esc(periodo)}</p>
        <h1>Sleevu em números</h1>
        <p class="adm-kit-lede">O app grátis pra colecionar cartas de ${esc(String(nJogos))} jogos: catálogo, coleção, preços e comunidade num lugar só.</p>
        <div class="adm-kit-fatos">
          <div><strong>${esc(String(nJogos))} jogos</strong><span>modernos e vintage</span></div>
          <div><strong>${esc(KIT_CATALOGO.cartas)}</strong><span>cartas no catálogo</span></div>
          <div><strong>${esc(KIT_CATALOGO.sets)}</strong><span>sets, de 1988 a hoje</span></div>
          <div><strong>R$ · US$ · €</strong><span>preços em real, dólar e euro</span></div>
        </div>
      </header>
      <div class="adm-kit-corpo">
        <p class="adm-kit-pitch">Catálogo por variante e condição, scanner pela câmera, valor da coleção no tempo, decks, fichários, wishlist com alerta de preço e vendas com link público — sem plano pago e sem limite de cartas.</p>
        <ul class="adm-kit-logos">${logos}</ul>
        <h2 class="adm-kit-h2">Destaques do período</h2>
        <div class="adm-kit-nums">
          ${kitNum(fmt(o.mau), "Visitantes únicos", "nos últimos 30 dias", cresc30)}
          ${PA ? kitNum(fmt(PA.pageviews), "Páginas vistas", `em ${dias} dias, sem robôs`, varK(PA.pageviews, PB.pageviews)) : kitNum(fmt(o.pageviews), "Páginas vistas", `em ${dias} dias, sem robôs`)}
          ${paises.length
            ? kitNum(fmt(paises.length), "Países", paises[0].co === "BR" ? `${pctK(paises[0].visitantes, paisesTot)} no Brasil` : `${nomePais(paises[0].co)}: ${pctK(paises[0].visitantes, paisesTot)}`)
            : kitNum(fmt(o.total_users), "Contas", o.new_users ? `+${fmt(o.new_users)} no período` : "")}
          ${JA ? kitNum(pctK(JA.interagiram, JA.visitantes), "Interagem", "fazem mais que olhar") : kitNum(dur(tempo.mediana_ms), "Tempo por visita", "mediana")}
          ${kitNum(fmt(colecionadores != null ? colecionadores : o.collections_users), "Colecionadores", o.total_users ? `de ${fmt(o.total_users)} contas` : "com a coleção na nuvem")}
          ${kitNum(compacto(lastDef(serie, "copias")), "Cartas catalogadas", lastDef(serie, "valor_catalogado") ? `${compacto(lastDef(serie, "valor_catalogado"), true)} em valor` : "cópias somadas nas coleções")}
          ${JA || PA
            ? kitNum(fmt(JA ? JA.cartas : PA.cartas), "Cartas cadastradas", `em ${dias} dias`, JA ? varK(JA.cartas, JB.cartas) : varK(PA.cartas, PB.cartas))
            : kitNum(compacto(lastDef(serie, "valor_catalogado"), true), "Valor em coleções", "a preço de mercado")}
          ${kitNum(fmt(st.total), "Cliques para lojas", st.valor ? `${compacto(st.valor, true)} em cartas` : "")}
        </div>
        ${notaPago}
        ${grafico}
      </div>
      ${rodape(1)}
    </section>`;

    // ── Página 2: público ───────────────────────────────────────────────────
    const au = dash.audience || {};
    const dev = {};
    (au.devices || []).forEach((x) => { dev[x.k] = (dev[x.k] || 0) + (x.views || 0); });
    const devTot = (dev.m || 0) + (dev.d || 0);
    const LANG_KIT = { pt: "Português", en: "Inglês", es: "Espanhol" };
    const langs = au.langs || [];
    const langTop = langs.filter((x) => LANG_KIT[x.k]);
    const langOutros = langs.filter((x) => !LANG_KIT[x.k]).reduce((n, x) => n + (x.visitors || 0), 0);
    const corLang = { pt: KIT_CORES.vermelho, en: KIT_CORES.escuro, es: KIT_CORES.cinza };
    const langTot = langs.reduce((n, x) => n + (x.visitors || 0), 0);
    const pt = (langs.find((x) => x.k === "pt") || {}).visitors || 0;
    // Como chegam: com a admin_pago, as VISITAS do período pela origem da 1ª
    // página, com o anúncio pago em barra própria (vermelha). Sem ela, o
    // recorte antigo (visitante novo pelo 1º acesso), em que o anúncio cai
    // dentro de "Campanha (utm)".
    const canaisPago = pg && Array.isArray(pg.canais)
      ? pg.canais.filter((x) => x && x.a > 0).map((x) => ({ k: x.k, n: x.a })).sort((a, b) => b.n - a.n) : [];
    const canais = canaisPago.length ? canaisPago : ((ret.grupos || {}).canal || []);
    const totCanais = canais.reduce((n, x) => n + x.n, 0);
    const jogos = ((dash.games && dash.games.views) || []).filter((x) => x.game && x.game !== "hub" && x.game !== "?");
    const totJogos = jogos.reduce((n, x) => n + (x.visitors || 0), 0);
    const r = (us && us.resumo) || null;
    const PERFIL_KIT = {
      cacador: ["Caçadores", "20+ cartas na wishlist ou preço-alvo"], jogador: ["Jogadores", "montam decks"],
      multijogo: ["Multi-jogo", "colecionam 2+ jogos"], investidor: ["Investidores", "graduadas ou custo anotado"],
      vendedor: ["Vendedores", "cartas à venda ou vendidas"], publico: ["Vitrine pública", "mostram a coleção no perfil"]
    };
    const perfis = r && r.contas ? (us.perfis || []).filter((x) => PERFIL_KIT[x.k] && x.n > 0).sort((a, b) => b.n - a.n) : [];
    const cardPerfil = perfis.length
      ? kitCard("Perfil de quem tem conta", kitBarras(perfis.map((x) => ({ label: PERFIL_KIT[x.k][0], sub: PERFIL_KIT[x.k][1], v: x.n, valor: pctK(x.n, r.contas), cor: KIT_CORES.vermelho })), 4)
        + `<p class="adm-kit-nota">% das ${esc(fmt(r.contas))} contas com coleção; uma conta pode ter vários perfis.${r.valor_mediano ? ` Coleção mediana: ${esc(brl(r.valor_mediano))} e ${esc(fmt(r.copias_mediana))} cartas.` : ""}</p>`)
      : kitCard("Onde estão as coleções", kitBarras(((dash.games && dash.games.collection) || []).slice(0, 8).map((x) => ({ label: gameName(x.game), v: x.users, valor: `${fmt(x.users)} contas`, cor: gameColor(x.game) })), 4));
    // País (v4): toma o lugar do idioma na grade — o idioma segue na frase de
    // abertura da página, e pra loja o que pesa é onde a pessoa está.
    const corPais = [KIT_CORES.vermelho, KIT_CORES.escuro, KIT_CORES.cinza];
    const paisesResto = paises.slice(3).reduce((n, x) => n + x.visitantes, 0);
    const cardPaises = paises.length
      ? kitCard("De onde vêm", `<p class="adm-kit-destaque"><strong>${esc(pctK(paises[0].visitantes, paisesTot))}</strong> ${paises[0].co === "BR" ? "no Brasil" : esc(nomePais(paises[0].co))}</p>${kitFatias(paises.slice(0, 3).map((x, i) => ({ label: nomePais(x.co), v: x.visitantes, cor: corPais[i] })).concat(paisesResto ? [{ label: "Outros", v: paisesResto, cor: KIT_CORES.claro }] : []))}`)
      : "";
    // Jogos (v5): a fatia de cada jogo nos visitantes do período, e as
    // cartas que entraram nas coleções dele.
    const cardJogos = jogosJg && jogosJg.length
      ? kitCard("Jogos mais acessados", kitBarras(jogosJg.slice(0, 8).map((x) => ({ label: gameName(x.game), sub: x.cartas ? `${fmt(x.cartas)} cartas cadastradas` : "", v: x.visitantes, valor: pctK(x.visitantes, JA.visitantes), cor: gameColor(x.game) })), 4)
        + `<p class="adm-kit-nota">Fatia dos ${esc(fmt(JA.visitantes))} visitantes do período que abriram páginas de cada jogo (quem visita dois jogos conta nos dois), e as cartas que entraram nas coleções dele.</p>`)
      : kitCard("Jogos mais acessados", kitBarras(jogos.slice(0, 8).map((x) => ({ label: gameName(x.game), v: x.visitors, valor: pctK(x.visitors, totJogos), cor: gameColor(x.game) })), 4)
        + `<p class="adm-kit-nota">Fatia de cada jogo nos visitantes de páginas de jogo (quem visita dois jogos conta nos dois).</p>`);
    // O aparelho vem por PÁGINA vista (a admin_dashboard conta pageviews por
    // `d`), não por visita: a frase diz páginas.
    const ledeP2 = devTot && langTot
      ? `${pctK(dev.m || 0, devTot)} das páginas são vistas no celular e ${pctK(pt, langTot)} do público navega em português.`
      : "Quem visita, de onde chega e o que coleciona.";
    const p2 = `<section class="adm-kit-page">
      ${topo(2)}
      ${cab("02", "Quem usa o Sleevu", ledeP2)}
      <div class="adm-kit-corpo">
        <div class="adm-kit-grade3">
          ${kitCard("Aparelho", devTot ? `<p class="adm-kit-destaque"><strong>${esc(pctK(dev.m || 0, devTot))}</strong> no celular</p>${kitFatias([{ label: "Celular e tablet", v: dev.m || 0, cor: KIT_CORES.vermelho }, { label: "Computador", v: dev.d || 0, cor: KIT_CORES.escuro }])}` : `<p class="adm-kit-vazio">Sem dados no período.</p>`)}
          ${paises.length ? cardPaises : kitCard("Idioma do navegador", langTot ? `<p class="adm-kit-destaque"><strong>${esc(pctK(pt, langTot))}</strong> em português</p>${kitFatias(langTop.map((x) => ({ label: LANG_KIT[x.k], v: x.visitors || 0, cor: corLang[x.k] })).concat(langOutros ? [{ label: "Outros", v: langOutros, cor: KIT_CORES.claro }] : []))}` : `<p class="adm-kit-vazio">Sem dados no período.</p>`)}
          ${kitCard("Como chegam", kitBarras(canais.slice(0, 5).map((x) => ({ label: CANAL[x.k] || x.k, v: x.n, valor: pctK(x.n, totCanais), cor: x.k === "pago" ? KIT_CORES.vermelho : KIT_CORES.escuro }))))}
        </div>
        <div class="adm-kit-grade2">
          ${cardJogos}
          ${cardPerfil}
        </div>
        <h2 class="adm-kit-h2">Engajamento</h2>
        <div class="adm-kit-nums">
          ${kitNum(pctK(tx.d7, tx.el7), "Voltam na 2ª semana", "visitantes, retenção D7")}
          ${kitNum(pctK(ct.d30, ct.el30), "Contas ativas no 2º mês", "retenção D30 por conta")}
          ${JA ? kitNum(dur(tempo.mediana_ms), "Tempo por visita", "mediana") : kitNum(tempo.paginas_visita == null ? "—" : String(tempo.paginas_visita).replace(".", ","), "Páginas por visita", "média")}
          ${kitNum(stk.mau ? pctK(stk.dau_medio, stk.mau) : "—", "Hábito (DAU/MAU)", "do público do mês num dia comum")}
        </div>
        <h2 class="adm-kit-h2">Comunidade</h2>
        <div class="adm-kit-nums">
          ${kitNum(fmt(o.decks), "Decks publicados", "na galeria pública")}
          ${kitNum(fmt(o.public_profiles), "Perfis públicos", "coleções abertas pra visita")}
          ${kitNum(fmt(o.shares), "Links compartilhados", "coleções, fichários e decks")}
          ${kitNum(fmt(o.price_points), "Preços da comunidade", "cotações enviadas")}
        </div>
      </div>
      ${rodape(2)}
    </section>`;

    // ── Página 3: intenção de compra ────────────────────────────────────────
    const lojas = st.lojas || [];
    const cartas = (dm.top || []).slice(0, 10);
    // O nome numa linha só (o set corta com reticências): com nome de set
    // comprido a linha dobrava e a tabela passava da folha.
    const linhaCarta = (x, i) => {
      const nome = nameOf(x.game, x.card_id);
      const [titulo, ...resto] = nome ? nome.split(" · ") : [];
      return `<tr><td class="num adm-kit-pos">${i + 1}</td><td>${gameChip(x.game)}</td><td>${nome ? `<span class="adm-kit-1l" title="${esc(nome)}"><strong>${esc(titulo)}</strong>${resto.length ? ` <small>${esc(resto.join(" · "))}</small>` : ""}</span>` : `<span class="adm-mono">${esc(x.card_id)}</span>`}</td><td class="num">${esc(fmt(x.views))}</td><td class="num">${esc(fmt(x.cliques))}</td><td class="num">${esc(fmt(x.desejos))}</td></tr>`;
    };
    const buscas = buscasDoKit(dm, MIN_PESSOAS_CSV, 14);
    // Sem termo que passe no corte de pessoas (tráfego baixo, ou o período
    // antes de o Explorar medir a busca), o cartão mostra outra intenção de
    // compra em vez de um "Sem dados" no papel: as cartas desejadas por jogo.
    const desejosJogo = (dm.jogos || []).filter((x) => x.desejos > 0).sort((a, b) => b.desejos - a.desejos);
    const cardBuscas = buscas.length
      ? kitCard("O que mais se busca", `<ul class="adm-kit-buscas" data-kit-min="6">${buscas.map((x) => `<li>${esc(x.q)}<b>${esc(fmt(x.n))}</b></li>`).join("")}</ul><p class="adm-kit-nota">Termos digitados na busca do site, com o número de vezes no período. Só entram termos de ${MIN_PESSOAS_CSV} pessoas ou mais.</p>`)
      : desejosJogo.length
        ? kitCard("Desejadas por jogo", kitBarras(desejosJogo.slice(0, 7).map((x) => ({ label: gameName(x.game), v: x.desejos, valor: fmt(x.desejos), cor: gameColor(x.game) })), 4)
          + `<p class="adm-kit-nota">Cartas marcadas na wishlist das contas, por jogo: demanda que ainda não virou compra.</p>`)
        : kitCard("O que mais se busca", `<p class="adm-kit-vazio">Sem dados no período.</p>`);
    const p3 = `<section class="adm-kit-page">
      ${topo(3)}
      ${cab("03", "Intenção de compra", "Cada carta do Sleevu traz os links das lojas: o clique abre a busca daquela carta na loja. É tráfego de quem já sabe o que quer.")}
      <div class="adm-kit-corpo">
        <div class="adm-kit-nums">
          ${kitNum(fmt(st.total), "Cliques para lojas", `${fmt(st.pessoas)} pessoas em ${dias} dias`)}
          ${kitNum(fmt(st.br), "Para lojas brasileiras", st.total ? `${pctK(st.br, st.total)} dos cliques` : "")}
          ${kitNum(pctK(st.total, st.views_carta), "Taxa de saída", "cliques ÷ cartas abertas")}
          ${kitNum(compacto(st.valor, true), "Valor das cartas", st.com_valor ? `nos cliques · média de ${brl(st.valor / st.com_valor)}` : "somado nos cliques")}
        </div>
        <div class="adm-kit-grade2">
          ${kitCard("Cliques por loja", kitBarras(lojas.slice(0, 7).map((x) => ({ label: STORE[x.s] || x.s, sub: `${fmt(x.pessoas)} pessoas`, v: x.cliques, valor: fmt(x.cliques), cor: STORES_BR.indexOf(x.s) >= 0 ? KIT_CORES.vermelho : KIT_CORES.cinza })), 4)
            + (lojas.length ? `<ul class="adm-kit-leg adm-kit-leg-linha"><li><span class="adm-kit-sw" style="background:${KIT_CORES.vermelho}"></span>Lojas brasileiras</li><li><span class="adm-kit-sw" style="background:${KIT_CORES.cinza}"></span>Internacionais</li></ul>` : ""))}
          ${cardBuscas}
        </div>
        ${kitCard("Cartas mais procuradas", cartas.length ? `<table class="adm-kit-tab"><thead><tr><th class="num">#</th><th>Jogo</th><th>Carta</th><th class="num">Visitas</th><th class="num">Cliques em loja</th><th class="num">Na wishlist</th></tr></thead><tbody data-kit-min="5">${cartas.map(linhaCarta).join("")}</tbody></table>
          <p class="adm-kit-nota">Ordem pelo índice de demanda: visitas + 5 × cliques em loja + 10 × contas com a carta na wishlist.</p>` : `<p class="adm-kit-vazio">Sem dados no período.</p>`)}
      </div>
      ${rodape(3)}
    </section>`;

    // ── Página 4: como trabalhar junto, metodologia e contato ───────────────
    const temVitrine = vt && typeof vt === "object" && vt.servidas > 0;
    const oferta = (titulo, texto, dado) => `<div class="adm-kit-oferta"><h3>${esc(titulo)}</h3><p>${esc(texto)}</p>${dado ? `<strong>${esc(dado)}</strong>` : ""}</div>`;
    // Audiência por jogo: é o que o anunciante escolhe ao segmentar a vitrine
    // (visitas e páginas) e o que a loja quer saber (clique e wishlist).
    const demJogo = {};
    (dm.jogos || []).forEach((x) => { demJogo[x.game] = x; });
    // v5: com a admin_jogos, o mesmo período do resto do kit e as cartas
    // cadastradas em cada jogo (o que a loja quer saber: onde se coleciona).
    const baseJogos = jogosJg && jogosJg.length
      ? jogosJg.map((x) => ({ game: x.game, visitors: x.visitantes, views: x.pageviews, cartas: x.cartas }))
      : jogos.map((x) => ({ game: x.game, visitors: x.visitors, views: x.views, cartas: null }));
    const comCartas = !!(jogosJg && jogosJg.length);
    const porJogo = baseJogos.slice(0, 6).map((x) => {
      const d = demJogo[x.game] || {};
      return `<tr><td>${gameChip(x.game)}</td><td class="num">${esc(fmt(x.visitors))}</td><td class="num">${esc(fmt(x.views))}</td>${comCartas ? `<td class="num">${esc(fmt(x.cartas || 0))}</td>` : ""}<td class="num">${esc(fmt(d.cliques || 0))}</td><td class="num">${esc(fmt(d.desejos || 0))}</td></tr>`;
    }).join("");
    const p4 = `<section class="adm-kit-page adm-kit-fim">
      ${topo(4)}
      ${cab("04", "Como trabalhar com o Sleevu", "Formatos que já funcionam hoje, medidos pelo mesmo sistema deste relatório.")}
      <div class="adm-kit-corpo">
        <div class="adm-kit-ofertas">
          ${oferta("Vitrine nas páginas de catálogo", "Faixa no feed de cartas, sets e busca e trilho lateral nas telas largas, segmentados por jogo, idioma e período — a semana de lançamento de um set, por exemplo. Nunca nas telas de coleção.",
            temVitrine ? `${fmt(vt.vistas)} espaços vistos em ${vt.days || dias} dias · ${pctK(vt.vistas, vt.servidas)} de visibilidade` : "")}
          ${oferta("Tráfego direto da carta pra loja", "Cada carta traz os links das lojas, e o clique abre a busca daquela carta. Nas lojas brasileiras o link leva utm_source=sleevu: a loja vê a origem no próprio analytics.",
            st.br ? `${fmt(st.br)} cliques para lojas brasileiras em ${dias} dias` : "")}
          ${oferta("Portal privado da loja", "Um link só-leitura com o que o Sleevu mandou pra sua loja: cliques, pessoas, valor das cartas, jogos e as cartas mais procuradas. Atualiza sozinho e pode ser revogado.", "")}
          ${oferta("Relatórios de demanda", "Quais cartas, sets e buscas estão em alta em cada jogo, cruzando visitas, cliques em loja e wishlists — em planilha, sob medida.", "")}
        </div>
        ${porJogo ? kitCard("Audiência por jogo, pra segmentar", `<table class="adm-kit-tab"><thead><tr><th>Jogo</th><th class="num">Visitantes</th><th class="num">Páginas vistas</th>${comCartas ? `<th class="num">Cartas cadastradas</th>` : ""}<th class="num">Cliques em loja</th><th class="num">Na wishlist</th></tr></thead><tbody data-kit-min="3">${porJogo}</tbody></table>`) : ""}
        <h2 class="adm-kit-h2">Como medimos</h2>
        <ul class="adm-kit-metodo">
          <li><strong>Medição própria, anônima e agregada.</strong> Os números vêm do próprio Sleevu, não de ferramenta de terceiros, e nenhum deles identifica uma pessoa.</li>
          <li><strong>Visitante é um navegador</strong> (identificador anônimo). Robôs e monitores ficam de fora; a mesma pessoa em dois aparelhos conta duas vezes.</li>
          <li><strong>Visitas e cliques são um piso.</strong> A medição vem ligada e dá pra desligar em Configurações: quem desliga não entra nessa conta.</li>
          <li><strong>Clique para loja</strong> é a saída da página da carta direto pra busca daquela carta na loja.</li>
          ${JA ? `<li><strong>Carta cadastrada</strong> é carta nova numa coleção (a 2ª cópia não conta), no jogo da página em que a pessoa estava.</li>` : ""}
          ${paises.length ? `<li><strong>País</strong> vem da rede na hora da visita (Cloudflare): só a sigla é gravada, nunca o endereço IP.</li>` : ""}
          <li><strong>Retenção:</strong> D7 = voltou entre o 7º e o 13º dia depois da 1ª visita; D30 = entre o 30º e o 59º.</li>
          <li><strong>Valor em R$:</strong> o preço de mercado da carta (TCGplayer, Cardmarket e, no vintage, vendas reais) pelo câmbio do dia, ou o preço que a pessoa anotou.</li>
        </ul>
      </div>
      <div class="adm-kit-contato">
        <div><h3>Vamos conversar?</h3><p>Parcerias, anúncios e dados sob medida.</p></div>
        <dl><div><dt>E-mail</dt><dd>${esc(KIT_CONTATO.email)}</dd></div><div><dt>Instagram</dt><dd>${esc(KIT_CONTATO.instagram)}</dd></div><div><dt>Site</dt><dd>${esc(KIT_CONTATO.site)}</dd></div></dl>
      </div>
      <footer class="adm-kit-rodape"><span>Projeto independente, sem afiliação com as empresas dos jogos; marcas e logos pertencem aos seus donos.</span><span>${KIT_PAGINAS} / ${KIT_PAGINAS}</span></footer>
    </section>`;

    return `<div class="adm-kit-barra">
        <div><strong>Kit para parceiros</strong><span>Prévia do PDF: A4, ${KIT_PAGINAS} páginas, com os números do período escolhido acima.</span></div>
        <button type="button" class="chip adm-primary" data-print>${ICON.print}<span>Imprimir / salvar PDF</span></button>
        <p class="adm-kit-aviso" data-kit-aviso role="status" hidden></p>
      </div>
      <div class="adm-kit-prev"><article class="adm-kit" aria-label="Kit para parceiros">${p1}${p2}${p3}${p4}</article></div>`;
  }

  // Prévia do kit: o documento é desenhado na largura do A4 e encolhe com zoom
  // pra caber na tela (celular). Na impressão o zoom volta a 1 (styles.css).
  function ajustaKit() {
    const kit = root.querySelector(".adm-kit");
    if (!kit) return;
    const larg = kit.parentElement ? kit.parentElement.clientWidth : KIT_LARGURA;
    const z = Math.min(1, larg / KIT_LARGURA);
    kit.style.zoom = z < 1 ? String(Math.floor(z * 1000) / 1000) : "";
    encaixaKit();
    // A fonte do site chegando depois muda a altura das linhas: mede de novo.
    if (document.fonts && document.fonts.status === "loading") document.fonts.ready.then(encaixaKit);
  }
  // Encaixe na folha (2026-12-13). A página do kit é A4 de altura FIXA com
  // overflow hidden, e o que passava sumia calado: com os dados de 13/12 as
  // páginas 2, 3 e 4 passavam de 11 a 47 px — a nota da tabela por cima do
  // rodapé, a metodologia cortada no meio da frase pela faixa de contato.
  // Aqui, depois de desenhar, cada página que passa da folha perde o ÚLTIMO
  // item das listas marcadas com data-kit-min (barras, linhas de tabela,
  // termos de busca — todas em ordem decrescente, então sai o menor), uma
  // linha por vez e nunca abaixo do mínimo. Lista que quebra em linhas (os
  // termos de busca) só baixa de altura quando a última linha esvazia: tenta
  // até 3 itens antes de desistir. Corte que não diminui a página (a lista do
  // lado é que dita a altura da fileira) volta inteiro e congela aquela
  // lista. Se ainda assim passar, a barra da prévia diz qual página e
  // quanto — o PDF nunca mais sai cortado sem ninguém ver.
  function encaixaKit() {
    const kit = root.querySelector(".adm-kit");
    if (!kit) return;
    // Mede no tamanho do papel. Com o zoom da prévia no celular (0,44 em 390
    // px) o arredondamento do texto muda: dava "passa 1 px" falso na capa e
    // uma linha a menos nas tabelas (medido em 13/12). Tirar e devolver o zoom
    // no mesmo trecho síncrono não pinta nada no meio.
    const zoom = kit.style.zoom;
    kit.style.zoom = "";
    const estouradas = [];
    kit.querySelectorAll(".adm-kit-page").forEach((pagina, i) => {
      const corpo = pagina.querySelector(".adm-kit-corpo");
      if (!corpo) return;
      const passa = () => corpo.scrollHeight - corpo.clientHeight;
      const listas = Array.from(pagina.querySelectorAll("[data-kit-min]"));
      const folga = (l) => l.children.length - Number(l.dataset.kitMin);
      for (let volta = 0; passa() > 0 && volta < 80; volta++) {
        const lista = listas.filter((l) => folga(l) > 0).sort((a, b) => folga(b) - folga(a))[0];
        if (!lista) break;
        const antes = passa(), tirados = [];
        while (tirados.length < 3 && folga(lista) > 0 && passa() >= antes) tirados.unshift(lista.removeChild(lista.lastElementChild));
        if (passa() >= antes) {
          tirados.forEach((item) => lista.appendChild(item));
          lista.dataset.kitMin = String(lista.children.length);
        }
      }
      const px = Math.ceil(passa());
      if (px > 0) estouradas.push(`${i + 1} (${px} px)`);
    });
    kit.style.zoom = zoom;
    const aviso = root.querySelector("[data-kit-aviso]");
    if (!aviso) return;
    aviso.hidden = !estouradas.length;
    aviso.textContent = estouradas.length
      ? `${estouradas.length === 1 ? "A página" : "As páginas"} ${estouradas.join(", ")} ${estouradas.length === 1 ? "passa" : "passam"} da folha A4 mesmo depois de cortar as listas: o PDF corta o fim. Mude o período ou encurte o texto antes de mandar.`
      : "";
  }
  // @page do kit: A4 sem margem (o kit tem as próprias) — e, sem margem, o
  // navegador também não carimba título, URL e data no papel. Vai num <style>
  // injetado só enquanto a aba está aberta: no styles.css valeria pra
  // impressão de qualquer página do site.
  function paginaDoKit(ligado) {
    let s = document.getElementById("admKitPage");
    if (ligado && !s) {
      s = document.createElement("style");
      s.id = "admKitPage";
      s.textContent = "@page { size: A4; margin: 0; }";
      document.head.appendChild(s);
    } else if (!ligado && s) s.remove();
  }
  // O "Salvar como PDF" sugere o <title> como nome do arquivo: sem a troca, o
  // kit ia pra loja como "Admin - Sleevu.pdf". Logo de jogo que ainda não
  // chegou sai em branco no papel, então espera as imagens (com teto).
  async function imprimeKit() {
    const kit = root.querySelector(".adm-kit");
    const imgs = kit ? Array.from(kit.querySelectorAll("img")) : [];
    await Promise.race([
      Promise.all(imgs.map((i) => (i.complete ? null : (i.decode ? i.decode().catch(() => null) : null)))),
      new Promise((res) => setTimeout(res, 2500))
    ]);
    encaixaKit();
    const antes = document.title;
    document.title = `Sleevu - Kit para parceiros - ${new Date().toISOString().slice(0, 10)}`;
    window.addEventListener("afterprint", () => { document.title = antes; }, { once: true });
    window.print();
  }

  // Tabela de recorte (canal, aparelho, jogo…) com as taxas que importam.
  function recorteTable(id, rows, label) {
    return paged(id, [
      { t: label }, { t: "Visitantes", num: true }, { t: "Ativaram", num: true }, { t: "10+ cartas", num: true },
      { t: "Conta", num: true }, { t: "D7", num: true }
    ], (rows || []).map((x) => `<tr><td>${esc(x.label || x.k)}</td><td class="num">${esc(fmt(x.n))}</td><td class="num">${esc(pct(x.ativou, x.n))}</td><td class="num">${esc(pct(x.dez, x.n))}</td><td class="num">${esc(pct(x.contas, x.n))}</td><td class="num" title="${esc(`${fmt(x.d7)} de ${fmt(x.el7)} que já tinham 14 dias`)}">${esc(x.el7 ? pct(x.d7, x.el7) : "—")}</td></tr>`), 8);
  }

  // ── Canais: pago × orgânico (2026-12-08, admin_pago, 20261208a) ──────────
  // As campanhas do Meta Ads levam utm_medium=paid_social, e o site não tem
  // Meta Pixel: a etiqueta gravada pela própria medição é o único jeito de ver
  // aqui quanto do tráfego veio dos anúncios. Antes disto o clique pago caía
  // em "Campanha (utm)" junto do link de bio e do push.
  const pedePago = (oque) => `<p class="adm-banner">${esc(oque)} precisa da migração <code>supabase/migrations/20261208a_admin_pago.sql</code> — aplique no SQL Editor. Nada se perde enquanto isso: o site grava o utm_medium do anúncio desde o deploy desta mudança, e tudo aparece quando ela entrar.</p>`;
  // utm_source que o Meta põe com {{site_source_name}}: onde o anúncio rodou.
  const FONTE_PAGA = { fb: "Facebook", ig: "Instagram", an: "Audience Network", msg: "Messenger", th: "Threads", "google-ads": "Google Ads", "?": "Sem utm_source" };
  const COR_PAGO = "var(--accent)", COR_ORG = "#9aa3ae";
  function secaoPago(pg) {
    const titulo = "Pago × orgânico (visitas)";
    if (pg === undefined) return section(titulo, pedePago("A separação do tráfego pago"));
    if (!pg) return section(titulo, naoVeio("pago", "A separação do tráfego pago"));
    const cs = (pg.canais || []).slice().sort((p, q) => q.a - p.a);
    const soma = (xs, k) => xs.reduce((t, x) => t + (Number(x[k]) || 0), 0);
    const P = cs.find((x) => x.k === "pago") || { a: 0, b: 0, visitantes: 0, engajadas: 0 };
    const org = cs.filter((x) => x.k !== "pago");
    const O = { a: soma(org, "a"), b: soma(org, "b"), engajadas: soma(org, "engajadas") };
    const linha = (rotulo) => (x) => `<tr><td>${rotulo(x)}</td><td class="num">${esc(fmt(x.visitas))}</td><td class="num">${esc(fmt(x.visitantes))}</td><td class="num">${esc(pct(x.novos, x.visitantes))}</td><td class="num">${esc(pct(x.engajadas, x.visitas))}</td><td class="num">${esc(pct(x.logados, x.visitantes))}</td><td class="num"><strong>${esc(pct(x.ativaram, x.visitantes))}</strong></td><td class="num">${esc(pct(x.contas, x.visitantes))}</td><td class="num">${esc(pct(x.loja, x.visitantes))}</td></tr>`;
    const cols = (primeira) => [{ t: primeira }, { t: "Visitas", num: true }, { t: "Visitantes", num: true }, { t: "Novos", num: true }, { t: "Engajaram", num: true }, { t: "Já tinham conta", num: true }, { t: "Ativaram", num: true }, { t: "Conta", num: true }, { t: "Loja", num: true }];
    const desde = pg.desde
      ? `O utm_medium é gravado desde ${dataBR(pg.desde)}; antes disso, clique pago do Meta não tem como ser separado e fica em "Campanha (utm)".`
      : "Nenhuma visita do período chegou com utm_medium ainda.";
    return `
      ${section(titulo, `<div class="admin-stats adm-kpis">
          ${kpi("Visitas pagas", fmt(P.a), P.a, P.b, { nota: `${fmt(P.visitantes)} visitantes` })}
          ${cartao("Parte paga", pct(P.a, P.a + O.a), `das ${fmt(P.a + O.a)} visitas do período`)}
          ${kpi("Visitas orgânicas", fmt(O.a), O.a, O.b)}
          ${cartao("Engajaram (2+ páginas)", pct(P.engajadas, P.a), `pagas · orgânicas: ${pct(O.engajadas, O.a)}`)}
        </div>
        ${barrasMov(cs, (k) => CANAL[k] || k, (k) => (k === "pago" ? COR_PAGO : COR_ORG))}`,
        `Pela 1ª página de cada visita. Pago = link com utm_medium de mídia paga (paid_social, cpc…) ou clique do Google Ads; o resto é o canal orgânico de sempre, e "Campanha (utm)" ali é link com etiqueta que não é anúncio (bio, push). ${desde}`)}
      ${section("Visitas por dia", lines(pg.serie || [], [
        { key: "pagas", label: "Pagas", color: COR_PAGO },
        { key: "organicas", label: "Orgânicas", color: COR_ORG }
      ], Object.assign(CW(), { aria: "Visitas pagas e orgânicas por dia" })))}
      ${section("Onde o anúncio rodou", hbars((pg.fontes || []).map((x) => ({ label: FONTE_PAGA[x.fonte] || x.fonte, value: x.visitas, sub: `${fmt(x.visitantes)} visitantes` }))),
        "O utm_source que o Meta preenche sozinho no anúncio: fb, ig, an (Audience Network) ou msg (Messenger).")}
      ${section("Pago por campanha", paged("pago-camp", cols("Campanha"), (pg.campanhas || []).map(linha((x) => `<span class="adm-mono">${esc(x.campanha)}</span>`)), 10),
        "Visitas e visitantes pagos no período. Novos = a visita paga foi a 1ª página da vida no site. Engajaram = visitas com 2+ páginas. Já tinham conta = chegaram logados. Ativaram, Conta e Loja = 1ª carta na coleção, conta criada e clique em loja DEPOIS da 1ª visita paga, ainda no período. Quem viu duas peças da mesma campanha conta uma vez nela.")}
      ${section("Pago por anúncio", paged("pago-ads", cols("Campanha / anúncio"), (pg.anuncios || []).map(linha((x) => `<small>${esc(x.campanha)}</small><br><span class="adm-mono">${esc(x.anuncio)}</span>`)), 10),
        "Uma linha por peça (utm_content). Peça com muita visita e pouca ativação é clique barato que não vira uso.")}`;
  }

  // ── Canais: de onde vem quem FICA ─────────────────────────────────────────
  function tabCanais(ret, gr, pg) {
    const gp = ret.grupos || {};
    const v = gr.viral || {};
    const k = v.compartilhadores ? (v.novos / v.compartilhadores) : null;
    return `
      ${secaoPago(pg)}
      ${section(`Canal da primeira visita (quem chegou nos últimos ${ret.days} dias)`, recorteTable("canal", (gp.canal || []).map((x) => Object.assign({ label: CANAL[x.k] || x.k }, x)), "Canal"),
        "Direto inclui app instalado, favoritos e links abertos de dentro de apps que escondem a origem (WhatsApp, Instagram no celular). Pra medir uma campanha de verdade, use links com ?utm_source=instagram&utm_campaign=nome — viram \"Campanha\" aqui e a origem aparece abaixo.")}
      ${section("Origem (site ou campanha)", recorteTable("origem", gp.origem || [], "Origem"))}
      ${section("Viralidade dos links compartilhados", `<div class="admin-stats">
        ${stat("Links abertos", fmt(v.aberturas), `nos ${gr.days} dias`)}
        ${stat("Por gente nova", fmt(v.novos), "primeira visita ao site foi pelo link")}
        ${stat("Que ativaram", fmt(v.ativados), "puseram a 1ª carta na coleção")}
        ${stat("Quem compartilhou", fmt(v.compartilhadores), "criaram link no período")}
        ${stat("Novos por quem compartilha", k == null ? "—" : k.toLocaleString("pt-BR", { maximumFractionDigits: 2 }), "acima de 1, o site cresce sozinho")}
      </div>${hbars((v.por_tipo || []).map((x) => ({ label: SHARE_KIND[x.k] || x.k, value: x.n, sub: `${fmt(x.novos)} por gente nova` })))}`)}`;
  }

  // ── Retenção: coortes e recortes ──────────────────────────────────────────
  function tabRetencao(ret) {
    const tx = ret.taxas || {}, stk = ret.stickiness || {}, gp = ret.grupos || {};
    const cohorts = ret.cohorts || [];
    const maxK = cohorts.reduce((m, c) => Math.max(m, (c.ret || []).length), 0);
    const heads = `<tr><th>Semana de entrada</th><th class="num">Pessoas</th>${Array.from({ length: Math.max(0, maxK - 1) }, (_, i) => `<th class="num">S${i + 1}</th>`).join("")}</tr>`;
    const rows = cohorts.slice().reverse().map((c) => {
      const base = (c.ret || [])[0] || 0;
      const cells = Array.from({ length: Math.max(0, maxK - 1) }, (_, i) => {
        const v = (c.ret || [])[i + 1];
        if (v == null) return `<td class="adm-heat"></td>`;
        const p = base ? v / base : 0;
        // Teto de 55% na mistura: acima disso o texto escuro some no fundo.
        return `<td class="num adm-heat" style="--p:${Math.round(Math.min(0.55, p * 2) * 100)}%" title="${esc(`${fmt(v)} de ${fmt(base)}`)}">${esc(pct(v, base))}</td>`;
      }).join("");
      return `<tr><td>${esc(new Date(c.semana + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }))}</td><td class="num">${esc(fmt(base))}</td>${cells}</tr>`;
    }).join("");
    const lbl = { ativou: "Ativou (1ª carta)", nao: "Não ativou", app: "App instalado", navegador: "Navegador", m: "Toque (celular/tablet)", d: "Ponteiro (desktop)", "?": "Sem info" };
    const comLabel = (arr, f) => (arr || []).map((x) => Object.assign({ label: f ? f(x.k) : (lbl[x.k] || x.k) }, x));
    return `
      <div class="admin-stats">
        ${stat("Voltam no dia seguinte", pct(tx.d1, tx.el1), `D1 · ${fmt(tx.el1)} visitantes`)}
        ${stat("Voltam na 2ª semana", pct(tx.d7, tx.el7), `D7 · dias 7 a 13`)}
        ${stat("Voltam no 2º mês", pct(tx.d30, tx.el30), `D30 · dias 30 a 59`)}
        ${stat("DAU/MAU", stk.mau ? pct(stk.dau_medio, stk.mau) : "—", `${fmt(stk.dau_medio)} por dia de ${fmt(stk.mau)} no mês`)}
      </div>
      ${section("Coortes semanais", cohorts.length ? `<div class="adm-scroll"><table class="admin-table adm-cohort"><thead>${heads}</thead><tbody>${rows}</tbody></table></div>` : `<p class="admin-empty">Sem visitantes nas últimas 10 semanas.</p>`,
        "Cada linha é quem chegou naquela semana (segunda a domingo); S1, S2… é a fração que voltou 1, 2… semanas depois. Cor mais forte = mais gente voltando. Taxas D1/D7/D30 acima usam quem entrou nos últimos 120 dias e já teve tempo de voltar. Nas tabelas abaixo, D7 = voltou entre o 7º e o 13º dia, só entre quem chegou há 14+ dias.")}
      <div class="adm-grid-2 adm-grid-wide">
        ${section("Ativar muda a retenção?", recorteTable("r-ativ", comLabel(gp.ativacao), "Recorte"), "Se quem ativa volta muito mais, o trabalho é levar gente à 1ª carta mais rápido.")}
        ${section("App instalado × navegador", recorteTable("r-app", comLabel(gp.app), "Recorte"))}
        ${section("Aparelho da 1ª visita", recorteTable("r-dev", comLabel(gp.device), "Aparelho"))}
        ${section("Jogo da 1ª visita", recorteTable("r-game", comLabel(gp.game, gameName), "Jogo"))}
      </div>
      ${(() => {
        const ct = ((ret.contas || {}).taxas) || {};
        return section("Retenção por CONTA (junta celular e computador)", `<div class="admin-stats">
            ${stat("Contas na coorte", fmt(ct.coorte), "1ª visita logada nos últimos 120 dias")}
            ${stat("Voltam no dia seguinte", pct(ct.d1, ct.el1), "D1")}
            ${stat("Voltam na 2ª semana", pct(ct.d7, ct.el7), "D7")}
            ${stat("Voltam no 2º mês", pct(ct.d30, ct.el30), "D30")}
          </div>${cohortTable((ret.contas || {}).cohorts, "Semana da 1ª visita logada")}`,
          "A mesma conta em dois aparelhos é UMA pessoa aqui — nas taxas de cima (por navegador) ela conta duas vezes e cada aparelho parece 'não voltar'. Só vale pra quem entra logado, que é justamente o público que fica.");
      })()}`;
  }

  // ── Lojas: cliques de saída ───────────────────────────────────────────────
  function tabLojas(st) {
    const lojas = st.lojas || [];
    const lj = st.lojas_jogo || [];
    const brLojas = lojas.filter((x) => STORES_BR.indexOf(x.s) >= 0);
    return `
      <div class="admin-stats">
        ${stat("Cliques em lojas", fmt(st.total), `${fmt(st.pessoas)} pessoas`)}
        ${stat("Lojas brasileiras", fmt(st.br), pct(st.br, st.total) + " dos cliques")}
        ${stat("Taxa de saída", pct(st.total, st.views_carta), `${fmt(st.views_carta)} cartas abertas`)}
        ${stat("Cartas diferentes", fmt(st.cartas))}
        ${stat("De graduadas", fmt(st.graduadas), "PSA, BGS, CGC…")}
        ${stat("No celular", pct(st.celular, st.total))}
        ${stat("Valor encaminhado", brl(st.valor), `${brl(st.valor_br)} pras lojas BR`)}
        ${stat("Valor médio por clique", st.com_valor ? brl(st.valor / st.com_valor) : "—", `${fmt(st.com_valor)} cliques com preço`)}
      </div>
      ${section(`Cliques por dia (${st.days} dias)`, dailyBars(st.daily || [], Object.assign(CW(), { keyA: "br", keyB: "fora", labelA: "Lojas BR", labelB: "Internacionais", aria: "Cliques em lojas por dia" })))}
      <div class="adm-grid-2">
        ${section("Por loja", hbars(lojas.map((x) => ({ label: STORE[x.s] || x.s, value: x.cliques, sub: `${fmt(x.pessoas)} pessoas · ${fmt(x.cartas)} cartas · ${brl(x.valor)}`, color: STORES_BR.indexOf(x.s) >= 0 ? "var(--accent)" : "#9aa3ae" }))))}
        ${section("Loja × jogo", paged("lj", [{ t: "Loja" }, { t: "Jogo" }, { t: "Cliques", num: true }, { t: "Pessoas", num: true }],
          lj.map((x) => `<tr><td>${esc(STORE[x.s] || x.s)}</td><td>${gameChip(x.g)}</td><td class="num">${esc(fmt(x.cliques))}</td><td class="num">${esc(fmt(x.pessoas))}</td></tr>`), 8))}
      </div>
      ${section("Cartas que mais levam pra loja", paged("lt", [{ t: "Jogo" }, { t: "Carta" }, { t: "Cliques", num: true }, { t: "Pessoas", num: true }, { t: "Lojas BR", num: true }, { t: "Internacionais", num: true }, { t: "Valor da carta", num: true }],
        (st.top || []).map((x) => `<tr><td>${gameChip(x.game)}</td><td>${cardCell(x.game, x.card_id)}</td><td class="num">${esc(fmt(x.cliques))}</td><td class="num">${esc(fmt(x.pessoas))}</td><td class="num">${esc(fmt(x.br))}</td><td class="num">${esc(fmt(x.fora))}</td><td class="num">${esc(x.valor_carta ? brl(x.valor_carta) : "—")}</td></tr>`), 10),
        "Valor = preço da carta em R$ no momento do clique (o mesmo do preview: preço anotado ou o de mercado convertido). Clique antes da 2.1 não tem valor.")}
      ${section("Relatório para a loja", `<div class="adm-actions">${(brLojas.length ? brLojas : STORES_BR.map((s) => ({ s }))).map((x) => `<button type="button" class="chip" data-csv="${esc(x.s)}">${ICON.down}<span>CSV · ${esc(STORE[x.s] || x.s)}</span></button>`).join("")}<button type="button" class="chip" data-csv="*">${ICON.down}<span>CSV · todas</span></button></div>`,
        `Uma linha por carta: jogo, carta, cliques e pessoas no período. Cartas com menos de ${MIN_PESSOAS_CSV} pessoas entram somadas numa linha "outras" por jogo — relatório que sai daqui não pode permitir adivinhar o que uma pessoa específica procurou. Os links pras lojas BR levam utm_source=sleevu, então a loja também vê esse tráfego no analytics dela.`)}`;
  }

  // ── Vitrine: o espaço de anúncio (src/ads.js, migração 20260927a) ─────────
  // O id da aba é "anuncios", não "vitrine": a guarda 8 do check.mjs lê a
  // string "vitrine" como a classe .vitrine e exigiria a folha de CSS aqui.
  // Servida = o espaço entrou na página com um criativo; vista = metade dele
  // na tela por 1 s. Vistas ÷ servidas é a visibilidade que um anunciante
  // compra; páginas × vistas por página é o estoque que a fase 1 (AdSense) e
  // a venda direta vão vender. Ver docs/PLANO-ADS.md.
  const ESPACO = { f1: "1ª faixa do feed", f2: "2ª faixa do feed", f3: "3ª faixa do feed", t: "Trilho (tela ≥ 1888 px)" };
  function tabVitrine(vt) {
    const heads = (primeira) => [{ t: primeira }, { t: "Servidas", num: true }, { t: "Vistas", num: true }, { t: "Visibilidade", num: true }, { t: "Cliques", num: true }, { t: "CTR", num: true }];
    const linha = (x, rotulo) => `<tr><td>${rotulo}</td><td class="num">${esc(fmt(x.servidas))}</td><td class="num">${esc(fmt(x.vistas))}</td><td class="num">${esc(pct(x.vistas, x.servidas))}</td><td class="num">${esc(fmt(x.cliques))}</td><td class="num">${esc(pct(x.cliques, x.vistas))}</td></tr>`;
    return `
      <div class="admin-stats">
        ${stat("Espaços vistos", fmt(vt.vistas), `${fmt(vt.servidas)} servidos`)}
        ${stat("Visibilidade", pct(vt.vistas, vt.servidas), "vistos ÷ servidos · meta acima de 70%")}
        ${stat("Cliques", fmt(vt.cliques), `CTR ${pct(vt.cliques, vt.vistas)}`)}
        ${stat("Páginas com vitrine", fmt(vt.paginas), `${fmt(vt.pessoas)} pessoas`)}
        ${stat("Vistos por página", vt.paginas ? (vt.vistas / vt.paginas).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : "—", "estoque por pageview")}
      </div>
      ${section(`Vistos e cliques por dia (${vt.days} dias)`, dailyBars(vt.daily || [], Object.assign(CW(), { keyA: "vistas", keyB: "cliques", labelA: "Vistos", labelB: "Cliques", aria: "Vitrine por dia" })))}
      <div class="adm-grid-2">
        ${section("Por criativo", table(heads("Criativo"), (vt.criativos || []).map((x) => linha(x, esc(x.c)))))}
        ${section("Por posição", table(heads("Posição"), (vt.espacos || []).map((x) => linha(x, esc(ESPACO[x.s] || x.s)))))}
      </div>
      <div class="adm-grid-2">
        ${section("Por página", table(heads("Página"), (vt.paginas_top || []).map((x) => linha(x, esc(pageName(x.path))))))}
        ${section("Por jogo", table(heads("Jogo"), (vt.jogos || []).map((x) => linha(x, gameChip(x.g)))),
          "CTR muito acima de 1–2% num espaço é sinal de clique acidental (espaço perto demais de botão), não de sucesso — é o que o Google pune na fase 1.")}
      </div>`;
  }

  // ── Demanda: o que está sendo procurado ───────────────────────────────────
  function tabDemanda(dm) {
    const jogos = dm.jogos || [];
    const byGame = {};
    (dm.by_game || []).forEach((x) => { (byGame[x.game] = byGame[x.game] || []).push(x); });
    const ordem = jogos.map((x) => x.game).filter((g) => byGame[g]);
    const varPct = (a, b) => (b ? sinal((a - b) / b) : a ? "novo" : "—");
    return `
      ${section("Por jogo", table(
        [{ t: "Jogo" }, { t: "Cartas abertas", num: true }, { t: "Contra o período anterior", num: true }, { t: "Cliques em loja", num: true }, { t: "Na wishlist", num: true }],
        jogos.map((x) => `<tr><td>${gameChip(x.game)}</td><td class="num">${esc(fmt(x.views))}</td><td class="num">${esc(varPct(x.views, x.views_antes))}</td><td class="num">${esc(fmt(x.cliques))}</td><td class="num">${esc(fmt(x.desejos))}</td></tr>`)),
        "Cartas abertas vêm do contador por dia (card_views_daily), que começou a contar com a migração 20260923a — antes dela não há histórico por dia.")}
      ${section("Índice de demanda", paged("dm", [{ t: "Jogo" }, { t: "Carta" }, { t: "Índice", num: true }, { t: "Views", num: true }, { t: "Cliques em loja", num: true }, { t: "Na wishlist", num: true }],
        (dm.top || []).map((x) => `<tr><td>${gameChip(x.game)}</td><td>${cardCell(x.game, x.card_id)}</td><td class="num"><strong>${esc(fmt(x.indice))}</strong></td><td class="num">${esc(fmt(x.views))}</td><td class="num">${esc(fmt(x.cliques))}</td><td class="num">${esc(fmt(x.desejos))}</td></tr>`), 15),
        "Índice = views + 5 × cliques em loja + 10 × contas com a carta na wishlist. Olhar é barato, sair pra comprar é intenção forte, wishlist é intenção declarada. É uma ORDEM, não uma medida: os três números vão junto.")}
      <div class="adm-grid-2">
        ${section("Em alta (7 dias contra os 7 anteriores)", paged("alta", [{ t: "Jogo" }, { t: "Carta" }, { t: "Agora", num: true }, { t: "Antes", num: true }, { t: "Variação", num: true }],
          (dm.em_alta || []).map((x) => `<tr><td>${gameChip(x.game)}</td><td>${cardCell(x.game, x.card_id)}</td><td class="num">${esc(fmt(x.agora))}</td><td class="num">${esc(fmt(x.antes))}</td><td class="num">${esc(varPct(x.agora, x.antes))}</td></tr>`), 8),
          "Só cartas com 5+ views na semana, pra 1 → 3 não virar \"+200%\".")}
        ${section(`Buscas sem resultado (${fmt(dm.buscas_total)})`, paged("bv", [{ t: "Termo" }, { t: "Jogo" }, { t: "Vezes", num: true }, { t: "Pessoas", num: true }],
          (dm.buscas || []).map((x) => `<tr><td>${esc(x.q)}</td><td>${x.game ? gameChip(x.game) : "<small>todos</small>"}</td><td class="num">${esc(fmt(x.n))}</td><td class="num">${esc(fmt(x.pessoas))}</td></tr>`), 8),
          "O que alguém procurou e a busca não achou: carta que falta no catálogo, apelido que a busca não entende, ou jogo que ainda não temos.")}
      </div>
      ${section("Buscas mais feitas", paged("bt", [{ t: "Termo" }, { t: "Jogo" }, { t: "Vezes", num: true }, { t: "Pessoas", num: true }],
        (dm.buscas_top || []).map((x) => `<tr><td>${esc(x.q)}</td><td>${x.game ? gameChip(x.game) : "<small>todos</small>"}</td><td class="num">${esc(fmt(x.n))}</td><td class="num">${esc(fmt(x.pessoas))}</td></tr>`), 10),
        "O que o público procura ANTES de chegar na carta — nome de Pokémon, apelido, set. Começou a contar com a 2.1.")}
      ${section("Top por jogo", ordem.length ? `<div class="adm-grid-3">${ordem.map((g) => `<div class="adm-sub"><h3>${gameChip(g)}</h3>${hbars(byGame[g].map((x) => ({ label: nameOf(g, x.card_id) || x.card_id, value: x.indice, href: cardLink(g, x.card_id), color: gameColor(g), sub: `${fmt(x.views)} views · ${fmt(x.cliques)} cliques` })))}</div>`).join("")}</div>` : `<p class="admin-empty">Sem dados no período.</p>`)}`;
  }

  const MIN_PESSOAS_CSV = 3;
  // Monta o CSV de uma loja (ou de todas). Resolve os nomes das cartas antes,
  // porque pra loja o id interno não diz nada.
  async function exportaLoja(loja) {
    const st = state.cache[`stores:${state.days}`];
    if (!st) return;
    const linhas = (st.export || []).filter((x) => loja === "*" || x.s === loja);
    await resolveNames(linhas.map((x) => ({ game: x.game, card_id: x.card_id })));
    const out = [], outras = {};
    linhas.forEach((x) => {
      if (x.pessoas >= MIN_PESSOAS_CSV) { out.push(x); return; }
      const k = `${x.s}|${x.game}`;
      const o = outras[k] || (outras[k] = { s: x.s, game: x.game, card_id: "", outras: true, cliques: 0, pessoas: 0 });
      o.cliques += x.cliques;
      o.valor = (o.valor || 0) + (x.valor || 0);
    });
    const rows = out.concat(Object.values(outras));
    const csv = toCsv(rows, [
      { t: "Loja", k: (r) => STORE[r.s] || r.s },
      { t: "Jogo", k: (r) => gameName(r.game) },
      { t: "Carta", k: (r) => (r.outras ? `(outras cartas, menos de ${MIN_PESSOAS_CSV} pessoas cada)` : (nameOf(r.game, r.card_id) || r.card_id)) },
      { t: "Id Sleevu", k: "card_id" },
      { t: "Cliques", k: "cliques" },
      { t: "Pessoas", k: (r) => (r.outras ? "" : r.pessoas) },
      { t: "Valor encaminhado (R$)", k: (r) => r.valor || 0 }
    ]);
    const nome = `sleevu-cliques-${loja === "*" ? "todas" : loja}-${state.days}d-${new Date().toISOString().slice(0, 10)}.csv`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // Nomes das cartas: o painel só recebe ids (o banco não tem catálogo). O
  // catálogo estático resolve — o mesmo loadOwnedAcrossGames do Explorar.
  // Teto de 400 ids por chamada pra não baixar meio catálogo de uma vez.
  // `teto` (2.1): a aba Sets resolve até 2.000 cartas pra agrupar por set;
  // as outras seguem com 400. Junto com o nome vem o set e a data de
  // lançamento (state.meta), que é o que a aba Sets usa.
  async function resolveNames(pares, teto) {
    if (!shared.loadOwnedAcrossGames) return false;
    const falta = {};
    let n = 0;
    const max = teto || 400;
    (pares || []).forEach((x) => {
      if (!x || !x.game || !x.card_id || n >= max) return;
      const k = `${x.game}:${x.card_id}`;
      if (k in state.names) return;
      state.names[k] = "";   // marca como "tentado": id que não resolve não é buscado de novo
      (falta[x.game] = falta[x.game] || []).push(x.card_id);
      n += 1;
    });
    if (!n) return false;
    try {
      const cat = await shared.loadOwnedAcrossGames(falta);
      (cat.cards || []).forEach((c) => {
        const g = c.game || Object.keys(falta).find((gg) => falta[gg].indexOf(c.id) >= 0);
        if (!g) return;
        state.names[`${g}:${c.id}`] = [c.name, c.set && c.number ? `${c.set} ${c.number}` : c.set || c.number].filter(Boolean).join(" · ");
        state.meta[`${g}:${c.id}`] = { set: c.set || "", release: c.setReleaseDate || c.releaseDate || "" };
      });
      return true;
    } catch (e) { return false; }
  }
  // Quais cartas cada aba mostra (pra resolver nome depois de pintar).
  function cartasDaAba(tab, data) {
    const st = data.stores || {}, dm = data.demand || {};
    if (tab === "lojas") return st.top || [];
    if (tab === "demanda") return (dm.top || []).concat(dm.em_alta || [], dm.by_game || []);
    if (tab === "parceiros") return (dm.top || []).slice(0, 10);
    if (tab === "conteudo") { const c = (data.dash || {}).cards || {}; return (c.top || []).concat(c.wanted || [], c.viewed || []); }
    if (tab === "sets") {
      return (dm.cartas || []).map((x) => ({ game: x[0], card_id: x[1] }))
        .concat((dm.series || []).map((x) => ({ game: x[0], card_id: x[1] })));
    }
    return [];
  }

  // ══ Analytics 2.1 ═════════════════════════════════════════════════════════
  const brl = (v) => (v == null ? "—" : `R$ ${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`);
  const dur = (ms) => {
    if (ms == null) return "—";
    const s = Math.round(ms / 1000);
    if (s >= 3600) { const m = Math.round(s / 60); return `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}min` : ""}`; }
    return s < 60 ? `${s}s` : `${Math.floor(s / 60)}min${s % 60 ? ` ${s % 60}s` : ""}`;
  };
  const dataBR = (d) => (d ? new Date(String(d).length === 10 ? d + "T12:00:00" : d).toLocaleDateString("pt-BR") : "—");
  const LOJAS_PORTAL = ["liga", "ligabra", "myp"];

  // Matriz de coorte (usada por visitante e por conta).
  function cohortTable(cohorts, rotulo) {
    if (!cohorts || !cohorts.length) return `<p class="admin-empty">Sem dados nas últimas 10 semanas.</p>`;
    const maxK = cohorts.reduce((m, c) => Math.max(m, (c.ret || []).length), 0);
    const heads = `<tr><th>${esc(rotulo || "Semana de entrada")}</th><th class="num">Pessoas</th>${Array.from({ length: Math.max(0, maxK - 1) }, (_, i) => `<th class="num">S${i + 1}</th>`).join("")}</tr>`;
    const rows = cohorts.slice().reverse().map((c) => {
      const base = (c.ret || [])[0] || 0;
      const cells = Array.from({ length: Math.max(0, maxK - 1) }, (_, i) => {
        const v = (c.ret || [])[i + 1];
        if (v == null) return `<td class="adm-heat"></td>`;
        const p = base ? v / base : 0;
        return `<td class="num adm-heat" style="--p:${Math.round(Math.min(0.55, p * 2) * 100)}%" title="${esc(`${fmt(v)} de ${fmt(base)}`)}">${esc(pct(v, base))}</td>`;
      }).join("");
      return `<tr><td>${esc(new Date(c.semana + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }))}</td><td class="num">${esc(fmt(base))}</td>${cells}</tr>`;
    }).join("");
    return `<div class="adm-scroll"><table class="admin-table adm-cohort"><thead>${heads}</thead><tbody>${rows}</tbody></table></div>`;
  }

  // ── P4 · Usuários ─────────────────────────────────────────────────────────
  const FAIXA_VALOR = ["Sem histórico de valor", "Até R$ 100", "R$ 100–500", "R$ 500–2 mil", "R$ 2–10 mil", "R$ 10–50 mil", "R$ 50 mil+"];
  const FAIXA_COPIAS = ["", "1–10 cópias", "11–50", "51–200", "201–1.000", "1.001–5.000", "5.000+"];
  const IDADE = ["", "Menos de 7 dias", "7–30 dias", "30–90 dias", "90+ dias"];
  const TAMANHO = ["", "Iniciante (até 49 cópias)", "Colecionador (50–499)", "Dedicado (500–2.999)", "Hardcore (3.000+)"];
  const PERFIL = {
    jogador: ["Jogador", "montou deck"], vendedor: ["Vendedor", "tem carta à venda ou vendida"],
    investidor: ["Investidor", "tem graduada ou anota custo"], cacador: ["Caçador", "20+ na wishlist ou preço-alvo"],
    multijogo: ["Multi-jogo", "coleciona 2+ jogos"], publico: ["Perfil público", "mostra a coleção pra todo mundo"]
  };
  const RECURSO = {
    desejos: "Wishlist", decks: "Decks", graded: "Graduadas", vendas: "Vendas", listas: "Listas",
    custos: "Custo pago", alvos: "Preço-alvo", manuais: "Selados/itens manuais", publico: "Perfil público"
  };

  function tabUsuarios(u) {
    const r = u.resumo || {};
    const fv = u.faixas_valor || [], fc = u.faixas_copias || [];
    const totV = fv.reduce((n, x) => n + (Number(x.valor) || 0), 0);
    const totN = fv.reduce((n, x) => n + x.n, 0);
    return `
      <div class="admin-stats">
        ${stat("Contas com coleção", fmt(r.contas), `${fmt(r.ativos)} ativas nos ${u.days} dias`)}
        ${stat("Valor catalogado", brl(r.valor_total), `${fmt(r.com_valor)} contas com histórico de valor`)}
        ${stat("Coleção mediana", brl(r.valor_mediano), `média ${brl(r.valor_medio)}`)}
        ${stat("Cópias por conta", fmt(r.copias_mediana), `mediana · média ${fmt(r.copias_media)}`)}
        ${stat("Jogos por conta", (r.jogos_medio == null ? "—" : Number(r.jogos_medio).toLocaleString("pt-BR")), "média")}
        ${stat("1% maiores coleções", pct(r.top1_valor, r.valor_total), "do valor total")}
        ${stat("10% maiores", pct(r.top10_valor, r.valor_total), "do valor total")}
      </div>
      ${section("Faixas de valor da coleção", table(
        [{ t: "Faixa" }, { t: "Contas", num: true }, { t: "% das contas", num: true }, { t: "Valor somado", num: true }, { t: "% do valor", num: true }, { t: "Ativas", num: true }, { t: "Cópias (média)", num: true }],
        fv.map((x) => `<tr><td>${esc(FAIXA_VALOR[x.fv] || x.fv)}</td><td class="num">${esc(fmt(x.n))}</td><td class="num">${esc(pct(x.n, totN))}</td><td class="num">${esc(brl(x.valor))}</td><td class="num">${esc(pct(x.valor, totV))}</td><td class="num">${esc(pct(x.ativos, x.n))}</td><td class="num">${esc(fmt(x.copias_media))}</td></tr>`)),
        "Valor = último ponto do histórico do Portfólio de cada jogo (R$, cartas + graduadas), gravado no dia em que a pessoa abriu o app pela última vez — não é o valor de hoje. \"Sem histórico\" = conta que nunca abriu Portfólio/Dashboard depois de ter coleção.")}
      <div class="adm-grid-2">
        ${section("Tamanho da coleção", table(
          [{ t: "Cópias" }, { t: "Contas", num: true }, { t: "Valor", num: true }, { t: "Ativas", num: true }],
          fc.map((x) => `<tr><td>${esc(FAIXA_COPIAS[x.fc] || x.fc)}</td><td class="num">${esc(fmt(x.n))}</td><td class="num">${esc(brl(x.valor))}</td><td class="num">${esc(pct(x.ativos, x.n))}</td></tr>`)))}
        ${section("Idade da conta", table(
          [{ t: "Conta criada há" }, { t: "Contas", num: true }, { t: "Cópias (mediana)", num: true }, { t: "Valor (mediana)", num: true }, { t: "Ativas", num: true }],
          (u.idade || []).map((x) => `<tr><td>${esc(IDADE[x.k] || x.k)}</td><td class="num">${esc(fmt(x.n))}</td><td class="num">${esc(fmt(x.copias_mediana))}</td><td class="num">${esc(brl(x.valor_mediano))}</td><td class="num">${esc(pct(x.ativos, x.n))}</td></tr>`)),
          "Mostra se a coleção cresce com o tempo de casa — ou se quem chega já chega com tudo (importação).")}
      </div>
      <div class="adm-grid-3">
        ${section("Jogos por conta", partes((u.jogos_n || []).map((x, i) => ({ label: x.k >= 4 ? "4+ jogos" : `${x.k} jogo${x.k > 1 ? "s" : ""}`, value: x.n, color: colorAt(i) })), { aria: "Contas por número de jogos" }),
          (u.jogos_n || []).map((x) => `${x.k >= 4 ? "4+" : x.k}: ${brl(x.valor_medio)} em média`).join(" · "))}
        ${section("Jogos mais colecionados", hbars((u.por_jogo || []).map((x) => ({ label: gameName(x.game), value: x.usuarios, color: gameColor(x.game) }))))}
        ${section("Combinações mais comuns", hbars((u.combos || []).map((x) => ({ label: x.combo.split("+").map(gameName).join(" + "), value: x.n }))))}
      </div>`;
  }

  function tabColecoes(u) {
    const dm = u.dormentes || {};
    const rows = (u.top || []).map((x, i) => `<tr>
      <td class="num">${i + 1}</td>
      <td><span class="adm-mono">${esc(x.id)}</span>${x.handle ? `<br><a href="/users/${esc(encodeURIComponent(x.handle))}">@${esc(x.handle)}</a>` : ""}</td>
      <td><span class="adm-games">${(x.jogos || []).map(gameChip).join("")}</span></td>
      <td class="num"><strong>${esc(brl(x.valor))}</strong>${x.valor_graded ? `<br><small>${esc(brl(x.valor_graded))} graduadas</small>` : ""}</td>
      <td class="num">${esc(fmt(x.copias))}<br><small>${esc(fmt(x.distintas))} distintas</small></td>
      <td class="num">${esc(fmt(x.desejos))}</td>
      <td class="num">${esc(fmt(x.decks))}</td>
      <td class="num">${esc(fmt((x.vendas || 0) + (x.vendidas || 0)))}</td>
      <td>${x.ativo ? `<span class="adm-ok">ativa</span>` : `<small>${esc(dataBR(x.ultimo_login))}</small>`}</td>
      <td><small>${esc(dataBR(x.desde))}</small></td>
    </tr>`);
    return `
      <div class="admin-stats">
        ${stat("Maiores coleções", fmt((u.top || []).length), "ordenadas por valor")}
        ${stat("Dormentes de valor", fmt(dm.n), `${brl(dm.valor)} parados — R$ 2 mil+ sem visita há 30+ dias`)}
      </div>
      ${section("Maiores coleções", paged("colecoes", [
        { t: "#", num: true }, { t: "Conta" }, { t: "Jogos" }, { t: "Valor", num: true }, { t: "Cópias", num: true },
        { t: "Wishlist", num: true }, { t: "Decks", num: true }, { t: "Vendas", num: true }, { t: "Atividade" }, { t: "Desde" }
      ], rows, 20),
        "Identificação mínima de propósito: 8 caracteres do id da conta (pra reconhecer a mesma entre uma visita e outra ao painel) e o @ só quando o perfil é público. E-mail não aparece — pra entender comportamento não precisa, e painel que mostra e-mail é painel que vaza e-mail. \"Atividade\" = visitou logado no período; senão, o último login.")}`;
  }

  function tabSegmentos(u) {
    const r = u.resumo || {}, tm = u.tamanho || [];
    const totN = tm.reduce((n, x) => n + x.n, 0), totV = tm.reduce((n, x) => n + (Number(x.valor) || 0), 0);
    const pc = r.pct || {};
    return `
      ${section("Por tamanho (cada conta em uma faixa)", table(
        [{ t: "Segmento" }, { t: "Contas", num: true }, { t: "% das contas", num: true }, { t: "Valor", num: true }, { t: "% do valor", num: true }, { t: "Ativas", num: true }, { t: "Jogos (média)", num: true }],
        tm.map((x) => `<tr><td>${esc(TAMANHO[x.k] || x.k)}</td><td class="num">${esc(fmt(x.n))}</td><td class="num">${esc(pct(x.n, totN))}</td><td class="num">${esc(brl(x.valor))}</td><td class="num">${esc(pct(x.valor, totV))}</td><td class="num">${esc(pct(x.ativos, x.n))}</td><td class="num">${esc(x.jogos_medio == null ? "—" : String(x.jogos_medio).replace(".", ","))}</td></tr>`)),
        "Poucos hardcore concentrando o valor é o normal de colecionismo — o que importa é a faixa do meio crescer e continuar ativa.")}
      ${section("Perfis de uso (uma conta pode ter vários)", table(
        [{ t: "Perfil" }, { t: "Critério" }, { t: "Contas", num: true }, { t: "% das contas", num: true }, { t: "Valor", num: true }, { t: "Ativas", num: true }],
        (u.perfis || []).map((x) => `<tr><td><strong>${esc((PERFIL[x.k] || [x.k])[0])}</strong></td><td><small>${esc((PERFIL[x.k] || ["", ""])[1])}</small></td><td class="num">${esc(fmt(x.n))}</td><td class="num">${esc(pct(x.n, r.contas))}</td><td class="num">${esc(brl(x.valor))}</td><td class="num">${esc(pct(x.ativos, x.n))}</td></tr>`)),
        "Vendedor e investidor são o público de loja; caçador é quem compra (wishlist); jogador é quem monta deck e volta toda semana.")}
      ${section("Quem usa cada recurso", hbars(Object.keys(RECURSO).map((k) => ({ label: RECURSO[k], value: r.contas ? Math.round((100 * (pc[k] || 0)) / r.contas) : 0, sub: `${fmt(pc[k] || 0)} contas` })).sort((a, b) => b.value - a.value), { max: 100, suffix: "%" }))}`;
  }

  // ── P1 · Tempo de uso ────────────────────────────────────────────────────
  function tabTempo(e) {
    const t = e.tempo || {}, bs = e.buscas || {};
    const FAIXA = ["", "até 10s", "10s–1min", "1–5min", "5–15min", "15min+"];
    const faixas = [1, 2, 3, 4, 5].map((k) => ({ label: FAIXA[k], value: ((t.faixas || []).find((x) => x.ord === k) || {}).n || 0 }));
    return `
      <div class="admin-stats">
        ${stat("Visita mediana", dur(t.mediana_ms), "metade das visitas dura mais que isso")}
        ${stat("Visita média", dur(t.media_ms), `10% passam de ${dur(t.p90_ms)}`)}
        ${stat("Páginas por visita", t.paginas_visita == null ? "—" : String(t.paginas_visita).replace(".", ","))}
        ${stat("Visitas por pessoa", t.visitas_por_pessoa == null ? "—" : String(t.visitas_por_pessoa).replace(".", ","), `nos ${e.days} dias`)}
        ${stat("Visitas medidas", fmt(t.visitas))}
        ${stat("Buscas que acharam", pct(bs.achou, (bs.achou || 0) + (bs.vazia || 0)), `${fmt(bs.vazia)} sem resultado`)}
      </div>
      <div class="adm-grid-2">
        ${section("Duração das visitas", columns(faixas, Object.assign(CWS(), { aria: "Visitas por faixa de duração" })))}
        ${section("Por aparelho", table([{ t: "Aparelho" }, { t: "Visitas", num: true }, { t: "Mediana", num: true }],
          (t.por_aparelho || []).map((x) => `<tr><td>${esc(DEVICE[x.dv] || x.dv)}</td><td class="num">${esc(fmt(x.visitas))}</td><td class="num">${esc(dur(x.mediana_ms))}</td></tr>`)))}
      </div>
      ${section("Onde o tempo é gasto", paged("tempo-pg", [{ t: "Página" }, { t: "Vistas", num: true }, { t: "Mediana por vista", num: true }, { t: "Tempo total", num: true }],
        (t.por_pagina || []).map((x) => `<tr><td>${esc(pageName(x.path))}</td><td class="num">${esc(fmt(x.vistas))}</td><td class="num">${esc(dur(x.mediana_ms))}</td><td class="num">${esc(dur(x.total_ms))}</td></tr>`), 10),
        "Tempo VISÍVEL: aba em segundo plano não conta, e uma página esquecida aberta é cortada em 30 minutos. Uma visita = páginas do mesmo navegador sem pausa de 30 minutos. Página vista por menos de 2 segundos não é registrada.")}`;
  }

  // ── P2 · Campanhas (custo × resultado) ───────────────────────────────────
  function tabCampanhas(c, an) {
    const camp = c.campanhas || [];
    const por = (custo, n) => (custo > 0 && n > 0 ? brl(custo / n) : "—");
    const rows = camp.map((x) => `<tr><td><strong>${esc(x.fonte)}</strong>${x.campanha ? `<br><small>${esc(x.campanha)}</small>` : ""}</td><td><small>${esc(dataBR(x.desde))}</small></td>
      <td class="num">${esc(fmt(x.visitantes))}</td><td class="num">${esc(fmt(x.ativados))} <small>${esc(pct(x.ativados, x.visitantes))}</small></td>
      <td class="num">${esc(fmt(x.contas))} <small>${esc(pct(x.contas, x.visitantes))}</small></td><td class="num">${esc(x.el7 ? pct(x.d7, x.el7) : "—")}</td>
      <td class="num">${esc(x.custo == null ? "—" : brl(x.custo))}</td><td class="num">${esc(por(x.custo, x.visitantes))}</td><td class="num"><strong>${esc(por(x.custo, x.ativados))}</strong></td><td class="num">${esc(por(x.custo, x.contas))}</td></tr>`);
    const custos = (c.custos || []).map((x) => `<tr><td>${esc(x.fonte)}${x.campanha ? ` / ${esc(x.campanha)}` : ""}</td><td class="num">${esc(brl(x.valor))}</td><td><small>${esc(x.nota || "")}</small></td><td><small>${esc(dataBR(x.created_at))}</small></td><td><button type="button" class="chip adm-mini" data-camp-del="${esc(x.id)}" aria-label="Apagar este custo">Apagar</button></td></tr>`);
    return `
      ${section("Anotar custo de campanha", `<form class="adm-form" data-camp-form>
          <label>Fonte (utm_source)<input name="fonte" required maxlength="30" placeholder="instagram" autocomplete="off"></label>
          <label>Campanha (utm_campaign)<input name="campanha" maxlength="30" placeholder="lancamento-151" autocomplete="off"></label>
          <label>Valor gasto (R$)<input name="valor" required inputmode="decimal" placeholder="150,00" autocomplete="off"></label>
          <label>Nota<input name="nota" maxlength="200" placeholder="opcional" autocomplete="off"></label>
          <button type="submit" class="chip adm-primary">Salvar custo</button>
        </form>`,
        "Pra uma campanha aparecer aqui, o link dela precisa levar ?utm_source=…&utm_campaign=… (ex.: sleevu.app/?utm_source=instagram&utm_campaign=lancamento-151). Custo anotado várias vezes pra mesma campanha soma.")}
      ${section("Resultado por campanha (desde sempre)", paged("camp", [
        { t: "Fonte / campanha" }, { t: "Desde" }, { t: "Visitantes", num: true }, { t: "Ativaram", num: true }, { t: "Conta", num: true },
        { t: "D7", num: true }, { t: "Custo", num: true }, { t: "Por visitante", num: true }, { t: "Por ativação", num: true }, { t: "Por conta", num: true }
      ], rows, 10), "Custo por ATIVAÇÃO (1ª carta na coleção) é o número que decide se vale continuar pagando: visitante que não ativa não volta.")}
      ${section("Custos anotados", table([{ t: "Campanha" }, { t: "Valor", num: true }, { t: "Nota" }, { t: "Anotado em" }, { t: "" }], custos))}
      ${secaoAnuncios(an)}`;
  }

  // ── P3 · Experimentos ────────────────────────────────────────────────────
  function tabExperimentos(x) {
    const lista = Array.isArray(x) ? x : [];
    if (!lista.length) {
      return section("Nenhum experimento rodando", `<p class="admin-note">Um experimento é uma variante sorteada por navegador e medida contra ativação, conta, clique em loja e retorno. Pra criar um, no código da página:</p>
        <pre class="adm-code">const v = TCGShared.experimento("home_cta", ["a", "b"]);
if (v === "b") { /* versão nova */ }</pre>
        <p class="admin-note">A variante fica guardada no navegador (a pessoa não pula entre versões) e aparece aqui assim que alguém a vê.</p>`);
    }
    const porExp = {};
    lista.forEach((r) => { (porExp[r.e] = porExp[r.e] || []).push(r); });
    return Object.keys(porExp).map((e) => {
      const vs = porExp[e];
      const base = vs[0];
      const taxa = (a, b) => (b ? a / b : null);
      const dif = (r, k, den) => {
        if (r === base) return "";
        const a = taxa(r[k], r[den]), b = taxa(base[k], base[den]);
        if (a == null || b == null || !b) return "";
        return ` <small class="${a >= b ? "adm-ok" : "adm-bad"}">${sinal((a - b) / b)}</small>`;
      };
      const pouco = vs.some((r) => r.pessoas < 100);
      return section(`Experimento "${e}"`, table(
        [{ t: "Variante" }, { t: "Pessoas", num: true }, { t: "Ativaram", num: true }, { t: "Conta", num: true }, { t: "Clicou em loja", num: true }, { t: "D7", num: true }, { t: "Desde" }],
        vs.map((r) => `<tr><td><strong>${esc(r.v)}</strong>${r === base ? " <small>(base)</small>" : ""}</td><td class="num">${esc(fmt(r.pessoas))}</td>
          <td class="num">${esc(pct(r.ativou, r.pessoas))}${dif(r, "ativou", "pessoas")}</td><td class="num">${esc(pct(r.conta, r.pessoas))}${dif(r, "conta", "pessoas")}</td>
          <td class="num">${esc(pct(r.loja, r.pessoas))}${dif(r, "loja", "pessoas")}</td><td class="num">${esc(r.el7 ? pct(r.d7, r.el7) : "—")}${dif(r, "d7", "el7")}</td>
          <td><small>${esc(dataBR(r.inicio))}</small></td></tr>`)),
        pouco ? "Menos de 100 pessoas em alguma variante: diferença aqui ainda é sorte, não resultado. Espere juntar mais antes de decidir." : "Diferença relativa contra a variante base. Conta só o que a pessoa fez DEPOIS de ver a variante.");
    }).join("");
  }

  // ── P3 · Portal da loja (links privados) ─────────────────────────────────
  function tabPortal(links, st) {
    const lista = Array.isArray(links) ? links : [];
    const base = `${location.origin}/parceiro?t=`;
    const porLoja = {};
    (st.lojas || []).forEach((x) => { porLoja[x.s] = x; });
    const rows = lista.map((l) => {
      const ativo = !l.revoked_at;
      return `<tr><td><strong>${esc(STORE[l.loja] || l.loja)}</strong>${l.rotulo ? `<br><small>${esc(l.rotulo)}</small>` : ""}</td>
        <td><small>${esc(dataBR(l.created_at))}</small></td><td class="num">${esc(fmt(l.views))}</td><td><small>${esc(l.last_seen_at ? new Date(l.last_seen_at).toLocaleString("pt-BR") : "nunca aberto")}</small></td>
        <td>${ativo ? `<span class="adm-ok">ativo</span>` : `<span class="adm-bad">revogado</span>`}</td>
        <td>${ativo ? `<div class="adm-row-actions"><button type="button" class="chip adm-mini" data-portal-copy="${esc(base + l.token)}">Copiar link</button><button type="button" class="chip adm-mini" data-portal-revoke="${esc(l.id)}">Revogar</button></div>` : ""}</td></tr>`;
    });
    return `
      ${section("Criar link para uma loja", `<form class="adm-form" data-portal-form>
          <label>Loja<select name="loja">${LOJAS_PORTAL.map((s) => `<option value="${s}">${esc(STORE[s])}</option>`).join("")}</select></label>
          <label>Rótulo<input name="rotulo" maxlength="60" placeholder="ex.: Liga — contato comercial" autocomplete="off"></label>
          <button type="submit" class="chip adm-primary">Criar link</button>
        </form><p class="adm-portal-novo" data-portal-novo hidden></p>`,
        "A loja abre sleevu.app/parceiro?t=… e vê só o tráfego que o Sleevu mandou pra ELA: cliques, pessoas, valor das cartas, jogos e as cartas mais procuradas (carta com menos de 3 pessoas entra somada em \"outras\"). Quem tem o link vê — mande só pra quem deve ver, e revogue quando a conversa acabar.")}
      ${section("Links criados", table([{ t: "Loja" }, { t: "Criado" }, { t: "Acessos", num: true }, { t: "Último acesso" }, { t: "Status" }, { t: "" }], rows))}
      ${section(`O que cada loja veria agora (${st.days} dias)`, table([{ t: "Loja" }, { t: "Cliques", num: true }, { t: "Pessoas", num: true }, { t: "Valor encaminhado", num: true }],
        LOJAS_PORTAL.map((s) => { const x = porLoja[s] || {}; return `<tr><td>${esc(STORE[s])}</td><td class="num">${esc(fmt(x.cliques || 0))}</td><td class="num">${esc(fmt(x.pessoas || 0))}</td><td class="num">${esc(brl(x.valor || 0))}</td></tr>`; })))}`;
  }

  // ── P2 · Demanda por set e lançamentos ───────────────────────────────────
  function tabSets(dm) {
    const cartas = dm.cartas || [];
    const porSet = new Map();
    let semSet = 0;
    cartas.forEach(([g, id, views, cliques, desejos]) => {
      const m = state.meta[`${g}:${id}`];
      if (!m || !m.set) { semSet += 1; return; }
      const k = `${g}|${m.set}`;
      const o = porSet.get(k) || { game: g, set: m.set, release: m.release, cartas: 0, views: 0, cliques: 0, desejos: 0 };
      o.cartas += 1; o.views += views; o.cliques += cliques; o.desejos += desejos;
      porSet.set(k, o);
    });
    const sets = Array.from(porSet.values()).map((o) => Object.assign(o, { indice: o.views + 5 * o.cliques + 10 * o.desejos })).sort((a, b) => b.indice - a.indice);
    const resolvendo = cartas.length && state.metaPendente;
    // Lançamentos: sets com data nos últimos 60 dias, views por dia somadas.
    const ini = dm.series_ini ? new Date(dm.series_ini + "T12:00:00") : null;
    const limite = Date.now() - 60 * 86400000;
    const serieSet = new Map();
    (dm.series || []).forEach(([g, id, serie]) => {
      const m = state.meta[`${g}:${id}`];
      if (!m || !m.set || !m.release || new Date(m.release).getTime() < limite) return;
      const k = `${g}|${m.set}`;
      const s = serieSet.get(k) || { label: `${m.set} (${gameName(g)})`, vals: new Array((serie || []).length).fill(0) };
      (serie || []).forEach((v, i) => { s.vals[i] += Number(v) || 0; });
      serieSet.set(k, s);
    });
    const lanc = Array.from(serieSet.values()).sort((a, b) => b.vals.reduce((x, y) => x + y, 0) - a.vals.reduce((x, y) => x + y, 0)).slice(0, 4);
    const daily = ini && lanc.length ? lanc[0].vals.map((_, i) => {
      const d = new Date(ini.getTime() + i * 86400000);
      const o = { day: d.toISOString().slice(0, 10) };
      lanc.forEach((s, j) => { o[`s${j}`] = s.vals[i]; });
      return o;
    }) : [];
    return `
      ${resolvendo ? `<p class="admin-note">Resolvendo o set de ${fmt(cartas.length)} cartas no catálogo…</p>` : ""}
      ${section("Demanda por set", paged("sets", [{ t: "Jogo" }, { t: "Set" }, { t: "Lançado" }, { t: "Cartas com procura", num: true }, { t: "Views", num: true }, { t: "Cliques em loja", num: true }, { t: "Na wishlist", num: true }, { t: "Índice", num: true }],
        sets.map((o) => `<tr><td>${gameChip(o.game)}</td><td>${esc(o.set)}</td><td><small>${esc(o.release ? dataBR(o.release) : "—")}</small></td><td class="num">${esc(fmt(o.cartas))}</td><td class="num">${esc(fmt(o.views))}</td><td class="num">${esc(fmt(o.cliques))}</td><td class="num">${esc(fmt(o.desejos))}</td><td class="num"><strong>${esc(fmt(o.indice))}</strong></td></tr>`), 15),
        `Soma das ${fmt(cartas.length)} cartas com mais procura no período, agrupadas pelo set no catálogo${semSet ? ` (${fmt(semSet)} não acharam set — id antigo ou fora do catálogo)` : ""}. Índice = views + 5 × cliques em loja + 10 × wishlist.`)}
      ${section("Lançamentos: procura nos primeiros dias", daily.length
        ? lines(daily, lanc.map((s, j) => ({ key: `s${j}`, label: s.label, color: colorAt(j) })), Object.assign(CW(), { aria: "Views por dia dos sets lançados nos últimos 60 dias" }))
        : `<p class="admin-empty">Nenhum set lançado nos últimos 60 dias entre as cartas mais vistas.</p>`,
        "Views por dia (45 dias) das cartas dos sets lançados nos últimos 60 dias — a curva de interesse de um lançamento: pico, meia-vida e quando estabiliza.")}`;
  }

  // ── P1 · Medição: alarmes, consentimento, retenção de dados ─────────────
  const ALVO = {
    pageview: "Visitas", store_click: "Cliques em loja (todas)", scan_open: "Scanner aberto", scan_done: "Scanner fechado",
    card_added: "Cartas cadastradas", collection_first: "Ativações", signup: "Contas novas", login_gate: "Portão de login",
    search_empty: "Busca sem resultado", search_hit: "Busca com resultado", share_open: "Link aberto", share_created: "Link criado",
    page_time: "Tempo de página", onboard_state: "Primeiros passos", exp_view: "Experimentos", ad_view: "Vitrine vista", ad_click: "Vitrine clicada",
    pwa_install: "App instalado", export_done: "Exportações", import_done: "Importações", deck_created: "Decks criados", backup_done: "Backups"
  };
  function tabMedicao(h, e, ds, geo) {
    // Desde a 20261104a o alarme conta PESSOAS (visitante × dia), não eventos:
    // em 04/11 uma pessoa que cadastrou 109 vezes numa noite pôs "27,5
    // esperados" no card_added e acendeu "parou" sem nada quebrado. Banco sem
    // a migração não manda as colunas de pessoas, e a tabela fica a de antes.
    const porPessoa = (h.alvos || []).some((a) => a.pessoas48h != null);
    const ordem = (a) => Number(porPessoa ? a.pessoas_dia : a.media_dia) || 0;
    const alvos = (h.alvos || []).slice().sort((a, b) => (b.alerta - a.alerta) || (ordem(b) - ordem(a)));
    const cs = (e && e.consentimento) || {};
    const medidos = cs.visitantes_total || 0, recusas = (cs.recusou_total || 0) - (cs.reativou_total || 0);
    const cobertura = medidos ? medidos / (medidos + Math.max(0, recusas)) : null;
    const nome = (a) => { const [n, s] = String(a).split(":"); return s ? `Cliques em loja · ${STORE[s] || s}` : (ALVO[n] || n); };
    // O esperado em 48h vem da _sentinela (20261004a) e é o que decide o
    // alarme. Sem ele na tela, um zero normal parecia quebra: em 05/10 o
    // Scanner mostrava 0 contra a média de 3,9/dia (inflada pela campanha), e
    // o esperado com o tráfego daquele dia era 0,7. Banco sem a migração não
    // manda a coluna, e ela sai "—".
    return `
      <div class="admin-stats">
        ${stat("Alarmes", fmt(alvos.filter((a) => a.alerta).length), porPessoa ? "ninguém em 48h com 6+ pessoas esperadas" : "zerou em 48h com 6+ esperados")}
        ${stat("Cobertura estimada", cobertura == null ? "—" : pct(cobertura, 1), "dos navegadores com medição ligada")}
        ${stat("Desligaram a medição", fmt(cs.recusou_total), cs.desde ? `desde ${dataBR(cs.desde)} · ${fmt(cs.reativou_total)} religaram` : "sem registro ainda")}
        ${stat("Eventos guardados", fmt(h.eventos_total), h.eventos_mais_antigo ? `desde ${dataBR(h.eventos_mais_antigo)}` : "")}
        ${stat("Agendamento (pg_cron)", h.cron === "ligado" ? "ligado" : "desligado", h.cron === "ligado" ? "retrato, resumo e limpeza automáticos" : "o painel completa a série ao abrir")}
      </div>
      ${section("Eventos: chegando ou parados?", porPessoa
        ? paged("sentinela", [{ t: "Evento" }, { t: "Eventos em 48h", num: true }, { t: "Pessoas em 48h", num: true }, { t: "Pessoas esperadas", num: true }, { t: "Pessoas/dia (14 dias antes)", num: true }, { t: "Último" }, { t: "Status" }],
          alvos.map((a) => `<tr><td>${esc(nome(a.alvo))}</td><td class="num">${esc(fmt(a.ultimas48h))}</td><td class="num">${esc(fmt(a.pessoas48h))}</td><td class="num">${esc(fmt(a.esperado_pessoas))}</td><td class="num">${esc(fmt(a.pessoas_dia))}</td><td><small>${esc(a.ultimo ? new Date(a.ultimo).toLocaleString("pt-BR") : "—")}</small></td><td>${a.alerta ? `<span class="adm-bad">parou</span>` : `<span class="adm-ok">ok</span>`}</td></tr>`), 12)
        : paged("sentinela", [{ t: "Evento" }, { t: "Últimas 48h", num: true }, { t: "Esperado em 48h", num: true }, { t: "Média/dia (14 dias antes)", num: true }, { t: "Último" }, { t: "Status" }],
          alvos.map((a) => `<tr><td>${esc(nome(a.alvo))}</td><td class="num">${esc(fmt(a.ultimas48h))}</td><td class="num">${esc(fmt(a.esperado48h))}</td><td class="num">${esc(fmt(a.media_dia))}</td><td><small>${esc(a.ultimo ? new Date(a.ultimo).toLocaleString("pt-BR") : "—")}</small></td><td>${a.alerta ? `<span class="adm-bad">parou</span>` : `<span class="adm-ok">ok</span>`}</td></tr>`), 12),
        porPessoa
          ? "Pessoa = um visitante num dia: quem cadastra 100 cartas numa noite conta 1, não 100. Esperado = pessoas que fizeram o evento nos 14 dias anteriores, ajustado pelas pessoas que visitaram agora: se o tráfego caiu à metade, espera-se a metade (as próprias Visitas usam a média × 2). Alarme = 3+ pessoas por dia faziam, ninguém fez nas últimas 48h e eram esperadas 6 ou mais. Zero com esperado baixo é normal, não quebra: com 1 ou 2 pessoas por dia, dois dias sem ninguém acontece. Quando dispara, quase sempre é medição quebrada (nome fora da whitelist, migração faltando, busca de uma loja que mudou), não falta de uso. O healthcheck diário do GitHub checa a mesma coisa e manda e-mail quando dispara."
          : "Esperado = o que chegou nos 14 dias anteriores, ajustado pelas visitas de agora: se o tráfego caiu à metade, espera-se a metade (as próprias Visitas usam a média × 2). Alarme = chegava 3+ por dia, zerou nas últimas 48h e eram esperados 6 ou mais. Zero com esperado baixo é normal, não quebra. Quando dispara, quase sempre é medição quebrada (nome fora da whitelist, migração faltando, busca de uma loja que mudou), não falta de uso. O healthcheck diário do GitHub checa a mesma coisa e manda e-mail quando dispara.")}
      ${section("Consentimento", `<div class="admin-stats">
          ${stat("Desligaram no período", fmt(cs.recusou), `${fmt(cs.reativou)} religaram`)}
          ${stat("Visitantes medidos no período", fmt(cs.visitantes))}
        </div>`,
        "A medição é ligada por padrão e dá pra desligar em Configurações. Quem desliga some do painel — então todo número aqui é um PISO. Cobertura estimada = visitantes medidos ÷ (medidos + quem desligou). Não pega quem bloqueia por extensão, então a real é um pouco menor.")}
      ${section("Retenção dos dados", `<ul class="adm-list">
          <li>Último retrato diário (série de crescimento): <strong>${esc(dataBR(h.metrics_ultimo))}</strong></li>
          <li>Último resumo diário dos eventos: <strong>${esc(dataBR(h.rollup_ultimo))}</strong></li>
          <li>Evento bruto mais antigo guardado: <strong>${esc(dataBR(h.eventos_mais_antigo))}</strong></li>
        </ul>`,
        "O evento bruto (com o id anônimo do navegador) fica 13 meses; depois sobra só o resumo por dia e a série de crescimento. Já a página aberta por robô fica 30 dias, e a conta dela por dia continua em Técnico › Robôs. O pg_cron faz as duas limpezas: a de robô toda madrugada, a outra no dia 1 de cada mês. Efeito colateral: quem volta depois de 13+ meses sem visitar conta como visitante novo.")}
      ${secaoPais(geo)}
      ${secaoDescartes(ds)}
      ${secaoEquipe()}`;
  }

  // ══ v3 (2026-10-09) ═══════════════════════════════════════════════════════

  // ── Visão geral › Resumo ──────────────────────────────────────────────────
  // Antes, 12 cartões de número solto. Agora cada um traz a régua (período
  // anterior do mesmo tamanho, cortado na mesma hora) e a forma da série; o
  // gráfico principal troca de métrica sem recarregar e traz a média de 7
  // dias, o período anterior tracejado e os marcos; e "O que mudou" diz onde
  // olhar antes de alguém precisar procurar.
  const METRICAS = [
    ["visitantes", "Visitantes"], ["visitas", "Visitas"], ["pageviews", "Páginas vistas"], ["ativacoes", "Ativações"],
    ["cartas", "Cartas cadastradas"], ["cliques_loja", "Cliques em loja"], ["contas", "Contas novas"], ["erros", "Registros técnicos"]
  ];
  // Barras com o selo da variação do lado (o hbars não tem a régua). lista =
  // [{k, a, b}]; o rótulo e a cor saem de `nome(k)` e `cor(k)`.
  function barrasMov(lista, nome, cor) {
    if (!lista.length) return `<p class="admin-empty">Sem dados no período.</p>`;
    const max = Math.max(1, ...lista.map((x) => x.a));
    return `<ul class="adm-hbars adm-hbars-delta">${lista.map((x) => `<li><span class="adm-hbar-label">${esc(nome(x.k))}<small>antes: ${esc(fmt(x.b))}</small></span><span class="adm-hbar-track"><span class="adm-hbar-fill" style="width:${((100 * x.a) / max).toFixed(1)}%;background:${esc(cor(x.k))}"></span></span><span class="adm-hbar-val">${esc(fmt(x.a))} ${deltaChip(x.a, x.b)}</span></li>`).join("")}</ul>`;
  }
  function tabResumo(d, pu, notas, geo, jg) {
    // undefined = a 20261009a falta; null = a admin_pulso falhou (tempo
    // esgotado, rede) — até 2026-10-31 os dois pediam a migração.
    if (!pu) return (pu === undefined ? pedeV3("O Resumo com o período anterior") : naoVeio("pulso", "O Resumo com o período anterior")) + tabGeral(d);
    const A = pu.atual || {}, B = pu.anterior || {}, n = pu.days || state.days;
    const serie = pu.serie || [];
    const atual = serie.slice(-n), antes = serie.slice(0, Math.max(0, serie.length - n));
    const col = (k) => atual.map((x) => Number(x[k]) || 0);
    const colAnt = (k) => (antes.length === atual.length ? antes.map((x) => Number(x[k]) || 0) : null);
    const sp = (k) => ({ serie: col(k), fantasma: colAnt(k) });
    const porMil = (x) => (x.pageviews ? (1000 * (x.erros || 0)) / x.pageviews : null);
    const o = d.overview || {};
    const qualidade = state.cache[`erros:${state.days}`];
    const met = METRICAS.find((m) => m[0] === state.metrica) || METRICAS[0];
    const marcos = marcosDe(notas, pu);
    const cmp = `${n} dias anteriores`;
    const porA = (xs) => xs.slice().sort((p, q) => q.a - p.a);
    const plats = porA((pu.movimento && pu.movimento.plataformas) || []);
    const canais = porA((pu.movimento && pu.movimento.canais) || []);
    const paginas = porA((pu.movimento && pu.movimento.paginas) || []).slice(0, 10);
    // Quem interagiu (v5, admin_jogos): o "mais interações" do pedido, no
    // mesmo desenho dos outros cartões. Sem a 20261111g o cartão não entra.
    const J = (jg && jg.atual) || null, JB = (jg && jg.anterior) || {};
    return `
      <p class="adm-agora"><span>Agora</span> <b>${esc(fmt(o.dau))}</b> visitantes hoje · <b>${esc(fmt(o.wau))}</b> em 7 dias · <b>${esc(fmt(o.mau))}</b> em 30 dias · <b>${esc(fmt(o.dau_users))}</b> logados hoje</p>
      <div class="adm-kpis-caixa"><div class="admin-stats adm-kpis adm-kpis-resumo">
        ${kpi("Visitantes", fmt(A.visitantes), A.visitantes, B.visitantes, sp("visitantes"))}
        ${kpi("Visitas", fmt(A.visitas), A.visitas, B.visitas, Object.assign(sp("visitas"), { nota: A.visitantes ? `${(A.visitas / A.visitantes).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} por visitante` : "" }))}
        ${kpi("Páginas vistas", fmt(A.pageviews), A.pageviews, B.pageviews, sp("pageviews"))}
        ${kpi("Visitantes novos", fmt(A.novos), A.novos, B.novos, { nota: `${pct(A.novos, A.visitantes)} dos visitantes` })}
        ${kpi("Logados", fmt(A.logados), A.logados, B.logados, sp("logados"))}
        ${kpi("Contas novas", fmt(A.contas), A.contas, B.contas, sp("contas"))}
        ${kpi("Ativações", fmt(A.ativacoes), A.ativacoes, B.ativacoes, Object.assign(sp("ativacoes"), { nota: `${pct(A.ativacoes, A.novos)} dos novos · 1ª carta da vida` }))}
        ${kpi("Cartas cadastradas", fmt(A.cartas), A.cartas, B.cartas, sp("cartas"))}
        ${J ? kpi("Interagiram", fmt(J.interagiram), J.interagiram, JB.interagiram, { nota: `${pct(J.interagiram, J.visitantes)} dos visitantes fizeram algo além de olhar` }) : ""}
        ${kpi("Cliques em loja", fmt(A.cliques_loja), A.cliques_loja, B.cliques_loja, sp("cliques_loja"))}
        ${kpi("Tempo por visita", dur(A.tempo_ms), A.tempo_ms, B.tempo_ms, { antes: `antes: ${dur(B.tempo_ms)}`, nota: "mediana, tempo com a aba à vista" })}
        ${kpi("Registros por mil páginas", fmtTaxa(porMil(A)), porMil(A), porMil(B), {
          serie: atual.map(porMil), fantasma: antes.map(porMil), ruim: true,
          antes: `antes: ${fmtTaxa(porMil(B))}`, nota: "Inclui externos e recuperações. Hoje é parcial."
        })}
      </div></div>
      ${linhaRobos(o)}
      ${section("Qualidade · últimos " + fmt(n) + " dias", `<div data-diagnostico aria-live="polite">${qualidade ? diagnosticoResumo(qualidade) : "Separando registros por origem e resultado…"}</div>`)}
      ${section("O que mudou", oQueMudou(pu, jg), `Contra os ${cmp}, cortados na mesma hora do dia (às 10h, hoje tem 10h de dado e o último dia de antes também). Só entra o que tem volume pra conclusão; a ordem é pelo tamanho da mudança, não pela porcentagem.`)}
      <section class="admin-section">
        <div class="adm-sec-head"><h2>${esc(met[1])} por dia</h2>
          <div class="adm-seg adm-seg-metrica" role="group" aria-label="Métrica do gráfico">${METRICAS.map(([k, l]) => `<button type="button" class="chip" data-metrica="${k}" aria-pressed="${met[0] === k}">${esc(l)}</button>`).join("")}</div>
          <label class="adm-metrica-sel"><span class="sr-only">Métrica do gráfico</span><select class="adm-select" data-metrica-sel>${METRICAS.map(([k, l]) => `<option value="${k}"${met[0] === k ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label></div>
        ${serieTempo(atual.map((x) => ({ day: x.day, v: x[met[0]] })), Object.assign(CW(), { fantasma: colAnt(met[0]), marcos, rotulo: `${met[1]} (${n} dias)`, aria: `${met[1]} por dia, com a média de 7 dias e o período anterior` }))}
        <p class="admin-note">Barras = o período; linha cheia = média dos últimos 7 dias (tira o vaivém de dia útil × fim de semana); tracejada = os ${esc(cmp)}, dia a dia. Os números nos círculos são os marcos (Técnico › Marcos), e campanha nova entra sozinha.</p>
      </section>
      ${secaoJogosResumo(jg, pu)}
      ${secaoMapa(geo, 8)}
      <div class="adm-grid-2">
        ${section("Plataforma (visitantes)", barrasMov(plats, platNome, platCor), "Navegador, app da web instalado e os apps das lojas. Detalhe em App e plataformas.")}
        ${section("Canal de entrada (visitas)", barrasMov(canais, (k) => CANAL[k] || k, () => "var(--accent)"), "De onde veio a 1ª página de cada visita.")}
      </div>
      ${section("Páginas mais vistas", barrasMov(paginas, (k) => pageName(k), (k) => areaCor(areaDe(k))), "A cor é a área do site (Páginas › Áreas do site).")}`;
  }
  // ── De onde vêm os visitantes (v4, admin_geo) ────────────────────────────
  const pedeGeo = (oque) => `<p class="adm-banner">${esc(oque)} precisa da migração <code>supabase/migrations/20261110a_admin_geo.sql</code> — aplique no SQL Editor. O país começa a ser gravado quando ela entra: não há histórico, o mapa enche a partir daí.</p>`;
  const comVisita = (geo) => ((geo && geo.paises) || []).filter((x) => x.visitantes > 0);
  // O anterior só vale de régua se o país já era gravado desde o começo dele.
  const geoCompara = (geo) => !!(geo && geo.cobertura && geo.cobertura.comparavel);
  // Sem cartão "Países" na grade do Resumo (tirado em 2026-11-12): era o 13º
  // cartão e sobrava sozinho numa linha, desalinhando a grade; e repetia o
  // que a seção do mapa logo abaixo já diz ("N países" + a % de cada um).
  // Aviso de cobertura: enquanto o período pega dias de antes da migração,
  // o mapa mostra só uma parte das visitas — e tem de dizer isso.
  function notaCobertura(geo) {
    const c = (geo && geo.cobertura) || {};
    if (!c.pageviews || c.com_pais >= 0.95 * c.pageviews) return "";
    return ` O país é gravado desde ${dataBR(c.desde)}: ${pct(c.com_pais, c.pageviews)} das páginas vistas deste período têm país, então os números daqui são uma parte do total.`;
  }
  // Mapa + ranking. `n` = quantos países na lista ao lado (o Resumo mostra os
  // 8 primeiros e manda pra Audiência; a Audiência mostra 12 e a tabela).
  function secaoMapa(geo, n) {
    const titulo = "De onde vêm os visitantes";
    if (geo === undefined) return section(titulo, pedeGeo("O mapa de onde vêm os visitantes"));
    if (!geo) return section(titulo, naoVeio("geo", "O mapa"));
    const ps = comVisita(geo);
    const mapa = (lista) => mapaMundo(lista.map((x) => ({ co: x.co, value: x.visitantes, hint: geoCompara(geo) ? `antes ${fmt(x.visitantes_ant)}` : "" })), MUNDO,
      { ponto: NARROW() ? 26 : 12, aria: "Mapa-múndi: visitantes por país" });
    if (!ps.length) {
      return section(titulo, `${mapa([])}<p class="adm-banner adm-banner-info">Nenhuma página vista deste período tem país ainda. O país começa a ser gravado quando a migração <code>20261110a</code> é aplicada, e o mapa enche a partir daí. Se ela já está no banco há mais de um dia, o cabeçalho do país não está chegando: veja Técnico › Medição › País do visitante.</p>`);
    }
    const tot = ps.reduce((t, x) => t + x.visitantes, 0), max = ps[0].visitantes;
    const cmp = geoCompara(geo);
    const linhas = ps.slice(0, n).map((x) => `<li><span class="adm-hbar-label"><span class="adm-co">${esc(x.co)}</span>${esc(nomePais(x.co))}<small>${esc(pct(x.visitantes, tot))} dos visitantes${cmp ? ` · antes: ${esc(fmt(x.visitantes_ant))}` : ""}</small></span><span class="adm-hbar-track"><span class="adm-hbar-fill" style="width:${((100 * x.visitantes) / max).toFixed(1)}%"></span></span><span class="adm-hbar-val">${esc(fmt(x.visitantes))}${cmp ? ` ${deltaChip(x.visitantes, x.visitantes_ant)}` : ""}</span></li>`).join("");
    const resto = ps.length - Math.min(n, ps.length);
    const mais = state.tab === "audiencia"
      ? (resto ? `<p class="admin-note">Mais ${esc(fmt(resto))} ${resto === 1 ? "país" : "países"} na tabela abaixo.</p>` : "")
      : `<div class="adm-actions"><button type="button" class="chip adm-mini" data-tab="audiencia">${resto ? `Ver os ${esc(fmt(ps.length))} países` : "Ver na Audiência"}</button></div>`;
    return `<section class="admin-section">
        <div class="adm-sec-head"><h2>${esc(titulo)}</h2><p class="adm-sec-sub">${esc(fmt(ps.length))} ${ps.length === 1 ? "país" : "países"} · ${esc(fmt(tot))} visitantes</p></div>
        <div class="adm-mapa-grade">${mapa(ps)}<div class="adm-mapa-lista"><ul class="adm-hbars adm-hbars-delta adm-hbars-pais">${linhas}</ul>${mais}</div></div>
        <p class="admin-note">Mais forte = mais visitantes; cada faixa de cor é ~3× a anterior, senão o Brasil apagaria o resto do mapa. O país vem da borda da rede (Cloudflare) na hora da visita — só a sigla é gravada, nunca o endereço IP — e o app das lojas não entra. Cada visitante conta em um país só: o das páginas dele no período.${esc(notaCobertura(geo))}</p>
      </section>`;
  }
  // Cor de país nas barras empilhadas: segue o PAÍS, não a posição no
  // ranking (se a Argentina passa Portugal, ninguém troca de cor). A sigla
  // escolhe a casa na paleta e, se a casa já tem dono entre os 5 do período,
  // pega a próxima livre — em ordem alfabética, pra dar sempre no mesmo.
  const CORES_PAIS = ["#2563eb", "#d97706", "#16a34a", "#db2777", "#7c3aed", "#0891b2"];
  function coresDePais(siglas) {
    const livre = CORES_PAIS.slice(), out = {};
    siglas.slice().sort().forEach((co) => {
      const quer = CORES_PAIS[(co.charCodeAt(0) * 7 + co.charCodeAt(1)) % CORES_PAIS.length];
      const i = livre.indexOf(quer) >= 0 ? livre.indexOf(quer) : 0;
      out[co] = livre.splice(i, 1)[0] || "#9aa3ae";
    });
    return out;
  }
  // Audiência: os países no tempo e a tabela inteira.
  function secoesPaises(geo) {
    const ps = comVisita(geo);
    if (!ps.length) return "";
    const cmp = geoCompara(geo);
    const tot = ps.reduce((t, x) => t + x.visitantes, 0);
    const topo = (geo.topo || []).filter((co) => ps.some((x) => x.co === co));
    const cores = coresDePais(topo);
    const porDia = {};
    (geo.serie || []).forEach((x) => { (porDia[x.day] = porDia[x.day] || {})[x.co] = x.visitantes; });
    const pilha = diasJanela(geo.days || state.days).map((d) => Object.assign({ day: d }, porDia[d] || {}));
    const series = topo.map((co) => ({ key: co, label: nomePais(co), color: cores[co] }));
    if ((geo.serie || []).some((x) => x.co === "(outros)")) series.push({ key: "(outros)", label: "Outros países", color: "#9aa3ae" });
    const linha = (x) => `<tr><td class="adm-pais"><span class="adm-co">${esc(x.co)}</span>${esc(nomePais(x.co))}</td><td class="num">${esc(fmt(x.visitantes))}${cmp ? ` ${deltaChip(x.visitantes, x.visitantes_ant)}` : ""}</td>${cmp ? `<td class="num"><small>${esc(fmt(x.visitantes_ant))}</small></td>` : ""}<td class="num">${esc(pct(x.visitantes, tot))}</td><td class="num">${esc(x.visitantes ? (x.pageviews / x.visitantes).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—")}</td><td class="num">${esc(taxaTxt(x.celular, x.pageviews))}</td><td class="num">${esc(fmt(x.logados))}</td><td class="num">${esc(taxaTxt(x.ativacoes, x.visitantes))}</td></tr>`;
    const todos = cmp ? geo.paises : ps;
    return `
      <section class="admin-section">
        <div class="adm-sec-head"><h2>Visitantes por dia, por país</h2>
          <div class="adm-seg" role="group" aria-label="Escala"><button type="button" class="chip" data-pct="0" aria-pressed="${!state.pct}">Número</button><button type="button" class="chip" data-pct="1" aria-pressed="${state.pct}">Participação %</button></div></div>
        ${barrasEmpilhadas(pilha, series, Object.assign(CW(), { pct: state.pct, aria: "Visitantes por dia, empilhados por país" }))}
        <p class="admin-note">Os 5 países com mais visitantes no período e a soma dos outros. Em "Participação %" cada dia soma 100%: é onde aparece um país ganhando espaço (um post que pegou lá fora, uma campanha em outro idioma) mesmo num dia fraco.</p>
      </section>
      ${section(`Todos os países (${fmt(todos.length)})`, paged("paises",
        [{ t: "País" }, { t: "Visitantes", num: true }].concat(cmp ? [{ t: "Antes", num: true }] : []).concat([{ t: "Do total", num: true }, { t: "Páginas por visitante", num: true }, { t: "No celular", num: true }, { t: "Logados", num: true }, { t: "Ativaram", num: true }]),
        todos.map(linha), 12),
        `Páginas por visitante diz se quem vem de lá fica (uma página só é quem bateu e saiu). Ativaram = puseram a 1ª carta na coleção no período, sobre os visitantes do país.${cmp ? " País com zero visitantes é quem aparecia no período anterior e sumiu." : " A variação contra o período anterior aparece quando ele inteiro já tiver país gravado."}`)}`;
  }
  // Técnico › Medição: o país está chegando?
  function secaoPais(geo) {
    if (geo === undefined) return section("País do visitante", pedeGeo("O país do visitante"));
    if (!geo) return "";
    const c = geo.cobertura || {};
    const nada = !c.com_pais;
    return section("País do visitante", `<div class="admin-stats">
        ${stat("Páginas com país", c.pageviews ? pct(c.com_pais, c.pageviews) : "—", `${fmt(c.com_pais)} de ${fmt(c.pageviews)} no período`)}
        ${stat("Visitantes com país", c.visitantes ? pct(c.visitantes_com_pais, c.visitantes) : "—", `${fmt(c.visitantes_com_pais)} de ${fmt(c.visitantes)}`)}
        ${stat("Gravado desde", c.desde ? dataBR(c.desde) : "—", c.desde ? "o 1º dia com país nesta janela" : "nenhum pageview com país ainda")}
      </div>${nada && c.pageviews ? `<p class="adm-banner">Nenhuma página do período chegou com país. Se a migração <code>20261110a</code> foi aplicada há mais de um dia, o cabeçalho <code>cf-ipcountry</code> não está chegando ao banco — a consulta de conferir está no cabeçalho do arquivo da migração.</p>` : ""}`,
      "O banco carimba o país no pageview a partir do cabeçalho que a borda do Cloudflare põe na requisição (só a sigla; o IP não é guardado). Fica sem país: o app das lojas, de propósito (a declaração de dados das lojas diz \"sem localização\"), quem vem pelo Tor e o que a borda não reconhece. Perto de 100% é o normal; a conta não inclui o app.");
  }

  // Frases do "O que mudou": os maiores movimentos de cada recorte, juntos.
  function oQueMudou(pu, jg) {
    const mv = pu.movimento || {};
    // v5: o jogo em que mais (ou menos) gente cadastrou carta. PESSOAS, não
    // cartas: uma planilha de 2 mil cartas de uma pessoa só passaria na
    // frente de tudo, porque a ordem aqui é pelo tamanho da mudança.
    const cadastros = ((jg && jg.jogos) || []).map((x) => ({ k: x.game, a: x.cadastraram, b: x.cadastraram_ant }));
    const RECORTES = [
      ["página", mv.paginas, pageName, "páginas vistas", 15],
      ["jogo", mv.jogos, gameName, "páginas vistas", 15],
      ["cadastros", cadastros, jogoNome, "pessoas cadastraram", 5],
      ["canal", mv.canais, (k) => CANAL[k] || k, "visitas", 5],
      ["origem", mv.origens, (k) => k, "visitas", 5],
      ["plataforma", mv.plataformas, platNome, "visitantes", 5]
    ];
    const itens = [];
    RECORTES.forEach(([tipo, lista, nome, unidade, min]) => {
      const m = movimentos(lista, { min, n: 3 });
      m.sobe.concat(m.desce).forEach((x) => itens.push(Object.assign({ tipo, nome: nome(x.k), unidade }, x)));
    });
    const sobe = itens.filter((i) => i.d > 0).sort((p, q) => q.d - p.d).slice(0, 4);
    const desce = itens.filter((i) => i.d < 0).sort((p, q) => p.d - q.d).slice(0, 4);
    if (!sobe.length && !desce.length) return `<p class="admin-empty">Nada mudou o bastante pra virar notícia — com pouco tráfego, o recorte pequeno não entra.</p>`;
    const li = (x) => `<li class="adm-mov ${x.d > 0 ? "adm-mov-sobe" : "adm-mov-desce"}"><span class="adm-mov-ico">${x.d > 0 ? ICON.sobe : ICON.desce}</span><span class="adm-mov-txt"><b>${esc(x.nome)}</b> <small>${esc(x.tipo)}</small></span><span class="adm-mov-num">${esc(fmt(x.a))} <small>${esc(x.unidade)} · antes ${esc(fmt(x.b))}</small></span>${deltaChip(x.a, x.b)}</li>`;
    return `<div class="adm-grid-2 adm-mov-cols"><div><h3 class="adm-mov-h">Subiu</h3>${sobe.length ? `<ul class="adm-movs">${sobe.map(li).join("")}</ul>` : `<p class="admin-empty">Nada subiu com volume.</p>`}</div><div><h3 class="adm-mov-h">Caiu</h3>${desce.length ? `<ul class="adm-movs">${desce.map(li).join("")}</ul>` : `<p class="admin-empty">Nada caiu com volume.</p>`}</div></div>`;
  }

  // ══ v5 (2026-11-11): Conteúdo › Jogos ═════════════════════════════════════
  // O pedido: "quais jogos estão sendo mais acessados, mais interações, mais
  // adições nas coleções". A admin_jogos (20261111g) lê por jogo o que já
  // chegava — todo evento leva o jogo da página aberta: quem olhou, quem fez
  // alguma coisa e quantas cartas entraram, no período e no anterior. A aba
  // Coleções (a antiga Conteúdo) segue sendo o ESTOQUE do que está guardado;
  // esta é o MOVIMENTO.
  const pedeJogos = (oque) => `<p class="adm-banner">${esc(oque)} precisa da migração <code>supabase/migrations/20261111g_admin_jogos.sql</code> — aplique no SQL Editor. Nada se perde enquanto isso: ela lê os eventos que já chegam, e o histórico aparece inteiro quando ela entrar.</p>`;
  // "hub" é o evento numa página sem jogo (início, a coleção com todos os
  // jogos): não é um jogo, então ganha nome e cor neutros.
  const JOGO_NEUTRO = { hub: ["Sem jogo (hub)", "#64748b"], "(outros)": ["Outros jogos", "#9aa3ae"] };
  const jogoNome = (g) => (JOGO_NEUTRO[g] ? JOGO_NEUTRO[g][0] : gameName(g));
  const jogoCor = (g) => (JOGO_NEUTRO[g] ? JOGO_NEUTRO[g][1] : gameColor(g));
  const jogoChip = (g) => `<span class="adm-game" style="--g:${esc(jogoCor(g))}">${esc(jogoNome(g))}</span>`;
  // ── LINHAS de um jogo (2026-11-12, migração 20261112b) ──────────────────
  // O `naruto` junta o Card Game 2002~2006 (o principal), o Data Carddass, o
  // CCG e o Shippuden; o `onepiece`, o jogo de hoje, o Carddass e o Card Game
  // 2002. Desde o deploy desta mudança cada evento numa página /games/<url>
  // leva a linha dela (props.ln; "" = o principal), e a admin_jogos devolve
  // o recorte em `linhas`. O que chega sem linha (antes do deploy, JS velho
  // em cache, scanner e outras telas do jogo) vem como "?".
  // Os nomes são os da página de cada linha (o `nome` do
  // functions/_lib/jogos.js: o tile do hub e o título de /games/<url>);
  // tests/admin-jogos-linhas.test.mjs trava as duas listas iguais.
  const NOME_LINHA = {
    naruto: { "": "Naruto Card Game", "nrt-dc": "Naruto Data Carddass", "nrt-ccg": "Naruto Collectible Card Game", "nrt-scg": "Naruto Shippuden Card Game" },
    onepiece: { "": "One Piece Card Game", opcd: "One Piece Carddass Hyper Battle", op2002: "One Piece Card Game (2002)" }
  };
  // Chave PRÓPRIA (o ln vem do cliente: "constructor" acharia a função do
  // protótipo). Linha nova que ainda não entrou aqui cai no rótulo do
  // GAME_LINES do shared.js, e só depois na chave crua.
  const proprio = (o, k) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
  const linhaNome = (g, l) => (l === "?" ? "Sem linha registrada"
    : proprio(NOME_LINHA[g], l) || (proprio(proprio(shared.GAME_LINES, g), l) || {}).label || `Linha ${l || "principal"}`);
  // "2026-11-12 18:40" (Brasília, do banco) → "12/11/2026 às 18:40".
  const desdeTxt = (s) => { const [dia, hora] = String(s || "").split(" "); return dia ? `${dataBR(dia)}${hora ? ` às ${hora}` : ""}` : "—"; };
  // As linhas de cada jogo, na ordem do banco (mais visitantes primeiro), com
  // a "sem linha" sempre no fim: é o resto, não uma linha.
  function linhasPorJogo(jg) {
    const m = {};
    ((jg && jg.linhas) || []).forEach((x) => (m[x.game] = m[x.game] || []).push(x));
    Object.keys(m).forEach((g) => m[g].sort((p, q) => (p.linha === "?") - (q.linha === "?")));
    return m;
  }
  const pedeLinhas = `<p class="adm-banner adm-linhas-aviso">As linhas de cada jogo (no Naruto: Card Game 2002~2006, Data Carddass, CCG e Shippuden; no One Piece: Carddass e Card Game 2002) precisam da migração <code>supabase/migrations/20261112b_admin_jogos_linhas.sql</code> — aplique no SQL Editor. O site já grava a linha da página desde o deploy desta mudança; aplicada a migração, aparece tudo desde então. Antes disso não há como separar: o evento só guardava o jogo.</p>`;
  const VIAS = [["ui", "Manual"], ["scan", "Scanner"], ["csv", "Planilha"], ["lista", "Lista"]];
  const escalaPct = () => `<div class="adm-seg" role="group" aria-label="Escala"><button type="button" class="chip" data-pct="0" aria-pressed="${!state.pct}">Número</button><button type="button" class="chip" data-pct="1" aria-pressed="${state.pct}">Participação %</button></div>`;
  // Série [{day, game, n}] → barras empilhadas, com os dias sem dado no eixo.
  function pilhaJogos(serie, topo, dias) {
    const porDia = {};
    (serie || []).forEach((x) => { (porDia[x.day] = porDia[x.day] || {})[x.game] = x.n; });
    const linhas = diasJanela(dias).map((d) => Object.assign({ day: d }, porDia[d] || {}));
    const series = (topo || []).map((g) => ({ key: g, label: jogoNome(g), color: jogoCor(g) }));
    if ((serie || []).some((x) => x.game === "(outros)")) series.push({ key: "(outros)", label: jogoNome("(outros)"), color: jogoCor("(outros)") });
    return { linhas, series };
  }
  function tabJogos(jg) {
    const n = jg.days || state.days;
    const A = jg.atual || {}, B = jg.anterior || {};
    const todos = jg.jogos || [];
    const reais = todos.filter((x) => x.game !== "hub");
    const porVis = reais.filter((x) => x.visitantes > 0).slice().sort((p, q) => q.visitantes - p.visitantes);
    const porCartas = reais.filter((x) => x.cartas > 0).slice().sort((p, q) => q.cartas - p.cartas);
    const antes = reais.filter((x) => x.visitantes_ant > 0).length;
    const alta = movimentos(reais.map((x) => ({ k: x.game, a: x.visitantes, b: x.visitantes_ant })), { min: 10, n: 1 }).sobe[0];
    const tv = porVis[0], tc = porCartas[0];
    // Linhas do jogo logo abaixo dele, como sub-linhas da tabela (20261112b).
    // Vão na MESMA entrada da paginação que o jogo, pra não ficarem numa
    // página e o jogo na outra. A régua contra o período anterior só aparece
    // quando o anterior inteiro já tinha linha (linhas_comparavel); antes
    // disso o "antes" seria zero e tudo sairia "novo". Cartas abertas são
    // contador por jogo (card_views_daily): sem recorte por linha.
    const temLinhas = Array.isArray(jg.linhas);
    const sub = linhasPorJogo(jg);
    const cmpL = !!jg.linhas_comparavel;
    const dL = (a, b) => (cmpL ? ` ${deltaChip(a, b)}` : "");
    const subLinha = (g, l, fim) => `<tr class="adm-sub${l.linha === "?" ? " adm-sub-resto" : ""}${fim ? " adm-sub-fim" : ""}"><td><span class="adm-sub-nome">${esc(linhaNome(g, l.linha))}</span></td>
      <td class="num">${esc(fmt(l.visitantes))}${dL(l.visitantes, l.visitantes_ant)}</td>
      <td class="num">${esc(fmt(l.pageviews))}</td>
      <td class="num">—</td>
      <td class="num">${esc(fmt(l.cartas))}${dL(l.cartas, l.cartas_ant)}</td>
      <td class="num">${esc(fmt(l.cadastraram))}</td>
      <td class="num">${esc(taxaTxt(l.interagiram, l.visitantes))} <small>${esc(fmt(l.interagiram))}</small></td>
      <td class="num">${esc(fmt(l.cliques_loja))}</td>
      <td class="num">${esc(l.tempo_ms == null ? "—" : dur(l.tempo_ms))}</td></tr>`;
    const linha = (x) => `<tr${sub[x.game] ? ' class="adm-com-sub"' : ""}><td>${jogoChip(x.game)}</td>
      <td class="num">${esc(fmt(x.visitantes))} ${deltaChip(x.visitantes, x.visitantes_ant)}</td>
      <td class="num">${esc(fmt(x.pageviews))}</td>
      <td class="num">${esc(fmt(x.abertas))} ${deltaChip(x.abertas, x.abertas_ant)}</td>
      <td class="num">${esc(fmt(x.cartas))} ${deltaChip(x.cartas, x.cartas_ant)}</td>
      <td class="num">${esc(fmt(x.cadastraram))}</td>
      <td class="num">${esc(taxaTxt(x.interagiram, x.visitantes))} <small>${esc(fmt(x.interagiram))}</small></td>
      <td class="num">${esc(fmt(x.cliques_loja))}</td>
      <td class="num">${esc(x.tempo_ms == null ? "—" : dur(x.tempo_ms))}</td></tr>${(sub[x.game] || []).map((l, i, ls) => subLinha(x.game, l, i === ls.length - 1)).join("")}`;
    // O aviso curto vai EM CIMA da tabela (é o que muda a leitura dos números
    // do Naruto e do One Piece); o detalhe, na nota de baixo.
    const avisoLinhas = !temLinhas ? pedeLinhas
      : `<p class="adm-banner adm-banner-info adm-linhas-aviso">${jg.linhas.length
        ? `Naruto e One Piece abrem por linha (as sub-linhas) desde <strong>${esc(desdeTxt(jg.linhas_desde))}</strong>. Não há histórico de antes: o evento só guardava o jogo.`
        : "Naruto e One Piece passam a abrir por linha (Card Game 2002~2006, Data Carddass, CCG…) com o deploy desta mudança: ainda não chegou nenhum evento com linha no período. Não há histórico de antes — o evento só guardava o jogo."}</p>`;
    const notaLinhas = temLinhas && jg.linhas.length
      ? ` Linhas: cada uma conta a página /games/<linha> que a pessoa abriu. "Sem linha registrada" é o resto do jogo — o que veio antes da gravação, de quem ainda roda a versão antiga do site em cache, e as telas do jogo que não são de linha nenhuma (scanner, lançamentos). As linhas não somam o jogo: quem viu duas conta nas duas.${cmpL ? "" : " A comparação com o período anterior aparece quando ele inteiro já tiver linha."}`
      : "";
    // Por onde as cartas entraram, por jogo (só o período atual).
    const vias = {};
    (jg.vias || []).forEach((v) => {
      const o = vias[v.game] || (vias[v.game] = { game: v.game, tot: 0 });
      o[v.via] = (o[v.via] || 0) + (Number(v.cartas) || 0);
      o.tot += Number(v.cartas) || 0;
    });
    const viasLista = Object.keys(vias).map((k) => vias[k]).filter((o) => o.tot > 0).sort((p, q) => q.tot - p.tot);
    const ACOES = [["scans", "Scanner aberto"], ["decks", "Decks criados"], ["importacoes", "Importações"], ["links", "Links criados"], ["ativacoes", "Ativações"]];
    const somaAcoes = (x) => ACOES.reduce((s, [k]) => s + (Number(x[k]) || 0), 0);
    const acoes = todos.filter((x) => somaAcoes(x) > 0).slice().sort((p, q) => somaAcoes(q) - somaAcoes(p));
    const pv = pilhaJogos(jg.serie_visitantes, jg.topo_visitantes, n);
    const pc = pilhaJogos(jg.serie_cartas, jg.topo_cartas, n);
    return `
      <div class="admin-stats adm-kpis">
        ${cartao("Mais acessado", tv ? jogoNome(tv.game) : "—", tv ? `${pct(tv.visitantes, A.visitantes)} dos visitantes · ${fmt(tv.visitantes)}` : "nenhuma visita no período", true)}
        ${cartao("Mais cadastrado", tc ? jogoNome(tc.game) : "—", tc ? `${fmt(tc.cartas)} cartas · ${pct(tc.cartas, A.cartas)} do total` : "nenhuma carta no período", true)}
        ${cartao("Em alta", alta ? jogoNome(alta.k) : "—", alta ? `${fmt(alta.a)} visitantes · antes ${fmt(alta.b)}` : "nenhum jogo cresceu com volume", true)}
        ${kpi("Jogos com visita", fmt(porVis.length), porVis.length, antes, { nota: "1 visitante ou mais no período" })}
        ${kpi("Cartas cadastradas", fmt(A.cartas), A.cartas, B.cartas, { nota: `${fmt(A.cadastraram)} pessoas cadastraram` })}
        ${kpi("Interagiram", fmt(A.interagiram), A.interagiram, B.interagiram, { nota: `${pct(A.interagiram, A.visitantes)} dos visitantes fizeram algo além de olhar` })}
      </div>
      <p class="admin-note">Aqui é o MOVIMENTO do período, contra os ${esc(String(n))} dias anteriores (cortados na mesma hora do dia). O que já está guardado nas coleções, desde sempre, fica em <button type="button" class="chip adm-mini" data-tab="conteudo">Coleções</button></p>
      ${section("Por jogo", avisoLinhas + paged("jogos", [{ t: "Jogo" }, { t: "Visitantes", num: true }, { t: "Páginas vistas", num: true }, { t: "Cartas abertas", num: true }, { t: "Cartas cadastradas", num: true }, { t: "Cadastraram", num: true }, { t: "Interagiram", num: true }, { t: "Cliques em loja", num: true }, { t: "Tempo por visitante", num: true }],
        todos.map(linha), 12),
        "O jogo de cada número é o da página em que a pessoa estava (o clique em loja leva o da carta). \"Sem jogo (hub)\" são as páginas gerais: o início e a coleção com todos os jogos. Visitantes = navegadores que abriram páginas do jogo; quem viu dois jogos conta nos dois. Cartas abertas = o contador por dia (dias inteiros; conta também quem desligou a medição). Cartas cadastradas = cartas NOVAS na coleção (a 2ª cópia não conta). Interagiram = % dos visitantes do jogo que cadastraram carta, abriram o scanner, clicaram em loja, montaram deck, importaram, exportaram ou criaram link. Tempo = mediana, entre os visitantes, do tempo com a aba à vista nas páginas do jogo." + notaLinhas)}
      <section class="admin-section">
        <div class="adm-sec-head"><h2>Visitantes por dia, por jogo</h2>${escalaPct()}</div>
        ${barrasEmpilhadas(pv.linhas, pv.series, Object.assign(CW(), { pct: state.pct, aria: "Visitantes por dia, empilhados por jogo" }))}
        <p class="admin-note">Os 6 jogos com mais visitantes no período e a soma dos outros. Em "Participação %" cada dia soma 100%: é onde aparece um jogo ganhando espaço (um lançamento, uma campanha) mesmo num dia fraco.</p>
      </section>
      <section class="admin-section">
        <div class="adm-sec-head"><h2>Cartas cadastradas por dia, por jogo</h2>${escalaPct()}</div>
        ${barrasEmpilhadas(pc.linhas, pc.series, Object.assign(CW(), { pct: state.pct, aria: "Cartas cadastradas por dia, empilhadas por jogo" }))}
        <p class="admin-note">Os 6 jogos com mais cartas cadastradas no período e a soma dos outros. Um pico de um dia só costuma ser uma pessoa importando a coleção por planilha — o quadro de baixo mostra o caminho.</p>
      </section>
      <div class="adm-grid-2">
        ${section("Por onde as cartas entram", table([{ t: "Jogo" }].concat(VIAS.map(([, l]) => ({ t: l, num: true }))),
          viasLista.map((o) => `<tr><td>${jogoChip(o.game)}</td>${VIAS.map(([k]) => `<td class="num">${o[k] ? `${esc(fmt(o[k]))} <small>${esc(pct(o[k], o.tot))}</small>` : "—"}</td>`).join("")}</tr>`)),
          "Manual = o + do catálogo, da carta e do set; Scanner = a câmera; Planilha = importação de CSV; Lista = a partir de uma lista.")}
        ${section("Ações por jogo", table([{ t: "Jogo" }].concat(ACOES.map(([, l]) => ({ t: l, num: true }))),
          acoes.map((x) => `<tr><td>${jogoChip(x.game)}</td>${ACOES.map(([k]) => `<td class="num">${x[k] ? esc(fmt(x[k])) : "—"}</td>`).join("")}</tr>`)),
          "Contagem de vezes no período. Ativação = a 1ª carta da vida daquele navegador.")}
      </div>`;
  }
  // ══ v7 (2026-12-25): Conteúdo › Preços ════════════════════════════════════
  // O pedido: "ter pelo menos um status de quando os preços foram atualizados,
  // moderno separado de vintage, e escolher o que coletar de novo por quantas
  // pessoas usam × o mais desatualizado". As datas vêm do status-precos.json
  // (scripts/status-precos.mjs, o mesmo registro do docs/PRECOS.md); as
  // visitas, da admin_jogos, no período escolhido em cima.
  const diaLocal = (iso) => new Date(iso + "T00:00:00").getTime();
  function diasDesde(iso) {
    if (!iso) return null;
    const h = new Date();
    return Math.max(0, Math.round((new Date(h.getFullYear(), h.getMonth(), h.getDate()).getTime() - diaLocal(iso)) / 864e5));
  }
  const haDias = (iso) => { const n = diasDesde(iso); return n == null ? "nunca" : n === 0 ? "hoje" : n === 1 ? "ontem" : `há ${fmt(n)} dias`; };
  // Moderno: num jogo vivo algum preço muda todo dia (o maior intervalo medido
  // com o build rodando foi de 4 dias, no menor deles). Até 3 dias é normal.
  const PRECO_OK = 3, PRECO_PARADO = 7;
  // Vintage: coleta com mais de 90 dias pede outra; carta procurada há menos
  // que isso e sem venda não volta pra fila (procurar de novo não ajuda).
  const COLETA_VALE = 90;
  // Idade da última venda de cada preço, do mais fresco ao que já passou de um
  // ano (a régua não aceita, mas o preço antigo fica até a próxima coleta).
  const IDADES = [[30, "até 1 mês"], [90, "de 1 a 3 meses"], [180, "de 3 a 6 meses"], [365, "de 6 a 12 meses"], [Infinity, "de mais de 1 ano"]];
  // Visitantes da entrada: o jogo com linhas (Naruto, One Piece) usa o recorte
  // da linha; o resto, o do jogo. null = a consulta não veio.
  function visitasDe(jg, game, linha) {
    if (!jg) return null;
    const doJogo = proprio(NOME_LINHA, game)
      ? (jg.linhas || []).find((l) => l.game === game && l.linha === (linha || ""))
      : (jg.jogos || []).find((x) => x.game === game);
    return doJogo ? Number(doJogo.visitantes) || 0 : 0;
  }
  const somaDe = (o, quais) => Object.keys(o || {}).reduce((s, k) => s + (quais(k) ? o[k] : 0), 0);
  // Quantas cartas pedem coleta: as que ninguém procurou nos últimos 90 dias.
  const aProcurar = (v) => (v.build ? 0 : Math.max(0, v.cartas - somaDe(v.procuradas, (d) => diasDesde(d) <= COLETA_VALE)));
  function barraIdade(v) {
    if (v.build) return `<small>preço diário do TCGplayer</small>`;
    if (!v.comPreco) return `<small>sem preço</small>`;
    let de = -1;
    const partes = IDADES.map(([ate, nome], i) => {
      const min = de; de = ate;
      return { i, nome, n: somaDe(v.vendas, (d) => { const x = diasDesde(d); return x > min && x <= ate; }) };
    }).filter((p) => p.n);
    const lido = partes.map((p) => `${fmt(p.n)} ${p.nome}`).join(" · ");
    return `<span class="adm-idade" role="img" aria-label="${esc(`Última venda: ${lido}`)}" title="${esc(lido)}">${partes.map((p) => `<i class="adm-idade-${p.i}" style="flex-grow:${p.n}"></i>`).join("")}</span><small>${esc(lido)}</small>`;
  }
  const precoLinha = (nome, v, extra) => `<td><b>${esc(nome)}</b>${extra || ""}</td><td class="num">${v.vis == null ? "—" : esc(fmt(v.vis))}</td><td class="num adm-com-preco">${esc(pct(v.comPreco, v.cartas))}<br><small>${esc(fmt(v.comPreco))} de ${esc(fmt(v.cartas))}</small></td>`;
  function situacao(m) {
    if (!m.comPreco) return { ordem: 3, html: `<small>sem fonte de preço</small>` };
    const p = diasDesde(m.preco);
    if (p != null && p <= PRECO_OK) return { ordem: 2, html: `<span class="adm-ok">Em dia</span>` };
    const build = diasDesde(m.build) > PRECO_OK;
    return { ordem: p == null || p >= PRECO_PARADO ? 0 : 1, atrasado: true, build,
      html: `<span class="adm-bad">${p == null || p >= PRECO_PARADO ? "Parado" : "Atrasado"}</span> <small>${build ? "o build não termina" : "a fonte não respondeu"}</small>` };
  }
  function tabPrecos(pr, jg) {
    const modernos = Object.values(pr.modernos || {}).map((m) => Object.assign({}, m, { vis: visitasDe(jg, m.game, ""), sit: situacao(m) }))
      .sort((a, b) => a.sit.ordem - b.sit.ordem || (b.vis || 0) - (a.vis || 0));
    const vintage = Object.values(pr.vintage || {}).map((v) => {
      const falta = aProcurar(v), vis = visitasDe(jg, v.game, v.linha);
      // Sem as visitas, a fila sai só pelo que falta procurar.
      return Object.assign({}, v, { vis, falta, peso: (vis == null ? 1 : vis) * (v.cartas ? falta / v.cartas : 0) });
    }).sort((a, b) => b.peso - a.peso || (b.vis || 0) - (a.vis || 0) || b.falta - a.falta);
    const comFonte = modernos.filter((m) => m.comPreco), atrasados = comFonte.filter((m) => m.sit.atrasado);
    const soma = (l, k) => l.reduce((s, x) => s + (Number(x[k]) || 0), 0);
    const porVenda = vintage.filter((v) => !v.build);
    const frescos = porVenda.reduce((s, v) => s + somaDe(v.vendas, (d) => diasDesde(d) <= 180), 0), comVenda = soma(porVenda, "comPreco");
    const prox = vintage.find((v) => v.peso > 0);
    const nomes = (l) => l.map((m) => m.nome).join(", ");
    const semBuild = atrasados.filter((m) => m.sit.build), semFonte = atrasados.filter((m) => !m.sit.build);
    const aviso = (semBuild.length ? `<p class="adm-banner"><strong>O build completo não termina ${esc(haDias(semBuild[0].build))}.</strong> Os preços de ${esc(semBuild.length === comFonte.length ? "todos os jogos modernos" : nomes(semBuild))} são daquele dia. O motivo está no Actions do GitHub, em Deploy.</p>` : "")
      + (semFonte.length ? `<p class="adm-banner"><strong>Preço parado em ${semFonte.length === 1 ? "1 jogo" : `${esc(fmt(semFonte.length))} jogos`}:</strong> ${esc(semFonte.map((m) => `${m.nome} (${haDias(m.preco)})`).join(", "))}. O build roda, mas a fonte não traz preço novo.</p>` : "");
    const sets = (v) => (v.sets && v.sets.length && !v.build ? `<details class="adm-sets-preco"><summary>${esc(fmt(v.sets.length))} ${v.sets.length === 1 ? "set" : "sets"}</summary><ul>${v.sets.slice().sort((a, b) => a[3] / a[2] - b[3] / b[2]).map(([, nome, n, com, dia]) => `<li><span>${esc(nome)}</span><small>${esc(fmt(com))} de ${esc(fmt(n))} · ${dia ? `procurado ${esc(haDias(dia))}` : "nunca procurado"}</small></li>`).join("")}</ul></details>` : "");
    const ultima = (v) => { const d = Object.keys(v.procuradas || {}); return v.build ? v.preco : d[d.length - 1]; };
    return `${aviso}
      <div class="admin-stats adm-kpis">
        ${cartao("Modernos em dia", `${fmt(comFonte.length - atrasados.length)} de ${fmt(comFonte.length)}`, `preço novo nos últimos ${PRECO_OK} dias`)}
        ${cartao("Vintage com preço", pct(soma(vintage, "comPreco"), soma(vintage, "cartas")), `${fmt(soma(vintage, "comPreco"))} de ${fmt(soma(vintage, "cartas"))} cartas`)}
        ${cartao("Venda de até 6 meses", pct(frescos, comVenda), `dos ${fmt(comVenda)} preços vintage por vendas`)}
        ${cartao("Próximo a coletar", prox ? prox.nome : "Nenhum", prox ? `${prox.vis == null ? "" : `${fmt(prox.vis)} visitantes · `}${fmt(prox.falta)} cartas a procurar` : "tudo procurado nos últimos 90 dias", true)}
      </div>
      ${section("Vintage", paged("precosVintage", [{ t: "Jogo" }, { t: "Visitantes", num: true }, { t: "Com preço", num: true }, { t: "Idade da última venda" }, { t: "Atualizado" }, { t: "A procurar", num: true }],
        vintage.map((v) => `<tr>${precoLinha(v.nome, v, sets(v))}<td>${barraIdade(v)}</td><td>${esc(haDias(ultima(v)))}${ultima(v) ? ` <small>${esc(dataBR(ultima(v)))}</small>` : ""}</td><td class="num">${v.falta ? esc(fmt(v.falta)) : "—"}</td></tr>`), 12),
        `Na ordem de coleta: visitantes do período × parte das cartas a procurar. "A procurar" = as que ninguém procurou nos últimos ${COLETA_VALE} dias; carta procurada e sem venda fica fora da fila até lá. O preço é o da última venda, em média com as de até 30 dias antes dela, e nenhuma venda de mais de um ano entra. A regra inteira e o passo a passo estão em docs/PRECOS.md.`)}
      ${section("Modernos", paged("precosModernos", [{ t: "Jogo" }, { t: "Visitantes", num: true }, { t: "Com preço", num: true }, { t: "Preço mudou" }, { t: "Último build" }, { t: "Situação" }],
        modernos.map((m) => `<tr>${precoLinha(m.nome, m)}<td>${m.preco ? `${esc(haDias(m.preco))} <small>${m.mudaram ? `${esc(fmt(m.mudaram))} cartas` : esc(dataBR(m.preco))}</small>` : "—"}</td><td>${m.build ? esc(haDias(m.build)) : "—"}</td><td>${m.sit.html}</td></tr>`), 30),
        "O preço vem de API no build completo, uma vez por dia. \"Preço mudou\" é o último dia em que alguma carta do jogo mudou de preço, e num jogo vivo isso é todo dia: parado com o build andando é a fonte que caiu; parado junto com o build é o build que não termina.")}`;
  }
  // ══ v6 (2026-11-21): Conteúdo › Blog ══════════════════════════════════════
  // O pedido: "quantas pessoas abriram cada post, de onde vieram e que tipo
  // de post tem mais acesso — o dado pra decidir o que escrever". O painel não
  // sabia: o `path` de /blog (a lista) e de /blog/<post> é o mesmo "blog".
  // Desde o deploy desta mudança todo evento numa página de post leva o post
  // em props.bp (mandaEvento, src/shared.js), e a admin_blog (20261121a)
  // cruza isso com a tabela de posts: leitores e leituras por post, o canal
  // da VISITA em que foi lido, o tempo com a aba à vista, o que a pessoa fez
  // depois, e o mesmo por tipo (categoria, jogo, assunto). Sem histórico:
  // antes do deploy o evento não guardou o post.
  const pedeBlog = (oque) => `<p class="adm-banner">${esc(oque)} precisa da migração <code>supabase/migrations/20261121a_admin_blog.sql</code> — aplique no SQL Editor. Nada se perde enquanto isso: o site já grava o post de cada leitura desde o deploy desta mudança, e aparece tudo desde então quando ela entrar.</p>`;
  // Nome das categorias: o pt do CATEGORIAS do src/blog-render.js, que o
  // /admin não carrega. tests/admin-blog.test.mjs trava as duas listas iguais.
  const BLOG_CAT = { guias: "Guias", mercado: "Mercado & Preços", lancamentos: "Lançamentos", historia: "História & Vintage", noticias: "Notícias" };
  const catNome = (k) => proprio(BLOG_CAT, k) || k;
  // "(geral)" é o post sem jogo: não é um jogo, então nome e cor neutros.
  const blogJogoNome = (g) => (g === "(geral)" ? "Geral (sem jogo)" : gameName(g));
  const blogJogoChip = (g) => `<span class="adm-game" style="--g:${esc(g === "(geral)" ? "#64748b" : gameColor(g))}">${esc(blogJogoNome(g))}</span>`;
  const media = (a, b) => (b ? (a / b).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—");
  function tabBlog(bl) {
    const n = bl.days || state.days;
    const A = bl.atual || {}, B = bl.anterior || {};
    const posts = bl.posts || [];
    if (!posts.length) return `<p class="admin-empty">Nenhum post publicado ainda. Quando o primeiro sair, ele aparece aqui com as leituras.</p>`;
    // A régua contra o período anterior só aparece quando ele inteiro já
    // tinha o post gravado (comparavel); antes disso o "antes" seria zero e
    // tudo sairia "novo".
    const cmp = !!bl.comparavel;
    const dL = (a, b) => (cmp ? ` ${deltaChip(a, b)}` : "");
    const num = (rot, val, a, b, nota) => (cmp ? kpi(rot, val, a, b, { nota }) : cartao(rot, val, nota));
    const topo = posts.filter((p) => p.leitores > 0)[0];
    // O tipo que mais rende é o de mais leituras POR POST publicado: a
    // categoria com dez posts soma mais leitura que a com dois sem render mais.
    const porPost = (x) => (x.posts ? x.leituras / x.posts : 0);
    const rende = (bl.categorias || []).filter((c) => c.leituras > 0).slice().sort((p, q) => porPost(q) - porPost(p))[0];
    // De onde veio a visita de quem leu cada post. Mapa sem protótipo: a
    // chave é o endereço do post, e "constructor" é um endereço válido.
    const canaisDe = Object.create(null), origensDe = Object.create(null);
    (bl.post_canal || []).forEach((x) => (canaisDe[x.slug] = canaisDe[x.slug] || []).push(x));
    (bl.post_origem || []).forEach((x) => (origensDe[x.slug] = origensDe[x.slug] || []).push(x));
    const deOnde = (p) => {
      const cs = (canaisDe[p.slug] || []).slice().sort((x, y) => y.n - x.n);
      if (!cs.length) return "—";
      const tot = cs.reduce((s, x) => s + x.n, 0);
      const os = (origensDe[p.slug] || []).filter((o) => o.origem !== "(direto)").slice(0, 2);
      return `${cs.slice(0, 2).map((x) => `${esc(CANAL[x.canal] || x.canal)} <small>${esc(pct(x.n, tot))}</small>`).join("<br>")}${os.length ? `<br><small class="adm-mono">${os.map((o) => esc(o.origem)).join(", ")}</small>` : ""}`;
    };
    const linha = (p) => `<tr><td class="adm-post"><a href="/blog/${esc(encodeURIComponent(p.slug))}">${esc(p.title || p.slug)}</a><br><small>${esc(catNome(p.category))} · ${esc(blogJogoNome(p.jogo))} · ${esc(dataBR(p.publicado))}</small></td>
      <td class="num">${esc(fmt(p.leitores))}${dL(p.leitores, p.leitores_ant)}</td>
      <td class="num">${esc(fmt(p.leituras))}</td>
      <td class="num adm-tempo">${esc(p.tempo_ms == null ? "—" : dur(p.tempo_ms))}<br><small>de ~${esc(fmt(p.reading_min))} min</small></td>
      <td class="num">${esc(taxaTxt(p.entradas, p.leituras))} <small>${esc(fmt(p.entradas))}</small></td>
      <td class="num">${esc(taxaTxt(p.seguiram, p.leitores))} <small>${esc(fmt(p.seguiram))}</small></td>
      <td class="num">${p.cartas || p.lojas ? `${esc(fmt(p.cartas))} <small>cartas</small><br>${esc(fmt(p.lojas))} <small>lojas</small>` : "—"}</td>
      <td class="num">${p.cadastros ? esc(fmt(p.cadastros)) : "—"}</td>
      <td>${deOnde(p)}</td></tr>`;
    const tipo = (rotulo, lista, chip) => table([{ t: rotulo }, { t: "Posts", num: true }, { t: "Leitores", num: true }, { t: "Leituras", num: true }, { t: "Leituras por post", num: true }, { t: "Seguiram pro site", num: true }],
      (lista || []).map((x) => `<tr><td>${chip(x.k)}</td><td class="num">${esc(fmt(x.posts))}</td><td class="num">${esc(fmt(x.leitores))}${dL(x.leitores, x.leitores_ant)}</td><td class="num">${esc(fmt(x.leituras))}</td><td class="num">${esc(media(x.leituras, x.posts))}</td><td class="num">${esc(taxaTxt(x.seguiram, x.leitores))}</td></tr>`));
    // A série só traz os dias com leitura; os outros entram zerados no eixo.
    const porDia = Object.create(null);
    (bl.serie || []).forEach((x) => { porDia[x.day] = x; });
    const dias = diasJanela(n).map((d) => ({ day: d, leitores: (porDia[d] || {}).leitores || 0, leituras: (porDia[d] || {}).leituras || 0 }));
    const L = bl.lista || {};
    const semDado = `Ainda não chegou nenhuma leitura com o post gravado neste período. O site grava o post de cada leitura a partir do deploy desta mudança (quem ainda roda a versão antiga em cache leva uns dias pra trocar). Não há histórico de antes — o evento só dizia "blog". Os posts publicados já estão na lista, zerados.`;
    const aviso = !bl.desde ? `<p class="adm-banner adm-banner-info">${esc(semDado)}</p>`
      : cmp ? ""
        : `<p class="adm-banner adm-banner-info">O post de cada leitura é gravado desde <strong>${esc(desdeTxt(bl.desde))}</strong>: os números abaixo contam a partir daí. Não há histórico de antes (o evento só dizia "blog"), e a comparação com o período anterior aparece quando ele inteiro já tiver o post gravado.</p>`;
    return `
      ${aviso}
      <div class="admin-stats adm-kpis">
        ${num("Leitores", fmt(A.leitores), A.leitores, B.leitores, "navegadores que abriram um post")}
        ${num("Leituras", fmt(A.leituras), A.leituras, B.leituras, `${media(A.leituras, A.leitores)} por leitor`)}
        ${cartao("Tempo de leitura", A.tempo_ms == null ? "—" : dur(A.tempo_ms), "mediana por leitor, com a aba à vista")}
        ${cartao("Chegaram pelo post", taxaTxt(A.entradas, A.leituras), `${fmt(A.entradas)} leituras foram a 1ª página da visita`)}
        ${cartao("Seguiram pro site", taxaTxt(A.seguiram, A.leitores), `${fmt(A.seguiram)} leitores abriram outra área depois de ler`)}
        ${num("Criaram conta depois de ler", fmt(A.cadastros), A.cadastros, B.cadastros, `${fmt(A.cartas)} cartas marcadas e ${fmt(A.lojas)} cliques em loja nos posts`)}
      </div>
      <div class="admin-stats adm-kpis">
        ${cartao("Post mais lido", topo ? topo.title || topo.slug : "—", topo ? `${fmt(topo.leitores)} leitores · ${pct(topo.leitores, A.leitores)} de quem leu o blog` : "nenhuma leitura no período", true)}
        ${cartao("Tipo que mais rende", rende ? catNome(rende.k) : "—", rende ? `${media(rende.leituras, rende.posts)} leituras por post · ${fmt(rende.posts)} ${rende.posts === 1 ? "post" : "posts"}` : "nenhuma leitura no período", true)}
        ${cartao("Posts lidos", `${fmt(A.posts_lidos)} de ${fmt(bl.publicados)}`, "publicados com 1 leitura ou mais no período")}
      </div>
      ${section(`Leitores e leituras por dia (${n} dias)`, lines(dias, [
        { key: "leituras", label: "Leituras", color: "#9aa3ae" },
        { key: "leitores", label: "Leitores", color: "var(--accent)" }
      ], Object.assign(CW(), { aria: "Leitores e leituras do blog por dia" })))}
      ${section("Post por post", paged("blogposts", [{ t: "Post" }, { t: "Leitores", num: true }, { t: "Leituras", num: true }, { t: "Tempo de leitura", num: true }, { t: "Chegaram por ele", num: true }, { t: "Seguiram pro site", num: true }, { t: "Na página", num: true }, { t: "Contas", num: true }, { t: "De onde veio" }],
        posts.map(linha), 12),
        "Todo post publicado, do mais lido pro menos (o zerado também é resposta). Leitores = navegadores que abriram o post; leituras = páginas (quem volta conta de novo). Tempo = mediana, entre os leitores, do tempo com a aba à vista, ao lado do tempo estimado do texto; no celular é um piso (a última página da visita às vezes não manda o tempo). Chegaram por ele = leituras que foram a 1ª página da visita: o post trouxe a pessoa (busca, rede social, link). Seguiram pro site = leitores que, na mesma visita, abriram alguma página fora do blog depois. Na página = cartas marcadas com \"Tenho\" e cliques em loja feitos no próprio post. Contas = leitores que criaram conta depois da 1ª leitura, no período. De onde veio = o canal da visita em que o post foi lido, com os sites de origem embaixo.")}
      <div class="adm-grid-2">
        ${section("Por categoria", tipo("Categoria", bl.categorias, (k) => esc(catNome(k))),
          "Que tipo de post rende: \"leituras por post\" divide as leituras pelos posts publicados da categoria, pra a que tem mais posts não ganhar só por volume. Um leitor de dois posts da mesma categoria conta uma vez.")}
        ${section("Por jogo", tipo("Jogo", bl.jogos, blogJogoChip),
          "O jogo marcado no post; \"Geral\" é o post sem jogo.")}
      </div>
      <div class="adm-grid-2">
        ${section("Por assunto (tags)", hbars((bl.tags || []).filter((t) => t.leituras > 0).slice(0, 15).map((t) => ({ label: t.k, value: t.leituras, sub: `${fmt(t.leitores)} leitores · ${fmt(t.posts)} ${t.posts === 1 ? "post" : "posts"}` }))),
          "Leituras dos posts que levam cada assunto. O post com três assuntos conta nos três.")}
        ${section("A lista do blog (/blog)", funnel([
          { label: "abriram a lista", value: L.visitantes, color: "var(--accent)" },
          { label: "abriram um post a partir dela", value: L.abriram, color: "#16a34a", hint: "a página seguinte da visita foi um post" }
        ]), "Quem chega ao post pela lista já estava no site; quem chega direto no post veio de fora (ver \"Chegaram pelo post\").")}
      </div>
      <div class="adm-grid-2">
        ${section("De onde vêm os leitores (canal da visita)", partes((bl.canais || []).map((x, i) => ({ label: CANAL[x.canal] || x.canal, value: x.leitores, color: colorAt(i) })), { aria: "Leitores do blog por canal da visita" }),
          "O canal é o da 1ª página da visita em que o post foi lido: busca (Google…), rede social, IA, campanha (link com utm), outro site ou direto. \"Direto\" junta link colado, app instalado e origem que o navegador não informa.")}
        ${section("Sites e campanhas de origem", hbars((bl.origens || []).map((x) => ({ label: x.origem === "(direto)" ? "Direto (sem origem)" : x.origem, value: x.leitores, sub: `${CANAL[x.canal] || x.canal} · ${fmt(x.leituras)} leituras` }))),
          "Só o domínio de onde a visita veio, ou a etiqueta utm_source do link. Pra saber qual publicação de rede social trouxe gente, divulgue o post com ?utm_source=instagram&utm_campaign=nome-do-post.")}
      </div>
      <div class="adm-grid-3">
        ${section("País", hbars((bl.paises || []).map((x) => ({ label: nomePais(x.co), value: x.leitores }))), "Leitores por país (só no site; o app das lojas não grava país).")}
        ${section("Aparelho", partes((bl.aparelhos || []).map((x, i) => ({ label: DEVICE[x.k] || x.k, value: x.leitores, color: colorAt(i) })), { aria: "Leitores do blog por tipo de aparelho" }))}
        ${section("Idioma da versão lida", partes((bl.versoes || []).map((x, i) => ({ label: LANG[x.lang] || x.lang, value: x.leitores, color: colorAt(i) })), { aria: "Leitores do blog por idioma da versão lida" }),
          "A versão do post que a pessoa abriu (original ou tradução), não o idioma do navegador.")}
      </div>`;
  }
  // Resumo: os jogos do período lado a lado — quem olha e o que entra na
  // coleção. Sem a 20261111g, o recorte antigo (páginas vistas por jogo, da
  // admin_pulso) e o aviso no lugar dos cadastros.
  function secaoJogosResumo(jg, pu) {
    const ver = `<div class="adm-actions"><button type="button" class="chip adm-mini" data-tab="jogos">Ver tudo em Conteúdo › Jogos</button></div>`;
    if (jg && jg.jogos) {
      const reais = jg.jogos.filter((x) => x.game !== "hub");
      const vis = reais.filter((x) => x.visitantes || x.visitantes_ant).slice().sort((p, q) => q.visitantes - p.visitantes).slice(0, 8)
        .map((x) => ({ k: x.game, a: x.visitantes, b: x.visitantes_ant }));
      const cad = jg.jogos.filter((x) => x.cartas || x.cartas_ant).slice().sort((p, q) => q.cartas - p.cartas).slice(0, 8)
        .map((x) => ({ k: x.game, a: x.cartas, b: x.cartas_ant }));
      // Linhas (20261112b): dos jogos da lista que abrem por linha, o mesmo
      // número de cada uma, numa nota embaixo das barras. O "sem linha" fica
      // de fora (é o resto, e a aba Jogos o mostra).
      const sub = linhasPorJogo(jg);
      const porLinha = (lista, k) => {
        const blocos = lista.map((x) => [x.k, (sub[x.k] || []).filter((l) => l.linha !== "?" && l[k] > 0)]).filter(([, ls]) => ls.length);
        return blocos.length
          ? `<p class="admin-note adm-linhas-resumo">Por linha, desde ${esc(desdeTxt(jg.linhas_desde))}:${blocos.map(([g, ls]) => `<br><strong>${esc(jogoNome(g))}</strong> — ${ls.slice().sort((p, q) => q[k] - p[k]).map((l) => `${esc(linhaNome(g, l.linha))} ${esc(fmt(l[k]))}`).join(" · ")}`).join("")}</p>`
          : "";
      };
      return `<div class="adm-grid-2">
        ${section("Jogos mais acessados (visitantes)", barrasMov(vis, jogoNome, jogoCor) + porLinha(vis, "visitantes") + ver, "Navegadores que abriram páginas do jogo; quem viu dois jogos conta nos dois.")}
        ${section("Cartas cadastradas por jogo", barrasMov(cad, jogoNome, jogoCor) + porLinha(cad, "cartas"), "Cartas novas que entraram nas coleções, pelo jogo da página em que a pessoa estava.")}
      </div>`;
    }
    const pag = ((pu.movimento && pu.movimento.jogos) || []).filter((x) => x.k !== "hub").slice().sort((p, q) => q.a - p.a).slice(0, 8);
    return `<div class="adm-grid-2">
      ${section("Jogos mais acessados (páginas vistas)", barrasMov(pag, jogoNome, jogoCor))}
      ${section("Cartas cadastradas por jogo", jg === undefined ? pedeJogos("As cartas cadastradas por jogo") : naoVeio("jogos", "As cartas cadastradas por jogo"))}
    </div>`;
  }

  // ── Páginas › Áreas do site ───────────────────────────────────────────────
  const taxaTxt = (a, b) => (b ? pct(a, b) : "—");
  function tabAreas(pg) {
    const areas = pg.areas || [];
    const visitas = Number(pg.visitas) || 0;
    const views = areas.reduce((s, a) => s + a.views, 0);
    const ent = areas.reduce((s, a) => s + a.entradas, 0), rej = areas.reduce((s, a) => s + a.rejeicoes, 0);
    const porta = areas.slice().sort((p, q) => q.entradas - p.entradas)[0];
    const segura = areas.slice().sort((p, q) => (Number(q.total_ms) || 0) - (Number(p.total_ms) || 0))[0];
    const dias = diasJanela(pg.days || state.days);
    const porDia = {};
    (pg.serie || []).forEach((x) => { (porDia[x.area] = porDia[x.area] || {})[x.day] = x.views; });
    const multiplos = areas.map((a) => {
      const vals = dias.map((d) => (porDia[a.area] || {})[d] || 0);
      return `<div class="adm-mult"><p class="adm-mult-t"><span class="adm-swatch" style="background:${esc(areaCor(a.area))}"></span>${esc(areaNome(a.area))}</p><p class="adm-mult-n"><b>${esc(fmt(a.views))}</b> ${deltaChip(a.views, a.views_ant)}</p>${sparkline(vals, { cor: areaCor(a.area) })}</div>`;
    }).join("");
    return `
      <div class="admin-stats">
        ${kpi("Visitas", fmt(visitas), visitas, pg.visitas_ant)}
        ${cartao("Páginas por visita", visitas ? (views / visitas).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—", "quantas telas cada visita abre")}
        ${cartao("Rejeição", taxaTxt(rej, ent), "visitas de uma página só")}
        ${cartao("Porta de entrada", porta ? areaNome(porta.area) : "—", porta ? `${pct(porta.entradas, visitas)} das visitas começam aqui` : "", true)}
        ${cartao("Onde o tempo vai", segura && segura.total_ms ? areaNome(segura.area) : "—", segura && segura.total_ms ? `${dur(segura.total_ms)} somados com a aba à vista` : "", true)}
      </div>
      <div class="adm-grid-2">
        ${section("Tamanho de cada área", treemap(areas.map((a) => ({ label: areaNome(a.area), value: a.views, color: areaCor(a.area), hint: `${fmt(a.visitantes)} visitantes` })), Object.assign(CWT(), { aria: "Mosaico de páginas vistas por área do site" })), "Área = páginas vistas. Passe o mouse pra ver os visitantes.")}
        ${section("Quem entra em cada área", hbars(areas.slice().sort((p, q) => q.visitantes - p.visitantes).map((a) => ({ label: areaNome(a.area), value: a.visitantes, color: areaCor(a.area), sub: `${pct(a.visitantes, pg.visitantes)} dos visitantes · ${fmt(a.logados)} logados` }))), "Pessoas distintas: quem viu Sets e uma carta conta uma vez no Catálogo.")}
      </div>
      ${section("Áreas lado a lado", table(
        [{ t: "Área" }, { t: "Visitantes", num: true }, { t: "Antes", num: true }, { t: "Páginas vistas", num: true }, { t: "Visitas", num: true }, { t: "Entradas", num: true }, { t: "Rejeição", num: true }, { t: "Saída", num: true }, { t: "No celular", num: true }, { t: "Tempo somado", num: true }],
        areas.map((a) => `<tr><td><span class="adm-area" style="--g:${esc(areaCor(a.area))}">${esc(areaNome(a.area))}</span></td><td class="num">${esc(fmt(a.visitantes))} ${deltaChip(a.visitantes, a.visitantes_ant)}</td><td class="num"><small>${esc(fmt(a.visitantes_ant))}</small></td><td class="num">${esc(fmt(a.views))}</td><td class="num">${esc(fmt(a.visitas))}</td><td class="num">${esc(fmt(a.entradas))}</td><td class="num">${esc(taxaTxt(a.rejeicoes, a.entradas))}</td><td class="num">${esc(taxaTxt(a.saidas, a.views))}</td><td class="num">${esc(taxaTxt(a.celular, a.views))}</td><td class="num">${esc(a.total_ms ? dur(a.total_ms) : "—")}</td></tr>`)),
        "Visita = páginas do mesmo navegador sem pausa de 30 minutos. Entrada = a visita começou nesta área; rejeição = das entradas, as visitas que pararam na 1ª página; saída = das páginas vistas aqui, as que foram a última da visita. Rejeição alta numa porta de entrada é o primeiro lugar pra consertar.")}
      ${section("Cada área no tempo", `<div class="adm-mults">${multiplos}</div>`, `Páginas vistas por dia nos ${pg.days} dias, uma área por quadro — a escala é de cada quadro, então compare a FORMA (cresce, cai, pico), não a altura.`)}`;
  }

  // ── Páginas › Todas as páginas ────────────────────────────────────────────
  function tabTodasPaginas(pg) {
    const todas = pg.paginas || [];
    const presentes = Array.from(new Set(todas.map((p) => p.area)));
    const filtro = presentes.indexOf(state.areaFiltro) >= 0 ? state.areaFiltro : "todas";
    const lista = todas.filter((p) => filtro === "todas" || p.area === filtro);
    const semArea = todas.filter((p) => p.area === "outros").map((p) => p.path);
    return `
      <div class="adm-seg adm-seg-wrap" role="group" aria-label="Filtrar por área"><button type="button" class="chip" data-area-filtro="todas" aria-pressed="${filtro === "todas"}">Todas</button>${presentes.map((a) => `<button type="button" class="chip" data-area-filtro="${esc(a)}" aria-pressed="${filtro === a}"><span class="adm-swatch" style="background:${esc(areaCor(a))}"></span>${esc(areaNome(a))}</button>`).join("")}</div>
      ${section(`Páginas${filtro === "todas" ? "" : ` · ${areaNome(filtro)}`} (${fmt(lista.length)})`, paged(`pg-${filtro}`,
        [{ t: "Página" }, { t: "Área" }, { t: "Vistas", num: true }, { t: "Antes", num: true }, { t: "Visitantes", num: true }, { t: "Entradas", num: true }, { t: "Rejeição", num: true }, { t: "Saída", num: true }, { t: "Tempo (mediana)", num: true }, { t: "No celular", num: true }],
        lista.map((p) => `<tr><td><strong>${esc(pageName(p.path))}</strong>${PAGE_NAME[p.path] ? `<br><small class="adm-mono">${esc(p.path)}</small>` : ""}</td><td><span class="adm-area" style="--g:${esc(areaCor(p.area))}">${esc(areaNome(p.area))}</span></td><td class="num">${esc(fmt(p.views))} ${deltaChip(p.views, p.views_ant)}</td><td class="num"><small>${esc(fmt(p.views_ant))}</small></td><td class="num">${esc(fmt(p.visitantes))}</td><td class="num">${esc(fmt(p.entradas))}</td><td class="num">${esc(taxaTxt(p.rejeicoes, p.entradas))}</td><td class="num">${esc(taxaTxt(p.saidas, p.views))}</td><td class="num">${esc(p.mediana_ms == null ? "—" : dur(p.mediana_ms))}</td><td class="num">${esc(taxaTxt(p.celular, p.views))}</td></tr>`), 15),
        `"detail" é a tela do set e a da carta juntas (os endereços /games/<jogo>/<set>[/<carta>] viram a mesma chave no envio). Páginas estáticas da borda (índice /games, sets em inglês, artistas) não mandam evento nenhum — essas só o Cloudflare Web Analytics vê.${semArea.length ? ` Sem área ainda: ${semArea.join(", ")} — ganham área numa linha do AREAS no admin.js.` : ""}`)}`;
  }

  // ── Páginas › Caminhos ────────────────────────────────────────────────────
  function tabCaminhos(pg) {
    const fluxo = pg.fluxo || [];
    const ec = pg.entradas_canal || [];
    const ordem = (pg.areas || []).map((a) => a.area);
    const v = (lista, ka, kb) => { const m = {}; lista.forEach((x) => { m[`${x[ka]}|${x[kb]}`] = x.n; }); return (a, b) => m[`${a}|${b}`] || 0; };
    const vf = v(fluxo, "de", "para"), ve = v(ec, "area", "canal");
    const linhas = ordem.map((a) => ({ k: a, label: areaNome(a) }));
    const colF = ordem.map((a) => ({ k: a, label: areaNome(a) })).concat([{ k: "(saiu)", label: "Saiu" }]);
    const canais = Array.from(new Set(ec.map((x) => x.canal)));
    const colC = canais.map((c) => ({ k: c, label: CANAL[c] || c }));
    const top = fluxo.filter((x) => x.de !== x.para).slice(0, 12).map((x) => ({
      label: `${areaNome(x.de)} → ${x.para === "(saiu)" ? "saiu do site" : areaNome(x.para)}`, value: x.n, color: x.para === "(saiu)" ? "#9aa3ae" : areaCor(x.para)
    }));
    return `
      ${section("De onde → para onde, dentro da visita", matriz(linhas, colF, vf, { canto: "Da área ↓ / para →" }), "Cada número é quantas vezes a próxima página da mesma visita foi daquela área. A cor é a fração da LINHA: lida da esquerda pra direita, diz pra onde vai quem está numa área. A diagonal é quem continua na mesma área; \"Saiu\" é a última página da visita.")}
      ${section("Porta de entrada por canal", matriz(linhas.filter((l) => colC.some((c) => ve(l.k, c.k))), colC, ve, { canto: "Entrou em ↓ / veio de →" }), "Onde começa a visita de cada canal: busca costuma cair no Catálogo (carta, set); direto, na Coleção. Campanha que entra pela Entrada e para lá é dinheiro rejeitado.")}
      ${section("Os caminhos mais comuns", hbars(top).replace("adm-hbars", "adm-hbars adm-hbars-largo"), "Sem a diagonal (ficar na mesma área). É a ordem em que o site é usado de verdade.")}`;
  }

  // ── App e plataformas › Web × app ─────────────────────────────────────────
  // Uma coluna por plataforma e a SOMA. Antes do app chegar às lojas, as
  // colunas Android e iOS ficam zeradas e a aba já serve pro navegador × app
  // da web instalado (PWA).
  function tabPlataformas(pl) {
    const ps = pl.plataformas || [];
    const P = {};
    ps.forEach((x) => { P[x.pl] = x; });
    const tot = pl.total || {};
    const soma = (k) => ps.reduce((s, x) => s + (Number(x[k]) || 0), 0);
    const nativo = ["android", "ios"].some((k) => P[k] && P[k].pageviews);
    const tx = (a, b) => (b ? pct(a, b) : "—");
    const porMil = (x) => (x.pageviews_nav ? fmtTaxa((1000 * x.erros) / x.pageviews_nav) : "—");
    const LINHAS = [
      ["Navegadores", (x) => fmt(x.navegadores), fmt(tot.navegadores), "cada aparelho conta uma vez, na plataforma de maior prioridade que usou"],
      ["Visitantes (por página vista)", (x) => fmt(x.visitantes), "—", "quem viu ao menos uma página ali; um Android com o app da web instalado aparece nas duas"],
      ["Páginas vistas", (x) => fmt(x.pageviews), fmt(tot.pageviews), ""],
      ["Logados", (x) => fmt(x.logados), fmt(tot.contas), "na soma, contas distintas"],
      ["Novos no período", (x) => fmt(x.novos), fmt(soma("novos")), "1ª visita da vida dentro do período"],
      ["Ativação", (x) => tx(x.ativacoes, x.navegadores), tx(soma("ativacoes"), tot.navegadores), "puseram a 1ª carta na coleção ÷ navegadores"],
      ["Cartas cadastradas", (x) => fmt(x.cartas), fmt(soma("cartas")), ""],
      ["Cliques em loja", (x) => fmt(x.cliques_loja), fmt(soma("cliques_loja")), ""],
      ["Volta no dia seguinte (D1)", (x) => tx(x.d1, x.el1), tx(soma("d1"), soma("el1")), "pela plataforma da 1ª visita, quem chegou nos últimos 120 dias"],
      ["Volta na 2ª semana (D7)", (x) => tx(x.d7, x.el7), tx(soma("d7"), soma("el7")), ""],
      ["Tempo por visita", (x) => dur(x.tempo_ms), "—", "mediana"],
      ["Registros por mil páginas", porMil, fmtTaxa(soma("pageviews_nav") ? (1000 * soma("erros")) / soma("pageviews_nav") : null), ""]
    ];
    const ordem = ["web", "pwa", "android", "ios"];
    const dias = diasJanela(pl.days || state.days);
    const porDia = {};
    (pl.serie || []).forEach((x) => { (porDia[x.day] = porDia[x.day] || {})[x.pl] = x.visitantes; });
    const pilha = dias.map((d) => Object.assign({ day: d }, porDia[d] || {}));
    const cards = ordem.map((k) => {
      const x = P[k] || {};
      return `<div class="adm-plat" style="--g:${esc(platCor(k))}"><p class="adm-plat-t">${esc(platNome(k))}</p><p class="adm-plat-n">${esc(fmt(x.navegadores || 0))}</p><p class="adm-plat-s">navegadores · ${esc(pct(x.navegadores || 0, tot.navegadores))} do total</p><dl><dt>Ativação</dt><dd>${esc(tx(x.ativacoes, x.navegadores))}</dd><dt>D7</dt><dd>${esc(tx(x.d7, x.el7))}</dd><dt>Tempo/visita</dt><dd>${esc(dur(x.tempo_ms))}</dd></dl></div>`;
    }).join("");
    return `
      ${nativo ? "" : `<p class="adm-banner">O app das lojas ainda não mandou nenhum evento: as colunas Android e iOS aparecem sozinhas quando ele mandar o 1º (o site já marca <code>pl</code> e <code>av</code> no pageview quando roda dentro do Capacitor). Até lá, esta aba compara o navegador com o app da web instalado.</p>`}
      <div class="adm-plats">${cards}<div class="adm-plat adm-plat-soma"><p class="adm-plat-t">Soma web + app</p><p class="adm-plat-n">${esc(fmt(tot.navegadores))}</p><p class="adm-plat-s">navegadores · ${esc(fmt(tot.contas))} contas</p><dl><dt>Contas em 2+ plataformas</dt><dd>${esc(fmt(tot.contas_multi))}</dd><dt>Contas no app nativo</dt><dd>${esc(fmt(tot.contas_app))}</dd></dl></div></div>
      <section class="admin-section">
        <div class="adm-sec-head"><h2>Visitantes por dia, por plataforma</h2>
          <div class="adm-seg" role="group" aria-label="Escala"><button type="button" class="chip" data-pct="0" aria-pressed="${!state.pct}">Número</button><button type="button" class="chip" data-pct="1" aria-pressed="${state.pct}">Participação %</button></div></div>
        ${barrasEmpilhadas(pilha, ordem.map((k) => ({ key: k, label: platNome(k), color: platCor(k) })), Object.assign(CW(), { pct: state.pct, aria: "Visitantes por dia, empilhados por plataforma" }))}
        <p class="admin-note">Em "Participação %" cada dia soma 100%: é onde se vê o app ganhando espaço mesmo num dia de tráfego baixo.</p>
      </section>
      ${section("Lado a lado", table(
        [{ t: "" }].concat(ordem.map((k) => ({ t: platNome(k), num: true }))).concat([{ t: "Soma", num: true }]),
        LINHAS.map(([rot, f, s, nota]) => `<tr><td>${esc(rot)}${nota ? `<br><small>${esc(nota)}</small>` : ""}</td>${ordem.map((k) => `<td class="num">${esc(f(P[k] || {}))}</td>`).join("")}<td class="num"><strong>${esc(s)}</strong></td></tr>`)),
        "Plataforma do PAGEVIEW: app nativo (o site manda pl=android|ios quando roda no Capacitor) > app da web instalado (display-mode standalone) > navegador. Ações (ativação, cartas, cliques, erros, tempo) contam pela plataforma do NAVEGADOR — no app nativo o armazenamento é do app, então ninguém se mistura com a web; no Android, o app da web instalado e o Chrome dividem o mesmo, e a pessoa cai no app. A ponte entre site e app é a CONTA: quem entra logado nos dois aparece em \"contas em 2+ plataformas\".")}`;
  }

  // ── App e plataformas › Versões do app ────────────────────────────────────
  function tabVersoes(pl) {
    const vs = pl.versoes || [];
    const porPl = {};
    vs.forEach((v) => { porPl[v.pl] = (porPl[v.pl] || 0) + v.navegadores; });
    if (!vs.length) {
      return section("Nenhuma versão do app ainda", `<p class="admin-note">Quando o app das lojas mandar o 1º pageview, cada versão do binário (a do Play/App Store, que o site lê pela ponte do Capacitor e manda como <code>av</code>) aparece aqui com quantos aparelhos estão nela. É a régua do live update: um JS novo que chama um plugin que a versão instalada não tem quebra o app — antes de publicar, olhe quantos ainda estão na versão velha.</p>`);
    }
    return `
      ${section("Adoção por versão", ["android", "ios"].filter((k) => porPl[k]).map((k) => `<div class="adm-sub"><h3>${esc(platNome(k))}</h3>${hbars(vs.filter((v) => v.pl === k).map((v) => ({ label: v.av, value: v.navegadores, color: platCor(k), sub: `${pct(v.navegadores, porPl[k])} dos aparelhos · até ${diaCurto(v.ultimo)}` })))}</div>`).join(""),
        "Aparelhos (navegadores do app) vistos em cada versão no período. Um aparelho que atualizou no meio do período aparece nas duas.")}
      ${section("Todas as versões", table(
        [{ t: "Versão" }, { t: "Plataforma" }, { t: "Aparelhos", num: true }, { t: "Páginas vistas", num: true }, { t: "Primeiro dia" }, { t: "Último dia" }],
        vs.map((v) => `<tr><td class="adm-mono">${esc(v.av)}</td><td>${esc(platNome(v.pl))}</td><td class="num">${esc(fmt(v.navegadores))}</td><td class="num">${esc(fmt(v.pageviews))}</td><td><small>${esc(dataBR(v.primeiro))}</small></td><td><small>${esc(dataBR(v.ultimo))}</small></td></tr>`)),
        "\"?\" = pageview do app sem versão (a ponte não respondeu em 800 ms). A versão do JS (o pacote do live update) vai no erro de JS, campo v.")}`;
  }

  // ── App e plataformas › Lojas de apps ─────────────────────────────────────
  // O que o Play Console e o App Store Connect sabem e o site não: quem viu a
  // página na loja, quem instalou e desinstalou, nota e travamento nativo.
  // Entra à mão aqui (um número por dia) ou, quando houver, pelo robô
  // (app_store_import). Somado ao que o próprio app mede, vira o funil
  // inteiro: loja → instalação → abriu → ativou.
  const LOJA_APP = { play: "Google Play", appstore: "App Store" };
  const METRICA_APP = [
    ["impressoes", "Impressões na loja", "fluxo", "Play: Estatísticas › Aquisição (visualizações da página) · App Store: App Analytics › Impressões"],
    ["visitas_loja", "Visitas à página do app", "fluxo", "Play: visitantes da página da loja · App Store: visualizações da página do produto"],
    ["instalacoes", "Instalações", "fluxo", "Play: aquisições de usuários · App Store: primeiros downloads"],
    ["desinstalacoes", "Desinstalações", "fluxo", "Play: Estatísticas › desinstalações · App Store: App Analytics › exclusões"],
    ["ativos", "Aparelhos ativos", "estoque", "Play: dispositivos ativos · App Store: dispositivos ativos (30 dias)"],
    ["nota", "Nota média", "estoque", "0 a 5"],
    ["avaliacoes", "Avaliações novas", "fluxo", ""],
    ["travamentos", "Travamentos (%)", "estoque", "Play: Android vitals › taxa de falhas · App Store: Xcode Organizer › Crashes (% das sessões)"]
  ];
  function tabLojasApp(pl) {
    const rows = pl.lojas || [];
    const nome = {};
    METRICA_APP.forEach(([k, l]) => { nome[k] = l; });
    const resumo = (loja) => {
      const r = rows.filter((x) => x.loja === loja);
      const o = {};
      METRICA_APP.forEach(([k, , tipo]) => {
        const xs = r.filter((x) => x.metrica === k).sort((a, b) => (a.day < b.day ? -1 : 1));
        o[k] = !xs.length ? null : tipo === "fluxo" ? xs.reduce((s, x) => s + Number(x.valor), 0) : Number(xs[xs.length - 1].valor);
      });
      return o;
    };
    const R = { play: resumo("play"), appstore: resumo("appstore") };
    const PS = {};
    (pl.plataformas || []).forEach((x) => { PS[x.pl] = x; });
    const novosApp = ((PS.android || {}).novos || 0) + ((PS.ios || {}).novos || 0);
    const atvApp = ((PS.android || {}).ativacoes || 0) + ((PS.ios || {}).ativacoes || 0);
    const visitas = (R.play.visitas_loja || 0) + (R.appstore.visitas_loja || 0);
    const inst = (R.play.instalacoes || 0) + (R.appstore.instalacoes || 0);
    const val = (v, k) => (v == null ? "—" : k === "nota" ? Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : k === "travamentos" ? `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%` : fmt(v));
    const hoje = diasJanela(1)[0];
    return `
      ${section("Anotar um número da loja", `<form class="adm-form" data-loja-form>
          <label>Dia<input name="dia" type="date" required max="${esc(hoje)}" value="${esc(hoje)}"></label>
          <label>Loja<select name="loja">${Object.keys(LOJA_APP).map((k) => `<option value="${k}">${esc(LOJA_APP[k])}</option>`).join("")}</select></label>
          <label>Métrica<select name="metrica">${METRICA_APP.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></label>
          <label>Valor<input name="valor" inputmode="decimal" placeholder="em branco apaga" autocomplete="off"></label>
          <button type="submit" class="chip adm-primary">Salvar</button>
        </form><p class="admin-note" data-loja-msg role="status" hidden></p>`,
        "Um número por dia, loja e métrica (gravar de novo troca o valor; em branco apaga). Fluxos — impressões, visitas, instalações, desinstalações, avaliações — somam no período; aparelhos ativos, nota e travamentos valem o último dia anotado. Quando os números vierem por robô (API do Play Console / App Store Connect), eles entram aqui marcados como \"robô\".")}
      ${section("Da loja ao uso", funnel([
        { label: "visitas à página do app nas lojas", value: visitas, color: "#64748b" },
        { label: "instalações", value: inst, color: "#2563eb", hint: visitas ? `${pct(inst, visitas)} de conversão da loja` : "anote as visitas pra ver a conversão" },
        { label: "abriram o app (navegadores novos no Android e no iOS)", value: novosApp, color: "#16a34a", hint: "medido pelo próprio app" },
        { label: "ativaram (1ª carta)", value: atvApp, color: "#7c3aed" }
      ]), "Os dois primeiros passos vêm da loja (anotados aqui); os dois últimos, do app. Instalação sem abertura é gente que baixou e esqueceu; abertura sem ativação é onboarding.")}
      ${section(`Resumo do período (${pl.days} dias)`, table(
        [{ t: "Métrica" }].concat(Object.keys(LOJA_APP).map((k) => ({ t: LOJA_APP[k], num: true }))).concat([{ t: "Onde achar" }]),
        METRICA_APP.map(([k, l, , onde]) => `<tr><td>${esc(l)}</td>${Object.keys(LOJA_APP).map((lj) => `<td class="num">${esc(val(R[lj][k], k))}</td>`).join("")}<td><small>${esc(onde)}</small></td></tr>`)),
        pl.lojas_ultimo ? `Último dia anotado: ${dataBR(pl.lojas_ultimo)}.` : "Nada anotado ainda.")}
      ${section("Números anotados", paged("lojasapp", [{ t: "Dia" }, { t: "Loja" }, { t: "Métrica" }, { t: "Valor", num: true }, { t: "Fonte" }, { t: "" }],
        rows.slice().reverse().map((x) => `<tr><td>${esc(dataBR(x.day))}</td><td>${esc(LOJA_APP[x.loja] || x.loja)}</td><td>${esc(nome[x.metrica] || x.metrica)}</td><td class="num">${esc(val(x.valor, x.metrica))}</td><td><small>${esc(x.fonte === "robo" ? "robô" : "painel")}</small></td><td><button type="button" class="chip adm-mini adm-icone" data-loja-del="${esc(`${x.day}|${x.loja}|${x.metrica}`)}" aria-label="Apagar este número">${ICON.lixo}</button></td></tr>`), 10))}`;
  }

  // ── Técnico › Marcos ──────────────────────────────────────────────────────
  const TIPO_MARCO = { campanha: "Campanha", deploy: "Deploy / mudança no site", lancamento: "Lançamento (set, jogo)", imprensa: "Imprensa / post viral", problema: "Problema / queda", outro: "Outro" };
  function tabMarcos(notas) {
    const lista = Array.isArray(notas) ? notas : [];
    const hoje = diasJanela(1)[0];
    return `
      ${section("Anotar um marco", `<form class="adm-form" data-nota-form>
          <label>Dia<input name="dia" type="date" required value="${esc(hoje)}"></label>
          <label>Tipo<select name="tipo">${Object.keys(TIPO_MARCO).map((k) => `<option value="${k}">${esc(TIPO_MARCO[k])}</option>`).join("")}</select></label>
          <label class="adm-form-largo">O que aconteceu<input name="texto" required maxlength="80" placeholder="ex.: Campanha Instagram começou" autocomplete="off"></label>
          <button type="submit" class="chip adm-primary">Salvar marco</button>
        </form>`,
        "O marco vira uma linha numerada em todo gráfico de tempo do painel (Resumo, Crescimento, Web × app). Pico sem explicação é o que mais se lê errado: \"o site cresceu\" quando foi a campanha, \"quebrou\" quando foi o feriado. Campanha com utm entra sozinha; o resto, anote aqui.")}
      ${section(`Marcos (${fmt(lista.length)})`, table([{ t: "Dia" }, { t: "Tipo" }, { t: "O que aconteceu" }, { t: "" }],
        lista.map((n) => `<tr><td>${esc(dataBR(n.dia))}</td><td><span class="adm-tipo" data-tipo="${esc(n.tipo)}">${esc(TIPO_MARCO[n.tipo] || n.tipo)}</span></td><td>${esc(n.texto)}</td><td><button type="button" class="chip adm-mini adm-icone" data-nota-del="${esc(n.id)}" aria-label="Apagar este marco">${ICON.lixo}</button></td></tr>`)))}`;
  }

  // ── Usuários › Denúncias (20261223a) ─────────────────────────────────────
  // Uma linha por ALVO, não por denúncia: decide-se a pessoa ou o link uma vez.
  const MOTIVO_DEN = { golpe: "golpe ou venda falsa", ofensivo: "ofensa ou ameaça", sexual: "conteúdo sexual", menor: "risco para menor", falso: "se passa por outro", direitos: "sem permissão", spam: "spam", outro: "outro" };
  const ACAO_DEN = { recusar: "recusada", tirar: "link fora do ar", suspender: "conta suspensa" };
  // O endereço do que foi denunciado. O tipo do link vem na frente do rótulo.
  function linkDenuncia(d) {
    if (d.tipo === "perfil") return `/users/${encodeURIComponent(d.alvo)}`;
    const pag = { deck: "decks", binder: "binders" }[String(d.rotulo || "").split(" · ")[0]] || "collection";
    return `/${pag}?s=${encodeURIComponent(d.alvo)}`;
  }
  // O banco manda "tipo · jogo · título" nos links; aqui vira "Deck · Pokémon · título".
  const TIPO_LINK = { deck: "Deck", binder: "Binder", collection: "Lista" };
  function nomeDenuncia(rotulo, reserva) {
    const [tipo, jogo, ...titulo] = String(rotulo || "").split(" · ");
    if (!TIPO_LINK[tipo]) return rotulo || reserva;
    return [TIPO_LINK[tipo], jogo && gameName(jogo), titulo.join(" · ")].filter(Boolean).join(" · ");
  }
  const horaBR = (x) => (x ? new Date(x).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
  function tabDenuncias(d) {
    const ab = d.abertas || [], fe = d.fechadas || [], su = d.suspensas || [], fo = d.fora || [];
    const alvoTxt = (x) => `<a href="${esc(linkDenuncia(x))}" target="_blank" rel="noopener">${esc(nomeDenuncia(x.rotulo, x.alvo))}</a>`;
    // O mais denunciado vem marcado; quem decide confirma ou troca. "Não avisar"
    // é para quando o aviso atrapalharia uma investigação.
    const motivos = (x) => {
      const topo = Object.entries(x.motivos || {}).sort((a, b) => b[1] - a[1]).map(([m]) => m)[0];
      return Object.keys(MOTIVO_DEN).map((m) => `<option value="${m}"${m === topo ? " selected" : ""}>${esc(MOTIVO_DEN[m])}</option>`).join("") + `<option value="">não avisar</option>`;
    };
    const acao = (x, a, txt) => `<button type="button" class="chip adm-mini" data-den-acao="${a}" data-den-tipo="${esc(x.tipo)}" data-den-alvo="${esc(x.alvo)}" data-den-dono="${esc(x.dono || "")}">${txt}</button>`;
    return `
      ${section(`Abertas (${fmt(ab.length)})`, ab.length ? ab.map((x) => `<div class="adm-den">
          <div>${x.grave ? `<strong class="adm-bad">Ver primeiro</strong> ` : ""}<strong>${alvoTxt(x)}</strong>${x.tipo === "link" && x.dono ? ` <small>de ${esc(x.dono)}</small>` : ""}
            <p>${Object.entries(x.motivos || {}).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${esc(MOTIVO_DEN[m] || m)}${n > 1 ? ` (${esc(fmt(n))})` : ""}`).join(", ")}</p>
            ${(x.detalhes || []).map((t) => `<p class="adm-den-fala">${esc(t)}</p>`).join("")}
            <small>${x.n === 1 ? "1 denúncia" : `${esc(fmt(x.n))} denúncias`}, ${esc(fmt(x.com_conta))} com conta. Última: ${esc(horaBR(x.ultima))}</small></div>
          <div><label class="adm-den-motivo">Motivo que a pessoa vê<select data-den-motivo>${motivos(x)}</select></label>
            <div class="adm-actions">${x.tipo === "link" ? acao(x, "tirar", "Tirar o link") : ""}${acao(x, "suspender", "Suspender a conta")}${acao(x, "recusar", "Recusar")}</div></div>
        </div>`).join("")
        : `<p class="admin-empty">Nenhuma denúncia aberta.</p>`,
        "Tirar o link derruba só aquele deck, coleção ou binder. Suspender derruba o perfil e todos os links da conta e impede de publicar; a coleção particular da pessoa continua funcionando. Recusar fecha sem mudar nada. Ao tirar ou suspender, a pessoa recebe um aviso no site com o motivo escolhido e o caminho para pedir revisão por e-mail: 30 dias para pedir, 15 para responder. Risco para menor e conteúdo sexual vêm primeiro. A página /deck/ do Google só sai no próximo build.")}
      ${su.length ? section(`Contas suspensas (${fmt(su.length)})`, table([{ t: "Conta" }, { t: "Desde" }, { t: "" }],
        su.map((x) => `<tr><td>${esc(x.rotulo || "sem @")}</td><td><small>${esc(horaBR(x.desde))}</small></td><td><button type="button" class="chip adm-mini" data-den-volta="conta" data-den-id="${esc(x.id)}">Liberar</button></td></tr>`)),
        "Liberada, a conta volta a publicar; o perfil reaparece quando a pessoa abrir o site.") : ""}
      ${fo.length ? section(`Links fora do ar (${fmt(fo.length)})`, table([{ t: "Link" }, { t: "Desde" }, { t: "" }],
        fo.map((x) => `<tr><td>${esc(nomeDenuncia(x.rotulo, x.id))}</td><td><small>${esc(horaBR(x.desde))}</small></td><td><button type="button" class="chip adm-mini" data-den-volta="link" data-den-id="${esc(x.id)}">Devolver</button></td></tr>`))) : ""}
      ${fe.length ? section("Decididas", paged("den-fechadas", [{ t: "O quê" }, { t: "Decisão" }, { t: "Denúncias", num: true }, { t: "Quando" }],
        fe.map((x) => `<tr><td>${esc(nomeDenuncia(x.rotulo, x.alvo))}</td><td>${esc(ACAO_DEN[x.acao] || x.estado)}</td><td class="num">${esc(fmt(x.n))}</td><td><small>${esc(horaBR(x.quando))}</small></td></tr>`), 10)) : ""}`;
  }

  // ── Aquisição › Campanhas: por anúncio (utm_content) ─────────────────────
  const CLIQUE = { gclid: "Google Ads (gclid)", gbraid: "Google Ads no iOS (gbraid)", wbraid: "Google Ads web→app (wbraid)", fbclid: "Meta: Instagram/Facebook (fbclid)" };
  function secaoAnuncios(an) {
    if (an === undefined) return pedeV3("A comparação por anúncio (utm_content)");
    if (!an) return "";
    const ads = an.anuncios || [], ck = an.cliques || [];
    return `
      ${section("Por anúncio (utm_content)", paged("ads-utm", [{ t: "Fonte / campanha" }, { t: "Anúncio" }, { t: "Visitantes", num: true }, { t: "No celular", num: true }, { t: "Engajaram", num: true }, { t: "Ativaram", num: true }, { t: "Conta", num: true }, { t: "Loja", num: true }, { t: "D7", num: true }, { t: "Período" }],
        ads.map((x) => `<tr><td><strong>${esc(x.fonte || "—")}</strong>${x.campanha ? `<br><small>${esc(x.campanha)}</small>` : ""}</td><td class="adm-mono">${esc(x.anuncio)}</td><td class="num">${esc(fmt(x.visitantes))}</td><td class="num">${esc(pct(x.celular, x.visitantes))}</td><td class="num">${esc(pct(x.engajados, x.visitantes))}</td><td class="num"><strong>${esc(pct(x.ativados, x.visitantes))}</strong></td><td class="num">${esc(pct(x.contas, x.visitantes))}</td><td class="num">${esc(pct(x.loja, x.visitantes))}</td><td class="num">${esc(x.el7 ? pct(x.d7, x.el7) : "—")}</td><td><small>${esc(`${dataBR(x.desde)} – ${dataBR(x.ate)}`)}</small></td></tr>`), 10),
        "Pela 1ª visita de cada navegador, como a tabela de campanhas, mas uma linha por PEÇA (utm_content) — o vídeo × o carrossel da mesma campanha. Engajou = 2+ páginas. Peça com muito visitante e pouca ativação é clique barato que não vira uso.")}
      ${ck.length ? section("Clique pago sem utm", table([{ t: "Origem do clique" }, { t: "Visitantes", num: true }, { t: "Ativaram", num: true }, { t: "Conta", num: true }],
        ck.map((x) => `<tr><td>${esc(CLIQUE[x.clique] || x.clique)}</td><td class="num">${esc(fmt(x.visitantes))}</td><td class="num">${esc(pct(x.ativados, x.visitantes))}</td><td class="num">${esc(pct(x.contas, x.visitantes))}</td></tr>`)),
        "O nome do parâmetro de clique que o anúncio carimbou (o id nunca é gravado). O fbclid aparece em QUALQUER link do Instagram/Facebook, até de post orgânico — não é prova de anúncio pago.") : ""}`;
  }

  // ── Técnico › Medição: descartes e o que nunca chegou ────────────────────
  // O que o site manda (a lista EVENTOS do shared.js, mais os que não passam
  // por ela). Os raros podem passar dias sem chegar; os de toda visita, não.
  const ENVIADOS = {
    pageview: "toda visita", page_time: "toda visita", jserror: "raro (bom sinal)", store_click: "diário", card_added: "diário",
    collection_first: "diário", scan_open: "semanal", scan_done: "semanal", search_hit: "diário", search_empty: "semanal",
    login_gate: "diário", signup: "semanal", share_created: "semanal", share_open: "semanal", onboard_state: "diário",
    ad_view: "diário (com anúncio)", ad_click: "raro", pwa_install: "raro", export_done: "raro", import_done: "raro",
    deck_created: "raro", backup_done: "raro", exp_view: "só com experimento", push_sent: "semanal (robô)"
  };
  const MOTIVO = { lista: "Nome fora da lista do banco", tamanho: "Grande demais", ritmo: "Ritmo (60/min por visitante)", ritmo_ip: "Ritmo (600/min por IP)" };
  const EQUIPE = "sleevu-equipe-v1";
  function equipe() { try { return localStorage.getItem(EQUIPE) === "1"; } catch (e) { return false; } }
  function secaoDescartes(ds) {
    if (ds === undefined) return pedeV3("O contador de eventos descartados");
    if (!ds) return "";
    const rec = {};
    (ds.recebidos || []).forEach((x) => { rec[x.nome] = x; });
    const faltam = Object.keys(ENVIADOS).filter((k) => !rec[k]);
    return `
      ${section(`Descartados pelo banco (${ds.days} dias)`, (ds.descartes || []).length ? table([{ t: "Motivo" }, { t: "Evento" }, { t: "Vezes", num: true }, { t: "Último" }],
        ds.descartes.map((x) => `<tr><td>${esc(MOTIVO[x.motivo] || x.motivo)}</td><td class="adm-mono">${esc(x.nome === "(outro)" ? `(outro)${x.exemplo ? ` · ex.: ${x.exemplo}` : ""}` : x.nome)}</td><td class="num">${esc(fmt(x.n))}</td><td><small>${esc(x.ultimo ? new Date(x.ultimo).toLocaleString("pt-BR") : "—")}</small></td></tr>`))
        : `<p class="admin-empty">Nenhum evento descartado${ds.desde ? ` desde ${esc(dataBR(ds.desde))}` : " desde que o contador foi ligado"}.</p>`,
        "O banco descarta CALADO (o site recebe 201 do mesmo jeito): nome que não está na lista do events_guard, evento grande demais e ritmo acima do limite. Nome fora da lista é quase sempre evento novo no JS antes da migração; ritmo é visitante fazendo muita coisa por minuto — ou robô.")}
      ${section(`O que chegou nos ${ds.days} dias`, `${faltam.length ? `<p class="adm-banner">Nunca chegaram no período: ${faltam.map((k) => `<code>${esc(k)}</code> <small>(${esc(ENVIADOS[k])})</small>`).join(", ")}. Os de "toda visita" e "diário" parados é medição quebrada; os raros podem ser só falta de uso.</p>` : ""}${table([{ t: "Evento" }, { t: "Frequência esperada" }, { t: "Recebidos", num: true }, { t: "Último" }],
        Object.keys(ENVIADOS).concat((ds.recebidos || []).map((x) => x.nome).filter((k) => !ENVIADOS[k])).map((k) => `<tr><td class="adm-mono">${esc(k)}</td><td><small>${esc(ENVIADOS[k] || "—")}</small></td><td class="num">${rec[k] ? esc(fmt(rec[k].n)) : `<span class="adm-bad">0</span>`}</td><td><small>${esc(rec[k] && rec[k].ultimo ? new Date(rec[k].ultimo).toLocaleString("pt-BR") : "—")}</small></td></tr>`))}`,
        "A sentinela de cima só enxerga evento que JÁ chegou alguma vez nos últimos 16 dias; esta lista compara com o que o site manda, então pega também o que nunca chegou (foi assim que o search_hit passou 16 dias zerado sem alarme).")}`;
  }
  function secaoEquipe() {
    const fora = equipe();
    return section("Este navegador", `<p class="admin-note adm-equipe">${fora
      ? "Este navegador <strong>não conta</strong> nas estatísticas (pageview e eventos de produto). Erros de JS continuam chegando."
      : "Este navegador <strong>conta</strong> nas estatísticas como um visitante qualquer."}</p>
      <div class="adm-actions"><button type="button" class="chip" data-equipe="${fora ? "0" : "1"}">${fora ? "Voltar a contar este navegador" : "Parar de contar este navegador"}</button></div>`,
      "Com ~15 visitantes por dia, o dono navegando e testando é uma fatia visível do tráfego. O painel marca sozinho o navegador em que é aberto pela 1ª vez; desmarque pra testar um evento em produção.");
  }

  const RENDER = {
    geral: (x) => tabResumo(x.dash, x.pulso, x.notas, x.geo, x.jogos),
    jogos: (x) => tabJogos(x.jogos), precos: (x) => tabPrecos(x.precos, x.jogos), blog: (x) => tabBlog(x.blog),
    areas: (x) => tabAreas(x.paginas), paginas: (x) => tabTodasPaginas(x.paginas), caminhos: (x) => tabCaminhos(x.paginas),
    plataformas: (x) => tabPlataformas(x.plataformas), versoes: (x) => tabVersoes(x.plataformas), lojasapp: (x) => tabLojasApp(x.plataformas),
    marcos: (x) => tabMarcos(x.notas),
    audiencia: (x) => tabAudiencia(x.dash, x.pulso, x.geo), conteudo: (x) => tabConteudo(x.dash),
    produto: (x) => tabProduto(x.dash), qualidade: (x) => tabQualidade(x.dash, x.erros),
    crescimento: (x) => tabCrescimento(x.growth, x.notas),
    parceiros: (x) => tabParceiros(x.dash, x.retention, x.stores, x.demand, x.growth, x.engagement, x.users, x.anuncios, x.pulso, x.geo, x.jogos, x.pago),
    canais: (x) => tabCanais(x.retention, x.growth, x.pago), retencao: (x) => tabRetencao(x.retention),
    funil: (x) => tabFunil(x.funnel, x.retention, x.engagement), lojas: (x) => tabLojas(x.stores), demanda: (x) => tabDemanda(x.demand),
    anuncios: (x) => tabVitrine(x.anuncios),
    usuarios: (x) => tabUsuarios(x.users), colecoes: (x) => tabColecoes(x.users), segmentos: (x) => tabSegmentos(x.users),
    campanhas: (x) => tabCampanhas(x.campaigns, x.anunciosutm), tempo: (x) => tabTempo(x.engagement),
    experimentos: (x) => tabExperimentos(x.experiments), portal: (x) => tabPortal(x.partners, x.stores),
    sets: (x) => tabSets(x.demand), medicao: (x) => tabMedicao(x.health, x.engagement, x.descartes, x.geo),
    robos: (x) => tabRobos(x.dash, x.robos), denuncias: (x) => tabDenuncias(x.denuncias)
  };

  // ── Painel legado (enquanto a migração 20260914a não for aplicada) ───────
  function renderLegado(d) {
    const games = (d.by_game || []).map((g) => `<tr><td>${gameChip(g.game)}</td><td class="num">${esc(fmt(g.users))}</td><td class="num">${esc(fmt(g.cards))}</td></tr>`);
    const paths = (d.top_paths || []).map((p) => ({ label: pageName(p.path), value: p.views }));
    return `
      <p class="adm-banner">A RPC <code>admin_dashboard</code> ainda não existe no banco: aplique a migração <code>supabase/migrations/20260914a_admin_dashboard.sql</code> no SQL Editor pra liberar as abas novas. Abaixo, o painel antigo.</p>
      <div class="admin-stats">
        ${stat("DAU (hoje)", fmt(d.dau))}${stat("WAU (7 dias)", fmt(d.wau))}${stat("MAU (30 dias)", fmt(d.mau))}
        ${stat("Pageviews (30d)", fmt(d.pageviews))}${stat("Usuários (sync)", fmt(d.total_users))}
        ${stat("Perfis públicos", fmt(d.public_profiles))}${stat("Compartilhamentos", fmt(d.shares))}
      </div>
      ${section("Pageviews por dia (30 dias)", dailyBars(d.daily || [], Object.assign(CW(), { keyB: "__none", labelA: "Pageviews" })))}
      ${section("Páginas mais acessadas (30d)", hbars(paths))}
      ${section("Cartas por jogo", table([{ t: "Jogo" }, { t: "Usuários", num: true }, { t: "Cartas distintas", num: true }], games))}`;
  }

  // ── Orquestração ──────────────────────────────────────────────────────────
  // Cada RPC é buscada uma vez por período, só quando uma aba que a usa abre
  // (NEEDS). undefined = a RPC não existe no banco (migração pendente); null =
  // sem acesso ou falha — esse não fica no cache, tenta de novo na próxima, e
  // o motivo fica em state.falha pra tela dizer qual foi.
  const rpcDe = (k) => (k === "dash" ? "admin_dashboard" : k === "funnel" ? "admin_funnel" : RPC[k]);
  // O registro de preços é arquivo do site, não consulta do banco. O
  // `?sleevu_retry=1` faz o service worker buscar na rede (recuperaArquivo):
  // pela rota comum do /data/ a 1ª abertura do dia mostraria o de ontem.
  function lePrecos() {
    return fetch("/data/status-precos.json?sleevu_retry=1")
      .then((r) => (r.ok ? r.json().then((v) => ({ st: 200, v })) : { st: 500, code: "arquivo" }), () => ({ st: 0, code: "rede" }))
      .catch(() => ({ st: 500, code: "arquivo" }));
  }
  function need(key) {
    const ck = `${key}:${state.days}`;
    if (ck in state.cache) return Promise.resolve(state.cache[ck]);
    if (state.inflight[ck]) return state.inflight[ck];
    const days = state.days;
    const body = CORPO[key] ? CORPO[key](days) : SEM_DIAS.indexOf(key) >= 0 ? {} : { days };
    const p = (key === "precos" ? lePrecos() : key === "health" ? shared.adminChamada(rpcDe(key), body) : comFolga(rpcDe(key), body)).then((r) => {
      delete state.inflight[ck];
      const v = r.st === 404 ? undefined : "v" in r ? r.v : null;
      if (v !== null) { state.cache[ck] = v; delete state.falha[key]; }
      else state.falha[key] = r;
      return v;
    });
    state.inflight[ck] = p;
    return p;
  }
  // Leitura com folga (2026-10-31). O painel é a consulta mais pesada do
  // banco, e a 1ª do dia pega o cache frio: o Postgres cancela no tempo-limite
  // (57014, HTTP 500) e na 2ª ou 3ª já responde — era o F5 que o dono dava à
  // mão, vendo "Acesso restrito" na conta de admin. Aqui o painel tenta de
  // novo sozinho no 5xx, no 429 e sem rede. Só LEITURA passa por aqui: a
  // escrita (escreve) vai uma vez, porque repetir um POST que pode ter
  // gravado duplicaria custo de campanha e link de loja. A saúde da medição
  // (health) também não: ela vem junto com TODA aba só pelo aviso de alarme,
  // e três tentativas dela segurariam a aba inteira esperando um enfeite.
  const TENTATIVAS = 3;
  async function comFolga(nome, body) {
    let r;
    for (let i = 1; i <= TENTATIVAS; i++) {
      r = await shared.adminChamada(nome, body);
      const passageira = r.st >= 500 || r.st === 429 || r.code === "rede";
      if (!passageira || i === TENTATIVAS) return r;
      avisaTentativa(i + 1, r);
      await new Promise((ok) => setTimeout(ok, 1500 * i));
    }
    return r;
  }
  // Troca o "Carregando…" da vez por "tentando de novo": sem isso, 20 s de
  // espera parecem o painel travado.
  function avisaTentativa(n, r) {
    const alvo = document.getElementById("admBody") || root;
    const p = alvo.querySelector(":scope > .empty-state");
    const m = motivo(r);
    if (p) p.textContent = `${m.charAt(0).toUpperCase()}${m.slice(1)} — tentando de novo (${n} de ${TENTATIVAS})…`;
  }
  // Falha em palavras: o que a tela mostra quando nem a 3ª tentativa deu.
  function motivo(r) {
    if (!r) return "sem resposta";
    if (r.code === "57014") return "o banco passou do tempo-limite (57014)";
    if (r.code === "rede") return "sem conexão";
    if (r.st === 401) return "a sessão expirou";
    return `HTTP ${r.st}${r.code ? ` · ${r.code}` : ""}${r.msg ? ` — ${String(r.msg).slice(0, 120)}` : ""}`;
  }
  const deNovo = `<button type="button" class="chip adm-mini" data-retry>Tentar de novo</button>`;
  // Por que o painel não abriu. Só "respondeu null" (200) é conta sem
  // is_admin; sem sessão, sessão vencida e banco fora do ar são outra coisa —
  // e a passageira ganha o botão em vez de pedir F5.
  function barrado(r) {
    const entrar = `<a href="/login" data-entrar>entre</a>`;
    if (!r || r.code === "sessao") return `<p class="empty-state">Acesso restrito — ${entrar} com a conta de admin.</p>`;
    if (r.st >= 200 && r.st < 300) return `<p class="empty-state">Acesso restrito — esta conta não é a de admin.</p>`;
    if (r.st === 401) return `<p class="empty-state">A sessão expirou — ${entrar} de novo.</p>`;
    return `<p class="empty-state">Não consegui abrir o painel: ${esc(motivo(r))}. ${deNovo}</p>`;
  }
  const MIGRACAO = {
    dash: "20260914a_admin_dashboard.sql",
    funnel: "20260919a_funil_ativacao.sql e depois 20260923a_analytics_v2.sql",
    retention: "20260923a_analytics_v2.sql", stores: "20260923a_analytics_v2.sql",
    demand: "20260923a_analytics_v2.sql", growth: "20260923a_analytics_v2.sql",
    anuncios: "20260927a_vitrine.sql",
    users: "20260928a_analytics_2_1.sql", campaigns: "20260928a_analytics_2_1.sql", engagement: "20260928a_analytics_2_1.sql",
    experiments: "20260928a_analytics_2_1.sql", partners: "20260928a_analytics_2_1.sql", health: "20260928a_analytics_2_1.sql",
    erros: "20261003a_erros_v2.sql",
    pulso: "20261009a_admin_v3.sql", paginas: "20261009a_admin_v3.sql", plataformas: "20261009a_admin_v3.sql",
    descartes: "20261009a_admin_v3.sql", notas: "20261009a_admin_v3.sql", anunciosutm: "20261009a_admin_v3.sql",
    geo: "20261110a_admin_geo.sql", jogos: "20261111g_admin_jogos.sql", blog: "20261121a_admin_blog.sql",
    pago: "20261208a_admin_pago.sql",
    robos: "20261216a_robo_raspador_sg_cn.sql e depois 20261216b_admin_robos.sql",
    denuncias: "20261223a_denuncias_bloqueio.sql"
  };
  function pendente(keys) {
    if (keys.every((k) => k === "jogos")) return pedeJogos("Esta tela");
    if (keys.every((k) => k === "blog")) return pedeBlog("Esta tela");
    if (keys.every((k) => k === "denuncias")) return `<p class="adm-banner">As denúncias ainda não existem no banco: aplique <code>supabase/migrations/${esc(MIGRACAO.denuncias)}</code> no SQL Editor. Até lá, o botão Denunciar do site avisa que não deu para enviar.</p>`;
    const arqs = Array.from(new Set(keys.map((k) => MIGRACAO[k])));
    const rpcs = keys.map(rpcDe);
    const v21 = keys.some((k) => MIGRACAO[k] === "20260928a_analytics_2_1.sql");
    const v3 = keys.every((k) => MIGRACAO[k] === "20261009a_admin_v3.sql");
    if (v3) return pedeV3("Esta tela");
    const descartados = keys.indexOf("anuncios") >= 0
      ? "Enquanto a 20260927a não for aplicada, os eventos da vitrine (espaço visto, espaço clicado) são descartados pelo banco sem erro"
      : v21
        ? "Enquanto a 20260928a não for aplicada, os eventos da 2.1 (tempo de página, busca com resultado, primeiros passos, experimentos) são descartados pelo banco sem erro"
        : "Enquanto a 20260923a não for aplicada, os eventos novos (clique em loja, conta nova, busca vazia, link aberto, app instalado) são descartados pelo banco sem erro";
    return `<p class="adm-banner">${rpcs.map((r) => `A RPC <code>${esc(r)}</code> ainda não existe no banco`).join("; ")}: aplique <code>supabase/migrations/${arqs.map(esc).join("</code>, <code>supabase/migrations/")}</code> no SQL Editor. <strong>${descartados}</strong> — aplique o SQL ANTES de subir o JS.</p>`;
  }

  // Barra do topo (v3): onde estou (grupo › aba) e o período. No celular, o
  // "onde estou" é um <select> nativo com os grupos em <optgroup> — o
  // seletor do sistema é a lista de 30 telas que cabe no dedo.
  function nav() {
    const grupo = GROUPS.find((g) => g[0] === TAB_GROUP[state.tab]) || GROUPS[0];
    return `<div class="adm-onde">
        <label class="adm-select-rot"><span class="sr-only">Painel</span><select class="adm-select" data-nav>${GROUPS.map(([id, label, abas]) => `<optgroup label="${esc(label)}">${abas.map(([t, l]) => `<option value="${t}"${state.tab === t ? " selected" : ""}>${esc(l)}</option>`).join("")}</optgroup>`).join("")}</select></label>
        <p class="adm-titulo"><span>${esc(grupo[1])}</span>${esc(TAB_NOME[state.tab] || "")}</p>
      </div>
      <div class="adm-controles"><div class="adm-period" role="group" aria-label="Período">${PERIODS.map((p) => `<button type="button" class="chip" data-days="${p}" aria-pressed="${state.days === p}">${p} dias</button>`).join("")}</div><button type="button" class="chip adm-icone adm-atualiza" data-atualiza aria-label="Atualizar os números" title="Atualizar os números">${ICON.atualiza}</button></div>`;
  }
  // Barra lateral (desktop): todos os grupos e abas à vista.
  function lateral() {
    const atual = TAB_GROUP[state.tab];
    return GROUPS.map(([id, label, abas]) => `<div class="adm-side-grupo${atual === id ? " is-atual" : ""}">
        <p class="adm-side-titulo">${iconeGrupo(id)}<span>${esc(label)}</span></p>
        <ul>${abas.map(([t, l]) => `<li><button type="button" data-tab="${t}"${state.tab === t ? ' aria-current="page"' : ""}>${esc(l)}</button></li>`).join("")}</ul>
      </div>`).join("");
  }

  function onClick(e) {
    const t = e.target.closest("button, a");
    if (!t || !root.contains(t)) return;
    if (t.hasAttribute("data-entrar")) {
      // O login volta pra cá depois de entrar (o login.js lê a chave).
      try { localStorage.setItem("tcg-login-return", "/admin"); } catch (err) { /* sem storage: volta pro início */ }
      return;
    }
    if (t.hasAttribute("data-retry")) {
      (document.getElementById("admBody") || root).innerHTML = `<p class="empty-state">Carregando…</p>`;
      render();
      return;
    }
    if (t.hasAttribute("data-atualiza")) {
      // Cada RPC fica em cache enquanto o painel está aberto; sem isto, ver o
      // número de agora era recarregar a página (e perder a aba e o período).
      state.cache = {};
      state.falha = {};
      state.errors = undefined;
      render();
      return;
    }
    if (t.dataset.group) {
      const g = GROUPS.find((x) => x[0] === t.dataset.group);
      if (g && TAB_GROUP[state.tab] !== g[0]) go(g[2][0][0]);
    } else if (t.dataset.tab) {
      if (t.dataset.tab !== state.tab) go(t.dataset.tab);
    } else if (t.dataset.grupoErro) {
      state.grupoErro = t.dataset.grupoErro;
      state.pages.erros = 1;
      if (state.tab === "geral") { state.aparelho = "todos"; go("qualidade"); }
      else render(true);
    } else if (t.dataset.aparelho) {
      state.aparelho = t.dataset.aparelho;
      state.pages.erros = 1;
      render(true);
    } else if (t.dataset.metrica) {
      state.metrica = t.dataset.metrica;
      render(true);
    } else if (t.dataset.pct) {
      state.pct = t.dataset.pct === "1";
      render(true);
    } else if (t.dataset.areaFiltro) {
      state.areaFiltro = t.dataset.areaFiltro;
      render(true);
    } else if (t.dataset.equipe) {
      try { localStorage.setItem(EQUIPE, t.dataset.equipe); } catch (err) { /* sem storage, nada a fazer */ }
      render(true);
    } else if (t.dataset.notaDel) {
      if (!window.confirm("Apagar este marco?")) return;
      escreve("admin_nota_delete", { p_id: Number(t.dataset.notaDel) }, ["notas"]);
    } else if (t.dataset.denAcao) {
      const { denAcao, denTipo, denAlvo, denDono } = t.dataset;
      const sel = t.closest(".adm-den").querySelector("[data-den-motivo]");
      const motivo = denAcao !== "recusar" && sel.value;
      const aviso = motivo ? ` A pessoa vai ver o motivo: ${MOTIVO_DEN[motivo]}.` : " A pessoa não vai ser avisada.";
      const pergunta = { recusar: "Recusar? As denúncias abertas deste alvo se fecham e nada muda.", tirar: `Tirar este link do ar? Dá para devolver depois.${aviso}`,
        suspender: `Suspender a conta${denDono ? ` ${denDono}` : ""}? O perfil e todos os links dela saem do ar. Dá para liberar depois.${aviso}` }[denAcao];
      if (!window.confirm(pergunta)) return;
      escreve("admin_denuncia_decide", Object.assign({ p_tipo: denTipo, p_alvo: denAlvo, p_acao: denAcao }, motivo ? { p_motivo: motivo } : {}), ["denuncias"])
        .then((ok) => { if (ok !== true) window.alert("Não gravou. A denúncia já foi decidida, a conta é de admin ou o banco não respondeu."); });
    } else if (t.dataset.denVolta) {
      escreve("admin_denuncia_desfaz", { p_que: t.dataset.denVolta, p_id: t.dataset.denId }, ["denuncias"]);
    } else if (t.dataset.lojaDel) {
      const [dia, loja, metrica] = t.dataset.lojaDel.split("|");
      if (!window.confirm("Apagar este número?")) return;
      escreve("admin_app_loja_save", { p_dia: dia, p_loja: loja, p_metrica: metrica, p_valor: null }, ["plataformas"]);
    } else if (t.dataset.days) {
      state.days = Number(t.dataset.days) || 30;
      state.pages = {};
      render();
    } else if (t.dataset.page) {
      const id = t.dataset.page;
      state.pages[id] = (state.pages[id] || 1) + Number(t.dataset.dir || 0);
      const box = root.querySelector(`[data-paged="${CSS.escape(id)}"]`);
      if (box) box.innerHTML = pagedInner(id);
    } else if (t.dataset.csv) {
      t.disabled = true;
      exportaLoja(t.dataset.csv).finally(() => { t.disabled = false; });
    } else if (t.hasAttribute("data-print")) {
      imprimeKit();
    } else if (t.dataset.campDel) {
      if (!window.confirm("Apagar este custo anotado?")) return;
      escreve("admin_campaign_delete", { p_id: Number(t.dataset.campDel) }, ["campaigns"]);
    } else if (t.dataset.portalRevoke) {
      if (!window.confirm("Revogar este link? A loja deixa de ver o painel na hora.")) return;
      escreve("admin_partner_link_revoke", { p_id: Number(t.dataset.portalRevoke) }, ["partners"]);
    } else if (t.dataset.portalCopy) {
      const url = t.dataset.portalCopy;
      const ok = () => { t.textContent = "Copiado"; setTimeout(() => { t.textContent = "Copiar link"; }, 1500); };
      // Sem clipboard (http, permissão negada): caixa "copie daqui".
      const manual = () => shared.caixaDeTexto && shared.caixaDeTexto({ titulo: "Copie o link", valor: url, leitura: true });
      try { navigator.clipboard.writeText(url).then(ok, manual); } catch (err) { manual(); }
    }
  }
  // Escrita no painel (custo de campanha, link de loja): chama a RPC, joga
  // fora o cache das RPCs afetadas e repinta.
  async function escreve(nome, body, invalida) {
    const r = await shared.adminRpc(nome, 0, body);
    Object.keys(state.cache).forEach((k) => { if (invalida.some((i) => k.indexOf(`${i}:`) === 0)) delete state.cache[k]; });
    await render();
    return r;
  }
  function onSubmit(e) {
    const f = e.target;
    if (f.matches("[data-camp-form]")) {
      e.preventDefault();
      const valor = Number(String(f.valor.value || "").replace(/\./g, "").replace(",", "."));
      if (!f.fonte.value.trim() || !(valor >= 0)) return;
      escreve("admin_campaign_save", { p_fonte: f.fonte.value, p_campanha: f.campanha.value, p_valor: valor, p_nota: f.nota.value || null }, ["campaigns"]);
    } else if (f.matches("[data-nota-form]")) {
      e.preventDefault();
      const texto = String(f.texto.value || "").trim();
      if (!f.dia.value || !texto) return;
      escreve("admin_nota_save", { p_dia: f.dia.value, p_texto: texto, p_tipo: f.tipo.value }, ["notas"]);
    } else if (f.matches("[data-loja-form]")) {
      e.preventDefault();
      const bruto = String(f.valor.value || "").trim();
      // "1.234,5" (pt) e "1234.5" viram o mesmo número; em branco apaga.
      const valor = bruto === "" ? null : Number(bruto.indexOf(",") >= 0 ? bruto.replace(/\./g, "").replace(",", ".") : bruto);
      if (!f.dia.value || (valor !== null && !(valor >= 0))) return;
      escreve("admin_app_loja_save", { p_dia: f.dia.value, p_loja: f.loja.value, p_metrica: f.metrica.value, p_valor: valor }, ["plataformas"]).then((ok) => {
        const box = root.querySelector("[data-loja-msg]");
        if (!box) return;
        box.hidden = false;
        box.textContent = ok === true ? (valor === null ? "Apagado." : "Salvo.") : "Não salvou: confira o dia (não pode ser no futuro) e o valor (nota até 5, travamentos até 100%).";
      });
    } else if (f.matches("[data-portal-form]")) {
      e.preventDefault();
      shared.adminRpc("admin_partner_link_create", 0, { p_loja: f.loja.value, p_rotulo: f.rotulo.value || null }).then((token) => {
        Object.keys(state.cache).forEach((k) => { if (k.indexOf("partners:") === 0) delete state.cache[k]; });
        render().then(() => {
          const box = root.querySelector("[data-portal-novo]");
          if (box && typeof token === "string") {
            box.hidden = false;
            box.innerHTML = `Link criado — mande só pra quem deve ver: <code>${esc(`${location.origin}/parceiro?t=${token}`)}</code>`;
          }
        });
      });
    }
  }
  // O retrato diário parou de 16 a 21/12/2026 sem ninguém ver, e a foto da
  // coleção de um dia perdido não volta. 48 h de folga: a tarefa tenta às
  // 00h05 e às 12h05, e um tropeço só não é parada.
  function retratoParado(saude, agora = Date.now()) {
    const dia = saude && saude.metrics_ultimo;
    if (!dia || agora - new Date(`${dia}T00:00:00-03:00`).getTime() < 48 * 3600e3) return "";
    return `<p class="adm-banner"><strong>O retrato diário parou em ${esc(dataBR(dia))}.</strong> A curva de crescimento fica sem os dias seguintes. Abrir Visão geral › Crescimento refaz as visitas; se voltar a parar, o motivo está em <code>cron.job_run_details</code>, no Supabase.</p>`;
  }
  function go(tab) {
    state.tab = tab;
    try { history.replaceState(null, "", `#${tab}`); } catch (err) { /* ignora */ }
    render();
  }

  function onChange(e) {
    const s = e.target;
    if (s.matches && s.matches("select[data-nav]") && s.value && s.value !== state.tab) go(s.value);
    else if (s.matches && s.matches("select[data-metrica-sel]")) { state.metrica = s.value; render(true); }
  }

  // `suave` = repinta a aba com o que já está em cache (trocar a métrica do
  // gráfico, o filtro de área, Número | %), sem o "Carregando…" piscar e a
  // página pular.
  let seq = 0, avisoEquipe = false;
  async function render(suave) {
    const my = ++seq;
    if (!document.getElementById("admBody")) {
      // 1ª pintura: a admin_dashboard decide se é admin e se o banco está no
      // 20260914a (senão cai no painel legado). Falha NÃO é "não é admin"
      // (2026-10-31): o barrado diz o motivo de verdade.
      // Aba que não usa o painel geral abre pela consulta DELA (2026-12-21):
      // toda admin_* devolve null pra quem não é admin, então a resposta dela
      // já prova o acesso. Sem resposta, decide a admin_dashboard, como sempre.
      const suas = NEEDS[state.tab] || ["dash"];
      const d = (suas.indexOf("dash") < 0 && await need(suas[0])) || await need("dash");
      if (my !== seq) return;
      if (d === undefined) {
        const old = await shared.adminRpc("analytics_summary", 30);
        root.innerHTML = old ? renderLegado(old) : barrado(state.falha.dash);
        return;
      }
      if (!d) {
        root.innerHTML = barrado(state.falha.dash);
        return;
      }
      root.innerHTML = `<div class="adm-shell"><nav class="adm-side" id="admSide" aria-label="Painéis do admin"></nav><div class="adm-main"><div class="adm-toolbar" id="admToolbar"></div><div id="admBody" class="adm-body"></div><p class="admin-note" id="admNote"></p></div></div>`;
      let quadro = 0;
      window.addEventListener("resize", () => { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(ajustaKit); });
      // O navegador em que o painel abre é do dono: a 1ª vez, ele deixa de
      // contar nas estatísticas sozinho (Técnico › Medição desfaz).
      try {
        if (localStorage.getItem(EQUIPE) == null) { localStorage.setItem(EQUIPE, "1"); avisoEquipe = true; }
      } catch (err) { /* sem storage, segue contando */ }
    }
    document.getElementById("admToolbar").innerHTML = nav();
    const lado = document.getElementById("admSide");
    lado.innerHTML = lateral();
    // 30 abas não cabem na altura da tela: a lateral rola sozinha até a aba
    // aberta quando ela está fora de vista (a lateral é a referência do
    // offsetTop, por ser sticky).
    const aberta = lado.querySelector("[aria-current]");
    if (aberta && (aberta.offsetTop < lado.scrollTop || aberta.offsetTop + aberta.offsetHeight > lado.scrollTop + lado.clientHeight)) {
      lado.scrollTop = Math.max(0, aberta.offsetTop - lado.clientHeight / 3);
    }
    const body = document.getElementById("admBody");
    // Mesma aba, outros números (trocou o período, clicou em atualizar): o
    // desenho de antes fica na tela, apagado, até o novo chegar — o
    // "Carregando…" fazia a página encolher e pular a cada troca. Aba
    // diferente limpa: conteúdo de uma aba sob o título de outra confunde.
    if (!suave) {
      if (body.dataset.aba === state.tab && body.firstElementChild) body.classList.add("is-recarregando");
      else body.innerHTML = `<p class="empty-state">Carregando…</p>`;
    }
    body.setAttribute("aria-busy", "true");
    paginaDoKit(state.tab === "parceiros");

    if (state.tab === "qualidade" && state.errors === undefined) {
      // null (não undefined) também sem a RPC no banco: undefined aqui é "ainda não buscou".
      shared.adminRpc("error_summary", 7).then((errs) => { state.errors = errs || null; if (state.tab === "qualidade") render(); });
    }
    const keys = NEEDS[state.tab] || ["dash"];
    // A saúde da medição vem junto em toda aba: alarme (evento que parou de
    // chegar) aparece em cima de qualquer tela, não só em Técnico › Medição.
    // Ela não segura a aba (2026-12-21): a frio leva quase 5 s, e o alarme
    // entra em cima quando chega.
    const pedeSaude = need("health");
    // O kit de parceiros espera também o wordmark (um SVG pequeno, em cache).
    const [vals] = await Promise.all([Promise.all(keys.map(need)), state.tab === "parceiros" ? carregaMarca() : null]);
    if (my !== seq) return;           // trocou de aba/período no meio
    const reserva = RESERVA[state.tab];
    const planoB = reserva && !vals[0] ? await need(reserva) : null;
    if (my !== seq) return;
    body.removeAttribute("aria-busy");
    body.classList.remove("is-recarregando");
    body.dataset.aba = state.tab;
    escondeDica();
    const data = {};
    keys.forEach((k, i) => { data[k] = vals[i]; });
    if (reserva) data[reserva] = planoB;
    const opcionais = OPCIONAIS[state.tab] || [];
    const faltam = keys.filter((k) => data[k] === undefined && opcionais.indexOf(k) < 0);
    const falhou = keys.filter((k) => data[k] === null && opcionais.indexOf(k) < 0);
    if (faltam.length) body.innerHTML = pendente(faltam);
    else if (falhou.length) body.innerHTML = `<p class="empty-state">Não consegui carregar esta aba — ${esc(falhou.map((k) => `${k}: ${motivo(state.falha[k])}`).join("; "))}. ${deNovo}</p>`;
    else {
      let saude = state.cache[`health:${state.days}`];
      const aviso = (tab) => {
        const alarmes = saude && Array.isArray(saude.alvos) ? saude.alvos.filter((a) => a.alerta) : [];
        return (alarmes.length && tab !== "medicao"
          ? `<p class="adm-banner"><strong>${alarmes.length === 1 ? "Um evento parou" : `${alarmes.length} eventos pararam`} de chegar</strong> nas últimas 48h — normalmente é medição quebrada, não falta de uso. <button type="button" class="chip adm-mini" data-tab="medicao">Ver em Medição</button></p>`
          : "") + retratoParado(saude);
      };
      // Denúncia aberta também: as lojas de app pedem resposta, e ninguém abre
      // Usuários › Denúncias por acaso.
      const avisoDen = (den, tab) => {
        const n = tab !== "denuncias" && den && den.abertas ? den.abertas.length : 0;
        return n ? `<p class="adm-banner"><strong>${n === 1 ? "Há 1 denúncia aberta." : `Há ${esc(fmt(n))} denúncias abertas.`}</strong> <button type="button" class="chip adm-mini" data-tab="denuncias">Ver as denúncias</button></p>` : "";
      };
      let den = state.cache[`denuncias:${state.days}`];
      const daEquipe = avisoEquipe
        ? `<p class="adm-banner adm-banner-info">Este navegador deixou de contar nas estatísticas — é o seu, e com o tráfego de hoje o dono navegando aparecia nos números. Pra voltar a contar (testar um evento em produção): Técnico › Medição › Este navegador.</p>`
        : "";
      avisoEquipe = false;
      const pinta = (tab) => daEquipe + aviso(tab) + avisoDen(den, tab) + RENDER[tab](data);
      const tab = state.tab;
      if (tab === "sets") state.metaPendente = true;
      // Aba que quebra ao desenhar (dado num formato que ela não espera) não
      // pode deixar o painel parado em "Carregando…": mostra o erro e segue.
      try { body.innerHTML = pinta(tab); } catch (err) {
        body.innerHTML = `<p class="adm-banner">Esta aba não conseguiu desenhar: <code>${esc(err && err.message)}</code>. As outras seguem funcionando.</p>`;
        setTimeout(() => { throw err; });   // vai pro rastreio de erros como qualquer outro
        return;
      }
      ajustaKit();
      if (!saude) pedeSaude.then((s) => {
        if (!s || my !== seq) return;
        saude = s;                    // o próximo desenho da aba já sai com ele
        body.insertAdjacentHTML("afterbegin", aviso(tab));
      });
      if (den === undefined && tab !== "denuncias") need("denuncias").then((x) => {
        if (!x || my !== seq) return;
        den = x;
        body.insertAdjacentHTML("afterbegin", avisoDen(den, tab));
      });
      // A consulta de assinaturas é mais lenta. Deixe o painel navegável
      // e compartilhe a consulta e o cache com a aba Qualidade.
      if (tab === "geral" && data.pulso && !state.cache[`erros:${state.days}`]) {
        need("erros").then((er) => {
          if (my !== seq) return;
          const zona = body.querySelector("[data-diagnostico]");
          if (zona) zona.innerHTML = diagnosticoResumo(er);
        });
      }
      // Nomes das cartas chegam depois (catálogo estático): pinta com id e
      // repinta com nome, sem segurar a aba esperando o catálogo.
      resolveNames(cartasDaAba(tab, data), tab === "sets" ? 2000 : 400).then((novo) => {
        if (tab === "sets") state.metaPendente = false;
        if ((novo || tab === "sets") && my === seq && state.tab === tab) { body.innerHTML = pinta(tab); ajustaKit(); }
      });
    }
    const d = state.cache[`dash:${state.days}`];
    document.getElementById("admNote").textContent = d
      ? `Atualizado em ${new Date(d.generated_at).toLocaleString("pt-BR")} · janela de ${d.days} dias desde ${new Date(d.since).toLocaleDateString("pt-BR")}. "Gente" = pageview com JS executado, user-agent de navegador e sem webdriver; visitantes contam uuid anônimo first-party (só com consentimento de medição), logados contam a conta pelo JWT. O Cloudflare Web Analytics mede o resto: navegador, Core Web Vitals e o tráfego que nem chega a rodar JS.${equipe() ? " Este navegador não conta nas estatísticas (Técnico › Medição)." : ""}`
      : "";
  }
  // ── Dica dos gráficos (2026-11-10) ───────────────────────────────────────
  // Todo gráfico já escrevia o número exato num <title> — que o navegador
  // mostra depois de um segundo parado no mouse e NUNCA no toque: no
  // celular, nenhum gráfico do painel dizia quanto valia uma barra. Aqui o
  // mesmo texto vira uma dica própria, na hora, no mouse e no dedo. Um
  // ouvinte só, delegado: gráfico novo ganha a dica sem mexer aqui. O texto
  // entra por textContent (vem de dado: nome de campanha, origem, país).
  const ONDE_DICA = ".admin-chart, .adm-treemap, .adm-mapa, .adm-calor, .adm-matriz, .adm-seg-bar, .adm-spark, .adm-kit-area";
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

  // Ouvintes desde o início (antes só depois do portão): o "Tentar de novo" e
  // o "entre" do barrado também são cliques no root.
  root.addEventListener("click", onClick);
  root.addEventListener("submit", onSubmit);
  root.addEventListener("change", onChange);
  // Trocar o #aba no endereço (colar um link, voltar) com o painel já aberto
  // não recarrega a página: sem isto a tela ficava na aba de antes. O go()
  // usa replaceState, que não dispara este evento.
  window.addEventListener("hashchange", () => { const t = abaDoEndereco(); if (t && t !== state.tab) go(t); });
  render();
})();
