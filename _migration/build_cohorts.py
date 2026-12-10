#!/usr/bin/env python3
"""
Reinvention Works - one cohort list for everything.

cohorts.json (repo root) is the ONLY place a Reset cohort is typed. This script reads it and:

  1. Rewrites the cohort text on Home, Programs, Reset, FAQ (page and FAQ structured data)
     and llms.txt, between <!--cohorts:NAME--> ... <!--/cohorts:NAME--> markers.
     Only cohorts whose Day 1 is today or later (Central time) are listed as upcoming.
  2. Writes netlify/cohorts-data.mjs, read by:
       - /api/cohort-times  (GoHighLevel asks it for a sign-up's session times)
       - the Snapshot functions (cohort labels)
     Session start times carry the correct Central offset for their date, so daylight
     saving time is handled here and never typed by hand.

It never touches a title, meta description, H1 or address. Runs on every Netlify build
(netlify.toml) before build_max_knowledge.py, so Max also matches.

  python3 _migration/build_cohorts.py                     # rebuild
  python3 _migration/build_cohorts.py --today 2026-12-08  # rebuild as if it were that day
  python3 _migration/build_cohorts.py --check             # fail if anything is out of date
"""
import argparse, datetime as dt, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_OUT = ROOT / "netlify" / "cohorts-data.mjs"
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
          "September", "October", "November", "December"]
DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
ZONES = [("Eastern", 1), ("Central", 0), ("Mountain", -1), ("Pacific", -2)]  # hours from Central
NONE_HTML = "New cohort dates are being scheduled. Check back soon."
EN = "–"


def nth_sunday(year, month, n):
    d = dt.date(year, month, 1)
    d += dt.timedelta(days=(6 - d.weekday()) % 7)
    return d + dt.timedelta(weeks=n - 1)


def central_offset(day):
    """US Central: daylight time (-05:00) from the 2nd Sunday of March to the 1st Sunday of November."""
    return "-05:00" if nth_sunday(day.year, 3, 2) <= day < nth_sunday(day.year, 11, 1) else "-06:00"


def central_today():
    now = dt.datetime.now(dt.timezone.utc)
    guess = (now - dt.timedelta(hours=6)).date()
    hours = 5 if central_offset(guess) == "-05:00" else 6
    return (now - dt.timedelta(hours=hours)).date()


def clock(minutes, short):
    h, m = divmod(minutes % (24 * 60), 60)
    mer = "a.m." if h < 12 else "p.m."
    h12 = h % 12 or 12
    return (f"{h12}" if short and m == 0 else f"{h12}:{m:02d}"), mer


def time_range(start_min, hours, shift, short):
    a, am = clock(start_min + shift * 60, short)
    b, bm = clock(start_min + shift * 60 + hours * 60, short)
    return f"{a}{EN}{b} {bm}" if am == bm else f"{a} {am}{EN}{b} {bm}"


