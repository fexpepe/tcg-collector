# Coletor de imagens (extensão do Chrome)

Busca no **Mercari** fotos das cartas vintage que **não têm imagem nenhuma** no
catálogo e leva cada uma, já recortada, pra `assets/cards/<jogo>/<id>.webp`
(o mecanismo de imagem curada que os syncs já leem). Nenhuma foto entra sem
uma pessoa escolher e recortar: a busca só junta candidatas, e a **revisão**
decide.

Por que o Mercari: carta vintage sem fonte limpa. O Fernando aceitou foto de
anúncio de loja só nas linhas que ele liberou (Data Carddass Naruto e Card
Game 2002, carta sem imagem nenhuma; ver `assets/cards/naruto/README.md`) e o
Mercari como **última opção**, sabendo que pode vir erro (2026-12-08). O
Suruga-ya já foi lido inteiro pro Data Carddass (PR #397). Outra linha ou
outro jogo: perguntar antes.

## Instalar (uma vez)

1. Abra `chrome://extensions` e ligue o **Modo do desenvolvedor**.
2. **Carregar sem compactação** → a pasta `scripts/imagens-lojas/extensao/`.
3. Fixe o ícone "Sleevu · coletor de imagens" na barra.

Depois de mudar um arquivo da pasta, clique em **Atualizar** no cartão da
extensão.

## Uma coleta, passo a passo

1. **Gere a lista** das cartas sem imagem:
   ```bash
   node scripts/imagens-lojas/lista.mjs naruto nrt-dc- nrt-nf- nrt-nx- --nome naruto-data-carddass > lista.json
   ```
   (139 cartas em 2026-12-08.) Escolher a mesma lista de novo continua de
   onde parou.
2. **Popup → Escolher lista…** → `lista.json` → **Iniciar**. A extensão abre
   uma aba em `jp.mercari.com/robots.txt` e busca carta por carta:
   número + nome (`NX-143 うずまきナルト`) e, se não achou nada, só o número.
   25–40 s entre buscas, +60 s a cada 10: ~1–2 h pras 139. Pode fechar o
   popup e minimizar o Chrome (o computador não dorme e a aba não congela).
3. **Abrir a revisão** (pode abrir com a busca rodando). Pra cada carta:
   - ao lado, uma carta do **mesmo set** que já tem imagem, pra comparar a
     moldura;
   - as candidatas (até 8), com o título do anúncio e o link pra ele;
   - clique numa candidata e marque os **4 cantos da carta na ordem**:
     cima-esquerda, cima-direita, baixo-direita, baixo-esquerda. "Cima" é o
     topo da arte: carta deitada na foto sai em pé. O canto é onde as bordas
     retas se encontrariam (a carta tem canto arredondado; o recorte
     arredonda de novo). Arraste pra ajustar; as setas movem o último canto
     1 px (Shift: 10 px). **Foto 2/3/4** troca pra outra foto do anúncio.
   - **Aprovar** (Enter) ou **Nenhuma serve** (N). A próxima carta abre
     sozinha.
4. **Baixar as aprovadas**: vão para `Downloads/imagens-lojas/<lista>-<data>/`
   (uma `<id>.webp` por carta + `procedencia.json`). No repositório (PowerShell;
   a revisão mostra o comando com o nome certo da pasta):
   ```powershell
   node scripts/imagens-lojas.mjs "$env:USERPROFILE\Downloads\imagens-lojas\naruto-data-carddass-2026-12-08" --seco
   node scripts/imagens-lojas.mjs "$env:USERPROFILE\Downloads\imagens-lojas\naruto-data-carddass-2026-12-08"
   ```
   A CLI confere cada arquivo (WebP, 63:88, até 640 de largura), copia pra
   `assets/cards/<jogo>/` e grava de onde veio cada foto em
   `data/vintage/imagens-lojas.json` (anúncio, foto, título, data). Carta
   que já tem imagem fica de fora, com o motivo. Depois, o sync da linha
   leva a imagem pro `cards.js` (no Data Carddass,
   `node scripts/sync-naruto-dc-cross-formation.mjs --no-fetch`; o CI também
   roda no deploy).

## A receita do recorte

A mesma das fotos do Suruga-ya (README do `assets/cards/naruto`, 術-211):
63:88 na largura que a carta tem na foto, sem ampliar, no máximo 640; cantos
arredondados transparentes no raio 25,5/640; WebP q90 até ~420 px de largura,
q85 até 500, q80 a 640. O recorte endireita a perspectiva (homografia) e sai
com superamostragem 3×. A revisão avisa quando a carta tem menos de 260 px
de largura na foto.

## O que ela faz sozinha

- **Mercari sem resposta** (a página não carregou, ou 6 buscas seguidas sem
  anúncio nenhum): pausa 10 min e refaz a mesma busca; na 3ª falha seguida,
  para (ponto vermelho, **!** no ícone).
- **Aba fechada, fora do endereço ou calada por 5 min:** reabre ou recarrega,
  uma vez por sumiço de sinal.
- **Coletor de vendas no Mercari:** as duas extensões usam a mesma trava
  (`slv-coletor-mercari`), então nunca buscam juntas. Se a aba do Mercari do
  coletor de vendas estiver aberta, esta espera: feche aquela aba.

## O que o classificador descarta

O título do anúncio precisa ter o **número da carta** (qualquer escrita:
`NX-143`, `NX143`, `ＮＸ－１４３`, `NFF-1` = `NFF-001`, `NX-SPⅡ` = `NX-SP2`),
sem casar o vizinho (`NX-14` não casa `NX-143`, `NX-SPII` não casa
`NX-SPIII`). Fica de fora: lote (`まとめ`, `セット`, `2枚`…), título com outro
número de carta e anúncio que não é do Naruto (o `VJCF-2009` também é
promo do One Piece). Com o nome da carta no título, a candidata sobe na lista.

## Arquivos

| Arquivo | Onde roda | O quê |
|---|---|---|
| `nucleo.js` | aba, popup, revisão, service worker, testes | classificador, buscas, ritmo, recorte (homografia), procedência |
| `pagina.js` | aba do Mercari, mundo da página | a busca (props do React num iframe em sandbox), a trava, o relógio no Worker |
| `loja.js` | aba do Mercari, mundo isolado | o laço: lê e grava no `chrome.storage.local`, retoma depois de recarregar |
| `servico.js` | service worker | a aba, computador acordado, vigia |
| `popup.*` | popup | lista, iniciar/pausar, progresso |
| `revisao.*` | página da extensão | candidatas, recorte, aprovação, exportação |
| `estilo.css` | popup e revisão | — |

Fora da pasta: `scripts/imagens-lojas/lista.mjs` (a lista),
`scripts/imagens-lojas.mjs` + `scripts/lib/imagens-lojas.mjs` (a aplicação).
Testes em `tests/imagens-lojas.test.mjs`.
