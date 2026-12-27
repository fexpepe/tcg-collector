// O /admin 2.0 (2026-12-25): a porta de entrada e o mapa das páginas.
//
// Antes, /admin abria a tela mais pesada de todas (cinco consultas ao banco) ao
// lado de uma lista de 34 abas. Agora:
//   /admin                      o Painel: acessos em 3, 7 ou 30 dias, o que
//                               precisa de atenção e um cartão por categoria;
//   /admin/<categoria>[/<tela>] uma página por assunto, só com as telas dele.
//
// O Painel faz UMA consulta (admin_painel, 20261225a), que devolve uma foto pronta:
// o banco a refaz a cada 30 min. A última foto fica no navegador, então a segunda
// visita pinta na hora e atualiza por trás. As telas de análise (o arquivo das abas,
// 280 KB) e as do site descem só quando a categoria abre.
//
// Divisão de trabalho: aqui ficam o endereço, o cabeçalho, o período, os avisos e o
// Painel. Quem desenha o corpo de cada tela é um dos dois "motores", que se
// registram em window.SleevuAdminTelas (.uso = análise de uso, .site = o site).
//
// Pra IA e pra script: window.SleevuAdmin.dados("precos") devolve o que a tela usa
// (docs/ADMIN.md tem o mapa tela → endereço → fonte).
//
// Texto em pt fixo — é uma página interna.
(function () {
  "use strict";

  // ── O mapa das páginas ────────────────────────────────────────────────────
  // Duas perguntas diferentes, dois lados: "uso" é sobre gente (a análise), "site"
  // é sobre o próprio site (o catálogo, os preços, as rotinas). A 1ª tela de cada
  // categoria é o endereço dela (/admin/precos).
  // Tela nova = uma linha aqui + o desenho no motor do lado dela. O id da tela não
  // muda de nome: é o que o link antigo (/admin#id) usa.
  const CATEGORIAS = [
    { id: "acessos", lado: "uso", nome: "Acessos", desc: "Quem entra, de onde e o que abre.",
      abas: [["geral", "Resumo"], ["crescimento", "Crescimento"], ["audiencia", "Audiência"], ["areas", "Áreas do site"], ["paginas", "Todas as páginas"], ["caminhos", "Caminhos"]] },
    { id: "divulgacao", lado: "uso", nome: "Divulgação", desc: "Canais, campanhas, blog e o kit para parceiros.",
      abas: [["canais", "Canais"], ["campanhas", "Campanhas"], ["blog", "Blog"], ["parceiros", "Para parceiros"]] },
    { id: "usuarios", lado: "uso", nome: "Usuários", desc: "Contas, coleções, segmentos e denúncias.",
      abas: [["usuarios", "Perfil"], ["colecoes", "Maiores coleções"], ["segmentos", "Segmentos"], ["denuncias", "Denúncias"]] },
    { id: "engajamento", lado: "uso", nome: "Engajamento", desc: "Quem volta, onde desiste e o que usa.",
      abas: [["retencao", "Retenção"], ["funil", "Funil"], ["scanner", "Scanner"], ["tempo", "Tempo de uso"], ["produto", "Produto"], ["experimentos", "Experimentos"]] },
    { id: "jogos", lado: "uso", nome: "Jogos e procura", desc: "Os jogos mais vistos e o que se busca.",
      abas: [["jogos", "Jogos"], ["conteudo", "Coleções"], ["demanda", "Demanda"], ["sets", "Sets"]] },
    { id: "catalogo", lado: "site", nome: "Catálogo", desc: "Cartas por jogo e onde falta imagem.",
      abas: [["catalogo", "Por jogo"], ["semimagem", "Sem imagem"]] },
    { id: "precos", lado: "site", nome: "Preços", desc: "Quando cada jogo atualizou e o que falta.",
      abas: [["precos", "Atualização"], ["coletas", "Coletas do vintage"], ["sempreco", "Sem preço"]] },
    { id: "lojas", lado: "site", nome: "Lojas e parceiros", desc: "Cliques para lojas, portal e vitrine.",
      abas: [["lojas", "Lojas"], ["portal", "Portal da loja"], ["anuncios", "Vitrine"]] },
    { id: "app", lado: "site", nome: "App", desc: "Web e app, versões e lojas de apps.",
      abas: [["plataformas", "Web e app"], ["versoes", "Versões do app"], ["lojasapp", "Lojas de apps"]] },
    { id: "saude", lado: "site", nome: "Saúde técnica", desc: "Erros, rotinas, banco, robôs e medição.",
      abas: [["qualidade", "Erros"], ["rotinas", "Rotinas"], ["banco", "Banco"], ["robos", "Robôs"], ["medicao", "Medição"], ["marcos", "Marcos"]] }
  ];
  const LADOS = [["uso", "Quem usa o site"], ["site", "O site"]];
  // Telas que o motor do SITE desenha; as outras são da análise de uso.
  const DO_SITE = ["catalogo", "semimagem", "precos", "coletas", "sempreco", "rotinas", "banco"];
  // Telas em que o período não muda nada: o seletor some.
  // As coletas usam o período: a fila é por visitantes.
  const SEM_PERIODO = DO_SITE.filter((a) => a !== "coletas").concat("marcos", "denuncias", "campanhas");
  const CAT_DA_ABA = {}, NOME_DA_ABA = {};
  CATEGORIAS.forEach((c) => c.abas.forEach(([a, nome]) => { CAT_DA_ABA[a] = c; NOME_DA_ABA[a] = nome; }));
  const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // Tela → endereço, e o caminho de volta. Endereço que não existe cai no Painel;
  // o link de antes (/admin#robos) vira o endereço novo.
  function endereco(aba) {
    const c = tem(CAT_DA_ABA, aba) ? CAT_DA_ABA[aba] : null;
    if (!c) return "/admin";
    return c.abas[0][0] === aba ? `/admin/${c.id}` : `/admin/${c.id}/${aba}`;
  }
  function rota(caminho, hash) {
    const [, idCat, idAba] = String(caminho || "").replace(/^\/+|\/+$/g, "").replace(/^admin\.html/, "admin").split("/");
    const cat = CATEGORIAS.find((c) => c.id === idCat);
    if (cat) {
      const aba = (cat.abas.find((a) => a[0] === idAba) || cat.abas[0])[0];
      return { cat, aba, url: endereco(aba) };
    }
    const antiga = String(hash || "").replace(/^#/, "");
    if (tem(CAT_DA_ABA, antiga)) return { cat: CAT_DA_ABA[antiga], aba: antiga, url: endereco(antiga) };
    return { cat: null, aba: null, url: "/admin" };
  }

  // ── Contas do Painel (puras: tests/admin-painel.test.mjs) ─────────────────
  const HORA = 3600e3, DIA = 24 * HORA;
  const plural = (n, um, varios) => (n === 1 ? um : varios);
  const doDia = (d) => new Date(`${String(d).slice(0, 10)}T00:00:00-03:00`).getTime();
  const diaBR = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || "")); return m ? `${m[3]}/${m[2]}` : "—"; };
  function haQuanto(ms) {
    const min = Math.max(0, Math.round(ms / 60000));
    if (min < 1) return "agora";
    if (min < 60) return `há ${min} min`;
    if (min < 48 * 60) return `há ${Math.round(min / 60)} h`;
    return `há ${Math.round(min / 1440)} dias`;
  }
  // Quantos dias de calendário entre um dia (2026-12-24) e agora, em Brasília.
  function diasAtras(dia, agora) {
    const t = doDia(dia);
    return Number.isFinite(t) ? Math.max(0, Math.floor((agora - t) / DIA)) : null;
  }

  // Preço por jogo, em três grupos: o que o build atualiza sozinho todo dia, o que
  // é coletado à mão (vintage, por venda real) e o que não tem fonte nenhuma.
  // "Parado" sai da última vez em que algum preço MUDOU: quando a busca de preço
  // falha, o build segue verde com o preço de ontem, e ninguém percebia. Jogo
  // pequeno passa dias sem mudar por natureza (o Rush of Ikorr fica três).
  function precosPorJogo(retrato, agora) {
    const g = { auto: [], coleta: [], sem: [] };
    ((retrato && retrato.jogos) || []).forEach((j) => {
      if (j.coletas) { g.coleta.push(j); return; }
      if (!j.comPreco || !j.mudou) { g.sem.push(j); return; }
      const dias = j.mudou.ultima ? diasAtras(j.mudou.ultima, agora) : null;
      const folga = j.comPreco >= 2000 ? 3 : 10;
      g.auto.push(Object.assign({ dias, parado: dias == null || dias > folga }, j));
    });
    return g;
  }

  // O que precisa de atenção, do mais grave pro mais leve, e o que foi conferido e
  // está em dia. Cada item aponta a tela que explica.
  function atencao(d) {
    const f = d.foto || {}, agora = d.agora || Date.now(), itens = [], emDia = [];
    // O que a foto conta vale pra hora em que ela foi tirada, não pra agora: a guardada no
    // navegador aparece antes de a nova chegar, e fica na tela se o login venceu. Em
    // 2026-12-27, uma de dois dias antes acusou "Nenhum evento chega há 47 h" com a medição
    // funcionando.
    const tirada = new Date(f.gerado_em || agora).getTime();
    const poe = (grave, texto, aba, detalhe) => itens.push({ grave: !!grave, texto, aba, detalhe: detalhe || "" });
    const confere = (nome, faz) => { const antes = itens.length; faz(); if (itens.length === antes) emDia.push(nome); };

    if (f.medicao) confere("medição", () => {
      const p = f.medicao.paradas || [];
      if (p.length) poe(true, p.length === 1 ? `O evento ${p[0]} parou de chegar` : `${p.length} eventos pararam de chegar`, "medicao", "Nada nas últimas 48 h. Costuma ser medição quebrada, não falta de uso.");
      const ult = f.medicao.ultimo_evento ? new Date(f.medicao.ultimo_evento).getTime() : null;
      if (ult && tirada - ult > 6 * HORA) poe(true, `Nenhum evento chega ${haQuanto(tirada - ult)}`, "medicao", "O site parou de medir, ou o banco parou de aceitar.");
      // O retrato diário parou de 16 a 21/12/2026 sem ninguém ver. 48 h de folga: a
      // tarefa tenta às 00h05 e às 12h05, e um tropeço só não é parada.
      const dia = f.medicao.metrics_ultimo;
      if (dia && tirada - doDia(dia) >= 48 * HORA) poe(false, `O retrato diário parou em ${diaBR(dia)}`, "crescimento", "A curva de crescimento fica sem os dias seguintes. Abrir Crescimento refaz as visitas.");
    });
    if (f.denuncias) confere("denúncias", () => {
      const n = Number(f.denuncias.abertas) || 0, g = Number(f.denuncias.graves) || 0;
      if (n) poe(g > 0, n === 1 ? "Há 1 denúncia aberta" : `Há ${n} denúncias abertas`, "denuncias", g ? `${g} ${plural(g, "grave", "graves")}. As lojas de app pedem resposta.` : "As lojas de app pedem resposta.");
    });
    if (d.retrato) confere("preços", () => {
      const ates = (d.retrato.jogos || []).map((j) => j.mudou && j.mudou.ate).filter(Boolean).sort();
      const ate = ates[ates.length - 1];
      if (ate && diasAtras(ate, agora) > 2) {
        poe(true, `O build completo não roda desde ${diaBR(ate)}`, "rotinas", "Sem ele não entram preço nem carta nova.");
        return;
      }
      const parados = precosPorJogo(d.retrato, agora).auto.filter((j) => j.parado);
      if (parados.length) poe(parados.length > 3, `Preço parado em ${parados.length === 1 ? parados[0].nome : `${parados.length} jogos`}`, "precos",
        parados.length === 1 ? `Nenhum preço mudou ${parados[0].dias == null ? "nos últimos 60 dias" : `há ${parados[0].dias} dias`}.` : parados.slice(0, 3).map((j) => j.nome).join(", ") + (parados.length > 3 ? "…" : "."));
    });
    if (f.banco && f.banco.cota) confere("banco", () => {
      const p = f.banco.bytes / f.banco.cota;
      if (p >= 0.8) poe(p >= 0.92, `O banco está ${Math.round(100 * p)}% cheio`, "banco", "No teto do plano grátis, o Supabase passa o banco para somente leitura.");
    });
    if (d.deploy && d.deploy.teto) confere("arquivos", () => {
      const p = d.deploy.arquivos / d.deploy.teto;
      if (p >= 0.93) poe(p >= 0.95, `O site está com ${d.deploy.arquivos.toLocaleString("pt-BR")} arquivos`, "rotinas", `O teto do Cloudflare Pages é ${d.deploy.teto.toLocaleString("pt-BR")}; acima dele o deploy para.`);
    });
    if (d.rotinas && d.rotinas.length) confere("rotinas", () => {
      d.rotinas.filter((r) => r.estado === "falhou" || r.estado === "atrasada").forEach((r) => {
        poe(r.essencial, r.estado === "falhou" ? `Falhou: ${r.nome}` : `Atrasada: ${r.nome}`, "rotinas", r.ultima ? `Última rodada ${haQuanto(agora - r.ultima.t)}.` : "");
      });
    });
    itens.sort((a, b) => Number(b.grave) - Number(a.grave));
    return { itens, emDia };
  }

  // ── Rotinas do GitHub ─────────────────────────────────────────────────────
  // O repositório é público, então a API responde sem chave (60 pedidos por hora por
  // IP; o cache de 20 min mantém bem abaixo). [arquivo, evento, nome, quando roda,
  // atraso tolerado em horas (0 = roda por push, não atrasa), essencial].
  const REPO = "fexpepe/tcg-collector";
  const ROTINAS = [
    ["deploy.yml", "schedule", "Build completo", "todo dia, 3h20", 30, 1],
    ["deploy.yml", "push", "Publicação do site", "a cada mudança na main", 0, 1],
    ["ci.yml", "push", "Testes da main", "a cada mudança na main", 0, 1],
    // Pedida a cada 30 min; medido em 2026-12-25, o GitHub atrasa e roda a cada 4 a 8 h
    // (numa semana ruim, 21 h). Com o limite de 6 h, seria alarme falso todo dia.
    ["uptime.yml", "schedule", "Site no ar", "pedida a cada 30 min; o GitHub roda a cada 4 a 8 h", 24, 1],
    ["healthcheck.yml", "schedule", "Checagem da produção", "todo dia, 7h", 30, 1],
    ["copia-banco.yml", "schedule", "Cópia do banco", "todo dia, 4h20", 30, 1],
    ["mirror-images.yml", "schedule", "Espelho de imagens", "todo dia, 11h", 30, 0],
    ["push-wishlist.yml", "schedule", "Aviso de queda dos Desejos", "segunda, 6h", 8 * 24, 0],
    ["cacar-logos-set.yml", "schedule", "Caça-logos de set", "segunda, 7h40", 8 * 24, 0],
    ["app-nativo.yml", "push", "Compilação do app", "quando o app muda na main", 0, 0]
  ];
  // Rodada cancelada foi atropelada pela seguinte (a fila do deploy): não é falha.
  function leRotina(def, runs, agora) {
    const [arquivo, evento, nome, quando, horas, essencial] = def;
    const lista = (runs || []).filter((r) => r.conclusion !== "cancelled" && r.conclusion !== "skipped").map((r) => ({
      ok: r.status !== "completed" ? null : r.conclusion === "success",
      t: new Date(r.run_started_at || r.created_at).getTime(),
      ms: r.status === "completed" ? Math.max(0, new Date(r.updated_at) - new Date(r.run_started_at || r.created_at)) : null,
      url: r.html_url, titulo: String(r.display_title || "").slice(0, 140)
    }));
    const pronta = lista.find((r) => r.ok !== null) || null;
    let estado = "sem";
    if (pronta) estado = pronta.ok ? "ok" : "falhou";
    if (pronta && horas && agora - lista[0].t > horas * HORA) estado = "atrasada";
    return { arquivo, evento, nome, quando, essencial: !!essencial, estado, ultima: pronta, rodando: !!(lista[0] && lista[0].ok === null), historico: lista.slice(0, 10) };
  }

  // Linha do tempo do Painel: a janela (coluna) contra a anterior (tracejado).
  // pontos = [{ rot, v, ant, eixo }]: `eixo` é o texto embaixo, só onde cabe.
  function graficoJanela(pontos, opts, G) {
    const o = Object.assign({ w: 640, h: 220, aria: "" }, opts || {});
    const n = pontos.length;
    if (!n) return `<p class="admin-empty">Sem dados no período.</p>`;
    const P = { l: 38, r: 4, t: 10, b: 22 }, iw = o.w - P.l - P.r, ih = o.h - P.t - P.b, bw = iw / n;
    const max = G.niceMax(Math.max(1, ...pontos.map((p) => Math.max(p.v || 0, p.ant || 0))));
    const y = (v) => P.t + ih - (Math.max(0, v) / max) * ih, cx = (i) => P.l + (i + 0.5) * bw;
    const grade = G.marcasDoEixo(max).map((v) => `<line x1="${P.l}" x2="${o.w - P.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="adm-grid"/><text x="${P.l - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="adm-axis">${G.esc(G.compacto(v))}</text>`).join("");
    const larg = Math.max(1.5, Math.min(28, bw - 2));
    const colunas = pontos.map((p, i) => {
      if (p.v == null) return "";
      const topo = y(p.v), alt = P.t + ih - topo, r = Math.min(3, larg / 2, alt);
      const x = cx(i) - larg / 2;
      return alt > 0 ? `<path d="M${x.toFixed(1)} ${(P.t + ih).toFixed(1)}V${(topo + r).toFixed(1)}q0 ${-r} ${r} ${-r}h${(larg - 2 * r).toFixed(1)}q${r} 0 ${r} ${r}V${(P.t + ih).toFixed(1)}z" class="pnl-col"/>` : "";
    }).join("");
    const linha = pontos.some((p) => p.ant != null) ? `<path d="${pontos.map((p, i) => (p.ant == null ? "" : `${i && pontos[i - 1].ant != null ? "L" : "M"}${cx(i).toFixed(1)} ${y(p.ant).toFixed(1)}`)).join("")}" class="pnl-antes"/>` : "";
    const eixo = pontos.map((p, i) => (p.eixo ? `<text x="${cx(i).toFixed(1)}" y="${o.h - 5}" text-anchor="middle" class="adm-axis">${G.esc(p.eixo)}</text>` : "")).join("");
    // A área da dica é a coluna inteira, não a barra: com 72 horas cada barra tem 6 px.
    const alvos = pontos.map((p, i) => `<rect x="${(P.l + i * bw).toFixed(1)}" y="${P.t}" width="${bw.toFixed(1)}" height="${ih}" class="pnl-alvo"><title>${G.esc(`${p.rot}: ${p.v == null ? "ainda não" : G.fmt(p.v)}${p.ant == null ? "" : ` · antes: ${G.fmt(p.ant)}`}`)}</title></rect>`).join("");
    return `<div class="admin-chart pnl-grafico"><svg viewBox="0 0 ${o.w} ${o.h}" role="img" aria-label="${G.esc(o.aria)}">${grade}${colunas}${linha}${eixo}${alvos}</svg></div>`;
  }
  // Os pontos do gráfico a partir da foto: 3 dias = 72 horas (de seis em seis no
  // eixo), 7 e 30 = um ponto por dia. `chave`: 0 = visitantes, 1 = páginas.
  function pontosDaFoto(f, dias) {
    if (dias === 3 && Array.isArray(f.horas) && f.horas.length) {
      const base = doDia(f.hoje) - 5 * DIA;
      return Array.from({ length: 72 }, (_, i) => {
        const h = f.horas[i + 72], a = f.horas[i], hora = i % 24, dia = new Date(base + (i + 72) * HORA - 3 * HORA).toISOString();
        return { rot: `${diaBR(dia)}, ${hora}h`, v: h ? h[0] : null, ant: a ? a[0] : null, eixo: hora === 0 ? diaBR(dia) : hora % 6 === 0 ? `${hora}h` : "" };
      });
    }
    const s = f.serie || [], agora = s.slice(-dias), antes = s.slice(-2 * dias, -dias);
    const passo = dias > 20 ? 5 : 1;
    return agora.map((p, i) => ({ rot: diaBR(p.day), v: Number(p.visitantes) || 0, ant: antes.length === agora.length ? Number(antes[i].visitantes) || 0 : null, eixo: (agora.length - 1 - i) % passo === 0 ? diaBR(p.day) : "" }));
  }

  window.SleevuAdmin = { CATEGORIAS, ROTINAS, DO_SITE, SEM_PERIODO, REPO, endereco, rota, atencao, precosPorJogo, leRotina, graficoJanela, pontosDaFoto, haQuanto, diasAtras, diaBR };

  // ── Página ────────────────────────────────────────────────────────────────
  const shared = window.TCGShared, G = window.TCGAdminCharts;
  const elTopo = document.getElementById("adminTopo"), elHub = document.getElementById("adminHub");
  if (!shared || !G || !elTopo || !elHub) return;
  const { esc, fmt, pct, deltaChip, compacto } = G;
  const elAviso = document.getElementById("adminAviso");
  const MOTOR = { uso: document.getElementById("adminRoot"), site: document.getElementById("adminSite") };
  // Caminho escrito inteiro de propósito: o deploy troca pelo nome com hash.
  const ARQUIVO = { uso: "src/admin.js", site: "src/admin-site.js" };
  const telas = window.SleevuAdminTelas = window.SleevuAdminTelas || {};
  const CHAVE_FOTO = "sleevu-admin-foto-v1", CHAVE_DIAS = "sleevu-admin-dias", CHAVE_ROTINAS = "sleevu-admin-rotinas-v1", EQUIPE = "sleevu-equipe-v1";
  const lembra = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem storage, segue sem memória */ } return null; };

  const est = {
    dias: [3, 7, 30, 90].indexOf(lembra(CHAVE_DIAS)) >= 0 ? lembra(CHAVE_DIAS) : 7,
    rota: null, foto: null, falha: null, buscando: null, retrato: undefined, deploy: undefined, rotinas: null, equipe: false
  };
  const diasDoPainel = () => (est.dias === 90 ? 30 : est.dias);

  const svg = (d, t) => `<svg viewBox="0 0 24 24" width="${t || 20}" height="${t || 20}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
  const ICONE = {
    acessos: `<path d="M3 13h4v8H3zM10 8h4v13h-4zM17 3h4v18h-4z"/>`,
    divulgacao: `<path d="M3 11v3a1 1 0 0 0 1 1h3l8 5V5L7 10H4a1 1 0 0 0-1 1z"/><path d="M18.5 9a4.5 4.5 0 0 1 0 7"/>`,
    usuarios: `<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>`,
    engajamento: `<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>`,
    jogos: `<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>`,
    catalogo: `<rect x="3" y="7" width="12" height="15" rx="2"/><path d="M8 7V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-4"/>`,
    precos: `<path d="M12 2v20"/><path d="M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>`,
    lojas: `<path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6"/><circle cx="10" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/>`,
    app: `<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>`,
    saude: `<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>`,
    volta: `<path d="M15 18l-6-6 6-6"/>`, vai: `<path d="M9 18l6-6-6-6"/>`,
    atualiza: `<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>`,
    copia: `<rect x="9" y="9" width="12" height="12" rx="1"/><path d="M5 15H3V3h12v2"/>`,
    alerta: `<path d="M12 3L2 20h20z"/><path d="M12 10v4M12 17v.01"/>`,
    certo: `<path d="M4 12l5 5L20 6"/>`
  };
  const jogoNome = (g) => { try { return shared.gameLabel ? shared.gameLabel(g) : g; } catch (e) { return g; } };
  const CANAL = { direto: "acesso direto", busca: "busca (Google…)", social: "redes sociais", ia: "IA (ChatGPT…)", site: "outros sites", campanha: "campanha", pago: "anúncio pago" };

  // ── Dados ─────────────────────────────────────────────────────────────────
  // Falha em palavras (a mesma régua das abas).
  function motivo(r) {
    if (!r) return "sem resposta";
    if (r.code === "57014") return "o banco passou do tempo-limite (57014)";
    if (r.code === "rede") return "sem conexão";
    if (r.st === 401 || r.code === "sessao") return "a sessão expirou";
    return `HTTP ${r.st}${r.code ? ` · ${r.code}` : ""}`;
  }
  // A cópia no navegador é da CONTA: sem sessão, ou com outra, ela não aparece.
  const conta = () => { const u = shared.currentUser && shared.currentUser(); return u ? u.id : null; };
  function fotoGuardada() {
    const c = lembra(CHAVE_FOTO), eu = conta();
    if (c && c.foto && c.uid && c.uid === eu) return c.foto;
    if (c && c.uid !== eu) try { localStorage.removeItem(CHAVE_FOTO); } catch (e) { /* ignora */ }
    return null;
  }
  // A foto do banco. `agora` = refaz na hora (o botão Atualizar). Uma busca por vez.
  function buscaFoto(agora) {
    if (est.buscando) return est.buscando;
    est.buscando = (async () => {
      let r = await shared.adminChamada("admin_painel", agora ? { p_agora: true } : {});
      // Foto velha = a tarefa do banco parou: pede uma nova na hora.
      if (r.v && !agora && (r.v.ocupado || Date.now() - new Date(r.v.gerado_em) > 65 * 60e3)) {
        const n = await shared.adminChamada("admin_painel", { p_agora: true });
        if (n.v && !n.v.ocupado) r = n;
      }
      if (r.v && r.v.ocupado) r = { st: 503, code: "a foto está sendo tirada agora" };
      if (r.st === 404) r = await fotoSemMigracao();
      est.falha = r.v ? null : r;
      if (r.v) {
        est.foto = r.v;
        if (!r.v.parcial) lembra(CHAVE_FOTO, { uid: conta(), foto: r.v });
        confirmou();
      } else if (r.st >= 200 && r.st < 300) {
        est.foto = null;
        try { localStorage.removeItem(CHAVE_FOTO); } catch (e) { /* ignora */ }
      }
      return r;
    })().finally(() => { est.buscando = null; });
    return est.buscando;
  }
  // Sem a 20261225a no banco: monta a janela escolhida com as consultas que já
  // existem (é o que a tela antiga fazia, e demora como ela).
  async function fotoSemMigracao() {
    const days = diasDoPainel();
    const [pu, geo] = await Promise.all([shared.adminChamada("admin_pulso", { days }), shared.adminChamada("admin_geo", { days })]);
    if (!pu.v) return pu;
    const m = pu.v.movimento || {}, tres = (l) => (l || []).map((x) => [x.k, x.a, x.b]);
    const antes = est.foto && est.foto.parcial ? est.foto.janelas : {}, s = pu.v.serie || [];
    const foto = {
      parcial: true, hoje: s.length ? s[s.length - 1].day : new Date().toISOString().slice(0, 10), serie: s, gerado_em: pu.v.generated_at || new Date().toISOString(),
      janelas: Object.assign({}, antes, { [days]: {
        atual: pu.v.atual || {}, anterior: pu.v.anterior || {}, canais: tres(m.canais), plataformas: tres(m.plataformas), jogos: tres(m.jogos).filter((x) => x[0] !== "hub"),
        paises: ((geo.v && geo.v.paises) || []).map((p) => [p.co, p.visitantes, p.visitantes_ant]), paises_comparam: !!(geo.v && geo.v.cobertura && geo.v.cobertura.comparavel)
      } })
    };
    Promise.all([shared.adminChamada("admin_health", {}), shared.adminChamada("admin_denuncias", {})]).then(([h, d]) => {
      if (h.v) foto.medicao = { paradas: (h.v.alvos || []).filter((a) => a.alerta).map((a) => a.alvo), metrics_ultimo: h.v.metrics_ultimo };
      if (d.v) foto.denuncias = { abertas: (d.v.abertas || []).length, graves: 0 };
      if (est.foto === foto) pinta();
    });
    return { st: 200, v: foto };
  }
  // O navegador em que o painel abre é do dono: a 1ª vez, ele deixa de contar nas
  // estatísticas sozinho (Saúde técnica › Medição desfaz).
  function confirmou() {
    try {
      if (localStorage.getItem(EQUIPE) == null) { localStorage.setItem(EQUIPE, "1"); est.equipe = true; }
    } catch (e) { /* sem storage, segue contando */ }
  }
  // Arquivos do próprio site (o retrato do catálogo, o registro de coletas…). null = não veio.
  const arquivos = {};
  function arquivo(caminho) {
    // O `?sleevu_retry=1` manda o service worker buscar na rede (recuperaArquivo, no
    // sw.js): pela rota comum do data/, a 1ª abertura do dia mostrava o de ontem.
    arquivos[caminho] = arquivos[caminho] || fetch(`${caminho}?sleevu_retry=1`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    return arquivos[caminho];
  }
  const retrato = () => arquivo("data/admin-catalogo.generated.json").then((r) => (est.retrato = r));
  const deploy = () => arquivo("data/admin-deploy.generated.json").then((r) => (est.deploy = r));
  // { t, lista, erro }: as rodadas de cada rotina. Guardadas por 20 min (o Painel
  // aceita até 1 h: ele só precisa saber se alguma falhou).
  async function rotinas(maxMin) {
    const c = lembra(CHAVE_ROTINAS);
    if (c && c.lista && Date.now() - c.t < (maxMin || 20) * 60e3) { est.rotinas = c.lista; return c; }
    const busca = async (def) => {
      const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${def[0]}/runs?event=${def[1]}&branch=main&per_page=12`, { credentials: "omit", referrerPolicy: "no-referrer", headers: { accept: "application/vnd.github+json" } });
      if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? "o GitHub limitou as consultas deste IP; tente em alguns minutos" : `o GitHub respondeu ${r.status}`);
      return leRotina(def, (await r.json()).workflow_runs, Date.now());
    };
    try {
      const lista = await Promise.all(ROTINAS.map(busca)), novo = { t: Date.now(), lista };
      lembra(CHAVE_ROTINAS, novo);
      est.rotinas = lista;
      return novo;
    } catch (e) {
      if (c && c.lista) est.rotinas = c.lista;
      return { t: c ? c.t : null, lista: c ? c.lista : null, erro: String((e && e.message) || e) };
    }
  }

  // ── Cabeçalho ─────────────────────────────────────────────────────────────
  function controles() {
    const r = est.rota, opcoes = !r.cat ? [3, 7, 30] : SEM_PERIODO.indexOf(r.aba) >= 0 ? [] : [3, 7, 30, 90];
    const atual = r.cat ? est.dias : diasDoPainel();
    return `<div class="pnl-controles">
      ${opcoes.length ? `<div class="adm-period" role="group" aria-label="Período">${opcoes.map((d) => `<button type="button" class="chip" data-dias="${d}" aria-pressed="${atual === d}">${d} dias</button>`).join("")}</div>` : ""}
      <button type="button" class="chip pnl-icone" data-copia-ia aria-label="Copiar os dados desta tela para uma IA" title="Copiar os dados desta tela para uma IA">${svg(ICONE.copia, 18)}</button>
      <button type="button" class="chip pnl-icone" data-atualiza aria-label="Atualizar os números" title="Atualizar os números">${svg(ICONE.atualiza, 18)}</button>
    </div>`;
  }
  function desenhaTopo() {
    const r = est.rota;
    document.title = `${r.cat ? `${NOME_DA_ABA[r.aba]} · ${r.cat.nome} · ` : ""}Admin - Sleevu`;
    document.body.dataset.pnl = r.cat ? "categoria" : "hub";
    if (!r.cat) {
      elTopo.innerHTML = `<div class="pnl-linha"><div class="pnl-onde"><h1 tabindex="-1">Painel</h1><p class="pnl-quando" data-quando role="status"></p></div>${controles()}</div>`;
      return;
    }
    // Um seletor nativo pula direto pra qualquer tela de qualquer categoria: é a
    // lista de 40 que antes morava sempre aberta na esquerda.
    elTopo.innerHTML = `<div class="pnl-linha"><div class="pnl-onde"><a class="pnl-volta" href="/admin">${svg(ICONE.volta, 18)}Painel</a><h1 tabindex="-1">${esc(r.cat.nome)}</h1></div>
        <label class="pnl-pula"><span class="sr-only">Ir para outra tela</span><select data-pula><option value="" selected>Ir para…</option>${CATEGORIAS.map((c) => `<optgroup label="${esc(c.nome)}">${c.abas.map(([a, nome]) => `<option value="${a}">${esc(nome)}</option>`).join("")}</optgroup>`).join("")}</select></label></div>
      <div class="pnl-linha pnl-linha-abas"><nav class="pnl-abas" aria-label="Telas de ${esc(r.cat.nome)}">${r.cat.abas.map(([a, nome]) => `<a href="${endereco(a)}"${a === r.aba ? ' aria-current="page"' : ""}>${esc(nome)}</a>`).join("")}</nav>${controles()}</div>`;
  }
  // Avisos que valem em qualquer tela. No Painel eles já estão na lista de atenção;
  // nas categorias, só o que é grave e não é da própria tela.
  function desenhaAviso() {
    const linhas = [];
    if (est.equipe) linhas.push(`<p class="adm-banner adm-banner-info">Este navegador deixou de contar nas estatísticas, porque é o seu. Para voltar a contar: <a href="${endereco("medicao")}">Saúde técnica › Medição</a>.</p>`);
    if (est.rota.cat && est.foto) {
      const g = atencao({ foto: est.foto }).itens.filter((i) => i.grave && i.aba !== est.rota.aba);
      if (g.length) linhas.push(`<p class="adm-banner"><strong>${esc(g[0].texto)}.</strong> <a href="${endereco(g[0].aba)}">Ver em ${esc(NOME_DA_ABA[g[0].aba])}</a>${g.length > 1 ? ` · <a href="/admin">mais ${g.length - 1} no Painel</a>` : ""}</p>`);
    }
    elAviso.innerHTML = linhas.join("");
    elAviso.hidden = !linhas.length;
  }

  // ── O Painel ──────────────────────────────────────────────────────────────
  const KPIS = [
    ["Visitantes", "visitantes", "audiencia"], ["Páginas abertas", "pageviews", "paginas"], ["Logados", "logados", "usuarios"],
    ["Contas novas", "contas", "crescimento"], ["Cartas adicionadas", "cartas", "conteudo"], ["Cliques em loja", "cliques_loja", "lojas"]
  ];
  // Um ou dois números por cartão: o bastante pra decidir se vale abrir.
  function fatos(id, j) {
    const f = est.foto, a = (j && j.atual) || {}, r = est.retrato && est.retrato.total;
    const soma = (l) => (l || []).reduce((n, x) => n + (Number(x[1]) || 0), 0);
    const plat = (k) => soma((j ? j.plataformas || [] : []).filter((x) => k.indexOf(x[0]) >= 0));
    const hoje = (f.serie || [])[(f.serie || []).length - 1];
    switch (id) {
      case "acessos": return [[fmt(hoje && hoje.visitantes), "visitantes hoje"], [a.visitas ? (a.pageviews / a.visitas).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—", "páginas por visita"]];
      case "divulgacao": return (j ? j.canais || [] : []).slice(0, 2).map((x) => [pct(x[1], soma(j.canais)), CANAL[x[0]] || x[0]]);
      case "usuarios": return [[fmt(f.pessoas && f.pessoas.contas), "contas"], [fmt(f.pessoas && f.pessoas.colecionadores), "com coleção"]];
      case "engajamento": return [[fmt(a.ativacoes), "guardaram a 1ª carta"], [fmt(a.scans), "aberturas do scanner"]];
      case "jogos": return (j ? j.jogos || [] : []).slice(0, 2).map((x) => [fmt(x[1]), jogoNome(x[0])]);
      case "catalogo": return r ? [[compacto(r.cartas), "cartas"], [fmt(r.semImagem), "sem imagem"]] : [];
      case "precos": {
        if (!r) return [];
        const g = precosPorJogo(est.retrato, Date.now()).auto, parados = g.filter((x) => x.parado).length;
        return [[pct(r.comPreco, r.cartas), "das cartas com preço"], [`${g.length - parados} de ${g.length}`, "jogos em dia"]];
      }
      case "lojas": return [[fmt(a.cliques_loja), "cliques em loja"]];
      case "app": return [[fmt(plat(["android", "ios"])), "no app da loja"], [fmt(plat(["pwa"])), "com o site instalado"]];
      case "saude": return [[fmt(a.erros), "erros"], f.banco ? [pct(f.banco.bytes, f.banco.cota), "do banco usado"] : null].filter(Boolean);
      default: return [];
    }
  }
  function cartaoCategoria(c, j, avisos) {
    const n = avisos.filter((i) => CAT_DA_ABA[i.aba] === c).length;
    return `<a class="pnl-cat" href="${endereco(c.abas[0][0])}">
      <span class="pnl-cat-topo"><span class="pnl-cat-icone">${svg(ICONE[c.id])}</span><strong>${esc(c.nome)}</strong>${n ? `<span class="pnl-selo">${n} ${plural(n, "aviso", "avisos")}</span>` : ""}<span class="pnl-cat-vai">${svg(ICONE.vai, 18)}</span></span>
      <span class="pnl-cat-desc">${esc(c.desc)}</span>
      <span class="pnl-cat-fatos">${fatos(c.id, j).map(([v, rot]) => `<span><b>${esc(v)}</b> ${esc(rot)}</span>`).join("")}</span>
    </a>`;
  }
  function blocoAtencao(at) {
    const itens = at.itens.map((i) => `<li class="${i.grave ? "is-grave" : ""}"><a href="${endereco(i.aba)}">${svg(ICONE.alerta, 18)}<span><strong>${esc(i.texto)}</strong>${i.detalhe ? `<small>${esc(i.detalhe)}</small>` : ""}</span></a></li>`).join("");
    const dia = at.emDia.length ? `<p class="pnl-emdia">${svg(ICONE.certo, 16)}<span>${at.itens.length ? "Em dia: " : "Tudo em dia: "}${esc(at.emDia.join(", "))}.</span></p>` : "";
    return `<h2>Precisa de atenção</h2>${itens ? `<ul class="pnl-lista">${itens}</ul>` : ""}${dia}`;
  }
  function pintaPainel() {
    const f = est.foto, dias = diasDoPainel(), j = f && f.janelas && f.janelas[dias];
    const quando = elTopo.querySelector("[data-quando]");
    if (!f) {
      if (quando) quando.textContent = "";
      elHub.innerHTML = est.falha ? barrado(est.falha) : `<p class="empty-state">Carregando…</p>`;
      return;
    }
    if (quando) quando.textContent = `${est.buscando ? "Atualizando… " : ""}Números de ${haQuanto(Date.now() - new Date(f.gerado_em))}`;
    const at = atencao({ foto: f, retrato: est.retrato, deploy: est.deploy, rotinas: est.rotinas });
    const avisos = [];
    if (f.parcial) avisos.push(`<p class="adm-banner">Falta a migração <code>supabase/migrations/20261225a_admin_painel.sql</code>. Sem ela, o Painel usa as consultas antigas e demora mais para abrir.</p>`);
    if (est.falha) {
      // Login vencido não se resolve tentando de novo: a tela dizia "HTTP 0 · sessao" e só
      // tinha esse botão (2026-12-27).
      const vencido = est.falha.st === 401 || est.falha.code === "sessao";
      avisos.push(`<p class="adm-banner">Não atualizou: ${esc(motivo(est.falha))}. O que está abaixo é de ${esc(haQuanto(Date.now() - new Date(f.gerado_em)))}. ${vencido ? `<a href="/login" class="chip adm-mini" data-entrar>Entrar de novo</a>` : `<button type="button" class="chip adm-mini" data-atualiza>Tentar de novo</button>`}</p>`);
    }
    if (!j) { elHub.innerHTML = avisos.join("") + `<p class="empty-state">Carregando…</p>`; return; }
    const a = j.atual || {}, b = j.anterior || {};
    // A foto traz também quem só veio no período anterior: contando esses, o Painel dizia
    // 83 países e a Audiência, 56 (visto em produção, 25/12/2026).
    const paises = (j.paises || []).filter((p) => p[0] && p[1] > 0);
    const total = paises.reduce((n, p) => n + p[1], 0), maior = paises.length ? paises[0][1] : 0;
    elHub.innerHTML = `${avisos.join("")}
      <section class="pnl-kpis" aria-label="Acessos em ${dias} dias">${KPIS.map(([rot, k, aba]) => `<a class="pnl-kpi" href="${endereco(aba)}"><span>${esc(rot)}</span><strong>${esc(fmt(a[k]))}</strong><span class="pnl-kpi-antes">${deltaChip(a[k], b[k])}<small>antes: ${esc(fmt(b[k]))}</small></span></a>`).join("")}</section>
      <div class="pnl-meio">
        <section class="pnl-bloco pnl-mapa"><div class="pnl-bloco-topo"><h2>De onde vêm</h2><a href="${endereco("audiencia")}">Ver os ${fmt(paises.length)} países</a></div>
          <div class="pnl-mapa-corpo">${G.mapaMundo(paises.map((p) => ({ co: p[0], value: p[1], hint: j.paises_comparam ? `antes: ${fmt(p[2])}` : "" })), window.TCGMundo, { aria: `Visitantes por país em ${dias} dias` })}
          <ol class="pnl-paises">${paises.slice(0, 7).map((p) => `<li><span class="pnl-pais">${esc(G.nomePais(p[0]))}</span><b>${esc(fmt(p[1]))}</b><small>${esc(pct(p[1], total))}</small><i style="--p:${(100 * p[1] / (maior || 1)).toFixed(1)}%"></i></li>`).join("")}</ol></div></section>
        <section class="pnl-bloco pnl-serie"><div class="pnl-bloco-topo"><h2>Visitantes por ${dias === 3 && f.horas ? "hora" : "dia"}</h2><ul class="pnl-legenda"><li><i></i>${dias} dias</li><li><i class="is-antes"></i>${dias} dias anteriores</li></ul></div><div data-grafico></div></section>
        <section class="pnl-bloco pnl-atencao">${blocoAtencao(at)}</section>
      </div>
      <div class="pnl-lados">${LADOS.map(([lado, titulo]) => `<section class="pnl-lado"><h2>${esc(titulo)}</h2><div class="pnl-cats">${CATEGORIAS.filter((c) => c.lado === lado).map((c) => cartaoCategoria(c, j, at.itens)).join("")}</div></section>`).join("")}</div>`;
    desenhaGrafico();
  }
  function desenhaGrafico() {
    const alvo = elHub.querySelector("[data-grafico]");
    if (!alvo || !est.foto) return;
    // Esvazia antes de medir: com o desenho antigo dentro, a caixa nunca encolhia, e o
    // gráfico só crescia a cada mudança de tamanho da janela.
    alvo.textContent = "";
    const dias = diasDoPainel(), w = Math.max(280, Math.round(alvo.clientWidth || 600)), estreito = w < 460;
    const pts = pontosDaFoto(est.foto, dias);
    // No estreito só cabe a data; as horas ficam na dica.
    if (estreito) pts.forEach((p, i) => { if (/h$/.test(p.eixo) || (dias === 30 && (pts.length - 1 - i) % 10)) p.eixo = ""; });
    alvo.innerHTML = graficoJanela(pts, { w, h: Math.max(200, Math.round(alvo.clientHeight || 0)) || 220, aria: `Visitantes em ${dias} dias contra os ${dias} anteriores` }, G);
  }

  // Por que não abriu. Só "respondeu null" (200) é conta sem is_admin; sem sessão,
  // sessão vencida e banco fora do ar são outra coisa, e a passageira ganha o botão.
  function barrado(r) {
    const entrar = `<a href="/login" data-entrar>entre</a>`;
    if (!r || r.code === "sessao") return `<p class="empty-state">Acesso restrito — ${entrar} com a conta de admin.</p>`;
    if (r.st >= 200 && r.st < 300) return `<p class="empty-state">Acesso restrito — esta conta não é a de admin.</p>`;
    if (r.st === 401) return `<p class="empty-state">A sessão expirou — ${entrar} de novo.</p>`;
    return `<p class="empty-state">Não consegui abrir o painel: ${esc(motivo(r))}. <button type="button" class="chip adm-mini" data-atualiza>Tentar de novo</button></p>`;
  }

  // ── Navegação ─────────────────────────────────────────────────────────────
  const baixados = {};
  function baixa(src) {
    baixados[src] = baixados[src] || new Promise((ok, nao) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = ok;
      s.onerror = () => { delete baixados[src]; s.remove(); nao(new Error("o arquivo da tela não chegou")); };
      document.head.appendChild(s);
    });
    return baixados[src];
  }
  const ladoDaAba = (aba) => (DO_SITE.indexOf(aba) >= 0 ? "site" : "uso");
  function pinta() { desenhaAviso(); if (!est.rota.cat) pintaPainel(); }

  let vez = 0;
  async function mostra(foco) {
    const minha = ++vez;
    est.rota = rota(location.pathname, location.hash);
    const r = est.rota, lado = r.cat ? ladoDaAba(r.aba) : null;
    if (location.pathname.replace(/\/$/, "") !== r.url || location.hash) try { history.replaceState(null, "", r.url); } catch (e) { /* ignora */ }
    desenhaTopo();
    elHub.hidden = !!r.cat;
    ["uso", "site"].forEach((l) => {
      MOTOR[l].hidden = l !== lado;
      if (l !== lado && telas[l] && telas[l].sai) telas[l].sai();
    });
    if (foco) { window.scrollTo(0, 0); const h = elTopo.querySelector("h1"); if (h) h.focus({ preventScroll: true }); }
    pinta();
    if (!r.cat) { abrePainel(); return; }
    if (!telas[lado]) {
      MOTOR[lado].innerHTML = `<p class="empty-state">Carregando…</p>`;
      try { await baixa(ARQUIVO[lado]); } catch (e) {
        if (minha === vez) MOTOR[lado].innerHTML = `<p class="empty-state">Não consegui abrir esta tela: ${esc(e.message)}. <button type="button" class="chip adm-mini" data-atualiza>Tentar de novo</button></p>`;
        return;
      }
      if (minha !== vez) return;
    }
    if (telas[lado]) telas[lado].abre(r.aba);
    // A foto dá os avisos do topo; aqui ela não tem pressa.
    if (!est.foto) est.foto = fotoGuardada();
    if (!est.foto || Date.now() - new Date(est.foto.gerado_em) > 40 * 60e3) buscaFoto().then(() => { if (est.rota.cat) desenhaAviso(); });
    else { confirmou(); desenhaAviso(); }
  }
  function abrePainel() {
    if (!est.foto) est.foto = fotoGuardada();
    if (est.foto) { confirmou(); pinta(); }
    const velha = !est.foto || Date.now() - new Date(est.foto.gerado_em) > 5 * 60e3 || (est.foto.parcial && !est.foto.janelas[diasDoPainel()]);
    if (velha) { const p = buscaFoto(); pinta(); p.then(() => { if (!est.rota.cat) pinta(); }); }
    if (est.retrato === undefined) Promise.all([retrato(), deploy()]).then(() => { if (!est.rota.cat && est.foto) pinta(); });
    // Depois da tela pronta: as rotinas do GitHub e os arquivos das categorias.
    const calma = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
    calma(() => {
      if (!est.rotinas && conta()) rotinas(60).then(() => { if (!est.rota.cat && est.foto) pinta(); });
      Object.values(ARQUIVO).forEach((src) => {
        if (document.querySelector(`link[rel="prefetch"][href="${src}"]`)) return;
        const l = document.createElement("link");
        l.rel = "prefetch"; l.as = "script"; l.href = src;
        document.head.appendChild(l);
      });
    });
  }
  function vai(aba) {
    const url = aba ? endereco(aba) : "/admin";
    if (est.rota && est.rota.url === url) return;
    history.pushState(null, "", url);
    mostra(true);
  }
  function atualiza() {
    if (est.rota.cat) {
      const t = telas[ladoDaAba(est.rota.aba)];
      if (t) t.atualiza(); else mostra();
      return;
    }
    window.SleevuAdmin.esquece();
    est.rotinas = null;
    const p = Promise.all([buscaFoto(true), retrato(), deploy()]);
    pinta();
    p.then(() => { if (!est.rota.cat) pinta(); });
  }

  // ── Pra IA ────────────────────────────────────────────────────────────────
  // dados("precos") = o que a tela usa, em JSON. Sem tela: a foto do Painel, com a
  // lista de atenção pronta.
  async function dados(aba, dias) {
    if (!aba) {
      if (!est.foto) est.foto = fotoGuardada();
      if (!est.foto) { const r = await buscaFoto(); if (!r.v) return { erro: motivo(r) }; }
      if (est.retrato === undefined) await Promise.all([retrato(), deploy()]);
      return { foto: est.foto, site: est.retrato && est.retrato.total, atencao: atencao({ foto: est.foto, retrato: est.retrato, deploy: est.deploy, rotinas: est.rotinas }) };
    }
    if (!tem(CAT_DA_ABA, aba)) return { erro: `tela desconhecida: ${aba}`, telas: Object.keys(CAT_DA_ABA) };
    const lado = ladoDaAba(aba);
    if (!telas[lado]) await baixa(ARQUIVO[lado]);
    return telas[lado].dados(aba, dias || est.dias);
  }
  async function copiaIA(botao) {
    const r = est.rota, d = await dados(r.aba);
    const nome = r.cat ? `${r.cat.nome} › ${NOME_DA_ABA[r.aba]}` : "Painel";
    const periodo = SEM_PERIODO.indexOf(r.aba) >= 0 ? "" : ` Período: ${r.cat ? est.dias : diasDoPainel()} dias.`;
    const texto = `Dados do admin do Sleevu, tela "${nome}" (${r.url}).${periodo} O significado de cada campo está em docs/ADMIN.md.\n\n${JSON.stringify(d)}`;
    const manual = () => shared.caixaDeTexto && shared.caixaDeTexto({ titulo: "Copie os dados", valor: texto, leitura: true });
    const feito = () => {
      const antes = botao.innerHTML;
      botao.innerHTML = svg(ICONE.certo, 18);
      botao.title = "Copiado";
      setTimeout(() => { botao.innerHTML = antes; botao.title = "Copiar os dados desta tela para uma IA"; }, 1600);
    };
    try { await navigator.clipboard.writeText(texto); feito(); } catch (e) { manual(); }
  }

  // ── Ouvintes ──────────────────────────────────────────────────────────────
  const main = elTopo.closest("main");
  main.addEventListener("click", (e) => {
    const t = e.target.closest("a, button");
    if (!t) return;
    if (t.hasAttribute("data-entrar")) {
      // O login volta pra cá depois de entrar (o login.js lê a chave).
      try { localStorage.setItem("tcg-login-return", location.pathname); } catch (err) { /* sem storage: volta pro início */ }
    } else if (t.hasAttribute("data-atualiza")) atualiza();
    else if (t.hasAttribute("data-copia-ia")) copiaIA(t);
    else if (t.dataset.dias) {
      est.dias = Number(t.dataset.dias);
      lembra(CHAVE_DIAS, est.dias);
      desenhaTopo();
      if (est.rota.cat) telas[ladoDaAba(est.rota.aba)] && telas[ladoDaAba(est.rota.aba)].abre(est.rota.aba);
      else if (est.foto && est.foto.parcial && !est.foto.janelas[diasDoPainel()]) abrePainel();
      else pinta();
      const b = elTopo.querySelector(`[data-dias="${est.dias}"]`);
      if (b) b.focus({ preventScroll: true });
    } else if (t.tagName === "A" && t.origin === location.origin && /^\/admin(\/|$)/.test(t.pathname) && !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !t.target) {
      // Clique comum troca de página sem recarregar; Ctrl+clique abre outra aba.
      e.preventDefault();
      const r = rota(t.pathname, "");
      if (r.url === est.rota.url) return;
      history.pushState(null, "", r.url);
      mostra(true);
    }
  });
  main.addEventListener("change", (e) => { if (e.target.matches("select[data-pula]") && e.target.value) vai(e.target.value); });
  window.addEventListener("popstate", () => mostra(true));
  let quadro = 0;
  window.addEventListener("resize", () => { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(desenhaGrafico); });
  G.ligaDica(elHub);

  Object.assign(window.SleevuAdmin, {
    dias: () => est.dias, vai, dados, arquivo, retrato, deploy, rotinas, motivo, barrado, svg, ICONE,
    // "" = pode ver; senão, o aviso de acesso. A foto já lida (ou guardada, que é da
    // conta que está logada) basta; sem ela, a resposta do banco decide. Banco fora do
    // ar não fecha a porta: preços e rotinas não dependem dele, e é nessa hora que
    // as rotinas fazem falta (o conteúdo dessas telas já é público).
    async acesso() {
      if (!est.foto) est.foto = fotoGuardada();
      if (est.foto) return "";
      const r = await buscaFoto();
      const falhou = r.st >= 500 || r.code === "rede";
      return r.v || falhou ? "" : barrado(r);
    },
    esquece() { Object.keys(arquivos).forEach((k) => { delete arquivos[k]; }); try { localStorage.removeItem(CHAVE_ROTINAS); } catch (e) { /* ignora */ } },
    // Uma escrita mudou o que a foto conta (denúncia decidida): tira outra.
    renova: () => buscaFoto(true).then(() => pinta())
  });
  mostra();
})();
