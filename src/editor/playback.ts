import {compileSequence,type Sequence} from './sequence.ts';
export type Resolved=ReturnType<ReturnType<typeof compileSequence>>;
export class PlaybackClock {
 time=0;playing=false;private last=0;
 duration:number;
 constructor(duration:number){this.duration=duration;}
 seek(time:number){this.time=Math.max(0,Math.min(this.duration,Number.isFinite(time)?time:0));}
 play(now:number){if(this.time>=this.duration)this.time=0;this.last=now;this.playing=true;}
 pause(){this.playing=false;}
 tick(now:number,ready=true){if(this.playing){if(ready)this.seek(this.time+Math.max(0,now-this.last)/1000);this.last=now;if(this.time>=this.duration)this.pause();}return this.time;}
}
export function preparePlayback(s:Sequence){
 const resolve=compileSequence(s),videoIds=new Set(s.assets.filter(a=>a.kind==='video').map(a=>a.id));
 const videos=s.clips.filter(c=>videoIds.has(c.assetId)).sort((a,b)=>a.timelineStart-b.timelineStart);
 for(let i=1;i<videos.length;i++)if(videos[i].timelineStart<videos[i-1].timelineStart+videos[i-1].duration-1e-7)throw Error('Aynı anda birden fazla video katmanı önizlenemiyor. Video kliplerini çakışmayacak şekilde yerleştirin.');
 return {resolve,duration:s.clips.reduce((n,c)=>Math.max(n,c.timelineStart+c.duration),0)};
}
