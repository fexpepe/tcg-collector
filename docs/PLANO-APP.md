# App do Sleevu: análise e plano

Escrito em 22/12/2026 sobre a `main` remota (909e7721). No mesmo dia o Fernando
aceitou a D1 e a D2 (seção 10); as fases 0 e 1 estão na PR #524. As medições foram feitas em emulador Android de verdade no
GitHub Actions, não em celular; o que só o aparelho prova está marcado.

## Resumo

**Refazer a casca e manter o site.** O app passa a ser uma casca nativa fina
(Capacitor 9) que abre o `sleevu.app` de verdade, em vez de carregar uma cópia
do site dentro dela.

- **Atualiza sozinho e de graça.** Carta, preço, jogo novo, tela nova e scanner
  novo chegam no app no mesmo deploy do site. Loja só quando muda algo nativo.
- **É tão rápido quanto a cópia embutida**, e o "voltar" fica instantâneo:
  65 ms contra 492 ms.
- **Fica com cerca de 2 MB** no arquivo da loja. O pacote de hoje tem 130 MB.
- **Sem Capgo.** A assinatura de US$ 14 por mês deixa de ser necessária.
- **Android primeiro.** No iPhone a mesma casca serve de base, com um risco a
  mais na revisão da Apple (seção 8).

## 1. O app de hoje

Parou em 14/10. A `main` andou 639 commits, e só 4 tocaram no empacotador.

| Problema | Medida |
|---|---|
| O pacote engorda com o catálogo | 7 MB em outubro, 130 MB hoje: os scans de `assets/cards` (121 MB) entram no APK |
| Código sem minificar | `shared.js` com 776 KB, contra 74 KB transferidos no site |
| Perde o que o site ganhou | Sem service worker, sem borda, sem arquivo com hash |
| Rotas copiadas à mão | A ponte não conhece `/deck/…`, `/artist/…`, `/set/…` nem apelido de jogo |
| Jogo novo confunde app velho | Pelo código, jogo desconhecido vira Pokémon na tela e a coleção dele some da vista |
| Live update pago | O Capgo não cabe em custo zero |

**Correção de um diagnóstico meu.** Em outubro atribuí o scanner travado no
Galaxy S10 aos pedidos de dentro do Web Worker. No laboratório eles funcionam
nos Androids 14 e 17, e o código do Chromium confirma. A causa real no S10
segue desconhecida. Na casca nova o scanner roda igual ao do Chrome, onde ele
funcionou naquele aparelho, e o S10 é a prova que falta.

## 2. As opções

| | Pacote embutido (hoje) | **Casca + site ao vivo** | TWA (site no Chrome) | Refazer em nativo |
|---|---|---|---|---|
| Carta e preço novos | Sozinho | **Sozinho** | Sozinho | Sozinho |
| Jogo, tela e scanner novos | Live update próprio ou loja | **Sozinho** | Sozinho | Loja |
| Custo por mês | Zero, se hospedarmos o update | **Zero** | Zero | Zero |
| Código a manter | Site + ponte + empacotador | **Site + casca fina** | Site | Dois produtos |
| Recursos nativos | Sim | **Sim** | Quase nenhum | Sim |
| Login exigido pelo Google em abril/2027 | Dá para fazer | **Dá para fazer** | Sem caminho claro | Dá para fazer |
| AdSense no futuro | Contra a orientação do Google | **Permitido com o SDK do Google** | Permitido | Não se aplica |
| iPhone | Sim | **Sim, com mais risco** | Não existe | Sim |

**Por que não TWA.** É a opção mais simples e funciona. Mas o login mora no
navegador, fora do alcance do app, e o Google vai exigir restauração nativa da
sessão (seção 6). Em Samsung com o Samsung Internet como padrão, ela abre nele,
sem notificação em nome do app. E não existe no iPhone. Fica de plano B.

**Por que não nativo.** Seriam mais de 50 jogos e todas as telas escritos de novo, em
um segundo código que não se atualiza sozinho.

