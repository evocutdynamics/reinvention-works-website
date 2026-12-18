#!/usr/bin/env python3
"""
Builds approved articles from Markdown into the site's article template.

Each article lives in _migration/articles/ as two files, copied exactly as approved:
    <slug>.md       the article text (published word for word)
    <slug>.seo.md   the SEO fields file (SEO title, meta description, tags, JSON-LD)

To publish a new article, add both files, add an entry to ARTICLES below, and run:
    python3 _migration/build_articles.py
Then add it to sitemap.xml, llms.txt and the resources listing (see README).

The page chrome (head, header, footer) is copied from the existing pillar article,
so new articles always match the site's current template and accessibility features.
"""
import html, json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "_migration" / "articles"
PROD = "https://reinventionworksonline.com"
TEMPLATE = ROOT / "who-am-i-now-identity-after-disability" / "index.html"

ARTICLES = [
    dict(slug="adjusting-to-a-new-disability", date="2026-11-28", date_label="November 28, 2026",
         section="Adjusting to Disability", image="adjusting-to-a-new-disability", next_step="first-move",
         alt="Illustration of a house blueprint. A dashed outline shows where the kitchen used to be, "
             "and a gold arrow points to the kitchen's new spot in a different room."),
    dict(slug="disability-grief-grieving-a-life-youre-still-living", date="2026-11-28", date_label="November 28, 2026",
         section="Adjusting to Disability", image="disability-grief", next_step="first-move",
         alt="Illustration of a dining table with two place settings. A solid chair sits at one end, "
             "and a dashed outline of a matching chair sits at the other."),
    dict(slug="how-to-accept-a-disability-without-pretending-youre-fine", date="2026-11-28", date_label="November 28, 2026",
         section="Adjusting to Disability", image="accept-a-disability", next_step="reset",
         alt="Illustration of a camera on a tripod, with a dashed arrow showing it turning toward "
             "a sunrise over green hills and a winding path."),
    dict(slug="stages-of-adjustment-to-disability", date="2026-12-16", date_label="December 16, 2026",
         section="Adjusting to Disability", image="stages-of-adjustment", next_step="first-move",
         alt="Illustration of a winding path with seven stops leading to a rising sun. A dashed arrow "
             "loops back from the fifth stop to the third before the path continues."),
]

e = lambda s: html.escape(s, quote=True)

NEXT_STEPS = {
    "first-move": '<strong>Free first step:</strong> <a class="text-link" href="/first-move/">The First Move</a>, three short tools, about 15 minutes in all.',
    "reset": '<strong>Ready to rebuild with others?</strong> See the <a class="text-link" href="/programs/">3-Day Reinvention Reset</a>: three days, live on Zoom, peer-led, camera optional.',
}

# Sign-up button shown after every article (Shay, 2026-12-18: a sign-up button wherever the program
# is offered). It sits outside the approved article text and goes straight to the form on /reset/.
SIGNUP_CTA = ('<p class="callout signup-cta"><strong>Free founding seats in the 3-Day Reinvention Reset&trade;.</strong> '
              '<a class="btn btn-primary" href="/reset/#signup-form">Claim your free seat</a></p>')

# Related reading shown after each article (outside the approved text). The current page is skipped.
RELATED = [
    ("/stages-of-adjustment-to-disability/", "The Stages of Adjustment to Disability, and Why They Don't Go in Order"),
    ("/adjusting-to-a-new-disability/", "Somebody Moved the Kitchen: Adjusting to a New Disability"),
    ("/disability-grief-grieving-a-life-youre-still-living/", "Disability Grief: Why You Grieve a Life You're Still Living"),
    ("/how-to-accept-a-disability-without-pretending-youre-fine/", "How to Accept a Disability Without Pretending You're Fine"),
    ("/who-am-i-now-identity-after-disability/", "Who Am I Now? Rebuilding Your Identity After Vision Loss or Disability"),
    ("/disability-mindset-redefining-success-beyond-limitations/", "Beyond Limitations: Redefining Success After Disability Changes Everything"),
]


# Three-part series (Shay, Dec 9 2026). The boxes sit outside the approved article text.
SERIES_TITLE = "Adjusting to Disability: A Three-Part Series"
SERIES = [
    ("adjusting-to-a-new-disability", "Somebody Moved the Kitchen: Adjusting to a New Disability"),
    ("disability-grief-grieving-a-life-youre-still-living", "Disability Grief: Why You Grieve a Life You're Still Living"),
    ("how-to-accept-a-disability-without-pretending-youre-fine", "How to Accept a Disability Without Pretending You're Fine"),
]


