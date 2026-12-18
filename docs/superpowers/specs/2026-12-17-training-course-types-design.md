# Training Page Redesign + Barista Course — Design

## Intent

The customer-facing training page (`/training`) currently offers one course
("1 өдрийн BASIC меню сургалт") as a single stacked form: photo carousel,
about text, schedule date-tiles, and a registration form, all inline on one
screen. The user wants to redesign this page's visual presentation, inspired
by a reference mockup (a bubble-tea brand's training page: a centered hero
with an icon-badge row, then a grid of course cards, each with its own photo,
label, short pitch, meta row, price and a call-to-action button) — and, at
the same time, add a genuinely new, independently bookable second course:
a 7-day barista training (**650,000₮**, same venue and phone as the existing
course, startable on any weekday — not restricted to Saturday/Sunday like
the existing course).

This is a real feature addition, not a pure reskin: the new course needs its
own schedule (dates, seat capacity), its own registration flow, and its own
admin management — in parallel with the existing course, which must keep
working exactly as it does today (same price, same Saturday/Sunday-only
schedule, same seat/registration behavior).

## Goals

- Redesign `TrainingPage.jsx`'s header into a centered hero (title +
  subtitle + a row of small icon badges) in the spirit of the reference
  mockup, using the site's existing visual language (fonts, colors from
  `T`, card/shadow conventions already used on this page).
- Present both courses as cards in a responsive grid (stacks on mobile),
  each showing: photo, category label, title, short description, a meta
  row (duration/venue), price, and a primary CTA.
- Clicking a card's CTA moves into that course's own booking flow (photo,
  full description, date picker scoped to that course's own schedule,
  registration form) — functionally equivalent to today's single-course
  flow, now parameterized by course.
- The new 7-day barista course is a real, independently schedulable and
  bookable course: its own calendar of start dates, its own seat capacity
  per date, its own registrations, manageable from the admin panel exactly
  like the existing course is today.
- Existing 1-day menu course keeps its current price (50,000₮), schedule
  rule (Saturday/Sunday only), data, and registrations untouched.
- `TrainingStatusPage.jsx` (phone-number lookup) shows which course each
  registration belongs to, now that there are two.
- Admin panel (`public/admin-panel.html`) can add/edit schedule dates for
  either course (date-picker behavior differs by type: weekend-only for
  the menu course, any future date for the barista course) and see/filter
  registrations by course.

## Non-goals

