let etfPositioningData={pairs:[]};
function etfPositioning(){
 const pairs=etfPositioningData.pairs.map(pair=>{
  const h=pair.history, recent=h.slice(-3), previous=h.slice(-6,-3);
  const sum=(rows,side)=>rows.reduce((total,row)=>total+row[side],0);
  const share=rows=>100*sum(rows,'long')/(sum(rows,'long')+sum(rows,'short'));
  const growth=side=>100*(sum(recent,side)/sum(previous,side)-1);
  return {...pair,latest:h.at(-1),shift:share(recent)-share(previous),longGrowth:growth('long'),shortGrowth:growth('short'),share:share(recent)};
 }).sort((a,b)=>Math.abs(b.shift)-Math.abs(a.shift));
 const dollars=n=>'$'+(n/1e6).toFixed(1)+'M', shares=n=>(n/1e6).toFixed(2)+'M';
 const change=n=>Number.isFinite(n)?(n>=0?'+':'')+n.toFixed(1)+'%':'—';
 const tone=n=>n>=0?'positive':'negative';
 const label=n=>Math.abs(n)<5?'Balanced':n>0?'Long shift':'Short shift';
 const split=n=>'<div class="ep-split" aria-label="'+n.toFixed(1)+'% long activity"><i style="width:'+n+'%"></i></div>';
 return '<section class="ep-page"><div class="ep-heading"><div><h2>Long vs. inverse ETF activity</h2><p class="note">Completed close '+escapeHTML(etfPositioningData.date)+' · '+pairs.length+' liquid pairs · 500K shares/day per side (10 sessions)</p></div><span class="note">Ranked by absolute 3-session shift</span></div>'+
 '<div class="ep-summary"><div><small>Long shifts ≥ 5 pp</small><strong class="positive">'+pairs.filter(p=>p.shift>=5).length+'</strong></div><div><small>Short shifts ≥ 5 pp</small><strong class="negative">'+pairs.filter(p=>p.shift<=-5).length+'</strong></div><div><small>Large imbalances ≥ 10 pp</small><strong>'+pairs.filter(p=>Math.abs(p.shift)>=10).length+'</strong></div></div>'+
 '<p class="note">Shift measures the change in long share of combined dollar volume, latest 3 sessions versus prior 3. Positive favors long activity. Dollar volume estimates use daily close × shares traded. Trading activity is a positioning proxy.</p>'+
 '<div class="table-box ep-table"><table><thead><tr><th>Underlying / ETFs</th><th>Long / short 10D shares</th><th>Long $ vol</th><th>Short $ vol</th><th>3D long growth</th><th>3D short growth</th><th>3D volume split</th><th>Positioning shift</th></tr></thead><tbody>'+
 pairs.map(p=>'<tr class="'+(Math.abs(p.shift)>=10?'ep-alert':'')+'"><td><details><summary><b>'+escapeHTML(p.stock)+'</b><small>'+escapeHTML(p.long)+' / '+escapeHTML(p.short)+'</small></summary><div class="ep-history"><b>Daily dollar volume · last '+p.history.length+' sessions</b>'+p.history.slice().reverse().map(h=>'<div><span>'+h.date.slice(5)+'</span><span>'+dollars(h.long)+'</span>'+split(100*h.long/(h.long+h.short))+'<span>'+dollars(h.short)+'</span></div>').join('')+'</div></details></td><td>'+shares(p.longShares)+' / '+shares(p.shortShares)+'</td><td class="positive">'+dollars(p.latest.long)+'</td><td class="negative">'+dollars(p.latest.short)+'</td><td class="'+tone(p.longGrowth)+'">'+change(p.longGrowth)+'</td><td class="'+tone(p.shortGrowth)+'">'+change(p.shortGrowth)+'</td><td>'+split(p.share)+'<small>'+p.share.toFixed(1)+'% long</small></td><td class="'+(Math.abs(p.shift)>=5?tone(p.shift):'')+'"><b>'+label(p.shift)+'</b><small>'+change(p.shift).replace('%',' pp')+(Math.abs(p.shift)>=10?' · Large':'')+'</small></td></tr>').join('')+
 '</tbody></table></div></section>';
}
