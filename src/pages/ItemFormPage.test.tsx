import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakePrinter } from '../test/fakePrinter';
import { PrinterUserError } from '../printer/printerMessages';
import type { Printer } from '../printer/printerService';
import { renderApp, seededRepository } from '../test/renderApp';
import { cellar, drawer2, kitchen, meat, top, veg } from '../test/fixtures';
import { todayIso } from '../domain/dates';

async function openForm(repo = seededRepository(), printer: Printer = fakePrinter()) {
  renderApp('#/new', repo, printer);
  await screen.findByRole('heading', { name: 'Einfrieren' });
  await screen.findByRole('option', { name: 'Fleisch' });
  return repo;
}

async function fillRequired(name = 'Hackfleisch') {
  await userEvent.type(screen.getByLabelText('Name'), name);
  await userEvent.selectOptions(screen.getByLabelText('Kategorie'), meat.id);
  await userEvent.selectOptions(screen.getByLabelText('Gerät'), cellar.id);
  await userEvent.selectOptions(screen.getByLabelText('Fach'), drawer2.id);
}

test('prefills the freezing date with today', async () => {
  await openForm();
  expect(screen.getByLabelText('Eingefroren am')).toHaveValue(todayIso());
});

test('only offers compartments of the chosen freezer', async () => {
  await openForm();
  await userEvent.selectOptions(screen.getByLabelText('Gerät'), kitchen.id);
  const fach = screen.getByLabelText('Fach');
  expect(fach).toContainElement(screen.getByRole('option', { name: top.name }));
  expect(screen.queryByRole('option', { name: drawer2.name })).toBeNull();
});

test('requires a name', async () => {
  const repo = await openForm();
  await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Bitte Namen angeben')).toBeInTheDocument();
  expect(await repo.listItems()).toHaveLength(0);
});

test('saves, clears the item fields and keeps category and location for the next item', async () => {
  const repo = await openForm();
  await fillRequired();
  await userEvent.type(screen.getByLabelText('Menge'), '500');
  await userEvent.type(screen.getByLabelText('Details'), 'für Bolognese');
  await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));

  await screen.findByText(/Gespeichert: Hackfleisch/);
  const [item] = await repo.listItems();
  expect(screen.getByText(`Gespeichert: Hackfleisch (${item.short_code})`)).toBeInTheDocument();
  expect(item).toMatchObject({ name: 'Hackfleisch', weight_g: 500, quantity: null, details: 'für Bolognese' });
  expect(screen.getByLabelText('Name')).toHaveValue('');
  expect(screen.getByLabelText('Menge')).toHaveValue('');
  expect(screen.getByLabelText('Kategorie')).toHaveValue(meat.id);
  expect(screen.getByLabelText('Fach')).toHaveValue(drawer2.id);
});

test('preselects the last category and location after reopening', async () => {
  await openForm();
  await fillRequired();
  await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await screen.findByText(/Gespeichert:/);
  document.body.innerHTML = '';

  await openForm();
  expect(screen.getByLabelText('Kategorie')).toHaveValue(meat.id);
  expect(screen.getByLabelText('Gerät')).toHaveValue(cellar.id);
  expect(screen.getByLabelText('Fach')).toHaveValue(drawer2.id);
});

test('suggests names from existing items', async () => {
  const repo = seededRepository();
  await repo.createItem({
    name: 'Erbsen', details: null, quantity: null,
    category_id: veg.id, compartment_id: top.id, frozen_at: '2026-01-01',
  });
  await openForm(repo);
  expect(await screen.findByRole('option', { name: 'Erbsen', hidden: true })).toBeInTheDocument();
});

test('suggests details from existing items', async () => {
  const repo = seededRepository();
  const item = (name: string, details: string | null) =>
    repo.createItem({ name, details, quantity: null, category_id: veg.id, compartment_id: top.id, frozen_at: '2026-01-01' });
  await item('Erbsen', 'aus dem Garten');
  await item('Bohnen', 'aus dem Garten');
  await item('Möhren', null);
  await item('Lauch', 'blanchiert');
  await openForm(repo);
  const details = await screen.findByLabelText('Details');
  expect(details).toHaveAttribute('list', 'details-suggestions');
  const list = document.getElementById('details-suggestions')!;
  await waitFor(() =>
    expect([...list.querySelectorAll('option')].map((o) => o.getAttribute('value'))).toEqual(['aus dem Garten', 'blanchiert']),
  );
});

