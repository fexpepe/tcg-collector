// Popup do coletor de vendas: escolhe a lista, liga e pausa cada loja, mostra
// o progresso e exporta os três .txt que a CLI lê
// (node scripts/precos-vendas.mjs <pasta> --prefixo <prefixo>).
const N = globalThis.SLVNucleo;
const ST = chrome.storage.local;
const FONTES = Object.keys(N.LOJAS);
const $ = (id) => document.getElementById(id);
const NL = String.fromCharCode(10);

const msg = (texto, erro) => { $("msg").textContent = texto || ""; $("msg").classList.toggle("erro", !!erro); };
const ha = (ms) => {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 60 ? s + " s" : s < 3600 ? Math.round(s / 60) + " min" : Math.round(s / 3600) + " h";
};
const hoje = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};
// Nome de pasta que o chrome.downloads aceita (sem barra, sem "..").
const limpaNome = (s) => String(s || "").trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+|[.-]+$/g, "");

const le = () => ST.get(["lista", "opcoes", ...FONTES.flatMap((f) => ["quer:" + f, "estado:" + f])]);

// --- As três lojas ---
for (const f of FONTES) {
  const li = $("tplLoja").content.firstElementChild.cloneNode(true);
  li.id = "loja-" + f;
  li.querySelector(".nome").textContent = N.LOJAS[f].nome + " · " + N.LOJAS[f].mercado;
  li.querySelector(".liga").addEventListener("click", async () => {
    const q = (await ST.get("quer:" + f))["quer:" + f] || {};
    await liga([f], !q.rodar);
  });
  li.querySelector(".aba").addEventListener("click", () => chrome.runtime.sendMessage({ op: "abre", fonte: f, foco: true }));
  $("lojas").appendChild(li);
}

// Ligar: primeiro a aba (o servico.js registra qual é a da loja), depois a
// ordem de rodar; assim outra aba da mesma loja não pega a coleta.
async function liga(fontes, sim) {
  const { lista } = await ST.get("lista");
  if (sim && !lista) return msg("escolha a lista de cartas primeiro", true);
  const refazZeros = $("refaz").checked;
  // 130point: varredura do termo em fatias de data, a não ser que a opção
  // peça a busca carta por carta (só ela alcança antes de jan/2026).
  const porCarta = $("porCarta").checked;
  for (const f of fontes) {
    if (sim) {
      const ok = await chrome.runtime.sendMessage({ op: "abre", fonte: f });
      if (!ok) { msg("não consegui abrir a aba do " + N.LOJAS[f].nome, true); continue; }
      await ST.set({ ["quer:" + f]: { rodar: true, refazZeros, porCarta: !!(N.LOJAS[f].datas && porCarta), desde: Date.now() } });
    } else {
      await ST.set({ ["quer:" + f]: { rodar: false } });
    }
  }
  msg(sim ? "rodando: pode fechar o popup e minimizar o Chrome" : "pausado");
}

async function pinta() {
  const t = await le();
  const lista = t.lista;
  $("listaNome").textContent = lista ? lista.nome || "lista sem nome" : "nenhuma lista";
  $("listaInfo").textContent = lista
    ? lista.cartas.length + " cartas" + (lista.sets.length ? " · " + lista.sets.length + (lista.sets.length === 1 ? " set" : " sets") : "") + (lista.prefixo ? " · " + lista.prefixo : "")
    : "o .json que o lista.mjs gera";
  if (!$("pasta").value && lista) $("pasta").value = limpaNome(lista.nome);
  $("refaz").checked = !!(t.opcoes && t.opcoes.refazZeros);
  $("porCarta").checked = !!(t.opcoes && t.opcoes.porCarta);
  let algum = false;
  for (const f of FONTES) {
    const q = t["quer:" + f] || {}, e = t["estado:" + f] || {};
    const li = $("loja-" + f);
    const daLista = !!(lista && e.coleta === lista.id);
    const total = lista ? lista.cartas.length : 0, feitas = daLista ? e.feitas || 0 : 0;
    // Loja que varre o termo (Yahoo): as cartas só ficam prontas no fim, então
    // a barra mostra as páginas enquanto a varredura anda. No 130point por
    // fatias, os dias já cobertos da janela que o filtro alcança.
    const varrendo = daLista && e.paginas && feitas < total;
    const fatiando = daLista && e.diasAlvo;
    li.querySelector(".barra span").style.width = fatiando ? Math.min(100, (100 * e.dias) / e.diasAlvo) + "%" : varrendo ? (100 * e.pagina) / e.paginas + "%" : total ? (100 * feitas) / total + "%" : "0";
    li.querySelector(".conta").textContent = fatiando ? e.dias + "/" + e.diasAlvo + " dias" : varrendo ? "pág. " + e.pagina + "/" + e.paginas : total ? feitas + "/" + total : "";
    const partes = [];
    if (q.rodar) partes.push(e.texto || "abrindo");
    else if (daLista && (e.fase === "fim" || e.fase === "erro")) partes.push(e.texto);
    else partes.push("pausado");
    if (q.rodar && e.vivo && Date.now() - e.vivo > 3 * 60000) partes.push("sem sinal há " + ha(e.vivo));
    if (daLista && e.ultima) partes.push("última " + e.ultima);
    if (daLista && e.zeros) partes.push(e.zeros + " com 0 sem confirmação");
    li.querySelector(".estado").textContent = partes.join(" · ");
    li.dataset.fase = q.rodar ? e.fase || "esperando" : daLista && (e.fase === "fim" || e.fase === "erro") ? e.fase : "parado";
    li.querySelector(".liga").textContent = q.rodar ? "Pausar" : feitas ? "Continuar" : "Iniciar";
    li.querySelector(".liga").disabled = !lista;
    algum = algum || !!q.rodar;
  }
  $("iniciarTodas").disabled = !lista;
  $("pausarTodas").disabled = !algum;
  $("recomecar").disabled = !lista || algum;
  const bytes = await ST.getBytesInUse(null);
  $("uso").textContent = (bytes / 1048576).toFixed(1) + " MB guardados";
}

