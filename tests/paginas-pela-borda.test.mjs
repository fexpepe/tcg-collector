// Desejos, Badges, Troca e Blog pelo caminho rápido (2026-11-22).
//
// As quatro páginas carregavam "as cartas desta pessoa" com o
// loadOwnedAcrossGames, que baixa o manifesto e o arquivo INTEIRO de cada set
// onde há uma carta. Passaram pro loadOwnedFast: um POST /api/collection só com
// os ids, e os chunks de reserva se a borda cair.
//
// O que a borda NÃO devolve (setTotal, vintage, pokemonName, dexId, setLogo,
// setSymbol) é o que faria a troca de nome de função quebrar CALADA — e o
// servidor estático esconde isso, porque sem /api/collection o site volta
// sozinho pro caminho antigo. Por isso o teste trava as compensações:
//  - Badges: o total do set vem do enrichSetTotals (senão "set completo" nunca
//    desbloqueia) e o vintage vem do isVintageCard (a marca `c.vintage` não
//    chega da borda);
//  - Desejos: o enrichSetTotals redesenha, pro código sair "063/197";
//  - Troca: a chamada da reserva (índice estático) segue no caminho antigo;
//  - Vendas migrou em 2026-12-22 (Fase 5A do plano de robustez): total do set
//    pelo enrichSetTotals, perfil só com carga conferida e totais de índice, e
//    os chunks só pra carta que a borda não trouxe;
//  - perfil público e scanner NÃO migram (ver o plano de 2026-11-22, pacote 2B).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
// Normaliza o fim de linha (a cópia no Windows é CRLF) e tira os comentários de
// linha: os comentários citam os nomes que o código não pode mais usar.
const fonte = (arquivo) => readFileSync(join(raiz, arquivo), "utf8")
  .replace(/\r\n/g, "\n")
  .split("\n")
  .map((linha) => linha.replace(/(^|\s)\/\/.*$/, ""))
  .join("\n");

const wishlist = fonte("src/wishlist.js");
const badges = fonte("src/badges.js");
const troca = fonte("src/troca.js");
const blog = fonte("src/blog.js");

test("Desejos, Badges, Troca e Blog carregam pela borda (loadOwnedFast)", () => {
  // Desde 2026-11-28 Desejos e Badges passam pela cópia guardada no aparelho
  // (src/colecao-guardada.js), que é quem chama o loadOwnedFast.
  assert.ok(fonte("src/colecao-guardada.js").includes("shared.loadOwnedFast(pedido)"));
  assert.ok(wishlist.includes('window.TCGGuardada.carrega(pedido, "desejos", recebe, shared.loadFxRates())'));
  assert.ok(!wishlist.includes("loadOwnedAcrossGames"));
  assert.ok(badges.includes('window.TCGGuardada.carrega(idsByGame, "colecao",'));
  assert.ok(!badges.includes("loadOwnedAcrossGames"));
  assert.ok(troca.includes("shared.loadOwnedFast(idsByGame).catch("));
  assert.ok(blog.includes("shared.loadOwnedFast(idsByGame)"));
  assert.ok(!blog.includes("loadOwnedAcrossGames"));
});

test("Desejos completa o setTotal e redesenha quando ele muda", () => {
  // `destas` = as cartas da passada que pediu o total: com a cópia guardada a
  // tela recebe as cartas duas vezes, e o redesenho só vale pras que estão nela.
  assert.ok(wishlist.includes("shared.enrichSetTotals(destas).then((mudou) => { if (mudou && cards === destas) render(); })"));
});

test("Badges: o total do set vem antes do laço por set, e o vintage não depende da marca da borda", () => {
  const enrich = badges.indexOf("await shared.enrichSetTotals(cards)");
  const laco = badges.indexOf("mine.forEach((c) => {");
  assert.ok(enrich > 0, "Badges precisa esperar o enrichSetTotals");
  assert.ok(laco > enrich, "o enrichSetTotals tem de rodar ANTES do laço bySet");
  assert.ok(badges.includes('mine.some((c) => c.game !== "pokemon" && shared.isVintageCard(c))'));
  assert.ok(!/\bc\.vintage\b/.test(badges), "a marca c.vintage não chega da borda");
  // O que impede zerar as conquistas continua, nas duas saídas: a conta que
  // quebra no meio e a carga que não veio (sem rede e sem cópia).
  assert.ok(badges.includes("const naoVeio = () => { render(); finish(); };"));
  assert.ok(badges.includes("calcula(catalog, repetido).catch(naoVeio);"));
  assert.ok(badges.includes(".catch(naoVeio);\n})();"));
});

