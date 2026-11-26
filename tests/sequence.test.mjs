import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {legacySequence,validateSequence,addAsset,addClip,moveClip,trimClip,splitClip,volumeClip,deleteClip,compileSequence,supportsLegacyPlayback} from '../src/editor/sequence.ts';
import {emptyDocument,changeHistory,undoHistory,redoHistory,regroupDocument,fromRecognition} from '../src/subtitles/document.ts';
import {validateProject,LatestWriter} from '../src/subtitles/project.ts';
const make=()=>{
 let s=legacySequence('C:\\media\\İlkay.mp4',10);
 s=addAsset(s,{id:'second',path:'C:\\media\\Muçi.mp4',kind:'video',duration:8});
 s=addClip(s,{id:'second',assetId:'second',trackId:'video',timelineStart:10,sourceStart:1,sourceEnd:6,duration:5,volume:1});
 s=addAsset(s,{id:'music',path:'C:\\media\\ses.wav',kind:'audio',duration:30});
 return addClip(s,{id:'music',assetId:'music',trackId:'audio',timelineStart:0,sourceStart:4,sourceEnd:19,duration:15,volume:.4});
};
test('two-video cut uses one clock and resolves source offsets and audio gain',()=>{
 const s=make(),resolve=compileSequence(s);
 assert.equal(resolve(9.999).find(v=>v.asset.kind==='video').clipId,'source-clip');
 const active=resolve(10);assert.equal(active.length,2);
 assert.equal(active[0].clipId,'second');assert.equal(active[0].sourceTime,1);
 assert.equal(active[1].sourceTime,14);assert.equal(active[1].volume,.4);
 assert.deepEqual(resolve(15),[]);assert.deepEqual(resolve(-1),[]);
 assert.equal(supportsLegacyPlayback(s,'C:\\media\\İlkay.mp4'),false);
 assert.equal(supportsLegacyPlayback(legacySequence('a.mp4',10),'a.mp4'),true);
});
test('split and trim preserve source mapping; collisions and wrong tracks are rejected atomically',()=>{
 const s=make(),before=JSON.stringify(s),cut=splitClip(s,'second',12,'right');
 assert.equal(compileSequence(cut)(12)[0].sourceTime,3);
 const trimmed=trimClip(cut,'right','start',4);
 assert.equal(trimmed.clips.find(c=>c.id==='right').timelineStart,13);
 assert.equal(trimClip(trimmed,'right','end',5).clips.find(c=>c.id==='right').duration,1);
 assert.throws(()=>moveClip(s,'second',9));assert.throws(()=>moveClip(s,'second',10,'audio'));
 assert.throws(()=>trimClip(s,'second','end',9));assert.throws(()=>splitClip(s,'second',10));
 assert.throws(()=>volumeClip(s,'music',NaN));assert.throws(()=>volumeClip(s,'music',2));
 assert.equal(volumeClip(s,'music',0).clips.at(-1).volume,0);
 assert.equal(deleteClip(s,'second').clips.length,2);assert.equal(JSON.stringify(s),before);
});
test('common document undo/redo and regroup retain media and exact subtitle times',()=>{
 const doc={...fromRecognition([{id:'s',text:'Muçi gol!',start:1,end:2}],[{text:'Muçi',start:1,end:1.5},{text:'gol!',start:1.5,end:2}]),sequence:make()};
 const next={...doc,sequence:splitClip(doc.sequence,'second',12,'right')};
 const h=changeHistory({past:[],present:doc,future:[]},next);
 assert.deepEqual(undoHistory(h).present,doc);assert.deepEqual(redoHistory(undoHistory(h)).present,next);
 assert.deepEqual(next.cues,doc.cues);assert.deepEqual(regroupDocument(next,1).sequence,next.sequence);
});
test('project auto-save disk roundtrip supports legacy and extended projects',async()=>{
 const old={format:'kadraj-project',version:1,updatedAt:new Date().toISOString(),document:emptyDocument(),media:{path:'a.mp4'},settings:{fit:'pad',wordsPerBlock:3},effects:[],script:''};
 assert.deepEqual(validateProject(JSON.parse(JSON.stringify(old))),old);
 const current={...old,document:{...old.document,sequence:make()}};
 await mkdir('test-output/sequence',{recursive:true});
 const writer=new LatestWriter(p=>writeFile('test-output/sequence/project.json',JSON.stringify(p)));
 writer.set(current);await writer.flush();
 assert.deepEqual(validateProject(JSON.parse(await readFile('test-output/sequence/project.json','utf8'))),current);
 assert.throws(()=>validateProject({...current,document:{...current.document,sequence:{...make(),version:2}}}));
});
test('invalid references, inconsistent duration and overlapping lanes cannot load',()=>{
 const s=make();
 for(const patch of [{assetId:'missing'},{duration:999},{timelineStart:-1},{sourceStart:-1},{volume:Infinity}])assert.throws(()=>validateSequence({...s,clips:[{...s.clips[0],...patch}]}));
 assert.throws(()=>validateSequence({...s,assets:[...s.assets,s.assets[0]]}));
 assert.throws(()=>validateSequence({...s,clips:[...s.clips,{...s.clips[0],id:'overlap'}]}));
});
test('10000 clip resolver selects bounded active clips without frame caches',()=>{
 const s=legacySequence('long.mp4',20000);s.clips=Array.from({length:10000},(_,i)=>({...s.clips[0],id:String(i),timelineStart:i*2,sourceStart:i*2,sourceEnd:i*2+1,duration:1}));
 const resolve=compileSequence(s);
 for(let i=0;i<10000;i+=7){assert.equal(resolve(i*2)[0].sourceTime,i*2);assert.deepEqual(resolve(i*2+1),[]);}
});
