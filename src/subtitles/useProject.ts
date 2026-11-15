import { useEffect, useRef, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { tasks } from '../tasks/runtime';
import { LatestWriter,validateProject, type Project } from './project';

export function useProject(snapshot:Omit<Project,'updatedAt'>,restore:(project:Project)=>Promise<void>) {
  const [ready,setReady]=useState(false),[failed,setFailed]=useState(false),[saveState,setSaveState]=useState('Yükleniyor'),writer=useRef(new LatestWriter<Project>(data=>invoke('write_local',{slot:'project',path:null,data}))),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),restoreRef=useRef(restore);
  restoreRef.current=restore;
  const flush=async()=>{
    clearTimeout(timer.current);if(!isTauri())return;
    try{await writer.current.flush();setSaveState('Kaydedildi');}catch(error){setSaveState('Kayıt hatası');throw error;}
  };
  const flushRef=useRef(flush);flushRef.current=flush;
  useEffect(()=>{
    if(!isTauri()){setReady(true);return;}
    let cancelled=false;
    void (async()=>{try{
      const disk=await invoke<{data:unknown;recovered?:boolean}>('read_local',{slot:'project',path:null});
      if(disk.recovered)tasks.notify('warning','Proje kaydı okunamadı; önceki sağlam yedek kullanıldı.','project-backup');
      const recovery=localStorage.getItem('kadraj.project.recovery.v1');
      let data=disk.data?validateProject(disk.data):undefined;
      if(recovery){try{const recent=validateProject(JSON.parse(recovery));if(!data||recent.updatedAt>data.updatedAt)data=recent;}catch(error){tasks.reportError(error,'project-recovery-read');}}
      if(data&&!cancelled){await restoreRef.current(data);tasks.notify('info','Yerel proje geri yüklendi.','project-restored');}
      if(!cancelled)setReady(true);
    }catch(error){tasks.reportError(error,'project-load');if(!cancelled)setFailed(true);/* Protect unreadable saved data from a blank overwrite. */}})();
    return()=>{cancelled=true;};
  },[]);
  useEffect(()=>{
    if(!ready)return;
    const data:Project={...snapshot,updatedAt:new Date().toISOString()};writer.current.set(data);setSaveState('Kaydediliyor…');
    try{localStorage.setItem('kadraj.project.recovery.v1',JSON.stringify(data));}catch(error){tasks.reportError(error,'project-recovery');}
    clearTimeout(timer.current);timer.current=setTimeout(()=>void flushRef.current().then(()=>tasks.notify('success','Proje otomatik kaydedildi.','project-autosave')).catch(error=>tasks.reportError(error,'project-save')),400);
    return()=>clearTimeout(timer.current);
  },[snapshot,ready]);
  useEffect(()=>{
    if(!isTauri())return;
    const promise=getCurrentWindow().onCloseRequested(async event=>{
      event.preventDefault();if(tasks.getSnapshot().activeId){tasks.notify('info','İşlem tamamlanmadan pencere kapatılamaz.','project-close-busy');return;}
      try{await flushRef.current();await getCurrentWindow().destroy();}catch(error){tasks.reportError(error,'project-close-save');}
    });
    return()=>{void promise.then(stop=>stop()).catch(error=>tasks.reportError(error));};
  },[]);
  return {ready,failed,loading:!ready&&!failed,saveState,flush,enable:()=>{setFailed(false);setReady(true);}};
}
