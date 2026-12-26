import test from 'node:test'
import assert from 'node:assert/strict'
import {micLocale,speechChoices} from './speechInput.mjs'
test('default to Sinhala and preserve explicit English',()=>{
 assert.equal(micLocale(null),'si-LK')
 assert.equal(micLocale('en-US'),'en-US')
 assert.equal(micLocale('si-LK'),'si-LK')
})
test('preserve first transcript and unique alternatives without splicing commands',()=>{
 assert.deepEqual(speechChoices([{transcript:' පංකාව '},{transcript:'පංකාව'},{transcript:'ෆෑන්'}]),['පංකාව','ෆෑන්'])
 assert.deepEqual(speechChoices([{transcript:' '}]),[])
})
