"use strict";
const crypto=require("node:crypto");
const {STAGES}=require("./opportunities-api");
const stages=new Set(STAGES);
const closed=r=>["WON","LOST","CLOSED"].includes(r.stage);
const validDate=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const reminderId=r=>crypto.createHash("sha256").update(String(r.id)+":"+JSON.stringify(r.workflow)).digest("hex");
const toReminder=r=>({id:reminderId(r),opportunityId:r.id,business:r.business_name,date:r.workflow.follow_up_date,note:r.workflow.next_action||""});
module.exports=function(app,supabase){
 const load=async()=>{const {data,error}=await supabase.from("opportunities").select("id,business_name,stage,workflow");if(error)throw Error("Follow-up storage unavailable");return data;};
 const updateWorkflow=async(row,next)=>supabase.from("opportunities").update({workflow:next}).eq("id",row.id).eq("workflow",JSON.stringify(row.workflow)).select("id,business_name,stage,workflow").maybeSingle();
 app.get("/api/voice/reminders",async(req,res)=>{if(!req.authUser)return res.status(401).json({error:"Sign in first."});res.set("Cache-Control","no-store");try{res.json((await load()).filter(r=>!closed(r)&&validDate(r.workflow?.follow_up_date)).map(toReminder));}catch{return res.status(503).json({error:"Existing OS follow-up storage unavailable; check the workflow migration."});}});
 app.post("/api/voice/operation",async(req,res)=>{
  if(!req.authUser)return res.status(401).json({error:"Sign in first."});
  const {action,id,expectedStage,expectedNotes,expectedWorkflow,stage,date,note,reminderId:rid}=req.body||{};
  try{
   if(action==="complete_reminder"){
    const row=(await load()).find(r=>!closed(r)&&validDate(r.workflow?.follow_up_date)&&reminderId(r)===rid);
    if(!row)return res.status(409).json({error:"Reminder changed or no longer exists. Refresh."});
    const result=await updateWorkflow(row,{...row.workflow,follow_up_date:null});if(result.error||!result.data)return res.status(409).json({error:"Reminder changed. Review OS before retrying."});return res.json({success:true});
   }
   if(!["stage","note","reminder"].includes(action)||typeof id!=="string"||!id||id.length>100)return res.status(400).json({error:"Invalid operation."});
   const columns=action==="reminder"?"id,business_name,stage,notes,workflow":"id,business_name,stage,notes";
   const {data:row,error}=await supabase.from("opportunities").select(columns).eq("id",id).maybeSingle();
   if(error||!row)return res.status(404).json({error:"Opportunity unavailable."});
   if(action==="reminder"){
    if(closed(row)||!row.workflow||!validDate(date)||typeof note!=="string"||note.length>500||!same(row.workflow,expectedWorkflow))return res.status(409).json({error:"Invalid reminder, closed opportunity, or workflow changed. Review again."});
    const result=await updateWorkflow(row,{...row.workflow,follow_up_date:date,next_action:note});
    if(result.error||!result.data)return res.status(409).json({error:"Unable to save follow-up. Review OS before retrying."});
    return res.json({success:true,reminder:toReminder(result.data)});
   }
   let q=supabase.from("opportunities");
   if(action==="stage"){
    if(!stages.has(stage)||row.stage!==expectedStage)return res.status(409).json({error:"Invalid stage or record changed. Review again."});
    q=q.update({stage}).eq("id",id).eq("stage",expectedStage);
   }else{
    if(typeof note!=="string"||!note.trim()||note.length>1000||row.notes!==expectedNotes)return res.status(409).json({error:"Invalid note or record changed. Review again."});
    q=q.update({notes:[row.notes,note.trim()].filter(Boolean).join("\n")}).eq("id",id);
    q=expectedNotes===null?q.is("notes",null):q.eq("notes",expectedNotes);
   }
   const result=await q.select("id,business_name,stage").maybeSingle();
   if(result.error||!result.data)return res.status(409).json({error:"Update failed or record changed. Reload before retrying."});
   res.json({success:true,opportunity:result.data});
  }catch{res.status(500).json({error:"Operation could not be verified. Check OS before retrying."});}
 });
};
