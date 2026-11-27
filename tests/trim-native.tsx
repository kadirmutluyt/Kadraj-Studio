import {PreviewVideo} from '/src/editor/PreviewVideo';
import {previewPath} from '/src/editor/previewSource';
import React,{useState,useRef} from 'react';import {createRoot} from 'react-dom/client';
import {invoke,convertFileSrc} from '@tauri-apps/api/core';
import {SequencePlayer} from '/src/editor/SequencePlayer';import {legacySequence,trimClip,splitClip,supportsLegacyPlayback} from '/src/editor/sequence';import {yellow} from '/src/subtitles/style';
let media;window.trace=[];window.errors=[];
function App(){const [s,set]=useState(null),transport=useRef(null);window.setSequence=set;window.control=transport;window.currentSequence=s;return <div style={{position:'relative',width:216,height:384}}>{s?(supportsLegacyPlayback(s,media.path)?<PreviewVideo src={convertFileSrc(media.preview)}/>:<SequencePlayer sequence={s} transport={transport} url={path=>convertFileSrc(previewPath(path,media))} onTime={()=>{}} onPlaying={()=>{}} onError={e=>window.errors.push(e)} cues={[]} base={yellow} settings={{effects:[],quality:'low',fit:'pad'}}/>):'Preparing regression'}</div>}
createRoot(document.getElementById('root')).render(<App/>);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function ready(){for(let i=0;i<200;i++){const v=document.querySelector('video');if(v?.error)throw Error(v.error.message);if(v?.readyState>=2&&!v.seeking)return;await wait(50);}throw Error('video not ready');}
function snapshot(stage){const s=window.currentSequence,v=document.querySelector('video');if(v.controls||v.hasAttribute('controls'))throw Error('Native controls visible: '+stage);if(v.muted)throw Error('Video unexpectedly muted');const expected={seek:2,'left-trim':2,'split-trim':6}[stage];if(expected!==undefined&&Math.abs(v.currentTime-expected)>.15)throw Error('Incorrect source seek: '+stage);window.trace.push({stage,media,clips:s.clips,assets:s.assets,previewURL:v?.currentSrc,currentTime:v?.currentTime,controls:v?.controls,volume:v?.volume,error:v?.error?.message});}
window.runTrim=async(path)=>{window.trace=[];window.errors=[];media=await invoke('engine',{request:{action:'import',path}});const original=legacySequence(media.path,media.duration);window.setSequence(original);await wait(100);await ready();snapshot('before');await checkPlayback();if(window.pauseBeforeTrim)await new Promise(resolve=>window.resumeTrim=resolve);
 const right=trimClip(original,'source-clip','end',media.duration-2);window.setSequence(right);await wait(200);snapshot('right-trim');await ready();window.control.current.seek(2);await wait(200);await ready();snapshot('seek');
 window.setSequence(original);await wait(200);await ready();snapshot('undo');window.setSequence(right);await wait(200);await ready();snapshot('redo');await checkPlayback();
 const left=trimClip(right,'source-clip','start',1);window.setSequence(left);await wait(200);window.control.current.seek(2);await wait(200);await ready();snapshot('left-trim');
 const split=splitClip(left,'source-clip',5,'right');const trimmed=trimClip(split,'right','end',media.duration-3);window.setSequence(trimmed);await wait(200);window.control.current.seek(6);await wait(200);await ready();snapshot('split-trim');if(window.trace.some(t=>t.previewURL!==convertFileSrc(media.preview)))throw Error('Preview URL changed on trim');if(window.trace.some(t=>t.assets[0].path!==media.path))throw Error('Source path mutated');if(window.errors.length)throw Error(window.errors.join(';'));return {trace:window.trace,errors:window.errors};};

async function checkPlayback(){
 const v=document.querySelector('video'),start=v.currentTime,multi=!supportsLegacyPlayback(window.currentSequence,media.path);
 if(multi)window.control.current.play();else await v.play();
 for(let i=0;i<100&&v.currentTime<=start+.05;i++)await wait(30);
 if(v.paused||v.currentTime<=start+.05)throw Error('Custom transport did not play');
 if(multi)window.control.current.pause();else v.pause();
 if(!v.paused)throw Error('Custom transport did not pause');
 if(multi)window.control.current.seek(start);else v.currentTime=start;
 await ready();
}
window.checkFullscreen=async()=>{
 const stage=document.getElementById('root');await stage.requestFullscreen();
 if(document.fullscreenElement!==stage||document.querySelector('video').controls)throw Error('Fullscreen controls regression');
 await document.exitFullscreen();return 'passed';
};

window.nativeExport=request=>invoke('engine',{request});
window.nativeCancel=taskId=>invoke('cancel_export',{taskId});
