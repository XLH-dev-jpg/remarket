# Changelog

## 2.1.0 — 2026-12-16

- Require source-grounded evidence for model-claimed matched preferences and risk excerpts.
- Replace free-form Top-5 model explanations with validated source excerpts and deterministic score summaries.
- Label GLM dimension scores as estimates rather than measured accuracy.
- Fingerprint private catalogs by normalized content hash to prevent false paired-experiment matches.
- Add regression tests for grounded explanations, catalog-version stability, and partial/stale Chroma recall fallback.
- Preserve semantic ranking while supplementing candidates after hard filters; record the retrieval path in experiment exports.


## 2.0.0 — 2026-12-16

- Consolidate the project into a documented, versioned delivery with a single VERSION source.
- Add architecture, user, deployment and release-readiness documentation.
- Add HTTP server and static release integrity tests; extend CI with Python compile checks.
- Clarify public demo boundaries, local GLM setup, data governance and licensing status.


## 1.7.0 — 2026-12-16

- Add persistent light, dark and system appearance settings.
- Refine product detail dialog, empty states, brand favicon and lightweight entrance motion.
- Add shopping shortcuts and a participant-specific research overview with fixed-case coverage and section navigation.
- Keep experimental algorithms and data definitions unchanged; test theme resolution and progress aggregation.


## 1.6.0 — 2026-12-16

- Introduce product-first silver/graphite UI, responsive cards, category illustrations and distinct shopping/research workspaces.
- Add browser-local public-catalog favorites, three-item comparison, independent five-dimension weight preview and Markdown checklist export.
- Preserve experimental recommendation rankings and research controls; expose original sample risk text in product details.
- Add decision logic tests and build integration.


## 1.5.0 — 2026-12-16

- Add participant-weighted paired timing and annotated hit-rate analysis, stratified by catalog, currency and C engine.
- Add exact sign tests, nonparametric median intervals, standardized paired differences and Holm-adjusted p-values.
- Add participant difference distribution plots and exportable statistical reports; document assumptions and limits.
- Harden CSV mode validation and composite grouping keys; clear stale statistical output on failed imports.
- Add statistical unit tests and build integration.


## 1.4.0 — 2026-12-16

- Add a human annotation workbench for fixed-case product suitability, exact-source risk evidence and record-level review.
- Generate annotated CSV only from eligible public-catalog records and explicit human judgments; export annotation draft JSON for audit.
- Add anonymous participant IDs, deterministic six-order rotation suggestions, participant-specific progress and parsing snapshots.
- Prevent stale recommendation records and invalidate timing after mode/query/participant changes; preserve existing browser records.
- Extend automated coverage for annotation validation and analysis CSV round trips.


## 1.3.0 — 2026-12-15

- Add local CSV import and browser-local experiment analysis for A/B/C records.
- Add descriptive timing statistics, strict paired-case eligibility checks, pairwise time deltas and Top-6 Jaccard overlap.
- Add an optional human-annotation template for Top-6 hit, known-risk recall and requirement-field accuracy; do not infer gold labels.
- Add downloadable summary CSV and Markdown report with explicit methodological caveats.
- Extend CI to test the analysis module and generated Pages assets.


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
