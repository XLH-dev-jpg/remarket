(function(root){
  'use strict';
  const PAIRS=[['B − A','baseline','traditional'],['C − A','baseline','assisted'],['C − B','traditional','assisted']];
  const mean=xs=>xs.length?xs.reduce((s,x)=>s+x,0)/xs.length:null;
  function median(xs){if(!xs.length)return null;const a=[...xs].sort((x,y)=>x-y),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;}
  // Stable binomial lower tail for p=0.5, computed in log space.
  function binomialTail(n,k){
    if(k<0)return 0;if(k>=n)return 1;
    let logP=-n*Math.LN2, logSum=-Infinity;
    for(let i=0;i<=k;i++){
      const m=Math.max(logP,logSum);
      logSum=m+Math.log(Math.exp(logP-m)+Math.exp(logSum-m));
      logP+=Math.log(n-i)-Math.log(i+1);
    }
    return Math.min(1,Math.exp(logSum));
  }
  function signStats(values){
    const xs=values.filter(Number.isFinite).sort((a,b)=>a-b);
    const n=xs.length, pos=xs.filter(x=>x>1e-10).length,neg=xs.filter(x=>x< -1e-10).length,nonzero=pos+neg;
    const avg=mean(xs),med=median(xs);
    let ci=null;
    // Nonparametric, two-sided order-statistic interval for a population median.
    // With fewer than six independent observations a finite 95% interval is unavailable.
    for(let k=1;k<=Math.floor(n/2);k++){
      const coverage=1-2*binomialTail(n,k-1);
      if(coverage+1e-12<0.95)break;
      ci={low:xs[k-1],high:xs[n-k],coverage};
    }
    const sd=n>1?Math.sqrt(xs.reduce((s,x)=>s+(x-avg)**2,0)/(n-1)):null;
    return {n,positive:pos,negative:neg,ties:n-nonzero,mean:avg,median:med,ci,
      dz:sd!==null&&sd>1e-12?avg/sd:null,
      direction:nonzero?(pos-neg)/nonzero:null,
      p:nonzero?Math.min(1,2*binomialTail(nonzero,Math.min(pos,neg))):null};
  }
  function holm(results){
    // Retain the planned family size, even if an individual contrast cannot be tested.
    const ranked=results.map((r,i)=>({i,p:r.p})).filter(x=>x.p!==null).sort((a,b)=>a.p-b.p);
    const adjusted=results.map(()=>null);let previous=0;
    ranked.forEach((x,i)=>{previous=Math.max(previous,Math.min(1,x.p*(results.length-i)));adjusted[x.i]=previous;});
    return adjusted;
  }
  function strataFor(summary){
    const groups=new Map();
    for(const pair of summary.paired_cases||[]){
      const a=pair.rows.baseline,b=pair.rows.traditional,c=pair.rows.assisted;
      if(!a||!b||!c)continue;
      if(!['rule','glm'].includes(c.engine))continue;
      if(a.engine!=='none'||b.engine!=='none')continue;
      if(!a.catalog_version||!a.currency)continue;
      const key=JSON.stringify([a.catalog_version,a.currency,c.engine]);
      if(!groups.has(key))groups.set(key,{key,catalog:a.catalog_version,currency:a.currency,engine:c.engine,pairs:[]});
      groups.get(key).pairs.push(pair);
    }
    return [...groups.values()];
  }
  function analyzeStratum(stratum){
    const participants=new Set();
    let anonymous=0;
    const valid=[];
    for(const pair of stratum.pairs){
      const rows=Object.values(pair.rows);
      const id=rows[0].participant_id;
      if(!/^P[0-9]{3,6}$/.test(id||'')||!rows.every(r=>r.participant_id===id)){anonymous++;continue;}
      participants.add(id);valid.push(pair);
    }
    const results=[];
    for(const metric of ['time','hit']){
      // Use the same complete-case set for all three contrasts within each outcome.
      const usable=valid.filter(pair=>Object.values(pair.rows).every(r=>metric==='time'?
        Number.isFinite(r.task_seconds)&&r.task_seconds>=0:
        r.top6_hit===0||r.top6_hit===1));
      for(const [label,left,right] of PAIRS){
        const units=new Map();
        for(const pair of usable){
          const l=pair.rows[left],r=pair.rows[right],id=l.participant_id;
          const delta=metric==='time'?r.task_seconds-l.task_seconds:100*(r.top6_hit-l.top6_hit);
          if(!units.has(id))units.set(id,[]);
          units.get(id).push(delta);
        }
        const values=[...units.entries()].map(([id,d])=>({id,delta:mean(d),cases:d.length}));
        const stats=signStats(values.map(x=>x.delta));
        // One individual is not an independent sample for group inference.
        if(stats.n<2){stats.p=null;stats.ci=null;stats.dz=null;}
        results.push({metric,label,case_pairs:usable.length,values,...stats});
      }
    }
    const adjusted=holm(results);
    results.forEach((r,i)=>r.p_holm=adjusted[i]);
    return {stratum:{key:stratum.key,catalog:stratum.catalog,currency:stratum.currency,engine:stratum.engine},
      participants:participants.size,anonymous_groups:anonymous,eligible_groups:valid.length,results};
  }
  const fmt=(v,d=2)=>v==null||!Number.isFinite(v)?'—':v.toFixed(d);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pFmt=v=>v==null?'—':v<0.0001?'<0.0001':v.toFixed(4);
  const ciFmt=r=>r.ci?'['+fmt(r.ci.low)+', '+fmt(r.ci.high)+']':'不可估计';
  const metricLabel=m=>m==='time'?'页面操作时长（秒）':'Top-6 命中率（百分点）';
  function report(result){
    const s=result.stratum;
    const lines=['# RE:MARKET v1.5 探索性配对统计','','商品池：'+s.catalog+'；币种：'+s.currency+'；C 引擎：'+s.engine,
      '有效编号参与者：'+result.participants+'；符合条件的完整组：'+result.eligible_groups+'；排除匿名或无效编号组：'+result.anonymous_groups,'',
      '| 指标 | 比较 | 参与者 n | 配对用例数 | 平均差 | 中位差 | 中位差95%区间 | dz | 正/负/零 | 双侧符号检验 p | Holm p |',
      '|---|---|---:|---:|---:|---:|---|---:|---|---:|---:|'];
    for(const r of result.results)lines.push('| '+[metricLabel(r.metric),r.label,r.n,r.case_pairs,fmt(r.mean),fmt(r.median),ciFmt(r),fmt(r.dz),[r.positive,r.negative,r.ties].join('/'),pFmt(r.p),pFmt(r.p_holm)].join(' | ')+' |');
    lines.push('','方法：同一参与者内先对完整匹配用例求平均差，再对参与者等权分析。符号检验剔除零差，对非零差方向进行双侧精确二项检验；中位差区间采用次序统计量，覆盖率至少95%，样本不足时不输出有限区间。dz 为参与者平均差的均值除以样本标准差。Holm 校正覆盖本层六个预设对比，不跨层校正。','',
      '限制：参与者编号不能证明独立性；参与者覆盖用例可能不同，需检查缺失机制和用例构成。仅作探索性统计，不是随机化实验或因果证据。页面操作时长不等于决策时长；风险召回和解析准确率仍使用描述统计。');
    return lines.join('\n')+'\n';
  }
  function download(name,value,type){
    const url=URL.createObjectURL(new Blob([value],{type})),a=document.createElement('a');
    a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function render(summary){
    const select=document.getElementById('statsStratum'),out=document.getElementById('statsResults'),status=document.getElementById('statsStatus'),chart=document.getElementById('statsChart'),exp=document.getElementById('statsExport');
    if(!select||!out||!status||!chart||!exp)return;
    const groups=summary?strataFor(summary):[];
    const previous=select.value;
    select.innerHTML=groups.map((g,i)=>'<option value="'+i+'">'+esc(g.catalog+' · '+g.currency+' · '+g.engine)+'</option>').join('');
    if(previous!==''&&Number(previous)<groups.length)select.value=previous;
    select.disabled=!groups.length;
    function update(){
      const group=groups[Number(select.value)];
      if(!group){status.textContent='暂无可分层的完整 A/B/C 数据。请在 05 读取或导入记录；C 引擎必须明确为 rule 或 glm。';out.innerHTML='';chart.innerHTML='';exp.disabled=true;return;}
      const result=analyzeStratum(group);
      status.textContent='编号参与者 '+result.participants+' 人 · 完整有效组 '+result.eligible_groups+' 组 · 排除匿名/无效编号 '+result.anonymous_groups+' 组。';
      out.innerHTML='<div class="analysis-table-wrap"><table><thead><tr><th>指标</th><th>比较</th><th>参与者 n</th><th>配对用例</th><th>平均差</th><th>中位差</th><th>中位差 95% CI</th><th>dz</th><th>正 / 负 / 零</th><th>符号检验 p</th><th>Holm p</th></tr></thead><tbody>'+result.results.map(r=>'<tr><td>'+metricLabel(r.metric)+'</td><td>'+r.label+'</td><td>'+r.n+'</td><td>'+r.case_pairs+'</td><td>'+fmt(r.mean)+'</td><td>'+fmt(r.median)+'</td><td>'+ciFmt(r)+'</td><td>'+fmt(r.dz)+'</td><td>'+[r.positive,r.negative,r.ties].join(' / ')+'</td><td>'+esc(pFmt(r.p))+'</td><td>'+esc(pFmt(r.p_holm))+'</td></tr>').join('')+'</tbody></table></div>';
      chart.innerHTML=['time','hit'].map(metric=>{
        const rs=result.results.filter(r=>r.metric===metric);
        const scale=Math.max(1,...rs.flatMap(r=>r.values.map(v=>Math.abs(v.delta))));
        const dotRows=rs.map(r=>{
          const dots=r.values.map(v=>'<span class="stats-dot" style="left:'+(50+48*v.delta/scale).toFixed(2)+'%" title="'+esc(v.id+' · '+fmt(v.delta)+' · '+v.cases+' 个用例')+'" aria-label="'+esc(v.id+' '+fmt(v.delta))+'"></span>').join('');
          const medianMarker=r.median===null?'':'<i class="stats-median" style="left:'+(50+48*r.median/scale).toFixed(2)+'%" title="中位差 '+fmt(r.median)+'"></i>';
          return '<div class="stats-plot-row"><b>'+r.label+'</b><div class="stats-track" aria-label="参与者差值分布"><i class="stats-zero"></i>'+dots+medianMarker+'</div><small>n='+r.n+'</small></div>';
        }).join('');
        return '<div class="analysis-chart-card"><h3>'+metricLabel(metric)+' · 参与者平均差分布</h3><div class="stats-axis"><span>−'+fmt(scale,1)+'</span><span>0</span><span>+'+fmt(scale,1)+'</span></div>'+dotRows+'<p class="small">圆点为参与者（重合时会叠加），深色竖线为中位差，虚线为零。负值表示右侧模式的该指标更低。</p></div>';
      }).join('');
      exp.disabled=!result.results.some(r=>r.n);
      exp.onclick=()=>download('remarket-paired-statistics-v1.5.md',report(result),'text/markdown;charset=utf-8');
    }
    select.onchange=update;update();
  }
  const api={binomialTail,signStats,holm,strataFor,analyzeStratum,report,render};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ReMarketStats=api;
})(typeof window!=='undefined'?window:globalThis);
