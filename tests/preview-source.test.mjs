import {test} from 'node:test';import assert from 'node:assert/strict';
import {previewPath} from '../src/editor/previewSource.ts';
import {legacySequence,trimClip,splitClip} from '../src/editor/sequence.ts';
import {changeHistory,undoHistory,redoHistory,emptyDocument} from '../src/subtitles/document.ts';
test('right/left trim and split preserve source references and use same runtime preview through undo redo',()=>{
 const media={path:'C:\\Videolar\\Muçi torpil.mp4',preview:'C:\\cache\\proxy.mp4'};
 const original=legacySequence(media.path,21.78),doc={...emptyDocument(),sequence:original};
 const right=trimClip(original,'source-clip','end',19.78);
 const h=changeHistory({past:[],present:doc,future:[]},{...doc,sequence:right});
 const left=trimClip(right,'source-clip','start',1),split=trimClip(splitClip(left,'source-clip',5,'right'),'right','end',18.78);
 for(const s of [original,right,undoHistory(h).present.sequence,redoHistory(undoHistory(h)).present.sequence,left,split]){
  assert.equal(s.assets[0].path,media.path);assert.equal(previewPath(s.assets[0].path,media),media.preview);
  for(const c of s.clips){assert.equal(c.assetId,'source');assert.ok(Math.abs(c.duration-(c.sourceEnd-c.sourceStart))<1e-8);}
 }
 assert.equal(right.clips[0].sourceStart,0);assert.equal(right.clips[0].timelineStart,0);assert.equal(right.clips[0].duration,19.78);
 assert.equal(left.clips[0].timelineStart,1);assert.equal(split.clips[1].sourceStart,5);
});
test('different library assets and reopened projects without a runtime proxy retain native paths',()=>{
 const media={path:'C:\\v\\a.mp4',preview:'C:\\cache\\a.mp4'};
 assert.equal(previewPath('C:/v/a.mp4',media),media.preview);
 assert.equal(previewPath('C:/v/b.mp4',media),'C:/v/b.mp4');
 assert.equal(previewPath(media.path),media.path);
});
