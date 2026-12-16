(function(root) {
  'use strict';
  const KEY = 'remarket.gold.v1.4';
  const CATALOG = 'demo-20-v1.2';
  const MODES = ['baseline','traditional','assisted'];
  const ORDERS = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const text = value => String(value ?? '').trim();
  const integer = value => text(value) !== '' && /^\d+$/.test(text(value)) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
  function validParticipant(value) { return value === '' || /^P[0-9]{3,6}$/.test(value); }
  function suggestedOrder(participant,caseId) {
    if (!validParticipant(participant) || !participant || !/^Q\d{2}$/.test(caseId)) return [];
    return ORDERS[(Number(participant.slice(1)) + Number(caseId.slice(1)) - 2) % 6].map(i=>MODES[i]);
  }
  function evidenceLines(value, source) {
    const lines = [...new Set(String(value ?? '').split(/\r?\n/).map(text).filter(Boolean))];
    if (lines.some(line => !String(source ?? '').includes(line))) throw new Error('风险证据必须是商品风险原文中的连续子串。');
    return lines;
  }
  function recordKey(row) {
    return JSON.stringify([row.participant_id || '',row.case_id,row.mode,row.timestamp || '',row.query || '',row.catalog_version || '',row.top6_ids || '',row.top6_risk_output || '',row.requirement_json || '']);
  }
  function riskSignature(row,gold) {
    const ids=[...new Set(String(row.top6_ids??'').split('|').map(text).filter(Boolean))];
    return JSON.stringify(ids.map(id=>[id,gold.risks?.[id]?.reviewed===true,gold.risks?.[id]?.lines||[]]));
  }
  function derive(row,queries,products,gold,review={}) {
    const blank = {top6_hit:'',gold_risk_count:'',matched_risk_count:'',parse_fields_correct:'',parse_fields_total:''};
    const query = queries.find(q=>q.id===row.case_id && q.query===row.query);
    if (!query || row.catalog_version!==CATALOG || row.currency!=='CNY') return blank;
    const ids = [...new Set(String(row.top6_ids ?? '').split('|').map(text).filter(Boolean))];
    if (ids.length>6 || ids.some(id=>!products.some(p=>String(p.id)===id))) return blank;
    const labels = gold.fit?.[query.id] || {};
    const completed = products.every(p=>['yes','no'].includes(labels[p.id]));
    // Do not use a partially reviewed case as a gold standard.
    if (completed) blank.top6_hit = ids.some(id=>labels[id]==='yes') ? 1 : 0;
    const checked = ids.every(id=>gold.risks?.[id]?.reviewed===true);
    if (checked && ids.length) {
      let count = 0;
      try {
        for (const id of ids) {
          const p=products.find(p=>String(p.id)===id);
          count += evidenceLines((gold.risks[id].lines || []).join('\n'),p.risk).length;
        }
        blank.gold_risk_count=count;
        const matched=integer(review.matched);
        if (matched!==null && matched<=count && review.risk_signature===riskSignature(row,gold)) blank.matched_risk_count=matched;
      } catch (_) { /* Invalid or obsolete evidence remains unlabelled. */ }
    }
    if (row.mode==='assisted' && row.requirement_json) {
      const correct=integer(review.correct), total=integer(review.total);
      if (correct!==null && total!==null && total>0 && total<=5 && correct<=total) {
        blank.parse_fields_correct=correct; blank.parse_fields_total=total;
      }
    }
    return blank;
  }
  const COLUMNS=['timestamp','participant_id','case_id','scenario','query','mode','engine','retrieval_mode','catalog_version','currency','filters','top6_ids','top6_risk_output','task_seconds','requirement_json','top6_hit','gold_risk_count','matched_risk_count','parse_fields_correct','parse_fields_total'];
  function quote(value) { let s=String(value??''); if (/^[=+\-@\t\r]/.test(s)) s="'"+s; return '"'+s.replace(/"/g,'""')+'"'; }
  function annotatedCsv(rows,queries,products,gold) {
    return '\uFEFF'+[COLUMNS.join(','),...rows.map(row=>{
      const data={...row,...derive(row,queries,products,gold,gold.reviews?.[recordKey(row)] || {})};
      return COLUMNS.map(k=>quote(data[k])).join(',');
    })].join('\r\n');
  }
  function init() {
    if (!$('goldCase')) return;
    const queries=root.REMARKET_QUERIES || [], products=root.REMARKET_PRODUCTS || [];
    let gold={fit:{},risks:{},reviews:{}};
    try {const saved=JSON.parse(localStorage.getItem(KEY)||'null');if(saved && saved.fit && saved.risks && saved.reviews)gold=saved;}catch(_){}
    let records=[];
    function persist() {
      try {localStorage.setItem(KEY,JSON.stringify(gold));$('goldStatus').textContent='人工标注草稿已保存在当前浏览器，尚未经过独立复核。';}
      catch (_) {$('goldStatus').textContent='本地保存失败；请在关闭页面前导出标注文件。';}
    }
    function loadRecords() {
      try {const value=JSON.parse(localStorage.getItem('remarket.experiment.records.v1.2')||'[]');records=Array.isArray(value)?value.filter(r=>r && typeof r==='object'):[];}catch(_){records=[];}
    }
    function renderFit() {
      const id=$('goldCase').value, q=queries.find(q=>q.id===id);
      $('goldQuery').textContent=q?q.query:'';
      const fit=gold.fit[id]||{};
      $('goldProgress').textContent=products.filter(p=>['yes','no'].includes(fit[p.id])).length+' / '+products.length+' 件已判定（当前用例）';
      $('goldFit').innerHTML=products.map(p=>'<tr><td><b>'+esc(p.name)+'</b><small>'+esc(p.id)+' · '+esc(p.cat)+' · '+esc(p.brand)+' · '+esc(p.cond)+' · CNY '+esc(p.price)+'</small></td><td>'+esc(p.description)+'</td><td>'+esc(p.risk)+'</td><td><select data-fit="'+esc(p.id)+'" aria-label="适配判定 '+esc(p.id)+'">'+[['','待标注'],['yes','适配'],['no','不适配']].map(([v,l])=>'<option value="'+v+'"'+((fit[p.id]||'')===v?' selected':'')+'>'+l+'</option>').join('')+'</select></td></tr>').join('');
    }
    function renderRisk() {
      $('goldRisk').innerHTML=products.map(p=>{
        const v=gold.risks[p.id]||{};
        return '<tr><td><b>'+esc(p.name)+'</b><small>'+esc(p.id)+'</small></td><td>'+esc(p.risk||'未提供风险原文')+'</td><td><textarea rows="3" data-risk="'+esc(p.id)+'" aria-label="风险证据 '+esc(p.id)+'" placeholder="逐条复制原文，一行一项">'+esc((v.lines||[]).join('\n'))+'</textarea></td><td><label><input type="checkbox" data-reviewed="'+esc(p.id)+'"'+(v.reviewed?' checked':'')+'>已审核</label></td></tr>';
      }).join('');
    }
    function renderReview() {
      const eligible=records.filter(r=>r.catalog_version===CATALOG && r.currency==='CNY' && queries.some(q=>q.id===r.case_id&&q.query===r.query));
      $('goldReview').innerHTML=eligible.map((r,i)=>{
        const k=recordKey(r), v={...(gold.reviews[k]||{})}; if(v.risk_signature!==riskSignature(r,gold))v.matched=''; const d=derive(r,queries,products,gold,v);
        return '<tr><td>'+esc(r.participant_id||'匿名')+' · '+esc(r.case_id)+' · '+esc(r.mode)+'<small>'+esc(r.timestamp)+'</small></td><td>'+esc(r.top6_ids||'无结果')+'<small>'+esc(r.top6_risk_output||'无风险提示')+'</small></td><td>'+ (d.top6_hit===''?'未完成':d.top6_hit)+'</td><td>'+(d.gold_risk_count===''?'未完成':d.gold_risk_count)+'</td><td><input data-review="'+i+'" data-field="matched" type="number" min="0" step="1" value="'+esc(v.matched|| (v.matched===0?'0':''))+'" aria-label="正确识别风险数"></td><td>'+ (r.mode==='assisted'&&r.requirement_json?'<details><summary>解析快照</summary><pre>'+esc(r.requirement_json)+'</pre></details><input data-review="'+i+'" data-field="correct" type="number" min="0" max="5" step="1" placeholder="正确" value="'+esc(v.correct??'')+'"><input data-review="'+i+'" data-field="total" type="number" min="1" max="5" step="1" placeholder="总数" value="'+esc(v.total??'')+'">':'不适用 / 无快照')+'</td></tr>';
      }).join('')||'<tr><td colspan="6">尚无同商品池固定用例记录。</td></tr>';
      $('goldReview').onchange=event=>{
        const e=event.target;if(!e.dataset.field)return;
        const row=eligible[Number(e.dataset.review)];if(!row)return;
        const k=recordKey(row);gold.reviews[k]={...(gold.reviews[k]||{}),[e.dataset.field]:e.value};
        if(e.dataset.field==='matched')gold.reviews[k].risk_signature=riskSignature(row,gold);
        persist();
      };
    }
    $('goldCase').innerHTML=queries.map(q=>'<option value="'+esc(q.id)+'">'+esc(q.id+' · '+q.scenario)+'</option>').join('');
    $('goldCase').onchange=renderFit;
    $('goldFit').onchange=event=>{
      const e=event.target;if(!e.dataset.fit)return;
      const id=$('goldCase').value;
      gold.fit[id]=gold.fit[id]||{};gold.fit[id][e.dataset.fit]=e.value;
      persist();renderFit();renderReview();
    };
    $('goldRisk').onchange=event=>{
      const e=event.target,id=e.dataset.risk||e.dataset.reviewed;if(!id)return;
      const p=products.find(p=>String(p.id)===id);
      const area=Array.from($('goldRisk').querySelectorAll('[data-risk]')).find(x=>x.dataset.risk===id);
      const check=Array.from($('goldRisk').querySelectorAll('[data-reviewed]')).find(x=>x.dataset.reviewed===id);
      try {
        const lines=evidenceLines(area.value,p.risk);
        if(e.dataset.risk)check.checked=false;
        gold.risks[id]={lines,reviewed:check.checked};persist();renderReview();
      }catch(error){check.checked=false;gold.risks[id]={lines:[],reviewed:false};persist();renderReview();$('goldStatus').textContent=error.message;}
    };
    $('goldRefresh').onclick=()=>{loadRecords();renderReview();};
    function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
    $('goldExport').onclick=()=>{loadRecords();if(!records.length){$('goldStatus').textContent='没有实验记录可导出。';return;}download('remarket-reviewed-v1.4.csv',annotatedCsv(records,queries,products,gold),'text/csv;charset=utf-8');};
    $('goldBackup').onclick=()=>download('remarket-gold-draft-v1.4.json',JSON.stringify({catalog_version:CATALOG,...gold},null,2),'application/json');
    loadRecords();renderFit();renderRisk();renderReview();
  }
  const api={validParticipant,suggestedOrder,evidenceLines,derive,annotatedCsv,recordKey,riskSignature};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.ReMarketGold=api;
  if(typeof document!=='undefined')init();
})(typeof window!=='undefined'?window:globalThis);
