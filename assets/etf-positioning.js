let etfPositioningData={pairs:[]};

function epMetrics(pair){
 const history=pair.history;
 const sum=(rows,side)=>rows.reduce((total,row)=>total+row[side],0);
 const share=rows=>100*sum(rows,'short')/(sum(rows,'long')+sum(rows,'short'));
 const rolling=history.map((row,index)=>index>=2?share(history.slice(index-2,index+1)):null);
 const rank=(value,sample)=>sample.length?100*(sample.filter(v=>v<value).length+.5*sample.filter(v=>v===value).length)/sample.length:null;
 const baseline=rolling.slice(2,-3).slice(-60);
 const recent=history.slice(-3), prior=history.slice(-13,-3);
 const growth=side=>prior.length===10&&sum(prior,side)>0?100*((sum(recent,side)/3)/(sum(prior,side)/10)-1):null;
 const shortShare=share(recent);
 const percentile=baseline.length>=10?rank(shortShare,baseline):null;
 const sortedBaseline=baseline.slice().sort((a,b)=>a-b);
 const median=baseline.length?(sortedBaseline[Math.floor((baseline.length-1)/2)]+sortedBaseline[Math.floor(baseline.length/2)])/2:null;
 const longGrowth=growth('long'),shortGrowth=growth('short');
 const side=shortShare>50?'Short':shortShare<50?'Long':'Even';
 const dailySide=row=>row.short>row.long?'Short':row.short<row.long?'Long':'Even';
 const streakSide=dailySide(history.at(-1));
 let streak=0;
 for(const row of history.slice().reverse()){
  if(dailySide(row)!==streakSide)break;
  streak++;
 }
 const building=longGrowth!==null&&shortGrowth!==null?(shortGrowth>0&&longGrowth<0?'Short building':longGrowth>0&&shortGrowth<0?'Long building':''):'';
 const baselineSide=median===null?'':shortShare>=median?'Short':'Long';
 let baselineStreak=0;
 if(median!==null)for(const value of rolling.slice().reverse()){
  if(value===null||(value>=median?'Short':'Long')!==baselineSide)break;
  baselineStreak++;
 }
 const priorShare=share(history.slice(-6,-3));
 const previousPrice=history.at(-4)?.price?.[3], latestPrice=history.at(-1)?.price?.[3];
 const priceMove=previousPrice&&latestPrice?100*(latestPrice/previousPrice-1):null;
 const divergence=priceMove!==null&&Math.abs(shortShare-priorShare)>=5&&Math.abs(priceMove)>=1&&Math.sign(priceMove)===Math.sign(shortShare-priorShare);
 return {...pair,shortShare,percentile,baselineCount:baseline.length,baselineShare:median,baselineSide,baselineStreak,priceMove,divergence,
  longGrowth,shortGrowth,side,streak,streakSide,building,rolling,
  rankHistory:rolling.map((value,index)=>index>=14?rank(value,rolling.slice(2,index-2).slice(-60)):null)};
}

