import { buildTiles, groupName } from './tiles';
import { makeItem, meat, veg } from '../test/fixtures';

const TODAY = '2026-12-05';

test.each([
  ['Bachforelle 8/26', 'Bachforelle'],
  ['Pute 06/26 Halsfleisch', 'Pute Halsfleisch'],
  ['Roher Rogen 05/26', 'Roher Rogen'],
  ['Brennnessel  Spinat', 'Brennnessel Spinat'],
  ['500g Hack', 'Hack'],
  ['2026', '2026'],
  ['  12/25  ', '12/25'],
])('groupName(%j) → %j', (name, expected) => {
  expect(groupName(name)).toBe(expected);
});

test('groups names without numbers, ignoring case, in the oldest entry’s spelling', () => {
  const [tile] = buildTiles(
    [
      makeItem({ name: 'Bachforelle 8/26', frozen_at: '2026-03-01' }),
      makeItem({ name: 'bachforelle 7/13', frozen_at: '2026-01-10' }),
    ],
    TODAY,
  );
  expect(tile.groups).toHaveLength(1);
  expect(tile.groups[0]).toMatchObject({ key: 'bachforelle', name: 'bachforelle', count: 2, oldest: '2026-01-10' });
  expect(tile.groups[0].items.map((i) => i.frozen_at)).toEqual(['2026-01-10', '2026-03-01']);
});

test('keeps the same name in two categories apart', () => {
  const tiles = buildTiles(
    [makeItem({ name: 'Hühnchen', category: meat }), makeItem({ name: 'Hühnchen', category: veg })],
    TODAY,
  );
  expect(tiles.map((t) => [t.category.name, t.groups.length])).toEqual([
    ['Fleisch', 1],
    ['Gemüse', 1],
  ]);
});

test('sorts categories by name and groups by oldest date', () => {
  const tiles = buildTiles(
    [
      makeItem({ name: 'Erbsen', category: veg }),
      makeItem({ name: 'Stör', frozen_at: '2026-05-01' }),
      makeItem({ name: 'Döbel', frozen_at: '2026-02-01' }),
    ],
    TODAY,
  );
  expect(tiles.map((t) => t.category.name)).toEqual(['Fleisch', 'Gemüse']);
  expect(tiles[0].groups.map((g) => g.name)).toEqual(['Döbel', 'Stör']);
});

test('counts overdue and soon entries per category', () => {
  const [tile] = buildTiles(
    [
      makeItem({ name: 'Steak', frozen_at: '2026-01-01' }),
      makeItem({ name: 'Hack', frozen_at: '2026-06-20' }),
      makeItem({ name: 'Gulasch', frozen_at: '2026-11-01' }),
    ],
    TODAY,
  );
  expect(tile).toMatchObject({ count: 3, overdue: 1, soon: 1 });
  expect(tile.groups.map((g) => [g.name, g.status])).toEqual([
    ['Steak', 'overdue'],
    ['Hack', 'soon'],
    ['Gulasch', 'ok'],
  ]);
});

test('builds nothing from nothing', () => {
  expect(buildTiles([], TODAY)).toEqual([]);
});
