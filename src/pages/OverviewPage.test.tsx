import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, seededRepository } from '../test/renderApp';
import { drawer2, kitchen, meat, top, veg } from '../test/fixtures';
import { addMonths, formatDate, todayIso } from '../domain/dates';
import { PLACEHOLDER_SRC } from '../tiles/placeholder';
import type { ItemInput } from '../domain/types';

const monthsAgo = (n: number) => addMonths(todayIso(), -n);

const mince: ItemInput = {
  name: 'Hackfleisch', details: 'für Bolognese', quantity: '500 g',
  category_id: meat.id, compartment_id: drawer2.id, frozen_at: monthsAgo(4),
};
const oldSteak: ItemInput = {
  name: 'Steak', details: null, quantity: null,
  category_id: meat.id, compartment_id: drawer2.id, frozen_at: monthsAgo(7),
};
const peas: ItemInput = {
  name: 'Erbsen', details: null, quantity: null,
  category_id: veg.id, compartment_id: top.id, frozen_at: monthsAgo(1),
};

/** Opens the overview in the list view by category, unless another start view is given. */
async function openOverview(items: ItemInput[] = [mince, oldSteak, peas], mode: string | null = 'category') {
  if (mode) sessionStorage.setItem('fm.overviewMode', mode);
  const repo = seededRepository();
  for (const item of items) await repo.createItem(item);
  renderApp('#/', repo);
  await screen.findByRole('heading', { name: 'Übersicht' });
  return repo;
}

const rowNames = () => screen.getAllByRole('link', { name: /vor / }).map((a) => a.querySelector('.item-name')!.textContent);

