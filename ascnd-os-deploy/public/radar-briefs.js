(() => {
 const anchor=document.querySelector('#salesMount');
 if(!anchor || document.querySelector('#sales-agenda'))return;
 const host=document.createElement('section');
 host.id='sales-agenda';
 anchor.replaceChildren(host);
 const root=host.attachShadow({mode:'open'});
 root.innerHTML=`<style>
 :host{display:block;container-type:inline-size;color:#eff6ff;background:linear-gradient(125deg,#183b5459,#061525ae);backdrop-filter:blur(8px) saturate(135%);-webkit-backdrop-filter:blur(8px) saturate(135%);font:14px/1.5 system-ui;border:1px solid #b7efff38;border-radius:20px;margin:20px 0;overflow:hidden;color-scheme:dark}
 *{box-sizing:border-box}header,nav,footer,.tools{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
 header{padding:24px;background:radial-gradient(circle at 88% 0,#133f59,transparent 45%),#0b1a2b66}
 h2,h3,p{margin:0}h2{font-size:26px;letter-spacing:-1px}h3{font-size:22px;letter-spacing:-.6px;margin:6px 0}
 small,label,b{font:600 11px/1.6 ui-monospace,monospace;text-transform:uppercase;letter-spacing:1px;color:#64e4d3}
 .tools{margin-left:auto}button,input{font:inherit;color:inherit;background:#112337;border:1px solid #294056;border-radius:9px;padding:9px 13px}
 button{cursor:pointer}button:hover,button:focus-visible,input:focus{border-color:#50ccff}button[aria-pressed=true],.primary{background:#76e8d6;color:#03202b;font-weight:650}
 nav{padding:14px 20px;border-block:1px solid #223446}nav input{margin-left:auto;width:min(100%,190px)}
 main{display:grid;grid-template-columns:32% 1fr}aside{overflow:auto;max-height:530px;border-right:1px solid #223446}
 aside button{display:block;width:100%;text-align:left;background:none;border:0;border-radius:0;border-bottom:1px solid #203040;padding:16px;overflow-wrap:anywhere}
 aside button[aria-current=true]{background:#1a52748a;box-shadow:inset 3px 0 #65dbfc}aside button:hover{background:#14283b}
 span{display:block;font-size:12px;color:#a4bed3;margin-top:5px}article{padding:22px;overflow-wrap:anywhere;min-width:0}
 p{color:#c7d8e7}article p{margin:3px 0 13px}blockquote{margin:15px 0;border-radius:12px;padding:17px;background:linear-gradient(120deg,#17557888,#102136b5);font-size:17px}
 blockquote b{display:block;margin-bottom:6px}a{color:#79cdfb}footer{margin-top:15px}#status{padding:11px 20px;color:#afc6d9;font-size:12px;background:#0d1b29}
 @container(max-width:690px){main{display:block}aside{display:flex;max-height:none;border-bottom:1px solid #253949}aside button{min-width:185px}nav input{width:100%}.tools{margin:0}header,article,nav{padding:15px}}
 </style>
 <header><svg aria-hidden="true" width="52" height="52" viewBox="0 0 60 60" fill="none" stroke="#4da4bd"><circle cx="30" cy="30" r="26"/><circle cx="30" cy="30" r="17"/><circle cx="30" cy="30" r="8"/><path d="M30 30L30 4A26 26 0 0 1 54 20Z" fill="#28e6c333"/><path d="M30 30L54 20" stroke="#77ffdf"/><circle cx="42" cy="18" r="3" fill="#77ffdf"/><circle cx="18" cy="38" r="2" fill="#56b9ff"/></svg>
 <div><small>ASCND &nbsp; / &nbsp; RADAR</small><h2>Sales desk</h2></div>
 <div class="tools"><input type="file" hidden accept=".json" id="file"><button id="import">Load research</button><button id="reload">Refresh</button></div></header>
 <nav><input type="search" aria-label="Search current list" placeholder="Find a business"></nav>
 <main><aside aria-label="Prospects"></aside><article aria-live="polite"></article></main><p id="status" role="status"></p>`;
 const get=s=>root.querySelector(s), list=get('aside'), detail=get('article'), search=get('input[type=search]'), status=get('#status');
 function el(parent,tag,value){
   const item=document.createElement(tag);item.textContent=value||'';parent.append(item);return item;
 }
 function source(url,title){
   if(!url)return;
   const a=el(detail,'a',title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';
 }
 let data,tab=0,upload=null,sequence=0;
 function focusCard(c){
   detail.replaceChildren();
   el(detail,'small',c.due ? 'Follow up · '+c.due : c.status);
   el(detail,'h3',c.name);
   if(c.ready)el(detail,'p',c.phone);
   if(c.action){el(detail,'b','Your next action');el(detail,'p',c.action)}
   const pitch=c.ask && 'Hi, I’m with ASCND Systems. '+c.ask;
   if(pitch){
     const quote=el(detail,'blockquote');
     el(quote,'b',c.ready?'Conversation opener':'After verification');
     el(quote,'div',pitch);
   }
   el(detail,'b','Evidence · '+(c.checked||c.date?.slice(0,10)||'Check needed'));
   el(detail,'p',c.fact);source(c.url,'Check source ↗');
   if(c.signal){el(detail,'p',c.signal.text);source(c.signal.url,'Linked finding ↗')}
   if(c.why){el(detail,'p',c.why);el(detail,'b','Proposed scope · '+c.price);el(detail,'p',c.offer)}
   el(detail,'b','Next step');el(detail,'p',c.next);
   const foot=el(detail,'footer');
   if(c.ready && pitch){
     const copy=el(foot,'button','Copy opener');copy.className='primary';
     copy.onclick=async()=>{try{await navigator.clipboard.writeText(pitch);copy.textContent='Copied'}catch{copy.textContent='Select the opener above'}};
   }
   if(c.id!=null)el(foot,'button','Open opportunity').onclick=()=>{
     const record=typeof opportunities!=='undefined' && opportunities.find(o=>String(o.id)===String(c.id));
     if(record && typeof openOpportunityDetail==='function')openOpportunityDetail(record);
     else status.textContent='Find '+c.crm+' in Opportunities.';
   };
 }
 function render(){
   if(!data)return;
   const groups=[data.cards.filter(c=>c.eligible).slice(0,5),data.cards,data.radar];
   const nav=get('nav');
   nav.replaceChildren();
   ['Call agenda','New','Saved Radar'].forEach((name,i)=>{
     const b=el(nav,'button',name+' · '+groups[i].length);
     b.setAttribute('aria-pressed',String(tab===i));
     b.onclick=()=>{tab=i;search.value='';render()};
   });
   nav.append(search);
   draw();
 }
 function draw(){
   if(!data)return;
   list.replaceChildren();detail.replaceChildren();
   const rows=[data.cards.filter(c=>c.eligible).slice(0,5),data.cards,data.radar][tab];
   const matches=rows.filter(c=>(c.name+' '+(c.crm||'')).toLowerCase().includes(search.value.trim().toLowerCase()));
   matches.forEach((c,i)=>{
     const btn=el(list,'button',c.name);
     const due=c.due && (c.due<data.today?'Overdue':c.due===data.today?'Today':c.due);
     el(btn,'span',[due||c.status,c.price].filter(Boolean).join(' · '));
     btn.onclick=()=>{list.querySelector('[aria-current]')?.removeAttribute('aria-current');btn.setAttribute('aria-current','true');focusCard(c)};
     if(!i)btn.click();
   });
   if(!matches.length)el(detail,'p',search.value?'No matches in this list.':tab?'No records here.':'No calls ready. Review New for verification or future dates.');
 }
 search.oninput=draw;
 async function refresh(){
   const token=++sequence;
   status.textContent='Checking your records…';
   try{
     const opts={cache:'no-store',signal:AbortSignal.timeout(15000)};
     if(upload)Object.assign(opts,{method:'POST',headers:{'Content-Type':'application/json'},body:upload});
     const r=await fetch('/api/radar/briefs'+(upload?'/preview':''),opts);
     if(!r.ok)throw Error();
     const result=await r.json();
     if(sequence!==token)return;
     data=result;
     status.textContent=data.today+' CT · '+(upload?'Research loaded for this tab. ':data.configured?'Private research connected. ':'Load your private research file. ')+'Prices are estimates. Confirm the need before quoting.';
     render();
   }catch{
     if(sequence!==token)return;
     data=null;upload=null;list.replaceChildren();detail.replaceChildren();get('nav').replaceChildren(search);
     status.textContent='Could not load records. Check your session or research file and retry.';
   }
 }
 get('#import').onclick=()=>get('#file').click();
 get('#file').onchange=async e=>{
   const file=e.target.files[0];e.target.value='';
   if(!file)return;
   if(file.size>95000){status.textContent='Select a research JSON file under 95 KB.';return}
   try{const raw=await file.text();if(!Array.isArray(JSON.parse(raw)))throw Error();upload=raw;refresh()}
   catch{status.textContent='Select a valid research JSON list.'}
 };
 get('#reload').onclick=refresh;
 window.addEventListener('ascnd-records-changed',refresh);
 refresh();
})();
