import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch, Mock
from types import SimpleNamespace
import sys

from engine.subtitles import ass, group_words, repair_words, settings, stamp, validate_cues
from engine.media import export, preview, probe
from engine.transcribe import transcribe
from engine.progress import Reporter


class SubtitleTests(unittest.TestCase):
    def test_missing_and_bad_times(self):
        words = repair_words([dict(start=0,end=2,text='Merhaba güzel dünya'), dict(start=1,end=3,words=[dict(word='Gol!',start=float('nan'),end=-1)])],3)
        self.assertEqual(len(words),4)
        for i,w in enumerate(words):
            self.assertGreater(w['end'],w['start'])
            self.assertLessEqual(w['end'],3)
            if i: self.assertGreaterEqual(w['start'],words[i-1]['end'])

    def test_group_pause_punctuation(self):
        words = [dict(start=a,end=b,text=t) for a,b,t in [(0,.2,'İşte'),(.2,.4,'gol!'),(1,1.2,'Çok'),(1.2,1.4,'güzel'),(1.4,1.6,'vuruş')]]
        self.assertEqual([c['text'] for c in group_words(words,3)],['İşte gol!','Çok güzel vuruş'])
        self.assertEqual(len(group_words(words,2)),3)

    def test_ass_escape_and_alpha(self):
        text=ass([dict(start=0,end=1,text=r'{\pos(0,0)} Türkçe')])
        self.assertNotIn(r'{\pos',text)
        self.assertIn('&HD9000000',text)
        self.assertIn('&H0000D7FF',text)

    def test_reject_overlap_and_nan(self):
        for cues in [[dict(start=float('nan'),end=2,text='x')],[dict(start=0,end=2,text='a'),dict(start=1,end=3,text='b')]]:
            with self.assertRaises(ValueError): validate_cues(cues,4)
        self.assertEqual(stamp(59.9996),'00:01:00,000')
        self.assertEqual(settings({'backgroundOpacity':2})['backgroundOpacity'],1)

    def test_empty_and_invalid_groups(self):
        self.assertEqual(group_words([],2),[])
        self.assertEqual(repair_words([dict(start=0,end=0,text='')],0),[])
        with self.assertRaises(ValueError): group_words([],6)
        with self.assertRaises(ValueError): settings({'color':'red'})

    def test_asr_offline_contract(self):
        engine=Mock()
        engine.transcribe.return_value=(iter([SimpleNamespace(start=0,end=1,text='Güzel gol!',words=None)]),None)
        factory=Mock(return_value=engine)
        with patch.dict(sys.modules,{'faster_whisper':SimpleNamespace(WhisperModel=factory)}), patch('engine.transcribe.probe',return_value=dict(path='match.mp4',duration=2,hasAudio=True)):
            result=transcribe('match.mp4','tiny','cache',2,lambda *args:None)
        self.assertTrue(factory.call_args.kwargs['local_files_only'])
        self.assertEqual(engine.transcribe.call_args.kwargs['language'],'tr')
        self.assertTrue(engine.transcribe.call_args.kwargs['word_timestamps'])
        self.assertEqual(result['cues'],[])
        self.assertEqual(result['status'],'failed') # missing acoustic word times must not be invented


class MediaTests(unittest.TestCase):
    def test_actual_video_preview_and_all_exports(self):
        root=Path(__file__).resolve().parent.parent/'test-output'
        root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='kadraj test ü ',dir=root) as folder:
            folder=Path(folder)
            source=folder/"maç ' [1].mkv"
            subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','color=c=green:s=320x180:r=25:d=1','-f','lavfi','-i','sine=frequency=440:duration=1','-c:v','libx264','-c:a','aac','-shortest',str(source)],check=True,capture_output=True)
            cues=[dict(start=0,end=.9,text='İşte güzel gol!')]
            progress=[]
            report=lambda value,message: progress.append(value)
            meta=preview(source,folder/'cache',report)
            self.assertTrue(Path(meta['preview']).is_file())
            self.assertEqual(meta['fps'],25)
            for suffix in ('mp4','mov'):
                variant=folder/('input.'+suffix)
                subprocess.run(['ffmpeg','-v','error','-i',str(source),'-c','copy',str(variant)],check=True,capture_output=True)
                self.assertTrue(Path(preview(variant,folder/'cache',report)['preview']).is_file())
            for kind in ('srt','ass','mp4'):
                output=folder/('çıktı.'+kind)
                events=[]
                reporter=Reporter(lambda kind,**event:events.append(event),'test-export')
                result=export(source,output,cues,{},kind,reporter)
                self.assertTrue(result['verified'])
                self.assertEqual(result['sizeBytes'],output.stat().st_size)
                self.assertTrue(any(e['stage']=='verifying' for e in events))
                self.assertTrue(all(e['progress'] is None or e['progress'] < 1 for e in events))
                self.assertGreater(output.stat().st_size,0)
                if kind=='mp4':
                    self.assertTrue(any(e.get('processedSeconds',0) > 0 for e in events))
                    self.assertTrue(any(e['stage']=='rendering' and e['progress'] is not None for e in events))
                    info=probe(output)
                    self.assertEqual((info['width'],info['height']),(1080,1920))
                    self.assertTrue(info['hasAudio'])
                    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(output)]))['streams']
                    self.assertEqual([s['codec_name'] for s in streams],['h264','aac'])
                else: self.assertIn('İşte güzel gol!',output.read_text(encoding='utf-8-sig'))
            export(source,folder/'crop.mp4',cues,{'fit':'crop'},'mp4',report)
            self.assertTrue(progress)
            with self.assertRaises(ValueError): export(source,source,cues,{},'mp4',report)

    def test_failed_export_preserves_target_and_cleans_staging(self):
        root=Path(__file__).resolve().parent.parent/'test-output'
        root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as folder:
            target=Path(folder)/'existing.mp4'
            target.write_bytes(b'original')
            with patch('engine.media.probe',return_value=dict(path=str(Path(folder)/'source.mp4'),duration=1)), patch('engine.media.ffmpeg',side_effect=RuntimeError('failed')):
                with self.assertRaises(RuntimeError): export('source',target,[dict(start=0,end=1,text='test')],{},'mp4',lambda *a:None)
            self.assertEqual(target.read_bytes(),b'original')
            self.assertEqual(len(list(Path(folder).iterdir())),1)


if __name__=='__main__': unittest.main()