test('starts with the tiles when the app is opened, also after another view was used before', async () => {
  localStorage.setItem('fm.overviewMode', 'age'); // left behind by an older version
  await openOverview(undefined, null);
  expect(await screen.findByRole('button', { name: /^Fleisch/ })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByRole('button', { name: 'Kacheln' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('region', { name: 'Fleisch' })).toBeNull();
});

test('groups by category, oldest first within a group', async () => {
  await openOverview();
  const meatGroup = await screen.findByRole('region', { name: 'Fleisch' });
  expect(within(meatGroup).getAllByRole('link').map((a) => a.querySelector('.item-name')!.textContent))
    .toEqual(['Steak', 'Hackfleisch']);
  expect(screen.getByRole('region', { name: 'Gemüse' })).toBeInTheDocument();
});

test('switches to a flat list sorted by age and keeps it while the app is open', async () => {
  await openOverview();
  await screen.findByRole('region', { name: 'Fleisch' });
  await userEvent.click(screen.getByRole('button', { name: 'nach Alter' }));
  expect(rowNames()).toEqual(['Steak', 'Hackfleisch', 'Erbsen']);
  expect(screen.queryByRole('region', { name: 'Fleisch' })).toBeNull();
  expect(sessionStorage.getItem('fm.overviewMode')).toBe('age');
});

test('shows quantity, location, age and expiry status per row', async () => {
  await openOverview();
  const row = (await screen.findByText('Hackfleisch')).closest('a')!;
  expect(row).toHaveTextContent('500 g');
  expect(row).toHaveTextContent('Keller-Truhe › Schublade 2');
  expect(row).toHaveTextContent('vor 4 Monaten');
  expect(row).toHaveClass('status-ok');
  expect(screen.getByText('Steak').closest('a')).toHaveClass('status-overdue');
});

test('filters by freezer and search', async () => {
  const repo = await openOverview();
  await screen.findByText('Hackfleisch');
  await userEvent.selectOptions(screen.getByLabelText('Gerät'), kitchen.id);
  expect(rowNames()).toEqual(['Erbsen']);
  await userEvent.selectOptions(screen.getByLabelText('Gerät'), '');
  const [steak] = (await repo.listItems()).filter((i) => i.name === 'Steak');
  await userEvent.type(screen.getByLabelText('Suche'), steak.short_code.toLowerCase());
  expect(rowNames()).toEqual(['Steak']);
});

test('shows a hint when the freezer is empty', async () => {
  await openOverview([]);
  expect(await screen.findByText('Noch nichts eingefroren.')).toBeInTheDocument();
});

test('updates live when items change elsewhere', async () => {
  const repo = await openOverview([mince]);
  await screen.findByText('Hackfleisch');
  await repo.createItem(peas);
  expect(await screen.findByText('Erbsen')).toBeInTheDocument();
});

test('offers a retry when loading fails', async () => {
  const base = seededRepository();
  let fail = true;
  const repo = {
    ...base,
    listItems: vi.fn(async () => (fail ? Promise.reject(new Error('offline')) : base.listItems())),
  };
  renderApp('#/', repo);
  expect(await screen.findByText('Daten konnten nicht geladen werden.')).toBeInTheDocument();
  fail = false;
  await userEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
  expect(await screen.findByText('Noch nichts eingefroren.')).toBeInTheDocument();
});

test('reloads when the app becomes visible again (missed live events)', async () => {
  const base = seededRepository();
  await base.createItem(mince);
  const repo = { ...base, subscribeItems: () => () => undefined };
  sessionStorage.setItem('fm.overviewMode', 'category');
  renderApp('#/', repo);
  await screen.findByText('Hackfleisch');
  await base.createItem(peas);
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await screen.findByText('Erbsen')).toBeInTheDocument();
});

describe('tile view', () => {
  const fish = (name: string, months: number): ItemInput => ({
    name, details: null, quantity: null, category_id: meat.id, compartment_id: drawer2.id, frozen_at: monthsAgo(months),
  });
  const tileItems = [fish('Bachforelle 8/26', 2), fish('Bachforelle 7/13', 7), fish('Stör 11/26', 1), peas];

  async function openTiles(items = tileItems) {
    await openOverview(items);
    await screen.findByRole('region', { name: 'Fleisch' });
    await userEvent.click(screen.getByRole('button', { name: 'Kacheln' }));
  }

  const categoryTile = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });

  test('shows a tile per category with count and overdue marker, and remembers the view', async () => {
    await openTiles();
    const meatTile = categoryTile('Fleisch');
    expect(within(meatTile).getByText('3')).toBeInTheDocument();
    expect(within(meatTile).getByText('● 1 überfällig')).toBeInTheDocument();
    expect(meatTile).toHaveAttribute('aria-expanded', 'false');
    expect(sessionStorage.getItem('fm.overviewMode')).toBe('tiles');
  });

  test('opens a category into group tiles named without numbers', async () => {
    await openTiles();
    await userEvent.click(categoryTile('Fleisch'));
    expect(categoryTile('Fleisch')).toHaveAttribute('aria-expanded', 'true');
    const region = screen.getByRole('region', { name: 'Fleisch' });
    const trout = within(region).getByRole('button', { name: /^Bachforelle/ });
    expect(within(trout).getByText('2')).toBeInTheDocument();
    expect(within(trout).getByText(`ältestes: ${formatDate(monthsAgo(7))}`)).toHaveClass('status-overdue');
    expect(within(region).getAllByRole('button').map((b) => b.querySelector('.tile-name')!.textContent)).toEqual([
      'Bachforelle',
      'Stör',
    ]);
  });

  test('keeps only one category open', async () => {
    await openTiles();
    await userEvent.click(categoryTile('Fleisch'));
    await userEvent.click(categoryTile('Gemüse'));
    expect(categoryTile('Fleisch')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Fleisch' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Gemüse' })).toBeInTheDocument();
    await userEvent.click(categoryTile('Gemüse'));
    expect(screen.queryByRole('region', { name: 'Gemüse' })).toBeNull();
  });

  test('opens a group into the list of its entries, oldest first', async () => {
    await openTiles();
    await userEvent.click(categoryTile('Fleisch'));
    const trout = screen.getByRole('button', { name: /^Bachforelle/ });
    await userEvent.click(trout);
    expect(trout).toHaveAttribute('aria-expanded', 'true');
    const list = screen.getByRole('group', { name: 'Bachforelle' });
    expect(within(list).getAllByRole('link').map((a) => a.querySelector('.item-name')!.textContent)).toEqual([
      'Bachforelle 7/13',
      'Bachforelle 8/26',
    ]);
    await userEvent.click(trout);
    expect(screen.queryByRole('group', { name: 'Bachforelle' })).toBeNull();
  });

  test('applies the search to the tiles', async () => {
    await openTiles();
    await userEvent.type(screen.getByLabelText('Suche'), 'Erbsen');
    expect(screen.queryByRole('button', { name: /^Fleisch/ })).toBeNull();
    expect(categoryTile('Gemüse')).toBeInTheDocument();
  });

  test('shows the placeholder when a photo does not load', async () => {
    await openTiles();
    const img = categoryTile('Fleisch').querySelector('img')!;
    fireEvent.error(img);
    expect(img.getAttribute('src')).toBe(PLACEHOLDER_SRC);
  });
});

