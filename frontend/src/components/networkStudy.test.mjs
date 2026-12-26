import test from 'node:test'
import assert from 'node:assert/strict'
import {study,demo,exportStudy} from './networkStudy.mjs'
test('demo excludes failed calls from acknowledged latency',()=>{
 const r=study(demo)
 assert.equal(r.ack.n,14)
 assert.equal(r.ack.p95,63)
 assert.equal(r.switches,2)
 assert.deepEqual(r.gaps,[6])
})
test('no events has no latency',()=>assert.equal(study(demo,'coil').ack.median,null))
test('trailing failures remain open',()=>assert.ok(study({...demo,events:demo.events.slice(9)}).pending))
test('median averages middle values',()=>assert.equal(study({...demo,events:demo.events.slice(0,2)}).ack.median,20.5))
test('invalid timestamps rejected',()=>assert.throws(()=>study({events:[{...demo.events[0],timestamp:'invalid'}]})))
test('CSV omits raw endpoints and identifies synthetic source',()=>{
 const r=study({...demo,primary:'private.host',events:[{...demo.events[0],endpoint:'private.host'}]})
 const csv=exportStudy(r.events,true)
 assert.ok(csv.includes('synthetic')&&!csv.includes('private.host'))
})
