import { addMonths, daysBetween, todayIso } from './dates';
import { groupName, normalizeKey } from './tiles';
import type { Category, ItemView, Removal } from './types';
import type { CountUnit, Quantity } from './quantity';

/** Removals of this many days back give the consumption rate. */
export const RATE_WINDOW_DAYS = 180;
export const DAYS_PER_MONTH = 30.4;
/** Forecasts need a log covering this many days and this many removals of the group. */
const MIN_LOG_DAYS = 30;
const MIN_REMOVALS = 2;
/** A group is seasonal with this many freeze dates and a gap of this many months without freezing. */
const MIN_FREEZE_DATES = 3;
const MIN_GAP_MONTHS = 4;

export type MonthCount = { month: string /* 'YYYY-MM' */; count: number };
/** Months 1–12; may wrap over the turn of the year (11 → 2). */
export type Season = { start: number; end: number };
export type Forecast =
  | { kind: 'empty' }
  | { kind: 'no-removals' }
  | { kind: 'too-little-data'; from: string | null }
  | { kind: 'lasts'; months: number };
export type Restock =
  | { kind: 'none' }
  | { kind: 'in-season'; season: Season }
  | { kind: 'until'; date: string; season: Season; need: number | null; missing: number | null };
/** Weight (g) or volume (ml): what is in stock and what is withdrawn per month. */
export type Amount = { stock: number; perMonth: number | null };
export type GroupConsumption = {
  key: string;
  name: string;
  /** Stock, rates, bars and forecast count portions: each entry with its count, without one as 1. */
  stock: number;
  /** The most frequent unit of the group's counts, to name the portions. */
  unit: CountUnit;
  weight: Amount | null;
  volume: Amount | null;
  perMonth: number | null;
  months: MonthCount[];
  forecast: Forecast;
  restock: Restock;
};
export type CategoryConsumption = {
  key: string;
  name: string;
  stock: number;
  perMonth: number | null;
  months: MonthCount[];
  forecast: Forecast;
  groups: GroupConsumption[];
};

/** Local calendar day of a date or timestamp. */
function dayOf(value: string): string {
  return value.length === 10 ? value : todayIso(new Date(value));
}

const monthOf = (day: string) => Number(day.slice(5, 7));

/** Portions of an entry: its count, without one 1. */
const portions = (q: Partial<Quantity>) => q.count ?? 1;

/** Removals (or, with weights, portions) per calendar month for the 12 months up to and including today's. */
export function monthSeries(dates: string[], today: string, weights?: number[]): MonthCount[] {
  const months = Array.from({ length: 12 }, (_, i) => addMonths(`${today.slice(0, 7)}-01`, i - 11).slice(0, 7));
  const counts = new Map(months.map((m) => [m, 0]));
  dates.forEach((date, i) => {
    const month = dayOf(date).slice(0, 7);
    if (counts.has(month)) counts.set(month, counts.get(month)! + (weights?.[i] ?? 1));
  });
  return months.map((month) => ({ month, count: counts.get(month)! }));
}

/** The freezing season: the months outside the largest gap without freezing, if that gap is long enough. */
export function findSeason(frozenDates: string[]): Season | null {
  if (frozenDates.length < MIN_FREEZE_DATES) return null;
  const frozen = new Set(frozenDates.map((d) => monthOf(d)));
  let best = { length: 0, start: 0 };
  // Each run of empty months, starting right after a frozen month, wrapping around the year.
  for (let m = 1; m <= 12; m++) {
    if (!frozen.has(m)) continue;
    let length = 0;
    while (length < 11 && !frozen.has(((m + length) % 12) + 1)) length++;
    if (length > best.length) best = { length, start: (m % 12) + 1 };
  }
  if (best.length < MIN_GAP_MONTHS) return null;
  const end = ((best.start + 10) % 12) + 1; // month before the gap
  const start = ((best.start + best.length - 1) % 12) + 1; // month after the gap
  return { start, end };
}

function inSeason(season: Season, month: number): boolean {
  return season.start <= season.end
    ? month >= season.start && month <= season.end
    : month >= season.start || month <= season.end;
}

/** First day of the next season start, or null when today is inside the season. */
export function nextRestock(season: Season, today: string): string | null {
  if (inSeason(season, monthOf(today))) return null;
  const year = Number(today.slice(0, 4));
  const thisYear = `${year}-${String(season.start).padStart(2, '0')}-01`;
  return thisYear > today ? thisYear : `${year + 1}-${String(season.start).padStart(2, '0')}-01`;
}

type Log = { coverage: number; firstDay: string | null };

type Withdrawal = { day: string; n: number };

/** Amount per month from the removals of a group or category, or null without enough data. */
function rate(removals: Withdrawal[], log: Log, today: string): number | null {
  if (log.coverage < MIN_LOG_DAYS) return null;
  const recent = removals.filter((r) => daysBetween(r.day, today) < RATE_WINDOW_DAYS);
  if (recent.length < MIN_REMOVALS) return null;
  return recent.reduce((sum, r) => sum + r.n, 0) / (log.coverage / DAYS_PER_MONTH);
}

