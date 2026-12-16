'use strict';

const $ = id => document.getElementById(id);
const PRODUCTS = window.REMARKET_PRODUCTS || [];
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const CATALOG_CURRENCY = String(PRODUCTS[0]?.currency || 'CNY').toUpperCase();
let activeCurrency = CATALOG_CURRENCY;
const CURRENCY_SYMBOLS = { CNY: '¥', USD: '$', EUR: '€', GBP: '£', HKD: 'HK$', JPY: '¥' };
const formatPrice = (value, currency = activeCurrency) => (CURRENCY_SYMBOLS[currency] || (currency + ' ')) + Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
const currencyError = query => {
  const requested = ReMarket.detectCurrency(query);
  if (requested === 'AMBIGUOUS') return '需求中的 ¥ 符号可能指 CNY 或 JPY，请明确写出人民币/CNY 或日元/JPY。';
  return requested && requested !== activeCurrency
    ? '当前商品库币种为 ' + activeCurrency + '，但需求中检测到 ' + requested + '。系统不自动换算汇率，请统一币种后再试。'
    : '';
};

let mode = 'assisted';
let requirement = ReMarket.parse($('query').value);
let submittedQuery = $('query').value.trim();
let analysisValid = true;
let page = 0;
let results = [];
let modelResults = null;
let modelCurrency = null;
let modelCatalogVersion = null;
let modelRetrievalMode = null;
let busy = false;
let catalogVersion = 'demo-20-v1.2';

const MODE_NAMES = { baseline: '无 AI 基线', traditional: '传统条件筛选', assisted: 'AI 辅助推荐' };
const RETRIEVAL_NAMES = {
  chroma: 'Chroma 语义召回',
  'chroma+catalog': 'Chroma 语义召回 + 商品目录补足',
  catalog_fallback: '语义召回未命中有效候选，已回退商品目录',
  catalog: '商品目录召回（向量检索不可用或未返回结果）'
};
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
    max: $('max').value === '' ? null : Number($('max').value),
    sort: $('sort')?.value || 'source'
  };
}

