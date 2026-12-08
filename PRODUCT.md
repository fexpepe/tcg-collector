# Product

<!-- impeccable:product-schema 1 -->
<!-- Contexto de produto da skill de design (impeccable, .claude/skills/impeccable).
     Os títulos das seções ficam em inglês porque é por eles que a skill acha
     cada parte; o texto é em português, como o resto do repo. Não sobe pro
     site: o deploy apaga este arquivo junto com o CLAUDE.md. Escrito em
     2026-12-07 com as respostas do Fernando (público) e o que já estava
     decidido no README, ROADMAP e nas regras do CLAUDE.md. -->

## Platform

web

## Users

- **Colecionador moderno.** Cataloga a coleção por variante, idioma e condição,
  acompanha quanto ela vale e quer completar sets (Pokémon, One Piece, Lorcana,
  Magic e os outros jogos modernos). Usa muito no celular, inclusive a câmera
  pra achar a carta, e no desktop pra arrumar a coleção em lote.
- **Colecionador de vintage.** Procura jogos que acabaram (Carddass, Data
  Carddass, CCGs dos anos 90 e 2000) e linhas antigas que nenhum outro site
  lista. Vem atrás da lista completa, da imagem e da história do jogo.
- **Quem chega pelo Google.** Procura uma carta ou um set específico, ainda
  sem conta. Precisa achar a resposta (imagem, número, raridade, preço) na
  primeira tela e entender que pode guardar a carta numa coleção.

O jogador que monta deck usa o Sleevu (decks, export), mas não é o público
principal.

## Product Purpose

Um colecionador de cartas multi-TCG, grátis: catalogar por variante e condição,
montar binders e listas, acompanhar o valor da coleção no tempo e sincronizar
entre aparelhos. Sem plano pago, sem limite de cartas e com export a qualquer
momento. Sucesso é o colecionador registrar a coleção inteira aqui, de jogos
modernos e antigos, e voltar pra acompanhar.

## Positioning

- **Vintage é o diferencial.** Jogos mortos, sem loja, sem API e muitas vezes
  sem site, levantados carta a carta e guardados pra não sumir, cada um com a
  sua história ("Sobre" do jogo, com fonte). Nenhum concorrente cobre isso.
- **A alternativa livre ao Collectr.** O que lá é extra pago (sincronizar na
  nuvem, sem limite de cartas) aqui é grátis.
- **Preço localizado.** Valores em R$, US$ e €, com a moeda padrão seguindo o
  idioma da interface.

## Operating Context

- Três idiomas de interface: português, inglês e espanhol. Português é a
  origem do texto; a moeda padrão segue o idioma (pt = R$, en/es = US$).
- Tema escuro é o padrão; o claro existe e tem de funcionar igual.
- Celular primeiro: barra inferior em cápsula, busca com câmera (scanner),
  PWA instalável e app nativo (Capacitor) que embrulha o mesmo site.
- Páginas pessoais (Coleção, Painel, Portfólio, Desejos, Fichários, Vendas,
  Badges, Pastas, Meus decks) exigem conta: login por link no e-mail ou Google.
  Catálogo, sets, cartas, decks públicos, blog e perfis públicos são abertos.
- Cada jogo tem a sua cor, e a interface acende nela dentro do jogo. Fora de
  um jogo (Início, Coleção em "Todos os jogos") a cor é neutra.

## Capabilities and Constraints

- HTML estático + JS global + um `styles.css` único. Sem build de front e sem
  bundler (o deploy só junta, minifica e põe hash).
- CSP `default-src 'self'`: fonte, script e estilo moram no próprio site.
- Teto de peso do núcleo (`src/shared.js`) e teto de arquivos do Cloudflare
  Pages: componente novo reaproveita o que existe antes de criar.
- Todo texto de interface passa pelo `src/i18n.js` nos três idiomas.
- Alvo de toque de 44px no celular e campo de texto com 16px no toque.
- Ícones em SVG inline com traço e `currentColor`, nunca emoji nem glifo.
- Mesma IP = mesma cor: jogo novo de uma franquia que já existe usa a cor dela.

## Brand Commitments

- Nome **Sleevu** (sleevu.app). O wordmark é `assets/brand/sleevu-wordmark.svg`
  (o "s" dentro de um sleeve de carta), pintado com `currentColor`.
- Nomes internos com "tcg-collector" (chaves de armazenamento, projeto do
  Pages, caches) ficam como estão de propósito.

## Evidence on Hand

- Catálogo real: cerca de 50 jogos e centenas de milhares de páginas de carta,
  com imagem, número, raridade e, quando há fonte, preço e histórico.
- Imagens de carta são as oficiais ou escaneadas de fontes citadas. Não há
  foto enviada por usuário.
- Não temos depoimentos, número de usuários, logos de parceiros nem
  estudos de caso. Nada disso pode ser inventado numa tela.

## Product Principles

1. **Nenhuma carta sai do índice**, com ou sem imagem ou preço; sobre as
   cartas antigas só se escreve o que se pode provar.
2. **Grátis de verdade:** nada atrás de pagamento, sem limite, export sempre.
3. **A carta é o conteúdo.** A interface organiza, mede e some; quem aparece é
   a carta.
4. **Decisões fechadas não voltam:** sem upload de foto própria por carta ou
   slab; páginas pessoais só com conta; um único "Chinês" (simplificado como
   padrão).

## Accessibility & Inclusion

- Contraste AA (4,5:1 para texto) conferido nos DOIS temas, inclusive sobre
  as cápsulas e os fundos tingidos pela cor do jogo; cada cor nova ganha o par
  do tema claro.
- Foco de teclado visível em todo controle (anel de 2px na cor do jogo).
- Alvos de toque de 44px e nada que só responda ao hover.
