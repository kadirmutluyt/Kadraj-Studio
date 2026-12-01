"""1080x1920 composition contract shared with editor/layers.ts.

Transforms translate the fitted source center in output pixels, then scale about
that center. Tracks are front-to-back; compositing traverses them in reverse.
"""
import math

IDENTITY = dict(x=0, y=0, scale=1, opacity=1)


def transform(clip):
    value = clip.get('transform') or IDENTITY
    if (not isinstance(value, dict) or set(value) != set(IDENTITY)
            or not all(type(v) in (int, float) and math.isfinite(v) for v in value.values())
            or abs(value['x']) > 10800 or abs(value['y']) > 19200
            or not .01 <= value['scale'] <= 10 or not 0 <= value['opacity'] <= 1):
        raise ValueError('Geçersiz katman dönüşümü')
    return value


def geometry(width, height, fit, t):
    ratio = (max if fit == 'crop' else min)(1080/width, 1920/height)*t['scale']
    w, h = max(1, round(width*ratio)), max(1, round(height*ratio))
    if w*h > 32000000:
        raise ValueError('Ölçeklenmiş katman 32 megapiksel render sınırını aşıyor; ölçeği azaltın')
    return w, h, (1080-w)/2+t['x'], (1920-h)/2+t['y']


def layered_graph(sequence, clips, assets, info, fit, duration):
    graph = [f'color=c=black:s=1080x1920:r=30:d={duration},format=rgba[base0]']
    count = 0
    for track in reversed(sequence['tracks']):
        for i, c in enumerate(clips):
            a = assets[c['assetId']]
            if c['trackId'] != track['id'] or a['kind'] == 'audio':
                continue
            stream = next(s for s in info[a['id']]['streams'] if s['codec_type'] == 'video')
            # Canvas uses display dimensions; reject untested anamorphic/rotation cases.
            if stream.get('sample_aspect_ratio', '1:1') not in ('1:1', '0:1', 'N/A') or any(s.get('rotation', 0) for s in stream.get('side_data_list', [])):
                raise ValueError('Katmanlı export için kare piksel ve döndürme metadatası olmayan medya gerekir')
            t = transform(c)
            w,h,x,y = geometry(stream['width'], stream['height'], fit, t)
            start,end = c['timelineStart'],c['timelineStart']+c['duration']
            # Identity alpha mixing needlessly scans every full-resolution frame.
            opacity = '' if t['opacity'] == 1 else f',colorchannelmixer=aa={t["opacity"]}'
            graph.append(f'[{i}:v:0]setpts=PTS-STARTPTS,format=rgba,scale={w}:{h},setsar=1,fps=30,tpad=stop_mode=clone:stop_duration={c["duration"]},trim=duration={c["duration"]}{opacity},settb=AVTB,setpts=PTS+{start}/TB[layer{i}]')
            graph.append(f"[base{count}][layer{i}]overlay=x={x}:y={y}:format=rgb:alpha=straight:eof_action=pass:repeatlast=0:enable='gte(t,{start})*lt(t,{end})'[base{count+1}]")
            count += 1
    graph.append(f'[base{count}]format=yuv420p[cut]')
    return graph
