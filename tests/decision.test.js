const test=require('node:test');
const assert=require('node:assert/strict');
const decision=require('../web/decision.js');
const engine=require('../web/engine.js');
const products=require('../data/demo-products.json');
test('valid weights normalize to 100 and invalid values fail closed',()=>{
  const weights=engine.weightsForSensitivity('高');
  const norm=decision.normalizeWeights(weights);
  assert.ok(Math.abs(Object.values(norm).reduce((a,b)=>a+b,0)-100)<1e-9);
  assert.equal(decision.normalizeWeights(Object.fromEntries(Object.keys(weights).map(k=>[k,0]))),null);
  assert.equal(decision.normalizeWeights({...weights,risk_match:-1}),null);
  assert.equal(decision.normalizeWeights({...weights,risk_match:NaN}),null);
});
test('default weight preview agrees with original rule score without mutating products',()=>{
  const requirement=engine.parse('预算2500元，想买二手手机，关注电池健康度，担心维修风险');
  const p=products[0],snapshot=JSON.stringify(p);
  const assessed=engine.assess(p,requirement);
  assert.equal(decision.weightedScore(assessed.parts,decision.normalizeWeights(assessed.weights)),assessed.score);
  assert.equal(JSON.stringify(p),snapshot);
  assert.equal(decision.weightedScore(assessed.parts,null),null);
});
test('saved IDs are deduplicated and limited to public catalog',()=>{
  const id=String(products[0].id);
  assert.deepEqual(decision.sanitizeSaved([id,id,'unknown',null],products),[id]);
  assert.deepEqual(decision.sanitizeSaved({},products),[]);
});
test('decision checklist includes source evidence and clear limits',()=>{
  const p=products[0],req=engine.parse('预算2500元买手机');
  const report=decision.buildReport([p],{ready:true,engine:'rule',catalog_version:'demo-20-v1.2',query:'预算2500元买手机',requirement:req},decision.normalizeWeights(engine.weightsForSensitivity(req.risk_sensitivity)),engine);
  assert.ok(report.includes(p.name)&&report.includes('风险原文')&&report.includes('独立试算分')&&report.includes('不代表真实交易'));
  const stale=decision.buildReport([p],{ready:false},null,engine);
  assert.ok(!stale.includes('独立试算分：'));
});
