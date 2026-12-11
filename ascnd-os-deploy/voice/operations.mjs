import catalog from "../public/solutions-catalog.js";
const ids={start:"start-brand",connect:"connect-digital",intelligence:"intelligence",coordinate:"coordinate",ai_receptionist:"ai-receptionist"};
export const prices=Object.freeze(Object.fromEntries(Object.entries(ids).map(([k,id])=>[k,catalog.byId[id].value])));
export const stages=["NEW","REVIEW","CONTACTED","DISCOVERY","FOLLOW-UP","PROPOSAL","WON","LOST","CLOSED"];
const closed=r=>["WON","LOST","CLOSED"].includes(String(r.stage).toUpperCase());
export const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
export function localClock(now=new Date(),timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone){
 const dateParts=new Intl.DateTimeFormat("en-US",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const part=key=>dateParts.find(p=>p.type===key).value;
 return {date:part("year")+"-"+part("month")+"-"+part("day"),localTime:new Intl.DateTimeFormat("en-US",{timeZone,weekday:"long",year:"numeric",month:"long",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}).format(now),timeZone,utc:now.toISOString(),source:"Owner device clock"};
}
export function createPayload(args){
 const name=String(args.business||"").trim();if(!name||name.length>120||/[%_]/.test(name))throw Error("Enter an exact business name without wildcard characters.");
 const keys=[...new Set(String(args.packages||"").toLowerCase().split(",").map(s=>s.trim().replaceAll(" ","_")).filter(Boolean))];
 if(!keys.length||keys.some(k=>!Object.hasOwn(ids,k)))throw Error("Choose valid ASCND packages; custom is quoted manually.");
 return {business_name:name,solutions:keys.map(k=>ids[k]).join(", "),value:keys.reduce((sum,k)=>sum+prices[k],0),notes:String(args.note||"").slice(0,1000)};
}
export function brief(rows,reminders,today=localDate()){
 const active=rows.filter(r=>!closed(r)),follow=active.filter(r=>r.stage==="FOLLOW-UP"),proposals=active.filter(r=>r.stage==="PROPOSAL");
 const value=active.reduce((sum,r)=>sum+catalog.price(r.solutions||r.opportunity),0);
 const due=reminders.filter(r=>r.date<=today);
 const won=rows.filter(r=>r.stage==="WON"&&String(r.workflow?.won_at||r.updated_at||r.created_at||"").slice(0,7)===today.slice(0,7)).reduce((sum,r)=>sum+catalog.price(r.solutions||r.opportunity),0);
 return {asOf:today,active:active.length,followUps:follow.length,proposals:proposals.length,openPipelineValue:value,goal:10000,recordedWonThisMonth:won,remainingTarget:Math.max(0,10000-won),pipelineGap:Math.max(0,10000-won-value),metric:"Open pipeline and recorded wins are not earned or collected revenue.",dueReminders:due.length,priorityRecords:[...follow,...proposals,...active.filter(r=>r.stage==="NEW"||r.stage==="REVIEW")].slice(0,12).map(r=>({business:r.business_name,stage:r.stage,value:catalog.price(r.solutions||r.opportunity)})),due:due.slice(0,20).map(r=>({business:r.business,date:r.date,note:r.note})),truncated:due.length>20};
}
export function exactMatch(rows,name){const n=String(name||"").trim().toLowerCase();if(!n)throw Error("Specify an exact business name.");const found=rows.filter(r=>String(r.business_name||"").trim().toLowerCase()===n);if(found.length!==1)throw Error(found.length?"Multiple matches; update manually to avoid the wrong record.":"Opportunity not found.");return found[0];}
