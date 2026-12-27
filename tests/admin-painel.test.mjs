// /admin 2.0 (2026-12-25): a tela de entrada e os endereços das categorias.
//
// O que se trava aqui:
//   - toda tela tem endereço e volta por ele, e o link antigo (/admin#robos) leva
//     pra tela certa;
//   - o Painel abre com UMA consulta (a foto) e um script leve; os motores das telas
//     só descem quando uma delas abre;
//   - "Precisa de atenção" acusa o que parou e não dá alarme falso;
//   - o que o hash-assets do deploy precisa: nenhuma referência em círculo.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { painel, categorias, graficos, lerFonte as ler } from "./lib/admin-sandbox.mjs";

const A = painel();
const fonte = ler("src/admin-painel.js"), html = ler("admin.html");
const AGORA = Date.parse("2026-12-25T10:00:00-03:00"), H = 3600e3;
// O vm devolve objetos de outro contexto: deepEqual compara o protótipo.
const simples = (x) => JSON.parse(JSON.stringify(x));

test("toda tela tem um endereço só, e o endereço volta pra ela", () => {
  const vistos = new Set(), ids = new Set();
  for (const [cat, , abas] of categorias()) {
    assert.equal(A.endereco(abas[0]), `/admin/${cat}`, "a primeira tela é a da categoria");
    for (const aba of abas) {
      assert.ok(!ids.has(aba), `${aba} em duas categorias`);
      ids.add(aba);
      const url = A.endereco(aba);
      assert.ok(!vistos.has(url), url);
      vistos.add(url);
      assert.match(url, /^\/admin\/[a-z]+(\/[a-z]+)?$/);
      for (const c of [url, `${url}/`]) assert.deepEqual([A.rota(c, "").aba, A.rota(c, "").cat.id], [aba, cat], c);
      assert.equal(A.rota("/admin", `#${aba}`).url, url, "o link de antes do 2.0");
    }
  }
  assert.equal(A.rota("/admin.html", "#robos").aba, "robos");
  assert.equal(A.rota("/admin/precos/nada", "").url, "/admin/precos");
  for (const [c, h] of [["/admin", ""], ["/admin/", ""], ["/admin.html", ""], ["/admin/nada", ""], ["/admin", "#nada"], ["/admin", "#constructor"], ["/admin/constructor", ""]]) {
    assert.deepEqual(simples(A.rota(c, h)), { cat: null, aba: null, url: "/admin" }, c + h);
  }
  assert.equal(A.endereco("nada"), "/admin");
  assert.equal(A.endereco("constructor"), "/admin");
});

test("o /admin/<categoria> serve a página, com base na raiz", () => {
  assert.match(ler("_redirects"), /^\/admin\/\*\s+\/admin\s+200$/m);
  assert.match(html, /<base href="\/">/);
  assert.ok(html.indexOf("<base ") < html.indexOf("styles.css"), "a base vem antes do primeiro asset");
  assert.doesNotMatch(html.replace(/<!--[\s\S]*?-->/g, ""), /href=""/, 'com a <base>, href="" vai pro início');
  for (const id of ["adminTopo", "adminAviso", "adminHub", "adminRoot", "adminSite"]) assert.ok(html.includes(`id="${id}"`), id);
});

