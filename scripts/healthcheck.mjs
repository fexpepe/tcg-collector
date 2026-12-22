// Healthcheck de PRODUÇÃO (sleevu.app): valida que o site no ar está saudável —
// páginas respondem, catálogos parseiam com contagens plausíveis, preços/deltas
// publicados são JSON válido e o Supabase (leitura anônima) responde. Roda no
// GitHub Actions (healthcheck.yml, cron diário): falha que se repete derruba o
// job, e o GitHub notifica por e-mail. Sem dependências; roda local também:
//   node scripts/healthcheck.mjs
//
// Falha só conta se REPETIR: o que falhou na primeira passada roda de novo no
// fim, depois de uma pausa, e só o que falhar as duas vezes deixa o job
// vermelho — a mesma regra do uptime.yml. Motivo (2026-09-28): um pedido ao
// pricing do Magic ficou parado os 30 s do timeout enquanto os outros 50 levaram
// menos de 3 s cada, e o mesmo arquivo respondia em 0,1–0,5 s meia hora depois.
// Era soluço de rede e virou e-mail de "produção quebrada". Problema de verdade
// (404, catálogo truncado, site fora) falha nas duas e segue vermelho; o soluço
// fica no log e num aviso amarelo no run, pra ver se começar a se repetir.
//
// Thresholds são ~metade do valor real de hoje (2026-07: Pokémon ~39k precificadas,
// Lorcana 3158, One Piece 8552): pegam catálogo zerado/truncado sem alarme falso
// em flutuação normal.
const PROD = "https://sleevu.app";
const SUPABASE_URL = "https://dlnalopazitfdgnmdguu.supabase.co";
const ANON_KEY = "sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL"; // pública (RLS protege)
const PAUSA_2A_TENTATIVA_MS = 30000; // a mesma do uptime.yml

// Tudo no stdout, falha inclusive: com os ✗ no stderr, o Actions intercala os
// dois fluxos na ordem em que os lê, e o resumo de falhas chegou a sair ANTES
// do último ✓ do log.
const log = (s) => console.log(s);
const detalhe = (d) => (d === undefined ? "" : ` (${d})`);

// O que falhou na primeira passada, pra rodar de novo no fim.
const falhas = [];

// Uma verificação: `tentativa` lança o motivo da falha e devolve o detalhe que
// vai no ✓ (a contagem, por exemplo).
async function check(name, tentativa) {
  try {
    log(`  ✓ ${name}${detalhe(await tentativa())}`);
  } catch (e) {
    log(`  ✗ ${name}: ${e.message} (tenta de novo no fim)`);
    falhas.push({ name, tentativa, why: e.message });
  }
}

// Cabeçalho preparado pra uma regra de WAF pular o bot protection neste robô —
// necessário porque o Bot Fight Mode bloqueia IP de datacenter sem navegador, e o
// runner do GitHub é isso. Só funciona com Super Bot Fight Mode (Pro+): no plano
// free a ação Skip é ignorada. Ver o comentário longo no uptime.yml.
// Ausente = segue sem o cabeçalho (estado normal hoje).
const PROBE_TOKEN = process.env.UPTIME_PROBE_TOKEN || "";

// path relativo = produção; URL absoluta = usada como veio (Supabase leva a apikey).
async function get(path) {
  const url = /^https?:\/\//.test(path) ? path : PROD + path;
  const headers = url.startsWith(SUPABASE_URL)
    ? { apikey: ANON_KEY }
    : (PROBE_TOKEN ? { "x-sleevu-probe": PROBE_TOKEN } : undefined);
  return fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(30000),
    headers
  });
}

// Página HTML: status esperado + um trecho que precisa estar no corpo.
function checkPage(name, path, { status = 200, contains = "" } = {}) {
  return check(name, async () => {
    const res = await get(path);
    if (res.status !== status) throw new Error(`HTTP ${res.status} (esperado ${status})`);
    if (contains && !(await res.text()).includes(contains)) throw new Error(`corpo sem "${contains}"`);
  });
}

// Catálogo window.<var> = [...]: parseia num sandbox e valida contagem mínima.
function checkCatalog(name, path, varName, min) {
  return check(name, async () => {
    const res = await get(path);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const w = {};
    new Function("window", await res.text())(w);
    const v = w[varName];
    const n = Array.isArray(v) ? v.length : (v && typeof v === "object" ? Object.keys(v).length : 0);
    if (n < min) throw new Error(`${n} entradas (mínimo ${min})`);
    return n;
  });
}

