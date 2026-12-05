import { expiryStatus } from './expiry';
import { sortByAge } from './overview';
import type { Category, ExpiryStatus, ItemView } from './types';

export type GroupTile = {
  key: string;
  name: string;
  count: number;
  oldest: string;
  status: ExpiryStatus;
  items: ItemView[];
};

export type CategoryTile = {
  category: Category;
  count: number;
  overdue: number;
  soon: number;
  groups: GroupTile[];
};

/** Lower case, trimmed, inner whitespace collapsed: the key for names typed by people. */
export function normalizeKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** The name without words that contain digits („Pute 06/26 Halsfleisch“ → „Pute Halsfleisch“). */
export function groupName(name: string): string {
  const words = name.split(/\s+/).filter((w) => w && !/\d/.test(w));
  return words.length > 0 ? words.join(' ') : name.trim();
}

/** Category tiles (by name) with their groups (oldest first) from the given items. */
export function buildTiles(items: ItemView[], today: string): CategoryTile[] {
  const categories = new Map<string, { category: Category; groups: Map<string, ItemView[]> }>();
  for (const item of sortByAge(items)) {
    const entry = categories.get(item.category.id) ?? { category: item.category, groups: new Map() };
    const key = normalizeKey(groupName(item.name));
    entry.groups.set(key, [...(entry.groups.get(key) ?? []), item]);
    categories.set(item.category.id, entry);
  }

  return [...categories.values()]
    .map(({ category, groups }) => {
      const groupTiles: GroupTile[] = [...groups.entries()]
        .map(([key, groupItems]) => {
          const oldest = groupItems[0];
          return {
            key,
            name: groupName(oldest.name),
            count: groupItems.length,
            oldest: oldest.frozen_at,
            status: expiryStatus(oldest.frozen_at, category.max_months, today),
            items: groupItems,
          };
        })
        .sort((a, b) => a.oldest.localeCompare(b.oldest) || a.name.localeCompare(b.name, 'de'));
      const all = groupTiles.flatMap((g) => g.items);
      const statuses = all.map((i) => expiryStatus(i.frozen_at, category.max_months, today));
      return {
        category,
        count: all.length,
        overdue: statuses.filter((s) => s === 'overdue').length,
        soon: statuses.filter((s) => s === 'soon').length,
        groups: groupTiles,
      };
    })
    .sort((a, b) => a.category.name.localeCompare(b.category.name, 'de'));
}
