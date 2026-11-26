import {validateSequence} from '../editor/sequence.ts';
import type { SubtitleDocument } from './document.ts';
import {validStyle} from './style.ts';
import {definitions,type Effect} from '../effects/model.ts';
export interface Project {format:'kadraj-project';version:1;updatedAt:string;document:SubtitleDocument;media?:{path:string};settings:Record<string,unknown>;effects:unknown[];script:string;alignment?:unknown}
export class LatestWriter<T> {
  private latest?:T;private saved?:T;private running?:Promise<void>;
  private write:(data:T)=>Promise<unknown>;
  constructor(write:(data:T)=>Promise<unknown>){this.write=write;}
  set(data:T){this.latest=data;}
  flush():Promise<void>{
    if(this.running)return this.running;
    this.running=Promise.resolve().then(async()=>{while(this.latest!==undefined&&this.latest!==this.saved){const data=this.latest;await this.write(data);this.saved=data;}}).finally(()=>{this.running=undefined;});
    return this.running;
  }
}
export function validateProject(value:unknown):Project {
  const p=value as Project;
  if(!p||p.format!=='kadraj-project'||p.version!==1||!Number.isFinite(Date.parse(p.updatedAt))||!p.document||p.document.version!==1||!Array.isArray(p.document.cues)||p.document.cues.length>10000||!p.settings||!Array.isArray(p.effects)||p.effects.length>8||typeof p.script!=='string')throw Error('Geçersiz veya desteklenmeyen proje dosyası.');
  if(p.document.sequence!==undefined)validateSequence(p.document.sequence);
  if(p.media&&typeof p.media.path!=='string')throw Error('Proje videosu geçersiz.');
  if(![1,2,3,4,5,'auto'].includes(p.document.grouping)||!['pad','crop'].includes(String(p.settings.fit))||![1,2,3,4,5,'auto'].includes(p.settings.wordsPerBlock as number))throw Error('Proje ayarları geçersiz.');
  if(p.document.defaultStyle)validStyle(p.document.defaultStyle);
  const effectIds=new Set<string>();
  for(const [index,value] of p.effects.entries()){
    const e=value as Effect;
    if(!e||!['vignette','floating_dust'].includes(e.type)||typeof e.id!=='string'||effectIds.has(e.id)||e.order!==index||typeof e.enabled!=='boolean'||!e.parameters)throw Error('Proje efektleri geçersiz.');
    effectIds.add(e.id);const fields=definitions[e.type].parameters;
    if(Object.keys(e.parameters).length!==Object.keys(fields).length)throw Error('Proje efekt parametreleri geçersiz.');
    for(const [k,range] of Object.entries(fields)){const n=e.parameters[k];if(!Number.isFinite(n)||n<range.min||n>range.max)throw Error('Proje efekt parametreleri geçersiz.');}
  }
  if(p.alignment){const a=p.alignment as {status:string;sourceText:string;alignedWords:unknown[];issues:unknown[]};if(!['ok','needs_review','failed'].includes(a.status)||typeof a.sourceText!=='string'||!Array.isArray(a.alignedWords)||!Array.isArray(a.issues))throw Error('Proje eşleştirme raporu geçersiz.');}
  const ids=new Set<string>();
  if(p.document.importWarnings&&(!Array.isArray(p.document.importWarnings)||p.document.importWarnings.some(w=>typeof w!=='string')))throw Error('Proje uyarıları geçersiz.');
  for(const c of p.document.cues){
    if(typeof c.id!=='string'||ids.has(c.id)||typeof c.text!=='string'||c.text.length>2000||!Number.isFinite(c.start)||!Number.isFinite(c.end)||!Array.isArray(c.words)||c.words.length>500)throw Error('Proje altyazıları geçersiz.');
    ids.add(c.id);
    if(c.style)validStyle(c.style);
    for(const w of c.words)if(typeof w.id!=='string'||typeof w.text!=='string'||(w.start!==null&&!Number.isFinite(w.start))||(w.end!==null&&!Number.isFinite(w.end)))throw Error('Proje kelime zamanları geçersiz.');
  }
  return p;
}
