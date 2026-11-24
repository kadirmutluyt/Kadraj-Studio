import {test} from 'node:test';import assert from 'node:assert/strict';
import {fromRecognition,editText,regroupDocument,estimateTimes,splitCue,mergeCue,deleteCue,timeCue,changeHistory,undoHistory,redoHistory} from '../src/subtitles/document.ts';
import {animationState} from '../src/subtitles/layout.ts';
const make=()=>fromRecognition([{id:'a',start:0,end:3,text:'Arda Guler gol!'}],[{start:0,end:1,text:'Arda'},{start:1,end:2,text:'Guler'},{start:2,end:3,text:'gol!'}]);
test('Turkish names and edited tokens survive every grouping and disk JSON roundtrip',()=>{
  let doc=make();doc=editText(doc,doc.cues[0].id,'İlkay Gündoğan gol!');
  for(const n of [1,2,3,4,5,'auto']){const result=regroupDocument(JSON.parse(JSON.stringify(doc)),n);assert.equal(result.cues.map(c=>c.text).join(' '),'İlkay Gündoğan gol!');assert.deepEqual(result.cues.flatMap(c=>c.words).map(w=>[w.start,w.end]),[[0,1],[1,2],[2,3]]);}
});
test('animation timing uses speed and clamps to short cue duration',()=>{
 const s={animation:'fade',animationDuration:1,animationSpeed:2,animationIntensity:.5};
 assert.equal(animationState(s,.25,0).alpha,.5);assert.equal(animationState(s,.05,0,.1).alpha,.5);
 assert.equal(animationState({...s,animation:'pop'},0,0).scale,.5);
 assert.equal(animationState({...s,animation:'slide'},0,0).offset,100);
});
test('ambiguous edits stay intact until explicit estimated timing choice',()=>{
  let doc=make();doc=editText(doc,doc.cues[0].id,'Vinícius Júnior harika gol attı!');const saved=JSON.stringify(doc);
  assert.throws(()=>regroupDocument(doc,2));assert.equal(JSON.stringify(doc),saved);
  doc=regroupDocument(estimateTimes(doc),2);assert.equal(doc.cues.map(c=>c.text).join(' '),'Vinícius Júnior harika gol attı!');assert.ok(doc.cues.every(c=>c.words.every(w=>w.estimated)));
});
test('split merge and history preserve words times and styles',()=>{
  const original=make();original.cues[0].style={color:'#FFFFFF'};
  const split=splitCue(original,original.cues[0].id,1),merged=mergeCue(split,split.cues[0].id);assert.equal(merged.cues[0].text,original.cues[0].text);assert.deepEqual(merged.cues[0].words,original.cues[0].words);
  let h={past:[],present:original,future:[]};h=changeHistory(h,split);h=changeHistory(h,merged);h=undoHistory(h);assert.deepEqual(h.present,split);h=redoHistory(h);assert.deepEqual(h.present,merged);
});

test('estimated words remain editable, isolated on regroup, persisted and deletable with undo',()=>{
 const words=[{text:'İlkay',start:0,end:1},{text:'Gündoğan’ın',start:1,end:2,estimated:true},{text:'golü!',start:2,end:3}];
 let doc=fromRecognition([{id:'a',start:0,end:3,text:words.map(w=>w.text).join(' ')}],words);
 doc=regroupDocument(JSON.parse(JSON.stringify(doc)),3);
 assert.equal(doc.cues.length,3);const c=doc.cues[1];assert.equal(c.words[0].estimated,true);
 doc=timeCue(doc,c.id,1.1,1.9,3);assert.equal(doc.cues[1].words[0].start,1.1);
 doc=editText(doc,c.id,'Ronaldo’nun');assert.equal(doc.cues[1].words[0].estimated,true);
 const h=changeHistory({past:[],present:doc,future:[]},deleteCue(doc,c.id));
 assert.equal(h.present.cues.length,2);assert.deepEqual(undoHistory(h).present,doc);assert.equal(redoHistory(undoHistory(h)).present.cues.length,2);
});
