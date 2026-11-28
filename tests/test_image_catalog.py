import importlib.util,subprocess,tempfile,unittest
from pathlib import Path
from engine.catalog import inspect_media
from engine.media import FLAGS,executable
class Images(unittest.TestCase):
 def test_real_image_formats_and_missing(self):
  spec=importlib.util.spec_from_file_location('fixture','scripts/make-layer-fixture.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
  with tempfile.TemporaryDirectory(dir='test-output') as folder:
   source=Path(folder)/'alpha.png';source.write_bytes(module.png())
   for ext in ('png','jpg','jpeg','webp'):
    target=source.with_suffix('.'+ext)
    if ext!='png':subprocess.run([executable('ffmpeg'),'-v','error','-y','-i',str(source),str(target)],check=True,capture_output=True,creationflags=FLAGS)
    result=inspect_media(target);self.assertEqual(result['kind'],'image');self.assertEqual(result['duration'],5)
   with self.assertRaises(FileNotFoundError):inspect_media(Path(folder)/'missing.png')
