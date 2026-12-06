import { normalizeKey } from '../domain/tiles';
import { containsAll, photoTokens, prepareText } from './nameMatch';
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

const tokenCache = new Map<string, string[]>();
function tokensOf(name: string): string[] {
  let tokens = tokenCache.get(name);
  if (!tokens) tokenCache.set(name, (tokens = photoTokens(name)));
  return tokens;
}

/**
 * Photo for a group tile. A group photo fits when everything its name says occurs in the
 * group's name, alone or together with the details of one of its entries, in any order,
 * spelling or compound („Rote Johannesbeermarmelade“ → „rote johannisbeere marmelade“).
 * The most specific fitting photo wins (most, then longest words), on a tie the one of the
 * own category; without any,
 * the category photo, else none.
 */
export function imageForGroup(
  category: string,
  group: string,
  tables: ImageTables = TILE_IMAGES,
  details: (string | null)[] = [],
): TileImage | null {
  const categoryKey = normalizeKey(category);
  const texts = [group, ...details.filter((d): d is string => Boolean(d?.trim())).map((d) => `${group} ${d}`)].map(
    prepareText,
  );
  let best: { photo: TileImage; score: number; own: boolean } | null = null;
  for (const [key, photo] of Object.entries(tables.groups)) {
    const slash = key.lastIndexOf('/');
    const tokens = tokensOf(key.slice(slash + 1));
    if (tokens.length === 0 || !texts.some((text) => containsAll(text, tokens))) continue;
    const own = key.slice(0, slash) === categoryKey;
    // More words fit, then longer words („Halsfleisch“ over „Hals“), then the own category.
    const score = tokens.length * 1000 + tokens.join('').length;
    if (!best || score > best.score || (score === best.score && own && !best.own)) best = { photo, score, own };
  }
  return best?.photo ?? imageForCategory(category, tables);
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
