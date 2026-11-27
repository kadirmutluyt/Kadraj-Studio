import copy, json, subprocess, tempfile, time, unittest
from pathlib import Path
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
   begin=time.monotonic();out=p/'out.mp4';export_sequence(s,out,[],{},lambda *a,**k:None)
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
   previous=out.read_bytes()
   with self.assertRaises(FileNotFoundError):export_sequence(bad,out,[],{},lambda *a:None)
   self.assertEqual(previous,out.read_bytes())
