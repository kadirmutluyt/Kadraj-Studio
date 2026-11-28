import {validateSequence,type Sequence,type Clip} from './sequence.ts';
export const identity={x:0,y:0,scale:1,opacity:1};
export function transformClip(s:Sequence,id:string,value:NonNullable<Clip['transform']>){return validateSequence({...s,clips:s.clips.map(c=>c.id===id?{...c,transform:value}:c)});}
export function hasTransform(c:Clip){return !!c.transform&&Object.entries(identity).some(([key,value])=>c.transform![key as keyof typeof identity]!==value);}
export function layered(s:Sequence){
 if(s.clips.some(c=>hasTransform(c)||s.assets.find(a=>a.id===c.assetId)?.kind==='image'))return true;
 const v=s.clips.filter(c=>s.assets.find(a=>a.id===c.assetId)?.kind==='video').sort((a,b)=>a.timelineStart-b.timelineStart);
 return v.some((c,i)=>i>0&&c.timelineStart<v[i-1].timelineStart+v[i-1].duration);
}
