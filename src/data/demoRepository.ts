import { addMonths, todayIso } from '../domain/dates';
import { EMPTY_QUANTITY, type Quantity } from '../domain/quantity';
import { createMemoryRepository } from './memoryRepository';

/** In-memory data for trying the app without a Supabase project (lost on reload). */
export function createDemoRepository() {
  const today = todayIso();
  const freezers = [
    { id: 'demo-f1', name: 'Keller-Truhe', sort_order: 0 },
    { id: 'demo-f2', name: 'Küche', sort_order: 1 },
  ];
  const compartments = [
    { id: 'demo-c1', freezer_id: 'demo-f1', name: 'Schublade 1', sort_order: 0 },
    { id: 'demo-c2', freezer_id: 'demo-f1', name: 'Schublade 2', sort_order: 1 },
    { id: 'demo-c3', freezer_id: 'demo-f2', name: 'Fach oben', sort_order: 0 },
  ];
  const categories = [
    { id: 'demo-k1', name: 'Fleisch', max_months: 6 },
    { id: 'demo-k2', name: 'Gemüse', max_months: 12 },
    { id: 'demo-k3', name: 'Brot & Backwaren', max_months: 3 },
    { id: 'demo-k4', name: 'Fisch', max_months: 4 },
  ];
  const item = (n: number, name: string, category_id: string, compartment_id: string, monthsAgo: number, quantity: Partial<Quantity>) => ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    short_code: ['K7F3', 'M2QX', 'B9TR', 'H4WZ', 'F5TA', 'F6TB', 'S8RN', 'P3HL'][n - 1],
    name,
    details: null,
    quantity: null,
    ...EMPTY_QUANTITY,
    ...quantity,
    category_id,
    compartment_id,
    frozen_at: addMonths(today, -monthsAgo),
    created_at: new Date().toISOString(),
  });
  // Made-up withdrawals of the last months, so the consumption page has something to show.
  // [name, category, frozen months ago, removed days ago]
  const history: [string, string, number, number][] = [
    ['Bachforelle 5/26', 'demo-k4', 7, 170],
    ['Bachforelle 6/26', 'demo-k4', 7, 140],
    ['Bachforelle 7/26', 'demo-k4', 6, 110],
    ['Bachforelle 8/26', 'demo-k4', 5, 75],
    ['Bachforelle 9/26', 'demo-k4', 5, 40],
    ['Bachforelle 10/26', 'demo-k4', 4, 12],
    ['Stör 3/26', 'demo-k4', 6, 60],
    ['Hackfleisch', 'demo-k1', 5, 150],
    ['Hackfleisch', 'demo-k1', 4, 95],
    ['Hackfleisch', 'demo-k1', 3, 50],
    ['Hackfleisch', 'demo-k1', 2, 20],
    ['Erbsen', 'demo-k2', 8, 120],
    ['Erbsen', 'demo-k2', 6, 30],
    ['Brötchen', 'demo-k3', 3, 80],
    ['Brötchen', 'demo-k3', 2, 25],
    ['Brötchen', 'demo-k3', 1, 5],
  ];
  // Typical amount per kind of food, so the weight line of the consumption page shows something.
  const DEMO_AMOUNTS: Record<string, Quantity> = {
    Bachforelle: { weight_g: 260, volume_ml: null, count: 1, count_unit: 'Stück' },
    Stör: { weight_g: 400, volume_ml: null, count: 1, count_unit: 'Portion' },
    Hackfleisch: { weight_g: 500, volume_ml: null, count: 1, count_unit: 'Portion' },
    Erbsen: { weight_g: 750, volume_ml: null, count: 1, count_unit: 'Portion' },
    Brötchen: { weight_g: null, volume_ml: null, count: 4, count_unit: 'Stück' },
  };
  const removals = history.map(([name, category_id, frozenMonthsAgo, removedDaysAgo], n) => ({
    id: `demo-r${n + 1}`,
    item_id: `00000000-0000-4000-9000-${String(n + 1).padStart(12, '0')}`,
    name,
    category_id,
    category_name: categories.find((c) => c.id === category_id)!.name,
    quantity: null,
    ...(DEMO_AMOUNTS[name.split(' ')[0]] ?? EMPTY_QUANTITY),
    frozen_at: addMonths(today, -frozenMonthsAgo),
    removed_at: new Date(Date.now() - removedDaysAgo * 86_400_000).toISOString(),
  }));
  const household = { id: 'demo-h1', name: 'Unser Haushalt' };
  const me = { userId: 'demo-u1', email: 'demo@example.de' };
  return createMemoryRepository({
    profile: { ...me, isAdmin: true, household, activeHousehold: household },
    households: [household],
    // A second account without household, so assigning members can be tried out.
    profiles: [
      { ...me, isAdmin: true, householdId: household.id },
      { userId: 'demo-u2', email: 'gast@example.de', isAdmin: false, householdId: null },
    ],
    freezers,
    compartments,
    categories,
    items: [
      item(1, 'Hackfleisch', 'demo-k1', 'demo-c2', 4, { weight_g: 500, count: 1, count_unit: 'Portion' }),
      item(2, 'Gulasch', 'demo-k1', 'demo-c1', 7, { weight_g: 800, count: 2, count_unit: 'Portion' }),
      item(3, 'Erbsen', 'demo-k2', 'demo-c3', 1, { weight_g: 750, count: 1, count_unit: 'Portion' }),
      item(4, 'Brötchen', 'demo-k3', 'demo-c3', 2, { count: 6, count_unit: 'Stück' }),
      item(5, 'Bachforelle 8/26', 'demo-k4', 'demo-c1', 2, { weight_g: 520, count: 2, count_unit: 'Stück' }),
      item(6, 'Bachforelle 7/13', 'demo-k4', 'demo-c1', 5, { weight_g: 240, count: 1, count_unit: 'Stück' }),
      item(7, 'Stör 11/26', 'demo-k4', 'demo-c2', 1, { weight_g: 400, count: 1, count_unit: 'Portion' }),
      item(8, 'Pute 06/26 Halsfleisch', 'demo-k1', 'demo-c2', 3, { weight_g: 600, count: 2, count_unit: 'Portion' }),
    ],
    removals,
    session: { email: 'demo@example.de' },
  });
}
