import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

// submit_order must refuse a 6th simultaneous unpaid pending order from the same phone
// number, so a script can't spam empty carts to lock up low-stock products for everyone
// else (each unpaid order holds its decremented stock for up to 30 minutes, see
// expire_stale_orders).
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

  const order = (phone) => db.query(
    `select submit_order($1, $2, null, 'individual', null, 'pickup', $3::jsonb) as r`,
    ['Test', phone, JSON.stringify([{ product_id: 1, option_type: 'unit', qty: 1 }])]
  );

  for (let i = 0; i < 5; i++) {
    await order('99112233');
  }
  await assert.rejects(
    order('99112233'),
    /хэт олон байна/,
    'A 6th simultaneous unpaid order from the same phone must be rejected'
  );

  await order('99445566');
  console.log('PASS submit_order caps simultaneous unpaid pending orders per phone number, other phones unaffected');
} catch (error) {
  console.error(error.message, error.where || '', error.detail || '', error.position || '');
  process.exitCode = 1;
} finally {
  await db.close();
}