## 3. O que foi medido

Tempo até o primeiro conteúdo, em ms. Mediana de 6 medidas com rede boa e de 4
com 150 ms de atraso por ida e volta, todas as versões no mesmo emulador, em
ordem alternada. Android 17, WebView 149.

| Tela | Pacote | **Casca** | TWA | | Pacote (4G) | **Casca (4G)** | TWA (4G) |
|---|---|---|---|---|---|---|---|
| Abrir o app | 3632 | **3403** | 5095 | | 3725 | **3786** | 4483 |
| Sets do Pokémon | 506 | **434** | 785 | | 459 | **271** | 670 |
| Um set | 344 | **226** | 366 | | 256 | **238** | 318 |
| Voltar | 492 | **65** | 25 | | 284 | **23** | 17 |
| Carta | 207 | **170** | 343 | | 243 | **98** | 298 |
| Sets do One Piece | 276 | **255** | 1165 | | 520 | **227** | 836 |

Leitura honesta:

- **Pacote e casca empatam** na navegação; as diferenças pequenas são ruído do
  emulador. O ganho claro é o "voltar", que depende de WebView recente: no
  Android 14 do laboratório, com WebView 113, ele não liga.
- **A maior imagem da tela de Sets chega antes no pacote** (0,7 s contra 1,5 s).
  Entra na Fase 4.
- **Abrir leva mais de 3 s nas três versões.** O emulador não tem placa de
  vídeo, então o número absoluto não vale, mas é o ponto mais lento.
- A primeira visita da vida, sem nada guardado, depende da rede.

Provado também, com um projeto novo em Capacitor 9:

- a ponte nativa funciona nas páginas do `sleevu.app`, com e sem service worker;
- câmera pela página com foco manual, foco contínuo e lanterna;
- cabeçalho encaixado sob a barra de status, sem os remendos de outubro;
- scanner aberto com a câmera ao vivo;
- arquivo de loja (`.aab`) com 1,6 MB, ainda sem ícone e tela de abertura.

### No Galaxy S10 (25/12/2026)

Com o pacote encolhido, como o da loja, e a conta do Fernando:

| O quê | Medida |
|---|---|
| Abrir do zero até a tela pronta | 2,1 a 2,6 s |
| Voltar | 223 ms |
| Link do `sleevu.app` com o app fechado / aberto | 1,1 s / 1,9 s |
| Memória | 185 a 299 MB |
| Temperatura durante o teste | 27,5 a 28,9 °C |

Também passaram: scanner com a câmera a 2880 × 3840, vibração, folha de
compartilhar, minimizar e a idade segurando o login. Nenhum erro nativo.

O scanner atual leu uma carta de teste do começo ao fim na rodada com o
Capacitor 8, no pacote e no site ao vivo, em Android 14 e 17 (de 6 a 10 s).

**Armadilha achada:** a tela de "sem rede" padrão do Capacitor cobre o que já
estava guardado no aparelho. Precisa de tratamento próprio (Fase 1).

## 4. Como cada mudança chega

| Mudança | Caminho | Loja? |
|---|---|---|
| Carta, set, preço, imagem | Build diário do site | Não |
| Jogo novo | PR no site | Não |
| Tela, correção, texto, scanner | Merge na `main` | Não |
| Plugin nativo, permissão, ícone | Tag `vX.Y.Z` | Sim |
| Nível de Android exigido pelo Google | Tag, em geral uma vez por ano | Sim |

A política do Google Play libera JavaScript que chega pela rede em WebView. O
app aberto recebe a versão nova como o site instalado já faz hoje: baixa por
trás e troca quando a pessoa não está no meio de algo.

**Provado no Galaxy S10 em 25/12/2026.** Quem usou o app nos últimos 10 minutos
segue na versão guardada. Passado isso, a próxima abertura já vem na nova, e a
antiga some do aparelho em segundos (`CONFIRMACAO_VALE_MS` no `sw.js`).

