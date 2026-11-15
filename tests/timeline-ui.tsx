import React,{useState,useEffect} from 'react';import {createRoot} from 'react-dom/client';
import {SubtitleTimeline} from '/src/editor/SubtitleTimeline';import {ExportDialog} from '/src/editor/ExportDialog';
import {fromRecognition,changeHistory,undoHistory,redoHistory} from '/src/subtitles/document';
import '/src/style.css';
const seed=fromRecognition([{id:'a',start:2,end:4,text:'Arda Güler'},{id:'b',start:8,end:10,text:'İlkay Gündoğan'}],[{text:'Arda',start:2,end:3},{text:'Güler',start:3,end:4},{text:'İlkay',start:8,end:9},{text:'Gündoğan',start:9,end:10}]);
function Harness(){const [h,setH]=useState({past:[],present:seed,future:[]}),[draft,setDraft]=useState(null),[selected,setSelected]=useState(),[pos,setPos]=useState(0),[active,setActive]=useState(false),[dialog,setDialog]=useState(false),[fit,setFit]=useState('pad'),[exports,setExports]=useState(0);
 window.ui={h,draft,selected,pos,active,fit,exports};window.openExport=()=>setDialog(true);
 useEffect(()=>{const fn=e=>{if(!active&&e.ctrlKey&&['z','y'].includes(e.key)){e.preventDefault();setH(e.key==='z'?undoHistory:redoHistory);}};window.addEventListener('keydown',fn);return()=>window.removeEventListener('keydown',fn);},[active]);
 return <main><h1>Editor component integration</h1><div style={{height:250,display:'flex'}}><SubtitleTimeline document={draft??h.present} duration={30} position={pos} selected={selected} disabled={false} onSelect={setSelected} onSeek={setPos} onGesture={setActive} onPreview={setDraft} onCommit={d=>setH(h=>changeHistory(h,d))}/></div>{dialog&&<ExportDialog media={{fps:30,duration:30}} fit={fit} busy={false} onFit={setFit} onClose={()=>setDialog(false)} onExport={()=>{setExports(v=>v+1);setDialog(false);}}/>}</main>;
}
createRoot(document.getElementById('root')).render(<Harness/>);
window.geometry=()=>{const v=document.querySelector('.timeline-viewport'),r=v.getBoundingClientRect(),c=document.querySelector('.timeline-clip'),b=c.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,scroll:v.scrollLeft,scale:parseFloat(c.style.width)/((window.ui.draft??window.ui.h.present).cues[0].end-(window.ui.draft??window.ui.h.present).cues[0].start),clip:{x:b.x,y:b.y,width:b.width,height:b.height}};};
window.runTests=()=>({status:'passed',history:window.ui.h.past.length,exportCallbacks:window.ui.exports});
