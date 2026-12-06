"""Download the chosen Commons photos, crop them to 4:3 tiles and write the credits.

Usage: python3 -I fetch_tiles.py selection.json REPO_ROOT

selection.json: {"categories": {key: {"file": "File:…", "title": "Fisch"}}, "groups": {...}}
Optional "crop": "left" | "right" keeps that edge of a wide photo (e.g. the head of a fish).
Instead of "file", "own": "own/x.jpg" uses a photo of the household (path relative to the
selection file); it needs no credit.
Keys as in src/tiles/tileImages.ts. Writes public/tiles/*.webp and src/tiles/credits.json.
"""
import hashlib
import html
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from search_candidates import CTX, UA, free, get  # noqa: E402

SIZE = (480, 360)
MAX_BYTES = 40_000
SLUG = str.maketrans({'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss'})
PD_URL = 'https://creativecommons.org/publicdomain/mark/1.0/'


def slug(text):
    return re.sub(r'[^a-z0-9]+', '-', text.lower().translate(SLUG)).strip('-')


def file_name(kind, key):
    if kind == 'categories':
        return f'{slug(key)}.webp'
    category, group = key.rsplit('/', 1)
    return f'{slug(category)}--{slug(group)}.webp'


def plain(value):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', value or ''))).strip()


def image_info(titles):
    info = {}
    for i in range(0, len(titles), 40):
        data = get({
            'action': 'query', 'titles': '|'.join(titles[i:i + 40]), 'prop': 'imageinfo',
            'iiprop': 'url|extmetadata', 'iiurlwidth': 500,  # standard Commons thumb width; others are refused
            'iiextmetadatafilter': 'LicenseShortName|LicenseUrl|Artist|Credit',
        })
        for page in data['query']['pages']:
            info[page['title']] = page['imageinfo'][0]
        time.sleep(3)
    return info


def download(url):
    # thumb.wikimedia.org serves the same files as upload.wikimedia.org.
    url = url.split('?')[0].replace('thumb.wikimedia.org', 'upload.wikimedia.org')
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, context=CTX, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 5:
                raise
            time.sleep(int(e.headers.get('retry-after') or 20) + 3)


def tile(raw, crop='center'):
    """4:3 tile. Wide photos are cut at both sides unless `crop` keeps the left or right edge."""
    img = Image.open(io.BytesIO(raw)).convert('RGB')
    w, h = img.size
    target = SIZE[0] / SIZE[1]
    if w / h > target:
        nw = round(h * target)
        left = {'left': 0, 'right': w - nw}.get(crop, (w - nw) // 2)
        img = img.crop((left, 0, left + nw, h))
    else:
        nh = round(w / target)
        img = img.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    img = img.resize(SIZE, Image.LANCZOS)
    for quality in (78, 70, 62, 55, 48):
        buf = io.BytesIO()
        img.save(buf, 'WEBP', quality=quality, method=6)
        if buf.tell() <= MAX_BYTES:
            break
    return buf.getvalue()


def main(selection_path, root):
    selection = json.load(open(selection_path, encoding='utf-8'))
    titles = sorted({e['file'] for kind in ('categories', 'groups') for e in selection[kind].values() if 'file' in e})
    info = image_info(titles)
    out_dir = os.path.join(root, 'public', 'tiles')
    os.makedirs(out_dir, exist_ok=True)
    credits = {'categories': {}, 'groups': {}}
    for kind in ('categories', 'groups'):
        for key, entry in sorted(selection[kind].items()):
            if 'own' in entry:
                # The household's own photo (path relative to the selection file): no license to credit.
                name = file_name(kind, key)
                target = os.path.join(out_dir, name)
                source = os.path.join(os.path.dirname(os.path.abspath(selection_path)), entry['own'])
                if os.path.exists(target) and not os.environ.get('REFETCH'):
                    data = open(target, 'rb').read()
                else:
                    data = tile(open(source, 'rb').read(), entry.get('crop', 'center'))
                    open(target, 'wb').write(data)
                credits[kind][key] = {
                    'file': name,
                    'title': entry['title'],
                    'own': True,
                    'version': hashlib.sha1(data).hexdigest()[:8],
                }
                print(f'{key} -> {name} ({len(data) // 1024} KB, eigenes Foto)', flush=True)
                continue
            meta = info[entry['file']]
            ext = meta.get('extmetadata', {})
            license_name = ext.get('LicenseShortName', {}).get('value', '')
            if not free(license_name):
                raise SystemExit(f'{key}: license not allowed: {license_name}')
            name = file_name(kind, key)
            target = os.path.join(out_dir, name)
            if os.path.exists(target) and not os.environ.get('REFETCH'):
                data = open(target, 'rb').read()  # resume: keep tiles made by an earlier run
            else:
                data = tile(download(meta['thumburl']), entry.get('crop', 'center'))
                open(target, 'wb').write(data)
                time.sleep(1)
            license_short = 'Public domain' if license_name.lower() in ('public domain', 'pd') else license_name
            credits[kind][key] = {
                'file': name,
                'title': entry['title'],
                'author': plain(ext.get('Artist', {}).get('value')) or 'unbekannt',
                'license': license_short,
                'licenseUrl': ext.get('LicenseUrl', {}).get('value') or (PD_URL if license_short == 'Public domain' else meta['descriptionurl']),
                'sourceUrl': meta['descriptionurl'],
                'version': hashlib.sha1(data).hexdigest()[:8],
            }
            print(f'{key} -> {name} ({len(data) // 1024} KB, {license_short})', flush=True)
    with open(os.path.join(root, 'src', 'tiles', 'credits.json'), 'w', encoding='utf-8') as f:
        json.dump(credits, f, ensure_ascii=False, indent=2)
        f.write('\n')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
