(function (root) {
  'use strict';

  const MODES = [
    { key: 'baseline', label: 'A · 无 AI' },
    { key: 'traditional', label: 'B · 传统筛选' },
    { key: 'assisted', label: 'C · AI 辅助' }
  ];
  const MODE_LABEL = Object.fromEntries(MODES.map(item => [item.key, item.label]));
  const STORAGE_KEY = 'remarket.experiment.records.v1.2';
  const ANNOTATION_COLUMNS = [
    'top6_hit',
    'gold_risk_count',
    'matched_risk_count',
    'parse_fields_correct',
    'parse_fields_total'
  ];
  const BASE_COLUMNS = [
    'timestamp', 'participant_id', 'case_id', 'scenario', 'query', 'mode',
    'engine', 'retrieval_mode', 'catalog_version', 'currency', 'filters', 'top6_ids',
    'top6_risk_output', 'task_seconds'
  ];

  function parseCsv(input) {
    const source = String(input ?? '').replace(/^\uFEFF/, '');
    const matrix = [];
    let row = [];
    let field = '';
    let quoted = false;

    for (let i = 0; i < source.length; i += 1) {
      const char = source[i];
      if (quoted) {
        if (char === '"') {
          if (source[i + 1] === '"') {
            field += '"';
            i += 1;
          } else {
            quoted = false;
          }
        } else {
          field += char;
        }
      } else if (char === '"' && field === '') {
        quoted = true;
      } else if (char === ',') {
        row.push(field);
        field = '';
      } else if (char === '\n') {
        row.push(field);
        matrix.push(row);
        row = [];
        field = '';
      } else if (char === '\r') {
        if (source[i + 1] === '\n') continue;
        row.push(field);
        matrix.push(row);
        row = [];
        field = '';
      } else {
        field += char;
      }
    }
    if (quoted) throw new Error('CSV 格式错误：存在未闭合的双引号。');
    if (field !== '' || row.length) {
      row.push(field);
      matrix.push(row);
    }

    const nonEmpty = matrix.filter(cells => cells.some(cell => String(cell).trim() !== ''));
    if (nonEmpty.length < 2) throw new Error('CSV 至少需要一行表头和一行数据。');
    const headers = nonEmpty[0].map(value => String(value).trim());
    if (headers.some(value => !value)) throw new Error('CSV 表头存在空列名。');
    if (new Set(headers).size !== headers.length) throw new Error('CSV 存在重复列名，请检查表头。');
    if (!headers.includes('case_id') || !headers.includes('mode')) {
      throw new Error('CSV 缺少必需列：case_id、mode。请使用 RE:MARKET 导出的实验记录。');
    }
    return nonEmpty.slice(1).map((cells, index) => {
      const record = {};
      headers.forEach((header, column) => { record[header] = cells[column] ?? ''; });
      record.__row_number = index + 2;
      return record;
    });
  }

  function optionalNumber(value, integer) {
    if (value === undefined || value === null || String(value).trim() === '') return null;
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0 || (integer && !Number.isInteger(number))) return NaN;
    return number;
  }

  function parseBoolean(value) {
    if (value === undefined || value === null || String(value).trim() === '') return null;
    const text = String(value).trim().toLowerCase();
    if (['1', 'true', 'yes', 'y', '是', '命中'].includes(text)) return 1;
    if (['0', 'false', 'no', 'n', '否', '未命中'].includes(text)) return 0;
    return NaN;
  }

  function normalizeRows(inputRows) {
    const warnings = [];
    const valid = [];
    let invalidRows = 0;
    let invalidAnnotations = 0;

    inputRows.forEach((raw, index) => {
      const line = raw.__row_number || index + 2;
      const caseId = String(raw.case_id || '').trim();
      const mode = String(raw.mode || '').trim().toLowerCase();
      if (!caseId || !Object.hasOwn(MODE_LABEL, mode)) {
        invalidRows += 1;
        warnings.push('第 ' + line + ' 行缺少 case_id，或 mode 不是 baseline / traditional / assisted，已排除。');
        return;
      }

      const taskSeconds = optionalNumber(raw.task_seconds, false);
      if (Number.isNaN(taskSeconds)) warnings.push('第 ' + line + ' 行 task_seconds 无效，已按缺失值处理。');

      let top6Hit = parseBoolean(raw.top6_hit);
      let goldRisk = optionalNumber(raw.gold_risk_count, true);
      let matchedRisk = optionalNumber(raw.matched_risk_count, true);
      let parseCorrect = optionalNumber(raw.parse_fields_correct, true);
      let parseTotal = optionalNumber(raw.parse_fields_total, true);
      const annotationInvalid = [top6Hit, goldRisk, matchedRisk, parseCorrect, parseTotal].some(Number.isNaN);
      if (annotationInvalid) {
        top6Hit = Number.isNaN(top6Hit) ? null : top6Hit;
        goldRisk = Number.isNaN(goldRisk) ? null : goldRisk;
        matchedRisk = Number.isNaN(matchedRisk) ? null : matchedRisk;
        parseCorrect = Number.isNaN(parseCorrect) ? null : parseCorrect;
        parseTotal = Number.isNaN(parseTotal) ? null : parseTotal;
        invalidAnnotations += 1;
        warnings.push('第 ' + line + ' 行存在无效人工标注值，该行对应的无效标注项不参与指标计算。');
      }
      if ((goldRisk === null) !== (matchedRisk === null) || (goldRisk !== null && matchedRisk !== null && matchedRisk > goldRisk)) {
        goldRisk = null;
        matchedRisk = null;
        invalidAnnotations += 1;
        warnings.push('第 ' + line + ' 行风险标注不完整，或 matched_risk_count 大于 gold_risk_count，风险召回率不使用该行。');
      }
      if ((parseCorrect === null) !== (parseTotal === null) || (parseCorrect !== null && parseTotal !== null && parseCorrect > parseTotal)) {
        parseCorrect = null;
        parseTotal = null;
        invalidAnnotations += 1;
        warnings.push('第 ' + line + ' 行字段解析标注不完整或正确数大于总数，该行不参与解析准确率计算。');
      }

      const top6Ids = String(raw.top6_ids || '').split('|').map(value => value.trim()).filter(Boolean);
      valid.push({
        ...raw,
        participant_id: String(raw.participant_id || '').trim(),
        case_id: caseId,
        scenario: String(raw.scenario || '').trim(),
        query: String(raw.query || '').trim(),
        mode,
        engine: String(raw.engine || '').trim(),
        retrieval_mode: String(raw.retrieval_mode || 'legacy/unknown').trim(),
        catalog_version: String(raw.catalog_version || '').trim(),
        currency: String(raw.currency || '').trim().toUpperCase(),
        top6_ids: top6Ids,
        top6_risk_output: String(raw.top6_risk_output || ''),
        task_seconds: Number.isNaN(taskSeconds) ? null : taskSeconds,
        top6_hit: Number.isNaN(top6Hit) ? null : top6Hit,
        gold_risk_count: goldRisk,
        matched_risk_count: matchedRisk,
        parse_fields_correct: parseCorrect,
        parse_fields_total: parseTotal,
        __row_number: line
      });
    });

    const latestByKey = new Map();
    let duplicateRows = 0;
    valid.forEach(row => {
      const key = JSON.stringify([row.participant_id || '', row.case_id, row.mode]);
      if (latestByKey.has(key)) {
        duplicateRows += 1;
        const previous = latestByKey.get(key);
        const oldTime = Date.parse(previous.timestamp || '') || 0;
        const newTime = Date.parse(row.timestamp || '') || 0;
        if (newTime >= oldTime) latestByKey.set(key, row);
      } else {
        latestByKey.set(key, row);
      }
    });
    if (duplicateRows) warnings.unshift('发现 ' + duplicateRows + ' 条重复的“参与者 + 用例 + 模式”记录；描述统计和配对分析仅保留时间戳较新的记录。');
    if (invalidRows) warnings.unshift('已排除 ' + invalidRows + ' 条结构无效记录。');

    return {
      rows: Array.from(latestByKey.values()),
      warnings,
      invalidRows,
      invalidAnnotations,
      duplicateRows,
      sourceRows: inputRows.length
    };
  }

  function mean(values) {
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  }

  function median(values) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function jaccard(left, right) {
    const a = new Set(left);
    const b = new Set(right);
    const union = new Set([...a, ...b]);
    if (!union.size) return null;
    let intersection = 0;
    a.forEach(value => { if (b.has(value)) intersection += 1; });
    return intersection / union.size;
  }

  function summarize(rows) {
    const byMode = {};
    MODES.forEach(mode => {
      const group = rows.filter(row => row.mode === mode.key);
      const times = group.map(row => row.task_seconds).filter(value => value !== null);
      const hits = group.filter(row => row.top6_hit !== null);
      const riskRows = group.filter(row => row.gold_risk_count !== null && row.matched_risk_count !== null);
      const parseRows = group.filter(row => row.mode === 'assisted' && row.parse_fields_correct !== null && row.parse_fields_total !== null);
      const goldRisks = riskRows.reduce((sum, row) => sum + row.gold_risk_count, 0);
      const matchedRisks = riskRows.reduce((sum, row) => sum + row.matched_risk_count, 0);
      const parseTotal = parseRows.reduce((sum, row) => sum + row.parse_fields_total, 0);
      const parseCorrect = parseRows.reduce((sum, row) => sum + row.parse_fields_correct, 0);
      byMode[mode.key] = {
        records: group.length,
        cases: new Set(group.map(row => row.case_id)).size,
        timed: times.length,
        mean_seconds: mean(times),
        median_seconds: median(times),
        min_seconds: times.length ? Math.min(...times) : null,
        max_seconds: times.length ? Math.max(...times) : null,
        annotated_hits: hits.length,
        hit_count: hits.reduce((sum, row) => sum + row.top6_hit, 0),
        hit_rate: hits.length ? hits.reduce((sum, row) => sum + row.top6_hit, 0) / hits.length : null,
        risk_annotated_records: riskRows.length,
        gold_risk_count: goldRisks,
        matched_risk_count: matchedRisks,
        risk_recall: goldRisks > 0 ? matchedRisks / goldRisks : null,
        parse_annotated_records: parseRows.length,
        parse_fields_total: parseTotal,
        parse_fields_correct: parseCorrect,
        parse_accuracy: parseTotal > 0 ? parseCorrect / parseTotal : null
      };
    });

    const groups = new Map();
    rows.forEach(row => {
      const key = JSON.stringify([row.participant_id || '', row.case_id]);
      if (!groups.has(key)) groups.set(key, new Map());
      groups.get(key).set(row.mode, row);
    });

    const pairedCases = [];
    let completeGroups = 0;
    let catalogMismatchGroups = 0;
    let currencyMismatchGroups = 0;
    let queryMismatchGroups = 0;
    let missingCatalogGroups = 0;
    groups.forEach((modeMap, key) => {
      if (!MODES.every(mode => modeMap.has(mode.key))) return;
      completeGroups += 1;
      const trio = MODES.map(mode => modeMap.get(mode.key));
      const versions = new Set(trio.map(row => row.catalog_version));
      const currencies = new Set(trio.map(row => row.currency));
      const queries = new Set(trio.map(row => row.query));
      if (versions.size !== 1) { catalogMismatchGroups += 1; return; }
      if (!trio[0].catalog_version || trio[0].catalog_version === 'unknown') { missingCatalogGroups += 1; return; }
      if (currencies.size !== 1 || !trio[0].currency || trio[0].currency === 'UNKNOWN') { currencyMismatchGroups += 1; return; }
      if (queries.size !== 1 || !trio[0].query) { queryMismatchGroups += 1; return; }
      pairedCases.push({ key, rows: Object.fromEntries(trio.map(row => [row.mode, row])) });
    });

    const pairDefinitions = [
      { key: 'traditional_vs_baseline', label: 'B − A', left: 'baseline', right: 'traditional' },
      { key: 'assisted_vs_baseline', label: 'C − A', left: 'baseline', right: 'assisted' },
      { key: 'assisted_vs_traditional', label: 'C − B', left: 'traditional', right: 'assisted' }
    ];
    const pairedComparisons = pairDefinitions.map(definition => {
      const deltas = [];
      const overlaps = [];
      pairedCases.forEach(pair => {
        const left = pair.rows[definition.left];
        const right = pair.rows[definition.right];
        if (left.task_seconds !== null && right.task_seconds !== null) deltas.push(right.task_seconds - left.task_seconds);
        const overlap = jaccard(left.top6_ids, right.top6_ids);
        if (overlap !== null) overlaps.push(overlap);
      });
      return {
        ...definition,
        timed_pairs: deltas.length,
        mean_delta_seconds: mean(deltas),
        median_delta_seconds: median(deltas),
        overlap_pairs: overlaps.length,
        mean_jaccard: mean(overlaps)
      };
    });

    return {
      total_records: rows.length,
      unique_cases: new Set(rows.map(row => row.case_id)).size,
      participants: new Set(rows.map(row => row.participant_id).filter(Boolean)).size,
      by_mode: byMode,
      complete_groups: completeGroups,
      paired_groups: pairedCases.length,
      catalog_mismatch_groups: catalogMismatchGroups,
      currency_mismatch_groups: currencyMismatchGroups,
      query_mismatch_groups: queryMismatchGroups,
      missing_catalog_groups: missingCatalogGroups,
      incomplete_groups: groups.size - completeGroups,
      paired_comparisons: pairedComparisons,
      paired_cases: pairedCases
    };
  }

  function csvEscape(value) {
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function toCsv(headers, rows) {
    return '\uFEFF' + [headers.map(csvEscape).join(','), ...rows.map(row => headers.map(key => csvEscape(row[key])).join(','))].join('\r\n');
  }

  function buildAnnotationTemplate(rows) {
    const headers = [...BASE_COLUMNS, ...ANNOTATION_COLUMNS];
    const output = rows.map(row => {
      const record = {};
      headers.forEach(key => {
        if (ANNOTATION_COLUMNS.includes(key)) record[key] = '';
        else if (key === 'top6_ids' && Array.isArray(row.top6_ids)) record[key] = row.top6_ids.join('|');
        else record[key] = row[key] ?? '';
      });
      return record;
    });
    return toCsv(headers, output);
  }

  function buildSummaryCsv(summary) {
    const headers = ['type', 'mode_or_pair', 'records_or_pairs', 'cases', 'timed_count', 'mean_seconds', 'median_seconds', 'hit_annotated_n', 'top6_hit_rate', 'gold_risk_count', 'matched_risk_count', 'risk_recall', 'parse_fields_total', 'parse_fields_correct', 'parse_accuracy', 'mean_jaccard', 'mean_delta_seconds'];
    const rows = MODES.map(mode => {
      const stat = summary.by_mode[mode.key];
      return {
        type: 'mode',
        mode_or_pair: mode.key,
        records_or_pairs: stat.records,
        cases: stat.cases,
        timed_count: stat.timed,
        mean_seconds: stat.mean_seconds,
        median_seconds: stat.median_seconds,
        hit_annotated_n: stat.annotated_hits,
        top6_hit_rate: stat.hit_rate,
        gold_risk_count: stat.gold_risk_count,
        matched_risk_count: stat.matched_risk_count,
        risk_recall: stat.risk_recall,
        parse_fields_total: stat.parse_fields_total,
        parse_fields_correct: stat.parse_fields_correct,
        parse_accuracy: stat.parse_accuracy
      };
    });
    summary.paired_comparisons.forEach(pair => rows.push({
      type: 'paired_comparison',
      mode_or_pair: pair.label,
      records_or_pairs: pair.timed_pairs,
      mean_delta_seconds: pair.mean_delta_seconds,
      mean_jaccard: pair.mean_jaccard
    }));
    return toCsv(headers, rows);
  }

  function buildMarkdownReport(summary, meta) {
    const lines = [
      '# RE:MARKET v1.3 实验数据分析报告',
      '',
      '- 数据来源：' + (meta.source || '未注明'),
      '- 生成时间：' + (meta.generated_at || new Date().toISOString()),
      '- 有效记录：' + summary.total_records,
      '- 涉及用例：' + summary.unique_cases,
      '- 参与者数（仅统计提供 participant_id 的记录）：' + summary.participants,
      '- 完整 A/B/C 用例组：' + summary.complete_groups,
      '- 可配对比较用例组：' + summary.paired_groups,
      '',
      '## 1. 分模式描述统计',
      '',
      '| 模式 | 记录数 | 用例数 | 有计时记录 | 平均页面操作时长（秒） | 中位数（秒） | Top-6 人工标注数 | Top-6 命中率 | 风险召回率 | 解析字段准确率 |',
      '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|'
    ];
    MODES.forEach(mode => {
      const s = summary.by_mode[mode.key];
      lines.push('| ' + mode.label + ' | ' + s.records + ' | ' + s.cases + ' | ' + s.timed + ' | ' + fmt(s.mean_seconds, 2) + ' | ' + fmt(s.median_seconds, 2) + ' | ' + s.annotated_hits + ' | ' + fmtPct(s.hit_rate) + ' | ' + fmtPct(s.risk_recall) + ' | ' + fmtPct(s.parse_accuracy) + ' |');
    });
    lines.push(
      '',
      '## 2. 配对比较',
      '',
      '| 比较 | 配对计时数 | 平均时长差（秒） | Top-6 平均 Jaccard 重合度 |',
      '|---|---:|---:|---:|'
    );
    summary.paired_comparisons.forEach(pair => {
      lines.push('| ' + pair.label + ' | ' + pair.timed_pairs + ' | ' + fmt(pair.mean_delta_seconds, 2) + ' | ' + fmtPct(pair.mean_jaccard) + ' |');
    });
    lines.push(
      '',
      '## 3. 数据质量与可比性',
      '',
      '- 完整但商品池版本不一致的用例组：' + summary.catalog_mismatch_groups,
      '- 完整但币种不一致的用例组：' + summary.currency_mismatch_groups,
      '- 完整但需求文本不一致的用例组：' + summary.query_mismatch_groups,
      '- 缺少商品池版本的完整用例组：' + summary.missing_catalog_groups,
      '- 缺少一个或多个模式的用例组：' + summary.incomplete_groups,
      '',
      '## 4. 解释边界',
      '',
      '- task_seconds 是页面按钮计时区间，不等同于规范受试者实验中的决策用时。',
      '- Top-6 Jaccard 仅表示商品 ID 集合重合程度，不代表推荐准确性。',
      '- Top-6 命中率、风险召回率和解析字段准确率只有在导入人工金标准标注后才计算；缺少标注时不推断。',
      '- 风险召回率分母为人工标注的已知风险总数，分子为人工确认正确识别的风险数。',
      '- 配对比较仅纳入同一参与者（若有）、同一 case_id、完全相同需求文本、同一商品池版本和同一币种的完整 A/B/C 记录。',
      '- 本报告为描述性分析，不自动宣称统计显著性或因果效果。'
    );
    return lines.join('\n') + '\n';
  }

  function fmt(value, digits) {
    return value === null || value === undefined || !Number.isFinite(value) ? '—' : Number(value).toFixed(digits);
  }

  function fmtPct(value) {
    return value === null || value === undefined || !Number.isFinite(value) ? '未标注' : (value * 100).toFixed(1) + '%';
  }

  function download(filename, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type: type || 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function renderAnalysis(normalized, source) {
    const rows = normalized.rows;
    const summary = summarize(rows);
    const status = document.getElementById('analysisStatus');
    const warnings = document.getElementById('analysisWarnings');
    const overview = document.getElementById('analysisOverview');
    const charts = document.getElementById('analysisCharts');
    const results = document.getElementById('analysisResults');
    const actions = document.getElementById('analysisActions');
    if (!status || !warnings || !overview || !charts || !results || !actions) return;

    status.textContent = rows.length
      ? '当前数据：' + source + ' · 有效记录 ' + rows.length + ' 条 · 用例 ' + summary.unique_cases + ' 个。'
      : '尚无可分析记录。请先完成 A/B/C 记录，或导入实验 CSV。';

    const warningItems = [...normalized.warnings];
    if (!rows.some(row => row.top6_hit !== null)) warningItems.push('未发现 top6_hit 人工标注：不会计算 Top-6 命中率。');
    if (!rows.some(row => row.gold_risk_count !== null && row.matched_risk_count !== null)) warningItems.push('未发现完整风险人工标注：不会计算风险召回率。');
    if (!rows.some(row => row.parse_fields_correct !== null && row.parse_fields_total !== null)) warningItems.push('未发现字段解析人工标注：不会计算解析字段准确率。');
    if (summary.catalog_mismatch_groups) warningItems.push(summary.catalog_mismatch_groups + ' 组完整用例因商品池版本不同，已排除配对比较。');
    if (summary.currency_mismatch_groups) warningItems.push(summary.currency_mismatch_groups + ' 组完整用例因币种不同，已排除配对比较。');
    if (summary.query_mismatch_groups) warningItems.push(summary.query_mismatch_groups + ' 组完整用例因需求文本不同，已排除配对比较。');
    if (summary.missing_catalog_groups) warningItems.push(summary.missing_catalog_groups + ' 组完整用例缺少商品池版本，已排除配对比较。');
    if (summary.incomplete_groups) warningItems.push(summary.incomplete_groups + ' 组用例未同时包含 A/B/C，未纳入配对比较。');
    warnings.innerHTML = warningItems.length
      ? '<ul>' + warningItems.map(item => '<li>' + escapeHtml(item) + '</li>').join('') + '</ul>'
      : '<p class="analysis-ok">数据结构检查通过；仍需结合标注规范解释结果。</p>';

    const timed = rows.filter(row => row.task_seconds !== null);
    const overallMean = mean(timed.map(row => row.task_seconds));
    overview.innerHTML = [
      ['有效记录', summary.total_records, '去重后记录数'],
      ['覆盖用例', summary.unique_cases, '不同 case_id 数'],
      ['完整 A/B/C', summary.complete_groups, '三个模式均有记录'],
      ['可配对用例', summary.paired_groups, '同需求、同商品池、同币种']
    ].map(card => '<div class="analysis-stat"><span>' + card[0] + '</span><strong>' + card[1] + '</strong><small>' + card[2] + '</small></div>').join('');

    const maxTime = Math.max(1, ...MODES.map(mode => summary.by_mode[mode.key].mean_seconds || 0));
    const bars = MODES.map(mode => {
      const stat = summary.by_mode[mode.key];
      const value = stat.mean_seconds;
      const width = value === null ? 0 : Math.max(0, Math.min(100, value / maxTime * 100));
      return '<div class="analysis-bar-row"><span>' + escapeHtml(mode.label) + '</span><div class="analysis-bar-track"><i style="width:' + width.toFixed(1) + '%"></i></div><b>' + fmt(value, 1) + (value === null ? '' : ' 秒') + '</b></div>';
    }).join('');
    charts.innerHTML = '<div class="analysis-chart-card"><h3>各模式平均页面操作时长</h3><p class="small">仅统计有效 task_seconds；不是受试者决策用时。总体均值：' + fmt(overallMean, 1) + (overallMean === null ? '' : ' 秒') + '</p>' + bars + '</div>';

    const modeRows = MODES.map(mode => {
      const stat = summary.by_mode[mode.key];
      return '<tr><td>' + escapeHtml(mode.label) + '</td><td>' + stat.records + '</td><td>' + stat.cases + '</td><td>' + stat.timed + '</td><td>' + fmt(stat.mean_seconds, 2) + '</td><td>' + fmt(stat.median_seconds, 2) + '</td><td>' + stat.annotated_hits + '</td><td>' + fmtPct(stat.hit_rate) + '</td><td>' + fmtPct(stat.risk_recall) + '</td><td>' + fmtPct(stat.parse_accuracy) + '</td></tr>';
    }).join('');
    const pairRows = summary.paired_comparisons.map(pair =>
      '<tr><td>' + pair.label + '</td><td>' + pair.timed_pairs + '</td><td>' + fmt(pair.mean_delta_seconds, 2) + '</td><td>' + fmt(pair.median_delta_seconds, 2) + '</td><td>' + pair.overlap_pairs + '</td><td>' + fmtPct(pair.mean_jaccard) + '</td></tr>'
    ).join('');
    results.innerHTML = '<h3>分模式描述统计</h3><div class="analysis-table-wrap"><table><thead><tr><th>模式</th><th>记录数</th><th>用例数</th><th>有计时</th><th>平均操作时长（秒）</th><th>中位数（秒）</th><th>命中标注数</th><th>Top-6 命中率</th><th>风险召回率</th><th>解析字段准确率</th></tr></thead><tbody>' + modeRows + '</tbody></table></div>' +
      '<h3>配对比较与 Top-6 重合</h3><p class="small">时长差按“右侧模式 − 左侧模式”计算；负值表示右侧模式记录的页面操作时长更短。Jaccard = 两个 Top-6 商品 ID 集合交集 / 并集。</p><div class="analysis-table-wrap"><table><thead><tr><th>比较</th><th>配对计时数</th><th>平均时长差（秒）</th><th>时长差中位数（秒）</th><th>重合样本数</th><th>平均 Jaccard</th></tr></thead><tbody>' + pairRows + '</tbody></table></div>';
    actions.hidden = rows.length === 0;
    root.__REMARKET_ANALYSIS_LAST__ = { normalized, summary, source };
    if (root.ReMarketStats) root.ReMarketStats.render(summary);
  }

  function initUi() {
    if (typeof document === 'undefined') return;
    const fileInput = document.getElementById('analysisFile');
    if (!fileInput) return;
    let currentNormalized = { rows: [], warnings: [], invalidRows: 0, invalidAnnotations: 0, duplicateRows: 0, sourceRows: 0 };
    let currentSource = '当前浏览器记录';

    function loadCurrentRecords() {
      try {
        const records = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        if (!Array.isArray(records) || !records.length) {
          currentNormalized = { rows: [], warnings: [], invalidRows: 0, invalidAnnotations: 0, duplicateRows: 0, sourceRows: 0 };
        } else {
          currentNormalized = normalizeRows(records);
        }
        currentSource = '当前浏览器记录';
        renderAnalysis(currentNormalized, currentSource);
      } catch (_) {
        currentNormalized = { rows: [], warnings: ['无法读取当前浏览器的实验记录。'], invalidRows: 0, invalidAnnotations: 0, duplicateRows: 0, sourceRows: 0 };
        renderAnalysis(currentNormalized, currentSource);
      }
    }

    document.getElementById('analysisCurrent').addEventListener('click', loadCurrentRecords);
    fileInput.addEventListener('change', async event => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      try {
        const records = parseCsv(await file.text());
        currentNormalized = normalizeRows(records);
        currentSource = 'CSV 文件：' + file.name;
        renderAnalysis(currentNormalized, currentSource);
      } catch (error) {
        document.getElementById('analysisStatus').textContent = error.message || 'CSV 导入失败。';
        document.getElementById('analysisWarnings').innerHTML = '';
        document.getElementById('analysisOverview').innerHTML = '';
        document.getElementById('analysisCharts').innerHTML = '';
        document.getElementById('analysisResults').innerHTML = '';
        document.getElementById('analysisActions').hidden = true;
        root.__REMARKET_ANALYSIS_LAST__ = null;
        if (root.ReMarketStats) root.ReMarketStats.render(null);
      } finally {
        fileInput.value = '';
      }
    });

    document.getElementById('analysisTemplate').addEventListener('click', () => {
      if (!currentNormalized.rows.length) return;
      download('remarket-annotation-template-v1.3.csv', buildAnnotationTemplate(currentNormalized.rows), 'text/csv;charset=utf-8');
    });
    document.getElementById('analysisReport').addEventListener('click', () => {
      const last = root.__REMARKET_ANALYSIS_LAST__;
      if (!last || !last.summary.total_records) return;
      download('remarket-analysis-report-v1.3.md', buildMarkdownReport(last.summary, { source: last.source }), 'text/markdown;charset=utf-8');
    });
    document.getElementById('analysisSummaryCsv').addEventListener('click', () => {
      const last = root.__REMARKET_ANALYSIS_LAST__;
      if (!last || !last.summary.total_records) return;
      download('remarket-analysis-summary-v1.3.csv', buildSummaryCsv(last.summary), 'text/csv;charset=utf-8');
    });

    loadCurrentRecords();
  }

  const api = {
    parseCsv,
    normalizeRows,
    summarize,
    buildAnnotationTemplate,
    buildSummaryCsv,
    buildMarkdownReport,
    fmt,
    fmtPct
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReMarketAnalysis = api;

  if (typeof document !== 'undefined') initUi();
})(typeof window !== 'undefined' ? window : globalThis);