// Catálogo de um jogo pelo MANIFEST (window.TCG_MANIFEST.sets[].count): é o
// arquivo que o site e o app carregam (modo manifest). Até 2026-11-14 o probe
// lia o cards.js cru de cada jogo, que só o modo dev local usa; a poda do
// deploy (scripts/poda-deploy.mjs) tirou o cru do ar. Conferido no dia: a
// soma dos count bate carta a carta com o cards.js nos 39 jogos, então os
// mínimos de antes valem iguais.
function checkManifest(name, path, min, { minSets = 1 } = {}) {
  return check(name, async () => {
    const res = await get(path);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const w = {};
    new Function("window", await res.text())(w);
    const sets = (w.TCG_MANIFEST && w.TCG_MANIFEST.sets) || [];
    const total = sets.reduce((s, x) => s + (x.count || 0), 0);
    if (sets.length < minSets || total < min) throw new Error(`${sets.length} sets / ${total} cartas (mínimo ${minSets}/${min})`);
    return `${sets.length} sets, ${total} cartas`;
  });
}

function checkJson(name, path, validate) {
  return check(name, async () => {
    const res = await get(path);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    const why = validate ? validate(j) : null;
    if (why) throw new Error(why);
  });
}

log(`Healthcheck ${PROD} — ${new Date().toISOString()}`);

log("\n[páginas]");
// A home e as páginas fixas são em inglês desde o passo 4 da troca de público
// (2026-12-04): o HTML já sai em inglês, sem depender do JS. A antiga home em
// inglês, /en/ (2026-11-28), leva 301 pra / (functions/en.js). O blog segue
// em português.
await checkPage("home em inglês", "/", { contains: '<html lang="en"' });
await checkPage("FAQ em inglês, com o texto no HTML", "/faq", { contains: "Frequently asked questions" });
await checkPage("/en/ (301 pra home)", "/en/", { status: 301 });
await checkPage("/en (301 pra home)", "/en", { status: 301 });
// O sitemap.xml é um ÍNDICE desde 2026-09-30 (um arquivo por tipo de página,
// ver prerender-catalog.mjs); as URLs de set moram no sitemap-sets.xml.
await checkPage("sitemap (índice)", "/sitemap.xml", { contains: "<sitemapindex" });
await checkPage("sitemap dos sets", "/sitemap-sets.xml", { contains: "/games/pokemon/base-set</loc>" });
// A árvore /games (2026-09-30): a lista de jogos, a tela de um jogo (Function
// com a vitrine), a página estática do set e a da carta (montada na borda).
await checkPage("página /games", "/games", { contains: "Pokémon TCG" });
await checkPage("tela de um jogo", "/games/star-wars-unlimited", { contains: "Star Wars: Unlimited" });
await checkPage("página de set (SEO)", "/games/pokemon/base-set", { contains: "Base Set" });
await checkPage("página de carta (borda)", "/games/pokemon/base-set/charizard-4-102", { contains: "Charizard" });
// Desde o passo 3 da troca de público (2026-12-04) a raiz de todo jogo é a
// página em inglês: o HTML do set já sai em inglês, e a variante -en de antes
// é 301 pra ela (docs/IDIOMAS.md).
await checkPage("página de set em inglês", "/games/pokemon/base-set", { contains: '<html lang="en"' });
await checkPage("variante -en do set (301 pra raiz)", "/games/pokemon/base-set-en", { status: 301 });
// Os endereços antigos seguem valendo, agora como 301 pro endereço novo.
await checkPage("set no endereço antigo (301)", "/set/base-set", { status: 301 });
await checkPage("tela de Sets no endereço antigo (301)", "/sets?game=swu", { status: 301 });
// 404 de verdade (anti soft-404): sem isto o Google indexa URL quebrada como 200.
await checkPage("404 real", "/healthcheck-caminho-inexistente", { status: 404 });
// /users/<handle> tem 404 PRÓPRIO (a Pages Function serve a shell da coleção, não
// o asset 404.html), então escapava da guarda acima: por meses respondeu 200 com
// casca vazia e o Search Console reportou soft 404. Esta linha é a guarda de volta.
await checkPage("404 real em /users", "/users/healthcheck-handle-inexistente", { status: 404 });

