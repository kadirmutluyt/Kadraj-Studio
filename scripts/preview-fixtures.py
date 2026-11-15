"""Local FFmpeg references + old preview timing, no model/network dependency."""
import hashlib
import json
from pathlib import Path
import random
import subprocess
import sys
import time

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT))
from engine.media import video_filters, effects_preview

OUT=ROOT/'test-output/gpu-preview'
OUT.mkdir(parents=True,exist_ok=True)
source=OUT/'source.mp4'
subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','color=gray:s=270x480:r=30:d=4,drawbox=x=0:y=0:w=60:h=70:color=red:t=fill,drawbox=x=200:y=400:w=70:h=80:color=blue:t=fill','-c:v','libx264','-pix_fmt','yuv420p',str(source)],check=True)
landscape=OUT/'landscape.mp4'
subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','testsrc2=s=480x270:r=30:d=3','-c:v','libx264','-pix_fmt','yuv420p',str(landscape)],check=True)
v=dict(id='vignette-fixture',type='vignette',enabled=True,order=0,parameters=dict(intensity=.7,radius=.45,softness=.5))
d=dict(id='dust-fixture',type='floating_dust',enabled=True,order=1,parameters=dict(density=120,speed=3,size=15,opacity=.8))
cases=[]
for name,stack,t,fit in [('vignette',[v],1,'pad'),('dust',[d],1,'pad'),('stack',[v,d],1,'pad'),('reversed',[dict(d,order=0),dict(v,order=1)],1,'pad'),('seek',[v,d],2.5,'pad'),('landscape-pad',[v,d],1,'pad'),('landscape-crop',[v,d],1,'crop')]:
    clip=landscape if name.startswith('landscape') else source
    graph=f'setpts=PTS+{t}/TB,'+video_filters(fit,stack,OUT,4,720,1280)+',scale=270:480'
    subprocess.run(['ffmpeg','-v','error','-y','-ss',str(t),'-i',str(clip),'-vf',graph,'-frames:v','1','-pix_fmt','rgba','-f','rawvideo',str(OUT/(name+'.rgba'))],cwd=OUT,check=True)
    cases.append(dict(name=name,effects=stack,time=t,source=clip.name,fit=fit))
rng=random.Random(int.from_bytes(hashlib.sha256(d['id'].encode()).digest()[:8]))
particles=[dict(x=rng.uniform(0,1080),drift=rng.uniform(-120,120),velocity=rng.uniform(.7,1.3),phase=rng.random(),size=rng.uniform(.6,1.4),opacity=rng.uniform(.5,1)) for _ in range(120)]
if '--skip-baseline' in sys.argv:
    baseline=json.loads((OUT/'fixtures.json').read_text())['baseline']
else:
    start=time.perf_counter()
    preview=effects_preview(source,OUT/'old-preview',{},[v,d],lambda *a:None)
    baseline=dict(sourceSeconds=4,oldFullPreviewMilliseconds=round((time.perf_counter()-start)*1000,2),fileBytes=Path(preview['preview']).stat().st_size)
(OUT/'fixtures.json').write_text(json.dumps(dict(cases=cases,particles=particles,baseline=baseline)),encoding='utf-8')
print(json.dumps(baseline))
