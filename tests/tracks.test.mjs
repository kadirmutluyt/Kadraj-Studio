import {test} from 'node:test';
import assert from 'node:assert/strict';
import {legacySequence,validateSequence,splitClip,trimClip} from '../src/editor/sequence.ts';
import {insertTrack,transferClip,reorderTrack,cleanAutomaticTracks} from '../src/editor/tracks.ts';
import {emptyDocument,changeHistory,undoHistory,redoHistory} from '../src/subtitles/document.ts';

test('dynamic tracks transfer, order, split trim and JSON/history preserve legacy sources',()=>{
 const original=legacySequence('video.mp4',10);
 let s=insertTrack(original,'video',0,'upper',true);
 s=transferClip(s,'source-clip','upper',0);
 s=splitClip(s,'source-clip',5,'right');s=trimClip(s,'right','start',6);
 s=reorderTrack(s,'upper',1);
 assert.equal(s.clips[1].sourceStart,6);
 assert.equal(validateSequence(JSON.parse(JSON.stringify(s))).tracks[1].id,'upper');
 const before={...emptyDocument(),sequence:original},after={...before,sequence:s};
 const h=changeHistory({past:[],present:before,future:[]},after);
 assert.deepEqual(undoHistory(h).present,before);
 assert.deepEqual(redoHistory(undoHistory(h)).present,after);
 s=transferClip(s,'right','video',6);s=transferClip(s,'source-clip','video',0);
 assert.ok(!s.tracks.some(t=>t.id==='upper'));
 assert.equal(cleanAutomaticTracks(original).tracks.length,3);
});
test('overlapping video uses distinct channels; wrong channel and collisions rejected',()=>{
 const base=legacySequence('video.mp4',10);
 let s=insertTrack(base,'video',0,'other');
 s.clips.push({...s.clips[0],id:'second',timelineStart:10});
 assert.equal(transferClip(s,'second','other',0).clips[1].trackId,'other');
 assert.throws(()=>transferClip(s,'second','audio',10));
 assert.throws(()=>transferClip(s,'second','video',1));
 assert.equal(s.clips[1].timelineStart,10);
});
test('20 50 100 clips retain identity and times across channels',()=>{
 for(const count of [20,50,100]){
  let s=insertTrack(legacySequence('video.mp4',1),'video',0,'upper');
  s.clips=Array.from({length:count},(_,i)=>({...s.clips[0],id:String(i),timelineStart:i}));
  const start=performance.now();
  s=transferClip(s,'0','upper',0);
  assert.equal(s.clips.length,count);assert.equal(s.clips.at(-1).timelineStart,count-1);
  assert.deepEqual(validateSequence(JSON.parse(JSON.stringify(s))),s);
  console.log(`${count} clips track transfer: ${(performance.now()-start).toFixed(2)} ms`);
 }
});