$("iniciarTodas").addEventListener("click", () => liga(FONTES, true));
$("pausarTodas").addEventListener("click", () => liga(FONTES, false));
const opcoes = () => ST.set({ opcoes: { refazZeros: $("refaz").checked, porCarta: $("porCarta").checked } });
$("refaz").addEventListener("change", opcoes);
$("porCarta").addEventListener("change", opcoes);

// --- A lista ---
$("arquivo").addEventListener("change", async () => {
  const arq = $("arquivo").files[0];
  $("arquivo").value = "";
  if (!arq) return;
  try {
    const l = N.leLista(await arq.text());
    l.id = N.idDaLista(l.cartas);
    if (!l.nome) l.nome = arq.name.split(".").slice(0, -1).join(".") || arq.name;
    const t = await le();
    const rodando = FONTES.some((f) => (t["quer:" + f] || {}).rodar);
    if (t.lista && t.lista.id !== l.id && rodando) return msg("pause as três lojas antes de trocar a lista", true);
    await ST.set({ lista: l });
    $("pasta").value = limpaNome(l.nome);
    msg(t.lista && t.lista.id === l.id ? "a mesma lista: a coleta continua de onde parou" : "lista nova: " + l.cartas.length + " cartas");
  } catch (e) {
    msg("lista inválida: " + e.message, true);
  }
  pinta();
});

// --- Exportar ---
// Uma linha por carta, no formato que a CLI lê (nucleo.js → S.exporta). As
// lojas saem juntas (S.exportaLojas): a reimpressão vendida numa conta na
// outra. O download é da extensão, não do site: o bloqueio de downloads
// automáticos seguidos do Chrome não vale aqui.
$("exportar").addEventListener("click", async () => {
  const tudo = await ST.get(null);
  const lista = tudo.lista;
  if (!lista) return msg("escolha a lista de cartas primeiro", true);
  const nome = limpaNome($("pasta").value) || "coleta";
  const pasta = nome + "-" + hoje();
  const col = N.criaColeta(lista.cartas, lista.perfil);
  const agora = Date.now();
  const feitos = [];
  const dbs = {};
  for (const f of FONTES) {
    const db = {};
    for (const c of col.cards) {
      const e = tudo[N.chaveCarta(lista.id, f, c.k)];
      if (e) db[c.k] = e;
    }
    if (Object.keys(db).length) dbs[f] = db;
  }
  const textos = col.exportaLojas(dbs, agora);
  for (const f of Object.keys(dbs)) {
    const n = Object.keys(dbs[f]).length;
    const texto = textos[f] + NL;
    try {
      await chrome.downloads.download({
        url: "data:text/plain;charset=utf-8," + encodeURIComponent(texto),
        filename: "precos-vendas/" + pasta + "/" + f + ".txt",
        conflictAction: "overwrite",
        saveAs: false,
      });
      feitos.push(f + " (" + n + ")");
    } catch (e) {
      return msg("o download do " + f + " falhou: " + e.message, true);
    }
  }
  if (!feitos.length) return msg("nenhuma loja tem carta buscada nesta lista ainda", true);
  $("depois").hidden = false;
  $("depoisPasta").textContent = "precos-vendas/" + pasta;
  $("comando").textContent = "node scripts/precos-vendas.mjs data/vintage/precos-vendas/" + pasta + " --prefixo " + (lista.prefixo || "<prefixo>");
  msg("baixados: " + feitos.join(", "));
});

// --- Limpeza ---
$("limpar").addEventListener("click", async () => {
  const tudo = await ST.get(null);
  const id = tudo.lista && tudo.lista.id;
  const velhas = Object.keys(tudo).filter((k) => k.startsWith("c:") && k.split(":")[1] !== id);
  if (!velhas.length) return msg("não há dados de outras listas");
  if (!confirm("Apagar " + velhas.length + " buscas de listas que não são a atual? Exporte antes se ainda precisar delas.")) return;
  await ST.remove(velhas);
  msg(velhas.length + " buscas apagadas");
  pinta();
});
$("recomecar").addEventListener("click", async () => {
  const tudo = await ST.get(null);
  const lista = tudo.lista;
  if (!lista) return;
  const delas = Object.keys(tudo).filter((k) => k.startsWith("c:" + lista.id + ":"));
  if (!confirm("Apagar as " + delas.length + " buscas desta lista e começar do zero nas três lojas?")) return;
  await ST.remove([...delas, ...FONTES.map((f) => "estado:" + f)]);
  msg("lista zerada: Iniciar começa da primeira carta");
  pinta();
});

chrome.storage.onChanged.addListener(() => pinta());
setInterval(pinta, 5000);
pinta();
