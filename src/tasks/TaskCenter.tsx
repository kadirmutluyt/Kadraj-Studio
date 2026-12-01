import {invoke} from '@tauri-apps/api/core';
import { useEffect, useSyncExternalStore } from 'react';
import { tasks, openOutput } from './runtime';
import type { Notice, Task } from './store';
import './tasks.css';

const stages: Record<string,string> = { queued:'Sırada',starting:'Başlatılıyor',preparing:'Hazırlanıyor',probing:'Video bilgileri',loading_model:'Model yükleniyor',analyzing_audio:'Ses analizi',transcribing:'Konuşma tanıma',word_timing:'Kelime zamanları',grouping:'Altyazı gruplama',downloading:'İndiriliyor',verifying:'Doğrulanıyor',rendering:'Video işleniyor',retrying:'CPU ile yeniden deneniyor',saving:'Kaydediliyor',aligning:'Metin eşleştirme',realigning:'Yeniden eşleştirme',checking_speech:'Konuşma kontrolü',completed:'Tamamlandı',failed:'Başarısız',interrupted:'Oturum kesildi' };
const icons = {success:'✓',error:'!',warning:'⚠',info:'i'};
function ProgressBar({task}: {task: Task}) {
  const active = task.status === 'running' || task.status === 'queued';
  return <div className="task-progress"><span>{stages[task.stage] ?? task.stage}{task.progress !== null ? ` · %${Math.floor(task.progress*100)}${active ? ' (bu aşama)' : ''}` : active ? ' · Süre hesaplanıyor' : ''}</span>
    {(active || task.status === 'completed') && <progress aria-label={`${task.name} ilerlemesi`} max={1} value={task.progress ?? undefined}/>}</div>;
}
function Toast({notice, task}: {notice: Notice; task?: Task}) {
  useEffect(() => {
    const timer = window.setTimeout(() => tasks.hideNotice(notice.id),6000);
    return () => window.clearTimeout(timer);
  },[notice.id,notice.kind]);
  return <div className={`toast ${notice.kind}`} role={notice.kind==='error'?'alert':'status'}>
    <span aria-hidden="true">{icons[notice.kind]}</span><div className="toast-message">{notice.message}
      {task?.error && <details><summary>Hata ayrıntıları</summary><pre>{task.error.detail}</pre></details>}
      {task?.output?.path && <div className="row"><button onClick={() => void openOutput(task.output!.path!,false)}>Dosyayı Aç</button><button onClick={() => void openOutput(task.output!.path!,true)}>Klasörde Göster</button></div>}
    </div>
    <button className="toast-close" aria-label="Bildirimi kapat" onClick={() => tasks.hideNotice(notice.id)}>×</button>
  </div>;
}
export function ActiveTask() {
  const state = useSyncExternalStore(tasks.subscribe,tasks.getSnapshot);
  const task = state.tasks.find(t=>t.id===state.activeId);
  if (!task) return null;
  return <div className="active-task" role="status" aria-live="polite"><strong>{task.name}</strong><ProgressBar task={task}/><span>{task.message}</span>{task.type==='export'&&<button onClick={()=>void invoke('cancel_export',{taskId:task.id}).catch(e=>tasks.reportError(e))}>İptal et</button>}</div>;
}
export function TaskCenter() {
  const state = useSyncExternalStore(tasks.subscribe,tasks.getSnapshot);
  return <div className="toast-stack" aria-label="Bildirimler">{state.notices.filter(n=>n.visible).slice(0,3).map(notice=><Toast key={notice.id} notice={notice} task={state.tasks.find(t=>t.id===notice.taskId)}/>)}</div>;
}
