import { formatDate } from './dates';
import type { Forecast, Restock, Season } from './consumption';

export const MONTH_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
export const MONTH_LONG = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

const number = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });

export function perMonthText(perMonth: number): string {
  return `Ø ${number(perMonth)} pro Monat`;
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