function etfPositioning(){
 const pairs=etfPositioningData.pairs.map(epMetrics).sort((a,b)=>(b.percentile===null?-1:Math.abs(b.percentile-50))-(a.percentile===null?-1:Math.abs(a.percentile-50)));
 const dollars=n=>'$'+(n/1e6).toFixed(1)+'M', shares=n=>(n/1e6).toFixed(2)+'M';
 const change=n=>n===null?'—':(n>=0?'+':'')+n.toFixed(1)+'%';
 const tone=side=>side==='Long'?'positive':side==='Short'?'negative':'';
 const relative=p=>p.percentile===null?'Insufficient history':p.percentile>=95?'Extreme short activity':p.percentile>=80?'Elevated short activity':p.percentile<=5?'Extreme long activity':p.percentile<=20?'Elevated long activity':'Normal range';
 const relativeTone=p=>p.percentile===null?'':p.percentile>=80?'negative':p.percentile<=20?'positive':'';
 const split=n=>'<div class="ep-split" aria-label="'+(100-n).toFixed(1)+'% long, '+n.toFixed(1)+'% short"><i style="width:'+(100-n)+'%"></i></div>';
 const meter=n=>n===null?'':'<div class="ep-rank" aria-label="Short activity percentile '+n.toFixed(0)+'"><i style="left:'+n+'%"></i></div>';
 const qualification=p=>p.sharesOnly?.length
   ? '<small class="ep-shares-only" style="color:var(--gold)">Shares only · '+escapeHTML(p.sharesOnly.join(' / '))+'</small>'
   : '';
 const history=p=>{
  const maximum=Math.max(...p.history.flatMap(h=>[h.long,h.short]));
  const prices=p.history.filter(h=>h.price).map(h=>h.price);
  const high=prices.length?Math.max(...prices.map(v=>v[1])):0, low=prices.length?Math.min(...prices.map(v=>v[2])):0;
  const pricePosition=value=>100*(value-low)/(high-low||1);
  const candle=h=>!h.price?'<div class="ep-candle"></div>':(()=>{const [o,hi,lo,c]=h.price;return '<div class="ep-candle '+(c>=o?'up':'down')+'"><i style="bottom:'+pricePosition(lo)+'%;height:'+(pricePosition(hi)-pricePosition(lo))+'%"></i><b style="bottom:'+pricePosition(Math.min(o,c))+'%;height:'+Math.max(1,Math.abs(pricePosition(o)-pricePosition(c)))+'%"></b></div>';})();
  return '<div class="ep-history"><b>Price · ETF dollar volume · relative short percentile</b><div class="ep-history-key"><span class="positive">Long</span><span class="negative">Short</span><span>Relative short percentile</span></div><div class="ep-history-chart">'+p.history.map((h,index)=>'<div class="ep-day" title="'+h.date+' · Long '+dollars(h.long)+' · Short '+dollars(h.short)+(h.price?' · Underlying close '+h.price[3]:'')+'">'+(prices.length?candle(h):'')+'<div class="ep-day-bars"><i style="height:'+100*h.long/maximum+'%"></i><i style="height:'+100*h.short/maximum+'%"></i></div><div class="ep-day-rank">'+(p.rankHistory[index]===null?'·':Math.round(p.rankHistory[index]))+'</div></div>').join('')+'</div><small>'+p.history[0].date+' – '+p.history.at(-1).date+' · hover for daily prices and volumes'+(!prices.length?' · price unavailable':'')+'</small></div>';
 };
 return '<section class="ep-page"><div class="ep-heading"><div><h2>Sentiment</h2><p class="note">Completed close '+escapeHTML(etfPositioningData.date)+' · '+pairs.length+' liquid pairs · 10D average per side · ≥480K shares or ≥$25M traded</p></div><span class="note">Ranked by distance from the historical median percentile</span></div>'+
 '<div class="ep-summary"><div><small>Elevated short activity · ≥80th</small><strong class="negative">'+pairs.filter(p=>p.percentile!==null&&p.percentile>=80).length+'</strong></div><div><small>Elevated long activity · ≤20th</small><strong class="positive">'+pairs.filter(p=>p.percentile!==null&&p.percentile<=20).length+'</strong></div><div><small>Directional activity building</small><strong>'+pairs.filter(p=>p.building).length+'</strong></div></div>'+
 '<div class="ep-legend"><span class="positive">0–20 · Elevated long</span><span>Between 20th and 80th · Normal range</span><span class="negative">80–100 · Elevated short</span></div>'+
 '<div class="table-box ep-table"><table><thead><tr><th>Underlying / ETFs</th><th>Relative positioning<br><small>Historical short percentile</small></th><th>Dominance<br><small>Latest 3 sessions</small></th><th>Acceleration<br><small>3D vs prior 10D</small></th><th>Persistence<br><small>Daily dominant side</small></th></tr></thead><tbody>'+
 pairs.map(p=>'<tr class="'+(p.percentile!==null&&(p.percentile>=95||p.percentile<=5)?'ep-alert':'')+'"><td><details><summary><b>'+escapeHTML(p.stock)+'</b><small>'+escapeHTML(p.long)+' / '+escapeHTML(p.short)+(p.leverage?' · '+p.leverage+'×':'')+'</small>'+(p.longDollars?'<small>10D avg $ volume '+dollars(p.longDollars)+' / '+dollars(p.shortDollars)+'</small>':'')+'<small>10D shares '+shares(p.longShares)+' / '+shares(p.shortShares)+'</small>'+qualification(p)+'</summary>'+history(p)+'</details></td><td class="ep-relative '+relativeTone(p)+'"><b>'+relative(p)+'</b>'+meter(p.percentile)+'<small>'+(p.percentile===null?'':p.percentile.toFixed(0)+'th percentile · ')+p.baselineCount+' historical windows'+(p.baselineCount<60?' · limited history':'')+'</small><small>'+(p.baselineShare===null?'':'Typical short share '+p.baselineShare.toFixed(1)+'%')+'</small></td><td><b class="'+tone(p.side)+'">'+p.side+' '+(p.side==='Even'?'50/50':(Math.max(p.shortShare,100-p.shortShare)/Math.min(p.shortShare,100-p.shortShare)).toFixed(2)+'×')+'</b>'+split(p.shortShare)+'<small>Long '+(100-p.shortShare).toFixed(1)+'% · Short '+p.shortShare.toFixed(1)+'%</small></td><td><div class="ep-accel"><span>Long <b class="'+(p.longGrowth>=0?'positive':'negative')+'">'+change(p.longGrowth)+'</b></span><span>Short <b class="'+(p.shortGrowth>=0?'negative':'positive')+'">'+change(p.shortGrowth)+'</b></span></div><small class="'+tone(p.building.split(' ')[0])+'">'+p.building+'</small>'+(p.divergence?'<small class="ep-divergence">Price / activity divergence</small>':'')+'</td><td><b class="'+tone(p.streakSide)+'">'+p.streak+'D '+p.streakSide.toLowerCase()+'</b><small>Consecutive sessions</small>'+(p.baselineStreak?'<small>'+p.baselineStreak+'D '+p.baselineSide.toLowerCase()+' vs typical split</small>':'')+'</td></tr>').join('')+
 '</tbody></table></div><p class="note">Each ETF in a 2× or 3× pair must average at least 480,000 shares or $25M traded per day over 10 sessions. “Shares only” identifies ETFs below $25M that pass the share threshold. Each side is ranked by average daily dollar volume. Where both leverage levels qualify, the matched pair with greater combined dollar volume wins. Relative positioning compares the current 3-session short share of dollar volume with up to 60 earlier rolling 3-session windows, excluding overlap. ≥95th and ≤5th percentiles are extreme; fewer than 10 historical windows are insufficient. Acceleration compares average daily dollar volume across the latest 3 sessions and preceding 10. Price divergence highlights a 3-session underlying move of at least 1% while short share shifts at least 5 percentage points in the same direction. Dollar volume is estimated from close × shares traded and serves as a proxy for directional trading activity.</p></section>';
}
