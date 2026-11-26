import type {Sequence} from '../editor/sequence.ts';
import {assertTiming} from './timing.ts';
import type { Cue, Word } from '../types.ts';
export type Grouping=1|2|3|4|5|'auto';
export interface Token {id:string;text:string;start:number|null;end:number|null;estimated:boolean}
export interface EditCue extends Cue {words:Token[];style?:Record<string,unknown>}
export interface SubtitleDocument {version:1;sequence?:Sequence;cues:EditCue[];grouping:Grouping;defaultStyle?:Record<string,unknown>;importWarnings?:string[]}
export const emptyDocument=():SubtitleDocument=>({version:1,cues:[],grouping:3});
const parts=(text:string)=>text.trim().split(/\s+/u).filter(Boolean);
const id=()=>crypto.randomUUID();
export function fromRecognition(cues:Cue[],words:Word[],grouping:Grouping=3):SubtitleDocument {
  return {version:1,grouping,cues:cues.map(c=>{
    const inside=words.filter(w=>w.start>=c.start-.001&&w.end<=c.end+.001);
    const tokens=parts(c.text);return {...c,id:id(),words:tokens.map((text,i)=>({id:id(),text,start:inside.length===tokens.length?inside[i].start:null,end:inside.length===tokens.length?inside[i].end:null,estimated:inside.length===tokens.length&&inside[i].estimated===true}))};
  })};
}
export function editText(doc:SubtitleDocument,cueId:string,text:string):SubtitleDocument {
  return {...doc,cues:doc.cues.map(c=>{if(c.id!==cueId)return c;const next=parts(text);
    return {...c,text,words:next.map((word,i)=>next.length===c.words.length?{...c.words[i],text:word}:{id:id(),text:word,start:null,end:null,estimated:false})};})};
}
export function hasWordTimes(c:EditCue):boolean {
 let cursor=c.start;
 if(c.words.length!==parts(c.text).length||!c.words.length)return false;
 for(const w of c.words){if(w.start===null||w.end===null||!Number.isFinite(w.start)||!Number.isFinite(w.end)||w.start<cursor-.001||w.end<=w.start||w.end>c.end+.001)return false;cursor=w.end;}
 return true;
}
export function estimateTimes(doc:SubtitleDocument):SubtitleDocument {
  return {...doc,cues:doc.cues.map(c=>hasWordTimes(c)?c:{...c,words:c.words.map((w,i)=>({...w,start:c.start+(c.end-c.start)*i/c.words.length,end:c.start+(c.end-c.start)*(i+1)/c.words.length,estimated:true}))})};
}
export function regroupDocument(doc:SubtitleDocument,count:Grouping):SubtitleDocument {
  doc=assertTiming(doc);
  if(doc.cues.some(c=>!c.text.trim()||!c.words.length||c.words.some(w=>w.start===null||w.end===null)))throw Error('Kelime sayısı değiştiği için zamanlar belirsiz. Mevcut düzenlemeler korundu.');
  const groups:EditCue[]=[];let block:Token[]=[],style:EditCue['style'];
  const flush=()=>{if(block.length){groups.push({id:id(),text:block.map(w=>w.text).join(' '),start:block[0].start!,end:block.at(-1)!.end!,words:block,style});block=[];}};
  for(const cue of doc.cues){if(JSON.stringify(style)!==JSON.stringify(cue.style)){flush();style=cue.style;}
    for(const word of cue.words){if(word.estimated)flush();if(block.length&&word.start!-block.at(-1)!.end!>.45)flush();block.push(word);
      if(word.estimated||block.length>=(count==='auto'?5:count)||/[.!?…:;]["'”)]*$/.test(word.text)||(count==='auto'&&(block.map(w=>w.text).join(' ').length>=28||word.end!-block[0].start!>=1.8)))flush();}}
  flush();return {...doc,cues:groups,grouping:count};
}
export function splitCue(doc:SubtitleDocument,cueId:string,index:number):SubtitleDocument {
  const selected=doc.cues.find(c=>c.id===cueId);if(selected)assertTiming({...doc,cues:[selected]});
  const c=doc.cues.find(c=>c.id===cueId);if(!c||index<1||index>=c.words.length)throw Error('Bölme noktası iki kelimenin arasında olmalı.');
  const boundary=c.words[index].start;if(boundary===null||c.words[index-1].end===null)throw Error('Bölmek için önce belirsiz kelime zamanlarını onaylayın.');
  const a=c.words.slice(0,index),b=c.words.slice(index);
  return {...doc,cues:doc.cues.flatMap(item=>item.id!==cueId?[item]:[{...c,id:id(),text:a.map(w=>w.text).join(' '),end:a.at(-1)!.end!,words:a},{...c,id:id(),text:b.map(w=>w.text).join(' '),start:boundary,words:b}])};
}
export function mergeCue(doc:SubtitleDocument,cueId:string):SubtitleDocument {
  const i=doc.cues.findIndex(c=>c.id===cueId),a=doc.cues[i],b=doc.cues[i+1];if(!a||!b)throw Error('Birleştirilecek sonraki altyazı yok.');
  if(a.end<=a.start||b.end<=b.start||b.start<a.end-.001)throw Error('Birleştirilecek blokların zamanlarını düzeltin.');
  if(JSON.stringify(a.style)!==JSON.stringify(b.style))throw Error('Stiller farklı. Birleştirmeden önce aynı stili uygulayın; düzenlemeler korundu.');
  return {...doc,cues:[...doc.cues.slice(0,i),{...a,text:a.text+' '+b.text,end:b.end,words:[...a.words,...b.words]},...doc.cues.slice(i+2)]};
}
export function timeCue(doc:SubtitleDocument,cueId:string,start:number,end:number,duration:number):SubtitleDocument {
  const i=doc.cues.findIndex(c=>c.id===cueId),cue=doc.cues[i];
  if(!cue||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>duration||start<(doc.cues[i-1]?.end??0)||end>(doc.cues[i+1]?.start??duration))throw Error('Zaman aralığı geçersiz veya başka altyazıyla çakışıyor.');
  const map=(t:number|null)=>t===null||cue.end<=cue.start?null:start+(t-cue.start)*(end-start)/(cue.end-cue.start);
  return {...doc,cues:doc.cues.map(c=>c.id!==cueId?c:{...c,start,end,words:c.words.map(w=>({...w,start:map(w.start),end:map(w.end)}))})};
}
export interface History {past:SubtitleDocument[];present:SubtitleDocument;future:SubtitleDocument[];key?:string;at?:number}
export function changeHistory(h:History,next:SubtitleDocument,key?:string,now=Date.now()):History {
  const coalesce=key&&h.key===key&&now-(h.at??0)<700;
  return {past:coalesce?h.past:[...h.past,h.present].slice(-60),present:next,future:[],key,at:now};
}
export function undoHistory(h:History):History {return h.past.length?{past:h.past.slice(0,-1),present:h.past.at(-1)!,future:[h.present,...h.future]}:h;}
export function redoHistory(h:History):History {return h.future.length?{past:[...h.past,h.present],present:h.future[0],future:h.future.slice(1)}:h;}

export function deleteCue(doc:SubtitleDocument,cueId:string):SubtitleDocument {return {...doc,cues:doc.cues.filter(c=>c.id!==cueId)};}
