# Lei brasileira de idade (ECA Digital) e o Sleevu

Estudo de 23/12/2026, feito na lei, no decreto, no guia da ANPD e nas páginas do
Google (links no fim). Vale para o site e para o app. **Não é parecer de
advogado**: onde o texto deixa dúvida, está escrito.

## Resumo

- A Lei 15.211/2025 vale desde 17/03/2026, também para serviço gratuito e pequeno.
- **O mais seguro é contar que ela alcança o Sleevu.**
- O Sleevu já cumpre boa parte: sem anúncio no app, sem mensagem entre pessoas,
  com denunciar, bloquear, moderação e exclusão de conta.
- O que destoava era o perfil público nascer ligado. Mudou em 23/12/2026 (D6).
- A idade informada pela loja entrou no app do Android em 25/12/2026. Falta o
  mesmo no iPhone, quando ele vier.
- O app tem classificação de **16 anos** no Brasil desde 25/12/2026, por causa da arte
  de algumas cartas. O que isso muda está em "A classificação de 16 anos".
- No mesmo dia entrou o **controle dos pais**: em Configurações o responsável escolhe
  os jogos que aparecem naquele aparelho e tranca a escolha com um PIN.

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
| Privacidade máxima por padrão (art. 7º) | Feito em 23/12/2026 (D6): perfil de conta nova nasce em "Só eu" | Nada |
| Denúncia e retirada de conteúdo (arts. 28 a 30) | Feito em 23/12/2026: denúncia, retirada, aviso com o motivo no site e revisão por e-mail (30 dias para pedir, 15 para responder) | Nada |
| Informação para responsáveis (art. 16) | Feito: página `/parents`, e cada um apaga os próprios links em Configurações | Nada |
| Dizer a idade indicada no acesso (art. 8º, V), também nos termos e em português (decreto, art. 12, § 4º) | Feito em 25/12/2026: a loja mostra, e a tela de entrar, os termos e `/parents` repetem | Mudar os textos se a nota mudar |
| Avaliar o conteúdo pela classificação (art. 8º, II) | Feito em 25/12/2026, no questionário da loja (`mobile/loja/README.md`) | Refazer se entrar jogo que mude uma resposta |
| Deixar a família evitar conteúdo que não é da idade (art. 14, parágrafo único, e art. 5º, § 1º) | Feito em 25/12/2026: o controle dos pais | Nada |
| Avaliar e registrar os riscos (art. 8º, I; decreto, art. 47) | Feito: `docs/RISCOS-MENORES.md` | Rever a cada função nova que mostre algo a outros |
| Receber a idade informada pela loja (art. 14) | Feito em 25/12/2026 no app do Android, ver abaixo | iPhone |
| Ferramentas para os pais, com aviso à vista enquanto valem (arts. 17 e 18) | Feito em 25/12/2026 no que cabe aqui: escolher os jogos, com PIN, aviso nas telas principais e explicação em `/parents`. Não há compra nem conversa para limitar | Medir e limitar o tempo de uso: não temos, e o celular já faz. A obrigação é ajustada ao porte (art. 39) |
| Sem anúncio baseado em perfil de menor (art. 22) | App sem anúncio | Rever no site quando o AdSense entrar |
| Relatório semestral (art. 31) | Não se aplica | Só acima de 1 milhão de menores cadastrados |

Descumprir começa em advertência, com até 30 dias para corrigir. A multa, para
quem não tem faturamento, vai de R$ 10 a R$ 1.000 por usuário cadastrado
(art. 35).

## A idade informada pela loja

O Google oferece a **Play Age Signals** (versão 0.0.6, em teste), que devolve só
uma faixa: 0 a 12, 13 a 15, 16 a 17 ou 18 ou mais. A partir de janeiro de 2027 ela
informa sozinha no Brasil e na Califórnia, sem perguntar nada à pessoa. Nos outros
lugares a loja mostra uma pergunta. O Google fornece o dado e deixa com o
desenvolvedor decidir como a lei se aplica.

Os textos não casam: a lei manda receber a informação em **todo** serviço de
acesso provável (art. 14); o decreto (art. 26) fala só em quem tem conteúdo
impróprio, inadequado ou proibido a menores.

