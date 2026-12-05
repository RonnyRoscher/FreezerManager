# Kachelansicht Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Third overview mode „Kacheln“: category tiles with photo, count and expiry markers; expandable group tiles (name without numbers) with photo, count and oldest date; expandable item lists; built-in Wikimedia photos with a credits page.

**Architecture:** Pure domain functions build the tile tree from the already-loaded `ItemView[]` (`src/domain/tiles.ts`). A static image registry (`src/tiles/tileImages.ts` + generated `src/tiles/credits.json`) maps normalized names to WebP files in `public/tiles/` with a fallback chain. A `TileOverview` component renders it inside `OverviewPage`. Photos are chosen and processed once with a Python helper script (not an app dependency) and reviewed by the user before they are committed.

**Tech Stack:** React 18 + TypeScript, Vite + vite-plugin-pwa (Workbox), Vitest + Testing Library; Python 3 + Pillow for the one-off photo processing.

**Spec:** `docs/superpowers/specs/2026-12-05-tile-overview-design.md`

## Global Constraints

- UI text German, exactly as given in this plan and the spec.
- No database changes; no new runtime dependencies.
- Photo URLs must respect the Vite base path: `${import.meta.env.BASE_URL}tiles/<file>`.
- Photos are **not** precached: `globPatterns` stays `['**/*.{js,css,html,png,svg}']` (no `webp`); add Workbox `runtimeCaching` `CacheFirst` for `/tiles/*.webp`.
- Photos: Wikimedia Commons, license Public Domain, CC0, CC BY or CC BY-SA only; 480 × 360 px WebP, ≤ ~40 KB; ASCII file names.
- Group key = `groupName(name).toLowerCase()`, grouped per category. Expiry status via the existing `expiryStatus(frozen_at, category.max_months, today)`.
- At most one category and one group open at a time.
- Commit footer on every commit:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01TGYeHyvAK1tsa8fbFyFwNR`.
- Never put a person's e-mail or name into requests to Wikimedia (generic User-Agent).

## Review Focus

1. A name made only of numbers („2026“) or with digit-words in the middle – must still form a sensible group (original name / „Pute Halsfleisch“).
2. Same group name with different case or spacing („Hühnchen“, „hühnchen “) – one group, shown in the oldest entry's spelling.
3. A category or group without a photo, or a photo that fails to load (offline) – tile shows the fallback, never a broken image.
4. Filter/search that removes all items of the open category – the category disappears and nothing stays „open“ invisibly; changing the filter must not crash.
5. Very long group names on a narrow phone – text wraps/clips inside the tile without breaking the grid.

---

### Task 1: Tile tree domain logic

**Files:**
- Create: `src/domain/tiles.ts`
- Test: `src/domain/tiles.test.ts`

**Interfaces:**
- Produces:
  - `groupName(name: string): string`
  - `normalizeKey(text: string): string` – lower case, trimmed, inner whitespace collapsed to one space.
  - `type GroupTile = { key: string; name: string; count: number; oldest: string; status: ExpiryStatus; items: ItemView[] }` – `items` sorted with `sortByAge`, `oldest` = `frozen_at` of the first, `status` of the oldest item.
  - `type CategoryTile = { category: Category; count: number; overdue: number; soon: number; groups: GroupTile[] }`
  - `buildTiles(items: ItemView[], today: string): CategoryTile[]` – categories by name (`localeCompare(…, 'de')`), groups by `oldest` then name (`'de'`). `key` = `normalizeKey(groupName(name))`.

- [ ] **Step 1: Write failing tests** (use `makeItem` from `src/test/fixtures.ts`, `meat`/`veg` categories):
  - `groupName`: `'Bachforelle 8/26'` → `'Bachforelle'`; `'Pute 06/26 Halsfleisch'` → `'Pute Halsfleisch'`; `'Roher Rogen 05/26'` → `'Roher Rogen'`; `'Brennnessel  Spinat'` → `'Brennnessel Spinat'`; `'500g Hack'` → `'Hack'`; `'2026'` → `'2026'`; `'  12/25  '` → `'12/25'`.
  - `buildTiles` groups `'Bachforelle 8/26'` (frozen 2026-03-01) and `'bachforelle 7/13'` (2026-01-10) into one group: `name` `'bachforelle'`, `count` 2, `oldest` `'2026-01-10'`.
  - Same name in two categories → two separate groups in two category tiles.
  - Groups sorted by oldest date: in one category `'Stör'` (2026-05-01) and `'Döbel'` (2026-02-01) → order `['Döbel', 'Stör']`.
  - Counts with `today = '2026-12-05'` and `meat.max_months = 6`: items frozen 2026-01-01 (overdue), 2026-06-20 (soon: ≥ 5 months), 2026-11-01 (ok) → `count` 3, `overdue` 1, `soon` 1; group `status` = status of its oldest item.
  - Empty input → `[]`.
- [ ] **Step 2: Run** `npx vitest run src/domain/tiles.test.ts` – expect FAIL (module missing).
- [ ] **Step 3: Implement** in `src/domain/tiles.ts`, reusing `sortByAge` from `./overview` and `expiryStatus` from `./expiry`. `groupName`: split on whitespace, drop words matching `/\d/`, join with single spaces; if empty return `name.trim()`.
- [ ] **Step 4: Run** the test file – PASS; then `npx vitest run` – all green.
- [ ] **Step 5: Commit** `feat: build category and group tiles from items`.

### Task 2: Image registry with fallback

**Files:**
- Create: `src/tiles/tileImages.ts`, `src/tiles/credits.json` (initially `{ "categories": {}, "groups": {} }`), `src/tiles/placeholder.ts`
- Test: `src/tiles/tileImages.test.ts`

**Interfaces:**
- Consumes: `normalizeKey` (Task 1).
- Produces:
  - `type TileImage = { file: string; title: string; author: string; license: string; licenseUrl: string; sourceUrl: string }` (`file` = name inside `public/tiles/`).
  - `type ImageTables = { categories: Record<string, TileImage>; groups: Record<string, TileImage> }` – keys: category `normalizeKey(category)`; group `` `${normalizeKey(category)}/${normalizeKey(group)}` ``.
  - `TILE_IMAGES: ImageTables` – loaded from `credits.json`.
  - `PLACEHOLDER_SRC: string` – inline SVG data URL (stylized snowflake, neutral colors) in `placeholder.ts`.
  - `tileImageSrc(image: TileImage | null): string` – `${import.meta.env.BASE_URL}tiles/${file}` or `PLACEHOLDER_SRC`.
  - `imageForCategory(category: string, tables = TILE_IMAGES): TileImage | null`
  - `imageForGroup(category: string, group: string, tables = TILE_IMAGES): TileImage | null` – order: own `category/group` → any key ending in `/${normalizeKey(group)}` (first in key order) → `imageForCategory(category)` → `null`.
  - `allTileImages(tables = TILE_IMAGES): TileImage[]` – distinct by `file`, sorted by `title` (`'de'`).

- [ ] **Step 1: Write failing tests** with a hand-made `ImageTables`:
  - own group image wins; `'Suppen & Soßen'/'Hühnchen'` without own entry but with `'geflügel/hühnchen'` → that image; unknown group → category image; unknown category → `null`; keys are case/space-insensitive (`'  FISCH '`, `'Bach forelle'` vs `'bach  forelle'`).
  - `tileImageSrc(null)` starts with `data:image/svg+xml`; `tileImageSrc(img)` ends with `tiles/<file>`.
  - Registry integrity over the real `TILE_IMAGES`: every entry's `file` exists in `public/tiles/` (use `fs.existsSync` with `path.resolve(__dirname, '../../public/tiles', file)`), and `title`, `author`, `license`, `licenseUrl`, `sourceUrl` are non-empty; `license` is one of `Public domain`, `CC0`, `CC BY …`, `CC BY-SA …` (regex `/^(Public domain|CC0( 1\.0)?|CC BY(-SA)? \d\.\d.*)$/`).
- [ ] **Step 2: Run** – FAIL.
- [ ] **Step 3: Implement.** Allow `resolveJsonModule` if not already set in `tsconfig.json`.
- [ ] **Step 4: Run** test file and full suite – PASS.
- [ ] **Step 5: Commit** `feat: tile image registry with fallback`.

### Task 3: Tile view on the overview page

**Files:**
- Create: `src/components/TileOverview.tsx`
- Modify: `src/pages/OverviewPage.tsx` (mode `'tiles'`), `src/styles.css`, `vite.config.ts`, `src/data/demoRepository.ts`
- Test: `src/pages/OverviewPage.test.tsx`, `src/data/demoRepository.test.ts`

**Interfaces:**
- Consumes: `buildTiles`, `CategoryTile`, `GroupTile` (Task 1); `imageForCategory`, `imageForGroup`, `tileImageSrc`, `PLACEHOLDER_SRC` (Task 2); `ItemRow`, `formatDate`.
- Produces: `TileOverview({ items, today }: { items: ItemView[]; today: string })`.

Behavior and copy:
- Segmented control gets a third button **„Kacheln“**; `Mode = 'category' | 'age' | 'tiles'`; `loadMode` accepts `'tiles'` from `fm.overviewMode`.
- Category tile = `<button aria-expanded>` with accessible name starting with the category name; shows `<img alt="">`, name, count (`.count`), and when > 0: „● N überfällig“ (`.badge-overdue`), „● N bald fällig“ (`.badge-soon`).
- Opening a category renders, directly after its tile row, a `<section aria-label="<Kategorie>">` (full grid width) with group tiles; only one category open; tapping the open one closes it.
- Group tile = `<button aria-expanded>` showing photo, name, count (the number alone in `.count`), and „ältestes: dd.mm.yyyy“ (`formatDate`) with class `status-overdue`/`status-soon`/`status-ok`.
- Opening a group shows below the group grid `<div className="item-list" aria-label="<Gruppe>">` with one `ItemRow` per item; only one group open; switching category closes the group.
- Open category/group are tracked by id/key; if the open category or group is no longer in the current tiles (filter changed), treat it as closed.
- `<img>`: `src={tileImageSrc(image)}`, `loading="lazy"`, `onError` swaps to `PLACEHOLDER_SRC` once.
- CSS: responsive grid `grid-template-columns: repeat(auto-fill, minmax(140px, 1fr))`; image `aspect-ratio: 4 / 3; object-fit: cover`; names wrap (`overflow-wrap: anywhere`), max two lines.
- `vite.config.ts`: `runtimeCaching: [{ urlPattern: /\/tiles\/.*\.webp$/, handler: 'CacheFirst', options: { cacheName: 'tile-images', expiration: { maxEntries: 200, maxAgeSeconds: 31536000 } } }]`.
- Demo data: add Fisch category (`max_months: 4`) and items „Bachforelle 8/26“, „Bachforelle 7/13“, „Stör 11/26“, „Pute 06/26 Halsfleisch“ (in Fleisch). Fix demo item ids so they stay valid UUIDs for n ≥ 10 (`String(n).padStart(12, '0')` for the last block) and give every item a distinct 4-character short code.

- [ ] **Step 1: Write failing page tests** (seed with `ItemInput`s like the existing tests; add a `fish` category in the test via the repository or fixtures as needed):
  - clicking „Kacheln“ shows a category button „Fleisch …“ with count; reload keeps „Kacheln“ (`localStorage`).
  - Fleisch tile shows „● 1 überfällig“ for an item 7 months old (max 6).
  - clicking Fleisch → region „Fleisch“ with group buttons; „Bachforelle 8/26“ + „Bachforelle 7/13“ appear as one group „Bachforelle“ with count 2 and „ältestes: <date>“.
  - clicking another category closes the first (`aria-expanded="false"`, region gone).
  - clicking a group shows its item links (names „Bachforelle 8/26“, „Bachforelle 7/13“), oldest first; clicking again hides them.
  - search filter „Stör“ leaves only the matching category tile.
  - an image `error` event replaces `src` with the placeholder (`fireEvent.error(img)`).
  - demo repository: items have unique ids matching a UUID regex and unique short codes.
- [ ] **Step 2: Run** – FAIL.
- [ ] **Step 3: Implement** component, page mode, CSS, Workbox config, demo data.
- [ ] **Step 4: Run** `npx vitest run` and `npm run build` – green; check `dist/sw.js` does not list any `.webp`.
- [ ] **Step 5: Commit** `feat: tile view on the overview page`.

### Task 4: Credits page

**Files:**
- Create: `src/pages/CreditsPage.tsx`
- Modify: `src/App.tsx` (route `bildnachweise` inside the authenticated layout), `src/pages/SettingsPage.tsx` (link)
- Test: `src/pages/CreditsPage.test.tsx`, `src/pages/SettingsPage.test.tsx`

**Interfaces:**
- Consumes: `allTileImages`, `tileImageSrc`, `TileImage` (Task 2).
- Produces: `CreditsPage({ images = allTileImages() }: { images?: TileImage[] })`.

Copy:
- Heading „Bildnachweise“; intro „Fotos von Wikimedia Commons, für die App verkleinert und zugeschnitten.“
- Per photo: small thumbnail, title, „von <author>“, license as link to `licenseUrl`, „Quelle“ as link to `sourceUrl` (both `target="_blank" rel="noreferrer"`).
- Empty list: „Noch keine Fotos hinterlegt.“
- Settings page: at the bottom a link „Bildnachweise“ to `#/bildnachweise`.

