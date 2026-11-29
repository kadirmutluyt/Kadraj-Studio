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
 if(!s.clips.length)return 'MP4 için toplam en az bir video/görsel/ses klibi gerekir.';
 const assets=new Map(s.assets.map(a=>[a.id,a]));
 const events=s.clips.filter(c=>assets.get(c.assetId)?.kind!=='audio').flatMap(c=>[{time:Math.round(c.timelineStart*1e7)/1e7,delta:1,video:assets.get(c.assetId)?.kind==='video'},{time:Math.round((c.timelineStart+c.duration)*1e7)/1e7,delta:-1,video:assets.get(c.assetId)?.kind==='video'}]).sort((a,b)=>a.time-b.time||a.delta-b.delta);
 let visual=0,video=0;for(const e of events){visual+=e.delta;if(e.video)video+=e.delta;if(video>2||visual>4)return 'Aynı anda en fazla 2 video ve toplam 4 görsel katman destekleniyor.';}

}

export type Transform=typeof identity;
export function dragTransform(t:Transform,dx:number,dy:number,snap:number,alt=false){
 const x=Math.max(-10800,Math.min(10800,t.x+dx)),y=Math.max(-19200,Math.min(19200,t.y+dy));
 return {...t,x:!alt&&Math.abs(x)<snap?0:x,y:!alt&&Math.abs(y)<snap?0:y};
}
export function resizeTransform(t:Transform,rect:ReturnType<typeof layerRect>,corner:number,dx:number,dy:number){
 const sx=corner%2?1:-1,sy=corner>1?1:-1;
 const ratio=Math.max(.01/t.scale,Math.min(10/t.scale,1+(sx*dx*rect.width+sy*dy*rect.height)/(rect.width**2+rect.height**2)));
 return {...t,scale:t.scale*ratio,x:Math.max(-10800,Math.min(10800,t.x+sx*rect.width*(ratio-1)/2)),y:Math.max(-19200,Math.min(19200,t.y+sy*rect.height*(ratio-1)/2))};
}
