# Mengen als Zahlen – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the free-text quantity with weight (g) or volume (ml) plus count and unit, convert existing items and removals once, and base the consumption estimate on portions.

**Architecture:** Migration `0005` adds four nullable columns to `items` and `removals`, fills them with a temporary SQL parser (shared verbatim with a read-only preview script) and moves unreadable rest into `details`. The app reads and writes only the new columns (legacy text is shown as a fallback), a domain module formats quantities for screen and label, and the consumption domain counts portions and adds weight/volume figures.

**Tech Stack:** React 18 + TypeScript, Vite, Vitest + Testing Library, Supabase Postgres (tested with PGlite via `src/test/supabaseDb.ts`).

**Spec:** `docs/superpowers/specs/2026-12-06-quantity-fields-design.md`

## Global Constraints

- New columns: `weight_g integer`, `volume_ml integer`, `count integer`, `count_unit text`; all nullable; each number `> 0`; `count_unit in ('Portion','Stück','Glas','Dose')`; `count_unit` only with `count`; never both `weight_g` and `volume_ml`.
- `quantity` (text) stays in both tables; the new app never writes it.
- Units shown long: Portion/Portionen, Stück/Stück, Glas/Gläser, Dose/Dosen. Label short: `Port.`, `Stk.`, `Gl.`, `Dose`.
- From 1000 g / 1000 ml show `kg` / `l` with at most one decimal, German comma (`1,5 kg`). Parts joined with ` · `.
- Rest appended to details as `Details, Rest`, or `Rest` when details are empty.
- Migration: one transaction, `begin; … commit;`, fails on a second run without changes (like 0003/0004). Parser is `pg_temp.parse_quantity`, identical text in `supabase/preview-0005.sql`.
- German UI copy; no model identifiers in code or commits; commit footer as in earlier commits.
- `npm run build` (tsc + vite) and `npx vitest run` must pass after every task.

## Review Focus

1. A legacy entry the parser cannot read at all (`Zweige`, `1/5 Glas (Rest)`) keeps every character in `details`; nothing is silently dropped.
2. An item created with the old app after the migration (numbers null, `quantity` set) still shows its text in list, detail, take card and label.
3. Editing an item whose numbers are empty and saving without touching the quantity must not fail validation.
4. A removal logged after 0005 carries the four numbers (trigger), and undo (`restoreItem`) restores them.
5. Groups with mixed or missing counts: an entry without count counts as 1 portion, never as 0.

---

### Task 1: Migration 0005 with parser, preview and checks

**Files:**
- Create: `supabase/migrations/0005_quantity_numbers.sql`, `supabase/preview-0005.sql`, `supabase/quantity.test.ts`
- Modify: `src/test/supabaseDb.ts` (add `'0005'`), `supabase/check-migration.sql` (Teil 5), `supabase/households.test.ts` (part 4 sliced up to `-- TEIL 5`, new part-5 test), `README.md` (section „Mengen als Zahlen (einmalig)“ like the 0004 section; setup list mentions 0005)

**Interfaces:**
- Produces: DB columns above; trigger `log_item_removal()` also copies `weight_g, volume_ml, count, count_unit`.
- `pg_temp.parse_quantity(q text) returns table(weight_g int, volume_ml int, count int, count_unit text, rest text)`.

- [ ] **Step 1: Write the failing parser test** — `supabase/quantity.test.ts` loads the function text from the migration (between the markers `-- parser:begin` / `-- parser:end`), creates it in PGlite and checks `select * from pg_temp.parse_quantity($1)` against this table (null = `null`):

| input | weight_g | volume_ml | count | count_unit | rest |
|---|---|---|---|---|---|
| `350 g - kl. Glas` | 350 | | 1 | Glas | `kl.` |
| `350g - kl. Glas` | 350 | | 1 | Glas | `kl.` |
| `Glas 2 - 1 Portion` | | | 1 | Portion | `Glas 2` |
| `Glas 14-1 Portion` | | | 1 | Portion | `Glas 14` |
| `Gals 1 - 1 Portion` | | | 1 | Portion | `Glas 1` |
| `kl. Glas 1 - 1 VE` | | | 1 | Portion | `kl. Glas 1` |
| `kl.- Glas 4 - 1 VE` | | | 1 | Portion | `kl. Glas 4` |
| `Glas - 1 Portion` | | | 1 | Portion | `Glas` |
| `Glas -1 Portion` | | | 1 | Portion | `Glas` |
| `306 g - 1 Portion` | 306 | | 1 | Portion | |
| `231 g  - 1 Portion` | 231 | | 1 | Portion | |
| `500 g - 1 VE` | 500 | | 1 | Portion | |
| `480 g - 2 Portionen` | 480 | | 2 | Portion | |
| `380 g - 2 Stück` | 380 | | 2 | Stück | |
| `439 g - 3 Stücke` | 439 | | 3 | Stück | |
| `43 g - 1 Dose` | 43 | | 1 | Dose | |
| `80 g - 1 Glas` | 80 | | 1 | Glas | |
| `1 Glas` | | | 1 | Glas | |
| `Kleines Glas` | | | 1 | Glas | `Kleines` |
| `Schachtel - 1 VE` | | | 1 | Portion | `Schachtel` |
| `Geschn. 1 Dose` | | | 1 | Dose | `Geschn.` |
| `Zweige - 1 Dose` | | | 1 | Dose | `Zweige` |
| `100 g - Fisch kpl.` | 100 | | | | `Fisch kpl.` |
| `100 g - Angeln` | 100 | | | | `Angeln` |
| `962 g - 1 g. Fisch` | 962 | | | | `1 g. Fisch` |
| `450 g - div. Port.` | 450 | | | | `div. Port.` |
| `1/5 Glas (Rest)` | | | | | `1/5 Glas (Rest)` |
| `1,5 kg` | 1500 | | | | |
| `750 ml - 1 Glas` | | 750 | 1 | Glas | |
| `0,5 l` | | 500 | | | |
| `''` and `null` | | | | | |

  Also add every other distinct value from the user's list (all `N g - 1 Portion`, `N g - 1 VE`, `Glas N - 1 Portion`, `kl. Glas N - 1 VE` rows) as a loop asserting weight/count/unit/rest the same way.

