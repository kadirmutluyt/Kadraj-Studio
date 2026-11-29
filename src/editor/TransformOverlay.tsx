import {useEffect,useRef,useState} from 'react';
import {identity,dragTransform,resizeTransform,type Transform,type layerRect} from './layers';
export interface VisualHit {id:string;rect:ReturnType<typeof layerRect>;transform:Transform;hit?:(x:number,y:number)=>boolean;locked?:boolean}
export interface TransformEditor {selected?:string;getLayers:()=>VisualHit[];onSelect:(id?:string)=>void;onDraft:(id:string,t:Transform|null)=>void;onCommit:(id:string,t:Transform)=>void;onStart:()=>void;disabled?:boolean}
export function TransformOverlay(p:TransformEditor){
 const root=useRef<SVGSVGElement>(null),gesture=useRef<{id:string;x:number;y:number;item:VisualHit;corner:number;value:Transform}|null>(null),latest=useRef(p);latest.current=p;
 const [,refresh]=useState(0);const layers=p.getLayers(),selected=layers.find(l=>l.id===p.selected&&!l.locked&&l.transform.opacity>0);
 function cancel(){const g=gesture.current;gesture.current=null;if(g)latest.current.onDraft(g.id,null);refresh(n=>n+1);}
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){cancel();latest.current.onSelect();}};window.addEventListener('keydown',key);return()=>{window.removeEventListener('keydown',key);const g=gesture.current;if(g)latest.current.onDraft(g.id,null);};},[]);
 const point=(e:{clientX:number;clientY:number})=>{const r=root.current!.getBoundingClientRect();return {x:(e.clientX-r.left)*1080/r.width,y:(e.clientY-r.top)*1920/r.height};};
 const r=selected?.rect;
 return <svg ref={root} aria-label="Katman dönüşüm alanı" viewBox="0 0 1080 1920" preserveAspectRatio="none" style={{position:'absolute',inset:0,width:'100%',height:'100%',touchAction:'none'}}
 onPointerDown={e=>{if(p.disabled||e.button!==0)return;const pos=point(e),corner=Number((e.target as Element).getAttribute('data-corner')??-1);const item=corner>=0?selected:p.getLayers().find(l=>!l.locked&&l.transform.opacity>0&&pos.x>=l.rect.x&&pos.x<=l.rect.x+l.rect.width&&pos.y>=l.rect.y&&pos.y<=l.rect.y+l.rect.height&&(!l.hit||l.hit(pos.x,pos.y)));p.onSelect(item?.id);if(!item)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);p.onStart();gesture.current={id:item.id,x:pos.x,y:pos.y,item,corner,value:item.transform??identity};refresh(n=>n+1);}}
 onPointerMove={e=>{const g=gesture.current;if(!g)return;const pos=point(e);g.value=g.corner<0?dragTransform(g.item.transform,pos.x-g.x,pos.y-g.y,6*1080/root.current!.getBoundingClientRect().width,e.altKey):resizeTransform(g.item.transform,g.item.rect,g.corner,pos.x-g.x,pos.y-g.y);p.onDraft(g.id,g.value);refresh(n=>n+1);}}
 onPointerUp={e=>{const g=gesture.current;if(!g)return;gesture.current=null;p.onDraft(g.id,null);if(JSON.stringify(g.value)!==JSON.stringify(g.item.transform))p.onCommit(g.id,g.value);e.currentTarget.releasePointerCapture(e.pointerId);refresh(n=>n+1);}}
 onPointerCancel={cancel} onLostPointerCapture={()=>{if(gesture.current)cancel();}}>
 {r&&<g fill="none" stroke="#ffd700" strokeWidth="1.5" style={{pointerEvents:'none'}}><rect {...r} vectorEffect="non-scaling-stroke"/>{gesture.current&&selected.transform.x===0&&<path d="M540 0V1920" vectorEffect="non-scaling-stroke"/>}{gesture.current&&selected.transform.y===0&&<path d="M0 960H1080" vectorEffect="non-scaling-stroke"/>}</g>}
 {r&&[0,1,2,3].map(i=><rect key={i} data-corner={i} x={r.x+(i%2?r.width:0)-18} y={r.y+(i>1?r.height:0)-18} width="36" height="36" fill="#ffd700" stroke="black" style={{cursor:i===0||i===3?'nwse-resize':'nesw-resize'}}/>)}
 </svg>;
}
