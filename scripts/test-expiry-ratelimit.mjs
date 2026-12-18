import assert from 'node:assert/strict';

export async function testExpiryAndRateLimit(db) {
  await db.exec('begin');
  try {
    const { rows: [d] } = await db.query(`select ((now() at time zone 'Asia/Ulaanbaatar')::date + (13 - extract(isodow from now() at time zone 'Asia/Ulaanbaatar')::int))::text as sat`);
    await db.query("insert into training_sessions(training_date, remaining_seats) values ($1, 1) on conflict (training_type, training_date) do update set remaining_seats = 1", [d.sat]);
    const seats = async () => (await db.query('select remaining_seats n from training_sessions where training_date=$1', [d.sat])).rows[0].n;
    const register = (i) => db.query('select register_scheduled_training($1,$2,$3,$4,$5) as id', ['Expiry', '99112233', d.sat, `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, 'menu']);
    const status = (id, s) => db.query('update training_registrations set payment_status=$2 where id=$1', [id, s]);

    const id = (await register(1)).rows[0].id;
    await db.query('select expire_stale_trainings()');
    assert.equal(await seats(), 0, 'fresh registration keeps its seat');
    await db.query(`update training_registrations set created_at = now() - interval '31 minutes' where id=$1`, [id]);
    await db.query('select expire_stale_trainings()');
    assert.equal(await seats(), 0, 'a confirmed (pay-on-site) registration never auto-expires, however old');
    await db.query("update training_registrations set payment_status='pending' where id=$1", [id]);
    await db.query('select expire_stale_trainings()');
    await db.query('select expire_stale_trainings()');
    assert.equal(await seats(), 1, 'a stuck pending registration expires exactly once');
    await status(id, 'paid');
    assert.equal(await seats(), 0, 'late payment takes the seat back');
    await status(id, 'expired');
    await db.query('delete from training_registrations where id=$1', [id]);
    assert.equal(await seats(), 1, 'deleting an expired row does not add a second seat');

    await db.query('update training_sessions set remaining_seats = 100 where training_date=$1', [d.sat]);
    const from = (ip) => db.query("select set_config('request.headers', $1, true)", [JSON.stringify({ 'cf-connecting-ip': ip })]);
    await from('1.2.3.4');
    for (let i = 10; i < 20; i++) await register(i);
    await db.exec('savepoint limit_hit');
    await assert.rejects(register(20), /Хэт олон/);
    await db.exec('rollback to savepoint limit_hit');
    await from('5.6.7.8');
    await register(21);
    await db.exec('set local role anon; savepoint denied');
    await assert.rejects(db.query('select * from rate_events'), /permission denied/);
    await db.exec('rollback to savepoint denied');
    await assert.rejects(db.query('select expire_stale_trainings()'), /permission denied/);
    console.log('PASS training expiry, late payment, per-IP limit and access');
  } finally { await db.exec('rollback'); }
}
