"""Opt-in local profiling; never launched by editor interactions."""
import argparse,json,subprocess,sys,time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from scripts.windows_metrics import sample
from engine.media import executable,FLAGS,probe
from engine.effects import filters
from tests.test_effects import effect
p=argparse.ArgumentParser();p.add_argument('--source',required=True);args=p.parse_args();source=str(Path(args.source).resolve(strict=True))
root=Path('test-output/editor-profile').resolve();root.mkdir(parents=True,exist_ok=True);rows=[]
def measure(label,command,request=None):
 start=time.perf_counter();peak=0;cpu={}
 with (root/(label+'.log')).open('w',encoding='utf-8') as log:
  child=subprocess.Popen(command,stdin=subprocess.PIPE if request else subprocess.DEVNULL,stdout=log,stderr=log,text=True,encoding='utf-8',creationflags=FLAGS,cwd=Path.cwd())
  if request:child.stdin.write(json.dumps(request)+'\n');child.stdin.close()
  while child.poll() is None:
   memory,times=sample(child.pid);peak=max(peak,memory);cpu.update(times);time.sleep(.1)
  if child.returncode:raise RuntimeError(label+' failed; inspect local log')
 row=dict(case=label,seconds=time.perf_counter()-start,peakWorkingSetBytes=peak,sampledCpuSeconds=sum(cpu.values()));rows.append(row);(root/'metrics.json').write_text(json.dumps(rows,indent=2));print(row,flush=True)
ff=[executable('ffmpeg'),'-v','error','-y','-stream_loop','-1','-threads','2','-i',source,'-t','30']
measure('decode-30',ff+['-an','-f','null','-'])
measure('audio-30',ff+['-vn','-af','volume=0.5,aresample=48000','-c:a','aac','-f','null','-'])
measure('decode-scale-30',ff+['-an','-vf','scale=1080:1920,setsar=1','-filter_threads','2','-f','null','-'])
measure('decode-encode-30',ff+['-an','-c:v','libx264','-threads:v','2','-preset','fast','-crf','20','-f','null','-'])
for duration in (30,120):
 s=dict(version=1,assets=[dict(id='v',path=source,kind='video',duration=probe(source)['duration'])],tracks=[dict(id='v',kind='video')],clips=[dict(id=str(i),assetId='v',trackId='v',timelineStart=i*15,sourceStart=0,sourceEnd=15,duration=15,volume=.8) for i in range(duration//15)])
 cues=[dict(start=i,end=i+3,text='Muçi gol!') for i in range(0,duration,5)]
 measure('pipeline-'+str(duration),[sys.executable,'engine/worker.py'],dict(action='export',kind='mp4',sequence=s,output=str(root/(str(duration)+'.mp4')),cues=cues,settings=dict(subtitleStyle=dict(animation='fade')),effects=[effect('vignette'),effect('floating_dust',1)],taskId='profile'))
