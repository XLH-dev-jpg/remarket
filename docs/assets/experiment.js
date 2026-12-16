(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const QUERIES = Array.isArray(window.REMARKET_QUERIES) ? window.REMARKET_QUERIES : [];
  const STORAGE_KEY = 'remarket.experiment.records.v1.2';
  const MODES = [
    { key: 'baseline', label: 'A · 无 AI' },
    { key: 'traditional', label: 'B · 传统筛选' },
    { key: 'assisted', label: 'C · AI 辅助' }
  ];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
  let records = [];
  let startedAt = null;
  let timerKey = null;
  const participant = () => $('participantId').value.trim().toUpperCase();
  const validParticipant = () => ReMarketGold.validParticipant(participant());
  const taskKey = state => JSON.stringify([participant(), currentCase().case_id, state.query, state.mode, state.engine, state.catalog_version, state.currency, state.retrieval_mode]);
  function updateParticipantOrder() {
    const order=ReMarketGold.suggestedOrder(participant(), $('caseSelect').value);
    $('participantOrder').textContent=!validParticipant()?'编号格式错误：请使用 P001 等匿名编号。':order.length?'建议模式顺序：'+order.map(m=>MODES.find(x=>x.key===m).label.split(' · ')[0]).join(' → ')+'（轮换分配，非随机抽签）':'未编号或自定义需求：可自由选择模式。';
  }

  function readRecords() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.filter(row => row && typeof row === 'object') : [];
    } catch (_) {
      return [];
    }
  }

  function saveRecords() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
      return true;
    } catch (_) {
      $('feedback').textContent = '浏览器存储失败：请检查隐私模式或本地存储空间。当前页面记录尚未可靠保存。';
      return false;
    }
  }

  function shortHash(value) {
    let hash = 2166136261;
    for (const char of String(value || '')) {
      hash ^= char.codePointAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  function currentCase() {
    const query = $('query').value.trim();
    const selected = QUERIES.find(item => item.id === $('caseSelect').value);
    if (selected && selected.query === query) {
      return { case_id: selected.id, scenario: selected.scenario, query };
    }
    return { case_id: 'CUSTOM-' + shortHash(query), scenario: '自定义需求', query };
  }

  function updateCaseNote() {
    const selected = QUERIES.find(item => item.id === $('caseSelect').value);
    const query = $('query').value.trim();
    if (selected && selected.query === query) {
      $('caseNote').textContent = selected.id + ' · ' + selected.scenario + '：固定用例，A/B/C 请使用同一条需求。';
    } else if (query) {
      $('caseNote').textContent = '当前需求与固定用例不一致，将记录为自定义用例，不计入 Q01–Q20 完成进度。';
    } else {
      $('caseNote').textContent = '选择 Q01–Q20 自动载入对应需求；编辑需求后将按自定义用例记录。';
    }
  }

  function renderSummary() {
    const fixedIds = new Set(QUERIES.map(item => item.id));
    const participantRows = records.filter(row => (row.participant_id || '') === participant());
    $('count').textContent = String(records.length);
    $('experimentStats').innerHTML = MODES.map(mode => {
      const rows = participantRows.filter(row => row.mode === mode.key && fixedIds.has(row.case_id));
      const completed = new Set(rows.map(row => row.case_id)).size;
      const times = rows.filter(row => row.task_seconds !== '' && row.task_seconds != null).map(row => Number(row.task_seconds)).filter(value => Number.isFinite(value) && value >= 0);
      const average = times.length ? (times.reduce((sum, value) => sum + value, 0) / times.length).toFixed(1) + ' 秒' : '暂无计时';
      return '<div class="experiment-stat"><span>' + esc(mode.label) + '</span><strong>' + completed + ' / ' + QUERIES.length + ' 条</strong><small>已记录用例 · 平均操作时长：' + esc(average) + '</small></div>';
    }).join('');

    const rows = QUERIES.map(item => {
      const cells = MODES.map(mode => {
        const record = participantRows.find(row => row.case_id === item.id && row.mode === mode.key);
        if (!record) return '<td><span class="pending">待完成</span></td>';
        const time = record.task_seconds === '' || record.task_seconds == null ? '未计时' : Number(record.task_seconds).toFixed(1) + ' 秒';
        return '<td><span class="done">已记录</span><small>' + esc(time) + '</small></td>';
      }).join('');
      return '<tr><td><b>' + esc(item.id) + '</b><small>' + esc(item.scenario) + '</small></td>' + cells + '</tr>';
    }).join('');
    $('experimentTable').innerHTML = '<div class="table-scroll"><table><thead><tr><th>测试用例</th><th>A · 无 AI</th><th>B · 传统筛选</th><th>C · AI 辅助</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    document.dispatchEvent(new CustomEvent('remarket:records',{detail:records.slice()}));
  }

  function recordCurrentMode() {
    const state = window.REMARKET_GET_STATE ? window.REMARKET_GET_STATE() : null;
    if (!state || !state.query || !state.ready || !validParticipant()) {
      $('feedback').textContent = '请确认匿名编号有效，并先对当前需求成功执行解析或推荐。';
      return;
    }
    const item = currentCase();
    const duplicate = records.findIndex(row => (row.participant_id || '') === participant() && row.case_id === item.case_id && row.mode === state.mode);
    if (duplicate >= 0 && !window.confirm(item.case_id + ' 的 ' + state.mode + ' 模式已有记录，是否覆盖？')) return;

    if (startedAt !== null && timerKey !== taskKey(state)) {
      startedAt = null; timerKey = null;
      $('feedback').textContent = '任务、参与者或模式已改变，请重新计时后记录。'; return;
    }
    const elapsed = startedAt === null ? '' : Number(((performance.now() - startedAt) / 1000).toFixed(2));
    const products = Array.isArray(state.results) ? state.results.slice(0, 6) : [];
    const row = {
      timestamp: new Date().toISOString(),
      participant_id: participant(),
      case_id: item.case_id,
      scenario: item.scenario,
      query: item.query,
      mode: state.mode,
      engine: state.engine || 'none',
      retrieval_mode: state.retrieval_mode || 'unknown',
      catalog_version: state.catalog_version || 'unknown',
      currency: state.currency || 'unknown',
      filters: JSON.stringify(state.filters || {}),
      top6_ids: products.map(product => product.id).join('|'),
      top6_risk_output: state.mode === 'assisted' ? products.map(product => product.risk_warning || product.risk || '').join('|') : '',
      task_seconds: elapsed,
      requirement_json: state.requirement ? JSON.stringify(state.requirement) : ''
    };
    if (duplicate >= 0) records.splice(duplicate, 1);
    records.push(row);
    startedAt = null;
    const persisted = saveRecords();
    renderSummary();
    if (!persisted) return;
    $('feedback').textContent = '已保存 ' + item.case_id + ' · ' + state.mode + '；' + (elapsed === '' ? '本次未计时。' : '页面操作时长 ' + elapsed + ' 秒。');
  }

  function exportCsv() {
    if (!records.length) {
      $('feedback').textContent = '当前没有可导出的实验记录。';
      return;
    }
    const keys = ['timestamp', 'participant_id', 'case_id', 'scenario', 'query', 'mode', 'engine', 'retrieval_mode', 'catalog_version', 'currency', 'filters', 'top6_ids', 'top6_risk_output', 'task_seconds', 'requirement_json'];
    const quote = value => {
      const safe = String(value ?? '').replace(/^[=+\-@\t\r]/, char => "'" + char).replace(/"/g, '""');
      return '"' + safe + '"';
    };
    const csv = '\uFEFF' + [keys.join(','), ...records.map(row => keys.map(key => quote(row[key])).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'remarket-experiment-records-v1.4.csv';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function init() {
    records = readRecords();
    try {$('participantId').value=localStorage.getItem('remarket.participant.v1.4')||'';}catch(_){}
    $('participantId').addEventListener('change',()=>{
      $('participantId').value=participant();
      if(startedAt!==null)timerKey='changed';
      if(validParticipant())try{localStorage.setItem('remarket.participant.v1.4',participant());}catch(_){}
      updateParticipantOrder();renderSummary();
    });
    $('caseSelect').innerHTML = '<option value="">自定义需求</option>' + QUERIES.map(item =>
      '<option value="' + esc(item.id) + '">' + esc(item.id + ' · ' + item.scenario + ' · ' + item.query.slice(0, 26)) + '</option>'
    ).join('');

    $('caseSelect').addEventListener('change', () => {
      if(startedAt!==null)timerKey='changed';
      const selected = QUERIES.find(item => item.id === $('caseSelect').value);
      if (selected && window.REMARKET_LOAD_QUERY) window.REMARKET_LOAD_QUERY(selected.query);
      updateCaseNote(); updateParticipantOrder();
    });
    $('query').addEventListener('input', () => {
      if(startedAt!==null)timerKey='changed';
      const selected = QUERIES.find(item => item.id === $('caseSelect').value);
      if (selected && selected.query !== $('query').value.trim()) $('caseSelect').value = '';
      updateCaseNote(); updateParticipantOrder();
    });
    document.querySelectorAll('[data-mode], [data-q], #analyze, #llm').forEach(button=>button.addEventListener('click',()=>{if(startedAt!==null)timerKey='changed';}));
    $('startTimer').onclick = () => {
      const state=window.REMARKET_GET_STATE();
      if (!state.ready || !validParticipant()) {
        $('feedback').textContent = '请确认编号有效，并先成功解析当前购物需求。';
        return;
      }
      startedAt = performance.now(); timerKey=taskKey(state);
      $('feedback').textContent = '计时已开始。完成当前模式判断后，点击“记录当前模式”。';
    };
    $('record').onclick = recordCurrentMode;
    $('clear').onclick = () => {
      if (!records.length) return;
      if (!window.confirm('确定清空当前浏览器保存的全部实验记录？此操作不可撤销。')) return;
      records = [];
      startedAt = null;
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
      renderSummary();
      $('feedback').textContent = '实验记录已从当前浏览器清空。';
    };
    $('export').onclick = exportCsv;
    updateCaseNote(); updateParticipantOrder();
    renderSummary();
  }

  init();
})();
