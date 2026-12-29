# Idiomas: quem decide, o que se traduz, o que o robô lê

Estado em **2026-12-04**, depois do passo 4 da troca de público (ver
"Decisão" abaixo): o inglês é o idioma do site. Quem mexer em idioma, texto de interface ou página
pré-renderizada começa por aqui.

## Decisão

O público principal do Sleevu passou a ser o **internacional**. O Search
Console mostra o Brasil em primeiro, mas com pouca gente, e a maior parte do
tráfego já vem de fora. O plano, uma PR por passo, está no
[docs/seo/IMPLEMENTATION.md](seo/IMPLEMENTATION.md) (ADR-6):

1. **Tradução completa no navegador**, com o português ainda como padrão e sem
   mudança pro Google. *(Feito: PR #413.)*
2. **Piloto:** Naruto Data Carddass e Gundam Carddass servidos em inglês na
   raiz, com 301 das páginas `-en` deles. *(Feito: PR #415, no ar desde
   2026-12-03.)*
3. **Todo o `/games`** em inglês na raiz, com 301 de toda `-en`, e as páginas
   estáticas (`/games`, artista, deck) escritas em inglês. *(Feito em
   2026-12-04, sem esperar a janela de Search Console do piloto, a pedido do
   Fernando. Ver "A raiz em inglês" abaixo.)*
4. **As páginas fixas** (home, hub, explorar, FAQ, ajuda, coleção…) escritas
   em inglês, a `/en/` com 301 pra `/`, o sitemap, o manifest e o
   `llms.txt`. *(Feito em 2026-12-04, junto com o passo 3. Ver "As páginas
   fixas em inglês" abaixo.)*

No fim, o **inglês é o único idioma indexado** nas URLs da raiz, e português e
espanhol são idiomas de interface, como já é o espanhol hoje. A exceção é o
**blog**, que segue com uma URL por idioma e o pt-BR indexado: é a única parte
do site com texto longo que não é interface.

"Tradução completa" quer dizer interface **e** conteúdo: quem lê em espanhol
não pode cair em português em nenhuma tela.

## Quem decide o idioma de quem lê

O `src/theme.js`, síncrono no `<head>`, antes da primeira pintura, decide nesta
ordem:

1. a escolha salva (`localStorage["tcg-collector-ui-lang-v1"]`, gravada só
   quando a pessoa escolhe);
2. **robô** (`pareceRobo()`) fica no idioma do HTML;
3. o idioma do navegador (`detectLang()`): pt, en ou es, e qualquer outro vira
   **en**.

(Até o passo 4 havia um item entre o 1 e o 2, o `data-idioma-padrao` da home
em inglês em `/en/`. A `/en/` virou 301 e o atributo saiu.)

O resultado fica em `window.SLEEVU_LANG`. O `shared.js` lê dali (e a lista de
idiomas da interface é o `UI_LANGUAGES` dele).

Páginas com `data-idioma-fixo` (as pré-renderizadas) não trocam o
`<html lang>` no theme.js. Entre elas, as que têm `data-traduzivel` (`/games`,
`/artist/*`, `/deck/*`) decidem o idioma de quem lê como as outras. Quem troca
o texto e depois o `lang` é o `src/estatica-textos.js`.

## O que é traduzido, por tipo de página

| Página | Interface | Conteúdo | Como |
|---|---|---|---|
| Telas do app (home, hub, Sets do jogo, set, carta, coleção…) | sim | sim | O HTML nasce em inglês (`scripts/html-en.mjs`, desde o passo 4) e `src/i18n*.js` + `data-i18n` trocam pro idioma de quem lê. Na tela do jogo e do set, título dos outros idiomas em `data-titulo-pt/-en/-es` (`functions/_lib/decora-app.js`). "Sobre" dos jogos vintage pelo `src/sobre-jogo.js` + `data/sobre/*.json`. Texto de abertura da carta por `<template data-texto-carta="en\|es">` (`functions/_lib/pagina-carta.js`, lido pelo `src/detail.js`). |
| `/games`, `/artist/<slug>`, `/deck/<slug>` | sim | sim | `src/estatica-textos.js`: o prerender escreve o texto no idioma do HTML (o `IDIOMA_ESTATICA`, inglês desde o passo 3) com marcas `data-tx*`, e o mesmo arquivo, carregado pela página, troca o texto marcado. A descrição, o og e o JSON-LD também saem do dicionário (chaves `*.desc`, `jogos.ldNome`, `deck.headline`), no idioma do HTML. |
| `/home` (Hoje no Sleevu) | sim | sim | Interface no `src/i18n-hoje.js`. O texto das novidades, dos posts e do acervo vem do dado, em pt, en e es. |
| `/whats-new` (era `/novidades`) | sim | sim | Interface no `src/i18n-novidades.js`. `data/changelog.json`: título e texto de toda nota em pt, en e es (o `tests/changelog-idiomas.test.mjs` cobra). |
| Blog (`/blog` e `/blog/<slug>`) | sim | uma versão por idioma | Cada post tem uma URL por idioma. O theme.js leva quem lê pra versão do idioma dele (`data-versoes`). A lista (`blog.html`) e a casca do post (`blog-post.html`) seguem em **português**: o blog é a parte do site indexada em pt-BR. |
| Set em inglês (`/games/<jogo>/<set>-en`) | — | — | Não existe mais: 301 pra raiz, que é a página em inglês (todo jogo desde o passo 3). |

Enquanto o texto marcado não chega no idioma de quem lê, ele fica invisível
(`html[data-i18n-espera]`, no `styles.css`), com prazo de 3 s. Assim ele não
pisca no idioma do HTML. Vale nos dois sentidos: o theme.js compara o idioma de
quem lê com o `<html lang>` que a página trouxe (`htmlEm`), então quem lê em
português uma tela de jogo (HTML em inglês) espera o pacote pt.

## A raiz em inglês (passos 2 e 3)

Os jogos de `JOGOS_RAIZ_EN` (`functions/_lib/jogos.js`) têm a tela do jogo,
do set e da carta escritas **em inglês pela borda**, no endereço de sempre. É
o que o robô lê. Quem decide é `idiomaDoJogo()`. O piloto (passo 2,
2026-12-03) foi `naruto-data-carddass` e `gundam-carddass`; desde o passo 3
(2026-12-04) a lista é **todo jogo do registro** (`JOGOS_URL`).

| O quê | Onde | Em inglês | Os outros idiomas |
|---|---|---|---|
| `<html lang>`, `<title>`, descrição, og/twitter | `functions/games/[[path]].js` (`metaDoJogo`), `functions/_lib/pagina-set.js`, `functions/_lib/pagina-carta.js` | o do HTML | título em `data-titulo-pt`/`-es` (o `src/app.js` troca) |
| "Sobre" do jogo e JSON-LD | `src/sobre-jogo.js` com o idioma da página | o do HTML | o cliente redesenha o "Sobre"; o do HTML fica escondido até lá (`.sx-sobre[data-idioma]`, `styles.css`) |
| Índices de sets e de cartas | `functions/_lib/indices.js` (`fixo`, `verLista`, `nCartas`) | texto fixo em inglês com `data-i18n` | o cliente troca |
| Texto da casca (`sets.html`, `detail.html`) | o próprio HTML, em inglês desde o passo 4 (`scripts/html-en.mjs`); `functions/_lib/casca-en.js` + a tabela gerada `casca-en-textos.js` reaplicam o mesmo texto na borda, como rede | o do HTML | o `shared.js` troca, como sempre |
| Ficha, texto de abertura e trilha da carta | `functions/_lib/pagina-carta.js` (`TEXTOS_DA_CARTA`), `desempate-carta.js` | o do HTML, com `data-lingua="en"` no parágrafo | pt e es em `<template data-texto-carta>` |
| `/games/<jogo>/<set>-en` | `telaDoSetDecorada` | 301 pra raiz (set renomeado: direto pro nome de hoje, sem o `-en`) | — |
| `/set/<slug>-en` antigo | `functions/set/[slug].js` | 301 direto pra raiz | — |
| Prerender e sitemap | `scripts/prerender-catalog.mjs` | não escreve a `-en` (nem a pasta do jogo em `games/`) nem a põe no `sitemap-sets-en.xml`, que sai do índice por ficar vazio | — |
| Set que mudou de jogo (`jogoNovoDoSet`) com `-en` | `telaDoSetDecorada` | 301 direto pra raiz do jogo novo, sem o `-en` | — |
| Prévia do link de set (`/detail?type=set&…` que não vira 301) | `functions/detail.js` (`metaDoSet`) | título e descrição do `SET_L10N.en`, como a página pra onde a canonical aponta | — |

A página do set não tem hreflang: a única URL indexada é a da raiz, em
inglês.

A tabela `casca-en-textos.js` **não é escrita à mão**: sai das chaves das
cascas e do inglês do `src/i18n.js`, por `node scripts/gen-casca-en.mjs`. Mexeu
num texto em inglês da casca, numa chave `data-i18n` do `sets.html` ou do
`detail.html`, ou no `src/i18n.js`: rode o gerador. O
`tests/casca-en.test.mjs` reprova se ela ficar pra trás. Elemento vazio na
casca (o cartão da saída de emergência) e o `<title>` ficam de fora.

**Jogo novo** entra sozinho: a lista sai do `JOGOS_URL`.

**Devolver um jogo ao português** (se o Search Console pedir): tirá-lo da
lista (um filtro no `JOGOS_RAIZ_EN`). A borda volta a escrever o título, a
descrição, o "Sobre", o JSON-LD e os índices dele em pt, com o hreflang pra
`-en`; o prerender volta a escrever a `-en` dele e a pô-la no
`sitemap-sets-en.xml`; o `/set/` antigo volta a apontar pra `-en`. Nada disso
foi apagado no passo 3, só deixou de rodar. **Desde o passo 4, porém, o texto
de interface da casca (`sets.html`, `detail.html`) é inglês no próprio HTML**,
e a borda não o traduz pro português: o jogo devolvido ficaria com o título
em pt e os botões em inglês pro robô. Devolver de verdade pede também uma
casca em pt pra ele (o caminho inverso do `casca-en.js`). Confira no
`tests/raiz-en.test.mjs` e no navegador (pt, en, es e robô).

## As páginas fixas em inglês (passo 4)

Desde 2026-12-04 as páginas da raiz (`*.html`: home, hub, explorar, cartas,
Pokédex, FAQ, ajuda, sobre, termos, privacidade, coleção, desejos, conta…)
**nascem em inglês**, com `lang="en"`. Português e espanhol são tradução de
interface, no mesmo endereço, sem hreflang.

| O quê | Onde | Como |
|---|---|---|
| Texto marcado (`data-i18n`, `data-i18n-html`, placeholder, title, aria-label) | as próprias páginas | `node scripts/html-en.mjs` escreve no HTML o inglês do i18n, a mesma troca do `applyTranslations`. Elemento vazio fica vazio (o cartão da saída de emergência, os avisos de "nada encontrado", os blocos que o `seo-estatico` enche). O `tests/html-en.test.mjs` reprova se o HTML ficar pra trás do i18n. |
| Descrição, og, twitter, JSON-LD | o `<head>` de cada página | traduzidos uma vez, à mão, fiéis ao português de antes. A home usa os textos da antiga `/en/` (`title.home` e `home.lp.sub`). O `tests/html-en.test.mjs` reprova `<head>` que volte ao português. |
| Blocos de texto longo (Sobre, FAQ, Ajuda, Termos, Privacidade, Comparar) | `scripts/seo-estatico.mjs`, no deploy | enche os blocos vazios com o inglês do i18n (até o passo 4, o português) |
| JSON-LD da `/vintage` e o `llms.txt` | `scripts/seo-estatico.mjs` | em inglês; o `llms.txt` diz que o site é em inglês, com a interface também em pt e es |
| Índices de `/artists` e `/decks` | `functions/_lib/indices.js` | em inglês (a tabela `casca-en-textos.js` é o padrão deles) |
| Prévia de perfil e de pasta de venda | `functions/users/[handle].js`, `.../vendas/[pasta].js` | título e descrição em inglês; o valor em reais no formato do inglês (R$1,234.56) |
| `/en` e `/en/` | `functions/en.js` | 301 pra `/`, com a query. A home em inglês que morava ali (2026-11-28) virou a própria home. |
| Números do mock da home | `index.html` + `src/home.js` | o HTML traz dólar e o formato americano; o cliente reescreve na moeda e no formato de quem lê |
| `manifest.json` | — | `lang: "en"`, descrição e atalhos em inglês |
| Fallback do `check.mjs` (3c) | `scripts/check.mjs` | o texto do HTML é comparado com o i18n no idioma do `<html lang>` da página (en; pt no blog) |

Ficam em português, de propósito: o blog (lista e casca do post), as
ferramentas do dono (`admin.html`, `blog-editor.html`) e o desvio
`listas.html`. A lista está no `FORA` do `scripts/html-en.mjs`.

**Mexeu num texto em inglês do i18n** que aparece numa página fixa: rode
`node scripts/html-en.mjs` e commite as páginas. **Página nova:** escreva o
HTML com as chaves e rode o mesmo gerador; o `<head>` (descrição, og) é em
inglês, escrito à mão.

Quem lê em português ou espanhol vê o texto marcado escondido até o pacote do
idioma chegar (`data-i18n-espera`, 3 s no máximo), como quem lia inglês antes.

## O que NÃO se traduz

É dado, não interface:

- nome de carta, set, jogo, artista e deck;
- o texto oficial da carta;
- a raridade impressa. O filtro de raridade do `/cards` mostra o nome que a
  edição em português da carta traz.

Nada disso é inventado nem traduzido à mão. Nome de set segue o
[docs/CATALOGO.md](CATALOGO.md).

## Texto que falta num idioma

A ordem é **o idioma → inglês → português**, nunca a chave crua nem o
português direto. Ela vale em:

- `t()` do `src/shared.js`;
- `scripts/split-i18n.mjs`: o pacote de cada idioma já sai do deploy com o
  inglês no que faltar, porque em produção só o pacote do idioma ativo é
  carregado;
- `tx()` do `src/estatica-textos.js`;
- `src/news.js`;
- `tx()` do `src/sobre-jogo.js`;
- rótulos e categorias do `src/blog-render.js`;
- `termo()` do `functions/_lib/pagina-carta.js`.

Hoje isso não aparece pra ninguém. O `check.mjs` cobra a paridade pt/en/es do
i18n, e os testes cobram a do resto. Vale pro idioma que entrar aos poucos.

Desde o passo 4 caem no **inglês**, o padrão do site: o `idioma()` do
`sobre-jogo.js` pra código desconhecido, o `lang` da inscrição de push
(`shared.js`), a página sem `lang` no `<html>` (`theme.js`) e o idioma das
telas de centering, lançamentos e vintage quando o `shared.js` falta.

Segue no **português** de propósito o `currentLanguage` do `shared.js` quando
o theme.js não rodou: no site isso não acontece (o theme.js sempre põe o
`SLEEVU_LANG` antes), e é assim que os testes da conta de preço (BRL) rodam o
`shared.js` sozinho.

## O robô

Ele sempre lê o idioma do HTML, o mesmo do canonical. O theme.js não troca o
idioma dele e nada é traduzido. Antes de 2026-09-30, a detecção pelo
navegador fazia o Googlebot (en-US) indexar a home em inglês (ver o comentário
do theme.js). O `tests/estatica-textos.test.mjs` e o
`tests/theme-idioma.test.mjs` travam isso.

## Passo a passo: idioma novo (ex.: francês)

Vale também como lista do que conferir quando um texto "sumir" num idioma.

1. **Detecção:** `LANGS` e `detectLang()` do `src/theme.js`.
2. **Interface:**
   - `UI_LANGUAGES` do `src/shared.js` (rótulo, `htmlLang`, `locale`) e a moeda
     padrão (`CURRENCIES` e o padrão por idioma, logo abaixo);
   - um bloco `fr` em cada `src/i18n*.js`;
   - a paridade no `scripts/check.mjs` (seção 3b);
   - `LANGS` do `scripts/split-i18n.mjs`.
3. **Páginas estáticas:** um bloco `fr` no `TEXTOS` e no `LOCALE` do
   `src/estatica-textos.js`, e o idioma na lista `IDIOMAS` do
   `tests/estatica-textos.test.mjs`. Revise os plurais (`pl()`): francês e
   inglês contam o zero de jeitos diferentes.
4. **Conteúdo:**
   - `fr` em todo campo de `data/sobre/*.json` e no `IDIOMAS` do
     `src/sobre-jogo.js`;
   - `fr` em toda nota de `data/changelog.json` e no teste
     `tests/changelog-idiomas.test.mjs`.
5. **Na borda:**
   - título da tela (`data-titulo-<l>` no `functions/_lib/decora-app.js` e
     quem o calcula: `TEXTOS_DO_JOGO` do `functions/games/[[path]].js`,
     `SET_L10N` do `functions/_lib/pagina-set.js`);
   - texto de abertura da carta (`outrasLinguas` e `textoDaCarta` no
     `functions/_lib/pagina-carta.js`, e o `textoDaCartaNoPopup` do
     `src/detail.js`);
   - `TERMOS` do `pagina-carta.js`.
6. **Blog:** `IDIOMAS`, `ROTULOS`, `CATEGORIAS` e `HREFLANG` do
   `src/blog-render.js`, e o par de idiomas do `scripts/lib/sitemap.mjs` e do
   `scripts/seo-estatico.mjs`.
7. **Avisos fora do site:** o `lang` da inscrição de push (`src/shared.js`) e
   os modelos de `docs/email-templates/`.
8. **Conferir:** `node scripts/check.mjs`, `node scripts/gen-casca-en.mjs
   --check`, `node scripts/html-en.mjs --check`, a suíte inteira e uma volta no
   navegador com `locale` fr e um user-agent de navegador de mesa. O Chromium
   headless se apresenta com "HeadlessChrome" e o `pareceRobo()` o trata como
   robô.