log("\n[catálogos]");
// Manifest: o que importa é a LISTA de sets dentro dele (Pokémon tem centenas
// de chunks entre 4 línguas), não as chaves do objeto.
await checkManifest("manifest Pokémon", "/data/manifest.generated.js", 20000, { minSets: 200 });
// Magic e Yu-Gi-Oh! nunca tiveram o cards.js no ar (grande demais; o deploy
// apaga): só o pricing era conferido. O manifest é pequeno e diz o mesmo.
// 101.007 e 46.910 cartas em 14/11/2026; o mínimo é a metade, como os outros.
await checkManifest("manifest Magic", "/data/magic/manifest.generated.js", 50000, { minSets: 300 });
await checkManifest("manifest Yu-Gi-Oh", "/data/ygo/manifest.generated.js", 23000, { minSets: 300 });
await checkManifest("manifest Lorcana", "/data/lorcana/manifest.generated.js", 1500);
await checkManifest("manifest One Piece", "/data/onepiece/manifest.generated.js", 4000);
await checkManifest("manifest Naruto", "/data/naruto/manifest.generated.js", 400);
// NARUTO CARD GAME de 2027: hoje só as promos de evento (2 cartas).
await checkManifest("manifest Naruto Card Game", "/data/narutocg/manifest.generated.js", 1);
await checkManifest("manifest Hunter x Hunter", "/data/hxh/manifest.generated.js", 30);
await checkManifest("manifest Dragon Ball Carddass", "/data/dbc/manifest.generated.js", 1200);
// As três séries do Carddass que viraram jogo (2026-11-13): 884, 342 e 168 cartas.
await checkManifest("manifest DB Super Battle", "/data/dbsb/manifest.generated.js", 800);
await checkManifest("manifest DB Visual Adventure", "/data/dbva/manifest.generated.js", 300);
await checkManifest("manifest DB Super Barcode Wars", "/data/dbbw/manifest.generated.js", 150);
await checkManifest("manifest LOTR", "/data/lotr/manifest.generated.js", 3000);
await checkManifest("manifest Dragon Ball Z CCG", "/data/dbz/manifest.generated.js", 3500);
await checkManifest("manifest Harry Potter", "/data/harrypotter/manifest.generated.js", 600);
await checkManifest("manifest FAB", "/data/fab/manifest.generated.js", 5000);
await checkManifest("manifest Gundam", "/data/gundam/manifest.generated.js", 800);
await checkManifest("manifest Star Wars Unlimited", "/data/swu/manifest.generated.js", 4000);
await checkManifest("manifest Cyberpunk", "/data/cyberpunk/manifest.generated.js", 300);
await checkManifest("manifest Sorcery", "/data/sorcery/manifest.generated.js", 1200);
await checkManifest("manifest Dragon Ball Fusion", "/data/dbfw/manifest.generated.js", 1800);
// DBS Masters: 11.734 cartas e 11.122 com preço no lançamento do catálogo (14/11/2026).
await checkManifest("manifest DBS Masters", "/data/dbs/manifest.generated.js", 10000);
await checkManifest("manifest Digimon", "/data/digimon/manifest.generated.js", 4000);
await checkManifest("manifest Riftbound", "/data/riftbound/manifest.generated.js", 600);
await checkManifest("manifest Union Arena", "/data/unionarena/manifest.generated.js", 3000);
await checkManifest("manifest World of Warcraft", "/data/wow/manifest.generated.js", 4000);
await checkManifest("manifest Weiß Schwarz", "/data/weiss/manifest.generated.js", 25000);
await checkManifest("manifest Godzilla", "/data/godzilla/manifest.generated.js", 700);
// Palworld: 647 cartas no lançamento do catálogo (11/11/2026).
await checkManifest("manifest Palworld", "/data/palworld/manifest.generated.js", 500);
await checkManifest("manifest Final Fantasy", "/data/fftcg/manifest.generated.js", 4500);
// Grand Archive: 5.356 cartas no lançamento do catálogo (13/11/2026).
await checkManifest("manifest Grand Archive", "/data/grandarchive/manifest.generated.js", 4500);
// hololive: 2.304 cartas no lançamento do catálogo (13/11/2026).
await checkManifest("manifest hololive", "/data/hololive/manifest.generated.js", 1900);
// Shadowverse: Evolve: 7.447 cartas no lançamento do catálogo (13/11/2026).
await checkManifest("manifest Shadowverse", "/data/shadowverse/manifest.generated.js", 6300);
// Vanguard: 26.438 cartas no lançamento do catálogo (13/11/2026).
await checkManifest("manifest Vanguard", "/data/vanguard/manifest.generated.js", 22000);
// Duel Masters: 24.039 cartas no lançamento do catálogo (13/11/2026).
await checkManifest("manifest Duel Masters", "/data/duelmasters/manifest.generated.js", 20000);
// Naruto Mythos TCG: 646 cartas no lançamento do catálogo (12/11/2026); sem preço.
await checkManifest("manifest Naruto Mythos", "/data/narutomythos/manifest.generated.js", 550);
// Naruto Kayou (edição em inglês): 1.188 cartas no lançamento do catálogo (12/11/2026); sem preço.
await checkManifest("manifest Naruto Kayou", "/data/narutokayou/manifest.generated.js", 1000);
// Marvel Hero Rush: 667 cartas no lançamento do catálogo (19/11/2026); sem preço.
await checkManifest("manifest Marvel Hero Rush", "/data/herorush/manifest.generated.js", 570);
// Rush of Ikorr: 1.184 cartas no lançamento do catálogo (22/11/2026).
await checkManifest("manifest Rush of Ikorr", "/data/ikorr/manifest.generated.js", 1000);
await checkManifest("manifest Miracle Battle Carddass", "/data/mbc/manifest.generated.js", 900);
await checkManifest("manifest Carddass Masters", "/data/cdm/manifest.generated.js", 250);
await checkManifest("manifest Gundam Carddass", "/data/gcd/manifest.generated.js", 1200);
await checkManifest("manifest Gundam War", "/data/gw/manifest.generated.js", 6000);
await checkManifest("manifest Saint Seiya Carddass", "/data/seiya/manifest.generated.js", 380);
await checkManifest("manifest Saint Seiya Trading Collection", "/data/seiyatc/manifest.generated.js", 800);
await checkManifest("manifest Saint Seiya Crusade", "/data/seiyacr/manifest.generated.js", 450);
// Fullmetal Alchemist Carddass: 326 cartas (Alchemic Card Battle FILE.1–4 e as três placas), 22/11/2026; história encerrada.
await checkManifest("manifest Fullmetal Alchemist Carddass", "/data/fma/manifest.generated.js", 300);
// Pokémon Carddass: 462 cartas (Partes 1–4), 16/11/2026; produto de 1996–97, lista fechada.
await checkManifest("manifest Pokémon Carddass", "/data/pcd/manifest.generated.js", 450);
// Pokémon Carddass Anime Collection: 360 cartas (Partes 1–8), 30/11/2026; produto de 1998–99, lista fechada.
await checkManifest("manifest Pokémon Carddass Anime Collection", "/data/pcda/manifest.generated.js", 350);
// Naruto Boruto Card Game: 97 cartas (as Tournament Pack Cards), 13/11/2026; história encerrada.
await checkManifest("manifest Naruto Boruto", "/data/narutoboruto/manifest.generated.js", 90);
// Naruto Trading Cards: 255 cartas (Etching Card Collection 1–3 e 忍術大全), 13/11/2026; história encerrada.
await checkManifest("manifest Naruto Trading Cards", "/data/narutotc/manifest.generated.js", 240);
await checkJson("chunk Pokémon (base1)", "/data/sets/en/base1.json",
  (j) => Array.isArray(j) && j.length >= 100 ? null : "chunk vazio/curto");

