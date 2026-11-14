import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from engine.diagnostics import record_alignment


class DiagnosticTests(unittest.TestCase):
    def test_result_summary_does_not_store_user_content(self):
        root = Path(__file__).resolve().parent.parent/'test-output'
        root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as folder:
            request = dict(cache=folder, text='Özel konuşma metni', path='private.mp4', model='base')
            result = dict(status='failed', summary=dict(total=3,timed=2,confirmed=2),coverage=.6667,
                          issues=[dict(code='invalid_timing')],alignedWords=[dict(index=1,start=None)])
            record_alignment(request, result=result)
            raw = (Path(folder)/'diagnostics/last-alignment.json').read_text(encoding='utf-8')
            self.assertNotIn(request['text'], raw)
            self.assertNotIn(request['path'], raw)
            self.assertEqual(json.loads(raw)['issues'], {'invalid_timing':1})
            record_alignment(request, error=ValueError('model bulunamadı'))
            data = json.loads((Path(folder)/'diagnostics/last-alignment.json').read_text(encoding='utf-8'))
            self.assertEqual(data['status'],'error')
            self.assertEqual(data['errorType'],'ValueError')
            self.assertEqual(len(list((Path(folder)/'diagnostics').iterdir())),1)

    def test_logging_failure_does_not_break_alignment(self):
        with patch('engine.diagnostics.Path.mkdir', side_effect=PermissionError('locked')), patch('engine.diagnostics.sys.stderr'):
            record_alignment(dict(cache='unused',model='tiny',text='abc'),error=ValueError('test'))
