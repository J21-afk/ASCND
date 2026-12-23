(() => {
 const one=s=>document.querySelector(s),header=one('#welcomePanel'),intro=one('#welcomeTools');
 const add=(parent,tag,id)=>{const el=document.createElement(tag);el.id=id;parent.append(el);return el};
 const sky=add(document.body,'canvas','sea');
 const layers=[sky].map(c=>{c.setAttribute('aria-hidden','true');return {c,ctx:c.getContext('2d')}});
 const jump=add(intro,'button','seaJump');
 jump.textContent='Sales Desk   ↗';
 jump.onclick=()=>{
   const sales=one('#sales-agenda');
   if(!sales)return;
   one('[data-view=salesDesk]').click();
   requestAnimationFrame(()=>{sales.scrollIntoView({block:'start'});sales.shadowRoot?.querySelector('nav button')?.focus({preventScroll:true})});
 };
 const clock=add(intro,'time','seaTime');
 const format=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
 const hourCT=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',hour:'2-digit',hourCycle:'h23'});
 function tick(){
   const now=new Date();
   clock.textContent=format.format(now);
   const h=Number(hourCT.format(now));
   one('#greeting').textContent='Good '+(h<12?'morning':h<18?'afternoon':'evening')+', Mr. Laguna';
 }
 document.addEventListener('load',e=>{if(e.target.tagName==='SCRIPT' && e.target.src.endsWith('/app.js'))tick()},true);
 document.addEventListener('visibilitychange',tick);
 one('#heyAscnd').onclick=()=>{
   const launch=one('#av-launch'),notice=one('#voiceNotice');
   if(!launch){notice.textContent='JARVIS is unavailable. Please try again once voice is ready.';return}
   notice.textContent='';
   if(launch.getAttribute('aria-expanded')!=='true')launch.click();
   one('#av-close')?.focus({preventScroll:true});
 };
 tick();setInterval(tick,15000);
 const quotes=[...header.querySelectorAll('p')];
 const avatar=one('#welcomePanel .avatar-button');
 if(avatar && quotes.length){
   avatar.setAttribute('aria-expanded','true');avatar.title='Personal motto';avatar.setAttribute('aria-label','Toggle personal motto');
   avatar.onclick=()=>{const open=avatar.getAttribute('aria-expanded')!=='true';avatar.setAttribute('aria-expanded',String(open));quotes.forEach(q=>q.style.display=open?'block':'none')};
 }
 const paths={
 salesDesk:'M3 7h18v13H3z M8 7V4h8v3 M3 12h18 M10 12v2h4v-2',
 overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 inbox:'M3 5h18v14H3z M3 6l9 7 9-7',radar:'M21 12a9 9 0 1 1-9-9 M17 12a5 5 0 1 1-5-5 M12 12l9-9',
 opportunities:'M3 18l7-7 4 4 7-10 M14 5h7v7',assessments:'M6 4h12v17H6z M9 9h6 M9 13h6 M9 17h3',
 companies:'M4 21V3h11v18 M15 9h5v12H2 M8 8h3 M8 12h3 M8 16h3',
 contacts:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0',
 'business-pipeline':'M4 20V9 M10 20V4 M16 20V13 M22 20H2'};
 document.querySelectorAll('.nav-item').forEach(btn=>{
   const path=paths[btn.dataset.view];
   if(path)btn.querySelector('span').innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.7"><path d="'+path+'"/></svg>';
 });
 document.querySelectorAll('#overview .metric').forEach(card=>{
   const key=card.querySelector('strong')?.id;
   if(!key)return;
   const target=key==='overviewFollowUps'?'inbox':'opportunities';
   card.tabIndex=0;card.setAttribute('role','button');
   card.onclick=()=>one('.nav-item[data-view="'+target+'"]').click();
   card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();card.click()}};
 });
 document.addEventListener('keydown',e=>{
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.body.classList.contains('os-auth-locked')){
     e.preventDefault();one('#globalSearchToggle').click();
   }
 });
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let raf=0,last=0;
 const active=()=>!reduced.matches&&!document.hidden;
 function draw(t){
   layers.forEach(({ctx,w,h})=>{
     if(!ctx||!w||!h)return;
     ctx.clearRect(0,0,w,h);
     const start=0,band=w-start;
     const grad=ctx.createLinearGradient(start,0,w,0);
     grad.addColorStop(0,'#257acf00');grad.addColorStop(.38,'#349ad776');
     grad.addColorStop(.74,'#82ffeb');grad.addColorStop(1,'#39b5ff99');
     ctx.strokeStyle=grad;
     const count=38;
     for(let i=0;i<count;i++){
       const v=i/count;
       ctx.beginPath();
       for(let j=0;j<=110;j++){
         const u=j/110;
         const z=.60+.42*(v-.5)+.19*Math.sin(u*6+v*3+t)-.52*Math.exp(-Math.pow((u-.68-v*.13)/.17,2))*(.98-v*.35)+.085*Math.sin(u*9-v*6+t*.7);
         ctx.lineTo(start+u*band,h*(.24+.76*z));
       }
       ctx.globalAlpha=.32+.47*Math.pow(Math.cos(v*5+t*.3),2);ctx.lineWidth=i%9===0?1.35:.7;ctx.stroke();
     }
   });
 }
 function frame(ms){if(!active())return;if(ms-last>=40){draw(ms*.00022);last=ms}raf=requestAnimationFrame(frame)}
 function resize(){for(const l of layers){const d=Math.min(1.5,devicePixelRatio||1);l.w=l.c.clientWidth;l.h=l.c.clientHeight;l.c.width=l.w*d;l.c.height=l.h*d;l.ctx?.setTransform(d,0,0,d,0,0)}draw(last*.00022)}
 function sync(){
   cancelAnimationFrame(raf);
   if(active())raf=requestAnimationFrame(frame);
 }
 document.addEventListener('visibilitychange',sync);reduced.addEventListener('change',sync);
 window.addEventListener('resize',resize);new ResizeObserver(resize).observe(header);
 resize();sync();
})();
