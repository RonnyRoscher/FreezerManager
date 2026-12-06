// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { createDb, addUser, asUser, applyMigration } from '../src/test/supabaseDb';

type Db = Awaited<ReturnType<typeof createDb>>;
type Parsed = { weight_g: number | null; volume_ml: number | null; count: number | null; count_unit: string | null; rest: string | null };

const read = (file: string) => readFileSync(join(process.cwd(), 'supabase', file), 'utf8');
const parserOf = (sql: string) => sql.slice(sql.indexOf('-- parser:begin'), sql.indexOf('-- parser:end'));
const MIGRATION = 'migrations/0005_quantity_numbers.sql';

const p = (weight_g: number | null, volume_ml: number | null, count: number | null, count_unit: string | null, rest: string | null): Parsed => ({
  weight_g, volume_ml, count, count_unit, rest,
});

/** Every quantity of the household's real data (and a few made-up ones) with what it becomes. */
const CASES: [string | null, Parsed][] = [
  ['350 g - kl. Glas', p(350, null, 1, 'Glas', 'kl.')],
  ['350g - kl. Glas', p(350, null, 1, 'Glas', 'kl.')],
  ['Glas 2 - 1 Portion', p(null, null, 1, 'Portion', 'Glas 2')],
  ['Glas 14-1 Portion', p(null, null, 1, 'Portion', 'Glas 14')],
  ['Gals 1 - 1 Portion', p(null, null, 1, 'Portion', 'Glas 1')],
  ['kl. Glas 1 - 1 VE', p(null, null, 1, 'Portion', 'kl. Glas 1')],
  ['kl.- Glas 4 - 1 VE', p(null, null, 1, 'Portion', 'kl. Glas 4')],
  ['Glas - 1 Portion', p(null, null, 1, 'Portion', 'Glas')],
  ['Glas -1 Portion', p(null, null, 1, 'Portion', 'Glas')],
  ['306 g - 1 Portion', p(306, null, 1, 'Portion', null)],
  ['231 g  - 1 Portion', p(231, null, 1, 'Portion', null)],
  ['500 g - 1 VE', p(500, null, 1, 'Portion', null)],
  ['480 g - 2 Portionen', p(480, null, 2, 'Portion', null)],
  ['380 g - 2 Stück', p(380, null, 2, 'Stück', null)],
  ['439 g - 3 Stücke', p(439, null, 3, 'Stück', null)],
  ['43 g - 1 Dose', p(43, null, 1, 'Dose', null)],
  ['80 g - 1 Glas', p(80, null, 1, 'Glas', null)],
  ['1 Glas', p(null, null, 1, 'Glas', null)],
  ['Kleines Glas', p(null, null, 1, 'Glas', 'Kleines')],
  ['Schachtel - 1 VE', p(null, null, 1, 'Portion', 'Schachtel')],
  ['Geschn. 1 Dose', p(null, null, 1, 'Dose', 'Geschn.')],
  ['Zweige - 1 Dose', p(null, null, 1, 'Dose', 'Zweige')],
  ['100 g - Fisch kpl.', p(100, null, null, null, 'Fisch kpl.')],
  ['100 g - Angeln', p(100, null, null, null, 'Angeln')],
  ['962 g - 1 g. Fisch', p(962, null, null, null, '1 g. Fisch')],
  ['450 g - div. Port.', p(450, null, null, null, 'div. Port.')],
  ['532 g - div. Port.', p(532, null, null, null, 'div. Port.')],
  ['1/5 Glas (Rest)', p(null, null, null, null, '1/5 Glas (Rest)')],
  ['1,5 kg', p(1500, null, null, null, null)],
  ['750 ml - 1 Glas', p(null, 750, 1, 'Glas', null)],
  ['0,5 l', p(null, 500, null, null, null)],
  ['2 Port.', p(null, null, 2, 'Portion', null)],
  ['3 Stk.', p(null, null, 3, 'Stück', null)],
  ['', p(null, null, null, null, null)],
  [null, p(null, null, null, null, null)],
];

