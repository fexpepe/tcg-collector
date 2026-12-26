# Preço de carta vintage por vendas reais

Da venda na loja ao preço no site, sem abrir o Chrome e sem gastar com IA: a
máquina varre, lê a foto, classifica e faz a conta. Quem roda só confere a
lista das vendas mais caras antes da PR.

```
varre.mjs  →  fotos.mjs  →  exporta.mjs  →  ../precos-vendas.mjs  →  ../status-precos.mjs
 vendas        carta pela     .txt por        data/vintage/           docs/PRECOS.md
 cruas         foto           carta           precos-vendas.json      e /admin
```

A regra do preço está em [docs/PRECOS.md](../../docs/PRECOS.md).

## Passo a passo

`<bruto>` é uma pasta em `data/.cache/precos-vendas/` (fora do git: título e
foto de anúncio não entram no repositório). Exemplo com o Data Carddass:

```bash
B=data/.cache/precos-vendas/nrtdc-2026-12-25

# 1. A lista de cartas do jogo, com o perfil de leitura dos títulos
node scripts/precos-vendas/lista.mjs naruto nrt- "nrt-dc-*" "nrt-nf-*" "nrt-nx-*" --nome nrtdc > $B/lista.json

# 2. As vendas concluídas, uma loja por vez ou as duas em paralelo
node scripts/precos-vendas/varre.mjs --loja yahoo   --termo "ナルティメットカードバトル" --saida $B
node scripts/precos-vendas/varre.mjs --loja mercari --termo "ナルティメットカードバトル" --saida $B

# 3. A carta de cada foto (o scanner do site; 5 fotos por segundo)
node scripts/precos-vendas/fotos.mjs $B --jogo naruto
# Jogo com linhas irmãs que os vendedores confundem: segunda passada contra elas
# (no Dragon Ball Carddass: --jogo dbc --irmas dbsb,dbva,dbbw)

# 4. Conferir e exportar (--iene: o câmbio do dia, ienes por dólar)
node scripts/precos-vendas/exporta.mjs $B --iene 161.95 --confere
node scripts/precos-vendas/exporta.mjs $B --iene 161.95 --data 2026-12-25

# 5. Recalcular os preços e o registro
node scripts/precos-vendas.mjs data/vintage/precos-vendas/nrtdc-2026-12-25 --prefixo nrt-
node scripts/status-precos.mjs
```

Os passos 2 e 3 precisam do Playwright (`npm install --no-save playwright`, ou
`PLAYWRIGHT_DIR` com a pasta `node_modules` que já o tenha). Os dois retomam de
onde pararam: basta repetir o comando.

## Quanto demora

O passo 2 é o lento, de propósito: uma página a cada 30–45 s. O Mercari traz
~120 vendas por página e para na 100ª; termo maior que isso pede `--faixas` de
preço. O Yahoo traz 50 por página e guarda 180 dias. Um jogo inteiro leva
algumas horas de máquina ligada, sem ninguém na frente.

## Por que ler a foto

Metade dos anúncios do Naruto no Japão não escreve o número da carta. O
`fotos.mjs` usa a mesma rede do scanner do site pra dizer qual é. A foto nunca
decide sozinha:

- o título tem que falar do personagem da carta, e só dele (dois personagens é
  quase sempre um lote com uma carta na foto);
- lote, graduada, danificada e réplica continuam saindo pelo título;
- cartas de números diferentes com a mesma arte ficam sem dono;
- se o título diz um número e a foto mostra outra carta, a venda sai;
- se a foto é de uma linha irmã, ou de uma carta do jogo que não está na lista,
  a venda sai: "カードダス No.25 フリーザ 1996" era o Super Battle, a US$ 185, no
  lugar da No.25 do 第26弾;
- venda 5 vezes acima (ou 8 abaixo) das que têm código não entra pela foto.

Acerto medido em 500 vendas de cada jogo que têm o número no título
(25/12/2026). O corte é a nota e a folga mínimas pra segunda colocada:

