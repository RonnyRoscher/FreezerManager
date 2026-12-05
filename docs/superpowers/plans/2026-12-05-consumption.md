# Verbrauch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Log every withdrawal in the database and add a "Verbrauch" page showing consumption per month, "reicht noch" and a seasonal restock forecast per category and group.

**Architecture:** A new table `removals` is filled by triggers on `items` (delete → log, re-insert of the same id → unlog). The app reads it through `Repository.listRemovals()`. Pure functions in `src/domain/consumption.ts` turn items + removals into per-category/per-group figures; `ConsumptionPage` renders them with a small hand-drawn SVG bar chart.

**Tech Stack:** Postgres/Supabase SQL (tested with PGlite), React 18 + TS, Vite, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-05-consumption-design.md`

## Global Constraints

- Migration file `supabase/migrations/0003_removals.sql`; table `public.removals` with exactly the columns of the spec table; `household_id … on delete cascade`, `category_id … on delete set null`.
- Clients may only `select` from `removals`, and only rows with `household_id = public.current_household()`; writes happen only in `security definer` trigger functions.
- The withdrawal flow in the app (`TakeCard`, `removeItem`, `restoreItem` call sites) is not changed.
- The app must work before the migration is run: only the Verbrauch page shows „Die Verbrauchsauswertung ist noch nicht eingerichtet.“
- Groups = `groupName(name)` / `normalizeKey` from `src/domain/tiles.ts`, per category.
- Numbers: rate window 180 days; month = 30.4 days; forecasts need ≥ 30 days of log and ≥ 2 removals of the group in the window; season needs ≥ 3 freeze dates and a gap of ≥ 4 months.
- Counting is in entries (packages); `quantity` is never parsed.
- No chart library; no new runtime dependency.
- All visible text in German, exactly as listed in the spec's „Sichtbare Texte“.
- Commits end with the session's attribution lines; no model names in code or commits.

## Review Focus

- Undo after withdrawal: `restoreItem` re-inserts the same id → the log row must disappear, in SQL and in the memory repository.
- Supabase project without migration 0003: the page must show the hint, not a generic load error, and no other page may break.
- Season over the turn of the year (Nov–Feb) and "today inside the season" → no restock date.
- Very young log (first removal a few days ago): no forecast, but „Prognose ab <Datum>“.
- Category deleted after a withdrawal: the removal still shows under its stored `category_name`.

---

### Task 1: Migration `0003_removals.sql`

**Files:**
- Create: `supabase/migrations/0003_removals.sql`
- Create: `supabase/removals.test.ts`
- Modify: `src/test/supabaseDb.ts` (`MigrationName` gains `'0003'`; default list `['0001','0002','0003']`)

**Interfaces:**
- Produces: table `public.removals(id, household_id, item_id, name, category_id, category_name, quantity, frozen_at, removed_at)`; trigger functions `public.log_item_removal()` (after delete on items) and `public.unlog_item_removal()` (after insert on items), both `security definer`, `set search_path = public`.

- [ ] **Step 1: Write the failing SQL tests** in `supabase/removals.test.ts` (`// @vitest-environment node`, helpers `createDb`, `addUser`, `asUser` like `supabase/households.test.ts`; set up one household with a member user, a freezer, compartment, category „Fisch“, as that test does):
  - `deleting an item logs one removal with its values` – insert item „Bachforelle 8/26“ (quantity „2 Stück“, frozen_at `2026-06-10`) as the user, delete it as the user; `select … from removals` as the user returns one row with `name='Bachforelle 8/26'`, `category_name='Fisch'`, `category_id` = Fisch id, `quantity='2 Stück'`, `frozen_at='2026-06-10'`, `item_id` = item id, `household_id` = the household, `removed_at` not null.
  - `re-inserting the same item removes its log row` – delete, then insert the same row (same id and short_code) → 0 removals.
  - `a new item does not touch the log` – delete item A, insert a new item B → 1 removal.
  - `another household does not see the removals` – second household + member; their `select count(*) from removals` = 0.
  - `clients cannot write the log` – as the user, `insert into removals …`, `update removals …`, `delete from removals` each either throw or affect 0 rows; afterwards still exactly the trigger's row exists (check as superuser via `db.query`).
  - `deleting a category keeps the removal with its name` – delete item, delete category as superuser → removal row has `category_id null`, `category_name 'Fisch'`.
  - `deleting a household deletes its removals` – as superuser delete the household's remaining rows the way `deleteHousehold` allows (or directly via superuser: items, compartments, freezers, categories, profiles' household_id, then the household) → 0 removals.