function renderRequirement() {
  const values = {
    '预算上限': requirement.budget_max == null ? '未指定' : formatPrice(requirement.budget_max),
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
        <span class="device device-art" aria-hidden="true" data-device="${esc(product.cat)}"><i></i></span>
        ${assisted ? `<span class="score">${esc(product.score)} / 100</span>` : `<span class="badge">${esc(product.cat)}</span>`}
      </div>
      <div class="cardbody">
        <div class="meta">${esc(product.brand)} · ${esc(product.cond)} · 模拟商品</div>
        <h3>${esc(product.name)}</h3>
        <div class="price">${esc(formatPrice(product.price, product.currency || CATALOG_CURRENCY))}</div>
        ${assisted ? `<div class="grade">${esc(product.grade || '匹配评分')} · ${esc(product.engine === 'glm' ? 'GLM' : '规则引擎')}</div>
          ${product.engine === 'glm' ? '<div class="small">模型估计分 · 非实测准确率</div>' : ''}
          <div class="bar"><i style="width:${Math.max(0, Math.min(100, Number(product.score) || 0))}%"></i></div>
          <div class="reason"><b>${esc(product.engine === 'glm' ? '评分与证据摘要' : '匹配依据')}</b><br>${esc(product.reason || '查看评分明细')}</div>
          <div class="risk"><b>风险提示</b><br>${esc(riskText)}</div>`
          : `<p class="small">${esc(product.description)}</p>`}
      </div>
      <div class="cardfoot"><button data-detail="${esc(product.id)}">查看详情 <span aria-hidden="true">›</span></button>${catalogVersion === 'demo-20-v1.2' && mode === 'assisted' && modelResults === null ? `<button class="save-button shop-only" data-save="${esc(product.id)}" aria-pressed="false">收藏</button>` : ''}</div>
    </article>`;
  }).join('') || '<div class="empty"><span class="empty-symbol" aria-hidden="true"></span><h3>暂时没有匹配商品。</h3><p>试着放宽预算或调整品类。系统不会自动混入其他品类。</p></div>';
  document.dispatchEvent(new Event('remarket:render'));
}

function render() {
  document.querySelectorAll('[data-mode]').forEach(button => {
    button.classList.toggle('active', button.dataset.mode === mode);
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  });
  $('filters').hidden = mode !== 'traditional';
  $('filters').style.display = mode === 'traditional' ? 'grid' : 'none';
  $('resultTitle').textContent = MODE_NAMES[mode];
  if (mode === 'assisted' && modelResults !== null) {
    activeCurrency = modelCurrency || CATALOG_CURRENCY;
    catalogVersion = modelCatalogVersion || 'local-catalog-v1.2';
  } else {
    activeCurrency = CATALOG_CURRENCY;
    catalogVersion = 'demo-20-v1.2';
  }
  renderRequirement();

  if (mode === 'baseline') {
    results = ReMarket.recommend(PRODUCTS, requirement, 'baseline');
    $('modeNote').textContent = '按当前商品池的原始顺序展示，不进行 AI 评分、筛选或解释。';
  } else if (mode === 'traditional') {
    results = ReMarket.recommend(PRODUCTS, requirement, 'traditional', currentFilters());
    $('modeNote').textContent = '按品类、品牌、成色和价格区间手动筛选；可选价格或成色单一维度排序，默认保留原始顺序。';
  } else if (modelResults !== null) {
    results = modelResults;
    const retrievalLabel = RETRIEVAL_NAMES[modelRetrievalMode] || '召回方式未知';
    $('modeNote').textContent = `本地 GLM 模式（${retrievalLabel}）：最多 30 个候选，五维模型估计分后输出 Top 20；Top 5 仅展示经过商品原文校验的证据摘录。分数不是实测准确率。`;
  } else {
    results = ReMarket.recommend(PRODUCTS, requirement, 'assisted');
    $('modeNote').textContent = '公开网页使用可复现规则引擎：品类与预算（1.2 倍容差）粗筛，最多 30 个候选，五维加权排序并输出 Top 20。不是实时大模型推理。';
  }
  window.REMARKET_CURRENT_RESULTS = results;
  window.REMARKET_CURRENT_MODE = mode;
  window.REMARKET_CURRENT_ENGINE = mode === 'assisted' ? (modelResults !== null ? 'glm' : 'rule') : 'none';
  window.REMARKET_CURRENT_CATALOG_VERSION = catalogVersion;
  renderCards();
}

function analyze() {
  analysisValid = false;
  const query = $('query').value.trim();
  activeCurrency = CATALOG_CURRENCY;
  if (!query) {
    $('error').textContent = '请输入购物需求。';
    return;
  }
  const mismatch = currencyError(query);
  if (mismatch) { $('error').textContent = mismatch; return; }
  $('error').textContent = '';
  submittedQuery = query;
  requirement = ReMarket.parse(query);
  analysisValid = true;
  modelResults = null;
  modelCurrency = null;
  modelCatalogVersion = null;
  modelRetrievalMode = null;
  catalogVersion = 'demo-20-v1.2';
  mode = 'assisted';
  page = 0;
  render();
}

$('analyze').onclick = analyze;
document.querySelectorAll('[data-q]').forEach(button => {
  button.onclick = () => { $('query').value = button.dataset.q; analyze(); };
});
document.querySelectorAll('[data-mode]').forEach(button => {
  button.onclick = () => { mode = button.dataset.mode; page = 0; render(); };
});
['category', 'brand', 'condition', 'min', 'max', 'sort'].forEach(id => {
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
    ? `<h3>已校验风险证据</h3>${product.risk_items.map(item => `<p class="risk"><b>模型风险等级：${esc(item.severity)}</b><br><small>商品原文：${esc(item.evidence)}</small></p>`).join('')}`
    : '';
  $('detailContent').innerHTML = `<div class="detail-hero"><div class="detail-art"><span class="device device-art" aria-hidden="true" data-device="${esc(product.cat)}"><i></i></span></div><div><div class="section-kicker">PRODUCT OVERVIEW · 模拟商品</div><h2 id="detailTitle">${esc(product.name)}</h2><div class="detail-price">${esc(formatPrice(product.price, product.currency || CATALOG_CURRENCY))}</div><p class="meta">${esc(product.cond)} · ${esc(product.brand)}</p></div></div>
    <p><b>模拟描述：</b>${esc(product.description)}</p>${mode === "assisted" ? `<p><b>风险原文（样本记录）：</b>${esc(product.risk || "未提供明确记录")}</p>` : ""}<p><b>数据来源：</b>${esc(product.source || '公开演示模拟数据')}</p>
    ${mode === 'assisted' ? `<p><b>匹配分：</b>${esc(product.score)} / 100 · ${esc(product.grade || '')}</p>${product.engine === 'glm' ? '<p class="small">五维分数为模型估计，尚非经人工金标准验证的准确率；以下证据摘录已按商品原文校验。</p>' : ''}<div class="reason">${esc(product.reason || '')}</div><div class="risk">${esc(product.risk_warning || product.risk || '当前样本未提供明确风险记录，仍需自行验机。')}</div>${parts}${riskItems}` : ''}
    <p class="small">本项目不支持真实交易或实物鉴定；请独立核实商品描述、维修记录和售后条件。</p>`;
  $('detail').showModal();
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
  analysisValid = false;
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
    analysisValid = true;
    modelResults = payload.products || [];
    modelCurrency = String(payload.currency || CATALOG_CURRENCY).toUpperCase();
    modelCatalogVersion = payload.catalog_version || 'local-catalog-v1.2';
    modelRetrievalMode = payload.retrieval_mode || 'unknown';
    activeCurrency = modelCurrency;
    catalogVersion = modelCatalogVersion;
    mode = 'assisted';
    page = 0;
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

window.REMARKET_ANALYZE = analyze;
window.REMARKET_LOAD_QUERY = query => { $('query').value = query; analyze(); };
window.REMARKET_GET_STATE = () => ({
  query: submittedQuery, mode,
  ready: analysisValid && !busy && $('query').value.trim() === submittedQuery,
  requirement: mode === 'assisted' ? JSON.parse(JSON.stringify(requirement)) : null,
  engine: mode === 'assisted' ? (modelResults !== null ? 'glm' : 'rule') : 'none',
  results: Array.isArray(results) ? results.slice() : [],
  filters: mode === 'traditional' ? currentFilters() : {},
  currency: activeCurrency,
  catalog_version: catalogVersion,
  retrieval_mode: mode === 'assisted'
    ? (modelResults !== null ? (modelRetrievalMode || 'unknown') : 'browser-rule')
    : 'not-applicable'
});
render();
