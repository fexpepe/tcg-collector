# QA do plano de SEO/GEO

Cada rodada entra no topo, com data, o que foi rodado, o resultado e o que
**não** foi rodado. Gate que não rodou por falta de acesso fica BLOQUEADO,
nunca PASS (seção 10 do plano).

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

### Conferir depois do deploy (o deploy não foi feito: exige autorização)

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
