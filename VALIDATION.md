# DataDoctor v4.0 — Validation record

- 17/17 Node regression tests passed (`test.cjs`, `workbook-test.cjs`, `workflow-test.cjs`, `v4-test.cjs`).
- Chromium loaded `DataDoctor_Adversarial_120_Rows.csv`: 120 data rows, 14 columns, 28 current findings under the default rules.
- Previous v3.1 sample produced 252 flags; the comparison is **not** an accuracy percentage because v4.0 uses refined field-specific rules and optional-column semantics.
- New breakdown in the adversarial test: required missing 5, exact duplicates 1, whitespace 5, mixed numeric 1, outliers 1, formula expressions 3, email format 1, impossible dates 2, ambiguous date 1, phone format 1, money format 5, category capitalization 2.
- Verified that the `phone` field is inferred as phone and `notes` is optional; no JavaScript page errors.
- Exported JSON, Markdown, CSV findings, HTML and PDF-ready report from Chromium; PDF print rendered as four pages with corrected table widths.
- Mobile 390 px test: no horizontal document overflow. Tables scroll inside their containers.
- Configured `record_id` as unique; duplicate identifiers were reported. Marked `notes` required; missing-value findings increased as expected.
- Original file is unchanged; printed report clearly states that assessment requires human supervision.
- The seeded answer key contains 59 cases, some intentionally legitimate; no unsupported precision/recall claims.

## Known limitations

- No automatic resolution of ambiguous dates, mixed currency locales or business-specific relationships.
- Browser's PDF dialog, not a generated binary PDF, handles report PDF export; disable browser print headers/footers.
- XLSX parsing does not preserve all workbook formatting, cached formula behavior, macros or other worksheets.
- Benchmarks above demonstrate functionality and false-positive reduction, **not completeness or a certified detection-accuracy percentage**.
