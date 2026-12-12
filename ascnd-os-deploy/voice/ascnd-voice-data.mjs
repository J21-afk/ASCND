const fields = {
  opportunities:["business_name","stage","value","created_at"],
  companies:["name","industry","status","created_at"],
  assessments:["business_name","status","created_at"]
};
export async function readBusiness(fetcher, {area="opportunities", search="", stage=""}={}) {
  if(!Object.hasOwn(fields,area)) return {error:"Unsupported data area; jobs/calendar are not connected."};
  const res=await fetcher("/api/"+area);
  if(!res.ok) return {error:"OS data unavailable ("+res.status+")."};
  const payload=await res.json();
  const data=area==="assessments"&&payload?.success===true?payload.assessments:payload;
  if(!Array.isArray(data)) return {error:"Unexpected "+area+" data response."};
  const safe=data.map(row=>Object.fromEntries(fields[area].filter(k=>row[k]!=null).map(k=>[k,typeof row[k]==="number"?row[k]:String(row[k]).slice(0,150)])));
  const q=String(search).trim().toLowerCase(), s=String(stage).trim().toLowerCase();
  const matches=safe.filter(r=>(!q||String(r.business_name||r.name||"").toLowerCase().includes(q))&&(!s||String(r.stage||r.status||"").toLowerCase()===s));
  const counts={};
  for(const row of matches) {const label=String(row.stage||row.status||"unknown"); if(!Object.hasOwn(counts,label)) Object.defineProperty(counts,label,{value:0,writable:true,enumerable:true}); counts[label]++;}
  const values=matches.filter(r=>r.value!==undefined&&Number.isFinite(Number(r.value)));
  return {area,total:matches.length,counts,...(area==="opportunities"?{recordedValue:values.reduce((n,r)=>n+Number(r.value),0),valuedRecords:values.length}:{}),records:matches.slice(0,25),truncated:matches.length>25,asOf:new Date().toISOString()};
}
