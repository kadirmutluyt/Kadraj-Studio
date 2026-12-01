import json
import os
from pathlib import Path
import subprocess
import tempfile
import uuid
import math

from engine.subtitles import ass, settings, srt, validate_cues
from engine.progress import report, fraction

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
    return dict(path=str(path), duration=duration, width=video['width'], height=video['height'], fps=num/den if den else 0, hasAudio=any(s['codec_type']=='audio' for s in data['streams']), videoCodec=video.get('codec_name'), audioCodec=next((s.get('codec_name') for s in data['streams'] if s['codec_type']=='audio'), None))


def ffmpeg(args, duration, emit, cwd=None):
    report(emit, 'rendering', 'Video işleniyor', fraction(0, duration))
    (Path(__file__).resolve().parent.parent/'.cache').mkdir(exist_ok=True)
    with tempfile.TemporaryFile(dir=cwd or Path(__file__).resolve().parent.parent/'.cache') as err:
        p = subprocess.Popen([executable('ffmpeg'), '-hide_banner', '-nostdin', '-y', '-threads', '2', '-filter_threads', '2', *args, '-progress', 'pipe:1', '-nostats'], stdout=subprocess.PIPE, stderr=err, text=True, encoding='utf-8', errors='replace', cwd=cwd, creationflags=FLAGS)
        from engine.cancellation import watch, check
        stop, watcher = watch(p)
        try:
            metrics = {}
            for line in p.stdout:
                key, _, value = line.strip().partition('=')
                if key in ('out_time_us', 'fps', 'speed', 'frame'):
                    try:
                        number = float(value.removesuffix('x'))
                        if math.isfinite(number): metrics[key] = max(0, number)
                    except ValueError:
                        pass
                elif key == 'progress':
                    seconds = metrics.get('out_time_us', 0)/1e6
                    fps, speed = metrics.get('fps'), metrics.get('speed')
                    message = 'Video işleniyor'
                    if fps is not None and speed is not None:
                        message += f' · {fps:.1f} FPS · {speed:.2f}x'
                    report(emit, 'rendering', message, fraction(seconds, duration),
                           processedSeconds=seconds, totalSeconds=duration,
                           fps=fps, speed=speed, frame=metrics.get('frame'))
                    metrics = {}
            status = p.wait()
            check()
            if status:
                err.seek(0, 2)
                size = err.tell()
                err.seek(max(0, size-6000))
                raise RuntimeError(err.read().decode('utf-8', errors='replace'))
        finally:
            stop.set()
            watcher.join()
            p.stdout.close()
            if p.poll() is None:
                p.kill()
                p.wait()


