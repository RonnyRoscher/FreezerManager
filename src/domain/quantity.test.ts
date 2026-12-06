import { defaultFor, formatQuantity, quantityDefaults, type Quantity } from './quantity';

const q = (patch: Partial<Quantity & { quantity: string | null }>) => ({
  weight_g: null, volume_ml: null, count: null, count_unit: null, ...patch,
});

test('weight and portion, long and short', () => {
  expect(formatQuantity(q({ weight_g: 306, count: 1, count_unit: 'Portion' }), 'long')).toBe('306 g · 1 Portion');
  expect(formatQuantity(q({ weight_g: 306, count: 1, count_unit: 'Portion' }), 'short')).toBe('306 g · 1 Port.');
});

test('plural forms and short units', () => {
  expect(formatQuantity(q({ count: 2, count_unit: 'Glas' }), 'long')).toBe('2 Gläser');
  expect(formatQuantity(q({ count: 2, count_unit: 'Glas' }), 'short')).toBe('2 Gl.');
  expect(formatQuantity(q({ count: 3, count_unit: 'Dose' }), 'long')).toBe('3 Dosen');
  expect(formatQuantity(q({ count: 2, count_unit: 'Portion' }), 'long')).toBe('2 Portionen');
  expect(formatQuantity(q({ count: 2, count_unit: 'Stück' }), 'long')).toBe('2 Stück');
  expect(formatQuantity(q({ volume_ml: 750, count: 2, count_unit: 'Stück' }), 'short')).toBe('750 ml · 2 Stk.');
});

test('kilograms and litres from 1000', () => {
  expect(formatQuantity(q({ weight_g: 1500 }), 'long')).toBe('1,5 kg');
  expect(formatQuantity(q({ weight_g: 1000 }), 'long')).toBe('1 kg');
  expect(formatQuantity(q({ volume_ml: 1000 }), 'short')).toBe('1 l');
  expect(formatQuantity(q({ weight_g: 999 }), 'long')).toBe('999 g');
});

test('a count without unit counts portions', () => {
  expect(formatQuantity(q({ count: 1 }), 'long')).toBe('1 Portion');
});

test('falls back to the old text, else nothing', () => {
  expect(formatQuantity(q({ quantity: '350 g - kl. Glas' }), 'long')).toBe('350 g - kl. Glas');
  expect(formatQuantity(q({ quantity: '350 g - kl. Glas' }), 'short')).toBe('350 g - kl. Glas');
  expect(formatQuantity(q({ quantity: '' }), 'long')).toBeNull();
  expect(formatQuantity(q({}), 'long')).toBeNull();
});

describe('quantityDefaults', () => {
  const e = (name: string, at: string, patch: Partial<Quantity>) => ({ name, at, ...q(patch) });

  test('the newest entry with weight or volume decides, per name ignoring case', () => {
    const defaults = quantityDefaults([
      e('Fischfond', '2026-01-01', { weight_g: 300 }),
      e('fischfond', '2026-03-01', { volume_ml: 500 }),
      e('Fischfond', '2026-05-01', {}),
    ]);
    expect(defaults).toEqual([{ name: 'fischfond', measure: 'volume', count_unit: null }]);
  });

  test('the newest entry with a count decides the unit', () => {
    const defaults = quantityDefaults([
      e('Gelee', '2026-03-01', { count: 1, count_unit: 'Glas' }),
      e('Gelee', '2026-01-01', { count: 2, count_unit: 'Portion' }),
    ]);
    expect(defaults).toEqual([{ name: 'gelee', measure: null, count_unit: 'Glas' }]);
  });

  test('defaultFor finds a name ignoring case and spaces', () => {
    const defaults = quantityDefaults([e('Fisch Fond', '2026-01-01', { volume_ml: 1 })]);
    expect(defaultFor(defaults, '  fisch   FOND ')?.measure).toBe('volume');
    expect(defaultFor(defaults, 'Gulasch')).toBeUndefined();
  });
});
