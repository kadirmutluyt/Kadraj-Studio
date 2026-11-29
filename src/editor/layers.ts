import {validateSequence,type Sequence,type Clip} from './sequence.ts';
export const identity={x:0,y:0,scale:1,opacity:1};
export function transformClip(s:Sequence,id:string,value:NonNullable<Clip['transform']>){return validateSequence({...s,clips:s.clips.map(c=>c.id===id?{...c,transform:value}:c)});}
export function hasTransform(c:Clip){return !!c.transform&&Object.entries(identity).some(([key,value])=>c.transform![key as keyof typeof identity]!==value);}
export function layered(s:Sequence){
 if(s.clips.some(c=>hasTransform(c)||s.assets.find(a=>a.id===c.assetId)?.kind==='image'))return true;
 const v=s.clips.filter(c=>s.assets.find(a=>a.id===c.assetId)?.kind==='video').sort((a,b)=>a.timelineStart-b.timelineStart);
 return v.some((c,i)=>i>0&&c.timelineStart<v[i-1].timelineStart+v[i-1].duration);
}

/** Fit source, scale about its center, then translate in 1080x1920 output pixels. */
export function layerRect(width:number,height:number,fit:'pad'|'crop',t=identity){
 const k=(fit==='crop'?Math.max(1080/width,1920/height):Math.min(1080/width,1920/height))*t.scale;
 return {width:width*k,height:height*k,x:(1080-width*k)/2+t.x,y:(1920-height*k)/2+t.y};
}
export function exportIssue(s:Sequence):string|undefined {
 try{validateSequence(s);}catch{return 'Geçersiz timeline veya medya referansı.';}
 if(!s.clips.length||s.clips.length>16)return 'MP4 için toplam 1–16 video/görsel/ses klibi gerekir.';
 const assets=new Map(s.assets.map(a=>[a.id,a]));
 for(const c of s.clips){const active=s.clips.filter(v=>v.timelineStart<=c.timelineStart&&c.timelineStart<v.timelineStart+v.duration);
  if(active.filter(v=>assets.get(v.assetId)?.kind==='video').length>2||active.filter(v=>assets.get(v.assetId)?.kind!=='audio').length>4)return 'Aynı anda en fazla 2 video ve toplam 4 görsel katman destekleniyor.';
 }
}