describe('tile view navigation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const trout = (name: string, months: number): ItemInput => ({
    name, details: null, quantity: null, category_id: meat.id, compartment_id: drawer2.id, frozen_at: monthsAgo(months),
  });
  const items = [trout('Bachforelle 8/26', 2), trout('Bachforelle 7/13', 7), peas];

  async function openTroutGroup() {
    await openOverview(items);
    await screen.findByRole('region', { name: 'Fleisch' });
    await userEvent.click(screen.getByRole('button', { name: 'Kacheln' }));
    await userEvent.click(screen.getByRole('button', { name: /^Fleisch/ }));
    await userEvent.click(screen.getByRole('button', { name: /^Bachforelle/ }));
  }

  function layout(tileTop: number, listBottom: number) {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('.tile-groups .tile[aria-expanded="true"]')) return { top: tileTop, bottom: tileTop + 200 } as DOMRect;
      if (this.matches('.tile-items')) return { top: tileTop + 250, bottom: listBottom } as DOMRect;
      return { top: 0, bottom: 0 } as DOMRect;
    });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    const scrollBy = vi.fn();
    window.scrollBy = scrollBy as unknown as typeof window.scrollBy;
    return scrollBy;
  }

  test('scrolls a short list of entries into view below its group tile', async () => {
    const scrollBy = layout(300, 1000);
    await openTroutGroup();
    // 88 px are kept free for the bottom navigation: 1000 - (800 - 88)
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 288, behavior: 'smooth' });
  });

  test('puts the group tile at the top when its list is longer than the screen', async () => {
    const scrollBy = layout(900, 2600);
    await openTroutGroup();
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 892, behavior: 'smooth' });
  });

  test('does not scroll when the tile and its list are already visible', async () => {
    const scrollBy = layout(100, 600);
    await openTroutGroup();
    expect(scrollBy).not.toHaveBeenCalled();
  });

  function layoutCategory(tileTop: number, groupsBottom: number) {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('.tile[aria-expanded="true"]') && !this.closest('.tile-groups')) return { top: tileTop, bottom: tileTop + 200 } as DOMRect;
      if (this.matches('.tile-groups')) return { top: tileTop + 210, bottom: groupsBottom } as DOMRect;
      return { top: 0, bottom: 0 } as DOMRect;
    });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    const scrollBy = vi.fn();
    window.scrollBy = scrollBy as unknown as typeof window.scrollBy;
    return scrollBy;
  }

  async function openMeatCategory() {
    await openOverview(items);
    await screen.findByRole('region', { name: 'Fleisch' });
    await userEvent.click(screen.getByRole('button', { name: 'Kacheln' }));
    await userEvent.click(screen.getByRole('button', { name: /^Fleisch/ }));
  }

  test('scrolls the group tiles of an opened category into view below it', async () => {
    const scrollBy = layoutCategory(400, 1100);
    await openMeatCategory();
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 388, behavior: 'smooth' });
  });

  test('puts the category tile at the top when its group tiles are longer than the screen', async () => {
    const scrollBy = layoutCategory(600, 2000);
    await openMeatCategory();
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 592, behavior: 'smooth' });
  });

  test('does not scroll when the category and its group tiles are already visible', async () => {
    const scrollBy = layoutCategory(50, 500);
    await openMeatCategory();
    expect(scrollBy).not.toHaveBeenCalled();
  });

  test('does not scroll when a category is closed', async () => {
    await openMeatCategory();
    const scrollBy = layoutCategory(600, 2000);
    await userEvent.click(screen.getByRole('button', { name: /^Fleisch/ }));
    expect(scrollBy).not.toHaveBeenCalled();
  });

  test('brings the open group back into view after going back from an entry', async () => {
    await openTroutGroup();
    await userEvent.click(within(screen.getByRole('group', { name: 'Bachforelle' })).getAllByRole('link')[0]);
    await screen.findByRole('heading', { name: 'Bachforelle 7/13' });
    const scrollBy = layout(-1500, -800); // e.g. the browser reset the page to the top
    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 100));
    });
    await screen.findByRole('group', { name: 'Bachforelle' });
    await waitFor(() => expect(scrollBy).toHaveBeenCalledWith({ top: -1512, behavior: 'auto' }));
  });

  test('restores the open tiles and the scroll position when going back from an entry', async () => {
    window.scrollBy = vi.fn() as unknown as typeof window.scrollBy;
    await openTroutGroup();
    Object.defineProperty(window, 'scrollY', { value: 640, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    await userEvent.click(within(screen.getByRole('group', { name: 'Bachforelle' })).getAllByRole('link')[0]);
    await screen.findByRole('heading', { name: 'Bachforelle 7/13' });
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(await screen.findByRole('group', { name: 'Bachforelle' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Fleisch/ })).toHaveAttribute('aria-expanded', 'true');
    expect(scrollTo).toHaveBeenCalledWith(0, 640);
  });
});

test('restores the scroll position even when the entry page is shorter than the list', async () => {
  const scrollTo = vi.fn();
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
  await openOverview();
  await screen.findByRole('region', { name: 'Fleisch' });
  Object.defineProperty(window, 'scrollY', { value: 1800, configurable: true });
  window.dispatchEvent(new Event('scroll'));
  // A short entry page makes the browser clamp the position before the overview has gone.
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  await userEvent.click(screen.getAllByRole('link', { name: /Steak/ })[0]);
  await screen.findByRole('heading', { name: 'Steak' });
  await act(async () => {
    window.history.back();
    await new Promise((r) => setTimeout(r, 50));
  });
  await screen.findByRole('region', { name: 'Fleisch' });
  expect(scrollTo).toHaveBeenCalledWith(0, 1800);
});
