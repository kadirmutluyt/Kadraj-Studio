import {memo,useEffect,useRef,useState} from 'react';
import type {Sequence} from './sequence';
import {thumbnail} from './thumbnails';
const Thumbnail=memo(function Thumbnail({url,kind}:{url?:string;kind:string}){
 const ref=useRef<HTMLDivElement>(null),[src,setSrc]=useState('');
 useEffect(()=>{setSrc('');if(!url||kind==='audio')return;const controller=new AbortController();let started=false;const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)&&!started){started=true;void thumbnail(url,kind as 'video'|'image',controller.signal).then(setSrc).catch(()=>{});}}, {rootMargin:'80px'});observer.observe(ref.current!);return()=>{controller.abort();observer.disconnect();};},[url,kind]);
 return <div ref={ref} className="media-thumb">{src?<img src={src} alt=""/>:kind==='audio'?'♫':kind==='image'?'▧':'▷'}</div>;
});
export const MediaLibrary=memo(function MediaLibrary({sequence,busy,errors,onAdd,url,onRelink,onQuickAdd,recent=[]}:{recent?:string[];onQuickAdd?:(id:string)=>void;sequence:Sequence;busy:boolean;errors:Record<string,string>;onAdd:()=>void;url?:(path:string)=>string;onRelink?:(id:string)=>void}){
 const [query,setQuery]=useState(''),[kind,setKind]=useState('all');
 const assets=sequence.assets.filter(a=>(kind==='all'||a.kind===kind)&&a.path.split(/[\\/]/).pop()!.toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr')));
 return <div className="media-library"><button className="primary" disabled={busy} onClick={onAdd}>＋ Medya ekle</button><p className="hint">Birden fazla dosya seçebilir, kartları timeline'a sürükleyebilirsin.</p>
 <div className="media-toolbar"><input aria-label="Medya ara" placeholder="Medya ara…" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Medya türü" value={kind} onChange={e=>setKind(e.target.value)}><option value="all">Tümü</option><option value="video">Video</option><option value="image">Görsel</option><option value="audio">Ses</option></select></div>
 {assets.map(a=><div key={a.id} className={'media-asset'+(recent.includes(a.id)?' recently-added':'')} draggable={!busy&&!errors[a.path]} onDragStart={e=>{e.dataTransfer.setData('application/x-kadraj-asset',a.id);e.dataTransfer.effectAllowed='copy';}} title={a.path}>
 <Thumbnail kind={a.kind} url={!errors[a.path]?url?.(a.path):undefined}/><div>{onQuickAdd&&<button className="media-quick-add" aria-label={`Timeline’a ekle: ${a.path.split(/[\\/]/).pop()}`} disabled={busy||!!errors[a.path]} draggable={false} onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();onQuickAdd(a.id);}}>＋</button>}<strong>{a.path.split(/[\\/]/).pop()}</strong><small>{a.kind==='video'?'Video':a.kind==='image'?'Görsel':'Ses'} · {a.duration.toFixed(2)} sn</small>{errors[a.path]&&<><span role="status">⚠ Dosya kullanılamıyor: {errors[a.path]}</span>{onRelink&&<button disabled={busy} onClick={()=>onRelink(a.id)}>Dosyayı yeniden bağla</button>}</>}</div>
 </div>)}{!assets.length&&<p className="media-empty">{sequence.assets.length?'Aramaya uygun medya yok.':'Video, görsel veya ses dosyalarını buraya ekle.'}</p>}</div>;
});
