# DataDoctor v3.1 — working browser release

## Fixed critical startup failures
- The earlier file-picker replacement removed the `<label>` while JavaScript still accessed `label.onkeydown` unconditionally. That exception stopped all event handlers from working. The handler now checks whether the label exists.
- A global top-level `const location` conflicted with the browser's global `location` declaration in the standalone document. Renamed the helper to `findingLocation` so the entire script starts correctly.
- PDF print view now invokes printing reliably after opening the report.

## What actually works
- Upload UTF-8 CSV / TSV and XLSX, auto-run the analyzer, review findings and evidence, switch panels, preview and apply opt-in cleanup to a separate candidate, undo cleanup, and export HTML report, JSON report, Markdown report, full finding CSV and candidate CSV. PDF is via the browser print dialog (Save as PDF).
- No database, login, network calls, or file uploads to a server.
- Tested in headless Chromium: real 85-row/9-column CSV upload, finding display (16 rule-based flags), HTML/JSON/Markdown/evidence CSV downloads, Excel worksheet selection, sample dataset, mobile 390px panel layout without horizontal page overflow, and PDF print report window.
- Ten Node automated regression tests passed. No JavaScript page exceptions in the Chromium flow.

## Scope caution
Rule-based findings are not business-domain validation. The sample dataset deliberately contains invalid emails, dates and extreme ages, but the existing engine does **not** claim it reliably detects all those semantic problems. Every report says HUMAN SUPERVISION REQUIRED. Validate flagged cells against their source before any edit.
