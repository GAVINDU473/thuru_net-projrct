import test from 'node:test'
import assert from 'node:assert/strict'
import {score,totals,exportRows,inspect} from './studyMetrics.mjs'
test('preserve Sinhala marks, negations and decimal differences',()=>{
 assert.equal(score('Fan එක දාන්න!','fan එක දාන්න').exact,1)
 assert.equal(score('දාන්න එපා','දාන්න').edits,1)
 assert.equal(score('30.5','305').charEdits,1)
 assert.equal(score('ක','කි').exact,0)
 assert.throws(()=>score('???','word'))
})
test('pooled errors count failed recognitions and separate language and engine',()=>{
 const row={language:'Mixed',engine:'auto',...score('a b c','a b c')}
 const g=totals([row,{...row,failure:'no speech',...score('a','')},{...row,engine:'en'},{...row,language:'English'}])
 assert.equal(g.length,3)
 assert.equal(g[0].wer,.25)
 assert.equal(g[0].failed,1)
 assert.equal(score('a','a b c').edits,2)
})
test('CSV escapes quotes and spreadsheet expressions',()=>{
 assert.ok(exportRows([{heard:' =x"'}]).includes('"\' =x"""'))
})
test('sensor screening checks last sample against only earlier readings',()=>{
 const run=a=>inspect(a.map(temperature=>({temperature})))
 const a=Array(8).fill(25)
 assert.match(run([...a,31]).flag,/Unusual/)
 assert.match(run([...a,25]).flag,/Unchanged/)
 assert.match(run([...a,null]).flag,/Need/)
 assert.equal(run([0,null]).missing,1)
 assert.match(run([...a,26]).flag,/No jump/)
})
import {nextFailure} from './studyMetrics.mjs'
test('backtest predicts before observing next acknowledgement',()=>{
 const ok=Array(8).fill({ok:true})
 assert.equal(nextFailure([]),null)
 assert.equal(nextFailure(ok).brier,null)
 const r=nextFailure([...ok,{ok:false}])
 assert.equal(r.risk,.2)
 assert.equal(r.brier,.81)
})
