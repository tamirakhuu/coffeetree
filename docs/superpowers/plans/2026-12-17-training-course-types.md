# Training Page Redesign + Barista Course Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a second, fully-bookable training course ("BASIC BARISTA" certified course, 650,000₮, startable any day of the week) alongside the existing 1-day menu course, and redesign `/training` into a hero + two-card overview that drills into a per-course booking flow.

**Architecture:** Generalize the existing single-course schema/RPC/trigger set across a new `training_type` ('menu' | 'barista') dimension (composite PK on `training_sessions`, type threaded through `register_scheduled_training` and its triggers). The frontend gains a `COURSES` config object holding both courses' real content and a new `"overview"` phase in `TrainingPage.jsx`; the admin panel's schedule modal and registration table become type-aware.

**Tech Stack:** React 18 (`TrainingPage.jsx`, `TrainingStatusPage.jsx`), Supabase Postgres (`supabase-schema.sql`, `supabase/run-all-updates.sql`, RPC + triggers), plain-JS admin panel (`public/admin-panel.html`), PGlite SQL tests (`scripts/test-training-sql.mjs`, `scripts/test-coffee-sql.mjs`), Playwright smoke tests (`scripts/test-lazy-loading.mjs`, `scripts/test-admin-training.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-17-training-course-types-design.md`

## Global Constraints

- The training setup block in `supabase/run-all-updates.sql` (from `create table if not exists public.training_registrations (` up to, not including, `create table if not exists public.stock_topup_runs (`, currently lines 832–949) must stay byte-for-byte identical to the training block in `supabase-schema.sql` (currently lines 704–819/821, which is the entire rest of that file) — enforced by `scripts/test-coffee-sql.mjs`. Every change inside that range goes into **both** files identically, in the same relative position.
- `supabase/run-all-updates.sql` is executed twice in a row by the test harness and must not error either time — every new constraint/column change uses `add column if not exists` / `drop constraint if exists ... add constraint ...`.
- The existing menu course keeps its current price (50,000₮), Saturday/Sunday-only schedule rule, and all currently-passing behavior in `scripts/test-training-sql.mjs` and `scripts/test-admin-training.mjs`.
- The barista course: 650,000₮, startable on **any day of the week** (not just non-weekend — any day at all), same venue (Монголын баристагийн холбоо) and phone (91997525) as the menu course, no online payment (pay-on-site, confirmed instantly, same as today).
- Barista course real assets already exist in the repo: `public/barista.jpg`, `public/baristaa.jpg` (real session photos — the booking-flow carousel) and `public/baristainfo.jpg` (a promotional poster, not embedded as an image, but the source of this course's real copy — official name **"BASIC BARISTA" Certified Course**, the Монголын Баристагийн Холбооны **бүтэн жилийн гишүүнчлэлийн эрх** benefit, and this curriculum list, used verbatim as the booking-flow "about" bullets):
  - Кофены тухай мэдлэг, түүх, гарал үүсэл, боловсруулалт, ангилал
  - Хэрхэн чанартай кофег сонгох, зөв хадгалах, нунтаглах
  - Эспрессо, төгс эспрессо бэлтгэх технологи
  - Эспрессо машины арчилгаа, машин дээр ажиллах дадал
  - Сүү хөөрүүлэлт, латте, капучино, кофе аягалах суурь технологи
  - Халуун хүйтэн кофег бэлтгэх технологи
  - Бариста мэргэжлийн ажлын байрны онцлог, үйлчилгээний соёл, мэргэжлийн ёс зүй
- Visual tokens come from `src/theme.js`'s `T` object, `sideLabel`, `inputStyle`, `primaryBtn`, `backBtnStyle` — no new parallel style system.
- `BackButton` (`src/components/BackButton.jsx`) is **not** reusable for the overview⇄booking transition: its `goBack()` calls `navigate(-1)` whenever `window.history.state?.idx > 0` (true on `/training`, which is always reached by navigating from somewhere), ignoring any passed `onClick` and leaving `/training` entirely. The booking phase's "back to overview" control must be a plain button using `backBtnStyle` that calls local state setters, not `<BackButton>`.

## Review Focus

- A pre-existing (pre-migration) `training_registrations` row with no `training_type` must end up `'menu'` after the migration (the historical-row fixture in `scripts/test-coffee-sql.mjs`) — Task 1 pins this with an explicit assertion.
- Two sessions on the *same calendar date* but different `training_type` must have fully independent seat pools (booking one must not touch the other's `remaining_seats`) — Task 1.
- An invalid `training_type` sent to `register_scheduled_training` (anything other than `'menu'`/`'barista'`) must be rejected, not silently coerced — Task 1.
- The barista date picker in the admin panel must accept **any** day including Saturday/Sunday (the barista rule is "any day", not "weekdays only") — Task 3.
- Switching the customer-facing course selection (menu ↔ barista) after partially filling the booking form must not leak the other course's name/phone/date into the newly-selected course's form — Task 2.

---

### Task 1: `training_type` in schema, RPC and triggers

**Files:**
- Modify: `supabase-schema.sql` (append after its current last line, 821)
- Modify: `supabase/run-all-updates.sql` (inside the matched block, lines 832–949, mirrored identically into `supabase-schema.sql`; plus the already-post-matched-block `sync_training_seat`/`lookup_training_by_phone` sections, run-all-updates.sql only)
- Test: `scripts/test-training-sql.mjs`
- Test: `scripts/test-coffee-sql.mjs` (one added assertion, no structural change)

**Interfaces:**
- Produces: `register_scheduled_training(p_name text, p_phone text, p_training_date date, p_request_id uuid, p_training_type text) returns jsonb` — 5-arg replacement of the current 4-arg function (old overload dropped).
- Produces: `training_sessions` rows now carry `training_type text` ('menu'|'barista', default 'menu'), primary key `(training_type, training_date)`.
- Produces: `training_registrations` rows now carry `training_type text` ('menu'|'barista', default 'menu').
- Produces: `lookup_training_by_phone(p_phone text)` jsonb rows now include `'trainingType'`.
- Consumes: nothing from other tasks (this is the foundation task).

- [ ] **Step 1: Write the failing SQL tests**

In `scripts/test-training-sql.mjs`, change the `register` helper to pass a 5th arg (default `'menu'`):

```js
const register = (date, key, phone = '99112233', type = 'menu') =>
  db.query('select register_scheduled_training($1,$2,$3,$4,$5) as id', ['Training Test', phone, date, key, type]);
```

Insert this new block immediately after the existing line
`assert.equal((await db.query('select remaining_seats from training_sessions where training_date=$1', [next.sunday])).rows[0].remaining_seats, 1, 'Other date stock unaffected');`
and before the existing `'2099-06-07'` historical-row scenario:

```js
await db.query('insert into training_sessions(training_date, remaining_seats, training_type) values ($1, 3, $2)', [next.monday, 'barista']);
const baristaId = (await register(next.monday, '66666666-6666-4666-8666-666666666666', '99112255', 'barista')).rows[0].id;
assert.equal((await db.query("select remaining_seats from training_sessions where training_date=$1 and training_type='barista'", [next.monday])).rows[0].remaining_seats, 2, 'Barista course accepts a non-weekend start date');
await failed(() => register(next.monday, '77777777-7777-4777-8777-777777777777', '99112266', 'menu'));
await failed(() => register(saturday, '88888888-8888-4888-8888-888888888888', '99112277', 'vip'));
await db.query("insert into training_sessions(training_date, remaining_seats, training_type) values ($1, 4, 'barista') on conflict do nothing", [saturday]);
const menuSeatsBefore = (await db.query("select remaining_seats from training_sessions where training_date=$1 and training_type='menu'", [saturday])).rows[0].remaining_seats;
await register(saturday, '99999999-9999-4999-8999-999999999999', '99112288', 'barista');
assert.equal((await db.query("select remaining_seats from training_sessions where training_date=$1 and training_type='menu'", [saturday])).rows[0].remaining_seats, menuSeatsBefore, "Booking the barista session sharing saturday's date leaves the menu session's capacity untouched");
assert.equal((await db.query("select remaining_seats from training_sessions where training_date=$1 and training_type='barista'", [saturday])).rows[0].remaining_seats, 3, 'Menu and barista sessions on the same date have independent capacity pools');
const lookup = (await db.query('select lookup_training_by_phone($1) as result', ['99112255'])).rows[0].result;
assert.equal(lookup[0].id, baristaId, 'lookup_training_by_phone finds the barista registration');
assert.equal(lookup[0].trainingType, 'barista', 'lookup_training_by_phone reports the course type');
```

In `scripts/test-coffee-sql.mjs`, add right after the existing line
`assert.deepEqual((await db.query('select name,payment_status,schedule_reserved from training_registrations where id=90001')).rows[0], { name: 'Existing student', payment_status: 'paid', schedule_reserved: false });`:

```js
assert.equal((await db.query('select training_type from training_registrations where id=90001')).rows[0].training_type, 'menu', 'A pre-migration registration backfills to the menu type');
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node scripts/test-coffee-sql.mjs <path-to-a-pglite-checkout>` (same invocation the project's existing test runner uses for this file; find it via `package.json`'s test script if unsure)
Expected: FAIL — `register_scheduled_training(...)` called with 5 args does not match the existing 4-arg function signature (Postgres function-not-found error), or `training_type` column does not exist.

- [ ] **Step 3: Migrate `supabase-schema.sql` and `supabase/run-all-updates.sql` identically**

Append to **both** files, in the matched block (end of `supabase-schema.sql`; inside lines 832–949 of `supabase/run-all-updates.sql`, in the same relative position — i.e., directly after the original `training_registrations` CREATE TABLE's existing column/index additions, and directly after `training_sessions`'s CREATE TABLE and its RLS policies, respectively):

```sql
alter table public.training_registrations add column if not exists training_type text not null default 'menu';
alter table public.training_registrations drop constraint if exists training_registrations_training_type_check;
alter table public.training_registrations add constraint training_registrations_training_type_check check (training_type in ('menu', 'barista'));
```

```sql
alter table public.training_sessions add column if not exists training_type text not null default 'menu';
alter table public.training_sessions drop constraint if exists training_sessions_training_type_check;
alter table public.training_sessions add constraint training_sessions_training_type_check check (training_type in ('menu', 'barista'));
alter table public.training_sessions drop constraint if exists training_sessions_pkey;
alter table public.training_sessions add constraint training_sessions_pkey primary key (training_type, training_date);
alter table public.training_sessions drop constraint if exists training_sessions_training_date_check;
alter table public.training_sessions drop constraint if exists training_sessions_weekday_check;
alter table public.training_sessions add constraint training_sessions_weekday_check check (training_type <> 'menu' or extract(isodow from training_date) in (6, 7));
```

(Two `drop ... if exists` lines for the weekday rule are deliberate: the first removes the *original* auto-named constraint from the initial `create table` — Postgres names an inline column check `<table>_<column>_check`, i.e. `training_sessions_training_date_check` here — a one-time no-op on every run after the first; the second makes the *new*, differently-named constraint's own `add` idempotent across reruns. Without the second line, re-running this file a second time would fail with "constraint already exists" on the `add constraint training_sessions_weekday_check` line, since the first run's drop targets a name that no longer exists by the second run.)

Then, still inside the matched block in both files, rewrite these three existing function bodies in place (same location, both files identical):

`reserve_training_seat()` — add the type-conditional weekday check and match the seat update on type too:
```sql
create or replace function public.reserve_training_seat() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.training_date is null or new.training_date < (now() at time zone 'Asia/Ulaanbaatar')::date
    or (new.training_type = 'menu' and extract(isodow from new.training_date) not in (6, 7)) then
    raise exception 'Ирээдүйн Бямба эсвэл Ням гарагийн сургалтыг сонгоно уу.';
  end if;
  update public.training_sessions set remaining_seats = remaining_seats - 1
    where training_date = new.training_date and training_type = new.training_type and is_active and remaining_seats > 0;
  if not found then raise exception 'Энэ сургалтын бүртгэл хаалттай эсвэл суудал дүүрсэн байна.'; end if;
  new.schedule_reserved := true;
  return new;
end $$;
```

`restore_training_seat()` — match on type too:
```sql
create or replace function public.restore_training_seat() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.schedule_reserved then
    update public.training_sessions set remaining_seats = remaining_seats + 1
      where training_date = old.training_date and training_type = old.training_type;
  end if;
  return old;
end $$;
```

`register_scheduled_training(...)` — new 5th parameter (precede this definition, in both files, with `drop function if exists public.register_scheduled_training(text,text,date,uuid);` so the old 4-arg overload is removed rather than left alongside the new one):
```sql
drop function if exists public.register_scheduled_training(text,text,date,uuid);
create or replace function public.register_scheduled_training(p_name text, p_phone text, p_training_date date, p_request_id uuid, p_training_type text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.training_registrations%rowtype;
begin
  if p_request_id is null or nullif(trim(p_name), '') is null or length(trim(p_name)) > 200
    or p_phone is null or trim(p_phone) !~ '^[0-9]{8}$'
    or p_training_type not in ('menu', 'barista') then
    raise exception 'Нэр, 8 оронтой утасны дугаараа зөв оруулна уу.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 0));
  select * into r from public.training_registrations where booking_key = p_request_id;
  if found then
    if r.name <> trim(p_name) or r.phone <> trim(p_phone) or r.training_date is distinct from p_training_date
      or r.training_type is distinct from p_training_type then
      raise exception 'Бүртгэлийн мэдээлэл өөрчлөгдсөн байна.';
    end if;
    return to_jsonb(r.id);
  end if;
  -- QPay холбогдоогүй тул бүртгэл шууд баталгаажна (төлбөр газар дээр нь хийгдэнэ).
  insert into public.training_registrations(name, phone, training_date, payment_status, booking_key, training_type)
    values (trim(p_name), trim(p_phone), p_training_date, 'confirmed', p_request_id, p_training_type) returning * into r;
  return to_jsonb(r.id);
end $$;
revoke all on function public.register_scheduled_training(text,text,date,uuid,text) from public;
grant execute on function public.register_scheduled_training(text,text,date,uuid,text) to anon, authenticated;
```

Replace the matched block's existing trailing `revoke`/`grant` lines for the old 4-arg signature with the 5-arg versions shown above (don't leave both).

Finally, in `supabase/run-all-updates.sql` **only** (these have no counterpart in `supabase-schema.sql`), update the two already-existing post-matched-block functions:

`sync_training_seat()` — add `and training_type = old.training_type` to both of its `update public.training_sessions` statements (the `+1` and the `-1` branch).

`lookup_training_by_phone(...)` — add `'trainingType', r.training_type` as a new key in the `jsonb_build_object(...)` call.

- [ ] **Step 4: Run the tests to verify they pass**

Run: the same command as Step 2.
Expected: PASS, including the new assertions, with console output containing `PASS training weekends, Sunday booking, capacity, idempotent retry, payment callback, cancellation, stale admin update and RLS` (now also covering barista cases) and the `training_coffee-sql` historical-row assertion.

- [ ] **Step 5: Commit**

```bash
git add supabase-schema.sql supabase/run-all-updates.sql scripts/test-training-sql.mjs scripts/test-coffee-sql.mjs
git commit -m "feat: add a barista course type alongside the existing menu training"
```

---

### Task 2: Customer-facing training page redesign

**Files:**
- Modify: `src/api.js` (`registerTraining`, `getTrainingSlots`)
- Modify: `src/pages/TrainingPage.jsx`
- Modify: `src/pages/TrainingStatusPage.jsx`
- Test: `scripts/test-lazy-loading.mjs`

**Interfaces:**
- Consumes: `register_scheduled_training(...,p_training_type)`, `training_sessions.training_type`, `lookup_training_by_phone(...).trainingType` from Task 1.
- Produces: `registerTraining({ name, phone, trainingDate, trainingType, requestId })`, `getTrainingSlots(trainingType)` — used only within this task's own files.

- [ ] **Step 1: Write the failing Playwright test**

In `scripts/test-lazy-loading.mjs`, replace the existing training block (currently the `trainingDays`/`register_scheduled_training` route mocks and assertions, roughly lines 318–354) with:

```js
const menuDays = [
  { training_date: '2099-06-06', remaining_seats: 0 },
  { training_date: '2099-06-07', remaining_seats: 3 },
  { training_date: '2099-06-13', remaining_seats: 5 },
];
const baristaDays = [{ training_date: '2099-06-09', remaining_seats: 2 }];
await page.route('**/rest/v1/training_sessions?*', route =>
  route.fulfill({ json: route.request().url().includes('training_type=eq.barista') ? baristaDays : menuDays }));
let registrations = 0, trainingPayload;
await page.route('**/rest/v1/rpc/register_scheduled_training', route => {
  registrations++; trainingPayload = route.request().postDataJSON();
  return route.fulfill({ json: 444 });
});
await page.goto(base + '/training');
await page.getByRole('heading', { name: '1 Өдрийн Меню сургалт' }).waitFor();
await page.getByRole('heading', { name: '7 Хоногийн Бариста сургалт' }).waitFor();
await page.getByRole('button', { name: 'Өдрөө сонгох' }).first().click();
await page.locator('[data-training-date="2099-06-07"]').waitFor();
const soldOutTile = page.locator('[data-training-date="2099-06-06"]');
assert.equal(await soldOutTile.isDisabled(), true);
assert.match(await soldOutTile.innerText(), /Бямба/);
assert.match(await soldOutTile.innerText(), /Дүүрсэн/);
const defaultTile = page.locator('[data-training-date="2099-06-07"]');
assert.equal(await defaultTile.getAttribute('aria-pressed'), 'true');
assert.match(await defaultTile.innerText(), /Ням/);
assert.match(await defaultTile.innerText(), /3 сул суудал/);
await page.locator('[data-training-date="2099-06-13"]').click();
await page.getByPlaceholder('Нэр', { exact: true }).fill('Training Test');
await page.getByPlaceholder('Утасны дугаар', { exact: true }).fill('99112233');
await page.getByRole('button', { name: 'Бүртгүүлэх', exact: true }).click();
await page.getByRole('heading', { name: 'Бүртгэл амжилттай!' }).waitFor();
assert.equal(registrations, 1);
assert.equal(trainingPayload.p_training_date, '2099-06-13');
assert.equal(trainingPayload.p_training_type, 'menu');
assert.ok(trainingPayload.p_request_id);
menuDays.length = 0;
await page.goto(base + '/training');
await page.getByRole('button', { name: 'Өдрөө сонгох' }).first().click();
await page.getByText('Одоогоор сургалтын өдөр зарлагдаагүй байна.', { exact: true }).waitFor();
assert.equal(await page.getByRole('button', { name: 'Бүртгүүлэх', exact: true }).isDisabled(), true);
menuDays.push({ training_date: '2099-06-07', remaining_seats: 3 });

await page.goto(base + '/training');
await page.getByRole('button', { name: 'Өдрөө сонгох' }).first().click();
await page.getByPlaceholder('Нэр', { exact: true }).fill('Leftover');
await page.getByPlaceholder('Утасны дугаар', { exact: true }).fill('99110000');
await page.getByRole('button', { name: '← Буцах' }).click();
await page.getByRole('heading', { name: '7 Хоногийн Бариста сургалт' }).waitFor();
await page.getByRole('button', { name: 'Өдрөө сонгох' }).nth(1).click();
await page.getByText('650,000').waitFor();
assert.equal(await page.getByPlaceholder('Нэр', { exact: true }).inputValue(), '', 'Switching course after a partial fill starts the new course\'s form empty');
await page.locator('[data-training-date="2099-06-09"]').click();
await page.getByPlaceholder('Нэр', { exact: true }).fill('Barista Test');
await page.getByPlaceholder('Утасны дугаар', { exact: true }).fill('99112244');
await page.getByRole('button', { name: 'Бүртгүүлэх', exact: true }).click();
await page.getByRole('heading', { name: 'Бүртгэл амжилттай!' }).waitFor();
assert.equal(registrations, 2);
assert.equal(trainingPayload.p_training_date, '2099-06-09');
assert.equal(trainingPayload.p_training_type, 'barista');
assert.deepEqual(errors, []);
console.log('PASS training overview (two courses) drills into a per-course schedule picker, sold-out/empty schedule and no-payment registration');

await page.route('**/rest/v1/rpc/lookup_training_by_phone', route => route.fulfill({ json: [
  { id: 1, name: 'Barista Test', trainingDate: '2099-06-09', paymentStatus: 'confirmed', trainingType: 'barista' },
] }));
await page.goto(base + '/training-status');
await page.getByPlaceholder('Утасны дугаар').fill('99112244');
await page.getByRole('button', { name: 'Хайх' }).click();
await page.getByText('Бариста сургалт', { exact: true }).waitFor();
assert.deepEqual(errors, []);
console.log('PASS training status lookup shows the course type per registration');
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node scripts/test-lazy-loading.mjs`
Expected: FAIL — no heading "1 Өдрийн Меню сургалт" exists yet (today's page renders a single form directly, not course cards).

- [ ] **Step 3: Update `src/api.js`**

```js
export async function registerTraining({ name, phone, trainingDate, trainingType, requestId }) {
  const { data, error } = await supabase.rpc("register_scheduled_training", {
    p_name: name.trim(),
    p_phone: phone.trim(),
    p_training_date: trainingDate,
    p_request_id: requestId,
    p_training_type: trainingType,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function getTrainingSlots(trainingType) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ulaanbaatar' }).format(new Date());
  const { data, error } = await supabase.from('training_sessions')
    .select('training_date,remaining_seats').eq('is_active', true).eq('training_type', trainingType).gte('training_date', today).order('training_date');
  if (error) throw new Error(error.message);
  return data || [];
}
```

- [ ] **Step 4: Restructure `src/pages/TrainingPage.jsx`**

Replace the `TRAINING_PHOTOS`/`VENUE_NAME`/`ABOUT_TEXT` constants with a `COURSES` config:

```js
const COURSES = {
  menu: {
    label: "ТАНХИМД",
    title: "1 Өдрийн Меню сургалт",
    subtitle: "Нэг өдрийн BASIC меню сургалт",
    cardBlurb: "CUPPA-гийн цэсний жор, орц найрлагыг гараар дадлагажуулж сурна.",
    about: "CUPPA-гийн цэсний жор, орц найрлагыг гараар дадлагажуулж, өнгө өнгийн меню, смүүтийг мэргэжлийн орцоор хэрхэн хийхийг сурна.",
    price: 50000,
    duration: "Бямба, Ням 10:00–13:00 (2.5 цаг)",
    photos: [
      { src: "/training-hero-latte.jpg", alt: "Цэсний сургалтын өдөр", caption: "CUPPA-гийн цэсний жор, орц найрлагыг гараар дадлагажуулан сурна." },
      { src: "/training-hero-class.jpg", alt: "Ундааны дадлага сургалт", caption: "Өнгө өнгийн меню, смүүтийг мэргэжлийн орцоор хэрхэн хийхийг сурна." },
    ],
  },
  barista: {
    label: "СЕРТИФИКАТТАЙ",
    title: "7 Хоногийн Бариста сургалт",
    subtitle: '"BASIC BARISTA" гэрчилгээтэй сургалт',
    cardBlurb: "Монголын Баристагийн Холбооны гэрчилгээтэй, бүтэн жилийн гишүүнчлэлийн эрхтэй.",
    about: "Монголын Баристагийн Холбооны гэрчилгээтэй 7 хоногийн сургалт. Төгсөхөд Холбооны бүтэн жилийн гишүүнчлэлийн эрх олгоно.",
    curriculum: [
      "Кофены тухай мэдлэг, түүх, гарал үүсэл, боловсруулалт, ангилал",
      "Хэрхэн чанартай кофег сонгох, зөв хадгалах, нунтаглах",
      "Эспрессо, төгс эспрессо бэлтгэх технологи",
      "Эспрессо машины арчилгаа, машин дээр ажиллах дадал",
      "Сүү хөөрүүлэлт, латте, капучино, кофе аягалах суурь технологи",
      "Халуун хүйтэн кофег бэлтгэх технологи",
      "Бариста мэргэжлийн ажлын байрны онцлог, үйлчилгээний соёл, мэргэжлийн ёс зүй",
    ],
    price: 650000,
    duration: "7 хоног, Монголын баристагийн холбоо",
    photos: [
      { src: "/barista.jpg", alt: "Бариста сургалтын дадлага", caption: "Латте-арт, эспрессо бэлтгэх дадлага хийж буй сурагчид." },
      { src: "/baristaa.jpg", alt: "Бариста сургалтын дадлага", caption: "Мэргэжлийн багшийн удирдлаган дор дадлага хийх нь." },
    ],
  },
};
const VENUE_NAME = "Монголын баристагийн холбоо";
```

Replace `phase` state's two values (`"form" | "done"`) with three: `"overview" | "booking" | "done"`, defaulting to `"overview"`, and add `const [courseId, setCourseId] = useState(null);`. Move the existing `TRAINING_PHOTOS`/schedule/form logic (currently the whole return-block body after the `phase === "done"` branch) into the `"booking"` phase, reading from `COURSES[courseId]` instead of the old constants, and pass `courseId` into `getTrainingSlots(courseId)` / `registerTraining({ ..., trainingType: courseId })`. When entering `"booking"` (the card CTA's `onClick`), reset `form` to `{ name: "", phone: "", date: "" }` and `setCourseId(id)` together so switching courses never carries over the other course's in-progress values.

Add the `"overview"` phase: the hero (title "Сургалт", subtitle, a row of badges — "Мастер багш", "Гэрчилгээтэй", "Уян хатан хуваарь", "Бодит дадлага", each a small pill/icon using `T.moss`/`T.cream` consistent with the page's existing palette) followed by a responsive grid (`gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))"`) of one card per `COURSES` entry: a photo (first entry of that course's `photos`), `label`, `title`, `cardBlurb`, `duration`, formatted `price` (reuse the existing `50,000₮` / `/ 1 хүн` style already in the file), and a button labelled exactly `"Өдрөө сонгох"` whose `onClick` does the reset-and-enter-booking described above.

The booking phase's "back to overview" control is a plain `<button style={backBtnStyle} onClick={() => setPhase("overview")}>← Буцах</button>` (imported from `theme.js`) — not `<BackButton>` (see Global Constraints).

The barista course's "about" section in the booking phase renders its `curriculum` array as a bullet list beneath the existing `about` paragraph, when the selected course has one (the menu course's entry has no `curriculum` key, so this list simply doesn't render for it).

- [ ] **Step 5: Add a course-type label to `src/pages/TrainingStatusPage.jsx`**

Add, next to each result row's name (inside the existing `<div>` that already renders `r.name`):

```jsx
<span style={{ background: T.cream, color: T.inkSoft, fontSize: 11, fontWeight: 600, padding: "3px 8px", borderRadius: 999, fontFamily: "'Ubuntu', sans-serif", marginLeft: 8 }}>
  {r.trainingType === "barista" ? "Бариста сургалт" : "Меню сургалт"}
</span>
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `node scripts/test-lazy-loading.mjs`
Expected: PASS, including both new console lines (`PASS training overview...` and `PASS training status lookup...`), with the full suite's existing assertions (e.g. the empty-schedule block, the lazy-chunk-loading assertion at the top of the file) still green.

- [ ] **Step 7: Commit**

```bash
git add src/api.js src/pages/TrainingPage.jsx src/pages/TrainingStatusPage.jsx scripts/test-lazy-loading.mjs
git commit -m "feat: redesign the training page into a two-course overview with a barista course"
```

---

### Task 3: Admin panel — type-aware schedule and registrations

**Files:**
- Modify: `public/admin-panel.html`
- Test: `scripts/test-admin-training.mjs`

**Interfaces:**
- Consumes: `training_sessions.training_type`, `training_registrations.training_type` from Task 1 (both already selected via the existing `select('*')` calls — no query changes needed, only rendering/write-path changes).

- [ ] **Step 1: Write the failing Playwright test**

In `scripts/test-admin-training.mjs`, change the existing edit-an-existing-session block (`trainingSessions=[{training_date:'2099-06-07',...}]; openTrainingSession('2099-06-07');`) to include `training_type: 'menu'` in that fixture row and call `openTrainingSession('2099-06-07', 'menu')`. Replace the existing final assertion
`assert.deepEqual(await page.evaluate(() => filters), [['training_date','2099-06-07'],['updated_at','2099-01-01T00:00:00Z']]);`
with:

```js
assert.deepEqual(await page.evaluate(() => filters), [['training_date', '2099-06-07'], ['training_type', 'menu'], ['updated_at', '2099-01-01T00:00:00Z']]);
```

Then, after that (now the test's last) assertion and before the final `console.log(...)`, add a new scenario that reopens the modal fresh for a **new** session (so `#ts-type` exists again — the edit modal above doesn't render it, see Step 3) and switches it to the barista type:

```js
await page.evaluate(() => openTrainingSession());
await page.evaluate(() => { document.getElementById('ts-type').value = 'barista'; document.getElementById('ts-type').dispatchEvent(new Event('change')); });
assert.equal(await page.locator('#ts-date').getAttribute('type'), 'date');
await page.fill('#ts-date', '2099-06-10'); // a Wednesday — must be accepted since barista allows any day
await page.fill('#ts-seats', '5');
await page.evaluate(() => saveTrainingSession());
assert.equal(await page.evaluate(() => writes.at(-1).training_type), 'barista');
assert.equal(await page.evaluate(() => writes.at(-1).training_date), '2099-06-10');
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node scripts/test-admin-training.mjs`
Expected: FAIL — `#ts-type` does not exist yet.

- [ ] **Step 3: Update `public/admin-panel.html`**

In `openTrainingSession(date, type)` (new 2nd parameter, default via `type = type || session?.training_type || 'menu'`), add a type `<select id="ts-type">` (options `menu` labelled "Цэсний сургалт (Бямба/Ням)", `barista` labelled "Бариста сургалт (ямар ч өдөр)") shown only when `!session` (creating new — editing keeps the existing convention of showing fixed, disabled values for things that can't change after creation: render the type as plain disabled text instead of a `<select>` when `session` is truthy). Its `onchange` re-renders the date-picker portion: when `type === 'menu'`, keep today's month-input + `trainingWeekendOptions` `<select>`; when `type === 'barista'`, render `<input id="ts-date" type="date" min="${trainingToday()}" value="${date || ''}">` instead (no month step, no weekend filtering — barista accepts any day).

Update the "Засах" button in `renderTrainingSchedule()` to pass both: `onclick="openTrainingSession('${s.training_date}','${s.training_type}')"`. Add a Төрөл column to that table's header (admin-panel.html's `<tr><th>Огноо</th><th>Сул суудал</th>...` near line 553) and its row template (`${s.training_type === 'barista' ? 'Бариста' : 'Меню'}`).

In `saveTrainingSession()`: read `const type = document.getElementById('ts-type')?.value || openTrainingSession.snapshot?.training_type || 'menu';`. The existing weekday validation (`![0, 6].includes(day)`) only applies `if (type === 'menu')` — for `type === 'barista'`, only the "must be a real date, and for a new session not in the past" checks apply (drop the day-of-week check entirely on that branch). Add `training_type: type` to the `row` object written. Add `.eq('training_type', type)` to the update query's chain, between the existing `.eq('training_date', date)` and `.eq('updated_at', snapshot.updated_at)` calls (so the final chain reads `.eq('training_date', date).eq('training_type', type).eq('updated_at', snapshot.updated_at)`).

In `renderTraining()`'s registration row template, add a Төрөл cell (`<td data-th="Төрөл">${r.training_type === 'barista' ? 'Бариста' : 'Меню'}</td>`) and a matching `<th>Төрөл</th>` in that table's header (admin-panel.html line 555).

- [ ] **Step 4: Run the test to verify it passes**

Run: `node scripts/test-admin-training.mjs`
Expected: PASS, with the existing console line (`PASS admin weekend-only options, manual free seats, invalid quantities, closure and concurrent-edit precondition`) unchanged and the new assertions passing.

- [ ] **Step 5: Commit**

```bash
git add public/admin-panel.html scripts/test-admin-training.mjs
git commit -m "feat: manage the barista course's schedule and registrations from the admin panel"
```
