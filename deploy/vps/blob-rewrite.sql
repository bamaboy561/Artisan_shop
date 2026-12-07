-- Заменяет в базе адреса Vercel Blob (:base, например https://xxx.public.blob.vercel-storage.com/)
-- на адреса хранилища на сервере (/files/...). Проходит по всем текстовым,
-- JSON и массивным столбцам схемы public. Печатает только число изменённых строк.
\set ON_ERROR_STOP on
\o /dev/null
select set_config('artisan.blob_base', :'base', false);
\o
do $$
declare
  col record;
  base text := current_setting('artisan.blob_base');
  changed bigint;
  total bigint := 0;
begin
  for col in
    select c.table_name, c.column_name, c.data_type, c.udt_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public'
      and t.table_type = 'BASE TABLE'
      and (c.data_type in ('text', 'character varying', 'json', 'jsonb')
           or (c.data_type = 'ARRAY' and c.udt_name in ('_text', '_varchar')))
  loop
    if col.data_type = 'ARRAY' then
      execute format(
        'update public.%I set %I = (replace(%I::text, $1, ''/files/''))::%s where %I::text like ''%%'' || $1 || ''%%''',
        col.table_name, col.column_name, col.column_name,
        case col.udt_name when '_text' then 'text[]' else 'varchar[]' end,
        col.column_name)
      using base;
    elsif col.data_type in ('json', 'jsonb') then
      execute format(
        'update public.%I set %I = (replace(%I::text, $1, ''/files/''))::%s where %I::text like ''%%'' || $1 || ''%%''',
        col.table_name, col.column_name, col.column_name, col.data_type, col.column_name)
      using base;
    else
      execute format(
        'update public.%I set %I = replace(%I, $1, ''/files/'') where %I like ''%%'' || $1 || ''%%''',
        col.table_name, col.column_name, col.column_name, col.column_name)
      using base;
    end if;
    get diagnostics changed = row_count;
    total := total + changed;
  end loop;
  raise notice 'Строк с адресами Vercel Blob заменено: %', total;
end $$;
