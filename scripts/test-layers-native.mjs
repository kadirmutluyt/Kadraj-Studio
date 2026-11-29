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
 const cases=JSON.parse(await readFile('test-output/layer-export/cases.json','utf8'));
 const c=cases.find(c=>c.name==='effects'),caption=cases.find(c=>c.name==='fade');
 c.cues=caption.cues;c.style=caption.style;
 for(const a of c.sequence.assets)a.path=resolve(a.path.slice(1));
 c.sequence.assets.find(a=>a.kind==='image').path=resolve('test-output/layer-export/alpha.webp');
 const pathsToGrant=c.sequence.assets.map(a=>a.path);
 await evaluate('window.nativeGrant('+JSON.stringify(pathsToGrant)+')');
 const request={action:'export',kind:'mp4',taskId:'native-layer-export',sequence:c.sequence,cues:c.cues,settings:{fit:c.fit,subtitleStyle:c.style},effects:c.effects,output:resolve('test-output/layer-export/native.mp4')};
 const exported=await evaluate('window.nativeLayerExport('+JSON.stringify(request)+')');
 if(exported.result.exceptionDetails)throw Error(JSON.stringify(exported));
 const data=exported.result.result.value;if(!data.result.verified||!data.events.some(e=>e.stage==='rendering'))throw Error('Missing verification/progress');
 c.frame=resolve('test-output/layer-export/native.png');
 const frame=spawnSync('ffmpeg',['-v','error','-y','-ss',String(c.time),'-i',request.output,'-frames:v','1','-vf','scale=270:480',c.frame],{windowsHide:true});if(frame.status)throw Error(String(frame.stderr));
 await evaluate('window.nativeGrant('+JSON.stringify([c.frame])+')');
 const compared=await evaluate('window.compareCases('+JSON.stringify([c])+')');if(compared.result.exceptionDetails)throw Error(JSON.stringify(compared));
 await writeFile('test-output/layer-export/native-report.json',JSON.stringify({export:data,comparison:compared.result.result.value},null,2));
 console.log(JSON.stringify({export:data.result,comparison:compared.result.result.value},null,2));
 await mkdir('test-output/layer-preview',{recursive:true});await writeFile('test-output/layer-preview/native-report.json',JSON.stringify(result.result.result.value,null,2));
 console.log(JSON.stringify(result.result.result.value,null,2));
}finally{ws.close();}
