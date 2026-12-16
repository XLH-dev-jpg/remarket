const test=require('node:test');
const assert=require('node:assert/strict');
const ui=require('../web/ui.js');
test('theme resolves explicit preference and follows OS for system',()=>{
  assert.equal(ui.resolveTheme('light',true),'light');
  assert.equal(ui.resolveTheme('dark',false),'dark');
  assert.equal(ui.resolveTheme('system',true),'dark');
  assert.equal(ui.resolveTheme('system',false),'light');
});
test('research overview counts unique fixed case modes for current participant',()=>{
  const rows=[
    {participant_id:'P001',case_id:'Q01',mode:'baseline'},
    {participant_id:'P001',case_id:'Q01',mode:'baseline'},
    {participant_id:'P001',case_id:'Q01',mode:'traditional'},
    {participant_id:'P001',case_id:'Q01',mode:'assisted'},
    {participant_id:'P001',case_id:'Q02',mode:'baseline'},
    {participant_id:'P002',case_id:'Q02',mode:'traditional'},
    {case_id:'Q02',mode:'baseline'},
    {participant_id:'P001',case_id:'custom',mode:'assisted'},
    {participant_id:'P001',case_id:'Q02',mode:'invalid'}
  ];
  const cases=[{id:'Q01'},{id:'Q02'}];
  assert.deepEqual(ui.researchOverview(rows,cases,'P001'),{recorded:4,possible:6,complete:1,cases:2});
  assert.deepEqual(ui.researchOverview(rows,cases,''),{recorded:1,possible:6,complete:0,cases:2});
  assert.deepEqual(ui.researchOverview([],cases,'P001'),{recorded:0,possible:6,complete:0,cases:2});
});
test('invalid record inputs and empty catalogs remain safe',()=>{
  assert.deepEqual(ui.researchOverview(null,[],'P001'),{recorded:0,possible:0,complete:0,cases:0});
  assert.deepEqual(ui.researchOverview([null,{},'x'],[{id:'Q01'}],''),{recorded:0,possible:3,complete:0,cases:1});
});
