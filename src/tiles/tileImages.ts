import { normalizeKey } from '../domain/tiles';
import credits from './credits.json';
import { PLACEHOLDER_SRC } from './placeholder';

export { PLACEHOLDER_SRC };

/** A Commons photo in `public/tiles/` with what its license requires us to show. */
export type CommonsImage = {
  file: string;
  title: string;
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
  /** Short content hash; part of the URL so a changed photo is not served from the cache. */
  version?: string;
  own?: undefined;
};

/** A photo the household provided itself; nothing to credit. */
export type OwnImage = { file: string; title: string; version?: string; own: true };

export type TileImage = CommonsImage | OwnImage;

/** Keys: category `normalizeKey(category)`, group `${normalizeKey(category)}/${normalizeKey(group)}`. */
export type ImageTables = { categories: Record<string, TileImage>; groups: Record<string, TileImage> };

export const TILE_IMAGES: ImageTables = credits as ImageTables;

export function tileImageSrc(image: TileImage | null): string {
  if (!image) return PLACEHOLDER_SRC;
  const url = `${import.meta.env.BASE_URL}tiles/${image.file}`;
  return image.version ? `${url}?v=${image.version}` : url;
}

export function imageForCategory(category: string, tables: ImageTables = TILE_IMAGES): TileImage | null {
  return tables.categories[normalizeKey(category)] ?? null;
}

/** Own photo → photo of a group with the same name elsewhere → category photo → none. */
export function imageForGroup(category: string, group: string, tables: ImageTables = TILE_IMAGES): TileImage | null {
  const groupKey = normalizeKey(group);
  const own = tables.groups[`${normalizeKey(category)}/${groupKey}`];
  if (own) return own;
  const sameName = Object.keys(tables.groups).find((key) => key.endsWith(`/${groupKey}`));
  return (sameName ? tables.groups[sameName] : null) ?? imageForCategory(category, tables);
}

/** Every photo once, sorted by title (for the credits page). */
export function allTileImages(tables: ImageTables = TILE_IMAGES): TileImage[] {
  const byFile = new Map<string, TileImage>();
  for (const image of [...Object.values(tables.categories), ...Object.values(tables.groups)]) byFile.set(image.file, image);
  return [...byFile.values()].sort((a, b) => a.title.localeCompare(b.title, 'de'));
}

/** The photos the credits page lists: all but the household's own. */
export function creditedImages(images: TileImage[]): CommonsImage[] {
  return images.filter((image): image is CommonsImage => !image.own);
}
