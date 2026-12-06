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
