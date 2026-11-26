import {test} from 'node:test';import assert from 'node:assert/strict';
import {legacySequence,addAsset} from '../src/editor/sequence.ts';
import {editMedia,placeAsset,removeItem,mediaId} from '../src/editor/mediaEditing.ts';
test('drop validates channel and collision; drag and trim clamp; captions unchanged',()=>{
 let s=legacySequence('source.mp4',4);s=addAsset(s,{id:'audio',path:'ses.wav',kind:'audio',duration:8});
 assert.throws(()=>placeAsset(s,'audio','video',0));assert.throws(()=>placeAsset(s,'source','video',2));
 s=placeAsset(s,'audio','audio',0);
 const doc={version:1,grouping:3,cues:[{id:'caption',text:'Muçi',start:1,end:2,words:[]}],sequence:s};
 const moved=editMedia(doc,mediaId('source-clip'),'move',-10);assert.equal(moved.sequence.clips[0].timelineStart,0);
 const trimmed=editMedia(doc,mediaId('source-clip'),'start',1);assert.equal(trimmed.sequence.clips[0].sourceStart,1);assert.deepEqual(trimmed.cues,doc.cues);
 assert.equal(removeItem(doc,mediaId('source-clip')).sequence.clips.length,1);assert.deepEqual(removeItem(doc,mediaId('source-clip')).cues,doc.cues);
});
