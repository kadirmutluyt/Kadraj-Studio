"""Single-source ablations: timings are non-additive end-to-end measurements."""
import importlib.util,json,sys
from pathlib import Path
spec=importlib.util.spec_from_file_location('lab','scripts/benchmark-layer-backends.py');lab=importlib.util.module_from_spec(spec);spec.loader.exec_module(lab)
def command(mode,case):
 prefix=[lab.executable('ffmpeg'),'-hide_banner','-nostdin','-y','-threads','2','-filter_threads','2']
 if case=='vulkan-roundtrip':prefix+=['-init_hw_device','vulkan=gpu:0','-filter_hw_device','gpu']
 if case=='cuda-roundtrip':prefix+=['-init_hw_device','cuda=gpu:0']
 graphs={'decode':'null','rgba':'format=rgba','scale-rgba':'format=rgba,scale=432:768','scale-yuv':'scale=432:768','vulkan-roundtrip':'format=rgba,hwupload,hwdownload,format=rgba','cuda-roundtrip':'format=nv12,hwupload_cuda,hwdownload,format=nv12'}
 return prefix+['-i',str(lab.SRC),'-vf',graphs[case],'-an','-f','null','-']
lab.command=command
rows=json.loads((lab.ROOT/'profile.json').read_text()) if len(sys.argv)>1 else []
for case in ([] if len(sys.argv)>1 else ['decode','rgba','scale-rgba','scale-yuv','vulkan-roundtrip','cuda-roundtrip']):
 r=lab.measure('profile',case);rows.append(r);print(r,flush=True);(lab.ROOT/'profile.json').write_text(json.dumps(rows,indent=2))
def resident(mode,case):
 graph='[0:v]scale_cuda=1080:1920:format=yuv420p[a];[1:v]scale_cuda=432:768:format=yuv420p[b];[a][b]overlay_cuda=x=130:y=260[v]'
 args=[lab.executable('ffmpeg'),'-hide_banner','-nostdin','-y']
 for i in range(2):args+=['-hwaccel','cuda','-hwaccel_output_format','cuda','-i',str(lab.SRC)]
 return args+['-filter_complex',graph,'-map','[v]','-map','0:a?','-t','30','-c:v','h264_nvenc','-preset','p6','-tune','hq','-rc','vbr','-cq','19','-b:v','0','-c:a','aac','-b:a','192k',str(lab.ROOT/'cuda-resident-two-video.mp4')]
lab.command=resident
r=lab.measure('cuda-resident','two-video');rows.append(r);print(r,flush=True);(lab.ROOT/'profile.json').write_text(json.dumps(rows,indent=2))
