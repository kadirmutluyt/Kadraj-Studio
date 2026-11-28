import {test} from 'node:test';import assert from 'node:assert/strict';
import {legacySequence,addAsset,trimClip,splitClip,validateSequence} from '../src/editor/sequence.ts';
import {placeAsset} from '../src/editor/mediaEditing.ts';import {layered,transformClip,identity} from '../src/editor/layers.ts';
test('images have five second placement, extensible duration and persisted transforms',()=>{
 let s=legacySequence('a.mp4',2);s=addAsset(s,{id:'png',kind:'image',path:'alpha.png',duration:5});s=placeAsset(s,'png','video',2);
 const id=s.clips[1].id;assert.equal(s.clips[1].duration,5);s=trimClip(s,id,'end',20);s=transformClip(s,id,{...identity,x:100,scale:.5,opacity:.4});s=splitClip(s,id,8,'right');
 assert.ok(layered(s));assert.equal(s.clips[2].transform.x,100);assert.deepEqual(validateSequence(JSON.parse(JSON.stringify(s))),s);
 assert.throws(()=>transformClip(s,id,{...identity,scale:NaN}));assert.throws(()=>transformClip(s,id,{...identity,opacity:2}));
});

import {emptyDocument,changeHistory,undoHistory,redoHistory} from '../src/subtitles/document.ts';
test('ordinary sequences and identity transforms remain exportable; actual transforms and overlaps do not',()=>{
 let s=legacySequence('a.mp4',4);assert.equal(layered(s),false);
 s=transformClip(s,'source-clip',{...identity});assert.equal(layered(s),false);
 const before={...emptyDocument(),sequence:s};s=transformClip(s,'source-clip',{...identity,x:10});assert.equal(layered(s),true);
 const h=changeHistory({past:[],present:before,future:[]},{...before,sequence:s});
 assert.deepEqual(undoHistory(h).present,before);assert.equal(redoHistory(undoHistory(h)).present.sequence.clips[0].transform.x,10);
 const restored=validateSequence(JSON.parse(JSON.stringify(s)));assert.equal(restored.clips[0].transform.x,10);
 s=legacySequence('a.mp4',4);s.tracks.push({id:'upper',kind:'video',name:'Upper'});s.clips.push({...s.clips[0],id:'other',trackId:'upper',timelineStart:4});assert.equal(layered(s),false);
 s.clips[1].timelineStart=3;assert.equal(layered(s),true);
});
