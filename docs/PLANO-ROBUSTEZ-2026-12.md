# Plano de robustez e uso: dezembro de 2026

Análise feita em 21/12/2026 sobre a `main` remota (f50b72c5) e a produção.
A análise não alterou nada. Plano aceito pelo Fernando no mesmo dia, começando
pela Fase 1.

| Fase | Situação |
|---|---|
| 1A a 1D | Feitas (21/12/2026), testes em `tests/sync-nao-perde.test.mjs` |
| 1E | Feita (21/12/2026), `src/troca-de-conta.js`. Completada em 30/12/2026: sair da conta tira as cartas do aparelho (D1). Em 31/12/2026: o primeiro login de um aparelho soma os dois lados |
| 2A | Feita (21/12/2026), PR #509 |
| 2B | Feita (21/12/2026), PR #511. Falta medir no D1 de produção depois do deploy |
| 2C | Feita (21/12/2026), PR #512 |
| 2D | Não será feita: o aviso de anúncios fica (decisão D2) |
| 3A | Feita (21/12/2026), junto da 2B na PR #511 |
| 3B e 3D | Feitas (21/12/2026), PR #513 |
| 3C | Feita (21/12/2026), PR #514. O primeiro deploy na `main` é a prova final |
| 3E | Feita (21/12/2026), PR #515. Migração `20261222a` aplicada em 22/12/2026 |
| 3F | Smart Tiered Cache ligado em 22/12/2026. Faltam os dois secrets da purga (o Fernando cria) |
| 4A | Feita (22/12/2026), PR #516: `functions/ponte.js` e `src/junta-www.js` |
| 4B e 4C | Feitas (22/12/2026), no Cloudflare e com o ok do Fernando. As regras estão em docs/SEO.md |
| 5A | Feita (22/12/2026): Vendas em `src/sales.js`, com os totais em `src/publicacao.js` |
| 5B | Feita (22/12/2026), PR #520. As datas de Miracle Battle aparecem no próximo build completo |
| Depois da 5 | Logo do set, número da Pokédex e espécie de volta no perfil público (PR #521) e na Coleção do dono (PR #523), 22/12/2026 |

## 1. O que foi medido

| Área | Medida | Leitura |
|---|---|---|
| Velocidade (visitantes reais, 07 a 21/12) | LCP p75: 0,96 s no celular e 0,53 s no desktop. INP p75: 112 ms e 8 ms. CLS p75: 0 e 0,013 | Bom. Velocidade não é o gargalo |
| Erros do servidor | Nenhum 5xx nos pedidos de visitante nas últimas 23 h (os 504 do Cloudflare são do cache de Early Hints) | Bom |
| Erros de JS do próprio site | 17 em 30 dias (1,7 por mil páginas). 2.111 de 2.874 registros vêm do navegador do Instagram | Bom |
| Uso (30 dias) | 5.237 visitantes; 89 interagiram (1,7%); 27 cadastraram a 1ª carta (0,5%); 14 contas novas | Aqui está o gargalo |
| Volta no dia seguinte | 1,2% dos visitantes; 32,1% das contas | Quem cria conta volta |
| Scanner (30 dias) | 44 pessoas abriram, 7 leituras, 0 cartas adicionadas pelo funil | Falha de uso |
| Imagens (`img.sleevu.app`) | ~80% dos pedidos saem sem cache | Dá pra melhorar sem mexer na imagem |
| `www.sleevu.app` | Responde como site à parte: ~370 de 4.430 visitas em 15 dias (amostragem do Cloudflare) | Coleção sem conta fica separada |
| Robôs | 93,5% das páginas abertas | Pesa no servidor, não no visitante |

Campanha paga no ar entre 08 e 18/12: os visitantes dela puxam as taxas de uso pra baixo.

## 2. Problemas encontrados

Grau de certeza: **C** = conferido (código lido inteiro ou medido em produção);
**S** = simulado com o `shared.js` real na bancada de testes do projeto;
**H** = hipótese, a confirmar no começo do pacote.

### Coleção que não sobe ou é sobrescrita

1. **Editar antes de o site terminar de ler a nuvem** (C, S). O boot marca o estado local como "já enviado" (`src/shared.js`, laço do boot, `lastPushedByGame[g] = localJson`). A carta fica só naquele aparelho até outra edição no mesmo jogo.
2. **Aba antiga aberta num aparelho sobrescreve o outro** (C, S). O envio troca a linha inteira do jogo sem olhar se ela mudou na nuvem (`pushRemote`/`pushAllRemote`).
3. **Importar backup JSON não sobe** (C, S). `applyBackupImport` grava direto e não marca pendência.
4. **Fechar a página com um envio em andamento** (S). A lista do que mudou é limpa antes de o envio confirmar.
5. **Sair da conta logo depois de editar** (C, S). O logout não envia nada antes.
6. **Duas abas abertas** (S para vendas). Vendas, custos, decks, listas e fichários: a aba atrasada apaga o que a outra gravou.
7. **Aparelho compartilhado** (C, S). Sair mantém as cartas no aparelho; quem entrar depois recebe essas cartas na conta dele.
8. **"Desfazer" depois que a exclusão já subiu** (S). O item volta e some de novo no outro aparelho.
9. **Venda com armazenamento cheio** (C no código). A carta sai da coleção mesmo se a venda não gravou.

Não sei quantas pessoas já foram afetadas: nada disso gera erro nem registro.

### Primeira carta e busca

10. **Scanner sem câmera** (C). Tela preta que manda "Toque em Usar foto", mas o botão é um ícone sem texto. Não oferece buscar pelo nome, e o motivo da falha não é medido.
11. **Busca que devolve zero** (C, em produção): `farfetchd`, `hooh`, `op01120`, `charzard`, `bosss orders`, `pokemon 151 charizard`, `charizard secret rare`, `charizard japanese`.
12. **Botões de adicionar no cartão com 34 px** no celular (C); a regra do projeto é 44 px.
13. **Aviso de anúncios** cobre quase um quarto da tela na 1ª visita ao catálogo (C).

### Servidor e deploy

14. **Busca por jogo lê o jogo inteiro** (C, no D1 de produção). "charizard" em Pokémon: 82.737 linhas lidas; com `CROSS JOIN`, 3.328, com o mesmo total de 475 cartas. Busca sem resultado: 78.941 contra 6.
15. **Sem limite de espera** na busca e na API da coleção (C): banco lento deixa a pessoa esperando.
16. **Banco da busca atualizado antes da publicação do site** (C). Se a publicação falha, a busca mostra carta que o site ainda não tem.
17. **Falha ao atualizar o banco da busca não avisa** (C): só vai pro log, e o deploy fica verde.
18. **Uptime e healthcheck não testam** `/api/search` nem `/api/collection` (relatado na revisão, reconferir).
19. **Índice do catálogo velho depois do deploy** (C): faltam os secrets `CF_ZONE_ID` e `CF_PURGE_TOKEN`.
20. **Página de set e de carta em cache ainda lê o mapa do jogo a cada pedido** (relatado na revisão).
21. **Retrato diário do Admin parado em 16/12** (C); a causa é H (tempo esgotado no agendamento).

### Endereços

22. **`www.sleevu.app`** serve o site inteiro com armazenamento próprio (C).
23. **`sleevu.com.br`** não abre: o domínio raiz não resolve e o `www` devolve erro 530 (C).

### Catálogo (~451 mil cartas)

24. Todas têm nome e set. Faltam: imagem em ~18,8 mil (4,2%; Pokémon 10.898, Gundam War 6.534, Naruto 816), raridade em ~16,3 mil e data de lançamento em ~9,8 mil (DBZ 4.092, Duel Masters 2.334, DBS 1.524, Miracle Battle 941). Sem raridade ou data, a carta some do filtro ou cai no lugar errado da ordenação.

## 3. Fases

Cada pacote é uma PR, com teste que falha antes e passa depois.

### Fase 1: a coleção nunca se perde

- **1A. Pendência à prova de saída** (problemas 1, 3, 4, 5). Registrar a pendência antes de ler a nuvem; não marcar como enviado o jogo editado; só limpar depois da confirmação; importar e desfazer importação marcam pendência; sair da conta envia antes.
- **1B. Não sobrescrever o outro aparelho** (2, 8). Conferir a versão da linha antes de enviar; se mudou, baixar, mesclar e enviar. No boot, reenviar quando o mesclado for diferente do que está na nuvem.
- **1C. Duas abas e venda segura** (6, 9). Reler e mesclar antes de gravar; só tirar a carta depois que a venda gravou.
- **1D. Aviso visível** de "alterações ainda não salvas na nuvem", com "tentar agora".
- **1E. Troca de conta no mesmo aparelho** (7). Decidido: perguntar. "Manter separadas" guarda as cartas no aparelho até a outra conta voltar; "Juntar" mescla. Sem resposta, nada sobe nem desce.

Como ficou:

- A pendência é gravada no ato da edição e só sai quando o disco ainda é igual ao que foi enviado.
- Todo envio confere antes a versão da linha na nuvem; se mudou, baixa, mescla e envia. O mesmo acontece quando a aba volta pra tela.
- O envio de saída é condicional: o banco só troca a linha se a versão ainda é a que o aparelho viu.
- Vendas, custos, listas, decks, fichários, pastas, graduadas, itens manuais e preços acompanham o que outra aba grava.
- Vendas, custos e preço-alvo levam carimbo por item: mexer numa carta não traz de volta o valor velho de outra.
- Favoritos e Pokédex "já tenho" releem o disco quando a nuvem ou outra aba grava.
- Login e "Forçar sincronização" usam a mesma função e não sobem coleção incompleta quando o armazenamento está cheio.
- Uma revisão independente reproduziu nove casos a mais (sete já existiam na main); todos foram corrigidos e viraram teste ou ensaio no navegador.
- Limite conhecido: pastas da coleção, anúncios, graduadas e itens manuais seguem com "vence o bloco mais novo". Dois aparelhos editando o mesmo bloco sem se ver ainda ficam com a versão do último.
- Aparelho com o armazenamento cheio, em 02/01/2027: se o bloco da nuvem não cabe aqui, o que a pessoa edita depois **soma** ao da nuvem (`src/sem-espaco.js`). Antes o bloco velho, editado, ficava o mais novo e trocava o da conta inteiro (na bancada, de 61 pastas pra 2). Limites: num aparelho cheio, apagar uma pasta ou uma venda só vale pra conta depois que houver espaço; e, sem lugar nem pra anotação por item (uns 14 caracteres cada), o item mexido dos dois lados fica com o do bloco mais novo, e o apagado no outro aparelho pode voltar; pasta renomeada aqui e apagada lá volta, vazia; e, com o relógio do outro aparelho atrasado, o que ele mexe logo depois de uma soma daqui volta ao que era. Coleção, desejos, fichários, decks e listas são decididos item a item e ficaram como estavam: ali o risco é só do item editado.

Pronto quando: os nove casos viram testes e passam, e um ensaio com dois navegadores na mesma conta de teste não perde nada.

### Fase 2: chegar à primeira carta

- **2A. Scanner** (10): botões com texto "Tirar ou escolher foto" e "Buscar pelo nome"; mensagem diferente pra permissão negada e pra navegador do Instagram; medir o motivo.
- **2B. Busca que perdoa** (11): formas sem apóstrofo, hífen e espaço; nome do jogo e do idioma viram filtro; sem resultado, sugerir o nome mais próximo.
- **2C. Toque** (12): alvo de 44 px sem mudar o desenho do cartão.
- **2D. Aviso de anúncios** (13): **não será feita**, o aviso fica como está (decisão D2).

Pronto quando: as oito buscas acima acham a carta. Acompanhar por 30 dias: leituras por abertura do scanner, buscas sem resultado e ativações.

### Fase 3: servidor e deploy

- **3A.** `CROSS JOIN` na busca por jogo, com teste do plano da consulta (14).
- **3B.** Limite de espera de ~5 s, com o caminho de reserva que já existe (15).
- **3C.** Banco da busca depois da publicação; falha avisa; uptime testa as duas APIs (16, 17, 18).
- **3D.** Cache antes de ler o mapa do jogo (20).
- **3E.** Retrato diário do Admin (21) e aba que não troca pelo endereço.
- **3F. Cloudflare:** ligar o Smart Tiered Cache (grátis; menos imagem buscada na origem, mesma imagem) e criar os dois secrets da purga (19). Ligado em 22/12/2026 (`argo/tiered_caching` e `tiered_cache_smart_topology_enable` em `on`, na zona sleevu.app). Medida de antes, nas 23 h até a mudança: 249.626 de 265.493 pedidos de `img.sleevu.app` saíram como `miss` (94%). Para desfazer, os dois voltam a `off`; nenhum arquivo muda.

### Fase 4: um endereço só

- **4A.** Levar a coleção sem conta do `www` pro endereço principal. Tem que vir antes do 4B, senão essas pessoas veem a coleção vazia.
  - Como ficou: na primeira visita, o `sleevu.app` abre `www.sleevu.app/ponte` (`functions/ponte.js`) num iframe invisível, recebe o que está guardado lá e soma ao daqui (`src/junta-www.js`). Uma vez por navegador; nada é apagado no `www`. A entrada na conta já valia nos dois endereços (o cookie é do domínio inteiro).
  - Dá pra aposentar a ponte quando quase ninguém mais chegar por ela: tirar os dois arquivos, a linha do `shared.js`, o `frame-src` do `_headers` e a exceção da regra do 4B.
- **4B.** Redirecionar `www` por regra do Cloudflare, **menos `/ponte`** (a regra exata está em docs/SEO.md, "Fora do repositório"). O `tcg-collector.pages.dev` fica como está: scripts do projeto leem dele.
- **4C.** `sleevu.com.br` e `www.sleevu.com.br` levam ao `sleevu.app`.

### Fase 5: telas pesadas e dados

- **5A.** Vendas pelo caminho rápido que Coleção e Painel já usam (pendência 5.1 da revisão de novembro).
- **5B.** Data e raridade que tenham fonte, jogo a jogo, começando por DBS, Duel Masters e DBZ.
  - Como ficou (22/12/2026): Duel Masters, 2.304 das 2.334 cartas sem data; DBZ CCG, 3.336 de 4.092 com data e 1.384 de 1.398 com raridade; Miracle Battle, 900 de 941 com data. A fonte de cada uma está no comentário da tabela, no sync do jogo.
  - Sem fonte, ficou sem: as promos do DBS (os sets TPR e JPR, 1.524 cartas de 2017 a 2026 que o TCGplayer não data), os sets de promo do DBZ e do Miracle Battle, o Lost Episodes (as fontes discordam do ano), os dois brindes de revista do Miracle Battle, o `si` do Duel Masters e a raridade de 14 cartas do DBZ.
- As imagens que faltam seguem no trabalho paralelo.

## 4. Decisões do Fernando

- **D1. Aparelho compartilhado.** **Decidida em 21/12/2026: perguntar.** Pergunta quando entrar uma conta diferente da última: "Juntar as cartas deste aparelho à sua conta?" A alternativa é limpar o aparelho ao sair.
  **Completada em 30/12/2026: as duas coisas.** Sair agora também tira as cartas do aparelho, depois de conferir que a nuvem tem todas; sem conseguir conferir, pergunta, e quem sai mesmo assim reencontra as cartas no próximo login. O motivo: quem saía com tudo na nuvem lia "salvas SÓ neste aparelho", com convite pra criar conta. A pergunta de antes continua pra quando a sessão vence sozinha e outra conta entra, e passou a valer também pra carta marcada sem conta depois de alguém sair. "Juntar" agora soma os dois lados (até aqui valia "o mais novo vence", e uma pasta feita sem conta apagava as pastas da conta). Enquanto o dono do aparelho muda, nenhuma outra aba nem pedido que já estava no ar grava ou envia nada (`fechaSeVelha`, no `src/shared.js`). Testes em `tests/sair-da-conta.test.mjs` e `tests/troca-em-voo.test.mjs`.
  **Primeiro login, em 31/12/2026: soma sem perguntar.** Num aparelho em que nenhuma conta sincronizou antes, o login ainda caía na regra do sync: uma pasta feita sem conta trocava todas as da conta. Agora os dois lados são somados (`primeiroLogin`, no `src/troca-de-conta.js`), porque quem marcou cartas sem conta não pode perder nada ao entrar. Até a soma terminar o registro do dono fica em branco (`{ u: null }`), e nada desce nem sobe: sem rede a pessoa entra do mesmo jeito, vê a faixa "ainda não salvo" e a soma sai quando a nuvem responder. Quem já sincronizou no aparelho segue em "o mais novo vence". Testes em `tests/primeiro-login.test.mjs`.
- **D2. Aviso de anúncios.** **Decidida em 21/12/2026: manter o aviso.** A recomendação era outra: se o AdSense ainda não aprovou o site, desligar o aviso até aprovar. Não conferi o estado atual da aprovação.
- **D3. Cloudflare.** **Decidida em 22/12/2026: ligar o Smart Tiered Cache e aplicar os redirecionamentos.** O token da purga é o Fernando quem cria.

## 5. O que não entra

- Reescrever em framework ou trocar a hospedagem: a velocidade medida não justifica.
- Comprimir mais ou reduzir imagens.
- Os vetos e adiamentos já registrados na revisão de novembro.

## 6. O que não foi verificado

- Perda de coleção em contas reais: só simulação e leitura de código.
- Telas logadas (Coleção, Vendas, Fichários) com conta de teste.
- iPhone de verdade e o navegador do Instagram: só celular emulado.
- Supabase por dentro: sem acesso; os números vêm do `/admin`.
- Logos e totais set a set: a conferência foi carta a carta no banco da busca.