**O outro lado:** um deploy ruim quebra o app na hora, como quebra o site. O que
protege é o que já existe (CI, varredura, volta de versão no Cloudflare), e a
bancada da Fase 0 entra na frente.

## 5. Por dentro

- **Casca:** Capacitor 9 abrindo o `sleevu.app`, com o mínimo de plugins. Os
  que o app não usa ficam desligados, porque a página enxerga todos.
- **Ajustes do WebView:** "voltar" instantâneo, cache maior e versão mínima 111,
  com aviso para atualizar (o CSS do site usa recursos que WebView velho não tem).
- **A cola mora no site:** um `src/app-casca.js` carregado só dentro do app cuida
  de login, compartilhar, salvar arquivo e botão voltar. Corrigir a cola também
  não pede loja.
- **Sai:** a ponte de 368 linhas, o empacotador, o Capgo e os desvios "se estiver
  no app" espalhados pelo site. O endereço passa a ser o do próprio site, então a
  pendência do CORS das imagens também acaba.
- **Segurança:** link para fora do `sleevu.app` abre no navegador. Um JavaScript
  estranho no site alcançaria os plugins; por isso poucos plugins e a CSP de hoje.

## 6. Fases

Cada item vira uma PR. "Só avança se" é o critério para passar de fase.

### Fase 0. Bancada Android

Levar o laboratório para a `main` como workflow. Roda à mão e em toda PR que
toca a casca: abre o app em dois Androids, navega, volta, abre a câmera, tira a
rede e guarda as telas. **Só avança se** a bancada pegar um defeito plantado.

### Fase 1. A casca nova

1. Projeto Capacitor 9 no lugar do atual, mantendo o id `app.sleevu`. Pede
   Android 8 ou mais novo. No iOS pede Xcode 27: conferir se o CI já tem.
2. Tela de "sem rede" que só aparece quando não há nada guardado.
3. Salvar e compartilhar arquivo (CSV, PNG, backup): o WebView não tem
   `navigator.share`, então usa o plugin.
4. Anúncio, Pix/Ko-fi e convite de instalar desligados no app.
5. Login pelo navegador, como está pronto hoje, adaptado à casca.
6. Link do `sleevu.app` abrindo no app. Pronto no app em 24/12/2026; no dia
   seguinte entrou o `assetlinks.json`, com a assinatura da loja.
7. Sessão fora do backup do Android (hoje o `allowBackup` leva tudo).
8. Remoção da ponte, do empacotador e do Capgo, se a D2 for aceita.

**Só avança se**, no seu Galaxy S10: topo e rodapé justos, scanner lendo carta
real, login completo, e uma mudança do site aparecendo sem instalar nada.

### Fase 2. Exigências da loja

- Denunciar e bloquear usuário e conteúdo (perfil, deck e venda públicos).
  Feito em 23/12/2026 (`src/denuncia.js`, migração `20261223a`).
- Página web para pedir a exclusão da conta e o RPC `delete_account` versionado.
  Feito em 23/12/2026 (`/delete-account`, migração `20261223c`). O endereço vai
  na ficha, em Segurança dos dados.
- Aceite dos termos antes de publicar algo.
  Feito em 23/12/2026: na tela de entrar (publicar exige conta), com as regras
  da comunidade em `/terms#regras`.
- Ficha, segurança dos dados, classificação e público a partir de 13 anos. Não
  mirar criança: os casos de remoção de app desse tipo que achei vêm daí.
  Feito em 23/12/2026 (`mobile/loja/README.md`), pronto para colar.
  Classificação enviada em 25/12/2026: 16 anos no Brasil.
- Entrada por senha para a equipe que revisa o app.
  Feito em 23/12/2026. Conta de revisão criada e provada no S10 em 25/12/2026.
- Conferir o que a lei brasileira de idade pede do app a partir de janeiro/2027.
  Estudado em 23/12/2026 (`docs/ECA-DIGITAL.md`): não segura o teste fechado.
  Perfil fechado por padrão (D6), página para responsáveis e, em 25/12/2026, a
  idade informada pela loja (`Idade.java`) e o controle dos pais, que esconde
  jogos com um PIN (`src/responsavel.js`): feitos.

