import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, seededRepository } from '../test/renderApp';
import { drawer2, meat, veg } from '../test/fixtures';
import { addMonths, todayIso } from '../domain/dates';
import { RemovalsUnavailableError } from '../data/repository';
import type { Removal } from '../domain/types';

const today = todayIso();
const frozen = addMonths(today, -7);
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

let n = 0;
const removal = (name: string, removedDaysAgo: number, category = meat): Removal => {
  n += 1;
  return {
    id: `r${n}`, item_id: `i${n}`, name, category_id: category.id, category_name: category.name,
    quantity: null, frozen_at: frozen, removed_at: daysAgo(removedDaysAgo),
  };
};

async function openPage(removals: Removal[] = [removal('Hackfleisch', 100), removal('Hackfleisch', 60), removal('Hackfleisch', 20), removal('Steak', 50)]) {
  const repo = seededRepository({ removals });
  const item = (name: string, category_id: string) =>
    repo.createItem({ name, details: null, quantity: null, category_id, compartment_id: drawer2.id, frozen_at: frozen });
  await item('Hackfleisch', meat.id);
  await item('Hackfleisch', meat.id);
  await item('Erbsen', veg.id);
  renderApp('#/verbrauch', repo);
  await screen.findByRole('heading', { name: 'Verbrauch' });
  return repo;
}

test('is reachable from the navigation', async () => {
  renderApp('#/', seededRepository());
  await userEvent.click(await screen.findByRole('link', { name: /Verbrauch/ }));
  expect(await screen.findByRole('heading', { name: 'Verbrauch' })).toBeInTheDocument();
});

test('shows stock, rate, forecast, restock and chart per group, scarcest first', async () => {
  await openPage();
  const meatSection = await screen.findByRole('region', { name: 'Fleisch' });
  const groups = within(meatSection).getAllByRole('article');
  expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['Hackfleisch', 'Steak']);
  const mince = groups[0];
  expect(mince).toHaveTextContent('Bestand 2 Portionen');
  expect(mince).toHaveTextContent(/Ø [\d,]+ Portion(en)? pro Monat/);
  expect(mince).toHaveTextContent(/reicht noch/);
  expect(mince).toHaveTextContent(/Bis \S+: .* · bisher eingefroren/);
  expect(within(mince).getByRole('img', { name: 'Hackfleisch: Entnahmen der letzten 12 Monate' })).toBeInTheDocument();
  expect(groups[1]).toHaveTextContent('aufgebraucht');
  expect(within(meatSection).getByRole('img', { name: 'Fleisch: Entnahmen der letzten 12 Monate' })).toBeInTheDocument();
  const vegSection = screen.getByRole('region', { name: 'Gemüse' });
  expect(within(vegSection).getByRole('article', { name: 'Erbsen' })).toHaveTextContent('noch keine Entnahmen');
});

test('filters by category and keeps the choice while the app is open', async () => {
  await openPage();
  await screen.findByRole('region', { name: 'Fleisch' });
  const select = screen.getByLabelText('Kategorie');
  expect([...(select as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Alle Kategorien', 'Fleisch', 'Gemüse']);
  await userEvent.selectOptions(select, 'Fleisch');
  expect(screen.queryByRole('region', { name: 'Gemüse' })).toBeNull();
  expect(sessionStorage.getItem('fm.consumptionCategory')).toBe(meat.id);
});

test('says that nothing is logged yet', async () => {
  await openPage([]);
  expect(await screen.findByText('Noch keine Entnahmen protokolliert. Ab jetzt wird jede Entnahme gezählt.')).toBeInTheDocument();
});

test('explains a missing log table', async () => {
  const repo = seededRepository();
  repo.listRemovals = () => Promise.reject(new RemovalsUnavailableError());
  renderApp('#/verbrauch', repo);
  expect(await screen.findByText('Die Verbrauchsauswertung ist noch nicht eingerichtet.')).toBeInTheDocument();
});

test('shows other errors as load errors', async () => {
  const repo = seededRepository();
  repo.listRemovals = () => Promise.reject(new Error('offline'));
  renderApp('#/verbrauch', repo);
  expect(await screen.findByText('Daten konnten nicht geladen werden.')).toBeInTheDocument();
});

test('falls back to all categories when the remembered one has nothing to show', async () => {
  sessionStorage.setItem('fm.consumptionCategory', 'cat-gone');
  await openPage();
  expect(await screen.findByRole('region', { name: 'Fleisch' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Gemüse' })).toBeInTheDocument();
  expect((screen.getByLabelText('Kategorie') as HTMLSelectElement).value).toBe('');
});

test('shows a weight line only for groups with weights, and the unit of jars', async () => {
  const jam = (days: number): Removal => ({ ...removal('Gelee', days, veg), count: 1, count_unit: 'Glas' });
  const repo = seededRepository({
    removals: [
      { ...removal('Hackfleisch', 100), weight_g: 500 },
      { ...removal('Hackfleisch', 60), weight_g: 400 },
      jam(80),
      jam(40),
    ],
  });
  await repo.createItem({
    name: 'Hackfleisch', details: null, weight_g: 1200, count: 2, count_unit: 'Portion',
    category_id: meat.id, compartment_id: drawer2.id, frozen_at: frozen,
  });
  await repo.createItem({
    name: 'Gelee', details: null, count: 3, count_unit: 'Glas', category_id: veg.id, compartment_id: drawer2.id, frozen_at: frozen,
  });
  renderApp('#/verbrauch', repo);
  const mince = await screen.findByRole('article', { name: 'Hackfleisch' });
  expect(mince).toHaveTextContent('Bestand 2 Portionen');
  expect(mince).toHaveTextContent(/Gewicht: Bestand 1,2 kg · Ø \d+ g pro Monat/);
  const jelly = screen.getByRole('article', { name: 'Gelee' });
  expect(jelly).toHaveTextContent('Bestand 3 Gläser');
  expect(jelly).toHaveTextContent(/Ø [\d,]+ Gl(as|äser) pro Monat/);
  expect(jelly).not.toHaveTextContent('Gewicht');
  expect(jelly).not.toHaveTextContent('Volumen');
});
