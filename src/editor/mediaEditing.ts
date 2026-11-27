import {preparePlayback} from './playback.ts';
import {cleanAutomaticTracks} from './tracks.ts';
import type {SubtitleDocument} from '../subtitles/document.ts';
import {addClip,moveClip,trimClip,deleteClip,type Sequence} from './sequence.ts';
import type {EditMode} from './timeline.ts';
export const mediaId=(id:string)=>'media:'+id;
export const isMediaId=(id:string)=>id.startsWith('media:');
export function removeItem(doc:SubtitleDocument,id:string){return isMediaId(id)&&doc.sequence?{...doc,sequence:cleanAutomaticTracks(deleteClip(doc.sequence,id.slice(6)))}:{...doc,cues:doc.cues.filter(c=>c.id!==id)};}
export function placeAsset(s:Sequence,assetId:string,trackId:string,time:number){
 const a=s.assets.find(a=>a.id===assetId);if(!a)throw Error('Medya bulunamadı.');
 const next=addClip(s,{id:crypto.randomUUID(),assetId,trackId,timelineStart:Math.max(0,time),sourceStart:0,sourceEnd:a.duration,duration:a.duration,volume:1});
 preparePlayback(next);return next;
}
export function editMedia(doc:SubtitleDocument,id:string,mode:EditMode,delta:number):SubtitleDocument {
 const s=doc.sequence,c=s?.clips.find(c=>mediaId(c.id)===id);if(!s||!c||!Number.isFinite(delta)||delta===0)return doc;
 const a=s.assets.find(a=>a.id===c.assetId)!;
 const others=s.clips.filter(v=>v.trackId===c.trackId&&v.id!==c.id);
 const low=Math.max(0,...others.filter(v=>v.timelineStart<c.timelineStart).map(v=>v.timelineStart+v.duration));
 const high=Math.min(Infinity,...others.filter(v=>v.timelineStart>=c.timelineStart+c.duration).map(v=>v.timelineStart));
 const minLength=Math.min(.04,c.duration);
 const clamp=(v:number,l:number,h:number)=>Math.max(l,Math.min(h,v));
 let next:Sequence;
 if(mode==='move')next=moveClip(s,c.id,clamp(c.timelineStart+delta,low,high-c.duration));
 else if(mode==='start')next=trimClip(s,c.id,'start',clamp(c.sourceStart+delta,Math.max(0,c.sourceStart+low-c.timelineStart),c.sourceEnd-minLength));
 else next=trimClip(s,c.id,'end',clamp(c.sourceEnd+delta,c.sourceStart+minLength,Math.min(a.duration,c.sourceStart+high-c.timelineStart)));
 return {...doc,sequence:next};
}
export function mediaCues(s?:Sequence){return s?.clips.map(c=>({id:mediaId(c.id),start:c.timelineStart,end:c.timelineStart+c.duration,text:s.assets.find(a=>a.id===c.assetId)?.path.split(/[\\/]/).pop()??'Medya',words:[],trackId:c.trackId}))??[];}
