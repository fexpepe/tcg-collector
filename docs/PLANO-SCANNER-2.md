# Scanner 2: reconhecer a carta pela imagem 

Escrito em 22/12/2026 sobre a `main` remota (4dac5a11). Era proposta; o Fernando
mandou seguir e as Fases 1, 2 e 3 saíram em 22 e 23/12. O motor novo é o de todo
mundo desde 23/12, também a mando dele; o antigo ficou de reserva. O histórico do
antigo está em
[PLANO-SCANNER.md](PLANO-SCANNER.md).

## Resumo

O scanner atual lê o código miúdo impresso na carta. Se não lê, não acha. As
refações melhoraram essa leitura, mas o limite é o método. A proposta é
inverter: **a imagem acha a carta, e o texto só desempata a versão**.

| Mesmas 144 fotos simuladas, 12 jogos modernos | Scanner de hoje (produção) | Protótipo |
|---|---|---|
| Achou a carta certa | 63 (44%) | 144 (100%) |
| Achou a versão exata | 53 (37%) | 128 (89%) |
| Mostrou outra carta | 6 | 0 |
| Não achou nada | 75 (52%) | 0 |

Foto simulada é otimista. Em **636 cartas de Pokémon fotografadas de verdade**,
o protótipo acertou 89%. O número que vale para o Sleevu é o das fotos reais
dos outros jogos: está no resultado das Fases 1 e 2, abaixo.

- **Escolher o jogo antes não é necessário, mas ajuda.** Nas 273 fotos reais do
  Fernando, procurar em todos os jogos dá 92,7% e com o jogo escolhido, 95,2%. O
  seletor fica como opção.
- **Ler sem disparar é viável:** a rede leva de 50 a 70 ms com a CPU freada de
  4 a 6 vezes no Chromium. Falta medir em aparelho.
- **Não exige app nativo:** roda no navegador, no PWA e no app Capacitor.

## 1. O scanner de hoje

### Acerto por jogo

Medido em sleevu.app, pela galeria, com a telemetria bloqueada para não entrar
no `/admin`. São 12 cartas por jogo, cenário "foto" (borrão leve, reflexo em
metade, contraste baixo).

| Jogo | Hoje: carta certa | Hoje: nada | Protótipo: carta certa | Protótipo: versão exata |
|---|---|---|---|---|
| Lorcana | 10 | 1 | 12 | 12 |
| Magic | 8 | 1 | 12 | 11 |
| One Piece | 8 | 3 | 12 | 10 |
| Dragon Ball Fusion World | 7 | 5 | 12 | 12 |
| Digimon | 7 | 5 | 12 | 12 |
| Riftbound | 7 | 5 | 12 | 11 |
| Gundam | 5 | 7 | 12 | 12 |
| Star Wars Unlimited | 5 | 7 | 12 | 12 |
| Pokémon | 3 | 8 | 12 | 11 |
| Flesh and Blood | 3 | 9 | 12 | 7 |
| Union Arena | 0 | 12 | 12 | 8 |
| Yu-Gi-Oh | 0 | 12 | 12 | 10 |

Com a imagem limpa do catálogo, sem defeito de foto, o de hoje acha 82 de 144
(57%). O problema não é só luz.

### O que a revisão do código mostrou (`src/scan.js`, linhas da main)

1. **Sem código lido, a leitura termina.** A linha 3803 devolve "nada" sem
   comparar a imagem com o catálogo.
2. **A imagem só procura com o set travado** (linha 3771). Nesse caso o celular
   ainda baixa as miniaturas do set e calcula as assinaturas na hora (~9 s).
3. **A assinatura é uma grade de cor de 16×22** (linha 1031). Serve para
   conferir poucos candidatos, não para procurar em 240 mil cartas.
4. **O acerto depende da velocidade do aparelho.** São oito passadas de OCR com
   teto de 5 s (linhas 56 e 1606): o celular lento faz menos passadas e lê menos.
5. **Cada jogo novo pede código próprio:** pistas de rodapé e formatos à mão
   (linhas 443 e 512). O arquivo já tem 4.083 linhas.

Dá para aproveitar a câmera, a rajada, as dicas de luz, a lista da sessão, a
trava de set, os sons, o diagnóstico e a tela. Troca-se o motor.

## 2. O que os concorrentes fazem