/** The most frequent unit among entries with a count; Portion without counts or on a tie. */
function mostFrequentUnit(entries: Partial<Quantity>[]): CountUnit {
  const counts = new Map<CountUnit, number>();
  for (const e of entries) if (e.count != null && e.count_unit) counts.set(e.count_unit, (counts.get(e.count_unit) ?? 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (ranked.length === 0 || (ranked.length > 1 && ranked[0][1] === ranked[1][1])) return 'Portion';
  return ranked[0][0];
}

/** Stock and rate of weight or volume, or null when no entry of the group has one. */
function amount(
  field: 'weight_g' | 'volume_ml',
  items: Partial<Quantity>[],
  removals: { day: string; removal: Removal }[],
  log: Log,
  today: string,
): Amount | null {
  const stocked = items.filter((i) => i[field] != null);
  const withdrawn = removals.filter((r) => r.removal[field] != null);
  if (stocked.length === 0 && withdrawn.length === 0) return null;
  return {
    stock: stocked.reduce((sum, i) => sum + i[field]!, 0),
    perMonth: rate(withdrawn.map((r) => ({ day: r.day, n: r.removal[field]! })), log, today),
  };
}

function forecast(stock: number, removalCount: number, perMonth: number | null, log: Log): Forecast {
  if (stock === 0) return { kind: 'empty' };
  if (removalCount === 0) return { kind: 'no-removals' };
  if (perMonth === null) {
    const from = log.coverage < MIN_LOG_DAYS && log.firstDay ? addDays(log.firstDay, MIN_LOG_DAYS) : null;
    return { kind: 'too-little-data', from };
  }
  return { kind: 'lasts', months: stock / perMonth };
}

function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function restock(frozenDates: string[], stock: number, perMonth: number | null, today: string): Restock {
  const season = findSeason(frozenDates);
  if (!season) return { kind: 'none' };
  const date = nextRestock(season, today);
  if (!date) return { kind: 'in-season', season };
  if (perMonth === null) return { kind: 'until', date, season, need: null, missing: null };
  const need = (perMonth * daysBetween(today, date)) / DAYS_PER_MONTH;
  return { kind: 'until', date, season, need, missing: Math.max(0, Math.ceil(need - stock)) };
}

type Bucket = { name: string; items: ItemView[]; removals: { day: string; removal: Removal }[] };

const byForecast = (a: { name: string; forecast: Forecast }, b: { name: string; forecast: Forecast }) => {
  const months = (f: Forecast) => (f.kind === 'lasts' ? f.months : Infinity);
  return months(a.forecast) - months(b.forecast) || a.name.localeCompare(b.name, 'de');
};

/** Consumption per category (by name) and group (scarcest first) from stock and withdrawal log. */
export function buildConsumption(
  items: ItemView[],
  removals: Removal[],
  categories: Category[],
  today: string,
): CategoryConsumption[] {
  const days = removals.map((r) => dayOf(r.removed_at)).sort();
  const firstDay = days[0] ?? null;
  const log: Log = { firstDay, coverage: firstDay ? Math.min(RATE_WINDOW_DAYS, daysBetween(firstDay, today)) : 0 };

  const categoryNames = new Map(categories.map((c) => [c.id, c.name]));
  const cats = new Map<string, { name: string; groups: Map<string, Bucket> }>();
  const bucketFor = (categoryKey: string, categoryName: string, name: string) => {
    const cat = cats.get(categoryKey) ?? { name: categoryName, groups: new Map<string, Bucket>() };
    cats.set(categoryKey, cat);
    const key = normalizeKey(groupName(name));
    const group = cat.groups.get(key) ?? { name: groupName(name), items: [], removals: [] };
    cat.groups.set(key, group);
    return group;
  };

  for (const item of items) bucketFor(item.category.id, item.category.name, item.name).items.push(item);
  for (const removal of removals) {
    const current = removal.category_id ? categoryNames.get(removal.category_id) : undefined;
    const categoryKey = current !== undefined ? removal.category_id! : `name:${normalizeKey(removal.category_name)}`;
    const day = dayOf(removal.removed_at);
    bucketFor(categoryKey, current ?? removal.category_name, removal.name).removals.push({ day, removal });
  }

  return [...cats.entries()]
    .map(([key, cat]) => {
      const groups: GroupConsumption[] = [...cat.groups.entries()]
        .map(([groupKey, g]) => {
          // Spelling of the most recent entry, without numbers.
          const latest = [
            ...g.items.map((i) => ({ day: i.frozen_at, name: i.name })),
            ...g.removals.map((r) => ({ day: r.day, name: r.removal.name })),
          ].sort((a, b) => a.day.localeCompare(b.day))[g.items.length + g.removals.length - 1];
          const withdrawals = g.removals.map((r) => ({ day: r.day, n: portions(r.removal) }));
          const perMonth = rate(withdrawals, log, today);
          const stock = g.items.reduce((sum, i) => sum + portions(i), 0);
          const frozen = [...g.items.map((i) => i.frozen_at), ...g.removals.map((r) => r.removal.frozen_at)];
          return {
            key: groupKey,
            name: groupName(latest.name),
            stock,
            unit: mostFrequentUnit([...g.items, ...g.removals.map((r) => r.removal)]),
            weight: amount('weight_g', g.items, g.removals, log, today),
            volume: amount('volume_ml', g.items, g.removals, log, today),
            perMonth,
            months: monthSeries(withdrawals.map((w) => w.day), today, withdrawals.map((w) => w.n)),
            forecast: forecast(stock, withdrawals.length, perMonth, log),
            restock: restock(frozen, stock, perMonth, today),
          };
        })
        .sort(byForecast);
      const all = [...cat.groups.values()].flatMap((g) => g.removals.map((r) => ({ day: r.day, n: portions(r.removal) })));
      const stock = groups.reduce((sum, g) => sum + g.stock, 0);
      const perMonth = rate(all, log, today);
      return {
        key,
        name: cat.name,
        stock,
        perMonth,
        months: monthSeries(all.map((w) => w.day), today, all.map((w) => w.n)),
        forecast: forecast(stock, all.length, perMonth, log),
        groups,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}
