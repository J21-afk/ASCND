// Optional private server configuration. Never commit customer research.
function parseResearch(raw){
  try {
    const list=JSON.parse(raw || '[]');
    if(Array.isArray(list) && list.length<=250 && list.every(b=>b && typeof b.key==='string' &&
      typeof b.tail==='string' && /^\d{4}$/.test(b.tail) && Number.isInteger(b.rank) && b.rank>0 &&
      ['ask','fact','next','price','offer','url','name','why'].every(k=>typeof b[k]==='string'))) return list;
  } catch {}
  return null;
}
const research=parseResearch(process.env.ASCND_RESEARCH_JSON);
const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g,'');
function link(raw) {
  try {
    const u = new URL(raw);
    if (/^https?:$/.test(u.protocol) && !u.username && !u.password) return u.href;
  } catch {}
  return '';
}
function build(records, signals, now = new Date(), briefs = research || []) {
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}).format(now);
  const active = records.filter(r => /^new$/i.test(r.stage));
  const used = new Set();
  const cards = active.map(r => {
    const key = normalize(r.business_name);
    const brief = briefs.find(b => normalize(b.key) === key &&
      String(r.phone || '').replace(/\D/g,'').endsWith(b.tail));
    const signal = signals.find(s => s.opportunity_id === r.id);
    const checked = brief?.checked || '2026-12-22';
    const age = Date.parse(today) - Date.parse(checked);
    const stale = !Number.isFinite(age) || age < 0 || age >= 31*86400000;
    const due = r.workflow?.follow_up_date || '';
    const action = r.workflow?.next_action || '';
    const ready = brief && (brief.verified ?? (brief.rank <= 8)) === true && !stale && !used.has(key);
    used.add(key);
    return {
      id:r.id, due, action, checked:brief && checked, eligible:!!ready && (!due || due<=today), rank: brief?.rank || 99, name: brief?.name || r.business_name,
      crm: r.business_name, phone: r.phone, ready: !!ready,
      status: !brief ? 'Research needed' : stale ? 'Refresh research' :
        ready ? 'Phone match' : 'Verify identity',
      url: link(brief?.url || r.website),
      fact: brief?.fact || 'No reviewed public evidence yet.',
      why: brief?.why, ask: brief?.ask, offer: brief?.offer,
      price: brief?.price, next: brief?.next || 'Confirm the trade name and website.',
      signal: signal && {text:signal.observation,url:link(signal.source_url),date:signal.created_at}
    };
  }).sort((a,b) => Number(b.ready)-Number(a.ready) || (a.due || "9999").localeCompare(b.due || "9999") || a.rank-b.rank);
  const radar = [];
  for (const s of signals) {
    const key = normalize(s.business_name);
    if (!key || s.reviewed_at || s.opportunity_id || used.has(key) ||
        records.some(o => normalize(o.business_name) === key)) continue;
    used.add(key);
    const channel = s.estimate_channel || 'inquiries';
    const type = /booking|schedul/i.test(channel) ? 0 : /estimate|quote/i.test(channel) ? 1 : 2;
    const [ask,offer,price] = [
      ['When someone asks for an appointment, how do you confirm an available time?', 'Booking request and confirmation list','$650–950'],
      ['What do you usually have to ask twice before preparing a quote?', 'Estimate intake checklist','$750–1,100'],
      ['Where do most inquiries come from, and who checks for unanswered ones?', 'Callback tracker','$500 pilot']
    ][type];
    radar.push({name:s.business_name,status:'Verify source',url:link(s.source_url),
      fact:s.observation,why:'Radar flagged '+channel+'. A page check cannot establish internal performance.',
      ask,offer,price,next:'Confirm the observation and business contact before pitching.',date:s.created_at,type});
  }
  return {today,configured:briefs.length>0,cards,radar:radar.sort((a,b)=>a.type-b.type),total:records.length};
}
function install(app, db) {
  async function list(req,res) {
    res.set('Cache-Control','private, no-store');
    if (!req.authUser) return res.sendStatus(403);
    const briefs=req.method==='POST' ? parseResearch(JSON.stringify(req.body)) : research;
    if(!briefs) return res.sendStatus(422);
    try {
      const [a,b] = await Promise.all([
        db.from('opportunities').select('id,business_name,website,phone,stage,workflow'),
        db.from('radar_prospects').select('business_name,estimate_channel,observation,source_url,created_at,reviewed_at,opportunity_id').order('created_at',{ascending:false})
      ]);
      if(a.error || b.error) throw Error();
      return res.json(build(a.data,b.data,new Date(),briefs));
    } catch { res.status(503).json({error:'Research unavailable'}); }
  }
  app.get('/api/radar/briefs',list);
  app.post('/api/radar/briefs/preview',list);
}
module.exports = {build, install, parseResearch};