- [ ] **Step 2: Run** `npx vitest run supabase/removals.test.ts` – Expected: FAIL (migration 0003 not found / relation removals does not exist).

- [ ] **Step 3: Write `0003_removals.sql`**: table, indexes `(household_id, removed_at)` and `(item_id)`, `enable row level security`, policy `"own household" for select to authenticated using (household_id = (select public.current_household()))`, `revoke insert, update, delete on public.removals from anon, authenticated`, the two trigger functions (`category_name` looked up from `categories` by `old.category_id`, fallback `''` is not allowed – the category exists at delete time because of the FK), triggers `items_log_removal after delete … for each row` and `items_unlog_removal after insert … for each row`. Revoke execute on the trigger functions from `public` like 0002 does for its helpers. Header comment in German like 0001/0002 explaining what it does and that it only adds.

- [ ] **Step 4: Run** `npx vitest run supabase` – Expected: all SQL tests PASS (including the existing household ones with 0003 now applied by default).

- [ ] **Step 5: Commit** `feat: log withdrawals in a removals table`

### Task 2: Removal type and repository

**Files:**
- Modify: `src/domain/types.ts`, `src/data/repository.ts`, `src/data/memoryRepository.ts`, `src/data/supabaseRepository.ts`, `src/data/demoRepository.ts`
- Test: `src/data/memoryRepository.test.ts`, `src/data/supabaseRepository.test.ts`, `src/data/demoRepository.test.ts`