test('suggests names and details of withdrawn items, and a just-saved detail', async () => {
  const repo = seededRepository();
  const taken = await repo.createItem({
    name: 'Zucchini', details: 'aus dem Garten', quantity: null, category_id: veg.id, compartment_id: top.id, frozen_at: '2026-01-01',
  });
  await repo.removeItem(taken.id);
  await openForm(repo);
  const values = (id: string) => [...document.getElementById(id)!.querySelectorAll('option')].map((o) => o.getAttribute('value'));
  await waitFor(() => expect(values('name-suggestions')).toContain('Zucchini'));
  expect(values('details-suggestions')).toEqual(['aus dem Garten']);
  await fillRequired('Gulasch');
  await userEvent.type(screen.getByLabelText('Details'), 'scharf');
  await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await screen.findByText(/Gespeichert: Gulasch/);
  expect(values('details-suggestions')).toEqual(['aus dem Garten', 'scharf']);
});

test('"Speichern & Label drucken" prints the new item', async () => {
  const printer = fakePrinter();
  await openForm(seededRepository(), printer);
  await fillRequired('Gulasch');
  await userEvent.click(screen.getByRole('button', { name: 'Speichern & Label drucken' }));
  await screen.findByText(/Gespeichert: Gulasch/);
  expect(printer.print).toHaveBeenCalledWith(expect.objectContaining({ name: 'Gulasch', freezer: cellar }));
});

test('keeps all input when saving fails', async () => {
  const base = seededRepository();
  const repo = { ...base, createItem: vi.fn(async () => Promise.reject(new Error('offline'))) };
  await openForm(repo);
  await fillRequired();
  await userEvent.type(screen.getByLabelText('Menge'), '500');
  await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Speichern fehlgeschlagen. Bitte Verbindung prüfen.')).toBeInTheDocument();
  expect(screen.getByLabelText('Name')).toHaveValue('Hackfleisch');
  expect(screen.getByLabelText('Menge')).toHaveValue('500');
  expect(screen.getByLabelText('Fach')).toHaveValue(drawer2.id);
});

test('edits an existing item and returns to its detail page', async () => {
  const repo = seededRepository();
  const item = await repo.createItem({
    name: 'Hackfleisch', details: null, quantity: null,
    category_id: meat.id, compartment_id: drawer2.id, frozen_at: '2026-01-01',
  });
  renderApp(`#/item/${item.id}/edit`, repo);
  const name = await screen.findByDisplayValue('Hackfleisch');
  expect(screen.getByLabelText('Eingefroren am')).toHaveValue('2026-01-01');
  await userEvent.clear(name);
  await userEvent.type(name, 'Rinderhack');
  await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await vi.waitFor(() => expect(window.location.hash).toBe(`#/item/${item.id}`));
  expect((await repo.getItem(item.id))?.name).toBe('Rinderhack');
});

test('a failed print after saving does not report the save as failed', async () => {
  const printer = fakePrinter();
  printer.print.mockRejectedValueOnce(new PrinterUserError('Der Deckel des Druckers ist offen.'));
  const repo = await openForm(seededRepository(), printer);
  await fillRequired('Gulasch');
  await userEvent.click(screen.getByRole('button', { name: 'Speichern & Label drucken' }));
  expect(
    await screen.findByText('Gespeichert, aber Drucken fehlgeschlagen: Der Deckel des Druckers ist offen.'),
  ).toBeInTheDocument();
  expect(screen.queryByText('Speichern fehlgeschlagen. Bitte Verbindung prüfen.')).toBeNull();
  expect(screen.getByLabelText('Name')).toHaveValue('');
  expect(await repo.listItems()).toHaveLength(1);
});

