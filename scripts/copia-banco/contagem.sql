-- Linhas por tabela, uma por linha (tabela<TAB>linhas), nas tabelas cujo dado a
-- cópia leva. A mesma consulta roda na origem e no banco restaurado.
select t.nome || E'\t' ||
       (xpath('/row/c/text()', query_to_xml('select count(*) as c from ' || t.nome, false, true, '')))[1]::text
from (
  select format('%I.%I', n.nspname, c.relname) as nome
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r'
    and ((n.nspname = 'public' and c.relname not in ('events', 'rate_limits'))
      or (n.nspname = 'auth' and c.relname in ('users', 'identities')))
) t
order by 1;
