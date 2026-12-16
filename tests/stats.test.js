const test=require('node:test');
const assert=require('node:assert/strict');
const stats=require('../web/stats.js');
const analysis=require('../web/analysis.js');

function trio(id,caseId='Q01',options={}){
  return ['baseline','traditional','assisted'].map((mode,i)=>({
    participant_id:id,case_id:caseId,query:'query '+caseId,mode,
    engine:mode==='assisted'?(options.engine||'rule'):'none',
    catalog_version:options.catalog||'demo-20-v1.2',currency:'CNY',
    task_seconds:options.times?options.times[i]:[10,9,7][i],
    top6_hit:options.hits?options.hits[i]:[0,1,1][i],
    top6_ids:'p1|p2'
  }));
}
const summarize=rows=>analysis.summarize(analysis.normalizeRows(rows).rows);
const run=rows=>stats.analyzeStratum(stats.strataFor(summarize(rows))[0]);
test('exact two-sided sign test and nonparametric median interval',()=>{
  const r=stats.signStats([1,2,3,4,5,6]);
  assert.ok(Math.abs(r.p-0.03125)<1e-12);
  assert.equal(r.median,3.5);
  assert.equal(r.ci.low,1);assert.equal(r.ci.high,6);
  assert.ok(r.ci.coverage>=0.95);
  assert.equal(stats.signStats([1,2,3,4,5]).ci,null);
});
test('ties are excluded from sign test; all ties give no p-value or dz',()=>{
  const r=stats.signStats([-1,0,1,0]);
  assert.equal(r.ties,2);assert.equal(r.p,1);
  assert.equal(stats.signStats([0,0,0]).p,null);
  assert.equal(stats.signStats([0,0,0]).dz,null);
});
test('Holm adjustment is monotonic and retains the planned family size',()=>{
  const adjusted=stats.holm([{p:0.01},{p:0.04},{p:null},{p:0.03}]);
  assert.ok(Math.abs(adjusted[0]-0.04)<1e-12);
  assert.ok(Math.abs(adjusted[1]-0.09)<1e-12);
  assert.equal(adjusted[2],null);
  assert.ok(Math.abs(adjusted[3]-0.09)<1e-12);
});
test('participant means are equal-weighted rather than treating cases as independent',()=>{
  const result=run([...trio('P001','Q01',{times:[10,9,8]}),...trio('P001','Q02',{times:[10,9,8]}),...trio('P002','Q01',{times:[10,9,2]})]);
  const r=result.results.find(r=>r.metric==='time'&&r.label==='C − A');
  assert.equal(r.n,2);assert.equal(r.case_pairs,3);assert.equal(r.mean,-5);
});
test('anonymous groups are excluded and one participant cannot yield inferential results',()=>{
  const result=run([...trio(''),...trio('Alice'),...trio('P001')]);
  assert.equal(result.anonymous_groups,2);assert.equal(result.participants,1);
  assert.ok(result.results.every(r=>r.p===null&&r.ci===null));
});
test('stratification separates rule and GLM and catalogs',()=>{
  const groups=stats.strataFor(summarize([...trio('P001'),...trio('P002','Q01',{engine:'glm'}),...trio('P003','Q01',{catalog:'other'})]));
  assert.equal(groups.length,3);
});
test('each outcome requires all three values, with missing labels excluded',()=>{
  const result=run([...trio('P001','Q01',{times:[10,null,8]}),...trio('P002','Q01',{hits:[0,null,1]})]);
  assert.ok(result.results.every(r=>r.n===1&&r.case_pairs===1));
  const hit=result.results.find(r=>r.metric==='hit'&&r.label==='C − A');
  assert.equal(hit.mean,100);
});
test('mismatched catalogs and unknown engines are excluded',()=>{
  const broken=trio('P001');broken[2].catalog_version='different';
  const unknown=trio('P002','Q01',{engine:'unknown'});
  assert.equal(stats.strataFor(summarize([...broken,...unknown])).length,0);
});
test('report states methodological limitations and adjusted p-values',()=>{
  const md=stats.report(run(trio('P001')));
  assert.ok(md.includes('Holm'));assert.ok(md.includes('不等于决策时长'));assert.ok(md.includes('探索性'));
});
test('malicious inherited mode names cannot enter analysis',()=>{
  const data=analysis.normalizeRows([{case_id:'Q01',mode:'constructor'},{case_id:'Q01',mode:'__proto__'}]);
  assert.equal(data.rows.length,0);
});
