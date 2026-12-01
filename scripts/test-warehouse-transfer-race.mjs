import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

// A single over-sized request is already rejected by warehouse_create_transfer's old
// pre-check (it reads warehouse_unit_stock moments earlier in the same call, which is
// accurate for one isolated call). The actual bug only shows up when two concurrent
// requests both read the same pre-update stock and then both act on that stale snapshot
// (the real failure mode behind "давхардуулж илгээхэд алдаа гарлаа"). PGlite is a single
// session, so true concurrency can't be reproduced here — instead this replays, by hand,
// the exact statement order two racing requests would produce, and compares the OLD
// check-then-act pattern against the NEW atomic WHERE-guarded UPDATE. See also
// scripts/test-warehouse-transfer-regression.mjs for a regression check of the real
// function (with the fix applied) against ordinary, non-racing calls.
const db = new PGlite();
try {
  await db.exec(`create table products (warehouse_unit_stock int not null);`);

  const simulateRace = async (pattern) => {
    await db.exec(`delete from products; insert into products values (5);`);
    // Both "requests" read the same pre-update snapshot, exactly as they would if they
    // interleaved before either commits.
    const a = (await db.query('select warehouse_unit_stock as n from products')).rows[0].n;
    const b = (await db.query('select warehouse_unit_stock as n from products')).rows[0].n;
    if (pattern === 'old') {
      // Old warehouse_create_transfer (unified branch): check the stale variable, then an
      // unconditional UPDATE.
      if (a >= 3) await db.query('update products set warehouse_unit_stock = warehouse_unit_stock - 3');
      if (b >= 3) await db.query('update products set warehouse_unit_stock = warehouse_unit_stock - 3');
    } else {
      // Fixed pattern: no pre-check, the UPDATE itself re-validates against the live value.
      await db.query('update products set warehouse_unit_stock = warehouse_unit_stock - 3 where warehouse_unit_stock >= 3');
      await db.query('update products set warehouse_unit_stock = warehouse_unit_stock - 3 where warehouse_unit_stock >= 3');
    }
    return (await db.query('select warehouse_unit_stock as n from products')).rows[0].n;
  };

  const oldResult = await simulateRace('old');
  assert.equal(oldResult, -1, 'Sanity check: the old check-then-act pattern must reproduce the negative-stock bug under a race');

  const newResult = await simulateRace('new');
  assert.ok(newResult >= 0, `Fixed atomic-UPDATE pattern must never drive stock negative under the same race, got ${newResult}`);
  assert.equal(newResult, 2, 'Exactly one of the two racing requests should succeed (5 - 3 = 2), the other must be rejected');

  console.log('PASS warehouse_create_transfer-style atomic WHERE-guard prevents the negative-stock race the old check-then-act pattern allowed');
} catch (error) {
  console.error(error.message, error.where || '', error.detail || '', error.position || '');
  process.exitCode = 1;
} finally {
  await db.close();
}
