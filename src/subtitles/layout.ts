import type { EditCue } from './document';
import type { SubtitleStyle } from './style';
export interface Layout {left:number;top:number;width:number;height:number;baseline?:number;runs:{text:string;index:number;x:number;y:number;width:number}[]}
export function layoutSubtitle(ctx:CanvasRenderingContext2D,text:string,s:SubtitleStyle):Layout {
  ctx.font=`${s.italic?'italic ':''}${s.bold?'bold ':''}${s.fontSize}px "${s.fontFamily}"`;
  ctx.letterSpacing=`${s.letterSpacing}px`;
  ctx.textBaseline='top';
  const baseline=-ctx.measureText('Mg').alphabeticBaseline;
  const measure=(t:string)=>ctx.measureText(t).width;
  const space=measure(' '),lines:{text:string;index:number;width:number}[][]=[];let line:typeof lines[number]=[],width=0,index=0;
  const flush=()=>{lines.push(line);line=[];width=0;};
  for(const paragraph of text.split('\n')){
    for(const word of paragraph.trim().split(/\s+/u).filter(Boolean)){
      const w=measure(word);if(line.length&&width+space+w>940)flush();line.push({text:word,index:index++,width:w});width+=(line.length>1?space:0)+w;
    }flush();
  }
  const widths=lines.map(l=>l.reduce((n,w)=>n+w.width,0)+Math.max(0,l.length-1)*space);
  const content=Math.max(0,...widths),height=Math.max(1,lines.length)*s.fontSize*s.lineSpacing+2*s.paddingY,total=content+2*s.paddingX;
  const ax=s.align==='left'?0:s.align==='center'?.5:1,ay=s.vertical==='top'?0:s.vertical==='middle'?.5:1;
  const left=s.x-total*ax,top=s.y-height*ay,runs:Layout['runs']=[];
  lines.forEach((l,i)=>{let x=left+s.paddingX+(content-widths[i])*ax;for(const w of l){runs.push({...w,x,y:top+s.paddingY+i*s.fontSize*s.lineSpacing});x+=w.width+space;}});
  return {left,top,width:total,height,baseline,runs};
}
export function animationState(s:SubtitleStyle,time:number,start:number,end=Infinity) {
  const duration=Math.max(.001,Math.min(end-start,s.animationDuration/s.animationSpeed)),t=Math.max(0,Math.min(1,(time-start)/duration));
  return {alpha:s.animation==='fade'?t:1,scale:s.animation==='pop'?1-s.animationIntensity*(1-t):1,offset:s.animation==='slide'?s.animationIntensity*200*(1-t):0};
}
export function drawSubtitle(ctx:CanvasRenderingContext2D,c:EditCue,s:SubtitleStyle,time:number,scale:number,layout?:Layout) {
  const box=layout??layoutSubtitle(ctx,c.text,s),a=animationState(s,time,c.start,c.end);
  ctx.save();ctx.scale(scale,scale);ctx.translate(s.x,s.y+a.offset);ctx.scale(a.scale,a.scale);ctx.translate(-s.x,-s.y);ctx.globalAlpha=a.alpha;
  ctx.fillStyle=s.backgroundColor;ctx.globalAlpha=a.alpha*s.backgroundOpacity;ctx.fillRect(box.left,box.top,box.width,box.height);
  ctx.font=`${s.italic?'italic ':''}${s.bold?'bold ':''}${s.fontSize}px "${s.fontFamily}"`;ctx.letterSpacing=`${s.letterSpacing}px`;ctx.textBaseline='top';ctx.lineJoin='round';
  for(const run of box.runs){const word=c.words[run.index],highlight=s.animation==='highlight'&&word?.start!==null&&word?.end!==null&&word&&time>=word.start&&time<word.end;
    if(s.shadowOpacity){ctx.globalAlpha=a.alpha*s.shadowOpacity;ctx.fillStyle=s.shadowColor;ctx.fillText(run.text,run.x+s.shadowX,run.y+s.shadowY);}
    ctx.globalAlpha=a.alpha*s.textOpacity;ctx.strokeStyle=s.outlineColor;ctx.lineWidth=s.outlineWidth*2;if(s.outlineWidth)ctx.strokeText(run.text,run.x,run.y);
    ctx.fillStyle=highlight?s.highlightColor:s.color;ctx.fillText(run.text,run.x,run.y);
  }ctx.restore();return box;
}
