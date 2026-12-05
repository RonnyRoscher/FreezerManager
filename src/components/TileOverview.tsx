import { Fragment, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { formatDate } from '../domain/dates';
import { buildTiles, type CategoryTile, type GroupTile } from '../domain/tiles';
import type { ItemView } from '../domain/types';
import { PLACEHOLDER_SRC, imageForCategory, imageForGroup, tileImageSrc } from '../tiles/tileImages';
import { ItemRow } from './ItemRow';

function showPlaceholder(e: SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  if (img.getAttribute('src') !== PLACEHOLDER_SRC) img.setAttribute('src', PLACEHOLDER_SRC);
}

function TilePhoto({ src }: { src: string }) {
  return <img className="tile-photo" src={src} alt="" loading="lazy" onError={showPlaceholder} />;
}

function CategoryButton({ tile, open, onToggle }: { tile: CategoryTile; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="tile" aria-expanded={open} onClick={onToggle}>
      <TilePhoto src={tileImageSrc(imageForCategory(tile.category.name))} />
      <span className="tile-body">
        <span className="tile-name">{tile.category.name}</span> <span className="count">{tile.count}</span>
        {tile.overdue > 0 && <span className="tile-badge badge-overdue">● {tile.overdue} überfällig</span>}
        {tile.soon > 0 && <span className="tile-badge badge-soon">● {tile.soon} bald fällig</span>}
      </span>
    </button>
  );
}

function GroupButton({ category, group, open, onToggle }: { category: string; group: GroupTile; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="tile" aria-expanded={open} onClick={onToggle}>
      <TilePhoto src={tileImageSrc(imageForGroup(category, group.name))} />
      <span className="tile-body">
        <span className="tile-name">{group.name}</span> <span className="count">{group.count}</span>
        <span className={`tile-date status-${group.status}`}>ältestes: {formatDate(group.oldest)}</span>
      </span>
    </button>
  );
}

/** Category tiles that open into group tiles, which open into the list of their entries. */
const OPEN_KEY = 'fm.tilesOpen';
type OpenTiles = { category: string | null; group: string | null };

/** The open tiles survive a visit to an entry (per tab), so going back shows them again. */
function loadOpen(): OpenTiles {
  try {
    const saved = JSON.parse(sessionStorage.getItem(OPEN_KEY) ?? 'null') as Partial<OpenTiles> | null;
    return { category: saved?.category ?? null, group: saved?.group ?? null };
  } catch {
    return { category: null, group: null };
  }
}

export function TileOverview({ items, today }: { items: ItemView[]; today: string }) {
  const tiles = buildTiles(items, today);
  const [open, setOpen] = useState<OpenTiles>(loadOpen);
  const openCategory = open.category;
  const openGroup = open.group;
  const listRef = useRef<HTMLDivElement>(null);
  const scrollToList = useRef(false);

  useEffect(() => {
    try {
      sessionStorage.setItem(OPEN_KEY, JSON.stringify(open));
    } catch {
      // storage unavailable: the tiles just start closed next time
    }
  }, [open]);

  useEffect(() => {
    if (scrollToList.current && listRef.current) {
      scrollToList.current = false;
      listRef.current.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
  });

  function toggleCategory(id: string) {
    setOpen((current) => ({ category: current.category === id ? null : id, group: null }));
  }

  function toggleGroup(key: string) {
    setOpen((current) => {
      const opening = current.group !== key;
      scrollToList.current = opening;
      return { ...current, group: opening ? key : null };
    });
  }

  return (
    <div className="tile-grid">
      {tiles.map((tile) => {
        const open = tile.category.id === openCategory;
        const group = open ? tile.groups.find((g) => g.key === openGroup) : undefined;
        return (
          <Fragment key={tile.category.id}>
            <CategoryButton tile={tile} open={open} onToggle={() => toggleCategory(tile.category.id)} />
            {open && (
              <section className="tile-groups" aria-label={tile.category.name}>
                <div className="tile-grid">
                  {tile.groups.map((g) => (
                    <GroupButton
                      key={g.key}
                      category={tile.category.name}
                      group={g}
                      open={g === group}
                      onToggle={() => toggleGroup(g.key)}
                    />
                  ))}
                </div>
                {group && (
                  <div className="item-list tile-items" role="group" aria-label={group.name} ref={listRef}>
                    {group.items.map((item) => (
                      <ItemRow key={item.id} item={item} today={today} />
                    ))}
                  </div>
                )}
              </section>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
