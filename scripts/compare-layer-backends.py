"""Compare backend outputs, including local overlay edge differences."""
import json,subprocess,re,sys,hashlib
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from engine.media import executable,FLAGS
ROOT=Path('test-output/layer-lab');rows=json.loads((ROOT/'quality.json').read_text()) if (ROOT/'quality.json').exists() else []
for case in ['two-video','two-png','six-layers','transform','subtitle','effects']:
 for mode in ['cuda','vulkan','placebo','cuda-resident']:
  if any(r['mode']==mode and r['scenario']==case and 'audioIdentical' in r for r in rows):continue
  a,b=ROOT/f'cpu-{case}.mp4',ROOT/f'{mode}-{case}.mp4'
  if not b.exists() or not b.stat().st_size:continue
  info=json.loads(subprocess.check_output([executable('ffprobe'),'-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',str(b)],creationflags=FLAGS))['streams'][0]
  if (info['width'],info['height'])!=(1080,1920):
   rows.append(dict(mode=mode,scenario=case,validGeometry=False,actualDimensions=info));(ROOT/'quality.json').write_text(json.dumps(rows,indent=2));continue
  samples=[]
  def frame(p,t):
   raw=subprocess.check_output([executable('ffmpeg'),'-v','error','-threads','2','-ss',str(t),'-i',str(p),'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],creationflags=FLAGS)
   return np.frombuffer(raw,np.uint8).reshape(1920,1080,3).astype(np.int16)
  for t in [5,15,25]:
   d=np.abs(frame(a,t)-frame(b,t));w,h=(216,216) if case=='two-png' else (432,768);edge=np.concatenate([d[256:264,126:134+w].ravel(),d[260:260+h,126:134].ravel(),d[256+h:264+h,126:134+w].ravel(),d[260:260+h,126+w:134+w].ravel()]);samples.append(dict(time=t,mae=float(d.mean()),p99=float(np.percentile(d,99)),edgeMae=float(edge.mean()),edgeP99=float(np.percentile(edge,99))))
  r=subprocess.run([executable('ffmpeg'),'-hide_banner','-threads','2','-ss','15','-i',str(a),'-threads','2','-ss','15','-i',str(b),'-filter_complex_threads','2','-lavfi','ssim','-frames:v','1','-an','-f','null','-'],capture_output=True,text=True,creationflags=FLAGS)
  scores=re.findall(r'All:([\d.]+)',r.stderr)
  def audio(p):return hashlib.sha256(subprocess.check_output([executable('ffmpeg'),'-v','error','-i',str(p),'-vn','-ar','48000','-ac','2','-f','s16le','-'],creationflags=FLAGS)).hexdigest()
  rows.append(dict(audioIdentical=audio(a)==audio(b),mode=mode,scenario=case,frame15Ssim=float(scores[-1]) if scores else None,samples=samples));print(case,mode,samples[1],flush=True)
  (ROOT/'quality.json').write_text(json.dumps(rows,indent=2))
