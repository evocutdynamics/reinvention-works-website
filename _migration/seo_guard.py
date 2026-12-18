#!/usr/bin/env python3
"""
Reinvention Works - SEO guard. Runs on every Netlify build (see netlify.toml), as the last build step.
If any check fails, the build stops and the live site stays as it was.

Rule (Shay, 2026-11-30): every update must keep SEO, keywords and site data intact,
so the site only ever gets stronger in search.

What it checks:
  1. Every page that search engines may index is in sitemap.xml, and every sitemap address
     has a page. Pages marked noindex (for example /snapshot/, which is private) must NOT
     be in sitemap.xml: listing one fails the build. A page counts as noindex when
     netlify.toml sends "X-Robots-Tag: noindex" for its address, or when it carries its own
     robots meta tag with noindex (the sitewide staging tag that go_live.py removes at
     launch does not count).
  2. Every page has: one <h1>, a <title> (max 65 characters), a meta description
     (50-160 characters), a canonical link to its own address, an Open Graph image,
     a lang attribute, and structured data (JSON-LD) that parses.
  3. Every image has an alt attribute (alt="" is allowed for decorative images).
  4. Every internal link and image points to a real file or a redirect.
  5. Redirects in netlify.toml sit above the catch-all 404 rule, and point to real pages.
  6. robots.txt does not block the whole site (production builds only).
  7. Keyword baseline: each page's title, description and main heading must match
     _migration/seo_baseline.json. A page that disappears must have a 301 redirect.
     Changing them on purpose is fine: run
         python3 _migration/seo_guard.py --update-baseline
     and commit the new baseline in the same change, so every keyword change is deliberate.

  python3 _migration/seo_guard.py                    # check (exit 1 on any failure)
  python3 _migration/seo_guard.py --update-baseline  # accept current titles/descriptions/H1s
"""
import argparse, glob, html, json, os, pathlib, re, sys
try:
    import tomllib
except ImportError:  # Python < 3.11
    tomllib = None

ROOT = pathlib.Path(__file__).resolve().parent.parent
BASELINE = ROOT / "_migration" / "seo_baseline.json"


def pages():
    out = {}
    for p in glob.glob("**/index.html", root_dir=ROOT, recursive=True):
        if p.startswith(("_migration", ".", "node_modules")):
            continue
        path = "/" + p[: -len("index.html")]
        out[path] = (ROOT / p).read_text(encoding="utf-8")
    return out


def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s))).strip()


def meta(t, attr, name):
    m = re.search(r'<meta\s+%s="%s"\s+content="([^"]*)"' % (attr, re.escape(name)), t) or \
        re.search(r'<meta\s+content="([^"]*)"\s+%s="%s"' % (attr, re.escape(name)), t)
    return html.unescape(m.group(1)).strip() if m else None


# The sitewide staging tag on every page; go_live.py removes it in production, so it does
# not mark a page as private. Keep this in step with ROBOTS_META in go_live.py.
STAGING_ROBOTS = "noindex, nofollow"


def header_rules():
    """[[headers]] blocks in netlify.toml as (for, {header: value}) pairs."""
    if tomllib:
        return [(h.get("for", ""), h.get("values", {})) for h in tomllib.load(open("netlify.toml", "rb")).get("headers", [])]
    out = []
    for blk in re.split(r"^\[\[headers\]\]", open("netlify.toml").read(), flags=re.M)[1:]:
        blk = re.split(r"^\[\[", blk, flags=re.M)[0]
        f = re.search(r'^\s*for\s*=\s*"([^"]*)"', blk, re.M)
        if f:
            vals = dict(re.findall(r'^\s*([A-Za-z0-9-]+)\s*=\s*"((?:[^"\\]|\\.)*)"', blk, re.M))
            vals.pop("for", None)
            out.append((f.group(1), vals))
    return out


def noindex_pages(P):
    """Pages deliberately kept out of search: {path: reason}."""
    out = {}
    for pattern, values in header_rules():
        tag = next((v for k, v in values.items() if k.lower() == "x-robots-tag"), "")
        if "noindex" not in str(tag).lower() or pattern in ("/*", "/"):
            continue
        for path in P:
            hit = path.startswith(pattern[:-1]) if pattern.endswith("*") else path.rstrip("/") == pattern.rstrip("/")
            if hit:
                out[path] = f'netlify.toml sends "X-Robots-Tag: {tag}" for {pattern}'
    for path, t in P.items():
        for tag in re.findall(r"<meta\b[^>]*>", t):
            if re.search(r'name="robots"', tag, re.I):
                c = re.search(r'content="([^"]*)"', tag)
                c = c.group(1).strip() if c else ""
                if "noindex" in c.lower() and c != STAGING_ROBOTS:
                    out.setdefault(path, f'the page has <meta name="robots" content="{c}">')
    return out