log("\n[preços]");
await checkCatalog("pricing Pokémon", "/data/pricing.generated.js", "TCG_PRICING", 20000);
await checkCatalog("pricing Lorcana", "/data/lorcana/pricing.generated.js", "TCG_PRICING", 1000);
await checkCatalog("pricing One Piece", "/data/onepiece/pricing.generated.js", "TCG_PRICING", 2000);
await checkCatalog("pricing Magic", "/data/magic/pricing.generated.js", "TCG_PRICING", 20000);
await checkCatalog("pricing FAB", "/data/fab/pricing.generated.js", "TCG_PRICING", 3000);
await checkCatalog("pricing Gundam", "/data/gundam/pricing.generated.js", "TCG_PRICING", 800);
await checkCatalog("pricing Star Wars Unlimited", "/data/swu/pricing.generated.js", "TCG_PRICING", 3500);
await checkCatalog("pricing Cyberpunk", "/data/cyberpunk/pricing.generated.js", "TCG_PRICING", 150);
await checkCatalog("pricing Sorcery", "/data/sorcery/pricing.generated.js", "TCG_PRICING", 1200);
await checkCatalog("pricing Dragon Ball Fusion", "/data/dbfw/pricing.generated.js", "TCG_PRICING", 1800);
await checkCatalog("pricing DBS Masters", "/data/dbs/pricing.generated.js", "TCG_PRICING", 9000);
await checkCatalog("pricing Yu-Gi-Oh", "/data/ygo/pricing.generated.js", "TCG_PRICING", 15000);
await checkCatalog("pricing Digimon", "/data/digimon/pricing.generated.js", "TCG_PRICING", 4000);
await checkCatalog("pricing Riftbound", "/data/riftbound/pricing.generated.js", "TCG_PRICING", 600);
await checkCatalog("pricing Union Arena", "/data/unionarena/pricing.generated.js", "TCG_PRICING", 3000);
await checkCatalog("pricing World of Warcraft", "/data/wow/pricing.generated.js", "TCG_PRICING", 3500);
await checkCatalog("pricing Weiß Schwarz", "/data/weiss/pricing.generated.js", "TCG_PRICING", 24000);
await checkCatalog("pricing Naruto Card Game", "/data/narutocg/pricing.generated.js", "TCG_PRICING", 1);
await checkCatalog("pricing Godzilla", "/data/godzilla/pricing.generated.js", "TCG_PRICING", 650);
await checkCatalog("pricing Palworld", "/data/palworld/pricing.generated.js", "TCG_PRICING", 350);
await checkCatalog("pricing Final Fantasy", "/data/fftcg/pricing.generated.js", "TCG_PRICING", 4500);
await checkCatalog("pricing Grand Archive", "/data/grandarchive/pricing.generated.js", "TCG_PRICING", 4000);
await checkCatalog("pricing hololive", "/data/hololive/pricing.generated.js", "TCG_PRICING", 1600);
await checkCatalog("pricing Shadowverse", "/data/shadowverse/pricing.generated.js", "TCG_PRICING", 6000);
// Rush of Ikorr: 1.111 cartas com preço (22/11/2026).
await checkCatalog("pricing Rush of Ikorr", "/data/ikorr/pricing.generated.js", "TCG_PRICING", 900);
await checkCatalog("pricing Vanguard", "/data/vanguard/pricing.generated.js", "TCG_PRICING", 20000);
// Duel Masters sem preço desde 14/11/2026 (PRECO_LIGADO no sync-duelmasters).
for (const [label, dir] of [["Pokémon", "/data/"], ["Lorcana", "/data/lorcana/"], ["One Piece", "/data/onepiece/"], ["Magic", "/data/magic/"], ["FAB", "/data/fab/"], ["Gundam", "/data/gundam/"], ["Star Wars Unlimited", "/data/swu/"], ["Cyberpunk", "/data/cyberpunk/"], ["Sorcery", "/data/sorcery/"], ["Dragon Ball Fusion", "/data/dbfw/"], ["DBS Masters", "/data/dbs/"], ["Yu-Gi-Oh", "/data/ygo/"], ["Digimon", "/data/digimon/"], ["Riftbound", "/data/riftbound/"], ["Union Arena", "/data/unionarena/"], ["World of Warcraft", "/data/wow/"], ["Weiß Schwarz", "/data/weiss/"], ["Naruto Card Game", "/data/narutocg/"], ["Godzilla", "/data/godzilla/"], ["Palworld", "/data/palworld/"], ["Final Fantasy", "/data/fftcg/"], ["Grand Archive", "/data/grandarchive/"], ["hololive", "/data/hololive/"], ["Shadowverse", "/data/shadowverse/"], ["Rush of Ikorr", "/data/ikorr/"], ["Vanguard", "/data/vanguard/"]]) {
  await checkJson(`deltas ${label}`, `${dir}price-deltas.generated.json`,
    (j) => j && typeof j === "object" && "c" in j ? null : "sem campo c");
  // Janela de 7 dias: é a que o aviso de queda da wishlist lê. Sem ela o push
  // cai no arquivo de 24h e passa a avisar muito menos, sem erro nenhum — o
  // tipo de quebra silenciosa que só um check pega.
  await checkJson(`deltas 7d ${label}`, `${dir}price-deltas-7d.generated.json`,
    (j) => j && typeof j === "object" && "c" in j ? null : "sem campo c");
}

