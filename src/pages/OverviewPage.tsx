import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigationType } from 'react-router-dom';
import { ItemRow } from '../components/ItemRow';
import { TileOverview } from '../components/TileOverview';
import { useRepository } from '../data/RepositoryContext';
import { todayIso } from '../domain/dates';
import { filterItems, groupByCategory, sortByAge } from '../domain/overview';
import type { Freezer, ItemView } from '../domain/types';
import { LOAD_FAILED } from '../lib/messages';

type Mode = 'category' | 'age' | 'tiles';
const MODE_KEY = 'fm.overviewMode';
const SCROLL_KEY = 'fm.overviewScroll';

/** The tiles are the start view; another chosen view is kept only until the app is closed. */
function loadMode(): Mode {
  let saved: string | null = null;
  try {
    saved = sessionStorage.getItem(MODE_KEY);
  } catch {
    // storage unavailable: start with the tiles
  }
  return saved === 'age' || saved === 'category' ? saved : 'tiles';
}

export function OverviewPage() {
  const repo = useRepository();
  const [items, setItems] = useState<ItemView[] | null>(null);
  const [freezers, setFreezers] = useState<Freezer[]>([]);
  const [error, setError] = useState(false);
  const [mode, setMode] = useState<Mode>(loadMode);
  const [freezerId, setFreezerId] = useState('');
  const [query, setQuery] = useState('');
  const today = todayIso();
  const navigationType = useNavigationType();
  const restoreScroll = useRef(navigationType === 'POP');

  // Remember where the list was scrolled to when leaving, e.g. to open an entry. Tracked while
  // scrolling: when leaving, a shorter entry page may already have pulled the window up.
  useEffect(() => {
    let lastScrollY = window.scrollY;
    const remember = () => {
      lastScrollY = window.scrollY;
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => {
      window.removeEventListener('scroll', remember);
      try {
        sessionStorage.setItem(SCROLL_KEY, String(lastScrollY));
      } catch {
        // storage unavailable
      }
    };
  }, []);

  // Coming back (browser or device back button): scroll to where it was once the items are shown.
  useLayoutEffect(() => {
    if (!restoreScroll.current || items === null) return;
    restoreScroll.current = false;
    let saved = NaN;
    try {
      saved = Number(sessionStorage.getItem(SCROLL_KEY));
    } catch {
      // storage unavailable
    }
    if (saved > 0) window.scrollTo(0, saved);
  }, [items]);

  const load = useCallback(async () => {
    try {
      const [i, f] = await Promise.all([repo.listItems(), repo.listFreezers()]);
      setItems(i);
      setFreezers(f);
      setError(false);
    } catch {
      setError(true);
    }
  }, [repo]);

  useEffect(() => {
    load();
    // Live events missed while the device slept or was offline are not replayed.
    const reloadIfVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', reloadIfVisible);
    window.addEventListener('online', load);
    const unsubscribe = repo.subscribeItems(load);
    return () => {
      document.removeEventListener('visibilitychange', reloadIfVisible);
      window.removeEventListener('online', load);
      unsubscribe();
    };
  }, [repo, load]);

  const visible = useMemo(
    () => filterItems(items ?? [], { freezerId: freezerId || undefined, query }),
    [items, freezerId, query],
  );

  function chooseMode(next: Mode) {
    setMode(next);
    try {
      sessionStorage.setItem(MODE_KEY, next);
    } catch {
      // storage unavailable: the view is just not kept
    }
  }

  return (
    <>
      <h1>Übersicht</h1>
      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Ansicht">
          <button type="button" aria-pressed={mode === 'category'} onClick={() => chooseMode('category')}>
            nach Kategorie
          </button>
          <button type="button" aria-pressed={mode === 'age'} onClick={() => chooseMode('age')}>
            nach Alter
          </button>
          <button type="button" aria-pressed={mode === 'tiles'} onClick={() => chooseMode('tiles')}>
            Kacheln
          </button>
        </div>
        <label>
          Gerät
          <select value={freezerId} onChange={(e) => setFreezerId(e.target.value)}>
            <option value="">Alle Geräte</option>
            {freezers.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Suche
          <input type="search" value={query} placeholder="Name, Details, Code" onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>

      {error && (
        <div className="error-box">
          <p className="error">{LOAD_FAILED}</p>
          <button type="button" onClick={load}>
            Erneut versuchen
          </button>
        </div>
      )}
      {!error && items === null && <p className="status">Laden …</p>}
      {!error && items?.length === 0 && <p className="status">Noch nichts eingefroren.</p>}
      {!error && items && items.length > 0 && visible.length === 0 && (
        <p className="status">Keine Treffer.</p>
      )}

      {mode === 'tiles' ? (
        <TileOverview items={visible} today={today} />
      ) : mode === 'age' ? (
        <div className="item-list">
          {sortByAge(visible).map((item) => (
            <ItemRow key={item.id} item={item} today={today} />
          ))}
        </div>
      ) : (
        groupByCategory(visible).map(({ category, items: group }) => (
          <section key={category.id} aria-label={category.name}>
            <h2>
              {category.name} <span className="count">{group.length}</span>
            </h2>
            <div className="item-list">
              {group.map((item) => (
                <ItemRow key={item.id} item={item} today={today} />
              ))}
            </div>
          </section>
        ))
      )}
    </>
  );
}
