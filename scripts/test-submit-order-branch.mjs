import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';

const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.email() returns text language sql as $$ select null::text $$;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean);
    create table storage.objects(id bigint, bucket_id text);
    create publication supabase_realtime;
  `);
  const schema = await readFile('supabase-schema.sql', 'utf8');
  await db.exec(schema.slice(schema.indexOf('  create table admins ('), schema.indexOf('  alter table admins enable row level security;')));
  await db.exec('alter table products drop column coffee_sizes, drop column size, drop column bulk_unit_price, drop column discount_ends_at;');
  const migration = await readFile('supabase/run-all-updates.sql', 'utf8');
  await db.exec(migration);

  await db.exec(`insert into products(id, name, unit_label, unit_price, warehouse_unit_stock, web_unit_stock) values (1, 'Test product', 'ширхэг', 1000, 1000, 1000);`);

  const items = JSON.stringify([{ product_id: 1, option_type: 'unit', qty: 1 }]);
  const submitWithBranch = (branch) => db.query(
    `select submit_order($1, $2, null, 'individual', null, 'pickup', $3::jsonb, $4, null, null, null, null, $5) as r`,
    ['Test', '99000001', items, randomUUID(), branch]
  );
  const submitNoBranch = () => db.query(
    `select submit_order($1, $2, null, 'individual', null, 'pickup', $3::jsonb, $4) as r`,
    ['Test', '99000002', items, randomUUID()]
  );

  const { rows: [{ r: r1 }] } = await submitWithBranch('up');
  const { rows: upRows } = await db.query('select branch from orders where order_number = $1', [r1.orderNumber]);
  assert.equal(upRows[0].branch, 'up', 'explicit p_branch must be stored');

  const { rows: [{ r: r2 }] } = await submitNoBranch();
  const { rows: defaultRows } = await db.query('select branch from orders where order_number = $1', [r2.orderNumber]);
  assert.equal(defaultRows[0].branch, 'cuppa', 'omitted p_branch must default to cuppa, not null');

  await assert.rejects(
    () => submitWithBranch('bogus'),
    /violates check constraint|orders_branch_check/,
    'an invalid branch value must be rejected by a check constraint, not silently stored'
  );

  console.log('PASS submit_order stores and defaults branch');
} catch (error) {
  console.error(error.message, error.where || '', error.detail || '', error.position || '');
  process.exitCode = 1;
} finally {
  await db.close();
}
