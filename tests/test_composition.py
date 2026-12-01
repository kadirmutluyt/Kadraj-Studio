import copy,json,subprocess,sys,tempfile,unittest,importlib.util
from pathlib import Path
from engine.composition import geometry, transform
from engine.sequence_export import plan,export_sequence
from engine.media import FLAGS,executable

class CompositionTests(unittest.TestCase):
 def test_contract_and_limits(self):
  self.assertEqual(geometry(100,100,'pad',dict(x=216,y=192,scale=.25,opacity=1)),(270,270,621,1017))
  for t in [dict(x=0,y=0,scale=0,opacity=1),dict(x=0,y=0,scale=1,opacity=2),dict(x=0,y=0,scale=1,opacity=1,rotation=10)]:
   with self.assertRaises(ValueError):transform(dict(transform=t))
  with self.assertRaises(ValueError):geometry(1080,1920,'pad',dict(x=0,y=0,scale=10,opacity=1))
  s=dict(version=1,assets=[dict(id='v',path='v.mp4',kind='video',duration=2)],tracks=[dict(id=str(i),kind='video') for i in range(3)],clips=[dict(id=str(i),assetId='v',trackId=str(i),timelineStart=0,sourceStart=0,sourceEnd=2,duration=2,volume=1) for i in range(3)])
  with self.assertRaisesRegex(ValueError,'2 video'):plan(s)
  s['assets'][0]['kind']='image';s['tracks']+=[dict(id=str(i),kind='video') for i in range(3,5)];s['clips']+=[dict(s['clips'][0],id=str(i),trackId=str(i)) for i in range(3,5)]
  with self.assertRaisesRegex(ValueError,'4 görsel'):plan(s)

 def test_delayed_image_visibility_and_cancel_preserves_output(self):
  root=Path('test-output');root.mkdir(exist_ok=True)
  with tempfile.TemporaryDirectory(dir=root) as folder:
   p=Path(folder).resolve();spec=importlib.util.spec_from_file_location('fixture','scripts/make-layer-fixture.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);(p/'alpha.png').write_bytes(m.png())
   subprocess.run([executable('ffmpeg'),'-v','error','-y','-f','lavfi','-i','color=red:s=108x192:r=24:d=2','-c:v','libx264',str(p/'source.mp4')],check=True,capture_output=True,creationflags=FLAGS)
   s=dict(version=1,assets=[dict(id='v',path=str(p/'source.mp4'),kind='video',duration=2),dict(id='i',path=str(p/'alpha.png'),kind='image',duration=5)],tracks=[dict(id='top',kind='video'),dict(id='bottom',kind='video')],clips=[dict(id='v',assetId='v',trackId='bottom',timelineStart=0,sourceStart=.2,sourceEnd=1.2,duration=1,volume=1),dict(id='i',assetId='i',trackId='top',timelineStart=.2,sourceStart=0,sourceEnd=.4,duration=.4,volume=1,transform=dict(x=0,y=0,scale=.5,opacity=1))])
   out=p/'out.mp4';export_sequence(s,out,[],{},lambda *a:None)
   # Identity opacity removal must preserve every decoded pixel, including PNG edges.
   from unittest.mock import patch
   from engine.composition import layered_graph
   def old_graph(*args,**kwargs):
    return [g.replace(',settb=AVTB',',colorchannelmixer=aa=1,settb=AVTB') if '[layer' in g else g for g in layered_graph(*args,**kwargs)]
   reference=p/'reference.mp4'
   with patch('engine.sequence_export.layered_graph',side_effect=old_graph):export_sequence(s,reference,[],{},lambda *a:None)
   def pixels(path):return subprocess.check_output([executable('ffmpeg'),'-v','error','-i',str(path),'-map','0:v','-f','framemd5','-'],creationflags=FLAGS)
   self.assertEqual(pixels(out),pixels(reference))
   for t,yellow in [(0.1,False),(.4,True),(.8,False)]:
    pixel=subprocess.check_output([executable('ffmpeg'),'-v','error','-ss',str(t),'-i',str(out),'-vf','crop=2:2:540:960','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],creationflags=FLAGS)
    self.assertEqual(pixel[1]>150,yellow)
   previous=out.read_bytes();request=dict(action='export',sequence=s,output=str(out),kind='mp4',cues=[],settings={},taskId='cancel-layer',cancelPath=str(p/'cancel'))
   worker=subprocess.Popen([sys.executable,'engine/worker.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',creationflags=FLAGS)
   worker.stdin.write(json.dumps(request)+'\n');worker.stdin.close();events=[]
   for line in worker.stdout:
    event=json.loads(line);events.append(event)
    if event.get('stage')=='rendering':(p/'cancel').touch()
   worker.wait(timeout=30);worker.stdout.close();worker.stderr.close()
   self.assertEqual(events[-1]['error']['code'],'cancelled');self.assertEqual(previous,out.read_bytes());self.assertFalse(list(p.glob('kadraj-sequence-*')))
   bad=copy.deepcopy(s);bad['clips'][1]['transform']['opacity']=2
   with self.assertRaises(ValueError):export_sequence(bad,out,[],{},lambda *a:None)
   self.assertEqual(previous,out.read_bytes())
