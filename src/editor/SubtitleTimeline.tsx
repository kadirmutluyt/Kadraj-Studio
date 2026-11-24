import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent} from 'react';
import type {SubtitleDocument} from '../subtitles/document';
import {editTimeline,zoomAt,tickStep,timeAt,type EditMode} from './timeline';
import './timeline.css';
const stamp=(s:number)=>`${Math.floor(s/60)}:${(s%60).toFixed(2).padStart(5,'0')}`;
interface Props {document:SubtitleDocument;duration:number;position:number;selected?:string;disabled:boolean;onSelect:(id:string)=>void;onSeek:(time:number)=>void;onPreview:(doc:SubtitleDocument|null)=>void;onCommit:(doc:SubtitleDocument)=>void;onGesture:(active:boolean)=>void}
interface Drag {id:string;mode:EditMode;pointer:number;x:number;scroll:number;base:SubtitleDocument;next:SubtitleDocument;latestX:number;target:HTMLElement}
export function SubtitleTimeline(props:Props){
 const viewport=useRef<HTMLDivElement>(null),drag=useRef<Drag|null>(null),frame=useRef<number|null>(null),callbacks=useRef(props);callbacks.current=props;
 const [width,setWidth]=useState(800),[scroll,setScroll]=useState(0),[scale,setScale]=useState(40),pendingScroll=useRef<number|null>(null);
 const duration=props.duration>0?props.duration:props.document.cues.reduce((n,c)=>Math.max(n,Number.isFinite(c.end)?c.end:0),30),contentWidth=Math.max(width,duration*scale);
 const zoom=(next:number,x:number)=>{if(drag.current)return;const el=viewport.current;if(!el)return;const z=zoomAt(scale,next,el.scrollLeft,x,el.clientWidth,duration);pendingScroll.current=z.scroll;if(z.scale===scale){el.scrollLeft=z.scroll;setScroll(el.scrollLeft);pendingScroll.current=null;}else setScale(z.scale);};
 useLayoutEffect(()=>{const el=viewport.current;if(el&&pendingScroll.current!==null){el.scrollLeft=pendingScroll.current;setScroll(el.scrollLeft);pendingScroll.current=null;}},[scale]);
 useEffect(()=>{const el=viewport.current;if(!el)return;const observer=new ResizeObserver(()=>setWidth(el.clientWidth));observer.observe(el);return()=>observer.disconnect();},[]);
 useEffect(()=>{setScale(Math.max(24,width/duration));pendingScroll.current=0;},[props.duration]);
 useEffect(()=>{const el=viewport.current;if(!el)return;const wheel=(event:WheelEvent)=>{if(!event.ctrlKey)return;event.preventDefault();const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?el.clientHeight:1);zoom(scale*Math.exp(-delta*.002),event.clientX-el.getBoundingClientRect().left);};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);},[scale,duration]);
 function apply(){const d=drag.current,el=viewport.current;if(!d||!el)return;const pixels=d.latestX-d.x+el.scrollLeft-d.scroll;const delta=Math.abs(pixels)<3?0:pixels/scale;d.next=editTimeline(d.base,d.id,d.mode,delta,props.duration);callbacks.current.onPreview(d.next);}
 function finish(cancel=false){const d=drag.current;if(!d)return;if(frame.current!==null){cancelAnimationFrame(frame.current);frame.current=null;}if(!cancel)apply();drag.current=null;if(d.target.hasPointerCapture(d.pointer))d.target.releasePointerCapture(d.pointer);callbacks.current.onPreview(null);callbacks.current.onGesture(false);if(!cancel&&d.next!==d.base)callbacks.current.onCommit(d.next);}
 useEffect(()=>{const cancel=()=>finish(true),key=(event:KeyboardEvent)=>{if(event.key==='Escape'&&drag.current){event.preventDefault();cancel();}};window.addEventListener('blur',cancel);window.addEventListener('keydown',key);return()=>{window.removeEventListener('blur',cancel);window.removeEventListener('keydown',key);if(frame.current!==null)cancelAnimationFrame(frame.current);if(drag.current){drag.current=null;callbacks.current.onPreview(null);callbacks.current.onGesture(false);}};},[]);
 useEffect(()=>{if(props.disabled)finish(true);},[props.disabled]);
 function begin(event:PointerEvent<HTMLElement>,id:string,mode:EditMode){if(props.disabled||event.button!==0||drag.current)return;event.preventDefault();event.stopPropagation();const el=viewport.current;if(!el)return;callbacks.current.onSelect(id);if(props.duration<=0)return;callbacks.current.onGesture(true);event.currentTarget.setPointerCapture(event.pointerId);drag.current={id,mode,pointer:event.pointerId,x:event.clientX,latestX:event.clientX,scroll:el.scrollLeft,base:props.document,next:props.document,target:event.currentTarget};}
 function move(event:PointerEvent){const d=drag.current;if(!d||d.pointer!==event.pointerId)return;d.latestX=event.clientX;if(frame.current===null)frame.current=requestAnimationFrame(()=>{frame.current=null;apply();});}
 const visible=props.document.cues.filter(c=>(c.end*scale>=scroll-100&&c.start*scale<=scroll+width+100)||drag.current?.id===c.id);
 const step=tickStep(scale),ticks=[];for(let t=Math.floor(scroll/scale/step)*step;t<=Math.min(duration,(scroll+width)/scale+step);t+=step)ticks.push(t);
 const handlers={onPointerMove:move,onPointerUp:()=>finish(),onPointerCancel:()=>finish(true),onLostPointerCapture:()=>finish(true)};
 return <div className="timeline-editor"><div className="timeline-toolbar"><strong>Altyazı timeline</strong><small>{props.document.cues.length} blok · Ctrl + tekerlek: yakınlaştır · Esc: iptal</small><button aria-label="Timeline uzaklaştır" onClick={()=>zoom(scale/1.25,width/2)}>−</button><button aria-label="Timeline yakınlaştır" onClick={()=>zoom(scale*1.25,width/2)}>＋</button><button onClick={()=>zoom(width/duration,0)}>Sığdır</button></div>
 <div className="timeline-viewport" ref={viewport} onScroll={e=>setScroll(e.currentTarget.scrollLeft)} aria-label="Altyazı zaman çizelgesi">
  <div className="timeline-content" style={{width:contentWidth}} onPointerDown={e=>{if(e.button===0&&!props.disabled&&!drag.current){e.preventDefault();const el=viewport.current!;props.onSeek(timeAt(e.clientX,el.getBoundingClientRect().left,el.scrollLeft,scale,props.duration));}}}>
   <div className="timeline-ruler">{ticks.map(t=><span key={t} style={{left:t*scale}}>{stamp(t)}</span>)}</div>
   <div className="timeline-track" data-track-type="subtitles" aria-label="Altyazı katmanı">{visible.map(c=><div key={c.id} className={`timeline-clip${props.selected===c.id?' selected':''}`} style={{left:Math.max(0,c.start)*scale,width:Math.max(2,(c.end-c.start)*scale)}} title={`${c.text}\n${stamp(c.start)} → ${stamp(c.end)}`}>
    <button className="timeline-handle start" aria-label={`${c.text}: başlangıcı değiştir`} disabled={props.disabled} onPointerDown={e=>begin(e,c.id,'start')} {...handlers}/>
    <button className="timeline-clip-body" aria-pressed={props.selected===c.id} aria-label={`Altyazı seç: ${c.text}`} disabled={props.disabled} onPointerDown={e=>begin(e,c.id,'move')} onClick={e=>{if(e.detail===0)props.onSelect(c.id);}} onKeyDown={e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key)||props.disabled)return;e.preventDefault();const next=editTimeline(props.document,c.id,'move',e.key==='ArrowLeft'?-.1:.1,props.duration);if(next!==props.document)props.onCommit(next);}} {...handlers}>{c.words.some(w=>w.estimated)&&<span title="Tahmini zamanlama" aria-label="Tahmini zamanlama">≈ </span>}{c.text}</button>
    <button className="timeline-handle end" aria-label={`${c.text}: bitişi değiştir`} disabled={props.disabled} onPointerDown={e=>begin(e,c.id,'end')} {...handlers}/>
   </div>)}</div>
   <div className="timeline-playhead" style={{left:Math.min(duration,Math.max(0,props.position))*scale}} aria-hidden="true"/>
   {!props.document.cues.length&&<p className="timeline-empty">Altyazılar burada zamanlarına göre görünecek.</p>}
  </div>
 </div></div>;
}
