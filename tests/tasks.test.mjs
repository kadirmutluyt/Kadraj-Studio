import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TaskManager } from '../src/tasks/store.ts';

function fixture(execute, storage) {
  let id=0;
  return new TaskManager(execute,storage,()=> '2026-11-14T16:00:00.000Z',()=>`task-${++id}`);
}
function memory() { let value=null; return {getItem:()=>value,setItem:(_,data)=>{value=data;}}; }

test('successful CPU fallback produces one explicit warning and keeps verified output', async()=>{
  const manager=fixture(async()=>({verified:true,path:'C:\\output.mp4',sizeBytes:123,encoder:'libx264',encoderFallback:true}));
  await manager.run({action:'export',kind:'mp4'});
  const state=manager.getSnapshot();assert.equal(state.tasks[0].status,'completed');assert.equal(state.tasks[0].output.path,'C:\\output.mp4');
  assert.equal(state.notices.length,1);assert.equal(state.notices[0].kind,'warning');assert.match(state.notices[0].message,/CPU kullanıldı/);
});

test('only one operation runs; queued/running/completed transitions and one terminal notice', async () => {
  let resolve; let progress; let request; let calls=0;
  const manager=fixture((r,cb)=>{calls++;request=r;progress=cb;return new Promise(ok=>{resolve=ok;});});
  const states=[];manager.subscribe(()=>states.push(manager.getSnapshot().tasks[0]?.status));
  const first=manager.run({action:'transcribe'});
  await manager.run({action:'export'});await manager.run({action:'export'});
  assert.equal(calls,1);assert.equal(manager.getSnapshot().panelOpen,true);
  assert.equal(manager.getSnapshot().notices.filter(n=>n.kind==='info').length,1);
  progress({taskId:'wrong',stage:'rendering',progress:.9,message:'wrong'});
  assert.equal(manager.getSnapshot().tasks[0].progress,null);
  progress({taskId:request.taskId,stage:'transcribing',progress:.4,message:'Ses'});
  assert.equal(manager.getSnapshot().tasks[0].progress,.4);
  resolve({cues:[{},{}]});await first;
  assert.ok(states.includes('queued') && states.includes('running') && states.includes('completed'));
  const task=manager.getSnapshot().tasks[0];assert.ok(task.startedAt && task.endedAt);assert.equal(task.progress,1);
  progress({taskId:task.id,stage:'transcribing',progress:.2,message:'late'});
  assert.equal(manager.getSnapshot().tasks[0].progress,1);
  assert.equal(manager.getSnapshot().notices.filter(n=>n.kind==='success').length,1);
  assert.equal(manager.getSnapshot().activeId,null);
});
test('errors unlock the manager and never create a success notification', async () => {
  let fail=true;
  const manager=fixture(async()=>{if(fail)throw {code:'network',summary:'İndirilemedi',detail:'Timeout'};return {verified:true,model:'base',alreadyPresent:true};});
  assert.equal(await manager.run({action:'download',model:'base'}),undefined);
  assert.equal(manager.getSnapshot().tasks[0].error.detail,'Timeout');
  assert.equal(manager.getSnapshot().notices[0].kind,'error');
  assert.equal(manager.getSnapshot().activeId,null);
  fail=false;await manager.run({action:'download',model:'base'});
  assert.match(manager.getSnapshot().tasks[0].message,/zaten yüklü/);
});
test('download success waits for verified result and distinguishes newly downloaded model', async () => {
  for (const verified of [false,true]) {
    const manager=fixture(async()=>({verified,alreadyPresent:false}));await manager.run({action:'download',model:'base'});
    assert.equal(manager.getSnapshot().tasks[0].status,verified?'completed':'failed');
    if(verified)assert.match(manager.getSnapshot().notices[0].message,/indirildi ve doğrulandı/);
  }
});
test('100 percent is reserved for a verified saved output', async () => {
  const manager=fixture(async(request,progress)=>{
    progress({taskId:request.taskId,stage:'rendering',progress:1,message:'FFmpeg'});
    assert.equal(manager.getSnapshot().tasks[0].progress,.99);
    progress({taskId:request.taskId,stage:'verifying',progress:null,message:'Doğrulama'});
    assert.equal(manager.getSnapshot().tasks[0].progress,null);
    return {path:'C:\\video.mp4',sizeBytes:123,verified:true};
  });
  await manager.run({action:'export',kind:'mp4'});
  assert.equal(manager.getSnapshot().tasks[0].progress,1);
  assert.equal(manager.getSnapshot().tasks[0].output.sizeBytes,123);
  const failed=fixture(async()=>({path:'C:\\bad.mp4',sizeBytes:0,verified:true}));
  await failed.run({action:'export',kind:'mp4'});
  assert.equal(failed.getSnapshot().tasks[0].status,'failed');
  assert.equal(failed.getSnapshot().tasks[0].progress,null);
});
test('failed alignment returns diagnostic result but never successful task', async () => {
  const result={status:'failed',issues:[{severity:'error',message:'Metin uyuşmuyor'}],cues:[]};
  const manager=fixture(async()=>result);
  assert.equal(await manager.run({action:'align'}),result);
  assert.equal(manager.getSnapshot().tasks[0].status,'failed');
  assert.equal(manager.getSnapshot().notices[0].kind,'error');
});
test('reviewable subtitles are completed with one advisory warning', async () => {
  const manager=fixture(async()=>({status:'needs_review',cues:[{}]}));
  await manager.run({action:'align'});
  const state=manager.getSnapshot();assert.equal(state.tasks[0].status,'completed');assert.equal(state.notices[0].kind,'warning');
  manager.notify('warning','duplicate',state.notices[0].id);assert.equal(manager.getSnapshot().notices.length,1);
});
test('bounded local history excludes transcripts and survives restart; hidden toast remains accessible', async () => {
  const storage=memory();const manager=fixture(async()=>({cues:[{text:'SECRET RESULT'}]}),storage);
  for(let i=0;i<45;i++)await manager.run({action:'transcribe',text:'SECRET INPUT'});
  assert.equal(manager.getSnapshot().tasks.length,40);
  assert.equal(manager.getSnapshot().notices.length,40);
  assert.ok(!storage.getItem().includes('SECRET'));
  const id=manager.getSnapshot().notices[0].id;manager.hideNotice(id);
  assert.equal(manager.getSnapshot().notices[0].visible,false);assert.equal(manager.getSnapshot().notices[0].read,false);
  const restored=fixture(async()=>({}),storage);assert.equal(restored.getSnapshot().tasks.length,40);
  assert.equal(restored.getSnapshot().notices[0].visible,false);
  restored.readNotice(id);assert.equal(restored.getSnapshot().notices[0].read,true);
});
test('in-flight history is marked interrupted rather than falsely completed', async () => {
  const storage=memory();let finish;
  const manager=fixture(()=>new Promise(ok=>{finish=ok;}),storage);
  const pending=manager.run({action:'export',kind:'mp4'});
  const restored=fixture(async()=>({}),storage);
  assert.equal(restored.getSnapshot().tasks[0].status,'failed');assert.equal(restored.getSnapshot().tasks[0].error.code,'interrupted');
  assert.equal(restored.getSnapshot().activeId,null);finish({});await pending;
});
test('corrupt storage and quota failures are visible without blocking jobs', async () => {
  const manager=fixture(async()=>({}),{getItem:()=>'{bad',setItem:()=>{throw Error('quota');}});
  await manager.run({action:'import'});
  assert.equal(manager.getSnapshot().tasks[0].status,'completed');
  assert.ok(manager.getSnapshot().notices.some(n=>n.id==='history-read'));
  assert.equal(manager.getSnapshot().notices.filter(n=>n.id==='history-write').length,1);
});

