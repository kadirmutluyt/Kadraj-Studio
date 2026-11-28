import React,{useRef,useState} from 'react';import {createRoot} from 'react-dom/client';
import {SequencePlayer} from '/src/editor/SequencePlayer';import {legacySequence,addAsset,addClip} from '/src/editor/sequence';import {yellow} from '/src/subtitles/style';
let s=legacySequence('/test-output/playback/red.mp4',2);s.clips[0].sourceStart=.5;s.clips[0].sourceEnd=1.5;s.clips[0].duration=1;
s=addAsset(s,{id:'blue',kind:'video',path:'/test-output/playback/blue.mp4',duration:2});
s=addClip(s,{id:'blue',assetId:'blue',trackId:'video',timelineStart:1,sourceStart:.25,sourceEnd:1.25,duration:1,volume:.3});
s=addAsset(s,{id:'audio',kind:'audio',path:'/test-output/playback/tone.wav',duration:3});
s=addClip(s,{id:'audio',assetId:'audio',trackId:'audio',timelineStart:0,sourceStart:.5,sourceEnd:3,duration:2.5,volume:.2});
s.tracks.push({id:'audio2',kind:'audio',name:'Ses 2'});s=addClip(s,{id:'audio2',assetId:'audio',trackId:'audio2',timelineStart:.4,sourceStart:0,sourceEnd:1,duration:1,volume:.6});
const OriginalAudio=window.Audio,created=[];window.Audio=class extends OriginalAudio {constructor(){super();created.push(this);}};
function App(){const transport=useRef(null),[sequence,setSequence]=useState(s),[time,setTime]=useState(0),[playing,setPlaying]=useState(false),[previewVolume,setVolume]=useState(1);window.player={transport,time,playing,setSequence,setVolume};return <div style={{position:'relative',width:216,height:384}}><SequencePlayer previewVolume={previewVolume} sequence={sequence} transport={transport} url={p=>p} onTime={setTime} onPlaying={setPlaying} onError={m=>{window.playerError=m;}} cues={[{id:'c',start:1.3,end:1.7,text:'Muçi gol!',words:[]}]} base={yellow} settings={{effects:[],quality:'low',fit:'pad'}}/></div>}
createRoot(document.getElementById('root')).render(<App/>);
const wait=ms=>new Promise(r=>setTimeout(r,ms));const assert=(v,m)=>{if(!v)throw Error(m);};
async function until(fn){for(let i=0;i<200;i++){if(fn())return;await wait(25);}throw Error('Timed out '+fn);}
window.runTests=async()=>{
 await until(()=>window.player?.transport.current);const control=()=>window.player.transport.current,video=()=>document.querySelector('video');
 await until(()=>video().readyState>=2&&!video().seeking&&Math.abs(video().currentTime-.5)<.12);assert(Math.abs(video().currentTime-.5)<.12,'trim offset');assert(!video().controls&&!video().hasAttribute('controls'),'native controls hidden');window.player.setVolume(.5);await until(()=>video().volume===.5);assert(video().paused&&Math.abs(video().currentTime-.5)<.12,'paused volume keeps clock');window.player.setVolume(1);await until(()=>video().volume===1);
 control().seek(1.4);await until(()=>video().currentSrc.includes('blue')&&!video().seeking&&Math.abs(video().currentTime-.65)<.12);
 const pixels=document.querySelector('.subtitle-canvas').getContext('2d');await until(()=>pixels.getImageData(0,0,pixels.canvas.width,pixels.canvas.height).data.some((v,i)=>i%4===3&&v>0));assert(pixels.getImageData(0,0,pixels.canvas.width,pixels.canvas.height).data.some((v,i)=>i%4===3&&v>0),'timeline subtitle');
 control().seek(2.2);await wait(100);assert(video().parentElement.style.visibility==='hidden','gap hides previous frame');
 control().seek(0);await until(()=>video().currentSrc.includes('red')&&!video().seeking);control().play();await until(()=>window.player.playing&&created.some(a=>!a.paused));assert(created.at(-1).volume===.2,'audio gain');window.player.setVolume(.5);await until(()=>created.some(a=>!a.paused&&a.volume===.1));assert(video().volume===.5&&!video().muted,'master gain keeps video audio');window.player.setVolume(1);await until(()=>created.some(a=>!a.paused&&a.volume===.2));
 await until(()=>window.player.time>.6);assert(created.filter(a=>!a.paused).length===2,'two audio layers');
 await until(()=>window.player.time>1.2);assert(video().currentSrc.includes('blue'),'sequential cut');const frame=document.createElement('canvas');frame.width=2;frame.height=2;const ctx=frame.getContext('2d');ctx.drawImage(video(),0,0,2,2);const color=ctx.getImageData(0,0,1,1).data;assert(color[2]>color[0]+100,'new blue frame replaces red');assert(video().volume===.3,'video gain');
 control().pause();await wait(80);assert(created.every(a=>a.paused)&&video().paused,'pause stops sound');
 for(let i=0;i<20;i++)control().seek(i%2?1.4:.2);await until(()=>!video().seeking&&Math.abs(video().currentTime-.65)<.15);
 const next=JSON.parse(JSON.stringify(s));next.clips[2].volume=.6;window.player.setSequence(next);await wait(100);control().seek(0);control().play();await until(()=>created.some(a=>!a.paused&&a.volume===.6));
 window.player.setSequence(s);await until(()=>window.player.playing&&created.some(a=>!a.paused&&a.volume===.2));
 window.player.setSequence(next);await until(()=>window.player.playing&&created.some(a=>!a.paused&&a.volume===.6));
 await until(()=>!window.player.playing&&window.player.time>=2.5);assert(created.every(a=>a.paused),'end releases sound');assert(!window.playerError,window.playerError);
 assert(created.filter(a=>a.getAttribute('src')).length<=1,'bounded audio resources');
 return {status:'passed',checks:['native controls hidden','master volume while paused and playing','trim source offset','seek between files','subtitle timeline time','gap clears frame','sequential videos','audio and video gain','pause/end stop audio','20 rapid seeks','JSON reload and edit','bounded active audio'],audioElementsCreated:created.length};
};
