import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  PLACEHOLDER_SRC,
  TILE_IMAGES,
  allTileImages,
  imageForCategory,
  imageForGroup,
  tileImageSrc,
  type ImageTables,
  type TileImage,
} from './tileImages';

const img = (file: string, title = file): TileImage => ({
  file,
  title,
  author: 'A',
  license: 'CC0',
  licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  sourceUrl: `https://commons.wikimedia.org/wiki/File:${file}`,
});

const tables: ImageTables = {
  categories: { fisch: img('fisch.webp'), 'suppen & soßen': img('suppen.webp') },
  groups: {
    'fisch/bach forelle': img('fisch--bachforelle.webp'),
    'geflügel/hühnchen': img('gefluegel--huehnchen.webp'),
  },
};

test('uses the photo of the group itself', () => {
  expect(imageForGroup('Fisch', 'Bach  Forelle', tables)?.file).toBe('fisch--bachforelle.webp');
});

test('falls back to a group of the same name in another category', () => {
  expect(imageForGroup('Suppen & Soßen', 'Hühnchen', tables)?.file).toBe('gefluegel--huehnchen.webp');
});

test('falls back to the category photo, then to nothing', () => {
  expect(imageForGroup('  FISCH ', 'Döbel', tables)?.file).toBe('fisch.webp');
  expect(imageForGroup('Pilze', 'Waldpilze', tables)).toBeNull();
  expect(imageForCategory('Pilze', tables)).toBeNull();
});

test('builds the photo URL or the placeholder', () => {
  expect(tileImageSrc(null)).toBe(PLACEHOLDER_SRC);
  expect(PLACEHOLDER_SRC.startsWith('data:image/svg+xml')).toBe(true);
  expect(tileImageSrc(img('fisch.webp'))).toMatch(/tiles\/fisch\.webp$/);
});

test('lists each photo once, by title', () => {
  const shared = img('pute.webp', 'Pute');
  const list = allTileImages({ categories: { b: img('b.webp', 'Brot') }, groups: { 'x/a': shared, 'x/b': shared } });
  expect(list.map((i) => i.title)).toEqual(['Brot', 'Pute']);
});

test('every registered photo exists and is credited with a free license', () => {
  for (const image of allTileImages(TILE_IMAGES)) {
    expect(fs.existsSync(path.resolve(__dirname, '../../public/tiles', image.file)), image.file).toBe(true);
    if (image.own) continue; // the household's own photo: nothing to credit
    for (const field of ['title', 'author', 'license', 'licenseUrl', 'sourceUrl'] as const) {
      expect(image[field], `${image.file} ${field}`).toBeTruthy();
    }
    expect(image.license).toMatch(/^(Public domain|CC0( 1\.0)?|CC BY(-SA)? \d\.\d.*)$/);
  }
});

test('finds same-name groups in categories whose name contains a slash', () => {
  const t: ImageTables = { categories: {}, groups: { 'marmelade/gelees/johannes beere': img('gelee.webp') } };
  expect(imageForGroup('Kompott', 'Johannes Beere', t)?.file).toBe('gelee.webp');
  expect(imageForGroup('Marmelade/Gelees', 'Johannes Beere', t)?.file).toBe('gelee.webp');
});

test('adds the photo version to the URL so changed photos bypass the cache', () => {
  expect(tileImageSrc({ ...img('fisch.webp'), version: 'ab12cd34' })).toMatch(/tiles\/fisch\.webp\?v=ab12cd34$/);
});

test('every registered photo has a version matching its file', () => {
  for (const image of allTileImages(TILE_IMAGES)) {
    const data = fs.readFileSync(path.resolve(__dirname, '../../public/tiles', image.file));
    const hash = crypto.createHash('sha1').update(data).digest('hex').slice(0, 8);
    expect(image.version, image.file).toBe(hash);
  }
});

describe('details of the entries', () => {
  const t: ImageTables = {
    categories: { geflügel: img('gefluegel.webp') },
    groups: {
      'geflügel/pute': img('pute.webp'),
      'geflügel/pute rollbraten': img('rollbraten.webp'),
      'geflügel/hühnchen': img('huehnchen.webp'),
    },
  };

  test('name and details together win over the name alone', () => {
    expect(imageForGroup('Geflügel', 'Pute', t, ['Rollbraten 2 kg'])?.file).toBe('rollbraten.webp');
  });

  test('details alone pick a photo when the name has none', () => {
    expect(imageForGroup('Geflügel', 'Reste', t, ['Hühnchen'])?.file).toBe('huehnchen.webp');
  });

  test('details without a photo change nothing', () => {
    expect(imageForGroup('Geflügel', 'Pute', t, ['aus dem Garten', null])?.file).toBe('pute.webp');
    expect(imageForGroup('Geflügel', 'Reste', t, ['aus dem Garten'])?.file).toBe('gefluegel.webp');
  });
});

describe('spelling variants of names', () => {
  const file = (category: string, name: string) => imageForGroup(category, name, TILE_IMAGES)?.file;
  const redcurrant = 'marmelade-gelees--rote-johannisbeere-marmelade.webp';

  test.each([
    'Rote Johannesbeermarmelade',
    'Rote Johannesbeer Marmelade',
    'Rote Johannesbeere Marmelade',
    'Rote Johannisbeere Marmelade',
    'Rote Johannesbeere & Stacelbeere Marmelade & Gelee',
  ])('%s → red currant jam', (name) => {
    expect(file('Marmelade/Gelees', name)).toBe(redcurrant);
  });

  test('word order and a typo: Marmelade Gelde Pflaume', () => {
    expect(file('Marmelade/Gelees', 'Marmelade Gelde Pflaume')).toBe('marmelade-gelees--gelbe-pflaumen-marmelade.webp');
  });

  test('compounds and their parts', () => {
    expect(file('Marmelade/Gelees', 'Marmelade Heidelbeere')).toBe('marmelade-gelees--heidelbeermarmelade.webp');
    expect(file('Kompott', 'Stachelbeere Kompott')).toBe('kompott--stachelbeerkompott.webp');
    expect(file('Geflügel', 'Putenrollbraten')).toMatch(/rollbraten\.webp$/);
    expect(file('Wein', 'Weißwein')).toBe('wein--weisswein.webp');
  });

  test('the most specific photo wins', () => {
    expect(file('Kompott', 'Heidelbeeren')).toBe('kompott--heidelbeeren.webp');
    expect(file('Kompott', 'Heidelbeerkompott')).toBe('kompott--heidelbeerkompott.webp');
  });

  test('short words are not found inside other words', () => {
    // „rot“ is in „Brot“, but a whole other word: the category photo stays.
    expect(file('Brot & Backwaren', 'Brot')).toBe('brot-backwaren.webp');
    expect(file('Wein', 'Rotwein')).toBe('wein--rotwein.webp');
    // „weiß“ and „wein“ must be two parts of the name, not the same one with a typo.
    expect(file('Gemüse', 'Weißkohl')).toBe('gemuese.webp');
  });
});

test('every group photo is found by its own name', () => {
  for (const [key, photo] of Object.entries(TILE_IMAGES.groups)) {
    const slash = key.lastIndexOf('/');
    const found = imageForGroup(key.slice(0, slash), photo.title, TILE_IMAGES);
    expect(found?.file, key).toBe(photo.file);
  }
});
