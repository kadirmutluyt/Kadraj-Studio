import { memo, useEffect, useRef, type RefObject } from 'react';
import { LivePreview, type LiveSettings, type LiveStatus } from './live';

export const LiveEffects=memo(function LiveEffects({video,source,settings,onStatus}:{video:RefObject<HTMLVideoElement|null>;source:string;settings:LiveSettings;onStatus:(status:LiveStatus,error?:unknown)=>void}) {
  const canvas=useRef<HTMLCanvasElement>(null),controller=useRef<LivePreview|null>(null),latest=useRef(settings);
  latest.current=settings;
  useEffect(()=>{
    if(!canvas.current||!video.current)return;
    const live=new LivePreview(canvas.current,video.current,onStatus);controller.current=live;live.update(latest.current);
    return()=>{live.dispose();controller.current=null;};
  },[video,source,onStatus]);
  useEffect(()=>controller.current?.update(settings),[settings]);
  return <canvas ref={canvas} className="live-effects" width={1} height={1} hidden aria-hidden="true"/>;
});
