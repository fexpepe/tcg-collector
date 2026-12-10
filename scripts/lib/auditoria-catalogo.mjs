// Auditoria de catálogo por jogo (2026-12-09): as conferências que acharam os
// erros do Naruto Card Game 2002–2006 (docs/naruto-card-game/), escritas uma
// vez e ligadas por configuração (scripts/data/auditoria-catalogo.json), pra
// rodar de novo nele e, quando alguém quiser, em outro jogo vintage.
//
// Só lê: não muda carta nenhuma. Cada achado tem um nível:
//   erro  — o catálogo contradiz ele mesmo ou a lista oficial (a mesma imagem
//           em dois números, miniatura de outro número, número repetido no set,
//           total do set que não bate, número fora da lista oficial). O teste
//           (tests/auditoria-catalogo.test.mjs) exige zero no Naruto CG.
//   aviso — pede conferência humana, não é erro por si (dia 01 na data, carta
//           sem imagem, set sem data, carta sem raridade).
//   info  — o mapa que ajuda a conferir (o mesmo número em mais de um set,
//           o mesmo nome em números diferentes).
//
// Configuração de um jogo (as chaves são opcionais, menos `jogo`):
//   jogo          diretório do catálogo (data/<jogo>/cards.js)
//   filtro        { campo: valor } que a carta precisa ter (ex.: vintageLine)
//   setIds        regex do setId (alternativa ou complemento ao filtro)
//   altId         regex do id da carta que é o SEGUNDO desenho de um número
//                 (não conta no total do set nem como número repetido)
//   imagemNumero  [{ regex, tipos }]: o arquivo da imagem diz o número (a
//                 miniatura da TV Tokyo, o scan do tcg-db); `regex` tem dois
//                 grupos (letra, número) e `tipos` leva a letra ao prefixo
//   listaOficial  { arquivo, caminho }: números da lista oficial, num JSON;
//                 `caminho` é "a.*.b.*.c" (o * percorre a lista)
//   setsSemTotal  regex dos setIds cujo total não é conferido (promos)
//   setsTotalComAlt  regex dos setIds em que o segundo desenho CONTA no total:
//                 no produto especial a reimpressão de arte nova é carta do
//                 produto; no volume o total oficial conta números
//   foraDaListaAceitos  regex dos números que estão de propósito fora da lista
//                 oficial (vêm de outra fonte oficial; o motivo fica no JSON)

// Número de carta sem zero à esquerda: "忍-007" e "忍-7" são o mesmo.
export function normNumero(n) {
  return String(n || "").trim().replace(/-0+(\d)/g, "-$1");
}

// Os valores de um JSON por um caminho "a.*.b" (o * entra em cada item).
export function valoresDoCaminho(obj, caminho) {
  let atuais = [obj];
  for (const parte of String(caminho || "").split(".").filter(Boolean)) {
    const prox = [];
    for (const v of atuais) {
      if (v == null) continue;
      if (parte === "*") { if (Array.isArray(v)) prox.push(...v); else if (typeof v === "object") prox.push(...Object.values(v)); }
      else if (Object.prototype.hasOwnProperty.call(Object(v), parte)) prox.push(v[parte]);
    }
    atuais = prox;
  }
  return atuais;
}

export function cartasDoEscopo(cards, cfg) {
  const filtro = (cfg && cfg.filtro) || {};
  const setIds = cfg && cfg.setIds ? new RegExp(cfg.setIds) : null;
  return (cards || []).filter((c) => c && Object.entries(filtro).every(([k, v]) => c[k] === v) && (!setIds || setIds.test(String(c.setId || ""))));
}

// O número que o arquivo da imagem diz, ou "" quando nenhuma regra casa.
export function numeroDaImagem(image, regras) {
  const url = decodeURIComponent(String(image || ""));
  for (const { regex, tipos } of regras || []) {
    const m = new RegExp(regex).exec(url);
    if (!m) continue;
    const tipo = (tipos || {})[m[1]];
    if (tipo) return `${tipo}-${Number(m[2])}`;
  }
  return "";
}