test('saves without a printer but cannot print', async () => {
  const repo = await openForm(seededRepository(), fakePrinter({ status: 'unsupported' }));
  expect(screen.getByRole('button', { name: 'Speichern & Label drucken' })).toBeDisabled();
  await fillRequired();
  await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await screen.findByText(/Gespeichert: Hackfleisch/);
  expect(await repo.listItems()).toHaveLength(1);
});

describe('printing over Bluetooth from the form', () => {
  const bluetooth = () => fakePrinter({ status: 'disconnected', connectOnPrint: true });

  test('connects before saving, then prints', async () => {
    const printer = bluetooth();
    const base = seededRepository();
    const repo = { ...base, createItem: vi.fn(base.createItem) };
    await openForm(repo, printer);
    await fillRequired('Gulasch');
    const button = screen.getByRole('button', { name: 'Speichern & Label drucken' });
    expect(button).toBeEnabled();
    await userEvent.click(button);
    await screen.findByText(/Gespeichert: Gulasch/);
    expect(printer.ensureConnected.mock.invocationCallOrder[0]).toBeLessThan(repo.createItem.mock.invocationCallOrder[0]);
    expect(printer.print).toHaveBeenCalledWith(expect.objectContaining({ name: 'Gulasch' }));
  });

  test('shows that it is connecting before saving', async () => {
    const printer = bluetooth();
    let finish: (connected: boolean) => void = () => {};
    printer.ensureConnected.mockReturnValueOnce(new Promise<boolean>((resolve) => (finish = resolve)));
    await openForm(seededRepository(), printer);
    await fillRequired('Gulasch');
    await userEvent.click(screen.getByRole('button', { name: 'Speichern & Label drucken' }));
    expect(await screen.findByRole('button', { name: 'Verbinde …' })).toBeDisabled();
    finish(true);
    await screen.findByText(/Gespeichert: Gulasch/);
  });

  test('saves without printing when no printer was chosen', async () => {
    const printer = bluetooth();
    printer.ensureConnected.mockResolvedValueOnce(false);
    const repo = await openForm(seededRepository(), printer);
    await fillRequired('Gulasch');
    await userEvent.click(screen.getByRole('button', { name: 'Speichern & Label drucken' }));
    expect(await screen.findByText('Gespeichert, aber nicht gedruckt: kein Drucker ausgewählt.')).toBeInTheDocument();
    expect(printer.print).not.toHaveBeenCalled();
    expect(await repo.listItems()).toHaveLength(1);
  });

  test('saves and explains when the printer cannot be reached', async () => {
    const printer = bluetooth();
    printer.ensureConnected.mockRejectedValueOnce(
      new PrinterUserError('Drucker per Bluetooth nicht erreichbar. Ist er eingeschaltet und in der Nähe?'),
    );
    const repo = await openForm(seededRepository(), printer);
    await fillRequired('Gulasch');
    await userEvent.click(screen.getByRole('button', { name: 'Speichern & Label drucken' }));
    expect(
      await screen.findByText(
        'Gespeichert, aber Drucken fehlgeschlagen: Drucker per Bluetooth nicht erreichbar. Ist er eingeschaltet und in der Nähe?',
      ),
    ).toBeInTheDocument();
    expect(printer.print).not.toHaveBeenCalled();
    expect(await repo.listItems()).toHaveLength(1);
  });
});