class Cohort:
    def __init__(self, raw):
        self.start = dt.date.fromisoformat(raw["start"])
        self.days = int(raw.get("days", 3))
        self.hours = int(raw.get("hours", 2))
        h, m = raw["start_time"].split(":")
        self.start_min = int(h) * 60 + int(m)
        self.start_time = raw["start_time"]
        self.end = self.start + dt.timedelta(days=self.days - 1)
        self.dates = [self.start + dt.timedelta(days=i) for i in range(self.days)]

    def md(self, d):
        return f"{MONTHS[d.month - 1]} {d.day}"

    @property
    def span(self):  # "January 12–14" / "January 30–February 1"
        if self.start.month == self.end.month:
            return f"{self.md(self.start)}{EN}{self.end.day}"
        return f"{self.md(self.start)}{EN}{self.md(self.end)}"

    @property
    def span_year(self):
        return f"{self.span}, {self.end.year}"

    @property
    def tue_thu(self):
        return self.start.weekday() == 1 and self.days == 3

    @property
    def weekdays(self):  # "Monday to Wednesday"
        return f"{DAYS[self.start.weekday()]} to {DAYS[self.end.weekday()]}"

    @property
    def note(self):  # only cohorts that are not Tuesday to Thursday carry a note
        return "" if self.tue_thu else f" ({self.weekdays})"

    def zone(self, name, short=False):
        shift = dict(ZONES)[name]
        return f"{time_range(self.start_min, self.hours, shift, short)} {name}"

    @property
    def long_time(self):  # "6:00–8:00 p.m. Central / 7:00–9:00 p.m. Eastern"
        return f"{self.zone('Central')} / {self.zone('Eastern')}"

    @property
    def four_zones(self):  # "7–9 p.m. Eastern / 6–8 p.m. Central / 5–7 p.m. Mountain / 4–6 p.m. Pacific"
        return " / ".join(self.zone(z, short=True) for z, _ in ZONES)

    @property
    def option(self):  # exact wording of the sign-up form option in GoHighLevel
        abbr = f"{DAYS[self.start.weekday()][:3]}{EN}{DAYS[self.end.weekday()][:3]}"
        return f"{self.span_year} ({abbr}), {self.long_time}"

    def session(self, i):
        d = self.dates[i]
        return f"{d.isoformat()}T{self.start_time}:00{central_offset(d)}"

    def data(self):
        d1 = self.start
        out = {
            "start": self.start.isoformat(), "end": self.end.isoformat(),
            "label": self.span_year.replace(EN, "-"),
            "option": self.option, "dates": self.span_year,
            "day_1_date": f"{DAYS[d1.weekday()]}, {MONTHS[d1.month - 1]} {d1.day}, {d1.year}",
            "session_time": self.long_time,
            "tag": f"cohort::{self.start.isoformat()}",
        }
        for i in range(self.days):
            out[f"session_{i + 1}_start"] = self.session(i)
        return out


def html_text(s):
    return s.replace(EN, "&ndash;")


def join_and(items):
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1]


def blocks(up):
    """Every generated piece of text, keyed by marker name."""
    if not up:
        return {
            "sentence": html_text(NONE_HTML), "short": "new dates are being scheduled", "times": "Times are listed with each cohort.",
            "reset-list": f"          <li>{NONE_HTML}</li>", "reset-days": "Each cohort meets on three days in a row, two hours a day.",
            "faq-list": f"<li>{NONE_HTML}</li>", "faq-ld": NONE_HTML, "llms": "new cohort dates are being scheduled",
            "hero": "New cohort dates are being scheduled.",
        }
    b = {}
    # Home hero: "Next cohorts start December 15, January 5 and January 12." (the next three start dates)
    starts = [c.md(c.start).replace(" ", "&nbsp;") for c in up[:3]]
    b["hero"] = f"Next cohort{'s' if len(starts) > 1 else ''} start{'' if len(starts) > 1 else 's'} {join_and(starts)}."
    # Home and Programs: "December 8–10, 2026, 6:00–8:00 p.m. Central / 7:00–9:00 p.m. Eastern. ..."
    b["sentence"] = html_text(" ".join(f"{c.span_year}{c.note}, {c.long_time}." for c in up))
    # llms.txt: the same items, separated by semicolons
    b["llms"] = "; ".join(f"{c.span_year}{c.note}, {c.long_time}" for c in up)
    # Programs: "December 8–10 and December 15–17, 2026, and January 5–7 and January 12–14, 2027"
    years = []
    for c in up:
        if years and years[-1][0] == c.end.year: years[-1][1].append(c.span)
        else: years.append((c.end.year, [c.span]))
    b["short"] = html_text(", and ".join(f"{join_and(spans)}, {y}" for y, spans in years))
    # Programs: "December 8–10 runs ...; January 12–14 and January 18–20 (Monday to Wednesday) run ..."
    groups = []
    for c in up:
        if groups and groups[-1][-1].long_time == c.long_time and groups[-1][-1].end.year == c.end.year:
            groups[-1].append(c)
        else:
            groups.append([c])
    parts, year = [], up[0].end.year
    for g in groups:
        names = []
        for c in g:
            n = c.span + (f", {c.end.year}" if c.end.year != year else "") + c.note
            year = c.end.year
            names.append(n)
        parts.append(f"{join_and(names)} {'runs' if len(g) == 1 else 'run'} {g[0].long_time}")
    b["times"] = html_text("; ".join(parts) + ".")
    # Reset page list
    b["reset-list"] = "\n".join(
        html_text(f"          <li><strong>{c.span_year}</strong>{c.note}<br>{c.long_time}</li>") for c in up)
    odd = [c for c in up if not c.tue_thu]
    if not odd:
        b["reset-days"] = "Each cohort meets Tuesday to Thursday, two hours a day."
    elif len(odd) == len(up):
        b["reset-days"] = "Each cohort meets on three days in a row, two hours a day. The days are listed beside each cohort."
    else:
        ex = ", and ".join(f"{c.span}, which runs {c.weekdays}" for c in odd)
        b["reset-days"] = html_text(f"Each cohort meets on three days in a row, two hours a day: Tuesday to Thursday, except {ex}.")
    # FAQ list and FAQ structured data
    b["faq-list"] = "".join(html_text(f"<li>{c.span_year}{c.note}: {c.four_zones}</li>") for c in up)
    b["faq-ld"] = " ".join(f"{c.span_year}{c.note}: {c.four_zones}" for c in up)
    return b


