import './native-usability';
import {listen} from '@tauri-apps/api/event';
import {invoke,convertFileSrc,isTauri} from '@tauri-apps/api/core';
import React,{useRef,useState} from 'react';import {createRoot} from 'react-dom/client';
import {LayerPlayer} from '/src/editor/LayerPlayer';import {yellow} from '/src/subtitles/style';
const clip=(id,asset,track,transform)=>({id,assetId:asset,trackId:track,timelineStart:0,sourceStart:0,sourceEnd:2,duration:2,volume:.2,transform});
const s={version:1,assets:[{id:'red',kind:'video',path:'/test-output/playback/red.mp4',duration:2},{id:'blue',kind:'video',path:'/test-output/playback/blue.mp4',duration:2},{id:'png',kind:'image',path:'/test-output/layer-preview/alpha.png',duration:5}],tracks:[{id:'top',kind:'video',name:'Top'},{id:'middle',kind:'video',name:'Middle'},{id:'bottom',kind:'video',name:'Bottom'},{id:'sub',kind:'subtitle',name:'Sub'}],clips:[clip('red','red','bottom'),clip('blue','blue','middle',{x:0,y:0,scale:.5,opacity:1}),clip('png','png','top',{x:0,y:0,scale:.5,opacity:1})]};
function App(){const [previewVolumes,setPreviewVolumes]=useState();const [selected,onSelect]=useState(),[draft,onDraft]=useState(null);const [sequence,set]=useState(s),[fit,setFit]=useState('pad'),[effects,setEffects]=useState([]),[cues,setCues]=useState([]),[base,setBase]=useState(yellow),transport=useRef(null);window.layer={set,setPreviewVolumes,transport,setFit,setEffects,setCues,setBase};window.mouseState={sequence,selected,draft};window.resetMouse=()=>{set(s);onSelect(undefined);onDraft(null);window.mouseCommits=0;};return <div style={{position:'relative',width:270,height:480}}><LayerPlayer previewVolumes={previewVolumes} draft={draft} editor={{selected,onSelect,onStart:()=>transport.current?.pause(),onDraft:(id,value)=>onDraft(value?{id,value}:null),onCommit:(id,value)=>{window.mouseCommits=(window.mouseCommits??0)+1;set(prev=>({...prev,clips:prev.clips.map(c=>c.id===id?{...c,transform:value}:c)}));}}} sequence={sequence} transport={transport} url={p=>isTauri()?convertFileSrc(p):p} onTime={t=>window.time=t} onPlaying={()=>{}} onError={e=>window.error=e} cues={cues} base={base} settings={{effects,fit,quality:'low'}}/></div>}
const mount=()=>createRoot(document.getElementById('root')).render(<App/>);
if(!isTauri())mount();
window.setupNative=async paths=>{const result=await invoke('engine',{request:{action:'catalog',paths}});if(result.assets.some(a=>a.error))throw Error(JSON.stringify(result));s.assets.forEach((a,i)=>a.path=result.assets[i].path);mount();};
const wait=()=>new Promise(r=>setTimeout(r,100));const assert=(v,m)=>{if(!v)throw Error(m)};
const until=async(fn)=>{for(let i=0;i<100;i++){if(fn())return;await wait();}throw Error('Timed out: '+fn);};
const pixel=(x,y)=>document.querySelector('canvas').getContext('2d').getImageData(x,y,1,1).data;
window.runTests=async()=>{
 for(let i=0;i<100;i++){await wait();if(pixel(135,240)[1]>150)break;}
 assert(!window.error,window.error);assert(pixel(135,240)[0]>150&&pixel(135,240)[1]>150,'PNG yellow center');
 assert(pixel(135,150)[2]>150,'transparent PNG reveals blue video');assert(pixel(20,40)[0]>150,'underlying red video');
 const positioned=structuredClone(s);positioned.clips[2].transform={x:216,y:192,scale:.25,opacity:1};window.layer.set(positioned);
 await until(()=>pixel(189,288)[0]>150&&pixel(189,288)[1]>150);
 assert(pixel(135,240)[2]>150&&pixel(135,240)[1]<100,'X/Y moves PNG off old position');assert(pixel(200,288)[2]>150&&pixel(200,288)[1]<100,'scale reduces PNG mark');
 const half=structuredClone(s);half.clips[2].transform.opacity=.5;window.layer.set(half);
 await until(()=>{const p=pixel(135,240);return p[0]>110&&p[0]<150&&p[1]>110&&p[1]<150&&p[2]>110;});
 const next=structuredClone(s);next.clips[2].transform.opacity=0;window.layer.set(next);for(let i=0;i<50&&pixel(135,240)[2]<150;i++)await wait();assert(pixel(135,240)[2]>150,'opacity zero reveals video');
 next.tracks=[next.tracks[2],next.tracks[1],next.tracks[0],next.tracks[3]];window.layer.set(structuredClone(next));for(let i=0;i<50&&(pixel(135,240)[0]<150||pixel(135,240)[2]>100);i++)await wait();assert(pixel(135,240)[0]>150&&pixel(135,240)[2]<100,'reordered red on top');
 window.layer.transport.current.seek(2);await wait();assert(pixel(135,240)[0]<10,'gap clears composition');
 window.layer.set(s);await wait();window.layer.transport.current.seek(.5);await until(()=>Math.abs(window.time-.5)<.01&&pixel(135,240)[1]>150);
 window.layer.transport.current.play();await until(()=>window.time>.55);assert(window.time>.5,'shared play');window.layer.transport.current.pause();
 const descriptor=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'volume'),values=[];Object.defineProperty(HTMLMediaElement.prototype,'volume',{...descriptor,set(v){values.push(v);descriptor.set.call(this,v);}});
 try{window.layer.setPreviewVolumes({red:.35});await wait();assert(values.includes(.35),'draft gain applied to actual media element');values.length=0;window.layer.setPreviewVolumes(undefined);await wait();assert(values.includes(.2),'draft rollback restores persisted gain');}finally{Object.defineProperty(HTMLMediaElement.prototype,'volume',descriptor);}
 assert(!window.error,window.error);return {status:'passed',checks:['two video layers','PNG transparency','channel order','X/Y position','scale','half opacity','opacity','seek and playback','gap']};
};

