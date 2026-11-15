import {test} from 'node:test';import assert from 'node:assert/strict';
import {auditDocument} from '../src/subtitles/timing.ts';
import {fromRecognition,editText,regroupDocument,timeCue} from '../src/subtitles/document.ts';
import {TaskManager} from '../src/tasks/store.ts';
test('invalid blocks remain editable; only valid blocks are export candidates',()=>{
 const doc=fromRecognition([{id:'a',start:0,end:1,text:'İlkay Gündoğan'},{id:'b',start:.5,end:1.5,text:'Arda Güler'},{id:'c',start:2,end:3,text:'Vinícius Júnior'}],[]);
 const audit=auditDocument(doc,4);assert.equal(audit.valid.length,2);assert.equal(audit.document.cues.length,3);assert.equal(audit.issues[0].cueId,doc.cues[1].id);
 assert.throws(()=>regroupDocument(doc,2));assert.equal(doc.cues[1].text,'Arda Güler');
 const blank=editText(doc,doc.cues[0].id,'');assert.ok(auditDocument(blank).issues.some(i=>i.message.includes('boş')));
});
test('tiny timing corrections preserve text and invalid zero interval can be edited',()=>{
 const doc=fromRecognition([{id:'a',start:0,end:1,text:'Arda'},{id:'b',start:.995,end:2.005,text:'Güler'}],[]);
 const checked=auditDocument(doc,2);assert.equal(checked.valid[1].start,1);assert.equal(checked.valid[1].end,2);assert.equal(checked.valid[1].text,'Güler');assert.equal(doc.cues[1].start,.995);
 const zero=fromRecognition([{id:'a',start:0,end:0,text:'İlkay'}],[]);assert.equal(timeCue(zero,zero.cues[0].id,0,1,2).cues[0].words[0].start,null);
});
test('partial results generate one warning; no timed cues is an error not success',async()=>{
 for(const [data,kind] of [[{status:'needs_review',cues:[{text:'Arda'}]},'warning'],[{status:'failed',cues:[]},'error'],[{cues:[]},'error']]){
  const manager=new TaskManager(async()=>data);await manager.run({action:'transcribe'});
  assert.equal(manager.getSnapshot().notices.length,1);assert.equal(manager.getSnapshot().notices[0].kind,kind);
 }
});
