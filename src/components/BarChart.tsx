import type { MonthCount } from '../domain/consumption';
import { MONTH_LONG } from '../domain/consumptionText';

const WIDTH = 240;
const HEIGHT = 64;
const AXIS = 12;
const SLOT = WIDTH / 12;

/** Removals per month as small bars, with the month's first letter below each bar. */
export function BarChart({ months, label }: { months: MonthCount[]; label: string }) {
  const max = Math.max(1, ...months.map((m) => m.count));
  const area = HEIGHT - AXIS;
  return (
    <svg
      className="bar-chart"
      role="img"
      aria-label={`${label}: Entnahmen der letzten 12 Monate`}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
    >
      {months.map((m, i) => {
        const height = (m.count / max) * (area - 2);
        const name = MONTH_LONG[Number(m.month.slice(5, 7)) - 1];
        return (
          <g key={m.month}>
            <rect className="bar" x={i * SLOT + 3} y={area - height} width={SLOT - 6} height={height} rx={2}>
              <title>{`${name} ${m.month.slice(0, 4)}: ${m.count} ${m.count === 1 ? 'Entnahme' : 'Entnahmen'}`}</title>
            </rect>
            <text x={i * SLOT + SLOT / 2} y={HEIGHT - 2} textAnchor="middle">
              {name[0]}
            </text>
          </g>
        );
      })}
      <line className="bar-axis" x1={0} x2={WIDTH} y1={area} y2={area} />
    </svg>
  );
}
