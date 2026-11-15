"""Test the exact browser-measured layout payload used by the real export UI."""
import json
from pathlib import Path
import subprocess
import sys
ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT))
from engine.media import export
folder=ROOT/'test-output/subtitle-render'
sys.stdin.reconfigure(encoding='utf-8')
data=json.loads(sys.stdin.read());rendered=set()
(folder/'browser-layouts.json').write_text(json.dumps(data,ensure_ascii=False),encoding='utf8')
for case in data:
    name=case['name']
    if not name or any(c not in 'abcdefghijklmnopqrstuvwxyz0123456789-.' for c in name):raise ValueError('Invalid fixture name')
    key=name.split('-')[0];target=folder/f'browser-{key}.mp4'
    if key not in rendered:
        export(folder/'source.mp4',target,[case['cue']],{'subtitleStyle':case['style']},'mp4',lambda *args:None)
        rendered.add(key)
    pixels=subprocess.check_output(['ffmpeg','-v','error','-ss',str(case['time']),'-i',str(target),'-frames:v','1','-vf','scale=270:480','-pix_fmt','rgba','-f','rawvideo','-'])
    (folder/(name+'.rgba')).write_bytes(pixels)
