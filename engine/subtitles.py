import math
import re
import json
from pathlib import Path

DEFAULT = json.loads((Path(__file__).resolve().parent.parent/'presets/kadraj-yellow.json').read_text(encoding='utf-8'))


def number(value, fallback):
    try:
        value = float(value)
        return value if math.isfinite(value) else fallback
    except (ValueError, TypeError):
        return fallback


def settings(raw):
    s = {**DEFAULT, **(raw or {})}
    if not re.fullmatch(r'#[0-9a-fA-F]{6}', str(s['color'])):
        raise ValueError('Geçersiz yazı rengi')
    for key, low, high in [('fontSize', 24, 120), ('backgroundOpacity', 0, 1), ('marginBottom', 100, 800)]:
        s[key] = min(high, max(low, number(s[key], DEFAULT[key])))
    if s['wordsPerBlock'] not in (1, 2, 3, 4, 5, 'auto') or s['fit'] not in ('pad', 'crop'):
        raise ValueError('Geçersiz gruplama veya görüntü politikası')
    return s


def repair_words(segments, duration):
    """Clamp timestamps; distribute missing times within each segment."""
    result, cursor = [], 0.0
    for seg in segments:
        start = min(duration, max(cursor, number(seg.get('start'), cursor)))
        end = min(duration, max(start, number(seg.get('end'), start + 1)))
        words = seg.get('words') or [{'word': w} for w in seg.get('text', '').split()]
        for i, word in enumerate(words):
            text = str(word.get('word', '')).strip()
            if not text:
                continue
            a = min(duration, max(cursor, start, number(word.get('start'), start + (end-start)*i/max(1,len(words)))))
            b = min(duration, max(a + .04, number(word.get('end'), start + (end-start)*(i+1)/max(1,len(words)))))
            if b > a:
                result.append(dict(start=round(a, 3), end=round(b, 3), text=text))
                cursor = b
    return result


def group_words(words, count=3):
    if count not in (1, 2, 3, 4, 5, 'auto'):
        raise ValueError('Kelime sayısı 1–5 veya Otomatik olmalı')
    groups, block = [], []
    def flush():
        if block:
            groups.append(dict(id=str(len(groups)), start=block[0]['start'], end=block[-1]['end'], text=' '.join(w['text'] for w in block)))
            block.clear()
    for word in words:
        if block and word['start'] - block[-1]['end'] > .45:
            flush()
        block.append(word)
        if len(block) >= (5 if count == 'auto' else count) or (count == 'auto' and (len(' '.join(w['text'] for w in block)) >= 28 or word['end']-block[0]['start'] >= 1.8)) or re.search(r'[.!?…:;]["\x27”)]*$', word['text']):
            flush()
    flush()
    return groups


def validate_cues(cues, duration):
    result, end = [], 0.0
    for cue in sorted(cues, key=lambda c: number(c.get('start'), -1)):
        a, b = number(cue.get('start'), -1), number(cue.get('end'), -1)
        text = str(cue.get('text', '')).strip()
        if a < end - .001 or b <= a or a < 0 or b > duration + .05 or not text:
            raise ValueError('Altyazı zamanları geçersiz, çakışıyor veya metin boş')
        if len(text) > 2000:
            raise ValueError('Altyazı metni çok uzun')
        result.append(dict(start=a, end=b, text=text, **{k:cue[k] for k in ('style','words','layout') if k in cue}))
        end = b
    return result


def stamp(t, ass=False):
    scale = 100 if ass else 1000
    ticks = round(t * scale)
    seconds, fraction = divmod(ticks, scale)
    minutes, seconds = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    return f'{hours}:{minutes:02}:{seconds:02}.{fraction:02}' if ass else f'{hours:02}:{minutes:02}:{seconds:02},{fraction:03}'


def srt(cues):
    return '\n\n'.join(f'{i+1}\n{stamp(c["start"])} --> {stamp(c["end"])}\n{c["text"]}' for i,c in enumerate(cues)) + '\n'


def ass_text(text):
    # Prevent libass override tags and backslash escape injection.
    return text.replace('\\', '＼').replace('{', '｛').replace('}', '｝').replace('\r', '').replace('\n', r'\N')


def ass(cues, raw=None):
    s = settings(raw)
    rgb = s['color'][1:]
    color = '&H00' + rgb[4:6] + rgb[2:4] + rgb[0:2]
    alpha = round((1-s['backgroundOpacity'])*255)
    # Two synchronized layers: translucent box and outlined foreground.
    header = f'''[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Box,Arial,{s['fontSize']},&HFF000000,&HFF000000,&H{alpha:02X}000000,&H{alpha:02X}000000,-1,0,0,0,100,100,0,0,3,8,0,2,70,70,{s['marginBottom']},1
Style: Text,Arial,{s['fontSize']},{color},{color},&H00000000,&HFF000000,-1,0,0,0,100,100,0,0,1,2,0,2,70,70,{s['marginBottom']},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
'''
    for c in cues:
        for layer, style in [(0, 'Box'), (1, 'Text')]:
            header += f'Dialogue: {layer},{stamp(c["start"], True)},{stamp(c["end"], True)},{style},,0,0,0,,{ass_text(c["text"])}\n'
    return header
