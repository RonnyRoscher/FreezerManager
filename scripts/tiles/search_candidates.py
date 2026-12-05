"""Collect candidate photos from Wikimedia Commons for every tile key (one request per key).

Usage: python3 -I search_candidates.py terms.json OUT.json
Resumable: keys already in OUT.json are skipped. Waits as long as Commons asks (HTTP 429).
"""
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = 'https://commons.wikimedia.org/w/api.php'
UA = 'FreezerManagerTiles/1.0 (private household app; one-off image selection)'
ALLOWED = ('public domain', 'pd', 'cc0', 'cc by ', 'cc by-sa ', 'cc-by', 'cc-by-sa')


def context():
    cafile = os.environ.get('SSL_CERT_FILE') or '/root/.ccr/ca-bundle.crt'
    return ssl.create_default_context(cafile=cafile) if os.path.exists(cafile) else ssl.create_default_context()


CTX = context()


def get(params):
    url = API + '?' + urllib.parse.urlencode({**params, 'format': 'json', 'formatversion': '2'})
    while True:
        req = urllib.request.Request(url, headers={'User-Agent': UA})
        try:
            with urllib.request.urlopen(req, context=CTX, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                wait = int(e.headers.get('retry-after') or 30) + 3
                print(f'  429, waiting {wait}s', flush=True)
                time.sleep(wait)
                continue
            raise


def free(license_name):
    l = (license_name or '').lower()
    return l.startswith(ALLOWED) and 'nc' not in l.split() and '-nd' not in l and ' nd' not in l


def search(term):
    data = get({
        'action': 'query', 'generator': 'search', 'gsrsearch': f'{term} filetype:bitmap',
        'gsrnamespace': 6, 'gsrlimit': 12, 'prop': 'imageinfo',
        'iiprop': 'url|size|mime|extmetadata', 'iiurlwidth': 480,
        'iiextmetadatafilter': 'LicenseShortName|LicenseUrl|Artist',
    })
    out = []
    for page in sorted(data.get('query', {}).get('pages', []), key=lambda p: p.get('index', 99)):
        info = (page.get('imageinfo') or [{}])[0]
        meta = info.get('extmetadata', {})
        lic = meta.get('LicenseShortName', {}).get('value', '')
        if info.get('mime') not in ('image/jpeg', 'image/png') or not free(lic) or info.get('width', 0) < 640:
            continue
        out.append({
            'title': page['title'], 'thumb': info.get('thumburl'), 'license': lic,
            'width': info.get('width'), 'height': info.get('height'), 'page': info.get('descriptionurl'),
        })
    return out


def main(terms_path, out_path):
    terms = json.load(open(terms_path, encoding='utf-8'))
    out = json.load(open(out_path, encoding='utf-8')) if os.path.exists(out_path) else {}
    keys = [k for kind in ('categories', 'groups') for k in terms[kind]]
    lookup = {**terms['categories'], **terms['groups']}
    for key in keys:
        if key in out:
            continue
        found = search(lookup[key][1])
        out[key] = found
        json.dump(out, open(out_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(f'{key}: {len(found)}', flush=True)
        time.sleep(5)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
