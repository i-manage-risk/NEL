(() => {
  const rail = document.querySelector('.rail');
  const view = document.querySelector('#view') || document.querySelector('main');
  const dates = document.querySelector('#header-date-controls');
  const drawer = document.createElement('section');
  drawer.id = 'console-options';
  drawer.hidden = true;
  drawer.setAttribute('aria-label', 'Page options');
  const toggle = document.createElement('button');
  toggle.id = 'console-toggle';
  toggle.setAttribute('aria-controls', drawer.id);
  toggle.setAttribute('aria-expanded', 'false');
  toggle.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 7h5m5 0h8M3 17h9m5 0h4"/><circle cx="10.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/></svg>Options';
  const actions = document.createElement('div');
  actions.className = 'console-actions';
  const refresh = document.querySelector('#page-refresh-status');
  const done = document.createElement('button');
  done.textContent = 'Done';
  done.className = 'console-done';
  rail.append(toggle, drawer);
  drawer.append(dates, actions);
  if(refresh)drawer.append(refresh);
  drawer.append(done);
  const research=document.querySelector('.research-menu');
  if(research)drawer.insertBefore(research,done);
  const wide=matchMedia('(min-width:1100px)');
  function placeDates(){
    if(wide.matches && !document.body.classList.contains('screener-page'))rail.insertBefore(dates,toggle);
    else drawer.prepend(dates);
  }
  wide.addEventListener('change',placeDates);
  const menu = document.querySelector('#page-menu-options');
  function setOpen(open) {
    drawer.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if(open) rail.classList.remove('rail-away');
  }
  toggle.onclick = () => setOpen(drawer.hidden);
  done.onclick = () => {setOpen(false);toggle.focus({preventScroll:true});};
  document.addEventListener('pointerdown', event => {
    if(!drawer.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
  });
  document.addEventListener('keydown', event => {
    if(event.key==='Escape' && !drawer.hidden) done.click();
  });
  rail.addEventListener('focusin',()=>rail.classList.remove('rail-away'));
  let previous = scrollY;
  window.addEventListener('scroll', () => {
    const y = Math.max(0,scrollY);
    if(Math.abs(y-previous)<6 && y>5)return;
    rail.classList.toggle('rail-away',drawer.hidden && menu.hidden && y>rail.offsetHeight && y>previous);
    previous=y;
  },{passive:true});
  window.addEventListener('hashchange',()=>{
    setOpen(false);
    rail.classList.remove('rail-away');
    window.scrollTo(0,0);
  });

  function collectViews(){
    for(const control of view.querySelectorAll('.flow-view-toggle')){
      const section=control.closest('[data-flow-category-section]');
      const key=section.dataset.flowCategorySection;
      const row=document.createElement('div');
      row.dataset.consoleCategory=key;
      row.className='console-choice';
      row.append(section.querySelector('h3').textContent,control);
      const old=actions.querySelector('[data-console-category="'+key+'"]');
      if(old)old.replaceWith(row);
      else actions.append(row);
    }
  }
  window.syncConsoleHeader=()=>{
    placeDates();
    const offset=drawer.scrollTop;
    actions.replaceChildren();
    for(const control of view.querySelectorAll('.filters,.ct-tools>span:last-child,.bm-chart-ranges,.screen-method')){
      actions.append(control);
    }
    collectViews();
    drawer.scrollTop=offset;
  };
  function formatTable(table){
    if(!table.matches('.kk-table table,.market-table-scroll table,.scan-table table,.ep-table table,.topd-table table'))return;
    const headers=Array.from(table.tHead?.rows[0]?.cells||[]);
    if(!headers.length)return;
    table.classList.add('console-table');
    const labels=headers.map(h=>h.querySelector('small')?h.firstChild.textContent.trim():h.textContent.trim());
    for(const row of table.tBodies[0]?.rows||[]){
      Array.from(row.cells).forEach((cell,i)=>cell.dataset.columnLabel=labels[i]||'');
    }
    const picker=document.createElement('select');
    picker.className='console-sort';
    const name=table.closest('[data-flow-category-section]')?.querySelector('h3')?.textContent||'Results';
    picker.setAttribute('aria-label','Sort '+name);
    picker.add(new Option(name+' · Sort by',''));
    labels.forEach((text,i)=>picker.add(new Option(text,i)));
    picker.onchange=()=>{
      if(picker.value==='')return;
      const header=headers[Number(picker.value)];
      header.click();
      picker.options[0].textContent=name+' · '+labels[picker.value]+' '+({ascending:'↑',descending:'↓'}[header.ariaSort]||'');
      picker.value='';
    };
    const key=table.closest('[data-flow-category-section]')?.dataset.flowCategorySection||'results';
    picker.dataset.sortFor=key;
    const old=actions.querySelector('[data-sort-for="'+key+'"]');
    if(old)old.replaceWith(picker);
    else actions.append(picker);
  }
  const observer=new MutationObserver(records=>{
    const nodes=records.flatMap(record=>Array.from(record.addedNodes)).filter(n=>n.nodeType===1);
    if(!nodes.length)return;
    if(nodes.some(n=>n.matches('[data-flow-category-section],.market-comparison-grid')))collectViews();
    for(const node of nodes){
      if(node.matches('table'))formatTable(node);
      node.querySelectorAll('table').forEach(formatTable);
    }
    for(const picker of actions.querySelectorAll('.console-sort')){
      if(!view.querySelector(picker.dataset.sortFor==='results'?'.console-table':'[data-flow-category-section="'+picker.dataset.sortFor+'"] .console-table'))picker.remove();
    }
  });
  if(document.body.classList.contains("detail-page")){
    for(const node of view.querySelectorAll(".detail-controls,.change-toggle,.controls,.section-heading>.button,.section-actions")){
      if(node.matches(".section-actions")){
        const label=document.createElement("b");
        label.textContent=node.parentElement.querySelector("h2")?.textContent;
        actions.append(label);
      }
      actions.append(node);
    }
    placeDates();
    return;
  }
  observer.observe(view,{childList:true,subtree:true});
})();
