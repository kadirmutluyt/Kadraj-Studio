"""Opt-in real-footage benchmark. No media is downloaded or committed.

Prepare once: python scripts/benchmark-encoders.py prepare <local-video>
Run serially: python scripts/benchmark-encoders.py suite cpu|nvenc|candidate|threads4|threads8|threads0
All measurements/outputs stay in test-output/encoder-benchmark.
"""
import json, os, subprocess, sys, threading, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from engine import media, sequence_export, segment_export
from engine.subtitle_styles import DEFAULT
from tests.test_effects import effect

ROOT = Path('test-output/encoder-benchmark').resolve()
ROOT.mkdir(parents=True, exist_ok=True)
NVENC = ['-c:v','h264_nvenc','-preset','p6','-tune','hq','-rc','vbr','-cq','19','-b:v','0']
SCENARIOS = ['single30','gap30','gap60','twenty30','subtitle30','effects30','layers30']

def run(args):
    return subprocess.run([media.executable('ffmpeg'),'-v','error','-nostdin','-y',*args],capture_output=True,check=True,creationflags=media.FLAGS)

def fixture(source):
    run(['-stream_loop','-1','-i',source,'-t','30','-vf','fps=30','-c:v','libx264','-threads:v','2','-preset','fast','-crf','18','-c:a','aac',str(ROOT/'source.mp4')])
    run(['-f','lavfi','-i','sine=frequency=880:duration=30','-ar','48000',str(ROOT/'music.wav')])
    import importlib.util
    spec=importlib.util.spec_from_file_location('fixture','scripts/make-layer-fixture.py')
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    (ROOT/'alpha.png').write_bytes(module.png())

def project(name):
    duration=60 if name=='gap60' else 30
    assets=[dict(id='v',kind='video',path=str(ROOT/'source.mp4'),duration=30)]
    tracks=[dict(id='v',kind='video')]
    def clip(i,start,length,source=0,asset='v',track='v',**kw):
        return dict(id=str(i),assetId=asset,trackId=track,timelineStart=start,sourceStart=source,sourceEnd=source+length,duration=length,volume=.7,**kw)
    clips=[clip(0,0,30)]
    if name.startswith('gap'):
        slot=duration/5
        clips=[clip(i,i*slot,slot-1 if i<4 else slot,source=i) for i in range(5)]
    elif name=='twenty30':clips=[clip(i,i*1.5,1.5,source=i) for i in range(20)]
    elif name=='layers30':
        tracks.insert(0,dict(id='top',kind='video'));tracks.insert(0,dict(id='image',kind='video'));tracks.append(dict(id='a',kind='audio'))
        assets.extend([dict(id='i',kind='image',path=str(ROOT/'alpha.png'),duration=30),dict(id='a',kind='audio',path=str(ROOT/'music.wav'),duration=30)])
        clips.extend([clip(1,4,20,asset='v',track='top',transform=dict(x=200,y=-250,scale=.4,opacity=.7)),clip(2,6,12,asset='i',track='image',transform=dict(x=-200,y=400,scale=.4,opacity=.8)),clip(3,0,30,asset='a',track='a')])
    cues=[dict(start=i,end=i+1.5,text='Muçi Liverpool’a gol!',words=[dict(text='Muçi',start=i,end=i+.5),dict(text='Liverpool’a',start=i+.5,end=i+1),dict(text='gol!',start=i+1,end=i+1.5)]) for i in range(0,28,2)] if name in ('subtitle30','effects30','layers30') else []
    effects=[effect('vignette'),effect('floating_dust',1)] if name in ('effects30','layers30') else []
    return dict(version=1,assets=assets,tracks=tracks,clips=clips),cues,effects