**Só avança se** a prévia de lançamento do Play Console não apontar bloqueio.

### Fase 3. Teste fechado

Conta pessoal exige **12 testadores inscritos por 14 dias seguidos** antes da
produção. O relógio só começa com o app na loja, então vale entrar cedo e
melhorar durante. O primeiro envio é à mão.

**25/12/2026:** a 1.0.0 está no teste interno, só com o Fernando. Instalada pela
Play no S10, abre do zero em 0,75 s. Login e scanner passaram nela, com duas fotos de
carta e as duas certas; falta uma carta na mão. À noite, com os formulários completos, o
teste fechado foi enviado ao Google.

**29/12/2026: aprovado.** O teste fechado está no ar, sem nenhum problema apontado. Os 14
dias só contam com os 12 testadores dentro, e em 01/01/2027 ainda não havia nenhum
(`mobile/loja/README.md`).

### Fase 4. Melhor que a web

Na ordem do que mais pesa, medido na bancada e no S10:

1. **Abertura:** tela de abertura até o primeiro conteúdo e início antecipado do
   WebView. Testar levar os arquivos com hash dentro do app para a primeira
   abertura não depender da rede. No Android 15 em diante, a tela já pintada ainda pula
   49 px ao abrir, porque o app só descobre tarde que a página fica atrás das barras.
   Consertado na casca em 26/12/2026: sai na próxima versão da loja. Em 01/01/2027 sobrava
   um pulo, em 6 de 80 aberturas no emulador: a casca abria em `/hub` e o site trocava por
   `/home`, e a pergunta do Capacitor sobre uma página caía na outra. Agora ela abre direto
   em `/home` e não pergunta mais. De quebra, a tela pinta em cerca de 1 s no emulador, onde
   levava cerca de 6 s. Falta medir num celular. Sai na mesma versão da loja.
2. **Imagem principal dos Sets. No alvo em 26/12/2026.** A meta era sair de 1,5 s, na
   bancada, para perto de 0,7 s. No S10, com o site no ar: 0,5 s no Wi-Fi, e de 0,7 a
   0,8 s no 4G simulado (12 Mbps) com o logo ainda fora da memória. A tela também deixou
   de esperar a cotação do dólar na primeira visita, o que somava 0,4 s com rede boa e
   até 2,5 s com ela lenta. Pôr o logo no HTML pela borda pouparia uns 0,2 s, só nessa
   primeira vez, e pediria repetir no servidor as regras que escolhem o destaque: não
   compensa.
3. **Login por código:** seis números do e-mail digitados no app, sem sair dele.
   Depois, Google pelo seletor do Android. A equipe do Google entra por essa mesma tela e
   volta a revisar no pedido de produção: a entrada por senha continua.
4. Vibração na leitura do scanner e tela acesa durante a sessão. **Feito em
   24/12/2026:** o site já vibrava, e no app faltava só a permissão. A tela já
   ficava acesa: medido no S10, o vídeo da câmera a segura (sem o scanner ela
   apaga em 27 s, com ele passou de 60 s).
5. Aviso de queda de preço pelo push do Android (gratuito).
6. **Rolagem em set grande. Feito em 26/12/2026** (`src/fila-imagens.js`). Os "45 quadros
   por segundo" anotados aqui eram a conta da página: medida na saída da tela, a do S10
   roda a 59, antes e depois. O que atrapalhava só aparecia jogando a lista com força:
   - **Carta cinza depois de parar:** o navegador pedia a imagem de toda carta que
     passava voando, e as da tela ficavam no fim da fila. Num 4G simulado (12 Mbps) a tela
     levava de 2 a 3 s para se completar; agora, menos de 0,1 s. Numa internet ruim
     (1,6 Mbps), mais de 30 s viraram 2,4 a 2,7 s.
   - **Embalo cortado:** a lista crescia de 60 em 60 cartas, só perto do fim, e o dedo
     batia no fim de cada lote. Os mesmos oito gestos vão agora mais que o dobro.

   Vale só para grade de carta: Sets e Artistas seguem com o navegador.

