import { formatDate } from './dates';
import type { Amount, Forecast, Restock, Season } from './consumption';
import { formatAmount, type CountUnit } from './quantity';

export const MONTH_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
export const MONTH_LONG = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

const number = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });

const PLURAL: Record<CountUnit, string> = { Portion: 'Portionen', Stück: 'Stück', Glas: 'Gläser', Dose: 'Dosen' };

/** „3 Portionen“, „1 Glas“, „0,5 Stück“. */
export function unitText(n: number, unit: CountUnit): string {
  return `${number(n)} ${number(n) === '1' ? unit : PLURAL[unit]}`;
}

export function perMonthText(perMonth: number, unit: CountUnit = 'Portion'): string {
  return `Ø ${unitText(perMonth, unit)} pro Monat`;
}

/** „Gewicht: Bestand 1,8 kg · Ø 650 g pro Monat“; without a rate only the stock. */
export function amountText(label: 'Gewicht' | 'Volumen', amount: Amount): string {
  const small = label === 'Gewicht' ? 'g' : 'ml';
  const stock = `${label}: Bestand ${formatAmount(amount.stock, small)}`;
  return amount.perMonth === null ? stock : `${stock} · Ø ${formatAmount(Math.round(amount.perMonth), small)} pro Monat`;
}

export function forecastText(forecast: Forecast): string {
  switch (forecast.kind) {
    case 'empty':
      return 'aufgebraucht';
    case 'no-removals':
      return 'noch keine Entnahmen';
    case 'too-little-data':
      return forecast.from ? `Noch zu wenig Daten – Prognose ab ${formatDate(forecast.from)}` : 'Noch zu wenig Daten';
    case 'lasts': {
      const months = Math.round(forecast.months);
      if (months < 1) return 'reicht noch unter einem Monat';
      return `reicht noch ca. ${months} ${months === 1 ? 'Monat' : 'Monate'}`;
    }
  }
}

export function seasonText(season: Season): string {
  return `${MONTH_SHORT[season.start - 1]}–${MONTH_SHORT[season.end - 1]}`;
}

/** The planning line up to the next restock, or null for groups without a season. */
export function restockText(restock: Restock, stock: number): string | null {
  if (restock.kind === 'none') return null;
  if (restock.kind === 'in-season') return `Saison läuft (${seasonText(restock.season)})`;
  const month = MONTH_LONG[Number(restock.date.slice(5, 7)) - 1];
  const reason = `bisher eingefroren ${seasonText(restock.season)}`;
  if (restock.need === null || restock.missing === null) return `Nachschub erwartet ab ${month} · ${reason}`;
  if (restock.missing === 0) return `Bis ${month}: reicht · ${reason}`;
  return `Bis ${month}: Bedarf ca. ${Math.round(restock.need)}, Bestand ${stock} – es fehlen ca. ${restock.missing} · ${reason}`;
}