const WEIGHT_PORTION = [306, 25, 312, 15, 356, 309, 305, 6, 505, 30, 273, 436, 500, 116, 302, 352, 431, 371, 65, 231, 232, 150, 27, 160,
  108, 434, 97, 445, 130, 290, 319, 331, 5, 426, 31, 351, 13, 444, 168, 173, 390, 339, 85];
const WEIGHT_VE = [500, 9, 192, 15, 173, 182, 1000, 193, 11, 174];
const JARS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 14, 15];
const SMALL_JARS = [1, 2, 3, 5];
const COUNTS: [string, number, string][] = [['430 g - 3 Stück', 430, 'Stück'], ['236 g - 3 Stück', 236, 'Stück'], ['264 g - 3 Stück', 264, 'Stück'],
  ['758 g - 2 Stück', 758, 'Stück'], ['440 g - 2 Stück', 440, 'Stück'], ['409 g - 1 Stück', 409, 'Stück'], ['31 g - 1 Dose', 31, 'Dose'],
  ['39 g - 1 Dose', 39, 'Dose'], ['50 g - 1 Glas', 50, 'Glas']];
const ALL: [string, Parsed][] = [
  ...(CASES.filter(([q]) => q !== null) as [string, Parsed][]),
  ...WEIGHT_PORTION.map((g): [string, Parsed] => [`${g} g - 1 Portion`, p(g, null, 1, 'Portion', null)]),
  ...WEIGHT_VE.map((g): [string, Parsed] => [`${g} g - 1 VE`, p(g, null, 1, 'Portion', null)]),
  ...JARS.map((n): [string, Parsed] => [`Glas ${n} - 1 Portion`, p(null, null, 1, 'Portion', `Glas ${n}`)]),
  ...SMALL_JARS.map((n): [string, Parsed] => [`kl. Glas ${n} - 1 VE`, p(null, null, 1, 'Portion', `kl. Glas ${n}`)]),
  ...COUNTS.map(([q, g, unit]): [string, Parsed] => [q, p(g, null, Number(q.match(/(\d+) \D+$/)![1]), unit, null)]),
];

describe('parse_quantity', () => {
  let db: Db;
  beforeAll(async () => {
    db = await createDb({ migrations: ['0001', '0002', '0003', '0004'] });
    await db.exec(parserOf(read(MIGRATION)));
  });
  const parse = async (q: string | null) =>
    (await db.query<Parsed>('select * from pg_temp.parse_quantity($1)', [q])).rows[0];

  it.each(CASES)('%s', async (q, expected) => {
    expect(await parse(q)).toEqual(expected);
  });

  it('reads every quantity of the real data', async () => {
    for (const [q, expected] of ALL) expect(await parse(q), q).toEqual(expected);
  });

  it('the preview uses the same parser as the migration', () => {
    expect(parserOf(read('preview-0005.sql'))).toBe(parserOf(read(MIGRATION)));
    expect(parserOf(read(MIGRATION))).toContain('create or replace function pg_temp.parse_quantity');
  });
});

/** A household with one category and compartment; items inserted as text, as the old app did. */
async function legacyDb() {
  const db = await createDb({ migrations: ['0001', '0002', '0003', '0004'] });
  const user = await addUser(db, 'member@example.com');
  const household = (await db.query<{ id: string }>("insert into households (name) values ('H') returning id")).rows[0].id;
  await db.query('update profiles set household_id = $1 where user_id = $2', [household, user]);
  const { category, compartment } = await asUser(db, user, async (tx) => {
    const f = (await tx.query<{ id: string }>("insert into freezers (name) values ('Keller') returning id")).rows[0].id;
    const c = (await tx.query<{ id: string }>("insert into compartments (freezer_id, name) values ($1, 'Fach') returning id", [f])).rows[0].id;
    const k = (await tx.query<{ id: string }>("insert into categories (name, max_months) values ('Fisch', 4) returning id")).rows[0].id;
    return { category: k, compartment: c };
  });
  let n = 0;
  const insert = (name: string, quantity: string | null, details: string | null) =>
    asUser(db, user, (tx) =>
      tx.query<{ id: string }>(
        `insert into items (short_code, name, details, quantity, category_id, compartment_id, frozen_at)
         values ($1, $2, $3, $4, $5, $6, '2026-06-10') returning id`,
        [`T${String(++n).padStart(3, '0')}`, name, details, quantity, category, compartment],
      ),
    ).then((r) => r.rows[0].id);
  return { db, user, insert };
}

