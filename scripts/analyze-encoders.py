"""Explicit, local diagnostics; run after benchmark-encoders.py (not concurrently)."""
import hashlib, json, re, subprocess, sys, time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from engine.media import executable, FLAGS
from windows_metrics import sample
ROOT=Path('test-output/encoder-benchmark').resolve()

def command(args):
    return [executable('ffmpeg'),'-hide_banner','-nostdin','-y','-threads','2','-filter_threads','2',*args]

def quality():
    rows=[]
    for name in ('single30','gap30','gap60','twenty30','subtitle30','effects30','layers30'):
        baseline=ROOT/f'cpu-{name}.mp4'
        optimized=ROOT/f'nvenc-{name}.mp4'
        if not optimized.exists():optimized=ROOT/f'candidate-{name}.mp4'
        if not optimized.exists():continue
        first_row=len(rows)
        pairs=[('cpu-vs-nvenc',baseline,optimized)]
        if name=='single30':
            pairs+=[('source-vs-cpu',ROOT/'source.mp4',baseline),('source-vs-nvenc',ROOT/'source.mp4',optimized)]
            pairs += [('source-vs-'+m,ROOT/'source.mp4',ROOT/f'{m}-single30.mp4') for m in ('threads4','threads8','threads0') if (ROOT/f'{m}-single30.mp4').exists()]
        for label,a,b in pairs:
            r=subprocess.run(command(['-i',str(a),'-threads','2','-i',str(b),'-filter_complex_threads','2','-lavfi','[0:v]split[a][b];[1:v]split[c][d];[a][c]ssim;[b][d]psnr','-an','-f','null','-']),capture_output=True,text=True,encoding='utf-8',errors='replace',creationflags=FLAGS,check=True)
            ssim=re.findall(r'All:([\d.]+)',r.stderr);psnr=re.findall(r'average:([\d.]+)',r.stderr)
            rows.append(dict(scenario=name,comparison=label,ssim=float(ssim[-1]),psnrDb=float(psnr[-1])))
        def audio(path):
            pcm=subprocess.check_output(command(['-v','error','-i',str(path),'-vn','-ac','2','-ar','48000','-f','s16le','-']),creationflags=FLAGS)
            return hashlib.sha256(pcm).hexdigest(),len(pcm)
        a,b=audio(baseline),audio(optimized)
        rows[first_row].update(audioPcmIdentical=a==b,audioSamples=a[1]//4)
        streams=[]
        for path in (baseline,optimized):
            info=json.loads(subprocess.check_output([executable('ffprobe'),'-v','error','-show_streams','-show_format','-of','json',str(path)],creationflags=FLAGS))
            video=next(s for s in info['streams'] if s['codec_type']=='video')
            streams.append({k:video[k] for k in ('codec_name','width','height','pix_fmt','avg_frame_rate','nb_frames')})
        rows[first_row]['videoStreams']=streams
        if a!=b or streams[0]!=streams[1]:raise AssertionError(f'Audio/video structure mismatch: {name}')
        print(name,rows[first_row],flush=True)
        (ROOT/'quality.json').write_text(json.dumps(rows,indent=2),encoding='utf-8')
    subprocess.run(command(['-ss','5','-i',str(ROOT/'source.mp4'),'-ss','5','-i',str(ROOT/'cpu-single30.mp4'),'-ss','5','-i',str(ROOT/('nvenc-single30.mp4' if (ROOT/'nvenc-single30.mp4').exists() else 'candidate-single30.mp4')),'-filter_complex_threads','2','-filter_complex','[0:v]scale=360:640[a];[1:v]scale=360:640[b];[2:v]scale=360:640[c];[a][b][c]hstack=inputs=3','-frames:v','1',str(ROOT/'comparison.png')]),check=True,capture_output=True,creationflags=FLAGS)

def hardware():
    source=str(ROOT/'source.mp4');nv=['-c:v','h264_nvenc','-preset','p6','-tune','hq','-rc','vbr','-cq','19','-b:v','0']
    cpu_input=['-i',source];gpu_input=['-hwaccel','cuda','-hwaccel_output_format','cuda','-i',source]
    cases={
        'decode-cpu':cpu_input+['-an','-f','null','-'],
        'audio-only':cpu_input+['-vn','-c:a','aac','-b:a','192k','-f','null','-'],
        'cpu-scale-null':cpu_input+['-vf','scale=720:1280','-an','-f','null','-'],
        'cpu-scale-nvenc':cpu_input+['-vf','scale=720:1280','-an',*nv,str(ROOT/'hw-cpu-scale.mp4')],
        'cuda-download-cpu-scale-nvenc':gpu_input+['-vf','hwdownload,format=nv12,scale=720:1280','-an',*nv,str(ROOT/'hw-download.mp4')],
        'cuda-scale-nvenc':gpu_input+['-vf','scale_cuda=720:1280','-an',*nv,str(ROOT/'hw-cuda-scale.mp4')],
        'cuda-nvenc':gpu_input+['-an',*nv,str(ROOT/'hw-cuda.mp4')],
    }
    rows=[]
    for name,args in cases.items():
        start=time.perf_counter();peak=0;latest={}
        with (ROOT/f'{name}.log').open('w',encoding='utf-8') as log:
            p=subprocess.Popen(command(args),stdout=log,stderr=log,creationflags=FLAGS)
            while p.poll() is None:
                mem,cpu=sample(p.pid);peak=max(mem,peak);latest.update(cpu);time.sleep(.05)
        row=dict(name=name,seconds=time.perf_counter()-start,cpuSecondsSampled=sum(latest.values()),peakWorkingSetMiB=peak/1048576,exitCode=p.returncode)
        rows.append(row);print(row,flush=True)
        (ROOT/'hardware.json').write_text(json.dumps(rows,indent=2))

if __name__=='__main__':
    {'quality':quality,'hardware':hardware}[sys.argv[1]]()
