import json,subprocess,tempfile,unittest
from pathlib import Path
from engine.catalog import catalog

class CatalogTests(unittest.TestCase):
 def test_two_real_videos_audio_and_missing_file(self):
  root=Path('test-output');root.mkdir(exist_ok=True)
  with tempfile.TemporaryDirectory(dir=root) as d:
   paths=[]
   for name,source in [('Muçi.mp4','color=s=64x64:r=5:d=1'),('video2.mov','color=s=64x64:r=5:d=2'),('ses.wav','sine=frequency=440:duration=1')]:
    p=Path(d)/name
    subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i',source,str(p)],check=True)
    paths.append(str(p))
   result=catalog(paths+[str(Path(d)/'missing.mp4')])['assets']
   self.assertFalse(result[0]['hasAudio']);self.assertTrue(result[2]['hasAudio'])
   self.assertEqual([r.get('kind') for r in result[:3]],['video','video','audio'])
   self.assertAlmostEqual(result[1]['duration'],2,places=1);self.assertIn('error',result[3])
   self.assertEqual(len(list(Path(d).iterdir())),3) # no previews / media copies
   worker=subprocess.run(['.venv/Scripts/python.exe','engine/worker.py'],input=json.dumps(dict(action='catalog',paths=paths)),text=True,encoding='utf8',capture_output=True,check=True)
   self.assertEqual(len(json.loads(worker.stdout.splitlines()[-1])['data']['assets']),3)
