import test from 'node:test'
import assert from 'node:assert/strict'
import {followup} from './statusFollowup.mjs'
test('temperature comparison is scoped to temperature only',()=>{
 for(const q of ['Is that high?', 'ඒක වැඩිද', 'eka wadida']){
   assert.equal(followup(q,'temperature'),'compare current temperature with crop maximum')
   for(const other of [null,'water','fan'])assert.equal(followup(q,other),null)
 }
})
import {compareReading} from './statusFollowup.mjs'
test('only compare available readings with verified profile limits',()=>{
 const plan={profile_verified:true,climate:{temp_max_c:30}}
 const reading={topic:'temperature',temperature_c:32,available:true,message_en:'T',message_si:'T'}
 assert.match(compareReading(reading,plan).message_en,/Above/)
 assert.match(compareReading({...reading,temperature_c:30},plan).message_en,/At or below/)
 assert.match(compareReading(reading,null).message_en,/No verified/)
 assert.equal(compareReading({...reading,available:false},plan).message_en,'T')
})
