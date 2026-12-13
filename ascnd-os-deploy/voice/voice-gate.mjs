export const normalize=s=>String(s??"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
export const approvalQuestion="Shall I proceed?";
const explicitApprovals=new Set(["yes proceed","yes please proceed","please proceed","go ahead","yes go ahead","yes please go ahead","please go ahead","yes jarvis proceed","jarvis proceed","yes james proceed","james proceed","that s correct proceed","that is correct proceed","proceed"]);
export function wakeCommand(s){
 const command=String(s??"").trim();
 const jarvis=/(^|[^\p{L}\p{N}])hey[\s,.-]+jarvis(?=$|[^\p{L}\p{N}])/iu;
 if(jarvis.test(command))return {command:command.replace(jarvis,(_match,prefix)=>prefix+"Hey JARVIS")};
 if(/^jarvis(?=$|[^\p{L}\p{N}])/iu.test(command))return {command:command.replace(/^jarvis/iu,"JARVIS")};
 // Accept close phonetic transcriptions only when preceded by the intentional "Hey".
 const wake=/(^|[^\p{L}\p{N}])hey[\s,.-]+(?:ascnd|ascend|ascent|a[\s-]+(?:send|scent|cent)|as[\s-]+end|a[\s.-]+s[\s.-]+c[\s.-]+n[\s.-]+d)(?=$|[^\p{L}\p{N}])/iu;
 return wake.test(command)?{command:command.replace(wake,(_match,prefix)=>prefix+"Hey ASCND")}:null;
}
export function makeWakeDetector({now=()=>Date.now(),splitWindow=2400}={}){
 let heyAt=null;
 return transcripts=>{
  const words=transcripts.map(s=>String(s??"").trim()).filter(Boolean);
  const direct=words.map(wakeCommand).find(Boolean);
  if(direct){heyAt=null;return direct;}
  const previous=heyAt;heyAt=null;
  if(previous!==null&&now()-previous<=splitWindow){
   const joined=words.map(s=>wakeCommand("Hey "+s)).find(Boolean);
   if(joined)return joined;
  }
  if(words.some(s=>normalize(s)==="hey"))heyAt=now();
  return null;
 };
}
export function greetingText(message){
 const canonical=wakeCommand(message)?.command||String(message??"");
 return normalize(canonical).replace(/\bhey (?:ascnd|jarvis)\b/g,"").replace(/\bjarvis\b/g,"").trim();
}
export function availabilityOnly(message){return /^(?:|hi|hello|good morning|good afternoon|good evening|you there|are you there|are you available|you available|are you online|you online|can you hear me|hello james|what s up|what is up|how are you|how s it going|how is it going|how are things|what s happening|what is happening|thank you|thanks)$/.test(greetingText(message));
}
// Permit live reads only in response to an owner request, not a greeting or provider startup.
export function readIntent(message,previousBusiness=false){
 const n=greetingText(message);
 if(availabilityOnly(message)||!n)return "none";
 if(/\b(?:what(?: s| is)? (?:the |current |local )?(?:time|date|day)|what day is it|time is it|tell me the (?:time|date)|current (?:time|date))\b/.test(n)&&!/(?:schedule|pipeline|business|follow up|job)/.test(n))return "clock";
 const request=/^(?:please |could you |can you |would you |will you )?(?:what|which|who|where|when|why|how|is|are|do|does|did|have|has|can|could|should|would|tell|show|give|pull|check|review|look|find|list|summarize|analyse|analyze|brief|read|compare|prioritize|recommend|walk|let s|i want|i need|i d like|any|anything|update|take)\b/.test(n);
 const business=/\b(?:business|operations?|operational|pipeline|opportunit(?:y|ies)|prospects?|leads?|clients?|customers?|companies|company|assessments?|estimates?|quotes?|proposals?|follow ups?|reminders?|schedule|jobs?|revenue|sales|metrics|records?|briefing|brief me|rundown|on my plate|monthly goal)\b/.test(n);
 if(request&&business)return "business";
 // Allow natural follow-up questions in an active business discussion, but not casual talk.
 if(previousBusiness&&request&&/^(?:and |so )?(?:which|who|what about|what else|how many|how much|why|when|show me|tell me more|give me more|compare|prioritize|recommend|what should we|what should i)\b/.test(n))return "business";
 return "none";
}
export function makeGate({now=()=>Date.now(),ttl=30000}={}){
 let pending=null;
 const cancel=()=>{pending=null;};
 return {
  prepare(payload,summary,session,voice,lastEvent){
   pending={payload:structuredClone(payload),summary,session,voice,expires:now()+ttl,lastEvent,readback:false,heardSpeaking:false,ready:false,authorized:false};
   return {summary,confirmation:voice?"Yes, proceed.":null,question:voice?approvalQuestion:null,expiresInSeconds:ttl/1000};
  },
  current(){if(pending&&now()>=pending.expires)cancel();return pending;},
  readback(text,event,session){
   const p=this.current();if(!p||session!==p.session||!p.voice||!Number.isFinite(event)||event<p.lastEvent)return false;
   const n=normalize(text),q=normalize(approvalQuestion),summary=normalize(p.summary);
   if(!n.endsWith(q)||!n.slice(0,-q.length).trim().endsWith(summary)){p.readback=false;p.ready=false;return false;}
   p.readback=true;p.lastEvent=event;return true;
  },
  listening(){const p=this.current();if(p?.readback&&p.heardSpeaking)p.ready=true;},
  speaking(){const p=this.current();if(p){p.heardSpeaking=true;p.ready=false;}},
  transcript(text,event,session){
   const p=this.current();if(!p||session!==p.session||!Number.isFinite(event)||event<=p.lastEvent)return false;
   p.lastEvent=event;if(p.voice&&p.readback&&p.ready&&!p.authorized&&explicitApprovals.has(normalize(text))){p.authorized=true;return true;}
   cancel();return false;
  },
  take(session,method){const p=this.current();if(!p||p.session!==session||!(method==="click"||(method==="voice"&&p.authorized)))return null;cancel();return p.payload;},
  cancel
 };
}
