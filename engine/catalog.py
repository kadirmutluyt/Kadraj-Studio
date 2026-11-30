"""Read-only library metadata; importing never transcodes or embeds media."""
import json,math,subprocess
from pathlib import Path
from engine.media import executable,FLAGS

def inspect_media(path):
    p=Path(path).resolve(strict=True)
    if p.suffix.lower() not in ('.mp4','.mov','.mkv','.mp3','.wav','.m4a','.aac','.flac','.ogg','.png','.jpg','.jpeg','.webp'):
        raise ValueError('Desteklenmeyen medya dosyası')
    r=subprocess.run([executable('ffprobe'),'-v','error','-show_format','-show_streams','-of','json',str(p)],capture_output=True,encoding='utf8',errors='replace',creationflags=FLAGS,timeout=30)
    if r.returncode:raise ValueError('Medya okunamadı: '+r.stderr[-500:])
    data=json.loads(r.stdout);streams=data.get('streams',[])
    if p.suffix.lower() in ('.png','.jpg','.jpeg','.webp'):
        image=next((s for s in streams if s.get('codec_type')=='video'),None)
        if not image or image.get('width',0)*image.get('height',0)>32000000:raise ValueError('Görsel okunamadı veya 32 megapiksel sınırını aşıyor')
        return dict(path=str(p),kind='image',duration=5,hasAudio=False)
    kind='video' if any(s.get('codec_type')=='video' and not s.get('disposition',{}).get('attached_pic') for s in streams) else 'audio'
    if not any(s.get('codec_type')==kind for s in streams):raise ValueError('Medya akışı bulunamadı')
    duration=float(data.get('format',{}).get('duration') or 0)
    if not math.isfinite(duration) or duration<=0:raise ValueError('Medya süresi okunamadı')
    return dict(path=str(p),kind=kind,duration=duration,hasAudio=any(s.get('codec_type')=='audio' for s in streams))

def catalog(paths):
    if not isinstance(paths,list) or len(paths)>10000:raise ValueError('Geçersiz medya listesi')
    result=[]
    for path in paths:
        try:result.append(inspect_media(path))
        except Exception as e:result.append(dict(path=path,error=str(e)))
    return dict(assets=result)