- No QPay/online payment integration for either course — both remain
  pay-on-site, confirmed instantly on registration, exactly as today
  (`register_scheduled_training`'s existing comment: "QPay холбогдоогүй тул
  бүртгэл шууд баталгаажна").
- No "VIP"/personalized 1-on-1 training concept from the reference mockup —
  the user explicitly replaced that idea with a second real, standard
  course (7-day barista), not a request-a-quote flow.
- No changes to `Confirmation.jsx`, order flow, or any non-training page.

## Anti-goals

- Must not regress the existing menu course: its price, weekend-only
  constraint, seat counting, idempotent registration (retry-safe via
  `booking_key`), and admin schedule management must all keep behaving
  exactly as covered by the existing `scripts/test-training-sql.mjs` and
  `scripts/test-admin-training.mjs`.
- Must not break `scripts/test-coffee-sql.mjs`'s assertion that the
  training table/trigger block in `supabase/run-all-updates.sql` is
  byte-for-byte identical to the matching block in `supabase-schema.sql`
  (see Constraints) — this means the two files' matching blocks evolve
  together, not just one of them.

## Constraints

- `supabase/run-all-updates.sql` and `supabase-schema.sql` both contain a
  training setup block (`training_registrations`/`training_sessions`
  tables + trigger functions), and `scripts/test-coffee-sql.mjs` asserts
  these two blocks are textually identical (from
  `create table if not exists public.training_registrations (` up to,
  but excluding, `create table if not exists public.stock_topup_runs (`
  in `run-all-updates.sql`). Schema evolution in this codebase already
  has a precedent for this: later columns (`schedule_reserved`,
  `booking_key`) were added via `alter table ... add column if not exists
  ...` placed inside that same matched block in *both* files, identically,
  rather than rewriting the original `create table` statement. The new
  `training_type` column and any constraint changes must follow the same
  pattern — added to the matched block in both files, in lockstep — so the
  assertion keeps passing and fresh installs (`supabase-schema.sql` alone)
  still end up at the same final shape as an existing production DB
  replaying `run-all-updates.sql`.
- `run-all-updates.sql` is re-run idempotently — the test harness executes
  the whole migration file twice in a row and expects no errors. Any new
  constraint change must use `drop constraint if exists ... / add
  constraint ...` (or equivalent idempotent form), matching the file's
  existing style (`drop policy if exists` / `drop trigger if exists`
  throughout).
- `training_sessions.training_date` is currently the sole primary key
  (one global row per date). With two course types able to use the same
  calendar date independently, the primary key must become
  `(training_type, training_date)`, and every trigger/function that
  currently matches a session by `training_date` alone
  (`reserve_training_seat`, `restore_training_seat`, `sync_training_seat`,
  the admin panel's update-by-date calls) must match on the pair instead.
- The existing weekday check (`extract(isodow from training_date) in (6,
  7)`) applies only to the menu course; the barista course accepts any
  future date. This becomes a conditional check:
  `training_type <> 'menu' or extract(isodow from training_date) in (6, 7)`.
- Site visual tokens are fixed by `src/theme.js`'s `T` object (colors),
  `sideLabel`, `inputStyle`, `primaryBtn` — the redesign reuses these, it
  does not introduce a parallel style system.

## Approach

There is one sensible way to build this, matching the shape of the
existing single-course implementation (just generalized across a type
dimension). No real alternative was considered worth presenting: a
separate table/duplicate-function approach for the second course would
violate DRY for no benefit, since the two courses differ only in content
(name, price, description, photos) and one scheduling rule (allowed
weekdays) — both already expressible as data (`training_type`) rather than
code.

**Database** (`supabase-schema.sql` + `supabase/run-all-updates.sql`,
matched block, both files updated identically):
- `training_sessions`: add `training_type text not null default 'menu'
  check (training_type in ('menu','barista'))`; change the primary key to
  `(training_type, training_date)`; replace the weekday check with the
  conditional form above.
- `training_registrations`: add the same `training_type` column (no PK
  change needed there — `id` stays the PK).
- `register_scheduled_training(p_name, p_phone, p_training_date,
  p_request_id, p_training_type)` — new 5th parameter, validated against
  the same two-value check, written into the inserted row, and used (with
  `training_date`) wherever the function currently keys off
  `training_date` alone (the retry/idempotency lookup by `booking_key`
  already keys off the unique `booking_key`, not the date, so that part
  is unaffected; only the "does this session exist and have room" join
  needs the type added, via `reserve_training_seat`'s own session lookup
  below).
- `reserve_training_seat()`, `restore_training_seat()`,
  `sync_training_seat()`: each currently does `update training_sessions
  set remaining_seats = ... where training_date = (new|old).training_date`
  — add `and training_type = (new|old).training_type` to each.
- `reserve_training_seat()` *also* independently re-checks the weekday
  rule itself (`extract(isodow from new.training_date) not in (6, 7)` →
  raises "Ирээдүйн Бямба эсвэл Ням гарагийн сургалтыг сонгоно уу.") on top
  of the table's own CHECK constraint — a second, separate copy of the
  same rule. If only the table constraint is relaxed and this duplicate
  guard inside the trigger function is missed, every barista booking on a
  non-weekend date will still fail at insert time. This guard must become
  conditional the same way: `new.training_type <> 'menu' or
  extract(isodow from new.training_date) in (6, 7)`.
- `lookup_training_by_phone`: add `'trainingType', r.training_type` to the
  returned `jsonb_build_object`.
- Outside the matched block (run-all-updates.sql only, same section as the
  other post-matched-block refinements like `sync_training_seat`): the
  `alter table ... add column ...` / constraint-replacement statements for
  the parts that are genuinely new behavior rather than initial shape,
  if the self-review during planning finds that distinction cleaner than
  putting everything in the matched block. (Left to the plan to settle
  exactly which statements sit inside vs. just after the matched block,
  as long as the block stays textually identical between both files and
  the end state is correct either way.)

**API** (`src/api.js`):
- `registerTraining({ name, phone, trainingDate, trainingType, requestId
  })` passes `p_training_type` through to the RPC.
- `getTrainingSlots(trainingType)` filters `training_sessions` by
  `training_type` in addition to the existing `is_active`/date filters.
- `lookupTrainingByPhone` is unchanged (server now includes `trainingType`
  in each returned row; callers just read the new field).

**`TrainingPage.jsx`** — restructure the existing `phase` state (today:
`"form" | "done"`) into three phases:
- `"overview"` (new default): the redesigned hero (title, subtitle, badge
  row) followed by a responsive two-card grid, one card per course, driven
  by a small `COURSES` config (id `"menu" | "barista"`, label, title,
  description, duration/venue meta, price, photos — the menu course's
  entry carries today's real copy/photos/price unchanged; the barista
  course's entry carries the new 650,000₮/7-day copy and real photos —
  see below). Each card's CTA moves to `"booking"` with that course's id
  selected.
- `"booking"`: today's existing UI (photo carousel, about text, meta rows,
  schedule date-tiles, registration form) unchanged in behavior, just
  reading its content (photos, price, description, meta rows) from the
  selected course's `COURSES` entry instead of the hardcoded constants,
  and passing `trainingType` through to `getTrainingSlots`/
  `registerTraining`. Gets a back action to return to `"overview"`.
- `"done"`: unchanged.
- Barista course photos: real session photos now exist at
  `public/barista.jpg` and `public/baristaa.jpg` (latte-art/pour-over
  practice shots from an actual training session) — these become the
  barista course's rotating 2-photo carousel in the booking flow, exactly
  mirroring the menu course's existing `TRAINING_PHOTOS` pattern (photo +
  caption + dot indicators). A third image, `public/baristainfo.jpg`, is
  a text-heavy promotional poster (not a lifestyle photo) — it is not
  embedded in the UI as an image, but it is the authoritative source for
  this course's real copy (see below), superseding any invented draft
  text.