describe('0005 quantity numbers', () => {
  it('converts items and keeps the rest in the details', async () => {
    const { db, insert } = await legacyDb();
    const a = await insert('Forelle', '306 g - 1 Portion', 'Bio');
    const b = await insert('Gelee', 'Glas 2 - 1 Portion', null);
    const c = await insert('Rogen', '100 g - Angeln', 'frisch');
    const d = await insert('Ohne', null, null);
    await applyMigration(db, '0005');
    const row = async (id: string) =>
      (await db.query('select weight_g, volume_ml, count, count_unit, details, quantity from items where id = $1', [id])).rows[0];
    expect(await row(a)).toEqual({ weight_g: 306, volume_ml: null, count: 1, count_unit: 'Portion', details: 'Bio', quantity: '306 g - 1 Portion' });
    expect(await row(b)).toMatchObject({ count: 1, count_unit: 'Portion', details: 'Glas 2' });
    expect(await row(c)).toMatchObject({ weight_g: 100, count: null, details: 'frisch, Angeln' });
    expect(await row(d)).toMatchObject({ weight_g: null, count: null, details: null });
  });

  it('converts the removals log the same way', async () => {
    const { db, user, insert } = await legacyDb();
    const id = await insert('Forelle', '380 g - 2 Stück', null);
    await asUser(db, user, (tx) => tx.query('delete from items where id = $1', [id]));
    await applyMigration(db, '0005');
    expect((await db.query('select weight_g, count, count_unit, details from removals')).rows).toEqual([
      { weight_g: 380, count: 2, count_unit: 'Stück', details: null },
    ]);
  });

  it('logs the numbers of items withdrawn afterwards', async () => {
    const { db, user, insert } = await legacyDb();
    await applyMigration(db, '0005');
    const id = await insert('Fond', null, null);
    await asUser(db, user, async (tx) => {
      await tx.query("update items set volume_ml = 500, count = 1, count_unit = 'Glas' where id = $1", [id]);
      await tx.query('delete from items where id = $1', [id]);
    });
    expect((await db.query('select volume_ml, count, count_unit from removals')).rows).toEqual([
      { volume_ml: 500, count: 1, count_unit: 'Glas' },
    ]);
  });

  it('rejects impossible quantities', async () => {
    const { db, user, insert } = await legacyDb();
    await applyMigration(db, '0005');
    const id = await insert('X', null, null);
    for (const set of ['weight_g = 0', 'weight_g = 5, volume_ml = 5', "count_unit = 'Portion'", "count = 1, count_unit = 'VE'", 'count = -1']) {
      await expect(asUser(db, user, (tx) => tx.query(`update items set ${set} where id = $1`, [id])), set).rejects.toThrow();
    }
  });

  it('runs only once', async () => {
    const { db } = await legacyDb();
    await applyMigration(db, '0005');
    await expect(applyMigration(db, '0005')).rejects.toThrow();
  });

  it('the preview lists the conversion and changes nothing', async () => {
    const { db, insert } = await legacyDb();
    await insert('Forelle', '306 g - 1 Portion', null);
    await insert('Forelle', '306 g - 1 Portion', null);
    const results = await db.exec(read('preview-0005.sql'));
    const rows = results[results.length - 1].rows;
    expect(rows).toEqual([
      { alt: '306 g - 1 Portion', gramm: 306, ml: null, anzahl: 1, einheit: 'Portion', zu_details: null, eintraege: 2 },
    ]);
    expect((await db.query("select count(*)::int as n from items where quantity = '306 g - 1 Portion'")).rows[0]).toEqual({ n: 2 });
  });
});