def series_pos(slug):
    return next((i for i, (s, _) in enumerate(SERIES) if s == slug), None)


def series_box(slug):
    """'Part N of 3' box under the date line. The current part is not linked to itself."""
    pos = series_pos(slug)
    if pos is None:
        return ""
    items = []
    for i, (s, t) in enumerate(SERIES):
        if i == pos:
            items.append(f'<li aria-current="page"><strong>Part {i + 1}: {e(t)}</strong> (You&rsquo;re reading this one)</li>')
        else:
            items.append(f'<li><a class="text-link" href="/{s}/">Part {i + 1}: {e(t)}</a></li>')
    return (f'<aside class="callout series-box" aria-labelledby="series-title" style="margin:0 0 1.5rem">'
            f'<h2 id="series-title" style="font-size:1.15rem;margin:0 0 .35rem">{e(SERIES_TITLE)}</h2>'
            f'<p style="margin:0 0 .5rem"><strong>Part {pos + 1} of {len(SERIES)}</strong></p>'
            f'<ol role="list" style="margin:0;padding-left:0;list-style:none">{"".join(items)}</ol></aside>\n    ')


def series_next(slug):
    """'Next in the series' link at the end of every part except the last."""
    pos = series_pos(slug)
    if pos is None or pos + 1 >= len(SERIES):
        return ""
    s, t = SERIES[pos + 1]
    return (f'<p class="series-next" style="margin:2rem 0 0;font-size:1.1rem"><strong>Next in the series:</strong> '
            f'<a class="text-link" href="/{s}/">Part {pos + 2}: {e(t)}</a></p>\n    ')


def related_box(slug):
    items = "".join(f'<li><a class="text-link" href="{u}">{e(t)}</a></li>' for u, t in RELATED if u != f"/{slug}/")
    return (f'<aside class="callout related-box" aria-labelledby="related-title" style="margin:2rem 0">'
            f'<h2 id="related-title" style="font-size:1.15rem;margin:0 0 .5rem">Keep reading</h2><ul style="margin:0">{items}</ul></aside>')



def inline(text):
    """Markdown inline -> HTML. Text is escaped, never reworded."""
    out, i = [], 0
    pat = re.compile(r"\[([^\]]+)\]\(([^)]+)\)|\*\*(.+?)\*\*|\*(.+?)\*")
    for m in pat.finditer(text):
        out.append(e(text[i:m.start()]))
        if m.group(1) is not None:
            out.append(f'<a class="text-link" href="{e(m.group(2))}">{inline(m.group(1))}</a>')
        elif m.group(3) is not None:
            out.append(f"<strong>{inline(m.group(3))}</strong>")
        else:
            out.append(f"<em>{inline(m.group(4))}</em>")
        i = m.end()
    out.append(e(text[i:]))
    return "".join(out)


def md_to_html(md):
    lines = md.strip("\n").split("\n")
    assert lines[0].startswith("# "), "first line must be the # title"
    title = lines[0][2:].strip()
    blocks = [b.strip() for b in "\n".join(lines[1:]).split("\n\n") if b.strip()]
    body, dek = [], None
    for n, b in enumerate(blocks):
        assert "\n" not in b, f"unexpected multi-line block: {b[:60]}"
        if b == "---":
            body.append('<hr class="article-rule">')
        elif b.startswith("## "):
            body.append(f"<h2>{inline(b[3:])}</h2>")
        elif b.startswith("### "):
            body.append(f"<h3>{inline(b[4:])}</h3>")
        elif n == 0 and b.startswith("*") and b.endswith("*"):
            dek = b.strip("*")
            body.append(f'<p class="lede">{inline(b)}</p>')
        else:
            body.append(f"<p>{inline(b)}</p>")
    return title, dek, "\n\n".join(body)


def seo_fields(text):
    def field(label):
        m = re.search(r"^" + re.escape(label) + r"[^:]*:\s*(.+)$", text, re.M)
        assert m, f"missing SEO field: {label}"
        return m.group(1).strip()
    ld = json.loads(re.search(r"```json\n(.*?)\n```", text, re.S).group(1))
    return dict(title=field("SEO title"), description=field("Meta description"), slug=field("URL slug"),
                tags=[t.strip() for t in field("Tags").split("·")], jsonld=ld)


tpl = TEMPLATE.read_text()
head_tpl = tpl.split("<main id=\"main\">")[0]
foot_tpl = tpl.split("</main>", 1)[1]

