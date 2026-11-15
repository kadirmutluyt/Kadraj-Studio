"""Forced alignment on the existing faster-whisper model, with explicit QA.

Never invent missing timestamps or rewrite the supplied transcript. The independent
ASR pass is a diagnostic, not a replacement transcript or a confidence guarantee.
"""
from contextlib import redirect_stdout
from difflib import SequenceMatcher
import os
from pathlib import Path
import re
from statistics import median
import sys
import unicodedata

from engine.media import probe
from engine.subtitles import group_words, number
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
    """Project aligner token pieces back to exact source words and audit them."""
    validate_text(text)
    if count not in (1, 2, 3, 4, 5, 'auto'):
        raise ValueError('Kelime sayısı 1–5 veya Otomatik olmalı')
    source = text.split()
    words = [dict(index=i, text=t, start=None, end=None, probability=None, issues=[]) for i, t in enumerate(source)]
    issues = []

    def issue(code, message, index=None, fatal=False):
        item = dict(code=code, message=message, wordIndex=index, severity='error' if fatal else 'warning')
        issues.append(item)
        if index is not None:
            words[index]['issues'].append(code)

    # Match character spans instead of assuming the model's word splitting is ours.
    pieces, offset = [], 0
    for raw in aligned:
        value = compact(str(raw.get('word', '')))
        if value:
            pieces.append((offset, offset + len(value), raw))
            offset += len(value)
    if ''.join(compact(w['text']) for w in words) != ''.join(compact(str(w.get('word', ''))) for w in aligned):
        issue('text_changed', 'Hizalama sonucu metnin tamamını korumadı; eksik kelimelere zaman uydurulmadı.', fatal=True)
    else:
        offset, cursor = 0, 0.0
        for i, w in enumerate(words):
            end_offset = offset + len(compact(w['text']))
            selected = [raw for a, b, raw in pieces if a < end_offset and b > offset]
            offset = end_offset
            a = number(selected[0].get('start'), -1)
            b = number(selected[-1].get('end'), -1)
            probabilities = [number(raw.get('probability'), -1) for raw in selected]
            w['probability'] = round(min(probabilities), 4) if min(probabilities) >= 0 else None
            # No repair_words here: it would hide failed alignment by interpolation.
            if a < 0 or b <= a or b > duration + .001 or a < cursor - .001:
                issue('invalid_timing', 'Kelime atlanmış, sıfır süreli, çakışıyor veya video dışında.', i, True)
                continue
            w['start'], w['end'] = round(a, 3), round(b, 3)
            cursor = b
            if w['end'] <= w['start']:
                w['start'] = w['end'] = None
                issue('invalid_timing', 'Kelime için kullanılabilir süre bulunamadı.', i, True)
            elif b-a < .04:
                issue('short_word', '40 ms altında kelime; zamanını dinleyerek kontrol edin.', i)
            if w['probability'] is None or w['probability'] < .2:
                issue('low_probability', 'Akustik eşleşme düşük veya güven bilgisi eksik.', i)

    durations = [w['end']-w['start'] for w in words if w['start'] is not None]
    limit = max(1.8, 4*median(durations)) if durations else 1.8
    for w in words:
        if w['start'] is not None and w['end']-w['start'] > limit:
            issue('long_word', 'Kelime süresi olağandışı uzun; duraklama veya eşleşme hatası olabilir.', w['index'])

    # Sequence matching handles repeated words in order, rather than membership.
    expected = [(i, normalized(w)) for i, w in enumerate(source) if normalized(w)]
    heard = [w for w in recognized if normalized(w['text'])]
    confirmed, matched_heard = set(), set()
    for index, positions in reference_matches(source, heard):
        w = words[index]
        a, b = number(heard[positions[0]].get('start'), -1), number(heard[positions[-1]].get('end'), -1)
        if w['start'] is not None and 0 <= a < b <= duration + .001:
            if abs((a+b-w['start']-w['end'])/2) <= max(.8, w['end']-w['start']):
                confirmed.add(index)
                matched_heard.update(positions)
            else:
                issue('time_disagreement', 'Bağımsız tanıma bu kelimeyi farklı zamanda buldu.', index)
    for index, _ in expected:
        if index not in confirmed:
            issue('unconfirmed_word', 'Bağımsız tanıma doğrulayamadı: okunmamış kelime veya tanıma hatası olabilir.', index)
    coverage = len(confirmed)/max(1, len(expected))
    extra = [w for j, w in enumerate(heard) if j not in matched_heard]
    if coverage < .6:
        issue('transcript_mismatch', 'Metin ve konuşma yeterince uyuşmuyor (%60 altında doğrulama). Altyazı uygulanmadı.', fatal=True)
    if extra:
        issue('extra_speech', 'Konuşmada metinle doğrulanamayan ek veya farklı kelimeler var.')
    if len(extra)/max(1, len(heard)) > .4:
        issue('audio_mismatch', 'Konuşmanın büyük bölümü girilen metinle uyuşmuyor.', fatal=True)
    failed = any(i['severity'] == 'error' for i in issues)
    usable = [] if failed else [dict(start=w['start'], end=w['end'], text=w['text']) for w in words]
    return dict(status='failed' if failed else 'needs_review' if issues else 'ok',
                sourceText=text, alignedWords=words, words=usable,
                cues=group_words(usable, count), issues=issues,
                coverage=round(coverage, 4), extraSpeech=extra,
                summary=dict(total=len(words), timed=sum(w['start'] is not None for w in words), confirmed=len(confirmed)))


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
    try:
        from stable_whisper.alignment import align as forced_align, align_words
    except ImportError as error:
        raise RuntimeError('Metin eşleştirme bağımlılıklarını requirements-alignment.txt ile kurun.') from error
    from faster_whisper import WhisperModel
    from faster_whisper.audio import decode_audio
    engine = WhisperModel(model, device='cpu', compute_type='int8', download_root=str(Path(cache)/'models'), local_files_only=True)
    report(emit, 'analyzing_audio', 'Ses analiz ediliyor')
    audio = decode_audio(meta['path'], sampling_rate=16000)
    report(emit, 'aligning', 'Metin seste kelime kelime hizalanıyor')
    # stable-ts may print notices to stdout; keep the JSON protocol clean.
    protocol = sys.stdout
    def progress(done, total):
        with redirect_stdout(protocol):
            report(emit, 'aligning', 'Metin seste kelime kelime hizalanıyor', fraction(done, total), processedSeconds=done, totalSeconds=total)
    with redirect_stdout(sys.stderr):
        result = forced_align(engine, audio, text, language='tr', regroup=False,
                              verbose=None, vad=False, remove_instant_words=False,
                              progress_callback=progress)
    raw = [] if result is None else [w for seg in result.to_dict()['segments'] for w in seg.get('words', [])]
    if invalid_indices(raw, meta['duration']):
        report(emit, 'realigning', 'Zamanlanamayan kelimeler kısa ses aralıklarında yeniden eşleştiriliyor')
        def local_realign(start, end, text):
            with redirect_stdout(sys.stderr):
                refined = align_words(engine, audio, [dict(start=start, end=end, text=text)],
                                      language='tr', normalize_text=False, regroup=False,
                                      verbose=None, vad=False, suppress_silence=False)
            return [w for seg in refined.to_dict()['segments'] for w in seg.get('words', [])]
        raw, _ = retry_invalid(raw, meta['duration'], local_realign)
    report(emit, 'checking_speech', 'Eşleşme bağımsız konuşma tanımasıyla kontrol ediliyor')
    segments, _ = engine.transcribe(audio, language='tr', word_timestamps=True, vad_filter=True, beam_size=5)
    recognized = []
    for seg in segments:
        recognized.extend(dict(text=w.word, start=w.start, end=w.end) for w in (seg.words or []))
        report(emit, 'checking_speech', 'Eşleşme bağımsız konuşma tanımasıyla kontrol ediliyor', fraction(seg.end, meta['duration']), processedSeconds=seg.end, totalSeconds=meta['duration'])
    report(emit, 'grouping', 'Eşleşmeler denetleniyor ve altyazılar gruplandırılıyor')
    return assess(text, raw, recognized, meta['duration'], count)
