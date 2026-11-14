import { useRef } from 'react';
import { resizeValue } from './resize';

export function Splitter({label,value,min,max,onChange,horizontal=false,reverse=false}: {
  label:string; value:number; min:number; max:number; onChange:(value:number)=>void; horizontal?:boolean; reverse?:boolean;
}) {
  const drag = useRef<{coordinate:number;value:number} | null>(null);
  return <div className={`splitter ${horizontal ? 'horizontal' : 'vertical'}`} role="separator" tabIndex={0}
    aria-label={label} aria-orientation={horizontal ? 'horizontal' : 'vertical'} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
    onPointerDown={e => { if(e.button!==0)return; e.currentTarget.setPointerCapture(e.pointerId); drag.current={coordinate:horizontal?e.clientY:e.clientX,value}; e.preventDefault(); }}
    onPointerMove={e => { if(drag.current)onChange(resizeValue(drag.current.value,(horizontal?e.clientY:e.clientX)-drag.current.coordinate,min,max,reverse)); }}
    onPointerUp={e => { drag.current=null; if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId); }}
    onLostPointerCapture={() => {drag.current=null;}} onPointerCancel={() => {drag.current=null;}}
    onKeyDown={e => { const negative=horizontal?'ArrowUp':'ArrowLeft'; const positive=horizontal?'ArrowDown':'ArrowRight';
      if(e.key==='Home'||e.key==='End'){e.preventDefault();onChange(e.key==='Home'?min:max);}
      else if(e.key===negative||e.key===positive){e.preventDefault();onChange(resizeValue(value,e.key===negative?-10:10,min,max,reverse));}
    }}/>
}