- [ ] **Step 2: Run** `npx vitest run supabase/quantity.test.ts` → FAIL (migration missing).
- [ ] **Step 3: Write `0005_quantity_numbers.sql`**: `begin;` add columns with the checks to `items` and `removals`; `create or replace function public.log_item_removal()` copying the new columns too (as in 0004, plus `revoke execute`); parser between the markers implementing the rule order of the spec (fraction → jar number → weight `\d+(,\d+)?\s*(kg|g)` not followed by `.` or a letter → volume `ml|l` → number + unit word (`portion(en)?|port\.?|ve|stück(e)?|stk\.?|glas|gläser|dose(n)?`) → bare `glas` → rest; rest trimmed of `-`, spaces and empty); `update` items and removals from it (`details = case when rest is null then details when coalesce(details,'') = '' then rest else details || ', ' || rest end`); `commit;`.
- [ ] **Step 4: Write `preview-0005.sql`**: same parser text between the same markers, then `select quantity as alt, p.* from (select quantity from public.items union all select quantity from public.removals) q, pg_temp.parse_quantity(q.quantity) p group by …, count(*)` ordered by count. Test: marker sections of both files are identical; the preview changes no row.
- [ ] **Step 5: SQL tests in `supabase/quantity.test.ts`**: after 0005 an item `'306 g - 1 Portion'` with details `'Bio'` reads `weight_g 306, count 1, count_unit 'Portion'`, details `'Bio'`; `'Glas 2 - 1 Portion'` with details `null` gets details `'Glas 2'`; removals are converted the same way; deleting an item with numbers logs them; the checks reject `weight_g 0`, both weight and volume, `count_unit` without `count`, unit `'VE'`; a second run of 0005 fails.
- [ ] **Step 6:** Register `'0005'` in `src/test/supabaseDb.ts`; add Teil 5 to `check-migration.sql` (5a: count of items/removals with and without numbers; 5b: 10 newest items `name, weight_g, volume_ml, count, count_unit, details`) with its test; README section.
- [ ] **Step 7: Run** `npx vitest run supabase` → PASS; commit `feat: migration 0005 turns quantities into numbers`.

### Task 2: Types, formatting and display

**Files:**
- Create: `src/domain/quantity.ts`, `src/domain/quantity.test.ts`
- Modify: `src/domain/types.ts`, `src/components/ItemRow.tsx`, `src/components/TakeCard.tsx`, `src/pages/ItemDetailPage.tsx`, `src/printer/labelLayout.ts`, `src/data/memoryRepository.ts`, `src/data/demoRepository.ts`, `src/data/supabaseRepository.ts` (`listRemovals` select), their tests and fixtures

