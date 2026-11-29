"""Generate actual MP4 frames for the Canvas comparison suite, no model/network."""
import copy
import json
from pathlib import Path
import subprocess
import sys
import time
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from engine.sequence_export import export_sequence
from engine.media import executable, FLAGS

root=Path('test-output').resolve();out=root/'layer-export';out.mkdir(exist_ok=True)
def run(args):
    subprocess.run([executable('ffmpeg'),'-v','error','-y',*args],check=True,capture_output=True,creationflags=FLAGS)
run(['-i',str(root/'layer-preview/alpha.png'),'-lossless','1',str(out/'alpha.webp')])
assets=[dict(id=n,kind='video',path=str(root/f'playback/{n}.mp4'),duration=2) for n in ('red','blue')]
assets.extend([dict(id='png',kind='image',path=str(root/'layer-preview/alpha.png'),duration=5),dict(id='music',kind='audio',path=str(root/'playback/tone.wav'),duration=3)])
def clip(id,track,transform=None):
    c=dict(id=id,assetId=id,trackId=track,timelineStart=0,sourceStart=0,sourceEnd=2,duration=2,volume=.2)
    if transform:c['transform']=transform
    return c
base=dict(version=1,assets=assets,tracks=[dict(id=n,kind='video',name=n) for n in ('top','middle','bottom')]+[dict(id='audio',kind='audio',name='Audio'),dict(id='sub',kind='subtitle',name='Sub')],clips=[clip('red','bottom'),clip('blue','middle',dict(x=0,y=0,scale=.5,opacity=1)),clip('png','top',dict(x=0,y=0,scale=.5,opacity=1)),clip('music','audio')])
cases=[]
for name in ['base','shift','half','reverse','webp','expired','trim-split','crop','effects','fade']:
    s=copy.deepcopy(base);fit='crop' if name=='crop' else 'pad'
    if name=='shift':s['clips'][2]['transform']=dict(x=216,y=192,scale=.25,opacity=1)
    if name=='half':s['clips'][2]['transform']['opacity']=.5
    if name=='reverse':s['tracks'][0],s['tracks'][2]=s['tracks'][2],s['tracks'][0]
    if name=='webp':s['assets'][2]['path']=str(out/'alpha.webp')
    if name=='expired':s['clips'][2]['duration']=s['clips'][2]['sourceEnd']=.4
    if name=='trim-split':
        c=s['clips'][1];c.update(sourceStart=.2,sourceEnd=.7,duration=.5)
        right={**c,'id':'blue-right','sourceStart':.7,'sourceEnd':1.7,'duration':1,'timelineStart':.5};s['clips'].append(right)
    from tests.test_effects import effect
    effects=[effect('vignette'),effect('floating_dust',1)] if name=='effects' else []
    cues=[dict(start=.5,end=1.5,text='Muçi gol!',words=[dict(text='Muçi',start=.5,end=1,estimated=True),dict(text='gol!',start=1,end=1.5)])] if name=='fade' else []
    style=dict(animation='fade',animationDuration=.5) if cues else None
    raw=dict(fit=fit)
    if style:raw['subtitleStyle']=style
    start=time.perf_counter();export_sequence(s,out/(name+'.mp4'),cues,raw,lambda *a:None,effects)
    elapsed=time.perf_counter()-start
    run(['-ss','0.8','-i',str(out/(name+'.mp4')),'-frames:v','1','-vf','scale=270:480',str(out/(name+'.png'))])
    browser=copy.deepcopy(s)
    for a in browser['assets']:a['path']='/'+Path(a['path']).relative_to(Path.cwd()).as_posix()
    cases.append(dict(name=name,sequence=browser,fit=fit,time=.8,frame='/test-output/layer-export/'+name+'.png',renderSeconds=elapsed,effects=effects,cues=cues,style=style or {}))
(out/'cases.json').write_text(json.dumps(cases),encoding='utf-8')
print(json.dumps({c['name']:c['renderSeconds'] for c in cases}))

# Confirm both video soundtracks and separate music survive the layered render.
import numpy as np
samples=subprocess.check_output([executable('ffmpeg'),'-v','error','-ss','0.2','-t','0.6','-i',str(out/'base.mp4'),'-vn','-ac','1','-ar','48000','-f','f32le','pipe:1'],creationflags=FLAGS)
audio=np.frombuffer(samples,dtype=np.float32);spectrum=abs(np.fft.rfft(audio));frequencies=np.fft.rfftfreq(len(audio),1/48000)
for hz in (220,330,440):
    if spectrum[abs(frequencies-hz).argmin()]<5:raise AssertionError('Missing mixed audio frequency '+str(hz))
