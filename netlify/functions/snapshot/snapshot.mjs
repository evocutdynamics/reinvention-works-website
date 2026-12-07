// Reinvention Snapshot: optional, nameless answer sharing (added 2026-12-07).
//
// The Snapshot page (/snapshot/) sends answers here ONLY when the participant ticks
// "share my answers". Unticked, the page sends nothing.
//
// What is stored (and nothing else):
//   code       random code made on the participant's device, used only to match Day 0 with Day 4
//   snapshot   "Day 0" or "Day 4"
//   cohort     the Reset group, worked out from the date (or a ?cohort= value in the link)
//   submitted  the date only (Central time), no clock time
//   answers    24 answers, each 1-10 or blank (skipped)
//
// Never stored or logged: name, email, phone, IP address, browser details, referrer.
// Storage: Netlify Blobs in Reinvention Works' own Netlify account (store "snapshot-responses").
// Nothing is sent to Google, ad platforms, GoHighLevel or any other third party.
// Download: /api/snapshot-export (password protected).

import { getStore } from "@netlify/blobs";
import { COHORTS, QUESTION_IDS, STORE_NAME, centralDate, cohortFor } from "../../snapshot-shared.mjs";

const ALLOWED_HOSTS = /(^|\.)reinventionworksonline\.com$|(^|--)reinvention-works-website\.netlify\.app$|^localhost$|^127\.0\.0\.1$/;
const CODE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX_BYTES = 4000;

const reply = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });

export default async (req) => {
  if (req.method !== "POST") return reply(405, { ok: false, error: "method" });

  // Only accept sends from our own Snapshot page.
  const origin = req.headers.get("origin") || "";
  let host = "";
  try { host = new URL(origin).hostname; } catch { /* no origin */ }
  if (!ALLOWED_HOSTS.test(host)) return reply(403, { ok: false, error: "origin" });

  const raw = await req.text();
  if (raw.length > MAX_BYTES) return reply(413, { ok: false, error: "size" });
  let body;
  try { body = JSON.parse(raw); } catch { return reply(400, { ok: false, error: "json" }); }

  // Keep ONLY the allowed fields; anything else in the request is ignored.
  const code = String(body.code || "").toLowerCase();
  if (!CODE_RE.test(code)) return reply(400, { ok: false, error: "code" });
  const day = body.day === "day4" ? "day4" : body.day === "day0" ? "day0" : null;
  if (!day) return reply(400, { ok: false, error: "day" });

  const answers = {};
  let answered = 0;
  for (const id of QUESTION_IDS) {
    const v = body.answers ? body.answers[id] : null;
    if (v === null || v === undefined || v === "") { answers[id] = null; continue; }
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 10) return reply(400, { ok: false, error: "answer" });
    answers[id] = n; answered++;
  }
  if (!answered) return reply(400, { ok: false, error: "empty" });

  const submitted = centralDate(new Date());
  const linkCohort = COHORTS.find((c) => c.start === String(body.cohort || ""));
  const cohort = linkCohort || cohortFor(day, submitted);

  const record = {
    code,
    snapshot: day === "day4" ? "Day 4" : "Day 0",
    cohort: cohort ? cohort.label : "Unknown",
    submitted,
    answers,
  };

  try {
    // One entry per code and Snapshot: sending again replaces the earlier copy.
    await getStore({ name: STORE_NAME, consistency: "strong" }).setJSON(`${code}/${day}`, record);
  } catch {
    return reply(500, { ok: false, error: "store" });
  }
  return reply(200, { ok: true });
};

export const config = { path: "/api/snapshot" };
