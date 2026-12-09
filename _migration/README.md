# _migration (not public: netlify.toml returns 404 for /_migration/*)

| File | What it is |
|---|---|
| `old_wordpress_urls.txt` | Every address on the old WordPress site (taken 2026-10-02 from its sitemaps): 42 posts, 12 pages, 6 categories, 65 tags, feeds, authors, sitemaps, plugin URLs. |
| `redirect_test.py` | `python3 _migration/redirect_test.py _migration/old_wordpress_urls.txt` checks each old address lands on a live page under the rules in netlify.toml. Expected: all resolve except 4 `/wpa-stats-type/` URLs (intentional 410 Gone). |
| `go_live.py` | Cutover switch, run automatically by Netlify on every build (`--ci`). It flips to production ONLY when the build is the production context AND the Netlify env var `GO_LIVE=1` (optional `GTM_ID` or `GA4_ID`). Switches canonicals/sitemap/JSON-LD to https://reinventionworksonline.com and removes noindex (meta, header, robots.txt); fails the build if anything is left. Previews stay noindex. Set GO_LIVE=1 and deploy BEFORE changing DNS. |

Canonical host: **https://reinventionworksonline.com** (no www), matching the live WordPress site so existing rankings carry over.

## Max, the AI help assistant
- `build_max_knowledge.py` runs on every build and turns the main pages into Max's knowledge (`netlify/functions/max/knowledge.mjs`), so Max always matches the site.
- `netlify/functions/max/max.mjs` answers at `/api/max`. It reads the Anthropic key from the Netlify variable `MAX_ANTHROPIC_KEY` (Functions scope; Production and Deploy Previews). Monthly spend is capped at $10 in the Anthropic console.
- Changing a Netlify variable only takes effect after a new deploy.

## Reset cohorts: one list (added 2026-12-08)

`cohorts.json` in the repo root is the only place a cohort is typed. `build_cohorts.py` runs first
on every build and, from that list:

- rewrites the cohort text between `<!--cohorts:...-->` markers on Home, Programs, Reset and FAQ
  (including the FAQ structured data) and in llms.txt, listing only cohorts whose Day 1 is today
  or later (Central time);
- writes `netlify/cohorts-data.mjs`, used by `/api/cohort-times` (GoHighLevel asks it for a
  sign-up's session times) and by the Snapshot functions.

To add a cohort: add one entry to `cohorts.json`, open a pull request, check the preview. The
sign-up form option in GoHighLevel must use the exact `option` wording shown in
`netlify/cohorts-data.mjs`. Never edit text between the markers by hand: the next build overwrites it.

### Past-cohort sweep (every website update)
`python3 _migration/build_cohorts.py --report` changes nothing. It lists upcoming cohorts,
cohorts that have started or finished, any page that still names a past cohort, and the two
GoHighLevel places to check (sign-up field options and the "next cohort" custom values).
Run it before every pull request; see rule 8 in `.claude/CLAUDE.md`.
