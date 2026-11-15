import {builtins,validStyle,type SubtitleStyle} from './style.ts';
export interface UserPreset {id:string;name:string;style:SubtitleStyle}
export function validatePresets(raw:unknown):UserPreset[]{
  const data=raw as {format:string;version:number;presets:UserPreset[]};
  if(!data||data.format!=='kadraj-subtitle-presets'||data.version!==1||!Array.isArray(data.presets)||data.presets.length>100)throw Error('Geçersiz altyazı preset dosyası.');
  const ids=new Set<string>(),names=new Set(builtins.map(p=>p.name.toLocaleLowerCase('tr')));
  return data.presets.map(p=>{if(typeof p.id!=='string'||!p.id.startsWith('user-')||ids.has(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>80||names.has(p.name.toLocaleLowerCase('tr')))throw Error('Preset adı veya kimliği geçersiz.');ids.add(p.id);names.add(p.name.toLocaleLowerCase('tr'));return {...p,style:validStyle(p.style)};});
}
export const presetData=(presets:UserPreset[])=>({format:'kadraj-subtitle-presets',version:1,presets});
export function savePreset(current:UserPreset[],name:string,style:SubtitleStyle,id?:string):UserPreset[]{
  if(id&&!current.some(p=>p.id===id))throw Error('Temel preset değiştirilemez.');
  const value={id:id??'user-'+crypto.randomUUID(),name:name.trim(),style:validStyle(style)};
  return validatePresets(presetData(id?current.map(p=>p.id===id?value:p):[...current,value]));
}
export function deletePreset(current:UserPreset[],id:string):UserPreset[]{if(!current.some(p=>p.id===id))throw Error('Temel preset silinemez.');return current.filter(p=>p.id!==id);}
