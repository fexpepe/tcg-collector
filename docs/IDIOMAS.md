# Idiomas: quem decide, o que se traduz, o que o robô lê

Estado em **2026-12-03**, depois do passo 1 da troca de público (ver
"Decisão" abaixo). Quem mexer em idioma, texto de interface ou página
pré-renderizada começa por aqui.

## Decisão

O público principal do Sleevu passou a ser o **internacional**. O Search
Console mostra o Brasil em primeiro, mas com pouca gente, e a maior parte do
tráfego já vem de fora. O plano, uma PR por passo, está no
[docs/seo/IMPLEMENTATION.md](seo/IMPLEMENTATION.md) (ADR-6):

1. **Tradução completa no navegador**, com o português ainda como padrão e sem
   mudança pro Google. *(Feito: esta é a página que descreve o resultado.)*
2. Piloto: Naruto Data Carddass e Gundam Carddass servidos em inglês na raiz,
   com 301 das páginas `-en` deles.
3. O resto do `/games`.
4. As páginas fixas, a `/en/`, o sitemap e o `llms.txt`.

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
2. o `data-idioma-padrao` do `<html>` (só a home em inglês, `/en/`);
3. **robô** (`pareceRobo()`) fica no idioma do HTML;
4. o idioma do navegador (`detectLang()`): pt, en ou es, e qualquer outro vira
   **en**.

O resultado fica em `window.SLEEVU_LANG`. O `shared.js` lê dali (e a lista de
idiomas da interface é o `UI_LANGUAGES` dele).

Páginas com `data-idioma-fixo` (as pré-renderizadas) não trocam o
`<html lang>` no theme.js. Entre elas, as que têm `data-traduzivel` (`/games`,
`/artist/*`, `/deck/*`) decidem o idioma de quem lê como as outras. Quem troca
o texto e depois o `lang` é o `src/estatica-textos.js`.

## O que é traduzido, por tipo de página

| Página | Interface | Conteúdo | Como |
|---|---|---|---|
| Telas do app (home, hub, Sets do jogo, set, carta, coleção…) | sim | sim | `src/i18n*.js` + `data-i18n`. Na tela do jogo e do set, título por `data-titulo-en/-es` (`functions/_lib/decora-app.js`). "Sobre" dos jogos vintage pelo `src/sobre-jogo.js` + `data/sobre/*.json`. Texto de abertura da carta por `<template data-texto-carta="en\|es">` (`functions/_lib/pagina-carta.js`, lido pelo `src/detail.js`). |
| `/games`, `/artist/<slug>`, `/deck/<slug>` | sim | sim | `src/estatica-textos.js`: o prerender escreve o texto no idioma do HTML com marcas `data-tx*`, e o mesmo arquivo, carregado pela página, troca o texto marcado. |
| `/novidades` | sim | sim | `data/changelog.json`: toda nota em pt, en e es (o `tests/changelog-idiomas.test.mjs` cobra). |
| Blog (`/blog/<slug>`) | sim | uma versão por idioma | Cada post tem uma URL por idioma. O theme.js leva quem lê pra versão do idioma dele (`data-versoes`). |
| Set em inglês (`/games/<jogo>/<set>-en`) | só inglês | só inglês | Não é traduzido no cliente. Sai do ar com 301 nos passos 2 e 3. |

Enquanto o texto marcado não chega no idioma de quem lê, ele fica invisível
(`html[data-i18n-espera]`, no `styles.css`), com prazo de 3 s. Assim ele não
pisca em português.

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

Ainda caem no **português** de propósito, porque o padrão do site só vira
inglês no passo 4:

- o `currentLanguage` do `shared.js` quando o theme.js não rodou;
- o `idioma()` do `sobre-jogo.js` pra código desconhecido;
- o `lang` da inscrição de push (`shared.js`);
- a página sem `lang` no `<html>`.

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
     quem o calcula);
   - texto de abertura da carta (`outrasLinguas` e `textoDaCarta` no
     `functions/_lib/pagina-carta.js`, e o `textoDaCartaNoPopup` do
     `src/detail.js`);
   - `TERMOS` do `pagina-carta.js`.
6. **Blog:** `IDIOMAS`, `ROTULOS`, `CATEGORIAS` e `HREFLANG` do
   `src/blog-render.js`, e o par de idiomas do `scripts/lib/sitemap.mjs` e do
   `scripts/seo-estatico.mjs`.
7. **Avisos fora do site:** o `lang` da inscrição de push (`src/shared.js`) e
   os modelos de `docs/email-templates/`.
8. **Conferir:** `node scripts/check.mjs`, a suíte inteira e uma volta no
   navegador com `locale` fr e um user-agent de navegador de mesa. O Chromium
   headless se apresenta com "HeadlessChrome" e o `pareceRobo()` o trata como
   robô.