log("\n[backend]");
// As duas APIs da borda (21/12/2026). O uptime.yml só confere uma carta; aqui
// o banco é comparado com o que se espera do catálogo: total da busca e o
// preço junto da carta. `u` dribla o cache da borda.
await checkJson("busca na borda (/api/search)", `/api/search?game=pokemon&q=charizard&full=1&u=${Date.now()}`, (j) => {
  if (!j || !Array.isArray(j.c)) return "sem lista de cartas";
  if (j.t < 200) return `${j.t} Charizards (mínimo 200)`;
  return Object.keys((j.p && j.p.pokemon) || {}).length ? null : "sem preço nenhum";
});
await check("coleção na borda (/api/collection)", async () => {
  const pedido = { pokemon: ["base1-4"], lorcana: ["1-1"] };
  const res = await fetch(`${PROD}/api/collection`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(PROBE_TOKEN ? { "x-sleevu-probe": PROBE_TOKEN } : {}) },
    body: JSON.stringify(pedido),
    signal: AbortSignal.timeout(30000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json();
  if (!((j.c && j.c.pokemon) || []).some((c) => c.id === "base1-4")) throw new Error("sem o Charizard do Base Set");
  if (!(j.p && j.p.pokemon && j.p.pokemon["base1-4"])) throw new Error("carta sem preço");
});
// card_views (leitura pública estável) — public_profiles não é mais legível por
// anon depois do lockdown anti-scraping (migração 20260723b).
await checkJson("Supabase REST (anon)", `${SUPABASE_URL}/rest/v1/card_views?select=views&limit=1`,
  (j) => Array.isArray(j) ? null : "resposta não é array");

// Medição parada (Analytics 2.1): evento que chegava 3+/dia e zerou há 48h é
// quase sempre medição quebrada — nome fora da whitelist, migração faltando,
// busca de loja que mudou (store_click:<loja>). A RPC só devolve os NOMES em
// alarme, nada de contagem. 404 = migração 20260928a ainda não aplicada: não é
// falha de produção, só avisa. Desde a 20261004a o zero só alarma se o
// TRÁFEGO das 48h fazia esperar 6+ eventos: o fim da campanha paga (04/10)
// derrubou o scan_open junto com os visitantes e acendeu sem nada quebrado.
// Desde a 20261104a a conta é em PESSOAS (visitante × dia), não eventos: em
// 04/11 uma pessoa com 109 cadastros numa noite acendeu o card_added.
log("\n[analytics]");
await check("medição sem evento parado", async () => {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/analytics_sentinela`, {
    method: "POST",
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(30000)
  });
  if (res.status === 404) return "RPC ausente (migração 20260928a pendente)";
  if (!res.ok) {
    // O erro do PostgREST traz o motivo no corpo. Em 2026-10-17 o log dizia só
    // "HTTP 500" e era 57014: a consulta passou dos 3 s do anon (20261017a).
    const motivo = await res.json().then((j) => j?.message, () => null);
    throw new Error(`HTTP ${res.status}${motivo ? ` — ${motivo}` : ""}`);
  }
  const parados = await res.json();
  if (Array.isArray(parados) && parados.length) throw new Error(`parou de chegar: ${parados.join(", ")}`);
});

// 2ª tentativa: só o que falhou, uma vez, depois da pausa. Passou agora = soluço.
const persistentes = [];
const soNaSegunda = [];
if (falhas.length) {
  log(`\n[2ª tentativa: ${falhas.length} falha(s), depois de ${PAUSA_2A_TENTATIVA_MS / 1000} s]`);
  await new Promise((r) => setTimeout(r, PAUSA_2A_TENTATIVA_MS));
  for (const f of falhas) {
    try {
      log(`  ✓ ${f.name}${detalhe(await f.tentativa())} — na 1ª: ${f.why}`);
      soNaSegunda.push(f.name);
      // No Actions vira aviso amarelo no resumo do run: o job segue verde, mas
      // o soluço fica à vista se começar a se repetir.
      if (process.env.GITHUB_ACTIONS === "true") {
        const msg = `${f.name} só passou na 2ª tentativa (1ª: ${f.why})`;
        log(`::warning title=Healthcheck::${msg.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")}`);
      }
    } catch (e) {
      log(`  ✗ ${f.name}: ${e.message}`);
      persistentes.push(`${f.name}: ${e.message}`);
    }
  }
}

if (persistentes.length) {
  log(`\n${persistentes.length} FALHA(S) nas duas tentativas:\n- ${persistentes.join("\n- ")}`);
  process.exit(1);
}
log(soNaSegunda.length ? `\nTudo saudável (na 2ª tentativa: ${soNaSegunda.join(", ")}).` : "\nTudo saudável.");
