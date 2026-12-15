'use strict';

const $ = id => document.getElementById(id);
const PRODUCTS = window.REMARKET_PRODUCTS || [];
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

let mode = 'assisted';
let requirement = ReMarket.parse($('query').value);
let submittedQuery = $('query').value;
let page = 0;
let results = [];
let records = [];
let modelResults = null;
let modelType = 'rule';
let busy = false;
let timerStartedAt = null;

const MODE_NAMES = { baseline: '无 AI 基线', traditional: '传统条件筛选', assisted: 'AI 辅助推荐' };
const DIMENSION_NAMES = {
  functionality_match: '需求功能匹配', budget_fit: '预算符合度', risk_match: '风险匹配度',
  condition_quality: '成色质量', brand_attitude: '品牌态度'
};

function fillSelect(id, values) {
  $(id).innerHTML = '<option value="">不限</option>' + [...new Set(values)].sort().map(value => `<option value="${esc(value)}">${esc(value)}</option>`).join('');
}

fillSelect('category', PRODUCTS.map(product => product.cat));
fillSelect('brand', PRODUCTS.map(product => product.brand));
fillSelect('condition', PRODUCTS.map(product => product.cond));
$('total').textContent = PRODUCTS.length;

function currentFilters() {
  return {
    category: $('category').value,
    brand: $('brand').value,
    condition: $('condition').value,
    min: $('min').value === '' ? null : Number($('min').value),
    max: $('max').value === '' ? null : Number($('max').value)
  };
}

function renderRequirement() {
  const values = {
    '预算上限': requirement.budget_max == null ? '未指定' : `¥${Number(requirement.budget_max).toLocaleString('zh-CN')}`,
    '商品品类': requirement.category || '不限',
    '重点偏好': (requirement.key_factors || []).join('、') || '未指定',
    '不在意因素': (requirement.indifferent_factors || []).join('、') || '未指定',
    '风险敏感度': requirement.risk_sensitivity || '中'
  };
  $('parsed').innerHTML = Object.entries(values).map(([key, value]) => `<div><span>${esc(key)}</span><strong>${esc(value)}</strong></div>`).join('');
}

function renderCards() {
  const totalPages = Math.max(1, Math.ceil(results.length / 6));
  page = Math.max(0, Math.min(page, totalPages - 1));
  $('page').textContent = `${page + 1} / ${totalPages}`;
  $('prev').disabled = page === 0;
  $('next').disabled = page >= totalPages - 1;
  $('resultCount').textContent = `${results.length} 件商品 · 每页 6 件`;

  $('cards').innerHTML = results.slice(page * 6, page * 6 + 6).map(product => {
    const assisted = mode === 'assisted';
    const riskText = product.risk_warning || product.risk || '当前样本未提供明确风险记录，仍需自行验机';
    return `<article class="card">
      <div class="cardtop">
        <span class="device" aria-hidden="true">${product.cat === '手机' ? '▯' : product.cat === '笔记本' ? '▰' : '◇'}</span>
        ${assisted ? `<span class="score">${esc(product.score)} / 100</span>` : `<span class="badge">${esc(product.cat)}</span>`}
      </div>
      <div class="cardbody">
        <div class="meta">${esc(product.brand)} · ${esc(product.cond)} · 模拟商品</div>
        <h3>${esc(product.name)}</h3>
        <div class="price">¥${Number(product.price).toLocaleString('zh-CN')}</div>
        ${assisted ? `<div class="grade">${esc(product.grade || '匹配评分')} · ${esc(product.engine === 'glm' ? 'GLM' : '规则引擎')}</div>
          <div class="bar"><i style="width:${Math.max(0, Math.min(100, Number(product.score) || 0))}%"></i></div>
          <div class="reason"><b>匹配依据</b><br>${esc(product.reason || '查看评分明细')}</div>
          <div class="risk"><b>风险提示</b><br>${esc(riskText)}</div>`
          : `<p class="small">${esc(product.description)}</p>`}
      </div>
      <div class="cardfoot"><button data-detail="${esc(product.id)}">查看商品详情</button></div>
    </article>`;
  }).join('') || '<div class="empty">没有符合条件的商品。请调整品类或价格区间；系统不会自动混入其他品类。</div>';
}

