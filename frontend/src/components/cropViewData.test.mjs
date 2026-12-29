import test from 'node:test'
import assert from 'node:assert/strict'
import {dayKey,cycleDate,phases,compare,slots,scope,csvText} from './cropViewData.mjs'
test('planting date is day one, including leap day',()=>{
 assert.equal(cycleDate('2024-02-28',2),'2024-02-29')
 assert.equal(cycleDate('2025-12-31',1),'2025-12-31')
 assert.equal(cycleDate(null,10),null)
 assert.equal(dayKey(new Date(2025,11,31,23,58)),'2025-12-31')
})
test('stage transition boundaries match crop plan',()=>{
 for(const [day,i] of [[16,0],[17,1],[50,1],[51,2],[83,2],[84,3],[100,3]])assert.equal(phases(100,day).find(x=>x.state==='now').i,i)
 assert.ok(phases(100,101).every(x=>x.state==='past'))
})
test('missing sensors do not become zero',()=>{
 assert.equal(compare(null,10,20),null)
 assert.equal(compare(0,10,20),'low')
 assert.equal(compare(20,10,20),'inside')
 assert.equal(compare(21,10,20),'high')
})
test('schedule conserves daily quantities and rejects duplicate hours',()=>{
 const f={dose_hours:[7,12,17],doses_per_day:3,daily_water_liters:10,daily_alberts_grams:5}
 assert.deepEqual(slots(f).map(r=>r.water),[3.3,3.4,3.3])
 assert.deepEqual(slots(f).map(r=>r.grams),[1.7,1.6,1.7])
 assert.deepEqual(slots({...f,dose_hours:[7,7,17]}),[])
 assert.deepEqual(slots({...f,doses_per_day:4}),[])
})
test('notes isolated by account and greenhouse',()=>{
 assert.notEqual(scope('a',{id:1},'notes'),scope('b',{id:1},'notes'))
 assert.notEqual(scope('a',{id:1},'notes'),scope('a',{id:2},'notes'))
})
test('quote and protect CSV text',()=>assert.ok(csvText([[' =1,"trial"']]).includes('"\' =1,""trial"""')))
import {planRows,cropFocus} from './cropViewData.mjs'
test('plans change with planting date and stage, no custom target leakage',()=>{
 const gh={planted_date:'2026-12-31'}
 const p={profile_verified:true,growth_day:15,cycle_days:90,stage_reference:[{end:14,water_l:5,feed_g:2,ec:1}]}
 const rows=planRows(gh,p)
 assert.equal(rows[1].from,'2027-01-14')
 assert.equal(rows[1].state,'now')
 assert.equal(rows[0].amounts.feed_g,2)
 assert.equal(rows[1].amounts,null)
 assert.deepEqual(planRows(gh,{...p,profile_verified:false}),[])
 assert.ok(planRows(gh,{...p,growth_day:91}).every(x=>x.state==='past'))
})
test('crop-specific observation focus',()=>{
 const t=(s,e)=>e
 assert.equal(cropFocus(' Merry Gold ','Custom',t),'marigold')
 assert.match(cropFocus('Lettuce','Leafy',t),/leaf/)
 assert.match(cropFocus('Beans','Vegetable',t),/pods/)
})
