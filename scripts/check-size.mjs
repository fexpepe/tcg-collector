#!/usr/bin/env node
// Orçamento de peso do app shell.
//
// Por que existe: o elogio que o site persegue ("parece app, não trava") mora
// em dois números — quanto o navegador BAIXA e quanto ele PARSEIA a cada
// navegação. Como o site é multi-página sem bundler, o shared.js e o núcleo do
// CSS viajam em TODA página; cada feature nova os engorda um pouquinho e nada
// no CI acusava isso. Um teto explícito transforma "ficou mais pesado" numa
// decisão consciente (subir o teto, com o diff na frente) em vez de uma erosão
// silenciosa de vinte commits.
//
// Mede o que o usuário de fato recebe: minificado (esbuild, o mesmo do deploy)
// e comprimido (gzip -9 ≈ o que o Cloudflare serve; brotli seria ~15% menor
// ainda, então o teto é conservador de propósito).
//
// Uso:  node scripts/check-size.mjs --final .   (CI e deploy, após hash-assets)
//       node scripts/check-size.mjs <dir-com-os-minificados>   (prévia local)
//
// Ao estourar: não suba o teto por reflexo. Primeiro pergunte se o código novo
// precisa mesmo viver no shared.js — o padrão de injeção sob demanda existe
// (ui-editor.js) e é a saída certa pra bloco frio.
import { readFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { medirShell } from "./lib/peso-shell.mjs";

// Tetos em BYTES do arquivo minificado+gzipado. Medidos em 2026-08-29 com
// ~6% de folga: shared.js 70.924 e styles.css 39.970.
//
// 2026-09-03: teto do CSS sobe de 44.032 pra 46.080. O CSS cresceu ~4 KB gz em
// cinco dias de feature deliberada (showcase em pilha, modo compacto, linha de
// título com Ordenar/Visualização/Filtros) e estourou por ~130 bytes. Antes de
// subir, saiu o que era morto de verdade (.hero-cards, .tag-chip, um comentário
// mal fechado que vazava prosa pro CSS, duas @media iguais fundidas); o que
// sobrou de "duplicado" é o fallback de @media pras container queries, que é
// intencional. O número medido aqui é o CSS INTEIRO — em produção o split-css
// tira ~90 KB brutos do núcleo, então o que viaja por página é bem menor.
//
// 2026-09-06: teto do shared.js sobe de 76.800 pra 79.872. O núcleo já estava
// ~900 bytes gz acima desde a importação de backup com prévia/mesclar/desfazer
// (2026-09-05; a main falhava só neste passo), e a Pokédex "já tenho" põe mais
// ~300 bytes gz no shared (store + chave de sync + merge + backup — tem que
// viver aqui porque o sync e o backup são do núcleo). ~3 KB de folga pra não
// voltar a estourar no próximo bloco pequeno; bloco FRIO grande continua tendo
// que ir pra injeção sob demanda.
//
// 2026-09-10: teto do shared.js sobe de 79.872 pra 80.896. A main já estava a
// 148 bytes gz do teto (scanner + miniatura de hover das Impressões), e o
// espelho de imagens no R2 (mirrorImageUrl + espelho na frente da cadeia do
// <img>, +248 bytes gz) é bloco QUENTE — roda em toda grade — e não tem como
// ser injetado sob demanda. 1 KB de folga; o próximo bloco frio continua
// tendo que sair do núcleo.
//
// 2026-09-13: os dois tetos sobem — shared.js de 80.896 pra 81.920 e CSS de
// 46.080 pra 47.104. A main estava VERMELHA desde a tela de busca no molde de
// app (3bde76d): o CSS passou o teto por 14 bytes gz ali e ninguém viu, porque
// os oito commits seguintes de celular (tabbar, card da carta, linha compacta,
// ficha "Detalhes", chips da busca, cartão de patrimônio) só empilharam mais
// ~300 bytes gz em cima — cada um chegava com o CI já falhando e o e-mail de
// falha virou ruído. O shared.js, na mesma leva, ficou a 22 bytes do teto
// (vibrar() háptico do iOS + saneiaHistorico, ambos núcleo: sync e merge).
// Antes de subir, uma varredura de classe sem referência em HTML/JS só achou
// nome montado dinamicamente (variant-${}, rar-${}, is-${kind}, ctr-${v|h}) —
// nada morto pra cortar. ~700 bytes gz de folga no CSS e ~1 KB no JS; bloco
// FRIO grande continua tendo que ir pra injeção sob demanda.
// 2026-09-14: teto do CSS sobe de 47.104 pra 48.128. A main ficou vermelha de
// novo com a Lista de Desejo no molde da Coleção (c7e4b5b), o Admin 2.0
// (267fca3) e a limpeza das abas (380bc5e): +80 linhas de CSS, ~300 bytes gz
// acima do teto — e, como da outra vez, os commits seguintes chegaram com o
// CI já falhando. Neste mesmo dia saíram a página /graded (com a grade
// #gradedGrid) e a seção "Continuar de onde parou" do Hub, então o que dava
// pra cortar de morto já foi cortado. 1 KB de folga; o próximo bloco frio
// grande (o painel do Admin é candidato: só quem administra abre) tem que ir
// pra uma folha por área (split-css) ou injeção sob demanda, não pro núcleo.
//
// 2026-09-14: teto do CSS sobe de 48.128 pra 49.152. O fichário da página de
// set (páginas de bolsos com scroll-snap, setas, select e bolinhas) e os três
// cartões de resumo do set (barras por raridade/tipo + anel de progresso) são
// ~1,3 KB gz de CSS novo, e a main estava a ~1 KB do teto. Tudo é regra de
// UMA página (detail) — em produção o split-css tira do núcleo.
//
// 2026-09-14 (à noite): o CSS passa a ser medido DEPOIS do split por área, e o
// teto muda de 49.152 (arquivo inteiro) pra 33.792 (núcleo medido em 30.413
// + ~11%: a regra de origem é ~6%, mas com 6% o aviso de "95%" já nasceria
// aceso; o dia teve três subidas de teto, então a folga é um pouco maior). O número antigo somava ~90 KB brutos de CSS de página (decks,
// portfólio, binders, o fichário do set…) que a maioria das páginas nunca
// baixa — e era ele que subiu três vezes num só dia. O que toda página baixa
// é o núcleo, e é isso que este script diz medir desde a primeira linha; o
// CI agora roda o split-css --write antes da minificação, exatamente como o
// deploy. Na mesma leva entraram áreas e prefixos novos no split (coll-/prof-/
// ctr-/tag-/cond-, facet-/mkt-, trade-, gf-, faq-, favorite-/segmented-,
// notfound-, support-, adm-/ach-) e o shared.js perdeu ~7,7 KB gz pra módulos
// por página ou sob demanda (backup-import, card-rescue, facets); o teto dele
// NÃO muda — fica a folga.
//
// 2026-09-28: teto do shared.js sobe de 81.920 pra 82.944. A main estava a 172
// bytes gz do teto, e a linha "Marketplace EU" do popup da carta (o Cardmarket:
// o caminho de cada jogo na MARKETS, a busca no formato em que ele nomeia o
// produto e a troca pelo link direto quando a cotação da TCGdex chega com o
// idProduct) custa ~390 bytes gz. É bloco do PREVIEW, que monta o HTML das
// lojas de forma síncrona no open() — não tem pedaço pra injetar sob demanda
// sem tirar o bloco de lojas inteiro do núcleo (MARKETS, buscas da Liga/MYP,
// tabela da Classic Collection), que é o candidato da próxima vez que estourar.
// 1 KB de folga, como das outras vezes.
//
// 2026-09-29: teto do shared.js sobe de 82.944 pra 83.968. A main estava a 114
// bytes gz do teto, e o progresso de set contando a mesma carta em outra
// língua (EN↔PT) custa ~210 bytes gz: a chave sameCardKey, o índice da
// coleção, otherLanguageOwned e a preferência — usados pela lista de sets
// (app.js) e pela página do set (detail.js), por isso no núcleo. A parte que
// só a página do set usa (selo âmbar e véu do tile) saiu do variantTile pro
// detail.js antes de subir o teto: ela sozinha levava mais ~250 bytes gz.
// O bloco de lojas do preview segue como candidato a sair do núcleo.
//
// 2026-09-30: teto do shared.js sobe de 83.968 pra 84.992, a pedido do
// Fernando, pra caber o Cyberpunk TCG. A main estava a 25 bytes gz do teto
// (b8a7b527, depois de tirar 6 chaves mortas do export pra caber o
// skip-link), e o registro de um jogo no núcleo custa ~58 bytes gz: DATA_GAMES,
// GAME_COLOR, GAME_LABEL_KEY e a linha de lojas na MARKETS. Não há o que
// enxugar no registro em si; o espaço de verdade sai da F3 do docs/CATALOGO.md
// (nomes de set JA/vintage fora do shared.js, ~5,6 KB gz) ou das lojas do
// preview fora do núcleo. 1 KB de folga, como das outras vezes.
//
// 2026-10-01: teto do CSS núcleo sobe de 33.792 pra 34.816, pra caber o
// Sorcery: Contested Realm. A main estava a 6 bytes gz do teto (33.786, depois
// do WoW TCG e do LOTR TCG, que entraram no mesmo dia em sessões paralelas), e
// o accent de um jogo custa ~58 bytes gz: os dois blocos [data-game-accent]
// (escuro e claro), que já são o mínimo (os cinco tokens de todo jogo). O
// espaço de verdade sai de uma regra genérica de accent alimentada por um
// registro de cores (as 30+ regras por jogo pesam ~1 KB gz, ver a 5.4 do
// docs/CATALOGO.md) ou de rotear .detail-toolbar/.progress-mode pra área do
// set no split-css. 1 KB de folga, como das outras vezes.
//
// 2026-10-01 (mais tarde): teto do CSS núcleo sobe de 34.816 pra 35.840, a
// pedido do Fernando ("+2 KB pra ter teto pra novos jogos", contado a partir
// do 33.792 de antes do Sorcery). O Harry Potter TCG, o 4º jogo do dia, soma
// +63 bytes gz de accent em cima do Sorcery. Com 35.840 ficam ~1,8 KB de folga
// depois dos dois: uns 30 jogos no ritmo de ~60 bytes cada. A saída de verdade
// continua sendo a regra genérica de accent.
//
// 2026-10-01 (noite): teto do shared.js sobe de 84.992 pra 86.016, com o aval
// do Fernando. O Miracle Battle Carddass virou jogo próprio (mbc) com sete
// séries, e os 35 sets das quatro que entraram agora precisam de nome em
// inglês no VINTAGE_SET_EN (+595 bytes gz; o japonês segue como "nome
// original"). O registro do jogo saiu de graça (−19 B: as três linhas que ele
// substitui pesavam mais), a franquia nos 37 nomes que já existiam custou +74 B
// e o detector da migração da coleção +~150 B (a migração em si é o
// src/migra-mbc.js, sob demanda). A saída de verdade é a F3 do
// docs/CATALOGO.md: os nomes de set vintage fora do núcleo.
//
// 2026-11-11: teto do shared.js sobe de 86.016 pra 86.272 (+256 B), com o
// aval do Fernando, em dois passos de 128 B. São 41 cartas que estavam DUAS
// vezes no catálogo (a mesma carta, com o mesmo número e a mesma imagem, e
// com o mesmo título na página, o que o Google conta como cópia):
//   - 21 do Magic, que a busca paginada do Scryfall entregava em duas
//     páginas, e o H36 do Grand Box DX do One Piece Carddass (+198 B gz);
//   - 19 promos MEP do Pokémon, "mep-89" ao lado de "mep-089": a aposta de
//     id da fonte de preço, sem o zero, e a oficial da TCGdex (+117 B gz).
// Juntar o id de cada cópia no outro vai no ID_MERGES, que migra a coleção de
// quem marcou a cópia; a main estava a 133 B do teto (85.883). Sem o de-para,
// apagar a cópia largaria essa carta da coleção. Antes de subir, procurei
// espaço: a troca de prefixo não serve (o resolvedor corta o id no primeiro
// "-") e o `retired` por carta não some da grade. Ficam 74 B livres.
// 2026-11-12: mais 11 pares no mesmo teto (+108 B gz), as cartas do Magic que
// o Scryfall renumerou. A main tinha baixado pra 86.152 com o verso da carta
// sem imagem; ficam 12 B. O próximo par no ID_MERGES já pede teto novo.
//
// 2026-11-13: teto do CSS núcleo sobe de 35.840 pra 36.096 (+256 B), com o
// aval do Fernando ("Sim, subir o teto"). Três jogos do Naruto entram em
// duas PRs abertas ao mesmo tempo: o Naruto Boruto Card Game (#296) e o
// Naruto Mythos TCG e o Naruto Kayou (#298), cada um com o seu bloco de
// accent (~60 B gz). A #296 sozinha fica em 35.775, a 65 B do teto antigo, e
// as duas juntas passam dele. A mudança vai IGUAL nas duas PRs, pra nenhuma
// depender da ordem de merge. Da folga de ~1,8 KB de 01/10 sobraram 65 B em
// seis semanas e uns 25 jogos e linhas: a saída de verdade continua sendo a
// regra genérica de accent, que tira o bloco por jogo do núcleo.
//
// 2026-11-13: teto do CSS sobe de 36.096 pra 40.960 bytes (40 KB), pedido do
// Fernando ("subir pra 40, pra ter um teto mais largo pros outros tcgs").
// Super Battle, Visual Adventure e Super Barcode Wars viraram jogos (dbsb,
// dbva, dbbw), e as cores de destaque deles (escuro e claro, ~12 B gz cada
// bloco) passaram 36 B do teto de 35.840 (35.876). Cada jogo novo traz os dois
// blocos do [data-game-accent]: com a folga larga, não precisa de uma decisão
// a cada jogo, e o teto segue barrando um salto de verdade.
//
// 2026-11-22: teto do shared.js sobe de 86.272 pra 86.528 (+256 B), com o
// aval do Fernando ("Sim, subir 256 B"). O Fullmetal Alchemist (fma) entrou
// na main e a deixou em 86.270, a 2 B do teto; o Rush of Ikorr (ikorr), PR
// aberta no mesmo dia, soma ~34 B de registro (DATA_GAMES, GAME_COLOR e a
// linha do MARKETS) e os dois juntos dão 86.304. A varredura de export morto
// (chave do TCGShared sem leitor fora do shared.js) não achou nenhuma das
// 258. Com 256 B cabem uns 6 jogos no mesmo formato; a saída de verdade
// segue sendo tirar o MARKETS (só o popup da carta usa) do núcleo.
//
// 2026-11-24: teto do shared.js sobe de 86.528 pra 86.784 (+256 B), com o
// aval do Fernando ("Subir o teto +256 B"). A PR忍-1-R do Naruto 2002 passou
// de Normal pra Foil em 23/11 e as cópias guardadas no nome antigo ficaram
// órfãs: a carta dizia "Tenho 6" e o resto do site, 3. O conserto
// (VARIANTES_RENOMEADAS) leva a versão antiga pra nova em todo store e no
// blob da nuvem: +279 B gz depois de enxuto (tabela sem protótipo, a
// varredura do localStorage dividida com o ID_MERGES). Uma versão que só
// cobria coleção, pastas e listas ainda passava 58 B. A main estava em
// 86.354 (os filtros da #375 gastaram 115 B no mesmo dia) e fica em 86.633:
// sobram 151 B. A saída de verdade segue sendo o MARKETS fora do núcleo.
//
// 2026-12-27: o teto do shared.js NÃO sobe. O MARKETS já tinha saído (é o
// src/lojas.js) e os apelidos japoneses também (vão na carta, pelo build), e
// mesmo assim a main chegou a 86.779, a 5 B do teto. Saíram os desenhos dos
// gráficos de graduadas e do Preço da Comunidade, com a régua de tempo, pro
// src/grafico-preco.js (-1.407 B). As cores de tipo voltaram pro detail.js, a
// única tela que as usa, e as barras de distribuição da Coleção foram
// apagadas: os cartões delas mudaram pro Painel e ninguém mais as desenhava
// (-327 B). Ficou em 85.045, com 1.739 B livres. Próxima alavanca já medida: a imagem em canvas
// pra compartilhar (canvasCardHelpers e baixarCanvasPng), ~520 B. Ficou no
// núcleo porque a folha de compartilhar do celular só abre perto do toque da
// pessoa, e um download no meio pode passar da hora.
const final = process.argv[2] === "--final";
const dir = final ? process.argv[3] || "." : process.argv[2] || "/tmp/ci-min";
const shell = final ? medirShell(dir) : null;
const TETOS = [
  { arquivo: shell?.shared || "shared.js", teto: 86784, nota: "núcleo JS de toda página" },
  { arquivo: shell?.styles || "styles.min.css", teto: 40960, nota: "núcleo do CSS, depois do split por área" },
];

if (shell) {
  console.log("Shell inicial em bytes gzip (JS + CSS, sem dados, imagens ou módulos sob demanda)");
  console.log("Página                      Arquivos      CSS       PT       EN       ES");
  for (const { pagina, css, pt, en, es } of shell.paginas) {
    console.log(pagina.padEnd(27), [pt.arquivos, css, pt.bytes, en.bytes, es.bytes].map((n) => String(n).padStart(8)).join(" "));
  }
}

let falhou = false;

for (const { arquivo, teto, nota } of TETOS) {
  const caminho = join(dir, arquivo);
  if (!existsSync(caminho)) {
    console.error(`  ✗ ${arquivo} não encontrado em ${dir} — o passo de minificação rodou?`);
    falhou = true;
    continue;
  }
  const gz = gzipSync(readFileSync(caminho), { level: 9 }).length;
  const pct = Math.round((gz / teto) * 100);
  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
  if (gz > teto) {
    console.error(`  ✗ ${arquivo}: ${kb(gz)} gz — ESTOUROU o teto de ${kb(teto)} (${nota})`);
    falhou = true;
  } else {
    const alerta = pct >= 95 ? " ⚠ colado no teto" : "";
    console.log(`  ✓ ${arquivo}: ${kb(gz)} gz de ${kb(teto)} (${pct}%)${alerta}`);
  }
}

if (falhou) {
  console.error("\nOrçamento de peso estourado. Ou o código volta a caber, ou o teto sobe\nDE PROPÓSITO neste arquivo (com o porquê no commit).");
  process.exit(1);
}
console.log("\n  ✓ dentro do orçamento");
