# QA do plano de SEO/GEO

Cada rodada entra no topo, com data, o que foi rodado, o resultado e o que
**não** foi rodado. Gate que não rodou por falta de acesso fica BLOQUEADO,
nunca PASS (seção 10 do plano).

## 2026-12-03 · ADR-6, passo 1: tradução completa no cliente (PR #413)

Sem mudança de URL, canonical, hreflang, sitemap ou robots. O que muda é o que
**gente** lê em en/es nas páginas estáticas e nas Novidades, e a ordem de
fallback (idioma → en → pt). Ver [docs/IDIOMAS.md](../IDIOMAS.md).

### Checks do CI, rodados localmente na branch

| Comando | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | **2426/2426 pass**, 0 fail. Rodado com a árvore limpa: com o que o prerender local gera na raiz (`sitemap-*.xml`, `games.html`…), o `headers-link` reprova por arquivo que só existe no deploy. |
| `node scripts/check.mjs` | "tudo certo" |
| `node scripts/check-mobile.mjs` | "guardas no lugar" |
| `node scripts/split-i18n.mjs` (simulação) | Mesmos bytes de antes nos 39 arquivos: o preenchimento com o inglês é no-op hoje. |
| `split-indexes --check`, `check-logos` | não se aplicam |

Testes novos:

- `tests/estatica-textos.test.mjs` (15). Cobrem:
  - paridade das chaves;
  - igualdade com o i18n do app;
  - fallback;
  - plural e número;
  - o escape das marcas;
  - a tradução de texto, aria e alt;
  - o theme.js com gente, escolha salva, robô e página sem `data-traduzivel`;
  - a regra do CSS;
  - o prerender.
- `tests/changelog-idiomas.test.mjs` (4). Cobrem:
  - as três línguas em toda nota;
  - o fallback do news.js;
  - o `t()` de verdade, tirado do shared.js;
  - o split-i18n.
- Ajustados:
  - `theme-idioma` aceita o `data-traduzivel`;
  - `idioma-cedo` aceita a regra do CSS com o `[data-tx]`;
  - `i18n-falha`: o antigo "controle" esperava o TypeError do `t()` sem
    tabela, que deixou de existir. Agora o teste trava que a tela sobe.

### O robô lê o mesmo de antes

O prerender rodou duas vezes, antes e depois, com o catálogo do repositório.
Na saída, foram comparados o texto visível, `alt`, `aria-label`, `content`,
`href`, `src`, `<title>` e JSON-LD, em 884 páginas de artista, 14 de deck e a
`/games`:

- **898 idênticas;**
- 1 diferença: na `/games`, o jogo com um set e uma carta passou de
  "1 sets · 1 cartas" a "1 set · 1 carta".

Peso do HTML (marcas `data-tx*` e a tag do script):

| Página | Antes | Depois |
|---|---|---|
| Artista, total | 38,2 MB (gzip 4,56 MB) | 38,9 MB (gzip 4,68 MB) |
| Deck, total | 166 KB | 175 KB |
| `/games` | 31,4 KB | 36,6 KB |

O `src/estatica-textos.js` desce em `defer`: 13,7 KB no repositório, ~2,3 KB
minificado e com gzip.

### No navegador (Chromium do Playwright, user-agent de Chrome de mesa)

As páginas saíram do prerender local e foram servidas com `http-server`. Os
cenários:

- `locale` pt-BR, en-US e es-ES;
- en-US com a escolha "pt" salva;
- Googlebot.

Cada um passou pela `/games`, por `/artist/0313` (313 cartas, com o "E mais")
e por um deck de Commander com duas zonas.

| Cenário | Resultado |
|---|---|
| pt | Tudo em pt, `lang=pt-BR`, nada em espera |
| en | Título, menu, `aria-label`, h1, contagens ("77,143 cards"), "And 193 more cards — see them all on Sleevu.", `alt` "…, art by 0313", "Commander · 1", CTA: tudo em inglês, `lang=en` |
| es | Idem em espanhol ("Y 193 cartas más", "Portada del deck…", "Dónde aparece 0313"), `lang=es` |
| en com "pt" salvo | pt (a escolha vence o navegador) |
| Googlebot | pt, `lang=pt-BR`: nada traduzido nem escondido |

Em todos os cenários: nenhum erro de JS, nenhum texto preso invisível e
nenhuma rolagem lateral, a 1280 e a 390 px.

O layout do deck a 390 px é o mesmo em pt e es. O CTA quebra em 4 linhas nas
duas línguas, como antes.

**Não rodado:** produção. O deploy depende do merge.

## 2026-12-03 · F0 + F1 (PR "SEO/GEO F0+F1")

### Checks do CI, rodados localmente na branch

| Comando | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | **2407/2407 pass**, 0 fail. Inclui o novo `tests/html-inicial.test.mjs` (5 testes) e os ajustados `games-url`, `home-en` e `seo-vintage`. |
| `node scripts/check.mjs` | "tudo certo". Os 73 avisos são os mesmos que já existiam antes da mudança. |
| `node scripts/check-mobile.mjs` | "guardas no lugar" |
| `node scripts/bundle-boot.mjs --check` | 46 páginas no formato esperado |
| Orçamento de peso (`split-css --write` + esbuild + `check-size.mjs`, como o CI) | `shared.js` 84,1 / 84,8 KB gz, igual a antes da mudança (o i18n perdeu chaves mortas e o shared.js perdeu os `titleKey`). `styles.min.css` 35,8 / 40,0 KB gz. |
| `split-indexes --check`, `check-logos` | não se aplicam (nem `data/indexes*` nem logo foram mexidos) |