**Interfaces:**
- Produces:
  - `type Removal = { id: string; item_id: string; name: string; category_id: string | null; category_name: string; quantity: string | null; frozen_at: string; removed_at: string }` (removed_at ISO timestamp).
  - `class RemovalsUnavailableError extends Error` in `repository.ts` (name `'RemovalsUnavailableError'`).
  - `Repository.listRemovals(): Promise<Removal[]>` – active household's removals, oldest first.
  - `MemorySeed.removals?: Removal[]` (own household's bucket).

- [ ] **Step 1: Write failing tests**
  - memory: `removeItem logs a removal and restoreItem takes it back` – remove → `listRemovals()` has one entry with the item's name, category id/name, quantity, frozen_at, `item_id`; restore → `[]`.
  - memory: `removals are kept per household` – switch active household (as existing household tests do) → `[]`.
  - memory: `seeded removals are listed` – seed one removal → returned.
  - supabase: `listRemovals maps a missing table to RemovalsUnavailableError` – fake client whose `from('removals').select(...).order(...)` resolves `{ data: null, error: { code: 'PGRST205', message: '…' } }` → rejects with `RemovalsUnavailableError`; same for code `'42P01'`; another code (e.g. `'500'`) rejects with that error, not `RemovalsUnavailableError`.
  - demo: `has a removal history for the consumption page` – `listRemovals()` returns ≥ 10 entries spanning ≥ 3 different months, including Bachforelle entries.

- [ ] **Step 2: Run** `npx vitest run src/data` – Expected: FAIL.

- [ ] **Step 3: Implement**: bucket gets `removals: Removal[]`; `removeItem` appends `{ id: crypto.randomUUID(), item_id, name, category_id, category_name (from bucket categories, else ''), quantity, frozen_at, removed_at: new Date().toISOString() }`; `restoreItem` filters out `item_id === item.id`. Supabase: `client.from('removals').select('id,item_id,name,category_id,category_name,quantity,frozen_at,removed_at').order('removed_at')`, codes `PGRST205`/`42P01` → `RemovalsUnavailableError`, otherwise `check()`. Demo: a made-up history over the last ~6 months (e.g. Bachforelle with frozen_at in Apr–Aug removed roughly monthly, Hackfleisch, Erbsen, Brötchen), dates relative to `todayIso()`.

- [ ] **Step 4: Run** `npx vitest run src/data` and `npx tsc --noEmit` – Expected: PASS, no type errors (every `Repository` implementation and test double compiles; add `listRemovals` to any hand-written fakes the compiler points at).

- [ ] **Step 5: Commit** `feat: read the withdrawal log through the repository`

### Task 3: Consumption calculations

**Files:**
- Create: `src/domain/consumption.ts`, `src/domain/consumption.test.ts`

**Interfaces:**
- Consumes: `Removal`, `ItemView`, `Category`; `groupName`, `normalizeKey` (tiles.ts); `daysBetween`, `addMonths` (dates.ts).
- Produces:
```ts
export const RATE_WINDOW_DAYS = 180;
export const DAYS_PER_MONTH = 30.4;
export type MonthCount = { month: string /* 'YYYY-MM' */; count: number };
export type Season = { start: number; end: number }; // months 1–12, may wrap (11 → 2)
export type Forecast =
  | { kind: 'empty' }                                 // stock 0
  | { kind: 'no-removals' }                           // stock, never removed
  | { kind: 'too-little-data'; from: string | null }  // ISO date when the log covers 30 days, else null
  | { kind: 'lasts'; months: number };
export type Restock =
  | { kind: 'none' }
  | { kind: 'in-season'; season: Season }
  | { kind: 'until'; date: string; season: Season; need: number | null; missing: number | null };
export type GroupConsumption = { key: string; name: string; stock: number; perMonth: number | null; months: MonthCount[]; forecast: Forecast; restock: Restock };
export type CategoryConsumption = { key: string; name: string; stock: number; perMonth: number | null; months: MonthCount[]; forecast: Forecast; groups: GroupConsumption[] };
export function monthSeries(dates: string[], today: string): MonthCount[];
export function findSeason(frozenDates: string[]): Season | null;
export function nextRestock(season: Season, today: string): string | null; // null = today in season
export function buildConsumption(items: ItemView[], removals: Removal[], categories: Category[], today: string): CategoryConsumption[];
```

- [ ] **Step 1: Write the failing tests** (today `'2026-12-05'` unless stated):
  - `monthSeries(['2026-12-01','2026-11-30','2026-01-05','2025-12-31'], today)` → 12 entries, first `{month:'2026-01',count:1}`, `'2026-11'` → 1, last `{month:'2026-12',count:1}`; others 0. Dates may be ISO timestamps (`'2026-11-30T22:10:00Z'` counts by its first 10 chars).
  - `findSeason(['2026-04-10','2026-06-01','2026-09-20'])` → `{start:4,end:9}`.
  - `findSeason(['2025-11-03','2026-01-15','2026-02-01'])` → `{start:11,end:2}`.
  - `findSeason` with months 1,3,5,7,9,11 → `null`; with only 2 dates → `null`; months 1–8 → `{start:1,end:8}`; months 1–9 → `null` (gap of 3).
  - `nextRestock({start:4,end:9}, '2026-12-05')` → `'2027-04-01'`; `(…, '2026-02-10')` → `'2026-04-01'`; `(…, '2026-06-01')` → `null`; `({start:11,end:2}, '2026-12-05')` → `null`; `({start:11,end:2}, '2026-03-01')` → `'2026-11-01'`.
  - `buildConsumption` scenario (category Fisch; items Bachforelle 8/26 frozen `2026-06-10`, Bachforelle 7/13 frozen `2026-07-01`, Stör 11/26 frozen `2026-11-01`; removals: Bachforelle 1/26 (frozen `2026-04-20`, removed `2026-09-06`), Bachforelle 2/26 (`2026-05-02`, `2026-10-10`), Bachforelle 3/26 (`2026-08-30`, `2026-11-15`), Döbel (`2026-05-01`, `2026-10-01`)):
    - one category `Fisch`, groups ordered Bachforelle (has `lasts`), then Döbel, Stör alphabetically;
    - Bachforelle: `stock 2`, `perMonth` ≈ `3 / (90/30.4)` (toBeCloseTo 1.013, 2), forecast `lasts` with months ≈ 1.97, restock `until` with `date '2027-04-01'`, `season {start:4,end:8}`, `missing 2`;
    - Döbel: `stock 0`, forecast `empty`; Stör: forecast `no-removals`, restock `none`;
    - category: `stock 3`, `perMonth` ≈ `4 / (90/30.4)`.
  - `too little data`: only removal on `2026-11-20` → group forecast `{kind:'too-little-data', from:'2026-12-20'}`; with a 60-day-old log but only 1 removal of the group → `too-little-data` with `from: null`.
  - `deleted category`: removal with `category_id: null`, `category_name: 'Wild'` appears under a category named `Wild`; a removal whose `category_id` matches an existing category uses that category's current name.
  - `in season`: group frozen in months 11–2, today `2026-12-05` → restock `in-season`.
  - `season without enough data`: seasonal group with forecast `too-little-data` → restock `until` with `need: null, missing: null`.

- [ ] **Step 2: Run** `npx vitest run src/domain/consumption.test.ts` – Expected: FAIL.

- [ ] **Step 3: Implement** per the spec's „Berechnungen“: coverage = `min(180, daysBetween(firstRemovalDate, today))` over the whole household log; window = removals with `daysBetween(date, today) < 180`; `perMonth = count / (coverage / 30.4)` only when enough data, else `null`; `lasts.months = stock / perMonth`; season from frozen_at of current stock + removals; `need = perMonth × daysBetween(today, date) / 30.4`, `missing = max(0, ceil(need − stock))`. Group key `normalizeKey(groupName(name))`, display name = spelling of the most recent entry. Category key = category id if it exists, else `'name:' + normalizeKey(category_name)`. Categories sorted by name (`'de'`); category-level forecast uses the same rules with all removals of the category, restock is not computed for categories.

- [ ] **Step 4: Run** the test – Expected: PASS.

- [ ] **Step 5: Commit** `feat: compute consumption, forecasts and seasons`

### Task 4: Texts and bar chart

**Files:**
- Create: `src/domain/consumptionText.ts`, `src/domain/consumptionText.test.ts`, `src/components/BarChart.tsx`, `src/components/BarChart.test.tsx`

**Interfaces:**
- Consumes: types from Task 3; `formatDate`.
- Produces: `perMonthText(n: number): string`, `forecastText(f: Forecast): string`, `restockText(r: Restock, stock: number): string | null`, `seasonText(s: Season): string`, `MONTH_SHORT: string[]`, `MONTH_LONG: string[]`; `<BarChart months={MonthCount[]} label={string} />`.

- [ ] **Step 1: Write failing tests**
  - `perMonthText(2.5)` → `'Ø 2,5 pro Monat'`; `perMonthText(1.0133)` → `'Ø 1 pro Monat'`.
  - `forecastText`: `{lasts, 1.97}` → `'reicht noch ca. 2 Monate'`; `{lasts, 1.2}` → `'reicht noch ca. 1 Monat'`; `{lasts, 0.4}` → `'reicht noch unter einem Monat'`; `empty` → `'aufgebraucht'`; `no-removals` → `'noch keine Entnahmen'`; `too-little-data` with from `'2026-12-20'` → `'Noch zu wenig Daten – Prognose ab 20.12.2026'`, with `null` → `'Noch zu wenig Daten'`.
  - `seasonText({start:4,end:9})` → `'Apr–Sep'`.
  - `restockText`: `in-season {4,9}` → `'Saison läuft (Apr–Sep)'`; `until 2027-04-01, need 3.9, missing 2`, stock 2 → `'Bis April: Bedarf ca. 4, Bestand 2 – es fehlen ca. 2 · bisher eingefroren Apr–Aug'` (season {4,8}); missing 0 → `'Bis April: reicht · bisher eingefroren Apr–Aug'`; need null → `'Nachschub erwartet ab April · bisher eingefroren Apr–Aug'`; `none` → `null`.
  - BarChart: renders `role="img"` with aria-label `'<label>: Entnahmen der letzten 12 Monate'`, 12 bars, each with a `<title>` like `'Juni 2026: 3 Entnahmen'` (`'1 Entnahme'` singular), month letters below; all-zero data renders without NaN attributes.

- [ ] **Step 2: Run** – Expected: FAIL.
- [ ] **Step 3: Implement**; bars scale to the max count (min scale 1), colors via `var(--accent)` / `var(--muted)`.
- [ ] **Step 4: Run** – Expected: PASS.
- [ ] **Step 5: Commit** `feat: consumption texts and bar chart`

### Task 5: Verbrauch page, route and navigation

**Files:**
- Create: `src/pages/ConsumptionPage.tsx`, `src/pages/ConsumptionPage.test.tsx`
- Modify: `src/App.tsx` (route `verbrauch`), `src/components/Layout.tsx` (link `{ to: '/verbrauch', label: 'Verbrauch', icon: '◔' }` after Übersicht), `src/styles.css`, `README.md` (feature line)

**Interfaces:**
- Consumes: `repo.listItems()`, `repo.listRemovals()`, `repo.listCategories()`, `buildConsumption`, texts, `BarChart`, `RemovalsUnavailableError`, `LOAD_FAILED`.

- [ ] **Step 1: Write failing tests** (`renderApp('#/verbrauch', repo)` with `seededRepository` + seeded removals; freeze "today" the way other page tests do or use dates relative to `todayIso()`):
  - heading `Verbrauch`; nav link „Verbrauch“ present and goes to the page.
  - category select `Kategorie` with `Alle Kategorien` + names; choosing `Fisch` shows only Fisch; choice kept in `sessionStorage` key `fm.consumptionCategory`.
  - a group row shows name, `Bestand 2`, the per-month text, the forecast text, the restock text and a chart (`role img`).
  - order: group with `lasts` before groups without; `aufgebraucht` group visible; `noch keine Entnahmen` group visible.
  - empty log → `Noch keine Entnahmen protokolliert. Ab jetzt wird jede Entnahme gezählt.`
  - `listRemovals` rejecting with `RemovalsUnavailableError` → `Die Verbrauchsauswertung ist noch nicht eingerichtet.`; rejecting with another error → `LOAD_FAILED`.
  - Navigation at 360 px is not part of jsdom tests; covered by the manual check in Task 6.

- [ ] **Step 2: Run** `npx vitest run src/pages/ConsumptionPage.test.tsx` – Expected: FAIL.
- [ ] **Step 3: Implement** the page as the spec's „Seite Verbrauch“ describes (category cards with chart, group rows below, `Laden …` while loading); add CSS for `.consumption-*` using existing variables; make the bottom nav fit 6 entries at 360 px (smaller labels/gap if needed). Add the README line.
- [ ] **Step 4: Run** `npx vitest run` and `npm run build` – Expected: all PASS, build OK.
- [ ] **Step 5: Commit** `feat: Verbrauch page`

### Task 6: Browser check and migration guide

**Files:**
- Modify: `supabase/check-migration.sql` (append read-only part for 0003: `select count(*) from public.removals;` and a check that both triggers exist via `pg_trigger`)

- [ ] **Step 1:** `npm run build`, start `vite preview`, open the demo with Playwright at Pixel 7 and at 360 × 740: Verbrauch page shows charts and texts, bottom nav entries readable without overflow, withdraw an item + undo in the demo → log count unchanged. Screenshot for yourself (deviceScaleFactor 1).
- [ ] **Step 2:** Append the 0003 check to `check-migration.sql`.
- [ ] **Step 3: Commit** `chore: check queries for the removals migration`
- [ ] **Step 4:** Write the user's step-by-step guide (in German, in the chat): open Supabase SQL editor, paste `0003_removals.sql`, run, run the 0003 check part, then publish the app; note that the app works before and after.
