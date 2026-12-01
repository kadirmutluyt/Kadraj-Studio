"""Bounded multi-clip export foundation. Seconds use the editor's half-open intervals.

Used by the export worker for sequence payloads; legacy export remains separate.
"""
import json
import math
import os
from pathlib import Path
import subprocess
import tempfile

from engine.media import FLAGS, executable, ffmpeg, verify_output, video_filters
from engine.subtitles import validate_cues, settings, ass
from engine.subtitle_styles import advanced_ass
from engine.effects import validate_stack
from engine.progress import report
from engine.composition import transform, layered_graph, IDENTITY


def plan(sequence):
    if sequence.get('version') != 1:
        raise ValueError('Geçersiz timeline sürümü')
    assets = {a['id']: a for a in sequence['assets']}
    tracks = {t['id']: t for t in sequence['tracks']}
    clips = sequence['clips']
    if len(assets) != len(sequence['assets']) or len(tracks) != len(sequence['tracks']):
        raise ValueError('Tekrarlanan medya/kanal kimliği')
    if not clips:
        raise ValueError('Timeline boş')
    ids = set()
    lanes = {}
    videos = []
    for c in clips:
        transform(c)
        if c.get('assetId') not in assets or c.get('trackId') not in tracks:raise ValueError('Klip medya/kanal referansı bulunamadı')
        a, t = assets[c['assetId']], tracks[c['trackId']]

        values = [c[k] for k in ('timelineStart', 'sourceStart', 'sourceEnd', 'duration', 'volume')]
        if (c['id'] in ids or a['kind'] not in ('video', 'audio', 'image') or ('video' if a['kind']=='image' else a['kind']) != t['kind']
                or not all(type(v) in (float, int) and math.isfinite(v) for v in values)
                or c['timelineStart'] < 0 or c['sourceStart'] < 0 or c['duration'] <= 0
                or abs(c['sourceEnd']-c['sourceStart']-c['duration']) > 1e-7
                or (a['kind']!='image' and c['sourceEnd'] > a['duration']) or not 0 <= c['volume'] <= 1):
            raise ValueError('Geçersiz klip zamanı veya referansı')
        ids.add(c['id'])
        lanes.setdefault(c['trackId'], []).append(c)
        if a['kind'] == 'video': videos.append(c)
    for lane in lanes.values():
        lane.sort(key=lambda c: c['timelineStart'])
        if any(b['timelineStart'] < a['timelineStart']+a['duration']-1e-7 for a,b in zip(lane,lane[1:])):
            raise ValueError('Aynı kanalda çakışan klipler desteklenmiyor')
    events=[]
    for c in clips:
        kind=assets[c['assetId']]['kind']
        if kind!='audio':
            events.extend([(round(c['timelineStart'],7),1,kind),(round(c['timelineStart']+c['duration'],7),-1,kind)])
    visual=video=0
    for _,delta,kind in sorted(events):
        visual+=delta;video+=delta if kind=='video' else 0
        if video>2 or visual>4:raise ValueError('Aynı anda en fazla 2 video ve toplam 4 görsel katman destekleniyor')
    videos.sort(key=lambda c:c['timelineStart'])
    return assets, clips, videos, max(c['timelineStart']+c['duration'] for c in clips)


