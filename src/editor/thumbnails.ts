// One decoder at a time, visible cards only; bounded compressed thumbnail cache.
const cache=new Map<string,string>();let queue=Promise.resolve();
export function thumbnail(url:string,kind:'video'|'image',signal:AbortSignal):Promise<string>{
 const key=kind+url;
 if(cache.has(key))return Promise.resolve(cache.get(key)!);
 const result=queue.then(()=>new Promise<string>((resolve,reject)=>{
  if(signal.aborted){reject(new DOMException('Cancelled','AbortError'));return;}
  const media=kind==='video'?document.createElement('video'):new Image();media.crossOrigin='anonymous';
  const timer=setTimeout(()=>finish(new Error('Thumbnail timeout')),8000);
  const abort=()=>finish(new DOMException('Cancelled','AbortError'));
  let settled=false;
  function finish(error?:Error,value?:string){if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',abort);media.onerror=null;
   if(media instanceof HTMLVideoElement){media.pause();media.onloadedmetadata=null;media.onloadeddata=null;media.onseeked=null;media.removeAttribute('src');media.load();}else{media.onload=null;media.removeAttribute('src');}
   if(error)reject(error);else {cache.set(key,value!);while(cache.size>96)cache.delete(cache.keys().next().value!);resolve(value!);}
  }
  function draw(){try{const c=document.createElement('canvas');c.width=160;c.height=90;const ctx=c.getContext('2d')!;const w=media instanceof HTMLVideoElement?media.videoWidth:media.naturalWidth,h=media instanceof HTMLVideoElement?media.videoHeight:media.naturalHeight;if(!w||!h)return;const k=Math.min(160/w,90/h);ctx.drawImage(media,(160-w*k)/2,(90-h*k)/2,w*k,h*k);finish(undefined,c.toDataURL('image/png'));c.width=c.height=1;}catch(e){finish(e as Error);}}
  signal.addEventListener('abort',abort,{once:true});media.onerror=()=>finish(new Error('Thumbnail unavailable'));
  if(media instanceof HTMLVideoElement){media.muted=true;media.preload='metadata';media.onloadedmetadata=()=>{media.currentTime=Math.min(.2,Math.max(0,media.duration/2));};media.onseeked=draw;media.onloadeddata=()=>{if(media.currentTime===0)draw();};}else media.onload=draw;
  media.src=url;
 }));queue=result.then(()=>{},()=>{});return result;
}
