import test from 'node:test'
import assert from 'node:assert/strict'
import {followup} from './statusFollowup.mjs'
test('recheck only known readings',()=>{
 for(const q of ['again','දැන් කොහොමද?','ayeth balanna'])assert.equal(followup(q,'temperature'),'temperature')
 assert.equal(followup('again','fan'),'fan status')
})
test('never repeat relay instructions',()=>{
 for(const key of [null,'fan on','constructor'])assert.equal(followup('again',key),null)
 assert.equal(followup('turn fan off','temperature'),'turn fan off')
})
