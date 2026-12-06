// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createDb, addUser, asUser, applyMigration } from '../src/test/supabaseDb';

type Db = Awaited<ReturnType<typeof createDb>>;

const ITEM_ID = '00000000-0000-4000-8000-000000000001';

/** A household with a member, freezer, compartment, category "Fisch" and one trout. */
async function removalsDb() {
  const db = await createDb();
  const user = await addUser(db, 'member@example.com');
  const household = (await db.query<{ id: string }>("insert into households (name) values ('Unser Haushalt') returning id"))
    .rows[0].id;
  await db.query('update profiles set household_id = $1 where user_id = $2', [household, user]);
  const { category, compartment } = await asUser(db, user, async (tx) => {
    const f = (await tx.query<{ id: string }>("insert into freezers (name) values ('Keller') returning id")).rows[0].id;
    const c = (await tx.query<{ id: string }>("insert into compartments (freezer_id, name) values ($1, 'Fach') returning id", [f]))
      .rows[0].id;
    const k = (await tx.query<{ id: string }>("insert into categories (name, max_months) values ('Fisch', 4) returning id"))
      .rows[0].id;
    return { category: k, compartment: c };
  });
  const insertItem = (tx: Pick<Db, 'query'>, id = ITEM_ID, code = 'K7F3', name = 'Bachforelle 8/26') =>
    tx.query(
      `insert into items (id, short_code, name, quantity, category_id, compartment_id, frozen_at)
       values ($1, $2, $3, '2 Stück', $4, $5, '2026-06-10')`,
      [id, code, name, category, compartment],
    );
  await asUser(db, user, (tx) => insertItem(tx));
  const removals = async (uid: string | null = user) =>
    asUser(db, uid, async (tx) => (await tx.query<Record<string, unknown>>('select * from removals')).rows);
  const takeItem = (id = ITEM_ID) => asUser(db, user, (tx) => tx.query('delete from items where id = $1', [id]));
  return { db, user, household, category, compartment, insertItem, removals, takeItem };
}

describe('0003 removals log', () => {
  it('deleting an item logs one removal with its values', async () => {
    const { household, category, removals, takeItem } = await removalsDb();
    await takeItem();
    const rows = await removals();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      household_id: household,
      item_id: ITEM_ID,
      name: 'Bachforelle 8/26',
      category_id: category,
      category_name: 'Fisch',
      quantity: '2 Stück',
    });
    expect(String(rows[0].frozen_at instanceof Date ? (rows[0].frozen_at as Date).toISOString() : rows[0].frozen_at)).toMatch(
      /^2026-06-10/,
    );
    expect(rows[0].removed_at).not.toBeNull();
  });

  it('re-inserting the same item removes its log row', async () => {
    const { db, user, insertItem, removals, takeItem } = await removalsDb();
    await takeItem();
    await asUser(db, user, (tx) => insertItem(tx));
    expect(await removals()).toHaveLength(0);
  });

  it('a new item does not touch the log', async () => {
    const { db, user, insertItem, removals, takeItem } = await removalsDb();
    await takeItem();
    await asUser(db, user, (tx) => insertItem(tx, '00000000-0000-4000-8000-000000000002', 'M2QX', 'Stör 11/26'));
    expect(await removals()).toHaveLength(1);
  });

  it('another household does not see the removals', async () => {
    const { db, removals, takeItem } = await removalsDb();
    await takeItem();
    const other = await addUser(db, 'other@example.com');
    const h2 = (await db.query<{ id: string }>("insert into households (name) values ('Andere') returning id")).rows[0].id;
    await db.query('update profiles set household_id = $1 where user_id = $2', [h2, other]);
    expect(await removals(other)).toHaveLength(0);
    expect(await removals(null)).toHaveLength(0);
  });

  it('an item with the same id in another household does not clear the log', async () => {
    const { db, removals, takeItem } = await removalsDb();
    await takeItem();
    const other = await addUser(db, 'other@example.com');
    const h2 = (await db.query<{ id: string }>("insert into households (name) values ('Andere') returning id")).rows[0].id;
    await db.query('update profiles set household_id = $1 where user_id = $2', [h2, other]);
    await asUser(db, other, async (tx) => {
      const f = (await tx.query<{ id: string }>("insert into freezers (name) values ('B') returning id")).rows[0].id;
      const c = (await tx.query<{ id: string }>("insert into compartments (freezer_id, name) values ($1, 'B') returning id", [f])).rows[0].id;
      const k = (await tx.query<{ id: string }>("insert into categories (name, max_months) values ('Fisch', 4) returning id")).rows[0].id;
      await tx.query(
        "insert into items (id, short_code, name, category_id, compartment_id, frozen_at) values ($1, 'X9X9', 'Kopie', $2, $3, '2026-01-01')",
        [ITEM_ID, k, c],
      );
    });
    expect(await removals()).toHaveLength(1);
  });

  it('clients cannot write the log', async () => {
    const { db, user, household, removals, takeItem } = await removalsDb();
    await takeItem();
    const attempts = [
      `insert into removals (household_id, item_id, name, category_name, frozen_at)
       values ('${household}', gen_random_uuid(), 'Fake', 'Fisch', '2026-01-01')`,
      "update removals set name = 'Fake'",
      'delete from removals',
    ];
    for (const sql of attempts) {
      await asUser(db, user, (tx) => tx.query(sql)).catch(() => undefined);
    }
    const all = (await db.query<{ name: string }>('select name from removals')).rows;
    expect(all).toEqual([{ name: 'Bachforelle 8/26' }]);
    expect(await removals()).toHaveLength(1);
  });

  it('deleting a category keeps the removal with its name', async () => {
    const { db, category, takeItem } = await removalsDb();
    await takeItem();
    await db.query('delete from categories where id = $1', [category]);
    const rows = (await db.query('select category_id, category_name from removals')).rows;
    expect(rows).toEqual([{ category_id: null, category_name: 'Fisch' }]);
  });

  it('deleting a household deletes its removals', async () => {
    const { db, household, takeItem } = await removalsDb();
    await takeItem();
    await db.query('delete from compartments where household_id = $1', [household]);
    await db.query('delete from freezers where household_id = $1', [household]);
    await db.query('delete from categories where household_id = $1', [household]);
    await db.query('update profiles set household_id = null');
    await db.query('delete from households where id = $1', [household]);
    expect((await db.query('select * from removals')).rows).toHaveLength(0);
  });
});

describe('0004 details in the removals log', () => {
  it('deleting an item logs its details', async () => {
    const { db, user, removals, takeItem } = await removalsDb();
    await asUser(db, user, (tx) => tx.query("update items set details = 'aus dem Garten' where id = $1", [ITEM_ID]));
    await takeItem();
    expect((await removals())[0]).toMatchObject({ details: 'aus dem Garten' });
  });

  it('an item without details logs null', async () => {
    const { removals, takeItem } = await removalsDb();
    await takeItem();
    expect((await removals())[0]).toMatchObject({ details: null });
  });

  it('keeps earlier removals, without details', async () => {
    const db = await createDb({ migrations: ['0001', '0002', '0003'] });
    const household = (await db.query<{ id: string }>("insert into households (name) values ('H') returning id")).rows[0].id;
    await db.query(
      `insert into removals (household_id, item_id, name, category_name, frozen_at)
       values ($1, gen_random_uuid(), 'Erbsen', 'Gemüse', '2026-01-01')`,
      [household],
    );
    await applyMigration(db, '0004');
    expect((await db.query('select name, details from removals')).rows).toEqual([{ name: 'Erbsen', details: null }]);
  });
});
