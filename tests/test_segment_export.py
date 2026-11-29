import json,subprocess,sys,time,unittest
from pathlib import Path
import numpy as np
from engine.media import executable,FLAGS,probe
from engine.segment_export import windows
from scripts.windows_metrics import sample

class SegmentExportTests(unittest.TestCase):
 def test_real_batches(self):
  root=Path('test-output/batches').resolve();root.mkdir(parents=True,exist_ok=True)
  def ff(args):return subprocess.check_output([executable('ffmpeg'),'-v','error','-y',*args],creationflags=FLAGS)
  ff(['-f','lavfi','-i','color=red:s=108x192:r=30:d=8','-f','lavfi','-i','sine=frequency=440:duration=8','-c:v','libx264','-c:a','aac','-shortest',str(root/'red.mp4')])
  rows=[]
  for count,dt in [(20,.1),(50,.1),(100,.1),(20,1),(20,6)]:
   s=dict(version=1,assets=[dict(id='v',kind='video',path=str(root/'red.mp4'),duration=8)],tracks=[dict(id='v',kind='video')],clips=[dict(id=str(i),assetId='v',trackId='v',timelineStart=round(i*dt,8),sourceStart=0,sourceEnd=dt,duration=dt,volume=.5) for i in range(count)])
   out=root/f'{count}-{dt}.mp4';events=root/'events.jsonl';req=dict(action='export',sequence=s,output=str(out),kind='mp4',settings={},effects=[],cues=[],taskId='batch')
   start=time.perf_counter();peak=0;cpu={}
   with events.open('w',encoding='utf-8') as log:
    p=subprocess.Popen([sys.executable,'engine/worker.py'],stdin=subprocess.PIPE,stdout=log,stderr=subprocess.PIPE,text=True,encoding='utf-8',creationflags=FLAGS)
    p.stdin.write(json.dumps(req)+'\n');p.stdin.close()
    while p.poll() is None:
     memory,times=sample(p.pid);peak=max(peak,memory);cpu.update(times);time.sleep(.05)
    error=p.stderr.read();p.stderr.close();self.assertEqual(p.returncode,0,error)
   elapsed=time.perf_counter()-start
   data=[json.loads(l) for l in events.read_text(encoding='utf-8').splitlines()];self.assertTrue(data[-1]['data']['verified'])
   progress=[e['progress'] for e in data if e.get('stage')=='rendering' and e.get('progress') is not None];self.assertEqual(progress,sorted(progress))
   self.assertAlmostEqual(probe(out)['duration'],count*dt,delta=.08)
   audio=np.frombuffer(ff(['-i',str(out),'-vn','-ac','1','-ar','48000','-f','f32le','pipe:1']),dtype=np.float32)
   for a,b,_ in windows(s,count*dt):
    t=min(b-.067,count*dt-.067);pixel=ff(['-ss',str(t),'-i',str(out),'-vf','crop=2:2:540:960','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);self.assertGreater(pixel[0],200)
    if a>0:
     rms=float(np.sqrt(np.mean(audio[int((a-.02)*48000):int((a+.02)*48000)]**2)));self.assertGreater(rms,.01)
   rows.append(dict(clips=count,duration=count*dt,seconds=elapsed,peakWorkingSetBytes=peak,sampledCpuSeconds=sum(cpu.values())))
   self.assertFalse(list(root.glob('kadraj-batches-*')))
  (root/'metrics.json').write_text(json.dumps(rows,indent=2));print(rows)

 def test_layered_continuity_and_cancel(self):
  from engine.sequence_export import export_sequence
  from engine.cancellation import configure,ExportCancelled
  from engine.progress import Reporter
  import copy
  root=Path('test-output/batch-continuity').resolve();root.mkdir(parents=True,exist_ok=True)
  import importlib.util
  spec=importlib.util.spec_from_file_location('fixture','scripts/make-layer-fixture.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);(root/'alpha.png').write_bytes(m.png())
  for color in ('red','blue'):
   subprocess.run([executable('ffmpeg'),'-v','error','-y','-f','lavfi','-i',f'color={color}:s=108x192:r=30:d=2','-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-c:a','aac','-shortest',str(root/(color+'.mp4'))],check=True,creationflags=FLAGS)
  assets=[dict(id=n,path=str(root/(n+'.mp4')),kind='video',duration=2) for n in ('red','blue')]+[dict(id='png',path=str(root/'alpha.png'),kind='image',duration=5)]
  clips=[dict(id=n,assetId=n,trackId=n,timelineStart=0,sourceStart=0,sourceEnd=2,duration=2,volume=.3) for n in ('red','blue','png')]
  for c in clips[1:]:c['transform']=dict(x=100,y=50,scale=.5,opacity=.7)
  s=dict(version=1,assets=assets,tracks=[dict(id=n,kind='video') for n in ('png','blue','red')],clips=clips)
  s['assets'].append(dict(id='music',path=str(root/'blue.mp4'),kind='audio',duration=2));s['tracks'].append(dict(id='audio',kind='audio'));s['clips'].append(dict(clips[0],id='music',assetId='music',trackId='audio',volume=.2))
  from tests.test_effects import effect
  effects=[effect('vignette'),effect('floating_dust',1)]
  cue=dict(start=.6,end=1.6,text='Muçi gol!',words=[dict(text='Muçi',start=.6,end=1.1),dict(text='gol!',start=1.1,end=1.6)])
  raw=dict(subtitleStyle=dict(animation='fade',animationDuration=.8))
  ref=root/'reference.mp4';export_sequence(s,ref,[cue],raw,lambda *a:None,effects)
  large=copy.deepcopy(s);original=large['clips'].pop(0)
  large['clips'] += [dict(original,id=f'r{i}',timelineStart=i/10,sourceStart=i/10,sourceEnd=(i+1)/10,duration=.1) for i in range(20)]
  out=root/'large.mp4';export_sequence(large,out,[cue],raw,lambda *a:None,effects)
  for t in (.9,1,1.1):
   frames=[]
   for path in (ref,out):frames.append(np.frombuffer(subprocess.check_output([executable('ffmpeg'),'-v','error','-ss',str(t),'-i',str(path),'-frames:v','1','-vf','scale=270:480','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],creationflags=FLAGS),dtype=np.uint8).astype(float))
   self.assertLess(np.mean(abs(frames[0]-frames[1])),5)
  old=out.read_bytes();cancel=root/'cancel';cancel.unlink(missing_ok=True);configure(cancel)
  try:
   def event(kind,**data):
    if data.get('stage')=='rendering' and data.get('progress',0)>.1:cancel.touch()
   with self.assertRaises(ExportCancelled):export_sequence(large,out,[cue],raw,Reporter(event),effects)
  finally:configure(None);cancel.unlink(missing_ok=True)
  self.assertEqual(out.read_bytes(),old);self.assertFalse(list(root.glob('kadraj-batches-*')))
  large['assets'][0]['path']=str(root/'missing.mp4')
  with self.assertRaises(FileNotFoundError):export_sequence(large,out,[cue],raw,lambda *a:None,effects)
  self.assertEqual(out.read_bytes(),old)