**Interfaces:**
- `export type CountUnit = 'Portion' | 'Stück' | 'Glas' | 'Dose'; export const COUNT_UNITS: CountUnit[]`
- `export type Quantity = { weight_g: number | null; volume_ml: number | null; count: number | null; count_unit: CountUnit | null }`
- `Item` and `Removal` gain the `Quantity` fields (`Removal`'s optional like `details`); `ItemInput` follows `Item`; `quantity` stays on both, read-only for the app.
- `formatQuantity(q: Quantity & { quantity?: string | null }, style: 'long' | 'short'): string | null`

- [ ] **Step 1: Tests** for `formatQuantity`: `{306 g, 1 Portion}` long `306 g · 1 Portion`, short `306 g · 1 Port.`; `{2 Glas}` long `2 Gläser`, short `2 Gl.`; `{1500 g}` → `1,5 kg`; `{1000 ml}` → `1 l`; `{750 ml, 2 Stück}` short `750 ml · 2 Stk.`; `{3 Dose}` long `3 Dosen`; all null with `quantity: '350 g - kl. Glas'` → that text (both styles); all null → `null`.
- [ ] **Step 2:** Implement; display sites use `formatQuantity(item, 'long')`, `labelLines` uses `'short'`; memory repo logs and restores the four fields on removal; demo items get numbers instead of text; supabase `listRemovals` selects the four fields.
- [ ] **Step 3: Tests:** existing ItemRow/detail/label tests switched to numbers; one test each for the legacy-text fallback (Review Focus 2); memory repo: remove + restore keeps the numbers (Review Focus 4).
- [ ] **Step 4:** `npx vitest run && npm run build` → PASS; commit `feat: quantities as numbers in types, display and label`.

### Task 3: Form with weight/volume choice and preselection

**Files:**
- Modify: `src/pages/ItemFormPage.tsx`, `src/pages/ItemFormPage.test.tsx`, `src/data/repository.ts`, `src/data/memoryRepository.ts`, `src/data/supabaseRepository.ts`, their tests, `src/styles.css` if needed

**Interfaces:**
- `export type Measure = 'weight' | 'volume'`
- `export type QuantityDefault = { name: string; measure: Measure | null; count_unit: CountUnit | null }`
- Repository: `listQuantityDefaults(): Promise<QuantityDefault[]>` – per name (compared with `normalizeKey`), from items and removals, the measure of the newest entry (by `frozen_at`, removals by `removed_at`) that has weight or volume, and the unit of the newest entry with a count. Supabase reads `name, weight_g, volume_ml, count_unit, frozen_at` from items and `…, removed_at` from removals (paged like `columnValues`, removals errors tolerated like there).

- [ ] **Step 1: Tests** (`ItemFormPage.test.tsx`):
  - fields `Menge` (number input), radios `Gewicht (g)` / `Volumen (ml)` (default Gewicht), `Anzahl` (number input), `Einheit` (select, default Portion);
  - saving `306`, Gewicht, `1`, Portion stores `weight_g 306, volume_ml null, count 1, count_unit 'Portion'`; with Volumen stores `volume_ml`;
  - `12,5` or `0` in Menge or Anzahl shows `Bitte ganze Zahl angeben` and does not save; empty fields save `null` (Review Focus 3); Einheit without Anzahl saves `count_unit null`;
  - an earlier entry `Fischfond` with `volume_ml 500, count 1, count_unit 'Glas'` (also as removal only): typing `fischfond` selects Volumen and Glas; choosing Gewicht afterwards and editing another field keeps Gewicht; an unknown name keeps the current choice;
  - editing an item with `volume_ml` shows Volumen and its numbers.
- [ ] **Step 2:** Implement (replace the `Menge` text input; preselect on name change only; values parsed with `/^\d+$/` and `> 0`).
- [ ] **Step 3: Repository tests** for `listQuantityDefaults` (memory: newest wins, removals included, name case-insensitive; supabase: fake client with items and removals, missing removals table tolerated).
- [ ] **Step 4:** `npx vitest run && npm run build` → PASS; commit `feat: quantity fields with weight/volume choice in the freeze form`.

### Task 4: Consumption in portions plus weight and volume

**Files:**
- Modify: `src/domain/consumption.ts`, `src/domain/consumption.test.ts`, `src/domain/consumptionText.ts`, `src/domain/consumptionText.test.ts`, `src/pages/ConsumptionPage.tsx`, its test

**Interfaces:**
- `GroupConsumption` and `CategoryConsumption`: `stock`, `perMonth`, `months[].count`, forecast and restock now in portions (entry weight = `count ?? 1`). New on groups: `unit: CountUnit` (most frequent unit among entries with a count, ties → Portion, none → Portion) and `weight: Amount | null`, `volume: Amount | null` with `type Amount = { stock: number; perMonth: number | null }` (stock = sum over stock entries with that measure; perMonth from removals with that measure in the same window and coverage as the portion rate, `null` when none).
- Text: `unitText(n, unit)` plural forms; `perMonthText(perMonth, unit?)` → `Ø 2 Gläser pro Monat` (categories: `Portionen`); `amountText('Gewicht' | 'Volumen', amount)` → `Gewicht: Bestand 1,8 kg · Ø 650 g pro Monat` (without rate: only Bestand).

- [ ] **Step 1: Tests:** stock of entries `2 Stück` + no count = 3; rate counts removal counts; forecast `lasts` from portions; restock need in portions; `unit` Glas for a group of jars; weight line from items/removals with weight; group without any weight → `weight null` and no line on the page (Review Focus 5); bars sum counts.
- [ ] **Step 2:** Implement; page shows `Bestand 3 Portionen`/`Gläser`… and the weight/volume line under the figures of a group.
- [ ] **Step 3:** `npx vitest run && npm run build` → PASS; commit `feat: consumption in portions with weight and volume`.

### Task 5: Final check and README

- [ ] README: form section describes the new fields and the preselection; consumption section says portions and weight/volume line.
- [ ] Browser probe at 360 px: form (radios, number inputs), list, consumption page with demo data; screenshot for the user.
- [ ] Commit `docs: quantities as numbers`.
