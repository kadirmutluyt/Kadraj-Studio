import unittest,tempfile,subprocess
from pathlib import Path
from engine.clip_recognition import recognition_source,timeline_result
from engine.media import FLAGS,probe
class ClipRecognitionTests(unittest.TestCase):
 def test_real_audio_range_and_cleanup(self):
  root=Path('test-output');root.mkdir(exist_ok=True)
  with tempfile.TemporaryDirectory(dir=root) as folder:
   p=Path(folder).resolve();source=p/'source.mp4'
   subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','color=s=64x64:r=30:d=3','-f','lavfi','-i','sine=frequency=440:duration=3','-c:v','libx264','-c:a','aac',str(source)],check=True,creationflags=FLAGS)
   req=dict(path=str(source),cache=str(p),clip=dict(sourceStart=1,sourceEnd=2,timelineStart=7))
   with recognition_source(req,lambda *a:None) as (audio,offset):
    self.assertTrue(probe(audio)['hasAudio']);self.assertAlmostEqual(probe(audio)['duration'],1,delta=.04);self.assertEqual(offset,7)
   self.assertFalse(Path(audio).exists());self.assertFalse(list(p.glob('recognition-*')))
   silent=p/'silent.mp4';subprocess.run(['ffmpeg','-v','error','-y','-i',str(source),'-an','-c:v','copy',str(silent)],check=True,creationflags=FLAGS)
   with self.assertRaisesRegex(ValueError,'ses akışı'):
    with recognition_source(dict(req,path=str(silent)),lambda *a:None):pass
 def test_alignment_words_cues_and_unassigned_times(self):
  value=dict(words=[dict(text='Muçi',start=.2,end=.5)],cues=[dict(start=.2,end=1,text='Muçi gol')],alignedWords=[dict(start=None,end=None,text='Ernest')])
  mapped=timeline_result(value,7);self.assertEqual(mapped['words'][0]['start'],7.2);self.assertEqual(mapped['cues'][0]['end'],8);self.assertIsNone(mapped['alignedWords'][0]['start']);self.assertEqual(value['words'][0]['start'],.2)
