import {makeGate,wakeCommand,normalize} from "./voice-gate.mjs";
import { Conversation } from "@elevenlabs/client";
import {prices, stages, localDate, createPayload, brief, exactMatch} from "./operations.mjs";
import { readBusiness } from "./ascnd-voice-data.mjs";
const root=document.createElement("section");
root.id="ascnd-voice";
root.innerHTML='<button type="button" id="av-launch">◉ ASCND VOICE</button><div id="av-panel" hidden><strong>ASCND / JAMES</strong><p id="av-status" role="status">Offline</p><p>Wake with Hey ASCND. Active audio and selected records go to ElevenLabs (usage charges may apply). Standby microphone mode is optional. Changes require a specific spoken or on-screen confirmation.</p><label><input id="av-real" type="checkbox"> Allow selected live business records and approved actions</label><label><input id="av-voice-approval" type="checkbox"> Allow spoken confirmation of routine changes</label><div id="av-standby-controls"><button id="av-arm" type="button">Enable standby (local)</button> <button id="av-browser-arm" type="button">Browser standby (may use cloud recognition)</button> <button id="av-disarm" type="button" disabled>Disable standby</button></div><p id="av-standby-info"></p><p id="av-brief"></p><button id="av-check" type="button">Check business briefing</button><div id="av-reminders"></div><div id="av-approval" hidden></div><div id="av-draft" hidden></div><div id="av-log" role="log" aria-live="polite"></div><button id="av-start">Activate James</button> <button id="av-stop" disabled>End session</button></div>';
document.body.append(root);
const $=id=>root.querySelector("#av-"+id);
let session=null,busy=false,generation=0,timer,live=false,monitoring=null,idleTimer,approvalTimer,closing=false;
let standby=null,recognition=null,restartTimer,standbyEpoch=0,setup=false,lastEvent=-1,lastUserEvent=-1,voiceAllowed=false;
const gate=makeGate();
const signedIn=()=>!document.body.classList.contains("os-auth-locked");
const status=s=>{$("status").textContent=s;$("launch").textContent="◉ ASCND VOICE · "+s;};
function log(s){const p=document.createElement("p");p.textContent=s;$("log").append(p);while($("log").children.length>30)$("log").firstChild.remove();$("log").scrollTop=$("log").scrollHeight;}
function clearPending(){gate.cancel();clearTimeout(approvalTimer);$("approval").hidden=true;$("approval").replaceChildren();}
function reset(){clearPending();clearTimeout(timer);clearTimeout(idleTimer);session=null;busy=false;$("start").disabled=false;$("stop").disabled=true;$("real").disabled=false;$("voice-approval").disabled=false;}
function syncStandby(){$("arm").disabled=!!standby||setup;$("browser-arm").disabled=!!standby||setup;$("disarm").disabled=!standby&&!setup;$("standby-info").textContent=standby==="local"?"Local wake phrase enabled; microphone stays available while this page is open.":standby==="browser"?"Browser recognition enabled; standby audio may be sent to the browser provider.":"";}
function haltRecognition(){clearTimeout(restartTimer);const r=recognition;recognition=null;if(r)try{r.abort();}catch{}}
function disarm(){standbyEpoch++;standby=null;setup=false;haltRecognition();syncStandby();if(!session&&!busy&&!closing)status("Offline");}
function idle(){clearTimeout(idleTimer);if(standby)idleTimer=setTimeout(()=>{if(gate.current()||actionBusy||committing||busy){idle();return;}void stop();},60000);}
async function stop({rearm=true}={}){if(closing)return;closing=true;generation++;const existing=session;reset();status("Offline");if(existing)try{await existing.endSession();}catch{}closing=false;if(rearm&&standby&&signedIn())scheduleRecognition(500);}
function scheduleRecognition(delay=600){clearTimeout(restartTimer);if(standby&&!busy&&!session&&!closing&&signedIn())restartTimer=setTimeout(startRecognition,delay);}
function startRecognition(){
 if(!standby||busy||session||closing||recognition||!signedIn())return;
 const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R){disarm();log("Wake phrase unsupported in this browser.");return;}
 const r=new R();if(standby==="local"){if(!("processLocally" in r)){disarm();log("On-device recognition unavailable.");return;}r.processLocally=true;}
 r.lang="en-US";r.continuous=true;r.interimResults=false;recognition=r;let command=null,failed=false;
 r.onstart=()=>{if(recognition===r)status("Standby");};
 r.onresult=e=>{if(recognition!==r||command!==null)return;for(let i=e.resultIndex;i<e.results.length;i++){if(!e.results[i].isFinal)continue;const w=wakeCommand(e.results[i][0].transcript);if(w){command=w.command;status("Waking…");try{r.stop();}catch{recognition=null;void startConversation(true,command);}break;}}};
 r.onerror=e=>{if(recognition!==r)return;if(["no-speech","aborted"].includes(e.error))return;failed=true;log("Standby recognition stopped: "+e.error);disarm();};
 r.onend=()=>{if(recognition!==r)return;recognition=null;if(failed||!standby)return;if(command!==null){void startConversation(true,command);}else scheduleRecognition(750);};
 try{r.start();}catch(e){disarm();log("Could not start standby: "+e.message);}
}
async function arm(mode){
 if(standby||setup||!signedIn())return;
 const R=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!R){log("Wake detection is not supported by this browser. Activate James still works.");return;}
 if(!confirm(mode==="local"?"Enable on-device microphone standby? ElevenLabs connects only after a wake phrase.":"Enable browser microphone standby? Audio may be transmitted to your browser's speech service, including before the wake phrase. ElevenLabs connects only after wake."))return;
 const epoch=++standbyEpoch;setup=true;syncStandby();
 try{
 if(mode==="local"){
  if(!("processLocally" in new R())||typeof R.available!=="function")throw Error("Local speech recognition unavailable here. Try a supported Chrome version or explicitly enable browser standby.");
  const options={langs:["en-US"],processLocally:true};let availability=await R.available(options);
  if(availability==="downloadable"||availability==="downloading"){if(typeof R.install!=="function")throw Error("Local English language pack cannot be installed.");if(!await R.install(options))throw Error("Language pack installation failed.");availability=await R.available(options);}
  if(availability!=="available")throw Error("Local English recognition unavailable.");
 }
 if(epoch!==standbyEpoch||!signedIn())return;standby=mode;
 }catch(e){if(epoch===standbyEpoch)log(e.message);}
 finally{if(epoch===standbyEpoch){setup=false;syncStandby();if(standby){status("Starting standby…");scheduleRecognition(0);}}}
}
$("arm").onclick=()=>void arm("local");$("browser-arm").onclick=()=>void arm("browser");$("disarm").onclick=()=>{disarm();void stop({rearm:false});};
$("launch").onclick=()=>{$("panel").hidden=!$("panel").hidden;if(!$("panel").hidden)void refreshBrief();};
$("stop").onclick=()=>void stop();
$("start").onclick=()=>void startConversation(false,"");
async function startConversation(fromWake,command){
 if(busy||session||closing||!signedIn())return;
 if(!fromWake&&!confirm("Start an ElevenLabs voice session? Microphone audio will be sent to ElevenLabs. Usage limits or charges apply."))return;
 haltRecognition();$("panel").hidden=false;
 const id=++generation;busy=true;live=$("real").checked;voiceAllowed=$("voice-approval").checked;lastEvent=-1;lastUserEvent=-1;$("real").disabled=true;$("voice-approval").disabled=true;$("start").disabled=true;$("stop").disabled=false;$("log").replaceChildren();status("Connecting…");
 try {
 const res=await fetch("/api/voice/session",{method:"POST"});const json=await res.json();if(!res.ok)throw Error(json.error||"Session unavailable.");
 if(id!==generation)return;
 const s=await Conversation.startSession({signedUrl:json.signedUrl,connectionType:"websocket",
 clientTools:{get_business_data:async args=>{
 if(id!==generation||!signedIn())return JSON.stringify({error:"Session ended."});
 if(!live)return JSON.stringify({error:"Live data sharing disabled. Ask the owner to enable it before starting another session."});
 try{return JSON.stringify(args.area==="briefing"?await getBrief():args.area==="reminders"?(await api("/api/voice/reminders")).slice(0,25).map(r=>({business:r.business,date:r.date,note:r.note})):await readBusiness(window.fetch.bind(window),args));}catch{return JSON.stringify({error:"OS request failed."});}
 },business_action:async args=>JSON.stringify(await handleAction(args,id))},
 onConnect:()=>{if(id===generation){status("Listening");idle();}},
 onDisconnect:()=>{if(id===generation){generation++;reset();status("Disconnected");scheduleRecognition(1000);}},
 onModeChange:({mode})=>{if(id!==generation)return;if(mode==="speaking"){gate.speaking();clearTimeout(idleTimer);}else{gate.listening();idle();}status(committing?"Executing":gate.current()?"Awaiting confirmation":mode==="speaking"?"Speaking":"Listening");},
 onMessage:msg=>{
 if(id!==generation)return;const {message,source,event_id}=msg;log((source==="user"?"You: ":"James: ")+message);if(!Number.isFinite(event_id))return;
 lastEvent=Math.max(lastEvent,event_id);
 if(source==="user"){lastUserEvent=Math.max(lastUserEvent,event_id);const n=normalize(message);
 if(["james go on standby","go on standby","hey ascnd go on standby","james go to sleep","go to sleep"].includes(n)){clearPending();void stop();return;}
 if(["cancel","cancel that","cancel that action","james cancel that action","never mind","nevermind"].includes(n)){clearPending();return;}
 if(gate.current()){if(gate.transcript(message,event_id,id)){status("Confirmation received");}else if(!gate.current()){clearPending();status("Listening");}}
 idle();
 }else if(source==="ai")gate.readback(message,event_id,id);
 },
 onError:()=>{if(id===generation){log("Voice connection error.");void stop();}}
 });
 if(id!==generation){await s.endSession();return;}session=s;busy=false;timer=setTimeout(()=>void stop(),10*60*1000);idle();
 if(command){s.sendUserMessage(command);log("You (wake command): "+command);}
 }catch(e){if(id===generation){reset();status("Offline");log(e.message||"Connection failed.");scheduleRecognition(1500);}}
}
window.addEventListener("pagehide",()=>{clearInterval(monitoring);disarm();void stop({rearm:false});});
document.addEventListener("click",e=>{if(e.target.closest(".ascnd-signout")){clearInterval(monitoring);disarm();void stop({rearm:false});}},true);
async function api(url,body){
 const opts=body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)};
 const res=await window.fetch(url,opts),data=await res.json();if(!res.ok)throw Error(data.error||data.message||"Request failed.");return data;
}
async function getBrief(){const rows=await api("/api/opportunities");try{return brief(rows,await api("/api/voice/reminders"));}catch{return {...brief(rows,[]),dueReminders:null,due:[],reminderStatus:"Follow-up storage unavailable."};}}
function stageLabel(s){return String(s||"Unknown").toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());}
function money(n){return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(n);}
async function refreshBrief(){
 if(document.body.classList.contains("os-auth-locked"))return;
 try{
 const [rows,reminders]=await Promise.all([api("/api/opportunities"),api("/api/voice/reminders")]);const b=brief(rows,reminders);
 $("brief").textContent=b.active+" active · "+b.followUps+" follow-ups · "+b.proposals+" proposals · "+money(b.openPipelineValue)+" open pipeline · "+b.dueReminders+" due reminders";
 const list=$("reminders");list.replaceChildren();
 for(const r of reminders.slice().sort((a,b)=>a.date.localeCompare(b.date)).slice(0,20)){
 const line=document.createElement("div"),text=document.createElement("span"),button=document.createElement("button");text.textContent=r.date+" · "+r.business+" · "+r.note+(r.date<=localDate()?" (due)":"");button.textContent="Done";button.type="button";
 button.onclick=async()=>{if(!confirm("Clear the follow-up date? The next-action note is retained."))return;try{await api("/api/voice/operation",{action:"complete_reminder",reminderId:r.id});await refreshBrief();}catch(e){log(e.message);}};
 line.append(text,button);list.append(line);
 }
 }catch(e){$("brief").textContent="Briefing unavailable: "+e.message;}
}
$("check").onclick=refreshBrief;
new MutationObserver(()=>{if(!signedIn()){disarm();void stop({rearm:false});}}).observe(document.body,{attributes:true,attributeFilter:["class"]});
monitoring=setInterval(()=>{if(!$("panel").hidden&&!document.body.classList.contains("os-auth-locked"))void refreshBrief();},60000);
function displayPending(details,id,voice){
 const panel=$("approval");panel.hidden=false;panel.replaceChildren();
 const text=document.createElement("pre"),yes=document.createElement("button"),no=document.createElement("button");
 text.textContent=details.summary+(voice?"\nAwaiting your approval. Say “Yes, proceed” or “Go ahead.”":"\nOn-screen approval required.");yes.textContent="Approve action";no.textContent="Reject";yes.type=no.type="button";panel.append(text,yes,no);
 yes.onclick=async()=>{const result=await commit(id,"click");log(result.success?result.detail:result.error||result.detail);try{session?.sendContextualUpdate("Owner approval result: "+JSON.stringify(result));}catch{}};
 no.onclick=()=>{clearPending();status("Listening");log("Action rejected.");};
 clearTimeout(approvalTimer);approvalTimer=setTimeout(()=>{clearPending();log("Approval expired. No changes made.");if(session)status("Listening");},details.expiresInSeconds*1000);status("Awaiting confirmation");
}
async function commit(id,method){
 if(id!==generation||!signedIn()||!live)return {error:"Session ended."};
 if(committing)return {error:"An operation is already executing."};
 const prepared=gate.take(id,method);if(!prepared)return {error:"No valid pending approval. Nothing changed."};
 clearPending();committing=true;status("Executing");
 const {action,url,body}=prepared;
 try{
 const result=await api(url,body);
 if(action==="create"||action==="stage"||action==="note"||action==="reminder"){for(const fn of ["loadOpportunities","loadCompanies","loadContacts"])if(typeof window[fn]==="function")try{await window[fn]();}catch{}}
 void refreshBrief();if(id===generation){log("Approved operation completed: "+action);status("Listening");}
 return {success:true,detail:action==="reminder"?"Follow-up saved in ASCND OS.":"OS operation completed.",opportunity:result.opportunity?{business:result.opportunity.business_name,stage:result.opportunity.stage}:undefined};
 }catch(e){return {error:e.message||"Operation unavailable. Check OS before retrying."};}finally{committing=false;}
}
let actionBusy=false,committing=false;
async function handleAction(args,id){
 if(id!==generation||document.body.classList.contains("os-auth-locked")||!live)return {error:"Enable live records for this session first."};
 if(actionBusy||committing)return {error:"Another action is in progress."};actionBusy=true;
 try{
 const action=String(args.action||"");
 if(action==="cancel"){clearPending();return {success:true,detail:"Pending action cancelled."};}
 if(action==="confirm")return await commit(id,"voice");
 if(gate.current())clearPending();
 const originalEvent=lastUserEvent;
 if(action==="draft"){
 const draft=String(args.draft||"").trim().slice(0,2000);if(!draft)throw Error("No draft supplied.");
 const panel=$("draft"),pre=document.createElement("pre"),copy=document.createElement("button");panel.hidden=false;pre.textContent=draft;copy.textContent="Copy draft";copy.onclick=async()=>{try{await navigator.clipboard.writeText(draft);copy.textContent="Copied";}catch{log("Copy failed; select the draft manually.");}};panel.replaceChildren(pre,copy);return {success:true,detail:"Draft displayed for review; nothing sent."};
 }
 let body,url="/api/voice/operation",summary;
 const rows=await api("/api/opportunities");
 if(action==="create"){
 body=createPayload(args);
 if(rows.some(r=>String(r.business_name).trim().toLowerCase()===body.business_name.toLowerCase()&&!["WON","LOST","CLOSED"].includes(r.stage)))throw Error("An active opportunity already exists. Review it before creating another.");
 url="/api/opportunities";summary="I can create an opportunity for "+body.business_name+" with "+body.solutions.replaceAll("start-brand","ASCND Start").replaceAll("connect-digital","ASCND Connect").replaceAll("intelligence","ASCND Intelligence").replaceAll("coordinate","ASCND Coordinate").replaceAll("ai-receptionist","AI Receptionist")+", valued at "+body.value+" dollars."+(body.notes?" I will include this note: "+body.notes+".":"");
 }else{
 const row=exactMatch(rows,args.business);body={action,id:String(row.id)};
 if(action==="stage"){body.stage=String(args.stage||"").toUpperCase();if(!stages.includes(body.stage))throw Error("Unsupported stage.");body.expectedStage=row.stage;summary="I can move "+row.business_name+" from "+stageLabel(row.stage)+" to "+stageLabel(body.stage)+".";}
 else if(action==="note"){body.note=String(args.note||"").trim().slice(0,1000);if(!body.note)throw Error("Provide note.");body.expectedNotes=row.notes??null;summary="I can add the following note to "+row.business_name+": "+body.note+".";}
 else if(action==="reminder"){body.date=String(args.date||"");body.note=String(args.note||"Follow up").slice(0,500);if(!/^\d{4}-\d{2}-\d{2}$/.test(body.date)||body.date<localDate())throw Error("Provide today's or a future date in YYYY-MM-DD format.");if(!row.workflow||["WON","LOST","CLOSED"].includes(row.stage))throw Error("This opportunity has no available active workflow.");body.expectedWorkflow=row.workflow;summary="I can "+(row.workflow.follow_up_date?"replace the "+row.workflow.follow_up_date+" follow-up for ":"set a follow-up for ")+row.business_name+" on "+body.date+", with the next action: "+body.note+"."+(row.workflow.next_action?" This replaces the existing next action: "+row.workflow.next_action+".":"");}
 else throw Error("Unsupported action.");
 }
 if(id!==generation||lastUserEvent!==originalEvent)return {error:"Request changed while preparing. Ask again; nothing changed."};
 let voice=voiceAllowed&&!(action==="stage"&&["WON","LOST","CLOSED"].includes(body.stage));
 const details=gate.prepare({action,url,body},summary,id,voice,lastEvent);voice=!!details.confirmation;
 displayPending(details,id,voice);
 return {pending:true,...details,detail:voice?"Say the summary verbatim, optionally preceded by “Certainly, Julian.” End with “Shall I proceed?” Wait for a separate explicit reply such as “Yes, proceed” or “Go ahead”, then call business_action with action confirm. Never claim success before the tool result.":"Read the exact summary and ask the owner to click Approve action. No change yet."};
 }catch(e){return {error:e.message||"Operation unavailable. Check OS before retrying."};}finally{actionBusy=false;}
}
