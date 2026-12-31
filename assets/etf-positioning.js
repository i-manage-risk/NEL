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

let shortInterest={};
const sentimentDays=10;
function sentInterest(p){
 const si=shortInterest[p.stock];
 if(!si?.history?.length)return {line:'<span class="si-missing">US short interest unavailable</span>',detail:''};
 const h=si.history,latest=h.at(-1),prior=h.at(-2);
 const percent=si.floatShares>0?100*latest.shares/si.floatShares:null;
 const change=prior&&si.floatShares>0?100*(latest.shares-prior.shares)/si.floatShares:null;
 const delta=change===null?'':(change>0?'+':'')+change.toFixed(2)+' pp';
 const recent=h.slice(-5),values=recent.map(r=>r.shares);
 const min=Math.min(...values),max=Math.max(...values);
 const points=recent.map((r,i)=>[4+92*i/Math.max(1,recent.length-1),max===min?15:26-22*(r.shares-min)/(max-min)]);
 const trend=recent.length<2?'':'<svg viewBox="0 0 100 30" role="img" aria-label="Shares short, '+values.join(', ')+'"><polyline fill="none" stroke="currentColor" stroke-width="1.7" points="'+points.join(' ')+'"/>'+points.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="2.6" fill="currentColor"><title>'+recent[i].date+' · '+values[i].toLocaleString('en-US')+'</title></circle>').join('')+'</svg>';
 const rank=si.percentile==null?'—':si.percentile.toFixed(1);
 const days=si.daysToCover==null?'—':si.daysToCover.toFixed(2);
 return {line:'<span class="si-line"><span>Short float <b>'+(percent==null?'—':percent.toFixed(2)+'%')+'</b> '+delta+'</span><span>SI percentile <b>'+rank+'</b></span><span>DTC <b>'+days+'</b></span>'+trend+'</span>',
 detail:'<div class="sn-report">FINRA · '+latest.date+' · '+latest.shares.toLocaleString('en-US')+' shares short'+(si.percentile==null?' · Too few reports to rank':' · Ranked against '+(h.length-1)+' prior reports')+'<small>Estimated using current float. Days to cover · '+days+'</small></div>'};
}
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
 const rows=p.rankHistory.slice(-sentimentDays), x=i=>4+i*128/(rows.length-1||1), y=v=>36-v*.32;
 let line='';
 rows.forEach((v,i)=>{
  if(v===null)return;
  const prev=rows[i-1],end=i===rows.length-1;
  if(prev!=null)line+='<path d="M'+x(i-1)+' '+y(prev)+'L'+x(i)+' '+y(v)+'" stroke="'+(end&&prev!==v?(prev>v?'var(--green)':'var(--red)'):'var(--muted)')+'" stroke-width="2"/>';
  line+='<circle cx="'+x(i)+'" cy="'+y(v)+'" r="'+(end?3.5:1.6)+'" fill="'+(end?'currentColor':'var(--muted)')+'"><title>'+p.history.at(i-rows.length).date+' · '+v.toFixed(1)+'</title></circle>';
 });
 return '<svg viewBox="0 0 136 40" role="img" aria-label="Inverse ETF percentiles '+rows.map(v=>v?.toFixed(1)??'unavailable').join(', ')+'"><path stroke="var(--line)" stroke-dasharray="3 4" d="M4 20H132"/>'+line+'</svg>';
}
function sentRow(p,isMarket){
 const si=isMarket?null:sentInterest(p);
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
 cotRead+(si?.line||'')+'</summary>'+
 (p.sharesOnly?.length?'<div class="sn-qualify">Shares only · '+esc(p.sharesOnly.join(' / '))+'</div>':'')+
 '<div class="sn-details">'+(si?.detail||'')+detail+stat('3D dollar volume dominance',p.side+' · '+ratio.toFixed(2)+'×<small>'+p.streakSide+' led for '+p.streak+' session'+(p.streak===1?'':'s')+'</small>')+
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
 const days=sentimentDays;
 const visible=pairs.filter(p=>p.tilt).sort((a,b)=>Math.abs(b.percentile-50)-Math.abs(a.percentile-50)||a.stock.localeCompare(b.stock));
 const benchmarks=new Set(['SPY','QQQ','IWM','DIA','XLK','Semiconductors','FXI','TLT','Natural gas','Gold','Silver','Gold miners','XLF','XLE','XLRE','XBI','Bitcoin','Ether','USO','GLD','SLV','UNG','IBIT','ETHA','XLY','XLP','XLU','XLV','XLI','XLB','XLC','VIX']);
 const market=p=>benchmarks.has(p.stock)||/\b(index|futures|treasury)\b/i.test(p.stock);
 function group(rows,isMarket){
  const list=rows.filter(p=>market(p)===isMarket);
  if(!list.length)return '';
  const name=isMarket?'Markets &amp; commodities':'Individual stocks';
  return '<div class="sn-panel '+(isMarket?'sn-markets':'sn-stocks')+'"><div class="sn-head"><span>'+name+' · '+list.length+'</span><small>'+days+'D trend</small></div>'+list.map(p=>sentRow(p,isMarket)).join('')+'</div>';
 }
 const order=['Long tilt','Short tilt'];
 const sections=order.map(label=>{
  const rows=visible.filter(p=>p.label===label);
  if(!rows.length)return '';
  const tone=rows[0].tilt>0?'positive':rows[0].tilt<0?'negative':'';
  return '<section class="sn-section"><h2 class="'+tone+'">'+(label==='Neutral'?'Normal Range':label.replace('tilt','Tilt'))+' <span>'+rows.length+'</span></h2>'+group(rows,false)+group(rows,true)+'</section>';
 }).join('');
 const report=Object.values(shortInterest).map(s=>s.history.at(-1).date).sort().at(-1);
 const date=pairs.find(p=>p.cot)?.cot.last.date;
 return '<section class="sn"><div class="sn-meta">ETF close · '+etfPositioningData.date+' &nbsp; / &nbsp; COT as of · '+(date||'Unavailable')+' <span>Short interest · '+(report||'Unavailable')+'</span></div>'+
 (sections?'<div class="sn-board">'+sections+'</div>':'<p class="empty">No pairs match this filter.</p>')+
 '<details class="sn-help"><summary>How to read Sentiment</summary><p>The percentile ranks the inverse ETF’s share of three sessions of dollar volume against up to 60 previous windows. A reading of 20 or below means a long tilt, 80 or above a short tilt. Extreme activity starts at 5 or below for longs and 95 or above for shorts. Trends use a fixed 0–100 scale. The trend shows ten sessions.</p><p>The large-speculator COT index uses the Positioning composite (1Y 20%, 2Y 30%, 3Y 50%) on a 0–100 scale. Changes are in index points since the prior report. Aligned means the index rose with a long tilt or fell with a short tilt. Divergent means the opposite. Neutral readings have no signal. COT appears only for matching markets. TLT uses 30-year Treasury futures as a proxy. ETF activity and futures holdings cover different periods. The comparison is separate from the contrarian bias on Positioning.</p><p>FINRA short interest (SI) counts shares sold short and still open on the settlement date. Short float and its percentage-point change use the same current TradingView float estimate. The SI percentile ranks split-adjusted shares short against up to 24 preceding reports, with at least five required. The small line shows up to five reports on its own scale. DTC means reported days to cover. US data only. Short interest does not affect the ETF signal.</p><p>Each side must average at least 480,000 shares or $25M daily over 10 sessions. Shares only identifies ETFs below the dollar threshold.</p></details></section>';
}
