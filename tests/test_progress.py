from contextlib import ExitStack
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from engine.progress import Reporter, fraction
from engine.transcribe import download
from engine.media import ffmpeg, verify_output

ROOT = Path(__file__).resolve().parent.parent


class ProgressTests(unittest.TestCase):
    def test_unknown_duration_and_progress_bounds(self):
        for duration in (None,0,-1,float('nan')):
            self.assertIsNone(fraction(5,duration))
        self.assertEqual(fraction(5,10),.5)
        self.assertEqual(fraction(11,10),.99)
        self.assertEqual(fraction(-1,10),0)
        events=[]
        Reporter(lambda kind,**data:events.append(data),'id').stage('verifying','Doğrulanıyor')
        self.assertEqual(events[0]['taskId'],'id')
        self.assertIsNone(events[0]['progress'])

    def test_model_download_available_new_failure_and_corrupt(self):
        class Missing(Exception): pass
        root=ROOT/'test-output';root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as folder:
            for name in ('model.bin','config.json','tokenizer.json'): (Path(folder)/name).write_text('test')
            for scenario in ('existing','new','network','corrupt'):
                with self.subTest(scenario=scenario), ExitStack() as stack:
                    loader=Mock(side_effect=RuntimeError('bad model') if scenario=='corrupt' else None)
                    downloader=Mock(side_effect=[folder] if scenario in ('existing','corrupt') else [Missing(),ConnectionError('offline') if scenario=='network' else folder])
                    stack.enter_context(patch.dict(sys.modules,{'faster_whisper':SimpleNamespace(WhisperModel=loader),'faster_whisper.utils':SimpleNamespace(download_model=downloader),'huggingface_hub.errors':SimpleNamespace(LocalEntryNotFoundError=Missing)}))
                    events=[];emit=Reporter(lambda kind,**event:events.append(event),'download-1')
                    if scenario in ('network','corrupt'):
                        with self.assertRaises((ConnectionError,RuntimeError)): download('base',folder,emit)
                    else:
                        result=download('base',folder,emit)
                        self.assertTrue(result['verified']);self.assertEqual(result['alreadyPresent'],scenario=='existing')
                        self.assertTrue(loader.call_args.kwargs['local_files_only'])
                    self.assertTrue(downloader.call_args_list[0].kwargs['local_files_only'])
                    self.assertEqual('downloading' in [e['stage'] for e in events],scenario in ('new','network'))
                    self.assertTrue(all(e['progress'] is None for e in events))

    def test_actual_render_failure_unknown_progress_and_empty_file(self):
        root=ROOT/'test-output';root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as folder:
            events=[];emit=Reporter(lambda kind,**event:events.append(event),'render-1')
            with self.assertRaises(RuntimeError): ffmpeg(['-f','lavfi','-i','nonexistent_filter',str(Path(folder)/'bad.mp4')],None,emit,cwd=folder)
            self.assertTrue(all(e['progress'] is None for e in events))
            output=Path(folder)/'bad.srt';output.write_bytes(b'')
            with self.assertRaises(RuntimeError): verify_output(output,'srt',{})

    def test_worker_errors_are_structured(self):
        request=dict(action='transcribe',path='missing.mp4',model='unknown',cache=str(ROOT/'.cache'),taskId='error-job')
        result=subprocess.run([sys.executable,str(ROOT/'engine/worker.py')],input=json.dumps(request),capture_output=True,encoding='utf-8')
        self.assertNotEqual(result.returncode,0)
        event=json.loads(result.stdout.splitlines()[-1])
        self.assertEqual(event['type'],'error')
        self.assertTrue(event['error']['summary']);self.assertTrue(event['error']['detail'])
        self.assertNotIn('"type": "result"',result.stdout)