function render() {
  document.querySelectorAll('[data-mode]').forEach(button => {
    button.classList.toggle('active', button.dataset.mode === mode);
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  });
  $('filters').hidden = mode !== 'traditional';
  $('filters').style.display = mode === 'traditional' ? 'grid' : 'none';
  $('resultTitle').textContent = MODE_NAMES[mode];
  renderRequirement();

  if (mode === 'baseline') {
    results = ReMarket.recommend(PRODUCTS, requirement, 'baseline');
    $('modeNote').textContent = '按当前商品池的原始顺序展示，不进行 AI 评分、筛选或解释。';
  } else if (mode === 'traditional') {
    results = ReMarket.recommend(PRODUCTS, requirement, 'traditional', currentFilters());
    $('modeNote').textContent = '按品类、品牌、成色和价格区间手动筛选；过滤后保留原始顺序，不额外排序。';
  } else if (modelResults !== null) {
    results = modelResults;
    $('modeNote').textContent = '本地 GLM 模式：品类与预算（1.2 倍容差）粗筛，最多 30 个候选，五维评分后输出 Top 20；Top 5 提供模型解释。风险字段保留原文依据。';
  } else {
    results = ReMarket.recommend(PRODUCTS, requirement, 'assisted');
    $('modeNote').textContent = '公开网页使用可复现规则引擎：品类与预算（1.2 倍容差）粗筛，最多 30 个候选，五维加权排序并输出 Top 20。不是实时大模型推理。';
  }
  renderCards();
}

function analyze() {
  const query = $('query').value.trim();
  if (!query) {
    $('error').textContent = '请输入购物需求。';
    return;
  }
  $('error').textContent = '';
  submittedQuery = query;
  requirement = ReMarket.parse(query);
  modelResults = null;
  modelType = 'rule';
  mode = 'assisted';
  page = 0;
  timerStartedAt = null;
  render();
}

$('analyze').onclick = analyze;
document.querySelectorAll('[data-q]').forEach(button => {
  button.onclick = () => { $('query').value = button.dataset.q; analyze(); };
});
document.querySelectorAll('[data-mode]').forEach(button => {
  button.onclick = () => { mode = button.dataset.mode; page = 0; render(); };
});
['category', 'brand', 'condition', 'min', 'max'].forEach(id => {
  $(id).onchange = () => { page = 0; render(); };
});
$('prev').onclick = () => { page -= 1; renderCards(); };
$('next').onclick = () => { page += 1; renderCards(); };
$('close').onclick = () => $('detail').close();

$('cards').onclick = event => {
  const button = event.target.closest('[data-detail]');
  if (!button) return;
  const product = results.find(item => String(item.id) === button.dataset.detail);
  if (!product) return;
  const parts = product.parts && product.weights
    ? `<h3>五维评分明细</h3><div class="score-breakdown">${Object.entries(product.parts).map(([key, value]) => `<div><span>${esc(DIMENSION_NAMES[key] || key)}</span><b>${Math.round(value)} 分</b><small>权重 ${Number(product.weights[key]).toFixed(1)}%</small></div>`).join('')}</div>`
    : '';
  const riskItems = Array.isArray(product.risk_items) && product.risk_items.length
    ? `<h3>已校验风险证据</h3>${product.risk_items.map(item => `<p class="risk"><b>${esc(item.severity)}</b> · ${esc(item.description)}<br><small>原文证据：${esc(item.evidence)}</small></p>`).join('')}`
    : '';
  $('detailContent').innerHTML = `<h2>${esc(product.name)}</h2>
    <p>¥${Number(product.price).toLocaleString('zh-CN')} · ${esc(product.cond)} · ${esc(product.brand)}</p>
    <p><b>模拟描述：</b>${esc(product.description)}</p><p><b>数据来源：</b>${esc(product.source || '公开演示模拟数据')}</p>
    ${mode === 'assisted' ? `<p><b>匹配分：</b>${esc(product.score)} / 100 · ${esc(product.grade || '')}</p><div class="reason">${esc(product.reason || '')}</div><div class="risk">${esc(product.risk_warning || product.risk || '当前样本未提供明确风险记录，仍需自行验机。')}</div>${parts}${riskItems}` : ''}
    <p class="small">本项目不支持真实交易或实物鉴定；请独立核实商品描述、维修记录和售后条件。</p>`;
  $('detail').showModal();
};

