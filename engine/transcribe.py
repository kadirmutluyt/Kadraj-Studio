from pathlib import Path
from engine.media import probe
from engine.subtitles import repair_words, group_words

MODELS = ('tiny', 'base', 'small')


def download(model, cache):
    if model not in MODELS:
        raise ValueError('Geçersiz model')
    from faster_whisper.utils import download_model
    return dict(path=download_model(model, cache_dir=str(Path(cache)/'models')))


def transcribe(path, model, cache, count, emit):
    if model not in MODELS:
        raise ValueError('Geçersiz model')
    from faster_whisper import WhisperModel
    meta = probe(path)
    if not meta['hasAudio']:
        raise ValueError('Videoda ses akışı yok')
    emit(0, 'Yerel model yükleniyor')
    try:
        engine = WhisperModel(model, device='cpu', compute_type='int8', download_root=str(Path(cache)/'models'), local_files_only=True)
    except Exception as exc:
        raise RuntimeError('Model yerelde açılamadı. Önce seçilen modeli indirin. ' + str(exc)) from exc
    segments, _ = engine.transcribe(meta['path'], language='tr', word_timestamps=True, vad_filter=True, beam_size=5)
    raw = []
    for seg in segments:
        raw.append(dict(start=seg.start, end=seg.end, text=seg.text, words=[dict(word=w.word, start=w.start, end=w.end) for w in (seg.words or [])]))
        emit(min(.99, seg.end/meta['duration']), 'Türkçe konuşma çözümleniyor')
    words = repair_words(raw, meta['duration'])
    return dict(words=words, cues=group_words(words, count))
