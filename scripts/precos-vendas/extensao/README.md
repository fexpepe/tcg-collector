# Coletor de vendas (extensão do Chrome)

Coleta as vendas concluídas de cada carta no **130point** (eBay, EUA), no
**Yahoo Leilões** e no **Mercari** (Japão) e exporta os três `.txt` que a CLI
`scripts/precos-vendas.mjs` transforma em preço de referência
(`data/vintage/precos-vendas.json`). A régua do preço fica em
`scripts/lib/precos-vendas.mjs`; a extensão só busca e exporta.

Substitui o coletor de colar no console (`scripts/precos-vendas/coletor.js`,
última versão em `git show 3da7113c:scripts/precos-vendas/coletor.js`): mesma
busca, mesmo classificador, mesmo formato de exportação, mas roda sozinha do
começo ao fim.

## Instalar (uma vez)

1. Abra `chrome://extensions` e ligue o **Modo do desenvolvedor** (canto de cima).
2. **Carregar sem compactação** → escolha a pasta
   `scripts/precos-vendas/extensao/` do repositório.
3. Fixe o ícone "Sleevu · coletor de vendas" na barra (o quebra-cabeça).

Depois de mudar um arquivo da pasta, clique em **Atualizar** (seta circular) no
cartão da extensão em `chrome://extensions`.

## Uma coleta, passo a passo

1. **Gere a lista** de cartas a partir do catálogo:
   ```bash
   node scripts/precos-vendas/lista.mjs onepiece opcd- opcd-grand-box-dx opcd-grand-line-compilation-1 --nome hb-dx-glc > lista.json
   ```
2. **Popup → Escolher lista…** → `lista.json`. Escolher a mesma lista de novo
   continua a coleta de onde parou; uma lista diferente começa outra (as
   buscas de cada lista ficam separadas).
3. **Iniciar as três.** A extensão abre uma aba de cada loja
   (`130point.com/search`, `auctions.yahoo.co.jp/robots.txt`,
   `jp.mercari.com/robots.txt`) e começa. Pode fechar o popup e minimizar o
   Chrome: o computador não dorme enquanto alguma loja roda (a tela pode
   apagar) e as abas não congelam.
4. **Espere.** 130point e Mercari buscam carta por carta: 35–55 s entre
   cartas no 130point, 25–40 s no Mercari, +60 s a cada 10 cartas (~8 h por
   loja em 744 cartas). O **Yahoo** não busca carta por carta: pesquisa só
   `ハイパーバトル` e passa todas as páginas de leilões encerrados (~77 páginas
   de 100, 25–40 s entre elas, **~45 min**, a lista inteira de uma vez); no
   fim, cada venda vai pras cartas pelo número no título. O popup mostra o
   progresso de cada loja (no Yahoo, a página); o número no ícone é quantas
   lojas estão rodando.
5. **Exportar:** confira o nome da pasta e clique **Baixar os três .txt**. Os
   arquivos vão para `Downloads/precos-vendas/<nome>-<AAAA-MM-DD>/`. Mova a
   pasta para `data/vintage/precos-vendas/` e rode o comando que o popup
   mostra, por exemplo:
   ```bash
   node scripts/precos-vendas.mjs data/vintage/precos-vendas/hb-dx-glc-2026-12-05 --prefixo opcd-
   ```
   Dá pra exportar no meio da coleta (sai o que já foi buscado; do Yahoo, só
   depois que a varredura termina).

## O que ela faz sozinha

- **Verificação do Cloudflare no 130point** (~1×/hora): a página recarrega, a
  extensão espera a página de busca voltar e continua da carta seguinte.
  Ela **nunca** mexe na verificação. Se a verificação pedir um clique, o ícone
  mostra **!** e a loja fica "esperando": clique você na aba (**Ver aba**).
- **Bloqueio ou erro numa busca (ou numa página do Yahoo):** pausa 10 min e
  tenta de novo; na 3ª falha seguida a loja para (ponto vermelho no popup,
  **!** no ícone).
- **Yahoo recarregou no meio da varredura:** cada página fica guardada, e a
  varredura segue da seguinte. Parada há mais de 12 h, recomeça do zero (a
  lista do Yahoo já andou).
- **12 buscas vazias seguidas** (130point e Mercari): refaz uma carta que já
  veio cheia; se ela também vier vazia, para (bloqueio calado). No Yahoo, a
  1ª página vazia é que conta como bloqueio.
- **Aba fechada, que saiu do endereço ou que parou de dar sinal por 5 min:** a
  extensão reabre ou recarrega a aba da loja.
- **Uma aba por loja.** Só a aba que a extensão abriu coleta; outras abas da
  mesma loja ficam quietas. Se o coletor antigo (colado no console) ainda
  estiver rodando numa loja, a extensão espera ele terminar.

## Perfis de set (outros jogos)

A extensão nasceu pro Hyper Battle (número C04/S75, termo `ハイパーバトル`).
Outro jogo vintage escreve o título de outro jeito, então ganha um **perfil**
em `perfis.js`: a busca de cada loja, o termo da varredura do Yahoo e o
classificador. O `lista.mjs` põe o perfil na lista (`"perfil": "dbc"`) e o
resto da extensão segue igual. Lista sem perfil é o Hyper Battle de sempre.

- **`dbc`** — Dragon Ball Carddass 本弾 (2026-12-08, começou no 第1弾):
  ```bash
  node scripts/precos-vendas/lista.mjs dbc dbc-h01- dbc-h01 > lista.json
  node scripts/precos-vendas.mjs data/vintage/precos-vendas/dbc-h01-2026-12-08 --prefixo dbc-h01-
  ```
  A busca leva o **ano** do set (`ドラゴンボール カードダス 1988`): é o ano
  impresso que separa o original das reedições (1990, 1995, 2008) e dos
  弾 que recomeçam a numeração (第17弾, 第26弾, 特別弾). Mercari busca por
  nome da carta + ano (o termo sem nome cobre só ~8 semanas); o Yahoo varre
  o termo com o ano. Os testes estão em `tests/precos-vendas-perfil-dbc.test.mjs`.

## Opção

- **Ao fim, refazer as cartas com 0 venda sem confirmação da loja:** depois da
  volta normal, busca de novo as cartas que deram 0 sem a loja confirmar (no
  130point, a confirmação é a chamada da busca ter voltado 200). Era o
  `SLV_REFAZ_ZEROS` do coletor antigo. No Yahoo não há o que refazer: a
  varredura vê a loja inteira, então carta sem venda já é zero confirmado.

## Arquivos

| Arquivo | Onde roda | O quê |
|---|---|---|
| `nucleo.js` | popup, aba da loja, service worker, testes | classificador, exportação, lista e o laço (sem navegador) |
| `pagina.js` | aba da loja, mundo da página | as buscas das três lojas, a trava contra congelar, o relógio no Worker |
| `loja.js` | aba da loja, mundo isolado | o laço: lê e grava no `chrome.storage.local`, retoma depois de recarregar |
| `servico.js` | service worker | a aba de cada loja, computador acordado, vigia que reabre aba parada |
| `popup.*` | popup | lista, iniciar/pausar, progresso, exportar |

Os testes estão em `tests/precos-vendas-extensao.test.mjs`.
