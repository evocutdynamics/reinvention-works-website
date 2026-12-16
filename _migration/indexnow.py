#!/usr/bin/env python3
"""
Tells Bing (and other IndexNow search engines) which pages changed, so they are
crawled within minutes instead of weeks. Free; no account needed.

  python3 _migration/indexnow.py --changed    # pages changed in the last commit (run by GitHub after each merge)
  python3 _migration/indexnow.py --all        # every page in sitemap.xml (one-off)

The key file /248cba49cb31af25ea90756f3b74cac8.txt in the site root proves we own the domain.
Never fails a build: errors are printed, not raised.
"""
import json, pathlib, re, subprocess, sys, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
HOST = "reinventionworksonline.com"
KEY = "248cba49cb31af25ea90756f3b74cac8"


def all_urls():
    sm = (ROOT / "sitemap.xml").read_text()
    urls = re.findall(r"<loc>(.*?)</loc>", sm)
    return [re.sub(r"^https://[^/]+", f"https://{HOST}", u) for u in urls]


def changed_urls():
    out = subprocess.run(["git", "diff", "--name-only", "HEAD~1", "HEAD"], cwd=ROOT,
                         capture_output=True, text=True).stdout.split()
    urls = []
    for f in out:
        if f == "index.html":
            urls.append(f"https://{HOST}/")
        elif f.endswith("/index.html") and not f.startswith(("_", ".", "snapshot/")):
            urls.append(f"https://{HOST}/{f[:-len('index.html')]}")
    if any(f in ("sitemap.xml", "llms.txt") for f in out):
        urls.append(f"https://{HOST}/sitemap.xml")
    return sorted(set(urls))


def main():
    urls = all_urls() if "--all" in sys.argv else changed_urls()
    if not urls:
        print("indexnow: no changed pages"); return
    body = json.dumps({"host": HOST, "key": KEY, "keyLocation": f"https://{HOST}/{KEY}.txt",
                       "urlList": urls[:10000]}).encode()
    req = urllib.request.Request("https://api.indexnow.org/indexnow", data=body,
                                 headers={"Content-Type": "application/json; charset=utf-8"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            print(f"indexnow: sent {len(urls)} URL(s), status {r.status}")
    except Exception as ex:  # never break anything over this
        print(f"indexnow: not sent ({ex})")
    for u in urls:
        print("  ", u)


if __name__ == "__main__":
    main()