### No navegador (Chromium do Playwright)

As páginas locais foram servidas com `npx http-server`. Para as páginas de
linha, o HTML de produção foi carregado com o `shared.js`, o `app.js` e o
`detail.js` da branch.

| Cenário | Antes | Depois |
|---|---|---|
| JS desligado (`javaScriptEnabled: false`), `sets.html`, `detail.html`, `vintage.html` | Cartão "Esta tela não terminou de carregar" visível sobre a página | Cartão escondido (`@media (scripting: none)`); contadores "—"; avisos de vazio sem texto |
| Só o `theme.js` roda (bloqueio de `src/(game\|shared).js`): o caso real de falha do boot | Cartão com texto do HTML | Cartão visível com o texto do CSS, em pt, en (`lang=en`) e es a 390 px. O texto é igual ao i18n. |
| Normal, busca de marca sem resultado no `/vintage` | "Nenhuma marca com esse nome." | Igual. O texto vem do `applyTranslations`. |
| `/games/naruto-data-carddass`, h1 / trilha com JS | "Data Carddass (arcade) Vintage · Data Carddass — arcade (2005–2010)" / "Jogos › Naruto Card Game › Vintage · Data Carddass…" | "Naruto Data Carddass Sets" / "Jogos › Naruto Data Carddass" |
| Set da NDC, trilha | "Jogos › Naruto Card Game › Vintage · Data Carddass… › set" | "Jogos › Naruto Data Carddass › set", igual ao `BreadcrumbList` |
| `one-piece-carddass-hyper-battle`, `naruto-ccg`, `one-piece-card-game-2002` | h1 trocado pelo título antigo da linha | h1 = "<nome no registro> Sets" (o que a borda serve) |
| `/games/gundam-carddass`, `/games/naruto-card-game` | — | Inalterados |

Visual conferido em desktop (1280 px) e a 390 px. As capturas ficaram no
scratchpad da sessão e não foram versionadas.

### Gates do plano (seção 10)

| Teste | Status | Como / o que falta |
|---|---|---|
| T01 HTTP | PARCIAL | Amostra: 200 nas URLs públicas, 404 de verdade no inválido, redirects em um salto e sem loop (`URL_INVENTORY.csv`). O **503** existe no código (`provisoria` em `functions/games/[[path]].js`), mas **não tem teste nem foi simulado**: pendente. |
| T02 HTML bruto | PASS (amostra) | h1, title, canonical e links de set/carta no HTML sem JS. **Depois do deploy:** conferir que o texto do cartão e dos avisos sumiu do HTML (comando abaixo). |
| T03 Hidratação | PASS (pilotos + linhas) | Contagem do JS = contagem da borda (50 cartas, 42/38 sets); h1/trilha sem troca nas linhas. |
| T04 Privacidade | PARCIAL | Anônimo: `/collection` é casca, sem dado; `/api/collection` 404. Conta de teste autenticada: **BLOQUEADO**. |
| T05 Robots | PASS | `tests/robots.test.mjs`. Política de treino não mexida. |
| T06 Canonical | PASS (amostra) | Próprio e absoluto; query de rastreio fora; pages.dev/www com canonical no apex (www→apex 301: BLOQUEADO). |
| T07 Sitemap | PASS | `tests/sitemap.test.mjs`; limites e contagens na AUDIT, seção 7. |
| T08 Paginação | NÃO SE APLICA | Não há paginação de servidor (set inteiro numa página). |
| T09 Funcional | PASS (local) | A suíte inteira passa; filtros e busca do vintage conferidos no navegador. Login/coleção com conta: BLOQUEADO (sem conta de teste). |
| T10 i18n | PASS (sets) | hreflang recíproco pt/en nos sets da amostra. |
| T11 JSON-LD | PASS (sintaxe) | Todos parseiam; `tests/json-ld.test.mjs` cobre o escape. Paridade semântica `Product`/`Offer`: decisão pendente. |
| T12 Imagens | PARCIAL | Alt e dimensões na carta: ok. Set pt sem `<img>` no HTML. |
| T13 Performance | BLOQUEADO (campo) | TTFB de laboratório via proxy, na AUDIT. |
| T14 Conteúdo | **FALHA conhecida** | "Lista completa das N cartas" em sets incompletos (4 nos pilotos). P1, fora desta PR. |
| T15 Segurança | PASS | `jsonLdSeguro` testado; canonical por origem fixa; nada privado no HTML. |

### Depois do deploy (PR #412, squash na `main` em 2026-12-03, com autorização do Fernando)

O deploy foi conferido em produção com o comando abaixo e com o navegador
(user-agent de Chrome de mesa):

- **0** ocorrências dos textos de estado falso nas 4 URLs;
- NDC e GCD com o h1 e a trilha do registro também depois do JS;
- com o JS desligado, o cartão de falha fica escondido e os contadores
  mostram "—".

T02 passou a PASS também em produção.


```bash
for u in /games/naruto-data-carddass /games/gundam-carddass \
  /games/naruto-data-carddass/narutimate-mission-ch-1-blue-sky-a-new-departure /vintage; do
  curl -s "https://sleevu.app$u" | grep -c -e 'não terminou de carregar' -e 'Nenhum set' \
    -e 'Nenhuma carta' -e 'Nenhuma marca' -e 'id="totalCount">0<'
done   # esperado: 0 em todas
```

### Rollback

A mudança não toca URL, dado, sitemap, redirect, robots nem banco. Para
voltar, basta reverter os commits da PR. Não há nada a restaurar fora do
código.
