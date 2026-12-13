const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{pathToFileURL}=require("node:url"),{JSDOM}=require("jsdom");
test("clean chat starts local standby only after login; wakes, reads records, pauses and returns to standby",async()=>{
 const dom=new JSDOM("<body class='os-auth-locked'></body>",{url:"https://os.example"}),w=dom.window;
 const originals=Object.fromEntries(["document","window","fetch","confirm","MutationObserver","localStorage","setTimeout","clearTimeout","testConversation"].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const timers=new Map();let seq=0,recognizer,sdk,sent="",closed=0,confirmCount=0,requests=[],contexts=[],failData=false;
 const ready=()=>new Promise(r=>setImmediate(r));
 const runShort=()=>{const e=[...timers].find(([_,v])=>v.delay<2000);if(e){timers.delete(e[0]);e[1].fn();}};
 class Recognition{constructor(){this.processLocally=false;recognizer=this;}static async available(){return "available";}start(){this.onstart?.();}stop(){this.onend?.();}abort(){this.onend?.();}}
 const fetcher=async(url,opts)=>{requests.push(url);let result;if(url==="/api/voice/session")result={signedUrl:"fake"};else if(url==="/api/opportunities"&&failData)return {ok:false,status:503,json:async()=>({error:"Unavailable"})};else if(url==="/api/opportunities")result=[{id:"1",business_name:"Test Plumbing",stage:"NEW",solutions:"connect-digital",value:799,workflow:{next_action:"",follow_up_date:null,priority:"normal"}}];else if(url==="/api/voice/reminders")result=[];else throw Error("Unexpected request "+url);return {ok:true,json:async()=>result};};
 try{
 const globals={document:w.document,window:w,fetch:fetcher,confirm:()=>{confirmCount++;return true;},MutationObserver:w.MutationObserver,localStorage:w.localStorage,setTimeout:(fn,delay)=>{timers.set(++seq,{fn,delay});return seq;},clearTimeout:id=>timers.delete(id),testConversation:{async startSession(opts){sdk=opts;opts.onConnect();return {sendUserMessage(s){sent=s;},sendContextualUpdate(s){contexts.push(s);},async endSession(){closed++;}};}}};
 for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,writable:true,configurable:true});
 w.fetch=fetcher;w.SpeechRecognition=Recognition;
 const source=fs.readFileSync(path.join(__dirname,"../voice/ascnd-voice-ui.mjs"),"utf8").replace('import { Conversation } from "@elevenlabs/client";','const Conversation=globalThis.testConversation;').replace(/from "(\.\/[^"]+)"/g,(_,f)=>'from "'+pathToFileURL(path.resolve(__dirname,"../voice",f)).href+'"');
 await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
 const el=id=>w.document.getElementById("av-"+id);
 assert.match(el("log").textContent,/Good to have you back, sir/);assert.doesNotMatch(el("log").textContent,/include ASCND/);assert.ok(el("start").closest("details"));assert.ok(el("setup").closest("details"));assert.equal(el("real"),null);assert.equal(el("voice-approval"),null);assert.equal(el("check"),null);assert.equal(recognizer,undefined);
 w.document.body.classList.remove("os-auth-locked");await ready();runShort();assert.equal(el("status").textContent,"Standby");assert.equal(recognizer.processLocally,true);assert.equal(confirmCount,0);assert.equal(requests.length,0);assert.equal(el("start").hidden,false);assert.equal(el("browser-arm").disabled,false);
 recognizer.onspeechstart();assert.match(el("hint").textContent,/Speech detected/);
 recognizer.onresult({resultIndex:0,results:[Object.assign([{transcript:"hello there"}],{isFinal:true})]});assert.equal(el("hint").textContent,"Standing by");assert.equal(requests.length,0);
 recognizer.onresult({resultIndex:0,results:[Object.assign([{transcript:"Hey, a scent, are you there?"},{transcript:"Hey ASCND, are you there?"}],{isFinal:true})]});await ready();assert.equal(sent,"Hey ASCND, are you there?");assert.equal(el("panel").hidden,false);
 const wakeCount=requests.length;const skipped=JSON.parse(await sdk.clientTools.get_business_data({area:"briefing"}));assert.equal(skipped.skipped,true);assert.equal(requests.length,wakeCount);assert.match(contexts[0],/Your personal name is JARVIS, not James/);assert.match(contexts[0],/Never initiate a briefing/);
 sdk.onMessage({source:"user",message:"Give me a briefing",event_id:1});
 const result=JSON.parse(await sdk.clientTools.get_business_data({area:"briefing"}));assert.equal(result.openPipelineValue,799);assert.equal(result.clock.source,"Owner device clock");assert.equal(result.clock.timeZone,"America/Chicago");
 failData=true;
 const failed=JSON.parse(await sdk.clientTools.get_business_data({area:"briefing"}));assert.match(failed.error,/HTTP 503/);assert.ok(failed.clock.localTime);assert.match(el("log").textContent,/HTTP 503/);
 sdk.onMessage({source:"user",message:"What time is it?",event_id:1});assert.match(contexts.at(-1),/Trusted current date and time/);const count=requests.length;const deniedBrief=JSON.parse(await sdk.clientTools.get_business_data({area:"briefing"}));assert.equal(deniedBrief.skipped,true);const clock=JSON.parse(await sdk.clientTools.get_business_data({area:"clock"}));assert.ok(clock.clock.date);assert.equal(requests.length,count);failData=false;
 sdk.onMessage({source:"ai",message:"For you, Julian, always.",event_id:1});assert.match(el("log").textContent,/ASCND, are you there/);assert.match(el("log").textContent,/For you, Julian, always/);assert.equal(el("log").querySelectorAll(".av-user").length,3);
 sdk.onMessage({source:"user",message:"Move Test Plumbing to follow-up",event_id:2});const p=JSON.parse(await sdk.clientTools.business_action({action:"stage",business:"Test Plumbing",stage:"FOLLOW-UP"}));assert.equal(p.pending,true);assert.equal(requests.filter(x=>x==="/api/voice/operation").length,0);assert.equal(el("approval").hidden,false);
 sdk.onMessage({source:"user",message:"cancel that action",event_id:3});assert.equal(el("approval").hidden,true);
 sdk.onMessage({source:"user",message:"JARVIS go on standby",event_id:4});await ready();runShort();assert.equal(closed,1);assert.equal(el("status").textContent,"Standby");
 el("disarm").click();await ready();assert.equal(el("status").textContent,"Paused");assert.equal(w.localStorage.getItem("ascnd-james-listening-v1"),"paused");
 el("disarm").click();await ready();runShort();assert.equal(el("status").textContent,"Standby");
 w.document.body.classList.add("os-auth-locked");await ready();assert.equal(el("status").textContent,"Offline");assert.equal(el("log").textContent,"");
 class BrowserRecognition{constructor(){recognizer=this;}start(){this.onstart?.();}stop(){this.onend?.();}abort(){this.onend?.();}}
 w.SpeechRecognition=BrowserRecognition;
 w.document.body.classList.remove("os-auth-locked");await ready();assert.equal(el("status").textContent,"Setup required");assert.equal(confirmCount,0);
 el("arm").click();await ready();runShort();assert.equal(el("status").textContent,"Standby");assert.equal(confirmCount,1);assert.equal(w.localStorage.getItem("ascnd-james-listening-v1"),"browser");
 w.document.body.classList.add("os-auth-locked");await ready();w.document.body.classList.remove("os-auth-locked");await ready();runShort();assert.equal(el("status").textContent,"Standby");assert.equal(confirmCount,1);
 // Network errors retry automatically; no ugly setup prompt, and no additional consent.
 const beforeNetwork=requests.length;
 recognizer.onerror({error:"network"});assert.equal(el("status").textContent,"Reconnecting…");assert.equal(el("hint").textContent,"Restoring voice standby");assert.equal(el("arm").hidden,true);assert.equal(requests.length,beforeNetwork);
 const retry=[...timers].find(([_,v])=>v.delay===2000);assert.ok(retry);timers.delete(retry[0]);retry[1].fn();assert.equal(el("status").textContent,"Standby");assert.equal(confirmCount,1);
 recognizer.onerror({error:"network"});const retry2=[...timers].find(([_,v])=>v.delay===4000);assert.ok(retry2);el("disarm").click();await ready();assert.equal(el("status").textContent,"Paused");assert.equal(timers.has(retry2[0]),false);el("disarm").click();await ready();runShort();assert.equal(el("status").textContent,"Standby");
 // Manual talk remains available while waiting for the wake phrase.
 el("start").click();await ready();const initialCount=requests.length;assert.equal(JSON.parse(await sdk.clientTools.get_business_data({area:"briefing"})).skipped,true);assert.equal(requests.length,initialCount);sdk.onMessage({source:"user",message:"What should I know about AI?",event_id:1});assert.equal(JSON.parse(await sdk.clientTools.get_business_data({area:"briefing"})).skipped,true);assert.equal(requests.length,initialCount);assert.equal(el("status").textContent,"Listening");assert.equal(el("stop").hidden,false);el("stop").click();await ready();runShort();assert.equal(el("status").textContent,"Standby");
 // A stalled speech-recognition stop still initiates exactly one connection.
 const before=requests.filter(x=>x==="/api/voice/session").length;recognizer.stop=()=>{};recognizer.onresult({resultIndex:0,results:[Object.assign([{transcript:"Hey a send, are you there?"}],{isFinal:true})]});runShort();await ready();assert.equal(sent,"Hey ASCND, are you there?");assert.equal(requests.filter(x=>x==="/api/voice/session").length,before+1);
 }finally{for(const [k,d] of Object.entries(originals)){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}dom.window.close();}
});