test("Troca: só a busca migrou; a reserva do índice estático segue no caminho antigo", () => {
  assert.ok(troca.includes("shared.loadOwnedAcrossGames({ [jogo]: achados.map((e) => e.i) })"));
  assert.equal(troca.split("loadOwnedAcrossGames").length - 1, 1);
});

test("as páginas que dependem do conjunto inteiro continuam no caminho antigo", () => {
  assert.ok(fonte("src/collection.js").includes("shared.loadOwnedAcrossGames(idsByGame)"));
  assert.ok(fonte("src/scan.js").includes("shared.loadOwnedAcrossGames(porJogo)"));
});

test("Vendas: cartas pela borda com a cópia da Coleção; os chunks só pro que faltou", () => {
  const vendas = fonte("src/sales.js");
  assert.ok(vendas.includes('window.TCGGuardada.carrega(pedido, sairam ? "vendas" : "colecao", recebe, shared.loadFxRates())'));
  // Dividir a cópia "colecao" exige o MESMO pedido da Coleção.
  assert.ok(vendas.includes("const pedido = sairam ? shared.collectionLoadIds(ownedByGame, extras) : daColecao;"));
  assert.equal(vendas.split("loadOwnedAcrossGames").length - 1, 1);
  assert.ok(vendas.includes("shared.loadOwnedAcrossGames(faltam)"));
  const html = readFileSync(join(raiz, "sales.html"), "utf8");
  const ordem = ["src/shared.js", "src/colecao-guardada.js", "src/publicacao.js", "src/sales.js"].map((s) => html.indexOf(`src="${s}"`));
  assert.ok(ordem[0] > 0 && ordem.every((n, i) => !i || n > ordem[i - 1]), "sales.html precisa dos quatro, nesta ordem");
});

test("Vendas: o perfil público só sai com a carga conferida e os totais dos sets", () => {
  const vendas = fonte("src/sales.js");
  const conferiu = vendas.indexOf("confirmado = true;");
  assert.equal(vendas.split("confirmado = true;").length - 1, 1);
  const totais = vendas.indexOf("window.TCGPublicacao.loadCollectionIndexes(");
  assert.ok(totais > 0 && totais < conferiu, "sem os totais, a aba Sets de quem visita mostra tudo 100%");
  assert.ok(vendas.includes("if (!result || (result.parcial && !await completa(result))) return;"));
  assert.ok(vendas.includes("if (confirmado || !shared.getProfile().isPublic) return shared.publishProfile("));
});

test("Vendas: o markup em lote não zera o preço de carta que ainda não chegou", () => {
  const vendas = fonte("src/sales.js");
  assert.ok(vendas.includes("cond).value || 0) : null;"));
  assert.ok(vendas.includes("if (ref === null) return;"));
});

test("os totais do perfil: resumo por jogo em produção, fatias de reserva, fatia que falha vira vazio", async () => {
  const fatias = {
    "pokemon:progresso": { sets: [["Base", 102]], artists: [["Arita", 30]], pokemonTotals: { Mew: 5 } },
    "lorcana:progresso": { torto: 1 },
    "lorcana:sets": [{ name: "Chapter", cardIds: ["1-1", "1-2"] }],
    "lorcana:artists": null
  };
  const window = { SLEEVU: { manifest: true }, TCGShared: { loadGameIndexSlice: async (g, k) => fatias[`${g}:${k}`] ?? null } };
  new Function("window", readFileSync(join(raiz, "src/publicacao.js"), "utf8"))(window);
  const porJogo = await window.TCGPublicacao.loadCollectionIndexes(["pokemon", "lorcana", "magic"]);
  assert.equal(porJogo.magic, null);
  const m = window.TCG_INDEXES_MERGED;
  assert.deepEqual(m.sets, [{ game: "pokemon", name: "Base", total: 102 }, { game: "lorcana", name: "Chapter", cardIds: ["1-1", "1-2"] }]);
  assert.deepEqual(m.artists, [{ game: "pokemon", name: "Arita", total: 30 }]);
  assert.deepEqual(m.pokemonTotals, { Mew: 5 });
});

test("as listas e fichários do Portfólio só precisam dos IDs faltantes", () => {
  const portfolio = fonte("src/portfolio.js");
  assert.ok(portfolio.includes("shared.loadOwnedFast(porJogo)"));
  assert.ok(portfolio.includes("if (!id || cardsById.has(id)) return;"));
});
