// Uses installed Edge + built-in Node CDP WebSocket. No browser package dependency.
import {spawn,spawnSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const suite=process.argv[2]??'gpu-preview';if(!['gpu-preview','subtitle-render','timeline-ui','sequence-player','layer-preview','editor-shell'].includes(suite))throw Error('Unknown test suite');
const root=resolve('.'),profile=resolve('.cache/gpu-test-edge-'+Date.now());await mkdir(profile,{recursive:true});
if(suite==='layer-preview'){const result=spawnSync(resolve('.venv/Scripts/python.exe'),['scripts/make-layer-fixture.py'],{windowsHide:true});if(result.status)throw Error(String(result.stderr));}
if(suite==='sequence-player'||suite==='layer-preview'){
 await mkdir('test-output/playback',{recursive:true});
 for(const [name,color,hz] of [['red','red',220],['blue','blue',330]]){
  const r=spawnSync('ffmpeg',['-v','error','-y','-f','lavfi','-i',`color=c=${color}:s=108x192:r=30:d=2`,'-f','lavfi','-i',`sine=frequency=${hz}:duration=2`,'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',`test-output/playback/${name}.mp4`],{windowsHide:true});if(r.status!==0)throw Error(String(r.stderr));
 }
 const r=spawnSync('ffmpeg',['-v','error','-y','-f','lavfi','-i','sine=frequency=440:duration=3','test-output/playback/tone.wav'],{windowsHide:true});if(r.status!==0)throw Error(String(r.stderr));
}
const edge=process.env.KADRAJ_EDGE ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const process_=spawn(edge,['--headless=new','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0',`--user-data-dir=${profile}`,'--autoplay-policy=no-user-gesture-required','about:blank'],{windowsHide:true,stdio:'ignore'});
let socket,monitor;
const metricsPath=resolve('test-output/gpu-preview/edge-metrics-'+Date.now()+'.json');
try {
  let port;for(let i=0;i<100;i++){try{port=(await readFile(profile+'/DevToolsActivePort','utf8')).split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}
  if(!port)throw Error('Edge debugging port unavailable');
  const pages=await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page=pages.find(p=>p.type==='page'&&p.url==='about:blank');if(!page)throw Error('Test page unavailable');
  socket=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j;});
  let id=0;const pending=new Map();socket.onmessage=e=>{const data=JSON.parse(e.data);if(data.method==='Runtime.bindingCalled'&&data.params.name==='benchmarkPhase')void writeFile(metricsPath+'.phase',data.params.payload);if(data.method==='Runtime.exceptionThrown')console.error(JSON.stringify(data.params));const waiter=pending.get(data.id);if(waiter){pending.delete(data.id);data.error?waiter.reject(data.error):waiter.resolve(data.result);}};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});socket.send(JSON.stringify({id:key,method,params}));});
  if(suite==='editor-shell')await send('Emulation.setDeviceMetricsOverride',{width:1400,height:900,deviceScaleFactor:1,mobile:false});
  await send('Page.enable');await send('Runtime.enable');await send('Runtime.addBinding',{name:'benchmarkPhase'});await send('Page.navigate',{url:`http://127.0.0.1:1438/tests/${suite}.html`});
  for(let i=0;i<100;i++){const ready=await send('Runtime.evaluate',{expression:'typeof window.runTests'});if(ready.result.value==='function')break;await new Promise(r=>setTimeout(r,100));}
  if(suite==='subtitle-render'){
    const payload=await send('Runtime.evaluate',{expression:'window.prepareLayouts()',awaitPromise:true,returnByValue:true});
    if(payload.exceptionDetails)throw Error(JSON.stringify(payload.exceptionDetails));
    const rendered=spawnSync(resolve('.venv/Scripts/python.exe'),['scripts/render-subtitle-layouts.py'],{input:JSON.stringify(payload.result.value),encoding:'utf8',windowsHide:true});
    if(rendered.status!==0)throw Error(rendered.stderr||rendered.stdout);
  }
  if(suite==='layer-preview'){const r=spawnSync(resolve('.venv/Scripts/python.exe'),['scripts/render-layer-comparison.py'],{windowsHide:true,encoding:'utf8'});if(r.status)throw Error(r.stderr);}
  if(suite==='timeline-ui')await (await import('./test-timeline-cdp.mjs')).testTimeline(send);
  monitor=spawn(resolve('.venv/Scripts/python.exe'),['scripts/windows_metrics.py',String(process_.pid),metricsPath],{windowsHide:true,stdio:'inherit'});
  const before=await send('Runtime.getHeapUsage');
  const response=await send('Runtime.evaluate',{expression:suite==='layer-preview'?"window.runTests().then(async result=>({...result,previewPerformance:await window.measurePreview(),exportComparison:await window.compareCases(await(await fetch('/test-output/layer-export/cases.json')).json())}))":'window.runTests()',awaitPromise:true,returnByValue:true});
  if(response.exceptionDetails){const debug=await send('Runtime.evaluate',{expression:'JSON.stringify({prepared:window.prepared?.at(-1)?.cue.layout,drawn:window.debugBox,image:document.querySelector(\"canvas\")?.toDataURL()})'});const data=JSON.parse(debug.result.value||'{}');if(data.image)await writeFile(resolve('test-output/subtitle-render/actual.png'),Buffer.from(data.image.split(',')[1],'base64'));delete data.image;console.error(JSON.stringify(data));throw Error(JSON.stringify(response.exceptionDetails));}
  await send('HeapProfiler.collectGarbage');const after=await send('Runtime.getHeapUsage');
  await writeFile(metricsPath+'.stop','stop');await new Promise(r=>monitor.once('exit',r));
  const metrics=JSON.parse(await readFile(metricsPath,'utf8'));
  const report={...response.result.value,jsHeapBefore:before,jsHeapAfterGc:after,processMetrics:metrics,environment:'Windows installed Edge headless; not Tauri WebView2',edgePid:process_.pid};
  await mkdir(resolve(root,`test-output/${suite}`),{recursive:true});await writeFile(resolve(root,`test-output/${suite}/report.json`),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,processMetrics:{...metrics,samples:undefined}},null,2));
  if(suite==='editor-shell'){const shot=await send('Page.captureScreenshot',{format:'png'});await writeFile('test-output/editor-shell/screenshot.png',Buffer.from(shot.data,'base64'));}
  await send('Browser.close');
}finally{await writeFile(metricsPath+'.stop','stop');socket?.close();if(process_.exitCode===null)spawnSync('taskkill',['/PID',String(process_.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});}