describe('quantity fields', () => {
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Speichern' }));

  test('starts with weight and portion', async () => {
    await openForm();
    expect(screen.getByRole('radio', { name: 'Gewicht (g)' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Volumen (ml)' })).not.toBeChecked();
    expect(screen.getByLabelText('Einheit')).toHaveValue('Portion');
  });

  test('saves weight, count and unit as numbers', async () => {
    const repo = await openForm();
    await fillRequired();
    await userEvent.type(screen.getByLabelText('Menge'), '306');
    await userEvent.type(screen.getByLabelText('Anzahl'), '1');
    await save();
    await screen.findByText(/Gespeichert:/);
    expect((await repo.listItems())[0]).toMatchObject({ weight_g: 306, volume_ml: null, count: 1, count_unit: 'Portion' });
  });

  test('saves a volume when Volumen is chosen', async () => {
    const repo = await openForm();
    await fillRequired('Fischfond');
    await userEvent.click(screen.getByRole('radio', { name: 'Volumen (ml)' }));
    await userEvent.type(screen.getByLabelText('Menge'), '750');
    await userEvent.type(screen.getByLabelText('Anzahl'), '2');
    await userEvent.selectOptions(screen.getByLabelText('Einheit'), 'Glas');
    await save();
    await screen.findByText(/Gespeichert:/);
    expect((await repo.listItems())[0]).toMatchObject({ weight_g: null, volume_ml: 750, count: 2, count_unit: 'Glas' });
  });

  test.each([['Menge', '12,5'], ['Menge', '0'], ['Anzahl', '0'], ['Anzahl', '1.5']])(
    'rejects %s %s',
    async (label, value) => {
      const repo = await openForm();
      await fillRequired();
      await userEvent.type(screen.getByLabelText(label), value);
      await save();
      expect(await screen.findByText('Bitte ganze Zahl angeben')).toBeInTheDocument();
      expect(await repo.listItems()).toHaveLength(0);
    },
  );

  test('empty fields save nothing and a unit without count is dropped', async () => {
    const repo = await openForm();
    await fillRequired();
    await userEvent.selectOptions(screen.getByLabelText('Einheit'), 'Dose');
    await save();
    await screen.findByText(/Gespeichert:/);
    expect((await repo.listItems())[0]).toMatchObject({ weight_g: null, volume_ml: null, count: null, count_unit: null });
  });

  async function withFond(asRemoval: boolean) {
    const repo = seededRepository();
    const fond = await repo.createItem({
      name: 'Fischfond', details: null, volume_ml: 500, count: 1, count_unit: 'Glas',
      category_id: meat.id, compartment_id: drawer2.id, frozen_at: '2026-01-01',
    });
    if (asRemoval) await repo.removeItem(fond.id);
    return repo;
  }

  test.each([false, true])('preselects volume and unit of an earlier entry (withdrawn: %s)', async (asRemoval) => {
    await openForm(await withFond(asRemoval));
    await userEvent.type(screen.getByLabelText('Name'), 'fischfond');
    expect(screen.getByRole('radio', { name: 'Volumen (ml)' })).toBeChecked();
    expect(screen.getByLabelText('Einheit')).toHaveValue('Glas');
  });

  test('an own choice after the preselection stays', async () => {
    await openForm(await withFond(false));
    await userEvent.type(screen.getByLabelText('Name'), 'Fischfond');
    await userEvent.click(screen.getByRole('radio', { name: 'Gewicht (g)' }));
    await userEvent.type(screen.getByLabelText('Details'), 'hell');
    await userEvent.type(screen.getByLabelText('Menge'), '400');
    expect(screen.getByRole('radio', { name: 'Gewicht (g)' })).toBeChecked();
    expect(screen.getByLabelText('Einheit')).toHaveValue('Glas');
  });

  test('an unknown name keeps the current choice', async () => {
    await openForm(await withFond(false));
    await userEvent.click(screen.getByRole('radio', { name: 'Volumen (ml)' }));
    await userEvent.selectOptions(screen.getByLabelText('Einheit'), 'Stück');
    await userEvent.type(screen.getByLabelText('Name'), 'Erbsen');
    expect(screen.getByRole('radio', { name: 'Volumen (ml)' })).toBeChecked();
    expect(screen.getByLabelText('Einheit')).toHaveValue('Stück');
  });

  test('editing shows the stored volume and numbers', async () => {
    const repo = await withFond(false);
    const [item] = await repo.listItems();
    renderApp(`#/item/${item.id}/edit`, repo);
    await screen.findByDisplayValue('Fischfond');
    expect(screen.getByRole('radio', { name: 'Volumen (ml)' })).toBeChecked();
    expect(screen.getByLabelText('Menge')).toHaveValue('500');
    expect(screen.getByLabelText('Anzahl')).toHaveValue('1');
    expect(screen.getByLabelText('Einheit')).toHaveValue('Glas');
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await vi.waitFor(() => expect(window.location.hash).toBe(`#/item/${item.id}`));
    expect(await repo.getItem(item.id)).toMatchObject({ volume_ml: 500, weight_g: null, count: 1 });
  });
});
