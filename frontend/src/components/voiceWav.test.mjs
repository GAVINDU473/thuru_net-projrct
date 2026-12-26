import test from 'node:test'
import assert from 'node:assert/strict'
import {pcm} from './voiceWav.mjs'
test('mono WAV size, sample rate and clipped samples',()=>{
  const samples=new Float32Array(16000)
  samples.set([-2,2])
  const b=Buffer.from(pcm(samples))
  assert.equal(b.length,32044)
  assert.equal(b.readUInt32LE(24),16000)
  assert.equal(b.readUInt16LE(22),1)
  assert.equal(b.readInt16LE(44),-32768)
  assert.equal(b.readInt16LE(46),32767)
})
test('reject short or oversized audio',()=>{
  for(const n of [3199,256001]) assert.throws(()=>pcm(new Float32Array(n)))
})
