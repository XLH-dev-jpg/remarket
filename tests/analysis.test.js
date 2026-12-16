const test = require('node:test');
const assert = require('node:assert/strict');
const analysis = require('../web/analysis.js');

function row(mode, overrides = {}) {
  const defaults = {
    timestamp: '2026-12-15T10:00:00.000Z',
    participant_id: '',
    case_id: 'Q01',
    scenario: '需求表达',
    query: '预算2000元买二手手机',
    mode,
    engine: mode === 'assisted' ? 'rule' : 'none',
    catalog_version: 'demo-20-v1.2',
    currency: 'CNY',
    top6_ids: 'p1|p2|p3',
    top6_risk_output: '',
    task_seconds: '10',
    top6_hit: '',
    gold_risk_count: '',
    matched_risk_count: '',
    parse_fields_correct: '',
    parse_fields_total: ''
  };
  return { ...defaults, ...overrides };
}

test('CSV parser handles BOM, escaped quotes, commas and embedded newlines', () => {
  const csv = '\uFEFFcase_id,mode,query\r\nQ01,baseline,"A phone, ""good""\nwith a line break"\r\n';
  const parsed = analysis.parseCsv(csv);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].query, 'A phone, "good"\nwith a line break');
});

test('CSV parser requires case_id and mode columns', () => {
  assert.throws(() => analysis.parseCsv('query,task_seconds\nphone,10'), /缺少必需列/);
  assert.throws(() => analysis.parseCsv('case_id,mode\nQ01,baseline\n"unterminated'), /未闭合/);
});

test('normalization excludes invalid rows and keeps the latest duplicate record', () => {
  const normalized = analysis.normalizeRows([
    row('baseline', { timestamp: '2026-12-15T09:00:00Z', task_seconds: '12' }),
    row('baseline', { timestamp: '2026-12-15T11:00:00Z', task_seconds: '8' }),
    row('unknown'),
    row('traditional', { task_seconds: '-1' })
  ]);
  assert.equal(normalized.rows.length, 2);
  assert.equal(normalized.duplicateRows, 1);
  assert.equal(normalized.invalidRows, 1);
  assert.equal(normalized.rows.find(item => item.mode === 'baseline').task_seconds, 8);
  assert.equal(normalized.rows.find(item => item.mode === 'traditional').task_seconds, null);
  assert.ok(normalized.warnings.some(item => item.includes('重复')));
});

test('paired analysis requires same query, catalog version and currency', () => {
  const rows = [
    row('baseline', { task_seconds: '10', top6_ids: 'p1|p2' }),
    row('traditional', { task_seconds: '8', top6_ids: 'p1|p3' }),
    row('assisted', { task_seconds: '6', top6_ids: 'p4|p5' })
  ];
  const summary = analysis.summarize(analysis.normalizeRows(rows).rows);
  assert.equal(summary.complete_groups, 1);
  assert.equal(summary.paired_groups, 1);
  assert.equal(summary.paired_comparisons[0].mean_delta_seconds, -2);
  assert.equal(summary.paired_comparisons[0].mean_jaccard, 1 / 3);
  assert.equal(summary.paired_comparisons[1].mean_delta_seconds, -4);
  assert.equal(summary.paired_comparisons[2].mean_delta_seconds, -2);

  const mismatch = analysis.normalizeRows([
    ...rows.slice(0, 2),
    row('assisted', { catalog_version: 'private-catalog-v1.2' })
  ]).rows;
  const mismatchSummary = analysis.summarize(mismatch);
  assert.equal(mismatchSummary.complete_groups, 1);
  assert.equal(mismatchSummary.paired_groups, 0);
  assert.equal(mismatchSummary.catalog_mismatch_groups, 1);
});

