"""Bounded decoder batches, lossless intermediates, one global effects/subtitle pass.
No background rendering. Intermediates belong to one cancellable export transaction.
"""
import math
import os
from pathlib import Path
import tempfile
from engine.media import ffmpeg, verify_output
from engine.progress import report
from engine.cancellation import check


def windows(sequence, duration):
    clips=sequence['clips']
    def divide(a,b,items):
        if len(items)>16 and b-a>1:
            m=(a+b)//2
            yield from divide(a,m,[c for c in items if c['timelineStart']<m/30-1e-9])
            yield from divide(m,b,[c for c in items if c['timelineStart']+c['duration']>m/30+1e-9])
        else:
            if len(items)>32:
                raise ValueError('Tek çıktı karesinde 32’den fazla kaynak gerekiyor; çok kısa veya eşzamanlı ses kliplerini sadeleştirin')
            yield a/30,b/30,items
    end=math.ceil(duration*30-1e-8)
    for a in range(0,end,900):
        b=min(end,a+900)
        yield from divide(a,b,[c for c in clips if c['timelineStart']<b/30 and c['timelineStart']+c['duration']>a/30])


class Progress:
    def __init__(self,emit,offset,span,total,label):
        self.emit,self.offset,self.span,self.total,self.label=emit,offset,span,total,label
        self.last=0
    def stage(self,stage,message,progress=None,**metrics):
        if stage=='retrying':
            self.last=0
            report(self.emit,stage,message,None)
        if stage=='rendering':
            self.last=max(self.last,progress or 0)
            report(self.emit,'rendering',self.label+' · '+message,(self.offset+self.span*self.last)/self.total,**metrics)
    def __call__(self,progress,message):self.stage('rendering',message,progress)


def export_segmented(sequence,target,cues,raw,emit,effects,duration):
    from engine.encoding import render_mp4
    from engine.sequence_export import export_sequence
    from engine.effects import filters
    from engine.subtitles import ass,settings
    from engine.subtitle_styles import advanced_ass
    # Validate every source and protect it from replacement, before rendering starts.
    for asset in sequence['assets']:
        check()
        if any(c['assetId']==asset['id'] for c in sequence['clips']):
            if Path(asset['path']).resolve(strict=True)==target:raise ValueError('Kaynak üzerine yazılamaz')
    with tempfile.TemporaryDirectory(prefix='kadraj-batches-',dir=target.parent) as folder:
        work=Path(folder);manifest=[]
        for n,(a,b,items) in enumerate(windows(sequence,duration)):
            check();name=f'part-{n:06d}.mkv';part=work/name
            progress=Progress(emit,a,b-a,duration*2,f'Parça {n+1}')
            clips=[]
            for c in items:
                start=max(a,c['timelineStart']);end=min(b,c['timelineStart']+c['duration'])
                source=c['sourceStart']+start-c['timelineStart']
                clips.append(dict(c,timelineStart=round(start-a,9),sourceStart=round(source,9),sourceEnd=min(c['sourceEnd'],round(source+end-start,9)),duration=round(end-start,9)))
            if clips:
                export_sequence(dict(sequence,clips=clips),part,[],raw,progress,[],_segment_duration=b-a)
            else:
                ffmpeg(['-f','lavfi','-i',f'color=black:s=1080x1920:r=30:d={b-a}','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t',str(b-a),'-c:v','libx264','-threads:v','2','-preset','ultrafast','-crf','0','-pix_fmt','yuv420p','-c:a','pcm_s16le',str(part)],b-a,progress,cwd=work)
            manifest.extend([f"file '{name}'",f'duration {b-a:.12f}'])
        (work/'parts.txt').write_text('\n'.join(manifest),encoding='utf-8')
        post=filters(effects,work,duration,1080,1920)
        if cues:
            text=advanced_ass(cues,raw['subtitleStyle']) if raw.get('subtitleStyle') else ass(cues,settings(raw))
            (work/'captions.ass').write_text(text,encoding='utf-8-sig');post.append('ass=captions.ass')
        (work/'final.txt').write_text('[0:v]'+','.join(post or ['null'])+'[v]',encoding='utf-8')
        staged=work/'output.mp4'
        encoding_result = render_mp4(['-f','concat','-safe','1','-i','parts.txt','-filter_complex_threads','2','-filter_complex_script','final.txt','-map','[v]','-map','0:a','-af','aresample=48000:async=1:first_pts=0','-t',str(duration),'-c:v','libx264','-threads:v','2','-preset','fast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart',str(staged)],duration,Progress(emit,duration,duration,duration*2,'Son kompozisyon'),raw,ffmpeg,cwd=work)
        check();size=verify_output(staged,'mp4',dict(duration=duration,hasAudio=True));check()
        report(emit,'saving','Doğrulanan çıktı kaydediliyor');os.replace(staged,target)
    return dict(path=str(target),sizeBytes=size,verified=True,kind='mp4',**encoding_result)
