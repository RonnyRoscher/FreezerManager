import { buildConsumption, findSeason, monthSeries, nextRestock } from './consumption';
import { makeItem } from '../test/fixtures';
import type { Category, Removal } from './types';
import type { Quantity } from './quantity';

const today = '2026-12-05';
const fish: Category = { id: 'cat-fish', name: 'Fisch', max_months: 4 };

let n = 0;
function removal(name: string, frozen_at: string, removedOn: string, category: Category | null = fish, category_name = 'Fisch'): Removal {
  n += 1;
  return {
    id: `r${n}`, item_id: `i${n}`, name, category_id: category?.id ?? null, category_name,
    quantity: null, frozen_at, removed_at: `${removedOn}T10:00:00Z`,
  };
}
const stock = (name: string, frozen_at: string, category = fish) => makeItem({ name, frozen_at, category });

describe('monthSeries', () => {
  test('counts the last 12 months including the current one', () => {
    const series = monthSeries(['2026-12-01', '2026-11-30T10:10:00Z', '2026-01-05', '2025-12-31'], today);
    expect(series).toHaveLength(12);
    expect(series[0]).toEqual({ month: '2026-01', count: 1 });
    expect(series.find((m) => m.month === '2026-11')?.count).toBe(1);
    expect(series[11]).toEqual({ month: '2026-12', count: 1 });
    expect(series.reduce((sum, m) => sum + m.count, 0)).toBe(3);
  });
});

describe('findSeason', () => {
  const dates = (...months: number[]) => months.map((m) => `2026-${String(m).padStart(2, '0')}-15`);
  test('finds the months between the largest gap', () => {
    expect(findSeason(['2026-04-10', '2026-06-01', '2026-09-20'])).toEqual({ start: 4, end: 9 });
  });
  test('works over the turn of the year', () => {
    expect(findSeason(['2025-11-03', '2026-01-15', '2026-02-01'])).toEqual({ start: 11, end: 2 });
  });
  test('needs a gap of at least 4 months and 3 dates', () => {
    expect(findSeason(dates(1, 3, 5, 7, 9, 11))).toBeNull();
    expect(findSeason(dates(4, 6))).toBeNull();
    expect(findSeason(dates(1, 2, 3, 4, 5, 6, 7, 8))).toEqual({ start: 1, end: 8 });
    expect(findSeason(dates(1, 2, 3, 4, 5, 6, 7, 8, 9))).toBeNull();
  });
});

describe('nextRestock', () => {
  test('returns the first day of the next season start, or null inside the season', () => {
    expect(nextRestock({ start: 4, end: 9 }, '2026-12-05')).toBe('2027-04-01');
    expect(nextRestock({ start: 4, end: 9 }, '2026-02-10')).toBe('2026-04-01');
    expect(nextRestock({ start: 4, end: 9 }, '2026-06-01')).toBeNull();
    expect(nextRestock({ start: 11, end: 2 }, '2026-12-05')).toBeNull();
    expect(nextRestock({ start: 11, end: 2 }, '2026-03-01')).toBe('2026-11-01');
  });
});

describe('buildConsumption', () => {
  const items = [stock('Bachforelle 8/26', '2026-06-10'), stock('Bachforelle 7/13', '2026-07-01'), stock('Stör 11/26', '2026-11-01')];
  const removals = [
    removal('Bachforelle 1/26', '2026-04-20', '2026-09-06'),
    removal('Bachforelle 2/26', '2026-05-02', '2026-10-10'),
    removal('Bachforelle 3/26', '2026-08-30', '2026-11-15'),
    removal('Döbel', '2026-05-01', '2026-10-01'),
  ];
  const months = 90 / 30.4;

  test('per group: stock, rate, forecast and restock until the next season', () => {
    const [category] = buildConsumption(items, removals, [fish], today);
    expect(category.name).toBe('Fisch');
    expect(category.groups.map((g) => g.name)).toEqual(['Bachforelle', 'Döbel', 'Stör']);
    const [trout, chub, sturgeon] = category.groups;
    expect(trout.stock).toBe(2);
    expect(trout.perMonth).toBeCloseTo(3 / months, 5);
    expect(trout.forecast.kind).toBe('lasts');
    if (trout.forecast.kind === 'lasts') expect(trout.forecast.months).toBeCloseTo(2 / (3 / months), 5);
    expect(trout.restock).toMatchObject({ kind: 'until', date: '2027-04-01', season: { start: 4, end: 8 }, missing: 2 });
    if (trout.restock.kind === 'until') expect(trout.restock.need).toBeCloseTo(((3 / months) * 117) / 30.4, 5);
    expect(trout.months).toHaveLength(12);
    expect(trout.months.find((m) => m.month === '2026-10')?.count).toBe(1);
    expect(chub.stock).toBe(0);
    expect(chub.forecast).toEqual({ kind: 'empty' });
    expect(sturgeon.forecast).toEqual({ kind: 'no-removals' });
    expect(sturgeon.restock).toEqual({ kind: 'none' });
  });

  test('per category: sums of its groups', () => {
    const [category] = buildConsumption(items, removals, [fish], today);
    expect(category.stock).toBe(3);
    expect(category.perMonth).toBeCloseTo(4 / months, 5);
    expect(category.forecast.kind).toBe('lasts');
  });

  test('too little data: a young log says from when, a rare group just says so', () => {
    const young = buildConsumption(items, [removal('Bachforelle 1/26', '2026-04-20', '2026-11-20')], [fish], today);
    expect(young[0].groups[0].forecast).toEqual({ kind: 'too-little-data', from: '2026-12-20' });
    expect(young[0].groups[0].perMonth).toBeNull();
    const rare = buildConsumption(
      items,
      [removal('Bachforelle 1/26', '2026-04-20', '2026-10-01'), removal('Döbel', '2026-05-01', '2026-11-01')],
      [fish],
      today,
    );
    expect(rare[0].groups.find((g) => g.name === 'Bachforelle')?.forecast).toEqual({ kind: 'too-little-data', from: null });
  });

  test('a seasonal group without enough data still names the expected restock', () => {
    const [category] = buildConsumption(items, [removal('Bachforelle 1/26', '2026-04-20', '2026-11-20')], [fish], today);
    expect(category.groups[0].restock).toEqual({
      kind: 'until', date: '2027-04-01', season: { start: 4, end: 7 }, need: null, missing: null,
    });
  });

  test('inside the season there is no restock date', () => {
    const winter = [stock('Quappe', '2025-11-10'), stock('Quappe', '2026-01-10'), stock('Quappe', '2026-02-10')];
    const [category] = buildConsumption(winter, [], [fish], today);
    expect(category.groups[0].restock).toEqual({ kind: 'in-season', season: { start: 11, end: 2 } });
  });

  test('removals of a deleted category appear under their stored name, others under the current name', () => {
    const renamed: Category = { ...fish, name: 'Fische' };
    const result = buildConsumption(
      [],
      [removal('Reh', '2026-01-01', '2026-10-01', null, 'Wild'), removal('Döbel', '2026-05-01', '2026-10-01')],
      [renamed],
      today,
    );
    expect(result.map((c) => c.name)).toEqual(['Fische', 'Wild']);
  });
});

