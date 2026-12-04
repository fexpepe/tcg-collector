# Coletor de vendas (extensão do Chrome)

Coleta as vendas concluídas de cada carta no **130point** (eBay, EUA), no
**Yahoo Leilões** e no **Mercari** (Japão) e exporta os três `.txt` que a CLI
`scripts/precos-vendas.mjs` transforma em preço de referência
(`data/vintage/precos-vendas.json`). A régua do preço fica em
`scripts/lib/precos-vendas.mjs`; a extensão só busca e exporta.

Substitui o coletor de colar no console (`scripts/precos-vendas/coletor.js`,
última versão em `git show bc5f00b0:scripts/precos-vendas/coletor.js`): mesma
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
4. **Espere.** 130point: 35–55 s entre cartas; Yahoo e Mercari: 25–40 s; +60 s
   a cada 10 cartas. ~8 h por loja em 744 cartas. O popup mostra o progresso
   de cada loja; o número no ícone é quantas lojas estão rodando.
5. **Exportar:** confira o nome da pasta e clique **Baixar os três .txt**. Os
   arquivos vão para `Downloads/precos-vendas/<nome>-<AAAA-MM-DD>/`. Mova a
   pasta para `data/vintage/precos-vendas/` e rode o comando que o popup
   mostra, por exemplo:
   ```bash
   node scripts/precos-vendas.mjs data/vintage/precos-vendas/hb-dx-glc-2026-12-05 --prefixo opcd-
   ```
   Dá pra exportar no meio da coleta (sai o que já foi buscado).

## O que ela faz sozinha

- **Verificação do Cloudflare no 130point** (~1×/hora): a página recarrega, a
  extensão espera a página de busca voltar e continua da carta seguinte.
  Ela **nunca** mexe na verificação. Se a verificação pedir um clique, o ícone
  mostra **!** e a loja fica "esperando": clique você na aba (**Ver aba**).
- **Bloqueio ou erro numa busca:** pausa 10 min e tenta de novo; na 3ª falha
  seguida a loja para (ponto vermelho no popup, **!** no ícone).
- **12 buscas vazias seguidas:** refaz uma carta que já veio cheia; se ela
  também vier vazia, para (bloqueio calado).
- **Aba fechada, que saiu do endereço ou que parou de dar sinal por 5 min:** a
  extensão reabre ou recarrega a aba da loja.
- **Uma aba por loja.** Só a aba que a extensão abriu coleta; outras abas da
  mesma loja ficam quietas. Se o coletor antigo (colado no console) ainda
  estiver rodando numa loja, a extensão espera ele terminar.

## Opção

- **Ao fim, refazer as cartas com 0 venda sem confirmação da loja:** depois da
  volta normal, busca de novo as cartas que deram 0 sem a loja confirmar (no
  130point, a confirmação é a chamada da busca ter voltado 200). Era o
  `SLV_REFAZ_ZEROS` do coletor antigo.

## Arquivos

| Arquivo | Onde roda | O quê |
|---|---|---|
| `nucleo.js` | popup, aba da loja, service worker, testes | classificador, exportação, lista e o laço (sem navegador) |
| `pagina.js` | aba da loja, mundo da página | as buscas das três lojas, a trava contra congelar, o relógio no Worker |
| `loja.js` | aba da loja, mundo isolado | o laço: lê e grava no `chrome.storage.local`, retoma depois de recarregar |
| `servico.js` | service worker | a aba de cada loja, computador acordado, vigia que reabre aba parada |
| `popup.*` | popup | lista, iniciar/pausar, progresso, exportar |

Os testes estão em `tests/precos-vendas-extensao.test.mjs`.
