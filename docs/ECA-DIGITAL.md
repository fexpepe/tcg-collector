# Lei brasileira de idade (ECA Digital) e o Sleevu

Estudo de 23/12/2026, feito na lei, no decreto, no guia da ANPD e nas páginas do
Google (links no fim). Vale para o site e para o app. **Não é parecer de
advogado**: onde o texto deixa dúvida, está escrito.

## Resumo

- A Lei 15.211/2025 vale desde 17/03/2026, também para serviço gratuito e pequeno.
- **O mais seguro é contar que ela alcança o Sleevu.**
- O Sleevu já cumpre boa parte: sem anúncio no app, sem mensagem entre pessoas,
  com denunciar, bloquear, moderação e exclusão de conta.
- **O que destoa hoje é o perfil público nascer ligado.** A lei pede o contrário.
- Nada disso segura o teste fechado. É para estar pronto antes de liberar o app
  para todos.

## A lei alcança o Sleevu?

Ela vale para o que é **direcionado** a crianças e adolescentes ou de **acesso
provável** por eles. O guia da ANPD (28/10/2026) exige três condições juntas:

| Condição | Sleevu |
|---|---|
| Atrai adolescentes | Sim: Pokémon, Naruto, Dragon Ball, conquistas |
| É fácil de usar | Sim: grátis, no celular, catálogo sem conta |
| Tem risco significativo | Discutível: não há mensagem, comentário nem seguidor, mas há perfil, deck, pasta e venda públicos |

- O guia **presume** risco em serviço que permite interação social e
  compartilhamento em larga escala (p. 39, 40 e 67). Perfil público pode cair aí.
- Medida de proteção não conta para dizer que a lei não vale (p. 41), e a
  avaliação do próprio dono não obriga a ANPD (p. 32).
- **Declarar o app como voltado a adolescentes já basta para a lei valer**, sem
  passar pelas três condições (p. 33 e 68). Marcar 13 a 17 anos no público-alvo
  do Google pode ser lido assim.

Marcar só "18 ou mais" para escapar não resolve: os termos aceitam 13 anos, o
Google confere se a resposta é verdadeira e o site continua aberto.

**Não é rede social** pela definição da lei: a finalidade principal é organizar a
coleção, e não espalhar opinião entre contas conectadas (p. 15 a 17). Isso pesa,
porque rede social tem de ligar a conta de quem tem até 16 anos à de um
responsável (art. 24). O texto do art. 24 fala em "produtos ou serviços", mas
está no capítulo das redes sociais e o guia o trata como obrigação delas. É a
maior dúvida deste estudo.

## O que a lei pede e como estamos

| Pedido | Hoje | Falta |
|---|---|---|
| Privacidade máxima por padrão (art. 7º) | Perfil público nasce ligado, com aviso na tela do `@` | **Decisão do Fernando (D6)** |
| Denúncia e retirada de conteúdo (arts. 28 a 30) | Feito em 23/12/2026, com recurso por e-mail | Avisar a pessoa do motivo da retirada e dar prazo de resposta |
| Informação para responsáveis (art. 16) | Uma frase nos termos | Página curta: o que fica público, riscos, como fechar |
| Dizer a idade indicada no acesso (art. 8º, V) | Na tela de entrar | Repetir na ficha da loja, que já mostra a classificação |
| Avaliar e registrar os riscos (art. 8º, I; decreto, art. 47) | Não há | Uma página com risco, chance, gravidade e medida |
| Receber a idade informada pela loja (art. 14) | Não | Plugin no app, ver abaixo |
| Ferramentas para os pais (arts. 17 e 18) | Não | Obrigação ajustada ao porte (art. 39). Sem compra nem conversa, perfil fechado e página para responsáveis cobrem o essencial |
| Sem anúncio baseado em perfil de menor (art. 22) | App sem anúncio | Rever no site quando o AdSense entrar |
| Relatório semestral (art. 31) | Não se aplica | Só acima de 1 milhão de menores cadastrados |

Descumprir começa em advertência, com até 30 dias para corrigir. A multa, para
quem não tem faturamento, vai de R$ 10 a R$ 1.000 por usuário cadastrado
(art. 35).

## A idade informada pela loja

O Google oferece a **Play Age Signals** (versão 0.0.6, em teste), que devolve só
uma faixa: 0 a 12, 13 a 15, 16 a 17 ou 18 ou mais. Em janeiro de 2027 a resposta
passa a ser obrigatória no Brasil. O Google fornece o dado e deixa com o
desenvolvedor decidir como a lei se aplica.

Os textos não casam: a lei manda receber a informação em **todo** serviço de
acesso provável (art. 14); o decreto (art. 26) fala só em quem tem conteúdo
impróprio ou proibido a menores, que não é o caso do Sleevu.

**Recomendação:** ligar antes da liberação para todos. É pequeno, e pede versão
nova na loja, então é melhor já nascer no app. Usar só no aparelho, sem gravar nem
enviar:

- 0 a 12 anos: catálogo aberto, sem criar conta (os termos já dizem isso);
- 13 a 17: perfil público desligado, com explicação antes de ligar;
- sem resposta: vale o padrão de todos. Por isso o padrão precisa ser o fechado.

## Decisão que falta

**D6. O perfil público passa a nascer desligado?** Recomendo que sim: na tela do
`@`, a pessoa escolhe entre "Só eu" e "Público", começando em "Só eu". Quem já
tem conta não muda nada. O custo é ter menos perfis públicos novos, e a troca
desfaz a escolha de 02/08/2026.

Com a D6 decidida, o resto cabe em duas PRs: uma no site (padrão, página para
responsáveis, aviso do motivo na moderação, registro de riscos) e uma no app (a
idade informada pela loja).

## Fontes

- [Lei 15.211/2025, texto atualizado](https://www2.camara.leg.br/legin/fed/lei/2025/lei-15211-17-setembro-2025-797997-normaatualizada-pl.html)
- [Decreto 12.880/2026](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d12880.htm),
  lido na [cópia comentada](https://higa.me/notas/normas/decreto-12880) porque a
  página do Planalto não abriu
- [Guia da ANPD: escopo e obrigações gerais](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-fornecedores-de-produtos-ou-servicos-de-tecnologia-da-informacao.pdf/@@display-file/file)
- Google: [Brasil](https://support.google.com/googleplay/android-developer/answer/6223646),
  [proteções por região](https://developer.android.com/distribute/age-appropriate-experiences/regional-protections),
  [Play Age Signals](https://developer.android.com/google/play/age-signals/overview) e
  [público-alvo](https://support.google.com/googleplay/android-developer/answer/9867159)
