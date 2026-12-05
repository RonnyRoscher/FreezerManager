import { Fragment, useState, type SyntheticEvent } from 'react';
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
export function TileOverview({ items, today }: { items: ItemView[]; today: string }) {
  const tiles = buildTiles(items, today);
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);

  function toggleCategory(id: string) {
    setOpenCategory((current) => (current === id ? null : id));
    setOpenGroup(null);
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
                      onToggle={() => setOpenGroup((current) => (current === g.key ? null : g.key))}
                    />
                  ))}
                </div>
                {group && (
                  <div className="item-list" role="group" aria-label={group.name}>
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
