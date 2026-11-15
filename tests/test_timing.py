import unittest
from engine.timing import audit_cues,audit_words
from engine.subtitles import validate_cues
class TimingTests(unittest.TestCase):
 def test_tiny_overlap_is_clamped_without_reordering_words(self):
  cues=[dict(id='a',start=0,end=1,text='İlkay'),dict(id='b',start=.995,end=2.009,text='Gündoğan')]
  valid,issues=audit_cues(cues,2)
  self.assertEqual([(c['start'],c['end']) for c in valid],[(0,1),(1,2)])
  self.assertTrue(all(i['code']=='timing_adjusted' for i in issues));self.assertEqual(cues[1]['start'],.995)
 def test_bad_blocks_reported_valid_blocks_survive_and_export_rejects(self):
  cues=[dict(start=0,end=1,text='Arda Güler'),dict(start=1,end=1,text='zero'),dict(start=.5,end=1.5,text='overlap'),dict(start=2,end=3,text='Vinícius Júnior'),dict(start=3,end=4,text='')]
  valid,issues=audit_cues(cues,4)
  self.assertEqual([c['text'] for c in valid],['Arda Güler','Vinícius Júnior']);self.assertEqual(len(issues),3)
  with self.assertRaisesRegex(ValueError,'#'):validate_cues(cues,4)
  self.assertEqual(validate_cues(valid,4),valid)
 def test_missing_word_times_never_interpolated(self):
  valid,issues=audit_words([dict(words=[dict(word='Arda',start=0,end=.4),dict(word='Güler',start=None,end=.8)])],1)
  self.assertEqual([w['text'] for w in valid],['Arda']);self.assertEqual(len(issues),1)

 def test_word_sequence_is_not_reordered_to_hide_invalid_times(self):
  valid,issues=audit_words([dict(words=[dict(word='Arda',start=1,end=1.4),dict(word='Güler',start=.1,end=.5)])],2)
  self.assertEqual([w['text'] for w in valid],['Arda']);self.assertEqual(issues[0]['index'],1)
