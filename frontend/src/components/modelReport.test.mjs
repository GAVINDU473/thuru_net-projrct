import {validateReport} from './modelReport.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
const demo=JSON.parse(readFileSync(new URL('./modelDemo.json',import.meta.url)))
test('demo has three held-out sessions',()=>assert.equal(validateReport(demo).testSessions,3))
test('missing model rejected',()=>assert.throws(()=>validateReport({...demo,models:[]})))
test('negative latency rejected',()=>{
 const copy=structuredClone(demo)
 copy.models[0].ms=-1
 assert.throws(()=>validateReport(copy))
})