describe('portions, unit, weight and volume', () => {
  const at = (r: Removal, q: Partial<Quantity>): Removal => ({ ...r, ...q });
  const item = (name: string, q: Partial<Quantity>) => makeItem({ name, frozen_at: '2026-06-10', category: fish, ...q });
  const months = 90 / 30.4;

  test('entries count with their count, without one as 1', () => {
    const [category] = buildConsumption(
      [item('Forelle', { count: 2, count_unit: 'Stück' }), item('Forelle', {})],
      [
        at(removal('Forelle', '2026-04-20', '2026-09-06'), { count: 3, count_unit: 'Stück' }),
        at(removal('Forelle', '2026-04-20', '2026-10-10'), {}),
      ],
      [fish],
      today,
    );
    const [trout] = category.groups;
    expect(trout.stock).toBe(3);
    expect(trout.perMonth).toBeCloseTo(4 / months, 5);
    if (trout.forecast.kind !== 'lasts') throw new Error('expected a forecast');
    expect(trout.forecast.months).toBeCloseTo(3 / (4 / months), 5);
    expect(trout.months.find((m) => m.month === '2026-09')?.count).toBe(3);
    expect(category.stock).toBe(3);
    expect(category.months.reduce((s, m) => s + m.count, 0)).toBe(4);
  });

  test('the restock need is in portions', () => {
    const [category] = buildConsumption(
      [item('Bachforelle', { count: 2 }), makeItem({ name: 'Bachforelle', frozen_at: '2026-07-01', category: fish })],
      [
        at(removal('Bachforelle', '2026-04-20', '2026-09-06'), { count: 2 }),
        at(removal('Bachforelle', '2026-05-02', '2026-10-10'), { count: 2 }),
        at(removal('Bachforelle', '2026-08-30', '2026-11-15'), { count: 2 }),
      ],
      [fish],
      today,
    );
    const [trout] = category.groups;
    if (trout.restock.kind !== 'until') throw new Error('expected a restock');
    expect(trout.restock.need).toBeCloseTo(((6 / months) * 117) / 30.4, 5);
    expect(trout.restock.missing).toBe(Math.ceil(trout.restock.need! - 3));
  });

  test('the unit is the most frequent one, Portion without counts or on a tie', () => {
    const unitOf = (entries: Partial<Quantity>[]) =>
      buildConsumption(entries.map((q) => item('Gelee', q)), [], [fish], today)[0].groups[0].unit;
    expect(unitOf([{ count: 1, count_unit: 'Glas' }, { count: 2, count_unit: 'Glas' }, { count: 1, count_unit: 'Dose' }])).toBe('Glas');
    expect(unitOf([{}, {}])).toBe('Portion');
    expect(unitOf([{ count: 1, count_unit: 'Glas' }, { count: 1, count_unit: 'Dose' }])).toBe('Portion');
  });

  test('weight: stock from items, rate from removals with weight', () => {
    const [category] = buildConsumption(
      [item('Forelle', { weight_g: 300 }), item('Forelle', { weight_g: 500 }), item('Forelle', {})],
      [
        at(removal('Forelle', '2026-04-20', '2026-09-06'), { weight_g: 400 }),
        at(removal('Forelle', '2026-04-20', '2026-10-10'), { weight_g: 200 }),
        removal('Forelle', '2026-04-20', '2026-11-10'),
      ],
      [fish],
      today,
    );
    const [trout] = category.groups;
    expect(trout.weight?.stock).toBe(800);
    expect(trout.weight?.perMonth).toBeCloseTo(600 / months, 5);
    expect(trout.volume).toBeNull();
  });

  test('volume without enough removals has no rate; no weight at all gives null', () => {
    const [category] = buildConsumption(
      [item('Fond', { volume_ml: 750 })],
      [at(removal('Fond', '2026-04-20', '2026-09-06'), { volume_ml: 500 })],
      [fish],
      today,
    );
    expect(category.groups[0].volume).toEqual({ stock: 750, perMonth: null });
    expect(category.groups[0].weight).toBeNull();
  });
});
