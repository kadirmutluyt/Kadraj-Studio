// Run tests/tauri-layers.json with WebView2 debugging port 9231.
// Fixtures: node scripts/test-gpu-preview.mjs layer-preview
import {resolve} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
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
 const paths=['test-output/playback/red.mp4','test-output/playback/blue.mp4','test-output/layer-preview/alpha.png'].map(p=>resolve(p));
 const setup=await evaluate('window.setupNative('+JSON.stringify(paths)+')');if(setup.result.exceptionDetails)throw Error(JSON.stringify(setup));
 const result=await evaluate('window.runTests()');if(result.result.exceptionDetails)throw Error(JSON.stringify(result));
 await mkdir('test-output/layer-preview',{recursive:true});await writeFile('test-output/layer-preview/native-report.json',JSON.stringify(result.result.result.value,null,2));
 console.log(JSON.stringify(result.result.result.value,null,2));
}finally{ws.close();}