### Fase 5. Login que se restaura (prazo: abril de 2027)

**O que o Google pede.** Quem troca de celular abre o app já com a conta, sem tocar em
nada. Vale para login opcional, e só pela API Restore Credentials: entrar com o Google ou
com passkey não conta, porque pede um toque. Quem não cumprir é avisado e pode perder
visibilidade e publicação. Detalhes e exceções o Google ainda vai publicar.

**Código pronto e desligado, revisado em 01/01/2027**, sem servidor nosso e sem custo. O app cria
uma chave no Google Play Services, e ela viaja para o celular novo com a cópia do
aparelho. O Supabase guarda a metade pública e devolve a conta: é o mesmo tipo de chave da
"passkey", que ele oferece em beta desde maio de 2026.

1. **Com a conta aberta:** o app cria a chave uma vez e a refaz a cada 90 dias, ou a cada
   7 se ela não pôde ir para a nuvem. Vale também para quem já estava dentro quando a
   versão nova chegar.
2. **Primeira abertura no celular novo:** se o aparelho trouxe a chave, ela assina um
   desafio e o Supabase devolve a conta, na tela que a pessoa tinha aberto. O celular novo
   cria a chave dele, e a do antigo continua valendo.
3. **Saiu da conta, ou entrou em outra:** a chave sai daquele celular e da cópia dele no
   Google. A que já foi para um celular novo continua valendo lá, como o Google recomenda.
   A metade do Supabase sai quando a mesma conta voltar a entrar por aquele aparelho, ou
   quando deixar de estar entre as 8 mais recentes.

São duas partes: o plugin `Restaura.java`, que só chega com versão nova na loja e engorda
o app em 0,5 MB, e a da página, em `src/app-casca.js`, que chega sozinha. Vale do Android 9
em diante. Sem o plugin ou sem as passkeys ligadas, a pessoa entra como sempre.

**Para ligar, nesta ordem:**

1. **Decidir o "Sair".** Hoje ele derruba a conta em todos os aparelhos: sair no celular
   velho, ou no computador, tira a conta e a chave do celular novo em até uma hora. O
   recomendado é valer só para aquele aparelho (`logout?scope=local`) e a Minha conta
   ganhar um "Sair de todos os aparelhos", que apague também as chaves. Ele faz falta
   para um celular perdido, e porque quem roubar uma sessão poderia criar uma chave
   própria, que sobrevive ao "Sair".
2. No painel do Supabase, em Authentication, ligar as passkeys com o domínio `sleevu.app` e
   estas origens (o site e as três assinaturas que a Play usa):

   ```
   https://sleevu.app
   android:apk-key-hash:qUCO6D4svyd8FFi2NS6fY-9nnZ6xHjM0Tm-8Wo14yc4
   android:apk-key-hash:MSr21uFiuJ3alSxs9njR0T07qZIsRuW7M85YYM0cq4A
   android:apk-key-hash:JqwpVJRIA4skOSKEu6FBbqSuquFbNBRuOtkyUE3b1kM
   ```

   **A assinatura de teste nunca entra:** a chave dela é pública. E o domínio não muda
   depois: trocar invalida todas as chaves.
3. Versão nova na loja.
4. Conferir no S10 com o app da loja: entrar, sair e entrar de novo.

**Provado entre 26/12/2026 e 01/01/2027**, sem encostar na produção:

- **Em emulador, com um Supabase de laboratório ao lado** (Android 16 e 17): criar a chave,
  voltar para a conta, trocar aos 90 dias, sair, entrar com outra conta (até com a criação
  falhando), conta com dez chaves e chave que o Supabase não conhece mais. O pacote
  encolhido como o da loja passou no mesmo roteiro.