window.compareCases=async cases=>{
 const comparisons=[];
 for(const c of cases){
  window.layer.setFit(c.fit);window.layer.setEffects(c.effects??[]);window.layer.setCues(c.cues??[]);window.layer.setBase({...yellow,...c.style});window.layer.set(c.sequence);await wait();window.layer.transport.current.seek(c.time);
  const expected=new Image();expected.crossOrigin='anonymous';expected.src=isTauri()?convertFileSrc(c.frame):c.frame;await expected.decode();
  const ref=document.createElement('canvas');ref.width=270;ref.height=480;const rc=ref.getContext('2d');rc.drawImage(expected,0,0);const pixels=rc.getImageData(0,0,270,480).data;
  let mae=Infinity,probe=Infinity;
  await until(()=>{const actual=document.querySelector('canvas').getContext('2d').getImageData(0,0,270,480).data;let sum=0;for(let i=0;i<pixels.length;i++)if(i%4!==3)sum+=Math.abs(actual[i]-pixels[i]);mae=sum/(270*480*3);
   probe=0;for(const [x,y] of [[20,40],[135,240],[189,288],[135,150],[200,288]])for(let k=0;k<3;k++){const i=(y*270+x)*4+k;probe=Math.max(probe,Math.abs(actual[i]-pixels[i]));}return mae<5&&probe<40;
  });comparisons.push({name:c.name,mae,probe});
 }
 return {status:'passed',comparisons};
};

window.nativeGrant=paths=>invoke('engine',{request:{action:'catalog',paths}});
window.nativeLayerExport=async request=>{const events=[];const stop=await listen('engine-progress',e=>events.push(e.payload));try{return {result:await invoke('engine',{request}),events};}finally{stop();}};

window.measurePreview=async()=>{
 window.layer.set(s);window.layer.setEffects([]);window.layer.setCues([]);await wait();window.layer.transport.current.pause();
 let paints=0;const original=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(...args){paints++;return original.apply(this,args);};
 try{const seeks=[];for(const target of [.1,.8,.2,1.2,.4,1.5,.3,.9]){const start=performance.now();window.layer.transport.current.seek(target);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));seeks.push(performance.now()-start);}
 paints=0;window.layer.transport.current.seek(.1);const start=performance.now();window.layer.transport.current.play();await new Promise(r=>setTimeout(r,1000));window.layer.transport.current.pause();return {seekTwoFrameFenceMs:seeks,playbackElapsedMs:performance.now()-start,canvasDrawCalls:paints,timelineAdvance:window.time-.1,quality:'low',note:'seek metric is two display-frame fence, not hardware decoder latency'};
 }finally{CanvasRenderingContext2D.prototype.drawImage=original;}
};
