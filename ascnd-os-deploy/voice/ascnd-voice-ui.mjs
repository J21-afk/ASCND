import {makeGate,makeWakeDetector,availabilityOnly,greetingText,normalize} from "./voice-gate.mjs";
import { Conversation } from "@elevenlabs/client";
import {prices, stages, localDate, localClock, createPayload, brief, exactMatch} from "./operations.mjs";
import { readBusiness } from "./ascnd-voice-data.mjs";
const root=document.createElement("section");
root.id="ascnd-voice";
root.innerHTML='<button type="button" id="av-launch" aria-expanded="false"><span class="av-orb"></span><span><strong>ASCND Assistant</strong><small id="av-launch-status">Starting…</small></span><span class="av-chevron">⌃</span></button><section id="av-panel" aria-label="ASCND Assistant — Conversation with JARVIS" hidden><header class="av-header"><div class="av-avatar">J</div><div class="av-identity"><strong>JARVIS</strong><span>ASCND Assistant · Your executive assistant</span><p id="av-status" role="status">Starting…</p></div><button id="av-close" type="button" aria-label="Close conversation">×</button></header><div id="av-log" role="log" aria-live="polite"><div class="av-welcome"><strong>Good to have you back, sir.</strong></div></div><div id="av-approval" hidden></div><div id="av-draft" hidden></div><footer class="av-footer"><div class="av-ready"><span class="av-status-dot"></span><span id="av-hint">Preparing wake detection</span></div><div class="av-actions"><button id="av-stop" type="button" hidden>End conversation</button><button id="av-disarm" type="button">Pause microphone</button></div><details class="av-privacy"><summary>Privacy & listening</summary><div id="av-setup" hidden><p id="av-standby-info"></p><button id="av-arm" type="button">Set up microphone</button></div><p>Selected business records and active conversation audio go to ElevenLabs. Local wake detection stays on-device; browser wake detection may use a cloud speech service. Record changes still require approval. Listening stops when you sign out or close this page.</p><button id="av-browser-arm" type="button">Use browser wake detection</button> <button id="av-start" type="button" hidden>Talk now (backup)</button></details><div class="av-brand-credit">Created by ASCND Systems · Powered by ASCND Intelligence</div></footer></section>';
document.body.append(root);
const $=id=>root.querySelector("#av-"+id);
let session=null,busy=false,generation=0,timer,live=false,idleTimer,approvalTimer,closing=false;
let standby=null,recognition=null,restartTimer,wakeTimer,standbyEpoch=0,setup=false,lastEvent=-1,lastUserEvent=-1,voiceAllowed=false;
const gate=makeGate();
const signedIn=()=>!document.body.classList.contains("os-auth-locked");
let currentStatus="Starting…",setupReason="",networkRetries=0;
const preferenceKey="ascnd-james-listening-v1";
const getPreference=()=>{try{return localStorage.getItem(preferenceKey)||"local";}catch{return "local";}};
const setPreference=v=>{try{localStorage.setItem(preferenceKey,v);}catch{}};
const status=s=>{currentStatus=s;$("status").textContent=s;$("launch-status").textContent=s==="Standby"?"Ready · Say Hey ASCND or JARVIS":s;root.dataset.status=s==="Standby"?"ready":s==="Listening"||s==="Speaking"?"active":s==="Awaiting confirmation"?"approval":"idle";$("hint").textContent=s==="Standby"?"Say “Hey ASCND” or “JARVIS”":s==="Listening"?"Listening to you":s==="Speaking"?"JARVIS is speaking":s==="Paused"?"Microphone paused":s==="Setup required"?"Open Privacy & listening":s==="Reconnecting…"?"Restoring voice standby":s;syncStandby();};
function showPanel(open){$("panel").hidden=!open;$("launch").setAttribute("aria-expanded",String(open));}
function addMessage(role,message){if(!String(message||"").trim())return;const welcome=$("log").querySelector(".av-welcome");welcome?.remove();const item=document.createElement("div");item.className="av-message av-"+role;const label=document.createElement("span");label.className="av-message-label";label.textContent=role==="user"?"You":role==="agent"?"JARVIS":"System";const bubble=document.createElement("p");bubble.textContent=String(message);item.append(label,bubble);$("log").append(item);while($("log").children.length>60)$("log").firstChild.remove();$("log").scrollTop=$("log").scrollHeight;}
function log(s){addMessage("system",s);}
function clearPending(){gate.cancel();clearTimeout(approvalTimer);$("approval").hidden=true;$("approval").replaceChildren();}
function reset(){clearPending();clearTimeout(timer);clearTimeout(idleTimer);session=null;busy=false;live=false;voiceAllowed=false;syncStandby();}
function syncStandby(){const active=!!session||busy||closing;const needsSetup=(!standby&&!setup&&!active&&currentStatus!=="Paused")||currentStatus==="Reconnecting…";$("setup").hidden=!needsSetup;$("standby-info").textContent=setupReason||"Allow microphone access once to wake JARVIS by voice.";$("arm").hidden=!!standby;$("arm").disabled=setup||active;$("browser-arm").disabled=setup||active||standby==="browser"||currentStatus==="Paused";$("start").hidden=active||setup||currentStatus==="Paused"||!signedIn();$("stop").hidden=!active;$("stop").disabled=closing;$("disarm").textContent=currentStatus==="Paused"?"Resume microphone":"Pause microphone";$("disarm").disabled=closing;}
function setupRequired(reason){setupReason=reason;disarm();status("Setup required");}
function haltRecognition(){clearTimeout(restartTimer);clearTimeout(wakeTimer);const r=recognition;recognition=null;if(r)try{r.abort();}catch{}}
function disarm(){standbyEpoch++;standby=null;setup=false;networkRetries=0;haltRecognition();syncStandby();if(!session&&!busy&&!closing)status("Offline");}
function idle(){clearTimeout(idleTimer);if(standby)idleTimer=setTimeout(()=>{if(gate.current()||actionBusy||committing||busy){idle();return;}void stop();},60000);}
async function stop({rearm=true}={}){if(closing)return;closing=true;generation++;const existing=session;reset();status(rearm&&standby?"Returning to standby…":getPreference()==="paused"?"Paused":"Offline");if(existing)try{await existing.endSession();}catch{}closing=false;syncStandby();if(rearm&&standby&&signedIn())scheduleRecognition(500);}
function scheduleRecognition(delay=600){clearTimeout(restartTimer);if(standby&&!busy&&!session&&!closing&&signedIn())restartTimer=setTimeout(startRecognition,delay);}
function startRecognition(){
 if(!standby||busy||session||closing||recognition||!signedIn())return;
 const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R){setupRequired("This browser does not support wake detection. You can still talk to JARVIS manually.");return;}
 const r=new R();if(standby==="local"){if(!("processLocally" in r)){setupRequired("Local wake detection is not supported here. Enable browser wake detection in Privacy & listening.");return;}r.processLocally=true;}
 r.lang="en-US";r.continuous=true;r.interimResults=false;r.maxAlternatives=3;recognition=r;let command=null,failed=false;const detectWake=makeWakeDetector();
 r.onstart=()=>{if(recognition===r)status("Standby");};
 r.onspeechstart=()=>{if(recognition===r&&command===null)$("hint").textContent="Speech detected · waiting for Hey ASCND or JARVIS";};
 r.onresult=e=>{if(recognition!==r||command!==null)return;networkRetries=0;setupReason="";for(let i=e.resultIndex;i<e.results.length;i++){if(!e.results[i].isFinal)continue;
 const alternatives=Array.from(e.results[i]);const w=detectWake(alternatives.map(a=>a.transcript));
 if(w){command=w.command;status("Waking…");
 // Some recognition engines never emit end after stop(). Release the mic and continue once.
 wakeTimer=setTimeout(()=>{if(recognition===r){haltRecognition();void startConversation(true,command);}},1500);
 try{r.stop();}catch{haltRecognition();void startConversation(true,command);}break;}
 $("hint").textContent="Standing by";}};
 r.onerror=e=>{if(recognition!==r)return;if(["no-speech","aborted"].includes(e.error))return;failed=true;
 if(e.error==="network"&&standby&&command===null){
  haltRecognition();networkRetries++;setupReason="The speech recognition service is temporarily unavailable. Retrying automatically. Manual backup remains available.";
  status("Reconnecting…");scheduleRecognition(Math.min(30000,2000*2**Math.min(networkRetries-1,4)));return;
 }
 if(command!==null){haltRecognition();void startConversation(true,command);return;}
 setupRequired("Microphone access or speech recognition needs attention ("+e.error+"). Review microphone settings.");};
 r.onend=()=>{if(recognition!==r)return;clearTimeout(wakeTimer);recognition=null;if(failed||!standby)return;if(command!==null){void startConversation(true,command);}else scheduleRecognition(750);};
 try{r.start();}catch(e){setupRequired("Could not start wake detection. Check microphone permissions and enable it once.");}
}
async function arm(mode,{interactive=false}={}){
 if(standby||setup||busy||session||!signedIn()||getPreference()==="paused"&&!interactive)return;
 const R=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!R){setupRequired("Wake detection is not supported in this browser. Talk now is still available.");return;}
 if(mode==="browser"&&getPreference()!=="browser"){
  if(!interactive||!confirm("Use browser wake detection? Your browser may send ambient speech to its recognition service before you say ASCND. This choice is remembered on this device. ElevenLabs connects only after wake."))return;
  setPreference("browser");
 }
 if(interactive&&mode==="local")setPreference("local");
 const epoch=++standbyEpoch;setup=true;status("Preparing standby…");
 try{
 if(mode==="local"){
  if(!("processLocally" in new R())||typeof R.available!=="function")throw Error("Local wake detection is unavailable in this browser. Choose browser wake detection in Privacy & listening.");
  const options={langs:["en-US"],processLocally:true};let availability=await R.available(options);
  if(availability==="downloadable"||availability==="downloading"){
   if(!interactive)throw Error("One-time setup: install the on-device English speech pack.");
   if(typeof R.install!=="function"||!await R.install(options))throw Error("Local English speech pack could not be installed. Browser wake detection is available in Privacy & listening.");
   availability=await R.available(options);
  }
  if(availability!=="available")throw Error("Local recognition is unavailable. You can enable browser wake detection instead.");
 }
 if(epoch!==standbyEpoch||!signedIn())return;standby=mode;setupReason="";networkRetries=0;
 }catch(e){if(epoch===standbyEpoch){setupReason=e.message;status("Setup required");}}
 finally{if(epoch===standbyEpoch){setup=false;syncStandby();if(standby){status("Starting standby…");scheduleRecognition(0);}}}
}
function autoArm(){if(!signedIn()||standby||setup||busy||session)return;if(getPreference()==="paused"){status("Paused");return;}void arm(getPreference()==="browser"?"browser":"local");}
$("arm").onclick=()=>{const R=window.SpeechRecognition||window.webkitSpeechRecognition;const mode=getPreference()==="browser"||!R||!("processLocally" in new R())||typeof R.available!=="function"||/local recognition is unavailable/i.test(setupReason)?"browser":"local";void arm(mode,{interactive:true});};
$("browser-arm").onclick=()=>{if(standby==="browser")return;if(getPreference()!=="browser"&&!confirm("Use browser wake detection? Your browser may send ambient speech to its recognition service before you say ASCND. This choice is remembered on this device. ElevenLabs connects only after wake."))return;setPreference("browser");if(standby)disarm();void arm("browser",{interactive:true});};
$("disarm").onclick=()=>{if(getPreference()==="paused"){let prev="local";try{prev=localStorage.getItem(preferenceKey+"-previous")||"local";}catch{}setPreference(prev);autoArm();return;}try{localStorage.setItem(preferenceKey+"-previous",getPreference());}catch{}setPreference("paused");disarm();void stop({rearm:false});status("Paused");};
$("launch").onclick=()=>showPanel($("panel").hidden);
$("close").onclick=()=>showPanel(false);
$("stop").onclick=()=>void stop();
$("start").onclick=()=>void startConversation(false,"");
async function startConversation(fromWake,command){
 if(busy||session||closing||!signedIn())return;
 if(getPreference()==="paused")return;
 haltRecognition();showPanel(true);
 let greetingOnly=fromWake&&availabilityOnly(command);
 const id=++generation;busy=true;live=true;voiceAllowed=true;lastEvent=-1;lastUserEvent=-1;status("Connecting…");
 try {
 const res=await fetch("/api/voice/session",{method:"POST"});const json=await res.json();if(!res.ok)throw Error(json.error||"Session unavailable.");
 if(id!==generation)return;
 const s=await Conversation.startSession({signedUrl:json.signedUrl,connectionType:"websocket",
 clientTools:{get_business_data:async args=>{
 if(id!==generation||!signedIn())return JSON.stringify({error:"Session ended."});
 if(!live)return JSON.stringify({error:"Live data sharing disabled. Ask the owner to enable it before starting another session."});
 if(greetingOnly)return JSON.stringify({skipped:true,reason:"The owner only greeted you or checked availability. Reply with one brief acknowledgment. Do not mention time, business figures, or offer a briefing."});
 const clock=localClock(), area=String(args?.area||"briefing").trim().toLowerCase();
 if(area==="clock")return JSON.stringify({clock});
 const fail=reason=>{log("Business lookup ("+area+"): "+reason);return JSON.stringify({error:reason,area,clock});};
 try{
 let result;
 if(area==="briefing")result=await getBrief();
 else if(area==="reminders"){const records=(await api("/api/voice/reminders")).slice(0,25).map(r=>({business:r.business,date:r.date,note:r.note}));result={area,records};}
 else result=await readBusiness(window.fetch.bind(window),{...args,area});
 if(result.error)return fail(result.error);
 return JSON.stringify({...result,clock});
 }catch(e){return fail(e.status?"OS data request returned HTTP "+e.status+".":"OS data request did not complete.");}
 },business_action:async args=>JSON.stringify(await handleAction(args,id))},
 onConnect:()=>{if(id===generation){status("Listening");idle();}},
 onDisconnect:()=>{if(id===generation){generation++;reset();status("Disconnected");scheduleRecognition(1000);}},
 onModeChange:({mode})=>{if(id!==generation)return;if(mode==="speaking"){gate.speaking();clearTimeout(idleTimer);}else{gate.listening();idle();}status(committing?"Executing":gate.current()?"Awaiting confirmation":mode==="speaking"?"Speaking":"Listening");},
 onMessage:msg=>{
 if(id!==generation)return;const {message,source,event_id}=msg;addMessage(source==="user"?"user":"agent",message);if(!Number.isFinite(event_id))return;
 lastEvent=Math.max(lastEvent,event_id);
 if(source==="user"){greetingOnly=availabilityOnly(message);if(greetingOnly)sendGreetingContext(session,message);else sendClock(session);lastUserEvent=Math.max(lastUserEvent,event_id);const n=normalize(message);
 if(["jarvis go on standby","hey jarvis go on standby","jarvis go to sleep","hey jarvis go to sleep","james go on standby","go on standby","hey ascnd go on standby","ascnd go on standby","ascend go on standby","james go to sleep","go to sleep"].includes(n)){clearPending();void stop();return;}
 if(["cancel","cancel that","cancel that action","jarvis cancel that action","james cancel that action","never mind","nevermind"].includes(n)){clearPending();return;}
 if(gate.current()){if(gate.transcript(message,event_id,id)){status("Confirmation received");}else if(!gate.current()){clearPending();status("Listening");}}
 idle();
 }else if(source==="ai")gate.readback(message,event_id,id);
 },
 onError:()=>{if(id===generation){log("Voice connection error.");void stop();}}
 });
 if(id!==generation){await s.endSession();return;}session=s;busy=false;syncStandby();timer=setTimeout(()=>void stop(),10*60*1000);idle();
 if(greetingOnly)sendGreetingContext(s,command);else sendClock(s);
 if(command){s.sendUserMessage(command);addMessage("user",command);}
 }catch(e){if(id===generation){reset();status("Offline");log(e.message||"Connection failed.");scheduleRecognition(1500);}}
}
window.addEventListener("pagehide",()=>{disarm();void stop({rearm:false});});
document.addEventListener("click",e=>{if(e.target.closest(".ascnd-signout")){disarm();void stop({rearm:false});}},true);
function sendGreetingContext(s,message){try{
 const intent=greetingText(message);
 const examples=/there|available|online|hear me/.test(intent)?"For you, sir, always. / I'm here, sir.":/^good (?:morning|afternoon|evening)$/.test(intent)?"Return the matching greeting, using Mr. Laguna or sir.":/^(?:thanks|thank you)$/.test(intent)?"Of course, sir.":/^(?:what s up|what is up|how are you|how s it going|how is it going|how are things|what s happening|what is happening)$/.test(intent)?"Ready when you are, sir. / All set, sir.": "Yes, sir? / At your service, sir. / Ready, sir.";
 s?.sendContextualUpdate("Your personal name is JARVIS. The owner is only checking availability or greeting you. Give one short context-appropriate acknowledgment. Examples: "+examples+" Do not volunteer time, operational data, or follow-up offers. Wait for a genuine question or command.");
 }catch{}}

