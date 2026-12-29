# DataDoctor v4.0 — Final offline release

**Author:** Toulik Talukder

DataDoctor is a static, privacy-first, rule-based dataset review tool. It processes uploaded files locally in the browser. No account, database, LLM, hosted API or server-side upload is needed. It is an assessment tool, **not an automatic data-correction or accuracy-certification system**.

## Run

Double-click `index.html` and use **Choose file** to upload a `.csv`, `.tsv`, or `.xlsx` file. On mobile, open the same HTML file in a compatible browser or host the `index.html` as a static site. CSV/TSV should use UTF-8.

Limitations: 10 MiB input; 20,000 data rows, 100 columns; XLSX expanded payload up to 40 MiB. Only one XLSX sheet is inspected at a time. Workbook formula results may be cached and stale; styles, formulas and other sheets are not preserved in the candidate CSV.

## Three-stage workflow

1. **Data** — upload, see original source row numbers, search and inspect flagged cells.
2. **Profile** — set expected field type (`auto`, text, email, phone, date, number, money, identifier or category), `required`, `unique`, and date/monetary locale rules. Click **Apply column rules & recheck**.
3. **Review & export** — filter explainable findings, preview and explicitly approve cleanup, undo it, and export human-readable or machine-readable reports.

## Reports and data safety

- JSON review report: categorized findings, source positions, evidence, rule configuration, and cleanup audit.
- Markdown: narrative report and individual findings.
- HTML: professional printable report. Use **Save report as PDF** then **Save as PDF** in the browser print dialog; turn **Headers and footers** OFF to hide the browser's `about:blank` URL. This is a print-to-PDF workflow, not a direct PDF byte generator.
- Findings CSV: complete evidence register with formula-safe CSV escaping.
- Candidate CSV: only applies approved trim/remove-exact-duplicate/remove-blank-row steps; **original input file is unchanged**. Spreadsheet formula neutralization is enabled by default and should remain enabled for spreadsheet-opening workflows.

**Human supervision required:** an observed pattern is not proof of invalid data. The scanner does not verify actual email delivery, phone ownership, date semantics in a business system, user identity, or financial business rules.

## Important rule semantics

- `+91 ...` telephone numbers are treated as phones (not automatically flagged as suspicious formula expressions); they remain safely neutralized during CSV export.
- Optional `notes`, `comment` and similar columns are not missing-value violations unless configured as `required`.
- Identifier columns are exempt from numerical outlier calculations; use `unique` to check duplicate IDs.
- Dates and monetary formatting use conservative validation and return **ambiguous** when locale conventions are unresolved; no silent normalization.
- Changing configured rules re-evaluates the current candidate and the original baseline.

## Regression tests

Node.js 22+:

```bash
node --test test.cjs workbook-test.cjs workflow-test.cjs v4-test.cjs
```

The optional `browser-test.cjs` needs a separately installed `playwright` package and Chromium. The release also passed real Chromium upload/export, rules UI, and mobile viewport tests in the authoring environment; those tests are described in `VALIDATION.md`.

## Static hosting

Deploy the root `index.html` to Netlify Drop, GitHub Pages or Cloudflare Pages. No build step is required. The project is published at https://github.com/touliktalukder02-afk/DataDoctor. Netlify deployment is optional and must be verified separately.