- [ ] **Step 1: Failing tests**: page with two given images lists both titles, authors, license links with correct `href`; empty list text; settings page has link „Bildnachweise“ navigating to the page (`renderApp('#/settings')`, click, heading appears).
- [ ] **Step 2: Run** – FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** full suite and build – green.
- [ ] **Step 5: Commit** `feat: image credits page`.

### Task 5: Photos (controller task, needs the user)

Not for a subagent: needs web access to Wikimedia Commons, judgement on photos, and the user's approval.

**Files:**
- Create: `scripts/tiles/selection.json` (key → Commons file title), `scripts/tiles/fetch_tiles.py`, `scripts/tiles/README.md` (how to add a photo later)
- Create/overwrite: `public/tiles/*.webp`, `src/tiles/credits.json`

- [ ] **Step 1:** For every key in the spec's photo list (17 categories, 46 groups), search Commons (API `action=query&list=search&srnamespace=6`, ≤ 1 request/s, generic User-Agent `FreezerManagerTiles/1.0`) and record the chosen file title in `selection.json` under `categories`/`groups` with the registry keys from Task 2.
- [ ] **Step 2:** `fetch_tiles.py` (run with `python3 -I`): for each entry fetch `prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=960`, reject licenses outside the allowed list, download the thumbnail, center-crop to 4:3, resize to 480 × 360, save WebP (quality ≈ 75, ≤ 40 KB, lower quality if larger), ASCII file name `<category-slug>--<group-slug>.webp` / `<category-slug>.webp`, and write `src/tiles/credits.json` (author from `Artist` with HTML stripped, `LicenseShortName`, `LicenseUrl` (PD/CC0 without URL → `https://creativecommons.org/publicdomain/zero/1.0/` resp. the Commons page), `sourceUrl` = `descriptionurl`, `title` = German display name).
- [ ] **Step 3:** Build a contact sheet (grid of all photos with their key) as JPEG in the scratchpad and send it to the user for review; replace rejected photos and repeat.
- [ ] **Step 4:** Run `npx vitest run` (registry integrity test) and `npm run build`.
- [ ] **Step 5: Commit** `feat: tile photos from Wikimedia Commons`.
