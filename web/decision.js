(function(root){
  'use strict';
  const KEY='remarket.shortlist.v1.6';
  const DIMS=[['functionality_match','功能匹配'],['budget_fit','预算符合度'],['risk_match','风险匹配'],['condition_quality','成色质量'],['brand_attitude','品牌偏好']];
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function normalizeWeights(raw){
    const values=DIMS.map(([k])=>Number(raw?.[k]));
    if(values.some(v=>!Number.isFinite(v)||v<0||v>100))return null;
    const sum=values.reduce((a,b)=>a+b,0);
    return sum>0?Object.fromEntries(DIMS.map(([k],i)=>[k,100*values[i]/sum])):null;
  }
  function weightedScore(parts,weights){
    if(!weights||DIMS.some(([k])=>!Number.isFinite(parts?.[k])||parts[k]<0||parts[k]>100||!Number.isFinite(weights[k])||weights[k]<0))return null;
    if(Math.abs(DIMS.reduce((s,[k])=>s+weights[k],0)-100)>1e-6)return null;
    return Math.round(DIMS.reduce((s,[k])=>s+parts[k]*weights[k]/100,0));
  }
  function sanitizeSaved(raw,products){
    const known=new Set(products.map(p=>String(p.id)));
    return Array.isArray(raw)?[...new Set(raw.filter(x=>typeof x==='string'&&known.has(x)))].slice(0,20):[];
  }
  function buildReport(products,state,weights,engine){
    const lines=['# RE:MARKET · 购买决策清单','','仅使用公开模拟商品数据，不代表真实交易报价或实物鉴定。','生成时间：'+new Date().toISOString(),''];
    if(state?.ready&&state.engine==='rule'&&state.catalog_version==='demo-20-v1.2'){
      lines.push('需求：'+state.query,'','独立试算权重：'+DIMS.map(([k,l])=>l+' '+(weights?weights[k].toFixed(1)+'%':'—')).join(' / '),'');
    }else lines.push('当前需求未完成规则解析，清单不包含个性化试算评分。','');
    for(const p of products){
      lines.push('## '+p.name,'','- 价格：'+p.price+' '+(p.currency||'CNY'),'- 成色：'+p.cond,'- 商品描述：'+(p.description||'未提供'),'- 风险原文：'+(p.risk||'未提供明确风险记录'));
      if(state?.ready&&state.engine==='rule'&&state.catalog_version==='demo-20-v1.2'){
        const s=weightedScore(engine.assess(p,state.requirement).parts,weights);
        lines.push('- 独立试算分：'+(s===null?'不可计算':s+'/100')+'（不代表实验评分或购买保证）');
      }
      lines.push('','购买前核查：核验序列号、功能、电池或耗损情况、维修记录、退换及售后条件；以实物验机为准。','');
    }
    return lines.join('\n');
  }
  function init(){
    const $=id=>document.getElementById(id);
    if(!$('decisionTitle'))return;
    const products=root.REMARKET_PRODUCTS||[], engine=root.ReMarket;
    let saved=[],selected=[],rawWeights=null,lastQuery=null,persistFailed=false;
    try{saved=sanitizeSaved(JSON.parse(localStorage.getItem(KEY)||'[]'),products);}catch(_){}
    const state=()=>root.REMARKET_GET_STATE?.();
    const validRule=s=>s?.ready&&s.engine==='rule'&&s.catalog_version==='demo-20-v1.2'&&s.requirement;
    function persist(){try{localStorage.setItem(KEY,JSON.stringify(saved));persistFailed=false;}catch(_){persistFailed=true;}}
    function currentWeights(s){
      if(!validRule(s))return null;
      if(lastQuery!==s.query||!rawWeights){
        rawWeights={...engine.weightsForSensitivity(s.requirement.risk_sensitivity)};lastQuery=s.query;
      }
      return normalizeWeights(rawWeights);
    }
    function renderWeights(s){
      const w=currentWeights(s);
      const box=$('weightControls');
      if(!validRule(s)){
        box.innerHTML='';$('weightNote').textContent='请使用公开规则引擎成功解析当前需求后试算。';$('resetWeights').disabled=true;return;
      }
      $('resetWeights').disabled=false;
      if(!box.children.length){
        box.innerHTML=DIMS.map(([k,l])=>'<label class="weight-row"><span>'+l+'</span><input type="range" min="0" max="100" step="0.001" data-weight="'+k+'"><output data-weight-out="'+k+'"></output></label>').join('');
      }
      box.querySelectorAll('[data-weight]').forEach(input=>{input.value=rawWeights[input.dataset.weight];});
      box.querySelectorAll('[data-weight-out]').forEach(out=>{out.textContent=w?w[out.dataset.weightOut].toFixed(1)+'%':'—';});
      $('weightNote').textContent=w?'权重自动归一化为 100%；试算不改变原始排名。':'至少一个权重必须大于零。';
    }
    function render(){
      const s=state(),w=currentWeights(s);
      $('savedCount').textContent=saved.length+' 件收藏';
      document.querySelectorAll('[data-save]').forEach(b=>{const yes=saved.includes(b.dataset.save);b.textContent=yes?'已收藏':'收藏';b.setAttribute('aria-pressed',String(yes));});
      $('decisionStatus').textContent=(persistFailed?'浏览器存储失败，收藏仅本页有效。':'收藏保存在当前浏览器；不上传服务器。')+' 已选 '+selected.length+' / 3 件对比。';
      $('savedItems').innerHTML=saved.map(id=>{
        const p=products.find(p=>String(p.id)===id);
        return '<article class="saved-card"><div><b>'+esc(p.name)+'</b><small>'+esc(p.cond)+' · ¥'+esc(p.price)+'</small></div><div class="saved-actions"><button type="button" data-compare="'+esc(id)+'" aria-pressed="'+selected.includes(id)+'">'+(selected.includes(id)?'已选择':'加入对比')+'</button><button type="button" data-remove="'+esc(id)+'">移除</button></div></article>';
      }).join('')||'<p class="shortlist-empty">还没有收藏。点击推荐商品卡片上的「收藏」，即可建立你的候选清单。</p>';
      const list=selected.map(id=>products.find(p=>String(p.id)===id)).filter(Boolean);
      const columns=(name,fn)=>'<tr><th scope="row">'+name+'</th>'+list.map(p=>'<td>'+esc(fn(p))+'</td>').join('')+'</tr>';
      $('compareItems').innerHTML=list.length?'<div class="analysis-table-wrap compare-wrap"><table><thead><tr><th scope="col">对比维度</th>'+list.map(p=>'<th scope="col">'+esc(p.name)+'</th>').join('')+'</tr></thead><tbody>'+
        columns('价格',p=>'¥'+p.price)+columns('成色',p=>p.cond)+columns('品牌',p=>p.brand)+columns('商品描述',p=>p.description||'未提供')+columns('风险原文',p=>p.risk||'未提供明确记录')+
        columns('独立试算分',p=>{if(!validRule(s)||!w)return '—';const v=weightedScore(engine.assess(p,s.requirement).parts,w);return v===null?'—':v+' / 100';})+
        '</tbody></table></div>':'';
      $('decisionReport').disabled=!list.length;
      renderWeights(s);
    }
    function setView(view){
      if(document.body.dataset.view===view)return;
      document.body.dataset.view=view;
      $('shopView').setAttribute('aria-pressed',String(view==='shop'));
      $('researchView').setAttribute('aria-pressed',String(view==='research'));
      if(view==='shop')document.querySelector('[data-mode="assisted"]')?.click();
      // Keep existing experiment controls and results intact when entering research.
      render();
    }
    $('shopView').onclick=()=>setView('shop');
    $('researchView').onclick=()=>setView('research');
    document.addEventListener('remarket:render',render);
    $('query').addEventListener('input',render);
    $('cards').addEventListener('click',e=>{
      const b=e.target.closest('[data-save]');if(!b)return;
      if(document.body.dataset.view!=='shop'||!validRule(state()))return;
      const id=b.dataset.save;
      if(!products.some(p=>String(p.id)===id))return;
      if(saved.includes(id)){saved=saved.filter(x=>x!==id);selected=selected.filter(x=>x!==id);}
      else saved=sanitizeSaved([...saved,id],products);
      persist();render();
    });
    $('savedItems').addEventListener('click',e=>{
      const remove=e.target.closest('[data-remove]'),compare=e.target.closest('[data-compare]');
      if(remove){const id=remove.dataset.remove;saved=saved.filter(x=>x!==id);selected=selected.filter(x=>x!==id);persist();render();}
      if(compare){
        const id=compare.dataset.compare;if(!saved.includes(id))return;
        if(selected.includes(id))selected=selected.filter(x=>x!==id);
        else if(selected.length<3)selected.push(id);
        else{$('decisionStatus').textContent='最多对比三件，请先取消一个已选商品。';return;}
        render();
      }
    });
    $('weightControls').addEventListener('input',e=>{
      if(!e.target.dataset.weight||!rawWeights||!validRule(state()))return;
      rawWeights[e.target.dataset.weight]=Number(e.target.value);render();
    });
    $('resetWeights').onclick=()=>{rawWeights=null;render();};
    $('decisionReport').onclick=()=>{
      const list=selected.map(id=>products.find(p=>String(p.id)===id)).filter(Boolean);if(!list.length)return;
      const s=state(),report=buildReport(list,s,currentWeights(s),engine);
      const url=URL.createObjectURL(new Blob([report],{type:'text/markdown;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='remarket-decision-checklist.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    render();
  }
  const api={normalizeWeights,weightedScore,sanitizeSaved,buildReport};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.ReMarketDecision=api;
  if(typeof document!=='undefined')init();
})(typeof window!=='undefined'?window:globalThis);
