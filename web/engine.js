(function (global) {
  'use strict';

  const BASE_WEIGHTS = { functionality_match: 30, budget_fit: 25, risk_match: 20, condition_quality: 15, brand_attitude: 10 };
  const CONDITION_SCORE = { '全新': 100, '全新未拆封': 100, '99新': 98, '几乎全新': 95, '95新': 90, '9成新': 80, '良好': 75, '8成新': 65, '一般': 55, '7成新': 50, '较差': 25, '未知': 50 };
  const CATEGORY_PATTERNS = [
    ['手机', /手机|iphones?|smartphones?|cell ?phones?|mobile phones?|android|安卓|华为手机|小米手机/i],
    ['笔记本', /笔记本|电脑|macbooks?|thinkpads?|laptops?|notebooks?|computers?|\bpc\b|办公本/i],
    ['平板', /平板|ipads?|tablets?/i], ['耳机', /耳机|headphones?|earphones?|earbuds|headsets?/i],
    ['相机', /相机|cameras?|dslr|mirrorless|微单|单反/i]
  ];
  const FACTORS = [
    ['电池续航', /电池|续航|健康度|耐用/], ['刷视频', /刷视频|视频|影音/], ['外观成色', /成色|外观|划痕|磨损|新一点/],
    ['性能配置', /性能|配置|内存|处理器|芯片|游戏|剪辑|流畅|数据分析/], ['办公便携', /办公|网课|通勤|轻便|轻薄|便携/],
    ['影像拍摄', /拍照|摄影|人像|相机|对焦|影像/], ['售后保障', /保修|售后|质保/], ['降噪音质', /降噪|音质|通话/],
    ['价格性价比', /便宜|性价比|价格优先|省钱|实惠/]
  ];
  const FACTOR_MATCHERS = {
    '电池续航': /电池|续航|健康度|5500mah|电量/i, '刷视频': /视频|影音|屏幕|流畅|续航/i,
    '外观成色': /成色|外观|划痕|磨损|全新|几乎全新/i, '性能配置': /性能|配置|内存|处理器|芯片|骁龙|麒麟|a15|游戏|剪辑/i,
    '办公便携': /办公|网课|商务|键盘|轻薄|通勤|便携/i, '影像拍摄': /影像|拍照|摄影|人像|对焦|相机/i,
    '售后保障': /保修|售后|质保|退换/i, '降噪音质': /降噪|音质|耳机|通话/i, '价格性价比': /价格|便宜|实惠|性价比/i
  };
  const BRAND_ALIASES = [
    ['Apple', /苹果|apple|iphone|macbook/i], ['华为', /华为|huawei/i], ['小米', /小米|mi|redmi/i], ['荣耀', /荣耀|honor/i],
    ['OPPO', /oppo/i], ['vivo', /vivo/i], ['三星', /三星|samsung/i], ['联想', /联想|lenovo|thinkpad/i],
    ['戴尔', /戴尔|dell/i], ['惠普', /惠普|hp/i], ['华硕', /华硕|asus/i]
  ];

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

  function detectCurrency(query) {
    const text = String(query || '');
    const patterns = [
      ['HKD', /HK\$|\bHKD\b|港币|港元/i],
      ['USD', /US\$|\bUSD\b|美元|\$\s*\d/i],
      ['EUR', /€|\bEUR\b|欧元/i],
      ['GBP', /£|\bGBP\b|英镑/i],
      ['JPY', /JP¥|\bJPY\b|日元|日圆/i],
      ['CNY', /人民币|\bRMB\b|\bCNY\b|￥|\d\s*元/i]
    ];
    const found = patterns.find(([, pattern]) => pattern.test(text));
    if (found) return found[0];
    return /¥\s*\d/.test(text) ? 'AMBIGUOUS' : null;
  }

  function parseBudget(text) {
    const source = String(text || '').replace(/,/g, '');
    const multiplier = unit => unit === '万' ? 10000 : unit ? 1000 : 1;
    const range = source.match(/(\d+(?:\.\d+)?)\s*(万|千|k|K)?\s*(?:到|至|[-~～])\s*(\d+(?:\.\d+)?)\s*(万|千|k|K)?/);
    if (range) return Number(range[3]) * multiplier(range[4] || range[2]);

    const chinese = source.match(/(?:预算|最多|不超过|控制在|花)\s*(?:在|为)?\s*(一万|两万|三千五|三千|两千五|两千|一千五|一千|五千)/);
    if (chinese) {
      return ({ '一万': 10000, '两万': 20000, '三千五': 3500, '三千': 3000, '两千五': 2500, '两千': 2000, '一千五': 1500, '一千': 1000, '五千': 5000 })[chinese[1]];
    }

    const patterns = [
      /(?:预算|不超过|上限|最多|低于|以内|不高于|不超|至多|控制在|花费|花)\s*(?:为|在|约|大概)?\s*(\d+(?:\.\d+)?)\s*(万|千|k|K)?/,
      /(\d+(?:\.\d+)?)\s*(万|千|k|K)?\s*(?:元|块)\s*(?:以内|以下|左右|预算)?/,
      /(?:budget|under|below|up to|max(?:imum)?|within)\s*[$€£¥]?\s*(\d+(?:\.\d+)?)\s*(k|K)?/i
    ];
    for (const pattern of patterns) {
      const match = source.match(pattern);
      if (match) {
        const value = Number(match[1]) * multiplier(match[2]);
        if (Number.isFinite(value) && value > 0) return value;
      }
    }
    return null;
  }

  function parse(query) {
    const text = String(query || '').trim();
    const categoryMatch = CATEGORY_PATTERNS.find(([, pattern]) => pattern.test(text));
    const keyFactors = FACTORS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
    const brandMatch = BRAND_ALIASES.find(([, pattern]) => pattern.test(text));
    if (brandMatch && !/品牌无所谓|不在意品牌|不太在意品牌|品牌不限/.test(text)) keyFactors.push(brandMatch[0]);
    const indifferent = [];
    if (/品牌无所谓|不在意品牌|不太在意品牌|品牌不限/.test(text)) indifferent.push('品牌');
    if (/外观.*(?:无所谓|不在意|可以接受|没关系)|划痕.*(?:无所谓|可以接受|没关系)/.test(text)) indifferent.push('外观成色');
    if (/小瑕疵.*(?:无所谓|可以接受)|轻微划痕.*(?:无所谓|可以接受)/.test(text)) indifferent.push('小瑕疵');
    const sensitivity = /不介意风险|风险不敏感|不太在意风险|小瑕疵.*无所谓/.test(text) ? '低'
      : /担心|害怕|怕.*(?:维修|翻新|故障)|风险敏感|不要.*(?:维修|翻新|烧屏|拆修)|严格验机/.test(text) ? '高' : '中';
    return { budget_max: parseBudget(text), category: categoryMatch ? categoryMatch[0] : '不限', key_factors: [...new Set(keyFactors)], indifferent_factors: [...new Set(indifferent)], risk_sensitivity: sensitivity };
  }

  function weightsForSensitivity(sensitivity) {
    const riskWeight = sensitivity === '高' || sensitivity === 'high' ? 30 : sensitivity === '低' || sensitivity === 'low' ? 10 : 20;
    const scale = (100 - riskWeight) / 80;
    return {
      functionality_match: BASE_WEIGHTS.functionality_match * scale, budget_fit: BASE_WEIGHTS.budget_fit * scale,
      risk_match: riskWeight, condition_quality: BASE_WEIGHTS.condition_quality * scale, brand_attitude: BASE_WEIGHTS.brand_attitude * scale
    };
  }

  function productText(product) { return [product.name, product.cat, product.brand, product.cond, product.description, product.features, product.risk].filter(Boolean).join(' '); }

  function featureScore(product, requirement) {
    const factors = Array.isArray(requirement.key_factors) ? requirement.key_factors : [];
    if (!factors.length) return { score: 70, matched: [] };
    const text = productText(product), matched = [];
    for (const factor of factors) {
      const escaped = String(factor).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const matcher = FACTOR_MATCHERS[factor] || new RegExp(escaped, 'i');
      if (matcher.test(text)) matched.push(factor);
    }
    return { score: Math.round(matched.length / factors.length * 100), matched };
  }

  function severityForText(text) {
    if (/烧屏|主板故障|进水|拆修|翻新|非原装|第三方更换|屏幕更换|电池鼓包|无法开机|严重损坏/i.test(text)) return 'High';
    if (/维修|已过保|无保修|电池健康度仅|电池.*衰减|异响|松动|进灰|不提供退换|明显划痕|循环约/i.test(text)) return 'Medium';
    if (/轻微|使用痕迹|存储仅|屏幕偏小|亮度受限|系统更新支持有限/i.test(text)) return 'Low';
    return 'Low';
  }

  function riskScore(product, sensitivity) {
    const text = String(product.risk || '').trim();
    if (!text) return 70; // Unknown is not treated as risk-free.
    const clauses = text.split(/[；;，,。]/).map(x => x.trim()).filter(Boolean);
    const penalty = clauses.reduce((sum, clause) => sum + ({ High: 45, Medium: 25, Low: 10 }[severityForText(clause)]), 0);
    const multiplier = sensitivity === '高' ? 1.25 : sensitivity === '低' ? 0.75 : 1;
    return Math.round(clamp(100 - penalty * multiplier, 0, 100));
  }

  function budgetScore(product, requirement) {
    const budget = requirement.budget_max;
    if (budget === null || budget === undefined) return 70;
    const ratio = Number(product.price) / Math.max(1, Number(budget));
    if (ratio <= 1) return 100;
    return Math.round(clamp(100 - ((ratio - 1) / 0.2) * 100, 0, 100));
  }

  function conditionScore(product) { return CONDITION_SCORE[product.cond] ?? 50; }

  function brandScore(product, requirement) {
    if ((requirement.indifferent_factors || []).some(x => /品牌/.test(x))) return 70;
    const wanted = BRAND_ALIASES.find(([name]) => (requirement.key_factors || []).includes(name));
    if (!wanted) return 70;
    return String(product.brand || '').toLowerCase() === wanted[0].toLowerCase() ? 100 : 0;
  }

  function assess(product, requirement) {
    const functionality = featureScore(product, requirement);
    const parts = {
      functionality_match: functionality.score, budget_fit: budgetScore(product, requirement),
      risk_match: riskScore(product, requirement.risk_sensitivity), condition_quality: conditionScore(product),
      brand_attitude: brandScore(product, requirement)
    };
    const weights = weightsForSensitivity(requirement.risk_sensitivity);
    const score = Math.round(Object.keys(parts).reduce((sum, key) => sum + parts[key] * weights[key] / 100, 0));
    const budgetText = requirement.budget_max == null ? '未设置预算上限' : `预算 ¥${Number(requirement.budget_max).toLocaleString('zh-CN')}，商品价格 ¥${Number(product.price).toLocaleString('zh-CN')}`;
    const matchedText = functionality.matched.length ? functionality.matched.join('、') : '暂无明确偏好命中';
    const riskText = product.risk || '当前样本未提供明确风险记录，仍需自行验机';
    return {
      ...product, score, grade: score >= 90 ? '强烈推荐' : score >= 80 ? '推荐' : score >= 70 ? '谨慎推荐' : '不推荐',
      parts, weights, matched_features: functionality.matched,
      reason: `功能偏好：${matchedText}；${budgetText}；成色：${product.cond || '未知'}。`,
      risk_warning: riskText, risk_severity: product.risk ? severityForText(product.risk) : '未知', engine: 'rule'
    };
  }

  function candidatePool(products, requirement, limit) {
    const cap = limit || 30;
    const budgetCeiling = requirement.budget_max == null ? null : Number(requirement.budget_max) * 1.2;
    return products.filter(product => {
      if (requirement.category && !['不限', '其他'].includes(requirement.category) && product.cat !== requirement.category) return false;
      if (budgetCeiling !== null && Number(product.price) > budgetCeiling) return false;
      return true;
    }).slice(0, cap);
  }

  function recommend(products, requirement, mode, filters) {
    const source = Array.isArray(products) ? products : [], options = filters || {};
    if (mode === 'baseline') return source.slice();
    if (mode === 'traditional') {
      const filtered = source.filter(product => {
        if (options.category && product.cat !== options.category) return false;
        if (options.brand && product.brand !== options.brand) return false;
        if (options.condition && product.cond !== options.condition) return false;
        if (options.min !== null && options.min !== undefined && options.min !== '' && Number(product.price) < Number(options.min)) return false;
        if (options.max !== null && options.max !== undefined && options.max !== '' && Number(product.price) > Number(options.max)) return false;
        return true;
      });
      const conditionRank = product => CONDITION_SCORE[product.cond] ?? 50;
      switch (options.sort || 'source') {
        case 'price_asc': return filtered.sort((a, b) => Number(a.price) - Number(b.price));
        case 'price_desc': return filtered.sort((a, b) => Number(b.price) - Number(a.price));
        case 'condition_desc': return filtered.sort((a, b) => conditionRank(b) - conditionRank(a));
        case 'condition_asc': return filtered.sort((a, b) => conditionRank(a) - conditionRank(b));
        default: return filtered;
      }
    }
    return candidatePool(source, requirement, 30)
      .map(product => assess(product, requirement))
      .sort((a, b) => b.score - a.score || Number(a.price) - Number(b.price) || String(a.id).localeCompare(String(b.id)))
      .slice(0, 20);
  }

  const api = {
    parse, recommend, assess, candidatePool, weightsForSensitivity, detectCurrency,
    gradeForScore: score => score >= 90 ? '强烈推荐' : score >= 80 ? '推荐' : score >= 70 ? '谨慎推荐' : '不推荐'
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.ReMarket = api;
})(typeof window !== 'undefined' ? window : globalThis);
