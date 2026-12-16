const test=require('node:test');
const assert=require('node:assert/strict');
const gold=require('../web/gold.js');
const analysis=require('../web/analysis.js');
const queries=[{id:'Q01',query:'买手机'}];
const products=[{id:'m1',risk:'后盖更换，屏幕划痕'},{id:'m2',risk:'无明确风险'}];
const row={case_id:'Q01',query:'买手机',mode:'assisted',participant_id:'P001',timestamp:'2026-12-16T00:00:00Z',catalog_version:'demo-20-v1.2',currency:'CNY',top6_ids:'m1',top6_risk_output:'后盖更换',requirement_json:'{"category":"手机"}'};
const complete={fit:{Q01:{m1:'yes',m2:'no'}},risks:{m1:{reviewed:true,lines:['后盖更换','屏幕划痕']}},reviews:{}};

test('anonymous IDs and six rotating orders are reproducible',()=>{
  assert.equal(gold.validParticipant('P001'),true);
  assert.equal(gold.validParticipant(''),true);
  assert.equal(gold.validParticipant('Alice'),false);
  const orders=Array.from({length:6},(_,i)=>gold.suggestedOrder('P00'+(i+1),'Q01').join(','));
  assert.equal(new Set(orders).size,6);
  assert.deepEqual(gold.suggestedOrder('P001','Q01'),gold.suggestedOrder('P001','Q01'));
});
test('risk evidence must be an exact source substring and duplicates are removed',()=>{
  assert.deepEqual(gold.evidenceLines('后盖更换\n后盖更换\n屏幕划痕',products[0].risk),['后盖更换','屏幕划痕']);
  assert.throws(()=>gold.evidenceLines('主板损坏',products[0].risk),/原文/);
});
test('partial case labels do not produce a hit rate even with a positive label',()=>{
  const g={fit:{Q01:{m1:'yes'}},risks:{},reviews:{}};
  assert.equal(gold.derive(row,queries,products,g).top6_hit,'');
});
test('reviewed labels produce hit and risk count but never invent matched count',()=>{
  const d=gold.derive(row,queries,products,complete);
  assert.equal(d.top6_hit,1);
  assert.equal(d.gold_risk_count,2);
  assert.equal(d.matched_risk_count,'');
  assert.equal(gold.derive({...row,top6_ids:'m2'},queries,products,complete).top6_hit,0);
  assert.equal(gold.derive({...row,top6_ids:''},queries,products,complete).top6_hit,0);
});
test('private catalogs, altered requirements and unknown IDs remain unlabelled',()=>{
  for(const changed of [{catalog_version:'private'},{query:'different'},{top6_ids:'missing'},{currency:'USD'}]){
    assert.equal(gold.derive({...row,...changed},queries,products,complete).top6_hit,'');
  }
});
test('manual matches require current evidence and valid bounds',()=>{
  const signature=gold.riskSignature(row,complete);
  assert.equal(gold.derive(row,queries,products,complete,{matched:'1',risk_signature:signature}).matched_risk_count,1);
  assert.equal(gold.derive(row,queries,products,complete,{matched:'3',risk_signature:signature}).matched_risk_count,'');
  assert.equal(gold.derive(row,queries,products,complete,{matched:'1',risk_signature:'old'}).matched_risk_count,'');
});
test('field accuracy needs an assisted snapshot and valid counts',()=>{
  assert.equal(gold.derive(row,queries,products,complete,{correct:'4',total:'5'}).parse_fields_correct,4);
  assert.equal(gold.derive({...row,mode:'baseline'},queries,products,complete,{correct:'4',total:'5'}).parse_fields_correct,'');
  assert.equal(gold.derive({...row,requirement_json:''},queries,products,complete,{correct:'4',total:'5'}).parse_fields_correct,'');
  assert.equal(gold.derive(row,queries,products,complete,{correct:'6',total:'5'}).parse_fields_correct,'');
});
test('exported reviewed CSV round trips into v1.3 analysis',()=>{
  const g={...complete,reviews:{[gold.recordKey(row)]:{matched:'1',risk_signature:gold.riskSignature(row,complete),correct:'4',total:'5'}}};
  const rows=analysis.normalizeRows(analysis.parseCsv(gold.annotatedCsv([row],queries,products,g))).rows;
  const stats=analysis.summarize(rows).by_mode.assisted;
  assert.equal(stats.hit_rate,1);
  assert.equal(stats.risk_recall,0.5);
  assert.equal(stats.parse_accuracy,0.8);
  assert.equal(rows[0].participant_id,'P001');
});