$('startTimer').onclick = () => {
  timerStartedAt = performance.now();
  $('feedback').textContent = '计时已开始。完成当前模式判断后，点击“记录当前模式”。';
};

$('record').onclick = () => {
  const elapsed = timerStartedAt === null ? '' : ((performance.now() - timerStartedAt) / 1000).toFixed(2);
  const filter = mode === 'traditional' ? currentFilters() : {};
  records.push({
    timestamp: new Date().toISOString(), query: submittedQuery, mode,
    engine: mode === 'assisted' ? (modelResults !== null ? 'glm' : 'rule') : 'none',
    filters: JSON.stringify(filter), top6_ids: results.slice(0, 6).map(item => item.id).join('|'),
    top6_risk_output: mode === 'assisted' ? results.slice(0, 6).map(item => item.risk_warning || item.risk || '').join('|') : '',
    task_seconds: elapsed
  });
  $('count').textContent = records.length;
  $('feedback').textContent = elapsed ? `已记录当前模式，任务计时 ${elapsed} 秒。` : '已记录当前模式；本次未启动计时，task_seconds 留空。';
  timerStartedAt = null;
};

$('clear').onclick = () => {
  records = [];
  $('count').textContent = '0';
  $('feedback').textContent = '当前页面内的实验记录已清空。';
};

$('export').onclick = () => {
  if (!records.length) {
    $('feedback').textContent = '请先记录至少一组结果。';
    return;
  }
  const keys = ['timestamp', 'query', 'mode', 'engine', 'filters', 'top6_ids', 'top6_risk_output', 'task_seconds'];
  const quote = value => `"${String(value ?? '').replace(/^[=+\-@\t\r]/, char => `'${char}`).replace(/"/g, '""')}"`;
  const csv = '\ufeff' + [keys.join(','), ...records.map(record => keys.map(key => quote(record[key])).join(','))].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'remarket-experiment-records.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

if (location.protocol.startsWith('http')) {
  fetch('/api/status').then(response => response.ok ? response.json() : null).then(status => {
    if (status && status.llm) {
      $('llm').hidden = false;
      $('connection').textContent = `本地服务 · ${status.model || 'GLM'} 可用`;
    }
  }).catch(() => {});
}

$('llm').onclick = async () => {
  if (busy) return;
  const query = $('query').value.trim();
  if (!query) { $('error').textContent = '请先输入购物需求。'; return; }
  busy = true;
  $('llm').disabled = true;
  $('analyze').disabled = true;
  $('error').textContent = '正在调用本地 GLM 服务…';
  try {
    const response = await fetch('/api/recommend', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query })
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || '模型调用失败');
    submittedQuery = query;
    requirement = payload.requirement;
    modelResults = payload.products || [];
    modelType = 'glm';
    mode = 'assisted';
    page = 0;
    timerStartedAt = null;
    $('error').textContent = '';
    render();
  } catch (error) {
    $('error').textContent = `${error.message}；可使用“解析并推荐”切换回规则演示。`;
  } finally {
    busy = false;
    $('llm').disabled = false;
    $('analyze').disabled = false;
  }
};

render();
