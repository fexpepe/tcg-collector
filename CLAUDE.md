# Regras do Claude neste repositório

Arquitetura e como rodar estão no [README.md](README.md); plano e decisões no
[ROADMAP.md](ROADMAP.md). Aqui ficam só as regras de **trabalho** do Claude.

## Feature pronta = PR aberta na main, sem perguntar

Toda vez que uma feature (ou correção) terminar **completa**, o Claude sobe
sozinho uma pull request para a `main` remota — não espera o Fernando pedir.
"Completa" quer dizer, nesta ordem:

1. O código faz o que foi pedido, sem partes deixadas "pra depois".
2. Os checks que o CI roda passam localmente:
   ```bash
   node --test tests/*.test.mjs
   node scripts/check.mjs          # sintaxe + i18n pt/en/es + ordem de scripts
   node scripts/check-mobile.mjs   # guardas de layout mobile
   node scripts/split-indexes.mjs --check   # só se mexeu em data/indexes*.js
   node scripts/check-logos.mjs --base origin/main   # só se mexeu em logo (docs/LOGOS.md)
   ```
3. Mudança visual foi conferida renderizando (a tela real via `npx http-server`
   ou um trecho com o `styles.css` real), em desktop e, quando afeta o celular,
   em ~390px.

Aí o fluxo é:

- Commit na branch de trabalho (`claude/<assunto>-<id>`), mensagem em
  português explicando o **porquê**, não só o quê.
- `git fetch origin main` e rebase por cima antes de subir — a `main` anda
  sozinha (snapshot do catálogo, D1) e o push é recusado se ficar pra trás.
- `git push -u origin <branch>` e abrir a PR para `main` com título curto e
  descrição do que mudou, o que foi conferido e o que ficou de fora.
- Uma feature = uma PR. Pedidos separados na mesma conversa viram PRs
  separadas (ou commits separados na mesma PR só quando são a mesma feature).

**Push direto na `main` só quando o pedido disser isso explicitamente**
("subir na main", "aplicar e subir no git main"). Sem esse pedido, o caminho é
a PR.

Se a feature ficou pela metade (bloqueio, dúvida que muda o resultado), não
abre PR: commita na branch, sobe a branch e diz o que falta.

## Só sobe o que é da conta `fexpepe`

Nada sai desta máquina pro GitHub com outra identidade — a conta e o e-mail do
trabalho moram no git global dela, e em 09/10/2026 a `main` já teve de ser
reescrita por causa disso. Vale pra push, PR, comentário e qualquer `gh`:

- Remoto: só `github.com/fexpepe/...`. Não adicionar outro remoto nem empurrar
  pra fork ou organização.
- Commit: autor e committer com o e-mail pessoal fixado no `.git/config` do
  repositório (ou o noreply da conta). Nunca mexer em `user.name`/`user.email`,
  nem passar `--author`, `-c user.email=...` ou `GIT_AUTHOR_*`/`GIT_COMMITTER_*`.
- Conta: antes do primeiro push ou `gh` da sessão, `gh auth status` tem de
  mostrar `fexpepe` como conta ativa. Se for outra, para e avisa — não troca de
  conta sozinho.

Quem garante é o hook `scripts/hooks/pre-push` (instalado em `.git/hooks` por
`node scripts/instala-hooks.mjs`; em clone novo, rodar uma vez). Se ele recusar
um push, o certo é **consertar a identidade**, não contornar:
`SLEEVU_PUSH_LIBERADO=1`, `--no-verify` e apagar o hook só com autorização
explícita do Fernando **para aquele push** — autorização antiga ou genérica
não vale, e o Claude não se autoriza.

## Live update do app: só com pedido explícito

O live update (Capgo) troca o HTML/JS/CSS de **todo app instalado**, sem loja
e sem revisão. A única porta é o `.github/workflows/app-live-update.yml`:
disparado à mão, só da `main`, e aprovado pelo Fernando no ambiente
`app-live-update` do GitHub, o único lugar onde o token do Capgo existe. O
`check.mjs` quebra o CI se outra automação chamar a CLI do Capgo ou se a porta
perder uma trava. O Claude:

- só dispara esse workflow (`gh workflow run app-live-update.yml`) quando o
  Fernando pede **aquele envio** na conversa, com versão e canal. Um pedido
  vale pra um envio; o próximo precisa de outro pedido;
- nunca aprova a execução pendente (`pending_deployments`), nem com pedido.
  A aprovação é do Fernando, na tela do GitHub: são dois passos humanos de
  propósito;
- não roda a CLI do Capgo na máquina local e não guarda a chave do Capgo em
  arquivo nenhum (`.env`, `.dev.vars`, config);
- não afrouxa a trava (gatilho novo, job fora do ambiente, guarda do
  `check.mjs`) sem pedido explícito pra isso.

Merge na `main`, inclusive push direto, **não** autoriza live update.

