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
audio=decode_audio(str(ROOT/'test-output/alignment/speech-1.mp4'),sampling_rate=16000);duration=len(audio)/16000
text=' '.join(json.loads((ROOT/'test-output/alignment/phrases.json').read_text(encoding='utf-8-sig')))
segments,_=engine.transcribe(audio,language='tr',word_timestamps=True,vad_filter=True,beam_size=5)
heard=[dict(text=w.word,start=w.start,end=w.end) for seg in segments for w in (seg.words or [])]
missing={key(t) for t in ['topu','kaleye','güzel','pas','büyük']}
reduced=[w for w in heard if key(w['text']) not in missing]
baseline=assess(text,[],reduced,duration,3);before=memory();start=time.perf_counter();cpu=time.process_time()
result=acoustic_recovery(engine,audio,baseline,reduced,duration,3,lambda *a:None)
metrics=dict(elapsedSeconds=round(time.perf_counter()-start,3),cpuSeconds=round(time.process_time()-cpu,3),before=before,after=memory())
recovered=[w['text'] for w in result['alignedWords'] if 'forced_recovered' in w['issues']]
assert len(result['words'])>len(baseline['words']),(baseline['summary'],result['summary'],result['issues'])
assert any(key(t) in missing for t in recovered),recovered
for old,new in zip(baseline['alignedWords'],result['alignedWords']):
 assert old['text']==new['text']
 if old['start'] is not None:assert (old['start'],old['end'])==(new['start'],new['end'])
# A plausible but unspoken adjective must not be assigned a real time.
unspoken=text.replace('topu aldı','muhteşem topu aldı')
base=assess(unspoken,[],heard,duration,3);negative=acoustic_recovery(engine,audio,base,heard,duration,3,lambda *a:None)
assert next(w for w in negative['alignedWords'] if w['text']=='muhteşem')['start'] is None
report=dict(before=baseline['summary'],after=result['summary'],recovery=result['recovery'],recovered=recovered,unspokenRejected=True,performance=metrics)
(ROOT/'test-output/alignment/forced-recovery-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps(report,ensure_ascii=True),flush=True)