- **No navegador, com o site de verdade e o Supabase de mentira:** a chave nasce boa em 50
  de 50 tempos de login. A primeira versão falhava na maioria, porque criava a chave na
  tela de entrar, que troca de página no meio. Quem entra por cima de outra conta nunca
  deixa a chave dela no aparelho.
- **A troca de celular inteira:** cópia, desinstalar, instalar e abrir. A conta voltou em
  cerca de 3 s, sem toque.
- **No S10:** o plugin criou, leu e apagou a chave, num app à parte. Falta ver com o da
  loja, depois de ligar.

Para repetir no emulador, o Android 17 pede Play Services 26.33.30 ou mais novo. Com um
mais velho a cópia de teste diz "0 packages", e parece defeito do app. O roteiro está na
branch `claude/lab-chave-1226` (não mesclar).

**Cuidados:**

- O desafio passa pela checagem de robô (Turnstile). O app primeiro pergunta ao aparelho se
  existe chave, e só com ela segue: quem nunca teve conta não nota nada. Quando a checagem
  pede um toque, aparece um cartão no pé da tela, que some sozinho em um minuto.
- Cabem 10 chaves por conta no Supabase, e desinstalar deixa uma para trás. Antes de criar
  outra, o app mantém as 8 mais recentes.
- Sem bloqueio de tela, ou com o backup do Google desligado, a chave não vai para a nuvem.
  Aí ela só passa na transferência direta entre os dois aparelhos.
- O Android não restaura app que já foi aberto. Quem abrir o Sleevu no meio da cópia do
  celular novo entra como sempre.
- Por estar em beta, o recurso do Supabase pode mudar. Reserva: guardar a própria sessão
  junto da chave (`largeBlob`, Play Services 26.43), que dispensa a passkey.

### Scanner 2

