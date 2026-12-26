# Conector de IA (MCP)

A pessoa liga o Claude, o ChatGPT ou outra IA à conta dela e pede coisas como
"separe minhas cartas do Base Set numa pasta" ou "ponha dois Pikachu na minha
coleção". O endereço que ela cola na IA é
`https://sleevu.app/mcp`; a tela é [/connect-ai](../connect-ai.html).

Pedido do Fernando em 23/12/2026, com a regra: a IA organiza a coleção **de quem
ligou**, e não toca na dos outros nem no site.

## O que pode e o que não pode

| Pode | Não pode |
|---|---|
| buscar no catálogo | ver preços de mercado, vendas, desejos, e-mail |
| ler a coleção: versão, condição, quantidade | mexer em Showcases, binders, decks |
| criar, renomear, colorir e apagar **Pastas** | mexer no perfil, nos links ou na conta |
| pôr, tirar e mover cartas entre Pastas | ver ou mudar qualquer coisa de outra conta |
| **com a permissão da coleção**: pôr, tirar e corrigir cartas | ligar a própria permissão |
| **com a permissão do custo**: ver e anotar quanto a pessoa pagou (o "Paguei") | |
| desfazer o que ela mesma mudou | |

**A coleção e o custo têm permissões separadas** (2ª etapa, 23/12/2026; 3ª,
25/12/2026). Cada IA ligada tem duas chavinhas, "Deixar mudar minha coleção" e
"Deixar ver e anotar quanto paguei", que nascem desligadas; uma não liga a outra.
A pessoa liga ao permitir ou depois, na lista de IAs, e desliga quando quiser;
vale na hora. As ferramentas aparecem pra IA mesmo desligadas: sem a permissão, a
resposta diz onde a pessoa liga. A do custo vale também pra **ler**: quanto
alguém gastou é dado que nem o perfil público mostra.

**Pastas × Showcases.** Na interface, "Pastas" é o bloco `lists` do
`collections.data`, e "Showcases" é o bloco `folders`. O conector mexe só no
`lists`, que junta por pasta (a mais nova vence, com lápide pra apagada). O
`folders` sincroniza como um bloco inteiro: uma gravação de fora passaria por
cima da edição do celular, e por isso ficou de fora.

**Sem preço de mercado.** A fórmula do valor mora no cliente (`cardValue`); uma
segunda conta na borda discordaria da tela (ver "Duas regras de projeto" no
[BACKEND.md](BACKEND.md)). Até 25/12/2026 o custo ficava de fora junto, mas o
motivo não vale pra ele: é um número que a pessoa digitou, sem fórmula. O
conector devolve o valor como foi anotado, sem total e sem converter moeda.

## As peças

| Onde | O quê |
|---|---|
| `functions/mcp.js` | o servidor MCP (Streamable HTTP, sem sessão) |
| `functions/_lib/ia-ferramentas.js` | as 19 ferramentas e o texto que a IA lê |
| `functions/_lib/ia-oauth.js` | quem é a IA, pra onde a chave pode ir, os documentos do OAuth |
| `functions/_lib/ia-banco.js` | a chamada às RPCs `ia_*` |
| `functions/oauth/*` | `register`, `client`, `token`, `revoke` |
| `functions/.well-known/*` | os dois documentos que a IA lê pra saber como entrar |
| `connect-ai.html`, `src/connect-ai.js`, `src/i18n-conecta.js` | a tela: explicar, permitir, desligar, desfazer |
| `supabase/migrations/20261223d_conector_ia.sql` | tabelas, RPCs, limites e a faxina diária |
| `supabase/migrations/20261223e_ia_colecao.sql` | a 2ª etapa: a permissão, a gravação da coleção e o desfazer dela |
| `supabase/migrations/20261225b_ia_custo.sql` | a 3ª etapa: a permissão do custo, a leitura, a gravação e o desfazer dele |

## O login

OAuth 2.1 com PKCE (S256), como o MCP pede:

1. A IA chama `/mcp` sem chave e recebe 401 com o endereço dos documentos.
2. Ela se apresenta de um de dois jeitos: publicando um documento
   (Client ID Metadata Document: Claude e ChatGPT) ou se registrando na hora em
   `/oauth/register`. O registro não grava nada: o `client_id` carrega o que ela
   disse.
3. Abre `/connect-ai?client_id=…`. A tela pergunta à borda (`/oauth/client`) quem
   é e se o endereço de volta é mesmo dela. **O nome é só um texto que a IA
   escreveu; o que não dá pra falsificar é o endereço**, e é ele que a tela
   destaca. Endereço que não é de uma IA conhecida ganha um aviso.
4. "Permitir" chama a `ia_autoriza` com a sessão da pessoa e volta com um código
   que vale 5 minutos, uma vez.
5. `/oauth/token` troca o código pelas chaves: acesso (1 h) e renovação (60 dias,
   trocada a cada uso).

A chave é nossa (`slv_a_…`), e não o token do Supabase: ela só abre as funções
`ia_*`. O banco guarda só o SHA-256. A borda não tem chave de serviço nenhuma:
quem decide o que cada chave pode é o banco.

