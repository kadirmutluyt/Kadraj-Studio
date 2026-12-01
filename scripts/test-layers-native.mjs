// Run tests/tauri-layers.json with WebView2 debugging port 9231.
// Fixtures: node scripts/test-gpu-preview.mjs layer-preview
import {resolve} from 'node:path';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
let page;
for(let i=0;i<100;i++){
 try{page=(await(await fetch('http://127.0.0.1:9231/json')).json()).find(p=>p.url.includes('layer-preview'));if(page)break;}catch{}
 await new Promise(r=>setTimeout(r,100));
}
if(!page)throw Error('Native test window not ready');
const ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
let id=0;const pending=new Map();
ws.onmessage=e=>{const v=JSON.parse(e.data);if(pending.has(v.id)){pending.get(v.id)(v);pending.delete(v.id);}};
const evaluate=expression=>new Promise(r=>{const key=++id;pending.set(key,r);ws.send(JSON.stringify({id:key,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));});
try{
 for(let i=0;i<100;i++){const ready=await evaluate('typeof window.setupNative');if(ready.result.result.value==='function')break;await new Promise(r=>setTimeout(r,100));}
 const paths=['test-output/playback/red.mp4','test-output/playback/blue.mp4','test-output/layer-preview/alpha.png'].map(p=>resolve(p));
 const setup=await evaluate('window.setupNative('+JSON.stringify(paths)+')');if(setup.result.exceptionDetails)throw Error(JSON.stringify(setup));
 const result=await evaluate('window.runTests()');if(result.result.exceptionDetails)throw Error(JSON.stringify(result));
 await evaluate('window.resetMouse();window.layer.transport.current.seek(.5)');
 await new Promise(r=>setTimeout(r,400));
 const bounds=(await evaluate("(()=>{const r=document.querySelector('svg').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()" )).result.result.value;
 const mouse=(type,x,y)=>new Promise(r=>{const key=++id;pending.set(key,r);ws.send(JSON.stringify({id:key,method:'Input.dispatchMouseEvent',params:{type,x:bounds.x+x,y:bounds.y+y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1}}));});
 await mouse('mousePressed',135,240);await mouse('mouseMoved',162,264);await new Promise(r=>setTimeout(r,100));
 let state=(await evaluate('({s:window.mouseState,n:window.mouseCommits})')).result.result.value;
 if(state.s.selected!=='png'||state.n!==0||Math.abs(state.s.draft.value.x-108)>1)throw Error('Selection/draft failed '+JSON.stringify(state));
 await mouse('mouseReleased',162,264);await new Promise(r=>setTimeout(r,100));
 state=(await evaluate('({s:window.mouseState,n:window.mouseCommits})')).result.result.value;
 if(state.n!==1||state.s.sequence.clips[2].transform.y!==96)throw Error('Single commit failed');
 const handle=(await evaluate("(()=>{const r=document.querySelectorAll('[data-corner]')[3].getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()" )).result.result.value;
 await mouse('mousePressed',handle.x-bounds.x,handle.y-bounds.y);await mouse('mouseMoved',handle.x-bounds.x+20,handle.y-bounds.y+30);await mouse('mouseReleased',handle.x-bounds.x+20,handle.y-bounds.y+30);await new Promise(r=>setTimeout(r,100));
 state=(await evaluate('({s:window.mouseState,n:window.mouseCommits})')).result.result.value;
 if(state.n!==2||state.s.sequence.clips[2].transform.scale<=.5)throw Error('Resize failed');
 await evaluate('window.resetMouse()');await new Promise(r=>setTimeout(r,200));
 await mouse('mousePressed',135,150);await mouse('mouseMoved',145,160);await mouse('mouseReleased',145,160);await new Promise(r=>setTimeout(r,100));
 state=(await evaluate('window.mouseState')).result.result.value;if(state.selected!=='blue'||state.sequence.clips[1].transform.x!==40)throw Error('Transparent hit/video drag failed');
 await evaluate("window.resetMouse();document.querySelector('svg').parentElement.style.width='135px';document.querySelector('svg').parentElement.style.height='240px'");await new Promise(r=>setTimeout(r,200));
 await mouse('mousePressed',67.5,120);await mouse('mouseMoved',81,132);await mouse('mouseReleased',81,132);await new Promise(r=>setTimeout(r,100));
 state=(await evaluate('window.mouseState')).result.result.value;if(state.sequence.clips[2].transform.x!==108)throw Error('Resized preview coordinates failed');
 await evaluate("document.querySelector('svg').parentElement.style.width='270px';document.querySelector('svg').parentElement.style.height='480px'");
 console.log('Native pointer selection, move, resize, deferred single commit passed');
 await evaluate('window.resetMouse()');
 await evaluate('window.installShortcuts()');
 const key=(key,code)=>new Promise(r=>{const n=++id;pending.set(n,r);ws.send(JSON.stringify({id:n,method:'Input.dispatchKeyEvent',params:{type:'keyDown',key,code}}));});
 await key(' ','Space');await key('w','KeyW');let shortcut=(await evaluate('window.shortcutState')).result.result.value;if(!shortcut.playing||shortcut.sequence.clips.length!==2)throw Error('Native shortcuts failed');
 await evaluate("(()=>{const input=document.createElement('input');input.id='shortcut-input';document.body.append(input);input.focus()})()");await key('q','KeyQ');await key(' ','Space');shortcut=(await evaluate('window.shortcutState')).result.result.value;if(shortcut.edits!==1||!shortcut.playing)throw Error('Text input shortcut guard failed');await evaluate("document.getElementById('shortcut-input').remove()");
 console.log('Native Space/W and text-input guards passed');
 if(process.env.KADRAJ_TEST_SPEECH){const request={action:'transcribe',path:process.env.KADRAJ_TEST_SPEECH,clip:{sourceStart:1,sourceEnd:20,timelineStart:12},model:'base',count:3,taskId:'native-clip-speech'};const response=await evaluate('window.nativeLayerExport('+JSON.stringify(request)+')');if(response.result.exceptionDetails)throw Error(JSON.stringify(response));const data=response.result.result.value.result;if(!data.words.length||data.words.some(w=>w.start<12||w.end>31.05))throw Error('Native clip transcription failed');console.log('Native trimmed MP4 transcription passed: '+data.words.length+' words');}
 const cases=JSON.parse(await readFile('test-output/layer-export/cases.json','utf8'));
 const c=cases.find(c=>c.name==='effects'),caption=cases.find(c=>c.name==='fade');
 c.cues=caption.cues;c.style=caption.style;
 for(const a of c.sequence.assets)a.path=resolve(a.path.slice(1));
 c.sequence.assets.find(a=>a.kind==='image').path=resolve('test-output/layer-export/alpha.webp');
 const pathsToGrant=c.sequence.assets.map(a=>a.path);
 await evaluate('window.nativeGrant('+JSON.stringify(pathsToGrant)+')');
 const encoder=process.env.KADRAJ_TEST_ENCODER??'cpu';
 const request={action:'export',kind:'mp4',taskId:'native-layer-export',sequence:c.sequence,cues:c.cues,settings:{fit:c.fit,subtitleStyle:c.style,encoder},effects:c.effects,output:resolve('test-output/layer-export/native.mp4')};
 const exported=await evaluate('window.nativeLayerExport('+JSON.stringify(request)+')');
 if(exported.result.exceptionDetails)throw Error(JSON.stringify(exported));
 const data=exported.result.result.value;if(!data.result.verified||!data.events.some(e=>e.stage==='rendering'))throw Error('Missing verification/progress');
 if(encoder==='nvenc'&&data.result.encoder!=='h264_nvenc')throw Error('Native NVENC test unexpectedly fell back to CPU');
 c.frame=resolve('test-output/layer-export/native.png');
 const frame=spawnSync('ffmpeg',['-v','error','-y','-ss',String(c.time),'-i',request.output,'-frames:v','1','-vf','scale=270:480',c.frame],{windowsHide:true});if(frame.status)throw Error(String(frame.stderr));
 await evaluate('window.nativeGrant('+JSON.stringify([c.frame])+')');
 const compared=await evaluate('window.compareCases('+JSON.stringify([c])+')');if(compared.result.exceptionDetails)throw Error(JSON.stringify(compared));
 await writeFile('test-output/layer-export/native-report.json',JSON.stringify({export:data,comparison:compared.result.result.value},null,2));
 console.log(JSON.stringify({export:data.result,comparison:compared.result.result.value},null,2));
 await mkdir('test-output/layer-preview',{recursive:true});await writeFile('test-output/layer-preview/native-report.json',JSON.stringify(result.result.result.value,null,2));
 console.log(JSON.stringify(result.result.result.value,null,2));
}finally{ws.close();}
