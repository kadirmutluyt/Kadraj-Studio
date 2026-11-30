"""Adapt selected source ranges to existing recognition engines without changing them."""
from contextlib import contextmanager
import math,json,subprocess,tempfile
from pathlib import Path
from engine.media import FLAGS,executable,ffmpeg

@contextmanager
def recognition_source(request,emit):
    clip=request.get('clip')
    if clip is None:
        yield request['path'],0
        return
    values=[clip.get(k) for k in ('sourceStart','sourceEnd','timelineStart')]
    if not all(type(v) in (float,int) and math.isfinite(v) for v in values):raise ValueError('Geçersiz analiz aralığı')
    start,end,offset=values
    if start<0 or end<=start or offset<0:raise ValueError('Geçersiz analiz aralığı')
    source=Path(request['path']).resolve(strict=True)
    p=subprocess.run([executable('ffprobe'),'-v','error','-show_format','-show_streams','-of','json',str(source)],capture_output=True,text=True,encoding='utf-8',creationflags=FLAGS,timeout=30)
    if p.returncode:raise ValueError('Ses kaynağı okunamadı')
    info=json.loads(p.stdout)
    if not any(s.get('codec_type')=='audio' for s in info['streams']):raise ValueError('Seçili klibin dosyasında ses akışı yok')
    if end>float(info['format']['duration'])+.05:raise ValueError('Analiz aralığı kaynak süresini aşıyor')
    cache=Path(request['cache']).resolve();cache.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='recognition-',dir=cache) as folder:
        target=Path(folder)/'audio.mkv'
        # Tiny blank video maintains the legacy video probe contract; audio is lossless.
        ffmpeg(['-ss',str(start),'-t',str(end-start),'-i',str(source),'-f','lavfi','-i','color=black:s=16x16:r=30','-map','1:v:0','-map','0:a:0','-t',str(end-start),'-c:v','libx264','-preset','ultrafast','-c:a','pcm_s16le','-ar','16000','-ac','1',str(target)],end-start,emit,cwd=folder)
        yield str(target),offset

def timeline_result(value,offset):
    if isinstance(value,list):return [timeline_result(v,offset) for v in value]
    if isinstance(value,dict):return {k:(v+offset if k in ('start','end') and type(v) in (float,int) else timeline_result(v,offset)) for k,v in value.items()}
    return value

def recognize(request,emit):
    from engine.transcribe import transcribe
    from engine.alignment import align
    from engine.diagnostics import record_alignment
    with recognition_source(request,emit) as (path,offset):
        if request['action']=='transcribe':result=transcribe(path,request['model'],request['cache'],request.get('count',3),emit)
        else:
            try:result=align(path,request['text'],request['model'],request['cache'],request.get('count',3),emit)
            except Exception as error:record_alignment(request,error=error);raise
            record_alignment(request,result=result)
        return timeline_result(result,offset)