def export_sequence(sequence, output, cues, raw, emit, effects=None, *, _segment_duration=None):
    from engine.encoding import encoder, render_mp4
    encoder(raw)
    encoding_result = {}
    assets, clips, videos, duration = plan(sequence)
    target = Path(output).resolve()
    if _segment_duration is None and target.suffix.lower() != '.mp4': raise ValueError('MP4 seçin')
    effects = validate_stack(effects or [])
    cues = validate_cues(cues, duration)
    style = settings(raw)
    if _segment_duration is None and len(clips)>16:
        from engine.segment_export import export_segmented
        return export_segmented(sequence,target,cues,raw,emit,effects,duration)
    if _segment_duration is not None: duration=_segment_duration
    paths, info = {}, {}
    # Validate real files before opening output; persisted duration alone is not trusted.
    for c in clips:
        from engine.cancellation import check
        check()
        aid = c['assetId']
        if aid not in paths:
            paths[aid] = Path(assets[aid]['path']).resolve(strict=True)
            if paths[aid] == target: raise ValueError('Kaynak üzerine yazılamaz')
            p = subprocess.run([executable('ffprobe'), '-v', 'error', '-show_format', '-show_streams', '-of', 'json', str(paths[aid])], capture_output=True, text=True, creationflags=FLAGS, timeout=30)
            if p.returncode: raise ValueError('Medya okunamadı: '+str(paths[aid]))
            info[aid] = json.loads(p.stdout)
        data = info[aid]
        if assets[aid]['kind']!='image' and c['sourceEnd'] > float(data['format']['duration'])+.05:
            raise ValueError('Klip gerçek medya süresini aşıyor')
        if not any(s['codec_type'] == ('video' if assets[aid]['kind']=='image' else assets[aid]['kind']) for s in data['streams']):
            raise ValueError('Beklenen medya akışı yok')
    with tempfile.TemporaryDirectory(prefix='kadraj-sequence-', dir=target.parent) as folder:
        work = Path(folder)
        args, graph, sounds, video_labels = [], [], [], []
        for i,c in enumerate(clips):
            if assets[c['assetId']]['kind']=='image':
                args += ['-loop','1','-framerate','30','-t',str(c['duration']),'-i',str(paths[c['assetId']])]
            else:
                args += ['-threads','2','-ss', str(c['sourceStart']), '-t', str(c['duration']), '-i', str(paths[c['assetId']])]
            if any(s['codec_type']=='audio' for s in info[c['assetId']]['streams']):
                delay = round(c['timelineStart']*48000)
                graph.append(f'[{i}:a:0]atrim=duration={c["duration"]},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume={c["volume"]},adelay={delay}S:all=1[a{i}]')
                sounds.append(f'[a{i}]')
        layered = (_segment_duration is not None and any(abs(v*30-round(v*30))>1e-7 for c in clips for v in (c['timelineStart'],c['duration']))) or any(assets[c['assetId']]['kind']=='image' or transform(c)!=IDENTITY for c in clips) or any(b['timelineStart']<a['timelineStart']+a['duration'] for a,b in zip(videos,videos[1:]))
        if layered:
            graph.extend(layered_graph(sequence, clips, assets, info, style['fit'], duration))
        else:
            cursor = 0
            for c in videos:
                gap = c['timelineStart']-cursor
                if gap > 1e-7:
                    label = f'g{len(video_labels)}'
                    graph.append(f'color=c=black:s=1080x1920:r=30:d={gap}[{label}]')
                    video_labels.append(f'[{label}]')
                i = clips.index(c)
                graph.append(f'[{i}:v:0]setpts=PTS-STARTPTS,{video_filters(style["fit"], [], work, duration)},fps=30,format=yuv420p,tpad=stop_mode=clone:stop_duration={c["duration"]},trim=duration={c["duration"]},settb=AVTB[v{i}]')
                video_labels.append(f'[v{i}]')
                cursor = c['timelineStart']+c['duration']
            if duration-cursor > 1e-7:
                graph.append(f'color=c=black:s=1080x1920:r=30:d={duration-cursor}[tail]')
                video_labels.append('[tail]')
            graph.append(''.join(video_labels)+f'concat=n={len(video_labels)}:v=1:a=0[cut]')
        from engine.effects import filters
        post = filters(effects, work, duration, 1080, 1920)
        if cues:
            captions = advanced_ass(cues,raw['subtitleStyle']) if raw.get('subtitleStyle') else ass(cues,style)
            (work/'captions.ass').write_text(captions,encoding='utf-8-sig')
            post.append('ass=captions.ass')
        graph.append('[cut]'+','.join(post or ['null'])+'[picture]')
        graph.append(f'anullsrc=r=48000:cl=stereo,atrim=duration={duration}[silence]')
        graph.append('[silence]'+''.join(sounds)+f'amix=inputs={1+len(sounds)}:normalize=0:duration=first[audio]')
        (work/'graph.txt').write_text(';'.join(graph),encoding='utf-8')
        staged = work/('segment.mkv' if _segment_duration is not None else 'output.mp4')
        encoding=['-preset','ultrafast','-crf','0','-c:a','pcm_s16le'] if _segment_duration is not None else ['-preset','fast','-crf','20','-c:a','aac','-b:a','192k','-movflags','+faststart']
        command = [*args,'-filter_complex_threads','2','-filter_complex_script','graph.txt','-map','[picture]','-map','[audio]','-t',str(duration),'-c:v','libx264','-threads:v','2','-pix_fmt','yuv420p',*encoding,str(staged)]
        if _segment_duration is not None:
            ffmpeg(command,duration,emit,cwd=work)
        else:
            encoding_result = render_mp4(command,duration,emit,raw,ffmpeg,cwd=work)
        size = staged.stat().st_size if _segment_duration is not None else verify_output(staged,'mp4',{'duration':duration,'hasAudio':True})
        report(emit,'saving','Doğrulanan çıktı kaydediliyor')
        from engine.cancellation import check
        check()
        os.replace(staged,target)
    return dict(path=str(target),sizeBytes=size,verified=True,kind='mp4',**encoding_result)
