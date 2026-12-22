(() => {
  const anchor = document.querySelector('.briefing-panel');
  if (!anchor || document.querySelector('#sales-agenda')) return;
  const panel = document.createElement('section');
  panel.id = 'sales-agenda';
  anchor.after(panel);
  const root = panel.attachShadow({mode:'open'});
  root.innerHTML = `<style>
    :host{display:block;margin:22px 0;color:#e8f5ff;background:#091928;border:1px solid #244158;border-radius:18px;font:14px/1.5 system-ui;overflow:hidden}
    section{padding:clamp(14px,3vw,26px)}header,nav,footer{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
    h2{margin:3px auto 4px 0;font-size:22px}small,b,a{color:#67e2d5}small{letter-spacing:1.6px;font-weight:700}
    button{font:inherit;border-radius:9px;border:1px solid #345064;color:inherit;cursor:pointer;background:#11293b;padding:7px 12px}
    button:hover,button[aria-pressed=true]{background:#83e7dc;color:#06222a}
    p{color:#bdd0de;margin:7px 0 14px}details{border-top:1px solid #254055;padding:13px 0;overflow-wrap:anywhere}
    summary{font-weight:650;cursor:pointer;font-size:15px}summary span{float:right;font-size:12px;color:#91c9e9}
    article{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:14px;margin:15px 0}
    article div{background:#102637;padding:15px;border-radius:10px}article p{margin-bottom:0}
    nav{margin-bottom:12px}a{margin-right:10px}footer{margin-top:14px}
    @media(max-width:530px){summary span{float:none;display:block}}
  </style><section><small>RADAR &nbsp; / &nbsp; ASSIGNMENT 001</small>
  <header><h2>Revenue opportunities</h2><button id="reload">Refresh</button></header>
  <p role="status"></p><nav></nav><div id="list"></div></section>`;
  const get = s => root.querySelector(s);
  function node(parent, tag, value) {
    const el = document.createElement(tag);
    if (value) el.textContent = value;
    parent.append(el);
    return el;
  }
  function source(parent,url,label) {
    if (!url) return;
    const a = node(parent,'a',label);
    a.href=url; a.target='_blank'; a.rel='noopener noreferrer';
  }
  let tab=0, busy=false;
  function display(data) {
    const ready=data.cards.filter(c=>c.ready);
    const groups=[ready.slice(0,5),data.cards,data.radar];
    const labels=['Call agenda','New opportunities','Saved Radar'];
    get('nav').replaceChildren();
    labels.forEach((label,i)=>{
      const btn=node(get('nav'),'button',label+' · '+groups[i].length);
      btn.setAttribute('aria-pressed',String(i===tab));
      btn.onclick=()=>{tab=i;display(data)};
    });
    get('p').textContent=tab===2 ? 'Saved observations only. Recheck the source before using a suggested pitch.' :
      'Research • Dec 22, 2026. Ranked by evidence quality, specific customer friction and fit. Prices are proposed USD ranges. Confirm the need first.';
    const list=get('#list');
    list.replaceChildren();
    if(!groups[tab].length) node(list,'p',tab===0?'No current verified calls. Check New opportunities for research tasks.':'No records in this view.');
    groups[tab].forEach((c,i)=>{
      const d=node(list,'details');
      d.open=i===0;
      const title=node(d,'summary',(i+1)+'. '+c.name);
      node(title,'span',c.status+'  ·  '+(c.price || 'Scope pending'));
      if(c.crm && c.crm!==c.name) node(d,'p','OS record: '+c.crm);
      if(c.date) node(d,'p','Saved '+c.date.slice(0,10));
      const grid=node(d,'article');
      function block(label,value){
        if(!value)return;
        const box=node(grid,'div');node(box,'b',label);node(box,'p',value);
      }
      block('What Radar found',c.fact);
      block('Why it may matter',c.why);
      const pitch=c.ask && 'Hi, I’m with ASCND Systems. '+c.ask;
      block(c.ready?'Open with this':'After verification',pitch);
      block('If they confirm the problem',c.offer && c.offer+' · '+c.price);
      block('Next step',c.next);
      if(c.signal){block('Linked Radar observation',c.signal.text);source(d,c.signal.url,'Radar evidence')}
      const foot=node(d,'footer');
      source(foot,c.url,'Review source ↗');
      if(c.ready) {
        node(foot,'strong',c.phone);
        node(foot,'button','Copy opener').onclick=async e=>{
          const button=e.currentTarget;
          try {await navigator.clipboard.writeText(pitch);button.textContent='Copied'}
          catch {button.textContent='Select text above to copy'}
        };
        node(foot,'button','Review existing record').onclick=()=>{
          document.getElementById('sales-agenda').scrollIntoView();
          if(typeof opportunities!=='undefined' && typeof openOpportunityDetail==='function'){
            const idx=opportunities.findIndex(o=>String(o.id)===String(c.id));
            if(idx>=0){openOpportunityDetail(opportunities[idx]);return}
          }
          node(foot,'p','Find '+c.crm+' under Opportunities.');
        };
      }
    });
  }
  async function refresh(){
    if(busy)return;
    busy=true;
    get('nav').replaceChildren();get('#list').replaceChildren();
    get('p').textContent='Checking saved opportunities…';
    try{
      const r=await fetch('/api/radar/briefs',{cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw Error();
      display(await r.json());
    }catch{get('p').textContent='Unable to refresh. Check your session and retry.'}
    finally{busy=false}
  }
  window.addEventListener('ascnd-records-changed', refresh);
  get('#reload').onclick=refresh;
  refresh();
})();
