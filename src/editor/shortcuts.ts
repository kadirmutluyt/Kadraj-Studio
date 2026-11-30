import {splitClip,trimClip,type Sequence} from './sequence.ts';
export function shortcutAllowed(target:EventTarget|null,modal:boolean,repeat:boolean){return !modal&&!repeat&&!(target instanceof Element&&(target.closest('input,textarea,select,[contenteditable=true],dialog')||(target.closest('button')&&!target.closest('.timeline-editor,.preview'))));}
export function editAtPlayhead(s:Sequence,time:number,key:'w'|'q'|'e',trackId?:string){
 const eligible=s.clips.filter(c=>s.assets.find(a=>a.id===c.assetId)?.kind==='video'&&time>c.timelineStart+1e-7&&time<c.timelineStart+c.duration-1e-7);
 const targets=trackId?eligible.filter(c=>c.trackId===trackId):eligible;
 if(targets.length!==1)throw Error(targets.length?'Birden fazla video var; hedef kanaldan bir klip seçin.':'Playhead hedef klibin içinde olmalı.');
 const c=targets[0],source=c.sourceStart+time-c.timelineStart;
 return key==='w'?splitClip(s,c.id,time):trimClip(s,c.id,key==='q'?'start':'end',source);
}
export function recognitionTarget(s:Sequence,id?:string){
 const clips=s.clips.filter(c=>s.assets.find(a=>a.id===c.assetId)?.kind!=='image');
 const c=clips.find(c=>c.id===id)??(clips.length===1?clips[0]:undefined);if(!c)return;
 return {path:s.assets.find(a=>a.id===c.assetId)!.path,clip:{sourceStart:c.sourceStart,sourceEnd:c.sourceEnd,timelineStart:c.timelineStart}};
}

export function handleEditorShortcut(e:KeyboardEvent,busy:boolean,toggle:()=>void,edit:(key:'w'|'q'|'e')=>void){
 if(busy||e.ctrlKey||e.metaKey||e.altKey||!shortcutAllowed(e.target,!!document.querySelector('dialog[open]'),e.repeat))return;
 const key=e.key.toLowerCase();if(e.code==='Space'){e.preventDefault();toggle();}else if(key==='w'||key==='q'||key==='e'){e.preventDefault();edit(key);}
}
