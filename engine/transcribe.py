from pathlib import Path
from engine.media import probe
from engine.subtitles import repair_words, group_words
from engine.progress import report, fraction

MODELS = ('tiny', 'base', 'small')


def download(model, cache, emit=lambda *args: None):
    if model not in MODELS:
        raise ValueError('Geçersiz model')
    from faster_whisper.utils import download_model
    from faster_whisper import WhisperModel
    from huggingface_hub.errors import LocalEntryNotFoundError
    root = str(Path(cache)/'models')
    report(emit, 'preparing', 'Yerel model önbelleği kontrol ediliyor')
    try:
        path = download_model(model, cache_dir=root, local_files_only=True)
        present = all((Path(path)/name).is_file() and (Path(path)/name).stat().st_size > 0 for name in ('model.bin','config.json','tokenizer.json'))
    except LocalEntryNotFoundError:
        present = False
    if not present:
        report(emit, 'downloading', 'Model indiriliyor. İlk kullanımda internet gerekir; videolar gönderilmez.')
        path = download_model(model, cache_dir=root)
    report(emit, 'verifying', 'Model zaten mevcut; doğrulanıyor' if present else 'İndirilen model doğrulanıyor')
    # Loading from the snapshot validates weights/config/tokenizer without any network fallback.
    if not all((Path(path)/name).is_file() for name in ('model.bin','config.json','tokenizer.json')):
        raise RuntimeError('Model dosyaları eksik')
    loaded = WhisperModel(str(path), device='cpu', compute_type='int8', local_files_only=True)
    del loaded
    return dict(path=str(path), model=model, alreadyPresent=present, verified=True)


def transcribe(path, model, cache, count, emit):
    if model not in MODELS:
        raise ValueError('Geçersiz model')
    from faster_whisper import WhisperModel
    meta = probe(path)
    if not meta['hasAudio']:
        raise ValueError('Videoda ses akışı yok')
    report(emit, 'loading_model', 'Yerel model yükleniyor')
    try:
        engine = WhisperModel(model, device='cpu', compute_type='int8', download_root=str(Path(cache)/'models'), local_files_only=True)
    except Exception as exc:
        raise RuntimeError('Model yerelde açılamadı. Önce seçilen modeli indirin. ' + str(exc)) from exc
    report(emit, 'analyzing_audio', 'Ses analiz ediliyor')
    segments, _ = engine.transcribe(meta['path'], language='tr', word_timestamps=True, vad_filter=True, beam_size=5)
    report(emit, 'transcribing', 'Türkçe konuşma çözümleniyor')
    raw = []
    for seg in segments:
        raw.append(dict(start=seg.start, end=seg.end, text=seg.text, words=[dict(word=w.word, start=w.start, end=w.end) for w in (seg.words or [])]))
        report(emit, 'transcribing', 'Türkçe konuşma çözümleniyor', fraction(seg.end, meta['duration']), processedSeconds=seg.end, totalSeconds=meta['duration'])
    report(emit, 'word_timing', 'Kelime zamanları hazırlanıyor')
    from engine.timing import audit_words
    words,issues = audit_words(raw, meta['duration'])
    report(emit, 'grouping', 'Altyazılar gruplandırılıyor')
    return dict(words=words, cues=group_words(words, count), timingIssues=issues, status='failed' if not words else 'needs_review' if issues else 'ok')
