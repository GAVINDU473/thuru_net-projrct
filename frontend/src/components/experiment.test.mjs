import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {evaluate} from './experiment.mjs'
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8').trim()
const csv=read('./synthetic.csv')
test('match every Python forecast',()=>{
 const run=evaluate(csv,30)
 const expected=read('../../../research/demo_results/predictions.csv').split('\n').slice(1)
 assert.equal(run.n,1320)
 assert.equal(run.model.mae.toFixed(3),'0.686')
 run.sessions.flatMap(s=>s.data).forEach((r,i)=>{
   const fields=expected[i].split(',')
   assert.equal(r.actual,+fields[2])
   assert.equal(r.baseline,+fields[3])
   assert.ok(Math.abs(r.trend-fields[4])<1e-9)
 })
})
test('reject gaps',()=>assert.throws(()=>evaluate(csv.replace('00:02:00','00:03:00'),30),/row/))
test('reject short input',()=>assert.throws(()=>evaluate(csv.split('\n').slice(0,11).join('\n'),30)))
test('reject invalid limit',()=>assert.throws(()=>evaluate(csv,NaN)))
