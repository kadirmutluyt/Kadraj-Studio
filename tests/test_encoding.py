import os, subprocess, tempfile, unittest
from pathlib import Path
from unittest.mock import Mock, patch
from engine.encoding import render_mp4, encoder
from engine.cancellation import ExportCancelled, configure
from engine.media import export, ffmpeg, executable, FLAGS, probe
from engine.sequence_export import export_sequence
from engine.segment_export import Progress

class EncodingTests(unittest.TestCase):
    def test_cpu_command_unchanged_and_gpu_failure_retries_original(self):
        args=['-i','source.mp4','-vf','ass=caption.ass','-c:v','libx264','-threads:v','2','-preset','fast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','out.mp4']
        emit=Mock();run=Mock()
        self.assertEqual(render_mp4(args,1,emit,{},run,cwd='work')['encoder'],'libx264')
        run.assert_called_once_with(args,1,emit,cwd='work')
        run=Mock(side_effect=[RuntimeError('[h264_nvenc @ x] No capable devices found'),None])
        result=render_mp4(args,1,emit,{'encoder':'nvenc'},run,cwd='work')
        first=run.call_args_list[0].args[0]
        self.assertIn('h264_nvenc',first);self.assertNotIn('-crf',first)
        self.assertEqual(first[first.index('-vf')+1],'ass=caption.ass')
        self.assertEqual(run.call_args_list[1].args[0],args)
        self.assertTrue(result['encoderFallback']);self.assertEqual(args[args.index('-c:v')+1],'libx264')
        for error in (ExportCancelled(), RuntimeError('Error opening output: Permission denied')):
            run=Mock(side_effect=error)
            with self.assertRaises(type(error)):render_mp4(args,1,emit,{'encoder':'nvenc'},run,cwd='work')
            self.assertEqual(run.call_count,1)
        with self.assertRaises(ValueError):encoder({'encoder':'arbitrary -args'})

    def test_segment_retry_reports_reset_without_false_completion(self):
        emit=Mock();progress=Progress(emit,30,30,60,'Final')
        progress.stage('rendering','GPU',.8)
        progress.stage('retrying','CPU retry')
        emit.stage.assert_called_with('retrying','CPU retry',None)
        progress.stage('rendering','CPU',.2)
        self.assertAlmostEqual(emit.stage.call_args.args[2],.6)

    def test_real_unavailable_gpu_falls_back_and_failure_preserves_old_output(self):
        root=Path('test-output');root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as folder:
            p=Path(folder).resolve();source=p/'source.mp4';out=p/'out.mp4'
            subprocess.run([executable('ffmpeg'),'-v','error','-y','-f','lavfi','-i','testsrc2=s=108x192:r=30:d=0.4','-c:v','libx264',str(source)],check=True,capture_output=True,creationflags=FLAGS)
            out.write_bytes(b'previous successful output');previous=out.read_bytes()
            def unavailable(args,*a,**kw):
                if 'h264_nvenc' in args:
                    self.assertEqual(out.read_bytes(),previous)
                    # Actual FFmpeg option failure, no available GPU required.
                    args=list(args);args[args.index('h264_nvenc')]='h264_nvenc_unavailable'
                    try:ffmpeg(args,*a,**kw)
                    except RuntimeError as e:raise RuntimeError(str(e).replace('h264_nvenc_unavailable','h264_nvenc')) from e
                return ffmpeg(args,*a,**kw)
            with patch('engine.media.ffmpeg',side_effect=unavailable):
                result=export(source,out,[],{'encoder':'nvenc'},'mp4',lambda *a:None)
            self.assertTrue(result['encoderFallback']);self.assertTrue(result['verified'])
            self.assertEqual(probe(out)['videoCodec'],'h264')
            previous=out.read_bytes()
            with patch('engine.media.ffmpeg',side_effect=RuntimeError('disk failed')):
                with self.assertRaises(RuntimeError):export(source,out,[],{'encoder':'nvenc'},'mp4',lambda *a:None)
            self.assertEqual(previous,out.read_bytes());self.assertFalse(list(p.glob('kadraj-*')))

    @unittest.skipUnless(os.environ.get('KADRAJ_TEST_NVENC')=='1','Opt-in actual NVENC device test')
    def test_real_nvenc_layer_audio_effect_subtitle_and_batch(self):
        import importlib.util
        import numpy as np
        from tests.test_effects import effect
        root=Path('test-output');root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as folder:
            p=Path(folder).resolve();source=p/'source.mp4'
            subprocess.run([executable('ffmpeg'),'-v','error','-y','-f','lavfi','-i','testsrc2=s=108x192:r=30:d=2','-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-c:a','aac',str(source)],check=True,capture_output=True,creationflags=FLAGS)
            spec=importlib.util.spec_from_file_location('fixture','scripts/make-layer-fixture.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);(p/'alpha.png').write_bytes(m.png())
            assets=[dict(id='v',kind='video',path=str(source),duration=2),dict(id='p',kind='image',path=str(p/'alpha.png'),duration=5)]
            def clip(i,t,sourceStart=0,duration=.3,asset='v',track='v',**kw):return dict(id=str(i),assetId=asset,trackId=track,timelineStart=t,sourceStart=sourceStart,sourceEnd=sourceStart+duration,duration=duration,volume=.3,**kw)
            seq=dict(version=1,assets=assets,tracks=[dict(id='top',kind='video'),dict(id='v',kind='video')],clips=[clip(0,0,.2),clip(1,.5,.5),clip(2,.1,duration=.5,asset='p',track='top',transform=dict(x=120,y=100,scale=.5,opacity=.6))])
            cue=dict(start=.1,end=.7,text='Muçi Liverpool’a!',words=[dict(text='Muçi',start=.1,end=.4,estimated=True),dict(text='Liverpool’a!',start=.4,end=.7)])
            paths=[];events=[]
            class Emit:
                def stage(self,*a,**kw):events.append((a,kw))
            for mode in ('cpu','nvenc'):
                target=p/(mode+'.mp4');paths.append(target)
                result=export_sequence(seq,target,[cue],{'encoder':mode,'subtitleStyle':{'animation':'fade'}},Emit(),[effect('vignette'),effect('floating_dust',1)])
                self.assertEqual(result['encoder'],'h264_nvenc' if mode=='nvenc' else 'libx264');self.assertFalse(result['encoderFallback'])
            self.assertTrue(any((kw.get('speed') or 0)>0 for _,kw in events))
            def raw(path,args):return subprocess.check_output([executable('ffmpeg'),'-v','error','-threads','2','-i',str(path),*args,'-'],creationflags=FLAGS)
            self.assertEqual(raw(paths[0],['-vn','-f','s16le','-ar','48000','-ac','2']),raw(paths[1],['-vn','-f','s16le','-ar','48000','-ac','2']))
            frames=[np.frombuffer(raw(path,['-vf','scale=108:192','-an','-f','rawvideo','-pix_fmt','rgb24']),dtype=np.uint8).astype(float) for path in paths]
            self.assertEqual(len(frames[0]),len(frames[1]));self.assertLess(np.mean(np.abs(frames[0]-frames[1])),3)
            seq['clips']=[clip(i,i*.1,duration=.1) for i in range(20)]
            result=export_sequence(seq,p/'batch.mp4',[],{'encoder':'nvenc'},lambda *a:None)
            self.assertEqual(result['encoder'],'h264_nvenc');self.assertAlmostEqual(probe(p/'batch.mp4')['duration'],2,delta=.05)
            # Cancellation is checked before any encoder fallback or target replacement.
            previous=(p/'batch.mp4').read_bytes();cancel=p/'cancel';configure(cancel)
            class Cancel:
                def stage(self,stage,*a,**kw):
                    if stage=='rendering':cancel.touch()
            try:
                with self.assertRaises(ExportCancelled):export_sequence(seq,p/'batch.mp4',[],{'encoder':'nvenc'},Cancel())
            finally:configure(None)
            self.assertEqual(previous,(p/'batch.mp4').read_bytes());self.assertFalse(list(p.glob('kadraj-*')))
