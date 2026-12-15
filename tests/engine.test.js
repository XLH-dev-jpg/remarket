const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../web/engine.js');
const products = require('../data/demo-products.json');

test('parses budget, category, preferences and risk sensitivity', () => {
  const parsed = engine.parse('预算2500元，想买二手手机，关注电池健康度，担心维修风险');
  assert.equal(parsed.budget_max, 2500);
  assert.equal(parsed.category, '手机');
  assert.ok(parsed.key_factors.includes('电池续航'));
  assert.equal(parsed.risk_sensitivity, '高');
});

test('parses Chinese budget units', () => {
  assert.equal(engine.parse('预算三千元买笔记本').budget_max, 3000);
  assert.equal(engine.parse('最多1.5万买相机').budget_max, 15000);
  assert.equal(engine.parse('预算在800到1200元之间买手机').budget_max, 1200);
  assert.equal(engine.parse('最多花三千块买笔记本，不能超过3600').budget_max, 3000);
  assert.equal(engine.parse('预算两千五左右买平板').budget_max, 2500);
});

test('risk weights change while total remains 100', () => {
  for (const level of ['低', '中', '高']) {
    const weights = engine.weightsForSensitivity(level);
    assert.ok(Math.abs(Object.values(weights).reduce((a, b) => a + b, 0) - 100) < 1e-8);
  }
  assert.ok(engine.weightsForSensitivity('高').risk_match > engine.weightsForSensitivity('中').risk_match);
  assert.ok(engine.weightsForSensitivity('低').risk_match < engine.weightsForSensitivity('中').risk_match);
});

test('assisted mode applies category and 1.2x budget filter and returns at most 20', () => {
  const req = { budget_max: 2000, category: '手机', key_factors: [], indifferent_factors: [], risk_sensitivity: '中' };
  const result = engine.recommend(products, req, 'assisted');
  assert.ok(result.length <= 20);
  assert.ok(result.every(p => p.cat === '手机' && p.price <= 2400));
});

test('candidate pool is capped at 30', () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ id: String(i), cat: '手机', price: 100, cond: '95新', description: '', risk: '' }));
  const result = engine.candidatePool(many, { category: '手机', budget_max: 1000 }, 30);
  assert.equal(result.length, 30);
});

test('traditional filters preserve source order and do not sort', () => {
  const result = engine.recommend(products, {}, 'traditional', { category: '手机', min: 1000, max: 2000 });
  const expected = products.filter(p => p.cat === '手机' && p.price >= 1000 && p.price <= 2000).map(p => p.id);
  assert.deepEqual(result.map(p => p.id), expected);
});

test('baseline returns the unmodified source order', () => {
  assert.deepEqual(engine.recommend(products, {}, 'baseline').map(p => p.id), products.map(p => p.id));
});

test('traditional mode supports explicit single-dimension sorting', () => {
  const result = engine.recommend(products, {}, 'traditional', { sort: 'price_asc' });
  const prices = result.map(product => Number(product.price));
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  const original = engine.recommend(products, {}, 'traditional');
  assert.deepEqual(original.map(product => product.id), products.map(product => product.id));
});

test('English category and budget aliases are recognized', () => {
  const parsed = engine.parse('I need a used smartphone under $500');
  assert.equal(parsed.category, '手机');
  assert.equal(parsed.budget_max, 500);
  assert.equal(engine.detectCurrency('I need a phone for $500'), 'USD');
  assert.equal(engine.detectCurrency('预算2000元买手机'), 'CNY');
  assert.equal(engine.detectCurrency('预算¥2000买手机'), 'AMBIGUOUS');
});

test('indifferent brand is neutral and not penalized', () => {
  const product = products.find(p => p.brand === '华为');
  const neutral = engine.assess(product, { budget_max: null, key_factors: [], indifferent_factors: ['品牌'], risk_sensitivity: '中' });
  assert.equal(neutral.parts.brand_attitude, 70);
});

test('score bands are consistent with the project slides', () => {
  assert.equal(engine.gradeForScore(90), '强烈推荐');
  assert.equal(engine.gradeForScore(80), '推荐');
  assert.equal(engine.gradeForScore(70), '谨慎推荐');
  assert.equal(engine.gradeForScore(69), '不推荐');
});
