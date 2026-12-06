import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart } from '../components/BarChart';
import { useRepository } from '../data/RepositoryContext';
import { RemovalsUnavailableError } from '../data/repository';
import { buildConsumption, type CategoryConsumption, type GroupConsumption } from '../domain/consumption';
import { amountText, forecastText, perMonthText, restockText, unitText } from '../domain/consumptionText';
import type { CountUnit } from '../domain/quantity';
import { todayIso } from '../domain/dates';
import type { Category, ItemView, Removal } from '../domain/types';
import { LOAD_FAILED } from '../lib/messages';

const CATEGORY_KEY = 'fm.consumptionCategory';

type Data = { items: ItemView[]; removals: Removal[]; categories: Category[] };
type State = { kind: 'loading' } | { kind: 'ready'; data: Data } | { kind: 'unavailable' } | { kind: 'error' };

function loadCategory(): string {
  try {
    return sessionStorage.getItem(CATEGORY_KEY) ?? '';
  } catch {
    return '';
  }
}

type FiguresProps = Pick<GroupConsumption, 'stock' | 'perMonth' | 'forecast'> & { unit?: CountUnit };

function Figures({ stock, perMonth, forecast, unit = 'Portion' }: FiguresProps) {
  return (
    <p className="consumption-figures">
      <span>Bestand {unitText(stock, unit)}</span>
      {perMonth !== null && <span>{perMonthText(perMonth, unit)}</span>}
      <span className={`consumption-forecast forecast-${forecast.kind}`}>{forecastText(forecast)}</span>
    </p>
  );
}

function GroupRow({ group }: { group: GroupConsumption }) {
  const restock = restockText(group.restock, group.stock);
  return (
    <article className="consumption-group" aria-label={group.name}>
      <div className="consumption-text">
        <h3>{group.name}</h3>
        <Figures {...group} />
        {group.weight && <p className="consumption-amount">{amountText('Gewicht', group.weight)}</p>}
        {group.volume && <p className="consumption-amount">{amountText('Volumen', group.volume)}</p>}
        {restock && <p className="consumption-restock">{restock}</p>}
      </div>
      <BarChart months={group.months} label={group.name} />
    </article>
  );
}

function CategorySection({ category }: { category: CategoryConsumption }) {
  return (
    <section className="consumption-category" aria-label={category.name}>
      <div className="card consumption-summary">
        <div className="consumption-text">
          <h2>{category.name}</h2>
          <Figures {...category} />
        </div>
        <BarChart months={category.months} label={category.name} />
      </div>
      <div className="consumption-groups">
        {category.groups.map((g) => (
          <GroupRow key={g.key} group={g} />
        ))}
      </div>
    </section>
  );
}

/** Consumption per category and group, from the stock and the withdrawal log. */
export function ConsumptionPage() {
  const repo = useRepository();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [categoryKey, setCategoryKey] = useState(loadCategory);
  const today = todayIso();

  const load = useCallback(async () => {
    try {
      const [items, removals, categories] = await Promise.all([repo.listItems(), repo.listRemovals(), repo.listCategories()]);
      setState({ kind: 'ready', data: { items, removals, categories } });
    } catch (e) {
      setState(e instanceof RemovalsUnavailableError ? { kind: 'unavailable' } : { kind: 'error' });
    }
  }, [repo]);

  useEffect(() => {
    void load();
  }, [load]);

  const consumption = useMemo(
    () => (state.kind === 'ready' ? buildConsumption(state.data.items, state.data.removals, state.data.categories, today) : []),
    [state, today],
  );
  // A remembered category with nothing to show (other household, deleted) falls back to all.
  const selected = consumption.some((c) => c.key === categoryKey) ? categoryKey : '';
  const shown = consumption.filter((c) => !selected || c.key === selected);

  function chooseCategory(key: string) {
    setCategoryKey(key);
    try {
      sessionStorage.setItem(CATEGORY_KEY, key);
    } catch {
      // storage unavailable: the choice is just not kept
    }
  }

  return (
    <>
      <h1>Verbrauch</h1>
      {state.kind === 'loading' && <p className="status">Laden …</p>}
      {state.kind === 'unavailable' && <p className="status">Die Verbrauchsauswertung ist noch nicht eingerichtet.</p>}
      {state.kind === 'error' && (
        <div className="error-box">
          <p className="error">{LOAD_FAILED}</p>
          <button type="button" onClick={load}>
            Erneut versuchen
          </button>
        </div>
      )}
      {state.kind === 'ready' && (
        <>
          {state.data.removals.length === 0 && (
            <p className="status">Noch keine Entnahmen protokolliert. Ab jetzt wird jede Entnahme gezählt.</p>
          )}
          {consumption.length > 0 && (
            <div className="toolbar">
              <label>
                Kategorie
                <select value={selected} onChange={(e) => chooseCategory(e.target.value)}>
                  <option value="">Alle Kategorien</option>
                  {consumption.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {shown.map((c) => (
            <CategorySection key={c.key} category={c} />
          ))}
        </>
      )}
    </>
  );
}
