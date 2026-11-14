import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { TaskManager, type Executor, type Progress, type Storage } from './store.ts';

const execute: Executor = async <T>(request: Parameters<Executor>[0], onProgress: (event: Progress) => void): Promise<T> => {
  if (!isTauri()) throw {code:'desktop_required',summary:'Bu işlem masaüstü uygulamasını gerektirir.',detail:'npm run tauri dev ile başlatın.'};
  const stop = await listen<Progress>('engine-progress', event => onProgress(event.payload));
  try { return await invoke<T>('engine', { request }); }
  finally { stop(); }
};
let storage: Storage | undefined;
let storageUnavailable = false;
try { storage = window.localStorage; } catch { storageUnavailable = true; }
export const tasks = new TaskManager(execute, storage);
if (storageUnavailable) tasks.notify('warning','Yerel geçmiş depolaması kullanılamıyor; işlemler bu oturumda bellekte tutuluyor.','storage-unavailable');

export async function openOutput(path: string, reveal: boolean) {
  try { await invoke('open_task_output', { path, reveal }); }
  catch (error) { tasks.reportError(error); }
}
