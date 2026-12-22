const test=require('node:test');
const assert=require('node:assert/strict');
const {build:generate,install}=require('../radar-briefs');
const fixtures=Array.from({length:18},(_,i)=>({rank:i+1,key:'Sample '+i,tail:String(1000+i),ask:'Question',offer:'Scope',price:'Range',next:'Verify'}));
const build=(rows,signals,date)=>generate(rows,signals,date,fixtures);
const rows=fixtures.map((b,id)=>({id,business_name:b.key,phone:'555'+b.tail,stage:'NEW'}));
const date=new Date('2026-12-22');
test('all 18 with five first calls and ten identity checks',()=>{
 const cards=build([...rows].reverse(),[],date).cards;
 assert.equal(cards.length,18);
 assert.equal(cards.filter(c=>c.ready).length,8);
 assert.deepEqual(cards.slice(0,5).map(c=>c.id),[0,1,2,3,4]);
 assert.ok(cards.every(c=>c.ask && c.next && c.offer && c.price));
});
test('changed, duplicate, stale or closed records cannot enter call list',()=>{
 assert.equal(build(rows,[],new Date('2027-05-01')).cards.filter(c=>c.ready).length,0);
 assert.equal(build([{...rows[0],phone:''}],[],date).cards[0].ready,false);
 assert.equal(build([rows[0],rows[0]],[],date).cards.filter(c=>c.ready).length,1);
 assert.equal(build([{...rows[0],stage:'WON'}],[],date).cards.length,0);
});
test('deduplicate saved Radar findings and discard unsafe URLs',()=>{
 const s={business_name:'A Place',estimate_channel:'Estimate requests',source_url:'javascript:alert(1)'};
 const {radar}=build(rows,[s,s,{...s,business_name:rows[0].business_name}],date);
 assert.equal(radar.length,1);assert.equal(radar[0].url,'');assert.match(radar[0].ask,/quote/);
});
test('deny missing owner before database read',async()=>{
 let handler;install({get:(path,h)=>handler=h},null);
 assert.equal(await handler({},{set(){},sendStatus:v=>v}),403);
});
