# Cópia de segurança do banco

O plano gratuito do Supabase [não faz cópia do banco](https://supabase.com/docs/guides/platform/backups).
A rotina [`copia-banco.yml`](../.github/workflows/copia-banco.yml) faz uma por
dia, às 04:20 de Brasília:

1. entra com um papel que **só lê** (`sleevu_copia`, migração `20261223b`);
2. copia o site (tabelas, dados, funções, políticas, permissões) e as contas,
   sem sessões nem códigos de login;
3. **restaura num banco descartável** e confere as linhas de cada tabela;
4. tranca o arquivo com uma chave pública: a que abre não fica no GitHub;
5. guarda no bucket privado `sleevu-copias` do R2 e baixa de volta pra conferir.

Qualquer etapa que falhe deixa a rotina vermelha, e o GitHub manda e-mail. O
healthcheck diário também reclama se a última cópia boa tiver mais de 2 dias.

## O que fica de fora

| Fora | Por quê | Como volta |
|---|---|---|
| Linhas da `events` | Medição bruta, a maior parte do banco. O resumo por dia (`events_daily`, `robos_dia`, `metrics_daily`) vai | Não volta |
| Linhas da `rate_limits` | Guarda IP e vale por minutos | Recomeça vazia |
| Sessões de login | Dariam acesso às contas | As pessoas entram de novo |
| Imagens do blog (Storage) | Não ficam no banco | Subir de novo pelo editor |
| Agendamentos (`pg_cron`) | São do projeto, não do `public` | Ver "Projeto novo", passo 4 |

## Ligar (uma vez)

Enquanto nada estiver configurado, a rotina só avisa que **não há cópia**.
Configurada pela metade, fica vermelha.

**1. A chave que abre.** No PowerShell:

```powershell
winget install FiloSottile.age
```

Feche e abra o terminal, e:

```powershell
age-keygen -o "$HOME\sleevu-copia-chave.txt"
```

- O arquivo é a **chave secreta**. Guarde o conteúdo no gerenciador de senhas e
  numa segunda cópia fora deste computador. **Sem ela, nenhuma cópia abre.**
- A linha `Public key: age1…` é a pública: pode aparecer em qualquer lugar.

**2. O papel no banco.** Aplicar a `20261223b_papel_copia.sql` no SQL Editor. O
resultado mostra a senha uma única vez.

**3. O bucket.** No Cloudflare, em R2:

- criar o bucket `sleevu-copias`, **sem** domínio público e sem `r2.dev`;
- em Settings › Object lifecycle rules, apagar objetos com **28 dias**;
- em Settings › Bucket lock rules, travar por **21 dias**: nem um script com
  defeito nem uma chave vazada apaga as cópias recentes;
- em Manage API tokens, criar um token **Object Read & Write só desse bucket**.

**4. No GitHub**, em Settings › Secrets and variables › Actions:

| Aba | Nome | Valor |
|---|---|---|
| Secrets | `COPIA_DB_SENHA` | a senha do passo 2 |
| Secrets | `R2_COPIA_ACCESS_KEY_ID` | Access Key ID do token do passo 3 |
| Secrets | `R2_COPIA_SECRET_ACCESS_KEY` | Secret Access Key do mesmo token |
| Variables | `COPIA_AGE_PUBLICA` | a chave pública do passo 1 (`age1…`) |
| Variables | `COPIA_DB_HOST` | o endereço do **Session pooler**: no Supabase, botão Connect, só o trecho entre `@` e `:5432` |

**5. Provar.** Rodar a rotina à mão (Actions › Cópia de segurança do banco › Run
workflow), baixar o arquivo do bucket e abrir com a sua chave, como abaixo. É a
única parte que a rotina não testa sozinha, porque ela não tem a chave. Repetir
de vez em quando, e sempre que trocar a chave.

## Abrir uma cópia

```powershell
age -d -i "$HOME\sleevu-copia-chave.txt" -o copia.tar.gz .\2026-12-24T0720Z.tar.gz.age
```

```powershell
tar -xzf copia.tar.gz
```

Saem o site (`publico.dump`), as contas (`contas.tsv` e `gatilhos.sql`), as
extensões (`extensoes.sql`), as linhas por tabela (`contagem.tsv`) e o
`restaura.sh`. É dado de gente: apagar
depois de usar.

## Restaurar

**Algumas linhas apagadas por engano** (o caso mais provável). Restaurar num
banco descartável e copiar de lá só o que falta. Nunca por cima da produção: a
cópia tem até um dia, e o que as pessoas fizeram depois se perderia.

**Projeto novo** (o antigo se perdeu):

1. Criar o projeto no Supabase, no Postgres 17.12 ou mais novo (o log da cópia
   mostra a versão da origem; mais antigo que ela não restaura). As extensões
   que o antigo usava são ligadas pelo próprio `restaura.sh`.
2. Num lugar com `psql` e `pg_restore` da mesma versão, com `PGHOST`, `PGPORT`,
   `PGUSER` (`postgres.<projeto novo>`) e `PGPASSWORD` do projeto novo:
   `bash restaura.sh . projeto-novo`. Ele se recusa a rodar em banco que já
   tenha as tabelas do site.
3. Comparar com o `contagem.tsv` rodando `scripts/copia-banco/contagem.sql`.
4. Refazer o que não vem na cópia: o bucket do blog (`20260930b`), os
   agendamentos (procurar `cron.schedule` em `supabase/migrations/`), o login do
   Google, o SMTP, o Turnstile e os modelos de e-mail.
5. Aplicar a `20261223b` pra ligar a cópia no projeto novo.
6. Trocar o endereço e a chave pública do projeto no site.

O [`ensaio.sh`](../scripts/copia-banco/ensaio.sh) faz esse caminho inteiro num
Supabase de mentira, em toda PR que mexe na rotina.

## Cuidados

- **O repositório é público, e o log do Actions também.** A cópia nunca vira
  artifact nem cache, e o log não mostra dado, contagem de contas nem erro cru
  do Postgres.
- **Saída de dados:** a cópia conta na cota de 5 GB por mês do Supabase. A
  rotina mostra o tamanho lido e avisa se passar de 100 MB por dia. Se passar,
  copiar em dias alternados é o primeiro ajuste.
- **Conta apagada** some do banco na hora e das cópias em até 30 dias, como diz
  a política de privacidade. Mudar a validade do bucket é mudar esse texto.
- **Postgres atualizado:** a rotina avisa quando a origem fica mais nova que a
  imagem de teste. É trocar o digest da `IMAGEM_17` em `copia.sh`; o ensaio da
  PR confere.
- **Trocar a senha do papel:** aplicar a `20261223b` de novo e atualizar o
  secret.