| Jogo | Sem corte | Com o corte |
| --- | --- | --- |
| Data Carddass (folga 0,08) | 94% | 98% |
| Dragon Ball Carddass (nota 0,5, folga 0,13) | 73% | 98% |
| Naruto Card Game 2002 (folga 0,08) | 90% | 97% |

Jogo novo: rodar com `--mede 500` antes de confiar, e pôr o corte dele no perfil
(`S.corteFoto`) se o padrão errar demais.

E olhar quantas vendas a foto resgatou (a primeira linha do `exporta.mjs`). No
Naruto Card Game saíram 178 em 12 mil fotos, e era defeito: a carta 作-227 se
chama "ゲーム", todo título com "カードゲーム" parecia citar duas cartas, e a trava
do lote barrava. Sem o nome do produto no texto, foram 1.413. Depois, conferir
com a foto os preços altos que saem de uma ou duas vendas: é ali que aparece a
promo de outro jogo com o mesmo número, o pacote lacrado e o suporte de carta.
Foi assim que apareceram as duas caixas fechadas do Visual Adventure '95EX
(¥296.000 e ¥162.000), com a carta de cima na foto: título sem número e sem nome
agora só passa se couber no que a carta vale.

Nas linhas do `linhas.js` (26/12/2026) a foto também tira venda que o título
aceitaria. Foram casos vistos nas fotos de cartas caras:

- o número é de uma carta, o nome é de outra e a foto não confirma: "スーパーバトル
  612 孫悟空" era do 本弾;
- o número se repete numa série que o catálogo não tem (`pedeFoto`): a "No.18 セル"
  do Barcode Wars é da Amada, e a carta com "隠れ" já descascada é a que vinha por
  baixo;
- o título escolhe um volume e a foto mostra, com folga, o outro.

No Pokémon Carddass de 1996 a carta verde e a vermelha têm a mesma arte e só a
faixa de baixo muda. O `fotos.mjs` mede as duas cores na foto e escolhe a versão
por elas (`escolhePelaCor`), porque quase nenhum título diz qual é.

O que regra nenhuma pega (o jogo de 5 cartas com o nome de uma, a graduada que o
título não diz) vai num `descartes.json` na pasta do bruto, com o id do anúncio e
o motivo: `{ "z725038588": "foto: graduada PSA 8" }`.

## O que cada loja permite

Conferido em 25/12/2026. Reler antes de uma coleta grande.

| Loja | Pode varrer? |
| --- | --- |
| Yahoo Leilões | Sim, a busca de encerrados (o `robots.txt` só pede pra não usar `n=`). |
| Mercari | Sim, a busca (`/search`). |
| 130point (eBay) | **Não.** Os termos proíbem uso automatizado. |
| eBay direto | Não: login e verificação de robô. |
| GOAT Cards | Não: o `robots.txt` fecha pra todo robô. Só com autorização deles. |

Verificação de robô não se contorna: se uma loja recusar, o `varre.mjs` para.

## Jogo novo

1. `lista.mjs` com o prefixo dos sets do jogo.
2. Um leitor de título. O caminho curto é uma entrada no `LINHAS` de
   [linhas.js](linhas.js): um leitor só, em que cada jogo diz o que tem de
   diferente (a busca, as marcas de cada set, as linhas irmãs que não são dele).
   Os prefixos de código ("LK-C", "U-S") saem da própria lista. Depois,
   `lista.mjs … --perfil <nome>`. Jogo com manias demais ganha um perfil próprio
   em `extensao/perfis.js`. Nos dois casos, teste com títulos de verdade.
3. Uma página de cada loja pra ver como os vendedores escrevem, antes de
   soltar a varredura inteira.
4. O sync do jogo tem que ler a tabela (`renovaPrecosVendas`), e o prefixo entra
   no `JOGOS_DO_PREFIXO` do `precos-vendas.mjs`. Sem isso o build apaga o preço.

A pasta [`extensao/`](extensao/README.md) é o coletor antigo, que roda no
Chrome carta por carta. O classificador (`nucleo.js` e `perfis.js`) é o mesmo
nos dois; o `linhas.js` é só daqui.