test('alignment publishes exactly one count summary including unassigned results',async()=>{
 for(const failed of [false,true]){
  const manager=fixture(async()=>({status:failed?'failed':'needs_review',cues:failed?[]:[{}],summary:{reliable:failed?0:20,estimated:failed?0:3,untimed:2}}));
  await manager.run({action:'align'});const notices=manager.getSnapshot().notices;
  assert.equal(notices.length,1);assert.equal(notices[0].message,`${failed?0:20} kelime güvenilir, ${failed?0:3} kelime tahmini, 2 kelime zamanlanamadı`);
 }
});

test('export cancellation unlocks manager without success notification',async()=>{
 const manager=fixture(async()=>{throw {code:'cancelled',summary:'İptal edildi',detail:''};});
 await manager.run({action:'export',kind:'mp4'});
 assert.equal(manager.getSnapshot().tasks[0].status,'cancelled');
 assert.equal(manager.getSnapshot().activeId,null);
 assert.equal(manager.getSnapshot().notices[0].kind,'info');
});

test('catalog does not duplicate the import batch summary toast',async()=>{const manager=fixture(async()=>({assets:[]}));await manager.run({action:'catalog',paths:[]});assert.equal(manager.getSnapshot().notices.length,0);manager.notify('success','8 medya eklendi');assert.equal(manager.getSnapshot().notices.length,1);});