Os escopos anunciados são `collection:read folders:write collection:write
costs:write`. Os dois últimos são um pedido: quem decide são as chavinhas, e a
resposta do `/oauth/token` diz o que a pessoa permitiu. O `costs:write` cobre ver
e anotar.

## Como a coleção é gravada

- São quatro ferramentas: `add_to_collection` (soma), `remove_from_collection`,
  `set_quantity` (o total exato) e `change_copies` (corrige versão ou condição sem
  mudar a quantidade). Se a carta tem mais de uma versão ou cópia possível, a IA
  recebe as opções em vez de o conector escolher.
- A borda manda como a carta estava quando leu e como deve ficar. Se no banco ela
  já é outra, o banco responde "mudou" e a borda refaz a conta (até 3 vezes).
- Cada carta mexida ganha o carimbo que o `mergeCollection` usa pra decidir entre
  aparelhos. Por isso um celular desatualizado não desfaz o que a IA pôs, e uma
  edição mais nova da pessoa vence.
- **Desejos não mudam.** No site, marcar que tem uma carta também a tira dos
  Desejos. A IA não vê os Desejos, então a carta que ela põe continua lá.
- Tirar carta não é vender: nada vai pro histórico de vendas. E, como no site, a
  carta que sai da coleção continua nas Pastas em que está.

## Como o custo é gravado

- São duas ferramentas: `list_costs` (o que está anotado, e o que falta anotar) e
  `set_costs` (anota, troca e, com 0, apaga).
- O site guarda **um valor por versão da carta, por cópia**, com a moeda (real,
  dólar ou euro). Não há data, loja nem frete. Se as cópias custaram diferente, a
  IA é instruída a anotar a média e dizer que fez isso; dois valores pra mesma
  versão no mesmo pedido são recusados, pra não ficar só o último.
- Só dá pra anotar em carta que a pessoa tem, como na tela. Apagar vale também no
  valor que sobrou de uma carta que já saiu da coleção.
- O bloco `costs` é um só na conta, com uma cópia em cada linha de jogo. O banco
  junta as cópias como o `mergeCosts` do site e grava o bloco **já juntado** na
  linha mais recente. O carimbo é por valor: a edição mais nova da pessoa vence, e
  o que ela não mexeu não volta no tempo.
- A conferência é a mesma da coleção: a borda diz como o valor estava, e o banco
  responde "mudou" se já é outro.

## Limites

120 leituras e 30 gravações por minuto por IA ligada; 20 IAs por conta; 100
pastas; 5.000 cartas por pasta; 500 cartas por pedido (de um jogo por vez, na
coleção e no custo).

## Desfazer

Toda gravação guarda como as pastas, as cartas ou os custos eram: as 20 últimas
da conta, contando tudo, por 30 dias. Desfaz-se na tela ou pedindo à IA (`undo_change`).
O desfazer nunca apaga uma edição mais nova:

- pasta que a pessoa editou depois: recusa;
- na coleção e no custo, o que foi editado depois fica como está e o resto volta.
  A tela diz quantas cartas ficaram. Se todas foram editadas, recusa.

Dá pra desfazer em sequência, da última pra primeira. Sem a permissão da coleção
ou do custo, a IA não desfaz mudança daquele tipo; a pessoa, na tela, sempre
pode. O resumo que a tela mostra não traz valor nenhum. A `_ia_faxina`
apaga o que venceu, toda madrugada.

## Que IAs funcionam

Conferido na documentação de cada uma em 23/12/2026; **nenhuma foi testada em
produção ainda**.

| IA | Situação |
|---|---|
| Claude | conector personalizado em todos os planos (no grátis, um) |
| Claude Code | `claude mcp add --transport http sleevu https://sleevu.app/mcp` |
| ChatGPT | na web, planos de empresa e educação; muda com frequência |
| Grok | aceita conector personalizado |
| Gemini | fontes se contradizem; a conferir |
| DeepSeek | não achei suporte no chat |

O `chatgpt.com` responde 403 aos pedidos que saem da Cloudflare, então a borda
não consegue ler o documento dele. Por isso o `PUBLICADOS`, no `ia-oauth.js`,
tem uma cópia dos três mais usados: se um deles mudar o endereço de volta e a
leitura falhar, a tela diz "pedido inválido" e é ali que se corrige.

## Conferir em produção

1. As migrações: os `curl` do cabeçalho de cada uma.
2. `curl -i -X POST https://sleevu.app/mcp` → 401 com `WWW-Authenticate`.
3. Ligar uma IA de verdade e pedir uma pasta; depois ligar as chavinhas, pedir uma
   carta na coleção e anotar quanto ela custou. Se ela não conseguir nem abrir a
   tela de permissão, olhar primeiro a proteção contra robôs da Cloudflare: os
   pedidos a `/mcp`, `/oauth/*` e `/.well-known/oauth-*` saem de servidores.

Sem a migração aplicada, `/mcp` responde 503 e a tela mostra "não deu certo
agora"; o resto do site não muda. Sem a `20261223e`, só a permissão da coleção
não funciona, e sem a `20261225b`, só a do custo: ler e organizar as Pastas segue
igual.
