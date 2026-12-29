import test from 'node:test'
import assert from 'node:assert/strict'
import {rule,condition,compile,preview,fromDraft} from './expoRules.mjs'
const sample={temperature:30,lux:45000}
test('paired fan thresholds preserve the dead band',()=>{
 const rows=[['>',30,'ON'],['<',25,'OFF']].map(([operator,threshold,action])=>fromDraft({operator,threshold,action,device:'Y0_FAN',sensor:'Temperature'}))
 const program=compile(rows)
 assert.equal(preview(program,sample).fan,'HOLD')
 assert.equal(preview(program,{...sample,temperature:31}).fan,'ON')
 assert.equal(preview(program,{...sample,temperature:24}).fan,'OFF')
})
test('nested AND OR NOT and ELSE survive JSON',()=>{
 const r=rule('lux',40000)
 r.no='OPEN'
 r.when={op:'AND',left:r.when,right:{op:'OR',left:condition('temperature',40),right:{op:'NOT',child:condition('temperature',33)}}}
 const ast=JSON.parse(JSON.stringify(compile([r])))
 assert.equal(preview(ast,sample).shade,'CLOSE')
 assert.equal(preview(ast,{...sample,temperature:36}).shade,'OPEN')
})
test('conflict only at equality or away from preview is rejected',()=>{
 const a=rule('temperature',10),b={...rule('temperature',10),yes:'OFF'}
 a.when.op='>='
 b.when.op='<='
 assert.throws(()=>compile([a,b]),/Conflicting/)
})
test('no unknown outputs, blank values or dynamic code',()=>{
 for(const x of [null,'',NaN,Infinity,-50])assert.throws(()=>compile([rule('temperature',x)]))
 assert.throws(()=>compile([rule('temperature',20,'pump')]))
 assert.throws(()=>preview(compile([rule('lux',5)]),{...sample,lux:null}))
})
test('digital LDR is independent of lux and cannot infer light from absent data',()=>{
 const a=rule('digital')
 const b={...a,when:{...a.when,op:'DARK'},yes:'OPEN'}
 const ast=compile([a,b])
 assert.equal(preview(ast,{digital:'BRIGHT'}).shade,'CLOSE')
 assert.equal(preview(ast,{digital:'DARK'}).shade,'OPEN')
 assert.throws(()=>preview(ast,{lux:50000}))
 assert.throws(()=>compile([a,{...b,when:a.when}]))
})
