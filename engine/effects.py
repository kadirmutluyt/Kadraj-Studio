"""Validated, ordered effect graph shared by preview and export. No user filter strings."""
import hashlib
import json
import math
import os
from pathlib import Path
import random
import tempfile

SCHEMA = {
    'vignette': {'intensity': (0, 1, .55), 'radius': (.1, 1, .45), 'softness': (.05, 1, .5)},
    'floating_dust': {'density': (0, 120, 35), 'speed': (.1, 5, 1), 'size': (1, 20, 5), 'opacity': (0, 1, .45)},
}


def validate_stack(raw):
    if not isinstance(raw, list) or len(raw) > 8:
        raise ValueError('En fazla 8 efekt eklenebilir.')
    result, ids = [], set()
    for item in raw:
        if not isinstance(item, dict) or item.get('type') not in SCHEMA:
            raise ValueError('Desteklenmeyen efekt türü.')
        id_ = item.get('id')
        if not isinstance(id_, str) or not 1 <= len(id_) <= 80 or id_ in ids:
            raise ValueError('Efekt kimlikleri benzersiz olmalı.')
        ids.add(id_)
        if type(item.get('enabled')) is not bool or type(item.get('order')) is not int or not 0 <= item['order'] < 8:
            raise ValueError('Geçersiz efekt sırası veya etkinlik değeri.')
        params = item.get('parameters')
        if not isinstance(params, dict) or set(params) != set(SCHEMA[item['type']]):
            raise ValueError('Efekt parametreleri eksik veya bilinmiyor.')
        for key, (low, high, _) in SCHEMA[item['type']].items():
            value = params[key]
            if type(value) not in (int, float) or not math.isfinite(value) or not low <= value <= high:
                raise ValueError(f'Geçersiz efekt parametresi: {key}')
        result.append(dict(id=id_, type=item['type'], enabled=item['enabled'], order=item['order'], parameters=dict(params)))
    if len({e['order'] for e in result}) != len(result):
        raise ValueError('Efekt sıraları benzersiz olmalı.')
    return [dict(e, order=i) for i, e in enumerate(sorted(result, key=lambda e: e['order']))]


def preset_file(path, stack=None):
    path = Path(path).resolve()
    if path.suffix.lower() != '.json':
        raise ValueError('JSON preset dosyası seçin.')
    if stack is None:
        if path.stat().st_size > 64_000:
            raise ValueError('Preset dosyası çok büyük.')
        data = json.loads(path.read_text(encoding='utf-8-sig'))
        if not isinstance(data, dict) or data.get('format') != 'kadraj-effect-stack' or data.get('version') != 1:
            raise ValueError('Desteklenmeyen effect preset sürümü.')
        return dict(effects=validate_stack(data.get('effects')))
    data = dict(format='kadraj-effect-stack', version=1, effects=validate_stack(stack))
    with tempfile.TemporaryDirectory(prefix='kadraj-effects-', dir=path.parent) as folder:
        staged = Path(folder)/'preset.json'
        staged.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
        os.replace(staged, path)
    return dict(saved=True)


def _stamp(t):
    cs = round(t*100)
    return f'{cs//360000}:{cs//6000%60:02}:{cs//100%60:02}.{cs%100:02}'


def dust_ass(effect, duration):
    p = effect['parameters']
    rng = random.Random(int.from_bytes(hashlib.sha256(effect['id'].encode()).digest()[:8]))
    lines = ['[Script Info]', 'ScriptType: v4.00+', 'PlayResX: 1080', 'PlayResY: 1920',
             'ScaledBorderAndShadow: yes', '[V4+ Styles]',
             'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
             'Style: Dust,Arial,20,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1',
             '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text']
    for _ in range(round(p['density'])):
        x = rng.uniform(0,1080)
        drift = rng.uniform(-120,120)
        life = 2000/(30*p['speed']*rng.uniform(.7,1.3))
        start = -rng.uniform(0,life)
        r = p['size']*rng.uniform(.6,1.4)/2
        alpha = round(255*(1-p['opacity']*rng.uniform(.5,1)))
        # Four cubic Bezier arcs form a soft circular particle, in output pixels.
        k = .552285*r
        shape = f'm {r:.2f} 0 b {r+k:.2f} 0 {2*r:.2f} {r-k:.2f} {2*r:.2f} {r:.2f} {2*r:.2f} {r+k:.2f} {r+k:.2f} {2*r:.2f} {r:.2f} {2*r:.2f} {r-k:.2f} {2*r:.2f} 0 {r+k:.2f} 0 {r:.2f} 0 {r-k:.2f} {r-k:.2f} 0 {r:.2f} 0'
        while start < duration:
            a, b = max(0,start), min(duration,start+life)
            f, g = (a-start)/life, (b-start)/life
            tags = f'\\an7\\bord0\\shad0\\blur0.8\\1c&HFFFFFF&\\alpha&H{alpha:02X}&\\move({x+drift*f:.2f},{1960-2000*f:.2f},{x+drift*g:.2f},{1960-2000*g:.2f})\\p1'
            lines.append(f'Dialogue: 0,{_stamp(a)},{_stamp(b)},Dust,,0,0,0,,{{{tags}}}{shape}')
            start += life
    return '\n'.join(lines)+'\n'


def vignette_mask(path, p, width, height):
    # A static gain field, calculated once, not per channel per video frame.
    xs = [((x-width/2)/(width/2))**2 for x in range(width)]
    with Path(path).open('wb') as out:
        out.write(f'P5\n{width} {height}\n255\n'.encode())
        for y in range(height):
            yy = ((y-height/2)/(height/2))**2
            row = bytearray(width)
            for x, xx in enumerate(xs):
                u = min(1., max(0., (math.sqrt(xx+yy)-p['radius'])/p['softness']))
                row[x] = round(255*(1-p['intensity']*u*u*(3-2*u)))
            out.write(row)


def filters(stack, work, duration, width=1080, height=1920):
    result = []
    for index, effect in enumerate(validate_stack(stack)):
        if not effect['enabled']:
            continue
        p = effect['parameters']
        if effect['type'] == 'vignette' and p['intensity']:
            filename = f'vignette-{index}.pgm'
            vignette_mask(Path(work)/filename, p, width, height)
            # Keep RGB multiplication semantics; gray->RGB conversion must not
            # apply limited-range YUV expansion to the gain mask.
            result.append(f'format=gbrp,null[v{index}];movie={filename},format=gbrp[m{index}];[v{index}][m{index}]blend=all_mode=multiply:repeatlast=1')
        elif effect['type'] == 'floating_dust' and p['density'] and p['opacity']:
            filename = f'dust-{index}.ass'
            (Path(work)/filename).write_text(dust_ass(effect,duration),encoding='utf-8')
            result.append(f'ass={filename}')
    return result
