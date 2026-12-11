const test=require("node:test"),assert=require("node:assert/strict"),install=require("../ascnd-voice-operations");
test("voice package identifiers match current deployed catalog; brief excludes won/lost",async()=>{
 const {createPayload,brief}=await import("../voice/operations.mjs");
 const p=createPayload({business:"Test",packages:"start,connect,intelligence"});
 assert.equal(p.solutions,"start-brand, connect-digital, intelligence");assert.equal(p.value,2799);
 const b=brief([{stage:"NEW",solutions:p.solutions},{stage:"WON",solutions:"intelligence",updated_at:"2026-12-01"},{stage:"LOST",solutions:"intelligence"}],[],"2026-12-11");
 assert.equal(b.openPipelineValue,2799);assert.equal(b.recordedWonThisMonth,1500);assert.equal(b.pipelineGap,5701);
});
test("cloud follow-up uses existing workflow record, rejects stale values, and preserves priority",async()=>{
 const row={id:"1",business_name:"Test",stage:"NEW",notes:null,workflow:{next_action:"Old",follow_up_date:null,priority:"high"}};
 const handlers={};const app={get:(u,f)=>handlers["GET "+u]=f,post:(u,f)=>handlers["POST "+u]=f};
 const db={from(){let patch,filters=[];const q={select(){return q},eq(k,v){filters.push([k,v]);return q},is(k,v){filters.push([k,v]);return q},update(v){patch=v;return q},async maybeSingle(){if(!filters.every(([k,v])=>(k==="workflow"?JSON.stringify(row[k]):row[k])===v))return {data:null};if(patch)Object.assign(row,structuredClone(patch));return {data:structuredClone(row)}},then(resolve){resolve({data:[structuredClone(row)]});}};return q;}};
 install(app,db);
 async function call(method,url,body,user=true){let status=200,data;const res={status(n){status=n;return res},set(){return res},json(v){data=v;return res}};await handlers[method+" "+url]({authUser:user?{id:"u"}:null,body},res);return {status,data};}
 const op=b=>call("POST","/api/voice/operation",b);
 const original=structuredClone(row.workflow);
 assert.equal((await call("POST","/api/voice/operation",{},false)).status,401);
 const created=await op({action:"reminder",id:"1",date:"2026-12-15",note:"Call owner",expectedWorkflow:original});
 assert.equal(created.status,200);assert.equal(row.workflow.priority,"high");assert.equal(row.workflow.next_action,"Call owner");
 assert.equal((await op({action:"reminder",id:"1",date:"2026-12-16",note:"Try again",expectedWorkflow:original})).status,409);
 const reminders=await call("GET","/api/voice/reminders");assert.equal(reminders.data[0].date,"2026-12-15");
 assert.equal((await op({action:"complete_reminder",reminderId:created.data.reminder.id})).status,200);
 assert.equal(row.workflow.follow_up_date,null);assert.equal(row.workflow.next_action,"Call owner");assert.equal(row.workflow.priority,"high");
 assert.equal((await op({action:"complete_reminder",reminderId:created.data.reminder.id})).status,409);
});