Não depende de nada daqui. É JavaScript, WASM e arquivos de dados: quando a
Fase 3 do `PLANO-SCANNER-2.md` (PR #519) for ao ar no site, está no app.
Da casca ele precisa de câmera, foco e armazenamento, que já foram provados. O
motor e o índice ficam guardados no aparelho. Módulo nativo só se as fotos reais
mostrarem que a câmera da página é o limite.

## 7. Riscos

| Risco | O que fazer |
|---|---|
| A documentação do Capacitor diz que abrir site ao vivo não é para produção | A ponte foi provada; a bancada vigia cada versão. Plano B: TWA |
| Google recusar por "só um site" | A regra barra site de terceiros, não o próprio. Login, câmera, compartilhar e offline dão corpo |
| Arte das cartas e pedido de prova de direitos | Vale para qualquer opção. Os ~7,3 mil scans sem licença (animecollection e dbzcollection) somam um segundo dono. Decisão D4 |
| Nome parecido com "Sleevd", que já está na Play | Consultado no INPI em 25/12/2026: nem "Sleevu" nem "Sleevd" têm pedido ou registro no Brasil. A mais próxima é "SLEEV" (processo 501863539, classes 9, 36 e 42), de cartão de pagamento e criptomoeda: não impede publicar, mas pode pesar se um dia o nome for registrado |
| Exigências técnicas da Play a partir de 15/02/2027 (memória e código) | Longe dos limites. Memória: 2 GB em celular de 4 GB, contra até 299 MB no S10. Código: a regra vale acima de 10 MB, e o pacote inteiro tem 1,7 MB. Acompanhar no Android vitals |
| Celular com WebView antigo | Versão mínima com aviso claro |

## 8. iPhone

Não tem custo zero: a Apple cobra **US$ 99 por ano**. Enquanto isso, o site
instalado na tela de início atende o iPhone.

A Apple recusa app que é "um site reempacotado" (regra 4.2), e abrir o site ao
vivo é o caso mais exposto. O caminho é chegar lá com as Fases 1 a 5 prontas. Se
ela recusar, o iPhone usa a versão com o site embutido, consertada: sem os scans,
minificada e com a atualização hospedada por nós. Também entra um login
equivalente ao do Google, como o "Entrar com Apple" (regra 4.8).

## 9. Custos

| Item | Valor |
|---|---|
| Google Play | US$ 25, uma vez, já pago |
| Compilação e bancada (GitHub Actions, repositório público) | Zero |
| Codemagic (assinar e enviar) | Zero até 250 minutos por mês |
| Push do Android | Zero |
| Capgo | Zero: o teste grátis acabou, sem assinatura nem cartão (visto em 25/12/2026) |
| Apple, quando for a hora | US$ 99 por ano |

## 10. Decisões do Fernando

1. **D1. Trocar o pacote embutido pela casca que abre o site ao vivo. Aceita em
   22/12/2026.** Muda a escolha de outubro, que era código embutido com Capgo.
2. **D2. Remover o Capgo e a trava do live update. Aceita em 22/12/2026.** Sem
   live update não há o que travar.
3. **D3. O app sai sem anúncio e sem Pix/Ko-fi. Decidida em 24/12/2026.** Vale para
   a primeira versão. O AdSense ainda não aprovou o site, e no app ele exige um
   SDK a mais.
4. **D4. Scans sem licença: entram no app como estão. Decidida em 22/12/2026.**
   Se der problema, as imagens saem depois. Como o app abre o site ao vivo, tirar
   é um deploy do site, sem versão nova na loja.
5. **D5. Doze testadores: o Fernando consegue reunir.** Respondida em 22/12/2026.
   São 12 pessoas com Android, inscritas por 14 dias seguidos.
6. **D6. O perfil público nasce desligado. Aceita em 23/12/2026.** A lei
   brasileira de idade pede o padrão mais fechado. Quem já tinha conta não
   mudou. Detalhes em `docs/ECA-DIGITAL.md`.

## 11. Como repetir as medições

Na branch `claude/lab-android-1222`, `mobile/lab/`:

- `compara.mjs`: as versões lado a lado (rodadas 50995662377 e 50999404587);
- `prova.mjs`: a casca em Capacitor 9 (rodada 50999602116);
- `lab.mjs`: Web Worker, scanner e uso sem rede (rodada 50994025170).

Rodam com `gh workflow run app-nativo.yml --ref claude/lab-android-1222`.
Supabase, medição e anúncios ficam bloqueados por DNS, para não entrar no
`/admin`.

Não verificado: a posição da Play sobre este tipo de casca em 2026 vem do texto da
regra, não de um caso; e não achei se a exigência de abril de 2027 vale para TWA.

## Fontes

- Login que se restaura: <https://support.google.com/googleplay/android-developer/answer/17492799>,
  <https://developer.android.com/identity/sign-in/restore-credentials-implementation>, teste em
  <https://developer.android.com/identity/sign-in/test-restore-credentials> e, do lado do
  Supabase, <https://supabase.com/docs/guides/auth/passkeys>
- Teste fechado de conta pessoal: <https://support.google.com/googleplay/android-developer/answer/14151465>
- WebView de site próprio: <https://support.google.com/googleplay/android-developer/answer/9899034>
- Código baixado pelo app: <https://support.google.com/googleplay/android-developer/answer/9888379>
- Conteúdo de usuários: <https://support.google.com/googleplay/android-developer/answer/9876937>
- Exclusão de conta: <https://support.google.com/googleplay/android-developer/answer/13327111>
- AdSense em app: <https://support.google.com/adsense/answer/48182> e <https://developers.google.com/admob/android/browser/webview>
- Capacitor, `server.url`: <https://capacitorjs.com/docs/config>; versão 9: <https://capacitorjs.com/docs/updating/9-0>
- TWA, navegadores: <https://github.com/GoogleChrome/android-browser-helper/blob/main/docs/trusted-web-activity-browser-support.md>
- Apple: <https://developer.apple.com/app-store/review/guidelines/>
- Preços: <https://codemagic.io/pricing/> e <https://docs.github.com/en/actions/reference/runners/github-hosted-runners>