**Como ficou** (`Idade.java` e `src/app-casca.js`): o app só consulta onde a loja é
obrigada a informar, então ninguém vê uma pergunta a mais. O dado é lido no
aparelho, na tela de entrar e antes de a conta voltar sozinha num celular novo, e não
é gravado nem enviado. Os termos do Google só
permitem usá-lo para adequar o app à idade.

- **0 a 12 anos:** o login não abre, com a explicação na tela, e a conta não volta
  sozinha num celular novo. O catálogo segue aberto. Os termos já diziam isso.
- **13 a 17:** vale o de todos, que já é o fechado: perfil em "Só eu" e aviso antes
  de deixar público. O aviso agora lembra o menor de só combinar venda ou troca
  com um adulto junto.
- **Sem resposta:** vale o de todos. É sempre o caso no APK de teste, porque a loja
  só responde a app instalado por ela.

## A classificação de 16 anos

Ela orienta as famílias. Nada na lei nem no decreto diz que a conta precisa da mesma
idade, então os termos seguem em 13 anos.

**O Sleevu tem conteúdo "inadequado"?** Os textos divergem:

- Na lei, impróprio ou inadequado é o que contém pornografia ou o que outra lei
  proíbe a menores (art. 9º, § 2º). Não é o nosso caso.
- No decreto, é o que pode trazer risco "nos termos estabelecidos na classificação
  indicativa" (art. 2º, I). Aí uma carta com sangue pode entrar, e quem oferece isso
  a menores precisa de bloqueio que os pais configurem (art. 14, III).

**O que vale nas duas leituras:** ter um meio próprio de evitar que o menor chegue a
conteúdo que não é da idade dele (art. 14, parágrafo único), pensado para a família
poder prevenir (art. 5º, § 1º). Esse artigo não está entre os que o art. 39 ajusta ao
porte da empresa. O guia da ANPD não explica esse ponto.

Por isso o controle dos pais (25/12/2026): o responsável marca os jogos que podem
aparecer, e os outros somem. O texto da lei não pede senha nem conta ligada à do
responsável. O PIN existe porque sem ele a própria criança desligaria.

Como ficou (`src/responsavel.js`, `src/escondidos.js`):

- **Vale no aparelho, e não na conta.** O catálogo abre sem conta, e a conta é da
  criança, que mudaria o que morasse nela. O navegador e o app contam como dois.
- **Jogo novo no site chega escondido** até o responsável liberar.
- **Não mexe na coleção.** A carta escondida segue guardada, na nuvem e no backup. Os
  totais da coleção inteira continuam contando com ela.
- **O PIN não fica escrito** no aparelho, só um resumo dele. Quem esquece apaga os
  dados do site, e quem sabe disso também desliga o controle: `/parents` diz as duas
  coisas.
- **Não cobre** o texto e o logo que citam outros jogos (página inicial, ajuda,
  novidades, blog, aviso de queda de preço, que o servidor manda sem saber do aparelho)
  nem a foto que a própria pessoa põe num binder.

## Decisão tomada

**D6. O perfil público nasce desligado.** Aceita pelo Fernando em 23/12/2026: na
tela do `@`, a pessoa escolhe entre "Só eu" e "Público", começando em "Só eu". Quem
já tinha conta não mudou. O custo é ter menos perfis públicos novos, e a troca
desfaz a escolha de 02/08/2026.

A outra pendência, a idade informada pela loja, entrou em 25/12/2026.

## Fontes

- Relidos em 25/12/2026, por causa da classificação: os arts. 5º a 18 e 39 da lei e os
  arts. 2º, 12 a 28 do decreto
- [Lei 15.211/2025, texto atualizado](https://www2.camara.leg.br/legin/fed/lei/2025/lei-15211-17-setembro-2025-797997-normaatualizada-pl.html)
- [Decreto 12.880/2026](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d12880.htm),
  lido na [cópia comentada](https://higa.me/notas/normas/decreto-12880) porque a
  página do Planalto não abriu
- [Guia da ANPD: escopo e obrigações gerais](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-fornecedores-de-produtos-ou-servicos-de-tecnologia-da-informacao.pdf/@@display-file/file)
- Google: [Brasil](https://support.google.com/googleplay/android-developer/answer/6223646),
  [proteções por região](https://developer.android.com/distribute/age-appropriate-experiences/regional-protections),
  [Play Age Signals](https://developer.android.com/google/play/age-signals/overview) e
  [público-alvo](https://support.google.com/googleplay/android-developer/answer/9867159)