test("a página carrega só o painel: os motores das telas descem depois", () => {
  const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(scripts.includes("src/admin-painel.js"));
  for (const s of ["src/admin.js", "src/admin-site.js"]) {
    assert.ok(!scripts.includes(s), `${s} voltou pro HTML: a entrada fica pesada de novo`);
    assert.ok(fonte.includes(`"${s}"`), `o painel não sabe baixar o ${s}`);
  }
  // A 2ª chamada é só pra foto velha (a tarefa do banco parou).
  assert.equal((fonte.match(/adminChamada\("admin_painel"/g) || []).length, 2, "a foto, e a nova quando a guardada envelheceu");
  assert.match(fonte, /\$\{caminho\}\?sleevu_retry=1/, "pela rota comum do data/, o service worker entrega o arquivo de ontem");
});

test("nenhuma referência em círculo entre os arquivos do admin (o hash-assets do deploy não estabiliza)", () => {
  const nomes = ["admin", "admin-painel", "admin-site", "admin-graficos", "admin-mundo"].map((n) => `src/${n}.js`);
  const cita = Object.fromEntries(nomes.map((n) => { const t = ler(n); return [n, nomes.filter((o) => t.includes(o))]; }));
  const visita = (n, caminho) => {
    assert.ok(!caminho.includes(n), `círculo: ${[...caminho, n].join(" → ")}`);
    cita[n].forEach((o) => visita(o, [...caminho, n]));
  };
  nomes.forEach((n) => visita(n, []));
});

test("a CSP do /admin é a do site mais a API do GitHub, e só ela", () => {
  const linhas = ler("_headers").split("\n");
  const csp = (bloco) => { const i = linhas.indexOf(bloco); assert.ok(i >= 0, bloco); return linhas.slice(i + 1).find((l) => l.startsWith("  Content-Security-Policy: ")); };
  const i = linhas.indexOf("/admin*");
  assert.equal(linhas[i + 1], "  ! Content-Security-Policy", "sem tirar a de cima, as duas valem juntas e a mais apertada ganha");
  assert.equal(csp("/admin*"), csp("/*").replace("; frame-src", " https://api.github.com; frame-src"));
  assert.ok(!csp("/*").includes("api.github.com"));
  assert.ok(csp("/admin*").length < 2000, "o Cloudflare corta linha de 2.000 caracteres");
});

// ── Precisa de atenção ──────────────────────────────────────────────────────
const fotoBoa = () => ({
  medicao: { paradas: [], metrics_ultimo: "2026-12-25", ultimo_evento: new Date(AGORA - 5 * 60e3).toISOString() },
  denuncias: { abertas: 0, graves: 0 }, banco: { bytes: 250e6, cota: 524288000 }
});
const jogo = (nome, ultima, comPreco = 5000) => ({ jogo: nome, linha: "", nome, url: nome, cartas: comPreco, comPreco, mudou: { ate: "2026-12-25", ultima, conta: Array(14).fill(1) } });
const textos = (r) => Array.from(r.itens, (i) => i.texto);

test("tudo em dia: nenhum aviso, e diz o que conferiu", () => {
  const r = A.atencao({ foto: fotoBoa(), retrato: { jogos: [jogo("magic", "2026-12-25")] }, deploy: { arquivos: 17000, teto: 20000 }, rotinas: [{ nome: "Build completo", estado: "ok" }], agora: AGORA });
  assert.deepEqual(textos(r), []);
  assert.deepEqual(Array.from(r.emDia), ["medição", "denúncias", "preços", "banco", "arquivos", "rotinas"]);
  assert.deepEqual(simples(A.atencao({ agora: AGORA })), { itens: [], emDia: [] }, "sem dado não inventa que está em dia");
});

test("o que parou aparece, o grave primeiro, com a tela que explica", () => {
  const foto = fotoBoa();
  foto.medicao.paradas = ["search_hit"];
  foto.medicao.ultimo_evento = new Date(AGORA - 9 * H).toISOString();
  foto.denuncias = { abertas: 2, graves: 0 };
  foto.banco.bytes = 0.85 * foto.banco.cota;
  const r = A.atencao({
    foto, retrato: { jogos: [jogo("magic", "2026-12-20"), jogo("ikorr", "2026-12-20", 900)] }, deploy: { arquivos: 18800, teto: 20000 },
    rotinas: [{ nome: "Compilação do app", estado: "falhou", essencial: false, ultima: { t: AGORA - 2 * H } }, { nome: "Cópia do banco", estado: "atrasada", essencial: true, ultima: { t: AGORA - 40 * H } }], agora: AGORA
  });
  assert.deepEqual(Array.from(r.itens, (i) => [i.grave, i.texto, i.aba]), [
    [true, "O evento search_hit parou de chegar", "medicao"],
    [true, "Nenhum evento chega há 9 h", "medicao"],
    [true, "Atrasada: Cópia do banco", "rotinas"],
    [false, "Há 2 denúncias abertas", "denuncias"],
    [false, "Preço parado em magic", "precos"],
    [false, "O banco está 85% cheio", "banco"],
    [false, "O site está com 18.800 arquivos", "rotinas"],
    [false, "Falhou: Compilação do app", "rotinas"]
  ]);
  for (const i of r.itens) assert.notEqual(A.endereco(i.aba), "/admin", `${i.aba} não é uma tela`);
});

test("foto velha, guardada no navegador, não acusa o que ela não sabe", () => {
  // Dois dias depois, com o login vencido, é ela que está na tela (visto em 2026-12-27:
  // "Nenhum evento chega há 47 h", com a medição funcionando).
  const foto = Object.assign(fotoBoa(), { gerado_em: new Date(AGORA).toISOString() });
  const depois = () => textos(A.atencao({ foto, agora: AGORA + 48 * H }));
  assert.deepEqual(depois(), []);
  // A que foi tirada com a medição parada segue acusando, com o tempo que ela viu.
  foto.medicao.ultimo_evento = new Date(AGORA - 9 * H).toISOString();
  foto.medicao.metrics_ultimo = "2026-12-22";
  assert.deepEqual(depois(), ["Nenhum evento chega há 9 h", "O retrato diário parou em 22/12"]);
});

test("login vencido: a tela diz isso e leva pra entrar, em vez de 'HTTP 0 · sessao'", () => {
  for (const arq of ["src/admin-painel.js", "src/admin.js"]) {
    const motivo = new Function(`${/function motivo\(r\) \{[\s\S]*?\n  \}/.exec(ler(arq))[0]}; return motivo;`)();
    assert.deepEqual([{ st: 0, code: "sessao" }, { st: 401 }, { st: 0, code: "rede" }, { st: 503 }].map(motivo), ["a sessão expirou", "a sessão expirou", "sem conexão", "HTTP 503"], arq);
  }
  assert.match(fonte, /vencido \? `<a href="\/login" class="chip adm-mini" data-entrar>Entrar de novo<\/a>`/, "tentar de novo não resolve");
});

test("preço: jogo pequeno passa dias sem mudar; sem build, um aviso só", () => {
  const g = A.precosPorJogo({ jogos: [
    jogo("magic", "2026-12-21"), jogo("ikorr", "2026-12-16", 900), jogo("velho", null, 900),
    { nome: "naruto", cartas: 9, comPreco: 3, coletas: [["2026-12-11", 3]] }, { nome: "gw", cartas: 9, comPreco: 0 }
  ] }, AGORA);
  assert.deepEqual(Array.from(g.auto, (j) => [j.nome, j.parado]), [["magic", true], ["ikorr", false], ["velho", true]]);
  assert.deepEqual([g.coleta.length, g.sem.length], [1, 1]);
  const velho = jogo("magic", "2026-12-20"); velho.mudou.ate = "2026-12-20";
  assert.deepEqual(textos(A.atencao({ retrato: { jogos: [velho, velho] }, agora: AGORA })), ["O build completo não roda desde 20/12"]);
});

test("rotina: cancelada não é falha, e atraso só pra quem tem hora", () => {
  const def = (ev) => Array.from(A.ROTINAS).find((r) => r[0] === "deploy.yml" && r[1] === ev);
  const run = (h, conclusion, status = "completed") => ({ status, conclusion, run_started_at: new Date(AGORA - h * H).toISOString(), updated_at: new Date(AGORA - h * H + 6e5).toISOString(), html_url: "u", display_title: "t" });
  const le = (ev, runs) => { const r = A.leRotina(def(ev), runs, AGORA); return [r.estado, r.rodando, r.historico.length]; };
  assert.deepEqual(le("push", [run(1, "cancelled"), run(2, "success")]), ["ok", false, 1]);
  assert.deepEqual(le("push", [run(0.1, null, "in_progress"), run(2, "failure")]), ["falhou", true, 2]);
  assert.deepEqual(le("push", [run(400, "success")]), ["ok", false, 1], "roda por push: sem push não é atraso");
  assert.deepEqual(le("schedule", [run(40, "success")]), ["atrasada", false, 1]);
  assert.deepEqual(le("schedule", []), ["sem", false, 0]);
  assert.equal(A.leRotina(def("push"), [run(2, "success")], AGORA).ultima.ms, 6e5);
});

test("toda rotina da lista existe no repositório e roda pelo evento que a tela pergunta", () => {
  for (const [arquivo, evento, nome] of A.ROTINAS) {
    const y = ler(`.github/workflows/${arquivo}`);
    assert.match(y, new RegExp(`^  ${evento}:`, "m"), `${nome}: ${arquivo} não roda por ${evento}`);
  }
});

// ── O gráfico ───────────────────────────────────────────────────────────────
test("3 dias são 72 horas em Brasília; 7 dias comparam dia a dia com os 7 anteriores", () => {
  const horas = Array.from({ length: 130 }, (_, i) => [i, 0]);
  const serie = Array.from({ length: 60 }, (_, i) => ({ day: new Date(Date.parse("2026-10-27T12:00:00Z") + i * 864e5).toISOString().slice(0, 10), visitantes: i }));
  const f = { hoje: "2026-12-25", horas, serie };
  const tres = A.pontosDaFoto(f, 3);
  assert.equal(tres.length, 72);
  assert.deepEqual([tres[0].rot, tres[0].eixo, tres[0].v, tres[0].ant], ["23/12, 0h", "23/12", 72, 0]);
  assert.deepEqual([tres[71].rot, tres[71].v, tres[71].ant], ["25/12, 23h", null, 71], "hora que ainda não chegou é vazia, não zero");
  const sete = A.pontosDaFoto(f, 7);
  assert.deepEqual([sete[0].rot, sete[6].rot, sete[6].v, sete[6].ant], ["19/12", "25/12", 59, 52]);
  assert.deepEqual(simples(A.pontosDaFoto(f, 30).filter((p) => p.eixo).map((p) => p.eixo)), ["30/11", "05/12", "10/12", "15/12", "20/12", "25/12"]);
  const svg = A.graficoJanela(tres, { aria: "x" }, graficos());
  assert.equal((svg.match(/class="pnl-alvo"/g) || []).length, 72, "a dica pega a coluna inteira");
  assert.match(svg, /25\/12, 23h: ainda não · antes: 71/);
  assert.doesNotMatch(svg, /NaN|undefined/);
});

// ── A migração ──────────────────────────────────────────────────────────────
test("o gráfico mede a caixa vazia: com o desenho antigo dentro ele só crescia", () => {
  const corpo = fonte.slice(fonte.indexOf("function desenhaGrafico()"));
  const esvazia = corpo.indexOf("alvo.textContent = \"\""), mede = corpo.indexOf("alvo.clientWidth");
  assert.ok(esvazia > 0 && esvazia < mede);
});

test("o Painel conta só os países com visitante no período, como a Audiência", () => {
  assert.match(fonte, /const paises = \(j\.paises \|\| \[\]\)\.filter\(\(p\) => p\[0\] && p\[1\] > 0\);/);
  assert.match(fonte, /Ver os \$\{fmt\(paises\.length\)\} países/);
});

test("20261225a: portão, trancada, sem cifrão solto, e o painel vive sem ela", () => {
  const bruto = ler("supabase/migrations/20261225a_admin_painel.sql"), sql = bruto.replace(/--[^\n]*/g, "");
  for (const f of ["admin_painel", "admin_banco"]) {
    const i = sql.indexOf(`create or replace function public.${f}(`), corpo = sql.slice(i, sql.indexOf("$$;", sql.indexOf("$$", i) + 2));
    assert.ok(i >= 0, f);
    assert.match(corpo, /security definer/i, f);
    assert.match(corpo, /statement_timeout = '30s'/, f);
    assert.match(corpo, /if not (public\.)?_is_admin\(\) then return null; end if;/, `${f} sem portão`);
  }
  assert.match(sql, /alter table public\.admin_foto enable row level security/);
  for (const f of ["_admin_painel_conta", "_admin_painel_grava"]) assert.match(sql, new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon, authenticated;`), f);
  assert.equal((sql.split("$$").length - 1) % 2, 0);
  sql.split("$$").forEach((p) => assert.ok(!p.includes("$"), "cifrão solto: o SQL Editor se perde"));
  assert.ok(ler("supabase/migrations/README.md").includes("`20261225a_admin_painel.sql`"));
  assert.ok(fonte.includes("function fotoSemMigracao("), "sem a migração, o Painel usa as consultas antigas");
});
