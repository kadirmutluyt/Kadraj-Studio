import copy, json, subprocess, tempfile, time, unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from engine.sequence_export import export_sequence, plan
from engine.media import executable, FLAGS, probe

class SequenceExportTests(unittest.TestCase):
 def test_real_cut_gap_audio_and_trim(self):
  root=Path('test-output');root.mkdir(exist_ok=True)
  with tempfile.TemporaryDirectory(dir=root) as folder:
   p=Path(folder).resolve()
   def run(args):
    return subprocess.run([executable('ffmpeg'),'-v','error','-y',*args],check=True,capture_output=True,creationflags=FLAGS).stdout
   for name,color,size,fps in [('red','red','160x90',24),('blue','blue','90x160',25)]:
    run(['-f','lavfi','-i',f'color={color}:s={size}:r={fps}:d=1','-f','lavfi','-i','sine=frequency=440:duration=1','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',str(p/(name+'.mp4'))])
   run(['-f','lavfi','-i','sine=frequency=880:duration=1',str(p/'music.wav')])
   assets=[dict(id=n,path=str(p/(n+ext)),kind=k,duration=1) for n,ext,k in [('red','.mp4','video'),('blue','.mp4','video'),('music','.wav','audio')]]
   def clip(id,asset,start,source,end,volume=1):return dict(id=id,assetId=asset,trackId='a' if asset=='music' else 'v',timelineStart=start,sourceStart=source,sourceEnd=end,duration=end-source,volume=volume)
   s=dict(version=1,assets=assets,tracks=[dict(id='v',kind='video'),dict(id='a',kind='audio')],clips=[clip('r1','red',0,.2,.4,.5),clip('r2','red',.2,.4,.6,.5),clip('b','blue',.7,.1,.6,0),clip('m','music',.1,.2,.5,.25)])
   begin=time.monotonic();out=p/'out.mp4'
   with patch('engine.sequence_export.layered_graph',side_effect=AssertionError('Ordinary cuts must retain concat fast path')):
    export_sequence(s,out,[],{},lambda *a,**k:None)
   print('sequence real render seconds',round(time.monotonic()-begin,3))
   self.assertAlmostEqual(probe(out)['duration'],1.2,delta=.08)
   for t,channel in [(.1,0),(.3,0),(.55,None),(.9,2)]:
    frame=run(['-ss',str(t),'-i',str(out),'-vf','crop=2:2:540:960','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','pipe:1'])
    pixel=np.frombuffer(frame,dtype=np.uint8).reshape(-1,3).mean(axis=0)
    if channel is None:self.assertLess(pixel.max(),10)
    else:self.assertGreater(pixel[channel],150)
   audio=np.frombuffer(run(['-i',str(out),'-vn','-ac','1','-ar','48000','-f','f32le','pipe:1']),dtype=np.float32)
   rms=lambda a,b:float(np.sqrt(np.mean(audio[int(a*48000):int(b*48000)]**2)))
   self.assertGreater(rms(.15,.3),.01);self.assertLess(rms(.5,.65),.001);self.assertLess(rms(.8,1.1),.001)
   spectrum=abs(np.fft.rfft(audio[7200:14400]));freq=np.fft.rfftfreq(7200,1/48000)
   for hz in (440,880):self.assertGreater(spectrum[abs(freq-hz).argmin()],5)
   bad=copy.deepcopy(s);bad['clips'][2]['timelineStart']=.3
   with self.assertRaises(ValueError):plan(bad)
   bad=copy.deepcopy(s);bad['assets'][0]['path']=str(p/'missing.mp4')
   # Export through the same JSON-lines worker used by Tauri.
   import sys
   from engine.progress import Reporter
   from tests.test_effects import effect
   events=[]
   cue=dict(start=.7,end=1.1,text='Muçi gol!',words=[dict(text='Muçi',start=.7,end=.9,estimated=True),dict(text='gol!',start=.9,end=1.1)])
   export_sequence(s,out,[cue],{'subtitleStyle':{'animation':'fade','animationDuration':.15}},Reporter(lambda kind,**data:events.append(data)),[effect('vignette'),effect('floating_dust',1)])
   self.assertTrue(any(e.get('stage')=='rendering' and e.get('processedSeconds',0)>0 for e in events))
   frame=run(['-ss','0.95','-i',str(out),'-vf','scale=270:480','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','pipe:1'])
   pixels=np.frombuffer(frame,dtype=np.uint8).reshape(-1,3)
   self.assertGreater(np.sum((pixels[:,0]>150)&(pixels[:,1]>120)&(pixels[:,2]<100)),5)
   request=dict(action='export',sequence=s,output=str(out),cues=[],settings={},kind='mp4',taskId='regression',cancelPath=str(p/'cancel'))
   previous=out.read_bytes()
   worker=subprocess.Popen([sys.executable,'engine/worker.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',creationflags=FLAGS)
   worker.stdin.write(json.dumps(request)+'\n');worker.stdin.close()
   messages=[]
   for line in worker.stdout:
    event=json.loads(line);messages.append(event)
    if event.get('stage')=='rendering':(p/'cancel').touch()
   worker.wait(timeout=30);worker.stdout.close();worker.stderr.close()
   self.assertEqual(messages[-1]['error']['code'],'cancelled')
   self.assertFalse(list(p.glob('kadraj-sequence-*')))
   self.assertEqual(previous,out.read_bytes())
   (p/'cancel').unlink()
   completed=subprocess.run([sys.executable,'engine/worker.py'],input=json.dumps(request)+'\n',capture_output=True,text=True,encoding='utf-8',creationflags=FLAGS,timeout=60)
   self.assertEqual(completed.returncode,0,completed.stderr)
   self.assertTrue(json.loads(completed.stdout.splitlines()[-1])['data']['verified'])
   # Guard before probing/rendering: unsupported composition cannot touch old output.
   for mutate in ('scale','opacity','overlap'):
    unsupported=copy.deepcopy(s)
    if mutate=='scale':unsupported['clips'][0]['transform']=dict(x=0,y=0,scale=11,opacity=1)
    elif mutate=='opacity':unsupported['clips'][0]['transform']=dict(x=0,y=0,scale=1,opacity=2)
    else:unsupported['clips'][2]['timelineStart']=0
    saved=out.read_bytes()
    with self.assertRaises(ValueError):export_sequence(unsupported,out,[],{},lambda *a:None)
    self.assertEqual(saved,out.read_bytes())
   unchanged=copy.deepcopy(s);unchanged['clips'][0]['transform']=dict(x=0,y=0,scale=1,opacity=1)
   export_sequence(unchanged,out,[],{},lambda *a:None)
   previous=out.read_bytes()
   with self.assertRaises(FileNotFoundError):export_sequence(bad,out,[],{},lambda *a:None)
   self.assertEqual(previous,out.read_bytes())