test("wake requires the complete Hey ASCND phrase, including spoken transcriptions",async()=>{
 const {wakeCommand,makeWakeDetector}=await import("../voice/voice-gate.mjs");
 for(const s of ["Hey ASCND","Hey ASCND, are you there?","Hey ASCND, brief me","Are you there, hey ASCND?","Hey ascend what's my schedule","Hey A S C N D?","Hey a send, are you there?","Hey, Ascend.","Hey ascent","Hey a scent","Hey a cent","Hey as end"]){assert.match(wakeCommand(s)?.command,/Hey ASCND/);}
 for(const s of ["ASCND","Ascend","a send","ASCND, are you there?","hey ascending","hey descend","hey ascended","hey Ascnd123","ascent","a scent","hey James","the word ascndish","just talking",""]){assert.equal(wakeCommand(s),null);}
 let ms=1000;const detect=makeWakeDetector({now:()=>ms});
 assert.equal(detect(["Hey"]),null);ms+=500;assert.equal(detect(["ascent, what time is it?"])?.command,"Hey ASCND, what time is it?");
 assert.equal(detect(["Hey"]),null);ms+=3000;assert.equal(detect(["ascend"]),null);
 assert.equal(detect(["Hey"]),null);assert.equal(detect(["who are you"]),null);assert.equal(detect(["ascent"]),null);
});
test("local clock uses the requested time zone even across UTC date boundary",async()=>{
 const {localClock}=await import("../voice/operations.mjs");
 const clock=localClock(new Date("2026-12-12T02:28:00Z"),"America/Chicago");
 assert.equal(clock.date,"2026-12-11");assert.match(clock.localTime,/Friday, December 11, 2026.*8:28 PM CST/);
});

