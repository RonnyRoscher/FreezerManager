import { createDemoRepository } from './demoRepository';

test('demo data is signed in and resolves every item', async () => {
  const repo = createDemoRepository();
  expect(await repo.getSession()).not.toBeNull();
  const items = await repo.listItems();
  expect(items.length).toBeGreaterThanOrEqual(4);
  for (const item of items) expect(item.freezer).toBeDefined();
  expect((await repo.findItemByShortCode('k7f3'))?.name).toBe('Hackfleisch');
});

test('demo user is admin of "Unser Haushalt" and a second account awaits assignment', async () => {
  const repo = createDemoRepository();
  const profile = await repo.getProfile();
  expect(profile?.isAdmin).toBe(true);
  expect(profile?.household?.name).toBe('Unser Haushalt');
  const profiles = await repo.listProfiles();
  expect(profiles.some((p) => p.householdId === null && p.userId !== profile?.userId)).toBe(true);
});

test('demo items have valid unique ids and short codes, with groups for the tile view', async () => {
  const items = await createDemoRepository().listItems();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  for (const item of items) expect(item.id).toMatch(uuid);
  expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  expect(new Set(items.map((i) => i.short_code)).size).toBe(items.length);
  expect(items.filter((i) => i.name.startsWith('Bachforelle'))).toHaveLength(2);
});

test('has a removal history for the consumption page', async () => {
  const removals = await createDemoRepository().listRemovals();
  expect(removals.length).toBeGreaterThanOrEqual(10);
  expect(new Set(removals.map((r) => r.removed_at.slice(0, 7))).size).toBeGreaterThanOrEqual(3);
  expect(removals.some((r) => r.name.startsWith('Bachforelle'))).toBe(true);
});
