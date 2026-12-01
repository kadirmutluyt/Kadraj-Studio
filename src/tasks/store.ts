export type TaskStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
export type NoticeKind = 'success' | 'error' | 'warning' | 'info';
export interface TaskError { code: string; summary: string; detail: string }
export interface TaskOutput { path?: string; sizeBytes?: number; cueCount?: number; alreadyPresent?: boolean }
export interface Task {
  id: string; type: string; name: string; createdAt: string; startedAt: string | null; endedAt: string | null;
  status: TaskStatus; progress: number | null; stage: string; message: string;
  error?: TaskError; output?: TaskOutput;
}
export interface Notice { id: string; kind: NoticeKind; message: string; taskId?: string; createdAt: string; read: boolean; visible: boolean }
export interface Snapshot { tasks: Task[]; notices: Notice[]; activeId: string | null; panelOpen: boolean }
export interface Progress { taskId: string; stage: string; message: string; progress: number | null }
export type Request = Record<string, unknown> & { action: string };
export type Executor = <T>(request: Request, onProgress: (event: Progress) => void) => Promise<T>;
export interface Storage { getItem(key: string): string | null; setItem(key: string, value: string): void }
const KEY = 'kadraj.tasks.v1';
const LIMIT = 40;
const record = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const text = (x: unknown, limit = 500) => typeof x === 'string' ? x.slice(0, limit) : '';
const timestamp = (x: unknown): x is string => typeof x === 'string' && Number.isFinite(Date.parse(x));
const numeric = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
export function taskError(value: unknown): TaskError {
  if (record(value) && typeof value.summary === 'string') return { code: text(value.code, 80), summary: text(value.summary), detail: text(value.detail, 4000) };
  return { code: 'unexpected', summary: 'İşlem tamamlanamadı. Ayrıntıları İşlemler panelinden inceleyin.', detail: text(value instanceof Error ? value.message : String(value), 4000) };
}
function outputOf(value: unknown): TaskOutput {
  const data = record(value) ? value : {};
  return { ...(typeof data.path === 'string' && data.verified === true && numeric(data.sizeBytes) ? { path: text(data.path, 2048), sizeBytes: data.sizeBytes } : {}),
    ...(Array.isArray(data.cues) ? { cueCount: data.cues.length } : {}),
    ...(typeof data.alreadyPresent === 'boolean' ? { alreadyPresent: data.alreadyPresent } : {}) };
}
function nameOf(r: Request): string {
  const names: Record<string, string> = { effects_preview: 'Efekt önizlemesi', save_effects: 'Efekt preset kaydetme', load_effects: 'Efekt preset yükleme', import: 'Video içe aktarma', download: `Whisper ${text(r.model, 30)} modeli`, transcribe: 'Türkçe altyazı oluşturma', align: 'Metinle eşleştirme', export: `${text(r.kind, 8).toUpperCase()} dışa aktarma`, group: 'Altyazıları gruplama', read_text: 'TXT yükleme' };
  return names[r.action] ?? 'Medya işlemi';
}
function restore(storage: Storage | undefined, now: string): Snapshot {
  const state: Snapshot = { tasks: [], notices: [], activeId: null, panelOpen: false };
  const raw = storage?.getItem(KEY);
  if (!raw || raw.length > 500_000) return state;
  const parsed: unknown = JSON.parse(raw);
  if (!record(parsed) || parsed.version !== 1 || !Array.isArray(parsed.tasks)) return state;
  const ids = new Set<string>();
  for (const item of parsed.tasks.slice(0, LIMIT)) {
    if (!record(item) || typeof item.id !== 'string' || ids.has(item.id) || !timestamp(item.createdAt) || !['queued','running','completed','failed','cancelled'].includes(String(item.status))) continue;
    ids.add(item.id);
    const interrupted = item.status === 'running' || item.status === 'queued';
    const status = interrupted ? 'failed' : item.status as TaskStatus;
    const out = record(item.output) ? item.output : {};
    state.tasks.push({ id: text(item.id, 100), type: text(item.type, 50), name: text(item.name, 100), createdAt: item.createdAt,
      startedAt: timestamp(item.startedAt) ? item.startedAt : null, endedAt: interrupted ? now : timestamp(item.endedAt) ? item.endedAt : null,
      status, progress: status === 'completed' ? 1 : null, stage: interrupted ? 'interrupted' : text(item.stage, 80),
      message: interrupted ? 'Önceki oturum kapandı; işlemin tamamlandığı doğrulanamadı.' : text(item.message),
      error: interrupted ? { code: 'interrupted', summary: 'İşlem tamamlanmadan oturum kapandı.', detail: 'İşlem otomatik yeniden başlatılmadı. Çıktıyı kontrol edip tekrar deneyin.' } : item.error ? taskError(item.error) : undefined,
      output: { path: typeof out.path === 'string' ? text(out.path, 2048) : undefined, sizeBytes: numeric(out.sizeBytes) ? out.sizeBytes : undefined,
        cueCount: numeric(out.cueCount) ? out.cueCount : undefined, alreadyPresent: typeof out.alreadyPresent === 'boolean' ? out.alreadyPresent : undefined } });
  }
  if (Array.isArray(parsed.notices)) for (const item of parsed.notices.slice(0, LIMIT)) {
    if (!record(item) || typeof item.id !== 'string' || !['success','error','warning','info'].includes(String(item.kind)) || !timestamp(item.createdAt)) continue;
    if (state.notices.some(n => n.id === item.id)) continue;
    state.notices.push({ id: text(item.id, 120), kind: item.kind as NoticeKind, message: text(item.message), createdAt: item.createdAt,
      taskId: typeof item.taskId === 'string' ? text(item.taskId,100) : undefined, read: item.read === true, visible: false });
  }
  return state;
}

