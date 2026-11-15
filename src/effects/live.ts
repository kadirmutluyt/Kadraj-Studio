import { EffectGPU } from './gpu';
import { qualities, type PreviewQuality } from './particles';
import type { Effect } from './model';

export type LiveSettings={effects:Effect[];quality:PreviewQuality;fit:'pad'|'crop'};
export type LiveStatus='idle'|'live'|'unavailable';

// One decoder, one scheduled video callback and at most one parameter redraw.
// No video frames, ImageBitmaps or decoded-frame history are kept in JS.
export class LivePreview {
  private gpu:EffectGPU|null=null;
  private config:LiveSettings={effects:[],quality:'balanced',fit:'pad'};
  private frame:number|null=null;
  private animation:number|null=null;
  private last=-Infinity;
  private stopped=false;
  private failed=false;
  private listeners:Array<()=>void>=[];
  private status:LiveStatus='idle';
  constructor(private canvas:HTMLCanvasElement,private video:HTMLVideoElement,private notify:(status:LiveStatus,error?:unknown)=>void) {
    const on=(target:EventTarget,type:string,fn:EventListener)=>{target.addEventListener(type,fn);this.listeners.push(()=>target.removeEventListener(type,fn));};
    for(const event of ['loadeddata','seeked','pause','ended'])on(video,event,()=>{this.last=-Infinity;this.cancel();this.invalidate();this.schedule();});
    on(video,'playing',()=>{this.last=-Infinity;this.invalidate();this.schedule();});
    on(video,'emptied',()=>{this.cancel();this.setStatus('idle');});
    on(document,'visibilitychange',()=>{this.cancel();if(!document.hidden){this.invalidate();this.schedule();}});
    on(canvas,'webglcontextlost',e=>{e.preventDefault();this.fail(Error('GPU bağlamı kayboldu; efektsiz önizleme gösteriliyor.'));});
    on(canvas,'webglcontextrestored',()=>{this.failed=false;this.update(this.config);});
  }
  private setStatus(status:LiveStatus,error?:unknown){if(this.status!==status){this.status=status;this.canvas.hidden=status!=='live';this.notify(status,error);}}
  private fail=(error:unknown)=>{if(this.stopped||this.failed)return;this.failed=true;this.cancel();this.gpu?.dispose();this.gpu=null;this.setStatus('unavailable',error);};
  update(config:LiveSettings) {
    this.config=config;
    if(this.stopped)return;
    const active=config.effects.some(e=>e.enabled);
    if(!active){this.cancel();this.gpu?.dispose();this.gpu=null;this.failed=false;this.setStatus('idle');return;}
    if(this.failed)return;
    try {this.gpu??=new EffectGPU(this.canvas);this.gpu.prepare(config.effects,this.invalidate,this.fail);this.invalidate();this.schedule();}catch(error){this.fail(error);}
  }
  invalidate=()=>{
    if(this.stopped||this.failed||!this.gpu||document.hidden||this.animation!==null)return;
    this.animation=requestAnimationFrame(()=>{this.animation=null;this.draw(this.video.currentTime);});
  };
  private draw(time:number) {
    if(!this.gpu||this.stopped||document.hidden)return;
    try{if(this.gpu.draw(this.video,this.config.effects,this.config.quality,this.config.fit,time))this.setStatus('live');}catch(error){this.fail(error);}
  }
  private schedule=()=>{
    if(this.stopped||this.failed||!this.gpu||this.video.paused||this.video.ended||document.hidden||this.frame!==null)return;
    if(typeof this.video.requestVideoFrameCallback==='function'){
      this.frame=this.video.requestVideoFrameCallback((_now,metadata)=>{this.frame=null;const stamp=metadata.mediaTime*1000;if(stamp<this.last||stamp-this.last>=1000/qualities[this.config.quality].fps-.1){this.last=stamp;this.draw(metadata.mediaTime);}this.schedule();});
    }else{
      this.frame=requestAnimationFrame(()=>{this.frame=null;const stamp=this.video.currentTime*1000;if(stamp<this.last||stamp-this.last>=1000/qualities[this.config.quality].fps-.1){this.last=stamp;this.draw(this.video.currentTime);}this.schedule();});
    }
  };
  private cancel(){if(this.frame!==null){if(typeof this.video.cancelVideoFrameCallback==='function')this.video.cancelVideoFrameCallback(this.frame);else cancelAnimationFrame(this.frame);this.frame=null;}if(this.animation!==null){cancelAnimationFrame(this.animation);this.animation=null;}}
  dispose(){this.stopped=true;this.cancel();this.listeners.forEach(stop=>stop());this.listeners=[];this.gpu?.dispose();this.gpu=null;this.canvas.hidden=true;}
}
