import {useEffect,useState} from 'react';
import {invoke,isTauri} from '@tauri-apps/api/core';
import {tasks} from '../tasks/runtime';
import {builtins,type SubtitleStyle} from './style';
import {validatePresets,presetData,savePreset,deletePreset,type UserPreset} from './presets';
export function PresetPanel({style,onApply,disabled}:{style:SubtitleStyle;onApply:(s:SubtitleStyle)=>void;disabled:boolean}) {
  const [custom,setCustom]=useState<UserPreset[]>([]),[selected,setSelected]=useState('kadraj-yellow'),[name,setName]=useState(''),[ready,setReady]=useState(false),[saving,setSaving]=useState(false);
  async function load(){try{const r=await invoke<{data:unknown}>('read_local',{slot:'subtitle-presets',path:null});setCustom(r.data?validatePresets(r.data):[]);setReady(true);}catch(e){tasks.reportError(e,'subtitle-presets-read');}}
  useEffect(()=>{if(isTauri())void load();},[]);
  async function write(action:()=>UserPreset[],message:string){setSaving(true);try{const next=action();await invoke('write_local',{slot:'subtitle-presets',path:null,data:presetData(next)});setCustom(next);tasks.notify('success',message);}catch(e){tasks.reportError(e);}finally{setSaving(false);}}
  return <fieldset className="subtitle-preset" disabled={disabled||saving}>
    <label>Altyazı preset'i<select value={selected} onChange={e=>{const p=[...builtins,...custom].find(p=>p.id===e.target.value);if(p){setSelected(p.id);setName(p.name);onApply({...p.style});}}}>{[...builtins,...custom].map(p=><option key={p.id} value={p.id}>{p.name}{p.id.startsWith('user-')?'':' · Temel'}</option>)}</select></label>
    <p className="hint">Temel preset'ler salt okunur. Değişiklikleri yeni adla kaydedin. Seçim mevcut uygulama alanına uygulanır.</p>
    <input aria-label="Özel altyazı preset adı" maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="Preset adı"/>
    <div className="row"><button disabled={!ready||!name.trim()} onClick={()=>void write(()=>savePreset(custom,name,style),'Altyazı preset’i kaydedildi.')}>Yeni kaydet</button><button disabled={!ready||!selected.startsWith('user-')} onClick={()=>void write(()=>savePreset(custom,name,style,selected),'Altyazı preset’i güncellendi.')}>Güncelle</button><button disabled={!ready||!selected.startsWith('user-')} onClick={()=>void write(()=>{const next=deletePreset(custom,selected);setSelected('kadraj-yellow');return next;},'Altyazı preset’i silindi.')}>Sil</button></div>
    {!ready&&<button disabled={!isTauri()} onClick={()=>void load()}>Preset kayıtlarını yeniden yükle</button>}
  </fieldset>;
}
