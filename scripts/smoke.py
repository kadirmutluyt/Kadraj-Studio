"""Real ASR + worker protocol + video render. --download explicitly permits model download."""
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT))
os.environ['HF_HOME'] = str(ROOT/'.cache/huggingface')
os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
os.environ['HF_HUB_DISABLE_XET'] = '1'
from engine.media import probe


def worker(**request):
    request['cache'] = str(ROOT/'.cache')
    p = subprocess.run([sys.executable,str(ROOT/'engine/worker.py')], input=json.dumps(request), capture_output=True, encoding='utf-8',cwd=ROOT)
    events = [json.loads(line) for line in p.stdout.splitlines()]
    if p.returncode: raise RuntimeError(p.stdout + p.stderr)
    assert events[-1]['type']=='result', events
    return events[-1]['data']


if __name__=='__main__':
    if '--download' in sys.argv:
        print('Downloading tiny model to project cache',flush=True)
        worker(action='download',model='tiny')
    os.environ['HF_HUB_OFFLINE']='1'
    source=str(ROOT/'test-output/sample-tr.mp4')
    print('Importing sample',flush=True)
    media=worker(action='import',path=source)
    print('Transcribing Turkish locally',flush=True)
    result=worker(action='transcribe',path=source,model='tiny',count=3)
    assert result['words'] and result['cues'], 'No speech recognized'
    transcript=' '.join(c['text'] for c in result['cues'])
    assert any(w in transcript.lower() for w in ['futbol','gol','taraftar','oyuncu']), transcript
    print(transcript,flush=True)
    result['cues'][0]['text']='Kadraj Studio testi'
    for kind in ('mp4','ass','srt'):
        worker(action='export',path=source,output=str(ROOT/f'test-output/subtitled.{kind}'),cues=result['cues'],settings={},kind=kind)
    info=probe(ROOT/'test-output/subtitled.mp4')
    assert (info['width'],info['height'])==(1080,1920) and info['hasAudio']
    report={'model':'tiny','offline':True,'transcript':transcript,'words':len(result['words']),'cues':len(result['cues']),'output':info}
    (ROOT/'test-output/smoke-result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print('PASS: offline Turkish ASR, edit, SRT/ASS/MP4 export',flush=True)
