import {TransformOverlay,type TransformEditor,type VisualHit} from './TransformOverlay';
import {useEffect,useRef,useState} from 'react';
import type {PlayerProps} from './SequencePlayer';
import {compileSequence} from './sequence';
import {PlaybackClock} from './playback';
import {identity,layerRect} from './layers';
import {qualities} from '../effects/particles';
import {EffectGPU} from '../effects/gpu';
import {drawSubtitle,layoutSubtitle} from '../subtitles/layout';

export function LayerPlayer(props:PlayerProps & {previewVolumes?:Record<string,number>;editor?:Omit<TransformEditor,'getLayers'>;draft?:{id:string;value:typeof identity}|null}){
 const canvas=useRef<HTMLCanvasElement>(null),latest=useRef(props),saved=useRef(0),resume=useRef(false),refresh=useRef(()=>{});
 const hits=useRef<VisualHit[]>([]),shape=useRef('');const [,updateShape]=useState(0);
 const [error,setError]=useState('');latest.current=props;
 useEffect(()=>{refresh.current();},[props.settings,props.previewVolume,props.cues,props.base,props.draft,props.previewVolumes]);
 useEffect(()=>{
  const el=canvas.current!,ctx=el.getContext('2d')!,composition=document.createElement('canvas'),paint=composition.getContext('2d')!,effectCanvas=document.createElement('canvas');
  const resolve=compileSequence(props.sequence),clock=new PlaybackClock(Math.max(0,...props.sequence.clips.map(c=>c.timelineStart+c.duration)));
  clock.seek(saved.current);if(resume.current)clock.play(performance.now());setError('');
  const clips=new Map(props.sequence.clips.map(c=>[c.id,c]));let readyToPlay=false;
  const resources=new Map<string,HTMLMediaElement|HTMLImageElement>();let disposed=false,raf=0,last=-Infinity,gpu:EffectGPU|undefined,failed=false;
  function release(r:HTMLMediaElement|HTMLImageElement){r.onload=null;r.onerror=null;if(r instanceof HTMLMediaElement){r.pause();r.onloadeddata=null;r.onseeked=null;r.oncanplay=null;r.removeAttribute('src');r.load();}else r.removeAttribute('src');}
  function stop(){for(const r of resources.values())if(r instanceof HTMLMediaElement)r.pause();}
  function fail(message:string){if(disposed||failed)return;failed=true;clock.pause();stop();ctx.clearRect(0,0,el.width,el.height);setError(message);latest.current.onError(message);latest.current.onPlaying(false);}
  function draw(force=false){
   if(disposed||failed)return false;
   const p=latest.current,q=qualities[p.settings.quality],items=resolve(clock.time),visual=items.filter(i=>i.asset.kind!=='audio');
   if(visual.length>4||visual.filter(i=>i.asset.kind==='video').length>2||items.filter(i=>i.asset.kind==='audio').length>16){fail('Katman önizleme sınırı: aynı anda 2 video, toplam 4 görsel katman ve 16 ses. İçerik atlanmadı; oynatma durduruldu.');return false;}
   for(const [id,r] of resources)if(!items.some(i=>i.clipId===id)){release(r);resources.delete(id);}
   let ready=true;
   for(const item of items){let r=resources.get(item.clipId);
    if(!r){r=item.asset.kind==='image'?new Image():document.createElement(item.asset.kind==='video'?'video':'audio');r.crossOrigin='anonymous';r.onerror=()=>fail('Katman dosyası açılamadı: '+item.asset.path);
     if(r instanceof HTMLMediaElement){r.preload='auto';r.onloadeddata=()=>draw();r.onseeked=()=>draw();r.oncanplay=()=>draw();}else r.onload=()=>draw();
     resources.set(item.clipId,r);r.src=p.url(item.asset.path);
    }
    if(r instanceof HTMLMediaElement){r.volume=(p.previewVolumes?.[item.clipId]??item.volume)*(p.previewVolume??1);if(r.readyState>=1&&!r.seeking&&(force||Math.abs(r.currentTime-item.sourceTime)>.12))r.currentTime=item.sourceTime;ready=ready&&r.readyState>=2&&!r.seeking&&Math.abs(r.currentTime-item.sourceTime)<.15;}
    else ready=ready&&r.complete&&r.naturalWidth>0;
   }
   for(const r of resources.values())if(r instanceof HTMLMediaElement){if(clock.playing&&ready){if(r.paused)void r.play().catch(e=>{if(e.name!=='AbortError')fail(String(e));});}else r.pause();}
   if(el.width!==q.width||el.height!==q.height||composition.width!==q.width||composition.height!==q.height){el.width=composition.width=q.width;el.height=composition.height=q.height;}
   paint.globalAlpha=1;paint.fillStyle='black';paint.fillRect(0,0,q.width,q.height);
   hits.current=[];
   if(ready)for(const item of [...visual].reverse()){
    const r=resources.get(item.clipId)!,w=r instanceof HTMLVideoElement?r.videoWidth:(r as HTMLImageElement).naturalWidth,h=r instanceof HTMLVideoElement?r.videoHeight:(r as HTMLImageElement).naturalHeight;
    const c=clips.get(item.clipId)!,t=p.draft?.id===c.id?p.draft.value:c.transform??identity,rect=layerRect(w,h,p.settings.fit,t),factor=q.width/1080;
    hits.current.unshift({id:c.id,rect,transform:t,hit:(x,y)=>{if(!(r instanceof HTMLImageElement))return true;try{const sample=document.createElement('canvas');sample.width=sample.height=1;const sc=sample.getContext('2d')!;sc.drawImage(r,(x-rect.x)/rect.width*w,(y-rect.y)/rect.height*h,1,1,0,0,1,1);return sc.getImageData(0,0,1,1).data[3]>0;}catch{return false;}}});
    paint.globalAlpha=t.opacity;paint.drawImage(r as CanvasImageSource,rect.x*factor,rect.y*factor,rect.width*factor,rect.height*factor);
   }
   const signature=JSON.stringify(hits.current.map(({id,rect,transform})=>({id,rect,transform})));if(shape.current!==signature){shape.current=signature;updateShape(n=>n+1);}
   ctx.clearRect(0,0,q.width,q.height);
   try{if(p.settings.effects.some(e=>e.enabled)){gpu??=new EffectGPU(effectCanvas);gpu.prepare(p.settings.effects,()=>draw(),e=>fail(String(e)));gpu.draw(composition,p.settings.effects,p.settings.quality,'pad',clock.time);ctx.drawImage(effectCanvas,0,0);}else {gpu?.dispose();gpu=undefined;ctx.drawImage(composition,0,0);}}
   catch(e){fail('Katman efekt önizlemesi kullanılamıyor: '+String(e));return false;}
   const cue=p.cues.find(c=>clock.time>=c.start&&clock.time<c.end);if(cue){const style={...p.base,...cue.style};drawSubtitle(ctx,cue,style,clock.time,q.width/1080,layoutSubtitle(ctx,cue.text,style));}
   readyToPlay=ready;saved.current=clock.time;p.onTime(clock.time);return ready;
  }
  function loop(now:number){if(disposed||failed)return;if(now-last>=1000/qualities[latest.current.settings.quality].fps){clock.tick(now,readyToPlay);draw();last=now;}if(clock.playing)raf=requestAnimationFrame(loop);else{stop();latest.current.onPlaying(false);}}
  props.transport.current={play(){if(failed)return;clock.play(performance.now());latest.current.onPlaying(true);cancelAnimationFrame(raf);raf=requestAnimationFrame(loop);},pause(){clock.pause();stop();cancelAnimationFrame(raf);latest.current.onPlaying(false);draw();},seek(t){clock.seek(t);stop();draw(true);}};
  refresh.current=()=>{draw();};const hide=()=>{if(document.hidden)props.transport.current?.pause();};document.addEventListener('visibilitychange',hide);
  draw(true);if(clock.playing)raf=requestAnimationFrame(loop);
  return()=>{resume.current=clock.playing;saved.current=clock.time;disposed=true;cancelAnimationFrame(raf);document.removeEventListener('visibilitychange',hide);stop();for(const r of resources.values())release(r);resources.clear();gpu?.dispose();composition.width=effectCanvas.width=1;props.transport.current=null;refresh.current=()=>{};};
 },[props.sequence,props.transport]);
 return <><canvas ref={canvas} style={{position:'absolute',inset:0,width:'100%',height:'100%'}}/>{props.editor&&<TransformOverlay {...props.editor} getLayers={()=>hits.current}/>}{error&&<div className="empty" role="alert">{error}</div>}</>;
}