for a in ARTICLES:
    md = (SRC / f"{a['slug']}.md").read_text()
    seo = seo_fields((SRC / f"{a['slug']}.seo.md").read_text())
    assert seo["slug"] == a["slug"], (seo["slug"], a["slug"])
    title, dek, body = md_to_html(md)
    url = f"{PROD}/{a['slug']}/"
    img = f"{PROD}/assets/resources/{a['image']}.jpg"

    # JSON-LD exactly as approved, plus the featured image so the article is eligible for rich results.
    ld = json.loads(json.dumps(seo["jsonld"]))
    post = next(x for x in ld if x["@type"] == "BlogPosting")
    assert post["url"] == url
    # Publish date can differ from the planned date in the SEO file ("change freely").
    post["datePublished"] = post["dateModified"] = a["date"]
    # Match the About page's Person record for the same @id (Shay chose this title, Nov 28).
    for x in ld:
        if x["@type"] == "Person":
            x["jobTitle"] = "Founder & Lead Facilitator"
    post["image"] = img
    crumbs = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": f"{PROD}/"},
        {"@type": "ListItem", "position": 2, "name": "Resources", "item": f"{PROD}/resources/"},
        {"@type": "ListItem", "position": 3, "name": title, "item": url}]}
    js = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

    head = head_tpl
    head = re.sub(r"<title>.*?</title>", f"<title>{e(seo['title'])}</title>", head)
    head = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(seo["description"])}">', head)
    head = re.sub(r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{url}">', head)
    head = re.sub(r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{url}">', head)
    head = head.replace('<meta property="og:type" content="website">', '<meta property="og:type" content="article">')
    head = re.sub(r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{e(title)}">', head)
    head = re.sub(r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{e(seo["description"])}">', head)
    head = re.sub(r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{img}">', head)
    head = re.sub(r'<meta property="og:image:alt" content="[^"]*">', f'<meta property="og:image:alt" content="{e(a["alt"])}">', head)
    head = re.sub(r'<meta name="twitter:image" content="[^"]*">', f'<meta name="twitter:image" content="{img}">', head)
    tags = "".join(f'<meta property="article:tag" content="{e(t)}">' for t in seo["tags"])
    head = head.replace('<meta name="twitter:card"',
                        f'<meta property="article:published_time" content="{a["date"]}">{tags}\n<meta name="twitter:card"', 1)
    head = re.sub(r'<script type="application/ld\+json">.*?</script>',
                  f'<script type="application/ld+json">{js(ld)}</script>\n<script type="application/ld+json">{js(crumbs)}</script>',
                  head, flags=re.S)
    for check in (e(seo["title"]), url, img):
        assert check in head, check

    main = f'''<main id="main">
<article aria-labelledby="article-title">
<section class="block" style="padding-bottom:0">
  <div class="wrap">
    <div class="eyebrow"><a href="/resources/" class="text-link">Resources</a> &middot; {e(a["section"])}</div>
    <h1 id="article-title" style="max-width:20ch">{inline(title)}</h1>
    <p class="article-meta"><span><time datetime="{a["date"]}">{a["date_label"]}</time></span> <span aria-hidden="true">&middot;</span> <span>Shay Edmonds</span></p>
  </div>
</section>
<section class="block" style="padding-top:24px">
  <div class="wrap">
    <div class="article-hero-img"><picture><source type="image/webp" srcset="/assets/resources/{a["image"]}-600.webp 600w, /assets/resources/{a["image"]}.webp 1200w" sizes="(max-width: 760px) 100vw, 760px"><img fetchpriority="high" width="1200" height="630" src="/assets/resources/{a["image"]}.jpg" alt="{e(a["alt"])}" loading="eager" decoding="async"></picture></div>
    {series_box(a["slug"])}<p class="callout next-step" style="margin:0 0 2rem">{NEXT_STEPS[a["next_step"]]}</p>
    <div class="article-body">
{body}
    </div>
    {series_next(a["slug"])}{related_box(a["slug"])}
    {SIGNUP_CTA}
    <p class="article-disclaimer">Peer-led education written by Shay Edmonds. It is not therapy, medical care, or crisis support. If you are in crisis, call or text <a href="tel:988">988</a>, or call <a href="tel:911">911</a>. <a href="/resources/">See more resources</a> or <a href="/first-move/">start with Your First Move</a>.</p>
  </div>
</section>
</article>
'''
    out_dir = ROOT / a["slug"]
    out_dir.mkdir(exist_ok=True)
    (out_dir / "index.html").write_text(head + main + "</main>" + foot_tpl)
    a["title"], a["dek"] = title, dek
    print("wrote", a["slug"])
