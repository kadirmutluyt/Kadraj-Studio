import {memo,useEffect,useRef,type RefObject} from 'react';
import type { EditCue } from './document';
import { yellow, type SubtitleStyle } from './style';
import {drawSubtitle,layoutSubtitle,type Layout} from './layout';
import {qualities,type PreviewQuality} from '../effects/particles';
export const SubtitleCanvas=memo(function SubtitleCanvas({video,source,cues,base,quality,timelineTime}:{video:RefObject<HTMLVideoElement|null>;source:string;cues:EditCue[];base:SubtitleStyle;quality:PreviewQuality;timelineTime?:number}){
  const canvas=useRef<HTMLCanvasElement>(null),latest=useRef({cues,base,quality,timelineTime}),invalidate=useRef<()=>void>(()=>{});
  latest.current={cues,base,quality,timelineTime};
  useEffect(()=>{
    const v=video.current,el=canvas.current;if(!v||!el)return;const ctx=el.getContext('2d');if(!ctx)return;
    let frame:number|undefined,raf:number|undefined,disposed=false,key='',box:Layout|undefined;
    const draw=(time=v.currentTime)=>{time=latest.current.timelineTime??time;if(disposed||document.hidden)return;const q=qualities[latest.current.quality];if(el.width!==q.width||el.height!==q.height){el.width=q.width;el.height=q.height;}ctx.clearRect(0,0,el.width,el.height);
      const cue=latest.current.cues.find(c=>time>=c.start&&time<c.end);if(!cue)return;const s={...yellow,...latest.current.base,...cue.style} as SubtitleStyle,newKey=JSON.stringify([cue.text,s]);if(key!==newKey){key=newKey;box=layoutSubtitle(ctx,cue.text,s);}drawSubtitle(ctx,cue,s,time,q.width/1080,box);
    };
    const cancel=()=>{if(frame!==undefined){if(v.cancelVideoFrameCallback)v.cancelVideoFrameCallback(frame);else cancelAnimationFrame(frame);frame=undefined;}if(raf!==undefined){cancelAnimationFrame(raf);raf=undefined;}};
    const schedule=()=>{if(latest.current.timelineTime!==undefined||disposed||document.hidden||v.paused||v.ended||!latest.current.cues.length||frame!==undefined)return;if(v.requestVideoFrameCallback)frame=v.requestVideoFrameCallback((_now,m)=>{frame=undefined;draw(m.mediaTime);schedule();});else frame=requestAnimationFrame(()=>{frame=undefined;draw();schedule();});};
    const refresh=()=>{cancel();if(!document.hidden)raf=requestAnimationFrame(()=>{raf=undefined;draw();schedule();});};invalidate.current=refresh;
    for(const name of ['loadeddata','seeked','play','pause','ended'])v.addEventListener(name,refresh);document.addEventListener('visibilitychange',refresh);refresh();
    return()=>{disposed=true;cancel();for(const name of ['loadeddata','seeked','play','pause','ended'])v.removeEventListener(name,refresh);document.removeEventListener('visibilitychange',refresh);el.width=1;el.height=1;};
  },[source,video]);
  useEffect(()=>invalidate.current(),[cues,base,quality,timelineTime]);
  return <canvas className="subtitle-canvas" ref={canvas} width={1} height={1} aria-hidden="true"/>;
});
