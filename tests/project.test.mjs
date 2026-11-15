import {test} from 'node:test';import assert from 'node:assert/strict';
import {validateProject,LatestWriter} from '../src/subtitles/project.ts';
import {fromRecognition,editText,regroupDocument} from '../src/subtitles/document.ts';
test('reopened project preserves edited text, time, style and grouping',()=>{
 let doc=fromRecognition([{id:'x',text:'Arda Guler',start:0,end:1}],[{text:'Arda',start:0,end:.5},{text:'Guler',start:.5,end:1}]);doc=editText(doc,doc.cues[0].id,'Arda Güler');doc.cues[0].style={color:'#FFFFFF',italic:true};doc=regroupDocument(doc,1);
 const saved={format:'kadraj-project',version:1,updatedAt:new Date().toISOString(),document:doc,media:{path:'C:\\source.mp4'},settings:{fit:'pad',wordsPerBlock:1},effects:[],script:'Arda Güler'};
 const restored=validateProject(JSON.parse(JSON.stringify(saved)));assert.deepEqual(restored,saved);
 assert.equal(validateProject({...saved,document:{...doc,cues:[{...doc.cues[0],end:-1}]}}).document.cues[0].end,-1); // retain editable invalid block; export audit blocks it
 assert.throws(()=>validateProject({...saved,effects:[{type:'unknown'}]}));
});
test('autosave coalesces edits while writing and retries after errors',async()=>{
 const writes=[];let release;const writer=new LatestWriter(async data=>{writes.push(data);if(data===1)await new Promise(r=>release=r);});
 writer.set(1);const pending=writer.flush();await Promise.resolve();writer.set(2);writer.set(3);assert.equal(writer.flush(),pending);release();await pending;assert.deepEqual(writes,[1,3]);
 await writer.flush();writer.set(4);await writer.flush();assert.deepEqual(writes,[1,3,4]);
 let fail=true;const retry=new LatestWriter(async()=>{if(fail)throw Error('disk');});retry.set('important');await assert.rejects(retry.flush());fail=false;await retry.flush();
});
