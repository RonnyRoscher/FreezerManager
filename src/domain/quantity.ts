export type CountUnit = 'Portion' | 'Stück' | 'Glas' | 'Dose';
export const COUNT_UNITS: CountUnit[] = ['Portion', 'Stück', 'Glas', 'Dose'];

/** How much an entry holds: weight or volume (never both), and a count with its unit. */
export type Quantity = {
  weight_g: number | null;
  volume_ml: number | null;
  count: number | null;
  count_unit: CountUnit | null;
};

export const EMPTY_QUANTITY: Quantity = { weight_g: null, volume_ml: null, count: null, count_unit: null };

const PLURAL: Record<CountUnit, string> = { Portion: 'Portionen', Stück: 'Stück', Glas: 'Gläser', Dose: 'Dosen' };
/** Short forms for the label, where space is scarce. */
const SHORT: Record<CountUnit, string> = { Portion: 'Port.', Stück: 'Stk.', Glas: 'Gl.', Dose: 'Dose' };

const decimal = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });

/** „306 g“, from 1000 „1,5 kg“ (and the same for ml/l). */
export function formatAmount(value: number, small: 'g' | 'ml'): string {
  if (value < 1000) return `${decimal(value)} ${small}`;
  return `${decimal(value / 1000)} ${small === 'g' ? 'kg' : 'l'}`;
}

/** „1 Portion“, „2 Gläser“; short: „2 Gl.“. */
export function formatCount(count: number, unit: CountUnit, style: 'long' | 'short' = 'long'): string {
  if (style === 'short') return `${count} ${SHORT[unit]}`;
  return `${count} ${count === 1 ? unit : PLURAL[unit]}`;
}

/**
 * The quantity as text, e.g. „306 g · 1 Portion“ (short for the label: „306 g · 1 Port.“).
 * Entries without numbers show their old text, if any (made with an older app version).
 */
export function formatQuantity(item: Quantity & { quantity?: string | null }, style: 'long' | 'short'): string | null {
  const parts = [
    item.weight_g !== null ? formatAmount(item.weight_g, 'g') : item.volume_ml !== null ? formatAmount(item.volume_ml, 'ml') : null,
    item.count !== null ? formatCount(item.count, item.count_unit ?? 'Portion', style) : null,
  ].filter((p): p is string => p !== null);
  if (parts.length > 0) return parts.join(' · ');
  return item.quantity?.trim() || null;
}

export type Measure = 'weight' | 'volume';
/** What the freeze form preselects for a name it has seen before. */
export type QuantityDefault = { name: string; measure: Measure | null; count_unit: CountUnit | null };
/** An entry of the stock or the withdrawal log; `at` is its freezing date. */
export type QuantityEntry = Quantity & { name: string; at: string };

const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** Per name (ignoring case): weight or volume, and the count unit, of the newest entry that has them. */
export function quantityDefaults(entries: QuantityEntry[]): QuantityDefault[] {
  const byName = new Map<string, QuantityDefault>();
  for (const entry of [...entries].sort((a, b) => b.at.localeCompare(a.at))) {
    const key = nameKey(entry.name);
    const current = byName.get(key) ?? { name: key, measure: null, count_unit: null };
    if (current.measure === null) {
      current.measure = entry.weight_g !== null ? 'weight' : entry.volume_ml !== null ? 'volume' : null;
    }
    if (current.count_unit === null) current.count_unit = entry.count_unit;
    byName.set(key, current);
  }
  return [...byName.values()];
}

export function defaultFor(defaults: QuantityDefault[], name: string): QuantityDefault | undefined {
  const key = nameKey(name);
  return defaults.find((d) => d.name === key);
}
