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

const sentPrefs={days:5,filter:'Both tilts',sort:'Extremes'};
function sentimentControls(){
 const select=(key,label,values)=>'<select aria-label="'+label+'" data-sent="'+key+'">'+values.map(v=>'<option '+(sentPrefs[key]===v?'selected':'')+'>'+v+'</option>').join('')+'</select>';
 return '<div class="sn-controls">'+select('filter','Filter sentiment',['Both tilts','Long tilt','Short tilt','Neutral','All pairs','With COT','Aligned','Divergent'])+select('sort','Sort pairs',['Extremes','Long first','Short first','Market'])+
 '<div class="segments">'+[5,10,20].map(n=>'<button data-sn-days="'+n+'" aria-pressed="'+(sentPrefs.days===n)+'" class="'+(sentPrefs.days===n?'active':'')+'">'+n+'D</button>').join('')+'</div></div>';
}
document.addEventListener('change',e=>{
 if(e.target.matches('[data-sent]')){sentPrefs[e.target.dataset.sent]=e.target.value;render();}
});
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-sn-days]');
 if(button){sentPrefs.days=Number(button.dataset.snDays);render();}
});
function sentCOT(p){
 const proxy={Gold:'GLD',Silver:'SLV',Bitcoin:'IBIT',Ether:'ETHA','Natural gas':'UNG'};
 const market=cot.markets?.find(m=>m.etf===(proxy[p.stock]||p.stock));
 if(!market)return null;
 const [prev,last]=market.history.slice(-2);
 const a=cotScore(prev,'large','composite'),b=cotScore(last,'large','composite');
 if(!Number.isFinite(a)||!Number.isFinite(b))return null;
 const delta=Number((b-a).toFixed(1));
 const label=!delta?'Unchanged':!p.tilt?'No signal':Math.sign(delta)===p.tilt?'Aligned':'Divergent';
 return {label,delta,prev,last,a,b,name:market.name};
}
function sentLine(p){
 const rows=p.rankHistory.slice(-sentPrefs.days), x=i=>4+i*128/(rows.length-1||1), y=v=>36-v*.32;
 let line='';
 rows.forEach((v,i)=>{
  if(v===null)return;
  const prev=rows[i-1],end=i===rows.length-1;
  if(prev!=null)line+='<path d="M'+x(i-1)+' '+y(prev)+'L'+x(i)+' '+y(v)+'" stroke="'+(end&&prev!==v?(prev>v?'var(--green)':'var(--red)'):'var(--muted)')+'" stroke-width="2"/>';
  line+='<circle cx="'+x(i)+'" cy="'+y(v)+'" r="'+(end?3.5:1.6)+'" fill="'+(end?'currentColor':'var(--muted)')+'"><title>'+p.history.at(i-rows.length).date+' · '+v.toFixed(1)+'</title></circle>';
 });
 return '<svg viewBox="0 0 136 40" role="img" aria-label="Inverse ETF percentiles '+rows.map(v=>v?.toFixed(1)??'unavailable').join(', ')+'"><path stroke="var(--line)" stroke-dasharray="3 4" d="M4 20H132"/>'+line+'</svg>';
}
function sentRow(p){
 const c=p.cot,tone=p.tilt>0?'positive':p.tilt<0?'negative':'',esc=escapeHTML;
 const number=v=>v.toLocaleString('en-US'),change=v=>v==null?'—':(v>0?'+':'')+v.toFixed(1)+'%';
 const stat=(title,value)=>'<div><small>'+title+'</small>'+value+'</div>';
 const detail=['long','short'].map(k=>stat(esc(p[k])+' · 10D average','$'+(p[k+'Dollars']/1e6).toFixed(1)+'M · '+number(p[k+'Shares'])+' shares<small>3D vs prior 10D · '+change(p[k+'Growth'])+'</small>')).join('');
 const ratio=Math.max(p.shortShare,100-p.shortShare)/Math.min(p.shortShare,100-p.shortShare);
 const extreme=p.percentile!==null&&(p.percentile<=5||p.percentile>=95);
 const activity=p.percentile===null?'Unranked':!p.tilt?'Normal Range':
  (extreme?'Extreme ':'Elevated ')+(p.tilt>0?'Long':'Short')+' Activity';
 const cotRead=c?'<span class="sn-cot">COT <b>'+c.b.toFixed(1)+'</b><small>'+c.label+' · '+(c.delta>0?'+':'')+c.delta.toFixed(1)+'</small></span>':'';
 return '<details class="sn-row"><summary class="sn-grid">'+
 '<span class="sn-market"><b>'+esc(p.stock)+'</b><small>'+esc(p.long)+' +'+p.leverage+'× / '+esc(p.short)+' −'+p.leverage+'×</small></span>'+
 '<span class="sn-activity '+tone+'">'+activity+'<small>Inverse share '+p.shortShare.toFixed(1)+'%</small></span>'+
 '<span class="sn-trend '+tone+'">'+sentLine(p)+'</span>'+
 '<span class="sn-score '+tone+'">'+(p.percentile?.toFixed(1)??'—')+'<small>Percentile</small></span>'+
 cotRead+'</summary>'+
 (p.sharesOnly?.length?'<div class="sn-qualify">Shares only · '+esc(p.sharesOnly.join(' / '))+'</div>':'')+
 '<div class="sn-details">'+detail+stat('3D dollar volume dominance',p.side+' · '+ratio.toFixed(2)+'×<small>'+p.streakSide+' led for '+p.streak+' session'+(p.streak===1?'':'s')+'</small>')+
 stat('Median inverse share', (p.baselineShare?.toFixed(1)??'—')+'%<small>'+p.baselineCount+' prior windows</small>')+
 (c?'<div class="sn-report">'+esc(c.name)+' · Large speculators · Composite COT index · '+c.prev.date+' → '+c.last.date+'<br>'+c.a.toFixed(1)+' → '+c.b.toFixed(1)+' · Published '+cotRelease(c.last)+'</div>':'')+'</div></details>';
}
function etfPositioning(){
 const pairs=etfPositioningData.pairs.map(epMetrics);
 for(const p of pairs){
  p.tilt=p.percentile===null?0:p.percentile<=20?1:p.percentile>=80?-1:0;
  p.label=p.percentile===null?'Unranked':p.tilt===1?'Long tilt':p.tilt===-1?'Short tilt':'Neutral';
  p.cot=sentCOT(p);
 }
 const {filter,sort,days}=sentPrefs;
 const visible=pairs.filter(p=>filter==='All pairs'||p.label===filter||(p.tilt!==0&&(filter==='Both tilts'||p.cot?.label===filter||(filter==='With COT'&&p.cot))));
 const score=p=>p.percentile===null?Infinity:sort==='Extremes'?-Math.abs(p.percentile-50):sort==='Short first'?-p.percentile:p.percentile;
 visible.sort((a,b)=>(sort==='Market'?0:score(a)-score(b))||a.stock.localeCompare(b.stock));
 const benchmarks=new Set(['SPY','QQQ','IWM','DIA','XLK','Semiconductors','FXI','TLT','Natural gas','Gold','Silver','Gold miners','XLF','XLE','XLRE','XBI','Bitcoin','Ether','USO','GLD','SLV','UNG','IBIT','ETHA','XLY','XLP','XLU','XLV','XLI','XLB','XLC','VIX']);
 const market=p=>benchmarks.has(p.stock)||/\b(index|futures|treasury)\b/i.test(p.stock);
 function group(rows,isMarket){
  const list=rows.filter(p=>market(p)===isMarket);
  if(!list.length)return '';
  const name=isMarket?'Markets &amp; commodities':'Individual stocks';
  return '<div class="sn-panel '+(isMarket?'sn-markets':'sn-stocks')+'"><div class="sn-head"><span>'+name+' · '+list.length+'</span><small>'+days+'D trend</small></div>'+list.map(sentRow).join('')+'</div>';
 }
 const order=sort==='Short first'?['Short tilt','Long tilt']:['Long tilt','Short tilt'];
 const sections=[...order,'Neutral','Unranked'].map(label=>{
  const rows=visible.filter(p=>p.label===label);
  if(!rows.length)return '';
  const tone=rows[0].tilt>0?'positive':rows[0].tilt<0?'negative':'';
  return '<section class="sn-section"><h2 class="'+tone+'">'+(label==='Neutral'?'Normal Range':label.replace('tilt','Tilt'))+' <span>'+rows.length+'</span></h2>'+group(rows,false)+group(rows,true)+'</section>';
 }).join('');
 const date=pairs.find(p=>p.cot)?.cot.last.date;
 return '<section class="sn"><div class="sn-meta">ETF close · '+etfPositioningData.date+' &nbsp; / &nbsp; COT as of · '+(date||'Unavailable')+'</div>'+
 (sections?'<div class="sn-board">'+sections+'</div>':'<p class="empty">No pairs match this filter.</p>')+
 '<details class="sn-help"><summary>How to read Sentiment</summary><p>The percentile ranks the inverse ETF’s share of three sessions of dollar volume against up to 60 previous windows. A reading of 20 or below means a long tilt, 80 or above a short tilt. Extreme activity starts at 5 or below for longs and 95 or above for shorts. Trends use a fixed 0–100 scale. The header changes the number of sessions shown.</p><p>The large-speculator COT index uses the Positioning composite (1Y 20%, 2Y 30%, 3Y 50%) on a 0–100 scale. Changes are in index points since the prior report. Aligned means the index rose with a long tilt or fell with a short tilt. Divergent means the opposite. Neutral readings have no signal. COT appears only for matching markets. TLT uses 30-year Treasury futures as a proxy. ETF activity and futures holdings cover different periods. The comparison is separate from the contrarian bias on Positioning.</p><p>Each side must average at least 480,000 shares or $25M daily over 10 sessions. Shares only identifies ETFs below the dollar threshold.</p></details></section>';
}