# page -> marker names it must contain
PAGES = {
    "index.html": ["hero", "sentence"],
    "programs/index.html": ["sentence", "short", "times"],
    "reset/index.html": ["reset-list", "reset-days"],
    "free-reset/index.html": ["reset-list"],
    "faq/index.html": ["faq-list"],
}
LD_RE = re.compile(r'("name": "When are the next groups\?", "acceptedAnswer": \{"@type": "Answer", "text": ")(.*?)( Claim your seat \.")')
LLMS_RE = re.compile(r"(\(upcoming cohorts: )(.*?)(\); partner organizations)")


def render(up):
    b, out, problems = blocks(up), {}, []
    for rel, names in PAGES.items():
        s = (ROOT / rel).read_text(encoding="utf-8")
        for n in names:
            pat = re.compile(rf"(<!--cohorts:{re.escape(n)}-->)(.*?)(<!--/cohorts:{re.escape(n)}-->)", re.S)
            if not pat.search(s):
                problems.append(f"{rel}: marker <!--cohorts:{n}--> is missing")
                continue
            body = b[n]
            if n == "reset-list": body = "\n" + body + "\n          "
            s = pat.sub(lambda m: m.group(1) + body + m.group(3), s)
        if rel == "faq/index.html":
            if not LD_RE.search(s): problems.append("faq/index.html: FAQ structured data answer not found")
            ld = json.dumps(b["faq-ld"], ensure_ascii=False)[1:-1]
            s = LD_RE.sub(lambda m: m.group(1) + ld + m.group(3), s)
        out[rel] = s
    s = (ROOT / "llms.txt").read_text(encoding="utf-8")
    if not LLMS_RE.search(s): problems.append("llms.txt: '(upcoming cohorts: ...)' not found")
    out["llms.txt"] = LLMS_RE.sub(lambda m: m.group(1) + b["llms"] + m.group(3), s)
    return out, problems


def data_module(cohorts):
    rows = ",\n".join("  " + json.dumps(c.data(), ensure_ascii=False) for c in cohorts)
    return ("// Generated from cohorts.json by _migration/build_cohorts.py on every build. Do not edit by hand.\n"
            "// To add a cohort, add one entry to cohorts.json.\n"
            f"export const COHORTS = [\n{rows},\n];\n")


