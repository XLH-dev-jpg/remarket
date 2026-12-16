(function(root){
  'use strict';
  const THEME_KEY='remarket.theme.v1.7';
  const MODES=['baseline','traditional','assisted'];
  function resolveTheme(preference,systemDark){
    return preference==='dark'||preference==='light'?preference:systemDark?'dark':'light';
  }
  function researchOverview(records,queries,participant){
    const ids=new Set(queries.map(q=>q.id));
    const fixed=new Map();
    for(const r of Array.isArray(records)?records:[]){
      if(!r||typeof r!=='object'||(r.participant_id||'')!==participant||!ids.has(r.case_id)||!MODES.includes(r.mode))continue;
      if(!fixed.has(r.case_id))fixed.set(r.case_id,new Set());
      fixed.get(r.case_id).add(r.mode);
    }
    return {recorded:[...fixed.values()].reduce((n,v)=>n+v.size,0),possible:ids.size*3,complete:[...fixed.values()].filter(v=>v.size===3).length,cases:ids.size};
  }
  function init(){
    const $=id=>document.getElementById(id);
    const media=typeof root.matchMedia==='function'?root.matchMedia('(prefers-color-scheme: dark)'):null;
    let preference='system';
    try{const value=localStorage.getItem(THEME_KEY);if(['system','light','dark'].includes(value))preference=value;}catch(_){}
    function apply(){
      const theme=resolveTheme(preference,!!media?.matches);
      document.documentElement.dataset.theme=theme;
      $('themeSelect').value=preference;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#17171a':'#f5f5f7');
    }
    $('themeSelect').addEventListener('change',()=>{
      preference=$('themeSelect').value;
      try{localStorage.setItem(THEME_KEY,preference);}catch(_){}
      apply();
    });
    media?.addEventListener?.('change',()=>{if(preference==='system')apply();});
    apply();
    function updateOverview(records){
      if(!Array.isArray(records))try{records=JSON.parse(localStorage.getItem('remarket.experiment.records.v1.2')||'[]');}catch(_){records=[];}
      const id=$('participantId').value.trim().toUpperCase();
      const summary=researchOverview(records,root.REMARKET_QUERIES||[],id);
      $('researchParticipant').textContent=id||'匿名演示';
      $('researchRecorded').textContent=summary.recorded+' / '+summary.possible;
      $('researchComplete').textContent=summary.complete+' / '+summary.cases;
      const progress=$('researchProgress');
      progress.max=summary.possible||1;progress.value=summary.recorded;
      $('researchProgressLabel').textContent=summary.possible?Math.round(100*summary.recorded/summary.possible)+'%':'0%';
    }
    document.addEventListener('remarket:records',e=>updateOverview(e.detail));
    updateOverview();
    const dialog=$('detail');
    dialog.addEventListener('click',event=>{
      if(event.target!==dialog)return;
      const box=dialog.getBoundingClientRect();
      if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)dialog.close();
    });
    document.addEventListener('remarket:render',()=>{
      $('cards').classList.toggle('has-results',!!$('cards').querySelector('.card'));
    });
    $('cards').classList.toggle('has-results',!!$('cards').querySelector('.card'));
  }
  const api={resolveTheme,researchOverview};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.ReMarketUI=api;
  if(typeof document!=='undefined'&&document.getElementById('themeSelect'))init();
})(typeof window!=='undefined'?window:globalThis);
