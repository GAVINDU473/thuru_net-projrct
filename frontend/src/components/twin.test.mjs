import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults,simulate} from './twin.mjs'
const run=p=>simulate({...defaults,...p})
test('same starting state and 30 one-minute steps',()=>{
 const a=run({})
 assert.equal(a.length,31)
 assert.equal(a[0].scenario,a[0].passive)
 assert.equal(a[0].kwh,0)
})
test('passive reference parity',()=>assert.ok(run({fan:false,shade:0}).every(r=>r.passive===r.scenario&&r.kwh===0)))
test('warm outdoor air can warm the greenhouse',()=>{
 const r=run({outside:38,light:0})[5]
 assert.ok(r.scenario>r.passive)
})
test('full shade blocks modelled solar gain',()=>assert.equal(run({shade:100,outside:32})[30].scenario,32))
test('four 300 W fans use 0.6 kWh in half an hour',()=>assert.equal(run({})[30].kwh,0.6))
test('reject malformed inputs',()=>{
 for(const p of [{power:-1},{start:NaN},{shade:101},{fan:'false'}])assert.throws(()=>run(p))
})
