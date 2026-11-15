import subprocess,tempfile,unittest
from pathlib import Path
from engine.effects import filters
from engine.media import video_filters,export,probe
from engine.subtitle_styles import advanced_ass

class ExportPerformanceTests(unittest.TestCase):
 def test_static_mask_matches_original_geq_and_disabled_is_empty(self):
  p=dict(intensity=.55,radius=.45,softness=.5)
  e=dict(id='test',type='vignette',order=0,enabled=True,parameters=p)
  root=Path('test-output');root.mkdir(exist_ok=True)
  with tempfile.TemporaryDirectory(dir=root) as d:
   work=Path(d).resolve()
   u=f"clip((sqrt(pow((X-W/2)/(W/2),2)+pow((Y-H/2)/(H/2),2))-{p['radius']})/{p['softness']},0,1)"
   gain=f"(1-{p['intensity']}*pow({u},2)*(3-2*{u}))"
   old='geq='+':'.join(f"{c}='{c}(X,Y)*{gain}'" for c in ('r','g','b'))
   new=','.join(filters([e],work,1,108,192))
   def pixels(graph):return subprocess.check_output(['ffmpeg','-v','error','-filter_threads','2','-f','lavfi','-i','testsrc2=s=108x192:r=3:d=1','-vf',graph,'-pix_fmt','rgb24','-f','rawvideo','-'],cwd=work)
   a,b=pixels(old),pixels(new)
   self.assertEqual(len(a),len(b));self.assertLess(sum(abs(x-y) for x,y in zip(a,b))/len(a),1)
   self.assertEqual(filters([dict(e,enabled=False)],work,1),[])
   self.assertEqual(filters([dict(e,parameters=dict(p,intensity=0))],work,1),[])
 def test_invisible_layers_and_animation_off(self):
  cue=dict(start=0,end=1,text='İlkay Gündoğan')
  text=advanced_ass([cue],dict(animation='none'))
  for tag in ['\\move','\\t(','\\fad']:self.assertNotIn(tag,text)
  text=advanced_ass([cue],dict(textOpacity=0,shadowOpacity=0,backgroundOpacity=0))
  self.assertNotIn('Dialogue:',text)
 def test_no_subtitle_export_and_real_speed_progress(self):
  root=Path('test-output');root.mkdir(exist_ok=True)
  with tempfile.TemporaryDirectory(dir=root) as d:
   work=Path(d).resolve();source=work/'source.mp4'
   subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','color=s=108x192:r=10:d=.5'.replace('d=.5','d=0.5'),'-c:v','libx264',str(source)],check=True)
   events=[]
   class Emit:
    def stage(self,*args,**kwargs):events.append(kwargs)
   self.assertTrue(export(source,work/'out.mp4',[],{},'mp4',Emit())['verified'])
   measured=[e for e in events if e.get('speed') is not None]
   self.assertTrue(measured);self.assertGreater(measured[-1]['speed'],0);self.assertEqual(measured[-1]['frame'],5)