def facts(t):
    title = re.search(r"<title>(.*?)</title>", t, re.S)
    h1s = re.findall(r"<h1[^>]*>(.*?)</h1>", t, re.S)
    return {
        "title": text(title.group(1)) if title else None,
        "description": meta(t, "name", "description"),
        "h1": text(h1s[0]) if h1s else None,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--update-baseline", action="store_true")
    args = ap.parse_args()
    os.chdir(ROOT)
    P = pages()
    errors = []

    # netlify.toml redirects
    if tomllib:
        rules = tomllib.load(open("netlify.toml", "rb")).get("redirects", [])
    else:
        rules = []
        for blk in re.split(r"\[\[redirects\]\]", open("netlify.toml").read())[1:]:
            r = dict(re.findall(r'^\s*(from|to)\s*=\s*"([^"]*)"', blk, re.M))
            s = re.search(r"^\s*status\s*=\s*(\d+)", blk, re.M)
            if "from" in r:
                r["status"] = int(s.group(1)) if s else 301
                rules.append(r)
    froms = [r["from"] for r in rules]
    catch = froms.index("/*") if "/*" in froms else len(froms)
    redirect_from = set()
    for i, r in enumerate(rules):
        f = r["from"]
        if i > catch:
            errors.append(f"netlify.toml: redirect {f} is below the catch-all 404 rule, so it never fires")
        redirect_from.add(f.rstrip("/") or "/")
        to = r["to"]
        if r.get("status") in (301, 302) and to.startswith("/") and ":" not in to and "*" not in to:
            tp = to.split("#")[0].split("?")[0]
            if not (tp in P or (ROOT / tp.lstrip("/")).exists()):
                errors.append(f"netlify.toml: redirect {f} points to {to}, which does not exist")

    def resolves(h):
        h = h.split("#")[0].split("?")[0]
        if not h or h == "/":
            return True
        if h in P or (h + "/") in P:
            return True
        if (ROOT / h.lstrip("/")).exists():
            return True
        if (h.rstrip("/") or "/") in redirect_from:
            return True
        return any(f.endswith("*") and h.startswith(f[:-1]) for f in froms if f != "/*")

    # sitemap
    sm = set(re.sub(r"https?://[^/]+", "", u) for u in re.findall(r"<loc>([^<]+)</loc>", open("sitemap.xml").read()))
    private = noindex_pages(P)
    for p in sorted(set(P) - sm - set(private)):
        errors.append(f"{p}: page is missing from sitemap.xml")
    for p in sorted(sm & set(private)):
        errors.append(f"sitemap.xml lists {p}, but that page is marked noindex ({private[p]}). "
                      f"Take it out of sitemap.xml: a noindex page must never be listed")
    for p in sorted(sm - set(P)):
        errors.append(f"sitemap.xml lists {p}, but that page does not exist")

    # robots (staging builds block crawlers on purpose; only production must be open)
    robots = open("robots.txt").read()
    if os.environ.get("CONTEXT") == "production" and re.search(r"User-agent:\s*\*\s*\n(?:Allow:[^\n]*\n)*Disallow:\s*/\s*$", robots, re.M):
        errors.append("robots.txt blocks the whole site")

    current = {}
    for path, t in sorted(P.items()):
        f = facts(t)
        current[path] = f
        if len(re.findall(r"<h1[\s>]", t)) != 1:
            errors.append(f"{path}: needs exactly one <h1> (found {len(re.findall(r'<h1[\\s>]', t))})")
        if not f["title"]:
            errors.append(f"{path}: missing <title>")
        elif len(f["title"]) > 65:
            errors.append(f"{path}: title is {len(f['title'])} characters (max 65)")
        d = f["description"]
        if not d:
            errors.append(f"{path}: missing meta description")
        elif not 50 <= len(d) <= 160:
            errors.append(f"{path}: meta description is {len(d)} characters (50-160)")
        canon = re.search(r'<link rel="canonical" href="([^"]+)"', t)
        if not canon:
            errors.append(f"{path}: missing canonical link")
        elif re.sub(r"https?://[^/]+", "", canon.group(1)) != path:
            errors.append(f"{path}: canonical points to {canon.group(1)}")
        if not meta(t, "property", "og:image"):
            errors.append(f"{path}: missing Open Graph image")
        if not re.search(r"<html[^>]*\slang=", t):
            errors.append(f"{path}: <html> has no lang attribute")
        blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', t, re.S)
        if not blocks:
            errors.append(f"{path}: no structured data (JSON-LD)")
        for b in blocks:
            try:
                json.loads(b)
            except Exception as e:
                errors.append(f"{path}: structured data does not parse ({e})")
        for img in re.findall(r"<img\b[^>]*>", t):
            if not re.search(r"\salt=", img):
                errors.append(f"{path}: image without alt attribute: {img[:90]}")
        for h in set(re.findall(r'(?:href|src)="(/[^"]*)"', t)):
            if h.startswith("//"):
                continue
            if not resolves(h):
                errors.append(f"{path}: broken internal link {h}")

    # keyword baseline
    if args.update_baseline:
        BASELINE.write_text(json.dumps(current, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"Baseline updated for {len(current)} pages: {BASELINE.relative_to(ROOT)}")
    elif BASELINE.exists():
        base = json.loads(BASELINE.read_text(encoding="utf-8"))
        for path, b in sorted(base.items()):
            if path not in current:
                if (path.rstrip("/") or "/") not in redirect_from:
                    errors.append(f"{path}: page was removed without a 301 redirect")
                continue
            for k in ("title", "description", "h1"):
                if b.get(k) != current[path].get(k):
                    errors.append(f"{path}: {k} changed from {b.get(k)!r} to {current[path].get(k)!r} "
                                  f"(if intended, run seo_guard.py --update-baseline and commit it)")
        for path in sorted(set(current) - set(base)):
            errors.append(f"{path}: new page is not in the keyword baseline (run seo_guard.py --update-baseline)")
    else:
        errors.append("_migration/seo_baseline.json is missing (run seo_guard.py --update-baseline)")

    if errors:
        print(f"SEO guard: {len(errors)} problem(s). The build is stopped so the live site stays as it was.\n")
        for e in errors:
            print(" - " + e)
        sys.exit(1)
    note = f" ({len(private)} noindex page(s) kept out of the sitemap: {', '.join(sorted(private))})" if private else ""
    print(f"SEO guard: all checks passed on {len(P)} pages.{note}")


if __name__ == "__main__":
    main()
