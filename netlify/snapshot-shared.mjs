// Shared by the Snapshot functions (netlify/functions/snapshot and snapshot-export).
// Not a function itself: it lives outside netlify/functions on purpose.

export const STORE_NAME = "snapshot-responses";

// Keep in step with the cohorts listed on /reset/. Used only to label shared Snapshots.
// start/end are the Reset's Day 1 and Day 3 (YYYY-MM-DD).
export const COHORTS = [
  { start: "2026-12-01", end: "2026-12-03", label: "December 1-3, 2026" },
  { start: "2026-12-08", end: "2026-12-10", label: "December 8-10, 2026" },
  { start: "2026-12-15", end: "2026-12-17", label: "December 15-17, 2026" },
  { start: "2027-01-05", end: "2027-01-07", label: "January 5-7, 2027" },
  { start: "2027-01-12", end: "2027-01-14", label: "January 12-14, 2027" },
  { start: "2027-01-18", end: "2027-01-20", label: "January 18-20, 2027" },
];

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
