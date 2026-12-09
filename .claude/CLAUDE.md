# Reinvention Works website: rules for every change

Shay's standing rule (2026-11-30): every update to this site must keep all SEO, keywords
and site data 100% intact, so the site only ever gets stronger in search. Treat a drop
in search setup as a bug, never as a side effect.

## Before you change anything
- Read `_migration/seo_baseline.json`: it holds each page's title, meta description and
  main heading (H1). These carry the site's keywords.
- Shay is legally blind and uses a screen reader. Accessibility must stay at 100.

## Rules
1. **Never change a title, meta description, H1 or web address by accident.** If a change
   is intended, explain the keyword reason to Shay, then run
   `python3 _migration/seo_guard.py --update-baseline` and commit the baseline in the same change.
2. **Never delete or rename a page without a 301 redirect** in netlify.toml, placed ABOVE the
   catch-all `from = "/*"` 404 rule. Update every internal link, sitemap.xml, llms.txt,
   the Resources listing and its structured data.
3. **Every page keeps:** one H1, a title of 65 characters or fewer, a meta description of
   50 to 160 characters, a canonical link to itself, an Open Graph image, valid JSON-LD,
   and alt text on every image (alt="" only for decorative images).
4. **New pages:** add them to sitemap.xml and llms.txt, link them from at least one related
   page, give them BlogPosting/WebPage and BreadcrumbList structured data, then update the baseline.
5. **New articles:** follow the checklist in the project doc
   claude/reports/2026-11-24_SEO_and_Keyword_Review.md (one main search phrase in the title,
   H1, first paragraph and address; 3 to 5 links to related posts; request indexing after publishing).
6. **Before opening a pull request, run** `python3 _migration/seo_guard.py`. It must pass.
   Netlify runs it on every build, right after go_live.py. If it fails, the build stops and
   the live site stays as it was.
7. **Check every change on the deploy preview,** and make it live only after Shay says yes.
8. **Past-cohort sweep on every website update** (Shay, 2026-12-09). Before opening any pull
   request, whatever it is about, run `python3 _migration/build_cohorts.py --report` and then
   `python3 _migration/build_cohorts.py`. Commit any regenerated cohort text in the same pull
   request. The report lists the cohorts that have started or finished; make sure none of them
   is still offered anywhere:
   - **Website:** fix every page the report names.
   - **Sign-up form** (GoHighLevel field ctf776MQVevuQNw80BLu): its options must equal the
     report's UPCOMING list, word for word. Remove started cohorts through the connector.
   - **"Next cohort" custom values** in GoHighLevel: must describe the first UPCOMING cohort.
   Never delete a cohort from `cohorts.json`: past entries keep the lookup, the Snapshot labels
   and the attendance record working. Tell Shay in plain words what was removed. Record it in
   that day's decisions doc and keep claude/RWS_Reset_Attendance_Log.md up to date.
