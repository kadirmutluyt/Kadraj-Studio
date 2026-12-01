"""Isolated composition experiments; never used by production export."""
import sys,json,subprocess,time,threading
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from scripts.windows_metrics import sample
from engine.media import executable,FLAGS
ROOT=Path('test-output/layer-lab').resolve();ROOT.mkdir(parents=True,exist_ok=True)
SRC=Path('test-output/encoder-benchmark/source.mp4').resolve();PNG=Path('test-output/encoder-benchmark/alpha.png').resolve()
MODES=['cpu','cuda','vulkan','placebo'];CASES=['two-video','two-png','six-layers','transform','subtitle','effects']
def command(mode,case):
    init=[] if mode=='cpu' else ['-init_hw_device',('cuda=gpu:0' if mode=='cuda' else 'vulkan=gpu:0'),'-filter_hw_device','gpu']
    kinds=['video','image','image'] if case=='two-png' else ['video','video']+(['image']*4 if case=='six-layers' else [])
    args=[];graph=[]
    for i,kind in enumerate(kinds):
        args+=(['-loop','1','-framerate','30'] if kind=='image' else ['-threads','2'])+['-t','30','-i',str(PNG if kind=='image' else SRC)]
        w,h=(1080,1920) if i==0 else (432,768) if kind=='video' else (216,216)
        prep=f'[{i}:v]setpts=PTS-STARTPTS,format=rgba,scale={w}:{h},setsar=1,fps=30'
        if case=='transform' and i>0:prep+=',colorchannelmixer=aa=0.6'
        if mode=='cuda':prep+=',format='+('yuv420p' if i==0 else 'yuva420p')+',hwupload_cuda'
        elif mode in ('vulkan','placebo'):prep+=',hwupload'
        graph.append(prep+f'[l{i}]')
    last='l0'
    for i in range(1,len(kinds)):
        x,y=100+30*i,200+60*i
        if mode=='placebo':op=f'libplacebo=inputs=2:w=1080:h=1920:pos_x=if(eq(in_idx,0),0,{x}):pos_y=if(eq(in_idx,0),0,{y}):pos_w=iw:pos_h=ih:normalize_sar=0'
        else:op={'cpu':'overlay=format=rgb:alpha=straight','cuda':'overlay_cuda','vulkan':'overlay_vulkan'}[mode]+f':x={x}:y={y}'
        op=op.replace('overlay_cuda:x=', 'overlay_cuda=x=').replace('overlay_vulkan:x=', 'overlay_vulkan=x=')
        graph.append(f'[{last}][l{i}]'+op+f'[b{i}]');last=f'b{i}'
    post=[]
    if mode!='cpu':post+=['hwdownload','format='+('yuv420p' if mode=='cuda' else 'rgba')]
    post+=['format=yuv420p']
    if case=='subtitle':
        from engine.subtitle_styles import advanced_ass
        (ROOT/'captions.ass').write_text(advanced_ass([dict(start=1,end=29,text='Muçi Liverpool’a!',words=[])],dict(animation='fade')),encoding='utf-8-sig');post+=['ass=captions.ass']
    if case=='effects':
        from tests.test_effects import effect
        from engine.effects import filters
        post+=filters([effect('vignette'),effect('floating_dust',1)],ROOT,30,1080,1920)
    graph.append(f'[{last}]'+','.join(post)+'[v]')
    # Expressions use escaped commas in FFmpeg option values.
    graph=';'.join(graph).replace('if(eq(in_idx,0),0,','if(eq(in_idx\\,0)\\,0\\,')
    path=ROOT/f'{mode}-{case}.graph';path.write_text(graph)
    return [executable('ffmpeg'),'-hide_banner','-nostdin','-y',*init,*args,'-filter_complex_threads','2','-filter_complex_script',str(path),'-map','[v]','-map','0:a?','-t','30','-c:v','h264_nvenc','-preset','p6','-tune','hq','-rc','vbr','-cq','19','-b:v','0','-c:a','aac','-b:a','192k',str(ROOT/f'{mode}-{case}.mp4')]
def measure(mode,case):
    cmd=command(mode,case);samples=[];stop=threading.Event();cpu={};peak=0
    def gpu():
        while not stop.is_set():
            r=subprocess.run(['nvidia-smi','--query-gpu=memory.used,utilization.gpu,utilization.encoder,utilization.decoder','--format=csv,noheader,nounits'],capture_output=True,text=True,creationflags=FLAGS)
            try:samples.append([float(x.strip()) for x in r.stdout.strip().split(',')])
            except ValueError:pass
            stop.wait(.5)
    t=threading.Thread(target=gpu,daemon=True);t.start();start=time.perf_counter()
    with (ROOT/f'{mode}-{case}.log').open('w') as log:
        p=subprocess.Popen(cmd,cwd=ROOT,stdout=log,stderr=log,creationflags=FLAGS)
        while p.poll() is None:
            mem,times=sample(p.pid);peak=max(peak,mem);cpu.update(times)
            if time.perf_counter()-start>120:p.kill();p.wait();break
            time.sleep(.1)
    elapsed=time.perf_counter()-start;stop.set();t.join();out=ROOT/f'{mode}-{case}.mp4'
    return dict(mode=mode,scenario=case,seconds=elapsed,exitCode=p.returncode,cpuSeconds=sum(cpu.values()),ramMiB=peak/1048576,deviceVramPeakMiB=max((s[0] for s in samples),default=None),deviceMeanUtilization=[sum(s[i] for s in samples)/len(samples) for i in range(1,4)] if samples else None,outputBytes=out.stat().st_size if out.exists() else 0,error=(ROOT/f'{mode}-{case}.log').read_text(errors='replace')[-1500:] if p.returncode else None)
if __name__=='__main__':
    report=ROOT/'results.json';rows=json.loads(report.read_text()) if report.exists() else []
    for case in CASES:
        for mode in MODES:
            if any(r['mode']==mode and r['scenario']==case and r['exitCode']==0 for r in rows):continue
            r=measure(mode,case);rows.append(r);report.write_text(json.dumps(rows,indent=2));print(json.dumps(r),flush=True)
