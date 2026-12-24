# Plano: chegar à primeira carta (23/12/2026)

Análise feita em 23/12/2026 no site no ar (`main` e79db339), como visitante sem
conta, em celular (390 px) e computador. **A (#544) e B (#546) no ar em
24/12/2026, junto do acerto do aviso de anúncios que cobria o "Adicionar" no
celular (#551), e C (#556) também. D aceito no mesmo dia.**

## 1. O que os números dizem

- Em 30 dias (até 21/12): 5.237 visitantes, 89 interagiram, 27 marcaram a 1ª
  carta, 14 contas novas.
- A campanha do Instagram (08 a 18/12) puxa a taxa pra baixo: foram 1.377
  visitas pagas até 16/12, com cerca de 2 ativações. Sem ela, a conta fica
  perto de 0,7%. É **estimativa**: a consulta abaixo dá o número certo.
- Quem interage, marca: 27 de 89. A perda grande vem antes, com gente que não
  entende que dá pra marcar, ou não acha a carta que tem.

`docs/consultas/primeira-carta.sql` (só leitura, ensaiada num banco local) mostra
em que passo cada grupo para. Falta rodar em produção.

## 2. O que foi visto na tela

| # | Onde | O que acontece |
|---|---|---|
| 1 | Página da carta | O botão principal, vermelho, diz "Não tenho". É o estado, não a ação: pra dizer que tem, a pessoa toca em "Não tenho". Vale nos três idiomas |
| 2 | Depois de marcar | Só aparece "✓ ×1". Nada diz onde a carta ficou, nem que está só naquele aparelho, nem convida a criar conta |
| 3 | Busca (`/search`) | Nome de carta não traz carta. "luffy" traz 5 baralhos e ~50 linhas "Buscar nas cartas", uma por jogo. "pikachu 58" traz só essas linhas |
| 4 | Busca por número | "025/165" mostra as cartas com botão de adicionar, mas a 1ª é o Raichu de Expedition: o "/165" não pesa na ordem |
| 5 | Início → Jogos → Sets → Set | Quatro telas sem nenhuma frase que explique o "+". Os "Primeiros passos" só existem depois do login |
| 6 | Tela do set | O "+" é um ícone de 34 px, fora da primeira tela, sem texto |
| 7 | Tela do set | Abre pelas cartas mais caras, que quase ninguém tem |
| 8 | Busca com nome comprido | A página passa da largura do celular. **Já corrigido na PR #538**, que falta mesclar |

A caixa anti-robô do login apareceu cortada no celular emulado. Pode ser só do
emulador: conferir num aparelho antes de mexer.

## 3. Pacotes

Cada um é uma PR, com teste e conferência em celular e computador.

- **A. O botão diz a ação** (1). "Não tenho" vira "Adicionar"; depois de
  marcar continua "Tenho 1". Três idiomas. É o menor e o mais claro.
- **B. Aviso depois da primeira carta** (2). Sem conta: "Carta marcada. Ela está
  só neste aparelho", com "Criar conta grátis" e "Agora não". Não trava nada;
  aparece na 1ª carta e mais uma vez na 10ª. O Perfil de quem não entrou passa a
  dizer quantas cartas estão no aparelho. A Coleção continua pedindo login.
- **C. A busca mostra a carta** (3, 4). Nome digitado traz primeiro as cartas,
  com foto e botão de adicionar (a linha já existe na busca por número). O
  atalho por jogo só aparece pra jogo que tem resultado. O total impresso
  ("/165") passa a ordenar.
- **D. Uma frase de ajuda pra quem tem zero cartas** (5, 6). Em Jogos e na tela
  do set: "Toque no + das cartas que você tem". Some depois da primeira.

Ordem recomendada: A, B, C, D.

Limite técnico: o `shared.js` está quase no teto de peso, então o aviso do B e a
busca do C moram em arquivo próprio, baixado só quando precisa.

## 4. Decisões do Fernando

- **D1. Aviso de cadastro depois da 1ª carta (pacote B).** Em outubro ficou
  adiado pra "quando formos fazer o app". O app já está em teste.
  Recomendado: fazer agora.
- **D2. Ordem da tela do set (7).** Recomendado: não mexer agora e olhar a
  consulta antes. Preço maior primeiro foi escolha da casa em todas as grades.

Ficam como estão, por decisão anterior: login obrigatório na Coleção e o aviso
de anúncios.

## 5. Como saber se deu certo

Rodar a mesma consulta antes e 30 dias depois. O que olhar, sem o tráfego de
anúncio: marcaram a 1ª carta, criaram conta, voltaram em outro dia. Com cerca de
30 ativações por mês, variação pequena é acaso: só vale como resultado se
dobrar, mais ou menos.
