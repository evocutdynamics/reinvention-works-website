// Cohort times lookup for GoHighLevel (added 2026-12-08).
//
// The GoHighLevel workflow "E1b - Set Reset session times by cohort" calls this once per
// sign-up, sending ONLY the cohort the person chose on the sign-up form. It answers with
// that cohort's session times, which the workflow then saves on the contact.
//
// Privacy: no name, email, phone or contact id is sent here, read here, stored or logged.
// Everything this function returns is already public on /reset/.
//
// The cohort list comes from cohorts.json (via netlify/cohorts-data.mjs, rebuilt on every
// deploy by _migration/build_cohorts.py). To add a cohort, add one entry to cohorts.json.

import { COHORTS } from "../../cohorts-data.mjs";

// Compare loosely: any dash, any spacing, any letter case. So a small rewording of the
// form option (for example a hyphen instead of an en dash) still finds its cohort.
const norm = (s) =>
  String(s || "")
    .replace(/&ndash;|[‐-―−]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

export function findCohort(choice) {
  const c = norm(choice);
  if (!c) return null;
  // 1. The exact form option. 2. Otherwise, an option that starts with the cohort's dates
  //    ("January 12-14, 2027 ..."), so a change to the time wording alone cannot break it.
  return COHORTS.find((x) => norm(x.option) === c) || COHORTS.find((x) => c.startsWith(norm(x.dates))) || null;
}

const reply = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });

export default async (req) => {
  let choice = "";
  if (req.method === "POST") {
    const raw = await req.text();
    if (raw.length > 2000) return reply(413, { found: "no", error: "size" });
    try { choice = JSON.parse(raw).cohort; } catch { return reply(400, { found: "no", error: "json" }); }
  } else if (req.method === "GET") {
    choice = new URL(req.url).searchParams.get("cohort");
  } else {
    return reply(405, { found: "no", error: "method" });
  }

  const c = findCohort(choice);
  // 200 either way: "found" tells the workflow which path to take.
  if (!c) return reply(200, { found: "no" });
  return reply(200, {
    found: "yes",
    cohort: c.dates,
    option: c.option,
    session_1_start: c.session_1_start,
    session_2_start: c.session_2_start,
    session_3_start: c.session_3_start,
    day_1_date: c.day_1_date,
    session_time: c.session_time,
    tag: c.tag,
  });
};

export const config = { path: "/api/cohort-times" };
