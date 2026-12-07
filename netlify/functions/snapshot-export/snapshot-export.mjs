// Snapshot download page for Reinvention Works (added 2026-12-07).
//
// Address: /api/snapshot-export  (not linked anywhere, not in the sitemap, noindex).
// Enter the password, then:
//   - "Download spreadsheet" gives a CSV file of every shared Snapshot (opens in Excel or Google Sheets).
//   - "Delete" removes the entries for one random code (for test entries or a deletion request).
//
// Password: only its SHA-256 fingerprint is kept here, never the password itself.
// To change it, set SNAPSHOT_EXPORT_KEY in Netlify (Site configuration > Environment variables);
// that value then works as the password too.

import { getStore } from "@netlify/blobs";
import { STORE_NAME, QUESTION_IDS, centralDate } from "../../snapshot-shared.mjs";

const PASSWORD_SHA256 = "15d0819d844652c318192445ab214c06e4069cb786134dc1cf06f82912c57842";
const SECTION_NAMES = ["Identity", "Energy", "Direction", "Emotional stability and connection"];

const HEADERS = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function passwordOk(pw) {
  if (!pw) return false;
  const envKey = process.env.SNAPSHOT_EXPORT_KEY || "";
  if (envKey && sameText(pw, envKey)) return true;
  return sameText(await sha256(pw.trim().toLowerCase()), PASSWORD_SHA256);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function page(message = "", isError = false) {
  const msg = message
    ? `<p id="msg" role="${isError ? "alert" : "status"}" tabindex="-1" class="${isError ? "err" : "ok"}">${esc(message)}</p>`
    : "";
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Snapshot answers | Reinvention Works</title>
<style>
body{font:1.2rem/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;margin:0;padding:1.5rem;color:#111;background:#fff;max-width:44rem}
h1{font-size:1.8rem;margin:0 0 1rem}h2{font-size:1.4rem;margin:2rem 0 .5rem}
label{display:block;font-weight:700;margin:1rem 0 .3rem}
input{font:inherit;padding:.6rem;border:2px solid #333;border-radius:6px;width:100%;max-width:26rem;box-sizing:border-box}
button{font:inherit;font-weight:700;margin-top:1rem;padding:.7rem 1.2rem;border-radius:6px;border:2px solid #1B365D;background:#1B365D;color:#fff;cursor:pointer}
button.secondary{background:#fff;color:#1B365D}
:focus-visible{outline:4px solid #C8102E;outline-offset:3px}
.ok{background:#E8F5E9;border:2px solid #2E7D32;padding:.8rem;border-radius:6px}
.err{background:#FDECEA;border:2px solid #B3261E;padding:.8rem;border-radius:6px}
</style></head>
<body><main>
<h1>Shared Snapshot answers</h1>
${msg}
<p>These are the Snapshots participants chose to share. They carry no names or contact details.</p>
<form method="post">
<h2>Download a spreadsheet</h2>
<label for="pw1">Password</label>
<input id="pw1" name="password" type="password" autocomplete="current-password" required>
<input type="hidden" name="action" value="download">
<button type="submit">Download spreadsheet (CSV)</button>
</form>
<form method="post">
<h2>Delete entries for one code</h2>
<p id="del-help">Use this to remove a test, or if someone asks for their shared answers to be deleted. It removes Day 0 and Day 4 for that code.</p>
<label for="pw2">Password</label>
<input id="pw2" name="password" type="password" autocomplete="current-password" required>
<label for="code">Code (from the spreadsheet's "code" column)</label>
<input id="code" name="code" type="text" autocomplete="off" spellcheck="false" aria-describedby="del-help" required>
<input type="hidden" name="action" value="delete">
<button type="submit" class="secondary">Delete these entries</button>
</form>
</main>
${message ? '<script>document.getElementById("msg").focus();</script>' : ""}
</body></html>`;
  return new Response(html, { status: isError ? 400 : 200, headers: { ...HEADERS, "Content-Type": "text/html; charset=utf-8" } });
}

function csvCell(v) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function buildCsv(store) {
  const { blobs } = await store.list();
  const rows = [];
  for (const b of blobs) {
    const r = await store.get(b.key, { type: "json" });
    if (r) rows.push(r);
  }
  const days = {};
  for (const r of rows) (days[r.code] ||= new Set()).add(r.snapshot);
  rows.sort((a, b) => (a.code + a.snapshot).localeCompare(b.code + b.snapshot));

  const head = ["submitted", "snapshot", "cohort", "code", "has_day0_and_day4", "questions_answered",
    ...SECTION_NAMES.map((n) => `total_${n.split(" ")[0].toLowerCase()}`), "total_overall", ...QUESTION_IDS];
  const lines = [head.join(",")];
  for (const r of rows) {
    const vals = QUESTION_IDS.map((id) => r.answers?.[id] ?? null);
    const sect = [0, 1, 2, 3].map((s) => vals.slice(s * 6, s * 6 + 6).reduce((a, v) => a + (v || 0), 0));
    lines.push([
      r.submitted, r.snapshot, r.cohort, r.code,
      days[r.code].size > 1 ? "yes" : "no",
      vals.filter((v) => v !== null).length,
      ...sect, sect.reduce((a, b) => a + b, 0), ...vals,
    ].map(csvCell).join(","));
  }
  return { csv: "﻿" + lines.join("\r\n") + "\r\n", count: rows.length };
}

export default async (req) => {
  if (req.method === "GET") return page();
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: HEADERS });

  const form = await req.formData().catch(() => null);
  const pw = form ? String(form.get("password") || "") : "";
  if (!(await passwordOk(pw))) {
    await new Promise((r) => setTimeout(r, 1500)); // slow down guessing
    return page("That password didn't work. Please try again.", true);
  }

  const store = getStore({ name: STORE_NAME, consistency: "strong" });
  const action = String(form.get("action") || "");

  if (action === "delete") {
    const code = String(form.get("code") || "").trim().toLowerCase();
    if (!/^[0-9a-f-]{36}$/.test(code)) return page("That doesn't look like a code from the spreadsheet. Please check it and try again.", true);
    let removed = 0;
    for (const day of ["day0", "day4"]) {
      if (await store.get(`${code}/${day}`)) { await store.delete(`${code}/${day}`); removed++; }
    }
    return page(removed ? `Deleted ${removed} ${removed === 1 ? "entry" : "entries"} for that code.` : "No entries were found for that code.");
  }

  const { csv, count } = await buildCsv(store);
  return new Response(csv, {
    status: 200,
    headers: {
      ...HEADERS,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="snapshot-answers-${centralDate(new Date())}.csv"`,
      "X-Row-Count": String(count),
    },
  });
};

export const config = { path: "/api/snapshot-export" };
