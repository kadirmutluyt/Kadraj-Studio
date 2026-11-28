import {useEffect,useRef,useState,type RefObject} from 'react';
import type {Sequence} from './sequence';
import {PlaybackClock,preparePlayback,type Resolved} from './playback';
import {SubtitleCanvas} from '../subtitles/SubtitleCanvas';
import {LiveEffects} from '../effects/LiveEffects';
import type {EditCue} from '../subtitles/document';
import type {SubtitleStyle} from '../subtitles/style';
import type {LiveSettings} from '../effects/live';
import {PreviewVideo} from './PreviewVideo';
const ignoreStatus=()=>{};
export interface Transport {play:()=>void;pause:()=>void;seek:(time:number)=>void}
export interface PlayerProps {sequence:Sequence;transport:RefObject<Transport|null>;url:(path:string)=>string;onTime:(time:number)=>void;onPlaying:(playing:boolean)=>void;onError:(message:string)=>void;cues:EditCue[];base:SubtitleStyle;settings:LiveSettings;previewVolume?:number}
export function SequencePlayer(props:PlayerProps){
 const video=useRef<HTMLVideoElement>(null),latest=useRef(props);latest.current=props;
 const [time,setTime]=useState(0),[ready,setReady]=useState(false),[source,setSource]=useState(''),[error,setError]=useState('');
 const saved=useRef(0),resume=useRef(false);
 const refreshVolume=useRef(()=>{});
 useEffect(()=>{refreshVolume.current();},[props.previewVolume]);
 useEffect(()=>{
  const v=video.current!;let plan:ReturnType<typeof preparePlayback>;
  try{plan=preparePlayback(props.sequence);}catch(e){setError(String(e));latest.current.onPlaying(false);return;}
  setError('');const clock=new PlaybackClock(plan.duration);clock.seek(saved.current);if(resume.current)clock.play(performance.now());
  let raf=0,disposed=false,videoId='',videoPath='',lastUI=-Infinity,lastParent=-Infinity;
  const audios=new Map<string,HTMLAudioElement>();
  const release=(el:HTMLMediaElement)=>{el.pause();el.removeAttribute('src');el.load();};
  const stopAll=()=>{v.pause();for(const el of audios.values())el.pause();};
  const fail=(message:string)=>{if(disposed)return;clock.pause();stopAll();setReady(false);setError(message);latest.current.onPlaying(false);latest.current.onError(message);};
  const mediaError=()=>fail('Medya açılamadı. Dosya yolu veya WebView2 codec desteğini kontrol edin.');
  v.addEventListener('error',mediaError);
  function sync(el:HTMLMediaElement,item:Resolved[number],force:boolean){
   el.volume=item.volume*(latest.current.previewVolume??1);
   if(el.readyState<1)return false;
   if(!el.seeking&&(force||Math.abs(el.currentTime-item.sourceTime)>.12))el.currentTime=item.sourceTime;
   return !el.seeking&&el.readyState>=2&&Math.abs(el.currentTime-item.sourceTime)<=.15;
  }
  function update(force=false){
   const active=plan.resolve(clock.time),picture=active.find(i=>i.asset.kind==='video'),sound=active.filter(i=>i.asset.kind==='audio');
   if(sound.length>16){fail('Önizleme aynı anda en fazla 16 ses klibini destekler.');return false;}
   let allReady=true,visible=false;
   if(picture){
    if(videoId!==picture.clipId){videoId=picture.clipId;setReady(false);v.pause();}
    const path=latest.current.url(picture.asset.path);
    if(videoPath!==path){videoPath=path;v.src=path;v.load();setSource(path);}
    visible=sync(v,picture,force);allReady=visible;
   }else{if(videoId){release(v);videoId='';videoPath='';setSource('');}v.pause();}
   for(const [id,el] of audios)if(!sound.some(i=>i.clipId===id)){el.removeEventListener('error',mediaError);release(el);audios.delete(id);}
   for(const item of sound){let el=audios.get(item.clipId);if(!el){el=new Audio();el.preload='auto';el.addEventListener('error',mediaError);el.src=latest.current.url(item.asset.path);el.load();audios.set(item.clipId,el);}allReady=sync(el,item,force)&&allReady;}
   setReady(visible);
   const elements=[...(picture?[v]:[]),...audios.values()];
   for(const el of elements){if(clock.playing&&allReady){if(el.paused)void el.play().catch(e=>{if(!disposed&&clock.playing&&e?.name!=='AbortError')fail('Oynatma başlatılamadı: '+String(e));});}else el.pause();}
   return allReady;
  }
  function publish(now:number,force=false){if(force||now-lastUI>=33){lastUI=now;saved.current=clock.time;setTime(clock.time);if(force||now-lastParent>=100){lastParent=now;latest.current.onTime(clock.time);}}}
  function loop(now:number){if(disposed)return;const was=clock.playing;clock.tick(now,update());update();publish(now);if(was&&!clock.playing){stopAll();latest.current.onPlaying(false);publish(now,true);}if(clock.playing)raf=requestAnimationFrame(loop);}
  function refresh(){if(disposed)return;update();publish(performance.now(),true);}
  refreshVolume.current=()=>{if(!disposed)update();};
  // Paused seeks also need to reveal the new frame after asynchronous decoding.
  for(const name of ['loadeddata','seeked','canplay'])v.addEventListener(name,refresh);
  props.transport.current={play(){setError('');clock.play(performance.now());latest.current.onPlaying(true);cancelAnimationFrame(raf);raf=requestAnimationFrame(loop);},pause(){clock.pause();stopAll();cancelAnimationFrame(raf);publish(performance.now(),true);latest.current.onPlaying(false);},seek(t){clock.seek(t);stopAll();setReady(false);update(true);publish(performance.now(),true);}};
  const visibility=()=>{if(document.hidden)props.transport.current?.pause();};document.addEventListener('visibilitychange',visibility);
  update(true);publish(performance.now(),true);latest.current.onPlaying(clock.playing);if(clock.playing)raf=requestAnimationFrame(loop);
  return()=>{resume.current=clock.playing;saved.current=clock.time;disposed=true;document.removeEventListener('visibilitychange',visibility);cancelAnimationFrame(raf);clock.pause();props.transport.current=null;v.removeEventListener('error',mediaError);for(const name of ['loadeddata','seeked','canplay'])v.removeEventListener(name,refresh);release(v);for(const el of audios.values()){el.removeEventListener('error',mediaError);release(el);}audios.clear();};
 },[props.sequence,props.transport]);
 return <><div style={{position:'absolute',inset:0,visibility:ready&&!error?'visible':'hidden'}}><PreviewVideo ref={video} crossOrigin="anonymous" preload="metadata" style={{width:'100%',height:'100%',objectFit:props.settings.fit==='crop'?'cover':'contain'}}/><LiveEffects video={video} source={source} settings={props.settings} onStatus={ignoreStatus}/></div>
 {(!ready||error)&&<div className="empty"><p>{error||'Boş alan / medya hazırlanıyor'}</p></div>}
 <SubtitleCanvas video={video} source="sequence" cues={props.cues} base={props.base} quality={props.settings.quality} timelineTime={time}/></>;
}
