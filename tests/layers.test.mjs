import {test} from 'node:test';import assert from 'node:assert/strict';
import {legacySequence,addAsset,trimClip,splitClip,validateSequence} from '../src/editor/sequence.ts';
import {placeAsset} from '../src/editor/mediaEditing.ts';import {layered,transformClip,identity,exportIssue,layerRect} from '../src/editor/layers.ts';
test('images have five second placement, extensible duration and persisted transforms',()=>{
 let s=legacySequence('a.mp4',2);s=addAsset(s,{id:'png',kind:'image',path:'alpha.png',duration:5});s=placeAsset(s,'png','video',2);
 const id=s.clips[1].id;assert.equal(s.clips[1].duration,5);s=trimClip(s,id,'end',20);s=transformClip(s,id,{...identity,x:100,scale:.5,opacity:.4});s=splitClip(s,id,8,'right');
 assert.ok(layered(s));assert.equal(s.clips[2].transform.x,100);assert.deepEqual(validateSequence(JSON.parse(JSON.stringify(s))),s);
 assert.throws(()=>transformClip(s,id,{...identity,scale:NaN}));assert.throws(()=>transformClip(s,id,{...identity,opacity:2}));
});

import {emptyDocument,changeHistory,undoHistory,redoHistory} from '../src/subtitles/document.ts';
test('layer detection and history preserve ordinary and transformed projects',()=>{
 let s=legacySequence('a.mp4',4);assert.equal(layered(s),false);
 s=transformClip(s,'source-clip',{...identity});assert.equal(layered(s),false);
 const before={...emptyDocument(),sequence:s};s=transformClip(s,'source-clip',{...identity,x:10});assert.equal(layered(s),true);
 const h=changeHistory({past:[],present:before,future:[]},{...before,sequence:s});
 assert.deepEqual(undoHistory(h).present,before);assert.equal(redoHistory(undoHistory(h)).present.sequence.clips[0].transform.x,10);
 const restored=validateSequence(JSON.parse(JSON.stringify(s)));assert.equal(restored.clips[0].transform.x,10);
 s=legacySequence('a.mp4',4);s.tracks.push({id:'upper',kind:'video',name:'Upper'});s.clips.push({...s.clips[0],id:'other',trackId:'upper',timelineStart:4});assert.equal(layered(s),false);
 s.clips[1].timelineStart=3;assert.equal(layered(s),true);
});

test('export accepts large projects and rejects concurrent visual limits',()=>{
 let s=legacySequence('v.mp4',2);s.tracks.push({id:'top',kind:'video',name:'Top'});s.clips.push({...s.clips[0],id:'top',trackId:'top',transform:{...identity,opacity:.5}});assert.equal(exportIssue(s),undefined);
 s.tracks.push({id:'third',kind:'video',name:'Third'});s.clips.push({...s.clips[0],id:'third',trackId:'third'});assert.match(exportIssue(s),/2 video/);
 s=legacySequence('v.mp4',2);s.clips=Array.from({length:10001},(_,i)=>({...s.clips[0],id:String(i),timelineStart:i*2}));assert.equal(exportIssue(s),undefined);
 assert.deepEqual(layerRect(100,100,'pad',{x:216,y:192,scale:.25,opacity:1}),{width:270,height:270,x:621,y:1017});
});

import {dragTransform,resizeTransform} from '../src/editor/layers.ts';
test('preview gestures snap, bypass with Alt, clamp and preserve opposite corner',()=>{
 assert.equal(dragTransform(identity,4,5,10).x,0);assert.equal(dragTransform(identity,4,5,10,true).x,4);
 assert.equal(dragTransform(identity,1e8,-1e8,0).x,10800);
 const rect=layerRect(108,192,'pad',identity);
 for(let i=0;i<4;i++){const t=resizeTransform(identity,rect,i,(i%2?1:-1)*108,(i>1?1:-1)*192);assert.ok(Math.abs(t.scale-1.1)<1e-8);const r=layerRect(108,192,'pad',t);assert.ok(Math.abs((i%2?r.x:r.x+r.width)-(i%2?rect.x:rect.x+rect.width))<1e-7);}
 const s=legacySequence('test.mp4',2),m=transformClip(s,s.clips[0].id,dragTransform(identity,100,200,0));const h=changeHistory({past:[],present:{...emptyDocument(),sequence:s},future:[]},{...emptyDocument(),sequence:m});assert.equal(h.past.length,1);assert.deepEqual(redoHistory(undoHistory(h)).present.sequence,m);assert.deepEqual(validateSequence(JSON.parse(JSON.stringify(m))),m);
});

import {relinkAsset} from '../src/editor/sequence.ts';
test('relink preserves identity, edits and source offsets and rejects incompatible files',()=>{
 let s=legacySequence('missing.mp4',4);s=trimClip(s,'source-clip','start',1);s=transformClip(s,'source-clip',{...identity,x:50});
 const next=relinkAsset(s,'source',{path:'replacement.mp4',kind:'video',duration:5});assert.deepEqual(next.clips,s.clips);assert.equal(next.assets[0].id,'source');assert.equal(s.assets[0].path,'missing.mp4');assert.deepEqual(validateSequence(JSON.parse(JSON.stringify(next))),next);
 assert.throws(()=>relinkAsset(s,'source',{path:'short.mp4',kind:'video',duration:2}));assert.throws(()=>relinkAsset(s,'source',{path:'wrong.wav',kind:'audio',duration:5}));
});
