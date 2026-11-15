import type { SubtitleDocument } from './document.ts';
export interface Project {format:'kadraj-project';version:1;updatedAt:string;document:SubtitleDocument;media?:{path:string};settings:Record<string,unknown>;effects:unknown[];script:string;alignment?:unknown}
export function validateProject(value:unknown):Project {
  const p=value as Project;
  if(!p||p.format!=='kadraj-project'||p.version!==1||!Number.isFinite(Date.parse(p.updatedAt))||!p.document||p.document.version!==1||!Array.isArray(p.document.cues)||p.document.cues.length>10000||!p.settings||!Array.isArray(p.effects)||p.effects.length>8||typeof p.script!=='string')throw Error('Geçersiz veya desteklenmeyen proje dosyası.');
  if(p.media&&typeof p.media.path!=='string')throw Error('Proje videosu geçersiz.');
  let end=0;const ids=new Set<string>();
  for(const c of p.document.cues){
    if(typeof c.id!=='string'||ids.has(c.id)||typeof c.text!=='string'||c.text.length>2000||!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<end-.001||c.end<=c.start||!Array.isArray(c.words)||c.words.length>500)throw Error('Proje altyazıları geçersiz.');
    ids.add(c.id);end=c.end;
    for(const w of c.words)if(typeof w.id!=='string'||typeof w.text!=='string'||(w.start!==null&&!Number.isFinite(w.start))||(w.end!==null&&!Number.isFinite(w.end)))throw Error('Proje kelime zamanları geçersiz.');
  }
  return p;
}
