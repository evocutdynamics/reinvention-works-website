// Shared by the Snapshot functions (netlify/functions/snapshot and snapshot-export).
// Not a function itself: it lives outside netlify/functions on purpose.

export const STORE_NAME = "snapshot-responses";

// The cohort list comes from cohorts.json (rebuilt into cohorts-data.mjs on every deploy).
// Used here only to label shared Snapshots: start/end are the Reset's Day 1 and last day.
import { COHORTS as ALL_COHORTS } from "./cohorts-data.mjs";
export const COHORTS = ALL_COHORTS.map(({ start, end, label }) => ({ start, end, label }));

// q1-1 ... q4-6: 4 sections of 6 questions, matching the ids on /snapshot/.
export const QUESTION_IDS = [1, 2, 3, 4].flatMap((s) => [1, 2, 3, 4, 5, 6].map((q) => `q${s}-${q}`));

// Today's date in Central time, as YYYY-MM-DD (date only, no clock time).
export function centralDate(d) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

// Day 0 belongs to the next group that hasn't finished yet.
// Day 4 belongs to the most recent group that has already started.
export function cohortFor(day, date) {
  if (day === "day0") return COHORTS.find((c) => c.end >= date) || null;
  return [...COHORTS].reverse().find((c) => c.start <= date) || null;
}
