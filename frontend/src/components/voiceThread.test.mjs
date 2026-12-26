import test from 'node:test'
import assert from 'node:assert/strict'
import {appendTurn,activeReview} from './voiceThread.mjs'
test('history never carries relay permission',()=>{
 const data={requires_confirmation:true,channel:0,state:true,owner:'a',seq:1}
 assert.ok(activeReview(data,'a',1))
 assert.ok(!activeReview(appendTurn([],'a',1,'fan on',data)[0],'a',1))
 assert.ok(!activeReview(data,'b',1))
 assert.ok(!activeReview(data,'a',2))
})
test('only last twelve replies for current site',()=>{
 let h=[]
 for(let i=0;i<15;i++)h=appendTurn(h,'a',i,'status',{})
 assert.equal(h.length,12)
 assert.equal(h[0].seq,3)
 assert.equal(appendTurn(h,'b',16,'status',{}).length,1)
})