def child(mode,name):
    commands=[];events=[]
    original=media.ffmpeg
    def capture(args,duration,emit,cwd=None):
        args=list(args)
        if mode.startswith('threads') and '-crf' in args and args[args.index('-crf')+1]=='20':
            args[args.index('-threads:v')+1]=str(int(mode.removeprefix('threads')))
        if mode=='candidate' and '-crf' in args and args[args.index('-crf')+1]=='20':
            for flag in ('-c:v','-preset','-crf','-threads:v'):
                i=args.index(flag);del args[i:i+2]
            args[-1:-1]=NVENC
        commands.append(dict(args=args,duration=duration))
        start=time.perf_counter()
        original(args,duration,emit,cwd)
        commands[-1]['seconds']=time.perf_counter()-start
    media.ffmpeg=sequence_export.ffmpeg=segment_export.ffmpeg=capture
    class Emit:
        def stage(self,stage,message,progress=None,**metrics):
            if metrics:events.append(dict(stage=stage,progress=progress,**metrics))
    sequence,cues,effects=project(name)
    settings=dict(subtitleStyle={**DEFAULT,'animation':'fade'},encoder='nvenc' if mode.startswith('nvenc') else 'cpu')
    output=ROOT/f'{mode}-{name}.mp4'
    start=time.perf_counter()
    if name in ('single30','subtitle30','effects30'):
        result=media.export(ROOT/'source.mp4',output,cues,settings,'mp4',Emit(),effects)
    else:result=sequence_export.export_sequence(sequence,output,cues,settings,Emit(),effects)
    elapsed=time.perf_counter()-start
    info=media.probe(output)
    # Commands may contain local paths: retained only under ignored test-output.
    (ROOT/f'{mode}-{name}.detail.json').write_text(json.dumps(dict(seconds=elapsed,commands=commands,events=events,output=info,result=result),indent=2),encoding='utf-8')

def measure(mode,name):
    from windows_metrics import sample
    latest={};peak=0;temp_peak=0;gpu=[];stop=threading.Event()
    # A terminated earlier run may have left owned folders. Never count or delete them.
    previous_folders=set(ROOT.glob('kadraj-*'))
    def sample_gpu():
        while not stop.is_set():
            try:
                r=subprocess.run(['nvidia-smi','--query-gpu=utilization.encoder,utilization.decoder','--format=csv,noheader,nounits'],capture_output=True,text=True,timeout=5,creationflags=media.FLAGS)
                gpu.append([float(n.strip()) for n in r.stdout.strip().split(',')])
            except (OSError,ValueError,subprocess.TimeoutExpired):pass
            stop.wait(.5)
    thread=threading.Thread(target=sample_gpu,daemon=True);thread.start()
    with (ROOT/f'{mode}-{name}.log').open('w',encoding='utf-8') as log:
        p=subprocess.Popen([sys.executable,__file__,'child',mode,name],stdout=log,stderr=log,creationflags=media.FLAGS)
        while p.poll() is None:
            memory,cpu=sample(p.pid);peak=max(peak,memory);latest.update(cpu)
            size=0
            for folder in ROOT.glob('kadraj-*'):
                if folder in previous_folders:continue
                try:
                    for f in folder.rglob('*'):
                        if f.is_file():size+=f.stat().st_size
                except FileNotFoundError:pass  # Export can remove its transaction at any time.
            temp_peak=max(temp_peak,size);time.sleep(.1)
    stop.set();thread.join()
    if p.returncode:raise RuntimeError((ROOT/f'{mode}-{name}.log').read_text(encoding='utf-8'))
    data=json.loads((ROOT/f'{mode}-{name}.detail.json').read_text(encoding='utf-8'))
    elapsed=data['seconds'];duration=data['output']['duration'];commands=data['commands']
    row=dict(mode=mode,scenario=name,seconds=elapsed,outputSeconds=duration,averageFps=duration*30/elapsed,realtimeSpeed=duration/elapsed,cpuSecondsSampled=sum(latest.values()),cpuOneCorePercent=100*sum(latest.values())/elapsed,peakWorkingSetMiB=peak/1048576,peakTempMiB=temp_peak/1048576,outputMiB=data['result']['sizeBytes']/1048576,ffmpegCount=len(commands),lastFfmpegMetrics=data['events'][-1] if data['events'] else None,gpuDeviceMeanEncodePercent=sum(x[0] for x in gpu)/len(gpu) if gpu else None,gpuDeviceMeanDecodePercent=sum(x[1] for x in gpu)/len(gpu) if gpu else None,encoder=commands[-1]['args'][commands[-1]['args'].index('-c:v')+1])
    print(json.dumps(row),flush=True)
    return row

if __name__=='__main__':
    if sys.argv[1]=='prepare':fixture(sys.argv[2])
    elif sys.argv[1]=='child':child(sys.argv[2],sys.argv[3])
    elif sys.argv[1]=='suite':
        mode=sys.argv[2];summary=ROOT/f'{mode}-summary.json'
        rows=json.loads(summary.read_text(encoding='utf-8')) if summary.exists() else []
        for name in sys.argv[3:] or SCENARIOS:
            if any(r['scenario']==name for r in rows):continue
            rows.append(measure(mode,name))
            summary.write_text(json.dumps(rows,indent=2),encoding='utf-8')