test('manual gold labels enable hit rate, risk recall and parsing accuracy only when valid', () => {
  const rows = [
    row('baseline', { top6_hit: '0', gold_risk_count: '2', matched_risk_count: '1' }),
    row('traditional', { top6_hit: '1', gold_risk_count: '2', matched_risk_count: '2' }),
    row('assisted', { top6_hit: '1', gold_risk_count: '4', matched_risk_count: '3', parse_fields_correct: '5', parse_fields_total: '5' })
  ];
  const summary = analysis.summarize(analysis.normalizeRows(rows).rows);
  assert.equal(summary.by_mode.baseline.hit_rate, 0);
  assert.equal(summary.by_mode.traditional.hit_rate, 1);
  assert.equal(summary.by_mode.assisted.risk_recall, 0.75);
  assert.equal(summary.by_mode.baseline.parse_accuracy, null);
  assert.equal(summary.by_mode.assisted.parse_accuracy, 1);

  const unlabelled = analysis.summarize(analysis.normalizeRows([row('assisted')]).rows);
  assert.equal(unlabelled.by_mode.assisted.hit_rate, null);
  assert.equal(unlabelled.by_mode.assisted.risk_recall, null);
  assert.equal(unlabelled.by_mode.assisted.parse_accuracy, null);
});

test('invalid manual labels do not contaminate aggregate metrics', () => {
  const normalized = analysis.normalizeRows([
    row('assisted', { top6_hit: 'maybe', gold_risk_count: '2', matched_risk_count: '3' })
  ]);
  const stat = analysis.summarize(normalized.rows).by_mode.assisted;
  assert.equal(stat.hit_rate, null);
  assert.equal(stat.risk_recall, null);
  assert.ok(normalized.invalidAnnotations >= 2);
});

test('annotation template preserves source rows and adds blank gold-label columns', () => {
  const rows = analysis.normalizeRows([row('baseline', { query: '=1+1', top6_ids: 'p1|p2' })]).rows;
  const csv = analysis.buildAnnotationTemplate(rows);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('top6_hit'));
  assert.ok(csv.includes('gold_risk_count'));
  assert.ok(csv.includes('matched_risk_count'));
  assert.ok(csv.includes('parse_fields_correct'));
  assert.ok(csv.includes("'=1+1"));
  assert.ok(csv.includes('"p1|p2"'));
});

test('summary exports include descriptive and paired-comparison rows', () => {
  const summary = analysis.summarize(analysis.normalizeRows([
    row('baseline'), row('traditional'), row('assisted')
  ]).rows);
  const csv = analysis.buildSummaryCsv(summary);
  assert.ok(csv.includes('paired_comparison'));
  assert.ok(csv.includes('mean_jaccard'));
  assert.ok(csv.includes('risk_recall'));
});

test('Markdown report states the limits of page timing and inferred accuracy', () => {
  const summary = analysis.summarize(analysis.normalizeRows([row('assisted')]).rows);
  const report = analysis.buildMarkdownReport(summary, { source: 'test fixture' });
  assert.ok(report.includes('页面按钮计时区间'));
  assert.ok(report.includes('人工金标准'));
  assert.ok(report.includes('不自动宣称统计显著性'));
});


test('retrieval mode metadata survives normalization and annotation template export', () => {
  const normalized = analysis.normalizeRows([
    row('assisted', { retrieval_mode: 'chroma+catalog' }),
    row('baseline')
  ]);
  const assisted = normalized.rows.find(item => item.mode === 'assisted');
  const legacy = normalized.rows.find(item => item.mode === 'baseline');
  assert.equal(assisted.retrieval_mode, 'chroma+catalog');
  assert.equal(legacy.retrieval_mode, 'legacy/unknown');
  const csv = analysis.buildAnnotationTemplate(normalized.rows);
  const header = csv.split(/\r?\n/, 1)[0];
  assert.ok(header.includes('retrieval_mode'));
  assert.ok(csv.includes('chroma+catalog'));
  assert.ok(csv.includes('legacy/unknown'));
});
