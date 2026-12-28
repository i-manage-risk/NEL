let liquidLeadership={snapshots:[]},llPeriod='1m',llRelative=false,llGroup='',llBand='',llEma9Band='',llGroupMode='leaders',llDisplay='table';
const llPeriods={'1d':'1D','1w':'1W','1m':'1M','3m':'3M','6m':'6M',ytd:'YTD','1y':'1Y','3y':'3Y','5y':'5Y','10y':'10Y',all:'All time'};
function llSnapshot(){return liquidLeadership.snapshots.filter(s=>s.date<=asof()).at(-1);}
function llAllRows(){const s=llSnapshot();if(!s)return [];const names=new Set(s.leaders[llPeriod]);return s.rows.filter(r=>names.has(r.symbol)).sort((a,b)=>(b.performance[llPeriod]??-Infinity)-(a.performance[llPeriod]??-Infinity)||a.symbol.localeCompare(b.symbol));}
const llBands=[['below','Below 50D',v=>v<0],['near','0–2×',v=>v>=0&&v<2],['moderate','2–4×',v=>v>=2&&v<4],['extended','4–8×',v=>v>=4&&v<8],['extreme','8×+',v=>v>=8]];
function llMatchesBand(value, band){
 return !band||(finite(value)&&llBands.find(([id])=>id===band)[2](value));
}
function llRows(){
 return llAllRows().filter(r=>(!llGroup||(r.industry||'Unclassified')===llGroup)
  &&llMatchesBand(r.extension,llBand)&&llMatchesBand(r.ema9Distance,llEma9Band));
}
function llBandButtons(rows, field, selected, attribute){
 return llBands.map(([id,label,test])=>{
  const count=rows.filter(r=>finite(r[field])&&test(r[field])).length;
  return '<button '+attribute+'="'+id+'" aria-pressed="'+(selected===id)+'" class="ll-band '+(selected===id?'active':'')+'"><span>'+label+'</span><b>'+count+'</b><i style="width:'+100*count/Math.max(1,rows.length)+'%"></i></button>';
 }).join('');
}
function llMedian(values){const v=values.filter(finite).map(Number).sort((a,b)=>a-b);return v.length?(v[Math.floor((v.length-1)/2)]+v[Math.ceil((v.length-1)/2)])/2:null;}
function llAnalytics(snapshot,rows){
 const allGroups=snapshot.groups?.[llPeriod]||[],groups=allGroups.filter(g=>llGroupMode==='rs'||g.leaders>0).sort((a,b)=>llGroupMode==='rs'?(b.rs??-Infinity)-(a.rs??-Infinity)||a.name.localeCompare(b.name):b.leaders-a.leaders||(b.rs??-Infinity)-(a.rs??-Infinity)||a.name.localeCompare(b.name));
 const bands=llBandButtons(rows,'extension',llBand,'data-ll-band');
 const ema9Bands=rows.some(r=>finite(r.ema9Distance))
  ?'<div class="ll-band-grid" role="group" aria-label="9 EMA distance bands">'+llBandButtons(rows,'ema9Distance',llEma9Band,'data-ll-ema9-band')+'</div>'
  :'<p class="note">9 EMA distance is unavailable for this scan.</p>';
 return '<div class="ll-analytics"><section class="ll-panel"><header><b>Leader extension · 50D SMA</b><small>Current '+llPeriods[llPeriod]+' leaders · click a band to filter</small></header><div class="ll-summary"><span><b>'+new Set(rows.map(r=>r.industry)).size+'</b> industries</span><span><b>'+fmt(llMedian(rows.map(r=>r.extension)),2)+'×</b> median extension</span><span><b>'+rows.filter(r=>finite(r.extension)&&r.extension<4).length+'/'+rows.length+'</b> below 4×</span></div><div class="ll-band-grid">'+bands+'</div><header><b>9 EMA distance · 50D SMA</b><small>ATR multiples</small></header>'+ema9Bands+'</section><section class="ll-panel"><header><b>Group leadership</b><div class="segments"><button data-ll-group-mode="leaders" class="'+(llGroupMode==='leaders'?'active':'')+'">Leader concentration</button><button data-ll-group-mode="rs" class="'+(llGroupMode==='rs'?'active':'')+'">Group RS</button></div></header><div class="ll-group-scroll"><table><thead><tr><th>Industry</th><th>Leaders</th><th>Liquid stocks</th><th>Median return</th><th>Group RS · pp</th><th>Group extension</th></tr></thead><tbody>'+groups.map(g=>'<tr class="'+(llGroup===g.name?'ll-selected':'')+'"><td><button data-ll-group="'+escapeHTML(g.name)+'">'+escapeHTML(g.name)+'</button></td><td>'+g.leaders+'</td><td>'+g.stocks+'</td><td class="'+returnTone(g.performance)+'">'+pct(g.performance)+'</td><td class="'+returnTone(g.rs)+'">'+(finite(g.rs)?signed(g.rs,2)+' pp':'—')+(g.spxSamples?'<small>SPX fallback</small>':'')+'</td><td class="'+extensionTone(g.extension)+'">'+fmt(g.extension,2)+'×</td></tr>').join('')+'</tbody></table></div><p class="note">Group return, RS and extension are medians of all liquidity-qualified stocks in each vendor industry, not just its leaders. Click an industry to show its leaders below. Group RS is price strength, not measured fund flows.</p></section></div>';
}
function llChartCards(rows){
 if(!rows.length)return '<p class="empty">No leaders match the selected filters.</p>';
 return '<div class="chart-grid ll-stock-charts">'+rows.map((r,i)=>{
  const value=(llRelative?r.rs:r.performance)[llPeriod],benchmark=r.rsBenchmark?.[llPeriod]||'RSP';
  const stat=finite(value)?signed(value,2)+(llRelative?' pp':'%'):'—';
  return '<article class="chart-card"><div class="chart-card-head"><div><button data-ll-stock="'+escapeHTML(r.symbol)+'">'+escapeHTML(r.symbol)+'</button><small>'+escapeHTML(r.industry)+'</small></div><div class="chart-stats"><span>'+llPeriods[llPeriod]+(llRelative?' vs '+benchmark:'')+' <b class="'+returnTone(value)+'">'+stat+'</b></span><span>EXT <b class="'+extensionTone(r.extension)+'">'+fmt(r.extension,2)+'×</b></span></div></div><div id="ll-tv-'+i+'-'+r.symbol.replace(/[^a-z0-9]/gi,'')+'" class="tv-chart" data-tv-symbol="'+escapeHTML(r.symbol)+'" aria-label="Daily chart for '+escapeHTML(r.symbol)+'"><span>Loading daily chart…</span></div></article>';
 }).join('')+'</div>';
}
function liquid(){
 const s=llSnapshot();if(!s)return '<p class="empty">No Liquid Leadership scan is saved for this close yet. Select Latest.</p>';
 const rows=llRows(),allRows=llAllRows(),n=s.counts[llPeriod],fallback=allRows.filter(r=>r.rsBenchmark?.[llPeriod]==='SPX').length;
 const activeFilters=[
  escapeHTML(llGroup||'All industries'),
  llBand&&'Price: '+llBands.find(([id])=>id===llBand)[1],
  llEma9Band&&'9 EMA: '+llBands.find(([id])=>id===llEma9Band)[1],
 ].filter(Boolean).join(' · ');
 const tabs=Object.entries(llPeriods).map(([key,label])=>'<button data-ll-period="'+key+'" class="'+(key===llPeriod?'active':'')+'" aria-pressed="'+(key===llPeriod)+'">'+label+'</button>').join('');
 return '<section class="ll-page"><div class="ll-controls"><div class="segments ll-periods">'+tabs+'</div><button data-ll-rs="toggle" aria-pressed="'+llRelative+'" class="'+(llRelative?'active':'')+'">RS · vs RSP</button></div><p class="screen-method">Liquidity first: &gt;$100M average dollar volume · &gt;1M average daily shares. Top 2% per performance period. No ADR or extension exclusions.</p>'+llAnalytics(s,allRows)+(llGroup||llBand||llEma9Band?'<div class="toolbar"><span>Showing '+activeFilters+'</span><button data-ll-clear="true">Clear filters</button></div>':'')+'<div class="toolbar"><span class="note"><b>'+rows.length+'</b> leaders / '+n.eligible+' stocks with '+llPeriods[llPeriod]+' data · '+s.date+(s.date!==asof()?' · latest available scan':'')+'</span><span class="push"></span><div class="view-switch"><span class="horizon-label">View</span><div class="segments" role="group" aria-label="Liquid Leadership view"><button data-ll-display="table" aria-pressed="'+(llDisplay==='table')+'" class="'+(llDisplay==='table'?'active':'')+'">Table</button><button data-ll-display="charts" aria-pressed="'+(llDisplay==='charts')+'" class="'+(llDisplay==='charts'?'active':'')+'">Charts</button></div></div><button data-ll-export="true">Export symbols</button></div>'+(llDisplay==='charts'?llChartCards(rows):'<div class="table-box"><table><thead><tr><th>Stock</th><th>Industry</th><th>'+llPeriods[llPeriod]+(llRelative?' RS · pp':' return %')+'</th><th>Extension</th><th title="9 EMA distance from the 50-day SMA in ATR multiples">9 EMA vs 50D</th><th>Avg $ vol</th><th>Avg shares</th><th>ADR%</th></tr></thead><tbody>'+rows.map(r=>{const v=(llRelative?r.rs:r.performance)[llPeriod];return '<tr><td><button data-ll-stock="'+escapeHTML(r.symbol)+'">'+escapeHTML(r.symbol)+'</button></td><td>'+escapeHTML(r.industry)+'</td><td class="'+returnTone(v)+'">'+(finite(v)?signed(v,2)+(llRelative?' pp':'%'):'—')+(llRelative&&r.rsBenchmark?.[llPeriod]==='SPX'?'<small>vs SPX</small>':'')+'</td><td class="'+extensionTone(r.extension)+'">'+fmt(r.extension,2)+'×</td><td class="'+extensionTone(r.ema9Distance)+'">'+(finite(r.ema9Distance)?fmt(r.ema9Distance,2)+'×':'—')+'</td><td>'+money(r.dollarVolume)+'</td><td>'+fmt(r.shareVolume/1e6,2)+'M</td><td>'+pct(r.adr)+'</td></tr>';}).join('')+'</tbody></table></div>')+'<p class="note">'+(llRelative?'RS is the price-return difference versus RSP, in percentage points. Leader selection stays based on raw performance. All-time comparisons use each stock’s available start date. SPX replaces RSP where matching RSP history is unavailable; — means neither has matching history.':'Returns are source price performance, not annualized. All time starts at each stock’s first available source bar; listing histories differ.')+'</p>'+(fallback?'<p class="note">Benchmark note: '+fallback+' leaders use SPX because matching RSP history is unavailable.</p>':'')+'</section>';
}
document.addEventListener('click',event=>{
 const b=event.target.closest('button');if(!b)return;
 if(b.dataset.llDisplay){llDisplay=b.dataset.llDisplay;render();return;}
 if(b.dataset.llPeriod){llPeriod=b.dataset.llPeriod;llGroup='';llBand='';llEma9Band='';render();}
 if(b.dataset.llGroup){llGroup=llGroup===b.dataset.llGroup?'':b.dataset.llGroup;render();}
 if(b.dataset.llBand){llBand=llBand===b.dataset.llBand?'':b.dataset.llBand;render();}
 if(b.dataset.llEma9Band){llEma9Band=llEma9Band===b.dataset.llEma9Band?'':b.dataset.llEma9Band;render();}
 if(b.dataset.llGroupMode){llGroupMode=b.dataset.llGroupMode;render();}
 if(b.dataset.llClear){llGroup='';llBand='';llEma9Band='';render();}
 if(b.dataset.llRs){llRelative=!llRelative;render();}
 if(b.dataset.llExport)download('liquid-leadership-'+llSnapshot().date+'-'+llPeriod+'.csv',llRows().map(r=>r.symbol).join('\n'),'text/csv');
 if(b.dataset.llStock){const r=llRows().find(r=>r.symbol===b.dataset.llStock);if(!r)return;$('#stock-content').innerHTML='<h2>'+escapeHTML(r.symbol)+'</h2><p>'+escapeHTML(r.name)+'</p>'+chartGrid([{...r,leaders:[],description:r.name}],'liquid');$('#stock-dialog').showModal();mountTradingViewCharts();}
});
