/** Local edit decision model. Seconds throughout; playback resources never persist here.
 * Independently implemented; no upstream source code copied.
 */
export type MediaKind='video'|'audio'|'image';
export type TrackKind='video'|'audio'|'subtitle';
export interface Asset {id:string;path:string;kind:MediaKind;duration:number;hasAudio?:boolean}
export interface Track {id:string;kind:TrackKind;name:string;automatic?:boolean}
export interface Clip {id:string;trackId:string;assetId:string;timelineStart:number;sourceStart:number;sourceEnd:number;duration:number;volume:number;transform?:{x:number;y:number;scale:number;opacity:number}}
export interface Sequence {version:1;assets:Asset[];tracks:Track[];clips:Clip[]}
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const validId=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=200;
const fail=():never=>{throw Error('Geçersiz kanal/klip verisi. Kaynak aralığını ve çakışmaları kontrol edin.');};
export function validateSequence(value:unknown):Sequence {
 const s=value as Sequence;
 if(!s||s.version!==1||!Array.isArray(s.assets)||!Array.isArray(s.tracks)||!Array.isArray(s.clips)||s.tracks.length>128)fail();
 const assets=new Map<string,Asset>(),tracks=new Map<string,Track>(),ids=new Set<string>();
 for(const a of s.assets){if(!a||!validId(a.id)||assets.has(a.id)||!['video','audio','image'].includes(a.kind)||typeof a.path!=='string'||!a.path.trim()||/^(https?:|data:|blob:)/i.test(a.path)||!finite(a.duration)||a.duration<=0)fail();assets.set(a.id,a);}
 for(const t of s.tracks){if(!t||!validId(t.id)||tracks.has(t.id)||!['video','audio','subtitle'].includes(t.kind)||typeof t.name!=='string')fail();tracks.set(t.id,t);}
 if(s.tracks.filter(t=>t.kind==='subtitle').length!==1)fail();
 const lanes=new Map<string,Clip[]>();
 for(const c of s.clips){
  if(!c||!validId(c.id)||ids.has(c.id))fail();ids.add(c.id);
  const a=assets.get(c.assetId),t=tracks.get(c.trackId);
  if(!a||!t||t.kind!==(a.kind==='image'?'video':a.kind)||![c.timelineStart,c.sourceStart,c.sourceEnd,c.duration,c.volume].every(finite)||!finite(c.timelineStart+c.duration)||c.timelineStart<0||c.sourceStart<0||(a.kind!=='image'&&c.sourceEnd>a.duration)||c.sourceEnd<=c.sourceStart||Math.abs(c.duration-(c.sourceEnd-c.sourceStart))>1e-7||c.volume<0||c.volume>1)fail();
  if(c.transform&&(![c.transform.x,c.transform.y,c.transform.scale,c.transform.opacity].every(finite)||Math.abs(c.transform.x)>10800||Math.abs(c.transform.y)>19200||c.transform.scale<.01||c.transform.scale>10||c.transform.opacity<0||c.transform.opacity>1))fail();
  const lane=lanes.get(c.trackId)??[];lane.push(c);lanes.set(c.trackId,lane);
 }
 for(const lane of lanes.values()){lane.sort((a,b)=>a.timelineStart-b.timelineStart);for(let i=1;i<lane.length;i++)if(lane[i].timelineStart<lane[i-1].timelineStart+lane[i-1].duration-1e-7)fail();}
 return s;
}
export function emptySequence():Sequence{return {version:1,assets:[],tracks:[{id:'video',kind:'video',name:'Video'},{id:'audio',kind:'audio',name:'Ses'},{id:'subtitles',kind:'subtitle',name:'Altyazılar'}],clips:[]};}
export function legacySequence(path:string,duration:number):Sequence {
 return validateSequence({...emptySequence(),assets:[{id:'source',path,kind:'video',duration}],clips:[{id:'source-clip',assetId:'source',trackId:'video',timelineStart:0,sourceStart:0,sourceEnd:duration,duration,volume:1}]});
}
export function addAsset(s:Sequence,a:Asset):Sequence{return validateSequence({...s,assets:[...s.assets,a]});}
export function addClip(s:Sequence,c:Clip):Sequence{return validateSequence({...s,clips:[...s.clips,c]});}
function update(s:Sequence,id:string,change:(c:Clip)=>Clip):Sequence {
 if(!s.clips.some(c=>c.id===id))throw Error('Klip bulunamadı.');
 return validateSequence({...s,clips:s.clips.map(c=>c.id===id?change(c):c)});
}
export function moveClip(s:Sequence,id:string,timelineStart:number,trackId?:string){return update(s,id,c=>({...c,timelineStart,trackId:trackId??c.trackId}));}
/** Trim changes the source edge and corresponding timeline edge; no implicit ripple. */
export function trimClip(s:Sequence,id:string,edge:'start'|'end',sourceTime:number){return update(s,id,c=>edge==='start'?{...c,sourceStart:sourceTime,timelineStart:c.timelineStart+sourceTime-c.sourceStart,duration:c.sourceEnd-sourceTime}:{...c,sourceEnd:sourceTime,duration:sourceTime-c.sourceStart});}
export function volumeClip(s:Sequence,id:string,volume:number){return update(s,id,c=>({...c,volume}));}
export function deleteClip(s:Sequence,id:string){const clips=s.clips.filter(c=>c.id!==id);return validateSequence({...s,clips,tracks:s.tracks.filter(t=>!t.automatic||t.kind==='subtitle'||clips.some(c=>c.trackId===t.id))});}
export function splitClip(s:Sequence,id:string,time:number,rightId=crypto.randomUUID()):Sequence {
 const c=s.clips.find(c=>c.id===id);if(!c||!finite(time)||time<=c.timelineStart||time>=c.timelineStart+c.duration)throw Error('Bölme noktası klibin içinde olmalı.');
 const offset=time-c.timelineStart,source=c.sourceStart+offset;
 return validateSequence({...s,clips:s.clips.flatMap(v=>v.id!==id?[v]:[{...c,sourceEnd:source,duration:offset},{...c,id:rightId,timelineStart:time,sourceStart:source,duration:c.duration-offset}])});
}
/** Half-open intervals prevent double playback at a cut. Gaps resolve to no media. */
export function compileSequence(s:Sequence){
 validateSequence(s);
 const assets=new Map(s.assets.map(a=>[a.id,a]));
 const lanes=s.tracks.filter(t=>t.kind!=='subtitle').map(t=>s.clips.filter(c=>c.trackId===t.id).sort((a,b)=>a.timelineStart-b.timelineStart));
 return (time:number)=>{
  if(!finite(time)||time<0)return [];
  const active:Clip[]=[];
  for(const clips of lanes){let lo=0,hi=clips.length;while(lo<hi){const mid=(lo+hi)>>>1;if(clips[mid].timelineStart<=time)lo=mid+1;else hi=mid;}
   const c=clips[lo-1];if(c&&time<c.timelineStart+c.duration)active.push(c);
  }
  return active.map(c=>({clipId:c.id,trackId:c.trackId,asset:assets.get(c.assetId)!,sourceTime:c.sourceStart+time-c.timelineStart,volume:c.volume}));
 };
}
export function resolveSequence(s:Sequence,time:number){return compileSequence(s)(time);}
/** Gate until the application has a shared multi-media player and compositor. */
export function supportsLegacyPlayback(s:Sequence,path?:string):boolean {
 const c=s.clips[0],a=c&&s.assets.find(a=>a.id===c.assetId);
 return s.clips.length===1&&a?.kind==='video'&&a.path===path&&c.timelineStart===0&&c.sourceStart===0&&c.sourceEnd===a.duration&&c.volume===1&&!c.transform;
}

export function relinkAsset(s:Sequence,id:string,replacement:Omit<Asset,'id'>):Sequence {
 const old=s.assets.find(a=>a.id===id);if(!old||old.kind!==replacement.kind)throw Error('Aynı medya türünde bir dosya seçin.');
 if(replacement.kind!=='image'&&s.clips.some(c=>c.assetId===id&&c.sourceEnd>replacement.duration))throw Error('Yeni dosya mevcut kliplerin kaynak aralığından kısa.');
 return validateSequence({...s,assets:s.assets.map(a=>a.id===id?{...replacement,id}:a)});
}
