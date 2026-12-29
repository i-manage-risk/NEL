(() => {
 const tableSortScript=document.createElement('script');tableSortScript.src='assets/table-sort.js?v=1';document.head.append(tableSortScript);
 const page=document.currentScript.dataset.page;
 document.body.classList.add('detail-page');
 const rail=document.createElement('aside');rail.className='rail';
 const links=[['debrief','Debrief'],['environment','Breadth'],['leadership','Market Strength'],['industries','Industry Group Strength'],['positioning','Positioning'],['etfpositioning','2x Positioning'],['scans','Liquid Leadership'],['screener','Screener'],['method','Sources & definitions']];
 const archives=[['industry_flow_dashboard','Liquid stocks'],['super-liquid','Super Liquid'],['themes','Themes'],['sectors','Sectors'],['breadth','Breadth archive']];
 const main=document.querySelector('main'),heading=main.querySelector('.topbar,.top');
 const title=archives.find(([path])=>location.pathname.endsWith('/'+path+'.html'))?.[1]||'Research';
 rail.innerHTML='<a class="brand" href="index.html"><img src="assets/nel-favicon.png" alt="">NEL</a><div class="page-menu"><button id="page-menu-button" aria-expanded="false" aria-controls="page-menu-options">'+title+' ▾</button><div id="page-menu-options" hidden>'+links.map(([key,label])=>'<a href="index.html#'+key+'">'+label+'</a>').join('')+archives.map(([path,label])=>'<a href="'+path+'.html">'+label+'</a>').join('')+'</div></div><div id="header-date-controls"></div>';
 document.body.prepend(rail);
 const button=rail.querySelector('#page-menu-button'),menu=rail.querySelector('#page-menu-options');
 function showMenu(open){menu.hidden=!open;button.setAttribute('aria-expanded',String(open));}
 button.onclick=()=>showMenu(menu.hidden);
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('.page-menu'))showMenu(false);});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')showMenu(false);});
 const dates=rail.querySelector('#header-date-controls');
 for(const node of heading.querySelectorAll('.date-select,.date-picker,button.button,button.download-btn'))dates.append(node);
 heading.hidden=true;
 const style=document.createElement('link');
 style.rel='stylesheet';style.href='assets/console-header.css?v=1';document.head.append(style);
 const script=document.createElement('script');
 script.src='assets/console-header.js?v=1';document.body.append(script);
 if(page==='breadth')return;
 const controls=document.createElement('div');controls.className='detail-controls';
 const isStock=page==='liquid'||page==='super';
 const windows=[['1w','1W'],['1m','1M'],['3m','3M'],['6m','6M'],['1y','1Y'],['all','All windows']];
 controls.innerHTML='<div class="control-group"><span>Ranking horizon</span><div class="segments">'+windows.map(([key,label])=>'<button data-window="'+key+'">'+label+'</button>').join('')+'</div></div>'+(isStock?'<div class="control-group"><span>Show</span><div class="segments">'+[['nel','NEL'],['tight','Tight NEL'],['liquid','All leaders'],['leadership','Group leadership'],['all','All sections']].map(([key,label])=>'<button data-section="'+key+'">'+label+'</button>').join('')+'</div></div>':'');
 const top=main.querySelector('.topbar');if(top)top.after(controls);else heading.after(controls);
 let activeWindow='1m', activeSection='nel';
 function apply(){
   document.body.classList.toggle('show-all-windows',activeWindow==='all');
   main.querySelectorAll('.window-sections>[data-frame],.windows>[data-frame]').forEach(el=>el.classList.toggle('detail-hidden',activeWindow!=='all'&&el.dataset.frame!==activeWindow));
   controls.querySelectorAll('[data-window]').forEach(el=>el.classList.toggle('active',el.dataset.window===activeWindow));
   if(isStock){
     ['leadership','liquid','nel','tight'].forEach(key=>{
       const el=document.getElementById(key+'-sections');if(!el)return;
       const hidden=activeSection!=='all'&&key!==activeSection;el.classList.toggle('detail-hidden',hidden);
       if(el.previousElementSibling?.classList.contains('section-heading'))el.previousElementSibling.classList.toggle('detail-hidden',hidden);
     });
     controls.querySelectorAll('[data-section]').forEach(el=>el.classList.toggle('active',el.dataset.section===activeSection));
   }
 }
 controls.addEventListener('click',event=>{const b=event.target.closest('button');if(!b)return;if(b.dataset.window)activeWindow=b.dataset.window;if(b.dataset.section)activeSection=b.dataset.section;apply();window.dispatchEvent(new Event('resize'));});
 const observer=new MutationObserver(apply);main.querySelectorAll('.windows,.window-sections').forEach(el=>observer.observe(el,{childList:true}));
 apply();
})();
