import sys,json,time,types,subprocess
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from engine import media
from engine.subtitle_styles import DEFAULT
p=json.loads(Path('projects/project.json').read_text(encoding='utf8'))
source=p['media']['path'];settings={**p['settings'],'subtitleStyle':{**DEFAULT,**p['document'].get('defaultStyle',{}),'animation':'none'}}
cues=[{**c,'style':{**(c.get('style') or {}),'animation':'none'}} for c in p['document']['cues']]
rows=[]
for label in ['old','current']:
 module=media
 if label=='old':
  module=types.ModuleType('old');module.__file__=media.__file__;exec(subprocess.check_output(['git','show','59f5962:engine/media.py']).decode('utf8'),module.__dict__)
 events=[]
 class Emit:
  def stage(self,*args,**kwargs):events.append(kwargs)
 start=time.perf_counter();module.export(source,Path('test-output/export-performance')/('actual-'+label+'.mp4'),cues,settings,'mp4',Emit(),[])
 rows.append(dict(label=label,seconds=time.perf_counter()-start,progress=[e for e in events if 'processedSeconds' in e][-1]));print(rows[-1],flush=True)
Path('test-output/export-performance/actual.json').write_text(json.dumps(rows,indent=2),encoding='utf8')
