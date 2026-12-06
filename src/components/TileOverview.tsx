import { Fragment, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { useNavigationType } from 'react-router-dom';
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
      <TilePhoto src={tileImageSrc(imageForGroup(category, group.name, undefined, group.items.map((i) => i.details)))} />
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

/** Room kept free for the bottom navigation on phones, and a small gap above the tile. */
const NAV_SPACE = 88;
const GAP = 8;

/**
 * Scrolls so an open tile and what it opened (group tiles, list of entries) are visible, the
 * tile above them. Content longer than the screen starts right below the tile at the top.
 */
function reveal(tile: Element | null | undefined, content: HTMLElement, behavior: ScrollBehavior) {
  if (!tile) return;
  const top = tile.getBoundingClientRect().top;
  const bottom = content.getBoundingClientRect().bottom;
  const room = window.innerHeight - NAV_SPACE;
  if (top >= 0 && bottom <= room) return;
  const delta = bottom - top + GAP <= room ? bottom - room : top - GAP;
  window.scrollBy({ top: delta, behavior });
}

/** The open group tile above a list of entries. */
function groupTileOf(list: HTMLElement) {
  return list.parentElement?.querySelector('.tile[aria-expanded="true"]');
}

export function TileOverview({ items, today }: { items: ItemView[]; today: string }) {
  const tiles = buildTiles(items, today);
  const [open, setOpen] = useState<OpenTiles>(loadOpen);
  const openCategory = open.category;
  const openGroup = open.group;
  const listRef = useRef<HTMLDivElement>(null);
  const scrollToList = useRef(false);
  const groupsRef = useRef<HTMLElement>(null);
  const scrollToGroups = useRef(false);
  // Back from an entry: make sure the open group is in view again once it is shown.
  const revealOnReturn = useRef(useNavigationType() === 'POP' && open.group !== null);

  useEffect(() => {
    try {
      sessionStorage.setItem(OPEN_KEY, JSON.stringify(open));
    } catch {
      // storage unavailable: the tiles just start closed next time
    }
  }, [open]);

  useEffect(() => {
    const groups = groupsRef.current;
    if (scrollToGroups.current && groups) {
      scrollToGroups.current = false;
      reveal(groups.previousElementSibling, groups, 'smooth');
    }
    const list = listRef.current;
    if (!list) return;
    if (scrollToList.current) {
      scrollToList.current = false;
      reveal(groupTileOf(list), list, 'smooth');
    } else if (revealOnReturn.current) {
      revealOnReturn.current = false;
      // After the overview has restored the previous scroll position.
      requestAnimationFrame(() => reveal(groupTileOf(list), list, 'auto'));
    }
  });

  function toggleCategory(id: string) {
    setOpen((current) => {
      const opening = current.category !== id;
      scrollToGroups.current = opening;
      return { category: opening ? id : null, group: null };
    });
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
              <section className="tile-groups" aria-label={tile.category.name} ref={groupsRef}>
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
