import { useEffect, useSyncExternalStore } from 'react';
import { tasks, openOutput } from './runtime';
import type { Notice, Task } from './store';
import './tasks.css';

const statuses = { queued:'Sırada',running:'Çalışıyor',completed:'Tamamlandı',failed:'Başarısız',cancelled:'İptal edildi' };
const stages: Record<string,string> = { queued:'Sırada',starting:'Başlatılıyor',preparing:'Hazırlanıyor',probing:'Video bilgileri',loading_model:'Model yükleniyor',analyzing_audio:'Ses analizi',transcribing:'Konuşma tanıma',word_timing:'Kelime zamanları',grouping:'Altyazı gruplama',downloading:'İndiriliyor',verifying:'Doğrulanıyor',rendering:'Video işleniyor',saving:'Kaydediliyor',aligning:'Metin eşleştirme',realigning:'Yeniden eşleştirme',checking_speech:'Konuşma kontrolü',completed:'Tamamlandı',failed:'Başarısız',interrupted:'Oturum kesildi' };
const icons = {success:'✓',error:'!',warning:'⚠',info:'i'};
const date = (value: string | null) => value ? new Date(value).toLocaleString('tr-TR') : '—';
const size = (bytes: number) => bytes >= 1048576 ? `${(bytes/1048576).toFixed(1)} MB` : `${(bytes/1024).toFixed(1)} KB`;

function ProgressBar({task}: {task: Task}) {
  const active = task.status === 'running' || task.status === 'queued';
  return <div className="task-progress"><span>{stages[task.stage] ?? task.stage}{task.progress !== null ? ` · %${Math.floor(task.progress*100)}${active ? ' (bu aşama)' : ''}` : active ? ' · Süre hesaplanıyor' : ''}</span>
    {(active || task.status === 'completed') && <progress aria-label={`${task.name} ilerlemesi`} max={1} value={task.progress ?? undefined}/>}</div>;
}
function TaskCard({task}: {task: Task}) {
  return <article className={`task-card ${task.status}`} id={`task-${task.id}`}>
    <div className="task-card-heading"><strong>{task.name}</strong><span>{statuses[task.status]}</span></div>
    <ProgressBar task={task}/><p>{task.message}</p>
    <div className="task-times">Başlangıç: {date(task.startedAt)}<br/>Bitiş: {date(task.endedAt)}</div>
    {task.error && <details><summary>Hata ayrıntıları</summary><pre>{task.error.code}{'\n'}{task.error.detail}</pre></details>}
    {task.output?.path && <div className="task-output"><span>{task.output.sizeBytes !== undefined && size(task.output.sizeBytes)}</span><code>{task.output.path}</code>
      <div className="row"><button onClick={() => void openOutput(task.output!.path!,false)}>Dosyayı Aç</button><button onClick={() => void openOutput(task.output!.path!,true)}>Klasörde Göster</button></div></div>}
  </article>;
}
function Toast({notice}: {notice: Notice}) {
  useEffect(() => {
    if (!['success','info'].includes(notice.kind)) return;
    const timer = window.setTimeout(() => tasks.hideNotice(notice.id),6000);
    return () => window.clearTimeout(timer);
  },[notice.id,notice.kind]);
  return <div className={`toast ${notice.kind}`} role={notice.kind==='error'?'alert':'status'}>
    <span aria-hidden="true">{icons[notice.kind]}</span><button className="toast-message" onClick={() => { tasks.setPanel(true); tasks.readNotice(notice.id); }}>{notice.message}<small>Ayrıntılar için İşlemler</small></button>
    <button className="toast-close" aria-label="Bildirimi kapat" onClick={() => tasks.hideNotice(notice.id)}>×</button>
  </div>;
}
export function TaskToggle() {
  const state = useSyncExternalStore(tasks.subscribe,tasks.getSnapshot);
  const unread = state.notices.filter(n=>!n.read).length;
  return <button id="tasks-toggle" className="task-toggle" aria-expanded={state.panelOpen} aria-controls="task-panel" onClick={() => tasks.setPanel(!state.panelOpen)}>{state.activeId ? '◌ ' : '☷ '}İşlemler{unread ? ` (${unread})` : ''}</button>;
}
export function ActiveTask() {
  const state = useSyncExternalStore(tasks.subscribe,tasks.getSnapshot);
  const task = state.tasks.find(t=>t.id===state.activeId);
  if (!task) return null;
  return <div className="active-task" role="status" aria-live="polite"><strong>{task.name}</strong><ProgressBar task={task}/><span>{task.message}</span></div>;
}
export function TaskCenter() {
  const state = useSyncExternalStore(tasks.subscribe,tasks.getSnapshot);
  const close = () => { tasks.setPanel(false); document.getElementById('tasks-toggle')?.focus(); };
  return <>
    {state.panelOpen && <aside id="task-panel" className="task-panel" aria-label="İşlemler" onKeyDown={event => { if (event.key==='Escape') {event.stopPropagation();close();} }}>
      <div className="task-panel-heading"><h2>İşlemler</h2><button aria-label="İşlemler panelini kapat" onClick={close}>×</button></div>
      <p className="hint">Aynı anda tek işlem · Son 40 görev bu cihazda saklanır</p>
      {state.tasks.length===0 && <p className="hint">Henüz işlem yok.</p>}
      {state.tasks.map(task=><TaskCard key={task.id} task={task}/>)}
      {state.notices.length>0 && <details className="notice-history"><summary>Bildirim geçmişi ({state.notices.length})</summary>{state.notices.map(notice=><article key={notice.id}><span>{icons[notice.kind]} {notice.message}</span><small>{date(notice.createdAt)}</small>{!notice.read && <button onClick={()=>tasks.readNotice(notice.id)}>Okundu</button>}</article>)}</details>}
    </aside>}
    <div className="toast-stack" aria-label="Bildirimler">{state.notices.filter(n=>n.visible).slice(0,3).map(notice=><Toast key={notice.id} notice={notice}/>)}</div>
  </>;
}
