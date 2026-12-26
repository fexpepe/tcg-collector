// Qual carta é, pela FOTO do anúncio (2026-12-25). Metade das vendas do Naruto
// no Japão não escreve o número no título ("うちはイタチ ナルティメットカード
// バトル"), e o classificador as descarta como "sem-numero". O scanner do site
// já sabe achar a carta pela imagem (docs/PLANO-SCANNER-2.md): aqui a foto
// pequena do anúncio passa pelo MESMO motor (src/scan-motor.js), num navegador
// de fundo, contra o índice publicado do jogo.
//
// Lê também as vendas COM código: o vendedor erra o número (a foto mostra a
// DN-233 num anúncio de "DN-053T"), e o exporta tira a venda que a foto desmente.
//
// O que sai é só uma sugestão por venda (a carta, a nota e a folga pra segunda
// colocada). Quem decide se ela vale é o exporta.mjs: a folga mínima, o nome no
// título batendo com o da carta, e todas as regras de sempre (lote, graduada,
// danificada…). Os cortes foram medidos nas vendas que TÊM o código no título
// (--mede): a foto tem que chegar na mesma carta que o título diz.
//
// Uso:
//   node scripts/precos-vendas/fotos.mjs <bruto> --jogo naruto [--mede 300] [--limite N] [--leitores 4]
//     <bruto>   a pasta da varredura (yahoo.jsonl, mercari.jsonl, lista.json)
//     --jogo    o grupo do índice do scanner (o slug do jogo no catálogo)
//     --mede N  lê só N vendas com código e diz em quantas a foto concorda
//   Saída: <bruto>/fotos.jsonl (ou fotos-mede.jsonl), uma linha por venda:
//   { id, k, mesma, nota, folga, k2 }; k = a chave da carta na lista, mesma = as
//   de mesma arte. Retoma sozinho.
//
//   node scripts/precos-vendas/fotos.mjs <bruto> --jogo dbc --irmas dbsb,dbva,dbbw
//     Segunda passada, depois da primeira: a venda que o título aceitou e a foto
//     não confirmou é comparada também com as linhas irmãs. "カードダス No.25
//     フリーザ 1996" era o Super Battle (US$ 185) entrando como a No.25 do 第26弾.
//   Saída: <bruto>/irmas.jsonl, { id, j, k, nota, folga }: a melhor carta de fora.
//
// As fotos vêm do servidor de imagens das lojas (a miniatura que a própria
// busca mostra), poucas por vez, e não são guardadas.
//
// Playwright: como no varre.mjs (PLAYWRIGHT_DIR).
import { appendFile, readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { carregaPlaywright } from "./varre.mjs";
import { carregaNucleo, leJsonl, leituraDaFoto, preparaColeta } from "./exporta.mjs";

const RAIZ = fileURLToPath(new URL("../../", import.meta.url));

// Vendas que vale olhar: carta avulsa pelo título (nada de lote, graduada ou
// lacrado). O título com uma carta qualquer da lista escrita na frente passa
// pelo classificador do jogo: o que ele recusa por um motivo que não é a carta
// nem o set dela, recusa aqui também.
const SO_PELA_CARTA = new Set(["outra-carta", "sem-numero", "mesmo-numero", "sem-contexto", "outro-set", "ano-diferente", "varios-numeros"]);
export function semCodigo(S, titulo) {
  return !S.cartasDo(titulo).length && !S.temCodigo(titulo);
}
export function avulsaPeloTitulo(S, titulo) {
  const c = S.cards[0], r = S.classifica(`${S.escreve(c)} ${titulo}`, c);
  return r.b === "r" || (r.b === "x" && SO_PELA_CARTA.has(r.w));
}

// As duas versões que só a cor da faixa separa (S.corDe, o Pokémon Carddass de
// 1996) saem coladas no índice, e a folga entre elas é quase nenhuma. Aqui o par
// conta como uma carta só: a folga é até a primeira carta de FORA do par, e quem
// escolhe a versão é a cor medida na foto. Sem cor clara, fica a leitura como veio.
export function escolhePelaCor(S, chave, r) {
  const porK = new Map(S.cards.map((c) => [c.k, c]));
  const carta = ([id]) => porK.get(chave.get(id));
  const a = r.achados[0] && carta(r.achados[0]);
  if (!a || !S.corDe(a)) return r;
  const par = S.cards.filter((c) => c.s === a.s && S.pad(c.n) === S.pad(a.n));
  const [verde, vermelho] = r.cor, cor = verde > 0.05 && verde > 2 * vermelho ? "g" : vermelho > 0.05 && vermelho > 2 * verde ? "r" : "";
  const certa = par.find((c) => S.corDe(c) === cor);
  if (par.length < 2 || !certa) return r;
  const fora = r.achados.find((x) => !par.includes(carta(x)));
  const id = [...chave].find(([, k]) => k === certa.k)[0];
  return { ...r, ids: [id], folga: fora ? r.nota - fora[1] : r.folga, k2: fora ? fora[0] : "" };
}

// Uma aba com o motor do scanner ligado: window.le(url da foto) devolve a carta.
// A comparação é com o jogo inteiro, e não só com a lista: a foto de uma carta
// do Naruto Card Game numa busca do Data Carddass sai como "de fora" (k vazio).
async function abreLeitor(ctx, base, jogo) {
  const pag = await ctx.newPage();
  await pag.goto(base + "/");
  await pag.evaluate((jogo) => {
    const w = new Worker("/src/scan-motor.js");
    const espera = new Map();
    let n = 0;
    w.onmessage = (e) => { const p = espera.get(e.data.id); if (!p || e.data.prog) return; espera.delete(e.data.id); e.data.erro ? p[1](new Error(e.data.erro)) : p[0](e.data.ok); };
    const pede = (m) => new Promise((a, b) => { m.id = ++n; espera.set(m.id, [a, b]); w.postMessage(m); });
    window.le = async (url, de = jogo) => {
      const r = await fetch(url);
      if (!r.ok) return { erro: "foto " + r.status };
      const bmp = await createImageBitmap(await r.blob());
      // A carta costuma ocupar a foto quase toda, e às vezes 3/4 dela. E pode ser
      // deitada (metade do Dragon Ball Carddass): o índice guarda a deitada girada
      // 90°, então a foto gira também. Fica a leitura mais segura das quatro.
      let melhor = null;
      for (const [giro, f] of [[0, 0.92], [1, 0.92], [0, 0.72], [1, 0.72]]) {
        const W = giro ? bmp.height : bmp.width, H = giro ? bmp.width : bmp.height;
        const g = new OffscreenCanvas(W, H).getContext("2d");
        if (giro) { g.translate(W, 0); g.rotate(Math.PI / 2); }
        g.drawImage(bmp, 0, 0);
        const h = Math.min(H * f, W * f * 1.4), w2 = h / 1.4;
        const x = await pede({ op: "le", jogo: de, rgba: g.getImageData(0, 0, W, H).data.buffer, w: W, h: H, guia: [(W - w2) / 2, (H - h) / 2, w2, h] });
        if (!melhor || x.folga > melhor.folga) melhor = x;
        if (melhor.folga >= 0.13) break;
      }
      const rival = melhor.achados.find((a) => !a.mesma);
      // Quanto da metade de baixo é verde e quanto é vermelho: a faixa que separa
      // as duas versões da mesma arte no Pokémon Carddass de 1996 (S.corDe).
      const c = new OffscreenCanvas(60, 40).getContext("2d");
      c.drawImage(bmp, bmp.width * 0.2, bmp.height * 0.5, bmp.width * 0.6, bmp.height * 0.45, 0, 0, 60, 40);
      const p = c.getImageData(0, 0, 60, 40).data;
      let verde = 0, vermelho = 0;
      for (let i = 0; i < p.length; i += 4) {
        const [r, g, b] = [p[i], p[i + 1], p[i + 2]];
        if (g > r * 1.25 && g > b * 1.1 && g - Math.min(r, b) > 30) verde++;
        else if (r > g * 1.9 && r > b * 1.6 && r > 90) vermelho++;
      }
      return { ids: melhor.achados.filter((a) => a.mesma).map((a) => a.id), nota: melhor.nota, folga: melhor.folga, k2: rival ? rival.id : "", achados: melhor.achados.map((a) => [a.id, a.nota]), cor: [verde / 2400, vermelho / 2400] };
    };
  }, jogo);
  return pag;
}

async function roda(args) {
  const tira = (nome) => { const i = args.indexOf(nome); return i < 0 ? "" : args.splice(i, 2)[1]; };
  const jogo = tira("--jogo"), mede = +tira("--mede") || 0, limite = +tira("--limite") || Infinity, irmas = tira("--irmas").split(",").filter(Boolean), leitores = +tira("--leitores") || 4;
  const bruto = args[0];
  if (!bruto || !jogo) throw new Error("uso: node scripts/precos-vendas/fotos.mjs <bruto> --jogo <slug> [--mede N] [--limite N]");
  const N = await carregaNucleo();
  const lista = N.leLista(await readFile(path.join(bruto, "lista.json"), "utf8"));
  const S = preparaColeta(N, lista);
  const chave = new Map(S.cards.map((c) => [lista.prefixo + c.k, c.k]));
  const vendas = [];
  for (const loja of ["yahoo", "mercari"]) vendas.push(...leJsonl(await readFile(path.join(bruto, loja + ".jsonl"), "utf8").catch(() => "")));
  const saida = path.join(bruto, irmas.length ? "irmas.jsonl" : mede ? "fotos-mede.jsonl" : "fotos.jsonl");
  const feitas = new Set(leJsonl(await readFile(saida, "utf8").catch(() => "")).map((x) => x.id));
  const ano = Date.now() - 370 * 864e5;
  let fila = vendas.filter((v) => v.img && v.ms > ano && !feitas.has(v.id));
  if (irmas.length) {
    const lidas = new Map(leJsonl(await readFile(path.join(bruto, "fotos.jsonl"), "utf8")).map((x) => [x.id, x]));
    fila = fila.filter((v) => {
      const foto = lidas.get(v.id), f = leituraDaFoto(N, S, v, foto);
      if (!foto || f.fora || f.porFoto) return false;
      const c = S.cartasDo(f.titulo).filter((x) => S.classifica(f.titulo, x).b === "r");
      return c.length && !(c.some((x) => x.k === foto.k || foto.mesma.includes(x.k)) && foto.folga >= 0.05);
    }).slice(0, limite);
  } else if (mede) {
    fila = fila.filter((v) => S.cartasDo(v.t).some((c) => S.classifica(v.t, c).b === "r"));
    const passo = Math.max(1, Math.floor(fila.length / mede));
    fila = fila.filter((_, i) => i % passo === 0).slice(0, mede);
  } else {
    const sem = fila.filter((v) => semCodigo(S, v.t) && avulsaPeloTitulo(S, v.t));
    const com = fila.filter((v) => S.cartasDo(v.t).some((c) => ["r", "titulo-cortado", "sem-contexto"].includes(S.classifica(v.t, c).w || S.classifica(v.t, c).b)));
    fila = [...sem, ...com].slice(0, limite);
    console.log(`${sem.length} sem código, ${com.length} com código`);
  }
  console.log(`${fila.length} fotos a ler (${feitas.size} já lidas)`);
  if (!fila.length) return;

  // O motor precisa de uma origem http com o /src e o /assets do repositório.
  const TIPOS = { ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".gz": "application/octet-stream" };
  const srv = http.createServer(async (q, r) => {
    const p = new URL(q.url, "http://x").pathname;
    if (p === "/") { r.writeHead(200, { "content-type": "text/html" }); return r.end("<!doctype html><title>fotos</title>"); }
    if (!/^\/(?:src|assets\/vendor)\/[\w./-]+$/.test(p) || p.includes("..")) { r.writeHead(404); return r.end(); }
    try { const b = await readFile(path.join(RAIZ, p)); r.writeHead(200, { "content-type": TIPOS[path.extname(p)] || "application/octet-stream" }); r.end(b); } catch (e) { r.writeHead(404); r.end(); }
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const { chromium } = await carregaPlaywright();
  const nav = await chromium.launch({ headless: true });
  try {
    const ctx = await nav.newContext();
    // Tudo que não é daqui passa pelo Node: sem CORS no caminho.
    await ctx.route((u) => u.origin !== base, async (rota) => {
      const h = rota.request().headers(), url = rota.request().url();
      try {
        const r = await fetch(url, h.range ? { headers: { range: h.range } } : {});
        const cab = { "access-control-allow-origin": "*", "content-type": r.headers.get("content-type") || "application/octet-stream" };
        await rota.fulfill({ status: r.status, headers: cab, body: Buffer.from(await r.arrayBuffer()) });
      } catch (e) { await rota.abort(); }
    });
    let ok = 0, erros = 0, i = 0;
    const certo = [];
    const trabalha = async (pag) => {
      for (let v; (v = fila[i++]); ) {
        const n = i;
        let r;
        try {
          r = irmas.length ? await pag.evaluate(async ([u, js]) => {
            let m = null;
            for (const j of js) { const x = await window.le(u, j); if (x.erro) return x; if (!m || x.nota > m.nota) m = { ...x, j }; }
            return m;
          }, [v.img, irmas]) : await pag.evaluate((u) => window.le(u), v.img);
        } catch (e) { r = { erro: e.message.split("\n")[0] }; }
        if (r.erro) {
          if (++erros > 30 && erros > ok) throw new Error("fotos demais sem ler: " + r.erro);
          continue;
        }
        ok++;
        if (S.corDe && !irmas.length) r = escolhePelaCor(S, chave, r);
        const ks = r.ids.map((id) => chave.get(id)).filter(Boolean);
        const x = irmas.length ? { id: v.id, j: r.j, k: r.ids[0] || "", nota: +r.nota.toFixed(3), folga: +r.folga.toFixed(3) }
          : { id: v.id, k: ks[0] || "", mesma: ks.slice(1, 4), nota: +r.nota.toFixed(3), folga: +r.folga.toFixed(3), k2: chave.get(r.k2) || "" };
        if (mede) {
          const alvo = S.cartasDo(v.t).filter((c) => S.classifica(v.t, c).b === "r").map((c) => c.k);
          Object.assign(x, { certo: ks.some((k) => alvo.includes(k)), primeira: alvo.includes(ks[0]), t: v.t });
          certo.push(x);
        }
        await appendFile(saida, JSON.stringify(x) + "\n", "utf8");
        if (n % 200 === 0) console.log(new Date().toISOString(), `${n} de ${fila.length}`);
        await new Promise((f) => setTimeout(f, 150));
      }
    };
    await Promise.all(Array.from({ length: leitores }, () => abreLeitor(ctx, base, jogo).then(trabalha)));
    console.log(`fim: ${ok} lidas, ${erros} sem ler`);
    if (mede) for (const corte of [0, 0.03, 0.05, 0.08, 0.1, 0.13, 0.15, 0.2]) {
      const p = certo.filter((x) => x.folga >= corte);
      console.log(`folga ≥ ${corte}: responde ${p.length} de ${certo.length}, certa em ${p.filter((x) => x.primeira).length} (${p.length ? ((100 * p.filter((x) => x.primeira).length) / p.length).toFixed(1) : 0}%)`);
    }
  } finally { await nav.close(); srv.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  roda(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
