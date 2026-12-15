# Changelog

## 1.2.0 — 2026-12-15

- Add a fixed 20-case A/B/C experiment workbench with browser-local persistence, progress matrix, overwrite protection and CSV export.
- Record case ID, scenario, query, mode, engine, catalog version, currency, filters, Top-6 IDs, risk output and page operation time.
- Add explicit price and condition sorting to the traditional baseline while preserving source order by default.
- Normalize common English category aliases and add a CNY demo-catalog currency guard; reject mismatched or mixed-currency comparisons without automatic FX conversion.
- Require verified currency metadata in CSV preparation and include currency in deduplication.


## 1.1.0 — 2026-12-15

- Align the scoring model with the project slides: 30/25/20/15/10 five-dimension baseline weights.
- Add category + 1.2x budget candidate filtering, a 30-candidate cap and Top-20 output.
- Add score grades and Top-5 explanation stage.
- Add local GLM API service with retry, request-size limits, output validation and evidence substring checks.
- Add CSV cleaning, evidence-grounded risk tagging and optional Chroma retrieval scripts.
- Add 20 clearly labeled synthetic test prompts, experiment protocol, data governance and source audit.
- Add automated Python/Node CI checks.