export class TaskManager {
  private state: Snapshot;
  private listeners = new Set<() => void>();
  private storage?: Storage;
  private execute: Executor;
  private now: () => string;
  private id: () => string;
  constructor(execute: Executor, storage?: Storage, now = () => new Date().toISOString(), id = () => crypto.randomUUID()) {
    this.execute = execute; this.storage = storage; this.now = now; this.id = id;
    try { this.state = restore(storage, now()); }
    catch { this.state = { tasks: [], notices: [], activeId: null, panelOpen: false }; this.notify('warning', 'İşlem geçmişi okunamadı; bu oturum yeni geçmişle başlatıldı.', 'history-read'); }
  }
  getSnapshot = () => this.state;
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private publish(persist = false) {
    if (persist && this.storage) {
      try { this.storage.setItem(KEY, JSON.stringify({ version: 1, tasks: this.state.tasks, notices: this.state.notices.map(n => ({ ...n, visible: false })) })); }
      catch {
        if (!this.state.notices.some(n => n.id === 'history-write')) this.state = { ...this.state, notices: [{ id: 'history-write',kind:'warning' as const,message:'İşlem geçmişi diske kaydedilemedi; bu oturumda bellekte tutuluyor.',createdAt:this.now(),read:false,visible:true },...this.state.notices].slice(0,LIMIT) };
      }
    }
    this.listeners.forEach(fn => fn());
  }
  setPanel(open: boolean) { this.state = { ...this.state, panelOpen: open }; this.publish(); }
  notify(kind: NoticeKind, message: string, key = this.id(), taskId?: string) {
    if (this.state.notices.some(n => n.id === key)) return;
    this.state = { ...this.state, notices: [{ id: key, kind, message: message.slice(0,500), taskId, createdAt: this.now(), read: false, visible: true }, ...this.state.notices].slice(0,LIMIT) };
    this.publish(true);
  }
  readNotice(id: string) { this.state = { ...this.state, notices: this.state.notices.map(n => n.id === id ? { ...n, read: true, visible: false } : n) }; this.publish(true); }
  hideNotice(id: string) { this.state = { ...this.state, notices: this.state.notices.map(n => n.id === id ? { ...n, visible: false } : n) }; this.publish(); }
  reportError(error: unknown, key?: string) { const err = taskError(error); this.notify('error', `${err.summary} ${err.detail}`, key); }
  private update(id: string, fields: Partial<Task>, persist = false) {
    this.state = { ...this.state, tasks: this.state.tasks.map(t => t.id === id ? { ...t, ...fields } : t) }; this.publish(persist);
  }
  progress = (event: Progress) => {
    const task = this.state.tasks.find(t => t.id === event.taskId);
    if (!task || task.id !== this.state.activeId || task.status !== 'running') return;
    this.update(task.id, { stage: text(event.stage,80) || 'processing', message: text(event.message), progress: numeric(event.progress) ? Math.min(.99,event.progress) : null });
  };
  async run<T>(request: Request): Promise<T | undefined> {
    if (this.state.activeId) { this.notify('info','Başka bir işlem sürüyor. Tamamlandığında yeniden deneyin.',`${this.state.activeId}:busy`); return; }
    const id = this.id();
    const task: Task = { id, type: request.action, name: nameOf(request), createdAt: this.now(), startedAt: null, endedAt: null, status:'queued',progress:null,stage:'queued',message:'İşlem sıraya alındı.' };
    this.state = { ...this.state, activeId:id, panelOpen:true, tasks:[task,...this.state.tasks].slice(0,LIMIT) }; this.publish(true);
    this.update(id,{ status:'running',startedAt:this.now(),stage:'starting',message:'İşlem başlatılıyor…' },true);
    try {
      const value = await this.execute<T>({ ...request, taskId:id },this.progress);
      const data: Record<string, unknown> = record(value) ? value : {};
      const output = outputOf(value);
      const summary=record(data.summary)?data.summary:{};
      const alignmentSummary=request.action==='align'&&[summary.reliable,summary.estimated,summary.untimed].every(n=>typeof n==='number'&&Number.isFinite(n))?`${summary.reliable} kelime güvenilir, ${summary.estimated} kelime tahmini, ${summary.untimed} kelime zamanlanamadı`:undefined;
      if (data.status === 'failed' || (['transcribe','align'].includes(request.action)&&output.cueCount===0)) {
        const reasons = Array.isArray(data.issues) ? [...new Set(data.issues.filter(record).filter(i=>i.severity==='error').map(i=>text(i.message)))].join('\n') : '';
        const error = { code:'alignment_failed',summary:alignmentSummary??(request.action==='align'?'Metin eşleştirilemedi; mevcut altyazılar değiştirilmedi.':'Geçerli kelime zamanları bulunamadı; mevcut altyazılar korundu.'),detail:reasons };
        this.update(id,{status:'failed',endedAt:this.now(),progress:null,stage:'failed',message:error.summary,error},true);
        this.notify('error',error.summary,`${id}:terminal`,id);
        return value;
      }
      if (request.action === 'export' && (data.verified !== true || !output.path || !output.sizeBytes)) throw {code:'unverified_output',summary:'Çıktı dosyası doğrulanamadı.',detail:'Motor doğrulanmış dosya konumu ve boyutu döndürmedi.'};
      if (request.action === 'download' && data.verified !== true) throw {code:'unverified_model',summary:'Model doğrulanamadı.',detail:'Model yükleme doğrulaması tamamlanmadı.'};
      const encoderFallback=request.action==='export'&&data.encoderFallback===true;
      const warning = encoderFallback || data.status === 'needs_review' || (['transcribe','align'].includes(request.action) && output.cueCount === 0);
      const message = alignmentSummary ?? (request.action === 'download' ? `${task.name} ${data.alreadyPresent ? 'zaten yüklü; doğrulandı.' : 'başarıyla indirildi ve doğrulandı.'}`
        : request.action === 'export' ? `${request.kind === 'mp4' ? 'Video' : String(request.kind).toUpperCase()} başarıyla dışa aktarıldı.${encoderFallback?' NVIDIA kodlayıcı kullanılamadı; CPU kullanıldı.':''}`
        : output.cueCount !== undefined ? `${output.cueCount} altyazı bloğu oluşturuldu.${warning ? ' Altyazıların yanındaki uyarıları inceleyebilirsiniz.' : ''}`
        : `${task.name} tamamlandı.`);
      this.update(id,{status:'completed',endedAt:this.now(),progress:1,stage:'completed',message,output},true);
      if(request.action!=='catalog')this.notify(warning?'warning':'success',message,`${id}:terminal`,id);
      return value;
    } catch (value) {
      const error = taskError(value);
      this.update(id,{status:error.code==='cancelled'?'cancelled':'failed',endedAt:this.now(),progress:null,stage:error.code==='cancelled'?'cancelled':'failed',message:error.summary,error},true);
      this.notify(error.code==='cancelled'?'info':'error',error.summary,`${id}:terminal`,id);
      return undefined;
    } finally {
      this.state = { ...this.state, activeId:null }; this.publish(true);
    }
  }
}
