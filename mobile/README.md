# App do Sleevu (Android e iOS)

O app é uma **casca nativa fina que abre o `https://sleevu.app`**, feita com o
[Capacitor 9](https://capacitorjs.com). Não leva cópia do site dentro. O que se
publica no site chega no app no mesmo deploy, sem loja e sem custo mensal.

A escolha foi do Fernando em 22/12/2026, com medição. O modelo de outubro levava
o site embutido e se atualizava pelo Capgo (pago). As opções comparadas e os
números estão no `docs/PLANO-APP.md`.

## Como cada mudança chega

| O que mudou | Caminho |
|---|---|
| Carta, preço, set, jogo, tela, texto, scanner | Deploy do site. Nada a fazer no app |
| A cola com o nativo (`src/app-casca.js`) | Deploy do site |
| Plugin, permissão, ícone, versão do Capacitor ou do Android | **Loja**: tag `vX.Y.Z` → Codemagic compila e assina → o `.aab` vai no Play Console |

A tag vira a versão e, em número, o build (`v1.2.3` = 10203). O iPhone tem tag
própria, `ios-vX.Y.Z`, para quando houver conta da Apple.

Um deploy do site leva até 10 minutos para aparecer num app em uso: nessa janela ele
segue na versão guardada, e a tela aberta depois dela já vem na nova. Fechar o app
não adianta. Testando no celular, espere esse tempo antes de achar que não chegou.

## O que mora onde

| Caminho | O que é |
|---|---|
| `capacitor.config.json` | Id **`app.sleevu`** (permanente nas lojas), o endereço que o app abre e como ele nasce no Android: com a página atrás das barras do sistema e a hora clara, porque a abertura é escura |
| `android/.../MainActivity.java` | Tela de abertura, "voltar" instantâneo, download, versão mínima do WebView |
| `android/.../ClienteDoApp.java` | O que fazer sem rede e quando a página cai. Página nova precisa de `viewport-fit=cover`: o app não pergunta, conta com ele |
| `android/.../Idade.java` | A faixa de idade que a Google Play informa |
| `android/.../Restaura.java` | A chave que leva a conta para o celular novo |
| `android/.../res/raw/aviso.html` | A tela "sem internet" e a "atualize o WebView" |
| `ios/` | Projeto do iPhone. Compila no CI, ainda sem a tela de "sem rede" |
| `web/index.html` | Exigido pelo Capacitor; não aparece |
| `bancada.mjs` | O teste em Android de verdade |
| `loja/` | A ficha das lojas: textos, imagens e respostas dos formulários |
| `../src/app-casca.js` | A cola, do lado do site |
| `../src/theme.js` | Reconhece o app, carrega a cola e escolhe a tela de entrada |

Fora o `Idade.java` e o `Restaura.java`, só entram plugins oficiais do Capacitor, com
versão fixa. A página enxerga todos os plugins do app, então plugin novo aumenta o
alcance de um JavaScript estranho.

## O que o app faz diferente do site

- **Entra direto** no "Hoje no Sleevu" (`/home`), com ou sem conta.
- **Compartilhar e salvar** (CSV, imagem, backup) usam a folha do sistema, porque
  o WebView não tem `navigator.share` nem download.
- **Botão voltar do Android** fecha primeiro a janela ou o menu que estiver aberto.
  Sem nada aberto, volta no histórico; na primeira tela, minimiza. Ele vale como um
  Escape, então janela nova tem de fechar com essa tecla (o teste cobra).
- **Hora, bateria e botões do Android:** do Android 15 em diante, com WebView 140 ou mais
  novo, a página fica atrás deles. A cola troca a cor dos ícones conforme o que está por
  baixo, e os três botões ganham um fundo (`styles.css`). Nos outros, atrás das barras
  fica o fundo da casca, sempre escuro.
- **Sem anúncio, Pix e Ko-fi:** reprovam a revisão da loja.
- **Com menos de 13 anos, o login não abre**, quando a Google Play informa a idade
  (`docs/ECA-DIGITAL.md`). O APK de teste nunca recebe a resposta.
- **Sem imprimir fichário** nem aviso de preço por Web Push: o WebView não tem.
- **Link de fora** abre no navegador do aparelho.
- **Link do `sleevu.app`** tocado em outro app (carta, set, perfil, deck, coleção,
  blog) abre aqui. O `/login` não: o login do app usa essa página no navegador.
  Quem autoriza é o `.well-known/assetlinks.json` do site, com as três assinaturas
  que a Play usa. Para conferir no celular, `adb shell pm get-app-links app.sleevu`
  tem de dizer `verified`. O APK de teste fica de fora, porque a chave dele é
  pública; nele, ligue à mão:
  `adb shell pm set-app-links --package app.sleevu.teste 2 sleevu.app`.

O CSS e o JS sabem do app por `html[data-iab="app"]`. **O app instalado pode ser
mais velho que o site:** confira o plugin antes de usar (`tem(...)` na cola).

## Sem rede

O service worker do site funciona dentro do app, então o que já foi visto abre do
aparelho. A tela "Sem internet" só aparece quando não há nada guardado.

No app, a página registra o service worker como `sw.js?app=1`, e é por essa marca que
ele guarda também a cola. O user-agent não serve: dentro do service worker, o WebView
não inclui o `SleevuApp` que a casca acrescenta. Ao testar num navegador do computador,
não use `--user-agent`: ele vale também para o service worker e esconde a diferença.

Não use o `server.errorPath` do Capacitor. Ele cobre a página guardada e também
entra em qualquer 404 ou 503 do site.

## Login

O login não acontece dentro do app: o Google recusa WebView embutido, e o link do
e-mail abre no navegador.

1. O botão **Entrar** gera um segredo, guarda no aparelho por 30 min e abre
   `https://sleevu.app/login?app=<desafio>` no navegador do sistema.
2. Lá o login é o de sempre. O `shared.js` (`voltaDoLogin`) manda a volta para
   **`app.sleevu://login?code=…`**.
3. O app troca o código por sessão com o segredo e entra. Quem interceptar o link
   tem o código, mas não o segredo.

O link do e-mail precisa ser aberto **no celular do app**. No Supabase, em
**Authentication → URL Configuration → Redirect URLs**, tem de existir
`app.sleevu://login`. No iPhone o Google fica escondido até existir um login
equivalente (regra 4.8 da Apple).

A sessão fica fora do backup do Android (`allowBackup="false"` e `sem_backup.xml`).

### A conta no celular novo

Quem troca de aparelho abre o app já na conta. O Google exige isso a partir de abril de
2027 (`docs/PLANO-APP.md`, Fase 5).

- **Com a conta aberta**, o app cria uma chave no Google Play Services e o Supabase
  guarda a metade pública, como passkey. A chave viaja na cópia do aparelho, mesmo com o
  backup do app desligado.
- **Na primeira abertura do celular novo**, a chave assina um desafio e o Supabase
  devolve a conta. Quase sempre nada aparece na tela.
- **Sair da conta**, ou entrar em outra, apaga a chave daquele aparelho e da cópia dele no
  Google. A que já foi para outro celular continua valendo lá.

Só funciona com as passkeys ligadas no Supabase para `sleevu.app` e, como origem, o site
e as três assinaturas que a Play usa. A assinatura do APK de teste não entra: a chave dele
é pública. Sem isso, a pessoa entra como sempre.

### Conta de revisão das lojas

O Google e a Apple pedem um login que o revisor repita sozinho, sem código nem
link de e-mail. Para isso a tela de entrar do app tem o link **"Acesso da equipe
de revisão"** (`#loginRevisao`), que abre e-mail e senha ali mesmo. No site ele
não aparece. As contas normais não têm senha, então o caminho só serve à conta de
revisão.

Criada em 25/12/2026 e provada no app da loja, no S10. Para refazer:

1. No Supabase, **Authentication → Users → Add user**: um e-mail que você
   controle, uma senha forte e **Auto Confirm User** ligado.
2. Entre uma vez pelo app com ela, escolha o `@` e marque algumas cartas, para o
   revisor não cair em telas vazias.
3. No Play Console, **Conteúdo do app → Detalhes de login**, cole o e-mail, a
   senha e as instruções em inglês que estão na ficha da loja.

A senha fica só no Supabase e no Play Console, nunca neste repositório. Trocar ou
apagar a conta sem atualizar o Play Console pode reprovar a próxima versão.

## Testar

**No celular:** baixe o artefato `sleevu-teste-apk` do workflow **App nativo**
(fica 14 dias) e instale com "fontes desconhecidas". Ele abre o `sleevu.app`,
instala por cima do anterior e convive com o app da loja, porque usa o id
`app.sleevu.teste`.

A assinatura dele (`android/app/teste.keystore`) fica no repositório de propósito:
é uma chave de teste, sem valor. A chave da loja nunca entra aqui.

**Na PR:** o workflow compila Android e iOS e roda a **bancada** em dois
emuladores. Ela abre a prévia da branch e confere: primeira abertura sem rede, abertura
sem pulo, navegação, voltar, câmera, salvar arquivo, link externo, ida e volta do login e
uso sem rede. Nas telas do site que fotografa, confere também se a hora e os botões do
Android leem por cima, inclusive no scanner, na carta ampliada e no editor de
centralização, que são escuros nos dois temas. Na carta ampliada, em pé e deitada, o X e
a carta têm de ficar fora das barras; na folha que abre ao tocar numa carta do set, o
voltar (‹) também. As fotos ficam no artefato `bancada-android-*`.

**À mão**, contra a produção ou uma prévia:

```bash
gh workflow run app-nativo.yml --ref <branch> -f endereco=https://sleevu.app
```

**Compilar local** (Node 24, Android Studio ou Xcode 27):

```bash
cd mobile
npm ci
npx cap sync
npx cap open android
```

## Configuração fora do repositório

- **Codemagic**: repositório conectado (com o webhook, que é o que avisa da tag),
  keystore de upload `sleevu_upload` e, para o iPhone, a integração `sleevu_asc`.
  O envio para a Play é à mão; como automatizar está no `codemagic.yaml`.
- **Google Play, conta pessoal**: app criado em 25/12/2026, com a 1.0.0 no teste
  interno e, desde 29/12/2026, no teste fechado. Antes da produção, 12 testadores por
  14 dias seguidos. A situação está em `loja/README.md`.

## Falta

1. **Ligar a conta no celular novo** (acima), até abril de 2027. O código está pronto; os
   passos estão em `docs/PLANO-APP.md`, Fase 5.
2. **Push nativo** para a queda de preço.
3. **iPhone**: tela de "sem rede", login equivalente ao do Google, idade informada
   pela Apple e conta Apple.

## Ícone

As fontes ficam em `assets/`, geradas do `icon.svg`, com fundo `#0d0e12`. O
`@capacitor/assets` reescreve `mipmap-anydpi-v26/ic_launcher*.xml` com inset de
16,7%, o que deixa o "S" pequeno: depois de rodar, volte esses dois arquivos ao
fundo em cor (`@color/ic_launcher_background`) com a frente sem inset e o
`<monochrome>`, que é o ícone com a cor do tema do Android 13.
