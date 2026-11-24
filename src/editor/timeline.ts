import {timeCue,type SubtitleDocument} from '../subtitles/document.ts';
export type EditMode='move'|'start'|'end';
const clamp=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,n));
export function editTimeline(doc:SubtitleDocument,id:string,mode:EditMode,delta:number,duration:number):SubtitleDocument {
 if(delta===0||!Number.isFinite(delta)||!Number.isFinite(duration)||duration<=0)return doc;
 const cues=[...doc.cues].sort((a,b)=>a.start-b.start),i=cues.findIndex(c=>c.id===id),c=cues[i];
 if(!c||c.start<0||c.end<=c.start||c.end>duration||!Number.isFinite(c.start+c.end))return doc;
 const low=cues[i-1]?.end??0,high=cues[i+1]?.start??duration;
 if(low>c.start||high<c.end)return doc;
 const length=c.end-c.start,minLength=Math.min(.04,length);let start=c.start,end=c.end;
 const snap=(t:number)=>Math.round(t*100)/100;
 if(mode==='move'){start=clamp(snap(start+delta),low,high-length);end=start+length;}
 else if(mode==='start')start=clamp(snap(start+delta),low,end-minLength);
 else end=clamp(snap(end+delta),start+minLength,high);
 if(Math.abs(start-c.start)<1e-9&&Math.abs(end-c.end)<1e-9)return doc;
 return timeCue({...doc,cues},id,start,end,duration);
}
export function zoomAt(scale:number,next:number,scroll:number,x:number,width:number,duration:number){
 const min=Math.max(.5,width/Math.max(.01,duration)),max=Math.max(400,min*8);
 next=clamp(next,min,max);
 return {scale:next,scroll:clamp((scroll+x)/scale*next-x,0,Math.max(0,duration*next-width))};
}
export function tickStep(scale:number){const raw=Math.max(.01,80/scale),power=10**Math.floor(Math.log10(raw));return ([1,2,5,10].find(n=>n*power>=raw)??10)*power;}
export function timeAt(clientX:number,left:number,scroll:number,scale:number,duration:number){return clamp((clientX-left+scroll)/scale,0,duration);}

// A fixed pixel radius keeps magnetism gentle at every zoom level.
export function snapDelta(doc:SubtitleDocument,id:string,mode:EditMode,delta:number,playhead:number,duration:number,radius:number){
 const cue=doc.cues.find(c=>c.id===id);if(!cue)return delta;
 const targets=[0,duration,playhead,...doc.cues.filter(c=>c.id!==id).flatMap(c=>[c.start,c.end])];
 const edges=mode==='move'?[cue.start+delta,cue.end+delta]:[mode==='start'?cue.start+delta:cue.end+delta];
 let shift=0,best=radius;
 for(const edge of edges)for(const t of targets){const d=t-edge;if(Math.abs(d)<best){best=Math.abs(d);shift=d;}}
 return delta+shift;
}
