-- ============================================================================
-- 20261221c — Limpeza das páginas antigas de robô, passo 2 de 2: LIGA
--
-- >>> APAGA DADO E NÃO TEM VOLTA. <<<
-- Aplicar só depois da 20261221b e de olhar a prévia que ela mostra.
--
-- O QUE FAZ:
--   1. Agenda a `robos_limpa` pra toda madrugada, 00:30 de Brasília (depois
--      do resumo do dia, que roda 00:10). Cada noite limpa até 20 dias, do
--      mais antigo pro mais novo; em dia normal, um só.
--   2. Roda a primeira leva agora: até 20 dias. É o resultado mostrado.
--
-- O QUE SAI: a página aberta por robô, sem conta, com mais de 30 dias. O total
-- por dia, tipo, país, página e jogo continua no painel, de qualquer data. O
-- que a limpeza poupa está no cabeçalho da 20261221b.
--
-- PRA TERMINAR HOJE em vez de esperar as próximas noites, repetir até voltar
-- vazio:
--   select * from public.robos_limpa(30, 20);
--
-- DEPOIS, UMA VEZ, PRA ENCOLHER O BANCO (opcional). Apagar linha libera o
-- espaço pra linha nova, mas o tamanho não cai: a `events` só para de crescer.
-- Pra cair, refazer a tabela, num horário calmo. Enquanto roda, a medição
-- espera e pode perder algumas visitas; o resto do site não depende dela. São
-- DOIS comandos, cada um SOZINHO no SQL Editor (juntos dão erro), nesta ordem:
--   vacuum full public.events;
--   vacuum analyze public.events;
-- O 2º não é enfeite: sem ele, o painel volta a abrir a tabela em vez de ler
-- só o índice (20261221a). Se o 1º passar do tempo do SQL Editor, nada se
-- perde: a tabela fica como estava.
--
-- DESLIGAR (para de apagar; o que saiu não volta):
--   select cron.unschedule('sleevu-robos-limpa');
--
-- Pode aplicar duas vezes: a agenda é trocada, não duplicada.
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu), colando o
-- arquivo INTEIRO (o botão "Copy raw file" do GitHub):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
--
-- Conferir depois de aplicar:
--   select jobname, schedule from cron.job where jobname = 'sleevu-robos-limpa';
--   select count(*) as dias, sum(apagadas) as paginas from public.robos_dia
--    where limpo_em is not null;
-- ============================================================================

do $$
begin
  if to_regprocedure('public.robos_limpa(integer,integer)') is null then
    raise exception 'Falta a 20261221b (passo 1): aplique ela antes desta';
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'sleevu-robos-limpa';
    perform cron.schedule('sleevu-robos-limpa', '30 3 * * *', 'select public.robos_limpa(30, 20);');
  else
    raise warning 'pg_cron desligado: a limpeza só roda quando alguém chamar a robos_limpa';
  end if;
end $$;

-- A primeira leva: uma linha por dia limpo.
select * from public.robos_limpa(30, 20);