## SQL pro Supabase: sempre com os dois caminhos

Quem aplica migração é o Fernando, no SQL Editor do Supabase (o Claude não
grava no banco de produção). Toda vez que o Claude manda um SQL pra ele subir,
o arquivo vai com estas duas linhas, preenchidas com a branch e a worktree
reais, e só depois do push:

- No GitHub: [`<arquivo>.sql` na branch](https://github.com/fexpepe/tcg-collector/blob/<branch>/supabase/migrations/<arquivo>.sql)
- No disco: `D:\Projetos\TCG Collector\.claude\worktrees\<worktree>\supabase\migrations\<arquivo>.sql`

O link aponta pra **branch**, não pra `main`: até o merge o arquivo só existe
nela, e a `main` local do Fernando costuma estar atrás. Se o SQL for
corrigido depois de enviado, os dois caminhos vão de novo, dizendo que é a
versão nova (em 2026-11-22 a 20261122a saiu quebrada e foi refeita). Depois
que ele aplica, o Claude confere com o par de `curl` do próprio arquivo e
anota o resultado no `supabase/migrations/README.md`.

## Carta, set, linha ou jogo novo no catálogo

Segue o [docs/CATALOGO.md](docs/CATALOGO.md). Jogo ou linha nova só vira PR com
a ficha da seção 4.1 preenchida na descrição, os itens do checklist 4.2 feitos
(ou marcados "não se aplica", com o motivo) e os orçamentos de arquivos e de
peso medidos (seção 7). A maior parte dos esquecimentos não quebra nada no CI e
vai calada pro ar.

O nome do set é **só o nome do set**, em todo jogo, moderno ou vintage: nada
do jogo nem da linha na frente ("The Path to Hokage", não "Naruto CCG — The
Path to Hokage"). Renomear set já publicado troca o endereço dele e das cartas,
e pede o de-para do 301. Contrato 7 e "Set renomeado" (3.2) do CATALOGO.

## Convenções que já valem no código

- Comentários e mensagens de commit em **português**, no tom do resto do
  código (explicam a decisão e o bug que motivou, com data quando ajuda).
- Sem build e sem bundler: HTML estático + JS global + `styles.css` único.
  CSS novo entra perto das regras do mesmo componente, com comentário.
- Texto de interface passa pelo i18n (`src/i18n.js`, pt/en/es) — chave nova
  entra nos três idiomas, senão o `check.mjs` reclama.
- Ícones em SVG inline (traço, `currentColor`), nunca emoji nem glifo de
  texto em botão.
- Carta em grade usa a ficha do `src/capsula.js`
  ([docs/CAPSULA.md](docs/CAPSULA.md)): etiquetas, "Nome (código)" e
  bandeira · set · jogo, sempre nessa ordem. Nenhuma tela monta título, versão
  ou set à mão, e condição (NM, SP…) não é tipo de carta.
- Alvo de toque mínimo de 44px no celular; campo de texto com 16px no toque
  (iOS dá zoom abaixo disso).
- O detector de design (impeccable) roda como hook depois de cada Edit/Write
  em arquivo de interface e no fim do turno (`.claude/settings.json`). Achado
  real se corrige. Exceção se registra só por valor e arquivo, com o motivo:
  `impeccable ignores add-value <regra> <valor> --file <arquivo> --reason "..."`.
  `ignore-file` e `ignore-rule` só com o Fernando. A deriva de cor, raio e tipo
  fora do DESIGN.md o hook não mostra: quem segura são os
  `tests/cores|raios|escala-tipo.test.mjs`.

## App (mobile/) anda junto com o site

O app (Capacitor, [mobile/README.md](mobile/README.md)) roda o mesmo código do
site, servido de dentro do aparelho, sem a borda da Cloudflare. Página nova
entra no app sozinha. O que **não** entra sozinho:

- **Endereço novo servido pela borda** (Function nova, regra nova no
  `_redirects`): precisa entrar no `destino()` da ponte
  (`mobile/web/app-nativo.js`), com o caso no `tests/app-web.test.mjs`. Senão,
  no app, o endereço abre a página de erro.
- **Arquivo novo que só existe no servidor** fora de `/data/` e `/api/` (gerado
  no deploy): precisa entrar no `SERVIDOR` da ponte.
- **Link pra outra pessoa** (compartilhar): sai de `SLEEVU.origem`, nunca de
  `location.origin`, que no app é o endereço do aparelho.

Mexeu em `mobile/`, na ponte ou no `scripts/app-web.mjs`: o
`app-nativo.yml` compila Android e iOS na PR. Se a mudança aparece na tela,
confira no ensaio do pacote no navegador (receita no `mobile/README.md`).

**Tag `vX.Y.Z` dispara build de LOJA no Codemagic.** O Claude não cria nem
sobe tag de versão sem o Fernando pedir aquela versão na conversa.
