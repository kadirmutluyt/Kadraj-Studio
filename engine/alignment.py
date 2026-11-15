"""Regional script alignment using ASR anchors and targeted forced recovery.

Source spelling is immutable. Unmatched speech is skipped; uncertain words
are acoustically retried only inside bounded narration windows. Legacy retry helpers remain for acoustic regression coverage.
"""
from difflib import SequenceMatcher
import os
from pathlib import Path
import re
import unicodedata

from engine.media import probe
from engine.subtitles import number
from engine.transcribe import MODELS
from engine.progress import report, fraction

MAX_TEXT = 30000
MAX_WORDS = 3000


def validate_text(text):
    if not isinstance(text, str) or not text.strip() or not any(c.isalnum() for c in text):
        raise ValueError('Eşleştirilecek konuşma metnini girin.')
    if len(text) > MAX_TEXT or len(text.split()) > MAX_WORDS:
        raise ValueError('Metin en fazla 30.000 karakter / 3.000 kelime olabilir. Videoyu bölerek çalışın.')
    if any(unicodedata.category(c) == 'Cc' and c not in '\n\r\t' for c in text):
        raise ValueError('Metin geçersiz kontrol karakterleri içeriyor.')
    return text


def read_text(path):
    file = Path(path).resolve(strict=True)
    if file.suffix.lower() != '.txt':
        raise ValueError('Bir TXT dosyası seçin.')
    with file.open('rb') as stream:
        raw = stream.read(120001)
    if len(raw) > 120000:
        raise ValueError('TXT dosyası çok büyük (en fazla 120 KB).')
    try:
        text = raw.decode('utf-16' if raw.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig')
    except UnicodeError as error:
        raise ValueError('TXT dosyasını UTF-8 veya BOM içeren UTF-16 olarak kaydedin. Karakterler tahmin edilmedi.') from error
    return dict(text=validate_text(text))


def compact(text):
    return re.sub(r'\s', '', unicodedata.normalize('NFC', text))


def normalized(text):
    # Turkish case rules apply only to comparison; never to output.
    text = unicodedata.normalize('NFC', text).replace('İ', 'i').replace('I', 'ı').lower()
    return ''.join(c for c in text if c.isalnum())


def reference_matches(source, recognized):
    """Match full normalized words across ASR token boundaries (Ronaldo + 'nun).

    Full boundaries on both sides prevent matching `da` inside `idmanda`.
    Original output spelling and word boundaries are never changed.
    """
    def spans(values):
        output, offset = [], 0
        for index, text in enumerate(values):
            token = normalized(text)
            if token:
                output.append((offset, offset+len(token), index, token))
                offset += len(token)
        return output
    expected = spans(source)
    heard = spans([w['text'] for w in recognized])
    left = ''.join(t for _, _, _, t in expected)
    right = ''.join(t for _, _, _, t in heard)
    blocks = SequenceMatcher(None, left, right, autojunk=False).get_matching_blocks()
    starts = {a for a, _, _, _ in heard}
    ends = {b for _, b, _, _ in heard}
    matches = []
    for a, b, index, _ in expected:
        block = next((v for v in blocks if v.a <= a and b <= v.a+v.size), None)
        if block:
            ra, rb = block.b + a - block.a, block.b + b - block.a
            if ra in starts and rb in ends:
                indices = [j for x, y, j, _ in heard if x < rb and y > ra]
                matches.append((index, indices))
    return matches


def invalid_indices(words, duration):
    invalid, cursor = [], 0.0
    for i, word in enumerate(words):
        a, b = number(word.get('start'), -1), number(word.get('end'), -1)
        if a < cursor - .001 or a < 0 or b <= a or b > duration + .001:
            invalid.append(i)
        else:
            cursor = b
    return invalid


def retry_invalid(words, duration, realign):
    """Retry short acoustic windows. Never interpolate or accept a worse result."""
    words = [dict(w) for w in words]
    retried = 0
    for _ in range(5):
        bad = invalid_indices(words, duration)
        if not bad:
            break
        index = bad[0]
        start, stop = max(0, index-3), min(len(words), index+5)
        a, b = number(words[start].get('start'), -1), number(words[stop-1].get('end'), -1)
        if a < 0 or b <= a or b-a > 15 or b > duration:
            break
        part = words[start:stop]
        replacement = realign(a, b, ''.join(w['word'] for w in part))
        if compact(''.join(w['word'] for w in part)) != compact(''.join(w['word'] for w in replacement)):
            break
        candidate = words[:start] + replacement + words[stop:]
        if len(invalid_indices(candidate, duration)) >= len(bad):
            break
        words = candidate
        retried += 1
    return words, retried


def assess(text, aligned, recognized, duration, count=3):
    """Use timestamped ASR evidence; never require unrelated speech to match."""
    validate_text(text)
    if count not in (1,2,3,4,5,'auto'):raise ValueError('Geçersiz gruplama')
    from engine.partial_alignment import partial_assess
    return partial_assess(text, recognized, duration, count)



def align(path, text, model, cache, count, emit):
    validate_text(text)
    if model not in MODELS:
        raise ValueError('Geçersiz model')
    meta = probe(path)
    if not meta['hasAudio']:
        raise ValueError('Videoda ses akışı yok')
    if meta['duration'] > 1800:
        raise ValueError('Metin eşleştirme için videoyu 30 dakikadan kısa parçalara bölün.')
    # Scoped to this one-job worker. No downloads, including optional VAD models.
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
    os.environ['NUMBA_CACHE_DIR'] = str(Path(cache)/'numba')
    report(emit, 'loading_model', 'Metin eşleştirme motoru yükleniyor')
    from faster_whisper import WhisperModel
    from faster_whisper.audio import decode_audio
    engine = WhisperModel(model, device='cpu', compute_type='int8', download_root=str(Path(cache)/'models'), local_files_only=True)
    report(emit, 'analyzing_audio', 'Ses analiz ediliyor')
    audio = decode_audio(meta['path'], sampling_rate=16000)
    report(emit, 'checking_speech', 'Konuşmalar zamanlarıyla analiz ediliyor; metin dışı bölümler atlanacak')
    segments, _ = engine.transcribe(audio, language='tr', word_timestamps=True, vad_filter=True, beam_size=5)
    recognized = []
    for seg in segments:
        recognized.extend(dict(text=w.word, start=w.start, end=w.end) for w in (seg.words or []))
        report(emit, 'checking_speech', 'Eşleşme bağımsız konuşma tanımasıyla kontrol ediliyor', fraction(seg.end, meta['duration']), processedSeconds=seg.end, totalSeconds=meta['duration'])
    report(emit, 'grouping', 'Eşleşmeler denetleniyor ve altyazılar gruplandırılıyor')
    baseline=assess(text, [], recognized, meta['duration'], count)
    from engine.forced_recovery import acoustic_recovery
    return acoustic_recovery(engine,audio,baseline,recognized,meta['duration'],count,emit)