def preview(path, cache, emit):
    report(emit, 'probing', 'Video bilgileri okunuyor')
    meta = probe(path)
    cache = Path(cache)
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / (uuid.uuid4().hex + '.mp4')
    try:
        ffmpeg(['-i', meta['path'], '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale=w='min(960,iw)':h='min(960,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1", '-c:v', 'libx264', '-threads:v', '2', '-preset', 'ultrafast', '-crf', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', str(target)], meta['duration'], emit)
        report(emit, 'verifying', 'Önizleme doğrulanıyor')
        probe(target)
    except Exception:
        target.unlink(missing_ok=True)
        raise
    # Only app-owned UUID proxies; never touch source/user-named media.
    owned = sorted((p for p in cache.glob('*.mp4') if len(p.stem)==32 and all(c in '0123456789abcdef' for c in p.stem)), key=lambda p:p.stat().st_mtime, reverse=True)
    for old in owned[2:]:
        try: old.unlink()
        except OSError: pass  # An old WebView decoder may still hold the file.
    return {**meta, 'preview': str(target.resolve())}


def export(path, output, cues, raw, kind, emit, effects=None):
    from engine.encoding import encoder, render_mp4
    if kind == 'mp4': encoder(raw)
    encoding_result = {}
    from engine.effects import validate_stack
    effects = validate_stack([] if effects is None else effects)
    report(emit, 'preparing', 'Dışa aktarma hazırlanıyor')
    meta = probe(path)
    cues = validate_cues(cues, meta['duration'])
    if not cues and kind != 'mp4':
        raise ValueError('Önce altyazı oluşturun')
    s = settings(raw)
    from engine.subtitle_styles import advanced_ass
    render_ass = lambda: advanced_ass(cues,raw.get('subtitleStyle')) if raw and raw.get('subtitleStyle') else ass(cues,s)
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
            staged.write_text(render_ass() if kind == 'ass' else srt(cues), encoding='utf-8-sig')
        else:
            captions = render_ass() if cues else ''
            graph = video_filters(s['fit'], effects, work, meta['duration'])
            if 'Dialogue:' in captions:
                (work/'captions.ass').write_text(captions, encoding='utf-8-sig')
                graph += ',ass=captions.ass'
            encoding_result = render_mp4(['-i', meta['path'], '-map', '0:v:0', '-map', '0:a:0?', '-vf', graph, '-c:v', 'libx264', '-threads:v', '2', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(staged)], meta['duration'], emit, raw, ffmpeg, cwd=work)
        report(emit, 'verifying', 'Çıktı dosyası doğrulanıyor')
        size = verify_output(staged, kind, meta)
        report(emit, 'saving', 'Doğrulanan çıktı kaydediliyor')
        from engine.cancellation import check
        check()
        os.replace(staged, target)
        if not target.is_file() or target.stat().st_size != size:
            raise RuntimeError('Kaydedilen çıktı dosyası doğrulanamadı')
    return dict(path=str(target), sizeBytes=size, verified=True, kind=kind, **encoding_result)


def verify_output(path, kind, source):
    if not path.is_file() or path.stat().st_size == 0:
        raise RuntimeError('Çıktı dosyası boş veya bulunamadı')
    if kind == 'mp4':
        info = probe(path)
        if (info['width'], info['height']) != (1080, 1920) or info['videoCodec'] != 'h264':
            raise RuntimeError('Çıktı çözünürlüğü veya video kodlaması doğrulanamadı')
        if source['hasAudio'] and info['audioCodec'] != 'aac':
            raise RuntimeError('Çıktı ses akışı doğrulanamadı')
        if abs(info['duration']-source['duration']) > max(1, source['duration']*.02):
            raise RuntimeError('Çıktı süresi kaynakla uyuşmuyor; render eksik olabilir')
    else:
        text = path.read_text(encoding='utf-8-sig')
        if ('Dialogue:' if kind == 'ass' else ' --> ') not in text:
            raise RuntimeError('Altyazı dosyası doğrulanamadı')
    return path.stat().st_size


def video_filters(fit, effects, work, duration, width=1080, height=1920):
    from engine.effects import filters
    resize = f'scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black' if fit == 'pad' else f'scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height}'
    return ','.join([resize, 'setsar=1', *filters(effects, work, duration, width, height)])


def effects_preview(path, cache, raw, effects, emit):
    from engine.effects import validate_stack
    effects = validate_stack(effects)
    meta = probe(path)
    s = settings(raw)
    cache = Path(cache)
    cache.mkdir(parents=True, exist_ok=True)
    target = cache/(uuid.uuid4().hex+'.mp4')
    try:
        with tempfile.TemporaryDirectory(prefix='effect-work-', dir=cache) as folder:
            graph = video_filters(s['fit'], effects, folder, meta['duration'], 540, 960)
            ffmpeg(['-i', meta['path'], '-map', '0:v:0', '-map', '0:a:0?', '-vf', graph, '-c:v', 'libx264', '-threads:v', '2', '-preset', 'ultrafast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', str(target)], meta['duration'], emit, cwd=folder)
        report(emit, 'verifying', 'Efekt önizlemesi doğrulanıyor')
        info = probe(target)
        if (info['width'], info['height']) != (540,960) or abs(info['duration']-meta['duration']) > max(1,meta['duration']*.02) or (meta['hasAudio'] and not info['hasAudio']):
            raise RuntimeError('Efekt önizlemesi doğrulanamadı')
    except Exception:
        target.unlink(missing_ok=True)
        raise
    # Keep a bounded cache; never delete the input or arbitrary caller paths.
    owned = sorted(cache.glob('*.mp4'), key=lambda p:p.stat().st_mtime, reverse=True)
    for old in owned[4:]:
        try: old.unlink()
        except OSError: pass  # A WebView may still hold an old preview open.
    return dict(preview=str(target.resolve()), verified=True)
