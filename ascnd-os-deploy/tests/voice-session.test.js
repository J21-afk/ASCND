const test=require("node:test"),assert=require("node:assert/strict"),install=require("../ascnd-voice-api");
test("voice session errors are helpful and never leak upstream details or secrets",async()=>{
 const prior={fetch:global.fetch,key:process.env.ELEVENLABS_API_KEY,agent:process.env.ELEVENLABS_AGENT_ID,branch:process.env.ELEVENLABS_BRANCH_ID};
 process.env.ELEVENLABS_API_KEY=" test-key ";process.env.ELEVENLABS_AGENT_ID=" agent-test ";delete process.env.ELEVENLABS_BRANCH_ID;
 try{
 const call=async(status,code,auth=true)=>{
  let handler,output,http=200,called=false;
  install({post:(url,fn)=>handler=fn});
  global.fetch=async(url,opts)=>{called=true;const params=new URL(url).searchParams;assert.equal(params.get("agent_id"),"agent-test");assert.equal(params.get("branch_id"),process.env.ELEVENLABS_BRANCH_ID?.trim()||null);assert.equal(opts.headers["xi-api-key"],"test-key");return {ok:status===200,status,json:async()=>status===200?{signed_url:"wss://example.test/session"}:{detail:{status:code,message:"SECRET upstream details"}}};};
  const res={set(){return res},status(n){http=n;return res},json(body){output=body;return res}};
  await handler({authUser:auth?{id:"u"}:null},res);
  return {http,output,called};
 };
 for(const [status,code,pattern] of [[401,"invalid_api_key",/rejected the API key/],[403,"missing_permissions",/Agents permission/],[401,"quota_exceeded",/quota exhausted/],[404,"agent_not_found",/could not find James/],[429,"arbitrary_secret_code",/rate or usage limit/],[500,"__proto__",/could not create/]]){
  const r=await call(status,code);assert.equal(r.http,502);assert.match(r.output.error,pattern);assert.match(r.output.error,new RegExp("HTTP "+status));assert.doesNotMatch(JSON.stringify(r.output),/SECRET|test-key|agent-test|arbitrary_secret_code/);
 }
 const unauth=await call(200,"",false);assert.equal(unauth.http,401);assert.equal(unauth.called,false);
 const success=await call(200,"");assert.equal(success.http,200);assert.equal(success.output.signedUrl,"wss://example.test/session");
 process.env.ELEVENLABS_BRANCH_ID=" test-branch ";const selected=await call(200,"");assert.equal(selected.http,200);assert.equal(selected.called,true);
 const missing=await call(404,"branch_not_found");assert.match(missing.output.error,/configured agent branch/);
 }finally{global.fetch=prior.fetch;for(const [key,value] of [["ELEVENLABS_API_KEY",prior.key],["ELEVENLABS_AGENT_ID",prior.agent],["ELEVENLABS_BRANCH_ID",prior.branch]]){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
