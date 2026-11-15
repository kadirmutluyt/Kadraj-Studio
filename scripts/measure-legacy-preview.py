"""Measure a chosen committed preview implementation on the GPU fixture clip."""
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import types

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT))
revision=sys.argv[1] if len(sys.argv)>1 else 'b902d3a'
module=types.ModuleType('legacy_media');module.__file__=str(ROOT/'engine/media.py')
exec(subprocess.check_output(['git','show',f'{revision}:engine/media.py'],cwd=ROOT).decode('utf-8'),module.__dict__)
folder=ROOT/'test-output/gpu-preview';folder.mkdir(parents=True,exist_ok=True)
fixtures=json.loads((folder/'fixtures.json').read_text())
metrics=folder/f'legacy-metrics-{time.time_ns()}.json'
monitor=subprocess.Popen([sys.executable,str(ROOT/'scripts/windows_metrics.py'),str(os.getpid()),str(metrics)],creationflags=subprocess.CREATE_NO_WINDOW)
time.sleep(.2)
start=time.perf_counter()
try:
    result=module.effects_preview(folder/'source.mp4',folder/'legacy-measured',{},fixtures['cases'][2]['effects'],lambda *args:None)
finally:
    elapsed=time.perf_counter()-start
    Path(str(metrics)+'.stop').write_text('stop');monitor.wait(timeout=10)
report=dict(revision=revision,sourceSeconds=4,elapsedMilliseconds=elapsed*1000,metrics=json.loads(metrics.read_text()))
(folder/'legacy-report.json').write_text(json.dumps(report,indent=2))
print(json.dumps({k:v for k,v in report.items() if k!='metrics'}))
print(json.dumps({k:v for k,v in report['metrics'].items() if k!='samples'}))
