import { amountText, forecastText, perMonthText, restockText, seasonText, unitText } from './consumptionText';

test('perMonthText', () => {
  expect(perMonthText(2.5)).toBe('Ø 2,5 Portionen pro Monat');
  expect(perMonthText(1.0133)).toBe('Ø 1 Portion pro Monat');
  expect(perMonthText(2, 'Glas')).toBe('Ø 2 Gläser pro Monat');
  expect(perMonthText(0.5, 'Stück')).toBe('Ø 0,5 Stück pro Monat');
});

test('unitText', () => {
  expect(unitText(3, 'Portion')).toBe('3 Portionen');
  expect(unitText(1, 'Glas')).toBe('1 Glas');
  expect(unitText(0, 'Dose')).toBe('0 Dosen');
});

test('amountText', () => {
  expect(amountText('Gewicht', { stock: 1800, perMonth: 650.4 })).toBe('Gewicht: Bestand 1,8 kg · Ø 650 g pro Monat');
  expect(amountText('Volumen', { stock: 750, perMonth: null })).toBe('Volumen: Bestand 750 ml');
  expect(amountText('Volumen', { stock: 0, perMonth: 1520 })).toBe('Volumen: Bestand 0 ml · Ø 1,5 l pro Monat');
});

test('forecastText', () => {
  expect(forecastText({ kind: 'lasts', months: 1.97 })).toBe('reicht noch ca. 2 Monate');
  expect(forecastText({ kind: 'lasts', months: 1.2 })).toBe('reicht noch ca. 1 Monat');
  expect(forecastText({ kind: 'lasts', months: 0.4 })).toBe('reicht noch unter einem Monat');
  expect(forecastText({ kind: 'empty' })).toBe('aufgebraucht');
  expect(forecastText({ kind: 'no-removals' })).toBe('noch keine Entnahmen');
  expect(forecastText({ kind: 'too-little-data', from: '2026-12-20' })).toBe('Noch zu wenig Daten – Prognose ab 20.12.2026');
  expect(forecastText({ kind: 'too-little-data', from: null })).toBe('Noch zu wenig Daten');
});

test('seasonText', () => {
  expect(seasonText({ start: 4, end: 9 })).toBe('Apr–Sep');
  expect(seasonText({ start: 11, end: 2 })).toBe('Nov–Feb');
});

test('restockText', () => {
  const season = { start: 4, end: 8 };
  expect(restockText({ kind: 'in-season', season: { start: 4, end: 9 } }, 2)).toBe('Saison läuft (Apr–Sep)');
  expect(restockText({ kind: 'until', date: '2027-04-01', season, need: 3.9, missing: 2 }, 2)).toBe(
    'Bis April: Bedarf ca. 4, Bestand 2 – es fehlen ca. 2 · bisher eingefroren Apr–Aug',
  );
  expect(restockText({ kind: 'until', date: '2027-04-01', season, need: 1.5, missing: 0 }, 2)).toBe(
    'Bis April: reicht · bisher eingefroren Apr–Aug',
  );
  expect(restockText({ kind: 'until', date: '2027-04-01', season, need: null, missing: null }, 2)).toBe(
    'Nachschub erwartet ab April · bisher eingefroren Apr–Aug',
  );
  expect(restockText({ kind: 'none' }, 2)).toBeNull();
});