export function auditaCatalogo(cards, cfg, { listaOficial } = {}) {
  const achados = [];
  const acha = (nivel, regra, msg, ids) => achados.push({ nivel, regra, msg, ids: ids || [] });
  const escopo = cartasDoEscopo(cards, cfg);
  const altId = cfg && cfg.altId ? new RegExp(cfg.altId) : null;
  const ehAlt = (c) => Boolean(altId && altId.test(String(c.id)));
  const semTotal = cfg && cfg.setsSemTotal ? new RegExp(cfg.setsSemTotal) : null;
  const totalComAlt = cfg && cfg.setsTotalComAlt ? new RegExp(cfg.setsTotalComAlt) : null;
  const aceitos = cfg && cfg.foraDaListaAceitos ? new RegExp(cfg.foraDaListaAceitos) : null;

  // Por set
  const porSet = new Map();
  for (const c of escopo) {
    if (!porSet.has(c.setId)) porSet.set(c.setId, []);
    porSet.get(c.setId).push(c);
  }
  const sets = [];
  for (const [setId, lista] of porSet) {
    const numeros = lista.filter((c) => !ehAlt(c)).map((c) => normNumero(c.number));
    const total = lista[0].setTotal;
    const data = String(lista[0].setReleaseDate || "");
    const semImagem = lista.filter((c) => !c.image).length;
    const semRaridade = lista.filter((c) => !c.rarity).length;
    sets.push({ setId, nome: lista[0].set, cartas: lista.length, numeros: new Set(numeros).size, total, data, semImagem, semRaridade });
    // Número repetido no set (o segundo desenho tem id -alt e não conta)
    const vistos = new Map();
    for (const c of lista) {
      if (ehAlt(c)) continue;
      const n = normNumero(c.number);
      if (vistos.has(n)) acha("erro", "numero-repetido-no-set", `${setId}: ${c.number} aparece mais de uma vez`, [vistos.get(n), c.id]);
      else vistos.set(n, c.id);
    }
    // Total do set: conta números, não desenhos (menos onde a config diz)
    const contados = totalComAlt && totalComAlt.test(setId) ? lista.length : new Set(numeros).size;
    if (!(semTotal && semTotal.test(setId)) && Number.isFinite(Number(total)) && Number(total) > 0 && contados !== Number(total)) {
      acha("erro", "total-do-set", `${setId}: ${contados} ${contados === lista.length && totalComAlt && totalComAlt.test(setId) ? "cartas" : "números"} no catálogo, total ${total}`, []);
    }
    // O total de cada carta é o mesmo do set
    const totais = new Set(lista.map((c) => c.setTotal));
    if (totais.size > 1) acha("erro", "total-divergente", `${setId}: cartas com totais diferentes (${[...totais].join(", ")})`, []);
    if (/^\d{4}-\d{2}-01$/.test(data)) acha("aviso", "data-dia-01", `${setId}: data ${data} — dia 01 costuma ser marcador; a fonte dá o dia?`, []);
    if (!data) acha("aviso", "set-sem-data", `${setId}: sem data de lançamento`, []);
    if (semImagem) acha("aviso", "sem-imagem", `${setId}: ${semImagem} de ${lista.length} sem imagem`, lista.filter((c) => !c.image).map((c) => c.id));
    if (semRaridade) acha("aviso", "sem-raridade", `${setId}: ${semRaridade} de ${lista.length} sem raridade`, []);
  }

  // A mesma imagem em números diferentes
  const porImagem = new Map();
  for (const c of escopo) {
    if (!c.image) continue;
    if (!porImagem.has(c.image)) porImagem.set(c.image, []);
    porImagem.get(c.image).push(c);
  }
  for (const [image, lista] of porImagem) {
    const numeros = new Set(lista.map((c) => normNumero(c.number)));
    if (numeros.size > 1) acha("erro", "imagem-repetida", `a mesma imagem em ${[...numeros].join(", ")}: ${image}`, lista.map((c) => c.id));
  }

  // O arquivo da imagem diz outro número
  for (const c of escopo) {
    const n = numeroDaImagem(c.image, cfg && cfg.imagemNumero);
    if (n && n !== normNumero(c.number)) acha("erro", "imagem-de-outro-numero", `${c.number} (${c.id}) usa a imagem do ${n}`, [c.id]);
  }

  // Número fora da lista oficial (só os tipos que a lista cobre)
  if (listaOficial && listaOficial.length) {
    const oficiais = new Set(listaOficial.map(normNumero));
    const tiposDaLista = new Set([...oficiais].map((n) => n.replace(/-\d+.*$/, "")));
    for (const c of escopo) {
      const n = normNumero(c.number);
      if (tiposDaLista.has(n.replace(/-\d+.*$/, "")) && !oficiais.has(n) && !(aceitos && aceitos.test(n))) acha("erro", "fora-da-lista-oficial", `${c.number} (${c.id}) não está na lista oficial`, [c.id]);
    }
    const doCatalogo = new Set(escopo.map((c) => normNumero(c.number)));
    const faltam = [...oficiais].filter((n) => !doCatalogo.has(n));
    if (faltam.length) acha("erro", "falta-no-catalogo", `${faltam.length} números da lista oficial sem carta: ${faltam.slice(0, 20).join(", ")}`, []);
  }

  // Mapa: o mesmo número em mais de um set; o mesmo nome em números diferentes
  const setsDoNumero = new Map();
  for (const c of escopo) {
    const n = normNumero(c.number);
    if (!setsDoNumero.has(n)) setsDoNumero.set(n, new Set());
    setsDoNumero.get(n).add(c.setId);
  }
  for (const [n, s] of setsDoNumero) if (s.size > 1) acha("info", "numero-em-varios-sets", `${n}: ${[...s].join(", ")}`, []);
  const numerosDoNome = new Map();
  for (const c of escopo) {
    const nome = String(c.nameJp || c.name || "").trim();
    if (!nome) continue;
    if (!numerosDoNome.has(nome)) numerosDoNome.set(nome, new Set());
    numerosDoNome.get(nome).add(normNumero(c.number));
  }
  for (const [nome, ns] of numerosDoNome) if (ns.size > 1) acha("info", "nome-em-varios-numeros", `${nome}: ${[...ns].join(", ")}`, []);

  const conta = (nivel) => achados.filter((a) => a.nivel === nivel).length;
  return { cartas: escopo.length, sets: sets.sort((a, b) => String(a.setId).localeCompare(String(b.setId), "en", { numeric: true })), achados, erros: conta("erro"), avisos: conta("aviso") };
}

export function relatorioMarkdown(nome, r) {
  const linhas = [`# Auditoria do catálogo — ${nome}`, "", `${r.cartas} cartas em ${r.sets.length} sets · ${r.erros} erro(s) · ${r.avisos} aviso(s)`, ""];
  linhas.push("| set | nome | cartas | números | total | data | sem imagem | sem raridade |", "|---|---|---:|---:|---:|---|---:|---:|");
  for (const s of r.sets) linhas.push(`| ${s.setId} | ${String(s.nome || "").replace(/\|/g, "/")} | ${s.cartas} | ${s.numeros} | ${s.total ?? ""} | ${s.data} | ${s.semImagem} | ${s.semRaridade} |`);
  for (const nivel of ["erro", "aviso", "info"]) {
    const lista = r.achados.filter((a) => a.nivel === nivel);
    if (!lista.length) continue;
    linhas.push("", `## ${nivel === "erro" ? "Erros" : nivel === "aviso" ? "Avisos" : "Mapa (informativo)"} (${lista.length})`, "");
    for (const a of lista) linhas.push(`- \`${a.regra}\` ${a.msg}`);
  }
  return linhas.join("\n") + "\n";
}
