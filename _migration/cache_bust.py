#!/usr/bin/env python3
"""
Reinvention Works - cache busting for files in /assets/.

netlify.toml lets browsers keep /assets/ files for 30 days, so returning visitors
don't download the same photos, styles and scripts again. To make sure a changed
file still shows up right away, this script runs on every build and adds a short
fingerprint of each file's contents to the page's reference, for example
  /assets/style.css  ->  /assets/style.css?v=3f9a1c2e
When the file changes, the fingerprint changes, so browsers fetch the new copy.

Only src, srcset and stylesheet/script/icon references are changed. Canonical links,
Open Graph images, structured data and ordinary links are left exactly as they are,
so nothing the SEO guard checks is touched.

  python3 _migration/cache_bust.py          # apply (Netlify build)
  python3 _migration/cache_bust.py --check  # report only
"""
import hashlib, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ASSET = re.compile(r'(/assets/[^"\'\s,?#)]+)(\?v=[0-9A-Za-z]+)?')
SRC_ATTR = re.compile(r'\b(src|srcset)="([^"]*)"')
LINK_TAG = re.compile(r'<link\b[^>]*>')
LINK_REL = re.compile(r'\brel="(stylesheet|preload|icon|apple-touch-icon|modulepreload)"')
HREF = re.compile(r'\bhref="([^"]*)"')

_cache = {}
def fp(path):
    if path not in _cache:
        f = ROOT / path.lstrip("/")
        _cache[path] = hashlib.sha256(f.read_bytes()).hexdigest()[:8] if f.is_file() else None
    return _cache[path]

def bust(value, missing):
    def rep(m):
        h = fp(m.group(1))
        if h is None:
            missing.add(m.group(1)); return m.group(0)
        return f"{m.group(1)}?v={h}"
    return ASSET.sub(rep, value)

def main():
    check = "--check" in sys.argv
    pages = changed = refs = 0
    missing = set()
    for p in ROOT.rglob("*.html"):
        if "_migration" in p.parts or ".git" in p.parts or "node_modules" in p.parts:
            continue
        s = p.read_text(encoding="utf-8"); o = s
        s = SRC_ATTR.sub(lambda m: f'{m.group(1)}="{bust(m.group(2), missing)}"', s)
        def link(m):
            tag = m.group(0)
            if not LINK_REL.search(tag): return tag
            return HREF.sub(lambda h: f'href="{bust(h.group(1), missing)}"', tag, count=1)
        s = LINK_TAG.sub(link, s)
        pages += 1
        if s != o:
            changed += 1
            refs += len(ASSET.findall(s))
            if not check: p.write_text(s, encoding="utf-8")
    print(f"cache_bust.py - {'CHECK' if check else 'APPLIED'}: {changed} of {pages} pages fingerprinted")
    if missing:
        print("  note: referenced but not found (left unchanged): " + ", ".join(sorted(missing)[:10]))

if __name__ == "__main__":
    main()
