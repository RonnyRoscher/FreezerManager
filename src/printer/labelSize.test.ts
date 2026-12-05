import { LABEL_SIZE_OPTIONS, loadLabelSize, saveLabelSize } from './labelSize';

test('defaults to the size the printer reports', () => {
  expect(loadLabelSize()).toBeNull();
});

test('stores a fixed size and goes back to automatic', () => {
  saveLabelSize({ lengthMm: 40, widthMm: 30 });
  expect(loadLabelSize()).toEqual({ lengthMm: 40, widthMm: 30 });
  saveLabelSize(null);
  expect(loadLabelSize()).toBeNull();
});

test('ignores garbage in storage', () => {
  localStorage.setItem('fm.labelSize', 'x');
  expect(loadLabelSize()).toBeNull();
  localStorage.setItem('fm.labelSize', '{"lengthMm":0,"widthMm":30}');
  expect(loadLabelSize()).toBeNull();
});

test('offers 40 × 30 and 50 × 30 mm', () => {
  expect(LABEL_SIZE_OPTIONS).toEqual([
    { lengthMm: 40, widthMm: 30 },
    { lengthMm: 50, widthMm: 30 },
  ]);
});
