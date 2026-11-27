// Run Vite on 1438 and Tauri dev with tests/tauri-trim.json and
// WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9229.
// node scripts/test-trim-native.mjs "path/to/video.mp4" label [--missing]
// --missing renames only a workspace copy, after import has prepared its proxy.
import {mkdir,writeFile,copyFile,rename} from 'node:fs/promises';
const label=process.argv[3]??'result';if(!/^[a-z0-9-]+$/i.test(label))throw Error('Invalid report label');
if(!process.argv[2])throw Error('Pass real video path');
let pages;for(let i=0;i<100;i++){try{pages=await(await fetch('http://127.0.0.1:9229/json')).json();if(pages.some(p=>p.url.includes('trim-native')))break;}catch{}await new Promise(r=>setTimeout(r,300));}
const page=pages?.find(p=>p.url.includes('trim-native'));if(!page)throw Error('Regression WebView not found');
const ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const pending=new Map();ws.onmessage=e=>{const v=JSON.parse(e.data);if(pending.has(v.id)){pending.get(v.id)(v);pending.delete(v.id);}};const send=(method,params={})=>new Promise(r=>{const key=++id;pending.set(key,r);ws.send(JSON.stringify({id:key,method,params}));});
await send('Runtime.enable');
let video=process.argv[2];const missing=process.argv.includes('--missing');await mkdir('test-output/trim-native',{recursive:true});if(missing){const {resolve}=await import('node:path');const target=resolve('test-output/trim-native/source.mp4');await copyFile(video,target);video=target;await send('Runtime.evaluate',{expression:'window.pauseBeforeTrim=true'});}if(!video)throw Error('Pass real video path');
await send('Runtime.evaluate',{expression:`window.pauseBeforeTrim=${missing};window.resumeTrim=undefined`});
const running=send('Runtime.evaluate',{expression:`window.runTrim(${JSON.stringify(video)})`,awaitPromise:true,returnByValue:true});
let moved=false,result;
try{
 if(missing){let ready=false;for(let i=0;i<600;i++){const p=await send('Runtime.evaluate',{expression:'typeof window.resumeTrim',returnByValue:true});if(p.result.result.value==='function'){ready=true;break;}await new Promise(r=>setTimeout(r,100));}if(!ready)throw Error('Import checkpoint timed out');await rename(video,video+'.moved');moved=true;await send('Runtime.evaluate',{expression:'window.resumeTrim()'});}
 result=await running;
}finally{if(moved)await rename(video+'.moved',video);}
const trace=await send('Runtime.evaluate',{expression:'JSON.stringify({trace:window.trace,errors:window.errors})',returnByValue:true});
const fullscreen=await send('Runtime.evaluate',{expression:'window.checkFullscreen()',awaitPromise:true,returnByValue:true,userGesture:true});
if(fullscreen.result?.exceptionDetails)throw Error(JSON.stringify(fullscreen.result.exceptionDetails));
await mkdir('test-output/trim-native',{recursive:true});await writeFile('test-output/trim-native/'+label+'.json',JSON.stringify({result,trace:JSON.parse(trace.result.result.value)},null,2));
const data=JSON.parse(trace.result.result.value);console.log(JSON.stringify({exception:result.result?.exceptionDetails,fullscreen:fullscreen.result.result.value,stages:data.trace.map(t=>({stage:t.stage,currentTime:t.currentTime,controls:t.controls,volume:t.volume})),errors:data.errors},null,2));ws.close();if(result.result?.exceptionDetails)process.exitCode=1;
