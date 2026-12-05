import { render, screen } from '@testing-library/react';
import { BarChart } from './BarChart';

const months = Array.from({ length: 12 }, (_, i) => ({
  month: `2026-${String(i + 1).padStart(2, '0')}`,
  count: i === 5 ? 3 : i === 6 ? 1 : 0,
}));

test('draws a bar per month with its value', () => {
  const { container } = render(<BarChart months={months} label="Bachforelle" />);
  const chart = screen.getByRole('img', { name: 'Bachforelle: Entnahmen der letzten 12 Monate' });
  expect(chart.querySelectorAll('rect.bar')).toHaveLength(12);
  const titles = [...container.querySelectorAll('title')].map((t) => t.textContent);
  expect(titles).toContain('Juni 2026: 3 Entnahmen');
  expect(titles).toContain('Juli 2026: 1 Entnahme');
  expect(titles).toContain('Januar 2026: 0 Entnahmen');
  expect([...chart.querySelectorAll('text')].map((t) => t.textContent).join('')).toBe('JFMAMJJASOND');
});

test('all-zero data renders without NaN', () => {
  const { container } = render(<BarChart months={months.map((m) => ({ ...m, count: 0 }))} label="Leer" />);
  expect(container.innerHTML).not.toContain('NaN');
});