test("voice reads wrapped assessment endpoint correctly and omits contact details",async()=>{
 const {readBusiness}=await import("../voice/ascnd-voice-data.mjs");
 const result=await readBusiness(async()=>({ok:true,json:async()=>({success:true,assessments:[{business_name:"Test",status:"NEW",contact_email:"private@example.test",created_at:"2026-12-11"}]})}),{area:"assessments"});
 assert.equal(result.total,1);assert.equal(result.records[0].business_name,"Test");assert.equal(result.records[0].contact_email,undefined);
 const bad=await readBusiness(async()=>({ok:true,json:async()=>({success:false,assessments:[]})}),{area:"assessments"});assert.match(bad.error,/Unexpected assessments/);
});

test("bare availability checks are distinguished from requests",async()=>{
 const {availabilityOnly}=await import("../voice/voice-gate.mjs");
 for(const s of ["Hey, ASCND, you there?","Hey ASCND","Hey Ascend, are you available?","Hey ASCND, good morning","thanks"])assert.equal(availabilityOnly(s),true);
 for(const s of ["Hey ASCND, give me a briefing","Hey ASCND, what time is it?","How many opportunities?","Hey ASCND, create an opportunity"])assert.equal(availabilityOnly(s),false);
});

test("JARVIS is an additional intentional wake name, with contextual greeting classification",async()=>{
 const {wakeCommand,availabilityOnly,greetingText}=await import("../voice/voice-gate.mjs");
 assert.equal(wakeCommand("Jarvis")?.command,"JARVIS");
 assert.equal(wakeCommand("Hey Jarvis, what's our pipeline?")?.command,"Hey JARVIS, what's our pipeline?");
 assert.equal(wakeCommand("Jarvis, you there?")?.command,"JARVIS, you there?");
 assert.equal(wakeCommand("I was talking about Jarvis"),null);
 assert.equal(availabilityOnly("Hey Jarvis"),true);assert.equal(greetingText("Hey Jarvis"),"");
 assert.equal(availabilityOnly("Jarvis, you there?"),true);assert.equal(greetingText("Jarvis, you there?"),"you there");
 assert.equal(availabilityOnly("Jarvis, create an opportunity"),false);
 assert.equal(availabilityOnly("JARVIS, what's up?"),true);assert.equal(availabilityOnly("Hey JARVIS, how's it going?"),true);assert.equal(availabilityOnly("JARVIS, what's up with our pipeline?"),false);
});

test("live data authorization follows business intent, not merely non-greeting speech",async()=>{
 const {readIntent}=await import("../voice/voice-gate.mjs");
 for(const s of ["","JARVIS, what's up?","How are you?","What do you think about AI?","Tell me a joke","Nice to meet you","Who are you?","Thank you"])assert.equal(readIntent(s),"none",s);
 for(const s of ["JARVIS, what's up with our pipeline?","Give me a briefing","What jobs are on my schedule?","How many opportunities are open?","What should I know about my business?"])assert.equal(readIntent(s),"business",s);
 assert.equal(readIntent("What time is it?"),"clock");assert.equal(readIntent("Which ones should we prioritize?",true),"business");assert.equal(readIntent("Which ones should we prioritize?",false),"none");assert.equal(readIntent("JARVIS, what's up?",true),"none");
});
