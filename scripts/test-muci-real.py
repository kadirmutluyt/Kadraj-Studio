"""Real audio recovery test; ASR omissions injected, never audio/time fabrication."""
import ctypes as c
from ctypes import wintypes as w
import json,os,sys,time
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
os.environ['HF_HUB_OFFLINE']='1';os.environ['NUMBA_CACHE_DIR']=str(ROOT/'.cache/numba')
from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio
from engine.alignment import assess
from engine.forced_recovery import acoustic_recovery
from engine.partial_alignment import key

def memory():
 class Counters(c.Structure):
  _fields_=[('cb',w.DWORD),('PageFaultCount',w.DWORD),*[(n,c.c_size_t) for n in ['PeakWorkingSetSize','WorkingSetSize','QuotaPeakPagedPoolUsage','QuotaPagedPoolUsage','QuotaPeakNonPagedPoolUsage','QuotaNonPagedPoolUsage','PagefileUsage','PeakPagefileUsage']]]
 data=Counters();data.cb=c.sizeof(data);kernel=c.WinDLL('kernel32');kernel.GetCurrentProcess.restype=w.HANDLE
 fn=c.WinDLL('psapi').GetProcessMemoryInfo;fn.argtypes=[w.HANDLE,c.POINTER(Counters),w.DWORD]
 if not fn(kernel.GetCurrentProcess(),c.byref(data),data.cb):raise OSError('process memory')
 return dict(workingSetMiB=round(data.WorkingSetSize/2**20,1),peakWorkingSetMiB=round(data.PeakWorkingSetSize/2**20,1))


engine=WhisperModel('base',device='cpu',compute_type='int8',download_root=str(ROOT/'.cache/models'),local_files_only=True)
video=Path(sys.argv[2]) if len(sys.argv)>2 else Path(r'C:\Users\kadir\Downloads\muci torpil\muci torpil.mp4')
audio=decode_audio(str(video),sampling_rate=16000);duration=len(audio)/16000
text="""Ernest Muçi, Liverpool'a transfer olmak için Salah'tan torpil istedi! Arnavutluk Milli Takımı'yla Finlandiya karşısında gol atan Trabzonsporlu Muçi, maçın ardından kariyer hedeflerini anlattı. Bir gün Avrupa'nın en büyük beş liginden birinde oynamak istediğini söyleyen Muçi, Liverpool hayalini de gizlemedi. Hatta işi şakaya vurup, "Umarım Salah beni Liverpool'a önerir!" dedi. Muçi'nin hedefi büyük, referansı da sağlam! 😂 Peki sizce Muçi, Liverpool seviyesine çıkabilir mi?"""
out=ROOT/'test-output/muci';out.mkdir(exist_ok=True)
cache=out/'asr.json';identity=out/'source.json'
signature=dict(path=str(video.resolve()),size=video.stat().st_size,mtime=video.stat().st_mtime_ns,model='base')
start=time.perf_counter()
if len(sys.argv)>1 and sys.argv[1]=='baseline-cached':
 import subprocess
 scope={'__name__':'baseline_recovery'}
 exec(subprocess.check_output(['git','show','a2e37b8:engine/forced_recovery.py']).decode('utf8'),scope)
 acoustic_recovery=scope['acoustic_recovery']
if cache.exists() and identity.exists() and json.loads(identity.read_text())==signature:heard=json.loads(cache.read_text(encoding='utf8'))
else:
 segments,_=engine.transcribe(audio,language='tr',word_timestamps=True,vad_filter=True,beam_size=5)
 heard=[dict(text=w.word,start=w.start,end=w.end) for seg in segments for w in (seg.words or [])]
 cache.write_text(json.dumps(heard,ensure_ascii=False,indent=2),encoding='utf8')
 identity.write_text(json.dumps(signature),encoding='utf8')
baseline=assess(text,[],heard,duration,3)
result=acoustic_recovery(engine,audio,baseline,heard,duration,3,lambda *a:None)
assert len(result['alignedWords'])==62
for old,new in zip(baseline['alignedWords'],result['alignedWords']):
 assert old['text']==new['text']
 if old['start'] is not None:assert (old['start'],old['end'])==(new['start'],new['end'])
assert all(a['end']<=b['start'] for a,b in zip(result['words'],result['words'][1:]))
from engine.media import export
export(video,out/'muci.srt',result['cues'],{},'srt',lambda *a,**kw:None)
report=dict(summary=result['summary'],stages=result['stageCounts'],seconds=time.perf_counter()-start,memory=memory(),missing=[w['text'] for w in result['alignedWords'] if w['start'] is None])
label=sys.argv[1] if len(sys.argv)>1 else 'before'
(out/(label+'.json')).write_text(json.dumps(dict(report=report,result=result,baseline=baseline),ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps(report,ensure_ascii=True))
