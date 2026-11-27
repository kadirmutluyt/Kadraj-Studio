import {test} from 'node:test';import assert from 'node:assert/strict';
import {PlaybackClock,preparePlayback} from '../src/editor/playback.ts';
import {legacySequence,splitClip} from '../src/editor/sequence.ts';
test('clock pauses during buffering, clamps seeks, stops at end and restarts',()=>{
 const c=new PlaybackClock(5);c.play(100);c.tick(1100);assert.equal(c.time,1);
 c.tick(3100,false);assert.equal(c.time,1);c.tick(4100);assert.equal(c.time,2);
 c.pause();c.tick(10000);assert.equal(c.time,2);c.seek(-1);assert.equal(c.time,0);
 c.play(10000);c.tick(16000);assert.equal(c.time,5);assert.equal(c.playing,false);
 c.play(17000);assert.equal(c.time,0);
});
test('split offsets and gaps resolve on one clock; overlapping video layers are explicit errors',()=>{
 const s=splitClip(legacySequence('v.mp4',5),'source-clip',2,'right');
 s.clips[1].timelineStart=3;const plan=preparePlayback(s);
 assert.deepEqual(plan.resolve(2.5),[]);assert.equal(plan.resolve(3)[0].sourceTime,2);
 s.tracks.push({id:'v2',kind:'video',name:'Second video'});s.clips.push({...s.clips[0],id:'overlap',trackId:'v2'});
 assert.throws(()=>preparePlayback(s),/birden fazla video/);
});