**`TrainingStatusPage.jsx`**: each result row gets a small label showing
`r.trainingType` (menu vs. barista), reusing the existing badge-style
visual treatment already used for payment status.

**`public/admin-panel.html`**:
- The "Сургалтын хуваарь" add/edit modal (`openTrainingSession`) gets a
  type selector; when type is `menu` it keeps today's
  month-then-weekend-day picker, when type is `barista` it's a plain date
  input accepting any future date. `saveTrainingSession` includes
  `training_type` in the row it writes and in the `.eq()` match when
  updating an existing row (alongside the existing `updated_at`
  optimistic-concurrency check).
- The registrations table and its CSV/search view show a course-type
  column; the schedule table groups/labels rows by type.

**Tests**: `scripts/test-training-sql.mjs` gains cases for: a barista
session bookable on a non-weekend date, the menu course's weekend
restriction still rejecting a non-weekend date, two sessions sharing the
same calendar date under different types behaving as independent
capacity pools, and `lookup_training_by_phone` returning the right
`trainingType`. `scripts/test-admin-training.mjs` gains a case for the
barista-type date input accepting any future date. `scripts/test-coffee-sql.mjs`'s
embedded fixture `training_registrations` table (used before the real
migration runs, to prove historical rows survive) gets a `training_type`
column added so it keeps matching the post-migration shape.

## Barista course real content (from `public/baristainfo.jpg`)

This poster is the Mongolian Barista Association's own promotional
graphic for this exact course, and is the authoritative source for its
copy — use this verbatim/translated content instead of invented draft
text:

- Official name: **"BASIC BARISTA" Certified Course** (Монголын
  Баристагийн Холбооны гэрчилгээтэй).
- Price: 650,000₮ (confirms the price already agreed in conversation).
- Headline benefit: Монголын Баристагийн Холбооны **бүтэн жилийн
  гишүүнчлэлийн эрх** (a full year of association membership) — this
  should appear as a highlighted perk on the card/booking view, the way
  the reference mockup highlights its own badges.
- Curriculum (Сургалтын агуулга) — a bulleted list suitable for the
  booking-flow "about" section:
  - Кофены тухай мэдлэг, түүх, гарал үүсэл, боловсруулалт, ангилал
  - Хэрхэн чанартай кофег сонгох, зөв хадгалах, нунтаглах
  - Эспрессо, төгс эспрессо бэлтгэх технологи
  - Эспрессо машины арчилгаа, машин дээр ажиллах дадал
  - Сүү хөөрүүлэлт, латте, капучино, кофе аягалах суурь технологи
  - Халуун хүйтэн кофег бэлтгэх технологи
  - Бариста мэргэжлийн ажлын байрны онцлог, үйлчилгээний соёл, мэргэжлийн
    ёс зүй

## What's left to the builder

- Exact spacing/sizing of the hero badge row and card grid — follow the
  reference mockup's proportions loosely, using the site's existing
  spacing scale from the current `TrainingPage.jsx`, rather than
  replicating its exact pixel values.
- The icon/label choice for each hero badge (the reference mockup's own
  four badges — "Мастер багш", "Сертификат", "Хуваарь", a fourth — don't
  all map cleanly to a two-standard-course site with no VIP tier; pick
  badges that describe both courses truthfully, e.g. "Мастер багш",
  "Баталгаажсан бүртгэл", "Уян хатан хуваарь").
- Whether the matched-block vs. post-matched-block placement question
  (noted above under Database) needs any adjustment once the plan author
  reads the current exact line ranges — the constraint is the *outcome*
  (assertion still passes, idempotent, correct final schema), not a
  specific line placement.
