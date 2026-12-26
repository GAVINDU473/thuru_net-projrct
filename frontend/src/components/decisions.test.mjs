import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults as p} from './twin.mjs'
import {compare} from './decisions.mjs'
test('include off-grid current choice without mutating it',()=>{
 const q={...p,shade:37}
 const {rows,current}=compare(q,15,0)
 assert.equal(rows.length,24)
 assert.deepEqual(rows.find(r=>r.fan&&r.shade===37),current)
 assert.equal(q.shade,37)
})
test('default grid respects both constraints',()=>{
 const {best,rows}=compare(p,15,20)
 assert.equal(rows.length,22)
 assert.ok(best.temp<30&&best.light>=20)
 assert.ok(rows.filter(r=>r.eligible).every(r=>r.kwh>=best.kwh))
})
test('prefer passive when it works',()=>{
 const {best}=compare({...p,start:22,outside:22,light:0},30,0)
 assert.equal(best.fan,false)
 assert.equal(best.shade,0)
})
test('no recommendation for impossible light or heat targets',()=>{
 assert.equal(compare(p,15,61).best,undefined)
 assert.equal(compare({...p,outside:42},15,0).best,undefined)
})
test('threshold equality counts as hot',()=>{
 const {current,best}=compare({...p,start:30,outside:30,light:0},5,0)
 assert.equal(current.hot,5)
 assert.equal(best,undefined)
})
test('cost only uses user-supplied rate',()=>{
 assert.equal(compare(p,15,0).current.price,null)
 assert.equal(compare(p,15,0,50).current.price,15)
 assert.throws(()=>compare(p,15,0,-1))
})
test('unknown fan load blocks ranking',()=>assert.equal(compare({...p,power:0},15,0).best,undefined))
import {scenarioCsv} from './scenarioCsv.mjs'
test('export labels simulated rows and preserves missing prices',()=>{
 const lines=scenarioCsv(compare(p,15,20).rows,p,15,20,null).split('\r\n')
 assert.equal(lines.length,23)
 for(const line of lines.slice(1)){
  const fields=line.split(',')
  assert.equal(fields.length,17)
  assert.equal(fields[0],'simulation')
  assert.equal(fields[15],'')
 }
})
