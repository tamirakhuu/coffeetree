-- Rewrites every stored image URL from Supabase Storage to the Cloudflare R2 Worker.
-- Run once in the Supabase SQL Editor. Safe to re-run (also picks up images uploaded in between).
-- It scans every text/jsonb column in public, so no column can be missed.
do $$
declare
  old_base constant text := 'https://vbgqgwfcklkfecvocsyt.supabase.co/storage/v1/object/public/product-images/';
  new_base constant text := 'https://cuppa-images.cuppa-store.workers.dev/';
  col record;
  changed bigint;
begin
  for col in
    select c.table_name, c.column_name, c.data_type
    from information_schema.columns c
    join information_schema.tables t using (table_schema, table_name)
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
      and c.is_generated = 'NEVER'
      and c.data_type in ('text', 'character varying', 'jsonb', 'ARRAY')
  loop
    execute format(
      'update public.%I set %I = replace(%I::text, $1, $2)::%s where strpos(%I::text, $1) > 0',
      col.table_name, col.column_name, col.column_name,
      case col.data_type when 'jsonb' then 'jsonb' when 'ARRAY' then 'text[]' else 'text' end,
      col.column_name
    ) using old_base, new_base;
    get diagnostics changed = row_count;
    if changed > 0 then
      raise notice '%.%: % rows', col.table_name, col.column_name, changed;
    end if;
  end loop;
end $$;

-- must return 0
select
  (select count(*) from products where images::text like '%supabase.co/storage%')
  + (select count(*) from categories where concat(icon, tile_image) like '%supabase.co/storage%')
  + (select count(*) from brands where logo like '%supabase.co/storage%') as remaining;