function sendClock(s){try{s?.sendContextualUpdate("Trusted current date and time for ASCND’s Central-time business workspace from the owner's device: "+JSON.stringify(localClock())+". Use this for time/date questions, never guess. Current business facts still require get_business_data.");}catch{}}
async function api(url,body){
 const opts=body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)};
 const res=await window.fetch(url,opts);if(!res.ok){const data=await res.json().catch(()=>({}));throw Object.assign(Error(data.error||data.message||"Request failed."),{status:res.status});}return await res.json();
}
async function getBrief(){const rows=await api("/api/opportunities");try{return brief(rows,await api("/api/voice/reminders"));}catch{return {...brief(rows,[]),dueReminders:null,due:[],reminderStatus:"Follow-up storage unavailable."};}}
function stageLabel(s){return String(s||"Unknown").toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());}
function money(n){return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(n);}
let wasSignedIn=signedIn(),signingOut=false;
document.addEventListener("click",e=>{if(e.target.closest(".ascnd-signout"))signingOut=true;},true);
new MutationObserver(()=>{const now=signedIn();if(now===wasSignedIn)return;wasSignedIn=now;if(!now){disarm();void stop({rearm:false});$("log").replaceChildren();}else if(!signingOut)autoArm();}).observe(document.body,{attributes:true,attributeFilter:["class"]});
if(wasSignedIn)autoArm();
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
 if(id===generation){log("Approved operation completed: "+action);status("Listening");}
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
 showPanel(true);displayPending(details,id,voice);
 return {pending:true,...details,detail:voice?"Say the summary verbatim, optionally preceded by “Certainly, sir.” End with “Shall I proceed?” Wait for a separate explicit reply such as “Yes, proceed” or “Go ahead”, then call business_action with action confirm. Never claim success before the tool result.":"Read the exact summary and ask the owner to click Approve action. No change yet."};
 }catch(e){return {error:e.message||"Operation unavailable. Check OS before retrying."};}finally{actionBusy=false;}
}
