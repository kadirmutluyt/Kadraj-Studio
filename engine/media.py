import json
import os
from pathlib import Path
import subprocess
import tempfile
import uuid
import math

from engine.subtitles import ass, settings, srt, validate_cues

FLAGS = subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0


def executable(name):
    return os.environ.get('KADRAJ_' + name.upper(), name)


def probe(path):
    path = Path(path).resolve(strict=True)
    if path.suffix.lower() not in ('.mp4', '.mov', '.mkv'):
        raise ValueError('MP4, MOV veya MKV seçin')
    p = subprocess.run([executable('ffprobe'), '-v', 'error', '-show_format', '-show_streams', '-of', 'json', str(path)], capture_output=True, encoding='utf-8', errors='replace', creationflags=FLAGS, timeout=30)
    if p.returncode:
        raise ValueError(p.stderr[-3000:])
    data = json.loads(p.stdout)
    video = next((s for s in data['streams'] if s['codec_type'] == 'video'), None)
    if not video:
        raise ValueError('Video akışı bulunamadı')
    num, den = map(float, video.get('avg_frame_rate', '0/1').split('/'))
    duration = float(data['format'].get('duration') or video.get('duration') or 0)
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError('Video süresi okunamadı')
    return dict(path=str(path), duration=duration, width=video['width'], height=video['height'], fps=num/den if den else 0, hasAudio=any(s['codec_type']=='audio' for s in data['streams']))


def ffmpeg(args, duration, emit, cwd=None):
    (Path(__file__).resolve().parent.parent/'.cache').mkdir(exist_ok=True)
    with tempfile.TemporaryFile(dir=cwd or Path(__file__).resolve().parent.parent/'.cache') as err:
        p = subprocess.Popen([executable('ffmpeg'), '-hide_banner', '-nostdin', '-y', *args, '-progress', 'pipe:1', '-nostats'], stdout=subprocess.PIPE, stderr=err, text=True, encoding='utf-8', errors='replace', cwd=cwd, creationflags=FLAGS)
        try:
            for line in p.stdout:
                if line.startswith('out_time_us='):
                    try:
                        emit(min(.99, int(line.split('=')[1])/1e6/duration), 'Video işleniyor')
                    except ValueError:
                        pass
            if p.wait():
                err.seek(0, 2)
                size = err.tell()
                err.seek(max(0, size-6000))
                raise RuntimeError(err.read().decode('utf-8', errors='replace'))
        finally:
            p.stdout.close()
            if p.poll() is None:
                p.kill()
                p.wait()


def preview(path, cache, emit):
    meta = probe(path)
    cache = Path(cache)
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / (uuid.uuid4().hex + '.mp4')
    try:
        ffmpeg(['-i', meta['path'], '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale=w='min(960,iw)':h='min(960,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1", '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', str(target)], meta['duration'], emit)
    except Exception:
        target.unlink(missing_ok=True)
        raise
    return {**meta, 'preview': str(target.resolve())}


def export(path, output, cues, raw, kind, emit):
    meta = probe(path)
    cues = validate_cues(cues, meta['duration'])
    if not cues:
        raise ValueError('Önce altyazı oluşturun')
    s = settings(raw)
    target = Path(output).resolve()
    if kind not in ('mp4', 'ass', 'srt') or target.suffix.lower() != '.' + kind:
        raise ValueError('Çıktı uzantısı seçilen biçimle eşleşmeli')
    if target == Path(meta['path']):
        raise ValueError('Kaynak video üzerine yazılamaz')
    # Atomic replace on success; failed render never truncates existing output.
    with tempfile.TemporaryDirectory(prefix='kadraj-', dir=target.parent) as folder:
        work = Path(folder)
        staged = work / ('output.' + kind)
        if kind in ('ass', 'srt'):
            staged.write_text(ass(cues,s) if kind == 'ass' else srt(cues), encoding='utf-8-sig')
        else:
            (work/'captions.ass').write_text(ass(cues,s), encoding='utf-8-sig')
            fit = 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black' if s['fit']=='pad' else 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920'
            ffmpeg(['-i', meta['path'], '-map', '0:v:0', '-map', '0:a:0?', '-vf', fit+',setsar=1,ass=captions.ass', '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(staged)], meta['duration'], emit, cwd=work)
        os.replace(staged, target)
    return dict(path=str(target))