| App | O que se sabe do método | Jogo e set | Captura |
|---|---|---|---|
| [DeckTradr](https://play.google.com/store/apps/details?id=com.decktradr.app) | A empresa diz: índice no aparelho acha candidatas, o servidor confere | Pilha com impressão fixa | Várias cartas, revisão no fim |
| [CardFrame / Pokiframe](https://cardframescanner.com/) (mesmo app) | "IA", sem detalhe | Automático, com seletor no iOS | Pilha em movimento, ~1 s por carta |
| [ManaBox](https://manabox.app/guides/scanner/faq) | Documentado: acha a borda e reconhece pela arte | Só Magic; trava sets | Contínuo |
| [CollX](https://play.google.com/store/apps/details?id=app.collx.android) | "Busca visual", "deep learning" | Não informado | Não informado |
| [Dragon Shield](https://play.google.com/store/apps/details?id=pt.tscg.mtgmanager) | "Reconhecimento de imagem avançado" | Um app por jogo | Não informado |

**Nenhum app de consumidor pesquisado publica taxa de acerto com método.**
"Comprovadamente certo", portanto, não dá para afirmar de nenhum dos quatro
links. O DeckTradr tem avaliação de usuário dizendo que funciona em "75% das
vezes".

Os números que existem:

- [SortSwift](https://www.sortswift.com/recognition-accuracy), para lojas:
  98,6% a 99,7% de carta certa em Pokémon, Lorcana, Magic, One Piece, Yu-Gi-Oh
  e Gundam; 95,1% em Star Wars Unlimited. É autodeclarado e **deixa de fora as
  leituras de celular**.
- [TCG-AR](https://arxiv.org/abs/2607.02090), artigo de 2026: a mesma técnica
  desta proposta, com rede maior, acertou 85,1% em 636 fotos reais de Pokémon e
  pôs a certa entre as cinco primeiras em 96,2%.

O padrão de quem documenta: imagem primeiro, texto como desempate; reduzir o
universo quando dá (jogo, set); e só adicionar sozinho com confiança alta.

**API pronta** ([Ximilar](https://docs.ximilar.com/collectibles/recognition)):
cobre os jogos principais por cerca de US$ 0,007 a leitura, ou US$ 70 por
10 mil. Exigiria mandar a foto para fora. Não recomendo como motor; serve de
régua na Fase 1.

## 3. O protótipo

Uma rede pequena (MobileNetV4, 2,8 milhões de parâmetros) transforma a foto em
256 números, a "impressão digital" da carta. Cada carta do catálogo tem a sua,
e achar a carta é procurar a mais parecida.

- **Treino:** 8 minutos na RTX 5080 desta máquina, só com as imagens do
  catálogo e fotos simuladas na hora.
- **Índice:** 220 mil cartas de 12 jogos.
- **Prova sem cola:** as cartas do teste ficaram fora do treino (irmãs de mesma
  arte podem ter entrado). Por isso o teste que mais vale é o de jogo: Gundam,
  Riftbound, Magic e Yu-Gi-Oh ficaram **inteiros** fora e acertaram de 96,7% a
  100% na foto difícil. Carta ou jogo novo entra só calculando a impressão
  digital, sem treinar de novo.

| Fotos simuladas (1.440 por cenário), todos os jogos juntos | Carta certa | Versão exata | Exata entre as 5 primeiras |
|---|---|---|---|
| Limpa | 100% | 89,7% | 99,9% |
| Foto | 100% | 88,5% | 99,8% |
| Difícil (pouca luz, reflexo, torta, borrada) | 98,6% | 83,5% | 98,4% |

| 636 fotos reais de Pokémon, buscando em todos os jogos | Resultado |
|---|---|
| Carta certa | 89,0% |
| Versão exata | 81,4% |
| Quando responde só com confiança alta (jogo escolhido) | responde 89,5% das vezes e acerta 99,5% |

As fotos reais são da webcam do TCG-AR: cartas em francês contra catálogo em
inglês, ~144 px de largura, algumas tapadas ou cortadas. O celular dá mais
pixels, mas ali os cantos da carta vieram marcados à mão. Os erros se
concentram em carta tapada, cortada, escura ou reverse-holo desbotada.

### Limites conhecidos

- **"Carta certa" aceita outra impressão da mesma carta.** A versão exata é a
  parte difícil: reimpressões têm a mesma arte. Juntar o texto lido com uma
  regra simples subiu de 88,5% para 91,0%, mas piorou o One Piece (de 21 para
  17 em 24). A regra precisa ser melhor que essa.
- **A foto simulada parte do mesmo scan do índice.** Por isso dá 100%; na rua
  será menos.
- **Marca SAMPLE:** as referências da Bandai têm a marca, a carta real não.
  Apagando a faixa do meio da foto, o acerto cai para 95% no One Piece e 78% no
  Gundam. O teste é pessimista (apaga também a arte); o treino final deve
  apagar essa faixa de propósito.
- **Sem foto real de nenhum jogo além de Pokémon.**

## 4. Como fica por dentro

1. A câmera entrega o quadro e a rede calcula a impressão digital, sem toque.
2. A busca roda **no aparelho**. A foto continua sem sair dele.
3. Dois ou três quadros concordam com confiança alta: a carta entra na lista.
   Confiança baixa: mostra as cinco mais parecidas para tocar na certa.
4. Várias versões da mesma arte: o leitor de texto lê número e set só para
   escolher entre elas. Se não decidir, marca "Conferir".

| Download (uma vez) | Tamanho |
|---|---|
| Motor (ONNX Runtime Web, comprimido) | 3,8 MB |
| Rede que reconhece, em 16 bits | 5,7 MB (mesmo acerto dos 11,3 MB em 32 bits) |
| Rede que acha os cantos da carta, em 16 bits | 2,9 MB |
| Índice compacto (32 bytes por carta) | 14 MB com todos os jogos; só um jogo, de 0,1 MB a 3,3 MB (Magic) |
| Índice detalhado (256 bytes por carta) | 111 MB ao todo; Pokémon EN 5,6 MB, Yu-Gi-Oh 12 MB, Magic 26 MB |

**A busca em duas etapas** (medido em 23/12/2026): o compacto sozinho perde 6
pontos de acerto, mas ele escolhendo 100 candidatas e o detalhado decidindo só
entre elas dá o mesmo resultado do detalhado inteiro. Então o celular não precisa
baixar os 26 MB do Magic: baixa o pedaço compacto do jogo e pede o detalhe de 100
cartas (25 KB). O detalhe vem por trechos do próprio arquivo publicado (`Range`), uns
15 pedidos pequenos por leitura.

O scanner de hoje baixa ~3,5 MB. Os arquivos ficam no R2, um por jogo, sem pesar
no teto de arquivos do Pages.

Leitor de texto: o PP-OCR achou o número impresso em 79% de 288 fotos
simuladas. O Tesseract, no laboratório de novembro, leu 73 códigos de 139
(53%), com outras fotos.

Isto muda duas decisões do plano antigo, que deixava de fora o modelo próprio e
apostava em hash. O treino que "não se pagava" custou 8 minutos.

## 5. Fases

Cada fase é uma PR. O scanner atual continua no ar até a Fase 3 ganhar dele em
foto real.

| Fase | O que entrega | Só avança se |
|---|---|---|
| **1. Fotos reais** | Tela de captura só para o Fernando: escolhe a carta, tira a foto, ela vai para o banco de teste. 10 a 15 cartas por jogo em Pokémon, Magic, One Piece, Lorcana, Gundam e SWU, com e sem sleeve, foil incluído | Houver ao menos 60 fotos reais |
| **2. Rede e índice** | Treino final (todos os jogos e idiomas, SAMPLE apagado, foil e pouca luz), índice por jogo gerado no build, carta nova no job diário | Nas fotos reais: carta certa em 1º ≥ 95%, entre as 5 ≥ 98%, errada sem aviso ≤ 1% |
| **3. Motor novo no site** | Troca o motor e mantém a tela; primeiro atrás de um parâmetro, depois para todos. OCR atual vira reserva | Ganhar do atual nas mesmas fotos e responder em até 1,5 s no Galaxy S10 |
| **4. Leitura contínua** | Concordância entre quadros, cinco opções na dúvida, jogo e set como filtro visível | Nenhuma carta repetida ou errada entrando sozinha numa pilha de 50 |
| **5. Versão exata** | Comparar a foto de perto com a imagem oficial de cada edição (em 25/12/2026 entrou no lugar do PP-OCR) | Não aumentar os erros sem aviso |
| **6. Android** | App na Play Store com o scanner novo | Teste interno aprovado |

### Fase 1: como usar

A tela está em `/scanner-fotos` (atalho no topo do `/admin`), só para a conta de
admin. Construída em 22/12/2026.

1. No celular, busque a carta e toque na **versão exata** que está na mão. Se
   houver muitas, busque pelo número impresso.
2. Tire as cinco fotos do roteiro: normal, torta, de longe, pouca luz e
   reflexo. Marque "Com sleeve", "Foil" e o idioma quando for o caso.
3. Repita com 10 cartas por jogo. Sessenta fotos ao todo já permitem medir.
4. Toque em **Baixar** e passe o ZIP para o computador.
5. No computador: `node scripts/scanner-fotos.mjs <arquivo.zip>`. Ele confere
   cada foto, guarda em `data/.cache/scan-fotos/` e mostra o que falta.

As fotos ficam só no navegador do celular até o download: não vão para servidor
nenhum, e o arquivo sai sem localização (GPS). Limpar os dados do site apaga o
que não foi baixado.

Vintage entra na Fase 2 sem trabalho por jogo, porque a imagem não depende de
código impresso. O acerto nele ainda não foi medido.

### Fase 1: resultado (23/12/2026)

O Fernando mandou 273 fotos de 54 cartas (Pokémon 11, Magic, One Piece, Lorcana
e Gundam 10 cada, Dragon Ball Carddass 3). Nenhuma de Star Wars Unlimited. A
mesma régua para os dois: vale a mesma carta em outro idioma ou reimpressão,
conferida no olho, e não vale carta diferente com o mesmo nome.

| 273 fotos reais, todos os jogos juntos | Carta certa | Versão exata |
|---|---|---|
| Scanner no ar | 25% | 19% |
| Protótipo de 22/12 | 76% | 63% |
| Protótipo ajustado no mesmo dia (SAMPLE, reflexo e toploader simulados) | 89% | 71% |

O scanner no ar não respondeu nada em 196 das 273. O que mais derruba o
protótipo é reflexo forte por cima da arte; carta normal, torta, longe ou no
escuro fica acima de 90%.

### Fase 2: resultado (23/12/2026)

Treino final com 418 mil imagens de todos os jogos e idiomas (6 mil passos em
cada uma de duas etapas, uma hora e meia de placa de vídeo). As 54 cartas
fotografadas e as de arte igual ficaram de fora, então o número não tem cola.
Uma segunda rede, nova, acha os quatro cantos da carta na foto.

Mesmas 273 fotos, procurando entre 418 mil cartas:

| | Meta | Jogo escolhido | Todos os jogos |
|---|---|---|---|
| Carta certa em 1º | 95% | **95,2%** | 92,7% |
| Certa entre as 5 | 98% | 96,7% | 95,6% |
| Errada sem aviso, uma foto só | até 1% | **0,8%** | **0,4%** |
| Fotos em que responde com confiança | | 91% | 88% |

**A meta fechou em parte.** Falta entre as 5 primeiras, e falta em 1º lugar
quando procura em todos os jogos.

- **O que ainda erra é reflexo forte bem em cima da arte:** 87% com o jogo
  escolhido, contra 96 a 98% em foto normal, torta, de longe e no escuro.
- **Uma carta pesa sozinha:** o Goku prism do Carddass (`dbc-h01-1`) erra nas
  cinco fotos. A imagem do catálogo é um scan da trama brilhante, e na foto quase
  só aparece o desenho. Sem ela: 97,0% em 1º e 98,5% entre as 5, com o jogo
  escolhido. Prism vintage deve ser o ponto fraco.
- **Olhando várias fotos da mesma carta**, que é o que a câmera ao vivo faz, e
  ficando com a resposta mais confiante, 53 das 54 cartas saem certas, com ou sem
  jogo escolhido.
- **Versão exata: 78% com o jogo escolhido, 75% em todos.** As mesmas cartas em outro idioma ou reimpressas com a
  mesma arte. É o assunto da Fase 5.

**Com o índice publicado (23/12/2026, à tarde).** A primeira rodada do job no
GitHub levou 53 minutos, sem erro. As mesmas fotos, só com os arquivos de
`img.sleevu.app/scan/` (426 mil cartas) e a busca em duas etapas da Fase 3:

| | Meta | Jogo escolhido | Todos os jogos |
|---|---|---|---|
| Carta certa em 1º | 95% | **96,0%** | 94,5% |
| Certa entre as 5 | 98% | **98,2%** | 97,1% |
| Errada sem aviso, uma foto só | até 1% | **0,8%** | **0,8%** |

Com o jogo escolhido a meta fecha, por pouco. A diferença é quase toda o Goku
prism: o espelho guarda um scan diferente do que o laboratório baixou, e com ele
o Goku acerta quatro das cinco fotos. As 54 cartas saem certas ficando com a foto
mais confiante. Essa rodada deixou de fora 3.050 cartas com imagem no próprio
site (2.257 do Naruto, 788 do One Piece vintage); a correção é do mesmo dia.

**Confiança.** O que separa acerto de erro não é o quanto a foto parece com a
carta, é a **folga** para a primeira carta de arte diferente. Com folga de 0,05 o
erro sem aviso fica abaixo de 1%. Abaixo disso o scanner mostra as cinco opções
ou espera o próximo quadro.

**Ressalva.** Os ajustes de treino nasceram dos erros nestas mesmas fotos (sem
usar as fotos no treino), e a diferença entre as últimas redes testadas é de
poucas fotos. Para um número cego faltam ~60 fotos de cartas novas, com Star Wars
Unlimited se der, e de jogos ainda não fotografados.

**No ar:** o job `scripts/scan-indice.mjs` calcula as impressões depois do espelho
de imagens e publica em `img.sleevu.app/scan/` (ver
[BACKEND.md](BACKEND.md)). Carta e jogo novos entram sozinhos.

### O índice sem buracos (25/12/2026)

Duas coisas erradas no que o job publicava:

- **10.323 cartas não estavam no compacto** (o índice usado em todos os jogos e nos jogos
  grandes, como One Piece, Magic e Pokémon chinês). Quem tinha a imagem idêntica à de outra
  carta do jogo entrava uma vez só, para economizar 370 KB em 15 MB. O scanner não sabia que
  a outra edição existia e dizia a errada sem perguntar. Agora entram todas.
- **34 cartas eram a figura "Image Coming Soon"** da loja, posta no lugar da foto que ainda
  não existe (22 no One Piece, 9 no Digimon, 2 no Dragon Ball Fusion World, 1 no Yu-Gi-Oh!).
  Saem do índice e voltam sozinhas quando a loja puser a foto. Para tirar outra figura
  dessas, é só pôr a imagem em `scripts/scan-rede/avisos/`.

O job refaz os arquivos uma vez, sem recalcular imagem (`REGRA`, no
`scripts/lib/scan-indice.mjs`). **Só vale no site depois que ele rodar.**

Com todas no índice, 19 mil cartas são iguais a outra para a rede: a imagem é a mesma, ou só
o número muda.

| O que separa as duas | Cartas | O que o scanner faz |
|---|---|---|
| O número | 8.830 | lê o número |
| Nada, e uma é a versão da outra: a foil do mesmo set, ou a promoção de lançamento que a loja ainda mostra com a foto da comum | 4.089 | responde a comum, e a outra fica em "+N opções" |
| Nada, e é reimpressão ou outra versão especial | 6.140 | pergunta "Qual edição?" |

- **Responder a comum é uma escolha, não uma leitura.** Quem tem a foil ou a promoção
  nessas cartas troca na mão (ou trava o set da promoção). Sem a regra, o scanner
  perguntaria em 47% das cartas do OP16 e do OP18 (One Piece) e em 46% das do FB12 (Fusion
  World). Ela é a `versaoDa`, no `src/scan-motor.js`.
- **Só vale com a imagem repetida.** Se a imagem oficial da promoção mostra o carimbo
  "Release Event" ou "Pre-Release", é a comparação de perto que decide: em 480 fotos
  simuladas de 120 pares de One Piece, Digimon, Dragon Ball Super, Fusion World e Union
  Arena, separou 89% e perguntou nas outras, sem erro calado. O que ainda escapa é o carimbo
  sobre fundo liso. No Flesh and Blood perguntou nas 72 fotos.
- **A folha de opções mostra em que as duas diferem.** Com a mesma imagem e o mesmo nome,
  sobra o fim do nome do set, que a linha única cortava. Agora o nome do set quebra de linha
  e o número aparece.

Nas 273 fotos reais nada mudou (96,0% com o jogo escolhido, 93,4% em todos os jogos). A
diferença aparece nas 450 simuladas, que são de 18 jogos:

| | Índice de antes | Completo, com a regra |
|---|---|---|
| Edição certa sem perguntar | 384 | 382 |
| Pergunta qual edição | 53 | 64 |
| Edição errada sem aviso | 13 | **4** |

As 4 que sobram são foils com a imagem da comum, em que ele respondeu a comum.

### Fase 3: como medir no aparelho

O motor novo abre sozinho. Para comparar com o antigo, abrir
**sleevu.app/explore?scanimg=0** e tocar na câmera ali mesmo: é ao abrir o scanner que a
escolha fica guardada no aparelho, e daí vale em todas as páginas. `?scanimg=1`, do
mesmo jeito, desfaz.

1. Na primeira vez ele pergunta o jogo e baixa de 13 a 16 MB. Depois abre na hora.
2. Para ver os tempos, segurar o botão de disparo (o redondo) por pouco mais de um
   segundo: liga o diagnóstico, com nota, folga, passadas e milissegundos por etapa.
3. A meta é o `motor` do diagnóstico em até 1.500 ms no Galaxy S10.

### Fase 3: resultado (23/12/2026)

Mesmas 273 fotos, agora com o código do site rodando no Chromium (`src/scan-motor.js`,
num worker) e os arquivos publicados. O scanner antigo acerta 25% nelas.

| | Meta da Fase 2 | Jogo escolhido | Todos os jogos |
|---|---|---|---|
| Carta certa em 1º | 95% | **96,7%** | 94,1% |
| Certa entre as 5 | 98% | 97,8% | 97,1% |
| Errada sem aviso, uma foto só | até 1% | **0,4%** (1 foto) | **0,4%** (1 foto) |
| Fotos em que responde com confiança | | 91,6% | 89,7% |
| Tempo por leitura no computador, mediana / 9 em cada 10 | | 74 / 221 ms | 140 / 490 ms |

Em foto normal, torta e de longe acerta 100% com o jogo escolhido; no escuro, 96%; com
reflexo forte em cima da arte, 87%.

- **O tempo no Galaxy S10 não foi medido.** A estimativa é de ~1 s por leitura, e
  passar disso nas difíceis. Saiu primeiro atrás de um parâmetro, à espera dessa
  medida, e foi ligado para todos no mesmo dia, sem ela, por decisão do Fernando. O
  `scan_done` leva a contagem e o tempo das leituras (`img`, `imgMs`): dá para ver nos
  aparelhos de verdade. iPhone também não foi testado. Desde 27/12/2026 a espera, a câmera e
  as dúvidas de quem usa, por aparelho, estão em `/admin` › Engajamento › Scanner.
- **O download passou um pouco do combinado em dois jogos.** O motor saiu maior do que
  a proposta previa (3,8 MB, e não 2,4). O total fica em 13 a 14 MB na maioria dos
  jogos, 14,7 no Pokémon (quatro idiomas) e 16 no Magic. Todos os jogos: 27 MB, e só
  se a pessoa escolher.
- **A leitura para cedo.** Uma foto boa se resolve com dois recortes; só a difícil passa
  pelos 18 (mais perto, mais longe, a moldura inteira). Cada sentido (de pé e de ponta-cabeça)
  é pontuado separado: juntos, uma foto ruim de um lado emprestava nota ao outro.
- **Nota mínima.** Os três erros calados da primeira medição tinham nota de 0,39 a 0,50
  com folga pequena. Abaixo de 0,45 agora só responde com folga de 0,15 ou mais.
- **Versões da mesma arte.** A rede olha a carta em 160 pontos de largura e não lê
  texto: entre a inglesa, a brasileira e a japonesa a ordem é quase sorteio. A carta
  entra na lista marcada para conferir, com as versões à mão, e no empate passa na
  frente o idioma do site ou o da última correção. Com o **set travado** a versão exata
  saiu em 1º em 64 de 66 fotos.
- **Reserva.** Se o motor não abre (navegador antigo, rede que caiu), se o jogo não tem
  carta no índice (três dos vintage) ou se algo quebra no meio, a sessão segue no leitor
  de código, com aviso.

A foto continua sem sair do aparelho. Para a busca vão só os números das cartas
parecidas.

### Fase 5: a edição (25/12/2026)

A rede reconhece a **arte**, e a inglesa, a brasileira, a japonesa e a reimpressão têm a
mesma. Depois dela, o `src/scan-edicao.js` compara a foto com a imagem oficial de cada
edição (450 pontos de largura) e só olha onde elas diferem: o texto, o símbolo, o número.
Roda no mesmo worker, a foto não sai do aparelho, e o que desce são as imagens das cartas
(38 KB por leitura, em média). O nome da carta aparece antes, e a edição logo depois.

Mesmas 273 fotos, com o código do site no Chromium:

| | Fase 3 | Comparando de perto |
|---|---|---|
| Edição certa sem perguntar, jogo escolhido | 68,1% | **91,9%** |
| Edição certa sem perguntar, todos os jogos | 66,3% | **89,4%** |
| Pergunta qual edição (jogo escolhido) | 53 fotos | 12 |
| Pergunta qual carta | 23 | 10 |
| Edição errada sem aviso | 10 | **0** |
| Carta errada sem aviso | 1 | **0** |
| Tempo a mais no computador, mediana / 9 em cada 10 | | 123 / 332 ms |

Num teste cego com 450 fotos simuladas de 18 jogos, com todas as cartas no índice, acertou
sozinho em 75% e perguntou nas outras, sem erro calado. Com o índice que estava publicado, 10
saíam com a edição errada: faltavam cartas nele (ver "O índice sem buracos"). **O tempo no
celular não foi medido.**

O que se aprendeu, e está escrito no código:

- **A edição certa pode não estar entre as comparadas** (não está no catálogo, ou ficou de
  fora da leitura). Por isso não basta ganhar das outras: o texto da foto precisa bater com
  o da escolhida. Isso separa bem escritas diferentes (inglês × japonês) e **não** separa
  português de inglês, em que muita letra coincide.
- **9,5 mil cartas chinesas do Pokémon usam a imagem da inglesa.** Se o texto da foto bate
  com o da inglesa, a chinesa sai do empate.
- **A marca "SAMPLE"** das imagens da Bandai e da Bushiroad só existe na imagem, nunca na
  carta. A faixa dela não conta.
- **Cerca de 25 mil cartas usam o mesmo arquivo de imagem que outra.** Nessas não há o que
  comparar. O que acontece com elas está em "O índice sem buracos".

As que ainda perguntavam eram reflexo em cima do texto e reimpressões em que só o número
muda (`M2a-057` × `MC-274`, `me02.5-159` × `sv06-129`). Dessas cuida a leitura do número,
mais abaixo.

#### Olhar de novo antes de perguntar

Nas 10 fotos em que o scanner perguntou **qual carta** era, havia reflexo em cima da arte,
carta torta ou pouca luz, e qualquer outra foto da mesma carta resolvia (10 de 10). A mesma
foto, só com a mão tremendo, resolvia 10 vezes em 60. Então, na dúvida, o scanner pede
"incline um pouco a carta" e olha outra vez quando a imagem muda e para (`DE_NOVO` e
`horaDeOlhar`, no `src/scan.js`). Vale também para "não reconheci a carta". Sem jeito em uns
3 segundos, pergunta como antes.

Na tela real com câmera falsa, partindo dessas 10 fotos e passando para uma foto normal da
mesma carta depois do aviso:

| | Jogo escolhido |
|---|---|
| Inclinando devagar: vira certeza sozinho | 10 de 10 |
| Inclinando depressa | 9 de 10 |
| Trocando de carta no meio: lê a nova | 10 de 10 |
| Trocando de carta no meio: a dúvida continua na lista | 6 de 6 |

São fotos trocadas na frente da câmera, não uma mão de verdade: **falta conferir no celular**.

- **Inclinar depressa e trocar de carta mudam a imagem do mesmo jeito.** Quem separa é o
  motor: se a carta de agora já estava entre as 2% do jogo mais parecidas com a foto em
  dúvida, é a mesma (36 de 40; outra carta do jogo, 11 de 308). Se não estava, a dúvida fica
  na lista e a nova entra como outro item.
- **A dúvida de edição fica de fora.** Outro quadro só separou duas edições em 1 de 72
  leituras, e em 2 decidiu errado. Quem resolve essas é o número, a seguir.
- **O uso real fica medido:** `denovo` e `denovoOk` no evento `scan_done` dizem quantas
  leituras olharam de novo e quantas saíram da dúvida.

#### Ler o número quando só ele muda

O número tem uns 10 px na imagem oficial, e a comparação de perto empatava quando era só ele
que mudava. Agora, nesse caso, o scanner volta à foto na resolução da câmera e lê só aquele
pedaço da carta (`src/scan-numero.js`). Não é um leitor de texto: a rede responde **qual dos
números em disputa** está impresso. Se nenhum sair claro, pergunta, como antes.

| | De perto | Com o número |
|---|---|---|
| Edição certa sem perguntar, jogo escolhido (273 fotos) | 91,9% | **96,0%** |
| Edição certa sem perguntar, todos os jogos | 89,4% | **93,4%** |
| Pergunta qual edição (jogo escolhido) | 12 fotos | **1** |
| Edição errada sem aviso | 0 | 0 |
| As mesmas fotos tremidas, 5 vezes cada: edição certa sem perguntar | 91,0% | **95,2%** |
| Tremidas: edição errada sem aviso | 1 de 1.365 | **0** |

Das 273, sobram 10 em que a pergunta é **qual carta**, e delas cuida o segundo olhar.

- **O número escolhe só entre as edições que a imagem deixou de pé.** Se os dois discordam,
  o scanner pergunta. Aconteceu 1 vez nas 1.365, e quem estava certo era o número.
- **Na dúvida, não lê.** "57" não sai de "157" nem do total do set, um algarismo sozinho não
  vale, e o segundo colocado tem de ficar longe. Em 253 tentativas, leu 211 e não errou
  nenhuma.
- **34 jogos têm o lugar do número medido** nas imagens oficiais (`LUGARES`). Ficaram de fora
  o Sorcery, que não tem número no catálogo, e jogos antigos em que ele muda de lugar.
- **Não separa edições de mesmo número**, como a foil e a comum. Se a imagem das duas é a
  mesma, vale a regra da comum (ver "O índice sem buracos").
- **Custa uns 60 ms no computador**, em 1 de cada 12 leituras, e uma rede de 0,5 MB baixada
  em segundo plano. **No celular não foi medido.** Sem a rede do número, pergunta.
- **O uso real fica medido:** `numero` e `numeroOk` no evento `scan_done`.

### Fase 4: ler sozinho com a carta na mão e com pouca luz (26/12/2026)

O scanner já lia sem toque, mas pedia o celular quase parado. Com o tremor de uma mão simulado
em cima das fotos, 3 em cada 10 não saíam sozinhas: tudo parecia movimento. No escuro faltava
também a luz mínima. O que mudou (o laço é o `AUTO`, no `src/scan.js`; o contorno, o
`contorno` do `src/scan-motor.js`):

- **"Parada" vale em relação à cena.** O movimento é uma fração do contraste dela, e um
  tremor de até um ponto não conta.
- **Com a borda da carta à vista, basta metade da luz de antes.**
- **Só lê de novo quando a carta sai do quadro.** O laço compara a cena com a da foto lida.
  Antes comparava duas amostras seguidas, e um reflexo passando somava outra cópia.
- **Sem carta na frente, não mostra palpite.** A rede sempre acha alguma parecida, até na
  mesa. Sem o contorno de uma carta na foto, só vale o que a imagem oficial confirmar
  encaixando nela.
- **A leitura que ninguém pediu é silenciosa.** O resultado na tela só dá lugar a outra
  carta. Um toque no botão durante ela espera, e lê em seguida.

Na tela do site, com câmera falsa e o jogo escolhido. "Antes" é o site no ar em 26/12:

| Leu sem toque | Antes | Agora |
|---|---|---|
| Câmera parada, 273 fotos | 260 | **272** |
| Mão tremendo, 137 fotos | 97 | **137** |
| Mão tremendo e um quarto da luz, as mesmas 137 | 104 | **131** |

Com a mão tremendo, a espera caiu de 4,0 para 1,9 s (mediana). O acerto não mudou: de 257 a
260 das 273 certas de primeira nas três situações, e nenhuma errada sem aviso.

| Sem carta na frente, 146 cenas | Antes | Agora |
|---|---|---|
| A tela fica como estava | 16 | **133** |
| Mostra uma carta em dúvida | 97 | 9 |
| Mostra uma carta como certa | 5 | **0** |
| Some com o resultado anterior, ou pisca | 28 | 4 |

São as cenas em que a rede deu palpite, entre 819 recortes de mesa e mão. Reflexo passando,
troca de carta, segunda cópia e mesa vazia, em 40 passos de 4 jogos: 40 certos (antes, 34).

- **Duas cartas de moldura igual, trocadas num instante,** são quase a mesma cena: em Magic,
  68 de 468 pares. Quando a cena dá um pulo e ainda lembra a foto, o laço lê de novo em
  silêncio, e a mesma carta não conta outra vez. Vê 99,8% de 2.436 pares.
- **Quase no breu** (5% da luz) ainda lê sozinho 185 das 273, e as outras pedem o botão. Ali
  saiu a única carta errada, num toque.
- **O laço pesa parecido.** Com o processador freado seis vezes, 46 ms por passada com a
  câmera parada (eram 38) e 44 com ela mexendo (eram 66).
- **Sem internet para baixar a imagem oficial**, a carta sem contorno (preta em mesa preta)
  precisa do botão.
- Tremor, troca e reflexo são simulados em cima de fotos de verdade. **Falta conferir na mão,
  no Android e no iPhone**, com a pilha de 50 cartas que é o critério desta fase.

#### A mesma carta contava duas vezes (26/12/2026)

Com a carta parada na frente, a leitura automática às vezes somava outra cópia na lista sem
ninguém ter trocado nada. Nas mesmas 273 fotos, com a luz e a mão simuladas em cima:

| A carta é a mesma, e | Somava outra | Agora |
|---|---|---|
| leva um tranco, e até 4 s depois passa um reflexo | 29 a 53 | **0 ou 1** |
| a lanterna acende, ou acende e apaga | 23 a 60 | **0** |
| um reflexo passa, aparece ou some durante a leitura | 28 a 57 | **1 ou 2** |
| um reflexo atravessa a carta em menos de 1 s | 34 a 60 | **1 a 7** |

Voltar de outro app com a carta ainda na frente também somava, nos 4 jogos testados na tela
(aqui caiu, mas só acabou na correção seguinte). No site, em 88 passos no celular e 88 no
computador, só sobrou errado o da pilha de cartas iguais (7 vezes), que já errava antes (6).

- **O que a cena andou vale até ela parar com a carta ali.** O tranco ficava guardado, e o
  reflexo de segundos depois passava por troca.
- **Outra cópia pede duas coisas:** a cena andou muito, e mais de 23% da carta virou outra
  coisa (40% desde 27/12). O reflexo anda tanto quanto uma troca, mas não põe nada no lugar dela.
- **A lanterna avisa o laço,** e ele espera a luz assentar. Durante uma leitura, só é saída o
  pulo grande ou o quadro sem carta.
- **Dez segundos depois de voltar de outro app,** a mesma carta ainda é a de antes de sair.
- **O preço foi na pilha de repetidas:** com a de cima saindo em 0,7 s, a igual que estava logo
  embaixo contava em 208 das 273 (eram 214). Resolvido em 27/12 (ver "A pilha de cartas iguais").
- **O laço pesa o mesmo:** a conta nova só roda com a cena mexendo, e custa 1,6 ms com o
  processador freado seis vezes.

#### Voltar de outro app, ou fechar a lista, ainda somava (26/12/2026)

A correção acima foi ao ar dizendo que voltar de outro app não somava mais. Conferida no site
publicado, somou em 4 de 8 voltas: no ensaio ela passava por sorte do instante da amostra. E o
mesmo acontecia ao fechar a lista, ou qualquer outra folha, com o celular fora do lugar: 4 de 22
vezes com a carta 20% deslocada, 18 de 22 com ela 30%.

O que havia em comum: **o laço ficou um tempo sem olhar**, o celular andou, e a volta é um pulo
só, igual ao de trocar de carta. Nas 273 fotos, a mesma carta somando outra cópia (de outro app,
com o vídeo demorando meio segundo pra andar, que é o pior caso):

| A pessoa volta com a carta | De outro app: antes | Agora | Fechando a lista: antes | Agora |
|---|---|---|---|---|
| 20% fora do lugar, e centraliza 1 s depois | 42 | **2** | 42 | **1** |
| 30% fora do lugar | 242 | **14** | 236 | **18** |
| 45% fora do lugar | 273 | **16** | 271 | **16** |
| fora do quadro | 273 | **13** | 271 | **23** |

- **O vídeo religado passa um instante sem imagem.** A amostra repetia a última de antes de
  sair, e o laço dava a carta por parada no lugar. Agora ele só olha depois de o vídeo tocar, e
  amostra idêntica não vale (no iPhone, onde o sistema pausa a câmera, o vídeo também demora).
- **Quem encerra a folga é a carta parada, ou os 10 segundos.** Antes bastava ler: a carta lida
  ainda torta encerrava, e centralizada contava outra vez. Vale para a de antes e para uma nova.
- **Fechar uma folha é voltar.** Abre a mesma folga.
- **A mesa lida no caminho não apaga a carta de antes.** Apagada, ela voltava como nova.
- **Corrigida na folha, a carta não volta como a errada** quando a câmera insiste nela.
- **Tirada da lista com ela ainda na frente, a carta não volta sozinha.** Conta de novo quando
  sair e entrar.
- **O preço:** a cópia igual trocada 1,2 s depois da volta conta em 253 das 273 (eram 262). Com
  a carta 10% fora do lugar e a troca 1 s depois da leitura, em 202 (eram 250).
- **Ainda soma** quem para 2,5 s com a carta 30% fora do lugar e só depois centraliza: 117 das
  273 vindo de outro app (eram 232), 130 fechando a lista (eram 237). Desde 27/12, 62 e 69.

#### A pilha de cartas iguais (27/12/2026)

Tirar a carta de cima de uma pilha com outra **igual** embaixo só contava em metade das vezes: a
de baixo tem a mesma cara, no mesmo lugar, e a cena quase não muda. Medir quanto ela se mexeu não
resolvia: apertar perdia mais pilhas, e afrouxar fazia um tranco contar.

O que essa troca tem de só dela: por um instante a carta está **duas vezes** no quadro, uma parada
no lugar e a outra saindo de cima (ou chegando, de quem empilha). Um tranco leva a carta inteira,
e um reflexo não desenha outra. É isso que o laço procura agora (`duasNaCena`, no `src/scan.js`).
A carta da cena guardada vira quadradinhos, e cada um é procurado na cena de agora. São duas
quando ela aparece andada e, no pedaço que descobriu, a mesma carta aparece no lugar.

| Nas 273 fotos, com outra igual embaixo | Antes | Agora |
|---|---|---|
| a de cima sai em 0,35 s | 109 | **253** |
| em 0,7 s | 208 | **269** |
| em 1,2 s | 236 | **268** |
| a mão puxa a de cima, em 0,7 s | 93 a 162 | **259 a 263** |
| a mão põe outra por cima, em 0,8 s | 123 a 168 | **259** |
| a de cima sai com a primeira ainda sendo lida | 1 a 41 | **203 a 251** |

Em 7.917 trocas sorteadas (lado, pressa, giro, altura e mão), contam 91% (eram 45%), e os mesmos
91% com a luz mudando no meio (eram 48%). Na tela do site, com cartas de 4 jogos, a segunda contou
em **81 de 82** trocas no celular (eram 38) e em **47 de 48** no computador (eram 24).

Com a pilha tendo a prova dela, a conta de quanto a cena andou pôde ficar mais exigente, e a mesma
carta soma menos à toa. Em 81 cenas sem troca nenhuma, foram de 1.244 para 551 cópias a mais em
22.113:

| A carta é a mesma, e | Antes | Agora |
|---|---|---|
| gira 15° e volta | 96 | **45** |
| o celular chega 30% mais perto e volta | 144 | **115** |
| a luz da sala apaga e volta | 38 | **16** |
| leva um tranco muito forte (20% da moldura) | 16 | **2** |
| o mesmo tranco, bem no fim da leitura | 135 | **37** |
| um reflexo largo passa bem no fim da leitura | 18 a 25 | **0 ou 1** |
| volta de outro app 30% fora do lugar, e só centraliza 2,5 s depois | 117 | **62** |

- **A luz não conta contra.** A mão faz sombra e a câmera se ajusta quando ela entra. Cada
  quadradinho é comparado com a luz que tem agora: sem isso, ali, uma em cada cinco não contava.
- **A carta que já se parece com ela mesma** andada (moldura, linhas de texto, listras) não é a
  segunda: o tanto que ela se repete sai da conta.
- **A borda vem do motor da imagem,** que já achou os cantos na leitura. Sem ela contam de 4 a 7
  pilhas a menos em cada cem.
- **A cena guardada acompanha a mão** que escorrega, mas não guarda um reflexo.
- **Com a cena se mexendo, o laço olha duas vezes mais rápido,** só pra isso. Contam nove pilhas
  a mais em cada cem.
- **O peso:** com a cena parada, nenhum. Mexendo, num navegador freado seis vezes, o laço passa
  de 5% para 7 a 8% do tempo, e a primeira conta de cada carta leva uns 15 ms.
- **O preço:** a cópia igual que desliza pro lugar em 2 s, com a mesa entre as duas, conta em 260
  das 273 (eram 268). Quatro cenas de reflexo subiram uma ou duas (de 273).
- **Ainda soma à toa** quem puxa a carta até a metade e devolve (172 das 273, eram 216), gira 20°
  e volta (136, eram 190) ou anda com o celular mais de um terço da carta e volta (216, eram 238).
- **Ainda falta** quem tira a de cima em um terço de segundo ou menos, e a carta quase sem desenho.
- As cenas são simuladas em cima de fotos de verdade. O Fernando conferiu na mão em 27/12/2026,
  no celular dele, e a pilha contou certo; não ficou anotado se era Android ou iPhone.

### Android

O app é uma casca em Capacitor que abre o `sleevu.app` ao vivo (PR #524). Como o
motor novo é JavaScript, WASM e arquivos de dados, ele chega no app no mesmo
deploy do site, sem passar pela loja.

Não recomendo reescrever em nativo por causa do scanner. A câmera nativa (foco
macro) fica como melhoria posterior, se as fotos reais mostrarem que o foco do
WebView é o gargalo.

## 6. Decisões do Fernando

1. **Aceita trocar o motor** de "ler o código" para "reconhecer a imagem"?
   Recomendo sim.
   *Ele mandou fazer as Fases 1 (22/12) e 2 (23/12/2026). A troca no site é a Fase 3.*
2. **Download na primeira vez** em que a pessoa abre o scanner: de 11 a 14 MB com
   um jogo escolhido, ~25 MB procurando em todos (a proposta falava em 15 a 20).
   Recomendo começar pelo jogo escolhido e baixar o resto só no Wi-Fi ou se a
   pessoa pedir. *Aceito em 23/12/2026, com um jogo escolhido; todos os jogos é uma
   opção. Ficou em 13 a 16 MB (ver o resultado da Fase 3).*
3. **Fotos reais:** *273 fotos de 54 cartas em 23/12/2026.* Faltam ~60 de cartas
   novas, para medir às cegas.

## Como repetir as medições

**Fotos reais (Fase 1):** depois do `scripts/scanner-fotos.mjs`, na pasta do
laboratório: `cantos.cjs` acha a carta em cada foto, `real.py` mede o protótipo
e `real_hoje.cjs` mede o scanner que está no ar nas mesmas fotos.

**Rede e índice (Fase 2):** em `fase2/`, `treino3.py` treina, `emb3.py` calcula o
índice, `crops.py` recorta as fotos pelos cantos, `sit.py`, `regra.py`, `duas.py` e
`quadros.py` medem.

**Motor do site (Fase 3):** em `fase3/`, `mede.cjs` abre o worker do site no Chromium
com as fotos e os arquivos publicados, `julgajs.py` dá os números da tabela e `tela.cjs`
percorre a tela com câmera falsa.

**A edição (Fase 5):** em `precisao-2026-12-25/`, `mede2.cjs` mede as 273 fotos com o worker
do site (a Fase 3 e a comparação, lado a lado), `av2.cjs` faz a mesma conta sem navegador e
aceita as fotos simuladas, e `tela.cjs` com `r10.cjs` percorre a tela. O segundo olhar:
`r15.cjs` faz as inclinadas e as trocas de carta na tela, `tremida.cjs` mede a mesma foto
tremida, `posto.cjs` a posição da carta certa e `longe.py` quanto a imagem muda. Duas etiquetas das
fotos estavam erradas e foram corrigidas: a do Curiel é a `op-695988`, e a do Lorcana
marcada `10-164` é a `10-219`.

**O índice e as cartas de imagem repetida:** na mesma pasta, `pub2.mjs` monta o índice
completo a partir do publicado, `gemeas4.cjs` conta quem resolve cada carta de imagem
repetida, `versoes.cjs` diz quando a regra da comum respondeu, e `num/pares_foto.py` com
`num/pares_mede.cjs` mede os pares com carimbo.

**O número (Fase 5):** na mesma pasta, `roda4.sh` mede as fotos com o worker do site, com e
sem o número (`TREM=5` treme cada uma), `r17.cjs` percorre a tela, e em `num/` estão o treino
da rede (`gera.py`, `treina.py`) e a busca dos lugares (`lugar2.py`, `mapa3.py`).

**Ler sozinho (Fase 4):** em `pouca-luz-2026-12-25/f3/`, `prodscan9.cjs` passa as 273 fotos
pela tela do site no ar com o scanner da worktree (`TREMOR`, `LUZ` e `RUIDO`; `VELHO=1` mede
o que está publicado), `vaziotela.cjs` faz as cenas sem carta e `fimvazio.cjs` as conta,
`cenas3.cjs` faz as cenas em movimento, `seca.cjs` as trocas instantâneas e `peso.cjs` o peso
do laço. `LUZ` multiplica o valor do pixel: um quarto da luz é 0.5325. Em `luz/`, o
`codigo2.cjs` roda sequências prontas pelas funções do `scan.js`, sem navegador.

**A pilha de iguais (Fase 4):** em `pilha-2026-12-27/`, `gera5.cjs` grava as cenas das 273 fotos,
`rl2.sh` passa uma ou mais versões do `scan.js` por elas (`LUZ=1` muda a luz no meio), `placar2.mjs`
e `resumo.mjs` contam, e `sabota.py` estraga cada linha nova pra ver se um teste acusa. Na tela do
site, `pilha.cjs`.

Scripts, modelo do protótipo e resultados em `data/.cache/scan-lab-2026-12/`
(fora do git, na checkout principal). As fotos reais são do conjunto de
avaliação do [TCG-AR](https://github.com/ULiege-VIULab/tcg-ar) (repositório
GPL-3), usadas só para medir: nada delas entrou no treino nem entra no site.

**Licença dos pesos de partida:** Apache-2.0, conferida em 23/12/2026 no cartão
das duas redes. Permite uso comercial. Origem, licença e como trocar de rede em
[scripts/scan-rede/LEIA-ME.md](../scripts/scan-rede/LEIA-ME.md).
