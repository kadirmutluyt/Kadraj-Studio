import sys,json,time,subprocess,types
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from engine import media
from engine.subtitle_styles import DEFAULT
root=Path('test-output/export-performance').resolve();root.mkdir(parents=True,exist_ok=True)
source=root/'source.mp4'
if not source.exists():subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','testsrc2=s=540x960:r=30:d=3','-c:v','libx264','-preset','fast',str(source)],check=True)
label=sys.argv[1];module=media
if label in ('old','before'):
 import engine.effects as effects_module
 legacy=types.ModuleType('legacy_effects');exec(subprocess.check_output(['git','show','fc5f9ef:engine/effects.py']).decode('utf8'),legacy.__dict__)
 effects_module.filters=lambda stack,work,duration,*size:legacy.filters(stack,work,duration)
if label in ('old','before'):
 module=types.ModuleType('old_media');module.__file__=media.__file__;exec(subprocess.check_output(['git','show',('59f5962' if label=='old' else 'fc5f9ef')+':engine/media.py']).decode(),module.__dict__)
real=media.subprocess.Popen
records=[]
progress=[]
def capture(args,**kw):
 records.append(args)
 process=real(args,**kw)
 if args[0]=='ffmpeg' and process.stdout is not None:
  stream=process.stdout
  class Stream:
   def __iter__(self):
    for line in stream:
     progress.append(line.strip());yield line
   def close(self):stream.close()
  process.stdout=Stream()
 return process
media.subprocess.Popen=capture
cues=[dict(start=0,end=3,text='Arda Güler gol!')]
effects=[dict(id='bench',type='vignette',enabled=True,order=0,parameters=dict(intensity=.55,radius=.45,softness=.5))]
results=[]
for scenario in ['bare','plain','effects']:
 events=[]
 class Emit:
  def stage(self,*args,**kwargs):events.append(kwargs)
 start=time.perf_counter();records.clear();progress.clear()
 if scenario=='bare':
  module.ffmpeg(['-i',str(source),'-vf',module.video_filters('pad',[],root,3),'-c:v','libx264','-threads:v','2','-preset','fast','-crf','20','-pix_fmt','yuv420p',str(root/(label+'-bare.mp4'))],3,Emit(),cwd=root)
 else:module.export(source,root/(label+'-'+scenario+'.mp4'),cues,dict(subtitleStyle=DEFAULT),'mp4',Emit(),effects if scenario=='effects' else [])
 result=dict(scenario=scenario,seconds=time.perf_counter()-start,commands=records.copy(),metrics=events[-1] if events else {},ffmpegProgress=progress.copy())
 results.append(result);print(label,scenario,round(result['seconds'],3),flush=True)
(root/(label+'.json')).write_text(json.dumps(results,indent=2),encoding='utf8')
