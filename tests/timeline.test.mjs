import {test} from 'node:test';import assert from 'node:assert/strict';
import {editTimeline,zoomAt,timeAt} from '../src/editor/timeline.ts';
import {fromRecognition,changeHistory,undoHistory,redoHistory} from '../src/subtitles/document.ts';
function make(){return fromRecognition([{id:'a',start:2,end:4,text:'Arda Güler'},{id:'b',start:8,end:10,text:'İlkay Gündoğan'}],[{text:'Arda',start:2,end:3},{text:'Güler',start:3,end:4},{text:'İlkay',start:8,end:9},{text:'Gündoğan',start:9,end:10}]);}
test('timeline move clamps to video and neighbours and shifts word times',()=>{const d=make(),id=d.cues[0].id;const left=editTimeline(d,id,'move',-9,20);assert.equal(left.cues[0].start,0);assert.equal(left.cues[0].end,2);assert.equal(left.cues[0].words[1].start,1);const right=editTimeline(d,id,'move',90,20);assert.equal(right.cues[0].end,8);assert.equal(right.cues[0].text,'Arda Güler');assert.equal(d.cues[0].start,2);});
test('resize never inverts duration or overlaps; style and unknown times survive',()=>{const d=make(),id=d.cues[0].id;d.cues[0].style={color:'#FFD700'};d.cues[0].words[0].start=null;const a=editTimeline(d,id,'start',90,20);assert.ok(a.cues[0].end-a.cues[0].start>=.039999);assert.equal(a.cues[0].words[0].start,null);assert.deepEqual(a.cues[0].style,d.cues[0].style);assert.equal(editTimeline(d,id,'end',90,20).cues[0].end,8);assert.equal(editTimeline(d,d.cues[1].id,'end',90,20).cues[1].end,20);assert.equal(editTimeline(d,id,'move',NaN,20),d);});
test('gesture can commit once and roundtrip through undo redo and JSON autosave',()=>{const d=make(),id=d.cues[0].id;let h={past:[],present:d,future:[]};for(let i=1;i<30;i++)editTimeline(d,id,'move',i/100,20);const next=editTimeline(d,id,'move',1,20);h=changeHistory(h,next);assert.equal(h.past.length,1);assert.deepEqual(undoHistory(h).present,d);assert.deepEqual(redoHistory(undoHistory(h)).present,next);assert.deepEqual(JSON.parse(JSON.stringify(next)),next);});
test('zoom preserves mouse time except at content boundaries; seek clamps',()=>{const z=zoomAt(40,80,300,200,900,60);assert.equal((300+200)/40,(z.scroll+200)/z.scale);assert.equal(zoomAt(40,.001,300,200,900,60).scale,15);assert.equal(timeAt(500,100,300,40,60),17.5);assert.equal(timeAt(-100,0,0,40,60),0);assert.equal(timeAt(9000,0,0,40,60),60);});

test('selection without drag never snaps fractional original timing',()=>{const d=make();d.cues[0].start=2.345;assert.equal(editTimeline(d,d.cues[0].id,'move',0,20),d);});

test('magnetic snapping uses nearby boundaries and playhead without mutating document',async()=>{
 const {snapDelta}=await import('../src/editor/timeline.ts');
 const doc={cues:[{id:'a',start:2,end:4},{id:'b',start:8,end:10}]};
 assert.ok(Math.abs(snapDelta(doc,'a','move',3.96,0,20,.1)-4)<1e-9);
 assert.ok(Math.abs(snapDelta(doc,'a','end',.96,5,20,.1)-1)<1e-9);
 assert.equal(snapDelta(doc,'a','move',1,0,20,.1),1);
 assert.equal(doc.cues[0].start,2);
});