def leftovers(past):
    """Pages that still name a past cohort's dates (e.g. 'December 8-10', any dash style)."""
    hits = []
    pages = sorted(ROOT.rglob("*.html")) + [ROOT / "llms.txt"]
    for c in past:
        short = c.data()["dates"].rsplit(",", 1)[0]                     # "December 8–10"
        month, span = short.split(" ", 1)
        a, b = re.split(r"[\u2013-]", span)
        rx = re.compile(rf"{month}\s+{a}\s*(?:\u2013|-|&ndash;|&#8211;)\s*{b}\b")
        for f in pages:
            rel = f.relative_to(ROOT)
            if rel.parts[0] in ("_migration", "node_modules", ".netlify") or not f.is_file(): continue
            if rx.search(f.read_text(encoding="utf-8", errors="ignore")): hits.append(f"{short}: {rel}")
    # hand-typed cohort lines outside the generated markers, e.g. "Next cohorts start December 1, 8 and 15"
    typed = re.compile(r"cohorts?\s+(?:start|begin|open)s?\b[^<.]{0,80}", re.I)
    for f in pages:
        rel = f.relative_to(ROOT)
        if rel.parts[0] in ("_migration", "node_modules", ".netlify") or not f.is_file(): continue
        text = re.sub(r"<!--cohorts:([a-z-]+)-->.*?<!--/cohorts:\1-->", "", f.read_text(encoding="utf-8", errors="ignore"), flags=re.S)
        for m in typed.finditer(text):
            if re.search(r"\d", m.group(0)): hits.append(f"hand-typed cohort dates: {rel}: \"{m.group(0).strip()}\"")
    return hits


def report(cohorts, up, today, stale):
    past = [c for c in cohorts if c.start < today]
    running = [c for c in past if dt.date.fromisoformat(c.data()["end"]) >= today]
    print(f"Reset cohort report (today {today}, Central)")
    print("\nUPCOMING (should be on the site and the sign-up form):")
    for c in up: print("  -", c.option)
    print("\nSTARTED OR FINISHED (must NOT be on the site or the sign-up form):")
    for c in past:
        print("  -", c.option, "(still running)" if c in running else "")
    print("\nWEBSITE:")
    print("  Cohort text is out of date in: " + ", ".join(stale) if stale else "  Cohort text matches cohorts.json.")
    left = leftovers(past)
    if left:
        print("  Past dates still named on these pages (check each; remove unless it is history on purpose):")
        for h in left: print("    -", h)
    else:
        print("  No page names a started or finished cohort.")
    print("\nGOHIGHLEVEL (check through the connector, every time):")
    print("  1. Sign-up field ctf776MQVevuQNw80BLu: options must equal the UPCOMING list above, word for word.")
    if up:
        n = up[0].data()
        print("  2. 'Next cohort' custom values must describe:", n["dates"], "/", n["session_time"])
        print("     (reset_session_1/2/3_date, cohort_start_date, cohort_session_time)")
    else:
        print("  2. No upcoming cohort: tell Shay; the site and form have nothing to offer.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--today", help="YYYY-MM-DD (default: today, Central time)")
    ap.add_argument("--check", action="store_true", help="change nothing; exit 1 if any file is out of date")
    ap.add_argument("--report", action="store_true", help="change nothing; list past and upcoming cohorts and what to remove")
    a = ap.parse_args()
    today = dt.date.fromisoformat(a.today) if a.today else central_today()
    raw = json.loads((ROOT / "cohorts.json").read_text(encoding="utf-8"))["cohorts"]
    cohorts = sorted((Cohort(r) for r in raw), key=lambda c: c.start)
    starts = [c.start for c in cohorts]
    if len(set(starts)) != len(starts): sys.exit("build_cohorts.py: two cohorts share a start date")
    for c in cohorts:
        if not (1 <= c.days <= 5 and 1 <= c.hours <= 6): sys.exit(f"build_cohorts.py: odd days/hours for {c.start}")
    up = [c for c in cohorts if c.start >= today]
    files, problems = render(up)
    files[str(DATA_OUT.relative_to(ROOT))] = data_module(cohorts)
    if problems: sys.exit("build_cohorts.py FAILED:\n  " + "\n  ".join(problems))
    stale = [rel for rel, s in files.items() if not (ROOT / rel).is_file() or (ROOT / rel).read_text(encoding="utf-8") != s]
    if a.report:
        report(cohorts, up, today, stale); return
    if a.check:
        if stale: sys.exit("build_cohorts.py --check: out of date: " + ", ".join(stale))
        print("build_cohorts.py --check: all cohort text matches cohorts.json"); return
    for rel in stale: (ROOT / rel).write_text(files[rel], encoding="utf-8")
    print(f"build_cohorts.py: {len(up)} upcoming of {len(cohorts)} cohorts (today {today}); updated {len(stale)} file(s)")


if __name__ == "__main__":
    main()
